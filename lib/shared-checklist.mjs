import '../public/checklist-model.js';
const model=globalThis.SupportChecklistModel;
const prefix='SHARED_CHECKLIST_V1:';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Melbourne'}).format(new Date());
export const sharedChecklistDate=today;
const urlFor=env=>env.SUPABASE_URL+'/rest/v1/support_personal_records';
const headersFor=env=>({apikey:env.SUPABASE_CACHE_KEY,Authorization:'Bearer '+env.SUPABASE_CACHE_KEY,'Content-Type':'application/json'});
const checkConfigured=env=>{if(!env.SUPABASE_CACHE_KEY)throw Error('Checklist storage unavailable.');};
async function request(fetcher,url,options){const res=await fetcher(url,{...options,signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('Checklist storage unavailable.');return res.json();}
export function checklistEvent(record){try{if(!record.outcome?.startsWith(prefix))return null;const x=JSON.parse(record.outcome.slice(prefix.length));return typeof x.text==='string'&&x.text.length<=500&&typeof x.done==='boolean'?{date:record.record_date,text:x.text,done:x.done,...(x.added===true?{added:true}:{}),updated_at:record.updated_at}:null;}catch{return null;}}
export async function checklistEvents({env,fetcher,userId}){
 checkConfigured(env);if(!uuid.test(userId))throw Error('Invalid account.');
 const rows=await request(fetcher,urlFor(env)+'?user_id=eq.'+userId+'&kind=eq.evidence&outcome=like.SHARED%5C_CHECKLIST%5C_V1:*&select=record_date,outcome,updated_at&order=record_date.desc,updated_at.desc&limit=1000',{headers:headersFor(env)});
 if(!Array.isArray(rows))throw Error('Checklist read failed.');return rows.map(checklistEvent).filter(Boolean);
}
async function taskId(ownerId,date,key){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode([ownerId,date,key].join('\n')))).slice(0,16);bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}
export async function workerChecklist({args,env,fetcher,change=false,add=false,dateNow=today()}){
 const [date,input,done=false]=args;
 const text=add&&typeof input==='string'?input.trim().replace(/\s+/g,' '):input;
 if(add&&(typeof input!=='string'||input.length>240||!text||/[\x00-\x1f]/.test(input)))throw Error('Enter one task of up to 240 characters.');
 if(date!==dateNow||args.length!==(add?2:change?3:1)||change&&(typeof text!=='string'||text.length>500||!model.key(text)||typeof done!=='boolean'))throw Error('Only today’s existing tasks can be changed.');
 checkConfigured(env);const headers=headersFor(env),path=urlFor(env);
 // Only the owner may create My Day entries through the existing private API.
 // Require one unique, confirmed account and fail closed on ambiguous records;
 // never return the underlying rows.
 const records=await request(fetcher,path+'?kind=eq.evidence&outcome=like.MY%5C_DAY%5C_V1:*&record_date=lte.'+date+'&select=id,user_id,kind,record_date,outcome,updated_at&order=record_date.desc,updated_at.desc,id.asc&limit=1000',{headers});
 if(!Array.isArray(records))throw Error('Checklist read failed.');
 const identities=[...new Set(records.map(r=>r.user_id))];
 if(identities.length>1)throw Error('Checklist account unavailable.');
 const ownerId=identities[0];
 if(!ownerId){if(change||add)throw Error('Checklist account unavailable.');return {date,tasks:[]};}
 if(!uuid.test(ownerId))throw Error('Checklist account unavailable.');
 const account=await request(fetcher,env.SUPABASE_URL+'/auth/v1/admin/users/'+ownerId,{headers});
 if(account.id!==ownerId||!account.email_confirmed_at)throw Error('Checklist account unavailable.');
 const own=records.filter(r=>r.user_id===ownerId),current=model.parse(own.find(r=>r.record_date===date)||{})||{date,choices:{},notes:{}};
 let events=await checklistEvents({env,fetcher,userId:ownerId});
 let tasks=model.derive(current,own,events);
 if(change||add){
  const existing=tasks.find(t=>model.key(t.text)===model.key(text));
  if(add&&existing)throw Error('Task already on the list.');
  const task=add?{text}:existing;if(!task)throw Error('This task is no longer on today’s list. Refresh it.');
  const id=await taskId(ownerId,date,model.key(task.text)),updated_at=new Date().toISOString();
  const added=add||events.some(e=>e.date===date&&e.added&&model.key(e.text)===model.key(text));
  const payload={id,user_id:ownerId,kind:'evidence',status:'done',title:'Shared checklist update',record_date:date,due_date:null,notes:'',outcome:prefix+JSON.stringify({text:task.text,done,...(added?{added:true}:{})}),link:'',amount_cents:null,direction:null,effectiveness:null,updated_at};
  const saved=await request(fetcher,path+'?on_conflict=user_id,id&select=id,record_date,outcome,updated_at',{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify(payload)});
  if(!Array.isArray(saved)||saved.length!==1||saved[0].id!==id||!checklistEvent(saved[0]))throw Error('Task update was not confirmed.');
  events=await checklistEvents({env,fetcher,userId:ownerId});tasks=model.derive(current,own,events);
 }
 return {date,tasks:tasks.map(({text,done})=>({text,done}))};
}

// Reuse the existing RPC's approved-account check, rather than duplicating
// account identifiers or allowing private My Day requests from workers.
export async function sharedChecklistResponse(req,env,apiHandler,fetcher=fetch){
 if(req.method!=='POST'||new URL(req.url).pathname!=='/api/rpc')return null;
 let input;try{const text=await req.clone().text();if(text.length>150000)return null;input=JSON.parse(text);}catch{return null;}
 if(!['SUPPORT_APP_shiftChecklist','SUPPORT_APP_shiftChecklistChange','SUPPORT_APP_shiftChecklistAdd'].includes(input?.action))return null;
 const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
 if(req.headers.get('Origin')!==new URL(req.url).origin)return json({error:'Request origin rejected.'},403);
 const probe=new Request(req,{body:JSON.stringify({action:'SUPPORT_APP_personalAccess',args:[]})});
 const gate=await apiHandler(probe,env);if(!gate.ok)return gate;
 const permission=await gate.json();if(typeof permission?.result?.allowed!=='boolean')return json({error:'Approved account required.'},403);
 const change=input.action.endsWith('Change'),add=input.action.endsWith('Add');
 if(!Array.isArray(input.args)||input.args[0]!==today()||input.args.length!==(add?2:change?3:1))return json({error:'The shared checklist is only available for today.'},400);
 try{return json({result:await workerChecklist({args:input.args,env,fetcher,change,add})});}
 catch(error){return json({error:String(error.message||'The checklist could not be updated.')},502);}
}
