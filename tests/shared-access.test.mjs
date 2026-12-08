import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../public/app.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function financeLockView(){'),html.indexOf('const FINANCE_IDLE_TIMEOUT_MS'));
function session(view,dashboard){
  const nodes={},button={};
  const run={
    withSuccessHandler(fn){this.done=fn;return this;},
    withFailureHandler(fn){this.fail=fn;return this;},
    SUPPORT_APP_financeUnlock(proof,setup,month){
      assert.ok(proof);
      assert.equal(setup,false);
      assert.equal(month,'2026-12');
      ctx.checks++;
      this.done({token:'session',dashboard});
    }
  };
  const ctx={view,crypto,btoa,performance,TextEncoder,exampleMode:false,financeTimedOut:false,
    financeToken:'',financeBusy:false,financeChallenge:{salt:'test',iterations:1,configured:true},
    journalMonthKey:'2026-12',fullDataLoading:false,dashboardRequestSerial:0,checks:0,loads:0,
    google:{script:{run}},document:{getElementById:id=>nodes[id]},
    content:{set innerHTML(value){
      ctx.markup=value;
      for(const id of Object.keys(nodes))delete nodes[id];
      if(value.includes('id="finance-unlock-form"')){
        nodes['finance-unlock-form']={querySelector:()=>button};
        nodes['finance-password']={value:''};
        nodes['finance-error']={};
      }
    }},
    resetFinanceTimeout(){ctx.timer=true;},
    renderPersonal(){ctx.records=true;},
    applyDashboardResult(d){ctx.data=d;ctx.opened=ctx.view;},
    refresh(){ctx.loads++;ctx.fullDataLoading=true;},
  };
  ctx.window=ctx;
  runInNewContext(source,ctx);
  ctx.financeLockView();
  assert.match(ctx.markup,/My records and finances/);
  nodes['finance-password'].value='test value';
  return {ctx,nodes};
}
test('the same password form survives changing destination in either direction',async()=>{
  for(const view of ['personal','finances']){
    const {ctx,nodes}=session(view,{financeUnlocked:true});
    ctx.view=view==='personal'?'finances':'personal';
    ctx.financeLockView();
    assert.equal(nodes['finance-password'].value,'test value');
    await ctx.unlockFinances();
    assert.equal(ctx.checks,1);
    assert.equal(ctx.opened,ctx.view);
    assert.equal(ctx.data.financeUnlocked,true);
    assert.equal(ctx.financeToken,'session');
  }
});
test('switching before the dashboard arrives loads it once using the accepted session',async()=>{
  const {ctx}=session('personal');
  await ctx.unlockFinances();
  assert.ok(ctx.records&&ctx.timer);
  ctx.view='finances';
  ctx.financeLockView();
  ctx.view='invoicehistory';
  ctx.financeLockView();
  assert.equal(ctx.loads,1);
  assert.equal(ctx.checks,1);
  assert.doesNotMatch(ctx.markup,/finance-unlock-form/);
  ctx.financeToken='';
  ctx.financeTimedOut=true;
  ctx.financeLockView();
  assert.match(ctx.markup,/session timed out/);
  assert.match(ctx.markup,/finance-unlock-form/);
});
