import test from "node:test";
import assert from "node:assert/strict";

import "./platformModuleStubs.ts";
import type { Property } from "@workspace/property-domain";
import { buildPersonRequirement } from "../services/personRequirementWorkflow.ts";
import {
  createPerson,
  personCanBePropertySource,
  readPropertySourceSnapshot,
} from "../services/people.ts";
import { WEB_REQUIREMENTS_KEY } from "../services/requirementPersistence.ts";
import { WebStore } from "../services/persistence.ts";
import { savePersonRequirement } from "../services/requirementSaveOutcome.ts";

class MemoryStorage {
  readonly values = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }
}

const locks = {
  async request<T>(
    _name: string,
    _options: { mode: "exclusive" },
    callback: () => Promise<T>,
  ): Promise<T> {
    return callback();
  },
};

function property(id: string): Property {
  return {
    core: {
      id,
      propertyType: "apartment",
      locationArea: { id: "salmiya" },
    },
    activeOffer: {
      id: `${id}-offer`,
      propertyCoreId: id,
      transaction: "sale",
      salePrice: { amount: 350, currencyCode: "KWD" },
    },
  };
}

test("Property sources are optional role relationships, independent of Person classifications", async () => {
  const storage = new MemoryStorage();
  const store = new WebStore(storage, locks);
  await store.init();

  const contact = createPerson({
    id: "contact-owner",
    classifications: ["owner"],
    name: "Existing owner contact",
    displayPhone: "50000000",
  });
  await store.savePerson(contact);
  await store.saveProperty(property("property-with-source"));
  await store.saveProperty(property("property-without-source"));

  assert.equal(personCanBePropertySource(contact, "broker"), true);
  assert.equal(await store.getPropertySource("property-without-source"), null);

  const source = {
    propertyCoreId: "property-with-source",
    personId: contact.id,
    role: "broker" as const,
  };
  await store.setPropertySource(source);
  await store.setPropertySource(source);

  assert.deepEqual(
    await store.getPropertySource(source.propertyCoreId),
    source,
  );
  assert.deepEqual(await store.getPropertySourcesForPerson(contact.id), [
    source,
  ]);
  assert.deepEqual(await store.getPersonPropertyLinks(), []);
  assert.deepEqual(
    (await store.getPeople()).map((person) => person.id),
    [contact.id],
  );

  await assert.rejects(
    store.setPropertySource({
      propertyCoreId: source.propertyCoreId,
      personId: "missing-person",
      role: "owner",
    }),
    /PROPERTY_SOURCE_TARGET_MISSING/,
  );
  assert.deepEqual(
    await store.getPropertySource(source.propertyCoreId),
    source,
  );
});

test("an existing Person with seeker classification may retain other Person roles", async () => {
  const storage = new MemoryStorage();
  const store = new WebStore(storage, locks);
  await store.init();
  const owner = createPerson({
    id: "owner-requirement-person",
    classifications: ["owner", "seeker"],
    name: "Owner",
    displayPhone: "51111111",
  });
  await store.savePerson(owner);
  const secondOwner = createPerson({
    id: "different-existing-person",
    classifications: ["owner", "seeker"],
    name: "Second owner",
    displayPhone: "52222222",
  });
  await store.savePerson(secondOwner);

  const built = buildPersonRequirement(
    "11111111-1111-4111-8111-111111111111",
    owner.id,
    {
      purpose: "rent",
      propertyType: "apartment",
      preferredAreaIds: ["salmiya"],
      minimumBudget: 350,
      maximumBudget: 450,
      currencyCode: "KWD",
      notes: "",
    },
  );
  assert.equal(built.ok, true);
  if (!built.ok) return;

  let writes = 0;
  const outcome = await savePersonRequirement({
    candidate: built.value,
    baseline: null,
    store: {
      getPerson: (id) => store.getPerson(id),
      getRequirement: (id) => store.getRequirement(id),
      saveRequirement: async (requirement) => {
        writes += 1;
        await store.saveRequirement(requirement);
      },
      updateRequirement: (expected, replacement) =>
        store.updateRequirement(expected, replacement),
    },
    navigate: () => undefined,
  });
  assert.deepEqual(outcome, { status: "saved" });
  assert.deepEqual(await store.getRequirement(built.value.id), built.value);
  assert.equal(writes, 1);

  const conflict = await savePersonRequirement({
    candidate: { ...built.value, seekerId: secondOwner.id },
    baseline: null,
    store: {
      getPerson: (id) => store.getPerson(id),
      getRequirement: (id) => store.getRequirement(id),
      saveRequirement: (requirement) => store.saveRequirement(requirement),
      updateRequirement: (expected, replacement) =>
        store.updateRequirement(expected, replacement),
    },
    navigate: () => assert.fail("mismatched identity must not navigate"),
  });
  assert.deepEqual(conflict, {
    status: "storage_failure",
    retryAllowed: false,
    conflict: true,
    diagnostic: {
      stage: "readback",
      code: "readback_failed",
      location: ["requirement", "id"],
      errorType: "REQUIREMENT_ID_ALREADY_EXISTS",
    },
  });
  assert.deepEqual(
    JSON.parse(storage.values.get(WEB_REQUIREMENTS_KEY) ?? "[]").map(
      (requirement: { id: string }) => requirement.id,
    ),
    [built.value.id],
  );
});

test("bulk web source reads load once, preserve requested order and read fresh data next time", async () => {
  const values = new Map<string, string>();
  let reads = 0;
  const storage = {
    getItem: async (key: string) => {
      reads++;
      return values.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const rows = Array.from({ length: 100 }, (_, index) => ({
    propertyCoreId: `p-${index}`,
    personId: `person-${index}`,
    role: "owner" as const,
  }));
  values.set("@viewstate_property_sources_v1", JSON.stringify(rows));
  const store = new WebStore(storage, locks);
  const result = await readPropertySourceSnapshot(store, [
    "p-99",
    "missing",
    "p-0",
    "p-99",
  ]);
  assert.equal(reads, 1);
  assert.deepEqual(result, [
    { source: rows[99], failed: false },
    { source: null, failed: false },
    { source: rows[0], failed: false },
    { source: rows[99], failed: false },
  ]);
  values.set("@viewstate_property_sources_v1", JSON.stringify([rows[0]]));
  assert.deepEqual(await readPropertySourceSnapshot(store, ["p-99"]), [
    { source: null, failed: false },
  ]);
  assert.equal(reads, 2);
  assert.deepEqual(await readPropertySourceSnapshot(store, []), []);
  assert.equal(reads, 2);
});

test("bulk web reads never represent corrupt, duplicate or failed storage as an absent source", async () => {
  const source = { propertyCoreId: "p", personId: "owner", role: "owner" };
  for (const raw of [
    "bad-json",
    "{}",
    JSON.stringify([{ ...source, role: "invalid" }]),
    JSON.stringify([source, source]),
  ]) {
    const store = new WebStore(
      { getItem: async () => raw, setItem: async () => {} },
      locks,
    );
    assert.deepEqual(
      await readPropertySourceSnapshot(store, ["p", "missing"]),
      [
        { source: null, failed: true },
        { source: null, failed: true },
      ],
    );
  }
  const store = new WebStore(
    {
      getItem: async () => {
        throw new Error("storage unavailable");
      },
      setItem: async () => {},
    },
    locks,
  );
  assert.deepEqual(await readPropertySourceSnapshot(store, ["p"]), [
    { source: null, failed: true },
  ]);
});

test("source snapshot keeps per-property failures on adapters without the optional bulk capability", async () => {
  const source = {
    propertyCoreId: "p",
    personId: "owner",
    role: "owner" as const,
  };
  const store = {
    getPropertySource: async (id: string) => {
      if (id === "failed") throw new Error("unreadable");
      return id === "p" ? source : null;
    },
  };
  assert.deepEqual(
    await readPropertySourceSnapshot(store, ["p", "failed", "missing"]),
    [
      { source, failed: false },
      { source: null, failed: true },
      { source: null, failed: false },
    ],
  );
});

test("SQLite bulk source reads use one snapshot and preserve a failure for an unreadable source", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { SQLiteStore } = await import("../services/persistence.ts");
  const db = new DatabaseSync(":memory:");
  let reads = 0;
  const adapter = {
    execAsync: async (sql: string) => {
      db.exec(sql);
    },
    runAsync: async (sql: string, args: any[] = []) =>
      db.prepare(sql).run(...args),
    getAllAsync: async (sql: string, args: any[] = []) => {
      reads++;
      return db.prepare(sql).all(...args);
    },
    getFirstAsync: async (sql: string, args: any[] = []) =>
      db.prepare(sql).get(...args) ?? null,
    withTransactionAsync: async (work: () => Promise<void>) => {
      db.exec("BEGIN");
      try {
        await work();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as import("expo-sqlite").SQLiteDatabase;
  const store = new SQLiteStore(async () => adapter);
  try {
    await store.init();
    const owner = createPerson({
      id: "bulk-owner",
      name: "Synthetic owner",
      displayPhone: "59999999",
      classifications: ["owner"],
    });
    await store.savePerson(owner);
    await store.saveProperty(property("bulk-good"));
    await store.saveProperty(property("bulk-bad"));
    const source = {
      propertyCoreId: "bulk-good",
      personId: owner.id,
      role: "owner" as const,
    };
    await store.setPropertySource(source);
    await store.setPropertySource({ ...source, propertyCoreId: "bulk-bad" });
    db.prepare(
      "UPDATE property_sources SET role = 'invalid' WHERE property_core_id = ?",
    ).run("bulk-bad");
    reads = 0;
    assert.deepEqual(
      await readPropertySourceSnapshot(store, [
        "bulk-good",
        "bulk-bad",
        "missing",
        "bulk-good",
      ]),
      [
        { source, failed: false },
        { source: null, failed: true },
        { source: null, failed: false },
        { source, failed: false },
      ],
    );
    assert.equal(reads, 1);
  } finally {
    db.close();
  }
});
