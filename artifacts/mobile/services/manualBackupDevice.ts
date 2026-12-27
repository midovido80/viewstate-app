import { Platform } from "react-native";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Crypto from "expo-crypto";
import { BACKUP_MAX_BYTES, type BackupFile } from "./manualBackup";
import {
  buildStreamingBackup,
  NATIVE_BACKUP_MAX_BYTES,
  type BackupSink,
} from "./streamingBackup";
import {
  FILE_CHUNK_BYTES,
  hashChunks,
  readHandleChunks,
  yieldToUI,
} from "./chunkedFiles";
import { createIndexedDbWebAttachmentBlobStore } from "./attachments";
import { assertOwnedMediaUri } from "./accountMedia";
import type { UserResources } from "@/contexts/UserDataContext";

export const manualBackupLimitLabel = Platform.OS === "web" ? "128 MB" : "2 GB";
async function* blobChunks(blob: Blob) {
  for (let i = 0; i < blob.size; i += FILE_CHUNK_BYTES) {
    await yieldToUI();
    yield new Uint8Array(
      await blob.slice(i, i + FILE_CHUNK_BYTES).arrayBuffer(),
    );
  }
}
export async function exportManualBackup(
  resources: UserResources,
  profile: unknown,
  progress?: (files: number, stage?: string) => void,
) {
  const assert = resources.scope.assertActive,
    access = resources.syncAccess;
  progress?.(0, "waiting");
  const resume = await access.pauseSynchronization?.();
  let output: FileSystem.File | undefined,
    handle: FileSystem.FileHandle | undefined,
    verified = false;
  try {
    assert();
    progress?.(0, "preparing");
    const snapshot = () =>
      access.exclusive(async () => {
        assert();
        if (!access.storage.getAllKeys)
          throw Error("BACKUP_STORAGE_UNAVAILABLE");
        const keys = [...(await access.storage.getAllKeys())].sort(),
          storage: Record<string, string> = {};
        for (const key of keys) {
          const value = await access.storage.getItem(key);
          if (value !== null) storage[key] = value;
        }
        const database = await access.store.exportBackupSnapshot();
        assert();
        return { storage, ...database };
      });
    const files = async (): Promise<BackupFile[]> => {
      assert();
      const result: BackupFile[] = [];
      if (Platform.OS === "web") {
        const store = createIndexedDbWebAttachmentBlobStore(
          resources.mediaDatabaseName,
        );
        if (!store.list) throw Error("BACKUP_STORAGE_UNAVAILABLE");
        let total = 0;
        for (const uri of await store.list()) {
          const blob = await store.get(uri);
          assert();
          if (!blob) throw Error("BACKUP_DATA_CHANGED");
          total += blob.size;
          if (total > BACKUP_MAX_BYTES) throw Error("BACKUP_TOO_LARGE");
          const chunks = () => blobChunks(blob);
          const version = await hashChunks(chunks, assert);
          result.push({
            uri,
            size: blob.size,
            version,
            chunks,
            read: async () => {
              throw Error("BACKUP_WHOLE_FILE_READ_DISABLED");
            },
          });
        }
        return result;
      }
      const root = new FileSystem.Directory(
        FileSystem.Paths.document,
        resources.mediaDirectory,
      );
      async function visit(folder: FileSystem.Directory): Promise<void> {
        if (!folder.exists) return;
        for (const child of folder.list()) {
          await yieldToUI();
          assert();
          assertOwnedMediaUri(child.uri, root.uri);
          if (child instanceof FileSystem.Directory) await visit(child);
          else {
            const info = child.info();
            if (!info.exists || !Number.isSafeInteger(info.size))
              throw Error("BACKUP_DATA_CHANGED");
            result.push({
              uri: child.uri,
              size: info.size!,
              version: JSON.stringify([
                info.size,
                info.modificationTime,
                info.creationTime,
              ]),
              chunks: () => readHandleChunks(() => child.open(), assert),
              read: async () => {
                throw Error("BACKUP_WHOLE_FILE_READ_DISABLED");
              },
            });
          }
        }
      }
      await visit(root);
      return result;
    };
    const name =
      "viewstate-backup-" + Date.now() + "-" + Crypto.randomUUID() + ".zip";
    let sink: BackupSink;
    const parts: Uint8Array[] = [];
    if (Platform.OS === "web") {
      sink = {
        write: (bytes) => parts.push(bytes.slice()),
        finish() {},
        read: async function* () {
          for (const bytes of parts) yield bytes;
        },
      };
    } else {
      const folder = new FileSystem.Directory(
        FileSystem.Paths.cache,
        resources.mediaDirectory,
        "manual-backups",
      );
      folder.create({ intermediates: true, idempotent: true });
      output = new FileSystem.File(folder, name);
      output.create();
      handle = output.open();
      let written = 0;
      sink = {
        write(bytes) {
          assert();
          handle!.writeBytes(bytes);
          written += bytes.byteLength;
        },
        finish() {
          handle!.close();
          handle = undefined;
          if (output!.size !== written) throw Error("BACKUP_VERIFY_FAILED");
        },
        read: () => readHandleChunks(() => output!.open(), assert),
      };
    }
    const manifest = await buildStreamingBackup(
      { assertActive: assert, snapshot, files },
      sink,
      profile,
      progress,
      Platform.OS === "web" ? BACKUP_MAX_BYTES : NATIVE_BACKUP_MAX_BYTES,
    );
    verified = true;
    assert();
    resume?.();
    if (Platform.OS === "web") {
      const url = URL.createObjectURL(
        new Blob(parts as BlobPart[], { type: "application/zip" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } else {
      if (!(await Sharing.isAvailableAsync()))
        throw Error("BACKUP_SHARE_UNAVAILABLE");
      assert();
      await Sharing.shareAsync(output!.uri, {
        mimeType: "application/zip",
        UTI: "public.zip-archive",
        dialogTitle: "ViewState backup",
      });
    }
    assert();
    return manifest;
  } finally {
    handle?.close();
    if (output && !verified) {
      try {
        if (output.exists) output.delete();
      } catch {}
    }
    resume?.();
  }
}
export function backupErrorMessage(error: unknown, ar: boolean) {
  const code = error instanceof Error ? error.message : "";
  if (code === "BACKUP_TOO_LARGE")
    return ar
      ? "حجم النسخة يتجاوز حد التصدير الحالي (" +
          manualBackupLimitLabel +
          "). لم يُستبعد أي ملف؛ لم يكتمل التصدير."
      : "The archive exceeds the current " +
          manualBackupLimitLabel +
          " limit. No files were omitted; export did not complete.";
  if (code === "BACKUP_DATA_CHANGED")
    return ar
      ? "تغيّرت البيانات أثناء تجهيز النسخة. أوقف التعديل مؤقتًا وأعد التصدير."
      : "Data changed while preparing the archive. Pause editing and retry.";
  return ar
    ? "لم يكتمل تجهيز أو تسليم ملف النسخة. البيانات الأصلية لم تتغير؛ تأكد من مساحة التخزين وأعد المحاولة."
    : "Could not prepare or hand off the archive. Original data is unchanged; check storage and retry.";
}
