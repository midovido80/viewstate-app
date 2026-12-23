import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import {
  BACKUP_MAX_BYTES,
  buildManualBackup,
  type BackupPort,
  type BackupSnapshot,
} from "../services/manualBackup";
import {
  workspaceSyncDiagnosticCode,
  workspaceSyncPhaseLabel,
  workspaceSyncProblem,
} from "../services/workspaceSyncStatus";

function fixture() {
  const snapshot: BackupSnapshot = {
    storage: {
      draft: '{"name":"أحمد","managedUri":"file:///owner/draft.jpg"}',
      recovery: "{damaged raw text",
    },
    tables: {
      properties: [
        {
          id: "p",
          data: '{"attachments":[{"managedUri":"file:///owner/video.mp4"}]}',
        },
      ],
      people: [{ id: "unreadable", data: "{keep this raw row" }],
    },
    database: new Uint8Array([83, 81, 76, 105, 116, 101]),
  };
  const media = new Map([
    ["file:///owner/draft.jpg", new Uint8Array([255, 0, 128])],
    ["file:///owner/video.mp4", new Uint8Array([0, 255, 42, 128])],
    ["file:///owner/orphan.bin", new Uint8Array([12])],
  ]);
  const port: BackupPort = {
    assertActive() {},
    snapshot: async () => structuredClone(snapshot),
    files: async () =>
      [...media].map(([uri, bytes]) => ({
        uri,
        version: "1",
        size: bytes.length,
        read: async () => bytes.slice(),
      })),
  };
  return { snapshot, media, port };
}

test("backup preserves raw malformed records, drafts, recovery state, database and all attachment bytes without source writes", async () => {
  const { snapshot, media, port } = fixture();
  const before = structuredClone(snapshot);
  const { bytes, manifest } = await buildManualBackup(port, { name: "أحمد" });
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  assert.equal(manifest.complete, true);
  assert.deepEqual(manifest.missing, []);
  const raw = JSON.parse(await zip.file("data.json")!.async("string"));
  assert.deepEqual(raw.storage, snapshot.storage);
  assert.deepEqual(raw.tables, snapshot.tables);
  assert.equal(raw.profile.name, "أحمد");
  assert.deepEqual(
    await zip.file("database.sqlite")!.async("uint8array"),
    snapshot.database,
  );
  for (const file of manifest.media)
    assert.deepEqual(
      await zip.file(file.entry)!.async("uint8array"),
      media.get(file.uri),
    );
  assert.deepEqual(snapshot, before);
});

test("unavailable local, web and cloud-only files are listed and never reported as a complete backup", async () => {
  const { snapshot, media, port } = fixture();
  media.delete("file:///owner/video.mp4");
  snapshot.storage.more = JSON.stringify({
    managedUri: "viewstate-web-attachment:missing",
    other: "viewstate-cloud-media:" + "a".repeat(64),
  });
  const result = await buildManualBackup(port, null);
  assert.equal(result.manifest.complete, false);
  assert.equal(result.manifest.missing.length, 3);
  assert.equal(result.manifest.media.length, 2);
});

test("canonical cloud references in sync history resolve to the identical local attachment bytes", async () => {
  const { snapshot, media, port } = fixture();
  port.hash = async (bytes) => createHash("sha256").update(bytes).digest("hex");
  const hash = await port.hash(media.get("file:///owner/video.mp4")!);
  snapshot.storage.syncHistory = JSON.stringify({
    base: { managedUri: "viewstate-cloud-media:" + hash },
  });
  const result = await buildManualBackup(port, null);
  assert.equal(result.manifest.complete, true);
  assert.ok(
    result.manifest.media.some(
      (file) =>
        file.uri === "file:///owner/video.mp4" &&
        file.cloudUri === "viewstate-cloud-media:" + hash,
    ),
  );
});

test("backup refuses changed data, attachment versions and closed owners", async () => {
  for (const kind of ["storage", "table", "media", "owner"] as const) {
    const { snapshot, port } = fixture();
    const files = await port.files();
    let active = true;
    port.assertActive = () => {
      if (!active) throw Error("ACCOUNT_SCOPE_CLOSED");
    };
    port.files = async () => files;
    const read = files[0].read;
    files[0].read = async () => {
      if (kind === "storage") snapshot.storage.draft = "new edit";
      if (kind === "table") snapshot.tables.people.push({ id: "new" });
      if (kind === "media") files[0].version = "2";
      if (kind === "owner") active = false;
      return read();
    };
    await assert.rejects(
      buildManualBackup(port, null),
      kind === "owner" ? /ACCOUNT_SCOPE_CLOSED/ : /BACKUP_DATA_CHANGED/,
    );
  }
});

test("oversized media is rejected before allocating it and unreadable files do not become successful exports", async () => {
  const { port } = fixture();
  let reads = 0;
  port.files = async () => [
    {
      uri: "file:///owner/large.mp4",
      version: "1",
      size: BACKUP_MAX_BYTES + 1,
      read: async () => {
        reads++;
        return new Uint8Array();
      },
    },
  ];
  await assert.rejects(buildManualBackup(port, null), /BACKUP_TOO_LARGE/);
  assert.equal(reads, 0);
  port.files = async () => [
    {
      uri: "file:///owner/unreadable.jpg",
      version: "1",
      size: 1,
      read: async () => {
        throw Error("file unavailable");
      },
    },
  ];
  await assert.rejects(buildManualBackup(port, null), /file unavailable/);
});

test("sync diagnostics retain known errors, explain native read failures and do not expose arbitrary error data", () => {
  assert.equal(
    workspaceSyncDiagnosticCode(Error("SYNC_MEDIA_MISSING"), "attachment_read"),
    "SYNC_MEDIA_MISSING",
  );
  assert.equal(
    workspaceSyncDiagnosticCode(
      Error("UNREADABLE_PERSON_STORAGE"),
      "database_read",
    ),
    "SYNC_UNREADABLE_LOCAL_DATA",
  );
  assert.equal(
    workspaceSyncDiagnosticCode(Error("damaged"), "assistant_read"),
    "SYNC_ASSISTANT_DAMAGED",
  );
  assert.equal(
    workspaceSyncProblem(Error("SYNC_ASSISTANT_DAMAGED")),
    "invalid_data",
  );
  assert.equal(
    workspaceSyncDiagnosticCode(
      Error("SQLITE_BUSY: private row"),
      "database_read",
    ),
    "SYNC_DATABASE_BUSY",
  );
  assert.equal(
    workspaceSyncDiagnosticCode(
      Error("ENOSPC private/path"),
      "attachment_write",
    ),
    "SYNC_DEVICE_STORAGE_FULL",
  );
  assert.equal(
    workspaceSyncDiagnosticCode(Error("private@example.test"), "database_read"),
    "SYNC_STAGE_DATABASE_READ",
  );
  assert.equal(
    workspaceSyncDiagnosticCode(Error("secret"), "private/path"),
    "SYNC_UNKNOWN_ERROR",
  );
  assert.equal(
    workspaceSyncPhaseLabel("database_read", true),
    "قراءة سجلات الجهاز",
  );
});
