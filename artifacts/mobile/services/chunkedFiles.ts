import { sha256 } from "@noble/hashes/sha256";

export const FILE_CHUNK_BYTES = 64 * 1024;
let lastYield = 0;
let pendingYield: Promise<void> | null = null;
export function yieldToUI(): Promise<void> {
  if (pendingYield) return pendingYield;
  const now =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (now - lastYield < 8) return Promise.resolve();
  pendingYield = new Promise<void>((resolve) =>
    setTimeout(() => {
      lastYield =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      pendingYield = null;
      resolve();
    }, 0),
  );
  return pendingYield;
}
export type ChunkSource = () => AsyncIterable<Uint8Array>;
export interface ReadHandle {
  readBytes(length: number): Uint8Array;
  close(): void;
}
export async function* readHandleChunks(
  open: () => ReadHandle,
  assertActive: () => void,
): AsyncIterable<Uint8Array> {
  assertActive();
  const handle = open();
  try {
    while (true) {
      await yieldToUI();
      assertActive();
      const bytes = handle.readBytes(FILE_CHUNK_BYTES);
      if (!bytes.byteLength) return;
      if (bytes.byteLength > FILE_CHUNK_BYTES)
        throw Error("FILE_CHUNK_TOO_LARGE");
      yield bytes;
    }
  } finally {
    handle.close();
  }
}
export async function* byteChunks(
  bytes: Uint8Array,
): AsyncIterable<Uint8Array> {
  for (let i = 0; i < bytes.byteLength; i += FILE_CHUNK_BYTES) {
    await yieldToUI();
    yield bytes.subarray(i, i + FILE_CHUNK_BYTES);
  }
}
export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
}
export async function hashChunks(
  source: ChunkSource,
  assertActive: () => void,
): Promise<string> {
  const digest = sha256.create();
  for await (const bytes of source()) {
    assertActive();
    if (bytes.byteLength > FILE_CHUNK_BYTES)
      throw Error("FILE_CHUNK_TOO_LARGE");
    digest.update(bytes);
    await yieldToUI();
  }
  assertActive();
  return hex(digest.digest());
}
