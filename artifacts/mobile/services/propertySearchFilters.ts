import { toEnglishDigits } from "@/constants/market";
import type { Property } from "@workspace/property-domain";
import { getAreaById } from "@/constants/kuwait-areas";
import { normalizeFlexibleSearchText } from "./flexibleSearch";
export interface PropertySearchFilters {
  area: string;
  minimum: string;
  maximum: string;
  publisher: string;
}
export const emptyPropertyFilters: PropertySearchFilters = {
  area: "",
  minimum: "",
  maximum: "",
  publisher: "",
};
export function propertyPrice(property: Property): number | undefined {
  const offer = property.activeOffer;
  return offer?.transaction === "rent"
    ? offer.rentalPrice?.amount
    : offer?.salePrice?.amount;
}
export function filterProperty(
  property: Property,
  filters: PropertySearchFilters,
  publisher = "",
): boolean {
  const normalize = normalizeFlexibleSearchText;
  const number = (s: string) =>
    s.trim()
      ? Number(
          toEnglishDigits(s)
            .replace(/[,٬\s]/g, "")
            .replace(/٫/g, "."),
        )
      : undefined;
  const minimum = number(filters.minimum),
    maximum = number(filters.maximum),
    price = propertyPrice(property);
  const area = getAreaById(property.core.locationArea.id);
  if (
    filters.area.trim() &&
    !normalize(
      `${area?.ar ?? ""} ${area?.en ?? ""} ${property.core.locationArea.id}`,
    ).includes(normalize(filters.area).trim())
  )
    return false;
  if (
    filters.publisher.trim() &&
    !normalize(publisher).includes(normalize(filters.publisher).trim())
  )
    return false;
  if (
    minimum !== undefined &&
    (!Number.isFinite(minimum) || price === undefined || price < minimum)
  )
    return false;
  if (
    maximum !== undefined &&
    (!Number.isFinite(maximum) || price === undefined || price > maximum)
  )
    return false;
  return true;
}
