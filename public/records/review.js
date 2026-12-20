import { adaptPersonalNotes } from '../records-note-adapter.js';
import { personalChartHTML } from './personal-chart.js';
import { personalTrackerHTML } from './personal-tracker.js';
import { ratingsHTML, ratingLabels, shadeTimelineHTML } from './personal-ratings.js';
import { summariesHTML } from './personal-summaries.js';
import { packHTML, downloadPersonalPack, supportNotesHTML, packCandidates, selectedEvidence, reviewPlanYear, reviewPlanLabel } from './personal-pack.js';
import { newReportDraft, emptyReportGoal, reportFields, recordedGoalChoices, reportSources, reportSignature, reportReviewed, reportPreviewHTML, reportStatus, syncAutomaticDraft, markReportEdited, hasReportDraft } from './personal-report.js';

const sessions = new WeakMap();
const sections = {overview:'Overview', summaries:'Notes', pack:'Review pack'};
const styles = ['shell','personal-chart','personal-tracker','personal-ratings','personal-summaries','personal-pack'];
const monthName = new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'});
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date+'T12:00Z')) && new Date(date+'T12:00Z').toISOString().slice(0,10) === date;
const validMonth = month => validDate(month+'-01');

function monthControl(state) {
  if(state.section==='pack'){
    const yearFor=date=>state.workerOnly?reviewPlanYear(date):date.slice(0,4);
    const years=new Set([yearFor(state.today),state.packYear||yearFor(state.today),...[...(state.packShifts||new Map()).values()].map(r=>yearFor(r.date))]);
    return '<label class="pr-period"><span class="sr-only">Review year</span><select data-personal="pack-year">'+[...years].sort().reverse().map(year=>'<option value="'+year+'"'+(year===state.packYear?' selected':'')+'>'+(state.workerOnly?reviewPlanLabel(year,state.today):year+' year view')+'</option>').join('')+'</select></label>';
  }
  const current = new Date(state.today.slice(0,7)+'-01T12:00:00Z');
  const months = new Set([state.month,...state.rows.map(row => row.date.slice(0,7)),...(state.goalRiskRecords||[]).map(r=>r.date.slice(0,7)),...(state.shifts||[]).map(r=>r.date.slice(0,7))]);
  for (let i = 0; i < 12; i++) {
    months.add(current.toISOString().slice(0,7));
    current.setUTCMonth(current.getUTCMonth()-1);
  }
  const options = [...months].sort().reverse().map(m => '<option value="'+m+'"'+(m===state.month?' selected':'')+'>'+
    monthName.format(new Date(m+'-01T12:00Z'))+'</option>').join('');
  return '<label class="pr-period"><span class="sr-only">'+(state.section==='pack'?'Chart and tracker month':'Records month')+'</span><select data-personal="month">'+options+
    '<option value="other">Choose another month</option></select></label>'+
    '<label class="pr-other-month" hidden>Choose month <input type="month" data-personal="other-month" max="'+state.today.slice(0,7)+'" value="'+state.month+'"></label>';
}

function resetFilter(state) {
  state.week = 0;
  state.rating = '';
  state.day = '';
}

function visibleProps(state) {
  return {workerOnly:state.section==='pack'&&state.workerOnly,rows:state.rows.filter(row=>row.date.startsWith(state.month+'-')), allRows:state.rows,
    month:state.month, today:state.today, week:state.week, rating:state.rating, day:state.day, measure:state.measure,
    shifts:state.section==='pack'?(state.packShifts?[...state.packShifts.values()]:state.shifts):state.shifts, selectedShifts:state.selectedShifts, goalRiskRecords:state.goalRiskRecords||[], selectedRecords:state.selectedRecords||new Set(), packQuery:state.packQuery||'',packFilter:state.packFilter||'all',packAllMonths:state.packAllMonths,packYear:state.section==='pack'?state.packYear:null,exporting:state.exporting,evidenceOpen:state.openPanels?.has('evidence'),appendixOpen:state.openPanels?.has('appendix'),reportDraft:state.reportDraft,reportOpen:state.openPanels?.has('report'),openPanels:state.openPanels,table:state.table, ratingsTable:state.ratingsTable, ratingsMode:state.ratingsMode, selectedDates:state.selectedDates, source:'personal'};
}

function disclosure(state,key,label,markup) {
  return '<details class="pr-disclosure" data-pr-detail="'+key+'"'+(state.openPanels.has(key)?' open':'')+'><summary>'+label+'</summary><div>'+markup+'</div></details>';
}

const noteDateName = new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const escapeNote = value => String(value ?? '').replace(/[&<>"']/g,ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

function monthlyRecordsHTML({rows,month,today}) {
  // The adapter produces one row per date, with conflicting hours left unrecorded.
  const entries=[...new Map(rows.filter(row=>row.date.startsWith(month+'-')&&row.date<=today).map(row=>[row.date,row])).values()];
  const daysInMonth=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
  const elapsed=month===today.slice(0,7)?Number(today.slice(8)):month<today.slice(0,7)?daysInMonth:0;
  const timed=entries.filter(row=>Number.isSafeInteger(row.minutes)&&row.minutes>=0);
  const minutes=timed.reduce((sum,row)=>sum+row.minutes,0);
  const hours=timed.length?(Math.floor(minutes/60)+' h'+(minutes%60?' '+minutes%60+' min':'')):'Not recorded';
  const coverage=elapsed?Math.min(100,entries.length/elapsed*100):0;
  return '<section class="pr-month-summary" aria-labelledby="pr-month-summary-title"><h2 id="pr-month-summary-title" class="sr-only">Monthly records</h2><div class="pr-month-stats">'
    + '<div><span>Recorded support</span><strong>'+hours+'</strong>'+(timed.length?'<small>'+timed.length+' '+(timed.length===1?'day':'days')+' with hours recorded</small>':'')+'</div>'
    + '<div><span>Day notes</span><strong>'+entries.length+' of '+elapsed+' days</strong><span class="pr-month-progress" aria-hidden="true"><i style="width:'+coverage+'%"></i></span></div>'
    + '</div></section>';
}

function recentDayNotesHTML({rows,today}) {
  const notes=[...rows].filter(row=>row.date<=today&&typeof row.note==='string'&&row.note.trim()).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
  return '<section class="pr-notable" aria-labelledby="pr-notable-title"><h2 id="pr-notable-title">My day notes</h2>'
    + (notes.length?'<div class="pr-note-list" role="region" aria-label="Recent written day notes" tabindex="0">'+notes.map(row=>
      '<button type="button" class="pr-note-card" data-personal="open-day" data-date="'+row.date+'" aria-controls="personal-tracker"><strong>'
      +noteDateName.format(new Date(row.date+'T12:00:00Z'))+'</strong><span>'+escapeNote(row.note)+'</span></button>').join('')+'</div>'
      :'<p class="pr-empty">No written day notes for this month.</p>')+'</section>';
}

function contents(state,props) {
  if (state.section === 'summaries') return disclosure(state,'summary','Monthly summary',summariesHTML(props))+disclosure(state,'workers','Shift notes',supportNotesHTML(props));
  if (state.section === 'pack') return packHTML(props);
  // Keep the shade ribbon at full width and use the same chart/tracker layout as Support and Funding.
  const left=recentDayNotesHTML(props)+'<div class="pr-weekly">'+personalChartHTML(props)+'</div>'+ratingsHTML(props);
  return '<div class="pr-dashboard">'+shadeTimelineHTML(props)+'<div class="pr-columns"><div class="pr-primary">'+left+'</div>'+personalTrackerHTML(props)+'</div></div>';
}

function draw(state,selector='',scroll=false) {
  const props=visibleProps(state);
  if(state.section==='pack'&&!props.workerOnly&&state.reportDraft?.auto)syncAutomaticDraft(selectedEvidence(props),state.reportDraft);
  state.view.innerHTML='<header class="pr-hero"><div class="pr-heading">'+monthControl(state)+
    (state.section==='overview'?'<button type="button" class="button primary pr-add" data-personal="today">Today’s note</button>':'')+'</div>'+
    (state.section==='overview'?monthlyRecordsHTML(props):'')+'</header>'+
    contents(state,props)+
    '<p class="sr-only" role="status" aria-live="polite"></p>';
  // Project the grid into the page so both trackers use the same application stylesheet.
  const grid=state.view.querySelector('slot[name="monthly-grid"] > .support-records');
  if(grid?.nodeType===1)state.host.replaceChildren(grid);
  else state.host.replaceChildren();
  state.onSection?.(state.section);
  if (selector) {
    const el=state.view.querySelector(selector) || state.host.querySelector(selector) || state.view.querySelector('[data-personal="month"]');
    el?.focus({preventScroll:!scroll});
  }
}

function attachHandlers(state) {
  const view=state.view;
  function changeMonth(value) {
    state.month=value;
    resetFilter(state);
    state.onMonth?.(value);
  }
  function reportSelection(){return selectedEvidence(visibleProps(state));}
  function reportGoal(id){return state.reportDraft?.goals.find(g=>g.id===id);}
  function refreshReportPreview(){
    const selected=reportSelection(),draft=state.reportDraft;
    const preview=view.querySelector('[data-report-preview]');if(preview)preview.innerHTML=reportPreviewHTML(selected,draft);
    const status=view.querySelector('[data-report-status]');if(status)status.textContent=reportStatus(selected,draft);
    const mode=view.querySelector('[data-report-mode]');if(mode)mode.textContent=draft.auto?'Selected records fill the evidence fields. Enter your own support requests.':'Your edits are retained unless you rebuild the report.';
    const reviewed=view.querySelector('[data-personal="report-reviewed"]');if(reviewed){reviewed.checked=reportReviewed(selected,draft);reviewed.disabled=!selected.total&&!draft.goals.some(g=>reportFields.some(([key])=>String(g.fields[key]||'').trim()));}
    const download=view.querySelector('[data-personal="pack-download"]');if(download)download.disabled=reviewed?.disabled??false;
  }
  view.addEventListener('input',event=>{
    const input=event.target;
    if(state.section!=='pack')return;
    if(input.dataset.personal==='report-field'){
      const goal=reportGoal(input.dataset.goal),key=input.dataset.field;
      if(!goal||!reportFields.some(([field])=>field===key))return;
      goal.fields[key]=String(input.value).slice(0,5000);markReportEdited(state.reportDraft);
      if(key==='area'){const heading=input.closest('details.pp-report-edit-card')?.querySelector('summary');if(heading)heading.textContent=goal.fields.area.trim()||'Area of support';}
      refreshReportPreview();return;
    }
    if(input.dataset.personal!=='pack-search')return;
    state.packQuery=String(input.value).slice(0,200);
    const caret=input.selectionStart;
    draw(state,'[data-personal="pack-search"]');
    const next=view.querySelector('[data-personal="pack-search"]');
    if(Number.isInteger(caret))next?.setSelectionRange(caret,caret);
  });
  view.addEventListener('change',event=>{
    const {value,dataset}=event.target;
    if(dataset.personal==='report-use-goal'&&state.section==='pack'){
      const goal=reportGoal(dataset.goal),index=Number(value),choices=recordedGoalChoices(reportSelection());
      if(goal&&value!==''&&Number.isSafeInteger(index)&&choices[index]){
        goal.fields.goal=choices[index].wording;goal.sources=[...new Set([...goal.sources,...choices[index].sources])];
        markReportEdited(state.reportDraft);draw(state,'[data-personal="report-field"][data-goal="'+goal.id+'"][data-field="goal"]');
      }
    }else if(dataset.personal==='report-source'&&state.section==='pack'){
      const goal=reportGoal(dataset.goal);
      if(!goal||!reportSources(reportSelection()).some(source=>source.id===value))return;
      goal.sources=event.target.checked?[...new Set([...goal.sources,value])]:goal.sources.filter(id=>id!==value);
      markReportEdited(state.reportDraft);
      const picker=event.target.closest('details');const summary=picker?.querySelector('summary');
      if(summary)summary.textContent='Link evidence, '+goal.sources.filter(id=>reportSources(reportSelection()).some(source=>source.id===id)).length+' linked';
      refreshReportPreview();
    }else if(dataset.personal==='report-reviewed'&&state.section==='pack'){
      state.reportDraft.reviewedSignature=event.target.checked?reportSignature(reportSelection(),state.reportDraft):'';
      refreshReportPreview();
    }else if(dataset.personal==='pack-filter'&&state.section==='pack'){
      if(['all','goals','risks','days','shifts','selected'].includes(value)){state.packFilter=value;draw(state,'[data-personal="pack-filter"]');}
    } else if(dataset.personal==='pack-year'&&state.section==='pack'){
      if(state.exporting){event.target.value=state.packYear;return;}
      if(/^\d{4}$/.test(value)&&value<=(state.workerOnly?reviewPlanYear(state.today):state.today.slice(0,4))){
        state.packYear=value;
        if(!state.yearDrafts.has(value))state.yearDrafts.set(value,newReportDraft());
        state.reportDraft=state.yearDrafts.get(value);
        state.packQuery='';state.packFilter='all';draw(state,'[data-personal="pack-year"]');
      }
    } else if (dataset.personal==='measure') {
      state.measure=value;
      draw(state,'[data-personal="measure"]');
    } else if (dataset.personal==='month'||dataset.personal==='other-month') {
      if (value==='other') {
        event.target.value=state.month;
        view.querySelector('.pr-other-month').hidden=false;
        view.querySelector('[data-personal="other-month"]').focus();
      } else if (validMonth(value)&&value<=state.today.slice(0,7)) {
        changeMonth(value);
        draw(state,'[data-personal="month"]');
      } else {
        event.target.value=state.month;
        view.querySelector('[role="status"]').textContent='Choose this month or an earlier month.';
      }
    }
  });
  view.addEventListener('toggle',event=>{
    const panel=event.target,key=panel.dataset?.prDetail;
    if(!key||!panel.isConnected)return;
    if(panel.open)state.openPanels.add(key);else state.openPanels.delete(key);
  },true);
  view.addEventListener('click',event=>{
    const link=event.target.closest('a[data-pack-source]');
    if(link?.dataset?.packSource){
      event.preventDefault();
      const target=view.querySelector('#'+link.dataset.packSource);
      if(target){const appendix=target.closest('details.pp-preview');if(appendix){appendix.open=true;state.openPanels.add('appendix');}target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}
      return;
    }
    const button=event.target.closest('button[data-personal]');
    if (!button||button.disabled) return;
    const {personal:action,date,rating,mode}=button.dataset;
    const row=validDate(date) ? state.rows.find(r=>r.date===date) : null;
    if (action==='today') {
      const entry=state.rows.find(r=>r.date===state.today);
      if (entry) state.onOpenDay?.(state.today,entry.sourceIds?.[0]);
      else state.onAddDay?.(state.today);
    } else if (action==='edit'&&validDate(date)&&date<=state.today) {
      if (row) state.onOpenDay?.(date,row.sourceIds?.[Number(button.dataset.noteIndex||0)]);
      else state.onAddDay?.(date);
    } else if (action==='table'||action==='ratings-table') {
      const key=action==='table'?'table':'ratingsTable';
      state[key]=!state[key];
      draw(state,'[data-personal="'+action+'"]');
    } else if (action==='ratings-mode'&&['ratings','time'].includes(mode)) {
      state.ratingsMode=mode;
      resetFilter(state);
      draw(state,'[data-personal="ratings-mode"][data-mode="'+mode+'"]');
    } else if (action==='clear-rating'||(action==='rating'&&Object.hasOwn(ratingLabels,rating))) {
      const next=action==='rating'&&state.rating!==rating?rating:'';
      resetFilter(state);
      state.rating=next;
      draw(state,'#personal-tracker-title',true);
    } else if (action==='week'||action==='all-weeks') {
      const last=state.week;
      resetFilter(state);
      state.week=action==='week'?Number(button.dataset.week):0;
      state.section='overview';
      draw(state,action==='week'?'#personal-tracker-title':'[data-personal="week"][data-week="'+last+'"]',true);
    } else if (['timeline-day','open-day','day'].includes(action)&&validDate(date)&&date<=state.today) {
      if (state.month!==date.slice(0,7)) changeMonth(date.slice(0,7));
      if (action!=='day') resetFilter(state);
      if (state.section!=='overview') state.section='overview';
      state.day=date;
      draw(state,'#personal-day-detail',true);
    } else if (action==='pack-toggle'&&row) {
      const remove=state.selectedDates.has(date);
      if (remove) state.selectedDates.delete(date); else state.selectedDates.add(date);
      draw(state,'[data-personal="pack-toggle"][data-date="'+date+'"]');
      view.querySelector('[role="status"]').textContent=remove?'Day note removed from the review pack.':'Day note added to the review pack.';
    } else if (action==='shift-toggle') {
      const id=button.dataset.shift;
      const note=state.packShifts?.get(id)||state.shifts.find(s=>s.id===id)||state.selectedShifts.get(id);
      if(!note)return;
      if(state.selectedShifts.has(id))state.selectedShifts.delete(id);
      else state.selectedShifts.set(id,note);
      draw(state);
      const control=view.querySelector('[data-personal="shift-toggle"][data-shift="'+id+'"]');
      if(control){const details=control.closest('details');if(details)details.open=true;control.focus();}
      else view.querySelector('#pp-title')?.focus();
      view.querySelector('[role="status"]').textContent=state.selectedShifts.has(id)?'Support note added to the pack.':'Support note removed from the pack.';
    } else if (action==='report-generate'&&state.section==='pack') {
      const draft=state.reportDraft;
      if(!draft.auto&&hasReportDraft(draft)&&!confirm('Replace the edited report with an automatic report from the evidence selection?'))return;
      if(!reportSelection().total){
        const month=packCandidates({...visibleProps(state),packFilter:'all',packQuery:'',packAllMonths:state.packAllMonths});
        for(const row of month.days)state.selectedDates.add(row.date);
        for(const row of month.records)state.selectedRecords.add(row.id);
        for(const row of month.shifts)state.selectedShifts.set(row.id,row);
      }
      syncAutomaticDraft(reportSelection(),draft,true);
      state.openPanels.add('report');if(draft.goals[0])state.openPanels.add('area-'+draft.goals[0].id);draw(state,'#pp-preview-title',true);
      view.querySelector('[role="status"]').textContent=reportSelection().total?'Automatic report generated from the selected evidence.':'No saved evidence available.';
    } else if (action==='report-add'&&state.section==='pack') {
      const draft=state.reportDraft;
      if(draft.goals.length>=20)return;
      const goal=emptyReportGoal('g'+draft.nextId++);draft.goals.push(goal);markReportEdited(draft);
      state.openPanels.add('report');state.openPanels.add('area-'+goal.id);draw(state,'[data-personal="report-field"][data-goal="'+goal.id+'"][data-field="area"]');
    } else if (action==='report-remove'&&state.section==='pack') {
      const draft=state.reportDraft;
      draft.goals=draft.goals.filter(goal=>goal.id!==button.dataset.goal);markReportEdited(draft);
      draw(state,'[data-personal="report-add"]');
    } else if (action==='pack-record-toggle'&&state.section==='pack') {
      const record=state.goalRiskRecords.find(r=>r.id===button.dataset.record);
      if(!record)return;
      if(state.selectedRecords.has(record.id))state.selectedRecords.delete(record.id);else state.selectedRecords.add(record.id);
      draw(state,'[data-personal="pack-record-toggle"][data-record="'+record.id+'"]');
      view.querySelector('[role="status"]').textContent=state.selectedRecords.has(record.id)?'Record added to the pack.':'Record removed from the pack.';
    } else if (['pack-select-shown','pack-remove-shown','pack-clear','pack-select-all'].includes(action)&&state.section==='pack') {
      if(action==='pack-clear'){
        if(state.packYear){
          const year=packCandidates({...visibleProps(state),packFilter:'all',packQuery:'',packAllMonths:true});
          for(const r of year.days)state.selectedDates.delete(r.date);
          for(const r of year.records)state.selectedRecords.delete(r.id);
          for(const r of year.shifts)state.selectedShifts.delete(r.id);
        }else{state.selectedDates.clear();state.selectedRecords.clear();state.selectedShifts.clear();}
      }else{
        const shown=packCandidates(action==='pack-select-all'?{...visibleProps(state),packAllMonths:true,packFilter:'all',packQuery:''}:visibleProps(state)),add=action!=='pack-remove-shown';
        for(const r of shown.days){if(add)state.selectedDates.add(r.date);else state.selectedDates.delete(r.date);}
        for(const r of shown.records){if(add)state.selectedRecords.add(r.id);else state.selectedRecords.delete(r.id);}
        for(const r of shown.shifts){if(add)state.selectedShifts.set(r.id,r);else state.selectedShifts.delete(r.id);}
      }
      draw(state,'#pp-title');
      view.querySelector('[role="status"]').textContent=action==='pack-clear'?'Pack selection cleared. No source notes were changed.':'Visible evidence selection updated.';
    } else if (action==='pack-download') {
      if(state.exporting)return;
      const status=view.querySelector('[data-pack-export-status]');
      state.exporting=true;button.disabled=true;button.textContent='Preparing PDF';
      if(status)status.textContent='Preparing the combined PDF.';
      const year=state.packYear;
      const isCurrent=()=>sessions.get(state.host)===state&&state.section==='pack'&&state.packYear===year;
      Promise.resolve(downloadPersonalPack(visibleProps(state),{isCurrent})).then(downloaded=>{
        if(isCurrent()&&status)status.textContent=downloaded?'Combined PDF downloaded.':'Download cancelled.';
      }).catch(error=>{
        if(isCurrent()&&status)status.textContent=error?.message||'The PDF could not be generated. Try again.';
      }).finally(()=>{
        state.exporting=false;
        if(isCurrent()){const current=view.querySelector('[data-personal="pack-download"]');if(current){current.disabled=!reportSelection().total;current.textContent='Download combined PDF';}}
      });
    }
  });
}

export function clearPersonalReview(host) {
  if (!host) return;
  sessions.delete(host);
  host.replaceChildren();
  host.shadowRoot?.replaceChildren();
}

export function mountPersonalReview({host,notes,shifts=[],goalRiskRecords=[],month,today,section='overview',workerOnly=true,onMonth,onOpenDay,onAddDay,onRecordView,onSection}) {
  if (!host||!validDate(today)||!validMonth(month)) return;
  let state=sessions.get(host);
  if (!state) {
    const root=host.shadowRoot||host.attachShadow({mode:'open'});
    const links=styles.map(name=>{
      const link=document.createElement('link');
      link.rel='stylesheet';
      link.href='/records/'+name+'.css';
      return link;
    });
    const view=document.createElement('div');
    view.className='pr-view';
    root.replaceChildren(...links,view);
    state={host,view,section:'overview',openPanels:new Set(),selectedDates:new Set(),selectedRecords:new Set(),selectedShifts:new Map(),packQuery:'',packFilter:'all',packAllMonths:true,packYear:workerOnly?reviewPlanYear(today):today.slice(0,4),yearDrafts:new Map(),seenDates:new Set(),seenRecords:new Set(),seenShifts:new Set(),packShifts:new Map(),reportDraft:newReportDraft(),unidentifiedShifts:new Map(),week:0,rating:'',day:'',table:false,measure:'all',ratingsTable:false,ratingsMode:'ratings'};
    state.yearDrafts.set(state.packYear,state.reportDraft);
    sessions.set(host,state);
    attachHandlers(state);
  }
  const target=Object.hasOwn(sections,section)?section:'overview';
  if (month!==state.month||target!==state.section) resetFilter(state);
  if(state.workerOnly!==undefined&&state.workerOnly!==workerOnly)state.packYear=workerOnly?reviewPlanYear(today):today.slice(0,4);
  state.section=target;state.workerOnly=workerOnly;
  const rows=adaptPersonalNotes(notes).filter(row=>validDate(row.date)&&row.date<=today);
  const dates=new Set(rows.map(row=>row.date));
  for (const date of state.selectedDates) if (!dates.has(date)) state.selectedDates.delete(date);
  const records=goalRiskRecords.filter(r=>r&&typeof r.id==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(r.id)&&['goal','risk'].includes(r.kind)&&validDate(r.date)&&r.date<=today&&typeof r.title==='string'&&r.title.trim());
  const recordIds=new Set(records.map(r=>r.id));
  for(const id of state.selectedRecords)if(!recordIds.has(id))state.selectedRecords.delete(id);
  const validShifts=shifts.filter(s=>validDate(s.date)&&s.date<=today&&typeof s.text==='string'&&s.text.trim()).map(s=>{
    if(/^\d+$/.test(s.id))return s;
    const signature=JSON.stringify([s.date,s.worker,s.text]);
    if(!state.unidentifiedShifts.has(signature))state.unidentifiedShifts.set(signature,'other-'+state.unidentifiedShifts.size);
    return {...s,id:state.unidentifiedShifts.get(signature)};
  }).sort((a,b)=>b.date.localeCompare(a.date)||Number(a.id)-Number(b.id));
  // Include newly available records by default, without undoing explicit exclusions.
  for(const row of rows){if(!state.seenDates.has(row.date))state.selectedDates.add(row.date);state.seenDates.add(row.date);}
  for(const record of records){if(!state.seenRecords.has(record.id))state.selectedRecords.add(record.id);state.seenRecords.add(record.id);}
  // Keep previously loaded shift months available while this private session is open.
  // Remove shifts that disappeared from the currently refreshed month.
  const incomingIds=new Set(validShifts.map(s=>s.id));
  for(const [id,shift] of state.packShifts)if(shift.date.startsWith(month+'-')&&!incomingIds.has(id)){state.packShifts.delete(id);state.selectedShifts.delete(id);}
  for(const s of validShifts){
    if(!state.seenShifts.has(s.id)||state.selectedShifts.has(s.id))state.selectedShifts.set(s.id,s);
    state.seenShifts.add(s.id);
    state.packShifts.set(s.id,s);
  }
  Object.assign(state,{rows,shifts:validShifts,goalRiskRecords:records,month,today,onMonth,onOpenDay,onAddDay,onRecordView,onSection});
  draw(state);
}
