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
     return body.result;
   })()]);}finally{clearTimeout(timer);}
 }
 function runner(success,failure){return new Proxy({}, {get(_,name){
   if(name==='withSuccessHandler')return fn=>runner(fn,failure);
   if(name==='withFailureHandler')return fn=>runner(success,fn);
   return (...args)=>{request(String(name),args).then(result=>{if(success)success(result);}).catch(error=>{if(failure)failure(error);else if(window.SUPPORT_APP_showError)window.SUPPORT_APP_showError(error.message);});};
 }});}
 window.google={script:{run:runner(),url:{getLocation(callback){callback({parameter:Object.fromEntries(new URLSearchParams(location.search))});}}}};
 auth.then(a=>{if(!a.session())location.replace(a.signInDestination());});
 document.addEventListener('DOMContentLoaded',()=>{const button=document.createElement('button');button.className='button secondary';button.textContent='Sign out';button.addEventListener('click',()=>auth.then(a=>a.signOut()));document.querySelector('.topbar')?.append(button);});
})();
