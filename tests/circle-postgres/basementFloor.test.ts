import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture } from "./fixture.ts";
import { circlePropertyFacts } from "../../artifacts/mobile/services/circleMatchingApi.ts";
import type { Property } from "../../lib/property-domain/src/index.ts";

test("PostgreSQL basement floors preserve circle publication and request validation", async () => {
  const db = await circleFixture();
  try {
    const id = "basement-apartment";
    const property: Property = {
      core: { id, propertyType: "apartment", locationArea: { id: "salmiya" } },
      activeOffer: {
        id: "basement-offer",
        propertyCoreId: id,
        transaction: "rent",
        rentalPrice: { amount: 450, currencyCode: "KWD" },
        rentalPeriodId: "monthly",
      },
      typeDetails: {
        propertyType: "apartment",
        apartmentSubtype: "standard_apartment",
        floorNumber: -1,
        bedroomCount: 2,
        bathroomCount: 2,
      },
    };
    const facts = circlePropertyFacts(property);
    const valid = async (candidate: unknown) =>
      (
        await db.query<{ ok: boolean }>(
          "select viewstate_circle.valid_facts($1::jsonb,$2) ok",
          [JSON.stringify(candidate), id],
        )
      ).rows[0].ok;
    assert.equal(await valid(facts), true);
    assert.equal(
      await valid({
        ...facts,
        typeDetails: { ...facts.typeDetails, floorNumber: -2 },
      }),
      false,
    );
    assert.equal(
      await valid({
        ...facts,
        typeDetails: { ...facts.typeDetails, bedroomCount: -1 },
      }),
      false,
    );
    const request = {
      purpose: "rent",
      propertyType: "apartment",
      preferredAreaIds: ["salmiya"],
      preferredAreaMode: "specific_areas",
      rentalPeriodId: "monthly",
      budget: { maximum: 500, currencyCode: "KWD" },
      notes: "",
      catalogPreferences: [
        {
          field: "floorNumber",
          kind: "number",
          comparison: "exact",
          value: -1,
        },
      ],
    };
    const requestValid = async (candidate: unknown) =>
      (
        await db.query<{ ok: boolean }>(
          "select viewstate_circle.valid_request_facts($1::jsonb) ok",
          [JSON.stringify(candidate)],
        )
      ).rows[0].ok;
    assert.equal(await requestValid(request), true);
    assert.equal(
      await requestValid({
        ...request,
        catalogPreferences: [{ ...request.catalogPreferences[0], value: -2 }],
      }),
      false,
    );
    assert.equal(
      await requestValid({ ...request, bedroomsMinimum: -1 }),
      false,
    );
  } finally {
    await db.close();
  }
});
