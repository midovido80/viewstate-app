import { readIncomingDemand, type DemandOffer, type IncomingDemand } from '@workspace/demand';
import type { SeekerRequirement } from '@workspace/property-domain';
import { createPerson, type Person } from '@/services/people';
import type { CloudRequest } from '@/services/workspaceCloud';

const knownErrors = new Set([
  'DEMAND_ALREADY_CLAIMED', 'DEMAND_CLAIM_REQUIRED', 'DEMAND_FINISHED', 'DEMAND_NOT_FOUND', 'DEMAND_INVALID',
]);
async function demandRpc(request: CloudRequest, name: string, params: object = {}): Promise<unknown> {
  const response = await request(`/rest/v1/rpc/${name}`, {
    method: 'POST', body: JSON.stringify(params), allowedStatus: [400, 403, 404, 500],
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (body as { message?: unknown } | null)?.message;
    throw new Error(typeof message === 'string' && knownErrors.has(message) ? message : 'DEMAND_FAILED');
  }
  return body;
}

export interface DemandAccess { readonly operator: boolean; readonly waiting: number }
/** Anything but a clear yes, including a server without this feature, hides the entry. */
export async function demandAccess(request: CloudRequest): Promise<DemandAccess> {
  try {
    const value = await demandRpc(request, 'vs_demand_access') as DemandAccess | null;
    return { operator: value?.operator === true, waiting: Number(value?.waiting) || 0 };
  } catch {
    return { operator: false, waiting: 0 };
  }
}
/** One unreadable request must not hide the rest; the count is shown instead. */
export async function demandInbox(request: CloudRequest): Promise<{ items: IncomingDemand[]; unreadable: number }> {
  const rows = await demandRpc(request, 'vs_demand_inbox');
  if (!Array.isArray(rows)) throw new Error('DEMAND_FAILED');
  const items = rows.flatMap(row => { try { return [readIncomingDemand(row)]; } catch { return []; } });
  return { items, unreadable: rows.length - items.length };
}
export const claimDemand = async (request: CloudRequest, id: string) =>
  readIncomingDemand(await demandRpc(request, 'vs_demand_claim', { p_id: id }));
export const closeDemand = async (request: CloudRequest, id: string) =>
  readIncomingDemand(await demandRpc(request, 'vs_demand_close', { p_id: id }));
/** Reuse replyId when retrying, so the customer never receives the same answer twice. */
export const replyToDemand = async (request: CloudRequest, id: string, replyId: string, message: string, offer: DemandOffer | null) =>
  readIncomingDemand(await demandRpc(request, 'vs_demand_reply', { p_id: id, p_reply: replyId, p_message: message, p_offer: offer }));

export interface DemandStore {
  getRequirement(id: string): Promise<SeekerRequirement | null>;
  saveRequirement(requirement: SeekerRequirement): Promise<void>;
  savePerson(person: Person): Promise<Person>;
}
/**
 * Saves the customer's request as an ordinary ViewState request, unchanged, so
 * every existing matching screen works on it. Its id is the Demand id: opening
 * it again finds the saved copy, including any later edits by the team.
 */
export async function saveDemandLocally(store: DemandStore, demand: IncomingDemand, newId: () => string): Promise<SeekerRequirement> {
  const existing = await store.getRequirement(demand.id);
  if (existing) return existing;
  // The store merges by phone: a known customer keeps their name and notes.
  const person = await store.savePerson(createPerson({
    id: newId(),
    classifications: [demand.facts.purpose === 'buy' ? 'buy_seeker' : 'rent_seeker'],
    name: demand.customer_name,
    displayPhone: demand.phone,
    normalizedPhone: demand.phone,
  }));
  const requirement = {
    ...demand.facts, id: demand.id, seekerId: person.id,
    notes: ['طلب من ديماند', demand.note].filter(Boolean).join(': '),
  } as SeekerRequirement;
  await store.saveRequirement(requirement);
  return requirement;
}

export function demandErrorText(error: unknown, ar: boolean): string {
  const code = error instanceof Error ? error.message : '';
  if (code === 'DEMAND_ALREADY_CLAIMED') return ar ? 'زميل آخر استلم هذا الطلب.' : 'A colleague already took this request.';
  if (code === 'DEMAND_FINISHED') return ar ? 'هذا الطلب مغلق أو ألغاه الزبون.' : 'This request is closed or was cancelled by the customer.';
  return ar ? 'لم يكتمل الإجراء. تأكد من الإنترنت وحاول مرة ثانية.' : 'Could not finish. Check your connection and try again.';
}
