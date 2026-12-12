import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {panelSummary} from '../lib/handover.mjs';

const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('  const recordTabs='),source.indexOf('  function main(){'));
const date='2026-12-09';
const safe=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function fixture(handovers=[],notes=[]){
  const rows=[];
  const api=runInNewContext(helpers+`;({
    messageMarkup,lateHandoverMarkup,blankDay,dailyRecord,handoverDates,
    panel:d=>previewDayPanel(d),
    recipient:name=>dayHandoverRecipients.set(today(),{name}),
    editor:d=>{dailyDraft=d;return dayMarkup();},
    preview(p,busy=false){lateHandoverPreview=p;lateHandoverBusy=busy;return lateHandoverMarkup();}
  })`,{rows,crypto,safe,today:()=>date,formatDate:String,data:null,monthSourceData:{handovers,notes},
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
    assert.match(next,/Example message/);
    assert.doesNotMatch(next,/Excluded|N\/A|They also wrote in their notes/);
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
  assert.match(html,/<p>First<\/p><p>Second<\/p>/);
  assert.doesNotMatch(html,/New visitor|data-handover-recipient/);
  assert.doesNotMatch(api.preview({...item,panel:{shade:'red;background:url(test)',rows:[]}}),/mail-swatch|url\(test\)/);
});
