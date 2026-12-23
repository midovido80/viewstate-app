import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  offerFromProperty,
  offerMessage,
  type DemandCustomerApi,
  type DemandStatus,
  type DemandSubmission,
  type IncomingDemand,
} from "@workspace/demand";
import {
  evaluateMatch,
  rankMatchResults,
  type MatchResult,
  type Property,
  type SeekerRequirement,
} from "@workspace/property-domain";
import { areaName } from "../areas";

/** Trial only: an on-device stand-in for the server and the ViewState team.
 * Matching below is ViewState's real engine, on sample properties. */
const rows = new Map<string, IncomingDemand>();
const listeners = new Set<() => void>();
let snapshot: IncomingDemand[] = [];
const STORE = "@viewstate_demand_demo_server_v1";
const show = () => {
  snapshot = [...rows.values()].reverse();
  listeners.forEach((listener) => listener());
};
const changed = () => {
  show();
  void AsyncStorage.setItem(STORE, JSON.stringify([...rows.values()])).catch(() => undefined);
};
/** Reloading the trial must not lose the requests already sent in it. */
const restored = AsyncStorage.getItem(STORE)
  .then((raw) => {
    for (const row of JSON.parse(raw ?? "[]") as IncomingDemand[])
      if (!rows.has(row.id)) rows.set(row.id, row);
    show();
  })
  .catch(() => undefined);
export const subscribeDemo = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const demoInbox = () => snapshot;

const now = () => new Date().toISOString();
function patch(id: string, change: Partial<IncomingDemand>): DemandStatus {
  const row = rows.get(id);
  if (!row) throw new Error("DEMAND_NOT_FOUND");
  const next = { ...row, ...change, updated_at: now() };
  rows.set(id, next);
  changed();
  return next;
}
const wait = async () => {
  await restored;
  await new Promise((resolve) => setTimeout(resolve, 450));
};

export const demoApi: DemandCustomerApi = {
  async submit(input: DemandSubmission) {
    await wait();
    const at = now();
    rows.set(input.id, {
      id: input.id,
      state: "new",
      created_at: at,
      updated_at: at,
      replies: [],
      customer_name: input.name,
      phone: input.phone,
      facts: input.facts,
      note: input.note,
      claimed: false,
      mine: false,
    });
    changed();
    return rows.get(input.id)!;
  },
  async status(key) {
    await restored;
    const row = rows.get(key.id);
    if (!row) throw new Error("DEMAND_NOT_FOUND");
    return row;
  },
  async respond(key, replyId, response) {
    await wait();
    const row = rows.get(key.id)!;
    return patch(key.id, {
      state: response === "interested" ? "interested" : "reviewing",
      replies: row.replies.map((reply) =>
        reply.id === replyId ? { ...reply, response } : reply,
      ),
    });
  },
  async cancel(key) {
    await restored;
    return patch(key.id, { state: "cancelled" });
  },
};

export const demoClaim = (id: string) =>
  patch(id, { state: "reviewing", claimed: true, mine: true });

function sample(
  requirement: SeekerRequirement,
  id: string,
  areaId: string,
  price: number,
  extraBedrooms: number,
): Property {
  const wanted = Object.fromEntries(
    (requirement.catalogPreferences ?? []).map((item) => [item.field, item.value]),
  );
  const rent = requirement.purpose === "rent" ? requirement : undefined;
  const amenities = Object.fromEntries(
    (requirement.preferredAmenities ?? []).map((item) => [
      {
        elevator: "hasElevator",
        balcony: "hasBalcony",
        maid_room: "hasMaidRoom",
        garden: "hasGarden",
      }[item as string] ?? item,
      true,
    ]),
  );
  const bedrooms = requirement.bedroomsMinimum
    ? Math.max(1, requirement.bedroomsMinimum + extraBedrooms)
    : undefined;
  return {
    core: { id, propertyType: requirement.propertyType, locationArea: { id: areaId } },
    activeOffer: rent
      ? {
          id: `${id}-offer`,
          propertyCoreId: id,
          transaction: "rent",
          rentalPrice: { amount: price, currencyCode: "KWD" },
          rentalPeriodId: rent.rentalPeriodId ?? "monthly",
        }
      : {
          id: `${id}-offer`,
          propertyCoreId: id,
          transaction: "sale",
          salePrice: { amount: price, currencyCode: "KWD" },
        },
    typeDetails: {
      propertyType: requirement.propertyType,
      ...wanted,
      ...amenities,
      ...(requirement.floorUse ? { floorUse: requirement.floorUse } : {}),
      ...(bedrooms ? { bedroomCount: bedrooms } : {}),
      ...(requirement.bathroomsMinimum
        ? { bathroomCount: requirement.bathroomsMinimum }
        : {}),
      ...(rent?.occupancy ? { occupancy: rent.occupancy } : {}),
      ...(requirement.centralAC ? { hasCentralAC: true } : {}),
      ...(requirement.driverRoom ? { driverRoom: true } : {}),
      ...(requirement.commercialActivity
        ? { commercialActivity: requirement.commercialActivity }
        : {}),
    },
  } as unknown as Property;
}

export interface DemoMatch {
  readonly property: Property;
  readonly result: MatchResult;
}
export function demoMatches(row: IncomingDemand): DemoMatch[] {
  const requirement = { ...row.facts, id: row.id } as SeekerRequirement;
  const top =
    requirement.budget.maximum ?? (requirement.purpose === "rent" ? 600 : 300000);
  const round = (value: number) => {
    const step = value > 5000 ? 1000 : 5;
    return Math.round(value / step) * step;
  };
  const wanted = requirement.preferredAreaIds;
  const properties = [
    sample(requirement, "sample-1", wanted[0] ?? "salmiya", round(top * 0.94), 0),
    sample(requirement, "sample-2", wanted[1] ?? wanted[0] ?? "hawalli", round(top * 1.05), 0),
    sample(requirement, "sample-3", wanted[0] ?? "salmiya", round(top * 1.6), 1),
  ];
  const byId = new Map(properties.map((item) => [item.core.id, item]));
  return rankMatchResults(
    properties.map((property) => evaluateMatch(requirement, { property })),
  )
    .filter((result) => result.eligible && result.category !== "excluded")
    .map((result) => ({ result, property: byId.get(result.propertyId)! }));
}

export function demoReply(row: IncomingDemand, property: Property) {
  const offer = offerFromProperty(property);
  patch(row.id, {
    state: "offered",
    replies: [
      {
        id: `${row.id}-${property.core.id}-${row.replies.length}`,
        message: offerMessage(row.customer_name, offer, areaName),
        offer,
        response: null,
        created_at: now(),
      },
      ...row.replies,
    ],
  });
}
