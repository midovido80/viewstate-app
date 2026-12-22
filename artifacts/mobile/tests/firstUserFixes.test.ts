import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Property } from "@workspace/property-domain";
import { analyzeImportMessage } from "../services/messageImport.ts";
import { incompleteMatches } from "../services/matchingGroups.ts";
import { createPerson } from "../services/people.ts";
import {
  personWithSamePhoneAndOtherName,
  similarSavedProperties,
} from "../services/recordDuplicates.ts";

const budget = (text: string) => {
  const { minimum, price, warnings } = analyzeImportMessage(text);
  return { minimum, price, warned: warnings.includes("price") };
};

for (const [text, minimum, price] of [
  ["مطلوب شراء فيلا في مشرف من 400 الى 550 الف", 400000, 550000],
  ["مطلوب شراء فيلا في مشرف من 400 الى 550 الف دينار", 400000, 550000],
  ["مطلوب شراء فيلا في مشرف الميزانية 400 - 550 الف", 400000, 550000],
  ["مطلوب شراء فيلا في مشرف من ٤٠٠ الى ٥٥٠ الف", 400000, 550000],
  ["مطلوب شراء فيلا في مشرف من 400 الف الى 550 الف", 400000, 550000],
  ["مطلوب استئجار شقة في السالمية من 900 الى 1 الف دينار شهري", 900, 1000],
  ["مطلوب استئجار شقة في السالمية من 400 الى 500 دينار شهري", 400, 500],
] as const)
  test(`budget range keeps its scale: ${text}`, () => {
    assert.deepEqual(budget(text), { minimum, price, warned: false });
  });

test("a budget with an implausible gap is reviewed, not guessed", () => {
  assert.deepEqual(budget("مطلوب شراء فيلا في مشرف من 400 دينار الى 550 الف"), {
    minimum: undefined,
    price: undefined,
    warned: true,
  });
});

const property = (
  id: string,
  changes: {
    area?: string;
    block?: string;
    amount?: number;
    period?: "monthly" | "yearly";
    subtype?: "studio" | "standard_apartment";
  } = {},
): Property => ({
  core: {
    id,
    propertyType: "apartment",
    locationArea: { id: changes.area ?? "hawally" },
    ...(changes.block ? { block: changes.block } : {}),
  },
  activeOffer: {
    id: `offer-${id}`,
    propertyCoreId: id,
    transaction: "rent",
    rentalPrice: { amount: changes.amount ?? 333, currencyCode: "KWD" },
    rentalPeriodId: changes.period ?? "monthly",
  },
  ...(changes.subtype
    ? {
        typeDetails: {
          propertyType: "apartment",
          apartmentSubtype: changes.subtype,
        },
      }
    : {}),
});

test("a second copy of a saved listing is found without treating real differences as copies", () => {
  const saved = property("saved", { block: "5", subtype: "standard_apartment" });
  const found = (candidate: Property) =>
    similarSavedProperties(candidate, [saved]).length === 1;
  assert.ok(found(property("new", { block: "5" })));
  assert.ok(found(property("new")), "an unrecorded block still asks");
  assert.ok(!found(property("new", { block: "6" })));
  assert.ok(!found(property("new", { amount: 334 })));
  assert.ok(!found(property("new", { area: "salmiya" })));
  assert.ok(!found(property("new", { period: "yearly" })));
  assert.ok(!found(property("new", { subtype: "studio" })));
  assert.ok(!found(saved), "retrying the same record never asks");
});

test("a saved phone asks only when the entered name is different", () => {
  const person = (id: string, name: string, phone = "66554433") =>
    createPerson({
      id,
      name,
      displayPhone: phone,
      normalizedPhone: `+965${phone}`,
      notes: "",
      classifications: ["owner"],
    });
  const saved = person("saved", "أم خالد");
  const find = (candidate: ReturnType<typeof person>) =>
    personWithSamePhoneAndOtherName(candidate, [saved]);
  assert.equal(find(person("new", "أم خالد الكندري")), saved);
  assert.equal(find(person("new", "  أم   خالد ")), undefined);
  assert.equal(find(person("new", "بو علي", "66554434")), undefined);
  assert.equal(find(person("saved", "اسم جديد")), undefined);
});

test("close properties stay visible only for requests without a full match", () => {
  const result = (propertyId: string, differenceCount = 0) => ({
    propertyId,
    differenceCount,
  });
  const groups = [
    {
      person: { id: "person" },
      requirementGroups: [
        {
          requirement: { id: "waiting" },
          matches: [],
          needsConfirmation: [
            result("close"),
            result("other-area", 1),
          ],
        },
        {
          requirement: { id: "matched" },
          matches: [result("full")],
          needsConfirmation: [result("other")],
        },
        { requirement: { id: "empty" }, matches: [], needsConfirmation: [] },
      ],
    },
  ] as unknown as Parameters<typeof incompleteMatches>[0];
  assert.deepEqual(
    incompleteMatches(groups).map((item) => [
      item.person.id,
      item.requirement.id,
      item.result.propertyId,
    ]),
    [["person", "waiting", "close"]],
  );
});

test("leaving capture closes the whole form and manual saves ask before duplicating", async () => {
  const read = (path: string) =>
    readFile(path, "utf8");
  const header = await read("components/CaptureHeader.tsx");
  assert.doesNotMatch(header, /router\.dismissAll\(\)/);
  assert.match(header, /parent\.goBack\(\)/);
  for (const path of [
    "app/capture/summary.tsx",
    "app/capture/index.tsx",
    "app/capture/studio.tsx",
  ]) {
    const source = await read(path);
    const asks = source.indexOf("await confirmSave(");
    assert.ok(asks > 0, path);
    assert.match(source.slice(asks), /savePropertyWithRecovery\(|saveStudioProperty\(/);
    assert.match(source, /\{similarPropertyDialog\}/);
  }
});
