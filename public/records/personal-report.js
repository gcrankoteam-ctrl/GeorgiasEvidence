// Participant-authored report draft. All recommendations stay explicitly editable.
// The selected source records are evidence, not a clinical assessment.
const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const text=v=>typeof v==='string'?v.trim():'';
const dateLabel=date=>new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00Z'));
export const reportFields=[
  ['area','Area of support','Use a practical heading, such as personal care or household tasks.'],
  ['independence','What I can manage independently','Describe what you can do without assistance, including how this varies.'],
  ['impact','Functional impact and assistance','Describe what is difficult, unsafe or not manageable, and what help is required.'],
  ['support','Support recorded','Describe the assistance provided, using the notes as evidence.'],
  ['requested','Support needed and why','Describe the support you are asking for, and why.'],
  ['frequency','Proposed frequency','How often is support needed?'],
  ['duration','Proposed duration','How long is needed per visit or task?'],
  ['recordedSupport','Recorded support context','Keep recorded observations separate from the support you are requesting.'],
  ['maintenance','Maintaining existing capacity','What routines, activities or abilities have been maintained with support?'],
  ['progress','Progress and outcomes','What has changed or become possible with support?'],
  ['barriers','Barriers and risks','Describe the barriers and recorded risks.'],
  ['withoutSupport','What happens without support','Describe the likely impact, distinguishing recorded experience from your judgement.'],
  ['goal','Relevant NDIS goals','Add the relevant wording from your actual NDIS plan.'],
  ['measure','How to assess outcomes','What would indicate that support is helping or maintaining capacity?']
];
const areaNames={
  'Home and daily activities':'Personal care and daily living',
  'Physical health':'Physical health and mobility',
  'Communication and autonomy':'Communication and decision making',
  'Emotional wellbeing':'Emotional regulation and wellbeing',
  'Relationships and community':'Social and community participation',
  'Professional and creative pursuits':'Work and creative activities'
};
const taskAreas=new Map(Object.entries({
  'Personal care and daily living':['Cleaning and tidying','Cleaning','Cleaning and tidying up','Laundry','Do laundry','Put away laundry','Sheet change','Food preparation','Meal preparation','Meal prep','Groceries','Shower/get dressed','Shower','Get dressed','Brush teeth','Get up','Hang up towel','Put away clothes','Self care','Breakfast','Lunch','Dinner','Myra Care','Feed Myra','Walk Myra','Dog walk'],
  'Physical health and mobility':['Physical health','Appointment','Attending appointments','Attended an appointment','Physical activity'],
  'Communication and decision making':['Communication','Autonomy','Admin','Organising an appointment','Decision making'],
  'Emotional regulation and wellbeing':['Emotional wellbeing','Emotional regulation'],
  'Social and community participation':['Socialising','Social connection','Errands','Getting out','Going out','Go out','Community activities'],
  'Work and creative activities':['Work','Creative activities']
}).flatMap(([area,tasks])=>tasks.map(task=>[task.toLowerCase(),area])));
const areaForTask=value=>taskAreas.get(text(value).toLowerCase());
const areaForCategory=value=>areaNames[text(value)]||Object.values(areaNames).find(area=>area===text(value));
function entryAreas(entry){return [...new Set([...(entry.goalCategories||[]).map(areaForCategory),...(entry.supportTasks||[]).map(areaForTask),...(entry.unmanagedTasks||[]).map(areaForTask)].filter(Boolean))];}
function dayAreas(row){return [...new Set(entriesOf(row).flatMap(entryAreas))];}
// A note may describe more than one area. Only its directly classified task labels
// are repeated. General wording is left in the appendix rather than attributed twice.
function areaDay(row,area){
  const entries=entriesOf(row).filter(entry=>entryAreas(entry).includes(area));
  return {...row,entries:entries.map(entry=>entryAreas(entry).length===1?entry:{
    supportTasks:(entry.supportTasks||[]).filter(task=>areaForTask(task)===area),
    unmanagedTasks:(entry.unmanagedTasks||[]).filter(task=>areaForTask(task)===area)
  })};
}
const starters={
  'Home and daily activities':'I want to manage personal care and essential activities at home safely, with the assistance I need.',
  'Physical health':'I want to manage everyday physical demands and attend health appointments with appropriate support.',
  'Communication and autonomy':'I want to communicate my needs and choices and take part in decisions about my support.',
  'Emotional wellbeing':'I want support to manage distress and daily demands in ways that work for me.',
  'Relationships and community':'I want to maintain relationships and participate in community activities with the support I need.',
  'Professional and creative pursuits':'I want to participate in meaningful work and creative activities while receiving the help I need with daily tasks.'
};
export function emptyReportGoal(id){return {id,fields:Object.fromEntries(reportFields.map(([key])=>[key,''])),sources:[]};}
export function newReportDraft(){return {nextId:2,goals:[emptyReportGoal('g1')],reviewedSignature:'',auto:true,origin:'automatic',evidenceSignature:''};}
export function reportSources(selection){
  const daily=(selection.days||[]).map(row=>({id:'day:'+row.date,label:dateLabel(row.date)+' · My day note',row}));
  const records=(selection.records||[]).map(row=>({id:'record:'+row.id,label:dateLabel(row.date)+' · '+(row.kind==='goal'?'Goal record':'Risk record')+' · '+row.title,row}));
  const shifts=(selection.shifts||[]).map(row=>({id:'shift:'+row.id,label:dateLabel(row.date)+' · Shift note · '+(row.worker||'Worker not recorded'),row}));
  return [...daily,...records,...shifts].sort((a,b)=>a.row.date.localeCompare(b.row.date)||a.id.localeCompare(b.id));
}
export function recordedGoalChoices(selection){
  const choices=new Map();
  const add=(label,wording,id)=>{
    if(!text(label))return;
    const key=label.trim(),prior=choices.get(key)||{label:key,wording,sources:[]};
    if(!prior.sources.includes(id))prior.sources.push(id);
    choices.set(key,prior);
  };
  for(const row of selection.days||[]){
    const entries=row.entries?.length?row.entries:[row];
    for(const entry of entries){
      const categories=Array.isArray(entry.goalCategories)?entry.goalCategories.filter(text):[];
      for(const label of categories)add(label,starters[label]||label,'day:'+row.date);
      if(!categories.length&&text(entry.goal))add(entry.goal,entry.goal,'day:'+row.date);
    }
  }
  for(const row of selection.records||[])if(row.kind==='goal')add(row.title,row.title,'record:'+row.id);
  return [...choices.values()].sort((a,b)=>a.label.localeCompare(b.label));
}
// Assemble evidence from explicit recorded categories and dated source wording.
// Same-day worker observations are context, not proof of a particular goal outcome.
const entriesOf=row=>row.entries?.length?row.entries:[row];
const unique=values=>[...new Set(values.filter(Boolean))];
function excerpt(value,limit=240){
  const clean=text(value).replace(/\s+/g,' ');
  if(clean.length<=limit)return clean;
  const end=clean.lastIndexOf(' ',limit);
  return clean.slice(0,end>limit*.7?end:limit)+' (excerpt)';
}
function dated(label,date,value){return text(value)?dateLabel(date)+', '+label+': '+excerpt(value):'';}
function contextLines(entry){
  return text(entry.reviewContext).split('\n').map(l=>l.trim()).filter(l=>/^(?:Things I could not manage|Other things I could not manage|Wellbeing):/i.test(l))
    .filter(l=>!(/^Wellbeing:/i.test(l)&&text(l.replace(/^Wellbeing:\s*/i,''))===text(entry.note)));
}
function dayExamples(days,read,limit=1){
  // One concise dated example per day. The selected source notes remain in the appendix.
  const lines=[];
  for(const row of [...days].sort((a,b)=>b.date.localeCompare(a.date))){
    const entries=entriesOf(row),parts=unique(entries.flatMap(entry=>{const value=read(entry);return (Array.isArray(value)?value:[value]).filter(text);}));
    if(parts.length)lines.push(dated(entries.length>1?'My day, '+entries.length+' notes':'My day',row.date,parts.map((part,i)=>i<parts.length-1&&!/[.!?]$/.test(part)?part+'.':part).join(' ')));
  }
  return unique(lines).slice(0,limit);
}
function matchingSentences(value,pattern){
  const source=text(value);
  const sentences=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('en-AU',{granularity:'sentence'}).segment(source),part=>part.segment):source.split(/(?<=[.!?])\s+|\n+/);
  return sentences.filter(sentence=>pattern.test(sentence));
}
function workerExamples(shifts,pattern,limit=1){
  const lines=[];
  for(const note of [...shifts].sort((a,b)=>b.date.localeCompare(a.date))){
    const source=text(note.text);
    const sentences=matchingSentences(source,pattern);
    if(sentences.length)lines.push(dated('Shift note, '+(note.worker||'worker not recorded'),note.date,sentences.join(' ')));
  }
  return unique(lines).slice(0,limit);
}
function recordExamples(records,read,limit=1){
  return unique(records.map(row=>dated(row.kind==='goal'?'Saved goal, '+row.title:'Saved risk, '+row.title,row.date,read(row)))).slice(0,limit);
}
function recordedPatterns(days,read,limit=4){
  const counts=new Map();
  for(const row of days){
    const labels=unique(entriesOf(row).flatMap(entry=>{const value=read(entry);return (Array.isArray(value)?value:[value]).map(text).filter(Boolean);}));
    for(const label of labels)counts.set(label,(counts.get(label)||0)+1);
  }
  const ordered=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  return ordered.slice(0,limit).map(([label,count])=>label+(count>1?' ('+count+' dates)':'')).join(', ')+(ordered.length>limit?', plus '+(ordered.length-limit)+' other items in the source notes':'');
}
function datesWith(days,read){return days.filter(row=>entriesOf(row).some(entry=>!!text(read(entry)))).length;}
function compactSummary(parts,example,fallback){
  const lines=parts.filter(Boolean);
  if(example)lines.push(example);
  return lines.length?lines.join('\n'):fallback;
}
const impactPattern=/\b(?:difficulty|difficult|harder|could not|unable|needed help|needed assistance|fatigue|pain|unsafe|struggl(?:ed|ing))\b/i;
const supportPattern=/\b(?:helped|assisted|supported|prompted|reassured|supervised|provided support|support with|completed tasks)\b/i;
const outcomePattern=/\b(?:made progress|maintained|made some progress|was able|completed|participated|achieved|accomplished)\b/i;
const barriersPattern=/\b(?:risk|worried|worry|barrier|unsafe|difficulty|fatigue|pain|overwhelmed)\b/i;
const withoutPattern=/\b(?:without (?:help|support|assistance|this support|the support)|if (?:support|help|assistance) (?:was|were|is) not (?:available|provided))\b/i;
function automaticArea(choice,selection,index){
  const explicit=new Set(choice.sources),sourceDays=(selection.days||[]).filter(row=>explicit.has('day:'+row.date));
  const other=choice.label==='Other evidence to review';
  const days=other?sourceDays:sourceDays.map(row=>areaDay(row,choice.label));
  const records=(selection.records||[]).filter(row=>explicit.has('record:'+row.id));
  const goalRecords=records.filter(row=>row.kind==='goal'),riskRecords=records.filter(row=>row.kind==='risk');
  const shifts=(selection.shifts||[]).filter(row=>explicit.has('shift:'+row.id));
  const goal=emptyReportGoal('g'+(index+1)),f=goal.fields;
  goal.kind=other?'unlinked':'area';
  goal.sources=[...choice.sources];f.area=choice.label;
  // Do not turn category labels or suggested goal wording into actual plan goals.
  f.goal=unique([...days.flatMap(row=>entriesOf(row).map(entry=>text(entry.goalDetails))),...goalRecords.map(row=>text(row.title))]).join('\n');
  const unmanaged=recordedPatterns(days,e=>e.unmanagedTasks||[]);
  const impactExample=dayExamples(days,e=>unique([e.note,...contextLines(e)]))[0]||workerExamples(shifts,impactPattern)[0];
  f.impact=compactSummary([unmanaged?'Tasks I could not manage: '+unmanaged+'.':''],impactExample,'');
  const supportTasks=recordedPatterns(days,e=>e.supportTasks||[]),assistance=recordedPatterns(days,e=>e.assistance);
  const supportExample=dayExamples(days,e=>e.supportEnabled||(!supportTasks?e.support:e.supportMaintained))[0]||workerExamples(shifts,supportPattern)[0]||recordExamples(goalRecords,r=>r.notes)[0];
  f.support=compactSummary([supportTasks?'Tasks with support: '+supportTasks+'.':'',assistance?'Type of assistance: '+assistance+'.':''],supportExample,'');
  // Recommendations are entered by the participant, not calculated from observed hours.
  f.recordedSupport=compactSummary([
    days.length?days.length+' selected My day date'+(days.length===1?'':'s')+'. Whole-day hours are shown in the pack summary, not attributed to this area.':'',
    shifts.length?shifts.length+' linked shift note'+(shifts.length===1?'':'s')+'. See the dated source notes.':''
  ],'','');
  const maintained=datesWith(days,e=>e.supportMaintained),enabled=datesWith(days,e=>e.supportEnabled),outcomes=datesWith(days,e=>Object.hasOwn(e,'reviewOutcome')?e.reviewOutcome:e.outcome);
  f.maintenance=compactSummary([maintained?'Maintenance recorded on '+maintained+' date'+(maintained===1?'':'s')+'.':''],dayExamples(days,e=>e.supportMaintained)[0],'');
  f.progress=compactSummary([enabled?'Support enabled activity on '+enabled+' date'+(enabled===1?'':'s')+'.':'',outcomes?'Outcomes described on '+outcomes+' date'+(outcomes===1?'':'s')+'.':''],dayExamples(days,e=>unique([e.supportEnabled,Object.hasOwn(e,'reviewOutcome')?e.reviewOutcome:e.outcome]))[0]||recordExamples(goalRecords,r=>r.outcome)[0]||workerExamples(shifts,outcomePattern)[0],'');
  const worries=recordedPatterns(days,e=>Array.isArray(e.riskChoices)?e.riskChoices:[]),reasons=recordedPatterns(days,e=>Array.isArray(e.riskReasons)?e.riskReasons:[]);
  const riskExample=dayExamples(days,e=>e.riskDetails)[0]||recordExamples(riskRecords,r=>[r.notes,r.outcome].filter(text).join(' '))[0]||(!worries&&!reasons?workerExamples(shifts,barriersPattern)[0]:'');
  f.barriers=compactSummary([worries?'Worries: '+worries+'.':'',reasons?'Reasons: '+reasons+'.':''],riskExample,'');
  f.withoutSupport=workerExamples(shifts,withoutPattern)[0]||recordExamples(riskRecords,r=>[r.notes,r.outcome].filter(v=>withoutPattern.test(text(v))).join(' '))[0]||dayExamples(days,e=>[...matchingSentences(e.riskDetails,withoutPattern),...matchingSentences(e.reviewContext,withoutPattern)])[0]||'';
  return goal;
}
export function generateAutomaticReport(selection,draft=newReportDraft()){
  const groups=new Map(),other='Other evidence to review',dateAreas=new Map();
  const add=(label,id)=>{if(!groups.has(label))groups.set(label,new Set());groups.get(label).add(id);};
  for(const row of selection.days||[]){
    const areas=dayAreas(row);dateAreas.set(row.date,areas);
    if(areas.length)for(const area of areas)add(area,'day:'+row.date);else add(other,'day:'+row.date);
  }
  for(const row of selection.records||[]){
    // Saved records with no explicit support area remain available to assign manually.
    const area=row.kind==='goal'?areaForCategory(row.title):null;
    add(area||other,'record:'+row.id);
  }
  for(const row of selection.shifts||[]){
    const areas=dateAreas.get(row.date)||[];
    add(areas.length===1?areas[0]:other,'shift:'+row.id);
  }
  const order=[...Object.values(areaNames),other];
  const choices=order.filter(label=>groups.has(label)).map(label=>({label,sources:[...groups.get(label)]}));
  const goals=choices.map((choice,i)=>automaticArea(choice,selection,i));
  const unlinked=[...(groups.get(other)||[])];
  return {...draft,auto:true,origin:'automatic',goals:goals.length?goals:[emptyReportGoal('g1')],nextId:Math.max(2,goals.length+1),unlinked,reviewedSignature:'',evidenceSignature:JSON.stringify([selection.days||[],selection.records||[],selection.shifts||[]])};
}
export function syncAutomaticDraft(selection,draft,force=false){
  if(!draft||(!force&&!draft.auto))return draft;
  const signature=JSON.stringify([selection.days||[],selection.records||[],selection.shifts||[]]);
  if(!force&&signature===draft.evidenceSignature)return draft;
  Object.assign(draft,generateAutomaticReport(selection,draft));
  return draft;
}
export function markReportEdited(draft){
  draft.auto=false;draft.origin=draft.origin==='automatic'||draft.origin==='automatic-edited'?'automatic-edited':'manual';draft.reviewedSignature='';
}
export function hasReportDraft(draft){return !!draft?.goals?.some(goal=>reportFields.some(([key])=>text(goal.fields?.[key])));}
export function reportSignature(selection,draft){
  return JSON.stringify([selection.days||[],selection.records||[],selection.shifts||[],(draft?.goals||[]).map(g=>[g.kind,g.fields,g.sources])]);
}
export function reportReviewed(selection,draft){return !!draft?.reviewedSignature&&draft.reviewedSignature===reportSignature(selection,draft);}
export function reportStatus(selection,draft){return reportReviewed(selection,draft)?'You marked this draft and the selected evidence as reviewed. Nothing has been submitted.':'Draft not marked reviewed. Check the wording and selected evidence before sharing.';}
function sourceRefs(selection,goal){
  const lookup=new Map(reportSources(selection).map(source=>[source.id,source]));
  return [...new Set(goal.sources||[])].map(id=>lookup.get(id)).filter(Boolean);
}
function sourceLabels(selection,goal){return sourceRefs(selection,goal).map(source=>source.label);}
const sourceAnchor=id=>'source-'+id.replace(':','-');
function authoredGoals(draft){return (draft?.goals||[]).filter(goal=>reportFields.some(([key])=>text(goal.fields?.[key])));}
function reportFieldHTML(value){
  const lines=text(value).split(/\n+/).map(line=>line.trim()).filter(Boolean);
  let html='',examples=[];
  const flush=()=>{if(examples.length){html+='<ul class="pp-report-examples">'+examples.join('')+'</ul>';examples=[];}};
  for(const line of lines){
    const source=line.match(/^(\d{1,2} [A-Za-z]{3,4} \d{4}, (?:My day|Shift note|Saved goal|Saved risk)[^:]*):\s*(.+)$/);
    if(source){examples.push('<li><span class="pp-report-evidence-label">'+escape(source[1])+'</span><p>'+escape(source[2])+'</p></li>');}
    else{flush();html+='<p>'+escape(line)+'</p>';}
  }
  flush();return html;
}
export function reportPreviewHTML(selection,draft,printable=false){
  const goals=authoredGoals(draft),reviewed=reportReviewed(selection,draft);
  if(!goals.length)return printable?'':'<p class="pp-hint">Choose evidence or add an area of support to start the report.</p>';
  const status=reviewed?'Participant marked this draft reviewed.':'Draft, not marked reviewed.';
  return '<section class="pp-report-preview"><h2>Support needs and functional impact</h2><div class="pp-report-disclaimer"><p class="pp-review-state">'+escape(status)+'</p><p>'+escape(draft?.origin==='automatic'?'Summary of selected records. Support requests and plan goals need your confirmation.':'Participant-edited report.')+' This is not a clinical assessment.</p></div>'+
    goals.map((goal,i)=>{
      const sources=sourceRefs(selection,goal),lost=(goal.sources||[]).length-sources.length;
      const title=text(goal.fields?.area)||'Area of support '+(i+1);
      const linkList=sources.length?'<ul>'+sources.map(source=>'<li><a href="#'+escape(sourceAnchor(source.id))+'"'+(printable?'':' data-pack-source="'+escape(sourceAnchor(source.id))+'"')+'>'+escape(source.label)+'</a></li>').join('')+'</ul>':'<p class="pp-report-missing">No selected source linked to this area.</p>';
      const linkWarning=lost?'<p class="pp-report-missing">A previously linked source is no longer selected.</p>':'';
      const links=printable?'<div class="pp-report-links"><h4>Source evidence in the appendix</h4>'+linkList+linkWarning+'</div>':'<details class="pp-report-links"><summary>Linked source evidence, '+sources.length+'</summary>'+linkList+linkWarning+'</details>';
      // Do not fill a printed report with empty repeated template labels. Requested support
      // and the proposed hours remain visibly unspecified until the participant enters them.
      const order=['support','recordedSupport','requested','frequency','duration','impact','independence','barriers','withoutSupport','maintenance','progress','goal','measure'];
      const fields=order.map(key=>reportFields.find(([field])=>field===key)).filter(([key])=>!printable||text(goal.fields?.[key])||['requested','frequency','duration'].includes(key));
      return '<article class="pp-report-goal"><header class="pp-report-goal-head"><h3>'+escape(title)+'</h3></header><dl class="pp-report-fields">'+fields.map(([key,label])=>'<div class="pp-report-field-block pp-report-'+key+'"><dt>'+escape(label)+'</dt><dd'+(text(goal.fields?.[key])?'':' class="pp-report-missing"')+'>'+(text(goal.fields?.[key])?reportFieldHTML(goal.fields[key]):'Not specified')+'</dd></div>').join('')+'</dl>'+links+'</article>';
    }).join('')+'</section>';
}
export function reportEditorHTML(selection,draft,openAreas){
  const state=draft||newReportDraft(),sources=reportSources(selection),choices=recordedGoalChoices(selection);
  return '<section class="pp-report-editor" aria-labelledby="pp-report-title"><header><div><h2 id="pp-report-title" class="sr-only">Edit support areas</h2><p class="pp-hint"><span data-report-mode>'+escape(state.auto?'Selected records fill the evidence fields. Enter your own support requests.':'Your edits are retained unless you rebuild the report.')+'</span> Drafts stay in this unlocked session until you download. <a href="https://ndis.gov.au/providers/working-participants/allied-health-professionals/how-write-plan-reassessment-report" target="_blank" rel="noopener noreferrer">NDIS report guidance</a>.</p></div><button type="button" class="button" data-personal="report-add">Add support area</button></header>'+
    state.goals.map((goal,i)=>{
      const starter=choices.length?'<label class="pp-report-starter">Link a relevant goal<select data-personal="report-use-goal" data-goal="'+escape(goal.id)+'"><option value="">Choose a recorded goal</option>'+choices.map((choice,j)=>'<option value="'+j+'">'+escape(choice.label)+'</option>').join('')+'</select><small>Suggested wording, confirm against your actual plan.</small></label>':'<p class="pp-hint">Enter the actual goal from your plan, if relevant.</p>';
      const fields=reportFields.map(([key,label,placeholder])=>'<label class="pp-report-field'+(['area','goal','requested'].includes(key)?' pp-report-wide':'')+'"><span>'+escape(label)+'</span><textarea data-personal="report-field" data-goal="'+escape(goal.id)+'" data-field="'+key+'" maxlength="5000" rows="'+(key==='area'?1:['frequency','duration'].includes(key)?2:3)+'" placeholder="'+escape(placeholder)+'">'+escape(goal.fields?.[key]||'')+'</textarea></label>').join('');
      const links=sources.length?'<details class="pp-report-source-picker"><summary>Link evidence, '+sourceLabels(selection,goal).length+' linked</summary><div>'+sources.map(source=>'<label><input type="checkbox" data-personal="report-source" data-goal="'+escape(goal.id)+'" value="'+escape(source.id)+'" '+((goal.sources||[]).includes(source.id)?'checked':'')+'>'+escape(source.label)+'</label>').join('')+'</div></details>':'<p class="pp-hint">Choose evidence to link to this area.</p>';
      return '<details class="pp-report-edit-card" data-pr-detail="area-'+escape(goal.id)+'"'+(openAreas?.has('area-'+goal.id)||(!openAreas&&i===0)?' open':'')+'><summary>'+escape(text(goal.fields.area)||'Area '+(i+1))+'</summary><div class="pp-report-area-body"><div class="pp-report-grid">'+fields+'</div>'+starter+links+'<button type="button" class="button" data-personal="report-remove" data-goal="'+escape(goal.id)+'">Remove area</button></div></details>';
    }).join('')+
    '<label class="pp-report-review"><input type="checkbox" data-personal="report-reviewed" '+(reportReviewed(selection,state)?'checked':'')+' '+(selection.total||hasReportDraft(state)?'':'disabled')+'>I have reviewed this draft and the selected evidence.</label>'+
    '<p class="pp-review-state" data-report-status>'+escape(reportStatus(selection,state))+'</p></section>';
}
