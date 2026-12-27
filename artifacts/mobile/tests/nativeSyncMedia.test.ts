import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire, registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const nativeRequire = createRequire(import.meta.url);
const cryptoRoot = dirname(nativeRequire.resolve("expo-crypto/package.json"));
let nativeCalls = 0;
const nativeModule = {
  digest(algorithm: string, output: Uint8Array, input: Uint8Array) {
    nativeCalls++;
    if (!(input instanceof Uint8Array))
      throw TypeError("Native digest data must be a TypedArray");
    assert.equal(algorithm, "SHA-256");
    output.set(createHash("sha256").update(input).digest());
  },
};
function loadExpo(relative: string): any {
  const filename = join(cryptoRoot, "src", relative);
  const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const module = { exports: {} };
  runInNewContext("(function(require,module,exports){" + compiled + "\n})", {
    Uint8Array,
    ArrayBuffer,
    Promise,
    TypeError,
    Error,
  })(
    (id: string) =>
      id === "./ExpoCrypto"
        ? { default: nativeModule }
        : id === "./Crypto.types"
          ? loadExpo("Crypto.types.ts")
          : id === "expo-modules-core"
            ? { UnavailabilityError: Error }
            : nativeRequire(id),
    module,
    module.exports,
  );
  return module.exports;
}
const expo = loadExpo("Crypto.ts");
const fixture: any = {
  expo,
  exists: true,
  modified: 123,
  bytes: new Uint8Array([99, 0, 128, 255, 42, 88]).subarray(1, 5),
  port: null,
};
(globalThis as any).__nativeSyncMedia = fixture;
const stubs = new Map([
  [
    "./nativeWorkspaceTransfer",
    "export const createNativeWorkspaceTransfer=()=>({});",
  ],
  ["react-native", "export const Platform={OS:'android'};"],
  [
    "expo-crypto",
    "export const CryptoDigestAlgorithm={SHA256:'SHA-256'};export const digest=(...args)=>globalThis.__nativeSyncMedia.expo.digest(...args);",
  ],
  [
    "expo-file-system",
    "export const Paths={document:'file:///app/documents/'};export class Directory{uri='file:///app/documents/owner/';create(){}}export class File{get exists(){return globalThis.__nativeSyncMedia.exists}constructor(uri){this.uri=uri}info(){const f=globalThis.__nativeSyncMedia;return{size:f.bytes.byteLength,modificationTime:f.modified,creationTime:10}}async bytes(){return globalThis.__nativeSyncMedia.bytes}}",
  ],
  [
    "./attachments",
    "export const createIndexedDbWebAttachmentBlobStore=()=>{throw Error('WEB_PORT_ON_NATIVE')};",
  ],
  [
    "./propertyDeletionCleanup",
    "export const queuePropertyDeletionCleanup=()=>{throw Error('UNEXPECTED_SOURCE_WRITE')};",
  ],
  [
    "./workspaceSync",
    "export const stableSync=JSON.stringify;export const createWorkspaceSync=()=>({});",
  ],
  [
    "./workspaceCloud",
    "export const createAccountCloudRequest=()=>async()=>{throw Error('UNEXPECTED_NETWORK')};export const createWorkspaceCloud=()=>({});",
  ],
  [
    "./workspaceSnapshot",
    "export const readBusiness=()=>{},businessRecords=()=>{},fromBusinessRecords=()=>{},ASSISTANT_STORAGE_KEY='assistant',decodeAssistant=()=>{},sameBusiness=()=>true;",
  ],
  [
    "./workspaceMedia",
    "export const createWorkspaceMedia=(port)=>{globalThis.__nativeSyncMedia.port=port;return{}};",
  ],
]);
registerHooks({
  resolve(id, ctx, next) {
    return stubs.has(id)
      ? { url: "native-sync:" + id, shortCircuit: true }
      : next(id, ctx);
  },
  load(url, ctx, next) {
    return url.startsWith("native-sync:")
      ? {
          format: "module",
          source: stubs.get(url.slice(12))!,
          shortCircuit: true,
        }
      : next(url, ctx);
  },
});

test("native revision checks ownership and existence, falls back when timestamps are unavailable, and avoids copying full-buffer file reads", async () => {
  const { createWorkspaceSyncDevice } =
    await import("../services/workspaceSyncDevice");
  fixture.bytes = new Uint8Array([1, 2, 3]);
  fixture.exists = true;
  fixture.modified = 123;
  createWorkspaceSyncDevice(
    {
      scope: { kind: "google", userId: "owner", assertActive() {} },
      syncAccess: { storage: { getItem() {}, setItem() {} } },
      mediaDirectory: "owner",
    } as any,
    {
      configuration: {
        url: "https://synthetic.invalid",
        publishableKey: "public",
      },
    } as any,
  );
  const port = fixture.port;
  const uri = "file:///app/documents/owner/picture.jpg";
  assert.equal(await port.revision(uri), JSON.stringify([3, 123, 10]));
  assert.equal(await port.read(uri), fixture.bytes.buffer);
  await assert.rejects(
    port.revision("file:///app/documents/other/picture.jpg"),
    /MEDIA_OWNER_MISMATCH/,
  );
  fixture.modified = null;
  assert.equal(await port.revision(uri), null);
  fixture.exists = false;
  await assert.rejects(port.revision(uri), /SYNC_MEDIA_MISSING/);
  let yielded = false;
  const pending = port.yieldToUI().then(() => {
    yielded = true;
  });
  assert.equal(yielded, false);
  await pending;
  assert.equal(yielded, true);
  fixture.exists = true;
});

test("installed Expo digest reproduces Android's ArrayBuffer rejection and the production sync port supplies TypedArray bytes without modifying files", async () => {
  fixture.bytes = new Uint8Array([99, 0, 128, 255, 42, 88]).subarray(1, 5);
  fixture.exists = true;
  nativeCalls = 0;
  const { createWorkspaceSyncDevice } =
    await import("../services/workspaceSyncDevice");
  await assert.rejects(
    expo.digest("SHA-256", new Uint8Array([1, 2, 3]).buffer),
    /TypedArray/,
  );
  const original = fixture.bytes.slice();
  const resources = {
    scope: { kind: "google", userId: "owner", assertActive() {} },
    syncAccess: { storage: { getItem() {}, setItem() {} } },
    mediaDirectory: "owner",
  } as any;
  const device = {
    configuration: {
      url: "https://synthetic.invalid",
      publishableKey: "public",
    },
  } as any;
  const sync = createWorkspaceSyncDevice(resources, device);
  const bytes = await fixture.port.read(
    "file:///app/documents/owner/picture.jpg",
  );
  assert.deepEqual(new Uint8Array(bytes), new Uint8Array([0, 128, 255, 42]));
  const expected = createHash("sha256")
    .update(new Uint8Array([0, 128, 255, 42]))
    .digest("hex");
  assert.equal(await fixture.port.hash(bytes), expected);
  assert.equal(sync.getStage(), "attachment_hash");
  assert.deepEqual(fixture.bytes, original);
  assert.equal(nativeCalls, 2);
  for (const input of [
    new Uint8Array(),
    new TextEncoder().encode("شقة في السالمية"),
    new Uint8Array([255, 0, 1, 128]),
  ]) {
    assert.equal(
      await fixture.port.hash(input.buffer),
      createHash("sha256").update(input).digest("hex"),
    );
  }
});
