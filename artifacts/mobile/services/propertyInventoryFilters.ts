import {
  projectPropertyProfileDetails,
  type Property,
} from "@workspace/property-domain";
import { projectPropertyFacts } from "./propertyFactProjection";

export interface PropertyInventoryFilters {
  areas: readonly string[];
  minimumPrice?: number;
  maximumPrice?: number;
  bedrooms?: number;
  bathrooms?: number;
}
export const EMPTY_PROPERTY_INVENTORY_FILTERS: PropertyInventoryFilters = {
  areas: [],
};

export function propertyMatchesInventoryFilters(
  property: Property,
  filters: PropertyInventoryFilters,
): boolean {
  if (
    filters.areas.length &&
    !filters.areas.includes(property.core.locationArea.id)
  )
    return false;
  const facts = {
    ...projectPropertyFacts(property).templateFacts,
    ...projectPropertyProfileDetails(
      property.core.propertyType,
      property.activeOffer.transaction,
      (property.typeDetails ?? {}) as Record<string, unknown>,
    ),
  };
  if (
    filters.bedrooms !== undefined &&
    (typeof facts.bedroomCount !== "number" ||
      facts.bedroomCount < filters.bedrooms)
  )
    return false;
  if (
    filters.bathrooms !== undefined &&
    (typeof facts.bathroomCount !== "number" ||
      facts.bathroomCount < filters.bathrooms)
  )
    return false;
  if (
    filters.minimumPrice !== undefined ||
    filters.maximumPrice !== undefined
  ) {
    const offer = property.activeOffer;
    const price =
      offer.transaction === "sale" ? offer.salePrice : offer.rentalPrice;
    if (
      !price ||
      price.currencyCode !== "KWD" ||
      !Number.isFinite(price.amount)
    )
      return false;
    if (
      filters.minimumPrice !== undefined &&
      price.amount < filters.minimumPrice
    )
      return false;
    if (
      filters.maximumPrice !== undefined &&
      price.amount > filters.maximumPrice
    )
      return false;
  }
  return true;
}
