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
) {
  const inbox = createImportInbox(storage);
  if (await inbox.isCancelled(delivery.id)) return { complete: true };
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
    try {
      const uri = await fileStore.copyToProperty(
        `import-${delivery.id}`,
        id,
        file,
      );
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
  return { complete: failures.length === 0 };
}
