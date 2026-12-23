import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_DEMAND_FORM,
  type DemandCustomerApi,
  type DemandForm,
  type DemandStatus,
  type DemandSubmission,
} from "@workspace/demand";
import { DemandRequests, isUnseen, type TextStorage } from "../src/requests";

const memory = (): TextStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => void data.set(key, value),
    removeItem: async (key) => void data.delete(key),
  };
};
const form: DemandForm = {
  ...EMPTY_DEMAND_FORM,
  purpose: "rent",
  kind: "apartment",
  areaIds: ["salmiya"],
  budgetTo: "450",
  name: " سارة ",
  phone: "50001234",
};

function setup() {
  const server = new Map<string, DemandStatus>();
  const sent: DemandSubmission[] = [];
  let dropAnswer = false;
  const api: DemandCustomerApi = {
    async submit(input) {
      sent.push(input);
      if (!server.has(input.id))
        server.set(input.id, { id: input.id, state: "new", created_at: "1", updated_at: "1", replies: [] });
      if (dropAnswer) throw new Error("offline");
      return server.get(input.id)!;
    },
    async status(key) {
      const row = server.get(key.id);
      if (!row) throw new Error("not found");
      return row;
    },
    async respond(key) {
      return server.get(key.id)!;
    },
    async cancel(key) {
      const row = { ...server.get(key.id)!, state: "cancelled" as const };
      server.set(key.id, row);
      return row;
    },
  };
  let serial = 0;
  const storage = memory();
  const secrets = memory();
  const requests = new DemandRequests(api, storage, secrets, {
    uuid: () => `id-${++serial}`,
    secret: () => `secret-${++serial}`,
  });
  return { api, server, sent, storage, secrets, requests, drop: (value: boolean) => (dropAnswer = value) };
}

test("a lost answer keeps the draft, and the retry is the same request", async () => {
  const s = setup();
  const draft = { ...(await s.requests.newDraft()), form };
  await s.requests.saveDraft(draft);
  s.drop(true);
  await assert.rejects(s.requests.send(draft));
  assert.deepEqual(await s.requests.loadDraft(), draft);
  assert.equal((await s.requests.list()).length, 0);
  s.drop(false);
  await s.requests.send((await s.requests.loadDraft())!);
  assert.equal(s.server.size, 1);
  assert.equal(s.sent[0].secret, s.sent[1].secret);
  assert.equal(s.sent[1].phone, "+96550001234");
  assert.equal(s.sent[1].name, "سارة");
  assert.equal(await s.requests.loadDraft(), null);
  assert.equal((await s.requests.list()).length, 1);
});

test("the secret is kept out of ordinary storage, and contact details fill the next request", async () => {
  const s = setup();
  await s.requests.send({ ...(await s.requests.newDraft()), form });
  assert.ok(![...s.storage.data.values()].some((value) => value.includes("secret-")));
  const next = await s.requests.newDraft();
  assert.equal(next.form.name, "سارة");
  assert.equal(next.form.kind, undefined);
  assert.notEqual(next.id, "id-1");
});

test("a reply shows as unseen until opened, and one failure does not hide it", async () => {
  const s = setup();
  const first = await s.requests.send({ ...(await s.requests.newDraft()), form });
  const second = await s.requests.send({ ...(await s.requests.newDraft()), form });
  s.server.delete(second.id);
  s.server.set(first.id, {
    ...first.status,
    state: "offered",
    updated_at: "2",
    replies: [{ id: "r", message: "x", offer: null, response: null, created_at: "2" }],
  });
  const result = await s.requests.refreshOpen();
  assert.equal(result.failed, true);
  assert.equal(isUnseen(result.items.find((item) => item.id === first.id)!), true);
  const seen = await s.requests.markSeen(first.id);
  assert.equal(isUnseen(seen.find((item) => item.id === first.id)!), false);
  const cancelled = await s.requests.cancel(first.id);
  assert.equal(cancelled.find((item) => item.id === first.id)!.status.state, "cancelled");
});
