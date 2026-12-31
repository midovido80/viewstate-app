import test from 'node:test';
import assert from 'node:assert/strict';
import {circleFixture, asCircleUser} from './fixture.ts';
import {matchCircleSnapshot} from '../../supabase/functions/circle-match-worker/engine.ts';

const id=(n:number)=>`77777777-7777-4777-8777-${String(n).padStart(12,'0')}`;
const circle=id(100);
const requestFacts={propertyType:'apartment',purpose:'rent',notes:'',preferredAreaMode:'specific_areas',preferredAreaIds:['salmiya'],budget:{maximum:800,currencyCode:'KWD'},rentalPeriodId:'monthly',bedroomsMinimum:2,bathroomsMinimum:2};
const propertyFacts=(source:number)=>({core:{id:id(source),propertyType:'apartment',locationArea:{id:'salmiya'}},activeOffer:{id:id(source+1000),propertyCoreId:id(source),transaction:'rent',rentalPrice:{amount:600,currencyCode:'KWD'},rentalPeriodId:'monthly'},typeDetails:{propertyType:'apartment',apartmentSubtype:'standard_apartment',bedroomCount:3,bathroomCount:2},marketingStatus:'active',rentalAvailability:'available'});
async function setup(){
 const db=await circleFixture();
 const rpc=(user:number,name:string,args:unknown[]=[])=>asCircleUser(db,id(user),async tx=>{
  const call=`public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')})`;
  return (await tx.query<any>(name==='vs_circle_catalog'?`select coalesce(jsonb_agg(r),'[]'::jsonb) data from ${call} r`:`select ${call} data`,args)).rows[0].data;
 });
 for(let n=1;n<=4;n++)await db.query('insert into auth.users(id) values($1)',[id(n)]);
 await rpc(1,'vs_circle_create',[circle,'Safety fixture']);
 await db.query("insert into viewstate_circle.members(circle_id,user_id,state) values($1,$2,'active'),($1,$3,'active')",[circle,id(2),id(3)]);
 await rpc(1,'vs_circle_request',[circle,id(200),JSON.stringify(requestFacts)]);
 await rpc(2,'vs_circle_publish',[circle,id(300),0,id(400),JSON.stringify(propertyFacts(300)),false]);
 return {db,rpc};
}

test('privacy: an unmatched circle member gets a summary without any budget values',async()=>{
 const {db,rpc}=await setup();try{
  const other=await rpc(3,'vs_circle_matching_workspace',[circle]);
  assert.equal(JSON.stringify(other).includes('800'),false,'unmatched members must not receive private budgets');
  assert.equal(other.requests[0].facts.propertyType,'apartment');
  assert.equal((await rpc(1,'vs_circle_matching_workspace',[circle])).requests[0].facts.budget.maximum,800);
 }finally{await db.close();}
});

test('leave: a member can leave atomically without deleting private records or restoring old shares on rejoin',async()=>{
 const {db,rpc}=await setup();try{
  await rpc(2,'vs_circle_request',[circle,id(201),JSON.stringify(requestFacts)]);
  await rpc(2,'vs_circle_leave',[circle]);
  assert.equal((await db.query<any>('select state from viewstate_circle.members where circle_id=$1 and user_id=$2',[circle,id(2)])).rows[0].state,'revoked');
  assert.equal((await db.query<any>('select state from viewstate_circle.properties where publisher_id=$1',[id(2)])).rows[0].state,'withdrawn');
  assert.equal((await db.query<any>('select count(*)::int n from viewstate_circle.requests where owner_id=$1',[id(2)])).rows[0].n,0);
  await assert.rejects(rpc(2,'vs_circle_catalog',[circle]));
  await rpc(2,'vs_circle_leave',[circle]);
  await assert.rejects(rpc(1,'vs_circle_leave',[circle]),/CIRCLE_OWNER_TRANSFER_REQUIRED/);
  await rpc(1,'vs_circle_member',[circle,id(2),'invite']);
  await rpc(2,'vs_circle_accept',[circle]);
  assert.equal((await rpc(2,'vs_circle_catalog',[circle])).length,0);
 }finally{await db.close();}
});

test('block: content and direct table reads disappear mutually; new invitations are suppressed',async()=>{
 const {db,rpc}=await setup();try{
  assert.equal((await rpc(1,'vs_circle_catalog',[circle])).length,1);
  await rpc(1,'vs_circle_block',[circle,id(2)]);
  assert.equal((await rpc(1,'vs_circle_catalog',[circle])).length,0);
  assert.equal((await asCircleUser(db,id(1),tx=>tx.query('select * from viewstate_circle.properties'))).rows.length,0);
  assert.equal((await rpc(2,'vs_circle_matching_workspace',[circle])).requests.length,0);
  assert.equal((await rpc(1,'vs_circle_directory',[circle])).members.some((m:any)=>m.user_id===id(2)),false);
  assert.equal((await rpc(2,'vs_circle_directory',[circle])).members.some((m:any)=>m.user_id===id(1)),false);
  assert.equal((await rpc(1,'vs_circle_blocks')).length,1);
  await rpc(2,'vs_circle_leave',[circle]);
  await rpc(1,'vs_circle_member',[circle,id(2),'invite']);
  assert.equal((await db.query<any>('select state from viewstate_circle.members where circle_id=$1 and user_id=$2',[circle,id(2)])).rows[0].state,'revoked');
  await assert.rejects(rpc(4,'vs_circle_block',[circle,id(1)]));
  await rpc(1,'vs_circle_unblock',[id(2)]);
  assert.equal((await rpc(1,'vs_circle_blocks')).length,0);
  assert.equal((await rpc(1,'vs_circle_catalog',[circle])).length,0,'unblock never republishes withdrawn content');
 }finally{await db.close();}
});

test('report: successful submission has a durable private receipt and idempotent retry',async()=>{
 const {db,rpc}=await setup();try{
  const args=[circle,id(2),'spam','Synthetic abuse report; no customer data',id(500)];
  const receipt=await rpc(1,'vs_circle_report',args);
  assert.equal(receipt.status,'received');assert.ok(receipt.id);
  assert.equal((await rpc(1,'vs_circle_report',args)).id,receipt.id);
  const stored=(await db.query<any>('select * from viewstate_circle.moderation_reports')).rows;
  assert.equal(stored.length,1);assert.equal(stored[0].details,args[3]);
  assert.equal((await rpc(1,'vs_circle_my_reports')).length,1);
  assert.equal((await rpc(2,'vs_circle_my_reports')).length,0);
  await assert.rejects(asCircleUser(db,id(2),tx=>tx.query('select * from viewstate_circle.moderation_reports')));
  await assert.rejects(rpc(4,'vs_circle_report',args));
  await assert.rejects(rpc(1,'vs_circle_report',[circle,id(2),'other','x'.repeat(1001),id(501)]));
 }finally{await db.close();}
});

test('privacy: only the current matching publisher gets budget; source revision and block immediately revoke it',async()=>{
 const {db,rpc}=await setup();try{
  const request=(await db.query<any>('select id from viewstate_circle.requests')).rows[0].id;
  const property=(await db.query<any>('select id from viewstate_circle.properties')).rows[0].id;
  const revision=(await db.query<any>('select revision from viewstate_circle.circles where id=$1',[circle])).rows[0].revision;
  await db.query('select public.vs_circle_worker_commit($1,$2,$3::jsonb)',[circle,revision,JSON.stringify([{request_id:request,property_id:property,score:90}])]);
  const matched=await rpc(2,'vs_circle_matching_workspace',[circle]);
  assert.equal(matched.requests[0].facts.budget.maximum,800);
  const match=matched.matches[0].id;
  assert.equal((await rpc(2,'vs_circle_match_requirement',[circle,match])).budget.maximum,800);
  await rpc(1,'vs_circle_request',[circle,id(200),JSON.stringify({...requestFacts,budget:{maximum:900,currencyCode:'KWD'}})]);
  assert.equal((await rpc(2,'vs_circle_matching_workspace',[circle])).requests[0].facts.budget,undefined);
  assert.equal(await rpc(2,'vs_circle_match_requirement',[circle,match]),null);
 }finally{await db.close();}
});

test('block: all inbox versions and queued push suppress blocked senders',async()=>{
 const {db,rpc}=await setup();try{
  await db.query("insert into viewstate_circle.push_devices(token,user_id,updated_at) values('ExponentPushToken[synthetic123]',$1,now()-interval '1 minute')",[id(1)]);
  assert.ok((await rpc(1,'vs_circle_notification_inbox_v4')).entries.some((n:any)=>n.kind==='listing'));
  await rpc(1,'vs_circle_block',[circle,id(2)]);
  for(const version of ['', '_v2','_v3','_v4']) assert.equal((await rpc(1,'vs_circle_notification_inbox'+version)).entries.some((n:any)=>n.kind==='listing'),false);
  const claims=(await db.query<any>('select * from public.vs_circle_notification_claim()')).rows;
  assert.equal(claims.some((c:any)=>c.kind==='listing'),false);
 }finally{await db.close();}
});

test('matching never lets a blocked pair displace allowed property candidates',()=>{
 const result=matchCircleSnapshot({revision:1,properties:[{id:id(300),owner:id(2),facts:propertyFacts(300)},{id:id(301),owner:id(3),facts:propertyFacts(301)}],requests:[{id:id(200),owner:id(1),facts:requestFacts}],blockedPairs:[{a:id(1),b:id(2)}]} as any);
 assert.equal(result.some(r=>r.property_id===id(300)),false);
 assert.equal(result.some(r=>r.property_id===id(301)),true);
});
