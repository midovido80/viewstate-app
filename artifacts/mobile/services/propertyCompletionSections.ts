import type { Property } from "@workspace/property-domain";

export function propertyCompletionSections(
  property: Property,
  hasSource: boolean,
  language: "ar" | "en",
): string[] {
  const ar = language === "ar";
  const details = property.typeDetails;
  return [
    ...(!details ||
    Object.keys(details).every(
      (key) => key === "propertyType" || key === "apartmentSubtype",
    )
      ? [ar ? "المواصفات" : "Specifications"]
      : []),
    ...(!property.attachments?.some((item) => item.kind === "image")
      ? [ar ? "الصور" : "Photos"]
      : []),
    ...(!property.locationEnrichment?.manualLocationText &&
    !property.locationEnrichment?.mapsLink &&
    !property.locationEnrichment?.coordinates
      ? [ar ? "الموقع الدقيق" : "Exact location"]
      : []),
    ...(!hasSource ? [ar ? "مصدر العرض" : "Listing source"] : []),
  ];
}
