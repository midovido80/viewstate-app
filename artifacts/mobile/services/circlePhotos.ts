import type {
  Property,
  PropertyAttachmentMetadata,
} from "@workspace/property-domain";
import type { CloudRequest } from "./workspaceCloud";
import { circlePropertyFacts, circleRpc } from "./circleMatchingApi";

export const CIRCLE_PHOTO_LIMIT = 5;
export const CIRCLE_PHOTO_BYTES = 350 * 1024;
export const CIRCLE_THUMB_BYTES = 40 * 1024;
const bucket = "circle-property-covers";
const uuid = /^[0-9a-f-]{36}$/;

/** a compressed publication copy; original files remain in the owner's workspace. */
export interface PreparedCirclePhoto {
  attachmentId: string;
  sourceUri: string;
  image: { bytes: ArrayBuffer; hash: string };
  thumbnail: { bytes: ArrayBuffer; hash: string };
  preview: string;
}

/** selects by actual file size without reading original image bodies into JS memory.
 * @throws when a size is unavailable, so selection never silently omits a smaller image.
 */
export async function smallestCircleImages(
  property: Property,
  size: (image: PropertyAttachmentMetadata) => Promise<number>,
): Promise<PropertyAttachmentMetadata[]> {
  const ranked: { image: PropertyAttachmentMetadata; size: number }[] = [];
  for (const image of property.attachments ?? []) {
    if (image.kind !== "image") continue;
    const bytes = await size(image);
    if (!Number.isSafeInteger(bytes) || bytes <= 0)
      throw Error("CIRCLE_PHOTO_MISSING");
    ranked.push({ image, size: bytes });
  }
  return ranked
    .sort(
      (a, b) =>
        a.size - b.size ||
        a.image.order - b.image.order ||
        a.image.id.localeCompare(b.image.id),
    )
    .slice(0, CIRCLE_PHOTO_LIMIT)
    .map(({ image }) => image);
}

/** converts only bounded, compressed copies to an in-memory display URI. */
export function photoDataUri(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let at = 0; at < bytes.length; at += 8192)
    binary += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

/** uploads serially and atomically publishes facts with up to five reviewed images.
 * @throws on changed attachments, invalid copies, failed uploads or publication conflicts.
 */
export async function publishCirclePhotos(
  request: CloudRequest,
  owner: string,
  circle: string,
  property: Property,
  operation: string,
  photos: readonly PreparedCirclePhoto[],
) {
  const facts = circlePropertyFacts(property);
  if (
    !facts ||
    !uuid.test(owner) ||
    !uuid.test(circle) ||
    photos.length > CIRCLE_PHOTO_LIMIT ||
    new Set(photos.map((p) => p.attachmentId)).size !== photos.length
  )
    throw Error("CIRCLE_PHOTO_INVALID");
  for (const photo of photos) {
    if (
      !property.attachments?.some(
        (a) =>
          a.id === photo.attachmentId &&
          a.kind === "image" &&
          a.managedUri === photo.sourceUri,
      )
    )
      throw Error("CIRCLE_PHOTO_CHANGED");
    for (const [copy, max] of [
      [photo.image, CIRCLE_PHOTO_BYTES],
      [photo.thumbnail, CIRCLE_THUMB_BYTES],
    ] as const) {
      if (
        !/^[a-f0-9]{64}$/.test(copy.hash) ||
        !copy.bytes.byteLength ||
        copy.bytes.byteLength > max
      )
        throw Error("CIRCLE_PHOTO_INVALID");
    }
  }
  const objects = photos.map((photo) => ({
    image: `${circle}/${owner}/${photo.image.hash}.jpg`,
    thumbnail: `${circle}/${owner}/${photo.thumbnail.hash}.jpg`,
  }));
  const uploaded = new Set<string>();
  for (let i = 0; i < photos.length; i++) {
    for (const variant of ["image", "thumbnail"] as const) {
      const path = objects[i][variant];
      if (uploaded.has(path)) continue;
      const response = await request(`/storage/v1/object/${bucket}/${path}`, {
        method: "POST",
        body: photos[i][variant].bytes,
        contentType: "image/jpeg",
        allowedStatus: [400, 409],
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        if (
          response.status !== 409 &&
          error?.error !== "Duplicate" &&
          error?.code !== "Duplicate"
        )
          throw Error("CIRCLE_PHOTO_UPLOAD_FAILED");
      }
      uploaded.add(path);
    }
  }
  const revision = await circleRpc<number>(
    request,
    "vs_circle_my_publication",
    { p_circle: circle, p_source: facts.core.id },
  );
  await circleRpc(request, "vs_circle_publish_photos", {
    p_circle: circle,
    p_source: facts.core.id,
    p_expected: revision,
    p_operation: operation,
    p_facts: facts,
    p_photos: objects,
    p_approved: photos.length > 0,
  });
}

/** member-authorized paths; the server returns no original workspace filenames. */
export interface CirclePhotoPaths {
  image: string;
  thumbnail: string;
}

/** bounded LRU of compressed display bytes, isolated by account request identity. */
export class CirclePhotoCache {
  private items = new Map<
    string,
    { uri: string; bytes: number; expires: number }
  >();
  private bytes = 0;
  constructor(
    private maxBytes = 4 * 1024 * 1024,
    private ttl = 120_000,
    private now = Date.now,
  ) {}
  get(key: string) {
    const item = this.items.get(key);
    if (!item) return;
    this.remove(key);
    if (item.expires <= this.now()) return;
    this.items.set(key, item);
    this.bytes += item.bytes;
    return item.uri;
  }
  set(key: string, uri: string) {
    this.remove(key);
    const bytes = uri.length * 2;
    if (bytes > this.maxBytes) return;
    for (const [id, item] of this.items)
      if (item.expires <= this.now()) this.remove(id);
    while (this.bytes + bytes > this.maxBytes || this.items.size >= 30)
      this.remove(this.items.keys().next().value!);
    this.items.set(key, { uri, bytes, expires: this.now() + this.ttl });
    this.bytes += bytes;
  }
  clear() {
    this.items.clear();
    this.bytes = 0;
  }
  private remove(key: string) {
    const item = this.items.get(key);
    if (item) this.bytes -= item.bytes;
    this.items.delete(key);
  }
}

let caches = new WeakMap<CloudRequest, CirclePhotoCache>();
let cacheEpoch = 0;
/** drops private display bytes on account changes and when the app leaves the foreground. */
export function clearCirclePhotoCaches() {
  caches = new WeakMap();
  cacheEpoch++;
}

/** rechecks membership and current publication before serving even a cached image.
 * @throws when authorization fails, a path is invalid or the publication has changed.
 */
export async function readCirclePhoto(
  request: CloudRequest,
  circle: string,
  property: string,
  index: number,
  variant: "image" | "thumbnail",
): Promise<{ uri: string; count: number }> {
  const epoch = cacheEpoch;
  const paths = await circleRpc<CirclePhotoPaths[]>(
    request,
    "vs_circle_get_photos",
    { p_circle: circle, p_property: property },
  );
  if (
    !uuid.test(circle) ||
    !Array.isArray(paths) ||
    paths.length > 5 ||
    !Number.isInteger(index) ||
    index < 0
  )
    throw Error("CIRCLE_PHOTO_UNAVAILABLE");
  if (paths.length === 0) throw Error("CIRCLE_PHOTO_EMPTY");
  if (!paths[index]) throw Error("CIRCLE_PHOTO_UNAVAILABLE");
  const path = paths[index][variant];
  if (!new RegExp(`^${circle}/[0-9a-f-]{36}/[0-9a-f]{64}\\.jpg$`).test(path))
    throw Error("CIRCLE_PHOTO_INVALID");
  let cache = caches.get(request);
  if (!cache) {
    cache = new CirclePhotoCache();
    caches.set(request, cache);
  }
  const cached = cache.get(path);
  if (epoch !== cacheEpoch) throw Error("CIRCLE_PHOTO_INACTIVE");
  if (cached) return { uri: cached, count: paths.length };
  const response = await request(
    `/storage/v1/object/authenticated/${bucket}/${path}`,
  );
  const bytes = await response.arrayBuffer();
  const max =
    variant === "thumbnail" && paths[index].thumbnail !== paths[index].image
      ? CIRCLE_THUMB_BYTES
      : 2097152;
  if (!bytes.byteLength || bytes.byteLength > max || epoch !== cacheEpoch)
    throw Error("CIRCLE_PHOTO_INVALID");
  const uri = photoDataUri(bytes);
  cache.set(path, uri);
  return { uri, count: paths.length };
}
