import {
  EMPTY_DEMAND_FORM,
  buildDemandFacts,
  normalizeDemandPhone,
  type DemandCustomerApi,
  type DemandForm,
  type DemandKey,
  type DemandResponse,
  type DemandStatus,
} from "@workspace/demand";

export interface TextStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
export interface SavedRequest {
  readonly id: string;
  readonly form: DemandForm;
  readonly status: DemandStatus;
  /** Last update the customer has opened. */
  readonly seenAt: string;
}
export interface Draft {
  /** Fixed for the life of the draft, so a repeated send stays one request. */
  readonly id: string;
  readonly form: DemandForm;
  readonly step: number;
}

const REQUESTS = "@viewstate_demand_requests_v1";
const DRAFT = "@viewstate_demand_draft_v1";
const CONTACT = "@viewstate_demand_contact_v1";
const secretKey = (id: string) => `viewstate_demand_${id}`;

export const isUnseen = (request: SavedRequest) =>
  request.status.replies.length > 0 &&
  request.status.updated_at > request.seenAt &&
  request.status.state === "offered";

/** All device state for one customer. The secret lives in secure storage. */
export class DemandRequests {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly api: DemandCustomerApi,
    private readonly storage: TextStorage,
    private readonly secrets: TextStorage,
    private readonly random: { uuid(): string; secret(): string },
  ) {}

  private async read<T>(key: string, fallback: T): Promise<T> {
    const raw = await this.storage.getItem(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  /** List updates run one at a time so a refresh cannot undo a send. */
  private change(update: (items: SavedRequest[]) => SavedRequest[]) {
    const run = this.queue
      .catch(() => undefined)
      .then(async () => {
        const next = update(await this.list());
        await this.storage.setItem(REQUESTS, JSON.stringify(next));
        return next;
      });
    this.queue = run;
    return run;
  }
  private async key(id: string): Promise<DemandKey> {
    const secret = await this.secrets.getItem(secretKey(id));
    if (!secret) throw new Error("DEMAND_KEY_MISSING");
    return { id, secret };
  }

  list(): Promise<SavedRequest[]> {
    return this.read<SavedRequest[]>(REQUESTS, []);
  }
  loadDraft(): Promise<Draft | null> {
    return this.read<Draft | null>(DRAFT, null);
  }
  async newDraft(): Promise<Draft> {
    const contact = await this.read<{ name?: string; phone?: string }>(CONTACT, {});
    return {
      id: this.random.uuid(),
      step: 0,
      form: {
        ...EMPTY_DEMAND_FORM,
        name: contact.name ?? "",
        phone: contact.phone ?? "",
      },
    };
  }
  saveDraft(draft: Draft): Promise<void> {
    return this.storage.setItem(DRAFT, JSON.stringify(draft));
  }
  discardDraft(): Promise<void> {
    return this.storage.removeItem(DRAFT);
  }

  async send(draft: Draft): Promise<SavedRequest> {
    const { id, form } = draft;
    const phone = normalizeDemandPhone(form.phone);
    if (!phone) throw new Error("DEMAND_FORM_INCOMPLETE");
    const facts = buildDemandFacts(form);
    // The key is stored before sending: if the answer is lost, the request can
    // still be opened and the retry is recognised as the same one.
    let secret = await this.secrets.getItem(secretKey(id));
    if (!secret) {
      secret = this.random.secret();
      await this.secrets.setItem(secretKey(id), secret);
    }
    const status = await this.api.submit({
      id,
      secret,
      phone,
      facts,
      name: form.name.trim(),
      note: form.note.trim(),
    });
    const saved: SavedRequest = { id, form, status, seenAt: status.updated_at };
    await this.change((items) => [saved, ...items.filter((item) => item.id !== id)]);
    await this.discardDraft();
    await this.storage.setItem(
      CONTACT,
      JSON.stringify({ name: form.name.trim(), phone: form.phone.trim() }),
    );
    return saved;
  }

  private store(status: DemandStatus, seen: boolean) {
    return this.change((items) =>
      items.map((item) =>
        item.id === status.id
          ? { ...item, status, seenAt: seen ? status.updated_at : item.seenAt }
          : item,
      ),
    );
  }
  async refresh(id: string): Promise<SavedRequest[]> {
    return this.store(await this.api.status(await this.key(id)), false);
  }
  /** One unreachable request does not hide news about the others. */
  async refreshOpen(): Promise<{ items: SavedRequest[]; failed: boolean }> {
    const open = (await this.list()).filter(
      (item) => !["closed", "cancelled"].includes(item.status.state),
    );
    const results = await Promise.allSettled(open.map((item) => this.refresh(item.id)));
    return {
      items: await this.list(),
      failed: results.some((result) => result.status === "rejected"),
    };
  }
  markSeen(id: string): Promise<SavedRequest[]> {
    return this.change((items) =>
      items.map((item) =>
        item.id === id ? { ...item, seenAt: item.status.updated_at } : item,
      ),
    );
  }
  async respond(id: string, replyId: string, response: DemandResponse) {
    return this.store(
      await this.api.respond(await this.key(id), replyId, response),
      true,
    );
  }
  async cancel(id: string) {
    return this.store(await this.api.cancel(await this.key(id)), true);
  }
}
