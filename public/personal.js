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
  let recordsTab='day',dailyDraft=null,dayOpen=new Set([0,1,2,3]),showFactors=false,showDayPreview=false,dayMessage='',trendPeriod=4,trendOffset=0,trendWeek='',trendFactor='pain',evidenceDisplay=[],excludedExport=new Set(),excludedDays=new Set(),exportPrivateObservations=false,exportParts=new Set(['Weekly trends','Goals and risks']);
  async function rpc(action,args=[]){
    const a=await auth;
    if(!a.session())throw Error('Sign in to see your private area.');
    const protectedAction=action!=='Access';
    const passwordSession=protectedAction?financeToken:'';
    if(protectedAction&&!passwordSession)throw Error('Unlock My records with your finance password.');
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
  style.textContent+=`
    .records-shared-header{display:grid;gap:10px;margin-bottom:12px}
    .records-header-top{display:flex;align-items:end;justify-content:space-between;gap:16px;flex-wrap:wrap}
    .records-header-top>label{display:grid;gap:3px;font-size:12px;color:#31575b;max-width:220px}
    .records-header-top input[type=month]{min-height:36px;max-width:220px;padding:6px 9px!important;background:#276e74!important;color:white!important}
    .records-funding-mini{display:grid;gap:3px;min-width:min(100%,280px);width:33%}
    .records-funding-line{display:grid;grid-template-columns:1fr 1fr;gap:2px;background:#f7fbfc;padding:5px 8px;color:#24484c;font-size:11px}
    .records-funding-line span{text-align:right}.records-funding-line small{font-size:10px}
    .records-funding-progress{grid-column:1/-1;height:4px;background:#dbe9e9}.records-funding-progress i{display:block;height:4px;background:#24737b}
    .records-tabs{display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid #b4cdd0}
    .records-tabs button{background:transparent;color:#24484c;border:0;border-bottom:3px solid transparent;padding:10px 17px;min-height:44px;font:inherit;cursor:pointer;font-weight:600}
    .records-full-link{text-align:right}.records-tabs button[aria-current=page]{border-color:#28767c;background:#e1eeef}
    #records-shared-claims,#records-tab-content{display:grid;gap:13px;min-width:0}
    #personal-space .records-day>header{align-items:center}#personal-space .records-day>header label{max-width:220px}
    #personal-space .records-day form,.records-section-body{display:grid;gap:13px}
    #personal-space .records-day-section{border:1px solid #d4e0df;border-radius:12px;background:#fff;min-width:0}
    #personal-space .records-day-section>summary{font-size:18px;font-weight:650;color:#24484c;padding:17px 15px;cursor:pointer}
    #personal-space .records-section-body{padding:15px;border-top:1px solid #e4eeed}
    #personal-space .records-choice{padding:0;border:0;display:grid;gap:6px;min-width:0}
    #personal-space .records-choice legend{font-weight:600;color:#24484c;margin-bottom:6px}
    #personal-space .records-rating-grid{display:grid;grid-template-columns:1fr 1fr;gap:15px}
    #personal-space .records-rating{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}
    #personal-space .records-rating .personal-chip{border:1px solid #dce6e5;background:#f8fbfa;padding:8px 4px;border-radius:9px;font-size:12px;min-height:50px;white-space:normal;line-height:1.25}
    #personal-space .records-factor{background:#f8fbfa;border:1px solid #dbe7e5;border-radius:12px;padding:10px}
    #personal-space .records-factor legend{display:flex;align-items:center;gap:6px;padding:0 4px}
    .records-factor-icon{display:inline-grid;place-items:center;min-width:24px;min-height:24px;border-radius:8px;background:#e0eeeb;color:#386f6a;font-size:16px}
    #personal-space .records-rating .personal-chip[aria-pressed=true][data-score="-1"]{background:#f5ded9;border-color:#b77c71;color:#6d3c33}
    #personal-space .records-rating .personal-chip[aria-pressed=true][data-score="-0.5"]{background:#f5ead7;border-color:#c2a46a;color:#6c542e}
    #personal-space .records-rating .personal-chip[aria-pressed=true][data-score="0"]{background:#e4eaee;border-color:#91a5b0;color:#344a56}
    #personal-space .records-rating .personal-chip[aria-pressed=true][data-score="0.5"]{background:#e0efe2;border-color:#95b49c;color:#345e43}
    #personal-space .records-rating .personal-chip[aria-pressed=true][data-score="1"]{background:#cfe8dd;border-color:#6ba18b;color:#245a45}
    #personal-space .records-choice-chip{display:inline-flex;align-items:center;gap:6px;white-space:normal;border-radius:12px}
    .records-chip-icon{font-size:17px;line-height:1}.records-chip-check{font-weight:750;font-size:14px;color:#21676d}.records-chip-rank{display:inline-grid;place-items:center;min-width:20px;height:20px;border-radius:50%;background:#367a73;color:white;font-size:12px}
    #personal-space [data-day-choice="appreciation"][aria-pressed=true]{background:#f3ead6;border-color:#baa577;color:#70552c}
    #personal-space [data-day-choice="observations"][aria-pressed=true]{background:#e8e4f1;border-color:#a49aba;color:#544675}
    #personal-space .records-hours{background:#edf5f3;border-radius:12px;padding:14px}
    #personal-space .records-hours-top{display:flex;gap:12px;align-items:end;flex-wrap:wrap}
    #personal-space .records-hours-top label{width:130px}.records-hours-top span{padding-bottom:10px;font-size:14px;color:#31575b}
    #personal-space .records-hours .personal-chip{min-width:50px}
    @media(max-width:450px){#personal-space .records-rating .personal-chip{font-size:11px;padding:8px 3px}}
    #personal-space .records-rating .personal-chip[data-score="-1"]{background:#f8e2dd;color:#763c31;border-color:#d7aaa1}
    #personal-space .records-rating .personal-chip[data-score="-0.5"]{background:#fbead2;color:#72521f;border-color:#ddbe8e}
    #personal-space .records-rating .personal-chip[data-score="0"]{background:#e5ebfa;color:#354e82;border-color:#b4c4e5}
    #personal-space .records-rating .personal-chip[data-score="0.5"]{background:#e0efe2;color:#345e43;border-color:#95b49c}
    #personal-space .records-rating .personal-chip[data-score="1"]{background:#d7eee2;color:#2b694c;border-color:#9ac5ae}
    #personal-space .records-rating .personal-chip[aria-pressed=true]{border-color:currentColor;box-shadow:inset 0 0 0 2px currentColor;font-weight:700}
    #personal-space .records-rating .personal-chip[aria-pressed=true]::after{content:' ✓'}
    #personal-space .records-day-section[data-day-panel="0"]{--section-tint:#e9e7f6;--section-ink:#504178}
    #personal-space .records-day-section[data-day-panel="1"]{--section-tint:#e1f0eb;--section-ink:#27675a}
    #personal-space .records-day-section[data-day-panel="2"]{--section-tint:#e4eefb;--section-ink:#355c91}
    #personal-space .records-day-section[data-day-panel="3"]{--section-tint:#f8e9d9;--section-ink:#7d5428}
    #personal-space .records-day-section>summary{background:var(--section-tint);color:var(--section-ink);border-radius:11px}
    #personal-space .records-day-section[open]>summary{border-radius:11px 11px 0 0}
    #personal-space .records-choice[data-choice-group]{--chip-bg:#e4f1ed;--chip-ink:#285f54;--chip-selected:#286c5d;--chip-border:#aacdbf}
    #personal-space .records-choice[data-choice-group="enabled"],#personal-space .records-choice[data-choice-group="tomorrow"]{--chip-bg:#e4ecfb;--chip-ink:#38578b;--chip-selected:#405f91;--chip-border:#b0c1e3}
    #personal-space .records-choice[data-choice-group="activities"]{--chip-bg:#e2f0e1;--chip-ink:#3e6440;--chip-selected:#427448;--chip-border:#a9c9aa}
    #personal-space .records-choice[data-choice-group="unmanaged"],#personal-space .records-choice[data-choice-group="priorities"]{--chip-bg:#f9e9da;--chip-ink:#80502b;--chip-selected:#955b31;--chip-border:#dfbd9f}
    #personal-space .records-choice[data-choice-group="appreciation"]{--chip-bg:#f7ebd2;--chip-ink:#75581f;--chip-selected:#8a671e;--chip-border:#dfca94}
    #personal-space .records-choice[data-choice-group="observations"],#personal-space .records-choice[data-choice-group="appointmentChanges"],#personal-space .records-choice[data-choice-group="tomorrowHelp"]{--chip-bg:#eee7f7;--chip-ink:#624c83;--chip-selected:#6e568d;--chip-border:#c7b7df}
    #personal-space .records-choice[data-choice-group] .records-choice-chip{background:var(--chip-bg);color:var(--chip-ink);border-color:var(--chip-border);min-height:44px}
    #personal-space .records-choice[data-choice-group] .records-choice-chip[aria-pressed=true]{background:var(--chip-selected);color:white;border-color:var(--chip-selected);font-weight:650}
    #personal-space .records-choice[data-choice-group] .records-chip-check{color:white}
    #personal-space .records-choice[data-choice-group] .records-chip-rank{background:white;color:var(--chip-ink)}
    #personal-space [data-day-effect="helpful"]{background:#d7eee2;color:#2b694c;border-color:#9ac5ae}
    #personal-space [data-day-effect="partly"]{background:#f7ecd0;color:#77592a;border-color:#d8bd8c}
    #personal-space [data-day-effect="not_helpful"],#personal-space [data-day-effect="worse"]{background:#f8e2dd;color:#763c31;border-color:#d7aaa1}
    #personal-space [data-day-effect="unknown"]{background:#e5ebfa;color:#354e82;border-color:#b4c4e5}
    #personal-space [data-day-approach]{background:#ece6f8;color:#59477f;border-color:#b9add6;min-height:44px}
    #personal-space [data-day-effect][aria-pressed=true],#personal-space [data-day-approach][aria-pressed=true]{box-shadow:inset 0 0 0 2px currentColor;font-weight:700}
    #personal-space [data-day-effect][aria-pressed=true]::after,#personal-space [data-day-approach][aria-pressed=true]::after{content:' ✓'}
    /* Match the familiar, numbered worker form panels, without making the personal form a wizard. */
    #personal-space .records-day{border:0;padding:0;background:transparent;gap:18px}
    #personal-space .records-day form{gap:20px}
    #personal-space .records-day>header{padding:4px 0 12px}
    #personal-space .records-day-section{background:var(--section-tint);border-color:color-mix(in srgb,var(--section-ink) 24%,white);border-radius:16px;overflow:hidden}
    #personal-space .records-day-section>summary{display:flex;align-items:center;gap:10px;font-size:19px;font-weight:650;padding:18px 22px;margin:0;list-style:none;background:transparent}
    #personal-space .records-day-section>summary::-webkit-details-marker{display:none}
    #personal-space .records-day-section>summary::after{content:'⌄';margin-left:auto;font-size:18px;color:var(--section-ink)}
    #personal-space .records-day-section[open]>summary::after{content:'⌃'}
    #personal-space .records-section-number{display:grid;place-items:center;width:30px;height:30px;border-radius:8px;background:var(--section-ink);color:white;font-size:15px;flex:none}
    #personal-space .records-section-body{padding:10px 22px 22px;gap:20px;border-top:0}
    #personal-space .records-choice{gap:10px}
    #personal-space .records-choice legend{font-size:16px;line-height:1.45;font-weight:650;margin-bottom:12px;color:#2e515e}
    #personal-space .records-rating-grid{gap:16px}
    #personal-space .records-factor{padding:10px 0 14px;border:0;border-bottom:1px solid #cfcede;border-radius:0;background:transparent}
    #personal-space .records-factor legend{padding:0;gap:8px}
    #personal-space .records-factor-icon{width:28px;height:28px;background:#fff;color:#605783}
    #personal-space .records-rating{gap:5px}
    #personal-space .records-rating .personal-chip{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:76px;padding:8px 4px;font-size:13px;border-radius:8px;line-height:1.25;white-space:normal}
    #personal-space .records-score-symbol{display:grid;place-items:center;width:25px;height:25px;border-radius:50%;border:1px solid currentColor;font-size:15px;font-weight:650}
    #personal-space .records-rating .personal-chip[aria-pressed=true]::after{content:none}
    #personal-space .records-rating .personal-chip[aria-pressed=true] .records-score-symbol{background:currentColor}
    #personal-space .records-rating .personal-chip[aria-pressed=true] .records-score-symbol i{color:white;font-style:normal}
    #personal-space .records-choice[data-choice-group]>.personal-chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:11px}
    #personal-space .records-choice[data-choice-group] .records-choice-chip{position:relative;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;min-height:84px;padding:12px 10px;gap:7px;border-radius:10px;font-size:15px;line-height:1.35;font-weight:550;overflow-wrap:anywhere;white-space:normal;box-shadow:none}
    #personal-space .records-choice[data-choice-group] .records-choice-chip[aria-pressed=true]{background:var(--chip-bg);color:var(--chip-ink);border-color:var(--chip-selected);box-shadow:inset 0 0 0 1px var(--chip-selected);font-weight:650}
    #personal-space .records-choice[data-choice-group] .records-chip-check{position:absolute;right:6px;top:5px;color:var(--chip-selected);font-size:16px}
    #personal-space .records-choice[data-choice-group] .records-chip-rank{position:absolute;right:6px;top:6px;background:var(--chip-selected);color:white}
    #personal-space .records-chip-icon{display:inline-grid;place-items:center;width:29px;height:29px;font-size:25px;line-height:1}
    #personal-space .records-chip-icon svg{width:27px;height:27px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
    #personal-space .records-choice[data-choice-group="appreciation"] .records-choice-chip,#personal-space .records-choice[data-choice-group="observations"] .records-choice-chip,#personal-space .records-choice[data-choice-group="appointmentChanges"] .records-choice-chip,#personal-space .records-choice[data-choice-group="tomorrowHelp"] .records-choice-chip{min-height:58px}
    #personal-space .records-day .records-section-body>label{display:grid;gap:8px;font-size:15px;color:#2e515e}
    #personal-space .records-day .records-section-body>label.records-inline{display:flex}
    #personal-space .records-day textarea{background:#fcfefe;border-color:#cadce2;border-radius:10px;min-height:76px}
    #personal-space .records-day-text{min-width:0;border:1px solid #cadce2;border-radius:9px;background:rgba(255,255,255,.58)}
    #personal-space .records-day-text>summary{display:flex;align-items:center;gap:12px;list-style:none;min-height:48px;padding:12px 15px;margin:0;box-sizing:border-box;color:#2e515e;font-size:15px;font-weight:550;cursor:pointer}
    #personal-space .records-day-text>summary::-webkit-details-marker{display:none}
    #personal-space .records-day-text>summary::after{content:'⌄';margin-left:auto;font-size:18px;color:var(--section-ink)}
    #personal-space .records-day-text[open]>summary::after{content:'⌃'}
    #personal-space .records-day-text>summary:focus-visible{outline:2px solid var(--section-ink);outline-offset:-3px;border-radius:8px}
    #personal-space .records-day-text>summary .records-note-filled{color:#49736d;font-size:12px;font-weight:500;margin-left:auto;white-space:nowrap}
    #personal-space .records-day-text>div{padding:0 10px 10px}
    #personal-space .records-day-start{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);grid-template-areas:"date hours" "person hours";width:100%;max-width:740px;box-sizing:border-box;justify-self:start;align-items:start;column-gap:22px;row-gap:16px;background:#f4f6fa;border:1px solid #d9e3e5;border-radius:12px;padding:18px}
    #personal-space .records-day-date,#personal-space .records-day-person{display:grid;gap:10px;min-width:0;color:#2e515e;font-size:16px;font-weight:650;line-height:1.35}
    #personal-space .records-day-date{grid-area:date}
    #personal-space .records-day-person{grid-area:person}
    #personal-space .records-day-person input{background:#f0f6f8;border:1px solid #b9cdd0;border-radius:10px;color:#24484c;font-size:16px;font-weight:500;min-height:54px;padding:12px}
    #personal-space .records-day-start .records-hours{grid-area:hours}
    #personal-space .records-date-display{position:relative;display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;gap:4px;min-height:88px;padding:6px;box-sizing:border-box;background:#f0f6f8;border:1px solid #b9cdd0;border-radius:10px;color:#24484c}
    #personal-space .records-date-display time{font-size:18px;font-weight:650}
    #personal-space .records-date-display button{min-height:44px;border:0;border-radius:7px;background:#e5eff1;color:#174e60;font:inherit;cursor:pointer;padding:4px}
    #personal-space .records-date-display button[data-day-date-step]{font-size:22px}
    #personal-space .records-date-display button[data-change-day-date]{background:transparent}
    #personal-space .records-date-display button:focus-visible{outline:2px solid #176b7a;outline-offset:-2px}
    #personal-space .records-date-display input{position:absolute;opacity:0;pointer-events:none;width:1px;height:1px;min-height:0;padding:0;border:0;bottom:0;right:0}
    #personal-space .records-date-display input.records-picker-visible{grid-column:1/-1;position:static;opacity:1;pointer-events:auto;width:100%;min-height:44px;height:auto;border:1px solid #b9cdd0;padding:8px}
    #personal-space .records-day-start .records-hours{background:transparent;border:0;padding:0;border-radius:0}
    @media(max-width:650px){#personal-space .records-day-start{grid-template-columns:minmax(0,1fr);grid-template-areas:"date" "hours" "person";gap:18px;padding:15px}#personal-space .records-date-display{min-height:58px}}
    #personal-space .records-hours-top{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:12px}
    #personal-space .records-duration-unit{display:grid;gap:6px;min-width:0;text-align:center;color:#31575b;font-size:14px}
    #personal-space .records-duration-control{display:grid;grid-template-columns:minmax(0,1fr) 46px;border:1px solid #b9cdd0;border-radius:10px;background:#d7eaee;overflow:hidden;min-height:88px}
    #personal-space .records-duration-control input{appearance:textfield;-moz-appearance:textfield;border:0;border-radius:0;background:transparent;color:#174e60;font-size:22px;font-weight:650;text-align:center;padding:8px;min-height:88px}
    #personal-space .records-duration-control input::-webkit-inner-spin-button,#personal-space .records-duration-control input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
    #personal-space .records-duration-control input:focus-visible,#personal-space .records-duration-control button:focus-visible{outline:2px solid #176b7a;outline-offset:-3px}
    #personal-space .records-duration-arrows{display:grid;grid-template-rows:1fr 1fr}
    #personal-space .records-duration-arrows button{border:0;border-radius:5px;background:#eef7f8;color:#174e60;font:inherit;font-size:15px;min-height:44px;padding:0;cursor:pointer}
    #personal-space .records-duration-arrows button:hover{background:#c4e0e5}
    #personal-space .records-duration-unit label{width:auto;font-weight:500}
    #personal-space #records-support-hours-label{font-size:13px;color:#31575b}
    #personal-space .records-hours .personal-chip{background:#f4faf8;border-color:#b9d6ce;color:#32695d;border-radius:8px}
    #personal-space .records-hours .personal-chip[aria-pressed=true]{background:#d7ede6;border-color:#267565;box-shadow:inset 0 0 0 1px #267565}
    #personal-space .records-day .records-sharing{border-top-color:color-mix(in srgb,var(--section-ink) 24%,white);padding-top:15px}
    #personal-space .records-day .records-save-row .personal-action.primary{background:#126f80;border-color:#126f80;border-radius:9px}
    @media(max-width:650px){#personal-space .records-section-body{padding:8px 14px 18px;gap:22px}#personal-space .records-day-section>summary{padding:15px 13px;font-size:17px}#personal-space .records-choice[data-choice-group]>.personal-chips{grid-template-columns:repeat(auto-fit,minmax(min(100%,116px),1fr));gap:9px}#personal-space .records-rating .personal-chip{font-size:11px;min-height:72px;word-break:normal}#personal-space .records-choice[data-choice-group] .records-choice-chip{font-size:14px;min-height:76px}}
    #personal-space .records-sharing{display:flex;flex-wrap:wrap;gap:14px;border-top:1px solid #e5eceb;padding-top:12px}
    #personal-space .records-sharing label,#personal-space .records-inline{display:flex;align-items:center;gap:7px;font-size:14px;color:#24484c}
    #personal-space input[type=checkbox]{width:20px;height:20px;min-height:20px;flex:none}
    #personal-space .records-save-row{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
    .records-save-row p{margin-right:auto;color:#36776f}
    #personal-space .records-range input[type=range]{padding:0;border:0;accent-color:#43857e;height:27px;min-height:27px}
    .records-range output{float:right}.records-range-labels{display:flex;justify-content:space-between;font-size:11px;color:#536e70}
    .records-preview,.records-handover-note{background:#e8f1ef;padding:14px;border-radius:9px}.records-preview pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
    .records-chart{display:grid;gap:4px;font-size:12px}.records-chart-legend{display:flex;flex-wrap:wrap;gap:9px}.records-chart-legend i{display:inline-block;width:10px;height:10px;margin-right:3px}
    .records-chart-row{display:grid;grid-template-columns:minmax(95px,25%) minmax(0,1fr);align-items:center;gap:6px;border-bottom:1px solid #edf1f0;padding:3px 0}
    .records-chart-axis{display:grid;grid-template-columns:25% 25% 25% 25%;font-size:11px;color:#536e70;text-align:center}
    .records-chart-bars{display:grid;gap:2px}.records-chart-track{height:8px;background:#eef3f3;position:relative;overflow:hidden}
    .records-chart-track.relative:after{content:'';position:absolute;top:0;bottom:0;width:1px;left:50%;background:#7b9696}
    .records-bar{position:absolute;top:1px;height:6px;border-radius:2px}.records-chart-missing{font-size:9px;color:#76908f;display:block;padding-left:4px;line-height:8px}
    .records-trend-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:end}.records-trend-controls label{display:grid;gap:3px;min-width:120px}
    .records-quote{border-left:3px solid #6ca098;padding-left:10px;white-space:pre-wrap}
    @media(max-width:650px){#personal-space .records-rating-grid{grid-template-columns:1fr}.records-funding-mini{width:100%}.records-tabs button{padding:8px 9px}.records-sharing{gap:8px}.records-header-top{align-items:stretch}}
    #personal-space .records-task-rows{display:grid;gap:8px}
    #personal-space .records-task-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(90px,120px) minmax(90px,120px);align-items:center;gap:10px;border:1px solid #d9e4e6;border-radius:9px;background:rgba(255,255,255,.55);padding:8px 10px}
    #personal-space .records-task-name{display:flex;align-items:center;gap:9px;color:#2e515e;min-width:0;overflow-wrap:anywhere;font-size:15px;line-height:1.4}
    #personal-space .records-task-status{font-size:13px;min-height:44px;padding:7px 5px;white-space:normal;line-height:1.25}
    #personal-space .records-task-status[data-day-choice="activities"][aria-pressed=true]{background:#d6eadc;border-color:#54876a;color:#285b40}
    #personal-space .records-task-status[data-day-choice="unmanaged"][aria-pressed=true]{background:#f8e5d6;border-color:#a9764d;color:#744522}
    @media(max-width:500px){#personal-space .records-task-row{grid-template-columns:minmax(0,1fr) minmax(66px,80px) minmax(66px,80px);gap:6px;padding:8px 6px}#personal-space .records-task-name{font-size:13px;gap:4px}#personal-space .records-task-name .records-chip-icon{display:none}#personal-space .records-task-status{font-size:12px}}
    /* Condense the form without removing questions or reducing touch targets. */
    #personal-space .records-day .records-task-rows{grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:9px}
    #personal-space .records-day .records-task-row{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;align-content:start;padding:9px}
    #personal-space .records-day .records-task-name{grid-column:1/-1;min-height:30px}
    #personal-space .records-day .records-task-status{width:100%;min-width:0}
    @media(max-width:500px){#personal-space .records-day .records-task-rows{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#personal-space .records-day .records-task-row{padding:7px;gap:5px}#personal-space .records-day .records-task-name{min-height:34px}}
    /* Keep daily form questions visually separate and readable at every width. */
    #personal-space .records-day form{gap:18px}
    #personal-space .records-day>header{padding:6px 0 16px}
    #personal-space .records-day-section>summary{gap:10px;padding:15px 22px;font-size:19px;line-height:1.35}
    #personal-space .records-day .records-choice{min-width:0;gap:9px}
    #personal-space .records-day .records-choice legend{padding:0 0 3px;line-height:1.45}
    #personal-space .records-rating-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:13px}
    #personal-space .records-factor{border:1px solid #d5d1e5;border-radius:10px;background:rgba(255,255,255,.38);padding:12px 12px 15px}
    #personal-space .records-factor legend{padding:0 5px;gap:9px}
    #personal-space .records-rating{gap:7px}
    #personal-space .records-rating .personal-chip{min-height:68px;padding:7px 5px;gap:5px;font-size:14px;line-height:1.35;overflow-wrap:anywhere}
    #personal-space .records-day .records-choice[data-choice-group]>.personal-chips{gap:9px}
    #personal-space .records-day .records-choice[data-choice-group] .records-choice-chip{line-height:1.35;min-height:68px;padding:8px 9px}
    #personal-space .records-day .records-choice:not([data-choice-group]):not(.records-factor):not(.records-hours)>.personal-chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:12px}
    #personal-space .records-day .records-choice:not([data-choice-group]):not(.records-factor):not(.records-hours)>.personal-chips .personal-chip{white-space:normal;line-height:1.4;min-height:58px}
    #personal-space .records-day .records-sharing{gap:10px 24px;padding-top:18px}
    #personal-space .records-day .records-sharing label{min-height:44px;line-height:1.4}
    #personal-space .records-day .records-range{background:rgba(255,255,255,.45);border:1px solid #cadce2;border-radius:9px;padding:14px;display:grid;gap:10px}
    #personal-space .records-day .records-range label{display:block;line-height:1.45}
    #personal-space .records-day .records-range-labels{font-size:12px;gap:4px;flex-wrap:wrap}
    #personal-space .records-day .records-save-row{gap:12px;padding:3px 0 12px}
    #personal-space .records-day textarea{line-height:1.5;padding:12px}
    @media(max-width:650px){
      #personal-space .records-day-section>summary{padding:17px 15px;font-size:18px}
      #personal-space .records-section-body{padding:10px 13px 17px;gap:18px}
      #personal-space .records-rating-grid{grid-template-columns:minmax(0,1fr);gap:14px}
      #personal-space .records-factor{padding:8px 7px 12px}
      #personal-space .records-rating{gap:5px}
      #personal-space .records-rating .personal-chip{font-size:12px;min-height:68px;padding:6px 3px}
      #personal-space .records-day .records-choice[data-choice-group]>.personal-chips{gap:9px}
      #personal-space .records-day .records-sharing{gap:4px 14px}
    }


    /* My day: one journal surface, with an editorial grid rather than stacked panels. */
    #personal-space .records-day{--journal-ink:#203d47;--journal-muted:#667a7f;--journal-line:#dce5e5;--journal-paper:#fff;--journal-soft:#f4f7f7;--journal-accent:#216e73;color:var(--journal-ink);gap:12px}
    #personal-space .records-day>header{padding:2px 2px 6px}
    #personal-space .records-day>header h2{font-size:30px;line-height:1.2;font-weight:700;letter-spacing:-.035em;color:var(--journal-ink)}
    #personal-space .records-day>header p{font-size:14px;color:var(--journal-muted);margin-top:5px}
    #personal-space .records-day form{display:grid;grid-template-columns:minmax(0,1fr);gap:0;background:var(--journal-paper);border:1px solid var(--journal-line);border-radius:16px;min-width:0;box-shadow:0 2px 8px #29454a08}
    #personal-space .records-day .records-day-start{max-width:740px;width:min(100%,740px);margin:0;box-sizing:border-box;padding:20px 24px 18px;border:0;background:transparent;border-radius:0;row-gap:12px;column-gap:24px}
    #personal-space .records-day .records-day-date,#personal-space .records-day .records-day-person{font-size:14px;color:var(--journal-muted);font-weight:650;gap:6px}
    #personal-space .records-day .records-date-display{min-height:54px;background:var(--journal-soft);border:1px solid var(--journal-line);border-radius:8px}
    #personal-space .records-day .records-date-display time{font-size:17px;color:var(--journal-ink);font-weight:700}
    #personal-space .records-day .records-date-display button[data-day-date-step]{background:transparent;color:var(--journal-accent)}
    #personal-space .records-day .records-day-person input{min-height:48px;background:var(--journal-soft);border:1px solid var(--journal-line);border-radius:8px;color:var(--journal-ink);font-size:15px}
    #personal-space .records-day .records-hours legend{font-size:14px;color:var(--journal-muted);font-weight:650;margin-bottom:6px}
    #personal-space .records-day .records-duration-control{background:#eaf2f2;border-color:#cddfdf;border-radius:8px}
    #personal-space .records-day .records-duration-control input{font-variant-numeric:tabular-nums;font-size:23px;color:var(--journal-ink)}
    #personal-space .records-day .records-duration-arrows button{background:#f6f9f9;color:var(--journal-accent)}
    #personal-space .records-day .records-hours .personal-chip{padding:6px 9px;border-radius:6px;background:var(--journal-soft);border-color:var(--journal-line);color:var(--journal-ink);min-width:44px;min-height:44px}
    #personal-space .records-day .records-hours .personal-chip[aria-pressed=true]{background:#e0efed;border-color:var(--journal-accent);color:var(--journal-accent)}
    #personal-space .records-day .records-hours .personal-meta{margin:0;font-size:12px;color:var(--journal-muted)}
    #personal-space .records-day #records-support-hours-label{font-size:12px;color:var(--journal-muted)}
    #personal-space .records-day .journal-nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;border-top:1px solid var(--journal-line);border-bottom:1px solid var(--journal-line);background:#f5f8f8}
    #personal-space .records-day .journal-nav button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:50px;min-width:0;padding:9px;border:0;border-right:1px solid var(--journal-line);background:transparent;color:var(--journal-ink);font:inherit;font-size:13px;font-weight:650;cursor:pointer;text-align:center;line-height:1.3}
    #personal-space .records-day .journal-nav button:last-child{border-right:0}
    #personal-space .records-day .journal-nav button span:first-child{color:var(--journal-accent);font-size:11px;font-variant-numeric:tabular-nums;font-weight:700}
    #personal-space .records-day .records-day-section[data-day-panel="0"]{--section-ink:#665b8c;--section-tint:#f0edf7}
    #personal-space .records-day .records-day-section[data-day-panel="1"]{--section-ink:#2d746a;--section-tint:#e8f3ef}
    #personal-space .records-day .records-day-section[data-day-panel="2"]{--section-ink:#42678d;--section-tint:#eaf0f7}
    #personal-space .records-day .records-day-section[data-day-panel="3"]{--section-ink:#956b44;--section-tint:#f8efe4}
    #personal-space .records-day .records-day-section{border:0;border-bottom:1px solid var(--journal-line);border-radius:0;background:var(--journal-paper);overflow:visible;scroll-margin-top:18px;min-width:0}
    #personal-space .records-day .records-day-section>summary{display:flex;align-items:center;gap:12px;min-height:64px;box-sizing:border-box;padding:17px 24px;color:var(--journal-ink);background:var(--journal-paper);border:0;border-radius:0;font-weight:700;font-size:21px;letter-spacing:-.02em;line-height:1.3}
    #personal-space .records-day .records-day-section>summary::after{font-size:19px;color:var(--journal-muted)}
    #personal-space .records-day .records-section-number{width:34px;height:34px;border-radius:50%;background:var(--section-tint);color:var(--section-ink);font-size:15px;font-weight:700;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--section-ink) 18%,white)}
    #personal-space .records-day .records-section-body{padding:0 24px 22px;gap:17px;border:0}
    #personal-space .records-day .records-choice{gap:9px}
    #personal-space .records-day .records-choice legend,#personal-space .records-day .journal-question-title{font-size:15px;color:var(--journal-ink);font-weight:700;line-height:1.4;margin:0}
    #personal-space .records-day .journal-question{display:grid;grid-template-columns:minmax(135px,180px) minmax(0,1fr);gap:16px;align-items:start;padding:12px 0;border-bottom:1px solid #eef2f2}
    #personal-space .records-day .journal-question-title{padding-top:7px;overflow-wrap:anywhere}
    #personal-space .records-day .records-choice[data-choice-group]>.personal-chips{grid-template-columns:repeat(auto-fit,minmax(min(100%,135px),1fr));gap:7px}
    #personal-space .records-day .records-choice[data-choice-group] .records-choice-chip{display:flex;flex-direction:row;align-items:center;justify-content:flex-start;text-align:left;gap:7px;min-height:48px;padding:8px 18px 8px 9px;border-radius:7px;background:var(--journal-soft);border-color:var(--journal-line);color:var(--journal-ink);font-size:13px;font-weight:550;line-height:1.3}
    #personal-space .records-day .records-choice[data-choice-group] .records-chip-icon{flex:none;width:22px;height:22px;color:var(--section-ink);background:none}
    #personal-space .records-day .records-choice[data-choice-group] .records-chip-icon svg{width:20px;height:20px}
    #personal-space .records-day .records-choice[data-choice-group] .records-choice-chip[aria-pressed=true]{background:var(--section-tint);border-color:var(--section-ink);color:var(--section-ink);font-weight:700;box-shadow:inset 0 0 0 1px var(--section-ink)}
    #personal-space .records-day .records-choice[data-choice-group] .records-chip-check{color:var(--section-ink);top:3px;right:4px;font-size:13px}
    #personal-space .records-day .records-choice[data-choice-group] .records-chip-rank{background:var(--section-ink);top:4px;right:4px}
    #personal-space .records-day .records-rating-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:0;border:1px solid var(--journal-line);border-radius:10px;overflow:hidden}
    #personal-space .records-day .journal-factor{display:grid;grid-template-columns:minmax(130px,180px) minmax(0,1fr);gap:13px;align-items:center;margin:0;padding:9px 12px;background:white;border:0;border-bottom:1px solid var(--journal-line);border-radius:0}
    #personal-space .records-day .journal-factor:last-child{border-bottom:0}
    #personal-space .records-day .journal-factor-title{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:650;color:var(--journal-ink);min-width:0;line-height:1.35}
    #personal-space .records-day .records-factor-icon{background:var(--section-tint);color:var(--section-ink);width:27px;height:27px;border-radius:6px;flex:none}
    #personal-space .records-day .records-rating{gap:5px}
    #personal-space .records-day .records-rating .personal-chip{display:flex;flex-direction:row;align-items:center;justify-content:center;gap:5px;min-height:49px;padding:6px;border-radius:7px;font-size:12px;line-height:1.25;font-weight:600;white-space:normal;overflow-wrap:anywhere}
    #personal-space .records-day .records-score-symbol{width:21px;height:21px;flex:none;font-size:12px}
    #personal-space .records-day .records-rating .personal-chip[aria-pressed=true]{box-shadow:inset 0 0 0 2px currentColor;font-weight:750}
    #personal-space .records-day .records-task-rows{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:7px}
    #personal-space .records-day .records-task-row{grid-template-columns:minmax(0,1fr) minmax(68px,91px) minmax(68px,91px);align-items:center;align-content:center;gap:6px;padding:7px 9px;border:1px solid var(--journal-line);border-radius:8px;background:var(--journal-soft)}
    #personal-space .records-day .records-task-name{grid-column:auto;min-height:0;font-size:13px;font-weight:650;color:var(--journal-ink);line-height:1.35}
    #personal-space .records-day .records-task-name .records-chip-icon{width:22px;height:22px;color:var(--section-ink);flex:none}
    #personal-space .records-day .records-task-name .records-chip-icon svg{width:19px;height:19px}
    #personal-space .records-day .records-task-status{min-height:44px;background:white;border-color:var(--journal-line);font-size:12px;padding:5px 3px;border-radius:6px;line-height:1.2}
    #personal-space .records-day .records-task-status[data-day-choice="activities"][aria-pressed=true]{background:#deeee4;border-color:#54876a;color:#285b40;box-shadow:inset 0 0 0 1px #54876a}
    #personal-space .records-day .records-task-status[data-day-choice="unmanaged"][aria-pressed=true]{background:#f8e6d7;border-color:#a9764d;color:#744522;box-shadow:inset 0 0 0 1px #a9764d}
    #personal-space .records-day .records-day-text{background:var(--journal-soft);border:1px solid var(--journal-line);border-radius:8px}
    #personal-space .records-day .records-day-text>summary{min-height:45px;padding:10px 12px;font-size:14px;color:var(--journal-ink);font-weight:600}
    #personal-space .records-day textarea{color:var(--journal-ink);border-color:var(--journal-line);background:#fff;min-height:82px;line-height:1.5}
    #personal-space .records-day .records-section-body>h3{font-size:17px;color:var(--section-ink);padding-top:12px;border-top:1px solid var(--journal-line);margin:0}
    #personal-space .records-day .records-range{background:var(--journal-soft);border:1px solid var(--journal-line);color:var(--journal-ink);border-radius:8px;padding:12px}
    #personal-space .records-day .records-sharing{background:var(--section-tint);border:0;border-radius:8px;padding:5px 12px;gap:4px 16px}
    #personal-space .records-day .records-sharing label{color:var(--section-ink);font-size:13px;min-height:42px;font-weight:600}
    #personal-space .records-day input[type=checkbox]{accent-color:var(--section-ink,var(--journal-accent))}
    #personal-space .records-day .records-handover-note{background:transparent;padding:0}
    #personal-space .records-day .records-handover-note .records-day-text{background:var(--section-tint)}
    #personal-space .records-day .records-save-row{padding:15px 24px;gap:10px;background:#f5f8f8;border-radius:0 0 15px 15px}
    #personal-space .records-day .records-save-row .personal-action{min-height:46px;border-radius:7px;font-weight:650}
    #personal-space .records-day .records-save-row .personal-action.primary{background:var(--journal-accent);border-color:var(--journal-accent);color:white}
    #personal-space .records-day button:focus-visible,#personal-space .records-day input:focus-visible,#personal-space .records-day textarea:focus-visible,#personal-space .records-day summary:focus-visible{outline:2px solid var(--journal-accent);outline-offset:2px}
    @media(hover:hover) and (pointer:fine){#personal-space .records-day .journal-nav button:hover,#personal-space .records-day .records-choice button[aria-pressed=false]:hover{background:var(--section-tint,#e8f0ef)}}
    @media(max-width:850px){
      #personal-space .records-day .journal-question{grid-template-columns:minmax(0,1fr);gap:9px}
      #personal-space .records-day .journal-question-title{padding-top:0}
      #personal-space .records-day .journal-factor{grid-template-columns:minmax(0,1fr);gap:7px}
      #personal-space .records-day .records-rating .personal-chip{flex-direction:column;min-height:65px;padding:5px 3px}
    }
    @media(max-width:650px){
      #personal-space .records-day>header h2{font-size:25px}
      #personal-space .records-day .records-day-start{padding:14px 13px;gap:12px}
      #personal-space .records-day .journal-nav{grid-template-columns:repeat(2,minmax(0,1fr))}
      #personal-space .records-day .journal-nav button:nth-child(-n+2){border-bottom:1px solid var(--journal-line)}
      #personal-space .records-day .journal-nav button:nth-child(2){border-right:0}
      #personal-space .records-day .records-day-section>summary{padding:14px 13px;gap:9px;font-size:18px;min-height:58px}
      #personal-space .records-day .records-section-body{padding:0 13px 15px;gap:15px}
      #personal-space .records-day .journal-question{padding:9px 0}
      #personal-space .records-day .journal-factor{padding:9px 6px}
      #personal-space .records-day .records-rating .personal-chip{font-size:11px;min-height:65px;gap:4px}
      #personal-space .records-day .records-choice[data-choice-group]>.personal-chips{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
      #personal-space .records-day .records-choice[data-choice-group] .records-choice-chip{font-size:12px;gap:5px;padding:7px 13px 7px 7px;min-height:54px}
      #personal-space .records-day .records-task-rows{grid-template-columns:minmax(0,1fr)}
      #personal-space .records-day .records-task-row{grid-template-columns:minmax(0,1fr) minmax(65px,86px) minmax(65px,86px);padding:6px;gap:5px}
      #personal-space .records-day .records-save-row{padding:12px 13px}
      #personal-space .records-day .records-save-row .personal-action{flex:1 1 130px}
    }
    @media(max-width:350px){#personal-space .records-day .records-choice[data-choice-group] .records-choice-chip{flex-direction:column;justify-content:center;text-align:center;padding:7px;min-height:64px}}

    /* Match the worker form's 26px question rhythm, 10px tile gaps and comfortable targets. */
    #personal-space .records-day .records-day-start{padding:24px 28px 26px;row-gap:18px;column-gap:23px}
    #personal-space .records-day .records-day-date,#personal-space .records-day .records-day-person{gap:8px}
    #personal-space .records-day .records-day-section>summary{padding:22px 28px 20px;min-height:70px}
    #personal-space .records-day .records-section-body{padding:0 28px 26px;gap:24px}
    #personal-space .records-day .journal-question{padding:18px 0 22px;gap:20px}
    #personal-space .records-day .journal-question-title{font-size:16px;line-height:1.45;padding-top:8px}
    #personal-space .records-day .records-choice[data-choice-group]>.personal-chips{grid-template-columns:repeat(auto-fit,minmax(min(100%,149px),1fr));gap:10px}
    #personal-space .records-day .records-choice[data-choice-group] .records-choice-chip{min-height:74px;padding:12px 18px 12px 11px;gap:9px;font-size:15px;line-height:1.4;border-radius:10px}
    #personal-space .records-day .records-choice[data-choice-group="helped"] .records-choice-chip{flex-direction:column;justify-content:center;text-align:center;min-height:114px;padding:16px 10px;gap:11px;font-size:16px}
    #personal-space .records-day .records-choice[data-choice-group="helped"] .records-chip-icon{width:29px;height:29px}
    #personal-space .records-day .records-choice[data-choice-group="helped"] .records-chip-icon svg{width:29px;height:29px}
    #personal-space .records-day .journal-factor{padding:16px 12px;gap:16px}
    #personal-space .records-day .journal-factor-title{font-size:16px;gap:10px}
    #personal-space .records-day .records-rating{gap:8px}
    #personal-space .records-day .records-rating .personal-chip{min-height:84px;padding:12px 8px;gap:6px;font-size:13px;border-radius:8px}
    #personal-space .records-day .records-task-rows{gap:10px}
    #personal-space .records-day .records-task-row{padding:11px 12px;gap:9px;border-radius:10px}
    #personal-space .records-day .records-task-name{font-size:15px;line-height:1.4}
    #personal-space .records-day .records-task-status{min-height:48px;padding:8px 5px;font-size:13px}
    #personal-space .records-day .records-day-text>summary{min-height:50px;padding:13px 15px;font-size:15px}
    #personal-space .records-day .records-sharing{padding:8px 14px;gap:6px 18px}
    #personal-space .records-day .records-sharing label{min-height:44px}
    @media(max-width:850px){
      #personal-space .records-day .journal-question{gap:12px}
      #personal-space .records-day .journal-question-title{padding-top:0}
      #personal-space .records-day .journal-factor{gap:10px}
      #personal-space .records-day .records-rating .personal-chip{min-height:80px;padding:8px 4px}
    }
    @media(max-width:650px){
      #personal-space .records-day .records-day-start{padding:16px 16px 20px;gap:18px}
      #personal-space .records-day .records-day-section>summary{padding:18px 16px;font-size:18px;min-height:64px}
      #personal-space .records-day .records-section-body{padding:0 16px 20px;gap:22px}
      #personal-space .records-day .journal-question{padding:14px 0 18px;gap:12px}
      #personal-space .records-day .journal-factor{padding:13px 7px;gap:9px}
      #personal-space .records-day .journal-factor-title{font-size:15px}
      #personal-space .records-day .records-rating{gap:5px}
      #personal-space .records-day .records-rating .personal-chip{font-size:11px;padding:7px 2px;min-height:76px}
      #personal-space .records-day .records-choice[data-choice-group]>.personal-chips{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
      #personal-space .records-day .records-choice[data-choice-group] .records-choice-chip{font-size:14px;gap:6px;min-height:70px;padding:10px 7px}
      #personal-space .records-day .records-choice[data-choice-group="helped"] .records-choice-chip{min-height:112px;padding:13px 8px;gap:9px}
      #personal-space .records-day .records-task-row{padding:9px 7px;gap:6px}
      #personal-space .records-day .records-task-name{font-size:13px}
      #personal-space .records-day .records-task-status{font-size:12px}
    }

    /* Paper-form spacing: compact aligned controls, breathing room between question groups. */
    #personal-space .records-day .records-day-start{padding:18px 24px 20px;row-gap:12px;column-gap:22px}
    #personal-space .records-day .records-day-date,#personal-space .records-day .records-day-person{gap:5px}
    #personal-space .records-day .records-day-section>summary{min-height:56px;padding:15px 24px 12px;gap:10px}
    #personal-space .records-day .records-section-body{padding:0 24px 21px;gap:16px}
    #personal-space .records-day .journal-question{grid-template-columns:minmax(0,1fr);gap:9px;align-items:start;padding:12px 0 16px;border-bottom:1px solid #e9eeee}
    #personal-space .records-day .journal-question-title{padding:0;font-size:15px;line-height:1.4}
    #personal-space .records-day .records-choice[data-choice-group]>.personal-chips{grid-template-columns:repeat(4,minmax(0,1fr));gap:7px 12px}
    #personal-space .records-day .records-choice[data-choice-group] .records-choice-chip,#personal-space .records-day .records-choice[data-choice-group="helped"] .records-choice-chip{flex-direction:row;justify-content:flex-start;text-align:left;min-height:46px;padding:7px 18px 7px 9px;gap:7px;font-size:14px;line-height:1.3;border-radius:6px}
    #personal-space .records-day .records-choice[data-choice-group] .records-chip-icon{width:21px;height:21px}
    #personal-space .records-day .records-choice[data-choice-group] .records-chip-icon svg{width:19px;height:19px}
    #personal-space .records-day .journal-factor{padding:10px 12px;gap:12px}
    #personal-space .records-day .journal-factor-title{font-size:15px;line-height:1.35}
    #personal-space .records-day .records-rating{gap:6px}
    #personal-space .records-day .records-rating .personal-chip{min-height:55px;padding:7px 5px;gap:5px;font-size:13px}
    #personal-space .records-day .records-task-rows{gap:7px 12px}
    #personal-space .records-day .records-task-row{padding:6px 9px;gap:7px;border-radius:7px}
    #personal-space .records-day .records-task-name{font-size:14px}
    #personal-space .records-day .records-task-status{min-height:44px;padding:5px 4px;font-size:12px}
    #personal-space .records-day .records-day-text>summary{min-height:44px;padding:9px 12px;font-size:14px}
    #personal-space .records-day .records-sharing{padding:4px 12px;gap:0 16px}
    @media(max-width:1000px){#personal-space .records-day .records-choice[data-choice-group]>.personal-chips{grid-template-columns:repeat(3,minmax(0,1fr))}}
    @media(max-width:850px){
      #personal-space .records-day .journal-factor{padding:10px 8px;gap:8px}
      #personal-space .records-day .records-rating .personal-chip{min-height:65px;padding:6px 3px}
    }
    @media(max-width:650px){
      #personal-space .records-day .records-day-start{padding:14px 15px 17px;gap:12px}
      #personal-space .records-day .records-day-section>summary{padding:13px 15px 10px;min-height:52px}
      #personal-space .records-day .records-section-body{padding:0 15px 17px;gap:15px}
      #personal-space .records-day .journal-question{padding:9px 0 13px;gap:8px}
      #personal-space .records-day .records-choice[data-choice-group]>.personal-chips{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 8px}
      #personal-space .records-day .records-choice[data-choice-group] .records-choice-chip,#personal-space .records-day .records-choice[data-choice-group="helped"] .records-choice-chip{font-size:13px;min-height:48px;gap:5px;padding:7px}
      #personal-space .records-day .journal-factor{padding:9px 5px;gap:7px}
      #personal-space .records-day .records-rating{gap:4px}
      #personal-space .records-day .records-rating .personal-chip{font-size:11px;min-height:66px;padding:5px 2px}
      #personal-space .records-day .records-task-row{padding:5px 6px;gap:5px}
      #personal-space .records-day .records-task-name{font-size:13px}
    }
    @media(max-width:350px){#personal-space .records-day .records-choice[data-choice-group] .records-chip-icon{display:none}}

  `;
  document.head.append(style);
  let accountChecked=false,checkingShortcut=false;
  function menu(){
    accountChecked=true;
    window.renderPersonalFinanceNavigation?.();
  }
  const originalNoteShortcut=window.openShiftNoteFromShell;
  window.openShiftNoteFromShell=async function(){
    if(checkingShortcut||isSubmitting)return;
    if(!accountChecked){
      const shortcut=document.getElementById('submit-shortcut');
      checkingShortcut=true;if(shortcut)shortcut.disabled=true;
      try{const result=await rpc('Access');allowed=result.allowed===true;accountChecked=true;}
      catch(e){if(confirm('Could not verify which form belongs to your account. '+e.message+' Open the ordinary shift note form instead?'))return originalNoteShortcut.apply(this,arguments);return;}
      finally{checkingShortcut=false;if(shortcut)shortcut.disabled=isSubmitting;}
    }
    if(!allowed)return originalNoteShortcut.apply(this,arguments);
    document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    recordsTab='day';if(view==='personal')draw();
    navigateFromShell('personal');
  };
  window.renderShiftNoteLink=function(){
    const existing=document.getElementById('notes-submit-shift-link');
    if(view!=='notes'){existing?.remove();return;}
    const refresh=document.getElementById('refresh');if(!refresh)return;
    const link=existing||document.createElement('a');
    link.id='notes-submit-shift-link';link.className='button secondary';link.href='#submit';link.textContent='Submit shift note';
    link.onclick=event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();navigateFromShell('submit');};
    if(refresh.nextElementSibling!==link)refresh.after(link);
  };
  function wipe(){dailyDraft=null;recordsTab='day';dayOpen=new Set([0,1,2,3]);dayTextOpen.clear();dayWorkerCalendars.clear();dayWorkerPending.clear();showFactors=false;showDayPreview=false;dayMessage='';trendPeriod=4;trendOffset=0;trendWeek='';evidenceDisplay=[];excludedExport=new Set();excludedDays=new Set();exportPrivateObservations=false;version++;rows=[];loaded=false;loading=false;error='';limited=false;form=null;dirty=false;saving=false;filters={};month='';ndisSummary=null;ndisLoading=false;ndisError='';ndisRequest++;}
  const previousGo=window.go;
  const isRecordsView=v=>v==='personal';
  window.go=function(dest){
    const inside=isRecordsView(view),next=isRecordsView(dest);
    if(inside&&saving)return;
    if(inside&&!next&&dirty&&!confirm('Leave this unsaved private record?'))return;
    if(dest==='personal'&&!inside)recordsTab='day';
    if(dest==='finances'||dest==='invoicehistory'){ndisRequest++;ndisLoading=false;if(loading){version++;loading=false;}}
    const result=previousGo.apply(this,arguments);
    if(inside&&!isRecordsView(view))wipe();
    return result;
  };
  window.addEventListener('pagehide',()=>{if(isRecordsView(view)){content.replaceChildren();wipe();}});
  window.addEventListener('pageshow',event=>{if(event.persisted&&isRecordsView(view)){allowed=false;accountChecked=false;lockFinanceSession();}});
  window.addEventListener('storage',event=>{if(event.key==='georgia-support-session'||event.key===null){allowed=false;accountChecked=false;document.getElementById('finance-my-records-link')?.remove();wipe();if(isRecordsView(view)){content.replaceChildren();lockFinanceSession();}}});
  window.addEventListener('beforeunload',event=>{if(isRecordsView(view)&&(dirty||saving)){event.preventDefault();event.returnValue='';}});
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
      rows=Array.isArray(result.records)?result.records:[];limited=result.limited===true;loaded=true;if(!dailyDraft||!dirty)dailyDraft=dayDraftFor(dailyDraft?.date||today());loadNdisSummary();
    }catch(e){if(request!==version||view!=='personal')return;error=e.message;if([401,403].includes(e.status)){allowed=false;accountChecked=false;rows=[];loaded=false;document.getElementById('finance-my-records-link')?.remove();}}
    finally{if(request===version&&view==='personal'){loading=false;if(allowed&&!financeToken)window.renderPersonal();else draw();}}
  }
  const originalRefresh=window.refresh;
  window.refresh=function(){if(view==='personal'){dayWorkerCalendars.clear();dayWorkerPending.clear();loadNdisSummary(true);return refresh();}return originalRefresh.apply(this,arguments);};
  window.renderPersonal=function(){
    if(view!=='personal')return;
    if(allowed&&!financeToken){
      if(loaded||dailyDraft||rows.length)wipe();
      if(!document.getElementById('finance-unlock-form'))financeLockView();
      return;
    }
    if(!document.getElementById('personal-space')){content.innerHTML='<div id="personal-space"></div>';draw();}else if(loaded)syncSharedFinance();
    if(!loaded&&!loading&&!error)refresh();
  };
  window.lockPersonalRecords=function(){
    wipe();
    if(view==='personal'){content.replaceChildren();window.renderPersonal();}
  };
  window.renderPersonalFinanceNavigation=function(){
    if(view!=='finances'||!allowed||!financeToken||!data?.financeUnlocked)return;
    const exports=content.querySelector('.finance-workbook-link [data-record-pdf="notes"]');
    if(!exports||content.querySelector('#finance-my-records-link'))return;
    const link=document.createElement('a');link.id='finance-my-records-link';link.className='button secondary';link.href='#personal';link.textContent='My records';
    link.onclick=event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();navigateFromShell('personal');};
    exports.after(link);
  };
  new MutationObserver(()=>window.renderPersonalFinanceNavigation()).observe(content,{childList:true,subtree:true});
  function syncSharedFinance(){
    if(view!=='personal'||!financeToken)return;
    const header=document.getElementById('records-personal-header');
    if(header){header.innerHTML=recordsHeader(recordsTab);bindRecordsHeader(header);}
  }
  function loadNdisSummary(force=false){
    if(view!=='personal'||!financeToken||ndisLoading)return;
    const request=++ndisRequest,token=financeToken,key=journalMonthKey||'';
    const active=()=>view==='personal'&&ndisRequest===request&&financeToken===token;
    if(!force&&data?.financeUnlocked===true&&monthSourceData){syncSharedFinance();return;}
    ndisLoading=true;ndisError='';syncSharedFinance();
    google.script.run.withSuccessHandler(result=>{
      if(!active())return;ndisLoading=false;
      if(result?.financeUnlocked!==true||!result.journal){ndisError='The finance records could not be loaded.';syncSharedFinance();return;}
      ndisError='';applyDashboardResult(result);syncSharedFinance();if(recordsTab==='trends'||recordsTab==='messages')draw();
    }).withFailureHandler(()=>{if(!active())return;ndisLoading=false;ndisError='Claims and payments could not load. Use Refresh to retry.';syncSharedFinance();}).SUPPORT_APP_data(token,key);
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
    const own=rows.filter(r=>r.kind===kind&&!asDaily(r)&&!parsePayload(r.outcome,reviewPrefix));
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
  const recordTabs=[['day','My day'],['trends','Trends in wellbeing'],['messages','Handovers and emails']];
  let dayTextOpen=new Set();
  const autoWorkerDrafts=new WeakMap(),autoDurationDrafts=new WeakMap(),dayWorkerCalendars=new Map(),dayWorkerPending=new Map();
  const sections=['Wellbeing','Support',"Today's capacity and goals",'Observations and handover'];
  const dailyPrefix='MY_DAY_V1:';
  const reviewPrefix='MY_REVIEW_EXCERPT_V1:';
  // Keep the original three response values and their original scores.
  // Additional choices sit between those anchors, so historical trends stay comparable.
  const dayFactors=[
    ['regulation','Emotional regulation',['Harder','A bit harder','Usual','A bit easier','Easier'],[-1,-0.5,0,0.5,1],/regulat|distress|overwhelm/i,'◐'],
    ['sleep','Sleep',['Poor','Restless','Usual','Good','Restorative'],[-1,-0.5,0,0.5,1],/sleep|rested|restorative/i,'☾'],
    ['sensory','Sensory sensitivity',['More','A bit more','Usual','A bit less','Less'],[-1,-0.5,0,0.5,1],/sensory|sensitivity|noise|light|overstimulat/i,'◉'],
    ['communication','Communication',['Harder','A bit harder','Usual','A bit easier','Easier'],[-1,-0.5,0,0.5,1],/communicat|understood|AAC|fingerspell/i,'☏'],
    ['thinking','Cognitive processing',['Harder','A bit harder','Usual','A bit easier','Easier'],[-1,-0.5,0,0.5,1],/cogniti|processing|planning|thinking|decision|initiat/i,'◎'],
    ['pain','Pain',['More','A bit more','Usual','A bit less','Less'],[-1,-0.5,0,0.5,1],/pain|aching|discomfort/i,'✳'],
    ['movement','Ease of movement',['Harder','A bit harder','Usual','A bit easier','Easier'],[-1,-0.5,0,0.5,1],/movement|dystonia|spasm|mobility|physical strain/i,'↗'],
    ['fatigue','Physical fatigue',['More','A bit more','Usual','A bit less','Less'],[-1,-0.5,0,0.5,1],/fatigue|exhaust|energy|tired/i,'◒']
  ];
  const choiceLists={
    helped:['Daily tasks','Self care','Showering','Getting dressed','Domestic chores','Laundry','Cooking','Food and eating','Swallowing safely','Movement','Positioning','Pain management','Communication','Being understood','Emotional regulation','Sensory demands','Planning and initiating','Making decisions','Admin','Social connection','Appointments','Going out','Rest and pacing'],
    enabled:['Work','Write','Create','Rest','Go out','Socialise','Attend appointments','Make decisions','Complete tasks','Conserve energy','Eat a meal','Prepare food','Self care','Spend time with Myra','Have time alone','Enjoy something','Keep up with admin','Get started'],
    activities:['Domestic chores','Dishes','Laundry','Changed sheets','Cooked or prepared food','Ate','Showered','Got dressed','Brushed teeth','Dog walk','Groceries','Admin','Replied to messages','Worked','Writing','Socialised','Went outside','Attended an appointment','Rested','Creative activity','Read','Spent time with Myra'],
    unmanaged:['Domestic chores','Laundry','Preparing food','Eating','Showering','Getting dressed','Admin','Replying to messages','Work','Creative activities','Going out','Socialising','Resting'],
    priorities:['Emails, replies and messages','NDIS admin','Finances','Making appointments','Domestic chores','Laundry','Dog walk','Groceries','Self care','Showering','Getting dressed','Preparing food','Making calls','Work','Creative projects','Social commitments','Making decisions'],
    appreciation:['Being understood','Practical help','Patience','Company','Humour','Having space','Not having to explain','Getting something done','A quiet moment','Myra','Something I enjoyed'],
    observations:['Waited for me','Listened','Followed my lead','Helped me get started','Understood what I needed','Gave me space','We communicated well','I felt rushed','Overexplained','Missed how much effort it took','Something felt different'],
    appointmentChanges:['Pain','Movement','Communication','Emotional regulation','Understanding','Energy','Confidence','Practical strategies','No noticeable change'],
    tomorrow:['Domestic chores','Laundry','Prepare food','Eat','Dog walk','Groceries','Emails and replies','NDIS admin','Admin','Work','Creative things','Appointment','Go out','Socialise','Rest','Time with Myra'],
    tomorrowHelp:['Getting started','Working out priorities','Physical assistance','Communication','Emotional regulation','Making decisions','Managing fatigue','Sensory demands','Personal care','Food and eating','Getting somewhere','Finishing tasks','Giving me space']
  };
  const compactChoices={
    helped:['Self care','Domestic chores','Food and eating','Movement','Communication','Emotional regulation','Admin','Rest and pacing'],
    enabled:['Work','Write','Rest','Go out','Socialise','Attend appointments','Complete tasks','Conserve energy'],
    activities:['Domestic chores','Cooked or prepared food','Ate','Showered','Got dressed','Dog walk','Groceries','Replied to messages','Worked','Socialised'],
    unmanaged:['Domestic chores','Preparing food','Eating','Showering','Getting dressed','Admin','Work','Socialising'],
    priorities:['Emails, replies and messages','NDIS admin','Dog walk','Groceries','Finances','Domestic chores','Self care','Work'],
    appreciation:['Being understood','Practical help','Patience','Company','Humour','Having space'],
    observations:['Waited for me','Followed my lead','Understood what I needed','I felt rushed','Overexplained','Missed how much effort it took'],
    appointmentChanges:['Pain','Movement','Communication','Emotional regulation','Practical strategies','No noticeable change'],
    tomorrow:['Prepare food','Dog walk','Groceries','Emails and replies','NDIS admin','Work','Appointment','Rest'],
    tomorrowHelp:['Getting started','Physical assistance','Communication','Emotional regulation','Making decisions','Managing fatigue','Personal care']
  };
  const workerTaskLabels=typeof taskChoices!=='undefined'?taskChoices.map(t=>({'Dog walking':'Myra Care','Social activity':'Socialising','Changed sheets':'Sheet change'}[t]||t)):["Cleaning and tidying","Laundry","Sheet change","Food preparation","Admin","Myra Care","Communication","Socialising","Professional participation","Self-care"];
  const workerEnabledLabels=typeof contextChoices!=='undefined'?contextChoices.enabled.choices.map(c=>c[0]):["Communicating","Safety and self care","Domestic tasks and meals","Professional and creative pursuits","Connection","Appointments","Autonomy"];
  const workerOutingLabels=typeof outingOptions!=='undefined'?outingOptions.map(o=>o[0]):['Errands','Groceries','Dog walk','Social','Appointment','Work'];
  const workerActivityLabels=[...workerTaskLabels,...workerOutingLabels.filter(label=>!['Social','Work'].includes(label))];
  function shownChoices(key,selected=[]){
    const mirrored={helped:workerTaskLabels,enabled:workerEnabledLabels,activities:workerActivityLabels,unmanaged:workerActivityLabels,
      priorities:['Emails, replies and messages','NDIS admin','Food preparation','Cleaning and tidying','Myra Care','Groceries','Self-care','Professional participation','Appointment'],
      tomorrow:['Food preparation','Dog walk','Groceries','Emails and replies','NDIS admin','Professional participation','Appointment','Rest']};
    const primary=mirrored[key]||compactChoices[key]||choiceLists[key]||[];
    return [...new Set([...primary,...selected])];
  }
  const taskIconPaths={
    home:'M3 11l9-8 9 8M5 10v11h14V10M10 21v-7h4v7',
    laundry:'M3 3h18v18H3zM3 8h18M6 5h1M10 5h1M17 14a5 5 0 11-10 0 5 5 0 0110 0',
    food:'M5 3v7M2 3v4c0 4 6 4 6 0V3M5 11v10M16 3v18M16 3c-5 5-5 10 0 10',
    shower:'M3 18V6a4 4 0 018 0v1M8 7h6M8 10v1M11 10v2M14 10v1M5 21h14',
    clothes:'M7 3l5 2 5-2 5 5-4 4-2-2v11H8V10l-2 2-4-4z',
    dog:'M8 12c-3 0-5 3-4 6s4 3 8 1c4 2 7 2 8-1s-1-6-4-6M6 8a2 2 0 110-4 2 2 0 010 4M12 6a2 2 0 110-4 2 2 0 010 4M18 8a2 2 0 110-4 2 2 0 010 4',
    groceries:'M3 8h18l-2 13H5zM8 8l4-6 4 6M8 12v5M12 12v5M16 12v5',
    admin:'M5 4h14v17H5zM9 2h6v4H9zM8 10h2M12 10h4M8 15h2M12 15h4',
    message:'M3 4h18v12H9l-6 5zM7 8h10M7 12h7',
    work:'M8 6V3h8v3M3 6h18v15H3zM3 12h18M10 12v3h4v-3',
    writing:'M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4',
    rest:'M20 16A9 9 0 018 4a9 9 0 1012 12z',
    social:'M8 12a4 4 0 100-8 4 4 0 000 8M16 12a4 4 0 100-8M2 21v-3a6 6 0 0112 0v3M17 14a5 5 0 015 5v2',
    appointment:'M5 4h14v17H5zM8 2v4M16 2v4M5 9h14M9 14h6M12 11v6',
    care:'M12 21S2 15 2 9a5 5 0 0110-3 5 5 0 0110 3c0 6-10 12-10 12z',
    movement:'M4 12h16M15 7l5 5-5 5M9 7l-5 5 5 5'
  };
  function choiceIcon(value){
    const category=/domestic|chores|dishes|cleaning|tidying|household/i.test(value)?'home':/laundry|sheets/i.test(value)?'laundry':/food|cook|eat|meal/i.test(value)?'food':/shower/i.test(value)?'shower':/dress/i.test(value)?'clothes':/dog|myra/i.test(value)?'dog':/grocer/i.test(value)?'groceries':/email|message|communicat|understood/i.test(value)?'message':/admin|financ|decisions/i.test(value)?'admin':/work|professional/i.test(value)?'work':/writ|creat/i.test(value)?'writing':/rest|fatigue|energy/i.test(value)?'rest':/social|company|go out/i.test(value)?'social':/appointment/i.test(value)?'appointment':/self[- ]care|personal care|emotional regulation/i.test(value)?'care':/movement|physical/i.test(value)?'movement':'';
    return category?'<span aria-hidden="true" class="records-chip-icon"><svg viewBox="0 0 24 24"><path d="'+taskIconPaths[category]+'"/></svg></span>':'';
  }
  const approachChoices=["Don't mention it, write for the next person.","Mention it, expect hesitation.","Ask if I feel up to it and set a timer.","Bring enthusiasm and support."];
  const anxietyLabels=['Not recorded','None','Mild','Moderate','High','Overwhelming'];
  function parsePayload(value,prefix){try{if(typeof value!=='string'||!value.startsWith(prefix))return null;const parsed=JSON.parse(value.slice(prefix.length));return parsed&&typeof parsed==='object'?parsed:null;}catch{return null;}}
  function asDaily(row){const d=parsePayload(row?.outcome,dailyPrefix);return d&&row.kind==='evidence'&&d.date===row.record_date&&d.ratings&&d.choices&&d.notes&&d.share?{...d,id:row.id}:null;}
  function dayEntries(records=rows){return records.map(asDaily).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date));}
  function blankDay(date){return {id:crypto.randomUUID(),date,ratings:{},choices:{},notes:{},share:{},supportHours:null,appointment:false,effect:'',anxiety:0,approach:''};}
  function dayDraftFor(date,records=rows){return dayEntries(records).filter(d=>d.date===date).at(-1)||blankDay(date);}
  function supportHoursValue(value){
    if(value===null||value===undefined||String(value).trim()==='')return null;
    const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=24&&Math.abs(n*4-Math.round(n*4))<0.00001?n:null;
  }
  function supportDurationParts(value){
    const n=supportHoursValue(value);
    if(n===null)return ['',''];
    const mins=Math.round(n*60);
    return [String(Math.floor(mins/60)),String(mins%60).padStart(2,'0')];
  }
  function supportDurationValue(hours,minutes){
    if(hours===''&&minutes==='')return null;
    const h=Number(hours),m=Number(minutes);
    if(!Number.isInteger(h)||h<0||h>24||!Number.isInteger(m)||m<0||m>45||m%15!==0||h*60+m>1440)return NaN;
    return h+m/60;
  }
  function stepSupportDuration(value,unit,direction){
    const n=supportHoursValue(value)??0;
    return Math.max(0,Math.min(24,n+direction*(unit==='hours'?1:0.25)));
  }
  function daySections(d){
    const c=d.choices||{},n=d.notes||{},r=d.ratings||{};
    const add=(label,value)=>String(value??'').trim()?label+': '+value:'';
    const list=(label,key)=>add(label,(c[key]||[]).join(', '));
    return [
      [...dayFactors.map(f=>add(f[1],r[f[0]])),add('Wellbeing',n.wellbeing)].filter(Boolean).join('\n'),
      [add('Support person',n.supportPerson),supportHoursValue(d.supportHours)!==null?add('Support hours',supportHoursValue(d.supportHours)+' hrs'):'',list('Support helped with','helped'),list('Support allowed me to','enabled'),add('Support',n.support),...(d.appointment?[add('Appointment',n.appointment),add('Effectiveness',effects[d.effect]),list('What changed','appointmentChanges'),add('Outcome',n.appointmentOutcome)]:[])].filter(Boolean).join('\n'),
      [list('Things I managed','activities'),list('Things I could not manage','unmanaged'),add('Other things I could not manage',n.unmanaged),add('Priorities',(c.priorities||[]).map((v,i)=>(i+1)+'. '+v).join('; ')),add('Details',n.priorities),d.anxiety>0?add('Anxiety',anxietyLabels[d.anxiety]):'',add('How to approach this',d.approach)].filter(Boolean).join('\n'),
      [list('Appreciation','appreciation'),add('Appreciation details',n.appreciation),list('Observation','observations'),add('Observation details',n.observation),list('Tomorrow','tomorrow'),list('Support tomorrow','tomorrowHelp'),add('Tomorrow details',n.tomorrow)].filter(Boolean).join('\n')
    ];
  }
  function sharedDay(d,target){
    const included=daySections(d).filter((value,i)=>value&&d.share?.[i]?.[target]===true);
    if(target==='handover'&&d.notes?.handover?.trim())included.push(d.notes.handover.trim());
    return included.join('\n\n');
  }
  function dailyRecord(d){
    if(d.supportHours!==null&&d.supportHours!==undefined&&String(d.supportHours).trim()!==''&&supportHoursValue(d.supportHours)===null)throw Error('Enter support hours from 0 to 24 in quarter-hour increments.');
    const payload=dailyPrefix+JSON.stringify(d);
    const summary=daySections(d).filter(Boolean).join('\n\n');
    if(!summary&&!d.notes?.handover?.trim())throw Error('Add something to your day before saving.');
    if(payload.length>8000||summary.length>8000)throw Error('This record is too long. Shorten the optional comments before saving.');
    return {id:d.id,kind:'evidence',status:'done',title:'My day, '+formatDate(d.date),record_date:d.date,due_date:'',notes:summary,outcome:payload,link:'',amount_cents:null,direction:null,effectiveness:null};
  }
  function dayWorkerName(value){
    return String(value||'').replace(/\s*(?:[·•-]\s*)?MISSING NOTES?!?\s*$/i,'').split(/[·•]/)[0].trim();
  }
  function dayWorkerKey(value){
    const k=dayWorkerName(value).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    return ({elana:'ela',craig:'mr pea','mr pea':'mr pea'})[k]||k;
  }
  function dayWorkerMatch(a,b){
    const x=dayWorkerKey(a),y=dayWorkerKey(b);
    return Boolean(x&&y&&(x===y||x.startsWith(y+' ')||y.startsWith(x+' ')));
  }
  function daySupportNotes(date,calendar,notes=[]){
    return [...notes,...(calendar?.supportNotes||[])].filter(n=>dateKey(n.day||n.dateKey||n.date)===date);
  }
  function dayActiveShifts(date,calendar){
    const result=[];
    const events=(calendar?.events||[]).filter(e=>e.day&&date>=String(e.day)&&date<=String(e.until||e.day));
    const unavailable=value=>/\b(?:away|missed|cancelled|canceled|did not happen|not needed)\b/i.test(String(value||''));
    const day=(calendar?.days||[]).find(x=>Number(x.number)===Number(date.slice(8)));
    const metadata=day?.lineMetadata||{};
    const status=[...events.filter(e=>unavailable(e.type)),...Object.entries(metadata).filter(([line,m])=>unavailable(m.type)||unavailable(line)).map(([line,m])=>({...m,title:m.title||dayWorkerName(line)}))];
    const isActiveShift=e=>!/appointment|activity|outing/i.test(String(e.type||''))&&!unavailable([e.type,e.title].join(' '))&&(e.isShift===true||/regular|support|additional|changed|shift/i.test(String(e.type||'')));
    const blocked=(e,name)=>status.some(s=>dayWorkerMatch(s.title,name)&&(!s.time||!e.time||s.time===e.time));
    events.filter(e=>isActiveShift(e)||Object.values(metadata).some(m=>m.eventId&&m.eventId===e.id&&isActiveShift(m))).forEach(e=>{
      const name=dayWorkerName(e.title);if(name&&!unavailable([e.type,e.title].join(' '))&&!blocked(e,name))result.push({...e,title:name});
    });
    Object.entries(metadata).forEach(([line,m])=>{
      if(!isActiveShift(m)||unavailable(line))return;
      const name=dayWorkerName(m.title||line);
      if(name&&!blocked(m,name)&&!result.some(e=>m.eventId&&e.id===m.eventId||(!m.eventId&&dayWorkerMatch(e.title,name)&&(!m.time||m.time===e.time))))result.push({...m,title:name,id:m.eventId||''});
    });
    const unique=new Map();
    result.forEach((e,i)=>{const key=e.time&&Number.isFinite(Number(e.hours))?[dayWorkerKey(e.title),e.time,Number(e.hours)].join('|'):e.id?'id:'+e.id:'row:'+i;if(!unique.has(key))unique.set(key,e);});
    return [...unique.values()];
  }
  function daySupportNames(date,calendar,notes=[]){
    const names=[],add=value=>{const name=dayWorkerName(value);if(name&&!names.some(previous=>dayWorkerMatch(previous,name)))names.push(name);};
    daySupportNotes(date,calendar,notes).forEach(n=>add(n.worker));
    dayActiveShifts(date,calendar).forEach(e=>add(e.title));
    return names;
  }
  function daySupportHours(date,calendar,notes=[]){
    const actual=daySupportNotes(date,calendar,notes);
    const actualTotal=noteHoursFor(actual);
    const workersWithHours=actual.filter(n=>noteHoursFor([n])!==null).map(n=>n.worker);
    const scheduled=dayActiveShifts(date,calendar).filter(e=>!workersWithHours.some(worker=>dayWorkerMatch(worker,e.title)));
    const scheduledHours=scheduled.map(e=>noteHoursFor([{hours:e.hours}])).filter(n=>n!==null);
    if(actualTotal===null&&!scheduledHours.length)return null;
    const total=(actualTotal??0)+scheduledHours.reduce((a,b)=>a+b,0);
    return total<=24?supportHoursValue(Math.round(total*4)/4):null;
  }
  function calendarForDay(date){
    const key=date.slice(0,7);
    const monthKey=c=>c?.monthKey||dateKey('1 '+(c?.month||'')).slice(0,7);
    return dayWorkerCalendars.get(key)||[data?.calendar,monthSourceData?.calendar].find(c=>c&&monthKey(c)===key)||null;
  }
  function prefillSupportPerson(d){
    if(!d?.notes)return false;
    const current=d.notes.supportPerson;
    const previouslyAuto=autoWorkerDrafts.has(d)&&autoWorkerDrafts.get(d)===current;
    if(Object.prototype.hasOwnProperty.call(d.notes,'supportPerson')&&!previouslyAuto)return false;
    const value=daySupportNames(d.date,calendarForDay(d.date),existingNotes()).join(', ').slice(0,160);
    if(!value&&!previouslyAuto)return false;
    if(current===value)return false;
    d.notes.supportPerson=value;autoWorkerDrafts.set(d,value);return true;
  }
  function prefillSupportHours(d){
    if(!d||d.supportHoursManual===true)return false;
    const current=d.supportHours,previouslyAuto=autoDurationDrafts.has(d)&&autoDurationDrafts.get(d)===current;
    if(current!==null&&current!==undefined&&!previouslyAuto)return false;
    const value=daySupportHours(d.date,calendarForDay(d.date),existingNotes());
    if(value===null&&!previouslyAuto||value===current)return false;
    d.supportHours=value;autoDurationDrafts.set(d,value);return true;
  }
  function loadDayWorkerCalendar(date){
    const key=date.slice(0,7),calendar=calendarForDay(date);
    if(dayWorkerCalendars.has(key)||dayWorkerPending.has(key)||(calendar?.source==='google-calendar-and-support-notes'&&Array.isArray(calendar.events))||!window.google?.script?.run)return;
    const request=Symbol(key),token=financeToken;dayWorkerPending.set(key,request);
    const finish=result=>{
      if(dayWorkerPending.get(key)!==request)return;dayWorkerPending.delete(key);
      if(view!=='personal'||!allowed||financeToken!==token||!result||result.monthKey!==key||!Array.isArray(result.days))return;
      dayWorkerCalendars.set(key,result);
      if(saving||dailyDraft?.date.slice(0,7)!==key||recordsTab!=='day')return;
      if(prefillSupportPerson(dailyDraft)){
        const field=document.querySelector('#personal-space [data-day-note="supportPerson"]');
        if(field)field.value=dailyDraft.notes.supportPerson;
      }
      if(prefillSupportHours(dailyDraft)){
        const [hours,minutes]=supportDurationParts(dailyDraft.supportHours),n=supportHoursValue(dailyDraft.supportHours);
        const h=document.querySelector('#personal-space [data-support-hours="hours"]'),m=document.querySelector('#personal-space [data-support-hours="minutes"]');
        if(h&&m){h.value=hours;m.value=minutes;h.setCustomValidity('');m.setCustomValidity('');}
        const out=document.getElementById('records-support-hours-label');if(out)out.textContent=n===null?'Not recorded':n+' hrs';
        document.querySelectorAll('#personal-space .records-hours [data-day-hours][aria-pressed]').forEach(b=>b.setAttribute('aria-pressed',String(n!==null&&Number(b.dataset.dayHours)===n)));
      }
    };
    try{google.script.run.withSuccessHandler(finish).withFailureHandler(()=>{if(dayWorkerPending.get(key)===request)dayWorkerPending.delete(key);}).SUPPORT_APP_calendarMonth(key);}
    catch{if(dayWorkerPending.get(key)===request)dayWorkerPending.delete(key);}
  }
  function dayMarkup(){
    const d=dailyDraft;
    if(!d)return '<p class="personal-meta">Loading your private form…</p>';
    prefillSupportPerson(d);prefillSupportHours(d);
    const textField=(key,label,single=false)=>{
      const value=d.notes[key]||'',field=single?'<input type="text" maxlength="160" aria-label="'+safe(label)+'" data-day-note="'+key+'" value="'+safe(value)+'">':'<textarea rows="2" maxlength="500" aria-label="'+safe(label)+'" data-day-note="'+key+'">'+safe(value)+'</textarea>';
      return '<details class="records-day-text" data-day-text="'+key+'" '+(dayTextOpen.has(key)?'open':'')+'><summary><span>'+safe(label)+'</span><span class="records-note-filled">'+(String(value).trim()?'Has note':'')+'</span></summary><div>'+field+'</div></details>';
    };
    const chip=(key,value,selected,rank)=>'<button type="button" class="personal-chip records-choice-chip" data-day-choice="'+key+'" data-value="'+safe(value)+'" aria-pressed="'+selected+'">'+(rank>0?'<span class="records-chip-rank">'+rank+'</span>':'')+choiceIcon(value)+'<span>'+safe(value)+'</span>'+(selected&&rank<=0?'<span aria-hidden="true" class="records-chip-check">✓</span>':'')+'</button>';
    const group=(key,label,ranked=false)=>{
      const selected=d.choices[key]||[],visible=shownChoices(key,selected);
      return '<div class="records-choice journal-question" data-choice-group="'+key+'" role="group" aria-labelledby="journal-question-'+key+'"><div class="journal-question-title" id="journal-question-'+key+'">'+safe(label)+'</div><div class="personal-chips">'+visible.map(v=>chip(key,v,selected.includes(v),ranked?selected.indexOf(v)+1:0)).join('')+'</div></div>';
    };
    const rating=f=>'<div class="records-choice records-factor journal-factor" role="group" aria-labelledby="journal-factor-'+f[0]+'"><div class="journal-factor-title" id="journal-factor-'+f[0]+'"><span class="records-factor-icon" aria-hidden="true">'+safe(f[5])+'</span><span>'+safe(f[1])+'</span></div><div class="records-rating">'+f[2].map((v,i)=>'<button type="button" class="personal-chip" data-day-rating="'+f[0]+'" data-score="'+f[3][i]+'" data-value="'+safe(v)+'" aria-pressed="'+(d.ratings[f[0]]===v)+'"><span class="records-score-symbol" aria-hidden="true"><i>'+['−−','−','•','+','++'][i]+'</i></span><span>'+safe(v)+'</span></button>').join('')+'</div></div>';
    const share=i=>'<div class="records-sharing"><label><input type="checkbox" data-day-share="'+i+'" data-target="handover" '+(d.share[i]?.handover?'checked':'')+'> Include in handover</label><label><input type="checkbox" data-day-share="'+i+'" data-target="sunday" '+(d.share[i]?.sunday?'checked':'')+'> Include in Sunday email</label></div>';
    const panel=(i,body)=>'<details class="records-day-section" id="journal-section-'+i+'" data-day-panel="'+i+'" '+(dayOpen.has(i)?'open':'')+'><summary><span class="records-section-number" aria-hidden="true">'+(i+1)+'</span><span>'+safe(sections[i])+'</span></summary><div class="records-section-body">'+body+share(i)+'</div></details>';
    const wellbeing='<div class="records-rating-grid">'+dayFactors.map(rating).join('')+'</div>'+textField('wellbeing','Anything else about how I feel.');
    const appointment='<label class="records-inline"><input type="checkbox" data-day-appointment '+(d.appointment?'checked':'')+'> I had an appointment.</label>'+(d.appointment?textField('appointment','Appointment or practitioner',true)+'<fieldset class="records-choice"><legend>How effective was it?</legend><div class="personal-chips">'+Object.entries(effects).map(([key,value])=>'<button type="button" class="personal-chip" data-day-effect="'+key+'" aria-pressed="'+(d.effect===key)+'">'+safe(value)+'</button>').join('')+'</div></fieldset>'+group('appointmentChanges','What did the appointment affect?')+textField('appointmentOutcome','What changed, or what did not?'):'');
    const hours=supportHoursValue(d.supportHours);
    const notesForDay=existingNotes().filter(n=>noteDate(n)===d.date);
    const recorded=noteHoursFor(notesForDay);
    const knownWorkers=typeof workerNames==='function'?workerNames():[];
    const suggestedWorkers=[...new Set([...notesForDay.map(n=>n.worker),...knownWorkers,...existingNotes().map(n=>n.worker)].filter(n=>typeof n==='string'&&n.trim()).map(n=>n.trim()))].slice(0,60);
    const supportPersonMarkup='<label class="records-day-person">Support person<input type="text" aria-label="Support person" data-day-note="supportPerson" list="records-support-person-options" maxlength="160" placeholder="Name or names" value="'+safe(d.notes.supportPerson||'')+'"><datalist id="records-support-person-options">'+suggestedWorkers.map(name=>'<option value="'+safe(name)+'"></option>').join('')+'</datalist></label>';
    const [wholeHours,minutes]=supportDurationParts(d.supportHours);
    const durationUnit=(unit,value,max,step)=>'<div class="records-duration-unit"><div class="records-duration-control"><input id="records-duration-'+unit+'" type="number" inputmode="numeric" min="0" max="'+max+'" step="'+step+'" data-support-hours="'+unit+'" value="'+safe(value)+'" placeholder="00"><div class="records-duration-arrows"><button type="button" data-duration-step="1" data-unit="'+unit+'" aria-label="Increase '+unit+'">▴</button><button type="button" data-duration-step="-1" data-unit="'+unit+'" aria-label="Decrease '+unit+'">▾</button></div></div><label for="records-duration-'+unit+'">'+(unit==='hours'?'Hours':'Minutes')+'</label></div>';
    const hoursMarkup='<fieldset class="records-choice records-hours"><legend>Support hours</legend><div class="records-hours-top">'+durationUnit('hours',wholeHours,24,1)+durationUnit('minutes',minutes,45,15)+'</div><output id="records-support-hours-label">'+(hours===null?'Not recorded':safe(hours)+' hrs')+'</output><div class="personal-chips">'+[0,2,4,6,8].map(v=>'<button type="button" class="personal-chip" data-day-hours="'+v+'" aria-pressed="'+(hours===v)+'">'+v+' h</button>').join('')+'</div>'+(recorded!==null?'<p class="personal-meta">Submitted shift notes record '+safe(recorded)+' hours. '+(supportHoursValue(recorded)!==null?'<button type="button" class="textbutton" data-day-hours="'+recorded+'" data-hours-source="recorded">Use this amount</button>':'')+'</p>':'')+'<button type="button" class="textbutton" data-clear-hours>Clear</button></fieldset>';
    const support=group('helped','What did support help me with?')+group('enabled','What did support allow me to do?')+textField('support','Something support made possible.')+appointment;
    const taskStatus=(key,value,label)=>'<button type="button" class="personal-chip records-task-status" data-day-choice="'+key+'" data-value="'+safe(value)+'" aria-pressed="'+(d.choices[key]||[]).includes(value)+'" aria-label="'+safe(value+', '+label)+'">'+label+'</button>';
    const taskRows=[...new Set([...shownChoices('activities',d.choices.activities||[]),...shownChoices('unmanaged',d.choices.unmanaged||[])])];
    const dailyTasks='<fieldset class="records-choice records-task-matrix"><legend>What did I manage today?</legend><div class="records-task-rows">'+taskRows.map(value=>'<div class="records-task-row"><span class="records-task-name">'+choiceIcon(value)+'<span>'+safe(value)+'</span></span>'+taskStatus('activities',value,'Managed')+taskStatus('unmanaged',value,'Not managed')+'</div>').join('')+'</div></fieldset>';
    const capacity=dailyTasks+textField('unmanaged','Anything I could not manage.')+'<p class="personal-meta">Select in order of priority.</p>'+group('priorities','What am I putting off?',true)+textField('priorities','Anything specific.')+'<div class="records-range"><label>Anxiety about these things <output id="records-anxiety-label">'+safe(anxietyLabels[d.anxiety]||anxietyLabels[0])+'</output><input type="range" min="0" max="5" step="1" data-day-anxiety value="'+Number(d.anxiety||0)+'"></label><div class="records-range-labels"><span>Skip</span><span>None</span><span>Moderate</span><span>Overwhelming</span></div></div><fieldset class="records-choice"><legend>How I want this approached</legend><div class="personal-chips">'+[...new Set([...approachChoices,...(d.approach?[d.approach]:[])])].map(v=>'<button type="button" class="personal-chip" data-day-approach="'+safe(v)+'" aria-pressed="'+(d.approach===v)+'">'+safe(v)+'</button>').join('')+'</div></fieldset>';
    const observations=textField('appreciation','A thing I am appreciative of')+textField('observation','An observation about my support person')+'<h3>Tomorrow</h3>'+group('tomorrow','What do I want or need to do?')+group('tomorrowHelp','What might I need help with?')+textField('tomorrow','Anything specific.')+'<div class="records-handover-note">'+textField('handover','For the next person')+'</div>';
    const dayDateLabel=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'));
    const dayDateMarkup='<div class="records-day-date"><span>Date</span><div class="records-date-display"><button type="button" data-day-date-step="-1" aria-label="Previous day">‹</button><button type="button" data-change-day-date aria-label="Choose date, '+safe(dayDateLabel)+'"><time datetime="'+safe(d.date)+'">'+safe(dayDateLabel)+'</time></button><button type="button" data-day-date-step="1" aria-label="Next day">›</button><input type="date" aria-label="Date" tabindex="-1" data-day-date value="'+safe(d.date)+'"></div></div>';
    const journalNav='<nav class="journal-nav" aria-label="Daily journal sections">'+['Wellbeing','Support','Capacity','Handover'].map((label,i)=>'<button type="button" data-day-jump="'+i+'" aria-controls="journal-section-'+i+'" aria-label="Go to '+safe(sections[i])+'"><span>0'+(i+1)+'</span><span>'+label+'</span></button>').join('')+'</nav>';
    return '<section class="personal-section records-day"><header><div><h2>My day</h2><p>Everything is optional.</p></div></header><form data-daily-form><div class="records-day-start">'+dayDateMarkup+hoursMarkup+supportPersonMarkup+'</div>'+journalNav+panel(0,wellbeing)+panel(1,support)+panel(2,capacity)+panel(3,observations)+'<div class="records-save-row"><p role="status">'+safe(dayMessage)+'</p><button type="button" class="personal-action" data-day-preview>Review sharing</button><button type="submit" class="personal-action primary" '+(saving?'disabled':'')+'>'+(saving?'Saving…':'Save my day')+'</button></div></form>'+(showDayPreview?'<div class="records-preview"><h3>Handover draft</h3><pre>'+safe(sharedDay(d,'handover')||'Nothing selected.')+'</pre><h3>Sunday email draft</h3><pre>'+safe(sharedDay(d,'sunday')||'Nothing selected.')+'</pre><p class="personal-meta">Private records are not transmitted automatically by this form.</p></div>':'')+'</section>';
  }
  function dateKey(raw){
    const str=String(raw||'').trim(),iso=str.match(/^\d{4}-\d{2}-\d{2}/);if(iso)return iso[0];
    const local=str.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
    if(local){const value=local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0');return Number.isNaN(Date.parse(value))?'':value;}
    const named=str.match(/^(\d{1,2})\s+([A-Za-z]+)[,\s]+(\d{4})$/);
    if(named){const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'],index=months.indexOf(named[2].slice(0,3).toLowerCase());if(index>=0)return named[3]+'-'+String(index+1).padStart(2,'0')+'-'+named[1].padStart(2,'0');}
    const t=Date.parse(str);if(!Number.isFinite(t))return '';const d=new Date(t);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  function weekKey(raw){const date=dateKey(raw);if(!date)return '';const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);}
  function weekKeys(count,now=today()){const end=weekKey(now);return Array.from({length:count},(_,i)=>{const d=new Date(end+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-7*(count-1-i));return d.toISOString().slice(0,10);});}
  function personalScore(d,f){const i=f[2].indexOf(d.ratings?.[f[0]]);return i<0?null:f[3][i];}
  function workerScore(n,f){
    const key={pain:'pain',movement:'movement',fatigue:'energy',sleep:'sleep',sensory:'sensory',thinking:'cognition',communication:'communication',regulation:'emotionalRegulation'}[f[0]];
    if(!key)return null;
    const raw=String(n.wellbeing?.[key]??n[key]??'').trim().toLowerCase();
    // Only compare explicitly recorded relative ratings, never infer from prose or absence.
    if(/^(?:usual|as usual|ordinary|same as usual)$/.test(raw))return 0;
    if(/^(?:better|better than usual)$/.test(raw))return 1;
    if(/^(?:worse|worse than usual)$/.test(raw))return -1;
    return null;
  }
  const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
  function noteDate(n){return dateKey(n.dateKey)||dateKey(n.date);}
  function existingNotes(){return monthSourceData?.notes||data?.notes||[];}
  function noteHoursFor(notes){
    const seen=new Set(),hours=[];
    for(const note of notes){const id=note.row!=null?'row:'+note.row:JSON.stringify([note.worker,note.date,note.hours,note.text]);if(seen.has(id))continue;seen.add(id);
      const raw=String(note.hours??'').trim().match(/^(\d+(?:\.\d+)?)(?:\s*(?:h|hr|hrs|hours?))?$/i);const n=raw?Number(raw[1]):null;if(n!==null&&Number.isFinite(n)&&n>=0&&n<=24)hours.push(n);}
    return hours.length?Math.round(hours.reduce((a,b)=>a+b,0)*100)/100:null;
  }
  function weeklyHours(entries,notes,weeks){
    return weeks.map(week=>{const values=entries.filter(d=>weekKey(d.date)===week).map(d=>supportHoursValue(d.supportHours)).filter(v=>v!==null);return {values:[values.length?values.reduce((a,b)=>a+b,0):null,noteHoursFor(notes.filter(n=>weekKey(noteDate(n))===week))]};});
  }
  function evidenceMatches(entries,notes,f,week){
    const byDay=new Map(entries.filter(d=>weekKey(d.date)===week&&(personalScore(d,f)!==null||daySections(d).some(v=>f[4].test(v)))).map(d=>[d.date,d]));
    const matches=[];
    for(const n of notes){
      const date=noteDate(n),d=byDay.get(date);
      if(!d)continue;
      const text=String(n.text||n.detail||'');
      const segments=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('en-AU',{granularity:'sentence'}).segment(text),entry=>entry.segment):(text.match(/[^.!?\n]+(?:[.!?]+|$)/g)||[]);
      for(let index=0;index<segments.length;index++){
        const sentence=segments[index].trim();if(!sentence||!f[4].test(sentence))continue;
        const sourceId=Number.isSafeInteger(Number(n.row))&&Number(n.row)>=2?Number(n.row):null;
        matches.push({key:[d.id,sourceId||n.worker,date,index,f[0]].join('|'),personalId:d.id,date,worker:String(n.worker||'Not recorded'),noteRow:sourceId,factor:f[1],personal:d.ratings[f[0]]||daySections(d).flatMap(v=>v.split('\n')).find(v=>f[4].test(v))||'',sentence});
      }
    }
    return matches.slice(0,60);
  }
  function reviewEntries(){return rows.map(r=>{const v=parsePayload(r.outcome,reviewPrefix);return v?{...v,id:r.id}:null;}).filter(Boolean);}
  function barChart(series,labels,rowsData,relative=true){
    const max=relative?1:Math.max(1,...rowsData.flatMap(r=>r.values).filter(Number.isFinite)),colors=['#94b2c8','#527da3','#a5bda2','#42857f'];
    return '<div class="records-chart" role="table" aria-label="Weekly comparison"><div class="records-chart-legend">'+series.map((label,i)=>'<span><i style="background:'+colors[i%4]+'"></i>'+safe(label)+'</span>').join('')+'</div><div class="records-chart-axis"><span></span><span>'+ (relative?'Worse than usual':'0')+'</span><span>'+(relative?'Usual':'')+'</span><span>'+(relative?'Better than usual':safe(max))+'</span></div>'+rowsData.map((r,i)=>'<div class="records-chart-row"><span class="records-chart-label">'+safe(labels[i])+'</span><div class="records-chart-bars">'+r.values.map((v,j)=>'<div class="records-chart-track '+(relative?'relative':'')+'" title="'+safe(series[j]+': '+(Number.isFinite(v)?v.toFixed(2):'Not recorded'))+'">'+(Number.isFinite(v)?'<span class="records-bar" style="background:'+colors[j%4]+';left:'+ (relative?(v<0?50-Math.abs(v)*50:50):0)+'%;width:'+Math.max(v===0?0.6:0.4,Math.abs(v)/max*(relative?50:100))+'%"></span>':'<span class="records-chart-missing">Not recorded</span>')+'</div>').join('')+'</div></div>').join('')+'</div>';
  }
  const riskTopics=[['Pain and injury',/pain|injur|spasm|physical strain/i],['Swallowing',/swallow|chok|aspirat/i],['Exhaustion',/fatigue|exhaust|tired/i],['Communication difficulties',/communicat|AAC|fingerspell/i],['Emotional distress',/distress|anxious|anxiety|overwhelm/i],['Support gaps',/without support|support unavailable|cancelled shift|no support|unmet/i]];
  const goalTopic=goal=>{
    if(/communicat/i.test(goal))return /communicat|AAC|fingerspell/i;
    if(/physical|health|movement|mobility/i.test(goal))return /movement|pain|physio|position|physical/i;
    if(/emotion|wellbeing|psychosocial/i.test(goal))return /mood|emotion|distress|anxiety|psycholog/i;
    if(/relationship|community|social/i.test(goal))return /social|community|friend|outings?/i;
    if(/work|professional|economic|skill|creative/i.test(goal))return /work|professional|creativ|writing|participat/i;
    if(/home|daily|self care/i.test(goal))return /daily|home|domestic|laundry|shower|cook|food|self care/i;
    return null;
  };
  function topicEvidence(notes,pattern,week){
    if(!pattern)return [];
    return notes.filter(n=>weekKey(noteDate(n))===week).flatMap(n=>{
      const text=String(n.text||n.detail||'');
      const sentences=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('en-AU',{granularity:'sentence'}).segment(text),v=>v.segment):[text];
      return sentences.filter(x=>pattern.test(x)).map(sentence=>({sentence:sentence.trim(),worker:String(n.worker||'Not recorded'),date:noteDate(n),row:Number.isSafeInteger(Number(n.row))&&Number(n.row)>=2?Number(n.row):null}));
    });
  }
  function goalRiskMarkup(entries,notes,display){
    const plan=data?.financeUnlocked?data.planExpenditure:null;
    const goals=[...new Set((plan?.needs||[]).flatMap(n=>(n.supports||[]).map(r=>String(goalDisplayText(r.goal)||r.goal||'').trim())).filter(Boolean))];
    const quote=m=>'<p class="records-quote">'+safe(m.sentence)+'</p><p class="personal-meta">'+safe(m.worker)+' · '+safe(formatDate(m.date))+(m.row?' · <a href="/note.html?noteRow='+m.row+'" target="_blank" rel="noopener">Original note</a>':'')+'</p>';
    const risks=riskTopics.map(([name,re])=>({name,re,values:display.map(w=>{const ns=notes.filter(n=>weekKey(noteDate(n))===w);return ns.length?ns.filter(n=>re.test(String(n.text||n.detail||''))).length:null;})}));
    const goalDetails=goals.map(goal=>{
      const pattern=goalTopic(goal),matches=topicEvidence(notes,pattern,trendWeek);
      const personal=entries.filter(d=>weekKey(d.date)===trendWeek).map(d=>({date:d.date,text:[daySections(d)[1],daySections(d)[2]].filter(Boolean).join('\n')})).filter(x=>pattern&&pattern.test(x.text));
      return '<details class="personal-card"><summary>'+safe(goal)+'</summary><h3>Support and capacity in my records</h3>'+(personal.length?personal.slice(0,4).map(x=>'<p class="personal-meta">'+safe(formatDate(x.date))+'</p><p>'+safe(x.text)+'</p>').join(''):'<p class="personal-meta">No matched personal records for this week.</p>')+'<h3>Related worker evidence</h3>'+(matches.length?matches.slice(0,4).map(quote).join(''):'<p class="personal-meta">No topic matches found in loaded notes.</p>')+'</details>';
    }).join('');
    const riskDetails=risks.map(r=>{
      const matches=topicEvidence(notes,r.re,trendWeek),protective=matches.filter(m=>/support|assist|help|supervis/i.test(m.sentence)),gaps=matches.filter(m=>/without|unable|unavailable|cancel|unmet/i.test(m.sentence));
      return '<details class="personal-card"><summary>'+safe(r.name)+'</summary><h3>Related support observations</h3>'+(protective.length?protective.slice(0,3).map(quote).join(''):'<p class="personal-meta">No explicit support sentences found.</p>')+'<h3>Possible gaps and unmet needs</h3>'+(gaps.length?gaps.slice(0,3).map(quote).join(''):'<p class="personal-meta">No matching gap statements found.</p>')+'</details>';
    }).join('');
    return '<h3>Evidence by existing NDIS goal</h3>'+(goalDetails||'<p class="personal-meta">No goal wording loaded from Estimated needs.</p>')+'<h3>Recurring risk-related mentions</h3>'+barChart(display.map(formatDate),risks.map(r=>r.name),risks,false)+'<p class="personal-meta">Counts are notes mentioning the topic, not confirmed incidents. The extracts are suggested matches for your review, not judgments about cause or support effectiveness.</p>'+riskDetails;
  }
  function trendMarkup(){
    const entries=dayEntries(),notes=existingNotes(),weeks=weekKeys(trendPeriod),display=weeks.slice(Math.max(0,weeks.length-trendOffset-4),weeks.length-trendOffset);
    if(!display.includes(trendWeek))trendWeek=display.at(-1);
    const weekly=dayFactors.map(f=>({values:display.map(w=>mean(entries.filter(d=>weekKey(d.date)===w).map(d=>personalScore(d,f)).filter(v=>v!==null)))}));
    const comparison=dayFactors.map(f=>({values:[mean(entries.filter(d=>weekKey(d.date)===trendWeek).map(d=>personalScore(d,f)).filter(v=>v!==null)),mean(notes.filter(n=>weekKey(noteDate(n))===trendWeek).map(n=>workerScore(n,f)).filter(v=>v!==null))]}));
    const matching=evidenceMatches(entries,notes,dayFactors.find(f=>f[0]===trendFactor)||dayFactors[0],trendWeek),kept=reviewEntries();
    evidenceDisplay=matching;
    const option=(value,label,selected)=>'<option value="'+safe(value)+'" '+(String(value)===String(selected)?'selected':'')+'>'+safe(label)+'</option>';
    const supportHours=weeklyHours(entries,notes,display);
    const appointments=entries.filter(d=>d.appointment&&d.date>=weeks[0]).map(d=>({date:d.date,name:d.notes.appointment||'Not specified',effect:d.effect||'unknown',outcome:d.notes.appointmentOutcome||''})).concat(rows.filter(r=>r.kind==='appointment'&&r.record_date>=weeks[0]).map(r=>({date:r.record_date,name:r.title,effect:r.effectiveness||'unknown',outcome:r.outcome||''})));
    const names=[...new Set(appointments.map(a=>a.name))];
    const participation=display.map(w=>{const ds=entries.filter(d=>weekKey(d.date)===w);return {values:[ds.length?ds.filter(d=>(d.choices.activities||[]).length>0).length:null,ds.length?ds.filter(d=>dayFactors.some(f=>{const score=personalScore(d,f);return score!==null&&score<0;})).length:null]};});
    const intro='<div class="records-trend-controls"><label>Period<select data-trend-period>'+[[4,'Month'],[13,'3 months'],[26,'6 months'],[52,'Year']].map(v=>option(v[0],v[1],trendPeriod)).join('')+'</select></label><button type="button" class="personal-action" data-trend-older '+(trendOffset+4>=weeks.length?'disabled':'')+'>‹ Earlier</button><span>'+safe(formatDate(display[0]))+' to '+safe(formatDate(display.at(-1)))+'</span><button type="button" class="personal-action" data-trend-newer '+(!trendOffset?'disabled':'')+'>Later ›</button></div>';
    const dayExportOptions=exportParts.has('My daily records')?'<div><h3>Choose daily records</h3>'+entries.filter(d=>d.date>=weeks[0]).map(d=>'<label class="records-inline"><input type="checkbox" data-export-day="'+safe(d.id)+'" '+(excludedDays.has(d.id)?'':'checked')+'> '+safe(formatDate(d.date))+'</label>').join('')+'<label class="records-inline"><input type="checkbox" data-export-private-observation '+(exportPrivateObservations?'checked':'')+'> Include private support-person observations</label></div>':'';
    const selected=kept.map(m=>'<label class="records-inline"><input type="checkbox" data-export-match="'+safe(m.id)+'" '+(excludedExport.has(m.id)?'':'checked')+'> '+safe(m.factor)+' · '+safe(formatDate(m.date))+' · '+safe(m.worker)+'</label><p class="records-quote">'+safe(m.sentence)+'</p>').join('');
    return '<section class="personal-section"><h2>Trends in wellbeing</h2>'+intro+barChart(display.map(formatDate),dayFactors.map(f=>f[1]),weekly)+'<p class="personal-meta">Each weekly average uses only recorded answers. Zero represents usual. Unrecorded values are not treated as zero.</p></section>'+
      '<section class="personal-section"><h2>My observations and worker observations</h2><label>Week<select data-trend-week>'+display.map(w=>option(w,formatDate(w),trendWeek)).join('')+'</select></label>'+barChart(['My observations','Worker ratings'],dayFactors.map(f=>f[1]),comparison)+'<p class="personal-meta">Only explicitly comparable ratings are included. Missing observations do not indicate an absence of difficulty.</p></section>'+
      '<section class="personal-section"><h2>Participation and wellbeing</h2>'+barChart(['Days with activities','Days with a worse factor'],display.map(formatDate),participation,false)+'</section>'+
      '<section class="personal-section"><h2>Support hours</h2>'+barChart(['My recorded hours','Hours in worker notes'],display.map(formatDate),supportHours,false)+'<p class="personal-meta">Totals include only recorded hours. Missing entries are not counted as zero.</p></section>'+
      '<section class="personal-section"><h2>Appointment effectiveness</h2>'+(names.length?barChart(['Helpful','Partly helpful','Not helpful or harder','Too early to tell'],names.map(x=>x),names.map(name=>({values:['helpful','partly','not_helpful','unknown'].map(k=>appointments.filter(a=>a.name===name&&(k==='not_helpful'?['not_helpful','worse'].includes(a.effect):a.effect===k)).length)})),false)+appointments.map(a=>'<details><summary>'+safe(formatDate(a.date))+' · '+safe(a.name)+' · '+safe(effects[a.effect]||effects.unknown)+'</summary><p>'+safe(a.outcome)+'</p></details>').join(''):'<p class="personal-meta">No recorded appointment outcomes in this period.</p>')+'</section>'+
      (data?.financeUnlocked&&data.planExpenditure?planNeedsPanel(data.planExpenditure):'<section class="personal-section"><h2>Estimated needs</h2><p class="personal-meta">Waiting for the funding records.</p></section>')+
      '<section class="personal-section"><h2>Goals and risks</h2>'+goalRiskMarkup(entries,notes,display)+'<details><summary>My recorded goals and risks</summary>'+section('goal')+section('risk')+'</details>'+'<p class="personal-meta">Related sentences can be selected below; a mention is not an established incident or evidence of causality.</p></section>'+
      '<section class="personal-section"><h2>Related evidence</h2><div class="records-trend-controls"><label>Factor<select data-trend-factor>'+dayFactors.map(f=>option(f[0],f[1],trendFactor)).join('')+'</select></label><label>Week<select data-trend-week>'+display.map(w=>option(w,formatDate(w),trendWeek)).join('')+'</select></label></div>'+
      (matching.length?matching.map((m,index)=>{const previous=kept.find(r=>r.key===m.key);return '<article class="personal-card"><p class="personal-meta">'+safe(formatDate(m.date))+' · '+safe(m.factor)+'</p><strong>My record</strong><p>'+safe(m.personal)+'</p><strong>Related shift note sentence</strong><p class="records-quote">'+safe(m.sentence)+'</p><p class="personal-meta">'+safe(m.worker)+(m.noteRow?' · <a href="/note.html?noteRow='+m.noteRow+'" target="_blank" rel="noopener">Open original</a>':'')+'</p><button type="button" class="personal-action" data-keep-match="'+index+'" '+(previous?'disabled':'')+'>'+(previous?'Kept for review':'Keep for review')+'</button></article>';}).join(''):'<p class="personal-meta">No same-day matching sentences are available for this factor and week.</p>')+'</section>'+
      '<section class="personal-section"><h2>Prepare for my NDIS review</h2><p>Choose the excerpts to include. Excluding them here does not change any original records.</p>'+(selected||'<p class="personal-meta">No saved evidence extracts yet.</p>')+'<div class="records-sharing">'+['Weekly trends','Differences in observations','Participation and wellbeing','Support hours','Appointment effectiveness','Goals and risks','My daily records'].map(label=>'<label><input type="checkbox" data-export-part="'+safe(label)+'" '+(exportParts.has(label)?'checked':'')+'> '+safe(label)+'</label>').join('')+'</div>'+dayExportOptions+'<button type="button" class="personal-action primary" data-export-review>Export review document</button></section>';
  }
  function messageMarkup(){
    const entries=dayEntries(),current=weekKey(today()),recent=entries.filter(d=>d.date>=current&&d.date<=today());
    const drafts=target=>recent.map(d=>({date:d.date,text:sharedDay(d,target)})).filter(x=>x.text);
    const next=drafts('handover'),sunday=drafts('sunday');
    const renderDraft=(name,items,target)=>'<section class="personal-section"><h2>'+safe(name)+'</h2><p class="personal-meta">Pending content from approved selections, not sent.</p>'+(items.length?items.map(x=>'<article class="personal-card"><caption>'+safe(formatDate(x.date))+'</caption><p>'+safe(x.text)+'</p><button type="button" class="personal-action" data-edit-draft="'+safe(x.date)+'">Edit source selections</button></article>').join(''):'<p class="personal-meta">Nothing selected.</p>')+'<button type="button" class="personal-action" data-copy-draft="'+target+'" '+(!items.length?'disabled':'')+'>Copy draft</button></section>';
    const handovers=monthSourceData?.handovers||data?.handovers||[];
    return renderDraft('Next handover',next,'handover')+renderDraft('Sunday email',sunday,'sunday')+'<section class="personal-section"><h2>Recorded handovers</h2>'+(handovers.length?handovers.slice(0,30).map(h=>'<details><summary>'+safe(h.date||'')+' · '+safe(h.worker||'')+'</summary><p>'+safe(h.comment||'')+'</p></details>').join(''):'<p class="personal-meta">No handover records loaded.</p>')+'<p class="personal-meta">Existing handover records are not delivery receipts. Sent email history and automatic inclusion of private sections have not yet been connected.</p></section>';
  }
  function exportReview(){
    const entries=dayEntries().filter(d=>d.date>=weekKeys(trendPeriod)[0]&&!excludedDays.has(d.id));
    const kept=reviewEntries().filter(m=>!excludedExport.has(m.id));
    const root=document.getElementById('personal-space');
    const titles=['Trends in wellbeing','My observations and worker observations','Participation and wellbeing','Support hours','Appointment effectiveness','Goals and risks'];
    const flags=['Weekly trends','Differences in observations','Participation and wellbeing','Support hours','Appointment effectiveness','Goals and risks'];
    const charts=Array.from(root.querySelectorAll('#records-tab-content > .personal-section')).filter(el=>titles.includes(el.querySelector('h2')?.textContent)).filter(el=>exportParts.has(flags[titles.indexOf(el.querySelector('h2')?.textContent)])).map(el=>{const copy=el.cloneNode(true);copy.querySelectorAll('button,input,select').forEach(x=>x.remove());if(el.querySelector('h2')?.textContent==='Goals and risks')copy.querySelectorAll('details').forEach(x=>x.remove());return copy.outerHTML;}).join('');
    const extracts=kept.map(m=>'<article><h3>'+safe(m.factor)+' · '+safe(formatDate(m.date))+'</h3><p>My record: '+safe(m.personal)+'</p><blockquote>'+safe(m.sentence)+'</blockquote><p>'+safe(m.worker)+(m.noteRow?' · <a href="'+location.origin+'/note.html?noteRow='+Number(m.noteRow)+'">Original record</a>':'')+'</p></article>').join('');
    const own=exportParts.has('My daily records')?entries.map(d=>'<article><h3>'+safe(formatDate(d.date))+'</h3><pre>'+safe(daySections(exportPrivateObservations?d:{...d,notes:{...d.notes,observation:''},choices:{...d.choices,observations:[]}}).filter(Boolean).join('\n\n'))+'</pre></article>').join(''):'';
    const html='<!doctype html><meta charset="utf-8"><title>My NDIS review evidence</title><style>body{font-family:system-ui;color:#24484c;max-width:1000px;margin:2rem auto;padding:1rem}article,section{break-inside:avoid;margin:1rem 0}pre,p,blockquote{white-space:pre-wrap}.records-chart-row{display:grid;grid-template-columns:170px 1fr;gap:8px}.records-chart-track{height:14px;position:relative;background:#f0f4f3;margin:3px}.records-bar{position:absolute;height:10px;top:2px}.records-chart-legend{display:flex;gap:12px}.records-chart-legend i{display:inline-block;width:10px;height:10px}.records-chart-axis{display:none}.records-chart-missing{font-size:10px}</style><h1>My NDIS review evidence</h1><p>Period: '+safe(formatDate(weekKeys(trendPeriod)[0]))+' to '+safe(formatDate(today()))+'</p>'+charts+'<h2>Selected evidence extracts</h2>'+extracts+own;
    const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='My NDIS review evidence.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function tabsMarkup(active){return '<nav class="records-tabs" aria-label="My records tabs">'+recordTabs.map(([key,label])=>'<button type="button" data-record-tab="'+key+'" '+(active===key?'aria-current="page"':'')+'>'+safe(label)+'</button>').join('')+'</nav>';}
  function recordsHeader(active){return '<div class="records-shared-header">'+tabsMarkup(active)+'</div>';}
  function switchRecordsTab(key){
    if(!recordTabs.some(t=>t[0]===key)||saving)return;
    
    recordsTab=key;if(view!=='personal'){window.go('personal');return;}draw();
  }
  function bindRecordsHeader(root){
    root.querySelectorAll('[data-record-tab]').forEach(b=>b.onclick=()=>switchRecordsTab(b.dataset.recordTab));
    const monthInput=root.querySelector('[data-record-month]');if(monthInput)monthInput.onchange=e=>{if(!e.target.value)return;if(view==='personal'){journalMonthKey=e.target.value;loadNdisSummary(true);}else loadAppMonth(e.target.value);};
  }
  function main(){
    if(recordsTab==='trends')return trendMarkup()+'<details class="personal-section"><summary>Other private records</summary>'+section('evidence')+section('finance')+section('admin')+'</details>';
    if(recordsTab==='messages')return messageMarkup();
    return dayMarkup();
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
    if(!loaded&&loading){el.innerHTML='';el.setAttribute('aria-busy','true');return;}
    el.removeAttribute('aria-busy');
    if(!allowed){el.innerHTML=card('My records','<p>This area is only available to Georgia’s verified account.</p>'+notice+button('Try again','data-retry'));wire(el);return;}
    if(!loaded){el.innerHTML=card('My records',notice+button('Try again','data-retry'));wire(el);return;}
    if(!dailyDraft)dailyDraft=dayDraftFor(today());
    let body=document.getElementById('records-tab-content');
    if(!body){
      el.innerHTML='<div id="records-personal-header">'+recordsHeader(recordsTab)+'</div><div id="records-tab-content"></div>';
      body=document.getElementById('records-tab-content');bindRecordsHeader(el);
    }else{
      const header=document.getElementById('records-personal-header');
      if(header&&header.querySelector('[aria-current=page]')?.dataset.recordTab!==recordsTab){header.innerHTML=recordsHeader(recordsTab);bindRecordsHeader(header);}
    }
    body.innerHTML=notice+
      (limited?'<p role="status" class="personal-alert">Showing the newest 1,000 records. Earlier entries may not be included.</p>':'')+
      (loading?'<p role="status">Refreshing…</p>':'')+main();
    wire(el);el.querySelectorAll('[data-day-panel]').forEach(p=>p.addEventListener('toggle',()=>{if(!p.isConnected)return;const i=Number(p.dataset.dayPanel);if(p.open)dayOpen.add(i);else dayOpen.delete(i);}));
    el.querySelectorAll('[data-day-text]').forEach(p=>p.addEventListener('toggle',()=>{if(!p.isConnected)return;const key=p.dataset.dayText;if(p.open)dayTextOpen.add(key);else dayTextOpen.delete(key);}));
    if(recordsTab==='day'&&dailyDraft)loadDayWorkerCalendar(dailyDraft.date);
  }
  function capture(f,markDirty=true){
    const d=Object.fromEntries(new FormData(f));Object.assign(form,d);
    if(form.kind==='finance')form.amount_cents=d.amount===''?null:Math.round(Number(d.amount)*100);
    delete form.amount;if(markDirty)dirty=true;
    if(form.kind==='checkin'&&form.step===4){const preview=document.getElementById('personal-checkin-review');if(preview)preview.innerHTML=checkinReview(form);}

  }
  function wire(el){
    function changeDayDate(value){
      if(!value||!dailyDraft||value===dailyDraft.date)return false;
      if(dirty&&!confirm('Discard unsaved changes and open another day?'))return false;
      dailyDraft=dayDraftFor(value);dayTextOpen.clear();dirty=false;dayMessage='';draw();return true;
    }
    el.onclick=event=>{
      const b=event.target.closest('button');if(!b||saving)return;const d=b.dataset;
      if(d.retry!==undefined){refresh();return;}
      if(d.dayJump!==undefined){
        const section=el.querySelector('#journal-section-'+Number(d.dayJump));
        if(section){section.open=true;dayOpen.add(Number(d.dayJump));section.querySelector('summary')?.focus({preventScroll:true});section.scrollIntoView({block:'start'});}
        return;
      }
      if(d.dayDateStep!==undefined&&dailyDraft){
        const next=new Date(dailyDraft.date+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+Number(d.dayDateStep));
        changeDayDate(next.toISOString().slice(0,10));return;
      }
      if(d.changeDayDate!==undefined){
        const picker=el.querySelector('[data-day-date]');
        if(!picker)return;
        if(typeof picker.showPicker==='function'){try{picker.showPicker();return;}catch{}}
        picker.classList.add('records-picker-visible');picker.tabIndex=0;picker.focus();return;
      }
      if(d.durationStep!==undefined&&dailyDraft){
        dailyDraft.supportHours=stepSupportDuration(dailyDraft.supportHours,d.unit,Number(d.durationStep));dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);
        const [hours,minutes]=supportDurationParts(dailyDraft.supportHours);
        const h=el.querySelector('[data-support-hours="hours"]'),m=el.querySelector('[data-support-hours="minutes"]');
        if(h&&m){h.value=hours;m.value=minutes;h.setCustomValidity('');m.setCustomValidity('');}
        refreshDurationDisplay();return;
      }
      if(d.dayHours!==undefined&&dailyDraft){const n=supportHoursValue(d.dayHours);if(n!==null){dailyDraft.supportHours=d.hoursSource==='recorded'?n:supportHoursValue(dailyDraft.supportHours)===n?null:n;dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);dirty=true;dayMessage='';draw();}return;}
      if(d.clearHours!==undefined&&dailyDraft){dailyDraft.supportHours=null;dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);dirty=true;dayMessage='';draw();return;}
      if(d.dayChoice&&dailyDraft){const key=d.dayChoice,v=d.value,old=dailyDraft.choices[key]||[];dailyDraft.choices[key]=old.includes(v)?old.filter(x=>x!==v):[...old,v];dirty=true;dayMessage='';draw();return;}
      if(d.dayRating&&dailyDraft){dailyDraft.ratings[d.dayRating]=dailyDraft.ratings[d.dayRating]===d.value?'':d.value;dirty=true;dayMessage='';draw();return;}
      if(d.dayEffect&&dailyDraft){dailyDraft.effect=dailyDraft.effect===d.dayEffect?'':d.dayEffect;dirty=true;draw();return;}
      if(d.dayApproach&&dailyDraft){dailyDraft.approach=dailyDraft.approach===d.dayApproach?'':d.dayApproach;dirty=true;draw();return;}
      if(d.dayMore!==undefined){showFactors=!showFactors;draw();return;}
      if(d.dayPreview!==undefined){showDayPreview=!showDayPreview;draw();return;}
      if(d.trendOlder!==undefined){trendOffset=Math.min(trendPeriod-1,trendOffset+4);draw();return;}
      if(d.trendNewer!==undefined){trendOffset=Math.max(0,trendOffset-4);draw();return;}
      if(d.keepMatch!==undefined){keepMatch(Number(d.keepMatch));return;}
      if(d.exportReview!==undefined){exportReview();return;}
      if(d.editDraft&&dailyDraft){if(dirty&&!confirm('Discard unsaved changes to open that day?'))return;dailyDraft=dayDraftFor(d.editDraft);dayTextOpen.clear();dirty=false;recordsTab='day';draw();return;}
      if(d.copyDraft){
        const current=weekKey(today()),lines=dayEntries().filter(x=>x.date>=current&&x.date<=today()).map(x=>{const t=sharedDay(x,d.copyDraft);return t?formatDate(x.date)+'\n'+t:'';}).filter(Boolean).join('\n\n');
        if(lines)navigator.clipboard.writeText(lines).then(()=>{b.textContent='Copied';},()=>{error='Copy failed. Select the draft text to copy it.';draw();});return;
      }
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
      if(d.lock!==undefined){if(dirty&&!confirm('Lock My records and discard unsaved changes?'))return;lockFinanceSession();return;}
      if(d.route){go(d.route);return;}
      if(d.jump){document.getElementById('personal-'+d.jump)?.scrollIntoView({block:'start'});return;}
      if(d.checkin!==undefined&&!form&&!loading){form={kind:'checkin',step:0,record_date:today(),ids:Object.fromEntries(Object.keys(groups).map(k=>[k,crypto.randomUUID()]))};dirty=false;error='';draw();el.querySelector('[data-form] [name=record_date]')?.focus();return;}
      if(d.new&&!form&&!loading){error='';form={id:crypto.randomUUID(),kind:d.new,status:'open',title:'',record_date:today(),due_date:'',notes:'',outcome:'',link:'',amount_cents:null,direction:'expense',effectiveness:'unknown'};dirty=false;draw();el.querySelector('[name=title]')?.focus();return;}
      if(d.edit&&!form&&!loading){const record=rows.find(r=>r.id===d.edit);if(!record)return;form={...record};dirty=false;error='';draw();el.querySelector('[data-form] [name=title]')?.focus();return;}
      if(d.cancel!==undefined){if(dirty&&!confirm('Discard changes to this private record?'))return;form=null;dirty=false;error='';draw();return;}
      if(d.delete!==undefined&&confirm('Delete this private record permanently?'))remove();
    };
    el.querySelectorAll('form[data-form] input,form[data-form] select,form[data-form] textarea,form[data-daily-form] input,form[data-daily-form] textarea').forEach(input=>{input.disabled=saving;});
    function refreshDurationDisplay(){
      dirty=true;dayMessage='';
      const out=document.getElementById('records-support-hours-label'),n=supportHoursValue(dailyDraft.supportHours);
      if(out)out.textContent=Number.isNaN(dailyDraft.supportHours)?'Enter a valid duration':n===null?'Not recorded':n+' hrs';
      el.querySelectorAll('.records-hours [data-day-hours][aria-pressed]').forEach(b=>b.setAttribute('aria-pressed',String(n!==null&&Number(b.dataset.dayHours)===n)));
    }
    el.oninput=event=>{if(saving)return;const target=event.target;if(dailyDraft&&target.matches('[data-support-hours]')){
      const h=el.querySelector('[data-support-hours="hours"]'),m=el.querySelector('[data-support-hours="minutes"]');
      h.setCustomValidity('');m.setCustomValidity('');
      const n=h.validity.badInput||m.validity.badInput?NaN:supportDurationValue(h.value,m.value);
      dailyDraft.supportHours=n;dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);
      if(Number.isNaN(n))target.setCustomValidity('Enter 0 to 24 hours, with minutes in 15 minute increments.');
      refreshDurationDisplay();return;
    }if(dailyDraft&&target.dataset.dayNote){dailyDraft.notes[target.dataset.dayNote]=target.value;if(target.dataset.dayNote==='supportPerson')autoWorkerDrafts.delete(dailyDraft);const badge=target.closest('[data-day-text]')?.querySelector('.records-note-filled');if(badge)badge.textContent=target.value.trim()?'Has note':'';dirty=true;dayMessage='';return;}if(dailyDraft&&target.matches('[data-day-anxiety]')){dailyDraft.anxiety=Number(target.value);dirty=true;const out=document.getElementById('records-anxiety-label');if(out)out.textContent=anxietyLabels[dailyDraft.anxiety];return;}const f=target.closest('form[data-form]');if(f)capture(f);};
    el.onchange=event=>{
      const target=event.target;
      if(target.matches('[data-support-hours]')){
        const n=supportHoursValue(dailyDraft?.supportHours);
        if(n!==null&&target.dataset.supportHours==='minutes')target.value=String(Math.round(n*60)%60).padStart(2,'0');
        return;
      }
      if(target.matches('[data-day-date]')){if(!changeDayDate(target.value)&&dailyDraft)target.value=dailyDraft.date;return;}
      if(target.matches('[data-day-share]')){const i=target.dataset.dayShare,key=target.dataset.target;dailyDraft.share[i]={...(dailyDraft.share[i]||{}),[key]:target.checked};dirty=true;return;}
      if(target.matches('[data-day-appointment]')){dailyDraft.appointment=target.checked;dirty=true;draw();return;}
      if(target.matches('[data-trend-period]')){trendPeriod=Number(target.value);trendOffset=0;trendWeek='';draw();return;}
      if(target.matches('[data-trend-week]')){trendWeek=target.value;draw();return;}
      if(target.matches('[data-trend-factor]')){trendFactor=target.value;draw();return;}
      if(target.matches('[data-export-match]')){if(target.checked)excludedExport.delete(target.dataset.exportMatch);else excludedExport.add(target.dataset.exportMatch);return;}
      if(target.matches('[data-export-day]')){if(target.checked)excludedDays.delete(target.dataset.exportDay);else excludedDays.add(target.dataset.exportDay);return;}
      if(target.matches('[data-export-private-observation]')){exportPrivateObservations=target.checked;return;}
      if(target.matches('[data-export-part]')){if(target.checked)exportParts.add(target.dataset.exportPart);else exportParts.delete(target.dataset.exportPart);draw();return;}
      if(target.matches('[data-month]')){month=target.value;draw();}else if(target.matches('[data-search]')){filters[target.dataset.search]=target.value;draw();}else{const f=target.closest('form[data-form]');if(f)capture(f);}
    };
    el.onsubmit=event=>{if(event.target.matches('form[data-daily-form]')){event.preventDefault();saveDay();return;}if(!event.target.matches('form[data-form]'))return;event.preventDefault();if(form?.kind==='checkin'&&form.step!==4)return;capture(event.target);save();};
  }
  async function saveDay(){
    if(saving||!dailyDraft||!financeToken)return;
    const ticket=version;let record;
    try{record=dailyRecord(dailyDraft);}catch(e){error=e.message;draw();return;}
    saving=true;error='';draw();
    try{const result=await rpc('Save',[record]);if(ticket!==version||view!=='personal')return;if(!result?.record?.id)throw Error('Save was not confirmed.');rows=[result.record,...rows.filter(x=>x.id!==result.record.id)];dailyDraft=asDaily(result.record)||dailyDraft;dirty=false;dayMessage='Saved.';}
    catch(e){if(ticket===version&&view==='personal')error=e.message;}
    finally{if(ticket===version&&view==='personal'){saving=false;draw();}}
  }
  async function keepMatch(index){
    const match=evidenceDisplay[index];if(!match||saving||reviewEntries().some(x=>x.key===match.key))return;
    const ticket=version;const record={id:crypto.randomUUID(),kind:'evidence',status:'done',title:'Review evidence, '+match.factor,record_date:match.date,due_date:'',notes:match.sentence,outcome:reviewPrefix+JSON.stringify(match),link:match.noteRow?location.origin+'/note.html?noteRow='+match.noteRow:'',amount_cents:null,direction:null,effectiveness:null};
    saving=true;error='';draw();
    try{const result=await rpc('Save',[record]);if(ticket!==version||view!=='personal')return;if(!result?.record?.id)throw Error('Save was not confirmed.');rows=[result.record,...rows.filter(x=>x.id!==record.id)];}
    catch(e){if(ticket===version&&view==='personal')error=e.message;}
    finally{if(ticket===version&&view==='personal'){saving=false;draw();}}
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
  rpc('Access').then(result=>{accountChecked=true;allowed=result.allowed===true;if(allowed){menu();if(view==='personal')window.renderPersonal();}window.renderShiftNoteLink();}).catch(()=>{window.renderShiftNoteLink();});
})();
