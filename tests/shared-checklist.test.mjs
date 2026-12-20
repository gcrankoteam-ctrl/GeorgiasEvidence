import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/checklist-model.js';
import {workerChecklist,sharedChecklistResponse,sharedChecklistDate} from '../lib/shared-checklist.mjs';
import {createHandler} from '../deno-server.mjs';
const m=globalThis.SupportChecklistModel;
const ownerId='12345678-1234-1234-1234-123456789012',date='2026-12-20';
const rec=(date,extra={})=>({id:'day'+date,user_id:ownerId,kind:'evidence',record_date:date,updated_at:date+'T01:00:00Z',outcome:'MY_DAY_V1:'+JSON.stringify({id:'day'+date,date,choices:{},notes:{},...extra})});
const yesterday=rec('2026-12-19',{choices:{priorities:['Groceries']},notes:{priorities:'• Laundry'},dayChecklist:[{text:'Old task',state:'done'}]});
const day=date=>({date,choices:{},notes:{}});
const tick={date,text:'Groceries',done:true,updated_at:date+'T02:00:00Z'};
test('only unfinished tasks carry, including a worker checkoff on a date with no My Day note',()=>{
 assert.deepEqual(m.derive(day(date),[yesterday]),[{text:'Groceries',done:false},{text:'Laundry',done:false}]);
 assert.deepEqual(m.derive(day(date),[yesterday],[tick]),[{text:'Groceries',done:true},{text:'Laundry',done:false}]);
 assert.deepEqual(m.derive(day('2026-12-21'),[yesterday],[tick]),[{text:'Laundry',done:false}]);
 assert.deepEqual(m.derive(day('2026-12-22'),[yesterday],[tick]),[{text:'Laundry',done:false}]);
 const reopened={...tick,done:false,updated_at:date+'T03:00:00Z'};
 assert.equal(m.derive(day('2026-12-21'),[yesterday],[tick,reopened]).length,2);
});
test('an explicitly newer owner change takes precedence, and worker ticks cannot resurrect removed tasks',()=>{
 const current={...day(date),dayChecklist:[{text:'Groceries',state:'open',changedAt:date+'T03:00:00Z'},{text:'Laundry',state:'removed'}]};
 assert.deepEqual(m.derive(current,[yesterday],[tick]),[{text:'Groceries',done:false}]);
});
test('worker endpoint only reads today, only returns task text and completion, and verifies the owner',async()=>{
 const env={SUPABASE_URL:'https://example.test',SUPABASE_CACHE_KEY:'key'};let writes=0,stored=[];
 const fetcher=async(url,options)=>{
  if(url.includes('/auth/v1/admin/users/'))return Response.json({id:ownerId,email_confirmed_at:'yes'});
  if(options.method==='POST'){writes++;const row=JSON.parse(options.body);stored=[row];return Response.json([row]);}
  if(url.includes('SHARED%5C_CHECKLIST'))return Response.json(stored);
  assert.match(url,/MY%5C_DAY/);return Response.json([yesterday]);
 };
 const args={env,fetcher,dateNow:date};
 await assert.rejects(workerChecklist({...args,args:['2026-12-19']}),/today/);
 await assert.rejects(workerChecklist({...args,args:[date,'Secret invented task',true],change:true}),/no longer/);
 assert.equal(writes,0);
 const result=await workerChecklist({...args,args:[date]});assert.deepEqual(result,{date,tasks:[{text:'Groceries',done:false},{text:'Laundry',done:false}]});
 const saved=await workerChecklist({...args,args:[date,'Groceries',true],change:true});assert.equal(saved.tasks[0].done,true);assert.equal(writes,1);assert.equal(stored[0].user_id,ownerId);assert.match(stored[0].outcome,/SHARED_CHECKLIST_V1:/);
 await assert.rejects(workerChecklist({...args,fetcher:async()=>Response.json([yesterday,{...yesterday,user_id:'87654321-4321-4321-4321-210987654321'}]),args:[date]}),/account unavailable/);
});
test('worker form receives the shared checklist scripts',async()=>{
 const h=createHandler({readFile:async()=>new TextEncoder().encode('<head></head><body></body>')});const r=await h(new Request('https://example.test/app'));const html=await r.text();assert.match(html,/checklist-model\.js/);assert.match(html,/worker-checklist\.js/);assert.match(html,/<\/head>/);
});

 test('shared checklist action reuses the approved-account gate and rejects unauthorised and older requests',async()=>{
 const req=()=>new Request('https://example.test/api/rpc',{method:'POST',headers:{Origin:'https://example.test',Authorization:'Bearer mock'},body:JSON.stringify({action:'SUPPORT_APP_shiftChecklist',args:[sharedChecklistDate()]})});
 let probes=0;const gate=async r=>{probes++;assert.deepEqual(await r.json(),{action:'SUPPORT_APP_personalAccess',args:[]});return Response.json({error:'Denied'},{status:403});};
 const res=await sharedChecklistResponse(req(),{},gate,async()=>{throw Error('No data access');});assert.equal(res.status,403);assert.equal(probes,1);
 });
