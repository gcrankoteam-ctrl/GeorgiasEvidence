import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

test('shade ribbon preserves chronological day positions and blends only adjacent recorded colours', async () => {
  const {shadeTimelineHTML} = await import('../public/records/personal-ratings.js');
  const html = shadeTimelineHTML({
    month:'2026-12', today:'2026-12-13', day:'2026-12-02',
    rows:[
      {date:'2026-12-05',shade:'#306090',shadeColor:'#306090'},
      {date:'2026-12-02',shade:'#a0c0ff',shadeColor:'#a0c0ff'},
      {date:'2026-12-01',shade:'#001040',shadeColor:'#001040'},
      {date:'2026-12-04',shade:'',shadeColor:''},
      {date:'2026-12-06',shade:'<saved label>',shadeColor:'not a valid colour'},
      {date:'2026-12-14',shade:'#ff0000',shadeColor:'#ff0000'},
      {date:'2026-11-30',shade:'#ff0000',shadeColor:'#ff0000'}
    ]
  });
  assert.match(html,/class="pr-shade-ribbon" style="--shade-days:13"/);
  assert.equal((html.match(/<li data-kind=/g)||[]).length,13);
  assert.match(html,/--shade-color:#001040;--shade-start:#001040;--shade-end:#5068a0/);
  assert.match(html,/--shade-color:#a0c0ff;--shade-start:#5068a0;--shade-end:#a0c0ff/);
  assert.match(html,/--shade-color:#306090;--shade-start:#306090;--shade-end:#306090/);
  assert.match(html,/data-date="2026-12-02" aria-controls="personal-tracker" aria-pressed="true"/);
  assert.ok(html.indexOf('data-date="2026-12-01"')<html.indexOf('data-date="2026-12-02"'));
  assert.match(html,/data-kind="absent"><div class="pr-shade-segment" title="3 Dec, No note"/);
  assert.match(html,/data-kind="blank"><button class="pr-shade-segment" type="button" data-personal="timeline-day" data-date="2026-12-04"/);
  assert.match(html,/data-kind="label-only"><button/);
  assert.match(html,/&lt;saved label&gt;/);
  assert.doesNotMatch(html,/14 Dec|data-kind="upcoming"/);
  assert.doesNotMatch(html,/#ff0000|data-date="2026-12-14"|not a valid colour/);
  assert.match(html,/4 days with a recorded shade/);
  const css=await readFile(new URL('../public/records/personal-ratings.css',import.meta.url),'utf8');
  assert.match(css,/linear-gradient\(90deg,var\(--shade-start\) 0%,var\(--shade-color\) 50%,var\(--shade-end\) 100%\)/);
});

test('a completed month keeps every date and a future month invents no days', async () => {
  const {shadeTimelineHTML} = await import('../public/records/personal-ratings.js');
  const prior = shadeTimelineHTML({month:'2026-11',today:'2026-12-13',rows:[]});
  assert.match(prior,/--shade-days:30/);
  assert.equal((prior.match(/<li data-kind="absent"/g)||[]).length,30);
  const future = shadeTimelineHTML({month:'2027-01',today:'2026-12-13',rows:[]});
  assert.doesNotMatch(future,/pr-shade-ribbon|<li data-kind=/);
});


test('every elapsed day has its weekday and ordinal date, including Sundays and teen dates', async () => {
  const {shadeTimelineHTML} = await import('../public/records/personal-ratings.js');
  const html=shadeTimelineHTML({month:'2026-12',today:'2026-12-31',rows:[]});
  const ticks=[...html.matchAll(/class="pr-shade-tick" aria-hidden="true"><span>([^<]+)<\/span><span>([^<]+)<\/span>/g)].map(m=>[m[1],m[2]]);
  assert.equal(ticks.length,31);
  assert.deepEqual(ticks.slice(0,6),[['Tue','1st'],['Wed','2nd'],['Thu','3rd'],['Fri','4th'],['Sat','5th'],['Sun','6th']]);
  assert.deepEqual(ticks.slice(10,13).map(t=>t[1]),['11th','12th','13th']);
  assert.deepEqual(ticks.slice(20,23).map(t=>t[1]),['21st','22nd','23rd']);
  assert.deepEqual(ticks[30],['Thu','31st']);
});
