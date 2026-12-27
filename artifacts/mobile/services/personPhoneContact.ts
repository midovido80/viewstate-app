import type { Contact, ExistingContact } from "expo-contacts";
import type { Person } from "./people";
import { normalizePhoneForCountry, type PhoneCountryCode } from "./phoneEntry";

/** device boundary kept injectable so contact writes can be verified without a real address book. */
export interface PersonContactsAccess {
  requestPermissionsAsync(): Promise<{
    status: string;
    accessPrivileges?: string;
  }>;
  readAll(): Promise<{ data: ExistingContact[]; hasNextPage: boolean }>;
  read(id: string): Promise<ExistingContact | undefined>;
  add(contact: Contact): Promise<string>;
  update(contact: ExistingContact): Promise<string>;
}

/** phone failures are separate from the already completed application save. */
export type PhoneContactResult =
  "skipped" | "saved" | "denied" | "limited" | "unavailable" | "error";

/**
 * limited access cannot establish that a number is absent, so it never permits a write.
 * @throws when the originating screen is no longer active.
 */
export async function savePersonPhoneContact(
  options: {
    enabled: boolean;
    platform: string;
    person: Person;
    country: PhoneCountryCode;
    confirm(existing: ExistingContact): Promise<boolean>;
    assertActive(): void;
  },
  access?: PersonContactsAccess,
): Promise<PhoneContactResult> {
  if (!options.enabled) return "skipped";
  if (options.platform === "web") return "unavailable";
  const { person, country, assertActive } = options;
  assertActive();
  try {
    if (!access) {
      const contacts = await import("expo-contacts");
      assertActive();
      access = {
        requestPermissionsAsync: contacts.requestPermissionsAsync,
        readAll: () =>
          contacts.getContactsAsync({
            fields: [contacts.Fields.PhoneNumbers],
            // Expo Android reports hasNextPage=true for pageSize: 0 even after returning all rows.
            // The largest native Int requests one complete read with accurate completion metadata.
            pageSize: 2147483647,
          }),
        read: contacts.getContactByIdAsync,
        add: contacts.addContactAsync,
        update: contacts.updateContactAsync,
      };
    }
    const permission = await access.requestPermissionsAsync();
    assertActive();
    if (permission.status !== "granted") return "denied";
    if (permission.accessPrivileges === "limited") return "limited";
    const number = normalizePhoneForCountry(person.normalizedPhone, country);
    if (!number || !person.name.trim()) return "error";
    const matches = (contact: ExistingContact) =>
      contact.phoneNumbers?.some(
        (phone) =>
          phone.number &&
          normalizePhoneForCountry(phone.number, country) === number,
      );
    const ids = new Set<string>();
    // Android materializes the entire address book before applying pagination.
    // A single complete read avoids repeating that native scan for every page.
    const page = await access.readAll();
    assertActive();
    if (page.hasNextPage) return "error";
    for (let index = 0; index < page.data.length; index++) {
      if (index > 0 && index % 250 === 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      assertActive();
      const contact = page.data[index];
      if (matches(contact)) ids.add(contact.id);
    }
    const nameFields = {
      name: person.name,
      firstName: person.name,
      middleName: "",
      lastName: "",
      namePrefix: "",
      nameSuffix: "",
    };
    if (!ids.size) {
      assertActive();
      await access.add({
        contactType: "person" as Contact["contactType"],
        ...nameFields,
        phoneNumbers: [{ label: "mobile", number }],
        ...(options.platform === "android" && person.notes
          ? { note: person.notes }
          : {}),
      });
      assertActive();
      return "saved";
    }
    let updated = false;
    for (const id of ids) {
      const existing = await access.read(id);
      assertActive();
      if (!existing || !matches(existing)) return "error";
      const confirmed = await options.confirm(existing);
      assertActive();
      if (!confirmed) continue;
      const current = await access.read(id);
      assertActive();
      if (!current || JSON.stringify(current) !== JSON.stringify(existing))
        return "error";
      const note =
        person.notes && !current.note?.includes(person.notes)
          ? [current.note, person.notes].filter(Boolean).join("\n\n")
          : current.note;
      await access.update({
        ...current,
        ...nameFields,
        phoneNumbers: current.phoneNumbers?.map((phone) =>
          phone.number &&
          normalizePhoneForCountry(phone.number, country) === number
            ? { ...phone, number }
            : phone,
        ),
        ...(options.platform === "android" && note ? { note } : {}),
      });
      assertActive();
      updated = true;
    }
    return updated ? "saved" : "skipped";
  } catch {
    assertActive();
    return "error";
  }
}
