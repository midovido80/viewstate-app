import { sourceMatch } from "./sourceAssertions";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { SeekerRequirement } from "@workspace/property-domain";
import { getRequirementDetailsRows } from "../services/requirementDetailsPresentation.ts";
import { resolveSourcePath } from "./sourcePath.ts";

const readSource = (path: string) =>
  readFile(resolveSourcePath(path, import.meta.url), "utf8");

const requirement = (
  overrides: Partial<SeekerRequirement> = {},
): SeekerRequirement => ({
  id: "11111111-1111-4111-8111-111111111111",
  purpose: "rent",
  propertyType: "apartment",
  preferredAreaMode: "all_kuwait",
  preferredAreaIds: [],
  budget: { minimum: 330, maximum: 380, currencyCode: "KWD" },
  rentalPeriodId: "monthly",
  notes: "",
  ...overrides,
});

const translate = (key: string) => key;

test("Requirement presentation omits internal, empty, and unspecified preferences without changing explicit false", () => {
  const rows = getRequirementDetailsRows(
    requirement({
      preferredAmenities: [],
      preferredAmenityExclusions: ["garden"],
    }),
    "en",
    translate,
  );
  for (const hidden of [
    "preferredAmenities",
    "driverRoom",
    "centralAC",
    "swimmingPool",
    "gym",
    "seaView",
    "notes",
  ]) {
    assert.equal(
      rows.some((row) => row.field === hidden),
      false,
      `${hidden} is not an ordinary visible fact`,
    );
  }

  assert.equal(
    rows.find((row) => row.field === "preferredAmenityExclusions")?.value,
    "Garden",
  );
  const explicitFalse = getRequirementDetailsRows(
    requirement({ centralAC: false }),
    "en",
    translate,
  ).find((row) => row.field === "centralAC");
  assert.equal(
    explicitFalse?.value,
    "No",
    "an explicit false remains distinct from an unspecified value",
  );
});

test("Details and Person presentation hide technical identities and consolidate duplicate relationships", async () => {
  const [requirementView, personView] = await Promise.all([
    readSource("../app/requirement/view/[requirementId].tsx"),
    readSource("../app/person/[personId].tsx"),
  ]);

  assert.doesNotMatch(requirementView, /requirement-details-id/);
  assert.doesNotMatch(personView, /toEnglishDigits\(property\.core\.id\)/);
  sourceMatch(personView, /const sourcedOnly = sourced\.filter/);
  sourceMatch(personView, /const source = sourced\.find/);
  sourceMatch(personView, /sourcedOnly\.map/);
  sourceMatch(personView, /placeholder=\{t\('common\.search'\)\}/);
  sourceMatch(personView, /accessibilityState=\{\{ checked:/);
  sourceMatch(
    personView,
    /const selected = selectedProperty\?\.core\.id === property\.core\.id/,
  );
  sourceMatch(
    personView,
    /backgroundColor:\s*selected\s*\? theme\.color\.match\s*:\s*colors\.card/,
  );
});

test("Map and edit-route presentation avoid false errors and technical route headers", async () => {
  const [propertyView, layout] = await Promise.all([
    readSource("../app/property/[propertyCoreId].tsx"),
    readSource("../app/_layout.tsx"),
  ]);

  sourceMatch(
    propertyView,
    /\{\(detailMapsHref \|\| property\.locationEnrichment\?\.coordinates\) \? \(/,
  );
  sourceMatch(propertyView, /\{mapsActionError \? \(/);
  assert.doesNotMatch(
    propertyView,
    /Platform\.OS === 'web' && !detailMapsHref/,
  );
  sourceMatch(
    layout,
    /name="property\/\[propertyCoreId\]\/edit" options=\{\{ headerShown: false \}\}/,
  );
});
