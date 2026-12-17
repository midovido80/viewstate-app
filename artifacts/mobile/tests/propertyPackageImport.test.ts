import "./platformModuleStubs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import {
  readPropertyPackage,
  importPropertyPackage,
  PACKAGE_MAX_BYTES,
} from "../services/propertyPackageImport";
import { createImportInbox } from "../services/importInbox";
import { analyzeImportMessage } from "../services/messageImport";
const text = "للإيجار شقة في السالمية ٤٠٠ دينار شهري، ٣ غرف وحمام واحد";
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
const mp4 = new Uint8Array([
  0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109,
]);
const pdf = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
async function pack(
  compression: "STORE" | "DEFLATE" = "STORE",
  change?: (zip: JSZip) => void,
) {
  const zip = new JSZip()
    .file("property-preview.txt", text)
    .file("attachments/01-attachment.png", png)
    .file("attachments/02-attachment.mp4", mp4)
    .file("attachments/03-attachment.pdf", pdf);
  change?.(zip);
  return zip.generateAsync({
    type: "uint8array",
    compression,
    streamFiles: compression === "STORE",
  });
}
const hash = async (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
function fixture() {
  const data = new Map<string, string>(),
    files = new Map<string, Uint8Array>(),
    writes: string[] = [];
  let active = true;
  return {
    files,
    writes,
    data,
    revoke: () => {
      active = false;
    },
    storage: {
      getItem: async (k: string) => data.get(k) ?? null,
      setItem: async (k: string, v: string) => {
        if (!active) throw Error("ACCOUNT_SCOPE_CLOSED");
        data.set(k, v);
      },
    },
    hash,
    assertActive: () => {
      if (!active) throw Error("ACCOUNT_SCOPE_CLOSED");
    },
    write: async (draft: string, id: string, file: { bytes: Uint8Array }) => {
      writes.push(id);
      const uri = "private://" + draft + "/" + id;
      files.set(uri, file.bytes);
      return uri;
    },
    remove: async (uri: string) => {
      files.delete(uri);
    },
  };
}
for (const compression of ["STORE", "DEFLATE"] as const)
  test(`legacy ${compression} packages retain exact selected media and Arabic review text`, async () => {
    const parsed = await readPropertyPackage(await pack(compression));
    assert.equal(parsed.text, text);
    assert.deepEqual(
      parsed.files.map((f) => f.mimeType),
      ["image/png", "video/mp4", "application/pdf"],
    );
    assert.deepEqual(
      parsed.files.map((f) => f.bytes),
      [png, mp4, pdf],
    );
    const facts = analyzeImportMessage(parsed.text);
    assert.equal(facts.price, 400);
    assert.deepEqual(facts.areaIds, ["salmiya"]);
  });
test("versioned packages import once into private inbox, survive reopen and do not overwrite reviewed text", async () => {
  const bytes = await pack("STORE", (zip) =>
    zip.file(
      "viewstate-package.json",
      JSON.stringify({ format: "viewstate-property", version: 1 }),
    ),
  );
  const f = fixture();
  const first = await importPropertyPackage({ ...f, bytes });
  assert.equal(first.status, "received");
  assert.equal(first.files.length, 3);
  assert.equal(f.writes.length, 3);
  const inbox = createImportInbox(f.storage);
  await inbox.update({ ...first, text: "User-edited text" });
  const second = await importPropertyPackage({ ...f, bytes });
  assert.equal(second.id, first.id);
  assert.equal(second.text, "User-edited text");
  assert.equal(f.writes.length, 3);
  assert.deepEqual(
    (await createImportInbox(f.storage).read())[0].files,
    first.files,
  );
  const another = fixture();
  assert.equal((await createImportInbox(another.storage).read()).length, 0);
});
test("one failed file leaves text and successes; retry only writes failed file", async () => {
  const bytes = await pack();
  const f = fixture();
  let failed = true;
  const write = async (...args: Parameters<typeof f.write>) => {
    if (args[1].endsWith("-1") && failed) throw Error("DISK");
    return f.write(...args);
  };
  const first = await importPropertyPackage({ ...f, bytes, write });
  assert.equal(first.text, text);
  assert.equal(first.files.length, 2);
  assert.equal(first.failures?.length, 1);
  failed = false;
  const second = await importPropertyPackage({ ...f, bytes, write });
  assert.equal(second.files.length, 3);
  assert.deepEqual(second.failures, []);
  assert.equal(f.writes.length, 3);
});
test("duplicate media in a package is stored once and a revoked owner cannot complete import", async () => {
  const f = fixture(),
    bytes = await pack("STORE", (zip) =>
      zip.file("attachments/04-copy.png", png),
    );
  const entry = await importPropertyPackage({ ...f, bytes });
  assert.equal(entry.files.length, 3);
  const closed = fixture();
  closed.revoke();
  await assert.rejects(
    importPropertyPackage({ ...closed, bytes }),
    /ACCOUNT_SCOPE_CLOSED/,
  );
  assert.equal(closed.writes.length, 0);
});
for (const [label, change] of [
  ["traversal", (zip: JSZip) => zip.file("../escape.pdf", pdf)],
  ["nested archive", (zip: JSZip) => zip.file("attachments/evil.zip", pdf)],
  ["wrong bytes", (zip: JSZip) => zip.file("attachments/fake.mp4", pdf)],
  [
    "unknown version",
    (zip: JSZip) =>
      zip.file(
        "viewstate-package.json",
        '{"format":"viewstate-property","version":99}',
      ),
  ],
  [
    "too many files",
    (zip: JSZip) => {
      for (let i = 0; i < 21; i++) zip.file("attachments/" + i + ".pdf", pdf);
    },
  ],
  [
    "bomb ratio",
    (zip: JSZip) => zip.file("attachments/bomb.pdf", new Uint8Array(1000000)),
  ],
] as const)
  test(`rejects ${label} before storing anything`, async () => {
    const f = fixture();
    await assert.rejects(
      importPropertyPackage({ ...f, bytes: await pack("DEFLATE", change) }),
    );
    assert.equal(f.writes.length, 0);
    assert.equal(f.data.size, 0);
  });
test("rejects oversized, truncated and corrupt packages", async () => {
  await assert.rejects(
    readPropertyPackage(new Uint8Array(PACKAGE_MAX_BYTES + 1)),
  );
  const bytes = await pack();
  await assert.rejects(
    readPropertyPackage(bytes.subarray(0, bytes.length - 5)),
  );
  const copy = bytes.slice();
  const signature = copy.findIndex(
    (_, i) => i > 30 && copy[i] === 137 && copy[i + 1] === 80,
  );
  assert.ok(signature > 0);
  copy[signature + 1] ^= 1;
  await assert.rejects(readPropertyPackage(copy));
});
test("forged uncompressed length is stopped by bounded streaming before any storage write", async () => {
  const bytes = await pack("STORE");
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < bytes.length - 46; i++) {
    if (v.getUint32(i, true) === 0x02014b50) {
      const length = v.getUint16(i + 28, true);
      const name = String.fromCharCode(
        ...bytes.subarray(i + 46, i + 46 + length),
      );
      if (name === "attachments/02-attachment.mp4") {
        v.setUint32(i + 24, 1, true);
        break;
      }
    }
  }
  const f = fixture();
  await assert.rejects(importPropertyPackage({ ...f, bytes }));
  assert.equal(f.writes.length, 0);
});
test("cancelled package cannot resurrect a discarded import and saved package cannot be overwritten", async () => {
  const f = fixture(),
    bytes = await pack();
  const entry = await importPropertyPackage({ ...f, bytes });
  const inbox = createImportInbox(f.storage);
  await inbox.update({
    ...entry,
    status: "transferred",
    targetId: "already-saved",
  });
  assert.equal(
    (await importPropertyPackage({ ...f, bytes })).targetId,
    "already-saved",
  );
  assert.equal(f.writes.length, 3);
  const g = fixture(),
    draft = await importPropertyPackage({ ...g, bytes });
  await createImportInbox(g.storage).cancel(draft.id);
  await assert.rejects(
    importPropertyPackage({ ...g, bytes }),
    /IMPORT_CANCELLED/,
  );
  assert.equal((await createImportInbox(g.storage).read()).length, 0);
});
import { receiveImportDelivery } from "../services/receiveImportDelivery";
import { parseNativeDelivery } from "../services/importInbox";
test("native ZIP intent routes into one private draft, never creates a PDF shell, and keeps partial failures retryable", async () => {
  const f = fixture(),
    bytes = await pack();
  const delivery = parseNativeDelivery({
    id: "native-zip",
    text: "",
    files: [
      {
        uri: "file:///incoming/package.zip",
        name: "property.zip",
        mimeType: "application/zip",
        sourceIndex: 0,
      },
    ],
    failures: [],
  });
  let staged = 0;
  const result = await receiveImportDelivery(
    f.storage,
    {
      copyToProperty: async () => {
        throw Error("SYNC_COPY_FORBIDDEN");
      },
      delete: async () => {},
    },
    delivery,
    {
      stage: async (uri) => {
        staged++;
        return uri;
      },
      importPackage: async () => importPropertyPackage({ ...f, bytes }),
    },
  );
  assert.equal(result.complete, true);
  assert.ok(result.targetId?.startsWith("zip-"));
  assert.equal(staged, 1);
  const entries = await createImportInbox(f.storage).read();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].files.length, 3);
  assert.equal(
    entries[0].files.some((file) => file.originalName === "property.zip"),
    false,
  );
  await receiveImportDelivery(
    f.storage,
    {
      copyToProperty: async () => {
        throw Error("SYNC_COPY_FORBIDDEN");
      },
      delete: async () => {},
    },
    delivery,
    {
      stage: async (uri) => uri,
      importPackage: async () => importPropertyPackage({ ...f, bytes }),
    },
  );
  assert.equal((await createImportInbox(f.storage).read()).length, 1);
  assert.equal(f.writes.length, 3);
});
test("native video intent uses background staging and keeps text if a file fails", async () => {
  const f = fixture(),
    delivery = parseNativeDelivery({
      id: "native-video",
      text: "Private caption",
      files: [
        {
          uri: "file:///incoming/video.mp4",
          name: "video.mp4",
          mimeType: "video/mp4",
          sourceIndex: 0,
        },
        {
          uri: "file:///incoming/photo.png",
          name: "photo.png",
          mimeType: "image/png",
          sourceIndex: 1,
        },
      ],
      failures: [],
    });
  const result = await receiveImportDelivery(
    f.storage,
    {
      copyToProperty: async () => {
        throw Error("SYNC_COPY_FORBIDDEN");
      },
      delete: async () => {},
    },
    delivery,
    {
      stage: async (uri) => {
        if (uri.endsWith("photo.png")) throw Error("DISK");
        return "file:///owner/video.mp4";
      },
      importPackage: async () => {
        throw Error("UNEXPECTED_ZIP");
      },
    },
  );
  assert.equal(result.complete, false);
  const entry = (await createImportInbox(f.storage).read())[0];
  assert.equal(entry.text, "Private caption");
  assert.equal(entry.files.length, 1);
  assert.equal(entry.failures?.length, 1);
});
test("corrupt shared ZIP records actionable failure, while transient storage failure remains unacknowledged", async () => {
  const f = fixture(),
    delivery = parseNativeDelivery({
      id: "invalid-zip",
      text: "",
      files: [
        {
          uri: "file:///incoming/package.zip",
          name: "property.zip",
          mimeType: "application/zip",
        },
      ],
      failures: [],
    });
  const fileStore = { copyToProperty: async () => "", delete: async () => {} };
  const result = await receiveImportDelivery(f.storage, fileStore, delivery, {
    stage: async (uri) => uri,
    importPackage: async () => {
      throw Error("PROPERTY_PACKAGE_INVALID");
    },
  });
  assert.equal(result.complete, true);
  assert.equal(
    (await createImportInbox(f.storage).read())[0].failures?.[0].error,
    "INVALID_PACKAGE",
  );
  await assert.rejects(
    receiveImportDelivery(
      f.storage,
      fileStore,
      { ...delivery, id: "disk-error" },
      {
        stage: async () => {
          throw Error("DISK");
        },
        importPackage: async () => {
          throw Error("UNEXPECTED");
        },
      },
    ),
    /DISK/,
  );
});
test('media-only ZIP becomes a reviewable draft without guessing missing property fields',async()=>{const bytes=await pack('STORE',zip=>zip.file('property-preview.txt',''));const f=fixture();const entry=await importPropertyPackage({...f,bytes});assert.equal(entry.text,'');assert.equal(entry.files.length,3);assert.equal(entry.status,'received');assert.equal(entry.facts,undefined)});
