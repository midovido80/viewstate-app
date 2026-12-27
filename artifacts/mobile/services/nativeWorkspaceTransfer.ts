import * as FileSystem from "expo-file-system";
import * as Legacy from "expo-file-system/legacy";
import * as Crypto from "expo-crypto";
import { assertOwnedMediaUri } from "./accountMedia";
import { hashChunks, readHandleChunks } from "./chunkedFiles";

const TRANSFER_TIMEOUT_MS = 5 * 60 * 1000;
type Owner = {
  scope: { userId: string; assertActive(): void };
  mediaDirectory: string;
};
export function createNativeWorkspaceTransfer(
  owner: Owner,
  configuration: { url: string; publishableKey: string },
  token: () => Promise<string>,
  phase: (stage: string) => void,
) {
  const assert = owner.scope.assertActive;
  const sourceRoot = new FileSystem.Directory(
    FileSystem.Paths.document,
    owner.mediaDirectory,
  );
  const scratch = new FileSystem.Directory(
    FileSystem.Paths.cache,
    owner.mediaDirectory,
    "sync-streams",
  );
  const staged = new Map<string, { file: FileSystem.File; hash?: string }>();
  const downloads = new Map<string, { file: FileSystem.File; hash: string }>();
  const hashPattern = /^[0-9a-f]{64}$/;
  const hash = (file: FileSystem.File) =>
    hashChunks(() => readHandleChunks(() => file.open(), assert), assert);
  const remove = (file: FileSystem.File) => {
    try {
      if (file.exists) file.delete();
    } catch {}
  };
  const releaseFile = async (uri: string) => {
    const entry = staged.get(uri);
    if (entry) {
      staged.delete(uri);
      remove(entry.file);
    }
  };
  const discardDownload = async (uri: string) => {
    const entry = downloads.get(uri);
    if (entry) {
      downloads.delete(uri);
      remove(entry.file);
    }
  };
  function temporary() {
    assert();
    scratch.create({ intermediates: true, idempotent: true });
    return new FileSystem.File(scratch, Crypto.randomUUID() + ".part");
  }
  async function headers() {
    assert();
    const access = await token();
    assert();
    return {
      apikey: configuration.publishableKey,
      Authorization: "Bearer " + access,
    };
  }
  const url = (value: string, authenticated = false) => {
    if (!hashPattern.test(value)) throw Error("SYNC_MEDIA_HASH");
    return (
      configuration.url.replace(/\/$/, "") +
      "/storage/v1/object/" +
      (authenticated ? "authenticated/" : "") +
      "account-workspace-media/" +
      owner.scope.userId +
      "/" +
      value
    );
  };
  function status(code: number, allowed: number[] = []) {
    if ((code >= 200 && code < 300) || allowed.includes(code)) return;
    if (code === 408 || code === 429 || code >= 500)
      throw Error("ACCOUNT_CONNECTION_UNAVAILABLE");
    throw Error("SYNC_HTTP_" + code);
  }
  async function run<T>(
    task: { cancelAsync(): Promise<void> },
    work: () => Promise<T>,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        work(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            void task.cancelAsync().catch(() => {});
            reject(Error("ACCOUNT_CONNECTION_UNAVAILABLE"));
          }, TRANSFER_TIMEOUT_MS);
        }),
      ]);
      assert();
      return result;
    } finally {
      clearTimeout(timer);
    }
  }
  async function downloadFile(value: string, _mime?: string): Promise<string> {
    phase("media_download");
    assert();
    const file = temporary();
    downloads.set(file.uri, { file, hash: value });
    try {
      const task = Legacy.createDownloadResumable(url(value, true), file.uri, {
        headers: await headers(),
        sessionType: Legacy.FileSystemSessionType.FOREGROUND,
      });
      const result = await run(task, () => task.downloadAsync());
      if (!result) throw Error("ACCOUNT_CONNECTION_UNAVAILABLE");
      status(result.status);
      assert();
      return file.uri;
    } catch (error) {
      await discardDownload(file.uri);
      throw error;
    }
  }
  return {
    async hashFile(uri: string) {
      phase("attachment_hash");
      assert();
      const downloaded = downloads.get(uri);
      if (downloaded) return hash(downloaded.file);
      assertOwnedMediaUri(uri, sourceRoot.uri);
      const source = new FileSystem.File(uri);
      if (!source.exists) throw Error("SYNC_MEDIA_MISSING");
      await releaseFile(uri);
      const file = temporary();
      staged.set(uri, { file });
      try {
        await Legacy.copyAsync({ from: uri, to: file.uri });
        assert();
        const value = await hash(file);
        assert();
        staged.set(uri, { file, hash: value });
        return value;
      } catch (error) {
        await releaseFile(uri);
        throw error;
      }
    },
    async uploadFile(value: string, uri: string, mime: string) {
      phase("media_upload");
      assert();
      const entry = staged.get(uri);
      if (!entry || entry.hash !== value) throw Error("SYNC_MEDIA_REFERENCE");
      const task = Legacy.createUploadTask(url(value), entry.file.uri, {
        httpMethod: "POST",
        uploadType: Legacy.FileSystemUploadType.BINARY_CONTENT,
        sessionType: Legacy.FileSystemSessionType.FOREGROUND,
        headers: { ...(await headers()), "Content-Type": mime },
      });
      const result = await run(task, () => task.uploadAsync());
      if (!result) throw Error("ACCOUNT_CONNECTION_UNAVAILABLE");
      status(result.status, [400, 409]);
      if (result.status === 400 || result.status === 409) {
        const check = await downloadFile(value);
        try {
          if ((await hash(downloads.get(check)!.file)) !== value)
            throw Error("SYNC_MEDIA_HASH_MISMATCH");
          assert();
        } finally {
          await discardDownload(check);
        }
      }
    },
    downloadFile,
    async finishDownload(uri: string, value: string) {
      assert();
      const entry = downloads.get(uri);
      if (!entry || entry.hash !== value) throw Error("SYNC_MEDIA_REFERENCE");
      const folder = new FileSystem.Directory(
        FileSystem.Paths.document,
        owner.mediaDirectory,
        "synced",
      );
      folder.create({ intermediates: true, idempotent: true });
      const output = new FileSystem.File(
        folder,
        value + "-" + Crypto.randomUUID(),
      );
      await Legacy.moveAsync({ from: entry.file.uri, to: output.uri });
      assert();
      downloads.delete(uri);
      return output.uri;
    },
    releaseFile,
    discardDownload,
  };
}
