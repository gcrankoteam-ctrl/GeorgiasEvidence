import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../lib/api-core.mjs';
import {validateRecord} from '../lib/personal-records.mjs';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'anon',SUPABASE_CACHE_KEY:'server-key',APPS_SCRIPT_URL:'https://example.org/bridge',BRIDGE_SECRET:'a'.repeat(40)};
// Read existing role fixtures from the app configuration, without duplicating account addresses.
const {readFileSync:readRoleConfig}=await import('node:fs');
const roleSource=readRoleConfig(new URL('../lib/api-core.mjs',import.meta.url),'utf8');
const owner=roleSource.match(/const owner = '([^']+)'/)[1];
const worker=roleSource.match(/const members = new Set\(\[owner,'([^']+)'/)[1];
const userId='00000000-0000-4000-8000-000000000001',recordId='00000000-0000-4000-8000-000000000002';
const record={id:recordId,kind:'appointment',status:'review',title:'Physio',record_date:'2026-12-07',due_date:'2026-12-14',notes:'Purpose',outcome:'No change so far',link:'',effectiveness:'unknown'};
const request=(action,args=[],token='verified-finance-token')=>new Request('https://app.example/api/rpc',{method:'POST',headers:{Origin:'https://app.example',Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({action:'SUPPORT_APP_personal'+action,args:action==='Access'?args:[token,...args]})});
function mocked(email,confirmed=true,respond=()=>Response.json([]),financeApproved=true){
 const calls=[];
 const fetcher=async(url,options)=>{
   calls.push({url,options});
   if(url.endsWith('/auth/v1/user'))return Response.json({id:userId,email,email_confirmed_at:confirmed?'2026-11-01':null});
   if(url===env.APPS_SCRIPT_URL){assert.equal(JSON.parse(JSON.parse(options.body).payload).action,'SUPPORT_APP_financeKeepAlive');return Response.json(financeApproved?{ok:true,result:{}}:{ok:false,error:'Locked'});}
   if(url.includes('/rest/v1/support_personal_records'))return respond(url,options);
   throw Error('Unexpected request: '+url);
 };
 return {calls,fetcher};
}
test('approved workers get the ordinary form without private access',async()=>{
 const {calls,fetcher}=mocked(worker);
 const response=await handle(request('Access'),env,fetcher);
 assert.equal(response.status,200);assert.deepEqual((await response.json()).result,{allowed:false});assert.equal(calls.length,1);
});
test('workers cannot read, save, or delete private records',async()=>{
 for(const [action,args] of [['List',[]],['Save',[record]],['SaveBatch',[[record]]],['Delete',[recordId]]]){
  const {calls,fetcher}=mocked(worker);
  const res=await handle(request(action,args),env,fetcher);
  assert.equal(res.status,403);assert.equal(calls.length,1);
 }
});
test('an unapproved account cannot use the role probe',async()=>{
 const {calls,fetcher}=mocked('not-approved@example.net');
 const res=await handle(request('Access'),env,fetcher);assert.equal(res.status,403);assert.equal(calls.length,1);
});
test('an unconfirmed owner account cannot read private records',async()=>{
 const {calls,fetcher}=mocked(owner,false);
 assert.equal((await handle(request('List'),env,fetcher)).status,403);assert.equal(calls.length,1);
});
test('verified owner has access without loading or changing Sheets',async()=>{
 const {calls,fetcher}=mocked(owner);
 const res=await handle(request('Access'),env,fetcher);
 assert.deepEqual((await res.json()).result,{allowed:true});assert.equal(calls.length,1);
});
test('owner can list records scoped to their authenticated user id',async()=>{
 const {calls,fetcher}=mocked(owner,true,()=>Response.json([record]));
 const res=await handle(request('List'),env,fetcher);
 assert.equal(res.status,200);assert.deepEqual((await res.json()).result.records,[record]);
 assert.match(calls[2].url,new RegExp('user_id=eq.'+userId));
 assert.equal(calls[2].options.headers.Authorization,'Bearer server-key');
});
test('owner can save an appointment rating, but cannot specify another user',async()=>{
 const {fetcher}=mocked(owner,true,(_url,options)=>{
  const payload=JSON.parse(options.body);assert.equal(payload.user_id,userId);assert.equal(payload.effectiveness,'partly');
  return Response.json([{...payload}]);
 });
 const res=await handle(request('Save',[{...record,user_id:'other',effectiveness:'partly'}]),env,fetcher);
 assert.equal(res.status,200);assert.equal((await res.json()).result.record.effectiveness,'partly');
});
test('invalid dates, amounts, links or ratings are rejected',()=>{
 assert.throws(()=>validateRecord({...record,record_date:'2026-02-31'}));
 assert.throws(()=>validateRecord({...record,link:'javascript:alert(1)'}));
 assert.throws(()=>validateRecord({...record,effectiveness:'invalid'}));
 assert.throws(()=>validateRecord({...record,kind:'finance',amount_cents:-1,direction:'expense'}));
 assert.equal(validateRecord({...record,kind:'finance',amount_cents:20000,direction:'expense'}).effectiveness,null);
});
test('missing database migration never claims successful access or saving',async()=>{
 const {fetcher}=mocked(owner,true,()=>new Response('{}',{status:404}));
 for(const [action,args] of [['List',[]],['Save',[record]]]){
  const res=await handle(request(action,args),env,fetcher);assert.equal(res.status,502);assert.match((await res.json()).error,/not been set up/);
 }
});
test('record deletion is scoped to the authenticated user and record',async()=>{
 const {calls,fetcher}=mocked(owner,true,()=>new Response(null,{status:204}));
 const res=await handle(request('Delete',[recordId]),env,fetcher);assert.equal(res.status,200);
 assert.match(calls[2].url,new RegExp('user_id=eq.'+userId+'&id=eq.'+recordId));
 assert.equal(calls[2].options.method,'DELETE');
});

test('all private operations require a valid finance password session',async()=>{
 for(const [action,args] of [['List',[]],['Save',[record]],['SaveBatch',[[record]]],['Delete',[recordId]]]){
  const missing=mocked(owner);const res=await handle(request(action,args,''),env,missing.fetcher);
  assert.equal(res.status,403);assert.equal(missing.calls.length,1);
  const expired=mocked(owner,true,()=>Response.json([]),false);
  const res2=await handle(request(action,args,'expired'),env,expired.fetcher);
  assert.equal(res2.status,403);assert.equal(expired.calls.length,2);
 }
});
test('personal check-in writes all valid records together using owner scope',async()=>{
 const goal={...record,id:'00000000-0000-4000-8000-000000000003',kind:'goal',title:'Goal',effectiveness:null};
 const {calls,fetcher}=mocked(owner,true,(_url,options)=>{
  const payload=JSON.parse(options.body);
  assert.equal(payload.length,2);assert.ok(payload.every(r=>r.user_id===userId));
  assert.equal(payload[0].effectiveness,'unknown');assert.equal(payload[1].effectiveness,null);
  return Response.json(payload);
 });
 const res=await handle(request('SaveBatch',[[record,goal]]),env,fetcher);
 assert.equal(res.status,200);assert.equal((await res.json()).result.records.length,2);
 assert.equal(calls.filter(c=>c.url.includes('/rest/v1/support_personal_records')).length,1);
});
test('invalid or duplicated rows are rejected before any batch write',async()=>{
 for(const batch of [[record,record],[record,{...record,id:'00000000-0000-4000-8000-000000000003',title:''}],[]]){
  const {calls,fetcher}=mocked(owner);
  const res=await handle(request('SaveBatch',[batch]),env,fetcher);
  assert.equal(res.status,502);assert.equal(calls.length,2);
 }
});
test('server-only storage credentials are required',async()=>{
 const {calls,fetcher}=mocked(owner);
 const res=await handle(request('List'),{...env,SUPABASE_CACHE_KEY:''},fetcher);
 assert.equal(res.status,502);assert.equal(calls.length,2);
});

test('the combined form creates only the sections supplied with stable identifiers',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const part=source.slice(source.indexOf('  function checkinRecords(r){'),source.indexOf('  function editMarkup(){'));
 const build=runInNewContext(part+';checkinRecords');
 const ids={evidence:'e',goal:'g',risk:'r',appointment:'a',finance:'f',admin:'d'};
 const entry={ids,record_date:'2026-12-07',daily_rating:'worse',daily_support:'Help with communication',appointment_title:'Appointment',appointment_effect:'partly',goal_title:'Writing',risk_notes:'Fatigue',finance_title:'Medication',finance_direction:'expense',finance_amount:'12.50',finance_status:'done',admin_title:'Follow up'};
 const results=build(entry);assert.equal(results.length,6);
 assert.deepEqual(Array.from(results,r=>r.id),['e','a','g','r','f','d']);
 assert.equal(results.find(r=>r.kind==='finance').amount_cents,1250);
 assert.equal(results.find(r=>r.kind==='appointment').effectiveness,'partly');
 assert.match(results.find(r=>r.kind==='evidence').notes,/Help with communication/);
 assert.equal(build({ids,record_date:entry.record_date,risk_notes:'Concern'}).length,1);
 assert.throws(()=>build({ids,record_date:entry.record_date}));
 assert.throws(()=>build({ids,record_date:entry.record_date,finance_title:'Incomplete'}));
});
test('My records has an inline daily form and independent tabs, separate from finances',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/data-tab=/);
 assert.match(source,/recordTabs=\[\['review','Overview'\],\['day','My day'\],\['notes','Notes'\],\['messages','Emails'\],\['pack','Review pack'\]\]/);
 assert.doesNotMatch(source,/function sharedFinanceMarkup/);
 assert.match(source,/finance-my-records-link/);
 assert.match(source,/return dayMarkup\(\)/);
 assert.match(source,/function switchRecordsTab/);
 assert.match(source,/rpc\(financeToken\?'List':'DayList'\)/);
 assert.match(source,/lockPersonalRecords=function\(\)/);
});

test('personal check-in has five short steps and choice answers become private evidence',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const scope={safe:v=>String(v??''),groups:{evidence:'Evidence',appointment:'Appointment outcomes',goal:'Goals',risk:'Risks'},effects:{unknown:'Too early to tell',helpful:'Helpful',partly:'Partly helpful',not_helpful:'Not helpful',worse:'Made things harder'},cards:a=>a.join(''),button:l=>l,saving:false,error:'',money:n=>String(n)};
 const ids={evidence:'e',appointment:'a',goal:'g',risk:'r',finance:'f',admin:'d'};
 scope.form={step:0,ids,record_date:'2026-12-07',daily_activities:'Self care | Communication',daily_assistance:'Help finishing tasks',daily_pain:'Worse',goal_choices:'Communication',risk_choices:'Swallowing',appointment_effect_label:'Partly helpful'};
 const fragment=src.slice(src.indexOf('  const checkinSteps='),src.indexOf('  function editMarkup(){'));
 const api=runInNewContext(fragment+';({checkinMarkup,checkinRecords})',scope);
 const first=api.checkinMarkup();assert.match(first,/What did you need support with/);assert.doesNotMatch(first,/How helpful was it/);assert.match(first,/Step 1 of 5/);
 scope.form.step=1;const second=api.checkinMarkup();assert.match(second,/How helpful was it/);assert.doesNotMatch(second,/Highest level of support needed/);
 scope.form.step=3;assert.match(api.checkinMarkup(),/Emotional regulation/);
 scope.form.step=4;assert.match(api.checkinMarkup(),/What will be saved/);assert.match(api.checkinMarkup(),/Save my record/);
 const records=api.checkinRecords(scope.form);
 assert.match(records.find(r=>r.kind==='evidence').notes,/Self care \| Communication/);
 assert.match(records.find(r=>r.kind==='evidence').notes,/Pain: Worse/);
 assert.equal(records.find(r=>r.kind==='appointment').effectiveness,'partly');
 assert.match(records.find(r=>r.kind==='goal').notes,/Communication/);
 assert.match(records.find(r=>r.kind==='risk').notes,/Swallowing/);
});

test('private day form records optional answers, ranked priorities and explicit sharing choices',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const start=src.indexOf('  const recordTabs='),end=src.indexOf('  function dayMarkup(){');
 const helper=runInNewContext(src.slice(start,end)+';({asDaily,daySections,sharedDay,dailyRecord,dayFactors,blankDay})',{crypto,formatDate:d=>d,effects:{helpful:'Helpful'},rows:[]});
 const d={id:recordId,date:'2026-12-07',ratings:{pain:'More'},choices:{priorities:['Groceries','NDIS admin'],activities:['Ate','Showered']},notes:{observation:'This observation is private.',handover:'A note for the next person.'},share:{2:{handover:true}},appointment:false,effect:'',anxiety:4,approach:'Ask if I feel up to it.'};
 const r=helper.dailyRecord(d);
 assert.equal(validateRecord(r).kind,'evidence');
 assert.equal(helper.asDaily(r).ratings.pain,'More');
 assert.match(helper.sharedDay(d,'handover'),/1. Groceries; 2. NDIS admin/);
 assert.match(helper.sharedDay(d,'handover'),/A note for the next person/);
 assert.doesNotMatch(helper.sharedDay(d,'handover'),/This observation is private/);
 assert.equal(helper.sharedDay(d,'sunday'),'');
 const next=helper.blankDay('2026-12-08');
 next.choices.priorities=['Organising an appointment','Food preparation'];
 next.share={2:{handover:true},3:{sunday:true}};
 const saved=helper.asDaily(helper.dailyRecord(next));
 assert.equal(helper.sharedDay(saved,'handover'),'');
 assert.match(helper.sharedDay(saved,'sunday'),/1. Organising an appointment; 2. Food preparation/);
 assert.deepEqual(Array.from(helper.dayFactors,f=>f[1]),['Emotional regulation','Sleep','Sensory sensitivity','Swallowing','Communication','Cognitive processing','Pain','Ease of movement','Physical fatigue']);
});
test('trends use recorded ratings only and evidence retains the actual source sentence',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const first=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function dayMarkup(){'));
 const second=src.slice(src.indexOf('  function dateKey(raw)'),src.indexOf('  function reviewEntries(){'));
 const {personalScore,workerScore,evidenceMatches,weekKey,dayFactors}=runInNewContext(first+second+';({personalScore,workerScore,evidenceMatches,weekKey,dayFactors})',{crypto,formatDate:d=>d,effects:{},rows:[],today:()=> '2026-12-07'});
 const pain=dayFactors.find(f=>f[0]==='pain'),daily={id:recordId,date:'2026-12-07',ratings:{pain:'More'},choices:{},notes:{},share:{}};
 assert.equal(personalScore(daily,pain),-1);
 assert.equal(personalScore({...daily,ratings:{}},pain),null);
 assert.equal(workerScore({text:'Pain was worse.'},pain),null);
 assert.equal(workerScore({wellbeing:{pain:'Worse than usual'}},pain),-1);
 const swallowing=dayFactors.find(f=>f[0]==='swallowing');
 assert.equal(personalScore({ratings:{swallowing:'A bit harder'}},swallowing),-0.5);
 assert.equal(personalScore({ratings:{}},swallowing),null);
 assert.equal(workerScore({wellbeing:{swallowing:'Worse than usual'}},swallowing),-1);
 const factor=key=>dayFactors.find(f=>f[0]===key);
 assert.equal(workerScore({wellbeing:{mood:'Better than usual'}},factor('regulation')),1);
 assert.equal(workerScore({mood:'Usual'},factor('regulation')),0);
 assert.equal(workerScore({wellbeing:{emotionalRegulation:'Worse than usual'}},factor('regulation')),-1);
 assert.equal(workerScore({wellbeing:{cognition:'Worse than usual'}},factor('thinking')),-1);
 assert.equal(workerScore({wellbeing:{energy:'Usual'}},factor('fatigue')),0);
 assert.equal(workerScore({wellbeing:{anxiety:'Worse than usual'}},factor('sensory')),-1);
 assert.equal(workerScore({wellbeing:{sleep:'Usual'}},factor('sleep')),null);

 assert.equal(weekKey('7/12/2026'),'2026-12-07');
 const notes=[{worker:'Example worker',date:'7 Dec 2026',row:7,text:'Pain required additional support. Georgia completed the task.'}];
 const matches=evidenceMatches([daily],notes,pain,'2026-12-07');
 assert.equal(matches.length,1);
 assert.equal(matches[0].sentence,'Pain required additional support.');
 assert.equal(matches[0].noteRow,7);
 assert.equal(matches[0].personal,'More');
 assert.equal(evidenceMatches([daily],[{...notes[0],date:'8 Dec 2026'}],pain,'2026-12-07').length,0);
});

test('My day switches update one task, clear it and refresh only selected drafts',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function dayMarkup(){'));
 const events=src.slice(src.indexOf('  function wire(el){'),src.indexOf('  async function saveDay(){'));
 const choices={activities:['Ate'],unmanaged:['Ate']};
 const dailyDraft={id:recordId,date:'2026-12-07',choices,notes:{},ratings:{},share:{2:{handover:true}}};
 const scope={crypto,dailyDraft,saving:false,dirty:false,showDayPreview:true,dayMessage:'Saved.',formatDate:d=>d,draw:()=>{},effects:{}};
 const {wire,dailyRecord,asDaily}=runInNewContext(helpers+events+';({wire,dailyRecord,asDaily})',scope);
 const drafts=['handover','sunday'].map(draftFor=>({dataset:{draftFor}}));
 const root={querySelectorAll:s=>s==='[data-draft-for]'?drafts:[],querySelector:()=>null};
 const answer={},parts={'.records-task-answer':answer};
 const row={dataset:{status:'1'},querySelector:s=>parts[s]};
 const closest=function(s){return s==='button'?this:row;};
 let focused=false;
 const toggle=parts['[data-task-toggle]']={closest,dataset:{taskToggle:'',value:'Laundry'},matches:s=>s==='[data-task-toggle]',focus:()=>{focused=true;},setAttribute:(key,value)=>{toggle[key]=value;}};
 wire(root);
 const click=target=>root.onclick({target});
 const key=key=>root.onkeydown({key,target:toggle,preventDefault(){}});
 click(toggle);
 assert.equal(answer.textContent,'Managed');
 assert.equal(toggle['aria-pressed'],'true');
 assert.equal(scope.dirty,true);
 assert.equal(scope.dayMessage,'');
 assert.match(drafts[0].textContent,/Things I managed: Ate, Laundry/);
 assert.equal(drafts[1].textContent,'Nothing selected.');
 click(toggle);
 assert.equal(answer.textContent,'Not selected');
 assert.equal(toggle['aria-pressed'],'false');
 assert.doesNotMatch(drafts[0].textContent,/Laundry/);
 assert.deepEqual([...asDaily(dailyRecord(dailyDraft)).choices.activities],['Ate']);
 assert.doesNotMatch(drafts[0].textContent,/Laundry/);
 key('ArrowLeft');assert.equal(row.dataset.status,'1');
 key('ArrowRight');assert.equal(row.dataset.status,'2');
 key('Delete');assert.equal(row.dataset.status,'1');
 scope.saving=true;
 click(toggle);key('ArrowLeft');
 assert.deepEqual([...choices.activities],['Ate']);
 assert.deepEqual([...choices.unmanaged],['Ate']);
 scope.saving=false;toggle.dataset.value='Appointment';row.dataset.status='1';
 click(toggle);assert.equal(dailyDraft.appointment,true);assert.ok(choices.activities.includes('Appointment'));
 dailyDraft.notes.appointment='Example appointment';click(toggle);
 assert.equal(dailyDraft.appointment,false);assert.ok(!choices.activities.includes('Appointment'));assert.equal(dailyDraft.notes.appointment,'Example appointment');
});

test('records tabs render without private entries, and sharing drafts do not claim delivery',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const fragment=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function main(){'));
 const scope={crypto,today:()=> '2026-12-07',safe:v=>String(v??''),formatDate:v=>String(v??''),effects:{unknown:'Too early to tell',helpful:'Helpful',partly:'Partly helpful',not_helpful:'Not helpful',worse:'Made things harder'},rows:[],dailyDraft:{id:recordId,date:'2026-12-07',ratings:{},choices:{},notes:{},share:{},appointment:false,anxiety:0,approach:''},dayOpen:new Set([0,1,2]),showFactors:false,showTaskDetails:false,dayMessage:'',showDayPreview:false,saving:false,trendPeriod:4,trendOffset:0,trendWeek:'',trendFactor:'pain',evidenceDisplay:[],excludedExport:new Set(),excludedDays:new Set(),exportPrivateObservations:false,exportParts:new Set(),data:null,monthSourceData:null,section:key=>key,planNeedsPanel:()=>'',goalDisplayText:v=>v,financeToken:'token',journalMonthKey:'2026-12',ndisError:''};
 const api=runInNewContext(fragment+';({dayMarkup,trendMarkup,weeklyTrendChart,weeklyComparisonChart,weeklyComparisonData,dailyComparisonData,existingNotes,dayFactors,dayTrackerMarkup,savedNotesMarkup,experienceSummary,experienceMarkup,formatRecordDay,trackerMonthControl,trendMonthEnd,messageMarkup,recordsHeader,reviewContent,daySupportHours,prefillSupportHours,managedStatus,setManagedStatus,toggleSupportAnswer,sharedDay})',scope);
 const day=api.dayMarkup();
 assert.match(day,/data-late-day-open[^>]*>Send late email<\/button>/);
 assert.doesNotMatch(day,/I had an appointment\.|data-day-appointment\s/);
 assert.doesNotMatch(day,/class="day-appointment-details"/);
 scope.dailyDraft.appointment=true;scope.dayWorkerCalendars=new Map();
 const previousAppointment=api.dayMarkup();
 assert.match(previousAppointment,/data-task-toggle data-value="Appointment"[^>]*aria-pressed="true"/);
 assert.match(previousAppointment,/class="day-appointment-details"/);
 assert.ok(previousAppointment.indexOf('Appointment details')<previousAppointment.indexOf('What I had help with'));
 scope.dailyDraft.appointment=false;
 const support={helped:['Communication','Laundry'],enabled:['Communicating','Autonomy','Old choice']};
 const prior=JSON.stringify(support);
 scope.dailyDraft.choices=support;
 const previous=api.dayMarkup();
 assert.equal(previous.split('data-value="Communication and autonomy"').length-1,1);
 assert.match(previous,/data-day-choice="goals" data-value="Communication and autonomy" aria-pressed="true"/);
 assert.match(previous,/data-value="Old choice" aria-pressed="true"/);
 assert.equal(JSON.stringify(support),prior);
 const draft={...scope.dailyDraft,share:{1:{handover:true}}};
 assert.match(api.sharedDay(draft,'handover'),/Support helped with: Communication, Laundry, Autonomy, Old choice/);
 assert.equal(api.sharedDay(draft,'sunday'),'');
 api.toggleSupportAnswer(support,'Communication');
 assert.deepEqual([...support.helped],['Laundry']);
 assert.deepEqual([...support.enabled],['Autonomy','Old choice']);
 api.toggleSupportAnswer(support,'Communication');
 api.toggleSupportAnswer(support,'Autonomy');
 api.toggleSupportAnswer(support,'Appointments');
 assert.deepEqual([...support.helped],['Laundry','Communication']);
 assert.deepEqual([...support.enabled],['Old choice','Appointments']);
 scope.dailyDraft.choices={};
 const statuses={activities:[],unmanaged:[]};assert.equal(api.managedStatus(statuses,'Laundry'),1);api.setManagedStatus(statuses,'Laundry',2);assert.equal(api.managedStatus(statuses,'Laundry'),2);api.setManagedStatus(statuses,'Laundry',0);assert.equal(api.managedStatus(statuses,'Laundry'),0);assert.equal(statuses.activities.length,0);api.setManagedStatus(statuses,'Laundry',1);assert.equal(statuses.unmanaged.length,0);assert.equal(api.managedStatus(statuses,'Laundry'),1);
 assert.doesNotMatch(day,/<nav class="journal-nav" aria-label="Daily journal sections"/);
 assert.equal((day.match(/data-day-jump="/g)||[]).length,0);
 assert.equal((day.match(/class="records-choice records-factor journal-factor"/g)||[]).length,9);
 assert.match(day,/id="journal-section-0"/);
 const combined=day.split('id="journal-reflect"')[1].split('<h3>Tomorrow</h3>')[0];
 assert.ok(day.indexOf('Goal category')>day.indexOf('What I had help with')&&day.indexOf('Goal category')<day.indexOf('<h3>Tomorrow</h3>'));
 assert.match(combined,/>Support<\/span>/);
 assert.equal(combined.split('class="day-tile"').length-1,18);
 assert.equal(combined.split('data-day-level="').length-1,6);
 assert.match(combined,/data-day-assistance min="1" max="6"/);
 assert.match(combined,/data-day-choice="goals" data-value="Home and daily activities" aria-pressed="false"/);
 assert.match(combined,/data-day-choice="goals" data-value="Professional and creative pursuits"/);
 assert.equal(combined.split('What I had help with').length,2);
 assert.doesNotMatch(combined,/What did support allow me to do|data-choice-group="enabled"/);
 assert.equal(combined.split('data-day-choice="helped"').length-1,12);
 assert.equal(combined.split('data-day-choice="goals"').length-1,6);
 assert.match(combined,/data-day-choice="goals" data-value="Communication and autonomy" aria-pressed="false"/);
 assert.doesNotMatch(combined,/class="personal-chips day-extras"/);
 assert.match(combined,/data-day-choice="helped" data-value="Laundry"/);
 assert.match(combined,/data-day-choice="helped" data-value="Dog walk"/);
 assert.match(combined,/data-day-choice="helped" data-value="Groceries"/);
 assert.equal(combined.split('data-day-choice="helped" data-value="Communication"').length,2);
 assert.doesNotMatch(combined,/data-day-choice="helped" data-value="Communicating"/);
 assert.ok(combined.includes('What I did or helped with'));
 assert.ok(combined.indexOf('What I did or helped with')<combined.indexOf('What I had help with'));
 assert.equal((combined.match(/>Shower\/get dressed</g)||[]).length,1);
 assert.doesNotMatch(combined,/aria-label="Clear answer for Shower\/get dressed"/);
 assert.doesNotMatch(combined,/data-day-share=|Include in handover|Include in Sunday email/);
 assert.match(day.split('id="journal-section-2"')[1],/Observations and handover/);
 assert.doesNotMatch(day,/journal-section-3/);
 assert.match(day,/id="journal-section-0" data-day-panel="0" open/);
 const calendar={monthKey:'2026-12',events:[{id:'a',day:'2026-12-07',type:'Regular',title:'Ruby',time:'8:00',hours:4},{id:'b',day:'2026-12-07',type:'Regular',title:'Hannah',time:'12:00',hours:2},{id:'c',day:'2026-12-07',type:'Cancelled',title:'Hannah'},{id:'d',day:'2026-12-07',type:'Regular',title:'Ela',time:'15:00',hours:3},{id:'e',day:'2026-12-07',type:'Appointment',title:'Physio',hours:1}],days:[],supportNotes:[{row:8,day:'2026-12-07',worker:'Ruby',hours:3.5}]};
 scope.data={calendar,notes:[{row:8,date:'2026-12-07',worker:'Ruby',hours:3.5}]};
 assert.equal(api.daySupportHours('2026-12-07',calendar,scope.data.notes),6.5);
 assert.equal(api.prefillSupportHours(scope.dailyDraft),true);
 assert.equal(scope.dailyDraft.supportHours,6.5);
 assert.equal(api.prefillSupportHours({date:'2026-12-07',supportHours:null,supportHoursManual:true}),false);
 assert.equal(api.prefillSupportHours({date:'2026-12-07',supportHours:0}),false);
 assert.match(api.dayMarkup(),/data-support-hours="hours" value="6"/);
 assert.match(api.dayMarkup(),/data-support-hours="minutes" value="30"/);
 assert.match(day,/My day/);assert.match(day,/data-daily-form/);assert.doesNotMatch(day,/Include in handover|Include in Sunday email/);assert.doesNotMatch(day,/Trends in wellbeing/);
 assert.ok(day.indexOf('data-day-date')<day.indexOf('data-support-hours="hours"'));
 assert.ok(day.indexOf('data-support-hours="minutes"')<day.indexOf('data-day-panel="0"'));
 assert.equal((day.match(/data-support-hours="hours"/g)||[]).length,1);
 assert.doesNotMatch(day,/data-day-text="appreciation"|data-day-note="appreciation"/);
 assert.equal(day.split('data-day-note="observation"').length,2);
 assert.match(day,/data-day-text="observation" ><summary><span>What I appreciated or noticed about my support person<\/span>.*?<textarea[^>]+data-day-note="observation"/);
 assert.doesNotMatch(day,/data-day-choice="(?:appreciation|observations)"/);
 assert.doesNotMatch(day,/data-day-text="[^"]+" open/);
 assert.equal((day.match(/data-day-text="/g)||[]).length,(day.match(/<textarea[^>]+data-(?:day|extra)-note=/g)||[]).length);
 assert.match(day,/data-day-text="priorities"/);
 assert.equal(day.match(/Tasks I am putting off/g).length,1);
 const tomorrow=day.split('<h3>Tomorrow</h3>')[1];
 assert.ok(tomorrow.includes('Tasks I am putting off'));
 assert.ok(tomorrow.includes('Select in order of priority.'));
 assert.deepEqual([...tomorrow.matchAll(/data-day-choice="priorities" data-value="([^"]+)"/g)].map(m=>m[1]),
   ['Emails, replies and messages','NDIS admin','Food preparation','Groceries','Cleaning and tidying','Laundry','Professional participation','Organising an appointment','Self care','Getting out']);
 assert.doesNotMatch(day,/data-choice-group="tomorrow(?:Help)?"/);
 assert.equal((tomorrow.match(/<span>Anything specific\./g)||[]).length,1);
 scope.dailyDraft.notes.appreciation='They waited.';
 scope.dailyDraft.notes.observation='I felt understood.';
 assert.ok(api.dayMarkup().includes('They waited.\n\nI felt understood.'));
 assert.equal(scope.dailyDraft.notes.appreciation,'They waited.');
 const withNote=api.dayMarkup();assert.match(withNote,/data-day-text="observation" ><summary>.*?Has note[\s\S]*?I felt understood\./);
 assert.equal((day.match(/data-day-rating="regulation"/g)||[]).length,5);
 assert.doesNotMatch(day,/data-day-extra=/);
 assert.equal((day.match(/data-day-panel="\d" open/g)||[]).length,2);
 assert.equal((day.match(/class="records-section-number"/g)||[]).length,2);
 assert.equal((day.match(/class="records-score-symbol"/g)||[]).length,45);
 assert.doesNotMatch(day,/data-task-slider/);
 assert.equal((day.match(/data-task-toggle data-value="Dog walk"/g)||[]).length,1);
 assert.match(day,/class="records-choice records-task-matrix"/);
 assert.equal((day.match(/id="day-task-help"/g)||[]).length,1);
 assert.equal(day.match(/aria-describedby="day-task-help"/g).length,day.match(/data-task-toggle/g).length);
 assert.doesNotMatch(day,/data-task-clear/);
 assert.match(day,/data-day-anxiety/);
 assert.doesNotMatch(day,/data-day-share=/);
 assert.doesNotMatch(day,/data-day-share=[^>]*checked/);
 assert.match(day,/id="records-support-hours-label">Not recorded/);
 assert.match(day,/data-clear-hours>Clear hours/);
 assert.doesNotMatch(day,/data-day-choice="helped" data-value="Swallowing safely"/);
 scope.dailyDraft.ratings.regulation='A bit harder';
 const choices=scope.dailyDraft.choices;
 choices.helped=['Swallowing safely'];
 choices.activities=['Laundry','Ate'];
 choices.unmanaged=['Dog walk','Ate'];
 choices.priorities=['Groceries','NDIS admin'];
 choices.tomorrow=['Dog walk'];
 choices.tomorrowHelp=['Communication'];
 scope.dailyDraft.notes.tomorrow='Previous details';
 scope.dailyDraft.share[2]={handover:true};
 const restored=api.dayMarkup();
 assert.equal(restored.split('data-day-choice="priorities" data-value="Groceries"').length,2);
 assert.match(restored,/data-day-choice="tomorrow" data-value="Dog walk" aria-pressed="true"/);
 assert.match(restored,/data-day-choice="tomorrowHelp" data-value="Communication" aria-pressed="true"/);
 assert.match(restored,/Previous details/);
 assert.equal(restored.match(/data-day-choice="tomorrow(?:Help)?"/g).length,2);
 assert.match(restored,/data-day-rating="regulation" data-score="-0.5" data-value="A bit harder" aria-pressed="true"/);
 assert.match(restored,/data-day-choice="helped" data-value="Swallowing safely" aria-pressed="true"/);
 const checkTask=(html,task,status,label)=>{
   const row=html.split('<div class="records-task-row"').slice(1).find(part=>part.includes('data-task-toggle data-value="'+task+'"'));
   assert.ok(row?.startsWith(' data-status="'+status+'"'),task);
   assert.ok(row.includes('class="records-task-answer" aria-live="polite">'+label+'</span>'),task);
   assert.ok(row.includes('aria-pressed="'+(status===2)+'"'),task);
   assert.doesNotMatch(row,/data-task-clear/);
 };
 checkTask(restored,'Laundry',2,'Managed');
 checkTask(restored,'Dog walk',1,'Not selected');
 assert.doesNotMatch(day,/data-task-toggle data-value="(?:Eat|Drink|Self-care|Tidy room)"/);
 assert.doesNotMatch(restored,/data-task-toggle data-value="(?:Eat|Drink|Self-care|Tidy room)"/);
 for(const group of ['Nurture','Nourish','Hydrate','Maintain','Care','Participate'])assert.ok(day.includes('aria-label="'+group+'"'));
 for(const task of ['Get up','Showered','Brushed teeth','Got dressed','Choose outfit for tomorrow','Breakfast','Lunch','Dinner','Glass 1','Glass 2','Glass 3','Glass 4','Hang up towel','Cleaning and tidying','Laundry','Put away clothes','Food preparation','Dog walk','Groceries','Admin']){
   assert.equal(day.split('data-task-toggle data-value="'+task+'"').length,2,task);
 }
 assert.doesNotMatch(day,/data-task-toggle data-value="Brush hair"/);
 assert.ok(day.includes('class="managed-picture"'));
 const tileChoices={activities:[],unmanaged:[]};
 api.setManagedStatus(tileChoices,'Breakfast',2);
 api.setManagedStatus(tileChoices,'Glass 2',2);
 api.setManagedStatus(tileChoices,'Glass 3',0);
 assert.deepEqual(Array.from(tileChoices.activities),['Breakfast','Glass 2']);
 assert.deepEqual(Array.from(tileChoices.unmanaged),['Glass 3']);
 scope.dailyDraft.choices=tileChoices;
 checkTask(api.dayMarkup(),'Breakfast',2,'Managed');
 checkTask(api.dayMarkup(),'Glass 2',2,'Managed');
 checkTask(api.dayMarkup(),'Glass 3',1,'Not selected');
 scope.dailyDraft.choices=choices;
 assert.doesNotMatch(combined,/data-day-choice="helped" data-value="(?:Eat|Drink)"/);
 const legacy={activities:['Ate'],unmanaged:['Drinking']};
 scope.dailyDraft.choices=legacy;
 assert.equal(api.managedStatus(legacy,'Eat'),2);
 assert.equal(api.managedStatus(legacy,'Drink'),0);
 assert.deepEqual(legacy,{activities:['Ate'],unmanaged:['Drinking']});
 api.setManagedStatus(legacy,'Eat',0);
 api.setManagedStatus(legacy,'Drink',2);
 assert.equal(api.managedStatus(legacy,'Eat'),0);
 assert.equal(api.managedStatus(legacy,'Drink'),2);
 api.setManagedStatus(legacy,'Drink',1);
 assert.equal(api.managedStatus(legacy,'Drink'),1);
 assert.equal(api.managedStatus(legacy,'Eat'),0);
 scope.dailyDraft.choices=choices;
 assert.equal((restored.match(/data-task-toggle data-value="Eat"/g)||[]).length,0);
 assert.match(restored,/data-value="Groceries" aria-pressed="true"><span[^>]*>1<\/span><span>Groceries<\/span><span class="day-sr">Priority 1<\/span>/);
 assert.match(restored,/data-value="NDIS admin" aria-pressed="true"><span[^>]*>2<\/span><span>NDIS admin<\/span><span class="day-sr">Priority 2<\/span>/);
 assert.doesNotMatch(restored,/data-day-share="[12]"/);
 assert.match(restored,/previous sharing selections/);
 scope.showDayPreview=true;
 const review=api.dayMarkup();
 assert.match(review,/data-remove-sharing="2" data-target="handover"/);
 assert.equal(review.match(/data-remove-sharing="[12]"/g).length,1);
 scope.showDayPreview=false;
 api.setManagedStatus(choices,'Laundry',1);
 checkTask(api.dayMarkup(),'Laundry',1,'Not selected');
 assert.deepEqual([...choices.activities],['Ate']);
 assert.deepEqual([...choices.unmanaged],['Dog walk','Ate']);
 const trend=api.trendMarkup();assert.doesNotMatch(trend,/Estimated needs|Goals and risks|Related evidence|Prepare for my NDIS review/);assert.match(trend,/My observations and worker observations/);assert.match(trend,/Not recorded/);
 assert.match(trend,/class="personal-section trend-header"/);
 assert.doesNotMatch(trend,/data-trend-older|data-trend-newer|data-trend-period/);
 assert.match(trend,/class="personal-section trend-main" data-export-title="Trends in wellbeing"/);
 assert.equal((trend.match(/class="personal-section trend-right"/g)||[]).length,2);
 assert.match(trend,/My day monthly tracker/);
 const trackerDay={id:recordId,date:'2026-12-07',ratings:{regulation:'Usual'},choices:{activities:['Laundry']},notes:{wellbeing:'My own wording'},share:{},extraDay:{mood:{angle:180,radius:40,darkness:10}},handoverOverride:'Do not include this handover'};
 const tracker=api.dayTrackerMarkup([trackerDay]);
 assert.match(tracker,/tracker-usual/);assert.match(tracker,/tracker-swatch/);
 assert.match(tracker,/Emotional regulation: Usual/);assert.match(tracker,/1 selected activities/);
 assert.equal((tracker.match(/<tr>/g)||[]).length,32);
 scope.rows=[{kind:'evidence',id:recordId,record_date:trackerDay.date,outcome:'MY_DAY_V1:'+JSON.stringify(trackerDay)}];
 const savedNotes=api.savedNotesMarkup();
 assert.equal(api.formatRecordDay('2026-12-10'),'Thu, 10 Dec');
 assert.match(api.trackerMonthControl(),/id="records-month-control"/);
 assert.match(api.trackerMonthControl(),/December 2026/);
 assert.equal(api.trendMonthEnd(),'2026-12-07');
 assert.match(savedNotes,/Mon, 7 Dec/);
 assert.match(savedNotes,/class="saved-day-answer-value">My own wording/);assert.match(savedNotes,/data-edit-draft/);
 assert.match(savedNotes,/class="note-layout saved-note-layout/);assert.match(savedNotes,/class="note-list"/);assert.match(savedNotes,/class="panel reader"/);assert.match(savedNotes,/data-select-saved-note/);
 assert.match(savedNotes,/class="saved-day-rating-answer" data-score="0">Usual/);
 assert.match(savedNotes,/panel-head saved-note-band(?: band-light)?" style="background:#[0-9a-f]{6}"/);
 assert.doesNotMatch(savedNotes,/Do not include this handover/);
 scope.rows=[];
 scope.monthSourceData={notes:[{row:21,date:'Wed, 9 Dec 2026',worker:'Example',text:'Original text',wellbeing:{mood:''}}],calendar:{supportNotes:[{row:21,day:'2026-12-09',worker:'Example',wellbeing:{mood:'Worse than usual',energy:'Usual'}}]}};
 scope.data={calendar:{supportNotes:[{row:21,day:'2026-12-09',wellbeing:{mood:'Worse than usual'}}]}};
 const joined=api.existingNotes();assert.equal(joined.length,1);assert.equal(joined[0].wellbeing.mood,'Worse than usual');assert.equal(joined[0].wellbeing.energy,'Usual');assert.equal(joined[0].text,'Original text');
 scope.monthSourceData=null;scope.data=null;
 const experience=api.experienceSummary([{date:'2026-12-07',supportHours:2,choices:{helped:['Laundry','Groceries'],goals:['Home']},notes:{observation:'My recorded experience'},extraDay:{risks:['Pain getting worse']}},{date:'2026-12-08',supportHours:null,choices:{helped:['Laundry']},notes:{}}]);
 assert.equal(experience.cards[0].days,2);assert.equal(experience.cards[1].days,1);assert.equal(experience.hours,2);assert.equal(experience.supportDays,2);assert.equal(experience.worries[0].count,1);assert.equal(experience.observations[0].text,'My recorded experience');
 assert.match(api.experienceMarkup(),/Support breakdown/);assert.match(api.experienceMarkup(),/My experience/);
 assert.match(api.experienceMarkup(),/I have not recorded support in this category/);
 scope.data={selectedMonth:'2026-12',support:{stories:['Autogenerated story to omit']}};
 assert.doesNotMatch(api.experienceMarkup(),/Autogenerated story to omit/);scope.data=null;
 const moodFactor=api.dayFactors.find(f=>f[0]==='regulation');
 const weeklyEvidence=api.weeklyComparisonData([{date:'2026-12-07',ratings:{regulation:'Usual'}},{date:'2026-12-08',ratings:{regulation:'Easier'}}],[{date:'2026-12-07',wellbeing:{mood:'Worse than usual'}},{date:'2026-12-07',wellbeing:{mood:'Usual'}},{date:'2026-12-09',wellbeing:{mood:'Not observed'}}],['2026-12-07'],moodFactor)[0];
 assert.equal(weeklyEvidence.own,.5);assert.equal(weeklyEvidence.worker,-.5);
 assert.equal(weeklyEvidence.ownCount,2);assert.equal(weeklyEvidence.workerCount,2);assert.equal(weeklyEvidence.overlap,1);
 const days=api.dailyComparisonData([{date:'2026-12-07',ratings:{regulation:'Usual'}}],[{date:'2026-12-07',wellbeing:{mood:'Worse than usual'}},{date:'2026-12-08',wellbeing:{mood:'Better than usual'}}],'2026-12-07',moodFactor);
 assert.equal(days.length,7);assert.equal(days[0].own,0);assert.equal(days[0].worker,-1);assert.equal(days[1].worker,null);assert.equal(days[6].week,'2026-12-13');
 assert.match(trend,/Daily ratings behind the graph/);
 assert.match(trend,/Week 5/);assert.match(trend,/data-trend-week/);
 const line=api.weeklyComparisonChart([{week:'2026-11-23',own:1,worker:0,ownCount:2,workerCount:1,overlap:1},{week:'2026-11-30',own:null,worker:-1,ownCount:0,workerCount:1,overlap:0},{week:'2026-12-07',own:0,worker:0,ownCount:1,workerCount:2,overlap:1}]);
 assert.match(line,/Weekly ratings behind the graph/);
 assert.doesNotMatch(trend,/General mood \/ Emotional regulation|Anxiety \/ Sensory sensitivity/);
 assert.match(trend,/value="regulation"[^>]*>Emotional regulation/);
 assert.match(trend,/value="sensory"[^>]*>Sensory sensitivity/);
 const moodLine=api.weeklyComparisonChart([weeklyEvidence],moodFactor);
 assert.match(moodLine,/Emotional regulation weekly scores/);
 assert.match(moodLine,/My day notes/);
 assert.match(moodLine,/Shift notes/);
 assert.match(line,/Not recorded/);
 assert.equal((line.match(/stroke="#16737a" stroke-width="2.5"/g)||[]).length,0);
 assert.equal((line.match(/stroke="#76648e" stroke-width="2.5"/g)||[]).length,2);
 const marked=api.weeklyTrendChart(['2026-12-07'],['Pain'],[{values:[null]}],[{values:[0],counts:[2]}]);
 assert.match(marked,/class="trend-shift-mark"/);assert.match(marked,/Shift notes, Pain: 50 \/ 100 \(2 ratings\)/);
 assert.doesNotMatch(api.weeklyTrendChart(['2026-12-07'],['Pain'],[{values:[0]}],[{values:[null],counts:[0]}]),/class="trend-shift-mark"/);
 const chart=api.weeklyTrendChart(['2026-12-07'],['Pain','Sleep','Swallowing'],[{values:[0]},{values:[null]},{values:[-1]}]);
 assert.match(chart,/<rect[^>]+fill="#83a6c4"><title>Pain: 50 \/ 100<\/title>/);
 assert.match(chart,/<rect[^>]+stroke-dasharray="2 2"><title>Sleep: Not recorded<\/title>/);
 assert.match(chart,/<rect[^>]+height="2"[^>]*><title>Swallowing: 0 \/ 100<\/title>/);
 assert.match(api.messageMarkup(),/not sent/);assert.match(api.messageMarkup(),/not delivery receipts/);
 const header=api.recordsHeader('day');assert.match(header,/My day/);assert.doesNotMatch(header,/Financial claims/);assert.doesNotMatch(header,/Trends in wellbeing|My experience/);assert.match(api.reviewContent("overview"),/Weekly wellbeing/);assert.match(api.reviewContent("overview"),/Support breakdown/);assert.match(api.reviewContent("summaries"),/data-saved-note-search/);assert.match(header,/Handovers and emails/);
});

test('five wellbeing choices retain the original anchors and support hours distinguish missing from zero',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const first=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function dayMarkup(){'));
 const second=src.slice(src.indexOf('  function dateKey(raw)'),src.indexOf('  function reviewEntries(){'));
 const {dayFactors,personalScore,supportHoursValue,weeklyHours,dailyRecord,sharedDay,asDaily}=runInNewContext(first+second+';({dayFactors,personalScore,supportHoursValue,weeklyHours,dailyRecord,sharedDay,asDaily})',{crypto,formatDate:d=>d,effects:{},rows:[],today:()=> '2026-12-07'});
 assert.ok(dayFactors.every(f=>f[2].length===5));
 const pain=dayFactors.find(f=>f[0]==='pain');
 assert.equal(personalScore({ratings:{pain:'More'}},pain),-1);
 assert.equal(personalScore({ratings:{pain:'A bit more'}},pain),-0.5);
 assert.equal(personalScore({ratings:{pain:'Less'}},pain),1);
 assert.equal(supportHoursValue(null),null);
 assert.equal(supportHoursValue(''),null);
 assert.equal(supportHoursValue(0),0);
 assert.equal(supportHoursValue('2.25'),2.25);
 assert.equal(supportHoursValue(25),null);
 const d={id:recordId,date:'2026-12-07',ratings:{},choices:{},notes:{},share:{1:{handover:true}},supportHours:0,appointment:false,effect:'',anxiety:0,approach:''};
 assert.equal(asDaily(dailyRecord(d)).supportHours,0);
 assert.match(sharedDay(d,'handover'),/Support hours: 0 hrs/);
 assert.throws(()=>dailyRecord({...d,supportHours:24.5}));
 const hours=weeklyHours([d,{...d,date:'2026-12-08',supportHours:2.25}], [{row:1,date:'7 Dec 2026',hours:'2 hrs'},{row:1,date:'7 Dec 2026',hours:'2 hrs'},{row:2,date:'8 Dec 2026',hours:1.33}],['2026-11-30','2026-12-07']);
 assert.deepEqual(Array.from(hours,r=>Array.from(r.values)),[[null,null],[2.25,3.33]]);
});

test('owner shortcut and finance export link are separate from the ordinary shift-note route',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const app=readFileSync(new URL('../public/app.html',import.meta.url),'utf8');
 assert.match(source,/window.openShiftNoteFromShell=async function/);
 assert.match(source,/if\(!allowed\)return originalNoteShortcut.apply/);
 assert.match(source,/navigateFromShell\('personal'\)/);
 assert.match(source,/view!=='finances'\|\|!allowed\|\|!financeToken/);
 assert.match(source,/exports.after\(link\)/);
 assert.match(source,/refresh.nextElementSibling!==link\)refresh.after\(link\)/);
 assert.match(source,/navigateFromShell\('submit'\)/);
 assert.match(app,/href="#finances" data-view="finances"/);
 assert.match(app,/window.renderShiftNoteLink\?\.\(\)/);
 assert.match(source,/MutationObserver\(\(\)=>window.renderPersonalFinanceNavigation\(\)\)/);
 assert.doesNotMatch(source,/nav.append\(a\)/);
});

test('support duration separates hours and minutes without changing stored decimal hours',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const fragment=src.slice(src.indexOf('  function supportHoursValue('),src.indexOf('  function daySections('));
 const {supportDurationParts,supportDurationValue,stepSupportDuration}=runInNewContext(fragment+';({supportDurationParts,supportDurationValue,stepSupportDuration})');
 assert.deepEqual(Array.from(supportDurationParts(null)),['','']);
 assert.deepEqual(Array.from(supportDurationParts(0)),['0','00']);
 assert.deepEqual(Array.from(supportDurationParts(5.75)),['5','45']);
 assert.equal(supportDurationValue('5','15'),5.25);
 assert.equal(supportDurationValue('',''),null);
 assert.equal(supportDurationValue('0','00'),0);
 assert.ok(Number.isNaN(supportDurationValue('24','15')));
 assert.ok(Number.isNaN(supportDurationValue('5','20')));
 assert.equal(stepSupportDuration(5.75,'minutes',1),6);
 assert.equal(stepSupportDuration(23.75,'hours',1),24);
 assert.equal(stepSupportDuration(0,'minutes',-1),0);
 assert.equal(stepSupportDuration(4.5,'hours',-1),3.5);
 assert.match(src,/durationUnit\('hours',wholeHours,24,1\)/);
 assert.match(src,/durationUnit\('minutes',minutes,45,15\)/);
});

test('My day saves multiple goals and a clearable worker assistance level under Support',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function main(){'));
 const events=src.slice(src.indexOf('  function wire(el){'),src.indexOf('  async function saveDay(){'));
 const ctx={crypto,formatDate:String,safe:String,draw:()=>{},saving:false,dayMessage:'',dirty:false,
   dayOpen:new Set([0,1,2]),rows:[],showDayPreview:false,data:null,monthSourceData:null};
 const api=runInNewContext(helpers+events+';({blankDay,wire,dayMarkup,dailyRecord,asDaily,sharedDay})',ctx);
 const day=ctx.dailyDraft=api.blankDay('2026-12-08');
 const slider={value:'1',setAttribute(){},focus(){},matches:s=>s==='[data-day-assistance]'};
 const output={},clear={},buttons=Array.from({length:6},()=>({setAttribute(k,v){this[k]=v;}}));
 const scale={querySelector:s=>s==='output'?output:s==='[data-clear-assistance]'?clear:slider,querySelectorAll:()=>buttons};
 const el={querySelector:s=>s==='.day-assistance'?scale:s==='[data-day-assistance]'?slider:null,querySelectorAll:()=>[]};
 api.wire(el);
 const click=dataset=>el.onclick({target:{closest:()=>({dataset})}});
 assert.match(api.dayMarkup(),/<output aria-live="polite">Not recorded/);
 slider.onclick({target:slider});
 assert.equal(day.assistance,'Supervised');
 click({dayLevel:'5'});
 assert.equal(slider.value,'6');
 slider.value='4';el.oninput({target:slider});
 assert.equal(output.textContent,'Helped initiate tasks');
 assert.equal(buttons.filter(b=>b['aria-pressed']==='true').length,1);
 const groups=['Home and daily activities','Communication and autonomy'];
 day.choices={goals:['Home','Daily activities','Communication','Autonomy'],enabled:['Autonomy'],helped:['Communication']};
 const original=JSON.stringify(day.choices);
 const previous=api.dayMarkup();
 assert.equal(JSON.stringify(day.choices),original);
 assert.equal(previous.match(/data-day-choice="goals" [^>]*aria-pressed="true"/g).length,2);
 assert.doesNotMatch(previous,/data-day-choice="goals" data-value="(Home|Daily activities|Communication|Autonomy)"/);
 for(const value of groups)click({dayChoice:'goals',value});
 assert.equal(day.choices.goals.length,0);
 assert.equal(day.choices.enabled.length,0);
 assert.deepEqual(day.choices.helped,['Communication']);
 for(const value of groups)click({dayChoice:'goals',value});
 const saved=ctx.dailyDraft=api.asDaily(api.dailyRecord(day));
 assert.equal(api.sharedDay(saved,'handover'),'');
 saved.share[1]={handover:true};
 assert.match(api.sharedDay(saved,'handover'),/Highest level of assistance: Helped initiate tasks/);
 assert.match(api.sharedDay(saved,'handover'),/Goal category: Home and daily activities, Communication and autonomy/);
 assert.match(api.dayMarkup(),/data-day-level="3" aria-pressed="true"/);
 assert.match(api.dayMarkup(),/data-day-choice="goals" data-value="Home and daily activities" aria-pressed="true"/);
 click({clearAssistance:''});
 assert.equal(clear.hidden,true);
 assert.doesNotMatch(api.sharedDay(saved,'handover'),/Highest level/);
});

test('Edit saved day updates only the chosen record and protects an unsaved draft',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const helpers=src.slice(src.indexOf('  const recordTabs='),src.indexOf('  function main(){'));
 const handlers=src.slice(src.indexOf('  function wire(el){'),src.indexOf('  async function keepMatch('));
 const ctx={crypto,safe:String,formatDate:String,draw(){},confirm:()=>false,dirty:false,saving:false,version:1,
   dayMessage:'',error:'',recordsTab:'day',view:'personal',allowed:true,financeToken:'test',dayTextOpen:new Set(),
   rows:[],dayOpen:new Set([0,1,2]),showDayPreview:false,data:null,monthSourceData:null};
 const api=runInNewContext(helpers+handlers+';({blankDay,dailyRecord,asDaily,dayMarkup,wire,saveDay,dayDraftFor})',ctx);
 const make=value=>{
   const d=api.blankDay('2026-12-08');
   d.notes.observation=value;
   d.share={0:{handover:true},3:{sunday:true}};
   return api.dailyRecord(d);
 };
 const first=make('First'),second=make('Second');
 ctx.rows=[first,second];
 ctx.dailyDraft=api.blankDay('2026-12-09');
 const el={querySelector:()=>null,querySelectorAll:()=>[]};
 api.wire(el);
 const choose=value=>{
   const target={value,matches:q=>q==='[data-edit-saved-day]'};
   el.onchange({target});
   return target.value;
 };
 assert.match(api.dayMarkup(),/Edit saved day.*entry 2/);
 choose(second.id);
 assert.equal(ctx.dailyDraft.notes.observation,'Second');
 assert.match(api.dayMarkup(),/Save changes/);
 ctx.showDayPreview=true;
 assert.doesNotMatch(api.dayMarkup(),/Include in handover|Include in Sunday email|data-day-share=/);
 assert.match(api.dayMarkup(),/data-remove-sharing="0"/);
 ctx.dailyDraft.notes.observation='Edited';
 ctx.dirty=true;
 assert.equal(choose(first.id),second.id);
 assert.equal(ctx.dailyDraft.notes.observation,'Edited');
 ctx.rpc=async(action,[record])=>{assert.equal(action,'DaySave');assert.equal(record.id,second.id);return {record};};
 await api.saveDay();
 assert.equal(ctx.rows.length,2);
 assert.equal(ctx.dirty,false);
 assert.equal(api.dayDraftFor('2026-12-08',ctx.rows,second.id).notes.observation,'Edited');
 assert.equal(api.dayDraftFor('2026-12-08',ctx.rows,first.id).notes.observation,'First');
 assert.equal(ctx.dailyDraft.share[3].sunday,true);
});

test('signed-in owner can list daily records without a finance session, workers cannot',async()=>{
 const dailyRequest=(action,args=[])=>new Request('https://app.example/api/rpc',{method:'POST',headers:{Origin:'https://app.example',Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({action:'SUPPORT_APP_personal'+action,args})});
 const a=mocked(owner);const res=await handle(dailyRequest('DayList'),env,a.fetcher);
 assert.equal(res.status,200);assert.equal(a.calls.length,2);
 assert.match(a.calls[1].url,/kind=eq.evidence&outcome=like.MY%5C_DAY%5C_V1:/);
 const b=mocked(worker);assert.equal((await handle(dailyRequest('DayList'),env,b.fetcher)).status,403);assert.equal(b.calls.length,1);
 const c=mocked(owner);assert.equal((await handle(dailyRequest('DaySave',[record]),env,c.fetcher)).status,502);assert.equal(c.calls.length,1);
 const day={...record,kind:'evidence',outcome:'MY_DAY_V1:'+JSON.stringify({id:record.id,date:record.record_date,ratings:{},choices:{},notes:{},share:{}})};
 const d=mocked(owner,true,(url,options)=>options.method==='PATCH'?Response.json([]):Response.json([JSON.parse(options.body)]));
 assert.equal((await handle(dailyRequest('DaySave',[day]),env,d.fetcher)).status,200);
 assert.match(d.calls[1].url,/kind=eq.evidence&outcome=like.MY%5C_DAY%5C_V1:/);
 assert.equal(d.calls[1].options.method,'PATCH');assert.equal(d.calls[2].options.method,'POST');
 assert.doesNotMatch(d.calls[2].options.headers.Prefer,/merge-duplicates/);
});

test('Nightly next visitor lookup requires the owner and leaves normal worker routing unchanged',async()=>{
 const make=mode=>new Request('https://app.example/api/rpc',{method:'POST',headers:{Origin:'https://app.example',Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({action:'SUPPORT_APP_nextVisitor',args:['2026-12-10','',mode]})});
 const no=mocked(worker);
 assert.equal((await handle(make('nightly'),env,no.fetcher)).status,403);assert.equal(no.calls.length,1);
 let bridgeCalls=0;
 const fetcher=async(url,options)=>{
   if(url.endsWith('/auth/v1/user'))return Response.json({id:userId,email:owner,email_confirmed_at:'2026-11-01'});
   if(url===env.APPS_SCRIPT_URL){bridgeCalls++;const payload=JSON.parse(JSON.parse(options.body).payload);assert.equal(payload.action,'SUPPORT_APP_nextVisitor');assert.equal(payload.args[2],'nightly');return Response.json({ok:true,result:{name:'Example worker'}});}
   throw Error('Unexpected request');
 };
 const result=await handle(make('nightly'),env,fetcher);assert.equal(result.status,200);assert.equal((await result.json()).result.name,'Example worker');assert.equal(bridgeCalls,1);
});

test('late handover preview is owner-only, uses the saved note and binds confirmation to its contents',async()=>{
 const now=new Date(),date=new Date(Date.parse(new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Melbourne'}).format(now))-86400000).toISOString().slice(0,10);
 const day={id:recordId,date,ratings:{regulation:'Usual'},choices:{},notes:{},share:{},handoverOverride:'My saved late note',extraDay:{mood:{angle:180,radius:50,darkness:25}}};
 const row={id:recordId,kind:'evidence',status:'done',record_date:date,updated_at:new Date().toISOString(),outcome:'MY_DAY_V1:'+JSON.stringify(day)};
 let sends=0;
 const make=mail=>async(url,options)=>{
   if(url.endsWith('/auth/v1/user'))return Response.json({id:userId,email:mail,email_confirmed_at:'2026-11-01'});
   if(url.includes('/rest/v1/support_personal_records'))return Response.json([row]);
   if(url===env.APPS_SCRIPT_URL){
     const payload=JSON.parse(JSON.parse(options.body).payload);
     if(payload.action==='SUPPORT_APP_financeKeepAlive')return Response.json({ok:true,result:{}});
     assert.equal(payload.args[0],date);assert.deepEqual(payload.args[2],['My saved late note']);
     if(payload.action.endsWith('Preview'))return Response.json({ok:true,result:{recipient:'Example worker',recipientKey:'b'.repeat(64),scheduled:'sent'}});
     if(payload.action.endsWith('Send')){sends++;assert.equal(payload.args[4],'b'.repeat(64));assert.equal(payload.args.length,5);assert.equal(payload.args[3],true);return Response.json({ok:true,result:{sent:true,recipient:'Example worker'}});}
   }
   throw Error('Unexpected request');
 };
 assert.equal((await handle(request('LateHandoverPreview',[date]),env,make(worker))).status,403);
 const preview=await handle(request('LateHandoverPreview',[date]),env,make(owner));
 assert.equal(preview.status,200);const {result:p}=await preview.json();assert.equal(p.scheduled,'sent');assert.equal(sends,0);
 assert.equal((await handle(request('LateHandoverSend',[date,'0'.repeat(64),p.recipientKey]),env,make(owner))).status,409);assert.equal(sends,0);
 const send=await handle(request('LateHandoverSend',[date,p.fingerprint,p.recipientKey]),env,make(owner));
 assert.equal(send.status,200);assert.equal(sends,1);
});


test('the personal review mounts only from the unlocked owner list, and a delayed import cannot reopen a locked view',async()=>{
  const {readFileSync}=await import('node:fs');
  const {runInNewContext}=await import('node:vm');
  const code=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
  const clear=code.slice(code.indexOf('  function clearPrivateReview()'),code.indexOf('  function wipe()'));
  const mount=code.slice(code.indexOf('  async function mountPrivateReview('),code.indexOf('  function main(){')).replace("import('/records/review.js')","loadReview()");
  let release,imports=0,passed,cleared=null,hostCount=0;
  const module={mountPersonalReview(options){passed=options;},clearPersonalReview(host){cleared=host;}};
  const scope={reviewHost:null,reviewRenderId:0,reviewModule:null,reviewSection:'overview',allowed:true,financeToken:'session',loaded:true,loadedWithFinance:false,recordsTab:'review',view:'personal',
    existingNotes:()=>[{row:5,date:'2026-12-01',worker:'Test worker',text:'Submitted note'}],noteDate:n=>n.date,noteHoursFor:()=>2,
    today:()=> '2026-12-11',selectedTrackerMonth:()=> '2026-12',dayEntries:()=>[{id:'fixture',date:'2026-12-01'}],daySections:()=>['Written note','','Activities','Observations'],rows:[{id:'goal-1',kind:'goal',record_date:'2026-12-01',title:'Example goal',notes:'Original goal',outcome:'Example outcome',status:'ongoing'}],
    loadReview:()=>{imports++;return new Promise(resolve=>{release=resolve;});},
    document:{createElement(){hostCount++;return {isConnected:false,remove(){this.isConnected=false;}};}}};
  const outlet={replaceWith(host){host.isConnected=true;}};
  const api=runInNewContext(clear+mount+';({mountPrivateReview,clearPrivateReview})',scope);
  await api.mountPrivateReview(outlet);assert.equal(imports,0);
  scope.loadedWithFinance=true;scope.allowed=false;await api.mountPrivateReview(outlet);assert.equal(imports,0);
  scope.allowed=true;scope.financeToken='';await api.mountPrivateReview(outlet);assert.equal(imports,0);
  scope.financeToken='first';
  const stale=api.mountPrivateReview(outlet);assert.equal(imports,1);
  scope.financeToken='';api.clearPrivateReview();release(module);await stale;assert.equal(passed,undefined);
  scope.financeToken='second';const active=api.mountPrivateReview(outlet);release(module);await active;
  assert.equal(passed.shifts[0].text,'Submitted note');assert.equal(passed.shifts[0].worker,'Test worker');assert.equal(passed.shifts[0].minutes,120);assert.equal(passed.notes[0].id,'fixture');assert.equal(passed.notes[0].reviewContext,'Written note\n\nActivities\n\nObservations');assert.equal(passed.goalRiskRecords[0].title,'Example goal');assert.equal(passed.month,'2026-12');assert.equal(passed.host.isConnected,true);
  const host=passed.host;await api.mountPrivateReview(outlet);assert.equal(passed.host,host);assert.equal(hostCount,2);
  api.clearPrivateReview();assert.equal(cleared,host);assert.equal(host.isConnected,false);
});

test('if the personal review cannot load, the owner can open the original day editor',async()=>{
  const {readFileSync}=await import('node:fs');const {runInNewContext}=await import('node:vm');
  const code=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
  const clear=code.slice(code.indexOf('  function clearPrivateReview()'),code.indexOf('  function wipe()'));
  const mount=code.slice(code.indexOf('  async function mountPrivateReview('),code.indexOf('  function main(){')).replace("import('/records/review.js')","Promise.reject(Error('unavailable'))");
  const element=()=>({children:[],append(...children){this.children.push(...children);},setAttribute(){},remove(){this.isConnected=false;}});
  const body=element();let opened='';
  const scope={reviewHost:null,reviewRenderId:0,reviewModule:null,reviewSection:'overview',allowed:true,financeToken:'session',loaded:true,loadedWithFinance:true,view:'personal',recordsTab:'review',draw(){},switchRecordsTab(tab){opened=tab;},document:{createElement:element,getElementById:()=>body}};
  const render=runInNewContext(clear+mount+';mountPrivateReview',scope);
  await render({replaceWith(host){host.isConnected=true;}});
  const message=body.children[0];assert.match(message.textContent,/could not be loaded/);
  message.children.find(child=>child.textContent==='Open My day').onclick();assert.equal(opened,'day');
});

test('records navigation has five distinct pages with no submenu and legacy links use the consolidated pages',async()=>{
  const {readFileSync}=await import('node:fs');
  const {runInNewContext}=await import('node:vm');
  const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
  const menu=source.slice(source.indexOf('  const recordTabs='),source.indexOf('  let trackerMonth='))+
    source.slice(source.indexOf('  function recordsMainTab('),source.indexOf('  function switchRecordsTab('));
  const scope={financeToken:'unlocked',safe:String,recordsTab:'review',reviewSection:'overview'};
  const {recordsHeader,selectRecordsPage}=runInNewContext(menu+';({recordsHeader,selectRecordsPage})',scope);
  for(const [input,expected] of [['review','review'],['day','day'],['messages','messages'],['notes','notes'],['pack','pack'],['trends','review'],['saved','notes'],['experience','review']]){
    selectRecordsPage(input);
    const header=recordsHeader(scope.recordsTab);
    assert.deepEqual([...header.matchAll(/data-record-tab="([^"]+)"/g)].map(m=>m[1]),['review','day','notes','messages','pack']);
    assert.deepEqual([...header.matchAll(/<button[^>]+>([^<]+)<\/button>/g)].map(m=>m[1]),['Overview','My day','Notes','Emails','Review pack']);
    assert.equal((header.match(/aria-current="page"/g)||[]).length,1);
    assert.match(header,new RegExp('data-record-tab="'+expected+'"[^>]*aria-current="page"'));
  }
  scope.financeToken='';
  assert.equal(recordsHeader('review'),'');
  assert.equal(recordsHeader('day'),'');
});

test('overlapping chart, day ratings and shade pages share one tracker, while Notes and Review pack remain distinct',async()=>{
  const {readFileSync}=await import('node:fs');
  const {runInNewContext}=await import('node:vm');
  const source=readFileSync(new URL('../public/records/review.js',import.meta.url),'utf8');
  const isolated=source.replace(/^import .*;\n/gm,'').replace(/export function/g,'function');
  let selected='',focussed=false;
  const handlers={};
  const view={innerHTML:'',querySelector(selector){return selector.includes('personal-day-detail')?{focus(){focussed=true;}}:null;},addEventListener(event,handler){handlers[event]=handler;}};
  const state={view,host:{replaceChildren(){},querySelector(){return null;}},month:'2026-12',today:'2026-12-12',rows:[{date:'2026-12-01'}],openPanels:new Set(),selectedDates:new Set(['2026-12-01']),selectedShifts:new Map([['1',{}]]),section:'overview',week:2,rating:'harder',day:'2026-12-01',onSection(section){selected=section;}};
  const scope={personalChartHTML:()=>'<p>Chart</p>',personalTrackerHTML:()=>'<p>Tracker</p>',ratingsHTML:()=>'<p>Day ratings</p>',shadeTimelineHTML:()=>'<p>Shades</p>',summariesHTML:()=>'<p>Summaries</p>',supportNotesHTML:()=>'<p>Support notes</p>',packHTML:()=>'<p>Review pack</p>'};
  const api=runInNewContext(isolated+';({draw,attachHandlers})',scope);
  api.attachHandlers(state);
  api.draw(state);
  assert.doesNotMatch(view.innerHTML,/data-personal="section"|data-personal="record-view"|class="pr-tabs"/);
  assert.equal((view.innerHTML.match(/<p>Tracker<\/p>/g)||[]).length,1);
  for(const text of ['Chart','Day ratings','Shades'])assert.ok(view.innerHTML.includes('<p>'+text+'</p>'));
  assert.ok(view.innerHTML.indexOf('<p>Shades</p>') < view.innerHTML.indexOf('class="pr-columns"'));
  assert.match(view.innerHTML,/class="pr-month-summary"/);
  assert.doesNotMatch(view.innerHTML,/data-pr-detail="wellbeing"/);
  state.section='summaries';api.draw(state);
  assert.ok(view.innerHTML.includes('<p>Summaries</p>'));
  assert.ok(view.innerHTML.includes('<p>Support notes</p>'));
  assert.doesNotMatch(view.innerHTML,/<p>Tracker<\/p>/);
  state.section='pack';api.draw(state);
  assert.ok(view.innerHTML.includes('<p>Review pack</p>'));
  handlers.click({target:{closest(){return {dataset:{personal:'open-day',date:'2026-12-01'}};}}});
  assert.equal(state.section,'overview');assert.equal(selected,'overview');assert.equal(focussed,true);
  assert.equal(state.day,'2026-12-01');
  assert.equal(state.selectedDates.size,1);assert.equal(state.selectedShifts.size,1);
});

test('actual Sunday preview is owner-only, requires finance unlock and forwards only a valid upcoming Sunday',async()=>{
 const zone='Australia/Melbourne',today=new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date());
 const date=new Date(today+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+((7-date.getUTCDay())%7));
 const sunday=date.toISOString().slice(0,10);
 let actualCalls=0;
 const result={date:sunday,messages:[{recipient:'Example worker',subject:'Example subject',htmlBody:'<div style="color:#16465A">Actual email</div>'}],reviewCount:0};
 const make=(email,allowed=true)=>async(url,options)=>{
   if(url.endsWith('/auth/v1/user'))return Response.json({id:userId,email,email_confirmed_at:'2026-11-01'});
   if(url!==env.APPS_SCRIPT_URL)throw Error('Unexpected request');
   const p=JSON.parse(JSON.parse(options.body).payload);
   if(p.action==='SUPPORT_APP_financeKeepAlive')return Response.json(allowed?{ok:true,result:{}}:{ok:false,error:'Locked'});
   assert.equal(p.action,'SUPPORT_APP_personalWeeklyPreview');assert.deepEqual(p.args,[sunday]);actualCalls++;
   return Response.json({ok:true,result});
 };
 assert.equal((await handle(request('WeeklyPreview',[sunday]),env,make(worker))).status,403);
 assert.equal((await handle(request('WeeklyPreview',[sunday]),env,make(owner,false))).status,403);
 assert.equal((await handle(request('WeeklyPreview',['2026-01-01']),env,make(owner))).status,400);
 assert.equal(actualCalls,0);
 const response=await handle(request('WeeklyPreview',[sunday]),env,make(owner));
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).result,result);assert.equal(actualCalls,1);
});

test('weekly tasks use the verified owner and finance session and only accept a valid upcoming Sunday',async()=>{
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Melbourne'}).format(new Date());
 const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+((7-d.getUTCDay())%7));const sunday=d.toISOString().slice(0,10);
 const task={id:recordId,text:'Fold laundry'},result={date:sunday,saved:true,tasks:[task]};let writes=0;
 const mock=(email,approved=true)=>async(url,options)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:userId,email,email_confirmed_at:'yes'});
  const p=JSON.parse(JSON.parse(options.body).payload);
  if(p.action==='SUPPORT_APP_financeKeepAlive')return Response.json(approved?{ok:true,result:{}}:{ok:false,error:'Locked'});
  assert.equal(p.action,'SUPPORT_APP_personalWeeklyTaskSave');assert.equal(p.args[0],sunday);assert.equal(p.args[1].id,recordId);writes++;
  return Response.json({ok:true,result});
 };
 assert.equal((await handle(request('WeeklyTaskSave',[sunday,task]),env,mock(worker))).status,403);
 assert.equal((await handle(request('WeeklyTaskSave',[sunday,task]),env,mock(owner,false))).status,403);
 assert.equal((await handle(request('WeeklyTaskSave',[sunday,{...task,text:'   '}]),env,mock(owner))).status,400);
 assert.equal((await handle(request('WeeklyTaskSave',['2020-01-01',task]),env,mock(owner))).status,400);
 assert.equal(writes,0);
 let response=await handle(request('WeeklyTaskSave',[sunday,task]),env,mock(owner));assert.equal(response.status,200);assert.deepEqual((await response.json()).result,result);
 assert.equal(writes,1);
});

test('event preludes are separate owner-only weekly email edits, not calendar saves',async()=>{
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Melbourne'}).format(new Date());
 const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+((7-d.getUTCDay())%7));const sunday=d.toISOString().slice(0,10);
 const prelude={eventUrl:'https://calendar.google.com/calendar/event?eid=example',dayLabel:'Wed, 16 Dec',text:'A short prelude.\nAnother line.'},result={date:sunday,saved:true,preludes:[prelude]};let writes=0;
 const mock=(email,allowed=true)=>async(url,options)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:userId,email,email_confirmed_at:'yes'});
  const body=JSON.parse(JSON.parse(options.body).payload);
  if(body.action==='SUPPORT_APP_financeKeepAlive')return Response.json(allowed?{ok:true,result:{}}:{ok:false,error:'Locked'});
  assert.equal(body.action,'SUPPORT_APP_personalWeeklyPreludeSave');assert.deepEqual(body.args,[sunday,prelude]);writes++;return Response.json({ok:true,result});
 };
 assert.equal((await handle(request('WeeklyPreludeSave',[sunday,prelude]),env,mock(worker))).status,403);
 assert.equal((await handle(request('WeeklyPreludeSave',[sunday,prelude]),env,mock(owner,false))).status,403);
 assert.equal((await handle(request('WeeklyPreludeSave',[sunday,{...prelude,eventUrl:'https://example.com/event?eid=fake'}]),env,mock(owner))).status,400);
 assert.equal((await handle(request('WeeklyPreludeSave',[sunday,{...prelude,text:'x'.repeat(401)}]),env,mock(owner))).status,400);
 const response=await handle(request('WeeklyPreludeSave',[sunday,prelude]),env,mock(owner));
 assert.equal(response.status,200);assert.deepEqual((await response.json()).result,result);assert.equal(writes,1);
});
