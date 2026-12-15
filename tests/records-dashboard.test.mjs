import assert from 'node:assert/strict';
import test from 'node:test';
import {mountPersonalReview,clearPersonalReview} from '../public/records/review.js';

class Element extends EventTarget {
  children=[];
  innerHTML='';
  attachShadow(){return this.shadowRoot=new Element();}
  replaceChildren(...children){this.children=children;}
  querySelector(){return {focus(){}};}
  action(personal,args={}){
    const target={dataset:{personal,...args},closest(){return target;}};
    const event=new Event('click');
    Object.defineProperty(event,'target',{value:target});
    this.dispatchEvent(event);
  }
}
const note=(id,date,hours,wellbeing)=>({id,date,dayRating:'usual',supportHours:hours,choices:{},ratings:{},share:{},notes:{wellbeing},extraDay:{}});
function setup(t,notes,section='overview'){
  const prior=globalThis.document;
  globalThis.document={createElement:()=>new Element()};
  const host=new Element(),opened=[];
  t.after(()=>{clearPersonalReview(host);if(prior)globalThis.document=prior;else delete globalThis.document;});
  mountPersonalReview({host,notes,month:'2026-12',today:'2026-12-13',section,onOpenDay:(date,id)=>opened.push([date,id])});
  return {view:host.shadowRoot.children.at(-1),opened};
}

test('records overview aligns the monthly snapshot, full width shade ribbon, chart, recent notes and shared tracker',t=>{
  const notes=[
    note('a','2026-12-01',1,'First note'),
    note('b','2026-12-01',2,'Conflicting duration'),
    note('c','2026-12-04',0,'Zero support day'),
    note('d','2026-12-12',1.5,'Recent <raw> note'),
    note('future','2026-12-14',10,'Future private note'),
    note('prior','2026-11-30',5,'Earlier month note')
  ];
  const {view,opened}=setup(t,notes);
  const html=view.innerHTML;
  assert.match(html,/class="pr-month-summary"/);
  assert.match(html,/Recorded support<\/span><strong>1 h 30 min<\/strong><small>2 days with hours recorded/);
  assert.match(html,/Day notes<\/span><strong>3 of 13 days/);
  assert.ok(html.indexOf('id="personal-shade-timeline"')<html.indexOf('class="pr-columns"'));
  assert.ok(html.indexOf('class="pr-notable"')>0);
  assert.ok(html.indexOf('class="pr-notable"')<html.indexOf('class="pr-weekly"'));
  assert.match(html,/<details class="pc-guide"><summary>About this chart<\/summary>/);
  assert.doesNotMatch(html,/class="chart-note"|class="pc-hint"|My saved day note\.|class="pt-unrecorded"/);
  assert.ok(html.indexOf('class="pr-notable"')<html.indexOf('id="personal-tracker"'));
  assert.match(html,/class="pr-note-card" data-personal="open-day" data-date="2026-12-12"/);
  assert.match(html,/Recent &lt;raw&gt; note/);
  assert.doesNotMatch(html,/Recent <raw> note|Future private note|Earlier month note/);
  assert.match(html,/slot="monthly-grid" class="support-visuals support-at-a-glance support-records"/);
  view.action('open-day',{date:'2026-12-12'});
  assert.match(view.innerHTML,/class="pt-detail"/);
  view.action('edit',{date:'2026-12-12'});
  assert.deepEqual(opened,[['2026-12-12','d']]);
});
test('monthly cards do not report zero support when no duration was entered',t=>{
  const {view}=setup(t,[note('blank','2026-12-04',null,'Recorded words, no hours')]);
  assert.match(view.innerHTML,/Recorded support<\/span><strong>Not recorded<\/strong>/);
  assert.doesNotMatch(view.innerHTML,/0 days with hours recorded/);
  assert.match(view.innerHTML,/Day notes<\/span><strong>1 of 13 days/);
});
test('report pack remains separate from the dashboard and retains the evidence controls',t=>{
  const {view}=setup(t,[note('a','2026-12-04',2,'A written note')],'pack');
  assert.doesNotMatch(view.innerHTML,/class="pr-month-summary"|class="pr-dashboard"/);
  assert.match(view.innerHTML,/Generate from this month/);
  assert.match(view.innerHTML,/data-personal="pack-download"/);
});

test('the tracker keeps zero support and omits blank fields, without hiding the note or its controls',t=>{
  const {view}=setup(t,[note('a','2026-12-02',0,'I went out')]);
  const panel=view.innerHTML.split('id="personal-day-detail"')[1];
  assert.match(panel,/I went out/);
  assert.match(panel,/Support hours<\/dt><dd>0 minutes/);
  assert.doesNotMatch(panel,/Unrecorded|My goal<\/dt>/);
  assert.match(panel,/data-personal="pack-toggle"/);
  assert.match(panel,/data-personal="edit"/);
});

test('monthly and weekly notes keep written answers without empty explanations',t=>{
  const record=note('a','2026-12-02',1,'I went out');
  record.notes.outcome='I called Sam';
  const {view}=setup(t,[record],'summaries');
  assert.match(view.innerHTML,/<summary>Shift notes<\/summary>/);
  assert.match(view.innerHTML,/<h3>What happened<\/h3>/);
  assert.match(view.innerHTML,/<h4>What happened<\/h4>/);
  assert.match(view.innerHTML,/I called Sam/);
  assert.doesNotMatch(view.innerHTML,/No support description recorded|No assistance description recorded|No goal recorded|<h3>My goals/);
});
