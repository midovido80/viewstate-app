import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_DEMAND_FORM, buildDemandFacts, offerFromProperty, type IncomingDemand } from '@workspace/demand';
import type { Property, SeekerRequirement } from '@workspace/property-domain';
import { BrokerInitiatedMatching } from '../services/brokerInitiatedMatching';
import { claimDemand, demandAccess, demandInbox, replyToDemand, saveDemandLocally } from '../services/demandRequests';
import { MyPropertiesMatchingSource } from '../services/myPropertiesMatchingSource';
import { enrichPersonIdentity, type Person } from '../services/people';
import type { CloudRequest } from '../services/workspaceCloud';

const id = '11111111-1111-4111-8111-111111111111';
const demand: IncomingDemand = {
  id, state: 'new', created_at: '1', updated_at: '1', replies: [], customer_name: 'سارة', phone: '+96550001234',
  note: 'قريب من المدرسة', claimed: false, mine: false,
  facts: buildDemandFacts({ ...EMPTY_DEMAND_FORM, purpose: 'rent', kind: 'apartment', areaIds: ['salmiya'], budgetTo: '450', bedrooms: 2, occupancy: 'women' }),
};
function memoryStore(people: Person[] = []) {
  const requirements = new Map<string, SeekerRequirement>();
  return {
    people, requirements,
    getRequirement: async (key: string) => requirements.get(key) ?? null,
    saveRequirement: async (value: SeekerRequirement) => void requirements.set(value.id, value),
    savePerson: async (person: Person) => {
      const index = people.findIndex(item => item.normalizedPhone === person.normalizedPhone);
      if (index < 0) { people.push(person); return person; }
      return people[index] = enrichPersonIdentity(people[index], person);
    },
  };
}
const answer = (status: number, body: unknown, seen: unknown[] = []): CloudRequest => async (path, options) => {
  seen.push([path, JSON.parse(String(options?.body))]);
  return new Response(JSON.stringify(body), { status });
};

test('a taken request is saved once, unchanged, and ViewState matching finds its property', async () => {
  const store = memoryStore();
  let serial = 0;
  const newId = () => `person-${++serial}`;
  const saved = await saveDemandLocally(store, demand, newId);
  assert.equal(saved.id, id);
  assert.equal(saved.seekerId, 'person-1');
  assert.equal(saved.notes, 'طلب من ديماند: قريب من المدرسة');
  const { id: _id, seekerId: _seeker, notes: _notes, ...facts } = saved;
  const { notes: _empty, ...expected } = demand.facts;
  assert.deepEqual(facts, expected);

  store.requirements.set(id, { ...saved, bedroomsMinimum: 3 });
  assert.equal((await saveDemandLocally(store, demand, newId)).bedroomsMinimum, 3, 'team edits survive reopening');
  assert.equal(store.people.length, 1);

  store.requirements.set(id, saved);
  const property = {
    core: { id: 'home', propertyType: 'apartment', locationArea: { id: 'salmiya' } },
    activeOffer: { id: 'o', propertyCoreId: 'home', transaction: 'rent', rentalPrice: { amount: 420, currencyCode: 'KWD' }, rentalPeriodId: 'monthly' },
    typeDetails: { propertyType: 'apartment', apartmentSubtype: 'standard_apartment', bedroomCount: 2, bathroomCount: 1, occupancy: 'women' },
  } as unknown as Property;
  const run = await new BrokerInitiatedMatching(store, new MyPropertiesMatchingSource({ getProperties: async () => [property] })).runForRequirement(id);
  assert.deepEqual(run.matches.map(item => item.propertyId), ['home']);
  assert.equal(offerFromProperty(property).priceAmount, 420);
});

test('a known phone keeps the saved name and becomes the owner of the request', async () => {
  const store = memoryStore([{ id: 'known', classifications: ['owner'], name: 'أم خالد', displayPhone: '50001234', normalizedPhone: '+96550001234', notes: 'مهم' }]);
  const saved = await saveDemandLocally(store, demand, () => 'new');
  assert.equal(saved.seekerId, 'known');
  assert.deepEqual(store.people[0], { id: 'known', classifications: ['owner', 'rent_seeker'], name: 'أم خالد', displayPhone: '50001234', normalizedPhone: '+96550001234', notes: 'مهم' });
});

test('access is off unless the server clearly allows it, and errors keep their meaning', async () => {
  assert.deepEqual(await demandAccess(answer(200, { operator: true, waiting: 2 })), { operator: true, waiting: 2 });
  assert.equal((await demandAccess(answer(404, { message: 'missing' }))).operator, false);
  assert.equal((await demandAccess(async () => { throw new TypeError('offline'); })).operator, false);
  await assert.rejects(claimDemand(answer(400, { message: 'DEMAND_ALREADY_CLAIMED' }), id), /DEMAND_ALREADY_CLAIMED/);
  await assert.rejects(claimDemand(answer(500, { message: 'internal detail' }), id), /^Error: DEMAND_FAILED$/);
});

test('one unreadable request does not hide the others, and a reply keeps its retry id', async () => {
  const inbox = await demandInbox(answer(200, [demand, { ...demand, facts: { purpose: 'rent' } }]));
  assert.deepEqual([inbox.items.length, inbox.unreadable], [1, 1]);
  const seen: unknown[] = [];
  await replyToDemand(answer(200, demand, seen), id, 'reply-1', 'مرحبا', null);
  assert.deepEqual(seen, [['/rest/v1/rpc/vs_demand_reply', { p_id: id, p_reply: 'reply-1', p_message: 'مرحبا', p_offer: null }]]);
});
