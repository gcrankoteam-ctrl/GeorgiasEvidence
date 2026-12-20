import {checklistEvents} from './shared-checklist.mjs';
const kinds = new Set(['finance','evidence','goal','risk','appointment','admin']);
const states = new Set(['open','ongoing','waiting','done','review']);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
function str(value,max) {
  if(typeof value !== 'string' || value.length > max) throw Error('A field is missing or too long.');
  return value.trim();
}
export function validateRecord(input) {
  if(!input || typeof input !== 'object' || !uuid.test(input.id) || !kinds.has(input.kind) || !states.has(input.status)) throw Error('Invalid record.');
  const title = str(input.title,160);
  if(!title || !date(input.record_date) || (input.due_date && !date(input.due_date))) throw Error('Enter a title and valid dates.');
  const notes = str(input.notes,8000), outcome = str(input.outcome,8000), link = str(input.link,2000);
  if(link && !/^https:\/\//i.test(link)) throw Error('Use an HTTPS document link.');
  let amount_cents = null, direction = null;
  if(input.kind === 'finance') {
    if(!['expense','income'].includes(input.direction) || !Number.isSafeInteger(input.amount_cents) || input.amount_cents < 0 || input.amount_cents > 1000000000) throw Error('Enter a valid amount and transaction type.');
    amount_cents = input.amount_cents; direction = input.direction;
  }
  let effectiveness=null;
  if(input.kind==='appointment'){
    if(!['unknown','helpful','partly','not_helpful','worse'].includes(input.effectiveness))throw Error('Choose an appointment outcome.');
    effectiveness=input.effectiveness;
  }
  return {effectiveness,id:input.id,kind:input.kind,status:input.status,title,record_date:input.record_date,due_date:input.due_date||null,notes,outcome,link,amount_cents,direction};
}
const select = 'id,kind,status,title,record_date,due_date,notes,outcome,link,amount_cents,direction,effectiveness,updated_at';
export async function personalRecords({action,args,user,env,fetcher}) {
  if(action === 'SUPPORT_APP_personalAccess') return {allowed:true};
  if(!uuid.test(user.id||'')) throw Error('Account identifier unavailable. Sign in again.');
  const path = env.SUPABASE_URL + '/rest/v1/support_personal_records';
  // The table is server-only, so direct owner JWT access cannot bypass
  // the app's additional finance-password check.
  if(!env.SUPABASE_CACHE_KEY)throw Error('Private storage has not been configured.');
  const headers = {apikey:env.SUPABASE_CACHE_KEY,Authorization:'Bearer '+env.SUPABASE_CACHE_KEY,'Content-Type':'application/json'};
  const call = (url,options) => fetcher(url,{...options,signal:AbortSignal.timeout(15000)});
  const filter = 'user_id=eq.'+encodeURIComponent(user.id);
  let response;
  const dayFilter=filter+'&kind=eq.evidence&outcome=like.MY%5C_DAY%5C_V1:*';
  if(action === 'SUPPORT_APP_personalDayList' && args.length===0) {
    response=await call(path+'?'+dayFilter+'&select='+select+'&order=record_date.desc,updated_at.desc,id.asc&limit=1000',{headers});
  } else if(action === 'SUPPORT_APP_personalDaySave' && args.length===1) {
    const record=validateRecord(args[0]);
    if(record.kind!=='evidence'||!record.outcome.startsWith('MY_DAY_V1:'))throw Error('Invalid My Day record.');
    const day=JSON.parse(record.outcome.slice('MY_DAY_V1:'.length));
    if(!day||day.id!==record.id||day.date!==record.record_date||!day.ratings||!day.choices||!day.notes||!day.share)throw Error('Invalid My Day details.');
    const payload={...record,user_id:user.id,updated_at:new Date().toISOString()};
    // Update only an existing daily entry. A conflicting non-daily ID cannot be overwritten.
    const updated=await call(path+'?'+dayFilter+'&id=eq.'+record.id+'&select='+select,{method:'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify(payload)});
    if(!updated.ok)throw Error('My Day update failed.');
    const matches=await updated.json();
    if(!Array.isArray(matches))throw Error('My Day update was not confirmed.');
    if(matches.length===1&&matches[0].id===record.id)return {record:matches[0]};
    if(matches.length!==0)throw Error('My Day update was not confirmed.');
    response=await call(path+'?select='+select,{method:'POST',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify(payload)});
  } else if(action === 'SUPPORT_APP_personalList' && args.length===0) {
    response=await call(path+'?'+filter+'&outcome=not.like.SHARED%5C_CHECKLIST%5C_V1:*&select='+select+'&order=record_date.desc,updated_at.desc,id.asc&limit=1000',{headers});
  } else if(action === 'SUPPORT_APP_personalSave' && args.length===1) {
    const record=validateRecord(args[0]);
    response=await call(path+'?on_conflict=user_id,id&select='+select,{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({...record,user_id:user.id,updated_at:new Date().toISOString()})});
  } else if(action === 'SUPPORT_APP_personalSaveBatch' && args.length===1 && Array.isArray(args[0]) && args[0].length>=1 && args[0].length<=6) {
    const records=args[0].map(validateRecord);
    if(new Set(records.map(r=>r.id)).size!==records.length)throw Error('Each private record needs a unique identifier.');
    const updated_at=new Date().toISOString();
    response=await call(path+'?on_conflict=user_id,id&select='+select,{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify(records.map(record=>({...record,user_id:user.id,updated_at})))});
  } else if(action === 'SUPPORT_APP_personalDelete' && args.length===1 && uuid.test(args[0])) {
    response=await call(path+'?'+filter+'&id=eq.'+encodeURIComponent(args[0]),{method:'DELETE',headers:{...headers,Prefer:'return=minimal'}});
    if(response.ok) return {deleted:true};
  } else throw Error('Invalid private records request.');
  if(!response.ok) {
    if(response.status===404) throw Error('Private records storage has not been set up yet.');
    throw Error('Private records could not be accessed. No save has been confirmed.');
  }
  const rows=await response.json();
  if(!Array.isArray(rows)) throw Error('The private records response was incomplete.');
  if(action==='SUPPORT_APP_personalSave'||action==='SUPPORT_APP_personalDaySave') {
    if(rows.length!==1 || rows[0].id!==args[0].id) throw Error('The save has not been confirmed.');
    return {record:rows[0]};
  }
  if(action==='SUPPORT_APP_personalSaveBatch'){
    const expected=new Set(args[0].map(r=>r.id));
    if(rows.length!==expected.size||new Set(rows.map(r=>r.id)).size!==expected.size||rows.some(r=>!expected.has(r.id)))throw Error('The complete save has not been confirmed.');
    return {records:rows};
  }
  return {records:action==='SUPPORT_APP_personalDayList'?rows.filter(r=>r.kind==='evidence'&&String(r.outcome||'').startsWith('MY_DAY_V1:')):rows.filter(r=>!String(r.outcome||'').startsWith('SHARED_CHECKLIST_V1:')),limited:rows.length===1000,checklistEvents:await checklistEvents({env,fetcher,userId:user.id})};
}
