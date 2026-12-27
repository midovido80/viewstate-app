import JSZip from "jszip";

export interface BackupSnapshot {
  storage: Record<string, string>;
  tables: Record<string, unknown[]>;
  database?: Uint8Array;
}
export interface BackupFile {
  uri: string;
  version: string;
  size: number;
  read(): Promise<Uint8Array>;
  chunks?(): AsyncIterable<Uint8Array>;
}
export interface BackupPort {
  assertActive(): void;
  snapshot(): Promise<BackupSnapshot>;
  files(): Promise<BackupFile[]>;
  hash?(bytes: Uint8Array): Promise<string>;
}
export const BACKUP_MAX_BYTES = 128 * 1024 * 1024;

export function backupReferences(
  value: unknown,
  found = new Set<string>(),
): Set<string> {
  if (typeof value === "string") {
    if (
      /^(file:|content:|ph:|viewstate-web-attachment:|viewstate-cloud-media:)/.test(
        value,
      )
    )
      found.add(value);
    else if (/^\s*[\[{]/.test(value)) {
      try {
        backupReferences(JSON.parse(value), found);
      } catch {}
    }
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) backupReferences(item, found);
  }
  return found;
}

export async function buildManualBackup(
  port: BackupPort,
  profile: unknown,
  progress?: (files: number) => void,
) {
  port.assertActive();
  const before = await port.snapshot();
  const files = (await port.files()).sort((a, b) => a.uri.localeCompare(b.uri));
  const initialFiles = JSON.stringify(files.map((f) => [f.uri, f.version]));
  if (new Set(files.map((f) => f.uri)).size !== files.length)
    throw Error("BACKUP_FILE_LIST_INVALID");
  const zip = new JSZip();
  const raw = JSON.stringify({
    storage: before.storage,
    tables: before.tables,
    profile,
  });
  let size = raw.length * 3 + (before.database?.byteLength ?? 0);
  const checkSize = () => {
    if (size > BACKUP_MAX_BYTES) throw Error("BACKUP_TOO_LARGE");
  };
  checkSize();
  zip.file("data.json", raw);
  if (before.database) zip.file("database.sqlite", before.database);
  const media: {
    uri: string;
    entry: string;
    bytes: number;
    cloudUri?: string;
  }[] = [];
  for (const file of files) {
    port.assertActive();
    if (!Number.isSafeInteger(file.size) || file.size < 0)
      throw Error("BACKUP_FILE_LIST_INVALID");
    if (size + file.size > BACKUP_MAX_BYTES) throw Error("BACKUP_TOO_LARGE");
    const bytes = await file.read();
    if (bytes.byteLength !== file.size) throw Error("BACKUP_DATA_CHANGED");
    size += bytes.byteLength;
    checkSize();
    const entry = `media/${String(media.length + 1).padStart(6, "0")}.bin`;
    zip.file(entry, bytes);
    const hash = await port.hash?.(bytes);
    if (hash !== undefined && !/^[0-9a-f]{64}$/.test(hash))
      throw Error("BACKUP_VERIFY_FAILED");
    media.push({
      uri: file.uri,
      entry,
      bytes: bytes.byteLength,
      ...(hash ? { cloudUri: "viewstate-cloud-media:" + hash } : {}),
    });
    progress?.(media.length);
  }
  const available = new Set(
    media.flatMap((f) => (f.cloudUri ? [f.uri, f.cloudUri] : [f.uri])),
  );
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
  zip.file("manifest.json", JSON.stringify(manifest));
  zip.file(
    "README.txt",
    "ViewState recovery archive v1. Contains private device data, drafts and attachments. Keep it private. URI mappings are in manifest.json. This archive does not contain login credentials. Automatic restore is not provided by this version. A partial archive lists unavailable files in manifest.json; never treat it as a complete backup.\n",
  );
  const bytes = await zip.generateAsync({
    type: "uint8array",
    compression: "STORE",
    streamFiles: true,
  });
  port.assertActive();
  const after = await port.snapshot();
  const currentFiles = (await port.files()).sort((a, b) =>
    a.uri.localeCompare(b.uri),
  );
  if (
    JSON.stringify([before.storage, before.tables]) !==
      JSON.stringify([after.storage, after.tables]) ||
    initialFiles !== JSON.stringify(currentFiles.map((f) => [f.uri, f.version]))
  )
    throw Error("BACKUP_DATA_CHANGED");
  const verified = await JSZip.loadAsync(bytes, { checkCRC32: true });
  if (
    Object.keys(verified.files).filter((name) => !verified.files[name].dir)
      .length !==
    media.length + (before.database ? 4 : 3)
  )
    throw Error("BACKUP_VERIFY_FAILED");
  port.assertActive();
  return { bytes, manifest };
}
