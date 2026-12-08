import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const src=readFileSync(new URL('../public/ui-invoice-patch.js',import.meta.url),'utf8');
const first=src.indexOf('(function attachRecordPdfExport(){');
const summary=runInNewContext(src.slice(src.indexOf('  const list=',first),src.indexOf('  function highlightEvidenceText',first))+
  src.slice(src.indexOf('  function reportNoteDateKey'),src.indexOf('  function reportNotesHeading'))+'\nreportNotesSummary');
const note=(day,text)=>({dateKey:'2026-12-0'+day,worker:'Worker',hours:2,text});

test('outcomes are dated excerpts from final shift notes inside the support summary',()=>{
  const result=summary([note(1,'I helped with travel. Georgia attended the appointment, but needed to rest afterwards.'),
    note(2,'With this support, Georgia was able to send the <draft> & reply.'),
    note(3,'Chores and meals took less effort and were safer with help.')]);
  assert.match(result,/Summary of recorded support.*3 shifts.*What was achieved/);
  assert.ok(result.includes('1 December 2026. Georgia attended the appointment, but needed to rest afterwards.'));
  assert.ok(result.includes('2 December 2026. With this support, Georgia was able to send the &lt;draft&gt; &amp; reply.'));
  assert.ok(result.includes('3 December 2026. Chores and meals took less effort and were safer with help.'));
  assert.ok(result.endsWith('</p></section>'));
});

test('no achievement is inferred from tasks, goals, plans, risks or private fields',()=>{
  const result=summary([{...note(1,'I helped with laundry. Georgia could attend if transport were arranged.'),
    activities:'Georgia finished the laundry.',enabled:'Georgia attended a meeting.',goals:'Georgia completed an application.'},
    note(2,'Without support, Georgia might miss an appointment. Georgia was able to attend only if transport arrived.'),
    note(3,'Georgia was not able to attend. Georgia managed to finish?'),
    note(4,'With this support, Georgia could have attended a meeting.'),
    {text:'Georgia completed an application.'}]);
  assert.doesNotMatch(result,/What was achieved|finished the laundry|completed an application/);
  assert.equal(summary([]),'');
});

test('examples are limited, deduplicated and drawn from distinct shifts',()=>{
  const result=summary([note(1,'Georgia finished writing.'),note(2,'Georgia finished writing.'),
    note(3,'Georgia submitted the form. Georgia booked a taxi.'),note(4,'Georgia attended a meeting.'),
    note(5,'Georgia could save energy for work, creative projects and cultural activities.')]);
  const examples=result.split('What was achieved</h3>')[1];
  assert.equal(examples.match(/<p /g).length,3);
  assert.match(examples,/2 December 2026. Georgia finished writing/);
  assert.doesNotMatch(examples,/1 December|booked a taxi|5 December/);
});
