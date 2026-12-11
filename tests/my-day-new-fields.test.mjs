import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {validateRecord} from '../lib/personal-records.mjs';
const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function dayMarkup(){'));
const events=src.slice(src.indexOf('  function wire(el){'),src.indexOf('  async function saveDay(){'));
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function context(){
  const scope={crypto,formatDate:String,safe:escape,rows:[],saving:false,dirty:false,showDayPreview:true,dayMessage:''};
  const api=runInNewContext(helpers+events+';({blankDay,wire,dailyRecord,asDaily,sharedDay,extraDayMarkup,extraDayLines,moodColor,moodSelection})',scope);
  const day=scope.dailyDraft=api.blankDay('2026-12-09');
  return {scope,api,day};
}
test('new fields are optional and older entries remain unchanged',()=>{
  const {api,day}=context();
  assert.match(api.extraDayMarkup(day),/Not recorded/);
  assert.doesNotMatch(api.extraDayMarkup(day),/ checked/);
  day.ratings.pain='Usual';
  const saved=api.asDaily(api.dailyRecord(day));
  assert.equal(saved.extraDay,undefined);
  assert.equal(saved.ratings.pain,'Usual');
  assert.equal(api.sharedDay(saved,'handover'),'');
});
test('new fields save, reopen, update and remain private',()=>{
  const {api,day,scope}=context();
  const drafts=['handover','sunday'].map(draftFor=>({dataset:{draftFor}}));
  const root={querySelectorAll:s=>s==='[data-draft-for]'?drafts:[],querySelector:()=>null};
  api.wire(root);
  const change=(dataset,checked)=>root.onchange({target:{dataset,checked,matches:()=>false}});
  const input=(dataset,value)=>root.oninput({target:{dataset,value,matches:()=>false}});
  const click=dataset=>root.onclick({target:{closest:()=>({dataset})}});
  input({moodRange:'darkness'},68);
  input({extraNote:'mood'},'My own meaning');
  click({extraMedication:'Twice or more',extraMedicationGroup:'medicationDaytime'});
  click({extraMedication:'Took late',extraMedicationGroup:'medicationSleep'});
  input({extraNote:'medication'},'My medication record');
  change({extraRisk:'Feeling distressed and existential dread'},true);
  input({extraNote:'risks'},'My risk record');
  assert.equal(scope.dirty,true);
  assert.equal(api.sharedDay(day,'handover'),'');
  day.share[0]={handover:true};
  assert.equal(api.sharedDay(day,'handover'),'');
  // Old sharing selections must not silently include these fields in drafts.
  day.extraDay.share={mood:{handover:true},risks:{sunday:true}};
  const saved=api.asDaily(validateRecord(api.dailyRecord(day)));
  assert.equal(saved.extraDay.mood.darkness,68);
  assert.equal(saved.extraDay.medicationDaytime,'Twice or more');
  assert.equal(saved.extraDay.medicationSleep,'Took late');
  assert.match(api.extraDayMarkup(saved),/data-extra-medication="Twice or more" data-extra-medication-group="medicationDaytime" aria-pressed="true"/);
  assert.match(api.extraDayMarkup(saved),/data-extra-risk="Feeling distressed and existential dread" checked/);
  assert.equal(api.sharedDay(saved,'handover'),'');
  assert.equal(api.sharedDay(saved,'sunday'),'');
  assert.doesNotMatch(api.extraDayMarkup(saved),/data-extra-share|Add this to/);
  assert.equal(saved.extraDay.notes.mood,'My own meaning');
  assert.equal(saved.extraDay.notes.risks,'My risk record');
  scope.dailyDraft=saved;
  click({moodClear:''});
  input({extraNote:'mood'},'');
  assert.equal(api.asDaily(api.dailyRecord(saved)).extraDay.mood,undefined);
  assert.equal(api.sharedDay(saved,'handover'),'');
});
test('blue colour wheel and note escaping',()=>{
  const {api,day}=context();
  for(const angle of [0,90,180,270,360])for(const radius of [0,50,100])for(const darkness of [0,50,100]){
    const color=api.moodColor({angle,radius,darkness});
    assert.match(color,/^#[0-9a-f]{6}$/);
    const r=parseInt(color.slice(1,3),16),b=parseInt(color.slice(5,7),16);
    assert.ok(b>=r);
  }
  const rgb=c=>c.slice(1).match(/../g).map(x=>parseInt(x,16));
  for(const angle of [0,90,180,270,360]){
    const light=rgb(api.moodColor({angle,radius:100,darkness:0}));
    const dark=rgb(api.moodColor({angle,radius:100,darkness:100}));
    assert.ok(Math.max(...light)-Math.min(...light)<=115,'softened blue saturation');
    assert.ok(light.reduce((x,y)=>x+y)>dark.reduce((x,y)=>x+y),'darkness still works');
  }
  assert.equal(api.moodSelection({angle:361,radius:0,darkness:10}),null);
  day.extraDay={notes:{mood:'<example>'}};
  assert.match(api.extraDayLines(day).mood,/<example>/);
  assert.doesNotMatch(api.extraDayMarkup(day),/<example>/);
  assert.match(src,/day-worries-only.*extraDayMarkup\(d,'worries'\)/);
  assert.match(src,/day-wellbeing-layout.*extraDayMarkup\(d,'mood'\).*extraDayMarkup\(d,'medication'\)/);
});

test('calendar choices are date scoped and appointment types have tailored choices',()=>{
  const scope={formatDate:String,safe:escape,crypto,rows:[],effects:{}};
  const api=runInNewContext(helpers+';({dayCalendarAppointments,appointmentCalendarOptions,appointmentTypeFor,appointmentTypeOptions,appointmentChangeOptions,blankDay,dailyRecord,asDaily})',scope);
  const day=api.blankDay('2026-12-09');
  const calendar={events:[
    {id:'1',day:day.date,title:'Speech pathology',time:'10:00',type:'Appointment'},
    {id:'2',day:day.date,title:'Neurophysiotherapy',time:'13:00',type:'Appointment'},
    {id:'3',day:'2026-12-10',title:'Psychology',type:'Appointment'},
    {id:'4',day:day.date,title:'Worker',type:'Regular'},
    {id:'5',day:day.date,title:'Cancelled GP',type:'Cancelled appointment'}
  ]};
  assert.deepEqual(Array.from(api.dayCalendarAppointments(day.date,calendar),e=>e.id),['1','2']);
  assert.match(api.appointmentCalendarOptions(day,calendar),/10:00 · Speech pathology/);
  assert.doesNotMatch(api.appointmentCalendarOptions(day,calendar),/Psychology|Worker|Cancelled GP/);
  assert.equal(api.appointmentTypeFor('Neurophysiotherapy'),'Neurophysiotherapy');
  assert.equal(api.appointmentTypeFor('Speech pathology'),'Speech pathology');
  day.appointment=true;
  day.appointmentEvent=api.dayCalendarAppointments(day.date,calendar)[0];
  day.appointmentType='Speech pathology';
  day.notes.appointment=day.appointmentEvent.title;
  day.choices.appointmentChanges=['Swallowing','Legacy choice'];
  const result=api.asDaily(api.dailyRecord(day));
  assert.equal(result.appointmentEvent.id,'1');
  assert.equal(result.appointmentType,'Speech pathology');
  assert.match(api.appointmentCalendarOptions(result,null),/value="1" selected/);
  assert.match(api.appointmentTypeOptions(result),/value="Speech pathology" selected/);
  assert.ok(api.appointmentChangeOptions(result,result.choices.appointmentChanges).includes('AAC'));
  assert.ok(api.appointmentChangeOptions(result,result.choices.appointmentChanges).includes('Legacy choice'));
  assert.ok(!api.appointmentChangeOptions(result).includes('Balance'));
  result.appointmentType='Neurophysiotherapy';
  assert.ok(api.appointmentChangeOptions(result).includes('Balance'));
  assert.ok(!api.appointmentChangeOptions(result).includes('AAC'));
});

test('Appointment name is an editable autofilled text field, with the type dropdown retained',()=>{
  assert.doesNotMatch(src,/data-day-calendar-appointment/);
  assert.match(src,/data-day-appointment-type/);
  assert.match(src,/aria-label="Appointment or practitioner" data-day-note="appointment"/);
  assert.match(src,/Appointment effectiveness/);
  assert.match(src,/Appointment changes/);
});
test('risk choices are updated and saved legacy choices remain visible',()=>{
  const {api,day}=context();
  const html=api.extraDayMarkup(day);
  assert.deepEqual([...html.matchAll(/data-extra-risk="([^"]+)"/g)].map(m=>m[1]),['Physical injury','Not eating or drinking enough','Feeling distressed and existential dread','Isolating myself or not going out','Pain getting worse','Difficulty communicating','Not showering or looking after myself','Unhelpful hyperfixating']);
  day.extraDay={risks:['Falls or physical injury','Other']};
  assert.match(api.extraDayMarkup(day),/data-extra-risk="Falls or physical injury" checked/);
  assert.match(api.extraDayLines(day).risks,/Falls or physical injury, Other/);
});

test('ordinary owner launch opens My Day without changing explicit links or worker access',()=>{
  const start=src.indexOf('  function openMyDayOnLaunch(');
  const end=src.indexOf("  rpc('Access').then",start);
  const open=runInNewContext(src.slice(start,end)+';openMyDayOnLaunch');
  assert.equal(open(true,true,'submit',false,false),true);
  assert.equal(open(false,true,'submit',false,false),false);
  assert.equal(open(true,false,'submit',false,false),false);
  assert.equal(open(true,true,'calendar',false,false),false);
  assert.equal(open(true,true,'submit',true,false),false);
  assert.equal(open(true,true,'submit',false,true),false);
});

test('additional text fields are collapsed by default and saved notes stay accessible',()=>{
 const {api,day}=context();
 day.extraDay={notes:{mood:'Saved'}};
 const html=api.extraDayMarkup(day);
 for(const key of ['medication','risks'])assert.match(html,new RegExp('data-day-text="extra-'+key+'" >'));
 assert.doesNotMatch(html,/data-extra-note="mood"|Anything about my mood today/);
 assert.match(api.extraDayLines(day).mood,/Saved/);
 assert.match(html,/data-mood-status>Not recorded<\/span><button[^>]+data-mood-clear>Clear<\/button>/);
});

test('blue colour wheel is continuous at the join',()=>{
 const {api}=context();
 for(const radius of [10,50,100])for(const darkness of [0,30,100]){
  assert.equal(api.moodColor({angle:0,radius,darkness}),api.moodColor({angle:360,radius,darkness}));
  assert.equal(api.moodColor({angle:0.01,radius,darkness}),api.moodColor({angle:359.99,radius,darkness}));
 }
});

test('mood wheel has no separate sliders',()=>{
 const {api,day}=context();const html=api.extraDayMarkup(day);
 assert.doesNotMatch(html,/data-mood-range=|Blue tone|Colour intensity|>Darkness</);
 assert.match(html,/tabindex="0" aria-label="Blue mood colour wheel/);
});

test('blue wheel ranges from light blue to navy and almost black',()=>{
 const {api}=context();const rgb=c=>c.slice(1).match(/../g).map(x=>parseInt(x,16));
 const light=rgb(api.moodColor({angle:0,radius:100,darkness:15}));
 const navy=rgb(api.moodColor({angle:180,radius:10,darkness:15}));
 const black=rgb(api.moodColor({angle:0,radius:0,darkness:15}));
 assert.ok(Math.min(...light)>170);
 assert.ok(navy[2]>navy[0]&&Math.max(...navy)<85);
 assert.ok(Math.max(...black)<10);
});

test('middle of wheel has an even transition between light and dark',()=>{
 const {api}=context();const rgb=c=>c.slice(1).match(/../g).map(x=>parseInt(x,16));
 const mid=rgb(api.moodColor({angle:180,radius:50,darkness:15}));
 const mean=x=>x.reduce((a,b)=>a+b)/3;
 const inner=rgb(api.moodColor({angle:180,radius:0,darkness:15}));
 const outer=rgb(api.moodColor({angle:180,radius:100,darkness:15}));
 assert.ok(Math.abs(mean(mid)-(mean(inner)+mean(outer))/2)<15);
});

test('daytime and sleep medication groups are independent, old answers are retained',()=>{
 const {api,day}=context();day.extraDay={medication:'Needed and took',medicationDaytime:'None',medicationSleep:'Not enough'};
 const html=api.extraDayMarkup(day);
 assert.match(html,/<legend>Daytime<\/legend>/);
 assert.match(html,/<legend>Last night<\/legend>/);
 assert.match(html,/data-extra-medication="None" data-extra-medication-group="medicationDaytime" aria-pressed="true"/);
 assert.match(html,/data-extra-medication="None" data-extra-medication-group="medicationSleep" aria-pressed="false"/);
 assert.match(html,/Previous answer. Needed and took/);
 assert.match(api.extraDayLines(day).medication,/Last night medication: Not enough/);
});

test('Appointment text autofills from the calendar only when selected and preserves manual changes',()=>{
 const scope={crypto,formatDate:String,safe:escape,rows:[]};
 const api=runInNewContext(helpers+';({blankDay,prefillDayAppointment})',scope);
 const d=api.blankDay('2026-12-09');
 const calendar={events:[{id:'1',day:d.date,title:'Speech pathology',time:'10:00',type:'Appointment'},{id:'2',day:d.date,title:'Cancelled GP',type:'Cancelled appointment'}]};
 assert.equal(api.prefillDayAppointment(d,calendar),false);d.appointment=true;
 assert.equal(api.prefillDayAppointment(d,calendar),true);assert.equal(d.notes.appointment,'Speech pathology');assert.equal(d.appointmentType,'Speech pathology');
 d.notes.appointment='';assert.equal(api.prefillDayAppointment(d,calendar),false);assert.equal(d.notes.appointment,'');
});


test('Georgia notes navigation is owner-only and opens the records overview while My Day retains its default',()=>{
 const start=src.indexOf('  function renderGeorgiaNotesNavigation(){');
 const end=src.indexOf('  const originalNoteShortcut=',start);
 let added=null,removed=false,clicked=null,goArgs=null;
 const nav={querySelector:()=>({after:link=>{added=link;link.isConnected=true;}}),append:link=>{added=link;}};
 const scope={allowed:false,view:'support',saving:false,dirty:false,confirm:()=>true,document:{getElementById:id=>id==='nav'?nav:id==='georgia-notes-nav'?added:null,createElement:()=>({dataset:{},setAttribute(){},addEventListener:(name,cb)=>{clicked=cb;},remove(){removed=true;added=null;}})},window:{go:(...args)=>{goArgs=args;scope.view='personal';},nav(){}},navigateFromShell(){}};
 const render=runInNewContext(src.slice(start,end)+';renderGeorgiaNotesNavigation',scope);
 render();assert.equal(added,null);
 scope.allowed=true;render();assert.equal(added.title,"Georgia's Records");
 clicked({preventDefault(){},stopImmediatePropagation(){}});assert.deepEqual(goArgs,['personal','review']);
 scope.allowed=false;render();assert.equal(removed,true);assert.equal(added,null);
 assert.match(src,/if\(\(recordsTab==='trends'\|\|recordsTab==='review'\)&&!financeToken\)/);
});


test('private overall rating and goal outcome round trip without changing handover or Sunday fields',()=>{
  const {api,day}=context();
  day.dayRating='harder';day.notes.outcome='I completed my practice with support.';
  const saved=api.asDaily(validateRecord(api.dailyRecord(day)));
  assert.equal(saved.dayRating,'harder');
  assert.equal(saved.notes.outcome,day.notes.outcome);
  saved.share[0]={sunday:true,handover:true};
  saved.share[1]={sunday:true,handover:true};
  assert.equal(api.sharedDay(saved,'handover'),'');
  assert.equal(api.sharedDay(saved,'sunday'),'');
  delete saved.dayRating;delete saved.notes.outcome;saved.dayRating='usual';
  assert.equal(api.asDaily(validateRecord(api.dailyRecord(saved))).dayRating,'usual');
});
