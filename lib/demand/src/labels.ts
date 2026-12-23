import type { DemandActivity, DemandExtra, DemandForm, DemandKind, DemandOccupancy } from "./form.ts";
import { questionsFor, readAmount } from "./form.ts";
import type { DemandState } from "./contract.ts";

export const KIND_LABEL: Record<DemandKind, string> = {
  apartment: "شقة",
  studio: "استوديو",
  floor: "دور",
  house: "بيت",
  villa: "فيلا",
  chalet: "شاليه",
  building: "عمارة",
  shop: "محل",
  office: "مكتب",
  warehouse: "مخزن",
  complex: "مجمع تجاري",
};
export const OCCUPANCY_LABEL: Record<DemandOccupancy, string> = {
  family: "عائلة",
  bachelor: "عزاب",
  women: "موظفات",
  company_staff: "موظفو شركة",
  any: "غير محدد",
};
export const EXTRA_LABEL: Record<DemandExtra, string> = {
  centralAC: "تكييف مركزي",
  parking: "موقف سيارة",
  elevator: "مصعد",
  balcony: "بلكونة",
  maid_room: "غرفة خادمة",
  driverRoom: "غرفة سائق",
  garden: "حديقة",
  pool: "مسبح",
};
export const FURNISHING_LABEL = {
  unfurnished: "غير مفروش",
  semi_furnished: "نصف مفروش",
  furnished: "مفروش",
} as const;
export const PERIOD_LABEL = {
  daily: "يوميًا",
  monthly: "شهريًا",
  yearly: "سنويًا",
} as const;
export const ACTIVITY_LABEL: Record<DemandActivity, string> = {
  retail: "بيع وتجزئة",
  restaurant: "مطعم أو كافيه",
  clinic: "عيادة",
  office: "مكتب خدمات",
};
export const PROPERTY_LABEL: Record<string, string> = {
  apartment: "شقة",
  floor: "دور",
  house: "بيت",
  villa: "فيلا",
  chalet: "شاليه",
  whole_building: "عمارة",
  commercial_complex: "مجمع تجاري",
  shop: "محل",
  office: "مكتب",
  warehouse: "مخزن",
  other_built_property: "عقار",
};

/** Plain-language state for the customer. */
export const CUSTOMER_STATE: Record<DemandState, { title: string; detail: string }> = {
  new: {
    title: "وصل طلبك",
    detail: "طلبك عند فريق فيو ستيت. نبدأ البحث ونرد عليك هنا.",
  },
  reviewing: {
    title: "نبحث لك الآن",
    detail: "فريق فيو ستيت يطابق طلبك مع العقارات المتوفرة.",
  },
  offered: {
    title: "وجدنا لك عقارًا",
    detail: "شاهد التفاصيل وقل لنا إذا كان يناسبك.",
  },
  interested: {
    title: "سنتواصل معك",
    detail: "وصلنا اهتمامك. فريق فيو ستيت يتصل بك لترتيب المعاينة.",
  },
  closed: { title: "الطلب مغلق", detail: "انتهى العمل على هذا الطلب." },
  cancelled: { title: "ألغيت الطلب", detail: "أوقفنا البحث عن هذا الطلب." },
};
/** The same states from the ViewState team's side. */
export const OPERATOR_STATE: Record<DemandState, string> = {
  new: "جديد",
  reviewing: "قيد البحث",
  offered: "بانتظار رد الزبون",
  interested: "الزبون مهتم",
  closed: "مغلق",
  cancelled: "ألغاه الزبون",
};

export function money(amount: number): string {
  return `${amount.toLocaleString("en-US")} د.ك`;
}

export function demandTitle(form: Pick<DemandForm, "kind" | "purpose">): string {
  return `${form.kind ? KIND_LABEL[form.kind] : "عقار"} ${form.purpose === "buy" ? "للشراء" : "للإيجار"}`;
}

export function budgetText(form: DemandForm): string {
  if (form.openBudget) return "السعر مفتوح";
  const from = readAmount(form.budgetFrom);
  const to = readAmount(form.budgetTo);
  const amount = from && to
    ? `من ${from.toLocaleString("en-US")} إلى ${money(to)}`
    : to
      ? `حتى ${money(to)}`
      : "";
  return form.purpose === "rent" && amount
    ? `${amount} ${PERIOD_LABEL[form.period]}`
    : amount;
}

/** One reviewable list, used before sending and in the sent request. */
export function summaryRows(
  form: DemandForm,
  areaName: (id: string) => string,
): { label: string; value: string }[] {
  if (!form.kind || !form.purpose) return [];
  const ask = questionsFor(form.kind, form.purpose);
  const area = readAmount(form.minimumArea);
  const extras = form.extras.filter((item) => ask.extras.includes(item));
  return [
    { label: "المطلوب", value: demandTitle(form) },
    {
      label: "المنطقة",
      value: form.allKuwait ? "كل الكويت" : form.areaIds.map(areaName).join("، "),
    },
    { label: "السعر", value: budgetText(form) },
    ...(ask.bedrooms && form.bedrooms
      ? [{ label: "غرف النوم", value: `${form.bedrooms} أو أكثر` }]
      : []),
    ...(ask.bathrooms && form.bathrooms
      ? [{ label: "الحمامات", value: `${form.bathrooms} أو أكثر` }]
      : []),
    ...(ask.occupancy && form.occupancy && form.occupancy !== "any"
      ? [{ label: "السكن", value: OCCUPANCY_LABEL[form.occupancy] }]
      : []),
    ...(ask.furnishing && form.furnishing
      ? [{ label: "الأثاث", value: FURNISHING_LABEL[form.furnishing] }]
      : []),
    ...(ask.activity && form.activity
      ? [{ label: "النشاط", value: ACTIVITY_LABEL[form.activity] }]
      : []),
    ...(area ? [{ label: "المساحة", value: `${area} م² أو أكثر` }] : []),
    ...(extras.length
      ? [{ label: "إضافات", value: extras.map((item) => EXTRA_LABEL[item]).join("، ") }]
      : []),
    ...(form.note.trim() ? [{ label: "ملاحظة", value: form.note.trim() }] : []),
  ].filter((row) => row.value);
}
