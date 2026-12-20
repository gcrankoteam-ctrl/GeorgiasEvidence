import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cacheKey,readSnapshot} from '../lib/snapshot-cache.mjs';
test('direct calendar refresh bypasses a stale snapshot but keeps its normal cache key',async()=>{
 const env={SUPPORT_CACHE_ENABLED:'1',SUPABASE_CACHE_KEY:'test',SUPABASE_URL:'https://example.invalid'};
 const args=['2026-12','fresh'];let reads=0;
 const fetcher=async()=>{reads++;return new Response(JSON.stringify([{generation:1,payload:{monthKey:'2026-12',events:[]}}]),{status:200});};
 assert.equal(await readSnapshot(env,'SUPPORT_APP_calendarMonth',args,fetcher,{}),null);
 assert.equal(reads,0);
 assert.deepEqual(args,['2026-12']);
 assert.equal(cacheKey('SUPPORT_APP_calendarMonth',args),cacheKey('SUPPORT_APP_calendarMonth',['2026-12']));
 assert.deepEqual(await readSnapshot(env,'SUPPORT_APP_calendarMonth',['2026-12'],fetcher,{}),{monthKey:'2026-12',events:[]});
 assert.equal(reads,1);
 assert.match(readFileSync(new URL('../public/calendar-input.js',import.meta.url),'utf8'),/SUPPORT_APP_calendarMonth\(key,'fresh'\)/);
});
