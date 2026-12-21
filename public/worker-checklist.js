// The checklist is separate from the shift-note answers and saves immediately.
(function(){
 const localToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Melbourne'}).format(new Date());
 let host=null,lastDate=null,serial=0,busy=false,loadedAt=0,active=false;
 // Use the existing authenticated bridge. Its auth module is scoped inside
 // bridge.js, not a global variable available to the worker form.
 function call(action,args){return new Promise((resolve,reject)=>{
  const runner=window.google?.script?.run;
  if(!runner){reject(Error('Sign in to load today’s tasks.'));return;}
  try{runner.withSuccessHandler(resolve).withFailureHandler(error=>reject(Error(error?.message||'Could not load the checklist.')))[action](...args);}catch(error){reject(error);}
 });}
 function paint(result){if(!host||result?.date!==lastDate||!Array.isArray(result.tasks))return;const list=host.querySelector('[data-shift-checklist-items]'),status=host.querySelector('[data-shift-checklist-status]');list.replaceChildren();for(const task of result.tasks){const label=document.createElement('label');label.style.cssText='display:flex;align-items:flex-start;gap:10px;padding:7px 0;cursor:pointer';const check=document.createElement('input');check.type='checkbox';check.checked=task.done===true;check.style.cssText='width:20px;height:20px;flex:none';check.addEventListener('input',event=>event.stopPropagation());check.addEventListener('change',async event=>{event.stopPropagation();
  const selected=check.checked,date=lastDate,ticket=++serial;busy=true;for(const input of list.querySelectorAll('input'))input.disabled=true;status.textContent='Saving…';
  try{const updated=await call('SUPPORT_APP_shiftChecklistChange',[date,task.text,selected]);if(ticket!==serial||lastDate!==date)return;paint(updated);status.textContent='Saved to Georgia’s list.';}
  catch(e){if(ticket!==serial||date!==lastDate)return;check.checked=!selected;status.textContent=e.message;for(const input of list.querySelectorAll('input'))input.disabled=false;}
  finally{if(ticket===serial)busy=false;}
 });const text=document.createElement('span');text.textContent=task.text;label.append(check,text);list.append(label);}status.textContent=result.tasks.length?'Unticked tasks carry over to tomorrow.':'No saved tasks for today.';loadedAt=Date.now();}
 async function load(force=false){if(!host||busy||!active||(!force&&Date.now()-loadedAt<30000))return;const date=lastDate,ticket=++serial,status=host.querySelector('[data-shift-checklist-status]');busy=true;if(!loadedAt)status.textContent='Loading today’s tasks…';try{const result=await call('SUPPORT_APP_shiftChecklist',[date]);if(ticket===serial&&lastDate===date)paint(result);}catch(e){if(ticket===serial&&lastDate===date)status.textContent=e.message;}finally{if(ticket===serial)busy=false;}}
 function compose(section){
  const row=document.createElement('div');
  row.dataset.taskCompose='';
  row.innerHTML='<input type="text" aria-label="New shared task" placeholder="Add a task" maxlength="240" autocomplete="off" enterkeyhint="done" style="flex:1 1 160px;min-width:0;margin:0"><button type="button" class="button primary">Add task</button>';
  row.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0';
  section.querySelector('[data-shift-checklist-items]').after(row);
  const input=row.querySelector('input'),button=row.querySelector('button'),status=section.querySelector('[data-shift-checklist-status]');
  for(const type of ['input','change'])input.addEventListener(type,e=>e.stopPropagation());
  input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.stopPropagation();if(!e.isComposing){e.preventDefault();button.click();}}});
  button.onclick=async()=>{
   const text=input.value.trim();
   if(!text){input.focus();return;}
   if(!active||section!==host||lastDate!==localToday())return;
   if(busy){status.textContent='Please wait for the list to finish saving or loading, then try again.';return;}
   const date=lastDate,ticket=++serial;
   busy=true;button.disabled=input.disabled=true;
   for(const box of section.querySelectorAll('input[type=checkbox]'))box.disabled=true;
   status.textContent='Adding task…';
   try{
    const result=await call('SUPPORT_APP_shiftChecklistAdd',[date,text]);
    if(ticket!==serial)return;
    if(result?.date!==date||!result.tasks?.some(t=>t.text===text.replace(/\\s+/g,' ')))throw Error('Task not confirmed. Refresh tasks to check.');
    paint(result);input.value='';status.textContent='Added to Georgia’s list.';
   }catch(e){if(ticket===serial)status.textContent=e.message;}
   finally{if(ticket===serial){busy=false;button.disabled=input.disabled=false;for(const box of section.querySelectorAll('input[type=checkbox]'))box.disabled=false;input.focus({preventScroll:true});}}
  };
 }
 function sync(){
  const form=document.getElementById('note-form');
  if(!form){if(host){serial++;busy=false;host=null;lastDate=null;active=false;}return;}
  const date=String(form.elements.namedItem('date')?.value||'');
  const example=typeof exampleMode!=='undefined'&&exampleMode;
  const allowed=!example&&date===localToday();
  if(!host||!form.contains(host)){
   host=document.createElement('section');host.id='shared-shift-checklist';host.className='panel';host.style.cssText='padding:16px;margin:12px 0;border:1px solid #bdcdd1;border-radius:8px;background:#f4f9f9';
   host.innerHTML='<h2 style="margin:0 0 8px">Today’s to do list</h2><div data-shift-checklist-items></div><p class="note-form-help" data-shift-checklist-status role="status"></p><button type="button" data-shift-checklist-refresh class="button secondary">Refresh tasks</button>';
   host.querySelector('button').onclick=()=>load(true);compose(host);
   // Place the checklist immediately below the shift name, date and hours.
   // On other steps the usual wizard hides this first-step section.
   const basics=form.querySelector('[data-step="0"] .form-grid');
   const progress=form.querySelector('.wizard-progress');
   if(basics)basics.after(host);else if(progress)progress.after(host);else form.prepend(host);
   lastDate=null;active=false;
  }
  if(date!==lastDate||allowed!==active){
   serial++;busy=false;lastDate=date;loadedAt=0;active=allowed;
   host.querySelector('[data-shift-checklist-items]').replaceChildren();
   host.querySelector('[data-shift-checklist-refresh]').hidden=!active;
   const row=host.querySelector('[data-task-compose]');
   row.style.display=active?'flex':'none';row.querySelector('input').value='';row.querySelector('input').disabled=row.querySelector('button').disabled=!active;
   const status=host.querySelector('[data-shift-checklist-status]');
   if(active)load(true);else status.textContent=example?'The live list is available after signing in.':'Select today’s shift date to see and update the shared list.';
  }
 }
 const ready=()=>{new MutationObserver(sync).observe(document.body,{childList:true,subtree:true});for(const event of ['input','change'])document.addEventListener(event,e=>{if(e.target.matches('#note-form [name="date"]'))sync();});setInterval(()=>{sync();load();},30000);window.addEventListener('focus',()=>{sync();load(true);});sync();};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();
