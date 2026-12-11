import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {summary} from '../lib/handover.mjs';
import {validateRecord} from '../lib/personal-records.mjs';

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
    ';({blankDay, privateDayTextMarkup, dayMarkup, wire, sharedDay, dailyRecord, asDaily, handoverDraftText})', scope);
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

test('typing, editing and clearing update the private preview and the handover email independently of Sunday selections', () => {
  const {api, day} = setup();
  day.ratings.regulation = 'Usual';
  const field = {value: api.handoverDraftText(day), dataset: {}, matches: s => s === '[data-handover-draft-text]'};
  const preview = {innerHTML: ''};
  const root = {
    querySelector: selector => selector === '[data-private-day-text]' ? preview : selector === '[data-handover-draft-text]' ? field : null,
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
  assert.match(field.value, /Private note about a concern/);
  assert.match(field.value, /Changed outcome\./);
  assert.doesNotMatch(field.value, /First line/);
  assert.equal(summary(api.dailyRecord(day), day.date).join('\n\n'), field.value);
  field.value = 'My chosen email wording.';
  root.oninput({target: field});
  assert.match(preview.innerHTML, /My chosen email wording\./);
  assert.deepEqual(summary(api.dailyRecord(day), day.date), ['My chosen email wording.']);
  type({extraNote: 'risks'}, '');
  assert.doesNotMatch(preview.innerHTML, /Private note about a concern/);
  assert.match(preview.innerHTML, /Changed outcome\./);
  assert.equal(field.value, 'My chosen email wording.');
  type({extraNote: 'medication'}, 'New text after my edit.');
  assert.match(field.value, /My chosen email wording\./);
  assert.match(field.value, /New text after my edit\./);
  assert.doesNotMatch(field.value, /Private note about a concern|Changed outcome/);
  type({extraNote: 'medication'}, 'Corrected medication note.');
  assert.doesNotMatch(field.value, /New text after my edit/);
  assert.equal(field.value.split('Corrected medication note.').length, 2);
  assert.equal(summary(api.dailyRecord(day), day.date).join('\n\n'), field.value);
  root.onclick({target: {closest: () => ({dataset: {handoverReset: ''}})}});
  assert.match(field.value, /mood was about the same as usual/);
  assert.match(field.value, /Changed outcome/);
  assert.match(field.value, /Corrected medication note/);
  assert.doesNotMatch(field.value, /My chosen email wording|Private note about a concern/);
});

test('all written My day fields reach the existing email box and the scheduled email', () => {
  const {api, day} = setup();
  day.ratings.regulation = 'Usual';
  const field = {value: api.handoverDraftText(day), dataset: {}, matches: s => s === '[data-handover-draft-text]'};
  const root = {querySelector: s => s === '[data-handover-draft-text]' ? field : null, querySelectorAll: () => []};
  const picker = {querySelector: () => ({}), querySelectorAll: () => []};
  api.wire(root);
  const type = (dataset, value) => root.oninput({target: {
    value, dataset, matches: () => false, setCustomValidity() {}, closest: s => s === '.records-person-picker' ? picker : null
  }});
  const fields = ['supportPerson', 'wellbeing', 'appointment', 'appointmentOutcome', 'support', 'assistance',
    'unmanaged', 'observation', 'goals', 'outcome', 'priorities', 'tomorrow', 'handover'];
  const values = [];
  for (const [index, key] of fields.entries()) {
    const value = 'My answer about ' + key + '.' + (index > 0 && index < 5 ? ' More detail.'.repeat(25) : '');
    type({dayNote: key}, value);
    values.push(value);
  }
  for (const key of ['medication', 'risks']) {
    const value = 'My answer about ' + key + '.\nA second line, including <example> & text.';
    type({extraNote: key}, value);
    values.push(value);
  }
  assert.match(field.value, /mood was about the same as usual/);
  for (const value of values) assert.equal(field.value.split(value).length, 2, 'written answer appears once: ' + value);
  assert.ok(field.value.length > 1000);
  const record = validateRecord(api.dailyRecord(day));
  assert.equal(summary(record, day.date).join('\n\n'), field.value);
  assert.equal(api.handoverDraftText(api.asDaily(record)), field.value);
  const edited = field.value + '\n\nMy final sentence.';
  field.value = edited;
  root.oninput({target: field});
  const savedEdit = validateRecord(api.dailyRecord(day));
  assert.equal(summary(savedEdit, day.date).join('\n\n'), edited);
  assert.equal(api.handoverDraftText(api.asDaily(savedEdit)), edited);
  assert.deepEqual(summary(record, '2026-12-10'), []);
  assert.equal(api.sharedDay(day, 'sunday'), '');
});

test('editing one field in an older saved entry only enrolls that field in the email', () => {
  const {api, day, scope} = setup();
  day.notes = {wellbeing: 'Older private wellbeing answer.', supportPerson: 'Prefilled name', goals: 'Former goal.'};
  day.extraDay = {notes: {risks: 'An older private concern.'}};
  day.ratings.regulation = 'Usual';
  delete day.handoverTextFields;
  scope.dailyDraft = api.asDaily(validateRecord(api.dailyRecord(day)));
  const field = {value: api.handoverDraftText(scope.dailyDraft)};
  const root = {querySelector: s => s === '[data-handover-draft-text]' ? field : null, querySelectorAll: () => []};
  api.wire(root);
  for (const value of ['New goal.', 'Final goal.']) {
    root.oninput({target: {dataset: {dayNote: 'goals'}, value, matches: () => false, closest: () => null}});
  }
  const persisted = validateRecord(api.dailyRecord(scope.dailyDraft));
  const reopened = api.asDaily(persisted);
  assert.deepEqual(Array.from(reopened.handoverTextFields), ['notes.goals']);
  assert.equal(reopened.notes.wellbeing, day.notes.wellbeing);
  assert.equal(reopened.extraDay.notes.risks, day.extraDay.notes.risks);
  assert.match(field.value, /Goal details\nFinal goal\./);
  assert.doesNotMatch(field.value, /Older private|older private|Prefilled name|Former goal|New goal/);
  assert.equal(summary(persisted, day.date).join('\n\n'), field.value);
});

test('a small edit to a long handover survives save and reopen with its paragraph spacing', () => {
  const {api, day} = setup();
  const field = {value: '', dataset: {}, matches: s => s === '[data-handover-draft-text]'};
  const root = {querySelector: s => s === '[data-handover-draft-text]' ? field : null, querySelectorAll: () => []};
  api.wire(root);
  for (const key of ['wellbeing', 'support', 'assistance', 'goals', 'outcome', 'priorities', 'observation', 'unmanaged', 'tomorrow']) {
    const value = key + '. ' + 'Written detail. '.repeat(30) + 'End.';
    assert.ok(value.length <= 500);
    root.oninput({target: {dataset: {dayNote: key}, value, matches: () => false, closest: () => null}});
  }
  const original = validateRecord(api.dailyRecord(day));
  assert.ok(original.outcome.length + field.value.length > 8000, 'storing a full second copy would exceed the record limit');
  const expected = 'Personal introduction.\n\n\n  A second paragraph.\n\n' + field.value;
  field.value = expected;
  root.oninput({target: field});
  const saved = validateRecord(api.dailyRecord(day));
  assert.ok(saved.outcome.length <= 8000);
  assert.equal(api.handoverDraftText(api.asDaily(saved)), expected);
  assert.equal(summary(saved, day.date).join('\n\n'), expected);
});

test('adding earlier written answers stages them once alongside custom email wording until the next save', () => {
  const {api, day, scope} = setup();
  day.notes = {support: 'My earlier support note.', goals: 'My earlier goal.', priorities: ' '};
  day.extraDay = {notes: {medication: 'My earlier medication detail.'}};
  day.handoverOverride = 'My custom introduction.';
  const original = validateRecord(api.dailyRecord(day));
  scope.rows = [original];
  scope.dailyDraft = api.asDaily(original);
  const answers = [day.notes.support, day.notes.goals, day.extraDay.notes.medication];
  const field = {value: api.handoverDraftText(scope.dailyDraft), focus() {}};
  assert.equal(field.value, day.handoverOverride);
  assert.match(api.dayMarkup(), /data-add-earlier-answers/);
  const root = {querySelector: s => s === '[data-handover-draft-text]' ? field : null, querySelectorAll: () => []};
  api.wire(root);
  const button = {dataset: {addEarlierAnswers: ''}};
  const click = () => root.onclick({target: {closest: () => button}});
  click();
  assert.equal(scope.dirty, true);
  assert.equal(button.hidden, true);
  const staged = field.value;
  assert.ok(staged.startsWith(day.handoverOverride));
  for (const answer of answers) assert.equal(staged.split(answer).length, 2);
  assert.deepEqual(summary(original, day.date), [day.handoverOverride]);
  click();
  assert.equal(field.value, staged);
  const saved = validateRecord(api.dailyRecord(scope.dailyDraft));
  scope.rows = [saved];
  scope.dailyDraft = api.asDaily(saved);
  assert.equal(api.handoverDraftText(scope.dailyDraft), staged);
  assert.equal(summary(saved, day.date).join('\n\n'), staged);
  assert.doesNotMatch(api.dayMarkup(), /data-add-earlier-answers/);
});
