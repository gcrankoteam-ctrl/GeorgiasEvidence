import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
const app=read('app.html'),patch=read('ui-invoice-patch.js');
function fixture(results){
  const requests=[], field={value:'pasted',isConnected:true}, button={}, receipt={};
  const nodes={'raw-claims-paste':field,'raw-claims-save':button,'raw-claim-result':receipt};
  const ctx={AbortController,setTimeout,clearTimeout,location:{hash:'#finances'},financeToken:'session',
    document:{addEventListener(){},getElementById:id=>nodes[id]},view:'finances',exampleMode:false,
    FormData:class extends Map{constructor(){super();}},rawClaimsBatch:[],rawClaimsPreviewEditing:false,
    renderRawClaimsPreview(){},showRawClaimsSave(){},setRawClaimsPreviewVisible(){},
    invalidateRawClaimsPreview(){ctx.rawClaimsBatch=[];},
    fetch:async(_,options)=>{
      const body=JSON.parse(options.body);
      requests.push(body);
      const result=body.action==='SUPPORT_APP_saveRawClaim'?results.shift():{};
      if(result instanceof Error)throw result;
      return {ok:true,json:async()=>({result})};
    }};
  ctx.window=ctx;
  ctx.refresh=(force,strict)=>{
    assert.ok(force&&strict);
    ctx.google.script.run.SUPPORT_APP_data(ctx.financeToken,'2026-12');
  };
  runInNewContext(read('bridge.js').replace("import('/auth.js')","Promise.resolve({session:()=>true,accessToken:()=>1})"),ctx);
  runInNewContext(app.slice(app.indexOf('async function saveRawClaims()'),app.indexOf('\n',app.indexOf('function saveRawClaim(e)'))),ctx);
  runInNewContext(patch.slice(patch.indexOf('function rawClaimsSourceText('),patch.indexOf('\n}',patch.indexOf('function rawClaimsSourceText('))+2)+
    '\n'+patch.slice(patch.indexOf("if (typeof window.saveRawClaims ==="),patch.indexOf('// Every unpaid invoice')),ctx);
  const submit=()=>{
    const form={reportValidity:()=>true,querySelector:()=>button,reset(){form.cleared=true;}};
    ctx.saveRawClaim({target:form,preventDefault(){}});
    return form;
  };
  return {ctx,requests,field,submit};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const row=id=>({valid:true,source:[id],input:{claimId:id}});
test('manual claim refreshes from Sheets once, only after a confirmed save',async()=>{
  const {ctx,requests,submit}=fixture([{saved:false},{saved:true}]);
  assert.equal(submit().cleared,undefined);
  await flush();
  assert.equal(requests.length,1);
  const form=submit();
  await flush();
  assert.ok(form.cleared);
  assert.deepEqual(requests.map(r=>r.action),['SUPPORT_APP_saveRawClaim','SUPPORT_APP_saveRawClaim','SUPPORT_APP_data']);
  assert.equal(requests[2].fresh,true);
  ctx.google.script.run.SUPPORT_APP_data('session','');
  await flush();
  assert.equal(requests[3].fresh,undefined);
});
test('one fresh read after multiple confirmed rows, with no repeated saves',async()=>{
  const {ctx,requests,field}=fixture([{saved:true},{saved:true}]);
  ctx.rawClaimsBatch=[row('1'),row('2')];
  await ctx.saveRawClaims();await flush();
  assert.equal(field.value,'');
  assert.equal(requests.length,3);
  assert.equal(requests.at(-1).fresh,true);
});
test('mixed batch retains rejected and unconfirmed rows and never retries a write',async()=>{
  const {ctx,requests,field}=fixture([{saved:true},{saved:false},Error('offline')]);
  ctx.rawClaimsBatch=[row('1'),row('2'),{...row('3'),valid:false},row('4'),row('5')];
  await ctx.saveRawClaims();await flush();
  assert.equal(field.value,'2\n3\n4\n5');
  assert.equal(requests.length,4);
  assert.equal(requests.at(-1).fresh,true);
  assert.equal(field.disabled,false);
});
test('no refresh for a failed batch or after leaving the finance session',async()=>{
  const {ctx,requests,submit,field}=fixture([Error('offline'),{saved:true}]);
  ctx.rawClaimsBatch=[row('1')];
  await ctx.saveRawClaims();await flush();
  assert.equal(field.value,'pasted');
  submit();ctx.financeToken='';
  await flush();
  assert.equal(requests.length,2);
});
