import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import "./platformModuleStubs.ts";

test("iOS opens local files or offers sharing without calling Android intents", async () => {
  const { openAttachment } = await import("../services/attachments");
  const file = {
    id: "ios-file",
    kind: "pdf" as const,
    originalName: "unit.pdf",
    mimeType: "application/pdf",
    uri: "file:///private/unit.pdf",
    order: 0,
  };
  for (const canOpen of [true, false]) {
    const calls: string[] = [];
    const sharing = {
      isAvailableAsync: async () => true,
      shareAsync: async (uri: string) => {
        calls.push("share:" + uri);
      },
    };
    const opener = {
      canOpenURL: async () => canOpen,
      openURL: async (uri: string) => {
        calls.push("open:" + uri);
      },
    };
    const disk = {
      fileExists: async () => true,
      getContentUriAsync: async () => {
        throw Error("ANDROID_URI_ON_IOS");
      },
    };
    const intents = {
      startActivityAsync: async () => {
        throw Error("ANDROID_INTENT_ON_IOS");
      },
    };
    await openAttachment(file, sharing, "ios", opener, disk, intents);
    assert.deepEqual(calls, [(canOpen ? "open:" : "share:") + file.uri]);
    await assert.rejects(
      openAttachment(
        file,
        sharing,
        "ios",
        opener,
        { ...disk, fileExists: async () => false },
        intents,
      ),
      /ATTACHMENT_FILE_MISSING/,
    );
  }
});

const nativeModules = new Set([
  "expo-image-picker",
  "expo-linking",
  "expo-file-system",
  "expo-file-system/legacy",
  "expo-intent-launcher",
]);
registerHooks({
  resolve(specifier, context, next) {
    return nativeModules.has(specifier)
      ? { url: `attachment-stub:${specifier}`, shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.startsWith("attachment-stub:")
      ? { format: "module", source: "export {};", shortCircuit: true }
      : next(url, context);
  },
});

for (const operation of ["put", "delete", "get"] as const) {
  for (const outcome of [
    "complete",
    "abort",
    "error",
    "request-error",
  ] as const) {
    test(`web attachment ${operation} waits for transaction ${outcome}`, async () => {
      const { createIndexedDbWebAttachmentBlobStore } =
        await import("../services/attachments.ts");
      const previous = globalThis.indexedDB;
      const request = {
        result: operation === "get" ? new Blob(["saved"]) : undefined,
      } as unknown as IDBRequest;
      const transaction = {
        error: new Error("synthetic storage failure"),
        objectStore: () => ({
          put: () => request,
          delete: () => request,
          get: () => request,
        }),
      } as unknown as IDBTransaction;
      const open = {
        result: { transaction: () => transaction },
      } as unknown as IDBOpenDBRequest;
      Object.defineProperty(globalThis, "indexedDB", {
        value: { open: () => open },
        configurable: true,
        writable: true,
      });
      try {
        const store = createIndexedDbWebAttachmentBlobStore("synthetic");
        let settled = false;
        const pending =
          operation === "put"
            ? store.put("a", new Blob(["new"]))
            : store[operation]("a");
        void pending.then(
          () => {
            settled = true;
          },
          () => {
            settled = true;
          },
        );
        open.onsuccess?.call(open, {} as Event);
        await Promise.resolve();
        request.onsuccess?.call(request, {} as Event);
        await Promise.resolve();
        assert.equal(settled, false);
        if (outcome === "complete") {
          transaction.oncomplete?.call(transaction, {} as Event);
          const value = await pending;
          if (operation === "get") assert.equal(value, request.result);
        } else {
          const rejected = assert.rejects(
            pending,
            /synthetic storage failure|WEB_ATTACHMENT_INDEXEDDB_FAILED/,
          );
          if (outcome === "request-error")
            request.onerror?.call(request, {} as Event);
          else if (outcome === "abort")
            transaction.onabort?.call(transaction, {} as Event);
          else transaction.onerror?.call(transaction, {} as Event);
          await rejected;
        }
      } finally {
        if (previous === undefined)
          Reflect.deleteProperty(globalThis, "indexedDB");
        else globalThis.indexedDB = previous;
      }
    });
  }
}
