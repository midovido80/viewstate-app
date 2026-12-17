import { SerialTaskQueue } from "./serialTaskQueue";
import { sameImportText, type ImportFacts } from "./messageImport";
import type { LocalAttachment } from "./attachmentOperations";
import { IMPORT_INBOX_KEY } from "./importCancellationState";
import {
  validQuickPerson,
  validPersonSave,
  type QuickPersonDraft,
} from "./quickPersonDraft";
import type { Person } from "./people";

export interface ImportFileFailure {
  deliveryId?: string;
  index: number;
  name: string;
  error: string;
}
export interface ImportEntry {
  failures?: ImportFileFailure[];
  id: string;
  createdAt: string;
  text: string;
  ocrText?: string;
  files: LocalAttachment[];
  facts?: ImportFacts;
  status: "received" | "reviewed" | "transferred";
  targetId?: string;
  targetPath?: string;
  targetKind?: "property" | "requirement";
  targetFiles?: LocalAttachment[];
  splitIds?: string[];
  mergedInto?: string;
  /** An acknowledged duplicate may intentionally describe a separate offer. */
  duplicateConfirmed?: boolean;
  personDraft?: QuickPersonDraft;
  personSave?: Person;
  savedPersonId?: string;
}
export interface ImportStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  withExclusiveLock?<T>(name: string, work: () => Promise<T>): Promise<T>;
}
export function importTarget(entry: Pick<ImportEntry, "targetPath">): {
  pathname: string;
  params: Record<string, string>;
} {
  if (!entry.targetPath) throw Error("IMPORT_TARGET_MISSING");
  const value = JSON.parse(entry.targetPath);
  if (
    ![
      "/capture",
      "/capture/price",
      "/capture/studio",
      "/requirement/new",
    ].includes(value?.pathname) ||
    !value.params ||
    typeof value.params !== "object" ||
    Array.isArray(value.params) ||
    Object.values(value.params).some((v) => typeof v !== "string")
  )
    throw Error("IMPORT_TARGET_INVALID");
  return { pathname: value.pathname, params: value.params };
}
const KEY = IMPORT_INBOX_KEY;
const queues = new WeakMap<object, SerialTaskQueue>();
const listeners = new WeakMap<object, Set<() => void>>();
function validEntry(v: any): v is ImportEntry {
  return (
    v &&
    typeof v.id === "string" &&
    /^[a-zA-Z0-9_-]{1,100}$/.test(v.id) &&
    typeof v.createdAt === "string" &&
    typeof v.text === "string" &&
    v.text.length <= 40000 &&
    (v.personDraft === undefined || validQuickPerson(v.personDraft)) &&
    (v.personSave === undefined ||
      (v.personDraft && validPersonSave(v.personSave))) &&
    (v.savedPersonId === undefined ||
      (v.personDraft &&
        typeof v.savedPersonId === "string" &&
        /^[a-zA-Z0-9_-]{1,150}$/.test(v.savedPersonId))) &&
    (v.ocrText === undefined ||
      (typeof v.ocrText === "string" && v.ocrText.length <= 40000)) &&
    (v.facts === undefined ||
      (v.facts &&
        Array.isArray(v.facts.areaIds) &&
        v.facts.areaIds.every((a: unknown) => typeof a === "string") &&
        Array.isArray(v.facts.warnings) &&
        v.facts.warnings.every((a: unknown) => typeof a === "string") &&
        v.facts.details &&
        typeof v.facts.details === "object" &&
        !Array.isArray(v.facts.details) &&
        Object.values(v.facts.details).every((a) => typeof a === "string"))) &&
    ["received", "reviewed", "transferred"].includes(v.status) &&
    (v.failures === undefined ||
      (Array.isArray(v.failures) &&
        v.failures.length <= 100 &&
        v.failures.every(
          (f: any) =>
            Number.isInteger(f.index) &&
            f.index >= 0 &&
            f.index < 20 &&
            typeof f.name === "string" &&
            typeof f.error === "string" &&
            (f.deliveryId === undefined ||
              /^[a-zA-Z0-9_-]{1,100}$/.test(f.deliveryId)),
        ))) &&
    Array.isArray(v.files) &&
    v.files.length <= 20 &&
    v.files.every(
      (f: any) =>
        typeof f.id === "string" &&
        typeof f.uri === "string" &&
        typeof f.originalName === "string" &&
        typeof f.mimeType === "string" &&
        ["image", "video", "pdf"].includes(f.kind),
    )
  );
}
/** Private account-scoped intake. Deliberately excluded from workspace cloud snapshots. */
export function createImportInbox(storage: ImportStorage) {
  if (!queues.has(storage)) queues.set(storage, new SerialTaskQueue());
  if (!listeners.has(storage)) listeners.set(storage, new Set());
  const readEnvelope = async (): Promise<{
    entries: ImportEntry[];
    cancelledIds: string[];
  }> => {
    const raw = await storage.getItem(KEY);
    if (!raw) return { entries: [], cancelledIds: [] };
    const parsed = JSON.parse(raw);
    if (
      parsed?.version !== 1 ||
      !Array.isArray(parsed.entries) ||
      !parsed.entries.every(validEntry) ||
      (parsed.cancelledIds !== undefined &&
        (!Array.isArray(parsed.cancelledIds) ||
          parsed.cancelledIds.some((id: unknown) => typeof id !== "string")))
    )
      throw Error("IMPORT_INBOX_UNREADABLE");
    return { entries: parsed.entries, cancelledIds: parsed.cancelledIds ?? [] };
  };
  const read = async () => (await readEnvelope()).entries;
  const change = async (
    work: (entries: ImportEntry[], cancelledIds: string[]) => ImportEntry[],
  ) => {
    let result: ImportEntry[] = [];
    const commit = async () => {
      const envelope = await readEnvelope();
      result = work(envelope.entries, envelope.cancelledIds);
      if (!result.every(validEntry)) throw Error("IMPORT_ENTRY_INVALID");
      const raw = JSON.stringify({
        version: 1,
        entries: result,
        ...(envelope.cancelledIds.length
          ? { cancelledIds: envelope.cancelledIds }
          : {}),
      });
      await storage.setItem(KEY, raw);
      if ((await storage.getItem(KEY)) !== raw)
        throw Error("IMPORT_WRITE_UNCONFIRMED");
      listeners.get(storage)!.forEach((fn) => fn());
    };
    await queues.get(storage)!.enqueue(async () => {
      if (storage.withExclusiveLock)
        await storage.withExclusiveLock("import-inbox-v1", commit);
      else await commit();
    });
    return result;
  };
  return {
    read,
    merge: (sourceId: string, targetId: string) =>
      change((entries, cancelled) => {
        if (
          sourceId === targetId ||
          cancelled.includes(sourceId) ||
          cancelled.includes(targetId)
        )
          throw Error("IMPORT_TARGET_INVALID");
        const source = entries.find((e) => e.id === sourceId),
          target = entries.find((e) => e.id === targetId);
        if (
          !source ||
          !target ||
          source.status === "transferred" ||
          target.status === "transferred" ||
          source.personDraft ||
          target.personDraft ||
          source.mergedInto ||
          target.mergedInto ||
          source.splitIds?.length ||
          target.splitIds?.length
        )
          throw Error("IMPORT_TARGET_INVALID");
        const files = [
          ...target.files,
          ...source.files.filter(
            (f) =>
              !target.files.some(
                (c) => c.id === f.id || Boolean(c.hash && c.hash === f.hash),
              ),
          ),
        ].map((f, order) => ({ ...f, order }));
        if (files.length > 20) throw Error("IMPORT_FILE_LIMIT");
        const text =
          source.text.trim() && !sameImportText(target.text, source.text)
            ? [target.text, source.text].filter(Boolean).join("\n\n")
            : target.text;
        if (text.length > 40000) throw Error("IMPORT_TEXT_LIMIT");
        return entries.map((e) =>
          e.id === targetId
            ? {
                ...e,
                text,
                files,
                failures: [
                  ...(e.failures ?? []),
                  ...(source.failures ?? []).map((f) => ({
                    ...f,
                    deliveryId: f.deliveryId ?? source.id,
                  })),
                ],
              }
            : e.id === sourceId
              ? { ...e, mergedInto: targetId }
              : e,
        );
      }),
    acceptFiles: (
      initial: ImportEntry,
      files: ImportEntry["files"],
      failures: ImportFileFailure[],
    ) =>
      change((entries, cancelled) => {
        if (cancelled.includes(initial.id)) throw Error("IMPORT_CANCELLED");
        const previous = entries.find((e) => e.id === initial.id) ?? initial;
        const next = {
          ...previous,
          files: [
            ...previous.files,
            ...files.filter(
              (f) =>
                !previous.files.some(
                  (c) => c.id === f.id || Boolean(c.hash && c.hash === f.hash),
                ),
            ),
          ],
          failures,
        };
        const target = previous.mergedInto
          ? entries.find((e) => e.id === previous.mergedInto)
          : undefined;
        if (
          target?.status === "transferred" &&
          files.some((f) => !previous.files.some((c) => c.id === f.id))
        )
          throw Error("IMPORT_ALREADY_SAVED");
        const updated = entries.some((e) => e.id === initial.id)
          ? entries.map((e) => (e.id === initial.id ? next : e))
          : [...entries, next];
        return target
          ? updated.map((e) =>
              e.id === target.id
                ? {
                    ...e,
                    failures: [
                      ...(e.failures ?? []).filter(
                        (f) => f.deliveryId !== initial.id,
                      ),
                      ...failures.map((f) => ({
                        ...f,
                        deliveryId: initial.id,
                      })),
                    ],
                    files: [
                      ...e.files,
                      ...next.files.filter(
                        (f) =>
                          !e.files.some(
                            (c) =>
                              c.id === f.id ||
                              Boolean(c.hash && c.hash === f.hash),
                          ),
                      ),
                    ].map((f, order) => ({ ...f, order })),
                  }
                : e,
            )
          : updated;
      }),
    isCancelled: async (id: string) =>
      (await readEnvelope()).cancelledIds.includes(id),
    subscribe(fn: () => void) {
      listeners.get(storage)!.add(fn);
      return () => {
        listeners.get(storage)!.delete(fn);
      };
    },
    add: (entry: ImportEntry) =>
      change((entries, cancelled) =>
        cancelled.includes(entry.id) || entries.some((e) => e.id === entry.id)
          ? entries
          : [...entries, entry],
      ),
    update: (entry: ImportEntry) =>
      change((entries, cancelled) => {
        if (cancelled.includes(entry.id)) throw Error("IMPORT_CANCELLED");
        const previous = entries.find((e) => e.id === entry.id);
        if (!previous) throw Error("IMPORT_ENTRY_MISSING");
        if (
          (previous.targetId && previous.targetId !== entry.targetId) ||
          (previous.savedPersonId &&
            previous.savedPersonId !== entry.savedPersonId) ||
          (previous.personSave &&
            JSON.stringify(previous.personSave) !==
              JSON.stringify(entry.personSave)) ||
          (previous.status === "transferred" && entry.status !== "transferred")
        )
          throw Error("IMPORT_HANDOFF_CONFLICT");
        return entries.map((e) => (e.id === entry.id ? entry : e));
      }),
    remove: (id: string) =>
      change((entries) => entries.filter((e) => e.id !== id)),
    cancel: (id: string) =>
      change((entries, cancelled) => {
        if (!cancelled.includes(id)) cancelled.push(id);
        return entries.filter((entry) => entry.id !== id);
      }),
    duplicates: async (entry: ImportEntry) =>
      (await read()).filter(
        (e) =>
          !entry.personDraft &&
          !e.personDraft &&
          e.id !== entry.id &&
          sameImportText(e.text, entry.text),
      ),
  };
}

export function parseNativeDelivery(value: unknown): {
  id: string;
  text: string;
  files: {
    uri: string;
    name: string;
    mimeType: string;
    sourceIndex?: number;
    hash?: string;
  }[];
  failures: ImportFileFailure[];
} {
  const v = value as any;
  if (
    !v ||
    typeof v.id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(v.id) ||
    typeof v.text !== "string" ||
    v.text.length > 40000 ||
    !Array.isArray(v.files) ||
    v.files.length > 20
  )
    throw Error("IMPORT_DELIVERY_INVALID");
  for (const f of v.files) {
    if (
      !f ||
      typeof f.uri !== "string" ||
      !f.uri.startsWith("file:") ||
      typeof f.name !== "string" ||
      typeof f.mimeType !== "string" ||
      !/^(image\/(jpeg|png|webp)|video\/(mp4|quicktime)|application\/(pdf|zip|x-zip-compressed))$/.test(
        f.mimeType,
      )
    )
      throw Error("IMPORT_FILE_UNSUPPORTED");
  }
  const failures = v.failures ?? [];
  if (
    !Array.isArray(failures) ||
    failures.length > 20 ||
    failures.some(
      (f: any) =>
        !Number.isInteger(f.index) ||
        f.index < 0 ||
        f.index >= 20 ||
        typeof f.name !== "string" ||
        typeof f.error !== "string",
    )
  )
    throw Error("IMPORT_DELIVERY_INVALID");
  if (
    v.files.some(
      (f: any) =>
        (f.sourceIndex !== undefined &&
          (!Number.isInteger(f.sourceIndex) ||
            f.sourceIndex < 0 ||
            f.sourceIndex >= 20)) ||
        (f.hash !== undefined && !/^[a-f0-9]{64}$/.test(f.hash)),
    )
  )
    throw Error("IMPORT_DELIVERY_INVALID");
  if (!v.text.trim() && !v.files.length && !failures.length)
    throw Error("IMPORT_EMPTY");
  return {
    id: v.id,
    text: v.text,
    files: v.files,
    failures: failures.map((f: any) => ({
      index: f.index,
      name: f.name,
      error: f.error,
    })),
  };
}
