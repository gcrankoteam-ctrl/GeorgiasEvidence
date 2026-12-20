const readActions=new Set(['SUPPORT_APP_data','SUPPORT_APP_calendarMonth','SUPPORT_APP_journal','SUPPORT_APP_submitInit']);
const writeActions=new Set(['SUPPORT_APP_submit','SUPPORT_APP_calendarEventSave','SUPPORT_APP_calendarNoteSave','SUPPORT_APP_calendarSave','SUPPORT_APP_checkForInvoices','SUPPORT_APP_addInvoiceSender','SUPPORT_APP_saveRawClaim','SUPPORT_APP_setInvoicePaid']);
export function cacheEnabled(env){return env.SUPPORT_CACHE_ENABLED==='1'&&!!env.SUPABASE_CACHE_KEY;}
export function cacheKey(action,args,now=new Date()){
  if(!readActions.has(action))return null;
  if(action==='SUPPORT_APP_submitInit')return 'init';
  const requested=action==='SUPPORT_APP_data'?args[1]:args[0];
  // An empty month follows the workbook selector, not the calendar month.
  const month=requested||'selected';
  if(month!=='selected'&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return null;
  return (action==='SUPPORT_APP_data'?(args[0]?'finance':'support'):action==='SUPPORT_APP_calendarMonth'?'calendar':'journal')+':'+month;
}
async function rpc(env,name,body,fetcher){
  const response=await fetcher(env.SUPABASE_URL+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:env.SUPABASE_CACHE_KEY,Authorization:'Bearer '+env.SUPABASE_CACHE_KEY,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(4000)});
  if(!response.ok){const error=Error('Prepared records are unavailable.');error.status=response.status;throw error;}
  const text=await response.text();
  return text ? JSON.parse(text) : null;
}
export async function invalidateSnapshots(env,action,fetcher=fetch){
  if(!cacheEnabled(env)||!writeActions.has(action))return;
  // Invalidate before a write so readers cannot reuse an old copy after saving.
  await rpc(env,'support_cache_invalidate',{},fetcher);
}
export async function snapshotGeneration(env,fetcher=fetch){
  if(!cacheEnabled(env))return null;
  try{
    const response=await fetcher(env.SUPABASE_URL+'/rest/v1/support_cache_state?select=generation&id=eq.true',{headers:{apikey:env.SUPABASE_CACHE_KEY,Authorization:'Bearer '+env.SUPABASE_CACHE_KEY},signal:AbortSignal.timeout(4000)});
    if(!response.ok)return null;
    const rows=await response.json();return rows[0]?.generation??null;
  }catch{return null;}
}
export async function readSnapshot(env,action,args,fetcher=fetch,lookup={}){
  // A direct calendar refresh must read the source after outside calendar edits.
  // Remove the client-only refresh marker before the existing Apps Script call.
  // Keep the same cache key so its confirmed result replaces the stale snapshot.
  if(action==='SUPPORT_APP_calendarMonth'&&args[1]==='fresh'){args.splice(1,1);return null;}
  const key=cacheKey(action,args);if(!cacheEnabled(env)||!key)return null;
  try{
    const rows=await rpc(env,'support_cache_read',{p_key:key},fetcher),row=rows[0];
    lookup.generation = row?.generation ?? null;
    if(!row||!row.payload||typeof row.payload!=='object'||Array.isArray(row.payload))return null;
    const result=row.payload;
    if(action==='SUPPORT_APP_data'){
      if(!result.journal||!result.support||!result.calendar||!Array.isArray(result.notes))return null;
      if(Boolean(result.financeUnlocked)!==Boolean(args[0]))return null;
      // Older finance snapshots predate the original note submission timestamp field.
      // Do not reuse them for an unlocked dashboard or its PDF export.
      if(args[0]&&result.notes.length&&(!result.notes.every(note=>note&&Object.prototype.hasOwnProperty.call(note,'submittedAt'))||!result.notes.some(note=>typeof note.submittedAt==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(note.submittedAt))))return null;
      if(args[1]&&(result.selectedMonth || result.journal.monthKey)!==args[1])return null;
    }
    if(action==='SUPPORT_APP_calendarMonth'&&args[0]&&result.monthKey!==args[0])return null;
    if(action==='SUPPORT_APP_journal'&&args[0]&&result.monthKey!==args[0])return null;
    return result;
  }catch{
    lookup.unavailable = true;
    return null;
  }
}
const melbourneDay = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit', day: '2-digit'
});

function snapshotExpiry(now) {
  let end = now + 3 * 60 * 60 * 1000;
  const day = melbourneDay.format(now);
  if (melbourneDay.format(end) !== day) {
    let start = now;
    while (end - start > 1) {
      const middle = start + Math.floor((end - start) / 2);
      if (melbourneDay.format(middle) === day) start = middle;
      else end = middle;
    }
  }
  return new Date(end).toISOString();
}
export async function publishSnapshot(env,action,args,payload,generation,fetcher=fetch){
  const key=cacheKey(action,args);if(!cacheEnabled(env)||!key||generation===null)return;
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||payload.saved!==undefined||payload.error)return 'The dashboard response could not be cached.';
  if(action==='SUPPORT_APP_data'&&Boolean(payload.financeUnlocked)!==Boolean(args[0]))return 'The dashboard access level changed before caching.';
  try{
    const bytes=new TextEncoder().encode(JSON.stringify(payload));
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    const expires = snapshotExpiry(Date.now());
    const published=await rpc(env,'support_cache_publish',{p_key:key,p_generation:generation,p_payload:payload,p_hash:hash,p_expires:expires},fetcher);
    if(published===false)return 'Supabase declined the cache update.';
  }catch(error){return error.status ? 'Supabase cache write returned HTTP '+error.status+'.' : 'The cache write could not be confirmed.';}
}
