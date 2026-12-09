import type { Property } from "@workspace/property-domain";
import type { PropertyStore } from "./persistence";
import { assertNoPendingPropertyEvidence } from "./propertyDeletion";
import {
  discardPropertyEditDraft,
  exactPropertyEqual,
  propertyEditDraftKey,
  type PropertyEditDraftV1,
  type UpdateStorage,
} from "./propertyUpdateRecovery";

export function propertyActionBlocker(
  error: unknown,
): "draft" | "save" | "update" | null {
  if (!(error instanceof Error)) return null;
  switch (error.message) {
    case "PENDING_PROPERTY_EDIT_DRAFT":
      return "draft";
    case "PENDING_PROPERTY_SAVE":
      return "save";
    case "PENDING_PROPERTY_UPDATE":
      return "update";
    default:
      return null;
  }
}

export async function discardPropertyDraftForAction(options: {
  expected: Property;
  draft: PropertyEditDraftV1;
  store: Pick<PropertyStore, "getProperty">;
  storage: UpdateStorage;
}): Promise<"discarded" | "changed" | "pending"> {
  const { expected, draft, store, storage } = options;
  if (draft.propertyCoreId !== expected.core.id) return "changed";
  try {
    await assertNoPendingPropertyEvidence(new Set([expected.core.id]), storage);
  } catch (error) {
    const reason = propertyActionBlocker(error);
    if (reason === "save" || reason === "update") return "pending";
    if (reason !== "draft") throw error;
  }
  const current = await store.getProperty(expected.core.id);
  if (!current || !exactPropertyEqual(current, expected)) return "changed";
  let pending = false;
  const discarded = await discardPropertyEditDraft(
    expected.core.id,
    draft,
    storage,
    async () => {
      const latest = await store.getProperty(expected.core.id);
      if (!latest || !exactPropertyEqual(latest, expected)) return false;
      try {
        await assertNoPendingPropertyEvidence(
          new Set([expected.core.id]),
          storage,
        );
      } catch (error) {
        const reason = propertyActionBlocker(error);
        if (reason === "save" || reason === "update") {
          pending = true;
          return false;
        }
        if (reason !== "draft") throw error;
      }
      return true;
    },
  );
  if (!discarded) return pending ? "pending" : "changed";
  if (
    (await storage.getItem(propertyEditDraftKey(expected.core.id))) !== null
  ) {
    throw new Error("PROPERTY_DRAFT_DISCARD_UNCONFIRMED");
  }
  return "discarded";
}
