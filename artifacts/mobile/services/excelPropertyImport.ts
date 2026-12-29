import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import {
  projectDraftToProperty,
  validateProperty,
  isPropertyProfileFieldVisible,
  type Property,
  type PropertyDraft,
  type TypeDetails,
} from "@workspace/property-domain";
import { KUWAIT_AREAS, KUWAIT_AREA_ALIASES } from "../constants/kuwait-areas";
import { MARKET_CONFIG, toEnglishDigits } from "../constants/market";
import {
  canonicalPropertyTypeChoice,
  getPropertyTypeChoices,
  type PropertyTypeChoice,
} from "./propertySectorSelection";
import type { PropertyStore } from "./persistence";
import {
  EXCEL_MAX_ROWS,
  EXCEL_SHEET,
  writeExcelWorkbook,
  type ExcelRow,
} from "./excelWorkbook";

export const EXCEL_COLUMNS = [
  "مرجع العقار",
  "المعاملة",
  "القطاع",
  "نوع العقار",
  "المنطقة",
  "السعر بالدينار",
  "دورية الإيجار",
  "عدد غرف النوم",
  "عدد الحمامات",
  "المساحة بالمتر المربع",
  "القطعة",
  "الوصف",
] as const;
export const EXCEL_TYPES: readonly (readonly [
  PropertyTypeChoice,
  string,
  string,
])[] = [
  ["whole_building", "بناية كاملة", "Whole building"],
  ["commercial_complex", "مجمع تجاري", "Commercial complex"],
  ["apartment", "شقة", "Apartment"],
  ["studio", "استوديو", "Studio"],
  ["duplex", "دوبلكس", "Duplex"],
  ["residential_floor", "دور سكني", "Residential floor"],
  ["commercial_floor", "دور تجاري", "Commercial floor"],
  ["house", "بيت", "House"],
  ["villa", "فيلا", "Villa"],
  ["office", "مكتب", "Office"],
  ["shop", "محل", "Shop"],
  ["warehouse", "مخزن", "Warehouse"],
  ["chalet", "شاليه", "Chalet"],
  ["other_built_property", "عقار مبني آخر", "Other built property"],
];
export type ExcelIssue = { ar: string; en: string };
export interface ReviewedExcelRow {
  number: number;
  values: string[];
  reference: string;
  errors: ExcelIssue[];
  warnings: ExcelIssue[];
  property?: Property;
  existingId?: string;
}
type ImportStore = Pick<
  PropertyStore,
  "getProperties" | "getProperty" | "saveProperty" | "getDeletedPropertyIds"
>;
const issue = (ar: string, en: string): ExcelIssue => ({ ar, en });
const normalized = (value: string) =>
  toEnglishDigits(value)
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
const referenceKey = (reference: string) => normalized(reference);
export const excelPropertyId = (reference: string) =>
  `excel-${bytesToHex(sha256(referenceKey(reference)))}`;
const choice = <T extends string>(
  raw: string,
  options: readonly (readonly [T, string, string])[],
): T | undefined =>
  options.find((row) =>
    row.some((value) => normalized(value) === normalized(raw)),
  )?.[0];

function parseNumber(raw: string): number | undefined {
  let value = toEnglishDigits(raw).replace(/٫/g, ".").replace(/٬/g, ",").trim();
  if (!value) return undefined;
  if (value.includes(",")) {
    if (!/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(value)) return NaN;
    value = value.replace(/,/g, "");
  }
  return /^\d+(\.\d+)?$/.test(value) && Number.isFinite(Number(value))
    ? Number(value)
    : NaN;
}
function resolveArea(raw: string) {
  const text = normalized(raw),
    ids = new Set<string>();
  for (const area of KUWAIT_AREAS)
    if ([area.id, area.ar, area.en].some((v) => normalized(v) === text))
      ids.add(area.id);
  for (const alias of KUWAIT_AREA_ALIASES)
    if ([alias.aliasAr, alias.aliasEn].some((v) => normalized(v) === text))
      ids.add(alias.canonicalAreaId);
  return ids.size === 1 ? [...ids][0] : undefined;
}
function facts(property: Property) {
  const details = property.typeDetails as unknown as
    Record<string, unknown> | undefined;
  const offer = property.activeOffer;
  return {
    basic: [
      property.core.propertyType,
      property.core.locationArea.id,
      offer.transaction,
      offer.transaction === "sale"
        ? offer.salePrice.amount
        : offer.rentalPrice.amount,
      offer.transaction === "rent" ? offer.rentalPeriodId : "",
    ],
    optional: [
      property.core.block,
      details?.apartmentSubtype,
      details?.floorUse ?? details?.propertyUse,
      details?.bedroomCount,
      details?.bathroomCount,
      property.areaSquareMeters,
    ],
  };
}
function similarProperties(left: Property, right: Property) {
  const a = facts(left),
    b = facts(right);
  return (
    a.basic.every((value, index) => value === b.basic[index]) &&
    a.optional.every(
      (value, index) =>
        value === undefined ||
        b.optional[index] === undefined ||
        value === b.optional[index],
    )
  );
}

export function reviewExcelRows(
  rows: readonly ExcelRow[],
  existing: readonly Property[],
  deletedIds: readonly string[] = [],
): ReviewedExcelRow[] {
  const header = rows[0];
  if (
    !header ||
    header.number !== 1 ||
    header.cells.some((c) => c?.error) ||
    header.cells.length !== EXCEL_COLUMNS.length ||
    !EXCEL_COLUMNS.every((label, i) => header.cells[i]?.value === label)
  )
    throw Error("EXCEL_HEADERS");
  if (rows.length < 2) throw Error("EXCEL_EMPTY");
  if (rows.length > EXCEL_MAX_ROWS + 1) throw Error("EXCEL_TOO_MANY_ROWS");
  const references = new Map<string, number>(),
    previousProperties = [...existing];
  for (const row of rows.slice(1)) {
    const key = referenceKey(row.cells[0]?.value ?? "");
    references.set(key, (references.get(key) ?? 0) + 1);
  }
  return rows.slice(1).map((row) => {
    const values = EXCEL_COLUMNS.map((_, i) => row.cells[i]?.value ?? "");
    const [
      reference,
      transactionText,
      sectorText,
      typeText,
      areaText,
      priceText,
      periodText,
      bedroomsText,
      bathroomsText,
      sizeText,
      block,
      description,
    ] = values;
    const errors: ExcelIssue[] = [],
      warnings: ExcelIssue[] = [];
    const add = (ar: string, en: string) => errors.push(issue(ar, en));
    row.cells.forEach((cell, i) => {
      if (i >= EXCEL_COLUMNS.length && (cell?.value || cell?.error))
        add("يوجد عمود إضافي غير مدعوم.", "An extra column is not supported.");
      if (cell?.error)
        add(
          `${EXCEL_COLUMNS[i] ?? i + 1}: ${cell.error === "formula" ? "استبدل المعادلة بقيمة ثابتة." : "قيمة أو تنسيق خلية غير مدعوم؛ استخدم نصًا أو رقمًا عاديًا."}`,
          `${EXCEL_COLUMNS[i] ?? i + 1}: ${cell.error === "formula" ? "Replace the formula with a fixed value." : "Use plain text or a number; this cell type or format is unsupported."}`,
        );
    });
    if (
      !reference ||
      reference.length > 100 ||
      /[\u0000-\u001f]/.test(reference)
    )
      add(
        "مرجع العقار مطلوب، بحد أقصى 100 حرف.",
        "Property reference is required, up to 100 characters.",
      );
    if ((references.get(referenceKey(reference)) ?? 0) > 1)
      add(
        "مرجع العقار مكرر داخل الملف؛ استخدم مرجعًا مختلفًا لكل عقار.",
        "Repeated reference in this file; use a different reference for each property.",
      );
    const transaction = choice(transactionText, [
      ["sale", "بيع", "Sale"],
      ["rent", "إيجار", "Rent"],
    ]);
    const sector = choice(sectorText, [
      ["residential", "سكني", "Residential"],
      ["commercial", "تجاري", "Commercial"],
    ]);
    const type = choice(typeText, EXCEL_TYPES),
      area = resolveArea(areaText);
    if (!transaction)
      add("المعاملة: اختر بيع أو إيجار.", "Transaction: choose Sale or Rent.");
    if (!sector)
      add(
        "القطاع: اختر سكني أو تجاري.",
        "Sector: choose Residential or Commercial.",
      );
    if (!type)
      add(
        "نوع العقار غير معروف؛ استخدم الأنواع في ورقة القيم المسموحة. الأراضي غير مدعومة.",
        "Unknown property type; use the allowed-values sheet. Land is not supported.",
      );
    if (
      type &&
      sector &&
      !getPropertyTypeChoices(sector, transaction).includes(type)
    )
      add(
        "نوع العقار لا يتوافق مع القطاع أو المعاملة.",
        "Property type is incompatible with the sector or transaction.",
      );
    if (!area)
      add(
        "المنطقة غير معروفة أو غير محددة؛ اختر اسمًا من ورقة المناطق.",
        "Area is unknown or ambiguous; choose a name from the Areas sheet.",
      );
    const price = parseNumber(priceText),
      bedrooms = parseNumber(bedroomsText),
      bathrooms = parseNumber(bathroomsText),
      size = parseNumber(sizeText);
    if (price === undefined || !Number.isFinite(price) || price <= 0)
      add(
        "السعر: أدخل مبلغًا أكبر من صفر بالدينار الكويتي.",
        "Price: enter a positive amount in KWD.",
      );
    for (const [label, en, value] of [
      ["عدد غرف النوم", "Bedrooms", bedrooms],
      ["عدد الحمامات", "Bathrooms", bathrooms],
    ] as const)
      if (value !== undefined && (!Number.isSafeInteger(value) || value < 0))
        add(
          `${label}: أدخل عددًا صحيحًا غير سالب.`,
          `${en}: enter a non-negative whole number.`,
        );
    if (size !== undefined && (!Number.isFinite(size) || size <= 0))
      add(
        "المساحة: أدخل رقمًا أكبر من صفر بالمتر المربع.",
        "Area: enter a positive number in square metres.",
      );
    const period = choice(periodText, [
      ["monthly", "شهري", "Monthly"],
      ["yearly", "سنوي", "Yearly"],
      ["daily", "يومي", "Daily"],
    ]);
    if (transaction === "rent" && !period)
      add(
        "دورية الإيجار: اختر شهري أو سنوي أو يومي.",
        "Rent period: choose Monthly, Yearly or Daily.",
      );
    if (transaction === "sale" && periodText)
      add(
        "اترك دورية الإيجار فارغة في عقار البيع.",
        "Leave the rent period empty for a sale.",
      );
    let property: Property | undefined;
    if (
      type &&
      transaction &&
      sector &&
      area &&
      price !== undefined &&
      price > 0
    ) {
      const canonical = canonicalPropertyTypeChoice(type);
      const subtype =
        type === "apartment"
          ? "standard_apartment"
          : canonical.apartmentSubtype;
      if (subtype === "studio" && bedrooms !== undefined)
        add(
          "اترك عدد غرف النوم فارغًا للاستوديو؛ مساحة النوم فيه مفتوحة.",
          "Leave bedrooms empty for a studio; its sleeping space is open plan.",
        );
      const detailValues = {
        ...(subtype ? { apartmentSubtype: subtype } : {}),
        ...(canonical.floorUse ? { floorUse: canonical.floorUse } : {}),
        ...(type === "other_built_property" ? { propertyUse: sector } : {}),
      };
      for (const [field, value, ar, en] of [
        ["bedroomCount", bedrooms, "غرف النوم", "Bedrooms"],
        ["bathroomCount", bathrooms, "الحمامات", "Bathrooms"],
      ] as const) {
        if (
          value !== undefined &&
          !isPropertyProfileFieldVisible(
            field,
            canonical.propertyType,
            transaction,
            detailValues,
          )
        )
          add(
            `${ar}: هذا الحقل لا ينطبق على نوع العقار المحدد.`,
            `${en}: this field does not apply to the selected property type.`,
          );
      }
      if (type === "other_built_property" && !description)
        add(
          "الوصف مطلوب لتوضيح نوع العقار المبني الآخر.",
          "Describe the Other built property type.",
        );
      const literal = description
        ? {
            value: description,
            privacy: {
              classification: "normal" as const,
              disclosurePolicy: "normal" as const,
            },
          }
        : undefined;
      const id = excelPropertyId(reference);
      const draft: PropertyDraft = {
        propertyCoreId: id,
        offerId: `${id}-offer`,
        propertyType: canonical.propertyType,
        locationAreaId: area,
        transaction,
        ...(transaction === "sale"
          ? {
              salePrice: {
                amount: price,
                currencyCode: MARKET_CONFIG.currencyCode,
              },
            }
          : {
              rentalPrice: {
                amount: price,
                currencyCode: MARKET_CONFIG.currencyCode,
              },
              rentalPeriodId: period,
            }),
        ...(block ? { block } : {}),
        ...(literal ? { description: literal } : {}),
        ...(subtype ? { apartmentSubtype: subtype } : {}),
        ...(type === "other_built_property"
          ? { otherBuiltPropertyClarification: literal }
          : {}),
      };
      const base = projectDraftToProperty(draft);
      if (base.ok) {
        property = {
          ...base.value,
          typeDetails: {
            ...base.value.typeDetails,
            propertyType: canonical.propertyType,
            ...detailValues,
            ...(bedrooms !== undefined ? { bedroomCount: bedrooms } : {}),
            ...(bathrooms !== undefined ? { bathroomCount: bathrooms } : {}),
          } as TypeDetails,
          ...(size !== undefined ? { areaSquareMeters: size } : {}),
        };
        if (!validateProperty(property).ok) {
          add(
            "البيانات لا تطابق قواعد حفظ العقار؛ راجع النوع والأرقام والوصف.",
            "The row fails the existing property validation; check type, numbers and description.",
          );
          property = undefined;
        }
      } else if (!errors.length)
        add(
          "البيانات الأساسية غير مكتملة أو غير صالحة.",
          "Basic property data is incomplete or invalid.",
        );
    }
    let existingId: string | undefined;
    if (property) {
      if (deletedIds.includes(property.core.id))
        add(
          "هذا المرجع يخص عقارًا محذوفًا؛ استخدم مرجعًا جديدًا لعقار جديد.",
          "This reference belongs to a deleted property; use a new reference for a new property.",
        );
      existingId = existing.find((p) => p.core.id === property!.core.id)?.core
        .id;
      if (existingId)
        warnings.push(
          issue(
            "سبق استيراد هذا المرجع؛ لن يُحفظ مرة أخرى ولن تُعدل بياناته.",
            "This reference was already imported; it will be skipped without editing it.",
          ),
        );
      else if (
        previousProperties.some((previous) =>
          similarProperties(previous, property!),
        )
      )
        warnings.push(
          issue(
            "يوجد عقار ببيانات أساسية مماثلة؛ راجعه وحدده يدويًا فقط إذا كان عقارًا مختلفًا.",
            "Similar basic facts exist; select this row manually only if it is a different property.",
          ),
        );
      if (!errors.length) previousProperties.push(property);
    }
    return {
      number: row.number,
      values,
      reference,
      errors,
      warnings,
      property,
      existingId,
    };
  });
}

export interface ExcelSaveResult {
  number: number;
  status: "saved" | "existing" | "similar" | "invalid" | "failed";
  propertyId?: string;
}
export async function saveReviewedExcelRows(input: {
  rows: readonly ReviewedExcelRow[];
  selected: ReadonlySet<number>;
  store: ImportStore;
  progress?: (results: readonly ExcelSaveResult[]) => void;
  assertActive?: () => void;
}): Promise<ExcelSaveResult[]> {
  const results: ExcelSaveResult[] = [];
  for (const row of input.rows.filter((row) =>
    input.selected.has(row.number),
  )) {
    input.assertActive?.();
    const property = row.property;
    let result: ExcelSaveResult;
    if (
      row.errors.length ||
      !property ||
      !validateProperty(property).ok ||
      property.core.id !== excelPropertyId(row.reference)
    )
      result = { number: row.number, status: "invalid" };
    else {
      try {
        const existing = await input.store.getProperties();
        input.assertActive?.();
        const old = existing.find((p) => p.core.id === property.core.id);
        if (old)
          result = {
            number: row.number,
            status: "existing",
            propertyId: old.core.id,
          };
        else if (
          ((await input.store.getDeletedPropertyIds?.()) ?? []).includes(
            property.core.id,
          )
        )
          result = { number: row.number, status: "invalid" };
        else if (
          !row.warnings.length &&
          existing.some((p) => similarProperties(p, property))
        )
          result = { number: row.number, status: "similar" };
        else {
          input.assertActive?.();
          try {
            await input.store.saveProperty(property);
          } catch {
            /* read-back resolves a write whose acknowledgement was lost */
          }
          input.assertActive?.();
          const saved = await input.store.getProperty(property.core.id);
          result =
            saved && JSON.stringify(saved) === JSON.stringify(property)
              ? {
                  number: row.number,
                  status: "saved",
                  propertyId: property.core.id,
                }
              : { number: row.number, status: "failed" };
        }
      } catch {
        input.assertActive?.();
        result = { number: row.number, status: "failed" };
      }
    }
    results.push(result);
    input.progress?.([...results]);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return results;
}

export function createExcelPropertyTemplate() {
  return writeExcelWorkbook([
    { name: EXCEL_SHEET, rows: [EXCEL_COLUMNS] },
    {
      name: "تعليمات",
      rows: [
        [
          "نموذج استيراد عقارات ViewState",
          "ViewState property import template",
        ],
        [
          "أضف كل عقار في صف مستقل تحت عناوين ورقة العقارات. لا تغير أسماء الأعمدة أو الورقة.",
          "One property per row in العقارات. Keep sheet name and headers unchanged.",
        ],
        [
          "الحد: 500 عقار و5 ميغابايت. ملف XLSX فقط؛ استخدم قيمًا ثابتة دون معادلات أو خلايا مدمجة.",
          "Maximum 500 properties and 5 MB. XLSX only; fixed values, no formulas or merged cells.",
        ],
        [
          "مرجع العقار إلزامي وثابت وفريد داخل الحساب، مثل OFFICE-A-001. احتفظ به عند إعادة رفع الملف.",
          "Required stable reference, unique within the account, e.g. OFFICE-A-001. Keep it when re-uploading.",
        ],
        [
          "إعادة استيراد المرجع تتخطاه ولا تعدل العقار السابق. لا تغير المراجع لتجاوز التكرار.",
          "Re-import skips an existing reference and never updates it. Do not change references to bypass duplicates.",
        ],
        [
          "إلزامي: المرجع والمعاملة والقطاع والنوع والمنطقة والسعر، ودورية الإيجار لعقار الإيجار.",
          "Required: reference, transaction, sector, type, area, price; rent period for rentals.",
        ],
        [
          "الغرف والحمامات والمساحة والقطعة والوصف اختيارية حسب النوع. الوصف إلزامي للعقار المبني الآخر.",
          "Bedrooms, bathrooms, size, block and description are optional by type; Other built property requires description.",
        ],
        [
          "المساحة بالمتر المربع والسعر بالدينار الكويتي. مثال: 1250.500 أو 1,250.500. الفاصلة العشرية نقطة.",
          "Square metres and KWD. Example: 1250.500 or 1,250.500. Decimal separator: dot.",
        ],
        [
          "للاستوديو لا تدخل عدد غرف النوم. لا تدخل غرفًا أو حمامات لأنواع لا تعرض هذه الحقول.",
          "Leave bedrooms empty for studios; leave counts empty for types without those fields.",
        ],
        [
          "هذه عقارات معروضة فقط، دون الأراضي أو طلبات العملاء أو الصور أو بيانات الملاك.",
          "Offered properties only. No land, client requirements, photos or owner contacts.",
        ],
        [
          "راجع ورقة القيم المسموحة والمناطق والأمثلة. الأمثلة لا تُستورد تلقائيًا.",
          "See allowed values, areas and examples. Examples are never imported automatically.",
        ],
        [
          "تظهر المعاينة والأخطاء قبل الحفظ. صحح الملف ثم أعد رفعه. التفاصيل الناقصة تستكمل من العقار.",
          "Preview errors before saving. Correct the workbook and upload again. Complete other details from the property.",
        ],
      ],
    },
    {
      name: "القيم المسموحة",
      rows: [
        ["الحقل", "العربية", "English / code"],
        ["المعاملة", "بيع", "sale"],
        ["المعاملة", "إيجار", "rent"],
        ["القطاع", "سكني", "residential"],
        ["القطاع", "تجاري", "commercial"],
        ["دورية الإيجار", "شهري", "monthly"],
        ["دورية الإيجار", "سنوي", "yearly"],
        ["دورية الإيجار", "يومي", "daily"],
        ...EXCEL_TYPES.map(([code, ar]) => ["نوع العقار", ar, code]),
        [
          "ملاحظة",
          "المجمع التجاري للبيع فقط. الأدوار السكنية والتجارية تتبع قطاعها.",
          "Commercial complex: sale only. Floor types must match their sector.",
        ],
      ],
    },
    {
      name: "المناطق",
      rows: [
        ["المنطقة", "Area", "المحافظة"],
        ...KUWAIT_AREAS.map((a) => [a.ar, a.en, a.governorateAr]),
      ],
    },
    {
      name: "أمثلة",
      rows: [
        EXCEL_COLUMNS,
        [
          "DEMO-A-001",
          "إيجار",
          "سكني",
          "شقة",
          "السالمية",
          "450",
          "شهري",
          "3",
          "2",
          "120",
          "10",
          "مثال فقط",
        ],
        [
          "DEMO-A-002",
          "بيع",
          "تجاري",
          "مكتب",
          "شرق",
          "85000",
          "",
          "",
          "",
          "80",
          "",
          "مثال فقط",
        ],
      ],
    },
  ]);
}
