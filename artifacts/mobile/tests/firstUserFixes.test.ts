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
  readQuickPersonSaveCandidate,
} from "../services/quickCapture.ts";
import { cancelImport } from "../services/importLifecycle.ts";
import { createImportInbox } from "../services/importInbox.ts";
import { IMPORT_INBOX_KEY } from "../services/importCancellationState.ts";

async function personRetryFixture() {
  const values = new Map<string, string>();
  let failReceipt = false;
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      if (
        failReceipt &&
        key === IMPORT_INBOX_KEY &&
        value.includes('"savedPersonId"')
      ) {
        failReceipt = false;
        throw Error("RECEIPT_WRITE_FAILED");
      }
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
  const store = new WebStore(storage, {
    request: async <T>(
      _name: string,
      _options: unknown,
      run: () => Promise<T>,
    ) => run(),
  });
  await store.init();
  const person = (id: string, phone: string) =>
    createPerson({
      id,
      name: `Existing ${id}`,
      displayPhone: phone,
      normalizedPhone: `+965${phone}`,
      classifications: ["owner"],
      notes: "",
    });
  const a = person("A", "50000001");
  const b = person("B", "50000002");
  await store.savePerson(a);
  await store.savePerson(b);
  const input = {
    name: "New name A",
    phone: "50000001",
    phoneCountry: "KW" as const,
    classifications: ["seeker" as const],
    notes: "Notes for A",
  };
  await capturePersonDraft(storage, "person-retry", input);
  return {
    storage,
    store,
    a,
    b,
    input,
    failNextReceipt: () => {
      failReceipt = true;
    },
  };
}

test("a pending quick-person save cannot apply its snapshot to a different phone", async () => {
  const { storage, store, a, b, input } = await personRetryFixture();
  await assert.rejects(
    completeQuickPerson(storage, "person-retry", input, store, async () => {
      throw Error("PERSON_WRITE_FAILED");
    }),
    /PERSON_WRITE_FAILED/,
  );
  const edited = { ...input, name: "New name B", phone: "50000002" };
  await assert.rejects(
    completeQuickPerson(storage, "person-retry", edited, store, (snapshot) =>
      saveConfirmedPhoneIdentity(store, b, snapshot, true),
    ),
    /PERSON_CONFIRMATION_CHANGED/,
  );
  assert.deepEqual(await store.getPerson(b.id), b);
  assert.deepEqual(await store.getPerson(a.id), a);
  const entry = (await createImportInbox(storage).read())[0];
  assert.equal(entry.savedPersonId, undefined);
  assert.equal(entry.personSave?.normalizedPhone, a.normalizedPhone);
});

for (const change of ["phone", "name", "invalid edits"] as const) {
  test(`quick-person retry confirms the original snapshot after ${change} change`, async () => {
    const { storage, store, a, b, input } = await personRetryFixture();
    const original = await readQuickPersonSaveCandidate(
      storage,
      "person-retry",
      input,
    );
    assert.equal(
      (await createImportInbox(storage).read())[0].personSave,
      undefined,
      "reviewing or cancelling a confirmation must not start a save",
    );
    await assert.rejects(
      completeQuickPerson(storage, "person-retry", input, store, async () => {
        throw Error("PERSON_WRITE_FAILED");
      }),
      /PERSON_WRITE_FAILED/,
    );
    const edited = {
      ...input,
      name: change === "invalid edits" ? "" : "Different name",
      phone:
        change === "phone"
          ? "50000002"
          : change === "invalid edits"
            ? ""
            : input.phone,
    };
    const candidate = await readQuickPersonSaveCandidate(
      storage,
      "person-retry",
      edited,
    );
    assert.deepEqual(candidate, original);
    const samePhone = personWithSamePhoneAndOtherName(
      candidate,
      await store.getPeople(),
    );
    assert.equal(samePhone?.id, a.id);
    assert.equal(
      candidate.name,
      input.name,
      "the confirmation must describe the frozen name",
    );
    const saved = await completeQuickPerson(
      storage,
      "person-retry",
      edited,
      store,
      (snapshot) =>
        saveConfirmedPhoneIdentity(
          store,
          samePhone!,
          snapshot,
          true,
          candidate,
        ),
    );
    assert.equal(saved.id, a.id);
    assert.equal(saved.name, input.name);
    assert.equal(saved.notes, input.notes);
    assert.deepEqual(saved.classifications, ["owner", "seeker"]);
    assert.deepEqual(await store.getPerson(b.id), b);
    const entry = (await createImportInbox(storage).read())[0];
    assert.equal(entry.savedPersonId, a.id);
    assert.equal(entry.status, "transferred");
    assert.equal((await store.getPeople()).length, 2);
  });
}

test("a same-phone snapshot changed after confirmation cannot be written", async () => {
  const { storage, store, a, input } = await personRetryFixture();
  const confirmed = await readQuickPersonSaveCandidate(
    storage,
    "person-retry",
    input,
  );
  const changed = {
    ...confirmed,
    name: "Unconfirmed name",
    notes: "Unconfirmed notes",
  };
  await assert.rejects(
    saveConfirmedPhoneIdentity(store, a, changed, true, confirmed),
    /PERSON_CONFIRMATION_CHANGED/,
  );
  assert.deepEqual(await store.getPerson(a.id), a);
});

test("receipt-write recovery retains the original person after edited phone and name", async () => {
  const { storage, store, a, b, input, failNextReceipt } =
    await personRetryFixture();
  const confirmed = await readQuickPersonSaveCandidate(
    storage,
    "person-retry",
    input,
  );
  let writes = 0;
  const update = store.updatePerson.bind(store);
  store.updatePerson = async (expected, replacement) => {
    writes++;
    return update(expected, replacement);
  };
  failNextReceipt();
  await assert.rejects(
    completeQuickPerson(storage, "person-retry", input, store, (snapshot) =>
      saveConfirmedPhoneIdentity(store, a, snapshot, true, confirmed),
    ),
    /RECEIPT_WRITE_FAILED/,
  );
  assert.equal((await store.getPerson(a.id))?.name, input.name);
  const edited = { ...input, name: "New name B", phone: "50000002" };
  const candidate = await readQuickPersonSaveCandidate(
    storage,
    "person-retry",
    edited,
  );
  assert.deepEqual(candidate, confirmed);
  assert.equal(
    personWithSamePhoneAndOtherName(candidate, await store.getPeople()),
    undefined,
  );
  const saved = await completeQuickPerson(
    storage,
    "person-retry",
    edited,
    store,
  );
  assert.equal(saved.id, a.id);
  assert.deepEqual(await store.getPerson(b.id), b);
  assert.equal(
    (await createImportInbox(storage).read())[0].savedPersonId,
    a.id,
  );
  assert.equal(
    writes,
    1,
    "receipt recovery must not rename or merge another person",
  );
});

test("cancelled quick-person drafts cannot prepare a save confirmation", async () => {
  const { storage, store, input } = await personRetryFixture();
  await cancelImport({ storage, store, importId: "person-retry" });
  await assert.rejects(
    readQuickPersonSaveCandidate(storage, "person-retry", input),
    /IMPORT_CANCELLED/,
  );
});

test("person form retry shows the frozen identity and returns to it after phone edits", async () => {
  const { storage, store, a, b, input } = await personRetryFixture();
  let fail = true;
  const update = store.updatePerson.bind(store);
  store.updatePerson = async (expected, replacement) => {
    if (fail) {
      fail = false;
      throw Error("PERSON_WRITE_FAILED");
    }
    return update(expected, replacement);
  };
  const prompts: { message: string }[] = [];
  const navigations: { pathname: string }[] = [];
  let state: any[] = [];
  let cursor = 0;
  const element = (type: unknown, props: any) => ({ type, props });
  const dependencies: Record<string, unknown> = {
    react: {
      useState: (initial: unknown) => {
        const index = cursor++;
        return [
          state[index] ?? initial,
          (value: unknown) => {
            state[index] =
              typeof value === "function" ? value(state[index]) : value;
          },
        ];
      },
      useRef: (current: unknown) => ({ current }),
      useCallback: (fn: unknown) => fn,
      useEffect: () => {},
    },
    "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "Fragment" },
    "react-native": {
      StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
      View: "View",
      Modal: "Modal",
      TouchableOpacity: "TouchableOpacity",
      Keyboard: { dismiss: () => {} },
      Platform: { OS: "web" },
      Switch: "Switch",
    },
    "expo-router": {
      useRouter: () => ({
        replace: (route: { pathname: string }) => navigations.push(route),
      }),
      useLocalSearchParams: () => ({ quickImportId: "person-retry" }),
      useFocusEffect: () => {},
    },
    "@/services/people": await import("../services/people.ts"),
    "@/services/phoneEntry": await import("../services/phoneEntry.ts"),
    "@/services/quickCapture": await import("../services/quickCapture.ts"),
    "@/services/recordDuplicates":
      await import("../services/recordDuplicates.ts"),
    "@/hooks/useDraftBack": {
      useLocalFormDraft: () => async () => true,
      useDraftBack: () => ({ back: () => {}, exit: (fn: () => void) => fn() }),
    },
    "@/contexts/UserDataContext": { useUserData: () => ({ store, storage }) },
    "@/contexts/I18nContext": {
      useI18n: () => ({
        language: "ar",
        isRTL: true,
        t: (key: string) => key,
        fonts: {},
      }),
    },
    "@/hooks/useScreenInsets": {
      useScreenInsets: () => ({ top: 0, bottom: 0 }),
    },
    "@/hooks/useColors": { useColors: () => ({ primary: "#123" }) },
    "@/hooks/useRecordChoice": {
      useRecordChoice: () => ({
        ask: async (prompt: { message: string }) => {
          prompts.push(prompt);
          return "rename";
        },
        dialog: null,
      }),
    },
    "@/hooks/useImportAutosave": { useImportAutosave: () => {} },
    "@/services/identity": { generateDomainId: () => "manual-id" },
  };
  const compiled = ts.transpileModule(
    await readFile("app/person/new.tsx", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  const module = { exports: {} as any };
  new Function("require", "module", "exports", compiled)(
    (id: string) =>
      dependencies[id] ?? new Proxy({}, { get: (_target, key) => String(key) }),
    module,
    module.exports,
  );
  const findSave = (node: any): any => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = findSave(child);
        if (found) return found;
      }
      return;
    }
    return node.props?.testID === "person-save"
      ? node
      : findSave(node.props?.children);
  };
  const render = (name: string, phone: string) => {
    cursor = 0;
    state = [
      name,
      phone,
      "KW",
      false,
      input.notes,
      false,
      ["seeker"],
      "manual",
      false,
      "",
      false,
      true,
      true,
    ];
    const button = findSave(module.exports.default());
    assert.ok(button, "the person form exposes its save action");
    return button;
  };
  await render(input.name, input.phone).props.onPress();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(navigations.length, 0);
  assert.deepEqual(await store.getPerson(a.id), a);
  await render("Edited name B", b.displayPhone).props.onPress();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(prompts.length, 2);
  assert.ok(prompts[1].message.includes(a.name));
  assert.ok(prompts[1].message.includes(input.name));
  assert.ok(!prompts[1].message.includes("Edited name B"));
  assert.ok(!prompts[1].message.includes(b.name));
  assert.deepEqual(await store.getPerson(b.id), b);
  assert.equal((await store.getPerson(a.id))?.name, input.name);
  assert.deepEqual(
    navigations.map((route) => route.pathname),
    ["/person/A"],
  );
});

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
    normalizedPhone: "+96566554433",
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
