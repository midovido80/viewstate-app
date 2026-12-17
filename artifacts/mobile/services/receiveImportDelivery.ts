import {
  createImportInbox,
  parseNativeDelivery,
  type ImportEntry,
} from "./importInbox";
import type { ImportStorage } from "./importInbox";
import type { AttachmentFileStore } from "./attachmentOperations";
/** Persist each accepted file before acknowledging a native receipt. Failed files alone remain pending. */
export async function receiveImportDelivery(
  storage: ImportStorage,
  fileStore: AttachmentFileStore,
  delivery: ReturnType<typeof parseNativeDelivery>,
  native?: {
    stage: (uri: string) => Promise<string>;
    importPackage: (uri: string) => Promise<ImportEntry>;
  },
): Promise<{
  complete: boolean;
  targetId?: string;
  targetSaved?: boolean;
  ignored?: boolean;
}> {
  const inbox = createImportInbox(storage);
  if (await inbox.isCancelled(delivery.id))
    return { complete: true, ignored: true };
  const packages = delivery.files.filter((f) =>
    ["application/zip", "application/x-zip-compressed"].includes(f.mimeType),
  );
  if (
    packages.length === 1 &&
    delivery.files.length === 1 &&
    !delivery.failures?.length &&
    native
  ) {
    try {
      const uri = await native.stage(packages[0].uri);
      const entry = await native.importPackage(uri);
      return {
        complete: !entry.failures?.length,
        targetId: entry.id,
        targetSaved:
          entry.status === "transferred" ||
          !!entry.mergedInto ||
          !!entry.splitIds?.length,
      };
    } catch (error) {
      if ((error as Error).message === "IMPORT_CANCELLED")
        return { complete: true, ignored: true };
      if (
        !["PROPERTY_PACKAGE_INVALID", "IMPORT_CANCELLED"].includes(
          (error as Error).message,
        )
      )
        throw error;
      const failure = {
        index: packages[0].sourceIndex ?? 0,
        name: packages[0].name,
        error: "INVALID_PACKAGE",
      };
      await inbox.acceptFiles(
        {
          id: delivery.id,
          text: delivery.text,
          files: [],
          createdAt: new Date().toISOString(),
          status: "received",
        },
        [],
        [failure],
      );
      return { complete: true, targetId: delivery.id };
    }
  }
  const previous = (await inbox.read()).find((e) => e.id === delivery.id);
  const accepted: ImportEntry["files"] = [];
  const failures = [...(delivery.failures ?? [])];
  const initial: ImportEntry = {
    id: delivery.id,
    text: delivery.text,
    files: [],
    createdAt: new Date().toISOString(),
    status: "received",
  };
  await inbox.acceptFiles(initial, [], failures);
  for (const [position, file] of delivery.files.entries()) {
    const index = file.sourceIndex ?? position,
      id = `${delivery.id}-${index}`;
    if (
      previous?.files.some(
        (f) => f.id === id || Boolean(file.hash && file.hash === f.hash),
      ) ||
      accepted.some((f) => Boolean(file.hash && f.hash === file.hash))
    )
      continue;
    if (
      ["application/zip", "application/x-zip-compressed"].includes(
        file.mimeType,
      )
    ) {
      failures.push({
        index,
        name: file.name,
        error: "UNSUPPORTED_COMBINATION",
      });
      continue;
    }
    try {
      const uri = await (native
        ? native.stage(file.uri)
        : fileStore.copyToProperty(`import-${delivery.id}`, id, file));
      accepted.push({
        id,
        uri,
        hash: file.hash,
        originalName: file.name,
        mimeType: file.mimeType,
        kind: file.mimeType.startsWith("image/")
          ? "image"
          : file.mimeType.startsWith("video/")
            ? "video"
            : "pdf",
        order: position,
      });
      await inbox.acceptFiles(initial, accepted, failures);
    } catch {
      failures.push({ index, name: file.name, error: "LOCAL_COPY_FAILED" });
    }
  }
  await inbox.acceptFiles(
    {
      id: delivery.id,
      text: delivery.text,
      files: [],
      createdAt: new Date().toISOString(),
      status: "received",
    },
    accepted,
    failures,
  );
  return {
    complete: failures.every((f) => f.error === "UNSUPPORTED_COMBINATION"),
  };
}
