import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {panelSummary,summary} from '../lib/handover.mjs';

const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('  const recordTabs='),source.indexOf('  function main(){'));
const date='2026-12-09';
const safe=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function fixture(handovers=[],notes=[],calendarNotes=[]){
  const rows=[];
  const api=runInNewContext(helpers+`;({
    messageMarkup,lateHandoverMarkup,blankDay,dailyRecord,handoverDates,canSendHandoverDate,handoverEmailActions,
    weekly(p,index=0){weeklyPreview=p;weeklyRecipient=index;return sundayEmailPreview(p.date);},
    asDaily,daySections,extraDayLines,recordHandoverInput,handoverDraftText,editableHandoverText,dayForHandoverSave,earlierHandoverAnswers,
    panel:d=>previewDayPanel(d),
    recipient:name=>dayHandoverRecipients.set(today(),{name}),
    editor:d=>{dailyDraft=d;return dayMarkup();},
    preview(p,busy=false,mode='late'){lateHandoverMode=mode;lateHandoverPreview=p;lateHandoverBusy=busy;return lateHandoverMarkup();}
  })`,{rows,crypto,safe,today:()=>date,formatDate:String,data:null,monthSourceData:{handovers,notes,calendar:{supportNotes:calendarNotes}},
    dailyDraft:null,dayOpen:new Set([0,1,2]),dayMessage:'',showDayPreview:true,saving:false,dirty:false});
  return {api,rows};
}

test('scheduled and late delivery states are independent and prevent unsafe repeats',()=>{
  const {api}=fixture();
  for(const [flags,scheduled,late,blocked] of [
    [{scheduled:'sent'},'sent','',false],
    [{scheduled:'check_delivery'},'check','',true],
    [{scheduled:'sent',deliveryUncertain:true},'sent','check',true],
    [{scheduled:'unknown',alreadySent:true},'','sent',true],
    [{scheduled:'completed'},'','',false],
    [{scheduled:'unknown'},'','',false]
  ]){
    const item={date,recipient:'Reader',lines:['Message'],...flags};
    const html=api.preview(item);
    const status=html.match(/<dl class="handover-status">([\s\S]*?)<\/dl>/)[1];
    assert.deepEqual([...status.matchAll(/<div class="([^"]*)">/g)].map(m=>m[1]),[scheduled,late]);
    const labels=[...status.matchAll(/<dd>(.*?)<\/dd>/g)].map(m=>m[1]);
    assert.equal(/^sent$/i.test(labels[0]),flags.scheduled==='sent');
    assert.equal(/^(already )?sent$/i.test(labels[1]),!!flags.alreadySent);
    const button=html.match(/<button[^>]*data-late-confirm[^>]*>/)[0];
    assert.equal(button.includes('disabled'),blocked);
    if(!flags.alreadySent)assert.match(html,/role="alert"/);
    assert.match(api.preview(item,true),/data-late-confirm[^>]*disabled/);
  }
});

test('previews escape content, support notes alone and stay on their selected date',()=>{
  const {api}=fixture();
  const item={date,recipient:'<reader>',lines:[],panel:{rows:[{label:'<label>',value:'<value>'}]}};
  const html=api.preview(item);
  for(const text of ['reader','label','value'])assert.ok(html.includes('&lt;'+text+'&gt;'));
  assert.match(html,/data-late-confirm/);
  assert.doesNotMatch(api.lateHandoverMarkup('2026-12-08'),/data-late-confirm|&lt;reader&gt;/);
  assert.match(api.preview({...item,lines:['<body>\nNext']}),/&lt;body&gt;\nNext/);
});

test('the next email, last handover, Sunday draft and history use their own saved content',()=>{
  const {api,rows}=fixture([
    {date:'6 Dec 2026',worker:'One',comment:'Older record'},
    {date:'08/12/2026',worker:'<worker>',comment:'First\n<second>'}
  ]);
  const day=api.blankDay(date);
  day.notes={handover:'<old draft>',observation:'Private answer',support:'Sunday selection'};
  day.share[1]={sunday:true};
  day.handoverOverride='Saved <email>';
  rows.push(api.dailyRecord(day));
  for(const [key,wording] of [['2026-12-08','Yesterday wording'],['2026-12-07','Monday wording']]){
    rows.push(api.dailyRecord({...api.blankDay(key),handoverOverride:wording}));
  }
  const html=api.messageMarkup(12);
  const headings=['Next handover email','Last handover','Upcoming Sunday email','Handover history'];
  const starts=headings.map(title=>html.indexOf('<h2>'+title+'</h2>'));
  assert.ok(starts.every((pos,i)=>pos>=0&&(!i||pos>starts[i-1])));
  const [next,last,sunday,history]=starts.map((pos,i)=>html.slice(pos,starts[i+1]));
  assert.match(next,/Saved &lt;email&gt;/);
  assert.doesNotMatch(next.replace(/<details\b[^>]*>[\s\S]*?<\/details>/g,''),/old draft|Sunday selection|Yesterday wording/);
  assert.match(html,/<details\b[^>]*>[\s\S]*?&lt;old draft&gt;/);
  assert.match(last,/Yesterday wording/);
  assert.match(last,/&lt;worker&gt;/);
  assert.match(last,/First\n&lt;second&gt;/);
  assert.doesNotMatch(last,/Monday wording|Older record/);
  assert.match(sunday,/Sunday selection/);
  assert.match(history,/Monday wording[\s\S]*Older record/);
  assert.doesNotMatch(html,/Private answer|<worker>|<email>|<second>|data-late-confirm|class="handover-status"/);
});

test('history preserves earlier records beyond the first thirty',()=>{
  const handovers=Array.from({length:35},(_,i)=>({
    date:new Date(Date.UTC(2026,11,8-i)).toISOString().slice(0,10),worker:'Reader',comment:'Record '+i+'.'
  }));
  const history=fixture(handovers).api.messageMarkup(12).split('<h2>Handover history</h2>')[1];
  assert.match(history,/Record 31\.[\s\S]*Record 34\./);
});

test('the upcoming dates roll over at the Melbourne cutoffs',()=>{
  const {api}=fixture();
  const sunday='2026-12-13';
  assert.equal(api.handoverDates(sunday,13).sunday,sunday);
  assert.equal(api.handoverDates(sunday,14).sunday,'2026-12-20');
  assert.equal(api.handoverDates(sunday,20).next,sunday);
  assert.equal(api.handoverDates(sunday,21).next,'2026-12-14');
  assert.equal(api.handoverDates('2026-12-31',21).next,'2027-01-01');
});

test('the email editor keeps paragraphs and the private preview stays separate',()=>{
  const scope={crypto,safe,today:()=>date,formatDate:String,rows:[],dayOpen:new Set([0,1,2]),
    dayMessage:'',showDayPreview:true,saving:false,dirty:false,data:null,monthSourceData:null};
  const html=runInNewContext(helpers+`
    const dailyDraft=blankDay(today());
    dailyDraft.notes.observation='Private answer';
    dailyDraft.handoverOverride='First paragraph.\\n\\n<Second paragraph>';
    dayMarkup();
  `,scope);
  assert.match(html,/<label id="day-handover-label" for="day-handover-text">/);
  const email=html.match(/<textarea id="day-handover-text"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  assert.equal(email,'First paragraph.\n\n&lt;Second paragraph&gt;');
  assert.match(html,/data-private-day-text>[\s\S]+Private answer/);
});

test('the day panel shows the same allowed fields and colours as the email service',()=>{
  const {api}=fixture();
  const empty=api.blankDay(date);
  const day={...empty,notes:{wellbeing:'Sample',priorities:'Example task',observation:'Private'},
    ratings:{regulation:'Usual',sleep:'Good',fatigue:'A bit less',pain:'Private'},
    extraDay:{mood:{angle:80,radius:50,darkness:20},notes:{mood:'Sample',risks:'Private'},
      risks:['Pain getting worse','Private'],medicationDaytime:'Once',medicationSleep:'None'},
    choices:{activities:['Laundry','Private','Laundry'],priorities:['Admin','Groceries'],pace:['A slower pace']},
    anxiety:3,approach:'Offer to actively help me.'};
  for(const d of [empty,day,{...day,extraDay:{notes:{mood:'Another line'}}}]){
    const expected=panelSummary({outcome:'MY_DAY_V1:'+JSON.stringify(d)},d.date);
    assert.deepEqual(JSON.parse(JSON.stringify(api.panel(d))),expected);
  }
});

test('the next email and My day use the same greeting, worker quotes and day panel',()=>{
  const {api,rows}=fixture([{worker:'Sample',date,comment:'<comment>'}],
    [{worker:'Sample',date:'9 Dec 2026',row:12,worthNoting:'<quote>',text:'Private formal note'}]);
  api.recipient('One and Two');
  const day=api.blankDay(date);
  day.notes={wellbeing:'<panel>',observation:'Private answer'};
  day.handoverOverride='<wording>';
  rows.push(api.dailyRecord(day));
  const next=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  const editor=api.editor(day);
  assert.match(editor,/data-day-mail/);
  const myDay=editor.split('data-day-mail')[1].split('data-private-day-text')[0];
  for(const html of [next,myDay]){
    const text=html.replace(/<[^>]*>/g,'').replace(/\s+/g,' ');
    assert.match(text,/Hi One and Two, as you are, or were, the next people .*chosen ones/);
    assert.match(text,/After seeing Georgia on Wednesday \(9 Dec\), Sample wanted to mention:/);
    assert.match(text,/They also wrote in their notes:/);
    for(const cls of ['handover-mail','mail-quote','mail-panel','mail-more'])assert.ok(html.includes(cls),cls);
    assert.match(html,/<details\b[^>]*mail-more[^>]*>[\s\S]*?More about the day/);
    for(const field of ['comment','quote','wording','panel'])assert.ok(html.includes('&lt;'+field+'&gt;'),field);
    assert.doesNotMatch(html,/<(?:comment|quote|wording|panel)>|Private formal note|Private answer|data-late-confirm/);
  }
});

test('worker quotes require an unambiguous matching date, author and submission',()=>{
  const comment={worker:'Sample',date,comment:'Example message'};
  const note={worker:'Sample',date,row:12,worthNoting:'Excluded quote',text:'Excluded full note'};
  for(const [record,notes] of [
    [comment,[{...note,worker:'Different'}]],
    [comment,[{...note,date:'2026-12-08'}]],
    [comment,[{...note,worthNoting:' N/A '}]],
    [comment,[note,{...note,row:13,worthNoting:'Excluded second'}]],
    [{...comment,submissionId:'first'},[{...note,submissionId:'second'}]]
  ]){
    const {api}=fixture([record],notes);
    const next=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
    const email=next.split('<section class="handover-note-reference">')[0];
    assert.match(email,/Example message/);
    assert.doesNotMatch(email,/Excluded|N\/A|They also wrote in their notes/);
    if(next.includes('handover-note-reference'))assert.match(next,/not included in the email preview/);
  }
});

test('after nine a saved preview remains available without claiming delivery or offering to send',()=>{
  const {api,rows}=fixture();
  rows.push(api.dailyRecord({...api.blankDay(date),handoverOverride:'Still available'}));
  const next=api.messageMarkup(21).split('<h2>Last handover</h2>')[0];
  assert.match(next,/data-preview-date/);
  assert.match(next,/Still available/);
  assert.match(next,/Delivery has not been checked/);
  assert.doesNotMatch(next,/data-late-confirm|data-late-preview|9 pm Melbourne time/);
  rows.push(api.dailyRecord({...api.blankDay('2026-12-10'),handoverOverride:'New message'}));
  const tomorrow=api.messageMarkup(21).split('<h2>Last handover</h2>')[0];
  assert.match(tomorrow,/New message/);
  assert.doesNotMatch(tomorrow,/Still available/);
});

test('a late preview uses its confirmed recipient and validates the colour',()=>{
  const {api}=fixture();
  api.recipient('New visitor');
  const item={date,recipient:'Original visitor',lines:['First','Second'],panel:{shade:'#336699',rows:[]}};
  const html=api.preview(item);
  assert.match(html,/Hi Original visitor,/);
  assert.match(html,/mail-swatch[^>]*>[\s\S]*#336699/);
  assert.match(html,/This day&#39;s shade of blue/);
  assert.doesNotMatch(html,/Today&#39;s shade of blue/);
  assert.match(html,/<p>First<\/p><p>Second<\/p>/);
  assert.doesNotMatch(html,/New visitor|data-handover-recipient/);
  assert.doesNotMatch(api.preview({...item,panel:{shade:'red;background:url(test)',rows:[]}}),/mail-swatch|url\(test\)/);
});

test('My day separates support outcomes and retains existing worry reasons',()=>{
  const {api,rows}=fixture();
  const d=api.blankDay(date);
  d.notes.support='Prior saved outcome';
  d.extraDay={risks:['Pain getting worse'],notes:{risks:'Prior saved reason'}};
  rows.push(api.dailyRecord(d));
  const html=api.editor(d);
  assert.match(html,/<textarea[^>]*aria-label="What support enabled" data-day-note="support">Prior saved outcome<\/textarea>/);
  assert.match(html,/<textarea[^>]*aria-label="What support helped maintain for me" data-day-note="maintained"><\/textarea>/);
  assert.match(html,/<h3>My worries<\/h3>/);
  assert.match(html,/data-extra-risk="Pain getting worse" checked/);
  assert.match(html,/<textarea[^>]*aria-label="Anything specific about the reasons" data-extra-note="risks"[^>]*>Prior saved reason<\/textarea>/);
  assert.equal(api.handoverDraftText(d),'');
  api.recordHandoverInput(d,'notes.maintained',undefined,'New outcome');
  d.notes.maintained='New outcome';
  const record=api.dailyRecord(d),restored=api.asDaily(record);
  assert.equal(restored.notes.support,'Prior saved outcome');
  assert.equal(restored.notes.maintained,'New outcome');
  assert.equal(restored.extraDay.notes.risks,'Prior saved reason');
  assert.match(api.daySections(restored)[1],/What support enabled: Prior saved outcome\nWhat support helped maintain for me: New outcome/);
  assert.match(api.extraDayLines(restored).risks,/My worries: Pain getting worse\nReason details: Prior saved reason/);
  assert.deepEqual(summary(record,date),['What support helped maintain for me\nNew outcome']);
  assert.equal(api.handoverDraftText(restored),summary(record,date).join('\n\n'));
});

test('older enrolled field labels retain their original email wording after relabeling the form',()=>{
  const {api}=fixture();
  const d=api.blankDay(date);
  d.notes.support='Earlier outcome';
  d.extraDay={notes:{risks:'Earlier reason'}};
  d.handoverTextFields=['notes.support','extraDay.notes.risks'];
  const expected=['Something support made possible\nEarlier outcome','Worries, what happened and what helped\nEarlier reason'];
  assert.deepEqual(summary(api.dailyRecord(d),date),expected);
  assert.equal(api.handoverDraftText(d),expected.join('\n\n'));
  d.handoverEdit=[expected.join('\n\n').length,0,'\nEdited'];
  const saved=api.asDaily(api.dailyRecord(d));
  assert.equal(api.handoverDraftText(saved),expected.join('\n\n')+'\nEdited');
  assert.deepEqual(summary(api.dailyRecord(saved),date),[expected[0],expected[1]+'\nEdited']);
});

test('worry reasons remain selectable and saved but are left out of the handover email',()=>{
  const handlers=source.slice(source.indexOf('  function wire(el){'),source.indexOf('  async function saveDay(){'));
  const scope={crypto,safe,today:()=>date,formatDate:String,rows:[],dailyDraft:null,dayOpen:new Set([0,1,2]),dayMessage:'',showDayPreview:false,saving:false,dirty:false,data:null,monthSourceData:null};
  const api=runInNewContext(helpers+handlers+';({blankDay,dayMarkup,wire,dailyRecord,asDaily,extraDayLines,handoverDraftText,editableHandoverText,dayForHandoverSave,previewDayPanel})',scope);
  const day=scope.dailyDraft=api.blankDay(date);
  day.extraDay={risks:['Pain getting worse'],notes:{risks:'Previously written reason'}};
  assert.match(api.dayMarkup(),/<legend>Reasons for my worries<\/legend>/);
  assert.match(api.dayMarkup(),/data-worry-reason="Fatigue or poor sleep" /);
  const root={querySelector:()=>null,querySelectorAll:()=>[]};
  api.wire(root);
  function choose(value,checked){
    root.onchange({target:{dataset:{worryReason:value},checked}});
  }
  const original=api.handoverDraftText(day);
  choose('Fatigue or poor sleep',true);
  choose('Not enough support',true);
  choose('Not sure',true);
  choose('Not sure',false);
  choose('Unknown option',true);
  assert.equal(scope.dirty,true);
  const record=api.dailyRecord(day),stored=api.asDaily(record);
  assert.deepEqual([...stored.extraDay.worryReasons],['Fatigue or poor sleep','Not enough support']);
  assert.deepEqual([...stored.extraDay.risks],['Pain getting worse']);
  assert.equal(stored.extraDay.notes.risks,'Previously written reason');
  assert.match(api.extraDayLines(stored).risks,/Reasons for my worries: Fatigue or poor sleep, Not enough support/);
  scope.dailyDraft=stored;
  assert.match(api.dayMarkup(),/data-worry-reason="Fatigue or poor sleep" checked/);
  assert.equal(original,'');
  const wording='My worries: Pain getting worse\nReasons for my worries: Fatigue or poor sleep, Not enough support';
  assert.equal(api.handoverDraftText(stored),wording);
  assert.equal(summary(record,date).join('\n\n'),wording);
  assert.match(JSON.stringify(api.previewDayPanel(stored)),/Fatigue or poor sleep, Not enough support/);
  assert.doesNotMatch(JSON.stringify(api.previewDayPanel(stored)),/Previously written reason/);
  assert.doesNotMatch(api.dayMarkup().match(/<textarea id="day-handover-text"[^>]*>([\s\S]*?)<\/textarea>/)[1],/My worries:|Reasons for my worries:/);
  assert.equal(summary(api.dailyRecord(api.dayForHandoverSave(stored)),date).join('\n\n'),'');
  stored.handoverOverride='A message I wrote.\n\n'+wording;
  choose('Not enough support',false);
  assert.equal(api.handoverDraftText(stored),'A message I wrote.');
  choose('Fatigue or poor sleep',false);
  assert.equal(api.handoverDraftText(stored),'A message I wrote.');
  choose('Not sure',true);
  assert.equal(api.handoverDraftText(stored),'A message I wrote.');
  root.onchange({target:{dataset:{extraRisk:'Pain getting worse'},checked:false}});
  assert.equal(api.handoverDraftText(stored),'A message I wrote.');
  assert.deepEqual([...stored.extraDay.worryReasons],['Not sure']);
  stored.handoverOverride='Only my own words.';
  assert.equal(summary(api.dailyRecord(stored),date).join('\n\n'),'Only my own words.');
  assert.match(JSON.stringify(api.previewDayPanel(stored)),/Not sure/);
});

test('compressed email wording still restores with the correct base for old and new saved records',()=>{
  const {api}=fixture(),day=api.blankDay(date);
  day.notes.maintained='Sample answer';
  day.handoverTextFields=['notes.maintained'];
  day.extraDay={risks:['Pain getting worse'],worryReasons:['Not sure']};
  const oldBase='What support helped maintain for me\nSample answer';
  const old={...day,handoverEdit:[oldBase.length,0,'\nPrevious addition']};
  const expected=oldBase+'\nPrevious addition';
  const record=api.dailyRecord(old);
  assert.equal(api.handoverDraftText(api.asDaily(record)),expected);
  assert.equal(summary(record,date).join('\n\n'),expected);
  const newBase=api.handoverDraftText(day);
  const newer={...day,handoverWorriesVersion:1,handoverEdit:[newBase.length,0,'\nNew addition']};
  const newRecord=api.dailyRecord(newer);
  assert.equal(api.handoverDraftText(api.asDaily(newRecord)),newBase+'\nNew addition');
  assert.equal(summary(newRecord,date).join('\n\n'),newBase+'\nNew addition');
});

test('supported achievements stay in the day notes while independent achievements stay in the email',()=>{
  const {api,rows}=fixture();
  const d=api.blankDay(date);
  d.choices.activities=['Showered','Got dressed','Shower','Get dressed','Get up','Breakfast','Glass 1','Private unrecognised answer','Laundry'];
  d.choices.unmanaged=['Laundry'];
  for(const [hours,heading] of [[0,'What I achieved without any support'],[6,'What support enabled'],[null,'What I achieved']]){
    d.supportHours=hours;
    const record=api.dailyRecord(api.dayForHandoverSave(d)),expectedValue='Showered, Got dressed, Got up, Had breakfast, Glass 1';
    const expected=hours===6?'':heading+':\n'+expectedValue;
    assert.equal(api.editableHandoverText(d),expected);
    assert.deepEqual(summary(record,date),expected?[expected]:[]);
    const panel=panelSummary(record,date);
    assert.deepEqual(panel.rows.find(r=>r.label==='Achieved'),{label:'Achieved',heading,value:expectedValue});
    assert.deepEqual(JSON.parse(JSON.stringify(api.panel(d))),panel);
    const reopened=api.asDaily(record),html=api.editor(reopened);
    const box=html.match(/<textarea id="day-handover-text"[^>]*>([\s\S]*?)<\/textarea>/)[1];
    assert.equal(box,expected);
    assert.equal(Object.hasOwn(reopened,'handoverOverride'),false);
    assert.equal(api.editableHandoverText(reopened),expected);
    rows.splice(0,rows.length,record);
    const preview=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
    const [body,details]=preview.split('<details class="mail-more"');
    if(hours===6)assert.doesNotMatch(body,/What support enabled/);
    else assert.ok(body.includes(expected));
    assert.ok(details.includes(heading));
    assert.ok(details.includes(expectedValue));
    assert.doesNotMatch(preview,/Private unrecognised answer|Laundry/);
  }
});

test('achievement text follows changes to support hours and stays editable',()=>{
  const handlers=source.slice(source.indexOf('  function wire(el){'),source.indexOf('  async function saveDay(){'));
  const scope={crypto,safe,today:()=>date,formatDate:String,rows:[],dailyDraft:null,dayOpen:new Set([0,1,2]),dayMessage:'',showDayPreview:false,saving:false,dirty:false,data:null,monthSourceData:null};
  const api=runInNewContext(helpers+handlers+';({blankDay,wire,dailyRecord,handoverDraftText,setSupportHours})',scope);
  const d=scope.dailyDraft=api.blankDay(date);
  d.supportHours=0;
  d.choices.activities=['Showered'];
  // The old saved body contains a personal paragraph and the generated block.
  d.handoverOverride='A message from me.\n\nWhat I achieved without any support:\nShowered';
  api.setSupportHours(d,4);
  assert.equal(d.handoverOverride,'A message from me.');
  const root={querySelector:()=>null,querySelectorAll:()=>[]};
  api.wire(root);
  const toggle={dataset:{taskToggle:'',value:'Got dressed'},setAttribute(){},closest:()=>row};
  const row={dataset:{status:'1'},querySelector:s=>s==='[data-task-toggle]'?toggle:{textContent:''}};
  root.onclick({target:{closest:()=>toggle}});
  assert.equal(d.handoverOverride,'A message from me.');
  api.setSupportHours(d,0);
  assert.equal(d.handoverOverride,'A message from me.\n\nWhat I achieved without any support:\nShowered, Got dressed');
  d.handoverOverride='My own wording';
  assert.deepEqual(summary(api.dailyRecord(d),date),['My own wording']);
});

test('previously compressed handover edits are not shifted by the new achievement block',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.choices.activities=['Showered','Got dressed'];
  d.supportHours=0;
  d.notes.maintained='Example';
  d.handoverTextFields=['notes.maintained'];
  const oldBase='What support helped maintain for me\nExample';
  const older={...d,handoverWorriesVersion:1,handoverEdit:[oldBase.length,0,'\nOld addition']};
  assert.deepEqual(summary(api.dailyRecord(older),date),[oldBase+'\nOld addition']);
  const full=api.editableHandoverText(d);
  const newRecord={...api.dayForHandoverSave(d),handoverOverride:full+'\nNew addition'};
  assert.equal(api.handoverDraftText(api.asDaily(api.dailyRecord(newRecord))),full+'\nNew addition');
  assert.equal(summary(api.dailyRecord(newRecord),date).join('\n\n'),full+'\nNew addition');
});

test('a previously edited supported day removes the achievement section from the text box',()=>{
  const {api,rows}=fixture(),d=api.blankDay(date);
  d.supportHours=4;
  d.choices.activities=['Showered','Got dressed'];
  d.handoverOverride='A previously typed message.\n\nWhat support enabled:\nShowered, Got dressed';
  const prior=api.dailyRecord(d);
  rows.push(prior);
  const opened=api.asDaily(prior);
  const html=api.editor(opened);
  assert.match(html,/<textarea id="day-handover-text"[^>]*>A previously typed message\.<\/textarea>/);
  assert.equal(summary(prior,date).join('\n\n'),'A previously typed message.\n\nWhat support enabled:\nShowered, Got dressed');
  assert.equal(summary(api.dailyRecord(opened),date).join('\n\n'),'A previously typed message.');
  opened.handoverOverride='A shorter message.';
  const next=api.editor(api.asDaily(api.dailyRecord(opened)));
  assert.match(next,/<textarea id="day-handover-text"[^>]*>A shorter message\.<\/textarea>/);
});

test('a long automatically generated achievement email uses the preexisting compact saved wording format',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.supportHours=0;
  d.choices.activities=['Showered','Got dressed'];
  d.notes.support='x'.repeat(3600);
  d.handoverTextFields=['notes.support'];
  d.notes.maintained='y'.repeat(1400);
  d.handoverTextFields.push('notes.maintained');
  const expected=api.editableHandoverText(d);
  const record=api.dailyRecord(api.dayForHandoverSave(d));
  assert.ok(Object.hasOwn(JSON.parse(record.outcome.slice(10)),'handoverEdit'));
  assert.equal(summary(record,date).join('\n\n'),expected);
  const reopened=api.asDaily(record);
  api.editor(reopened);
  assert.equal(api.editableHandoverText(reopened),expected);
  assert.equal(Object.hasOwn(reopened,'handoverOverride'),false);
});

test('specific tasks appear in the same paragraph as the selected priority and support names stay recorded privately',()=>{
  const {api,rows}=fixture(),d=api.blankDay(date);
  d.ratings.regulation='A bit harder';
  d.choices.priorities=['Getting out'];
  d.approach='Ask if I feel up to it and set a timer.';
  d.anxiety=4;
  d.notes.supportPerson='Sample person';
  d.notes.priorities='Return a library book';
  d.handoverTextFields=['notes.priorities','notes.supportPerson'];
  const wording=api.editableHandoverText(d);
  assert.match(wording,/They also reluctantly listed getting out as something they’ve been putting off and suggested asking if they feel up to it and setting a timer\. They also specified Return a library book as another thing to do\./);
  assert.doesNotMatch(wording,/Support person|Sample person|Tasks I am putting off/);
  const record=api.dailyRecord(api.dayForHandoverSave(d));
  assert.equal(summary(record,date).join('\n\n'),wording);
  const reopened=api.asDaily(record);
  assert.equal(reopened.notes.supportPerson,'Sample person');
  assert.equal(reopened.notes.priorities,'Return a library book');
  rows.push(record);
  const ui=api.editor(reopened);
  assert.match(ui,/<textarea id="day-handover-text"[^>]*>[\s\S]*They also specified Return a library book as another thing to do\.<\/textarea>/);
  assert.equal(Object.hasOwn(reopened,'handoverOverride'),false);
  assert.doesNotMatch(JSON.stringify(api.earlierHandoverAnswers(reopened)),/notes.supportPerson/);
  const earlier=api.blankDay(date);
  earlier.notes.priorities='An earlier private answer';
  assert.equal(api.editableHandoverText(earlier),'');
  api.recordHandoverInput(earlier,'notes.priorities','',earlier.notes.priorities);
  assert.equal(api.editableHandoverText(earlier),'Georgia specified An earlier private answer as something to do.');
});

test('existing manual drafts are updated once and typing the specific task updates only its sentence',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.choices.priorities=['Getting out'];
  d.notes.supportPerson='Sample person';
  d.notes.priorities='Old task';
  d.handoverTextFields=['notes.priorities','notes.supportPerson'];
  d.handoverOverride='Georgia reluctantly listed getting out as something they’ve been putting off.\n\nSupport person\nSample person\n\nTasks I am putting off\nOld task\n\nMy other message mentioning Sample person.';
  const old=d.handoverOverride;
  api.editor(d);
  assert.equal(d.handoverOverride,'Georgia reluctantly listed getting out as something they’ve been putting off. They also specified Old task as another thing to do.\n\nMy other message mentioning Sample person.');
  api.recordHandoverInput(d,'notes.priorities','Old task','New task');d.notes.priorities='New task';
  assert.match(d.handoverOverride,/They also specified New task as another thing to do\./);
  assert.doesNotMatch(d.handoverOverride,/Old task|Support person|Tasks I am putting off/);
  api.recordHandoverInput(d,'notes.supportPerson','Sample person','New person');d.notes.supportPerson='New person';
  assert.doesNotMatch(d.handoverOverride,/New person/);
  api.recordHandoverInput(d,'notes.priorities','New task','');d.notes.priorities='';
  assert.equal(d.handoverOverride,'Georgia reluctantly listed getting out as something they’ve been putting off.\n\nMy other message mentioning Sample person.');
  assert.deepEqual(summary(api.dailyRecord(api.dayForHandoverSave(d)),date),d.handoverOverride.split('\n\n'));
  assert.equal(api.asDaily(api.dailyRecord(d)).notes.supportPerson,'New person');
  // Opening a newly saved deliberately edited draft does not append removed text.
  d.handoverOverride='My own words';
  d.notes.priorities='Kept privately in the day record';
  assert.match(api.editor(api.asDaily(api.dailyRecord(api.dayForHandoverSave(d)))),/<textarea id="day-handover-text"[^>]*>My own words<\/textarea>/);
  assert.ok(old.includes('Support person'));
});

test('the written feeling answer is clearly attributed without a heading, preserving the actual text',()=>{
  const {api,rows}=fixture(),d=api.blankDay(date);
  d.ratings.regulation='A bit harder';
  d.notes.wellbeing='A <sample> answer.\n\nMy second paragraph.';
  d.handoverTextFields=['notes.wellbeing'];
  const quote='Georgia wrote, “A <sample> answer.\n\nMy second paragraph.”';
  const wording=api.editableHandoverText(d);
  assert.ok(wording.includes(quote));
  assert.doesNotMatch(wording,/How I feel/);
  const record=api.dailyRecord(api.dayForHandoverSave(d));
  assert.equal(summary(record,date).join('\n\n'),wording);
  rows.push(record);
  const restored=api.asDaily(record),html=api.editor(restored);
  assert.equal(restored.notes.wellbeing,d.notes.wellbeing);
  assert.match(html,/<p class="mail-personal-quote">“A &lt;sample&gt; answer\.\n\nMy second paragraph\.”/);
  assert.equal(Object.hasOwn(restored,'handoverOverride'),false);
  const prior={...d,handoverOverride:'Previous paragraph.\n\nHow I feel\n'+d.notes.wellbeing+'\n\nExtra paragraph.',handoverFeelingVersion:undefined};
  api.editor(prior);
  assert.equal(prior.handoverOverride,'Previous paragraph.\n\n'+quote+'\n\nExtra paragraph.');
  api.recordHandoverInput(prior,'notes.wellbeing',d.notes.wellbeing,'Revised text');prior.notes.wellbeing='Revised text';
  assert.equal(prior.handoverOverride,'Previous paragraph.\n\nGeorgia wrote, “Revised text”\n\nExtra paragraph.');
  api.recordHandoverInput(prior,'notes.wellbeing','Revised text','');prior.notes.wellbeing='';
  assert.equal(prior.handoverOverride,'Previous paragraph.\n\nExtra paragraph.');
});

test('an earlier automatically generated body picks up the new attribution and still follows the form',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.notes.wellbeing='Example text';
  d.handoverTextFields=['notes.wellbeing'];
  d.choices.activities=['Showered'];
  d.supportHours=0;
  d.handoverAutomaticText=true;
  d.handoverActivitiesVersion=1;
  d.handoverWordingVersion=1;
  d.handoverOverride='How I feel\nExample text\n\nWhat I achieved without any support:\nShowered';
  api.editor(d);
  assert.equal(Object.hasOwn(d,'handoverOverride'),false);
  assert.equal(api.editableHandoverText(d),'Georgia wrote, “Example text”\n\nWhat I achieved without any support:\nShowered');
});

test('the written feeling label is removed even in a saved email using a single line break',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.notes.wellbeing='Typed answer.\nAnother paragraph.';
  d.handoverOverride='Automatic wording.\nHow I feel\nTyped answer.\nAnother paragraph.\nUnrelated next sentence.';
  d.handoverFeelingVersion=1;
  api.editor(d);
  assert.equal(d.handoverOverride,'Automatic wording.\nGeorgia wrote, “Typed answer.\nAnother paragraph.”\nUnrelated next sentence.');
});

test('only red selections for the four requested factors are underlined in the personal email box',()=>{
  const {api,rows}=fixture(),d=api.blankDay(date);
  d.ratings={regulation:'Harder',sleep:'Poor',fatigue:'More',pain:'More',sensory:'More',communication:'Harder'};
  d.extraDay={mood:{angle:180,radius:50,darkness:20}};
  const expected=['Emotional regulation: Harder','Sleep: Poor','Fatigue','Pain'];
  const box=api.editableHandoverText(d);
  for(const value of expected)assert.ok(box.includes(value));
  assert.doesNotMatch(box,/Sensory sensitivity:|Communication:/);
  const record=api.dailyRecord(api.dayForHandoverSave(d));
  assert.equal(summary(record,date).join('\n\n'),box);
  rows.push(record);
  const mail=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  const red=[...mail.matchAll(/<span class="mail-red-rating">([^<]+)<\/span>/g)].map(x=>x[1]);
  assert.deepEqual(red,expected);
  d.ratings={regulation:'A bit harder',sleep:'Restless',fatigue:'A bit more',pain:'A bit more'};
  assert.doesNotMatch(api.editableHandoverText(d),/Emotional regulation:|Sleep:|^Fatigue$|^Pain$/m);
  assert.doesNotMatch(api.preview({date,recipient:'Example',lines:['<script>','Pain: usual','This mentions Pain: More.']}),/mail-red-rating|<script>/);
});

test('opening a previously typed handover adds the selected red flags without removing custom words',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.ratings={sleep:'Poor',pain:'More',regulation:'A bit harder'};
  d.handoverOverride='Previously typed words.';
  api.editor(d);
  assert.equal(d.handoverOverride,'Previously typed words.\n\nSleep: Poor\nPain');
  api.editor(d);
  assert.equal(d.handoverOverride,'Previously typed words.\n\nSleep: Poor\nPain');
});

test('specific task text uses no generated quotation marks and older drafts retain all other wording',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.choices.priorities=['Getting out'];
  d.approach='Ask if I feel up to it and set a timer.';
  d.ratings.regulation='Usual';
  d.notes.priorities='Sheet change';
  d.notes.wellbeing='My written answer';
  d.handoverTextFields=['notes.priorities','notes.wellbeing'];
  const expected='They also listed getting out as something they’ve been putting off and suggested asking if they feel up to it and setting a timer. They also specified Sheet change as another thing to do.';
  const generated=api.editableHandoverText(d);
  assert.ok(generated.includes(expected));
  assert.ok(generated.includes('Georgia wrote, “My written answer”'));
  const legacy=generated.replace('specified Sheet change','specified “Sheet change”');
  d.handoverOverride=legacy;
  api.editor(d);
  assert.equal(d.handoverOverride,generated);
  assert.equal(summary(api.dailyRecord(api.dayForHandoverSave(d)),date).join('\n\n'),generated);
  api.recordHandoverInput(d,'notes.priorities','Sheet change','Laundry');
  d.notes.priorities='Laundry';
  assert.match(d.handoverOverride,/specified Laundry as another thing to do\./);
  assert.doesNotMatch(d.handoverOverride,/Sheet change|“Laundry”/);
});

test('one More about the day control contains both the day panel and worker notes',()=>{
  const {api,rows}=fixture([{worker:'Sample',date,comment:'Worker message'}],
    [{worker:'Sample',date,row:12,worthNoting:'Worker observation',text:'Unshared formal note'}]);
  const d=api.blankDay(date);
  d.supportHours=6;
  d.choices.activities=['Showered'];
  d.notes.wellbeing='Written day note';
  d.handoverOverride='Personal email text';
  rows.push(api.dailyRecord(d));
  const html=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  const tags=html.match(/<summary>More about the day<\/summary>/g)||[];
  assert.equal(tags.length,1);
  const details=html.split('<summary>More about the day</summary>')[1].split('</details>')[0];
  assert.match(details,/Day notes[\s\S]*Written day note/);
  assert.match(details,/What support enabled[\s\S]*Showered/);
  assert.match(details,/Worker notes[\s\S]*Worker message[\s\S]*Worker observation/);
  assert.doesNotMatch(details,/Unshared formal note|View shift note|View notes/);
});

test('the shared note preview shows last night sleep but leaves worries and reasons private',()=>{
  const {api,rows}=fixture(),d=api.blankDay(date);
  d.ratings.sleep='Restless';
  d.extraDay={risks:['Pain getting worse'],worryReasons:['Fatigue or poor sleep','Too many demands','Other unknown choice'],notes:{risks:'Written reason',medication:'Private answer'}};
  let panel=panelSummary(api.dailyRecord(d),date);
  assert.deepEqual(panel.rows.filter(x=>/Worry/.test(x.label)),[{label:'Worry reasons',value:'Fatigue or poor sleep, Too many demands'}]);
  assert.doesNotMatch(JSON.stringify(panel),/Written reason|Private answer|Other unknown choice/);
  d.handoverTextFields=['extraDay.notes.risks'];
  const record=api.dailyRecord(api.dayForHandoverSave(d));
  panel=panelSummary(record,date);
  assert.deepEqual(panel.rows.slice(1,4),[{label:'Risks',value:'Pain getting worse'},{label:'Worry reasons',value:'Fatigue or poor sleep, Too many demands'},{label:'Worry details',value:'Written reason'}]);
  assert.deepEqual(JSON.parse(JSON.stringify(api.panel(d))),panel);
  rows.push(record);
  const html=api.messageMarkup(12).split('<summary>More about the day</summary>')[1].split('</details>')[0];
  assert.match(html,/Last night(?:'|&#39;)s sleep[\s\S]*Restless/);
  assert.doesNotMatch(html,/Worries|Pain getting worse|Reasons|Fatigue or poor sleep|Too many demands|Written reason/);
  assert.doesNotMatch(summary(record,date).join('\n\n'),/Worries|Reasons|Written reason/);
  assert.doesNotMatch(html,/Private answer|Other unknown choice/);
});

test('the red fatigue and pain labels have no More suffix, including older edited drafts',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.ratings={fatigue:'More',pain:'More'};
  d.handoverOverride='My own words mentioning Pain: More.\n\nFatigue: More\nPain: More';
  d.handoverRedRatingVersion=1;
  api.editor(d);
  assert.equal(d.handoverOverride,'My own words mentioning Pain: More.\n\nFatigue\nPain');
  const record=api.dailyRecord(api.dayForHandoverSave(d));
  assert.equal(summary(record,date).join('\n\n'),d.handoverOverride);
  assert.deepEqual({...api.asDaily(record).ratings},{fatigue:'More',pain:'More'});
  const html=api.preview({date,recipient:'Example',lines:['Fatigue: More\nPain: More','A note with Pain: More inside.']});
  assert.match(html,/<span class="mail-red-rating">Fatigue<\/span>\n<span class="mail-red-rating">Pain<\/span>/);
  assert.match(html,/A note with Pain: More inside\./);
});

test('the personal email panel is compact while the worker text keeps its readable font',()=>{
  assert.match(source,/\.handover-mail\{[^}]*font:400 16px\/1\.55/);
  assert.match(source,/\.handover-mail \.mail-panel\{[^}]*max-width:315px[^}]*border:1px solid #d5d9dc;background:#f0f5f8;padding:12px 14px[^}]*font-size:14px;line-height:1\.5/);
  assert.match(source,/grid-template-columns:minmax\(0,68fr\) minmax\(0,32fr\)/);
  assert.match(source,/\.mail-panel-title\{font-weight:700;margin-bottom:12px/);
  assert.match(source,/\.mail-swatch\{[^}]*flex-direction:column;gap:8px;align-items:flex-start/);
  assert.match(source,/\.mail-swatch span\{[^}]*width:40px;height:40px/);
  assert.match(source,/\.mail-red-rating\{[^}]*border-bottom:2px solid #a83a33/);
});


test('email cards expose direct edit, late, resend and calendar buttons for the correct dates',()=>{
  const {api,rows}=fixture();
  const yesterday=api.blankDay('2026-12-08');
  yesterday.handoverOverride='Saved wording for yesterday';
  const old=api.blankDay('2026-12-04');
  old.handoverOverride='Earlier wording';
  rows.push(api.dailyRecord(yesterday),api.dailyRecord(old));
  const html=api.messageMarkup(12);
  const [next,last,sunday,history]=['Next handover email','Last handover','Upcoming Sunday email','Handover history'].map((title,i,all)=>html.slice(html.indexOf('<h2>'+title+'</h2>'),i<all.length-1?html.indexOf('<h2>'+all[i+1]+'</h2>'):undefined));
  assert.match(next,/data-edit-email="2026-12-09"[^>]*>Edit<\/button>/);
  assert.doesNotMatch(next,/data-email-send=/);
  assert.match(last,/data-email-send="resend" data-email-date="2026-12-08">Resend \(updated\)<\/button>/);
  assert.match(last,/data-email-send="late" data-email-date="2026-12-08">Send late<\/button>/);
  assert.match(last,/data-edit-email="2026-12-08"[^>]*>Edit<\/button>/);
  assert.match(sunday,/data-add-email-event="2026-12-14">Add event<\/button>/);
  assert.match(history,/data-edit-email="2026-12-04"[^>]*>Edit<\/button>/);
  assert.doesNotMatch(history,/data-email-send=/);
  assert.equal(api.canSendHandoverDate('2026-12-09',date,20),false);
  assert.equal(api.canSendHandoverDate('2026-12-09',date,21),true);
  assert.equal(api.canSendHandoverDate('2026-12-08',date,0),true);
  assert.equal(api.canSendHandoverDate('2026-12-07',date,23),false);
});

test('resending opens the existing confirmation preview and preserves delivery protections',()=>{
  const {api}=fixture();
  const p={date,recipient:'Reader',lines:['Updated saved note'],scheduled:'sent'};
  assert.match(api.preview(p,false,'resend'),/Updated email preview/);
  assert.match(api.preview(p,false,'resend'),/does not replay worker notes/);
  assert.match(api.preview(p,false,'resend'),/data-late-confirm >Resend updated My day email<\/button>/);
  assert.match(api.preview({...p,alreadySent:true},false,'resend'),/data-late-confirm disabled/);
  assert.match(api.preview({...p,deliveryUncertain:true},false,'resend'),/data-late-confirm disabled/);
  assert.match(api.preview({...p,scheduled:'check_delivery'},false,'resend'),/data-late-confirm disabled/);
  assert.match(api.preview(p,true,'resend'),/data-late-confirm disabled/);
  assert.match(source,/lateHandoverMode=d.emailSend;lateHandoverDate=selected;lateHandoverPreview=null;lateHandoverMessage='';\s*lateHandoverAction\(false\)/);
  assert.match(source,/if\(d.lateConfirm!==undefined\)\{lateHandoverAction\(true\)/);
  assert.match(source,/window\.openGoogleCalendarInput\(d\.addEmailEvent,'',\{emailPrelude:/);
});

test('Sunday preview uses the actual recipient-specific email HTML and never fabricates the schedule',()=>{
 const {api}=fixture();
 const sunday='2026-12-13';
 const result={date:sunday,messages:[{recipient:'Reader one',subject:'Actual subject',htmlBody:'<div style="background:#EEF6F8"><a href="https://calendar.google.com/calendar/event?eid=example">Appointment: Example</a><div>2:30pm to 3pm</div></div>'},{recipient:'Reader two',subject:'Reminder subject',htmlBody:'<p>Actual reminder</p>'}]};
 const first=api.weekly(result);
 assert.match(first,/data-weekly-recipient/);
 assert.match(first,/Actual subject/);
 assert.match(first,/sandbox="allow-same-origin"/);
 assert.match(first,/Appointment: Example/);
 assert.match(first,/2:30pm to 3pm/);
 assert.doesNotMatch(first,/Actual reminder|data-sunday-agenda/);
 const second=api.weekly(result,1);
 assert.match(second,/Reminder subject/);
 assert.match(second,/Actual reminder/);
 assert.doesNotMatch(second,/Appointment: Example/);
 const blocked=api.weekly({date:sunday,error:'Preview unavailable'});
 assert.match(blocked,/Preview unavailable/);
 assert.doesNotMatch(blocked,/iframe|data-sunday-agenda|Upcoming Week/);
});


test('the greeting spans the email while the personal box lines up with the first worker introduction',()=>{
  const {api,rows}=fixture([{worker:'Sample',date,comment:'Worker comment'}],[]);
  api.recipient('Reader');
  const d=api.blankDay(date);
  d.extraDay={mood:{angle:180,radius:50,darkness:20}};
  d.notes.wellbeing='My original words.';
  d.handoverTextFields=['notes.wellbeing'];
  d.ratings={fatigue:'More',pain:'More'};
  rows.push(api.dailyRecord(api.dayForHandoverSave(d)));
  const html=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  assert.match(html,/<div class="mail-intro"><p[^>]*>Hi Reader,[^<]*<\/p><\/div><div class="mail-notes"><p>After seeing Georgia/);
  assert.match(html,/<div class="mail-panel"><div class="mail-panel-title">Georgia recorded<\/div><div class="mail-swatch"><div class="mail-subheading">This day&#39;s shade of blue<\/div><span[^>]*style="--mail-shade:#[0-9a-f]{6}"/i);
  assert.match(html,/<p class="mail-personal-quote">“My original words\.”/);
  assert.ok(html.indexOf('mail-personal-quote')<html.indexOf('<span class="mail-red-rating">Fatigue'));
  assert.match(source,/\.mail-intro\{grid-column:1\/-1;min-width:0;max-width:none/);
  assert.match(source,/\.with-panel \.mail-panel\{grid-column:2;max-width:none;font-size:14px/);
  assert.doesNotMatch(source,/\.with-panel \.mail-panel\{[^}]*grid-row:2/);
});

test('new automatic wording ends with selected red ratings while older manual wording remains intact',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.notes.wellbeing='I typed this.';
  d.handoverTextFields=['notes.wellbeing'];
  d.ratings={fatigue:'More',pain:'More'};
  assert.match(api.editableHandoverText(d),/Georgia wrote, “I typed this\.”[\s\S]*\n\nFatigue\nPain$/);
  d.handoverOverride='My own custom order.\n\nPain\n\nMy exact last words.';
  assert.equal(api.editableHandoverText(d),'My own custom order.\n\nPain\n\nMy exact last words.');
});


test('multiline tasks stay on their own lines, typed medication notes become quotes and worries stay private',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.choices.priorities=['Emails, replies and messages'];
  d.notes.priorities='Sweep floor.\nFollow up\nShop for groceries\nContact family';
  d.extraDay={notes:{medication:'My own written observation.',risks:'A private reason.'},risks:['Pain getting worse'],worryReasons:['Sensory overload']};
  d.handoverTextFields=['notes.priorities','extraDay.notes.medication','extraDay.notes.risks'];
  d.ratings.pain='More';
  const draft=api.editableHandoverText(d);
  assert.match(draft,/putting off[\s\S]*\n\nOther things to do:\n• Sweep floor\.\n• Follow up\n• Shop for groceries\n• Contact family/);
  assert.match(draft,/Georgia wrote, “My own written observation\.”/);
  assert.match(draft,/\n\nPain$/);
  assert.doesNotMatch(draft,/Medication details|as another thing to do|My worries|Reasons for my worries|A private reason/);
  const record=api.dailyRecord(api.dayForHandoverSave(d));
  assert.equal(summary(record,date).join('\n\n'),draft);
  const stored=api.asDaily(record);
  assert.equal(stored.extraDay.notes.medication,'My own written observation.');
  assert.equal(stored.extraDay.notes.risks,'A private reason.');
  assert.deepEqual([...stored.extraDay.worryReasons],['Sensory overload']);
  assert.equal(stored.notes.priorities,d.notes.priorities);
});

test('opening a legacy edited draft repairs exact generated blocks without touching original note fields or custom text',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.notes.priorities='Sweep floor.\nFollow up';
  d.extraDay={notes:{medication:'A written note',risks:'A private reason'},risks:['Pain getting worse'],worryReasons:['Sensory overload']};
  d.handoverTextFields=['notes.priorities','extraDay.notes.medication','extraDay.notes.risks'];
  d.handoverSpecificTaskVersion=1;
  d.handoverOverride='They also listed getting out as something they’ve been putting off. They also specified Sweep floor. Follow up as another thing to do.\n\nMedication details\nA written note\n\nMy worries: Pain getting worse\nReasons for my worries: Sensory overload\n\nWorries, what happened and what helped\nA private reason\n\nKeep this wording.';
  api.editor(d);
  assert.match(d.handoverOverride,/putting off\.\n\nOther things to do:\n• Sweep floor\.\n• Follow up/);
  assert.match(d.handoverOverride,/Georgia wrote, “A written note”/);
  assert.doesNotMatch(d.handoverOverride,/Medication details|My worries|Reasons for my worries|A private reason|as another thing to do/);
  assert.match(d.handoverOverride,/Keep this wording\.$/);
  assert.equal(d.extraDay.notes.medication,'A written note');
  assert.deepEqual([...d.extraDay.risks],['Pain getting worse']);
  api.recordHandoverInput(d,'notes.priorities',d.notes.priorities,'Another task\nAnd another');
  d.notes.priorities='Another task\nAnd another';
  assert.match(d.handoverOverride,/Other things to do:\n• Another task\n• And another/);
  assert.doesNotMatch(d.handoverOverride,/Sweep floor|Follow up/);
  api.recordHandoverInput(d,'extraDay.notes.medication','A written note','Updated words');
  d.extraDay.notes.medication='Updated words';
  assert.match(d.handoverOverride,/Georgia wrote, “Updated words”/);
  assert.doesNotMatch(d.handoverOverride,/A written note/);
  api.recordHandoverInput(d,'extraDay.notes.risks','A private reason','Private updated reason');
  assert.doesNotMatch(d.handoverOverride,/Private updated reason/);
});


test('stale generated worries are removed without deleting custom sentences',()=>{
  const {api}=fixture(),d=api.blankDay(date);
  d.extraDay={risks:['Pain getting worse'],worryReasons:['Sensory overload']};
  d.handoverOverride='Keep my own note.\n\nMy worries: Physical injury\nReasons for my worries: Not sure\n\nMy personal sentence about worries.';
  const stored=api.asDaily(api.dailyRecord(api.dayForHandoverSave(d)));
  assert.equal(stored.handoverOverride,'Keep my own note.\n\nMy personal sentence about worries.');
  assert.deepEqual([...stored.extraDay.worryReasons],['Sensory overload']);
});


test('matching noteworthy text from the calendar shift-note source appears in the actual handover mockup',()=>{
  const h={worker:'Sample',date,comment:'Practical message',submissionId:'verified-shift'};
  const shallow={worker:'Sample',date,row:12,submissionId:'verified-shift',worthNoting:'',text:'Unshared full shift note'};
  const complete={...shallow,worthNoting:'Original <worker> observation.',shareHandover:true};
  const {api}=fixture([h],[shallow],[complete]);
  const html=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  assert.match(html,/They also wrote in their notes:<\/p><div class="mail-quote">Original &lt;worker&gt; observation\.<\/div>/);
  assert.doesNotMatch(html,/Unshared full shift note|handover-note-reference/);
  const editor=api.editor(api.blankDay(date)).split('data-day-mail')[1].split('data-private-day-text')[0];
  assert.match(editor,/They also wrote in their notes:[\s\S]*Original &lt;worker&gt; observation/);
  assert.doesNotMatch(editor,/Unshared full shift note/);
});

test('a written-only shift note is readable separately without claiming it will be emailed',()=>{
  const {api,rows}=fixture([],[],[
    {worker:'Sample',serviceDate:date,row:5,shareHandover:true,worthNoting:'Things worth noting text',text:'Full formal note not requested'},
    {worker:'Other',date:'2026-12-08',row:6,worthNoting:'Other date text'}
  ]);
  const d=api.blankDay(date);d.handoverOverride='My handover message.';rows.push(api.dailyRecord(d));
  const html=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  const reference=html.split('<section class="handover-note-reference">')[1].split('</section>')[0];
  assert.match(html,/class="mail-layout with-panel"/);
  assert.match(html,/<div class="mail-notes"><section class="handover-note-reference">[\s\S]*<\/section><\/div><div class="mail-panel"><div class="mail-panel-title">Georgia recorded<\/div><p>My handover message/);
  assert.match(reference,/not included in the email preview/);
  assert.match(reference,/Sample wrote in their notes:[\s\S]*Things worth noting text/);
  assert.doesNotMatch(html,/Other date text|Full formal note not requested/);
});

test('duplicate shift representations cannot override a refusal to share or introduce conflicting text',()=>{
  const h={worker:'Sample',date,comment:'Practical message',submissionId:'same'};
  const note={worker:'Sample',date,row:8,submissionId:'same',worthNoting:'Private observation',shareHandover:true};
  const denied=fixture([h],[note],[{...note,shareHandover:false}]).api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  assert.doesNotMatch(denied,/Private observation|Practical message/);
  const conflict=fixture([h],[note],[{...note,worthNoting:'Different observation'}]).api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  assert.match(conflict,/Practical message/);
  assert.doesNotMatch(conflict,/Private observation|Different observation|They also wrote in their notes/);
});


test('the handover preview matches the actual sender width, column proportions, quote spacing and compact panel',()=>{
  assert.match(source,/\.handover-mail\{[^}]*max-width:780px[^}]*font:400 16px\/1\.55 Arial/);
  assert.match(source,/\.mail-layout\.with-panel\{grid-template-columns:minmax\(0,68fr\) minmax\(0,32fr\);column-gap:0/);
  assert.match(source,/\.mail-quote\{[^}]*padding:8px 12px[^}]*margin:6px 0 10px/);
  assert.match(source,/\.with-panel \.mail-notes\{grid-column:1;padding:0 12px 8px 0/);
  assert.match(source,/\.mail-panel p\+p\{margin-top:10px/);
  assert.match(source,/@container mail \(max-width:565px\)/);
  assert.match(source,/\.handover-note-reference blockquote\{[^}]*margin:6px 0 10px;padding:8px 12px;border-left:4px solid #146082;background:#f7fafa/);
});


test('Georgia’s own complete written note is prominent ahead of generated details without changing the saved text',()=>{
  const {api,rows}=fixture([{worker:'Sample',date,comment:'Worker message'}],[]);
  const d=api.blankDay(date);
  const wording='Generated summary.\n\nGeorgia wrote, “My original <note>.\n\nAnother paragraph.\nFatigue: More”\n\nPain';
  d.handoverOverride=wording;
  rows.push(api.dailyRecord(d));
  const draft=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  assert.match(draft,/<p class="mail-personal-quote">“My original &lt;note&gt;\.\n\nAnother paragraph\.\nFatigue: More”<\/p>/);
  assert.doesNotMatch(draft,/Georgia wrote, “My original/);
  assert.ok(draft.indexOf('mail-personal-quote')<draft.indexOf('Generated summary.'));
  assert.ok(draft.indexOf('Generated summary.')<draft.indexOf('<span class="mail-red-rating">Pain</span>'));
  assert.equal(api.editableHandoverText(d),wording);
  assert.match(source,/\.mail-panel p\.mail-personal-quote\{[^}]*background:#fff;border-left:4px solid #aeb6bc;font-size:15px/);
});


test('the recorded mood sentence precedes the shade and personal quote while the pace and other details follow',()=>{
  const {api,rows}=fixture([{worker:'Sample',date,comment:'Worker message'}],[]);
  const d=api.blankDay(date);
  d.extraDay={mood:{angle:180,radius:50,darkness:20}};
  const wording='Georgia recorded that their mood was a bit harder to manage than usual and flagged a slower pace as potentially needed.\n\nGeorgia wrote, “My original words.”\n\nPain';
  d.handoverOverride=wording;
  rows.push(api.dailyRecord(d));
  const html=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  assert.match(html,/<p class="mail-mood"><strong>Georgia recorded that their mood was a bit harder to manage than usual\.<\/strong><\/p><div class="mail-swatch">/);
  assert.ok(html.indexOf('mail-swatch')<html.indexOf('mail-personal-quote'));
  assert.ok(html.indexOf('mail-personal-quote')<html.indexOf('<span class="mail-subheading">Pace:</span> A slower pace'));
  assert.match(html,/<div class="mail-tomorrow-title">Tomorrow<\/div><p><span class="mail-subheading">Pace:<\/span> A slower pace<\/p>/);
  assert.match(html,/<span class="mail-red-rating">Pain<\/span>/);
  assert.equal(api.editableHandoverText(d),wording);
});


test('Tomorrow heads upcoming tasks, preserving their wording and leaving current red ratings above the heading',()=>{
  const {api,rows}=fixture([{worker:'Sample',date,comment:'Worker message'}],[]);
  const d=api.blankDay(date);
  d.extraDay={mood:{angle:180,radius:50,darkness:20}};
  const task='They also reluctantly listed replying to messages as something they’ve been putting off.';
  const list='Other things to do:\n• Example task\n• Example second task';
  const wording=['Georgia recorded that their mood was about the same as usual.',task,list,'Georgia wrote, “My original words.”','Pain'].join('\n\n');
  d.handoverOverride=wording;
  rows.push(api.dailyRecord(d));
  const html=api.messageMarkup(12).split('<h2>Last handover</h2>')[0];
  assert.match(html,/<div class="mail-tomorrow-title">Tomorrow<\/div><p>Georgia also reluctantly listed/);
  assert.ok(html.indexOf('mail-personal-quote')<html.indexOf('mail-tomorrow-title'));
  assert.ok(html.indexOf('<span class="mail-red-rating">Pain</span>')<html.indexOf('mail-tomorrow-title'));
  assert.ok(html.includes(list.replace("Other things to do:",'<span class="mail-subheading">Other things to do:</span>')));
  assert.match(html,/<div class="mail-subheading">This day&#39;s shade of blue<\/div>/);
  assert.match(source,/\.mail-subheading\{font-weight:600;font-size:12px/);
  assert.equal(api.editableHandoverText(d),wording);
});
