import test from 'node:test';
import assert from 'node:assert/strict';
import {createCircleReportSender,visibleSharedRequirement} from '../services/circleMemberSafety';
const a='77777777-7777-4777-8777-000000000001',b='77777777-7777-4777-8777-000000000002',op='77777777-7777-4777-8777-000000000003';
const input={circle:a,user:b,category:'spam',details:'Synthetic report'};
function disk(){const values=new Map<string,string>();return {getItem:async(k:string)=>values.get(k)??null,setItem:async(k:string,v:string)=>{values.set(k,v);},removeItem:async(k:string)=>{values.delete(k);}};}
test('a lost report reply is retried with its durable operation ID after reopening',async()=>{
 const storage=disk(),operations=new Set<string>();let calls=0,newIds=0;
 const request=async(_path:string,options:any)=>{const body=JSON.parse(options.body);operations.add(body.p_operation);if(++calls===1)throw new TypeError('lost reply after commit');return Response.json({id:op,status:'received'});};
 await assert.rejects(createCircleReportSender(request,storage,()=>{newIds++;return op;}).send(input));
 assert.deepEqual(await createCircleReportSender(request,storage,()=>{newIds++;return b;}).send(input),{id:op,status:'received'});
 assert.equal(newIds,1);assert.equal(operations.size,1);
});
test('a report cannot be sent before the retry evidence is saved, or acknowledged without a valid server receipt',async()=>{
 let calls=0;const request=async()=>{calls++;return Response.json({status:'received'});};
 await assert.rejects(createCircleReportSender(request,{...disk(),setItem:async()=>{throw Error('storage full');}},()=>op).send(input));
 assert.equal(calls,0);
 await assert.rejects(createCircleReportSender(request,disk(),()=>op).send(input),/REPORT_RECEIPT_INVALID/);
});
test('a hidden-budget summary cannot become a detailed request even if stale facts contain a budget',()=>{
 const facts={propertyType:'apartment',purpose:'rent',budget:{maximum:800,currencyCode:'KWD'},preferredAreaIds:['salmiya'],rentalPeriodId:'monthly',bedroomsMinimum:2,bathroomsMinimum:2};
 assert.equal(visibleSharedRequirement({id:a,budget_visible:false,facts}),null);
 assert.equal((visibleSharedRequirement({id:a,budget_visible:true,facts}) as any).budget.maximum,800);
});
