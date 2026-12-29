import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const fixture = {
  values: [] as any[],
  cursor: 0,
  exports: 0,
  retries: 0,
  reviews: 0,
  sync: {
    status: "error",
    busy: false,
    lastSuccess: "2026-12-20T10:00:00.000Z",
    problem: "unknown",
    supportCode: "SYNC_STAGE_DATABASE_READ",
    phase: "database_read",
    retry() {
      fixture.retries++;
    },
    review() {
      fixture.reviews++;
    },
  },
  fail: false,
};
(globalThis as any).__backupUI = fixture;
(globalThis as any).React = {
  createElement: (type: unknown, props: any, ...children: unknown[]) => ({
    type,
    props: {
      ...props,
      children: children.length === 1 ? children[0] : children,
    },
  }),
};
const stubs = new Map([
  ["expo-router", "export const useRouter=()=>({push(){}});"],
  [
    "react",
    "export function useState(v){const f=globalThis.__backupUI,i=f.cursor++;if(!(i in f.values))f.values[i]=v;return[f.values[i],v=>f.values[i]=v]} export const useSyncExternalStore=(_subscribe,get)=>get();export function useRef(v){const f=globalThis.__backupUI,i=f.cursor++;return f.values[i]??=( {current:v})}",
  ],
  [
    "react/jsx-runtime",
    "export const jsx=(type,props)=>({type,props});export const jsxs=jsx;",
  ],
  [
    "@/contexts/UserDataContext",
    "export const useUserData=()=>({exportBackup:async()=>{const f=globalThis.__backupUI;f.exports++;if(f.fail)throw Error('disk');return {complete:true,missing:[]}}});",
  ],
  [
    "@/contexts/RealAccountContext",
    "export const useRealAccount=()=>({profile:{name:'أحمد'}});",
  ],
  ["@/contexts/GuestAccountContext", "export const useGuestAccount=()=>null;"],
  [
    "@/contexts/WorkspaceSyncContext",
    "export const useWorkspaceSync=()=>globalThis.__backupUI.sync;",
  ],
  [
    "@/services/manualBackupDevice",
    "export const backupErrorMessage=()=> 'لم يكتمل التصدير';export const manualBackupLimitLabel='2 GB';",
  ],
  [
    "./ui",
    "export const Body='Body',Btn='Btn',Card='Card',Confirm='Confirm',ErrorText='ErrorText',Note='Note',SectionLabel='SectionLabel';export const useL=()=>({language:'ar',L:(a,e)=>a});",
  ],
]);
registerHooks({
  resolve(name, context, next) {
    return stubs.has(name)
      ? { url: "backup-ui:" + name, shortCircuit: true }
      : next(name, context);
  },
  load(url, context, next) {
    return url.startsWith("backup-ui:")
      ? {
          format: "module",
          source: stubs.get(url.slice(10))!,
          shortCircuit: true,
        }
      : next(url, context);
  },
});
const all = (n: any): any[] =>
  !n || typeof n !== "object"
    ? []
    : [n, ...[n.props?.children].flat(Infinity).flatMap(all)];
test("My data confirms private backup, prevents duplicate exports, retains last successful sync on failure and retries through existing sync", async () => {
  const { DataActions } = await import("../components/account/DataActions");
  const render = () => {
    fixture.cursor = 0;
    return all(DataActions());
  };
  let nodes = render();
  assert.ok(
    nodes.some(
      (n) =>
        typeof n.props?.children === "string" &&
        n.props.children.includes(
          new Date(fixture.sync.lastSuccess).toLocaleString("ar-KW"),
        ),
    ),
  );
  assert.ok(
    nodes.some(
      (n) =>
        typeof n.props?.children === "string" &&
        n.props.children.includes("SYNC_STAGE_DATABASE_READ"),
    ),
  );
  nodes
    .find((n) => n.props?.testID === "manual-workspace-sync")
    .props.onPress();
  assert.equal(fixture.retries, 1);
  nodes.find((n) => n.props?.testID === "manual-backup-export").props.onPress();
  assert.equal(fixture.exports, 0);
  nodes = render();
  const confirm = nodes.find((n) => n.type === "Confirm");
  assert.equal(confirm.props.visible, true);
  confirm.props.onConfirm();
  confirm.props.onConfirm();
  await new Promise((r) => setImmediate(r));
  assert.equal(fixture.exports, 1);
  nodes = render();
  assert.ok(
    nodes.some(
      (n) =>
        typeof n.props?.children === "string" &&
        n.props.children.includes("فتح الخيارات وحده"),
    ),
  );
  fixture.fail = true;
  nodes.find((n) => n.type === "Confirm").props.onConfirm();
  await new Promise((r) => setImmediate(r));
  assert.ok(
    render().some(
      (n) => n.type === "ErrorText" && n.props.children === "لم يكتمل التصدير",
    ),
  );
  fixture.sync.busy = true;
  nodes = render();
  assert.equal(
    nodes.find((n) => n.props?.testID === "manual-workspace-sync").props
      .disabled,
    true,
  );
  assert.equal(
    nodes.find((n) => n.props?.testID === "manual-backup-export").props
      .disabled,
    false,
  );
});
