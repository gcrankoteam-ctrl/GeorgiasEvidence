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
// Annual NDIS review periods begin on 12 August. The next 12 August
// belongs to the next review, so evidence cannot be counted twice.
export function reviewPlanYear(date){
  const year=Number(date.slice(0,4));
  return String(year-(date.slice(5,10)<'08-12'?1:0));
}
export function reviewPlanRange(year,today=null){const start=year+'-08-12',fullEnd=String(Number(year)+1)+'-08-11';return {start,end:today&&today>=start&&today<fullEnd?today:fullEnd};}
export function reviewPlanLabel(year,today=null){const {start,end}=reviewPlanRange(year,today);return dayLabel(start)+' to '+dayLabel(end);}
const inReviewYear=(row,props)=>props.workerOnly?reviewPlanYear(row.date)===(props.packYear||reviewPlanYear(props.today)):!props.packYear||row.date.startsWith(props.packYear+'-');
const selectedRows=props=>props.workerOnly?[]:validRows(props.allRows,props.today).filter(row=>inReviewYear(row,props)&&props.selectedDates?.has(row.date));
const selectedRecords=props=>props.workerOnly?[]:validRecords(props.goalRiskRecords,props.today).filter(record=>inReviewYear(record,props)&&props.selectedRecords?.has(record.id));
const selectedWorkers=props=>validShifts([...(props.selectedShifts||new Map()).values()],props.today).filter(row=>inReviewYear(row,props));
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
  const query=String(props.packQuery||'').trim().toLowerCase(),filter=props.packFilter||'all',inMonth=item=>props.packYear||props.workerOnly?inReviewYear(item,props):props.packAllMonths===true||item.date.startsWith(props.month+'-');
  const match=text=>!query||text.includes(query);
  const days=props.workerOnly||filter==='shifts'?[]:validRows(props.packYear||props.packAllMonths?props.allRows:props.rows,props.today).filter(row=>inMonth(row)&&
    (filter!=='goals'||noteEntries(row).some(hasGoal))&&(filter!=='risks'||noteEntries(row).some(hasRisk))&&
    (filter!=='selected'||props.selectedDates?.has(row.date))&&match(daySearch(row))).reverse();
  const records=props.workerOnly||['days','shifts'].includes(filter)?[]:validRecords(props.goalRiskRecords,props.today).filter(row=>inMonth(row)&&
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
  return {days,records,shifts,dates,total:days.length+records.length+shifts.length,workerOnly:!!props.workerOnly};
}
function dateRange(dates){return dates.length?(dates[0]===dates.at(-1)?dayLabel(dates[0]):dayLabel(dates[0])+' to '+dayLabel(dates.at(-1))):'';}
// Date labels describe the actual selected notes in each comparison group.
// Compact the same month or year without hiding a change of year.
function comparisonDateRange(notes){
  const dates=notes.map(n=>n.date).sort(),start=dates[0],end=dates.at(-1);
  if(!start)return '';
  if(start===end)return dayLabel(start);
  if(start.slice(0,7)===end.slice(0,7))return Number(start.slice(8))+' to '+dayLabel(end);
  if(start.slice(0,4)===end.slice(0,4))return dayLabel(start).replace(/ \d{4}$/,'')+' to '+dayLabel(end);
  return dayLabel(start)+' to '+dayLabel(end);
}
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
function yearMonths(selection,year){
  return Array.from({length:12},(_,i)=>{
    const month=year+'-'+String(i+1).padStart(2,'0'),rows=selection.days.filter(r=>r.date.startsWith(month));
    const values=chartFields.map(([key])=>{
      const known=rows.filter(r=>typeof r[key]==='boolean'||hasText(r[key]));
      return known.length?known.filter(r=>r[key]===true||hasText(r[key])).length:null;
    });
    const timed=rows.filter(hasDuration);
    return {month,label:new Intl.DateTimeFormat('en-AU',{month:'short',timeZone:'UTC'}).format(new Date(month+'-01T12:00Z')),values,minutes:timed.length?timed.reduce((sum,r)=>sum+r.minutes,0):null,rows};
  });
}
function functionalityChart(selection,year,printable){
  const months=yearMonths(selection,year),left=48,right=845,top=25,bottom=235;
  const maxDays=Math.max(5,Math.ceil(Math.max(0,...months.flatMap(m=>m.values.map(v=>v||0)))/5)*5),maxHours=Math.max(10,Math.ceil(Math.max(0,...months.map(w=>(w.minutes||0)/60))/10)*10);
  const groupWidth=(right-left)/12,barWidth=Math.min(10,groupWidth/7),x=i=>left+(i+.5)*groupWidth;
  const y=value=>bottom-value/maxDays*(bottom-top),hy=minutes=>bottom-minutes/60/maxHours*(bottom-top);
  const hasValues=months.some(w=>w.minutes!==null||w.values.some(v=>v!==null));let svg='';
  for(let i=0;i<=5;i++){const yy=bottom-i/5*(bottom-top);svg+='<line x1="'+left+'" x2="'+right+'" y1="'+yy+'" y2="'+yy+'" stroke="#cbd4e1"/><text x="'+(left-8)+'" y="'+(yy+4)+'" text-anchor="end">'+Number((maxDays*i/5).toFixed(1))+'</text><text x="'+(right+8)+'" y="'+(yy+4)+'">'+Number((maxHours*i/5).toFixed(1))+'</text>';}
  svg+='<text x="'+left+'" y="14">Days</text><text x="'+right+'" y="14" text-anchor="end">Hours</text>';
  months.forEach((m,i)=>{
    m.values.forEach((v,j)=>{if(v===null)return;const bx=x(i)+(j-2.5)*(barWidth+2),yy=y(v);svg+='<rect x="'+bx+'" y="'+(v===0?bottom-2:yy)+'" width="'+barWidth+'" height="'+(v===0?2:bottom-yy)+'" rx="1.5" fill="'+chartFields[j][2]+'"><title>'+escape(m.label+', '+chartFields[j][1]+': '+v+' days')+'</title></rect>';});
    svg+='<text x="'+x(i)+'" y="258" text-anchor="middle">'+escape(m.label)+'</text>';
  });
  let path='',pen=false;months.forEach((m,i)=>{if(m.minutes===null){pen=false;return;}path+=(pen?' L':' M')+x(i)+' '+hy(m.minutes);pen=true;});
  if(path)svg+='<path d="'+path+'" fill="none" stroke="#4778aa" stroke-width="3"/>';
  months.forEach((m,i)=>{if(m.minutes!==null)svg+='<circle cx="'+x(i)+'" cy="'+hy(m.minutes)+'" r="4" fill="#4778aa"><title>'+escape(m.label+', '+duration(m.minutes))+'</title></circle>';});
  const legend='<div class="pp-chart-legend">'+chartFields.map(([,label,colour])=>'<span><i style="background:'+colour+'"></i>'+label+'</span>').join('')+'<span><i class="pp-line-key"></i>Daily support hours</span></div>';
  const table=fundingTable(['Month',...chartFields.map(([,label])=>label),'Hours'],months.map(m=>[m.label,...m.values.map(v=>v===null?'Not recorded':String(v)),m.minutes===null?'Not recorded':duration(m.minutes)]));
  return '<section class="pp-support-panel pp-functionality"><h2>Support Hours and Functionality</h2><p class="pp-period-label">'+year+' year view</p>'+(hasValues?legend+'<svg class="pp-functionality-chart" viewBox="0 0 900 272" role="img" aria-label="Yearly recorded activity days and daily support hours by month">'+svg+'</svg>':'<p class="pp-empty">No chart data recorded for this year.</p>')+(printable?table:'<details class="pp-week-summary"><summary>Month summaries</summary>'+table+'</details>')+'</section>';
}
const trackerFields=[
 ['E','Easier day','#5b8e83',r=>r.rating==='easier'],['H','Harder day','#8a889b',r=>r.rating==='harder'],['U','Usual day','#adc3cb',r=>r.rating==='usual'],
 ['O','Outing','#487d90',r=>r.outing===true],['A','Appointment','#668aa4',r=>r.appointment===true],['S','Social','#7a9d94',r=>r.social===true],
 ['P','Pain','#556d86',r=>r.pain===true],['M','Mood noted','#777e9b',r=>hasText(r.mood)],['F','Fatigue','#a5b8c7',r=>r.fatigue===true],
 ['SW','Swallowing','#678f9a',r=>r.swallow===true],['SC','Sheet change','#97b2b6',r=>r.sheet===true],['AS','Assistance','#817198',r=>hasText(r.assistance)]
];
function yearlyTracker(selection,year){
  const months=yearMonths(selection,year);
  const legend='<div class="pp-tracker-legend">'+trackerFields.map(([,label,colour])=>'<span><i style="background:'+colour+'"></i>'+label+'</span>').join('')+'</div>';
  const rows=months.map(m=>'<tr><th scope="row">'+escape(m.label)+'</th>'+trackerFields.map(([,label,colour,read])=>{
    const count=m.rows.length?m.rows.filter(read).length:null;
    return '<td class="'+(count>0?'pp-year-marked':count===0?'pp-year-zero':'pp-year-unavailable')+'"'+(count>0?' style="--tracker-colour:'+colour+'"':'')+' title="'+escape(label+', '+m.label+': '+(count===null?'No notes':count+' recorded days'))+'">'+(count===null?'·':count)+'</td>';
  }).join('')+'</tr>').join('');
  return '<section class="pp-support-panel pp-month-tracker"><h2>Yearly tracker</h2>'+legend+'<div class="pp-tracker-scroll"><table class="pp-tracker-table pp-year-tracker"><thead><tr><th scope="col">Month</th>'+trackerFields.map(([code,label])=>'<th scope="col" title="'+label+'">'+code+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div><p class="pp-funding-note">Number of days marked in each month. Zero means no mark was recorded. A dot means no day notes were included.</p></section>';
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
function supportOverview(selection,year){
  const chosen=/^\d{4}$/.test(year||'')?year:(selection.dates.at(-1)||'2026').slice(0,4);
  return supportAtAGlance(selection,false)+'<div class="pp-at-a-glance"><div class="pp-chart-column">'+functionalityChart(selection,chosen,false)+notableNotes(selection,false)+goalsAndRisks(selection,false)+'</div><div class="pp-chart-column">'+yearlyTracker(selection,chosen)+supportBreakdown(selection,false)+'</div></div>'+monthlySupport(selection);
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
// Use the live shift-note form choices when available. The fallback is the current form schema.
const workerFormFallback={"goals":[["Daily activities","Complete daily activities safely and consistently"],["Home","Maintain a safe, stable and suitable home"],["Physical health","Maintain physical function and health"],["Communication","Communicate and be understood in daily life"],["Emotional wellbeing","To improve psychosocial wellbeing and work on effective communication strategies"],["Relationships and community","Maintain relationships and community connection"],["Professional and creative pursuits","Build economic, skill development or creative participation"]],"enabled":[["Communicating","Communicate clearly and be understood without using excessive energy"],["Safety and self care","Maintain physical safety and self care, reducing injury risk and functional deterioration"],["Domestic tasks and meals","Manage domestic tasks, eating and drinking with less physical strain and greater safety"],["Professional and creative pursuits","Preserve energy for work, creative projects and cultural participation, supporting ongoing contribution"],["Connection","Maintain relationships, social connection and community participation, reducing isolation and the need for more intensive support"],["Appointments","Attend appointments and access professional and social life more equally, with support to communicate and participate fully"],["Autonomy","Maintain autonomy and have Georgia’s communication, choices and boundaries respected without other people taking over"]]};
function workerFormChoices(key){
  const live=typeof contextChoices!=='undefined'?contextChoices?.[key]?.choices:null;
  const choices=Array.isArray(live)?live:workerFormFallback[key];
  return choices.filter(c=>Array.isArray(c)&&hasText(c[0])&&hasText(c[1]));
}
const formNormal=value=>String(value??'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'');
function formChoiceMatch(value,[label,answer]){
  const text=formNormal(value),name=formNormal(label),full=formNormal(answer);
  return text===name||text.includes(full)||text.split(/\s*[,;|\n]\s*/).some(v=>v===name);
}
const workerGoals=[
 ['Daily activities',/\bdaily activities\b|\bsafe daily routines\b/i],
 ['Home',/\bsafe,?\s+stable(?:\s+and suitable)?\s+home\b|\bsafe and suitable home\b|\bmaintain(?:ing)?.*?\bhome\b|(?:^|[,;|]\s*)home(?:$|[,;|])/i],
 ['Physical health',/\bphysical (?:function|health)\b/i],
 ['Communication',/\beveryday communication\b|\bcommunicat(?:e|ing) and (?:be|being) understood\b|\bbeing understood in daily life\b|(?:^|[,;|]\s*)communication(?:$|[,;|])|\bgoals? for communication[.!]?$/i],
 ['Emotional wellbeing',/\bemotional (?:regulation|wellbeing)\b|\bpsychosocial wellbeing\b|\bmental health\b/i],
 ['Relationships and community',/\brelationship(?:s)?\b|\bcommunity connection\b/i],
 ['Professional and creative pursuits',/\bwork skills\b|\bwork,?\s+skills and creative pursuits\b|\bcreative (?:pursuits|participation)\b|\beconomic\b|\bprofessional\b/i],
 ['Independent living',/\bliv(?:e|ing) independently\b|\bindependent living\b/i]
];
// Exact full goal wording from the original form and the current note generator.
// These are only a fallback for edited notes without a goal heading or sentence.
const fullWorkerGoalWording=[
 'complete daily activities safely and consistently','completing daily activities safely and consistently',
 'maintain a safe, stable and suitable home','maintaining a safe and suitable home',
 'maintain physical function and health','maintaining physical function and health',
 'communicate and be understood in daily life','communicating and being understood in daily life',
 'to improve psychosocial wellbeing and work on effective communication strategies',
 'improving psychosocial wellbeing and working on effective communication strategies',
 'maintain relationships and community connection','maintaining relationships and community connection',
 'build economic, skill development or creative participation','building work skills and creative participation',
 'to continue living independently','continuing to live independently'
];
const workerFactors=[['mood','Mood'],['anxiety','Anxiety'],['energy','Energy'],['cognition','Cognition'],['swallowing','Swallowing'],['pain','Pain']];
const workerCategories=['Daily support','Community access','Appointment support','Emotional and social connection'];
function workerValues(value){
  if(Array.isArray(value))return value.flatMap(workerValues);
  if(value&&typeof value==='object')return workerValues(value.text||value.label||value.name||value.value);
  return hasText(value)?[value.trim()]:[];
}
function workerPassages(note,kind){
  const raw=note.original||{};
  if(kind==='goal'){
    const fields=[note.goals,note.goal,raw.goals,raw.goal,raw.goalCategories,raw.goalCategory,raw.goal_choices,raw.goalChoices,raw.answers?.goals,raw.choices?.goals,raw.fields?.goals,raw['Goal'],raw['Main goal'],raw['Goal category'],raw['Goal categories'],raw['Which NDIS goals did this support work towards?'],raw['Which silly NDIS goals could this support be seen as directly aiding and abetting?']];
    const meaningful=v=>!/^(?:no(?:ne| goals?)?|not (?:recorded|applicable)|n\/?a|unknown|other)[.!]?$/i.test(v.trim());
    const explicit=fields.flatMap(workerValues).filter(meaningful);
    const segments=note.text.split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim()).filter(Boolean);
    const stated=segments.filter(v=>/\bgoals?\b/i.test(v)&&!/(?:\bno (?:NDIS )?goals?\b|\bgoals? (?:was|were|is|are) not (?:recorded|identified|stated)|\bgoals?\s*:\s*(?:none|not recorded|n\/?a))/i.test(v)&&(/\bgoals?\s*(?:[:]|for\b|of\b|include[ds]?\b|to\b)/i.test(v)||/(?:support|relat|contribut|work|towards?|aid|help|relevant|link|focus|progress|achiev|maintain).*\bgoals?\b/i.test(v)));
    const exact=segments.flatMap(v=>fullWorkerGoalWording.filter(phrase=>v.toLowerCase().includes(phrase)));
    return [...new Set([...explicit,...stated,...exact])];
  }
  return workerRiskPassages(note)[kind]||[];
}
// Keep anticipated risks separate from concerns at the end of a shift.
// The current generator also writes additional risk sentences without repeating
// the opening "Without help" phrase, so recover the known continuation wording.
function workerRiskPassages(note){
  const raw=note.original||{};
  const meaningful=v=>!/^(?:no(?:ne| concerns?| risks?)?|not (?:recorded|applicable)|n\/?a|unknown|other)[.!]?$/i.test(v.trim());
  const risk=[raw.risk,raw.risks,raw.answers?.risk,raw.choices?.risk,raw.fields?.risk].flatMap(workerValues).filter(meaningful);
  const later=[raw.later,raw.laterConcerns,raw.answers?.later,raw.choices?.later,raw.fields?.later].flatMap(workerValues).filter(meaningful);
  const firstRisk=/^(?:Without (?:this (?:help|support)|help|assistance|support)|If support had not been available|Going without support carried a risk|The risks of not having assistance|Other risks included|There was also a risk|Risks?\s*:)/i;
  const firstLater=/^(?:When I left,? I (?:was worried|was concerned|thought)|My concern after the shift|I remained concerned|I was also concerned|At the end of the shift,? I remained concerned|Concerns after the shift|I left with concerns|After the support period,? my concerns|There were also concerns|Later concerns?\s*:)/i;
  const riskContinuation=/^(?:Getting enough to eat and drink and managing personal care safely could have been exhausting|Personal care and getting enough to eat and drink could have been exhausting and less safe|Essential jobs at home might have gone undone|Georgia[’']s health and safety could have suffered|Difficulty communicating could have left Georgia with less say in decisions|Georgia could have become more isolated from their community|Severe fatigue, low motivation and low mood could have increased the risk of isolation and a mental health crisis|Georgia might have missed their appointment)[.!]?$/i;
  let section='';
  for(const sentence of String(note.text||'').split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim()).filter(Boolean)){
    if(firstRisk.test(sentence)||(section==='risk'&&riskContinuation.test(sentence))){risk.push(sentence);section='risk';}
    else if(firstLater.test(sentence)||(section==='later'&&/^I thought Georgia might need more help the next day[.!]?$/i.test(sentence))){later.push(sentence);section='later';}
    else section='';
  }
  return {risk:[...new Set(risk)],later:[...new Set(later)]};
}
const riskThemes=[
  ['Physical health, movement and safety',/\b(?:physical (?:health|safety|wellbeing|function|strain|decline)|health and safety|injur(?:y|ies)|falls?|movement|mobility|pain|balance)\b/i],
  ['Personal care, eating and drinking',/\b(?:self[- ]care|personal care|nutrition|hydration|food and fluids|eat(?:ing)? and drink(?:ing)?|choking|swallowing|preparing meals|food preparation)\b/i],
  ['Fatigue and mental health',/\b(?:fatigue|exhaust(?:ion|ing|ed)|energy|mood|motivation|mental health|anxiety|overload|emotional distress|withdrawal|crisis)\b/i],
  ['Household and daily tasks',/\b(?:household|chores|essential jobs at home|daily tasks|admin(?:istrative)? tasks|routine not completed)\b/i],
  ['Communication, choice and control',/\b(?:communicat\w*|misunderstand\w*|being understood|less say|control|autonomy)\b/i],
  ['Relationships and community',/\b(?:relationships?|isolat\w*|community|social connection|social participation)\b/i],
  ['Appointments and participation',/\b(?:appointments?|work|productivity|creative|professional participation)\b/i],
  ['More support needed',/\b(?:more (?:help|support)|support (?:required|needed) later|additional support)\b/i]
];
const laterThemes=[
  ['Pain and injury risk',/\b(?:pain|injur(?:y|ies)|physical safety)\b/i],
  ['Fatigue and sleep',/\b(?:fatigue|exhaust\w*|sleep|energy)\b/i],
  ['Anxiety and mood',/\b(?:anxiety|mood|mental health|distress)\b/i],
  ['Communication and thinking',/\b(?:communicat\w*|thinking|cognition)\b/i],
  ['Support needed the next day',/\b(?:more (?:help|support)|next day|additional support)\b/i]
];
const physicalThemes=[
  ['Physiotherapy and neurophysio references',/\b(?:neuro[ -]?physio(?:therapy)?|physio(?:therapy)?|physiotherapist)\b/i],
  ['Movement, balance and physical function',/\b(?:movement|mobility|balance|walking|physical function|physical deterioration|reduced physical capacity|physical decline|moving hard|reduced capacity for movement)\b/i],
  ['Pain and physical strain',/\b(?:pain|physical strain|strain on (?:their|Georgia.s) body|physically demanding)\b/i],
  ['Fatigue and endurance',/\b(?:fatigue|physical exhaustion|low(?:er)? energy|energy rating: worse|stamina|physically exhausted|exhaustion|conserve energy|save energy)\b/i],
  ['Physical safety and injury prevention',/\b(?:injur(?:y|ies)|falls?|physical safety|personal care (?:kept|lowered)|self care more safely|staying safe|staying safe more difficult)\b/i]
];
function observedPhysicalPassages(note){
  const raw=note.original||{};
  const hypothetical=/\b(?:without (?:this |the |any )?(?:help|support|assistance)|could have|would have|might have|could increase|could worsen|might need|was worried|was concerned|concerns? (?:after|about)|goals? (?:of|for|to)|supported Georgia.s goals?)\b/i;
  const anticipated=new Set([...workerRiskPassages(note).risk,...workerRiskPassages(note).later]);
  const wording=[...String(note.text||'').split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim()),...([raw.activities,raw.tasks].flatMap(workerValues))].filter(v=>v&&!hypothetical.test(v)&&!anticipated.has(v));
  for(const [key,label] of [['pain','Pain'],['energy','Energy']])if(workerRating(note,key)==='Worse or a challenge'&&!wording.some(v=>new RegExp('\\b'+key+'\\b','i').test(v)))wording.push('Recorded '+label.toLowerCase()+' rating: worse or a challenge.');
  return [...new Set(wording)];
}
function goalCategoriesForWorker(note){
  const passages=workerPassages(note,'goal');
  return {passages,categories:[...new Set([...workerGoals.filter(([,pattern])=>passages.some(v=>pattern.test(v))).map(([label])=>label),...workerFormChoices('goals').filter(choice=>passages.some(v=>formChoiceMatch(v,choice))).map(([label])=>label)])]};
}
// The worker form asks what support enabled, independently of the selected goal.
// Match the original answer labels and the actual prose used by both note
// generators. Goal mentions, tasks alone, and hypothetical risks are not outcomes.
const workerOutcomeRules=[
 {label:'Safety and self care',goals:['Daily activities','Physical health','Independent living'],direct:/^(?:Safety and self care|Maintain physical safety)/i,
  wording:/\b(?:help with personal care (?:kept Georgia safer|lowered the risk)|my help reduced the risk of injury and physical decline|manage self care more safely|attend to self care with greater safety|carry out self care more safely)\b/i},
 {label:'Domestic tasks and meals',goals:['Daily activities','Home','Physical health','Independent living'],direct:/^(?:Domestic tasks and meals|Manage domestic tasks)/i,
  wording:/\b(?:chores and meals (?:took less effort|took less out of Georgia)|having help with meals and chores also eased the physical strain|manage domestic tasks and mealtimes with less physical strain|reduce the physical strain of household tasks and mealtimes|get through domestic tasks and mealtimes with less strain)\b/i},
 {label:'Communicating',goals:['Communication','Emotional wellbeing'],direct:/^(?:Communicating|Communicate clearly)/i,
  wording:/\b(?:get their (?:meaning|point) across with less effort|helped Georgia get their meaning across|communicate and be understood with less effort|express themselves and be understood without as much effort|use less effort to communicate and get their meaning across)\b/i},
 {label:'Autonomy',goals:['Communication','Independent living'],direct:/^(?:Autonomy|Maintain autonomy)/i,
  wording:/\b(?:Georgia made their own decisions|Georgia kept the final say|they made the decisions,? and I respected their boundaries|retain control over decisions and have their choices and boundaries respected|make their own decisions while having their choices and boundaries respected)\b/i},
 {label:'Professional and creative pursuits',goals:['Professional and creative pursuits'],direct:/^(?:Professional and creative pursuits|Preserve energy)/i,
  wording:/\b(?:(?:save|conserve) energy for work and creative activities|save energy for work, creative projects and cultural activities|keep more energy available for work and creative activities)\b/i},
 {label:'Connection',goals:['Relationships and community'],direct:/^(?:Connection|Maintain relationships)/i,
  wording:/\b(?:stay connected and take part in community life|maintain relationships and social connection|stay connected with others and maintain relationships|keep up relationships and social connections)\b/i},
 {label:'Appointments',goals:['Communication','Relationships and community','Professional and creative pursuits'],direct:/^(?:Appointments|Attend appointments)/i,
  wording:/\b(?:helped Georgia communicate at appointments and take part in work and social life|access appointments and participate in professional and social activities|take part in appointments and professional and social activities)\b/i}
];
// Recover the selected Enabled answers directly when present, otherwise
// recover equivalent wording from the final approved note. Each choice counts
// once per shift, even if its wording appears more than once.
function enabledAnswersForWorker(note){
  const raw=note.original||{};
  const fields=[note.enabled,raw.enabled,raw.enabledChoices,raw.answers?.enabled,raw.choices?.enabled,raw.fields?.enabled,raw['Enabled'],raw['What did this support enable?'],raw['What did the support enable Georgia to do that would otherwise not have happened?'],raw['What was Georgia able to do because of this support?'],raw.outcome,raw.outcomes];
  const direct=fields.flatMap(workerValues);
  const sentences=note.text.split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim()).filter(Boolean);
  const negative=/\b(?:without (?:this |the |any )?(?:help|support|assistance)|could have|would have|might have|unable to|not able to|did not|didn['’]t|could not|couldn['’]t|not achieved|no outcome)\b/i;
  const result=new Map();
  for(const choice of workerFormChoices('enabled')){
    const [label]=choice,rule=workerOutcomeRules.find(r=>r.label===label);
    const explicit=direct.filter(v=>!negative.test(v)&&(formChoiceMatch(v,choice)||rule?.wording.test(v)||v.split(/\s*[,;|\n]\s*/).some(part=>rule?.direct.test(part))));
    const written=sentences.filter(v=>!negative.test(v)&&(rule?.wording.test(v)||formNormal(v)===formNormal(choice[1])));
    const passages=[...new Set([...written,...explicit])];
    if(passages.length)result.set(label,passages);
  }
  return result;
}
function goalOutcomesForWorker(categories,enabled){
  const result=new Map();
  for(const rule of workerOutcomeRules){
    const passages=enabled.get(rule.label)||[];
    if(!passages.length)continue;
    for(const goal of rule.goals.filter(g=>categories.includes(g))){
      if(!result.has(goal))result.set(goal,new Set());
      for(const passage of passages)result.get(goal).add(passage);
    }
  }
  return result;
}
// Link actual form outcomes and support tasks to the relevant current goal.
// This is a classification of the recorded support, not a substituted form answer.
const enabledGoalLinks={
 'Communicating':['Communication'],
 'Safety and self care':['Daily activities','Physical health'],
 'Domestic tasks and meals':['Daily activities','Home'],
 'Professional and creative pursuits':['Professional and creative pursuits'],
 'Connection':['Relationships and community'],
 'Appointments':['Communication','Relationships and community'],
 'Autonomy':['Communication']
};
const taskGoalLinks=[
 [/\b(?:cleaning(?: and tidying)?|tidying|laundry|chang(?:ed|ing) (?:the )?sheets|food preparation|meal prep(?:aration)?|preparing food)\b/i,['Daily activities','Home']],
 [/\b(?:admin(?:istration)?|organi[sz]ing|getting things organised|self[- ]care|personal care|dog walking|myra care|looking after myra)\b/i,['Daily activities']],
 [/\b(?:communication|communicating)\b/i,['Communication']],
 [/\b(?:social activit(?:y|ies)|socialis(?:ing|ation)|socializ(?:ing|ation))\b/i,['Relationships and community']],
 [/\b(?:professional participation|work tasks|creative projects|work)\b/i,['Professional and creative pursuits']]
];
function derivedWorkerGoals(note,enabled,currentGoals){
  const links=new Set();
  for(const [choice] of enabled)for(const goal of enabledGoalLinks[choice]||[])if(currentGoals.includes(goal))links.add(goal);
  if(links.size)return [...links];
  const raw=note.original||{};
  const direct=[raw.tasks,raw.activities,raw.taskChoices,raw.answers?.tasks,raw.choices?.tasks,raw['What did you support Georgia to do?']].flatMap(workerValues);
  const positive=/^(?:I (?:helped|supported|stepped in)|During the shift,? I supported|My support covered|Georgia had my help|The tasks I helped|I provided (?:practical )?help|Further support covered|The shift also included)/i;
  const negative=/\b(?:without (?:this |the )?(?:help|support|assistance)|could have|would have|might have|unable to|not able to|did not|didn['’]t|could not|couldn['’]t)\b/i;
  const written=note.text.split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim()).filter(v=>positive.test(v)&&!negative.test(v));
  const passages=[...direct.filter(v=>!negative.test(v)),...written];
  for(const [pattern,goals] of taskGoalLinks)if(passages.some(v=>pattern.test(v)))for(const goal of goals)if(currentGoals.includes(goal))links.add(goal);
  return [...links];
}
const legacyWellbeing={
  mood:['higher mood','lower mood','(?:general )?mood'],
  anxiety:['lower anxiety','higher anxiety','anxiety'],
  energy:['higher energy','lower energy','energy'],
  cognition:['less difficulty thinking','more difficulty thinking','(?:thinking|cognition)'],
  swallowing:['less difficulty swallowing','more difficulty swallowing','swallowing'],
  pain:['less pain','more pain','pain']
};
function normalWorkerRating(value){
  const v=String(value??'').trim().toLowerCase();
  if(/^(?:usual|as usual|ordinary|same as usual)$/.test(v))return 'Usual';
  if(/^(?:much )?better(?: than usual)?$/.test(v))return 'Better';
  if(/^(?:much )?worse(?: than usual)?$|^a challenge$/.test(v))return 'Worse or a challenge';
  return null;
}
function workerRating(note,key){
  const r=note.original||{},label=key==='mood'?'general mood':key;
  const direct=[r.wellbeing?.[key],r[key],r.wellbeing?.[label],r[label],...([r.wellbeing?.states,r.states].flatMap(v=>Array.isArray(v)?v:[]).filter(v=>String(v?.label||'').toLowerCase()===label).map(v=>v.value))];
  for(const value of direct){const state=normalWorkerRating(value);if(state)return state;}
  // An explicit unknown answer must not be silently substituted.
  if(direct.some(v=>typeof v==='string'&&/not observed|not sure|not recorded|^n\/?a$/i.test(v)))return null;
  const [better,worse,area]=legacyWellbeing[key],found=new Set();
  const sentences=String(note.text||'').split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim());
  let previousComparison=false;
  for(const sentence of sentences){
    const baseline=/\b(?:compared with|than (?:is )?usual)\b[^.!?]*\busual(?:ly)?\b|\bthan (?:is )?usual\b/i.test(sentence);
    const continued=previousComparison&&/^(?:Georgia|I|My observations|The note)\b.*\balso\b/i.test(sentence);
    const negative=/\b(?:without (?:this |the )?(?:help|support|assistance)|could have|would have|might have|did not|didn['’]t|no longer)\b/i.test(sentence);
    const contains=phrase=>new RegExp('\\b'+phrase+'\\b','i').test(sentence);
    if(!negative&&(baseline||continued)){
      if(contains(better))found.add('Better');
      if(contains(worse))found.add('Worse or a challenge');
    }
    // The generator explicitly lists usual areas and challenge areas; do not
    // assign a baseline to a factor merely because it is absent from the note.
    if(!negative&&new RegExp('\\b'+area+'(?:\\s*(?:,\\s*(?:and\\s+)?|and\\s+)(?:mood|anxiety|energy|thinking|cognition|swallowing|pain))*\\s+(?:was|were) as usual\\b','i').test(sentence))found.add('Usual');
    const challenge=sentence.match(/\b(?:difficult(?:y|ies)|challenges) with ([^.]+)|\b([\w ,]+) (?:had been difficult|presented difficulties|were areas of difficulty)\b/i);
    if(!negative&&challenge&&new RegExp('\\b'+area+'\\b','i').test(challenge[1]||challenge[2]||''))found.add('Worse or a challenge');
    previousComparison=!negative&&(baseline||continued);
  }
  return found.size===1?[...found][0]:null;
}
const supportCategoryAliases=[
  [/^(?:daily support|domestic support|household support|personal care)$/i,'Daily support'],
  [/^(?:community access|community participation|social access|outings)$/i,'Community access'],
  [/^(?:appointment attendance|appointment support|appointments|appointment access)$/i,'Appointment support'],
  [/^(?:emotional and social connection|emotional support|social connection|social support|relationship support)$/i,'Emotional and social connection']
];
const supportActivityPatterns=[
  [/\b(?:laundry|dishes|dishwasher|cleaning|tidying|household tasks|domestic tasks|meals?|food preparation|preparing food|washing up|changing (?:the sheets|bed linen)|self care|personal care|admin(?:istration)?|organising|dog care|myra care|(?:looking after|caring for) myra)\b/i,'Daily support'],
  [/\b(?:community (?:access|participation|life)|social access|outings?|errands?|grocer(?:y|ies|y shopping)|shopping|dog walk(?:ing)?|walk(?:ed|ing) (?:the dog|myra)|going out|social activities)\b/i,'Community access'],
  [/\b(?:appointments?|attend(?:ed|ing)? (?:physio(?:therapy)?|speech therapy|occupational therapy|psychology))\b/i,'Appointment support'],
  [/\b(?:emotional support|social connection|social support|companionship|maintain relationships|stay connected|socialis(?:ing|ation)|socializ(?:ing|ation)|reassurance|emotional regulation)\b/i,'Emotional and social connection']
];
function workerTags(note){
  const raw=note.original||{},reviewed=globalThis.window?.supportWorkerReviewedEvidence?.(raw);
  const values=[raw.evidenceServices,raw.supportTags,raw.tags,raw.reviewedEvidenceLabels,reviewed].flatMap(workerValues);
  const tags=new Set();
  for(const value of values.flatMap(v=>String(v).split(/\s*[;|\n]\s*|,\s*(?=[A-Z])/)))for(const [pattern,category] of supportCategoryAliases)if(pattern.test(value.trim()))tags.add(category);
  const enabled=enabledAnswersForWorker(note);
  if(enabled.has('Domestic tasks and meals')||enabled.has('Safety and self care'))tags.add('Daily support');
  if(enabled.has('Connection'))tags.add('Emotional and social connection');
  if(enabled.has('Appointments'))tags.add('Appointment support');
  const direct=[note.activities,raw.tasks,raw.activities,raw.taskChoices,raw.answers?.tasks,raw.choices?.tasks,raw['What did you support Georgia to do?']].flatMap(workerValues);
  const positive=/^(?:I (?:(?:also )?helped|supported|assisted|stepped in|accompanied|drove|took|provided)|During the shift,? I supported|My support covered|Georgia had my help|The tasks I helped|Further support covered|The shift also included|With this support|My assistance helped|Having support meant|This help made|As a result of the assistance|The support helped|It also helped|The assistance also enabled)/i;
  const negative=/\b(?:without (?:this |the )?(?:help|support|assistance)|could have|would have|might have|unable to|not able to|did not|didn['’]t|could not|couldn['’]t|cancelled|canceled)\b/i;
  const passages=[...direct,...String(note.text||'').split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim()).filter(v=>positive.test(v)),...[...enabled.values()].flat()].filter(v=>!negative.test(v));
  for(const [pattern,category] of supportActivityPatterns)if(passages.some(v=>pattern.test(v)))tags.add(category);
  return tags;
}
function workerBars(title,labels,series,rows,note,printable,denominator=null,normaliseRows=false){
  const sum=row=>row.reduce((a,v)=>a+(v??0),0),max=Math.max(1,denominator??0,...rows.map(sum));
  const colours=series.length>1?['#347e70','#78949e','#a65e66']:['#347888'];
  const format=v=>v===null?'Not recorded':Number(v.toFixed(2)).toLocaleString('en-AU');
  const mixed=series.length>1;
  const chartLegend=mixed?'<div class="pp-chart-legend pp-worker-legend">'+series.map((v,i)=>'<span><i style="background:'+colours[i]+'"></i>'+escape(v)+'</span>').join('')+'</div>':'';
  const htmlRows=labels.map((label,i)=>{
    const row=rows[i],missing=row.every(v=>v===null),total=sum(row);
    const rowMax=normaliseRows?Math.max(1,total):max;
    const bars=row.map((v,j)=>v>0?'<span style="width:'+(v/rowMax*100)+'%;background:'+colours[j]+'" title="'+escape(series[j]+': '+format(v))+'"></span>':'').join('');
    return '<div class="pp-worker-row"><div class="pp-worker-row-heading"><strong>'+escape(label)+'</strong><span>'+escape(missing?'Not recorded':format(total)+(mixed?(series[0]==='Better'?' ratings':total===1?' note':' notes'):series[0]==='Hours'?' h':total===1?' note':' notes'))+'</span></div><div class="pp-worker-track" aria-hidden="true">'+bars+'</div>'+(mixed?'<div class="pp-worker-counts">'+row.map((v,j)=>'<span><i style="background:'+colours[j]+'"></i><span>'+escape(series[j])+'</span> <strong>'+escape(format(v))+'</strong></span>').join('')+'</div>':'')+'</div>';
  }).join('');
  const table=fundingTable(['Recorded',...series],labels.map((l,i)=>[l,...rows[i].map(format)]));
  // Self-contained SVG because the PDF renderer does not carry the app stylesheet.
  // Put each label above the bar, with individual values visible on the same row.
  const rowHeight=mixed?47:42,w=640,legendHeight=mixed?28:0,height=labels.length*rowHeight+12+legendHeight;
  const text=(x,y,value,extra='')=>'<text x="'+x+'" y="'+y+'" font-family="Arial, sans-serif" font-size="14" fill="#24424b" '+extra+'>'+escape(value)+'</text>';
  const svgRows=labels.map((label,i)=>{
    const y=i*rowHeight+7+legendHeight,row=rows[i],missing=row.every(v=>v===null),total=sum(row);
    const rowMax=normaliseRows?Math.max(1,total):max;
    let x=4;const bars=row.map((v,j)=>{const bw=(v??0)/rowMax*632;const rect=bw>0?'<rect x="'+x+'" y="'+(y+18)+'" width="'+bw+'" height="10" fill="'+colours[j]+'"/>':'';x+=bw;return rect;}).join('');
    const counts=mixed?row.map((v,j)=>series[j]+': '+format(v)).join('  |  '):missing?'Not recorded':format(total)+(series[0]==='Hours'?' h':total===1?' note':' notes');
    return text(4,y+12,label,'font-weight="bold"')+text(636,y+12,counts,'text-anchor="end"')+'<rect x="4" y="'+(y+18)+'" width="632" height="10" fill="#e4edef" rx="2"/>'+bars;
  }).join('');
  // For wellbeing, label and counts are short enough to fit on a single line.
  const svgLegend=mixed?series.map((label,i)=>{const x=[4,150,295][i];return '<rect x="'+x+'" y="5" width="12" height="12" rx="2" fill="'+colours[i]+'"/>'+text(x+18,16,label);}).join(''):'';
  const svg='<svg class="pp-functionality-chart pp-worker-pdf-chart" viewBox="0 0 '+w+' '+height+'" role="img" aria-label="'+escape(title)+'">'+svgLegend+svgRows+'</svg>';
  return '<section class="pp-support-panel pp-worker-chart" data-worker-chart="'+escape(JSON.stringify({labels,series,rows,max,colours,normaliseRows}))+'"><h2>'+escape(title)+'</h2>'+(printable?svg:chartLegend+'<div class="pp-worker-rows" role="group" aria-label="'+escape(title)+'">'+htmlRows+'</div><details class="pp-worker-data"><summary>Recorded counts</summary>'+table+'</details>')+(note?'<p class="pp-funding-note">'+escape(note)+'</p>':'')+'</section>';
}
// Count distinct selected shift notes, not inferred events or service claims.
// Use verbatim sentences for evidence and leave anticipated risks in their own section.
// Prefer specific worker observations over generic repeated wording. The score
// selects excerpts; it is not a severity rating and never changes the counts.
function functionalExcerptScore(wording){
  const text=String(wording||'');
  const tests=[
    [/\b(?:unable to|could not|couldn['’]t|not able to|left unfinished|not completed|cancelled|canceled|missed|ran out|not enough|took longer|shift ended|extended)\b/i,5],
    [/\b(?:physical(?:ly)? assist(?:ed|ance)?|hands[- ]on|steadied|lifted|held|verbal prompts?|prompted|reminded|guided|supervis(?:ed|ion)|supported|helped|assisted)\b/i,3],
    [/\b(?:transfer|wheelchair|standing|balance|walking|shower|toilet|dressing|swallow(?:ing)?|chok(?:e|ing|ed)|meal|eating|drinking|communicat\w*|instructions?|appointment|laundry|planning|medication)\b/i,3],
    [/\b(?:pain|fatigue|exhaust\w*|distress|overwhelm\w*|injur(?:y|ies)|fell|fall|difficulty|struggl\w*|effort|strain|unsafe)\b/i,3],
    [/\b(?:\d+(?:\.\d+)?\s*(?:hours?|minutes?|times?|steps?)|(?:1|2)\s*:\s*1|two workers|repeatedly|several times|twice)\b/i,4],
    [/\b(?:because|due to|so that|in order to|which meant|as a result|after|before|until)\b/i,2],
    [/\b(?:had a (?:bad|good|rough|great) day|was fine|all good|supported as needed|helped with everything)\b/i,-5],
    [/^Recorded .+ rating:/i,-3]
  ];
  return tests.reduce((score,[pattern,points])=>score+(pattern.test(text)?points:0),0);
}
// A summary example must be an exact passage from the approved note, not
// a form label, a generated rating description, or a broad claim about support.
// Counts continue to include all applicable recorded answers.
export function specificWorkerExample(wording,note){
  const text=String(wording||'').trim();
  if(!text||!String(note?.text||'').includes(text)||/^Recorded .+ rating:/i.test(text))return false;
  if(['goals','enabled'].some(key=>workerFormChoices(key).some(([label,answer])=>[label,answer].some(v=>formNormal(v)===formNormal(text)))))return false;
  const task=/\b(?:transfer(?:s|red|ring)?|wheelchair|walk(?:ed|ing)?|stand(?:ing|s)?|stood|stairs?|shower(?:ed|ing)?|bath(?:ed|ing)?|dress(?:ed|ing)?|toilet(?:ing)?|swallow(?:ed|ing)?|chok(?:ed|ing|e)|laundry|washing|dishes|sheets|grocery|shopping|(?:food|meal) prepar\w*|prepar\w* (?:food|(?:a |the )?meal)|cook(?:ed|ing)?|eat(?:ing)?|drank|drink(?:ing)?|medication|appointment|physiotherap\w*|neuro[ -]?physio\w*|physio|occupational therapy|speech (?:therapy|pathology)|instructions?|verbal prompts?|phone call|conversation|communicat\w*|outings?|visits?|friends?|social (?:contact|connection|events?)|community activities|isolation|isolated)\b/i;
  const actual=/\b(?:unable|could not|couldn['’]t|struggl\w*|difficult\w*|more effort|left unfinished|not completed|cancelled|canceled|missed|took longer|stopped|completed|managed|walked|stood|transferred|showered|dressed|attended|independently|without assistance|without help|needed (?:\w+ ){0,3}(?:repeated|physical|verbal)|(?:physically|verbally) assist\w*|prompted|reminded|guided|held|lifted|steadied|choked|nearly fell|almost fell|had a fall)\b/i;
  // Require more than a named activity, a broad comparison or a generic
  // form response. A useful example describes how, how much, or what occurred.
  const quantity=/\b(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|several|half an?|twice)\s*(?:months?|weeks?|days?|hours?|minutes?|seconds?|times?|steps?|metres?|meters?|workers?|(?:verbal )?prompts?|attempts?|breaks?)\b/i;
  const repeated=/\b(?:repeatedly|repeated (?:verbal |physical )?(?:prompts?|attempts?|breaks?)|coughed several times|had to stop(?: and rest)?|stopped to rest)\b/i;
  const observed=/\b(?:coughed|choked(?!\s+up)|spilled|dropped|stumbled|lost (?:their |his |her )?balance|legs? gave way|fell(?!\s+(?:asleep|ill|behind|short|silent))|nearly fell|almost fell|had a fall|vomited|cried|could not (?:finish|stand|walk|swallow|lift|hold|reach|grip|transfer|get|sit|eat|drink)|unable to (?:finish|stand|walk|swallow|lift|hold|reach|grip|transfer|get|sit|eat|drink))\b/i;
  const mechanism=/\b(?:held|supported|steadied|lifted|guided|positioned) (?:\w+ ){0,5}(?:elbow|arm|hand|leg|shoulder|head|trunk|back|hips?|knees?|cup|spoon)\b|\b(?:cut (?:\w+ ){0,4}(?:food|meal) into|read (?:\w+ ){0,3}instructions? aloud|from (?:the |their )?(?:bed|chair|wheelchair|toilet) to (?:the |their )?(?:bed|chair|wheelchair|toilet|car))\b/i;
  const setting=/\b(?:during (?:the |a |their )?(?:transfer|shower|meal|appointment|walk)|while (?:\w+ ){0,4}(?:standing|walking|transferring|eating|drinking|dressing|showering|swallowing)|(?:in|on|at|into|out of|to|from) (?:the |their )?(?:bathroom|toilet|kitchen|bedroom|stairs|car|wheelchair|bed|shower|chair))\b/i;
  const specificCause=/\b(?:because|due to|after|when|while)\b[^.!?]{0,100}\b(?:standing|walking|transferring|swallowing|lifting|gripping|holding|reaching|dressing|showering|choking|coughing|coughed|could not|unable to|lost (?:their )?balance|legs? gave way)\b/i;
  const physicalImpact=/\b(?:pain|fatigue|exhaust\w*|distress|difficulty|struggl\w*|unable|could not)\b/i;
  const specificAction=/\b(?:helped|assisted|supported|prompted|guided|held|lifted|steadied|accompanied|needed|required|reported|observed|cancelled|canceled|missed|stopped|ran out|extended|left unfinished|not completed)\b/i;
  const conditional=/\b(?:could have|would have|might have|may have|might need|could (?:fall|choke|become|worsen)|might (?:fall|choke)|if (?:help|support|assistance)|(?:worried|concerned) (?:about|that)|concerns? (?:after|about))\b/i.test(text)||/^Without (?:this |the |any )?(?:help|support|assistance)\b/i.test(text);
  const sparseContact=/\b(?:had not|hadn['’]t|has not|hasn['’]t) (?:(?:seen|spoken to|talked to|met|visited) (?:anyone|friends?|family|other people|people outside support)|left (?:the |their )?(?:house|home)|been (?:out|outside))\b/i;
  const paidOnlyContact=/\b(?:only (?:social )?contact (?:was|had been|has been) (?:with )?(?:their |the |paid )?support workers?|(?:had |has )?only (?:seen|spoken to|talked to|met) (?:their |the |paid )?support workers?)\b/i;
  if(!conditional&&(sparseContact.test(text)||paidOnlyContact.test(text))&&(quantity.test(text)||/\b(?:since|over the past|this week|last week|this month)\b/i.test(text)))return true;
  const concreteConnection=/\b(?:met|was able to meet|went to meet|spoke|talked|caught up|visited|had (?:a |an )?(?:conversation|meeting))\b[^.!?]{0,85}\b(?:colleagues?|friends?|family|neighbou?rs?)\b/i;
  const connectionDetail=/\b(?:face[- ]to[- ]face|in person|for the first time|previously only|via email|by email|after [^.!?]{0,30} (?:weeks?|months?|years?))\b/i;
  if(!conditional&&concreteConnection.test(text)&&connectionDetail.test(text)&&!/\b(?:could not|unable to|did not|didn['’]t|never managed|cancelled|canceled|planned to|hoped to|wanted to|would like to)\b/i.test(text))return true;
  const restWithTask=/\b(?:had to (?:sit|lie|stop|rest)|needed to (?:sit|lie|stop|rest)|took (?:a |several )?breaks?)\b[^.!?]{0,100}\b(?:while|during|after|before|to finish)\b/i;
  if(!conditional&&task.test(text)&&restWithTask.test(text)&&!/\b(?:did not|didn['’]t|never|no longer) (?:have to|need to|take)\b/i.test(text))return true;
  const negatedEvent=/\b(?:no|not|didn't|did not|never)\s+(?:fall|fell|choke|choked|injur\w*)\b/i.test(text);
  // A prediction is not a specific example unless the note gives the actual
  // event or observation behind it. Do not infer an incident from a concern.
  if(conditional)return task.test(text)&&/\b(?:because|after|when)\b/i.test(text)&&observed.test(text)&&(setting.test(text)||repeated.test(text)||quantity.test(text));
  if(negatedEvent)return false;
  if(task.test(text)&&(actual.test(text)||specificAction.test(text))){
    if(quantity.test(text)||repeated.test(text)||mechanism.test(text))return true;
    if(specificCause.test(text)&&(physicalImpact.test(text)||observed.test(text)))return true;
    if(observed.test(text)&&setting.test(text))return true;
  }
  // A concrete incident, extension or support arrangement can be specific
  // without fitting one of the functional task keywords.
  return (observed.test(text)&&setting.test(text))||((quantity.test(text)||mechanism.test(text))&&specificAction.test(text)&&/\b(?:help|assist\w*|support|fatigue|pain|exhaust\w*|distress|safety|difficulty|shift|therapy|therapist|workers?)\b/i.test(text));
}
const writtenPassageCache=new WeakMap();
export function workerEnteredPassages(note){
  if(!note||typeof note!=='object')return [];
  if(writtenPassageCache.has(note))return writtenPassageCache.get(note);
  const raw=note.original||{},fields=[raw,raw.fields,raw.answers].filter(v=>v&&typeof v==='object');
  const keys=['notes','writtenNotes','writtenNote','workerObservations','observations','taskDetails','outingDetails','details','Something worth noting about this day?','Please elaborate on any outing or appointment.','Outing or appointment details'];
  const approved=String(note.text||'');
  const passages=[...new Set(fields.flatMap(f=>keys.flatMap(key=>workerValues(f[key]))).flatMap(v=>v.split(/\n+|(?<=[.!?])\s+/).map(t=>t.trim())).filter(v=>v&&approved.includes(v)))];
  writtenPassageCache.set(note,passages);
  return passages;
}
// In older records the entered field is not always returned separately. The
// current generator puts observations first, so favour specific opening text
// when it precedes identifiable form wording, without calling it handwritten.
function workerEnteredPriority(note,wording){
  if(workerEnteredPassages(note).some(v=>v===wording||v.includes(wording)))return 2;
  const paragraphs=String(note?.text||'').split(/\n\s*\n/).map(v=>v.trim()).filter(Boolean);
  return paragraphs.length>1&&paragraphs[0].includes(wording)&&paragraphs.slice(1).some(v=>/^(?:I (?:also )?helped Georgia with|The shift supported Georgia|This supported Georgia|Without (?:help|support)|When I left)/i.test(v))?1:0;
}
const preferFunctionalEntry=(previous,note,wording)=>!previous||Number(specificWorkerExample(wording,note))>Number(specificWorkerExample(previous.wording,previous.note))||(specificWorkerExample(wording,note)===specificWorkerExample(previous.wording,previous.note)&&(workerEnteredPriority(note,wording)>workerEnteredPriority(previous.note,previous.wording)||(workerEnteredPriority(note,wording)===workerEnteredPriority(previous.note,previous.wording)&&functionalExcerptScore(wording)>functionalExcerptScore(previous.wording))));
const strongestFunctionalEntry=entries=>[...entries].filter(e=>specificWorkerExample(e.wording,e.note)).sort((a,b)=>workerEnteredPriority(b.note,b.wording)-workerEnteredPriority(a.note,a.wording)||functionalExcerptScore(b.wording)-functionalExcerptScore(a.wording)||b.note.date.localeCompare(a.note.date)||a.wording.length-b.wording.length)[0];
// One exact passage per example, with its date. Share the registry across the
// monthly and whole-period summaries so the same wording is never printed twice.
function reviewExampleRenderer(dated,ref,printable){
  const used=new Map();
  const available=e=>specificWorkerExample(e.wording,e.note)&&!used.has(formNormal(e.wording));
  const select=entries=>strongestFunctionalEntry([...entries].filter(available));
  const render=(entry,label='')=>{
    if(!entry||!available(entry))return '';
    used.set(formNormal(entry.wording),entry);
    return '<p class="pp-review-example"><strong>'+escape(label?label+', '+dated(entry.note):dated(entry.note))+'</strong> '+escape(entry.wording)+(!printable?' '+ref(entry.note):'')+'</p>';
  };
  const take=(entries,label='')=>render(select(entries),label);
  const comparison=(entry,label)=>{
    if(!entry||!specificWorkerExample(entry.wording,entry.note))return '';
    if(available(entry))return render(entry,label);
    const shown=used.get(formNormal(entry.wording));
    return '<p class="pp-review-example"><strong>'+escape(label+', '+dated(entry.note))+'</strong> Same wording as the excerpt on '+escape(dated(shown.note))+'.'+(!printable?' '+ref(entry.note):'')+'</p>';
  };
  return {available,select,render,take,comparison};
}
const approvedPassages=notes=>notes.flatMap(note=>String(note.text||'').split(/\n+|(?<=[.!?])\s+/).map(wording=>({note,wording:wording.trim()})).filter(e=>e.wording));
export function workerFunctionalEvidence(shifts){
  const domains=[
    ['Mobility','Movement, transfers or positioning',/\b(?:walk(?:ing|ed)?|stand(?:ing|s)?|stood|mobility|movement|balance|transfer(?:s|red|ring)?|positioning|wheelchair|stairs|getting (?:up|out of bed))\b/i],
    ['Self-Care','Personal care, eating or drinking',/\b(?:personal care|self[- ]care|shower(?:ing)?|bath(?:ing)?|dress(?:ing|ed)?|toilet(?:ing)?|eating|drinking|swallowing|mealtimes?|meal preparation|prepar(?:e|ing) (?:food|meals?))\b/i],
    ['Self-Management','Household tasks, planning or routines',/\b(?:household|domestic|laundry|cleaning|dishes|chores|organis(?:ing|ation)|organiz(?:ing|ation)|planning|admin(?:istration| tasks)?|appointments?|routine|medication|thinking)\b/i],
    ['Communication','Expressing or understanding information',/\b(?:communicat\w*|being understood|get(?:ting)? (?:their|my) (?:meaning|point) across|speech|understand(?:ing)?)\b/i],
    ['Social Interaction','Social or community participation',/\b(?:social|community|relationships?|interaction|outings?|visits?|socialis(?:e|ing)|socializ(?:e|ing))\b/i],
    ['Learning','Learning, remembering or following instructions',/\b(?:learn(?:ing|ed)?|remember(?:ing)?|memory|instructions?|new skills?|practice)\b/i]
  ];
  const barrier=/\b(?:difficult(?:y|ies)?|struggl\w*|unable|could not|couldn['’]t|hard(?:er)?|needed|required|help(?:ed)?|assist(?:ed|ance)?|support(?:ed)?|prompt(?:ed|ing)?|remind(?:ed|er)?|supervis(?:ed|ion)|guid(?:ed|ance)|physical strain|pain|fatigue|exhaust\w*|took longer|not completed)\b/i;
  const assistance=[
    ['Support provided','Physical assistance',/\b(?:physical(?:ly)? (?:help|assist|support)(?:ed|ance)?|hands[- ]on (?:help|assistance|support)|(?:helped|assisted|supported) (?:\w+ ){0,3}(?:transfer|stand|walk|dress|shower|toilet)|(?:lifted|steadied|held) (?:\w+ ){0,3}(?:arm|body|hand|leg|person))\b/i],
    ['Support provided','Verbal assistance or prompting',/\b(?:verbal (?:help|assistance|prompts?|prompting|instructions?|guidance)|(?:prompted|reminded|guided) (?:\w+ ){0,5}|repeated instructions)\b/i],
    ['Safety','Actual safety incident',/\b(?:fell(?!\s+(?:asleep|ill|behind|short|silent))|had a fall|experienced a fall|choked(?!\s+up)|sustained (?:an? )?injur(?:y|ies)|injured (?:their|my|his|her)|near[- ]miss|nearly fell|almost fell)\b/i],
    ['Distress','Recorded distress or escalation',/\b(?:became (?:very )?(?:distressed|overwhelmed|agitated)|was (?:very )?(?:distressed|overwhelmed|agitated)|(?:distress|anxiety|agitation) escalated|panic attack|crying|shouting)\b/i]
  ];
  const intensity=[
    ['Unmet need','Support time insufficient',/\b(?:ran out of (?:shift |support |funded )?time|not enough (?:time|support hours|funded hours)|(?:funded|scheduled|allocated) (?:hours|time) (?:was|were) insufficient|needed more (?:time|hours) than (?:was |were )?(?:available|allocated|scheduled)|shift ended before|support (?:was|were) unavailable|no (?:support worker|worker) (?:was )?available)\b/i],
    ['Unmet need','Task or support not completed',/\b(?:(?:task|activity|care|meal|appointment|laundry|personal care|shower|bath|toileting|dressing|support|visit)s? (?:was |were )?(?:left unfinished|not completed|not provided|missed|unmet)|(?:unable to|could not|couldn['’]t|did not) (?:finish|complete|provide|receive|attend|access) (?:the |all |any )?(?:task|activity|care|meal|appointment|laundry|shower|bath|toileting|dressing|support|visit)|(?:needed|required) (?:help|support|assistance) (?:but|and) (?:none|no one|it was unavailable))\b/i],
    ['Unmet need','Activity cancelled or stopped due to capacity',/\b(?:(?:cancelled|canceled|abandoned|stopped|cut short|did not attend|unable to attend)\b.{0,85}\b(?:fatigue|pain|exhaust\w*|capacity|energy|distress)|(?:fatigue|pain|exhaust\w*|capacity|energy|distress)\b.{0,85}\b(?:cancelled|canceled|abandoned|stopped|cut short|did not attend|unable to attend))\b/i],
    ['Support intensity','Shift or task took longer than scheduled',/\b(?:took longer than (?:planned|scheduled|expected|allocated)|(?:stayed|worked|ran) (?:\w+ ){0,4}(?:past|beyond|over) (?:the )?(?:scheduled|allocated|shift|finish)|(?:extended|prolonged) (?:the )?shift|shift (?:was )?extended)\b/i],
    ['Support intensity','Recorded 1:1 or 2:1 support',/\b(?:1\s*:\s*1|2\s*:\s*1|one[- ]to[- ]one|two[- ]to[- ]one|two (?:support )?workers (?:were |was )?(?:needed|required|provided|assisted|helped))\b/i]
  ];
  const vague=/\b(?:had a (?:bad|rough|good|great) day|not themselves|was (?:fine|okay|ok|unwell)|seemed (?:off|fine|okay|ok)|did well|no issues|all good|supported as needed|helped with everything)\b/i;
  const hypothetical=/\b(?:without (?:this |the |any )?(?:help|support|assistance)|if (?:there (?:was|were)|support|help|assistance)|could have|would have|might have|may have|could (?:increase|worsen|become|fall|choke)|might (?:need|fall|choke)|at risk of|risk of|was (?:worried|concerned)|risks? (?:included|of)|concerns? (?:after|about)|goals? (?:of|for|to)|supported .*?goals?)\b/i;
  const negated=/\b(?:no (?:falls?|injur(?:y|ies)|incidents?|difficulty|difficulties|pain|fatigue|help|assistance|support|distress)|(?:fall|injury|incident|assistance|support|help) (?:was|were) not (?:needed|required|recorded|observed)|did not (?:fall|choke|need|require)|didn['’]t (?:fall|choke|need|require)|without (?:difficulty|pain|assistance|help)|independently without|no longer needed)\b/i;
  // Concerns are not confirmed events. Pair them with recorded observations
  // where available, and describe the possible gap rather than assert it occurred.
  const needThemes=[
    ['Safe movement, transfers and positioning',/\b(?:mobility|movement|walking|standing|balance|transfers?|positioning|wheelchair|falls?|fell|injur(?:y|ies)|physical safety|health and safety|physical function|physical decline|physical deterioration)\b/i],
    ['Personal care, eating and drinking',/\b(?:self[- ]care|personal care|shower(?:ing)?|bath(?:ing)?|dress(?:ing)?|toilet(?:ing)?|meals?|eating|drinking|swallow(?:ing)?|choking|choked|nutrition|hydration|food and fluids|food preparation)\b/i],
    ['Household tasks and essential routines',/\b(?:household|domestic|chores|essential (?:jobs|tasks)|daily tasks|laundry|cleaning|tidying|dishes|routines?|home becoming harder)\b/i],
    ['Managing fatigue, pain and recovery',/\b(?:fatigue|exhaust\w*|energy|endurance|stamina|pain|physical strain|sleep|pacing|rest)\b/i],
    ['Managing distress and emotional wellbeing',/\b(?:distress|overwhelm\w*|anxiety|mood|mental health|emotional regulation|motivation|crisis)\b/i],
    ['Communication, choices and being understood',/\b(?:communicat\w*|misunderstand\w*|being understood|meaning across|point across|less say|autonomy|choices|control)\b/i],
    ['Social connection and community access',/\b(?:social|community|relationships?|isolation|isolated|withdrawal|outings?|participation)\b/i],
    ['Planning, appointments and remembering tasks',/\b(?:planning|organis\w*|organiz\w*|appointments?|admin(?:istration|istrative tasks)?|thinking|cognition|remember(?:ing)?|memory|instructions?|learning)\b/i],
    ['Continued help after the shift',/\b(?:more (?:help|support)|additional (?:help|support)|next day|support (?:required|needed) later|after the shift|between shifts)\b/i]
  ];
  const possibleNeeds=new Map();
  const addNeed=(theme,kind,note,wording)=>{
    const group=possibleNeeds.get(theme)||{theme,observations:new Map(),concerns:new Map(),later:new Map()};
    const previous=group[kind].get(note.id);
    if(preferFunctionalEntry(previous,note,wording))group[kind].set(note.id,{note,wording});
    possibleNeeds.set(theme,group);
  };
  const findings=new Map(),intensities=new Map(),gaps=new Map(),examples=new Map();
  const add=(map,domain,theme,note,wording)=>{
    const key=domain+'|'+theme,group=map.get(key)||{domain,theme,notes:new Map()};
    const previous=group.notes.get(note.id);
    if(preferFunctionalEntry(previous,note,wording))group.notes.set(note.id,{note,wording});
    map.set(key,group);
  };
  const candidate=(note,wording,theme,rank)=>{
    if(!specificWorkerExample(wording,note))return;
    const previous=examples.get(note.id);
    const score=rank*3+functionalExcerptScore(wording)+workerEnteredPriority(note,wording)*20;
    if(!previous||score>previous.score)examples.set(note.id,{note,wording,theme,rank,score});
  };
  for(const note of shifts){
    const segments=[...new Set(String(note.text||'').split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim()).filter(Boolean))];
    const recordedConcerns=workerRiskPassages(note);
    const anticipated=new Set([...recordedConcerns.risk,...recordedConcerns.later]);
    const validConcern=wording=>!/^(?:no (?:concerns?|risks?)|none|not applicable|n\/?a)[.!]?$/i.test(wording)&&!/\b(?:no (?:concerns?|risks?) (?:about|of)|not (?:worried|concerned)|no longer (?:worried|concerned))\b/i.test(wording);
    // Some edits use a concern outside the standard form wording.
    const extraConcerns=segments.filter(wording=>hypothetical.test(wording)&&/\b(?:without (?:this |the |any )?(?:help|support|assistance)|concern|worried|at risk|risk of|might need)\b/i.test(wording)&&!/\bgoals?\b/i.test(wording));
    const observations=[...new Set([...segments,...observedPhysicalPassages(note)])].filter(wording=>!hypothetical.test(wording)&&!negated.test(wording)&&!anticipated.has(wording)&&!extraConcerns.includes(wording)&&(barrier.test(wording)||/\b(?:worse or a challenge|more difficulty|lower energy|lower mood|higher anxiety|became distressed)\b/i.test(wording)));
    for(const [theme,pattern] of needThemes){
      for(const wording of observations)if(pattern.test(wording))addNeed(theme,'observations',note,wording);
      for(const wording of [...recordedConcerns.risk,...extraConcerns])if(validConcern(wording)&&pattern.test(wording))addNeed(theme,'concerns',note,wording);
      for(const wording of recordedConcerns.later)if(validConcern(wording)&&pattern.test(wording)){addNeed(theme,'concerns',note,wording);addNeed(theme,'later',note,wording);}
    }
    for(const wording of segments){
      if(vague.test(wording))add(gaps,'Detail missing','Descriptions that need more detail',note,wording);
      if(hypothetical.test(wording)||negated.test(wording)||anticipated.has(wording))continue;
      for(const [domain,theme,pattern] of domains)if(pattern.test(wording)&&barrier.test(wording)){
        add(findings,domain,theme,note,wording);candidate(note,wording,theme,1);
      }
      for(const [domain,theme,pattern] of assistance)if(pattern.test(wording)){
        add(findings,domain,theme,note,wording);candidate(note,wording,theme,domain==='Safety'?5:2);
      }
      for(const [domain,theme,pattern] of intensity)if(pattern.test(wording)){
        add(intensities,domain,theme,note,wording);candidate(note,wording,theme,domain==='Unmet need'?6:4);
      }
    }
  }
  const ranked=[...examples.values()].sort((a,b)=>b.score-a.score||b.rank-a.rank||b.note.date.localeCompare(a.note.date));
  const usedThemes=new Set(),usedWording=new Set(),representative=[];
  const wordingKey=item=>item.wording.toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim();
  const include=item=>{const key=wordingKey(item);if(representative.length>=8||usedWording.has(key))return;usedWording.add(key);usedThemes.add(item.theme);representative.push(item);};
  for(const item of ranked)if(!usedThemes.has(item.theme))include(item);
  for(const item of ranked)if(!representative.includes(item))include(item);
  const order=map=>[...map.values()].map(g=>({...g,entries:[...g.notes.values()].sort((a,b)=>a.note.date.localeCompare(b.note.date))})).sort((a,b)=>b.entries.length-a.entries.length||a.domain.localeCompare(b.domain)||a.theme.localeCompare(b.theme));
  const inferredNeeds=[...possibleNeeds.values()].map(g=>{
    const sorted=map=>[...map.values()].sort((a,b)=>a.note.date.localeCompare(b.note.date));
    return {theme:g.theme,observations:sorted(g.observations),concerns:sorted(g.concerns),later:sorted(g.later)};
  }).sort((a,b)=>b.concerns.length-a.concerns.length||b.observations.length-a.observations.length||a.theme.localeCompare(b.theme));
  return {findings:order(findings),intensities:order(intensities),inferredNeeds,gaps:order(gaps),examples:representative,missingDuration:shifts.filter(n=>!hasDuration(n)).length};
}
// Describe what was documented, not a clinical measure of capacity.
// Every cell counts distinct selected notes; independent tasks require explicit wording.
export function workerCapacityEvidence(shifts){
  const areas=[
    ['Mobility',/\b(?:walk(?:ing|ed)?|stand(?:ing|s)?|stood|mobility|movement|balance|transfer(?:s|red|ring)?|positioning|wheelchair|stairs|getting (?:up|out of bed))\b/i],
    ['Self-Care',/\b(?:personal care|self[- ]care|shower(?:ing)?|bath(?:ing)?|dress(?:ing|ed)?|toilet(?:ing)?|eating|drinking|swallow(?:ing)?|mealtimes?|meals?)\b/i],
    ['Self-Management',/\b(?:household|domestic|laundry|cleaning|dishes|chores|organis\w*|organiz\w*|planning|admin(?:istration| tasks)?|appointments?|routine|medication|thinking)\b/i],
    ['Communication',/\b(?:communicat\w*|being understood|get(?:ting)? (?:their|my) (?:meaning|point) across|speech|understand(?:ing)?)\b/i],
    ['Social Interaction',/\b(?:social|community|relationships?|interaction|outings?|visits?|socialis\w*|socializ\w*)\b/i],
    ['Learning',/\b(?:learn(?:ing|ed)?|remember(?:ing)?|memory|instructions?|new skills?)\b/i]
  ];
  const helped=/\b(?:I (?:also )?(?:helped|assisted|supported|prompted|reminded|guided|provided)|physical assistance|verbal prompts?|hands[- ]on|had help|with (?:my|their|the worker.s) (?:help|assistance|support)|with (?:help|assistance|support)|was (?:assisted|supported|prompted)|(?:needed|required) (?:help|assistance|support|prompting))\b/i;
  const requiredHelp=/\b(?:needed|required) (?:\w+ ){0,4}(?:help|assistance|support|prompting|prompts?|workers?)\b|\b(?:could not|couldn['’]t|unable to)\b[^.!?]{0,100}\bwithout (?:\w+ ){0,3}(?:help|assistance|support)\b/i;
  const independent=/\b(?:independently|without (?:any )?(?:help|assistance|support)|on (?:their|my|his|her) own)\b/i;
  const independentlyCompleted=/\b(?:completed|managed|did|performed|prepared|walked|transferred|dressed|showered|attended|communicated|finished|was able to)\b/i;
  const negativeIndependence=/\b(?:not independently|unable to|could not|couldn['’]t|did not|didn['’]t|not able to|cannot|can't|no longer|struggl\w*|difficult\w*|would|could have|might|risk|unsafe)\b/i;
  const difficulty=/\b(?:difficult\w*|struggl\w*|unable to|could not|couldn['’]t|harder|pain|fatigue|exhaust\w*|overwhelm\w*|distress|more (?:effort|time)|took longer|not completed|unfinished|cancelled|canceled)\b/i;
  const excessEffort=/\b(?:fatigue|exhaust\w*|physical strain|more effort|extra effort|excessive effort|took longer|longer than|needed (?:a |more )?breaks?|rested|needed to rest|pacing|low energy|pain)\b/i;
  const despiteHelp=/\b(?:despite (?:the |my |their )?(?:help|assistance|support)|even with (?:help|assistance|support)|(?:with (?:help|assistance|support)|I (?:helped|assisted|supported))[^.!?]{0,100}\b(?:still|continued to) (?:struggl\w*|find|experience|need|have)|(?:still|continued to) (?:struggl\w*|have difficulty|need help)[^.!?]{0,70}\b(?:with help|with assistance|with support))\b/i;
  const hypothetical=/\b(?:could have|would have|might have|may have|might need|at risk of|risk of|was (?:worried|concerned)|concerns? (?:about|after)|risks? (?:of|included)|goals? (?:for|of|to)|if (?:support|help|assistance)|without (?:this |the )?(?:help|support|assistance)[,;])\b/i;
  const negated=/\b(?:no (?:difficulty|difficulties|pain|fatigue|distress|help|support|assistance) (?:was |were )?(?:needed|required|recorded|observed)|no (?:difficulty|difficulties|pain|fatigue|distress)|did not (?:need|require) (?:help|support|assistance)|without (?:difficulty|pain))\b/i;
  const changeRules=[
    ['Improvement recorded',/\b(?:improved|improvement|more independent|needed less (?:help|assistance|support)|could now|managed more|less (?:difficulty|pain|effort))\b/i],
    ['Maintenance recorded',/\b(?:maintained|preserved|kept up|continued to (?:manage|complete|participate)|remained (?:at|as) usual|prevented (?:loss|deterioration))\b/i],
    ['Increased difficulty recorded',/\b(?:deteriorat\w*|declin\w*|needed more (?:help|assistance|support)|more difficulty|harder than usual|less independent|lost (?:the ability|capacity)|worse than usual)\b/i],
    ['Therapy gaps or interruptions recorded',/\b(?:physiotherap\w*|neuro[ -]?physio\w*|physio|occupational therapy|speech (?:therapy|pathology)|psycholog\w*|therapy|therapist)\b.{0,100}\b(?:cancelled|canceled|missed|unavailable|not receiving|not available|not funded|waiting|waitlist|stopped|interrupted|could not attend|unable to attend|no appointments?)\b|\b(?:cancelled|canceled|missed|unavailable|not receiving|not available|not funded|waiting|waitlist|stopped|interrupted|could not attend|unable to attend|no appointments?)\b.{0,100}\b(?:physiotherap\w*|neuro[ -]?physio\w*|physio|occupational therapy|speech (?:therapy|pathology)|psycholog\w*|therapy|therapist)\b/i]
  ];
  const groups=areas.map(([name,pattern])=>({name,pattern,assisted:new Map(),required:new Map(),independent:new Map(),difficulty:new Map(),despite:new Map(),effort:new Map()}));
  const changes=new Map(changeRules.map(([label])=>[label,new Map()]));
  const put=(map,note,wording)=>{const prev=map.get(note.id);if(preferFunctionalEntry(prev,note,wording))map.set(note.id,{note,wording});};
  for(const note of shifts){
    const anticipated=workerRiskPassages(note),excluded=new Set([...anticipated.risk,...anticipated.later]);
    for(const wording of [...new Set(String(note.text||'').split(/\n+|(?<=[.!?])\s+/).map(s=>s.trim()).filter(Boolean))]){
      if(excluded.has(wording)||hypothetical.test(wording)||negated.test(wording))continue;
      // "Without support, X would happen" is conditional, not independence.
      const actualIndependence=independent.test(wording)&&independentlyCompleted.test(wording)&&!negativeIndependence.test(wording);
      const actualHelp=helped.test(wording)&&!actualIndependence&&!/\b(?:no (?:help|assistance|support)|did not|didn['’]t) (?:need|require|provide|help|assist)\b/i.test(wording);
      for(const group of groups)if(group.pattern.test(wording)){
        if(actualHelp)put(group.assisted,note,wording);
        if(requiredHelp.test(wording)&&!actualIndependence&&!/\b(?:no longer|never|not|did not|didn['’]t) (?:need|needed|require|required)\b/i.test(wording))put(group.required,note,wording);
        if(actualIndependence)put(group.independent,note,wording);
        if(difficulty.test(wording))put(group.difficulty,note,wording);
        if(despiteHelp.test(wording)&&difficulty.test(wording))put(group.despite,note,wording);
        if(excessEffort.test(wording))put(group.effort,note,wording);
      }
      for(const [label,pattern] of changeRules)if(pattern.test(wording)&&
        (label!=='Improvement recorded'||!/(?:with (?:help|assistance|support)|I (?:helped|assisted|supported)|help (?:with|enabled)|support (?:enabled|allowed)|could get (?:their|my) meaning across)/i.test(wording))&&
        (label==='Therapy gaps or interruptions recorded'||groups.some(g=>g.pattern.test(wording))||/\b(?:physical function|capacity|fatigue|pain|energy|wellbeing|mood|anxiety|sleep|swallowing)\b/i.test(wording)))put(changes.get(label),note,wording);
    }
  }
  const dates=[...new Set(shifts.map(n=>n.date))].sort(),parse=d=>Date.parse(d+'T00:00:00Z');
  let periods=null;
  if(dates.length>=2){
    const middle=(parse(dates[0])+parse(dates.at(-1)))/2,early=shifts.filter(n=>parse(n.date)<=middle),late=shifts.filter(n=>parse(n.date)>middle);
    if(early.length&&late.length)periods={early,late,rows:groups.map(g=>({name:g.name,early:early.filter(n=>g.difficulty.has(n.id)).length,late:late.filter(n=>g.difficulty.has(n.id)).length}))};
  }
  return {groups,changes:[...changes].filter(([,entries])=>entries.size).map(([label,entries])=>({label,entries:[...entries.values()]})),periods};
}
function workerIsolationEvidence(shifts){
  // Explicit isolation is distinct from broader social support or a goal to
  // reduce future isolation. Count observations and concerns separately.
  const isolationObserved=new Set(),isolationConcern=new Set();
  const paidOnly=/\b(?:only (?:social )?contact (?:was|had been|has been) (?:with )?(?:their |the |paid )?support workers?|(?:had |has )?only (?:seen|spoken to|talked to|met) (?:their |the |paid )?support workers?)\b/i;
  const isolationBase=/\b(?:isolat\w*|social withdrawal|socially withdrawn|no social contact|loss of social contact|(?:had not|hadn['’]t|has not|hasn['’]t) (?:seen|spoken to|talked to|met|visited) (?:anyone|friends?|family|other people))\b/i;
  const actualIsolationBase=/\b(?:felt isolated|was (?:socially )?isolated|became (?:socially )?isolated|had become (?:socially )?isolated|experienced (?:social )?isolation|reported (?:feeling |being )?(?:socially )?isolated|reported (?:social )?isolation|had no social contact|had withdrawn socially|was socially withdrawn|(?:had not|hadn['’]t|has not|hasn['’]t) (?:seen|spoken to|talked to|met|visited) (?:anyone|friends?|family|other people))\b/i;
  const isolation={test:text=>isolationBase.test(text)||paidOnly.test(text)};
  const actualIsolation={test:text=>actualIsolationBase.test(text)||paidOnly.test(text)};
  const possibleIsolation=/\b(?:without (?:this |the |any )?(?:help|support|assistance)|risk|worried|concern\w*)\b|\b(?:could|might|would)\b[^.!?]{0,75}\b(?:isolat\w*|social withdrawal|no social contact)\b/i;
  const negativeIsolation=/\b(?:not|no longer|never) (?:felt |feeling |been |be |socially )?isolated\b/i;
  for(const n of shifts){
    const anticipated=workerRiskPassages(n);
    const concernText=new Set([...anticipated.risk,...anticipated.later]);
    for(const sentence of String(n.text||'').split(/\n+|(?<=[.!?])\s+/).map(v=>v.trim()).filter(Boolean)){
      if(!isolation.test(sentence)||negativeIsolation.test(sentence))continue;
      if(concernText.has(sentence)||possibleIsolation.test(sentence)){
        if(!/\b(?:goals? (?:of|for|to)|supported .*?goals?|no (?:risk|concern)|not (?:worried|concerned))\b/i.test(sentence))isolationConcern.add(n.id);
      }else if(actualIsolation.test(sentence))isolationObserved.add(n.id);
    }
    if([...concernText].some(v=>isolation.test(v)&&!negativeIsolation.test(v)&&!/\b(?:no (?:risk|concern)|not (?:worried|concerned))\b/i.test(v)))isolationConcern.add(n.id);
  }
  return {isolationObserved,isolationConcern,isolation,actualIsolation,possibleIsolation,negativeIsolation};
}
const supportDomainLabel={'Mobility':'movement and transfers','Self-Care':'self care, eating and drinking','Self-Management':'household tasks and daily routines','Communication':'communication','Social Interaction':'social interaction and community access','Learning':'learning and remembering tasks'};
function supportNeedMeasures(notes,capacity=workerCapacityEvidence(notes),analysis=workerFunctionalEvidence(notes)){
  const measure=entries=>{
    const values=[...entries];
    return {count:new Set(values.map(e=>e.note.id)).size,total:notes.length,unit:'notes',entries:values};
  };
  const measures={};
  for(const group of capacity.groups){
    const name=supportDomainLabel[group.name]||group.name.toLowerCase();
    measures['Help needed with '+name]=measure(group.required.values());
    measures['Help recorded with '+name]=measure(group.assisted.values());
    measures['Difficulty even with help, '+name]=measure(group.despite.values());
  }
  for(const label of ['Support time insufficient','Task or support not completed','Activity cancelled or stopped due to capacity','Shift or task took longer than scheduled','Recorded 1:1 or 2:1 support']){
    measures[label]=measure(analysis.intensities.find(g=>g.theme===label)?.entries||[]);
  }
  return measures;
}
function workerFunctionalEvidenceHTML(shifts,printable,ref,dated,additionalExamples=[],reviewExamples=reviewExampleRenderer(dated,ref,printable)){
  const analysis=workerFunctionalEvidence(shifts),capacity=workerCapacityEvidence(shifts);
  const explanation='The numbers count shift notes. One note can cover more than one area. Zero means no matching wording was found.';
  const movement=analysis.inferredNeeds.find(g=>g.theme==='Safe movement, transfers and positioning');
  const mobility=capacity.groups.find(g=>g.name==='Mobility');
  const time=capacity.periods;
  const earlierDates=time?comparisonDateRange(time.early):'',laterDates=time?comparisonDateRange(time.late):'';
  const {isolationObserved,isolationConcern,isolation,actualIsolation,possibleIsolation,negativeIsolation}=workerIsolationEvidence(shifts);
  const social=analysis.inferredNeeds.find(g=>g.theme==='Social connection and community access');
  const therapyGap=capacity.changes.find(g=>g.label==='Therapy gaps or interruptions recorded');
  const helpTrends=[];
  if(time&&time.early.length>=3&&time.late.length>=3){
    const before=supportNeedMeasures(time.early),after=supportNeedMeasures(time.late);
    for(const [label,later] of Object.entries(after)){
      const early=before[label],delta=later.count/later.total-early.count/early.total;
      if(early.count+later.count>=2&&Math.abs(delta)>=0.15)helpTrends.push({label,early,later,delta});
    }
    helpTrends.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||Number(b.label.startsWith('Help needed'))-Number(a.label.startsWith('Help needed')));
    for(let i=helpTrends.length-1;i>=0;i--){
      const t=helpTrends[i];
      if(t.label.startsWith('Help recorded with ')&&helpTrends.some(other=>other.label===t.label.replace('Help recorded','Help needed')&&other.early.count===t.early.count&&other.later.count===t.later.count))helpTrends.splice(i,1);
    }
  }
  const timeTrend=(ids,description)=>{
    if(!time||time.early.length<3||time.late.length<3)return '';
    const earlier=time.early.filter(n=>ids.has(n.id)).length,later=time.late.filter(n=>ids.has(n.id)).length;
    const difference=later/time.late.length-earlier/time.early.length;
    if(earlier+later<2||Math.abs(difference)<0.1)return '';
    return description+' was recorded in a '+(difference>0?'larger':'smaller')+' share of later notes.';
  };
  const summary=[...helpTrends.slice(0,3).map(t=>t.label+' was recorded '+(t.delta>0?'more':'less')+' often in later notes.'),mobility?timeTrend(new Set(mobility.difficulty.keys()),'Difficulty with mobility'):'',timeTrend(isolationObserved,'Isolation or restricted contact'),timeTrend(isolationConcern,'Concern about isolation')].filter(Boolean);
  const rows=groups=>groups.map(g=>[g.domain,g.theme,String(g.entries.length)]);
  const detail=(title,groups)=>!printable&&groups.length?'<details class="pp-worker-data"><summary>'+escape(title)+'</summary>'+groups.map(g=>'<article><h3>'+escape(g.theme)+'</h3><p class="pp-support-links">'+g.entries.map(e=>ref(e.note)).join(', ')+'</p></article>').join('')+'</details>':'';
  const domains=['Mobility','Self-Care','Self-Management','Communication','Social Interaction','Learning'];
  const groupOrder=[...domains,'Support provided','Safety','Distress'];
  const findings=[...analysis.findings].sort((a,b)=>groupOrder.indexOf(a.domain)-groupOrder.indexOf(b.domain)||b.entries.length-a.entries.length);
  const otherFindings=findings.filter(g=>!domains.includes(g.domain));
  const table=otherFindings.length?fundingTable(['Area','What workers recorded','Notes'],rows(otherFindings)):'';
  const confirmed=analysis.intensities.length?'<h3>Time, staffing and unfinished activities</h3>'+fundingTable(['What happened or was needed','Notes'],analysis.intensities.map(g=>[g.theme,String(g.entries.length)])):'';
  const allEntries=g=>[...new Map([...g.observations,...g.concerns].map(e=>[e.note.id,e])).values()];
  const inferred=analysis.inferredNeeds.length?'<p>Concerns are not confirmed missed support. After shift concerns are included in the concern column.</p>'+fundingTable(['Area','Notes with observations','Notes with concerns','Concerns after the shift'],analysis.inferredNeeds.map(g=>[g.theme,String(g.observations.length),String(g.concerns.length),String(g.later.length)])):'';
  const needs=inferred+confirmed||'<p>No specific difficulties or concerns identified in the selected notes.</p>';
  const functionalRows=capacity.groups.filter(g=>g.assisted.size||g.independent.size||g.difficulty.size||g.despite.size||g.effort.size);
  const countTable=functionalRows.length?fundingTable(['Area','Help given','Independent','Difficulty','Still difficult with help','Effort or fatigue'],functionalRows.map(g=>[g.name,String(g.assisted.size),String(g.independent.size),String(g.difficulty.size),String(g.despite.size),String(g.effort.size)])):'<p>No specific descriptions of these activities found in the notes.</p>';
  const periods=capacity.periods;
  const comparisonRows=periods?[...periods.rows.map(r=>[r.name,r.early,r.late]),...[
    ['Isolation or restricted contact',isolationObserved],['Concerns about isolation',isolationConcern]
  ].map(([label,ids])=>[label,periods.early.filter(n=>ids.has(n.id)).length,periods.late.filter(n=>ids.has(n.id)).length])].filter(r=>r[1]||r[2]):[];
  const changeRows=comparisonRows.map(r=>[r[0],r[1]+' of '+periods.early.length,r[2]+' of '+periods.late.length]);
  for(const t of helpTrends.slice(0,5))changeRows.push([t.label,t.early.count+' of '+t.early.total,t.later.count+' of '+t.later.total]);
  const trendExamples=[];
  for(const t of helpTrends){
    const earlier=reviewExamples.select(t.early.entries),later=reviewExamples.select(t.later.entries);
    if(earlier&&later&&formNormal(earlier.wording)!==formNormal(later.wording)){
      trendExamples.push(reviewExamples.render(earlier,'Earlier, '+t.label),reviewExamples.render(later,'Later, '+t.label));break;
    }
  }
  const trend=changeRows.length?'<section class="pp-support-panel pp-story"><h2>Changes in my support needs</h2>'+(summary.length?summary.map(line=>'<p>'+escape(line)+'</p>').join(''):'<p>The recorded difficulties are shown for each period. The selected notes do not establish a clear change in support needs.</p>')+trendExamples.join('')+fundingTable(['Area','Earlier, '+earlierDates,'Later, '+laterDates],changeRows)+'<p>Fewer records of help or difficulty do not establish that less help was needed.</p></section>':'';
  const changeTable=capacity.changes.length?'<h3>Changes my workers noticed</h3>'+fundingTable(['Recorded change','Notes'],capacity.changes.map(g=>[g.label,String(g.entries.length)])):'';
  const therapy=examples=>'<section class="pp-support-panel pp-story"><h2>What I managed and what I found difficult</h2><p>Independent means workers recorded that I did something without help.</p>'+examples+countTable+changeTable+detail('See notes about changes and therapy gaps',capacity.changes.map(g=>({theme:g.label,entries:g.entries})))+'</section>';

  const needsExamples=[
    ...analysis.intensities.map(g=>reviewExamples.take(g.entries,g.theme)),
    ...analysis.inferredNeeds.filter(g=>g.later.length).slice(0,3).map(g=>reviewExamples.take(g.later,'Concern after shift, '+g.theme)),
    ...analysis.inferredNeeds.filter(g=>g.concerns.length).slice(0,3).map(g=>reviewExamples.take(g.concerns,'Concern, '+g.theme))
  ].filter(Boolean).join('');
  const domainExamples=capacity.groups.map(g=>reviewExamples.take([...g.despite.values(),...g.difficulty.values(),...g.effort.values(),...g.assisted.values(),...g.independent.values()],g.name)).filter(Boolean).join('');
  const changeExamples=capacity.changes.map(g=>reviewExamples.take(g.entries,g.label)).filter(Boolean).join('');
  const incidentExamples=otherFindings.map(g=>reviewExamples.take(g.entries,g.theme)).filter(Boolean).join('');
  const picks=[],usedExamples=new Set(),buckets=[];
  const key=e=>formNormal(e.wording);
  const choose=e=>{
    if(!e||picks.length>=3||usedExamples.has(key(e))||!reviewExamples.available(e))return;
    usedExamples.add(key(e));picks.push(e);
  };
  const bucket=(theme,entries)=>buckets.push({theme,entries:[...entries].filter(e=>specificWorkerExample(e.wording,e.note))});
  const physicalEntries=[...(movement?.observations||[]),...capacity.groups.filter(g=>g.name==='Mobility').flatMap(g=>[...g.despite.values(),...g.difficulty.values()])];
  bucket('Physical difficulty',physicalEntries);
  const isolationEntries=shifts.flatMap(note=>String(note.text||'').split(/\n+|(?<=[.!?])\s+/).map(wording=>({note,wording:wording.trim()})).filter(e=>isolation.test(e.wording)&&!negativeIsolation.test(e.wording)&&actualIsolation.test(e.wording)&&!possibleIsolation.test(e.wording)));
  bucket('Social isolation or restricted contact',isolationEntries);
  const socialConcerns=(social?.concerns||[]).filter(e=>isolation.test(e.wording));
  bucket('Concern about isolation',socialConcerns);
  if(therapyGap)bucket(therapyGap.label,therapyGap.entries);
  for(const g of analysis.findings.filter(g=>g.domain==='Safety'))bucket(g.theme,g.entries);
  for(const g of analysis.intensities)bucket(g.theme,g.entries);
  for(const g of capacity.groups)bucket(g.name+', difficulty despite help',g.despite.values());
  bucket('Concerns after the shift',analysis.inferredNeeds.flatMap(g=>g.later));
  for(const g of analysis.inferredNeeds)bucket(g.theme,g.observations);
  for(const g of capacity.changes)if(g!==therapyGap)bucket(g.label,g.entries);
  for(const g of additionalExamples)bucket(g.theme,g.entries);
  const typedEntries=shifts.flatMap(note=>workerEnteredPassages(note).map(wording=>({note,wording}))).filter(e=>specificWorkerExample(e.wording,e.note));
  for(const g of buckets.filter(g=>/^(?:Physical difficulty|Social isolation or restricted contact|Concern about isolation|Therapy gaps or interruptions recorded)$/.test(g.theme))){const e=strongestFunctionalEntry(g.entries.filter(e=>!usedExamples.has(key(e))&&reviewExamples.available(e)));if(e)choose({...e,theme:g.theme});}
  for(const g of buckets){
    const e=strongestFunctionalEntry(g.entries.filter(e=>!usedExamples.has(key(e))&&reviewExamples.available(e)));
    if(e)choose({...e,theme:g.theme});
  }
  for(const e of typedEntries.sort((a,b)=>functionalExcerptScore(b.wording)-functionalExcerptScore(a.wording)))choose({...e,theme:'Worker observation'});
  for(const e of analysis.examples)choose(e);
  const excerpts=picks.map(e=>'<article>'+reviewExamples.render(e,e.theme)+'</article>').join('');
  const gaps=analysis.gaps.length?fundingTable(['Wording to check','Notes'],analysis.gaps.map(g=>[g.theme,String(g.entries.length)]))+'<p>On '+escape([...new Set(analysis.gaps.flatMap(g=>g.entries.map(e=>dated(e.note))))].slice(0,5).join(', '))+(new Set(analysis.gaps.flatMap(g=>g.entries.map(e=>e.note.date))).size>5?' and other dates':'')+', the wording does not explain what happened or what help was needed.</p>':'';
  const detailHTML='<section class="pp-support-panel pp-story"><h2>Where my needs may not have been met</h2><p class="pp-funding-note">'+escape(explanation)+'</p>'+needsExamples+needs+detail('See all notes about these needs',analysis.inferredNeeds.map(g=>({theme:g.theme,entries:allEntries(g)})))+detail('See the notes about time, staffing and unfinished tasks',analysis.intensities)+'</section>'+therapy(domainExamples+changeExamples)+(picks.length?'<section class="pp-support-panel pp-story"><h2>Other specific examples from my shift notes</h2>'+excerpts+'</section>':'')+
  (table?'<section class="pp-support-panel pp-story"><h2>Other help and safety concerns</h2>'+incidentExamples+table+detail('See the notes about each difficulty',findings)+'</section>':'')+
  (gaps||analysis.missingDuration?'<section class="pp-support-panel pp-story"><h2>What the notes do not tell me</h2>'+gaps+(analysis.missingDuration?'<p>Shift length was missing from '+escape(String(analysis.missingDuration))+' of '+escape(String(shifts.length))+' notes.</p>':'')+detail('See the complete notes',analysis.gaps)+'</section>':'');
  return {trend,detailHTML};
}

function monthlyWorkerNarrative(shifts,goalEvidence,reviewExamples){
  const grouped=new Map();
  for(const n of shifts){const key=n.date.slice(0,7);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(n);}
  const join=items=>items.length<2?items.join(''):items.slice(0,-1).join(', ')+' and '+items.at(-1);
  const compact=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',timeZone:'UTC'});
  const shortDate=d=>compact.format(new Date(d+'T12:00Z'));
  const monthLabel=new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'});
  const goalNames={'Daily activities':'managing daily activities safely','Home':'keeping my home safe and stable','Physical health':'maintaining my physical function and health','Communication':'communicating and being understood','Emotional wellbeing':'looking after my emotional wellbeing','Relationships and community':'maintaining social connection','Professional and creative pursuits':'taking part in work and creative activities'};
  const outcomeNames={'Safety and self care':'manage self care more safely','Domestic tasks and meals':'manage household tasks and meals with less physical strain','Communicating':'communicate and be understood with less effort','Connection':'stay connected and participate in the community','Appointments':'access appointments and take part in work and social life','Autonomy':'retain control of decisions','Professional and creative pursuits':'preserve energy for work and creative activities'};
  const sections=[];
  let previous=null;
  const labelForMonth=key=>monthLabel.format(new Date(key+'-01T12:00Z'));
  const ratingMeasure=(notes,key)=>{
    const rated=new Set(),worse=new Set();
    for(const n of notes){
      const rating=workerRating(n,key);
      if(rating){rated.add(n.date);if(rating==='Worse or a challenge')worse.add(n.date);}
    }
    return {count:worse.size,total:rated.size,unit:'rated days'};
  };
  const measure=(count,total,entries=[])=>({count,total,unit:'notes',entries:[...entries]});
  const differences=(prior,current)=>{
    const changed=[];
    for(const [label,after] of Object.entries(current.measures)){
      const before=prior.measures[label];
      if(!before||before.total<3||after.total<3||before.count+after.count<2)continue;
      const shift=after.count/after.total-before.count/before.total;
      const unit=after.unit==='rated days'?'days with a recorded rating':after.unit==='support days'?'recorded support days':'shift notes';
      if(Math.abs(shift)>=0.15)changed.push({label,shift,text:'My workers recorded '+label.toLowerCase()+' in a '+(shift>0?'larger':'smaller')+' share of '+unit+' in '+labelForMonth(current.month)+' than in '+labelForMonth(prior.month)+'.'});

    }
    // Lead with physical function and social isolation, then the largest
    // changes in other recorded difficulties. Never infer clinical decline.
    const importance=t=>/^(?:Help needed with|Support time|Task or support|Activity cancelled|Shift or task|Recorded 1:1)/.test(t.label)?4:/^(?:Mobility difficulty|Isolation or restricted contact|Concern about isolation)$/.test(t.label)?3:/^(?:Help recorded with|Difficulty even with help)/.test(t.label)?2:/^(?:Pain|Fatigue|Therapy gaps)/.test(t.label)?1:0;
    const ranked=changed.filter(t=>!t.label.startsWith('Help recorded with ')||!changed.some(other=>other.label===t.label.replace('Help recorded','Help needed')&&prior.measures[other.label].count===prior.measures[t.label].count&&current.measures[other.label].count===current.measures[t.label].count)).sort((a,b)=>importance(b)-importance(a)||Math.abs(b.shift)-Math.abs(a.shift));
    const leading=ranked.slice(0,3);
    const supportChange=ranked.find(t=>/^(?:Help (?:needed|recorded) with|Difficulty even with help|Support time|Task or support|Activity cancelled|Shift or task|Recorded 1:1)/.test(t.label));
    if(supportChange&&!leading.includes(supportChange))leading.push(supportChange);
    const therapy=ranked.find(t=>t.label==='Therapy gaps or interruptions');
    if(therapy&&!leading.includes(therapy))leading.push(therapy);
    const lines=leading.map(t=>t.text);
    const evidence=[];
    for(const trend of leading){
      const before=reviewExamples.select(prior.measures[trend.label].entries||[])||strongestFunctionalEntry(prior.measures[trend.label].entries||[]);
      const after=reviewExamples.select(current.measures[trend.label].entries||[]);
      if(before&&after&&formNormal(before.wording)!==formNormal(after.wording)){
        evidence.push(reviewExamples.comparison(before,'Earlier, '+trend.label),reviewExamples.render(after,'Later, '+trend.label));
        break;
      }
    }

    if(supportChange&&!evidence.some(v=>v.includes(escape(supportChange.label)))){
      const earlier=reviewExamples.select(prior.measures[supportChange.label].entries||[])||strongestFunctionalEntry(prior.measures[supportChange.label].entries||[]);
      const later=reviewExamples.select(current.measures[supportChange.label].entries||[]);
      if(earlier&&later)evidence.push(reviewExamples.comparison(earlier,'Earlier, '+supportChange.label),reviewExamples.render(later,'Later, '+supportChange.label));
      else if(later)evidence.push(reviewExamples.render(later,'Later, '+supportChange.label));
    }
    if(prior.longest&&current.longest&&prior.longest!==current.longest)lines.push('The longest period of consecutive recorded support days was '+(current.longest>prior.longest?'longer':'shorter')+' than in '+labelForMonth(prior.month)+', from '+plural(prior.longest,'day')+' to '+plural(current.longest,'day')+'.');
    return {lines,evidence};
  };
  for(const [month,notes] of [...grouped].sort((a,b)=>a[0].localeCompare(b[0]))){
    const dates=[...new Set(notes.map(n=>n.date))].sort(),runs=[];
    for(const date of dates){
      const last=runs.at(-1);
      if(last&&Date.parse(date+'T00:00Z')-Date.parse(last.at(-1)+'T00:00Z')===86400000)last.push(date);
      else runs.push([date]);
    }
    const consecutive=runs.filter(r=>r.length>=2),longest=[...consecutive].sort((a,b)=>b.length-a.length)[0];
    const moodDays=new Set(notes.filter(n=>workerRating(n,'mood')==='Worse or a challenge').map(n=>n.date));
    const timed=notes.filter(hasDuration);
    const continuity='I had recorded support on '+plural(dates.length,'day')+'.'+(timed.length?' Recorded shift time was '+duration(timed.reduce((total,n)=>total+n.minutes,0))+(timed.length<notes.length?', excluding shifts without a recorded length.':'.'):'')+(consecutive.length?' This included '+plural(consecutive.length,'period')+' of support on consecutive days. The longest was '+plural(longest.length,'day')+', from '+shortDate(longest[0])+' to '+shortDate(longest.at(-1))+'.':'')+(moodDays.size?' Mood was recorded as worse than usual or a challenge on '+plural(moodDays.size,'support day')+'.':'');
    const ids=new Set(notes.map(n=>n.id)),goals=goalEvidence.filter(e=>ids.has(e.note.id));
    const rankedGoals=Object.keys(goalNames).map(label=>({label,count:new Set(goals.filter(e=>e.recorded.includes(label)).map(e=>e.note.id)).size})).filter(g=>g.count).sort((a,b)=>b.count-a.count);
    const rankedOutcomes=Object.keys(outcomeNames).map(label=>({label,count:goals.filter(e=>e.enabled.has(label)).length})).filter(g=>g.count).sort((a,b)=>b.count-a.count);
    const outOfHouseDays=new Set(notes.filter(n=>String(n.text||'').split(/\n+|(?<=[.!?])\s+/).some(v=>/\b(?:Georgia (?:went out|left the house|went to (?:the shops|a café|the cafe|the supermarket)|attended (?:the |an? )?appointment)|we (?:went out|went to (?:the shops|the supermarket|a café|the cafe)|walked to)|I (?:accompanied|drove|took) Georgia to)\b/i.test(v)&&!/\b(?:without (?:help|support|assistance)|could have|might have|would have|did not|could not|unable to|cancelled|canceled)\b/i.test(v))).map(n=>n.date));
    const evidence=workerFunctionalEvidence(notes),capacity=workerCapacityEvidence(notes);
    const allPassages=approvedPassages(notes);
    const themes=evidence.inferredNeeds.filter(g=>g.observations.length).sort((a,b)=>b.observations.length-a.observations.length);
    const physical=themes.filter(g=>['Safe movement, transfers and positioning','Managing fatigue, pain and recovery'].includes(g.theme));
    const monthlyIsolation=workerIsolationEvidence(notes);
    const isolation=allPassages.filter(e=>monthlyIsolation.actualIsolation.test(e.wording)&&!monthlyIsolation.possibleIsolation.test(e.wording)&&!monthlyIsolation.negativeIsolation.test(e.wording));
    const other=themes.filter(g=>!physical.includes(g)).slice(0,2);
    const mobility=capacity.groups.find(g=>g.name==='Mobility');
    const difficultyText=[physical.length?'Workers described difficulties or help with '+join(physical.map(g=>g.theme.toLowerCase()))+'.':'',mobility?.despite.size?'Mobility was difficult even with help.':'',isolation.length?'Workers described isolation or restricted social contact.':'',other.length?'Other areas where difficulty or help was recorded included '+join(other.map(g=>g.theme.toLowerCase()))+'.':''].filter(Boolean).join(' ');
    const riskCounts=riskThemes.map(([label,pattern])=>({label,count:notes.filter(n=>workerRiskPassages(n).risk.some(v=>pattern.test(v))).length})).filter(g=>g.count).sort((a,b)=>b.count-a.count);
    const laterCounts=laterThemes.map(([label,pattern])=>({label,count:notes.filter(n=>workerRiskPassages(n).later.some(v=>pattern.test(v))).length})).filter(g=>g.count).sort((a,b)=>b.count-a.count);
    const approvedCapacity=workerCapacityEvidence(notes),approvedMobility=approvedCapacity.groups.find(g=>g.name==='Mobility');
    const {isolationObserved,isolationConcern,actualIsolation,possibleIsolation,negativeIsolation}=workerIsolationEvidence(notes);
    const isolationEntries=allPassages.filter(e=>actualIsolation.test(e.wording)&&!possibleIsolation.test(e.wording)&&!negativeIsolation.test(e.wording));
    const concernEntries=evidence.inferredNeeds.flatMap(g=>g.concerns).filter(e=>/\b(?:isolat\w*|no social contact|social withdrawal)\b/i.test(e.wording));
    const current={month,longest:longest?.length||1,measures:{
      ...supportNeedMeasures(notes,capacity,evidence),
      'Mobility difficulty':measure(approvedMobility?.difficulty.size||0,notes.length,approvedMobility?.difficulty.values()||[]),
      'Isolation or restricted contact':measure(isolationObserved.size,notes.length,isolationEntries),
      'Concern about isolation':measure(isolationConcern.size,notes.length,concernEntries),
      'Pain worse than usual or a challenge':ratingMeasure(notes,'pain'),
      'Fatigue or low energy worse than usual or a challenge':ratingMeasure(notes,'energy'),
      'Mood worse than usual or a challenge':ratingMeasure(notes,'mood'),
      'Therapy gaps or interruptions':measure(approvedCapacity.changes.find(g=>g.label==='Therapy gaps or interruptions recorded')?.entries.length||0,notes.length,approvedCapacity.changes.find(g=>g.label==='Therapy gaps or interruptions recorded')?.entries||[]),
      'Difficulty even with support':measure(new Set(approvedCapacity.groups.flatMap(g=>[...g.despite.keys()])).size,notes.length,approvedCapacity.groups.flatMap(g=>[...g.despite.values()])),
      'Getting out of the house':{count:outOfHouseDays.size,total:dates.length,unit:'support days'}
    }};
    current.descriptions={goals:rankedGoals.slice(0,2).map(g=>g.label).sort().join('|'),outcomes:rankedOutcomes.slice(0,3).map(g=>g.label).sort().join('|'),difficulty:[...physical.map(g=>g.theme),...other.map(g=>g.theme),mobility?.despite.size?'mobility despite help':'',isolation.length?'isolation':''].filter(Boolean).sort().join('|'),risk:riskCounts.slice(0,2).map(g=>g.label).sort().join('|'),later:laterCounts.slice(0,2).map(g=>g.label).sort().join('|')};
    const newDescription=key=>!previous||current.descriptions[key]!==previous.descriptions[key];
    const distinctGoalText=[newDescription('outcomes')&&rankedOutcomes.length?'My workers recorded that support helped me '+join(rankedOutcomes.slice(0,3).map(g=>outcomeNames[g.label]))+'.':'',outOfHouseDays.size?'I got out of the house on '+plural(outOfHouseDays.size,'day')+'.':'',newDescription('goals')&&rankedGoals.length?'The main goals recorded were '+join(rankedGoals.slice(0,2).map(g=>goalNames[g.label]))+'.':''].filter(Boolean).join(' ');
    const distinctRiskText=[newDescription('risk')&&riskCounts.length?'My workers most often raised concerns about '+join(riskCounts.slice(0,2).map(g=>g.label.toLowerCase()))+' without support.':'',newDescription('later')&&laterCounts.length?'After shifts, they were most often concerned about '+join(laterCounts.slice(0,2).map(g=>g.label.toLowerCase()))+'.':''].filter(Boolean).join(' ');
    const {lines:changeLines,evidence:comparisonExamples}=previous?differences(previous,current):{lines:[],evidence:[]};
    const directLabels=capacity.changes.filter(g=>g.label!=='Therapy gaps or interruptions recorded').map(g=>g.label);
    current.directLabels=directLabels;
    const directlyRecorded=directLabels.filter(label=>!previous?.directLabels?.includes(label)).map(label=>label.replace(/ recorded$/,'').toLowerCase());
    if(directlyRecorded.length)changeLines.push('In the notes for '+labelForMonth(month)+', workers also described '+join(directlyRecorded)+'.');
    const goalById=new Map(goals.map(g=>[g.note.id,g]));
    const outcomeEntries=allPassages.filter(e=>goalById.get(e.note.id)?.categories.some(label=>taskGoalLinks.some(([pattern,labels])=>labels.includes(label)&&pattern.test(e.wording)))&&/\b(?:completed|managed|finished|attended|went|walked|drove|accompanied|prepared|cooked|helped|assisted|supported)\b/i.test(e.wording)&&!/\b(?:could have|would have|might have|without support|without help|could not|unable to|cancelled|canceled|did not)\b/i.test(e.wording));
    const difficultyEntries=[...physical.flatMap(g=>g.observations),...isolationEntries,...other.flatMap(g=>g.observations),...capacity.groups.flatMap(g=>[...g.despite.values(),...g.difficulty.values()])];
    const risksEntries=evidence.inferredNeeds.flatMap(g=>[...g.later,...g.concerns]);
    const therapyChanges=capacity.changes.find(g=>g.label==='Therapy gaps or interruptions recorded');
    const examplesForChanges=comparisonExamples.join('')+reviewExamples.take(therapyChanges?.entries||[],'Therapy')+(comparisonExamples.length||therapyChanges?'':reviewExamples.take(capacity.changes.flatMap(g=>g.entries)));
    const physicalExample=reviewExamples.take(difficultyEntries);
    const socialExample=reviewExamples.take(isolationEntries);
    const paragraphs=[
      ['Support continuity',continuity,''],
      ['Goals',distinctGoalText,reviewExamples.take(outcomeEntries)],
      ['Physical function and daily needs',newDescription('difficulty')?difficultyText:'',physicalExample+socialExample],
      ['Risks',distinctRiskText,reviewExamples.take(risksEntries)],
      ['Support time and safety', '',reviewExamples.take(evidence.intensities.flatMap(g=>g.entries))||reviewExamples.take(evidence.findings.filter(g=>g.domain==='Safety').flatMap(g=>g.entries))],
      [(previous?'Changes compared with '+labelForMonth(previous.month):'Changes recorded'),changeLines.join(' '),examplesForChanges]
    ].filter(([,value,examples])=>value||examples);
    previous=current;
    sections.push('<article><h2>'+escape(monthLabel.format(new Date(month+'-01T12:00Z')))+'</h2>'+paragraphs.map(([label,value,examples])=>'<h3>'+escape(label)+'</h3>'+(value?'<p>'+escape(value)+'</p>':'')+examples).join('')+'</article>');
  }
  return sections.length?'<section class="pp-support-panel pp-story"><h2>Monthly summary</h2>'+sections.join('')+'</section>':'';
}
// Summarise the selected records, not the calendar or an assumed baseline.
function workerOpeningSummary(shifts,months,goalEvidence,reviewExamples,riskGroups,laterGroups){
  if(!shifts.length)return '';
  const join=items=>items.length<2?items.join(''):items.slice(0,-1).join(', ')+' and '+items.at(-1);
  const dates=shifts.map(n=>n.date).sort(),timed=shifts.filter(hasDuration),minutes=timed.reduce((sum,n)=>sum+n.minutes,0);
  const opening=(dates[0]===dates.at(-1)?'On '+dayLabel(dates[0]):'Between '+dayLabel(dates[0])+' and '+dayLabel(dates.at(-1)))+', my support workers recorded '+plural(shifts.length,'shift')+(timed.length?', totalling '+(minutes>=600&&minutes%60?'approximately '+Math.round(minutes/60)+' hours':duration(minutes))+' of recorded support'+(timed.length<shifts.length?' across '+plural(timed.length,'shift')+' with a recorded duration':''):'')+'.';
  const capacity=workerCapacityEvidence(shifts);
  const actual=approvedPassages(shifts).filter(e=>!workerRiskPassages(e.note).risk.includes(e.wording)&&!workerRiskPassages(e.note).later.includes(e.wording)&&!/\b(?:without (?:support|help|assistance)|could have|would have|might have|at risk of|was (?:worried|concerned))\b/i.test(e.wording));
  const help=/\b(?:helped|assisted|supported|prompted|reminded|guided|provided|needed|required|with (?:help|assistance|support))\b/i;
  const taskRules=[
    ['household tasks',/\b(?:household|domestic|laundry|cleaning|dishes|chores|tidying|meal preparation)\b/i],
    ['eating and drinking',/\b(?:eat(?:ing)?|drink(?:ing)?|mealtimes?|swallowing|meals?)\b/i],
    ['self care',/\b(?:self[- ]care|personal care|dressing|shower(?:ing)?|toilet(?:ing)?)\b/i],
    ['communication',/\b(?:communicat\w*|being understood|meaning across|point across)\b/i],
    ['planning and daily routines',/\b(?:planning|thinking|organis\w*|routine|admin(?:istration)?|remembering)\b/i],
    ['movement and transfers',/\b(?:movement|walking|standing|balance|transfers?|wheelchair)\b/i],
    ['getting out and seeing other people',/\b(?:outings?|social connection|community activities|appointments?|colleagues?|friends?)\b/i]
  ];
  const distinct=entries=>new Set(entries.map(e=>e.note.id)).size;
  const recurring=taskRules.map(([label,pattern])=>({label,count:distinct(actual.filter(e=>help.test(e.wording)&&pattern.test(e.wording)&&!/\b(?:no (?:help|support|assistance)|did not need|did not require)\b/i.test(e.wording)))})).filter(e=>e.count>=2).sort((a,b)=>b.count-a.count);
  const observedRules=[
    ['physical exhaustion or fatigue',/\b(?:fatigue|exhaust\w*|low energy|stamina)\b/i],
    ['pain or physical strain',/\b(?:pain|strain|physical effort)\b/i],
    ['difficulties with thinking and planning',/\b(?:difficult\w*|struggl\w*|more effort|harder)\b[^.!?]{0,80}\b(?:thinking|planning|cognition|remembering)\b|\b(?:thinking|planning|cognition|remembering)\b[^.!?]{0,80}\b(?:difficult\w*|harder|struggl\w*)\b/i],
    ['difficulty moving or transferring',/\b(?:difficult\w*|struggl\w*|unable|could not)\b[^.!?]{0,80}\b(?:walk\w*|stand\w*|transfer\w*|movement)\b/i]
  ];
  const observations=observedRules.filter(([,pattern])=>distinct(actual.filter(e=>pattern.test(e.wording)&&!/\b(?:no (?:pain|fatigue|difficulty)|without (?:pain|difficulty)|less (?:pain|strain|fatigue)|improved)\b/i.test(e.wording)))>=2).map(([label])=>label);
  const tasks=[recurring.length?'Recurring support needs included assistance with '+join(recurring.slice(0,6).map(e=>e.label))+'.':'',observations.length?'Workers repeatedly recorded '+join(observations)+'.':''].filter(Boolean).join(' ');
  const monthLabel=m=>new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T12:00Z'));
  const measures=months.filter(m=>m.notes.length).map(m=>{
    const rated=m.notes.filter(n=>workerFactors.some(([key])=>workerRating(n,key)));
    const worse=rated.filter(n=>workerFactors.some(([key])=>workerRating(n,key)==='Worse or a challenge'));
    return {...m,rated:rated.length,worse:worse.length};
  });
  const pairs=measures.slice(1).map((after,i)=>({before:measures[i],after})).filter(({before,after})=>before.rated>=3&&after.rated>=3&&before.worse+after.worse>=2).map(p=>({...p,delta:p.after.worse/p.after.rated-p.before.worse/p.before.rated})).filter(p=>Math.abs(p.delta)>=0.1).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
  const pair=pairs.find(p=>p.delta>0)||pairs[0];
  const ratingPhrase=(m,withMonth=true)=>m.worse+' of '+m.rated+' '+(m.rated===m.notes.length?'shift notes':'notes with a recorded wellbeing rating')+(withMonth?' in '+monthLabel(m.month):'');
  const changes=[];
  if(pair)changes.push('Reports of at least one wellbeing area being worse than usual or a challenge were more frequent in '+monthLabel((pair.delta>0?pair.after:pair.before).month)+', appearing in '+(pair.delta>0?ratingPhrase(pair.after,false)+' compared with '+ratingPhrase(pair.before):ratingPhrase(pair.before,false)+' compared with '+ratingPhrase(pair.after))+'.');
  const subsequent=pair?shifts.filter(n=>n.date.slice(0,7)>pair.after.month):shifts;
  const laterCapacity=workerCapacityEvidence(subsequent);
  const improved=laterCapacity.changes.some(g=>g.label==='Improvement recorded'),continued=laterCapacity.groups.some(g=>g.difficulty.size||g.despite.size);
  if(improved&&continued)changes.push((pair?'Later records':'The records')+' describe improvements as well as continued difficulties.');
  else if(pair&&continued)changes.push('Later records continued to describe difficulties.');
  if(capacity.groups.some(g=>g.despite.size))changes.push('Workers also recorded difficulties that continued even with assistance.');
  const isolation=workerIsolationEvidence(shifts),social=[];
  if(isolation.isolationObserved.size)social.push('Workers recorded periods of isolation or restricted contact with other people.');
  if(isolation.isolationConcern.size)social.push('Workers also raised concerns about isolation without support.');
  const recordedIsolation=actual.filter(e=>isolation.actualIsolation.test(e.wording)&&!isolation.possibleIsolation.test(e.wording)&&!isolation.negativeIsolation.test(e.wording));
  const isolationExample=reviewExamples.take(recordedIsolation);
  // Paid worker contact is not treated as informal contact. Only explicit
  // meetings, conversations or visits with friends, family or colleagues qualify.
  const socialOutcome=actual.filter(e=>/\b(?:met|was able to meet|went to meet|spoke|talked|visited|caught up|had (?:a |an )?(?:conversation|meeting))\b[^.!?]{0,85}\b(?:colleagues?|friends?|family|neighbou?rs?)\b/i.test(e.wording)&&!/\b(?:could not|unable|did not|cancelled|canceled|planned to|hoped to|wanted to|would like to)\b/i.test(e.wording));
  const specificSocial=reviewExamples.take(socialOutcome,'');
  const goalById=new Map(goalEvidence.map(e=>[e.note.id,e]));
  const completed=actual.filter(e=>/\b(?:completed|managed|finished|attended|was able to|went to|walked to|cooked|prepared|communicated)\b/i.test(e.wording)&&!/\b(?:could not|unable|did not|cancelled|canceled|left unfinished|not completed)\b/i.test(e.wording)&&goalById.get(e.note.id)?.categories.length);
  const achieved=[specificSocial];
  for(const [,pattern] of taskRules){if(achieved.filter(Boolean).length>=3)break;const example=reviewExamples.take(completed.filter(e=>pattern.test(e.wording)));if(example)achieved.push(example);}
  const riskNames=riskGroups.filter(g=>g.notes.size>=2&&g.pattern).sort((a,b)=>b.notes.size-a.notes.size).slice(0,5).map(g=>g.label.toLowerCase());
  const laterNames=laterGroups.filter(g=>g.notes.size>=2&&g.pattern).sort((a,b)=>b.notes.size-a.notes.size).slice(0,3).map(g=>g.label.toLowerCase());
  const risks=[riskNames.length?'Without support, workers repeatedly identified risks relating to '+join(riskNames)+'.':'',laterNames.length?'After shifts, they raised recurring concerns about '+join(laterNames)+'.':''].filter(Boolean).join(' ');
  const paragraphs=[opening,tasks,changes.join(' '),social.join(' ')].filter(Boolean);
  return '<section class="pp-support-panel pp-story"><h2>Summary of my support needs</h2>'+paragraphs.map(p=>'<p>'+escape(p)+'</p>').join('')+isolationExample+(risks?'<p>'+escape(risks)+'</p>':'')+(achieved.some(Boolean)?'<h3>What was achieved</h3>'+achieved.join(''):'')+'</section>';
}
function workerDashboard(selection,year,printable=false,today=null){
  const shifts=selection.shifts,timed=shifts.filter(hasDuration),dates=new Set(shifts.map(n=>n.date));
  const stats=[['Support notes',shifts.length],['Dates covered',dates.size],['Recorded shift time',timed.length?duration(timed.reduce((a,n)=>a+n.minutes,0)):'Not recorded'],['Support workers',new Set(shifts.map(n=>n.worker).filter(hasText)).size]];
  const {start,end}=reviewPlanRange(year,today);
  const months=Array.from({length:13},(_,i)=>{
    const month=new Date(Date.UTC(Number(year),7+i,1)).toISOString().slice(0,7);
    const notes=shifts.filter(n=>n.date.startsWith(month)&&n.date>=start&&n.date<=end),known=notes.filter(hasDuration);
    const lastDay=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
    const first=month===start.slice(0,7)?Number(start.slice(8)):1;
    const last=month===end.slice(0,7)?Number(end.slice(8)):lastDay;
    const shortMonth=new Intl.DateTimeFormat('en-AU',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00Z'));
    const label=first!==1||last!==lastDay?first+' to '+last+' '+shortMonth:periodName(month);
    return {month,label,notes,minutes:known.reduce((a,n)=>a+n.minutes,0),known:known.length};
  }).filter(m=>m.month<=end.slice(0,7));
  const ratingStates=['Better','Usual','Worse or a challenge'];
  const ratingRows=workerFactors.map(([key])=>ratingStates.map(v=>shifts.filter(n=>workerRating(n,key)===v).length));
  const wellbeing=workerBars('Wellbeing',workerFactors.map(([,label],i)=>label+' ('+ratingRows[i].reduce((a,b)=>a+b,0)+' of '+shifts.length+')'),ratingStates,ratingRows,'Only recorded answers are counted.',printable,shifts.length,true);
  const currentGoals=workerFormChoices('goals').map(([label])=>label);
  const goalEvidence=shifts.map(note=>{
    const evidence=goalCategoriesForWorker(note),enabled=enabledAnswersForWorker(note);
    const recorded=evidence.categories.filter(c=>currentGoals.includes(c));
    const derived=recorded.length?[]:derivedWorkerGoals(note,enabled,currentGoals);
    const categories=[...new Set([...recorded,...derived])];
    return {note,...evidence,categories,recorded,derived,enabled,outcomes:goalOutcomesForWorker(categories,enabled)};
  });
  const customGoals=goalEvidence.filter(e=>e.passages.length&&!e.categories.length);
  const goalLabels=currentGoals.concat(customGoals.length?['Other recorded goals']:[]);
  const goalRows=currentGoals.map(label=>{
    const linked=goalEvidence.filter(e=>e.categories.includes(label));
    const outcomes=linked.filter(e=>e.outcomes.has(label)).length;
    return [outcomes,linked.length-outcomes];
  }).concat(customGoals.length?[[0,customGoals.length]]:[]);
  const goals=workerBars('Goals and recorded outcomes',goalLabels,['Outcome recorded','Goal only'],goalRows,'Some goals are linked to tasks described in the notes. An outcome does not mean the whole goal was achieved.',printable,shifts.length);
  const enabledChoices=workerFormChoices('enabled');
  const enabledChart=workerBars('What support enabled',enabledChoices.map(([label])=>label),['Shift notes'],enabledChoices.map(([label])=>[goalEvidence.filter(e=>e.enabled.has(label)).length]),'',printable,shifts.length);
  const hours=workerBars('Support hours',months.map(m=>m.label),['Hours'],months.map(m=>[m.known?Number((m.minutes/60).toFixed(2)):null]),'',printable);
  const categories=workerBars('Support breakdown',workerCategories,['Shift notes with evidence'],workerCategories.map(c=>[shifts.filter(n=>workerTags(n).has(c)).length]),'',printable,shifts.length);
  const ref=n=>anchor('source-shift-'+n.id,shiftLabel(n),printable);
  const outcomeExamples=currentGoals.map(theme=>({theme,entries:goalEvidence.flatMap(e=>[...(e.outcomes.get(theme)||[])].map(wording=>({note:e.note,wording})))}));
  const compact=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const dated=n=>compact.format(new Date(n.date+'T12:00Z'));
  const groupEvidence=(themes,passages,other=false)=>{
    const groups=themes.map(([label,pattern])=>({label,pattern,notes:new Map()}));
    if(other)groups.push({label:'Other recorded concerns',pattern:null,notes:new Map()});
    for(const n of shifts)for(const wording of passages(n)){
      const matched=groups.filter(g=>g.pattern?.test(wording));
      for(const g of matched.length?matched:other?[groups.at(-1)]:[]){
        const values=g.notes.get(n.id)||{note:n,wording:new Set()};
        values.wording.add(wording);g.notes.set(n.id,values);
      }
    }
    return groups.filter(g=>g.notes.size);
  };
  const renderGroups=(title,description,groups,participantContext="")=>{
    const rows=groups.map(g=>[g.label,String(g.notes.size)]);
    const sources=!printable&&groups.length?'<details class="pp-worker-data"><summary>View source notes by concern</summary>'+groups.map(g=>'<article><h3>'+escape(g.label)+'</h3><p class="pp-support-links">'+[...g.notes.values()].map(e=>ref(e.note)).join(', ')+'</p></article>').join('')+'</details>':'';
    return '<section class="pp-support-panel pp-story"><h2>'+escape(title)+'</h2>'+(participantContext?'<p>'+escape(participantContext)+'</p>':'')+(description?'<p class="pp-funding-note">'+escape(description)+'</p>':'')+(rows.length?fundingTable(['Area','Notes'],rows)+sources:'')+'</section>';
  };
  const physicalGroups=groupEvidence(physicalThemes,observedPhysicalPassages);
  const riskGroups=groupEvidence(riskThemes,n=>workerRiskPassages(n).risk,true);
  const laterGroups=groupEvidence(laterThemes,n=>workerRiskPassages(n).later,true);
  const asExamples=(groups,prefix='')=>groups.map(g=>({theme:prefix+g.label,entries:[...g.notes.values()].flatMap(e=>[...e.wording].map(wording=>({note:e.note,wording})))}));
  const reviewExamples=reviewExampleRenderer(dated,ref,printable);
  const openingSummary=workerOpeningSummary(shifts,months,goalEvidence,reviewExamples,riskGroups,laterGroups);
  const monthlyNarrative=monthlyWorkerNarrative(shifts,goalEvidence,reviewExamples);
  const functionalEvidence=workerFunctionalEvidenceHTML(shifts,printable,ref,dated,[...asExamples(physicalGroups),...asExamples(laterGroups,'Concern after shift, '),...asExamples(riskGroups,'Anticipated risk, '),...outcomeExamples],reviewExamples);
  const physical=renderGroups('Physical function',String(year)==='2026'?'':'Therapy mentions are not a count of sessions.',physicalGroups,String(year)==='2026'?'As at 20 December 2026, I have not been receiving regular physiotherapy or neurophysiotherapy. References to these therapies in my shift notes do not mean I have been receiving either regularly.':'');
  const risks=renderGroups('Risks without support','Anticipated risks, not actual incidents.',riskGroups);
  const later=renderGroups('Concerns after the shift','',laterGroups);
  const concernDetails=printable?'':'<details class="pp-worker-data pp-worker-wide"><summary>Detailed risk and after shift counts</summary>'+risks+later+'</details>';
  const tracker='<section class="pp-support-panel"><h2>Yearly tracker</h2>'+fundingTable(['Month','Shift notes','Recorded hours'],months.map(m=>[m.label,String(m.notes.length),m.known?duration(m.minutes):'Not recorded']))+'</section>';
  const statsHTML=printable?'':'<div class="pp-support-stats">'+stats.map(([label,value])=>'<div class="pp-support-stat"><span>'+escape(label)+'</span><strong>'+escape(value)+'</strong></div>').join('')+'</div>';
  const unlinked=goalEvidence.filter(e=>!e.passages.length&&!e.categories.length);
  const inspection=!printable&&unlinked.length?'<details class="pp-worker-data"><summary>'+escape(plural(unlinked.length,'note')+' without an identified goal link')+'</summary><p>Check the original wording of these notes.</p><p class="pp-support-links">'+unlinked.map(e=>ref(e.note)).join(', ')+'</p></details>':'';
  return statsHTML+inspection+(printable?shiftNoteIntroductionHTML():'')+'<div class="pp-worker-review-grid"><div class="pp-worker-wide">'+openingSummary+functionalEvidence.trend+monthlyNarrative+functionalEvidence.detailHTML+'</div><div class="pp-worker-wide">'+physical+'</div>'+concernDetails+wellbeing+goals+enabledChart+categories+hours+(printable?'':'<div class="pp-worker-wide">'+tracker+'</div>')+'</div>';
}
const shiftNoteIntroduction = [
  "These shift notes are partially auto-generated from information recorded by my support workers about individual shifts, using the attached form. As part of this process, workers need to write their own observations, review and approve their complete notes. They can edit their notes and what support they relate to before or after they submit them, but the original submission timestamps can't be changed.",
  "I created this system because I was finding that shift notes didn't always provide a complete or accurate account of what had occurred, or the nature and extent of the support provided. The form has evolved in response to feedback from workers about gaps and information they were consistently having to enter manually.",
];
function shiftNoteIntroductionHTML(){return shiftNoteIntroduction.map(text=>'<p class="report-introduction">'+escape(text)+'</p>').join('');}
function workerPackHTML(props){
  const selection=selectedEvidence(props),shown=packCandidates(props).shifts,selectedCount=shown.filter(n=>props.selectedShifts?.has(n.id)).length;
  const year=props.packYear||reviewPlanYear(props.today);
  return '<section class="pp-pack" aria-labelledby="pp-title"><header class="pp-head"><h2 id="pp-title" tabindex="-1">Review pack</h2><div class="pp-head-actions"><button type="button" class="button primary" data-personal="pack-download"'+(selection.total&&!props.exporting?'':' disabled')+'>'+(props.exporting?'Preparing PDF':'Download combined PDF')+'</button></div><p class="pp-export-status" data-pack-export-status role="status"></p><p>'+escape(selection.dates.length?'Selected notes: '+dateRange(selection.dates):'No support notes selected for this review period')+'</p></header><details class="pp-picker" data-pr-detail="note-introduction"'+(props.openPanels?.has('note-introduction')?' open':'')+'><summary>How the notes are generated</summary>'+shiftNoteIntroductionHTML()+'</details><div class="pp-support-dashboard">'+workerDashboard(selection,year,false,props.today)+'</div><details class="pp-picker pp-choose" data-pr-detail="evidence"'+(props.evidenceOpen?' open':'')+'><summary id="pp-choose-title">Evidence included, '+selection.total+'</summary><div class="pp-filters"><label>Search<input type="search" data-personal="pack-search" value="'+escape(props.packQuery||'')+'" placeholder="Date, worker or note"></label><label>Source<select data-personal="pack-filter"><option value="all"'+(props.packFilter!=='selected'?' selected':'')+'>All support notes</option><option value="selected"'+(props.packFilter==='selected'?' selected':'')+'>Included evidence</option></select></label></div><div class="pp-bulk"><span>'+selectedCount+' of '+shown.length+' selected here</span><button type="button" class="button" data-personal="pack-select-shown">Select shown</button><button type="button" class="button" data-personal="pack-remove-shown">Remove shown</button><button type="button" class="button" data-personal="pack-clear">Clear selection</button><button type="button" class="button" data-personal="pack-select-all">Include all evidence</button></div><div class="pp-picker-columns">'+(shown.length?'<div class="pp-picker-group"><ul>'+shown.map(n=>shiftCandidate(n,props.selectedShifts?.has(n.id))).join('')+'</ul></div>':'<p class="pp-empty">No matching support notes.</p>')+'</div></details><details class="pp-preview" data-pr-detail="appendix"'+(props.appendixOpen?' open':'')+'><summary id="pp-evidence-title">Original support notes</summary>'+selection.shifts.map(n=>workerEvidence(n,false)).join('')+'</details></section>';
}

export function packHTML(props) {
  if(props.workerOnly)return workerPackHTML(props);
  const selection=selectedEvidence(props),shown=packCandidates(props),{days,records,shifts}=shown,totalShown=days.length+records.length+shifts.length;
  const hasDraft=hasReportDraft(props.reportDraft),canDownload=selection.total||hasDraft;
  const selectedCount=days.filter(r=>props.selectedDates?.has(r.date)).length+records.filter(r=>props.selectedRecords?.has(r.id)).length+shifts.filter(r=>props.selectedShifts?.has(r.id)).length;
  const options=[['all','All evidence'],['goals','Goals'],['risks','Risks'],['days','My day'],['shifts','Shift notes'],['selected','Included evidence']];
  const filter='<label>Source<select data-personal="pack-filter">'+options.map(([key,label])=>'<option value="'+key+'"'+((props.packFilter||'all')===key?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
  const group=(title,items,render)=>items.length?'<div class="pp-picker-group"><h4>'+title+' <span>'+items.length+'</span></h4><ul>'+items.map(render).join('')+'</ul></div>':'';
  return '<section class="pp-pack" aria-labelledby="pp-title"><header class="pp-head"><h2 id="pp-title" tabindex="-1">Review pack</h2><div class="pp-head-actions"><button type="button" class="button primary" data-personal="pack-download"'+(canDownload&&!props.exporting?'':' disabled')+'>'+(props.exporting?'Preparing PDF':'Download combined PDF')+'</button></div><p class="pp-export-status" data-pack-export-status role="status"></p>'+(selection.total?summaryMarkup(selection):'')+'</header>'+
    '<div class="pp-support-dashboard">'+supportOverview(selection,props.packYear||props.month.slice(0,4))+'</div>'+
    '<details class="pp-picker pp-choose" data-pr-detail="evidence"'+(props.evidenceOpen?' open':'')+'><summary id="pp-choose-title">Evidence included, '+selection.total+'</summary><div class="pp-filters"><label>Search<input type="search" data-personal="pack-search" value="'+escape(props.packQuery||'')+'" placeholder="Date, goal, risk or worker"></label>'+filter+'</div>'+
    '<div class="pp-bulk"><span>'+selectedCount+' of '+totalShown+' selected here</span><button type="button" class="button" data-personal="pack-select-shown"'+(totalShown>selectedCount?'':' disabled')+'>Select shown</button><button type="button" class="button" data-personal="pack-remove-shown"'+(selectedCount?'':' disabled')+'>Remove shown</button><button type="button" class="button" data-personal="pack-clear"'+(selection.total?'':' disabled')+'>Clear selection</button><button type="button" class="button" data-personal="pack-select-all">Include all evidence</button></div>'+
    '<p class="pp-hint">All available evidence for the selected year is included initially. You can exclude individual records.</p><div class="pp-picker-columns">'+(totalShown?group('My day notes',days,row=>candidate(row,props.selectedDates?.has(row.date)))+group('Saved goals and risks',records,row=>recordCandidate(row,props.selectedRecords?.has(row.id)))+group('Shift notes',shifts,row=>shiftCandidate(row,props.selectedShifts?.has(row.id))):'<p class="pp-empty">No matching records.</p>')+'</div><div class="pp-build"><button type="button" class="button" data-personal="report-generate">'+(selection.total?'Rebuild report from selection':'Build support report')+'</button></div></details>'+
    '<details class="pp-report-shell" data-pr-detail="report"'+(props.reportOpen?' open':'')+'><summary >Edit support requirements</summary>'+reportEditorHTML(selection,props.reportDraft,props.openPanels)+'</details>'+
    '<section class="pp-report-page" aria-labelledby="pp-preview-title"><h3 id="pp-preview-title" tabindex="-1">Support requirements</h3><div data-report-preview>'+reportPreviewHTML(selection,props.reportDraft)+'</div></section>'+
    '<details class="pp-preview" data-pr-detail="appendix"'+(props.appendixOpen?' open':'')+'><summary id="pp-evidence-title">Appendix. Selected source evidence</summary>'+(selection.total?renderSections(selection):'<p class="pp-empty">No source records selected.</p>')+'</details></section>';

}
// Review summary covers the entire included evidence range. The on-screen month
// is only a chart and tracker view, never an export boundary.
export function combinedReviewHTML(props,appendix={markup:'',identity:''}){
  const selection=selectedEvidence(props),{days,records,shifts}=selection;
  if(!selection.total&&(props.workerOnly||!hasReportDraft(props.reportDraft)))return '';
  if(props.workerOnly)return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><title>Support worker shift notes</title></head><body><header><h1>Support worker shift notes</h1>'+(appendix.identity||'')+'<p>Review period: '+escape(reviewPlanLabel(props.packYear||reviewPlanYear(props.today),props.today))+'</p><p>Selected notes: '+escape(dateRange(selection.dates))+'</p></header>'+workerDashboard(selection,props.packYear||reviewPlanYear(props.today),true,props.today)+'<section class="review-shift-appendix"><h2>Original support notes</h2>'+(appendix.markup||'')+'</section></body></html>';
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
    '<section><h2>Recorded support</h2>'+fullPeriod+'<p>Daily and shift hours may overlap and are not added together. All included evidence is covered across the review period.</p></section>'+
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
  if(!selection.total&&(props.workerOnly||!hasReportDraft(props.reportDraft)))return false;
  const appendix=prepareAppendix(combinedShiftRows(props),{includeForm:true});
  if(!appendix||typeof appendix.markup!=='string')throw Error('The shift note export is unavailable. Refresh the app and try again.');
  const html=combinedReviewHTML(props,appendix);
  const blob=await buildPdf(html);
  if(!isCurrent())return false;
  if(!(blob instanceof Blob)||blob.type!=='application/pdf'||!blob.size)throw Error('The PDF could not be generated.');
  const link=document.createElement('a'),href=URL.createObjectURL(blob);
  const range=!selection.dates.length?'draft':selection.dates[0]===selection.dates.at(-1)?selection.dates[0]:selection.dates[0]+'-to-'+selection.dates.at(-1);
  link.href=href;link.download=(props.workerOnly?'Support-worker-shift-notes-':'NDIS-review-and-shift-notes-')+range+'.pdf';link.hidden=true;
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(href),60000);
  return true;
}

 // Render the same worker-note markup and current blank form as the existing
 // notes export. Only selected rows are passed in, and all form definitions
 // and worker evidence helpers are read from the already loaded app.
export function prepareCombinedShiftAppendix(records,{includeForm=true}={}){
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
    return '<section><table class="report-notes-table" role="presentation"><tbody>'+rows+'</tbody></table></section>'+(includeForm?reportBlankShiftNoteForm():'');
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
      return question(group.title+(key==='goals'?' (required)':''),choices(group.choices,!!group.single)+editLine);
    };
    const step=(num,title,body)=>'<section class="report-form-step"><h3>'+num+'. '+html(title)+'</h3>'+body+'</section>';
    const tasks=taskChoices.map(t=>({'Dog walking':'Myra Care','Social activity':'Socialising','Changed sheets':'Sheet change'}[t]||t));
    const wellbeing=['mood','anxiety','cognition','energy','swallowing','pain'];
    const wellbeingTable='<table class="report-form-wellbeing"><thead><tr><th>Compared with usual</th><th>Better</th><th>Usual</th><th>Worse</th></tr></thead><tbody>'+
      wellbeing.map(key=>'<tr><td>'+html(fields[key])+'</td>'+['Better','Usual','Worse'].map(()=>'<td><span class="report-form-mark report-form-radio" aria-hidden="true"></span></td>').join('')+'</tr>').join('')+'</tbody></table>';
    return '<style>.report-form-appendix{break-before:page;page-break-before:always}.report-form-appendix .report-form-step{margin:15px 0}.report-form-appendix h3{background:#e6f1f3;padding:6px 8px;break-after:avoid}.report-form-appendix .report-form-field{break-inside:avoid;margin:8px 0 12px}.report-form-appendix h4{font-size:12px;margin:0 0 4px}.report-form-appendix .report-form-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px}.report-form-appendix .report-form-choice{display:flex;align-items:flex-start;gap:6px;font-size:11px}.report-form-appendix .report-form-choice small{display:block;font-size:10px;color:#526d78}.report-form-appendix .report-form-mark{flex:0 0 11px;display:inline-block;width:11px;height:11px;border:1px solid #526d78;vertical-align:middle;margin-top:2px}.report-form-appendix .report-form-radio{border-radius:50%}.report-form-appendix .report-form-edit{font-size:10px;margin:5px 0 2px;color:#526d78}.report-form-appendix .report-form-blank{min-height:20px;border-bottom:1px solid #a7bac2}.report-form-appendix .report-form-blank-large{min-height:48px;border:1px solid #a7bac2}.report-form-appendix .report-form-wellbeing th:not(:first-child),.report-form-appendix .report-form-wellbeing td:not(:first-child){text-align:center}.report-form-appendix .report-form-submit{display:inline-block;border:1px solid #174e5b;padding:4px 12px}</style><section class="report-form-appendix"><h2>Appendix. Current support worker shift note form, blank example</h2><p class="meta">This is the current form my workers use. No answers have been selected. The form has evolved over time.</p>'+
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

