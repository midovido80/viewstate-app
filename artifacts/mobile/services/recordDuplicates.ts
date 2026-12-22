import type { Property } from "@workspace/property-domain";
import { enrichPersonIdentity, type Person, type PersonStore } from "./people";

export async function saveConfirmedPhoneIdentity(
  store: Pick<PersonStore, "updatePerson">,
  expected: Person,
  candidate: Person,
  rename: boolean,
  confirmedCandidate: Person = candidate,
): Promise<Person> {
  const signature = (person: Person) =>
    JSON.stringify([
      person.id,
      person.normalizedPhone,
      person.displayPhone,
      person.name,
      person.notes,
      person.classifications,
    ]);
  if (
    expected.normalizedPhone !== candidate.normalizedPhone ||
    signature(candidate) !== signature(confirmedCandidate)
  )
    throw new Error("PERSON_CONFIRMATION_CHANGED");
  const replacement = {
    ...enrichPersonIdentity(expected, candidate),
    name: rename ? candidate.name : expected.name,
  };
  if (!(await store.updatePerson(expected, replacement)))
    throw new Error("PERSON_UPDATE_CONFLICT");
  return replacement;
}

const priceOf = (property: Property) =>
  property.activeOffer.transaction === "rent"
    ? property.activeOffer.rentalPrice.amount
    : property.activeOffer.salePrice.amount;

const subtypeOf = (property: Property) =>
  property.typeDetails?.propertyType === "apartment"
    ? property.typeDetails.apartmentSubtype
    : undefined;

/** An unrecorded optional value never proves that two listings differ. */
const mayBeEqual = (left: unknown, right: unknown) =>
  left === undefined || left === "" || right === undefined || right === ""
    ? true
    : left === right;

/**
 * Saved listings that look like the one about to be saved. Units in one
 * building can legitimately share all of these values, so callers must ask
 * the user and never merge or block on this result alone.
 */
export function similarSavedProperties(
  candidate: Property,
  saved: readonly Property[],
): Property[] {
  return saved.filter(
    (property) =>
      property.core.id !== candidate.core.id &&
      property.core.propertyType === candidate.core.propertyType &&
      property.core.locationArea.id === candidate.core.locationArea.id &&
      property.activeOffer.transaction === candidate.activeOffer.transaction &&
      priceOf(property) === priceOf(candidate) &&
      (property.activeOffer.transaction !== "rent" ||
        candidate.activeOffer.transaction !== "rent" ||
        property.activeOffer.rentalPeriodId ===
          candidate.activeOffer.rentalPeriodId) &&
      mayBeEqual(property.core.block?.trim(), candidate.core.block?.trim()) &&
      mayBeEqual(subtypeOf(property), subtypeOf(candidate)),
  );
}

const comparableName = (name: string) => name.trim().replace(/\s+/g, " ");

/** The saved person who already owns this phone under a different name. */
export function personWithSamePhoneAndOtherName(
  candidate: Person,
  saved: readonly Person[],
): Person | undefined {
  return saved.find(
    (person) =>
      person.id !== candidate.id &&
      person.normalizedPhone === candidate.normalizedPhone &&
      comparableName(person.name) !== comparableName(candidate.name),
  );
}
