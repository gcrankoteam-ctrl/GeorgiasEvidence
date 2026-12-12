import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('  const recordTabs='),source.indexOf('  function main(){'));
const date='2026-12-09';
const safe=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function fixture(handovers=[]){
  const rows=[];
  const api=runInNewContext(helpers+`;({
    messageMarkup,lateHandoverMarkup,blankDay,dailyRecord,handoverDates,
    preview(p,busy=false){lateHandoverPreview=p;lateHandoverBusy=busy;return lateHandoverMarkup();}
  })`,{rows,crypto,safe,today:()=>date,formatDate:String,data:null,monthSourceData:{handovers}});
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
