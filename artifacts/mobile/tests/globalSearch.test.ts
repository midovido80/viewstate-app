import { sourceMatch, sourceDoesNotMatch } from "./sourceAssertions";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createLiteralText,
  createPrivacyMetadata,
  type Property,
  type SeekerRequirement,
} from "@workspace/property-domain";
import {
  searchGlobalData,
  searchGlobalDataWithMatchReasons,
  createGlobalSearch,
  searchTerms,
} from "../services/globalSearch.ts";
import { createPerson, personMatchesSearch } from "../services/people.ts";
import {
  matchesFlexibleSearch,
  normalizeFlexibleSearchText,
  scoreFlexibleSearchFields,
} from "../services/flexibleSearch.ts";
import {
  getPersonActivityMoreLabel,
  getPersonDirectIntentActivityLines,
} from "../services/cardSummaryPresentation.ts";
import type { PersonPropertyLink, PropertySource } from "../services/people.ts";

const firstPerson = createPerson({
  id: "person-1",
  name: "Ahmed Al Salem",
  displayPhone: "+٩٦٥ ٥٥٥٠ ١٢٣٤",
  classifications: ["seeker"],
});
const secondPerson = createPerson({
  id: "person-2",
  name: "ليلى",
  displayPhone: "+96550001111",
  classifications: ["owner"],
});

function property(
  id: string,
  propertyType: Property["core"]["propertyType"],
  areaId: string,
): Property {
  return {
    core: {
      id,
      propertyType,
      locationArea: { id: areaId },
      description: createLiteralText(
        "Bright balcony",
        createPrivacyMetadata("normal", "normal"),
      ),
      privateNotes: createLiteralText(
        "never-find-this-private-note",
        createPrivacyMetadata("private_notes", "never"),
      ),
      exactLocation: createLiteralText(
        "never-find-this-exact-location",
        createPrivacyMetadata("exact_location", "explicit_per_share"),
      ),
    },
    activeOffer: {
      id: `${id}-offer`,
      propertyCoreId: id,
      transaction: "rent",
      rentalPrice: { amount: 650, currencyCode: "KWD" },
      rentalPeriodId: "monthly",
    },
  };
}

const rentRequirement: SeekerRequirement = {
  id: "requirement-1",
  seekerId: firstPerson.id,
  purpose: "rent",
  propertyType: "apartment",
  preferredAreaIds: ["salmiya"],
  budget: { minimum: 500, maximum: 800, currencyCode: "KWD" },
  notes: "near school",
};

const data = {
  people: [firstPerson, secondPerson, firstPerson],
  properties: [
    property("property-2", "villa", "jabriya"),
    property("property-1", "apartment", "salmiya"),
    property("property-1", "apartment", "salmiya"),
  ],
  requirements: [rentRequirement, rentRequirement],
};

test("normalizes whitespace, case, Arabic-Indic, and Persian digits into substring terms", () => {
  assert.deepEqual(searchTerms("  AHMED   ٥۵٥٠  "), ["ahmed", "5550"]);
});

test("one shared matcher handles punctuation, Arabic marks, aliases, partial tokens and record-level AND", () => {
  assert.equal(normalizeFlexibleSearchText(" إِيجَــارٌ "), "ايجار");
  assert.equal(normalizeFlexibleSearchText("السالميّة"), "السالميه");
  assert.equal(normalizeFlexibleSearchText("  Store—Shop  "), "store shop");

  const fields = [
    { field: "name", value: "Synthetic Broker Company" },
    { field: "area", value: "Salmiya, Kuwait" },
    { field: "type", value: "Studio apartment" },
  ];
  assert.equal(matchesFlexibleSearch(fields, "broker-syn sal"), true);
  assert.equal(matchesFlexibleSearch(fields, "broker Hawalli"), false);
  assert.equal(
    matchesFlexibleSearch(
      [{ field: "type", value: "studio apartment" }],
      "tud",
    ),
    true,
  );
  assert.equal(
    matchesFlexibleSearch([{ field: "type", value: "shop" }], "store"),
    true,
  );
  assert.equal(
    matchesFlexibleSearch([{ field: "area", value: "معروض للإيجار" }], "إيجار"),
    true,
  );
  assert.equal(
    matchesFlexibleSearch(
      [{ field: "name", value: "studio apartment" }],
      "stduio",
    ),
    false,
  );
  assert.equal(
    scoreFlexibleSearchFields(fields, ["broker", "missing"]),
    undefined,
  );
});

test("matches every term against fields on the same record and preserves deduplicated input order", () => {
  const phone = searchGlobalData(data, "Ahmed ٥٥٥٠");
  assert.deepEqual(
    phone.people.map((person) => person.id),
    ["person-1"],
  );

  const properties = searchGlobalData(data, "عقار غير موجود");
  assert.deepEqual(properties.properties, []);

  const allVillas = searchGlobalData(data, "villa");
  assert.deepEqual(
    allVillas.properties.map((item) => item.core.id),
    ["property-2"],
  );

  const apartments = searchGlobalData(data, "شقة السالمية");
  assert.deepEqual(
    apartments.properties.map((item) => item.core.id),
    ["property-1"],
  );
});

test("searches independent Requirements through seeker, purpose, type, area, and notes", () => {
  const english = searchGlobalData(data, "Ahmed rent school");
  assert.deepEqual(
    english.requirements.map((item) => item.requirement.id),
    ["requirement-1"],
  );

  const arabic = searchGlobalData(data, "إيجار شقة السالمية");
  assert.deepEqual(
    arabic.requirements.map((item) => item.requirement.id),
    ["requirement-1"],
  );

  const allKuwait: SeekerRequirement = {
    ...rentRequirement,
    id: "requirement-all-kuwait",
    preferredAreaIds: [],
    preferredAreaMode: "all_kuwait",
  };
  assert.deepEqual(
    searchGlobalData(
      { people: [], properties: [], requirements: [allKuwait] },
      "كل مناطق الكويت",
    ).requirements.map((item) => item.requirement.id),
    ["requirement-all-kuwait"],
  );
});

test("does not index private notes or exact location fields", () => {
  const describedProperty = property(
    "property-private-description",
    "apartment",
    "salmiya",
  );
  const privateDescription = {
    ...describedProperty,
    core: {
      ...describedProperty.core,
      description: createLiteralText(
        "never-find-private-description",
        createPrivacyMetadata("private_notes", "never"),
      ),
    },
  } as Property;
  const privateDescriptionData = {
    people: [],
    properties: [privateDescription],
    requirements: [],
  };
  assert.deepEqual(
    searchGlobalData(data, "never-find-this-private-note").properties,
    [],
  );
  assert.deepEqual(
    searchGlobalData(data, "never-find-this-exact-location").properties,
    [],
  );
  assert.deepEqual(
    searchGlobalData(privateDescriptionData, "never-find-private-description")
      .properties,
    [],
  );
  assert.deepEqual(
    searchGlobalData(data, "Bright balcony").properties.map(
      (item) => item.core.id,
    ),
    ["property-2", "property-1"],
  );
});

test("searches supported specifications and structured Requirement amenities", () => {
  const amenityProperty = {
    ...property("property-amenity", "apartment", "salmiya"),
    typeDetails: { propertyType: "apartment" as const, hasSolarHeater: true },
  };
  const amenityRequirement: SeekerRequirement = {
    ...rentRequirement,
    id: "requirement-amenity",
    preferredAmenities: ["security_guard"],
  };
  const amenityData = {
    ...data,
    properties: [amenityProperty],
    requirements: [amenityRequirement],
  };
  assert.deepEqual(
    searchGlobalData(amenityData, "solar heater").properties,
    [],
  );
  assert.deepEqual(
    searchGlobalData(amenityData, "security guard").requirements.map(
      (item) => item.requirement.id,
    ),
    [amenityRequirement.id],
  );
});

test("returns distinct empty groups for an empty query", () => {
  assert.deepEqual(searchGlobalData(data, "   "), {
    people: [],
    properties: [],
    requirements: [],
  });
});

test("finds Offered and Wanted Studio records with approved English and Arabic spellings, not typos", () => {
  const offeredStudio = {
    ...property("studio-property", "apartment", "salmiya"),
    typeDetails: { apartmentSubtype: "studio" },
  } as Property;
  const wantedStudio: SeekerRequirement = {
    ...rentRequirement,
    id: "studio-requirement",
    catalogPreferences: [
      { field: "apartmentSubtype", kind: "choice", value: "studio" },
    ],
  };
  const studioData = {
    ...data,
    properties: [offeredStudio, offeredStudio],
    requirements: [wantedStudio, wantedStudio],
  };
  for (const query of [
    "studio",
    "استوديو",
    "ستوديو",
    "استديو",
    "ستديو",
    "ستيديو",
  ]) {
    const result = searchGlobalDataWithMatchReasons(studioData, query);
    assert.deepEqual(
      result.properties.map((item) => item.core.id),
      ["studio-property"],
      query,
    );
    assert.deepEqual(
      result.requirements.map((item) => item.requirement.id),
      ["studio-requirement"],
      query,
    );
  }
  assert.equal(
    searchGlobalDataWithMatchReasons(studioData, "ستديو").why.properties.get(
      "studio-property",
    )?.kind,
    "alias",
  );
  assert.deepEqual(searchGlobalData(studioData, "stduio").requirements, []);
  assert.deepEqual(
    searchGlobalData(studioData, "studdxx").properties,
    [],
    "two-edit weak overlap is excluded",
  );
});

test("Global Search shows Studio subtype and omits missing-description fallback while retaining match reasons", async () => {
  const screen = await readFile("app/search.tsx", "utf8");
  sourceMatch(
    screen,
    /function propertyTitle\([\s\S]*?isOfferedStudio\(property\)[\s\S]*?t\('enrich\.apartment_subtype\.studio'\)/,
  );
  sourceMatch(
    screen,
    /function propertySubtitle\([\s\S]*?getSearchablePublicPropertyDescription\(property\)\.trim\(\)[\s\S]*?matchReasonLabel\(reason, t\)/,
  );
  sourceMatch(
    screen,
    /projectRequirementIntent\(requirement, language\)\.label/,
  );
  sourceMatch(screen, /projectPropertyIntent\(property, language\)\.label/);
  sourceMatch(
    screen,
    /subtitle=\{propertySubtitle\(property, results\.why\.properties\.get\(property\.core\.id\)!, t\)\}/,
  );
  sourceDoesNotMatch(screen, /search\.property_description_unknown/);
});

test("shop/store Arabic aliases, arbitrary substring and one-character search work without weak overlap", () => {
  const shopProperty = property("shop-property", "shop", "salmiya");
  const aliasData = { ...data, properties: [shopProperty] };
  for (const query of [
    "shop",
    "shops",
    "store",
    "stores",
    "sto",
    "محل",
    "محلات",
    "متجر",
    "متاجر",
    "دكان",
  ]) {
    assert.deepEqual(
      searchGlobalData(aliasData, query).properties.map((item) => item.core.id),
      ["shop-property"],
      query,
    );
  }
  assert.equal(
    searchGlobalDataWithMatchReasons(aliasData, "store").why.properties.get(
      "shop-property",
    )?.kind,
    "alias",
  );
  assert.equal(
    searchGlobalDataWithMatchReasons(aliasData, "sto").why.properties.get(
      "shop-property",
    )?.kind,
    "alias",
  );

  const people = [
    createPerson({
      id: "substring",
      name: "Jessie",
      displayPhone: "50000000",
      classifications: ["owner"],
    }),
    createPerson({
      id: "prefix",
      name: "Sam",
      displayPhone: "50000001",
      classifications: ["owner"],
    }),
    createPerson({
      id: "exact",
      name: "s",
      displayPhone: "50000002",
      classifications: ["owner"],
    }),
  ];
  const ranked = searchGlobalDataWithMatchReasons(
    { people, properties: [], requirements: [] },
    "s",
  );
  assert.deepEqual(
    ranked.people.map((person) => person.id),
    ["exact", "prefix", "substring"],
  );
  assert.equal(ranked.why.people.get("exact")?.kind, "exact");
  assert.equal(ranked.why.people.get("prefix")?.kind, "prefix");
  assert.equal(ranked.why.people.get("substring")?.kind, "substring");
  assert.equal(
    searchGlobalData(
      { people: [], properties: [], requirements: [] },
      "stadium",
    ).people.length,
    0,
  );
});

test("Arabic normalization matches diacritics, alef/ya variants, Persian keyboard letters, and one-character queries", () => {
  const arabicPerson = createPerson({
    id: "arabic-normalized",
    name: "إِبراهيم",
    displayPhone: "55500000",
    classifications: ["owner"],
  });
  const arabicData = {
    people: [arabicPerson],
    properties: [],
    requirements: [],
  };
  assert.deepEqual(
    searchGlobalData(arabicData, "اب").people.map((person) => person.id),
    ["arabic-normalized"],
  );
  assert.deepEqual(
    searchGlobalData(arabicData, "إبراهيم").people.map((person) => person.id),
    ["arabic-normalized"],
  );
  assert.equal(
    searchGlobalDataWithMatchReasons(arabicData, "إبراهيم").why.people.get(
      arabicPerson.id,
    )?.kind,
    "exact",
  );
  assert.equal(
    searchGlobalDataWithMatchReasons(arabicData, "اب").why.people.get(
      arabicPerson.id,
    )?.kind,
    "prefix",
  );
  assert.equal(
    searchGlobalDataWithMatchReasons(arabicData, "را").why.people.get(
      arabicPerson.id,
    )?.kind,
    "substring",
  );
  assert.equal(
    searchGlobalDataWithMatchReasons(arabicData, "ه").why.people.get(
      arabicPerson.id,
    )?.kind,
    "substring",
  );

  const areaProperty = property("persian-area", "apartment", "kaifan");
  const areaData = { people: [], properties: [areaProperty], requirements: [] };
  assert.deepEqual(
    searchGlobalData(areaData, "كيفان").properties.map((item) => item.core.id),
    ["persian-area"],
  );
  assert.deepEqual(
    searchGlobalData(areaData, "کیف").properties.map((item) => item.core.id),
    ["persian-area"],
  );
  assert.deepEqual(searchTerms("کيف ۱۲٣"), ["كيف", "123"]);
  const salmiyaData = {
    people: [],
    properties: [property("ta-marbuta-area", "apartment", "salmiya")],
    requirements: [],
  };
  assert.deepEqual(
    searchGlobalData(salmiyaData, "السالميه").properties.map(
      (item) => item.core.id,
    ),
    ["ta-marbuta-area"],
  );
});

test("Studio English and Arabic spellings, plural and partial variants find offered and wanted studios", () => {
  const offeredStudio = {
    ...property("alias-studio-property", "apartment", "salmiya"),
    typeDetails: { apartmentSubtype: "studio" },
  } as Property;
  const wantedStudio: SeekerRequirement = {
    ...rentRequirement,
    id: "alias-studio-requirement",
    catalogPreferences: [
      { field: "apartmentSubtype", kind: "choice", value: "studio" },
    ],
  };
  const studioData = {
    people: [firstPerson],
    properties: [offeredStudio],
    requirements: [wantedStudio],
  };
  for (const query of [
    "studio",
    "studios",
    "stud",
    "استوديو",
    "ستوديو",
    "استديو",
    "ستديو",
    "ستيديو",
    "استوديوهات",
  ]) {
    const result = searchGlobalData(studioData, query);
    assert.deepEqual(
      result.properties.map((item) => item.core.id),
      ["alias-studio-property"],
      query,
    );
    assert.deepEqual(
      result.requirements.map((item) => item.requirement.id),
      ["alias-studio-requirement"],
      query,
    );
  }
});

test("ranks exact above prefix and substring, and a better conflicting duplicate ID replaces a weaker match", () => {
  const duplicateFirst = createPerson({
    id: "same-person-id",
    name: "Samantha",
    displayPhone: "50000000",
    classifications: ["owner"],
  });
  const duplicateBest = createPerson({
    id: "same-person-id",
    name: "Sam",
    displayPhone: "50000001",
    classifications: ["seeker"],
  });
  const people = [
    createPerson({
      id: "substring-first",
      name: "Assam",
      displayPhone: "50000002",
      classifications: ["owner"],
    }),
    createPerson({
      id: "prefix-second",
      name: "Samuel",
      displayPhone: "50000003",
      classifications: ["owner"],
    }),
    duplicateFirst,
    duplicateBest,
    createPerson({
      id: "exact-last",
      name: "sam",
      displayPhone: "50000004",
      classifications: ["owner"],
    }),
  ];
  const result = searchGlobalDataWithMatchReasons(
    { people, properties: [], requirements: [] },
    "sam",
  );
  assert.deepEqual(
    result.people.map((person) => person.id),
    ["same-person-id", "exact-last", "prefix-second", "substring-first"],
  );
  assert.equal(
    result.people[0],
    duplicateBest,
    "dedup keeps the duplicate record with the strongest match",
  );
  assert.deepEqual(result.why.people.get("same-person-id"), {
    kind: "exact",
    field: "name",
  });
  assert.deepEqual(result.why.people.get("prefix-second"), {
    kind: "prefix",
    field: "name",
  });
  assert.deepEqual(result.why.people.get("substring-first"), {
    kind: "substring",
    field: "name",
  });
});

test("match reasons identify the matched fields for people, properties and requirements", () => {
  const propertyItem = property("property-id-42", "apartment", "salmiya");
  const requirement: SeekerRequirement = {
    ...rentRequirement,
    id: "requirement-field-check",
  };
  const matchData = {
    people: [firstPerson],
    properties: [propertyItem],
    requirements: [requirement],
  };
  const phone = searchGlobalDataWithMatchReasons(matchData, "5501");
  assert.deepEqual(phone.why.people.get(firstPerson.id), {
    kind: "substring",
    field: "phone",
  });
  const identifier = searchGlobalDataWithMatchReasons(
    matchData,
    "property-id-42",
  );
  assert.deepEqual(identifier.why.properties.get(propertyItem.core.id), {
    kind: "exact",
    field: "identifier",
  });
  const requirementMatch = searchGlobalDataWithMatchReasons(
    matchData,
    "school",
  );
  assert.deepEqual(requirementMatch.why.requirements.get(requirement.id), {
    kind: "exact",
    field: "notes",
  });
  const arabic = searchGlobalDataWithMatchReasons(matchData, "إيجار");
  assert.deepEqual(arabic.why.requirements.get(requirement.id), {
    kind: "exact",
    field: "requirement",
  });
});

test("search indexes canonical intent, apartment subtype, and linked Person name/classification safely", () => {
  const offeredRent = property("intent-rent", "apartment", "salmiya");
  const offeredSale = {
    ...offeredRent,
    core: { ...offeredRent.core, id: "intent-sale" },
    activeOffer: {
      id: "sale-offer",
      propertyCoreId: "intent-sale",
      transaction: "sale",
      salePrice: { amount: 100, currencyCode: "KWD" },
    },
  } as Property;
  const standard = {
    ...offeredRent,
    core: { ...offeredRent.core, id: "standard-apartment" },
    typeDetails: { apartmentSubtype: "standard_apartment" },
  } as Property;
  const buy = { ...rentRequirement, id: "intent-buy", purpose: "buy" as const };
  const linkedBroker = createPerson({
    id: "linked-broker",
    name: "Synthetic Broker",
    displayPhone: "55000000",
    classifications: ["broker"],
  });
  const searchData = {
    people: [linkedBroker],
    properties: [offeredRent, offeredSale, standard],
    requirements: [buy, rentRequirement],
    linkedPeopleByProperty: new Map([["intent-sale", [linkedBroker]]]),
  };
  assert.deepEqual(
    searchGlobalData(searchData, "offered for sale").properties.map(
      (item) => item.core.id,
    ),
    ["intent-sale"],
  );
  assert.deepEqual(
    searchGlobalData(searchData, "معروض للبيع").properties.map(
      (item) => item.core.id,
    ),
    ["intent-sale"],
  );
  assert.deepEqual(
    searchGlobalData(searchData, "Purchase Request").requirements.map(
      (item) => item.requirement.id,
    ),
    ["intent-buy"],
  );
  assert.deepEqual(
    searchGlobalData(searchData, "طلب شراء").requirements.map(
      (item) => item.requirement.id,
    ),
    ["intent-buy"],
  );
  assert.deepEqual(
    searchGlobalData(searchData, "standard apartment").properties.map(
      (item) => item.core.id,
    ),
    ["standard-apartment"],
  );
  assert.deepEqual(
    searchGlobalData(searchData, "Synthetic Broker").properties.map(
      (item) => item.core.id,
    ),
    ["intent-sale"],
  );
  assert.deepEqual(
    searchGlobalData(searchData, "دلال").properties.map((item) => item.core.id),
    ["intent-sale"],
  );

  const invalidOffer = {
    ...offeredRent,
    core: { ...offeredRent.core, id: "invalid-direction" },
    activeOffer: { ...offeredRent.activeOffer, transaction: "buy" },
  } as unknown as Property;
  const invalidPurpose = {
    ...rentRequirement,
    id: "invalid-purpose",
    purpose: "sale",
  } as unknown as SeekerRequirement;
  const conflicting = {
    people: [],
    properties: [invalidOffer],
    requirements: [invalidPurpose],
  };
  assert.deepEqual(searchGlobalData(conflicting, "rent").properties, []);
  assert.deepEqual(searchGlobalData(conflicting, "sale").requirements, []);
  assert.equal(
    searchGlobalData(conflicting, "Record intent conflict").properties[0]?.core
      .id,
    "invalid-direction",
  );
  assert.equal(personMatchesSearch(linkedBroker, "real estate"), false);
  assert.equal(personMatchesSearch(linkedBroker, "broker"), true);
  assert.equal(
    personMatchesSearch(linkedBroker, "٥٥٠٠"),
    true,
    "the established phone-search contract remains supported",
  );
});

test("global and mixed Properties search hide private descriptions and only Global Search indexes numeric Property area", async () => {
  const privateOffer = {
    ...property("private-offer", "apartment", "salmiya"),
    core: {
      ...property("private-offer-core", "apartment", "salmiya").core,
      description: createLiteralText(
        "owner private phrase",
        createPrivacyMetadata("private_notes", "never"),
      ),
    },
    areaSquareMeters: 4242,
  } as Property;
  const safeData = { people: [], properties: [privateOffer], requirements: [] };
  assert.deepEqual(
    searchGlobalData(safeData, "owner private phrase").properties,
    [],
  );
  assert.deepEqual(searchGlobalData(safeData, "4242").properties, [
    privateOffer,
  ]);

  const { deriveOfferedWantedRows, filterOfferedWantedRows } =
    await import("../services/offeredWantedPresentation.ts");
  const rows = deriveOfferedWantedRows([privateOffer], []);
  assert.deepEqual(
    filterOfferedWantedRows(rows, "all", "owner private phrase"),
    [],
  );
  assert.deepEqual(filterOfferedWantedRows(rows, "all", "4242"), []);
});

test("search screen distinguishes an empty local database from a query with no hits and navigates to exact detail routes", async () => {
  const screen = await readFile("app/search.tsx", "utf8");
  sourceMatch(
    screen,
    /!hasRecords \?[\s\S]*?testID="search-empty"[\s\S]*?!hasQuery \?[\s\S]*?!hasResults \?[\s\S]*?testID="search-no-results"/,
  );
  sourceMatch(
    screen,
    /router\.push\(`\/person\/\$\{encodeURIComponent\(person\.id\)\}` as never\)/,
  );
  sourceMatch(
    screen,
    /router\.push\(`\/property\/\$\{encodeURIComponent\(property\.core\.id\)\}` as never\)/,
  );
  sourceMatch(
    screen,
    /pathname: '\/requirement\/view\/\[requirementId\]'[\s\S]*?params: \{ requirementId: requirement\.id \}/,
  );
  sourceMatch(
    screen,
    /matchReasonLabel\(results\.why\.people\.get\(person\.id\)!, t\)/,
  );
  sourceMatch(
    screen,
    /propertySubtitle\(property, results\.why\.properties\.get\(property\.core\.id\)!, t\)/,
  );
  sourceMatch(
    screen,
    /matchReasonLabel\(results\.why\.requirements\.get\(requirement\.id\)!, t\)/,
  );
  sourceMatch(screen, /store\.getPersonPropertyLinks\(\)/);
  sourceMatch(
    screen,
    /readPropertySourceSnapshot\(store, properties\.map\(property => property\.core\.id\)\)/,
  );
  sourceMatch(screen, /linkedPeopleUnavailable[\s\S]*?search\.load_failed/);
  sourceMatch(screen, /testID="search-partial-results"/);
  const translations = await readFile("contexts/I18nContext.tsx", "utf8");
  for (const key of [
    "exact",
    "prefix",
    "substring",
    "alias",
    "name",
    "phone",
    "type",
    "area",
    "description",
    "requirement",
    "notes",
  ]) {
    const bilingualKeys =
      translations.match(new RegExp(`'search\\.match\\.${key}':`, "g")) ?? [];
    assert.equal(
      bilingualKeys.length,
      2,
      `English and Arabic match labels exist for ${key}`,
    );
  }
  const peopleTab = await readFile("app/(tabs)/people.tsx", "utf8");
  assert.doesNotMatch(
    peopleTab,
    /store\.searchPeople|<TextInput/,
    "search is available through the global toolbar",
  );
  assert.doesNotMatch(peopleTab, /searchGlobalData/);
});

test("Person activity read model deduplicates linked/source offers, preserves exact request links and derives no private notes", () => {
  const personId = firstPerson.id;
  const offered = property("offer / exact", "villa", "jabriya");
  const requirements = [
    { ...rentRequirement, id: "request / one", seekerId: personId },
    {
      ...rentRequirement,
      id: "request-two",
      seekerId: personId,
      purpose: "buy" as const,
    },
    { ...rentRequirement, id: "request-three", seekerId: personId },
  ];
  const links: PersonPropertyLink[] = [
    { personId, propertyCoreId: offered.core.id },
    { personId, propertyCoreId: offered.core.id },
  ];
  const sources: PropertySource[] = [
    { personId, propertyCoreId: offered.core.id, role: "owner" },
  ];
  const lines = getPersonDirectIntentActivityLines(
    personId,
    [offered],
    requirements,
    links,
    sources,
    {
      language: "en",
      translate: (key: string) =>
        key === "propertyType.villa"
          ? "Villa"
          : key === "propertyType.apartment"
            ? "Apartment"
            : key,
      formatPrice: (amount: number) => `${amount} KWD`,
      formatRentalPrice: (amount: number) => `${amount} KWD/month`,
    },
  );

  assert.deepEqual(
    lines.slice(0, 2).map((line) => line.kind),
    ["request", "offer"],
  );
  assert.equal(
    lines.filter((line) => line.kind === "offer").length,
    1,
    "a linked and sourced property is one activity",
  );
  assert.equal(lines[0]?.href, "/requirement/view/request%20%2F%20one");
  assert.equal(lines[1]?.href, "/property/offer%20%2F%20exact");
  assert.match(lines[0]?.label ?? "", /Rental Request · Apartment/);
  assert.match(lines[1]?.label ?? "", /Offered for Rent · Villa/);
  assert.doesNotMatch(
    lines.map((line) => line.label).join(" "),
    /Requests? · Rent|Offers? · Rent/,
  );
  assert.equal(getPersonActivityMoreLabel(lines.length - 2, "en"), "+2 more");
  assert.equal(getPersonActivityMoreLabel(lines.length - 2, "ar"), "+2 أخرى");
  assert.doesNotMatch(
    lines.map((line) => line.label).join(" "),
    /never-find-this-private-note/,
  );
});

test("People cards render only two activity lines, navigate exact children without parent presses, refresh on focus, and omit private notes", async () => {
  const screen = await readFile("app/(tabs)/people.tsx", "utf8");
  sourceMatch(
    screen,
    /getPersonDirectIntentActivityLines\(person\.id, properties, requirements, links, sources, formatters\)/,
  );
  sourceMatch(
    screen,
    /\(visibleActivityByPerson\.get\(item\.id\) \?\? \[\]\)\.slice\(0,\s*2\)/,
  );
  sourceMatch(screen, /visibleActivityByPerson\.get\(item\.id\)!\.length - 2/);
  sourceMatch(
    screen,
    /onPress=\{event => \{\s*event\.stopPropagation\(\);\s*router\.push\(line\.href as never\);/,
  );
  sourceMatch(
    screen,
    /onPress=\{\(\) => router\.push\(`\/person\/\$\{encodeURIComponent\(item\.id\)\}` as never\)\}/,
  );
  sourceMatch(screen, /useFocusEffect\(useCallback\(/);
  sourceMatch(
    screen,
    /store\.getProperties\(\), store\.getRequirements\(\),\s*store\.getPersonPropertyLinks\(\)/,
  );
  sourceMatch(screen, /setActivityByPerson\(activity\)/);
  sourceMatch(screen, /\[store, t, language, retry\]\)/);
  sourceDoesNotMatch(screen, /privateNotes|item\.notes|person\.notes/);
});
test("global search combines a saved area with property and requirement specifications", () => {
  const offered = {
    ...property("rooms-offer", "apartment", "salmiya"),
    typeDetails: {
      propertyType: "apartment",
      bedroomCount: 3,
      bathroomCount: 2,
    },
  } as Property;
  const requirement = {
    ...rentRequirement,
    bedroomsMinimum: 3,
    bathroomsMinimum: 2,
  };
  const inventory = {
    people: data.people,
    properties: [offered],
    requirements: [requirement],
  };
  assert.deepEqual(
    searchGlobalData(inventory, "السالمية ٣ غرف").properties.map(
      (item) => item.core.id,
    ),
    ["rooms-offer"],
  );
  assert.deepEqual(
    searchGlobalData(inventory, "Salmiya 2 baths").requirements.map(
      (item) => item.requirement.id,
    ),
    [requirement.id],
  );
});

test("prepared search reuses one loaded snapshot across query changes without changing ranking or privacy", () => {
  const sourcePerson = createPerson({
    id: "linked",
    name: "Synthetic Broker",
    displayPhone: "59999999",
    classifications: ["broker"],
  });
  const inventory = {
    ...data,
    linkedPeopleByProperty: new Map([["property-1", [sourcePerson]]]),
  };
  const search = createGlobalSearch(inventory);
  for (const query of [
    "Ahmed ٥٥٥٠",
    "شقة السالميّة",
    "APARTMENT",
    "rent",
    "دلال",
    "Synthetic Broker",
    "never-find-this-private-note",
    "عقار غير موجود",
    "",
    "شقة السالميّة",
  ]) {
    assert.deepEqual(
      search(query),
      searchGlobalDataWithMatchReasons(inventory, query),
      query,
    );
  }
  assert.deepEqual(
    search("شقة السالميّة").properties.map((item) => item.core.id),
    ["property-1"],
  );
  assert.deepEqual(
    search("Synthetic Broker").properties.map((item) => item.core.id),
    ["property-1"],
  );
  assert.equal(
    search("APARTMENT").why.properties.get("property-1")?.kind,
    "exact",
  );
  assert.deepEqual(search("never-find-this-private-note").properties, []);
  const renamed = { ...firstPerson, name: "Updated identity" };
  const changed = createGlobalSearch({
    ...inventory,
    people: [renamed, secondPerson],
  });
  assert.deepEqual(changed("Ahmed").people, []);
  assert.deepEqual(
    changed("Updated identity").people.map((person) => person.id),
    [firstPerson.id],
  );
  assert.deepEqual(
    search("Ahmed").people.map((person) => person.id),
    [firstPerson.id],
  );
});
