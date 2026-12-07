import { PHONE_COUNTRIES, type PhoneCountryCode } from "./phoneEntry";
import {
  assertValidPerson,
  enrichPersonIdentity,
  PERSON_CLASSIFICATIONS,
  type Person,
  type PersonClassification,
} from "./people";

export interface QuickPersonValues {
  name: string;
  phone: string;
  phoneCountry: PhoneCountryCode;
  notes: string;
  classifications: PersonClassification[];
}
export interface QuickPersonDraft extends QuickPersonValues {
  id: string;
}

export function validQuickPerson(value: unknown): value is QuickPersonDraft {
  if (!value || typeof value !== "object") return false;
  const v = value as QuickPersonDraft;
  return (
    typeof v.id === "string" &&
    /^[a-zA-Z0-9_-]{1,150}$/.test(v.id) &&
    typeof v.name === "string" &&
    v.name.length <= 1000 &&
    typeof v.phone === "string" &&
    v.phone.length <= 200 &&
    PHONE_COUNTRIES.some((country) => country.code === v.phoneCountry) &&
    typeof v.notes === "string" &&
    v.notes.length <= 40000 &&
    Array.isArray(v.classifications) &&
    v.classifications.length <= PERSON_CLASSIFICATIONS.length &&
    new Set(v.classifications).size === v.classifications.length &&
    v.classifications.every((role) => PERSON_CLASSIFICATIONS.includes(role))
  );
}
export function validPersonSave(value: unknown): value is Person {
  try {
    const v = value as Person;
    if (
      !v ||
      typeof v.name !== "string" ||
      typeof v.displayPhone !== "string" ||
      typeof v.normalizedPhone !== "string" ||
      typeof v.notes !== "string" ||
      v.name.length > 1000 ||
      v.displayPhone.length > 200 ||
      v.notes.length > 40000
    )
      return false;
    assertValidPerson(v);
    return true;
  } catch {
    return false;
  }
}

export interface PersonCaptureLookup {
  getPerson?(id: string): Promise<Person | null>;
  getPeople?(): Promise<Person[]>;
}
export async function resolvedPersonCapture(
  entry: { savedPersonId?: string; personSave?: Person },
  store: PersonCaptureLookup,
): Promise<Person | null> {
  if (!entry.savedPersonId && !entry.personSave) return null;
  if (!store.getPerson || !store.getPeople)
    throw Error("IMPORT_PERSON_LOOKUP_UNAVAILABLE");
  if (entry.savedPersonId) return store.getPerson(entry.savedPersonId);
  const snapshot = entry.personSave!;
  const existing =
    (await store.getPerson(snapshot.id)) ??
    (await store.getPeople()).find(
      (person) => person.normalizedPhone === snapshot.normalizedPhone,
    );
  return existing &&
    JSON.stringify(enrichPersonIdentity(existing, snapshot)) ===
      JSON.stringify(existing)
    ? existing
    : null;
}
