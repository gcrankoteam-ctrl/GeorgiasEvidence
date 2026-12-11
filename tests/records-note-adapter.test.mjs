import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adaptPersonalNotes} from '../public/records-note-adapter.js';

const date = '2026-12-03';
const entry = (overrides = {}) => ({id:'a', date, ratings:{}, choices:{}, notes:{}, share:{}, appointment:false, ...overrides});
const row = overrides => adaptPersonalNotes([entry(overrides)])[0];

test('only saved day note shapes enter the output and untouched ratings and controls stay unknown', () => {
  const out = adaptPersonalNotes([null, {date,worker:'example',minutes:60}, entry({date:'2026-02-31'}), entry()]);
  assert.equal(out.length,1);
  for (const key of ['rating','minutes','mood','shade','appointment','outing','social','pain','fatigue','sheet']) assert.equal(out[0][key],null,key);
  assert.equal(out[0].source,'personal');
  assert.equal(row({supportHours:'0'}).minutes,0);
  assert.equal(row({supportHours:1.25}).minutes,75);
  assert.equal(row({supportHours:' '}).minutes,null);
  assert.equal(row({supportHours:1.2}).minutes,null);
  assert.equal(row({supportHours:true}).minutes,null);
});

test('only explicit managed activity and attendance answers yield marks', () => {
  assert.equal(row({choices:{helped:['Groceries','Appointments'], priorities:['Organising an appointment']}, appointmentEvent:{title:'Booked'}}).appointment,null);
  assert.equal(row({choices:{activities:['Groceries','Appointment']}}).outing,null);
  assert.equal(row({choices:{activities:['Went outside','Social connection','Attended an appointment','Changed sheets']}}).appointment,true);
  assert.equal(row({appointment:true}).appointment,true);
  assert.equal(row({choices:{unmanaged:['Attended an appointment']}}).appointment,false);
  assert.equal(row({choices:{activities:['Sheet change'],unmanaged:['Changed sheets']}}).sheet,null);
  assert.equal(row({choices:{activities:['Socialised']}}).social,true);
  assert.equal(row({choices:{activities:['Went outside']}}).outing,true);
});

test('wheel colour, mood words, overall day and individual wellbeing answers remain distinct', () => {
  const r = row({dayRating:'usual', ratings:{regulation:'Harder',fatigue:'Usual',swallowing:'A bit harder',pain:'A bit less'},
    extraDay:{mood:{angle:0,radius:100,darkness:0},notes:{mood:'Settled'}}});
  assert.equal(r.rating,'usual'); assert.equal(r.mood,'Settled'); assert.match(r.shadeColor,/^#[0-9a-f]{6}$/); assert.equal(r.shade,r.shadeColor);
  assert.equal(r.fatigue,false); assert.equal(r.swallow,true); assert.equal(r.pain,false);
  const unrated = row({ratings:{regulation:'Harder',pain:'Other'},extraDay:{mood:{angle:12,radius:101,darkness:0}}});
  assert.equal(unrated.rating,null); assert.equal(unrated.mood,null); assert.equal(unrated.shade,null); assert.equal(unrated.pain,null);
});

test('support and goals retain chosen categories and own wording without exporting private reflections or medication', () => {
  const r = row({assistance:'Prompting', choices:{helped:['Domestic chores'],goals:['Home']}, notes:{goals:'Make lunch.',support:'Prepared lunch.',assistance:'Needed a reminder.',wellbeing:'Felt tired.',outcome:'Sat down to eat.',observation:'Private worker comment',appointmentOutcome:'Unconfirmed appointment'},
    extraDay:{notes:{medication:'Private medication'}}});
  assert.equal(r.goal,'Home\nMake lunch.'); assert.equal(r.assistance,'Prompting'); assert.equal(r.support,'Domestic chores\nNeeded a reminder.');
  assert.equal(r.outcome,'Sat down to eat.\nPrepared lunch.'); assert.equal(r.note,'Felt tired.');
  assert.doesNotMatch(JSON.stringify(r),/Private|Unconfirmed appointment/);
});

test('duplicate dates retain every distinct source and do not sum a day duration twice', () => {
  const a=entry({supportHours:1.5,dayRating:'easier'}), b=entry({id:'b',supportHours:1.5,dayRating:'harder',notes:{goals:'Go to the market.'}});
  const result=adaptPersonalNotes([entry({id:'c',date:'2026-12-02'}),a,a,b]);
  assert.equal(result.length,2); assert.equal(result[1].minutes,90); assert.equal(result[1].rating,null);
  assert.deepEqual(result[1].sourceIds,['a','b']); assert.equal(result[1].goal,'Go to the market.');
  assert.equal(adaptPersonalNotes([a,{...b,supportHours:2}])[0].minutes,null);
});
