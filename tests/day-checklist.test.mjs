import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {panelSummary,summary} from '../lib/handover.mjs';

const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('  const recordTabs='),source.indexOf('  function main(){'));
function fixture(){
  const ctx={crypto,rows:[],safe:String,formatDate:String};
  const api=runInNewContext(helpers+`;( {
    blankDay,dayDraftFor,asDaily,dailyRecord,dayForHandoverSave,dayChecklistItems,
    setChecklistItem,sharedDay,editableHandoverText
  })`,ctx);
  const save=d=>{
    const record=api.dailyRecord(api.dayForHandoverSave(d));
    ctx.rows=[record,...ctx.rows.filter(r=>r.id!==record.id)];
    return record;
  };
  const list=d=>Array.from(api.dayChecklistItems(d),item=>[item.text,item.done]).sort();
  return {...api,save,list,ctx};
}

test('A checklist alone can be saved. Only unfinished tasks cross into the next year.',()=>{
  const a=fixture(),d=a.blankDay('2026-12-31');
  a.setChecklistItem(d,'Water plants','open');
  a.setChecklistItem(d,'Post letter','open');
  a.setChecklistItem(d,'Post letter','done');
  const record=a.save(d);
  assert.deepEqual(a.list(a.asDaily(record)),[['Post letter',true],['Water plants',false]]);
  assert.deepEqual(a.list(a.dayDraftFor('2027-01-01')),[['Water plants',false]]);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-30')),[]);
  assert.equal(a.ctx.rows.length,1);
  assert.equal(record.notes,'');
  assert.deepEqual(summary(record,d.date),[]);
});

test('Carrying into an existing day preserves its saved answers and avoids duplicate tasks',()=>{
  const a=fixture(),next=a.blankDay('2028-02-29');
  next.notes.observation='Existing note';
  a.setChecklistItem(next,'Sort photos','open');
  const existing=a.save(next);
  const prior=a.blankDay('2028-02-28');
  a.setChecklistItem(prior,'Sort photos','open');
  a.setChecklistItem(prior,'Phone library','open');
  a.save(prior);
  const draft=a.dayDraftFor(next.date,a.ctx.rows,existing.id);
  assert.equal(draft.notes.observation,'Existing note');
  assert.deepEqual(a.list(draft),[['Phone library',false],['Sort photos',false]]);
  assert.equal(a.ctx.rows.find(r=>r.id===next.id).outcome,existing.outcome);
  a.save(draft);
  assert.deepEqual(a.list(a.dayDraftFor('2028-03-01')),[['Phone library',false],['Sort photos',false]]);
});

test('A task stays open across missed days until it is checked or removed, and can be reopened',()=>{
  const a=fixture(),first=a.blankDay('2026-12-03');
  a.setChecklistItem(first,'Pack bag','open');
  a.setChecklistItem(first,'Find keys','open');
  a.save(first);
  const later=a.dayDraftFor('2026-12-08');
  assert.deepEqual(a.list(later),[['Find keys',false],['Pack bag',false]]);
  a.setChecklistItem(later,'Pack bag','done');
  a.setChecklistItem(later,'Find keys','removed');
  a.save(later);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-09')),[]);
  const edited=a.dayDraftFor(later.date);
  assert.deepEqual(a.list(edited),[['Pack bag',true]]);
  a.setChecklistItem(edited,'Pack bag','open');
  a.save(edited);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-09')),[['Pack bag',false]]);
  assert.deepEqual(a.list(a.dayDraftFor(first.date)),[['Find keys',false],['Pack bag',false]]);
});

test('Capitalisation and extra spaces do not create another copy of a task',()=>{
  const a=fixture(),d=a.blankDay('2026-12-01');
  a.setChecklistItem(d,'Call library','open');
  a.setChecklistItem(d,'  CALL   library  ','open');
  a.save(d);
  const next=a.dayDraftFor('2026-12-02');
  assert.equal(a.list(next).length,1);
  a.setChecklistItem(next,'call library','done');
  a.save(next);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-03')),[]);
});

test('Private tasks never change shared answers, the email body or the linked notes',()=>{
  const a=fixture(),d=a.blankDay('2026-12-07');
  d.notes.priorities='Bring shopping bags';
  d.choices.priorities=['Groceries'];
  d.share={3:{handover:true,sunday:true}};
  const original=a.save(d);
  const draft=a.asDaily(original);
  a.setChecklistItem(draft,'Personal reminder','open');
  const updated=a.save(draft),saved=a.asDaily(updated);
  assert.deepEqual(a.list(saved),[['Personal reminder',false]]);
  assert.equal(updated.notes,original.notes);
  assert.equal(a.editableHandoverText(saved),a.editableHandoverText(d));
  for(const target of ['handover','sunday']){
    assert.match(a.sharedDay(saved,target),/Bring shopping bags/);
    assert.equal(a.sharedDay(saved,target),a.sharedDay(d,target));
  }
  assert.deepEqual(summary(updated,d.date),summary(original,d.date));
  assert.deepEqual(panelSummary(updated,d.date),panelSummary(original,d.date));
});

test('Enter, Add task, check, remove and Save my day update the private list and tomorrow text box',async()=>{
  const handlers=source.slice(source.indexOf('  function wire(el){'),source.indexOf('  async function keepMatch('));
  const saved=[];
  const ctx={crypto,safe:v=>String(v).replaceAll('<','&lt;'),formatDate:String,rows:[],saving:false,allowed:true,
    draw(){},version:1,view:'personal',showDayPreview:false,dirty:false,dayMessage:'',error:'',
    rpc:async(action,[record])=>{assert.equal(action,'DaySave');saved.push(record);return {record};}};
  const api=runInNewContext(helpers+handlers+';({wire,saveDay,dayDraftFor,dayChecklistItems,checklistMarkup})',ctx);
  ctx.dailyDraft=api.dayDraftFor('2026-12-14');
  const input={value:'',focus(){},matches:q=>q==='[data-check-input]'};
  const fields={'[data-check-input]':input,'[data-check-items]':{},'[data-check-status]':{},'[data-check-tomorrow]':{},'[data-check-item="0"]':{focus(){}}};
  const el={querySelector:q=>fields[q]||null,querySelectorAll:()=>[]};
  api.wire(el);
  const type=text=>{input.value=text;el.oninput({target:input});};
  const click=dataset=>el.onclick({target:{closest:()=>({dataset})}});
  const check=(index,checked)=>el.onchange({target:{dataset:{checkItem:String(index)},checked}});
  const tomorrow=()=>fields['[data-check-tomorrow]'].value;
  let prevented=false;
  type('Water plants');
  el.onkeydown({key:'Enter',preventDefault(){prevented=true;},target:input});
  assert.ok(prevented);
  assert.equal(input.value,'');
  type('water  plants');click({checkAdd:''});
  type('Collect <books>');click({checkAdd:''});
  assert.equal(tomorrow(),'Water plants\nCollect <books>');
  assert.match(fields['[data-check-items]'].innerHTML,/Collect &lt;books>/);
  check(0,true);
  assert.doesNotMatch(tomorrow(),/Water plants/);
  check(0,false);
  assert.match(tomorrow(),/Water plants/);
  check(0,true);
  click({removeItem:'1'});
  assert.equal(tomorrow(),'');
  type('Post letter');
  await api.saveDay();
  assert.equal(saved.length,1);
  assert.equal(ctx.dirty,false);
  assert.match(api.checklistMarkup(ctx.dailyDraft,api.dayChecklistItems(ctx.dailyDraft)),/data-check-item="0" checked/);
  assert.deepEqual(Array.from(api.dayChecklistItems(api.dayDraftFor('2026-12-15')),t=>t.text),['Post letter']);
});

test('All selected priorities and individual typed lines start tomorrow, not on the planning date',()=>{
  const a=fixture(),plan=a.blankDay('2026-12-15');
  plan.choices.priorities=['Groceries','Laundry','Food preparation','Getting out'];
  plan.notes.priorities=' • Post parcel\r\n\r\n- Call library\n* Repair shelf\n1. Sweep porch\n2) Buy paper, pens and tape\nWater plants ';
  a.save(plan);
  assert.deepEqual(a.list(a.dayDraftFor(plan.date)),[]);
  const expected=['Groceries','Laundry','Food preparation','Getting out','Post parcel','Call library',
    'Repair shelf','Sweep porch','Buy paper, pens and tape','Water plants'].sort().map(text=>[text,false]);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-16')),expected);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-20')),expected);
});

test('Priorities merge with private reminders without sharing them or duplicating a task',()=>{
  const a=fixture(),d=a.blankDay('2026-12-16');
  d.choices.priorities=['Groceries'];
  d.notes.priorities='1. groceries\n2. Call library\n• CALL   LIBRARY';
  d.share={3:{handover:true,sunday:true}};
  const original=a.save(d);
  a.setChecklistItem(d,'Call library','open');
  a.setChecklistItem(d,'Private reminder','open');
  const saved=a.save(d);
  assert.deepEqual(summary(saved,d.date),summary(original,d.date));
  assert.deepEqual(panelSummary(saved,d.date),panelSummary(original,d.date));
  assert.doesNotMatch(a.sharedDay(a.asDaily(saved),'sunday'),/Private reminder/);
  const next=a.dayDraftFor('2026-12-17');
  const names=a.list(next).map(([text])=>text.toLowerCase().replace(/\s+/g,' ')).sort();
  assert.deepEqual(names,['call library','groceries','private reminder']);
  assert.equal(a.sharedDay(next,'handover'),'');
  assert.equal(a.sharedDay(next,'sunday'),'');
});

test('Checked and removed priorities stop carrying unless explicitly planned again for tomorrow',()=>{
  const a=fixture(),plan=a.blankDay('2026-12-18');
  plan.choices.priorities=['Laundry'];
  plan.notes.priorities='Call library\nPost letter';
  a.save(plan);
  const day=a.dayDraftFor('2026-12-19');
  a.setChecklistItem(day,'Laundry','done');
  a.setChecklistItem(day,'Call library','removed');
  a.save(day);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-20')),[['Post letter',false]]);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-24')),[['Post letter',false]]);
  const revised=a.dayDraftFor(day.date);
  revised.choices.priorities=['Laundry'];
  revised.notes.priorities='• Call library';
  a.save(revised);
  assert.deepEqual(a.list(a.dayDraftFor(day.date)),[['Laundry',true],['Post letter',false]]);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-20')),[['Call library',false],['Laundry',false],['Post letter',false]]);
});

test('The live checklist starts with the previous evening and respects edits to the plan',()=>{
  const a=fixture();
  const old=a.blankDay('2026-12-12'),plan=a.blankDay('2026-12-13');
  old.notes.priorities='Older task';
  plan.notes.priorities='Original wording';
  a.save(old);a.save(plan);
  const today=a.dayDraftFor('2026-12-14');
  assert.deepEqual(a.list(today),[['Original wording',false]]);
  plan.notes.priorities='Updated wording';
  a.save(plan);
  assert.deepEqual(a.list(today),[['Updated wording',false]]);
  assert.deepEqual(a.list(a.dayDraftFor('2026-12-16')),[['Updated wording',false]]);
});

function tomorrowEditor(){
  const handlers=source.slice(source.indexOf('  function wire(el){'),source.indexOf('  async function keepMatch('));
  const ctx={crypto,safe:v=>String(v??'').replaceAll('<','&lt;'),formatDate:String,rows:[],saving:false,dirty:false,
    dayMessage:'',showDayPreview:false,dayOpen:new Set([0,1,2]),data:null,monthSourceData:null,financeToken:''};
  const a=runInNewContext(helpers+handlers+';({blankDay,wire,setChecklistItem,dayChecklistItems,checklistTomorrow,dayMarkup,dayDraftFor,dayForHandoverSave,dailyRecord,asDaily,sharedDay})',ctx);
  const field={value:'',matches:q=>q==='[data-check-tomorrow]',dataset:{dayNote:'priorities'},closest:()=>null};
  const el={querySelector:q=>q==='[data-check-tomorrow]'?field:null,querySelectorAll:()=>[]};
  a.wire(el);
  const open=date=>ctx.dailyDraft=a.dayDraftFor(date);
  const save=()=>{
    const record=a.dailyRecord(a.dayForHandoverSave(ctx.dailyDraft));
    ctx.rows=[record,...ctx.rows.filter(r=>r.id!==record.id)];
    return record;
  };
  const type=value=>{field.value=value;el.oninput({target:field});};
  const text=()=>a.checklistTomorrow(a.dayChecklistItems(ctx.dailyDraft),ctx.dailyDraft);
  const list=()=>Array.from(a.dayChecklistItems(ctx.dailyDraft),t=>[t.text,t.done]);
  return {...a,open,save,type,text,list};
}

test('Anything specific holds the whole checklist in one editable text box, without a second list',()=>{
  const a=tomorrowEditor(),d=a.open('2026-12-15');
  d.choices.priorities=['Laundry','Professional participation'];
  d.notes.priorities='Phone library';
  a.setChecklistItem(d,'Collect <parcel>','open');
  const markup=a.dayMarkup();
  assert.equal((markup.match(/data-check-tomorrow/g)||[]).length,1);
  const field=markup.match(/<textarea\b[^>]*data-check-tomorrow[^>]*>[\s\S]*?<\/textarea>/)?.[0];
  assert.ok(field);
  assert.match(field,/data-day-note="priorities"/);
  assert.doesNotMatch(field,/\breadonly\b|\bdisabled\b/);
  assert.match(field,/>Laundry\nWork\nPhone library\nCollect &lt;parcel><\/textarea>/);
  assert.equal(d.notes.priorities,'Phone library');
});

test('Editing the combined field does not send private carried tasks or repeat the selected priority',()=>{
  const a=tomorrowEditor();
  a.setChecklistItem(a.open('2026-12-15'),'Private reminder','open');
  a.save();
  const day=a.open('2026-12-16');
  day.choices.priorities=['Laundry'];
  day.share={3:{handover:true,sunday:true}};
  assert.equal(a.text(),'Laundry\nPrivate reminder');
  a.type(a.text()+'\nPhone library');
  const record=a.save(),saved=a.asDaily(record);
  assert.equal(saved.notes.priorities,'Phone library');
  const email=summary(record,day.date).join('\n');
  assert.equal((email.match(/laundry/gi)||[]).length,1);
  for(const shared of [email,JSON.stringify(panelSummary(record,day.date)),a.sharedDay(saved,'sunday'),record.notes]){
    assert.match(shared,/Phone library/);
    assert.doesNotMatch(shared,/Private reminder/);
  }
  a.open('2026-12-17');
  assert.deepEqual(a.list(),[['Laundry',false],['Phone library',false],['Private reminder',false]]);
});

test('Deleting generated lines removes the plan, not the unchecked task on the current day',()=>{
  const a=tomorrowEditor(),day=a.open('2026-12-15');
  day.choices.priorities=['Laundry','Groceries'];
  a.setChecklistItem(day,'Collect parcel','open');
  assert.equal(a.text(),'Laundry\nGroceries\nCollect parcel');
  a.type('Groceries');
  assert.deepEqual([...day.choices.priorities],['Groceries']);
  assert.equal(a.text(),'Groceries');
  assert.deepEqual(a.list(),[['Collect parcel',false]]);
  a.save();
  a.open('2026-12-15');
  assert.equal(a.text(),'Groceries');
  assert.deepEqual(a.list(),[['Collect parcel',false]]);
  a.open('2026-12-16');
  assert.deepEqual(a.list(),[['Groceries',false]]);
});

test('Clearing the last planned task can be saved without requiring another answer',()=>{
  const a=tomorrowEditor();
  a.open('2026-12-16');
  a.type('Make an appointment');
  a.save();
  a.open('2026-12-16');
  a.type('');
  a.save();
  a.open('2026-12-17');
  assert.deepEqual(a.list(),[]);
  assert.throws(()=>a.save(),/Add something/);
});

test('A removed carryover is still checked off or kept independently on the previous day',()=>{
  const a=tomorrowEditor();
  a.setChecklistItem(a.open('2026-12-16'),'Read book','open');
  a.save();
  a.open('2026-12-17');
  assert.equal(a.text(),'Read book');
  a.type('');
  const record=a.save();
  assert.equal(record.notes,'');
  assert.deepEqual(summary(record,'2026-12-17'),[]);
  a.open('2026-12-18');
  assert.deepEqual(a.list(),[]);
  a.open('2026-12-17');
  assert.deepEqual(a.list(),[['Read book',false]]);
  assert.equal(a.text(),'');
});

test('The visible Anything specific field updates immediately on priority clicks with no full form redraw',()=>{
  const handlers=source.slice(source.indexOf('  function wire(el){'),source.indexOf('  async function keepMatch('));
  const ctx={crypto,safe:String,formatDate:String,rows:[],saving:false,dirty:false,dayMessage:'',showDayPreview:false,draw(){}};
  const a=runInNewContext(helpers+handlers+';({blankDay,wire,setChecklistItem})',ctx);
  const day=ctx.dailyDraft=a.blankDay('2026-12-15');
  const box={value:''},status={},input={};
  const fields={'[data-check-tomorrow]':box,'[data-check-status]':status,'[data-check-input]':input};
  ctx.document={createElement:()=>({})};
  const buttons=['Laundry','Getting out'].map(value=>({
    dataset:{dayChoice:'priorities',value},mark:{},setAttribute(k,v){this[k]=v;},
    querySelector(q){return q==='.records-mark'?this.mark:this.priority;},
    append(label){this.priority=label;}
  }));
  const el={querySelector:q=>fields[q]||null,querySelectorAll:q=>q==='[data-day-choice="priorities"]'?buttons:[]};
  a.setChecklistItem(day,'Finish report','open');
  day.notes.priorities='Call library';
  a.wire(el);
  assert.equal(box.value,'Call library\nFinish report');
  const select=value=>el.onclick({target:{closest:()=>buttons.find(b=>b.dataset.value===value)}});
  select('Laundry');
  assert.equal(box.value,'Laundry\nCall library\nFinish report');
  select('Getting out');
  assert.equal(buttons[1].priority.textContent,'Priority 2');
  assert.equal(box.value,'Laundry\nGetting out\nCall library\nFinish report');
  select('Laundry');
  assert.equal(box.value,'Getting out\nCall library\nFinish report');
  assert.equal(buttons[0]['aria-pressed'],'false');
  assert.equal(buttons[1].priority.textContent,'Priority 1');
  assert.equal(day.notes.priorities,'Call library');
  el.onchange({target:{dataset:{checkItem:'0'},checked:true}});
  assert.equal(box.value,'Getting out\nCall library');
  el.onchange({target:{dataset:{checkItem:'0'},checked:false}});
  assert.equal(box.value,'Getting out\nCall library\nFinish report');
});
