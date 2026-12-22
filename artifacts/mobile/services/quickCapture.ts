import {
  createImportInbox,
  type ImportEntry,
  type ImportStorage,
} from "./importInbox";
import { assertImportNotCancelled } from "./importCancellationState";
import { withActiveImport } from "./importLifecycle";
import { createFormSession, type FormSessionStorage } from "./formSession";
import { createPerson, type Person, type PersonStore } from "./people";
import { normalizePhoneForCountry } from "./phoneEntry";
import {
  validQuickPerson,
  resolvedPersonCapture,
  type QuickPersonValues,
} from "./quickPersonDraft";

type Storage = ImportStorage & FormSessionStorage;
export async function captureMessageDraft(
  storage: Storage,
  entry: ImportEntry,
) {
  if (!entry.text.trim() && !entry.files.length) throw Error("IMPORT_EMPTY");
  await assertImportNotCancelled(storage, entry.id);
  const inbox = createImportInbox(storage);
  await inbox.add(entry);
  await assertImportNotCancelled(storage, entry.id);
  const retained = (await inbox.read()).find((item) => item.id === entry.id);
  if (!retained) throw Error("IMPORT_WRITE_UNCONFIRMED");
  if (
    retained.text !== entry.text ||
    JSON.stringify(retained.files) !== JSON.stringify(entry.files) ||
    JSON.stringify(retained.personDraft) !== JSON.stringify(entry.personDraft)
  )
    throw Error("IMPORT_CAPTURE_CONFLICT");
  return retained;
}
export async function capturePersonDraft(
  storage: Storage,
  id: string,
  values: QuickPersonValues,
) {
  const draft = {
    ...values,
    classifications: [...values.classifications],
    id: `quick-person-${id}`,
  };
  if (!validQuickPerson(draft)) throw Error("QUICK_PERSON_DRAFT_INVALID");
  if (!values.name.trim() && !values.phone.trim() && !values.notes.trim())
    throw Error("IMPORT_EMPTY");
  return captureMessageDraft(storage, {
    id,
    text: values.name || values.phone || values.notes,
    files: [],
    status: "received",
    createdAt: new Date().toISOString(),
    personDraft: draft,
  });
}
export async function prepareQuickPersonSession(storage: Storage, id: string) {
  return withActiveImport(storage, id, async () => {
    const entry = (await createImportInbox(storage).read()).find(
      (item) => item.id === id,
    )!;
    if (!entry.personDraft || entry.savedPersonId)
      throw Error("QUICK_PERSON_DRAFT_UNAVAILABLE");
    const session = createFormSession(storage, `person:new:quick:import:${id}`);
    if (!(await session.read())) {
      const value = entry.personDraft;
      await session.write({
        name: value.name,
        phone: value.phone,
        phoneCountry: value.phoneCountry,
        notes: value.notes,
        classifications: value.classifications,
        entryMode: "manual",
        draftIdentity: value.id,
      });
    }
    return { pathname: "/person/new", params: { quickImportId: id } };
  });
}
export async function updateQuickPersonDraft(
  storage: Storage,
  id: string,
  values: QuickPersonValues,
) {
  return withActiveImport(storage, id, async () => {
    const inbox = createImportInbox(storage);
    const entry = (await inbox.read()).find((item) => item.id === id)!;
    if (!entry.personDraft || entry.personSave || entry.savedPersonId)
      throw Error("IMPORT_SAVE_PENDING");
    const personDraft = {
      ...values,
      classifications: [...values.classifications],
      id: entry.personDraft.id,
    };
    if (!validQuickPerson(personDraft))
      throw Error("QUICK_PERSON_DRAFT_INVALID");
    await inbox.update({
      ...entry,
      text: values.name || values.phone || values.notes,
      personDraft,
    });
  });
}

function quickPersonSaveCandidate(
  entry: ImportEntry,
  input: QuickPersonValues,
): Person {
  if (!entry.personDraft) throw Error("QUICK_PERSON_DRAFT_UNAVAILABLE");
  return (
    entry.personSave ??
    createPerson({
      id: entry.personDraft.id,
      name: input.name,
      displayPhone: input.phone,
      normalizedPhone: normalizePhoneForCountry(
        input.phone,
        input.phoneCountry,
      ),
      notes: input.notes,
      classifications: input.classifications,
    })
  );
}

export async function readQuickPersonSaveCandidate(
  storage: Storage,
  id: string,
  input: QuickPersonValues,
): Promise<Person> {
  return withActiveImport(storage, id, async () => {
    const entry = (await createImportInbox(storage).read()).find(
      (item) => item.id === id,
    )!;
    return quickPersonSaveCandidate(entry, input);
  });
}

export async function completeQuickPerson(
  storage: Storage,
  id: string,
  input: QuickPersonValues,
  store: Pick<PersonStore, "savePerson" | "getPerson" | "getPeople">,
  saveConfirmed?: (candidate: Person) => Promise<Person>,
) {
  return withActiveImport(storage, id, async () => {
    const inbox = createImportInbox(storage);
    let entry = (await inbox.read()).find((item) => item.id === id)!;
    if (!entry.personDraft) throw Error("QUICK_PERSON_DRAFT_UNAVAILABLE");
    let result = await resolvedPersonCapture(entry, store);
    if (entry.savedPersonId) {
      if (!result) throw Error("QUICK_PERSON_SAVED_MISSING");
      return result;
    }
    if (!entry.personSave) {
      const candidate = quickPersonSaveCandidate(entry, input);
      entry = { ...entry, personSave: candidate };
      await inbox.update(entry);
    }
    if (saveConfirmed) result = await saveConfirmed(entry.personSave!);
    else if (!result) result = await store.savePerson(entry.personSave!);
    if (!(await store.getPerson(result.id)))
      throw Error("QUICK_PERSON_SAVE_UNCONFIRMED");
    await inbox.update({
      ...entry,
      savedPersonId: result.id,
      status: "transferred",
    });
    return result;
  });
}
