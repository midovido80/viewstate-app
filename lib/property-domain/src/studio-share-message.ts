import type { PropertyDetailField } from "./taxonomy.ts";
import type { Property } from "./types.ts";

/** Compact public Studio facts; disclosure-only fields are appended by the sharing policy. */
export function studioShareMessageLines(
  property: Property,
  normalFields: ReadonlySet<string>,
  details: readonly { field: PropertyDetailField; value: unknown }[],
  excludedDetails: readonly PropertyDetailField[],
  language: "ar" | "en",
  areaName: string,
): string[] {
  const ar = language === "ar";
  const excluded = new Set(excludedDetails);
  const facts = new Map(
    details
      .filter((item) => !excluded.has(item.field))
      .map((item) => [item.field, item.value]),
  );
  const lines: string[] = [];
  const transaction =
    property.activeOffer.transaction === "sale"
      ? ar
        ? "للبيع"
        : "For sale"
      : ar
        ? "للإيجار"
        : "For rent";
  if (normalFields.has("transaction") || normalFields.has("property_type")) {
    lines.push(
      "🔑 " +
        [
          normalFields.has("transaction") ? transaction : "",
          normalFields.has("property_type") ? (ar ? "استوديو" : "Studio") : "",
        ]
          .filter(Boolean)
          .join(" · "),
    );
  }
  if (normalFields.has("area")) lines.push(`📍 ${areaName}`);
  if (normalFields.has("price")) {
    const price =
      property.activeOffer.transaction === "sale"
        ? property.activeOffer.salePrice
        : property.activeOffer.rentalPrice;
    lines.push(
      `💰 ${price.amount} ${price.currencyCode === "KWD" ? (ar ? "دينار" : "KWD") : price.currencyCode}`,
    );
  }
  if (!normalFields.has("type_details")) return lines;
  const occupancy = facts.get("occupancy");
  const occupancyLabels: Record<string, string> = ar
    ? {
        family: "عائلات",
        bachelor: "عزاب",
        company_staff: "شركات",
        women: "سيدات",
        mixed: "مختلط",
        any: "الكل",
      }
    : {
        family: "Family",
        bachelor: "Bachelor",
        company_staff: "Company staff",
        women: "Women",
        mixed: "Mixed",
        any: "Any",
      };
  if (typeof occupancy === "string" && occupancyLabels[occupancy])
    lines.push(`👥 ${occupancyLabels[occupancy]}`);
  for (const [field, icon, label] of [
    ["studioRoomCount", "🛏️", ar ? "غرفة" : "Room"],
    ["bathroomCount", "🚿", ar ? "حمام" : "Bathroom"],
  ] as const) {
    const value = facts.get(field);
    if (typeof value === "number") lines.push(`${icon} ${label} ${value}`);
  }
  const area = facts.get("builtUpAreaSquareMeters");
  if (typeof area === "number") lines.push(`📐 ${area} ${ar ? "م²" : "m²"}`);
  const kitchens = facts.get("kitchens");
  const kitchen = details.some((item) => item.field === "kitchens")
    ? Array.isArray(kitchens)
      ? kitchens.length > 0
      : undefined
    : facts.get("hasKitchen");
  if (typeof kitchen === "boolean")
    lines.push(
      `🍽️ ${kitchen ? (ar ? "مطبخ" : "Kitchen") : ar ? "بدون مطبخ" : "No kitchen"}`,
    );
  const amenities = [
    ["hasElevator", "🛗", ar ? "مصعد" : "Elevator"],
    ["hasSharedPool", "🏊", ar ? "مسبح مشترك" : "Shared pool"],
    ["hasSecurityGuard", "🛡️", ar ? "أمن" : "Security"],
    ["hasSharedGym", "🏋️", ar ? "جيم" : "Gym"],
    ["hasParking", "🚗", ar ? "موقف" : "Parking"],
    ["hasCentralAC", "❄️", ar ? "تكييف مركزي" : "Central A/C"],
    ["hasSplitAC", "❄️", ar ? "سبليت" : "Split A/C"],
    ["hasHall", "🛋️", ar ? "صالة" : "Hall"],
    ["hasBalcony", "🌤️", ar ? "بلكون" : "Balcony"],
    ["hasSeaView", "🌊", ar ? "إطلالة بحرية" : "Sea view"],
  ] as const;
  const selected = amenities
    .filter(([field]) => facts.get(field) === true)
    .map(([, icon, label]) => `${icon} ${label}`);
  if (selected.length) lines.push(selected.join(" - "));
  return lines;
}
