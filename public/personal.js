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
  let sharedTaskEvents=[];
  let rows=[],month='',filters={},ndisSummary=null,ndisLoading=false,ndisError='',ndisRequest=0,allowed=false,loaded=false,loading=false,error='',limited=false,form=null,dirty=false,saving=false,version=0;
  const openLinkedReview=window.location.hash==='#personal'&&new URLSearchParams(window.location.search).get('view')!=='my-day';
  let firstAppNavigation=true;
  let reviewSection="overview",reviewHost=null,reviewModule=null,reviewRenderId=0;
  let recordsTab=openLinkedReview?'review':'day',dailyDraft=null,dayOpen=new Set([0,1,2]),showFactors=false,showDayPreview=false,dayMessage='',trendPeriod=4,trendOffset=0,trendWeek='',trendFactor='regulation',evidenceDisplay=[],excludedExport=new Set(),excludedDays=new Set(),exportPrivateObservations=false,exportParts=new Set(['Weekly trends','Goals and risks']);
  async function rpc(action,args=[]){
    const a=await auth;
    if(!a.session())throw Error('Sign in to see your private area.');
    const protectedAction=!['Access','DayList','DaySave'].includes(action);
    const passwordSession=protectedAction?financeToken:'';
    if(protectedAction&&!passwordSession)throw Error('Unlock My records with your finance password.');
    const token=await a.accessToken();
    const res=await fetch('/api/rpc',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'SUPPORT_APP_personal'+action,args:protectedAction?[passwordSession,...args]:args}),signal:AbortSignal.timeout(['LateHandoverSend','LateHandoverPreview','WeeklyPreview','WeeklyPreludeSave'].includes(action)?60000:20000)});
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
    .records-shared-header{display:grid;gap:6px;margin-bottom:4px}
    .records-header-top{display:flex;align-items:end;justify-content:space-between;gap:16px;flex-wrap:wrap}
    .records-header-top>label{display:grid;gap:3px;font-size:12px;color:#31575b;max-width:220px}
    .records-header-top input[type=month]{min-height:36px;max-width:220px;padding:6px 9px!important;background:#276e74!important;color:white!important}
    .records-funding-mini{display:grid;gap:3px;min-width:min(100%,280px);width:33%}
    .records-funding-line{display:grid;grid-template-columns:1fr 1fr;gap:2px;background:#f7fbfc;padding:5px 8px;color:#24484c;font-size:11px}
    .records-funding-line span{text-align:right}.records-funding-line small{font-size:10px}
    .records-funding-progress{grid-column:1/-1;height:4px;background:#dbe9e9}.records-funding-progress i{display:block;height:4px;background:#24737b}
    .records-tabs{display:flex;align-items:center;gap:4px;flex-wrap:wrap;background:#edf4f4;border:1px solid #c0d6d7;border-radius:11px;padding:4px;width:fit-content;max-width:100%}
    .records-tabs button{background:transparent;color:#24484c;border:1px solid transparent;border-radius:7px;padding:8px 18px;min-height:44px;font:inherit;cursor:pointer;font-weight:600;white-space:nowrap}
    .records-tabs button:hover:not([aria-current=page]){background:#fff}
    .records-full-link{text-align:right}.records-tabs button[aria-current=page]{border-color:#a6c4c6;background:#fff;color:#154d54}
    #personal-space .records-review-detail{border:1px solid #c5d7d7;background:#fff;border-radius:10px;padding:12px 14px}
    #personal-space .records-review-detail>summary{font-weight:650;cursor:pointer;color:#24484c;line-height:1.5;min-height:28px}
    #personal-space .records-review-detail>div{display:grid;gap:12px;margin-top:12px;min-width:0}
    #records-shared-claims,#records-tab-content{display:grid;gap:13px;min-width:0}
    #personal-space .records-inline{display:flex;align-items:center;gap:7px;font-size:14px;color:#24484c}
    #personal-space input[type=checkbox]{width:20px;height:20px;min-height:20px;flex:none}
    @media(max-width:650px){.records-funding-mini{width:100%}.records-tabs{width:100%}.records-tabs button{flex:1 1 auto;padding:8px 9px}.records-header-top{align-items:stretch}}
    .records-chart{display:grid;gap:4px;font-size:12px}.records-chart-legend{display:flex;flex-wrap:wrap;gap:9px}.records-chart-legend i{display:inline-block;width:10px;height:10px;margin-right:3px}
    .records-chart-row{display:grid;grid-template-columns:minmax(95px,25%) minmax(0,1fr);align-items:center;gap:6px;border-bottom:1px solid #edf1f0;padding:3px 0}
    .records-chart-axis{display:grid;grid-template-columns:25% 25% 25% 25%;font-size:11px;color:#536e70;text-align:center}
    .records-chart-bars{display:grid;gap:2px}.records-chart-track{height:8px;background:#eef3f3;position:relative;overflow:hidden}
    .records-chart-track.relative:after{content:'';position:absolute;top:0;bottom:0;width:1px;left:50%;background:#7b9696}
    .records-bar{position:absolute;top:1px;height:6px;border-radius:2px}.records-chart-missing{font-size:9px;color:#76908f;display:block;padding-left:4px;line-height:8px}
    .records-trend-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:end}.records-trend-controls label{display:grid;gap:3px;min-width:120px}
    /* Match the Support and Funding dashboard without changing record calculations. */
    #personal-space #records-tab-content:has(>.trend-main){grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:18px;align-items:start}
    #personal-space #records-tab-content:has(>.trend-main)>section{grid-column:1/-1;min-width:0}
    #personal-space #records-tab-content:has(>.trend-main)>.trend-main{grid-column:1/-1}
    #personal-space #records-tab-content:has(>.trend-main)>.trend-left{grid-column:1}
    #personal-space #records-tab-content:has(>.trend-main)>.trend-right{grid-column:2}
    #personal-space #records-tab-content:has(>.trend-main)>.trend-main+.trend-right{grid-column:1/-1}
    #personal-space #records-tab-content:has(>.trend-main)>.personal-section{background:#f6f8fb;border:0;border-radius:12px;box-shadow:inset 0 3px #167c83;padding:16px;gap:12px}
    #personal-space #records-tab-content:has(>.trend-main)>.personal-section h2{font-size:21px;color:#16747a;font-weight:650;line-height:1.25}
    #personal-space #records-tab-content>.trend-main>h2{background:#16737a;color:white!important;border-radius:6px;padding:8px 12px;font-size:24px!important}
    #personal-space #records-tab-content:has(>.trend-main)>.trend-header{grid-column:1/-1;padding:0;background:none;box-shadow:none;border:0}
    #personal-space .trend-header h2{font-size:26px!important;color:#155b65!important}
    #personal-space .trend-header select{background:#16737a;color:white;font-weight:650;border:1px solid #176f76;border-radius:6px}
    #personal-space .trend-header .records-trend-controls{align-items:center}
    #personal-space .trend-header .records-trend-controls label{display:block}
    #personal-space .trend-header .records-trend-controls select{margin-left:6px}
    #app-main #records-month-control{display:block;width:min(100%,260px);margin:8px 0 0;padding:8px 32px 8px 12px;min-height:44px;border:3px solid #f6f8fb;border-radius:8px;outline:1px solid #a8c1ca;background:#16737a;color:#fff;font:700 19px/1.3 Montserrat,"Segoe UI",sans-serif;cursor:pointer}
    #app-main #records-month-control option{color:#23484c;background:#fff}
    #personal-space .experience-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
    #personal-space .experience-category{min-width:0;display:grid;align-content:start;gap:8px;background:#f1f7f7;border-radius:10px;overflow:hidden}
    #personal-space .experience-own{padding:12px;display:grid;gap:6px}
    #personal-space .experience-text{margin:0;font-size:14px;line-height:1.55;color:#254650;white-space:normal;overflow-wrap:anywhere}
    #personal-space .experience-own h3,#personal-space .experience-story h3{font-size:15px;color:#17656c;margin:0}
    #personal-space .experience-total{font-size:20px;font-weight:700;color:#17354f;margin:0}
    #personal-space .experience-count{display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid #dbe5e8;padding:4px 0;font-size:13px}
    #personal-space .experience-count strong{white-space:nowrap;color:#17354f}
    #personal-space .experience-stories{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;align-items:start}
    #personal-space .experience-shift-story{padding-bottom:8px;border-bottom:1px solid #dbe5e8}
    #personal-space .my-day-tracker{width:100%;border-collapse:collapse;font-size:12px;min-width:650px}
    #personal-space .my-day-tracker th,#personal-space .my-day-tracker td{border:1px solid #d4dfe3;padding:5px;text-align:center;min-width:32px;color:#254650}
    #personal-space .my-day-tracker thead th{background:#e0ece9;font-weight:650}
    #personal-space .my-day-tracker tbody th{background:#e8eef4;text-align:left;white-space:nowrap}
    #personal-space .my-day-tracker [data-edit-draft]{border:0;background:none;color:#155b65;font:inherit;text-decoration:underline;cursor:pointer;padding:2px}
    #personal-space .my-day-tracker .tracker-better{background:#84b5a5}
    #personal-space .my-day-tracker .tracker-easier{background:#c3dfd5}
    #personal-space .my-day-tracker .tracker-usual{background:#dce6ee}
    #personal-space .my-day-tracker .tracker-harder{background:#d9cfe3}
    #personal-space .my-day-tracker .tracker-worse{background:#a99bbf}
    #personal-space .my-day-tracker .tracker-blank{background:#f7f9fa;color:#75838d}
    #personal-space .my-day-tracker .tracker-future{background:#f1f0e9}
    #personal-space .tracker-swatch{width:21px;height:21px;display:inline-block;border-radius:50%;border:1px solid #aab9bf;vertical-align:middle}
    #personal-space .tracker-legend{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:12px;color:#45616d}
    #personal-space .saved-day-answer{white-space:pre-wrap;line-height:1.5;margin:0;font:inherit}
    #personal-space .saved-day-header{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
    #personal-space .saved-notes-toolbar{display:flex;align-items:end;gap:12px;flex-wrap:wrap}
    #personal-space .saved-notes-toolbar label{display:grid;gap:4px}
    #personal-space .saved-notes-toolbar input[type=search]{flex:1;min-width:160px}
    #personal-space .saved-note-layout{min-width:0}
    #personal-space .saved-note-layout .reader{min-width:0}
    #personal-space .saved-note-layout .saved-note-band{box-sizing:border-box;width:100%;border-radius:8px;padding:12px 14px;align-items:center;color:#fff;gap:8px}
    #personal-space .saved-note-layout .saved-note-band :is(h2,p,.muted){color:#fff!important}
    #personal-space .saved-note-layout .saved-note-band .saved-note-band-copy{background:transparent;padding:0}
    #personal-space .saved-note-layout .saved-note-band.band-light .saved-note-band-copy{background:transparent;text-shadow:0 1px 2px #26364b,0 0 1px #26364b}
    #personal-space .saved-note-layout .saved-note-band .personal-action{color:#fff;background:transparent;border-color:rgba(255,255,255,.8);text-shadow:0 1px 2px #26364b}

    #personal-space .saved-day-body{display:grid;gap:16px;white-space:normal}
    #personal-space .saved-day-ratings{display:grid;gap:6px;margin-bottom:8px}
    #personal-space .saved-day-rating{display:grid;grid-template-columns:minmax(0,min(52%,12rem)) minmax(0,1fr);align-items:center;justify-items:start;gap:8px;padding:4px 0;max-width:28rem;border-bottom:1px solid #e2ebed}
    #personal-space .saved-day-rating-answer{background:var(--light);color:#17354f;font-size:13px;font-weight:700;border:1px solid var(--tone);border-radius:8px;padding:5px 10px;text-align:center}
    #personal-space .saved-day-answer-value{font-weight:700;color:#17354f}
    #personal-space .saved-day-section h3{margin:0 0 4px;font-size:16px;color:#174f5b}
    #personal-space .saved-note-layout .note-item p{white-space:normal;overflow-wrap:anywhere}
    #personal-space .saved-note-layout :is(.note-item p,.note-item .muted,.note-body,.saved-note-band-copy p){font-size:1rem;line-height:1.5}
    #personal-space .trend-evidence-table{width:100%;border-collapse:collapse;font-size:12px;text-align:left}
    #personal-space .trend-evidence-table caption{text-align:left;font-weight:650;padding:4px 0;color:#174f5b}
    #personal-space .trend-evidence-table th,#personal-space .trend-evidence-table td{padding:5px 6px;border-bottom:1px solid #dbe5e8;vertical-align:top}
    #personal-space .trend-plot-scroll{overflow-x:auto;min-width:0}
    #personal-space .trend-plot{display:block;width:100%;height:auto;min-width:480px}
    #personal-space .trend-legend{display:flex;flex-wrap:wrap;gap:6px 12px;color:#45616d;font-size:12px}
    #personal-space .trend-legend i{display:inline-block;width:10px;height:10px;margin-right:4px;border-radius:1px}
    #personal-space .trend-right .records-chart-track,#personal-space .trend-left .records-chart-track{height:13px}
    #personal-space .trend-right .records-bar,#personal-space .trend-left .records-bar{height:10px}
    #personal-space .trend-right .records-chart-missing,#personal-space .trend-left .records-chart-missing{line-height:13px}
    @media(max-width:1000px){#personal-space #records-tab-content:has(>.trend-main){grid-template-columns:minmax(0,1fr)}#personal-space #records-tab-content:has(>.trend-main)>:is(.trend-main,.trend-left,.trend-right){grid-column:1}}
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
    #personal-space .day-presets summary,.records-day .day-presets button.textbutton{width:fit-content;min-height:34px;line-height:34px;font-size:15px;font-weight:600;color:var(--teal);margin:0}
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
    :is(.records-rating,.saved-day-ratings) [data-score="-1"]{--tone:#874137;--light:#faeae6}
    :is(.records-rating,.saved-day-ratings) [data-score="-0.5"]{--tone:#78511e;--light:#fcf1dd}
    :is(.records-rating,.saved-day-ratings) [data-score="0"]{--tone:#45587e;--light:#edf0fb}
    :is(.records-rating,.saved-day-ratings) [data-score="0.5"]{--tone:#396649;--light:#eaf4e7}
    :is(.records-rating,.saved-day-ratings) [data-score="1"]{--tone:#145d51;--light:#daefe8}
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
    .records-note-filled{margin-left:auto;font-size:15px;white-space:nowrap}
    .records-day-text>div{padding:0 0 10px}
    #personal-space .records-day-text textarea,#personal-space .records-day-text input{display:block;font-size:16px;line-height:1.5;min-height:48px;background:#f8fbfb}
    .records-day .records-handover-note .journal-hint{margin-top:5px}

    /* The whole task is a tap target. A blank task is neither answer. */
    .managed-task-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:8px;--managed-icon-size:68px}
    .managed-task-group{grid-column:1/-1;padding:16px 14px;border-radius:18px;background:#e4edf0;color:#26383e}
    .managed-task-group[data-group="nurture"]{background:#e3dfe9}
    .managed-task-group[data-group="nourish"]{grid-column:auto;background:#cde3e4}
    .managed-task-group[data-group="hydrate"]{grid-column:auto;background:#dceef0}
    .managed-task-group[data-group="maintain"]{background:#e1eeea}
    .managed-task-group[data-group="care"]{background:#e9e2e9}
    .managed-task-group h4{font-size:clamp(17px,2.3vw,23px);text-transform:uppercase;letter-spacing:.04em;margin:0 0 12px;color:#23383f;font-weight:800}
    .managed-task-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(94px,1fr));gap:6px;align-items:stretch}
    .managed-task-tiles .records-task-row{display:block;position:relative;border:2px solid transparent;border-radius:12px;background:transparent;min-width:0}
    .managed-task-tiles .records-task-row[data-status="2"]{background:transparent;border-color:transparent}
    .managed-task-tiles .records-task-row[data-status="0"]{background:transparent;border-color:transparent}
    #personal-space .managed-task-tiles .records-task-row [data-task-toggle]{display:flex;flex-direction:column;gap:7px;align-items:center;justify-content:flex-start;text-align:center;width:100%;padding:7px 4px 5px;min-height:132px;height:100%}
    .managed-task-tiles .managed-picture{width:var(--managed-icon-size);height:var(--managed-icon-size);flex:0 0 var(--managed-icon-size);color:#24383d}
    .managed-task-tiles svg.managed-picture{stroke-width:.68;stroke:#171717;padding:3px}
    .managed-task-tiles svg.managed-picture[viewBox="0 0 32 32"]{stroke-width:.68}
    .managed-task-group[data-group="care"] svg.managed-picture{stroke-width:.55}
    .managed-task-tiles .managed-fill{fill:none;transition:fill .12s ease}
    .managed-task-tiles span.managed-picture{position:relative;display:block;flex:none}
    .managed-picture img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}
    .managed-picture .managed-art-fill{opacity:0;transition:opacity .12s ease}
    .records-task-row[data-status="2"] .managed-art-fill,.records-task-row[data-status="0"] .managed-art-fill{opacity:1}
    .records-task-row[data-status="0"] .managed-art-fill{filter:grayscale(1) sepia(1) saturate(2) hue-rotate(300deg);opacity:.65}
    .managed-task-tiles .records-task-row[data-status="2"] .managed-fill{fill:var(--managed-colour,#93bec2)}
    .managed-task-tiles .records-task-row[data-status="0"] .managed-fill{fill:#e8a7ac}
    .managed-task-tiles .records-task-name{font-size:13px;font-weight:650;color:#24383d;line-height:1.3;min-height:2.6em;display:flex;align-items:center;justify-content:center}
    .managed-task-tiles .records-task-answer{font-size:11px;min-height:1.3em;margin-top:auto}
    .managed-task-tiles .records-task-row[data-status="1"] .records-task-answer{visibility:hidden}
    .managed-task-tiles .records-task-track{display:none}
    #personal-space .managed-task-tiles .records-task-row [data-task-clear]{position:absolute;right:0;top:0;width:28px;min-height:28px;padding:0}
    @media(max-width:690px){.managed-task-groups{grid-template-columns:minmax(0,1fr);--managed-icon-size:60px}.managed-task-group[data-group="nourish"],.managed-task-group[data-group="hydrate"]{grid-column:1/-1}}
    @media(max-width:420px){.managed-task-groups{--managed-icon-size:54px}.managed-task-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.managed-task-group[data-group="hydrate"] .managed-task-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}}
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
    .records-range-labels{display:flex;justify-content:space-between;font-size:15px;color:var(--muted)}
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
    .records-preview .day-preview-notes{margin:12px 0 20px}
    .day-preview-notes dt{font-weight:700;margin-top:12px}
    .day-preview-notes dd{margin:2px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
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

    /* A single visual language for My day. Keep all controls and stored values intact. */
    #personal-space .records-day{--ink:#253e47;--teal:#17636b;--rule:#d3e0e1;--tint:#edf5f6;--gutter:clamp(12px,2.5vw,28px);padding:0 var(--gutter);border-radius:16px}
    #personal-space .records-day>header{padding:4px 0 12px;border-bottom:1px solid var(--rule)}
    #personal-space .records-day>header .journal-hint{flex:1 1 22rem;max-width:58ch;margin:0}
    #personal-space .records-day>header>div{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;flex-wrap:wrap}
    #personal-space .records-day h2{font:750 25px/1.25 system-ui,sans-serif;letter-spacing:-.03em}
    #personal-space .records-day .saved-day-picker{margin:0;font-size:12px;min-width:170px}
    #personal-space .records-day .saved-day-picker select{min-height:42px;border-radius:10px}
    .records-day-start{padding:14px;background:#edf5f6;border:1px solid #d9e7e8;border-radius:14px;margin:14px 0 4px;gap:12px}
    .records-date-display,.records-duration-control,.records-person-picker summary{background:#fff;border-color:#cbdcde;border-radius:9px}
    .records-day-section{margin-top:16px;padding-bottom:0}
    .records-day-section[data-day-panel="0"]{--accent:#584d78;--wash:#f0edf5}
    .records-day-section[data-day-panel="1"]{--accent:#245f60;--wash:#e8f2ef}
    .records-day-section[data-day-panel="2"]{--accent:#765b48;--wash:#f6eee4}
    #personal-space .records-day-section>summary{font:700 19px/1.3 system-ui,sans-serif;padding:12px 14px;background:var(--wash);border-radius:12px;min-height:52px;letter-spacing:-.015em}
    .records-section-number{display:grid;place-items:center;min-width:29px;height:29px;border-radius:8px;background:#ffffffba;margin-right:10px;font-size:12px;letter-spacing:0}
    .section-rule{opacity:0}
    .records-section-body{gap:12px;padding:13px 0 2px}
    .records-reflect-section{display:grid;gap:12px;min-width:0;margin-top:18px;--accent:#245f60;--wash:#e8f2ef}
    .day-appointment-details{display:grid;gap:10px;border:1px solid #dce7e8;background:#f7faf9;padding:14px;border-radius:14px;min-width:0}
    .day-appointment-details .day-extra{border-top:0;padding-top:0}
    #personal-space .records-day h3{font-size:16px;font-weight:700;color:var(--ink);letter-spacing:-.01em}
    .records-day .records-choice:not(.records-hours) legend,.journal-question-title,.records-range label{font-size:15px;letter-spacing:-.01em}
    .day-wellbeing-layout{border:1px solid #e0e7eb;background:#fafbfc;border-radius:14px;padding:14px;gap:12px}
    .day-wellbeing-layout .day-mood-section{background:#eef2f7;padding:12px;border-radius:12px}
    .day-mood-wheel{max-width:190px}
    .day-mood-actions{justify-content:center;font-size:15px}
    .day-mood-actions .personal-action{border-radius:8px}
    .records-day .records-rating .personal-chip{border-radius:8px!important}
    .day-wellbeing-extras{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start}
    .day-wellbeing-extras .day-extra{border:1px solid #dce7e8;background:#f7faf9;padding:14px;border-radius:14px;min-width:0}
    .day-extra-risk{gap:6px}
    #personal-space .day-extra-risk label{min-height:40px;align-items:flex-start;padding:8px;border:1px solid #e1e8e8;background:#fff;border-radius:8px;line-height:1.35;font-weight:500}
    #personal-space .day-extra-risk label:has(input:checked){background:#eef2f7;border-color:#7f97ac}
    #personal-space .day-extra-risk label input{flex:none;margin-top:2px;accent-color:var(--accent)}
    #personal-space .day-extra .personal-chip{border-radius:8px;min-height:42px}
    #personal-space .records-day-text{border-bottom:1px solid #e0e8e9}
    #personal-space .records-day-text>summary{min-height:42px;font-size:13px;letter-spacing:0}
    .records-day .records-choice.day-cards{padding:14px;background:#f0f5f4;border:1px solid #dee9e7;border-radius:14px}
    .records-day .records-choice.day-cards legend{float:left;width:100%;margin-bottom:10px}
    .records-day .day-cards .day-tiles{clear:both;gap:5px}
    #personal-space .records-day .day-cards .day-tile{min-height:92px;background:transparent;border:1px solid transparent;border-radius:10px;padding:7px 4px;gap:7px;color:var(--ink);font-size:13px}
    #personal-space .records-day .day-cards .day-tile[aria-pressed=true]{background:#e0eeea;border-color:#75a59b;box-shadow:none}
    #personal-space .records-day .day-cards[data-choice-group="goals"]{background:#f2f0f5;border-color:#e5e0eb}
    #personal-space .records-day .day-cards[data-choice-group="goals"] .day-tile{min-height:74px;color:#4e536d}
    #personal-space .records-day .day-cards[data-choice-group="goals"] .day-tile svg{height:31px;width:31px;stroke-width:1.35}
    #personal-space .records-day .day-cards[data-choice-group="goals"] .day-tile[aria-pressed=true]{background:#e7e0ef;border-color:#9c8fb1}
    #personal-space .day-cards[data-choice-group="helped"] .day-tile .managed-picture{position:relative;display:block;width:44px;height:44px;flex:none;color:#1d272c}
    #personal-space .day-cards[data-choice-group="helped"] .day-tile svg.managed-picture{stroke:#1d272c;stroke-width:.82;padding:2px}
    #personal-space .day-cards[data-choice-group="helped"] .day-tile[aria-pressed=true] .managed-art-fill{opacity:1}
    #personal-space .day-cards[data-choice-group="helped"] .day-tile[aria-pressed=true] .managed-fill{fill:var(--managed-colour,#a7c8c2)}
    #personal-space .records-day .day-assistance,#personal-space .records-day .day-pace{background:#f5f8f8;border:1px solid #dfebea;border-radius:14px;padding:13px}
    .records-day .day-assistance legend,.records-day .day-pace legend{float:left;width:100%;margin-bottom:4px}
    .records-day .day-assistance input,.records-day .day-pace input{clear:both}
    #personal-space .day-levels button{border-radius:8px;background:#fff;min-height:48px;font-size:13px}
    .records-day .day-pace .day-levels [data-pace-option="3"]{grid-column:auto}
    .records-day .day-pace .day-levels{grid-template-columns:repeat(4,minmax(0,1fr))}
    .records-day .day-pace output,.records-day .day-assistance output{background:#e8f0f0}
    .records-day .managed-task-groups{gap:10px;--managed-icon-size:64px}
    .records-day .managed-task-group{padding:12px 14px;border-radius:14px}
    .records-day .managed-task-group h4{font-size:18px;letter-spacing:.025em}
    #personal-space .records-day .managed-task-tiles .records-task-row [data-task-toggle]{min-height:114px;gap:5px;padding:5px 3px}
    #personal-space .records-day .managed-task-tiles .records-task-row button:hover{background:#ffffff5c;box-shadow:none}
    .records-day .managed-task-tiles .records-task-name{min-height:2.6em;font-size:13px}
    .records-day .managed-task-tiles .records-task-answer{margin-top:auto}
    #personal-space .records-day .journal-question>.personal-chips{gap:6px}
    #personal-space .records-day .records-choice-chip,#personal-space .records-day .day-approach>.personal-chips>button{border:1px solid #e0e8e8;background:#f9fbfb;border-radius:8px;padding:8px;min-height:44px;line-height:1.3}
    #personal-space .records-day .records-choice-chip[aria-pressed=true],#personal-space .records-day .day-approach>.personal-chips>button[aria-pressed=true]{background:var(--wash);border-color:var(--accent)}
    .records-day .records-range{border-radius:12px;background:var(--wash)}
    .records-day .records-save-row{margin-top:16px;padding-top:14px}
    @container (min-width:920px){.day-wellbeing-extras{grid-template-columns:minmax(245px,.85fr) minmax(0,1.15fr)}.day-wellbeing-extras .day-extra-risk{grid-template-columns:1fr}}
    @container (max-width:690px){.records-day .managed-task-groups{--managed-icon-size:56px}.day-wellbeing-layout{padding:10px}.day-wellbeing-layout .day-mood-section{padding:10px}.day-mood-wheel{max-width:176px}.records-day .day-pace .day-levels{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @container (max-width:420px){.records-day .managed-task-groups{--managed-icon-size:50px}.records-day-start{padding:10px}.records-day .managed-task-group{padding:10px}.records-day .managed-task-group h4{font-size:16px}.records-day .managed-task-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.records-day .managed-task-group[data-group="hydrate"] .managed-task-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}.records-day .managed-task-group[data-group="hydrate"] .records-task-name{font-size:11px}}

    .day-wellbeing-extras.day-medication-only,.day-wellbeing-extras.day-worries-only{grid-template-columns:minmax(0,1fr)}
    .day-wellbeing-extras.day-worries-only .day-extra-risk{grid-template-columns:repeat(2,minmax(0,1fr))}
    @container (max-width:540px){.day-wellbeing-extras.day-worries-only .day-extra-risk{grid-template-columns:1fr}}
    /* Size each group for its number and length of choices, not for uniform boxes. */
    #personal-space .records-day .saved-day-picker{width:min(220px,100%);min-width:0}
    .records-day-start{grid-template-columns:minmax(165px,.85fr) minmax(260px,1.3fr) minmax(165px,1fr)}
    .records-day-start .records-date-display,.records-day-start .records-duration-control,.records-day-start .records-person-picker summary{min-height:50px}
    .records-day .day-wellbeing-layout{grid-template-columns:minmax(0,1fr)}
    @container (min-width:900px){
      .records-day .day-wellbeing-layout{grid-template-columns:minmax(176px,21%) minmax(0,1fr)}
      .records-day .day-wellbeing-layout .day-mood-wheel{max-width:172px}
    }
    @container (min-width:920px){
      .day-wellbeing-extras{grid-template-columns:minmax(250px,.72fr) minmax(0,1.28fr)}
      .day-wellbeing-extras .day-extra-risk{grid-template-columns:repeat(2,minmax(0,1fr))}
    }
    .records-day .day-cards[data-choice-group="helped"] .day-tiles{grid-template-columns:repeat(auto-fit,minmax(104px,1fr))}
    .records-day .day-cards[data-choice-group="goals"] .day-tiles{grid-template-columns:repeat(auto-fit,minmax(128px,1fr))}
    #personal-space .records-day .day-cards .day-tile{min-height:76px;gap:5px}
    #personal-space .records-day .day-cards[data-choice-group="goals"] .day-tile{min-height:70px}
    #personal-space .records-day .day-cards[data-choice-group="helped"] .day-tile .managed-picture{width:40px;height:40px}
    .records-day .managed-task-groups{grid-template-columns:repeat(7,minmax(0,1fr));--managed-icon-size:68px}
    .records-day .managed-task-group[data-group="nourish"]{grid-column:span 3}
    .records-day .managed-task-group[data-group="hydrate"]{grid-column:span 4}
    .records-day .managed-task-group[data-group="nurture"] .managed-task-tiles{grid-template-columns:repeat(5,minmax(0,1fr))}
    .records-day .managed-task-group[data-group="nourish"] .managed-task-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}
    .records-day .managed-task-group[data-group="hydrate"] .managed-task-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}
    .records-day .managed-task-group[data-group="maintain"] .managed-task-tiles{grid-template-columns:repeat(7,minmax(0,1fr))}
    .records-day .managed-task-group[data-group="care"] .managed-task-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}
    .records-day .managed-task-group[data-group="other"] .managed-task-tiles{grid-template-columns:repeat(auto-fit,minmax(104px,1fr))}
    #personal-space .records-day .managed-task-tiles .records-task-row [data-task-toggle]{min-height:114px;padding:4px 2px;gap:4px}
    .records-day .managed-task-tiles .records-task-name{min-height:2.6em}
    .records-day .managed-task-tiles .records-task-answer{font-size:11px;line-height:1.2;min-height:13px}
    @container (max-width:800px){
      .records-day-start{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)}
      .records-day-start .records-day-person{grid-column:1/-1}
      .records-day .managed-task-groups{grid-template-columns:minmax(0,1fr);--managed-icon-size:62px}
      .records-day .managed-task-group[data-group="nourish"],.records-day .managed-task-group[data-group="hydrate"]{grid-column:1/-1}
      .records-day .managed-task-group[data-group="maintain"] .managed-task-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}
    }
    @container (max-width:540px){
      .records-day-start{grid-template-columns:minmax(0,1fr)}
      .records-day .managed-task-groups{--managed-icon-size:56px}
      .records-day .managed-task-group[data-group="nurture"] .managed-task-tiles,.records-day .managed-task-group[data-group="maintain"] .managed-task-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}
      .records-day .managed-task-group[data-group="care"] .managed-task-tiles,.records-day .managed-task-group[data-group="other"] .managed-task-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}
      .records-day .day-cards[data-choice-group="helped"] .day-tiles,.records-day .day-cards[data-choice-group="goals"] .day-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}
      #personal-space .records-day .managed-task-tiles .records-task-row [data-task-toggle]{min-height:103px}
    }
    @container (max-width:360px){.records-day .managed-task-groups{--managed-icon-size:48px}.records-day .managed-task-group[data-group="nurture"] .managed-task-tiles,.records-day .managed-task-group[data-group="maintain"] .managed-task-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.records-day .managed-task-group[data-group="hydrate"] .records-task-name{font-size:10px}}

    /* Typography and rhythm for the complete My Day form. */
    #personal-space .records-day{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:15px;line-height:1.5;letter-spacing:0;color:#253e47}
    #personal-space .records-day :is(button,input,select,textarea,summary,output,legend,label){font-family:inherit}
    #personal-space .records-day h2{font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-.025em}
    #personal-space .records-day-section>summary{font-size:18px;font-weight:700;line-height:1.35;letter-spacing:-.015em}
    #personal-space .records-day .records-task-matrix>legend{font-size:18px;font-weight:700;line-height:1.4;color:#245f60;letter-spacing:-.015em;margin:0 0 12px}
    #personal-space .records-day-section[data-day-panel="2"]>.records-section-body>h3{font-size:18px;font-weight:700;line-height:1.35;letter-spacing:-.015em;padding:12px 14px;background:#f1ede7;border-radius:12px;color:#6e5747}
    #personal-space .records-day :is(h3,.journal-question-title,.records-choice:not(.records-hours)>legend,.records-range label){font-size:16px;line-height:1.4;font-weight:650;letter-spacing:0}
    #personal-space .records-day .records-task-matrix>legend{font-size:18px;letter-spacing:-.015em}
    #personal-space .records-day .day-mood-section h3{font-size:16px;font-weight:650}
    #personal-space .records-day .journal-factor-title{font-size:15px;font-weight:600;line-height:1.35}
    #personal-space .records-day .records-rating .personal-chip{font-size:15px;font-weight:600;line-height:1.25}
    #personal-space .records-day .records-choice-chip,#personal-space .records-day .day-approach>.personal-chips>button{font-size:15px;font-weight:450;line-height:1.4;text-align:left}
    #personal-space .records-day .day-extra-risk label{font-size:15px;font-weight:450;line-height:1.4}
    #personal-space .records-day .day-cards .day-tile{font-size:15px;font-weight:550;line-height:1.35}
    #personal-space .records-day .managed-task-name,#personal-space .records-day .records-task-name{font-size:15px;font-weight:550;line-height:1.35;letter-spacing:0}
    #personal-space .records-day .records-task-answer{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
    #personal-space .records-day .records-task-row[data-status="2"]::after{content:"";position:absolute;right:7px;top:4px;width:6px;height:11px;border:solid #226341;border-width:0 3px 3px 0;transform:rotate(45deg);pointer-events:none}
    #personal-space .records-day :is(.records-task-name,.day-tile span,.records-rating .personal-chip span){overflow-wrap:anywhere;min-width:0}
    #personal-space .records-day .records-duration-control label{font-size:15px}
    #personal-space .records-day .records-duration-unit{min-width:0;container-type:inline-size}
    @container(max-width:150px){
      .records-duration-unit .records-duration-control{grid-template-columns:minmax(0,1fr) 36px;gap:0}
      .records-duration-unit .records-duration-control label{grid-row:2;grid-column:1;text-align:center;padding:0 0 4px;overflow-wrap:anywhere}
      .records-duration-unit .records-duration-arrows{grid-row:1/3;grid-column:2}
    }
    #personal-space .records-day .records-day-text>summary{flex-wrap:wrap;font-size:16px;font-weight:550;line-height:1.4}
    #personal-space .records-day .personal-meta,#personal-space .records-day .journal-hint{font-size:15px;line-height:1.5;font-weight:400;color:#3c595f}
    #personal-space .records-day .saved-day-picker,#personal-space .records-day .records-day-date,#personal-space .records-day .records-day-person,#personal-space .records-day .records-hours legend{font-size:15px;font-weight:600}
    #personal-space .records-day .records-person-values,#personal-space .records-day .records-date-display time{font-size:15px;font-weight:550}
    #personal-space .records-day .records-duration-control input{font-size:18px;font-weight:600}
    #personal-space .records-day .day-levels button,#personal-space .records-day .day-extra .personal-chip{font-size:15px;font-weight:500;line-height:1.35}
    #personal-space .records-day .records-save-row button{font-size:15px;font-weight:600}
    #personal-space .records-day .records-section-body,#personal-space .records-day .records-reflect-section{gap:14px}
    #personal-space .records-day .records-day-text>summary:hover{background:#f5f8f8;box-shadow:none}
    #personal-space .records-day .records-day-text>div{padding-top:8px}
    @container (max-width:540px){#personal-space .records-day h2{font-size:22px}#personal-space .records-day-section>summary,#personal-space .records-day .records-task-matrix>legend,#personal-space .records-day-section[data-day-panel="2"]>.records-section-body>h3{font-size:17px}}

    /* Four main headings, one hierarchy. Field headings remain smaller. */
    #personal-space .records-day .records-day-section>summary,
    #personal-space .records-day .records-task-matrix>legend,
    #personal-space .records-day .records-day-section[data-day-panel="2"]>.records-section-body>h3{
      box-sizing:border-box;width:100%;font-family:inherit;font-size:18px;font-weight:700;line-height:1.35;letter-spacing:-.015em;
      min-height:50px;padding:12px 14px;margin:0;border:0;border-radius:12px;color:#294851;background:#e8f0f1
    }
    #personal-space .records-day .records-day-section[data-day-panel="0"]>summary{background:#f0edf5;color:#584d78}
    #personal-space .records-day .records-reflect-section .records-task-matrix>legend{background:#e8f1ee;color:#245f60;margin-bottom:10px;display:block}
    #personal-space .records-day .records-day-section[data-day-panel="1"]>summary{background:#e8f2ef;color:#245f60}
    #personal-space .records-day .records-day-section[data-day-panel="2"]>.records-section-body>h3{background:#f6eee4;color:#765b48}
    #personal-space .records-day .records-section-number{display:none}
    #personal-space .records-day .records-task-matrix{min-width:0}
    #personal-space .records-day .records-choice:not(.records-task-matrix):not(.records-hours)>legend,
    #personal-space .records-day .day-extra h3,#personal-space .records-day .day-appointment-details>h3,
    #personal-space .records-day .journal-question-title{font-size:16px;font-weight:650;line-height:1.4;letter-spacing:0}
    @container(max-width:540px){#personal-space .records-day .records-day-section>summary,#personal-space .records-day .records-task-matrix>legend,#personal-space .records-day .records-day-section[data-day-panel="2"]>.records-section-body>h3{font-size:17px;min-height:46px;padding:11px 12px}}

    /* Keep the illustrated reflection compact without changing image size. */
    #personal-space .records-day .records-reflect-section{margin-top:12px;gap:8px}
    #personal-space .records-day .records-reflect-section .records-task-matrix>legend{margin-bottom:6px}
    #personal-space .records-day .records-reflect-section .managed-task-groups{gap:6px;margin-top:4px}
    #personal-space .records-day .records-reflect-section .managed-task-group{padding:6px 9px;border-radius:12px}
    #personal-space .records-day .records-reflect-section .managed-task-tiles{gap:3px}
    #personal-space .records-day .records-reflect-section .managed-task-tiles .records-task-row[data-status]{border-width:1px}
    #personal-space .records-day .records-reflect-section .managed-task-tiles .records-task-row [data-task-toggle]{min-height:0;padding:2px 2px 1px;gap:2px}
    #personal-space .records-day .records-reflect-section .records-task-name{min-height:2.3em}
    #personal-space .records-day .records-reflect-section .records-task-answer{min-height:12px;line-height:1.1}
    @container(max-width:540px){#personal-space .records-day .records-reflect-section .managed-task-group{padding:5px 6px}}

    /* Identical icon size for participation and support choices. */
    #personal-space .records-day{--day-illustration-size:40px}
    #personal-space .records-day .records-reflect-section .managed-task-groups{--managed-icon-size:var(--day-illustration-size)}
    #personal-space .records-day .day-cards[data-choice-group="helped"] .day-tile .managed-picture{width:var(--day-illustration-size);height:var(--day-illustration-size);flex:none}
    #personal-space .records-day .records-reflect-section .managed-task-tiles .records-task-row [data-task-toggle]{min-height:76px}
    #personal-space .records-day .records-reflect-section .managed-task-name,#personal-space .records-day .records-reflect-section .records-task-name{font-size:15px}

    /* The host app applies global typography, including important h3 rules. */
    #personal-space .records-day .records-day-section>summary,
    #personal-space .records-day .records-task-matrix>legend,
    #personal-space .records-day .records-day-section[data-day-panel="2"]>.records-section-body>h3{
      font-size:18px!important;font-weight:700!important;line-height:1.35!important
    }
    #personal-space .records-day .day-extra h3,
    #personal-space .records-day .day-appointment-details>h3,
    #personal-space .records-day .records-choice:not(.records-task-matrix):not(.records-hours)>legend,
    #personal-space .records-day .journal-question-title{
      font-size:16px!important;font-weight:650!important;line-height:1.4!important
    }
    @container(max-width:540px){#personal-space .records-day .records-day-section>summary,#personal-space .records-day .records-task-matrix>legend,#personal-space .records-day .records-day-section[data-day-panel="2"]>.records-section-body>h3{font-size:17px!important}}

    #personal-space .records-day .day-handover-edit{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;background:#f2f8f7;border:1px solid #c4dbd8;border-radius:12px;padding:clamp(12px,2vw,20px)}
    #personal-space .records-day .day-handover-edit label{font-size:16px;font-weight:600;color:var(--ink);overflow-wrap:anywhere}
    #personal-space .records-day .day-checklist{margin:12px 0;padding:12px 14px;background:#f6faf9;border:1px solid #cfdfda;border-radius:14px}
    #personal-space .records-day .day-checklist h3{margin:0;color:#245f60}
    .day-checklist .checklist-compose,.day-checklist .checklist-item{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px}
    .day-checklist .checklist-compose{margin-top:9px}
    #personal-space .records-day .checklist-compose input{margin:0;min-width:0;width:100%;min-height:44px;font-size:16px;box-sizing:border-box}
    #personal-space .records-day .checklist-compose button{min-height:44px;margin:0;padding:8px 13px;color:white;background:#216761;border:1px solid #216761}
    .day-checklist .checklist-item{border-bottom:1px solid #dce8e4}
    #personal-space .day-checklist .checklist-item label{display:flex;align-items:center;gap:10px;margin:0;min-height:44px;font-size:15px;font-weight:500;cursor:pointer;overflow-wrap:anywhere}
    #personal-space .day-checklist input[type=checkbox]{flex:none;width:21px;height:21px;min-height:0;margin:0;accent-color:#216761;cursor:pointer}
    .day-checklist input:checked+span{text-decoration:line-through;color:#576f70}
    #personal-space .day-checklist [data-remove-item]{background:transparent;color:#506967;min-height:44px;padding:4px 6px;font-size:15px;box-shadow:none;border:0;cursor:pointer}
    #personal-space .day-checklist [data-remove-item]:hover{text-decoration:underline}
    #personal-space .records-day .checklist-tomorrow{display:grid;gap:6px;margin:10px 0 14px;background:none;border:0;padding:0}
    #personal-space .records-day .checklist-tomorrow label{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 12px;font-size:15px;font-weight:650;color:var(--ink)}
    #personal-space .records-day .checklist-tomorrow textarea{margin:0;padding:10px 12px;min-height:104px;width:100%;box-sizing:border-box;line-height:1.55;background:white;resize:vertical}
    #personal-space .records-day .day-handover-edit textarea{width:100%;min-height:110px;resize:vertical;line-height:1.5;box-sizing:border-box}
    #personal-space .records-day #day-handover-text{min-height:15rem;field-sizing:content;max-height:max(20rem,65vh);font-size:16px;line-height:1.6;color:#203d43;background:#fff;padding:14px;border:1px solid #87aba9;border-radius:8px}
    #personal-space .records-day #day-handover-help{margin:0;font-size:15px;color:#3c595f}
    #personal-space .records-day .records-preview{font-size:16px;line-height:1.6;color:#203d43;background:#f2f8f7;border-radius:12px;min-width:0}
    #personal-space .records-preview :is(dd,pre,p){max-width:74ch;margin:4px 0 0}
    #personal-space .records-preview h3:not(:first-child){border-top:1px solid #c4dbd8;margin-top:18px;padding-top:14px}
    #personal-space .records-day .day-handover-edit [data-handover-reset]{justify-self:start}
    #personal-space .records-day .day-handover-edit [data-handover-reset][hidden]{display:none}

    #personal-space .handover-section{grid-template-columns:minmax(0,1fr);align-content:start;font-size:16px;line-height:1.55;color:#203d43;overflow-wrap:anywhere}
    #personal-space .handover-section :is(p,dl,dd,h3){margin:0}
    #personal-space .handover-section .handover-help{font-size:15px;color:#425f65;max-width:76ch}
    #personal-space .handover-tools{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center}
    #personal-space .handover-tools label{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-weight:600;max-width:100%}
    #personal-space .handover-tools select{width:auto;max-width:100%;min-height:44px;padding:8px 12px;font:inherit;background:#fff;color:#203d43;border:1px solid #87aba9;border-radius:8px}
    #personal-space .handover-section .personal-action{justify-self:start;max-width:100%;white-space:normal;font-weight:600}
    #personal-space .handover-section .personal-action:disabled{cursor:default}
    #personal-space .handover-section [role=status]:empty{display:none}
    #personal-space .handover-section [role=status]:not(:empty){font-weight:600}
    #personal-space .handover-status{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr));gap:12px;min-width:0}
    #personal-space .handover-status>div{padding:12px 16px;border-radius:9px;background:#eef3f6;color:#304e61}
    #personal-space .handover-status .sent{background:#e2f3eb;color:#185745}
    #personal-space .handover-status .check,#personal-space .handover-warning{background:#fff2db;color:#714609}
    #personal-space .handover-status dt{font-size:15px}
    #personal-space .handover-status dd{font-weight:700;font-size:18px}
    #personal-space .handover-warning{padding:10px 15px;border-left:4px solid #be7818;border-radius:4px}
    #personal-space .handover-text{white-space:pre-wrap;overflow-wrap:anywhere;max-width:74ch;line-height:1.65}
    #personal-space .handover-draft,#personal-space .handover-preview{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;border-top:1px solid #c4dbd8;padding-top:15px}
    #personal-space :is(.handover-preview,.day-handover-edit,.records-preview,.handover-draft) h3{font-size:18px!important;line-height:1.4!important;font-weight:700!important}
    #personal-space .handover-fields>div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:2px 16px;border-bottom:1px solid #dde9e7;padding:9px 0}
    #personal-space .handover-fields dt{font-weight:600}
    #personal-space .handover-fields dd{white-space:pre-wrap}
    #personal-space .handover-list>details{border-top:1px solid #cbdedc}
    #personal-space .handover-list>details>summary{display:flex;align-items:center;gap:12px;cursor:pointer;padding:13px 8px;border-radius:5px;min-height:48px}
    #personal-space .handover-list>details>summary::-webkit-details-marker{display:none}
    #personal-space .handover-list>details>summary::before{content:"";flex:none;width:8px;height:8px;border:solid #21676d;border-width:0 2px 2px 0;transform:rotate(-45deg)}
    #personal-space .handover-list>details[open]>summary::before{transform:rotate(45deg)}
    #personal-space .handover-list>details>summary:is(:hover,:focus-visible),#personal-space .handover-list>details[open]>summary{background:#edf6f4}
    #personal-space .handover-list>details>summary>span{display:flex;flex:1;min-width:0;align-items:baseline;gap:2px 12px;flex-wrap:wrap}
    #personal-space .handover-list>details>summary strong{flex:0 1 9rem;color:#235d61}
    #personal-space .handover-archive{display:grid;gap:12px;margin:12px 8px 18px 24px}
    #personal-space .handover-section .handover-options[open]{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
    #personal-space .handover-mail{container:mail / inline-size;display:block;width:100%;max-width:780px;min-width:0;box-sizing:border-box;background:#fff;color:#222;font:400 16px/1.55 Arial,Helvetica,sans-serif;text-align:left;letter-spacing:normal;overflow-wrap:anywhere}
    #personal-space .handover-mail .mail-layout{display:grid;grid-template-columns:minmax(0,1fr);align-items:start}
    #personal-space .handover-mail .mail-layout p{font:inherit;color:inherit;max-width:none;margin:0 0 8px;white-space:pre-wrap}
    #personal-space .handover-mail .mail-quote{font:inherit;padding:8px 12px;border-left:4px solid #146082;background:#f7fafa;margin:6px 0 10px;white-space:pre-wrap}
    #personal-space .handover-mail .mail-panel{box-sizing:border-box;width:100%;max-width:315px;justify-self:end;border:1px solid #d5d9dc;background:#f0f5f8;padding:12px 14px;min-width:0;font-size:14px;line-height:1.5;color:#252525}
    #personal-space .handover-mail .mail-panel-title{font-weight:700;margin-bottom:12px}
    #personal-space .handover-mail .mail-panel p{margin:0}
    #personal-space .handover-mail .mail-panel p+p{margin-top:10px}
    #personal-space .handover-mail .mail-panel p.mail-mood{margin:0 0 12px}
    #personal-space .handover-mail .mail-tomorrow-title{font-weight:700;margin:12px 0 8px}
    #personal-space .handover-mail .mail-subheading{font-weight:600;font-size:12px}
    #personal-space .handover-mail .mail-panel p.mail-personal-quote{margin:0 0 10px;padding:10px 12px;background:#fff;border-left:4px solid #aeb6bc;font-size:15px;line-height:1.5;font-weight:500;overflow-wrap:anywhere}
    #personal-space .handover-mail .mail-red-rating{border-bottom:2px solid #a83a33;padding-bottom:1px}
    #personal-space .handover-mail .mail-swatch{display:flex;flex-direction:column;gap:8px;align-items:flex-start;font-size:14px;color:#252525;margin-bottom:12px}
    #personal-space .handover-mail .mail-swatch span{box-sizing:border-box;width:40px;height:40px;border:1px solid #a6b4bf;border-radius:50%;background-color:var(--mail-shade);flex:none}
    #personal-space .handover-note-reference{margin:14px 0 0;padding:12px 0;background:#fff;border-top:1px solid #c2d7da;max-width:780px;font:400 16px/1.55 Arial,Helvetica,sans-serif;color:#222}
    #personal-space .handover-note-reference h4{margin:0 0 5px;color:#174f5b;font-size:16px}
    #personal-space .handover-mail .handover-note-reference>.handover-help{font:400 15px/1.45 Arial,Helvetica,sans-serif;color:#536e70;margin:0 0 8px}
    #personal-space .handover-note-reference>div{margin-top:10px}
    #personal-space .handover-note-reference blockquote{white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0 10px;padding:8px 12px;border-left:4px solid #146082;background:#f7fafa}
    #personal-space .handover-mail .mail-more{margin:12px 0 0;padding:0;border:none;background:none}
    #personal-space .handover-mail .mail-more>summary{display:inline-block;list-style:none;cursor:pointer;background:#127f91;color:#fff;padding:10px 16px;border-radius:6px;font:bold 16px/1.4 Arial,Helvetica,sans-serif}
    #personal-space .handover-mail .mail-more>summary::-webkit-details-marker{display:none}
    #personal-space .handover-mail .mail-more>summary:is(:hover,:focus-visible){background:#0c6878}
    #personal-space .handover-mail .mail-more>summary:focus-visible{outline:3px solid #146082;outline-offset:3px}
    #personal-space .handover-mail .mail-more dl{margin:12px 0 0;max-width:780px}
    #personal-space .handover-mail .mail-more dd{margin:0;overflow-wrap:anywhere}
    #personal-space .handover-mail .mail-intro{grid-column:1/-1;min-width:0;max-width:none}
    #personal-space .handover-mail .mail-notes{min-width:0;max-width:none}
    #personal-space .records-day .records-preview{background:#fff;padding:14px 0}
    #personal-space .records-preview [data-day-mail]{margin:16px 0 24px}
    #personal-space .records-preview .preview-private{border-top:1px solid #c4dbd8;padding-top:12px}
    #personal-space .records-preview .preview-private>summary{cursor:pointer;font-weight:600}
    @container mail (min-width:566px){
      #personal-space .handover-mail .mail-layout.with-panel{grid-template-columns:minmax(0,68fr) minmax(0,32fr);column-gap:0}
      #personal-space .handover-mail .with-panel .mail-notes{grid-column:1;padding:0 12px 8px 0}
      #personal-space .handover-mail .with-panel .mail-panel{grid-column:2;max-width:none;font-size:14px}
    }
    @container mail (max-width:565px){
      #personal-space .handover-mail .with-panel .mail-notes{padding:0 12px 8px 0}
      #personal-space .handover-mail .with-panel .mail-panel{max-width:none}
    }
    #personal-space .handover-agenda{max-width:78ch;padding:14px 16px;background:#eef7fa;color:#203d43;border-left:4px solid #146082;border-radius:6px}
    #personal-space .handover-link{justify-self:start;text-underline-offset:3px;color:#15606b;font-weight:600}
    #personal-space .handover-options{border-top:1px solid #cbdedc}
    #personal-space .handover-options>summary{padding:12px 0;cursor:pointer;color:#21676d;font-weight:600}
    #personal-space .handover-options>.handover-section{padding:0;border:0}
    #personal-space .handover-agenda h3{font-size:18px!important}
    #personal-space .weekly-preview{display:grid;gap:12px;min-width:0}
    #personal-space .weekly-email-frame{display:block;width:100%;max-width:800px;min-height:160px;border:0;background:#fff}
    #personal-space .sunday-reminder{display:grid;gap:14px;min-width:0}
    #personal-space .sunday-reminder label{display:grid;gap:6px;font-size:15px;font-weight:600;color:#245d62}
    #personal-space .sunday-reminder select{font-size:16px;max-width:100%;width:fit-content}
    #personal-space .sunday-reminder p+p{margin-top:12px}
    #personal-space .sunday-reminder [hidden]{display:none}
    #personal-space [data-sunday-agenda]>div{padding-top:10px;margin-top:10px;border-top:1px solid #c9dbe1}
    #personal-space [data-sunday-agenda] ul{margin:0;padding:0;list-style:none}
    #personal-space [data-sunday-agenda] li{margin:6px 0;padding-left:10px;border-left:4px solid #355f8e}
    #personal-space [data-sunday-agenda] li.away{border-color:#bc7724}
    #personal-space :is(.handover-section,.day-handover-edit) :focus-visible{outline:3px solid #166c84;outline-offset:2px}
  `;
  document.head.append(style);
  let accountChecked=false,checkingShortcut=false,loadedWithFinance=false;
  function menu(){
    accountChecked=true;
    window.renderPersonalFinanceNavigation?.();
    renderGeorgiaNotesNavigation();
  }
  function renderGeorgiaNotesNavigation(){
    const existing=document.getElementById('georgia-notes-nav');
    if(!allowed){existing?.remove();return;}
    const nav=document.getElementById('nav');if(!nav||existing)return;
    const link=document.createElement('a');
    link.id='georgia-notes-nav';link.className='shell-nav-link';link.href='#personal';link.dataset.view='personal';link.setAttribute('aria-label',"Georgia's Records");link.title="Georgia's Records";
    link.innerHTML="<span class='shell-nav-icon' aria-hidden='true'><svg viewBox='0 0 24 24'><rect x='3' y='2' width='18' height='20' rx='2'/><path d='M7 2v20M10 16l3-4 3 2 3-6'/></svg></span><span class='nav-label'>Georgia's Records</span>";
    link.addEventListener('click',event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();event.stopImmediatePropagation();if(saving)return;if(view==='personal'&&dirty&&!confirm('Leave this unsaved private record?'))return;window.go('personal','review');if(view==='personal')navigateFromShell('personal');});
    nav.querySelector('[data-view=finances]')?.after(link);if(!link.isConnected)nav.append(link);
    window.nav?.();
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
    if(view==='personal')window.go('personal','day');
    else navigateFromShell('personal');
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
  function clearPrivateReview(){
    reviewSection="overview";
    reviewRenderId++;
    if(!reviewHost)return;
    reviewHost.remove();
    if(reviewModule)reviewModule.clearPersonalReview(reviewHost);
    reviewHost=null;
  }
  function wipe(){sharedTaskEvents=[];const eventDialog=document.getElementById('calendar-entry');if(eventDialog?.open&&eventDialog.querySelector('[data-email-upcoming-list]')){eventDialog.close();eventDialog.replaceChildren();}clearPrivateReview();reviewDetailOpen.clear();weeklyPreview=null;weeklyRecipient=0;weeklyTaskEditor=null;previewShifts=null;previewDate='';showLateDayPreview=false;lateHandoverDate='';lateHandoverPreview=null;lateHandoverBusy=false;lateHandoverMessage='';lateHandoverMode='late';document.getElementById('records-month-control')?.remove();trackerMonth='';selectedSavedNote='';savedNoteQuery='';loadedWithFinance=false;dailyDraft=null;recordsTab='day';dayOpen=new Set([0,1,2]);dayTextOpen.clear();dayWorkerCalendars.clear();dayWorkerPending.clear();dayHandoverRecipients.clear();dayHandoverPending.clear();showFactors=false;showDayPreview=false;dayMessage='';trendPeriod=4;trendOffset=0;trendWeek='';evidenceDisplay=[];excludedExport=new Set();excludedDays=new Set();exportPrivateObservations=false;version++;rows=[];loaded=false;loading=false;error='';limited=false;form=null;dirty=false;saving=false;filters={};month='';ndisSummary=null;ndisLoading=false;ndisError='';ndisRequest++;}
  const previousGo=window.go;
  const isRecordsView=v=>v==='personal';
  window.go=function(dest,requestedTab){
    const inside=isRecordsView(view),next=isRecordsView(dest);
    if(inside&&saving)return;
    if(inside&&!next&&dirty&&!confirm('Leave this unsaved private record?'))return;
    if(dest==='personal'&&(!inside||requestedTab)){
      selectRecordsPage(requestedTab||((firstAppNavigation&&openLinkedReview)?'review':'day'));
    }
    firstAppNavigation=false;
    if(dest==='finances'||dest==='invoicehistory'){ndisRequest++;ndisLoading=false;if(loading){version++;loading=false;}}
    const result=previousGo.apply(this,arguments);
    if(inside&&!isRecordsView(view))wipe();
    if(requestedTab&&view==='personal')draw();
    return result;
  };
  document.addEventListener('pointerdown',event=>{
    const picker=document.querySelector('#personal-space .records-person-picker[open]');
    if(picker&&!picker.contains(event.target))picker.open=false;
  },true);
  window.addEventListener('pagehide',()=>{if(isRecordsView(view)){content.replaceChildren();wipe();}});
  window.addEventListener('pageshow',event=>{if(event.persisted&&isRecordsView(view)){allowed=false;accountChecked=false;renderGeorgiaNotesNavigation();lockFinanceSession();}});
  window.addEventListener('storage',event=>{if(event.key==='georgia-support-session'||event.key===null){allowed=false;accountChecked=false;document.getElementById('finance-my-records-link')?.remove();renderGeorgiaNotesNavigation();wipe();if(isRecordsView(view)){content.replaceChildren();lockFinanceSession();}}});
  window.addEventListener('beforeunload',event=>{if(isRecordsView(view)&&(dirty||saving)){event.preventDefault();event.returnValue='';}});
  async function refresh(){
    if(view!=='personal'||loading||saving||form)return;
    const request=++version;loading=true;error='';if(recordsTab==='messages')weeklyPreview=null;draw();
    try{
      const account=await rpc('Access');if(request!==version||view!=='personal')return;
      allowed=account.allowed===true;if(!allowed){renderGeorgiaNotesNavigation();throw Error('This area is private.');}
      menu();
      const requestedSession=financeToken;
      const result=await rpc(financeToken?'List':'DayList');if(request!==version||view!=='personal')return;
      rows=Array.isArray(result.records)?result.records:[];sharedTaskEvents=Array.isArray(result.checklistEvents)?result.checklistEvents:[];loadedWithFinance=!!requestedSession&&requestedSession===financeToken;limited=result.limited===true;loaded=true;if(!dailyDraft||!dirty)dailyDraft=dayDraftFor(dailyDraft?.date||today(),rows,dailyDraft?.id);loadNdisSummary();
    }catch(e){if(request!==version||view!=='personal')return;error=e.message;if([401,403].includes(e.status)){allowed=false;accountChecked=false;rows=[];loaded=false;renderGeorgiaNotesNavigation();document.getElementById('finance-my-records-link')?.remove();}}
    finally{if(request===version&&view==='personal'){loading=false;if(loaded&&financeToken&&!loadedWithFinance&&!error){loaded=false;refresh();}else draw();}}
  }
  const originalRefresh=window.refresh;
  window.refresh=function(){if(view==='personal'){dayWorkerCalendars.clear();dayWorkerPending.clear();dayHandoverRecipients.clear();dayHandoverPending.clear();previewShifts=null;loadNdisSummary(true);return refresh();}return originalRefresh.apply(this,arguments);};
  window.renderPersonal=function(){
    if(view!=='personal')return;
    if(financeToken&&loaded&&!loadedWithFinance){loaded=false;error='';}
    if(!document.getElementById('personal-space')){content.innerHTML='<div id="personal-space"></div>';draw();}else if(loaded)syncSharedFinance();
    if(!loaded&&!loading&&!error)refresh();
  };
  window.lockPersonalRecords=function(){
    const wasReviewArea=recordsTab!=='day';
    wipe();
    if(view==='personal'){if(wasReviewArea)recordsTab='review';content.replaceChildren();window.renderPersonal();}
  };
  window.renderPersonalFinanceNavigation=function(){
    if(view!=='finances'||!allowed||!financeToken||!data?.financeUnlocked)return;
    const exports=content.querySelector('.finance-workbook-link [data-record-pdf="notes"]');
    if(!exports||content.querySelector('#finance-my-records-link'))return;
    const link=document.createElement('a');link.id='finance-my-records-link';link.className='button secondary';link.href='#personal';link.textContent='My records';
    link.onclick=event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();window.go('personal','review');if(view==='personal')navigateFromShell('personal');};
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
    const request=++ndisRequest,token=financeToken,key=['review','trends','saved','experience'].includes(recordsTab)?selectedTrackerMonth():journalMonthKey||'';
    const active=()=>view==='personal'&&ndisRequest===request&&financeToken===token;
    if(!force&&data?.financeUnlocked===true&&monthSourceData&&(!key||data?.selectedMonth===key)){syncSharedFinance();return;}
    ndisLoading=true;ndisError='';syncSharedFinance();
    google.script.run.withSuccessHandler(result=>{
      if(!active())return;ndisLoading=false;
      if(result?.financeUnlocked!==true||!result.journal){ndisError='The finance records could not be loaded.';syncSharedFinance();return;}
      ndisError='';applyDashboardResult(result);syncSharedFinance();if(recordsTab==='review'||recordsTab==='trends'||recordsTab==='messages'||recordsTab==='experience')draw();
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
  const recordTabs=[['review','Overview'],['day','My day'],['notes','Notes'],['messages','Emails'],['pack','Review pack']];
  const reviewDetailOpen=new Set();
  function selectRecordsPage(key){
    key=({trends:'review',experience:'review',saved:'notes'})[key]||key;
    if(key==='day'||key==='messages'){recordsTab=key;return;}
    recordsTab='review';reviewSection=key==='notes'?'summaries':key==='pack'?'pack':'overview';
  }
  let trackerMonth='',selectedSavedNote='',savedNoteQuery='',lateHandoverDate='',lateHandoverPreview=null,lateHandoverBusy=false,lateHandoverMessage='',showLateDayPreview=false,lateHandoverMode='late';
  let dayTextOpen=new Set(),previewShifts=null,previewDate='',weeklyPreview=null,weeklyRecipient=0,weeklyTaskEditor=null;
  const dayRatingLabels={easier:'Easier than usual',usual:'About usual',harder:'Harder than usual'};
  const autoWorkerDrafts=new WeakMap(),autoDurationDrafts=new WeakMap(),dayWorkerCalendars=new Map(),dayWorkerPending=new Map(),dayHandoverRecipients=new Map(),dayHandoverPending=new Map();
  const sections=['Wellbeing','Support','Observations and handover'];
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
    ['Maintain','maintain',[['Hang up towel','Hang up towel','towel'],['Cleaning and tidying','Cleaning and tidying','bed'],['Laundry','Do laundry','laundry'],['Put away clothes','Put away clothes','hanger'],['Food preparation','Meal prep','meal'],['Sheet change','Sheet change','sheet'],['Admin','Admin','admin']]],
    ['Care','care',[['Feed Myra','Feed Myra','meal'],['Dog walk','Walk Myra','dog'],['Organise something nonessential','Organise something nonessential','admin'],['Social connection','Social connection','social']]]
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
  const managedReferenceArt={"Get up":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4QEBAODg4ODg4NDQ0SEhIODg4ODg4NDQ0QEBAQEBAQEBAQEBAQEBAQEBAkJCQAAAAAAAAAAAAAAAAAAAAAAAAAAADuFloPAAAAGHRSTlMA+f6viy8YcNBPN69VcZnTBwAAAAAAAACf6lx/AAADkklEQVR42u1biXLjIAw1IHE4brv//7WLMGCS+NqpRGd30XQ6Sdrxs56FjgeZpmHDDgxDcOBC6Aw7g8rml57eGq3VZq4X7uqtrr+16YPrEqRxOE02mITuu+AmWCxvLWjy2coDR3afuaU70fLRDfrNv0DBjdLriIh+BTHxZpx8ZL1jYIfIhh2Hk8tKlmtLj/M9ghclzbXdT1TENYgDh92QkwfeC6M+Hu9kqZhD9IcssN8NLvmoTuv4vQITD9KleC89UuYCYeDJ67fwSvVqFm961GsEp+rUoQtxqf7OL++7dD6EpAApuNH160CoUOjScq19V6eeKz5n3/SYul+XSQ/WKx2N/DY4dbU4SBgDIWA/wAj5jDaHOMoEyT5zdsanDl59VJz4mUqcexDrNIOqkwvhkJsOtvCOS0wINzm7WnqV3rWfyeQvSyz7GFAAxrd+1s+UTG2kglgzVICylL+cbTKaRCp56NcSZPEpkq0RKVI3mvaw3wkyzEzuumLyc+2v26rEdejP9Mq1AkfGyvR1A6vKqlY9mc7/tWpBnEzfSIihZBU2YLPbTu/2+6we27vp0Ghej28PZchM9U2mc3gZB1zL6X7h4dVh/kBcWVgnZdD3y0502Vs+h+9fDBi5bjQdNAdFAEs8BcbJYmPaxk5nPojmfG+WuOZjOif95WgCjymr+EnTI09tDBWNCu5BzPq64Ga2jAm6veaBx81fKG0ySQAlA1JnfQLst3aUYyk31zGHHic1Wdka14qJ6XaUcMfFId/TQ3FwjVusLFfA/ld688ES1y3T+jS4ajvPE9ebWpgcPgUuS9kwTFH4nBkuPM4ZPTBwvTGd+6lT4Mw1boHGMLks6hq4/DH2Id8tFKFejR62v/JYsXlc95lSFxL0CbB35bZoq+bbu7ufFFJx4k9L2J54HGNw3excZ3YeFW9VOPzxpscKDFUW4VD78JEVFo/H/XXeJPlcUZlURpvULfN51tiX3ZmFNBhGxQuzlncJHF/NEhrfDWAZ+8+B0XyFHwGmwyD4M8Bb8esK/Gj0mAE8gP8d4HkAD+ABPID/KmAzgAfwAB7Af90k0QJjZ+C6KSTucatz+UYqlT6Kiq0gTPJOkdFAS5zEaAw2CQuaQ/zIIqldcE3KIoZgiqI1z8Ep+ROhkM8Jrmebyjc06Ef6KFv9NopWZjvMpb389xWcX3308VnPJivzfQ5IIhhTj+0FMIB2GjbszX4D/roXKLovvYAAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAACLr8nkuZp5u7uNrM6JrceKrsl+/v7///+b0tLutKjxxKN9fX2nrK5/f/8AAP/it5j//3/kuJoA/////wCZwd5jY7F2qNtR9zIrAAAAGHRSTlMA/PwEJa1qAgEEEfwCBgIBTwKjAQH/AwmD2RynAAAC0klEQVR42u2ai26rMAyGDXYuTRNgpZf3f9MTLgG2UUCaE6adWGrVphJf/cdxHCsA2bJlG82Z7l27U9BOp2Z+ABgoy/IKxqbkGmg8tCz7twbsPRm5GbADujGg0/m7sOsNIIXPd2dmfwdyk8jh22eu/xvGxHf5br467Mmmi/PoK8l85XazbBKAm/IU8Pcp/usenzbHa1Fdpojq1Uk2+iNF5oJzMtdarjap9qfl7nS9GZuuIDBwvYZdERJy+wqkJzeQIqAXZE/TwzaclNuVeiHIc8GdjcmI8IVUfRqr/NiLoi7m6eEKv4/FTSOyN1oOXWgci3aA05qK0YTEujfUYhh5FBTNZ6fFo9gwipS0CajYNAEYCSy3wUUkMMIO188ynaF0p7WKAa73lPZaxwCrXaW91hGaMW5f6U7rJzv4GTLFjss1N7g6oHRRSM3tsqvpCJhf62NKd0uZOYnYQ0p3WvOCUdMxMHcO0XBMaXatjzrstbbIuj+EdEnv8qYcJZGsHtchtPxn8Ubh8N+Ic5ZrDO6QW3eZEIlf60lpqvBNyiZVUYhrzhZ2eCapdbCveqZdhFPrUWmh34JbdCHyZYXsSoN77zEgCnatx6f7sLmsV3wdOILWl/npR8BcWi9i2sKG1IAkptXOUmxZMT98EzzHguV0uM8MW2BriTNtBvBwQNkC+5eYEigjWO+CVS15wY9BP7UH1qPWomJZyboPVoEIe+DxV0G65QC3fp0QTeeJLbAvgl/+zM51QteLDscOeFhHLVfG1EqpYx57Msbp/+yCY1kG/19gmkvdpGAHjk4Bg53LkaRgXwfZs8CQwRmcwRmcwRmcwRmcwRmcwT88SZwFlt1thTPA5L8VJ0mNCT1u5+DSl7HpF9p+UQ2HfuWjoLYCfPZXUvwX1cYGQwVSFkI6GK44ye7+zSvJ9X01tPmq0MnTnL28TXMI1XSlywdV+0rDzZbtl9s/LeEgMgsws8gAAAAASUVORK5CYII="],"Showered":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAD18eirydH69/ODt8x0rM708Ob08OdstLSxsbGmz9Lqw4vgu4WDt8x/f3+Xst2DtsuuydCtyc/49qx8f/z/AAAA//9///9Agmp/AAAAGHRSTlMA+vwI+hChYAQDEvjqnQIXYJlhAwIBAQKY2y54AAADmElEQVR42u2ai46jIBSGjyIgtEK9te//pnsAq4Ca3VTKbHb5ZyZpm9Rvfs6NYgGKioqKiv4dCSEIPPHHPsglIkX4X+Ryi39yGPraqB8GmQf7EiC5g77VywyrPQEMdaSqB/19rtxxjeNvW5Z7u3U9ZEjnA24/fD+rxWF4v89tj/yal7/vt9plFby+H18lD+xmKGANfRWHV2Rolgrkzm+OhgVyCttkLSHLWCKg4yp6AeQHD1nSyvXKPljmFiA/GKtX5uIqIv1lfkE28FpM1QAyH3cFV+g3397OA2N4BfwAeIDM3AWs8zTJaAM/1BmrKNoHvH6ES4AA/BC5qKioqKioqKioqKjov1FLWyeS9cNQ+/SfTTk/8T3e6jTkOifDxX002/lcUz+yHWl0deMLyW2WtIq4mcgt6Jjb1J2m6QJJzsB0B24amuqIgcDZacWzpTazFq91UjBehPOz8xkFtENRTbV+9F1KMF6DVVV1Rg6aB1CdEEwMF8kncSaSUqmeqFZSV1yXwcQIHLfif9IY5CsJ2NGrRe5qO9/GMcqddLcpHGNUGTquAjCJ83uL8SsRmIwb08VYLY5JkNW6s3I3jdI4FtzjcrMCNtF8sproe0I0GrFJwDhZOfMMW7B9uKWZ17mwRdNEYPP2lbtE2JDZlmDYq5sYXDd0uprVq+OFtVomm+MALI3jqyNiJOFCW8csBoeOMTxDCyoh2NbvYpiT0xivM+WSFGxk5gqJcM6Zd+Un3Za6I3b+66tcgf68emJkbVsiyPxtB5Jm/FuEX8i4wvs9ganjJhnYtShuVjXoXRUzc1mdbn0SOMbs4dWxSHgXn7apltq0RZtFx1yGLTwArzGuO9peSWpbqqZQQzRjzHXs6Lpq0u9m/Zima0nFHMCbxKaY8ClGeNz5wU3XYD+96ItFvDQnhuvNvQUmtmlwW8/xKFkTzen22X3ZLbpeStueMS4TIv6OyCS1Ueu6Hdzut08tx1W0Nmc3IX7TiS14/KhHm6nETsEn66hgni33dr+PH0Z63DUtE2L8nfHFqJxi3ZF7/zzFhL/Js47f27/zO76GeDd+byDGz4sq2ukt7ZIceCHocpVh32G+MJBHYAftUgkFR2Dr9S24tBHwdgFbkvOzdbbLbHW7OiZGb5u3Jtqf3dJXF8F8hYmlebLzU6z5resbn6VjLgk1Mtu+shyfWTJZexBC50zHdn7V5j0qDKqWkDkjuXw/pKjor9IvNzQjLRIc8IUAAAAASUVORK5CYII="],"Brushed teeth":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAADq9vWStsxcoLXr8/Fdoqri8PFanbGcwtng8PCStMx8fX2RtcxjqcJZqMcAAP9anbKztbUA//+s7PMff39///+TuM4/f7+JZdz9AAAAGHRSTlMA+/v3Dw5fmPutLgJg/gkBZQQBBwMCpgQUkApMAAAD7ElEQVR42u2aiZaqMAyGgyRsVUaKet//TW8XXLBBgRS4C7/nWJ1RP7K0TVsAdu3aXET2+Rdp31z4T6FT61/HwFqc8o12r/ifxZcW45DP5qFsQ6C0e6c5bubl3rVy6gXyU5qewTSn1Pj8fEpP9hICP2eJV+lel8brUnRqlBuDTUP+HQNuoOzASQtonjNYAJxz4IfFC4LTEGxjXDpd0V3DWhb7dL/H24c6CpjIgYkGwY/upBHLmBa/NAOufnQnazHEAafns2/ygax+6U5XB8ZI4J4+dydcDjyiO5WoFgDTp+7UuhhHyK2R4CcIMQpYu7G6p9NHcAuV6U7yEGtd5+8hJnb8QNuZysxcKkYZPzSomnriPtU8uxPGirEe86H32SkGGKoRV2J6T8fNolncwLE4PFUcudSy1Y4X+OSS1wFVn2tUmWvhrg+eVU8rN7gOuIcboRr+QqRij6A5vKu4UfDDjZuc7tOhfLhEqA4FQ64qfK+p70mdWadLwUgc1yVYP8zYYPmYnKyftDShbxzXKCBD15Ezk1h5SlpJuFc4HoZ0DCoBE2U0nfgKxFbe0wJc8AYX5lEpdpZotBwMVzwOeNpGGblVWxvDYvg4+gz9U9VmHiWQxLj9Ggr2j7YCFmY1fhZLRudpTRLqfYYdUsZ526wnxUmdfBMDRmU8Lc2tr2DG1z7EktxSYywOyeQWd7LRMhvhauQ9jSJPwwywAnGIR7k6AFNtPf1LNhPPcLUzOE3rCOAy4/UBLJ6aMl8k88oSbp+DyK53RAO19nVyBlydil2l8w7uPC0sPlwtg2gKjbbqyy5EXb3xDvYbJfmF5DFGQ70Fk/GtaZEBK20NFs/FHRiYWqCogLNYuVErlQ0es8AuwrJeDNpHcQpY2Q1WE2J1la1NMZkIJrd3IA3xnw1OGLA0t2aBXVKr1cHduEU7eAdHB6PaCNx1ZDEYtgJvZHFXcn0B41bgDS3GbcDcvLiDd/DXrZdyMlh12xAygzHZBNwtnaa6+hwB/DfFOAZ4Vox38L8Pvuh8rQGkd0pMMTYERoKTPjjCahG7nczVwfe92w0sng5WlKergV+KvW7ptCj4wFm8Brg4Pi3GdS1Wj7PTZilwE5LtuSIuDW7YI8QGQ4vtZnU8cPnlNKwHjtmP7TEeq2Rp8LfjxRAM/w/4seujVgZ3aS2cnR63dUwAK+frS4w6YKLFEOF8r0nmWEzyU6dmnKvx9T6nOKtFyEYIw20f0dHADxGNOxGtoSbo5zX9CPfo5zmKCGantYY6n6Dz29dn26sVBfeeftIp739bsH1K6TRJ7xp7yZFJXEFUQ7LJ6nGi+gJbKWbv+RkvDbt2BfoNLjZFqAxkvFUAAAAASUVORK5CYII="],"Got dressed":["data:image/png;base64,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","data:image/png;base64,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"],"Choose outfit for tomorrow":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAACnxdtsj69qlqylx9mnxdtsjq59fn6et9b7+/3kvaB/f/9rj66mw9h///+prKzwx6kA//9gbqrkvaDrtKe/v38AAP94nsGqe3v7AAAAGHRSTlMA/f0ZJKKsAhYB+QJUWQID+AEGWBQEAf8bQsIlAAAE00lEQVR42u2b7ZajIAyGY8PnKLLabnv/d7qg1loFRMDunrPN/Jlq5THhJQS0AF/72tIk/J7ss9zb8n8pP0i9wXW0zX2cTP71so9xb/BjcD9Ps+zruWwt2lrfrgvozL6CBkHO6GuCemhW37Zci74OZ6UUSEpiuR7giipwefxjO1orNTLbuhi3A1BKVdYUwPWtj0d93UDT8bxSdpCXsRZINRuaA9dfE3C4AYsFQV9fIYBlkhRfcCtKhrDrK1jmzziO37iGzHkJ7JvDQzhX8iVEvX+BgOaZ4bbZcAM2blMympBGceuzFgx5PW24Rshb8I4ZdStqYpXO1UBtM8fB5gqq21Sfa2G5qeCKYtumJSsYuMnginIgSaN3ygnJ4IoKaBP8VatmjoNtoiPJ3CzwYfKCa69NB5urZSI3E2wu12ncvFAfiraJTVUQXEVq26RJVRUFVxDjs+yQVoXBMdGWhNCqONgWLjuGqzgXAu9qu+1UdQq4IjJYD9VQnQRW4ULMEelSHofrsPPAe/lLb0SdmzKnKk2KHTCIUzwWst4Dr68RScXe6hIKYre+W8VaQIrHchU4tQsG/nYJNSOsTQBrI+G3GU53++DFJD6U80lgMLXtK3Y0YpaQLZlXSfY2IAEshrFTv3qaxJQheoyRXUHUd0gCj0sYM+GAUFP2iKl/BpcNVkjHKjXK5hnBtIDDWiRqrc4locPyBbLBYNMGEXBgj0B61uVHQj0tnUelRC9Oi4FBp+6J5ILLbIF8wV/w/wmmpMxGaghsGIKINyM2VUkesgLgNFfu+WCiAY9bCY8lXo4bQ54NTuFeHg302WCWQsZ8sCEz1rBj1gD/O6qO8ncX/FSq+euXyjWf3hUvzcH+iKzD4ObZbRzaZX83vMfmXco1f0oRZUxV8qq0t4lroeq1zrDDtZRh/hBXDZmFEHWb6a3ZofXIws1QQ2DHwMFlgJfjAuNBsH3Q4jIz+6HPYQeY9XNv1JFU5cnU4qWtCPDiUJ2p6qeoH6wOUC4LHbDHqETIUjW9T3JhCE0E2B5j0z88Q9V266qZuE7IxUd+sLjHj513c2pom3EPwzE9mIRmyU0euBtyRONGuI82dlq5PC6I3T6X+xIIt5Ezt46XaLC9TdM/UX0cENewl9Pj5QDYnsgufewmUo/eyd53psE+Mm217gRitwkxUGVgqASJrHGFM2N2Mth2qB7DrouLtlN0HFgyGKLAULsMMAecYxlglvPmhOQYavk8MA813YBj4vgE2NbsoYDgWeCe1zysLn4K2Ea6LZJCDoLHSe0vgc1Cgp0CDsiWDRu2IV3ngdneOjQsgmRw5wVP7kj/reUM5IDH085OH+qMZDD3T4rPOEp/rDPAgVkAefd8ssI+Cp4Vy6Uv1ux+ApjdZ3CHeRswx8D42jX0C/AE8LL7UOIHwYvuC4QlA8wisqH3Wyw5Z2IXk4b9M0k62OOLWaTHTGHJHntLPYysCJPB7XNfITzt+FxueOqjP5MVG4e56gXH13Lm407GbZByj0QyTGzM1d69AyXWT0xUOlk7Xs9xvktUSxp8un3QiItbgeONDyk8y3pMdJg6H0Rt3zGW7i0FJTFxOG3fR6qodu24ut6ZqqDMc8DwTm/8wchXCfhqqc59PwTSm1V9+6mfDH3tH7A/DUtNrEitXpsAAAAASUVORK5CYII="],"Breakfast":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4QEBAODg4ODg4NDQ0ODg4ODg4ODg4UFBQREREQEBAQEBAQEBAQEBAoKCg/Pz8AAAAAAAAAAAAAAAAAAAAAAAAAAAA58GeFAAAAGHRSTlMA+f7Say6ujk0RMVFxkbIGBAAAAAAAAABTbxDSAAAFBklEQVR42u1ajbKjLAwtkJCA9t7v/Z/2I2Dlp9oqXevsjpnZnYtaj4Hk5Adut0suueSSS/4hIa0UnAFsA/AZuGiUup8BzEopPgt4OAPYGa3odpZxua+hAcxYYwCuVeY7H7ew+v5AdkFlXTlymHw8yIWCQSlfmleJBEppe5gla8rrykFlUymcv+pY35XJziRiDlNYVKyAXTXZx830bQgaVoYcljVbduDQo8g7Ghc3zmwWv+JPu7FuplMmH0uVD/Inebcp3z2EheVSZXPgZNt6kTOw5Ab6KPJqGJoq3xU/PyopoTCbrnJs+/sVYFsCu4as4DhgV60xN9Z08Bpnq/ZKV+xMwdmOCtHOlBwBpp5ZOMyPA3LtXo2Cx+Fecsklf9Z7NwVQd/uQxKzpEhX+jZ8lHSECaRGVZPqjvKTmW1lk+FnuZ1S/+E+BgQFghK0ycHj+49Svt0AoM99eYDoLuFtj9+EanwZsvgvs3BnADgJjWQLs/vK+JQKjE2EZ8ceuL+8CtpEM5/96gXe7IURIQzNbdgBLeQcdH6vvge4QIandQX1DR6+TitIereprWkJHjKgdyOquDoPt6IjUJOn7WhvBG3a7f9M36mV7hx8C37VS36mJmngkVe93gG1tkKC/tQkw1HPdQwUftHaKdtY9jLrSNmSgJLBtykRHbYaSC/bPNYJQ7pzthlC3gYZiD1xZdt1dJA+qSbsFfNigs0RFZSK0V7vzPVBzeAvrlNHtW/fwlH5mrLv9tzsJoYRqB4+IQiU4kE26vDcWTNDaENOeOOE9iz/qgPo8++F1GyiByaQSyGxsvvtgxSFjipO6tDZsNi9azgXesyaOKhdysMrGG63F8QT99gegCiumVVLcUR2wSW9881Bhxusf+SMmt5kTJjOjd+4jdojSwV5Vyqev2w7t7etqN+JawFvbOl907wC9uVfg7vJm90qRdJdfZcM804nezAsx84T1JO2x4yYKD6vvkG1Qh7QLGddVKbccX9Ud8lEm/aDaG3xPg8uuEA3a5+zFvFrg9ByaPb18tTiLLpr8rOU6x4khzIuF8tzvVn9esmxMrErFM8uaYE2XtCfGS2IyLvFGfgesJitWtdn69lDr2g2+uBuiW+DV6Sp/S7uSC25PBcTkzBTAIU6Y3zVP4ia5Wt+xQfbeD+xx4CCDk81U8uzLhTIx/fXzlWWjli+0zdbgOrXiSqNw1lrFuF7WhbRs1L4psifqXAueq8CU7QXqhH8ZWE5ulCDDHMiGff1TflQYEaV0oWVgbCoEAb3HOLaSXiAPYZHDQmMpHvNn8fTHa6tuEnMzUbVYdkd7hR8h2tnskn6JF5oKm+eUT+mePmkOvEU+g0uUOVZc63MCx7qjo+Rysj3mAtotxbC6si+PCNmOQpTz/JVLaJ8TkKHymypT4I7jDEWKw3XYaXmBqo6CqZSk/d2GAtiZgv7s06uqK80RqI5CdKz4Kk8mP6lcLXETZ3h/0c+F91e2TG3AKw/3cZNtebMbGHOT1MUUYTpU5yIh5VNfDsphTJMBq8Noe9uGseMnRAZ2KlsYORaWif8TzfFPupcG9lE2Gxo5XHA9/kR6bZtL6xd7YE83zd5WlvuZNvIeG3qPgSJpQ+h2129CJTCqGPecL/Rkrexd/lgikJI/DKyNPRaUW1HCGGCMQ2kvEMe6m6b7Nl3oaigVNCWLVnYGJKrlCZJh3erE6/DGJZdccslfJf8DEEEefDZIzhYAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEX61JHgqW3s8+vwzpH5/PnrrW7vyYrz7nnuyYn//wCzs2jytJv/f3/bpmt/f3/cpWvt9Ozp8Of/AAC/f3+/v78A/wAAAADvyYqqv4GEAAAAGHRSTlP0+PoXBgygA1sBAwsCXAKklVwBBAQBAP2ns+nDAAADS0lEQVR42u3Z65ajIAwA4NgQEVB7203f/0030KLY6lys6+zZE37MnLajn4QQYwf4hwYorLDCCiussMIKK6ywwgorrLDCCiussMIKK6ywwgor/L/CxpifgJO6Hz3AJtP9vnDP5nQ4nE7ndAn7wbK8h/s4mX3kDPNhGPvIOdRmhE9mP9jw+bDzlDN8+inY/Aw8nfIuizxsp1LmX7tWrlE+7zBlKEr1kNln3hFmia/Jk155MmNpHLb9+m2RM72Ktfj0BuJXG4G0tOeVobZRqscRWfvlDiT1AudV82WsYTJudfOB/NL6RHnVfPEGt+kA+ECe67lWujMDmuD/SrPn8J67xAi32YHstoddSD/TfBfcvwLLGamJCdRbXGAB0GwOyzSbmLxoLdcLE47ZZWVBtoQ9h7hloCbrlwINtQmOJQvIbAa3sqxwX0RsmyUYe8sNyHK87pSVsHEPN8IMsOBKoINE5Vbjy4ZeCWPIyxrYLEQa6oD+vvySCcFsAZuxXkjizEcaau4xp5288FvAQ6GCGmkeBuh9sb8BHW0C55k0HHB2ieUTlMQv5t9uCte8UKVrDuUlyXW8O2NvprDB+ZJFWNQVgOAv78E21srP4RhonJaw95KLuCPprT6BAZgmga7ZGmrfgP2lqyryn8IoDVgDZeBtKrNrYekiq6rqevoYlneJsHBJTKq6MrHhm4E+ClxN1ridgRtXZJa4v5HTFV9pHezT4RLrIY4piZ4LiEhYtAbyN/lAz5dV8JXShCVmNJSGYMwLLHvWjhOWHd3e3epI5FbAF3ZVhl3W0L3enaR+m+IyDHJ3P7CiYVfB97ZShsclDHKXn8IyxSL8cSf5R6RiXvpV8OP4ri1uO4hPHQg0bZla2A/HpWv2b8BV0UcDMk57rphwmN9JNZqqrWBZ5HHKFql5goucls67cN+Fj0yIcCt3FBRlyw+wdCHBlXC1Zjtd+nwK6i/23u2BLLK90ChD7LTax4OUvHDOMh3HRc5t37f2cZtW6yi3ifb+2CJsE+KpJH51vg7G4dECUpMXv5alruvSRm77NSXTlL/b8YmCy7u8ze+Nf3m9vttX93JGR/0otLkUucd1WDt8Vn4H7fw1ZpUz+j8JhRVWWGGF/134D9GOkfKQ1h8nAAAAAElFTkSuQmCC"],"Lunch":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4QEBAODg4ODg4ODg4NDQ0ODg4ODg4QEBAUFBQQEBAQEBAQEBAQEBAkJCQzMzMAAAAAAAAAAAAAAAAAAAAAAAAAAAB71fGnAAAAGHRSTlMA9/7MsZEwbkszEXFTtJ0HBQAAAAAAAAAYpxwxAAAE20lEQVR42u1Zi47rKAwdsMGGZu7u/3/t2uRFCKWkbaSrFZY6apMhBxv7+JGfnyFDhgwZMmTIkCFDhvxN4kDFlALzZfmEm4DRmrbcB0yNux4M3wbsW7fhRo25Dcz/P+CWqeOdwFPr9n1eDRYQEKEqKAFO9+CSNbYlxsItuFEVdnWR64nRPlbZuco1a1xsLEns+SmuNSc38vLY0PRp8/EpCy7E88UmYYoDPGRv5hNcXX8KWDaVzeRrrNwmY/CTcK1ZTDJTgx6irFG3MNb4DxSuhMXUdhy/3P5IZXER7rt4UJjW/7uocgyB/bJ52XT0HLInvNCErcXVMtdYhJ0ynvl100+QpZR+ApLfyLKpiCg8dflCxVIr7aWaaiZA/cNxJQcOwZfC8pGreptYf7J871c5KFZiQzBzVWWN/kL9hXFW+Ip0nrJEqBg3kZLnRHzGheUA1PxRrG9a6cEcb/fSl9IFxtyNsrTKoF6lwYKIz/ID6lbXXOGwFxjm0F9OOwoHuGPpaMg3Y0lMZvFQD1AnL2OmoNOnMOzsqGYWhwltxjkCP/oMDbWKnXPOelGqvwVMh5wTILmKPVgbXjnqW8BoDznHIybiOOztMjD1hJItaw3mc8lz0dTUY+kOgkP7/TN2Fl7TDJl2OL2jMViMryn1klfHHo3D+Yif1HHkQ028Zg4N/Zi+aRoJPRoLcA/LXMwR3wX+bpLwfcDi1toyYSkwX1WGwfm+foyZeoAffRpP/UkCOpzLd5v6UhzzF72a20+5J45fAZ/imDoe2VOZhRuYy/VwtbshSXDPId+RnYo19fO4XIH0RIp73d49bgHm1yonpv56IbCNfdERTb4SW1NR/L0DHH8OD45zy5JzfdrBxNkG/hGF5d/eB+ZlMOb8rq2CgdT++/B73YGQveOg8A/BJXgfWFFSAyiJxG9WhmltIHwMLmm8wpsZXhs3aSfeB9ZBjpunYBZ4adWwQrnafJKDXH2ED854ZQpPs6v4c6GQk0kUeH7gan89EY7vnXHql9O0QU0anD1R1uMU0gI/rYcv2L9PBnvt8jZVEdp0zkOHyhAHqhGtowVW06dxAfJljd02ej21ZU32FOC4tuzJ5nQtLc5M4Rb/qnVD+XLP+Yx6u8jp0E8ZvFVXa2b7w8v6xIGn5blvwb5pOMyZ0nCibD4aGqexzIakU5ql1vLoKvVXXstAMeASrUu3bJxx4Uu8AUt7vFrV71/zUgxKGLLlrO1UZfJh9LqvD2laso7kqDIcz4CpiCGGk8atGUjix3lOF+aJErYqkKe5kv5Uzji0yltOXIlpGpR5tX8GDNW5469GI/p2kVxEKm4NzkJFtGj86Ck+Y+JvXeumF8WELKaijsA/2u1QiojFYE8q+oU1kvzrN1D1FL+Mw5Y/CzCkbF9jrmX67deJqPpmPA9fdpdItQ5PaY67sV1KlABF55bmvnMZozeLtLj4MZNWHWG2wMwsVB1vIhFmQ90lUTzrU4/vvYp8bJJryZ2Uj3VkK25ycms/0ZyO18Gx8OzDYfE2b/u2v/DD7e8hAP1eWrndzw2Rvj2JMchBiqTMZffRtWByXrJV/PD8u7jkH2lLbhu6CxVsBRbAsafXuCP+2ktZX1avet7HkYIWeUR3vQbOofPJM7H/GTJkyJAhQ4YMGTJkyN8k/wGtoSIy3vU6QgAAAABJRU5ErkJggg==","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAADs7+m5XlHcklPw9PLj6+zn6+jfllPEY1azW1PakFKEsXLZkFLqeHB/f3+5XlB4rWz//wCzdTmdqmC4XVD/AAAA/wDpt6lmIlCRAAAAGHRSTlMA+/36D6BYFf0ZofReBwKhEwEEDmABAQbJgKhIAAAEJklEQVR42u2aiXKjMAyGVSIwJmAwR/L+b7qyzWGOmKO42+n4n50mcbr5kKwLpwBBQUFBQUFBQUFBQb9LeOmtO7j4UV65iF8fFSf+jEaIvxzyZ/YO+L9Z/BfBruD6QhCeI3tb4i/WLQGYYLIlWvdYulCiO4v9BVfsBPuq1wiJg5vQL3gqmggOboyC9iHx4W139SBgoh/QQwLvNIje4T9s8BAA5PHbRwDXDsPwdnze1x0UfHpVFHVRzN5P9nf4ArjroXVfcQvr55hM8Sepiah/+2R0dYrS9mVRAwtoga5FdFNs7cxiV2Y+DrwsozRNS3qqyK1+FRH8SKvDmZl4ikucSClN267m5fiq5OaDXOOlKZUXpk0OdWRA9JC2oMBRNCyYvRe4Uy3tV3h0f3k0gjhXC4LDRFZbvTfzzEL+ILjjEzclp3MT4tNaC+fARxOKQzvaGynH8lpFl73W+QB3gk8IMrOlVOIt2GulF4vrmXEKrRPLXtLx5QFczilLar/Lt4MbvgSvRKkNt0e1AB7tiTb57WwRZONpi5dbvAmOePF2tIhYgRK7Y1za4i0yB379pOAb4EiB3YcQVonG+8DGYneTOHskcdRi2GsS8clzgaMWe2gS7TGLT4APmXwojyPK4zPgIybj0QJyt8VHNpm2+H1/raZM2a/V58B4FLzraSH8TCBlmu4Y7GX06TpeqiZstJ1MnQew7NSIxbVKGj7MKJDOYlreb7GUS8dbF6Dx1BPlt10tX8vxA4AVOTNSqTXepRWcJr7S7HD9XTBd+ZxcQJE9JjEpJOgrsPD80CGmE/yCqpqRa2APWxkwyNVjluUT3jgBk8vgFzbPZ4Uvy89zLoE1d3hF6umS7aCdYPGqCPzCyZIF95EDyxZLD2Jrk7u3QieXXC2gqcjbwypbch+wuhS980jXw8Y74fhCcFX2I7PdOnh6Ewyg/ZDl7/enY0V3d1K8Stmsg7uBzAHOMgs8XU7OttHOfiyI/NQyqbWyzo4tmC6LzX6TnE6fegYsoMcqcCNGT+cjLGv4+LyYnrKGLcNtdVvh2uNq5GqTB09nk23W04dl/CoY2Ppw0bXHiJUFFrz/OJs2GW+D83yZdDsWL4MLVXT19spxj23wLLPyx6Z0eOG5dEId1Y1JKimYK4c2V1UlVXmYnM1jYRdq1mfnNpja1pra97PkbB6Tr5tmPKnDHsg2wTk0K1PV9lA/2wDjrKLFC/BLNLTF6pJnZAZ8EzyUqzxnuljXbPyf78U921t33I83bVSqifusRoeb7rQdXcqtxBzLOpOuW2F0H7Gq0kX/cD4HMLEKYEOUfQujqWzvS7756oe79td8JKGuV1AzzIyUY8fuX6uZ56Zv6KamOM56gvANg9nRfM38f1sozSl5wQbJn/yuUjbh70yCgoKCgoKCgoKCfqf+AfTUPI3Y+lQqAAAAAElFTkSuQmCC"],"Dinner":["data:image/png;base64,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","data:image/png;base64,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"],"Glass 1":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4QEBAODg4ODg4ODg4ODg4ODg4NDQ0UFBQQEBAQEBAQEBAQEBAoKCgQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADCampwAAAAGHRSTlMA+f6w0G5OkC4SMXNWkgavAAAAAAAAAABJKxIkAAAEW0lEQVR42u2b0ZajIAyGBRICaLvv/7YbUKu2nbb+ccab5mLm7NnRjwQSEohd95Wv3CSnQQKRey4UpC9HI2MvEsKC9Pey0C/CHA/Sk8OMchOCKCxCNFrBu9soAqeUbdhU9fSLPYVjeXhn7srA/dok9U8Neueqa9PDEUflvdPi2qUyBDcZPzCodfrXnqeds5aTLolQLe8CpHVqFiZw2DE0gw/Ak8r1wbBGslQy736O68TaVuZQyYDGnq2uKB4CO0pngNXUnkwxMAlkam6LmmGlSyRvAKs/9cDCLnKLYhB4DM4amOVzzROLTLG7jRtzJ27vmAI/x5iKRv+nFsj6PzEya8Cedit9Wn8KAPbSwgAtm+H4O+gIVjIMkcf9YbVBktSYFbzrEXcK+X5jXG1Uz2T8G+rneVHwfo2jvqcshlTN1PCLZk9SAarbyRAXF8w6zv3bRNFXxSc7T6z8OxFpC+Bhn1bwfndMUITfioYgYHMhMzhjYN3LxQZOuq8iEd4Mjhi4N4MLBh6O0Fj+bobsNrODdZXwKeAAOiTkhWshKL1V93cu2dzYOSijPxMcbd6EjTxbd4llR9+9NmwRRHOYgHpDMIKxgbPRn3oUXBdH0XR1kljSXjDkxlXjmlPT5mAnxvLxegke9ApZ0vJVGvn54QYM5olLk7g5VXeh/Cq406pLUrrNbC0VYhjz+g8KqoJHPh3y4/s1uf3oNCkFE/jpk7EVVC99nMezFxAsP06S1Mmn5yVkqqXUtBgKDOYfC+C28nQJdEv1mFOD3qo7TxkGX34OL7ODEwVuBePmRDGIwzMYeVnsZZ5189t60YVWRukKQcHqyK/3tciyKYxV+eX8EapRlwjydpZYZuGY7mqvHgQXU/JDeAJTB13OANccZECfzbg31RwEP8801QPBnwSWszRmQ54ZLTmqBWw6UIgngsMZ1mrgKx4D8AIo4Sl9MZV8CQ/Wtjif8GEnW5GLHytq/WO5xCGPghktjptc8fPM3ptqXIYduccTH1uJzB5OfKYIAu7m4k0HKAOssXjTkREeui42cFZ/Orbg2wHO2IPGY0F44OTNYKyz4ZMi5DfA9Uq0M4Ihd+ydESxg5BNbqH5Tm7+2lO0KB50r8sb7QfSwm2yBywQ2trOBVa41frTT8gECG6+OKhjR2FKVm0KX+bKsJj+AXyQ7uEd6SAyZyzqCMGQnKxgrkcV8Ewtet9sbGzBwNhXHt3ITmC1nByek6svWi9jpHcOfjPaIEjlZE58OPHau4GwlIy4Z7W7cwLvNZm+aacF6P5jt3jSWyKeAy5ngnSv0Kvauu7HjL+93wcEMrn0oO7+8qN3NB3wrMTYNk8T3QTDnOLVuugM+EmG/vsFT6Wvja26cNgf1Ip1Z6ucqNH+mIbk7gDxqsf0ARccw9YKG9Vcq9ZqTQrgcwW02nK8vt9emmz7fqWMD/izj1Qy2TuZJxW1zcagzkHI+HLoZQKlt1iUNsXVcF/1n95WvPMp/mloakRYBGA8AAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAB3vNro9vrx+/19xeTo9vpy3+l2uduCze3p9vp3vNpbra13vNqs6u+7u7t/f/9/f3+xsf8AAP8A//96weF8xOKBy+uBy+yoKyLsAAAAGHRSTlMA/v0K/F0HI/6rngNpCAMCAgMBAa9vaIliB1pwAAADH0lEQVR42u2bbZuqIBCGQV5Fqcx29///0zP4lrra5gzF2Wt5rr5E0u3ADDNIMZaVtSGxkH8XzYv1J83sNuJjZ2+8mkvsX0hDauFPYrRYlaBiqdBU3i0+CegSzVKliuc0DADRcNFZWhYHVfb9CFx4qQKlYLjAc0VBkMCSPY0byB4ZtwVRuLAWCK/65mMC6Vokcol2L5gjhUerhuDWXThiZ5cQyEMshgX5gKWgqTs6jtXYHzxt1OZ8jurN7G4XHcfiAnaWqnPN+VeoDa2GKSSTsHp54ro1Zb7djNu1D5/cV1lsOM3ieBxH8fB6tZoK5GALprZdZ0fRVutN8DvSRAYfXzSRgZzBGfxEpemR2ZhYdLETMi2eaKVPIdDgdBYnA6s04DNxK/H7wNR4QoO7sqt8UGH8tHChwUDWy83UTnW7k43PhK15a/woc10Vka8Eb+2an93VEMAtY7ebm+nmwrJfPWU1FMNXLLgyzsqV3EfdDfhPc10ywsMXrZ3kK1lrPwzzzeMYV6TNIrh0bfl3SWm6UNvdv4WtVENxpB0wkJ2Bmd7yst5O7RllpHfBQLYw08IMMQeLTDlxfPeQtTYUcrUHDmju25DBIMB75/WmEf34+psM06FbCplLvoe2zn3Vqw71FwQdh1DgMCSaABb74IC2HGZ7Ui1Dk7Whi+SmYq+xeBzyhe7tnL0WvHtDvE0FZhl8DOzSgM/M/DqwIdUfGfy8rKaCLc5gSE6kI69QdaEMdpri1A9KgVdbjAXTsjEF7Foq2CWyWGgpU4ChO08Ervhfs/h3gSXXRC4azDIYsXRJVBlAB5s/B9bJLLZJwMyYm00CRmXkDM7gV4GtM2QuEswyGKNaHi98YvwqVBwuBaAMiALWqcCpLL4cLn4igavDNUgGvw/swDGSgA2r0oB1JLBOBT5a4No4Q62FOfb8RUojYiSnbpIlXxzuPDgL6o48YxgMujKjtXH9Ge6g5bnX1ObClezKImk0oP6sB82Wb+mGts96dXmMDHW5XHwz/0I/Hex5c7/BxsOF0f+VAjQ9aeF+pm979b9x+jG468qysv4r/QMM7Dg0B1f9XQAAAABJRU5ErkJggg=="],"Hang up towel":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEXj2u/29frDs92zqNi2p8+3qNCxsLK1ps5/f3/i2e7dq+Z/f/z/f/+9fL0AAP97e7nn3fPCstz/AP+0av/FtOD//38AAAC3qNCeUjFOAAAAGHRSTlP5B/0VpdQDXwKhCQICAwEEXrABA3wCAP60jNdGAAAEcElEQVR42u3bbZObIBAAYNcVNEZNctfi//+nXTQqEpRFwc60x6frtTNPdl2WF9NM/aWR/cA/sGPIFls9sJWXwnLj59QwqvJVjONVHpeD4Ycq82Ucl7MDbr8MkttLYJAoehMWKC+B7wr79UAFV8BUWWs3L+h3l8BFbocMzT8NSxumuq7Tw3KsrRJNHgGSw0OmqZ7MhOdlh+nhTmgYzS5Cn0NeE3GfozJzLfA3JIa/cOxbaOX6SMhBcPtO8RruBXSJYVCid8EqOQxOOC8kJI/4nepu3UeqtBEDoDNi/YsqJSyn6Yv24iiwgpSp/p4DxPzsqhzWQBb49KocAE+7j7xoVCnsXMsuGTzt86xFYvwwSJ8rETzX9GdRH8l1ADw/WAesV+UqEdzOa6ELzkuQieB61pxwaK6PwfCZaoH3JhGMC4wfLoUclms2XM21JRx73GFxhCTwY9Jow/FepOxcB+022fAcpu4fLjgvHlUSGDwR932Sql7ah55NbjiobXJhuRQUzSY3HHSmOARvRNzXKilMByjhdIPOb+xnLMUScekOmP6KvwPKuJNpwqyTk11eVWS4mR+rnk3FBhyyUnBhMOF+a9AOCFJFTHNGiS04L79kVBiauZCF2oP5Z+WMOZnmehKwA+t83KOm+r5a/bZhWpW/485jYcByBxaqiQivLhK/tqdxSL9mwrOVF/swewfEgh/LXYu+8NipLf6qzIE7o2UQjLsu/YNHLNi8HBfog2mf20WCjV0lVa2Sfe/JdTx4qS0BO616HOX9EQuuVxGjB+bNKAYMqjYbxOaiGHYvkYXVloZLD0wrxSMKbJ5Y9Grsg3l3QBy4MmDnSdEOGbsmAtyY1eTtH+xV2Q9L64rYD7POb2FwLmoOzLmXYMDmI6aTIjBgoWTkiAtGUQ/lBe1ZuKrMAwsy+sfwAb0TKvMHbJ7QmDDjXsIPgwiPmLHbDI4Y/fD4Kh3PwcsN5vZNk60KQW5zMtXtuor39h9aJLIsx9upk7C1e/94cT2AYz2N4nCWxvMtcwXT3nXVP8cfi1+I9XhKBADZ8r6tEBbx+2w8ia8SyZxXsZhXimA/4gapIa5FqI+8Ms/Y+7wRlrQDmyZKUzeU22NfivBGjFZtVbpc7yjvNNSZ4W0gH5crlZQqwsh8B/LQW504dyDIf4dIEwmGJw4RYFj3qbxwZRlQAi47jigRf8CrK0MYx/Sn5y0bxo13QM7233+Uuf+IAHCjkc2Dl21PcdGpSbhhCvV5W4sRYQ0M7y/zT1h9kjFhquJHjeVrvD69w7Ix2XJjRfzeqAKWBawy/UwN66xK98y9JYb1/UtFq3tnNRc9h1LDG73KaSeHt+wrYF32tV1qF8HDFmRVatfBpHZG3FBdB49Lhi51uAHvTUzML3YDBHxfMfBrVYy4IT4MHDpBxDCwdSQ75JsvoLcXw8oEl8LvBXiw4S/ARN/gvHwE1k3idLYPwpmC/yBiXdX6CT8DzgvR5vEU6ZVVPWkAzbXzeDwmyVg98+f/O/3AycYfJeOCE2enU3kAAAAASUVORK5CYII="],"Tidy room":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4ODg4ODg4TExMODg4ODg4ODg4NDQ0QEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABt/F2AAAAGHRSTlMA79CzFJFxTS44T3b/l7/dAAAAAAAAAACgFMV/AAAEHElEQVR42u1a67qjKgwtCQmg7cz7v+0JWFtAUbTomR+sPdt+blsWl2Tl0nk8Ojo6Ojo6Ojo67ocjfpHAX8ydxKgUCFB+lRru4zWK9GfxAPcRk7LxzX2bnSxyuI/YqpjYKbrviDm60/cdMisXE6O6z5lsOg97E7FK93ZIdn7ahUocta3UmpzCdCLMgHXw72Oy1baVaRVCNHXNk6pVwUufaB/XykfmuAQ2NgBke2APtWOodMiF+3A0E1Z42NQs1mkQoqxIf01ItoCibT9h4nUaJLqVWQh898ACn3PQGuLZMtR8QfhMmJ+niCsDTdhgVE6LBRs9bfs8wvPkis2B9+oV0WJ1krg+mwg+xAvPUldu9Vew/w9iWiVm7xiWKQV/Z+PGxTNzbL5UWLF3L5VC7gHfITR9Nr1VPnKIWOeROfwVFNJobAzDBEHQrHgfpc+cIfLsB854Mq6U2P1RaNYTcQlhGrI4NiuDkQf6kFUPKbGmKO/NFV4RFofXtD6lDT9O1megPHG/zeXBNRbTGEaSnxnkgzh5mZ7vhzzfXgwAWzpuinEiM9VnZrn+c3KG28FlY1paQTEKs5kxvH8jDGFo3Ix9sGFAGktPK7Ln7Qzbbj4V4tKK981OPmxq649lrl48Y9j3NOttjbwJ0mSHQRRf8608fBHSCrzcPSpXvGYobrLA53NherN0lvAsp2o58crWSLqIwdAG+feGmS9vk/y8xmAjHy0dU0482GWu+EPdqKmU5O4ZV1juT30VXHf0HWJSZZmuXrRSoz5G7IW4QQ+GYcXGtogNnKgfCjXFIsyIZEYY/GV0H15+tIHYGLjNIBGcj1rzBgnL/EpG/4YEWa5/0dM727Z9jEqDaynGG4DG7SYJ3LYiOjXnfTzGJC4UiA8kSwcqmjhXWSfejnWnvSre7JyY7XQe4zXNUlMknlyIr2lkug1i886u9RXENlKG9TPGq4hpR6vhGmIXr3hVQC5asY5XDGyddR5TCWjfpZtujrSueFe9UaywoeSBjRTuHEJLKe6cSfHOvuqe46MOfz3QuayDUn9lTM7MKM80JHpecchDstVBqNIeb7nwaGhcuFbw4Q0CIlkVLULgTQKy2NirvoFJiQcDVF3V/qpcX6bgYrhUrsfVZzy14arL6XbEpWaNcfLjG2XWiJa6MxD99V03GUdeXchigXZ7AFl7sJVs7hP7NijLJXTric+C/BL8aGEI3C14P2fswwX/ZOFWKmRYcacSsX4Xt/B72SYVMh4lxiZfIuu5K1BNzNAmrZcylY8Q61Nfc63HQzxCzOrVrHoJS64lbvgfI6Zsa5d4kkzTsnADn8u5OuJRNSygQs9bV2z1SCPmX4n8GBFFunaJaVLWpoFp7rvv6JzvvTatGJlG0f5L8ouOjo6Ojo6Ojo5/CP8BJ5YgS/D+3KAAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAACGp7zg6Oi4xtqLsMjz9PLx2KGqqae3yNzo6uWJpri4xdm1mn59fX3Ep4iwoXPv7uX456its+q1mX3/f3+KprZxsbW8eXlnxrBpAAAAGHRSTlMA+/j9/Av5CiiqqGLqAv4bXBILnQJjCgMF2MQTAAAC/UlEQVR42u2ZDZeqIBCGB3NES0TN8v//0zuju21+gxJ27uGt07bR8uw7DCMgQFBQUFBQUFBQ0AnC1zvpm1v9yC8Xq+RXfiNdwQucePX8Z5gtV+eAk7dM+3ig4SvAFShfST2IdOJtLjcwBlczE85Yu3MrgVEVwdqqM5S4b4jZMo6qaWosTAFMs1ONwdUw1vUNLhaCW22cncnY8bvfFKLIBkzfRuMZuQjuuBdLRWBXChRMU1LCzZpL5BvUB6eaF7AWQo7TwgO4gbwo7tCeABbiJHC+BI6mep8900Z78HUMVphySZjohb1M26jcpAgHwTQh63Tm2ykS88KlYq6xBhdgwLLMhipL6p256UKjHXg+uTCL5kSRuDBgtjFDi3XbbHLhQs89uV5rtSmaQsAQvMKNuCCvtFqtCLSeLDuWe45KBeVya2YRbMXxNjZMXa+1RjaOlQKH4AOrZG+OZ9aW2coYb7Ue3UiWZckv3dK17NT/Cs+utjhY5LrV84jbJ//5lZ5Xenbij7sf11Uxtz7kOt6txwHTT+KKnYpjqvM7V3xyP7ZHy11mFRzjdqaVfbjlUewu0xIeLrhMfthtth1xe7LF+Drj9mTDca5dchn9OMHvL9nI89Mxl3Mblad5NCJfzRJaOAcbBfsDYLa8WbalOAWsoBbiLHAcnwKW8Sc0BGPb6uks/khWS/gCIUia100z3VZL10pHw3kvilyPgiDXFun7Vb7vZ3Q+2Zby4V70EQ3BtA/X4AWcDW7l3QutTgArcqxHG2Iv4Abud63AP3jp5NgDeGYOn+YYZJpF/DgK6o9lsizrXjIEhC8VFVKQ+iof8tC/mPZHAihRay6aBgc/Mi+EKESRu7DBtYIvT8XmXUO6HoucJIRGB3c2FYLg/sjGNjgXHRcaN2OnmUy12QxModGOuBRsc7CjQP8kDVk2BU+vWgctm4FpiLVLsDZ0LAxy0EYt0NBt9ojdPAZsXIKh2HZMljnMrgur6XFEA2dIae26y7aFoKCgoKCgoKCg/17/ADLpPmHVnDDOAAAAAElFTkSuQmCC"],"Laundry":["data:image/png;base64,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","data:image/png;base64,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"],"Put away clothes":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAODg4ODg4ODg4ODg4MDAwODg4ODg4TExMQEBAQEBAQEBAQEBAQEBAQEBAQEBAkJCR/f38AAAAAAAAAAAAAAAAAAAAAAADVbc82AAAAGHRSTlMA6syubzGRTxQsVHKVsNH/BwIAAAAAAAD5lc3LAAADzklEQVR42u2aC5PiIAyAJYRAH+rd//+zR6h1awstlGh395qZnXGV+hkgT7hcTjnllFN+pDikN4jWuAVG5QWUrAAosBtgrbQ0mLHbKntwZ42wWIIMjcHI7xyrDgKjgvYQcJujsTpqqr8H2M0l4Xb4k8eA2Gibs8YjGDV40QuJWAYOI+E5IvzP7+AOsDd7iHgSUHeaPWOAXQ6EB6bP8DvlYAdKo10KgernK3iFHluzHOuV3qUx/Y0MMFrNNfYA+hP7sn4cWqSxVl1iBG3/lkFI6V1gzAVDYui7wc03BF/LHcgJPsGlu/oYcAtHgbfzmqmvrgbjGMgaBe6TYGebMY5spjWi4BL5ZWB3DLgdEjLzYbDPT2DIwFbR4mA7JIDDn81L9iTAvmoCCsbUrlfJop4r6Ks6NzYbYMWBCYP9DJObuND01MiCOdV303Q0vcyy4Hk4xLTKsuBnePr6IfvBVADWY/H05Uo+ozFqmnUGEjVHhgNxRbvaXYqnWgY8e5ZA7QYXrfHCnaQ9yDvB3owzHEgS3M9MJBvMzlo7oejkMsEWkW5rrjpncwEX7A0FH0y0Vh9PdvNmQM7VmMK4VmkbOgIbYATvpTW6zObLmjn5cc3YKvQad5saa+tEKokBbDPBqLRUR2AKbjbBfkMLgk0+2KaDQw14e1fjXR0D9mk1HQA2xKktfRxshx6r6u2lxo7j5rQCJk7mLXI50QlUErm7mhPL4Cr5hdJVvjpQ/Nfk2DFP88OSOJ9PJyAZ4CEeQxiH4ZvSYB2m+aV8o0qw//k81XA16bBoWcXpT2ooXT9l51xDVwNtMiyyEYXgNa+l4oaVA8acfrXladaLt5tQtRqZ+jgGJi6IMR6bIbbHZApz0/tpTsV9TnJhvgYilYTr2Ij4EIePcdrJsczwWg8n2a4Y3K+DuTblbkv6JJs/94ZlZDUemy3jmT9A6iD9xbCqwd6nKE3o09kOl9Lh411Cny5O05JacKM3A+BzRfxyyIEpZrwpLwmTKwvV4JITd5jU7ZV9LkeKLnXgnQ6E7jpbYw7RYmBUkKvya5leCzZ+cxFmiCX9UrVW+2pbchWnlQwSFpYuMubAvL0b4egUIkGYzvYxrcjxYTbV1rhffCbxH4LdZ8F4w2ck+ih4coyr2kPAWHK7qQCcuqsyPcatPz+mGBgFwUdpLLrGEmBHbwaX5FzSa0xNrOiNgkkObBI39m6waJSb0JuFyO2+PXbspzpR+CznlSv/W3Tsns1lH7cNZ6IirRsu026xwWMxWngvM3YNMx5mwkjnkrc47XkF9pRTTjnlh8s/QUEqel90LOUAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAADBoIDJqtC+n363mXC+fX3Bn4HFp8yuqfPGqM7dqeD6+vq0rbR6enrKmWnAn3+7d7v/eP9/f///AP/AoH7AoIB/AAC/n3/RXq0tAAAAGHRSTlMA/vz1BgRTTAilEQEGAgldAwICAeeiAmCdspmMAAABcUlEQVR42u3a3W7CMAyGYac/JLETmo6x3f+drrCJtRC0whJ30r5Xogfl4MG0CQJBhBBCCCGE9BMh6Zb1Km7uZKzvRuqMOQ7vw6zdTmHeuDeZjn3tmXvamfaanU5Uv8o9Dbfztua1I4WJM3ALGDBgwIABAwYMGDBgwIABAwYMGPDGcGSWLeDzj5CiDwsFax0lZTg64maKyYkmHIhsc84SsRocAznffOXDqqFLwONl3MvQUQOej3sZmjUm5uYmrj/xyL7JZDnVhcfl5Z3NLLHuxIGsz2RPt1wleAycUuJw5wV9Pinl4Ze1O2lhOJGzP+cdubLwtHibVbk7m8mTcMgt3odu7yfhFPxauBE5FIPj+oFPu1g5WOIjcDwUfKu3usbTvsTWf6+a2XGxmrwtfFev3j/u7iC/2Lk4OOdOj+VxXggsFT+P8RUGMGDA/xsmHbi9zphtJjYKfzKiXigD7zX+w0bU7Rd19Kah6syGEEII/cU+AMTDG8PsBRVMAAAAAElFTkSuQmCC"],"Food preparation":["data:image/png;base64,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","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAADgxKG3ytDE2N74+Pim0dLYzp22ydDew5+tsbG1yc59fX3ktqO7vPfcwp9////3938A////AAC4uHH/f3///wB0ubkAAP9RZQQBAAAAGHRSTlMA/Pr+AQ8PoZkDXwIUBWkCAgEBAwIBAwEuW7+cAAAC2ElEQVR42u2Zja6jIBCFBxlAkGvt777/my6ogFZ6m6xgm82ctLGxjZ9nwGGYApBIJBKJRCKRSCQSiUQikUgkEqmiLpePYAd0b7s9j138pONJjaWwnbsS+qvdtrYxHhA2H3fKOZUtY23/fElEZUBPsB8TTxtThowg2azWuU9fCFC8MT7GiKLhagyx1opzc9b7J5W1LWOJ3OEKzJU7ONeGN42HnUE0Tsv7+0dJWHAd2Uo8BDyAZSu16Zo1wYiSPakfbgeA7TrQo254rw7uYGOYMQvX6uABe5YhIy7AWAOMNsNlEjDrWBQDX6HPgheOHe6EM9jfAugSYJmZWuMTJROYC5dT0NO4gbMW4y1UAjOp7wmsfOA9zaVPZ9moxp/TVcDW5ZUYas8xzSiHVuNRYB3wPMiPKawONB1G9Hgj42jXG+NpaLfiDVYCX2RIqIbnwKayY7/8Zy0LgXvB/W8JxE+vjGVn+LG72IIcuA+OfTWm+Ja7v/wY7n2Oqxdl0eOJvH+AXyzHjMH9vvyFXpHLcL2jzTLR2lUku+5HJa4qxPXza2N4W1gLFe0WGN/ZkH0K9qLYm/XHnZjAzm4hv37zsA72nKbX0lMimYqCYrKwKKxtNpR6fpxFgXJ6VeHGBCbzQ5jAp6JbxdsAYV7J/C9OTZlV6XkXE2pNe8ODwRBG+FjwNTo+GBxXx/7gMY7g9uvAoQQSiMeC55TJCz/ICYzyRf4IjiuBXebK5cRQX38AHOprBT8ELlPlHgvGwbLPgOFjYPml4EcoreuBbQ6MMVUXBi+aXX1ocR0CXmxWs6tENfCqX50Fh1R9OPgLQo3/xRi/A3eQmj8Cuzpg/HVy+dpHHxnq1BOoBWYy8y/aEY4XnSYCVwbbN2DzKceFwbG91+rs42TqLBJgU5WZTUyhBcIbUXa36MmtV7bX5HepIIzxr7JdH0jtOnzzfWmuu/JVXqV8vflF7STKc0mk1/oLK58etX40bhYAAAAASUVORK5CYII="],"Dog walk":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAAAMDAwMDAwMDAwMDAwMDAwMDAwMDAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABbR6wNAAAAGHRSTlMA/bHRcTCOUAAAAAAAAAAAAAAAAAAAAAAAoS0sAAACHklEQVR42u1Y2XLDIAw0EoL//+NyBAwycae1RGZa7UPGIRkvWp1wHAaDwWAwGAwGg8FgMPwlgOvwG2kdwyZazFwhP4X0gLus9o31ZTvWnexwLsyqv7TXtxeZ7pAWIRlNmrzh8v60k7QKyjZH5yJbokaoysz8Wy3GThwUA2slfiINNbf1DKZFUvvi50IMah5ebSY7ujwELZNX7+2xlXelZfLa4GQtUC1hwHJcTGlc1ZMWX+7N1iR6Q3gjQjxUiRcxfToVyq60iP21LefPOPQKUiHGFW+xFetvWsSOZbXjSSUltffE5p3pWzYSwugFGeLIxik/fO3DzyuY3SFHnORD4Ea2GasHGo29I4oQv6QcqmBrBSmJqPKE3p/6NCJWIAcjAp8Cms50CCrd6u6s9fUZz6HESxD3l8CQmtnjtecPgpwyXOeiXx1QfNPXj/FWfN4tm4LveTsueRRXPWmuIdGNxYwe89J0JJlTZGAqaU13pfxhM5gNyZvyIdRkpvsB9OGg4S7MFYHFIggkMH3HHOjSP1CicrjbBXQsb7jqT5hh6kt4VT//JUbygE7wCNHcCG9FwPE+QPLkAuyOYXE8wUIO8ZBHvGdWvmQxZmP+B8wOPX2AGRWq1e0JdZCYvN93cboq1h9i3nlXzNoIbIsw+O5iQgfz+AobM3qgUrzFuyOOW2lP4ritfLAzmcDZ7KcHSDgMBoPBYDAYDAaDwWAwPMYXPHAFgrWVSAMAAAAASUVORK5CYII=","data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAMAAAAOusbgAAAASFBMVEUAAADE16IAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABOzuylAAAAGHRSTlMA/wAAAAAAAAAAAAAAAAAAAAAAAAAAAADkxGeJAAAAzUlEQVR42u3Xyw7CMAxEUc///zQQSONERWLjSVHvWSE2IzsPpxEAAAAAAOC/6WlPqvzRSnblalduD5Y7tyUrDKWf5Tp6rpPgV5/tufqs745gx/bWdYLbfzFabtxaY5kLq/7S6DhKtxacfrkqjmOFVTwmT3P7MruCo+emQ+XY1ktudfB0WyhtZuNw9g4oTalzn4uXuO3h6b4cxZv6u94hxWPifWrzAbK9+5ZRaMxdz7LroZsn0QVe9jf7kLnFF2PxkwMAAAAAAAAAAAC/ewBcHAJegl1I3gAAAABJRU5ErkJggg=="],"Feed Myra":["data:image/png;base64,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","data:image/png;base64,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"]};
  function managedTileGraphic(value){
    if(value==='Dog walk'){
      return '<svg class="managed-picture" viewBox="0 0 32 32" fill="none" stroke="#171717" stroke-width=".65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="managed-fill" style="--managed-colour:#c6a080" d="M5 13c3-2 8-2 12-1l3-4 3-3 4 1 1 3 3 1-1 2-5 1-3 6-1 4 2 6h-2l-4-7-1-3-4-1-3 5-2 6H5l2-7 1-4-4-2-2-4 1-2Z"/><path class="managed-fill" style="--managed-colour:#98785f" d="M23 5l3 1-1 5-3-2Z"/><path class="managed-fill" style="--managed-colour:#9dbfd0" d="M20 14l4 1-1 2-4-1Z"/><path d="M26 8h.2M28 11h2M5 14C1 14 1 20 3 23M20 16C16 4 10 2 5 4M5 4c-4-2-3-4 0-3 2 1 2 2 0 3M9 22l-1 6M19 22l1 6"/></svg>';
    }
    if(value==='Organise something nonessential'){
      return '<svg class="managed-picture" viewBox="0 0 32 32" fill="none" stroke="#171717" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="managed-fill" style="--managed-colour:#e6d8bd" d="M3 5h20v24H3Z"/><path class="managed-fill" style="--managed-colour:#b1c5db" d="M3 5h20v6H3Z"/><path d="M8 2v6m10-6v6M7 15h3m3 0h5M7 19h3m3 0h5M7 23h3m3 0h5"/><path class="managed-fill" style="--managed-colour:#eacb88" d="m25 14 2 4 5 .7-3.5 3.4.8 4.9-4.3-2.3-4.4 2.3.9-4.9-3.5-3.4 5-.7Z"/></svg>';
    }
    if(value==='Errands'){
      return '<svg class="managed-picture" viewBox="0 0 32 32" fill="none" stroke="#171717" stroke-width=".8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="managed-fill" style="--managed-colour:#d7b58d" d="M3 15h15l2 14H1z"/><path d="M7 16v-4a3.5 3.5 0 0 1 7 0v4M4 26h13"/><path class="managed-fill" style="--managed-colour:#a7c5d7" d="M24 2a6 6 0 0 0-6 6c0 4 6 9 6 9s6-5 6-9a6 6 0 0 0-6-6Z"/><path d="M24 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z M23 20c4 0 6 2 5 4s-4 2-6 2"/></svg>';
    }
    if(value==='Social connection'){
      return '<svg class="managed-picture" viewBox="0 0 32 32" fill="none" stroke="#171717" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="managed-fill" style="--managed-colour:#e2b89d" d="M9 8a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM24 8a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"/><path class="managed-fill" style="--managed-colour:#a5c2d5" d="M4 24v-5a4 4 0 0 1 8 0v5h4v3H8l-2 3H3v-6Z"/><path class="managed-fill" style="--managed-colour:#c6b1d4" d="M28 24v-5a4 4 0 0 0-8 0v5h-4v3h8l2 3h3v-6Z"/><path class="managed-fill" style="--managed-colour:#d6bb9b" d="M12 20h8v2h-8Z"/><path class="managed-fill" style="--managed-colour:#e4f0f3" d="M10 2h12v5h-5l-3 3V7h-4Z"/><path d="M13 4.5h6M6.5 11.5h.1m3 0h.1M22 11.5h.1m3 0h.1M7.5 13q1.5 1 3 0m11 0q1.5 1 3 0M14 22v7m4-7v7M3 30h26M5 17q3-2 6 0m10 0q3-2 6 0"/></svg>';
    }
    if(value==='Communication'){
      return '<svg class="managed-picture" viewBox="0 0 24 24" fill="none" stroke="#171717" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="managed-fill" style="--managed-colour:#d8b29a" d="M7 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 22v-5a5 5 0 0 1 10 0v5Z"/><path class="managed-fill" style="--managed-colour:#a8c8dc" d="M13 2h9v9h-5l-4 3z"/><path d="M15 5h5m-5 3h4M4 16v6m6-6v6M6 6h.1m2 0h.1M6 8q1 1 2 0"/></svg>';
    }
    if(value==='Sheet change'||value==='Admin'){
      const shapes=value==='Sheet change'?[
        ['M2 9h2v12H2z M20 15h2v6h-2z','#b79979'],
        ['M4 14h16v5H4z','#b0c5d0'],
        ['M5 10h6v4H5z','#f1ece3'],
        ['M10 2h9l3 3v6l-3 1-3-2-3 1-3-2z','#91b4d1'],
        ['M10 2l3 3h9M13 5v5M16 10l3-2M5 17h14M5 19h14M3 10v9','#f6f6f4']
      ]:[
        ['M2 6h11v16H2z','#f5e9d5'],
        ['M5 4h5v4H5z','#a9bbc9'],
        ['M14 3h8v12h-8z','#e1eef4'],
        ['M15 17l5-5 2 2-5 5-3 1z','#d3a06d'],
        ['M4 12l.5 .5 1-1M7 12h4M4 15l.5 .5 1-1M7 15h4M4 18l.5 .5 1-1M7 18h4M16 6h4m-4 3h4m-4 3h3M15 17l2 2','#ffffff']
      ];
      return '<svg class="managed-picture" viewBox="0 0 24 24" fill="none" stroke="#171717" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shapes.map((s,i)=>'<path '+(i===shapes.length-1?'':'class="managed-fill" style="--managed-colour:'+s[1]+'" ')+'d="'+s[0]+'"/>').join('')+'</svg>';
    }
    const ref=managedReferenceArt[value==='Cleaning and tidying'?'Tidy room':value]||(/^Glass [1-4]$/.test(value)?managedReferenceArt['Glass 1']:null);
    if(ref)return '<span class="managed-picture" aria-hidden="true"><img class="managed-art-fill" src="'+ref[1]+'" alt=""><img class="managed-art-line" src="'+ref[0]+'" alt=""></span>';
    const key=managedTileMeta(value)[2],p=managedTileIllustrations[key]||managedTileIllustrations.general,colour=managedTileColours[key]||managedTileColours.general;
    return '<svg class="managed-picture" style="--managed-colour:'+colour+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="managed-fill" fill-rule="evenodd" d="'+p[0]+'"/><path d="'+p[1]+'"/></svg>';
  }
  const workerActivityLabels=[...workerTaskLabels,'Eat','Drink',...workerOutingLabels.filter(label=>!['Social','Work'].includes(label))];
  // Keep the stored task key shared with the worker form.
  const dayTaskLabel=value=>value==='Self-care'?'Shower/get dressed':value==='Professional participation'?'Work':value;
  // Match older entries without changing the saved values until this switch is edited.
  const activityKey=v=>v==='Ate'||v==='Eating'?'Eat':v==='Drank'||v==='Drinking'?'Drink':v==='Attended an appointment'?'Appointment':v;
  const hasActivity=(values,value)=>(values||[]).some(item=>activityKey(item)===value);
  function managedStatus(choices,value){
    const managed=hasActivity(choices.activities,value),unmanaged=hasActivity(choices.unmanaged,value);
    return managed&&!unmanaged?2:unmanaged&&!managed?0:1;
  }
  function dayAppointmentSelected(d){return d.appointment===true||managedStatus(d.choices||{},'Appointment')===2;}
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
      priorities:['Emails, replies and messages','NDIS admin','Food preparation','Groceries','Cleaning and tidying','Laundry','Professional participation','Organising an appointment','Self care','Getting out']};
    if(key==='tomorrow'||key==='tomorrowHelp')return [...new Set(selected)];
    const primary=mirrored[key]||compactChoices[key]||choiceLists[key]||[];
    return [...new Set([...primary,...selected])];
  }
  const approachChoices=["Wait until I bring it up, or write for the next person.","Mention it, expect hesitation.","Ask if I feel up to it and set a timer.","Bring enthusiasm and support.","Offer to actively help me."];
  const anxietyLabels=['Not recorded','Not anxious','Mild','Moderate','High','Overwhelming'];
  function sliderPosition(d,key,fallback,min,max){const v=d.sliderPositions?.[key];return Number.isFinite(v)&&v>=min&&v<=max?v:fallback;}
  function rememberSlider(d,key,value,min,max){if(Number.isFinite(value)&&value>=min&&value<=max){(d.sliderPositions||(d.sliderPositions={}))[key]=value;}else if(d.sliderPositions){delete d.sliderPositions[key];if(!Object.keys(d.sliderPositions).length)delete d.sliderPositions;}}
  function parsePayload(value,prefix){try{if(typeof value!=='string'||!value.startsWith(prefix))return null;const parsed=JSON.parse(value.slice(prefix.length));return parsed&&typeof parsed==='object'?parsed:null;}catch{return null;}}
  function asDaily(row){
    const d=parsePayload(row?.outcome,dailyPrefix);
    if(!d||row.kind!=='evidence'||d.date!==row.record_date||!d.ratings||!d.choices||!d.notes||!d.share)return null;
    if(Object.hasOwn(d,'handoverEdit')){
      if(!Object.hasOwn(d,'handoverOverride'))d.handoverOverride=restoredHandoverEdit(d);
      delete d.handoverEdit;
    }
    return {...d,id:row.id};
  }
  function dayEntries(records=rows){return records.map(asDaily).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date));}
  function blankDay(date){return {id:crypto.randomUUID(),date,prioritiesUnderTomorrow:true,ratings:{},choices:{},notes:{},share:{},supportHours:null,appointment:false,effect:'',anxiety:0,approach:''};}
  function dayDraftFor(date,records=rows,id){
    const matches=records.filter(r=>r.record_date===date).map(asDaily).filter(Boolean);
    return matches.find(d=>d.id===id)||matches[0]||blankDay(date);
  }
  function isSavedDay(d){return rows.some(r=>r.id===d.id&&r.record_date===d.date);}
  // Derive carry over without writing to a future note or its email.
  const checklistHistory=new WeakMap(),checklistInputs=new WeakMap();
  function checklistKey(text){return String(text||'').trim().replace(/\s+/g,' ').toLowerCase();}
  function setChecklistItem(d,text,state){
    const key=checklistKey(text);
    if(!key||!['open','done','removed'].includes(state))return;
    const previous=editedChecklistBlock(d);
    const items=Array.isArray(d.dayChecklist)?d.dayChecklist:[];
    const index=items.findIndex(item=>checklistKey(item?.text)===key);
    const item={text:text.trim(),state,changedAt:new Date().toISOString()};
    if(Array.isArray(d.checklistOmit)){
      d.checklistOmit=d.checklistOmit.filter(k=>k!==key);
      if(!d.checklistOmit.length)delete d.checklistOmit;
    }
    d.dayChecklist=items.slice();
    if(index<0)d.dayChecklist.push(item);
    else d.dayChecklist[index]=item;
    refreshEditedChecklist(d,previous);
  }
  // These two fields describe tomorrow. Never parse the edited email or
  // copy private checklist text back into those shared fields.
  function checklistLineText(line){return line.trim().replace(/^(?:[•*-]|\d+[.)])\s+/,'');}
  function plannedChecklistTasks(day){
    const selected=Array.isArray(day.choices?.priorities)?day.choices.priorities:[];
    const lines=specificTaskLines(day.notes?.priorities).map(checklistLineText);
    const plan=new Map();
    for(const text of [...selected.map(dayTaskLabel),...lines]){
      if(typeof text!=='string')continue;
      const key=checklistKey(text);
      if(key&&!plan.has(key))plan.set(key,{text:text.trim(),done:false});
    }
    return plan;
  }
  function nextChecklist(tasks,day){
    const next=plannedChecklistTasks(day);
    const omitted=new Set(Array.isArray(day.checklistOmit)?day.checklistOmit:[]);
    for(const item of tasks){
      const key=checklistKey(item.text);
      if(!item.done&&!next.has(key)&&!omitted.has(key))next.set(key,item);
    }
    return next;
  }
  function dayChecklistItems(d,records=rows){
    return globalThis.SupportChecklistModel.derive(d,records,sharedTaskEvents);
  }
  // Refresh checkoffs made by workers without replacing an unsaved My Day draft.
  let checklistRefreshInProgress=false;
  async function refreshSharedChecklist(){
    if(checklistRefreshInProgress||!allowed||!loaded||view!=='personal'||recordsTab!=='day'||!dailyDraft||dailyDraft.date!==today())return;
    const ticket=version,draft=dailyDraft;checklistRefreshInProgress=true;
    try{
      const result=await rpc('DayList');
      if(ticket!==version||view!=='personal'||dailyDraft!==draft)return;
      sharedTaskEvents=Array.isArray(result.checklistEvents)?result.checklistEvents:[];
      const list=document.querySelector('#personal-space [data-check-items]');
      if(!list||list.contains(document.activeElement))return;
      const tasks=dayChecklistItems(draft);const markup=checklistRows(tasks);
      if(list.innerHTML!==markup)list.innerHTML=markup;
      const tomorrow=document.querySelector('#personal-space [data-check-tomorrow]');
      if(tomorrow&&document.activeElement!==tomorrow){tomorrow.value=checklistTomorrow(tasks,draft);tomorrow.rows=Math.min(12,Math.max(3,tomorrow.value.split('\n').length+1));}
    }catch{}finally{checklistRefreshInProgress=false;}
  }
  setInterval(refreshSharedChecklist,30000);
  window.addEventListener('focus',refreshSharedChecklist);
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
      [add('Support person',n.supportPerson),supportHoursValue(d.supportHours)!==null?add('Support hours',supportHoursValue(d.supportHours)+' hrs'):'',add('Support helped with',supportAnswers(c).map(dayTaskLabel).join(', ')),add('What support enabled',n.support),add('What support helped maintain for me',n.maintained),add('Highest level of assistance',d.assistance),add('Assistance details',n.assistance),list('Goal category','goals'),add('Goal details',n.goals),...(dayAppointmentSelected(d)?[add('Appointment',n.appointment||d.appointmentEvent?.title),add('Appointment type',d.appointmentType),add('Effectiveness',effects[d.effect]),list('What changed','appointmentChanges'),add('Outcome',n.appointmentOutcome)]:[])].filter(Boolean).join('\n'),
      [list('Things I managed','activities'),list('Things I could not manage','unmanaged'),add('Other things I could not manage',n.unmanaged),...(d.prioritiesUnderTomorrow?[]:priorities)].filter(Boolean).join('\n'),
      [list('Appreciation','appreciation'),list('Observation','observations'),add(supportReflectionLabel,supportReflection(n)),list('Pace for tomorrow','pace'),...(d.prioritiesUnderTomorrow?priorities:[]),list('Tomorrow','tomorrow'),list('Support tomorrow','tomorrowHelp'),add('Tomorrow details',n.tomorrow)].filter(Boolean).join('\n')
    ];
  }
  const extraDayGroups=['mood','medication','risks'];
  const extraMedicationOptions=['No','Needed but did not take','Needed and took'];
  const medicationGroups={medicationDaytime:['None','Once','Twice or more'],medicationSleep:['None','Took at a reasonable time','Took late','Not enough']};
  const extraRiskOptions=["Physical injury","Not eating or drinking enough","Feeling distressed and existential dread","Isolating myself or not going out","Pain getting worse","Difficulty communicating","Not showering or looking after myself","Unhelpful hyperfixating"];
  const legacyRiskOptions=["Feeling distressed or experiencing existential dread","Feeling distressed or sensitive","Inadequate food or fluid intake","Emotional distress or sensitivity","Social isolation or reduced outings","Worsening pain","Communication difficulty","Difficulty with showering or self-care","Not eating or drinking enough","Social isolation or not going out","Not showering or looking after myself",'Social isolation','Falls or physical injury','Not eating or drinking enough','Medication management','Emotional distress','Shutdown or overwhelm','Self harm or suicidal thoughts','Difficulty keeping myself safe','Other'];
  const worryReasonOptions=[
    'Pain or physical discomfort','Fatigue or poor sleep','Sensory overload','Difficulty communicating or being understood',
    'Difficulty starting or finishing tasks','Feeling overwhelmed','Changes to my routine or uncertainty',
    'Too many demands','Not enough support','Something that happened today','Upcoming appointments or commitments','Not sure'
  ];
  function recordedWorryReasons(e){
    return Array.isArray(e?.worryReasons)?[...new Set(e.worryReasons.filter(v=>worryReasonOptions.includes(v)))]:[];
  }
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
  function prefillDayAppointment(d,calendar){
    if(!d?.notes||!dayAppointmentSelected(d)||Object.prototype.hasOwnProperty.call(d.notes,'appointment')||d.appointmentEvent?.title)return false;
    const items=dayCalendarAppointments(d.date,calendar),titles=[...new Set(items.map(item=>item.title))];
    if(!titles.length)return false;
    const title=titles.join(', ');if(title.length>160)return false;
    d.notes.appointment=title;
    const types=[...new Set(titles.map(appointmentTypeFor).filter(Boolean))];
    if(!d.appointmentType&&types.length===1&&titles.every(t=>appointmentTypeFor(t)===types[0]))d.appointmentType=types[0];
    return true;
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
      risks:[line('My worries',recordedRiskOptions(e).join(', ')),line('Reasons for my worries',recordedWorryReasons(e).join(', ')),line('Reason details',n.risks)].filter(Boolean).join('\n')
    };
  }
  function extraDayMarkup(d,part='all'){
    const e=d.extraDay||{},n=e.notes||{},m=moodSelection(e.mood),v=m||{angle:180,radius:50,darkness:15};
    const notes=(key,label)=>{const value=String(n[key]||''),id='extra-'+key,open=typeof dayTextOpen!=='undefined'&&dayTextOpen.has(id);return '<details class="records-day-text" data-day-text="'+id+'" '+(open?'open':'')+'><summary><span>'+safe(label)+'</span><span class="records-note-filled">'+(value.trim()?'Has note':'')+'</span></summary><div><textarea aria-label="'+safe(label)+'" data-extra-note="'+key+'" maxlength="500" rows="2">'+safe(value)+'</textarea></div></details>';};
    const mood='<section class="day-extra day-mood-section"><h3>Today&#39;s shade of blue</h3><div class="day-mood-layout"><canvas class="day-mood-wheel" width="220" height="220" tabindex="0" aria-label="Blue mood colour wheel. Tap or use arrow keys to choose a shade." data-mood-wheel></canvas><div class="day-mood-controls"><div class="day-mood-actions"><span class="day-mood-swatch" data-mood-swatch style="background:'+(m?moodColor(m):'transparent')+'"></span> <span data-mood-status>'+(m?'Shade selected':'Not recorded')+'</span><button type="button" class="personal-action" data-mood-clear>Clear</button></div></div></div></section>';
    const medication=
      '<section class="day-extra"><h3>Additional medication</h3>'+Object.entries(medicationGroups).map(([group,options])=>'<fieldset class="records-choice"><legend>'+(group==='medicationDaytime'?'Daytime':'Last night')+'</legend><div class="personal-chips">'+options.map(value=>'<button type="button" class="personal-chip" data-extra-medication="'+safe(value)+'" data-extra-medication-group="'+group+'" aria-pressed="'+(e[group]===value)+'">'+safe(value)+'</button>').join('')+'</div></fieldset>').join('')+(extraMedicationOptions.includes(e.medication)?'<p class="personal-meta">Previous answer. '+safe(e.medication)+'</p>':'')+notes('medication','Medication details')+'</section>';
    const selectedReasons=recordedWorryReasons(e);
    const reasons='<fieldset class="records-choice"><legend>Reasons for my worries</legend><div class="day-extra-risk">'+
      worryReasonOptions.map(value=>'<label><input type="checkbox" data-worry-reason="'+safe(value)+'" '+(selectedReasons.includes(value)?'checked':'')+'>'+safe(value)+'</label>').join('')+
      '</div></fieldset>';
    const worries='<section class="day-extra"><h3>My worries</h3><div class="day-extra-risk">'+[...new Set([...extraRiskOptions,...recordedRiskOptions(e)])].map(value=>'<label><input type="checkbox" data-extra-risk="'+safe(value)+'" '+(Array.isArray(e.risks)&&e.risks.includes(value)?'checked':'')+'>'+safe(value)+'</label>').join('')+'</div>'+reasons+notes('risks','Anything specific about the reasons')+'</section>';
    return part==='mood'?mood:part==='medication'?medication:part==='worries'?worries:part==='rest'?medication+worries:mood+medication+worries;
  }
function handoverSentences(mood,pace,priority,approach,anxiety){
 const feeling=['','harder to manage than usual','a bit harder to manage than usual','about the same as usual','a bit easier to manage than usual','easier to manage than usual'][mood];
 const tomorrow=['','a slower pace','their usual pace','a faster pace'][pace];
 const task=['','replying to emails and messages','NDIS admin','preparing food','groceries','cleaning and tidying','professional participation','organising an appointment','laundry','self care','getting out'][priority];
 const clauses=[];
 if(feeling)clauses.push('recorded that their mood was '+feeling);
 if(tomorrow)clauses.push('flagged '+tomorrow+' as potentially needed');
 if(pace===4)clauses.push('suggested deciding on the pace on the day');
 const lines=clauses.length?['Georgia '+clauses.join(' and ')+'.']:[];
 if(task){
   const start=lines.length?'They also':'Georgia';
   const wording=['',' and suggested maybe not mentioning it, just being aware of it and writing it down for the next person',' and suggested bringing it up, but said they might hesitate',' and suggested asking if they feel up to it and setting a timer',' and would appreciate some enthusiasm and support',' and suggested offering to actively help them'][approach]||'';
   lines.push(start+(anxiety>=4?' reluctantly':anxiety>=2?' tentatively':'')+' listed '+task+' as something they’ve been putting off'+wording+'.');
 }
 return lines;
}

function automaticHandoverLines(d){
  if(!d?.ratings||!d.choices)return [];
  const index = (options, value) => options.indexOf(value) + 1;
  return handoverSentences(
    index(['Harder','A bit harder','Usual','A bit easier','Easier'], d.ratings.regulation),
    index(['A slower pace','My usual pace','A faster pace','Decide on the day'], d.choices.pace?.[0]),
    index(['Emails, replies and messages','NDIS admin','Food preparation','Groceries','Cleaning and tidying','Professional participation','Organising an appointment','Laundry','Self care','Getting out'], d.choices.priorities?.[0]),
    index(["Don't mention it, write for the next person.","Mention it, expect hesitation.","Ask if I feel up to it and set a timer.","Bring enthusiasm and support.","Offer to actively help me."], d.approach==='Wait until I bring it up, or write for the next person.'||d.approach==='Wait until I bring it up.'?"Don't mention it, write for the next person.":d.approach),
    Number.isInteger(d.anxiety) && d.anxiety <= 5 ? d.anxiety : 0
  );
}

  function handoverAchievement(d){
    // Only report recorded activities, never inferred or unrecorded tasks.
    const labels={
      'Get up':'Got up','Shower':'Showered','Showered':'Showered','Brush teeth':'Brushed teeth','Brushed teeth':'Brushed teeth',
      'Get dressed':'Got dressed','Got dressed':'Got dressed','Choose outfit for tomorrow':'Chose outfit for tomorrow',
      'Breakfast':'Had breakfast','Lunch':'Had lunch','Dinner':'Had dinner','Glass 1':'Glass 1','Glass 2':'Glass 2','Glass 3':'Glass 3','Glass 4':'Glass 4',
      'Hang up towel':'Hung up towel','Cleaning and tidying':'Cleaning and tidying','Laundry':'Laundry','Put away clothes':'Put away clothes',
      'Food preparation':'Food preparation','Sheet change':'Changed sheets','Changed sheets':'Changed sheets','Admin':'Admin',
      'Feed Myra':'Fed Myra','Dog walk':'Dog walk','Organise something nonessential':'Organised something nonessential','Social connection':'Social connection',
      'Myra Care':'Myra Care','Communication':'Communication','Socialising':'Socialised','Socialised':'Socialised',
      'Professional participation':'Work','Self-care':'Self-care','Eat':'Ate','Ate':'Ate','Eating':'Ate','Drink':'Drank','Drank':'Drank','Drinking':'Drank',
      'Errands':'Errands','Groceries':'Groceries','Appointment':'Attended an appointment','Attended an appointment':'Attended an appointment',
      'Domestic chores':'Domestic chores','Dishes':'Dishes','Cooked or prepared food':'Cooked or prepared food',
      'Replied to messages':'Replied to messages','Worked':'Worked','Work':'Work','Writing':'Writing',
      'Went outside':'Went outside','Rested':'Rested','Creative activity':'Creative activity','Read':'Read','Spent time with Myra':'Spent time with Myra'
    };
    const listed=key=>Array.isArray(d.choices?.[key])?d.choices[key].filter(v=>typeof v==='string'&&Object.hasOwn(labels,v)).map(v=>labels[v]):[];
    const excluded=new Set(listed('unmanaged'));
    const value=[...new Set(listed('activities'))].filter(v=>!excluded.has(v)).join(', ');
    if(!value)return null;
    const hours=supportHoursValue(d.supportHours);
    const heading=hours===0?'What I achieved without any support':hours===null?'What I achieved':'What support enabled';
    return {heading,value};
  }
  function achievementHandoverBlock(d,includeSupported=false){
    const item=handoverAchievement(d);
    return item&&(includeSupported||item.heading!=='What support enabled')?item.heading+':\n'+item.value:'';
  }
  function removeSupportedAchievement(d){
    if(typeof d.handoverOverride!=='string')return;
    // Only remove the structured achievement section, not other written notes.
    const item=handoverAchievement(d);
    const exact=item?.heading==='What support enabled'?achievementHandoverBlock(d,true):'';
    if(exact){
      const at=d.handoverOverride.indexOf(exact),end=at+exact.length;
      if(at>=0&&(at===0||d.handoverOverride[at-1]==='\n')&&(end===d.handoverOverride.length||d.handoverOverride[end]==='\n')){
        d.handoverOverride=(d.handoverOverride.slice(0,at)+d.handoverOverride.slice(end)).replace(/\n{3,}/g,'\n\n').trim();
      }
    }
    d.handoverOverride=d.handoverOverride.replace(/(^|\n)What support enabled:[ \t]*\r?\n[^\n]*(?=\n|$)/g,'$1').replace(/\n{3,}/g,'\n\n').trim();
  }
  function specificTaskLines(value){
    return typeof value==='string'?value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean):[];
  }
  function specificTaskSentence(value,hasTask,hasContext,quoted=false,legacy=false){
    if(typeof value!=='string'||!value.trim())return '';
    const lines=specificTaskLines(value);
    if(!legacy&&lines.length>1)return 'Other things to do:\n'+lines.map(line=>/^(?:[•*-]|\d+[.)])\s+/.test(line)?line:'• '+line).join('\n');
    const text=value.trim().replace(/\s+/g,' ');
    return (hasTask?'They also specified ':hasContext?'They specified ':'Georgia specified ')+
      (quoted?'“'+text+'”':text)+' as '+(hasTask?'another thing to do.':'something to do.');
  }
  function puttingOffSentence(line){return /as something they’ve been putting off/.test(line);}
  function specificTaskDetail(d){
    return Array.isArray(d.handoverTextFields)&&d.handoverTextFields.includes('notes.priorities')?
      d.notes?.priorities||'':'';
  }
  function handoverFieldsWithoutPerson(d){
    return (Array.isArray(d.handoverTextFields)?d.handoverTextFields:[]).filter(path=>path!=='notes.supportPerson');
  }
  function removeSupportPersonParagraph(body){
    return body.split('\n\n').filter(part=>!/^Support person(?:\n|:\s*)[^\n]+$/i.test(part.trim())).join('\n\n').trim();
  }
  function updateSpecificTaskText(d,previous,next){
    if(typeof d.handoverOverride!=='string')return;
    // Only replace the exact generated phrases. Keep user-written paragraphs.
    if(typeof previous==='string'&&previous.trim()){
      replaceHandoverBlock(d,handoverNoteBlock('notes.priorities',previous),'');
      for(const [hasTask,hasContext,quoted] of [[true,true,true],[false,true,true],[false,false,true],[true,true,false],[false,true,false],[false,false,false]]){
        for(const legacy of [false,true]){
          const sentence=specificTaskSentence(previous,hasTask,hasContext,quoted,legacy);
          if(!sentence)continue;
          if(d.handoverOverride.includes(' '+sentence))d.handoverOverride=d.handoverOverride.replace(' '+sentence,'');
          else replaceHandoverBlock(d,sentence,'');
        }
      }
    }
    if(typeof next!=='string'||!next.trim())return;
    const parts=d.handoverOverride.trim()?d.handoverOverride.trim().split('\n\n'):[];
    const index=parts.findIndex(puttingOffSentence);
    const sentence=specificTaskSentence(next,index>=0,parts.length>0);
    if(index>=0&&specificTaskLines(next).length>1)parts.splice(index+1,0,sentence);
    else if(index>=0){
      const generated=automaticHandoverLines(d).find(puttingOffSentence);
      if(generated&&parts[index].includes(generated))parts[index]=parts[index].replace(generated,generated+' '+sentence);
      else parts[index]=parts[index].trimEnd()+' '+sentence;
    }else parts.push(sentence);
    d.handoverOverride=parts.join('\n\n');
  }
  function writtenFeelingBlock(value){
    return typeof value==='string'&&value.trim()?'Georgia wrote, “'+value.trim()+'”':'';
  }
  function formatWrittenFeeling(d){
    if(typeof d.handoverOverride!=='string')return;
    const value=d.notes?.wellbeing,legacy=handoverNoteBlock('notes.wellbeing',value);
    if(legacy){
      for(const old of [legacy,legacy.replace('How I feel\n','How I feel:\n')]){
        const at=d.handoverOverride.indexOf(old),end=at+old.length;
        if(at>=0&&(at===0||d.handoverOverride[at-1]==='\n')&&(end===d.handoverOverride.length||d.handoverOverride[end]==='\n')){
          d.handoverOverride=d.handoverOverride.slice(0,at)+writtenFeelingBlock(value)+d.handoverOverride.slice(end);
          return;
        }
      }
    }
    // A previously edited version may differ from the saved answer. Keep its
    // actual first paragraph instead of substituting the saved text.
    d.handoverOverride=d.handoverOverride.replace(/(^|\n)How I feel:?\r?\n([^\n]+)(?=\n|$)/g,
      (_,prefix,text)=>prefix+writtenFeelingBlock(text));
  }
  const handoverRedRatings=[
    ['regulation','Emotional regulation','Harder'],['sleep','Sleep','Poor'],
    ['fatigue','Fatigue','More'],['pain','Pain','More']
  ];
  const redRatingLabel=([key,label,value])=>['fatigue','pain'].includes(key)?label:label+': '+value;
  function removeRedMore(text){
    return String(text).replace(/(^|\n)(Fatigue|Pain): More(?=\r?\n|$)/g,'$1$2');
  }
  function redRatingBlock(d){
    return handoverRedRatings.filter(([key,,value])=>d.ratings?.[key]===value)
      .map(redRatingLabel).join('\n');
  }
  function handoverPanelText(line){
    const red=new Set(handoverRedRatings.map(redRatingLabel));
    return removeRedMore(line).split('\n').map(part=>/^Pace: /.test(part)?'<span class="mail-subheading">Pace:</span> '+safe(part.slice(6)):part.trim()==='Other things to do:'?'<span class="mail-subheading">'+safe(part)+'</span>':red.has(part.trim())?
      '<span class="mail-red-rating">'+safe(part)+'</span>':safe(part)).join('\n');
  }
  function handoverPanelMarkup(lines,swatch){
    const written=[];
    let mood='';
    const remaining=lines.map(String).join('\n\n').replace(/(^|\n\n)(Georgia wrote, “[^]*?”)(?=\n\n|$)/g,(_,prefix,quote)=>{written.push(quote.replace(/^Georgia wrote, /,''));return '';}).replace(/(^|\n\n)(?:Georgia recorded that )?(their mood was (?:a bit harder to manage than usual|harder to manage than usual|about the same as usual|a bit easier to manage than usual|easier to manage than usual))(?: and (flagged (?:a slower pace|their usual pace|a faster pace) as potentially needed|suggested deciding on the pace on the day))?\.(?=\s|$)/i,(_,prefix,feeling,pace)=>{mood=feeling[0].toLowerCase()+feeling.slice(1)+'.';return pace?prefix+'They '+pace+'.': '';}).trim();
    const paragraphs=written.length||mood?(remaining?[remaining]:[]):lines;
    const pieces=paragraphs.join('\n\n').split(/\n\n+/).filter(Boolean);
    const tomorrowAt=pieces.findIndex(s=>/^(?:Tomorrow\s*:?(?:\n|$)|Other things to do:|Pace:|(?:(?:They|Georgia)(?: also)?)(?: reluctantly| tentatively)? listed\b|(?:They(?: also)?|Georgia) specified\b|(?:They|Georgia) (?:flagged\b|suggested deciding\b))/i.test(s.trim()));
    const isRed=s=>removeRedMore(s).split(/\r\n?|\n/).every(part=>/^(?:Emotional regulation: Harder|Sleep: Poor|Fatigue|Pain)$/.test(part.trim()));
    const tomorrow=tomorrowAt<0?[]:pieces.slice(tomorrowAt).filter(s=>!isRed(s)).map(s=>s.replace(/^Tomorrow\s*:?(?:\n|$)/i,'').trim().replace(/^They also reluctantly\b/,'Georgia also reluctantly')).filter(Boolean);
    const paceText=s=>s.replace(/^(?:They|Georgia) flagged (a slower pace|their usual pace|a faster pace) as potentially needed\.$/i,(_,value)=>'Pace: '+value[0].toUpperCase()+value.slice(1)).replace(/^(?:They|Georgia) suggested deciding on the pace on the day\.$/i,'Pace: Decide on the day');
    for(let i=0;i<tomorrow.length;i++)tomorrow[i]=paceText(tomorrow[i]);
    tomorrow.sort((a,b)=>Number(/^Pace: /i.test(b))-Number(/^Pace: /i.test(a)));
    const today=tomorrowAt<0?paragraphs:pieces.slice(0,tomorrowAt).concat(pieces.slice(tomorrowAt).filter(isRed));
    const render=parts=>parts.map(line=>'<p>'+handoverPanelText(line)+'</p>').join('');
    return (mood?'<p class="mail-mood"><strong>Georgia recorded that '+safe(mood)+'</strong></p>':'<div class="mail-panel-title">Georgia recorded</div>')+swatch+written.map(quote=>'<p class="mail-personal-quote">'+safe(quote)+'</p>').join('')+
      render(today)+(tomorrow.length?'<div class="mail-tomorrow-title">Tomorrow</div>'+render(tomorrow):'');
  }
  // Only the daily handover gets the full plan. Older days, the linked notes
  // and the Sunday email keep their original sharing rules.
  function usesTomorrowList(d){return d.date>='2026-12-14';}
  function tomorrowHandoverBlock(d){
    if(!usesTomorrowList(d))return '';
    const tasks=dayChecklistItems(d,typeof rows==='undefined'?[]:rows);
    // Save my day also commits text still in the Add task input.
    const pending=checklistInputs.get(d)?.trim();
    if(pending&&!tasks.some(item=>checklistKey(item.text)===checklistKey(pending))){
      tasks.push({text:pending,done:false});
    }
    const plan=checklistTomorrow(tasks,d);
    if(!plan)return '';
    const items=plan.split('\n');
    let block='Tomorrow\n'+items.map(text=>'• '+text).join('\n');
    // The approach was recorded for priority one, not for carried tasks.
    if(d.approach||d.anxiety>=2){
      const advice=automaticHandoverLines(d).find(puttingOffSentence);
      if(advice)block+='\n\n'+advice.replace(/ listed .+? as something they’ve been putting off/,
        ' listed '+(items.length===1?'this task':'the first task')+' as something they’ve been putting off');
    }
    return block;
  }
  function editedChecklistBlock(d){
    return typeof d.handoverOverride==='string'&&d.handoverOverride?tomorrowHandoverBlock(d):'';
  }
  function refreshEditedChecklist(d,previous){
    // Follow changes only while the whole generated block is still present.
    // Never put back items that were edited out of the email.
    if(previous)replaceExistingHandoverBlock(d,previous,tomorrowHandoverBlock(d));
  }
  function generatedEditableText(d,plan='',quoteFeeling=true,includeSupported=false,includeRed=true,quoteSpecific=false,redLast=true,legacyFormat=false){
    const lines=automaticHandoverLines(d);
    const detail=specificTaskDetail(d),index=lines.findIndex(puttingOffSentence);
    const sentence=specificTaskSentence(detail,index>=0,lines.length>0,quoteSpecific,legacyFormat);
    if(plan){
      if(index>=0)lines.splice(index,1);
      lines.push(plan);
    }else if(sentence){
      if(!legacyFormat&&index>=0&&specificTaskLines(detail).length>1)lines.splice(index+1,0,sentence);
      else if(index>=0)lines[index]+=' '+sentence;
      else lines.push(sentence);
    }
    const fields=handoverFieldsWithoutPerson(d).filter(path=>path!=='notes.priorities'&&(legacyFormat||path!=='extraDay.notes.risks'));
    const notes=handoverNoteBlocks({...d,handoverTextFields:fields}).map(block=>{
      if(quoteFeeling&&block.startsWith('How I feel\n'))return writtenFeelingBlock(block.slice('How I feel\n'.length));
      if(!legacyFormat&&block.startsWith('Medication details\n'))return writtenFeelingBlock(block.slice('Medication details\n'.length));
      return block;
    });
    const red=includeRed?redRatingBlock(d):'';
    return [...lines,redLast?'':red,...notes,legacyFormat?worryHandoverBlock(d):'',achievementHandoverBlock(d,includeSupported),redLast?red:''].filter(Boolean).join('\n\n');
  }
  function editableHandoverText(d){
    return Object.hasOwn(d,'handoverOverride')?handoverDraftText(d):generatedEditableText(d,tomorrowHandoverBlock(d));
  }
  function dayForHandoverSave(d){
    const record={...d,handoverActivitiesVersion:1,handoverWordingVersion:1,handoverFeelingVersion:2,handoverSupportedActivitiesVersion:1,handoverRedRatingVersion:2,handoverSpecificTaskVersion:2,handoverDraftFormatVersion:1};
    if(Array.isArray(record.handoverTextFields))record.handoverTextFields=handoverFieldsWithoutPerson(record);
    delete record.handoverAutomaticAchievement;
    delete record.handoverAutomaticText;
    delete record.handoverAutomaticList;
    removeWorryHandover(record);
    // Save the precise editor wording through the existing saved email field.
    if(!Object.hasOwn(record,'handoverOverride')){
      const plan=tomorrowHandoverBlock(record);
      const wording=generatedEditableText(record,plan);
      if(wording!==handoverDraftText(record)){
        record.handoverOverride=wording;
        record.handoverAutomaticText=true;
        if(plan)record.handoverAutomaticList=true;
      }
    }
    return record;
  }
  function prepareAchievementDraft(d){
    if(d.handoverAutomaticAchievement===true||d.handoverAutomaticText===true){
      const {handoverOverride:original,...automatic}=d;
      const previous=[handoverDraftText(automatic),achievementHandoverBlock(automatic,true)].filter(Boolean).join('\n\n');
      const variants=[[false,true,false],[true,true,false],[true,false,false],[true,false,true]];
      if(typeof original==='string'&&(original===previous||d.handoverAutomaticList===true||
        variants.some(args=>[true,false].some(quoteSpecific=>[true,false].some(redLast=>[true,false].some(legacyFormat=>removeRedMore(original)===generatedEditableText(automatic,'',...args,quoteSpecific,redLast,legacyFormat)))))))delete d.handoverOverride;
      delete d.handoverAutomaticAchievement;
      delete d.handoverAutomaticText;
      delete d.handoverAutomaticList;
    }
    if(d.handoverWordingVersion!==1){
      if(typeof d.handoverOverride==='string'){
        d.handoverOverride=removeSupportPersonParagraph(d.handoverOverride);
        const detail=typeof d.notes?.priorities==='string'?d.notes.priorities:'',block=handoverNoteBlock('notes.priorities',detail);
        if(block&&('\n\n'+d.handoverOverride+'\n\n').includes('\n\n'+block+'\n\n')){
          updateSpecificTaskText(d,detail,detail);
        }
      }
      if(Array.isArray(d.handoverTextFields))d.handoverTextFields=handoverFieldsWithoutPerson(d);
      d.handoverWordingVersion=1;
    }
    if(d.handoverSpecificTaskVersion!==2){
      const detail=d.notes?.priorities;
      if(typeof d.handoverOverride==='string'&&typeof detail==='string'&&detail.trim()){
        const multiple=specificTaskLines(detail).length>1;
        for(const [hasTask,hasContext] of [[true,true],[false,true],[false,false]]){
          const plain=specificTaskSentence(detail,hasTask,hasContext,false);
          const legacyPlain=specificTaskSentence(detail,hasTask,hasContext,false,true);
          const quoted=specificTaskSentence(detail,hasTask,hasContext,true,true);
          for(const old of new Set([quoted,quoted.replace(/[“”]/g,'"'),legacyPlain])){
            if(old===plain)continue;
            if(multiple&&d.handoverOverride.includes(' '+old))d.handoverOverride=d.handoverOverride.replace(' '+old,'\n\n'+plain);
            else if(multiple)replaceExistingHandoverBlock(d,old,plain);
            else d.handoverOverride=d.handoverOverride.replaceAll(old,plain);
          }
        }
      }
      d.handoverSpecificTaskVersion=2;
    }
    if(d.handoverFeelingVersion!==2){formatWrittenFeeling(d);d.handoverFeelingVersion=2;}
    if(d.handoverDraftFormatVersion!==1){
      const medication=d.extraDay?.notes?.medication;
      replaceExistingHandoverBlock(d,handoverNoteBlock('extraDay.notes.medication',medication),writtenFeelingBlock(medication));
      removeWorryHandover(d);
      d.handoverDraftFormatVersion=1;
    }
    if(d.handoverSupportedActivitiesVersion!==1){removeSupportedAchievement(d);d.handoverSupportedActivitiesVersion=1;}
    if(d.handoverRedRatingVersion!==2){
      const block=redRatingBlock(d);
      if(typeof d.handoverOverride==='string'){
        d.handoverOverride=removeRedMore(d.handoverOverride);
        if(d.handoverRedRatingVersion!==1&&block&&d.handoverOverride.trim()&&!d.handoverOverride.includes(block)){
          replaceHandoverBlock(d,'',block);
        }
      }
      d.handoverRedRatingVersion=2;
    }
    if(d.handoverActivitiesVersion===1)return;
    d.handoverActivitiesVersion=1;
    const block=achievementHandoverBlock(d);
    if(block&&typeof d.handoverOverride==='string'&&d.handoverOverride.trim()&&
        !/(?:^|\n)(?:What I achieved(?: without any support)?|What support enabled):?\s*(?:\n|$)/i.test(d.handoverOverride)){
      replaceHandoverBlock(d,'',block);
    }
  }
  function worryHandoverBlock(d){
    const reasons=recordedWorryReasons(d.extraDay);
    if(!reasons.length)return '';
    const worries=[...new Set(recordedRiskOptions(d.extraDay).filter(v=>extraRiskOptions.includes(v)))];
    return (worries.length?'My worries: '+worries.join(', ')+'\n':'')+'Reasons for my worries: '+reasons.join(', ');
  }
  function replaceExistingHandoverBlock(d,previous,next){
    if(typeof d.handoverOverride==='string'&&previous&&('\n\n'+d.handoverOverride+'\n\n').includes('\n\n'+previous+'\n\n'))
      replaceHandoverBlock(d,previous,next);
  }
  function removeWorryHandover(d){
    replaceExistingHandoverBlock(d,worryHandoverBlock(d),'');
    replaceExistingHandoverBlock(d,handoverNoteBlock('extraDay.notes.risks',d.extraDay?.notes?.risks),'');
    // A stale generated block may refer to an earlier selection. Remove only
    // complete labelled blocks consisting of known options, not custom prose.
    if(typeof d.handoverOverride==='string'){
      const risks=new Set([...extraRiskOptions,...recordedRiskOptions(d.extraDay)]),reasons=new Set(worryReasonOptions);
      d.handoverOverride=d.handoverOverride.split('\n\n').filter(part=>{
        const lines=part.trim().split(/\r?\n/);
        return !lines.every(line=>{
          const m=line.match(/^(My worries|Reasons for my worries): (.+)$/);
          if(!m)return false;
          const options=m[1]==='My worries'?risks:reasons;
          return m[2].split(', ').every(value=>options.has(value));
        });
      }).join('\n\n');
    }
  }
  function automaticHandoverText(d,includeWorries=true){
    return [...automaticHandoverLines(d),...handoverNoteBlocks(d),includeWorries?worryHandoverBlock(d):''].filter(Boolean).join('\n\n');
  }
  function restoredHandoverEdit(d){
    const edit=d.handoverEdit;
    if(!Array.isArray(edit)||edit.length!==3)return '';
    const [prefix,suffix,insert]=edit,base=automaticHandoverText(d,d.handoverWorriesVersion===1);
    if(!Number.isSafeInteger(prefix)||prefix<0||!Number.isSafeInteger(suffix)||suffix<0||
        prefix+suffix>base.length||typeof insert!=='string'||prefix+insert.length+suffix>8000)return '';
    return base.slice(0,prefix)+insert+base.slice(base.length-suffix);
  }
  function editedHandoverLines(d){
    const custom=Object.hasOwn(d,'handoverOverride');
    const body=custom?(typeof d.handoverOverride==='string'&&d.handoverOverride.length<=8000?d.handoverOverride:''):
      Object.hasOwn(d,'handoverEdit')?restoredHandoverEdit(d):automaticHandoverText(d);
    const text=body.trim();
    if(!text)return [];
    const split=text.indexOf('\n\n');
    return split<0?[text]:[text.slice(0,split),text.slice(split+2)];
  }
  function handoverDraftText(d){return editedHandoverLines(d).join('\n\n');}
  function sharedDay(d,target){
    const included=daySections(d).filter((value,i)=>value&&d.share?.[i]?.[target]===true);
    if(target==='handover'&&d.notes?.handover?.trim())included.push(d.notes.handover.trim());
    return included.join('\n\n');
  }
  const privateDayNoteLabels={
    supportPerson:'Support person',wellbeing:'How I feel',appointment:'Appointment or practitioner',
    appointmentOutcome:'Appointment changes',unmanaged:'Anything I could not manage',
    support:'What support enabled',maintained:'What support helped maintain for me',assistance:'Assistance details',
    appreciation:'What I appreciated',observation:supportReflectionLabel,goals:'Goal details',
    outcome:'What happened with my goal or support?',priorities:'Tasks I am putting off',
    tomorrow:'Previous notes for tomorrow',handover:'Previous handover note'
  };
  const privateExtraNoteLabels={mood:'Mood notes',medication:'Medication details',risks:'Reasons for my worries'};
  function handoverNoteBlock(path,value){
    if(typeof path!=='string'||typeof value!=='string'||!value.trim())return '';
    const extra=path.startsWith('extraDay.notes.');
    if(!extra&&!path.startsWith('notes.'))return '';
    const key=path.slice(extra?'extraDay.notes.'.length:'notes.'.length);
    const labels=extra?privateExtraNoteLabels:privateDayNoteLabels;
    // Preserve the original email labels so older saved character-based edits still restore.
    const label=path==='notes.support'?'Something support made possible':
      path==='extraDay.notes.risks'?'Worries, what happened and what helped':labels[key];
    return Object.hasOwn(labels,key)?label+'\n'+value.trim():'';
  }
  function handoverNoteBlocks(d){
    const blocks=[];
    if(!Array.isArray(d.handoverTextFields))return blocks;
    for(const path of new Set(d.handoverTextFields)){
      if(typeof path!=='string')continue;
      const extra=path.startsWith('extraDay.notes.');
      const notes=extra?d.extraDay?.notes:d.notes;
      const key=path.slice(extra?'extraDay.notes.'.length:'notes.'.length);
      if(!notes||!Object.hasOwn(notes,key))continue;
      const block=handoverNoteBlock(path,notes[key]);
      if(block)blocks.push(block);
    }
    return blocks;
  }
  function recordHandoverInput(d,path,oldValue,value){
    const fields=Array.isArray(d.handoverTextFields)?d.handoverTextFields:[];
    const wasIncluded=fields.includes(path);
    const previous=wasIncluded?handoverNoteBlock(path,oldValue):'';
    if(path==='notes.supportPerson'){
      if(wasIncluded)d.handoverTextFields=fields.filter(field=>field!==path);
      if(typeof d.handoverOverride==='string')d.handoverOverride=removeSupportPersonParagraph(d.handoverOverride);
      return;
    }
    if(path==='extraDay.notes.risks'){
      replaceExistingHandoverBlock(d,handoverNoteBlock(path,oldValue),'');
      if(wasIncluded)d.handoverTextFields=fields.filter(field=>field!==path);
      return;
    }
    const next=handoverNoteBlock(path,value);
    if(next&&!fields.includes(path))d.handoverTextFields=[...fields,path];
    if(!next&&fields.includes(path))d.handoverTextFields=fields.filter(field=>field!==path);
    if(path==='notes.priorities'){
      if(!usesTomorrowList(d))updateSpecificTaskText(d,wasIncluded?oldValue:'',value);
    }
    else if(path==='notes.wellbeing'||path==='extraDay.notes.medication'){
      if(typeof d.handoverOverride==='string'&&previous&&
          ('\n\n'+d.handoverOverride+'\n\n').includes('\n\n'+previous+'\n\n')){
        replaceHandoverBlock(d,previous,writtenFeelingBlock(value));
      }else replaceHandoverBlock(d,wasIncluded?writtenFeelingBlock(oldValue):'',writtenFeelingBlock(value));
    }else replaceHandoverBlock(d,previous,next);
  }
  function replaceHandoverBlock(d,previous,next){
    if(typeof d.handoverOverride!=='string'||previous===next)return;
    const separator='\n\n',body=d.handoverOverride;
    if(previous){
      const padded=separator+body+separator,old=separator+previous+separator;
      const at=padded.lastIndexOf(old);
      if(at>=0){
        const start=padded.slice(0,at),end=padded.slice(at+old.length);
        d.handoverOverride=(start+separator+(next?next+separator:'')+end).trim();
        return;
      }
    }
    if(next&&!(separator+body+separator).includes(separator+next+separator)){
      d.handoverOverride=body.trimEnd()+(body.trim()?separator:'')+next;
    }
  }
  function earlierHandoverAnswers(d){
    const enrolled=new Set(Array.isArray(d.handoverTextFields)?d.handoverTextFields:[]),answers=[];
    for(const [prefix,notes,labels] of [['notes.',d.notes,privateDayNoteLabels],['extraDay.notes.',d.extraDay?.notes,privateExtraNoteLabels]]){
      for(const key of Object.keys(labels)){
        const path=prefix+key,value=notes?.[key];
        if(!['notes.supportPerson','extraDay.notes.risks'].includes(path)&&!enrolled.has(path)&&typeof value==='string'&&value.trim())answers.push([path,value]);
      }
    }
    return answers;
  }
  function privateDayTextMarkup(d){
    const fields=[];
    function addText(label,value){
      if(typeof value==='string'&&value.trim())fields.push('<dt>'+safe(label)+'</dt><dd>'+safe(value)+'</dd>');
    }
    function addNotes(notes,labels){
      if(!notes||typeof notes!=='object'||Array.isArray(notes))return;
      for(const key of new Set([...Object.keys(labels),...Object.keys(notes)])){
        if(!Object.hasOwn(notes,key))continue;
        const label=Object.hasOwn(labels,key)?labels[key]:key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ');
        addText(label,notes[key]);
      }
    }
    addNotes(d.notes,privateDayNoteLabels);
    addNotes(d.extraDay?.notes,privateExtraNoteLabels);
    addText('Edited handover email wording',d.handoverOverride);
    return fields.length?'<dl class="day-preview-notes">'+fields.join('')+'</dl>':'<p>Your written answers will appear here as you type.</p>';
  }
  function storedDayPayload(d){
    const full=dailyPrefix+JSON.stringify(d);
    if(full.length<=8000||typeof d.handoverOverride!=='string')return full;
    // Store only the changed span when copying a long generated email would exceed the record limit.
    const base=automaticHandoverText(d),edited=d.handoverOverride;
    const common=Math.min(base.length,edited.length);
    let prefix=0,suffix=0;
    while(prefix<common&&base[prefix]===edited[prefix])prefix++;
    while(suffix<common-prefix&&base[base.length-1-suffix]===edited[edited.length-1-suffix])suffix++;
    const compact={...d,handoverWorriesVersion:1,handoverEdit:[prefix,suffix,edited.slice(prefix,edited.length-suffix)]};
    delete compact.handoverOverride;
    return dailyPrefix+JSON.stringify(compact);
  }
  function dailyRecord(d){
    if(d.supportHours!==null&&d.supportHours!==undefined&&String(d.supportHours).trim()!==''&&supportHoursValue(d.supportHours)===null)throw Error('Enter support hours from 0 to 24 in quarter-hour increments.');
    if(Object.hasOwn(d,'handoverOverride')&&(typeof d.handoverOverride!=='string'||d.handoverOverride.length>8000))throw Error('Keep the handover email text within 8000 characters.');
    const payload=storedDayPayload(d);
    const reviewAnswers=[
      Object.hasOwn(dayRatingLabels,d.dayRating)?'My day rating: '+dayRatingLabels[d.dayRating]:'',
      d.notes?.outcome?.trim()?'Support and goal outcome: '+d.notes.outcome.trim():''
    ];
    const summary=[...daySections(d),...Object.values(extraDayLines(d)),...reviewAnswers].filter(Boolean).join('\n\n');
    if(!summary&&!d.dayChecklist?.length&&!d.checklistOmit?.length&&!d.notes?.handover?.trim()&&!(typeof d.handoverOverride==='string'&&d.handoverOverride.trim())){
      const previous=typeof rows!=='undefined'&&asDaily(rows.find(row=>row.id===d.id&&row.record_date===d.date));
      if(!previous||!plannedChecklistTasks(previous).size)throw Error('Add something to your day before saving.');
    }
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
  function setSupportHours(d,value){
    const previous=achievementHandoverBlock(d);
    d.supportHours=value;
    replaceHandoverBlock(d,previous,achievementHandoverBlock(d));
  }
  function prefillSupportHours(d){
    if(!d||d.supportHoursManual===true)return false;
    const current=d.supportHours,previouslyAuto=autoDurationDrafts.has(d)&&autoDurationDrafts.get(d)===current;
    if(current!==null&&current!==undefined&&!previouslyAuto)return false;
    const value=daySupportHours(d.date,calendarForDay(d.date),existingNotes());
    if(value===null&&!previouslyAuto||value===current)return false;
    setSupportHours(d,value);autoDurationDrafts.set(d,value);return true;
  }
  function loadDayWorkerCalendar(date){
    const key=date.slice(0,7),calendar=calendarForDay(date);
    if(dayWorkerCalendars.has(key)||dayWorkerPending.has(key)||(calendar?.source==='google-calendar-and-support-notes'&&Array.isArray(calendar.events))||!window.google?.script?.run)return;
    const request=Symbol(key),token=financeToken;dayWorkerPending.set(key,request);
    const finish=result=>{
      if(dayWorkerPending.get(key)!==request)return;dayWorkerPending.delete(key);
      if(view!=='personal'||!allowed||financeToken!==token||!result||result.monthKey!==key||!Array.isArray(result.days))return;
      dayWorkerCalendars.set(key,result);
      if(recordsTab==='messages')return;
      if(saving||dailyDraft?.date.slice(0,7)!==key||recordsTab!=='day')return;
      if(prefillDayAppointment(dailyDraft,result)){
        const field=document.querySelector('#personal-space [data-day-note="appointment"]'),type=document.querySelector('#personal-space [data-day-appointment-type]');
        if(field)field.value=dailyDraft.notes.appointment;if(type)type.value=dailyDraft.appointmentType||'';
      }
      if(isSavedDay(dailyDraft))return;
      if(prefillSupportPerson(dailyDraft)){
        const field=document.querySelector('#personal-space [data-day-note="supportPerson"]');
        if(field){field.value=dailyDraft.notes.supportPerson;syncPersonPicker(field);}
      }
      if(prefillSupportHours(dailyDraft)){
        const email=document.querySelector('#personal-space [data-handover-draft-text]');
        if(email)email.value=editableHandoverText(dailyDraft);
        if(showDayPreview)refreshDayMail(document.querySelector('#personal-space [data-day-mail]'));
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
  function handoverRecipientLabel(date){const next=dayHandoverRecipients.get(date);return next?.name?'Anything specific for '+next.name:'Anything specific for the next person';}
  function loadDayHandoverRecipient(date){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!window.google?.script?.run||dayHandoverPending.has(date))return;
    const cached=dayHandoverRecipients.get(date);if(cached&&Date.now()-cached.at<60000)return;
    const request=Symbol(date);dayHandoverPending.set(date,request);
    const finish=result=>{if(dayHandoverPending.get(date)!==request)return;dayHandoverPending.delete(date);
      const name=typeof result?.name==='string'?result.name.trim().slice(0,160):'';
      dayHandoverRecipients.set(date,{name,at:Date.now()});
      if(view==='personal'&&allowed&&((financeToken&&recordsTab==='messages')||(recordsTab==='day'&&dailyDraft?.date===date))){
        document.querySelectorAll('#personal-space [data-handover-recipient]').forEach(el=>{
          if(el.dataset.handoverRecipient===date)el.textContent=mailGreeting(name);
        });
      }
      if(view==='personal'&&allowed&&recordsTab==='day'&&dailyDraft?.date===date){const label=document.getElementById('day-handover-label');if(label)label.textContent=handoverRecipientLabel(date);}
    };
    try{google.script.run.withSuccessHandler(finish).withFailureHandler(()=>finish(null)).SUPPORT_APP_nextVisitor(date,'','nightly');}catch{finish(null);}
  }
  function checklistRows(tasks){
    return tasks.map((task,i)=>'<div class="checklist-item"><label><input type="checkbox" data-check-item="'+i+'"'+(task.done?' checked':'')+'><span>'+safe(task.text)+'</span></label>'+
      '<button type="button" data-remove-item="'+i+'" aria-label="Remove '+safe(task.text)+'">Remove</button></div>').join('');
  }
  function checklistTomorrow(tasks,day){
    return [...nextChecklist(tasks,day).values()].map(t=>t.text).join('\n');
  }
  function tomorrowField(tasks,day){
    const value=checklistTomorrow(tasks,day);
    const hint=usesTomorrowList(day)?'The whole list goes into the handover draft.':
      'Only new or edited lines go into the handover draft.';
    return '<div class="records-day-text checklist-tomorrow" data-day-text="priorities">'+
      '<label for="day-check-tomorrow"><span>Anything specific.</span></label>'+
      '<textarea id="day-check-tomorrow" data-day-note="priorities" data-check-tomorrow rows="'+Math.min(12,Math.max(3,value.split('\n').length+1))+'" aria-describedby="day-check-help" placeholder="One task per line">'+safe(value)+'</textarea>'+
      '<p class="journal-hint" id="day-check-help">'+hint+'</p></div>';
  }
  function syncPriorityButtons(el,choices){
    el.querySelectorAll('[data-day-choice="priorities"]').forEach(button=>{
      const rank=choices.indexOf(button.dataset.value)+1;
      button.setAttribute('aria-pressed',String(rank>0));
      button.querySelector('.records-mark').textContent=rank||'';
      let label=button.querySelector('.day-sr');
      if(rank&&!label){
        label=document.createElement('span');label.className='day-sr';button.append(label);
      }
      if(label)label.textContent=rank?'Priority '+rank:'';
    });
  }
  function editTomorrowField(day,value,el){
    const previous=editedChecklistBlock(day);
    // Only written details belong in notes.priorities, which is also used
    // on the linked note. Never copy in the whole rendered checklist.
    const keyOf=line=>checklistKey(checklistLineText(line));
    const raw=value.split(/\r?\n/),present=new Set(raw.map(keyOf));
    const prior=day.notes.priorities||'';
    const typed=new Set(specificTaskLines(prior).map(keyOf));
    const selected=day.choices.priorities||[];
    const keep=selected.filter(name=>present.has(checklistKey(dayTaskLabel(name))));
    if(keep.length!==selected.length){
      day.choices.priorities=keep;
      syncPriorityButtons(el,keep);
    }
    const generated=new Set(keep.map(name=>checklistKey(dayTaskLabel(name))));
    const omitted=[];
    for(const task of dayChecklistItems(day)){
      if(task.done)continue;
      const key=checklistKey(task.text);
      if(!present.has(key))omitted.push(key);
      generated.add(key);
    }
    if(omitted.length)day.checklistOmit=omitted;
    else delete day.checklistOmit;
    const seen=new Set();
    const detail=raw.filter(line=>{
      const key=keyOf(line);
      if(!key)return true;
      if(seen.has(key)||(generated.has(key)&&!typed.has(key)))return false;
      seen.add(key);return true;
    }).join('\n').trim();
    const normalized=specificTaskLines(prior).map(checklistLineText).join('\n');
    if(detail!==prior&&detail!==normalized){
      recordHandoverInput(day,'notes.priorities',prior,detail);
      day.notes.priorities=detail;
    }
    refreshEditedChecklist(day,previous);
  }
  function checklistMarkup(d,tasks){
    const hint=usesTomorrowList(d)?'Today’s saved list is shared with workers. Unticked tasks carry over to tomorrow.':
      'Unticked tasks carry over. Today’s saved list is shared with workers.';
    return '<section class="day-checklist" aria-labelledby="checklist-title"><h3 id="checklist-title">To do list</h3>'+
      '<p class="journal-hint" id="checklist-hint">'+hint+'</p>'+
      '<div data-check-items>'+checklistRows(tasks)+'</div>'+
      '<div class="checklist-compose"><input type="text" data-check-input aria-label="New task" aria-describedby="checklist-hint" placeholder="Add a task" maxlength="240" autocomplete="off" enterkeyhint="done" value="'+safe(checklistInputs.get(d)||'')+'">'+
      '<button type="button" class="personal-action" data-check-add>Add task</button></div>'+
      '<span class="day-sr" data-check-status role="status"></span></section>';
  }
  function dayMarkup(){
    const d=dailyDraft;
    if(!d)return '<p class="personal-meta">Loading your private form…</p>';
    const editing=isSavedDay(d);
    const checklist=dayChecklistItems(d);
    if(dayAppointmentSelected(d))prefillDayAppointment(d,calendarForDay(d.date));
    if(!editing){prefillSupportPerson(d);prefillSupportHours(d);}
    prepareAchievementDraft(d);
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
    const panel=(i,body)=>i===2?'<section class="records-day-section" id="journal-section-2" data-day-panel="2" aria-label="Observations and handover"><div class="records-section-body">'+body+'</div></section>':'<details class="records-day-section" id="journal-section-'+i+'" data-day-panel="'+i+'" '+(dayOpen.has(i)?'open':'')+'><summary><span class="records-section-number" aria-hidden="true">0'+(i+1)+'</span><span>'+safe(sections[i])+'</span><span class="section-rule" aria-hidden="true"></span></summary><div class="records-section-body">'+body+'</div></details>';
    const overallRating='<fieldset class="records-choice"><legend>My day rating</legend><div class="personal-chips">'+
      Object.entries(dayRatingLabels).map(([key,label])=>'<button type="button" class="personal-chip" data-overall-rating="'+key+'" aria-pressed="'+(d.dayRating===key)+'">'+label+'</button>').join('')+
      '</div></fieldset>';
    const wellbeing=overallRating+'<div class="day-wellbeing-layout">'+extraDayMarkup(d,'mood')+'<div class="day-wellbeing-ratings"><div class="records-rating-grid">'+dayFactors.map(rating).join('')+'</div>'+textField('wellbeing','Anything else about how I feel.')+'</div></div><div class="day-wellbeing-extras day-medication-only">'+extraDayMarkup(d,'medication')+'</div>';
    const appointment=dayAppointmentSelected(d)?'<section class="day-appointment-details" aria-label="Appointment details"><h3>Appointment details</h3>'+'<div class="day-extra"><label>Appointment or practitioner<input type="text" maxlength="160" aria-label="Appointment or practitioner" data-day-note="appointment" value="'+safe(d.notes.appointment||d.appointmentEvent?.title||'')+'"></label><label>Appointment type<select data-day-appointment-type>'+appointmentTypeOptions(d)+'</select></label></div>'+'<fieldset class="records-choice"><legend>Appointment effectiveness</legend><div class="personal-chips">'+Object.entries(effects).map(([key,value])=>'<button type="button" class="personal-chip" data-day-effect="'+key+'" aria-pressed="'+(d.effect===key)+'">'+safe(value)+'</button>').join('')+'</div></fieldset>'+group('appointmentChanges','What did the appointment affect?')+textField('appointmentOutcome','Appointment changes')+'</section>':'';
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
      const tiles=labels.map((v,i)=>'<button type="button" class="day-tile" data-day-choice="'+key+'" data-value="'+safe(v)+'" aria-pressed="'+selected.includes(v)+'">'+(key==='helped'?managedTileGraphic(v):dayIcon(key,i))+'<span>'+safe(dayTaskLabel(v))+'</span></button>').join('');
      return '<fieldset class="records-choice day-cards" data-choice-group="'+key+'"><legend>'+title+'</legend><div class="day-tiles">'+tiles+'</div>'+
        (other.length?'<div class="personal-chips day-extras">'+other.map(v=>chip(key,v,selected.includes(v),0)).join('')+'</div>':'')+'</fieldset>';
    };
    const level=assistanceLabels.indexOf(d.assistance);
    const assistance='<fieldset class="records-choice day-assistance"><legend>Highest level of assistance</legend>'+
      '<input type="range" data-day-assistance min="1" max="'+assistanceLabels.length+'" step="any" value="'+sliderPosition(d,'assistance',Math.max(1,level+1),1,assistanceLabels.length)+'" aria-label="Highest level of assistance" aria-valuetext="'+safe(assistanceLabels[level]||'Not recorded')+'">'+
      '<output aria-live="polite">'+safe(assistanceLabels[level]||'Not recorded')+'</output><div class="day-levels">'+
      assistanceLabels.map((label,i)=>'<button type="button" data-day-level="'+i+'" aria-pressed="'+(level===i)+'">'+safe(label)+'</button>').join('')+'</div>'+
      '<button type="button" data-clear-assistance '+(level<0?'hidden':'')+'>Clear assistance level</button></fieldset>';
    // Display older Autonomy answers once without rewriting a saved entry.
    const helped=supportAnswers(d.choices);
    const goals=new Set((d.choices.goals||[]).map(goalGroup));
    if(helped.includes('Autonomy'))goals.add(communicationGoal);
    const support=cards('helped','What I had help with',daySupportTaskLabels,helped.filter(v=>v!=='Autonomy'))+
      textField('support','What support enabled')+textField('maintained','What support helped maintain for me')+assistance+textField('assistance','How I was helped')+
      '<div class="day-wellbeing-extras day-worries-only">'+extraDayMarkup(d,'worries')+'</div>';
    const taskStatus=value=>{
      const status=(value==='Appointment'?dayAppointmentSelected(d):managedStatus(d.choices,value)===2)?2:1;
      const label=status===2?'Managed':'Not selected';
      return '<div class="records-task-row" data-status="'+status+'">'+
        '<button type="button" data-task-toggle data-value="'+safe(value)+'" aria-describedby="day-task-help" aria-pressed="'+(status===2)+'"'+(saving?' disabled':'')+'>'+
        managedTileGraphic(value)+'<span class="records-task-name">'+safe(managedTileMeta(value)[1])+'</span>'+
        '<span class="records-task-answer" aria-live="polite">'+safe(label)+'</span></button></div>';
    };
    const taskRows=[...new Set([...shownChoices('activities',d.choices.activities||[]),...shownChoices('unmanaged',d.choices.unmanaged||[])].map(activityKey))];
    const taskHelp='<span class="day-sr" id="day-task-help">Tap an illustration to mark it selected. Tap again to clear it.</span>';
    const groupedKeys=new Set(managedTileGroups.flatMap(g=>g[2].map(t=>t[0])));
    const tileGroup=(name,key,values)=>'<section class="managed-task-group" data-group="'+key+'" aria-label="'+safe(name)+'"><div class="managed-task-tiles">'+values.map(taskStatus).join('')+'</div></section>';
    const dailyTasks='<fieldset class="records-choice records-task-matrix"><legend>What I did or helped with</legend>'+taskHelp+'<div class="managed-task-groups">'+managedTileGroups.map(g=>tileGroup(g[0],g[1],g[2].map(t=>t[0]))).join('')+tileGroup('Participate','other',taskRows.filter(v=>!groupedKeys.has(v)&&!['Eat','Drink','Self-care','Tidy room','Myra Care'].includes(v)))+'</div></fieldset>';
    const capacity=dailyTasks+appointment+textField('unmanaged','What I could not manage');
    const priorities=group('priorities','Tasks I am putting off',true)+tomorrowField(checklist,d)+'<div class="records-range"><label>Anxiety about these things <output id="records-anxiety-label">'+safe(anxietyLabels[d.anxiety]||anxietyLabels[0])+'</output><input type="range" min="0" max="5" step="any" aria-valuetext="'+safe(anxietyLabels[d.anxiety]||anxietyLabels[0])+'" data-day-anxiety value="'+sliderPosition(d,'anxiety',Number(d.anxiety||0),0,5)+'"></label><div class="records-range-labels"><span>Not anxious</span><span>Overwhelming</span></div></div><fieldset class="records-choice day-approach"><legend>How I want this approached</legend><div class="personal-chips">'+[...new Set([...approachChoices,...(d.approach?[d.approach]:[])])].map(v=>'<button type="button" class="personal-chip" data-day-approach="'+safe(v)+'" aria-pressed="'+(d.approach===v)+'">'+safe(v)+'</button>').join('')+'</div></fieldset>';
    const previousPlans=(d.choices.tomorrow?.length?group('tomorrow','Previously selected tasks'):'')+
      (d.choices.tomorrowHelp?.length?group('tomorrowHelp','Previously selected support'):'')+
      (d.notes.tomorrow||dayTextOpen.has('tomorrow')?textField('tomorrow','Previous notes for tomorrow.'):'');
    const savedSharing=[0,1,2,3].flatMap(i=>['handover','sunday'].filter(target=>d.share[i]?.[target]).map(target=>
      '<button type="button" class="personal-action" data-remove-sharing="'+i+'" data-target="'+target+'">Remove '+sharingGroups[i]+' from '+(target==='handover'?'handover':'Sunday email')+' draft</button>')).join('');
    const previousSharing=savedSharing?(showDayPreview?'<div class="records-sharing" role="group" aria-label="Previously selected sharing">'+savedSharing+'</div>':'<p class="journal-hint">Check previous sharing selections in the handover preview.</p>'):'';
    const paceValue=d.choices.pace?.[0]||'';
    const paceIndex=compactChoices.pace.indexOf(paceValue);
    const pace='<fieldset class="records-choice day-pace"><legend>My pace for tomorrow</legend>'+
      '<input type="range" data-day-pace min="0" max="2" step="any" value="'+sliderPosition(d,'pace',paceIndex===0||paceIndex===2?paceIndex:1,0,2)+'" aria-label="My pace for tomorrow" aria-valuetext="'+safe(paceValue||'Not recorded')+'">'+
      '<div class="records-range-labels"><span>Slower</span><span>Faster</span></div><output aria-live="polite">'+safe(paceValue||'Not recorded')+'</output>'+
      '<button type="button" data-clear-pace '+(paceValue?'':'hidden')+'>Clear pace</button></fieldset>';
    const earlierAnswers=editing&&earlierHandoverAnswers(d).length?'<button type="button" class="personal-action" data-add-earlier-answers>Add earlier written answers</button>':'';
    const observations=textField('observation',supportReflectionLabel)+cards('goals','Goal category',dayGoalLabels,[...goals])+textField('goals','Add detail about goals')+textField('outcome','What happened with my goal or support?')+
      '<h3>Tomorrow</h3>'+checklistMarkup(d,checklist)+pace+priorities+previousPlans+'<div class="records-handover-note day-handover-edit"><h3>Handover email</h3><label id="day-handover-label" for="day-handover-text">'+safe(handoverRecipientLabel(d.date))+'</label><textarea id="day-handover-text" data-handover-draft-text rows="10" aria-describedby="day-handover-help" placeholder="Your summary and written answers will appear here.">'+safe(editableHandoverText(d))+'</textarea><p id="day-handover-help" class="journal-hint">The next workers and those who wrote the included shift notes get one email. Everyone sees this text and each other’s addresses. Saving updates the draft and temporary link.</p>'+earlierAnswers+'<button type="button" class="personal-action" data-handover-reset '+(typeof d.handoverOverride==='string'?'':'hidden')+'>Use automatic wording</button>'+ (d.notes.handover?textField('handover','Previous note'):'')+'</div>';
    const dayDateLabel=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'));
    const dayDateMarkup='<div class="records-day-date"><span>Date</span><div class="records-date-display"><button type="button" data-day-date-step="-1" aria-label="Previous day">‹</button><button type="button" data-change-day-date aria-label="Choose date, '+safe(dayDateLabel)+'"><time datetime="'+safe(d.date)+'">'+safe(dayDateLabel)+'</time></button><button type="button" data-day-date-step="1" aria-label="Next day">›</button><input type="date" aria-label="Date" tabindex="-1" data-day-date value="'+safe(d.date)+'"></div></div>';
    return '<section class="personal-section records-day"><header><div><h2 class="day-sr">My day</h2><p class="journal-hint">My written answers go into the handover draft. It leaves out my worries, reasons and the name in the support person field.</p>'+savedDayPicker(d)+'</div></header><form data-daily-form><div class="records-day-start">'+dayDateMarkup+hoursMarkup+supportPersonMarkup+'</div>'+panel(0,wellbeing)+'<section class="records-reflect-section" id="journal-reflect">'+capacity+'</section>'+panel(1,support)+panel(2,observations)+previousSharing+'<div class="records-save-row"><p role="status">'+safe(dayMessage)+'</p><button type="button" class="personal-action" data-late-day-open '+(saving||!editing||(typeof dirty!=='undefined'&&dirty)?'disabled title="Save changes first"':'')+'>Send late email</button><button type="button" class="personal-action" data-day-preview aria-expanded="'+showDayPreview+'">'+(showDayPreview?'Close handover preview':'Open handover preview')+'</button><button type="submit" class="personal-action primary" '+(saving?'disabled':'')+'>'+(saving?'Saving…':editing?'Save changes':'Save my day')+'</button></div></form>'+(showLateDayPreview?'<div data-late-day-panel>'+lateHandoverMarkup(d.date)+'</div>':'')+(showDayPreview?'<div class="records-preview"><h3>Handover email preview</h3><p>'+safe(formatDate(d.date))+'. This includes your current edits.</p><div data-day-mail>'+dayMailMarkup(d)+'</div><details class="preview-private"><summary>My private notes and previous selections</summary><div data-private-day-text>'+privateDayTextMarkup(d)+'</div><h3>Previously selected for handover</h3><pre data-draft-for="handover">'+safe(sharedDay(d,'handover')||'Nothing selected.')+'</pre><h3>Sunday email draft</h3><pre data-draft-for="sunday">'+safe(sharedDay(d,'sunday')||'Nothing selected.')+'</pre></details></div>':'')+'</section>';
  }
  function dateKey(raw){
    const str=String(raw||'').trim(),iso=str.match(/^\d{4}-\d{2}-\d{2}/);if(iso)return iso[0];
    const local=str.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
    if(local){const value=local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0');return Number.isNaN(Date.parse(value))?'':value;}
    const named=str.match(/\b(\d{1,2})\s+([A-Za-z]+)[,\s]+(\d{4})\b/);
    if(named){const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'],index=months.indexOf(named[2].slice(0,3).toLowerCase());if(index>=0)return named[3]+'-'+String(index+1).padStart(2,'0')+'-'+named[1].padStart(2,'0');}
    const t=Date.parse(str);if(!Number.isFinite(t))return '';const d=new Date(t);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  function weekKey(raw){const date=dateKey(raw);if(!date)return '';const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);}
  function weekKeys(count,now=today()){const end=weekKey(now);return Array.from({length:count},(_,i)=>{const d=new Date(end+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-7*(count-1-i));return d.toISOString().slice(0,10);});}
  function personalScore(d,f){const i=f[2].indexOf(d.ratings?.[f[0]]);return i<0?null:f[3][i];}
  const workerFactorKeys={regulation:'mood',sensory:'anxiety',thinking:'cognition',fatigue:'energy',swallowing:'swallowing',pain:'pain'};
  function workerRatingRaw(n,key){
    const names={mood:'General mood',anxiety:'Anxiety',cognition:'Cognition',energy:'Energy',swallowing:'Swallowing',pain:'Pain'};
    const states=n.wellbeing?.states;
    const state=Array.isArray(states)?states.find(v=>String(v?.label||'').trim().toLowerCase()===String(names[key]||'').toLowerCase())?.value:undefined;
    const candidates=[n.wellbeing?.[key],n[key],n.wellbeing?.[names[key]],n[names[key]],state,...(key==='mood'?[n.wellbeing?.emotionalRegulation,n.emotionalRegulation]:[])];
    return candidates.map(v=>Array.isArray(v)&&v.length===1?v[0]:v).find(v=>typeof v==='string'&&v.trim())||'';
  }
  function workerScore(n,f){
    const key=workerFactorKeys[f[0]];if(!key)return null;
    const raw=String(workerRatingRaw(n,key)).trim().toLowerCase().replace(/\s+/g,' ');
    if(/^(?:usual|as usual|ordinary|same as usual)$/.test(raw))return 0;
    if(/^(?:(?:much )?better|(?:much )?better than usual)$/.test(raw))return 1;
    if(/^(?:(?:much )?worse|(?:much )?worse than usual)$/.test(raw))return -1;
    return null;
  }
  const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
  function noteDate(n){return dateKey(n.dateKey)||dateKey(n.day)||dateKey(n.date)||dateKey(n.serviceDate);}
  function existingNotes(){
    const sources=[...(monthSourceData?.notes||[]),...(data?.notes||[]),...(monthSourceData?.calendar?.supportNotes||[]),...(data?.calendar?.supportNotes||[])];
    const byId=new Map(),unidentified=new Map();
    const signature=n=>JSON.stringify([noteDate(n),n.worker||'',n.hours??'',n.text||n.detail||'']);
    const fields=Object.values(workerFactorKeys);
    for(const n of sources){
      if(!n)continue;
      const row=n.row!=null&&String(n.row).trim()!==''?String(n.row):'';
      if(!row&&!noteDate(n))continue;
      const key=row||signature(n),map=row?byId:unidentified,previous=map.get(key);
      if(!previous){map.set(key,{...n,wellbeing:Object.fromEntries(fields.map(k=>[k,workerRatingRaw(n,k)]))});continue;}
      const answers={...previous.wellbeing};
      for(const k of fields){const value=workerRatingRaw(n,k);if(!answers[k]&&value)answers[k]=value;}
      map.set(key,{...n,...previous,text:previous.text||n.text||n.detail,detail:previous.detail||n.detail,wellbeing:answers});
    }
    const identified=[...byId.values()].filter(n=>noteDate(n)),signatures=new Set(identified.map(signature));
    return [...identified,...[...unidentified.values()].filter(n=>!signatures.has(signature(n)))];
  }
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
  function weeklyTrendChart(weeks,factors,weekly,workerWeekly=[]){
    const colors=['#83a6c4','#679687','#9b88b1','#289a9b','#63578a','#557d98','#a18470','#7896a0','#526b85'];
    const width=680,height=242,left=112,right=12,top=14,bottom=212,mid=(top+bottom)/2,half=(bottom-top)/2;
    const group=(width-left-right)/Math.max(1,weeks.length),bar=Math.min(15,(group-12)/factors.length);
    const grid=[1,.5,0,-.5,-1].map(v=>{const y=mid-v*half;return '<line x1="'+left+'" x2="'+(width-right)+'" y1="'+y+'" y2="'+y+'" stroke="'+(v===0?'#718e96':'#dce4e9')+'" stroke-width="'+(v===0?1.5:1)+'"/>';}).join('');
    const labels=[[1,'Better than usual'],[0,'Usual'],[-1,'Worse than usual']].map(([v,label])=>'<text x="'+(left-7)+'" y="'+(mid-v*half+4)+'" text-anchor="end" font-size="11" fill="#45616d">'+label+'</text>').join('');
    const groups=weeks.map((w,j)=>{const cx=left+group*(j+.5);return factors.map((factor,i)=>{
      const v=weekly[i].values[j],x=cx+(i-factors.length/2)*bar+1,c=colors[i%colors.length],recorded=Number.isFinite(v);
      const tooltip=safe(factor+': '+(recorded?Math.round((v+1)*50)+' / 100':'Not recorded'));
      const worker=workerWeekly[i]?.values?.[j],workerCount=workerWeekly[i]?.counts?.[j]||0;
      const mark=Number.isFinite(worker)?'<circle class="trend-shift-mark" cx="'+(x+(bar-2)/2)+'" cy="'+(mid-worker*half)+'" r="3.1" fill="#193d59" stroke="#fff" stroke-width="1.2"><title>'+safe('Shift notes, '+factor+': '+Math.round((worker+1)*50)+' / 100 ('+workerCount+' ratings)')+'</title></circle>':'';
      if(!recorded)return '<rect x="'+x+'" y="'+mid+'" width="'+(bar-2)+'" height="'+half+'" fill="none" stroke="'+c+'" stroke-opacity=".65" stroke-dasharray="2 2"><title>'+tooltip+'</title></rect>'+mark;
      const h=Math.max(2,(v+1)*half),y=bottom-h;
      return '<rect x="'+x+'" y="'+y+'" width="'+(bar-2)+'" height="'+h+'" rx="1" fill="'+c+'"><title>'+tooltip+'</title></rect>'+mark;
    }).join('')+'<text x="'+cx+'" y="'+(bottom+18)+'" text-anchor="middle" font-size="11" fill="#45616d">'+'Week '+(j+1)+'<title>'+safe(formatDate(w))+'</title></text>';}).join('');
    const legend='<div class="trend-legend">'+factors.map((f,i)=>'<span><i style="background:'+colors[i%colors.length]+'"></i>'+safe(f)+'</span>').join('')+(workerWeekly.length?'<span><i style="background:#193d59;border-radius:50%"></i>Shift notes</span>':'')+'</div>';
    return legend+'<div class="trend-plot-scroll"><svg class="trend-plot trend-month-plot" viewBox="0 0 '+width+' '+height+'" width="100%" role="img" aria-label="Weekly wellbeing ratings on a positive scale, 0 worse, 50 usual, 100 better. Dashed outlines mean Not recorded.">'+grid+labels+groups+'</svg></div><p class="personal-meta">Worse = 0, usual = 50, better = 100. Dashed outlines mean My day rating not recorded. Dark dots are recorded shift note averages.</p>';
  }
  function weeklyComparisonData(entries,notes,weeks,factor){
    return weeks.map(week=>{
      const own=entries.filter(d=>weekKey(d.date)===week).map(d=>({date:d.date,value:personalScore(d,factor)})).filter(d=>Number.isFinite(d.value));
      const worker=notes.filter(n=>weekKey(noteDate(n))===week).map(n=>({date:noteDate(n),value:workerScore(n,factor)})).filter(n=>Number.isFinite(n.value));
      const workerDays=new Set(worker.map(n=>n.date));
      return {week,own:mean(own.map(d=>d.value)),worker:mean(worker.map(n=>n.value)),ownCount:own.length,workerCount:worker.length,overlap:new Set(own.filter(d=>workerDays.has(d.date)).map(d=>d.date)).size};
    });
  }
  function comparisonWeekDays(week){
    const start=new Date(week+'T12:00:00Z');return Array.from({length:7},(_,i)=>{const day=new Date(start);day.setUTCDate(day.getUTCDate()+i);return day.toISOString().slice(0,10);});
  }
  function dailyComparisonData(entries,notes,week,factor){
    return comparisonWeekDays(week).map(date=>{
      const own=date<=today()?entries.filter(d=>d.date===date).map(d=>personalScore(d,factor)).filter(Number.isFinite):[];
      const worker=date<=today()?notes.filter(n=>noteDate(n)===date).map(n=>workerScore(n,factor)).filter(Number.isFinite):[];
      return {week:date,own:mean(own),worker:mean(worker),ownCount:own.length,workerCount:worker.length,overlap:own.length&&worker.length?1:0};
    });
  }
  function weeklyComparisonChart(data,factor,daily=false){
    const ownLabel='My day notes',workerLabel='Shift notes';
    const width=560,height=268,left=116,right=24,top=20,bottom=228,mid=(top+bottom)/2,half=(bottom-top)/2;
    const x=i=>left+(width-left-right)*(i/Math.max(1,data.length-1)),y=v=>mid-v*half;
    const colors=['#16737a','#76648e'],series=[['own',ownLabel,'ownCount'],['worker',workerLabel,'workerCount']];
    const grid=[1,.5,0,-.5,-1].map(v=>'<line x1="'+left+'" x2="'+(width-right)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="'+(v===0?'#8399a2':'#dce4e9')+'" stroke-width="'+(v===0?1.5:1)+'"/>').join('');
    const labels=[[1,'Better than usual'],[0,'Usual'],[-1,'Worse than usual']].map(([v,label])=>'<text x="'+(left-7)+'" y="'+(y(v)+4)+'" text-anchor="end" font-size="11" fill="#45616d">'+label+'</text>').join('');
    const lines=series.map(([key,label,count],j)=>{
      const color=colors[j];
      const segments=data.map((d,i)=>i>0&&Number.isFinite(d[key])&&Number.isFinite(data[i-1][key])?'<line x1="'+x(i-1)+'" y1="'+y(data[i-1][key])+'" x2="'+x(i)+'" y2="'+y(d[key])+'" stroke="'+color+'" stroke-width="2.5" '+(j?'stroke-dasharray="6 4"':'')+'/>':'').join('');
      const points=data.map((d,i)=>Number.isFinite(d[key])?'<circle cx="'+x(i)+'" cy="'+y(d[key])+'" r="'+(j?4:5)+'" fill="'+(j?'#f6f8fb':color)+'" stroke="'+color+'" stroke-width="2"><title>'+safe(label+': '+Math.round((d[key]+1)*50)+' / 100 ('+d[count]+' ratings)')+'</title></circle>':'').join('');
      return segments+points;
    }).join('');
    const dates=data.map((d,i)=>'<text x="'+x(i)+'" y="'+(bottom+18)+'" text-anchor="middle" font-size="10" fill="#45616d">'+safe(daily?new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d.week+'T12:00:00Z')):String(formatDate(d.week)).replace(/ \d{4}$/,''))+'</text>').join('');
    const score=v=>Number.isFinite(v)?String(Math.round((v+1)*50)):'Not recorded';
    const table='<div class="trend-plot-scroll"><table class="trend-evidence-table"><caption>'+ (daily?'Daily ratings behind the graph':'Weekly ratings behind the graph')+'</caption><thead><tr><th scope="col">'+(daily?'Day':'Week')+'</th><th scope="col">My day mean (n)</th><th scope="col">Shift mean (n)</th><th scope="col">'+(daily?'Both recorded':'Same dates')+'</th></tr></thead><tbody>'+data.map(d=>'<tr><th scope="row">'+safe(daily?formatRecordDay(d.week):formatDate(d.week))+'</th><td>'+safe(score(d.own))+' ('+d.ownCount+')</td><td>'+safe(score(d.worker))+' ('+d.workerCount+')</td><td>'+d.overlap+'</td></tr>').join('')+'</tbody></table></div>';
    return '<div class="trend-legend"><span><i style="background:'+colors[0]+'"></i>'+safe(ownLabel)+'</span><span><i style="background:'+colors[1]+'"></i>'+safe(workerLabel)+' (dashed)</span></div><div class="trend-plot-scroll"><svg class="trend-plot" viewBox="0 0 '+width+' '+height+'" width="100%" role="img" aria-label="'+safe(factor?factor[1]+(daily?' daily scores.':' weekly scores.'):(daily?'Daily wellbeing scores.':'Weekly wellbeing scores.'))+' Missing ratings are gaps.">'+grid+labels+lines+dates+'</svg></div>'+table+'<p class="personal-meta">0 worse, 50 usual, 100 better. Counts are recorded ratings.</p>';
  }
  function formatRecordDay(date){return new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));}
  function selectedTrackerMonth(){return /^\d{4}-(0[1-9]|1[0-2])$/.test(trackerMonth)?trackerMonth:today().slice(0,7);}
  function trackerMonthControl(){
    const current=today().slice(0,7),selected=selectedTrackerMonth(),keys=new Set([selected,...dayEntries().map(d=>d.date.slice(0,7))]);
    const end=new Date(current+'-01T12:00:00Z');for(let i=0;i<24;i++){const date=new Date(end);date.setUTCMonth(date.getUTCMonth()-i);keys.add(date.toISOString().slice(0,7));}
    const label=key=>new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(key+'-01T12:00:00Z'));
    return '<select id="records-month-control" class="support-month-control" aria-label="Month for Georgia records">'+[...keys].filter(key=>/^\d{4}-(0[1-9]|1[0-2])$/.test(key)&&key<=current).sort().reverse().map(key=>'<option value="'+safe(key)+'" '+(key===selected?'selected':'')+'>'+safe(label(key))+'</option>').join('')+'</select>';
  }
  function trendMonthEnd(){
    const month=selectedTrackerMonth();if(month===today().slice(0,7))return today();
    const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
  }
  function syncRecordsMonthHeader(){
    const existing=document.getElementById('records-month-control');
    if(!financeToken||!['trends','saved','experience'].includes(recordsTab)){existing?.remove();return;}
    if(existing){existing.value=selectedTrackerMonth();return;}
    const title=document.getElementById('title');if(!title)return;title.insertAdjacentHTML('afterend',trackerMonthControl());
    const select=document.getElementById('records-month-control');if(select)select.onchange=()=>{
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(select.value)||select.value>today().slice(0,7))return;
      trackerMonth=select.value;selectedSavedNote='';trendOffset=0;trendWeek='';journalMonthKey=trackerMonth;draw();loadNdisSummary(true);
    };
  }
  function dayTrackerMarkup(entries){
    const month=selectedTrackerMonth(),[year,m]=month.split('-').map(Number),days=new Date(Date.UTC(year,m,0)).getUTCDate();
    const factors=dayFactors,short=['Regulation','Sleep','Sensory','Swallowing','Communication','Cognition','Pain','Movement','Fatigue'];
    const marks={'1':['better','▲'],'0.5':['easier','△'],'0':['usual','●'],'-0.5':['harder','▽'],'-1':['worse','▼']};
    const cell=(label,cls,content)=>'<td class="'+cls+'" title="'+safe(label)+'" aria-label="'+safe(label)+'">'+content+'</td>';
    const grid=Array.from({length:days},(_,i)=>{
      const date=month+'-'+String(i+1).padStart(2,'0'),records=entries.filter(d=>d.date===date),d=records[0],future=date>today();
      const dayLabel=formatRecordDay(date);
      const dateCell=d?'<button type="button" data-edit-draft="'+safe(d.id)+'" title="Open saved My day note">'+safe(dayLabel)+'</button>':safe(dayLabel);
      const shade=d&&moodSelection(d.extraDay?.mood),mood=shade?cell('Shade of blue '+moodColor(shade),'','<span class="tracker-swatch" style="background:'+moodColor(shade)+'"></span>'):cell('Not recorded',future?'tracker-future':'tracker-blank','');
      const values=factors.map(f=>{const v=d?personalScore(d,f):null,mark=marks[String(v)];return mark?cell(f[1]+': '+d.ratings[f[0]],'tracker-'+mark[0],mark[1]):cell(f[1]+': Not recorded',future?'tracker-future':'tracker-blank','');}).join('');
      const count=d?new Set(d.choices?.activities||[]).size:null;
      return '<tr><th scope="row">'+dateCell+'</th>'+mood+values+cell(count===null?'Not recorded':count+' selected activities',count===null?(future?'tracker-future':'tracker-blank'):'',count===null?'':count)+'</tr>';
    }).join('');
    return '<section class="personal-section"><header><h2>My day monthly tracker</h2></header><div class="tracker-legend"><span>▲ Better</span><span>△ A bit better</span><span>● Usual</span><span>▽ A bit worse</span><span>▼ Worse</span><span>Blank = not recorded</span></div><div class="trend-plot-scroll"><table class="my-day-tracker"><thead><tr><th scope="col">Day</th><th scope="col">Shade of blue</th>'+factors.map((f,i)=>'<th scope="col" title="'+safe(f[1])+'">'+safe(short[i])+'</th>').join('')+'<th scope="col">Activities</th></tr></thead><tbody>'+grid+'</tbody></table></div><p class="personal-meta">Select a date to open the saved note.</p></section>';
  }
  function savedNotesMarkup(){
    const month=selectedTrackerMonth(),query=savedNoteQuery.trim().toLowerCase(),entries=dayEntries().filter(d=>d.date.startsWith(month)).reverse().filter(d=>!query||[formatRecordDay(d.date),d.date,...daySections(d),...Object.values(extraDayLines(d))].join(' ').toLowerCase().includes(query));
    const selected=entries.find(d=>d.id===selectedSavedNote),note=selected||entries[0];
    const titles=['Wellbeing','Support','What I did or helped with','Observations and tomorrow'];
    const answerLabels=new Set(['Support person','Support hours','Support helped with','Support','What support enabled','What support helped maintain for me','Highest level of assistance','Assistance details','Goal category','Goal details','Appointment','Appointment type','Effectiveness','What changed','Outcome','Things I managed','Things I could not manage','Other things I could not manage','Priorities','Details','Anxiety','How to approach this','Appreciation','Observation',supportReflectionLabel,'Pace for tomorrow','Tomorrow','Support tomorrow','Tomorrow details','Additional or PRN medication','Daytime medication','Last night medication','Medication notes','Risks and concerns','Risk notes','My worries','Reasons for my worries','Reason details']);
    const answerText=text=>String(text).split('\n').map(line=>{
      const i=line.indexOf(': '),label=i>=0?line.slice(0,i):'';
      return answerLabels.has(label)?safe(label)+': <strong class="saved-day-answer-value">'+safe(line.slice(i+2))+'</strong>':'<strong class="saved-day-answer-value">'+safe(line)+'</strong>';
    }).join('\n');
    const answer=(title,text)=>text?'<section class="saved-day-section"><h3>'+safe(title)+'</h3><p class="saved-day-answer">'+answerText(text)+'</p></section>':'';
    const wellbeing=d=>{
      const ratings=dayFactors.map(f=>{const score=personalScore(d,f);return score===null?'':'<div class="saved-day-rating"><span>'+safe(f[1])+'</span><span class="saved-day-rating-answer" data-score="'+score+'">'+safe(d.ratings[f[0]])+'</span></div>';}).join('');
      const text=d.notes?.wellbeing||'';
      return (ratings||text)?'<section class="saved-day-section"><h3>Wellbeing</h3>'+(ratings?'<div class="saved-day-ratings">'+ratings+'</div>':'')+(text?'<p class="saved-day-answer"><strong class="saved-day-answer-value">'+safe(text)+'</strong></p>':'')+'</section>':'';
    };
    const meta=d=>[d.notes?.supportPerson,supportHoursValue(d.supportHours)!==null?supportHoursValue(d.supportHours)+' hours':''].filter(Boolean).join(' · ');
    const mood=d=>{const shade=moodSelection(d.extraDay?.mood);return shade?'<span class="tracker-swatch" aria-label="Saved shade of blue" style="background:'+moodColor(shade)+'"></span>':'';};
    const list=entries.map(d=>{const preview=[d.notes?.wellbeing,d.extraDay?.notes?.mood,d.notes?.observation,...daySections(d)].find(v=>String(v||'').trim())||'No written answers';return '<button type="button" class="note-item '+(d.id===note?.id?'selected':'')+'" data-select-saved-note="'+safe(d.id)+'" aria-pressed="'+(d.id===note?.id)+'"><span class="note-preview-heading"><strong>'+safe(formatRecordDay(d.date))+'</strong>'+mood(d)+'</span>'+(meta(d)?'<small>'+safe(meta(d))+'</small>':'')+'<p>'+safe(preview.slice(0,90))+(preview.length>90?'…':'')+'</p></button>';}).join('');
    const band=d=>{
      const shade=moodSelection(d.extraDay?.mood);if(!shade)return {className:'',style:''};
      const color=moodColor(shade),rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      const light=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.183;
      return {className:' saved-note-band'+(light?' band-light':''),style:' style="background:'+color+'"'};
    };
    const header=note?band(note):{className:'',style:''};
    const reader=note?'<div class="panel-head'+header.className+'"'+header.style+'><div class="saved-note-band-copy"><h2'+(header.className?' style="color:#fff!important"':'')+'>'+safe(formatRecordDay(note.date))+'</h2>'+(meta(note)?'<p class="muted">'+safe(meta(note))+'</p>':'')+'</div><button type="button" class="personal-action" data-edit-draft="'+safe(note.id)+'">Edit note</button></div><div class="note-body saved-day-body">'+wellbeing(note)+daySections(note).map((text,i)=>i===0?'':answer(titles[i],text)).join('')+answer('Additional medication',extraDayLines(note).medication)+answer('Worries',extraDayLines(note).risks)+(note.extraDay?.notes?.mood?answer('Mood notes',note.extraDay.notes.mood):'')+'</div>':'<p class="personal-meta">Select a saved My day note.</p>';
    return '<div class="toolbar saved-notes-toolbar"><input aria-label="Search saved notes" type="search" data-saved-note-search placeholder="Search notes or date" value="'+safe(savedNoteQuery)+'"></div><div class="note-layout saved-note-layout'+(selected?' note-reading':'')+'"><button type="button" class="note-mobile-back" data-saved-note-back>‹ Back to notes</button><div class="note-list">'+(list||'<p class="personal-meta">No matching saved notes.</p>')+'</div><div class="panel reader">'+reader+'</div></div>';
  }
  function experienceSummary(entries){
    const categories=[
      {label:'Domestic support',pattern:/clean|tidy|laundry|sheet|food|cook|meal|domestic|dish|self.?care|shower|dress|admin|myra care/i},
      {label:'Community access',pattern:/grocer|errand|dog walk|outing|go out|community|work|professional/i},
      {label:'Appointment attendance',pattern:/appointment/i},
      {label:'Emotional and social connection',pattern:/social|communicat|regulat|reassur|being understood|company|connection|sensory/i}
    ];
    const daysFor=(items,select)=>{const map=new Map();for(const d of items)for(const raw of new Set(select(d))){const label=String(raw||'').trim();if(!label)continue;if(!map.has(label))map.set(label,new Set());map.get(label).add(d.date);}return [...map].map(([label,days])=>({label,count:days.size})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));};
    const cards=categories.map(c=>{const matches=entries.map(d=>({d,labels:supportAnswers(d.choices||{}).map(dayTaskLabel).filter(v=>c.pattern.test(v))})).filter(x=>x.labels.length);
      return {...c,days:new Set(matches.map(x=>x.d.date)).size,items:daysFor(matches.map(x=>({...x.d,experienceLabels:x.labels})),d=>d.experienceLabels)};});
    const supportDays=[...new Set(entries.filter(d=>supportHoursValue(d.supportHours)>0||supportAnswers(d.choices||{}).length>0).map(d=>d.date))].sort();
    const hours=entries.map(d=>supportHoursValue(d.supportHours)).filter(v=>v!==null);
    let longest=0,run=0,previous='';for(const date of supportDays){run=previous&&Date.parse(date)-Date.parse(previous)===86400000?run+1:1;longest=Math.max(longest,run);previous=date;}
    return {cards,supportDays:supportDays.length,longestRun:longest,hours:hours.length?hours.reduce((a,b)=>a+b,0):null,goals:daysFor(entries,d=>(d.choices?.goals||[]).map(goalGroup)),worries:daysFor(entries,d=>recordedRiskOptions(d.extraDay)),observations:entries.filter(d=>supportReflection(d.notes||{})).map(d=>({date:d.date,text:supportReflection(d.notes||{})})).reverse()};
  }
  function experienceMarkup(){
    const month=selectedTrackerMonth(),entries=dayEntries().filter(d=>d.date.startsWith(month)),summary=experienceSummary(entries);
    const hasShiftMonth=data?.selectedMonth===month||data?.journal?.monthKey===month;
    const metrics=hasShiftMonth&&Array.isArray(data?.support?.metrics)?data.support.metrics:[];
    const textList=items=>{const parts=items.map(x=>x.label+' on '+x.count+' '+(x.count===1?'day':'days'));return parts.length<2?parts[0]||'':parts.slice(0,-1).join(', ')+' and '+parts.at(-1);};
    const experienceText=(items,prefix,empty)=>'<p class="experience-text">'+safe(items.length?prefix+textList(items)+'.':empty)+'</p>';
    const cards=summary.cards.map((c,i)=>{
      const metric=metrics.find(m=>String(m.label||'').toLowerCase()===c.label.toLowerCase());
      const shift=metric&&typeof supportCardMarkup==='function'?supportCardMarkup(metric,i):'<p class="personal-meta">Shift breakdown not loaded for this month.</p>';
      return '<div class="experience-category">'+shift+'<div class="experience-own"><h3>'+(!metric?safe(c.label)+' · ':'')+'My experience</h3>'+experienceText(c.items,'I recorded support with ','I have not recorded support in this category.')+'</div></div>';
    }).join('');
    const recordedText=get=>entries.map(d=>({date:d.date,text:String(get(d)||'').trim()})).filter(d=>d.text).map(d=>'<p class="experience-text"><span class="personal-meta">'+safe(formatRecordDay(d.date))+': </span>'+safe(d.text)+'</p>').join('');
    const support='<p class="experience-text">'+safe('I recorded support on '+summary.supportDays+' '+(summary.supportDays===1?'day':'days')+'.'+(summary.longestRun>1?' The longest consecutive period in my records was '+summary.longestRun+' days.':'')+(summary.hours===null?' I have not recorded support hours.':' I recorded '+Math.round(summary.hours*100)/100+' hours of support.'))+'</p>';
    const own=(title,i,body)=>'<section class="personal-card experience-story"><h2>'+safe(title)+'</h2><h3>My experience</h3>'+body+'</section>';
    const observations=summary.observations.length?'<section class="personal-section"><h2>My observations</h2>'+summary.observations.map(d=>'<article class="personal-card"><p class="personal-meta">'+safe(formatRecordDay(d.date))+'</p><p class="saved-day-answer">'+safe(d.text)+'</p></article>').join('')+'</section>':'';
    return '<section class="personal-section experience-breakdown"><h2>Support breakdown</h2><div class="experience-grid">'+cards+'</div><p class="personal-meta">Shift notes count shifts. My day notes count recorded days.</p></section><div class="experience-stories">'+own('Support continuity',0,support+recordedText(d=>[d.notes?.support,d.notes?.maintained?'What support helped maintain for me: '+d.notes.maintained:''].filter(Boolean).join('\n\n')))+own('Goals',1,experienceText(summary.goals,'I recorded goals relating to ','I have not selected any goal categories this month.')+recordedText(d=>d.notes?.goals))+own('Worries',2,experienceText(summary.worries,'I recorded worries about ','I have not selected any worries this month.')+recordedText(d=>d.extraDay?.notes?.risks))+'</div>'+observations;
  }
  function trendMarkup(compactTracker=false){
    const month=selectedTrackerMonth(),end=trendMonthEnd(),entries=dayEntries().filter(d=>d.date.startsWith(month)&&d.date<=end),notes=existingNotes().filter(n=>noteDate(n).startsWith(month)&&noteDate(n)<=end),first=weekKey(month+'-01'),monthParts=month.split('-').map(Number),monthEnd=new Date(Date.UTC(monthParts[0],monthParts[1],0)).toISOString().slice(0,10),last=weekKey(monthEnd),span=Math.round((Date.parse(last)-Date.parse(first))/604800000)+1,display=weekKeys(span,monthEnd),weeks=display;
    if(!display.includes(trendWeek)||trendWeek>weekKey(end))trendWeek=weekKey(end);
    const weekly=dayFactors.map(f=>({values:display.map(w=>mean(entries.filter(d=>weekKey(d.date)===w).map(d=>personalScore(d,f)).filter(v=>v!==null)))}));
    const workerWeekly=dayFactors.map(f=>{const ratings=display.map(w=>notes.filter(n=>weekKey(noteDate(n))===w).map(n=>workerScore(n,f)).filter(Number.isFinite));return {values:ratings.map(mean),counts:ratings.map(v=>v.length)};});
    const comparisonFactors=dayFactors.filter(f=>workerFactorKeys[f[0]]);
    const comparisonFactor=comparisonFactors.find(f=>f[0]===trendFactor)||comparisonFactors[0];
    const comparison=dailyComparisonData(dayEntries(),existingNotes(),trendWeek,comparisonFactor);
    const option=(value,label,selected)=>'<option value="'+safe(value)+'" '+(String(value)===String(selected)?'selected':'')+'>'+safe(label)+'</option>';
    const supportHours=weeklyHours(entries,notes,display);
    const appointments=entries.filter(d=>d.appointment&&d.date>=weeks[0]).map(d=>({date:d.date,name:d.notes.appointment||'Not specified',effect:d.effect||'unknown',outcome:d.notes.appointmentOutcome||''})).concat(rows.filter(r=>r.kind==='appointment'&&r.record_date.startsWith(month)&&r.record_date<=end).map(r=>({date:r.record_date,name:r.title,effect:r.effectiveness||'unknown',outcome:r.outcome||''})));
    const names=[...new Set(appointments.map(a=>a.name))];
    const participation=display.map(w=>{const ds=entries.filter(d=>weekKey(d.date)===w);return {values:[ds.length?ds.filter(d=>(d.choices.activities||[]).length>0).length:null,ds.length?ds.filter(d=>dayFactors.some(f=>{const score=personalScore(d,f);return score!==null&&score<0;})).length:null]};});
    return '<section class="personal-section trend-header"><h2>Trends in wellbeing</h2></section>'+'<section class="personal-section trend-main" data-export-title="Trends in wellbeing"><h2>Weekly wellbeing</h2>'+weeklyTrendChart(display,dayFactors.map(f=>f[1]),weekly,workerWeekly)+'</section>'+
      '<section class="personal-section trend-right"><h2>My observations and worker observations</h2><label>Week starting<select data-trend-week>'+display.filter(w=>w<=weekKey(end)).map(w=>option(w,formatRecordDay(w),trendWeek)).join('')+'</select></label><label>Wellbeing factor<select data-trend-factor>'+comparisonFactors.map(f=>option(f[0],f[1],comparisonFactor[0])).join('')+'</select></label>'+weeklyComparisonChart(comparison,comparisonFactor,true)+'</section>'+
      (compactTracker?'<details><summary>Detailed daily ratings</summary>'+dayTrackerMarkup(entries)+'</details>':dayTrackerMarkup(entries))+
      '<section class="personal-section trend-left"><h2>Participation and wellbeing</h2>'+barChart(['Days with activities','Days with a worse factor'],display.map(formatDate),participation,false)+'</section>'+
      '<section class="personal-section trend-right"><h2>Support hours</h2>'+barChart(['My recorded hours','Hours in worker notes'],display.map(formatDate),supportHours,false)+'</section>'+
      '<section class="personal-section"><h2>Appointment effectiveness</h2>'+(names.length?barChart(['Helpful','Partly helpful','Not helpful or harder','Too early to tell'],names.map(x=>x),names.map(name=>({values:['helpful','partly','not_helpful','unknown'].map(k=>appointments.filter(a=>a.name===name&&(k==='not_helpful'?['not_helpful','worse'].includes(a.effect):a.effect===k)).length)})),false)+appointments.map(a=>'<details><summary>'+safe(formatDate(a.date))+' · '+safe(a.name)+' · '+safe(effects[a.effect]||effects.unknown)+'</summary><p>'+safe(a.outcome)+'</p></details>').join(''):'<p class="personal-meta">No recorded appointment outcomes in this period.</p>')+'</section>';
  }
  function handoverPreviewMarkup(p){
    const resend=lateHandoverMode==='resend';
    const scheduledSent=p.scheduled==='sent',checkScheduled=p.scheduled==='check_delivery';
    const checkLate=p.deliveryUncertain,blocked=p.alreadySent||checkLate||checkScheduled;
    const scheduled=scheduledSent?'Sent':checkScheduled?'Check delivery':p.scheduled==='completed'?'Sending not confirmed':'Status unknown';
    const late=p.alreadySent?'Already sent':checkLate?'Check delivery':'Preview only';
    const warning=checkScheduled||checkLate?'Delivery is uncertain. Check the earlier email before trying again.':
      p.alreadySent?'':scheduledSent?'This will send a second handover.':
      'The scheduled handover may already have gone out. Check before sending another email.';
    const status='<dl class="handover-status">'+
      '<div class="'+(scheduledSent?'sent':checkScheduled?'check':'')+'"><dt>Scheduled email</dt><dd>'+scheduled+'</dd></div>'+
      '<div class="'+(p.alreadySent?'sent':checkLate?'check':'')+'"><dt>Late email</dt><dd>'+late+'</dd></div></dl>';
    return status+(warning?'<p class="handover-warning" role="alert">'+warning+'</p>':'')+
      '<div class="handover-preview"><h3>'+(resend?'Updated email preview':'Late email preview')+'</h3>'+
      '<p class="handover-help">Saved My day wording for '+safe(formatRecordDay(p.date))+'. This sends to the verified next recipient, not necessarily the original recipients, and does not replay worker notes.</p>'+
      nextHandoverPreview({date:p.date,recipient:p.recipient,workers:[],lines:p.lines,panel:p.panel})+
      '<button type="button" class="personal-action primary" data-late-confirm '+(lateHandoverBusy||blocked?'disabled':'')+'>'+(resend?'Resend updated My day email':'Send late email')+'</button></div>';
  }
  function lateHandoverMarkup(fixedDate=''){
    const date=fixedDate||lateHandoverDate||today(),p=lateHandoverPreview&&lateHandoverPreview.date===date?lateHandoverPreview:null;
    const previous=new Date(today()+'T12:00:00Z');previous.setUTCDate(previous.getUTCDate()-1);
    const yesterday=previous.toISOString().slice(0,10);
    const picker=fixedDate?'<strong>'+safe(formatRecordDay(fixedDate))+'</strong>':
      '<label>Date<select data-late-date>'+[today(),yesterday].map(day=>'<option value="'+safe(day)+'" '+(date===day?'selected':'')+'>'+safe(formatRecordDay(day))+'</option>').join('')+'</select></label>';
    return '<section class="personal-section handover-section" data-late-email-panel>'+(fixedDate?'<h2>Sent and scheduled</h2>':'')+
      (p?'':'<p class="handover-help">Check yesterday anytime, or today from 9 pm Melbourne time.</p>')+
      '<div class="handover-tools">'+picker+'<button type="button" class="personal-action" data-late-preview '+(lateHandoverBusy?'disabled':'')+'>'+(lateHandoverMode==='resend'?'Preview updated email':'Preview late email')+'</button></div>'+
      '<p role="status">'+(p&&!lateHandoverBusy?'':safe(lateHandoverMessage))+'</p>'+(p?handoverPreviewMarkup(p):'')+'</section>';
  }
  async function lateHandoverAction(send){
    if(lateHandoverBusy)return;
    if(dirty){lateHandoverMessage='Save changes first.';draw();return;}
    if(!financeToken){financeLockView();return;}
    const date=recordsTab==='day'&&dailyDraft?dailyDraft.date:lateHandoverDate||today(),p=lateHandoverPreview;
    if(send&&(!p||p.date!==date||p.alreadySent||p.deliveryUncertain||p.scheduled==='check_delivery'||!confirm((lateHandoverMode==='resend'?'Resend the updated My day handover':'Send this late My day handover')+' for '+formatRecordDay(date)+' to '+p.recipient+'? This sends your saved My day wording to the verified next recipient without replaying worker notes. This may be an additional email.')))return;
    const requestVersion=version;lateHandoverBusy=true;lateHandoverMessage=send?'Sending…':'Checking recipient…';draw();
    try{
      const result=await rpc(send?'LateHandoverSend':'LateHandoverPreview',send?[date,p.fingerprint,p.recipientKey]:[date]);
      if(requestVersion!==version||view!=='personal')return;
      if(send){lateHandoverPreview=null;lateHandoverMessage=result?.sent?(result.alreadySent?'This email was already sent.':(lateHandoverMode==='resend'?'Updated email sent to ':'Late email sent to ')+result.recipient+'.'):'Delivery not confirmed. Check before retrying.';}
      else{lateHandoverPreview=result;lateHandoverMessage=result.alreadySent?'This email was already sent.':result.deliveryUncertain?'Check previous delivery before retrying.':'';}
    }catch(e){if(requestVersion===version&&view==='personal'){lateHandoverPreview=null;lateHandoverMessage=e.message||'Delivery not confirmed. Check before retrying.';}}
    finally{if(requestVersion===version&&view==='personal'){lateHandoverBusy=false;draw();}}
  }
  function handoverDatePlus(day,offset){
    const d=new Date(day+'T12:00:00Z');
    d.setUTCDate(d.getUTCDate()+offset);
    return d.toISOString().slice(0,10);
  }
  function handoverDates(day,hour){
    const sunday=handoverDatePlus(weekKey(day),6);
    return {next:hour>=21?handoverDatePlus(day,1):day,sunday:day===sunday&&hour>=14?handoverDatePlus(sunday,7):sunday};
  }
  // Use only the fields included by lib/handover.mjs. Opening this preview must
  // never generate a share link or include the rest of the private day form.
  function previewDayPanel(d){
    const date=d.date,mood=moodSelection(d.extraDay?.mood),shade=mood?moodColor(mood):'';
    const e=d.extraDay||{},r=d.ratings||{},c=d.choices||{},rows=[];
    const pick=(list,value)=>list.includes(value)?value:'';
    const add=(label,value)=>{if(typeof value==='string'&&value)rows.push({label,value});};
    const list=(allowed,values)=>Array.isArray(values)?[...new Set(values.filter(v=>allowed.includes(v)))].join(', '):'';
    const moodNotes = [d.notes?.wellbeing, e.notes?.mood]
      .filter(note => typeof note === 'string')
      .map(note => note.trim())
      .filter(Boolean);
    add('Mood notes', [...new Set(moodNotes)].join('\n\n'));
    if(typeof d.notes?.priorities==='string')add('Task details',d.notes.priorities.trim());
    add('Emotional regulation',pick(['Harder','A bit harder','Usual','A bit easier','Easier'],r.regulation));
    add('Sleep',pick(['Poor','Restless','Usual','Good','Restorative'],r.sleep));
    add('Energy',({'More':'Lower','A bit more':'A bit lower','Usual':'Usual','A bit less':'A bit higher','Less':'Higher'})[r.fatigue]||'');
    add('Medication, daytime',pick(['None','Once','Twice or more'],e.medicationDaytime));
    add('Medication, last night',pick(['None','Took at a reasonable time','Took late','Not enough'],e.medicationSleep));
    add('Risks',list(['Physical injury','Not eating or drinking enough','Feeling distressed and existential dread','Isolating myself or not going out','Pain getting worse','Difficulty communicating','Not showering or looking after myself','Unhelpful hyperfixating'],e.risks));
    add('Worry reasons',recordedWorryReasons(e).join(', '));
    if(Array.isArray(d.handoverTextFields)&&d.handoverTextFields.includes('extraDay.notes.risks')&&typeof e.notes?.risks==='string')add('Worry details',e.notes.risks.trim());
    const achievement=handoverAchievement(d);
    if(achievement)rows.push({label:'Achieved',...achievement});
    add('To do',list(['Emails, replies and messages','NDIS admin','Food preparation','Groceries','Cleaning and tidying','Professional participation','Organising an appointment','Finances','Making appointments','Domestic chores','Laundry','Dog walk','Self care','Getting out','Showering','Getting dressed','Preparing food','Making calls','Work','Creative projects','Social commitments','Making decisions'],c.priorities));
    add('Anxiety',Number.isInteger(d.anxiety)&&d.anxiety>=1&&d.anxiety<=5?['','None','Mild','Moderate','High','Overwhelming'][d.anxiety]:'');
    add('Pace',pick(['A slower pace','My usual pace','A faster pace','Decide on the day'],c.pace?.[0]));
    add('Approach',pick(["Wait until I bring it up, or write for the next person.","Wait until I bring it up.","Offer to actively help me.","Mention it, expect hesitation.","Ask if I feel up to it and set a timer.","Bring enthusiasm and support."],d.approach));
    return shade||rows.length?{date,shade,rows}:null;
  }
  const handoverNoteId=n=>String(n?.submissionId||n?.submissionID||'').trim();
  const handoverNoteRow=n=>String(n?.row??'').trim();
  const handoverDenied=n=>[n?.consent,n?.sendToNext,n?.shareHandover].some(v=>/^(false|no|0)$/i.test(String(v??'').trim()));
  const worthyText=n=>{const value=typeof n?.worthNoting==='string'?n.worthNoting.trim():'';return /^n\/a$/i.test(value)?'':value;};
  const workerDateKey=n=>noteDate(n)+'|'+dayWorkerKey(n.worker);
  function previewNoteSource(source){
    return [...(Array.isArray(source?.notes)?source.notes:[]),...(Array.isArray(source?.calendar?.supportNotes)?source.calendar.supportNotes:[])];
  }
  function mergeHandoverNotes(notes){
    const identified=new Map(),other=new Map();
    for(const n of notes){
      if(!n||!noteDate(n)||!dayWorkerKey(n.worker))continue;
      const identity=handoverNoteRow(n)?'row:'+handoverNoteRow(n):handoverNoteId(n)?'id:'+handoverNoteId(n):'';
      const key=workerDateKey(n)+'|'+(identity||JSON.stringify([n.hours??'',worthyText(n),n.text||n.detail||'']));
      const map=identity?identified:other,prior=map.get(key);
      if(!prior){map.set(key,{...n});continue;}
      const a=worthyText(prior),b=worthyText(n);
      // Never choose between conflicting note texts or submission IDs.
      const conflict=prior.previewConflict||!!(a&&b&&a!==b)||!!(handoverNoteId(prior)&&handoverNoteId(n)&&handoverNoteId(prior)!==handoverNoteId(n));
      map.set(key,{...n,...prior,submissionId:handoverNoteId(prior)||handoverNoteId(n),worthNoting:conflict?'':a||b,previewConflict:conflict,shareHandover:handoverDenied(prior)||handoverDenied(n)?false:(prior.shareHandover??n.shareHandover)});
    }
    // Unidentified copies cannot displace a uniquely identified original.
    const found=[...identified.values()],signatures=new Set(found.map(n=>JSON.stringify([workerDateKey(n),n.hours??'',worthyText(n),n.text||n.detail||''])));
    return [...found,...[...other.values()].filter(n=>!signatures.has(JSON.stringify([workerDateKey(n),n.hours??'',worthyText(n),n.text||n.detail||''])))];
  }
  function handoverPreviewNotes(){return mergeHandoverNotes([...previewNoteSource(monthSourceData),...previewNoteSource(data)]);}
  function handoverWorkers(records,notes){
    const byShift=new Map(),counts=new Map();
    for(const n of mergeHandoverNotes(notes)){
      const k=workerDateKey(n);
      if(!byShift.has(k))byShift.set(k,[]);
      byShift.get(k).push(n);
    }
    for(const h of records)if(h)counts.set(workerDateKey(h),(counts.get(workerDateKey(h))||0)+1);
    return records.flatMap(h=>{
      if(!h||handoverDenied(h)||!String(h.comment||'').trim())return [];
      const k=workerDateKey(h),candidates=byShift.get(k)||[];
      // Match the sender's verified submission first. Older snapshots omit IDs;
      // a date/author fallback is allowed only when the pairing is unique.
      const row=String(h.noteRow??h.shiftNoteRow??'').trim();
      const identified=handoverNoteId(h)&&candidates.some(handoverNoteId);
      const matched=identified?candidates.filter(n=>handoverNoteId(n)===handoverNoteId(h)):
        row?candidates.filter(n=>handoverNoteRow(n)===row):counts.get(k)===1?candidates:[];
      const note=matched.length===1?matched[0]:null;
      if(note&&handoverDenied(note))return [];
      const written=note?.previewConflict?'':worthyText(note)||worthyText(h);
      return [{...h,written,previewNoteRow:note?handoverNoteRow(note):'',previewNoteId:note?handoverNoteId(note):''}];
    });
  }
  function unmatchedWorthNoting(date,notes,workers){
    if(!date)return [];
    return mergeHandoverNotes(notes).filter(n=>noteDate(n)===date&&!handoverDenied(n)&&!n.previewConflict&&worthyText(n)&&
      !workers.some(h=>(h.previewNoteRow&&h.previewNoteRow===handoverNoteRow(n))||(h.previewNoteId&&h.previewNoteId===handoverNoteId(n))||
        (workerDateKey(h)===workerDateKey(n)&&h.written===worthyText(n))));
  }
  function previewComments(){
    return monthSourceData?.handovers||data?.handovers||[];
  }
  function dayMailItem(day,workers,notes=[]){
    return {day,date:day.date,lines:editedHandoverLines(day),panel:previewDayPanel(day),workers,noteReference:unmatchedWorthNoting(day.date,notes,workers)};
  }
  function dayMailMarkup(day){
    const shifts=previewShifts?.date===day.date?previewShifts:null;
    const notes=shifts?.notes||handoverPreviewNotes();
    const workers=shifts?.workers||handoverWorkers(previewComments().filter(h=>h&&noteDate(h)===day.date),notes);
    const notice=shifts?.message?'<p class="journal-hint" role="status">'+safe(shifts.message)+'</p>':'';
    return notice+nextHandoverPreview(dayMailItem({...day,handoverOverride:editableHandoverText(day)},workers,notes));
  }
  function refreshDayMail(mail){
    if(!mail||!dailyDraft)return;
    const open=mail.querySelector('.mail-more')?.open;
    mail.innerHTML=dayMailMarkup(dailyDraft);
    const more=mail.querySelector('.mail-more');
    if(open&&more)more.open=true;
  }
  function loadPreviewShifts(date){
    if(!window.google?.script?.run||!allowed||previewShifts?.date===date)return;
    const request={date,message:'Checking worker messages and shift notes.'};
    previewShifts=request;
    refreshDayMail(document.querySelector('#personal-space [data-day-mail]'));
    const finish=result=>{
      if(previewShifts!==request||!allowed||view!=='personal'||recordsTab!=='day'||!showDayPreview||dailyDraft?.date!==date)return;
      const hasComments=Array.isArray(result?.handovers),hasNotes=Array.isArray(result?.notes)||Array.isArray(result?.calendar?.supportNotes);
      if(hasComments||hasNotes){
        const comments=hasComments?result.handovers.filter(h=>h&&noteDate(h)===date):[];
        request.notes=hasNotes?mergeHandoverNotes(previewNoteSource(result)):handoverPreviewNotes();
        request.workers=handoverWorkers(comments,request.notes);
        request.message=hasComments&&hasNotes?'':'Some worker messages or shift notes could not be verified. This preview may be incomplete.';
      }else request.message='Worker messages and shift notes could not be checked. This preview may be incomplete.';
      refreshDayMail(document.querySelector('#personal-space [data-day-mail]'));
    };
    try{google.script.run.withSuccessHandler(finish).withFailureHandler(()=>finish(null)).SUPPORT_APP_data('',date.slice(0,7));}
    catch{finish(null);}
  }
  function hasHandover(item){return !!(item.lines?.length||item.panel||item.workers?.length);}
  function savedHandovers(next){
    const groups=new Map(),undated=[],notes=handoverPreviewNotes();
    function group(date){
      if(!groups.has(date))groups.set(date,{date,workers:[],lines:[]});
      return groups.get(date);
    }
    for(const day of dayEntries(rows.filter(row=>row.status==='done'))){
      if(day.date>next||groups.has(day.date))continue;
      groups.set(day.date,dayMailItem(day,[]));
    }
    for(const record of handoverWorkers(previewComments(),notes)){
      const day=noteDate(record);
      if(!day){undated.push({date:'',workers:[record],lines:[]});continue;}
      if(day<=next)group(day).workers.push(record);
    }
    const upcoming=group(next);
    for(const item of groups.values())item.noteReference=unmatchedWorthNoting(item.date,notes,item.workers);
    const past=[...groups.values()].filter(item=>item.date<next&&hasHandover(item))
      .sort((a,b)=>b.date.localeCompare(a.date));
    return {upcoming,last:past[0],older:past.slice(1).concat(undated)};
  }
  function mailGreeting(name){
    const plural=/,| and /.test(name);
    return 'Hi '+(name||'there')+', as you are, or were, the next '+(plural?'people':'person')+
      ' to see Georgia and Myra, you are the chosen '+(plural?'ones':'one')+' to receive this note.';
  }
  function mailShiftLabel(date){
    const day=new Date(date+'T12:00:00Z');
    if(!date||!Number.isFinite(day.getTime()))return '';
    const weekday=day.toLocaleDateString('en-AU',{weekday:'long',timeZone:'UTC'});
    const stamp=day.getUTCDate()+' '+day.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'});
    return 'After seeing Georgia on '+weekday+' ('+stamp+'), ';
  }
  function mailDetails(panel,workers){
    const noteLabels={Sleep:"Last night's sleep",Risks:'Worries','Worry reasons':'Reasons','Worry details':'Reason details'};
    const fields=(panel?.rows||[]).filter(r=>!['Risks','Worry reasons','Worry details'].includes(r.label)).map(r=>[r.label==='Achieved'?(r.heading||'What I achieved'):(noteLabels[r.label]||r.label),r.value]);
    if(!fields.length&&!workers.length)return '';
    const workerRows=workers.map(h=>[h.worker||'Worker not recorded',[h.comment,h.written].filter(Boolean).join('\n\n')]);
    const group=(heading,rows)=>rows.length?'<h4>'+safe(heading)+'</h4><dl class="handover-fields">'+
      rows.map(([label,value])=>'<div><dt>'+safe(label)+'</dt><dd>'+safe(value)+'</dd></div>').join('')+'</dl>':'';
    return '<details class="mail-more"><summary>More about the day</summary>'+
      group('Day notes',fields)+group('Worker notes',workerRows)+'</details>';
  }
  function shiftNoteReferenceHTML(item){
    const notes=item.noteReference||[];
    if(!notes.length)return '';
    return '<section class="handover-note-reference"><h4>Things worth noting</h4><p class="handover-help">No matching handover message was verified for these shift notes. They are visible here for you, not included in the email preview.</p>'+
      notes.map(n=>'<div><p>'+safe(mailShiftLabel(item.date)+(n.worker||'Worker not recorded')+' wrote in their notes:')+'</p><blockquote>'+safe(worthyText(n))+'</blockquote></div>').join('')+'</section>';
  }
  function nextHandoverPreview(item,archived=false){
    const {date,workers=[],lines=[],panel}=item;
    const reference=shiftNoteReferenceHTML(item);
    if(!hasHandover(item))return '<p class="handover-help">No handover text has been saved for this date.</p>'+reference;
    const name=item.recipient??dayHandoverRecipients.get(date)?.name??'';
    const live=!archived&&item.recipient==null;
    const greeting=archived?'':'<p'+(live?' data-handover-recipient="'+safe(date)+'"':'')+'>'+safe(mailGreeting(name))+'</p>';
    const quote=value=>'<div class="mail-quote">'+safe(String(value).trim())+'</div>';
    const byline=workers.length?mailShiftLabel(date):'';
    const speaker=h=>'<p>'+safe(byline+(h.worker||'Worker not recorded'))+' wanted to mention:</p>';
    const intro=greeting?'<div class="mail-intro">'+greeting+'</div>':'';
    const workerMarkup=workers.map(h=>speaker(h)+quote(h.comment)+
      (h.written?'<p>They also wrote in their notes:</p>'+quote(h.written):'')).join('');
    const notes=workerMarkup||reference?'<div class="mail-notes">'+workerMarkup+reference+'</div>':'';
    const shade=/^#[a-f0-9]{6}$/i.test(panel?.shade)?panel.shade:'';
    const swatch=shade?'<div class="mail-swatch"><div class="mail-subheading">This day&#39;s shade of blue</div><span role="img" aria-label="'+shade+'" style="--mail-shade:'+shade+'"></span></div>':'';
    const box=swatch||lines.length?'<div class="mail-panel">'+handoverPanelMarkup(lines,swatch)+'</div>':'';
    return '<article class="handover-mail"><div class="mail-layout'+(notes&&box?' with-panel':'')+'">'+
      intro+notes+box+'</div>'+mailDetails(panel,workers)+'</article>';
  }
  // Render the actual sender's HTML, in an isolated, script-disabled email frame.
  function weeklyFrameHTML(html){
    const doc='<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0">'+html+'</body></html>';
    const attr=doc.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    return '<iframe class="weekly-email-frame" title="Actual Sunday email preview" sandbox="allow-same-origin" srcdoc="'+attr+'"></iframe>';
  }
  function weeklyTaskEditorMarkup(sunday,p){
    const task=weeklyTaskEditor;
    if(!task||task.date!==sunday)return '';
    const list=Array.isArray(task.tasks)?task.tasks:Array.isArray(p?.tasks)?p.tasks:[];
    const items=list.map(item=>'<li style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0"><span>'+safe(item.text)+'</span><button type="button" class="personal-action" data-remove-weekly-task="'+safe(item.id)+'" '+(task.busy?'disabled':'')+'>Remove</button></li>').join('');
    return '<section class="handover-options" style="padding:12px;border:1px solid #bdd4dc;border-radius:8px"><h3>Tasks for the upcoming week</h3><div class="handover-help">Only included in the Sunday email, not in Google Calendar.</div>'+
      (items?'<ul style="padding:0;list-style:none;margin:8px 0">'+items+'</ul>':'')+
      '<form data-weekly-task-form class="personal-form"><label>Task<input data-weekly-task-text type="text" maxlength="240" required value="'+safe(task.text)+'" '+(task.busy?'disabled':'')+'></label><div class="handover-tools"><button type="submit" class="personal-action primary" '+(task.busy?'disabled':'')+'>'+(task.busy?'Saving…':'Add task')+'</button><button type="button" class="personal-action" data-close-weekly-task '+(task.busy?'disabled':'')+'>Close</button></div></form>'+
      (task.message?'<p role="status">'+safe(task.message)+'</p>':'')+'</section>';
  }
  async function saveWeeklyTask(change){
    const task=weeklyTaskEditor;if(!task||task.busy||!financeToken||recordsTab!=='messages')return;
    const session=financeToken,requestVersion=version;
    task.busy=true;task.message='';draw();
    try{
      const result=await rpc('WeeklyTaskSave',[task.date,change]);
      if(weeklyTaskEditor!==task||session!==financeToken||requestVersion!==version)return;
      if(result?.date!==task.date||result.saved!==true||!Array.isArray(result.tasks))throw Error('The task save could not be confirmed.');
      task.tasks=result.tasks;task.text='';task.id=crypto.randomUUID();task.message='Saved. The Sunday email preview is being refreshed.';
      weeklyPreview=null;
    }catch(error){if(weeklyTaskEditor===task)task.message=error.message||'Task not saved.';}
    finally{if(weeklyTaskEditor===task&&session===financeToken&&requestVersion===version){task.busy=false;draw();if(!weeklyPreview)loadWeeklyPreview(task.date,true);}}
  }
  function sundayEmailPreview(sunday){
    const p=weeklyPreview?.date===sunday?weeklyPreview:null;
    const messages=Array.isArray(p?.messages)?p.messages:[];
    const selected=messages[weeklyRecipient]||messages[0];
    const refresh='<button type="button" class="personal-action" data-weekly-refresh="'+safe(sunday)+'" '+(p?.loading?'disabled':'')+'>Refresh preview</button>';
    const selector=selected?'<label>Preview for <select data-weekly-recipient>'+messages.map((m,i)=>'<option value="'+i+'" '+(m===selected?'selected':'')+'>'+safe(m.recipient)+'</option>').join('')+'</select></label>':'';
    const tools='<div class="handover-tools">'+selector+refresh+'</div>';
    const body=selected?'<p><strong>Subject</strong> '+safe(selected.subject)+'</p>'+weeklyFrameHTML(selected.htmlBody):
      '<p role="status">'+safe(p?.error||(!p||p.loading?'Loading actual Sunday email preview…':'No verified recipients for this Sunday.'))+'</p>';
    const warning=p?.reviewCount?'<p class="handover-warning">Some shift records need review. The preview includes only the sender’s verified information.</p>':'';
    return '<article class="weekly-preview" data-weekly-preview-date="'+safe(sunday)+'">'+tools+weeklyTaskEditorMarkup(sunday,p)+warning+body+'</article>';
  }
  async function loadWeeklyPreview(date,force=false){
    if(loading||!financeToken||recordsTab!=='messages'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||(!force&&weeklyPreview?.date===date)||weeklyPreview?.loading)return;
    const session=financeToken,requestVersion=version,request={date,loading:true},old=weeklyPreview;
    if(old?.date!==date)weeklyRecipient=0;
    weeklyPreview=request;
    const outlet=document.querySelector('#personal-space [data-weekly-preview-date]');
    if(outlet?.dataset.weeklyPreviewDate===date)draw();
    try{
      const result=await rpc('WeeklyPreview',[date]);
      if(weeklyPreview!==request||session!==financeToken||requestVersion!==version)return;
      if(result?.date!==date||!Array.isArray(result.messages))throw Error('The actual Sunday email could not be verified.');
      weeklyPreview={...result,loading:false};
      if(weeklyTaskEditor?.date===date&&Array.isArray(result.tasks)){weeklyTaskEditor.tasks=result.tasks;if(weeklyTaskEditor.message.startsWith('Saved.'))weeklyTaskEditor.message='Saved. Preview updated.';}
      if(weeklyRecipient>=result.messages.length)weeklyRecipient=0;
    }catch(error){
      if(weeklyPreview===request&&session===financeToken&&requestVersion===version)weeklyPreview={date,error:error.message||'Preview unavailable.',loading:false};
    }
    if(view==='personal'&&recordsTab==='messages'&&session===financeToken&&requestVersion===version)draw();
  }
  function sizeWeeklyFrame(frame){
    if(!frame)return;
    const resize=()=>{try{const body=frame.contentDocument?.body;if(body)frame.style.height=Math.max(160,body.scrollHeight+8)+'px';}catch{}};
    frame.addEventListener('load',resize,{once:true});resize();
  }
  function canSendHandoverDate(date,day,hour){
    return date===handoverDatePlus(day,-1)||(date===day&&hour>=21);
  }
  function handoverEmailActions(item,day,hour,delivery=false){
    if(!item||!/^\d{4}-\d{2}-\d{2}$/.test(item.date)||item.date>day)return '';
    const date=safe(item.date),record=safe(item.day?.id||'');
    const edit='<button type="button" class="personal-action" data-edit-email="'+date+'" data-day-id="'+record+'">Edit</button>';
    const ready=!!item.day&&hasHandover(item)&&canSendHandoverDate(item.date,day,hour);
    const at=ready&&!lateHandoverBusy?'':' disabled title="'+safe(lateHandoverBusy?'Checking delivery':!item.day?'Save My day first':'Available yesterday or today after 9 pm')+'"';
    const send=delivery?'<button type="button" class="personal-action" data-email-send="resend" data-email-date="'+date+'"'+at+'>Resend (updated)</button>'+
      '<button type="button" class="personal-action" data-email-send="late" data-email-date="'+date+'"'+at+'>Send late</button>':'';
    return '<div class="handover-tools handover-quick-actions" aria-label="Handover actions for '+safe(formatRecordDay(item.date))+'">'+send+edit+'</div>';
  }
  function messageMarkup(hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Australia/Melbourne',hour:'2-digit',hourCycle:'h23'}).format(new Date()))){
    const day=today(),{next,sunday}=handoverDates(day,hour);
    const saved=savedHandovers(next);
    // After the cutoff, keep today's saved preview accessible without assuming delivery.
    const canChoose=day!==next&&saved.last?.date===day;
    const useToday=canChoose&&(previewDate===day||(previewDate!==next&&!hasHandover(saved.upcoming)));
    const {upcoming,last,older}=useToday?{upcoming:saved.last,last:saved.older[0]?.date?saved.older[0]:null,older:saved.older.slice(saved.older[0]?.date?1:0)}:saved;
    const picker=canChoose?'<div class="handover-tools"><label>Preview date<select data-preview-date>'+
      [day,next].map(date=>'<option value="'+date+'" '+(date===upcoming.date?'selected':'')+'>'+safe(formatRecordDay(date))+'</option>').join('')+'</select></label></div>':'';
    const timing=useToday?'Saved preview. Delivery has not been checked.':safe(formatRecordDay(next))+' at 9 pm Melbourne time. Preview only, not sent.';
    const current=weekKey(day),recent=dayEntries().filter(d=>d.date>=current&&d.date<=day);
    const edit=id=>'<button type="button" class="personal-action" data-edit-draft="'+safe(id)+'">Edit saved day</button>';
    function selections(target){
      const content=recent.map(d=>{
        const text=sharedDay(d,target);
        return text?'<article class="handover-draft"><h3>'+safe(formatDate(d.date))+'</h3><p class="handover-text">'+safe(text)+'</p>'+edit(d.id)+'</article>':'';
      }).join('');
      return content?'<details class="handover-options"><summary>Previous '+(target==='handover'?'handover':'Sunday email')+' selections</summary>'+
        '<p class="handover-help">Saved separately from the preview.</p>'+content+'<button type="button" class="personal-action" data-copy-draft="'+target+'">Copy draft</button></details>':'';
    }
    const sentLink=(query,label)=>'<a class="handover-link" target="_blank" rel="noopener noreferrer" href="https://mail.google.com/mail/u/0/#search/'+encodeURIComponent('in:sent -subject:test '+query)+'">'+label+'</a>';
    const sent=sentLink('subject:"A note from"','Find sent handovers in Gmail');
    const weekly=sentLink('{subject:"A nudge toward the upcoming week" subject:"An annoying nudge to catch up"}','Find Sunday emails in Gmail');
    const lateOpen=lateHandoverBusy||lateHandoverPreview||lateHandoverMessage||lateHandoverDate;
    const history=older.map(item=>{
      const names=[...new Set([...(item.lines.length||item.panel?['Georgia']:[]),...item.workers.map(h=>h.worker||'Worker not recorded')])];
      return '<details><summary><span><strong>'+safe(item.date?formatDate(item.date):item.workers[0].date||'Date not recorded')+'</strong> <span>'+
        safe(names.join(', '))+'</span></span></summary><div class="handover-archive">'+nextHandoverPreview(item,true)+handoverEmailActions(item,day,hour,canSendHandoverDate(item.date,day,hour))+'</div></details>';
    }).join('');
    return '<section class="personal-section handover-section"><h2>Next handover email</h2>'+
      picker+'<p class="handover-help">'+timing+'</p>'+
      handoverEmailActions(upcoming,day,hour,canSendHandoverDate(upcoming.date,day,hour))+nextHandoverPreview(upcoming)+selections('handover')+'</section>'+
      '<section class="personal-section handover-section"><h2>Last handover</h2>'+
      (last?'<p class="handover-help">Saved for '+safe(formatDate(last.date))+'. The sent email may differ.</p>'+handoverEmailActions(last,day,hour,true)+nextHandoverPreview(last,true):'<p>No previous handover is loaded.</p>')+
      sent+'<details class="handover-options"'+(lateOpen?' open':'')+'><summary>Check delivery or send a late email</summary>'+lateHandoverMarkup()+'</details></section>'+
      '<section class="personal-section handover-section"><header><h2>Upcoming Sunday email</h2><div class="handover-tools"><button type="button" class="personal-action" data-add-email-event="'+safe(handoverDatePlus(sunday,1))+'">Add event</button><button type="button" class="personal-action" data-add-email-task="'+safe(sunday)+'">Add task</button></div></header>'+
      '<p class="handover-help">'+safe(formatRecordDay(sunday))+'. Preview only.</p>'+
      sundayEmailPreview(sunday)+selections('sunday')+'</section>'+
      '<section class="personal-section handover-section"><h2>Handover history</h2>'+
      '<p class="handover-help">Saved previews, not delivery receipts.</p>'+
      (history?'<div class="handover-list">'+history+'</div>':'<p>No earlier handovers are loaded.</p>')+'<div class="handover-tools">'+sent+weekly+'</div></section>';
  }
  function exportReview(){
    const entries=dayEntries().filter(d=>d.date>=weekKeys(trendPeriod)[0]&&!excludedDays.has(d.id));
    const kept=reviewEntries().filter(m=>!excludedExport.has(m.id));
    const root=document.getElementById('personal-space');
    const titles=['Trends in wellbeing','My observations and worker observations','Participation and wellbeing','Support hours','Appointment effectiveness','Goals and risks'];
    const flags=['Weekly trends','Differences in observations','Participation and wellbeing','Support hours','Appointment effectiveness','Goals and risks'];
    const chartTitle=el=>el.dataset.exportTitle||el.querySelector('h2')?.textContent;
    const charts=Array.from(root.querySelectorAll('#records-tab-content .personal-section:not(.trend-header)')).filter(el=>titles.includes(chartTitle(el))).filter(el=>exportParts.has(flags[titles.indexOf(chartTitle(el))])).map(el=>{const copy=el.cloneNode(true);copy.querySelectorAll('button,input,select').forEach(x=>x.remove());if(el.querySelector('h2')?.textContent==='Goals and risks')copy.querySelectorAll('details').forEach(x=>x.remove());return copy.outerHTML;}).join('');
    const extracts=kept.map(m=>'<article><h3>'+safe(m.factor)+' · '+safe(formatDate(m.date))+'</h3><p>My record: '+safe(m.personal)+'</p><blockquote>'+safe(m.sentence)+'</blockquote><p>'+safe(m.worker)+(m.noteRow?' · <a href="'+location.origin+'/note.html?noteRow='+Number(m.noteRow)+'">Original record</a>':'')+'</p></article>').join('');
    const own=exportParts.has('My daily records')?entries.map(d=>'<article><h3>'+safe(formatDate(d.date))+'</h3><pre>'+safe(daySections(exportPrivateObservations?d:{...d,notes:{...d.notes,observation:''},choices:{...d.choices,observations:[]}}).filter(Boolean).join('\n\n'))+'</pre></article>').join(''):'';
    const html='<!doctype html><meta charset="utf-8"><title>My NDIS review evidence</title><style>body{font-family:system-ui;color:#24484c;max-width:1000px;margin:2rem auto;padding:1rem}article,section{break-inside:avoid;margin:1rem 0}pre,p,blockquote{white-space:pre-wrap}.records-chart-row{display:grid;grid-template-columns:170px 1fr;gap:8px}.records-chart-track{height:14px;position:relative;background:#f0f4f3;margin:3px}.records-bar{position:absolute;height:10px;top:2px}.records-chart-legend{display:flex;gap:12px}.records-chart-legend i{display:inline-block;width:10px;height:10px}.records-chart-axis{display:none}.records-chart-missing{font-size:10px}.trend-plot{display:block;width:100%;height:auto}.trend-legend{display:flex;flex-wrap:wrap;gap:8px;font-size:12px}.trend-legend i{display:inline-block;width:10px;height:10px;margin-right:4px}</style><h1>My NDIS review evidence</h1><p>Period: '+safe(formatDate(weekKeys(trendPeriod)[0]))+' to '+safe(formatDate(today()))+'</p>'+charts+'<h2>Selected evidence extracts</h2>'+extracts+own;
    const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='My NDIS review evidence.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function recordsMainTab(active){
    if(active==='day'||active==='messages')return active;
    if(active==='notes'||active==='saved'||(active==='review'&&reviewSection==='summaries'))return 'notes';
    if(active==='pack'||(active==='review'&&reviewSection==='pack'))return 'pack';
    return 'review';
  }
  function tabsMarkup(active){
    const main=recordsMainTab(active),titles={review:'Records overview',notes:'Saved notes and summaries',messages:'Handovers and emails'};
    return '<nav class="records-tabs" aria-label="Georgia’s Records">'+recordTabs.map(([key,label])=>
      '<button type="button" data-record-tab="'+key+'" title="'+safe(titles[key]||label)+'" '+(main===key?'aria-current="page"':'')+'>'+safe(label)+'</button>').join('')+'</nav>';
  }
  function recordsHeader(active){
    if(!financeToken)return '';
    return '<div class="records-shared-header">'+tabsMarkup(active)+'</div>';
  }
  function switchRecordsTab(key){
    if(!financeToken||(!recordTabs.some(t=>t[0]===key)&&!['trends','saved','experience'].includes(key))||saving)return;
    if(view!=='personal'){window.go('personal',key);return;}
    selectRecordsPage(key);draw();if(recordsTab==='review')loadNdisSummary();
  }
  function bindRecordsHeader(root){
    root.querySelectorAll('[data-record-tab]').forEach(b=>b.onclick=()=>{
      switchRecordsTab(b.dataset.recordTab);
      document.querySelector('#records-personal-header [aria-current="page"]')?.focus({preventScroll:true});
    });
    const monthInput=root.querySelector('[data-record-month]');if(monthInput)monthInput.onchange=e=>{if(!e.target.value)return;if(view==='personal'){journalMonthKey=e.target.value;loadNdisSummary(true);}else loadAppMonth(e.target.value);};
  }
  async function mountPrivateReview(outlet){
    if(!outlet||!allowed||!financeToken||!loadedWithFinance||recordsTab!=='review')return;
    const request=++reviewRenderId,session=financeToken;
    const host=reviewHost||(reviewHost=document.createElement('div'));
    outlet.replaceWith(host);
    const active=()=>request===reviewRenderId&&host===reviewHost&&host.isConnected&&view==='personal'&&recordsTab==='review'&&allowed&&loaded&&loadedWithFinance&&session===financeToken;
    function openDay(date=today(),id){
      if(!active()||saving||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today())return;
      const day=dayDraftFor(date,rows,id);
      if(id&&day.id!==id)return;
      if(dailyDraft?.id!==day.id){
        if(dirty&&!confirm('Discard unsaved changes and open another day?'))return;
        dailyDraft=day;dirty=false;dayTextOpen.clear();showDayPreview=false;showLateDayPreview=false;lateHandoverPreview=null;
      }
      recordsTab='day';dayMessage='';error='';draw();document.getElementById('title')?.focus();
    }
    try{
      const module=reviewModule||await import('/records/review.js');
      if(!active())return;
      reviewModule=module;
      module.mountPersonalReview({host,section:reviewSection,
        notes:dayEntries().map(d=>{const parts=daySections(d);return {...d,reviewContext:[parts[0],parts[2],parts[3]].filter(Boolean).join('\n\n')};}),
        goalRiskRecords:rows.filter(r=>r.kind==='goal'||r.kind==='risk').map(r=>({id:r.id,kind:r.kind,date:r.record_date,title:r.title,notes:r.notes,outcome:r.outcome,status:r.status})),
        today:today(),month:selectedTrackerMonth(),
        shifts:existingNotes().map(n=>{const recordedHours=noteHoursFor([n]);return {
          id:Number.isSafeInteger(Number(n.row))&&Number(n.row)>=2?String(n.row):'',date:noteDate(n),worker:String(n.worker||''),text:String(n.text||n.detail||''),minutes:recordedHours===null?null:Math.round(recordedHours*60),original:n
        };}),
        onMonth(value){
          if(!active()||!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)||value>today().slice(0,7)||selectedTrackerMonth()===value)return;
          trackerMonth=value;selectedSavedNote='';trendOffset=0;trendWeek='';draw();loadNdisSummary(true);
        },
        onOpenDay:openDay,onAddDay:openDay,
        onRecordView(key){if(active())switchRecordsTab(key);},
        onSection(section){
          if(!active())return;
          const area=host.nextElementSibling;
          if(!area?.hasAttribute('data-review-content')||area.dataset.section===section)return;
          reviewSection=section;
          area.dataset.section=section;
          area.innerHTML=reviewContent(section);
          area.hidden=!area.childElementCount;
          bindReviewDetails(area);
          const header=document.getElementById('records-personal-header');
          if(header){header.innerHTML=recordsHeader('review');bindRecordsHeader(header);}
        }});
    }catch{
      if(!active())return;
      clearPrivateReview();
      const body=document.getElementById('records-tab-content');
      const message=document.createElement('p');message.setAttribute('role','status');
      message.textContent='The records overview could not be loaded. ';
      const retry=document.createElement('button');retry.type='button';retry.className='personal-action';retry.textContent='Try again';retry.onclick=draw;
      const formLink=document.createElement('button');formLink.type='button';formLink.className='personal-action';formLink.textContent='Open My day';formLink.onclick=()=>switchRecordsTab('day');
      message.append(retry,' ',formLink);body?.append(message);
    }
  }
  function reviewContent(section){
    const detail=(key,label,html)=>'<details class="records-review-detail" data-review-detail="'+key+'"'+(reviewDetailOpen.has(key)?' open':'')+'><summary>'+label+'</summary><div>'+html+'</div></details>';
    if(section==='overview')return detail('trends','Detailed trends and comparisons',trendMarkup(true))+detail('experience','Support and experience',experienceMarkup());
    if(section==='summaries')return '<h2>Saved notes</h2>'+savedNotesMarkup();
    return '';
  }
  function bindReviewDetails(root){
    root.querySelectorAll('[data-review-detail]').forEach(p=>p.addEventListener('toggle',()=>{
      if(!p.isConnected)return;
      if(p.open)reviewDetailOpen.add(p.dataset.reviewDetail);else reviewDetailOpen.delete(p.dataset.reviewDetail);
    }));
  }
  function main(){
    if(recordsTab==='review'){
      if(!loadedWithFinance)return '<div data-personal-review-outlet></div>';
      const sectionBody=reviewContent(reviewSection);
      return '<div data-personal-review-outlet></div><div data-review-content data-section="'+reviewSection+'" '+(sectionBody?'':'hidden')+'>'+sectionBody+'</div>';
    }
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
    if(!allowed){clearPrivateReview();el.innerHTML=card('My records','<p>This area is only available to Georgia’s verified account.</p>'+notice+button('Try again','data-retry'));wire(el);return;}
    if(!loaded){el.innerHTML=card('My records',notice+button('Try again','data-retry'));wire(el);return;}
    syncRecordsMonthHeader();
    if((recordsTab==='trends'||recordsTab==='review')&&!financeToken){document.getElementById('title').textContent="Georgia's Records";financeLockView();return;}
    if(!dailyDraft)dailyDraft=dayDraftFor(today());
    const pageHeading=document.getElementById('title');if(pageHeading)pageHeading.textContent=recordsTab==='day'?'My day notes':"Georgia's Records";
    let body=document.getElementById('records-tab-content');
    if(!body){
      el.innerHTML='<div id="records-personal-header">'+recordsHeader(recordsTab)+'</div><div id="records-tab-content"></div>';
      body=document.getElementById('records-tab-content');bindRecordsHeader(el);
    }else{
      const header=document.getElementById('records-personal-header');
      if(header){
        const current=header.querySelector('[aria-current=page]')?.dataset.recordTab;
        if(financeToken?current!==recordsMainTab(recordsTab):!!current){header.innerHTML=recordsHeader(recordsTab);bindRecordsHeader(header);}
      }
    }
    body.innerHTML=notice+
      (limited?'<p role="status" class="personal-alert">Showing the newest 1,000 records. Earlier entries may not be included.</p>':'')+
      (loading?'<p role="status">Refreshing…</p>':'')+main();
    wire(el);bindReviewDetails(el);el.querySelectorAll('[data-day-panel]').forEach(p=>p.addEventListener('toggle',()=>{if(!p.isConnected)return;const i=Number(p.dataset.dayPanel);if(p.open)dayOpen.add(i);else dayOpen.delete(i);}));
    el.querySelectorAll('[data-day-text]').forEach(p=>p.addEventListener('toggle',()=>{if(!p.isConnected)return;const key=p.dataset.dayText;if(p.open)dayTextOpen.add(key);else dayTextOpen.delete(key);}));
    if(recordsTab==='review')mountPrivateReview(body.querySelector('[data-personal-review-outlet]'));
    if(recordsTab==='day'&&dailyDraft){loadDayWorkerCalendar(dailyDraft.date);loadDayHandoverRecipient(dailyDraft.date);}
    if(recordsTab==='day'&&dailyDraft&&showDayPreview)loadPreviewShifts(dailyDraft.date);
    else previewShifts=null;
    if(recordsTab==='messages'&&financeToken){
      const date=body.querySelector('[data-handover-recipient]')?.dataset.handoverRecipient;
      if(date)loadDayHandoverRecipient(date);
      const sunday=body.querySelector('[data-weekly-preview-date]')?.dataset.weeklyPreviewDate;
      sizeWeeklyFrame(body.querySelector('.weekly-email-frame'));
      if(sunday)loadWeeklyPreview(sunday);
    }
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
        dailyDraft=entry;dirty=false;dayTextOpen.clear();showDayPreview=false;showLateDayPreview=false;lateHandoverPreview=null;
      }
      recordsTab='day';dayMessage='';error='';draw();return true;
    }
    function changeDayDate(value){
      if(!value||!dailyDraft||value===dailyDraft.date)return false;
      if(dirty&&!confirm('Discard unsaved changes and open another day?'))return false;
      dailyDraft=dayDraftFor(value);dayTextOpen.clear();dirty=false;dayMessage='';showDayPreview=false;showLateDayPreview=false;lateHandoverPreview=null;error='';draw();return true;
    }
    const picker=el.querySelector('.records-person-picker');
    if(picker){
      picker.onkeydown=event=>{
        if(event.key==='Escape'){event.preventDefault();picker.open=false;picker.querySelector('summary').focus();}
        if(event.key==='Enter'&&event.target.type==='text'){event.preventDefault();picker.open=false;picker.querySelector('summary').focus();}
      };
      picker.onfocusout=event=>{if(event.relatedTarget&&!picker.contains(event.relatedTarget))picker.open=false;};
    }
    function setDayPace(index,position){
      const slider=el.querySelector('[data-day-pace]');
      const group=slider.closest('.day-pace');
      const value=compactChoices.pace[index];
      dailyDraft.choices.pace=value?[value]:[];
      const raw=index>=0&&index<=2?(Number.isFinite(position)?position:index):null;
      rememberSlider(dailyDraft,'pace',raw,0,2);
      slider.value=String(raw??1);
      slider.setAttribute('aria-valuetext',value||'Not recorded');
      group.querySelector('output').textContent=value||'Not recorded';
      group.querySelectorAll('[data-pace-option]').forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
      group.querySelector('[data-clear-pace]').hidden=!value;
      dayInputChanged();
    }
    function setDayAssistance(index,position){
      const group=el.querySelector('.day-assistance');
      const slider=group.querySelector('[data-day-assistance]');
      dailyDraft.assistance=assistanceLabels[index]||'';
      const raw=index>=0&&index<assistanceLabels.length?(Number.isFinite(position)?position:index+1):null;
      rememberSlider(dailyDraft,'assistance',raw,1,assistanceLabels.length);
      slider.value=String(raw??1);
      slider.setAttribute('aria-valuetext',dailyDraft.assistance||'Not recorded');
      group.querySelector('output').textContent=dailyDraft.assistance||'Not recorded';
      group.querySelectorAll('[data-day-level]').forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
      group.querySelector('[data-clear-assistance]').hidden=index<0;
      dayInputChanged();
    }
    function updateTask(row,status){
      const toggle=row.querySelector('[data-task-toggle]');
      const previous=achievementHandoverBlock(dailyDraft);
      setManagedStatus(dailyDraft.choices,toggle.dataset.value,status);
      replaceHandoverBlock(dailyDraft,previous,achievementHandoverBlock(dailyDraft));
      const isAppointment=toggle.dataset.value==='Appointment';
      if(isAppointment)dailyDraft.appointment=status===2;
      row.dataset.status=String(status);
      toggle.setAttribute('aria-pressed',String(status===2));
      row.querySelector('.records-task-answer').textContent=status===2?'Managed':'Not selected';
      dayInputChanged();
      if(isAppointment)redrawDayControl(toggle);
    }
    function syncTomorrowBox(tasks){
      const box=el.querySelector('[data-check-tomorrow]');
      if(!box||typeof dailyDraft==='undefined'||!dailyDraft)return;
      const text=checklistTomorrow(tasks||dayChecklistItems(dailyDraft),dailyDraft);
      if(box.value!==text)box.value=text;
      box.rows=Math.min(12,Math.max(3,box.value.split('\n').length+1));
    }
    syncTomorrowBox();
    function updateChecklist(redrawItems,message){
      const tasks=dayChecklistItems(dailyDraft);
      if(redrawItems)el.querySelector('[data-check-items]').innerHTML=checklistRows(tasks);
      syncTomorrowBox(tasks);
      const status=el.querySelector('[data-check-status]');
      if(status)status.textContent=message;
      dayInputChanged();
    }
    function addChecklistItem(){
      const input=el.querySelector('[data-check-input]');
      const text=input.value.trim();
      if(!text){input.focus();return;}
      const tasks=dayChecklistItems(dailyDraft);
      const index=tasks.findIndex(item=>checklistKey(item.text)===checklistKey(text));
      input.value='';checklistInputs.delete(dailyDraft);
      if(index>=0){
        el.querySelector('[data-check-status]').textContent='Task already on the list.';
        el.querySelector('[data-check-item="'+index+'"]').focus();
        return;
      }
      setChecklistItem(dailyDraft,text,'open');
      updateChecklist(true,'Task added.');
      input.focus();
    }
    el.onkeydown=event=>{
      if(!saving&&dailyDraft&&event.key==='Enter'&&!event.isComposing&&event.target.matches('[data-check-input]')){
        event.preventDefault();addChecklistItem();return;
      }
      if(saving||!dailyDraft||!event.target.matches('[data-task-toggle]')||event.altKey||event.ctrlKey||event.metaKey)return;
      const status={ArrowLeft:1,ArrowRight:2,Delete:1,Backspace:1}[event.key];
      if(status===undefined)return;
      event.preventDefault();
      updateTask(event.target.closest('.records-task-row'),status);
    };
    el.onclick=event=>{
      const b=event.target.closest('button');if(!b||saving)return;const d=b.dataset;
      if(dailyDraft&&d.checkAdd!==undefined){addChecklistItem();return;}
      if(dailyDraft&&d.removeItem!==undefined){
        const index=Number(d.removeItem),task=dayChecklistItems(dailyDraft)[index];
        if(!task)return;
        setChecklistItem(dailyDraft,task.text,'removed');
        updateChecklist(true,'Task removed.');
        (el.querySelector('[data-remove-item="'+index+'"]')||el.querySelector('[data-check-input]')).focus({preventScroll:true});
        return;
      }
      if(dailyDraft&&d.taskToggle!==undefined){
        const row=b.closest('.records-task-row');
        updateTask(row,row.dataset.status==='2'?1:2);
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
        setSupportHours(dailyDraft,stepSupportDuration(dailyDraft.supportHours,d.unit,Number(d.durationStep)));dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);
        const [hours,minutes]=supportDurationParts(dailyDraft.supportHours);
        const h=el.querySelector('[data-support-hours="hours"]'),m=el.querySelector('[data-support-hours="minutes"]');
        if(h&&m){h.value=hours;m.value=minutes;h.setCustomValidity('');m.setCustomValidity('');}
        refreshDurationDisplay();return;
      }
      if(d.dayHours!==undefined&&dailyDraft){const n=supportHoursValue(d.dayHours);if(n!==null){setSupportHours(dailyDraft,d.hoursSource==='recorded'?n:supportHoursValue(dailyDraft.supportHours)===n?null:n);dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);dirty=true;dayMessage='';redrawDayControl(b);}return;}
      if(d.clearHours!==undefined&&dailyDraft){setSupportHours(dailyDraft,null);dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);dirty=true;dayMessage='';redrawDayControl(b);return;}
      if(dailyDraft&&d.clearPace!==undefined){setDayPace(-1);el.querySelector('[data-day-pace]').focus();return;}
      if(dailyDraft&&d.dayLevel!==undefined){setDayAssistance(Number(d.dayLevel));return;}
      if(dailyDraft&&d.clearAssistance!==undefined){setDayAssistance(-1);el.querySelector('[data-day-assistance]').focus();return;}
      if(dailyDraft&&d.addEarlierAnswers!==undefined){
        for(const [path,value] of earlierHandoverAnswers(dailyDraft))recordHandoverInput(dailyDraft,path,'',value);
        dayInputChanged();b.hidden=true;el.querySelector('[data-handover-draft-text]')?.focus();return;
      }
      if(dailyDraft&&d.handoverReset!==undefined){delete dailyDraft.handoverOverride;dayInputChanged();return;}
      if(dailyDraft&&d.moodClear!==undefined){delete extraDraft().mood;renderMood();dayInputChanged();return;}
      if(dailyDraft&&d.extraMedication!==undefined){const e=extraDraft(),group=d.extraMedicationGroup;if(!Object.hasOwn(medicationGroups,group)||!medicationGroups[group].includes(d.extraMedication))return;e[group]=e[group]===d.extraMedication?'':d.extraMedication;el.querySelectorAll('[data-extra-medication]').forEach(button=>{if(button.dataset.extraMedicationGroup===group)button.setAttribute('aria-pressed',String(button.dataset.extraMedication===e[group]));});dayInputChanged();return;}
      if(d.dayChoice&&dailyDraft){
        const key=d.dayChoice,v=d.value,old=dailyDraft.choices[key]||[];
        const previous=key==='priorities'?editedChecklistBlock(dailyDraft):'';
        if(key==='helped')toggleSupportAnswer(dailyDraft.choices,v);
        else if(key==='goals'){
          const legacy=v===communicationGoal&&supportAnswers(dailyDraft.choices).includes('Autonomy');
          if(legacy)toggleSupportAnswer(dailyDraft.choices,'Autonomy');
          const remaining=old.filter(x=>goalGroup(x)!==v);
          dailyDraft.choices.goals=legacy||remaining.length!==old.length?remaining:[...old,v];
        }
        else dailyDraft.choices[key]=old.includes(v)?old.filter(x=>x!==v):[...old,v];
        if(key==='priorities'){
          refreshEditedChecklist(dailyDraft,previous);
          syncTomorrowBox();
          syncPriorityButtons(el,dailyDraft.choices.priorities);
          dayInputChanged();return;
        }
        dirty=true;dayMessage='';redrawDayControl(b);return;
      }
      if(d.overallRating&&dailyDraft&&Object.hasOwn(dayRatingLabels,d.overallRating)){
        if(dailyDraft.dayRating===d.overallRating)delete dailyDraft.dayRating;
        else dailyDraft.dayRating=d.overallRating;
        dirty=true;dayMessage='';redrawDayControl(b);return;
      }
      if(d.dayRating&&dailyDraft){
        const previous=redRatingBlock(dailyDraft);
        dailyDraft.ratings[d.dayRating]=dailyDraft.ratings[d.dayRating]===d.value?'':d.value;
        replaceHandoverBlock(dailyDraft,previous,redRatingBlock(dailyDraft));
        dirty=true;dayMessage='';redrawDayControl(b);return;
      }
      if(d.dayEffect&&dailyDraft){dailyDraft.effect=dailyDraft.effect===d.dayEffect?'':d.dayEffect;dirty=true;dayMessage='';redrawDayControl(b);return;}
      if(d.dayApproach&&dailyDraft){dailyDraft.approach=dailyDraft.approach===d.dayApproach?'':d.dayApproach;dirty=true;dayMessage='';redrawDayControl(b);return;}
      if(d.dayMore!==undefined){showFactors=!showFactors;draw();return;}
      if(d.dayPreview!==undefined){showDayPreview=!showDayPreview;redrawDayControl(b);return;}
      if(d.trendOlder!==undefined){trendOffset=Math.min(trendPeriod-1,trendOffset+4);draw();return;}
      if(d.trendNewer!==undefined){trendOffset=Math.max(0,trendOffset-4);draw();return;}
      if(d.keepMatch!==undefined){keepMatch(Number(d.keepMatch));return;}
      if(d.exportReview!==undefined){exportReview();return;}
      if(d.selectSavedNote){selectedSavedNote=d.selectSavedNote;draw();el.querySelector('[data-saved-note-back]')?.focus({preventScroll:true});return;}
      if(d.savedNoteBack!==undefined){selectedSavedNote='';draw();return;}
      if(d.lateDayOpen!==undefined){if(!dailyDraft||dirty||saving||!isSavedDay(dailyDraft))return;lateHandoverMode='late';showLateDayPreview=true;lateHandoverDate=dailyDraft.date;lateHandoverPreview=null;lateHandoverMessage='';lateHandoverAction(false);return;}
      if(d.emailSend!==undefined){
        if(recordsTab!=='messages'||lateHandoverBusy||!financeToken||!['late','resend'].includes(d.emailSend))return;
        const selected=d.emailDate;
        const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Australia/Melbourne',hour:'2-digit',hourCycle:'h23'}).format(new Date()));
        if(!canSendHandoverDate(selected,today(),hour)||!dayEntries(rows.filter(r=>r.status==='done')).some(day=>day.date===selected))return;
        lateHandoverMode=d.emailSend;lateHandoverDate=selected;lateHandoverPreview=null;lateHandoverMessage='';
        lateHandoverAction(false);
        el.querySelector('[data-late-email-panel]')?.scrollIntoView({block:'start',behavior:'smooth'});
        return;
      }
      if(d.editEmail!==undefined){
        if(recordsTab!=='messages'||saving||!/^\d{4}-\d{2}-\d{2}$/.test(d.editEmail)||d.editEmail>today())return;
        if(d.dayId){if(!editSavedDay(d.dayId))return;}
        else{
          if(dailyDraft?.date!==d.editEmail&& !changeDayDate(d.editEmail))return;
          recordsTab='day';dayMessage='';error='';draw();
        }
        dayOpen.add(2);
        const field=el.querySelector('[data-handover-draft-text]');
        if(field){const section=el.querySelector('#journal-section-2');if(section)section.open=true;field.scrollIntoView({block:'center'});field.focus({preventScroll:true});}
        return;
      }
      if(d.addEmailTask!==undefined){
        if(recordsTab!=='messages'||!financeToken||!/^\d{4}-\d{2}-\d{2}$/.test(d.addEmailTask))return;
        if(weeklyTaskEditor?.date!==d.addEmailTask)weeklyTaskEditor={date:d.addEmailTask,id:crypto.randomUUID(),text:'',busy:false,message:''};
        draw();el.querySelector('[data-weekly-task-text]')?.focus();return;
      }
      if(d.closeWeeklyTask!==undefined){if(!weeklyTaskEditor?.busy){weeklyTaskEditor=null;draw();el.querySelector('[data-add-email-task]')?.focus();}return;}
      if(d.removeWeeklyTask!==undefined){if(weeklyTaskEditor&&!weeklyTaskEditor.busy)saveWeeklyTask({id:d.removeWeeklyTask,remove:true});return;}
      if(d.weeklyRefresh!==undefined){loadWeeklyPreview(d.weeklyRefresh,true);return;}
      if(d.addEmailEvent!==undefined){
        if(recordsTab!=='messages'||!financeToken||!/^\d{4}-\d{2}-\d{2}$/.test(d.addEmailEvent))return;
        if(typeof window.openGoogleCalendarInput==='function'){
          const sunday=handoverDatePlus(d.addEmailEvent,-1),session=financeToken;
          window.openGoogleCalendarInput(d.addEmailEvent,'',{emailPrelude:{
            getItems:()=>weeklyPreview?.date===sunday&&Array.isArray(weeklyPreview.preludes)?weeklyPreview.preludes:[],
            save:async change=>{
              if(!session||financeToken!==session||recordsTab!=='messages')throw Error('Unlock My records again.');
              const result=await rpc('WeeklyPreludeSave',[sunday,change]);
              if(financeToken!==session||recordsTab!=='messages')throw Error('Your session changed. Refresh the preview.');
              if(result?.date!==sunday||result.saved!==true||!Array.isArray(result.preludes))throw Error('The prelude save could not be confirmed.');
              if(weeklyPreview?.date===sunday)weeklyPreview.preludes=result.preludes;
              weeklyPreview=null;loadWeeklyPreview(sunday,true);
              return result;
            }
          }});
          const modal=document.getElementById('calendar-entry');
          modal?.addEventListener('close',()=>{if(recordsTab==='messages'&&weeklyPreview)loadWeeklyPreview(weeklyPreview.date,true);},{once:true});
        }else window.go('calendar');
        return;
      }
      if(d.latePreview!==undefined){lateHandoverAction(false);return;}
      if(d.lateConfirm!==undefined){lateHandoverAction(true);return;}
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
      dirty=true;dayMessage='';showLateDayPreview=false;lateHandoverPreview=null;
      const lateButton=el.querySelector('[data-late-day-open]');if(lateButton){lateButton.disabled=true;lateButton.title='Save changes first';}
      const latePanel=el.querySelector('[data-late-day-panel]');if(latePanel)latePanel.hidden=true;
      const message=el.querySelector('.records-save-row [role=status]');
      if(message)message.textContent='';
      const handoverField=el.querySelector('[data-handover-draft-text]'),reset=el.querySelector('[data-handover-reset]');
      if(handoverField){
        const wording=typeof dailyDraft.handoverOverride==='string'?dailyDraft.handoverOverride:editableHandoverText(dailyDraft);
        if(handoverField.value!==wording)handoverField.value=wording;
      }
      if(reset)reset.hidden=typeof dailyDraft.handoverOverride!=='string';
      if(showDayPreview){
        const mail=el.querySelector('[data-day-mail]');
        if(mail)refreshDayMail(mail);
        const privateText=el.querySelector('[data-private-day-text]');
        if(privateText)privateText.innerHTML=privateDayTextMarkup(dailyDraft);
        el.querySelectorAll('[data-draft-for]').forEach(draft=>{
          draft.textContent=sharedDay(dailyDraft,draft.dataset.draftFor)||'Nothing selected.';
        });
      }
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
      if(!saving&&dailyDraft){const raw=Number(paceScale.value),index=Math.round(raw);if(dailyDraft.choices.pace?.[0]!==compactChoices.pace[index]||!Number.isFinite(dailyDraft.sliderPositions?.pace))setDayPace(index,raw);}
    };
    const scale=el.querySelector('[data-day-assistance]');
    if(scale)scale.onclick=event=>{
      if(!saving&&dailyDraft&&!dailyDraft.assistance&&event.target.matches('[data-day-assistance]'))setDayAssistance(Math.round(Number(event.target.value))-1,Number(event.target.value));
    }
    el.oninput=event=>{if(saving)return;const target=event.target;
    if(dailyDraft&&target.matches('[data-check-input]')){
      const previous=editedChecklistBlock(dailyDraft);
      checklistInputs.set(dailyDraft,target.value);
      refreshEditedChecklist(dailyDraft,previous);
      dayInputChanged();return;
    }
    if(target.matches('[data-check-item]'))return;
    if(target.matches('[data-weekly-task-text]')&&weeklyTaskEditor){weeklyTaskEditor.text=target.value;return;}
    if(target.matches('[data-saved-note-search]')){const pos=target.selectionStart;savedNoteQuery=target.value;selectedSavedNote='';draw();const input=el.querySelector('[data-saved-note-search]');input?.focus();try{input?.setSelectionRange(pos,pos);}catch{}return;}
    if(dailyDraft&&target.matches('[data-handover-draft-text]')){dailyDraft.handoverOverride=target.value;dayInputChanged();return;}
    if(dailyDraft&&target.dataset?.moodRange){const e=extraDraft(),v=moodSelection(e.mood)||{angle:180,radius:50,darkness:15};v[target.dataset?.moodRange]=Number(target.value);e.mood=v;renderMood();dayInputChanged();return;}
    if(dailyDraft&&target.dataset?.extraNote&&extraDayGroups.includes(target.dataset?.extraNote)){const key=target.dataset.extraNote,notes=extraDraft().notes;recordHandoverInput(dailyDraft,'extraDay.notes.'+key,notes[key],target.value);notes[key]=target.value;const badge=target.closest?.('[data-day-text]')?.querySelector('.records-note-filled');if(badge)badge.textContent=target.value.trim()?'Has note':'';dayInputChanged();return;}
    if(dailyDraft&&target.matches('[data-day-pace]')){const raw=Number(target.value);setDayPace(Math.round(raw),raw);return;}
    if(dailyDraft&&target.matches('[data-day-assistance]')){const raw=Number(target.value);setDayAssistance(Math.round(raw)-1,raw);return;}
    if(dailyDraft&&target.matches('[data-support-hours]')){
      const h=el.querySelector('[data-support-hours="hours"]'),m=el.querySelector('[data-support-hours="minutes"]');
      h.setCustomValidity('');m.setCustomValidity('');
      const n=h.validity.badInput||m.validity.badInput?NaN:supportDurationValue(h.value,m.value);
      setSupportHours(dailyDraft,n);dailyDraft.supportHoursManual=true;autoDurationDrafts.delete(dailyDraft);
      if(Number.isNaN(n))target.setCustomValidity('Enter 0 to 24 hours, with minutes in 15 minute increments.');
      refreshDurationDisplay();return;
    }
    if(dailyDraft&&target.dataset.dayNote){
      // Keep older observation and appreciation answers separate until this field is edited.
      if(target.dataset.dayNote==='observation')delete dailyDraft.notes.appreciation;
      if(target.dataset.dayNote==='priorities'){
        editTomorrowField(dailyDraft,target.value,el);
        dayInputChanged();return;
      }
      recordHandoverInput(dailyDraft,'notes.'+target.dataset.dayNote,dailyDraft.notes[target.dataset.dayNote],target.value);
      dailyDraft.notes[target.dataset.dayNote]=target.value;
      if(target.dataset.dayNote==='appointment')delete dailyDraft.appointmentEvent;
      if(target.dataset.dayNote==='supportPerson'){autoWorkerDrafts.delete(dailyDraft);target.setCustomValidity('');syncPersonPicker(target);}const badge=target.closest('[data-day-text]')?.querySelector('.records-note-filled');if(badge)badge.textContent=target.value.trim()?'Has note':'';dayInputChanged();return;}if(dailyDraft&&target.matches('[data-day-anxiety]')){const raw=Number(target.value);if(!Number.isFinite(raw)||raw<0||raw>5)return;rememberSlider(dailyDraft,'anxiety',raw,0,5);dailyDraft.anxiety=Math.max(1,Math.round(raw));target.setAttribute('aria-valuetext',anxietyLabels[dailyDraft.anxiety]);dayInputChanged();const out=document.getElementById('records-anxiety-label');if(out)out.textContent=anxietyLabels[dailyDraft.anxiety];return;}const f=target.closest('form[data-form]');if(f)capture(f);};
    el.onchange=event=>{
      const target=event.target;
      if(dailyDraft&&!saving&&target.dataset?.checkItem!==undefined){
        const task=dayChecklistItems(dailyDraft)[Number(target.dataset.checkItem)];
        if(task){
          setChecklistItem(dailyDraft,task.text,target.checked?'done':'open');
          updateChecklist(false,target.checked?'Task completed.':'Task reopened.');
        }
        return;
      }
      if(dailyDraft&&!saving&&target.dataset?.worryReason!==undefined){
        const value=target.dataset.worryReason;
        if(worryReasonOptions.includes(value)){
          removeWorryHandover(dailyDraft);
          const e=extraDraft(),selected=recordedWorryReasons(e).filter(v=>v!==value);
          if(target.checked)selected.push(value);
          e.worryReasons=selected;
          dayInputChanged();
        }
        return;
      }
      if(dailyDraft&&!saving&&target.dataset?.extraRisk!==undefined){const e=extraDraft(),value=target.dataset?.extraRisk;if(extraRiskOptions.includes(value)||recordedRiskOptions(e).includes(value)){removeWorryHandover(dailyDraft);e.risks=e.risks.filter(v=>v!==value);if(target.checked)e.risks.push(value);dayInputChanged();}return;}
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
      if(dailyDraft&&!saving&&target.matches('[data-day-appointment-type]')){
        dailyDraft.appointmentType=Object.hasOwn(dayAppointmentTypes,target.value)?target.value:'';
        dirty=true;dayMessage='';draw();document.querySelector('#personal-space [data-day-appointment-type]')?.focus({preventScroll:true});return;
      }
      if(target.matches('[data-preview-date]')){
        previewDate=target.value;draw();el.querySelector('[data-preview-date]')?.focus({preventScroll:true});return;
      }
      if(target.matches('[data-weekly-recipient]')){
        const index=Number(target.value);
        if(Number.isSafeInteger(index)&&index>=0&&index<(weeklyPreview?.messages?.length||0)){weeklyRecipient=index;draw();el.querySelector('[data-weekly-recipient]')?.focus({preventScroll:true});}
        return;
      }
      if(target.matches('[data-late-date]')){lateHandoverDate=target.value;lateHandoverPreview=null;lateHandoverMessage='';draw();return;}
      if(target.matches('[data-trend-period]')){trendPeriod=Number(target.value);trendOffset=0;trendWeek='';draw();return;}
      if(target.matches('[data-trend-week]')){trendWeek=target.value;draw();return;}
      if(target.matches('[data-trend-factor]')){trendFactor=target.value;draw();return;}
      if(target.matches('[data-export-match]')){if(target.checked)excludedExport.delete(target.dataset.exportMatch);else excludedExport.add(target.dataset.exportMatch);return;}
      if(target.matches('[data-export-day]')){if(target.checked)excludedDays.delete(target.dataset.exportDay);else excludedDays.add(target.dataset.exportDay);return;}
      if(target.matches('[data-export-private-observation]')){exportPrivateObservations=target.checked;return;}
      if(target.matches('[data-export-part]')){if(target.checked)exportParts.add(target.dataset.exportPart);else exportParts.delete(target.dataset.exportPart);draw();return;}
      if(target.matches('[data-month]')){month=target.value;draw();}else if(target.matches('[data-search]')){filters[target.dataset.search]=target.value;draw();}else{const f=target.closest('form[data-form]');if(f)capture(f);}
    };
    el.onsubmit=event=>{if(event.target.matches('form[data-weekly-task-form]')){event.preventDefault();const task=weeklyTaskEditor,text=task?.text.trim();if(text&&!task.busy)saveWeeklyTask({id:task.id,text});return;}if(event.target.matches('form[data-daily-form]')){event.preventDefault();saveDay();return;}if(!event.target.matches('form[data-form]'))return;event.preventDefault();if(form?.kind==='checkin'&&form.step!==4)return;capture(event.target);save();};
  }
  async function saveDay(){
    if(saving||!dailyDraft||!allowed)return;
    const pending=checklistInputs.get(dailyDraft)?.trim();
    if(pending&&!dayChecklistItems(dailyDraft).some(task=>checklistKey(task.text)===checklistKey(pending)))setChecklistItem(dailyDraft,pending,'open');
    checklistInputs.delete(dailyDraft);
    const ticket=version;let record;
    try{record=dailyRecord(dayForHandoverSave(dailyDraft));}catch(e){error=e.message;draw();return;}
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
