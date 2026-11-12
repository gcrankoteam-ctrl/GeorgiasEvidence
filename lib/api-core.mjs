import {cacheEnabled,cacheKey,readSnapshot,publishSnapshot,invalidateSnapshots,snapshotGeneration} from './snapshot-cache.mjs';
const owner = 'georgia.cranko@gmail.com';
const members = new Set([owner,'busyandimportant01@gmail.com','elanagrunberg@protonmail.com','fcschmid95@gmail.com','freya.f.harvey@gmail.com','hannahgwarnesmith@gmail.com','ruby.forbes@outlook.com']);
const actions = new Set(['SUPPORT_APP_calendarEventSave','SUPPORT_APP_calendarNoteSave','SUPPORT_APP_calendarMonth','SUPPORT_APP_calendarSave','SUPPORT_APP_checkForInvoices','SUPPORT_APP_addInvoiceSender','SUPPORT_APP_data','SUPPORT_APP_financeChallenge','SUPPORT_APP_financeKeepAlive','SUPPORT_APP_financeLock','SUPPORT_APP_financeUnlock','SUPPORT_APP_journal','SUPPORT_APP_nextVisitor','SUPPORT_APP_saveRawClaim','SUPPORT_APP_setInvoicePaid','SUPPORT_APP_submit','SUPPORT_APP_submitInit','SUPPORT_APP_testAutomation']);
const ownerActions = new Set([...actions].filter(name => /finance|Invoice|RawClaim|testAutomation|calendarNoteSave/.test(name)));
function json(value,status=200) { return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}); }
function calendarRosterResponse(result,isOwner){if(isOwner||!result||typeof result!=='object')return result;const safe={...result};delete safe.regularShifts;if(safe.calendar){safe.calendar={...safe.calendar};delete safe.calendar.regularShifts;}return safe;}
// Monthly percentages from the shift note report, 11 August to 11 November 2026.
function dashboardResult(action, result, isOwner) {
  const visible = calendarRosterResponse(result, isOwner);
  if (!isOwner || action !== 'SUPPORT_APP_data' || !visible || typeof visible !== 'object') return visible;
  return {...visible, wellbeingReport: [
    [29, 97, 85, 89], [27, 100, 85, 89], [42, 97, 85, 78],
    [25, 100, 81, 89], [14, 71, 39, 22], [18, 19, 15, 22]
  ]};
}
// Only share work while an identical authorised dashboard read is in progress.
const pendingDashboardReads = new Map();
async function loadDashboardOnce(key, load) {
  if (key === null) return load();
  const pending = pendingDashboardReads.get(key);
  if (pending) return pending;
  const reading = load().finally(() => pendingDashboardReads.delete(key));
  pendingDashboardReads.set(key, reading);
  return reading;
}
const pendingSessionChecks = new Map();
function checkSession(env, authorization, fetcher) {
  const key = JSON.stringify([env.SUPABASE_URL, env.SUPABASE_ANON_KEY, authorization]);
  const pending = pendingSessionChecks.get(key);
  if (pending) return pending;
  const check = fetcher(env.SUPABASE_URL + '/auth/v1/user', {
    headers: { Authorization: authorization, apikey: env.SUPABASE_ANON_KEY },
    signal: AbortSignal.timeout(10000)
  }).then(response => {
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error('Authentication service unavailable');
    return response.json();
  })
    .finally(() => pendingSessionChecks.delete(key));
  pendingSessionChecks.set(key, check);
  return check;
}
export async function handle(request,env,fetcher=fetch) {
  const url = new URL(request.url);
  if (url.pathname === '/api/config' && request.method === 'GET') {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({error:'Sign-in has not been configured yet.'},503);
    return json({url:env.SUPABASE_URL,key:env.SUPABASE_ANON_KEY});
  }
  if (url.pathname !== '/api/rpc') return json({error:'Not found.'},404);
  if (request.method !== 'POST') return json({error:'Method not allowed.'},405);
  if (request.headers.get('Origin') !== url.origin) return json({error:'Request origin rejected.'},403);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.APPS_SCRIPT_URL || !env.BRIDGE_SECRET || env.BRIDGE_SECRET.length<32) return json({error:'The live connection has not been configured yet.'},503);
  const authorization=request.headers.get('Authorization')||'';
  if (!authorization.startsWith('Bearer ')) return json({error:'Please sign in.'},401);
  let user;
  try {
    user = await checkSession(env, authorization, fetcher);
    if (!user) return json({error:'Your session expired. Please sign in again.'},401);
  } catch { return json({error:'Sign-in service is temporarily unavailable.'},503); }
  const email=String(user.email||'').toLowerCase();
  if (!user.email_confirmed_at || !members.has(email)) return json({error:'This account is not approved for access.'},403);
  let input;
  try { const text=await request.text(); if(text.length>150000) return json({error:'Request is too large.'},413); input=JSON.parse(text); } catch { return json({error:'Invalid request.'},400); }
  if (!actions.has(input.action) || !Array.isArray(input.args) || input.args.length>10) return json({error:'Unsupported action.'},400);
  if (ownerActions.has(input.action) && email!==owner) return json({error:'Only Georgia can use financial and administration features.'},403);
  if (input.action==='SUPPORT_APP_data' && email!==owner) input.args[0]='';
  async function bridge(action,args) {
    const payload=JSON.stringify({action,args,email,timestamp:Date.now(),nonce:crypto.randomUUID()});
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.BRIDGE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))),b=>b.toString(16).padStart(2,'0')).join('');
    const response=await fetcher(env.APPS_SCRIPT_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({payload,signature}),redirect:'follow',signal:AbortSignal.timeout(55000)});
    if(!response.ok)throw Error('The spreadsheet service is unavailable.');
    const result=await response.json();
    if(!result.ok)throw Error(result.error||'The request could not be completed.');
    return result.result;
  }
  try {
    // Cache reads happen after the existing account approval and owner checks.
    const lookup = {};
    const cached=await readSnapshot(env,input.action,input.args,fetcher,lookup);
    if(cached&&!(email===owner&&input.action==='SUPPORT_APP_calendarMonth'&&!Array.isArray(cached.regularShifts))) {
      if(input.action==='SUPPORT_APP_data'&&input.args[0]) {
        if(email!==owner)return json({error:'Only Georgia can use financial features.'},403);
        await bridge('SUPPORT_APP_financeKeepAlive',[input.args[0]]);
      }
      return json({result:dashboardResult(input.action,cached,email===owner),dashboardSource:input.action==='SUPPORT_APP_data'?'Supabase cache':undefined});
    }
    try {await invalidateSnapshots(env,input.action,fetcher);}
    catch {return json({error:'Prepared records could not be invalidated. Nothing was submitted. Please try again.'},503);}
    const generation=cacheEnabled(env)&&cacheKey(input.action,input.args)?(lookup.generation ?? await snapshotGeneration(env,fetcher)):null;
    const readKey = input.action === 'SUPPORT_APP_data' && generation !== null
      ? JSON.stringify([env.SUPABASE_URL, env.APPS_SCRIPT_URL, email, generation, input.args])
      : null;
    const {result, publishNote} = await loadDashboardOnce(readKey, async () => {
      const result = await bridge(input.action,input.args);
      // A reader may have rebuilt the previous sheet state during the write.
      // A confirmed save must keep its receipt even when cache cleanup fails.
      try {
        await invalidateSnapshots(env,input.action,fetcher);
      } catch {
        console.warn('Post-save snapshot invalidation failed', input.action);
      }
      const publishNote = await publishSnapshot(env,input.action,input.args,result,generation,fetcher);
      return {result, publishNote};
    });
    let cacheNote;
    if (input.action === 'SUPPORT_APP_data' && email === owner) {
      if (env.SUPPORT_CACHE_ENABLED !== '1') cacheNote = 'Caching is switched off.';
      else if (!cacheEnabled(env)) cacheNote = 'The cache credential is missing.';
      else if (generation === null) cacheNote = 'Cache state was unavailable for this request.';
      else if (publishNote) cacheNote = publishNote;
      else cacheNote = 'Cache update acknowledged.';
    }
    return json({result:dashboardResult(input.action,result,email===owner),cacheNote,dashboardSource:input.action==='SUPPORT_APP_data'?'Google Sheets':undefined});
  } catch(error) {
    return json({error:String(error.message||'The request could not be confirmed. Check the app before retrying a save.')},502);
  }
}
export const onRequest=({request,env})=>handle(request,env);

