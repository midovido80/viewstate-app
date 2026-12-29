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
