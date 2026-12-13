import { reportEditorHTML, reportPreviewHTML, hasReportDraft, reportStatus } from './personal-report.js';
const sourceLabel = 'My day note';
const fullDate = new Intl.DateTimeFormat('en-AU', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
const fullMonth = new Intl.DateTimeFormat('en-AU', {month:'long', year:'numeric', timeZone:'UTC'});
const dayLabel = date => fullDate.format(new Date(date + 'T12:00Z'));
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
const hasText = value => typeof value === 'string' && value.trim().length > 0;
const hasDuration = row => Number.isSafeInteger(row.minutes) && row.minutes >= 0;
const plural = (number,label) => number + ' ' + label + (number === 1 ? '' : 's');
const listText = values => Array.isArray(values) ? [...new Set(values.filter(hasText))].join(', ') : '';
const noteEntries = row => row.entries?.length ? row.entries : [row];
const idValid = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(id);
function validDate(date,today) {
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today)return false;
  const parsed=new Date(date+'T12:00Z');
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().startsWith(date+'T');
}
function validRows(rows,today) {
  const unique=new Map();
  for(const row of rows||[])if(row?.source==='personal'&&validDate(row.date,today))unique.set(row.date,row);
  return [...unique.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function validRecords(records,today) {
  const unique=new Map();
  for(const record of records||[]){
    if(!record||!idValid(record.id)||!['goal','risk'].includes(record.kind)||!validDate(record.date,today)||!hasText(record.title))continue;
    unique.set(record.id,record);
  }
  return [...unique.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
function validShifts(shifts,today) {
  const unique=new Map();
  for(const note of shifts||[])if(note&&idValid(note.id)&&validDate(note.date,today)&&hasText(note.text))unique.set(note.id,note);
  return [...unique.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id,undefined,{numeric:true}));
}
const selectedRows=props=>validRows(props.allRows,props.today).filter(row=>props.selectedDates?.has(row.date));
const selectedRecords=props=>validRecords(props.goalRiskRecords,props.today).filter(record=>props.selectedRecords?.has(record.id));
const selectedWorkers=props=>validShifts([...(props.selectedShifts||new Map()).values()],props.today);
const hasGoal=entry=>hasText(entry.goal)||hasText(entry.goalDetails)||!!listText(entry.goalCategories);
const hasRisk=entry=>!!(listText(entry.riskChoices)||listText(entry.riskReasons)||hasText(entry.riskDetails));
const searchText=(...values)=>values.flat(Infinity).map(v=>String(v??'')).join(' ').toLowerCase();
function daySearch(row) {
  return searchText(row.date,dayLabel(row.date),...noteEntries(row).map(e=>[
    e.goal,e.goalDetails,e.goalCategories,e.support,e.assistance,e.outcome,e.supportEnabled,e.supportMaintained,
    e.riskChoices,e.riskReasons,e.riskDetails,e.reviewContext,e.note
  ]));
}

// The bulk controls use the same filtered candidates as the visible picker.
export function packCandidates(props) {
  const query=String(props.packQuery||'').trim().toLowerCase(),filter=props.packFilter||'all',inMonth=item=>item.date.startsWith(props.month+'-');
  const match=text=>!query||text.includes(query);
  const days=filter==='shifts'?[]:validRows(props.rows,props.today).filter(row=>inMonth(row)&&
    (filter!=='goals'||noteEntries(row).some(hasGoal))&&(filter!=='risks'||noteEntries(row).some(hasRisk))&&
    (filter!=='selected'||props.selectedDates?.has(row.date))&&match(daySearch(row))).reverse();
  const records=['days','shifts'].includes(filter)?[]:validRecords(props.goalRiskRecords,props.today).filter(row=>inMonth(row)&&
    (filter!=='goals'||row.kind==='goal')&&(filter!=='risks'||row.kind==='risk')&&
    (filter!=='selected'||props.selectedRecords?.has(row.id))&&match(searchText(row.date,dayLabel(row.date),row.title,row.notes,row.outcome,row.status))).reverse();
  const shifts=['days','goals','risks'].includes(filter)?[]:validShifts(props.shifts,props.today).filter(note=>inMonth(note)&&
    (filter!=='selected'||props.selectedShifts?.has(note.id))&&match(searchText(note.date,dayLabel(note.date),note.worker,note.text))).reverse();
  return {days,records,shifts};
}
function duration(minutes) {
  const hours=Math.floor(minutes/60),remainder=minutes%60;
  return [hours?plural(hours,'hour'):'',remainder||!hours?plural(remainder,'minute'):''].filter(Boolean).join(' ');
}
function selectionSummary(notes) {
  const timed=notes.filter(hasDuration),minutes=timed.reduce((sum,row)=>sum+row.minutes,0);
  const conflicts=notes.filter(note=>!hasDuration(note)&&new Set(noteEntries(note).filter(hasDuration).map(entry=>entry.minutes)).size>1).length;
  return (timed.length?duration(minutes)+' of support recorded across '+plural(timed.length,'selected day')+'.':'No single recorded daily duration.')+
    (conflicts?' '+plural(conflicts,'date')+(conflicts===1?' has':' have')+' conflicting recorded durations, excluded from this total.':'');
}
function answer(label,text) {
  return hasText(text)?'<div><dt>'+escape(label)+'</dt><dd>'+escape(text)+'</dd></div>':'';
}
function details(fields){return fields?'<dl class="pp-fields">'+fields+'</dl>':'';}
function removeDay(row){return '<div class="pp-actions"><button type="button" data-personal="open-day" data-date="'+row.date+'">Open day note</button><button type="button" data-personal="pack-toggle" data-date="'+row.date+'">Remove date from pack</button></div>';}
function goalEvidence(row,printable) {
  const entries=noteEntries(row);
  const groups=entries.map((entry,index)=>{
    const fields=answer('Goal recorded',entry.goal)+
      answer('Recorded support time',hasDuration(entry)?duration(entry.minutes):null)+
      answer('Support received',entry.support)+answer('Highest assistance recorded',entry.assistance)+
      answer('What support enabled',entry.supportEnabled)+answer('What support helped maintain',entry.supportMaintained)+
      answer('What happened',Object.hasOwn(entry,'reviewOutcome')?entry.reviewOutcome:entry.outcome);
    const context=entry.reviewContext||entry.note;
    const contextHTML=hasText(context)?(printable?'<div class="pp-context"><h4>Other recorded My day context</h4><p>'+escape(context)+'</p></div>':
      '<details class="pp-context"><summary>Other recorded My day context, included in download</summary><p>'+escape(context)+'</p></details>'):'';
    return (entries.length>1?'<p class="pp-original">Original note '+(index+1)+' of '+entries.length+'</p>':'')+
      (!hasGoal(entry)?'<p class="pp-annotation">No goal recorded in this note.</p>':'')+
      (fields?details(fields):'<p class="pp-annotation">No other support or goal fields recorded.</p>')+contextHTML;
  }).join('');
  return '<article class="pp-evidence"><header><h3>'+escape(dayLabel(row.date))+'</h3><p>'+sourceLabel+'</p></header>'+groups+(printable?'':removeDay(row))+'</article>';
}
function riskEvidence(row,printable) {
  const entries=noteEntries(row),groups=entries.map((entry,index)=>{
    if(!hasRisk(entry))return '';
    const fields=answer('Worries recorded',listText(entry.riskChoices))+answer('Reasons recorded',listText(entry.riskReasons))+answer('Written details',entry.riskDetails);
    return (entries.length>1?'<p class="pp-original">Original note '+(index+1)+' of '+entries.length+'</p>':'')+details(fields);
  }).join('');
  return groups?'<article class="pp-evidence pp-risk-evidence"><header><h3>'+escape(dayLabel(row.date))+'</h3><p>'+sourceLabel+'</p></header>'+groups+(printable?'':removeDay(row))+'</article>':'';
}
function standaloneEvidence(record,printable) {
  const goal=record.kind==='goal',fields=answer('Recorded status',record.status)+answer(goal?'Goal details':'Risk details',record.notes)+
    answer(goal?'Progress, barriers and outcome':'Impact, protective support and outstanding gaps',record.outcome);
  return '<article class="pp-evidence"><header><h3>'+escape(record.title)+'</h3><p>'+escape(dayLabel(record.date))+' · Saved '+record.kind+' record</p></header>'+details(fields)+
    (printable?'':'<div class="pp-actions"><button type="button" data-personal="pack-record-toggle" data-record="'+escape(record.id)+'">Remove from pack</button></div>')+'</article>';
}
function shiftLabel(note){return dayLabel(note.date)+' · '+(note.worker||'Worker not recorded');}
function shiftButton(note,selected){
  return '<button type="button" class="button" data-personal="shift-toggle" data-shift="'+escape(note.id)+'" aria-pressed="'+selected+'" aria-label="'+(selected?'Remove':'Add')+' support note, '+escape(shiftLabel(note))+'">'+(selected?'Remove from pack':'Add to pack')+'</button>';
}
// The Notes page uses the same original worker notes and selection state.
export function supportNotesHTML({shifts=[],month,selectedShifts=new Map()}){
  const notes=shifts.filter(note=>note.date.startsWith(month+'-'));
  return '<section class="pp-picker"><h3>Worker support notes</h3>'+(notes.length?notes.map(note=>'<details><summary>'+escape(shiftLabel(note))+'</summary><p style="white-space:pre-wrap">'+escape(note.text)+'</p>'+shiftButton(note,selectedShifts.has(note.id))+'</details>').join(''):'<p>No worker notes available for this month.</p>')+'</section>';
}
function workerEvidence(note,printable){
  return '<article class="pp-evidence"><header><h3>'+escape(dayLabel(note.date))+'</h3><p>Shift note · '+escape(note.worker||'Worker not recorded')+'</p>'+(hasDuration(note)?'<p>Recorded shift duration: '+escape(duration(note.minutes))+'</p>':'')+'</header><blockquote>'+escape(note.text)+'</blockquote>'+(printable?'':'<div class="pp-actions">'+shiftButton(note,true)+'</div>')+'</article>';
}
export function selectedEvidence(props) {
  const days=selectedRows(props),records=selectedRecords(props),shifts=selectedWorkers(props);
  const dates=[...days,...records,...shifts].map(x=>x.date).sort();
  return {days,records,shifts,dates,total:days.length+records.length+shifts.length};
}
function dateRange(dates){return dates.length?(dates[0]===dates.at(-1)?dayLabel(dates[0]):dayLabel(dates[0])+' to '+dayLabel(dates.at(-1))):'';}
function summaryMarkup(selection) {
  const {days,records,shifts,dates,total}=selection;
  const goals=days.filter(row=>noteEntries(row).some(hasGoal)).length+records.filter(r=>r.kind==='goal').length;
  const risks=days.filter(row=>noteEntries(row).some(hasRisk)).length+records.filter(r=>r.kind==='risk').length;
  return '<div class="pp-summary"><div><strong>'+days.length+'</strong><span>My day dates</span></div><div><strong>'+goals+'</strong><span>Goal sources</span></div><div><strong>'+risks+'</strong><span>Risk sources</span></div><div><strong>'+shifts.length+'</strong><span>Shift notes</span></div></div>'+
    (total?'<div class="pp-selection-summary"><p><strong>'+escape(dateRange(dates))+'</strong></p>'+(days.length?'<p>'+escape(selectionSummary(days))+'</p>':'')+'</div>':'');
}
function renderSections(selection,printable=false) {
  const {days,records,shifts}=selection;
  const ordered=(a,b)=>a.date.localeCompare(b.date);
  const goals=[...days.map(row=>({date:row.date,html:goalEvidence(row,printable)})),...records.filter(r=>r.kind==='goal').map(row=>({date:row.date,html:standaloneEvidence(row,printable)}))].sort(ordered);
  const risks=[...days.filter(row=>noteEntries(row).some(hasRisk)).map(row=>({date:row.date,html:riskEvidence(row,printable)})),...records.filter(r=>r.kind==='risk').map(row=>({date:row.date,html:standaloneEvidence(row,printable)}))].sort(ordered);
  const section=(key,title,items,empty)=>'<section class="pp-evidence-section pp-'+key+'" aria-label="'+title+'"><h2>'+title+'</h2>'+(items.length?items.map(item=>item.html).join(''):'<p class="pp-empty">'+empty+'</p>')+'</section>';
  return section('goals','Goals and support',goals,'No selected goal or My day evidence.')+section('risks','Risks and reasons',risks,'No risks recorded in the selected evidence.')+
    section('shifts','Shift notes',shifts.map(row=>({html:workerEvidence(row,printable)})),'No shift notes selected.');
}
function choice(label,description,attrs,selected){
  return '<li><button type="button" class="pp-choice" '+attrs+' aria-pressed="'+selected+'"><span class="pp-mark" aria-hidden="true">'+(selected?'&#10003;':'+')+'</span><span><strong>'+escape(label)+'</strong><small>'+escape(description)+'</small></span></button></li>';
}
function candidate(row,selected) {
  const entries=noteEntries(row);
  const description=[...entries.map(e=>e.goal),...entries.map(e=>listText(e.riskChoices)),row.support,row.assistance,row.note].find(hasText)||(hasDuration(row)?duration(row.minutes)+' of recorded support.':'My day note');
  return choice(dayLabel(row.date),description,'data-personal="pack-toggle" data-date="'+row.date+'"',selected);
}
function recordCandidate(row,selected) {
  return choice(row.title,dayLabel(row.date)+' · '+(row.kind==='goal'?'Goal':'Risk')+(row.notes?', '+row.notes:''),'data-personal="pack-record-toggle" data-record="'+escape(row.id)+'"',selected);
}
function shiftCandidate(note,selected) {
  return choice(shiftLabel(note),note.text,'data-personal="shift-toggle" data-shift="'+escape(note.id)+'"',selected);
}
export function packHTML(props) {
  const selection=selectedEvidence(props),shown=packCandidates(props),{days,records,shifts}=shown,totalShown=days.length+records.length+shifts.length;
  const hasDraft=hasReportDraft(props.reportDraft),canDownload=selection.total||hasDraft;
  const selectedCount=days.filter(r=>props.selectedDates?.has(r.date)).length+records.filter(r=>props.selectedRecords?.has(r.id)).length+shifts.filter(r=>props.selectedShifts?.has(r.id)).length;
  const options=[['all','All evidence'],['goals','Goals'],['risks','Risks'],['days','My day'],['shifts','Shift notes'],['selected','Selected this month']];
  const filter='<label>Source<select data-personal="pack-filter">'+options.map(([key,label])=>'<option value="'+key+'"'+((props.packFilter||'all')===key?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
  const group=(title,items,render)=>items.length?'<div class="pp-picker-group"><h4>'+title+' <span>'+items.length+'</span></h4><ul>'+items.map(render).join('')+'</ul></div>':'';
  return '<section class="pp-pack" aria-labelledby="pp-title"><header class="pp-head"><div><h2 id="pp-title" tabindex="-1">Review pack</h2><p>Goals, risks and shift notes, with dated My day evidence.</p></div><div class="pp-head-actions"><button type="button" class="button" data-personal="report-generate">'+(selection.total?'Regenerate report':'Generate from this month')+'</button><button type="button" class="button" data-personal="pack-clear"'+(selection.total?'':' disabled')+'>Clear selection</button><button type="button" class="button primary" data-personal="pack-download"'+(canDownload?'':' disabled')+'>Download printable pack</button></div>'+summaryMarkup(selection)+'</header>'+
    '<details class="pp-report-shell" data-pr-detail="report"'+(props.reportOpen?' open':'')+'><summary>Edit the automatic report</summary>'+reportEditorHTML(selection,props.reportDraft)+'</details>'+
    '<section class="pp-report-page" aria-labelledby="pp-preview-title"><h3 id="pp-preview-title" tabindex="-1">Report preview</h3><div data-report-preview>'+reportPreviewHTML(selection,props.reportDraft)+'</div></section>'+
    '<div class="pp-layout"><section class="pp-picker" aria-labelledby="pp-choose-title"><h3 id="pp-choose-title">Choose evidence</h3><p>'+escape(fullMonth.format(new Date(props.month+'-01T12:00Z')))+'</p><div class="pp-filters"><label>Search<input type="search" data-personal="pack-search" value="'+escape(props.packQuery||'')+'" placeholder="Search date, goal, risk or worker"></label>'+filter+'</div>'+
    '<div class="pp-bulk"><span>'+selectedCount+' of '+totalShown+' shown selected</span><button type="button" class="button" data-personal="pack-select-shown"'+(totalShown>selectedCount?'':' disabled')+'>Select shown</button><button type="button" class="button" data-personal="pack-remove-shown"'+(selectedCount?'':' disabled')+'>Remove shown</button></div>'+
    '<p class="pp-hint">Selecting evidence automatically builds the report, unless you have edited the wording. Selected evidence stays in the pack when you change month.</p>'+
    (totalShown?group('My day notes',days,row=>candidate(row,props.selectedDates?.has(row.date)))+group('Saved goal and risk records',records,row=>recordCandidate(row,props.selectedRecords?.has(row.id)))+group('Shift notes',shifts,row=>shiftCandidate(row,props.selectedShifts?.has(row.id))):'<p class="pp-empty">No matching evidence in this month.</p>')+'</section>'+
    '<section class="pp-preview" aria-labelledby="pp-evidence-title"><h3 id="pp-evidence-title">Selected source evidence</h3>'+(selection.total?'<p class="pp-hint">Full recorded source notes included in the download.</p>'+renderSections(selection):'<p class="pp-empty">Select a dated note, goal, risk or shift note to build your pack.</p>')+'</section></div></section>';
}
export function downloadPersonalPack(props) {
  const selection=selectedEvidence(props);
  if(!selection.total&&!hasReportDraft(props.reportDraft))return false;
  const title='Participant review report and selected evidence';
  const html='<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>'+
    '*{box-sizing:border-box}body{max-width:54rem;margin:2rem auto;padding:0 clamp(1rem,4vw,3rem);font:1rem/1.5 system-ui,sans-serif;color:#263e47}h1,h2,h3,h4{color:#125d66;line-height:1.3;margin:.8rem 0 .35rem}p{margin:.2rem 0;white-space:pre-wrap;overflow-wrap:anywhere}.pp-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:.6rem;margin:1rem 0}.pp-summary div{border:1px solid #bdd0d4;padding:.7rem;border-radius:6px}.pp-summary strong,.pp-summary span{display:block}.pp-summary span{font-size:.85rem}.pp-evidence-section{margin-top:1.6rem}.pp-evidence-section>h2{border-bottom:2px solid #125d66;padding-bottom:.4rem}.pp-evidence{border-bottom:1px solid #d5e1e4;padding:.8rem 0}.pp-evidence header p,.pp-annotation,.pp-original,.pp-empty{color:#496270;font-size:.9rem}.pp-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr));gap:.7rem 1.3rem;margin:.8rem 0}.pp-fields dt{font-weight:650;color:#365a65}.pp-fields dd,blockquote{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}blockquote{border-left:3px solid #83a5b3;padding-left:.8rem}.pp-context{border-left:2px solid #bdd0d4;padding-left:.7rem;margin-top:.8rem}@media(max-width:520px){.pp-summary{grid-template-columns:repeat(2,1fr)}}@media print{body{max-width:none;margin:0;padding:0;font-size:11pt}.pp-evidence header,h2,h3,h4,dt{break-after:avoid}p,blockquote,dd{orphans:3;widows:3}@page{margin:17mm}}.pp-report-preview{margin:1.5rem 0}.pp-report-preview>h2{border-bottom:2px solid #125d66;padding-bottom:.4rem}.pp-report-goal{border-bottom:1px solid #d5e1e4;padding:.8rem 0}.pp-report-fields{display:grid;grid-template-columns:minmax(0,1fr);gap:.75rem 1.2rem}.pp-report-fields dt{font-weight:650;color:#365a65}.pp-report-fields dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.pp-report-missing,.pp-review-state{color:#496270;font-size:.9rem}.pp-report-links ul{padding-left:1.3rem;margin:.4rem 0}.pp-report-disclaimer{background:#f2f6f7;padding:.7rem .85rem;border-radius:6px}.pp-report-goal-head{border-bottom:1px solid #bdd0d4;padding-bottom:.55rem;margin-bottom:.7rem}.pp-report-kicker,.pp-report-source-count{font-size:.85rem;color:#496270}.pp-report-goal h3{font-size:1.15rem;line-height:1.4}.pp-report-field-block{padding:.45rem 0;border-bottom:1px solid #e0e8e9}.pp-report-fields dt{margin-bottom:.35rem}.pp-report-fields dd p{margin:.25rem 0 .4rem}.pp-report-examples{list-style:none;padding:0;margin:.35rem 0;display:grid;gap:.4rem}.pp-report-examples li{border-left:2px solid #83a5b3;padding:.2rem 0 .2rem .65rem}.pp-report-evidence-label{display:block;color:#496270;font-weight:600;font-size:.85rem}.pp-report-examples p{margin:.15rem 0 0}.pp-report-goal-head,.pp-report-evidence-label{break-after:avoid}</style></head><body><main><h1>'+title+'</h1><p>Selected evidence from Georgia’s Records.</p>'+(hasReportDraft(props.reportDraft)?'':'<p>'+escape(reportStatus(selection,props.reportDraft))+'</p>')+summaryMarkup(selection)+reportPreviewHTML(selection,props.reportDraft,true)+renderSections(selection,true)+'</main></body></html>';
  const href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),link=document.createElement('a');
  link.href=href;
  const range=!selection.dates.length?'draft':selection.dates[0]===selection.dates.at(-1)?selection.dates[0]:selection.dates[0]+'-to-'+selection.dates.at(-1);
  link.download='my-review-pack-'+range+'.html';
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
  return true;
}
