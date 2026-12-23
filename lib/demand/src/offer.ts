import { matchingPropertyFacts, type Property } from "@workspace/property-domain";
import { FURNISHING_LABEL, PERIOD_LABEL, PROPERTY_LABEL, money } from "./labels.ts";

/** The only property facts a customer may receive. There is no owner,
 * address, map link or private note here, and the server rejects other keys. */
export interface DemandOffer {
  readonly propertyType: string;
  readonly transaction: "rent" | "sale";
  readonly areaId: string;
  readonly priceAmount: number;
  readonly rentalPeriodId?: "daily" | "monthly" | "yearly";
  readonly bedrooms?: number;
  readonly bathrooms?: number;
  readonly areaSquareMeters?: number;
  readonly floorNumber?: number;
  readonly furnishing?: "unfurnished" | "semi_furnished" | "furnished";
}

export function offerFromProperty(property: Property): DemandOffer {
  const facts = matchingPropertyFacts(property);
  const offer = property.activeOffer;
  const number = (value: unknown, least = 1) =>
    typeof value === "number" && Number.isFinite(value) && value >= least
      ? value
      : undefined;
  const period =
    offer.transaction === "rent" &&
    ["daily", "monthly", "yearly"].includes(offer.rentalPeriodId)
      ? (offer.rentalPeriodId as DemandOffer["rentalPeriodId"])
      : undefined;
  const result: DemandOffer = {
    propertyType: property.core.propertyType,
    transaction: offer.transaction,
    areaId: property.core.locationArea.id,
    priceAmount:
      offer.transaction === "rent"
        ? offer.rentalPrice.amount
        : offer.salePrice.amount,
    rentalPeriodId: period,
    bedrooms: number(facts.bedroomCount),
    bathrooms: number(facts.bathroomCount),
    areaSquareMeters: number(
      facts.builtUpAreaSquareMeters ?? facts.plotAreaSquareMeters,
    ),
    floorNumber: number(facts.floorNumber, -1),
    furnishing: ["unfurnished", "semi_furnished", "furnished"].includes(
      String(facts.furnishing),
    )
      ? (facts.furnishing as DemandOffer["furnishing"])
      : undefined,
  };
  return Object.fromEntries(
    Object.entries(result).filter(([, value]) => value !== undefined),
  ) as unknown as DemandOffer;
}

export function offerTitle(
  offer: DemandOffer,
  areaName: (id: string) => string,
): string {
  return `${PROPERTY_LABEL[offer.propertyType] ?? "عقار"} ${offer.transaction === "sale" ? "للبيع" : "للإيجار"} في ${areaName(offer.areaId)}`;
}

export function offerPrice(offer: DemandOffer): string {
  return offer.rentalPeriodId
    ? `${money(offer.priceAmount)} ${PERIOD_LABEL[offer.rentalPeriodId]}`
    : money(offer.priceAmount);
}

export function offerFacts(offer: DemandOffer): string[] {
  return [
    offer.bedrooms && `غرف النوم: ${offer.bedrooms}`,
    offer.bathrooms && `الحمامات: ${offer.bathrooms}`,
    offer.areaSquareMeters && `المساحة: ${offer.areaSquareMeters} م²`,
    offer.floorNumber !== undefined &&
      `الدور: ${offer.floorNumber === 0 ? "أرضي" : offer.floorNumber === -1 ? "سرداب" : offer.floorNumber}`,
    offer.furnishing && FURNISHING_LABEL[offer.furnishing],
  ].filter((item): item is string => Boolean(item));
}

/** Editable text the team starts from. */
export function offerMessage(
  customerName: string,
  offer: DemandOffer,
  areaName: (id: string) => string,
): string {
  return `مرحبًا ${customerName}، وجدنا لك ${offerTitle(offer, areaName)} بسعر ${offerPrice(offer)}. هل يناسبك؟`;
}
