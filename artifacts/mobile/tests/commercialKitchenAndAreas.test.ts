import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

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
    "export const View='View';export const useWindowDimensions=()=>({fontScale:1});",
  ],
  ["@/components/AppText", "export const Text='Text';"],
  [
    "@/contexts/I18nContext",
    "export const useI18n=()=>({language:'ar',isRTL:true,fonts:{semiBold:'Tajawal'}});",
  ],
  [
    "./FormChoices",
    "export const CompactDropdown='CompactDropdown',ChoiceGrid='ChoiceGrid',ChoiceTile='ChoiceTile',ChoiceChip='ChoiceChip';",
  ],
  [
    "./KuwaitAreaSelector",
    "export const KuwaitAreaSelector='KuwaitAreaSelector';",
  ],
]);
stubs.set(
  "@/components/PropertyWizard",
  "export const BathroomKitchenRow='BathroomKitchenRow',KitchenSlot='KitchenSlot';",
);
stubs.set("@/components/FormField", "export const TextInput='TextInput';");
stubs.set(
  "@/components/OrderedPropertyAmenities",
  "export const OrderedPropertyAmenities='OrderedPropertyAmenities';",
);
stubs.set(
  "@/components/PropertyFormCard",
  "export const PropertyFormCard='PropertyFormCard';export const propertyFormInputStyle={};",
);
stubs.set(
  "@/components/NumericQuickPick",
  "export const NumericQuickPick='NumericQuickPick';",
);
stubs.set("@/hooks/useColors", "export const useColors=()=>({});");
stubs.set(
  "@/components/FormChoices",
  "export const ChoiceTile='ChoiceTile',ChoiceGrid='ChoiceGrid';",
);
registerHooks({
  resolve(specifier, context, next) {
    return stubs.has(specifier)
      ? { url: "form-repair:" + specifier, shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url.startsWith("form-repair:")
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
test("commercial kitchen exposes presence plus private/shared, without counts, layout or equipment", async () => {
  const { KitchenFields } = await import("../components/KitchenFields");
  let selected: any;
  const render = (value?: any) =>
    all(
      KitchenFields({
        commercial: true,
        scopeKey: "office",
        value,
        onChange: (v) => (selected = v),
      }),
    );
  let nodes = render();
  assert.equal(
    nodes.some((n) => n.props?.testID === "kitchen-count"),
    false,
  );
  nodes
    .find((n) => n.props?.testID === "commercial-kitchen-exists")
    .props.onPress();
  assert.deepEqual(selected, [{}]);
  nodes = render(selected);
  assert.deepEqual(
    nodes.filter((n) => n.props?.role === "radio").map((n) => n.props.label),
    ["خاص", "مشترك"],
  );
  nodes
    .find((n) => n.props?.testID === "commercial-kitchen-shared")
    .props.onPress();
  assert.deepEqual(selected, [{ access: "shared" }]);
  nodes = render(selected);
  nodes
    .find((n) => n.props?.testID === "commercial-kitchen-exists")
    .props.onPress();
  assert.deepEqual(selected, []);
  assert.equal(
    render([]).some((n) => n.props?.role === "radio"),
    false,
  );
});
test("residential kitchens retain count, layout and equipment controls", async () => {
  const { KitchenFields } = await import("../components/KitchenFields");
  const nodes = all(
    KitchenFields({ scopeKey: "villa", value: [{}], onChange: () => {} }),
  );
  assert.ok(nodes.some((n) => n.props?.testID === "kitchen-count"));
  assert.ok(nodes.some((n) => n.props?.label === "التصنيف"));
  assert.ok(nodes.some((n) => n.props?.label === "التجهيز"));
});
test("request areas offer only all Kuwait and a directly available area picker", async () => {
  const { RequirementAreaFields } =
    await import("../components/RequirementAreaFields");
  let result: any;
  const nodes = all(
    RequirementAreaFields({
      mode: "all_kuwait",
      selectedIds: [],
      onChange: (mode, ids) => (result = { mode, ids }),
    }),
  );
  const allButton = nodes.find((n) => n.type === "ChoiceTile");
  const picker = nodes.find((n) => n.type === "KuwaitAreaSelector");
  assert.ok(allButton && picker);
  assert.equal(nodes.filter((n) => n.type === "ChoiceTile").length, 1);
  assert.equal(picker.props.placeholder, "اختر منطقة");
  assert.equal(result, undefined);
  picker.props.onChange(["salmiya", "hawally"]);
  assert.deepEqual(result, {
    mode: "specific_areas",
    ids: ["salmiya", "hawally"],
  });
  allButton.props.onPress();
  assert.deepEqual(result, { mode: "all_kuwait", ids: [] });
});

test("office and shop fields use Commercial purpose without changing their stored field identities", async () => {
  const { getPropertyFormField } =
    await import("../services/propertyFormCatalog");
  assert.equal(getPropertyFormField("intendedUse").label[1], "الغرض التجاري");
  assert.equal(
    getPropertyFormField("commercialActivity").label[1],
    "الغرض التجاري",
  );
});

test("commercial Floor sale includes the shared presence and access slots beside its approved fields", async () => {
  const { CommercialComplexSaleFields } =
    await import("../components/CommercialComplexSaleFields");
  const nodes = all(
    CommercialComplexSaleFields({
      profile: "floor",
      recordScopeKey: "floor-sale",
      values: { floorUse: "commercial", kitchens: '[{"access":"private"}]' },
      onChange: () => {},
    }),
  );
  assert.ok(nodes.some((n) => n.type === "BathroomKitchenRow"));
  assert.ok(nodes.some((n) => n.type === "KitchenSlot"));
});
