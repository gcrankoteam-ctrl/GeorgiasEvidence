(function(){
 const auth=import('/auth.js');
 async function request(action,args){
   const controller=new AbortController();
   let timer;
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('The connection timed out. The save may have completed. Refresh the calendar before retrying.'));},75000);});
   try{return await Promise.race([timeout,(async()=>{
     const a=await auth;
     if(!a.session()){location.replace(a.signInDestination());throw Error('Please sign in.');}
     const token=await a.accessToken();
     if(controller.signal.aborted)throw Error('The connection timed out. Refresh before retrying a save.');
     const response=await fetch('/api/rpc',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,args}),signal:controller.signal});
     let body;
     try{body=await response.json();}catch{throw Error('The server did not confirm the request. Refresh the calendar before retrying a save.');}
     if(!response.ok)throw Error(body.error||'The request could not be confirmed.');
     if(!body||!Object.prototype.hasOwnProperty.call(body,'result'))throw Error('The server did not confirm the request. Refresh the calendar before retrying a save.');
     return body;
   })()]);}finally{clearTimeout(timer);}
 }
 async function requestWithBusyRetry(action,args) {
   for(let attempt=0;;attempt++) {
     try { return await request(action,args); }
     catch(error) {
       if(action!=='SUPPORT_APP_data'||!String(error.message).startsWith('SUPPORT_MONTH_BUSY:')||attempt>=2)throw error;
       const label=document.getElementById('connection');
       if(label)label.textContent='Spreadsheet busy. Retrying.';
       await new Promise(resolve=>setTimeout(resolve,3000*(attempt+1)));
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
