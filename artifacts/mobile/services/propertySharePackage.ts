import type { MediaAccess } from "./accountMedia";
import * as Crypto from "expo-crypto";
import JSZip from "jszip";
import * as FileSystem from "expo-file-system";
import type {
  ResolvedLocalShareFile,
  SelectedLocalFileShareAdapter,
} from "@/services/propertySharing";

export interface PackageFeedback {
  nativePrepare?: (
    text: string,
    files: readonly ResolvedLocalShareFile[],
  ) => Promise<string>;
  directShare?: (
    text: string,
    files: readonly ResolvedLocalShareFile[],
  ) => Promise<void>;
  onProgress?: (
    stage: "reading" | "packaging" | "opening",
    percent: number,
  ) => void;
  assertNotCancelled?: () => void;
  readFile?: (uri: string) => Promise<ArrayBuffer>;
  shareBytes?: (bytes: Uint8Array) => Promise<void>;
}
const safeName = (_name: string, mimeType: string, index: number) => {
  const ext: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "application/pdf": "pdf",
  };
  if (!ext[mimeType]) throw Error("UNSUPPORTED_ATTACHMENT_TYPE");
  return String(index + 1).padStart(2, "0") + "-attachment." + ext[mimeType];
};
/**
 * One reviewed package, one platform share invocation. Original managed files
 * are read only. Successful ZIP hand-offs are retained in private cache for late readers
 * and expired package files are removed on the next share. Failed hand-offs clean up immediately.
 */
export async function shareReviewedPropertyPackage(input: {
  text: string;
  files: readonly ResolvedLocalShareFile[];
  shareZip: (uri: string) => Promise<void>;
  access?: MediaAccess;
  feedback?: PackageFeedback;
}): Promise<void> {
  input.access?.assertActive();
  const zip = new JSZip();
  const check = () => {
    input.access?.assertActive();
    input.feedback?.assertNotCancelled?.();
  };
  check();
  if (input.files.length > 20 || input.text.length > 40000)
    throw Error("PROPERTY_PACKAGE_TOO_LARGE");
  if (input.feedback?.nativePrepare) {
    input.files.forEach((file) => input.access?.assertUri(file.uri));
    const uri = await input.feedback.nativePrepare(input.text, input.files);
    try {
      check();
      input.feedback.onProgress?.("opening", 100);
      await input.shareZip(uri);
      return;
    } catch (error) {
      try {
        await new FileSystem.File(uri).delete();
      } catch {}
      throw error;
    }
  }
  let total = 0;
  zip.file(
    "viewstate-package.json",
    JSON.stringify({ format: "viewstate-property", version: 1 }),
  );
  zip.file("property-preview.txt", input.text);
  for (const [index, file] of input.files.entries()) {
    input.access?.assertUri(file.uri);
    const source = input.feedback?.readFile
      ? null
      : (new FileSystem.File(file.uri) as unknown as {
          size?: number;
          arrayBuffer(): Promise<ArrayBuffer>;
        });
    if ((source?.size ?? 0) > 50 * 1024 * 1024)
      throw Error("PROPERTY_PACKAGE_TOO_LARGE");
    check();
    input.feedback?.onProgress?.(
      "reading",
      Math.round((index / input.files.length) * 100),
    );
    const data = await (input.feedback?.readFile
      ? input.feedback.readFile(file.uri)
      : source!.arrayBuffer());
    check();
    total += data.byteLength;
    if (data.byteLength > 50 * 1024 * 1024 || total > 60 * 1024 * 1024)
      throw Error("PROPERTY_PACKAGE_TOO_LARGE");
    zip.file(`attachments/${safeName(file.name, file.mimeType, index)}`, data);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  check();
  input.feedback?.onProgress?.("packaging", 0);
  // JPEG/MP4/PDF are already compressed. STORE avoids re-compressing video on the JS thread.
  if (input.feedback?.shareBytes) {
    const bytes = await zip.generateAsync(
      { type: "uint8array", compression: "STORE", streamFiles: true },
      (meta) => {
        check();
        input.feedback?.onProgress?.("packaging", Math.floor(meta.percent));
      },
    );
    check();
    if (bytes.byteLength > 60 * 1024 * 1024)
      throw Error("PROPERTY_PACKAGE_TOO_LARGE");
    input.feedback.onProgress?.("opening", 100);
    await input.feedback.shareBytes(bytes);
    return;
  }
  input.access?.assertActive();
  const folder = new FileSystem.Directory(
    FileSystem.Paths.cache,
    ...(input.access ? [input.access.cacheDirectory] : []),
    "property-share-packages",
  );
  await folder.create({ idempotent: true, intermediates: true });
  // Keep successful hand-offs briefly: Android targets can read the URI after the chooser returns.
  if (typeof folder.list === "function")
    for (const child of folder.list()) {
      const match = /^property-(\d{13})-[a-zA-Z0-9-]+\.zip$/.exec(child.name);
      if (
        match &&
        Date.now() - Number(match[1]) > 3600000 &&
        child instanceof FileSystem.File
      ) {
        try {
          child.delete();
        } catch {}
      }
    }
  const output = new FileSystem.File(
    folder,
    `property-${Date.now()}-${Crypto.randomUUID()}.zip`,
  );
  let handedOff = false;
  try {
    check();
    if (typeof output.open === "function") {
      output.create({ overwrite: true, intermediates: true });
      const handle = output.open();
      try {
        await new Promise<void>((resolve, reject) => {
          let total = 0,
            finished = false;
          const stream = zip.generateInternalStream({
            type: "uint8array",
            compression: "STORE",
            streamFiles: true,
          });
          stream
            .on("data", (chunk, meta) => {
              if (finished) return;
              try {
                check();
                total += chunk.byteLength;
                if (total > 60 * 1024 * 1024)
                  throw Error("PROPERTY_PACKAGE_TOO_LARGE");
                handle.writeBytes(chunk);
                input.feedback?.onProgress?.(
                  "packaging",
                  Math.floor(meta.percent),
                );
              } catch (error) {
                finished = true;
                stream.pause();
                reject(error);
              }
            })
            .on("error", reject)
            .on("end", () => {
              if (!finished) resolve();
            })
            .resume();
        });
      } finally {
        handle.close();
      }
    } else {
      const bytes = await zip.generateAsync(
        { type: "uint8array", compression: "STORE", streamFiles: true },
        (meta) => {
          check();
          input.feedback?.onProgress?.("packaging", Math.floor(meta.percent));
        },
      );
      check();
      if (bytes.byteLength > 60 * 1024 * 1024)
        throw Error("PROPERTY_PACKAGE_TOO_LARGE");
      await output.write(bytes);
    }
    check();
    input.feedback?.onProgress?.("opening", 100);
    await input.shareZip(output.uri);
    handedOff = true;
  } finally {
    try {
      if (!handedOff) await output.delete();
    } catch {
      // Cleanup must not replace the platform share result. The temporary file
      // remains confined to the cache directory if deletion is unavailable.
    }
  }
}

export function createPropertyPackageShareAdapter(
  attachments: readonly {
    id: string;
    managedUri: string;
    mimeType: string;
    originalName: string;
  }[],
  shareZip: (uri: string) => Promise<void>,
  coverShare?: {
    readonly attachmentId: string;
    readonly shareWithText: (input: {
      uri: string;
      mimeType: string;
      text: string;
    }) => Promise<void>;
  },
  access?: MediaAccess,
  feedback?: PackageFeedback,
): SelectedLocalFileShareAdapter {
  return {
    async resolveSelectedLocalFiles(ids) {
      access?.assertActive();
      return ids.map((id) => {
        const attachment = attachments.find((item) => item.id === id);
        if (!attachment)
          throw new Error("LOCAL_FILE_SHARE_RESOLUTION_MISMATCH");
        access?.assertUri(attachment.managedUri);
        return {
          attachmentId: id,
          uri: attachment.managedUri,
          mimeType: attachment.mimeType,
          name: attachment.originalName,
        };
      });
    },
    async shareSelectedLocalFiles({ text, files }) {
      access?.assertActive();
      files.forEach((file) => access?.assertUri(file.uri));
      feedback?.assertNotCancelled?.();
      if (feedback?.directShare) {
        feedback.onProgress?.("opening", 100);
        await feedback.directShare(text, files);
        return;
      }
      if (
        coverShare &&
        files.length === 1 &&
        files[0].attachmentId === coverShare.attachmentId
      ) {
        await coverShare.shareWithText({
          uri: files[0].uri,
          mimeType: files[0].mimeType,
          text,
        });
        return;
      }
      await shareReviewedPropertyPackage({
        text,
        files,
        shareZip,
        access,
        feedback,
      });
    },
  };
}
