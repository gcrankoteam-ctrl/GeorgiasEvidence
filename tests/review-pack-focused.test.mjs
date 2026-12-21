import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {adaptPersonalNotes} from '../public/records-note-adapter.js';
import {workerEnteredPassages,specificWorkerExample,workerCapacityEvidence,workerFunctionalEvidence,packHTML,packCandidates,selectedEvidence,combinedReviewHTML,combinedShiftRows,downloadPersonalPack,prepareCombinedShiftAppendix,reviewPlanYear,reviewPlanRange} from '../public/records/personal-pack.js';
import {reportEditorHTML,reportPreviewHTML,hasReportDraft,reportStatus,newReportDraft,recordedGoalChoices,reportSources,reportSignature,reportReviewed,reportFields,emptyReportGoal,generateAutomaticReport,syncAutomaticDraft,markReportEdited} from '../public/records/personal-report.js';

const today='2026-12-13',month='2026-12';
const day=(id,date,patch={})=>({id,date,ratings:{},choices:{},notes:{},share:{},...patch});
function fixture(){
 const days=adaptPersonalNotes([
  day('a','2026-12-10',{supportHours:2,choices:{goals:['Home and daily activities'],helped:['Laundry']},notes:{goals:'My written goal',support:'Support enabled laundry',maintained:'Maintained a routine',outcome:'Original outcome',wellbeing:'My own note'},reviewContext:'Dated context <original>',extraDay:{risks:['Physical injury'],worryReasons:['Fatigue or poor sleep'],notes:{risks:'My written risk details'}}}),
  day('b','2026-12-11',{notes:{goals:'Unselected goal',wellbeing:'Private unselected note'},extraDay:{risks:['Unselected risk']}}),
  day('c','2026-11-20',{notes:{goals:'Earlier goal'},extraDay:{risks:['Earlier risk']}}),
  day('d','2026-12-09',{ratings:{pain:'More'},notes:{wellbeing:'Rating alone is not a risk statement'}}),
 ]);
 const shifts=[{id:'5',date:'2026-12-10',worker:'Example worker',text:'Original shift text <verbatim>',minutes:180},{id:'6',date:'2026-12-11',worker:'Other worker',text:'Unselected shift'}];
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
 assert.deepEqual([...part.matchAll(/<section class="pp-evidence-section pp-([^"]+)"/g)].map(m=>m[1]),['days','records','shifts']);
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
const shiftAppendix=rows=>({identity:'',markup:rows.map(row=>'<article class="note"><h3>'+String(row.worker).replace(/</g,'&lt;')+'</h3><p>'+String(row.text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</p></article>').join('')});
test('combined PDF download includes all selected dated context, preserves original shift information and never includes excluded records',async t=>{
 const props=fixture();
 const original={...props.shifts[0],original:{row:5,date:'10 Dec 2026',hours:'3',submittedAt:'2026-12-10T09:00:00Z',dayLabels:['Laundry'],reviewedEvidence:['Domestic support']}};
 props.selectedShifts.set('5',original);
 const previous={id:'7',date:'2026-11-20',worker:'Earlier worker',text:'Earlier worker note',minutes:60,original:{row:7,submittedAt:'2026-11-20T09:00:00Z'}};
 props.selectedShifts.set(previous.id,previous);
 const rows=combinedShiftRows(props);assert.equal(rows.length,2);assert.equal(rows[1].submittedAt,original.original.submittedAt);assert.deepEqual(rows[1].dayLabels,['Laundry']);assert.deepEqual(rows[1].reviewedEvidence,['Domestic support']);
 let filename='',clicked=false,html='',builds=0;
 const link={click(){clicked=true;filename=this.download;},remove(){}};
 const originalDoc=globalThis.document,create=URL.createObjectURL,revoke=URL.revokeObjectURL,timeout=globalThis.setTimeout;
 globalThis.document={createElement(){return link;},body:{appendChild(){}}};URL.createObjectURL=()=> 'blob:test';URL.revokeObjectURL=()=>{};globalThis.setTimeout=fn=>fn();
 t.after(()=>{globalThis.document=originalDoc;URL.createObjectURL=create;URL.revokeObjectURL=revoke;globalThis.setTimeout=timeout;});
 const options={prepareAppendix:shiftAppendix,buildPdf:async markup=>{builds++;html=markup;return new Blob(['%PDF-1.4'],{type:'application/pdf'});}};
 assert.equal(await downloadPersonalPack(props,options),true);assert.equal(builds,1);assert.equal(clicked,true);assert.match(filename,/2026-11-20-to-2026-12-10\.pdf$/);
 for(const text of ['My written goal','Physical injury','Fatigue or poor sleep','My written risk details','Dated context &lt;original&gt;','Original shift text &lt;verbatim&gt;','Earlier worker note','Saved goal','Saved risk','Earlier goal'])assert.ok(html.includes(text),text);
 assert.equal((html.match(/Original shift text &lt;verbatim&gt;/g)||[]).length,1);
 assert.doesNotMatch(html,/data-personal=|Unselected goal|Unselected risk|Unselected shift|Private unselected note|Monthly tracker|pp-print-month/);
 clicked=false;assert.equal(await downloadPersonalPack(props,{...options,isCurrent:()=>false}),false);assert.equal(clicked,false);
 props.selectedDates.clear();props.selectedRecords.clear();props.selectedShifts.clear();
 assert.equal(await downloadPersonalPack(props,options),false);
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

test('report draft uses recorded goals as editable adult goal starters and links only the selected goal sources',()=>{
 const props=fixture(),selection=selectedEvidence(props),draft=newReportDraft();
 const choices=recordedGoalChoices(selection);
 const goal=choices.find(c=>c.label==='Home and daily activities');
 assert.ok(goal.wording.includes('personal care'));
 assert.deepEqual(goal.sources,['day:2026-12-10']);
 assert.deepEqual(choices.find(c=>c.label==='Saved goal').sources,['record:goal-1']);
 assert.doesNotMatch(JSON.stringify(choices),/Unselected goal/);
 const editor=reportEditorHTML(selection,draft);
 for(const label of ['Functional impact and assistance','Support needed and why','Proposed frequency','Proposed duration','Maintaining existing capacity','Progress and outcomes','Barriers and risks','What happens without support','How to assess outcomes','Relevant NDIS goals'])assert.ok(editor.includes(label),label);
 assert.match(editor,/confirm against your actual plan/);
 assert.match(editor,/I have reviewed this draft and the selected evidence/);
 assert.equal(hasReportDraft(draft),false);
 assert.doesNotMatch(reportPreviewHTML(selection,draft,true),/Proposed frequency/);
});
test('report preview includes only participant-authored recommendations, exact linked sources and an honest missing field status',()=>{
 const props=fixture(),selection=selectedEvidence(props),draft=newReportDraft(),goal=draft.goals[0];
 Object.assign(goal.fields,{goal:'My exact plan goal',impact:'I need support with a task.',support:'My requested assistance',frequency:'Three visits each week',duration:'One hour per visit',progress:'Maintained my routine',barriers:'Recorded challenge',withoutSupport:'My concern without support',measure:'My outcome measure'});
 goal.sources=['day:2026-12-10','shift:5'];
 const preview=reportPreviewHTML(selection,draft);
 assert.match(preview,/My exact plan goal/);
 assert.match(preview,/Three visits each week/);
 assert.match(preview,/One hour per visit/);
 assert.match(preview,/10 Dec 2026 · My day note/);
 assert.match(preview,/10 Dec 2026 · Shift note · Example worker/);
 assert.doesNotMatch(preview,/Other worker|Unselected goal|Earlier goal/);
 assert.equal(reportReviewed(selection,draft),false);
 draft.reviewedSignature=reportSignature(selection,draft);
 assert.equal(reportReviewed(selection,draft),true);
 assert.match(reportPreviewHTML(selection,draft),/Participant marked this draft reviewed/);
 delete goal.fields.frequency;
 assert.equal(reportReviewed(selection,draft),false);
 assert.match(reportPreviewHTML(selection,draft),/Proposed frequency<\/dt><dd class="pp-report-missing">Not specified/);
 draft.reviewedSignature=reportSignature(selection,draft);
 props.selectedShifts.clear();
 const changed=selectedEvidence(props);
 assert.equal(reportReviewed(changed,draft),false);
 assert.match(reportPreviewHTML(changed,draft),/previously linked source is no longer selected/);
 assert.doesNotMatch(reportPreviewHTML(changed,draft),/Example worker/);
});
test('printable report contains authored draft wording, review status and the original selected evidence, never unselected notes',async()=>{
 const props=fixture(),draft=newReportDraft();props.reportDraft=draft;
 draft.goals[0].fields.goal='Example plan goal';
 draft.goals[0].fields.support='Written recommendation <review>';
 draft.goals[0].fields.frequency='Two visits a week';
 draft.goals[0].sources=['record:goal-1'];
 draft.reviewedSignature=reportSignature(selectedEvidence(props),draft);
 const html=combinedReviewHTML(props,shiftAppendix(combinedShiftRows(props)));
 assert.match(html,/Support needs and functional impact/);
 assert.match(html,/Written recommendation &lt;review&gt;/);
 assert.match(html,/Two visits a week/);
 assert.match(html,/marked this draft reviewed/);
 assert.match(html,/Original shift text &lt;verbatim&gt;/);
 assert.match(html,/My written risk details/);
 assert.doesNotMatch(html,/Unselected shift|Unselected risk|data-personal=/);
});
test('report editing and source linking update state and invalidate a reviewed draft without altering records',()=>{
 const props=fixture(),draft=newReportDraft(),selection=selectedEvidence(props);
 const handlers={},status={textContent:''},preview={innerHTML:''},reviewed={checked:false,disabled:false};
 const view={innerHTML:'',addEventListener(e,fn){handlers[e]=fn;},querySelector(s){if(s==='[data-report-preview]')return preview;if(s==='[data-report-status]')return status;if(s==='[data-personal="report-reviewed"]')return reviewed;return null;}};
 const state={...props,view,host:{replaceChildren(){},querySelector(){return null;}},section:'pack',rows:props.allRows,goalRiskRecords:props.goalRiskRecords,openPanels:new Set(['report']),reportDraft:draft};
 const src=readFileSync(new URL('../public/records/review.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export function/g,'function');
 const api=runInNewContext(src+';attachHandlers',{packCandidates,packHTML,selectedEvidence,newReportDraft,emptyReportGoal,reportFields,recordedGoalChoices,reportSources,reportSignature,reportReviewed,reportPreviewHTML,reportStatus,syncAutomaticDraft,markReportEdited,hasReportDraft});
 api(state);
 const options=recordedGoalChoices(selection),idx=options.findIndex(c=>c.label==='Home and daily activities');
 handlers.change({target:{value:String(idx),dataset:{personal:'report-use-goal',goal:'g1'}}});
 assert.match(draft.goals[0].fields.goal,/personal care/);
 assert.deepEqual([...draft.goals[0].sources],['day:2026-12-10']);
 handlers.input({target:{value:'My exact support recommendation',dataset:{personal:'report-field',goal:'g1',field:'support'}}});
 assert.equal(draft.goals[0].fields.support,'My exact support recommendation');
 assert.match(preview.innerHTML,/My exact support recommendation/);
 handlers.change({target:{checked:true,value:'',dataset:{personal:'report-reviewed'}}});
 assert.ok(draft.reviewedSignature);assert.equal(reviewed.checked,true);
 handlers.input({target:{value:'Changed support recommendation',dataset:{personal:'report-field',goal:'g1',field:'support'}}});
 assert.equal(draft.reviewedSignature,'');assert.equal(reviewed.checked,false);
 handlers.change({target:{checked:true,value:'shift:5',dataset:{personal:'report-source',goal:'g1'},closest(){return null;}}});
 assert.ok(draft.goals[0].sources.includes('shift:5'));
 assert.equal(state.rows.length,4);assert.equal(state.goalRiskRecords.length,2);assert.equal(state.shifts.length,2);
});

test('deployed static handler serves the report module imported by the private records UI',async()=>{
 const {createHandler}=await import('../deno-server.mjs');
 const {readFile}=await import('node:fs/promises');
 const route=createHandler({readFile});
 for(const path of ['/records/review.js','/records/personal-pack.js','/records/personal-report.js','/records-note-adapter.js']){
   const response=await route(new Request('https://app.example'+path));
   assert.equal(response.status,200,path);
   assert.match(response.headers.get('content-type'),/^text\/javascript/);
   assert.ok((await response.text()).length>100);
 }
 const css=await route(new Request('https://app.example/records/personal-pack.css'));
 assert.equal(css.status,200);assert.match(css.headers.get('content-type'),/^text\/css/);
 const privateFile=await route(new Request('https://app.example/lib/api-core.mjs'));
 assert.equal(privateFile.status,404);
});

test('automatic report assembles each recorded goal with dated evidence, actual support durations and explicit without-support wording',()=>{
 const props=fixture(),selection=selectedEvidence(props);
 selection.shifts=selection.shifts.map(s=>({...s,text:'I helped with laundry. Without help, essential tasks might remain unfinished. The participant made progress with the task.'}));
 const draft=generateAutomaticReport(selection);
 assert.equal(draft.auto,true);
 const home=draft.goals.find(g=>g.fields.area==='Personal care and daily living');
 assert.ok(home);
 assert.match(home.fields.support,/Support enabled laundry/);
 assert.match(home.fields.support,/Tasks with support: Laundry/);
 assert.match(home.fields.maintenance,/Maintained a routine/);assert.doesNotMatch(home.fields.progress,/Maintained a routine/);
 assert.match(home.fields.barriers,/Physical injury/);
 assert.match(home.fields.barriers,/Fatigue or poor sleep/);
 assert.match(home.fields.withoutSupport,/Without help, essential tasks might remain unfinished/);
 assert.equal(home.fields.frequency,'');assert.equal(home.fields.duration,'');assert.equal(home.fields.requested,'');
 assert.match(home.fields.recordedSupport,/1 selected My day date/);
 assert.match(home.fields.recordedSupport,/Whole-day hours/);
 assert.deepEqual(home.sources,['day:2026-12-10','shift:5']);
 assert.equal(home.fields.measure,'');assert.equal(home.fields.goal,'My written goal');
 assert.ok(draft.goals.some(g=>g.kind==='unlinked'&&g.sources.includes('record:risk-1')));
 const preview=reportPreviewHTML(selection,draft);
 assert.match(preview,/Summary of selected records/g);
 assert.match(preview,/Other evidence to review/);
 assert.doesNotMatch(preview,/Unselected goal|Unselected shift|Private unselected note/);
});
test('automatic report avoids fabricating a goal, risk, outcome or recommendation when evidence is missing',()=>{
 const row={date:'2026-12-10',source:'personal',minutes:null,entries:[{minutes:60},{minutes:120}]};
 const selection={days:[row],records:[],shifts:[],total:1};
 const draft=generateAutomaticReport(selection),goal=draft.goals[0];
 assert.equal(goal.kind,'unlinked');
 assert.equal(goal.fields.goal,'');assert.equal(goal.fields.frequency,'');assert.equal(goal.fields.duration,'');
 assert.equal(goal.fields.withoutSupport,'');assert.equal(goal.fields.progress,'');
 assert.equal(goal.fields.measure,'');assert.doesNotMatch(goal.fields.recordedSupport,/3 hours/);
});
test('automatic draft tracks changes in selected evidence and retains manual edits until explicitly regenerated',()=>{
 const props=fixture(),draft=newReportDraft(),selection=selectedEvidence(props);
 syncAutomaticDraft(selection,draft);
 assert.ok(hasReportDraft(draft));
 const original=draft.goals.map(g=>g.fields.goal);
 draft.reviewedSignature=reportSignature(selection,draft);
 assert.equal(reportReviewed(selection,draft),true);
 props.selectedDates.delete('2026-11-20');
 const next=selectedEvidence(props);
 syncAutomaticDraft(next,draft);
 assert.equal(reportReviewed(next,draft),false);
 assert.notDeepEqual(draft.goals.map(g=>g.fields.goal),original);
 draft.goals[0].fields.support='My edited support recommendation';
 markReportEdited(draft);
 props.selectedShifts.clear();
 syncAutomaticDraft(selectedEvidence(props),draft);
 assert.equal(draft.goals[0].fields.support,'My edited support recommendation');
 assert.equal(draft.auto,false);
 syncAutomaticDraft(selectedEvidence(props),draft,true);
 assert.equal(draft.auto,true);
 assert.notEqual(draft.goals[0].fields.support,'My edited support recommendation');
 props.selectedDates.clear();props.selectedRecords.clear();
 syncAutomaticDraft(selectedEvidence(props),draft);
 assert.equal(hasReportDraft(draft),false);
});
test('generate from this month automatically selects the current month and creates the report without manual typing',()=>{
 const props=fixture(),draft=newReportDraft();
 props.selectedDates.clear();props.selectedRecords.clear();props.selectedShifts.clear();
 const handlers={},status={textContent:''},view={innerHTML:'',addEventListener(e,fn){handlers[e]=fn;},querySelector(s){return s==='[role="status"]'?status:null;}};
 const state={...props,view,host:{replaceChildren(){},querySelector(){return null;}},section:'pack',rows:props.allRows,goalRiskRecords:props.goalRiskRecords,openPanels:new Set(),reportDraft:draft,packFilter:'goals',packQuery:'no match'};
 const src=readFileSync(new URL('../public/records/review.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export function/g,'function');
 const api=runInNewContext(src+';attachHandlers',{packCandidates,packHTML,selectedEvidence,newReportDraft,emptyReportGoal,reportFields,recordedGoalChoices,reportSources,reportSignature,reportReviewed,reportPreviewHTML,reportStatus,syncAutomaticDraft,markReportEdited,hasReportDraft,confirm:()=>true});
 api(state);
 handlers.click({target:{closest(){return {dataset:{personal:'report-generate'}};}}});
 assert.deepEqual([...state.selectedDates].sort(),['2026-12-09','2026-12-10','2026-12-11']);
 assert.equal(state.selectedRecords.size,2);assert.equal(state.selectedShifts.size,2);
 assert.ok(hasReportDraft(draft));assert.match(view.innerHTML,/Summary of selected records/g);
 assert.match(status.textContent,/Automatic report generated/);
 assert.equal(state.rows.length,4);assert.equal(state.goalRiskRecords.length,2);
});

test('readable report places the report above the raw evidence and formats dated excerpts and manual paragraphs separately',()=>{
 const props=fixture(),selection=selectedEvidence(props),draft=newReportDraft(),goal=draft.goals[0];
 goal.fields.goal='Example goal';
 goal.fields.impact='Functional impact is described here.\n10 Dec 2026, My day: Original <dated> wording.\n10 Dec 2026, Shift note, Example worker: Original worker text.\nMy final written paragraph.';
 goal.sources=['day:2026-12-10','shift:5'];props.reportDraft=draft;
 const html=packHTML(props);
 assert.ok(html.indexOf('id="pp-choose-title"')<html.indexOf('class="pp-report-page"'));assert.ok(html.indexOf('class="pp-report-page"')<html.indexOf('class="pp-preview"'));
 assert.ok(html.includes('Selected source evidence'));
 const preview=reportPreviewHTML(selection,draft);
 assert.match(preview,/class="pp-report-goal-head"/);
 assert.match(preview,/<p>Functional impact is described here\.<\/p><ul class="pp-report-examples">/);
 assert.match(preview,/class="pp-report-evidence-label">10 Dec 2026, My day<\/span><p>Original &lt;dated&gt; wording\./);
 assert.match(preview,/class="pp-report-evidence-label">10 Dec 2026, Shift note, Example worker<\/span>/);
 assert.match(preview,/<\/ul><p>My final written paragraph\.<\/p>/);
 assert.match(preview,/<details class="pp-report-links"><summary>Linked source evidence, 2/);
 const print=reportPreviewHTML(selection,draft,true);
 assert.match(print,/class="pp-report-examples"/);
 assert.match(print,/<div class="pp-report-links"><h4>Source evidence in the appendix<\/h4>/);
 assert.doesNotMatch(print,/<details/);
});
test('automatic report groups examples by date and keeps the complete source notes in the pack',()=>{
 const days=adaptPersonalNotes([1,2,3,4].map(index=>day('x'+index,'2026-12-0'+index,{
   choices:{goals:['Home and daily activities'],helped:['Laundry']},notes:{wellbeing:'Original daily note number '+index,support:'Support record '+index,maintained:'Routine '+index},
   reviewContext:'Wellbeing: Original daily note number '+index+'\nThings I could not manage: Task '+index
 })));
 const props={rows:days,allRows:days,month,today,goalRiskRecords:[],shifts:[],selectedDates:new Set(days.map(row=>row.date)),selectedRecords:new Set(),selectedShifts:new Map(),packQuery:'',packFilter:'all'};
 const draft=generateAutomaticReport(selectedEvidence(props)),goal=draft.goals[0];props.reportDraft=draft;
 const datedLines=goal.fields.impact.split('\n').filter(line=>/My day:/.test(line));
 assert.equal(datedLines.length,1);
 assert.match(datedLines[0],/4 Dec 2026, My day:.*Original daily note number 4.*Task 4/);
 assert.equal((datedLines[0].match(/Original daily note number 4/g)||[]).length,1);
 const html=packHTML(props),sourceSection=html.slice(html.indexOf('class="pp-preview"'));
 for(let i=1;i<=4;i++)assert.ok(sourceSection.includes('Original daily note number '+i),String(i));
});

test('short report summarises explicit recurring tasks and worries once per date while keeping complete evidence',()=>{
 const days=adaptPersonalNotes([
  day('a1','2026-12-01',{choices:{goals:['Home and daily activities'],helped:['Laundry'],unmanaged:['Meal preparation']},notes:{support:'Original support detail on day one'},extraDay:{risks:['Physical injury'],worryReasons:['Fatigue or poor sleep']}}),
  day('a2','2026-12-01',{choices:{goals:['Home and daily activities'],helped:['Laundry'],unmanaged:['Meal preparation']},notes:{support:'A second original note'},extraDay:{risks:['Physical injury'],worryReasons:['Fatigue or poor sleep']}}),
  day('b','2026-12-02',{choices:{goals:['Home and daily activities'],helped:['Laundry','Cleaning'],unmanaged:['Meal preparation']},notes:{support:'Support detail on day two',maintained:'Daily routine maintained'},extraDay:{risks:['Physical injury'],worryReasons:['Fatigue or poor sleep']}})
 ]);
 const props={rows:days,allRows:days,month,today,goalRiskRecords:[],shifts:[],selectedDates:new Set(days.map(row=>row.date)),selectedRecords:new Set(),selectedShifts:new Map(),packQuery:'',packFilter:'all'};
 const draft=generateAutomaticReport(selectedEvidence(props)),goal=draft.goals[0];props.reportDraft=draft;
 assert.match(goal.fields.impact,/Meal preparation \(2 dates\)/);
 assert.match(goal.fields.support,/Laundry \(2 dates\)/);
 assert.match(goal.fields.barriers,/Physical injury \(2 dates\)/);
 assert.match(goal.fields.barriers,/Fatigue or poor sleep \(2 dates\)/);
 assert.doesNotMatch([goal.fields.impact,goal.fields.support,goal.fields.barriers].join(' '),/\(3 dates\)/);
 assert.equal(goal.fields.support.split('\n').filter(line=>/My day:/.test(line)).length,1);
 const full=packHTML(props).split('class="pp-preview"')[1];
 assert.match(full,/Original support detail on day one/);
 assert.match(full,/A second original note/);
 assert.match(full,/Support detail on day two/);
});

test('automatic report uses plain draft wording while preserving the participant’s original punctuation',()=>{
 const days=adaptPersonalNotes([day('plain','2026-12-12',{
   choices:{goals:['Home and daily activities'],helped:['Laundry'],unmanaged:['Meal preparation']},
   notes:{wellbeing:'I was tired; the noise was a lot.',support:'Helped with laundry.'},
   reviewContext:'Wellbeing: I was tired; the noise was a lot.'
 })]);
 const props={rows:days,allRows:days,month,today,goalRiskRecords:[],shifts:[],selectedDates:new Set(days.map(row=>row.date)),selectedRecords:new Set(),selectedShifts:new Map(),packQuery:'',packFilter:'all'};
 const draft=generateAutomaticReport(selectedEvidence(props)),goal=draft.goals[0];props.reportDraft=draft;
 assert.match(goal.fields.impact,/Tasks I could not manage: Meal preparation/);
 assert.match(goal.fields.impact,/I was tired; the noise was a lot\./);
 assert.equal((goal.fields.impact.match(/I was tired/g)||[]).length,1);
 assert.doesNotMatch([goal.fields.frequency,goal.fields.duration,goal.fields.measure,goal.fields.barriers].join(' '),/[;\u2013\u2014]/);
 assert.equal(goal.fields.frequency,'');
 assert.match(packHTML(props),/I was tired; the noise was a lot\./);
});


test('report groups explicit tasks into support areas without assigning general notes or shifts twice',()=>{
 const days=adaptPersonalNotes([day('multi','2026-12-10',{supportHours:5,choices:{goals:['Home and daily activities','Communication and autonomy'],helped:['Laundry','Communication']},notes:{wellbeing:'General wellbeing not assigned to one area',goals:'My written goal',maintained:'An unassigned maintenance observation'}})]);
 const shifts=[{id:'multi-shift',date:'2026-12-10',worker:'Worker',text:'General observation',minutes:300}];
 const props={rows:days,allRows:days,month,today,goalRiskRecords:[],shifts,selectedDates:new Set(days.map(row=>row.date)),selectedRecords:new Set(),selectedShifts:new Map([['multi-shift',shifts[0]]])};
 const selected=selectedEvidence(props),draft=generateAutomaticReport(selected);props.reportDraft=draft;
 const home=draft.goals.find(g=>g.fields.area==='Personal care and daily living'),communication=draft.goals.find(g=>g.fields.area==='Communication and decision making');
 assert.ok(home&&communication);assert.match(home.fields.support,/Laundry/);assert.doesNotMatch(home.fields.support,/Communication/);assert.match(communication.fields.support,/Communication/);assert.doesNotMatch(communication.fields.support,/Laundry/);
 assert.equal(home.fields.maintenance,'');assert.equal(communication.fields.maintenance,'');assert.equal(home.fields.goal,'');assert.equal(communication.fields.goal,'');
 assert.equal(draft.goals.filter(g=>g.sources.includes('shift:multi-shift')).length,1);
 const html=packHTML(props);assert.equal((html.match(/id="source-day-2026-12-10"/g)||[]).length,1);assert.equal((html.match(/id="source-shift-multi-shift"/g)||[]).length,1);
 assert.match(html,/href="#source-day-2026-12-10" data-pack-source="source-day-2026-12-10"/);assert.match(html,/General wellbeing not assigned to one area/);
 assert.match(html,/5 hours of support recorded across 1 selected day/);assert.match(html,/These hours may overlap/);assert.equal(home.fields.duration,'');
 const printable=reportPreviewHTML(selected,draft,true);assert.doesNotMatch(printable,/data-pack-source/);assert.match(printable,/href="#source-day-2026-12-10"/);
});


test('dashboard uses support and funding tab structure with all dates, original goals and risks, and non-overlapping recorded hours', async()=>{
 const props=fixture();props.packAllMonths=true;
 const candidates=packCandidates(props);assert.equal(candidates.days.length,4);
 const html=packHTML(props);
 assert.match(html,/November 2026/);
 assert.match(html,/Support breakdown/);
 assert.match(html,/Support Hours and Functionality/);assert.match(html,/Yearly tracker/);assert.match(html,/Support continuity/);
 assert.match(html,/pp-functionality-chart/);assert.match(html,/pp-tracker-table/);
 assert.match(html,/class="pp-year-zero"/);assert.match(html,/class="pp-year-unavailable"/);
 for(const v of ['Domestic support','Community access','Appointment attendance','Emotional and social connection','Things worth noting','My written goal','Saved goal','Physical injury','Saved risk'])assert.ok(html.includes(v),v);
 assert.match(html,/Daily and shift hours may overlap/);
 assert.match(html,/Laundry<\/span><strong>1/);
 assert.ok(html.indexOf('Support breakdown')<html.indexOf('Evidence included'));
 assert.match(html,/href="#source-record-goal-1" data-pack-source="source-record-goal-1"/);
 const print=combinedReviewHTML(props,shiftAppendix(combinedShiftRows(props)));
 assert.match(print,/Support breakdown/);assert.match(print,/Saved goal/);assert.match(print,/20 November 2026 to 10 December 2026/);assert.match(print,/My written goal/);assert.match(print,/Original shift text/);assert.doesNotMatch(print,/Unselected shift|Unselected goal|Funding balances|data-pack-source|Monthly tracker/);
 assert.ok(print.indexOf('Participant source evidence')<print.indexOf('Support worker shift notes'));
});


test('combined note formatter retains worker review metadata, timestamps, original paragraphs and the current blank form',t=>{
 const keys=['assistance','goals','difficulties','enabled','risk','later'];
 const sample={
   noteKeywordCategories:[['domestic','Daily support']],noteKeywordColours:{domestic:'#468560'},
   noteKeywordMatches:()=>[['domestic','Daily support']],
   noteFields:['worker','date','mood','anxiety','cognition','energy','swallowing','pain','painLocation','moodReason','notes','email'].map(x=>[x,x]),
   contextChoices:Object.fromEntries(keys.map(x=>[x,{title:x,choices:['Example choice']}])),taskChoices:['Laundry'],
   outingOptions:[['Errands']],evidenceOptions:['Observed','Told','Both'],
   window:{supportWorkerReviewedEvidence:()=>['Daily support'],supportWorkerReviewedPassages:()=>[],supportWorkerEvidenceMarkedText:(part,passages,esc)=>esc(part)},
   sessionStorage:{getItem:()=>''}
 };
 const old=new Map(Object.keys(sample).map(k=>[k,globalThis[k]]));Object.assign(globalThis,sample);
 t.after(()=>{for(const [k,v] of old)if(v===undefined)delete globalThis[k];else globalThis[k]=v;});
 const output=prepareCombinedShiftAppendix([{row:5,dateKey:'2026-11-01',date:'1 Nov 2026',worker:'Worker example',hours:'2',submittedAt:'2026-11-01T00:00:00Z',dayLabels:['Example day'],text:'First original paragraph.\n\nSecond original paragraph.'}]).markup;
 assert.match(output,/Worker example/);assert.match(output,/Submitted: 01\/11\/2026/);assert.match(output,/Worker highlighted:/);assert.match(output,/First original paragraph/);assert.match(output,/Second original paragraph/);assert.match(output,/report-note-gap/);assert.match(output,/report-evidence-dot/);assert.match(output,/Current support worker shift note form, blank example/);
});


test('yearly pack limits the dashboard, PDF and source selection to the selected year rather than the current month',()=>{
 const props=fixture();const previous={...props.allRows[0],date:'2025-12-10',note:'Previous year original note',entries:[]};
 props.allRows.push(previous);props.selectedDates.add(previous.date);props.packYear='2026';props.packAllMonths=true;
 assert.equal(packCandidates(props).days.length,4);
 assert.equal(selectedEvidence(props).days.length,2);
 const html=packHTML(props);assert.match(html,/2026 year view/);assert.match(html,/Yearly tracker/);assert.doesNotMatch(html,/Monthly tracker|data-personal="pack-period"|Previous year original note/);
 assert.match(html,/Nov/);assert.match(html,/Dec/);
 const print=combinedReviewHTML(props,shiftAppendix(combinedShiftRows(props)));assert.doesNotMatch(print,/Previous year original note/);assert.match(print,/Earlier goal/);
 const previousYear={...props,packYear:'2025'};assert.equal(selectedEvidence(previousYear).days.length,1);assert.match(packHTML(previousYear),/Previous year original note/);
});
test('PDF rendering accepts native iterable HTMLCollection children, not just arrays',async t=>{
 const {buildRecordPdf}=await import('../public/record-pdf.js');
 class Collection{constructor(children){this.length=children.length;this.list=children;for(let i=0;i<children.length;i++)this[i]=children[i];}[Symbol.iterator](){return this.list[Symbol.iterator]();}}
 const element=(tag,content,kids=[])=>({nodeType:1,tagName:tag,textContent:content,children:new Collection(kids),childNodes:kids,matches:()=>false,querySelector:()=>null,querySelectorAll:()=>[]});
 const li=element('LI','Example dated evidence Original note',[element('SPAN','Example dated evidence'),element('P','Original note')]);
 const body=element('BODY','Example dated evidence Original note',[element('H1','Review pack'),element('UL',li.textContent,[li])]);
 const prevDoc=globalThis.document,prevParser=globalThis.DOMParser;
 globalThis.DOMParser=class{parseFromString(){return {body,querySelectorAll:()=>[]}}};
 globalThis.document={createElement:()=>({getContext:()=>({measureText:s=>({width:String(s).length*5})})})};
 t.after(()=>{globalThis.document=prevDoc;globalThis.DOMParser=prevParser;});
 const blob=await buildRecordPdf('<html><body></body></html>',true,{reviewPack:true});
 assert.equal(blob.type,'application/pdf');assert.match(await blob.text(),/^%PDF-1.4/);
});

test('worker-only year exports the original selected notes and worker wellbeing and goal charts, not participant sources',()=>{
 const props={...fixture(),workerOnly:true,packYear:'2026'};
 const original={id:'99',date:'2026-12-03',worker:'Worker',minutes:120,text:"The support related to Georgia's goals of completing daily activities safely and consistently. Without support, self care could have become harder.",original:{wellbeing:{mood:'worse',energy:'usual'}}};
 props.shifts=[original];props.selectedShifts=new Map([[original.id,original]]);
 const selection=selectedEvidence(props);
 assert.equal(selection.days.length,0);assert.equal(selection.records.length,0);assert.deepEqual(selection.shifts,[original]);
 const html=combinedReviewHTML(props,{markup:'<p>Retained original note text</p>'});
 assert.match(html,/These shift notes are partially auto-generated from information recorded by my support workers/);
 assert.match(html,/I created this system because I was finding that shift notes/);
 assert.ok(html.indexOf('These shift notes are partially auto-generated')<html.indexOf('<h2>Wellbeing</h2>'));
 const app=packHTML(props);
 assert.match(app,/How the notes are generated/);assert.doesNotMatch(app,/The NDIA describes support logs|NDIA guidance|Documentation by support type/);assert.doesNotMatch(html,/The NDIA describes support logs|NDIA guidance|Documentation by support type/);assert.match(app,/pp-worker-counts/);
 assert.doesNotMatch(app,/Evidence in the selected notes|Goals evidenced|Enabled answers recorded|Matching goal outcomes recorded|Risks or later concerns recorded|Wellbeing observations recorded|Shift duration recorded/);
 assert.doesNotMatch(html,/Evidence in the selected notes|Goals evidenced|Enabled answers recorded|Matching goal outcomes recorded|Risks or later concerns recorded|Wellbeing observations recorded|Shift duration recorded/);
 assert.match(html,/Worse or a challenge: 1/);assert.match(html,/Not recorded/);
 assert.match(html,/1 of 1/);
 assert.match(html,/Wellbeing/);assert.match(html,/Goals and recorded outcomes/);assert.match(html,/<svg/);assert.match(html,/Retained original note text/);assert.doesNotMatch(html,/My day notes|Participant source evidence|Support requirements/);
});

test('12 August review periods do not overlap, and partial August months are visible',()=>{
 const shifts=['2026-08-11','2026-08-12','2026-12-02','2027-08-11','2027-08-12'].map((date,i)=>({id:String(i+30),date,text:'Boundary shift '+date,minutes:60,worker:'Worker'}));
 const props={...fixture(),workerOnly:true,packYear:'2026',today:'2027-08-12',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 assert.deepEqual(reviewPlanRange('2026'),{start:'2026-08-12',end:'2027-08-11'});
 assert.equal(reviewPlanYear('2026-08-11'),'2025');assert.equal(reviewPlanYear('2026-08-12'),'2026');
 assert.deepEqual(selectedEvidence(props).shifts.map(n=>n.date),['2026-08-12','2026-12-02','2027-08-11']);
 assert.deepEqual(packCandidates(props).shifts.map(n=>n.date).sort(),['2026-08-12','2026-12-02','2027-08-11']);
 assert.deepEqual(combinedShiftRows(props).map(n=>n.dateKey),['2026-08-12','2026-12-02','2027-08-11']);
 assert.deepEqual(selectedEvidence({...props,packYear:'2027'}).shifts.map(n=>n.date),['2027-08-12']);
 const html=combinedReviewHTML(props,{markup:'Original notes'});
 assert.match(html,/Review period: 12 August 2026 to 11 August 2027/);
 assert.match(html,/12 to 31 Aug 2026/);assert.match(html,/1 to 11 Aug 2027/);
 assert.ok(html.indexOf('These shift notes are partially auto-generated')<html.indexOf('<h2>Wellbeing</h2>'));
});

test('current worker generated goal wording counts every recorded goal without inventing categories',()=>{
 const phrases=['safe daily routines','a safe, stable home that suits them','physical health and movement','everyday communication','emotional wellbeing and communication','relationships and community life','work, skills and creative pursuits'];
 const base={date:'2026-12-03',worker:'Worker',minutes:60};
 const shifts=phrases.map((v,i)=>({...base,id:String(i+120),text:'This supported Georgia’s goal for '+v+'. Without help, essential jobs at home might have gone undone.'}));
 shifts.push({...base,id:'130',text:"This work supported Georgia's goals of completing daily activities safely and consistently, and maintaining a safe and suitable home."});
 shifts.push({...base,id:'131',text:'Goal: A different recorded goal.'});
 shifts.push({...base,id:'132',text:'Communicate and be understood in daily life.'});
 shifts.push({...base,id:'133',text:'Ordinary shift with no goal recorded.'});
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 const html=combinedReviewHTML(props,{markup:'Original notes'});
 const charts=[...html.matchAll(/data-worker-chart="([^"]+)"/g)].map(m=>JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&')));
 const goalChart=charts.find(c=>c.labels.includes('Daily activities'));
 assert.deepEqual(goalChart.labels,['Daily activities','Home','Physical health','Communication','Emotional wellbeing','Relationships and community','Professional and creative pursuits','Other recorded goals']);
 assert.deepEqual(goalChart.rows,[[0,2],[0,2],[0,1],[0,2],[0,1],[0,1],[0,1],[0,1]]);
});

test('goal attainment uses matching recorded enabled outcomes, not mere goal mentions, tasks or hypothetical risks',()=>{
 const base={date:'2026-12-03',worker:'Worker',minutes:60};
 const shifts=[
  {...base,id:'150',text:'Help with personal care kept Georgia safer and protected their physical function. This supported Georgia’s goals for safe daily routines and physical health and movement.'},
  {...base,id:'151',text:'This supported Georgia’s goal for a safe, stable home that suits them. Chores and meals took less effort and were safer with help.'},
  {...base,id:'152',text:'This supported Georgia’s goal for everyday communication. Georgia could get their meaning across with less effort.'},
  {...base,id:'153',text:'This supported Georgia’s goal for everyday communication. Without support, Georgia could have lost the ability to communicate and be understood with less effort.'},
  {...base,id:'154',text:"This work supported Georgia's goals of maintaining relationships and community connection. Having support meant Georgia could maintain relationships and social connection."},
  {...base,id:'155',text:'Goal: Professional and creative pursuits.',original:{enabled:'Preserve energy for work, creative projects and cultural participation, supporting ongoing contribution'}},
  {...base,id:'156',text:'This supported Georgia’s goal for safe daily routines. I helped with laundry.'},
  {...base,id:'157',text:'This supported Georgia’s goal for a safe, stable home that suits them. Georgia could get their meaning across with less effort.'},
  {...base,id:'158',text:'This supported Georgia’s goal for emotional wellbeing and communication. Georgia could get their point across with less effort.'}
 ];
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 const html=combinedReviewHTML(props,{markup:'Original notes'});
 const charts=[...html.matchAll(/data-worker-chart="([^"]+)"/g)].map(m=>JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&')));
 const chart=charts.find(c=>c.labels.includes('Daily activities'));
 assert.deepEqual(chart.series,['Outcome recorded','Goal only']);
 assert.deepEqual(chart.rows,[[1,1],[1,1],[1,0],[1,1],[1,0],[1,0],[1,0]]);
 assert.doesNotMatch(html,/Recorded goal outcome examples/);
 assert.doesNotMatch(html,/Help with personal care kept Georgia safer and protected their physical function/);
 assert.match(html,/An outcome does not mean the whole goal was achieved/);
 assert.match(packHTML(props),/Goals and recorded outcomes/);
});

test('the current form Enabled choices are shown in form order and counted independently of inferred goal mappings',()=>{
 const enabled=[
  'Communicate clearly and be understood without using excessive energy',
  'Maintain physical safety and self care, reducing injury risk and functional deterioration',
  'Manage domestic tasks, eating and drinking with less physical strain and greater safety',
  'Preserve energy for work, creative projects and cultural participation, supporting ongoing contribution',
  'Maintain relationships, social connection and community participation, reducing isolation and the need for more intensive support',
  'Attend appointments and access professional and social life more equally, with support to communicate and participate fully',
  'Maintain autonomy and have Georgia’s communication, choices and boundaries respected without other people taking over'
 ];
 const base={date:'2026-12-03',worker:'Worker',minutes:60,text:'This supported Georgia’s goal for safe daily routines.'};
 const shifts=enabled.map((value,i)=>({...base,id:String(170+i),original:{enabled:{value}}}));
 // The current generator's paired domestic answer includes a mealtime
 // observation. It must not invent a separate Safety and self care selection.
 shifts.push({...base,id:'180',text:base.text+' I helped Georgia stay safe at mealtimes. Having help with meals and chores also eased the physical strain.'});
 shifts.push({...base,id:'181',text:'This work supported Georgia’s goal of continuing to live independently.'});
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 const html=combinedReviewHTML(props,{markup:'Original notes'});
 const charts=[...html.matchAll(/data-worker-chart="([^"]+)"/g)].map(m=>JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&')));
 const enabledChart=charts.find(c=>c.labels.includes('Safety and self care'));
 assert.deepEqual(enabledChart.labels,['Communicating','Safety and self care','Domestic tasks and meals','Professional and creative pursuits','Connection','Appointments','Autonomy']);
 assert.deepEqual(enabledChart.rows,[[1],[1],[2],[1],[1],[1],[1]]);
 const goalChart=charts.find(c=>c.labels.includes('Daily activities'));
 assert.equal(goalChart.labels.length,8);
 assert.equal(goalChart.labels.at(-1),'Other recorded goals');
 assert.ok(!goalChart.labels.includes('Independent living'));
 assert.match(packHTML(props),/What support enabled/);
});

test('goal evidence links recorded Enabled answers and explicit tasks when no current goal wording is recognised',()=>{
 const base={date:'2026-12-03',worker:'Worker',minutes:60};
 const shifts=[
  {...base,id:'190',text:'Help with personal care kept Georgia safer and protected their physical function.'},
  {...base,id:'191',text:'I helped with laundry and cleaning and tidying.'},
  {...base,id:'192',text:'Georgia could get their meaning across with less effort.'},
  {...base,id:'193',text:'Without support, Georgia could have needed help with laundry.'},
  {...base,id:'194',text:'This supported Georgia’s goal for everyday communication. Chores and meals took less effort and were safer with help.'}
 ];
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 const html=combinedReviewHTML(props,{markup:'Original notes'});
 const charts=[...html.matchAll(/data-worker-chart="([^"]+)"/g)].map(m=>JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&')));
 const chart=charts.find(c=>c.labels.includes('Daily activities'));
 assert.deepEqual(chart.rows,[[1,1],[0,1],[1,0],[1,1],[0,0],[0,0],[0,0]]);
 assert.match(html,/Some goals are linked to tasks described in the notes/);
 assert.match(html,/An outcome does not mean the whole goal was achieved/);
 assert.match(packHTML(props),/1 note without an identified goal link/);
});

test('new shift note writes require a genuine goal answer at the API boundary',async()=>{
 const {hasShiftGoal}=await import('../lib/shift-note-goal.mjs');
 const {createHandler}=await import('../deno-server.mjs');
 for(const bad of ['',null,{},'none','N/A','no goal today','not applicable','I don’t know'])assert.equal(hasShiftGoal(bad),false,String(bad));
 for(const good of ['Daily activities','Maintain a safe, stable and suitable home','A specific custom goal'])assert.equal(hasShiftGoal(good),true);
 let calls=0;
 const handler=createHandler({apiHandler:async request=>{calls++;return Response.json(await request.json());}});
 const request=goals=>new Request('https://app.example/api/rpc',{method:'POST',headers:{Origin:'https://app.example',Authorization:'Bearer example','Content-Type':'application/json'},body:JSON.stringify({action:'SUPPORT_APP_submit',args:[{fields:{goals}}]})});
 const response=await handler(request(''));
 assert.equal(response.status,400);assert.match((await response.json()).error,/Goal category is required/);assert.equal(calls,0);
 const valid=await handler(request('Daily activities'));assert.equal(valid.status,200);assert.equal(calls,1);
});
test('the active review period ends today and does not chart future months',()=>{
 const props={...fixture(),workerOnly:true,packYear:'2026',today:'2026-12-13'};
 const html=combinedReviewHTML(props,{markup:'Original notes'});
 assert.match(html,/Review period: 12 August 2026 to 13 December 2026/);
 assert.match(html,/1 to 13 Dec 2026/);
 assert.doesNotMatch(html,/January 2027|1 to 11 Aug 2027/);
});

test('legacy wellbeing comparisons and support activities contribute without treating missing ratings as usual',()=>{
 const base={date:'2026-12-03',worker:'Worker',minutes:60};
 const shifts=[
  {...base,id:'211',text:'Georgia reported lower mood and higher energy compared with their usual level. Georgia also reported less pain. Anxiety, thinking, and swallowing were as usual. I helped Georgia with grocery shopping and laundry. My assistance helped Georgia maintain relationships and social connection.',original:{reviewedEvidenceLabels:['Daily support']}},
  {...base,id:'212',text:'Georgia reported challenges with thinking and swallowing. I accompanied Georgia to an appointment. Without support, community access might have been difficult.',original:{}},
  {...base,id:'213',text:'There was a usual day. Without support, appointments could have been missed.',original:{wellbeing:{mood:'usual'}}},
  {...base,id:'214',text:'Georgia had higher mood than usual.',original:{wellbeing:{mood:'not observed'}}}
 ];
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 const html=combinedReviewHTML(props,{markup:'Original notes'});
 const charts=[...html.matchAll(/data-worker-chart="([^"]+)"/g)].map(m=>JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&')));
 const wellbeing=charts.find(c=>c.normaliseRows);
 assert.deepEqual(wellbeing.labels,['Mood (2 of 4)','Anxiety (1 of 4)','Energy (1 of 4)','Cognition (2 of 4)','Swallowing (2 of 4)','Pain (1 of 4)']);
 assert.deepEqual(wellbeing.rows,[[0,1,1],[0,1,0],[1,0,0],[0,1,1],[0,1,1],[1,0,0]]);
 const categories=charts.find(c=>c.labels.includes('Community access'));
 assert.deepEqual(categories.rows,[[1],[1],[1],[1]]);
 assert.match(html,/Only recorded answers are counted/);
});

test('physical evidence is prioritised and anticipated risks and later concerns are grouped separately',()=>{
 const base={date:'2026-12-03',worker:'Worker',minutes:60};
 const shifts=[
  {...base,id:'301',text:'Georgia experienced more pain than usual. Movement was difficult. I helped Georgia attend neurophysio. Without help, personal care and getting enough to eat and drink could have been exhausting and less safe. Essential jobs at home might have gone undone. Georgia’s health and safety could have suffered. When I left, I was worried about worsening fatigue and pain. I thought Georgia might need more help the next day.'},
  {...base,id:'302',date:'2026-12-04',text:'Without support, Georgia could have experienced injury and physical strain. My concern after the shift was that sleep could be disrupted.'},
  {...base,id:'303',date:'2026-12-05',text:'I helped Georgia with laundry.',original:{wellbeing:{energy:'worse'}}},
 ];
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 const html=combinedReviewHTML(props,{markup:'All original notes retained'});
 const physical=html.split('<h2>Physical function</h2>')[1].split('</section>')[0];
 const preview=packHTML(props);
 const risks=preview.split('<h2>Risks without support</h2>')[1].split('</section>')[0];
 const later=preview.split('<h2>Concerns after the shift</h2>')[1].split('</section>')[0];
 assert.doesNotMatch(html,/<h2>Risks without support<\/h2>|<h2>Concerns after the shift<\/h2>/);
 assert.match(html,/Concerns after the shift<\/th>/);
 assert.match(physical,/As at 20 December 2026, I have not been receiving regular physiotherapy or neurophysiotherapy/);
 assert.match(packHTML(props),/I have not been receiving regular physiotherapy or neurophysiotherapy/);
 assert.match(physical,/Physiotherapy and neurophysio references<\/th><td>1/);
 assert.match(physical,/Pain and physical strain<\/th><td>1/);
 assert.match(physical,/Fatigue and endurance<\/th><td>1/);
 assert.doesNotMatch(physical,/could have experienced injury|worsening fatigue and pain/);
 assert.match(risks,/Physical health, movement and safety<\/th><td>2/);
 assert.match(risks,/Household and daily tasks<\/th><td>1/);
 assert.match(later,/Pain and injury risk<\/th><td>1/);
 assert.match(later,/Support needed the next day<\/th><td>1/);
 assert.match(later,/Fatigue and sleep<\/th><td>2/);
 assert.match(html,/All original notes retained/);
 assert.doesNotMatch(html,/Evidence for requested supports|Requested support|Estimated support needs/);
 assert.doesNotMatch(packHTML(props),/Evidence for requested supports|Requested support|Estimated support needs/);
 assert.ok(html.indexOf('Physical function')<html.indexOf('<h2>Wellbeing</h2>'));
 assert.match(packHTML(props),/View source notes by concern/);
});

test('worker functional evidence counts distinct selected notes and separates unmet needs from risks',()=>{
 const notes=[
  {id:'a',date:'2026-12-01',text:'I helped Georgia transfer from the wheelchair. I helped Georgia transfer from the wheelchair. The shower was left unfinished. There was not enough time.'},
  {id:'b',date:'2026-12-02',text:'Georgia cancelled the outing due to fatigue. The shift was extended. Georgia had a bad day.'},
  {id:'c',date:'2026-12-03',text:'Without support Georgia could have fallen. Georgia fell asleep. Georgia did not fall. No assistance was needed. There was a risk of choking.'},
  {id:'d',date:'2026-12-04',text:'I provided verbal prompts to follow instructions. Georgia had a fall. Two workers were needed for safety.'},
  {id:'e',date:'2026-12-05',text:'I helped Georgia transfer from the wheelchair. Georgia needed help communicating.'}
 ];
 const result=workerFunctionalEvidence(notes);
 const finding=theme=>result.findings.find(g=>g.theme===theme);
 const intensity=theme=>result.intensities.find(g=>g.theme===theme);
 assert.equal(finding('Movement, transfers or positioning').entries.length,2);
 assert.equal(finding('Actual safety incident').entries.length,1);
 assert.equal(finding('Actual safety incident').entries[0].note.id,'d');
 assert.equal(intensity('Task or support not completed').entries.length,1);
 assert.equal(intensity('Support time insufficient').entries.length,1);
 assert.equal(intensity('Activity cancelled or stopped due to capacity').entries.length,1);
 assert.equal(intensity('Recorded 1:1 or 2:1 support').entries.length,1);
 assert.equal(result.gaps[0].entries[0].wording,'Georgia had a bad day.');
 assert.ok(result.examples.every(e=>e.note.text.includes(e.wording)));
 assert.ok(result.examples.length<=8);
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts:notes,selectedShifts:new Map(notes.filter(n=>n.id!=='e').map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original shift notes'})]){
  assert.match(html,/Other help and safety concerns/);
  assert.match(html,/Where my needs may not have been met/);
  assert.match(html,/class="pp-review-example"/);
  assert.match(html,/What the notes do not tell me/);
  assert.doesNotMatch(html,/Evidence for requested supports/);
 }
});

test('unmet needs can be indicated by recorded observations and anticipated concerns without asserting a shortfall',()=>{
 const notes=[
   {id:'a',date:'2026-12-01',text:'I helped Georgia with personal care. Without help, personal care could have been exhausting and less safe.'},
   {id:'b',date:'2026-12-02',text:'Georgia experienced more pain and fatigue than usual. When I left, I was worried about worsening fatigue and pain.'},
   {id:'c',date:'2026-12-03',text:'I helped Georgia with laundry. Without help, essential jobs at home might have gone undone.'},
   {id:'d',date:'2026-12-04',text:'No concerns. Georgia did not need support with mobility.'},
   {id:'e',date:'2026-12-05',text:'I helped Georgia communicate and be understood.'}
 ];
 const r=workerFunctionalEvidence(notes),find=theme=>r.inferredNeeds.find(g=>g.theme===theme);
 assert.equal(r.intensities.length,0);
 assert.equal(find('Personal care, eating and drinking').observations.length,1);
 assert.equal(find('Personal care, eating and drinking').concerns.length,1);
 assert.equal(find('Managing fatigue, pain and recovery').later.length,1);
 assert.equal(find('Household tasks and essential routines').concerns.length,1);
 assert.equal(find('Communication, choices and being understood').concerns.length,0);
 assert.equal(find('Safe movement, transfers and positioning'),undefined);
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts:notes,selectedShifts:new Map(notes.map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original notes'})]){
   assert.match(html,/Where my needs may not have been met/);assert.ok(html.indexOf('Where my needs may not have been met')<html.indexOf('What I managed and what I found difficult'));assert.match(html,/Notes with observations/);assert.match(html,/Notes with concerns/);assert.doesNotMatch(html,/<th scope="col">Dates<\/th>/);
   assert.match(html,/Personal care, eating and drinking/);
   assert.match(html,/Communication, choices and being understood/);
   assert.doesNotMatch(html,/Concern after shift, 2 Dec 2026/);
   assert.doesNotMatch(html,/No explicit wording about unmet needs or support intensity/);
   assert.doesNotMatch(html,/Evidence for requested supports/);
 }
});

test('submission review prioritises concrete source wording and avoids duplicate examples',()=>{
 const base={date:'2026-12-01',minutes:60,worker:'Worker'};
 const notes=[
   {...base,id:'1',text:'I helped with personal care.'},
   {...base,id:'2',date:'2026-12-02',text:'I helped with personal care.'},
   {...base,id:'3',date:'2026-12-03',text:'I helped with personal care. I physically assisted Georgia to transfer from the wheelchair because standing was difficult due to pain.'},
   {...base,id:'4',date:'2026-12-04',text:'Georgia cancelled the appointment due to fatigue.'},
   {...base,id:'5',date:'2026-12-05',text:'I helped Georgia communicate. Georgia could not communicate clearly and needed repeated verbal prompts for 20 minutes.'},
   {...base,id:'6',date:'2026-12-06',text:'Without help, Georgia could have fallen.'}
 ];
 const r=workerFunctionalEvidence(notes),texts=r.examples.map(e=>e.wording);
 assert.ok(texts.includes('I physically assisted Georgia to transfer from the wheelchair because standing was difficult due to pain.'));
 assert.ok(texts.includes('Georgia could not communicate clearly and needed repeated verbal prompts for 20 minutes.'));
 assert.equal(texts.filter(v=>v==='I helped with personal care.').length,0);
 assert.ok(!texts.some(v=>v.includes('could have fallen')));
 assert.ok(r.examples.every(e=>e.note.text.includes(e.wording)));
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts:notes,selectedShifts:new Map(notes.map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original shift notes and blank form'})]){
  assert.match(html,/What I managed and what I found difficult/);
  assert.match(html,/References to these therapies in my shift notes do not mean I have been receiving either regularly/);
  assert.ok(html.indexOf('Changes in my support needs')<html.indexOf('Monthly summary'));
  assert.ok(html.indexOf('Changes in my support needs')<html.indexOf('Where my needs may not have been met'));
  assert.ok(html.includes('What I managed and what I found difficult'));
  assert.ok(html.indexOf('Where my needs may not have been met')<html.indexOf('What I managed and what I found difficult'));
  assert.ok(html.indexOf('Concerns after the shift')<html.indexOf('<h2>Wellbeing</h2>'));
  const summary=html.slice(html.indexOf('<h2>Monthly summary</h2>'),html.indexOf('<h2>Physical function</h2>'));
  assert.equal(summary.split('I physically assisted Georgia to transfer from the wheelchair because standing was difficult due to pain.').length-1,1);
  assert.doesNotMatch(summary,/May still need help,|Help documented,/);
  assert.doesNotMatch(html,/Evidence for requested supports/);
 }
});

test('capacity evidence distinguishes assistance, independent activity, continuing difficulty, effort and documented therapy gaps',()=>{
 const notes=[
  {id:'a',date:'2026-12-01',text:'I helped Georgia transfer from the wheelchair. Georgia still struggled with standing despite help. Georgia completed laundry independently.'},
  {id:'b',date:'2026-12-02',text:'Georgia could not shower independently. Without help, Georgia could have fallen. Georgia maintained their daily routine.'},
  {id:'c',date:'2026-12-16',text:'Georgia cancelled physiotherapy due to fatigue. Georgia needed more help with personal care. Georgia communicated independently.'},
  {id:'d',date:'2026-12-17',text:'Georgia needed more effort to communicate. Georgia had more difficulty walking.'},
  {id:'e',date:'2026-12-18',text:'Georgia walked without assistance. Georgia did not need help with mobility.'}
 ];
 const r=workerCapacityEvidence(notes),area=name=>r.groups.find(g=>g.name===name);
 assert.equal(area('Mobility').assisted.size,1);
 assert.equal(area('Mobility').independent.size,1);
 assert.equal(area('Mobility').despite.size,1);
 assert.equal(area('Self-Care').independent.size,0);
 assert.equal(area('Self-Care').assisted.size,0);
 assert.equal(area('Self-Management').independent.size,1);
 assert.equal(area('Communication').effort.size,1);
 assert.equal(r.changes.find(g=>g.label==='Therapy gaps or interruptions recorded').entries.length,1);
 assert.equal(r.changes.find(g=>g.label==='Maintenance recorded').entries.length,1);
 assert.equal(r.periods.early.length,2);assert.equal(r.periods.late.length,3);
 assert.ok(r.periods.rows.some(g=>g.name==='Mobility'&&g.early===1&&g.late===1));
 const props={...fixture(),today:'2026-12-21',workerOnly:true,packYear:'2026',shifts:notes,selectedShifts:new Map(notes.map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original notes and example form'})]){
  assert.match(html,/Independent means workers recorded/);
  assert.match(html,/Still difficult with help/);
  assert.match(html,/Changes in my support needs/);
  assert.match(html,/Therapy gaps or interruptions recorded/);
  assert.doesNotMatch(html,/<th scope="col">Dates<\/th>/);
 }
});

test('review examples are specific verbatim passages, while generic answers remain counted and original notes remain intact',()=>{
 const base={date:'2026-12-03',worker:'Worker',minutes:60};
 const generic=['I helped with personal care.','I helped with laundry.','Georgia had a bad day.','Help with personal care kept Georgia safer and protected their physical function.','Without help, Georgia could have fallen.','When I left, I was worried about worsening fatigue and pain.','I helped Georgia transfer from the wheelchair.','Georgia had more difficulty walking.','Georgia could not shower independently.','Georgia had a fall.','Georgia cancelled physiotherapy due to fatigue.','Georgia walked without assistance.'];
 const specific=['I physically assisted Georgia to transfer from the wheelchair because standing was difficult due to pain.','Georgia needed three verbal prompts to finish dressing.','Georgia cancelled physiotherapy because they could not stand to transfer into the car.','When I left, I was worried about swallowing because Georgia had coughed repeatedly during the meal.'];
 for(const wording of generic)assert.equal(specificWorkerExample(wording,{text:wording}),false,wording);
 for(const wording of specific)assert.equal(specificWorkerExample(wording,{text:wording}),true,wording);
 assert.equal(specificWorkerExample('Georgia said they had not spoken to anyone other than support workers for two weeks.',{text:'Georgia said they had not spoken to anyone other than support workers for two weeks.'}),true);
 assert.equal(specificWorkerExample('Recorded energy rating: worse or a challenge.',{text:'I helped with laundry.'}),false);
 const shifts=[...generic,...specific].map((text,i)=>({...base,id:String(i),text,original:{wellbeing:{energy:'worse'}}}));
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 const original=generic.join(' ');
 const html=combinedReviewHTML(props,{markup:original});
 const summary=html.slice(0,html.indexOf('<section class="review-shift-appendix">'));
 for(const wording of generic)assert.ok(!summary.includes(wording),wording);
 for(const wording of specific)assert.ok(summary.includes(wording),wording);
 assert.ok(html.includes(original));
 assert.ok(workerFunctionalEvidence(shifts).findings.some(g=>g.theme==='Personal care, eating or drinking'&&g.entries.some(e=>e.note.text===generic[0])));
});

test('overview highlights physical difficulty and distinguishes actual social isolation from concerns and goals',()=>{
 const texts=[
  'Georgia felt isolated. Georgia had difficulty standing.',
  'Without support, Georgia could have become more socially isolated.',
  'This supported Georgia’s goal for social connection and reducing isolation.',
  'Georgia still struggled with standing despite help.',
  'Georgia cancelled physiotherapy due to fatigue.',
  'Georgia had difficulty walking. Georgia was not socially isolated.'
 ];
 const shifts=texts.map((text,i)=>({id:String(i),date:i<3?'2026-12-0'+(i+1):'2026-12-1'+(i+1),text,minutes:60,worker:'Worker'}));
 const props={...fixture(),today:'2026-12-21',workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original notes'})]){
  const overview=html.split('<h2>Changes in my support needs</h2>')[1].split('</section>')[0];
  assert.doesNotMatch(html,/What stands out in my notes/);
  assert.match(html,/<th scope="col">Earlier, 1 to 3 December 2026<\/th><th scope="col">Later, 14 to 16 December 2026<\/th>/);
  assert.match(overview,/Difficulty with mobility was recorded in a larger share of later notes/);
  assert.match(overview,/Isolation or restricted contact/);
  assert.match(html,/Workers recorded periods of isolation or restricted contact/);
  assert.match(html,/Workers also raised concerns about isolation without support/);
  assert.match(html,/Therapy gaps or interruptions recorded/);
  assert.match(html,/Mobility<\/th><td>1 of 3<\/td><td>2 of 3/);
  assert.match(html,/Isolation or restricted contact<\/th><td>1 of 3<\/td><td>0 of 3/);
  assert.ok(html.indexOf('Changes in my support needs')<html.indexOf('Monthly summary'));
  assert.ok(html.indexOf('Changes in my support needs')<html.indexOf('Where my needs may not have been met'));
 }
});

test('review summary places dated excerpts with the relevant topic and deduplicates across the pack',()=>{
 const texts=[
  'I physically assisted Georgia to transfer from the wheelchair because standing was difficult due to pain.',
  'Georgia cancelled physiotherapy because they could not stand to transfer into the car.',
  'Georgia said they had not spoken to anyone other than support workers for two weeks.',
  'Georgia needed three verbal prompts to finish dressing.',
  'Georgia needed four verbal prompts to complete dressing.',
  'Georgia needed five verbal prompts to complete dressing.',
  'Georgia needed two workers to transfer from the bed to the wheelchair.',
  'Georgia had a fall in the bathroom.',
  'Georgia could not finish walking during the transfer.',
  'When I left, I was worried about swallowing because Georgia had coughed repeatedly during the meal.',
  'I physically assisted Georgia to transfer from the wheelchair because standing was difficult due to pain.'
 ];
 const shifts=texts.map((text,i)=>({id:String(i),date:'2026-12-'+String(i+1).padStart(2,'0'),worker:'Worker',minutes:60,text}));
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 const html=combinedReviewHTML(props,{markup:'Complete original notes'});
 const summary=html.split('<section class="review-shift-appendix">')[0];
 const examples=summary.split('<h2>Other specific examples from my shift notes</h2>')[1]?.split('</section>')[0]||'';
 assert.ok((examples.match(/<article>/g)||[]).length<=8);
 assert.doesNotMatch(summary,/More examples from my notes|Recorded goal outcome examples|Example from my notes/);
 assert.equal(summary.split(texts[0]).length-1,1);
 assert.match(summary,/had not spoken to anyone other than support workers for two weeks/);
 assert.match(summary,/cancelled physiotherapy because they could not stand/);
 assert.match(html,/Complete original notes/);
});

test('earlier and later labels use actual selected note dates including a change of year',()=>{
 const dates=['2026-10-10','2026-11-05','2026-12-04','2027-01-12','2027-02-10','2027-03-01'];
 const shifts=dates.map((date,i)=>({id:String(i),date,worker:'Worker',minutes:60,text:i===0||i>=3?'Georgia had difficulty walking.':'Georgia felt isolated.'}));
 const props={...fixture(),today:'2027-03-02',workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original notes'})]){
  assert.match(html,/<th scope="col">Earlier, 10 October to 4 December 2026<\/th><th scope="col">Later, 12 January to 1 March 2027<\/th>/);
 }
});

test('monthly narrative uses unique support days, consecutive periods, and actual worker entered observations',()=>{
 const manual='Georgia needed three verbal prompts to finish dressing.';
 const generated='I physically assisted Georgia to transfer from the wheelchair because standing was difficult due to pain.';
 const removed='Georgia had a fall in the bathroom.';
 const shifts=[
  {id:'a',date:'2026-11-29',text:'Georgia had difficulty walking.',worker:'Worker',minutes:60},
  {id:'b',date:'2026-12-01',text:manual+'\n\n'+generated,worker:'Worker',minutes:60,original:{notes:manual+' '+removed,wellbeing:{mood:'worse'},enabled:'Manage domestic tasks, eating and drinking with less physical strain and greater safety',goals:'Maintain a safe, stable and suitable home'}},
  {id:'c',date:'2026-12-01',text:'I helped Georgia with laundry.',worker:'Worker',minutes:60},
  {id:'d',date:'2026-12-02',text:'Without support, Georgia could have become more socially isolated.',worker:'Worker',minutes:60},
  {id:'e',date:'2026-12-04',text:'Georgia needed four verbal prompts to finish dressing.',worker:'Worker',minutes:60}
 ];
 assert.deepEqual(workerEnteredPassages(shifts[1]),[manual]);
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original notes'})]){
  const monthly=html.split('<h2>Monthly summary</h2>')[1].split('</section>')[0];
  assert.match(monthly,/<h2>November 2026<\/h2>/);
  assert.match(monthly,/<h2>December 2026<\/h2>/);
  assert.match(monthly,/I had recorded support on 3 days/);
  assert.match(monthly,/The longest was 2 days, from 1 Dec to 2 Dec/);
  assert.match(monthly,/manage household tasks and meals with less physical strain/);
  assert.match(monthly,/keeping my home safe and stable/);
  assert.match(monthly,/Mood was recorded as worse than usual or a challenge on 1 support day/);
  assert.match(monthly,/relationships and community without support/);
  assert.doesNotMatch(monthly,/My capacity to work hasn't been affected/);
  assert.match(monthly,/Georgia needed three verbal prompts to finish dressing/);
  assert.doesNotMatch(monthly,/Georgia had a fall in the bathroom/);
 }
});

test('monthly changes compare recorded frequency and distinct support days without assuming missing ratings improved',()=>{
 const before=[
  {date:'2026-11-01',text:'Georgia had difficulty standing.',pain:'usual',energy:'worse'},
  {date:'2026-11-03',text:'Georgia felt isolated.',pain:'usual',energy:'worse'},
  {date:'2026-11-05',text:'Georgia felt isolated.',pain:'usual',energy:'usual'},
  {date:'2026-11-07',text:'Georgia completed laundry independently.',pain:'usual',energy:'usual'}
 ];
 const after=[
  {date:'2026-12-01',text:'Georgia had difficulty walking. Without support, Georgia could become more isolated.',pain:'worse'},
  {date:'2026-12-02',text:'Georgia still struggled with standing despite help. Without support, Georgia could become more isolated.',pain:'worse'},
  {date:'2026-12-03',text:'Georgia had difficulty walking.',pain:'worse'},
  {date:'2026-12-04',text:'Georgia had difficulty walking.',pain:'usual'}
 ];
 const shifts=[...before,...after].map((e,i)=>({id:String(i),date:e.date,text:e.text,minutes:60,worker:'Worker',original:{wellbeing:{pain:e.pain,energy:e.energy}}}));
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original notes'})]){
  const monthly=html.split('<h2>Monthly summary</h2>')[1].split('</section>')[0];
  const changes=monthly.split('<h3>Changes compared with November 2026</h3>')[1].split('</article>')[0];
  assert.match(changes,/mobility difficulty in a larger share of shift notes in December 2026 than in November 2026/);
  assert.match(changes,/isolation or restricted contact in a smaller share of shift notes/);
  assert.match(changes,/concern about isolation in a larger share of shift notes/);
  assert.match(changes,/longest period of consecutive recorded support days was longer than in November 2026/);
  assert.doesNotMatch(changes,/fatigue or low energy/);
  assert.doesNotMatch(changes,/improved|deteriorated|no longer isolated/);
 }
});

test('monthly comparisons show specific earlier and later observations without repeating the quote',()=>{
 const early='Georgia could not stand without physical help after three attempts.';
 const late='Georgia had difficulty standing and needed two workers to transfer from the bed to the wheelchair.';
 const extra='Georgia had to sit down while washing dishes.';
 const missed='Georgia cancelled physiotherapy because they could not stand to transfer into the car.';
 const shifts=[
  {date:'2026-11-01',text:early,original:{notes:early}},
  {date:'2026-11-03',text:'Georgia completed laundry independently.'},
  {date:'2026-11-05',text:'Georgia had a good day.'},
  {date:'2026-11-07',text:'Georgia attended an appointment.'},
  {date:'2026-12-01',text:late,original:{notes:late}},
  {date:'2026-12-02',text:missed,original:{notes:missed}},
  {date:'2026-12-03',text:'Georgia had more difficulty walking and needed three breaks.'},
  {date:'2026-12-04',text:extra,original:{notes:extra}}
 ].map((n,i)=>({...n,id:String(i),worker:'Worker',minutes:60}));
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 assert.equal(specificWorkerExample(extra,{text:extra}),true);
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original notes'})]){
   const summary=html.split('<h2>Monthly summary</h2>')[1].split('<h2>Physical function</h2>')[0];
   const change=summary.split('Changes compared with November 2026')[1].split('</article>')[0];
   assert.match(change,/Earlier, Mobility difficulty, 1 Nov 2026/);
   assert.match(change,/Later, Mobility difficulty, [123] Dec 2026/);
   for(const wording of [early,late,extra,missed])assert.equal(summary.split(wording).length-1,1,wording);
   assert.doesNotMatch(summary,/Georgia had a good day\./);
   assert.match(summary,/5 Nov 2026.*wording does not explain what happened/);
   assert.match(summary,/Recorded shift time was 4 hours/);
 }
});


test('opening summary uses selected dates, recorded hours and comparable wellbeing ratings, with actual social evidence rather than outside policy',()=>{
 const contact='Georgia said their only social contact had been with support workers for two weeks.';
 const hypothetical='Georgia hoped to meet colleagues face to face for the first time.';
 assert.equal(specificWorkerExample(hypothetical,{text:hypothetical}),false);
 const meeting='Georgia was able to meet a few colleagues face to face, who had previously only been collaborators via email, and talk about their dogs.';
 const shifts=[
  {date:'2026-08-12',text:'I helped with laundry.',original:{wellbeing:{energy:'usual'}}},
  {date:'2026-08-13',text:'I helped with personal care.',original:{wellbeing:{energy:'worse'}}},
  {date:'2026-08-14',text:'I helped with laundry.',original:{wellbeing:{energy:'usual'}}},
  {date:'2026-09-01',text:contact,original:{notes:contact,wellbeing:{energy:'worse'}}},
  {date:'2026-09-02',text:'Without support, Georgia could become more isolated.',original:{wellbeing:{energy:'worse'}}},
  {date:'2026-09-03',text:'Georgia had difficulty walking.',original:{wellbeing:{energy:'worse'}}},
  {date:'2026-09-04',text:'I helped with personal care.',original:{wellbeing:{energy:'not observed'}}},
  {date:'2026-12-06',text:meeting,original:{notes:meeting}},
  {date:'2026-12-07',text:'Private note not selected.'}
 ].map((n,i)=>({...n,id:String(i),worker:'Worker',minutes:120}));
 const props={...fixture(),today:'2026-12-21',workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.slice(0,-1).map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Complete original notes and blank form'})]){
  const opening=html.split('<h2>Summary of my support needs</h2>')[1].split('</section>')[0];
  assert.match(opening,/Between 12 August 2026 and 6 December 2026, my support workers recorded 8 shifts, totalling 16 hours of recorded support/);
  assert.match(opening,/3 of 3 notes with a recorded wellbeing rating compared with 1 of 3 shift notes in August 2026/);
  assert.match(opening,/only social contact had been with support workers for two weeks/);
  assert.match(opening,/What was achieved/);
  assert.match(opening,/meet a few colleagues face to face/);
  assert.doesNotMatch(opening,/Private note not selected|Without support, Georgia could become more isolated/);
  assert.doesNotMatch(html,/review-context-appendix|Submission 40|Social connection and safeguarding/);
  const summary=html.split('<h2>Summary of my support needs</h2>')[1].split(/<details class="pp-picker pp-choose"|<section class="review-shift-appendix">/)[0];
  assert.equal(summary.split(meeting).length-1,1);
 }
});

test('change of need is presented before the monthly narrative and compares explicit assistance requirements',()=>{
 const early='Georgia needed one verbal prompt to finish dressing.';
 const late='Georgia needed two workers to transfer onto the shower chair and still struggled with showering despite help.';
 const laterMore='Georgia needed five verbal prompts to finish dressing.';
 const generic='Without support, Georgia could have become more isolated.';
 const shifts=[
  {date:'2026-11-01',text:early+' '+generic,original:{notes:early}},
  {date:'2026-11-02',text:'Georgia completed laundry independently. '+generic},
  {date:'2026-11-03',text:'I helped with laundry. '+generic},
  {date:'2026-11-04',text:'Georgia went out.'},
  {date:'2026-12-01',text:late+' '+generic,original:{notes:late}},
  {date:'2026-12-02',text:laterMore+' '+generic,original:{notes:laterMore}},
  {date:'2026-12-03',text:'Georgia needed physical help with dressing after three attempts. '+generic},
  {date:'2026-12-04',text:'Georgia completed laundry independently.'}
 ].map((n,i)=>({...n,id:String(i),worker:'Worker',minutes:60}));
 const props={...fixture(),workerOnly:true,packYear:'2026',shifts,selectedShifts:new Map(shifts.map(n=>[n.id,n]))};
 for(const html of [packHTML(props),combinedReviewHTML(props,{markup:'Original shift notes'})]){
  const summary=html.split('<h2>Changes in my support needs</h2>')[1].split('</section>')[0];
  assert.match(summary,/Help needed with self care, eating and drinking was recorded more often in later notes/);
  assert.match(summary,/Help needed with self care, eating and drinking<\/th><td>1 of 4<\/td><td>3 of 4/);
  assert.match(summary,/Fewer records of help or difficulty do not establish that less help was needed/);
  const monthly=html.split('<h2>Monthly summary</h2>')[1].split('</section>')[0];
  const december=monthly.split('<h2>December 2026</h2>')[1];
  assert.match(december,/help needed with self care, eating and drinking in a larger share of shift notes/);
  assert.doesNotMatch(december,/My workers most often raised concerns about relationships and community without support/);
  const evidence=html.split('<h2>Summary of my support needs</h2>')[1].split(/<details class="pp-picker pp-choose"|<section class="review-shift-appendix">/)[0];
  for(const phrase of [early,late,laterMore])assert.ok(evidence.split(phrase).length<=2,phrase);
  assert.ok(evidence.includes(early)&&evidence.includes(late));
 }
});
