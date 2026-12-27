import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import type { Contact, ExistingContact } from "expo-contacts";
import {
  savePersonPhoneContact,
  type PersonContactsAccess,
} from "../services/personPhoneContact";
import * as phoneEntry from "../services/phoneEntry";

const person = {
  id: "person-1",
  name: "أحمد الجديد",
  displayPhone: "٥٠٠٠١٢٣٤",
  normalizedPhone: "+96550001234",
  notes: "ملاحظة الشخص",
  classifications: ["owner" as const],
};
const existing: ExistingContact = {
  id: "contact-1",
  contactType: "person" as Contact["contactType"],
  name: "اسم قديم",
  firstName: "اسم",
  lastName: "قديم",
  middleName: "وسطي",
  namePrefix: "د.",
  nameSuffix: "لاحقة",
  phoneNumbers: [
    { id: "phone-1", label: "work", number: "٠٠٩٦٥ ٥٠٠٠١٢٣٤" },
    { label: "home", number: "+96560001234" },
  ],
  note: "ملاحظة سابقة",
  emails: [{ label: "home", email: "test@example.test" }],
  company: "شركة",
  addresses: [{ label: "home", city: "الكويت" }],
};

/** synthetic address book that records writes without accessing device data. */
function fixture(contacts: ExistingContact[] = []) {
  const added: Contact[] = [],
    updated: ExistingContact[] = [],
    prompts: string[] = [];
  let requests = 0;
  const access: PersonContactsAccess = {
    requestPermissionsAsync: async () => {
      requests++;
      return { status: "granted" };
    },
    readAll: async () => ({
      data: contacts,
      hasNextPage: false,
    }),
    read: async (id) =>
      structuredClone(contacts.find((contact) => contact.id === id)),
    add: async (contact) => {
      added.push(contact);
      return "new-contact";
    },
    update: async (contact) => {
      updated.push(contact);
      return contact.id;
    },
  };
  const options = {
    enabled: true,
    platform: "android",
    person,
    country: "KW" as const,
    assertActive() {},
    confirm: async (contact: ExistingContact) => {
      prompts.push(contact.name);
      return true;
    },
  };
  return { access, options, added, updated, prompts, requests: () => requests };
}

test("opt-out and web never request permission or write contacts", async () => {
  const f = fixture();
  assert.equal(
    await savePersonPhoneContact({ ...f.options, enabled: false }, f.access),
    "skipped",
  );
  assert.equal(
    await savePersonPhoneContact({ ...f.options, platform: "web" }, f.access),
    "unavailable",
  );
  assert.equal(f.requests(), 0);
  assert.deepEqual(f.added, []);
});

test("new contact gets the saved name, canonical phone and Android notes", async () => {
  const f = fixture();
  assert.equal(await savePersonPhoneContact(f.options, f.access), "saved");
  assert.equal(f.added[0].firstName, person.name);
  assert.deepEqual(f.added[0].phoneNumbers, [
    { label: "mobile", number: person.normalizedPhone },
  ]);
  assert.equal(f.added[0].note, person.notes);
  assert.deepEqual(f.prompts, []);
});

test("existing number is updated only after confirmation, preserving unrelated contact details", async () => {
  const f = fixture([existing]);
  assert.equal(await savePersonPhoneContact(f.options, f.access), "saved");
  assert.deepEqual(f.prompts, [existing.name]);
  assert.equal(f.added.length, 0);
  const result = f.updated[0];
  assert.equal(result.id, existing.id);
  assert.equal(result.firstName, person.name);
  for (const field of [
    "lastName",
    "middleName",
    "namePrefix",
    "nameSuffix",
  ] as const)
    assert.equal(result[field], "");
  assert.deepEqual(result.emails, existing.emails);
  assert.deepEqual(result.addresses, existing.addresses);
  assert.equal(result.company, existing.company);
  assert.equal(result.note, "ملاحظة سابقة\n\nملاحظة الشخص");
  assert.deepEqual(result.phoneNumbers, [
    { ...existing.phoneNumbers![0], number: person.normalizedPhone },
    existing.phoneNumbers![1],
  ]);
});

test("leave unchanged writes nothing and does not create a duplicate", async () => {
  const f = fixture([existing]);
  assert.equal(
    await savePersonPhoneContact(
      { ...f.options, confirm: async () => false },
      f.access,
    ),
    "skipped",
  );
  assert.deepEqual(f.added, []);
  assert.deepEqual(f.updated, []);
});

test("matching checks all numbers using local and international formats", async () => {
  const other = {
    ...existing,
    id: "unrelated",
    phoneNumbers: [{ label: "mobile", number: "+201050001234" }],
  };
  const match = {
    ...existing,
    phoneNumbers: [
      { label: "other", number: "60009999" },
      { label: "mobile", number: "٥٠٠٠ ١٢٣٤" },
    ],
  };
  const f = fixture([other, match]);
  await savePersonPhoneContact(f.options, f.access);
  assert.equal(f.added.length, 0);
  assert.equal(f.updated[0].id, existing.id);
});

test("same national suffix in another country is a separate number", async () => {
  const f = fixture([
    { ...existing, phoneNumbers: [{ label: "mobile", number: "+2050001234" }] },
  ]);
  await savePersonPhoneContact(f.options, f.access);
  assert.equal(f.added.length, 1);
  assert.equal(f.updated.length, 0);
});

test("every matching contact requires its own choice and no new duplicate is added", async () => {
  const f = fixture([
    existing,
    { ...existing, id: "contact-2", name: "اسم آخر" },
  ]);
  let choice = 0;
  await savePersonPhoneContact(
    { ...f.options, confirm: async () => ++choice === 2 },
    f.access,
  );
  assert.equal(choice, 2);
  assert.deepEqual(
    f.updated.map((contact) => contact.id),
    ["contact-2"],
  );
  assert.equal(f.added.length, 0);
});

for (const [permission, expected] of [
  [{ status: "denied" }, "denied"],
  [{ status: "granted", accessPrivileges: "limited" }, "limited"],
] as const) {
  test(`${expected} access never reads or writes an incomplete address book`, async () => {
    const f = fixture();
    f.access.requestPermissionsAsync = async () => permission;
    f.access.readAll = async () => {
      throw Error("must not read");
    };
    assert.equal(await savePersonPhoneContact(f.options, f.access), expected);
    assert.equal(f.added.length + f.updated.length, 0);
  });
}

test("permission and address book failures return a separate phone error", async () => {
  for (const boundary of [
    "requestPermissionsAsync",
    "readAll",
    "add",
  ] as const) {
    const f = fixture();
    f.access[boundary] = async () => {
      throw Error("device failure");
    };
    assert.equal(await savePersonPhoneContact(f.options, f.access), "error");
    assert.equal(f.added.length, 0);
  }
});

test("changed or deleted contact during confirmation is never overwritten", async () => {
  for (const current of [
    undefined,
    { ...existing, name: "Changed elsewhere" },
  ]) {
    const f = fixture([existing]);
    let reads = 0;
    f.access.read = async () => (++reads === 1 ? existing : current);
    assert.equal(await savePersonPhoneContact(f.options, f.access), "error");
    assert.equal(f.updated.length, 0);
    assert.equal(f.added.length, 0);
  }
});

test("closing the screen during confirmation prevents the pending write", async () => {
  const f = fixture([existing]);
  let active = true;
  await assert.rejects(
    savePersonPhoneContact(
      {
        ...f.options,
        assertActive: () => {
          if (!active) throw Error("inactive");
        },
        confirm: async () => {
          active = false;
          return true;
        },
      },
      f.access,
    ),
    /inactive/,
  );
  assert.equal(f.updated.length, 0);
});

test("iOS saves names and phones without requiring the notes entitlement", async () => {
  const f = fixture();
  await savePersonPhoneContact({ ...f.options, platform: "ios" }, f.access);
  assert.equal("note" in f.added[0], false);
});

test("repeated notes are not appended twice", async () => {
  const f = fixture([{ ...existing, note: person.notes }]);
  await savePersonPhoneContact(f.options, f.access);
  assert.equal(f.updated[0].note, person.notes);
});

test("an incomplete pagination result cannot cause a duplicate addition", async () => {
  const f = fixture();
  f.access.readAll = async () => ({ data: [], hasNextPage: true });
  assert.equal(await savePersonPhoneContact(f.options, f.access), "error");
  assert.equal(f.added.length, 0);
});

test("10,000 contacts require one native scan and retain matches at both ends", async () => {
  const contacts: ExistingContact[] = Array.from(
    { length: 10000 },
    (_, index) => ({
      ...existing,
      id: `large-${index}`,
      name: `Contact ${index}`,
      phoneNumbers: [
        { label: "mobile", number: `+1202${String(index).padStart(7, "0")}` },
      ],
    }),
  );
  contacts[0] = { ...existing, id: "first", name: "First" };
  contacts[9999] = { ...existing, id: "last", name: "Last" };
  const f = fixture(contacts);
  let scans = 0,
    yielded = false;
  f.access.readAll = async () => {
    scans++;
    return { data: contacts, hasNextPage: false };
  };
  setTimeout(() => {
    yielded = true;
  }, 0);
  assert.equal(await savePersonPhoneContact(f.options, f.access), "saved");
  assert.equal(scans, 1);
  assert.deepEqual(f.prompts, ["First", "Last"]);
  assert.equal(f.added.length, 0);
  assert.equal(
    yielded,
    true,
    "large comparisons allow the UI to process pending work",
  );
});

test("the production adapter requests one complete native page without Android's zero-size metadata bug", async () => {
  const queries: { pageSize: number; fields: string[] }[] = [];
  const compiled = ts.transpileModule(
    await readFile("services/personPhoneContact.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const native = {
    Fields: { PhoneNumbers: "phoneNumbers" },
    requestPermissionsAsync: async () => ({ status: "granted" }),
    getContactsAsync: async (query: { pageSize: number; fields: string[] }) => {
      queries.push(query);
      return { data: [existing], hasNextPage: query.pageSize === 0 };
    },
    getContactByIdAsync: async () => existing,
    addContactAsync: async () => {
      throw Error("must not add a duplicate");
    },
    updateContactAsync: async () => existing.id,
  };
  const module = {
    exports: {} as { savePersonPhoneContact: typeof savePersonPhoneContact },
  };
  new Function("require", "module", "exports", compiled)(
    (id: string) => {
      if (id === "expo-contacts") return native;
      if (id === "./phoneEntry") return phoneEntry;
      throw Error(`Unexpected import ${id}`);
    },
    module,
    module.exports,
  );
  const f = fixture();
  assert.equal(await module.exports.savePersonPhoneContact(f.options), "saved");
  assert.deepEqual(queries, [
    { fields: ["phoneNumbers"], pageSize: 2147483647 },
  ]);
  assert.deepEqual(f.prompts, [existing.name]);
});
