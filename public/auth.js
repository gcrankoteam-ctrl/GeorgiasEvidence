function reminderParams(params){
 if(params.get('view')!=='shift')return '';
 const date=params.get('date')||'',worker=(params.get('worker')||'').trim(),minutes=Number(params.get('minutes'));
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!worker||worker.length>100)return '';
 const result=new URLSearchParams({view:'shift',date,worker});
 if(Number.isInteger(minutes)&&minutes>0&&minutes<=1440)result.set('minutes',String(minutes));
 return '?'+result;
}
const key='georgia-support-session';
function sessionStore(){
 try{
  const stored=localStorage.getItem(key);
  if(stored!==null)return localStorage;
  const legacy=sessionStorage,old=legacy.getItem(key);
  if(old!==null){localStorage.setItem(key,old);legacy.removeItem(key);}
  return localStorage;
 }catch{return sessionStorage;}
}
let config;
// Preserve only a valid note row through sign-in. Never accept a redirect URL.
export function noteDestination(search=location.search){
 const params=new URLSearchParams(search);
 const shift=reminderParams(params);if(shift)return '/app.html'+shift+'#submit';
 if(params.get('view')==='my-day')return '/app.html?view=my-day#personal';
 if(params.get('view')==='personal')return '/app.html#personal';
 if(params.get('view')==='support')return '/app.html#support';
 const row=Number(params.get('noteRow'));
 const suffix=Number.isSafeInteger(row)&&row>=2?'?noteRow='+row:'';
 return params.get('view')==='note'&&suffix?'/note.html'+suffix:'/app.html'+suffix;
}
export async function signedInDestination(search=location.search,probe=async()=>{
 const token=await accessToken();
 const result=await requestJSON('/api/rpc',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'SUPPORT_APP_personalAccess',args:[]})},'Account access');
 return result?.result?.allowed===true;
}){
 const destination=noteDestination(search);
 if(search||destination!=='/app.html')return destination;
 try{if(await probe())return '/app.html?view=my-day#personal';}catch{}
 return destination;
}
export function signInDestination(search=location.search){
 const params=new URLSearchParams(search);
 const shift=reminderParams(params);if(shift)return '/signin'+shift;
 if(params.get('view')==='my-day')return '/signin?view=my-day';
 if(params.get('view')==='personal'||location.hash==='#personal')return '/signin?view=personal';
 if(params.get('view')==='support')return '/signin?view=support';
 const row=Number(params.get('noteRow'));
 const suffix=Number.isSafeInteger(row)&&row>=2?'noteRow='+row:'';
 return '/signin'+(params.get('view')==='note'&&suffix?'?view=note&'+suffix:suffix?'?'+suffix:'');
}
async function requestJSON(url,options={},service='The sign-in service'){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const response=await fetch(url,{...options,signal:controller.signal});
  if(!response.ok){
   const message=response.status===429?'Too many sign-in requests. Wait a minute and try again.':response.status>=500?service+' is temporarily unavailable. Try again shortly.':response.status===400||response.status===401?'Sign-in failed. Check your email and password.':service+' could not complete the request. Try again shortly.';
   const error=Error(message);error.status=response.status;throw error;
  }
  try{return await response.json();}catch{throw Error(service+' returned an unreadable response. Try again shortly.');}
 }catch(error){
  if(controller.signal.aborted)throw Error(service+' took too long to respond. Try again shortly.');
  if(error instanceof TypeError)throw Error('Could not connect to the sign-in service. Check your connection and try again.');
  throw error;
 }finally{clearTimeout(timer);}
}
async function settings(){if(!config){const result=await requestJSON('/api/config',{},'The app connection');if(!result||typeof result.url!=='string'||!result.url.startsWith('https://')||typeof result.key!=='string'||!result.key)throw Error('Sign-in has not been configured correctly.');config=result;}return config;}
export function session(){try{return JSON.parse(sessionStore().getItem(key)||'null');}catch{return null;}}
function save(value){sessionStore().setItem(key,JSON.stringify(value));}
function saveSession(result){if(!result||typeof result.access_token!=='string'||!result.access_token||typeof result.refresh_token!=='string'||!result.refresh_token||!Number.isFinite(result.expires_in)||result.expires_in<=0)throw Error('The sign-in service did not confirm a session. Try again shortly.');save({...result,expires_at:Date.now()+result.expires_in*1000});return result.access_token;}
export async function signIn(email,password){const c=await settings();const result=await requestJSON(c.url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:c.key,'Content-Type':'application/json'},body:JSON.stringify({email,password})});saveSession(result);}
let refreshing;
export async function accessToken(){const s=session();if(!s)throw Error('Please sign in.');if(s.expires_at>Date.now()+60000)return s.access_token;if(!refreshing)refreshing=(async()=>{const c=await settings();let fresh;try{fresh=await requestJSON(c.url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:c.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:s.refresh_token})});}catch(error){if(error.status===400||error.status===401){sessionStore().removeItem(key);throw Error('Your session expired. Sign in again.');}throw error;}return saveSession(fresh);})().finally(()=>{refreshing=null;});return refreshing;}
export async function signOut(){const s=session();sessionStore().removeItem(key);try{const c=await settings();if(s)await fetch(c.url+'/auth/v1/logout',{method:'POST',headers:{apikey:c.key,Authorization:'Bearer '+s.access_token},signal:AbortSignal.timeout(10000)});}finally{location.replace('/');}}
