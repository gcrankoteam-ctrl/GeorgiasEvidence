import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarWithAwayPolicy,awayPolicyResponse} from '../lib/calendar-away.mjs';
import {createHandler} from '../deno-server.mjs';
const E=(id,title,type,day,extra={})=>({id,title,type,day,until:day,time:'09:00',hours:2,etag:'original',canEdit:true,...extra});
const participant='Participant';
const day=(number,events)=>({number,lines:events.map(e=>e.title+' · '+e.time),lineMetadata:Object.fromEntries(events.map(e=>[e.title+' · '+e.time,{title:e.title,type:e.type,eventId:e.id,isShift:!['Away','Appointment','Activity'].includes(e.type)}]))});
const fixture=()=>{
 const regular=E('r','Worker A','Regular','2026-12-21'),additional=E('x','Worker A','Additional','2026-12-21',{time:'14:00'}),other=E('r2','Worker B','Support','2026-12-21'),appointment=E('appt','Provider','Appointment','2026-12-21'),a=E('away','Worker A away','Away','2026-12-21',{until:'2026-12-22'}),p=E('owner',participant+' away','Away','2026-12-22',{until:'2026-12-23'}),next=E('next','Worker A','Regular','2026-12-22'),extra=E('extra','Worker B','Additional','2026-12-23'),resume=E('resume','Worker A','Regular','2026-12-24'),done=E('done','Worker C','Regular','2026-12-23'),activity=E('activity','Outing','Activity','2026-12-23');
 return {monthKey:'2026-12',events:[regular,additional,other,appointment,a,p,next,extra,resume,done,activity],labels:[regular,a,p,next],days:[day(21,[regular,additional,other,appointment,a]),day(22,[next,p]),day(23,[extra,done,activity]),day(24,[resume])],supportNotes:[{day:'2026-12-23',worker:'Worker C',text:'Completed shift note'}]};
};
test('worker absence only suppresses that worker’s regular shift; participant absence cancels all uncompleted shifts',()=>{
 const source=fixture(),c=calendarWithAwayPolicy(source,participant);
 assert.equal(c.events.some(e=>e.id==='r'),false);
 for(const id of ['x','r2','appt','away','owner','resume','done','activity'])assert.ok(c.events.some(e=>e.id===id),id);
 assert.ok(!c.events.some(e=>e.id==='next'||e.id.startsWith('away-cancelled:next:')));
 for(const id of ['extra']){
   assert.ok(!c.events.some(e=>e.id===id));
   const cancelled=c.events.find(e=>e.id.startsWith('away-cancelled:'+id+':'));
   assert.equal(cancelled.type,'Cancelled');assert.equal(cancelled.canEdit,false);assert.equal(cancelled.description,'Participant is away');
 }
 assert.doesNotMatch(c.days[1].lines.join(' '),/Worker A - cancelled|Worker A · 09:00/);
 assert.match(c.days[2].lines.join(' '),/Worker B - cancelled/);
 assert.match(c.days[0].lines.join(' '),/Worker A · 14:00/);
 assert.doesNotMatch(c.days[0].lines.join(' '),/Worker A · 09:00.*Worker A · 14:00/);
 assert.deepEqual(c.supportNotes,source.supportNotes);
 assert.ok(source.events.some(e=>e.id==='r'&&e.type==='Regular'));
 assert.ok(!c.labels.some(e=>e.id==='r'));
 const restored=calendarWithAwayPolicy({...source,events:source.events.filter(e=>e.type!=='Away'),labels:source.labels.filter(e=>e.type!=='Away')},participant);
 assert.ok(restored.events.some(e=>e.id==='r'&&e.type==='Regular'));
 assert.ok(restored.events.some(e=>e.id==='next'&&e.type==='Regular'));
});
test('response transforms calendar reads only and preserves receipt and other result fields',async()=>{
 const response=new Response(JSON.stringify({result:{calendar:fixture(),untouched:'yes'},cacheNote:'ok'}),{headers:{'content-type':'application/json'}});
 const payload=await (await awayPolicyResponse(response,participant)).json();
 assert.equal(payload.result.calendar.awayPolicyApplied,true);
 assert.equal(payload.result.untouched,'yes');assert.equal(payload.cacheNote,'ok');
 const receipt=new Response(JSON.stringify({result:{saved:true}}),{headers:{'content-type':'application/json'}});
 assert.deepEqual(await (await awayPolicyResponse(receipt,participant)).json(),{result:{saved:true}});
});
test('server calls the absence policy and app document bypasses old overbroad filter',async()=>{
 const handler=createHandler({readFile:async()=>new TextEncoder().encode('<head></head><body></body>'),apiHandler:async()=>new Response(JSON.stringify({result:fixture()}),{headers:{'content-type':'application/json'}})});
 const result=await handler(new Request('https://example.test/app.html'));
 assert.match(await result.text(),/awayPolicyApplied/);
});

 test('renamed joint trip still cancels every support shift throughout the absence',()=>{
 const source=fixture();
 const renamed=source.events.find(e=>e.id==='owner');
 renamed.title="Participant and Worker B's trip away";
 const c=calendarWithAwayPolicy(source,participant);
 assert.ok(!c.events.some(e=>e.id==='next'||e.id.startsWith('away-cancelled:next:')));
 for(const id of ['extra'])assert.ok(c.events.find(e=>e.id.startsWith('away-cancelled:'+id+':')&&e.description==='Participant is away'));
 assert.ok(c.events.some(e=>e.id==='activity'));
 assert.ok(c.events.some(e=>e.id==='resume'));
 assert.ok(c.events.some(e=>e.id==='done'));
 renamed.title="Worker B and Participant's trip away";
 assert.ok(calendarWithAwayPolicy(source,participant).events.some(e=>e.id.startsWith('away-cancelled:extra:')));
 renamed.title='Worker B away';renamed.description='Visiting Participant';
 assert.ok(calendarWithAwayPolicy(source,participant).events.some(e=>e.id==='extra'));
 renamed.title='Road trip';renamed.originalPerson=participant;
 assert.ok(calendarWithAwayPolicy(source,participant).events.some(e=>e.id.startsWith('away-cancelled:extra:')));
 });

 test('overlapping worker and participant absence does not cancel a shift that was already removed',()=>{
 const a=E('absence','Worker A away','Away','2026-12-18',{until:'2027-03-01'}),p=E('participant',participant+' away','Away','2026-12-22',{until:'2026-12-27'}),r=E('r','Worker A','Regular','2026-12-22'),b=E('b','Worker B','Regular','2026-12-22'),x=E('x','Worker A','Additional','2026-12-22',{time:'13:00'});
 const source={monthKey:'2026-12',days:[day(22,[a,p,r,b,x])],events:[a,p,r,b,x],labels:[a,p,r,b,x]};
 const c=calendarWithAwayPolicy(source,participant);
 assert.ok(c.events.some(e=>e.id==='absence'));
 assert.ok(!c.events.some(e=>e.id==='r'||e.id.startsWith('away-cancelled:r:')));
 assert.ok(!c.labels.some(e=>e.id==='r'||e.id.startsWith('away-cancelled-label:r:')));
 assert.ok(c.events.some(e=>e.id.startsWith('away-cancelled:b:')));
 assert.ok(c.events.some(e=>e.id.startsWith('away-cancelled:x:')));
 assert.doesNotMatch(c.days[0].lines.join(' '),/Worker A - cancelled · 09:00/);
 });
