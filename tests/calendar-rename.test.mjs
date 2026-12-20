import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/calendar-input.js',import.meta.url),'utf8');
const start=source.indexOf('function calendarCanRenameEvent('),end=source.indexOf('// Cancellation uses the existing version-checked save',start);
const f=runInNewContext(source.slice(start,end)+';({calendarCanRenameEvent,calendarRenameInput,calendarRenameButton})',{esc:value=>String(value).replace(/"/g,'&quot;')});
const event={id:'calendar-1',etag:'version-1',scheduleVersion:'schedule',canEdit:true,type:'Appointment',title:'Old appointment',day:'2026-12-21',time:'10:30',hours:1.5,allDay:false,support:'Supported',description:'Keep these notes.\nWebsite label: Appointment'};
test('name-only save retains category, dates, duration, support, notes and original version',()=>{
 const x=f.calendarRenameInput(event,'New appointment','request');
 assert.equal(x.title,'New appointment');assert.equal(x.id,event.id);assert.equal(x.etag,event.etag);assert.equal(x.type,event.type);assert.equal(x.day,event.day);assert.equal(x.time,event.time);assert.equal(x.hours,event.hours);assert.equal(x.support,event.support);
 assert.equal(x.description,'Keep these notes.');assert.equal(x.requestId,'request');
 assert.equal(x.covering,false);assert.equal(event.title,'Old appointment');
 assert.match(f.calendarRenameButton(event),/Rename/);
});
test('all day ranges and real cancelled activity metadata survive renaming',()=>{
 const e={...event,type:'Cancelled',originalEventType:'Activity',originalPerson:'Original',allDay:true,until:'2026-12-24'};
 const x=f.calendarRenameInput(e,'Renamed','request');
 assert.equal(x.type,'Cancelled');assert.equal(x.originalEventType,'Activity');assert.equal(x.originalPerson,'Original');assert.equal(x.until,'2026-12-24');assert.equal(x.time,'');assert.equal(x.hours,'');
});
test('read-only, virtual cancellations, and regular shifts are not renamed as ordinary events',()=>{
 for(const item of [{...event,canEdit:false},{...event,etag:''},{...event,derivedAwayCancellation:true},{...event,type:'Regular'},{...event,type:'Other',isShift:true}]){
  assert.equal(f.calendarCanRenameEvent(item),false);assert.equal(f.calendarRenameButton(item),'');assert.throws(()=>f.calendarRenameInput(item,'name','request'));
 }
 assert.throws(()=>f.calendarRenameInput(event,'  ','request'));
 assert.throws(()=>f.calendarRenameInput(event,'a'.repeat(201),'request'));
 assert.ok(f.calendarCanRenameEvent({...event,type:'Other',isShift:false}));
});

test('rename an editable away event preserves its absence dates and category',()=>{
 const away={...event,title:'Worker A',type:'Away',allDay:true,until:'2026-12-27',isShift:true};
 assert.equal(f.calendarCanRenameEvent(away),true);
 assert.match(f.calendarRenameButton(away),/Rename/);
 const x=f.calendarRenameInput(away,'Worker B','request');
 assert.equal(x.title,'Worker B');assert.equal(x.originalPerson,'Worker B');assert.equal(x.type,'Away');assert.equal(x.day,away.day);assert.equal(x.until,away.until);assert.equal(x.allDay,true);
 assert.match(source,/This changes which shifts the absence rule affects/);
});

test('away rename confirmation checks both returned event name and person before reporting success',()=>{
 const prefix=source.slice(0,source.indexOf('function calendarRefreshAfterSavedChange'));
 const sandbox={calendarLastSaveMessage:'',document:{querySelectorAll:()=>[]}};
 const check=runInNewContext(prefix+';({set:(x)=>calendarRenameVerification=x,get:()=>calendarLastSaveMessage,check:calendarCheckRenamedEvent})',sandbox);
 check.set({id:'a',title:'Worker B',away:true,month:'2026-12',attempts:0});
 check.check({monthKey:'2026-12',events:[{id:'a',title:'Worker A away',originalPerson:'Worker A'}]});
 assert.match(check.get(),/Waiting/);
 check.check({monthKey:'2026-12',events:[{id:'a',title:'Worker B away',originalPerson:'Worker A'}]});
 assert.match(check.get(),/Waiting/);
 check.check({monthKey:'2026-12',events:[{id:'a',title:'Worker B away',originalPerson:'Worker B'}]});
 assert.match(check.get(),/Name updated/);
});
