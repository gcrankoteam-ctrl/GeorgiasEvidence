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
  let recordsTab='day',dailyDraft=null,dayOpen=new Set([0,1,2]),showFactors=false,showDayPreview=false,dayMessage='',trendPeriod=4,trendOffset=0,trendWeek='',trendFactor='pain',evidenceDisplay=[],excludedExport=new Set(),excludedDays=new Set(),exportPrivateObservations=false,exportParts=new Set(['Weekly trends','Goals and risks']);
  async function rpc(action,args=[]){
    const a=await auth;
    if(!a.session())throw Error('Sign in to see your private area.');
    const protectedAction=!['Access','DayList','DaySave'].includes(action);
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
    #personal-space .records-inline{display:flex;align-items:center;gap:7px;font-size:14px;color:#24484c}
    #personal-space input[type=checkbox]{width:20px;height:20px;min-height:20px;flex:none}
    @media(max-width:650px){.records-funding-mini{width:100%}.records-tabs button{padding:8px 9px}.records-header-top{align-items:stretch}}
    .records-chart{display:grid;gap:4px;font-size:12px}.records-chart-legend{display:flex;flex-wrap:wrap;gap:9px}.records-chart-legend i{display:inline-block;width:10px;height:10px;margin-right:3px}
    .records-chart-row{display:grid;grid-template-columns:minmax(95px,25%) minmax(0,1fr);align-items:center;gap:6px;border-bottom:1px solid #edf1f0;padding:3px 0}
    .records-chart-axis{display:grid;grid-template-columns:25% 25% 25% 25%;font-size:11px;color:#536e70;text-align:center}
    .records-chart-bars{display:grid;gap:2px}.records-chart-track{height:8px;background:#eef3f3;position:relative;overflow:hidden}
    .records-chart-track.relative:after{content:'';position:absolute;top:0;bottom:0;width:1px;left:50%;background:#7b9696}
    .records-bar{position:absolute;top:1px;height:6px;border-radius:2px}.records-chart-missing{font-size:9px;color:#76908f;display:block;padding-left:4px;line-height:8px}
    .records-trend-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:end}.records-trend-controls label{display:grid;gap:3px;min-width:120px}
    .records-quote{border-left:3px solid #6ca098;padding-left:10px;white-space:pre-wrap}

    #personal-space .records-sharing{display:flex;flex-wrap:wrap;gap:14px;border-top:1px solid #e5eceb;padding-top:12px}
    #personal-space .records-sharing label{display:flex;align-items:center;gap:7px;font-size:14px;color:#24484c}
    @media(max-width:650px){#personal-space .records-sharing{gap:8px}}

    /* My day. One sheet with the date, duration and support person on the same line. */
    #personal-space .records-day{
      --ink:#193f46;--muted:#4e666e;--teal:#12666c;--rule:#c9dcdf;--tint:#edf6f6;
      --gutter:clamp(14px,3vw,34px);--accent:var(--teal);--wash:var(--tint);
      width:100%;max-width:1120px;justify-self:center;min-width:0;margin:0;
      padding:0 var(--gutter);background:#fff;color:var(--ink);border:1px solid #cbdcde;
      border-radius:12px;gap:0;font-size:15px;line-height:1.4;container-type:inline-size
    }
    #personal-space .records-day .day-sr{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
    #personal-space .records-day>header{align-items:center;padding:20px 0 16px;border-bottom:2px solid var(--teal);gap:12px}
    #personal-space .records-day h2{font:600 32px/1.15 Georgia,serif;letter-spacing:-.6px;color:var(--teal)}
    #personal-space .records-day .saved-day-picker{display:block;max-width:100%;margin-top:8px;font-size:14px;color:var(--teal);font-weight:600}
    #personal-space .saved-day-picker select{display:block;width:100%;min-height:44px;margin-top:4px;font:inherit}
    #personal-space .records-day header p{margin:3px 0 0;color:var(--muted);font-size:14px}
    .journal-nav{display:grid;grid-template-columns:repeat(3,auto);gap:6px 14px}
    .journal-nav button{display:grid;grid-auto-flow:column;align-items:center;gap:6px;padding:0 3px;background:none;border:0;min-height:44px;color:var(--ink);font:inherit;font-size:14px;font-weight:600}
    .journal-nav button span:first-child{font-size:12px;color:var(--teal);font-variant-numeric:tabular-nums}
    #personal-space .records-day form,.records-day .records-choice{padding:0;margin:0;border:0;min-width:0}
    .records-day-start{display:grid;grid-template-columns:minmax(210px,1fr) minmax(300px,1.35fr) minmax(165px,1fr);align-items:start;gap:16px;padding:18px 0 0}
    .records-day-date,.records-day-person{display:grid;min-width:0;gap:7px}
    .records-day-date,.records-day-person,.records-hours legend{color:var(--ink);font-size:14px;font-weight:650;line-height:20px}
    .records-day .records-hours legend{padding:0;margin:0 0 7px}
    .records-person-picker{position:relative;min-width:0}
    .records-person-picker summary{list-style:none;display:flex;align-items:center;gap:6px;cursor:pointer;min-height:58px;padding:6px 10px;border-radius:7px;border:1px solid #abc8cb;background:#f1f7f8}
    .records-person-picker summary::-webkit-details-marker{display:none}
    .records-person-picker summary::after{content:'';margin:0 5px 4px auto;flex:none;width:9px;height:9px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}
    .records-person-picker[open] summary::after{transform:rotate(225deg);margin-top:8px}
    .records-person-values{display:flex;flex-wrap:wrap;gap:4px;min-width:0;overflow-wrap:anywhere;font-size:15px;font-weight:500}
    .records-person-values span,.records-person-options label{background:var(--person-bg);border-radius:5px;padding:6px 9px;color:#142d32}
    .records-person-menu{position:absolute;z-index:15;top:calc(100% + 4px);right:0;width:max(100%,min(270px,75vw));padding:8px;border:1px solid #abc8cb;border-radius:9px;background:white;box-shadow:0 6px 18px #163d4926}
    .records-person-options{display:grid;gap:4px;max-height:min(290px,40vh);overflow:auto}
    #personal-space .records-person-options label{display:flex;align-items:center;gap:9px;min-height:44px;font-size:15px;cursor:pointer;overflow-wrap:anywhere}
    #personal-space .records-person-options input[type=checkbox]{margin:0;accent-color:#15565b}
    #personal-space .records-person-menu input[type=text]{margin-top:6px;min-height:44px;width:100%}
    @container (max-width:760px){.records-person-menu{width:100%}}
    .records-date-display,.records-duration-control,#personal-space .records-day-person input[type=text]{min-width:0;min-height:58px;background:#f1f7f8;border:1px solid #abc8cb;border-radius:7px;color:var(--ink)}
    #personal-space .records-day-person input[type=text]{font-size:16px;font-weight:500;padding:8px 12px}
    .records-date-display{position:relative;display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center}
    .records-date-display button,.records-duration-arrows button{font:inherit;color:var(--teal);border:0;background:transparent;min-height:44px;padding:0}
    .records-date-display [data-day-date-step]{font-size:27px;line-height:1}
    .records-date-display time{font-size:16px;font-weight:650;color:var(--ink)}
    #personal-space .records-date-display input{position:absolute;opacity:0;pointer-events:none;width:1px;height:1px;min-height:0;padding:0;border:0;bottom:0;right:0}
    #personal-space .records-date-display .records-picker-visible{grid-column:1/-1;position:static;opacity:1;pointer-events:auto;width:100%;min-height:44px;height:auto;border:1px solid #b9cdd0;padding:8px}
    .records-hours-top{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .records-duration-control{display:grid;grid-template-columns:minmax(36px,1fr) auto 36px;align-items:center;gap:4px;background:#e0eff1}
    #personal-space .records-duration-control input{appearance:textfield;-moz-appearance:textfield;border:0;background:transparent;padding:0 0 0 4px;text-align:center;font-size:19px;font-weight:600;color:#174e60;font-variant-numeric:tabular-nums}
    .records-duration-control input::-webkit-inner-spin-button,.records-duration-control input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
    .records-duration-control label{font-size:13px;color:#305b64;padding-right:3px}
    .records-duration-arrows{display:grid;grid-template-rows:1fr 1fr;border-left:1px solid #bbd4d7;align-self:stretch}
    .records-duration-arrows button{min-height:28px;font-size:15px;line-height:1}
    .records-duration-arrows button+button{border-top:1px solid #bbd4d7}
    #personal-space .day-presets summary,.records-day .day-presets button.textbutton{width:fit-content;min-height:34px;line-height:34px;font-size:13px;font-weight:600;color:var(--teal);margin:0}
    #personal-space .day-presets .personal-chips{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
    #personal-space .day-presets .personal-chip{padding:4px 6px;min-width:44px}
    .day-presets .personal-meta{margin:0}
    .records-day-section{min-width:0;padding-bottom:6px;scroll-margin-top:14px}
    .records-day-section[data-day-panel="0"]{--accent:#5b4a7e;--wash:#f2eff8}
    .records-day-section[data-day-panel="1"]{--accent:#17675f;--wash:#e9f5f0}
    .records-day-section[data-day-panel="2"]{--accent:#85502e;--wash:#fbf1e7}
    #personal-space .records-day-section>summary,#personal-space .records-day-text>summary{display:flex;gap:0;min-height:44px;align-items:center;list-style:none;margin:0;color:var(--accent)}
    .records-day-section summary::-webkit-details-marker{display:none}
    #personal-space .records-day-section>summary{font:600 22px/1.3 Georgia,serif;padding:19px 0 13px}
    .records-section-number{margin-right:10px;font:650 13px/1.2 system-ui,sans-serif;letter-spacing:.04em}
    .section-rule{margin:0 12px;height:1px;flex:1;background:currentColor;opacity:.55}
    .records-day-section>summary::after{content:'';flex:none;width:9px;height:9px;margin:0 5px 3px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}
    .records-day-section[open]>summary::after{transform:rotate(225deg);margin:4px 5px 0}
    .records-section-body{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
    .records-day .records-choice:not(.records-hours) legend,.journal-question-title,.records-range label{padding:0;color:var(--ink);font-size:16px;font-weight:650;line-height:1.45;margin:0 0 6px}
    .records-day .journal-hint{font-size:13px;font-weight:400;display:block;color:var(--muted);margin:2px 0 0}
    #personal-space .records-day h3{margin:0;color:var(--accent);font-size:18px}

    /* Keep the five wellbeing answers in the same order across each row. */
    .records-rating-grid{display:grid;min-width:0}
    .journal-factor{display:grid;grid-template-columns:minmax(160px,21%) minmax(0,1fr);gap:12px;align-items:center}
    #personal-space .records-day .journal-factor{padding:5px 0;border-bottom:1px solid #e2ebed}
    .journal-factor-title{font-weight:600;overflow-wrap:break-word}
    .records-rating{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
    .records-rating [data-score="-1"]{--tone:#874137;--light:#faeae6}
    .records-rating [data-score="-0.5"]{--tone:#78511e;--light:#fcf1dd}
    .records-rating [data-score="0"]{--tone:#45587e;--light:#edf0fb}
    .records-rating [data-score="0.5"]{--tone:#396649;--light:#eaf4e7}
    .records-rating [data-score="1"]{--tone:#145d51;--light:#daefe8}
    #personal-space .records-day .personal-chip{display:flex;align-items:center;min-width:0;min-height:44px;font-size:14px;line-height:1.3;white-space:normal;overflow-wrap:break-word;border-radius:6px}
    #personal-space .records-rating .personal-chip{justify-content:center;padding:6px 4px;color:var(--tone);background:var(--light);border:1px solid transparent;font-weight:550}
    #personal-space .records-rating .personal-chip[aria-pressed=true]{background:var(--tone);color:white;font-weight:650}
    .records-score-symbol{display:none}
    .records-rating [aria-pressed=true] .records-score-symbol{display:inline-block;flex:none;width:7px;height:12px;transform:translateY(-1px) rotate(42deg);border:solid currentColor;border-width:0 2px 2px 0;margin-right:9px}


    /* Whole rows are clickable. Ranked choices use the same space as check marks. */
    #personal-space .records-day .journal-question>.personal-chips{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2px 14px}
    #personal-space .records-day .records-choice-chip,#personal-space .records-day [data-day-approach]{justify-content:flex-start;text-align:left;padding:7px 8px;background:transparent;color:var(--ink);border:1px solid transparent;font-size:15px}
    .records-mark,.records-day [data-day-approach]::before{display:grid;place-items:center;flex:none;min-width:20px;height:20px;border-radius:4px;border:1.5px solid #7f9ca0;font-size:13px;font-weight:700;line-height:1;margin-right:9px}
    .records-day [data-day-approach]::before{content:'';border-radius:50%}
    #personal-space .records-day .records-choice-chip[aria-pressed=true],#personal-space .records-day [data-day-approach][aria-pressed=true],#personal-space .records-day [data-day-effect][aria-pressed=true]{color:var(--accent);background:var(--wash);border-color:var(--accent);font-weight:600}
    .records-choice-chip[aria-pressed=true] .records-mark,.records-day [data-day-approach][aria-pressed=true]::before{background:var(--accent);color:#fff;border-color:var(--accent)}
    .records-day [data-day-approach][aria-pressed=true]::before{box-shadow:inset 0 0 0 4px #fff}
    #personal-space .records-day .day-approach>.personal-chips{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 14px}
    .records-day .records-inline,.records-day .records-sharing label{min-height:44px;cursor:pointer}
    #personal-space .records-day input[type=checkbox]{accent-color:var(--accent);margin:0 3px 0 0}
    #personal-space .records-day .records-sharing{gap:0;padding:0 12px;background:var(--wash);border:0;border-radius:6px}
    #personal-space .records-day .sharing-group-name{align-self:center;min-width:94px;font-weight:650;color:var(--accent);padding:6px 0}
    @container (max-width:620px){.records-day .sharing-group-name{flex-basis:100%}}
    #personal-space .records-day .records-sharing label{margin-right:20px;color:var(--accent);font-weight:550}
    .records-day-text{border-bottom:1px solid var(--rule);min-width:0}
    #personal-space .records-day-text>summary{font-size:14px;font-weight:600;padding:4px 0}
    .records-day-text>summary::before{margin-right:6px;content:'+';width:20px;flex:none;text-align:center;font-size:21px;font-weight:400}
    .records-day-text[open]>summary::before{content:'−'}
    .records-note-filled{margin-left:auto;font-size:13px;white-space:nowrap}
    .records-day-text>div{padding:0 0 10px}
    #personal-space .records-day-text textarea,#personal-space .records-day-text input{display:block;font-size:16px;line-height:1.5;min-height:48px;background:#f8fbfb}
    .records-day .records-handover-note .journal-hint{margin-top:5px}

    /* The whole task is a tap target. A blank task is neither answer. */
    .managed-task-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
    .managed-task-group{grid-column:1/-1;padding:16px 12px;border-radius:18px;background:#e7f1f2;color:#26383e}
    .managed-task-group[data-group="nurture"]{background:#e3dfe9}
    .managed-task-group[data-group="nourish"]{grid-column:auto;background:#b6d7dc}
    .managed-task-group[data-group="hydrate"]{grid-column:auto;background:#e3f5f5}
    .managed-task-group[data-group="maintain"]{background:#e6f5f4}
    .managed-task-group h4{font-size:clamp(17px,2.3vw,23px);text-transform:uppercase;letter-spacing:.04em;margin:0 0 12px;color:#23383f;font-weight:800}
    .managed-task-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:5px}
    .managed-task-tiles .records-task-row{display:block;position:relative;border:2px solid transparent;border-radius:12px;background:transparent;min-width:0}
    .managed-task-tiles .records-task-row[data-status="2"]{background:transparent;border-color:transparent}
    .managed-task-tiles .records-task-row[data-status="0"]{background:transparent;border-color:transparent}
    #personal-space .managed-task-tiles .records-task-row [data-task-toggle]{display:flex;flex-direction:column;gap:7px;align-items:center;justify-content:flex-start;text-align:center;width:100%;padding:8px 4px 5px;min-height:122px}
    .managed-task-tiles .managed-picture{width:clamp(48px,6vw,72px);height:clamp(48px,6vw,72px);color:#24383d;stroke-width:1.35}
    .managed-task-tiles .managed-fill{fill:none;transition:fill .12s ease}
    .managed-task-tiles .records-task-row[data-status="2"] .managed-fill{fill:var(--managed-colour,#93bec2)}
    .managed-task-tiles .records-task-row[data-status="0"] .managed-fill{fill:#e8a7ac}
    .managed-task-tiles .records-task-name{font-size:13px;font-weight:650;color:#24383d;line-height:1.3}
    .managed-task-tiles .records-task-answer{font-size:11px}
    .managed-task-tiles .records-task-row[data-status="1"] .records-task-answer{visibility:hidden}
    .managed-task-tiles .records-task-track{display:none}
    #personal-space .managed-task-tiles .records-task-row [data-task-clear]{position:absolute;right:0;top:0;width:28px;min-height:28px;padding:0}
    @media(max-width:690px){.managed-task-groups{grid-template-columns:minmax(0,1fr)}.managed-task-group[data-group="nourish"],.managed-task-group[data-group="hydrate"]{grid-column:1/-1}}
    @media(max-width:420px){.managed-task-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.managed-task-group[data-group="hydrate"] .managed-task-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}.managed-task-group[data-group="hydrate"] .managed-picture{width:42px;height:54px}}
    .records-task-rows{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 36px;margin-top:8px}
    .records-task-row{--state:#526c77;--track:#81969c;display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:center;gap:4px;border-top:1px solid var(--rule)}
    .records-task-row[data-status="2"]{--state:#226341;--track:#307545}
    .records-task-row[data-status="0"]{--state:#a12c3a;--track:#c53645}
    #personal-space .records-task-row button{border:0;box-shadow:none;border-radius:6px;background:transparent;color:var(--ink);font:inherit;cursor:pointer;min-width:0;min-height:46px;padding:4px 0}
    #personal-space .records-task-row [data-task-toggle]{display:grid;grid-template-columns:minmax(0,1fr) 52px 7.3em;align-items:center;gap:10px;text-align:left;line-height:1.3}
    .records-task-name{font-weight:550;overflow-wrap:anywhere}
    .records-task-answer{font-size:14px;color:var(--state);font-weight:600}
    .records-task-row[data-status="1"] .records-task-answer{font-weight:400;color:var(--muted)}
    .records-task-track{position:relative;display:block;width:52px;height:28px;background:var(--track);border-radius:20px;color:#fff}
    .records-task-track::after{content:'';position:absolute;inset:3px auto auto 15px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 2px #17313e35}
    [data-status="0"] .records-task-track::after{transform:translateX(-12px)}
    [data-status="2"] .records-task-track::after{transform:translateX(12px)}
    .records-task-track svg{position:absolute;top:5px;width:18px;height:18px;display:none}
    [data-status="2"] .records-task-tick{display:block;left:6px}
    [data-status="0"] .records-task-cross{display:block;right:6px}
    #personal-space .records-task-row [data-task-clear]{color:var(--muted);padding:0;width:44px}
    .records-task-row [data-task-clear] svg{vertical-align:middle}
    #personal-space .records-task-row [data-task-clear][hidden]{display:none}
    @media(hover:hover){#personal-space .records-task-row button:hover{background:var(--tint)}}
    @media(prefers-reduced-motion:no-preference){.records-task-track::after{transition:transform .14s ease}}
    #personal-space .records-day input[type=range]{display:block;min-height:44px;height:44px;min-width:0;margin:0;padding:0;border:0;background:transparent;accent-color:var(--state,var(--accent));cursor:pointer}
    .records-range{padding:12px 16px;background:var(--wash);border-radius:6px}
    .records-range label{display:block}
    .records-range output{float:right;font-weight:550;color:var(--accent);margin-left:8px}
    .records-range-labels{display:flex;justify-content:space-between;font-size:13px;color:var(--muted)}
    .records-save-row{display:flex;justify-content:flex-end;align-items:center;flex-wrap:wrap;gap:10px;border-top:1px solid var(--rule);margin-top:16px;padding:16px 0 20px}
    .records-save-row p{color:var(--teal);margin:0 auto 0 0}
    .records-save-row p:empty{display:none}
    .records-save-row button{font-weight:600}
    .day-tiles,.day-levels{display:grid;gap:8px;grid-template-columns:repeat(5,minmax(0,1fr))}
    .day-cards[data-choice-group="goals"] .day-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}
    #personal-space .records-day .day-tile,#personal-space .day-levels button{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;width:100%;min-width:0;min-height:96px;padding:12px 6px;font:inherit;font-size:14px;font-weight:600;text-align:center;line-height:1.3;white-space:normal;overflow-wrap:anywhere;background:#fbfdfd;color:#305761;border:1px solid #c6dadd;border-radius:9px;cursor:pointer}
    .day-tile svg{width:25px;height:25px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
    #personal-space .day-cards[data-choice-group="goals"] .day-tile{min-height:82px;color:#735586}
    #personal-space .day-cards[data-choice-group="goals"] .day-tile:nth-child(3n+2){color:#526f36}
    #personal-space .day-cards[data-choice-group="goals"] .day-tile:nth-child(3n){color:#37668e}
    #personal-space .records-day .day-cards .day-tile[aria-pressed=true],#personal-space .day-levels button[aria-pressed=true]{background:#e2f2f1;border-color:#176975;box-shadow:inset 0 0 0 1px #176975;color:#174f51}
    .day-tile[aria-pressed=true]::after{content:'✓';position:absolute;right:5px;top:5px;width:18px;line-height:18px;color:white;background:#23757c;border-radius:50%;font-size:12px}
    .records-day .day-extras{margin-top:8px}
    .day-levels{grid-template-columns:repeat(6,minmax(0,1fr))}
    .day-pace .day-levels{grid-template-columns:repeat(3,minmax(0,1fr))}
    .day-pace .day-levels button{min-height:44px}
    .day-pace .day-levels [data-pace-option="3"]{grid-column:1/-1}
    .day-pace [data-clear-pace]{min-height:44px;border:0;background:none;color:var(--accent);text-decoration:underline;cursor:pointer;font:inherit}
    #personal-space .day-levels button{min-height:55px;font-weight:500;padding:6px 4px}
    #personal-space .records-day :is(.day-assistance,.day-pace) input[type=range]{width:100%;background:linear-gradient(90deg,#bfdcc5,#f4debf,#ebcbd4) no-repeat center/100% 12px;accent-color:#23675e;appearance:none}
    :is(.day-assistance,.day-pace) input::-webkit-slider-thumb{appearance:none;width:28px;height:28px;background:white;border:3px solid #356f63;border-radius:50%}
    :is(.day-assistance,.day-pace) input::-moz-range-thumb{width:22px;height:22px;background:white;border:3px solid #356f63;border-radius:50%}
    :is(.day-assistance,.day-pace) output{display:block;padding:6px;text-align:center;margin-bottom:9px;color:var(--ink);background:#eef4f5;border-radius:5px;font-weight:600}
    .day-assistance:has([data-day-level][aria-pressed=true]) output{background:#f6e0bb;color:#644621}
    .day-assistance [data-clear-assistance]{min-height:44px;border:0;background:none;color:var(--accent);text-decoration:underline;cursor:pointer;font:inherit}
    @container (max-width:800px){.day-tiles,.day-levels{grid-template-columns:repeat(3,minmax(0,1fr))}}
    @container (max-width:540px){.day-tiles,.day-levels,.day-cards[data-choice-group="goals"] .day-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(forced-colors:active){#personal-space .records-day :is(.day-assistance,.day-pace) input[type=range]{appearance:auto}}
    .records-preview{padding:14px 18px;margin-bottom:18px;background:var(--tint);border-radius:6px}
    .records-preview pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}
    .day-extra{border-top:1px solid #abc8cb;padding:14px 0;display:grid;gap:8px}
    .day-wellbeing-layout{display:grid;gap:14px;min-width:0}\n    .day-wellbeing-ratings{min-width:0}\n    .day-wellbeing-layout .day-mood-section{border-top:0;padding-top:0;align-content:start}\n    @container (min-width:900px){.day-wellbeing-layout{grid-template-columns:minmax(220px,26%) minmax(0,1fr);align-items:start}.day-wellbeing-ratings{grid-column:2;grid-row:1}.day-wellbeing-layout .day-mood-section{grid-column:1;grid-row:1}.day-wellbeing-layout .day-mood-layout{grid-template-columns:1fr}.day-wellbeing-layout .day-mood-wheel{margin:auto}}\n    .day-extra h3{margin:0;font-size:16px}
    .day-extra textarea{width:100%;min-height:64px;box-sizing:border-box}
    .day-mood-layout{display:grid;grid-template-columns:minmax(0,220px) minmax(0,1fr);gap:14px;align-items:center}
    .day-mood-wheel{width:100%;max-width:220px;aspect-ratio:1;display:block;cursor:crosshair;touch-action:pan-y}
    .day-mood-controls{display:grid;gap:8px;min-width:0}
    .day-mood-actions{display:flex;align-items:center;flex-wrap:wrap;gap:6px}\n    .day-mood-actions .personal-action{padding:5px 8px;min-height:34px;white-space:nowrap}\n    .day-mood-controls label{display:grid;gap:2px;font-size:13px}
    .day-mood-controls input{width:100%;accent-color:#386698}
    .day-mood-swatch{width:32px;height:32px;border-radius:50%;border:1px solid #9eb5c6;display:inline-block;vertical-align:middle}
    .day-extra-risk label{display:flex;align-items:center;gap:6px;font-size:14px}
    .day-extra-risk{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 12px}
    @container (max-width:500px){.day-mood-layout,.day-extra-risk{grid-template-columns:1fr}}

    #personal-space .records-day :focus-visible{outline:3px solid #176976;outline-offset:2px}
    @media(hover:hover){.journal-nav button:hover,.records-day summary:hover,.records-day .records-duration-arrows button:hover,.records-date-display button:hover,#personal-space .records-day .personal-chip[aria-pressed=false]:hover{box-shadow:inset 0 0 0 1px var(--accent);border-radius:6px}}

    /* Respond to the width left by the app sidebar, including at higher zoom. */
    @container (max-width:890px){
      #personal-space .records-day .journal-question>.personal-chips{grid-template-columns:repeat(3,minmax(0,1fr))}
      .records-task-rows{column-gap:20px}
    }
    @container (max-width:760px){
      .records-day-start{grid-template-columns:minmax(205px,1fr) minmax(290px,1.35fr);gap:6px 14px}
      .records-day-person{grid-column:1/-1}
      .journal-factor{grid-template-columns:minmax(0,1fr);gap:5px}
      .records-task-rows{grid-template-columns:minmax(0,1fr)}
      #personal-space .records-day .journal-question>.personal-chips{grid-template-columns:repeat(2,minmax(0,1fr))}
      #personal-space .records-day .day-approach>.personal-chips{grid-template-columns:minmax(0,1fr)}
      #personal-space .records-day .journal-factor{padding:9px 0}
      #personal-space .records-day .records-rating .personal-chip{font-size:13px}
    }
    @container (max-width:540px){
      .records-day-start{grid-template-columns:minmax(0,1fr);gap:10px;padding-top:12px}
      .records-day .journal-nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%;gap:4px}
      .journal-nav button{display:grid;grid-auto-flow:row;justify-items:center;gap:2px;padding:4px 0;font-size:13px}
      .journal-nav button span:first-child{margin:0;font-size:11px}
      #personal-space .records-day>header{padding:14px 0 8px;gap:6px}
      #personal-space .records-day>header>div{display:flex;width:100%;justify-content:space-between;align-items:baseline;flex-wrap:wrap}
      #personal-space .records-day h2{font-size:26px}
      #personal-space .records-day-section>summary{font-size:20px;padding:16px 0 9px}
      .records-section-body{gap:10px}
      .records-rating{gap:4px}
      #personal-space .records-day .journal-question>.personal-chips{column-gap:6px}
      #personal-space .records-day .records-choice-chip{font-size:14px;padding:6px 3px}
      .records-day .records-mark{margin-right:6px}
      .records-save-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
      .records-save-row p{grid-column:1/-1}
      #personal-space .records-save-row button{font-size:14px;padding:8px 4px}
      .records-day .records-range output{display:block;float:none;margin:2px 0 0}
    }
    @container (max-width:530px){
      .records-rating{grid-template-columns:repeat(6,minmax(0,1fr))}
      .records-rating button{grid-column:span 2}
      .records-rating button:nth-last-child(-n+2){grid-column:span 3}
    }
    @container (max-width:390px){
      #personal-space .records-task-row [data-task-toggle]{grid-template-columns:minmax(0,1fr) 52px;gap:1px 8px;padding:6px 0}
      .records-task-track{grid-area:1/2/3/3}
      .records-task-answer{grid-area:2/1;font-size:13px}
    }
    @container (max-width:320px){
      #personal-space .records-day .journal-question>.personal-chips{grid-template-columns:minmax(0,1fr)}
      .records-day .journal-nav button{padding:4px 0;font-size:12px;overflow-wrap:anywhere}
      .records-duration-control{grid-template-columns:minmax(0,1fr) 36px;gap:0}
      .records-duration-control label{grid-row:2;grid-column:1;text-align:center;font-size:12px;padding:0 0 4px}
      #personal-space .records-duration-control input{min-height:34px;padding:0}
      .records-duration-arrows{grid-row:1/3;grid-column:2}
      .records-rating [aria-pressed=true] .records-score-symbol{margin-right:5px}
    }
    @media(forced-colors:active){
      #personal-space .records-day [aria-pressed=true]{outline:2px solid Highlight;outline-offset:-3px}
      .records-task-track{forced-color-adjust:none;background:ButtonText;color:ButtonFace}
      .records-task-track::after{background:ButtonFace}
    }
    /* Browsers without container queries still get a narrow layout. */
    @supports not (container-type:inline-size){
      @media(max-width:1000px){
        .records-day-start,.journal-factor,.records-task-rows,#personal-space .records-day .day-approach>.personal-chips{grid-template-columns:minmax(0,1fr);gap:6px}
        #personal-space .records-day .journal-question>.personal-chips{grid-template-columns:repeat(2,minmax(0,1fr))}
        .records-day .journal-nav{grid-template-columns:repeat(3,minmax(0,1fr))}
      }
      @media(max-width:700px){
        .records-rating{grid-template-columns:repeat(6,minmax(0,1fr))}
        .records-rating button{grid-column:span 2}
        .records-rating button:nth-last-child(-n+2){grid-column:span 3}
        #personal-space .records-day .journal-question>.personal-chips{grid-template-columns:minmax(0,1fr)}
        #personal-space .records-task-row [data-task-toggle]{grid-template-columns:minmax(0,1fr) 52px;gap:1px 8px}
        .records-task-track{grid-area:1/2/3/3}
        .records-task-answer{grid-area:2/1}
        .records-duration-control{grid-template-columns:minmax(0,1fr) 36px;gap:0}
        .records-duration-control label{grid-row:2;grid-column:1;text-align:center}
        .records-duration-arrows{grid-row:1/3;grid-column:2}
        .records-range output{float:none;display:block;margin:0}
      }
    }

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
  function wipe(){dailyDraft=null;recordsTab='day';dayOpen=new Set([0,1,2]);dayTextOpen.clear();dayWorkerCalendars.clear();dayWorkerPending.clear();showFactors=false;showDayPreview=false;dayMessage='';trendPeriod=4;trendOffset=0;trendWeek='';evidenceDisplay=[];excludedExport=new Set();excludedDays=new Set();exportPrivateObservations=false;version++;rows=[];loaded=false;loading=false;error='';limited=false;form=null;dirty=false;saving=false;filters={};month='';ndisSummary=null;ndisLoading=false;ndisError='';ndisRequest++;}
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
  document.addEventListener('pointerdown',event=>{
    const picker=document.querySelector('#personal-space .records-person-picker[open]');
    if(picker&&!picker.contains(event.target))picker.open=false;
  },true);
  window.addEventListener('pagehide',()=>{if(isRecordsView(view)){content.replaceChildren();wipe();}});
  window.addEventListener('pageshow',event=>{if(event.persisted&&isRecordsView(view)){allowed=false;accountChecked=false;lockFinanceSession();}});
  window.addEventListener('storage',event=>{if(event.key==='georgia-support-session'||event.key===null){allowed=false;accountChecked=false;document.getElementById('finance-my-records-link')?.remove();wipe();if(isRecordsView(view)){content.replaceChildren();lockFinanceSession();}}});
  window.addEventListener('beforeunload',event=>{if(isRecordsView(view)&&(dirty||saving)){event.preventDefault();event.returnValue='';}});
  async function refresh(){
    if(view!=='personal'||loading||saving||form)return;
    const request=++version;loading=true;error='';draw();
    try{
      const account=await rpc('Access');if(request!==version||view!=='personal')return;
      allowed=account.allowed===true;if(!allowed)throw Error('This area is private.');
      menu();
      const result=await rpc(financeToken?'List':'DayList');if(request!==version||view!=='personal')return;
      rows=Array.isArray(result.records)?result.records:[];limited=result.limited===true;loaded=true;if(!dailyDraft||!dirty)dailyDraft=dayDraftFor(dailyDraft?.date||today(),rows,dailyDraft?.id);loadNdisSummary();
    }catch(e){if(request!==version||view!=='personal')return;error=e.message;if([401,403].includes(e.status)){allowed=false;accountChecked=false;rows=[];loaded=false;document.getElementById('finance-my-records-link')?.remove();}}
    finally{if(request===version&&view==='personal'){loading=false;draw();}}
  }
  const originalRefresh=window.refresh;
  window.refresh=function(){if(view==='personal'){dayWorkerCalendars.clear();dayWorkerPending.clear();loadNdisSummary(true);return refresh();}return originalRefresh.apply(this,arguments);};
  window.renderPersonal=function(){
    if(view!=='personal')return;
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
  const sections=['Wellbeing','Support and goals','Observations and handover'];
  // Keep the four saved sharing permissions independent of the three visible panels.
  const sharingGroups=['Wellbeing','Support','Capacity','Observations and handover'];
  const dailyPrefix='MY_DAY_V1:';
  const reviewPrefix='MY_REVIEW_EXCERPT_V1:';
  // Keep the original three response values and their original scores.
  // Additional choices sit between those anchors, so historical trends stay comparable.
  const dayFactors=[
    ['regulation','Emotional regulation',['Harder','A bit harder','Usual','A bit easier','Easier'],[-1,-0.5,0,0.5,1],/regulat|distress|overwhelm/i,'◐'],
    ['sleep','Sleep',['Poor','Restless','Usual','Good','Restorative'],[-1,-0.5,0,0.5,1],/sleep|rested|restorative/i,'☾'],
    ['sensory','Sensory sensitivity',['More','A bit more','Usual','A bit less','Less'],[-1,-0.5,0,0.5,1],/sensory|sensitivity|noise|light|overstimulat/i,'◉'],
    ['swallowing','Swallowing',['Harder','A bit harder','Usual','A bit easier','Easier'],[-1,-0.5,0,0.5,1],/swallow|chok|dysphagia/i,'◌'],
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
    pace:['A slower pace','My usual pace','A faster pace','Decide on the day'],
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
  const daySupportTaskLabels=[...new Set([...workerTaskLabels,'Dog walk','Groceries'])];
  const workerOutingLabels=typeof outingOptions!=='undefined'?outingOptions.map(o=>o[0]):['Errands','Groceries','Dog walk','Social','Appointment','Work'];
  const workerGoals=typeof contextChoices!=='undefined'&&contextChoices.goals?contextChoices.goals.choices.map(c=>c[0]):['Daily activities', 'Home', 'Physical health', 'Communication', 'Emotional wellbeing', 'Relationships and community', 'Professional and creative pursuits'];
  const homeGoal='Home and daily activities',communicationGoal='Communication and autonomy';
  const goalGroup=v=>v==='Home'||v==='Daily activities'?homeGoal:v==='Communication'||v==='Autonomy'?communicationGoal:v;
  const dayGoalLabels=[...new Set(workerGoals.map(goalGroup))];
  const assistanceLabels=typeof contextChoices!=='undefined'&&contextChoices.assistance?contextChoices.assistance.choices.map(c=>c[0]):['Supervised', 'Reassured', 'Assisted when asked', 'Helped initiate tasks', 'Helped finish tasks', 'Completed tasks for Georgia'];
  const dayTaskIcons=[
    'M4 20l5-10 5 3-6 8zM11 11l7-9M4 17l6 3',
    'M3 3h18v18H3zM3 8h18M6 5h1M10 5h1M17 14a5 5 0 11-10 0 5 5 0 0110 0',
    'M3 5v16M21 12v9M3 17h18M3 12h18v5M6 8h5v4H6zM13 8h5v4h-5z',
    'M5 3v7M2 3v4c0 4 6 4 6 0V3M5 11v10M16 3v18M16 3c-5 5-5 10 0 10',
    'M5 4h14v17H5zM9 2h6v4H9zM8 10h2M12 10h4M8 15h2M12 15h4',
    'M8 12c-3 0-5 3-4 6s4 3 8 1c4 2 7 2 8-1s-1-6-4-6M6 8a2 2 0 110-4 2 2 0 010 4M11 6a2 2 0 110-4 2 2 0 010 4M16 7a2 2 0 110-4 2 2 0 010 4M20 11a2 2 0 110-4 2 2 0 010 4',
    'M3 4h18v12H9l-6 5zM7 8h10M7 12h7',
    'M8 12a4 4 0 100-8 4 4 0 000 8M16 12a4 4 0 100-8M2 21v-3a6 6 0 0112 0v3M17 14a5 5 0 015 5v2',
    'M8 6V3h8v3M3 6h18v15H3zM3 12h18M10 12v3h4v-3',
    'M12 21S2 15 2 9a5 5 0 0110-3 5 5 0 0110 3c0 6-10 12-10 12z'
  ];
  function dayIcon(key,index){
    if(key==='helped'&&daySupportTaskLabels[index]==='Dog walk')index=5;
    if(key==='helped'&&daySupportTaskLabels[index]==='Groceries')index=3;
    if(key==='goals')index=workerGoals.findIndex(v=>goalGroup(v)===dayGoalLabels[index]);
    if(key==='goals'&&typeof contextGraphic==='function')return contextGraphic('goals',index);
    const paths=key==='goals'?['M4 11l8-7 8 7v9h-6v-6h-4v6H4z', 'M3 10l9-7 9 7M5 9v12h14V9', 'M4 12h4l3-7 3 14 3-7h3', 'M4 4h16v12H9l-5 5z', 'M12 21S2 15 2 9a5 5 0 0110-3 5 5 0 0110 3c0 6-10 12-10 12z', 'M8 12a4 4 0 100-8 4 4 0 000 8M16 12a4 4 0 100-8M2 21v-3a6 6 0 0112 0v3M17 14a5 5 0 015 5v2', 'M8 6V3h8v3M3 6h18v15H3zM3 12h18M10 12v3h4v-3']:dayTaskIcons;
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[index]+'"/></svg>';
  }
  const managedTileGroups=[
    ['Nurture','nurture',[['Get up','Get up','rise'],['Showered','Shower','shower'],['Brushed teeth','Brush teeth','teeth'],['Got dressed','Get dressed','shirt'],['Choose outfit for tomorrow','Choose outfit for tomorrow','hanger']]],
    ['Nourish','nourish',[['Breakfast','Breakfast','breakfast'],['Lunch','Lunch','meal'],['Dinner','Dinner','meal']]],
    ['Hydrate','hydrate',Array.from({length:4},(_,i)=>['Glass '+(i+1),'Glass '+(i+1),'glass'])],
    ['Maintain','maintain',[['Hang up towel','Hang up towel','towel'],['Tidy room','Tidy room','bed'],['Laundry','Do laundry','laundry'],['Put away clothes','Put away clothes','hanger'],['Food preparation','Meal prep','meal']]]
  ];
  const managedTileMeta=value=>managedTileGroups.flatMap(g=>g[2]).find(t=>t[0]===value)||[value,dayTaskLabel(value),/dog|myra/i.test(value)?'dog':/grocer|errand/i.test(value)?'groceries':/admin|appointment/i.test(value)?'admin':/clean|chore/i.test(value)?'clean':/communication|message/i.test(value)?'talk':/social/i.test(value)?'social':/work|professional/i.test(value)?'work':/eat|food|cook/i.test(value)?'meal':/drink/i.test(value)?'glass':/sheet|bed/i.test(value)?'bed':/self.care/i.test(value)?'shirt':'general'];
  const managedTileIllustrations={
    rise:['M12 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z M9 9h6l2 2 2.5 6-2.3 1-2.1-4V23h-3v-6h-.4v6h-3v-9l-2.2 4.1-2.2-1 2.4-6 2.3-2Z',''],
    shower:['M3 3h3l3 3-1.2 1.2L5 4.7H3Z M8 9l6-6 3 1.6 2 2-8 8-2-2Z','M11 15l-1 2m4-1-1 2m4-5-1 2m4-1-1 2m-3 2-1 2m5-1-1 2M7 18l-1 2'],
    teeth:['M3 7h7l1 15H2L3 7Z M4 1h5v6H4Z M17 2h4v7h-4Z M18 9h2v13h-2Z','M4 11h5v7H4ZM17 4h4m-4 2h4'],
    shirt:['M8 3l4 2 4-2 5 4-3 5-3-1v11H9V11l-3 1-3-5 5-4Z','M8 3c1 4 7 4 8 0M9 19h6'],
    hanger:['M4 17h16l2 4H2z','M12 8a2 2 0 1 0-2-2m2 2v3L3 17m9-6 9 6'],
    breakfast:['M2 8h11v6a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5Z M14 16c2-4 6-4 8 0l-1 4h-8Z','M13 9h2a3 3 0 0 1 0 6h-2M1 21h13M5 2c-2 2 2 3 0 4m5-4c-2 2 2 3 0 4m6 11 2 3m2-4-1 4'],
    meal:['M3 12h18a9 9 0 0 1-18 0Z M8 20h8l1 2H7Z M5 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z M10 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z M17 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z','M5 12v-2m5 2V9m7 3V8M3 15h18'],
    glass:['M4 3h16l-2 18H6Z','M4 4c4 2 12 2 16 0M5 11c4-3 8 3 14 0'],
    towel:['M8 4h8v18l-4-2-4 2Z M16 4h3v14h-3Z','M3 2h18M8 15h8'],
    bed:['M3 12h18v6H3Z M5 8h6v4H5Z M13 8h6v4h-6Z','M3 3v19m18-12v12M3 18h18M5 8V6h14v2'],
    laundry:['M3 2h18v20H3Z M12 20a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z','M3 7h18M6 4h1m3 0h1m-4 10c3-4 7 4 10 0'],
    dog:['M8 12c-3 0-5 3-4 6s4 3 8 1c4 2 7 2 8-1s-1-6-4-6Z M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM11 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM16 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM20 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',''],
    groceries:['M3 8h18l-2 13H5Z','M7 8l3-5m7 5-3-5M9 11v6m6-6v6'],
    admin:['M5 4h14v17H5Z M9 2h6v4H9Z','M8 10h2m2 0h4m-8 5h2m2 0h4'],
    clean:['M4 20l5-10 5 3-6 8Z','M11 11l7-9M4 17l6 3'],
    talk:['M3 4h18v12H9l-6 5Z','M7 8h10m-10 4h7'],
    work:['M3 6h18v15H3Z','M8 6V3h8v3M3 12h18M10 12v3h4v-3'],
    social:['M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-3a6 6 0 0 1 12 0v3Z M17 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M17 14a5 5 0 0 1 5 5v2Z',''],
    general:['M5 4h14v17H5Z','M8 9h8m-8 5h8m-8 4h5']
  };
  const managedTileColours={rise:'#d7ad88',shower:'#90c8df',teeth:'#a4c7de',shirt:'#9eb2da',hanger:'#c5a1ce',breakfast:'#e3b774',meal:'#a6c98e',glass:'#86cce6',towel:'#b8a9d6',bed:'#9bbacb',laundry:'#97c5c5',dog:'#d3af8b',groceries:'#a5c58b',admin:'#e5cb90',clean:'#e1bf87',talk:'#a5bfdf',work:'#b7a3ce',social:'#e0b89b',general:'#a6c9c4'};
  function managedTileGraphic(value){
    const key=managedTileMeta(value)[2],p=managedTileIllustrations[key]||managedTileIllustrations.general,colour=managedTileColours[key]||managedTileColours.general;
    return '<svg class="managed-picture" style="--managed-colour:'+colour+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="managed-fill" fill-rule="evenodd" d="'+p[0]+'"/><path d="'+p[1]+'"/></svg>';
  }
  const workerActivityLabels=[...workerTaskLabels,'Eat','Drink',...workerOutingLabels.filter(label=>!['Social','Work'].includes(label))];
  // Keep the stored task key shared with the worker form.
  const dayTaskLabel=value=>value==='Self-care'?'Shower/get dressed':value;
  // Match older entries without changing the saved values until this switch is edited.
  const activityKey=v=>v==='Ate'||v==='Eating'?'Eat':v==='Drank'||v==='Drinking'?'Drink':v;
  const hasActivity=(values,value)=>(values||[]).some(item=>activityKey(item)===value);
  function managedStatus(choices,value){
    const managed=hasActivity(choices.activities,value),unmanaged=hasActivity(choices.unmanaged,value);
    return managed&&!unmanaged?2:unmanaged&&!managed?0:1;
  }
  function setManagedStatus(choices,value,status){
    if(![0,1,2].includes(status))return;
    choices.activities=(choices.activities||[]).filter(item=>activityKey(item)!==value);
    choices.unmanaged=(choices.unmanaged||[]).filter(item=>activityKey(item)!==value);
    if(status===2)choices.activities.push(value);
    if(status===0)choices.unmanaged.push(value);
  }
  const managedStatusLabels=['Not managed','Not recorded','Managed'];
  // Show a single answer for equivalent labels without rewriting saved records.
  const supportLabel=value=>value==='Communicating'?'Communication':value;
  function supportAnswers(choices){
    return [...new Set([...(choices.helped||[]),...(choices.enabled||[])].map(supportLabel))];
  }
  function toggleSupportAnswer(choices,value){
    if(supportAnswers(choices).includes(value)){
      for(const key of ['helped','enabled']){
        if(choices[key])choices[key]=choices[key].filter(answer=>supportLabel(answer)!==value);
      }
    }else{
      const key=daySupportTaskLabels.includes(value)?'helped':'enabled';
      choices[key]=[...(choices[key]||[]),value];
    }
  }
  function shownChoices(key,selected=[]){
    const mirrored={helped:daySupportTaskLabels,activities:workerActivityLabels,unmanaged:workerActivityLabels,
      priorities:['Emails, replies and messages','NDIS admin','Food preparation','Groceries','Cleaning and tidying','Professional participation','Organising an appointment']};
    if(key==='tomorrow'||key==='tomorrowHelp')return [...new Set(selected)];
    const primary=mirrored[key]||compactChoices[key]||choiceLists[key]||[];
    return [...new Set([...primary,...selected])];
  }
  const approachChoices=["Wait until I bring it up, or write for the next person.","Offer to actively help me.","Mention it, expect hesitation.","Ask if I feel up to it and set a timer.","Bring enthusiasm and support."];
  const anxietyLabels=['Not recorded','None','Mild','Moderate','High','Overwhelming'];
  function parsePayload(value,prefix){try{if(typeof value!=='string'||!value.startsWith(prefix))return null;const parsed=JSON.parse(value.slice(prefix.length));return parsed&&typeof parsed==='object'?parsed:null;}catch{return null;}}
  function asDaily(row){const d=parsePayload(row?.outcome,dailyPrefix);return d&&row.kind==='evidence'&&d.date===row.record_date&&d.ratings&&d.choices&&d.notes&&d.share?{...d,id:row.id}:null;}
  function dayEntries(records=rows){return records.map(asDaily).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date));}
  function blankDay(date){return {id:crypto.randomUUID(),date,prioritiesUnderTomorrow:true,ratings:{},choices:{},notes:{},share:{},supportHours:null,appointment:false,effect:'',anxiety:0,approach:''};}
  function dayDraftFor(date,records=rows,id){
    const matches=records.filter(r=>r.record_date===date).map(asDaily).filter(Boolean);
    return matches.find(d=>d.id===id)||matches[0]||blankDay(date);
  }
  function isSavedDay(d){return rows.some(r=>r.id===d.id&&r.record_date===d.date);}
  const savedDayIndexes=new WeakMap();
  function savedDayPicker(d){
    if(!savedDayIndexes.has(rows)){
      const index=rows.filter(r=>r.kind==='evidence'&&String(r.outcome||'').startsWith(dailyPrefix)&&asDaily(r))
        .map(r=>({id:r.id,record_date:r.record_date})).sort((a,b)=>b.record_date.localeCompare(a.record_date));
      savedDayIndexes.set(rows,index);
    }
    const days=savedDayIndexes.get(rows);
    if(!days.length)return '';
    const counts=new Map();
    const options=days.map(r=>{
      const date=r.record_date,index=(counts.get(date)||0)+1;
      counts.set(date,index);
      const label=formatDate(date)+(index>1?', entry '+index:'');
      return '<option value="'+safe(r.id)+'"'+(r.id===d.id?' selected':'')+'>'+safe(label)+'</option>';
    });
    return '<label class="saved-day-picker">Edit saved day<select data-edit-saved-day '+(saving?'disabled':'')+'><option value="" disabled'+(isSavedDay(d)?'':' selected')+'>Choose a saved day</option>'+options.join('')+'</select></label>';
  }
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
  const supportReflectionLabel='What I appreciated or noticed about my support person';
  function supportReflection(notes){
    return [notes.appreciation,notes.observation].filter(value=>value?.trim()).join('\n\n');
  }
  function daySections(d){
    const c=d.choices||{},n=d.notes||{},r=d.ratings||{};
    const add=(label,value)=>String(value??'').trim()?label+': '+value:'';
    const list=(label,key)=>add(label,(c[key]||[]).map(dayTaskLabel).join(', '));
    // Older records keep the sharing permissions originally chosen for these answers.
    const priorities=[add('Priorities',(c.priorities||[]).map((v,i)=>(i+1)+'. '+dayTaskLabel(v)).join('; ')),add('Details',n.priorities),d.anxiety>0?add('Anxiety',anxietyLabels[d.anxiety]):'',add('How to approach this',d.approach)];
    return [
      [...dayFactors.map(f=>add(f[1],r[f[0]])),add('Wellbeing',n.wellbeing)].filter(Boolean).join('\n'),
      [add('Support person',n.supportPerson),supportHoursValue(d.supportHours)!==null?add('Support hours',supportHoursValue(d.supportHours)+' hrs'):'',add('Support helped with',supportAnswers(c).map(dayTaskLabel).join(', ')),add('Support',n.support),add('Highest level of assistance',d.assistance),add('Assistance details',n.assistance),list('Goal category','goals'),add('Goal details',n.goals),...(d.appointment?[add('Appointment',n.appointment||d.appointmentEvent?.title),add('Appointment type',d.appointmentType),add('Effectiveness',effects[d.effect]),list('What changed','appointmentChanges'),add('Outcome',n.appointmentOutcome)]:[])].filter(Boolean).join('\n'),
      [list('Things I managed','activities'),list('Things I could not manage','unmanaged'),add('Other things I could not manage',n.unmanaged),...(d.prioritiesUnderTomorrow?[]:priorities)].filter(Boolean).join('\n'),
      [list('Appreciation','appreciation'),list('Observation','observations'),add(supportReflectionLabel,supportReflection(n)),list('Pace for tomorrow','pace'),...(d.prioritiesUnderTomorrow?priorities:[]),list('Tomorrow','tomorrow'),list('Support tomorrow','tomorrowHelp'),add('Tomorrow details',n.tomorrow)].filter(Boolean).join('\n')
    ];
  }
  const extraDayGroups=['mood','medication','risks'];
  const extraMedicationOptions=['No','Needed but did not take','Needed and took'];
  const medicationGroups={medicationDaytime:['None','Once','Twice or more'],medicationSleep:['None','Took at a reasonable time','Took late','Not enough']};
  const extraRiskOptions=["Physical injury","Not eating or drinking enough","Feeling distressed and existential dread","Isolating myself or not going out","Pain getting worse","Difficulty communicating","Not showering or looking after myself","Unhelpful hyperfixating"];
  const legacyRiskOptions=["Feeling distressed or experiencing existential dread","Feeling distressed or sensitive","Inadequate food or fluid intake","Emotional distress or sensitivity","Social isolation or reduced outings","Worsening pain","Communication difficulty","Difficulty with showering or self-care","Not eating or drinking enough","Social isolation or not going out","Not showering or looking after myself",'Social isolation','Falls or physical injury','Not eating or drinking enough','Medication management','Emotional distress','Shutdown or overwhelm','Self harm or suicidal thoughts','Difficulty keeping myself safe','Other'];
  function recordedRiskOptions(e){return (Array.isArray(e?.risks)?e.risks:[]).filter(v=>extraRiskOptions.includes(v)||legacyRiskOptions.includes(v));}
  const dayAppointmentTypes={
    'Psychology':['Emotional regulation','Anxiety','Mood','Understanding','Coping strategies','Confidence'],
    'Speech pathology':['Communication','Being understood','AAC','Speech','Swallowing','Communication strategies'],
    'Occupational therapy':['Daily activities','Self care','Sensory demands','Energy management','Assistive technology','Practical strategies'],
    'Neurophysiotherapy':['Movement','Dystonia or spasms','Positioning','Balance','Pain','Physical fatigue'],
    'Physiotherapy':['Movement','Mobility','Pain','Balance','Strength','Physical fatigue'],
    'Exercise physiology':['Movement','Endurance','Strength','Physical fatigue','Exercise tolerance'],
    'GP or specialist':['Symptoms','Pain','Medication discussed','Investigations','Understanding','Follow up plan'],
    'Other':['Pain','Movement','Communication','Emotional regulation','Understanding','Energy','Confidence','Practical strategies']
  };
  function appointmentTypeFor(title){
    const t=String(title||'').toLowerCase();
    if(/neurophysio/.test(t))return 'Neurophysiotherapy';
    if(/physio/.test(t))return 'Physiotherapy';
    if(/psycholog|counsell/.test(t))return 'Psychology';
    if(/speech|patholog/.test(t))return 'Speech pathology';
    if(/occupational therapy|\bot\b/.test(t))return 'Occupational therapy';
    if(/exercise physiolog/.test(t))return 'Exercise physiology';
    if(/\bgp\b|doctor|specialist|neurolog|medical/.test(t))return 'GP or specialist';
    return '';
  }
  function dayCalendarAppointments(date,calendar){
    const cancelled=v=>/cancelled|canceled|missed|did not happen/i.test(String(v||''));
    const events=(calendar?.events||[]).filter(e=>e.day&&date>=String(e.day)&&date<=String(e.until||e.day)&&/appointment/i.test(String(e.type||''))&&!cancelled(e.type)&&!cancelled(e.title));
    const day=(calendar?.days||[]).find(x=>Number(x.number)===Number(date.slice(8)));
    for(const [line,m] of Object.entries(day?.lineMetadata||{})){
      if(!/appointment/i.test(String(m.type||''))||cancelled(m.type)||cancelled(line))continue;
      const title=m.title||line;
      if(!events.some(e=>m.eventId&&String(e.id)===String(m.eventId)||e.title===title&&e.time===m.time))events.push({id:m.eventId,title,time:m.time,day:date,type:m.type});
    }
    const choices=new Map();
    for(const e of events){
      const title=String(e.title||'').trim().slice(0,160),time=String(e.time||'').slice(0,80);
      if(!title)continue;
      const id=String(e.id||[e.day,title,time].join('|')).slice(0,500);
      if(!choices.has(id))choices.set(id,{id,title,time});
    }
    return [...choices.values()];
  }
  function appointmentCalendarOptions(d,calendar){
    const items=dayCalendarAppointments(d.date,calendar),saved=d.appointmentEvent;
    if(saved?.id&&!items.some(item=>item.id===saved.id))items.push(saved);
    return '<option value="">Choose manually</option>'+items.map(item=>'<option value="'+safe(item.id)+'" '+(saved?.id===item.id?'selected':'')+'>'+safe([item.time,item.title].filter(Boolean).join(' · '))+'</option>').join('');
  }
  function appointmentTypeOptions(d){
    return '<option value="">Select type</option>'+Object.keys(dayAppointmentTypes).map(type=>'<option value="'+safe(type)+'" '+(d.appointmentType===type?'selected':'')+'>'+safe(type)+'</option>').join('');
  }
  function appointmentChangeOptions(d,selected=[]){
    const options=Object.hasOwn(dayAppointmentTypes,d.appointmentType)?[...dayAppointmentTypes[d.appointmentType],'No noticeable change']:compactChoices.appointmentChanges;
    return [...new Set([...options,...selected])];
  }
  function moodSelection(v){
    if(!v||!Number.isFinite(v.angle)||!Number.isFinite(v.radius)||!Number.isFinite(v.darkness))return null;
    if(v.angle<0||v.angle>360||v.radius<0||v.radius>100||v.darkness<0||v.darkness>100)return null;
    return {angle:v.angle,radius:v.radius,darkness:v.darkness};
  }
  function moodColor(v){
    const r=1-v.radius/100,wave=(1+Math.cos(v.angle*Math.PI/180))/2,h=207+17*wave,s=(34+22*r)/100,l=(97-96*r)*(1-v.darkness/120)/100;
    const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};
    return '#'+f(0)+f(8)+f(4);
  }
  function extraDayLines(d){
    const e=d.extraDay||{},m=moodSelection(e.mood),n=e.notes||{};
    const line=(label,value)=>String(value??'').trim()?label+': '+value:'';
    return {
      mood:[line('Mood shade',m?moodColor(m):''),line('Mood notes',n.mood)].filter(Boolean).join('\n'),
      medication:[line('Additional or PRN medication',extraMedicationOptions.includes(e.medication)?e.medication:''),line('Daytime medication',medicationGroups.medicationDaytime.includes(e.medicationDaytime)?e.medicationDaytime:''),line('Last night medication',medicationGroups.medicationSleep.includes(e.medicationSleep)?e.medicationSleep:''),line('Medication notes',n.medication)].filter(Boolean).join('\n'),
      risks:[line('Risks and concerns',recordedRiskOptions(e).join(', ')),line('Risk notes',n.risks)].filter(Boolean).join('\n')
    };
  }
  function extraDayMarkup(d,part='all'){
    const e=d.extraDay||{},n=e.notes||{},m=moodSelection(e.mood),v=m||{angle:180,radius:50,darkness:15};
    const notes=(key,label)=>{const value=String(n[key]||''),id='extra-'+key,open=typeof dayTextOpen!=='undefined'&&dayTextOpen.has(id);return '<details class="records-day-text" data-day-text="'+id+'" '+(open?'open':'')+'><summary><span>'+safe(label)+'</span><span class="records-note-filled">'+(value.trim()?'Has note':'')+'</span></summary><div><textarea aria-label="'+safe(label)+'" data-extra-note="'+key+'" maxlength="500" rows="2">'+safe(value)+'</textarea></div></details>';};
    const mood='<section class="day-extra day-mood-section"><h3>Today&#39;s shade of blue</h3><div class="day-mood-layout"><canvas class="day-mood-wheel" width="220" height="220" tabindex="0" aria-label="Blue mood colour wheel. Tap or use arrow keys to choose a shade." data-mood-wheel></canvas><div class="day-mood-controls"><div class="day-mood-actions"><span class="day-mood-swatch" data-mood-swatch style="background:'+(m?moodColor(m):'transparent')+'"></span> <span data-mood-status>'+(m?'Shade selected':'Not recorded')+'</span><button type="button" class="personal-action" data-mood-clear>Clear</button></div></div></div></section>';
    const rest=
      '<section class="day-extra"><h3>Additional medication</h3>'+Object.entries(medicationGroups).map(([group,options])=>'<fieldset class="records-choice"><legend>'+(group==='medicationDaytime'?'Daytime':'Last night')+'</legend><div class="personal-chips">'+options.map(value=>'<button type="button" class="personal-chip" data-extra-medication="'+safe(value)+'" data-extra-medication-group="'+group+'" aria-pressed="'+(e[group]===value)+'">'+safe(value)+'</button>').join('')+'</div></fieldset>').join('')+(extraMedicationOptions.includes(e.medication)?'<p class="personal-meta">Previous answer. '+safe(e.medication)+'</p>':'')+notes('medication','Details')+'</section>'+
      '<section class="day-extra"><h3>Risks and concerns</h3><div class="day-extra-risk">'+[...new Set([...extraRiskOptions,...recordedRiskOptions(e)])].map(value=>'<label><input type="checkbox" data-extra-risk="'+safe(value)+'" '+(Array.isArray(e.risks)&&e.risks.includes(value)?'checked':'')+'>'+safe(value)+'</label>').join('')+'</div>'+notes('risks','What happened, what helped, and any ongoing concerns')+'</section>';
    return part==='mood'?mood:part==='rest'?rest:mood+rest;
  }
  function sharedDay(d,target){
    const included=daySections(d).filter((value,i)=>value&&d.share?.[i]?.[target]===true);
    if(target==='handover'&&d.notes?.handover?.trim())included.push(d.notes.handover.trim());
    return included.join('\n\n');
  }
  function dailyRecord(d){
    if(d.supportHours!==null&&d.supportHours!==undefined&&String(d.supportHours).trim()!==''&&supportHoursValue(d.supportHours)===null)throw Error('Enter support hours from 0 to 24 in quarter-hour increments.');
    const payload=dailyPrefix+JSON.stringify(d);
    const summary=[...daySections(d),...Object.values(extraDayLines(d))].filter(Boolean).join('\n\n');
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
  function personNames(value){
    return String(value||'').split(',').map(name=>name.trim()).filter(Boolean);
  }
  function personStyle(name){
    const colour=typeof workerColour==='function'?workerColour(name)?.[0]:null;
    return '--person-bg:'+safe(colour||'#e4eff2');
  }
  function personValues(value){
    return personNames(value).map(name=>'<span style="'+personStyle(name)+'">'+safe(name)+'</span>').join('')||'Choose names';
  }
  function personOptions(names,value){
    const selected=personNames(value).map(dayWorkerKey);
    const seen=new Set();
    return [...personNames(value),...names].map(name=>{
      const key=dayWorkerKey(name);
      if(!key||seen.has(key))return '';
      seen.add(key);
      return '<label style="'+personStyle(name)+'"><input type="checkbox" data-person-option value="'+safe(name)+'"'+(selected.includes(key)?' checked':'')+'>'+safe(name)+'</label>';
    }).join('');
  }
  function syncPersonPicker(field){
    const picker=field.closest('.records-person-picker');
    picker.querySelector('.records-person-values').innerHTML=personValues(field.value);
    const selected=personNames(field.value).map(dayWorkerKey);
    picker.querySelectorAll('[data-person-option]').forEach(input=>{input.checked=selected.includes(dayWorkerKey(input.value));});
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
      const appointmentPicker=document.querySelector('#personal-space [data-day-calendar-appointment]');
      if(appointmentPicker)appointmentPicker.innerHTML=appointmentCalendarOptions(dailyDraft,result);
      if(isSavedDay(dailyDraft))return;
      if(prefillSupportPerson(dailyDraft)){
        const field=document.querySelector('#personal-space [data-day-note="supportPerson"]');
        if(field){field.value=dailyDraft.notes.supportPerson;syncPersonPicker(field);}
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
    const editing=isSavedDay(d);
    if(!editing){prefillSupportPerson(d);prefillSupportHours(d);}
    const textField=(key,label,single=false)=>{
      const value=key==='observation'?supportReflection(d.notes):d.notes[key]||'';
      const limit=key==='observation'?1002:500;
      const field=single?'<input type="text" maxlength="160" aria-label="'+safe(label)+'" data-day-note="'+key+'" value="'+safe(value)+'">':'<textarea rows="2" maxlength="'+limit+'" aria-label="'+safe(label)+'" data-day-note="'+key+'">'+safe(value)+'</textarea>';
      return '<details class="records-day-text" data-day-text="'+key+'" '+(dayTextOpen.has(key)?'open':'')+'><summary><span>'+safe(label)+'</span><span class="records-note-filled">'+(String(value).trim()?'Has note':'')+'</span></summary><div>'+field+'</div></details>';
    };
    const chip=(key,value,selected,rank)=>{
      const mark=rank>0?rank:selected?'✓':'';
      return '<button type="button" class="personal-chip records-choice-chip" data-day-choice="'+key+'" data-value="'+safe(value)+'" aria-pressed="'+selected+'"><span class="records-mark" aria-hidden="true">'+mark+'</span><span>'+safe(dayTaskLabel(value))+'</span>'+(rank>0?'<span class="day-sr">Priority '+rank+'</span>':'')+'</button>';
    };
    const group=(key,label,ranked=false)=>{
      const selected=key==='helped'?supportAnswers(d.choices):d.choices[key]||[],visible=key==='appointmentChanges'?appointmentChangeOptions(d,selected):shownChoices(key,selected);
      const hint=ranked?'<span class="journal-hint">Select in order of priority.</span>':'';
      return '<div class="records-choice journal-question" data-choice-group="'+key+'" role="group" aria-labelledby="journal-question-'+key+'"><div class="journal-question-title" id="journal-question-'+key+'">'+safe(label)+hint+'</div><div class="personal-chips">'+visible.map(v=>chip(key,v,selected.includes(v),ranked?selected.indexOf(v)+1:0)).join('')+'</div></div>';
    };
    const rating=f=>'<div class="records-choice records-factor journal-factor" role="group" aria-labelledby="journal-factor-'+f[0]+'"><div class="journal-factor-title" id="journal-factor-'+f[0]+'">'+safe(f[1])+'</div><div class="records-rating">'+f[2].map((v,i)=>'<button type="button" class="personal-chip" data-day-rating="'+f[0]+'" data-score="'+f[3][i]+'" data-value="'+safe(v)+'" aria-pressed="'+(d.ratings[f[0]]===v)+'"><span class="records-score-symbol" aria-hidden="true"></span><span>'+safe(v)+'</span></button>').join('')+'</div></div>';
    const panel=(i,body)=>'<details class="records-day-section" id="journal-section-'+i+'" data-day-panel="'+i+'" '+(dayOpen.has(i)?'open':'')+'><summary><span class="records-section-number" aria-hidden="true">0'+(i+1)+'</span><span>'+safe(sections[i])+'</span><span class="section-rule" aria-hidden="true"></span></summary><div class="records-section-body">'+body+'</div></details>';
    const wellbeing='<div class="day-wellbeing-layout">'+extraDayMarkup(d,'mood')+'<div class="day-wellbeing-ratings"><div class="records-rating-grid">'+dayFactors.map(rating).join('')+'</div>'+textField('wellbeing','Anything else about how I feel.')+'</div></div>'+extraDayMarkup(d,'rest');
    const appointment='<label class="records-inline"><input type="checkbox" data-day-appointment '+(d.appointment?'checked':'')+'> I had an appointment.</label>'+(d.appointment?'<div class="day-extra"><label>Appointment from your calendar<select data-day-calendar-appointment>'+appointmentCalendarOptions(d,calendarForDay(d.date))+'</select></label><label>Appointment type<select data-day-appointment-type>'+appointmentTypeOptions(d)+'</select></label><p class="personal-meta">Choose a calendar appointment or enter one manually. The type changes the outcome choices below.</p></div>'+textField('appointment','Appointment or practitioner',true)+'<fieldset class="records-choice"><legend>Appointment effectiveness</legend><div class="personal-chips">'+Object.entries(effects).map(([key,value])=>'<button type="button" class="personal-chip" data-day-effect="'+key+'" aria-pressed="'+(d.effect===key)+'">'+safe(value)+'</button>').join('')+'</div></fieldset>'+group('appointmentChanges','What did the appointment affect?')+textField('appointmentOutcome','Appointment changes'):'');
    const hours=supportHoursValue(d.supportHours);
    const notesForDay=existingNotes().filter(n=>noteDate(n)===d.date);
    const recorded=noteHoursFor(notesForDay);
    const knownWorkers=typeof workerNames==='function'?workerNames():[];
    const suggestedWorkers=[...new Set([...notesForDay.map(n=>n.worker),...knownWorkers,...existingNotes().map(n=>n.worker)].filter(n=>typeof n==='string'&&n.trim()).map(n=>n.trim()))].slice(0,60);
    const personValue=d.notes.supportPerson||'';
    const supportPersonMarkup='<div class="records-day-person"><span id="day-person-label">Support person</span>'+
      '<details class="records-person-picker"><summary aria-labelledby="day-person-label day-person-current"><span class="records-person-values" id="day-person-current">'+personValues(personValue)+'</span></summary>'+
      '<div class="records-person-menu"><div class="records-person-options">'+personOptions(suggestedWorkers,personValue)+'</div>'+
      '<input type="text" aria-label="Support person" data-day-note="supportPerson" maxlength="160" autocomplete="off" placeholder="Name or names" value="'+safe(personValue)+'"></div></details></div>';
    const [wholeHours,minutes]=supportDurationParts(d.supportHours);
    const durationUnit=(unit,value,max,step)=>'<div class="records-duration-unit"><div class="records-duration-control"><input id="records-duration-'+unit+'" type="number" inputmode="numeric" min="0" max="'+max+'" step="'+step+'" data-support-hours="'+unit+'" value="'+safe(value)+'" placeholder="00"><label for="records-duration-'+unit+'">'+(unit==='hours'?'Hours':'Minutes')+'</label><div class="records-duration-arrows"><button type="button" data-duration-step="1" data-unit="'+unit+'" aria-label="Increase '+unit+'">▴</button><button type="button" data-duration-step="-1" data-unit="'+unit+'" aria-label="Decrease '+unit+'">▾</button></div></div></div>';
    const hoursMarkup='<fieldset class="records-choice records-hours"><legend>Support hours</legend><div class="records-hours-top">'+durationUnit('hours',wholeHours,24,1)+durationUnit('minutes',minutes,45,15)+'</div><output class="day-sr" id="records-support-hours-label">'+(hours===null?'Not recorded':safe(hours)+' hrs')+'</output><details class="day-presets"><summary>Quick hours</summary><div class="personal-chips">'+[0,2,4,6,8].map(v=>'<button type="button" class="personal-chip" data-day-hours="'+v+'" aria-pressed="'+(hours===v)+'">'+v+' h</button>').join('')+'</div>'+(recorded!==null?'<p class="personal-meta">Submitted shift notes record '+safe(recorded)+' hours. '+(supportHoursValue(recorded)!==null?'<button type="button" class="textbutton" data-day-hours="'+recorded+'" data-hours-source="recorded">Use this amount</button>':'')+'</p>':'')+'<button type="button" class="textbutton" data-clear-hours>Clear hours</button></details></fieldset>';
    const cards=(key,title,labels,selected)=>{
      const extras=key==='helped'?shownChoices(key,selected):selected;
      const other=extras.filter(v=>!labels.includes(v));
      const tiles=labels.map((v,i)=>'<button type="button" class="day-tile" data-day-choice="'+key+'" data-value="'+safe(v)+'" aria-pressed="'+selected.includes(v)+'">'+dayIcon(key,i)+'<span>'+safe(dayTaskLabel(v))+'</span></button>').join('');
      return '<fieldset class="records-choice day-cards" data-choice-group="'+key+'"><legend>'+title+'</legend><div class="day-tiles">'+tiles+'</div>'+
        (other.length?'<div class="personal-chips day-extras">'+other.map(v=>chip(key,v,selected.includes(v),0)).join('')+'</div>':'')+'</fieldset>';
    };
    const level=assistanceLabels.indexOf(d.assistance);
    const assistance='<fieldset class="records-choice day-assistance"><legend>Highest level of assistance</legend>'+
      '<input type="range" data-day-assistance min="1" max="'+assistanceLabels.length+'" step="1" value="'+Math.max(1,level+1)+'" aria-label="Highest level of assistance" aria-valuetext="'+safe(assistanceLabels[level]||'Not recorded')+'">'+
      '<output aria-live="polite">'+safe(assistanceLabels[level]||'Not recorded')+'</output><div class="day-levels">'+
      assistanceLabels.map((label,i)=>'<button type="button" data-day-level="'+i+'" aria-pressed="'+(level===i)+'">'+safe(label)+'</button>').join('')+'</div>'+
      '<button type="button" data-clear-assistance '+(level<0?'hidden':'')+'>Clear assistance level</button></fieldset>';
    // Display older Autonomy answers once without rewriting a saved entry.
    const helped=supportAnswers(d.choices);
    const goals=new Set((d.choices.goals||[]).map(goalGroup));
    if(helped.includes('Autonomy'))goals.add(communicationGoal);
    const support=cards('helped','Support received',daySupportTaskLabels,helped.filter(v=>v!=='Autonomy'))+
      textField('support','Something support made possible.')+assistance+textField('assistance','Add detail about assistance')+
      cards('goals','Goal category',dayGoalLabels,[...goals])+textField('goals','Add detail about goals')+appointment;
    const taskStatus=value=>{
      const status=managedStatus(d.choices,value),both=hasActivity(d.choices.activities,value)&&hasActivity(d.choices.unmanaged,value);
      const label=both?'Both recorded':managedStatusLabels[status];
      return '<div class="records-task-row" data-status="'+status+'">'+
        '<button type="button" data-task-toggle data-value="'+safe(value)+'" aria-describedby="day-task-help"'+(saving?' disabled':'')+'>'+
        managedTileGraphic(value)+'<span class="records-task-name">'+safe(managedTileMeta(value)[1])+'</span><span class="records-task-track" aria-hidden="true">'+
        '<svg class="records-task-tick" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m4 10 4 4 8-9"/></svg>'+
        '<svg class="records-task-cross" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="m5 5 10 10M15 5 5 15"/></svg></span>'+
        '<span class="records-task-answer" aria-live="polite">'+safe(label)+'</span></button>'+
        '<button type="button" data-task-clear aria-label="Clear answer for '+safe(dayTaskLabel(value))+'" title="Clear answer"'+(status===1&&!both?' hidden':'')+(saving?' disabled':'')+'>'+
        '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3 3 7l4 4M3 7h9a5 5 0 0 1 0 10H8"/></svg></button></div>';
    };
    const taskRows=[...new Set([...shownChoices('activities',d.choices.activities||[]),...shownChoices('unmanaged',d.choices.unmanaged||[])].map(activityKey))];
    const taskHelp='<span class="day-sr" id="day-task-help">Tap once for Managed, again for Not managed. The arrow clears your answer.</span>';
    const groupedKeys=new Set(managedTileGroups.flatMap(g=>g[2].map(t=>t[0])));
    const tileGroup=(name,key,values)=>'<section class="managed-task-group" data-group="'+key+'"><h4>'+safe(name)+'</h4><div class="managed-task-tiles">'+values.map(taskStatus).join('')+'</div></section>';
    const dailyTasks='<fieldset class="records-choice records-task-matrix"><legend>Achieved</legend>'+taskHelp+'<div class="managed-task-groups">'+managedTileGroups.map(g=>tileGroup(g[0],g[1],g[2].map(t=>t[0]))).join('')+tileGroup('Other tasks','other',taskRows.filter(v=>!groupedKeys.has(v)))+'</div></fieldset>';
    const capacity=dailyTasks+textField('unmanaged','Anything I could not manage.');
    const priorities=group('priorities','Tasks I am putting off',true)+textField('priorities','Anything specific.')+'<div class="records-range"><label>Anxiety about these things <output id="records-anxiety-label">'+safe(anxietyLabels[d.anxiety]||anxietyLabels[0])+'</output><input type="range" min="0" max="5" step="1" aria-valuetext="'+safe(anxietyLabels[d.anxiety]||anxietyLabels[0])+'" data-day-anxiety value="'+Number(d.anxiety||0)+'"></label><div class="records-range-labels"><span>Not recorded</span><span>Overwhelming</span></div></div><fieldset class="records-choice day-approach"><legend>How I want this approached</legend><div class="personal-chips">'+[...new Set([...approachChoices,...(d.approach?[d.approach]:[])])].map(v=>'<button type="button" class="personal-chip" data-day-approach="'+safe(v)+'" aria-pressed="'+(d.approach===v)+'">'+safe(v)+'</button>').join('')+'</div></fieldset>';
    const previousPlans=(d.choices.tomorrow?.length?group('tomorrow','Previously selected tasks'):'')+
      (d.choices.tomorrowHelp?.length?group('tomorrowHelp','Previously selected support'):'')+
      (d.notes.tomorrow||dayTextOpen.has('tomorrow')?textField('tomorrow','Previous notes for tomorrow.'):'');
    const savedSharing=[0,1,2,3].flatMap(i=>['handover','sunday'].filter(target=>d.share[i]?.[target]).map(target=>
      '<button type="button" class="personal-action" data-remove-sharing="'+i+'" data-target="'+target+'">Remove '+sharingGroups[i]+' from '+(target==='handover'?'handover':'Sunday email')+' draft</button>')).join('');
    const previousSharing=savedSharing?(showDayPreview?'<div class="records-sharing" role="group" aria-label="Previously selected sharing">'+savedSharing+'</div>':'<p class="journal-hint">This entry has previous sharing selections. Open Review sharing to check or remove them.</p>'):'';
    const paceValue=d.choices.pace?.[0]||'';
    const paceIndex=compactChoices.pace.indexOf(paceValue);
    const pace='<fieldset class="records-choice day-pace"><legend>Pace potentially needed</legend>'+
      '<input type="range" data-day-pace min="0" max="2" step="1" value="'+(paceIndex===0||paceIndex===2?paceIndex:1)+'" aria-label="Pace potentially needed" aria-valuetext="'+safe(paceValue||'Not recorded')+'">'+
      '<output aria-live="polite">'+safe(paceValue||'Not recorded')+'</output><div class="day-levels">'+
      ['Slower','Usual','Faster',compactChoices.pace[3]].map((label,i)=>'<button type="button" data-pace-option="'+i+'" aria-pressed="'+(i===paceIndex)+'">'+label+'</button>').join('')+'</div>'+
      '<button type="button" data-clear-pace '+(paceValue?'':'hidden')+'>Clear pace</button></fieldset>';
    const observations=textField('observation',supportReflectionLabel)+
      '<h3>Tomorrow</h3>'+pace+priorities+previousPlans+'<div class="records-handover-note">'+textField('handover','For the next person')+'<p class="journal-hint">This note goes into the handover draft.</p></div>';
    const dayDateLabel=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'));
    const dayDateMarkup='<div class="records-day-date"><span>Date</span><div class="records-date-display"><button type="button" data-day-date-step="-1" aria-label="Previous day">‹</button><button type="button" data-change-day-date aria-label="Choose date, '+safe(dayDateLabel)+'"><time datetime="'+safe(d.date)+'">'+safe(dayDateLabel)+'</time></button><button type="button" data-day-date-step="1" aria-label="Next day">›</button><input type="date" aria-label="Date" tabindex="-1" data-day-date value="'+safe(d.date)+'"></div></div>';
    return '<section class="personal-section records-day"><header><div><h2>My day</h2>'+savedDayPicker(d)+'</div>'+'</header><form data-daily-form><div class="records-day-start">'+dayDateMarkup+hoursMarkup+supportPersonMarkup+'</div>'+panel(0,wellbeing)+panel(1,support+capacity)+panel(2,observations)+previousSharing+'<div class="records-save-row"><p role="status">'+safe(dayMessage)+'</p><button type="button" class="personal-action" data-day-preview aria-expanded="'+showDayPreview+'">'+(showDayPreview?'Hide drafts':'Review sharing')+'</button><button type="submit" class="personal-action primary" '+(saving?'disabled':'')+'>'+(saving?'Saving…':editing?'Save changes':'Save my day')+'</button></div></form>'+(showDayPreview?'<div class="records-preview"><h3>Handover draft</h3><pre data-draft-for="handover">'+safe(sharedDay(d,'handover')||'Nothing selected.')+'</pre><h3>Sunday email draft</h3><pre data-draft-for="sunday">'+safe(sharedDay(d,'sunday')||'Nothing selected.')+'</pre><p class="personal-meta">Private records are not transmitted automatically by this form.</p></div>':'')+'</section>';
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
    const key={pain:'pain',movement:'movement',fatigue:'energy',sleep:'sleep',sensory:'sensory',thinking:'cognition',swallowing:'swallowing',communication:'communication',regulation:'emotionalRegulation'}[f[0]];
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
    const drafts=target=>recent.map(d=>({id:d.id,date:d.date,text:sharedDay(d,target)})).filter(x=>x.text);
    const next=drafts('handover'),sunday=drafts('sunday');
    const renderDraft=(name,items,target)=>'<section class="personal-section"><h2>'+safe(name)+'</h2><p class="personal-meta">Pending content from approved selections, not sent.</p>'+(items.length?items.map(x=>'<article class="personal-card"><caption>'+safe(formatDate(x.date))+'</caption><p>'+safe(x.text)+'</p><button type="button" class="personal-action" data-edit-draft="'+safe(x.id)+'">Edit saved day</button></article>').join(''):'<p class="personal-meta">Nothing selected.</p>')+'<button type="button" class="personal-action" data-copy-draft="'+target+'" '+(!items.length?'disabled':'')+'>Copy draft</button></section>';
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
  function recordsHeader(active){if(!financeToken)return '';return '<div class="records-shared-header">'+tabsMarkup(active)+'</div>';}
  function switchRecordsTab(key){
    if(!financeToken||!recordTabs.some(t=>t[0]===key)||saving)return;
    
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
    function extraDraft(){
      const e=dailyDraft.extraDay||(dailyDraft.extraDay={});
      e.notes=e.notes||{};e.risks=Array.isArray(e.risks)?e.risks:[];
      return e;
    }
    const moodWheel=el.querySelector('[data-mood-wheel]');
    function renderMood(){
      if(!moodWheel||!dailyDraft)return;
      const current=moodSelection(dailyDraft.extraDay?.mood),v=current||{angle:180,radius:50,darkness:15};
      const ctx=moodWheel.getContext('2d'),size=moodWheel.width,mid=size/2;
      const pixels=ctx.createImageData(size,size);
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const dx=x-mid,dy=y-mid,r=Math.hypot(dx,dy)/mid;
        if(r>1)continue;
        const angle=(Math.atan2(dy,dx)+Math.PI)*180/Math.PI;
        const rgb=parseInt(moodColor({angle,radius:r*100,darkness:v.darkness}).slice(1),16),i=(y*size+x)*4;
        pixels.data[i]=rgb>>16;pixels.data[i+1]=(rgb>>8)&255;pixels.data[i+2]=rgb&255;pixels.data[i+3]=255;
      }
      ctx.putImageData(pixels,0,0);
      if(current){const a=current.angle*Math.PI/180-Math.PI;ctx.beginPath();ctx.arc(mid+Math.cos(a)*mid*current.radius/100,mid+Math.sin(a)*mid*current.radius/100,6,0,Math.PI*2);ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();ctx.strokeStyle='#234657';ctx.lineWidth=1;ctx.stroke();}
      el.querySelector('[data-mood-swatch]').style.background=current?moodColor(current):'transparent';
      el.querySelector('[data-mood-status]').textContent=current?'Shade selected':'Not recorded';
      el.querySelectorAll('[data-mood-range]').forEach(input=>{input.value=String(v[input.dataset.moodRange]);});
    }
    if(moodWheel){
      renderMood();
      moodWheel.onkeydown=event=>{
        if(saving||!dailyDraft||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;
        event.preventDefault();
        const e=extraDraft(),v=moodSelection(e.mood)||{angle:180,radius:50,darkness:15};
        if(event.key==='ArrowLeft'||event.key==='ArrowRight')v.angle=(v.angle+(event.key==='ArrowRight'?5:355))%360;
        else v.radius=Math.max(0,Math.min(100,v.radius+(event.key==='ArrowUp'?5:-5)));
        e.mood=v;renderMood();dayInputChanged();
      };
      moodWheel.onclick=event=>{
        if(saving||!dailyDraft)return;
        const b=moodWheel.getBoundingClientRect(),dx=(event.clientX-b.left)/b.width*2-1,dy=(event.clientY-b.top)/b.height*2-1;
        const radius=Math.hypot(dx,dy);
        if(radius>1)return;
        const e=extraDraft(),v=moodSelection(e.mood)||{darkness:15};
        e.mood={angle:(Math.atan2(dy,dx)+Math.PI)*180/Math.PI,radius:radius*100,darkness:v.darkness};
        renderMood();dayInputChanged();
      };
    }

    function redrawDayControl(control){
      const attributes=Object.entries(control.dataset);
      const presetsOpen=el.querySelector('.day-presets')?.open;
      draw();
      const presets=el.querySelector('.day-presets');
      if(presets&&presetsOpen)presets.open=true;
      const next=[...el.querySelectorAll('.records-day button,.records-day input')].find(node=>
        attributes.every(([key,value])=>node.dataset[key]===value));
      next?.focus({preventScroll:true});
    }
    function editSavedDay(id){
      if(saving)return false;
      const entry=asDaily(rows.find(row=>row.id===id));
      if(!entry)return false;
      if(dailyDraft?.id!==id){
        if(dirty&&!confirm('Discard unsaved changes and open this saved day?'))return false;
        dailyDraft=entry;dirty=false;dayTextOpen.clear();showDayPreview=false;
      }
      recordsTab='day';dayMessage='';error='';draw();return true;
    }
    function changeDayDate(value){
      if(!value||!dailyDraft||value===dailyDraft.date)return false;
      if(dirty&&!confirm('Discard unsaved changes and open another day?'))return false;
      dailyDraft=dayDraftFor(value);dayTextOpen.clear();dirty=false;dayMessage='';showDayPreview=false;error='';draw();return true;
    }
    const picker=el.querySelector('.records-person-picker');
    if(picker){
      picker.onkeydown=event=>{
        if(event.key==='Escape'){event.preventDefault();picker.open=false;picker.querySelector('summary').focus();}
        if(event.key==='Enter'&&event.target.type==='text'){event.preventDefault();picker.open=false;picker.querySelector('summary').focus();}
      };
      picker.onfocusout=event=>{if(event.relatedTarget&&!picker.contains(event.relatedTarget))picker.open=false;};
    }
    function setDayPace(index){
      const slider=el.querySelector('[data-day-pace]');
      const group=slider.closest('.day-pace');
      const value=compactChoices.pace[index];
      dailyDraft.choices.pace=value?[value]:[];
      slider.value=String(index===0||index===2?index:1);
      slider.setAttribute('aria-valuetext',value||'Not recorded');
      group.querySelector('output').textContent=value||'Not recorded';
      group.querySelectorAll('[data-pace-option]').forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
      group.querySelector('[data-clear-pace]').hidden=!value;
      dayInputChanged();
    }
    function setDayAssistance(index){
      const group=el.querySelector('.day-assistance');
      const slider=group.querySelector('[data-day-assistance]');
      dailyDraft.assistance=assistanceLabels[index]||'';
      slider.value=String(Math.max(1,index+1));
      slider.setAttribute('aria-valuetext',dailyDraft.assistance||'Not recorded');
      group.querySelector('output').textContent=dailyDraft.assistance||'Not recorded';
      group.querySelectorAll('[data-day-level]').forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
      group.querySelector('[data-clear-assistance]').hidden=index<0;
      dayInputChanged();
    }
    function updateTask(row,status){
      const toggle=row.querySelector('[data-task-toggle]');
      setManagedStatus(dailyDraft.choices,toggle.dataset.value,status);
      row.dataset.status=String(status);
      row.querySelector('.records-task-answer').textContent=managedStatusLabels[status];
      if(status===1)toggle.focus({preventScroll:true});
      row.querySelector('[data-task-clear]').hidden=status===1;
      dayInputChanged();
    }
    el.onkeydown=event=>{
      if(saving||!dailyDraft||!event.target.matches('[data-task-toggle]')||event.altKey||event.ctrlKey||event.metaKey)return;
      const status={ArrowLeft:0,ArrowRight:2,Delete:1,Backspace:1}[event.key];
      if(status===undefined)return;
      event.preventDefault();
      updateTask(event.target.closest('.records-task-row'),status);
    };
    el.onclick=event=>{
      const b=event.target.closest('button');if(!b||saving)return;const d=b.dataset;
      if(dailyDraft&&(d.taskToggle!==undefined||d.taskClear!==undefined)){
        const row=b.closest('.records-task-row');
        updateTask(row,d.taskClear!==undefined?1:row.dataset.status==='2'?0:2);
        return;
      }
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
      if(d.dayHours!==undefined&&dailyDraft){const n=supportHoursValue(d.dayHours);if(n!==null){dailyDraft.supportHours=d.hoursSource==='recorded'?n:supportHoursValue(dailyDraft.supportHours)===n?null:n;dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);dirty=true;dayMessage='';redrawDayControl(b);}return;}
      if(d.clearHours!==undefined&&dailyDraft){dailyDraft.supportHours=null;dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);dirty=true;dayMessage='';redrawDayControl(b);return;}
      if(dailyDraft&&d.paceOption!==undefined){setDayPace(Number(d.paceOption));return;}
      if(dailyDraft&&d.clearPace!==undefined){setDayPace(-1);el.querySelector('[data-day-pace]').focus();return;}
      if(dailyDraft&&d.dayLevel!==undefined){setDayAssistance(Number(d.dayLevel));return;}
      if(dailyDraft&&d.clearAssistance!==undefined){setDayAssistance(-1);el.querySelector('[data-day-assistance]').focus();return;}
      if(dailyDraft&&d.moodClear!==undefined){delete extraDraft().mood;renderMood();dayInputChanged();return;}
      if(dailyDraft&&d.extraMedication!==undefined){const e=extraDraft(),group=d.extraMedicationGroup;if(!Object.hasOwn(medicationGroups,group)||!medicationGroups[group].includes(d.extraMedication))return;e[group]=e[group]===d.extraMedication?'':d.extraMedication;el.querySelectorAll('[data-extra-medication]').forEach(button=>{if(button.dataset.extraMedicationGroup===group)button.setAttribute('aria-pressed',String(button.dataset.extraMedication===e[group]));});dayInputChanged();return;}
      if(d.dayChoice&&dailyDraft){
        const key=d.dayChoice,v=d.value,old=dailyDraft.choices[key]||[];
        if(key==='helped')toggleSupportAnswer(dailyDraft.choices,v);
        else if(key==='goals'){
          const legacy=v===communicationGoal&&supportAnswers(dailyDraft.choices).includes('Autonomy');
          if(legacy)toggleSupportAnswer(dailyDraft.choices,'Autonomy');
          const remaining=old.filter(x=>goalGroup(x)!==v);
          dailyDraft.choices.goals=legacy||remaining.length!==old.length?remaining:[...old,v];
        }
        else dailyDraft.choices[key]=old.includes(v)?old.filter(x=>x!==v):[...old,v];
        dirty=true;dayMessage='';redrawDayControl(b);return;
      }
      if(d.dayRating&&dailyDraft){dailyDraft.ratings[d.dayRating]=dailyDraft.ratings[d.dayRating]===d.value?'':d.value;dirty=true;dayMessage='';redrawDayControl(b);return;}
      if(d.dayEffect&&dailyDraft){dailyDraft.effect=dailyDraft.effect===d.dayEffect?'':d.dayEffect;dirty=true;dayMessage='';redrawDayControl(b);return;}
      if(d.dayApproach&&dailyDraft){dailyDraft.approach=dailyDraft.approach===d.dayApproach?'':d.dayApproach;dirty=true;dayMessage='';redrawDayControl(b);return;}
      if(d.dayMore!==undefined){showFactors=!showFactors;draw();return;}
      if(d.dayPreview!==undefined){showDayPreview=!showDayPreview;redrawDayControl(b);return;}
      if(d.trendOlder!==undefined){trendOffset=Math.min(trendPeriod-1,trendOffset+4);draw();return;}
      if(d.trendNewer!==undefined){trendOffset=Math.max(0,trendOffset-4);draw();return;}
      if(d.keepMatch!==undefined){keepMatch(Number(d.keepMatch));return;}
      if(d.exportReview!==undefined){exportReview();return;}
      if(d.editDraft){editSavedDay(d.editDraft);return;}
      if(d.removeSharing!==undefined&&dailyDraft){
        const group=dailyDraft.share[d.removeSharing];
        if(group){group[d.target]=false;dayInputChanged();draw();}
        return;
      }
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
    el.querySelectorAll('form[data-form] input,form[data-form] select,form[data-form] textarea,form[data-daily-form] input,form[data-daily-form] textarea,form[data-daily-form] select').forEach(input=>{input.disabled=saving;});
    function dayInputChanged(){
      dirty=true;dayMessage='';
      const message=el.querySelector('.records-save-row [role=status]');
      if(message)message.textContent='';
      if(showDayPreview)el.querySelectorAll('[data-draft-for]').forEach(draft=>{
        draft.textContent=sharedDay(dailyDraft,draft.dataset.draftFor)||'Nothing selected.';
      });
    }
    function refreshDurationDisplay(){
      dayInputChanged();
      const out=document.getElementById('records-support-hours-label'),n=supportHoursValue(dailyDraft.supportHours);
      if(out)out.textContent=Number.isNaN(dailyDraft.supportHours)?'Enter a valid duration':n===null?'Not recorded':n+' hrs';
      el.querySelectorAll('.records-hours [data-day-hours][aria-pressed]').forEach(b=>b.setAttribute('aria-pressed',String(n!==null&&Number(b.dataset.dayHours)===n)));
    }
    // A tap on the first stop may not fire input when the slider is still blank.
    const paceScale=el.querySelector('[data-day-pace]');
    if(paceScale)paceScale.onclick=()=>{
      if(!saving&&dailyDraft&&dailyDraft.choices.pace?.[0]!==compactChoices.pace[paceScale.value])setDayPace(Number(paceScale.value));
    };
    const scale=el.querySelector('[data-day-assistance]');
    if(scale)scale.onclick=event=>{
      if(!saving&&dailyDraft&&!dailyDraft.assistance&&event.target.matches('[data-day-assistance]'))setDayAssistance(Number(event.target.value)-1);
    }
    el.oninput=event=>{if(saving)return;const target=event.target;
    if(dailyDraft&&target.dataset?.moodRange){const e=extraDraft(),v=moodSelection(e.mood)||{angle:180,radius:50,darkness:15};v[target.dataset?.moodRange]=Number(target.value);e.mood=v;renderMood();dayInputChanged();return;}
    if(dailyDraft&&target.dataset?.extraNote&&extraDayGroups.includes(target.dataset?.extraNote)){extraDraft().notes[target.dataset?.extraNote]=target.value;const badge=target.closest?.('[data-day-text]')?.querySelector('.records-note-filled');if(badge)badge.textContent=target.value.trim()?'Has note':'';dayInputChanged();return;}
    if(dailyDraft&&target.matches('[data-day-pace]')){setDayPace(Number(target.value));return;}
    if(dailyDraft&&target.matches('[data-day-assistance]')){setDayAssistance(Number(target.value)-1);return;}
    if(dailyDraft&&target.matches('[data-support-hours]')){
      const h=el.querySelector('[data-support-hours="hours"]'),m=el.querySelector('[data-support-hours="minutes"]');
      h.setCustomValidity('');m.setCustomValidity('');
      const n=h.validity.badInput||m.validity.badInput?NaN:supportDurationValue(h.value,m.value);
      dailyDraft.supportHours=n;dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);
      if(Number.isNaN(n))target.setCustomValidity('Enter 0 to 24 hours, with minutes in 15 minute increments.');
      refreshDurationDisplay();return;
    }
    if(dailyDraft&&target.dataset.dayNote){
      // Only consolidate old notes after an edit. The combined text uses the private observation field.
      if(target.dataset.dayNote==='observation')delete dailyDraft.notes.appreciation;
      dailyDraft.notes[target.dataset.dayNote]=target.value;
      if(target.dataset.dayNote==='supportPerson'){autoWorkerDrafts.delete(dailyDraft);target.setCustomValidity('');syncPersonPicker(target);}const badge=target.closest('[data-day-text]')?.querySelector('.records-note-filled');if(badge)badge.textContent=target.value.trim()?'Has note':'';dayInputChanged();return;}if(dailyDraft&&target.matches('[data-day-anxiety]')){dailyDraft.anxiety=Number(target.value);target.setAttribute('aria-valuetext',anxietyLabels[dailyDraft.anxiety]);dayInputChanged();const out=document.getElementById('records-anxiety-label');if(out)out.textContent=anxietyLabels[dailyDraft.anxiety];return;}const f=target.closest('form[data-form]');if(f)capture(f);};
    el.onchange=event=>{
      const target=event.target;
      if(dailyDraft&&!saving&&target.dataset?.extraRisk!==undefined){const e=extraDraft(),value=target.dataset?.extraRisk;if(extraRiskOptions.includes(value)||recordedRiskOptions(e).includes(value)){e.risks=e.risks.filter(v=>v!==value);if(target.checked)e.risks.push(value);dayInputChanged();}return;}
      if(target.matches('[data-support-hours]')){
        const n=supportHoursValue(dailyDraft?.supportHours);
        if(n!==null&&target.dataset.supportHours==='minutes')target.value=String(Math.round(n*60)%60).padStart(2,'0');
        return;
      }
      if(target.matches('[data-person-option]')&&dailyDraft&&!saving){
        const field=picker.querySelector('[data-day-note="supportPerson"]');
        const names=personNames(field.value).filter(name=>dayWorkerKey(name)!==dayWorkerKey(target.value));
        if(target.checked)names.push(target.value);
        const value=names.join(', ');
        if(value.length>field.maxLength){target.checked=false;field.setCustomValidity('Names must fit within 160 characters.');field.reportValidity();field.setCustomValidity('');return;}
        field.value=value;
        field.dispatchEvent(new Event('input',{bubbles:true}));
        return;
      }
      if(target.matches('[data-day-date]')){if(!changeDayDate(target.value)&&dailyDraft)target.value=dailyDraft.date;return;}
      if(target.matches('[data-edit-saved-day]')){
        if(!editSavedDay(target.value))target.value=dailyDraft&&isSavedDay(dailyDraft)?dailyDraft.id:'';
        return;
      }
      if(dailyDraft&&!saving&&target.matches('[data-day-calendar-appointment]')){
        const item=dayCalendarAppointments(dailyDraft.date,calendarForDay(dailyDraft.date)).find(e=>e.id===target.value);
        if(item){dailyDraft.appointmentEvent=item;dailyDraft.notes.appointment=item.title;const type=appointmentTypeFor(item.title);if(type)dailyDraft.appointmentType=type;}
        else if(!target.value)delete dailyDraft.appointmentEvent;
        else return;
        dirty=true;dayMessage='';draw();document.querySelector('#personal-space [data-day-calendar-appointment]')?.focus({preventScroll:true});return;
      }
      if(dailyDraft&&!saving&&target.matches('[data-day-appointment-type]')){
        dailyDraft.appointmentType=Object.hasOwn(dayAppointmentTypes,target.value)?target.value:'';
        dirty=true;dayMessage='';draw();document.querySelector('#personal-space [data-day-appointment-type]')?.focus({preventScroll:true});return;
      }
      if(target.matches('[data-day-appointment]')){dailyDraft.appointment=target.checked;dirty=true;dayMessage='';redrawDayControl(target);return;}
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
    if(saving||!dailyDraft||!allowed)return;
    const ticket=version;let record;
    try{record=dailyRecord(dailyDraft);}catch(e){error=e.message;draw();return;}
    saving=true;error='';draw();
    try{const result=await rpc('DaySave',[record]);if(ticket!==version||view!=='personal')return;if(result?.record?.id!==record.id)throw Error('Save was not confirmed.');rows=[result.record,...rows.filter(x=>x.id!==result.record.id)];dailyDraft=asDaily(result.record)||dailyDraft;dirty=false;dayMessage='Saved.';}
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
  // Only the owner's ordinary app launch defaults to My Day. Preserve explicit links.
  const defaultLaunch=!window.location.hash&&!window.location.search;
  function openMyDayOnLaunch(isDefault,isOwner,currentView,hasDraft,busy){
    return isDefault&&isOwner&&currentView==='submit'&&!hasDraft&&!busy;
  }
  rpc('Access').then(result=>{
    accountChecked=true;allowed=result.allowed===true;
    if(allowed){
      menu();
      const open=()=>{if(openMyDayOnLaunch(defaultLaunch,allowed,view,formDirty,isSubmitting))window.go('personal');else if(view==='personal')window.renderPersonal();};
      if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',open,{once:true});else open();
    }
    window.renderShiftNoteLink();
  }).catch(()=>{window.renderShiftNoteLink();});
})();
