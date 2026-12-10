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
  const output={},clear={};
  const group={querySelector:q=>q==='output'?output:clear,querySelectorAll:()=>[]};
  const slider={value:'1',closest:()=>group,matches:q=>q==='[data-day-pace]',focus(){},setAttribute(k,v){this[k]=v;}};
  const el={querySelector:q=>q==='[data-day-pace]'?slider:null,querySelectorAll:()=>[]};
  api.wire(el);
  const click=dataset=>el.onclick({target:{closest:()=>({dataset})}});
  const tomorrow=api.dayMarkup().split('<h3>Tomorrow</h3>')[1];
  assert.match(tomorrow,/<legend>Pace potentially needed<.legend>/);
  assert.match(tomorrow,/type="range" data-day-pace min="0" max="2" step="any" value="1"/);
  assert.equal(day.choices.pace,undefined);
  slider.onclick();
  assert.equal(output.textContent,'My usual pace');
  slider.value='1.63';el.oninput({target:slider});
  assert.equal(slider.value,'1.63');
  assert.equal(day.sliderPositions.pace,1.63);
  assert.equal(api.asDaily(api.dailyRecord(day)).sliderPositions.pace,1.63);
  assert.match(api.dayMarkup(),/data-day-pace[^>]*value="1.63"/);
  slider.value='2';el.oninput({target:slider});
  assert.equal(slider['aria-valuetext'],'A faster pace');
  assert.doesNotMatch(tomorrow,/data-pace-option/);
  day.choices.pace=['Decide on the day'];delete day.sliderPositions.pace;
  assert.match(api.dayMarkup(),/<output aria-live="polite">Decide on the day<\/output>/);
  slider.value='0';el.oninput({target:slider});
  assert.match(api.dayMarkup(),/data-day-pace [^>]*value="0"/);
  assert.deepEqual([...day.choices.pace],['A slower pace']);
  const saved=api.asDaily(api.dailyRecord(day));
  assert.equal(api.sharedDay(saved,'handover'),'');
  saved.share[3]={handover:true};
  assert.equal(api.sharedDay(saved,'handover'),'Pace for tomorrow: A slower pace');
  assert.equal(api.sharedDay(saved,'sunday'),'');
  click({clearPace:''});
  assert.equal(clear.hidden,true);
  assert.equal(output.textContent,'Not recorded');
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

test('Assistance and anxiety retain continuous positions with compatible recorded categories',()=>{
  const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
  const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function main(){'));
  const events=src.slice(src.indexOf('  function wire(el){'),src.indexOf('  async function saveDay(){'));
  const output={},clear={},anxietyOutput={};
  const ctx={crypto,saving:false,dayMessage:'',dirty:false,draw:()=>{},formatDate:v=>v,safe:String,dayOpen:new Set([0,1,2]),rows:[],showDayPreview:false,data:null,monthSourceData:null,document:{getElementById:()=>anxietyOutput}};
  const api=runInNewContext(helpers+events+';({blankDay,wire,dailyRecord,asDaily,dayMarkup})',ctx);
  const day=ctx.dailyDraft=api.blankDay('2026-12-08');
  assert.match(api.dayMarkup(),/id="records-anxiety-label">Not recorded<\/output>/);
  const assistance={value:'2.74',matches:q=>q==='[data-day-assistance]',setAttribute(){},focus(){}};
  const anxiety={value:'3.46',dataset:{},matches:q=>q==='[data-day-anxiety]',setAttribute(){}};
  const group={querySelector:q=>q==='[data-day-assistance]'?assistance:q==='output'?output:clear,querySelectorAll:()=>[]};
  const el={querySelector:q=>q==='.day-assistance'?group:q==='[data-day-assistance]'?assistance:null,querySelectorAll:()=>[]};
  api.wire(el);el.oninput({target:assistance});el.oninput({target:anxiety});
  assert.equal(assistance.value,'2.74');assert.equal(day.anxiety,3);
  assert.equal(day.sliderPositions.assistance,2.74);assert.equal(day.sliderPositions.anxiety,3.46);
  const saved=api.asDaily(api.dailyRecord(day));assert.equal(saved.sliderPositions.assistance,2.74);assert.equal(saved.sliderPositions.anxiety,3.46);
  ctx.dailyDraft=saved;const html=api.dayMarkup();
  assert.match(html,/data-day-assistance[^>]*step="any" value="2.74"/);
  assert.match(html,/step="any"[^>]*data-day-anxiety value="3.46"/);
  anxiety.value="0";el.oninput({target:anxiety});
  assert.equal(saved.sliderPositions.anxiety,0);assert.equal(saved.anxiety,1);
  assert.match(api.dayMarkup(),/id="records-anxiety-label">Not anxious<\/output>/);
});

test('Handover text label updates from the exact nightly recipient lookup',()=>{
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function main(){'));
 let success,requestArgs;const label={textContent:''};
 const run={withSuccessHandler(fn){success=fn;return this},withFailureHandler(){return this},SUPPORT_APP_nextVisitor(...args){requestArgs=args}};
 const ctx={crypto,window:{google:{script:{run}}},google:{script:{run}},view:'personal',allowed:true,recordsTab:'day',document:{getElementById:()=>label},dailyDraft:{date:'2026-12-10'}};
 const api=runInNewContext(helpers+';({handoverRecipientLabel,loadDayHandoverRecipient})',ctx);
 assert.equal(api.handoverRecipientLabel('2026-12-10'),'Anything specific for the next person');
 api.loadDayHandoverRecipient('2026-12-10');assert.deepEqual(requestArgs,['2026-12-10','','nightly']);
 success({name:'Example worker'});assert.equal(label.textContent,'Anything specific for Example worker');
 assert.equal(api.handoverRecipientLabel('2026-12-11'),'Anything specific for the next person');
});
