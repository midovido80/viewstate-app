import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const fixture = {
  values: [] as any[],
  cursor: 0,
  effects: [] as (() => () => void)[],
  started: false,
  calls: 0,
  fail: true,
};
(globalThis as any).__syncUI = fixture;
(globalThis as any).React = {
  createElement: (type: unknown, props: any, ...children: unknown[]) => ({
    type,
    props: { ...props, children },
  }),
};
const stubs = new Map([
  [
    "react",
    "export default globalThis.React;export function useState(v){const f=globalThis.__syncUI,i=f.cursor++;if(!(i in f.values))f.values[i]=v;return[f.values[i],v=>f.values[i]=v]}export function useRef(v){const f=globalThis.__syncUI,i=f.cursor++;return f.values[i]??={current:v}}export function useEffect(fn){const f=globalThis.__syncUI;if(!f.started){f.effects.push(fn);f.started=true}}",
  ],
  [
    "react/jsx-runtime",
    "export const jsx=(type,props)=>({type,props});export const jsxs=jsx;",
  ],
  [
    "react-native",
    "export const Modal='Modal',Pressable='Pressable',ScrollView='ScrollView',View='View',Platform={OS:'android'},AppState={currentState:'active',addEventListener:()=>({remove(){}})};",
  ],
  ["@/components/AppText", "export const Text='Text';"],
  ["@/components/Button", "export const Button='Button';"],
  [
    "@/contexts/I18nContext",
    "export const useI18n=()=>({language:'ar',isRTL:true,fonts:{},t:s=>s});",
  ],
  ["@/hooks/useColors", "export const useColors=()=>({});"],
  ["expo-router", "export const useRouter=()=>({push(){}});"],
  [
    "react-native-safe-area-context",
    "export const useSafeAreaInsets=()=>({top:24,bottom:24});",
  ],
  [
    "@/contexts/WorkspaceBannerContext",
    "export const WorkspaceBannerContext={Provider:'BannerProvider'};",
  ],
  [
    "@/contexts/WorkspaceSyncContext",
    "export const WorkspaceSyncContext={Provider:'SyncProvider'};",
  ],
  [
    "@/services/requirementDetailsPresentation",
    "export const getRequirementDetailsRows=()=>[];",
  ],
  [
    "@/services/propertyDetailPresentation",
    "export const propertyDetailLabels={},formatPropertyDetailValue=()=>'';",
  ],
  [
    "@/services/syncConflictPresentation",
    "export const canChooseSyncVersion=()=>true,syncMissingVersionLabel=()=>'',syncValidationIssueMessage=()=>'',syncConflictDifferences=()=>[],syncConflictName=()=>'';",
  ],
  [
    "@/services/workspaceSyncDevice",
    "export function createWorkspaceSyncDevice(){return{readState:async()=>({lastSuccess:'2026-12-20T10:00:00.000Z'}),getStage:()=> 'database_read',sync:async()=>{const f=globalThis.__syncUI;f.calls++;if(f.fail)throw Error('SQLITE_BUSY: private path');return{conflicts:[],lastSuccess:'2026-12-23T10:00:00.000Z'}}}}",
  ],
]);
registerHooks({
  resolve(name, ctx, next) {
    return stubs.has(name)
      ? { url: "sync-ui:" + name, shortCircuit: true }
      : next(name, ctx);
  },
  load(url, ctx, next) {
    return url.startsWith("sync-ui:")
      ? {
          format: "module",
          source: stubs.get(url.slice(8))!,
          shortCircuit: true,
        }
      : next(url, ctx);
  },
});
const all = (n: any): any[] =>
  !n || typeof n !== "object"
    ? []
    : [n, ...[n.props?.children].flat(Infinity).flatMap(all)];
test("shared sync controller retains persisted success after failure and exposes manual retry, sanitized reason and the next confirmed success", async () => {
  const { WorkspaceConnection } =
    await import("../components/account/WorkspaceConnection");
  const props = {
    resources: {
      scope: { assertActive() {} },
      subscribeChanges: () => () => {},
    } as any,
    device: { offline: { read: async () => null } } as any,
    revalidate: async () => true,
  };
  const render = () => {
    fixture.cursor = 0;
    return all(WorkspaceConnection(props)).find(
      (n) => n.type === "SyncProvider",
    ).props.value;
  };
  render();
  const cleanup = fixture.effects[0]();
  try {
    await new Promise((r) => setImmediate(r));
    let state = render();
    assert.equal(state.status, "error");
    assert.equal(state.busy, false);
    assert.equal(state.lastSuccess, "2026-12-20T10:00:00.000Z");
    assert.equal(state.supportCode, "SYNC_DATABASE_BUSY");
    assert.equal(state.phase, "database_read");
    state.retry();
    await new Promise((r) => setImmediate(r));
    state = render();
    assert.equal(fixture.calls, 2);
    assert.equal(state.lastSuccess, "2026-12-20T10:00:00.000Z");
    fixture.fail = false;
    state.retry();
    await new Promise((r) => setImmediate(r));
    state = render();
    assert.equal(state.status, "synced");
    assert.equal(state.lastSuccess, "2026-12-23T10:00:00.000Z");
    assert.equal(state.supportCode, null);
    assert.equal(state.phase, null);
  } finally {
    cleanup();
  }
});
