const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const fixture=JSON.parse(fs.readFileSync('qa/calendar-loading.fixture.json','utf8'));

function app(version='after'){
 const elements=new Map();
 const element=id=>{if(!elements.has(id))elements.set(id,{textContent:'',hidden:true,disabled:false,innerHTML:''});return elements.get(id);};
 const classes=new Set();
 const requests=[];
 const runner=(success,failure)=>({withSuccessHandler:fn=>runner(fn,failure),withFailureHandler:fn=>runner(success,fn),SUPPORT_APP_calendarMonth:key=>requests.push({key,success,failure})});
 const run=runner();let refreshes=0,renders=0;
 const oldCalendar={monthKey:'2026-10',days:[],events:[],source:'google-calendar-and-support-notes'};
 const context=vm.createContext({window:{location:{hash:''},google:{script:{run}}},google:{script:{run}},document:{body:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}},getElementById:element},view:'calendar',data:{calendar:oldCalendar},journalLoading:false,journalRequest:0,fullDataLoaded:false,fullDataLoading:false,exampleMode:false,isSubmitting:false,formDirty:false,invoiceHistoryMode:false,titles:{support:['Support and Funding',''],calendar:['Calendar','']},content:element('content'),nav(){},connectSubmit(){},supportMonthControl(){},calendar(){},setConnectedStatus(){},melbourneToday:()=> '2026-11-05',esc:s=>String(s),supportCardMarkup:()=>'',fundingAwarenessPanel:()=>'',functionalityChart:()=>'',link:()=>'',worthNotingEntries:()=>'',journalView:()=>'',confirm:()=>true});
 context.render=()=>{renders++;if(context.view==='support')context.support();};
 context.refresh=()=>{if(context.journalLoading)return;if(context.view==='calendar')return context.window.loadGoogleCalendarMonth('2026-11');refreshes++;context.fullDataLoading=true;};
 vm.runInContext(fixture[version]+'\n'+fixture.loader,context);
 return {context,requests,classes,element,oldCalendar,get refreshes(){return refreshes;},get renders(){return renders;},reply(index,result){try{requests[index].success(result);}catch(error){requests[index].failure(error);}}};
}
const november=()=>({monthKey:'2026-11',month:'November 2026',days:[],events:[],source:'google-calendar-and-support-notes'});

test('reproduces the reported stories error with the previous release',()=>{
 const a=app('before');a.context.window.loadGoogleCalendarMonth('2026-11');a.context.go('support');a.reply(0,november());
 assert.match(a.element('banner-message').textContent,/reading 'stories'/);
 assert.equal(a.element('banner-title').textContent,'Could not load the calendar.');
 assert.equal(a.refreshes,0);
});
test('support placeholders render safely before support stories arrive',()=>{
 const a=app();for(const data of [null,{}, {calendar:november()}, {support:{}}, {support:{stories:null}}]){a.context.data=data;assert.doesNotThrow(()=>a.context.support());}
 a.context.data={support:{stories:['Saved continuity','Saved goal','Saved risk']}};a.context.support();
 assert.match(a.element('content').innerHTML,/Saved continuity/);assert.match(a.element('content').innerHTML,/Saved goal/);assert.match(a.element('content').innerHTML,/Saved risk/);
});
test('leaving calendar releases loading and starts support loading without stale data',()=>{
 const a=app();a.context.window.loadGoogleCalendarMonth('2026-11');a.context.go('support');
 assert.equal(a.context.journalLoading,false);assert.equal(a.classes.has('calendar-data-loading'),false);assert.equal(a.element('refresh').disabled,false);assert.equal(a.refreshes,1);
 const freshSupport={support:{stories:['New records']},journal:{monthKey:'2026-11'}};a.context.data=freshSupport;const renders=a.renders;
 a.reply(0,november());a.requests[0].failure(Error('Old request failure'));
 assert.equal(a.context.data,freshSupport);assert.equal(a.renders,renders);assert.equal(a.element('banner').hidden,true);
});
test('returning to calendar accepts only the new request',()=>{
 const a=app();a.context.window.loadGoogleCalendarMonth('2026-11');a.context.go('support');a.context.go('calendar');
 assert.equal(a.requests.length,2);assert.equal(a.context.journalLoading,true);
 a.reply(0,november());assert.equal(a.context.data,null);assert.equal(a.context.journalLoading,true);
 const current=november();a.reply(1,current);assert.equal(a.context.data.calendar,current);assert.equal(a.context.journalLoading,false);assert.equal(a.element('banner').hidden,true);
});
test('a successful calendar refresh retains existing support data',()=>{
 const a=app();const support={stories:['Existing support']};a.context.data.support=support;a.context.window.loadGoogleCalendarMonth('2026-11');const current=november();a.reply(0,current);
 assert.equal(a.context.data.calendar,current);assert.equal(a.context.data.support,support);assert.equal(a.element('refresh').disabled,false);assert.equal(a.element('banner').hidden,true);
});
test('failed or wrong-month reads keep the previous calendar and report the failure',()=>{
 for(const kind of ['network','wrong-month']){const a=app();a.context.window.loadGoogleCalendarMonth('2026-11');if(kind==='network')a.requests[0].failure(Error('Network unavailable'));else a.reply(0,{...november(),monthKey:'2026-12'});
 assert.equal(a.context.data.calendar,a.oldCalendar);assert.equal(a.context.journalLoading,false);assert.equal(a.element('refresh').disabled,false);assert.equal(a.element('banner').hidden,false);assert.match(a.element('banner-message').textContent,/previous calendar is retained/);}
});
