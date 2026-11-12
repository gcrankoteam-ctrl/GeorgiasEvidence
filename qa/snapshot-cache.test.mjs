import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../lib/api-core.mjs';
import {cacheKey} from '../lib/snapshot-cache.mjs';
const env={SUPABASE_URL:'https://database.test',SUPABASE_ANON_KEY:'public',SUPABASE_CACHE_KEY:'server-only',SUPPORT_CACHE_ENABLED:'1',APPS_SCRIPT_URL:'https://script.test',BRIDGE_SECRET:'a'.repeat(40)};
const result=finance=>({selectedMonth:'2026-11',financeUnlocked:finance,journal:{monthKey:'2026-11'},support:{metrics:[]},calendar:{monthKey:'2026-11'},notes:[],invoices:finance?[{amount:5}]:[]});
function request(action,args){return new Request('https://app.test/api/rpc',{method:'POST',headers:{Origin:'https://app.test',Authorization:'Bearer user-token','Content-Type':'application/json'},body:JSON.stringify({action,args})});}
function scenario({email='georgia.cranko@gmail.com',cached=null,bridgeError=false,invalidateError=false,cacheError=false}={}){
 const calls=[];
 const fetcher=async(url,options={})=>{
  calls.push({url,options});
  if(url.endsWith('/auth/v1/user'))return Response.json({email,email_confirmed_at:'2026-01-01'});
  if(url.endsWith('/rpc/support_cache_read'))return cacheError?new Response('',{status:503}):Response.json(cached?[{payload:cached}]:[]);
  if(url.endsWith('/rpc/support_cache_invalidate'))return invalidateError?new Response('',{status:503}):Response.json(7);
  if(url.includes('/support_cache_state?'))return Response.json([{generation:7}]);
  if(url.endsWith('/rpc/support_cache_publish'))return Response.json(true);
  if(url==='https://script.test'){
   const envelope=JSON.parse(options.body),input=JSON.parse(envelope.payload);
   const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.BRIDGE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
   const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(envelope.payload))),b=>b.toString(16).padStart(2,'0')).join('');
   assert.equal(signature,envelope.signature);
   if(bridgeError)return Response.json({ok:false,error:'Finance session expired.'});
   return Response.json({ok:true,result:input.action==='SUPPORT_APP_financeUnlock'?{token:'accepted'}:input.action==='SUPPORT_APP_financeKeepAlive'?{expiresIn:900}:input.action==='SUPPORT_APP_data'?result(Boolean(input.args[0])):{saved:true,row:123}});
  }
  throw Error('Unexpected test URL');
 };
 return {calls,fetcher};
}
test('approved worker reads prepared support records without Apps Script',async()=>{
 const s=scenario({email:'hannahgwarnesmith@gmail.com',cached:result(false)});
 const r=await handle(request('SUPPORT_APP_data',['fake-finance-token','2026-11']),env,s.fetcher);
 assert.equal(r.status,200);assert.equal((await r.json()).result.financeUnlocked,false);
 assert.equal(s.calls.some(c=>c.url==='https://script.test'),false);
 assert.equal(s.calls[1].options.headers.apikey,'server-only');
});
test('unapproved accounts never reach prepared records',async()=>{
 const s=scenario({email:'outsider@example.test',cached:result(false)});
 assert.equal((await handle(request('SUPPORT_APP_data',['','2026-11']),env,s.fetcher)).status,403);
 assert.equal(s.calls.length,1);
});
test('finance cache requires a valid signed finance session check',async()=>{
 const s=scenario({cached:result(true)});
 const r=await handle(request('SUPPORT_APP_data',['finance-token','2026-11']),env,s.fetcher);
 assert.equal(r.status,200);
 const action=JSON.parse(JSON.parse(s.calls.find(c=>c.url==='https://script.test').options.body).payload);
 assert.equal(action.action,'SUPPORT_APP_financeKeepAlive');assert.equal(action.args[0],'finance-token');
});
test('expired finance session cannot reveal cached invoices',async()=>{
 const s=scenario({cached:result(true),bridgeError:true});
 const r=await handle(request('SUPPORT_APP_data',['expired','2026-11']),env,s.fetcher);
 assert.equal(r.status,502);assert.equal((await r.json()).result,undefined);
});
test('wrong month snapshot falls back to Sheets and publishes the requested month',async()=>{
 const bad={...result(false),selectedMonth:'2026-10'},s=scenario({cached:bad});
 const r=await handle(request('SUPPORT_APP_data',['','2026-11']),env,s.fetcher);
 assert.equal(r.status,200);
 const publish=s.calls.find(c=>c.url.endsWith('/support_cache_publish'));
 assert.equal(JSON.parse(publish.options.body).p_generation,7);
});
test('storage outage falls back to live reads',async()=>{
 const s=scenario({cacheError:true});
 assert.equal((await handle(request('SUPPORT_APP_data',['','2026-11']),env,s.fetcher)).status,200);
 assert.ok(s.calls.some(c=>c.url==='https://script.test'));
 assert.equal(s.calls.some(c=>c.url.includes('/support_cache_state?')),false);
 assert.equal(s.calls.some(c=>c.url.endsWith('/support_cache_publish')),false);
});
test('source writes invalidate prepared records before the signed save, retaining submission ID',async()=>{
 const s=scenario(),payload={id:'same-submission-id',fields:{worker:'Hannah'}};
 assert.equal((await handle(request('SUPPORT_APP_submit',[payload]),env,s.fetcher)).status,200);
 const invalidate=s.calls.findIndex(c=>c.url.endsWith('/support_cache_invalidate')),save=s.calls.findIndex(c=>c.url==='https://script.test');
 assert.ok(invalidate<save);assert.deepEqual(JSON.parse(JSON.parse(s.calls[save].options.body).payload).args,[payload]);
});
test('failed invalidation does not start a source write or report it saved',async()=>{
 const s=scenario({invalidateError:true});
 assert.equal((await handle(request('SUPPORT_APP_submit',[{id:'retained'}]),env,s.fetcher)).status,503);
 assert.equal(s.calls.some(c=>c.url==='https://script.test'),false);
});
test('feature disabled preserves the original live read path',async()=>{
 const s=scenario({cached:result(false)});
 assert.equal((await handle(request('SUPPORT_APP_data',['','2026-11']),{...env,SUPPORT_CACHE_ENABLED:'0'},s.fetcher)).status,200);
 assert.equal(s.calls.some(c=>c.url.includes('/rest/v1/')),false);
});
test('selected workbook month and explicit month have separate keys',()=>{
 assert.equal(cacheKey('SUPPORT_APP_data',['','']),'support:selected');
 assert.equal(cacheKey('SUPPORT_APP_data',['','2026-11']),'support:2026-11');
 assert.equal(cacheKey('SUPPORT_APP_data',['','invalid']),null);
});
test('auth outages and rate limits do not expire sessions', async () => {
  for (const [upstream, expected] of [[401,401],[403,401],[429,503],[503,503]]) {
    const response = await handle(request('SUPPORT_APP_data', []), env,
      async () => new Response(null, {status: upstream}));
    assert.equal(response.status, expected);
  }
});
test('a miss carrying a generation skips the separate state request', async () => {
  const s = scenario();
  const fetcher = (url, options) => url.endsWith('/support_cache_read')
    ? Promise.resolve(Response.json([{payload:null,generation:12}]))
    : s.fetcher(url, options);
  assert.equal((await handle(request('SUPPORT_APP_data',['','2026-11']),env,fetcher)).status,200);
  assert.ok(!s.calls.some(c => c.url.includes('/support_cache_state?')));
  assert.equal(JSON.parse(s.calls.find(c=>c.url.endsWith('/support_cache_publish')).options.body).p_generation,12);
});
test('a completed save invalidates snapshots built during that save', async () => {
  const s = scenario();
  await handle(request('SUPPORT_APP_submit',[{id:'retained'}]),env,s.fetcher);
  const order = s.calls.map(c=>c.url.split('/').pop());
  assert.deepEqual(order.slice(-3), ['support_cache_invalidate','script.test','support_cache_invalidate']);
});

test('unlock reads prepared finances only after password acceptance', async () => {
  for (const [fixture, status, hit, reads] of [
    [{cached:result(true)}, 200, true, 1],
    [{}, 200, false, 1],
    [{bridgeError:true}, 502, false, 0],
    [{email:'hannahgwarnesmith@gmail.com'}, 403, false, 0]
  ]) {
    const s = scenario(fixture);
    const response = await handle(request('SUPPORT_APP_financeUnlock', ['proof', false, '2026-11']), env, s.fetcher);
    assert.equal(response.status, status);
    assert.equal(Boolean((await response.json()).result?.dashboard?.financeUnlocked), hit);
    assert.equal(s.calls.filter(call => call.url.endsWith('/support_cache_read')).length, reads);
    assert.equal(s.calls.filter(call => call.url === env.APPS_SCRIPT_URL).length, status === 403 ? 0 : 1);
  }
});

test('only identical in flight cacheable reads share a Sheets call', async () => {
  const s = scenario();
  const worker = scenario({email:'hannahgwarnesmith@gmail.com'});
  const fetcher = async (url, options) => {
    if (url.endsWith('/auth/v1/user') && options.headers.Authorization === 'Bearer worker') {
      return worker.fetcher(url, options);
    }
    if (url === env.APPS_SCRIPT_URL) await new Promise(resolve => setTimeout(resolve, 30));
    return s.fetcher(url, options);
  };
  const read = (action, args, workerSession = false) => {
    const req = request(action, args);
    if (workerSession) req.headers.set('Authorization', 'Bearer worker');
    return handle(req, env, fetcher);
  };
  const group = [];
  for (const action of ['SUPPORT_APP_calendarMonth','SUPPORT_APP_journal','SUPPORT_APP_submitInit']) {
    const args = action === 'SUPPORT_APP_submitInit' ? [] : ['2026-11'];
    group.push(read(action, args), read(action, args));
  }
  group.push(read('SUPPORT_APP_calendarMonth',['2026-10']));
  group.push(read('SUPPORT_APP_calendarMonth',['2026-11'],true));
  group.push(read('SUPPORT_APP_submit',[{id:'fixture'}]), read('SUPPORT_APP_submit',[{id:'fixture'}]));
  assert.ok((await Promise.all(group)).every(response => response.ok));
  const bridgeCalls = () => s.calls.filter(call => call.url === env.APPS_SCRIPT_URL);
  assert.equal(bridgeCalls().length, 7);
  await read('SUPPORT_APP_calendarMonth',['2026-11']);
  assert.equal(bridgeCalls().length, 8);
});
