import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {createHandler} from '../deno-server.mjs';
import {clearPersonalReview, mountPersonalReview} from '../public/records/review.js';

// Only the host, stylesheet links, and the review's delegated actions need DOM behaviours.
class Element extends EventTarget {
  children = [];
  innerHTML = '';
  attachShadow() { return this.shadowRoot = new Element(); }
  replaceChildren(...children) { this.children = children; }
  querySelector() { return {focus() {},closest(){return null;}}; }
  action(personal, args = {}, type = 'click') {
    const target = {dataset:{personal,...args}, value:args.value, closest:() => target};
    const event = new Event(type);
    Object.defineProperty(event, 'target', {value:target});
    this.dispatchEvent(event);
  }
}

const first = {
  id:'source-a', date:'2026-12-03', dayRating:'harder', supportHours:'1.25', assistance:'Prompting',
  choices:{activities:['Socialising'], goals:['Practise a task']}, ratings:{fatigue:'More'}, share:{},
  notes:{outcome:'First attempt completed'}, extraDay:{mood:{angle:90,radius:40,darkness:30}}
};
const second = {...first, id:'source-b', notes:{outcome:'Second attempt completed'}};
const other = {...first, id:'source-c', date:'2026-12-08', dayRating:'usual', supportHours:0, notes:{outcome:'Later attempt completed'}};

function withReview(t) {
  const originalDocument = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  t.after(() => { if (originalDocument) globalThis.document = originalDocument; else delete globalThis.document; });
  const host = new Element(), opened = [], added = [], months = [];
  function mount(notes,section='overview',shifts=[],workerOnly=false) {
    mountPersonalReview({host,notes,section,shifts,workerOnly,month:'2026-12',today:'2026-12-11',
      onMonth:value => months.push(value), onOpenDay:(date,id) => opened.push([date,id]), onAddDay:date => added.push(date)});
    return host.shadowRoot.children.at(-1);
  }
  return {host,opened,added,months,mount};
}

test('recorded values, week and rating selections, shade dates and original note ids agree', t => {
  const {mount,opened,added,months} = withReview(t);
  const view = mount([first,second,other]);
  assert.match(view.innerHTML, /class="pc-line"/);
  assert.match(view.innerHTML, /1 h 15 min/);
  assert.doesNotMatch(view.innerHTML, /Example notes|data-personal="source"|2 h 30 min/);
  view.action('week',{week:'1'});
  assert.match(view.innerHTML, /1 to 7 Dec/);
  assert.match(view.innerHTML, /2 days rated in December 2026/);
  view.action('rating',{rating:'harder'});
  assert.match(view.innerHTML, /Clear rating/);
  assert.match(view.innerHTML, /First attempt completed/);
  assert.doesNotMatch(view.innerHTML, /Later attempt completed/);
  view.action('ratings-mode',{mode:'time'});
  assert.match(view.innerHTML, /2 days with recorded support time/);
  assert.match(view.innerHTML,/data-personal="timeline-day" data-date="2026-12-03"/);
  view.action('timeline-day',{date:first.date});
  assert.match(view.innerHTML, /Open original note 2/);
  view.action('edit',{date:first.date,noteIndex:'1'});
  assert.deepEqual(opened, [[first.date,second.id]]);
  view.action('today');
  assert.deepEqual(added,['2026-12-11']);
  mount([first,second,other],'summaries');
  assert.match(view.innerHTML, /Practise a task/);
  view.action('open-day',{date:other.date});
  assert.match(view.innerHTML, /Later attempt completed/);
  view.action('month',{value:'2026-11'},'change');
  assert.deepEqual(months,['2026-11']);
  assert.match(view.innerHTML, /No day notes for this month/);
});

test('all available evidence is included initially, exclusions survive refresh and relocking resets the private session', t => {
  const {host,mount} = withReview(t);
  const earlier={...first,id:'previous-month',date:'2026-11-03',notes:{outcome:'Earlier evidence'}};
  const view=mount([first,other,earlier],'pack');
  assert.match(view.innerHTML,/First attempt completed/);
  assert.match(view.innerHTML,/Earlier evidence/);
  assert.match(view.innerHTML,/Evidence included, 3/);assert.match(view.innerHTML,/2026 year view/);assert.doesNotMatch(view.innerHTML,/data-personal="month"|Monthly tracker/);
  view.action('pack-toggle',{date:other.date});
  assert.match(view.innerHTML,/Evidence included, 2/);
  mount([{...first,notes:{outcome:'Updated outcome'}},other,earlier],'pack');
  assert.match(view.innerHTML,/Updated outcome/);
  assert.doesNotMatch(view.innerHTML,/First attempt completed|Later attempt completed/);
  view.action('pack-clear');
  mount([first,other,earlier],'pack');
  assert.match(view.innerHTML,/Evidence included, 0/);
  view.action('pack-select-all');
  assert.match(view.innerHTML,/Evidence included, 3/);
  mount([other],'pack');
  assert.doesNotMatch(view.innerHTML,/First attempt completed|Earlier evidence/);
  clearPersonalReview(host);
  assert.deepEqual(host.shadowRoot.children,[]);
  const next=mount([other],'pack');
  assert.match(next.innerHTML,/Evidence included, 1/);
  assert.match(next.innerHTML,/Later attempt completed/);
  mount([],'pack');
  assert.match(next.innerHTML,/data-personal="pack-download" disabled/);
  assert.doesNotMatch(next.innerHTML,/Later attempt completed|2026-12-08|class="pp-choice"/);
});

test('Deno serves the review entry point, adapter, components and styles as their correct file types', async () => {
  const handler = createHandler({readFile});
  const components = ['chart','tracker','ratings','summaries','pack'];
  const paths = ['records-note-adapter.js','records/review.js','records/shell.css',
    ...components.flatMap(name => ['js','css'].map(ext => `records/personal-${name}.${ext}`))];
  await Promise.all(paths.map(async path => {
    const response = await handler(new Request('https://test.invalid/'+path));
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'),path.endsWith('.js') ? /javascript/ : /text\/css/);
    assert.equal(await response.text(),await readFile(new URL('../public/'+path,import.meta.url),'utf8'));
  }));
});

test('personal tracker uses the funding journal grid and opens its own dated records', t => {
  const {mount}=withReview(t);
  const html=mount([first]).innerHTML;
  assert.match(html,/slot="monthly-grid" class="support-visuals support-at-a-glance support-records"/);
  assert.match(html,/class="paper-category-key journal-heading-key"/);
  assert.match(html,/class="journal-table journal-transposed"/);
  assert.match(html,/class="journal-cell marked" data-personal="day" data-date="2026-12-03"/);
  assert.match(html,/class="journal-cell" data-personal="day" data-date="2026-12-31" disabled/);
  assert.doesNotMatch(html,/onclick="journalNotes|class="pt-matrix"/);
});

test('live worker-only pack shows yearly shift wellbeing and goals and excludes private day notes', t=>{
  const {mount}=withReview(t);
  const shifts=[{id:'21',date:'2026-12-03',worker:'Worker A',text:"The support related to Georgia's goals of completing daily activities safely and consistently. Without support, self care could have become harder.",minutes:120,original:{wellbeing:{mood:'worse',energy:'usual'}}},{id:'22',date:'2025-12-03',worker:'Worker B',text:'Previous year shift',minutes:60}];
  const view=mount([first,other],'pack',shifts,true);
  assert.match(view.innerHTML,/Evidence included, 1/);
  assert.match(view.innerHTML,/12 August 2026 to 11 December 2026/);assert.match(view.innerHTML,/Wellbeing/);assert.match(view.innerHTML,/Goal attainment and maintenance/);assert.match(view.innerHTML,/Worse or a challenge/);
  assert.doesNotMatch(view.innerHTML,/First attempt completed|My day notes|Previous year shift|Edit support requirements/);
  view.action('shift-toggle',{shift:'21'});assert.match(view.innerHTML,/Evidence included, 0/);
  view.action('pack-select-all');assert.match(view.innerHTML,/Evidence included, 1/);
});
