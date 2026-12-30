import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "./platformModuleStubs";
import { WebStore } from "../services/persistence";
import { readBusiness } from "../services/workspaceSnapshot";
import { deleteRequirementRecord } from "../services/requirementDeletion";
import type { SeekerRequirement } from "@workspace/property-domain";

test("deleting a request returns to the Requests inventory tab", async () => {
  const detail = await readFile(
    "app/requirement/view/[requirementId].tsx",
    "utf8",
  );
  const start = detail.search(
    /const result\s*=\s*await deleteRequirementRecord/,
  );
  assert.notEqual(start, -1);
  const success = detail.slice(start, detail.indexOf("catch", start));
  assert.match(
    success,
    /router\.replace\(\{\s*pathname:\s*['"]\/properties['"],\s*params:\s*\{\s*tab:\s*['"]requests['"]/,
  );
});

test("saved request deletion uses the exact reviewed record, preserves others and rejects a stale confirmation", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: async (k: string) => values.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: async (k: string) => {
      values.delete(k);
    },
  };
  const store = new WebStore(storage, {
    request: async <T>(_n: string, _o: unknown, work: () => Promise<T>) =>
      work(),
  });
  await store.init();
  const request: SeekerRequirement = {
    id: "44444444-4444-4444-8444-444444444444",
    purpose: "rent",
    propertyType: "apartment",
    preferredAreaMode: "specific_areas",
    preferredAreaIds: ["salmiya"],
    budget: { maximum: 350, currencyCode: "KWD" },
    notes: "طلب مستورد",
    rentalPeriodId: "monthly",
  };
  await store.saveRequirement(request);
  await store.saveRequirement({
    ...request,
    id: "55555555-5555-4555-8555-555555555555",
    notes: "طلب آخر",
  });
  const expected = (await store.getRequirement(request.id))!;
  await store.updateRequirement(expected, { ...expected, notes: "تعديل أحدث" });
  assert.equal(await deleteRequirementRecord(store, expected), "stale");
  const current = (await store.getRequirement(request.id))!;
  const before = await readBusiness(store);
  assert.equal(await deleteRequirementRecord(store, current), "deleted");
  const after = await readBusiness(store);
  assert.deepEqual(
    after.requirements,
    before.requirements.filter((r) => r.id !== request.id),
  );
  assert.deepEqual(after.people, before.people);
  assert.deepEqual(after.properties, before.properties);
  assert.equal(await deleteRequirementRecord(store, current), "missing");
  const recovered = after.requirements[0];
  const quarantine = [{sourceIndex: 1, reason: 'invalid_requirement', raw: {id: 'legacy-unreadable'}}];
  values.set('@viewstate_seeker_requirements_v2', JSON.stringify({version: 2, requirements: [recovered], quarantine}));
  assert.equal(await deleteRequirementRecord(store, recovered), 'deleted');
  assert.equal(await store.getRequirement(recovered.id), null, 'L2 deletion must update the authoritative recovery collection');
  assert.deepEqual(JSON.parse(values.get('@viewstate_seeker_requirements_v2')!).quarantine, quarantine);
});
