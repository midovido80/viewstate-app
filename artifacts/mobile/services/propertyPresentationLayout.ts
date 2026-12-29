import type { Property } from "@workspace/property-domain";
import type { CompactPropertySpec } from "./compactPropertyDetails";
import { propertyVisualFacts } from "./propertyVisualPresentation";

export function propertyPresentationFacts(
  property: Property,
  language: "ar" | "en",
) {
  return propertyVisualFacts(property, language)
    .filter((fact) => fact.id !== "maid")
    .slice(0, 4);
}

// Match source fields rather than labels so distinct areas and parking details survive.
export function additionalPropertySpecs(
  specs: readonly CompactPropertySpec[],
  property: Property,
  language: "ar" | "en",
) {
  const shown = new Set(
    propertyPresentationFacts(property, language)
      .map((fact) => fact.sourceField)
      .filter(Boolean),
  );
  return specs.filter((spec) => !shown.has(spec.fieldId));
}
