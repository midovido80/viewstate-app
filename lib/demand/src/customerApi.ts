import { readDemandStatus, type DemandResponse, type DemandStatus } from "./contract.ts";
import type { DemandFacts } from "./form.ts";

/** Kept only on the customer's device; it is the key to their own request. */
export interface DemandKey {
  readonly id: string;
  readonly secret: string;
}
export interface DemandSubmission extends DemandKey {
  readonly name: string;
  readonly phone: string;
  readonly facts: DemandFacts;
  readonly note: string;
}
export interface DemandCustomerApi {
  submit(input: DemandSubmission): Promise<DemandStatus>;
  status(key: DemandKey): Promise<DemandStatus>;
  respond(key: DemandKey, replyId: string, response: DemandResponse): Promise<DemandStatus>;
  cancel(key: DemandKey): Promise<DemandStatus>;
}
export type DemandErrorCode = "offline" | "limit" | "not_found" | "finished" | "failed";
export class DemandError extends Error {
  readonly code: DemandErrorCode;
  constructor(code: DemandErrorCode) {
    super(`DEMAND_${code}`);
    this.code = code;
  }
}

const serverCodes: Record<string, DemandErrorCode> = {
  DEMAND_LIMIT: "limit",
  DEMAND_NOT_FOUND: "not_found",
  DEMAND_FINISHED: "finished",
};

/** Public requests: only the publishable key travels, never an account token. */
export function createDemandCustomerApi(
  config: { url: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
  timeoutMs = 15000,
): DemandCustomerApi {
  const call = async (name: string, params: object) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    let body: unknown;
    try {
      response = await fetcher(
        `${config.url.replace(/\/$/, "")}/rest/v1/rpc/${name}`,
        {
          method: "POST",
          headers: {
            apikey: config.publishableKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(params),
          signal: controller.signal,
        },
      );
      body = await response.json().catch(() => null);
    } catch {
      throw new DemandError("offline");
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok)
      throw new DemandError(
        serverCodes[String((body as { message?: unknown } | null)?.message)] ??
          (response.status >= 500 || response.status === 429 ? "offline" : "failed"),
      );
    return readDemandStatus(body);
  };
  return {
    submit: (input) =>
      call("vs_demand_submit", {
        p_id: input.id,
        p_secret: input.secret,
        p_name: input.name,
        p_phone: input.phone,
        p_facts: input.facts,
        p_note: input.note,
      }),
    status: (key) =>
      call("vs_demand_status", { p_id: key.id, p_secret: key.secret }),
    respond: (key, replyId, response) =>
      call("vs_demand_respond", {
        p_id: key.id,
        p_secret: key.secret,
        p_reply: replyId,
        p_response: response,
      }),
    cancel: (key) =>
      call("vs_demand_cancel", { p_id: key.id, p_secret: key.secret }),
  };
}
