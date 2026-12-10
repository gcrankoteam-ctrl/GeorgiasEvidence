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
    .managed-task-tiles span.managed-picture{position:relative;display:block;flex:none}
    .managed-picture img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}
    .managed-picture .managed-art-fill{opacity:0;transition:opacity .12s ease}
    .records-task-row[data-status="2"] .managed-art-fill,.records-task-row[data-status="0"] .managed-art-fill{opacity:1}
    .records-task-row[data-status="0"] .managed-art-fill{filter:grayscale(1) sepia(1) saturate(2) hue-rotate(300deg);opacity:.65}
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
  const managedReferenceArt={"Get up":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4QEBAODg4ODg4NDQ0SEhIODg4ODg4NDQ0QEBAQEBAQEBAQEBAQEBAQEBAkJCQAAAAAAAAAAAAAAAAAAAAAAAAAAADuFloPAAAAGHRSTlMA+f6viy8YcNBPN69VcZnTBwAAAAAAAACf6lx/AAADkklEQVR42u1biXLjIAw1IHE4brv//7WLMGCS+NqpRGd30XQ6Sdrxs56FjgeZpmHDDgxDcOBC6Aw7g8rml57eGq3VZq4X7uqtrr+16YPrEqRxOE02mITuu+AmWCxvLWjy2coDR3afuaU70fLRDfrNv0DBjdLriIh+BTHxZpx8ZL1jYIfIhh2Hk8tKlmtLj/M9ghclzbXdT1TENYgDh92QkwfeC6M+Hu9kqZhD9IcssN8NLvmoTuv4vQITD9KleC89UuYCYeDJ67fwSvVqFm961GsEp+rUoQtxqf7OL++7dD6EpAApuNH160CoUOjScq19V6eeKz5n3/SYul+XSQ/WKx2N/DY4dbU4SBgDIWA/wAj5jDaHOMoEyT5zdsanDl59VJz4mUqcexDrNIOqkwvhkJsOtvCOS0wINzm7WnqV3rWfyeQvSyz7GFAAxrd+1s+UTG2kglgzVICylL+cbTKaRCp56NcSZPEpkq0RKVI3mvaw3wkyzEzuumLyc+2v26rEdejP9Mq1AkfGyvR1A6vKqlY9mc7/tWpBnEzfSIihZBU2YLPbTu/2+6we27vp0Ghej28PZchM9U2mc3gZB1zL6X7h4dVh/kBcWVgnZdD3y0502Vs+h+9fDBi5bjQdNAdFAEs8BcbJYmPaxk5nPojmfG+WuOZjOif95WgCjymr+EnTI09tDBWNCu5BzPq64Ga2jAm6veaBx81fKG0ySQAlA1JnfQLst3aUYyk31zGHHic1Wdka14qJ6XaUcMfFId/TQ3FwjVusLFfA/ld688ES1y3T+jS4ajvPE9ebWpgcPgUuS9kwTFH4nBkuPM4ZPTBwvTGd+6lT4Mw1boHGMLks6hq4/DH2Id8tFKFejR62v/JYsXlc95lSFxL0CbB35bZoq+bbu7ufFFJx4k9L2J54HGNw3excZ3YeFW9VOPzxpscKDFUW4VD78JEVFo/H/XXeJPlcUZlURpvULfN51tiX3ZmFNBhGxQuzlncJHF/NEhrfDWAZ+8+B0XyFHwGmwyD4M8Bb8esK/Gj0mAE8gP8d4HkAD+ABPID/KmAzgAfwAB7Af90k0QJjZ+C6KSTucatz+UYqlT6Kiq0gTPJOkdFAS5zEaAw2CQuaQ/zIIqldcE3KIoZgiqI1z8Ep+ROhkM8Jrmebyjc06Ef6KFv9NopWZjvMpb389xWcX3308VnPJivzfQ5IIhhTj+0FMIB2GjbszX4D/roXKLovvYAAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEW6uHbXrYjtt3fiq5bYrojT0pv/////f399fX3//wD/AADZrom4cnKqqqrvwZfw4mMA/wAAAADWrIfluJHdsozUrIfWrIf//3+gTzdWAAAAGHRSTlMDZgYS0QQBAgIBAZkDA/8GAQD9/f0vsAIt0NPCAAADhUlEQVR42u2aDZeiIBSGgWsgas1eQPn//3QRqKnJSdoB3LMLZ2o6Vj7e1+v9SoIHLdLADfzXgQlbnzmpDO7XrwLh8WU1sECcaaeUHucep3pgQGqUNm5pZSj2QyXw5LhGxaUVZcirgNlq7926LKdpqAAeCHT6Hqw0deKXBzMcH7lKd8BkcbBkXw125BltcbDF+SvXXVXIKoAfXcuDlwpghos+BHyYxYedY8nYk1ebGl69cR07sLQHRS5WIXI9xWq9nFiNWB2y081mYxbWS6wCdl+aR+PzsXt2+VhiJfDqw/OoXQnSUfK+Q/+k5rKOxnGQ4SDqVpki/BuwMrh1Ev8sGIAxBuKxvPfbeEnwbeeCPG/jRS2mfj1Us6c5bjuXAnPu8pJfZqRs8ItwlyTXTZcO3rL5HTDwW7mlPxPjtZtx1bXgRcDwUPSY67qvvEghMH2qth4bikJggt1L8NpQQAEwbJSXT1WuLQEe6B64KwK2e0qvWvNzdvB5V2mv9ZQdPPFlF2w64ENusNhXeq2w+ZQZfB5gn/uO1iSj0uFSJnnBfYrSXuu8YMLnFO4bMSQRzDFJ6Te0TvvULw7KhDneN3wTE6WmfU4wiYnJdPPzICK8QUcTW9ac4AE7E4IxbmvuFA7HZlJnXolgEsDUVZmbqUIDIcH9UrUmbyjtIqKrLmezGSutgHBwS9roPNGrr/sEi2A2ryISs4jRkKR1GphFMP8WLMmZQ9RasExgFn3a2XK2m1L7Om8i3u/0iCKbxdHgfsLTZsXnwSRm7LSpVxL4pMw19bwGm3StSbLSLniIHl9IjQSW8MFMXm17P8oLO//eq+/i25xwlkm6a/nI8MrivodrnGH5wLFBeQV2j6g1YE4w3wXb6A0qF/gS9LN7YC5gnTXqReQ4xwOHtQUezwz3wP5drUfgModXS3edzHDrJ16BnTezkZKUDj0lgMi7CccOOGQmmStkSmttmsWOTEBmTIt3rdsOuNTU5/8Gf/4+UBesVWeOABsDt1K3Jti45AdztLkqWNn+Vo7UBTM89UeBsYEbuIEbuIEbuIEbuIEbuIF/BsZjwP53Aj4eAHZNG34oc4zUbKlnsYxgrZg8haGfl/2jMBjZQLU27m+WAsk0Xowxlw6sLA1GgZTqkV5n0rTTy5/cvv8H93PZMOYT10keT5zl/RiMQFDcbuki633AtW4IzbEauIGLrd+j9q8eNxGj5QAAAABJRU5ErkJggg=="],"Showered":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEWQyeGa3e+SzeSRy+Nrs7SctOh8vPl/f3+rq6t/f/8AAP990NYAf3///wAAAACOx96Y1e6RzOOSydH///9///8A//+Oxt2Nxds6Iog9AAAAGHRSTlOeEtZWAwsFAgMCAQcCAQD8/vsMAQIBcS/NT2YTAAAEtklEQVR42u2a6XKDOAyAfQJJdhVfwPu/6Up2uJu0BUP3hzXT6WTS8iFZl20x+CNhBVzABVzABZwfrCoVoL23oFQVLgN7rhafm4vAxOmlZIKESdlfo3FQ8JDMGmMsCf1mLtxPB98AOoGw50wEA302+IZGXlKfljT2J4MddCvs01h5/hpzkBsuk6DuJ4P1hmsNyxFN34CrjZ3RoTGXnJ251EZfw3rIkLa+AfuaizWXvO10sAZm1txGw+ngG3A7V9ggl3s4H+xuC4WN4NC0F5RFD/o5KGxTFAWAi8EpWeXkfgC7mWsZ22cJ3t+CKXofV7U+tecvS1vTZTbzZzAG08h9ZOd+BEeNjZD51f0ejEnD5XarH4CjuudwP6+xERqch2vB0DSdcLlq0a/rcYC/AHvw8CfgM7llm1rABVzABVzABVzABVzABVzA/zewql7i/ZVgtTgGDJeBUUkpZReFuc3BwllgNK4UZpSn6FbXNieB7/8Cm5+xWzq0ai4A62p11B2Py9TpYAX9ikvnkpznAlfvjoQGcLwSHI+e3fyI4Qi4fXta0TY8etbLyHG1s4FjuOg350I3cAyFOxTJGKqeDexr9Fsjqnc6Lz7xeJ2TB+w4+a0R3H9N9qRs3XrfNg7TB/3xYbCvQjtcDa2C5I3wkAWcnpXc1Yr0tI3eUWOU6ANVDo09aNZX6LWvS6HoXn5dBfyiOuQAe4wU8Ryu/qx1tzoaoFqQX16NEo/Zs2gclLRjGjYx9wfN6J5mItfBjRWCY47OAsbnSzYoLLi+0b0JvorppyowS5n4ai6BrT7qXJhyk6kJpuKr9Ahmjs/Adg02YjFXsMur5avkISsWWR+ir/ExbazBHJgQGupDRaLBzDGsMRk6akyW/ABGZ5NL7k7wUHB60OhRoeXkRR1/u8YxhfqjHUg93v1ZGhjgLQTfSclmT275EOe4HD6+z/rm+ddg5ZyWZhqRoLEfVyU1J3mMnQ8VpTZDXx3XVJrZlEQXfbnS8/xBcWyfucChJjNTxzrvp7DMM7n2HAXcPJ/5NL4p6MzYWczQWB3VYg2dGv1g5ux7wG1wuJzcy9W8QoosDOjlvmG6fMav0mTBTufC3CMwehz0crrAtwKrANKfct1y3EJvX7m6C2FMePvAqFucauoHpU38Zy4lV8npFjHXyyj9UCYVVHvBFD2MTz6NIeo0BZEUbK3y9CYxqTZosOVW4sdgL8mn8AdtOw3C0GZM8XjNrFbkwKPolD06s9pKsN8UQ/LnqRaP/eqDtkb9P/U39jJyvsw/D6eGqhKbb8RmYOyANj1fqJRSNbR3fGlN+YTvrMdqlbQQHLji6FkYY30T4M0iRycwhxp6xX0/Bz8Gj+232Qm1JKdOo5zRPVizf9PWKidmaStNh1KDsdnJBGqHzDDKGdtR5w80AmoqiahFyhCC12rjWBFsJ0HuoUZAtRFM004dE4tSvzV1MnMSLCOHjiIUJFPTcBf6VHoJ/WUVCJtcdgwcxxZpTkM3WPvwA+aOr7eq2FO29yQtaH+wEdBITlxKC1j8MH21e+baft360EgscptXTqFzjV3zdDu2MMDHc4B2/9zEri3MLAN5fx0YQo75kHJeXcAFnE3+A0TLCsXuhCqpAAAAAElFTkSuQmCC"],"Brushed teeth":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAQEBAODg4ODg4ODg4ODg4ODg4ODg4NDQ0TExMQEBAQEBAQEBAQEBAQEBAmJiYQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAADUpC/EAAAAGHRSTlMA/vaujs5uSy0VNW5UkrAGzwAAAAAAAACq4jEXAAAF60lEQVR42u2b6XLrKgyAzSYWO8l5/6e9gDBmize5/XGnmjP15Dj1h4QkhEyn6U/+JIiRAwE7+CKkeyBBGzpXsZGIlmwlL25zpYSQjgIWjHP/L0q8MvwJzfdkwLEAx69GPBEsAGbFuZoB/CP9J604k43C/o43svZ29l/1CoefRLAKF82Zxk/BxsBasB/SagOrmPJT/PJ4ItiUYP4VrDew8BfnjfOMxl4juwNmGYzzoOkapwfvg70jw7IsoLXMYHgAPKMfC/TUHixWz0fxs6MZN0SwzRpn/YfgHMQR/GJ8ecC5HM4hoMYLH4B9nAVZBI/OJZ7ReALMkrNOM96DC+cSm3HI4ErmztTvDTxhOCkymPcpV/MBOBs2amz4T4B751KMSz1rLyAjWNPBqveRudXYqrwwJK/WONMkjXuwHIKrOCaDpY+TybZTvCVIlI8HCx2iKWYuMYq4i+I4rnKl8P6hqnCFCPYRT8qY8Qm8LC7ix64AEa1Xw8gpr9U+fCtBVunqjx4syeBQdYCbbBYjMBm3zqVSIagiWFHBmvfLm38ot1/CCWsuQ05chg/Cwnil3jU5V4FRxFqG3BavyWjk/XCw1vOVgA51oQ7RRAJ7ow7WCIzkKqI4+2e3MCCDw/JuvgYZ1BrbcoUEEtiHBFt2wrsYk7fvvI3BhWVEUByazV/vvioyxAQn/M5FRafu169rDr2X9XyJUwSVTFubeHFhWEDIWNxv+5xpxDltwv/6uWT/CvuodeMUjCxu5w/T5cmRlBNpjdPOhISjKRWXbpaGofCB08e9GiF/BEvLAxGDmMGdC6EMOLP18YMbrY/LRHHq5Ry4cyHMJLKodi+DT7iH6goyh+MlVPOnZqkHS+8ZMSRup48zWf6j2jaHRUtT8pbX+H28aLZgvVr6fqV3RuMAtq1PA3HftLBzc+yadKcm2hSHZQ9/GYaypMWwLuzTYvhiDCjg8Mtu2NjjyXn8Td2YXqMhFgrYYS3Ax0kap7QC++lROJ5hvXQJHIofKTrh6M6yBvtRzrk1RQBjR23oJykz1eDgWp+6LXGv3toBSzRmbWr/aU5phQAWGQzjYZkWHBQ2WOpSNhEiP3qsce9cMn3VUEtqNe2aujBubmfCRPattc30XWODCaMHS1pL7xS4Ug6SO9B8a3ofgW0H5ms6I+2M1RnwUoIdgi0NHGLjlKnn8ldkqrrMT4I7U2cw6e2L4wfhFMGuXHhNKuJp+WPNAvtgW+WKR8FyH1zVONj27Auxn9C4AQd3torUmteHc2ymtqpL6Z2TwOsO5hAsPu1KSguntYexP8cBbAdgSwLLfXBvahnrQ+I7gXPg2pFQY0NrVC8JeDjHNRiapPITYNt2i1ORSdQY7oFxjl8kMO73jsGuLLqArPHaS5AXwGglx/mbBnbnwKYpQYjhtLrtsamXMs1K7MgYusaH4LraewSsT4D9TCxNRW/Jpj6j8dxsJYC8HotzcyxrMIdRY+RqdTvdA0+cAg6lxecqOG0wyeCTGkPbA/oVcNXCS5sPEjh3QQ/AS7GVKAr6n3euckVYtSeB867+AnjNYiRwbhrLK2BMdr8CLg6EpPNjvw9eZ8c+Az4/x+sY7K9oXLxfcs9qfAAuKvpnTD2zwtTWdCIKsN228pbcEVhbR+2RuPp0XN0hVk90FPO5FcDudN8pV7kLYOs4tkTwuuqAEEK1IpQwAzBLYELNBXXT1lbHjGzxsTC12Dp7j4F3SyTXdG9JfXJ59o1VAda5bUID67PgZUvW62uM++DTr/hLSppkqsbmMjhNsiKC3WXTzDwdyKSZ+qzGW32b9on3Ta1B4JH1eQ6vEWeIl3DdBN8w6nDgRQEkpV+xF3EbLHk+f18d0uoPgbB8pl8XzbHbYMWvSDo8mCI5tAMpYKk1aGec1k5/l3gPwMjcPI5RfR98dT3dzjFEW1PA1yqI7dVa6PmGc4Pmrqm1vYKetz6911bd/sMM1Z953RVRHHJaGOe33/Apdl1yVR/+FOduAeLEW1wUWTS7hCDsFf/k/yL/AbonL3cNpfrIAAAAAElFTkSuQmCC","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEWj0N6jx92kyN+kx9+psPB//Px4t7issLB/f/9/f38AAP8A///M5f8Af39/v/+/f7//AP8AAACjxt2v1O2ozOOixt2ixdz////lsZSxAAAAGHRSTlMOos1UBQIEAwICAQEFAgQEAQD8/v1qMwHU6l00AAAE7ElEQVR42u2ah7KcOgxA5U7Je4nB4P//00j2FlhMNcvOzaxmMtwNhoMsq7iA/ZDAF/wF30WCpIsBTxcNeq4ZSWhq6zPAhCviBf+Vt/+ZSDFo7tNN9moshLCKLtIqH34lXqvwRtd1eDNon69xYVnbtqKmC8eO7PBXN30x1KKNwkrpRctA1bkaN65pmUVi0+IjHC9iCtb4YQ2Ja7SFxmEbyAXzCBZt4/oIZtNndeiKoLGxgE907wDzxLPKdixIoajpe8As9Wz5/AbJXbrNATDIAJZmFqweVwDWuvNsHIkLXf10J3CuWQgiO8CN6zocr453DH+k7AdeuLs70ahu4CRw27omXJoAXnIndSZ4JOvuhE1k+QZwnwiJD3fCW0CdouwJkWsD+Bm/vQK+FLg2gv3deGvgu4YSEydDj8/V2HvyyqGQU6fiR495SzBh/wQbZ2uMKmvoBwL4XDVppZ/u5KONs8GLOX0uO50CnjRMfYkqwQWLtB1pzM8AY/LnQxFWJ/tFkkUA84iRjIP3uWDA0HAzHwn+mRzUj68x8WN9bukDlA9H4pjxxfKQqPOLPWNlImSayYu1Dc7E0bh4q/C5xR5ajr/GDyIDjF+tPLibJUJBlgv2MsVN5KfaQHQn52DNxFvAchovo5nda6FZV6EMptIXJHPgVQ7YU02bFOzRSr2EVrRyLyhGr8SPdbC3fTsjGCygVKm4Ynw+GLUYh45xGJmYUUoJNN57lw9ecrQZK2rKZktZcR1sjmQP6mnHra9zNMbpbj8rGJX9DBgTBRx3J1934wLgRbBmT/mMwRC7bOJVjWFSbL1EEZ4YA76kqWIe2K6CE30dTIzRqzgMLsNEZElcm7CyoSTKKZAdBZvZqPUAJ7I9lrbU04tjK7urCVxP+yk9xdkO/m+9qxMaG+jwqd+2Og6G2NVzwTqkqP7Vn2hg4Af9yge3THRiIjgPdkmwxji9kiG2gVs+FzbDV00mSJiKw4KFzgCXgLUWLSjAlA0SqBKbgEsrqaLPW8s0iooPqHQI2WOhZ1k7BRvZ0bKFBpvb1TivD733WutJ6RPg0pMjLM5Qd4BTcQRDVkpjHZakGpPX1fvBFa1vhUlbFlgZthOsbw5Y+ixwzIp7wGHArcbLnw3mo5IugGmBy14MllbQ2CouBxeUEl0jv+B/Gdy7j4BpDdN9Ahwc+QSw2Q+uTgHLz2h8KzJXwP5T4A9p/FrRXwZO5cUv+CeBxYfABdsNjosIeeAqBq7d4PzsZPx+jQ0WXdlg/ZNsfAb4kI2/4H8frP1lYDasBGRcELgEPCpBbrPFXLD9DPgWuK4H39LxLrCWF4IH9W2YOn1CYwQ3bweLCHZcPk/mnQ4Ww436275iX8Zt1nZwXuBcsKRls8S+IqgU+Dwbu17L1IvMr6nGFR1cOwtMR9ZmGoQNiyH4VD92vJvZWYw7+G8DN25ue/ExvN8EXpEU2F4OLsLej+ttcTG4MpJl19W3en4XGMMnVSBZi6j3OmAfOM4k/s8D6wPgMnxu3uDShrUbhIMqB+AashfKKxuP0i6LeDnTQw6VtTVQx+20DQJydGLR0MFIn+NOB8Vb/ODyaFfj02yHiFFfWXvYnbyCTQPrIaOqfuk41Rp4ow8vnso41NVh23uzON6vW3Xz4DKwXcrdQ3AerHa9pzgPbGu/VWpfn6jxm+ULvkz+Ag1slCOgKgCuAAAAAElFTkSuQmCC"],"Got dressed":["data:image/png;base64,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","data:image/png;base64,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"],"Choose outfit for tomorrow":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEW6r9+vp9vCtue0qdezqdb8/P1/f/+qqq5/f3//f/+6d7rOruQAAP/Ctuh0dKr/AP/BtOa/f/+qqlWq///NwPQAAAC0qdezqNVjvIybAAAAGHRSTlPyEf6nVgECBAICAxMBWwUBnwQDA/8A/iyr8g91AAAF10lEQVR42u2b22LjKAxAJUDgxGk7s7uC///TFU58BxtjpzMP1VOSOj6REOjmAv8hgR/w3wkmd3/Jd4KJcHzzQKLvAdtIDR/mJfEj/A6wFSpqr0BFAQW6xVPkYo2D9gB+EBC2OUPeBzu01qGZUl+iDLsHIr0BjHfX3dYF5ROiDNnO69wdrwQ3rrPxhxabGpXQGAI78xGePm8vAz+YxX1B7i+rySauMYxLLK81stNKyZvOzekisOUQPeiJibrLMvfv5beAFk1RxyWA7oPAn5eAqUE/LGy3eeJaGx11BdN7+rj0yoemOQ+m5iYK++n2MTh3oFY8fbriccEbOgeOp+GNceZJAtE64FNa8biVrwmYy1ca0lxxZA7LO8NkT6nV/hKNxQPFVtVgcixrF9bgbRGweIV2lirBEg2iz9SA5RtCLtvRK7B4UOerdRpHclN0hC/Bt3gm+BPgqLPc5SgYuY8G1WB5VRK2YMnt74P1YO8LyJDhyndPgOXbdADc8uQsOgcWa7ti8Ix7ztQF6zyCacY941z9L7+VgGnBPQ/e0fkFpofT4C8F7/j2E0yIWvmrwUL+vQO+s1H+evCWb3fg25cB/wawfEZuC2wZ3gNWeZUhY+mrNM7mYVkwXrHGsLPGUqYsNlP0i6pEYG5pTbgDXlPqTA1L37K7YDVPKQNXgOUraqbwxgnyOkDE1rOboISM42Ca5+LK7IK5mUUWLTvsVgF2TSx01OBa6L72wWEsGSiGqiowS24bdImlhyBhEZ4VUKzFmi7rqwF3PQt81XZhKw3pw6KLWxn8L6kg7INPgCXgSDUNsXjFpgDMtu26Gtx3Fo6Dh+NR7vAp5wKyLclAGgq/uvKFT4Oj0hzCJneR3tI0s6809VCQNKXJ3rxVdxLMzlZ2BM6Cq1sRP+Af8N8DVt8AhrVILMJDjdQqsA4JiadusyXnwZWTm6/zYHSMh6Wdo6vARAH8UQGNt9OmRl8h89yvEqwVHJXYzz8NFrLWRh8Tw7c/49Xz86UWjChbN8682ti9HjczOqlKRmmRMF4kLxfnyxY467ncN2ogWKZJvQfG4qxxL65MNvQXT3Oc/ExCMm2VFj1UZwp40TxBmldh4sr8qi3AU9EUhjoPSglzOyj0wL2yGnkwSRl4sxuZ5eBqhXCsRAvBzKlYgGGspjuj74BBj1V/GRjjWC8lAYfORVI/WMXp/te1hV6tMsG4d2qlKfg9jUVl6h2wbNKW9Wr9mlpI6F83bdbgrkfxHAVOq5rjXm2elWXHRdjXuOsvdORZwVzh1e41bfkUbhE47vY4YpmFpwowURx3Gkxxk+BYSLKLDxigo31wkztAGrn5rzjDTXDTYCFj9MgwqSC3nWvtXhJXnyuFbYqbAXfD9fJkT+UTCZeLIJiLLaJ0WVhktAaSqRPRRuDCjb8VbqfMkRnEuYKvA/vJczpb4PQUpflkrXwNOJ6ZRWC2KWF8bIDDJnhi64r8Cas1nh5dx8F9EzBzZ0pu7yvAdst9TDcIfhd4o474l//Z+DNMStkqjfN1MzbxwZU8GYdD81JwN+2hrVbCm8DwDGrtu8B5Wzbpkc50I9eD824bN9PzAvUOjfPnB4THMwDlTTK2livApLPpp32lLnp/I1+qsbX9YqjrwQ2FvVZDfkOdAbtcZiKnw436azJ+fRIMuSXuHwW+U8bWkynndWC5aQ++ZdtRY6f1OrDHsWuIOVu/ATyrT1xO5TeAJfsc01f3uB6ctSJOB025q0D3HngcTFAAzoWw0fWv0njxOEAWXK1xNtWbjzBjHpKuoarBsa+QaBUsnzSJKie6Cd70o93DpiZuTEJS+cLH6qqPM4lA+t8UXKK+3ryuphO7bvunHgZ4EJvldADNcJ5XHCDrzAfG+01sTRo2pttHwW0yyP+XeOIjXcuo/jfCYYW18olh143WXhgD9+LK+LDHvXYf61WTUbtUi+jePXW/kGpTH2lNbX5Ys52aRane5P4RyK3LejqznS6RH/C3yf8iIzNtFGDmgAAAAABJRU5ErkJggg=="],"Breakfast":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4QEBAODg4ODg4NDQ0ODg4ODg4ODg4UFBQREREQEBAQEBAQEBAQEBAoKCg/Pz8AAAAAAAAAAAAAAAAAAAAAAAAAAAA58GeFAAAAGHRSTlMA+f7Say6ujk0RMVFxkbIGBAAAAAAAAABTbxDSAAAFBklEQVR42u1ajbKjLAwtkJCA9t7v/Z/2I2Dlp9oqXevsjpnZnYtaj4Hk5Adut0suueSSS/4hIa0UnAFsA/AZuGiUup8BzEopPgt4OAPYGa3odpZxua+hAcxYYwCuVeY7H7ew+v5AdkFlXTlymHw8yIWCQSlfmleJBEppe5gla8rrykFlUymcv+pY35XJziRiDlNYVKyAXTXZx830bQgaVoYcljVbduDQo8g7Ghc3zmwWv+JPu7FuplMmH0uVD/Inebcp3z2EheVSZXPgZNt6kTOw5Ab6KPJqGJoq3xU/PyopoTCbrnJs+/sVYFsCu4as4DhgV60xN9Z08Bpnq/ZKV+xMwdmOCtHOlBwBpp5ZOMyPA3LtXo2Cx+Fecsklf9Z7NwVQd/uQxKzpEhX+jZ8lHSECaRGVZPqjvKTmW1lk+FnuZ1S/+E+BgQFghK0ycHj+49Svt0AoM99eYDoLuFtj9+EanwZsvgvs3BnADgJjWQLs/vK+JQKjE2EZ8ceuL+8CtpEM5/96gXe7IURIQzNbdgBLeQcdH6vvge4QIandQX1DR6+TitIereprWkJHjKgdyOquDoPt6IjUJOn7WhvBG3a7f9M36mV7hx8C37VS36mJmngkVe93gG1tkKC/tQkw1HPdQwUftHaKdtY9jLrSNmSgJLBtykRHbYaSC/bPNYJQ7pzthlC3gYZiD1xZdt1dJA+qSbsFfNigs0RFZSK0V7vzPVBzeAvrlNHtW/fwlH5mrLv9tzsJoYRqB4+IQiU4kE26vDcWTNDaENOeOOE9iz/qgPo8++F1GyiByaQSyGxsvvtgxSFjipO6tDZsNi9azgXesyaOKhdysMrGG63F8QT99gegCiumVVLcUR2wSW9881Bhxusf+SMmt5kTJjOjd+4jdojSwV5Vyqev2w7t7etqN+JawFvbOl907wC9uVfg7vJm90qRdJdfZcM804nezAsx84T1JO2x4yYKD6vvkG1Qh7QLGddVKbccX9Ud8lEm/aDaG3xPg8uuEA3a5+zFvFrg9ByaPb18tTiLLpr8rOU6x4khzIuF8tzvVn9esmxMrErFM8uaYE2XtCfGS2IyLvFGfgesJitWtdn69lDr2g2+uBuiW+DV6Sp/S7uSC25PBcTkzBTAIU6Y3zVP4ia5Wt+xQfbeD+xx4CCDk81U8uzLhTIx/fXzlWWjli+0zdbgOrXiSqNw1lrFuF7WhbRs1L4psifqXAueq8CU7QXqhH8ZWE5ulCDDHMiGff1TflQYEaV0oWVgbCoEAb3HOLaSXiAPYZHDQmMpHvNn8fTHa6tuEnMzUbVYdkd7hR8h2tnskn6JF5oKm+eUT+mePmkOvEU+g0uUOVZc63MCx7qjo+Rysj3mAtotxbC6si+PCNmOQpTz/JVLaJ8TkKHymypT4I7jDEWKw3XYaXmBqo6CqZSk/d2GAtiZgv7s06uqK80RqI5CdKz4Kk8mP6lcLXETZ3h/0c+F91e2TG3AKw/3cZNtebMbGHOT1MUUYTpU5yIh5VNfDsphTJMBq8Noe9uGseMnRAZ2KlsYORaWif8TzfFPupcG9lE2Gxo5XHA9/kR6bZtL6xd7YE83zd5WlvuZNvIeG3qPgSJpQ+h2129CJTCqGPecL/Rkrexd/lgikJI/DKyNPRaUW1HCGGCMQ2kvEMe6m6b7Nl3oaigVNCWLVnYGJKrlCZJh3erE6/DGJZdccslfJf8DEEEefDZIzhYAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEXksnDyw3zjt3Pz6nXitnPluHSysWf//wD////9f337y4B/f3//AAD76J71qaTyw3u/f3/zxHu/fz+qqqr/vz/7y4EAAADjt3QZZ50LAAAAGHRSTlMT+6AEXdIDAQEC/wIBCASMBEsEAwRPAP1wz5IhAAADbUlEQVR42u2Z2XbjIAyGJXaMnbSz4Pd/0xF4ATvOpKGpO2eOuGkSbD5r+xEuxG8awGAGM5jBDGYwgxnMYAYzmMEMZjCDGcxgBjOYwQxmMIMZzOD/FSyl/Q6wSx/l5XSwp89D+iGcCw4RxIjiqsjqM8H+J+huHBHxCueQZ7CLGsc8cDyHvLgaxmWggPPAEBWu5HNMXsDie8CucvWpYCJVJgs7nAbuKzLqaE5ULgpzt5CVvZwHtjYq3c3gEzativAjwnVC68bFnDewDhk+vC3SZymygjVh/b4W5PDRRsClW5UmVzfUE90CUpQBkLe8D3YgFqgXUG0xo0BhNcbx+rdcuZnph9hmL4zduB1IrvPP9FzQxj0YqMB8SbNnB+lnP+N4OCDa14Ntvrm/a+9XgWlF8y6oAoK8y9XSvRxMZqqUvOC3m2o9OsprGQ8FuBlsIiStQWHAgD7monBUnqRgxr0M7CduCiIEhfciHDz1NhSO6F4EtnbmEvgS7xlMD+Uh9Y/itrdoBEuzbKJARxC842iAtyn8qGHv7TZw1SrRAqo7BIsY1rRDsW8uoDXCxap4GGLUwUB5PgQLLwAXS6he7uS02ugKmexfChYU78MKFvREUKt2/KzF4LZgdyhbGt5qXUnZ1X8OLJNWPgRnA+XO8Z8CUyqlAnoApg7ZG6k3jnfbI9mTYNOr5LVHYJ0EXG0cLbPMtoJlyhdU4QEYt5lF3CTt234EGrJZlxNPqpLLQYTpEFSdTKCHJO2oDLSBzdxowLD4MTekN8qlybFFR+maeSsbTWkLngK/QTaDdtmyE4Jze+XKqlIMFmmrmLYUOvPbBrCNbl3YLjTob3cnWtRVzYBbnYJll4KnSlgV/y4WQfRW4z615iuXRJNiKedgmsATDZUvYAHDrgOh6Uq0EEJ1EO1W5WwB57ReqqWDOGx7rk2Is4TBgWQ3gfPtxeSLUbvcqnIapK8ahWZwtyrgZVkue09h/fLGFH9QL0gdSjXbUk42TFXRaQg2OTt/EeBrMub2b5pL2mHTlULoCU4i7hrqOLWW5NvfkLTvF33RKN7zWYFyVYw0Rz+kipFxyjedr0wndHhXpPKpkH2LZLr6ry8nio3+y+lcU19pzGf76mDTi+1QCB5mKer98rZ9nUvBKeesDHeO/yfBYAYzmMEM/nfBfwDbSJ7diFBBLAAAAABJRU5ErkJggg=="],"Lunch":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4QEBAODg4ODg4ODg4NDQ0ODg4ODg4QEBAUFBQQEBAQEBAQEBAQEBAkJCQzMzMAAAAAAAAAAAAAAAAAAAAAAAAAAAB71fGnAAAAGHRSTlMA9/7MsZEwbkszEXFTtJ0HBQAAAAAAAAAYpxwxAAAE20lEQVR42u1Zi47rKAwdsMGGZu7u/3/t2uRFCKWkbaSrFZY6apMhBxv7+JGfnyFDhgwZMmTIkCFDhvxN4kDFlALzZfmEm4DRmrbcB0yNux4M3wbsW7fhRo25Dcz/P+CWqeOdwFPr9n1eDRYQEKEqKAFO9+CSNbYlxsItuFEVdnWR64nRPlbZuco1a1xsLEns+SmuNSc38vLY0PRp8/EpCy7E88UmYYoDPGRv5hNcXX8KWDaVzeRrrNwmY/CTcK1ZTDJTgx6irFG3MNb4DxSuhMXUdhy/3P5IZXER7rt4UJjW/7uocgyB/bJ52XT0HLInvNCErcXVMtdYhJ0ynvl100+QpZR+ApLfyLKpiCg8dflCxVIr7aWaaiZA/cNxJQcOwZfC8pGreptYf7J871c5KFZiQzBzVWWN/kL9hXFW+Ip0nrJEqBg3kZLnRHzGheUA1PxRrG9a6cEcb/fSl9IFxtyNsrTKoF6lwYKIz/ID6lbXXOGwFxjm0F9OOwoHuGPpaMg3Y0lMZvFQD1AnL2OmoNOnMOzsqGYWhwltxjkCP/oMDbWKnXPOelGqvwVMh5wTILmKPVgbXjnqW8BoDznHIybiOOztMjD1hJItaw3mc8lz0dTUY+kOgkP7/TN2Fl7TDJl2OL2jMViMryn1klfHHo3D+Yif1HHkQ028Zg4N/Zi+aRoJPRoLcA/LXMwR3wX+bpLwfcDi1toyYSkwX1WGwfm+foyZeoAffRpP/UkCOpzLd5v6UhzzF72a20+5J45fAZ/imDoe2VOZhRuYy/VwtbshSXDPId+RnYo19fO4XIH0RIp73d49bgHm1yonpv56IbCNfdERTb4SW1NR/L0DHH8OD45zy5JzfdrBxNkG/hGF5d/eB+ZlMOb8rq2CgdT++/B73YGQveOg8A/BJXgfWFFSAyiJxG9WhmltIHwMLmm8wpsZXhs3aSfeB9ZBjpunYBZ4adWwQrnafJKDXH2ED854ZQpPs6v4c6GQk0kUeH7gan89EY7vnXHql9O0QU0anD1R1uMU0gI/rYcv2L9PBnvt8jZVEdp0zkOHyhAHqhGtowVW06dxAfJljd02ej21ZU32FOC4tuzJ5nQtLc5M4Rb/qnVD+XLP+Yx6u8jp0E8ZvFVXa2b7w8v6xIGn5blvwb5pOMyZ0nCibD4aGqexzIakU5ql1vLoKvVXXstAMeASrUu3bJxx4Uu8AUt7vFrV71/zUgxKGLLlrO1UZfJh9LqvD2laso7kqDIcz4CpiCGGk8atGUjix3lOF+aJErYqkKe5kv5Uzji0yltOXIlpGpR5tX8GDNW5469GI/p2kVxEKm4NzkJFtGj86Ck+Y+JvXeumF8WELKaijsA/2u1QiojFYE8q+oU1kvzrN1D1FL+Mw5Y/CzCkbF9jrmX67deJqPpmPA9fdpdItQ5PaY67sV1KlABF55bmvnMZozeLtLj4MZNWHWG2wMwsVB1vIhFmQ90lUTzrU4/vvYp8bJJryZ2Uj3VkK25ycms/0ZyO18Gx8OzDYfE2b/u2v/DD7e8hAP1eWrndzw2Rvj2JMchBiqTMZffRtWByXrJV/PD8u7jkH2lLbhu6CxVsBRbAsafXuCP+2ktZX1avet7HkYIWeUR3vQbOofPJM7H/GTJkyJAhQ4YMGTJkyN8k/wGtoSIy3vU6QgAAAABJRU5ErkJggg==","data:image/png;base64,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"],"Dinner":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4NDQ0QEBANDQ0ODg4ODg4ODg4ODg4UFBQREREQEBAQEBAQEBAQEBAlJSUQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAmifC9AAAAGHRSTlMA9FD+LY7QrW4TMVRzkbMG2AAAAAAAAAAd3bjtAAAGoklEQVR42u1ba5fjIAitKIpJ2pn//2sXMEk1zavRnP0ynH1020wRhMsF3cfjT/5kFgAXTz3YgWuolYL3AYfu8El6eZYAsYleMsYaFusPNLugD1prPLXRawxi4D/9viXyCPYUZKH1RgN/26C7h8aGA70e9EnyxkCl3shf188v7Y4L0Zh5XT3vS2WQucxMMPa19ggGFiysJGOx2tPD23rrV57wHE5Woio3MrDbu0rFbzueNsS12JMcMuW2SmgEpK5Ccbav/F1xRa88EKmMeec1sa47PN9jeR0/Pt6IIt4WfEl+XY1qzskhzvhAnwZvBDoM7uE4r+zFvPqhadXivGUe83thN23QXk9o0jDBIJu2VNJnMb8Vm6EKqzVhAqx8L204CuYMvI4koNauAT9sYRmNH9QpfsSHc6v1uFsAVB8846sjrSiQvIVtauSH4jzBnJcNUf+IUEe/1rjHHYLFJoOWbVNIiLcoZhvL0hAIkQZ1tazBU4XeCMQCWwD1tgn85FjHMUWOf6omsAR9lrWnKNdTvYasTtDICWp8KZuWwuUzcyLvsQ1cggC1PtHPO8+wWq8fOgckKuizhHC6uFSTi5V1BzTpDPGZfEY7kNmp3rwu+kNOus8bbQa1K5WIprWgJpErlnSR4rJ3xb35uiVUh4H6Lis+Y9UjJdRZznb+WnWIfdq1YltpxATfTwrI2mGyWKILC7J7wdcOJwCCFcVvPzhZRSJ83rmCZ16rxINgjoNQVlvnsQeN7xk0JHcRBDlIc+i9zXSF9USfYtktAG/8F2/DHDlh9AFOkJknxNcmH7kJMgWppXu5qWbg2kOnDZ6rt9skJXPUdf1AMOPG20whoN9azIqTV3EDcbkohZ8twFkvmSdxIymWaIGNpYXDAt35r01mTwauaJo+XjvdJfPZVMzafrNFfBte0tr7KWCfBNyWh6WrNxc91SW339ZuDRUWYqeqO6VvlqSFO7pxZOHSYOB7SssUnkhILU7kqYy+N1JwKfbo8n3yvTBiyxXzEvFxkhHIsE3A2JTXnhwoMPkjFCVNSIvH6xOYLF3z3IAMlBU/sagPlFZSQX0yINHcGN6tb54yLkax0uUmY1fDajmNh3ziwFZIbinfiWUPU/QyDivHXAzZ3bIo4uhemsleP8Zyi5naan9CeRWafM159Rzf6du1J0Ua6lBjZABxjqUonUSMbyrfojspylpUPBjfyT5KQ5+KWcce9o0FP+Dke7eox9ZWTxBL12YTLil3ccojzNfEXCiEdnpLzkS6uxLDUi9xo5FqIyFzH8eu1aD1OsUzpqFn10pyzLBjmF9Z02YOnhU3GXRE/UsaAROc/KNLff6g77tUqtClxwqJceXN+aNNsPApTb1fFmLz+c759+bP/O/G5kBqHMb57w2y1S5zc+dR5YntZfCbiqF6dHAE+8PmzNHdqNjtWHyr4m5P8Z2upv+neHOe3pJBrCqGzd1/3qg4bI40pcLeF11MUDaHx0FHCndIB4A7G0nmXoHtTBuh+gYxZg8lvDSmqOeT3wpmP6av0+8kQU6e9zr0YM1NCfUTdjko1ZwQHY5U3G6u3QReR3On28DrdTD9gZt83R+R4ejNLeEVDr8WhLcmtJFTF6rCK0q/qCdz3M/5m4je4Q6mgZqfGGmVMiXK3ufD7Z1d5o4YwbneOQDH4O4ui/ws1wc9Mj/RwIKtOztZdeKpb8SWDfY3qBR922NXON3QQjZvbt3cHznbNnO2C19AkhwIN9IcZcJ3fsDnmk1wwpfbprd3YotM+vZCBDaxmS5MSsjU16krevV+Tx0piHhx7bU2P+3VoareLLqKYX3NJAyuX+IgOZC4zhu7MF48+HZ7n8ZUDlTQXJjhoalPRg1NE77wd6d3bQ7ulp0rVTK6fJ71NyS2VD/ZdSPtsv5EasjVnPHparxlDsZ8F/WAE/fvCxHqjSAEbELOScfjEPTO9Au6zq2PffUekvVPiNI3QAvF43HWRHU9yu2qyZUxyi25iQ6jkjpqcjzhpjP76CBZle7ZctstTbheudWWnxcUZx7RgqeG8TxLc4UQX74cWIil3PvPt+tjaNR/gV+ggdyveoZpqM4hV8bcs/I2VZnKi9mYzPnlEEAL6CfZadUQwHnk7V9Nj4W0xp3wn/5fhabHUTEhyH7M6N3TJhyxcHcQAAm0fimeu0oKCbaaTxMijIHMyvOLDvGh+Z2673tGRtE9FTcFQXSC9/KKIFMfjveNfqMbBrnd/TGmlGTuH/dK7OTI1r/lxVohPv7kT5byDwqEMFyjCvbDAAAAAElFTkSuQmCC","data:image/png;base64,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"],"Glass 1":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4QEBAODg4ODg4ODg4ODg4ODg4NDQ0UFBQQEBAQEBAQEBAQEBAoKCgQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADCampwAAAAGHRSTlMA+f6w0G5OkC4SMXNWkgavAAAAAAAAAABJKxIkAAAEW0lEQVR42u2b0ZajIAyGBRICaLvv/7YbUKu2nbb+ccab5mLm7NnRjwQSEohd95Wv3CSnQQKRey4UpC9HI2MvEsKC9Pey0C/CHA/Sk8OMchOCKCxCNFrBu9soAqeUbdhU9fSLPYVjeXhn7srA/dok9U8Neueqa9PDEUflvdPi2qUyBDcZPzCodfrXnqeds5aTLolQLe8CpHVqFiZw2DE0gw/Ak8r1wbBGslQy736O68TaVuZQyYDGnq2uKB4CO0pngNXUnkwxMAlkam6LmmGlSyRvAKs/9cDCLnKLYhB4DM4amOVzzROLTLG7jRtzJ27vmAI/x5iKRv+nFsj6PzEya8Cedit9Wn8KAPbSwgAtm+H4O+gIVjIMkcf9YbVBktSYFbzrEXcK+X5jXG1Uz2T8G+rneVHwfo2jvqcshlTN1PCLZk9SAarbyRAXF8w6zv3bRNFXxSc7T6z8OxFpC+Bhn1bwfndMUITfioYgYHMhMzhjYN3LxQZOuq8iEd4Mjhi4N4MLBh6O0Fj+bobsNrODdZXwKeAAOiTkhWshKL1V93cu2dzYOSijPxMcbd6EjTxbd4llR9+9NmwRRHOYgHpDMIKxgbPRn3oUXBdH0XR1kljSXjDkxlXjmlPT5mAnxvLxegke9ApZ0vJVGvn54QYM5olLk7g5VXeh/Cq406pLUrrNbC0VYhjz+g8KqoJHPh3y4/s1uf3oNCkFE/jpk7EVVC99nMezFxAsP06S1Mmn5yVkqqXUtBgKDOYfC+C28nQJdEv1mFOD3qo7TxkGX34OL7ODEwVuBePmRDGIwzMYeVnsZZ5189t60YVWRukKQcHqyK/3tciyKYxV+eX8EapRlwjydpZYZuGY7mqvHgQXU/JDeAJTB13OANccZECfzbg31RwEP8801QPBnwSWszRmQ54ZLTmqBWw6UIgngsMZ1mrgKx4D8AIo4Sl9MZV8CQ/Wtjif8GEnW5GLHytq/WO5xCGPghktjptc8fPM3ptqXIYduccTH1uJzB5OfKYIAu7m4k0HKAOssXjTkREeui42cFZ/Orbg2wHO2IPGY0F44OTNYKyz4ZMi5DfA9Uq0M4Ihd+ydESxg5BNbqH5Tm7+2lO0KB50r8sb7QfSwm2yBywQ2trOBVa41frTT8gECG6+OKhjR2FKVm0KX+bKsJj+AXyQ7uEd6SAyZyzqCMGQnKxgrkcV8Ewtet9sbGzBwNhXHt3ITmC1nByek6svWi9jpHcOfjPaIEjlZE58OPHau4GwlIy4Z7W7cwLvNZm+aacF6P5jt3jSWyKeAy5ngnSv0Kvauu7HjL+93wcEMrn0oO7+8qN3NB3wrMTYNk8T3QTDnOLVuugM+EmG/vsFT6Wvja26cNgf1Ip1Z6ucqNH+mIbk7gDxqsf0ARccw9YKG9Vcq9ZqTQrgcwW02nK8vt9emmz7fqWMD/izj1Qy2TuZJxW1zcagzkHI+HLoZQKlt1iUNsXVcF/1n95WvPMp/mloakRYBGA8AAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEWX2eSHz+lqtPWIz+qR3fh5z95xuLgA//98f3+nrfgAAP9/f/+qqqo/f38AAACFy+WO2POFy+X///+Fy+WQyvJ///+Fy+WFy+UGYmKQAAAAGHRSTlMNawWT7w4DAQIDAQIDBAD+/lcBzw0CMLTgdB1dAAAEAklEQVR42u2b53akOgyA5QbMZFe44vd/0ytgCpnCgA3r5B6UH8nB5YvcVMCAhQQO8I8G117BVZSvdgbbQQLnFX8ooSccxmJbbw0Oakpi5i6s+1Zx6QB8BtsGqoqqeQDvvRExRif1XWRLT4TwvQDQaFQAjc0Gn/3427B2kBHWfpPJI+0uA+DPWWB7ohoQpXOPsHdCA+BkBOr2ZNPBgZqz9oWO8+y+OjsNzdPAAUE62SYJNYRZ8gz4D3brVH3Uu6MuEsC29m0ydkC3vrYp4KBiHjiqkAJGaiRkOlqKoYuUxWWxYiJpmjX9sL9z3PntVFMpdFLLNXA6y7TswCPUOfs4DKcWY9cz680ATAqpsrk1Tx1qxUjtYcDAx6vo6Uk9Htf6Vuhh3BGITKUONTRGS2HI5CJObZOZ2qbRQJlJcV8bwNC6NCFtHyPofpncD34yGVYp9aoyPeZ4mdOOOT2uL0jaxwhK6HGFDpaPbF8HczMDwHqbGVupLycPYBoYjf6+eKg/81aYfrKZyWCm367eF/K81jcErxNVCuzLgDWb7/0A/36wzADLLI1NXSWBQ+h0hsraYZVoFiuMWWCbDA6ulMbFwKwMuEFoC4G7Mhrb4N28wd0JTP6p0vHmYji9KmLVJh1M7lszGYDRxV0auGqYNl6bigiW3+QSGQDTi6JIilIzwM/Ce3dySSyXA+7jRREnIiIMbMU+zrUWHJJjpxPEJ19SjGGDFXPjTVGNwDo9+QJevHJwGalcodfybfwmDeBXBti/PjP77AaVgYjTDX79WwjBhvMWNwcTg+aaev4C1wvFLH16a5BuCLMCn80GLAHLd5NIWvlL/AaCMXHLaKohUjUKMxJs/Gz0+xNx2NfVKaiRoDgP/PKPSKelDzY9pchnLDKNtxDmoYGhGRb9Ad+7ej4DbN38pmml6G7CekUvi007xc/7aPwyfJzaJo57gt8vgboUGA/wOrAoAw5kCgqBU/1MsiPhAP+vwVqqkGEWaT/xtP2kBZyyXvH5xIDxozneC/zJGu+nsahzwSIp86NzNQ42bVlng2lDJdmnDcBVKTAe4GXW2AcsA8ZfDG5LgVPM00drvASsSoHhAP8bMPKUjzK2APuUZX2AD/Be4E+Z2x3Bn9yAHw6WRcAcjV7v+OR/l9mnf936N06bgEMp8GrnZyPw1+rX1xuB+WrnZzNw92vAbSmwoIVRBNx9yGMe4B8G7vMvq8hadzZsAMYTDuQFXwfosV6HJ9wCjGfk4Ls4vr18/kLifm/Budh54HjGbcA3Bfqvf0eZeCU6Xh+ah+r5YLRN0wBMXwkPtzV6UZM0bX81o1lwOWP1xwngLxdv4NvigfFKjl/XF6aJvUud1MFx0eoA7yb/AdK5IKfjaJ/SAAAAAElFTkSuQmCC"],"Hang up towel":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEW0qd23qNW4qda3p9Wvr7DSqOJ/f/3/f/9/f3/AsN//AP+8erwAAP/CsuJ/f7nEtOS0av/Mw+d/v////38AAAC4qdbEtOT///+eiROcAAAAGHRSTlMWpNRfAw0CAgLxAQMBrwRbAxMEAgD9/gG8vEq8AAAEy0lEQVR42u2a23ajMAxF5SsQkrSdMdb//+nIQMDcYpvYzEu9+tCVptmRkCUd2WD+04Jf8C94Z8lWtW6pVl4Klge/lwaDEQ82rIc4T04GP42w8xKngyT1/1ridvMicnsJGCXwxgdzkJeAtYFuucDgFWCKrCXXspNPORnM7NpkrP4LmF8ElmswxbUqD5YGXEwL8PGAWBzce5riyXe4FXcoD75zBwY/i9D3kNdY3FkwyjOZw18sDL4BcNsnjaWvz5icBH4l6iW443gvDEYzJOo12BQH4y7YMonFLR5dfV/mkbqsxYjAux2L3Qt1SfC0fWFVHBsONZZ09fdkINhPq3JaApnBm6qsyoFf3Ydl1bLxGjqgezHwc8StisRABvpehcBTTG+D+kwHlACeHuwO2FXluhB47qj3wFagLARWE20XzJIr7Bkwbl3NQVeFwDCDYcMlk9N8HQ2up9jiO811XxyxCPj5olHDMRapTYONJcCTmS5/7IEte+oiYAxY3HVFonpOH2437YOT0mYsWM4BRbtpH5ykKU6BDyzulCkKJgHFd7lJ+i36GQOfLRb7BtOf4jsgiH3bC7ZSTuvwqjODq+mxut3EDsAplSIWjD74wN6OUweEpSymPWP4EdmKm8wKxmoKZFcLjsHxWhkiN9MUTxzfgKnpQ53V1XpR/d6AGX7n3cfcA8s3YG6qjODFIPF2vI2djIrN15HgiWXZe3B0BxQFfs5zLTfwOPZ0QlWOAd+8lOFG42+59IZnLrA/HOcQAlOfe8sEnjtqF7VGdl3A1/nAc2xxPE7V4xK6zQVWC4shAI7rgCLAaJSfIA6LYtpcIgL89GLLgUUATJXimQXsKxZXjUPgLmoGFAPWHnhXKW5K1K3KAK78aArmj+gOCJI8HQeO0m9pYMtVDNgKhAzg2gOTUvyJAPNwB5RoMYsI6qEDaj8Fa+0LFojIH/0XDG6oIFguFFokOGIuEQajf24bDQ52m8kWQxgcdZQeAiMqvsj/8JbLHZXzRgSbzRB4eTTfvOs/HJGQQgzTqQ/Bq+59T6La4RU+EHstHXF+nwSm3nWRP4df2ReAAhweDMo27rZCErgZtfGL+BBAzOmjco4UcelaMBUQdklEdebIPBj0K7A05NaZSL49dykiaLFaxVbtwlWD1LTMJyuYQDbDlVpKk2FBrCCPnepUWcAQf4aIqne/jh3uQeTkdBxx7Xj5JiVI1aYq/TTwcmRIGYrW64O+WEMpk8cKZIgUTW8kggL2YIxb29APd+/6XLRJUk3NvKH+eGCqt1/9TTZ3QYNW481ws6hFFA5sNxa7rD2s7fA4B5iiuFUgHpSoKbb0BJbHDUEmi8dG9QcElabZYF2JprNFweaO+10yAOtsUxDcw2uUcN94Ar54Z4uCd5Nj1fbstcuLg4cy5Tay6Hz2FWAX9r3LwWNfBHZbumcrRg3fcPfpKjDFnhntpqzJVX0duE+hMOTYyJOYnBe7K53QmySBq2CRp0qJ+cHadey53JN25UY52QoXgxGha1gfQaCvBPfDYxKEPbu6GtyrbvY4e6n6E/CgEk9eMf4QnHK8lBFs+fnb3OeiWrtDc9uRRCW9eL9wH6NTqKNG1VcmkDGSAWqN5lIwFV4pP9/B+avTL/gXvFj/AEdJP49ZnM8NAAAAAElFTkSuQmCC"],"Tidy room":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4ODg4ODg4TExMODg4ODg4ODg4NDQ0QEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABt/F2AAAAGHRSTlMA79CzFJFxTS44T3b/l7/dAAAAAAAAAACgFMV/AAAEHElEQVR42u1a67qjKgwtCQmg7cz7v+0JWFtAUbTomR+sPdt+blsWl2Tl0nk8Ojo6Ojo6Ojo67ocjfpHAX8ydxKgUCFB+lRru4zWK9GfxAPcRk7LxzX2bnSxyuI/YqpjYKbrviDm60/cdMisXE6O6z5lsOg97E7FK93ZIdn7ahUocta3UmpzCdCLMgHXw72Oy1baVaRVCNHXNk6pVwUufaB/XykfmuAQ2NgBke2APtWOodMiF+3A0E1Z42NQs1mkQoqxIf01ItoCibT9h4nUaJLqVWQh898ACn3PQGuLZMtR8QfhMmJ+niCsDTdhgVE6LBRs9bfs8wvPkis2B9+oV0WJ1krg+mwg+xAvPUldu9Vew/w9iWiVm7xiWKQV/Z+PGxTNzbL5UWLF3L5VC7gHfITR9Nr1VPnKIWOeROfwVFNJobAzDBEHQrHgfpc+cIfLsB854Mq6U2P1RaNYTcQlhGrI4NiuDkQf6kFUPKbGmKO/NFV4RFofXtD6lDT9O1megPHG/zeXBNRbTGEaSnxnkgzh5mZ7vhzzfXgwAWzpuinEiM9VnZrn+c3KG28FlY1paQTEKs5kxvH8jDGFo3Ix9sGFAGktPK7Ln7Qzbbj4V4tKK981OPmxq649lrl48Y9j3NOttjbwJ0mSHQRRf8608fBHSCrzcPSpXvGYobrLA53NherN0lvAsp2o58crWSLqIwdAG+feGmS9vk/y8xmAjHy0dU0482GWu+EPdqKmU5O4ZV1juT30VXHf0HWJSZZmuXrRSoz5G7IW4QQ+GYcXGtogNnKgfCjXFIsyIZEYY/GV0H15+tIHYGLjNIBGcj1rzBgnL/EpG/4YEWa5/0dM727Z9jEqDaynGG4DG7SYJ3LYiOjXnfTzGJC4UiA8kSwcqmjhXWSfejnWnvSre7JyY7XQe4zXNUlMknlyIr2lkug1i886u9RXENlKG9TPGq4hpR6vhGmIXr3hVQC5asY5XDGyddR5TCWjfpZtujrSueFe9UaywoeSBjRTuHEJLKe6cSfHOvuqe46MOfz3QuayDUn9lTM7MKM80JHpecchDstVBqNIeb7nwaGhcuFbw4Q0CIlkVLULgTQKy2NirvoFJiQcDVF3V/qpcX6bgYrhUrsfVZzy14arL6XbEpWaNcfLjG2XWiJa6MxD99V03GUdeXchigXZ7AFl7sJVs7hP7NijLJXTric+C/BL8aGEI3C14P2fswwX/ZOFWKmRYcacSsX4Xt/B72SYVMh4lxiZfIuu5K1BNzNAmrZcylY8Q61Nfc63HQzxCzOrVrHoJS64lbvgfI6Zsa5d4kkzTsnADn8u5OuJRNSygQs9bV2z1SCPmX4n8GBFFunaJaVLWpoFp7rvv6JzvvTatGJlG0f5L8ouOjo6Ojo6Ojo5/CP8BJ5YgS/D+3KAAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEWetdSaucp///////94urt/f3+mt72aucqmx9qk0tt/f/+jxNYA//+gwdMAAP9oaKugv9F/qtQAAACbusuiw9Waucqausqqqqo9aWmQAAAAGHRSTlMdXwIBAwINjesVAmoBpwEE5QYA/v7UrwP2OHEQAAADsklEQVR42u2a65qjIAyGgyAHbWdmEfD+73SjHVsPiKiM3WeH/OqUTl8Tko8ABf0mgwzO4AzO4AzO4AzO4F8Nps9X7aVgqpmCh13qMaXKmqY3QzS7DHyrwH1z0UCXl4G1emI7l/l7wHaUaT8MVpqYt4BBj6b4Jyd5DqZgzSWTPAOXGkb+NkYs660qYo3SeHA7A7uZilBe7HGrYDQSDOPc6oxhnk/VFAZd2zQFEwHeCPUktxoDmOevKGteu2b6ZAEzjSOr2bmYQvy4eVojx6pJNTgZje3R0qqKxoArTaQdGYKfk0pL5XZhH1kyDtn2elzSZUoyfKhmt2FFtlHgYvVPNk+8WDCP9hgn01rAuM89/mlwoa2RYr4YXwOW5k1gg+noA5ulvRi+wQTgkgJWB1nYoCjGLsccLnC0PAnGnOO+j4Pq0MYq7yCfaO5RsAZCxN297C4IwXcxyhI01MS5xaCmO8GL5MKV6+6bR8s14GNqbn2Ddx4pIKvgCovbq1wGS57zjutXa+71eUVAiJk31Z2orFQTtmb6IzAKvnVibbcw30bQavWbu1otAzW+nLQAuJqLNp22JoslKPRYVhXxHpel3gXmIfVSnlmO3ZhtehwYtXyHx8tMB9ELZvNsfQa5fMiiCGQAPQP+wF0GkLoGlIm+lSM1Id1LQhTWUkEVIf6Wj588ETixmWlPgCl6JdwRu9dcq8PJhf9IzFHDjnHpdBz4Ty/TzUEzzR3b89t+MOZkQB/i0DBXpAgw05+iOcXtTHxOhRMiuCBPY9HpL5iQYbsUSJOA24WbjGlbYHWotVxtOCEWDAm5UzJcyJ0c2QXBPDF33N5DsH4hMbd5tdkBcEHhKzkXl266BWbJAz3eL18Pdg9mKNQnBfoouAz1Uf8t2KQ3OQVTxhY9AmunR09pDHeVxfuvf6hW7k6KZfer2tQ2XSQ+tZPSwizYDMRPhJqMQv0BnrseTK6v9LnV7WlhDB6y/Npy6i4ioHoDGDfdQ5ZfCy6UEFD+Lsn01PA1kuldj7mQwgp7spgF6cvXCfwmgfZ9+vQvXtXT/qZHQL1yDBppHOjjCqqd3IZvdCD9TYzVRQoPhexzhkRntQVanQeXlAzHgJFgw1M43M+c2VPHa9c3h4JtdoDludQau1zCDo99F7mnXI72GG7JfobS3iDa4yEH0xjrDuA3sxqnxEr/OeRxMDHD3AX8QZdrSP2ziP56JEari7TcW9wZSAnJf9/EWKTH71idMjiDMziDMziDMziDMziR/QWrTuEJuhMwVgAAAABJRU5ErkJggg=="],"Laundry":["data:image/png;base64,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","data:image/png;base64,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"],"Put away clothes":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4ODg4ODg4ODg4MDAwODg4ODg4TExMQEBAQEBAQEBAQEBAQEBAQEBAQEBAkJCR/f38AAAAAAAAAAAAAAAAAAAAAAADVbc82AAAAGHRSTlMA6syubzGRTxQsVHKVsNH/BwIAAAAAAAD5lc3LAAADzklEQVR42u2aC5PiIAyAJYRAH+rd//+zR6h1awstlGh395qZnXGV+hkgT7hcTjnllFN+pDikN4jWuAVG5QWUrAAosBtgrbQ0mLHbKntwZ42wWIIMjcHI7xyrDgKjgvYQcJujsTpqqr8H2M0l4Xb4k8eA2Gibs8YjGDV40QuJWAYOI+E5IvzP7+AOsDd7iHgSUHeaPWOAXQ6EB6bP8DvlYAdKo10KgernK3iFHluzHOuV3qUx/Y0MMFrNNfYA+hP7sn4cWqSxVl1iBG3/lkFI6V1gzAVDYui7wc03BF/LHcgJPsGlu/oYcAtHgbfzmqmvrgbjGMgaBe6TYGebMY5spjWi4BL5ZWB3DLgdEjLzYbDPT2DIwFbR4mA7JIDDn81L9iTAvmoCCsbUrlfJop4r6Ks6NzYbYMWBCYP9DJObuND01MiCOdV303Q0vcyy4Hk4xLTKsuBnePr6IfvBVADWY/H05Uo+ozFqmnUGEjVHhgNxRbvaXYqnWgY8e5ZA7QYXrfHCnaQ9yDvB3owzHEgS3M9MJBvMzlo7oejkMsEWkW5rrjpncwEX7A0FH0y0Vh9PdvNmQM7VmMK4VmkbOgIbYATvpTW6zObLmjn5cc3YKvQad5saa+tEKokBbDPBqLRUR2AKbjbBfkMLgk0+2KaDQw14e1fjXR0D9mk1HQA2xKktfRxshx6r6u2lxo7j5rQCJk7mLXI50QlUErm7mhPL4Cr5hdJVvjpQ/Nfk2DFP88OSOJ9PJyAZ4CEeQxiH4ZvSYB2m+aV8o0qw//k81XA16bBoWcXpT2ooXT9l51xDVwNtMiyyEYXgNa+l4oaVA8acfrXladaLt5tQtRqZ+jgGJi6IMR6bIbbHZApz0/tpTsV9TnJhvgYilYTr2Ij4EIePcdrJsczwWg8n2a4Y3K+DuTblbkv6JJs/94ZlZDUemy3jmT9A6iD9xbCqwd6nKE3o09kOl9Lh411Cny5O05JacKM3A+BzRfxyyIEpZrwpLwmTKwvV4JITd5jU7ZV9LkeKLnXgnQ6E7jpbYw7RYmBUkKvya5leCzZ+cxFmiCX9UrVW+2pbchWnlQwSFpYuMubAvL0b4egUIkGYzvYxrcjxYTbV1rhffCbxH4LdZ8F4w2ck+ih4coyr2kPAWHK7qQCcuqsyPcatPz+mGBgFwUdpLLrGEmBHbwaX5FzSa0xNrOiNgkkObBI39m6waJSb0JuFyO2+PXbspzpR+CznlSv/W3Tsns1lH7cNZ6IirRsu026xwWMxWngvM3YNMx5mwkjnkrc47XkF9pRTTjnlh8s/QUEqel90LOUAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEXPqdjgqOR/f3+5o9WqqqrKpNOoW6j/ef/KpNN/f///AP/MzN0AAADGos/Dnsy/f7+2kbYAAP/Foc+qqv/Foc7Kmcu/v7////+t0tZ8AAAAGHRSTlPsEwIWA40DAmYCAQUA/U8EBwFQA60IBAEeG1K/AAABnElEQVR42u3a646DIBAF4BnAS7eDuHjh/d90sbvt1ohZf4BNtuckNU1a8mUUqFBJXhQCDBgwYMCAAQN+ZzgECfM67gw4pL6lysNKeqLRt36V8hUHxWQ3oaquC8NOPCVkW8tnabizqfSAAQMGDBgwYMCAAQMGDBgwYMCAAb8prJjDK2C1uyVbFp5Et60WdzKstDDFRD6cCc8i/rthK8KnwZdZdHVvWfXpogvAzVLuY++ZyCd3+PPDS7nrLe9YNJ9RMW82+GMfKw43XKXat1NdFm7Ep/5ZIMtBla3YiB83qcZu6XKF4Maxc47nnS53+9CE/PDl2BkJuWEn2nf+j3SVliEvbETbAyHS98kkD2y2g3ePnn66dx7Y9aOlQ66la/jIBqtYMB0s2bLkg4Oajp7peK5VPljqo9eYiLNe4zgvsR/jeGq7mNs73y3H7ilxNI1t5l59eP74nUHyzVxshmFYXuvjc4zhUPD3GEsYwIABA/6/cPIexoTCsNQhsegiltLPcy256mkVfS3w5FwCVulF/gkVnxPAgAEDBgx4N1/gxrCA5QeE0gAAAABJRU5ErkJggg=="],"Food preparation":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEWn1ZSlyI2myY7///9/f3+0u3imrKJ//H+qzpFzt3MA/wD//3///wCk2nHZ5akAfwAA//9VVQB//wAAAACmyY6w1ZeZy5ilyI3HZuTNAAAAGHRSTlMaYawBAgQGAtgDAQIBBgUCAQMCAP39BZKZGq1iAAADLUlEQVR42u3ZCY+rIBAA4AEU8Gjfgej//6dvRgt40L5kBd1sMLupKSwfyOHAgrnpggIXuMAFLnCBC1zgAhe4wAUucIELXOACF7jABS5wPlh1+FsfvxeVvwupNaSCK2HM80k3kSq9XH9HnyoNLPHv+WAn9pyBcHUPziiVvpbMf81YyHYGFgb0YIfBWs0btWr0aCY9MIGyEKD1VHdUSzlZy9rmPFwDljQsl+VVJVYwt5bjh2kMwyzUy615YDbtO+Xr8NNMjp3lehSrFkdgSAMrI1cuyWGE5YS7DjYuFsqUugCusRt38PBXtNnhiorZX2Ca7LASzEZkIVZwn2NUC6mHWJNX8BRa/JjhZwJ4Ke8I9wEeNOBgWzJSFX7JFI963MxhP7zmRrpkC+aPeo4a75j5je8HrEIuWINsA8ypcGqw1YzucBpg1WQGmBqp3JK5PAK2JGiNLFUBRJMDdsPaD4Gwls93y0PI2Mf4TopVC5+5yAPzF2zGPjrqcZQ9srYYJ62MNhigPwfDm3nsA4zRMB1rcHM29KmMtrGCfXEV7F8ilFyfDvZUe2yRZX6SUljU7OR1tU6s1RhLHZpMfRtyqI1s1wPrzPsYA739+3h6yE1vVCMPleNsR3059IFdL+MyfKibka9GY3ONTLSTqCTYzaME6CIxve9eSLaFwSAkyNYt07sAaYkX7KTGhHun2ki3jJBbR7Ms8x2Oe5wzOwls4kvWsO9Ct8dxsEq6W8QQw02kx5scu0U8Edy6WBOq/iM8JYeNW6SvhRu3iowXw+7taNm7cnLDkYK/BRz2GJfBZht+pofF+Gn9iK0gSeDomrhLvxh28fV0WMovgvmPgdktsFA+4rsYDgchBX69verpFlj4rVtiOBx2bbZjK7jOA4dpHAuqCB7zwOFRx+FNxa6Es/Ux/PdRB1hc28fynsG1OuK1IKo8cP9xcFHsI7PAk7kJ1iD7O2AquLsFHu6C7beFWVqY3wOHE036B9/n9LRRJpU8X/qwMPktzHwNAFVKmIIqTlf0rGk+ngHG6Cftqc98nuRP8Ux82+aW7cSwkQ00AOJteidlLaEyyeET46PAPx3+ByvVFOtLM6kmAAAAAElFTkSuQmCC"]};
  function managedTileGraphic(value){
    const ref=managedReferenceArt[value]||(/^Glass [1-4]$/.test(value)?managedReferenceArt['Glass 1']:null);
    if(ref)return '<span class="managed-picture" aria-hidden="true"><img class="managed-art-fill" src="'+ref[1]+'" alt=""><img class="managed-art-line" src="'+ref[0]+'" alt=""></span>';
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
