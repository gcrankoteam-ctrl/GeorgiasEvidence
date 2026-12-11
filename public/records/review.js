import { adaptPersonalNotes } from '../records-note-adapter.js';
import { personalChartHTML } from './personal-chart.js';
import { personalTrackerHTML } from './personal-tracker.js';
import { ratingsHTML, ratingLabels, shadeTimelineHTML } from './personal-ratings.js';
import { summariesHTML, weekSummariesHTML } from './personal-summaries.js';
import { packHTML, downloadPersonalPack, supportNotesHTML } from './personal-pack.js';

const sessions = new WeakMap();
const sections = {overview:'Chart and tracker', ratings:'Day ratings', shades:'Shade of blue', summaries:'Summaries', pack:'Review pack'};
const relatedViews = {
  overview:[['day','My day']],
  summaries:[['messages','Handovers and emails']]
};
const styles = ['shell','personal-chart','personal-tracker','personal-ratings','personal-summaries','personal-pack'];
const monthName = new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'});
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date+'T12:00Z')) && new Date(date+'T12:00Z').toISOString().slice(0,10) === date;
const validMonth = month => validDate(month+'-01');

function monthControl(state) {
  const current = new Date(state.today.slice(0,7)+'-01T12:00:00Z');
  const months = new Set([state.month,...state.rows.map(row => row.date.slice(0,7))]);
  for (let i = 0; i < 12; i++) {
    months.add(current.toISOString().slice(0,7));
    current.setUTCMonth(current.getUTCMonth()-1);
  }
  const options = [...months].sort().reverse().map(m => '<option value="'+m+'"'+(m===state.month?' selected':'')+'>'+
    monthName.format(new Date(m+'-01T12:00Z'))+'</option>').join('');
  return '<label class="pr-period"><span class="sr-only">Records month</span><select data-personal="month">'+options+
    '<option value="other">Choose another month</option></select></label>'+
    '<label class="pr-other-month" hidden>Choose month <input type="month" data-personal="other-month" max="'+state.today.slice(0,7)+'" value="'+state.month+'"></label>';
}

function resetFilter(state) {
  state.week = 0;
  state.rating = '';
  state.day = '';
}

function visibleProps(state) {
  return {rows:state.rows.filter(row=>row.date.startsWith(state.month+'-')), allRows:state.rows,
    month:state.month, today:state.today, week:state.week, rating:state.rating, day:state.day, measure:state.measure,
    shifts:state.shifts, selectedShifts:state.selectedShifts, table:state.table, ratingsTable:state.ratingsTable, ratingsMode:state.ratingsMode, selectedDates:state.selectedDates, source:'personal'};
}

function contents(section,props) {
  if (section === 'summaries') return summariesHTML(props)+supportNotesHTML(props);
  if (section === 'pack') return packHTML(props);
  const left = section === 'ratings' ? ratingsHTML(props) : section === 'shades' ? shadeTimelineHTML(props)
    : '<div class="pr-weekly">'+personalChartHTML(props)+weekSummariesHTML(props)+'</div>';
  return '<div class="pr-columns"><div class="pr-primary">'+left+'</div>'+personalTrackerHTML(props)+'</div>';
}

function draw(state,selector='',scroll=false) {
  const props=visibleProps(state);
  const nav=Object.entries(sections).map(([key,title])=>'<button type="button" data-personal="section" data-section="'+key+'"'+
    (state.section===key?' aria-current="page"':'')+'>'+title+(key==='pack'&&(state.selectedDates.size+state.selectedShifts.size)?' <span class="pr-pack-count">'+(state.selectedDates.size+state.selectedShifts.size)+'</span>':'')+'</button>').join('');
  const links=(relatedViews[state.section]||[]).map(([key,label])=>
    '<button type="button" class="button" data-personal="record-view" data-key="'+key+'">'+label+'</button>').join('');
  const related=links?'<nav class="pr-actions" style="margin-bottom:1rem" aria-label="'+sections[state.section]+' related views">'+links+'</nav>':'';
  state.view.innerHTML='<header class="pr-hero"><div class="pr-heading">'+monthControl(state)+'</div>'+
    '<div class="pr-actions"><button type="button" class="button primary pr-add" data-personal="today">Add today’s note</button></div></header>'+
    '<nav class="pr-tabs" aria-label="Personal records sections">'+nav+'</nav>'+related+contents(state.section,props)+
    '<p class="sr-only" role="status" aria-live="polite"></p>';
  // Project the grid into the page so both trackers use the same application stylesheet.
  const grid=state.view.querySelector('slot[name="monthly-grid"] > .support-records');
  if(grid?.nodeType===1)state.host.replaceChildren(grid);
  else state.host.replaceChildren();
  state.onSection?.(state.section);
  if (selector) {
    const el=state.view.querySelector(selector) || state.host.querySelector(selector) || state.view.querySelector('[data-personal="section"][aria-current]');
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
  view.addEventListener('change',event=>{
    const {value,dataset}=event.target;
    if (dataset.personal==='measure') {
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
  view.addEventListener('click',event=>{
    const button=event.target.closest('button[data-personal]');
    if (!button||button.disabled) return;
    const {personal:action,date,rating,mode,section}=button.dataset;
    const row=validDate(date) ? state.rows.find(r=>r.date===date) : null;
    if (action==='section'&&Object.hasOwn(sections,section)) {
      state.section=section;
      resetFilter(state);
      draw(state,'[data-personal="section"][data-section="'+section+'"]');
    } else if (action==='record-view'&&relatedViews[state.section]?.some(([key])=>key===button.dataset.key)) {
      state.onRecordView?.(button.dataset.key);
    } else if (action==='today') {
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
      state.section=state.section==='ratings'?'ratings':'overview';
      draw(state,action==='week'?'#personal-tracker-title':'[data-personal="week"][data-week="'+last+'"]',true);
    } else if (['timeline-day','open-day','day'].includes(action)&&validDate(date)&&date<=state.today) {
      if (state.month!==date.slice(0,7)) changeMonth(date.slice(0,7));
      if (action!=='day') resetFilter(state);
      if (!['overview','shades','ratings'].includes(state.section)) state.section='overview';
      state.day=date;
      draw(state,'#personal-day-detail',true);
    } else if (action==='pack-toggle'&&row) {
      const remove=state.selectedDates.has(date);
      if (remove) state.selectedDates.delete(date); else state.selectedDates.add(date);
      draw(state,'[data-personal="pack-toggle"][data-date="'+date+'"]');
      view.querySelector('[role="status"]').textContent=remove?'Day note removed from the review pack.':'Day note added to the review pack.';
    } else if (action==='shift-toggle') {
      const id=button.dataset.shift;
      const note=state.shifts.find(s=>s.id===id)||state.selectedShifts.get(id);
      if(!note)return;
      if(state.selectedShifts.has(id))state.selectedShifts.delete(id);
      else state.selectedShifts.set(id,note);
      draw(state);
      const control=view.querySelector('[data-personal="shift-toggle"][data-shift="'+id+'"]');
      if(control){const details=control.closest('details');if(details)details.open=true;control.focus();}
      else view.querySelector('#pp-title')?.focus();
      view.querySelector('[role="status"]').textContent=state.selectedShifts.has(id)?'Support note added to the pack.':'Support note removed from the pack.';
    } else if (action==='pack-download') {
      downloadPersonalPack(visibleProps(state));
    }
  });
}

export function clearPersonalReview(host) {
  if (!host) return;
  sessions.delete(host);
  host.replaceChildren();
  host.shadowRoot?.replaceChildren();
}

export function mountPersonalReview({host,notes,shifts=[],month,today,onMonth,onOpenDay,onAddDay,onRecordView,onSection}) {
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
    state={host,view,section:'overview',selectedDates:new Set(),selectedShifts:new Map(),unidentifiedShifts:new Map(),week:0,rating:'',day:'',table:false,measure:'all',ratingsTable:false,ratingsMode:'ratings'};
    sessions.set(host,state);
    attachHandlers(state);
  }
  if (month!==state.month) resetFilter(state);
  const rows=adaptPersonalNotes(notes).filter(row=>validDate(row.date)&&row.date<=today);
  const dates=new Set(rows.map(row=>row.date));
  for (const date of state.selectedDates) if (!dates.has(date)) state.selectedDates.delete(date);
  const validShifts=shifts.filter(s=>validDate(s.date)&&s.date<=today&&typeof s.text==='string'&&s.text.trim()).map(s=>{
    if(/^\d+$/.test(s.id))return s;
    const signature=JSON.stringify([s.date,s.worker,s.text]);
    if(!state.unidentifiedShifts.has(signature))state.unidentifiedShifts.set(signature,'other-'+state.unidentifiedShifts.size);
    return {...s,id:state.unidentifiedShifts.get(signature)};
  }).sort((a,b)=>b.date.localeCompare(a.date)||Number(a.id)-Number(b.id));
  for(const s of validShifts)if(state.selectedShifts.has(s.id))state.selectedShifts.set(s.id,s);
  Object.assign(state,{rows,shifts:validShifts,month,today,onMonth,onOpenDay,onAddDay,onRecordView,onSection});
  draw(state);
}
