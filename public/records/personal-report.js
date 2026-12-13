// Participant-authored report draft. All recommendations stay explicitly editable.
// The selected source records are evidence, not a clinical assessment.
const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const text=v=>typeof v==='string'?v.trim():'';
const dateLabel=date=>new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00Z'));
export const reportFields=[
  ['goal','My NDIS goal','Write the actual goal from your plan, or edit a starter below.'],
  ['impact','Current functional impact','What is difficult or unsafe, and what help do you need in day-to-day life?'],
  ['support','Support needed and why','What support would help you work towards this goal, and why?'],
  ['frequency','Recommended frequency','How often is this support needed? Enter the proposed frequency, not the recorded total.'],
  ['duration','Recommended duration','How long per visit or over what period?'],
  ['progress','Progress and outcomes so far','What has changed or been maintained with support? Use your dated evidence.'],
  ['barriers','Barriers and risks','What has made progress difficult, or raised concerns?'],
  ['withoutSupport','What may happen without support','Describe the likely impact based on your evidence.'],
  ['measure','How to measure progress','What functional outcome or change would help you see progress?']
];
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
  return text(entry.reviewContext).split('\n').map(l=>l.trim()).filter(l=>/^(?:Things I could not manage|Other things I could not manage|Wellbeing):/i.test(l));
}
function dayExamples(days,read,limit=1){
  // One concise dated example per day. The selected source notes remain in the appendix.
  const lines=[];
  for(const row of [...days].sort((a,b)=>b.date.localeCompare(a.date))){
    const entries=entriesOf(row),parts=unique(entries.flatMap(entry=>{const value=read(entry);return (Array.isArray(value)?value:[value]).filter(text);}));
    if(parts.length)lines.push(dated(entries.length>1?'My day, '+entries.length+' notes':'My day',row.date,parts.join('; ')));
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
  return ordered.slice(0,limit).map(([label,count])=>label+(count>1?' ('+count+' dates)':'')).join(', ')+(ordered.length>limit?'; '+(ordered.length-limit)+' other recorded items':'');
}
function datesWith(days,read){return days.filter(row=>entriesOf(row).some(entry=>!!text(read(entry)))).length;}
function compactSummary(parts,example,fallback){
  const lines=parts.filter(Boolean);
  if(example)lines.push(example);
  return lines.length?lines.join('\n'):fallback;
}
function hours(minutes){
  const h=Math.floor(minutes/60),m=minutes%60;
  return [h?h+' '+(h===1?'hour':'hours'):'',m||!h?m+' '+(m===1?'minute':'minutes'):''].filter(Boolean).join(' ');
}
const measureSuggestions={
  'Home and daily activities':'Track essential personal care and household tasks attempted, completed, or not managed, and the assistance required.',
  'Physical health':'Track recorded participation, attendance, support required, and changes in functional capacity.',
  'Communication and autonomy':'Track how I communicate needs and choices, the support used, and situations where I need extra assistance.',
  'Emotional wellbeing':'Track daily demands, regulation support used, and tasks I can continue or need to stop.',
  'Relationships and community':'Track community and social activities attempted, support needed, and barriers to participation.',
  'Professional and creative pursuits':'Track meaningful work or creative activities attempted, assistance needed, and barriers.'
};
const impactPattern=/\b(?:difficulty|difficult|harder|could not|unable|needed help|needed assistance|fatigue|pain|unsafe|struggl(?:ed|ing))\b/i;
const supportPattern=/\b(?:helped|assisted|supported|prompted|reassured|supervised|provided support|support with|completed tasks)\b/i;
const outcomePattern=/\b(?:made progress|maintained|made some progress|was able|completed|participated|achieved|accomplished)\b/i;
const barriersPattern=/\b(?:risk|worried|worry|barrier|unsafe|difficulty|fatigue|pain|overwhelmed)\b/i;
const withoutPattern=/\b(?:without (?:help|support|assistance|this support|the support)|if (?:support|help|assistance) (?:was|were|is) not (?:available|provided))\b/i;
function automaticGoal(choice,selection,index){
  const explicit=new Set(choice.sources),days=(selection.days||[]).filter(row=>explicit.has('day:'+row.date));
  const dates=new Set(days.map(row=>row.date));
  const goalRecords=(selection.records||[]).filter(row=>row.kind==='goal'&&explicit.has('record:'+row.id));
  const riskRecords=(selection.records||[]).filter(row=>row.kind==='risk'&&(dates.has(row.date)||explicit.has('record:'+row.id)));
  const shifts=(selection.shifts||[]).filter(row=>dates.has(row.date)||explicit.has('shift:'+row.id));
  const goal=emptyReportGoal('g'+(index+1)),f=goal.fields;
  goal.kind=choice.label==='Unlinked evidence'?'unlinked':'goal';
  goal.sources=unique([...choice.sources,...riskRecords.map(r=>'record:'+r.id),...shifts.map(r=>'shift:'+r.id)]);
  f.goal=choice.wording;
  const unmanaged=recordedPatterns(days,e=>e.unmanagedTasks||[]);
  const impactExample=dayExamples(days,e=>unique([e.note,...contextLines(e)]))[0]||workerExamples(shifts,impactPattern)[0];
  f.impact=compactSummary([unmanaged?'Tasks recorded as not managed: '+unmanaged+'.':''],impactExample,'No explicit functional impact identified. Check the source notes.');

  const supportTasks=recordedPatterns(days,e=>e.supportTasks||[]);
  const assistance=recordedPatterns(days,e=>e.assistance);
  const supportExample=dayExamples(days,e=>e.supportEnabled||(!supportTasks?e.support:e.supportMaintained))[0]||
    workerExamples(shifts,supportPattern)[0]||recordExamples(goalRecords,r=>r.notes)[0];
  const supportSummary=compactSummary([supportTasks?'Support recorded: '+supportTasks+'.':'',assistance?'Assistance recorded: '+assistance+'.':''],supportExample,'No specific assistance identified.');
  f.support=supportSummary+'\nFuture support and rationale need confirmation.';

  const timed=days.filter(row=>Number.isSafeInteger(row.minutes)&&row.minutes>=0),positive=timed.filter(row=>row.minutes>0);
  const conflicts=days.filter(row=>!Number.isSafeInteger(row.minutes)&&new Set(entriesOf(row).filter(e=>Number.isSafeInteger(e.minutes)&&e.minutes>=0).map(e=>e.minutes)).size>1).length;
  const timedShifts=shifts.filter(row=>Number.isSafeInteger(row.minutes)&&row.minutes>=0);
  f.frequency=compactSummary([
    days.length?'Support time recorded on '+timed.length+' of '+days.length+' linked My day dates, more than zero on '+positive.length+'.':'',
    shifts.length?shifts.length+' selected shift note'+(shifts.length===1?'':'s')+', not the full roster.':'',
    'Recommended future frequency is not yet confirmed.'
  ],'','No recorded frequency available.');
  f.duration=compactSummary([
    timed.length?'My day total: '+hours(timed.reduce((sum,row)=>sum+row.minutes,0))+'.':'No single recorded My day duration.',
    conflicts?'Conflicting daily durations were excluded.':'',
    timedShifts.length?'Worker shift notes separately record '+hours(timedShifts.reduce((sum,row)=>sum+row.minutes,0))+' in '+timedShifts.length+' note'+(timedShifts.length===1?'':'s')+'. Do not add this to the My day total.':'',
    'Recorded duration, not a recommendation.'
  ],'','No duration recorded.');

  const enabled=datesWith(days,e=>e.supportEnabled),maintained=datesWith(days,e=>e.supportMaintained),outcomes=datesWith(days,e=>Object.hasOwn(e,'reviewOutcome')?e.reviewOutcome:e.outcome);
  const progressExample=dayExamples(days,e=>unique([e.supportEnabled&&'What support enabled: '+e.supportEnabled,e.supportMaintained&&'What support helped maintain: '+e.supportMaintained,Object.hasOwn(e,'reviewOutcome')?e.reviewOutcome:e.outcome]))[0]||
    recordExamples(goalRecords,r=>r.outcome)[0]||workerExamples(shifts,outcomePattern)[0];
  f.progress=compactSummary([
    enabled?'Support enabled, recorded on '+enabled+' date'+(enabled===1?'':'s')+'.':'',
    maintained?'Maintenance recorded on '+maintained+' date'+(maintained===1?'':'s')+'.':'',
    outcomes?'Outcomes recorded on '+outcomes+' date'+(outcomes===1?'':'s')+'.':''
  ],progressExample,'No explicit progress or maintenance outcome identified. Do not infer improvement from attendance or hours.');

  const worries=recordedPatterns(days,e=>Array.isArray(e.riskChoices)?e.riskChoices:[]);
  const reasons=recordedPatterns(days,e=>Array.isArray(e.riskReasons)?e.riskReasons:[]);
  const riskExample=dayExamples(days,e=>e.riskDetails)[0]||recordExamples(riskRecords,r=>[r.notes,r.outcome].filter(text).join(' '))[0]||(!worries&&!reasons?workerExamples(shifts,barriersPattern)[0]:'');
  f.barriers=compactSummary([worries?'Worries recorded: '+worries+'.':'',reasons?'Reasons recorded: '+reasons+'.':''],riskExample,'No specific barrier or risk identified. This does not establish that risk is absent.');
  const without=workerExamples(shifts,withoutPattern)[0]||recordExamples(riskRecords,r=>[r.notes,r.outcome].filter(v=>withoutPattern.test(text(v))).join(' '))[0]||
    dayExamples(days,e=>[...matchingSentences(e.riskDetails,withoutPattern),...matchingSentences(e.reviewContext,withoutPattern)])[0];
  f.withoutSupport=without||'The automatic draft did not identify an explicit without-support statement. Confirm from the source notes.';
  f.measure='Suggested tracking: '+(measureSuggestions[choice.label]||'Compare dated functional activities, assistance required, and what was maintained or changed.');
  return goal;
}
export function generateAutomaticReport(selection,draft=newReportDraft()){
  const choices=recordedGoalChoices(selection);
  const sources=reportSources(selection);
  const groups=choices.length?choices:sources.length?[{label:'Unlinked evidence',wording:'NDIS goal wording not recorded in the selected evidence. Confirm the applicable goal.',sources:sources.map(source=>source.id)}]:[];
  const goals=groups.map((choice,i)=>automaticGoal(choice,selection,i));
  const linked=new Set(goals.flatMap(goal=>goal.sources));
  // Source evidence without a recorded goal remains explicitly unlinked, not a fabricated goal.
  const unlinked=sources.filter(source=>!linked.has(source.id)).map(source=>source.id);
  if(unlinked.length)goals.push(automaticGoal({label:'Unlinked evidence',wording:'NDIS goal link not recorded for these additional selected sources. Confirm the applicable goal.',sources:unlinked},selection,goals.length));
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
function sourceLabels(selection,goal){
  const lookup=new Map(reportSources(selection).map(s=>[s.id,s.label]));
  return [...new Set(goal.sources||[])].map(id=>lookup.get(id)).filter(Boolean);
}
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
  if(!goals.length)return printable?'':'<p class="pp-hint">Choose evidence below, or generate from this month. The report will be assembled automatically.</p>';
  return '<section class="pp-report-preview"><h2>Participant review report draft</h2><div class="pp-report-disclaimer"><p class="pp-review-state">'+escape(reviewed?'Participant marked this draft reviewed.':'Draft, not marked reviewed.')+'</p><p>'+escape(draft?.origin==='automatic'?'Automatically assembled from selected recorded evidence. Common recorded patterns and brief dated examples are summarised. Full source evidence follows. Confirm goal wording, proposed support and tracking. Same-day worker notes provide context, not confirmed goal outcomes.':draft?.origin==='automatic-edited'?'Automatically assembled and edited by the participant.':'Participant-authored wording.')+' This is not a clinician assessment.</p></div>'+
    goals.map((goal,i)=>{
      const labels=sourceLabels(selection,goal);
      const lost=(goal.sources||[]).length-labels.length;
      const caption=goal.kind==='unlinked'?'Other selected evidence':'Goal '+(i+1),title=text(goal.fields?.goal);
      const linkList=labels.length?'<ul>'+labels.map(label=>'<li>'+escape(label)+'</li>').join('')+'</ul>':'<p class="pp-report-missing">No selected source linked to this goal.</p>';
      const linkWarning=lost?'<p class="pp-report-missing">A previously linked source is no longer selected.</p>':'';
      const links=printable?'<div class="pp-report-links"><h4>Linked source evidence</h4>'+linkList+linkWarning+'</div>':
        '<details class="pp-report-links"><summary>Linked source evidence, '+labels.length+'</summary>'+linkList+linkWarning+'</details>';
      return '<article class="pp-report-goal"><header class="pp-report-goal-head"><p class="pp-report-kicker">'+escape(caption)+'</p><h3>'+escape(title||'No goal wording drafted.')+'</h3><p class="pp-report-source-count">'+labels.length+' linked source'+(labels.length===1?'':'s')+'</p></header><dl class="pp-report-fields">'+
        reportFields.filter(([key])=>key!=='goal').map(([key,label])=>'<div class="pp-report-field-block pp-report-'+key+'"><dt>'+escape(label)+'</dt><dd'+(text(goal.fields?.[key])?'':' class="pp-report-missing"')+'>'+(text(goal.fields?.[key])?reportFieldHTML(goal.fields[key]):'Not drafted')+'</dd></div>').join('')+
        '</dl>'+links+'</article>';
    }).join('')+(draft?.unlinked?.length?'<div class="pp-report-links"><p>Evidence without a recorded goal link is included as context, rather than being assigned to an existing goal.</p></div>':'')+'</section>';
}
export function reportEditorHTML(selection,draft){
  const state=draft||newReportDraft(),sources=reportSources(selection),choices=recordedGoalChoices(selection);
  return '<section class="pp-report-editor" aria-labelledby="pp-report-title"><header><div><h2 id="pp-report-title">Review report draft</h2><p class="pp-hint"><span data-report-mode>'+escape(state.auto?'This draft updates automatically when you select evidence. You can edit any field.':'Your edits are retained. Regenerate the report to replace them with an automatic draft.')+'</span> Confirm plan goals and proposed frequency or duration. Drafts stay in this unlocked session until you download. <a href="https://ndis.gov.au/providers/working-participants/allied-health-professionals/how-write-plan-reassessment-report" target="_blank" rel="noopener noreferrer">NDIS report guidance</a>.</p></div><button type="button" class="button" data-personal="report-add">Add goal</button></header>'+
    state.goals.map((goal,i)=>{
      const starter=choices.length?'<label class="pp-report-starter">Start from a recorded goal<select data-personal="report-use-goal" data-goal="'+escape(goal.id)+'"><option value="">Choose a recorded goal</option>'+choices.map((choice,j)=>'<option value="'+j+'">'+escape(choice.label)+'</option>').join('')+'</select><small>Suggested wording, confirm against your actual plan.</small></label>':'<p class="pp-hint">Select goal evidence in the picker below to see goal starters.</p>';
      const fields=reportFields.map(([key,label,placeholder])=>'<label class="pp-report-field'+(key==='goal'?' pp-report-wide':'')+'"><span>'+escape(label)+'</span><textarea data-personal="report-field" data-goal="'+escape(goal.id)+'" data-field="'+key+'" maxlength="5000" rows="'+(['frequency','duration'].includes(key)?2:3)+'" placeholder="'+escape(placeholder)+'">'+escape(goal.fields?.[key]||'')+'</textarea></label>').join('');
      const links=sources.length?'<details class="pp-report-source-picker"><summary>Link selected evidence to this goal, '+sourceLabels(selection,goal).length+' linked</summary><div>'+sources.map(source=>'<label><input type="checkbox" data-personal="report-source" data-goal="'+escape(goal.id)+'" value="'+escape(source.id)+'" '+((goal.sources||[]).includes(source.id)?'checked':'')+'>'+escape(source.label)+'</label>').join('')+'</div></details>':'<p class="pp-hint">Select dated records or shift notes before linking evidence.</p>';
      return '<article class="pp-report-edit-card"><header><h3>'+(goal.kind==='unlinked'?'Other selected evidence':'Goal '+(i+1))+'</h3><button type="button" class="button" data-personal="report-remove" data-goal="'+escape(goal.id)+'">Remove goal draft</button></header>'+starter+'<div class="pp-report-grid">'+fields+'</div>'+links+'</article>';
    }).join('')+
    '<label class="pp-report-review"><input type="checkbox" data-personal="report-reviewed" '+(reportReviewed(selection,state)?'checked':'')+' '+(selection.total||hasReportDraft(state)?'':'disabled')+'>I have reviewed this draft and the selected evidence.</label>'+
    '<p class="pp-review-state" data-report-status>'+escape(reportStatus(selection,state))+'</p></section>';
}
