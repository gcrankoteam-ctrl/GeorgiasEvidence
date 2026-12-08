(function(){
 const auth=import('/auth.js');
 // A confirmed claim needs the same live workbook read as the Refresh button.
 // Scope the bypass to the dashboard request started synchronously by refresh.
 let refreshingClaims=false;
 window.refreshSavedClaims=function(token){
   if(!token||token!==financeToken||exampleMode||!['finances','invoicehistory'].includes(view))return;
   refreshingClaims=true;
   try{window.refresh(true,true);}finally{refreshingClaims=false;}
 };
 let freshFinanceUntil=0;
 document.addEventListener('click',event=>{
   if(event.target?.closest?.('#refresh')&&['#finances','#invoicehistory'].includes(location.hash))freshFinanceUntil=Date.now()+2000;
 },true);
 async function request(action,args,fresh=false){
   const controller=new AbortController();
   let timer;
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('The connection timed out. The save may have completed. Refresh the calendar before retrying.'));},75000);});
   try{return await Promise.race([timeout,(async()=>{
     const a=await auth;
     if(!a.session()){location.replace(a.signInDestination());throw Error('Please sign in.');}
     const token=await a.accessToken();
     if(controller.signal.aborted)throw Error('The connection timed out. Refresh before retrying a save.');
     const response=await fetch('/api/rpc',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(fresh?{action,args,fresh:true}:{action,args}),signal:controller.signal});
     if (response.status === 401) {
       const banner = document.getElementById('connection');
       if (banner) {
         const link = document.createElement('a');
         link.href = a.signInDestination();
         link.textContent = 'Sign in again';
         banner.replaceChildren(link);
       }
     }
     let body;
     try{body=await response.json();}catch{throw Error('The server did not confirm the request. Refresh the calendar before retrying a save.');}
     if (!response.ok) {
       const error = new Error(body.error || 'The request could not be confirmed.');
       error.status = response.status;
       const retryAfter = response.headers.get('Retry-After');
       if (retryAfter !== null) {
         error.retryAfterMs = /^\d+$/.test(retryAfter)
           ? Number(retryAfter) * 1000
           : Date.parse(retryAfter) - Date.now();
       }
       throw error;
     }
     if(!body||!Object.prototype.hasOwnProperty.call(body,'result'))throw Error('The server did not confirm the request. Refresh the calendar before retrying a save.');
     return body;
   })()]);}finally{clearTimeout(timer);}
 }
 async function requestWithBusyRetry(action,args) {
   const reads = ['SUPPORT_APP_data','SUPPORT_APP_calendarMonth','SUPPORT_APP_journal','SUPPORT_APP_submitInit'];
   const fresh=action==='SUPPORT_APP_data'&&!!args[0]&&(refreshingClaims||Date.now()<freshFinanceUntil);
   if(fresh)freshFinanceUntil=0;
   for(let attempt=0;;attempt++) {
     try { return await request(action,args,fresh); }
     catch(error) {
       const busy = String(error.message).startsWith('SUPPORT_MONTH_BUSY:');
       if (!reads.includes(action) || attempt >= 2 || !(busy || [429,503].includes(error.status))) throw error;
       const delay = Math.max(3000 * 2 ** attempt, error.retryAfterMs || 0);
       if (delay > 15000) throw error;
       const label=document.getElementById('connection');
       if(label)label.textContent='Retrying connection.';
       await new Promise(resolve=>setTimeout(resolve,delay + Math.random() * 500));
     }
   }
 }
 function runner(success,failure){return new Proxy({}, {get(_,name){
   if(name==='withSuccessHandler')return fn=>runner(fn,failure);
   if(name==='withFailureHandler')return fn=>runner(success,fn);
   return (...args)=>{requestWithBusyRetry(String(name),args).then(body=>{
     if(success)success(body.result);
     if(name==='SUPPORT_APP_data' && ['Supabase cache','Google Sheets'].includes(body.dashboardSource)){
       const label=document.getElementById('connection');
       if(label)label.textContent='Connected · '+body.dashboardSource+(body.cacheNote?' · '+body.cacheNote:'');
     }
   }).catch(error=>{if(failure)failure(error);else if(window.SUPPORT_APP_showError)window.SUPPORT_APP_showError(error.message);
     if(name==='SUPPORT_APP_data'){
       const label=document.getElementById('connection');
       if(label && /failed/i.test(label.textContent)){
         const message=String(error.message||'Could not load records.');
         label.textContent=message.startsWith('SUPPORT_MONTH_BUSY:')?'Spreadsheet still busy. Try Refresh.':message;
       }
     }});};
 }});}
 window.google={script:{run:runner(),url:{getLocation(callback){callback({parameter:Object.fromEntries(new URLSearchParams(location.search))});}}}};
 auth.then(a=>{if(!a.session())location.replace(a.signInDestination());});
 document.addEventListener('DOMContentLoaded',()=>{const button=document.createElement('button');button.className='button secondary';button.textContent='Sign out';button.addEventListener('click',()=>auth.then(a=>a.signOut()));document.querySelector('.topbar')?.append(button);});
})();
