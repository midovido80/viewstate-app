import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMatch, type Property, type SeekerRequirement } from "@workspace/property-domain";
import {
  DEMAND_KINDS, EMPTY_DEMAND_FORM, buildDemandFacts, createDemandCustomerApi, DemandError, firstInvalidStep,
  kindsFor, normalizeDemandPhone, offerFromProperty, questionsFor, readAmount, stepErrors, suggestThousands,
  summaryRows, withPlace, type DemandForm,
} from "./index.ts";

const base: DemandForm = {
  ...EMPTY_DEMAND_FORM, purpose: "rent", kind: "apartment", areaIds: ["salmiya"],
  budgetFrom: "300", budgetTo: "٤٥٠", name: "سارة", phone: "50001234",
};

test("every place, with every question answered, builds a request ViewState accepts", () => {
  for (const purpose of ["rent", "buy"] as const)
    for (const kind of kindsFor(purpose)) {
      const ask = questionsFor(kind, purpose);
      const facts = buildDemandFacts({
        ...base, purpose, kind, budgetFrom: "", budgetTo: purpose === "buy" ? "350000" : "450",
        extras: ask.extras, bedrooms: 3, bathrooms: 2, occupancy: "women", furnishing: "furnished",
        activity: "restaurant", minimumArea: "120", period: "daily",
      });
      assert.equal(facts.purpose, purpose, kind);
    }
  assert.ok(!kindsFor("rent").includes("complex"));
  assert.equal(DEMAND_KINDS.length, 11);
});

test("a customer's request matches a fitting property and rejects another area's price", () => {
  const facts = buildDemandFacts({ ...base, bedrooms: 2, occupancy: "women" });
  const requirement = { ...facts, id: "11111111-1111-4111-8111-111111111111" } as SeekerRequirement;
  const property = (amount: number): Property => ({
    core: { id: "p", propertyType: "apartment", locationArea: { id: "salmiya" } },
    activeOffer: { id: "o", propertyCoreId: "p", transaction: "rent", rentalPrice: { amount, currencyCode: "KWD" }, rentalPeriodId: "monthly" },
    typeDetails: { propertyType: "apartment", apartmentSubtype: "standard_apartment", bedroomCount: 2, bathroomCount: 2, occupancy: "women" },
  } as unknown as Property);
  assert.equal(evaluateMatch(requirement, { property: property(420) }).category, "direct");
  assert.equal(evaluateMatch(requirement, { property: property(900) }).category, "excluded");
});

test("prices accept Arabic digits and ask about sale prices typed in thousands", () => {
  assert.equal(readAmount("٢٥٠,٠٠٠"), 250000);
  assert.equal(readAmount(""), undefined);
  assert.equal(readAmount("حوالي 300"), null);
  assert.equal(suggestThousands("250", "buy"), 250000);
  assert.equal(suggestThousands("250", "rent"), undefined);
  const sale = { ...base, purpose: "buy" as const, budgetFrom: "", budgetTo: "250" };
  assert.ok(stepErrors(sale, "details").budgetTo);
  assert.ok(stepErrors({ ...base, budgetFrom: "500", budgetTo: "400" }, "details").budgetTo);
});

test("phone numbers become one international form", () => {
  for (const value of ["50001234", "٥٠٠٠١٢٣٤", "+965 5000 1234", "0096550001234", "96550001234"])
    assert.equal(normalizeDemandPhone(value), "+96550001234");
  assert.equal(normalizeDemandPhone("+201001234567"), "+201001234567");
  for (const value of ["", "123", "5000123", "+9655000", "abc50001234"])
    assert.equal(normalizeDemandPhone(value), null);
});

test("changing the place removes hidden answers, and rent prices never become sale prices", () => {
  const next = withPlace({ ...base, bedrooms: 3, occupancy: "family", extras: ["balcony", "centralAC"] }, "buy", "shop");
  assert.equal(next.bedrooms, undefined);
  assert.equal(next.occupancy, undefined);
  assert.deepEqual(next.extras, ["centralAC"]);
  assert.equal(next.budgetTo, "");
  assert.equal(withPlace({ ...base, purpose: "buy", kind: "complex" }, "rent", "complex").kind, undefined);
  assert.equal(firstInvalidStep(next), "details");
});

test("the offer carries no owner, note, address or identifiers", () => {
  const offer = offerFromProperty({
    core: { id: "private-id", propertyType: "apartment", locationArea: { id: "salmiya" } },
    activeOffer: { id: "o", propertyCoreId: "private-id", transaction: "rent", rentalPrice: { amount: 420, currencyCode: "KWD" }, rentalPeriodId: "monthly" },
    privateNotes: "owner 99999999", mapsLink: "https://maps.example/x",
    typeDetails: { propertyType: "apartment", apartmentSubtype: "standard_apartment", bedroomCount: 2, floorNumber: 0 },
  } as unknown as Property);
  assert.deepEqual(offer, { propertyType: "apartment", transaction: "rent", areaId: "salmiya", priceAmount: 420, rentalPeriodId: "monthly", bedrooms: 2, floorNumber: 0 });
});

test("the summary shows exactly what will be sent", () => {
  const rows = summaryRows({ ...base, bedrooms: 2 }, () => "السالمية");
  assert.deepEqual(rows.map((row) => row.value), ["شقة للإيجار", "السالمية", "من 300 إلى 450 د.ك شهريًا", "2 أو أكثر"]);
});

test("the public client sends no account token and names connection and limit failures", async () => {
  const key = { id: "11111111-1111-4111-8111-111111111111", secret: "a".repeat(64) };
  let headers: Record<string, string> = {};
  const api = (status: number, body: unknown) => createDemandCustomerApi({ url: "https://x.test/", publishableKey: "pk" }, (async (_url: string, init: RequestInit) => {
    headers = init.headers as Record<string, string>;
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch);
  const row = { id: key.id, state: "new", created_at: "", updated_at: "", replies: [] };
  assert.equal((await api(200, row).status(key)).state, "new");
  assert.equal(headers.Authorization, undefined);
  const code = (expected: string) => (error: unknown) => error instanceof DemandError && error.code === expected;
  await assert.rejects(api(400, { message: "DEMAND_LIMIT" }).status(key), code("limit"));
  await assert.rejects(api(503, null).status(key), code("offline"));
  await assert.rejects(createDemandCustomerApi({ url: "https://x.test", publishableKey: "pk" }, (async () => { throw new TypeError("network"); }) as typeof fetch).status(key), code("offline"));
});
