import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";
import { createWorkspaceMedia } from "../services/workspaceMedia";

let state: any;
class Directory {
  uri: string;
  constructor(first: any, ...parts: string[]) {
    this.uri =
      (typeof first === "string" ? first : first.uri).replace(/\/$/, "") +
      "/" +
      parts.join("/") +
      "/";
  }
  create() {}
}
class File {
  uri: string;
  constructor(first: any, ...parts: string[]) {
    this.uri = parts.length
      ? (typeof first === "string" ? first : first.uri).replace(/\/$/, "") +
        "/" +
        parts.join("/")
      : String(first);
  }
  get exists() {
    return state.files.has(this.uri);
  }
  delete() {
    state.deleted.push(this.uri);
    state.files.delete(this.uri);
  }
  bytes() {
    throw Error("WHOLE_FILE_READ_FORBIDDEN");
  }
  open() {
    const bytes = state.files.get(this.uri);
    if (!bytes) throw Error("missing");
    let offset = 0;
    state.opens++;
    return {
      readBytes(length: number) {
        state.maxRead = Math.max(state.maxRead, length);
        const result = bytes.slice(offset, offset + length);
        offset += result.length;
        return result;
      },
      close() {
        state.closes++;
      },
    };
  }
}
const native: any = {
  Directory,
  File,
  copyAsync: async ({ from, to }: any) => {
    assert.ok(!state.files.has(to));
    state.files.set(to, state.files.get(from).slice());
    state.copies++;
    if (state.changeDuringCopy) {
      state.files.set(from, new Uint8Array([9, 9, 9]));
      state.revision = "2";
    }
  },
  moveAsync: async ({ from, to }: any) => {
    assert.ok(!state.files.has(to));
    state.files.set(to, state.files.get(from));
    state.files.delete(from);
    state.moves++;
  },
  createUploadTask: (url: string, uri: string, options: any) => ({
    cancelAsync: async () => {
      state.cancelled++;
    },
    uploadAsync: async () => {
      state.requests.push({ url, uri, options });
      state.onUpload?.();
      if (state.stall) return new Promise(() => {});
      if (state.status === 201)
        state.remote.set(url.split("/").pop(), state.files.get(uri).slice());
      return { status: state.status, body: "{}" };
    },
  }),
  createDownloadResumable: (url: string, uri: string, options: any) => ({
    cancelAsync: async () => {
      state.cancelled++;
    },
    downloadAsync: async () => {
      state.downloads++;
      state.requests.push({ url, uri, options });
      const bytes = state.remote.get(url.split("/").pop());
      if (!bytes) return { status: 404 };
      state.files.set(uri, bytes.slice());
      return { status: 200, uri };
    },
  }),
};
(globalThis as any).__streamNative = native;
const stubs = new Map([
  [
    "expo-file-system",
    "const f=globalThis.__streamNative;export const Directory=f.Directory,File=f.File,Paths={document:'file:///documents/',cache:'file:///cache/'};",
  ],
  [
    "expo-file-system/legacy",
    "const f=globalThis.__streamNative;export const copyAsync=f.copyAsync,moveAsync=f.moveAsync,createUploadTask=f.createUploadTask,createDownloadResumable=f.createDownloadResumable,FileSystemSessionType={FOREGROUND:1},FileSystemUploadType={BINARY_CONTENT:0};",
  ],
  ["expo-crypto", "let id=0;export const randomUUID=()=> 'test-'+(++id);"],
]);
registerHooks({
  resolve(id, ctx, next) {
    return stubs.has(id)
      ? { url: "stream-native:" + id, shortCircuit: true }
      : next(id, ctx);
  },
  load(url, ctx, next) {
    return url.startsWith("stream-native:")
      ? {
          format: "module",
          source: stubs.get(url.slice(14))!,
          shortCircuit: true,
        }
      : next(url, ctx);
  },
});
const source = "file:///documents/owner/properties/p/attachments/a.mp4";
const digest = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
async function fixture() {
  state = {
    files: new Map([[source, new Uint8Array(131089).map((_, i) => i % 251)]]),
    remote: new Map(),
    active: true,
    revision: "1",
    status: 201,
    deleted: [],
    requests: [],
    copies: 0,
    moves: 0,
    downloads: 0,
    cancelled: 0,
    opens: 0,
    closes: 0,
    maxRead: 0,
  };
  const s = state;
  const assertActive = () => {
    if (!s.active) throw Error("ACCOUNT_SCOPE_CLOSED");
  };
  const { createNativeWorkspaceTransfer } =
    await import("../services/nativeWorkspaceTransfer");
  const transfer = createNativeWorkspaceTransfer(
    { scope: { userId: "owner", assertActive }, mediaDirectory: "owner" },
    { url: "https://synthetic.invalid", publishableKey: "public" },
    async () => {
      if (s.revokeAtToken) s.active = false;
      return "synthetic-token";
    },
    () => {},
  );
  const never = async () => {
    throw Error("BUFFER_FALLBACK_FORBIDDEN");
  };
  const media = createWorkspaceMedia(
    {
      ...transfer,
      revision: async () => s.revision,
      read: never,
      hash: never,
      upload: never,
      download: never,
      write: never,
    },
    assertActive,
  );
  const records = {
    "property/p": {
      core: { id: "p" },
      attachments: [{ id: "a", managedUri: source, mimeType: "video/mp4" }],
    },
  };
  return { s, transfer, media, records, original: s.files.get(source).slice() };
}
test("first native sync hashes bounded chunks and uploads an immutable private copy without binary JS requests", async () => {
  const { s, media, records, original } = await fixture();
  const result: any = await media.encode(records),
    hash = digest(original);
  assert.equal(
    result["property/p"].attachments[0].managedUri,
    "viewstate-cloud-media:" + hash,
  );
  assert.deepEqual(s.remote.get(hash), original);
  assert.deepEqual(s.files.get(source), original);
  assert.equal(s.requests.length, 1);
  assert.ok(s.requests[0].uri.startsWith("file:///cache/owner/"));
  assert.equal(
    s.requests[0].options.headers.Authorization,
    "Bearer synthetic-token",
  );
  assert.equal(s.requests[0].options.headers["Content-Type"], "video/mp4");
  assert.equal(s.maxRead, 65536);
  assert.equal(s.opens, s.closes);
  assert.ok(s.deleted.every((uri: string) => uri.startsWith("file:///cache/")));
  await media.encode(records);
  assert.equal(s.copies, 1);
  assert.equal(s.requests.length, 1);
});
test("existing cloud media is checked from a streamed download; a wrong object is never accepted or replaced", async () => {
  for (const corrupt of [false, true]) {
    const { s, media, records, original } = await fixture();
    const hash = digest(original);
    s.status = 409;
    s.remote.set(hash, corrupt ? new Uint8Array([9]) : original.slice());
    if (corrupt)
      await assert.rejects(media.encode(records), /SYNC_MEDIA_HASH_MISMATCH/);
    else await media.encode(records);
    assert.equal(s.downloads, 1);
    assert.equal(s.moves, 0);
    assert.deepEqual(s.files.get(source), original);
    assert.deepEqual(
      s.remote.get(hash),
      corrupt ? new Uint8Array([9]) : original,
    );
    assert.ok(
      s.deleted.every((uri: string) => uri.startsWith("file:///cache/")),
    );
  }
});
test("downloaded files become durable only after matching SHA-256 and never overwrite a source file", async () => {
  for (const corrupt of [false, true]) {
    const { s, media, original } = await fixture();
    const hash = digest(original);
    s.remote.set(hash, corrupt ? new Uint8Array([7]) : original);
    const cloud = {
      "property/p": {
        attachments: [
          {
            managedUri: "viewstate-cloud-media:" + hash,
            mimeType: "video/mp4",
          },
        ],
      },
    };
    if (corrupt) {
      await assert.rejects(media.decode(cloud), /SYNC_MEDIA_HASH_MISMATCH/);
      assert.equal(s.moves, 0);
    } else {
      const local: any = await media.decode(cloud);
      const uri = local["property/p"].attachments[0].managedUri;
      assert.ok(uri.startsWith("file:///documents/owner/synced/"));
      assert.notEqual(uri, source);
      assert.deepEqual(s.files.get(uri), original);
      assert.equal(s.moves, 1);
    }
    assert.deepEqual(s.files.get(source), original);
  }
});
test("source changes and account revocation abort before upload while preserving the current source", async () => {
  const first = await fixture();
  first.s.changeDuringCopy = true;
  await assert.rejects(first.media.encode(first.records), /SYNC_LOCAL_CHANGED/);
  assert.equal(first.s.requests.length, 0);
  assert.deepEqual(first.s.files.get(source), new Uint8Array([9, 9, 9]));
  const second = await fixture();
  second.s.revokeAtToken = true;
  await assert.rejects(
    second.media.encode(second.records),
    /ACCOUNT_SCOPE_CLOSED/,
  );
  assert.equal(second.s.requests.length, 0);
  assert.deepEqual(second.s.files.get(source), second.original);
});
test("stalled native transfers are cancelled without writing a record or deleting the source", async (t) => {
  const { s, transfer, original } = await fixture();
  const hash = await transfer.hashFile(source);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  s.stall = true;
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  s.onUpload = started;
  const pending = transfer.uploadFile(hash, source, "video/mp4");
  const rejected = assert.rejects(pending, /ACCOUNT_CONNECTION_UNAVAILABLE/);
  await ready;
  t.mock.timers.tick(5 * 60 * 1000);
  await rejected;
  assert.equal(s.cancelled, 1);
  assert.deepEqual(s.files.get(source), original);
  await transfer.releaseFile(source);
});
