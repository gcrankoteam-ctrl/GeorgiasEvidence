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
export function newReportDraft(){return {nextId:2,goals:[emptyReportGoal('g1')],reviewedSignature:''};}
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
export function hasReportDraft(draft){return !!draft?.goals?.some(goal=>reportFields.some(([key])=>text(goal.fields?.[key])));}
export function reportSignature(selection,draft){
  return JSON.stringify([selection.days||[],selection.records||[],selection.shifts||[],(draft?.goals||[]).map(g=>[g.fields,g.sources])]);
}
export function reportReviewed(selection,draft){return !!draft?.reviewedSignature&&draft.reviewedSignature===reportSignature(selection,draft);}
export function reportStatus(selection,draft){return reportReviewed(selection,draft)?'You marked this draft and the selected evidence as reviewed. Nothing has been submitted.':'Draft not marked reviewed. Check the wording and selected evidence before sharing.';}
function sourceLabels(selection,goal){
  const lookup=new Map(reportSources(selection).map(s=>[s.id,s.label]));
  return [...new Set(goal.sources||[])].map(id=>lookup.get(id)).filter(Boolean);
}
function authoredGoals(draft){return (draft?.goals||[]).filter(goal=>reportFields.some(([key])=>text(goal.fields?.[key])));}
export function reportPreviewHTML(selection,draft,printable=false){
  const goals=authoredGoals(draft),reviewed=reportReviewed(selection,draft);
  if(!goals.length)return printable?'':'<p class="pp-hint">No report wording added yet. The download contains your selected source evidence.</p>';
  return '<section class="pp-report-preview"><h2>Participant review report draft</h2><p class="pp-review-state">'+escape(reviewed?'Participant marked this draft reviewed.':'Draft, not marked reviewed.')+' This is participant-authored wording, not a clinician assessment.</p>'+
    goals.map((goal,i)=>{
      const labels=sourceLabels(selection,goal);
      const lost=(goal.sources||[]).length-labels.length;
      return '<article class="pp-report-goal"><h3>Goal '+(i+1)+(text(goal.fields?.goal)?', '+escape(goal.fields.goal):'')+'</h3>'+(!text(goal.fields?.goal)?'<p class="pp-report-missing">No goal wording drafted.</p>':'')+'<dl class="pp-report-fields">'+
        reportFields.filter(([key])=>key!=='goal').map(([key,label])=>'<div><dt>'+escape(label)+'</dt><dd'+(text(goal.fields?.[key])?'':' class="pp-report-missing"')+'>'+escape(text(goal.fields?.[key])||'Not drafted')+'</dd></div>').join('')+
        '</dl><div class="pp-report-links"><h4>Linked source evidence</h4>'+(labels.length?'<ul>'+labels.map(label=>'<li>'+escape(label)+'</li>').join('')+'</ul>':'<p class="pp-report-missing">No selected source linked to this goal.</p>')+
        (lost?'<p class="pp-report-missing">A previously linked source is no longer selected.</p>':'')+'</div></article>';
    }).join('')+'</section>';
}
export function reportEditorHTML(selection,draft){
  const state=draft||newReportDraft(),sources=reportSources(selection),choices=recordedGoalChoices(selection);
  return '<section class="pp-report-editor" aria-labelledby="pp-report-title"><header><div><h2 id="pp-report-title">Review report draft</h2><p class="pp-hint">Use the recorded evidence to describe your support needs. Confirm your plan goal and any proposed frequency or duration. Drafts stay in this unlocked session until you download. <a href="https://ndis.gov.au/providers/working-participants/allied-health-professionals/how-write-plan-reassessment-report" target="_blank" rel="noopener noreferrer">NDIS report guidance</a>.</p></div><button type="button" class="button" data-personal="report-add">Add goal</button></header>'+
    state.goals.map((goal,i)=>{
      const starter=choices.length?'<label class="pp-report-starter">Start from a recorded goal<select data-personal="report-use-goal" data-goal="'+escape(goal.id)+'"><option value="">Choose a recorded goal</option>'+choices.map((choice,j)=>'<option value="'+j+'">'+escape(choice.label)+'</option>').join('')+'</select><small>Suggested wording, confirm against your actual plan.</small></label>':'<p class="pp-hint">Select goal evidence in the picker below to see goal starters.</p>';
      const fields=reportFields.map(([key,label,placeholder])=>'<label class="pp-report-field'+(key==='goal'?' pp-report-wide':'')+'"><span>'+escape(label)+'</span><textarea data-personal="report-field" data-goal="'+escape(goal.id)+'" data-field="'+key+'" maxlength="5000" rows="'+(['frequency','duration'].includes(key)?2:3)+'" placeholder="'+escape(placeholder)+'">'+escape(goal.fields?.[key]||'')+'</textarea></label>').join('');
      const links=sources.length?'<details class="pp-report-source-picker"><summary>Link selected evidence to this goal, '+sourceLabels(selection,goal).length+' linked</summary><div>'+sources.map(source=>'<label><input type="checkbox" data-personal="report-source" data-goal="'+escape(goal.id)+'" value="'+escape(source.id)+'" '+((goal.sources||[]).includes(source.id)?'checked':'')+'>'+escape(source.label)+'</label>').join('')+'</div></details>':'<p class="pp-hint">Select dated records or shift notes before linking evidence.</p>';
      return '<article class="pp-report-edit-card"><header><h3>Goal '+(i+1)+'</h3><button type="button" class="button" data-personal="report-remove" data-goal="'+escape(goal.id)+'">Remove goal draft</button></header>'+starter+'<div class="pp-report-grid">'+fields+'</div>'+links+'</article>';
    }).join('')+
    '<label class="pp-report-review"><input type="checkbox" data-personal="report-reviewed" '+(reportReviewed(selection,state)?'checked':'')+' '+(selection.total||hasReportDraft(state)?'':'disabled')+'>I have reviewed this draft and the selected evidence.</label>'+
    '<p class="pp-review-state" data-report-status>'+escape(reportStatus(selection,state))+'</p></section>';
}
