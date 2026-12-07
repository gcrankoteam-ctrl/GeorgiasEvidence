import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../lib/api-core.mjs';
import {validateRecord} from '../lib/personal-records.mjs';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'anon',APPS_SCRIPT_URL:'https://example.org/bridge',BRIDGE_SECRET:'a'.repeat(40)};
const owner='georgia.cranko@gmail.com', worker='hannahgwarnesmith@gmail.com';
const userId='00000000-0000-4000-8000-000000000001',recordId='00000000-0000-4000-8000-000000000002';
const record={id:recordId,kind:'appointment',status:'review',title:'Physio',record_date:'2026-12-07',due_date:'2026-12-14',notes:'Purpose',outcome:'No change so far',link:'',effectiveness:'unknown'};
const request=(action,args=[])=>new Request('https://app.example/api/rpc',{method:'POST',headers:{Origin:'https://app.example',Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({action:'SUPPORT_APP_personal'+action,args})});
function mocked(email,confirmed=true,respond=()=>Response.json([])){
 const calls=[];
 const fetcher=async(url,options)=>{
   calls.push({url,options});
   if(url.endsWith('/auth/v1/user'))return Response.json({id:userId,email,email_confirmed_at:confirmed?'2026-11-01':null});
   if(url.includes('/rest/v1/support_personal_records'))return respond(url,options);
   throw Error('Unexpected request: '+url);
 };
 return {calls,fetcher};
}
test('workers cannot open, read, save, or delete private records',async()=>{
 for(const [action,args] of [['Access',[]],['List',[]],['Save',[record]],['Delete',[recordId]]]){
  const {calls,fetcher}=mocked(worker);
  const res=await handle(request(action,args),env,fetcher);
  assert.equal(res.status,403);assert.equal(calls.length,1);
 }
});
test('an unconfirmed owner account cannot read private records',async()=>{
 const {calls,fetcher}=mocked(owner,false);
 assert.equal((await handle(request('List'),env,fetcher)).status,403);assert.equal(calls.length,1);
});
test('verified owner has access without loading or changing Sheets',async()=>{
 const {calls,fetcher}=mocked(owner);
 const res=await handle(request('Access'),env,fetcher);
 assert.deepEqual((await res.json()).result,{allowed:true});assert.equal(calls.length,1);
});
test('owner can list records scoped to their authenticated user id',async()=>{
 const {calls,fetcher}=mocked(owner,true,()=>Response.json([record]));
 const res=await handle(request('List'),env,fetcher);
 assert.equal(res.status,200);assert.deepEqual((await res.json()).result.records,[record]);
 assert.match(calls[1].url,new RegExp('user_id=eq.'+userId));
 assert.equal(calls[1].options.headers.Authorization,'Bearer test');
});
test('owner can save an appointment rating, but cannot specify another user',async()=>{
 const {fetcher}=mocked(owner,true,(_url,options)=>{
  const payload=JSON.parse(options.body);assert.equal(payload.user_id,userId);assert.equal(payload.effectiveness,'partly');
  return Response.json([{...payload}]);
 });
 const res=await handle(request('Save',[{...record,user_id:'other',effectiveness:'partly'}]),env,fetcher);
 assert.equal(res.status,200);assert.equal((await res.json()).result.record.effectiveness,'partly');
});
test('invalid dates, amounts, links or ratings are rejected',()=>{
 assert.throws(()=>validateRecord({...record,record_date:'2026-02-31'}));
 assert.throws(()=>validateRecord({...record,link:'javascript:alert(1)'}));
 assert.throws(()=>validateRecord({...record,effectiveness:'invalid'}));
 assert.throws(()=>validateRecord({...record,kind:'finance',amount_cents:-1,direction:'expense'}));
 assert.equal(validateRecord({...record,kind:'finance',amount_cents:20000,direction:'expense'}).effectiveness,null);
});
test('missing database migration never claims successful access or saving',async()=>{
 const {fetcher}=mocked(owner,true,()=>new Response('{}',{status:404}));
 for(const [action,args] of [['List',[]],['Save',[record]]]){
  const res=await handle(request(action,args),env,fetcher);assert.equal(res.status,502);assert.match((await res.json()).error,/not been set up/);
 }
});
test('record deletion is scoped to the authenticated user and record',async()=>{
 const {calls,fetcher}=mocked(owner,true,()=>new Response(null,{status:204}));
 const res=await handle(request('Delete',[recordId]),env,fetcher);assert.equal(res.status,200);
 assert.match(calls[1].url,new RegExp('user_id=eq.'+userId+'&id=eq.'+recordId));
 assert.equal(calls[1].options.method,'DELETE');
});
