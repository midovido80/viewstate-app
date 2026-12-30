import {
  validateProperty,
  PROPERTY_DETAIL_FIELD_DEFINITIONS,
  validateSeekerRequirement,
  type Property,
  type SeekerRequirement,
} from "@workspace/property-domain";
import { normalizeMyPropertyCandidate } from "./myPropertiesMatchingSource";
import {
  COMMERCIAL_NEARBY_SERVICES,
  DEMO_NEARBY_SERVICES,
} from "./propertyDemoCatalog";
import type { CloudRequest } from "./workspaceCloud";
const retryableReads = new Set([
  "vs_circle_list",
  "vs_circle_invitations_named",
  "vs_circle_catalog",
  "vs_circle_matching_workspace",
  "vs_circle_cooperation_list",
  "vs_circle_attribution",
  "vs_circle_members",
  "vs_circle_directory",
  "vs_circle_join_reviews",
]);
export function isCircleConnectionFailure(error: unknown) {
  return (
    error instanceof TypeError ||
    (error instanceof Error &&
      ["ACCOUNT_CONNECTION_UNAVAILABLE", "CIRCLE_READ_CONNECTION"].includes(
        error.message,
      ))
  );
}

const nearbyIds = new Set<string>(
  [...DEMO_NEARBY_SERVICES, ...COMMERCIAL_NEARBY_SERVICES].map(
    (option) => option.id,
  ),
);
const activityValues = [
  "retail",
  "office",
  "restaurant",
  "clinic",
  "warehouse",
];
const intendedUseValues = ["office", "retail", "warehouse", "residential"];

export async function circleRpc<T>(
  request: CloudRequest,
  name: `vs_circle_${string}`,
  params = {},
): Promise<T> {
  const read = retryableReads.has(name);
  let response: Response;
  const invoke = () =>
    request(`/rest/v1/rpc/${name}`, {
      method: "POST",
      body: JSON.stringify(params),
      allowedStatus: [400, 409],
    });
  try {
    response = await invoke();
  } catch (error) {
    if (!read || !isCircleConnectionFailure(error)) throw error;
    try {
      response = await invoke();
    } catch (retryError) {
      if (isCircleConnectionFailure(retryError))
        throw new Error("CIRCLE_READ_CONNECTION");
      throw retryError;
    }
  }
  const body = await response.text();
  if (!response.ok) {
    let message: unknown;
    try {
      message = JSON.parse(body)?.message;
    } catch {}
    throw new Error(
      typeof message === "string" &&
        [
          "CIRCLE_COOPERATION_COOLDOWN",
          "CIRCLE_MEMBER_REQUEST_LIMIT",
          "CIRCLE_REQUEST_LIMIT",
          "CIRCLE_SOURCE_STATUS_CONFLICT",
          "CIRCLE_REVISION_CONFLICT",
          "CIRCLE_COVER_CLEANUP_RETRY",
        ].includes(message)
        ? message
        : "CIRCLE_ACTION_FAILED",
    );
  }
  return (body ? JSON.parse(body) : null) as T;
}

export type TrustCircle = { id: string; name: string; owner_id: string };

export function listTrustCircles(request: CloudRequest) {
  return circleRpc<TrustCircle[]>(request, "vs_circle_list");
}

export async function publishCircleProperty(
  request: CloudRequest,
  circleId: string,
  facts: NonNullable<ReturnType<typeof circlePropertyFacts>>,
  operationId: string,
) {
  const target = { p_circle: circleId, p_source: facts.core.id };
  const revision = await circleRpc<number>(
    request,
    "vs_circle_my_publication",
    target,
  );
  await circleRpc(request, "vs_circle_publish", {
    ...target,
    p_facts: facts,
    p_expected: revision,
    p_operation: operationId,
  });
}

/** Only the domain's matching projection is published. Never send the private record. */
export function circlePropertyFacts(property: Property) {
  if (!property?.core || !property.activeOffer) return null;
  const offer = property.activeOffer;
  const price =
    offer.transaction === "rent" ? offer.rentalPrice : offer.salePrice;
  if (
    !price ||
    price.currencyCode !== "KWD" ||
    property.marketingStatus === "sold" ||
    (offer.transaction === "rent" &&
      property.core.propertyType === "commercial_complex")
  )
    return null;
  const source = normalizeMyPropertyCandidate(property)?.property;
  if (!source) return null;
  const {
    core,
    activeOffer,
    marketingStatus,
    rentalAvailability,
    nearbyServices,
    areaSquareMeters,
    areaUnit,
  } = source;
  const details = { ...source.typeDetails } as Record<string, unknown>;
  // Matching may derive cross-type criteria; publication retains only schema-valid facts.
  for (const definition of PROPERTY_DETAIL_FIELD_DEFINITIONS) {
    if (!definition.appliesTo.includes(core.propertyType))
      delete details[definition.field];
  }
  // Free-form remarks are never included. Structured arrays use the same safe
  // fields as the domain validators, even for records from older clients.
  delete details.clarification;
  // The engine derives hasKitchen from kitchen specifications, but stored
  // apartment details accept that flag only for a Studio.
  if (
    core.propertyType === "apartment" &&
    details.apartmentSubtype !== "studio"
  )
    delete details.hasKitchen;
  if (core.propertyType === "other_built_property")
    details.clarification = "Other built property";
  for (const field of ["commercialActivity", "intendedUse", "clarification"]) {
    const value = details[field];
    if (
      field !== "clarification" &&
      !(
        field === "commercialActivity" ? activityValues : intendedUseValues
      ).includes(String(value))
    ) {
      delete details[field];
      continue;
    }
    if (typeof value === "string")
      details[field] = {
        value,
        privacy: { classification: "normal", disclosurePolicy: "normal" },
      };
  }
  for (const [field, keys] of [
    ["apartmentLayouts", ["apartmentCount", "bedrooms", "bathrooms"]],
    ["floorApartmentCounts", ["floorNumber", "apartmentCount"]],
  ] as const) {
    const rows = details[field];
    if (Array.isArray(rows))
      details[field] = rows.map((row) =>
        Object.fromEntries(keys.map((key) => [key, row[key]])),
      );
  }
  const facts: Property = {
    core,
    activeOffer,
    marketingStatus,
    rentalAvailability,
    areaSquareMeters,
    areaUnit,
    nearbyServices: nearbyServices
      ? [...new Set(nearbyServices.filter((id) => nearbyIds.has(id)))]
      : undefined,
    typeDetails: details as unknown as Property["typeDetails"],
  };
  return validateProperty(facts).ok ? facts : null;
}

export function circleRequestFacts(requirement: SeekerRequirement) {
  if (
    requirement.budget.currencyCode !== "KWD" ||
    (requirement.purpose === "rent" &&
      requirement.propertyType === "commercial_complex") ||
    !validateSeekerRequirement(requirement, { allowLegacyEmptyAreaScope: true })
      .ok
  )
    return null;
  const {
    id,
    propertyType,
    purpose,
    budget,
    preferredAreaIds,
    preferredAreaMode,
    unspecifiedFields,
    preferredNearbyServices,
    commercialActivity,
    commercialServices,
    preferredAmenities,
    preferredAmenityExclusions,
    catalogPreferences,
    floorUse,
    propertyUse,
    masterBedroomsMinimum,
    driverRoom,
    bedroomsMinimum,
    bathroomsMinimum,
    centralAC,
    kitchens,
  } = requirement;
  return {
    p_source: id,
    p_facts: {
      purpose,
      propertyType,
      budget: {
        currencyCode: budget.currencyCode,
        minimum: budget.minimum,
        maximum: budget.maximum,
      },
      preferredAreaIds: [...preferredAreaIds],
      preferredAreaMode:
        preferredAreaMode ??
        (preferredAreaIds.length ? "specific_areas" : "all_kuwait"),
      notes: "",
      unspecifiedFields,
      preferredNearbyServices: preferredNearbyServices?.filter((id) =>
        nearbyIds.has(id),
      ),
      commercialActivity:
        commercialActivity && activityValues.includes(commercialActivity)
          ? commercialActivity
          : undefined,
      commercialServices,
      preferredAmenities,
      preferredAmenityExclusions,
      catalogPreferences: catalogPreferences?.map((preference) => ({
        field: preference.field,
        kind: preference.kind,
        value: preference.value,
        ...(preference.kind === "number"
          ? { comparison: preference.comparison }
          : {}),
      })),
      floorUse,
      propertyUse,
      masterBedroomsMinimum,
      driverRoom,
      bedroomsMinimum,
      bathroomsMinimum,
      centralAC,
      kitchens,
      ...(purpose === "rent"
        ? {
            rentalPeriodId: requirement.rentalPeriodId,
            occupancy: requirement.occupancy,
            swimmingPool: requirement.swimmingPool,
            gym: requirement.gym,
            seaView: requirement.seaView,
          }
        : {}),
    },
  };
}

export async function setCircleRequirementMatching(
  request: CloudRequest,
  circleId: string,
  requirement: SeekerRequirement,
  enabled: boolean,
) {
  const facts = enabled
    ? circleRequestFacts(requirement)
    : { p_source: requirement.id, p_facts: null };
  if (!facts) throw new Error("CIRCLE_REQUEST_INVALID");
  await circleRpc(request, "vs_circle_request", {
    ...facts,
    p_circle: circleId,
    p_withdraw: !enabled,
  });
}
