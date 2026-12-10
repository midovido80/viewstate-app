import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPropertySharePreview,
  createLiteralText,
  createPrivacyMetadata,
  createPropertyShareSelection,
  type Property,
} from "@workspace/property-domain";
import {
  buildStudioProperty,
  createStudioFormValues,
  readStudioProperty,
} from "@/services/studioFormModel";
import {
  studioServiceSelected,
  toggleStudioService,
  withStudioTransaction,
} from "@/services/studioServiceSelection";
import { prepareStudioPropertyEditCandidate } from "@/services/studioSave";
import {
  propertyMessageStyle,
  propertyMessageSelectableDetails,
} from "@/services/propertyShareMessage";

const studio = () =>
  buildStudioProperty(
    {
      ...createStudioFormValues("offered", "rent"),
      locationAreaId: "dasma",
      price: "180",
      areaSquareMeters: "40",
      occupancy: "bachelor",
      amenitySelections: {
        hasElevator: "yes",
        hasSharedPool: "yes",
        hasSecurityGuard: "yes",
        hasSharedGym: "yes",
      },
    },
    "studio-approved",
    "offer-approved",
  );
function message(
  property: Property,
  selection = createPropertyShareSelection(property),
  excluded: Parameters<typeof propertyMessageStyle>[5] = [],
  language: "ar" | "en" = "ar",
) {
  return buildPropertySharePreview({
    property,
    selection,
    availableAttachments: [],
    rentalCadence: "شهري",
    attribution: "",
    normalValueLabels: { dasma: language === "ar" ? "الدسمة" : "Dasma" },
    messageStyle: propertyMessageStyle(
      property,
      selection,
      language,
      "شقة",
      "الدسمة",
      excluded,
    ),
  }).text;
}

test("Studio transaction remains the entry transaction after an incompatible draft is restored and saved", () => {
  const draft = {
    ...readStudioProperty(studio()),
    transaction: "sale" as const,
  };
  const property = buildStudioProperty(
    withStudioTransaction(draft, "rent"),
    "restored",
    "offer-restored",
  );
  assert.equal(property.activeOffer.transaction, "rent");
  assert.equal(
    property.activeOffer.transaction === "rent" &&
      property.activeOffer.rentalPeriodId,
    "monthly",
  );
});

test("Studio kitchen toggles persist without counts and explicitly replace a legacy count", () => {
  const original = studio();
  const legacy: Property = {
    ...original,
    typeDetails: {
      ...(original.typeDetails?.propertyType === "apartment"
        ? original.typeDetails
        : {}),
      propertyType: "apartment",
      kitchens: [{ layout: "regular" }],
    },
  };
  const untouched = readStudioProperty(legacy);
  assert.equal(studioServiceSelected(untouched, "kitchen"), true);
  const preserved = prepareStudioPropertyEditCandidate(
    legacy,
    buildStudioProperty(untouched, original.core.id, original.activeOffer.id),
  );
  assert.deepEqual(
    preserved.typeDetails?.propertyType === "apartment" &&
      preserved.typeDetails.kitchens,
    [{ layout: "regular" }],
  );
  const without = toggleStudioService(untouched, "kitchen");
  const saved = prepareStudioPropertyEditCandidate(
    legacy,
    buildStudioProperty(without, original.core.id, original.activeOffer.id),
  );
  assert.equal(
    saved.typeDetails?.propertyType === "apartment" &&
      saved.typeDetails.hasKitchen,
    false,
  );
  assert.equal(
    saved.typeDetails?.propertyType === "apartment" &&
      saved.typeDetails.kitchens,
    undefined,
  );
  const withKitchen = toggleStudioService(readStudioProperty(saved), "kitchen");
  assert.equal(
    readStudioProperty(
      buildStudioProperty(withKitchen, "with-kitchen", "with-offer"),
    ).kitchen,
    "yes",
  );
  assert.doesNotMatch(message(legacy, undefined, ["kitchens"]), /مطبخ/);
});

test("Studio services toggle off independently and AC clears both existing types", () => {
  let values = readStudioProperty(studio());
  values = toggleStudioService(values, "guard");
  assert.equal(studioServiceSelected(values, "guard"), false);
  assert.equal(studioServiceSelected(values, "gym"), true);
  values = {
    ...values,
    amenitySelections: {
      ...values.amenitySelections,
      hasCentralAC: "yes",
      hasSplitAC: "yes",
    },
  };
  const saved = buildStudioProperty(
    toggleStudioService(values, "ac"),
    "services",
    "offer-services",
  );
  assert.equal(
    saved.typeDetails?.propertyType === "apartment" &&
      saved.typeDetails.hasCentralAC,
    false,
  );
  assert.equal(
    saved.typeDetails?.propertyType === "apartment" &&
      saved.typeDetails.hasSplitAC,
    false,
  );
});

test("Studio sharing follows the approved exact order and only shows present services", () => {
  assert.equal(
    message(studio()),
    [
      "🔑 للإيجار · استوديو",
      "📍 الدسمة",
      "💰 180 دينار",
      "👥 عزاب",
      "🛏️ غرفة 1",
      "🚿 حمام 1",
      "📐 40 م²",
      "🍽️ بدون مطبخ",
      "🛗 مصعد - 🏊 مسبح مشترك - 🛡️ أمن - 🏋️ جيم",
    ].join("\n"),
  );
  const english = message(studio(), undefined, [], "en");
  assert.match(english, /For rent · Studio/);
  assert.match(english, /No kitchen/);
});

test("Compact Studio sharing honors deselection, exclusions and disclosure boundaries", () => {
  const original = studio();
  const property = {
    ...original,
    core: {
      ...original.core,
      ownerSource: createLiteralText(
        "PRIVATE OWNER",
        createPrivacyMetadata("owner_source", "explicit_per_share"),
      ),
      privateNotes: createLiteralText(
        "PRIVATE NOTE",
        createPrivacyMetadata("private_notes", "never"),
      ),
    },
  };
  const selection = createPropertyShareSelection(property);
  assert.doesNotMatch(message(property), /PRIVATE/);
  const restricted = message(
    property,
    { ...selection, normalFields: ["property_type", "type_details"] },
    ["hasSecurityGuard", "hasKitchen"],
  );
  assert.doesNotMatch(restricted, /للإيجار|180|الدسمة|مطبخ|أمن/);
  assert.match(restricted, /استوديو/);
  const disclosed = message(property, {
    ...selection,
    discloseOwnerSource: true,
  });
  assert.match(disclosed, /PRIVATE OWNER/);
  assert.doesNotMatch(disclosed, /PRIVATE NOTE/);
  assert.equal(message(property, { ...selection, normalFields: [] }), "");
});

test("Legacy unknown kitchen and bathroom facts are not invented by compact sharing", () => {
  const original = studio();
  const property: Property = {
    ...original,
    typeDetails: { propertyType: "apartment", apartmentSubtype: "studio" },
  };
  const text = message(property);
  assert.doesNotMatch(text, /مطبخ|حمام|غرفة/);
});

test("Studio selection controls include only rendered facts and one kitchen choice", () => {
  const property = studio();
  const details = propertyMessageSelectableDetails(property);
  assert.equal(
    details.some((item) => item.field === "apartmentSubtype"),
    false,
  );
  assert.equal(
    details.some((item) => item.field === "hasKitchen"),
    true,
  );
  const legacy: Property = {
    ...property,
    typeDetails: {
      ...(property.typeDetails?.propertyType === "apartment"
        ? property.typeDetails
        : {}),
      propertyType: "apartment",
      kitchens: [],
    },
  };
  assert.equal(
    propertyMessageSelectableDetails(legacy).some(
      (item) => item.field === "hasKitchen",
    ),
    false,
  );
  assert.equal(
    propertyMessageSelectableDetails(legacy).some(
      (item) => item.field === "kitchens",
    ),
    true,
  );
});

test("Sale Studio retains its sale transaction in the compact message", () => {
  const property = buildStudioProperty(
    {
      ...createStudioFormValues("offered", "sale"),
      locationAreaId: "dasma",
      price: "25000",
    },
    "sale-studio",
    "sale-offer",
  );
  assert.match(
    message(property),
    /^🔑 للبيع · استوديو\n📍 الدسمة\n💰 25000 دينار/,
  );
  assert.doesNotMatch(message(property), /للإيجار/);
});
