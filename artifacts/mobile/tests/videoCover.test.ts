import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import vm from "node:vm";
import ts from "typescript";
function fixture(platform = "android", native = false) {
  let cursor = 0,
    revoked = false;
  const slots: any[] = [],
    pending: Array<() => void> = [],
    opened: any[] = [],
    urls: string[] = [],
    moduleCalls: string[] = [];
  let appState: (state: string) => void = () => {};
  const slot = (init: () => any) => {
    const i = cursor++;
    return slots[i] ?? (slots[i] = init());
  };
  const jsx = (type: any, props: any) => ({ type, props });
  class Base {
    props: any;
    constructor(props: any) {
      this.props = props;
    }
  }
  const modules: any = {
    react: {
      Component: Base,
      createElement: jsx,
      lazy: () => "LazyPlayer",
      Suspense: "Suspense",
      useRef: (v: any) => slot(() => ({ current: v })),
      useState: (value: any) => {
        const state = slot(() => ({
          value: typeof value === "function" ? value() : value,
        }));
        return [
          state.value,
          (v: any) => {
            state.value = typeof v === "function" ? v(state.value) : v;
          },
        ];
      },
      useEffect: (fn: any, deps: any[]) => {
        const state = slot(() => ({ deps: undefined, cleanup: undefined }));
        if (!state.deps || deps.some((v, i) => v !== state.deps[i])) {
          pending.push(() => {
            state.cleanup?.();
            state.cleanup = fn();
          });
          state.deps = deps;
        }
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-native": {
      Platform: { OS: platform },
      ActivityIndicator: "Spinner",
      Modal: "Modal",
      Pressable: "Pressable",
      StyleSheet: { absoluteFill: {} },
      View: "View",
      AppState: {
        addEventListener: (_name: string, listener: any) => {
          appState = listener;
          return { remove: () => {} };
        },
      },
    },
    expo: {
      requireOptionalNativeModule: (name: string) => {
        moduleCalls.push(name);
        return native ? {} : null;
      },
    },
    "@expo/vector-icons": { Feather: "Icon" },
    "expo-sharing": {},
    "@/services/incomingImportNative":{incomingImportNative:null},
    "./AppText": { Text: "Text" },
    "@/contexts/I18nContext": {
      useI18n: () => ({ language: "ar", fonts: { regular: "font" } }),
    },
    "@/contexts/UserDataContext": {
      useUserData: () => ({
        media: {
          access: {
            cacheDirectory: "owner",
            assertActive: () => {
              if (revoked) throw Error("CLOSED");
            },
            assertUri: (uri: string) => {
              if (!uri.startsWith("file:///owner/")) throw Error("FOREIGN");
            },
          },
          createIndexedDbWebAttachmentBlobStore: () => ({
            get: async () => ({}),
          }),
          openAttachment: async (file: any) => {
            opened.push(file);
            await new Promise((r) => setTimeout(r, 2));
          },
        },
      }),
    },
  };
  const exports: any = {};
  const code = ts.transpileModule(
    readFileSync(
      new NodeURL("../components/VideoCover.tsx", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  ).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (name: string) => {
      if (!modules[name]) throw Error(name);
      return modules[name];
    },
    URL: {
      createObjectURL: () => "blob:owned",
      revokeObjectURL: (uri: string) => urls.push(uri),
    },
  });
  const video = {
    id: "video",
    managedUri: "file:///owner/video.mp4",
    originalName: "video.mp4",
    mimeType: "video/mp4",
    kind: "video",
  };
  const render = () => {
    cursor = 0;
    const tree = exports.VideoCover({
      property: { core: { id: "property" } },
      video,
    });
    pending.splice(0).forEach((f) => f());
    return tree;
  };
  return {
    render,
    opened,
    moduleCalls,
    urls,
    revoke: () => {
      revoked = true;
    },
    background: () => appState("background"),
    flush: () => new Promise((r) => setTimeout(r, 5)),
    unmount: () => slots.forEach((s) => s.cleanup?.()),
  };
}
function find(tree: any, predicate: (node: any) => boolean): any {
  if (!tree || typeof tree !== "object") return;
  if (predicate(tree)) return tree;
  const children = tree.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = find(child, predicate);
    if (found) return found;
  }
}
for (const platform of ["android", "ios"])
  test(`${platform} old native binary keeps local-file opening without importing a missing player`, async () => {
    const f = fixture(platform);
    f.render();
    await f.flush();
    const tree = f.render(),
      button = find(
        tree,
        (n) => n.props?.testID === "saved-property-video-cover",
      );
    let stopped = 0;
    button.props.onPress({ stopPropagation: () => stopped++ });
    button.props.onPress({ stopPropagation: () => stopped++ });
    await f.flush();
    assert.equal(stopped, 2);
    assert.equal(f.opened.length, 1);
    assert.equal(f.opened[0].uri, "file:///owner/video.mp4");
    assert.deepEqual(f.moduleCalls, ["ExpoVideo"]);
    assert.equal(
      find(f.render(), (n) => n.type === "Modal").props.visible,
      false,
    );
    f.unmount();
  });
test("capable native binary plays only after a tap; background closes playback", async () => {
  const f = fixture("ios", true);
  f.render();
  await f.flush();
  let tree = f.render();
  assert.equal(find(tree, (n) => n.type === "Modal").props.visible, false);
  find(
    tree,
    (n) => n.props?.testID === "saved-property-video-cover",
  ).props.onPress({ stopPropagation: () => {} });
  await f.flush();
  tree = f.render();
  assert.equal(find(tree, (n) => n.type === "Modal").props.visible, true);
  assert.equal(f.opened.length, 0);
  f.background();
  assert.equal(
    find(f.render(), (n) => n.type === "Modal").props.visible,
    false,
  );
  f.unmount();
});
test("revoked account cannot open a retained cover", async () => {
  const f = fixture();
  f.render();
  await f.flush();
  const tree = f.render();
  f.revoke();
  find(
    tree,
    (n) => n.props?.testID === "saved-property-video-cover",
  ).props.onPress({ stopPropagation: () => {} });
  await f.flush();
  assert.equal(f.opened.length, 0);
  assert.equal(f.moduleCalls.length, 0);
  f.unmount();
});
test("web resolves private blob for a muted preview and releases URL on unmount", async () => {
  const f = fixture("web");
  f.render();
  await f.flush();
  const video = find(f.render(), (n) => n.type === "video");
  assert.equal(video.props.src, "blob:owned");
  assert.equal(video.props.muted, true);
  assert.equal(video.props.autoPlay, undefined);
  f.unmount();
  assert.deepEqual(f.urls, ["blob:owned"]);
});
test("inline playback starts after its view mounts and does not restart a paused player on rerender", () => {
  let attached = false,
    played = 0;
  const effects: Array<() => any> = [],
    started = { current: false };
  const player = {
    pause: () => {},
    play: () => {
      if (attached) played++;
    },
    addListener: () => ({ remove: () => {} }),
    status: "readyToPlay",
  };
  const jsx = (type: any, props: any) => ({ type, props });
  const modules: any = {
    react: { useRef: () => started, useEffect: (fn: any) => effects.push(fn) },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-native": { StyleSheet: { absoluteFill: {} } },
    "expo-video": {
      useVideoPlayer: (_source: any, setup: any) => {
        setup(player);
        return player;
      },
      VideoView: "VideoView",
    },
  };
  const exports: any = {};
  const code = ts.transpileModule(
    readFileSync(
      new NodeURL("../components/InlineVideoPlayer.tsx", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  ).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (name: string) => modules[name],
  });
  exports.default({
    uri: "file:///owner/video.mp4",
    onError: () => {
      throw Error("unexpected");
    },
  });
  assert.equal(played, 0, "setup preceded native/web view attachment");
  attached = true;
  const effect = effects[0];
  const cleanup = effect();
  assert.equal(played, 1);
  cleanup();
  effect();
  assert.equal(
    played,
    1,
    "listener refresh must not restart user-paused video",
  );
});
