import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('Tomorrow pace is optional, replaces the previous answer and follows sharing choices',()=>{
  const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
  const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function main(){'));
  const events=src.slice(src.indexOf('  function wire(el){'),src.indexOf('  async function saveDay(){'));
  const ctx={crypto,saving:false,dayMessage:'',dirty:false,draw:()=>{},formatDate:v=>v,safe:String,
    dayOpen:new Set([0,1,2]),rows:[],showDayPreview:false,data:null,monthSourceData:null};
  const api=runInNewContext(helpers+events+';({blankDay,wire,dailyRecord,asDaily,sharedDay,dayMarkup})',ctx);
  const day=ctx.dailyDraft=api.blankDay('2026-12-08');
  const el={querySelector:()=>null,querySelectorAll:()=>[]};
  api.wire(el);
  const click=value=>el.onclick({target:{closest:()=>({dataset:{dayChoice:'pace',value}})}});
  const tomorrow=api.dayMarkup().split('<h3>Tomorrow</h3>')[1];
  assert.ok(tomorrow.includes('What pace would suit me tomorrow?'));
  assert.equal(tomorrow.split('data-day-choice="pace"').length,5);
  assert.doesNotMatch(tomorrow,/data-day-choice="pace"[^>]*aria-pressed="true"/);
  click('My usual pace');
  click('A slower pace');
  assert.deepEqual([...day.choices.pace],['A slower pace']);
  const saved=api.asDaily(api.dailyRecord(day));
  assert.equal(api.sharedDay(saved,'handover'),'');
  saved.share[3]={handover:true};
  assert.equal(api.sharedDay(saved,'handover'),'Pace for tomorrow: A slower pace');
  assert.equal(api.sharedDay(saved,'sunday'),'');
  click('A slower pace');
  assert.equal(day.choices.pace.length,0);
});

test('Support person uses worker colours, accepts several names and preserves manual edits',()=>{
  const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
  const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function main(){'));
  const handlers=src.slice(src.indexOf('  function wire(el){'),src.indexOf('  async function saveDay(){'));
  const ctx={crypto,Event,saving:false,dayMessage:'',dirty:false,draw:()=>{},formatDate:v=>v,safe:String,
    dayOpen:new Set([0,1,2]),rows:[],showDayPreview:false,data:null,monthSourceData:null,
    workerNames:()=>['Alex','Jo'],workerColour:name=>[name==='Alex'?'#abcdef':'#fedcba']};
  const api=runInNewContext(helpers+handlers+';({blankDay,wire,dailyRecord,asDaily,dayMarkup,prefillSupportPerson})',ctx);
  const d=ctx.dailyDraft=api.blankDay('2026-12-08');
  d.notes.supportPerson='Alex';
  const html=api.dayMarkup();
  assert.match(html,/--person-bg:#abcdef">Alex/);
  assert.match(html,/data-person-option value="Alex" checked/);
  assert.match(html,/--person-bg:#fedcba"><input type="checkbox" data-person-option value="Jo"/);
  const values={};
  const field={value:'Alex',maxLength:160,dataset:{dayNote:'supportPerson'},matches:()=>false,
    setCustomValidity(){},closest:()=>picker,dispatchEvent:()=>el.oninput({target:field})};
  const picker={querySelector:q=>q==='.records-person-values'?values:field,querySelectorAll:()=>[]};
  const el={querySelector:q=>q==='.records-person-picker'?picker:null,querySelectorAll:()=>[]};
  api.wire(el);
  const choose=(value,checked)=>el.onchange({target:{value,checked,matches:q=>q==='[data-person-option]'}});
  choose('Jo',true);
  assert.equal(d.notes.supportPerson,'Alex, Jo');
  assert.ok(values.innerHTML.includes('#abcdef')&&values.innerHTML.includes('#fedcba'));
  choose('Alex',false);
  assert.equal(api.asDaily(api.dailyRecord(d)).notes.supportPerson,'Jo');
  field.value='Other name';field.dispatchEvent();
  assert.equal(api.prefillSupportPerson(d),false);
  assert.equal(d.notes.supportPerson,'Other name');
});
