import test from 'node:test';
import assert from 'node:assert/strict';
import { circleFixture, asCircleUser } from './fixture.ts';

const id = (n: number) => `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`;
test('H1 syncing an edited private requirement refreshes only its enabled circle projections', async () => {
  const db = await circleFixture();
  const rpc = (user: number, name: string, args: unknown[]) => asCircleUser(db, id(user), tx =>
    tx.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')})`, args));
  const facts = {
    purpose: 'rent', propertyType: 'apartment', preferredAreaIds: ['salmiya'],
    preferredAreaMode: 'specific_areas', budget: { maximum: 300, currencyCode: 'KWD' },
    rentalPeriodId: 'monthly', notes: '',
  };
  let revision = 0;
  const sync = (records: unknown) => rpc(1, 'commit_account_workspace', [revision++, JSON.stringify({version: 1, records})]);
  const rows = async () => (await db.query<any>('select circle_id,owner_id,facts,revision from viewstate_circle.requests order by circle_id,owner_id')).rows;
  try {
    await db.query('insert into auth.users(id) values($1),($2)', [id(1), id(2)]);
    for (const c of [100, 101, 102]) {
      await rpc(1, 'vs_circle_create', [id(c), 'Synthetic request refresh']);
    }
    await db.query("insert into viewstate_circle.members(circle_id,user_id,state) values($1,$2,'active')", [id(100), id(2)]);
    const original = { ...facts, id: id(200), seekerId: 'PRIVATE_PERSON', notes: 'PRIVATE_SENTINEL' };
    await sync({['requirement/' + id(200)]: original});
    for (const c of [100, 101]) await rpc(1, 'vs_circle_request', [id(c), id(200), JSON.stringify(facts)]);
    await rpc(2, 'vs_circle_request', [id(100), id(200), JSON.stringify(facts)]);
    const edited = {...original, budget: {maximum: 900, currencyCode: 'KWD'}, preferredAreaIds: ['hawally']};
    const circleRevision = (await db.query<any>('select revision from viewstate_circle.circles where id=$1', [id(100)])).rows[0].revision;
    await sync({['requirement/' + id(200)]: edited});
    assert.ok((await db.query<any>('select revision from viewstate_circle.circles where id=$1', [id(100)])).rows[0].revision > circleRevision, 'refresh schedules fresh matching');
    let current = await rows();
    assert.equal(current.length, 3, 'sync does not enable matching in another circle');
    for (const row of current.filter(r => r.owner_id === id(1))) {
      assert.equal(row.facts.budget.maximum, 900);
      assert.deepEqual(row.facts.preferredAreaIds, ['hawally']);
      assert.equal(row.revision, 2);
      assert.doesNotMatch(JSON.stringify(row.facts), /PRIVATE|seekerId/);
    }
    assert.equal(current.find(r => r.owner_id === id(2)).facts.budget.maximum, 300, 'another owner is untouched');
    await sync({['requirement/' + id(200)]: {...edited, notes: 'PRIVATE_CHANGED'}});
    assert.ok((await rows()).filter(r => r.owner_id === id(1)).every(r => r.revision === 2), 'private edits do not invalidate matches');
    await rpc(1, 'vs_circle_request', [id(101), id(200), null, true]);
    await sync({['requirement/' + id(200)]: {...edited, budget: {maximum: 1000, currencyCode: 'KWD'}}});
    current = await rows();
    assert.equal(current.filter(r => r.owner_id === id(1)).length, 1, 'withdrawn matching stays off');
    assert.equal(current.find(r => r.owner_id === id(1)).facts.budget.maximum, 1000);
    await sync({});
    assert.ok((await rows()).every(r => r.owner_id !== id(1)), 'deleted requirements are withdrawn');
    await rpc(1, 'vs_circle_request', [id(100), id(200), JSON.stringify(facts)]);
    await sync({['requirement/' + id(200)]: {...edited, budget: {maximum: -1, currencyCode: 'KWD'}}});
    assert.ok((await rows()).every(r => r.owner_id !== id(1)), 'invalid criteria cannot leave stale matching active');
    assert.equal((await rows()).length, 1, 'other owner remains untouched after invalid input');
    const commercial = {...facts, id: id(201), propertyType: 'office', commercialActivity: 'PRIVATE_CUSTOM_ACTIVITY', preferredNearbyServices: ['mosque', 'PRIVATE_CUSTOM_SERVICE']};
    const projection = (await db.query<any>('select viewstate_circle.workspace_request_facts($1::jsonb) as facts', [JSON.stringify(commercial)])).rows[0].facts;
    assert.ok(projection, 'custom private activity does not disable otherwise valid criteria');
    assert.equal(projection.commercialActivity, undefined);
    assert.deepEqual(projection.preferredNearbyServices, ['mosque']);
  } finally { await db.close(); }
});
