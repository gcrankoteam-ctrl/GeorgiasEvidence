const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

test('Ordinary day defaults to no recorded deviation, without editing responses',()=>{
  const note=(row,day,wellbeing,dayLabels=[],text='Recorded shift')=>({
    row,worker:'Worker A',dateKey:'2026-11-'+day,wellbeing,dayLabels,text
  });
  const usual={mood:'Usual',swallowing:'Usual',anxiety:'Usual',energy:'Usual',cognition:'Usual',pain:''};
  const notes=[
    note(10,25,usual),
    note(11,26,{...usual,pain:'Worse than usual'},[{text:'Pain'}]),
    note(12,27,{}),
    note(13,28,{},[{text:'Good day'}]),
    note(14,29,{},[],'I noticed higher anxiety than usual.')
  ];
  const journal={monthKey:'2026-11',days:[25,26,27,28,29,30].map(number=>({number,future:number===30})),rows:[{label:'Ordinary day',marks:[false,true,false,true,true,true]}]};
  const ctx={data:{notes,calendar:{supportNotes:[]},journal},calendarDateKey:n=>'2026-11-'+n};
  ctx.window=ctx;ctx.noteRecords=()=>notes;ctx.calendarOrdinaryDay=()=>false;ctx.journalView=()=>ctx.data.journal;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(__dirname,'../public/wellbeing-report.js'),'utf8'),ctx);
  const result=ctx.noteRecords();
  assert.equal(result[0].dayLabels[0].text,'Ordinary day');
  assert.equal(result[1].dayLabels[0].text,'Pain');
  assert.equal(result[2].dayLabels[0].text,'Ordinary day');
  assert.equal(result[3].dayLabels[0].text,'Good day');
  assert.equal(result[4].dayLabels.length,0);
  assert.equal(ctx.calendarOrdinaryDay({number:25},'Worker A'),true);
  assert.equal(ctx.calendarOrdinaryDay({number:26},'Worker A'),false);
  assert.equal(ctx.calendarOrdinaryDay({number:30},'Worker A'),false);
  assert.equal(ctx.calendarOrdinaryDay({number:25},'Worker B'),false);
  assert.equal(ctx.calendarOrdinaryDay({number:25,supportLabelSources:{'Worse mood':[{row:10}]}},'Worker A'),false);
  assert.deepEqual(Array.from(ctx.journalView().rows[0].marks),[true,false,true,false,false,false]);
  assert.equal(ctx.data.journal,journal);
  assert.equal(usual.pain,'');
  assert.equal(notes[0].dayLabels.length,0);
});
