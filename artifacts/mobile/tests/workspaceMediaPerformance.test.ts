import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  createWorkspaceMedia,
  type SyncMediaPort,
} from "../services/workspaceMedia";

const digest = (bytes: ArrayBuffer) =>
  createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
function fixture() {
  const files = new Map([
    [
      "file:///owner/a",
      { version: "1", bytes: new Uint8Array([0, 128, 255, 42]).buffer },
    ],
  ]);
  const counts = {
    reads: 0,
    hashes: 0,
    uploads: 0,
    yields: 0,
    downloads: 0,
    writes: 0,
  };
  const remote = new Map<string, ArrayBuffer>();
  const port: SyncMediaPort = {
    revision: async (uri) => {
      const f = files.get(uri);
      if (!f) throw Error("SYNC_MEDIA_MISSING");
      return f.version;
    },
    yieldToUI: async () => {
      counts.yields++;
      await new Promise<void>((resolve) => setImmediate(resolve));
    },
    read: async (uri) => {
      counts.reads++;
      const f = files.get(uri);
      if (!f) throw Error("SYNC_MEDIA_MISSING");
      return f.bytes.slice(0);
    },
    hash: async (bytes) => {
      counts.hashes++;
      return digest(bytes);
    },
    upload: async (hash, bytes) => {
      counts.uploads++;
      remote.set(hash, bytes.slice(0));
    },
    download: async (hash) => {
      counts.downloads++;
      return remote.get(hash)!.slice(0);
    },
    write: async (hash, bytes) => {
      counts.writes++;
      return "file:///owner/downloaded/" + hash;
    },
  };
  const records = {
    "property/p": {
      core: { id: "p" },
      attachments: [
        { id: "a", managedUri: "file:///owner/a", mimeType: "image/jpeg" },
      ],
    },
  };
  const media = createWorkspaceMedia(port, () => {});
  return { files, counts, remote, port, records, media };
}

test("unchanged uploaded files avoid repeated reads and digests while every scan yields to the UI", async () => {
  const { media, records, counts } = fixture();
  const first = await media.encode(records);
  for (let i = 0; i < 4; i++)
    assert.deepEqual(await media.encode(records), first);
  assert.deepEqual(counts, {
    reads: 1,
    hashes: 1,
    uploads: 1,
    yields: 5,
    downloads: 0,
    writes: 0,
  });
  assert.equal(
    records["property/p"].attachments[0].managedUri,
    "file:///owner/a",
  );
  let heartbeat = false;
  setImmediate(() => {
    heartbeat = true;
  });
  await media.encode(records);
  assert.equal(heartbeat, true);
});

test("same-size file edits invalidate the cached digest and do not reuse the edited path for an older cloud version", async () => {
  const { files, media, records, counts } = fixture();
  const old = await media.encode(records);
  files.set("file:///owner/a", {
    version: "2",
    bytes: new Uint8Array([42, 255, 128, 0]).buffer,
  });
  const current = await media.encode(records);
  assert.notDeepEqual(current, old);
  assert.equal(counts.hashes, 2);
  assert.equal(counts.uploads, 2);
  const restored: any = await media.decode(old);
  assert.ok(
    restored["property/p"].attachments[0].managedUri.startsWith(
      "file:///owner/downloaded/",
    ),
  );
  assert.deepEqual(
    new Uint8Array(files.get("file:///owner/a")!.bytes),
    new Uint8Array([42, 255, 128, 0]),
  );
  assert.equal(counts.downloads, 1);
});

test("missing files and unavailable revisions never silently reuse cached media", async () => {
  const f = fixture();
  await f.media.encode(f.records);
  f.files.clear();
  await assert.rejects(f.media.encode(f.records), /SYNC_MEDIA_MISSING/);
  assert.equal(f.counts.uploads, 1);
  for (const revision of [undefined, async () => null]) {
    const f = fixture();
    f.port.revision = revision;
    await f.media.encode(f.records);
    await f.media.encode(f.records);
    assert.equal(f.counts.reads, 2);
    assert.equal(f.counts.hashes, 2);
  }
});

test("failed uploads and files changing during reading or uploading are not cached as complete", async () => {
  const f = fixture();
  f.port.upload = async () => {
    throw Error("offline");
  };
  await assert.rejects(f.media.encode(f.records), /offline/);
  await assert.rejects(f.media.encode(f.records), /offline/);
  assert.equal(f.counts.reads, 2);
  assert.equal(f.counts.hashes, 2);
  for (const stage of ["read", "upload"] as const) {
    const f = fixture();
    const work = f.port[stage];
    f.port[stage] = (async (...args: any[]) => {
      const result = await (work as any)(...args);
      f.files.get("file:///owner/a")!.version = "2";
      return result;
    }) as any;
    await assert.rejects(f.media.encode(f.records), /SYNC_LOCAL_CHANGED/);
    assert.equal(
      f.records["property/p"].attachments[0].managedUri,
      "file:///owner/a",
    );
    if (stage === "read") assert.equal(f.counts.uploads, 0);
  }
});

test("retired account scopes stop even on a cache hit and corrupt downloads are never written", async () => {
  const f = fixture();
  let active = true;
  const media = createWorkspaceMedia(f.port, () => {
    if (!active) throw Error("ACCOUNT_SCOPE_CLOSED");
  });
  await media.encode(f.records);
  f.port.yieldToUI = async () => {
    active = false;
  };
  await assert.rejects(media.encode(f.records), /ACCOUNT_SCOPE_CLOSED/);
  assert.equal(f.counts.reads, 1);
  const bad = fixture();
  bad.port.download = async () => new Uint8Array([9]).buffer;
  await assert.rejects(
    bad.media.decode({
      "property/p": {
        attachments: [
          { managedUri: "viewstate-cloud-media:" + "0".repeat(64) },
        ],
      },
    }),
    /SYNC_MEDIA_HASH_MISMATCH/,
  );
  assert.equal(bad.counts.writes, 0);
});
