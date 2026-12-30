import test from 'node:test';
import assert from 'node:assert/strict';
import {circleFixture,asCircleUser} from './fixture.ts';
test('L1 refreshing the same owner push device preserves notice eligibility; changing owner resets it', async () => {
  const db=await circleFixture();
  const a='88888888-8888-4888-8888-000000000001',b='88888888-8888-4888-8888-000000000002',token='ExpoPushToken[syntheticL100]';
  const register=(who:string,secret:string)=>asCircleUser(db,who,async tx=>{await tx.query('select public.vs_circle_prepare_push_device($1,$2)',[token,secret]);await tx.query('select public.vs_circle_register_push_device($1,$2)',[token,secret]);});
  try {
    await db.query('insert into auth.users(id) values($1),($2)',[a,b]);
    await register(a,'a'.repeat(64));
    await db.query("update viewstate_circle.push_devices set updated_at='2000-01-01' where token=$1",[token]);
    const before=(await db.query<any>('select updated_at::text as time from viewstate_circle.push_devices where token=$1',[token])).rows[0].time;
    await register(a,'a'.repeat(64));
    assert.equal((await db.query<any>('select updated_at::text as time from viewstate_circle.push_devices where token=$1',[token])).rows[0].time,before);
    await register(b,'b'.repeat(64));
    assert.notEqual((await db.query<any>('select updated_at::text as time from viewstate_circle.push_devices where token=$1',[token])).rows[0].time,before);
  } finally {await db.close();}
});
