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
  querySelector() { return {focus() {}}; }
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
  function mount(notes) {
    mountPersonalReview({host,notes,month:'2026-12',today:'2026-12-11',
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
  view.action('section',{section:'ratings'});
  assert.match(view.innerHTML, /2 days rated in December 2026/);
  view.action('rating',{rating:'harder'});
  assert.match(view.innerHTML, /Clear rating/);
  assert.match(view.innerHTML, /First attempt completed/);
  assert.doesNotMatch(view.innerHTML, /Later attempt completed/);
  view.action('ratings-mode',{mode:'time'});
  assert.match(view.innerHTML, /2 days with recorded support time/);
  view.action('section',{section:'shades'});
  assert.match(view.innerHTML,/data-personal="timeline-day" data-date="2026-12-03"/);
  view.action('timeline-day',{date:first.date});
  assert.match(view.innerHTML, /Open original note 2/);
  view.action('edit',{date:first.date,noteIndex:'1'});
  assert.deepEqual(opened, [[first.date,second.id]]);
  view.action('today');
  assert.deepEqual(added,['2026-12-11']);
  view.action('section',{section:'summaries'});
  assert.match(view.innerHTML, /Practise a task/);
  view.action('open-day',{date:other.date});
  assert.match(view.innerHTML, /Later attempt completed/);
  view.action('month',{value:'2026-11'},'change');
  assert.deepEqual(months,['2026-11']);
  assert.match(view.innerHTML, /No day notes for this month/);
});

test('a refresh uses current saved notes and relocking drops selections across sessions', t => {
  const {host,mount} = withReview(t);
  const view = mount([first,other]);
  view.action('section',{section:'pack'});
  view.action('pack-toggle',{date:first.date});
  assert.match(view.innerHTML, /class="pp-evidence"/);
  assert.match(view.innerHTML, /First attempt completed/);
  mount([{...first, notes:{outcome:'Updated outcome'}}]);
  assert.match(view.innerHTML, /Updated outcome/);
  assert.doesNotMatch(view.innerHTML, /First attempt completed|2026-12-08/);
  mount([other]);
  assert.doesNotMatch(view.innerHTML, /class="pp-evidence"|Updated outcome/);
  view.action('pack-toggle',{date:other.date});
  clearPersonalReview(host);
  assert.deepEqual(host.shadowRoot.children, []);
  const next = mount([other]);
  next.action('section',{section:'pack'});
  assert.doesNotMatch(next.innerHTML, /class="pp-evidence"/);
  assert.match(next.innerHTML, /data-personal="pack-download" disabled/);
  mount([]);
  assert.doesNotMatch(next.innerHTML, /Later attempt completed|2026-12-08|class="pp-choice"/);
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
