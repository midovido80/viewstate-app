import { validateSeekerRequirement } from "@workspace/property-domain";
import type { DemandFacts } from "./form.ts";
import type { DemandOffer } from "./offer.ts";

export const DEMAND_STATES = [
  "new",
  "reviewing",
  "offered",
  "interested",
  "closed",
  "cancelled",
] as const;
export type DemandState = (typeof DEMAND_STATES)[number];
export type DemandResponse = "interested" | "declined";

export interface DemandReply {
  readonly id: string;
  readonly message: string;
  readonly offer: DemandOffer | null;
  readonly response: DemandResponse | null;
  readonly created_at: string;
}
export interface DemandStatus {
  readonly id: string;
  readonly state: DemandState;
  readonly created_at: string;
  readonly updated_at: string;
  readonly replies: readonly DemandReply[];
}
export interface IncomingDemand extends DemandStatus {
  readonly customer_name: string;
  readonly phone: string;
  readonly facts: DemandFacts;
  readonly note: string;
  readonly claimed: boolean;
  readonly mine: boolean;
}

export function readDemandStatus(value: unknown): DemandStatus {
  const row = value as DemandStatus;
  if (
    !row ||
    typeof row.id !== "string" ||
    !DEMAND_STATES.includes(row.state) ||
    !Array.isArray(row.replies)
  )
    throw new Error("DEMAND_BAD_RESPONSE");
  return row;
}

export function readIncomingDemand(value: unknown): IncomingDemand {
  const row = readDemandStatus(value) as IncomingDemand;
  if (
    typeof row.customer_name !== "string" ||
    typeof row.phone !== "string" ||
    !validateSeekerRequirement({ ...row.facts, id: row.id }).ok
  )
    throw new Error("DEMAND_BAD_RESPONSE");
  return row;
}
