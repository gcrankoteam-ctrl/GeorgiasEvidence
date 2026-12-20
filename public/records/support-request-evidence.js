// Match the actual requested supports to independently recorded observations,
// assistance and anticipated risks. Therapy relevance is not treatment delivery.
const supportRequestRules=[
  {match:/^(?:meals? and drinks?|meal support)/i,observation:/\b(?:prepar(?:ing|ation of) (?:meals?|food)|food preparation|meal prep|mealtimes?|eating and drinking|eating|drinking|swallowing|choking|food and fluids|nutrition|hydration|enough to eat and drink)\b/i,risk:/\b(?:meals?|food|fluids|nutrition|hydration|eat(?:ing)?|drink(?:ing)?|swallowing|choking)\b/i},
  {match:/^household tasks/i,observation:/\b(?:cleaning|tidying|laundry|dishes|dishwasher|washing up|chores|household tasks|domestic tasks|changing (?:the sheets|bed linen)|rubbish|recycling)\b/i,risk:/\b(?:household|chores|essential jobs at home|domestic tasks|home becoming harder|cleaning|laundry)\b/i},
  {match:/^assistance with organi[sz]ation|^organi[sz]ation and planning/i,observation:/\b(?:organi[sz](?:ation|ing|ed)|planning|admin(?:istrative)? tasks|admin|executive function|remembering|mental load|more difficulty thinking|thinking and planning|cognition rating: worse|difficulty with thinking)\b/i,risk:/\b(?:admin(?:istrative)? tasks|planning|thinking|cognition|essential (?:jobs|tasks)|routine not completed)\b/i},
  {match:/^supporting communication|^communication support/i,observation:/\b(?:communication (?:assistance|support|effort|taking|took|required|became harder|becoming harder)|communicat(?:ing|e) (?:clearly|took|was harder|with less effort|and be understood)|get their (?:meaning|point) across|helped (?:Georgia )?(?:communicate|get their meaning across)|being understood|express themselves|less effort to communicate|communication strategies)\b/i,risk:/\b(?:communicat\w*|misunderstanding|being understood|less say|choices|control|missed care)\b/i},
  {match:/^distress or harder days|^distress support/i,observation:/\b(?:distress|overwhelm\w*|emotional support|emotional regulation|lower mood|low mood|higher anxiety|anxiety rating: worse|mood rating: worse|difficulty with (?:mood|anxiety)|worsening (?:mood|anxiety)|mental health|reassurance|(?:severe |physical )?fatigue|exhaust\w*)\b/i,risk:/\b(?:distress|overload|withdrawal|mental health|crisis|isolation|mood|anxiety|fatigue|exhaust\w*)\b/i},
  {match:/^psychology/i,observation:/\b(?:psycholog\w*|low(?:er)? mood|higher anxiety|anxiety rating: worse|mood rating: worse|difficulty with (?:mood|anxiety)|distress|overwhelm\w*|emotional regulation|mental health|communication strategies|coping|reassurance)\b/i,risk:/\b(?:distress|overload|withdrawal|mental health|crisis|isolation|mood|anxiety|misunderstanding|communication strategies)\b/i},
  {match:/^speech pathology/i,observation:/\b(?:speech patholog\w*|speech therap\w*|swallow(?:ing|ed)?|choking|mouth control|eating and drinking|mealtimes?|food and fluids|communication effort|communicat(?:ing|e) (?:clearly|took|was harder|with less effort|and be understood)|get their (?:meaning|point) across|more effort to communicate)\b/i,risk:/\b(?:swallowing|choking|unsafe eating|eating and drinking|food and fluids|nutrition|hydration|communicat\w*|being understood)\b/i},
  {match:/^occupational therapy/i,observation:/\b(?:occupational therap\w*|equipment|assistive technology|home modification|pacing|self[- ]care|personal care|domestic tasks|household tasks|meal preparation|food preparation|cleaning|laundry|physical strain|thinking and planning|organising|admin tasks|everyday tasks took longer|daily activities were taking longer)\b/i,risk:/\b(?:self[- ]care|personal care|household|domestic tasks|essential jobs at home|meal preparation|food preparation|physical strain|fatigue|equipment|daily activities)\b/i},
  {match:/^neuro[ -]?physio/i,observation:/\b(?:neuro[ -]?physio(?:therapy)?|movement|mobility|balance|walking|standing|changing position|moving hard|pain|physical deterioration|physical decline|reduced physical capacity|physical function)\b/i,risk:/\b(?:movement|mobility|walking|standing|balance|pain|injury|falls?|physical (?:health|wellbeing|safety|function|decline)|mobility equipment)\b/i},
  {match:/^physio(?:therapy)?\b/i,observation:/\b(?:physio(?:therapy)?|range of movement|range of motion|muscle strength|strengthening|exercises?|walking|movement|mobility|physical function|pain|physical strain|fatigue|physical exhaustion|low(?:er)? energy|energy rating: worse|stamina|injur(?:y|ies)|falls?)\b/i,risk:/\b(?:range of movement|range of motion|muscle strength|exercise|walking|movement|mobility|physical (?:health|wellbeing|function|strain|safety|decline)|pain|fatigue|injur(?:y|ies)|falls?)\b/i}
];
function supportRequests(year){
  // The funding page stores the current estimated-needs rows, not claims.
  // Read the same classic-script data when available. Never store a participant's
  // requested services or hours in this generic evidence-classification code.
  const live=typeof data!=='undefined'?data?.planExpenditure?.needs:null;
  const clean=value=>String(value||'').replace(/[,;]?\s*\$\s*\d[\d,]*(?:\.\d+)?(?:\s*per\s*(?:appointment|hour|week|month|session|visit))?/gi,'').replace(/\s*,\s*,/g,',').replace(/[,;\s]+$/,'').trim();
  if(Array.isArray(live)&&live.some(g=>Array.isArray(g.supports)&&g.supports.length)){
    return live.flatMap(g=>(g.supports||[]).map(row=>{
      const request=clean(row.support),rule=supportRequestRules.find(r=>r.match.test(request));
      return {...rule,group:String(g.label||'Requested supports'),name:request,request};
    })).filter(r=>r.request);
  }
  return [];
}
function requestEvidencePassages(note,observedPhysicalPassages,workerRating){
  const wording=observedPhysicalPassages(note);
  for(const [key,label] of [['mood','Mood'],['anxiety','Anxiety'],['cognition','Cognition'],['swallowing','Swallowing']]){
    if(workerRating(note,key)==='Worse or a challenge'&&!wording.some(v=>new RegExp('\\b'+key+'\\b','i').test(v)))wording.push('Recorded '+label.toLowerCase()+' rating: worse or a challenge.');
  }
  // A comparison of usual/better alone is not proof of a difficulty.
  return wording.filter(v=>{
    if(/\b(?:no (?:pain|fatigue|anxiety|difficulty|difficulties|distress|injury|falls|support needed)|not observed|not required|not needed)\b/i.test(v))return false;
    if(/\b(?:was|were) as usual\b/i.test(v)&&!/\b(?:help|support|assist|difficult|worse|challenge)\b/i.test(v))return false;
    if(/\b(?:higher mood|higher energy|lower anxiety|less pain|less difficulty (?:thinking|swallowing))\b/i.test(v)&&!/\b(?:help|support|assist|worse|challenge|lower mood|lower energy|higher anxiety|more pain|more difficulty)\b/i.test(v))return false;
    return true;
  });
}
export function supportRequestEvidence(shifts,year,printable,ref,dated,{observedPhysicalPassages,workerRating,workerRiskPassages,plural,escape,fundingTable}){
  const requests=supportRequests(year);
  if(!requests.length)return '<section class="pp-support-panel"><h2>Evidence for requested supports</h2><p>Estimated support needs are not available for this review. The original notes and recorded evidence remain below.</p></section>';
  const sources=shifts.map(note=>({note,observations:requestEvidencePassages(note,observedPhysicalPassages,workerRating),...workerRiskPassages(note)}));
  const matched=(pattern,kind)=>pattern?sources.flatMap(s=>{
    const words=(kind==='observations'?s.observations:[...s.risk,...s.later]).filter(v=>pattern.test(v));
    return words.length?[{note:s.note,wording:words}]:[];
  }):[];
  const summary=(entries,type)=>{
    if(!entries.length)return 'No matching '+type+' wording identified.';
    const examples=entries.flatMap(e=>e.wording.map(wording=>({note:e.note,wording})));
    // Prefer a substantive example of help or difficulty over a passing mention.
    const score=e=>/\b(?:helped|assistance|support was needed|difficulty|more difficult|harder|risk|could have|might have|worse)\b/i.test(e.wording)?1:0;
    examples.sort((a,b)=>score(b)-score(a)||a.wording.length-b.wording.length||a.note.date.localeCompare(b.note.date));
    const e=examples[0];
    return plural(entries.length,'shift note')+'. '+dated(e.note)+': '+e.wording;
  };
  const groups=[...new Set(requests.map(r=>r.group))];
  return '<section class="pp-support-panel pp-story"><h2>Evidence for requested supports</h2><p class="pp-funding-note">The requested hours are from the estimated support needs, not calculated from the notes. The examples and counts below are from the selected support worker notes. A note can be relevant to more than one support. Capacity Building evidence describes relevant functional needs, not the delivery of therapy or a clinical prescription.</p>'+groups.map(group=>{
    const items=requests.filter(r=>r.group===group).map(r=>({r,observed:matched(r.observation,'observations'),risks:matched(r.risk,'risks')}));
    const rows=items.map(({r,observed,risks})=>[r.request,summary(observed,'observation or assistance'),summary(risks,'risk or later concern')]);
    const links=!printable?'<details class="pp-worker-data"><summary>View source notes for '+escape(group)+'</summary>'+items.map(({r,observed,risks})=>{const notes=new Map([...observed,...risks].map(e=>[e.note.id,e.note]));return '<article><h3>'+escape(r.name)+'</h3><p class="pp-support-links">'+(notes.size?[...notes.values()].map(ref).join(', '):'No matching source notes.')+'</p></article>';}).join('')+'</details>':'';
    return '<h3>'+escape(group)+'</h3>'+fundingTable(['Requested support','Recorded difficulty or assistance','Risks and later concerns'],rows)+links;
  }).join('')+'</section>';
}
