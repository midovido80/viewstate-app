import test from "node:test";
import "./platformModuleStubs.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Property } from "@workspace/property-domain";
import { analyzeImportMessage } from "../services/messageImport.ts";
import { incompleteMatches } from "../services/matchingGroups.ts";
import { createPerson } from "../services/people.ts";
import {
  personWithSamePhoneAndOtherName,
  similarSavedProperties,
  saveConfirmedPhoneIdentity,
} from "../services/recordDuplicates.ts";
import { WebStore } from "../services/persistence.ts";
import ts from "typescript";
import {
  capturePersonDraft,
  completeQuickPerson,
} from "../services/quickCapture.ts";
import { cancelImport } from "../services/importLifecycle.ts";

test("manual duplicate dialog honors save, open, cancel and a distinct property", async () => {
  let choice: "open" | "save" | null = null;
  let prompts = 0;
  const opened: string[] = [];
  const saved = property("saved");
  const compiled = ts.transpileModule(
    await readFile("hooks/useSimilarPropertyCheck.tsx", "utf8"),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    },
  ).outputText;
  const module = { exports: {} as any };
  const dependencies: Record<string, unknown> = {
    react: { useCallback: (fn: unknown) => fn },
    "expo-router": {
      useRouter: () => ({ push: (route: string) => opened.push(route) }),
    },
    "@/constants/kuwait-areas": { getAreaById: () => ({ ar: "حولي" }) },
    "@/constants/market": {
      formatRentalPrice: () => "333 د.ك شهري",
      formatPrice: () => "333",
    },
    "@/contexts/I18nContext": {
      useI18n: () => ({ language: "ar", t: (key: string) => key }),
    },
    "@/contexts/UserDataContext": {
      useUserData: () => ({ store: { getProperties: async () => [saved] } }),
    },
    "@/hooks/useRecordChoice": {
      useRecordChoice: () => ({
        dialog: "dialog",
        ask: async () => {
          prompts++;
          return choice;
        },
      }),
    },
    "@/services/recordDuplicates": { similarSavedProperties },
  };
  new Function("require", "module", "exports", compiled)(
    (id: string) => {
      assert.ok(id in dependencies, id);
      return dependencies[id];
    },
    module,
    module.exports,
  );
  const { confirmSave } = module.exports.useSimilarPropertyCheck();
  assert.equal(await confirmSave(property("new")), false);
  assert.deepEqual(opened, []);
  choice = "save";
  assert.equal(await confirmSave(property("new")), true);
  choice = "open";
  assert.equal(await confirmSave(property("new")), false);
  assert.deepEqual(opened, ["/property/saved"]);
  assert.equal(await confirmSave(property("distinct", { amount: 999 })), true);
  assert.equal(prompts, 3);
});

test("confirmed phone identity saves name and roles together, or leaves both unchanged", async () => {
  const values = new Map<string, string>();
  let fail = false;
  const store = new WebStore(
    {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        if (fail) throw Error("DISK_FULL");
        values.set(key, value);
      },
    },
    {
      request: async (
        _name: string,
        _options: unknown,
        run: () => Promise<any>,
      ) => run(),
    },
  );
  await store.init();
  const existing = createPerson({
    id: "existing",
    name: "أم خالد",
    displayPhone: "66554433",
    classifications: ["owner"],
    notes: "",
  });
  const candidate = createPerson({
    id: "candidate",
    name: "أم خالد الكندري",
    displayPhone: "66554433",
    classifications: ["seeker"],
    notes: "اتصل لاحقًا",
  });
  await store.savePerson(existing);
  fail = true;
  await assert.rejects(
    saveConfirmedPhoneIdentity(store, existing, candidate, true),
    /DISK_FULL/,
  );
  assert.deepEqual(await store.getPerson(existing.id), existing);
  fail = false;
  const saved = await saveConfirmedPhoneIdentity(
    store,
    existing,
    candidate,
    true,
  );
  assert.equal(saved.name, candidate.name);
  assert.deepEqual(saved.classifications, ["owner", "seeker"]);
  assert.equal(saved.notes, candidate.notes);
  assert.deepEqual(await store.getPeople(), [saved]);
  await assert.rejects(
    saveConfirmedPhoneIdentity(store, existing, candidate, false),
    /PERSON_UPDATE_CONFLICT/,
  );
  const kept = await saveConfirmedPhoneIdentity(
    store,
    saved,
    { ...candidate, name: "اسم آخر" },
    false,
  );
  assert.equal(kept.name, saved.name);
  assert.equal((await store.getPeople()).length, 1);
});

test("quick person name confirmation stays inside cancellation and receipt recovery", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
    getAllKeys: async () => [...values.keys()],
  };
  const store = new WebStore(storage, {
    request: async (
      _name: string,
      _options: unknown,
      run: () => Promise<any>,
    ) => run(),
  });
  await store.init();
  const existing = createPerson({
    id: "existing",
    name: "أم خالد",
    displayPhone: "66554433",
    classifications: ["owner"],
    notes: "",
  });
  await store.savePerson(existing);
  const input = {
    name: "أم خالد الكندري",
    phone: "66554433",
    phoneCountry: "KW" as const,
    classifications: ["seeker" as const],
    notes: "",
  };
  await capturePersonDraft(storage, "cancelled-name", input);
  await cancelImport({ storage, store, importId: "cancelled-name" });
  let calls = 0;
  const confirm = async (candidate: ReturnType<typeof createPerson>) => {
    calls++;
    return saveConfirmedPhoneIdentity(store, existing, candidate, true);
  };
  await assert.rejects(
    completeQuickPerson(storage, "cancelled-name", input, store, confirm),
  );
  assert.equal(calls, 0);
  assert.deepEqual(await store.getPerson(existing.id), existing);
  await capturePersonDraft(storage, "confirmed-name", input);
  const saved = await completeQuickPerson(
    storage,
    "confirmed-name",
    input,
    store,
    confirm,
  );
  assert.equal(saved.name, input.name);
  assert.deepEqual(saved.classifications, ["owner", "seeker"]);
  const retry = await completeQuickPerson(
    storage,
    "confirmed-name",
    input,
    store,
    confirm,
  );
  assert.deepEqual(retry, saved);
  assert.equal(calls, 1);
  assert.equal((await store.getPeople()).length, 1);
});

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
  const saved = property("saved", {
    block: "5",
    subtype: "standard_apartment",
  });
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
          needsConfirmation: [result("close"), result("other-area", 1)],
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
  const read = (path: string) => readFile(path, "utf8");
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
    assert.match(
      source.slice(asks),
      /savePropertyWithRecovery\(|saveStudioProperty\(/,
    );
    assert.match(source, /\{similarPropertyDialog\}/);
  }
});
