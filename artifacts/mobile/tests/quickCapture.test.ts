import test from "node:test";
import assert from "node:assert/strict";
import "./platformModuleStubs";
import { createImportInbox, type ImportEntry } from "../services/importInbox";
import { createFormSession } from "../services/formSession";
import { cancelImport } from "../services/importLifecycle";
import {
  createPerson,
  enrichPersonIdentity,
  type Person,
} from "../services/people";

async function feature() {
  const module = await import("../services/quickCapture").catch(() => null);
  assert.ok(module, "quick capture lifecycle must be implemented");
  return module;
}
function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: async (k: string) => {
      data.delete(k);
    },
    getAllKeys: async () => [...data.keys()],
  };
}
const values = {
  name: "أبو خالد",
  phone: "99999999",
  phoneCountry: "KW" as const,
  notes: "اتصل لاحقًا",
  classifications: [],
};
const message: ImportEntry = {
  id: "quick-message",
  createdAt: "2026-12-07",
  text: "للإيجار شقة بالسرة غرفتين وحمامين 650 دينار شهري",
  files: [],
  status: "received",
};
function business(initial: Person[] = []) {
  const people = new Map(initial.map((p) => [p.id, p]));
  let writes = 0;
  return {
    people,
    get writes() {
      return writes;
    },
    getProperty: async () => null,
    getRequirement: async () => null,
    getPeople: async () => [...people.values()],
    getPerson: async (id: string) => people.get(id) ?? null,
    savePerson: async (p: Person) => {
      writes++;
      const old = [...people.values()].find(
        (v) => v.id === p.id || v.normalizedPhone === p.normalizedPhone,
      );
      const result = old ? enrichPersonIdentity(old, p) : p;
      people.set(result.id, result);
      return result;
    },
  };
}

test("message capture survives reload and repeated taps without creating business records", async () => {
  const f = await feature(),
    storage = memory();
  await f.captureMessageDraft(storage, message);
  await f.captureMessageDraft(storage, message);
  const retained = await createImportInbox(storage).read();
  assert.equal(retained.length, 1);
  assert.equal(retained[0].text, message.text);
  assert.equal(retained[0].status, "received");
  await createImportInbox(storage).update({
    ...retained[0],
    status: "reviewed",
    facts: { areaIds: ["surra"], details: {}, warnings: [] },
  });
  await f.captureMessageDraft(storage, message);
  assert.equal((await createImportInbox(storage).read())[0].status, "reviewed");
});
test("unconfirmed capture retains its original identity and can be retried", async () => {
  const f = await feature(),
    storage = memory();
  let fail = true;
  const set = storage.setItem;
  storage.setItem = async (k, v) => {
    if (fail) {
      fail = false;
      throw Error("offline storage");
    }
    await set(k, v);
  };
  await assert.rejects(f.captureMessageDraft(storage, message));
  await f.captureMessageDraft(storage, message);
  assert.equal((await createImportInbox(storage).read()).length, 1);
});
test("a reused capture identity cannot silently discard changed input", async () => {
  const f = await feature(),
    storage = memory();
  await f.captureMessageDraft(storage, message);
  await assert.rejects(
    f.captureMessageDraft(storage, { ...message, text: "رسالة مختلفة" }),
    /IMPORT_CAPTURE_CONFLICT/,
  );
  assert.equal((await createImportInbox(storage).read())[0].text, message.text);
});
test("a saved property receipt is removable without touching its saved target", async () => {
  const f = await feature(),
    storage = memory();
  await f.captureMessageDraft(storage, message);
  await createImportInbox(storage).update({
    ...message,
    status: "transferred",
    targetId: "saved-property",
    targetKind: "property",
  });
  const saved = { id: "saved-property" };
  const store = {
    getProperty: async () => saved,
    getRequirement: async () => null,
  };
  await cancelImport({
    storage,
    store,
    importId: message.id,
    removeSavedReceipt: true,
  });
  assert.equal(await store.getProperty(), saved);
  assert.equal((await createImportInbox(storage).read()).length, 0);
});
test("incomplete person is private draft metadata, reusable by the existing person form", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.capturePersonDraft(storage, "quick-person", values);
  const entry = (await createImportInbox(storage).read())[0];
  assert.deepEqual(entry.personDraft?.classifications, []);
  assert.equal(store.writes, 0);
  await f.prepareQuickPersonSession(storage, entry.id);
  const session = createFormSession(
    storage,
    "person:new:quick:import:quick-person",
  );
  const draft = await session.read<Record<string, unknown>>();
  assert.equal(draft?.name, values.name);
  assert.equal(draft?.phone, values.phone);
  assert.equal(draft?.phoneCountry, "KW");
  assert.equal(draft?.entryMode, "manual");
  await session.write({
    ...draft,
    name: "اسم مصحح",
    classifications: ["owner"],
  });
  await f.prepareQuickPersonSession(storage, entry.id);
  assert.equal((await session.read<{ name: string }>())?.name, "اسم مصحح");
});
test("person final save still requires the existing name, phone and role validation", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.capturePersonDraft(storage, "quick-person", values);
  await assert.rejects(
    f.completeQuickPerson(storage, "quick-person", values, store),
    /PERSON_CLASSIFICATION_REQUIRED/,
  );
  assert.equal(store.writes, 0);
  const person = await f.completeQuickPerson(
    storage,
    "quick-person",
    { ...values, classifications: ["owner"] },
    store,
  );
  assert.equal(person.normalizedPhone, "+96599999999");
  assert.equal(
    (await createImportInbox(storage).read())[0].savedPersonId,
    person.id,
  );
  await f.completeQuickPerson(
    storage,
    "quick-person",
    { ...values, phone: "88888888", classifications: ["broker"] },
    store,
  );
  assert.equal(store.writes, 1);
});
test("save for later keeps edited person values and cancellation prevents stale edits", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.capturePersonDraft(storage, "quick-person", values);
  await f.updateQuickPersonDraft(storage, "quick-person", {
    ...values,
    name: "اسم مصحح",
    phone: "88888888",
  });
  assert.equal(
    (await createImportInbox(storage).read())[0].personDraft?.name,
    "اسم مصحح",
  );
  await cancelImport({ storage, store, importId: "quick-person" });
  await assert.rejects(
    f.updateQuickPersonDraft(storage, "quick-person", values),
    /IMPORT_CANCELLED/,
  );
});
test("canonical phone recovery uses the original journal when receipt fails and caller changes phone", async () => {
  const f = await feature(),
    storage = memory();
  const existing = createPerson({
    id: "canonical",
    name: "Existing",
    displayPhone: "+96599999999",
    classifications: ["broker"],
  });
  const store = business([existing]);
  await f.capturePersonDraft(storage, "quick-person", values);
  const set = storage.setItem;
  let fail = true;
  storage.setItem = async (k, v) => {
    if (fail && v.includes('"savedPersonId":"canonical"')) {
      fail = false;
      throw Error("receipt failed");
    }
    await set(k, v);
  };
  await assert.rejects(
    f.completeQuickPerson(
      storage,
      "quick-person",
      { ...values, classifications: ["owner"] },
      store,
    ),
  );
  const result = await f.completeQuickPerson(
    storage,
    "quick-person",
    { ...values, phone: "88888888", classifications: ["owner"] },
    store,
  );
  assert.equal(result.id, "canonical");
  assert.equal(store.people.size, 1);
  assert.equal(store.writes, 1);
});
test("capture and resume reject cancelled IDs and never resurrect a deleted draft", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.capturePersonDraft(storage, "quick-person", values);
  await f.prepareQuickPersonSession(storage, "quick-person");
  await cancelImport({ storage, store, importId: "quick-person" });
  await assert.rejects(
    f.capturePersonDraft(storage, "quick-person", values),
    /IMPORT_CANCELLED/,
  );
  await assert.rejects(f.prepareQuickPersonSession(storage, "quick-person"));
  await assert.rejects(
    f.completeQuickPerson(
      storage,
      "quick-person",
      { ...values, classifications: ["owner"] },
      store,
    ),
  );
  assert.equal((await createImportInbox(storage).read()).length, 0);
  assert.equal(store.writes, 0);
  assert.equal(
    await createFormSession(
      storage,
      "person:new:quick:import:quick-person",
    ).read(),
    null,
  );
});
test("deleting an unsaved transferred import uses cancellation and clears only its sessions", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.captureMessageDraft(storage, message);
  await createImportInbox(storage).update({
    ...message,
    status: "transferred",
    targetId: "not-saved",
    targetKind: "property",
  });
  await createFormSession(storage, "import-review:quick-message").write({
    text: message.text,
  });
  await cancelImport({
    storage,
    store,
    importId: message.id,
    removeSavedReceipt: true,
  });
  assert.equal((await createImportInbox(storage).read()).length, 0);
  await assert.rejects(
    createFormSession(storage, "import-review:quick-message").write({
      text: "late",
    }),
    /IMPORT_CANCELLED/,
  );
});
test("removing a saved person receipt retains the person and blocks stale imports", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.capturePersonDraft(storage, "quick-person", values);
  const saved = await f.completeQuickPerson(
    storage,
    "quick-person",
    { ...values, classifications: ["owner"] },
    store,
  );
  await cancelImport({
    storage,
    store,
    importId: "quick-person",
    removeSavedReceipt: true,
  });
  assert.ok(await store.getPerson(saved.id));
  assert.equal((await createImportInbox(storage).read()).length, 0);
  await assert.rejects(
    f.capturePersonDraft(storage, "quick-person", values),
    /IMPORT_CANCELLED/,
  );
});
test("a completed person receipt remains removable after the person itself was deleted", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.capturePersonDraft(storage, "quick-person", values);
  const saved = await f.completeQuickPerson(
    storage,
    "quick-person",
    { ...values, classifications: ["owner"] },
    store,
  );
  store.people.delete(saved.id);
  await cancelImport({
    storage,
    store,
    importId: "quick-person",
    removeSavedReceipt: true,
  });
  assert.equal((await createImportInbox(storage).read()).length, 0);
  assert.equal(store.people.size, 0);
});
test("a genuinely unresolved person-save journal still blocks deletion until recovery", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.capturePersonDraft(storage, "quick-person", values);
  const save = store.savePerson;
  store.savePerson = async () => {
    throw Error("write failed");
  };
  await assert.rejects(
    f.completeQuickPerson(
      storage,
      "quick-person",
      { ...values, classifications: ["owner"] },
      store,
    ),
  );
  await assert.rejects(
    cancelImport({
      storage,
      store,
      importId: "quick-person",
      removeSavedReceipt: true,
    }),
    /IMPORT_SAVE_PENDING/,
  );
  store.savePerson = save;
  await f.completeQuickPerson(
    storage,
    "quick-person",
    { ...values, phone: "88888888", classifications: ["owner"] },
    store,
  );
  assert.equal([...store.people.values()][0].normalizedPhone, "+96599999999");
});
test("saved receipt cancellation journal can recover after session cleanup failure", async () => {
  const f = await feature(),
    storage = memory(),
    store = business();
  await f.capturePersonDraft(storage, "quick-person", values);
  await f.prepareQuickPersonSession(storage, "quick-person");
  const saved = await f.completeQuickPerson(
    storage,
    "quick-person",
    { ...values, classifications: ["owner"] },
    store,
  );
  const remove = storage.removeItem;
  let fail = true;
  storage.removeItem = async (k) => {
    if (fail && k.includes("form-session")) {
      fail = false;
      throw Error("cleanup");
    }
    await remove(k);
  };
  await assert.rejects(
    cancelImport({
      storage,
      store,
      importId: "quick-person",
      removeSavedReceipt: true,
    }),
  );
  await cancelImport({ storage, store, importId: "quick-person" });
  assert.ok(await store.getPerson(saved.id));
  assert.equal((await createImportInbox(storage).read()).length, 0);
});
test("drafts are isolated by account storage and malformed person metadata is retained as an error", async () => {
  const f = await feature(),
    a = memory(),
    b = memory();
  await f.capturePersonDraft(a, "quick-person", values);
  assert.deepEqual(await createImportInbox(b).read(), []);
  const key = "@viewstate/import-inbox/v1";
  const raw = JSON.parse((await a.getItem(key))!);
  raw.entries[0].personDraft.classifications = ["invented-role"];
  await a.setItem(key, JSON.stringify(raw));
  await assert.rejects(createImportInbox(a).read(), /IMPORT_INBOX_UNREADABLE/);
  assert.ok((await a.getItem(key))?.includes("invented-role"));
});
