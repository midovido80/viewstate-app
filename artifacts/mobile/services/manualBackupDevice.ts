import { Platform } from "react-native";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Crypto from "expo-crypto";
import {
  BACKUP_MAX_BYTES,
  buildManualBackup,
  type BackupFile,
} from "./manualBackup";
import { createIndexedDbWebAttachmentBlobStore } from "./attachments";
import { assertOwnedMediaUri } from "./accountMedia";
import type { UserResources } from "@/contexts/UserDataContext";

export async function exportManualBackup(
  resources: UserResources,
  profile: unknown,
  progress?: (files: number) => void,
) {
  const assert = resources.scope.assertActive;
  const access = resources.syncAccess;
  const result = await access.exclusive(async () => {
    const snapshot = async () => {
      assert();
      if (!access.storage.getAllKeys) throw Error("BACKUP_STORAGE_UNAVAILABLE");
      const keys = [...(await access.storage.getAllKeys())].sort();
      const storage: Record<string, string> = {};
      for (const key of keys) {
        const value = await access.storage.getItem(key);
        if (value !== null) storage[key] = value;
      }
      const database = await access.store.exportBackupSnapshot();
      assert();
      return { storage, ...database };
    };
    const files = async (): Promise<BackupFile[]> => {
      assert();
      if (Platform.OS === "web") {
        const store = createIndexedDbWebAttachmentBlobStore(
          resources.mediaDatabaseName,
        );
        if (!store.list) throw Error("BACKUP_STORAGE_UNAVAILABLE");
        const result: BackupFile[] = [];
        let total = 0;
        for (const uri of await store.list()) {
          const blob = await store.get(uri);
          if (!blob) throw Error("BACKUP_DATA_CHANGED");
          total += blob.size;
          if (total > BACKUP_MAX_BYTES) throw Error("BACKUP_TOO_LARGE");
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const hash = await Crypto.digest(
            Crypto.CryptoDigestAlgorithm.SHA256,
            bytes,
          );
          result.push({
            uri,
            size: blob.size,
            version: Array.from(new Uint8Array(hash)).join(","),
            read: async () => bytes,
          });
        }
        return result;
      }
      const root = new FileSystem.Directory(
        FileSystem.Paths.document,
        resources.mediaDirectory,
      );
      const result: BackupFile[] = [];
      function visit(folder: FileSystem.Directory) {
        if (!folder.exists) return;
        for (const child of folder.list()) {
          assertOwnedMediaUri(child.uri, root.uri);
          if (child instanceof FileSystem.Directory) visit(child);
          else
            result.push({
              uri: child.uri,
              size: child.size,
              version: `${child.size}:${child.modificationTime}`,
              read: () => child.bytes(),
            });
        }
      }
      visit(root);
      return result;
    };
    return buildManualBackup(
      {
        assertActive: assert,
        snapshot,
        files,
        hash: async (bytes) =>
          Array.from(
            new Uint8Array(
              await Crypto.digest(
                Crypto.CryptoDigestAlgorithm.SHA256,
                new Uint8Array(bytes),
              ),
            ),
            (x) => x.toString(16).padStart(2, "0"),
          ).join(""),
      },
      profile,
      progress,
    );
  });
  assert();
  const name = `viewstate-backup-${Date.now()}-${Crypto.randomUUID()}.zip`;
  if (Platform.OS === "web") {
    const blob = new Blob([new Uint8Array(result.bytes)], {
      type: "application/zip",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } else {
    if (!(await Sharing.isAvailableAsync()))
      throw Error("BACKUP_SHARE_UNAVAILABLE");
    assert();
    const folder = new FileSystem.Directory(
      FileSystem.Paths.cache,
      resources.mediaDirectory,
      "manual-backups",
    );
    folder.create({ intermediates: true, idempotent: true });
    const file = new FileSystem.File(folder, name);
    file.create();
    file.write(result.bytes);
    const saved = await file.bytes();
    if (
      saved.length !== result.bytes.length ||
      saved.some((value, i) => value !== result.bytes[i])
    )
      throw Error("BACKUP_VERIFY_FAILED");
    assert();
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/zip",
      UTI: "public.zip-archive",
      dialogTitle: "ViewState backup",
    });
  }
  assert();
  return result.manifest;
}

export function backupErrorMessage(error: unknown, ar: boolean) {
  const code = error instanceof Error ? error.message : "";
  if (code === "BACKUP_TOO_LARGE")
    return ar
      ? "حجم النسخة يتجاوز حد التصدير الحالي (128 ميجابايت). لم يُحذف أو يُستبعد أي ملف؛ لم يكتمل التصدير."
      : "The archive exceeds the current 128 MB export limit. No files were removed or omitted; export did not complete.";
  if (code === "BACKUP_DATA_CHANGED")
    return ar
      ? "تغيّرت البيانات أثناء تجهيز النسخة. أوقف التعديل مؤقتًا وأعد التصدير."
      : "Data changed while preparing the archive. Pause editing and retry.";
  return ar
    ? "لم يكتمل تجهيز أو تسليم ملف النسخة. البيانات الأصلية لم تتغير؛ تأكد من مساحة التخزين وأعد المحاولة."
    : "Could not prepare or hand off the archive. Original data is unchanged; check storage and retry.";
}
