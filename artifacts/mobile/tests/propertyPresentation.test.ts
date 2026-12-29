import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Property } from "@workspace/property-domain";
import colors from "../constants/colors";

const stubs = new Map([
  [
    "react-native",
    `import React from 'react';export const View=({children,testID})=>React.createElement('div',{'data-testid':testID},children);export const Pressable=View;`,
  ],
  [
    "@/components/AppText",
    `import React from 'react';export const Text=({children,testID})=>React.createElement('span',{'data-testid':testID},children);`,
  ],
  [
    "./AppText",
    `import React from 'react';export const Text=({children,testID})=>React.createElement('span',{'data-testid':testID},children);`,
  ],
  ["@expo/vector-icons", `export const Feather=()=>null;`],
  ["./PropertySpecIcon", `export const PropertySpecIcon=()=>null;`],
  ["@/components/PropertySpecIcon", `export const PropertySpecIcon=()=>null;`],
  [
    "@/contexts/I18nContext",
    `export const useI18n=()=>({language:globalThis.__propertyPresentationLanguage??'ar',isRTL:globalThis.__propertyPresentationLanguage!=='en',fonts:{regular:'r',medium:'m',bold:'b'}});`,
  ],
  [
    "@/hooks/useColors",
    `export const useColors=()=>(${JSON.stringify(colors.light)});`,
  ],
  ["expo-router", `export const useRouter=()=>({push(){}});`],
  ["./MotionFeedback", `export const FeedbackPressable=()=>null;`],
  ["./RecordDateFooter", `export const RecordDateFooter=()=>null;`],
  [
    "./RecordActionMenu",
    `export const RecordActionMenu=()=>null,RecordActionsButton=()=>null;`,
  ],
  ["@/components/PropertyCover", `export const PropertyCover=()=>null;`],
]);
Object.assign(globalThis, { __propertyPresentationReact: React });
for (const [name, source] of stubs)
  stubs.set(
    name,
    source.replace(
      "import React from 'react';",
      "const React=globalThis.__propertyPresentationReact;",
    ),
  );
registerHooks({
  resolve(name, context, next) {
    return stubs.has(name)
      ? { url: "property-presentation-test:" + name, shortCircuit: true }
      : next(name, context);
  },
  load(url, context, next) {
    return url.startsWith("property-presentation-test:")
      ? {
          format: "module",
          source: stubs.get(url.slice("property-presentation-test:".length))!,
          shortCircuit: true,
        }
      : next(url, context);
  },
});

const property: Property = {
  core: {
    id: "presentation",
    propertyType: "apartment",
    locationArea: { id: "salmiya" },
    block: "4",
    privateNotes: {
      value: "PRIVATE NOTE",
      privacy: { classification: "private_notes", disclosurePolicy: "never" },
    },
    ownerSource: {
      value: "PRIVATE OWNER",
      privacy: {
        classification: "owner_source",
        disclosurePolicy: "explicit_per_share",
      },
    },
  },
  activeOffer: {
    id: "offer",
    propertyCoreId: "presentation",
    transaction: "rent",
    rentalPrice: { amount: 450, currencyCode: "KWD" },
    rentalPeriodId: "monthly",
  },
  typeDetails: {
    propertyType: "apartment",
    apartmentSubtype: "standard_apartment",
    bedroomCount: 3,
    bathroomCount: 2,
    parkingSpaceCount: 0,
  },
  areaSquareMeters: 120,
};

test("card keeps entered identity, block, price cadence and known facts without leaking private fields or mutating data", async () => {
  const { PropertyCardContent } =
    await import("../components/PropertyVisualSummary");
  const before = JSON.stringify(property);
  const html = renderToStaticMarkup(
    React.createElement(PropertyCardContent, {
      property: { ...property, listingTitle: "شقة بإطلالة مفتوحة" },
      title: "شقة",
      area: "السالمية",
      price: "450 د.ك شهريًا",
    }),
  );
  for (const expected of [
    "شقة بإطلالة مفتوحة",
    "السالمية",
    "قطعة 4",
    "450 د.ك شهريًا",
    "معروض للإيجار",
    "property-presentation-fact-bedrooms",
    "لا يوجد",
  ])
    assert.ok(html.includes(expected), expected);
  assert.doesNotMatch(html, /PRIVATE NOTE|PRIVATE OWNER/);
  assert.equal(JSON.stringify(property), before);
});
test("unknown facts are omitted while explicit zero parking stays visible", async () => {
  const { PropertyPresentationFacts } =
    await import("../components/PropertyPresentation");
  const basic = {
    ...property,
    areaSquareMeters: undefined,
    typeDetails: undefined,
  };
  assert.equal(
    renderToStaticMarkup(
      React.createElement(PropertyPresentationFacts, { property: basic }),
    ),
    "",
  );
  const html = renderToStaticMarkup(
    React.createElement(PropertyPresentationFacts, { property }),
  );
  assert.match(html, /property-presentation-fact-parking/);
  assert.match(html, /لا يوجد/);
});
test("commercial cards retain area and never add residential bedroom specifications", async () => {
  const { PropertyPresentationFacts } =
    await import("../components/PropertyPresentation");
  const commercial: Property = {
    ...property,
    core: { ...property.core, propertyType: "office" },
    typeDetails: { propertyType: "office", bathroomCount: 1 },
  };
  const html = renderToStaticMarkup(
    React.createElement(PropertyPresentationFacts, {
      property: commercial,
      compact: true,
    }),
  );
  assert.match(html, /120 م²/);
  assert.doesNotMatch(html, /fact-bedrooms/);
});
test("detail price uses the caller's resolved values and does not invent a missing price or cadence", async () => {
  const { PropertyPresentationSummary } =
    await import("../components/PropertyPresentation");
  const props = {
    title: "شقة",
    location: "السالمية",
    status: React.createElement("span", null, "معروض للإيجار"),
    variant: "detail" as const,
  };
  const unknown = renderToStaticMarkup(
    React.createElement(PropertyPresentationSummary, props),
  );
  assert.doesNotMatch(
    unknown,
    /property-compact-price|property-compact-cadence/,
  );
  const resolved = renderToStaticMarkup(
    React.createElement(PropertyPresentationSummary, {
      ...props,
      price: "800 د.ك",
      cadence: "سنويًا",
    }),
  );
  assert.match(resolved, /800 د.ك/);
  assert.match(resolved, /سنويًا/);
});
test("sale and rented status remain truthful and long English identity remains readable", async () => {
  const { PropertyCardContent } =
    await import("../components/PropertyVisualSummary");
  const scope = globalThis as typeof globalThis & {
    __propertyPresentationLanguage?: string;
  };
  scope.__propertyPresentationLanguage = "en";
  try {
    const title =
      "A spacious apartment with a very long property title for a narrow screen";
    const html = renderToStaticMarkup(
      React.createElement(PropertyCardContent, {
        property: {
          ...property,
          rentalAvailability: "rented",
          listingTitle: title,
        },
        title: "Apartment",
        area: "Salmiya",
        price: "450 KWD monthly",
      }),
    );
    assert.match(html, /Rented/);
    assert.ok(html.includes(title));
    assert.match(html, /Block 4/);
  } finally {
    delete scope.__propertyPresentationLanguage;
  }
});

test("detail removes only the actual summary source fields and retains additional data", async () => {
  const { additionalPropertySpecs } =
    await import("../services/propertyPresentationLayout");
  const { compactPropertySpecs } =
    await import("../services/compactPropertyDetails");
  const input = [
    ["bedroomCount", 3],
    ["bathroomCount", 2],
    ["parkingSpaceCount", 0],
    ["areaSquareMeters", "120 م²"],
    ["builtUpAreaSquareMeters", "150 م²"],
    ["floorNumber", 2],
    ["masterBedroomCount", 1],
    ["furnishing", "غير مفروش"],
  ].map(([fieldId, value]) => ({
    fieldId: String(fieldId),
    label: String(fieldId),
    value,
  }));
  const before = JSON.stringify(property);
  for (const language of ["ar", "en"] as const) {
    const specs = compactPropertySpecs(input, language, "apartment");
    const result = additionalPropertySpecs(specs, property, language);
    assert.deepEqual(
      result.map((row) => row.fieldId),
      [
        "masterBedroomCount",
        "floorNumber",
        "builtUpAreaSquareMeters",
        "furnishing",
      ],
    );
    assert.equal(specs.length, 8);
  }
  assert.equal(JSON.stringify(property), before);
});

test("summary-only properties have no empty additional section; unknown summary values do not hide saved details", async () => {
  const { additionalPropertySpecs } =
    await import("../services/propertyPresentationLayout");
  const { compactPropertySpecs } =
    await import("../services/compactPropertyDetails");
  const { CompactPropertySpecs } =
    await import("../components/CompactPropertySpecs");
  const specs = compactPropertySpecs(
    [{ fieldId: "bedroomCount", label: "غرف", value: 3 }],
    "ar",
    "apartment",
  );
  const extra = additionalPropertySpecs(specs, property, "ar");
  assert.equal(
    renderToStaticMarkup(
      React.createElement(CompactPropertySpecs, { specs: extra }),
    ),
    "",
  );
  const unknown: Property = {
    ...property,
    typeDetails: undefined,
    areaSquareMeters: undefined,
  };
  assert.equal(additionalPropertySpecs(specs, unknown, "ar").length, 1);
});

test("fallback built-up area is removed once while floor and zero-valued additional facts remain", async () => {
  const { additionalPropertySpecs } =
    await import("../services/propertyPresentationLayout");
  const { compactPropertySpecs } =
    await import("../services/compactPropertyDetails");
  const office: Property = {
    ...property,
    core: { ...property.core, propertyType: "office" },
    areaSquareMeters: undefined,
    typeDetails: {
      propertyType: "office",
      builtUpAreaSquareMeters: 180,
      bathroomCount: 1,
      floorNumber: 0,
    },
  };
  const specs = compactPropertySpecs(
    [
      { fieldId: "builtUpAreaSquareMeters", label: "المساحة", value: "180 م²" },
      { fieldId: "bathroomCount", label: "حمام", value: 1 },
      { fieldId: "floorNumber", label: "الدور", value: 0 },
    ],
    "ar",
    "office",
  );
  assert.deepEqual(
    additionalPropertySpecs(specs, office, "ar").map((row) => row.fieldId),
    ["floorNumber"],
  );
});
