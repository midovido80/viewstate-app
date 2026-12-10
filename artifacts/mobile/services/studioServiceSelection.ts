import type { Transaction } from "@workspace/property-domain";
import type { StudioFormValues } from "./studioFormModel";

export type StudioServiceId =
  | "kitchen"
  | "parking"
  | "guard"
  | "ac"
  | "hall"
  | "balcony"
  | "gym"
  | "pool"
  | "elevator"
  | "seaView";
const featureFields = {
  guard: "hasSecurityGuard",
  balcony: "hasBalcony",
  gym: "hasSharedGym",
  pool: "hasSharedPool",
  elevator: "hasElevator",
  seaView: "hasSeaView",
} as const;

/** Restored drafts and save candidates retain the transaction chosen at entry. */
export function withStudioTransaction(
  values: StudioFormValues,
  transaction: Transaction,
): StudioFormValues {
  return values.transaction === transaction
    ? values
    : { ...values, transaction };
}

export function studioServiceSelected(
  values: StudioFormValues,
  id: StudioServiceId,
): boolean {
  if (id === "kitchen")
    return values.kitchens !== undefined
      ? values.kitchens.length > 0
      : values.kitchen === "yes";
  if (id === "hall" || id === "parking") return values[id] === "yes";
  if (id === "ac")
    return (
      values.amenitySelections?.hasCentralAC === "yes" ||
      values.amenitySelections?.hasSplitAC === "yes"
    );
  return values.amenitySelections?.[featureFields[id]] === "yes";
}

/** An explicit kitchen toggle replaces the legacy count; untouched records retain it. */
export function toggleStudioService(
  values: StudioFormValues,
  id: StudioServiceId,
): StudioFormValues {
  const next = studioServiceSelected(values, id) ? "no" : "yes";
  if (id === "kitchen")
    return { ...values, kitchens: undefined, kitchen: next };
  if (id === "hall" || id === "parking") return { ...values, [id]: next };
  if (id === "ac")
    return {
      ...values,
      amenitySelections: {
        ...values.amenitySelections,
        hasCentralAC: next,
        hasSplitAC: "no",
      },
    };
  return {
    ...values,
    amenitySelections: {
      ...values.amenitySelections,
      [featureFields[id]]: next,
    },
  };
}
