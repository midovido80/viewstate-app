import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";
import { resolveSourcePath } from "./sourcePath.ts";

const stubs = new Map([
  [
    "react-native",
    `export const View='View';export const StyleSheet={create:x=>x,hairlineWidth:0.33};`,
  ],
  ["@/components/AppText", `export const Text='Text';`],
  [
    "@/hooks/useColors",
    `export const useColors=()=>({card:'#fff',foreground:'#123',mutedForeground:'#567',border:'#ddd'});`,
  ],
  [
    "@/components/PropertySpecIcon",
    `export const PropertySpecIcon='PropertySpecIcon';`,
  ],
  [
    "@/contexts/I18nContext",
    `export const useI18n=()=>({language:'ar',isRTL:true,fonts:{bold:'bold',medium:'medium'}});`,
  ],
  [
    "react",
    `const createElement = (type, props, ...children) => ({ type, props: { ...props, children } }); const React = { createElement }; globalThis.React = React; export { createElement }; export default React;`,
  ],
  [
    "react/jsx-runtime",
    `export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx;`,
  ],
  ["react-native-svg", `export default 'Svg'; export const Path = 'Path';`],
]);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "expo-font" || specifier === "@expo/vector-icons")
      throw new Error(
        "Icon fonts unavailable: simulate blocked font downloads",
      );
    return stubs.has(specifier)
      ? {
          url: `spec-icon-test:${encodeURIComponent(specifier)}`,
          shortCircuit: true,
        }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.startsWith("spec-icon-test:")
      ? {
          format: "module",
          source: stubs.get(
            decodeURIComponent(url.slice("spec-icon-test:".length)),
          )!,
          shortCircuit: true,
        }
      : next(url, context);
  },
});

test("Every numeric Property icon renders with font loading unavailable", async () => {
  const { PropertySpecIcon } =
    await import("../components/PropertySpecIcon.tsx");
  for (const name of [
    "bed-outline",
    "shower",
    "sofa-outline",
    "car",
    "stairs",
    "set-square",
    "percent",
    "master-bedroom",
    "users",
    "calendar",
    "money",
    "building",
  ] as const) {
    const icon = PropertySpecIcon({ name, color: "#173F78", size: 24 });
    assert.equal(icon.type, "Svg");
    assert.equal(icon.props.width, 24);
    assert.equal(icon.props.stroke, "#173F78");
    assert.equal(icon.props.accessible, false);
    const child = Array.isArray(icon.props.children)
      ? icon.props.children[0]
      : icon.props.children;
    assert.equal(child.type, "Path");
    assert.ok(child.props.d.length > 0, name);
  }
});

test("Saved Property specifications never mount the additional icon-font family", async () => {
  const source = await readFile(
    resolveSourcePath("../app/property/[propertyCoreId].tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /MaterialCommunityIcons/);
  assert.match(source, /<CompactPropertySpecs specs=\{compactSpecs\}/);
  const compact = await readFile(
    resolveSourcePath(
      "../components/CompactPropertySpecs.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(compact, /<PropertySpecIcon\s+name=\{spec.icon\}/);
});

test("additional building details use compact label/value rows with small icons", async () => {
  const { CompactPropertySpecs } =
    await import("../components/CompactPropertySpecs");
  const specs = Array.from({ length: 5 }, (_, i) => ({
    fieldId: "field" + i,
    label: "وصف",
    value: String(i),
    icon: "building" as const,
  }));
  const tree = CompactPropertySpecs({
    specs,
    propertyType: "whole_building",
  }) as any;
  const nodes: any[] = [];
  function walk(node: any) {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object") return;
    nodes.push(node);
    walk(node.props?.children);
  }
  walk(tree);
  const cells = nodes.filter((n) =>
    n.props?.testID?.startsWith("property-spec-field"),
  );
  assert.equal(cells.length, 5);
  for (const cell of cells) {
    assert.equal(cell.props.style.flexDirection, "row-reverse");
    assert.equal(cell.props.style.minHeight, undefined);
    assert.equal(cell.props.style.paddingVertical, 8);
  }
  const icons = nodes.filter((n) => n.type === "PropertySpecIcon");
  assert.equal(icons.length, 5);
  assert.ok(icons.every((icon) => icon.props.size === 16));
});
