import {
  validateSeekerRequirement,
  type CatalogPreference,
  type PropertyType,
  type ResidentialAmenity,
  type SeekerRequirement,
} from "@workspace/property-domain";

/** What a customer calls the place, mapped below to ViewState's own types. */
export const DEMAND_KINDS = [
  "apartment",
  "studio",
  "floor",
  "house",
  "villa",
  "chalet",
  "building",
  "shop",
  "office",
  "warehouse",
  "complex",
] as const;
export type DemandKind = (typeof DEMAND_KINDS)[number];
export type DemandPurpose = "rent" | "buy";

const PROPERTY_TYPE: Record<DemandKind, PropertyType> = {
  apartment: "apartment",
  studio: "apartment",
  floor: "floor",
  house: "house",
  villa: "villa",
  chalet: "chalet",
  building: "whole_building",
  shop: "shop",
  office: "office",
  warehouse: "warehouse",
  complex: "commercial_complex",
};

export const DEMAND_EXTRAS = [
  "centralAC",
  "parking",
  "elevator",
  "balcony",
  "maid_room",
  "driverRoom",
  "garden",
  "pool",
] as const;
export type DemandExtra = (typeof DEMAND_EXTRAS)[number];
export type DemandOccupancy =
  "family" | "bachelor" | "women" | "company_staff" | "any";
export type DemandActivity = "retail" | "restaurant" | "clinic" | "office";

/** Numeric answers stay as typed text so half-finished input is never lost. */
export interface DemandForm {
  readonly purpose?: DemandPurpose;
  readonly kind?: DemandKind;
  readonly allKuwait: boolean;
  readonly areaIds: readonly string[];
  readonly budgetFrom: string;
  readonly budgetTo: string;
  readonly openBudget: boolean;
  readonly period: "monthly" | "daily" | "yearly";
  readonly bedrooms?: number;
  readonly bathrooms?: number;
  readonly occupancy?: DemandOccupancy;
  readonly furnishing?: "furnished" | "semi_furnished" | "unfurnished";
  readonly activity?: DemandActivity;
  readonly minimumArea: string;
  readonly extras: readonly DemandExtra[];
  readonly name: string;
  readonly phone: string;
  readonly note: string;
}

export const EMPTY_DEMAND_FORM: DemandForm = {
  allKuwait: false,
  areaIds: [],
  budgetFrom: "",
  budgetTo: "",
  openBudget: false,
  period: "monthly",
  minimumArea: "",
  extras: [],
  name: "",
  phone: "",
  note: "",
};

export interface DemandQuestions {
  readonly bedrooms: boolean;
  readonly bathrooms: boolean;
  readonly occupancy: boolean;
  readonly furnishing: boolean;
  readonly period: boolean;
  readonly activity: boolean;
  readonly extras: readonly DemandExtra[];
}

const residential = new Set<DemandKind>([
  "apartment",
  "studio",
  "floor",
  "house",
  "villa",
  "chalet",
]);

/** ViewState has no commercial complex rentals to match against. */
export function kindsFor(purpose: DemandPurpose): readonly DemandKind[] {
  return purpose === "rent"
    ? DEMAND_KINDS.filter((kind) => kind !== "complex")
    : DEMAND_KINDS;
}

/** Only questions that make sense for this place are shown or sent. */
export function questionsFor(
  kind: DemandKind,
  purpose: DemandPurpose,
): DemandQuestions {
  const home = residential.has(kind);
  const extras: DemandExtra[] = ["centralAC"];
  if (kind !== "warehouse") extras.push("parking");
  if (["apartment", "floor", "studio"].includes(kind)) extras.push("elevator");
  if (kind === "office") extras.push("elevator");
  if (home && kind !== "studio") {
    extras.push("balcony", "maid_room", "driverRoom");
    if (["house", "villa", "chalet"].includes(kind))
      extras.push("garden", "pool");
  }
  return {
    bedrooms: home && kind !== "studio",
    bathrooms: home && kind !== "studio",
    occupancy: home && purpose === "rent",
    furnishing: home && purpose === "rent",
    period: purpose === "rent" && ["chalet", "studio"].includes(kind),
    activity: kind === "shop",
    extras,
  };
}

const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
const persianDigits = "۰۱۲۳۴۵۶۷۸۹";
export function latinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (digit) => String(arabicDigits.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String(persianDigits.indexOf(digit)));
}

/** Undefined means empty; null means the text is not a usable amount. */
export function readAmount(value: string): number | undefined | null {
  const text = latinDigits(value).replace(/[\s,،٬]/g, "");
  if (!text) return undefined;
  if (!/^\d{1,9}$/.test(text)) return null;
  const amount = Number(text);
  return amount > 0 ? amount : null;
}

/** People say "250" for a 250,000 house. Ask rather than send a wrong budget. */
export function suggestThousands(
  value: string,
  purpose: DemandPurpose | undefined,
): number | undefined {
  const amount = readAmount(value);
  return purpose === "buy" && amount && amount < 5000
    ? amount * 1000
    : undefined;
}

/** Eight-digit Kuwaiti numbers, or a full international number. */
export function normalizeDemandPhone(value: string): string | null {
  const text = latinDigits(value).trim();
  const digits = text.replace(/\D/g, "");
  if (/[^\d\s()+.-]/.test(text)) return null;
  const international = text.startsWith("+")
    ? digits
    : digits.startsWith("00")
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith("965")
        ? digits
        : undefined;
  if (international === undefined)
    return /^[24569]\d{7}$/.test(digits) ? `+965${digits}` : null;
  if (international.startsWith("965"))
    return /^965[24569]\d{7}$/.test(international) ? `+${international}` : null;
  return /^[1-9]\d{7,14}$/.test(international) ? `+${international}` : null;
}

export type DemandField =
  | "purpose"
  | "kind"
  | "areas"
  | "budgetFrom"
  | "budgetTo"
  | "minimumArea"
  | "name"
  | "phone"
  | "note";
export const DEMAND_STEPS = ["place", "areas", "details", "contact"] as const;
export type DemandStep = (typeof DEMAND_STEPS)[number];

export function stepErrors(
  form: DemandForm,
  step: DemandStep,
): Partial<Record<DemandField, string>> {
  const errors: Partial<Record<DemandField, string>> = {};
  if (step === "place") {
    if (!form.purpose) errors.purpose = "اختر إيجار أو شراء.";
    if (!form.kind) errors.kind = "اختر نوع العقار.";
  }
  if (step === "areas" && !form.allKuwait && form.areaIds.length === 0)
    errors.areas = "اختر منطقة واحدة على الأقل، أو «كل الكويت».";
  if (step === "details") {
    const from = readAmount(form.budgetFrom);
    const to = readAmount(form.budgetTo);
    if (!form.openBudget) {
      if (from === null) errors.budgetFrom = "اكتب السعر أرقامًا فقط.";
      if (to === null) errors.budgetTo = "اكتب السعر أرقامًا فقط.";
      else if (to === undefined)
        errors.budgetTo = "اكتب أعلى سعر يناسبك، أو اختر «السعر مفتوح».";
      else if (from && from > to)
        errors.budgetTo = "أعلى سعر لازم يكون أكبر من أقل سعر.";
      if (!errors.budgetFrom && suggestThousands(form.budgetFrom, form.purpose))
        errors.budgetFrom = "أكّد السعر: هل تقصد بالآلاف؟";
      if (!errors.budgetTo && suggestThousands(form.budgetTo, form.purpose))
        errors.budgetTo = "أكّد السعر: هل تقصد بالآلاف؟";
    }
    if (readAmount(form.minimumArea) === null)
      errors.minimumArea = "اكتب المساحة أرقامًا فقط.";
  }
  if (step === "contact") {
    const name = form.name.trim();
    if (name.length < 2 || name.length > 80) errors.name = "اكتب اسمك.";
    if (!normalizeDemandPhone(form.phone))
      errors.phone =
        "اكتب رقمًا كويتيًا من 8 أرقام، أو رقمًا دوليًا يبدأ بـ +.";
    if (form.note.length > 500) errors.note = "الملاحظة أطول من 500 حرف.";
  }
  return errors;
}

export function firstInvalidStep(form: DemandForm): DemandStep | undefined {
  return DEMAND_STEPS.find((step) => Object.keys(stepErrors(form, step)).length);
}

/** Changing the place drops answers that no longer have a visible question. */
export function withPlace(
  form: DemandForm,
  purpose: DemandPurpose | undefined,
  kind: DemandKind | undefined,
): DemandForm {
  const allowedKind =
    purpose && kind && !kindsFor(purpose).includes(kind) ? undefined : kind;
  const next: DemandForm = { ...form, purpose, kind: allowedKind };
  if (!purpose || !allowedKind) return next;
  const ask = questionsFor(allowedKind, purpose);
  return {
    ...next,
    // Rent and sale prices are never comparable.
    ...(form.purpose && form.purpose !== purpose
      ? { budgetFrom: "", budgetTo: "" }
      : {}),
    period: ask.period ? form.period : "monthly",
    bedrooms: ask.bedrooms ? form.bedrooms : undefined,
    bathrooms: ask.bathrooms ? form.bathrooms : undefined,
    occupancy: ask.occupancy ? form.occupancy : undefined,
    furnishing: ask.furnishing ? form.furnishing : undefined,
    activity: ask.activity ? form.activity : undefined,
    extras: form.extras.filter((extra) => ask.extras.includes(extra)),
  };
}

/** The matching facts exactly as ViewState's own requests store them. */
export type DemandFacts = Omit<SeekerRequirement, "id" | "seekerId">;

export function buildDemandFacts(form: DemandForm): DemandFacts {
  const { purpose, kind } = form;
  if (!purpose || !kind || firstInvalidStep({ ...form, name: "--", phone: "50000000" }))
    throw new Error("DEMAND_FORM_INCOMPLETE");
  const ask = questionsFor(kind, purpose);
  const has = (extra: DemandExtra) =>
    ask.extras.includes(extra) && form.extras.includes(extra);
  const preferences: CatalogPreference[] = [];
  if (kind === "studio" || kind === "apartment")
    preferences.push({
      field: "apartmentSubtype",
      kind: "choice",
      value: kind === "studio" ? "studio" : "standard_apartment",
    });
  const area = readAmount(form.minimumArea);
  if (area)
    preferences.push({
      field: ["house", "villa", "building", "complex"].includes(kind)
        ? "plotAreaSquareMeters"
        : "builtUpAreaSquareMeters",
      kind: "number",
      comparison: "minimum",
      value: area,
    });
  if (ask.furnishing && form.furnishing)
    preferences.push({
      field: "furnishing",
      kind: "choice",
      value: form.furnishing,
    });
  if (has("parking"))
    preferences.push(
      kind === "studio"
        ? { field: "hasParking", kind: "feature", value: true }
        : {
            field: "parkingSpaceCount",
            kind: "number",
            comparison: "minimum",
            value: 1,
          },
    );
  if (has("pool"))
    preferences.push({ field: "hasPool", kind: "feature", value: true });
  const amenities = (
    ["elevator", "balcony", "maid_room", "garden"] as const
  ).filter(
    (item) => residential.has(kind) && has(item),
  ) as ResidentialAmenity[];
  const from = form.openBudget ? undefined : readAmount(form.budgetFrom);
  const to = form.openBudget ? undefined : readAmount(form.budgetTo);
  const facts = {
    purpose,
    propertyType: PROPERTY_TYPE[kind],
    preferredAreaMode: form.allKuwait ? "all_kuwait" : "specific_areas",
    preferredAreaIds: form.allKuwait ? [] : [...form.areaIds],
    budget: {
      ...(from ? { minimum: from } : {}),
      ...(to ? { maximum: to } : {}),
      currencyCode: "KWD",
    },
    ...(form.openBudget ? { unspecifiedFields: ["budget"] } : {}),
    notes: "",
    ...(kind === "floor" ? { floorUse: "residential" } : {}),
    ...(purpose === "rent" ? { rentalPeriodId: form.period } : {}),
    ...(ask.bedrooms && form.bedrooms ? { bedroomsMinimum: form.bedrooms } : {}),
    ...(ask.bathrooms && form.bathrooms
      ? { bathroomsMinimum: form.bathrooms }
      : {}),
    ...(ask.occupancy && form.occupancy && form.occupancy !== "any"
      ? { occupancy: form.occupancy }
      : {}),
    ...(has("centralAC") ? { centralAC: true } : {}),
    ...(has("driverRoom") ? { driverRoom: true } : {}),
    ...(ask.activity && form.activity
      ? { commercialActivity: form.activity }
      : {}),
    ...(kind === "office" && has("elevator")
      ? { commercialServices: { elevators: true } }
      : {}),
    ...(amenities.length ? { preferredAmenities: amenities } : {}),
    ...(preferences.length ? { catalogPreferences: preferences } : {}),
  };
  // The same validator ViewState runs before saving a request.
  const checked = validateSeekerRequirement({
    ...facts,
    id: "00000000-0000-4000-8000-000000000000",
  });
  if (!checked.ok)
    throw new Error(
      "DEMAND_FACTS_INVALID:" +
        checked.issues.map((item) => item.path.join(".")).join(","),
    );
  return facts as unknown as DemandFacts;
}
