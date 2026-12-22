import { KUWAIT_AREAS, KUWAIT_AREA_ALIASES } from "@/constants/kuwait-areas";
import type { PropertyDetailField } from "@workspace/property-domain";

/** Suggestions only. No business record, person or permission is created by parsing. */
export interface ImportFacts {
  intent?: "offered" | "wanted";
  transaction?: "rent" | "sale";
  choice?: string;
  areaIds: string[];
  allKuwait?: boolean;
  price?: number;
  minimum?: number;
  period?: "daily" | "monthly" | "yearly";
  block?: string;
  details: Partial<Record<PropertyDetailField, string>>;
  areaSquareMeters?: number;
  warnings: string[];
}
export const importWarningCopy: Record<string, [string, string]> = {
  ocr: [
    "النص من صورة وقد تُقرأ الأرقام بشكل غير صحيح؛ راجع السعر والأعداد مع الصورة الأصلية.",
    "Image OCR can misread numbers. Check price and counts against the original image.",
  ],
  intent: [
    "أكد هل الرسالة عرض أم طلب عميل.",
    "Confirm offer or client request.",
  ],
  transaction: [
    "أكد الإيجار أو البيع؛ المعاملة غير واضحة.",
    "Confirm rent or sale; the transaction is unclear.",
  ],
  type: ["أكد نوع العقار؛ النوع غير واضح.", "Confirm the property type."],
  areas: [
    "وردت مناطق متعددة؛ أكد المنطقة المناسبة.",
    "Several areas were mentioned; confirm the area.",
  ],
  price: [
    "السعر ناقص أو متعدد؛ راجعه مع مدة الإيجار والعملة.",
    "Price is missing or ambiguous; review amount, currency and rental period.",
  ],
  period: [
    "مدة الإيجار غير مذكورة؛ أكدها قبل المتابعة.",
    "Rental period is missing; confirm it before continuing.",
  ],
  currency: [
    "وردت عملة غير الدينار الكويتي؛ أدخل القيمة الصحيحة بنفسك.",
    "A non-KWD currency was mentioned; enter the correct amount yourself.",
  ],
  numbers: [
    "وردت أعداد أو مواصفات متعارضة؛ راجع الرسالة.",
    "Conflicting specifications; review the original message.",
  ],
  analysis: [
    "تعذر اقتراح الحقول تلقائيًا؛ النص محفوظ. راجع البيانات وأدخلها يدويًا.",
    "Automatic suggestions could not be prepared. Your text is saved; review and enter the fields manually.",
  ],
  areaUnit: [
    "وحدة المساحة غير مدعومة؛ راجع المساحة وأدخلها بالمتر المربع.",
    "Unsupported area unit; review and enter the area in square metres.",
  ],
  link: [
    "الرابط مرجع فقط؛ لم نجلب محتواه.",
    "Link retained as a reference; its content was not fetched.",
  ],
};
export function normalizeImportText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[\u064b-\u065fـ]/g, "")
    .toLowerCase();
}
const numberValue = (s: string) =>
  Number(s.replace(/[,٬]/g, "").replace(/٫/g, "."));
const unique = <T>(values: T[]) => [...new Set(values)];
const letterOrDigit = /[\p{L}\p{N}]/u;
const token = (text: string, phrase: string) => {
  for (
    let at = text.indexOf(phrase);
    at >= 0;
    at = text.indexOf(phrase, at + 1)
  ) {
    const before = text[at - 1],
      after = text[at + phrase.length];
    const left =
      !before ||
      !letterOrDigit.test(before) ||
      (before === "ب" && (!text[at - 2] || !letterOrDigit.test(text[at - 2])));
    if (left && (!after || !letterOrDigit.test(after))) return true;
  }
  return false;
};
const N = "(\\d+(?:[,.٬٫]\\d+)*)";

export function analyzeImportMessage(raw: string): ImportFacts {
  try {
    return analyzeMessage(raw);
  } catch {
    // Suggestions must never prevent reviewing the durable original message.
    return { areaIds: [], details: {}, warnings: ["analysis"] };
  }
}
function analyzeMessage(raw: string): ImportFacts {
  const text = normalizeImportText(raw),
    warnings: string[] = [];
  const wanted =
    /مطلوب|ابحث|نبحث|طلب (?:شراء|استئجار)|looking for|wanted|seeking/.test(
      text,
    );
  const offered = /معروض|متاح|للايجار|للبيع|for rent|for sale|available/.test(
    text,
  );
  const rent = /ايجار|استئجار|للايجار|rent|lease/.test(text);
  const sale = /للبيع|شراء|للشراء|for sale|buy|purchase/.test(text);
  const facts: ImportFacts = { areaIds: [], details: {}, warnings };
  if (wanted) facts.intent = "wanted";
  else if (offered) facts.intent = "offered";
  else warnings.push("intent");
  if (rent !== sale) facts.transaction = rent ? "rent" : "sale";
  else warnings.push("transaction");
  const types: [string, RegExp][] = [
    ["studio", /استوديو|ستوديو|\bstudio\b/],
    ["duplex", /دوبلكس|دوبليكس|\bduplex\b/],
    ["villa", /فيلا|فيله|\bvilla\b/],
    ["house", /\bhouse\b|بيت/],
    ["chalet", /شاليه|\bchalet\b/],
    ["whole_building", /عماره|عمارة|whole building|entire building/],
    ["commercial_floor", /دور تجاري|commercial floor/],
    ["residential_floor", /دور سكني|residential floor/],
    ["commercial_complex", /مجمع تجاري|commercial complex/],
    ["office", /مكتب|\boffice\b/],
    ["shop", /محل|\bshop\b/],
    ["warehouse", /مخزن|مستودع|\bwarehouse\b/],
  ];
  const foundTypes = types.filter(([, re]) => re.test(text)).map(([v]) => v);
  if (foundTypes.length === 1) facts.choice = foundTypes[0];
  else if (!foundTypes.length && /شقه|شقة|\bapartment\b|\bflat\b/.test(text))
    facts.choice = "apartment";
  else warnings.push("type");
  const matches = KUWAIT_AREAS.filter(
    (a) =>
      token(text, normalizeImportText(a.ar)) ||
      token(text, normalizeImportText(a.en)),
  );
  const aliases = KUWAIT_AREA_ALIASES.filter((a) =>
    [a.aliasAr, a.aliasEn].some(
      (v) => v && token(text, normalizeImportText(v)),
    ),
  );
  facts.areaIds = unique([
    ...matches.map((a) => a.id),
    ...aliases.map((a) => a.canonicalAreaId),
  ]);
  if (
    wanted &&
    /كل مناطق الكويت|كل الكويت|all kuwait|any area|all areas/.test(text)
  )
    facts.allKuwait = true;
  if (facts.areaIds.length > 1) warnings.push("areas");
  const values = (pattern: RegExp, source = text) =>
    unique(
      [...source.matchAll(pattern)]
        .map((m) => numberValue(m[1]))
        .filter(Number.isFinite),
    );
  const assignCount = (field: PropertyDetailField, names: string) => {
    const countText =
      field === "bedroomCount"
        ? text.replace(
            /(?:\d+\s*)?(?:غرف(?:ه|ة)?\s+(?:ماستر|خادمه|خادمة|سائق)|master bedrooms?)(?:\s*[:：]?\s*\d+)?/gu,
            " ",
          )
        : text;
    const first = [
      ...countText.matchAll(
        new RegExp(`${N}\\s*(?:${names})(?![\\p{L}])`, "gu"),
      ),
    ].filter(
      (m) =>
        !/(?:غرف(?: نوم)?|غرفه|غرفة|حمامات|حمام|مواقف|موقف|الدور|الطابق|bedrooms?|bathrooms?|baths?|beds?|parking spaces?|floor number)\s*[:：]\s*$/u.test(
          countText.slice(0, m.index),
        ),
    );
    const all = first.map((m) => numberValue(m[1]));
    const second = [
      ...countText.matchAll(
        new RegExp(`(?:${names})(?![\\p{L}])\\s*[:：]?\\s*${N}`, "gu"),
      ),
    ]
      .filter((m) => {
        if (/[:：]/u.test(m[0])) return true;
        const tail = countText.slice(m.index! + m[0].length);
        // In "3 rooms 2 baths 400 monthly", 2 belongs to baths and 400 is money.
        if (
          /^\s*(?:غرف|غرفه|غرفة|حمام|موقف|ماستر|متر|د\s*\.?\s*ك|دينار|شهري|سنوي|يومي|bed|bath|parking|kwd|kd\b|monthly|yearly|daily|per\s|sqm|m2)/u.test(
            tail,
          )
        )
          return false;
        return !first.some(
          (p) => m.index! >= p.index! && m.index! < p.index! + p[0].length,
        );
      })
      .map((m) => numberValue(m[1]));
    const nums = unique(
      [...all, ...second].filter(
        (n) => Number.isInteger(n) && n >= 0 && n <= 1000,
      ),
    );
    if (nums.length === 1) facts.details[field] = String(nums[0]);
    else if (nums.length > 1) warnings.push("numbers");
  };
  assignCount("bedroomCount", "غرف نوم|غرف|غرفه|غرفة|bedrooms?|beds?");
  assignCount("bathroomCount", "حمامات|حمام|bathrooms?|baths?");
  for (const [field, short] of [
    ["bedroomCount", "غ"],
    ["bathroomCount", "ح"],
  ] as const) {
    const counts = values(
      new RegExp(`(?:^|[\\s،,؛;])${N}\\s*${short}(?=$|[\\s،,؛;])`, "gu"),
    );
    if (
      counts.length === 1 &&
      Number.isInteger(counts[0]) &&
      counts[0] <= 1000
    ) {
      if (facts.details[field] && facts.details[field] !== String(counts[0])) {
        delete facts.details[field];
        warnings.push("numbers");
      } else facts.details[field] = String(counts[0]);
    } else if (counts.length > 1) {
      delete facts.details[field];
      warnings.push("numbers");
    }
  }
  assignCount("parkingSpaceCount", "مواقف|موقف|parking spaces?");
  assignCount("masterBedroomCount", "غرف ماستر|ماستر|master bedrooms?");
  assignCount("floorNumber", "رقم الدور|الطابق|الدور|floor number");
  // Explicit dual forms; a bare service word does not establish its count.
  for (const [field, re] of [
    ["bedroomCount", /غرفتين|غرفتان/],
    ["bathroomCount", /حمامين|حمامان/],
  ] as const) {
    if (re.test(text) && !facts.details[field]) facts.details[field] = "2";
  }
  const area = values(
    new RegExp(
      `${N}\\s*(?:متر مربع|متر|م²|م2|sqm|m²|m2|sq\\.?\\s*m)(?![\\p{L}])`,
      "gu",
    ),
  );
  if (area.length === 1 && area[0] > 0) facts.areaSquareMeters = area[0];
  else if (area.length > 1) warnings.push("numbers");
  if (/قدم مربع|قدم|square feet|sq\.?\s*ft|\bsqft\b|ft²/u.test(text))
    warnings.push("areaUnit");
  const blocks = values(
    new RegExp(
      `(?:قطعه|قطعة|block|(?<![\\p{L}\\p{N}])ق)\\s*[:：]?\\s*${N}`,
      "gu",
    ),
  );
  if (blocks.length === 1 && blocks[0] >= 1 && blocks[0] <= 12)
    facts.block = String(blocks[0]);
  const periods = unique(
    [
      /شهري|بالشهر|monthly|per month|\/month/.test(text) ? "monthly" : "",
      /سنوي|بالسنه|yearly|annual|per year/.test(text) ? "yearly" : "",
      /يومي|باليوم|daily|per day/.test(text) ? "daily" : "",
    ].filter(Boolean),
  );
  if (periods.length === 1) facts.period = periods[0] as ImportFacts["period"];
  if (facts.transaction === "rent" && !facts.period) warnings.push("period");
  const foreign = /ريال|درهم|دولار|جنيه|\b(?:sar|aed|usd|egp|dollar)\b|\$/.test(
    text,
  );
  // Charges are not the listing price, even if they are the only amount with a currency.
  const charge =
    "(?:التامين|تامين|التأمين|تأمين|العموله|العمولة|عموله|عمولة|deposit|commission|brokerage|security deposit)";
  const currency = "(?:د\\s*\\.?\\s*ك|دينار|kwd|kd)";
  const scale = "(?:الف|الاف|k)";
  const amount = `${N}\\s*(${scale})?`;
  const priceValue = (m: RegExpMatchArray, offset = 1) =>
    numberValue(m[offset]) * (m[offset + 1] ? 1000 : 1);
  const cadence =
    "(?:شهري|بالشهر|سنوي|بالسنه|يومي|باليوم|monthly|yearly|daily|per month|per year)";
  const priceText = text
    .replace(
      new RegExp(`${charge}\\s*[:：]?\\s*${amount}\\s*(?:${currency})?`, "gu"),
      " ",
    )
    .replace(
      new RegExp(`${amount}\\s*(?:${currency})?\\s*${charge}`, "gu"),
      " ",
    );
  const prices = unique(
    [
      ...priceText.matchAll(
        new RegExp(
          `${amount}\\s*(?:${currency}\\s*)?${cadence}(?![\\p{L}])`,
          "gu",
        ),
      ),
      ...priceText.matchAll(
        new RegExp(`${amount}\\s*${currency}(?![\\p{L}])`, "gu"),
      ),
      ...priceText.matchAll(
        new RegExp(
          `(?:السعر|الايجار|الميزانيه|الميزانية|price|rent|budget)\\s*[:：]?\\s*${amount}`,
          "gu",
        ),
      ),
      ...priceText.matchAll(new RegExp(`${N}\\s*(${scale})(?![\\p{L}])`, "gu")),
    ].map((m) => priceValue(m)),
  ).filter((n) => n > 0 && Number.isFinite(n));
  const alternatives = [
    ...priceText.matchAll(
      new RegExp(
        `${amount}\\s*(?:${currency})?\\s*(?:او|or)\\s*${amount}\\s*(?:${currency}|${cadence})(?![\\p{L}])`,
        "gu",
      ),
    ),
  ];
  const range =
    priceText.match(
      new RegExp(
        `(?:من|between|budget|الميزانيه|الميزانية)\\s*[:：]?\\s*${amount}\\s*(?:${currency})?\\s*(?:الي|الى|to|and|[-–])\\s*${amount}`,
        "u",
      ),
    ) ??
    priceText.match(
      new RegExp(
        `${amount}\\s*(?:${currency})?\\s*[-–]\\s*${amount}\\s*(?:${currency}|${cadence})(?![\\p{L}])`,
        "u",
      ),
    );
  // "من 400 الى 550 الف" states the thousands once for both ends. A first number
  // with its own scale or currency, or above the second, is not part of it.
  const sharedScale =
    range &&
    !range[2] &&
    range[4] &&
    numberValue(range[1]) <= numberValue(range[3]) &&
    !new RegExp(`${N}\\s*${currency}\\s*(?:الي|الى|to|and|[-–])`, "u").test(
      range[0],
    );
  const rangeMinimum = range
    ? priceValue(range) * (sharedScale ? 1000 : 1)
    : 0;
  if (foreign) warnings.push("currency");
  else if (alternatives.length || periods.length > 1) warnings.push("price");
  else if (
    wanted &&
    range &&
    rangeMinimum > 0 &&
    priceValue(range, 3) >= rangeMinimum &&
    // A hundredfold gap means one end was misread; ask instead of guessing.
    priceValue(range, 3) < rangeMinimum * 100 &&
    prices.every((p) => [priceValue(range), priceValue(range, 3)].includes(p))
  ) {
    facts.minimum = rangeMinimum;
    facts.price = priceValue(range, 3);
  } else if (range) {
    warnings.push("price");
  } else if (prices.length === 1) facts.price = prices[0];
  else if (
    prices.length === 2 &&
    wanted &&
    /من[\s\S]{0,25}الي|between|\d\s*[-–]\s*\d/.test(text)
  ) {
    facts.minimum = Math.min(...prices);
    facts.price = Math.max(...prices);
  } else warnings.push("price");
  const features: [PropertyDetailField, string][] = [
    ["hasElevator", "مصعد|اصنصير|elevator|lift"],
    ["hasMaidRoom", "غرفه خادمه|غرفة خادمة|maid(?:s)? room"],
    ["hasCentralAC", "تكييف مركزي|central a/?c"],
    ["hasGarden", "حديقه|حديقة|garden"],
    ["hasPool", "مسبح|حمام سباحه|pool"],
    ["hasBalcony", "بلكونه|بلكونة|balcony"],
  ];
  for (const [field, words] of features) {
    const occurrences = [...text.matchAll(new RegExp(words, "gu"))];
    const vals = unique(
      occurrences.map((m) =>
        /(?:لا\s*يوجد|بدون|من\s*غير|ما\s*في(?:ه|ش)?|ماكو|مو\s*متوفر|no|without)\s*$/.test(
          text.slice(Math.max(0, m.index! - 18), m.index),
        )
          ? "false"
          : "true",
      ),
    );
    if (vals.length === 1) facts.details[field] = vals[0];
    else if (vals.length > 1) warnings.push("numbers");
  }
  if (/https?:\/\//.test(text)) warnings.push("link");
  facts.warnings = unique(warnings);
  return facts;
}

export function possibleSavedImportDuplicates(
  facts: ImportFacts,
  properties: readonly import("@workspace/property-domain").Property[],
  requirements: readonly import("@workspace/property-domain").SeekerRequirement[],
) {
  if (
    !facts.choice ||
    !facts.transaction ||
    facts.price === undefined ||
    !facts.areaIds.length
  )
    return [];
  const propertyType = ["studio", "duplex"].includes(facts.choice)
    ? "apartment"
    : ["commercial_floor", "residential_floor"].includes(facts.choice)
      ? "floor"
      : facts.choice;
  if (facts.intent === "wanted")
    return requirements
      .filter(
        (r) =>
          r.propertyType === propertyType &&
          r.purpose === (facts.transaction === "sale" ? "buy" : "rent") &&
          r.budget.maximum === facts.price &&
          r.preferredAreaIds.some((a) => facts.areaIds.includes(a)),
      )
      .map((r) => ({
        id: r.id,
        path: `/requirement/view/${encodeURIComponent(r.id)}`,
      }));
  return properties
    .filter(
      (p) =>
        p.core.propertyType === propertyType &&
        facts.areaIds.includes(p.core.locationArea.id) &&
        p.activeOffer.transaction === facts.transaction &&
        (p.activeOffer.transaction === "rent"
          ? p.activeOffer.rentalPrice?.amount
          : p.activeOffer.salePrice?.amount) === facts.price &&
        (p.activeOffer.transaction !== "rent" ||
          !facts.period ||
          p.activeOffer.rentalPeriodId === facts.period),
    )
    .map((p) => ({
      id: p.core.id,
      path: `/property/${encodeURIComponent(p.core.id)}`,
    }));
}

/** Blank-line or explicit separator split only, always reviewed before committing. */
export function suggestMessageParts(text: string): string[] {
  const parts = text
    .split(/\n\s*(?:[-ـ_=]{3,}\s*\n|\n)/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 1 &&
    parts.every((s) =>
      /للايجار|للبيع|مطلوب|for rent|for sale|wanted|looking for/i.test(
        normalizeImportText(s),
      ),
    )
    ? parts
    : [text];
}
export function sameImportText(a: string, b: string): boolean {
  const normalize = (s: string) =>
    normalizeImportText(s).replace(/\s+/g, " ").trim();
  return !!a.trim() && normalize(a) === normalize(b);
}
