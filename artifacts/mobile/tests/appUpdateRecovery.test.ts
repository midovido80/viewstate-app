import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const state = {
  platform: "android",
  value: "idle",
  result: { isAvailable: true },
  pending: false,
  nativeAvailable: false,
  downloadFails: false,
  refs: [] as { current: any }[],
  cursor: 0,
};
(globalThis as any).__otaTest = state;
(globalThis as any).__DEV__ = false;
(globalThis as any).React = {
  createElement: (type: unknown, props: unknown) => ({ type, props }),
};
const stubs = new Map([
  [
    "react",
    `export const createContext=()=>({Provider:'Provider'});export const useContext=()=>null;export const useEffect=()=>{};export const useCallback=f=>f;export const useRef=current=>{const s=globalThis.__otaTest,i=s.cursor++;return s.refs[i]??(s.refs[i]={current})};export const useState=()=>[globalThis.__otaTest.value,v=>globalThis.__otaTest.value=v];`,
  ],
  [
    "react/jsx-runtime",
    `export const jsx=(type,props)=>({type,props});export const jsxs=jsx;`,
  ],
  [
    "react-native",
    `export const Platform={get OS(){return globalThis.__otaTest.platform}};export const AppState={currentState:'active'};`,
  ],
  [
    "expo-updates",
    `export const isEnabled=true;export const useUpdates=()=>({isUpdateAvailable:globalThis.__otaTest.nativeAvailable,isUpdatePending:globalThis.__otaTest.pending});export const checkForUpdateAsync=async()=>globalThis.__otaTest.result;export const fetchUpdateAsync=async()=>{if(globalThis.__otaTest.downloadFails)throw Error('offline');return {isNew:false}};`,
  ],
  [
    "@/contexts/RealAccountContext",
    `export const useRealAccount=()=>undefined;`,
  ],
  [
    "@/services/circlePush",
    `export const syncCircleUpdateDevice=()=>{};export const refreshRegisteredCirclePush=()=>{};export const isCircleUpdatePush=()=>false;`,
  ],
]);
registerHooks({
  resolve(specifier, context, next) {
    return stubs.has(specifier)
      ? { url: "ota-stub:" + specifier, shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.startsWith("ota-stub:")
      ? {
          format: "module",
          source: stubs.get(url.slice(9))!,
          shortCircuit: true,
        }
      : next(url, context);
  },
});
test("a successful explicit update check lights the global badge before the native event arrives", async () => {
  const { AppUpdateProvider } = await import("../contexts/AppUpdateContext");
  state.refs = [];
  const render = () => {
    state.cursor = 0;
    return (AppUpdateProvider({ children: null }) as any).props.value;
  };
  state.value = "idle";
  state.nativeAvailable = false;
  state.pending = false;
  await render().check();
  assert.equal(render().available, true);
});

test("failed download preserves update availability before the native event arrives", async () => {
  const { AppUpdateProvider } = await import("../contexts/AppUpdateContext");
  state.refs = [];
  const render = () => {
    state.cursor = 0;
    return (AppUpdateProvider({ children: null }) as any).props.value;
  };
  state.value = "idle";
  state.downloadFails = true;
  const initial = render();
  await initial.check();
  const download = render().install();
  assert.equal(state.value, "installing");
  assert.equal(render().available, true);
  await download;
  assert.equal(state.value, "failed");
  assert.equal(render().available, true);
  state.result = { isAvailable: false };
  await render().check();
  assert.equal(render().available, false);
});

test("iOS update check and failed download preserve the same recovery behavior", async () => {
  state.platform = "ios";
  state.refs = [];
  state.value = "idle";
  state.result = { isAvailable: true };
  state.downloadFails = false;
  state.nativeAvailable = false;
  state.pending = false;
  const { AppUpdateProvider } = await import("../contexts/AppUpdateContext");
  const render = () => {
    state.cursor = 0;
    return (AppUpdateProvider({ children: null }) as any).props.value;
  };
  assert.equal(render().supported, true);
  await render().check();
  assert.equal(render().available, true);
  state.downloadFails = true;
  await render().install();
  assert.equal(state.value, "failed");
  assert.equal(render().available, true);
  state.result = { isAvailable: false };
  await render().check();
  assert.equal(render().available, false);
  state.platform = "android";
});
