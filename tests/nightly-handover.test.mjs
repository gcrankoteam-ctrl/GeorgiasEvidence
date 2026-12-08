import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {handover,summary} from '../lib/handover.mjs';
const date='2026-12-08', id=crypto.randomUUID(), env={BRIDGE_SECRET:'s'.repeat(40),SUPABASE_URL:'https://example.test',SUPABASE_CACHE_KEY:'test'};
const row=(anxiety=4)=>({user_id:id,outcome:'MY_DAY_V1:'+JSON.stringify({date,ratings:{regulation:'A bit harder',pain:'private'},choices:{pace:['A slower pace'],priorities:['Groceries','NDIS admin']},approach:"Don't mention it, write for the next person.",anxiety,notes:{other:'secret'}})});
test('Only approved answers and first priority appear',()=>{
  assert.deepEqual(summary(row(),date),['Georgia recorded that their mood was a bit harder to manage than usual and flagged a slower pace as potentially needed.','They also reluctantly listed groceries as something they’ve been putting off and suggested maybe not mentioning it, just being aware of it and writing it down for the next person.']);
  assert.match(summary(row(2),date)[1],/tentatively/);
  assert.match(summary(row(0),date)[1],/^They also listed/);
  assert.deepEqual(summary(row(),'2026-12-07'),[]);
});
test('The signed request checks the owner and Melbourne cutoff',async()=>{
  const now=Date.parse(date+'T10:02:00Z');
  const req=t=>new Request('https://example.test/api/nightly-handover',{method:'POST',headers:{'x-handover-time':String(t),'x-handover-signature':createHmac('sha256',env.BRIDGE_SECRET).update('handover-v1:'+t).digest('hex')}});
  const lookup=email=>async url=>{
    if(url.includes('/admin/users/'))return Response.json({id,email,email_confirmed_at:'yes'});
    assert.ok(url.includes('updated_at=lte.2026-12-08T10:00:00.000Z'));
    return Response.json([row()]);
  };
  for(const t of [now-200000,now])assert.equal((await handover(req(t),env,lookup('someone@example.test'),now)).status,403);
  assert.equal((await handover(req(now-3600000),env,lookup('georgia.cranko@gmail.com'),now-3600000)).status,403);
  assert.equal((await handover(req(now),env,lookup('georgia.cranko@gmail.com'),now)).status,200);
  assert.equal((await handover(new Request('https://example.test'),env)).status,403);
  assert.deepEqual(await (await handover(req(now),env,async()=>Response.json([]),now)).json(),{date,lines:[]});
});
