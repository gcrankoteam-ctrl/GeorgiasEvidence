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
  return '<section class="pp-support-panel"><h2>Support breakdown</h2><div class="pp-support-grid">'+groups.filter((g,i)=>i<4||g.tasks.size).map(g=>'<article class="pp-support-card"><h3>'+escape(g.label)+'</h3><div class="pp-support-card-total"><strong>'+g.dates.size+'</strong> <span>'+ (g.dates.size===1?'date':'dates')+' with support recorded</span></div><ul>'+[...g.tasks].sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0])).map(([task,dates])=>'<li><span>'+escape(task)+(printable?', ':'')+'</span><strong>'+dates.size+'</strong></li>').join('')+'</ul>'+(g.tasks.size?'<p class="pp-support-links">'+[...g.dates].sort().reverse().map(date=>anchor('source-day-'+date,dayLabel(date),printable)).join(', ')+'</p>':'<p class="pp-empty">No matching task recorded.</p>')+'</article>').join('')+'</div><p class="pp-funding-note">Counts use recorded tasks with support. A day can appear in several categories. Shift hours are not estimated by task.</p></section>';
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
  return supportAtAGlance(selection,printable)+view+supportBreakdown(selection,printable)+goalsAndRisks(selection,printable)+monthlySupport(selection);
}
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
  return '<section class="pp-pack" aria-labelledby="pp-title"><header class="pp-head"><h2 id="pp-title" tabindex="-1">Review pack</h2><div class="pp-head-actions"><button type="button" class="button primary" data-personal="pack-download"'+(canDownload&&!props.exporting?'':' disabled')+'>'+(props.exporting?'Preparing PDF':'Download combined PDF')+'</button></div><p class="pp-export-status" data-pack-export-status role="status"></p>'+(selection.total?summaryMarkup(selection):'')+'</header>'+
    '<div class="pp-support-dashboard">'+supportOverview(selection,false,props.month)+'</div>'+
    '<details class="pp-picker pp-choose" data-pr-detail="evidence"'+(props.evidenceOpen?' open':'')+'><summary id="pp-choose-title">Evidence included, '+selection.total+'</summary><div class="pp-filters"><label>Search<input type="search" data-personal="pack-search" value="'+escape(props.packQuery||'')+'" placeholder="Date, goal, risk or worker"></label>'+filter+period+'</div>'+
    '<div class="pp-bulk"><span>'+selectedCount+' of '+totalShown+' selected here</span><button type="button" class="button" data-personal="pack-select-shown"'+(totalShown>selectedCount?'':' disabled')+'>Select shown</button><button type="button" class="button" data-personal="pack-remove-shown"'+(selectedCount?'':' disabled')+'>Remove shown</button><button type="button" class="button" data-personal="pack-clear"'+(selection.total?'':' disabled')+'>Clear selection</button><button type="button" class="button" data-personal="pack-select-all">Include all evidence</button></div>'+
    '<p class="pp-hint">All available evidence is included initially. You can exclude individual records. Shift notes from other months are included as they become available.</p><div class="pp-picker-columns">'+(totalShown?group('My day notes',days,row=>candidate(row,props.selectedDates?.has(row.date)))+group('Saved goals and risks',records,row=>recordCandidate(row,props.selectedRecords?.has(row.id)))+group('Shift notes',shifts,row=>shiftCandidate(row,props.selectedShifts?.has(row.id))):'<p class="pp-empty">No matching records.</p>')+'</div><div class="pp-build"><button type="button" class="button" data-personal="report-generate">'+(selection.total?'Rebuild report from selection':'Build support report')+'</button></div></details>'+
    '<details class="pp-report-shell" data-pr-detail="report"'+(props.reportOpen?' open':'')+'><summary >Edit support requirements</summary>'+reportEditorHTML(selection,props.reportDraft,props.openPanels)+'</details>'+
    '<section class="pp-report-page" aria-labelledby="pp-preview-title"><h3 id="pp-preview-title" tabindex="-1">Support requirements</h3><div data-report-preview>'+reportPreviewHTML(selection,props.reportDraft)+'</div></section>'+
    '<details class="pp-preview" data-pr-detail="appendix"'+(props.appendixOpen?' open':'')+'><summary id="pp-evidence-title">Appendix. Selected source evidence</summary>'+(selection.total?renderSections(selection):'<p class="pp-empty">No source records selected.</p>')+'</details></section>';

}
// Review summary covers the entire included evidence range. The on-screen month
// is only a chart and tracker view, never an export boundary.
export function combinedReviewHTML(props,appendix={markup:'',identity:''}){
  const selection=selectedEvidence(props),{days,records,shifts}=selection;
  if(!selection.total&&!hasReportDraft(props.reportDraft))return '';
  const timed=rows=>rows.filter(hasDuration);
  const time=rows=>timed(rows).length?duration(timed(rows).reduce((sum,row)=>sum+row.minutes,0)):'Not recorded';
  const fullPeriod=fundingTable(['Evidence','Records','Recorded support time'],[
    ['My day notes',String(days.length),time(days)],
    ['Worker shift notes',String(shifts.length),time(shifts)],
    ['Saved goals and risks',String(records.length),'Not applicable']
  ]);
  const participant='<section class="review-source-appendix"><h2>Participant source evidence</h2>'+
    (days.length?'<section><h3>My day notes</h3>'+days.map(row=>goalEvidence(row,true)).join('')+'</section>':'')+
    (records.length?'<section><h3>Saved goals and risks</h3>'+records.map(row=>standaloneEvidence(row,true)).join('')+'</section>':'')+
    (!days.length&&!records.length?'<p>No participant notes included.</p>':'')+'</section>';
  return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><title>NDIS plan review and shift notes</title></head><body>'+
    '<header><h1>NDIS plan review and shift notes</h1>'+ (appendix.identity||'')+
    '<p>'+escape(dateRange(selection.dates)||'Draft')+'</p></header>'+
    '<section><h2>Recorded support</h2>'+fullPeriod+'<p>Daily and shift hours may overlap and are not added together. All included evidence is covered, irrespective of the month open in the app.</p></section>'+
    supportBreakdown(selection,true)+goalsAndRisks(selection,true)+reportPreviewHTML(selection,props.reportDraft,true)+participant+
    '<section class="review-shift-appendix"><h2>Support worker shift notes</h2><p>'+escape(dateRange(shifts.map(s=>s.date).sort())||'No shift notes included.')+'</p>'+(appendix.markup||'')+'</section></body></html>';
}
// Original metadata is carried from the saved shift note into the existing PDF
// renderer, not reconstructed from the summary or filtered by the displayed month.
export function combinedShiftRows(props){
  return selectedEvidence(props).shifts.map(s=>({...s.original,
    ...( /^\d+$/.test(s.id)?{row:Number(s.id)}:{}),
    dateKey:s.date,date:s.original?.date||s.date,worker:s.worker,text:s.text,
    hours:s.original?.hours??(hasDuration(s)?s.minutes/60:'')
  }));
}
export async function downloadPersonalPack(props,{isCurrent=()=>true,prepareAppendix=prepareCombinedShiftAppendix,buildPdf=async(html)=>{const {buildRecordPdf}=await import('../record-pdf.js');return buildRecordPdf(html,true,{reviewPack:true});}}={}){
  const selection=selectedEvidence(props);
  if(!selection.total&&!hasReportDraft(props.reportDraft))return false;
  const appendix=prepareAppendix(combinedShiftRows(props));
  if(!appendix||typeof appendix.markup!=='string')throw Error('The shift note export is unavailable. Refresh the app and try again.');
  const html=combinedReviewHTML(props,appendix);
  const blob=await buildPdf(html);
  if(!isCurrent())return false;
  if(!(blob instanceof Blob)||blob.type!=='application/pdf'||!blob.size)throw Error('The PDF could not be generated.');
  const link=document.createElement('a'),href=URL.createObjectURL(blob);
  const range=!selection.dates.length?'draft':selection.dates[0]===selection.dates.at(-1)?selection.dates[0]:selection.dates[0]+'-to-'+selection.dates.at(-1);
  link.href=href;link.download='NDIS-review-and-shift-notes-'+range+'.pdf';link.hidden=true;
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(href),60000);
  return true;
}

 // Render the same worker-note markup and current blank form as the existing
 // notes export. Only selected rows are passed in, and all form definitions
 // and worker evidence helpers are read from the already loaded app.
export function prepareCombinedShiftAppendix(records){
  const list=value=>Array.isArray(value)?value:[];
  const string=value=>value==null?'':typeof value==='object'?'':String(value);
  const html=value=>string(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const values=value=>Array.isArray(value)?value.map(item=>string(typeof item==='object'?item?.text||item?.label||item?.name:item)).filter(Boolean).join(', '):string(value);
  const safeColour=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#52737e';
  function uniqueRecords(records,key){
    const seen=new Set();
    return list(records).filter(record=>{
      if(!record||typeof record!=='object')return false;
      const id=key(record);
      if(!id)return true;
      if(seen.has(id))return false;
      seen.add(id);return true;
    });
  }
  function noteList(records){
    return uniqueRecords(records,n=>n.row!=null&&String(n.row).trim()?'row:'+n.row:JSON.stringify([n.dateKey||n.day||n.date,n.worker,n.hours,n.text||n.detail]));
  }
  // Use the same paragraph evidence detection, colour tints and split-colour
  // backgrounds as the note reader. Keep the original text and line breaks;
  // the PDF does not add category cards or repeat evidence labels.
  function highlightEvidenceText(value,reviewed=null,passages=[]){
    const text=string(value);let offset=0;
    return text.split(/((?:\r?\n)[ \t]*(?:\r?\n)(?:[ \t]*\r?\n)*)/).map(part=>{
      const start=offset;offset+=part.length;
      if(!part.trim())return '<span class="report-note-gap" aria-hidden="true">'+html(part)+'</span>';
      const matched=new Set(noteKeywordMatches(part).filter(([,label])=>reviewed===null||reviewed.includes(label)).map(([,label])=>label));
      passages.filter(p=>p.end>start&&p.start<offset&&(reviewed===null||reviewed.includes(p.label))).forEach(p=>matched.add(p.label));
      const matches=noteKeywordCategories.filter(([,label])=>matched.has(label));
      const paragraphText=window.supportWorkerEvidenceMarkedText(part,passages,html,start,false);
      if(!matches.length)return '<span class="report-note-paragraph">'+paragraphText+'</span>';
      const colours=matches.map(([key])=>safeColour(noteKeywordColours[key]));
      const dots=colours.map(colour=>'<span class="report-evidence-dot" style="--dot-colour:'+html(colour)+'"></span>').join('');
      return '<span class="report-note-paragraph report-evidence-paragraph" title="'+html(matches.map(([,label])=>label).join(', '))+'">'+paragraphText+'<span class="report-evidence-dots" aria-hidden="true">'+dots+'</span></span>';
    }).join('');
  }
  function reportSubmissionTimestamp(note){
    const value=String(note.submittedAt||'').trim();
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return 'Submission timestamp not available';
    const date=new Date(value);
    if(!Number.isFinite(date.getTime()))return 'Submission timestamp not available';
    const day=date.toLocaleDateString('en-AU',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Australia/Melbourne'});
    const time=date.toLocaleTimeString('en-AU',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Australia/Melbourne'});
    return 'Submitted: '+day+' '+time;
  }
  function reportReviewedEvidence(note){
    const reviewed=window.supportWorkerReviewedEvidence(note);
    if(reviewed===null)return '';
    const labels=noteKeywordCategories.filter(([,label])=>reviewed.includes(label)).map(([key,label])=>'<span class="report-reviewed-label" style="--key-colour:'+safeColour(noteKeywordColours[key])+'">'+html(label)+'</span>').join(', ');
    return '<p class="meta report-reviewed-evidence">Worker highlighted: '+(labels||'None selected')+'</p>';
  }
  function noteReport(records){
    const notes=noteList(records);
    const rows=notes.length?notes.map(note=>{
      const text=string(note.text||note.detail),dayLabels=values(note.dayLabels);
      return '<tr><td><article class="note"><h3>'+html(note.worker||'Support note')+'</h3><p class="meta">'+html([note.date||note.day||note.dateKey,note.hours!=null&&note.hours!==''?note.hours+' hours':''].filter(Boolean).join(' · '))+'</p>'+
        '<p class="meta report-submission">'+html(reportSubmissionTimestamp(note))+'</p>'+(dayLabels?'<p class="meta">'+html(dayLabels)+'</p>':'')+reportReviewedEvidence(note)+'<div class="note-text">'+highlightEvidenceText(text,window.supportWorkerReviewedEvidence(note),window.supportWorkerReviewedPassages(note,text))+'</div></article></td></tr>';
    }).join(''):'<tr><td><p class="muted">No matching shift notes.</p></td></tr>';
    return '<section><table class="report-notes-table" role="presentation"><tbody>'+rows+'</tbody></table></section>'+reportBlankShiftNoteForm();
  }
  // Printable blank counterpart of the current shift note wizard. Only question
  // definitions are read; no draft, worker list, or current shift data is accessed.
  function reportBlankShiftNoteForm(){
    const fields=Object.fromEntries(noteFields.map(([key,label])=>[key,label]));
    const field=(label,large=false)=>'<div class="report-form-field"><h4>'+html(label)+'</h4><div class="report-form-blank'+(large?' report-form-blank-large':'')+'"></div></div>';
    const choices=(items,single=false)=>'<div class="report-form-choices">'+items.map(item=>{
      const pair=Array.isArray(item)?item:[item];
      return '<div class="report-form-choice"><span class="report-form-mark'+(single?' report-form-radio':'')+'" aria-hidden="true"></span><div>'+html(pair[0])+(pair[1]&&pair[1]!==pair[0]?'<small>'+html(pair[1])+'</small>':'')+'</div></div>';
    }).join('')+'</div>';
    const question=(label,body)=>'<div class="report-form-field"><h4>'+html(label)+'</h4>'+body+'</div>';
    const editLine='<p class="report-form-edit">Add detail or edit wording</p><div class="report-form-blank"></div>';
    const context=key=>{
      const group=contextChoices[key];
      return question(group.title,choices(group.choices,!!group.single)+editLine);
    };
    const step=(num,title,body)=>'<section class="report-form-step"><h3>'+num+'. '+html(title)+'</h3>'+body+'</section>';
    const tasks=taskChoices.map(t=>({'Dog walking':'Myra Care','Social activity':'Socialising','Changed sheets':'Sheet change'}[t]||t));
    const wellbeing=['mood','anxiety','cognition','energy','swallowing','pain'];
    const wellbeingTable='<table class="report-form-wellbeing"><thead><tr><th>Compared with usual</th><th>Better</th><th>Usual</th><th>Worse</th></tr></thead><tbody>'+
      wellbeing.map(key=>'<tr><td>'+html(fields[key])+'</td>'+['Better','Usual','Worse'].map(()=>'<td><span class="report-form-mark report-form-radio" aria-hidden="true"></span></td>').join('')+'</tr>').join('')+'</tbody></table>';
    return '<style>.report-form-appendix{break-before:page;page-break-before:always}.report-form-appendix .report-form-step{margin:15px 0}.report-form-appendix h3{background:#e6f1f3;padding:6px 8px;break-after:avoid}.report-form-appendix .report-form-field{break-inside:avoid;margin:8px 0 12px}.report-form-appendix h4{font-size:12px;margin:0 0 4px}.report-form-appendix .report-form-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px}.report-form-appendix .report-form-choice{display:flex;align-items:flex-start;gap:6px;font-size:11px}.report-form-appendix .report-form-choice small{display:block;font-size:10px;color:#526d78}.report-form-appendix .report-form-mark{flex:0 0 11px;display:inline-block;width:11px;height:11px;border:1px solid #526d78;vertical-align:middle;margin-top:2px}.report-form-appendix .report-form-radio{border-radius:50%}.report-form-appendix .report-form-edit{font-size:10px;margin:5px 0 2px;color:#526d78}.report-form-appendix .report-form-blank{min-height:20px;border-bottom:1px solid #a7bac2}.report-form-appendix .report-form-blank-large{min-height:48px;border:1px solid #a7bac2}.report-form-appendix .report-form-wellbeing th:not(:first-child),.report-form-appendix .report-form-wellbeing td:not(:first-child){text-align:center}.report-form-appendix .report-form-submit{display:inline-block;border:1px solid #174e5b;padding:4px 12px}</style><section class="report-form-appendix"><h2>Appendix. Current support worker shift note form</h2><p class="meta">Blank printable version of the current online form. No answers have been selected. The form has evolved over time.</p>'+
      step(1,'Shift and support','<p>Who was here, when, and for how long?</p>'+field(fields.worker)+field(fields.date)+field('Support hours')+question('What did you help with?',choices(tasks)+editLine)+context('assistance'))+
      step(2,'Out and about','<p>Any outings or appointments? Leave these blank if they were not part of the shift.</p>'+question('Outings during the shift',choices(outingOptions.map(option=>option[0])))+question('Which appointment? (if applicable)','<p class="meta">Choose or type an appointment. Options include Occupational therapy, Physiotherapy, Speech pathology, Psychology, Psychiatry, GP, Specialist and Dentist.</p><div class="report-form-blank"></div>')+field('Additional outing or appointment details',true))+
      step(3,'Goals and context',['goals','difficulties','enabled','risk','later'].map(context).join(''))+
      step(4,'Wellbeing','<p>How was it compared with usual? Choose only what you can report. Unselected answers stay unrecorded.</p>'+wellbeingTable+field(fields.painLocation+' (if pain was worse)')+field(fields.moodReason+' (if mood was worse)')+question('How do you know?',choices(evidenceOptions.map((option,index)=>[['I observed it','Georgia told me','Both'][index],option]),true))+field('Another source or more detail'))+
      step(5,'Finish',field(fields.notes,true)+field('Review / edit your shift note',true)+question('Review evidence labels','<p class="meta">Labels are suggested from the note text. Choose Edit note to edit the wording or select a passage, choose a support label and optionally explain how it relates. All labels can be left unselected.</p>'+choices(noteKeywordCategories.map(([,label])=>label)))+choices(['Send a copy of this shift note to me'])+field(fields.email)+field('Write a little message or heads up for the next person',true)+'<p class="report-form-submit">Submit shift note</p>')+'</section>';
  }
  function reportEvidenceLegend(){
    return '<aside class="report-evidence-key" aria-label="Evidence colour key"><span class="report-key-title">Supports evidenced</span><div class="report-key-items">'+noteKeywordCategories.map(([key,label])=>'<span class="report-key-label" style="--key-colour:'+safeColour(noteKeywordColours[key])+'">'+html(label)+'</span>').join('')+'</div></aside>';
  }
    const sorted=noteList(records).sort((a,b)=>String(a.dateKey||'').localeCompare(String(b.dateKey||''))||Number(a.row||0)-Number(b.row||0));
    let identity='';
    try{const number=sessionStorage.getItem('support-pdf-ndis-number')||'';if(/^\d{9}$/.test(number))identity='<p class="report-ndis">NDIS Number '+html(number)+'</p>';}catch(_){}
    return {identity,markup:reportEvidenceLegend()+noteReport(sorted)};
 }

