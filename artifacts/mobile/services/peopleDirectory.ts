import {
  isPropertySeeker,
  PERSON_CLASSIFICATION_GROUPS,
  type Person,
} from "./people";
import {
  flexibleSearchTerms,
  prepareFlexibleSearchFields,
  scorePreparedFlexibleSearchFields,
} from "./flexibleSearch";

export type PeopleRoleFilter = "all" | "clients" | "colleagues" | "owners";

/** Groups preserve multi-role membership without changing the stored classifications. */
export function personInDirectoryGroup(
  person: Person,
  group: PeopleRoleFilter,
): boolean {
  if (group === "all") return true;
  if (group === "clients") return isPropertySeeker(person);
  const roles: readonly string[] = PERSON_CLASSIFICATION_GROUPS.find(
    (entry) => entry.id === (group === "owners" ? "ownership" : "partners"),
  )!.roles;
  return person.classifications.some((role) => roles.includes(role));
}

/** Build once per loaded snapshot; names, phone digits and classifications remain local. */
export function createPeopleDirectorySearch(people: readonly Person[]) {
  const rows = people.map((person) => ({
    person,
    fields: prepareFlexibleSearchFields([
      { field: "name", value: person.name },
      { field: "phone", value: person.displayPhone },
      { field: "phone", value: person.normalizedPhone },
    ]),
  }));
  return (query: string, group: PeopleRoleFilter): Person[] => {
    const terms = flexibleSearchTerms(query);
    return rows
      .filter(
        ({ person, fields }) =>
          personInDirectoryGroup(person, group) &&
          (!terms.length || scorePreparedFlexibleSearchFields(fields, terms)),
      )
      .map((row) => row.person);
  };
}
