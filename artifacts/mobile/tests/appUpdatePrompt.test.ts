import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const fixture = {
  values: [] as any[],
  cursor: 0,
  available: false,
  updateKey: "first",
  installs: 0,
  supported: true,
};
(globalThis as any).__promptFixture = fixture;
(globalThis as any).React = {
  createElement: (type: unknown, props: any, ...children: unknown[]) => ({
    type,
    props: { ...props, children },
  }),
};
const stubs = new Map([
  [
    "react",
    "export function useState(initial){const s=globalThis.__promptFixture,i=s.cursor++;if(!(i in s.values))s.values[i]=initial;return [s.values[i],v=>s.values[i]=v]}",
  ],
  [
    "react/jsx-runtime",
    "export const jsx=(type,props)=>({type,props});export const jsxs=jsx;",
  ],
  [
    "react-native",
    "export const Modal='Modal',Pressable='Pressable',View='View';export const StyleSheet={create:s=>s};",
  ],
  ["@expo/vector-icons", "export const Feather='Feather';"],
  ["@/components/AppText", "export const Text='Text';"],
  [
    "@/components/account/ui",
    "export const Btn='Action',Row='Row';export const useL=()=>({L:(ar,en)=>ar,fonts:{bold:'Tajawal'},row:'row-reverse',align:'right'});",
  ],
  ["@/components/account/accountTheme", "export const accountColors={};"],
  [
    "@/hooks/useScreenInsets",
    "export const useScreenInsets=()=>({top:24,bottom:24});",
  ],
  [
    "react-native-safe-area-context",
    "export const useSafeAreaInsets=()=>({top:24,bottom:24});",
  ],
  [
    "@/contexts/AppUpdateContext",
    "export const useAppUpdate=()=>({...globalThis.__promptFixture,state:globalThis.__promptFixture.available?'available':'idle',install:async()=>globalThis.__promptFixture.installs++,check:async()=>{}});",
  ],
]);
registerHooks({
  resolve(specifier, context, next) {
    return stubs.has(specifier)
      ? { url: "prompt-stub:" + specifier, shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.startsWith("prompt-stub:")
      ? {
          format: "module",
          source: stubs.get(url.slice(12))!,
          shortCircuit: true,
        }
      : next(url, context);
  },
});
function all(node: any): any[] {
  return !node || typeof node !== "object"
    ? []
    : [node, ...[node.props?.children].flat(Infinity).flatMap(all)];
}
test("update alert appears immediately, defers once per update, and installs only on confirmation", async () => {
  const { AppUpdateAction } = await import("../components/AppUpdateAction");
  const render = () => {
    fixture.cursor = 0;
    return AppUpdateAction({ mode: "prompt" });
  };
  assert.equal(render(), null);
  fixture.available = true;
  let nodes = all(render());
  assert.ok(nodes.some((n) => n.props?.testID === "app-update-prompt"));
  nodes.find((n) => n.props?.testID === "app-update-dismiss").props.onPress();
  assert.equal(render(), null);
  assert.equal(render(), null);
  fixture.updateKey = "second";
  nodes = all(render());
  nodes.find((n) => n.props?.testID === "app-ota-update").props.onPress();
  nodes = all(render());
  assert.equal(nodes.find((n) => n.type === "Modal").props.visible, true);
  assert.equal(fixture.installs, 0);
  nodes.find((n) => n.props?.testID === "app-ota-install").props.onPress();
  assert.equal(fixture.installs, 1);
  nodes = all(render());
  assert.equal(nodes.find((n) => n.type === "Modal").props.visible, false);
  assert.ok(nodes.some((n) => n.props?.testID === "app-update-prompt"));
});
