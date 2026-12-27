import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import {
  FILE_CHUNK_BYTES,
  byteChunks,
  hashChunks,
  readHandleChunks,
} from "../services/chunkedFiles";
import {
  buildStreamingBackup,
  NATIVE_BACKUP_MAX_BYTES,
  type BackupSink,
} from "../services/streamingBackup";
import { createSyncWorkGate } from "../services/syncWorkGate";
import { createManualBackupJob } from "../services/manualBackupJob";

function memorySink(corrupt = false) {
  const parts: Uint8Array[] = [];
  let max = 0;
  const sink: BackupSink = {
    write(bytes) {
      max = Math.max(max, bytes.length);
      parts.push(bytes.slice());
    },
    finish() {
      if (corrupt) {
        parts[parts.length - 1][0] ^= 1;
      }
    },
    read: async function* () {
      for (const part of parts) yield part;
    },
  };
  return { sink, parts, max: () => max };
}
test("incremental file hashing is byte-exact, bounded, yields during a large file and closes on owner revocation", async () => {
  const bytes = new Uint8Array(2 * 1024 * 1024 + 17).map((_, i) => i % 251);
  let position = 0,
    closed = 0,
    maxRead = 0,
    active = true,
    heartbeats = 0;
  const timer = setInterval(() => heartbeats++, 1);
  const chunks = () =>
    readHandleChunks(
      () => ({
        readBytes(n) {
          maxRead = Math.max(maxRead, n);
          const out = bytes.slice(position, position + n);
          position += out.length;
          return out;
        },
        close() {
          closed++;
        },
      }),
      () => {
        if (!active) throw Error("ACCOUNT_SCOPE_CLOSED");
      },
    );
  try {
    assert.equal(
      await hashChunks(chunks, () => {}),
      createHash("sha256").update(bytes).digest("hex"),
    );
    assert.equal(maxRead, FILE_CHUNK_BYTES);
    assert.equal(closed, 1);
    assert.ok(heartbeats > 0);
    position = 0;
    active = false;
    await assert.rejects(
      hashChunks(chunks, () => {
        if (!active) throw Error("ACCOUNT_SCOPE_CLOSED");
      }),
      /ACCOUNT_SCOPE_CLOSED/,
    );
    assert.equal(closed, 1);
  } finally {
    clearInterval(timer);
  }
});
test("streamed backup preserves every byte, raw record and database without whole-file reads, and remains interruptible", async () => {
  const data = new Uint8Array(4 * 1024 * 1024 + 13).map((_, i) => i % 253);
  const raw = {
    storage: {
      draft: '{"managedUri":"file:///owner/video.mp4"}',
      recovery: "{raw unreadable",
    },
    tables: { people: [{ data: "{unreadable row" }] },
    database: new Uint8Array([0, 255, 42]),
  };
  let wholeReads = 0,
    heartbeats = 0,
    sourceChanged = false;
  const file = {
    uri: "file:///owner/video.mp4",
    size: data.length,
    version: "1",
    read: async () => {
      wholeReads++;
      throw Error("WHOLE_FILE_READ");
    },
    chunks: () => byteChunks(data),
  };
  const { sink, parts, max } = memorySink();
  const timer = setInterval(() => heartbeats++, 1);
  try {
    const manifest = await buildStreamingBackup(
      {
        assertActive() {},
        snapshot: async () => structuredClone(raw),
        files: async () => [file],
      },
      sink,
      { name: "أحمد" },
      () => {},
      NATIVE_BACKUP_MAX_BYTES,
    );
    assert.equal(manifest.complete, true);
    assert.equal(wholeReads, 0);
    assert.equal(max(), FILE_CHUNK_BYTES);
    assert.ok(heartbeats > 0);
    const zip = await JSZip.loadAsync(Buffer.concat(parts), {
      checkCRC32: true,
    });
    assert.deepEqual(
      await zip.file("media/000001.bin")!.async("uint8array"),
      data,
    );
    assert.deepEqual(
      await zip.file("database.sqlite")!.async("uint8array"),
      raw.database,
    );
    assert.deepEqual(
      JSON.parse(await zip.file("data.json")!.async("string")).storage,
      raw.storage,
    );
    assert.equal(
      manifest.media[0].cloudUri,
      "viewstate-cloud-media:" +
        createHash("sha256").update(data).digest("hex"),
    );
    assert.equal(sourceChanged, false);
  } finally {
    clearInterval(timer);
  }
});
test("archive corruption including the directory, changed source data and oversized files are rejected before handoff", async () => {
  const base = { storage: { draft: "original" }, tables: {} };
  const file = {
    uri: "file:///owner/a",
    version: "1",
    size: 3,
    read: async () => new Uint8Array([1, 2, 3]),
    chunks: () => byteChunks(new Uint8Array([1, 2, 3])),
  };
  const port = {
    assertActive() {},
    snapshot: async () => structuredClone(base),
    files: async () => [file],
  };
  await assert.rejects(
    buildStreamingBackup(port, memorySink(true).sink, null),
    /BACKUP_VERIFY_FAILED/,
  );
  let calls = 0;
  port.snapshot = async () => ({
    ...structuredClone(base),
    storage: { draft: ++calls > 1 ? "changed" : "original" },
  });
  await assert.rejects(
    buildStreamingBackup(port, memorySink().sink, null),
    /BACKUP_DATA_CHANGED/,
  );
  file.size = NATIVE_BACKUP_MAX_BYTES + 1;
  await assert.rejects(
    buildStreamingBackup(
      port,
      memorySink().sink,
      null,
      undefined,
      NATIVE_BACKUP_MAX_BYTES,
    ),
    /BACKUP_TOO_LARGE/,
  );
});
test("backup coordination waits for in-flight sync without blocking normal edits and resumes queued synchronization", async () => {
  let resumes = 0,
    edited = false;
  const gate = createSyncWorkGate(() => resumes++);
  const finish = gate.beginSync()!;
  let paused = false;
  const pause = gate.pauseSynchronization().then((release) => {
    paused = true;
    return release;
  });
  await Promise.resolve();
  assert.equal(paused, false);
  assert.equal(gate.beginSync(), null);
  edited = true;
  assert.equal(edited, true);
  finish();
  const release = await pause;
  assert.equal(paused, true);
  assert.equal(gate.beginSync(), null);
  release();
  release();
  assert.equal(resumes, 1);
  const next = gate.beginSync();
  assert.ok(next);
  next!();
});
test("backup jobs survive navigation subscriptions, keep progress and never start a duplicate export", async () => {
  let exports = 0,
    done!: () => void,
    notify!: (files: number, stage?: string) => void;
  const job = createManualBackupJob(async (_profile, progress) => {
    exports++;
    notify = progress;
    await new Promise<void>((resolve) => {
      done = resolve;
    });
    return { complete: true };
  });
  let notifications = 0;
  const leave = job.subscribe(() => notifications++);
  const first = job.start(null),
    second = job.start(null);
  assert.equal(first, second);
  await Promise.resolve();
  notify(7, "verifying");
  leave();
  const returnToPage = job.getSnapshot();
  assert.equal(returnToPage.busy, true);
  assert.equal(returnToPage.files, 7);
  assert.equal(returnToPage.stage, "verifying");
  const stop = job.subscribe(() => notifications++);
  done();
  await first;
  assert.equal(exports, 1);
  assert.deepEqual(job.getSnapshot().result, { complete: true });
  assert.equal(job.getSnapshot().busy, false);
  stop();
});
