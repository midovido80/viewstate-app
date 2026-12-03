import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPersonRequirement,
  formValuesFromRequirement,
} from "../services/personRequirementWorkflow";
import { getRequirementDetailsRows } from "../services/requirementDetailsPresentation";
import { migrateRequestDraft } from "../services/requestDraftMigration";
import { checkboxRequirementServices } from "../services/checkboxRequirementServices";

test("old draft false is unspecified while new explicit false survives restore", () => {
  const old = { step: 3, driverRoom: false, notes: "preserved" };
  const next = migrateRequestDraft(old);
  assert.equal(next.driverRoom, undefined);
  assert.equal(next.notes, "preserved");
  assert.equal(old.driverRoom, false);
  assert.equal(
    migrateRequestDraft({ ...old, requestDraftVersion: 2 }).driverRoom,
    false,
  );
  assert.equal(
    migrateRequestDraft({ ...old, driverRoom: true }).driverRoom,
    true,
  );
});

const base = {
  purpose: "rent" as const,
  propertyType: "chalet" as const,
  preferredAreaMode: "all_kuwait" as const,
  preferredAreaIds: [],
  currencyCode: "KWD",
  notes: "",
  minimumBudget: 80,
  maximumBudget: 120,
};

test('checkbox editor saves only requested services and keeps the original stored preferences immutable', () => {
  const original = {
    ...base,
    centralAC: false,
    driverRoom: true,
    swimmingPool: false,
    gym: true,
    preferredAmenities: ['elevator' as const],
    preferredAmenityExclusions: ['garden' as const],
    catalogPreferences: [
      { field: 'hasPool' as const, kind: 'feature' as const, value: false },
      { field: 'hasWaterfront' as const, kind: 'feature' as const, value: true },
    ],
  };
  const snapshot = structuredClone(original);
  const selected = checkboxRequirementServices(original, ['hasPool', 'hasWaterfront']);
  assert.equal(selected.centralAC, undefined);
  assert.equal(selected.swimmingPool, undefined);
  assert.equal(selected.preferredAmenityExclusions, undefined);
  assert.equal(selected.driverRoom, true);
  assert.equal(selected.gym, true);
  assert.deepEqual(selected.preferredAmenities, ['elevator']);
  assert.deepEqual(selected.catalogPreferences, [{ field: 'hasWaterfront', kind: 'feature', value: true }]);
  assert.deepEqual(original, snapshot);
  const result = buildPersonRequirement('11111111-1111-4111-8111-111111111111', undefined, selected);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.preferredAmenityExclusions, undefined);
    const reopened = formValuesFromRequirement(result.value);
    assert.equal(reopened.centralAC, undefined);
    assert.equal(reopened.driverRoom, true);
    assert.deepEqual(reopened.preferredAmenities, ['elevator']);
  }
});

test('checkbox service cleanup preserves commercial facility details, parking, counts and unrelated catalog preferences', () => {
  const values = {
    ...base,
    commercialServices: { cleaning: false, security: true, cameras: false, elevators: true, bathrooms: 'private' as const, kitchen: 'shared' as const, parkingTypes: ['public' as const] },
    catalogPreferences: [
      { field: 'hasPool' as const, kind: 'feature' as const, value: false },
      { field: 'hasWaterfront' as const, kind: 'feature' as const, value: false },
      { field: 'floorNumber' as const, kind: 'number' as const, comparison: 'exact' as const, value: 0 },
    ],
    minimumBudget: 0,
  };
  const selected = checkboxRequirementServices(values, ['hasPool']);
  assert.deepEqual(selected.commercialServices, { security: true, elevators: true, bathrooms: 'private', kitchen: 'shared', parkingTypes: ['public'] });
  assert.deepEqual(selected.catalogPreferences, values.catalogPreferences.slice(1));
  assert.equal(selected.minimumBudget, 0);
  assert.equal(values.commercialServices.cleaning, false);
});
test("review retains excluded services and their explicit state", () => {
  const result = buildPersonRequirement(
    "11111111-1111-4111-8111-111111111111",
    undefined,
    {
      ...base,
      preferredAmenityExclusions: ["elevator"],
      catalogPreferences: [{ field: "hasPool", kind: "feature", value: true }],
    },
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const rows = getRequirementDetailsRows(result.value, "ar", (key) => key);
  assert.ok(
    rows.some(
      (row) =>
        row.field === "preferredAmenityExclusions" &&
        row.value.includes("مصعد"),
    ),
  );
  assert.equal(rows.find((row) => row.field === "hasPool")?.value, "مطلوبة");
});
test("editing a legacy request does not silently manufacture a monthly price period", () => {
  const result = buildPersonRequirement(
    "11111111-1111-4111-8111-111111111111",
    undefined,
    base,
  );
  assert.equal(result.ok, true);
  if (!result.ok || result.value.purpose !== "rent") return;
  const { rentalPeriodId: ignored, ...legacy } = result.value;
  const values = formValuesFromRequirement(legacy);
  assert.equal(values.rentalPeriodId, undefined);
  const saved = buildPersonRequirement(legacy.id, undefined, values);
  assert.equal(saved.ok, true);
  if (saved.ok && saved.value.purpose === "rent")
    assert.equal(saved.value.rentalPeriodId, undefined);
});
