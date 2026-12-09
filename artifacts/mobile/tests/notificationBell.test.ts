import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const fixture = { local: 2, circle: 2, available: false, route: "" };
(globalThis as any).__bellFixture = fixture;
(globalThis as any).React = {
  createElement: (type: unknown, props: any, ...children: unknown[]) => ({
    type,
    props: { ...props, children },
  }),
};
const stubs = new Map([
  [
    "react/jsx-runtime",
    "export const jsx=(type,props)=>({type,props});export const jsxs=jsx;",
  ],
  [
    "react-native",
    "export const Pressable='Pressable',View='View';export const StyleSheet={create:s=>s};",
  ],
  ["@expo/vector-icons", "export const Feather='Feather';"],
  [
    "expo-router",
    "export const useRouter=()=>({push:r=>globalThis.__bellFixture.route=r});",
  ],
  ["@/components/AppText", "export const Text='Text';"],
  [
    "@/contexts/I18nContext",
    "export const useI18n=()=>({language:'ar',fonts:{bold:'Tajawal'}});",
  ],
  [
    "@/contexts/MatchNotificationsContext",
    "export const useMatchNotifications=()=>({unread:globalThis.__bellFixture.local});",
  ],
  [
    "@/contexts/CircleNotificationsContext",
    "export const useCircleNotifications=()=>({inbox:{unread:globalThis.__bellFixture.circle,entries:[]}});",
  ],
  [
    "@/contexts/AppUpdateContext",
    "export const useAppUpdate=()=>({available:globalThis.__bellFixture.available});",
  ],
]);
registerHooks({
  resolve(specifier, context, next) {
    return stubs.has(specifier)
      ? { url: "bell-stub:" + specifier, shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.startsWith("bell-stub:")
      ? {
          format: "module",
          source: stubs.get(url.slice(10))!,
          shortCircuit: true,
        }
      : next(url, context);
  },
});
function descendants(node: any): any[] {
  return !node || typeof node !== "object"
    ? []
    : [node, ...[node.props?.children].flat(Infinity).flatMap(descendants)];
}
test("bell shows four unread notices and opens the inbox", async () => {
  const { NotificationBell } =
    await import("../components/notifications/NotificationBell");
  const node: any = NotificationBell({ color: "#173F78" });
  assert.match(node.props.accessibilityLabel, /4/);
  const badge = descendants(node).find(
    (n) => n.props?.testID === "notification-count",
  );
  assert.ok(badge);
  assert.ok(
    descendants(badge).some(
      (n) => n.type === "Text" && [n.props.children].flat().includes("4"),
    ),
  );
  node.props.onPress();
  assert.equal(fixture.route, "/notifications");
});
test("read notices disappear, updates count once and large counts stay compact", async () => {
  const { NotificationBell } =
    await import("../components/notifications/NotificationBell");
  fixture.local = 0;
  fixture.circle = 0;
  assert.equal(
    descendants(NotificationBell({ color: "white" })).some(
      (n) => n.props?.testID === "notification-count",
    ),
    false,
  );
  fixture.available = true;
  assert.match(
    (NotificationBell({ color: "white" }) as any).props.accessibilityLabel,
    /1/,
  );
  fixture.circle = 120;
  assert.ok(
    descendants(NotificationBell({ color: "white" })).some(
      (n) => n.type === "Text" && [n.props.children].flat().includes("99+"),
    ),
  );
});
