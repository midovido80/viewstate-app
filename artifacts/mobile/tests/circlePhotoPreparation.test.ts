import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import type { Property } from "@workspace/property-domain";
const harness = {
  files: new Map<string, { size: number; bytes?: ArrayBuffer }>(),
  deleted: [] as string[],
  calls: [] as { uri: string; actions: any; options: any }[],
  tooLarge: false,
  active: true,
};
(globalThis as any).__circlePhotoHarness = harness;
const sources = new Map([
  [
    "react-native",
    `export const Platform={OS:'android'};export const Image={getSize:(uri,done)=>done(uri.endsWith('/7.jpg')?640:2400,1200)};`,
  ],
  [
    "expo-file-system",
    `export class File { constructor(uri){this.uri=uri} get exists(){return globalThis.__circlePhotoHarness.files.has(this.uri)} get size(){return globalThis.__circlePhotoHarness.files.get(this.uri)?.size??0} async arrayBuffer(){const f=globalThis.__circlePhotoHarness.files.get(this.uri);if(!f?.bytes)throw Error('ORIGINAL_BODY_READ');return f.bytes} delete(){globalThis.__circlePhotoHarness.deleted.push(this.uri);globalThis.__circlePhotoHarness.files.delete(this.uri)} }`,
  ],
  [
    "expo-image-manipulator",
    `export const SaveFormat={JPEG:'jpeg'};export async function manipulateAsync(uri,actions,options){const h=globalThis.__circlePhotoHarness;h.calls.push({uri,actions,options});const thumbnail=actions[0].resize.width<=640&&actions[0].resize.height<=640;const size=h.tooLarge?400000:options.compress===0.7?(thumbnail?50000:400000):(thumbnail?20000:200000);const output='file:///cache/output'+h.calls.length+'.jpg';h.files.set(output,{size,bytes:new ArrayBuffer(size)});return {uri:output};}`,
  ],
  [
    "expo-crypto",
    `export const CryptoDigestAlgorithm={SHA256:'SHA-256'};export const digest=(algorithm,bytes)=>{if(!(bytes instanceof Uint8Array))throw Error('NATIVE_TYPED_ARRAY_REQUIRED');return crypto.subtle.digest(algorithm,bytes)};`,
  ],
]);
registerHooks({
  resolve(specifier, context, next) {
    return sources.has(specifier)
      ? { url: "photo-test:" + specifier, shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.startsWith("photo-test:")
      ? {
          format: "module",
          source: sources.get(url.slice(11))!,
          shortCircuit: true,
        }
      : next(url, context);
  },
});
const prepareCirclePhotos: typeof import("../services/circlePhotoPreparation").prepareCirclePhotos =
  async (...args) =>
    (await import("../services/circlePhotoPreparation")).prepareCirclePhotos(
      ...args,
    );
const property = {
  attachments: Array.from({ length: 8 }, (_, i) => ({
    id: String(i),
    kind: i === 1 ? "video" : "image",
    managedUri: `file:///owned/${i}.jpg`,
    order: i,
  })),
} as unknown as Property;
function reset() {
  harness.files.clear();
  harness.deleted = [];
  harness.calls = [];
  harness.tooLarge = false;
  harness.active = true;
  for (let i = 0; i < 8; i++)
    harness.files.set(`file:///owned/${i}.jpg`, { size: (8 - i) * 1000000 });
}
const media = {
  access: {
    assertActive() {
      if (!harness.active) throw Error("INACTIVE");
    },
    assertUri(uri: string) {
      assert.ok(uri.startsWith("file:///owned/"));
    },
    cacheDirectory: "file:///cache/",
  },
  createIndexedDbWebAttachmentBlobStore() {
    throw Error("WEB_STORE_ON_NATIVE");
  },
};
test("native preparation ranks using file stats, compresses both variants within caps and cleans only generated copies", async () => {
  reset();
  const progress: number[] = [];
  const result = await prepareCirclePhotos(
    property,
    media,
    () => {},
    (done) => progress.push(done),
  );
  assert.deepEqual(
    result.map((p) => p.attachmentId),
    ["7", "6", "5", "4", "3"],
  );
  assert.deepEqual(progress, [0, 1, 2, 3, 4, 5]);
  assert.ok(
    result.every(
      (p) =>
        p.image.bytes.byteLength <= 350 * 1024 &&
        p.thumbnail.bytes.byteLength <= 40 * 1024,
    ),
  );
  assert.ok(
    harness.calls.every(
      (c) => c.options.format === "jpeg" && c.options.compress <= 0.7,
    ),
  );
  assert.ok(
    harness.calls.some((c) => c.options.compress === 0.55),
    "adaptive compression retries oversized copies",
  );
  assert.equal(harness.deleted.length, harness.calls.length);
  assert.ok(harness.deleted.every((uri) => uri.startsWith("file:///cache/")));
  assert.equal(harness.files.size, 8, "originals are unchanged");
  const small = harness.calls.filter((c) => c.uri.endsWith("/7.jpg"));
  assert.ok(
    small.every(
      (c) =>
        c.actions[0].resize.width <= 640 && c.actions[0].resize.height <= 1200,
    ),
  );
});
test("native preparation rejects missing files, stops on account changes, and cleans generated files after compression failure", async () => {
  reset();
  harness.files.delete("file:///owned/0.jpg");
  await assert.rejects(
    prepareCirclePhotos(
      property,
      media,
      () => {},
      () => {},
    ),
    /MISSING/,
  );
  reset();
  harness.tooLarge = true;
  await assert.rejects(
    prepareCirclePhotos(
      property,
      media,
      () => {},
      () => {},
    ),
    /SIZE/,
  );
  assert.equal(harness.deleted.length, 3);
  assert.equal(harness.files.size, 8);
  reset();
  await assert.rejects(
    prepareCirclePhotos(
      property,
      media,
      () => {},
      (done) => {
        if (done === 1) harness.active = false;
      },
    ),
    /INACTIVE/,
  );
  assert.equal(harness.files.size, 8);
});
