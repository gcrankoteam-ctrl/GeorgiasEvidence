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
    messageMarkup,lateHandoverMarkup,blankDay,dailyRecord,
    preview(p,busy=false){lateHandoverPreview=p;lateHandoverBusy=busy;return lateHandoverMarkup();}
  })`,{rows,crypto,safe,today:()=>date,formatDate:String,monthSourceData:{handovers}});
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

test('drafts and recorded handovers do not imply delivery or expose private text',()=>{
  const {api,rows}=fixture([{date:'9 Dec 2026',worker:'<worker>',comment:'First\n<second>'}]);
  const day=api.blankDay(date);
  day.notes={handover:'<draft>',observation:'Private answer'};
  day.handoverOverride='Separate email wording';
  rows.push(api.dailyRecord(day));
  const html=api.messageMarkup();
  assert.match(html,/&lt;draft&gt;[\s\S]*data-edit-draft/);
  assert.match(html,/<summary>.*9 Dec 2026.*&lt;worker&gt;.*<\/summary>.*First\n&lt;second&gt;/);
  assert.doesNotMatch(html,/Private answer|Separate email wording|data-late-confirm|class="handover-status"/);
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
