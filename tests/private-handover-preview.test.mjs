import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {summary} from '../lib/handover.mjs';

const source = readFileSync(new URL('../public/personal.js', import.meta.url), 'utf8');
const helpers = source.slice(source.indexOf('  const recordTabs='), source.indexOf('  function main(){'));
const events = source.slice(source.indexOf('  function wire(el){'), source.indexOf('  async function saveDay(){'));
const entities = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};

function setup() {
  const scope = {
    crypto, formatDate: String, safe: value => String(value ?? '').replace(/[&<>"']/g, c => entities[c]),
    dayOpen: new Set([0, 1, 2]), dayMessage: '', dirty: false, saving: false,
    showDayPreview: true, rows: [], effects: {}, data: null, monthSourceData: null
  };
  const api = runInNewContext(helpers + events +
    ';({blankDay, privateDayTextMarkup, dayMarkup, wire, sharedDay, dailyRecord, handoverDraftText})', scope);
  const day = scope.dailyDraft = api.blankDay('2026-12-09');
  return {api, day, scope};
}

test('private preview includes current and legacy written answers, including nested notes and custom handover text', () => {
  const {api, day} = setup();
  const fields = ['wellbeing', 'appointment', 'appointmentOutcome', 'supportPerson', 'support',
    'assistance', 'unmanaged', 'appreciation', 'observation', 'goals', 'outcome', 'priorities', 'tomorrow', 'handover'];
  day.notes = Object.fromEntries(fields.map(key => [key, 'Written answer for ' + key + '.']));
  day.extraDay = {notes: {mood: 'My mood note.', medication: 'My medication note.', risks: 'My worries note.'}};
  day.handoverOverride = 'My edited handover.';
  const markup = api.privateDayTextMarkup(day);
  for (const answer of [...Object.values(day.notes), ...Object.values(day.extraDay.notes), day.handoverOverride]) {
    assert.ok(markup.includes(answer), answer);
  }
  const rendered = api.dayMarkup();
  assert.match(rendered, /data-private-day-text/);
  assert.ok(rendered.includes(markup), 'the open preview renders the current answers');
});

test('private preview ignores blank answers and generated wording and only displays the selected day', () => {
  const {api, day, scope} = setup();
  const empty = api.privateDayTextMarkup(day);
  day.notes.wellbeing = ' \n\t ';
  day.extraDay = {notes: {risks: '\t'}};
  day.handoverOverride = '';
  assert.equal(api.privateDayTextMarkup(day), empty);
  delete day.handoverOverride;
  day.ratings.regulation = 'Harder';
  day.choices.pace = ['A slower pace'];
  assert.ok(api.handoverDraftText(day).length > 0);
  assert.equal(api.privateDayTextMarkup(day), empty);
  day.notes.wellbeing = 'This is from Wednesday.';
  scope.rows = [api.dailyRecord(day)];
  scope.dailyDraft = api.blankDay('2026-12-10');
  assert.doesNotMatch(api.dayMarkup(), /This is from Wednesday\./);
  assert.equal(api.privateDayTextMarkup(scope.dailyDraft), empty);
});

test('typing, editing and clearing update the private preview without adding notes to shared drafts or scheduled mail', () => {
  const {api, day} = setup();
  day.ratings.regulation = 'Usual';
  const initialMail = summary(api.dailyRecord(day), day.date);
  const preview = {innerHTML: ''};
  const root = {
    querySelector: selector => selector === '[data-private-day-text]' ? preview : null,
    querySelectorAll: () => []
  };
  api.wire(root);
  const type = (dataset, value, selector) => root.oninput({target: {
    dataset, value, matches: s => s === selector, closest: () => null
  }});
  type({dayNote: 'outcome'}, 'First line.\nSecond line <example> & text.');
  assert.match(preview.innerHTML, /First line\.(?:\r?\n|<br\s*\/?>)Second line &lt;example&gt; &amp; text\./);
  assert.doesNotMatch(preview.innerHTML, /<example>/);
  type({extraNote: 'risks'}, 'Private note about a concern.');
  assert.match(preview.innerHTML, /Private note about a concern\./);
  type({dayNote: 'outcome'}, 'Changed outcome.');
  assert.doesNotMatch(preview.innerHTML, /First line/);
  assert.match(preview.innerHTML, /Changed outcome\./);
  assert.equal(api.sharedDay(day, 'sunday'), '');
  assert.equal(api.sharedDay(day, 'handover'), '');
  assert.deepEqual(summary(api.dailyRecord(day), day.date), initialMail);
  type({}, 'My chosen email wording.', '[data-handover-draft-text]');
  assert.match(preview.innerHTML, /My chosen email wording\./);
  assert.deepEqual(summary(api.dailyRecord(day), day.date), ['My chosen email wording.']);
  type({extraNote: 'risks'}, '');
  assert.doesNotMatch(preview.innerHTML, /Private note about a concern/);
  assert.match(preview.innerHTML, /Changed outcome\./);
});
