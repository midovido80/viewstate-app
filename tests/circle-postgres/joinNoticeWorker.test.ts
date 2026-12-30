import test from 'node:test';
import assert from 'node:assert/strict';
test('M5 worker sends explicit join request and approval text with their notification targets', async () => {
  let serve!: (request:Request)=>Promise<Response>;
  const original=globalThis.fetch;
  const sent:any[]=[];
  Object.defineProperty(globalThis,'Deno',{configurable:true,value:{env:{get:(key:string)=>({CIRCLE_WORKER_SECRET:'synthetic-secret',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-role'} as Record<string,string>)[key]},serve:(fn:typeof serve)=>{serve=fn;}}});
  globalThis.fetch=async(input,options)=>{
    const path=new URL(String(input)).pathname.split('/').at(-1);
    const body=JSON.parse(String(options?.body??'{}'));
    if(path==='vs_circle_notification_claim') return Response.json(['join_request','join_approved'].map((kind,i)=>({id:String(i),kind,token:'synthetic-token',attempt:1,ticket:null})));
    if(path==='vs_circle_push_notice_ids') return Response.json({'0':'request-notice','1':'approved-notice'});
    if(path==='vs_circle_push_member_names') return Response.json({});
    if(path==='send'){sent.push(body);return Response.json({data:{status:'ok',id:'synthetic-ticket'}});}
    return Response.json([]);
  };
  try{
    await import('../../supabase/functions/circle-match-worker/index.ts');
    const response=await serve(new Request('https://test.supabase.co/functions/v1/circle-match-worker',{method:'POST',headers:{Authorization:'Bearer synthetic-secret'}}));
    assert.equal(response.status,200);
    assert.equal(sent.length,2);
    assert.match(sent[0].body,/طلب انضمام/);
    assert.match(sent[1].body,/تمت الموافقة/);
    assert.deepEqual(sent.map(item=>item.data),[{kind:'trust-circle-join_request',noticeId:'request-notice'},{kind:'trust-circle-join_approved',noticeId:'approved-notice'}]);
  } finally {globalThis.fetch=original;Reflect.deleteProperty(globalThis,'Deno');}
});
