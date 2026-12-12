import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {adaptPersonalNotes} from '../public/records-note-adapter.js';
import {packHTML,packCandidates} from '../public/records/personal-pack.js';

const today='2026-12-13',month='2026-12';
const day=(id,date,patch={})=>({id,date,ratings:{},choices:{},notes:{},share:{},...patch});
function fixture(){
 const days=adaptPersonalNotes([
  day('a','2026-12-10',{supportHours:2,choices:{goals:['Home and daily activities'],helped:['Laundry']},notes:{goals:'My written goal',support:'Support enabled laundry',maintained:'Maintained a routine',outcome:'Original outcome',wellbeing:'My own note'},reviewContext:'Dated context <original>',extraDay:{risks:['Physical injury'],worryReasons:['Fatigue or poor sleep'],notes:{risks:'My written risk details'}}}),
  day('b','2026-12-11',{notes:{goals:'Unselected goal',wellbeing:'Private unselected note'},extraDay:{risks:['Unselected risk']}}),
  day('c','2026-11-20',{notes:{goals:'Earlier goal'},extraDay:{risks:['Earlier risk']}}),
  day('d','2026-12-09',{ratings:{pain:'More'},notes:{wellbeing:'Rating alone is not a risk statement'}}),
 ]);
 const shifts=[{id:'5',date:'2026-12-10',worker:'Example worker',text:'Original shift text <verbatim>'},{id:'6',date:'2026-12-11',worker:'Other worker',text:'Unselected shift'}];
 const goalRiskRecords=[{id:'goal-1',kind:'goal',date:'2026-12-03',title:'Saved goal',notes:'Goal text',outcome:'Goal outcome',status:'ongoing'},
  {id:'risk-1',kind:'risk',date:'2026-12-04',title:'Saved risk',notes:'Risk text',outcome:'Risk outcome',status:'review'}];
 return {rows:days.filter(d=>d.date.startsWith(month)),allRows:days,month,today,shifts,goalRiskRecords,selectedDates:new Set(['2026-12-10','2026-11-20']),selectedRecords:new Set(['goal-1','risk-1']),selectedShifts:new Map([['5',shifts[0]]]),packQuery:'',packFilter:'all'};
}
test('adapter preserves dated goal, support and risk wording without inferring risks from ratings',()=>{
 const p=fixture(),row=p.allRows.find(r=>r.date==='2026-12-10');
 assert.equal(row.goalDetails,'My written goal');
 assert.equal(row.supportEnabled,'Support enabled laundry');
 assert.equal(row.supportMaintained,'Maintained a routine');
 assert.deepEqual(row.riskChoices,['Physical injury']);
 assert.deepEqual(row.riskReasons,['Fatigue or poor sleep']);
 assert.equal(row.riskDetails,'My written risk details');
 assert.equal(row.reviewContext,'Dated context <original>');
 assert.deepEqual(p.allRows.find(r=>r.date==='2026-12-09').riskChoices,[]);
});
test('pack preview has three focused sections with selected dated My day sources and original worker wording',()=>{
 const props=fixture(),html=packHTML(props);
 const part=html.slice(html.indexOf('class="pp-preview"'));
 assert.deepEqual([...part.matchAll(/<section class="pp-evidence-section pp-([^"]+)"/g)].map(m=>m[1]),['goals','risks','shifts']);
 assert.match(part,/My written goal/);
 assert.match(part,/Dated context &lt;original&gt;/);
 assert.match(part,/Support enabled laundry/);
 assert.match(part,/Maintained a routine/);
 assert.match(part,/Physical injury/);
 assert.match(part,/Fatigue or poor sleep/);
 assert.match(part,/My written risk details/);
 assert.match(part,/Original shift text &lt;verbatim&gt;/);
 assert.match(part,/Saved goal/);
 assert.match(part,/Saved risk/);
 assert.match(part,/Earlier goal/);
 assert.doesNotMatch(part,/Unselected goal|Unselected risk|Unselected shift|Private unselected note/);
 assert.match(html,/20 November 2026 to 10 December 2026/);
 assert.match(html,/2 hours of support recorded across 1 selected day/);
});
test('source and search filters affect only candidates from the selected month',()=>{
 const props=fixture();
 let r=packCandidates({...props,packFilter:'risks'});
 assert.deepEqual(r.days.map(x=>x.date),['2026-12-11','2026-12-10']);
 assert.deepEqual(r.records.map(x=>x.id),['risk-1']);
 assert.equal(r.shifts.length,0);
 r=packCandidates({...props,packFilter:'goals',packQuery:'My written goal'});
 assert.deepEqual(r.days.map(x=>x.date),['2026-12-10']);assert.equal(r.records.length,0);
 r=packCandidates({...props,packFilter:'shifts',packQuery:'example worker'});
 assert.deepEqual(r.shifts.map(x=>x.id),['5']);
 r=packCandidates({...props,packFilter:'selected'});
 assert.deepEqual(r.days.map(x=>x.date),['2026-12-10']);
 assert.deepEqual(r.records.map(x=>x.id),['risk-1','goal-1']);
 assert.deepEqual(r.shifts.map(x=>x.id),['5']);
});
test('download uses the same selected evidence, including all dated context, and never includes unselected source records',async()=>{
 const source=readFileSync(new URL('../public/records/personal-pack.js',import.meta.url),'utf8').replace(/export function/g,'function');
 let blob,filename='',clicked=false;
 const link={click(){clicked=true;filename=this.download;},remove(){}};
 const scope={Blob,URL:{createObjectURL(b){blob=b;return 'blob:test';},revokeObjectURL(){}},document:{createElement(){return link;},body:{appendChild(){}}},setTimeout:fn=>fn()};
 const api=runInNewContext(source+';({downloadPersonalPack})',scope);
 const props=fixture();assert.equal(api.downloadPersonalPack(props),true);
 assert.equal(clicked,true);assert.match(filename,/2026-11-20-to-2026-12-10\.html$/);
 const html=await blob.text();
 for(const text of ['My written goal','Physical injury','Fatigue or poor sleep','My written risk details','Dated context &lt;original&gt;','Original shift text &lt;verbatim&gt;','Saved goal','Saved risk','Earlier goal'])assert.ok(html.includes(text),text);
 assert.doesNotMatch(html,/data-personal=|Unselected goal|Unselected risk|Unselected shift|Private unselected note/);
 props.selectedDates.clear();props.selectedRecords.clear();props.selectedShifts.clear();
 assert.equal(api.downloadPersonalPack(props),false);
});
test('bulk selection is limited to the same visible candidates and clear does not alter sources',()=>{
 const props=fixture(),source=readFileSync(new URL('../public/records/review.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export function/g,'function');
 const handlers={},status={textContent:''},view={innerHTML:'',addEventListener(e,fn){handlers[e]=fn;},querySelector(s){return s==='[role="status"]'?status:null;}};
 const state={...props,view,host:{replaceChildren(){},querySelector(){return null;}},section:'pack',rows:props.allRows,goalRiskRecords:props.goalRiskRecords,openPanels:new Set(),packFilter:'risks',packQuery:'Physical injury'};
 const run=runInNewContext(source+';attachHandlers',{packCandidates,packHTML});
 run(state);
 const click=personal=>handlers.click({target:{closest(){return{dataset:{personal}};}}});
 // The search matches only one My day date; nothing else is selected or removed.
 click('pack-remove-shown');
 assert.deepEqual([...state.selectedDates],['2026-11-20']);assert.equal(state.selectedRecords.size,2);assert.equal(state.selectedShifts.size,1);
 click('pack-select-shown');assert.ok(state.selectedDates.has('2026-12-10'));assert.equal(state.selectedDates.size,2);
 click('pack-clear');assert.equal(state.selectedDates.size,0);assert.equal(state.selectedRecords.size,0);assert.equal(state.selectedShifts.size,0);
 assert.equal(state.rows.length,4);assert.equal(state.goalRiskRecords.length,2);assert.equal(state.shifts.length,2);
});
