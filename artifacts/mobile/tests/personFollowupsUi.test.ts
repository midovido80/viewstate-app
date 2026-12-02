import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

type Task = {
  id: string;
  personId: string;
  title: string;
  date: string;
  time: string;
  status: string;
};
type Element = { type?: string; props?: Record<string, any> };
type Harness = {
  state: any[];
  cursor: number;
  effect?: () => () => void;
  load: () => Promise<{ tasks: Task[] }>;
  pushes: unknown[];
};
let active: Harness;
(globalThis as any).__personFollowupsHarness = () => active;
const stubs = new Map([
  [
    "react",
    `
    const createElement = (type, props, ...children) => ({type,props:{...props,children:children.length>1?children:children[0]??props?.children}});
    const React={createElement};globalThis.React=React;export default React;
    export const useCallback = callback => callback;
    export const useState = initial => {
      const h=globalThis.__personFollowupsHarness(),i=h.cursor++;
      if(!(i in h.state))h.state[i]=typeof initial==='function'?initial():initial;
      return [h.state[i],next=>{h.state[i]=typeof next==='function'?next(h.state[i]):next}];
    };
  `,
  ],
  [
    "react-native",
    `export const View='View', Pressable='Pressable', ActivityIndicator='ActivityIndicator';`,
  ],
  [
    "expo-router",
    `export const useRouter=()=>({push:value=>globalThis.__personFollowupsHarness().pushes.push(value)});`,
  ],
  [
    "@/hooks/useSyncedFocusEffect",
    `export const useSyncedFocusEffect=effect=>{globalThis.__personFollowupsHarness().effect=effect};`,
  ],
  [
    "@/contexts/UserDataContext",
    `export const useUserData=()=>({assistantRepository:{load:()=>globalThis.__personFollowupsHarness().load()}});`,
  ],
  [
    "@/contexts/I18nContext",
    `export const useI18n=()=>({language:'ar',isRTL:true,fonts:{regular:'regular',medium:'medium',semiBold:'semiBold',bold:'bold'}});`,
  ],
  ["@/components/AppText", `export const Text='Text';`],
  ["@/components/Button", `export const Button='Button';`],
]);
registerHooks({
  resolve(specifier, context, next) {
    return stubs.has(specifier)
      ? {
          url: `person-followups-test:${encodeURIComponent(specifier)}`,
          shortCircuit: true,
        }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.startsWith("person-followups-test:")
      ? {
          format: "module",
          source: stubs.get(
            decodeURIComponent(url.slice("person-followups-test:".length)),
          )!,
          shortCircuit: true,
        }
      : next(url, context);
  },
});

async function render(personId: string): Promise<Element> {
  active.cursor = 0;
  const { PersonFollowups } =
    await import("../components/people/PersonFollowups");
  return PersonFollowups({ personId }) as unknown as Element;
}
function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== "object") return [];
  const element = tree as Element;
  return [element, ...elements(element.props?.children)];
}
const task = (id: string, personId = "exact-person"): Task => ({
  id,
  personId,
  title: `Follow-up ${id}`,
  date: "2026-12-03",
  time: "10:00",
  status: "pending",
});

test("follow-ups show only this person and route add/open actions with exact identifiers", async () => {
  active = {
    state: [],
    cursor: 0,
    pushes: [],
    load: async () => ({
      tasks: [task("mine / exact"), task("foreign", "another-person")],
    }),
  };
  let tree = await render("exact-person");
  assert.ok(elements(tree).some((node) => node.type === "ActivityIndicator"));
  const cleanup = active.effect!();
  await Promise.resolve();
  tree = await render("exact-person");
  const nodes = elements(tree);
  assert.ok(
    !nodes.some((node) => node.props?.testID === "person-followup-foreign"),
  );
  nodes
    .find((node) => node.props?.testID === "person-add-followup")!
    .props!.onPress();
  nodes
    .find((node) => node.props?.testID === "person-followup-mine / exact")!
    .props!.onPress();
  assert.deepEqual(active.pushes, [
    { pathname: "/", params: { followupPersonId: "exact-person" } },
    { pathname: "/", params: { followupId: "mine / exact" } },
  ]);
  cleanup();
});

test("follow-up failure offers retry and a later load recovers to the empty state", async () => {
  active = {
    state: [],
    cursor: 0,
    pushes: [],
    load: async () => {
      throw new Error("offline");
    },
  };
  await render("exact-person");
  active.effect!();
  await Promise.resolve();
  const failed = await render("exact-person");
  assert.ok(
    elements(failed).some((node) => node.props?.accessibilityRole === "alert"),
  );
  elements(failed)
    .find((node) => node.props?.title === "إعادة المحاولة")!
    .props!.onPress();
  active.load = async () => ({ tasks: [] });
  await render("exact-person");
  active.effect!();
  await Promise.resolve();
  const recovered = await render("exact-person");
  assert.ok(
    !elements(recovered).some(
      (node) => node.props?.accessibilityRole === "alert",
    ),
  );
  assert.ok(
    elements(recovered).some(
      (node) => node.props?.children === "لا توجد متابعات لهذا الشخص بعد.",
    ),
  );
});

test("a disposed person load cannot reveal stale results; long lists have a bounded preview", async () => {
  let resolve!: (value: { tasks: Task[] }) => void;
  active = {
    state: [],
    cursor: 0,
    pushes: [],
    load: () =>
      new Promise((done) => {
        resolve = done;
      }),
  };
  await render("exact-person");
  const cleanup = active.effect!();
  cleanup();
  resolve({ tasks: [task("stale")] });
  await Promise.resolve();
  assert.ok(
    !elements(await render("exact-person")).some(
      (node) => node.props?.testID === "person-followup-stale",
    ),
  );
  active.load = async () => ({
    tasks: Array.from({ length: 24 }, (_, i) => task(String(i))),
  });
  active.effect!();
  await Promise.resolve();
  const nodes = elements(await render("exact-person"));
  assert.equal(
    nodes.filter((node) =>
      String(node.props?.testID ?? "").startsWith("person-followup-"),
    ).length,
    20,
  );
  assert.ok(nodes.some((node) => node.props?.title === "عرض جميع المتابعات"));
});
