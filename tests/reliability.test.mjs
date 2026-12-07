import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handle} from '../lib/api-core.mjs';

const root = new URL('../', import.meta.url);
const calendar = readFileSync(new URL('public/calendar-input.js',root),'utf8');
const app = readFileSync(new URL('public/app.html',root),'utf8');

test('calendar drafts survive refresh with stable identifiers',()=>{
  assert.match(calendar,/calendarDraftStorageKey/);
  assert.match(calendar,/localStorage\.setItem\(calendarDraftStorageKey/);
  assert.match(calendar,/localStorage\.getItem\(calendarDraftStorageKey/);
  assert.match(calendar,/requestId:draft\.requestId/);
});
test('queued calendar saves cannot clear the form',()=>{
  const gate=calendar.indexOf('if(result.queued===true && result.saved!==true)');
  const confirmed=calendar.indexOf('if(result.saved!==true)return;',gate);
  const cleanup=calendar.indexOf('if(onSaved)onSaved();',confirmed);
  assert.ok(gate>=0&&confirmed>gate&&cleanup>confirmed);
});
test('queued shift notes keep their draft and submission identifier',()=>{
  const gate=app.indexOf('if(response.queued===true && response.saved!==true)');
  assert.ok(gate>=0);
  const portion=app.slice(gate,gate+470);
  assert.match(portion,/persistShiftNoteDraft\(\)/);
  assert.match(portion,/return;/);
  assert.ok(app.indexOf("submissionId='';wizardStep=0",gate)>gate);
});
test('a Supabase cache failure does not prevent an acknowledged Sheets save',async()=>{
  const env={
    SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_ANON_KEY:'anon',
    SUPABASE_CACHE_KEY:'cache',
    SUPPORT_CACHE_ENABLED:'1',
    APPS_SCRIPT_URL:'https://example.org/bridge',
    BRIDGE_SECRET:'a'.repeat(40),
    SUPPORT_QUEUE_ENABLED:'0'
  };
  const calls=[];
  const fetcher=async(url)=>{
    calls.push(url);
    if(url.endsWith('/auth/v1/user'))
      return new Response(JSON.stringify({email:'georgia.cranko@gmail.com',email_confirmed_at:'2026-11-01T00:00:00Z'}),{status:200});
    if(url.includes('/rest/v1/rpc/support_cache_'))
      return new Response('{}',{status:503});
    if(url===env.APPS_SCRIPT_URL)
      return Response.json({ok:true,result:{saved:true}});
    return new Response('unexpected URL',{status:500});
  };
  const request=new Request('https://app.example/api/rpc',{
    method:'POST',headers:{Origin:'https://app.example',Authorization:'Bearer test','Content-Type':'application/json'},
    body:JSON.stringify({action:'SUPPORT_APP_calendarEventSave',args:[{requestId:'00000000-0000-4000-8000-000000000001'}]})
  });
  const response=await handle(request,env,fetcher);
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).result,{saved:true});
  assert.ok(calls.includes(env.APPS_SCRIPT_URL));
});

test('invoices with no valid amount are excluded from active queues',()=>{
  const ui=readFileSync(new URL('public/ui-invoice-patch.js',root),'utf8');
  assert.match(ui,/invoiceAmountCents\(invoice\.amount\)!==null&&invoiceMatchesStatus\(invoice,filter\)/);
});
test('queued submissions are only acknowledged as saved when the bridge confirms it',()=>{
  const backend=readFileSync(new URL('lib/api-core.mjs',root),'utf8');
  assert.match(backend,/saved=result\?\.saved===true/);
  assert.match(backend,/saved:false,queued:true/);
});

test('finance snapshot is never returned if the password proof fails',async()=>{
  const env={
    SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_ANON_KEY:'anon',
    SUPABASE_CACHE_KEY:'cache',
    SUPPORT_CACHE_ENABLED:'1',
    APPS_SCRIPT_URL:'https://example.org/bridge',
    BRIDGE_SECRET:'a'.repeat(40)
  };
  const fetcher=async url=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({
      email:'georgia.cranko@gmail.com',email_confirmed_at:'2026-11-01T00:00:00Z'
    });
    if(url.includes('support_cache_read'))return Response.json([{generation:1,payload:{
      financeUnlocked:true,journal:{monthKey:'2026-11'},support:{},
      calendar:{},notes:[],invoices:[{invoice:'private invoice'}]
    }}]);
    if(url===env.APPS_SCRIPT_URL)return Response.json({ok:false,error:'Incorrect password'});
    return new Response('Unexpected request',{status:500});
  };
  const request=new Request('https://app.example/api/rpc',{
    method:'POST',headers:{Origin:'https://app.example',Authorization:'Bearer test'},
    body:JSON.stringify({action:'SUPPORT_APP_financeUnlock',args:['incorrect',false,'2026-11']})
  });
  const response=await handle(request,env,fetcher);
  assert.equal(response.status,502);
  const content=await response.text();
  assert.doesNotMatch(content,/private invoice/);
  assert.doesNotMatch(content,/dashboard/);
});

test('finance refresh skips spreadsheet month rebuild only for already selected month',()=>{
  assert.match(app,/monthSourceData\?\.journal\?\.monthKey===requestedMonth/);
  assert.match(app,/SUPPORT_APP_data\(financeToken,fastSelectedMonth\?'':requestedMonth\)/);
  assert.match(app,/fastSelectedMonth&&d\?\.journal\?\.monthKey!==requestedMonth/);
  assert.match(app,/refresh\(true,true\);return;/);
});

test('a busy finance response offers an explicit non-mutating retry',()=>{
 assert.match(app,/Google Sheets is busy\. Your Finances password was accepted/);
 assert.match(app,/onclick="refresh\(true\)">Retry loading Finances/);
 assert.match(app,/This does not submit or change any claims/);
});


test('supported all-day calendar activities nest only in an unambiguous active shift',async()=>{
 const {runInNewContext}=await import('node:vm');
 const source=app.slice(app.indexOf('function calendarDayLayout(day){'),app.indexOf('function calendarOrdinaryDay('));
 const layout=runInNewContext(source+';calendarDayLayout',{data:{calendar:{events:[]}},calendarCompactDayLabel:()=>null,calendarCompactFactorLabel:()=>null,workerNames:()=>[],calendarClockMinutes:()=>null,calendarMergeNoteEvents:(events,shifts,labels)=>{for(const item of events)item.noteWorker=item.meta.noteWorker;return labels;}});
 const shift=(name,extra={})=>({type:'shift',title:name,isShift:true,...extra});
 const activity=(extra={})=>({type:'activity',title:'Party',isShift:false,allDay:true,support:'supported',...extra});
 const run=meta=>layout({regularLines:Object.keys(meta),lineMetadata:meta,supportLabels:[]}).entries;
 const nested=entries=>entries.filter(e=>e.kind==='shift').flatMap(e=>e.item.events).map(e=>e.title);
 const outside=entries=>entries.filter(e=>e.kind==='event').map(e=>e.item.title);
 assert.deepEqual(Array.from(nested(run({Hannah:shift('Hannah'),Party:activity()}))),['Party']);
 assert.deepEqual(Array.from(outside(run({Hannah:shift('Hannah'),Ruby:shift('Ruby'),Party:activity()}))),['Party']);
 assert.deepEqual(Array.from(nested(run({Hannah:shift('Hannah'),Ruby:shift('Ruby'),Party:activity({noteWorker:'Ruby'})}))),['Party']);
 assert.deepEqual(Array.from(outside(run({Hannah:shift('Hannah',{type:'cancelled shift'}),Party:activity()}))),['Party']);
 assert.deepEqual(Array.from(outside(run({Hannah:shift('Hannah'),Party:activity({support:'unsupported'})}))),['Party']);
});
