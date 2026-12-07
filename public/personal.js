(function(){
  'use strict';
  const groups={finance:'Personal finances',evidence:'Evidence',goal:'Goals',risk:'Risks',appointment:'Appointment outcomes',admin:'Admin and reminders'};
  const descriptions={
    finance:'Personal expenses and income, separate from NDIS claims.',
    evidence:'Your own observations and links to supporting documents.',
    goal:'What matters to you, what helps and what has changed.',
    risk:'What might happen, what has happened and what support reduces the risk.',
    appointment:'Record what you hoped an appointment would help with and whether it actually helped.',
    admin:'Things to organise, follow up or remember.'
  };
  const effects={unknown:'Too early to tell',helpful:'Helpful',partly:'Partly helpful',not_helpful:'Not helpful',worse:'Made things harder'};
  const statuses={open:'Open',ongoing:'Ongoing',waiting:'Waiting',done:'Completed',review:'Needs review'};
  const prompts={
    finance:['What was this expense or income for?','Payment details or outcome'],
    evidence:['What happened and what support was needed?','What does this demonstrate?'],
    goal:['What is the goal and what support is needed?','Progress, barriers or changes over time'],
    risk:['What is the risk and when does it arise?','Impact, protective support and outstanding gaps'],
    appointment:['Purpose, what happened and what was agreed','What changed, what did not, and what follow up is needed?'],
    admin:['Details','Outcome or next step']
  };
  const auth=import('/auth.js');
  const today=()=>melbourneToday();
  const safe=s=>esc(s);
  const money=n=>(n/100).toLocaleString('en-AU',{style:'currency',currency:'AUD'});
  const formatDate=s=>s?new Date(s+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'Australia/Melbourne'}):'';
  let rows=[],tab='overview',month='',search='',allowed=false,loaded=false,loading=false,error='',limited=false,form=null,dirty=false,saving=false,version=0;
  async function rpc(action,args=[]){
    const a=await auth;
    if(!a.session())throw Error('Sign in to see your private area.');
    const token=await a.accessToken();
    const res=await fetch('/api/rpc',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'SUPPORT_APP_personal'+action,args}),signal:AbortSignal.timeout(20000)});
    const body=await res.json();
    if(!res.ok){const e=Error(body.error||'Connection failed.');e.status=res.status;throw e;}
    return body.result;
  }
  const style=document.createElement('style');
  style.textContent=`
    #personal-space {display:grid;gap:18px;max-width:1300px;margin:0 auto}
    #personal-space .personal-nav {display:flex;gap:7px;flex-wrap:wrap}
    #personal-space .personal-nav button {border:1px solid #bad2d4;background:white;color:#245e64;border-radius:12px;padding:10px 13px;min-height:44px;font:inherit;cursor:pointer}
    #personal-space .personal-nav button[aria-current=true]{background:#245e64;color:white;border-color:#245e64}
    #personal-space .personal-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}
    #personal-space .personal-card {display:flex;flex-direction:column;gap:8px;border:1px solid #cfddda;border-radius:15px;background:#fff;padding:17px;min-width:0;color:#24484c}
    #personal-space .personal-card h2,#personal-space .personal-card h3 {margin:0;color:#24484c;font-size:17px}
    #personal-space .personal-card p {margin:0;line-height:1.5;overflow-wrap:anywhere;white-space:pre-wrap}
    #personal-space .personal-card .personal-number{font-size:28px;color:#21676d;font-weight:650}
    #personal-space .personal-actions {display:flex;flex-wrap:wrap;align-items:center;gap:9px}
    #personal-space .personal-action {font:inherit;color:#21676d;background:white;border:1px solid #a9c7c9;border-radius:9px;padding:9px 14px;min-height:44px;cursor:pointer;text-decoration:none}
    #personal-space .personal-action.primary{background:#21676d;color:#fff;border-color:#21676d}
    #personal-space .personal-meta {font-size:13px;color:#536e70;line-height:1.5}
    #personal-space .personal-status{font-size:12px;background:#eaf2f1;color:#315c61;border-radius:7px;padding:3px 8px;align-self:start}
    #personal-space .personal-status.overdue{background:#f6e7dc;color:#85441e}
    #personal-space .personal-records{display:grid;gap:10px}
    #personal-space .personal-row {display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
    #personal-space .personal-form {display:grid;gap:14px}
    #personal-space .personal-form label {display:grid;gap:5px;color:#31575b;font-weight:600;min-width:0}
    #personal-space input,#personal-space select,#personal-space textarea{box-sizing:border-box;width:100%;min-width:0;border:1px solid #b9cdd0;border-radius:8px;background:white;color:#20383c;padding:10px;font:inherit;min-height:44px}
    #personal-space textarea{resize:vertical;min-height:100px}
    #personal-space .personal-alert{padding:12px;background:#fff3e6;border:1px solid #e7c5a4;border-radius:9px;color:#763f20}
    #personal-space .personal-card button:disabled,#personal-space .personal-action:disabled {opacity:.6;cursor:wait}
    #personal-space details summary{cursor:pointer;margin-top:3px}
    @media(max-width:600px){#personal-space{gap:12px}#personal-space .personal-card{padding:13px}#personal-space .personal-nav button{flex:1 1 auto}}
  `;
  document.head.append(style);
  function menu(){
    const nav=document.getElementById('nav');if(!nav||nav.querySelector('[data-view=personal]'))return;
    const a=document.createElement('a');a.className='shell-nav-link';a.href='#personal';a.dataset.view='personal';a.setAttribute('aria-label','My space');a.title='My space';
    a.innerHTML='<span class="shell-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3M15.5 16.5l2 2 4-4"/></svg></span><span class="nav-label">My space</span>';
    nav.append(a);window.nav();
  }
  function wipe(){version++;rows=[];loaded=false;loading=false;error='';limited=false;form=null;dirty=false;saving=false;search='';tab='overview';month='';}
  const previousGo=window.go;
  window.go=function(dest){
    if(view==='personal'&&dest!=='personal'){
      if(saving)return;
      if(dirty&&!confirm('Leave this unsaved private record?'))return;
      previousGo.apply(this,arguments);
      if(view!=='personal')wipe();
      return;
    }
    return previousGo.apply(this,arguments);
  };
  window.addEventListener('pagehide',()=>{if(view==='personal'){content.replaceChildren();wipe();}});
  window.addEventListener('pageshow',event=>{if(event.persisted&&view==='personal'){allowed=false;window.renderPersonal();}});
  window.addEventListener('storage',event=>{if(event.key==='georgia-support-session'||event.key===null){allowed=false;document.querySelector('#nav [data-view=personal]')?.remove();if(view==='personal'){content.replaceChildren();wipe();window.renderPersonal();}}});
  window.addEventListener('beforeunload',event=>{if(view==='personal'&&(dirty||saving)){event.preventDefault();event.returnValue='';}});
  async function refresh(){
    if(view!=='personal'||loading||saving||form)return;
    const request=++version;loading=true;error='';draw();
    try{
      const account=await rpc('Access');if(request!==version||view!=='personal')return;
      allowed=account.allowed===true;if(!allowed)throw Error('This area is private.');
      menu();
      const result=await rpc('List');if(request!==version||view!=='personal')return;
      rows=Array.isArray(result.records)?result.records:[];limited=result.limited===true;loaded=true;
    }catch(e){if(request!==version||view!=='personal')return;error=e.message;if([401,403].includes(e.status)){allowed=false;rows=[];loaded=false;document.querySelector('#nav [data-view=personal]')?.remove();}}
    finally{if(request===version&&view==='personal'){loading=false;draw();}}
  }
  const originalRefresh=window.refresh;
  window.refresh=function(){if(view==='personal')return refresh();return originalRefresh.apply(this,arguments);};
  window.renderPersonal=function(){
    if(view!=='personal')return;
    if(!document.getElementById('personal-space')){content.innerHTML='<div id="personal-space"></div>';draw();}
    if(!loaded&&!loading&&!error)refresh();
  };
  const button=(label,attrs='',primary=false)=>'<button type="button" class="personal-action'+(primary?' primary':'')+'" '+attrs+'>'+safe(label)+'</button>';
  const cards=items=>'<div class="personal-grid">'+items.join('')+'</div>';
  const card=(title,body)=>'<section class="personal-card"><h2>'+safe(title)+'</h2>'+body+'</section>';
  const status=r=>'<span class="personal-status'+(r.status!=='done'&&r.due_date&&r.due_date<today()?' overdue':'')+'">'+safe(statuses[r.status]||r.status)+'</span>';
  const isOpen=r=>r.status!=='done';
  function recordMarkup(r){
    const notes=r.notes||'',outcome=r.outcome||'';
    return '<article class="personal-card"><div class="personal-row"><div><div class="personal-meta">'+safe(groups[r.kind])+' · '+safe(formatDate(r.record_date))+'</div><h3>'+safe(r.title)+'</h3></div>'+status(r)+'</div>'+
      (r.kind==='finance'?'<div class="personal-number">'+safe((r.direction==='expense'?'-':'')+money(r.amount_cents))+'</div>':'')+
      (r.kind==='appointment'?'<div class="personal-meta">Your assessment: '+safe(effects[r.effectiveness]||effects.unknown)+'</div>':'')+
      (r.due_date?'<div class="personal-meta">Follow up '+safe(formatDate(r.due_date))+'</div>':'')+
      (notes||outcome?'<details><summary>Details</summary>'+(notes?'<p>'+safe(notes)+'</p>':'')+(outcome?'<p><strong>'+safe(prompts[r.kind]?.[1]||'Outcome')+'</strong></p><p>'+safe(outcome)+'</p>':'')+'</details>':'')+
      '<div class="personal-actions">'+button('Edit','data-edit="'+safe(r.id)+'"')+(/^https:\/\//i.test(r.link||'')?'<a class="personal-action" href="'+safe(r.link)+'" target="_blank" rel="noopener noreferrer">Open document</a>':'')+'</div></article>';
  }
  function list(items,empty='Nothing recorded yet.'){
    return '<div class="personal-records">'+(items.length?items.map(recordMarkup).join(''):'<p class="personal-meta">'+safe(empty)+'</p>')+'</div>';
  }
  function main(){
    const income=rows.filter(r=>r.kind==='finance'&&r.status==='done'&&r.record_date.startsWith(month||today().slice(0,7))&&r.direction==='income').reduce((s,r)=>s+r.amount_cents,0);
    const expenses=rows.filter(r=>r.kind==='finance'&&r.status==='done'&&r.record_date.startsWith(month||today().slice(0,7))&&r.direction==='expense').reduce((s,r)=>s+r.amount_cents,0);
    const follow=rows.filter(r=>isOpen(r)&&r.due_date).sort((a,b)=>a.due_date.localeCompare(b.due_date));
    if(tab==='overview')return cards([
      card('Personal finances','<div class="personal-meta">This month, completed records</div><div class="personal-number">'+safe(money(income-expenses))+'</div><p class="personal-meta">Income '+safe(money(income))+' · Expenses '+safe(money(expenses))+'</p>'+button('Personal finances','data-tab="finance"')),
      card('NDIS finances','<p>Claims, invoices, expected deposits and funding. Your existing finance password is still required.</p>'+button('Open NDIS finances','data-route="finances"')),
      card('Evidence and review','<p>'+rows.filter(r=>r.kind==='evidence').length+' private evidence records</p><div class="personal-actions">'+button('My evidence','data-tab="evidence"')+button('Shift notes and evidence','data-route="notes"')+'</div>'),
      card('Goals and risks','<p>'+rows.filter(r=>r.kind==='goal'&&isOpen(r)).length+' current goals · '+rows.filter(r=>r.kind==='risk'&&isOpen(r)).length+' open risks</p><div class="personal-actions">'+button('Goals','data-tab="goal"')+button('Risks','data-tab="risk"')+'</div>'),
      card('Appointments','<p>'+rows.filter(r=>r.kind==='appointment').length+' outcome records</p><div class="personal-actions">'+button('Appointment outcomes','data-tab="appointment"')+button('Calendar','data-route="calendar"')+'</div>'),
      card('Admin and reminders','<p>'+rows.filter(r=>r.kind==='admin'&&isOpen(r)).length+' unfinished items</p>'+button('Admin and reminders','data-tab="admin"'))
    ])+card('Upcoming and overdue follow ups',list(follow.slice(0,8),'No dated follow ups.'))+card('Recently recorded',list(rows.slice(0,5)));
    let items=rows.filter(r=>r.kind===tab&&(!search||[r.title,r.notes,r.outcome].join(' ').toLowerCase().includes(search.toLowerCase())));
    if(tab==='finance')items=items.filter(r=>r.record_date.startsWith(month||today().slice(0,7)));
    const related={finance:button('NDIS finances','data-route="finances"'),evidence:button('Search shift notes','data-route="notes"')+button('Support patterns','data-route="support"'),goal:button('Support and Funding','data-route="support"'),risk:button('Shift notes','data-route="notes"'),appointment:button('Calendar','data-route="calendar"'),admin:''};
    const appointmentSummary=tab==='appointment'?'<p class="personal-meta">'+Object.entries(effects).map(([key,label])=>safe(label)+' '+items.filter(r=>r.effectiveness===key).length).join(' · ')+'</p>':'';
    return card(groups[tab],'<p>'+safe(descriptions[tab])+'</p><div class="personal-actions">'+button('Add record','data-new="'+tab+'"',true)+related[tab]+'</div>'+
      (tab==='finance'?'<label>Month <input type="month" data-month value="'+safe(month||today().slice(0,7))+'"></label><p class="personal-meta">Completed income '+safe(money(income))+' · Completed expenses '+safe(money(expenses))+' · Net '+safe(money(income-expenses))+'</p>':'')+
      appointmentSummary+'<label>Search <input type="search" data-search value="'+safe(search)+'" placeholder="Find a record"></label>')+list(items);
  }
  function editMarkup(){
    const r=form;const field=(label,name,type='text',value='')=>'<label>'+safe(label)+'<input name="'+name+'" type="'+type+'" value="'+safe(value)+'" '+(name==='title'||name==='record_date'?'required':'')+'></label>';
    const area=(label,name,value)=>'<label>'+safe(label)+'<textarea name="'+name+'" maxlength="8000">'+safe(value)+'</textarea></label>';
    const opts=Object.entries(statuses).map(([v,l])=>'<option value="'+v+'" '+(r.status===v?'selected':'')+'>'+safe(r.kind==='finance'&&v==='done'?'Paid or received':l)+'</option>').join('');
    return card((rows.some(x=>x.id===r.id)?'Edit ':'Add ')+groups[r.kind].toLowerCase(),'<form class="personal-form" data-form>'+
      field('Title','title','text',r.title)+cards([field(r.kind==='appointment'?'Appointment date':'Record date','record_date','date',r.record_date),field('Follow up date, optional','due_date','date',r.due_date||'')])+
      '<label>Status<select name="status">'+opts+'</select></label>'+
      (r.kind==='appointment'?'<label>Your assessment of effectiveness<select name="effectiveness">'+Object.entries(effects).map(([v,l])=>'<option value="'+v+'" '+((r.effectiveness||'unknown')===v?'selected':'')+'>'+safe(l)+'</option>').join('')+'</select></label>':'')+
      (r.kind==='finance'?cards(['<label>Transaction type<select name="direction"><option value="expense" '+(r.direction==='expense'?'selected':'')+'>Expense</option><option value="income" '+(r.direction==='income'?'selected':'')+'>Income</option></select></label>','<label>Amount in AUD<input name="amount" type="number" min="0" max="10000000" step="0.01" required value="'+safe(r.amount_cents===null?'':(r.amount_cents/100).toFixed(2))+'"></label>']):'')+
      area(prompts[r.kind][0],'notes',r.notes)+area(prompts[r.kind][1],'outcome',r.outcome)+field('Document link, optional','link','url',r.link)+
      '<div class="personal-actions"><button type="submit" class="personal-action primary" '+(saving?'disabled':'')+'>'+(saving?'Saving…':'Save record')+'</button>'+button('Cancel','data-cancel '+(saving?'disabled':''))+(rows.some(x=>x.id===r.id)?button('Delete','data-delete '+(saving?'disabled':'')):'')+'</div></form>');
  }
  function draw(){
    const el=document.getElementById('personal-space');if(!el||view!=='personal')return;
    const notice=error?'<p role="alert" class="personal-alert">'+safe(error)+'</p>':'';
    if(!allowed){el.innerHTML=card('My space','<p>This area is only available to Georgia’s verified account.</p>'+notice+(loading?'<p role="status">Checking access…</p>':button('Try again','data-retry')));wire(el);return;}
    const navigation='<nav class="personal-nav" aria-label="My space sections">'+[['overview','Overview'],...Object.entries(groups)].map(([v,l])=>'<button type="button" data-tab="'+v+'" aria-current="'+(tab===v)+'" '+(form?'disabled':'')+'>'+safe(l)+'</button>').join('')+'</nav>';
    if(!loaded){el.innerHTML=card('My space','<p>Private records are separate from the support worker notes and communications.</p>'+notice+(loading?'<p role="status">Loading private records…</p>':button('Try again','data-retry')))+cards([card('NDIS finances',button('Open finances','data-route="finances"')),card('Existing evidence',button('Shift notes','data-route="notes"')),card('Appointments',button('Calendar','data-route="calendar"'))]);wire(el);return;}
    el.innerHTML='<p class="personal-meta">Only your verified account can access these records. These are not included in worker emails or shift notes.</p>'+navigation+notice+
      (limited?'<p role="status" class="personal-alert">Showing the newest 1,000 records. Totals may be incomplete.</p>':'')+
      (loading?'<p role="status">Refreshing…</p>':'')+(form?editMarkup():main());
    wire(el);
  }
  function capture(f){
    const d=Object.fromEntries(new FormData(f));Object.assign(form,d);
    if(form.kind==='finance')form.amount_cents=d.amount===''?null:Math.round(Number(d.amount)*100);
    delete form.amount;dirty=true;
  }
  function wire(el){
    el.onclick=event=>{
      const b=event.target.closest('button');if(!b||saving)return;const d=b.dataset;
      if(d.retry!==undefined){refresh();return;}
      if(d.route){go(d.route);return;}
      if(d.tab&&!form){tab=d.tab;search='';month='';error='';draw();return;}
      if(d.new){form={id:crypto.randomUUID(),kind:d.new,status:'open',title:'',record_date:today(),due_date:'',notes:'',outcome:'',link:'',amount_cents:null,direction:'expense',effectiveness:'unknown'};dirty=false;draw();el.querySelector('[name=title]')?.focus();return;}
      if(d.edit){form={...rows.find(r=>r.id===d.edit)};dirty=false;draw();return;}
      if(d.cancel!==undefined){if(dirty&&!confirm('Discard changes to this private record?'))return;form=null;dirty=false;error='';draw();return;}
      if(d.delete!==undefined&&confirm('Delete this private record permanently?'))remove();
    };
    el.querySelectorAll('form input,form select,form textarea').forEach(input=>{input.disabled=saving;});
    el.oninput=event=>{if(saving)return;const f=event.target.closest('form[data-form]');if(f)capture(f);};
    el.onchange=event=>{if(event.target.matches('[data-month]')){month=event.target.value;draw();}else if(event.target.matches('[data-search]')){search=event.target.value;draw();}else{const f=event.target.closest('form[data-form]');if(f)capture(f);}};
    el.onsubmit=event=>{if(!event.target.matches('form[data-form]'))return;event.preventDefault();capture(event.target);save();};
  }
  async function save(){
    if(saving||!form)return;const ticket=version;saving=true;error='';draw();
    try{
      const result=await rpc('Save',[form]);if(ticket!==version||view!=='personal')return;
      rows=[result.record,...rows.filter(r=>r.id!==result.record.id)].sort((a,b)=>b.record_date.localeCompare(a.record_date)||b.updated_at.localeCompare(a.updated_at));form=null;dirty=false;
    }catch(e){if(ticket===version&&view==='personal')error=e.message;}
    finally{if(ticket===version&&view==='personal'){saving=false;draw();}}
  }
  async function remove(){
    if(saving||!form)return;const ticket=version;saving=true;error='';draw();
    try{const result=await rpc('Delete',[form.id]);if(ticket!==version||view!=='personal')return;if(result.deleted!==true)throw Error('Deletion was not confirmed.');rows=rows.filter(r=>r.id!==form.id);form=null;dirty=false;}
    catch(e){if(ticket===version&&view==='personal')error=e.message;}
    finally{if(ticket===version&&view==='personal'){saving=false;draw();}}
  }
  rpc('Access').then(result=>{if(result.allowed===true){allowed=true;menu();if(view==='personal')window.renderPersonal();}}).catch(()=>{});
})();
