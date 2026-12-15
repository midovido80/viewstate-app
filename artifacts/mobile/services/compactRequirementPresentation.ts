import type { SeekerRequirement } from "@workspace/property-domain";
import {
  getRequirementDetailsRows,
  type RequirementDetailRow,
} from "./requirementDetailsPresentation";
import { getWantedApartmentSubtypeLabel } from "./propertyDetailPresentation";
import { getFloorTypeLabel } from "./propertySectorSelection";
import { getAreaById } from "@/constants/kuwait-areas";
import { formatMatchingBudget } from "./matchingPresentation";

export function requirementDisplayType(
  requirement: SeekerRequirement,
  language: "ar" | "en",
  translate: (key: string) => string,
) {
  const base = translate(`propertyType.${requirement.propertyType}`);
  return requirement.propertyType === "apartment"
    ? getWantedApartmentSubtypeLabel(requirement, language) || base
    : requirement.propertyType === "floor"
      ? getFloorTypeLabel(requirement.floorUse, language, base)
      : base;
}
export function requirementChoiceTitle(
  requirement: SeekerRequirement,
  language: "ar" | "en",
  translate: (key: string) => string,
) {
  const type = requirementDisplayType(requirement, language, translate);
  const areas =
    requirement.preferredAreaMode === "all_kuwait"
      ? language === "ar"
        ? "كل الكويت"
        : "All Kuwait"
      : (requirement.preferredAreaIds ?? [])
          .map((id) => getAreaById(id)?.[language])
          .filter(Boolean)
          .join("، ");
  return [type, areas].filter(Boolean).join(" · ");
}

/** Display only: keep every persisted criterion, omit repeated identity and merge budget bounds. */
export function compactRequirementRows(
  requirement: SeekerRequirement,
  language: "ar" | "en",
  translate: (key: string) => string,
): RequirementDetailRow[] {
  const all = getRequirementDetailsRows(requirement, language, translate);
  const omitted = new Set([
    "purpose",
    "propertyType",
    "apartmentSubtype",
    "floorUse",
    "preferredAreaMode",
    "budget.minimum",
    "budget.maximum",
    "rentalPeriodId",
    "budget",
  ]);
  const labels: Record<string, string> =
    language === "ar"
      ? {
          bedroomsMinimum: "غرف النوم",
          bathroomsMinimum: "الحمامات",
          masterBedroomsMinimum: "غرف ماستر",
          preferredAreaIds: "المنطقة",
        }
      : {
          bedroomsMinimum: "Bedrooms",
          bathroomsMinimum: "Bathrooms",
          masterBedroomsMinimum: "Master bedrooms",
          preferredAreaIds: "Area",
        };
  const rows = all
    .filter((row) => !omitted.has(row.field))
    .map((row) => ({
      ...row,
      label: labels[row.field] ?? row.label,
      value: [
        "bedroomsMinimum",
        "bathroomsMinimum",
        "masterBedroomsMinimum",
      ].includes(row.field)
        ? row.value + "+"
        : row.value,
      section:
        row.section === "location" ? ("specifications" as const) : row.section,
    }));
  if (requirement.preferredAreaMode === "all_kuwait")
    rows.unshift({
      section: "specifications",
      field: "preferredAreaMode",
      label: language === "ar" ? "المنطقة" : "Area",
      value: language === "ar" ? "كل الكويت" : "All Kuwait",
    });
  const cadence =
    requirement.purpose === "rent" && requirement.rentalPeriodId
      ? (language === "ar"
          ? { daily: "يوميًا", monthly: "شهريًا", yearly: "سنويًا" }
          : { daily: "daily", monthly: "monthly", yearly: "yearly" })[
          requirement.rentalPeriodId
        ]
      : "";
  rows.push({
    section: "specifications",
    field: "budget",
    label: language === "ar" ? "الميزانية" : "Budget",
    value: [formatMatchingBudget(requirement, language), cadence]
      .filter(Boolean)
      .join(" · "),
  });
  return rows;
}
