import { reportEditorHTML, reportPreviewHTML, hasReportDraft, reportStatus } from './personal-report.js';
const sourceLabel = 'My day note';
const fullDate = new Intl.DateTimeFormat('en-AU', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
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
  const query=String(props.packQuery||'').trim().toLowerCase(),filter=props.packFilter||'all',inMonth=item=>props.packAllMonths===true||item.date.startsWith(props.month+'-');
  const match=text=>!query||text.includes(query);
  const days=filter==='shifts'?[]:validRows(props.packAllMonths?props.allRows:props.rows,props.today).filter(row=>inMonth(row)&&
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
      answer('Recorded support time',hasDuration(entry)?duration(entry.minutes):null)+answer('Tasks I could not manage',listText(entry.unmanagedTasks))+answer('Tasks with support',listText(entry.supportTasks))+
      answer('Support received',entry.support)+answer('Highest assistance recorded',entry.assistance)+
      answer('What support enabled',entry.supportEnabled)+answer('What support helped maintain',entry.supportMaintained)+
      answer('What happened',Object.hasOwn(entry,'reviewOutcome')?entry.reviewOutcome:entry.outcome)+answer('Worries recorded',listText(entry.riskChoices))+answer('Reasons recorded',listText(entry.riskReasons))+answer('Written risk details',entry.riskDetails);
    const context=entry.reviewContext||entry.note;
    const contextHTML=hasText(context)?(printable?'<div class="pp-context"><h4>Other recorded My day context</h4><p>'+escape(context)+'</p></div>':
      '<details class="pp-context"><summary>Other recorded My day context, included in download</summary><p>'+escape(context)+'</p></details>'):'';
    return (entries.length>1?'<p class="pp-original">Original note '+(index+1)+' of '+entries.length+'</p>':'')+
      (!hasGoal(entry)?'<p class="pp-annotation">No goal recorded in this note.</p>':'')+
      (fields?details(fields):'<p class="pp-annotation">No other support or goal fields recorded.</p>')+contextHTML;
  }).join('');
  return '<article class="pp-evidence" id="source-day-'+escape(row.date)+'"><header><h3>'+escape(dayLabel(row.date))+'</h3><p>'+sourceLabel+'</p></header>'+groups+(printable?'':removeDay(row))+'</article>';
}
function standaloneEvidence(record,printable) {
  const goal=record.kind==='goal',fields=answer('Recorded status',record.status)+answer(goal?'Goal details':'Risk details',record.notes)+
    answer(goal?'Progress, barriers and outcome':'Impact, protective support and outstanding gaps',record.outcome);
  return '<article class="pp-evidence" id="source-record-'+escape(record.id)+'"><header><h3>'+escape(record.title)+'</h3><p>'+escape(dayLabel(record.date))+' · Saved '+record.kind+' record</p></header>'+details(fields)+
    (printable?'':'<div class="pp-actions"><button type="button" data-personal="pack-record-toggle" data-record="'+escape(record.id)+'">Remove from pack</button></div>')+'</article>';
}
function shiftLabel(note){return dayLabel(note.date)+' · '+(note.worker||'Worker not recorded');}
function shiftButton(note,selected){
  return '<button type="button" class="button" data-personal="shift-toggle" data-shift="'+escape(note.id)+'" aria-pressed="'+selected+'" aria-label="'+(selected?'Remove':'Add')+' support note, '+escape(shiftLabel(note))+'">'+(selected?'Remove from pack':'Add to pack')+'</button>';
}
// The Notes page uses the same original worker notes and selection state.
export function supportNotesHTML({shifts=[],month,selectedShifts=new Map()}){
  const notes=shifts.filter(note=>note.date.startsWith(month+'-'));
  return '<section class="pp-picker" aria-label="Shift notes">'+(notes.length?notes.map(note=>'<details><summary>'+escape(shiftLabel(note))+'</summary><p style="white-space:pre-wrap">'+escape(note.text)+'</p>'+shiftButton(note,selectedShifts.has(note.id))+'</details>').join(''):'<p>No worker notes available for this month.</p>')+'</section>';
}
function workerEvidence(note,printable){
  return '<article class="pp-evidence" id="source-shift-'+escape(note.id)+'"><header><h3>'+escape(dayLabel(note.date))+'</h3><p>Shift note · '+escape(note.worker||'Worker not recorded')+'</p>'+(hasDuration(note)?'<p>Recorded shift duration: '+escape(duration(note.minutes))+'</p>':'')+'</header><blockquote>'+escape(note.text)+'</blockquote>'+(printable?'':'<div class="pp-actions">'+shiftButton(note,true)+'</div>')+'</article>';
}
export function selectedEvidence(props) {
  const days=selectedRows(props),records=selectedRecords(props),shifts=selectedWorkers(props);
  const dates=[...days,...records,...shifts].map(x=>x.date).sort();
  return {days,records,shifts,dates,total:days.length+records.length+shifts.length};
}
function dateRange(dates){return dates.length?(dates[0]===dates.at(-1)?dayLabel(dates[0]):dayLabel(dates[0])+' to '+dayLabel(dates.at(-1))):'';}
function summaryMarkup(selection) {
  const {days,records,shifts,dates,total}=selection;
  if(!total)return '';
  const timed=shifts.filter(hasDuration),totalShift=timed.reduce((sum,row)=>sum+row.minutes,0);
  return '<div class="pp-selection-summary"><p><strong>'+escape(dateRange(dates))+'</strong></p><p>'+escape(plural(days.length,'My day date')+', '+plural(records.length,'saved goal or risk record')+', '+plural(shifts.length,'shift note')+'.')+'</p>'+(days.length?'<p>'+escape(selectionSummary(days))+'</p>':'')+(timed.length?'<p>'+escape(duration(totalShift)+' recorded across '+plural(timed.length,'shift note')+'. These hours may overlap with My day hours and are not added to them.')+'</p>':'')+'</div>';
}

function fundingTable(headers,rows){
  return '<div class="pp-table-wrap"><table class="pp-funding-table"><thead><tr>'+headers.map(h=>'<th scope="col">'+escape(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((value,i)=>i===0?'<th scope="row">'+escape(value)+'</th>':'<td>'+escape(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function monthlySupport(selection){
  const months=[...new Set(selection.dates.map(d=>d.slice(0,7)))].sort();
  return '<section class="pp-funding-section"><h2>Recorded support</h2>'+(months.length?fundingTable(['Month','Day notes','Daily support time','Shift notes','Shift time'],months.map(month=>{
    const days=selection.days.filter(r=>r.date.startsWith(month)),shifts=selection.shifts.filter(r=>r.date.startsWith(month));
    const hours=rows=>{const timed=rows.filter(hasDuration);return timed.length?duration(timed.reduce((sum,r)=>sum+r.minutes,0))+' ('+timed.length+'/'+rows.length+' timed)':'Not recorded';};
    return [new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00Z')),String(days.length),hours(days),String(shifts.length),hours(shifts)];
  }))+'<p class="pp-funding-note">Daily and shift hours may overlap. They are shown separately and are not added together. Only available notes and unambiguous recorded durations are counted.</p>':'<p>No evidence included.</p>')+'</section>';
}

const anchor=(id,label,printable)=>'<a href="#'+escape(id)+'"'+(printable?'':' data-pack-source="'+escape(id)+'"')+'>'+escape(label)+'</a>';
const periodName=month=>new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00Z'));
const chartFields=[['outing','Outings','#bca7cf'],['social','Social','#87b6ab'],['appointment','Appointments','#97b5d3'],['mood','Mood noted','#a6c8a0'],['assistance','Assistance noted','#83aec7']];
function monthWeeks(selection,month){
  const last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate();
  return Array.from({length:Math.ceil(last/7)},(_,i)=>{
    const first=i*7+1,end=Math.min(first+6,last),rows=selection.days.filter(r=>r.date.startsWith(month)&&+r.date.slice(8)>=first&&+r.date.slice(8)<=end);
    const values=chartFields.map(([key])=>{
      const known=rows.filter(r=>typeof r[key]==='boolean'||hasText(r[key]));
      return known.length?known.filter(r=>r[key]===true||hasText(r[key])).length:null;
    });
    const timed=rows.filter(hasDuration);
    return {first,end,values,minutes:timed.length?timed.reduce((sum,r)=>sum+r.minutes,0):null,rows:rows.length};
  });
}
function functionalityChart(selection,month,printable){
  const weeks=monthWeeks(selection,month),left=44,right=600,top=30,bottom=205;
  const maxDays=7,maxHours=Math.max(10,Math.ceil(Math.max(0,...weeks.map(w=>(w.minutes||0)/60))/10)*10);
  const groupWidth=(right-left)/weeks.length,barWidth=Math.min(17,groupWidth/7),x=i=>left+(i+.5)*groupWidth;
  const y=value=>bottom-value/maxDays*(bottom-top),hy=minutes=>bottom-minutes/60/maxHours*(bottom-top);
  const hasValues=weeks.some(w=>w.minutes!==null||w.values.some(v=>v!==null));
  let svg='';
  for(let i=0;i<=maxDays;i++){
    const yy=y(i);svg+='<line x1="'+left+'" x2="'+right+'" y1="'+yy+'" y2="'+yy+'" stroke="#d4e2df"/><text x="'+(left-8)+'" y="'+(yy+4)+'" text-anchor="end">'+i+'</text>';
  }
  for(let i=0;i<=4;i++){const yy=bottom-i/4*(bottom-top);svg+='<text x="'+(right+8)+'" y="'+(yy+4)+'" text-anchor="start">'+Number((maxHours*i/4).toFixed(1))+'</text>';}
  svg+='<text x="'+left+'" y="15">Days</text><text x="'+right+'" y="15" text-anchor="end">Hours</text>';
  weeks.forEach((w,i)=>{
    w.values.forEach((v,j)=>{
      if(v===null)return;const bx=x(i)+(j-2.5)*(barWidth+2),yy=y(v),height=bottom-yy;
      svg+='<rect x="'+bx+'" y="'+(v===0?bottom-2:yy)+'" width="'+barWidth+'" height="'+(v===0?2:height)+'" rx="1.5" fill="'+chartFields[j][2]+'"><title>'+escape(chartFields[j][1]+', '+v+' days')+'</title></rect>';
    });
    svg+='<text x="'+x(i)+'" y="228" text-anchor="middle">'+w.first+' to '+w.end+'</text>';
  });
  let path='',pen=false;
  weeks.forEach((w,i)=>{if(w.minutes===null){pen=false;return;}path+=(pen?' L':' M')+x(i)+' '+hy(w.minutes);pen=true;});
  if(path)svg+='<path d="'+path+'" fill="none" stroke="#527e77" stroke-width="3"/>';
  weeks.forEach((w,i)=>{if(w.minutes!==null)svg+='<circle cx="'+x(i)+'" cy="'+hy(w.minutes)+'" r="4" fill="#527e77"><title>'+escape(duration(w.minutes))+'</title></circle>';});
  const legend='<div class="pp-chart-legend">'+chartFields.map(([,label,colour])=>'<span><i style="background:'+colour+'"></i>'+label+'</span>').join('')+'<span><i class="pp-line-key"></i>Daily support hours</span></div>';
  const table=fundingTable(['Dates',...chartFields.map(([,label])=>label),'Hours'],weeks.map(w=>[w.first+' to '+w.end,...w.values.map(v=>v===null?'Not recorded':String(v)),w.minutes===null?'Not recorded':duration(w.minutes)]));
  return '<section class="pp-support-panel pp-functionality"><h2>Support Hours and Functionality</h2><p class="pp-period-label">'+escape(periodName(month))+'</p>'+(hasValues?legend+'<svg class="pp-functionality-chart" viewBox="0 0 650 242" role="img" aria-label="Weekly recorded activity days and daily support hours">'+svg+'</svg>':'<p class="pp-empty">No chart data recorded for this month.</p>')+(printable?table:'<details class="pp-week-summary"><summary>Week summaries</summary>'+table+'</details>')+'</section>';
}
const trackerFields=[
 ['E','Easier day','#5b8e83',r=>r.rating==='easier'],['H','Harder day','#8a889b',r=>r.rating==='harder'],['U','Usual day','#adc3cb',r=>r.rating==='usual'],
 ['O','Outing','#487d90',r=>r.outing===true],['A','Appointment','#668aa4',r=>r.appointment===true],['S','Social','#7a9d94',r=>r.social===true],
 ['P','Pain','#556d86',r=>r.pain===true],['M','Mood noted','#777e9b',r=>hasText(r.mood)],['F','Fatigue','#a5b8c7',r=>r.fatigue===true],
 ['SW','Swallowing','#678f9a',r=>r.swallow===true],['SC','Sheet change','#97b2b6',r=>r.sheet===true],['AS','Assistance','#817198',r=>hasText(r.assistance)]
];
function monthlyTracker(selection,month,printable){
  const byDate=new Map(selection.days.filter(r=>r.date.startsWith(month)).map(r=>[r.date,r]));
  const last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate();
  const legend='<div class="pp-tracker-legend">'+trackerFields.map(([,label,colour])=>'<span><i style="background:'+colour+'"></i>'+label+'</span>').join('')+'</div>';
  const rows=Array.from({length:last},(_,i)=>{
    const date=month+'-'+String(i+1).padStart(2,'0'),row=byDate.get(date),weekday=new Intl.DateTimeFormat('en-AU',{weekday:'short',timeZone:'UTC'}).format(new Date(date+'T12:00Z'));
    return '<tr'+(row?' class="pp-tracker-recorded"':'')+'><th scope="row">'+(row?anchor('source-day-'+date,weekday+' '+(i+1),printable):escape(weekday+' '+(i+1)))+'</th>'+trackerFields.map(([,label,colour,read])=>'<td title="'+escape(label+(row&&read(row)?', recorded':', not marked'))+'">'+(row&&read(row)?'<i class="pp-tracker-mark" style="background:'+colour+'" aria-label="Recorded"></i>':'')+'</td>').join('')+'</tr>';
  }).join('');
  return '<section class="pp-support-panel pp-month-tracker"><h2>Monthly tracker</h2><p class="pp-period-label">'+escape(periodName(month))+'</p>'+legend+'<div class="pp-tracker-scroll"><table class="pp-tracker-table"><thead><tr><th scope="col">Day</th>'+trackerFields.map(([code,label])=>'<th scope="col" title="'+label+'">'+code+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div><p class="pp-funding-note">Marked cells are recorded observations. Blank cells do not establish absence.</p></section>';
}
function supportAtAGlance(selection,printable){
  const {days,shifts,records}=selection;
  const timed=days.filter(hasDuration),shiftTimed=shifts.filter(hasDuration);
  const total=rows=>rows.length?duration(rows.reduce((sum,row)=>sum+row.minutes,0)):'Not recorded';
  const stats=[['Day notes',String(days.length)],['Recorded daily support',total(timed)],['Shift notes',String(shifts.length)],['Recorded shift time',total(shiftTimed)]];
  return '<div class="pp-support-stats">'+stats.map(([label,value])=>'<div class="pp-support-stat"><span>'+escape(label)+'</span><strong>'+escape(value)+'</strong></div>').join('')+'</div>';
}
// These counts are derived from explicit recorded task labels only. No time is allocated
// to a particular task or inferred from a goal, risk or a free-text shift note.
const supportGroups=[
 ['Domestic support',/^(?:clean(?:ing)?(?: and tidying(?: up)?)?|tidying|laundry|do laundry|put away laundry|sheet change|food preparation|meal preparation|meal prep|shower(?:\/get dressed)?|get dressed|brush teeth|get up|hang up towel|put away clothes|self care|breakfast|lunch|dinner|dishes|medication routine|myra care|feed myra)$/i],
 ['Community access',/^(?:groceries|errands|walking myra|walk myra|dog walk|getting out|going out|go out|community activities|outing|outings)$/i],
 ['Appointment attendance',/^(?:appointment|attending appointments|attended an appointment|organising an appointment|appointments)$/i],
 ['Emotional and social connection',/^(?:emotional wellbeing|emotional regulation|socialising|social connection|communication|autonomy|decision making)$/i]
];
function supportBreakdown(selection,printable){
  const groups=supportGroups.map(([label,pattern])=>({label,pattern,tasks:new Map(),dates:new Set()}));
  groups.push({label:'Other recorded support',pattern:null,tasks:new Map(),dates:new Set()});
  for(const row of selection.days){
    const tasks=[...new Set(noteEntries(row).flatMap(e=>e.supportTasks||[]).filter(hasText))];
    for(const task of tasks){
      const group=groups.find(g=>g.pattern?.test(task.trim()))||groups.at(-1);
      group.dates.add(row.date);
      const dates=group.tasks.get(task)||new Set();dates.add(row.date);group.tasks.set(task,dates);
    }
  }
  return '<section class="pp-support-panel"><h2>Support breakdown</h2><div class="pp-support-grid">'+groups.filter((g,i)=>i<4||g.tasks.size).map(g=>'<article class="pp-support-card"><h3>'+escape(g.label)+'</h3><div class="pp-support-card-total"><strong>'+g.dates.size+'</strong><span>'+ (g.dates.size===1?'date':'dates')+' with support recorded</span></div><ul>'+[...g.tasks].sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0])).map(([task,dates])=>'<li><span>'+escape(task)+'</span><strong>'+dates.size+'</strong></li>').join('')+'</ul>'+(g.tasks.size?'<p class="pp-support-links">'+[...g.dates].sort().reverse().map(date=>anchor('source-day-'+date,dayLabel(date),printable)).join(', ')+'</p>':'<p class="pp-empty">No matching task recorded.</p>')+'</article>').join('')+'</div><p class="pp-funding-note">Counts use recorded tasks with support. A day can appear in several categories. Shift hours are not estimated by task.</p></section>';
}
function goalsAndRisks(selection,printable){
  const groups={goal:new Map(),risk:new Map()};
  const add=(kind,label,id,date,detail)=>{
    if(!hasText(label))return;
    const key=label.trim(),group=groups[kind].get(key)||{label:key,refs:new Map(),detail:''};
    group.refs.set(id,{id,date});if(hasText(detail))group.detail=detail;
    groups[kind].set(key,group);
  };
  for(const day of selection.days)for(const e of noteEntries(day)){
    const id='source-day-'+day.date,categories=e.goalCategories||[];
    for(const label of categories)add('goal',label,id,day.date,'');
    if(hasText(e.goalDetails)||hasText(e.goal))add('goal',e.goalDetails||e.goal,id,day.date,'');
    for(const label of e.riskChoices||[])add('risk',label,id,day.date,'');
    if(hasText(e.riskDetails)&&!(e.riskChoices||[]).length)add('risk',e.riskDetails,id,day.date,'');
  }
  for(const row of selection.records)add(row.kind,row.title,'source-record-'+row.id,row.date,[row.status,row.notes,row.outcome].filter(hasText).join('\n'));
  const markup=(kind,title,empty)=>'<section class="pp-support-panel pp-story"><h2>'+title+'</h2>'+([...groups[kind].values()].length?[...groups[kind].values()].map(g=>'<article><h3>'+escape(g.label)+'</h3>'+(g.detail?'<p>'+escape(g.detail)+'</p>':'')+'<p class="pp-support-links">'+[...g.refs.values()].sort((a,b)=>b.date.localeCompare(a.date)).map(ref=>anchor(ref.id,dayLabel(ref.date),printable)).join(', ')+'</p></article>').join(''):'<p class="pp-empty">'+empty+'</p>')+'</section>';
  const maintained=selection.days.filter(row=>noteEntries(row).some(e=>hasText(e.supportMaintained)));
  const assistance=selection.days.filter(row=>noteEntries(row).some(e=>hasText(e.assistance)));
  const continuity='<section class="pp-support-panel pp-story"><h2>Support continuity</h2><article><h3>Maintaining existing capacity</h3><p>'+maintained.length+' recorded '+(maintained.length===1?'date':'dates')+'</p><p class="pp-support-links">'+maintained.map(row=>anchor('source-day-'+row.date,dayLabel(row.date),printable)).join(', ')+'</p></article><article><h3>Assistance described</h3><p>'+assistance.length+' recorded '+(assistance.length===1?'date':'dates')+'</p><p class="pp-support-links">'+assistance.map(row=>anchor('source-day-'+row.date,dayLabel(row.date),printable)).join(', ')+'</p></article></section>';
  return '<div class="pp-story-grid">'+continuity+markup('goal','Goals','No goals recorded.')+markup('risk','Risks','No risks recorded.')+'</div>';
}
function notableNotes(selection,printable){
  const notes=selection.days.filter(row=>hasText(row.note)).slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
  return '<section class="pp-support-panel pp-notable"><h2>Things worth noting</h2>'+(notes.length?notes.map(row=>'<article><p class="pp-support-links">'+anchor('source-day-'+row.date,dayLabel(row.date),printable)+'</p><p>'+escape(row.note)+'</p></article>').join(''):'<p class="pp-empty">No written day notes included.</p>')+'</section>';
}
function supportOverview(selection,printable=false,month){
  const months=[...new Set(selection.dates.map(d=>d.slice(0,7)))].sort();
  const chosen=/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')?month:months.at(-1);
  const view=chosen?'<div class="pp-at-a-glance"><div class="pp-chart-column">'+functionalityChart(selection,chosen,printable)+notableNotes(selection,printable)+'</div>'+monthlyTracker(selection,chosen,printable)+'</div>':notableNotes(selection,printable);
  const extra=printable?months.filter(m=>m!==chosen).map(m=>'<div class="pp-print-month">'+functionalityChart(selection,m,true)+monthlyTracker(selection,m,true)+'</div>').join(''):'';
  return supportAtAGlance(selection,printable)+view+supportBreakdown(selection,printable)+goalsAndRisks(selection,printable)+monthlySupport(selection)+extra;
}
const dashboardCSS='.pp-funding-section{margin:1rem 0 1.4rem}.pp-funding-section h2{margin:1rem 0 .5rem;border-bottom:2px solid #397282;padding-bottom:.35rem}.pp-funding-section h3{margin:.8rem 0 .35rem}.pp-table-wrap{overflow:auto;margin:.5rem 0 .8rem}.pp-funding-table{border-collapse:collapse;width:100%;font-size:.9rem;line-height:1.4;text-align:left}.pp-funding-table th,.pp-funding-table td{padding:.55rem .65rem;border-bottom:1px solid #cbdde0;vertical-align:top;overflow-wrap:anywhere}.pp-funding-table thead{background:#d4e5e8;color:#234d5b}.pp-funding-table tbody tr:nth-child(even){background:#f4f8f9}.pp-funding-table tbody th{font-weight:600}.pp-funding-note{font-size:.9rem;color:#496270}.pp-funding-breakdowns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr));gap:1rem}.pp-needs-category{margin-bottom:1.15rem}@media print{.pp-table-wrap{overflow:visible}.pp-funding-table{font-size:9pt}.pp-funding-table tr{break-inside:avoid}.pp-funding-table thead{display:table-header-group}}';

const tabCSS='.pp-chart-column{display:grid;gap:12px;min-width:0}.pp-period-label{font-size:.9rem;color:#496270;margin-bottom:.5rem}.pp-chart-legend,.pp-tracker-legend{display:flex;flex-wrap:wrap;gap:.35rem .7rem;font-size:.8rem}.pp-chart-legend span,.pp-tracker-legend span{display:inline-flex;align-items:center;gap:.3rem}.pp-chart-legend i,.pp-tracker-legend i{display:inline-block;width:10px;height:10px;border-radius:2px}.pp-chart-legend i.pp-line-key{width:16px;height:3px;background:#527e77}.pp-functionality-chart{display:block;width:100%;height:auto;max-width:650px;margin:.5rem auto;font:10px system-ui;fill:#496270}.pp-tracker-scroll{overflow:auto;margin:.5rem 0}.pp-tracker-table{border-collapse:collapse;width:100%;font-size:9pt;text-align:center}.pp-tracker-table th,.pp-tracker-table td{border:1px solid #c9d9de;padding:2px 3px}.pp-tracker-table thead{background:#d6e5e9;color:#244d5b}.pp-tracker-table th:first-child{text-align:left;white-space:nowrap}.pp-tracker-table td{min-width:15px;height:18px}.pp-tracker-mark{display:inline-block;width:8px;height:8px;border-radius:50%;print-color-adjust:exact;-webkit-print-color-adjust:exact}.pp-tracker-recorded{background:#f2f8fa}.pp-week-summary summary{cursor:pointer;color:#195568;font-weight:600}.pp-support-card h3{margin:0;background:#1d7183;color:white;padding:.6rem .75rem;border-radius:4px 4px 0 0;print-color-adjust:exact;-webkit-print-color-adjust:exact}.pp-support-card:nth-child(2) h3{background:#28848a}.pp-support-card:nth-child(3) h3{background:#456f8a}.pp-support-card:nth-child(4) h3{background:#438579}.pp-support-card:nth-child(n+5) h3{background:#657f8c}@media print{.pp-print-month{break-before:page}.pp-tracker-table tr{break-inside:avoid}.pp-functionality{break-inside:avoid}.pp-functionality-chart{max-height:220px}.pp-tracker-table{font-size:8pt}.pp-tracker-table td{height:15px}}';
const supportDashboardCSS='.pp-support-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem;margin:1rem 0}.pp-support-stat{border:1px solid #bdd0d4;padding:.7rem}.pp-support-stat span,.pp-support-stat strong{display:block}.pp-support-stat strong{font-size:1.15rem;color:#125d66}.pp-support-grid,.pp-story-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}.pp-support-panel,.pp-funding-section{margin:1rem 0}.pp-support-panel h2{border-bottom:2px solid #397282;padding-bottom:.35rem}.pp-support-card{padding:.7rem;border:1px solid #bdd0d4;break-inside:avoid}.pp-support-card h3{font-size:1rem}.pp-support-card-total strong{font-size:1.5rem;color:#125d66;margin-right:.4rem}.pp-support-card ul{padding:0;list-style:none}.pp-support-card li{display:flex;justify-content:space-between;gap:.6rem;border-bottom:1px solid #d5e1e4;padding:.3rem 0}.pp-support-links{font-size:.85rem;overflow-wrap:anywhere}.pp-story article,.pp-notable article{padding:.5rem 0;border-bottom:1px solid #d5e1e4}.pp-story article p,.pp-notable article p{white-space:pre-wrap;overflow-wrap:anywhere}@media(max-width:35rem){.pp-support-grid,.pp-story-grid{grid-template-columns:1fr}}@media print{.pp-story-grid{display:block}.pp-support-stat,.pp-support-card{break-inside:avoid}}';
function renderSections(selection,printable=false) {
  const {days,records,shifts}=selection;
  const section=(key,title,items,empty)=>'<section class="pp-evidence-section pp-'+key+'" aria-label="'+title+'"><h2>'+title+'</h2>'+(items.length?items.join(''):'<p class="pp-empty">'+empty+'</p>')+'</section>';
  return section('days','My day notes',days.map(row=>goalEvidence(row,printable)),'No My day notes selected.')+
    section('records','Saved goals and risks',records.map(row=>standaloneEvidence(row,printable)),'No saved goal or risk records selected.')+
    section('shifts','Shift notes',shifts.map(row=>workerEvidence(row,printable)),'No shift notes selected.');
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
  const options=[['all','All evidence'],['goals','Goals'],['risks','Risks'],['days','My day'],['shifts','Shift notes'],['selected','Included evidence']];
  const period='<label>Evidence period<select data-personal="pack-period"><option value="all"'+(props.packAllMonths?' selected':'')+'>All available dates</option><option value="month"'+(!props.packAllMonths?' selected':'')+'>Selected month</option></select></label>';
  const filter='<label>Source<select data-personal="pack-filter">'+options.map(([key,label])=>'<option value="'+key+'"'+((props.packFilter||'all')===key?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
  const group=(title,items,render)=>items.length?'<div class="pp-picker-group"><h4>'+title+' <span>'+items.length+'</span></h4><ul>'+items.map(render).join('')+'</ul></div>':'';
  return '<section class="pp-pack" aria-labelledby="pp-title"><header class="pp-head"><h2 id="pp-title" tabindex="-1">Review pack</h2><div class="pp-head-actions"><button type="button" class="button primary" data-personal="pack-download"'+(canDownload?'':' disabled')+'>Download pack</button></div>'+(selection.total?summaryMarkup(selection):'')+'</header>'+
    '<div class="pp-support-dashboard">'+supportOverview(selection,false,props.month)+'</div>'+
    '<details class="pp-picker pp-choose" data-pr-detail="evidence"'+(props.evidenceOpen?' open':'')+'><summary id="pp-choose-title">Evidence included, '+selection.total+'</summary><div class="pp-filters"><label>Search<input type="search" data-personal="pack-search" value="'+escape(props.packQuery||'')+'" placeholder="Date, goal, risk or worker"></label>'+filter+period+'</div>'+
    '<div class="pp-bulk"><span>'+selectedCount+' of '+totalShown+' selected here</span><button type="button" class="button" data-personal="pack-select-shown"'+(totalShown>selectedCount?'':' disabled')+'>Select shown</button><button type="button" class="button" data-personal="pack-remove-shown"'+(selectedCount?'':' disabled')+'>Remove shown</button><button type="button" class="button" data-personal="pack-clear"'+(selection.total?'':' disabled')+'>Clear selection</button><button type="button" class="button" data-personal="pack-select-all">Include all evidence</button></div>'+
    '<p class="pp-hint">All available evidence is included initially. You can exclude individual records. Shift notes from other months are included as they become available.</p><div class="pp-picker-columns">'+(totalShown?group('My day notes',days,row=>candidate(row,props.selectedDates?.has(row.date)))+group('Saved goals and risks',records,row=>recordCandidate(row,props.selectedRecords?.has(row.id)))+group('Shift notes',shifts,row=>shiftCandidate(row,props.selectedShifts?.has(row.id))):'<p class="pp-empty">No matching records.</p>')+'</div><div class="pp-build"><button type="button" class="button" data-personal="report-generate">'+(selection.total?'Rebuild report from selection':'Build support report')+'</button></div></details>'+
    '<details class="pp-report-shell" data-pr-detail="report"'+(props.reportOpen?' open':'')+'><summary >Edit support requirements</summary>'+reportEditorHTML(selection,props.reportDraft,props.openPanels)+'</details>'+
    '<section class="pp-report-page" aria-labelledby="pp-preview-title"><h3 id="pp-preview-title" tabindex="-1">Support requirements</h3><div data-report-preview>'+reportPreviewHTML(selection,props.reportDraft)+'</div></section>'+
    '<details class="pp-preview" data-pr-detail="appendix"'+(props.appendixOpen?' open':'')+'><summary id="pp-evidence-title">Appendix. Selected source evidence</summary>'+(selection.total?renderSections(selection):'<p class="pp-empty">No source records selected.</p>')+'</details></section>';

}
export function downloadPersonalPack(props) {
  const selection=selectedEvidence(props);
  if(!selection.total&&!hasReportDraft(props.reportDraft))return false;
  const title='NDIS plan review';
  const html='<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>'+
    '*{box-sizing:border-box}body{max-width:54rem;margin:2rem auto;padding:0 clamp(1rem,4vw,3rem);font:1rem/1.5 system-ui,sans-serif;color:#263e47}h1,h2,h3,h4{color:#125d66;line-height:1.3;margin:.8rem 0 .35rem}p{margin:.2rem 0;white-space:pre-wrap;overflow-wrap:anywhere}.pp-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:.6rem;margin:1rem 0}.pp-summary div{border:1px solid #bdd0d4;padding:.7rem;border-radius:6px}.pp-summary strong,.pp-summary span{display:block}.pp-summary span{font-size:.85rem}.pp-evidence-section{margin-top:1.6rem}.pp-evidence-section>h2{border-bottom:2px solid #125d66;padding-bottom:.4rem}.pp-evidence{border-bottom:1px solid #d5e1e4;padding:.8rem 0}.pp-evidence header p,.pp-annotation,.pp-original,.pp-empty{color:#496270;font-size:.9rem}.pp-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr));gap:.7rem 1.3rem;margin:.8rem 0}.pp-fields dt{font-weight:650;color:#365a65}.pp-fields dd,blockquote{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}blockquote{border-left:3px solid #83a5b3;padding-left:.8rem}.pp-context{border-left:2px solid #bdd0d4;padding-left:.7rem;margin-top:.8rem}@media(max-width:520px){.pp-summary{grid-template-columns:repeat(2,1fr)}}@media print{body{max-width:none;margin:0;padding:0;font-size:11pt}.pp-evidence header,h2,h3,h4,dt{break-after:avoid}p,blockquote,dd{orphans:3;widows:3}@page{margin:17mm}}.pp-report-preview{margin:1.5rem 0}.pp-report-preview>h2{border-bottom:2px solid #125d66;padding-bottom:.4rem}.pp-report-goal{border-bottom:1px solid #d5e1e4;padding:.8rem 0}.pp-report-fields{display:grid;grid-template-columns:minmax(0,1fr);gap:.75rem 1.2rem}.pp-report-fields dt{font-weight:650;color:#365a65}.pp-report-fields dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.pp-report-missing,.pp-review-state{color:#496270;font-size:.9rem}.pp-report-links ul{padding-left:1.3rem;margin:.4rem 0}.pp-report-disclaimer{padding:.35rem 0;border-bottom:1px solid #b6c5ca}.pp-report-goal-head{border-bottom:1px solid #bdd0d4;padding-bottom:.55rem;margin-bottom:.7rem}.pp-report-kicker,.pp-report-source-count{font-size:.85rem;color:#496270}.pp-report-goal h3{font-size:1.15rem;line-height:1.4}.pp-report-field-block{padding:.35rem 0}.pp-report-fields dt{margin-bottom:.35rem}.pp-report-fields dd p{margin:.25rem 0 .4rem}.pp-report-examples{list-style:none;padding:0;margin:.35rem 0;display:grid;gap:.4rem}.pp-report-examples li{border-left:2px solid #83a5b3;padding:.2rem 0 .2rem .65rem}.pp-report-evidence-label{display:block;color:#496270;font-weight:600;font-size:.85rem}.pp-report-examples p{margin:.15rem 0 0}.pp-report-goal-head,.pp-report-evidence-label{break-after:avoid}.pp-appendix{margin-top:2rem;border-top:2px solid #125d66;padding-top:1rem}a{color:#125d66;text-decoration:underline}@media print{.pp-appendix{break-before:page}.pp-report-goal-head{break-after:avoid}}'+dashboardCSS+supportDashboardCSS+tabCSS+'</style></head><body><main><h1>'+title+'</h1><p>Support, goals, risks and source evidence.</p>'+(hasReportDraft(props.reportDraft)?'':'<p>'+escape(reportStatus(selection,props.reportDraft))+'</p>')+summaryMarkup(selection)+supportOverview(selection,true,props.month)+reportPreviewHTML(selection,props.reportDraft,true)+'<section class="pp-appendix"><h2>Appendix. Selected source evidence</h2>'+renderSections(selection,true)+'</section>'+'</main></body></html>';
  const href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),link=document.createElement('a');
  link.href=href;
  const range=!selection.dates.length?'draft':selection.dates[0]===selection.dates.at(-1)?selection.dates[0]:selection.dates[0]+'-to-'+selection.dates.at(-1);
  link.download='my-review-pack-'+range+'.html';
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
  return true;
}
