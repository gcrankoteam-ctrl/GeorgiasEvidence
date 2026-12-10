import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {handover,summary,panelSummary} from '../lib/handover.mjs';
const {readFileSync}=await import('node:fs');
const ownerEmail=readFileSync(new URL('../lib/handover.mjs',import.meta.url),'utf8').match(/const handoverOwner = '([^']+)'/)[1];
const date='2026-12-08', id=crypto.randomUUID(), env={BRIDGE_SECRET:'s'.repeat(40),SUPABASE_URL:'https://example.test',SUPABASE_CACHE_KEY:'test'};
const row=(anxiety=4)=>({user_id:id,outcome:'MY_DAY_V1:'+JSON.stringify({date,ratings:{regulation:'A bit harder',pain:'private'},choices:{pace:['A slower pace'],priorities:['Groceries','NDIS admin']},approach:"Don't mention it, write for the next person.",anxiety,notes:{other:'secret'}})});
test('Only approved answers and first priority appear',()=>{
  assert.deepEqual(summary(row(),date),['Georgia recorded that their mood was a bit harder to manage than usual and flagged a slower pace as potentially needed.','They also reluctantly listed groceries as something they’ve been putting off and suggested maybe not mentioning it, just being aware of it and writing it down for the next person.']);
  assert.match(summary(row(2),date)[1],/tentatively/);
  assert.match(summary(row(0),date)[1],/^They also listed/);
  assert.deepEqual(summary(row(),'2026-12-07'),[]);
  const laundry=row();const payload=JSON.parse(laundry.outcome.slice(10));payload.choices.priorities=['Laundry','NDIS admin'];laundry.outcome='MY_DAY_V1:'+JSON.stringify(payload);
  assert.match(summary(laundry,date)[1],/listed laundry/);
  assert.ok(panelSummary(laundry,date).rows.some(r=>r.label==='To do'&&r.value==='Laundry, NDIS admin'));
});
test('The signed request checks the owner and Melbourne cutoff',async()=>{
  const now=Date.parse(date+'T10:02:00Z');
  const req=t=>new Request('https://example.test/api/nightly-handover',{method:'POST',headers:{'x-handover-time':String(t),'x-handover-signature':createHmac('sha256',env.BRIDGE_SECRET).update('handover-v1:'+t).digest('hex')}});
  const lookup=email=>async url=>{
    if(url.includes('/admin/users/'))return Response.json({id,email,email_confirmed_at:'yes'});
    assert.ok(url.includes('updated_at=lte.2026-12-08T10:00:00.000Z'));
    return Response.json([row()]);
  };
  for(const t of [now-200000,now])assert.equal((await handover(req(t),env,lookup('someone@example.test'),now)).status,403);
  assert.equal((await handover(req(now-3600000),env,lookup(ownerEmail),now-3600000)).status,403);
  assert.equal((await handover(req(now),env,lookup(ownerEmail),now)).status,200);
  assert.equal((await handover(new Request('https://example.test'),env)).status,403);
  assert.deepEqual(await (await handover(req(now),env,async()=>Response.json([]),now)).json(),{date,lines:[]});
});

test('panel contains only the approved fixed choices and no free text',()=>{
 const rec={outcome:'MY_DAY_V1:'+JSON.stringify({date,ratings:{sleep:'Restless',fatigue:'More',pain:'private'},choices:{activities:['Groceries','private note'],priorities:['NDIS admin']},extraDay:{medicationDaytime:'Once',risks:['Pain getting worse','private risk'],notes:{medication:'secret'}},notes:{handover:'do not share'},anxiety:4,approach:'Offer to actively help me.'})};
 const panel=panelSummary(rec,date);assert.equal(panel.date,date);assert.deepEqual(panel.rows.map(x=>x.label),['Sleep','Energy','Medication, daytime','Risks','Achieved','To do','Anxiety','Approach']);assert.doesNotMatch(JSON.stringify(panel),/secret|private|do not share/);assert.equal(panelSummary(rec,'2026-12-07'),null);
});

test('panel lookup binds signature to date and verified owner, rejects out-of-range dates',async()=>{
 const now=Date.parse(date+'T01:00:00Z');
 const request=(day,mode='panel')=>new Request('https://example.test/api/nightly-handover',{method:'POST',headers:{'x-handover-time':String(now),'x-handover-signature':createHmac('sha256',env.BRIDGE_SECRET).update(mode==='panel'?'handover-panel-v1:'+now+':'+day:'handover-v1:'+now).digest('hex'),'x-handover-panel-date':day}});
 let calls=0;
 const lookup=async url=>{calls++;if(url.includes('/admin/users/'))return Response.json({id,email:ownerEmail,email_confirmed_at:'yes'});assert.ok(url.includes('record_date=eq.'+date));return Response.json([row()]);};
 assert.equal((await handover(request(date,'legacy'),env,lookup,now)).status,403);
 assert.equal((await handover(request('2026-11-01'),env,lookup,now)).status,403);
 assert.equal((await handover(request('2026-12-09'),env,lookup,now)).status,403);
 assert.equal(calls,0);
 assert.equal((await handover(request(date),env,lookup,now)).status,200);
 assert.equal(calls,2);
});

test('Editable email preview matches saved scheduled wording and excludes previous private notes',async()=>{
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const {runInNewContext}=await import('node:vm');
 const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function dayMarkup(){'));
 const events=src.slice(src.indexOf('  function wire(el){'),src.indexOf('  async function saveDay(){'));
 const scope={crypto,formatDate:String,safe:String,rows:[],saving:false,dirty:false,showDayPreview:false,dayMessage:''};
 const api=runInNewContext(helpers+events+';({blankDay,wire,dailyRecord,asDaily,handoverDraftText})',scope);
 const d=scope.dailyDraft=api.blankDay(date);d.ratings.regulation='Harder';d.choices.pace=['A slower pace'];d.choices.priorities=['Laundry','Food preparation'];d.approach='Offer to actively help me.';
 d.notes.handover='Previously saved private note';
 const automatic=api.handoverDraftText(d);
 assert.equal(automatic,summary(api.dailyRecord(d),date).join('\n\n'));
 assert.doesNotMatch(automatic,/private note/);assert.match(automatic,/laundry/);assert.match(automatic,/actively help/);
 const field={value:automatic,dataset:{},matches:q=>q==='[data-handover-draft-text]'};
 const reset={hidden:true};const root={querySelector:q=>q==='[data-handover-draft-text]'?field:q==='[data-handover-reset]'?reset:null,querySelectorAll:()=>[]};
 api.wire(root);
 field.value='My edited text.\n\nA second paragraph.';root.oninput({target:field});
 let saved=api.asDaily(api.dailyRecord(d));assert.equal(saved.handoverOverride,field.value);
 assert.equal(api.handoverDraftText(saved),field.value);
 assert.deepEqual(summary(api.dailyRecord(saved),date),['My edited text.','A second paragraph.']);
 assert.equal(reset.hidden,false);
 field.value='';root.oninput({target:field});assert.deepEqual(summary(api.dailyRecord(d),date),[]);
 root.onclick({target:{closest:()=>({dataset:{handoverReset:''}})}});
 assert.equal(d.handoverOverride,undefined);assert.equal(field.value,automatic);assert.equal(reset.hidden,true);
});
