import JSZip from "jszip";
import {
  createImportInbox,
  type ImportStorage,
  type ImportEntry,
} from "./importInbox";
import type { LocalAttachment } from "./attachmentOperations";
export const PACKAGE_MAX_BYTES = 60 * 1024 * 1024;
const FILE_MAX = 50 * 1024 * 1024;
const mimeByExtension: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
  pdf: "application/pdf",
};
const fail = (): never => {
  throw Error("PROPERTY_PACKAGE_INVALID");
};
/** Inspect declared sizes and paths before decompression. Never extract archive paths to disk. */
function inspectDirectory(bytes: Uint8Array) {
  if (bytes.length > PACKAGE_MAX_BYTES || bytes.length < 22) fail();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (
      v.getUint32(i, true) === 0x06054b50 &&
      i + 22 + v.getUint16(i + 20, true) === bytes.length
    ) {
      end = i;
      break;
    }
  if (
    end < 0 ||
    v.getUint16(end + 4, true) !== 0 ||
    v.getUint16(end + 6, true) !== 0
  )
    fail();
  const count = v.getUint16(end + 10, true),
    size = v.getUint32(end + 12, true),
    start = v.getUint32(end + 16, true);
  if (
    !count ||
    count > 24 ||
    v.getUint16(end + 8, true) !== count ||
    start + size !== end
  )
    fail();
  let at = start,
    total = 0;
  const entries = new Map<
    string,
    { size: number; packed: number; crc: number }
  >();
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || v.getUint32(at, true) !== 0x02014b50) fail();
    const flags = v.getUint16(at + 8, true),
      method = v.getUint16(at + 10, true),
      packed = v.getUint32(at + 20, true),
      length = v.getUint32(at + 24, true),
      nameLength = v.getUint16(at + 28, true),
      extra = v.getUint16(at + 30, true),
      comment = v.getUint16(at + 32, true),
      local = v.getUint32(at + 42, true);
    if (
      flags & 1 ||
      ![0, 8].includes(method) ||
      at + 46 + nameLength + extra + comment > end ||
      local + 30 > start ||
      v.getUint32(local, true) !== 0x04034b50
    )
      fail();
    const raw = bytes.subarray(at + 46, at + 46 + nameLength);
    if ([...raw].some((n) => n < 32 || n > 126)) fail();
    const name = String.fromCharCode(...raw);
    if (
      entries.has(name) ||
      !(
        name === "attachments/" ||
        name === "property-preview.txt" ||
        name === "viewstate-package.json" ||
        /^attachments\/[a-zA-Z0-9_-]{1,100}\.(jpg|jpeg|png|webp|mp4|mov|pdf)$/i.test(
          name,
        )
      )
    )
      fail();
    const localNameLength = v.getUint16(local + 26, true),
      localExtra = v.getUint16(local + 28, true);
    if (
      local + 30 + localNameLength + localExtra + packed > start ||
      localNameLength !== nameLength ||
      !raw.every((n, i) => n === bytes[local + 30 + i])
    )
      fail();
    if (
      length > FILE_MAX ||
      length > Math.max(packed, 1) * 200 ||
      ((name === "property-preview.txt" || name === "viewstate-package.json") &&
        length > 160000)
    )
      fail();
    total += length;
    if (total > PACKAGE_MAX_BYTES) fail();
    entries.set(name, {
      size: length,
      packed,
      crc: v.getUint32(at + 16, true),
    });
    at += 46 + nameLength + extra + comment;
  }
  if (
    at !== end ||
    !entries.has("property-preview.txt") ||
    [...entries.keys()].filter(
      (n) => n.startsWith("attachments/") && n !== "attachments/",
    ).length > 20
  )
    fail();
  return entries;
}
function verifyMedia(bytes: Uint8Array, mime: string) {
  const ascii = (at: number, len: number) =>
    String.fromCharCode(...bytes.subarray(at, at + len));
  const valid =
    mime === "image/jpeg"
      ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : mime === "image/png"
        ? bytes.subarray(0, 8).join(",") === "137,80,78,71,13,10,26,10"
        : mime === "image/webp"
          ? ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP"
          : mime === "application/pdf"
            ? ascii(0, 5) === "%PDF-"
            : ["ftyp", "moov", "mdat", "wide", "free"].includes(ascii(4, 4));
  if (!valid) fail();
}
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
async function boundedRead(
  file: JSZip.JSZipObject,
  meta: { size: number; crc: number },
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    // Directory validation already bounded this size. Fill one buffer instead of
    // retaining all decompressed chunks and allocating a second full copy at end.
    const output = new Uint8Array(meta.size);
    let length = 0,
      crc = 0xffffffff,
      done = false;
    // JSZip 3.10.1 exposes internalStream on ZipObject; its bundled types omit this method.
    const stream = (
      file as JSZip.JSZipObject & {
        internalStream(type: "uint8array"): JSZip.JSZipStreamHelper<Uint8Array>;
      }
    ).internalStream("uint8array");
    stream
      .on("data", (chunk: Uint8Array) => {
        if (done) return;
        length += chunk.length;
        if (length > meta.size || length > FILE_MAX) {
          done = true;
          stream.pause();
          reject(Error("PROPERTY_PACKAGE_INVALID"));
          return;
        }
        for (const byte of chunk)
          crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
        output.set(chunk, length - chunk.length);
      })
      .on("error", reject)
      .on("end", () => {
        if (done) return;
        if (length !== meta.size || (crc ^ 0xffffffff) >>> 0 !== meta.crc) {
          reject(Error("PROPERTY_PACKAGE_INVALID"));
          return;
        }
        resolve(output);
      })
      .resume();
  });
}
async function boundedText(
  file: JSZip.JSZipObject,
  meta: { size: number; crc: number },
) {
  const bytes = await boundedRead(file, meta);
  // Strict UTF-8, bounded to 160 KB; works on Hermes without a TextDecoder polyfill.
  try {
    return decodeURIComponent(
      Array.from(bytes, (b) => "%" + b.toString(16).padStart(2, "0")).join(""),
    );
  } catch {
    return fail();
  }
}
export async function readPropertyPackage(bytes: Uint8Array) {
  const declared = inspectDirectory(bytes);
  const zip = await JSZip.loadAsync(bytes, {
    checkCRC32: false,
    createFolders: false,
  });
  // JSZip sanitizes paths; accept only unchanged declared names.
  if (Object.keys(zip.files).some((name) => !declared.has(name))) fail();
  const text = await boundedText(
    zip.file("property-preview.txt")!,
    declared.get("property-preview.txt")!,
  );
  if (text.length > 40000) fail();
  if (zip.file("viewstate-package.json")) {
    let manifest: any;
    try {
      manifest = JSON.parse(
        await boundedText(
          zip.file("viewstate-package.json")!,
          declared.get("viewstate-package.json")!,
        ),
      );
    } catch {
      fail();
    }
    if (manifest?.format !== "viewstate-property" || manifest?.version !== 1)
      fail();
  }
  const files: { name: string; mimeType: string; bytes: Uint8Array }[] = [];
  for (const [path, meta] of declared) {
    if (!path.startsWith("attachments/") || path === "attachments/") continue;
    const data = await boundedRead(zip.file(path)!, meta);
    if (data.length !== meta.size) fail();
    const name = path.slice(12),
      mimeType = mimeByExtension[name.split(".").at(-1)!.toLowerCase()];
    verifyMedia(data, mimeType);
    files.push({ name, mimeType, bytes: data });
  }
  if(!text.trim()&&!files.length)fail();
  return { text, files };
}
/** Local inbox only. This service cannot write a Property, publish, match or send a notice. */
export async function importPropertyPackage(input: {
  bytes: Uint8Array;
  storage: ImportStorage;
  hash: (bytes: Uint8Array) => Promise<string>;
  assertActive: () => void;
  write: (
    draftId: string,
    id: string,
    file: { bytes: Uint8Array; name: string; mimeType: string },
  ) => Promise<string>;
  remove: (uri: string) => Promise<void>;
}) {
  input.assertActive();
  let parsed: Awaited<ReturnType<typeof readPropertyPackage>>;
  try {
    parsed = await readPropertyPackage(input.bytes);
  } catch {
    throw Error("PROPERTY_PACKAGE_INVALID");
  }
  input.assertActive();
  const digest = await input.hash(input.bytes);
  if (!/^[a-f0-9]{64}$/.test(digest)) fail();
  const id = `zip-${digest}`,
    inbox = createImportInbox(input.storage);
  if (await inbox.isCancelled(id)) throw Error("IMPORT_CANCELLED");
  const previous = (await inbox.read()).find((e) => e.id === id);
  if (
    previous &&
    (previous.status === "transferred" ||
      previous.mergedInto ||
      previous.splitIds?.length)
  )
    return previous;
  const initial: ImportEntry = previous ?? {
    id,
    text: parsed.text,
    files: [],
    createdAt: new Date().toISOString(),
    status: "received",
  };
  let failures: NonNullable<ImportEntry["failures"]> = parsed.files.flatMap(
    (file, index) =>
      previous?.files.some((f) => f.id === id + "-" + index)
        ? []
        : [{ index, name: file.name, error: "LOCAL_COPY_PENDING" }],
  );
  await inbox.acceptFiles(initial, [], failures);
  for (const [index, file] of parsed.files.entries()) {
    input.assertActive();
    const hash = await input.hash(file.bytes),
      fileId = `${id}-${index}`;
    const current = (await inbox.read()).find((e) => e.id === id)!;
    if (current.files.some((f) => f.id === fileId || f.hash === hash)) {
      failures = failures.filter((f) => f.index !== index);
      await inbox.acceptFiles(initial, [], failures);
      continue;
    }
    let uri: string | undefined;
    try {
      uri = await input.write(id, fileId, file);
      input.assertActive();
      const attachment: LocalAttachment = {
        id: fileId,
        uri,
        originalName: file.name,
        mimeType: file.mimeType,
        kind: file.mimeType.startsWith("image/")
          ? "image"
          : file.mimeType.startsWith("video/")
            ? "video"
            : "pdf",
        hash,
        order: index,
      };
      const remaining = failures.filter((f) => f.index !== index);
      await inbox.acceptFiles(initial, [attachment], remaining);
      failures = remaining;
    } catch (error) {
      // An uncertain inbox write may already reference the file. Never delete its bytes.
      if (uri) {
        const retained = (await inbox.read()).some((e) =>
          e.files.some((f) => f.uri === uri),
        );
        if (retained) {
          failures = failures.filter((f) => f.index !== index);
          continue;
        }
        await input.remove(uri).catch(() => {});
      }
      input.assertActive();
      failures = failures.map((f) =>
        f.index === index ? { ...f, error: "LOCAL_COPY_FAILED" } : f,
      );
      await inbox.acceptFiles(initial, [], failures);
    }
  }
  await inbox.acceptFiles(initial, [], failures);
  input.assertActive();
  return (await inbox.read()).find((e) => e.id === id)!;
}
