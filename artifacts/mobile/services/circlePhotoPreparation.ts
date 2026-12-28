import { Image, Platform } from "react-native";
import type {
  Property,
  PropertyAttachmentMetadata,
} from "@workspace/property-domain";
import type { MediaAccess } from "./accountMedia";
import {
  smallestCircleImages,
  photoDataUri,
  CIRCLE_PHOTO_BYTES,
  CIRCLE_THUMB_BYTES,
  type PreparedCirclePhoto,
} from "./circlePhotos";

type Media = {
  access?: MediaAccess;
  createIndexedDbWebAttachmentBlobStore(): {
    get(uri: string): Promise<Blob | undefined | null>;
  };
};

/** prepares five smallest local images serially, with bounded JPEG output and no original uploads.
 * @throws if a selected file is unavailable, the account changes or compression cannot meet its limit.
 */
export async function prepareCirclePhotos(
  property: Property,
  media: Media,
  active: () => void,
  progress: (done: number, total: number) => void,
): Promise<PreparedCirclePhoto[]> {
  const assertActive = () => {
    active();
    media.access?.assertActive();
  };
  const blobStore =
    Platform.OS === "web"
      ? media.createIndexedDbWebAttachmentBlobStore()
      : undefined;
  const selected = await smallestCircleImages(property, async (image) => {
    assertActive();
    if (blobStore) {
      const blob = await blobStore.get(image.managedUri);
      if (!blob) throw Error("CIRCLE_PHOTO_MISSING");
      return blob.size;
    }
    media.access?.assertUri(image.managedUri);
    const { File } = await import("expo-file-system");
    const file = new File(image.managedUri);
    if (!file.exists) throw Error("CIRCLE_PHOTO_MISSING");
    return file.size;
  });
  const result: PreparedCirclePhoto[] = [];
  progress(0, selected.length);
  for (const source of selected) {
    assertActive();
    result.push(await prepareOne(source));
    progress(result.length, selected.length);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  assertActive();
  return result;

  async function prepareOne(
    source: PropertyAttachmentMetadata,
  ): Promise<PreparedCirclePhoto> {
    let uri = source.managedUri;
    let objectUrl: string | undefined;
    const outputs = new Set<string>();
    try {
      if (blobStore) {
        const blob = await blobStore.get(uri);
        if (!blob) throw Error("CIRCLE_PHOTO_MISSING");
        objectUrl = URL.createObjectURL(blob);
        uri = objectUrl;
      } else media.access?.assertUri(uri);
      const dimensions = await new Promise<{ width: number; height: number }>(
        (resolve, reject) =>
          Image.getSize(
            uri,
            (width, height) => resolve({ width, height }),
            reject,
          ),
      );
      assertActive();
      const manip = await import("expo-image-manipulator");
      const crypto = await import("expo-crypto");
      async function copy(edge: number, max: number) {
        for (const quality of [0.7, 0.55, 0.4]) {
          assertActive();
          const scale = Math.min(
            1,
            edge / Math.max(dimensions.width, dimensions.height),
          );
          const image = await manip.manipulateAsync(
            uri,
            [
              {
                resize: {
                  width: Math.max(1, Math.round(dimensions.width * scale)),
                  height: Math.max(1, Math.round(dimensions.height * scale)),
                },
              },
            ],
            { format: manip.SaveFormat.JPEG, compress: quality },
          );
          outputs.add(image.uri);
          let bytes: ArrayBuffer | undefined;
          if (Platform.OS === "web") {
            const blob = await (await fetch(image.uri)).blob();
            if (blob.size > 0 && blob.size <= max)
              bytes = await blob.arrayBuffer();
          } else {
            const file = new (await import("expo-file-system")).File(image.uri);
            if (file.size > 0 && file.size <= max)
              bytes = await file.arrayBuffer();
          }
          assertActive();
          if (bytes) {
            const hash = Array.from(
              new Uint8Array(
                await crypto.digest(
                  crypto.CryptoDigestAlgorithm.SHA256,
                  new Uint8Array(bytes),
                ),
              ),
              (b) => b.toString(16).padStart(2, "0"),
            ).join("");
            return { bytes, hash };
          }
          edge = Math.floor(edge * 0.8);
        }
        throw Error("CIRCLE_PHOTO_SIZE");
      }
      const image = await copy(1600, CIRCLE_PHOTO_BYTES);
      const thumbnail = await copy(320, CIRCLE_THUMB_BYTES);
      return {
        attachmentId: source.id,
        sourceUri: source.managedUri,
        image,
        thumbnail,
        preview: photoDataUri(thumbnail.bytes),
      };
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (Platform.OS !== "web") {
        const { File } = await import("expo-file-system");
        for (const output of outputs) {
          try {
            new File(output).delete();
          } catch {}
        }
      }
    }
  }
}
