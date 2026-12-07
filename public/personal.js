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
  let rows=[],month='',filters={},ndisSummary=null,ndisLoading=false,ndisError='',ndisRequest=0,allowed=false,loaded=false,loading=false,error='',limited=false,form=null,dirty=false,saving=false,version=0;
  async function rpc(action,args=[]){
    const a=await auth;
    if(!a.session())throw Error('Sign in to see your private area.');
    const protectedAction=action!=='Access';
    const passwordSession=protectedAction?financeToken:'';
    if(protectedAction&&!passwordSession)throw Error('Unlock My space with your finance password.');
    const token=await a.accessToken();
    const res=await fetch('/api/rpc',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'SUPPORT_APP_personal'+action,args:protectedAction?[passwordSession,...args]:args}),signal:AbortSignal.timeout(20000)});
    const body=await res.json();
    if(!res.ok){
      if(protectedAction&&[401,403].includes(res.status)&&financeToken===passwordSession)lockFinanceSession();
      const e=Error(body.error||'Connection failed.');e.status=res.status;throw e;
    }
    if(protectedAction&&financeToken===passwordSession){financeLastKeepAliveAt=Date.now();resetFinanceTimeout();}
    return body.result;
  }
  const style=document.createElement('style');
  style.textContent=`
    #personal-space {display:grid;gap:18px;max-width:1300px;margin:0 auto}
    #personal-space .personal-nav {display:flex;gap:7px;flex-wrap:wrap}
    #personal-space .personal-nav button {border:1px solid #bad2d4;background:white;color:#245e64;border-radius:12px;padding:10px 13px;min-height:44px;font:inherit;cursor:pointer}
    #personal-space .personal-nav button:hover{background:#eaf2f1}
    #personal-space .personal-section{display:grid;gap:14px;scroll-margin-top:18px;border:1px solid #c5d7d7;border-radius:16px;background:#fff;padding:20px;min-width:0}
    #personal-space .personal-section>header{display:flex;align-items:flex-start;justify-content:space-between;gap:13px;flex-wrap:wrap}
    #personal-space .personal-section h2{margin:0;color:#24484c;font-size:21px}
    #personal-space .personal-section header p{margin:4px 0 0;color:#536e70;font-size:14px}
    #personal-space .personal-section .personal-records .personal-card{background:#f8fbfa;border-radius:11px}
    #personal-space .personal-section-tools{display:flex;gap:12px;align-items:end;flex-wrap:wrap}
    #personal-space .personal-section-tools label{display:grid;gap:4px;flex:1 1 180px;max-width:350px;font-size:13px;color:#536e70}
    #personal-space .personal-form fieldset{border:1px solid #c5d7d7;border-radius:12px;padding:15px;display:grid;gap:12px;min-width:0}
    #personal-space .personal-wizard-progress{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;list-style:none;margin:0;padding:0}
    #personal-space .personal-wizard-progress button{width:100%;height:100%;min-height:58px;border:1px solid #cfddda;border-radius:10px;background:#f6f9f8;font:inherit;font-size:13px;color:#536e70;padding:8px 5px;cursor:pointer}
    #personal-space .personal-wizard-progress button span{display:block;font-size:15px;font-weight:700;margin-bottom:4px}
    #personal-space .personal-wizard-progress button[aria-current=step]{background:#245e64;color:white;border-color:#245e64}
    #personal-space .personal-wizard-progress button[data-complete=true]{background:#e3efeb;color:#245e64}
    #personal-space .personal-choice-group{border:0;padding:0;display:grid;gap:8px}
    #personal-space .personal-choice-group legend{font-size:15px;padding:0}
    #personal-space .personal-chips{display:flex;flex-wrap:wrap;gap:7px}
    #personal-space .personal-chip{flex:0 1 auto;border:1px solid #c6d8d6;border-radius:9px;color:#31575b;background:#fff;padding:10px 13px;min-height:44px;font:inherit;font-size:14px;cursor:pointer}
    #personal-space .personal-chip[aria-pressed=true]{background:#d9ece7;border-color:#49827b;color:#164e4d;font-weight:650}
    #personal-space .personal-ratings{display:grid;gap:9px}
    #personal-space .personal-ratings .personal-choice-group{display:grid;grid-template-columns:minmax(100px,1fr) 2fr;gap:8px;align-items:center}
    #personal-space .personal-ratings .personal-choice-group legend{float:left}
    #personal-space .personal-ratings .personal-chips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
    #personal-space .personal-ratings .personal-chip{padding:9px 6px}
    #personal-space .personal-wizard-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap;border-top:1px solid #dce8e5;padding-top:12px}
    #personal-space .personal-wizard-foot .next{margin-left:auto}
    #personal-space .personal-review{display:grid;gap:7px}
    #personal-space .personal-review article{border:1px solid #cfddda;background:#f8fbfa;padding:11px 13px;border-radius:9px;overflow-wrap:anywhere}
    #personal-space .personal-review article p{white-space:pre-wrap;margin:5px 0 0;font-size:14px}
    @media(max-width:550px){#personal-space .personal-wizard-progress{grid-template-columns:repeat(3,minmax(0,1fr))}#personal-space .personal-ratings .personal-choice-group{grid-template-columns:1fr}#personal-space .personal-ratings .personal-choice-group legend{float:none}#personal-space .personal-wizard-foot .next{margin-left:0}}
    #personal-space .personal-form legend{color:#245e64;font-size:17px;font-weight:650;padding:0 7px}
    #personal-space .personal-form fieldset p{font-size:13px;color:#536e70;white-space:normal}
    #personal-space .personal-summary{padding:14px 16px;background:#edf5f3;border-radius:11px;display:flex;flex-wrap:wrap;gap:8px 22px;align-items:baseline}
    #personal-space .personal-summary strong{font-size:23px;color:#245e64}
    #personal-space .personal-form textarea{min-height:76px}
    #personal-space .personal-card .personal-number{font-size:23px}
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
    @media(max-width:600px){#personal-space{gap:12px}#personal-space .personal-section{padding:14px;gap:12px}#personal-space .personal-card{padding:13px}#personal-space .personal-nav button{flex:1 1 auto}}
  `;
  style.textContent+='\n#personal-finance-return{flex:0 0 auto;align-self:center}';
  document.head.append(style);
  function menu(){
    const nav=document.getElementById('nav');if(!nav||nav.querySelector('[data-view=personal]'))return;
    const a=document.createElement('a');a.className='shell-nav-link';a.href='#personal';a.dataset.view='personal';a.setAttribute('aria-label','My space');a.title='My space';
    a.innerHTML='<span class="shell-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3M15.5 16.5l2 2 4-4"/></svg></span><span class="nav-label">My space</span>';
    nav.append(a);window.nav();window.renderPersonalFinanceNavigation?.();
  }
  function wipe(){version++;rows=[];loaded=false;loading=false;error='';limited=false;form=null;dirty=false;saving=false;filters={};month='';ndisSummary=null;ndisLoading=false;ndisError='';ndisRequest++;}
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
    if(allowed&&!financeToken){window.renderPersonal();return;}
    const request=++version;loading=true;error='';draw();
    try{
      const account=await rpc('Access');if(request!==version||view!=='personal')return;
      allowed=account.allowed===true;if(!allowed)throw Error('This area is private.');
      menu();
      if(!financeToken)return;
      const result=await rpc('List');if(request!==version||view!=='personal')return;
      rows=Array.isArray(result.records)?result.records:[];limited=result.limited===true;loaded=true;loadNdisSummary();
    }catch(e){if(request!==version||view!=='personal')return;error=e.message;if([401,403].includes(e.status)){allowed=false;rows=[];loaded=false;document.querySelector('#nav [data-view=personal]')?.remove();}}
    finally{if(request===version&&view==='personal'){loading=false;if(allowed&&!financeToken)window.renderPersonal();else draw();}}
  }
  const originalRefresh=window.refresh;
  window.refresh=function(){if(view==='personal')return refresh();return originalRefresh.apply(this,arguments);};
  window.renderPersonal=function(){
    if(view!=='personal')return;
    if(allowed&&!financeToken){
      if(!document.getElementById('finance-unlock-form'))financeLockView();
      return;
    }
    if(!document.getElementById('personal-space')){content.innerHTML='<div id="personal-space"></div>';draw();}
    if(!loaded&&!loading&&!error)refresh();
  };
  window.lockPersonalRecords=function(){
    wipe();
    if(view==='personal'){content.replaceChildren();window.renderPersonal();}
  };
  window.renderPersonalFinanceNavigation=function(){
    const previous=document.getElementById('personal-finance-return');
    if(!['finances','invoicehistory'].includes(view)||!allowed){previous?.remove();return;}
    if(previous)return;
    const wrapper=document.createElement('div');wrapper.id='personal-finance-return';wrapper.className='personal-finance-return';
    const back=document.createElement('button');back.type='button';back.className='button secondary';back.textContent='Back to My space';back.onclick=()=>window.go('personal');
    wrapper.append(back);const intro=document.querySelector('.intro');intro?.prepend(wrapper);
  };
  function ndisOverviewMarkup(){
    if(!financeToken)return '';
    if(ndisLoading&&!ndisSummary)return '<p class="personal-meta" role="status">Loading your NDIS finance overview…</p>';
    if(ndisError&&!ndisSummary)return '<p class="personal-meta">'+safe(ndisError)+'</p>';
    if(!ndisSummary)return '<p class="personal-meta">Your existing NDIS finance records appear here after they load.</p>';
    const facts=[['Core available',ndisSummary.core],['Capacity Building available',ndisSummary.cb],['Invoices to claim',ndisSummary.claim],['Invoices to pay',ndisSummary.pay]].filter(([,value])=>value!==null&&value!==undefined&&value!=='');
    return '<div class="personal-grid">'+facts.map(([label,value])=>'<div class="personal-card"><div class="personal-meta">'+safe(label)+'</div><strong class="personal-number">'+safe(value)+'</strong></div>').join('')+'</div>';
  }
  function syncNdisOverview(){const target=document.getElementById('personal-ndis-overview');if(target&&view==='personal'&&financeToken)target.innerHTML=ndisOverviewMarkup();}
  function loadNdisSummary(){
    if(view!=='personal'||!financeToken||ndisLoading)return;
    const request=++ndisRequest,token=financeToken;
    const active=()=>view==='personal'&&ndisRequest===request&&financeToken===token;
    function apply(result){
      if(!active())return;
      ndisLoading=false;ndisError='';
      if(result?.financeUnlocked!==true){ndisError='The finance overview is unavailable. Open the full finance tools.';syncNdisOverview();return;}
      const plan=result.planExpenditure||{},queue=result.queues||{};
      const count=key=>Array.isArray(queue[key])?uniqueInvoiceDisplayRows(queue[key]).length:null;
      ndisSummary={core:plan.core?.available??null,cb:plan.capacity?.available??null,claim:count('claim'),pay:count('pay')};
      syncNdisOverview();
    }
    if(data?.financeUnlocked===true){apply(data);return;}
    ndisLoading=true;ndisError='';syncNdisOverview();
    google.script.run.withSuccessHandler(apply).withFailureHandler(()=>{if(!active())return;ndisLoading=false;ndisError='The finance overview could not load. Open the full finance tools.';syncNdisOverview();}).SUPPORT_APP_data(token,journalMonthKey||'');
  }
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
      (notes||outcome?'<details open><summary>Details</summary>'+(notes?'<p>'+safe(notes)+'</p>':'')+(outcome?'<p><strong>'+safe(prompts[r.kind]?.[1]||'Outcome')+'</strong></p><p>'+safe(outcome)+'</p>':'')+'</details>':'')+
      '<div class="personal-actions">'+button('Edit','data-edit="'+safe(r.id)+'" '+(form?'disabled':''))+(/^https:\/\//i.test(r.link||'')?'<a class="personal-action" href="'+safe(r.link)+'" target="_blank" rel="noopener noreferrer">Open document</a>':'')+'</div></article>';
  }
  function list(items,empty='Nothing recorded yet.'){
    return '<div class="personal-records">'+(items.length?items.map(recordMarkup).join(''):'<p class="personal-meta">'+safe(empty)+'</p>')+'</div>';
  }
  function section(kind){
    const own=rows.filter(r=>r.kind===kind);
    const financeMonth=month||today().slice(0,7);
    const monthly=own.filter(r=>r.record_date.startsWith(financeMonth));
    const income=monthly.filter(r=>r.status==='done'&&r.direction==='income').reduce((sum,r)=>sum+r.amount_cents,0);
    const expenses=monthly.filter(r=>r.status==='done'&&r.direction==='expense').reduce((sum,r)=>sum+r.amount_cents,0);
    const search=(filters[kind]||'').toLowerCase();
    const items=(kind==='finance'?monthly:own).filter(r=>!search||[r.title,r.notes,r.outcome].join(' ').toLowerCase().includes(search));
    const related={finance:'',evidence:button('Search shift notes','data-route="notes"')+button('Support patterns','data-route="support"'),goal:button('Support and Funding','data-route="support"'),risk:button('Shift notes','data-route="notes"'),appointment:button('Calendar','data-route="calendar"'),admin:''};
    const summary=kind==='finance'?'<div class="personal-summary"><span>Completed net <strong>'+safe(money(income-expenses))+'</strong></span><span>Income '+safe(money(income))+'</span><span>Expenses '+safe(money(expenses))+'</span></div>':kind==='appointment'?'<div class="personal-summary">'+Object.entries(effects).map(([key,label])=>'<span>'+safe(label)+' <b>'+own.filter(r=>r.effectiveness===key).length+'</b></span>').join('')+'</div>': '<p class="personal-meta">'+own.length+' '+(own.length===1?'record':'records')+' · '+own.filter(isOpen).length+' open</p>';
    return '<section class="personal-section" id="personal-'+kind+'" aria-labelledby="personal-heading-'+kind+'"><header><div><h2 id="personal-heading-'+kind+'">'+safe(groups[kind])+'</h2><p>'+safe(descriptions[kind])+'</p></div><div class="personal-actions">'+button('Add record','data-new="'+kind+'" '+(form?'disabled':''),true)+related[kind]+'</div></header>'+summary+
      '<div class="personal-section-tools">'+(kind==='finance'?'<label>Month <input type="month" data-month value="'+safe(financeMonth)+'"></label>':'')+
      '<label>Find '+safe(groups[kind].toLowerCase())+' <input type="search" data-search="'+kind+'" value="'+safe(filters[kind]||'')+'" placeholder="Search records"></label></div>'+
      (form?.kind===kind?editMarkup():'')+list(items)+'</section>';
  }
  function main(){
    const follow=rows.filter(r=>isOpen(r)&&r.due_date).sort((a,b)=>a.due_date.localeCompare(b.due_date));
    const checkin='<section class="personal-section" id="personal-checkin"><header><div><h2>My own record</h2><p>Record your experience in your own words, with optional entries for any of the sections below.</p></div>'+button('Fill in my form','data-checkin '+(form?'disabled':''),true)+'</header>'+(form?.kind==='checkin'?checkinMarkup():'')+'</section>';
    const ndis='<section class="personal-section" id="personal-ndis" aria-labelledby="personal-ndis-title"><header><div><h2 id="personal-ndis-title">NDIS finances</h2><p>Your NDIS claims, payments, invoices and funding. The current finance tools are part of My space.</p></div>'+button('Full NDIS finance tools','data-route="finances"')+'</header><div id="personal-ndis-overview">'+ndisOverviewMarkup()+'</div></section>';
    const pending='<section class="personal-section" id="personal-followups"><h2>Upcoming and overdue follow ups</h2>'+list(follow.slice(0,8),'No dated follow ups.')+(follow.length>8?'<p class="personal-meta">'+(follow.length-8)+' additional dated records are listed in their sections below.</p>':'')+'</section>';
    return checkin+pending+section('finance')+ndis+section('evidence')+section('goal')+section('risk')+section('appointment')+section('admin');
  }
  const checkinSteps=['Day and support','Out and about','Goals and context','Wellbeing','Finish'];
  function checkinMarkup(){
    const r=form,step=Math.max(0,Math.min(4,r.step||0));
    const inp=(label,name,type='text',extra='')=>'<label>'+safe(label)+'<input name="'+name+'" type="'+type+'" value="'+safe(r[name]||'')+'" '+extra+'></label>';
    const area=(label,name)=>'<label>'+safe(label)+'<textarea name="'+name+'" maxlength="1500" rows="3">'+safe(r[name]||'')+'</textarea></label>';
    const select=(label,name,options)=>'<label>'+safe(label)+'<select name="'+name+'">'+Object.entries(options).map(([v,l])=>'<option value="'+v+'" '+((r[name]||'')===v?'selected':'')+'>'+safe(l)+'</option>').join('')+'</select></label>';
    const fieldset=(title,body)=>'<fieldset><legend>'+safe(title)+'</legend>'+body+'</fieldset>';
    const chips=(label,name,values,multiple=false)=>{
      const current=String(r[name]||'').split(' | ').filter(Boolean);
      return '<fieldset class="personal-choice-group"><legend>'+safe(label)+'</legend><input type="hidden" name="'+name+'" value="'+safe(r[name]||'')+'"><div class="personal-chips">'+values.map(value=>'<button type="button" class="personal-chip" data-chip="'+name+'" data-value="'+safe(value)+'" data-multiple="'+multiple+'" aria-pressed="'+current.includes(value)+'">'+safe(value)+'</button>').join('')+'</div></fieldset>';
    };
    const rating=(name,label)=>chips(label,name,['Worse','Usual','Better']);
    const progress='<ol class="personal-wizard-progress" aria-label="Personal form steps">'+checkinSteps.map((label,i)=>'<li><button type="button" data-step="'+i+'" data-complete="'+(i<step)+'" '+(step===i?'aria-current="step"':'')+'><span>'+String(i+1)+'</span>'+safe(label)+'</button></li>').join('')+'</ol>';
    let body='';
    if(step===0)body=inp('Date','record_date','date','required')+chips('What did you need support with?','daily_activities',['Daily activities','Self care','Household tasks','Communication','Planning and admin','Appointments','Social activities','Work and creative activities'],true)+chips('Highest level of support needed','daily_assistance',['Supervision','Prompting or reassurance','Assistance when asked','Help starting tasks','Help finishing tasks','Tasks completed for me'])+area('What did I need, and what helped?','daily_support');
    if(step===1)body=chips('What did you do?','daily_participation',['Home activities','Appointment','Community outing','Social activity','Work or study','Creative activity'],true)+fieldset('Appointment, if relevant',inp('Appointment or practitioner','appointment_title')+chips('How helpful was it?','appointment_effect_label',Object.values(effects))+area('What happened, what changed, or what did not help?','appointment_outcome')+inp('Follow up date, optional','appointment_due','date'));
    if(step===2)body=chips('Which goals were relevant?','goal_choices',['Daily activities','Home','Physical health','Communication','Emotional wellbeing','Relationships and community','Work and creative participation'],true)+area('What progress, barriers or support mattered?','goal_notes')+chips('What risks or concerns were relevant?','risk_choices',['Pain or injury','Swallowing','Fatigue','Communication','Emotional distress','Environmental demands','Support gaps'],true)+area('What happened or what support was needed?','risk_notes')+inp('Review or follow up date, optional','risk_due','date');
    if(step===3)body=chips('How was your day overall?','daily_rating_label',['Good','Ordinary day','One factor better','One factor worse','Rough'])+'<div class="personal-ratings">'+[
      ['daily_pain','Pain'],['daily_movement','Movement'],['daily_energy','Energy'],['daily_communication','Communication'],['daily_mood','Emotional regulation'],['daily_environment','Environmental demands']
    ].map(([name,label])=>rating(name,label)).join('')+'</div>'+area('Anything about your experience that the ratings do not capture?','daily_experience');
    if(step===4){
      const optional=(title,details,open)=>'<details '+(open?'open':'')+' class="personal-card"><summary>'+safe(title)+'</summary><div class="personal-form">'+details+'</div></details>';
      body=area('Anything worth noting for my evidence?','daily_evidence')+inp('Document link, optional','daily_link','url')+
      optional('Add a personal expense or income, optional',inp('Description','finance_title')+cards([select('Transaction type','finance_direction',{'':'Choose if relevant',expense:'Expense',income:'Income'}),inp('Amount in AUD','finance_amount','number','min="0" max="10000000" step="0.01"')])+select('Payment status','finance_status',{'':'Not recorded',open:'Not yet paid or received',done:'Paid or received'})+area('Details','finance_notes')+inp('Due date, optional','finance_due','date'),Boolean(r.finance_title||r.finance_amount))+
      optional('Add an admin task or reminder, optional',inp('Task or follow up','admin_title')+area('Details and next step','admin_notes')+inp('Due date, optional','admin_due','date'),Boolean(r.admin_title||r.admin_notes))+'<div id="personal-checkin-review" aria-live="polite">'+checkinReview(r)+'</div>';
    }
    return '<form class="personal-form" data-form><p class="personal-meta">Like your worker form, but from your perspective. Skip any question. Nothing is sent to workers.</p>'+progress+(error?'<p role="alert" class="personal-alert">'+safe(error)+'</p>':'')+'<h3 id="personal-checkin-step" tabindex="-1">'+safe(checkinSteps[step])+'</h3>'+body+
      '<div class="personal-wizard-foot">'+(step>0?button('Back','data-step="'+(step-1)+'"'):'')+'<span class="personal-meta">Step '+(step+1)+' of 5</span>'+button('Cancel','data-cancel '+(saving?'disabled':''))+(step<4?'<button type="button" class="personal-action primary next" data-step="'+(step+1)+'">Continue</button>':'<button class="personal-action primary next" type="submit" '+(saving?'disabled':'')+'>'+(saving?'Saving…':'Save my record')+'</button>')+'</div></form>';
  }
  function checkinReview(r){
    try{const items=checkinRecords(r);return '<div class="personal-review"><h3>What will be saved</h3>'+items.map(item=>'<article><strong>'+safe(groups[item.kind])+' · '+safe(item.title)+'</strong>'+(item.kind==='finance'?'<p>'+safe(money(item.amount_cents))+'</p>':'')+(item.kind==='appointment'?'<p>'+safe(effects[item.effectiveness])+'</p>':'')+(item.notes?'<p>'+safe(item.notes)+'</p>':'')+(item.outcome?'<p>'+safe(item.outcome)+'</p>':'')+'</article>').join('')+'</div>';}catch(e){return '<p class="personal-meta">'+safe(e.message)+'</p>';}
  }
  function checkinRecords(r){
    const out=[];
    if(!/^\d{4}-\d{2}-\d{2}$/.test(r.record_date||''))throw Error('Choose the date on the first step.');
    const has=(...names)=>names.some(n=>String(r[n]??'').trim());
    const labeled=entries=>entries.filter(([,v])=>String(v??'').trim()).map(([label,v])=>label+': '+v.trim()).join('\n\n');
    const add=(kind,details)=>out.push({id:r.ids[kind],kind,status:'open',title:'',record_date:r.record_date,due_date:'',notes:'',outcome:'',link:'',amount_cents:null,direction:null,effectiveness:null,...details});
    if(has('daily_rating','daily_rating_label','daily_experience','daily_functioning','daily_support','daily_evidence','daily_link','daily_activities','daily_assistance','daily_participation','daily_pain','daily_movement','daily_energy','daily_communication','daily_mood','daily_environment')){
      const ratings={better:'Better than usual',usual:'Usual',worse:'Worse than usual',rough:'Rough'};
      add('evidence',{title:'Personal check-in',notes:labeled([['Day',r.daily_rating_label||ratings[r.daily_rating]],['Support needed with',r.daily_activities],['Highest level of support',r.daily_assistance],['Participation',r.daily_participation],['Pain',r.daily_pain],['Movement',r.daily_movement],['Energy',r.daily_energy],['Communication',r.daily_communication],['Emotional regulation',r.daily_mood],['Environmental demands',r.daily_environment],['Daily experience',r.daily_experience],['Functioning',r.daily_functioning],['Support needed and what it enabled',r.daily_support]]),outcome:r.daily_evidence||'',link:r.daily_link||''});
    }
    if(has('appointment_title','appointment_effect','appointment_effect_label','appointment_notes','appointment_outcome','appointment_due'))add('appointment',{title:r.appointment_title?.trim()||'Appointment outcome',effectiveness:r.appointment_effect||Object.keys(effects).find(key=>effects[key]===r.appointment_effect_label)||'unknown',notes:r.appointment_notes||'',outcome:r.appointment_outcome||'',due_date:r.appointment_due||''});
    if(has('goal_title','goal_choices','goal_notes','goal_outcome','goal_due'))add('goal',{title:r.goal_title?.trim()||'Goal update',notes:labeled([['Goals',r.goal_choices],['Progress or barriers',r.goal_notes]]),outcome:r.goal_outcome||'',due_date:r.goal_due||'',status:'ongoing'});
    if(has('risk_title','risk_choices','risk_notes','risk_outcome','risk_due'))add('risk',{title:r.risk_title?.trim()||'Risk or concern',notes:labeled([['Concerns',r.risk_choices],['Impact and support',r.risk_notes]]),outcome:r.risk_outcome||'',due_date:r.risk_due||''});
    if(has('finance_title','finance_direction','finance_amount','finance_status','finance_notes','finance_due')){
      const value=Number(r.finance_amount);
      if(!has('finance_title')||!r.finance_direction||!has('finance_amount')||!Number.isFinite(value)||value<0||value>10000000)throw Error('In personal finances, enter a description, transaction type and valid amount, or leave that section blank.');
      add('finance',{title:r.finance_title.trim(),direction:r.finance_direction,amount_cents:Math.round(value*100),status:r.finance_status||'open',notes:r.finance_notes||'',due_date:r.finance_due||''});
    }
    if(has('admin_title','admin_notes','admin_due'))add('admin',{title:r.admin_title?.trim()||'Follow up',notes:r.admin_notes||'',due_date:r.admin_due||''});
    if(!out.length)throw Error('Add something to at least one section before saving.');
    return out;
  }
  function editMarkup(){
    const r=form;const field=(label,name,type='text',value='')=>'<label>'+safe(label)+'<input name="'+name+'" type="'+type+'" value="'+safe(value)+'" '+(name==='title'||name==='record_date'?'required':'')+'></label>';
    const area=(label,name,value)=>'<label>'+safe(label)+'<textarea name="'+name+'" maxlength="8000">'+safe(value)+'</textarea></label>';
    const opts=Object.entries(statuses).map(([v,l])=>'<option value="'+v+'" '+(r.status===v?'selected':'')+'>'+safe(r.kind==='finance'&&v==='done'?'Paid or received':l)+'</option>').join('');
    return card((rows.some(x=>x.id===r.id)?'Edit ':'Add ')+groups[r.kind].toLowerCase(),'<form class="personal-form" data-form>'+(error?'<p role="alert" class="personal-alert">'+safe(error)+'</p>':'')+
      field('Title','title','text',r.title)+cards([field(r.kind==='appointment'?'Appointment date':'Record date','record_date','date',r.record_date),field('Follow up date, optional','due_date','date',r.due_date||'')])+
      '<label>Status<select name="status">'+opts+'</select></label>'+
      (r.kind==='appointment'?'<label>Your assessment of effectiveness<select name="effectiveness">'+Object.entries(effects).map(([v,l])=>'<option value="'+v+'" '+((r.effectiveness||'unknown')===v?'selected':'')+'>'+safe(l)+'</option>').join('')+'</select></label>':'')+
      (r.kind==='finance'?cards(['<label>Transaction type<select name="direction"><option value="expense" '+(r.direction==='expense'?'selected':'')+'>Expense</option><option value="income" '+(r.direction==='income'?'selected':'')+'>Income</option></select></label>','<label>Amount in AUD<input name="amount" type="number" min="0" max="10000000" step="0.01" required value="'+safe(r.amount_cents===null?'':(r.amount_cents/100).toFixed(2))+'"></label>']):'')+
      area(prompts[r.kind][0],'notes',r.notes)+area(prompts[r.kind][1],'outcome',r.outcome)+field('Document link, optional','link','url',r.link)+
      '<div class="personal-actions"><button type="submit" class="personal-action primary" '+(saving?'disabled':'')+'>'+(saving?'Saving…':'Save record')+'</button>'+button('Cancel','data-cancel '+(saving?'disabled':''))+(rows.some(x=>x.id===r.id)?button('Delete','data-delete '+(saving?'disabled':'')):'')+'</div></form>');
  }
  function draw(){
    const el=document.getElementById('personal-space');if(!el||view!=='personal')return;
    if(allowed&&!financeToken){window.renderPersonal();return;}
    const notice=error?'<p role="alert" class="personal-alert">'+safe(error)+'</p>':'';
    if(!allowed){el.innerHTML=card('My space','<p>This area is only available to Georgia’s verified account.</p>'+notice+(loading?'<p role="status">Checking access…</p>':button('Try again','data-retry')));wire(el);return;}
    const navigation='<nav class="personal-nav" aria-label="Jump to a section">'+[['checkin','My own record'],['followups','Follow ups'],['finance','Personal finances'],['ndis','NDIS finances'],...Object.entries(groups).filter(([k])=>k!=='finance')].map(([v,l])=>'<button type="button" data-jump="'+v+'">'+safe(l)+'</button>').join('')+'</nav>';
    if(!loaded){el.innerHTML=card('My space','<p>Private records are separate from the support worker notes and communications.</p>'+notice+(loading?'<p role="status">Loading private records…</p>':button('Try again','data-retry')))+cards([card('NDIS finances',button('Open finances','data-route="finances"')),card('Existing evidence',button('Shift notes','data-route="notes"')),card('Appointments',button('Calendar','data-route="calendar"'))]);wire(el);return;}
    el.innerHTML='<p class="personal-meta">Only your verified account can access these records. These are not included in worker emails or shift notes.</p><div class="personal-actions">'+button('Lock My space','data-lock')+'</div>'+navigation+notice+
      (limited?'<p role="status" class="personal-alert">Showing the newest 1,000 records. Totals may be incomplete.</p>':'')+
      (loading?'<p role="status">Refreshing…</p>':'')+main();
    wire(el);
  }
  function capture(f,markDirty=true){
    const d=Object.fromEntries(new FormData(f));Object.assign(form,d);
    if(form.kind==='finance')form.amount_cents=d.amount===''?null:Math.round(Number(d.amount)*100);
    delete form.amount;if(markDirty)dirty=true;
    if(form.kind==='checkin'&&form.step===4){const preview=document.getElementById('personal-checkin-review');if(preview)preview.innerHTML=checkinReview(form);}

  }
  function wire(el){
    el.onclick=event=>{
      const b=event.target.closest('button');if(!b||saving)return;const d=b.dataset;
      if(d.retry!==undefined){refresh();return;}
      if(d.chip&&form?.kind==='checkin'){
        const field=el.querySelector('[data-form]').elements.namedItem(d.chip);
        if(!field)return;
        let values=String(field.value||'').split(' | ').filter(Boolean);
        const selected=values.includes(d.value);
        values=d.multiple==='true'?(selected?values.filter(v=>v!==d.value):[...values,d.value]):(selected?[]:[d.value]);
        field.value=values.join(' | ');form[d.chip]=field.value;dirty=true;
        el.querySelectorAll('[data-chip]').forEach(chip=>{if(chip.dataset.chip===d.chip)chip.setAttribute('aria-pressed',String(values.includes(chip.dataset.value)));});
        return;
      }
      if(d.step!==undefined&&form?.kind==='checkin'){
        const f=el.querySelector('[data-form]');
        if(!f)return;
        if(Number(d.step)>form.step&&!f.reportValidity())return;
        capture(f,false);form.step=Math.max(0,Math.min(4,Number(d.step)));error='';draw();
        const heading=document.getElementById('personal-checkin-step');heading?.focus({preventScroll:true});heading?.scrollIntoView({block:'nearest'});return;
      }
      if(d.lock!==undefined){if(dirty&&!confirm('Lock My space and discard unsaved changes?'))return;lockFinanceSession();return;}
      if(d.route){go(d.route);return;}
      if(d.jump){document.getElementById('personal-'+d.jump)?.scrollIntoView({block:'start'});return;}
      if(d.checkin!==undefined&&!form&&!loading){form={kind:'checkin',step:0,record_date:today(),ids:Object.fromEntries(Object.keys(groups).map(k=>[k,crypto.randomUUID()]))};dirty=false;error='';draw();el.querySelector('[data-form] [name=record_date]')?.focus();return;}
      if(d.new&&!form&&!loading){error='';form={id:crypto.randomUUID(),kind:d.new,status:'open',title:'',record_date:today(),due_date:'',notes:'',outcome:'',link:'',amount_cents:null,direction:'expense',effectiveness:'unknown'};dirty=false;draw();el.querySelector('[name=title]')?.focus();return;}
      if(d.edit&&!form&&!loading){const record=rows.find(r=>r.id===d.edit);if(!record)return;form={...record};dirty=false;error='';draw();el.querySelector('[data-form] [name=title]')?.focus();return;}
      if(d.cancel!==undefined){if(dirty&&!confirm('Discard changes to this private record?'))return;form=null;dirty=false;error='';draw();return;}
      if(d.delete!==undefined&&confirm('Delete this private record permanently?'))remove();
    };
    el.querySelectorAll('form input,form select,form textarea').forEach(input=>{input.disabled=saving;});
    el.oninput=event=>{if(saving)return;const f=event.target.closest('form[data-form]');if(f)capture(f);};
    el.onchange=event=>{if(event.target.matches('[data-month]')){month=event.target.value;draw();}else if(event.target.matches('[data-search]')){filters[event.target.dataset.search]=event.target.value;draw();}else{const f=event.target.closest('form[data-form]');if(f)capture(f);}};
    el.onsubmit=event=>{if(!event.target.matches('form[data-form]'))return;event.preventDefault();if(form?.kind==='checkin'&&form.step!==4)return;capture(event.target);save();};
  }
  async function save(){
    if(saving||!form)return;const ticket=version;saving=true;error='';draw();
    try{
      const batch=form.kind==='checkin';
      const result=batch?await rpc('SaveBatch',[checkinRecords(form)]):await rpc('Save',[form]);
      if(ticket!==version||view!=='personal')return;
      const saved=batch?result.records:[result.record];
      if(!Array.isArray(saved)||!saved.length||saved.some(r=>!r?.id))throw Error('No save has been confirmed.');
      rows=[...saved,...rows.filter(r=>!saved.some(x=>x.id===r.id))].sort((a,b)=>b.record_date.localeCompare(a.record_date)||b.updated_at.localeCompare(a.updated_at));form=null;dirty=false;
    }catch(e){if(ticket===version&&view==='personal')error=e.message;}
    finally{if(ticket===version&&view==='personal'){saving=false;draw();}}
  }
  async function remove(){
    if(saving||!form)return;const ticket=version;saving=true;error='';draw();
    try{const result=await rpc('Delete',[form.id]);if(ticket!==version||view!=='personal')return;if(result.deleted!==true)throw Error('Deletion was not confirmed.');rows=rows.filter(r=>r.id!==form.id);form=null;dirty=false;}
    catch(e){if(ticket===version&&view==='personal')error=e.message;}
    finally{if(ticket===version&&view==='personal'){saving=false;draw();}}
  }
  rpc('Access').then(result=>{if(result.allowed===true){allowed=true;menu();window.renderPersonalFinanceNavigation?.();if(view==='personal')window.renderPersonal();}}).catch(()=>{});
})();
