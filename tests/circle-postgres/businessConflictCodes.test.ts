import test from 'node:test';
import assert from 'node:assert/strict';
import {circleFixture} from './fixture.ts';
test('H4 circle business conflicts never use PostgreSQL serialization retry codes', async () => {
  const db = await circleFixture();
  try {
    const result = await db.query<{count: number}>(`select count(*)::int as count from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('public','viewstate_circle') and p.prosrc like '%40001%'`);
    assert.equal(result.rows[0].count, 0);
  } finally {await db.close();}
});
