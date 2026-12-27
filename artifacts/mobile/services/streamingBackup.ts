import { Zip, ZipPassThrough, Unzip, UnzipPassThrough, strToU8 } from "fflate";
import { sha256 } from "@noble/hashes/sha256";
import {
  BACKUP_MAX_BYTES,
  backupReferences,
  type BackupPort,
} from "./manualBackup";
import {
  FILE_CHUNK_BYTES,
  byteChunks,
  hex,
  yieldToUI,
  type ChunkSource,
} from "./chunkedFiles";

export const NATIVE_BACKUP_MAX_BYTES = 2 * 1024 * 1024 * 1024;
export interface BackupSink {
  write(bytes: Uint8Array): void;
  finish(): void;
  read: ChunkSource;
}

export async function buildStreamingBackup(
  port: BackupPort,
  sink: BackupSink,
  profile: unknown,
  progress?: (files: number, stage?: string) => void,
  maxBytes = BACKUP_MAX_BYTES,
) {
  port.assertActive();
  const before = await port.snapshot();
  const files = (await port.files()).sort((a, b) => a.uri.localeCompare(b.uri));
  if (new Set(files.map((f) => f.uri)).size !== files.length)
    throw Error("BACKUP_FILE_LIST_INVALID");
  const versions = JSON.stringify(files.map((f) => [f.uri, f.version]));
  const expected = new Map<string, { size: number; hash: string }>();
  const archiveHash = sha256.create();
  const pending: Uint8Array[] = [];
  let error: unknown = null,
    finished = false,
    written = 0,
    inputSize = 0;
  const zip = new Zip((err, bytes, final) => {
    if (err) {
      error = err;
      return;
    }
    pending.push(bytes);
    if (final) finished = true;
  });
  const check = () => {
    port.assertActive();
    if (error) throw error;
  };
  async function drain() {
    while (pending.length) {
      const bytes = pending.shift()!;
      for (
        let offset = 0;
        offset < bytes.byteLength;
        offset += FILE_CHUNK_BYTES
      ) {
        check();
        const chunk = bytes.subarray(offset, offset + FILE_CHUNK_BYTES);
        written += chunk.byteLength;
        if (written > maxBytes + 8 * 1024 * 1024)
          throw Error("BACKUP_TOO_LARGE");
        archiveHash.update(chunk);
        sink.write(chunk);
        await yieldToUI();
      }
    }
  }
  async function add(name: string, chunks: ChunkSource, declaredSize: number) {
    if (!Number.isSafeInteger(declaredSize) || declaredSize < 0)
      throw Error("BACKUP_FILE_LIST_INVALID");
    inputSize += declaredSize;
    if (inputSize > maxBytes) throw Error("BACKUP_TOO_LARGE");
    const entry = new ZipPassThrough(name),
      digest = sha256.create();
    entry.mtime = new Date(2020, 0, 1);
    zip.add(entry);
    let size = 0;
    for await (const bytes of chunks()) {
      check();
      if (bytes.byteLength > FILE_CHUNK_BYTES)
        throw Error("BACKUP_CHUNK_TOO_LARGE");
      size += bytes.byteLength;
      if (size > declaredSize) throw Error("BACKUP_DATA_CHANGED");
      digest.update(bytes);
      entry.push(bytes, false);
      check();
      await drain();
    }
    if (size !== declaredSize) throw Error("BACKUP_DATA_CHANGED");
    const hash = hex(digest.digest());
    expected.set(name, { size, hash });
    entry.push(new Uint8Array(), true);
    check();
    await drain();
    return hash;
  }
  async function addBytes(name: string, bytes: Uint8Array) {
    return add(name, () => byteChunks(bytes), bytes.byteLength);
  }
  const raw = strToU8(
    JSON.stringify({ storage: before.storage, tables: before.tables, profile }),
  );
  await addBytes("data.json", raw);
  if (before.database) await addBytes("database.sqlite", before.database);
  const media: {
    uri: string;
    entry: string;
    bytes: number;
    cloudUri: string;
  }[] = [];
  for (const file of files) {
    const entry = "media/" + String(media.length + 1).padStart(6, "0") + ".bin";
    const source =
      file.chunks ??
      async function* () {
        yield* byteChunks(await file.read());
      };
    const hash = await add(entry, source, file.size);
    media.push({
      uri: file.uri,
      entry,
      bytes: file.size,
      cloudUri: "viewstate-cloud-media:" + hash,
    });
    progress?.(media.length, "preparing");
  }
  const available = new Set(media.flatMap((f) => [f.uri, f.cloudUri]));
  const missing = [...backupReferences([before.storage, before.tables])].filter(
    (uri) => !available.has(uri),
  );
  const manifest = {
    format: "viewstate-manual-backup",
    version: 1,
    createdAt: new Date().toISOString(),
    complete: missing.length === 0,
    missing,
    media,
    database: before.database ? "database.sqlite" : null,
    data: "data.json",
    credentialsIncluded: false,
  };
  await addBytes("manifest.json", strToU8(JSON.stringify(manifest)));
  await addBytes(
    "README.txt",
    strToU8(
      "ViewState recovery archive v1. Contains private device data, drafts and attachments. Keep it private. URI mappings are in manifest.json. No login credentials are included. In-app restore is not provided. A partial archive lists unavailable files and is not a complete backup.\n",
    ),
  );
  zip.end();
  check();
  await drain();
  if (!finished) throw Error("BACKUP_VERIFY_FAILED");
  sink.finish();
  const expectedArchiveHash = hex(archiveHash.digest());
  progress?.(media.length, "verifying");
  const after = await port.snapshot();
  const currentFiles = (await port.files()).sort((a, b) =>
    a.uri.localeCompare(b.uri),
  );
  if (
    JSON.stringify([before.storage, before.tables]) !==
      JSON.stringify([after.storage, after.tables]) ||
    versions !== JSON.stringify(currentFiles.map((f) => [f.uri, f.version]))
  )
    throw Error("BACKUP_DATA_CHANGED");
  const seen = new Set<string>(),
    verified = new Set<string>(),
    actualHash = sha256.create();
  const unzip = new Unzip((file) => {
    const target = expected.get(file.name);
    if (!target || seen.has(file.name) || file.compression !== 0)
      throw Error("BACKUP_VERIFY_FAILED");
    seen.add(file.name);
    let size = 0;
    const digest = sha256.create();
    file.ondata = (err, bytes, final) => {
      if (err) throw err;
      check();
      size += bytes.byteLength;
      if (size > target.size || bytes.byteLength > FILE_CHUNK_BYTES)
        throw Error("BACKUP_VERIFY_FAILED");
      digest.update(bytes);
      if (final) {
        if (size !== target.size || hex(digest.digest()) !== target.hash)
          throw Error("BACKUP_VERIFY_FAILED");
        verified.add(file.name);
      }
    };
    file.start();
  });
  unzip.register(UnzipPassThrough);
  let read = 0;
  for await (const bytes of sink.read()) {
    check();
    if (bytes.byteLength > FILE_CHUNK_BYTES)
      throw Error("BACKUP_CHUNK_TOO_LARGE");
    read += bytes.byteLength;
    actualHash.update(bytes);
    unzip.push(bytes, false);
    await yieldToUI();
  }
  unzip.push(new Uint8Array(), true);
  check();
  if (
    read !== written ||
    hex(actualHash.digest()) !== expectedArchiveHash ||
    verified.size !== expected.size
  )
    throw Error("BACKUP_VERIFY_FAILED");
  return manifest;
}
