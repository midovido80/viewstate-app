import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import vm from "node:vm";
import ts from "typescript";
import JSZip from "jszip";
import "./platformModuleStubs";
import { readPropertyPackage } from "../services/propertyPackageImport";
function fixture() {
  const files = new Map<string, Uint8Array>(),
    deleted: string[] = [];
  let serial = 0;
  let closedHandles = 0;
  class Directory {
    uri: string;
    constructor(...parts: any[]) {
      this.uri = parts.map((p) => p.uri ?? p).join("/");
    }
    create() {}
    list() {
      return [];
    }
  }
  class File {
    uri: string;
    constructor(...parts: any[]) {
      this.uri = parts.map((p) => p.uri ?? p).join("/");
    }
    get size() {
      return files.get(this.uri)?.length ?? 0;
    }
    async arrayBuffer() {
      const value = files.get(this.uri);
      if (!value) throw Error("MISSING");
      return value.slice().buffer;
    }
    create() {
      files.set(this.uri, new Uint8Array());
    }
    open() {
      const chunks: Uint8Array[] = [];
      return {
        writeBytes: (bytes: Uint8Array) => {
          chunks.push(bytes.slice());
        },
        close: () => {
          closedHandles++;
          const value = new Uint8Array(
            chunks.reduce((n, c) => n + c.length, 0),
          );
          let offset = 0;
          for (const chunk of chunks) {
            value.set(chunk, offset);
            offset += chunk.length;
          }
          files.set(this.uri, value);
        },
      };
    }
    write(bytes: Uint8Array) {
      files.set(this.uri, bytes.slice());
    }
    delete() {
      deleted.push(this.uri);
      files.delete(this.uri);
    }
  }
  const exports: any = {};
  const code = ts.transpileModule(
    readFileSync(
      new URL("../services/propertySharePackage.ts", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (name: string) => {
      if (name === "jszip") return JSZip;
      if (name === "expo-crypto") return { randomUUID: () => String(++serial) };
      if (name === "expo-file-system")
        return { File, Directory, Paths: { cache: "private-cache" } };
      throw Error(name);
    },
    setTimeout,
    Date,
  });
  return {
    files,
    deleted,
    closed: () => closedHandles,
    share: exports.shareReviewedPropertyPackage as (
      input: any,
    ) => Promise<void>,
  };
}
const photo = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
test("export and import round trip exactly the reviewed text/media; STORE, progress and late readers", async () => {
  const f = fixture();
  f.files.set("private/photo.png", photo);
  const stages: string[] = [];
  let uri = "";
  await f.share({
    text: "للإيجار شقة السالمية 400 دك شهري",
    files: [
      {
        attachmentId: "photo",
        uri: "private/photo.png",
        name: "PRIVATE_NAME.png",
        mimeType: "image/png",
      },
    ],
    feedback: { onProgress: (stage: string) => stages.push(stage) },
    shareZip: async (value: string) => {
      uri = value;
    },
  });
  assert.ok(
    f.files.has(uri),
    "target can read ZIP after share callback resolves",
  );
  assert.equal(f.closed(), 1, "native streaming handle closes before handoff");
  const bytes = f.files.get(uri)!;
  const decoded = await readPropertyPackage(bytes);
  assert.deepEqual(decoded.files[0].bytes, photo);
  assert.equal(decoded.files[0].name, "01-attachment.png");
  assert.ok(!Buffer.from(bytes).includes(Buffer.from("PRIVATE_NAME")));
  assert.deepEqual([...new Set(stages)], ["reading", "packaging", "opening"]);
  const zip = await JSZip.loadAsync(bytes);
  assert.equal(
    (zip.file("attachments/01-attachment.png") as any)._data.compression.magic,
    "\x00\x00",
  );
});
test("missing file and rejected target are errors; failed temporary package is removed", async () => {
  const f = fixture();
  let shared = 0;
  const files = [{ uri: "missing", name: "a.png", mimeType: "image/png" }];
  await assert.rejects(
    f.share({
      text: "reviewed",
      files,
      shareZip: async () => {
        shared++;
      },
    }),
    /MISSING/,
  );
  assert.equal(shared, 0);
  f.files.set("missing", photo);
  await assert.rejects(
    f.share({
      text: "reviewed",
      files,
      shareZip: async () => {
        throw Error("TARGET_REJECTED");
      },
    }),
    /TARGET_REJECTED/,
  );
  assert.equal(f.deleted.length, 1);
  assert.ok(f.files.has("missing"), "source remains untouched");
});
test("cancellation during preparation never opens a destination", async () => {
  const f = fixture();
  f.files.set("photo", photo);
  let cancelled = false,
    opened = false;
  await assert.rejects(
    f.share({
      text: "reviewed",
      files: [{ uri: "photo", name: "a.png", mimeType: "image/png" }],
      feedback: {
        onProgress: () => {
          cancelled = true;
        },
        assertNotCancelled: () => {
          if (cancelled) throw Error("PROPERTY_SHARE_CANCELLED");
        },
      },
      shareZip: async () => {
        opened = true;
      },
    }),
    /PROPERTY_SHARE_CANCELLED/,
  );
  assert.equal(opened, false);
  assert.equal(f.deleted.length, 0);
});
test("web byte adapter avoids native File APIs and keeps selection intact", async () => {
  const f = fixture();
  let result: Uint8Array | undefined;
  await f.share({
    text: "reviewed",
    files: [{ uri: "blob-ref", name: "a.png", mimeType: "image/png" }],
    feedback: {
      readFile: async () => photo.slice().buffer,
      shareBytes: async (bytes: Uint8Array) => {
        result = bytes;
      },
    },
    shareZip: async () => {
      throw Error("NATIVE_ON_WEB");
    },
  });
  assert.equal((await readPropertyPackage(result!)).files.length, 1);
  assert.equal(f.files.size, 0);
});
test("cancellation during native ZIP streaming closes handle and removes partial package", async () => {
  const f = fixture();
  f.files.set("photo", photo);
  let cancelled = false,
    opened = false;
  await assert.rejects(
    f.share({
      text: "reviewed",
      files: [{ uri: "photo", name: "a.png", mimeType: "image/png" }],
      feedback: {
        onProgress: (stage: string, percent: number) => {
          if (stage === "packaging" && percent > 0) cancelled = true;
        },
        assertNotCancelled: () => {
          if (cancelled) throw Error("PROPERTY_SHARE_CANCELLED");
        },
      },
      shareZip: async () => {
        opened = true;
      },
    }),
    /PROPERTY_SHARE_CANCELLED/,
  );
  assert.equal(opened, false);
  assert.equal(f.closed(), 1);
  assert.equal(f.deleted.length, 1);
  assert.ok(f.files.has("photo"));
});
test("native package preparation passes only reviewed media metadata and skips JS reads", async () => {
  const f = fixture();
  let prepared: any,
    opened = "";
  await f.share({
    text: "Reviewed text",
    files: [
      {
        attachmentId: "video",
        uri: "file:///owner/video.mp4",
        mimeType: "video/mp4",
        name: "video.mp4",
      },
    ],
    access: {
      assertActive: () => {},
      assertUri: (uri: string) => assert.ok(uri.startsWith("file:///owner/")),
    },
    feedback: {
      nativePrepare: async (text: string, files: any[]) => {
        prepared = { text, files };
        return "private-cache/property.zip";
      },
      readFile: async () => {
        throw Error("JS_READ_FORBIDDEN");
      },
    },
    shareZip: async (uri: string) => {
      opened = uri;
    },
  });
  assert.equal(prepared.text, "Reviewed text");
  assert.equal(prepared.files.length, 1);
  assert.equal(opened, "private-cache/property.zip");
  assert.equal(f.files.size, 0);
});
test("direct native file sharing never prepares a ZIP and receives exactly the selected files", async () => {
  const f = fixture();
  let payload: any;
  const source = readFileSync(
    new URL("../services/propertySharePackage.ts", import.meta.url),
    "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports: any = {};
  vm.runInNewContext(code, {
    exports,
    require: (name: string) =>
      name === "jszip"
        ? JSZip
        : name === "expo-crypto"
          ? {}
          : name === "expo-file-system"
            ? {}
            : (() => {
                throw Error(name);
              })(),
    setTimeout,
    Date,
  });
  const adapter = exports.createPropertyPackageShareAdapter(
    [
      {
        id: "selected",
        managedUri: "private://selected",
        mimeType: "video/mp4",
        originalName: "a.mp4",
      },
      {
        id: "unselected",
        managedUri: "private://unselected",
        mimeType: "image/jpeg",
        originalName: "private.jpg",
      },
    ],
    async () => {
      throw Error("ZIP_FORBIDDEN");
    },
    undefined,
    undefined,
    {
      directShare: async (text: string, files: any[]) => {
        payload = { text, files };
      },
    },
  );
  const files = await adapter.resolveSelectedLocalFiles(["selected"]);
  await adapter.shareSelectedLocalFiles({ text: "Reviewed", files });
  assert.equal(payload.files.length, 1);
  assert.equal(payload.files[0].attachmentId, "selected");
  assert.equal(payload.text, "Reviewed");
});
