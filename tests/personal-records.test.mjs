import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../lib/api-core.mjs';
import {validateRecord} from '../lib/personal-records.mjs';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'anon',SUPABASE_CACHE_KEY:'server-key',APPS_SCRIPT_URL:'https://example.org/bridge',BRIDGE_SECRET:'a'.repeat(40)};
const owner='georgia.cranko@gmail.com', worker='hannahgwarnesmith@gmail.com';
const userId='00000000-0000-4000-8000-000000000001',recordId='00000000-0000-4000-8000-000000000002';
const record={id:recordId,kind:'appointment',status:'review',title:'Physio',record_date:'2026-12-07',due_date:'2026-12-14',notes:'Purpose',outcome:'No change so far',link:'',effectiveness:'unknown'};
const request=(action,args=[],token='verified-finance-token')=>new Request('https://app.example/api/rpc',{method:'POST',headers:{Origin:'https://app.example',Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({action:'SUPPORT_APP_personal'+action,args:action==='Access'?args:[token,...args]})});
function mocked(email,confirmed=true,respond=()=>Response.json([]),financeApproved=true){
 const calls=[];
 const fetcher=async(url,options)=>{
   calls.push({url,options});
   if(url.endsWith('/auth/v1/user'))return Response.json({id:userId,email,email_confirmed_at:confirmed?'2026-11-01':null});
   if(url===env.APPS_SCRIPT_URL){assert.equal(JSON.parse(JSON.parse(options.body).payload).action,'SUPPORT_APP_financeKeepAlive');return Response.json(financeApproved?{ok:true,result:{}}:{ok:false,error:'Locked'});}
   if(url.includes('/rest/v1/support_personal_records'))return respond(url,options);
   throw Error('Unexpected request: '+url);
 };
 return {calls,fetcher};
}
test('workers cannot open, read, save, or delete private records',async()=>{
 for(const [action,args] of [['Access',[]],['List',[]],['Save',[record]],['SaveBatch',[[record]]],['Delete',[recordId]]]){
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
 assert.match(calls[2].url,new RegExp('user_id=eq.'+userId));
 assert.equal(calls[2].options.headers.Authorization,'Bearer server-key');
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
 assert.match(calls[2].url,new RegExp('user_id=eq.'+userId+'&id=eq.'+recordId));
 assert.equal(calls[2].options.method,'DELETE');
});

test('all private operations require a valid finance password session',async()=>{
 for(const [action,args] of [['List',[]],['Save',[record]],['SaveBatch',[[record]]],['Delete',[recordId]]]){
  const missing=mocked(owner);const res=await handle(request(action,args,''),env,missing.fetcher);
  assert.equal(res.status,403);assert.equal(missing.calls.length,1);
  const expired=mocked(owner,true,()=>Response.json([]),false);
  const res2=await handle(request(action,args,'expired'),env,expired.fetcher);
  assert.equal(res2.status,403);assert.equal(expired.calls.length,2);
 }
});
test('personal check-in writes all valid records together using owner scope',async()=>{
 const goal={...record,id:'00000000-0000-4000-8000-000000000003',kind:'goal',title:'Goal',effectiveness:null};
 const {calls,fetcher}=mocked(owner,true,(_url,options)=>{
  const payload=JSON.parse(options.body);
  assert.equal(payload.length,2);assert.ok(payload.every(r=>r.user_id===userId));
  assert.equal(payload[0].effectiveness,'unknown');assert.equal(payload[1].effectiveness,null);
  return Response.json(payload);
 });
 const res=await handle(request('SaveBatch',[[record,goal]]),env,fetcher);
 assert.equal(res.status,200);assert.equal((await res.json()).result.records.length,2);
 assert.equal(calls.filter(c=>c.url.includes('/rest/v1/support_personal_records')).length,1);
});
test('invalid or duplicated rows are rejected before any batch write',async()=>{
 for(const batch of [[record,record],[record,{...record,id:'00000000-0000-4000-8000-000000000003',title:''}],[]]){
  const {calls,fetcher}=mocked(owner);
  const res=await handle(request('SaveBatch',[batch]),env,fetcher);
  assert.equal(res.status,502);assert.equal(calls.length,2);
 }
});
test('server-only storage credentials are required',async()=>{
 const {calls,fetcher}=mocked(owner);
 const res=await handle(request('List'),{...env,SUPABASE_CACHE_KEY:''},fetcher);
 assert.equal(res.status,502);assert.equal(calls.length,2);
});

test('the combined form creates only the sections supplied with stable identifiers',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const part=source.slice(source.indexOf('  function checkinRecords(r){'),source.indexOf('  function editMarkup(){'));
 const build=runInNewContext(part+';checkinRecords');
 const ids={evidence:'e',goal:'g',risk:'r',appointment:'a',finance:'f',admin:'d'};
 const entry={ids,record_date:'2026-12-07',daily_rating:'worse',daily_support:'Help with communication',appointment_title:'Appointment',appointment_effect:'partly',goal_title:'Writing',risk_notes:'Fatigue',finance_title:'Medication',finance_direction:'expense',finance_amount:'12.50',finance_status:'done',admin_title:'Follow up'};
 const results=build(entry);assert.equal(results.length,6);
 assert.deepEqual(Array.from(results,r=>r.id),['e','a','g','r','f','d']);
 assert.equal(results.find(r=>r.kind==='finance').amount_cents,1250);
 assert.equal(results.find(r=>r.kind==='appointment').effectiveness,'partly');
 assert.match(results.find(r=>r.kind==='evidence').notes,/Help with communication/);
 assert.equal(build({ids,record_date:entry.record_date,risk_notes:'Concern'}).length,1);
 assert.throws(()=>build({ids,record_date:entry.record_date}));
 assert.throws(()=>build({ids,record_date:entry.record_date,finance_title:'Incomplete'}));
});
test('the single page uses sections instead of exclusive tab views',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/data-tab=/);
 assert.match(source,/section\('finance'\).*section\('evidence'\).*section\('goal'\).*section\('risk'\).*section\('appointment'\).*section\('admin'\)/);
 assert.match(source,/if\(allowed&&!financeToken\)/);
 assert.match(source,/lockPersonalRecords=function\(\)/);
});

test('personal check-in has five short steps and choice answers become private evidence',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const scope={safe:v=>String(v??''),groups:{evidence:'Evidence',appointment:'Appointment outcomes',goal:'Goals',risk:'Risks'},effects:{unknown:'Too early to tell',helpful:'Helpful',partly:'Partly helpful',not_helpful:'Not helpful',worse:'Made things harder'},cards:a=>a.join(''),button:l=>l,saving:false,error:'',money:n=>String(n)};
 const ids={evidence:'e',appointment:'a',goal:'g',risk:'r',finance:'f',admin:'d'};
 scope.form={step:0,ids,record_date:'2026-12-07',daily_activities:'Self care | Communication',daily_assistance:'Help finishing tasks',daily_pain:'Worse',goal_choices:'Communication',risk_choices:'Swallowing',appointment_effect_label:'Partly helpful'};
 const fragment=src.slice(src.indexOf('  const checkinSteps='),src.indexOf('  function editMarkup(){'));
 const api=runInNewContext(fragment+';({checkinMarkup,checkinRecords})',scope);
 const first=api.checkinMarkup();assert.match(first,/What did you need support with/);assert.doesNotMatch(first,/How helpful was it/);assert.match(first,/Step 1 of 5/);
 scope.form.step=1;const second=api.checkinMarkup();assert.match(second,/How helpful was it/);assert.doesNotMatch(second,/Highest level of support needed/);
 scope.form.step=3;assert.match(api.checkinMarkup(),/Emotional regulation/);
 scope.form.step=4;assert.match(api.checkinMarkup(),/What will be saved/);assert.match(api.checkinMarkup(),/Save my record/);
 const records=api.checkinRecords(scope.form);
 assert.match(records.find(r=>r.kind==='evidence').notes,/Self care \| Communication/);
 assert.match(records.find(r=>r.kind==='evidence').notes,/Pain: Worse/);
 assert.equal(records.find(r=>r.kind==='appointment').effectiveness,'partly');
 assert.match(records.find(r=>r.kind==='goal').notes,/Communication/);
 assert.match(records.find(r=>r.kind==='risk').notes,/Swallowing/);
});
