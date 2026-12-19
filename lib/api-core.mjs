import {readShiftDay} from './shift-day.mjs';
import {personalRecords} from './personal-records.mjs';
import {summary,panelSummary} from './handover.mjs';
import {cacheEnabled,cacheKey,readSnapshot,publishSnapshot,invalidateSnapshots,snapshotGeneration} from './snapshot-cache.mjs';
const owner = 'georgia.cranko@gmail.com';
const members = new Set([owner,'busyandimportant01@gmail.com','elanagrunberg@protonmail.com','fcschmid95@gmail.com','freya.f.harvey@gmail.com','hannahgwarnesmith@gmail.com','ruby.forbes@outlook.com']);
const actions = new Set(['SUPPORT_APP_shiftDay','SUPPORT_APP_personalAccess','SUPPORT_APP_personalDayList','SUPPORT_APP_personalDaySave','SUPPORT_APP_personalLateHandoverPreview','SUPPORT_APP_personalLateHandoverSend','SUPPORT_APP_personalWeeklyPreview','SUPPORT_APP_personalWeeklyTaskSave','SUPPORT_APP_personalWeeklyPreludeSave','SUPPORT_APP_personalList','SUPPORT_APP_personalSave','SUPPORT_APP_personalSaveBatch','SUPPORT_APP_personalDelete','SUPPORT_APP_calendarEventSave','SUPPORT_APP_calendarNoteSave','SUPPORT_APP_calendarMonth','SUPPORT_APP_calendarSave','SUPPORT_APP_checkForInvoices','SUPPORT_APP_addInvoiceSender','SUPPORT_APP_data','SUPPORT_APP_financeChallenge','SUPPORT_APP_financeKeepAlive','SUPPORT_APP_financeLock','SUPPORT_APP_financeUnlock','SUPPORT_APP_journal','SUPPORT_APP_nextVisitor','SUPPORT_APP_saveRawClaim','SUPPORT_APP_setInvoicePaid','SUPPORT_APP_submit','SUPPORT_APP_submitInit','SUPPORT_APP_testAutomation']);
const ownerActions = new Set([...actions].filter(name => /finance|Invoice|RawClaim|testAutomation|calendarNoteSave|personal/.test(name)));
function json(value,status=200) { return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}); }
function calendarRosterResponse(result,isOwner){if(isOwner||!result||typeof result!=='object')return result;const safe={...result};delete safe.regularShifts;if(safe.calendar){safe.calendar={...safe.calendar};delete safe.calendar.regularShifts;}return safe;}
// Monthly percentages from the shift note report, 11 August to 11 November 2026.
// The workbook's effective claim display may contain a manual form reference.
 // This is a document link, never an NDIS payment request ID.
function manualClaimDisplay(invoice) {
  const value = typeof invoice?.claimId === 'string' ? invoice.claimId.trim() : '';
  const prefix = 'manual-claim:';
  if (!value.startsWith(prefix)) return invoice;
  const raw = value.slice(prefix.length);
  const form = raw.match(/^https:\/\/(docs\.google\.com\/document\/d\/|drive\.google\.com\/file\/d\/)([A-Za-z0-9_-]+)(?:\/(?:edit|view))?(?:\?[^\s#]*)?(?:#[^\s]*)?$/);
  const claimUrl = form ? 'https://' + form[1] + form[2] + (form[1].startsWith('docs.') ? '/edit' : '/view') : '';
  return {...invoice, claimId:'Manual claim', claimUrl, manualClaim:true};
}
function dashboardResult(action, result, isOwner) {
  const visible = calendarRosterResponse(result, isOwner);
  if (!isOwner || action !== 'SUPPORT_APP_data' || !visible || typeof visible !== 'object') return visible;
  return {...visible, ...(visible.financeUnlocked === true && Array.isArray(visible.invoices) ? {invoices:visible.invoices.map(manualClaimDisplay)} : {}), wellbeingReport: [
    [29, 97, 85, 89], [27, 100, 85, 89], [42, 97, 85, 78],
    [25, 100, 81, 89], [14, 71, 39, 22], [18, 19, 15, 22]
  ]};
}
// Only share work while an identical authorised cacheable read is in progress.
const pendingReads = new Map();
async function loadReadOnce(key, load) {
  if (key === null) return load();
  const pending = pendingReads.get(key);
  if (pending) return pending;
  const reading = load().finally(() => pendingReads.delete(key));
  pendingReads.set(key, reading);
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
async function sendBridge(env,fetcher,email,action,args) {
    const payload=JSON.stringify({action,args,email,timestamp:Date.now(),nonce:crypto.randomUUID()});
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.BRIDGE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))),b=>b.toString(16).padStart(2,'0')).join('');
    const response=await fetcher(env.APPS_SCRIPT_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({payload,signature}),redirect:'follow',signal:AbortSignal.timeout(55000)});
    if(!response.ok)throw Error('The spreadsheet service is unavailable.');
    const result=await response.json();
    if(!result.ok)throw Error(result.error||'The request could not be completed.');
    return result.result;
  }
const queuedActions = new Set(['SUPPORT_APP_submit','SUPPORT_APP_calendarEventSave']);
function sheetBusy(message) {
  return /\banother\s+(?:function|script|process|submission|workbook update|update|operation)\s+(?:is\s+)?(?:(?:already|still)\s+)?(?:running|saving|in progress)\b|\b(?:sheet|workbook) is busy\b/i.test(message);
}
async function queueRpc(env,fetcher,name,body) {
  const response=await fetcher(env.SUPABASE_URL+'/rest/v1/rpc/'+name,{
    method:'POST', headers:{apikey:env.SUPABASE_CACHE_KEY,Authorization:'Bearer '+env.SUPABASE_CACHE_KEY,'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw Error('The submission queue is unavailable.');
  return response.json();
}
export async function drainQueue(env,fetcher=fetch) {
  for(let count=0;count<12;count++){
    const row=await queueRpc(env,fetcher,'take_support_submission',{});
    if(!row)return;
    let saved=false;
    if(members.has(row.worker_email)&&queuedActions.has(row.action)){
      try {
      try {await invalidateSnapshots(env,row.action,fetcher);}
      catch {console.warn('Queued submission cache invalidation failed before save',row.action);}
      const result=await sendBridge(env,fetcher,row.worker_email,row.action,[row.payload]);
      saved=result?.saved===true;
      } catch { /* Leave the leased submission for a later retry. */ }
    }
    if(!saved){console.warn('A queued submission still needs processing.');continue;}
    try {await invalidateSnapshots(env,row.action,fetcher);}
    catch {console.warn('Queued submission cache invalidation failed after save',row.action);}
    await queueRpc(env,fetcher,'finish_support_submission',{p_id:row.id,p_lease:row.lease});
  }
}
export async function handle(request,env,fetcher=fetch) {
  const started = performance.now();
  const durations = new Map();
  const response = await dispatch(request,env,async (url,options) => {
    const stage = url === env.APPS_SCRIPT_URL ? 'sheets' : url.endsWith('/auth/v1/user') ? 'auth'
      : url.endsWith('/support_cache_publish') ? 'publish' : 'database';
    const before = performance.now();
    try { return await fetcher(url, options); }
    finally { durations.set(stage,(durations.get(stage)||0) + performance.now()-before); }
  });
  durations.set('total',performance.now()-started);
  response.headers.set('Server-Timing',Array.from(durations,([stage,ms])=>stage+';dur='+ms.toFixed(1)).join(', '));
  return response;
}
async function dispatch(request,env,fetcher) {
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
  // Approved workers need a normal negative result for the routing probe.
  // Private reads/writes still require the owner and the finance session.
  if(input.action==='SUPPORT_APP_personalAccess')return json({result:{allowed:email===owner}});
  if(input.action==='SUPPORT_APP_nextVisitor'&&input.args[2]==='nightly'&&email!==owner)return json({error:'Owner access required.'},403);
  if (ownerActions.has(input.action) && email!==owner) return json({error:'Only Georgia can use financial and administration features.'},403);
  if (input.action==='SUPPORT_APP_data' && email!==owner) input.args[0]='';
  const bridge = (action,args) => sendBridge(env,fetcher,email,action,args);
  if(input.action==='SUPPORT_APP_shiftDay'){
    try{
      const loadDashboard=async month=>{
        const args=['',month];
        return await readSnapshot(env,'SUPPORT_APP_data',args,fetcher)||await bridge('SUPPORT_APP_data',args);
      };
      return json({result:await readShiftDay({args:input.args,loadDashboard,owner,env,fetcher})});
    }catch{return json({error:'The My day summary could not be loaded.'},502);}
  }
  if(['SUPPORT_APP_personalDayList','SUPPORT_APP_personalDaySave'].includes(input.action)){
    try{return json({result:await personalRecords({action:input.action,args:input.args,user,env,fetcher})});}
    catch{return json({error:'My Day request failed. No save has been confirmed.'},502);}
  }
  if(input.action==='SUPPORT_APP_personalWeeklyTaskSave'){
    const [token,date,task]=input.args, today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Melbourne'}).format(new Date()),ms=Date.parse(date),age=ms-Date.parse(today);
    const idValid=typeof task?.id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(task.id);
    const remove=task?.remove===true,text=typeof task?.text==='string'?task.text.trim():'';
    if(input.args.length!==3||typeof token!=='string'||!token||token.length>512||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(age)||age<0||age>7*86400000||new Date(ms).toISOString().slice(0,10)!==date||new Date(ms).getUTCDay()!==0||!idValid||(!remove&&(!text||text.length>240||/[\r\n\u0000-\u001f]/.test(text))))return json({error:'Choose a valid Sunday and enter a short task.'},400);
    try{await bridge('SUPPORT_APP_financeKeepAlive',[token]);}
    catch{return json({error:'Your finance session is locked. Unlock My records again.'},403);}
    try{
      const result=await bridge(input.action,[date,remove?{id:task.id,remove:true}:{id:task.id,text}]);
      if(result?.date!==date||result.saved!==true||!Array.isArray(result.tasks)||result.tasks.length>20||result.tasks.some(t=>typeof t.id!=='string'||typeof t.text!=='string'||t.text.length>240))throw Error('The task save could not be confirmed.');
      return json({result});
    }catch(error){return json({error:String(error.message||'The task could not be saved.')},502);}
  }
  if(input.action==='SUPPORT_APP_personalWeeklyPreludeSave'){
    const [token,date,prelude]=input.args,today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Melbourne'}).format(new Date()),ms=Date.parse(date),age=ms-Date.parse(today);
    const text=typeof prelude?.text==='string'?prelude.text.replace(/\r\n?/g,'\n').trim():null;
    const valid=prelude&&typeof prelude.eventUrl==='string'&&prelude.eventUrl.length<=1000&&/^https:\/\/(?:www\.google\.com|calendar\.google\.com)\/calendar\/(?:u\/\d+\/)?event\?[^#]*\beid=/.test(prelude.eventUrl)&&typeof prelude.dayLabel==='string'&&prelude.dayLabel.length>0&&prelude.dayLabel.length<=40&&!/[\r\n]/.test(prelude.dayLabel)&&text!==null&&text.length<=400&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text);
    if(input.args.length!==3||typeof token!=='string'||!token||token.length>512||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(age)||age<0||age>7*86400000||new Date(ms).toISOString().slice(0,10)!==date||new Date(ms).getUTCDay()!==0||!valid)return json({error:'Choose a valid Sunday and verified event, with a prelude of up to 400 characters.'},400);
    try{await bridge('SUPPORT_APP_financeKeepAlive',[token]);}
    catch{return json({error:'Your finance session is locked. Unlock My records again.'},403);}
    try{
      const result=await bridge(input.action,[date,{eventUrl:prelude.eventUrl,dayLabel:prelude.dayLabel,text}]);
      if(result?.date!==date||result.saved!==true||!Array.isArray(result.preludes)||result.preludes.length>20||result.preludes.some(p=>typeof p.eventUrl!=='string'||typeof p.dayLabel!=='string'||typeof p.text!=='string'||p.text.length>400))throw Error('The prelude save could not be confirmed.');
      return json({result});
    }catch(error){return json({error:String(error.message||'The prelude could not be saved.')},502);}
  }
  if(input.action==='SUPPORT_APP_personalWeeklyPreview'){
    const [token,date]=input.args,now=new Date(),zone='Australia/Melbourne';
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(now),ms=Date.parse(date),age=ms-Date.parse(today);
    if(input.args.length!==2||typeof token!=='string'||!token||token.length>512||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(age)||age<0||age>7*86400000||new Date(ms).toISOString().slice(0,10)!==date||new Date(ms).getUTCDay()!==0)return json({error:'Choose the upcoming Sunday.'},400);
    try{await bridge('SUPPORT_APP_financeKeepAlive',[token]);}
    catch{return json({error:'Your finance session is locked. Unlock My records again.'},403);}
    try{
      const result=await bridge(input.action,[date]);
      if(result?.date!==date||!Array.isArray(result.messages)||result.messages.length>30||result.messages.some(m=>typeof m.recipient!=='string'||typeof m.subject!=='string'||typeof m.htmlBody!=='string'||m.htmlBody.length>120000))throw Error('The weekly email preview could not be verified.');
      if(result.tasks!==undefined&&(!Array.isArray(result.tasks)||result.tasks.length>20||result.tasks.some(t=>typeof t.id!=='string'||typeof t.text!=='string'||t.text.length>240)))throw Error('The weekly task list could not be verified.');
      if(result.preludes!==undefined&&(!Array.isArray(result.preludes)||result.preludes.length>20||result.preludes.some(p=>typeof p.eventUrl!=='string'||typeof p.dayLabel!=='string'||typeof p.text!=='string'||p.text.length>400)))throw Error('The event prelude list could not be verified.');
      return json({result});
    }catch(error){return json({error:String(error.message||'The weekly preview could not be loaded.')},502);}
  }
  if(['SUPPORT_APP_personalLateHandoverPreview','SUPPORT_APP_personalLateHandoverSend'].includes(input.action)){
    const send=input.action.endsWith('Send'),[token,date,fingerprint,recipientKey]=input.args;
    if(typeof token!=='string'||!token||token.length>512||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||input.args.length!==(send?4:2))return json({error:'Invalid late handover request.'},400);
    const now=new Date(),zone='Australia/Melbourne',today=new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(now),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(now)),dateMs=Date.parse(date),age=Date.parse(today)-dateMs;
    if(!Number.isFinite(age)||age<0||age>86400000||new Date(dateMs).toISOString().slice(0,10)!==date||(age===0&&hour<21))return json({error:'Choose today or yesterday, after 9 pm on that date.'},400);
    try{await bridge('SUPPORT_APP_financeKeepAlive',[token]);}catch{return json({error:'Your finance session is locked. Unlock My records again.'},403);}
    try{
      const {records}=await personalRecords({action:'SUPPORT_APP_personalDayList',args:[],user,env,fetcher});
      const record=records.find(r=>r.record_date===date&&r.status==='done');if(!record)return json({error:'No saved My day note for this date.'},404);
      const lines=summary(record,date),panel=panelSummary(record,date);
      if(!lines.length&&!panel)return json({error:'There is no recorded handover content.'},400);
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([date,record.id,record.updated_at,lines,panel])))),v=>v.toString(16).padStart(2,'0')).join('');
      if(send&&(fingerprint!==hash||typeof recipientKey!=='string'||!/^[a-f0-9]{64}$/.test(recipientKey)))return json({error:'The saved note changed. Preview again.'},409);
      const result=await bridge(input.action,[date,hash,lines,!!panel,...(send?[recipientKey]:[])]);
      return json({result:send?result:{...result,date,fingerprint:hash,lines,panel}});
    }catch(error){return json({error:String(error.message||'Late handover could not be confirmed.')},502);}
  }
  if(input.action.startsWith('SUPPORT_APP_personal')) {
    // Navigation visibility requires the verified owner account. Every private
    // data operation additionally requires the existing finance password session.
    let args=input.args;
    if(input.action!=='SUPPORT_APP_personalAccess'){
      const [token,...records]=args;
      if(typeof token!=='string'||!token||token.length>512)return json({error:'Unlock My records with your finance password.'},403);
      try{await bridge('SUPPORT_APP_financeKeepAlive',[token]);}
      catch{return json({error:'Your finance session is locked. Unlock My records again.'},403);}
      args=records;
    }
    try {return json({result:await personalRecords({action:input.action,args,user,env,fetcher})});}
    catch(error){return json({error:String(error.message||'Private records request failed.')},502);}
  }
  try {
    if (input.action === 'SUPPORT_APP_financeUnlock' && email === owner && input.args.length === 3) {
      const [proof, configure, month] = input.args;
      // Prefetch only the existing finance snapshot while the password is
      // checked. Do not return any cached financial data until Apps Script
      // explicitly approves the password and issues a finance token.
      const validMonth = typeof month === 'string' && /^(?:\d{4}-(?:0[1-9]|1[0-2]))?$/.test(month);
      const cachedFinance = validMonth
        ? readSnapshot(env, 'SUPPORT_APP_data', ['pending-finance-proof', month], fetcher)
        : Promise.resolve(null);
      const result = await bridge(input.action, [proof, configure]);
      if(typeof result?.token!=='string'||!result.token)return json({error:'Finances could not be unlocked.'},502);
      // A slow or unavailable cache must never delay successful unlock.
      const quickCache=await Promise.race([
        cachedFinance.then(value=>({value})),
        new Promise(resolve=>setTimeout(()=>resolve({value:null}),250))
      ]);
      if(quickCache.value) {
        return json({result:{...result,dashboard:dashboardResult('SUPPORT_APP_data',quickCache.value,true)}});
      }
      return json({result});
    }
    // Cache reads happen after the existing account approval and owner checks.
    const lookup = {};
    // An explicit refresh of unlocked finances reads the workbook rather
    // than an old snapshot. All existing owner and finance-token checks remain.
    const freshFinance = input.fresh === true && input.action === 'SUPPORT_APP_data' && email === owner && typeof input.args[0] === 'string' && !!input.args[0];
    const cached=freshFinance ? null : await readSnapshot(env,input.action,input.args,fetcher,lookup);
    if(cached&&!(email===owner&&input.action==='SUPPORT_APP_calendarMonth'&&!Array.isArray(cached.regularShifts))) {
      if(input.action==='SUPPORT_APP_data'&&input.args[0]) {
        if(email!==owner)return json({error:'Only Georgia can use financial features.'},403);
        await bridge('SUPPORT_APP_financeKeepAlive',[input.args[0]]);
      }
      return json({result:dashboardResult(input.action,cached,email===owner),dashboardSource:input.action==='SUPPORT_APP_data'?'Supabase cache':undefined});
    }
    // Invoice importing is a long-running operation. It has no immediate
    // cached response to invalidate until the importer has finished.
    // Invalidate after the confirmed result instead of delaying Gmail work.
    if(input.action!=='SUPPORT_APP_checkForInvoices'){
      try {await invalidateSnapshots(env,input.action,fetcher);}
      catch {
        // Cache availability must not block a direct, authorised Sheets save.
        // Do not publish a snapshot based on a generation we failed to invalidate.
        lookup.unavailable=true;
        console.warn('Pre-save snapshot invalidation failed',input.action);
      }
    }
    const generation=!lookup.unavailable&&cacheEnabled(env)&&cacheKey(input.action,input.args)?(lookup.generation ?? await snapshotGeneration(env,fetcher)):null;
    const readKey = generation !== null
      ? JSON.stringify([env.SUPABASE_URL, env.APPS_SCRIPT_URL, email, generation, input.action, input.args])
      : null;
    const {result, publishNote} = await loadReadOnce(readKey, async () => {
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
    if(env.SUPABASE_CACHE_KEY && env.SUPPORT_QUEUE_ENABLED!=='0'&&queuedActions.has(input.action)&&sheetBusy(error.message)){
      const payload=input.args[0];
      const id=input.action==='SUPPORT_APP_submit'?payload?.id:payload?.requestId;
      if(typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)){
        try {
          const accepted=await queueRpc(env,fetcher,'enqueue_support_submission',{p_id:id,p_email:email,p_action:input.action,p_payload:payload});
          if(accepted===true)return json({result:{saved:false,queued:true,message:'Submission received. Waiting for Sheets.'}});
        } catch { /* Keep the original busy response so the draft remains available. */ }
      }
    }
    return json({error:String(error.message||'The request could not be confirmed. Check the app before retrying a save.')},502);
  }
}
export const onRequest=({request,env})=>handle(request,env);


