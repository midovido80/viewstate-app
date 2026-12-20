import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system";
import {
  importPropertyPackage,
  PACKAGE_MAX_BYTES,
} from "./propertyPackageImport";
import type { ImportStorage } from "./importInbox";
import type { MediaAccess } from "./accountMedia";
import type { AttachmentFileStore } from "./attachmentOperations";
export async function importReceivedPackage(
  storage: ImportStorage,
  access: MediaAccess | undefined,
  fileStore: AttachmentFileStore,
  uri: string,
) {
  access?.assertActive();
  const source = new FileSystem.File(uri);
  if (source.size > PACKAGE_MAX_BYTES) throw Error("PROPERTY_PACKAGE_INVALID");
  try {
    return await importPropertyPackage({
      storage,
      bytes: new Uint8Array(await source.arrayBuffer()),
      assertActive: () => access?.assertActive(),
      hash: async (bytes) =>
        Array.from(
          new Uint8Array(
            await Crypto.digest(
              Crypto.CryptoDigestAlgorithm.SHA256,
              bytes.byteOffset === 0 &&
                bytes.byteLength === bytes.buffer.byteLength
                ? (bytes.buffer as ArrayBuffer)
                : (bytes.buffer.slice(
                    bytes.byteOffset,
                    bytes.byteOffset + bytes.byteLength,
                  ) as ArrayBuffer),
            ),
          ),
          (b) => b.toString(16).padStart(2, "0"),
        ).join(""),
      write: async (draft, id, file) => {
        const folder = new FileSystem.Directory(
          FileSystem.Paths.cache,
          "package-" + (access?.cacheDirectory ?? "local").replace(/\//g, "-"),
        );
        folder.create({ idempotent: true, intermediates: true });
        const temporary = new FileSystem.File(
          folder,
          id + "." + file.name.split(".").at(-1),
        );
        try {
          temporary.write(file.bytes);
          return await fileStore.copyToProperty("import-" + draft, id, {
            uri: temporary.uri,
            name: file.name,
            mimeType: file.mimeType,
          });
        } finally {
          if (temporary.exists) temporary.delete();
        }
      },
      remove: (uri) => fileStore.delete(uri),
    });
  } finally {
    if (source.exists) source.delete();
  }
}
