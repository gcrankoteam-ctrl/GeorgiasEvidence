const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const source=fs.readFileSync('public/calendar-input.js','utf8');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
test('Edit event markup opens the exact event ID after HTML parsing',()=>{
 for(const id of ['event123','event_20261121T080000Z','quotes"and\'&<tag>']){
  const event={id,canEdit:true,title:'Test',type:'Activity',day:'2026-11-21'};
  const context=vm.createContext({esc,data:{calendar:{}},calendarDayDisplayModel:()=>({events:[event],shifts:[],notesByEvent:new Map(),labelsByEvent:new Map()}),calendarActivityHeading:()=> 'Activity',calendarEventLabels:{Activity:'Activity'},calendarEntryType:t=>t,calendarDetailTextBlocks:()=>[]});
  vm.runInContext(source.slice(source.indexOf('function calendarEventInputs('),source.indexOf('// Clicking the backdrop')),context);
  const html=context.calendarEventInputs({});
  const parser="import sys,json\nfrom html.parser import HTMLParser\nclass P(HTMLParser):\n def handle_starttag(self,tag,attrs):\n  if tag=='button': print(json.dumps(dict(attrs).get('onclick')))\nP().feed(sys.stdin.read())";
  const handler=JSON.parse(execFileSync('python3',['-c',parser],{input:html,encoding:'utf8'}).trim());
  let args;vm.runInNewContext(handler,{openGoogleCalendarInput:(...values)=>{args=values;}});
  assert.deepEqual(args,['',id]);
 }
});
function saving(){
 const requests=[],timers=[],status={textContent:''},button={disabled:false};
 const form={dataset:{},elements:[button],isConnected:true,querySelector:()=>status,reset(){}};
 const runner=(success,failure)=>({withSuccessHandler:fn=>runner(fn,failure),withFailureHandler:fn=>runner(success,fn),SUPPORT_APP_calendarEventSave:input=>requests.push({input,success,failure})});
 const ctx=vm.createContext({exampleMode:false,google:{script:{run:runner()}},setTimeout:fn=>timers.push(fn),calendarActionUnavailable:()=>false,document:{getElementById:()=>null,querySelectorAll:()=>[]},calendarRefreshAfterSavedChange(){},data:{calendar:{monthKey:'2026-11'}},refresh(){}});
 vm.runInContext(source.slice(source.indexOf('function saveCalendarInput('),source.indexOf('\n}',source.indexOf('function saveCalendarInput('))+2),ctx);
 return {ctx,requests,timers,status,button,form};
}
test('busy edit retries with original identity and double clicks do not duplicate requests',()=>{
 const a=saving(),input={id:'existing',etag:'version',scheduleVersion:'s1',requestId:'retry1'};
 a.ctx.saveCalendarInput(a.form,'SUPPORT_APP_calendarEventSave',input);
 a.ctx.saveCalendarInput(a.form,'SUPPORT_APP_calendarEventSave',input);
 assert.equal(a.requests.length,1);
 a.requests[0].failure(Error('Another workbook update is running'));
 assert.equal(a.timers.length,1);a.timers[0]();
 assert.equal(a.requests[1].input,input);
 assert.equal(a.requests[1].input.id,'existing');
});
test('lost response retains edit and does not automatically repeat an uncertain write',()=>{
 const a=saving(),input={id:'existing',requestId:'retry1'};
 a.ctx.saveCalendarInput(a.form,'SUPPORT_APP_calendarEventSave',input);
 a.requests[0].failure(Error('Network unavailable'));
 assert.equal(a.requests.length,1);assert.equal(a.timers.length,0);
 assert.equal(a.button.disabled,false);assert.match(a.status.textContent,/retained/);
});
