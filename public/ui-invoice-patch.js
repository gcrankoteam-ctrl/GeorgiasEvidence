/* Interface changes only. Data, permissions and record updates remain owned
   by the existing app. This file contains no workbook identifiers or records. */
(function applyInvoiceInterface(){
  if(window.__invoiceInterfaceApplied)return;
  window.__invoiceInterfaceApplied=true;
// Keep the two label lines inside the taller expanded submit action.
const submitLabel = document.querySelector('#submit-shortcut .shell-submit-label');
if (submitLabel) submitLabel.innerHTML = '<span class="shell-submit-word">Submit</span><span class="shell-submit-note">shift note</span>';
// Start with the current Melbourne month, retaining a month the user chooses.
if (typeof journalMonthKey !== 'undefined' && !journalMonthKey && typeof melbourneToday === 'function') {
  journalMonthKey = melbourneToday().slice(0, 7);
}
if (typeof window.loadExamples === 'function') {
  const originalLoadExamples = window.loadExamples;
  window.loadExamples = function() {
    const selectedMonth = journalMonthKey || melbourneToday().slice(0, 7);
    const result = originalLoadExamples.apply(this, arguments);
    window.loadAppMonth(selectedMonth);
    return result;
  };
}
// Support and Funding uses three people and an upward trend arrow.
// The existing button supplies its accessible name and teal icon colour.
const supportIcon = document.querySelector('#nav [data-view="support"] .shell-nav-icon');
if (supportIcon) {
  supportIcon.innerHTML = '<svg viewBox="0 0 100 100" focusable="false" aria-hidden="true" style="width:100%;height:auto;stroke-width:4.3"><path d="M13 39 L35 20 L52 31 L85 6 M71 7 L85 6 L82 20"/><circle cx="19" cy="67" r="10"/><circle cx="50" cy="58" r="13"/><circle cx="81" cy="67" r="10"/><path d="M4 94 V89 Q4 79 19 79 Q27 79 31 85 M96 94 V89 Q96 79 81 79 Q73 79 69 85 M31 94 V85 Q31 73 50 73 Q69 73 69 85 V94 M4 94 H96"/></svg>';
}
// Swap the two existing worker colours wherever the shared palette is used.
// Keep the app's alternate names mapped to the same people.
if (typeof window.workerColour === 'function') {
  const originalWorkerColour = window.workerColour;
  window.workerColour = function(name) {
    const normalized = String(name).trim().toLowerCase().replace(/\s+/g, ' ');
    if (normalized === 'ela' || normalized === 'elana') {
      return ['#D8833B', '#000000'];
    }
    if (normalized === 'mr pea' || normalized === 'mr. pea' || normalized === 'craig') {
      return originalWorkerColour.call(this, 'Ela');
    }
    return originalWorkerColour.apply(this, arguments);
  };
}
// Rename the visible risk choice while preserving its saved answer and wording.
if (typeof contextChoices !== 'undefined') {
  const communicationRisk = contextChoices.risk?.choices?.find(choice => choice[0] === 'Communication and control');
  if (communicationRisk) communicationRisk[0] = 'Communication, choice and control';
}
// Status notes carry an inline alignment rule. Update it at the source so
// Away and Cancelled/Missed notes stay left aligned after every render.
if (typeof window.calendarLineStyle === 'function' && typeof window.calendarStatusLine === 'function') {
  const originalCalendarLineStyle = window.calendarLineStyle;
  window.calendarLineStyle = function(line, day) {
    const style = originalCalendarLineStyle.apply(this, arguments);
    return window.calendarStatusLine(line, day)
      ? style.replace(/text-align\s*:\s*center\s*!important\s*;?/gi, 'text-align:left!important;')
      : style;
  };
}
// A 2025 note uses the existing handover test path. The backend must be
// configured with the matching owner-only routing before this UI is deployed.
function is2025HandoverTest(form) {
  return /^2025-\d{2}-\d{2}$/.test(String(form?.elements.namedItem('date')?.value || ''));
}
if (typeof window.syncNoteEmailCopy === 'function') {
  const originalSyncNoteEmailCopy = window.syncNoteEmailCopy;
  const copyStates = new WeakMap();
  window.syncNoteEmailCopy = function() {
    const form = document.getElementById('note-form');
    const test = is2025HandoverTest(form);
    const copy = form?.elements.namedItem('emailCopy');
    if (form && copy) {
      if (test) {
        if (!copyStates.has(form)) copyStates.set(form, {checked:copy.checked, disabled:copy.disabled});
        copy.checked = false;
        copy.disabled = true;
      } else if (copyStates.has(form)) {
        const previous = copyStates.get(form);
        copy.checked = previous.checked;
        copy.disabled = previous.disabled;
        copyStates.delete(form);
      }
    }
    const result = originalSyncNoteEmailCopy.apply(this, arguments);
    if (form) {
      let help = Array.from(form.querySelectorAll('.note-form-help')).find(node =>
        node.dataset.handoverRouting === 'true' ||
        node.textContent.trim() === 'Handover email to the next scheduled worker is on for every shift note.');
      if (!test) help?.remove();
      else {
        if (!help) {
          help = document.createElement('p');
          help.className = 'note-form-help';
          form.querySelector('.email-copy-field')?.before(help);
        }
        help.dataset.handoverRouting = 'true';
        const message = '2025 test. This note will be saved and its handover sent only to Georgia. Add a handover message or something worth mentioning.';
        if (help.textContent !== message) help.textContent = message;
      }
    }
    return result;
  };
}
if (typeof window.noteFormIssues === 'function') {
  const originalNoteFormIssues = window.noteFormIssues;
  window.noteFormIssues = function(form, step) {
    const issues = originalNoteFormIssues.apply(this, arguments);
    if (is2025HandoverTest(form) && (step === undefined || step === 4) &&
        !String(form.elements.namedItem('notes')?.value || '').trim() &&
        !String(form.elements.namedItem('nextVisitor')?.value || '').trim()) {
      issues.push({key:'notes', label:'Handover test message', step:4,
        message:'Enter a handover message or something worth mentioning for the test.'});
    }
    return issues;
  };
}
if (typeof window.saveNote === 'function') {
  const originalSaveNote = window.saveNote;
  window.saveNote = function(form) {
    if (typeof window.syncNoteEmailCopy === 'function') window.syncNoteEmailCopy();
    return originalSaveNote.apply(this, arguments);
  };
}

// Put the next visitor's schedule in the handover heading. Reuse the existing
// request and its stale-response protection, without looking up extra records.
function nextVisitorSchedule(next) {
  const date = String(next?.date || '').trim();
  const time = String(next?.time || next?.startTime || '').trim();
  const iso = date.match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/);
  const day = iso ? new Date(iso[1]+'T12:00:00Z').toLocaleDateString('en-AU',
    {weekday:'long',day:'numeric',month:'short',timeZone:'UTC'}) : date;
  return [day, time && !day.includes(time) ? time : ''].filter(Boolean).join(', ');
}
if (typeof window.setNextVisitorHeading === 'function') {
  const originalSetNextVisitorHeading = window.setNextVisitorHeading;
  window.setNextVisitorHeading = function(name, schedule) {
    originalSetNextVisitorHeading.call(this, name);
    const heading = document.getElementById('next-visitor-heading');
    if (heading && name && schedule) heading.textContent += ' - '+schedule;
    // The open message box repeats the recipient heading. Keep the schedule
    // beside the name there as well as on the collapsed disclosure.
    const expandedHeading = heading?.closest('.next-visitor-box')?.querySelector('.panel-head h3');
    if (expandedHeading) expandedHeading.textContent = heading.textContent;
  };
}
if (typeof window.loadNextVisitor === 'function') {
  window.loadNextVisitor = function() {
    window.setNextVisitorHeading('');
    const el = document.getElementById('next-visitor-name');
    if (!el) return;
    const request = ++nextVisitorRequest;
    if (!noteDraft.worker || !noteDraft.date) {
      el.textContent = 'Enter the shift date and your name to find the next visitor.';
      return;
    }
    if (exampleMode) {
      const names = ['Ela','Ruby','Hannah','Fab','Freya','Mr Pea'];
      const index = names.indexOf(noteDraft.worker);
      const name = names[(index+1+names.length)%names.length];
      const date = new Date(noteDraft.date+'T12:00:00Z');
      date.setUTCDate(date.getUTCDate()+1);
      const schedule = Number.isFinite(date.getTime())
        ? nextVisitorSchedule({date:date.toISOString().slice(0,10),time:'7:30 am'}) : '';
      window.setNextVisitorHeading(name, schedule);
      el.textContent = 'Fictional example.';
      return;
    }
    if (!window.google?.script?.run) {
      el.textContent = 'Connect the workbook to find the next scheduled visitor.';
      return;
    }
    el.textContent = 'Checking the next scheduled visitor.';
    google.script.run.withSuccessHandler(next => {
      if (request !== nextVisitorRequest) return;
      window.setNextVisitorHeading(next.name, nextVisitorSchedule(next));
      el.textContent = next.name ? '' : next.message;
    }).withFailureHandler(() => {
      if (request === nextVisitorRequest) el.textContent = 'Could not check the next scheduled visitor.';
    }).SUPPORT_APP_nextVisitor(noteDraft.date, noteDraft.worker);
  };
}

// Myra care is a support task, not an outing. Keep the separate Dog walk
// outing option unchanged. The historical task label also meant care.
if (typeof taskChoices !== 'undefined' && taskChoices.includes('Dog walking')) {
  taskChoices[taskChoices.indexOf('Dog walking')] = 'Myra care';
}
// Plain, accurate wording for new shift notes, based on selected answers.
if (typeof window.noteTaskSentences === 'function' && typeof NDISPara_variant_ === 'function') {
  const taskPhrases={
    'Cleaning and tidying':'cleaning and tidying','Laundry':'the laundry',
    'Changed sheets':'changing the sheets','Food preparation':'preparing food',
    'Admin':'admin','Organising':'organising things','Myra care':'Myra’s care',
    'Dog walking':'Myra’s care','Communication':'communication',
    'Social activity':'social activities','Professional participation':'work and professional activities',
    'Self-care':'self care'
  };
  window.noteTaskSentences=function(value,seed){
    const tasks=[...new Set(String(value||'').split(/,\s*/).map(x=>x.trim()).filter(Boolean))];
    if(tasks.some(task=>!Object.hasOwn(taskPhrases,task)))return NDISPara_sentence_(String(value||'').trim());
    if(!tasks.length)return '';
    const homeTasks=new Set(['Cleaning and tidying','Laundry','Changed sheets','Food preparation']);
    const home=tasks.filter(task=>homeTasks.has(task)).map(task=>taskPhrases[task]);
    const remaining=tasks.filter(task=>!homeTasks.has(task)&&task!=='Communication').map(task=>taskPhrases[task]);
    const groups=[];
    if(home.length)groups.push('I supported Georgia with managing the home environment, including '+NDISPara_list_(home)+'.');
    if(tasks.includes('Communication'))groups.push('I supported Georgia with communication.');
    const first=NDISPara_variant_(['I helped Georgia with {items}.','During the shift, I helped Georgia with {items}.','I supported Georgia with {items}.'],seed,'plain tasks');
    for(let i=0;i<remaining.length;i+=4)groups.push((groups.length?'I also helped with {items}.':first).replace('{items}',NDISPara_list_(remaining.slice(i,i+4))));
    return groups.join(' ');
  };
  if(typeof window.NDISPara_assistanceSentence_==='function'){
    const original=window.NDISPara_assistanceSentence_;
    const levels={
      'supervised':['The most help Georgia needed was supervision.','At most, Georgia needed me to supervise.'],
      'reassured':['Reassurance was the most assistance Georgia needed.','At the point when Georgia needed the most help, I offered reassurance.'],
      'assisted when asked':['The highest level of assistance was helping Georgia when asked.','The most assistance Georgia needed was help when requested.'],
      'helped initiate tasks':['At most, Georgia needed my help to get started with tasks.','The highest level of help needed was getting tasks started.'],
      'helped finish tasks':['At most, Georgia needed my help to finish tasks.','The highest level of help needed was help finishing tasks.'],
      'completed tasks for georgia':['At the point when Georgia needed the most help, I did tasks for them.','The highest level of assistance was doing tasks on Georgia’s behalf.']
    };
    window.NDISPara_assistanceSentence_=function(value,seed){
      const key=NDISPara_normalise_(value);
      return Object.hasOwn(levels,key)?NDISPara_variant_(levels[key],seed,'plain assistance'):original.apply(this,arguments);
    };
  }
  const wording={
    difficulties:{
      'Physical strain':'Everyday tasks took longer for Georgia and placed physical strain on their body.',
      'Exhaustion':'Physical exhaustion made self care more difficult and affected Georgia’s safety.',
      'Thinking and planning':'Georgia had less capacity for thinking and planning.',
      'Communication effort':'Communicating required much more effort from Georgia.',
      'Sensory sensitivity':'Sensory demands in Georgia’s surroundings increased their pain and reduced their stamina.',
      'Emotional regulation':'Difficulty with emotional regulation affected Georgia’s ability to start or finish daily activities.',
      'Movement and pain':'Pain restricted Georgia’s movement and ability to carry out everyday activities.',
      'Eating and swallowing':'Georgia needed support with the safety of eating, drinking, chewing or swallowing.'
    },
    enabled:{
      'Communicating':'With assistance, Georgia could communicate and be understood without using excessive energy.',
      'Safety and self care':'Support helped Georgia manage self care and maintain physical safety, reducing the risk of injury and functional deterioration.',
      'Domestic tasks and meals':'Assistance made household tasks, eating and drinking more manageable, with less physical strain and greater safety.',
      'Professional and creative pursuits':'It helped preserve energy for work, creative projects and cultural participation, supporting Georgia’s ongoing contribution.',
      'Connection':'Georgia was also supported to maintain relationships, social connection and community participation, reducing isolation and the need for more intensive support.',
      'Appointments':'Support enabled Georgia to attend appointments and participate more equally in professional and social life, with help to communicate and take part fully.',
      'Autonomy':'The assistance helped Georgia retain autonomy, with their communication, choices and boundaries respected without others taking over.'
    },
    risk:{
      'Self care and nutrition':'self care, nutrition, eating and drinking could have become harder, more exhausting and less safe',
      'Fatigue and mood':'Georgia could have experienced severe fatigue, low motivation and worsening mood, increasing isolation and the risk of a mental health crisis',
      'Communication and control':'communication could have become harder, making it more difficult for Georgia to make decisions, maintain control and protect their autonomy',
      'Communication, choice and control':'communication could have become harder, making it more difficult for Georgia to make decisions, maintain control and protect their autonomy',
      'Household tasks':'essential household tasks would have remained unfinished',
      'Physical safety':'Georgia’s physical safety and wellbeing would have been affected',
      'Relationships':'relationships and social connection could have deteriorated, increasing isolation and reducing community participation',
      'Appointments':'the appointment may have been missed or inaccessible'
    },
    goals:{
      'Daily activities':'completing daily activities safely and consistently',
      'Home':'maintaining a safe, stable and suitable home',
      'Physical health':'maintaining physical function and health',
      'Communication':'communicating and being understood in daily life',
      'Emotional wellbeing':'improving psychosocial wellbeing and developing effective communication strategies',
      'Relationships and community':'maintaining relationships and community connection',
      'Professional and creative pursuits':'building skills and taking part in economic or creative activities'
    },
    later:{
      'Anxiety':'anxiety remaining high','Fatigue':'worsening fatigue',
      'Pain':'increasing pain','Communication':'communication becoming harder',
      'Thinking':'thinking becoming harder','Sleep':'disrupted sleep',
      'Injury risk':'increased risk of injury','Next day support':'Georgia needing more support the following day'
    }
  };
  function humanSection(key,value,fallback){
    const raw=String(value||'').trim();if(!raw)return '';
    const choices=contextChoices[key]?.choices||[];
    const labelsByAnswer=new Map(choices.map(([label,answer])=>[NDISPara_normalise_(answer),label]));
    const parts=NDISPara_choices_(raw,choices.map(([,answer])=>answer));
    const recognised=[],extra=[];
    const priority=key==='difficulties'?['Movement and pain','Emotional regulation','Communication effort','Sensory sensitivity','Physical strain','Exhaustion']:key==='enabled'?['Safety and self care','Communicating','Autonomy','Domestic tasks and meals']:[];
    for(const part of parts){
      const label=labelsByAnswer.get(NDISPara_normalise_(part));
      if(label&&Object.hasOwn(wording[key],label))recognised.push({label,phrase:wording[key][label]});
      else if(!NDISPara_emptyOrNo_(part))extra.push(part);
    }
    // Keep bespoke wording intact, rather than interpreting it.
    if(!recognised.length)return extra.join('\n')||fallback||'';
    const rank=label=>priority.includes(label)?priority.indexOf(label):priority.length;
    recognised.sort((a,b)=>rank(a.label)-rank(b.label));
    const unique=[...new Map(recognised.map(item=>[item.label,item])).values()];
    const phrases=[...new Set(unique.map(item=>item.phrase))],sentences=[];
    if(key==='difficulties')sentences.push(...phrases);
    else if(key==='enabled'){
      // Combine only the two closely related outcomes if both were selected.
      // Each other outcome remains a complete sentence, without implying
      // that a particular task caused an unrecorded improvement.
      const communicationAndAutonomy=unique.some(x=>x.label==='Communicating')&&unique.some(x=>x.label==='Autonomy');
      for(const {label,phrase} of unique){
        if(communicationAndAutonomy&&label==='Autonomy')continue;
        if(communicationAndAutonomy&&label==='Communicating'){
          sentences.push('With assistance, Georgia could communicate and be understood without using excessive energy, while retaining autonomy and having their choices and boundaries respected without others taking over.');
        }else if(label==='Professional and creative pursuits'&&!sentences.length){
          sentences.push(phrase.replace(/^It helped/,'The support helped'));
        }else if(label==='Connection'&&!sentences.length){
          sentences.push(phrase.replace('was also supported','was supported'));
        }else sentences.push(phrase);
      }
    }else if(key==='risk'){
      phrases.forEach((phrase,index)=>{
        const text=index?phrase.charAt(0).toUpperCase()+phrase.slice(1):'Without this support, '+phrase;
        sentences.push(text+'.');
      });
    }else if(key==='goals'){
      for(let i=0;i<phrases.length;i+=4){
        const lead=i?'The support also related to ':'This support worked towards Georgia’s goals of ';
        sentences.push(lead+NDISPara_list_(phrases.slice(i,i+4))+'.');
      }
    }else if(key==='later'){
      // Separate short groups of concerns without repeating the same lead-in.
      for(let i=0;i<phrases.length;i+=4){
        const lead=i?'Other concerns included ':'When I left, I was concerned about ';
        sentences.push(lead+NDISPara_list_(phrases.slice(i,i+4))+'.');
      }
    }
    return [...sentences,...extra].join(' ');
  }
  if(typeof window.noteSentenceSections==='function'){
    const original=window.noteSentenceSections;
    window.noteSentenceSections=function(draft){
      const sections=original.apply(this,arguments);
      const seed=NDISPara_seed_([sentenceEditorState.stamp,draft.worker,draft.date,draft.tasks,draft.difficulties,draft.assistance].join('|'));
      sections.tasks=[window.noteTaskSentences(draft.tasks,seed),String(draft.taskDetails||'').trim()].filter(Boolean).join(' ');
      for(const key of Object.keys(wording))sections[key]=humanSection(key,draft[key],sections[key]);
      return sections;
    };
  }
  // Written observations are the worker's own words, not a generated lead-in.
  if(typeof window.NDISPara_freeText_==='function'){
    window.NDISPara_freeText_=function(value){
      const text=String(value||'').trim();
      return text&&!NDISPara_emptyOrNo_(text.replace(/[.!?]+$/,''))?text:'';
    };
  }
  if(typeof window.NDISPara_contextParagraph_==='function'){
    const original=window.NDISPara_contextParagraph_;
    window.NDISPara_contextParagraph_=function(wellbeing,source,painLocation,moodReason,seed){
      const stateWords={
        'general mood':['lower mood','much lower mood','higher mood','mood'],
        anxiety:['higher anxiety','much higher anxiety','lower anxiety','anxiety'],
        energy:['lower energy','much lower energy','higher energy','energy'],
        cognition:['more difficulty thinking','much more difficulty thinking','less difficulty thinking','thinking'],
        swallowing:['more difficulty swallowing','much more difficulty swallowing','less difficulty swallowing','swallowing'],
        pain:['more pain','much more pain','less pain','pain']
      };
      const states=Array.isArray(wellbeing?.states)?wellbeing.states:[];
      // Keep movement-related pain and emotional wellbeing visible instead of
      // burying them in a list. Only describe states the worker selected.
      const groups=[['pain'],['general mood','anxiety'],['energy','cognition','swallowing']];
      const origin=NDISPara_normalise_(source);
      const reported=origin==='georgia told me',observed=/directly observed/.test(origin),mixed=/combination|both/.test(origin);
      const prefix=reported?'Georgia described ':mixed?'From what I observed and what Georgia told me, Georgia experienced ':observed?'I noticed ':'The note records ';
      const out=[];
      for(const group of groups){
        const comparison=[],challenges=[];
        for(const label of group){
          const state=states.find(item=>item.label===label);
          if(!state)continue;
          const value=state.value,words=stateWords[label];
          if(value==='a challenge')challenges.push(words[3]);
          else if(/worse/.test(value))comparison.push(words[/much/.test(value)?1:0]);
          else if(/better/.test(value))comparison.push(words[2]);
        }
        if(comparison.length)out.push(prefix+NDISPara_list_(comparison)+' compared with usual.');
        if(challenges.length)out.push((reported?'Georgia described difficulty with ':mixed?'From what I observed and what Georgia told me, Georgia had difficulty with ':observed?'I noticed difficulty with ':'The note records difficulty with ')+NDISPara_list_(challenges)+'.');
      }
      // Keep the pain-location format recognised by note and calendar displays.
      if((wellbeing.worse||[]).includes('pain')||(wellbeing.challenge||[]).includes('pain')){
        if(painLocation&&!NDISPara_emptyOrNo_(painLocation))out.push('The recorded pain location was '+NDISPara_sentenceFragment_(NDISPara_lowerFirst_(painLocation))+'.');
      }
      if((wellbeing.worse||[]).includes('general mood')||(wellbeing.challenge||[]).includes('general mood')){
        if(moodReason&&!NDISPara_emptyOrNo_(moodReason))out.push('The factor noted as affecting mood was '+NDISPara_sentenceFragment_(NDISPara_lowerFirst_(moodReason))+'.');
      }
      return out.length?out.join(' '):original.apply(this,arguments);
    };
  }
}

// Worker review replaces only the six evidence categories. Absent metadata
// means a legacy note; an explicitly reviewed empty array means none selected.
function workerReviewedEvidence(note){
  if(!Array.isArray(note?.reviewedEvidenceLabels))return null;
  const allowed=new Set(noteKeywordCategories.map(([,label])=>label));
  return [...new Set(note.reviewedEvidenceLabels.filter(label=>allowed.has(label)))];
}
window.supportWorkerReviewedEvidence=workerReviewedEvidence;
// Manual highlights are references to the unmodified note text. Re-anchor
// only when a moved passage has exactly one matching occurrence.
function workerReviewedPassages(note,text,labels=workerReviewedEvidence(note)){
  if(!Array.isArray(labels)||!Array.isArray(note?.reviewedEvidencePassages))return [];
  const source=String(text||''),out=[],seen=new Set();
  for(const p of note.reviewedEvidencePassages){
    if(!p||!labels.includes(p.label)||typeof p.text!=='string'||!p.text.trim()||p.text.length>2000||!Number.isInteger(p.start)||!Number.isInteger(p.end)||p.start<0||p.end<=p.start)continue;
    let start=p.start,end=p.end;
    if(source.slice(start,end)!==p.text){start=source.indexOf(p.text);if(start<0||source.indexOf(p.text,start+1)>=0)continue;end=start+p.text.length;}
    const key=[p.label,start,end].join('|');if(seen.has(key))continue;seen.add(key);const explanation=typeof p.explanation==='string'?p.explanation.trim().slice(0,1200):'';out.push({label:p.label,start,end,text:p.text,...(explanation?{explanation}:{})});
  }
  return out;
}
window.supportWorkerReviewedPassages=workerReviewedPassages;
// Explanations attach at the end of the actual selected text, not the paragraph.
function workerExplanationAnchors(passages,source,offset){
  const end=offset+source.length,anchors=new Map();
  if(!source.trim())return anchors;
  for(const p of passages){
    if(!p.explanation)continue;
    const position=p.start+p.text.trimEnd().length;
    if(position<=offset||position>end)continue;
    const entries=anchors.get(position)||[];
    const existing=entries.find(entry=>entry.explanation===p.explanation);
    if(existing){if(!existing.labels.includes(p.label))existing.labels.push(p.label);}
    else entries.push({explanation:p.explanation,labels:[p.label]});
    anchors.set(position,entries);
  }
  return anchors;
}
function workerEvidenceFill(labels){
  const colours=noteKeywordCategories.filter(([,label])=>labels.includes(label)).map(([key])=>noteKeywordColours[key]);
  const tints=colours.map(colour=>'color-mix(in srgb, '+colour+' 34%, transparent)');
  return tints.length===1?tints[0]:'linear-gradient(90deg, '+tints.map((tint,index)=>tint+' '+index*100/tints.length+'% '+(index+1)*100/tints.length+'%').join(', ')+')';
}
function workerExplanationAt(anchors,position,escape,mark=true){
  return (anchors.get(position)||[]).map(entry=>'<span class="worker-evidence-inline-explanation"'+(mark?' style="background:'+escape(workerEvidenceFill(entry.labels))+';border-radius:2px;box-decoration-break:clone;-webkit-box-decoration-break:clone"':'')+'> '+escape(entry.explanation)+'</span>').join('');
}
function workerEvidenceMarkedText(text,passages,escape,offset=0,mark=true,bold=false){
  const source=String(text||''),end=offset+source.length;
  const ranges=passages.filter(p=>p.end>offset&&p.start<end);
  const anchors=workerExplanationAnchors(passages,source,offset);
  if(!ranges.length&&!anchors.size)return escape(source);
  const boundaries=[...new Set([offset,end,...anchors.keys(),...ranges.flatMap(p=>[Math.max(offset,p.start),Math.min(end,p.end)])])].sort((a,b)=>a-b);
  return boundaries.slice(0,-1).map((start,i)=>{
    const stop=boundaries[i+1],value=escape(source.slice(start-offset,stop-offset));
    const explanation=workerExplanationAt(anchors,stop,escape,mark);
    const matching=ranges.filter(p=>p.start<stop&&p.end>start),labels=[...new Set(matching.map(p=>p.label))];
    if(!mark||!labels.length)return value+explanation;
    const fill=workerEvidenceFill(labels);
    return '<span class="worker-evidence-passage" style="'+(bold?'font-weight:700;':'')+'background:'+escape(fill)+';border-radius:2px;box-decoration-break:clone;-webkit-box-decoration-break:clone" title="'+escape('Worker selected: '+labels.join(', ')+matching.filter(p=>p.explanation).map(p=>'\n'+p.label+': '+p.explanation).join(''))+'">'+value+'</span>'+explanation;
  }).join('');
}
window.supportWorkerEvidenceMarkedText=workerEvidenceMarkedText;

function workerEvidenceBandMarkup(text,passages,labels){
  let offset=0;
  return String(text||'').split(/((?:\r?\n)[ \t]*(?:\r?\n)(?:[ \t]*\r?\n)*)/).map(paragraph=>{
    const start=offset;offset+=paragraph.length;
    const marked=workerEvidenceMarkedText(paragraph,passages,esc,start,false);
    if(!paragraph.trim())return marked;
    const matchedLabels=new Set(noteKeywordMatches(paragraph).map(([,label])=>label));
    passages.filter(p=>p.end>start&&p.start<offset).forEach(p=>matchedLabels.add(p.label));
    const matches=noteKeywordCategories.filter(([,label])=>labels.includes(label)&&matchedLabels.has(label));
    if(!matches.length)return '<span style="display:block">'+marked+'</span>';
    const tints=matches.map(([key])=>'color-mix(in srgb, '+noteKeywordColours[key]+' 19%, transparent)');
    const fill=tints.length===1?tints[0]:'linear-gradient(90deg, '+tints.map((tint,index)=>tint+' '+index*100/tints.length+'% '+(index+1)*100/tints.length+'%').join(', ')+')';
    return '<span style="display:block;border-radius:5px;background:'+esc(fill)+'" title="'+esc(matches.map(([,label])=>label).join(', '))+'">'+marked+'</span>';
  }).join('');
}

function reviewedEvidenceSuggestions(text){
  return noteKeywordMatches(String(text||'')).map(([,label])=>label);
}

// Review follows the final notes on Finish. Edit uses the original fields and
// draft, and the existing final validation and save handler remain in place.
if (typeof window.submitView === 'function' && typeof window.shiftStep === 'function') {
  const originalSubmitView = window.submitView;
  const originalUpdateWizard = window.updateWizard;
  const originalShiftStep = window.shiftStep;
  let returningToReview = false;
  // The browser bundle previously used only the generator's section output.
  // Its full paragraph output also needs the current final-note header.
  if (typeof PROJECT_WRITTEN_NOTE_HEADERS === 'undefined') {
    window.PROJECT_WRITTEN_NOTE_HEADERS = [noteSentenceSchema.notes];
  }
  function renderShiftReview(form) {
    const host = form.querySelector('#note-review-content');
    if (!host) return;
    // Once edited, keep the person's wording through navigation and retries.
    if (form.dataset.evidenceEditing==='true'||form.elements.namedItem('reviewEdited')?.value === 'true') {
      renderShiftEvidenceReview(form);
      return;
    }
    const draft = Object.fromEntries(new FormData(form));
    const schema = {...noteSentenceSchema, mood:'General mood', anxiety:'Anxiety',
      cognition:'Cognition', energy:'Energy', swallowing:'Swallowing', pain:'Pain'};
    const prose = Object.fromEntries(sentenceEditorKeys.map(key => [key, draft['prose_'+key] || '']));
    const headers = ['Timestamp', ...Object.values(schema), 'Support App answer prose'];
    const row = [sentenceEditorState.stamp, ...Object.keys(schema).map(key =>
      key === 'tasks' ? [draft.tasks, draft.taskDetails].filter(Boolean).join('. ')
        : String(draft[key] || '').replace(/\n+/g, ', ')), JSON.stringify(prose)];
    // Use the same paragraph generator and edited answer wording as the form.
    const paragraph = NDISPara_buildNote_(row, NDISPara_headerMap_(headers), 0, false);
    if (host.value !== paragraph) host.value = paragraph;
    renderShiftEvidenceReview(form);
  }
  function renderShiftEvidenceReview(form) {
    const field=form.elements.namedItem('reviewedEvidenceLabels');
    const manual=form.elements.namedItem('reviewedEvidenceLabelsManual');
    const review=form.elements.namedItem('reviewNote'),passageField=form.elements.namedItem('reviewedEvidencePassages');
    if(!field||!manual||!review||!passageField)return;
    let labels;
    if(manual.value==='true'){
      try{labels=workerReviewedEvidence({reviewedEvidenceLabels:JSON.parse(field.value)});}catch(_){}
    }
    if(!Array.isArray(labels))labels=reviewedEvidenceSuggestions(review.value);
    const encoded=JSON.stringify(labels);
    if(field.value!==encoded){
      field.value=encoded;
      noteDraft.reviewedEvidenceLabels=encoded;
      if(formDirty)persistShiftNoteDraft();
    }
    const editing=form.dataset.evidenceEditing==='true';
    form.querySelectorAll('[data-reviewed-evidence-choice]').forEach(choice=>{
      const active=labels.includes(choice.value);
      choice.setAttribute('aria-disabled',String(!editing));
      choice.classList.toggle('active',active);
      choice.setAttribute('aria-pressed',String(active));
    });
    let rawPassages=[];try{rawPassages=JSON.parse(passageField.value||'[]');}catch(_){}
    const passages=workerReviewedPassages({reviewedEvidencePassages:rawPassages},review.value,labels);
    const passageJSON=JSON.stringify(passages);
    if(passageField.value!==passageJSON){passageField.value=passageJSON;noteDraft.reviewedEvidencePassages=passageJSON;if(formDirty)persistShiftNoteDraft();}
    form.refreshEvidencePassageList?.();
    const preview=form.querySelector('#note-review-highlighted');
    if(preview){
      if(editing){if(preview.childElementCount||preview.textContent!==String(review.value||''))preview.textContent=String(review.value||'');return;}
      const markup=workerEvidenceBandMarkup(review.value,passages,labels);
      if(preview.innerHTML!==markup)preview.innerHTML=markup;
    }
  }
  function mountShiftEvidenceReview(form){
    const review=form.querySelector('.shift-review');
    if(!review||form.querySelector('.shift-evidence-review'))return;
    const choices=noteKeywordCategories.map(([key,label])=>'<button type="button" class="note-support-tag" data-reviewed-evidence-choice aria-pressed="false" aria-disabled="true" value="'+esc(label)+'" style="--note-keyword-colour:'+noteKeywordColours[key]+';font-size:14px;padding:5px 11px;min-height:32px;line-height:1.25">'+esc(label)+'</button>').join('');
    review.insertAdjacentHTML('beforebegin','<fieldset class="shift-evidence-review" style="border:0;padding:0;margin:12px 0"><legend style="font-weight:650">Evidence labels</legend><div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:5px 0"><p class="note-form-help" id="evidence-edit-help" style="margin:0" hidden>Edit the wording, select text to add a label, or change the labels below.</p></div><div class="note-support-tags" style="margin:0;gap:6px 8px">'+choices+'</div><input type="hidden" name="reviewedEvidenceLabels" value=""><input type="hidden" name="reviewedEvidenceLabelsManual" value="false"><input type="hidden" name="reviewedEvidencePassages" value="[]"><p class="note-form-help" id="evidence-passage-status" role="status" aria-live="polite"></p><div id="evidence-passage-list" hidden></div><div id="evidence-passage-picker" role="group" aria-label="Label selected text" hidden style="position:fixed;z-index:10000;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;box-sizing:border-box;background:#fff;color:#203e4b;border:1px solid #a7bec5;border-radius:9px;padding:12px;box-shadow:0 6px 25px #0003"><p style="font-weight:650;margin:0 0 6px">Label selected text</p><div style="font-size:12px">Support label</div><input type="hidden" id="evidence-passage-label" value=""><details id="evidence-passage-options" style="margin:4px 0 0"><summary id="evidence-passage-label-trigger" style="cursor:pointer;min-height:34px;padding:4px 8px;border:1px solid #a7bec5;border-radius:8px;background:#fff"><span id="evidence-passage-label-current">Choose a label</span></summary><div class="note-support-tags" style="display:flex;flex-wrap:wrap;gap:6px;padding:8px 0 2px;margin:0" role="group" aria-label="Support labels">'+noteKeywordCategories.map(([key,label])=>'<button type="button" class="note-support-tag" data-passage-label-choice value="'+esc(label)+'" aria-pressed="false" style="--note-keyword-colour:'+noteKeywordColours[key]+';font-size:14px;padding:5px 11px;min-height:32px;line-height:1.25">'+esc(label)+'</button>').join('')+'</div></details><div id="evidence-explanation-wrap" hidden><label style="display:block;font-size:12px;margin-top:8px">Add relevant detail. <textarea id="evidence-passage-explanation" placeholder="Write a complete sentence." maxlength="1200" rows="3" style="display:block;width:100%;box-sizing:border-box;resize:vertical;margin-top:4px;color:#203e4b;background:#fff"></textarea></label></div><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:9px"><button type="button" class="button secondary" id="cancel-passage">Cancel</button><button type="button" class="button" id="save-passage" disabled>Add support label</button></div></div></fieldset>');
    const field=form.elements.namedItem('reviewedEvidenceLabels'),manual=form.elements.namedItem('reviewedEvidenceLabelsManual');
    field.value=String(noteDraft.reviewedEvidenceLabels||'');
    manual.value=noteDraft.reviewedEvidenceLabelsManual==='true'?'true':'false';
    const passageField=form.elements.namedItem('reviewedEvidencePassages'),preview=form.querySelector('#note-review-highlighted'),status=form.querySelector('#evidence-passage-status');
    const edit=form.querySelector('#edit-review-note'),cancelEdit=form.querySelector('#cancel-review-note'),help=form.querySelector('#evidence-edit-help'),list=form.querySelector('#evidence-passage-list');
    const picker=form.querySelector('#evidence-passage-picker'),category=form.querySelector('#evidence-passage-label'),explanation=form.querySelector('#evidence-passage-explanation'),explanationWrap=form.querySelector('#evidence-explanation-wrap'),save=form.querySelector('#save-passage');
    const choiceMenu=form.querySelector('#evidence-passage-options'),choiceTrigger=form.querySelector('#evidence-passage-label-trigger'),choiceCurrent=form.querySelector('#evidence-passage-label-current');
    const updateCategoryChip=()=>{
      const match=noteKeywordCategories.find(([,label])=>label===category.value);
      choiceCurrent.textContent=match?match[1]:'Choose a label';
      choiceCurrent.classList.toggle('note-support-tag',!!match);
      if(match)choiceCurrent.style.setProperty('--note-keyword-colour',noteKeywordColours[match[0]]);
      else choiceCurrent.style.removeProperty('--note-keyword-colour');
      choiceMenu.querySelectorAll('[data-passage-label-choice]').forEach(button=>{
        const active=button.value===category.value;
        button.classList.toggle('active',active);
        button.setAttribute('aria-pressed',String(active));
      });
    };
    const noteField=form.elements.namedItem('reviewNote');
    // Keep the real plain-text editor for typing, native selection and saved offsets.
    // While the label picker is open, paint the current selection bold in place.
    const editorWrap=document.createElement('div');
    editorWrap.style.position='relative';
    noteField.before(editorWrap);
    editorWrap.append(noteField);
    const selectionMirror=document.createElement('div');
    selectionMirror.hidden=true;
    selectionMirror.setAttribute('aria-hidden','true');
    Object.assign(selectionMirror.style,{position:'absolute',pointerEvents:'none',overflow:'hidden',boxSizing:'border-box',zIndex:'1',whiteSpace:'pre-wrap',overflowWrap:'anywhere'});
    editorWrap.append(selectionMirror);
    // Keep existing edit/remove controls below the editable note, never above the review.
    const manageHighlights=document.createElement('details');
    manageHighlights.hidden=true;
    manageHighlights.style.margin='8px 0 0';
    const manageSummary=document.createElement('summary');
    manageSummary.textContent='Edit highlights';
    manageHighlights.append(manageSummary,list);
    editorWrap.after(manageHighlights);
    passageField.value=String(noteDraft.reviewedEvidencePassages||'[]');
    let selectedPassage=null,editingIndex=-1,selectionRect=null,editSnapshot=null,lastPointer=null,pointerSelecting=false;
    const editing=()=>form.dataset.evidenceEditing==='true';
    const labels=()=>{try{return new Set(JSON.parse(field.value||'[]'));}catch(_){return new Set();}};
    const passages=()=>{try{return workerReviewedPassages({reviewedEvidencePassages:JSON.parse(passageField.value||'[]')},noteField.value,[...labels()]);}catch(_){return [];}};
    const alignSelectionMirror=()=>{
      if(selectionMirror.hidden||noteField.hidden)return;
      const rect=noteField.getBoundingClientRect(),wrap=editorWrap.getBoundingClientRect();
      const style=getComputedStyle(noteField);
      for(const prop of ['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing','wordSpacing','textAlign','textIndent','paddingTop','paddingRight','paddingBottom','paddingLeft','direction','color','backgroundColor','overflowWrap','wordBreak','whiteSpace'])selectionMirror.style[prop]=style[prop];
      Object.assign(selectionMirror.style,{left:(rect.left-wrap.left+noteField.clientLeft)+'px',top:(rect.top-wrap.top+noteField.clientTop)+'px',width:noteField.clientWidth+'px',height:noteField.clientHeight+'px'});
      selectionMirror.scrollTop=noteField.scrollTop;
      selectionMirror.scrollLeft=noteField.scrollLeft;
    };
    const showSelectionInText=p=>{
      const value=noteField.value;
      if(value.slice(p.start,p.end)!==p.text)return;
      const bold=document.createElement('strong');
      bold.style.fontWeight='700';
      bold.textContent=p.text;
      selectionMirror.replaceChildren(document.createTextNode(value.slice(0,p.start)),bold,document.createTextNode(value.slice(p.end)+(value.endsWith('\n')?'\u200b':'')));
      selectionMirror.hidden=false;
      alignSelectionMirror();
    };
    // Preview the applied ranges and explanations in the note itself. The
    // backing textarea stays unmodified; the next interaction resumes editing.
    const showLabelledPreview=()=>{
      const entries=passages();
      if(!editing()||!picker.hidden)return;
      const value=noteField.value,activeLabels=[...labels()];
      // Automatic keyword highlights can be restored without any manual passages.
      const hasKeywordHighlights=reviewedEvidenceSuggestions(value).some(label=>activeLabels.includes(label));
      if(!entries.length&&!hasKeywordHighlights){selectionMirror.hidden=true;selectionMirror.replaceChildren();return;}
      selectionMirror.innerHTML=workerEvidenceBandMarkup(value,entries,activeLabels)+(value.endsWith('\n')?'\u200b':'');
      selectionMirror.hidden=false;
      alignSelectionMirror();
    };
    const placement=()=>{
      if(picker.hidden||!selectionRect)return;
      alignSelectionMirror();
      const r=selectionRect;
      const width=picker.offsetWidth,height=picker.offsetHeight;
      const left=Math.max(12,Math.min(r.left,window.innerWidth-width-12));
      const below=r.bottom+8,above=r.top-height-8;
      const top=below+height<=window.innerHeight-12?below:above>=12?above:Math.max(12,Math.min(below,window.innerHeight-height-12));
      picker.style.left=left+'px';picker.style.top=top+'px';
    };
    const closePicker=()=>{
      picker.hidden=true;selectionMirror.hidden=true;selectionMirror.replaceChildren();selectedPassage=null;editingIndex=-1;selectionRect=null;
      category.value='';choiceMenu.open=false;updateCategoryChip();explanation.value='';explanationWrap.hidden=true;save.disabled=true;
    };
    const updateList=()=>{
      const entries=passages();
      manageHighlights.hidden=!editing();
      if(manageHighlights.hidden)manageHighlights.open=false;
      list.hidden=!editing()||!entries.length;
      if(list.hidden){list.replaceChildren();return;}
      const html=entries.map((entry,i)=>'<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:6px 0;font-size:12px"><span title="'+esc(entry.text)+'" style="padding:3px 6px;border-radius:4px;background:'+esc(workerEvidenceFill([entry.label]))+'">'+esc(entry.label)+'</span><button type="button" class="button secondary" data-passage-edit="'+i+'" aria-label="'+esc('Edit '+entry.label+' highlight: '+entry.text)+'">Edit</button><button type="button" class="button secondary" data-passage-remove="'+i+'" aria-label="'+esc('Remove '+entry.label+' highlight: '+entry.text)+'">Remove</button></div>').join('');
      if(list.innerHTML!==html)list.innerHTML=html;
    };
    const store=(newLabels,newPassages)=>{
      manual.value='true';
      field.value=JSON.stringify(noteKeywordCategories.map(([,label])=>label).filter(label=>newLabels.has(label)));
      passageField.value=JSON.stringify(newPassages);
      renderShiftEvidenceReview(form);updateList();captureDraft();
    };
    const openPicker=(p,rect,index=-1)=>{
      selectedPassage=p;editingIndex=index;selectionRect=rect;
      showSelectionInText(p);
      category.value=p.label||'';choiceMenu.open=false;updateCategoryChip();explanation.value=p.explanation||'';
      explanationWrap.hidden=!category.value;save.disabled=!category.value;
      save.textContent=index>=0?'Save support label':'Add support label';
      picker.hidden=false;placement();
    };
    const apply=()=>{
      if(!selectedPassage||!category.value||isSubmitting)return false;
      const p=selectedPassage,l=labels(),entries=passages();
      if(noteField.value.slice(p.start,p.end)!==p.text){status.textContent='The selected text changed. Select it again.';closePicker();return false;}
      const entry={start:p.start,end:p.end,text:p.text,label:category.value},why=explanation.value.trim();
      if(why)entry.explanation=why;
      if(editingIndex>=0)entries.splice(editingIndex,1);
      const existing=entries.findIndex(x=>x.label===entry.label&&x.start===entry.start&&x.end===entry.end);
      if(existing>=0)entries[existing]=entry;else entries.push(entry);
      if(entries.length>100||JSON.stringify(entries).length>45000){status.textContent='Too many or excessively long passages. Remove a passage or shorten the explanation.';return false;}
      l.add(entry.label);store(l,entries);closePicker();noteField.setSelectionRange(p.end,p.end);noteField.focus({preventScroll:true});showLabelledPreview();
      status.textContent='';return true;
    };
    const finishEditing=(discard=false)=>{
      if(!editing())return true;
      if(!discard&&!picker.hidden&&category.value&&!apply())return false;
      closePicker();
      if(discard&&editSnapshot){
        noteField.value=editSnapshot.text;
        form.elements.namedItem('reviewEdited').value=editSnapshot.edited;
        field.value=editSnapshot.labels;manual.value=editSnapshot.manual;
        passageField.value=editSnapshot.passages;
      }
      editSnapshot=null;lastPointer=null;pointerSelecting=false;
      form.dataset.evidenceEditing='false';noteField.hidden=true;preview.hidden=false;
      help.hidden=true;cancelEdit.hidden=true;edit.textContent='Edit note';status.textContent='';
      renderShiftReview(form);updateList();captureDraft();
      edit.focus({preventScroll:true});
      return true;
    };
    edit.addEventListener('click',()=>{
      if(isSubmitting)return;
      if(editing()){finishEditing();return;}
      renderShiftReview(form);
      editSnapshot={text:noteField.value,edited:form.elements.namedItem('reviewEdited').value,labels:field.value,manual:manual.value,passages:passageField.value};
      form.querySelector('.shift-review').open=true;
      form.dataset.evidenceEditing='true';help.hidden=false;cancelEdit.hidden=false;
      edit.textContent='Done editing';status.textContent='';
      preview.hidden=true;noteField.hidden=false;
      renderShiftEvidenceReview(form);updateList();
      noteField.focus({preventScroll:true});
      noteField.setSelectionRange(0,0);
    });
    cancelEdit.addEventListener('click',()=>{if(!isSubmitting)finishEditing(true);});
    // A native textarea supports normal typing, keyboard selection and touch
    // selection without injecting markup into the worker's original text.
    const readSelection=()=>{
      if(!editing()||noteField.hidden||isSubmitting||pointerSelecting||document.activeElement!==noteField)return;
      const start=noteField.selectionStart,end=noteField.selectionEnd,text=noteField.value.slice(start,end);
      if(!text.trim()||text.length>2000){if(!picker.hidden&&editingIndex<0)closePicker();return;}
      if(selectedPassage&&selectedPassage.start===start&&selectedPassage.end===end&&!picker.hidden&&editingIndex<0)return;
      const bounds=noteField.getBoundingClientRect();
      const pointer=lastPointer&&lastPointer.x>=bounds.left&&lastPointer.x<=bounds.right&&lastPointer.y>=bounds.top&&lastPointer.y<=bounds.bottom?lastPointer:null;
      const rect=pointer?{left:pointer.x,top:pointer.y,bottom:pointer.y}:bounds;
      openPicker({start,end,text},rect);
      status.textContent='';
    };
    noteField.addEventListener('pointerdown',()=>{if(editing())closePicker();lastPointer=null;pointerSelecting=true;});
    noteField.addEventListener('pointerup',event=>{pointerSelecting=false;lastPointer={x:event.clientX,y:event.clientY};readSelection();});
    noteField.addEventListener('pointercancel',()=>{pointerSelecting=false;});
    noteField.addEventListener('keyup',event=>{if(['Shift','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','a','A'].includes(event.key)){lastPointer=null;readSelection();}});
    noteField.addEventListener('select',readSelection);
    const selectionChanged=()=>{if(!form.isConnected){document.removeEventListener('selectionchange',selectionChanged);return;}readSelection();};
    document.addEventListener('selectionchange',selectionChanged);
    const onScroll=()=>{if(!form.isConnected){window.removeEventListener('scroll',onScroll,true);return;}if(editing()&&!picker.hidden)placement();};
    window.addEventListener('scroll',onScroll,true);
    noteField.addEventListener('scroll',alignSelectionMirror);
    noteField.addEventListener('keydown',()=>{if(picker.hidden&&!selectionMirror.hidden){selectionMirror.hidden=true;selectionMirror.replaceChildren();}});
    noteField.addEventListener('input',()=>{closePicker();status.textContent='';requestAnimationFrame(updateList);});
    choiceMenu.addEventListener('toggle',placement);
    choiceMenu.addEventListener('click',event=>{
      const choice=event.target.closest('[data-passage-label-choice]');if(!choice||!selectedPassage||isSubmitting)return;
      category.value=choice.value;choiceMenu.open=false;updateCategoryChip();category.dispatchEvent(new Event('change'));
    });
    category.addEventListener('change',()=>{
      const existing=passages().find(p=>p.label===category.value&&p.start===selectedPassage?.start&&p.end===selectedPassage?.end);
      explanation.value=existing?.explanation||(editingIndex>=0?selectedPassage?.explanation||'':'');
      explanationWrap.hidden=!category.value;save.disabled=!category.value;placement();
      if(category.value)explanation.focus({preventScroll:true});
    });
    save.addEventListener('click',apply);
    form.querySelector('#cancel-passage').addEventListener('click',()=>{const end=noteField.selectionEnd;closePicker();noteField.setSelectionRange(end,end);status.textContent='';});
    picker.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closePicker();status.textContent='';edit.focus();}});
    list.addEventListener('click',event=>{
      const button=event.target.closest('[data-passage-edit],[data-passage-remove]');if(!button||!editing()||isSubmitting)return;
      const entries=passages(),index=Number(button.dataset.passageEdit??button.dataset.passageRemove),entry=entries[index];if(!entry)return;
      if(button.hasAttribute('data-passage-remove')){closePicker();entries.splice(index,1);store(labels(),entries);showLabelledPreview();status.textContent='Selected highlight removed.';}
      else{openPicker(entry,button.getBoundingClientRect(),index);choiceTrigger.focus({preventScroll:true});}
    });
    form.querySelectorAll('[data-reviewed-evidence-choice]').forEach(choice=>{
      choice.addEventListener('click',()=>{
        if(isSubmitting||!editing())return;
        closePicker();const l=labels();let entries=passages();
        if(l.has(choice.value)){l.delete(choice.value);entries=entries.filter(p=>p.label!==choice.value);}
        else l.add(choice.value);
        store(l,entries);showLabelledPreview();status.textContent='';
      });
    });
    // A chosen passage is committed when the worker finishes or submits,
    // even if they haven't pressed Add highlight yet.
    form.finishEvidenceReview=()=>finishEditing();
    form.refreshEvidencePassageList=updateList;
    renderShiftEvidenceReview(form);updateList();
  }
  window.updateWizard = function() {
    const result = originalUpdateWizard.apply(this, arguments);
    const form = document.getElementById('note-form');
    if (!form) return result;
    const next = form.querySelector('#wizard-next');
    next.textContent = returningToReview ? 'Return to Finish' : wizardStep === 3 ? 'Review and finish' : 'Continue';
    next.onclick = () => window.shiftStep(returningToReview ? 4 : wizardStep+1);
    if (wizardStep === 4) renderShiftReview(form);
    return result;
  };
  window.shiftStep = function(step) {
    if (isSubmitting) return;
    const form = document.getElementById('note-form');
    if (!form) return;
    if (step >= 4) {
      captureDraft();
      // Final notes and handover are completed on Finish after this review.
      for (let section=0; section<4; section++) {
        if (!validateNoteQuestions(form, section)) return;
      }
      returningToReview = false;
      wizardStep = 4;
      window.updateWizard();
      const heading = form.querySelector('[data-step="4"] > .wizard-intro h2') || form.querySelector('#note-review-heading');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({preventScroll:true});
        heading.scrollIntoView({behavior:'smooth', block:'start'});
      }
      return;
    }
    if (wizardStep === 4) { if(form.finishEvidenceReview&&!form.finishEvidenceReview())return; returningToReview = true; }
    return originalShiftStep.call(this, step);
  };
  // Decorate the existing native date input, preserving its value and handlers.
  function enhanceShiftDateField(form) {
    const input = form?.elements.namedItem('date');
    const display = input?.closest('.support-date-display');
    const readable = display?.querySelector('.support-date-readable');
    if (!display || !readable || display.dataset.dateEnhanced === 'true') return;
    display.dataset.dateEnhanced = 'true';
    const affordance = document.createElement('span');
    affordance.className = 'shift-date-change';
    affordance.textContent = 'Change date';
    affordance.setAttribute('aria-hidden', 'true');
    display.append(affordance);
    const updateDate = () => { readable.textContent = formatSupportDate(input.value); };
    input.addEventListener('input', updateDate);
    input.addEventListener('change', updateDate);
    input.addEventListener('click', () => {
      if (typeof input.showPicker === 'function') {
        try { input.showPicker(); } catch (_) { /* Native control remains available. */ }
      }
    });
    updateDate();
  }
  window.submitView = function() {
    if (wizardStep === 0 && !formDirty) returningToReview = false;
    const result = originalSubmitView.apply(this, arguments);
    const form = document.getElementById('note-form');
    enhanceShiftDateField(form);
    const detail = form.elements.namedItem('details');
    const detailField = detail?.closest('.form-field');
    if (detailField && !detail.required) {
      const disclosure = document.createElement('details');
      disclosure.className = 'optional-outing-details';
      disclosure.open = !!String(detail.value || '').trim();
      const label = document.createElement('summary');
      label.textContent = 'Additional outing or appointment details';
      detailField.before(disclosure);
      disclosure.append(label, detailField);
    }
    const copyControl = form.elements.namedItem('emailCopy')?.closest('label');
    const copyLabel = copyControl?.querySelector('span');
    if (copyLabel) copyLabel.textContent = 'Send a copy of this shift note to me';
    const finish = form.querySelector('[data-step="4"]');
    finish.querySelector('textarea[name="notes"]').closest('.form-grid').insertAdjacentHTML('afterend',
      '<details class="shift-review" open><summary id="note-review-heading">Review / edit your shift note</summary><div style="display:flex;gap:8px;margin:6px 0 10px;flex-wrap:wrap"><button type="button" class="button secondary" id="edit-review-note">Edit note</button><button type="button" class="button secondary" id="cancel-review-note" hidden>Cancel changes</button></div><div id="note-review-highlighted" class="note-body" style="white-space:pre-wrap;overflow-wrap:break-word;padding:8px 0" aria-label="Highlighted shift note"></div><textarea id="note-review-content" class="generated-note-review" name="reviewNote" aria-label="Shift note paragraph" rows="14" maxlength="30000" hidden></textarea><input type="hidden" name="reviewEdited" value="false"></details>');
    const review = form.elements.namedItem('reviewNote');
    const reviewEdited = form.elements.namedItem('reviewEdited');
    reviewEdited.value = noteDraft.reviewEdited === 'true' ? 'true' : 'false';
    if (reviewEdited.value === 'true') review.value = String(noteDraft.reviewNote || '');
    review.addEventListener('input', () => {
      reviewEdited.value = 'true';
      captureDraft();
    });
    // Keep the copy choice immediately below the paragraph and its optional
    // email field beside that choice in document order.
    const emailField = finish.querySelector('.email-copy-field');
    mountShiftEvidenceReview(form);
    if (copyControl) finish.querySelector('.shift-review').after(copyControl);
    if (copyControl && emailField) copyControl.after(emailField);
    // Final notes are part of the generated text, so keep this preview current.
    const refreshReview = () => {
      if (wizardStep === 4) requestAnimationFrame(() => renderShiftReview(form));
    };
    form.addEventListener('input', refreshReview);
    form.addEventListener('change', refreshReview);
    form.onsubmit = event => {
      event.preventDefault();
      if (wizardStep < 4) { window.shiftStep(returningToReview ? 4 : wizardStep+1); return; }
      window.saveNote(form);
    };
    syncGeneratedAnswers();
    window.updateWizard();
    return result;
  };
  const saveWithEvidenceReview=window.saveNote;
  window.saveNote=function(form){
    if(wizardStep===4){if(form.finishEvidenceReview&&!form.finishEvidenceReview())return;renderShiftReview(form);renderShiftEvidenceReview(form);}
    return saveWithEvidenceReview.apply(this,arguments);
  };
  enhanceShiftDateField(document.getElementById('note-form'));
}

// Keep the month beneath the page heading and Day beside Search notes.
// Reuse the existing noteDay state, records and filtering handlers.
// Place history below the monthly register; keep the return in the page header.
function placeInvoiceHistoryNavigation(button, destination) {
  const host = destination === 'history' ? document.getElementById('invoice-register') : document.querySelector('#app-main > .intro');
  if (!button || !host || !data?.financeUnlocked) return;
  let nav = document.getElementById('finance-history-nav');
  if (!nav) {
    nav = document.createElement('nav');
    nav.id = 'finance-history-nav';
    nav.setAttribute('aria-label', 'Invoice navigation');
  }
  host.append(nav);
  nav.dataset.destination = destination;
  button.classList.add('finance-history-link');
  button.textContent = destination === 'history' ? 'Invoice History' : 'Back to monthly invoices';
  nav.replaceChildren(button);
}
if (typeof window.notes === 'function') {
function formatShiftNoteDate(value) {
  const raw = String(value || '').trim();
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(raw);
  if (!local && !iso) return raw;
  const [year, month, day] = (local ? [local[3], local[2], local[1]] : iso.slice(1, 4)).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return raw;
  const weekdays = ['Sun', 'Mon', 'Tues', 'Wed', 'Thurs', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return weekdays[date.getUTCDay()] + ', ' + day + ' ' + months[month - 1];
}
  // Keep non-reviewed records on the existing path. For reviewed notes the
  // worker's selection is authoritative, including when the selection is empty.
  const automaticNoteEvidenceServices=window.noteEvidenceServices;
  window.noteEvidenceServices=function(note){
    const reviewed=workerReviewedEvidence(note);
    if(reviewed===null)return automaticNoteEvidenceServices.apply(this,arguments);
    // The other three broad support category filters are independent of the six
    // evidence labels. Preserve those existing categories, never re-add a removed label.
    const broad=automaticNoteEvidenceServices.call(this,note).filter(label=>!noteKeywordCategories.some(([,evidence])=>evidence===label));
    return [...new Set(broad.concat(reviewed))];
  };
  const automaticNoteSupportTags=window.noteSupportTagsMarkup;
  const automaticNoteKeywordMarkup=window.noteKeywordMarkup;
  let reviewedNoteForMarkup=null;
  window.noteSupportTagsMarkup=function(note){
    reviewedNoteForMarkup=note;
    const reviewed=workerReviewedEvidence(note);
    if(reviewed===null)return automaticNoteSupportTags.apply(this,arguments);
    if(!reviewed.length)return '<div class="note-support-tags"><span class="muted">Worker reviewed labels. None selected.</span></div>';
    const keywordLabels=new Set(reviewedEvidenceSuggestions(note?.text));
    workerReviewedPassages(note,note?.text,reviewed).forEach(p=>keywordLabels.add(p.label));
    return '<div class="note-support-tags" role="group" aria-label="Worker reviewed evidence labels">'+noteKeywordCategories.filter(([,label])=>reviewed.includes(label)).map(([key,label])=>{
      const active=noteHighlightLabels.has(label);
      const title=keywordLabels.has(label)?'Highlight '+label+' passages':'Worker selected '+label+'. No matching keyword passage.';
      return '<button type="button" style="--note-keyword-colour:'+noteKeywordColours[key]+'" class="note-support-tag '+(active?'active':'')+'" data-note-tag="'+esc(label)+'" aria-pressed="'+active+'" title="'+esc(title)+'">'+esc(label)+'</button>';
    }).join('')+'</div>';
  };
  window.noteKeywordMarkup=function(text){
    const reviewed=workerReviewedEvidence(reviewedNoteForMarkup);
    if(reviewed===null)return automaticNoteKeywordMarkup.apply(this,arguments);
    const passages=workerReviewedPassages(reviewedNoteForMarkup,text,reviewed);let offset=0;
    const markedText=String(text??'').split(/((?:\r?\n)[ \t]*(?:\r?\n)(?:[ \t]*\r?\n)*)/).map(paragraph=>{
      const start=offset;offset+=paragraph.length;
      const marked=workerEvidenceMarkedText(paragraph,passages,esc,start,false);
      if(!paragraph.trim())return marked;
      const matchedLabels=new Set(noteKeywordMatches(paragraph).map(([,label])=>label));
      passages.filter(p=>p.end>start&&p.start<offset).forEach(p=>matchedLabels.add(p.label));
      const matches=noteKeywordCategories.filter(([,label])=>reviewed.includes(label)&&matchedLabels.has(label));
      if(!matches.length)return marked;
      const labels=matches.map(([,label])=>label).join(', ');
      const colours=matches.map(([key])=>noteKeywordColours[key]).join(',');
      return '<span class="note-keyword-paragraph" role="group" aria-label="'+esc(labels)+' keyword matches" data-colours="'+colours+'">'+marked+'</span>';
    }).join('');
    return markedText;
  };

  window.filteredNotes=function(){
 const patterns=noteCategoryPatterns(),search=query.trim().toLowerCase();
 return noteRecords().filter(n=>{
  const dayMatch=!noteDay||n.dateKey===noteDay,text=n.activities+' '+n.text,services=noteEvidenceServices(n);
  const matchesCategory=index=>services.includes(noteCategoryLabels[Number(index)])||(workerReviewedEvidence(n)!==null&&Number(index)===0?false:patterns[Number(index)]?.test(text));
  const categoryMatch=(!supportCategory&&!noteCategories.length)||(supportCategory&&matchesCategory(supportCategory))||noteCategories.some(matchesCategory);
  const evidenceMatch=!evidenceSupports.length||services.some(service=>evidenceSupports.includes(service));
  const workerMatch=!noteWorkers.length||noteWorkers.includes(n.worker);
  const labels=(n.dayLabels||[]).map(label=>label.text);
  const dayLabelMatch=!noteDayLabelFilter||labels.some(label=>String(label??'').trim().toLowerCase().replace(/ day$/,'')===noteDayLabelFilter.toLowerCase())||(noteDayLabelFilter==='Better'&&noteHasImprovedWellbeing(n.text));
  const dayLabels=labels.join(' ');
  const explanationText=workerReviewedPassages(n,n.text).map(p=>p.explanation||"").join(" ");
  const matchesSearch=`${n.worker} ${n.date} ${n.text} ${dayLabels} ${explanationText}`.toLowerCase().includes(search);
  return dayMatch&&dayLabelMatch&&categoryMatch&&evidenceMatch&&workerMatch&&matchesSearch;
 });
};
  const originalNotes = window.notes;
  let retainedNoteDay = null;
  window.notes = function() {
    const focusedNote = document.activeElement?.closest('.note-item');
    const focusedRow = focusedNote?.getAttribute('data-note-row') || focusedNote?.getAttribute('onclick')?.match(/selected=(\d+)/)?.[1];
    if (retainedNoteDay !== null) noteDay = retainedNoteDay;
    reviewedNoteForMarkup=null;
    let result;
    try{result=originalNotes.apply(this,arguments);}finally{reviewedNoteForMarkup=null;}
    document.querySelectorAll('.note-item small, .note-layout .reader .panel-head .muted').forEach(label => {
      const parts = label.textContent.split(' · ');
      parts[0] = formatShiftNoteDate(parts[0]);
      label.textContent = parts.join(' · ');
    });
    document.querySelectorAll('.note-list .note-item').forEach(item => {
      const row = item.getAttribute('onclick')?.match(/selected=(\d+)/)?.[1];
      if (row) item.dataset.noteRow = row;
      item.setAttribute('aria-pressed', String(item.classList.contains('selected')));
      const worker=item.querySelector('.note-preview-heading strong')?.textContent.trim();
      if(worker&&worker!=='Worker not recorded'){
        const [colour]=workerColour(worker);
        const shadow='0 1px 3px rgba(35, 48, 55, 0.12)';
        item.style.setProperty('box-shadow',shadow,'important');
        const highlight=()=>{
          if(item.classList.contains('selected')){
            item.style.setProperty('background-color','color-mix(in srgb, '+colour+' 16%, white)','important');
            item.style.setProperty('border-color','color-mix(in srgb, '+colour+' 42%, white)','important');
          }else item.style.removeProperty('background-color');
        };
        highlight();
        item.addEventListener('pointerenter',()=>{
          item.style.setProperty('background-color','color-mix(in srgb, '+colour+' 10%, white)','important');
        });
        item.addEventListener('pointerleave',highlight);
      }
      if (row && row === focusedRow) item.focus({preventScroll: true});
    });
    const search = document.getElementById('note-search');
    const toolbar = search?.closest('.toolbar');
    const evidence = toolbar?.querySelector('[aria-controls="evidence-filter-menu"]')?.closest('.note-multi-filter');
    if (!toolbar || !evidence) return result;
    search.placeholder = 'Search notes';
    toolbar.classList.add('notes-toolbar');
    // Remove only the duplicate action beside Supported by.
    toolbar.querySelector('button[onclick="go(\'submit\')"]')?.remove();
    window.supportMonthControl?.();
    return result;
  };
  if (typeof window.supportMonthControl === 'function') {
    const originalMonthControl = window.supportMonthControl;
    window.supportMonthControl = function() {
      const result = originalMonthControl.apply(this, arguments);
      if (view === 'notes') {
        const month = document.getElementById('support-month-control');
        const title = document.getElementById('title');
        if (month && title) {
          month.classList.add('notes-month-control');
          month.setAttribute('aria-label', 'Month for shift notes');
   
        }
      } else if (view === 'finances') {
        // Keep the page month directly beneath Financial claims.
        const month = document.getElementById('support-month-control');
        const title = document.getElementById('title');
        if (month && title) {
          month.classList.add('finance-month-control');
          month.setAttribute('aria-label', 'Month for financial claims');
          month.disabled = !!journalLoading;
          title.after(month);
        }
      } else if (view === 'invoicehistory') {
        const returnLink = document.getElementById('all-invoices-button');
        if (returnLink) placeInvoiceHistoryNavigation(returnLink, 'monthly');
      }
      if (!['finances','invoicehistory'].includes(view) || !data?.financeUnlocked) {
        document.getElementById('finance-history-nav')?.remove();
      }
      return result;
    };
  }
  if (typeof window.setNoteFilter === 'function') {
    const originalSetNoteFilter = window.setNoteFilter;
    window.setNoteFilter = function() {
      const previous = retainedNoteDay;
      retainedNoteDay = noteDay;
      try { return originalSetNoteFilter.apply(this, arguments); }
      finally { retainedNoteDay = previous; }
    };
  }
  if (typeof window.loadAppMonth === 'function') {
    const originalLoadAppMonth = window.loadAppMonth;
    window.loadAppMonth = function(key) {
      if (view === 'notes' && (key === 'all' || /^\d{4}-(0[1-9]|1[0-2])$/.test(key))) noteDay = '';
      if (view === 'finances' && /^year:\d{4}$/.test(key)) {
        if (!data?.financeUnlocked || journalLoading) return;
        financeCalendarYear=key.slice(5); searchAllInvoiceRecords=false; invoiceRegisterMonth=''; invoiceRegisterYear=''; finYear=''; invoiceHistoryMode=false; monthlyInvoicesOpen=true;
        window.render(); return;
      }
      if (view === 'finances' && /^\d{4}-(0[1-9]|1[0-2])$/.test(key)) { financeCalendarYear=''; searchAllInvoiceRecords = false; invoiceRegisterMonth = ''; invoiceRegisterYear = ''; finYear = ''; }
      return originalLoadAppMonth.apply(this, arguments);
    };
  }
  if (typeof view !== 'undefined' && view === 'notes' && document.getElementById('note-search')) window.notes();
}

// Keep rollover on a separate bar, using the same currency scale as each year.
// Derive that scale from the bars actually drawn, rather than the old stacked
// total or its cached maximum. Source funding figures are never changed.
function fundingHistoryGraphs(history,options={}) {
  const omitRollover=options.omitRollover===true;
  const num = value => typeof value === 'number' && Number.isFinite(value)
    ? value : Number(String(value || '').replace(/[^0-9.-]/g, '')) || 0;
  const money = value => num(value).toLocaleString('en-AU', {
    style: 'currency', currency: 'AUD', maximumFractionDigits: 0
  });
  const axisMoney = value => {
    const unit = value >= 1000000 ? 1000000 : value >= 1000 ? 1000 : 1;
    return unit === 1 ? money(value) : '$' + (value / unit).toLocaleString('en-AU', {maximumFractionDigits: 2}) + (unit === 1000000 ? 'm' : 'k');
  };
  const series = [
    ['deficit', 'Deficit', '#ffffff'],
    ['spent', 'Spent', '#123f52'],
    ['remaining', 'Remaining', '#0097a7'],
    ['rollover', 'Rollover', '#27a59a'],
    ['overspent', 'Overspent', '#d81e1e']
  ];
  const annualSeries = series.filter(([key]) => key !== 'rollover');
  return '<div class="funding-history-graphs">' + (history || []).map(category => {
    const years = category.years || [];
    // Keep the CB deficit in its annual bar and add only an empty rollover
    // row for the latest year. No balance or rollover amount is invented.
    const isCapacityBuilding = /\bcapacity\s+building\b|\bcb\b/i.test(String(category.label || ''));
    const categorySeries = isCapacityBuilding || omitRollover ? annualSeries : series;
    const left = 200, width = 500, top = 22, barHeight = 36;
    const amount = (year, key) => Math.max(0, num(year[key]));
    const rolloverAmount = year => isCapacityBuilding || omitRollover ? 0 : amount(year, 'rollover');
    const annualTotal = year => annualSeries.reduce((sum, [key]) => sum + amount(year, key), 0);
    const largestBar = Math.max(1, ...years.map(annualTotal), ...years.map(rolloverAmount));
    // Round the upper limit slightly, without retaining the oversized scale
    // previously needed to stack annual funding and rollover together.
    const scaleStep = Math.pow(10, Math.floor(Math.log10(largestBar)) - 1);
    const max = Math.ceil(largestBar / scaleStep) * scaleStep;
    // Allow padding around the 16px currency label, using a generous character width.
    const labelFits = (value, barWidth) => barWidth >= money(value).length * 9 + 16;
    let nextY = top;
    const rows = years.map((year, yearIndex) => {
      const values = annualSeries
        .map(([key, label]) => ({key, label, value: amount(year, key)}))
        .filter(item => item.value > 0 && !labelFits(item.value, item.value / max * width));
      const detailHeight = Math.ceil(values.length / 2) * 20;
      const rollover = rolloverAmount(year);
      const rolloverInside = labelFits(rollover, rollover / max * width);
      const emptyRollover = !omitRollover && isCapacityBuilding && yearIndex === years.length - 1;
      const y = nextY;
      const rolloverY = y + barHeight + detailHeight + 18;
      const bottom = rollover || emptyRollover ? rolloverY + 26 + (rollover && !rolloverInside ? 22 : 0) : y + barHeight + detailHeight;
      nextY = bottom + 28;
      return {year, y, values, rollover, rolloverInside, emptyRollover, rolloverY, bottom};
    });
    const bottom = rows.length ? rows[rows.length - 1].bottom + 12 : top + barHeight;
    const height = bottom + 60;
    let svg = '';
    for (let tick = 0; tick <= 5; tick++) {
      const x = left + width * tick / 5;
      svg += `<line x1="${x}" x2="${x}" y1="12" y2="${bottom}" stroke="#d7e3e1"/><text x="${x}" y="${bottom + 23}" text-anchor="${tick === 5 ? 'end' : tick === 0 ? 'start' : 'middle'}" fill="#546d69" font-size="16">${esc(axisMoney(max * tick / 5))}</text>`;
    }
    rows.forEach(({year, y, values, rollover, rolloverInside, emptyRollover, rolloverY}) => {
      const match = String(year.year).match(/^(.*?)\s+(Estimated\s+)?Allocation\s+(.*)$/i);
      svg += `<g class="history-year-row"><text x="${left - 12}" y="${y + 14}" text-anchor="end" fill="#264540" font-size="18" font-weight="600">${esc(match ? match[1] : year.year)}</text>${match ? `<text x="${left - 12}" y="${y + 34}" text-anchor="end" fill="#67777a" font-size="14">${match[2]?'Est. allocation':'Allocation'} ${esc(match[3])}</text>` : ''}`;
      let offset = 0;
      annualSeries.forEach(([key, label, color]) => {
        const value = amount(year, key);
        if (!value) return;
        const w = value / max * width, x = left + offset / max * width;
        svg += `<rect data-series="${key}" x="${x}" y="${y}" width="${w}" height="${barHeight}" fill="${color}" ${key === 'deficit' ? 'stroke="#829b9b" stroke-width="1"' : ''}><title>${esc(year.year)}. ${label} ${esc(money(value))}.</title></rect>`;
        if (labelFits(value, w)) {
          svg += `<text data-series="${key}" data-label-placement="inside" x="${x + w / 2}" y="${y + 24}" text-anchor="middle" fill="${['deficit', 'remaining'].includes(key) ? '#001c24' : '#fff'}" font-size="16" font-weight="600">${esc(money(value))}</text>`;
        }
        offset += value;
      });
      values.forEach((item, index) => {
        svg += `<text data-series="${item.key}" data-label-placement="below" x="${left + (index % 2) * 250}" y="${y + barHeight + 22 + Math.floor(index / 2) * 20}" fill="#264540" font-size="16">${esc(item.label)} ${esc(money(item.value))}</text>`;
      });
      if (rollover) {
        const w = rollover / max * width, inside = rolloverInside;
        svg += `<g class="history-rollover-row"><text x="${left - 12}" y="${rolloverY + 19}" text-anchor="end" fill="#264540" font-size="17">Rollover</text><rect data-series="rollover" x="${left}" y="${rolloverY}" width="${w}" height="26" fill="#27a59a"><title>${esc(year.year)}. Rollover ${esc(money(rollover))}.</title></rect><text data-series="rollover" data-label-placement="${inside ? 'inside' : 'below'}" x="${inside ? left + w / 2 : left}" y="${rolloverY + (inside ? 19 : 46)}" text-anchor="${inside ? 'middle' : 'start'}" fill="#001c24" font-size="16" font-weight="600">${esc(money(rollover))}</text></g>`;
      }
      if (emptyRollover) svg += `<g class="history-rollover-row history-rollover-empty"><text x="${left - 12}" y="${rolloverY + 19}" text-anchor="end" fill="#264540" font-size="17">Rollover</text></g>`;
      svg += '</g>';
    });
    svg += `<text x="${left + width / 2}" y="${height - 6}" text-anchor="middle" fill="#264540" font-size="17">Amount</text>`;
    return `<section class="funding-history-chart"><h3>${esc(category.label)}</h3><div class="history-series-key">${categorySeries.map(([, label, color]) => `<span><i style="background:${color}"></i>${label}</span>`).join('')}</div><div class="history-chart-scroll"><svg viewBox="0 0 720 ${height}" role="img" aria-label="${esc(category.label)} by funding year and annual allocation${rows.some(row => row.rollover) ? ', with rollover on a separate bar' : ''}">${svg}</svg></div></section>`;
  }).join('') + '</div>';
}
if (typeof window.fundingHistoryGraphs === 'function') window.fundingHistoryGraphs = fundingHistoryGraphs;

// Keep claim entry collapsed, with manual entry nested under pasted rows.
function rawClaimsPanel(){return `<section id="raw-ndis-claims" class="panel raw-claim-panel" aria-labelledby="raw-claims-label"><div class="raw-claim-options"><details id="raw-claims-bulk" class="raw-claim-section"><summary id="raw-claims-label"><span class="raw-claims-heading"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg><span>Add raw NDIS portal claims</span></span></summary><section><label id="raw-claims-entry" class="form-field"><span class="sr-only">Paste rows from Raw NDIS Records</span><textarea id="raw-claims-paste" oninput="invalidateRawClaimsPreview()" onchange="previewRawClaimsOnChange(event)" onpaste="queueRawClaimsPreview(event)" rows="6" placeholder="Paste copied spreadsheet rows here"></textarea></label><div id="raw-claims-preview" style="overflow:auto" aria-live="polite"></div><div class="raw-claims-actions"><button id="raw-claims-save" class="button" type="button" onclick="saveRawClaims()" disabled>Save rows</button><button id="raw-claim-manual-toggle" class="button secondary" type="button" aria-expanded="false" aria-controls="raw-claim-single" onclick="toggleManualRawClaim(this)">Manually input claim</button></div><div id="raw-claim-single" hidden><form id="raw-claim-form" onsubmit="saveRawClaim(event)"><div class="form-grid">${[['claimId','Claim ID','text'],['claimDate','Claim date','date'],['category','Support category','text'],['startDate','Support start date','date'],['endDate','Support end date','date'],['amount','Amount','number'],['status','NDIS status','text']].map(([key,label,type])=>`<label class="form-field"><span>${label}</span><input name="${key}" type="${type}" required ${type==='number'?'min="0.01" step="0.01"':''} ${key==='status'?'list="raw-claim-statuses"':''}></label>`).join('')}</div><datalist id="raw-claim-statuses"><option value="Paid"><option value="Pending"><option value="Rejected"></datalist><button class="button" type="submit">${exampleMode?'Test example claim':'Save raw claim'}</button><p id="raw-claim-result" role="status"></p></form></div></section></details></div></section>`;}
if (typeof window.rawClaimsPanel === 'function') window.rawClaimsPanel = rawClaimsPanel;
window.toggleManualRawClaim = function(button) {
  const panel = document.getElementById('raw-claim-single');
  if (!panel) return;
  panel.hidden = !panel.hidden;
  button.setAttribute('aria-expanded', String(!panel.hidden));
};

// Save stays visible. Existing validation and save requests remain in charge.
function showRawClaimsSave(enabled) {
  const button = document.getElementById('raw-claims-save');
  if (!button) return;
  button.hidden = false;
  button.disabled = !enabled;
  button.textContent = 'Save rows';
}
function setRawClaimsPreviewVisible(show) {
  const entry = document.getElementById('raw-claims-entry');
  if (!entry) return;
  entry.hidden = show;
  entry.style.display = show ? 'none' : '';
}
window.queueRawClaimsPreview = function(event) {
  const field = event.currentTarget;
  // Wait until the browser has inserted the pasted text and fired input.
  setTimeout(() => {
    if (field.isConnected && !field.disabled && field.value.trim()) window.previewRawClaims();
  }, 0);
};
window.previewRawClaimsOnChange = function(event) {
  const field = event.currentTarget;
  const entry = document.getElementById('raw-claims-entry');
  if (!entry?.hidden && !field.disabled && field.value.trim()) window.previewRawClaims();
};
// Keep parsed rows editable until Save rows is pressed. Revalidate with the
// original parser, so duplicate detection and date/amount rules are unchanged.
let rawClaimsPreviewEditing = false;
const rawClaimsPreviewLabels = ['Claim ID','Claim date','Category','Start','End','Amount','Status'];
function rawClaimsSourceText(rows) {
  return rows.map(row => row.map(value => {
    const text = String(value ?? '');
    return /[\t\r\n"]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }).join('\t')).join('\n');
}
if (typeof window.renderRawClaimsPreview === 'function') {
  const originalRawClaimsRenderer = window.renderRawClaimsPreview;
  window.renderRawClaimsPreview = function() {
    if (!rawClaimsPreviewEditing) return originalRawClaimsRenderer.apply(this, arguments);
    const preview = document.getElementById('raw-claims-preview');
    if (!preview) return;
    const headers = [...rawClaimsPreviewLabels, 'Result'].map(label => '<th scope="col">' + esc(label) + '</th>').join('');
    const rows = rawClaimsBatch.map((row, index) => {
      const cells = rawClaimsPreviewLabels.map((label, column) => {
        const attributes = ' aria-label="' + esc(label + ', row ' + (index + 1)) + '" data-raw-claim-row="' + index + '" data-raw-claim-column="' + column + '" contenteditable="plaintext-only" tabindex="0" spellcheck="false" oninput="editRawClaimsPreview(this)" onkeydown="rawClaimsPreviewKey(event)"';
        const value = esc(row.source[column] ?? '');
        return '<td' + attributes + '>' + value + '</td>';
      }).join('');
      return '<tr>' + cells + '<td data-raw-claim-result>' + esc(row.status) + '</td></tr>';
    }).join('');
    preview.innerHTML = '<table class="raw-claims-editable"><thead><tr>' + headers + '</tr></thead><tbody>' + rows + '</tbody></table>';
  };
}
window.rawClaimsPreviewKey = function(event) {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  const cell = event.currentTarget;
  const row = Number(cell.dataset.rawClaimRow);
  const column = Number(cell.dataset.rawClaimColumn);
  const next = document.getElementById('raw-claims-preview')?.querySelector('[data-raw-claim-row="' + (row + 1) + '"][data-raw-claim-column="' + column + '"]');
  if (next) next.focus();
  else cell.blur();
};
window.editRawClaimsPreview = function(input) {
  if (!rawClaimsPreviewEditing) return;
  const row = Number(input.dataset.rawClaimRow);
  const column = Number(input.dataset.rawClaimColumn);
  if (!Number.isInteger(row) || row < 0 || row >= rawClaimsBatch.length || !Number.isInteger(column) || column < 0 || column >= 7) return;
  const rows = rawClaimsBatch.map(record => Array.from(record.source));
  while (rows[row].length < 7) rows[row].push('');
  rows[row][column] = String(input.isContentEditable ? (input.innerText ?? input.textContent ?? '') : (input.value ?? ''));
  // Include a header and harmless extra column for validation only, so the
  // parser retains blank editable rows and never mistakes a row for a header.
  const validationRows = rows.map(source => {
    const copy = Array.from(source);
    while (copy.length < 7) copy.push('');
    copy.push('preview');
    return copy;
  });
  rawClaimsBatch = parseRawClaims('Claim ID\n' + rawClaimsSourceText(validationRows)).map((record, index) => ({...record, source: rows[index]}));
  const field = document.getElementById('raw-claims-paste');
  if (field) field.value = rawClaimsSourceText(rows);
  document.getElementById('raw-claims-preview')?.querySelectorAll('[data-raw-claim-result]').forEach((cell, index) => {
    if (cell.textContent !== rawClaimsBatch[index].status) cell.textContent = rawClaimsBatch[index].status;
  });
  showRawClaimsSave(rawClaimsBatch.some(record => record.valid));
};
window.invalidateRawClaimsPreview = function() {
  rawClaimsPreviewEditing = false;
  rawClaimsBatch = [];
  showRawClaimsSave(false);
  document.getElementById('raw-claims-preview')?.replaceChildren();
};
if (typeof window.previewRawClaims === 'function') {
  const originalPreviewRawClaims = window.previewRawClaims;
  window.previewRawClaims = function() {
    rawClaimsPreviewEditing = true;
    const result = originalPreviewRawClaims.apply(this, arguments);
    if (!rawClaimsBatch.length) rawClaimsPreviewEditing = false;
    showRawClaimsSave(rawClaimsBatch.some(row => row.valid));
    // A parsed table replaces the editor, but malformed paste errors leave it open.
    setRawClaimsPreviewVisible(rawClaimsBatch.length > 0);
    if (rawClaimsBatch.length > 0) document.getElementById('raw-claims-preview')?.querySelector('[contenteditable]')?.focus();
    return result;
  };
}
if (typeof window.saveRawClaims === 'function') {
  const originalSaveRawClaims = window.saveRawClaims;
  window.saveRawClaims = async function() {
    rawClaimsPreviewEditing = false;
    try { return await originalSaveRawClaims.apply(this, arguments); }
    finally {
      showRawClaimsSave(false);
      // The next batch can be pasted immediately without an extra edit button.
      setRawClaimsPreviewVisible(false);
    }
  };
}

// Every unpaid invoice belongs in exactly one active queue.
// A matched raw claim (claim ID or explicit matched status) moves it to To pay.
// Missing or incorrect invoice details do not remove it from To claim.
// Paid invoices leave both queues, but remain in invoice history.
// This only determines the display queue, never changes Sheet records.
function invoiceQueueStage(invoice){
 const status=String(invoice.status||'').trim().toLowerCase();
 const paid=invoice.paid===true||String(invoice.paid).toLowerCase()==='true'||status==='paid';
 if(paid)return 'paid';
 const hasMatchedClaim=Boolean(String(invoice.claimId||'').trim())||
  status==='to be paid'||status==='claimed';
 return hasMatchedClaim?'to be paid':'to be claimed';
}
function invoiceMatchesStatus(invoice,filter){
 if(filter==='all')return true;
 return invoiceQueueStage(invoice)===filter;
}
if(typeof window.invoiceMatchesStatus==='function')window.invoiceMatchesStatus=invoiceMatchesStatus;
// Parse dates explicitly in Australian day/month order. Missing or invalid
// dates remain visible for review instead of silently discarding an invoice.
function invoiceDateKey(invoice){
 const text=String(invoice.dateKey||invoice.date||'').trim();
 let parts=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/),year,month,day;
 if(parts){[,year,month,day]=parts;}
 else if((parts=text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))){[,day,month,year]=parts;}
 else if((parts=text.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/))){
  day=parts[1];year=parts[3];month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(parts[2].slice(0,3).toLowerCase())+1;
 }
 if(!year||!month||!day)return '';
 const date=new Date(Date.UTC(Number(year),Number(month)-1,Number(day)));
 if(date.getUTCFullYear()!==Number(year)||date.getUTCMonth()+1!==Number(month)||date.getUTCDate()!==Number(day))return '';
 return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
}
// Distinct sheet rows remain distinct, even when their visible values match.
// Suppress only a repeated copy of the same row with the same invoice fields.
// Apply the date cutoff before lists and totals are calculated. This does not
// change the workbook or the funding figures supplied by the workbook.
function uniqueInvoiceDisplayRows(rows){
 const seen=new Set(),today=melbourneToday();
 return (rows||[]).filter(invoice=>{
  if (invoiceAmountCents(invoice.amount)===null && !invoice.paid && !invoice.claimId && /^(?:private[\s_.-]*)?hospital[\s_.-]*list(?:[\s_.-]*\d+)?(?:\.pdf)?$/i.test(String(invoice.invoice||'').trim())) return false;
  const date=invoiceDateKey(invoice);if(date&&date>today)return false;
  const row=Number(invoice.row);
  if(!Number.isInteger(row)||row<2)return true;
  const key=JSON.stringify([row,...['provider','invoice','date','amount','status','paid','claimId','claim','allocation','url','claimUrl','support','goals'].map(field=>invoice[field]??null)]);
  if(seen.has(key))return false;
  seen.add(key);return true;
 });
}
if(typeof window.uniqueInvoiceDisplayRows==='function')window.uniqueInvoiceDisplayRows=uniqueInvoiceDisplayRows;
// Read the same complete register as Invoice history. The selected month's
// invoices and the separate queue snapshot must not hide older open records.
function queueHistorySource(){
 if(monthSourceData)return Array.isArray(monthSourceData.invoices)?monthSourceData.invoices:null;
 return Array.isArray(data?.invoices)?data.invoices:null;
}
function invoiceAmountCents(value){
 if(typeof value==='number')return Number.isFinite(value)?Math.round(value*100):null;
 let text=String(value??'').trim().replace(/^(?:AUD\s*)?\$\s*/i,'').replace(/,/g,'');
 if(/^\(\d+(?:\.\d{1,2})?\)$/.test(text))text='-'+text.slice(1,-1);
 return /^-?\d+(?:\.\d{1,2})?$/.test(text)?Math.round(Number(text)*100):null;
}
let invoiceRequests=0,financeAccessRequests=0,invoiceRefreshFailed=false,invoiceCheckRunning=false,lastInvoiceCheckMessage='';
function invoiceLoadedLabel(){
 const raw=monthSourceData?.loadedAt||data?.loadedAt;
 const date=raw?new Date(raw):null;
 return date&&Number.isFinite(date.getTime())?date.toLocaleString('en-AU',{timeZone:'Australia/Melbourne'}):'';
}
function updateInvoiceStatus(){
 const financeView=view==='finances'||view==='invoicehistory';
 const financeLoading=financeView&&(invoiceRequests>0||financeAccessRequests>0||fullDataLoading||journalLoading);
 let notice=document.getElementById('finance-load-status');
 if(financeLoading&&!notice){
  notice=document.createElement('p');
  notice.id='finance-load-status';
  notice.className='standby-load-message';
  notice.setAttribute('role','status');
  notice.setAttribute('aria-live','polite');
  notice.textContent='Loading financial records…';
  document.getElementById('content')?.prepend(notice);
 }else if(!financeLoading&&notice)notice.remove();
 if((view!=='finances'&&view!=='invoicehistory')||!data?.financeUnlocked)return;
 const source=queueHistorySource(),loaded=source!==null,time=invoiceLoadedLabel();
 const loading=invoiceRequests>0||fullDataLoading||journalLoading;
 const foot=document.getElementById('foot');
 if(foot){
  const saved=loaded?(time?'Showing invoice records loaded '+time+'.':'Showing previously loaded invoice records.'):'Invoice records have not loaded.';
  foot.textContent=exampleMode?'Example invoice records.':loading?'Refreshing invoice records. '+saved:invoiceRefreshFailed?'Invoice refresh failed. '+saved:loaded?(time?'Invoice records loaded from the sheet at '+time+'. Refresh to load changes.':'Showing invoice records returned by the sheet. Refresh to load changes.'):'Invoice records were not returned by the sheet. Use Refresh to try again.';
 }
 const result=document.getElementById('invoice-check-result');
 if(result&&(invoiceCheckRunning||lastInvoiceCheckMessage))result.textContent=invoiceCheckRunning?'Checking email for invoices.':'Last email check. '+lastInvoiceCheckMessage;
 const button=document.getElementById('invoice-check-button');
 if(button)button.disabled=invoiceCheckRunning;
 document.querySelectorAll('#invoice-register button[onclick="refresh()"]')?.forEach(button=>button.disabled=loading);
}
// Observe only existing requests. Never initiate an import, poll, or save.
// Keep the last import response after refresh replaces the finance markup.
if(window.google?.script?.run){
 const base=window.google.script.run;
 const observe=(success,failure)=>new Proxy({}, {get(_,name){
  if(name==='withSuccessHandler')return fn=>observe(fn,failure);
  if(name==='withFailureHandler')return fn=>observe(success,fn);
  return (...args)=>{
   const read=name==='SUPPORT_APP_data',check=name==='SUPPORT_APP_checkForInvoices';
   const access=name==='SUPPORT_APP_financeChallenge'||name==='SUPPORT_APP_financeUnlock';
   if(read){invoiceRequests++;invoiceRefreshFailed=false;}
   if(access)financeAccessRequests++;
   if(check){invoiceCheckRunning=true;lastInvoiceCheckMessage='';}
   if(read||check||access)updateInvoiceStatus();
   const finish=(failed,value)=>{
    if(read){invoiceRequests=Math.max(0,invoiceRequests-1);invoiceRefreshFailed=failed;}
    if(access)financeAccessRequests=Math.max(0,financeAccessRequests-1);
    if(check){invoiceCheckRunning=false;lastInvoiceCheckMessage=String(value?.message||(failed?'The email check could not be confirmed.':'No import result was returned.'));}
    try{const handler=failed?failure:success;if(handler)return handler(value);}
    finally{if(read||check||access)updateInvoiceStatus();}
   };
   return base.withSuccessHandler(value=>finish(false,value)).withFailureHandler(error=>finish(true,error))[name](...args);
  };
 }});
 window.google.script.run=observe();
}
// Display only the filename stem; leave the stored filename and URL intact.
function invoiceDisplayFilename(value, provider='') {
  const stem = String(value ?? '').replace(/\.pdf$/i, '').trim();
  const hireup = /\bhire\s*up\b/i.test(String(provider)) || /\bhire\s*up\b/i.test(stem);
  if (!hireup || !stem || /^no invoice linked$|^invoice$/i.test(stem)) return stem;
  const existing = /(?:^|[^a-z0-9])(HU(?=[\d\s_-]))/i.exec(stem);
  if (existing) return 'HU' + stem.slice(existing.index + existing[0].length);
  const rest = stem.replace(/^hire\s*up[\s_-]*/i,'').replace(/^invoice[\s_-]+/i,'');
  return 'HU'+(rest?' '+rest:'');
}
// Reuse Shift Notes terminology only for unambiguous support descriptions.
// Do not change the stored invoice description or infer a funded service.
function invoiceSupportDescription(value) {
  const original=String(value??'').trim();
  if(!original)return '';
  const normalized=noteSupportLabel(original);
  const key=normalized.toLowerCase().replace(/[-_/]+/g,' ').replace(/\s+/g,' ').trim();
  const aliases={
    'assistance with daily tasks':'Daily support',
    'assistance with daily life':'Daily support',
    'daily personal activities':'Daily support',
    'assistance with self care activities':'Daily support',
    'domestic assistance':'Daily support',
    'household tasks':'Daily support',
    'personal care':'Daily support',
    'support work':'Daily support',
    'support worker':'Daily support',
    'social participation':'Community access',
    'community participation':'Community access',
    'assistance with social and community participation':'Community access',
    'speech therapy':'Speech pathology',
    'speech therapist':'Speech pathology',
    'ot':'Occupational therapy',
    'occupational therapist':'Occupational therapy',
    'physiotherapist':'Physio',
    'neuro physiotherapy':'Neurophysio',
    'psychologist':'Psychology',
    'psychological therapy':'Psychology'
  };
  return aliases[key]||normalized;
}
function invoiceAbn(invoice) {
  const raw = String(invoice?.abn ?? invoice?.ABN ?? '').trim();
  const digits = raw.replace(/\s/g, '');
  return /^\d{11}$/.test(digits) ? digits : raw;
}
// The deposit total and grouping are calculated by the original renderer.
// Add the allowance's separately recorded expected date to a combined deposit.
function expectedDepositsWithAllowanceDate() {
  const markup = expectedDepositsPanel();
  const groups = Array.isArray(data?.expectedDeposits) ? data.expectedDeposits : [];
  const allowance = groups.find(group => group.kind === 'travelAllowance' && /^\d{4}-\d{2}-\d{2}$/.test(String(group.date || '')) && group.date >= '2026-08-12' && group.date >= melbourneToday());
  if (!allowance) return markup;
  const expectedDate = new Date(allowance.date + 'T12:00:00Z').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Melbourne' });
  return markup.replace('Includes travel allowance</span>', 'Includes travel allowance, expected ' + esc(expectedDate) + '</span>')
    .replace(/<span>Travel allowance ([^<]+)<\/span>/, '<span>Travel allowance (expected $1)</span>');
}
function claimedQueueHeader(rows,loaded,payAmount){
  if(!loaded)return '';
  const today=melbourneToday(),day=key=>Date.parse(key+'T12:00:00Z')/86400000,now=day(today);
  const money=cents=>(cents/100).toLocaleString('en-AU',{style:'currency',currency:'AUD'});
  const date=key=>new Date(key+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'short',...(key.slice(0,4)!==today.slice(0,4)?{year:'numeric'}:{}),timeZone:'Australia/Melbourne'});
  const deposits=Array.isArray(data?.expectedDeposits)?data.expectedDeposits:null;
  const source=deposits?deposits.filter(g=>g.kind!=='travelAllowance'):rows.map(n=>({date:invoiceDateKey({date:n.claimDate}),amount:n.amount}));
  const byDate=new Map();
  for(const claim of source){
    const key=invoiceDateKey({date:claim.date}),cents=invoiceAmountCents(claim.amount);
    if(!key||cents===null||now-day(key)<0||now-day(key)>3)continue;
    byDate.set(key,(byDate.get(key)||0)+cents);
  }
  const groups=[];
  for(const [key,cents] of [...byDate].sort((a,b)=>a[0].localeCompare(b[0]))){
    const previous=groups[groups.length-1];
    if(previous&&day(key)-day(previous.last)<=1){previous.last=key;previous.cents+=cents;}
    else groups.push({first:key,last:key,cents});
  }
  const allowance=(deposits||[]).find(g=>g.kind==='travelAllowance'&&invoiceDateKey({date:g.date})&&g.date>=today&&invoiceAmountCents(g.amount)!==null);
  const allowanceCents=allowance?invoiceAmountCents(allowance.amount):0,included=!!allowance&&day(allowance.date)-now<=2;
  const total=groups.reduce((sum,g)=>sum+g.cents,0)+(included?allowanceCents:0);
  const line=(label,cents,expected=false)=>'<div class="expected-deposit-line'+(expected?' expected-highlight':'')+'"><span class="deposit-claimed">'+esc(label)+'</span> <strong>'+esc(money(cents))+'</strong></div>';
  const inGroup=(n,g)=>{const key=invoiceDateKey({date:n.claimDate});return key&&key>=g.first&&key<=g.last;};
  const markup=groups.map(g=>line('Recently claimed '+date(g.first)+(g.last!==g.first?' to '+date(g.last):''),g.cents,true));
  if(!groups.length)markup.push(line(included?'Total expected':'Recently claimed',total,true));
  const other=rows.filter(n=>!groups.some(g=>inGroup(n,g)));
  if(other.length){const claimDates=[...new Set(other.map(n=>invoiceDateKey({date:n.claimDate})||''))].sort().reverse().map(key=>key?date(key):'Date not recorded');markup.push(line('Claimed '+claimDates.join(', '),other.reduce((sum,n)=>sum+(invoiceAmountCents(n.amount)||0),0)));}
  
  if(groups.length>1||included&&groups.length)markup.unshift(line('Total expected',total,true));
  return '<section class="expected-deposits deposit-summary" aria-label="Expected NDIS deposits"><div class="deposit-subtotals">'+markup.join('')+'</div><div class="deposit-main-total"><strong>'+esc(payAmount)+'</strong></div></section>';
}
function payTravelCaption(){
 const today=melbourneToday(),groups=Array.isArray(data?.expectedDeposits)?data.expectedDeposits:[];
 const allowance=groups.find(g=>g.kind==='travelAllowance'&&invoiceDateKey({date:g.date})&&g.date>=today&&invoiceAmountCents(g.amount)!==null);
 if(!allowance)return '';
 const due=new Date(allowance.date+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'short',...(allowance.date.slice(0,4)!==today.slice(0,4)?{year:'numeric'}:{}),timeZone:'Australia/Melbourne'});
 const included=Date.parse(allowance.date+'T12:00:00Z')-Date.parse(today+'T12:00:00Z')<=2*86400000;
 return '<small class="travel-allowance-due" style="font-size:11px;line-height:1.3;color:#fff;opacity:.85">Travel allowance due '+esc(due)+(included?' · '+esc((invoiceAmountCents(allowance.amount)/100).toLocaleString('en-AU',{style:'currency',currency:'AUD'})):'')+'</small>';
}
function queuePanel(label,total,items,filter){
 const source=queueHistorySource(),loaded=source!==null;
 // Reuse Invoice history's duplicate handling and status rules.
 const rows=loaded?uniqueInvoiceDisplayRows(source).filter(invoice=>invoiceAmountCents(invoice.amount)!==null&&invoiceMatchesStatus(invoice,filter)):[];
 const pay=filter==='to be paid',kind=pay?'pay':'claim';
 const amounts=rows.map(item=>invoiceAmountCents(item.amount));
 const complete=amounts.every(amount=>amount!==null);
 const amount=complete?(amounts.reduce((sum,value)=>sum+value,0)/100).toLocaleString('en-AU',{style:'currency',currency:'AUD'}):'Total incomplete';
 const columns=[['date','Date'],['provider','Provider'],['invoice','Invoice'],['amount','Amount'],...(pay?[['claim-date','Claimed'],['claim','Claim ID'],['paid','Paid']]:[['abn','ABN'],['allocation','Funding allocation'],['support','Support description']])];
 return `<section id="queue-${kind}" class="sheet-queue" aria-labelledby="queue-${kind}-heading">
 <div class="queue-title"><h3 id="queue-${kind}-heading">${label}</h3><div class="queue-totals"><span>${loaded?rows.length+' '+(rows.length===1?'invoice':'invoices'):'Not loaded'}</span></div>${pay&&loaded?payTravelCaption():''}
 ${pay?claimedQueueHeader(rows,loaded,amount):loaded?`<div class="claim-balance"><strong>${esc(amount)}</strong></div>`:''}</div>
 <div class="table-wrap" tabindex="0" role="region" aria-label="${esc(label)} invoice table"><table class="rows sheet-queue-table" role="table"><caption class="sr-only">${label} invoices</caption>
 <colgroup>${columns.map(([key])=>`<col class="queue-col-${key}">`).join('')}</colgroup>
 <thead role="rowgroup"><tr role="row">${columns.map(([key,title])=>`<th role="columnheader" scope="col" class="queue-${key}">${title}</th>`).join('')}</tr></thead>
 <tbody role="rowgroup">${rows.map(n=>{
  // Keep the canonical row identity, even when two invoices share a filename.
  // The existing payment handler must resolve to this exact register record.
  const invoice=n,row=Number(invoice.row);
  const editable=Number.isInteger(row)&&row>=2&&source.find(record=>record.row===row)===invoice;
  const claim=invoice.claimId||'Not recorded';
  const file=String(n.invoice||'Invoice'),url=invoice?.url||'';
  const fileLabel=`<span class="invoice-file" title="${esc(file)}">${esc(invoiceDisplayFilename(file,n.provider))}</span>`;
  const invoiceMarkup=/^https:[/][/]/i.test(url)?`<a class="invoice-file-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(file)}">${fileLabel}</a>`:fileLabel;
  const details = pay ? '' : `<td role="cell" class="queue-abn">${esc(invoiceAbn(n)||'Not recorded')}</td><td role="cell" class="queue-allocation">${esc(n.allocation||'Not recorded')}</td><td role="cell" class="queue-support" title="${esc(n.support||'Not recorded')}">${esc(invoiceSupportDescription(n.support)||'Not recorded')}</td>`;
  return `<tr role="row"><td role="cell" class="queue-date" title="${esc(n.date)}">${esc(n.date).replace(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/, '$1&nbsp;$2<br>$3')}</td><td role="cell" class="queue-provider" title="${esc(n.provider)}">${esc(n.provider)}</td><td role="cell" class="queue-invoice">${invoiceMarkup}</td><td role="cell" class="queue-amount" title="${esc(n.amount)}">${esc(String(n.amount??'').trim()||'Not recorded')}</td>${pay?`<td role="cell" class="queue-claim-date" title="${esc(invoice.claimDate||'Not recorded')}">${esc(invoice.claimDate||'Not recorded').replace(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/, '$1&nbsp;$2<br>$3')}</td><td role="cell" class="queue-claim" title="${esc(claim)}">${invoice.claimId&&/^https:[/][/]/i.test(invoice.claimUrl||'')?`<a href="${esc(invoice.claimUrl)}" target="_blank" rel="noopener noreferrer">${esc(invoice.claimId)}</a>`:esc(claim)}</td><td role="cell" class="queue-paid"><label class="queue-paid-control"><input class="invoice-paid-checkbox" type="checkbox" aria-label="Mark ${esc(n.provider)} invoice ${esc(n.invoice)} as paid" ${invoice?.paid?'checked':''} ${editable?'':'disabled'} ${editable?`onchange="setInvoicePaid(${row},this)"`:''}></label></td>`:''}${details}</tr>`;
 }).join('')||(loaded?'':`<tr role="row"><td role="cell" class="queue-empty" colspan="${columns.length}">Invoice history has not loaded. Use Refresh to try again.</td></tr>`)}</tbody></table></div>
 </section>`;
}
  if(typeof window.queuePanel==='function')window.queuePanel=queuePanel;
// Add saved ABNs to monthly invoices and history, resolving each record by its
// existing sheet row identity. Never infer an ABN from a provider's name.
function addInvoiceHistoryAbn(register) {
  const table = register.querySelector('table.rows');
  const header = table?.tHead?.rows[0];
  if (!header || header.querySelector('.invoice-abn')) return;
  register.classList.add('has-invoice-abn');
  const heading = document.createElement('th');
  heading.className = 'invoice-abn';
  heading.scope = 'col';
  heading.textContent = 'ABN';
  header.cells[1].after(heading);
  const source = queueHistorySource() || [];
  table.querySelectorAll('tbody tr').forEach(row => {
    const paid = row.querySelector('input[onchange]');
    const match = paid?.getAttribute('onchange')?.match(/^setInvoicePaid\((\d+),/);
    const invoice = match ? source.find(record => Number(record.row) === Number(match[1])) : null;
    // The base register already renders the saved paid date once.
    const value = invoiceAbn(invoice);
    const field = document.createElement('td');
    field.className = 'invoice-abn';
    field.textContent = value || 'Not recorded';
    field.title = field.textContent;
    row.cells[1].after(field);
  });
}

// Group each funding category without recalculating or replacing any values.
function prepareFundingSummaryLayout() {
  const panel = document.getElementById('plan-expenditure');
  if (!panel || panel.querySelector('.funding-summary-grid')) return;
  const groups = ['sheet-annual-balances', 'sheet-month-columns', 'sheet-expenditure-charts']
    .map(name => panel.querySelector(':scope > .' + name));
  if (groups.some(group => !group || group.children.length !== 2)) return;
  const rows = groups.map(group => Array.from(group.children));
  const grid = document.createElement('div');
  grid.className = 'funding-summary-grid';
  ['Core', 'Capacity Building'].forEach((name, index) => {
    const category = document.createElement('section');
    category.className = 'funding-category ' + (index ? 'funding-capacity' : 'funding-core');
    const heading = document.createElement('h3');
    heading.id = 'funding-category-' + index;
    heading.className = 'funding-category-title';
    heading.textContent = name;
    category.setAttribute('aria-labelledby', heading.id);
    rows[0][index].prepend(heading);
    const label = rows[0][index].querySelector('.sheet-value-label');
    if (label) label.textContent = 'Plan available';
    groups.forEach((group, row) => {
      const wrapper = document.createElement('div');
      wrapper.className = group.className;
      const section = rows[row][index];
      if (row > 0) {
        const oldHeading = section.querySelector('h3');
        if (oldHeading) {
          const subheading = document.createElement('h4');
          subheading.textContent = row === 1 ? 'This month' : 'Plan expenditure';
          oldHeading.replaceWith(subheading);
        }
      }
      wrapper.append(section);
      category.append(wrapper);
    });
    grid.append(category);
  });
  groups[0].before(grid);
  groups.forEach(group => group.remove());
}


// The support field accepts plain text without suggestions. Provider goal
// saving remains pending until the matching backend can be verified.

function openProviderEditor(){
  if(!data?.financeUnlocked||(!exampleMode&&!financeToken))return;
  document.getElementById('provider-editor')?.remove();
  const dialog=document.createElement('dialog');
  dialog.id='provider-editor';
  dialog.style.cssText='width:min(620px,calc(100vw - 24px));max-height:85dvh;overflow:auto;padding:20px;border:1px solid #aec8d0;border-radius:12px;background:white;color:#203e4b';
  dialog.innerHTML='<div class="panel-head"><h2>Edit providers</h2><button type="button" class="textbutton" data-close-provider>Close</button></div><p role="status" data-provider-status>Loading providers…</p><form class="form-grid" hidden><label class="form-field wide"><span>Provider</span><select name="provider" required></select></label><label class="form-field wide"><span>Primary invoice email</span><input name="email" type="email" required maxlength="254"></label><label class="form-field"><span>ABN</span><input name="abn" inputmode="numeric" maxlength="14"></label><label class="form-field"><span>Funding category</span><select name="budget" required><option>Flexible Core</option><option>Transport</option><option>Capacity Building</option></select></label><label class="form-field wide"><span>Support description</span><input name="support" required maxlength="200"></label><label class="consent wide"><input type="checkbox" name="historical"><span>Apply to historical claims</span></label><p class="muted wide">By default, changes apply to future invoices only. Selecting historical claims updates matching saved invoices in Financial Claims, not the NDIS portal or amounts paid.</p><button class="button" type="submit">Save provider</button></form>';
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove());
  const status=dialog.querySelector('[data-provider-status]'),form=dialog.querySelector('form'),field=name=>form.elements.namedItem(name),close=dialog.querySelector('[data-close-provider]');
  close.onclick=()=>{if(!form.dataset.saving)dialog.close();};
  dialog.addEventListener('cancel',event=>{if(form.dataset.saving)event.preventDefault();});
  dialog.showModal();
  if(exampleMode){status.textContent='Example mode. No provider settings will be changed.';return;}
  let providers=[];
  const select=field('provider');
  const loadFields=()=>{
    const item=providers.find(p=>p.provider===select.value);if(!item)return;
    for(const name of ['email','abn','budget','support'])field(name).value=item[name]||'';
    field('historical').checked=false;
  };
  const renderProviders=(items,selected)=>{
    providers=items;
    select.replaceChildren();
    for(const p of providers){const option=document.createElement('option');option.value=p.provider;option.textContent=p.provider;select.append(option);}
    if(providers.some(p=>p.provider===selected))select.value=selected;
    if(!providers.length){form.hidden=true;status.textContent='No saved providers.';return;}
    form.hidden=false;loadFields();
  };
  select.onchange=loadFields;
  google.script.run.withSuccessHandler(result=>{
    if(!dialog.isConnected)return;
    if(!Array.isArray(result?.settings)){status.textContent='Provider editing is not available on this backend yet.';return;}
    status.textContent='';renderProviders(result.settings);
  }).withFailureHandler(error=>{if(dialog.isConnected)status.textContent=error.message||'Could not load providers.';}).SUPPORT_APP_addInvoiceSender(financeToken,{mode:'list',email:''});
  form.onsubmit=event=>{
    event.preventDefault();
    if(form.dataset.saving||!form.reportValidity())return;
    const item=providers.find(p=>p.provider===select.value);if(!item)return;
    const historical=field('historical').checked;
    if(historical&&!window.confirm('Apply these changes to matching historical claims for '+item.provider+'? Amounts, claim IDs and payment status will not be changed.'))return;
    const input={mode:'edit',providerName:item.provider,version:item.version,email:field('email').value.trim(),abn:field('abn').value.trim(),budget:field('budget').value,support:field('support').value.trim(),historical};
    const controls=[...form.elements,close];form.dataset.saving='true';controls.forEach(control=>control.disabled=true);status.textContent='Saving provider…';
    const restore=()=>{delete form.dataset.saving;controls.forEach(control=>control.disabled=false);};
    google.script.run.withSuccessHandler(result=>{
      restore();if(!dialog.isConnected)return;
      if(result?.saved!==true||!Array.isArray(result.settings)){status.textContent='The save was not confirmed. Reopen Edit providers before retrying.';return;}
      status.textContent=result.message||'Provider saved.';renderProviders(result.settings,item.provider);
      if(Array.isArray(result.providers)){data.invoiceSenders=result.providers;if(monthSourceData)monthSourceData.invoiceSenders=result.providers;}
    }).withFailureHandler(error=>{restore();if(dialog.isConnected)status.textContent=error.message||'Could not save provider. Your changes are retained.';}).SUPPORT_APP_addInvoiceSender(financeToken,input);
  };
}
function mountProviderEditLink(){
  const card=document.getElementById('claims-and-payments');
  if(!card||card.querySelector('[data-edit-providers]'))return;
  let header=card.querySelector(':scope > .claims-and-payments-header');
  if(!header){
    const heading=card.querySelector(':scope > h2');
    if(!heading)return;
    header=document.createElement('div');header.className='claims-and-payments-header';
    heading.before(header);header.append(heading);
  }
  const link=document.createElement('button');link.type='button';link.className='textbutton';link.dataset.editProviders='true';link.textContent='Edit providers';
  link.style.cssText='margin-left:auto;flex:0 0 auto;text-decoration:underline;white-space:nowrap;font-size:14px;font-weight:650;color:#125d66';
  link.addEventListener('click',openProviderEditor);header.append(link);
}
function prepareInvoiceProviderForm() {
  mountProviderEditLink();
  const form = document.getElementById('invoice-sender-form');
  if (!form) return;
  form.querySelector('#invoice-provider-support')?.removeAttribute('list');
  form.querySelector('#invoice-provider-support')?.setAttribute('placeholder', 'Support description');
  form.querySelector('#invoice-support-types')?.remove();
}

// Widen the monthly search to the same loaded records as Invoice history.
// The existing status, provider, funding and future-date rules still apply.
let searchAllInvoiceRecords = false;
let invoiceRegisterMonth = '';
let invoiceRegisterYear = '';
let financeCalendarYear = '';
// Old history links open the unified register in its all-invoices scope.
if (typeof window.go === 'function') {
  const originalInvoiceRoute = window.go;
  window.go = function(destination) {
    if (destination === 'invoicehistory') {
      financeCalendarYear = '';
      searchAllInvoiceRecords = true;
      invoiceRegisterYear = '';
      invoiceRegisterMonth = '';
      finYear = '';
      return originalInvoiceRoute.call(this,'finances');
    }
    return originalInvoiceRoute.apply(this,arguments);
  };
}
if (typeof window.invoiceMonthRows === 'function') {
  const originalInvoiceMonthRows = window.invoiceMonthRows;
  window.invoiceMonthRows = function() {
    if (!invoiceHistoryMode && financeCalendarYear) return (queueHistorySource() || []).filter(record => invoiceDateKey(record).slice(0,4)===financeCalendarYear);
    if (!invoiceHistoryMode && searchAllInvoiceRecords) return (queueHistorySource() || []).filter(record => (!invoiceRegisterYear || invoiceYear(record) === invoiceRegisterYear));
    return originalInvoiceMonthRows.apply(this, arguments);
  };
}
if (typeof window.showInvoiceHistory === 'function') {
  const originalShowInvoiceHistory = window.showInvoiceHistory;
  window.showInvoiceHistory = function(history) {
    financeCalendarYear = '';
    searchAllInvoiceRecords = !!history;
    invoiceRegisterMonth = '';
    invoiceRegisterYear = '';
    finYear = '';
    return window.go('finances');
  };
}
function prepareInvoiceSearchScope(register) {
  if (invoiceHistoryMode) return;
  register.classList.toggle('invoice-all-scope',searchAllInvoiceRecords);
  register.querySelector('#fin-year')?.remove();
  const filters = register.querySelector('.toolbar');
  const actions = register.querySelector('.invoice-register-actions');
  if (!filters || !actions) return;
  const key = journalMonthKey || data?.selectedMonth || data?.journal?.monthKey || melbourneToday().slice(0,7);
  const selectedYear = invoiceRegisterYear || 'all';
  const validMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value||''));
  const years = [...new Set([invoiceYear({dateKey:melbourneToday()}),...uniqueInvoiceDisplayRows(queueHistorySource()||[]).map(invoiceYear),...(selectedYear==='all'?[]:[selectedYear])].filter(Boolean))].sort().reverse();
  const dropdown = (id,label,items,current) => {
    const select = document.createElement('select');
    select.id=id;select.className='invoice-scope-select';
    select.setAttribute('aria-label',label);
    for (const [value,text] of items) {
      const option=document.createElement('option');
      option.value=value;option.textContent=text;select.append(option);
    }
    select.value=current;
    return select;
  };
  const monthLabel = validMonth(key) ? new Date(key+'-01T12:00:00Z').toLocaleDateString('en-AU',{month:'long',year:'numeric',timeZone:'Australia/Melbourne'}) : 'Current month';
  const modes=[['month',monthLabel],...(financeCalendarYear?[['year','View '+financeCalendarYear]]:[]),['all','All invoices']];
  const mode=dropdown('invoice-scope-mode','Invoice date scope',modes,financeCalendarYear?'year':searchAllInvoiceRecords?'all':'month');
  actions.prepend(mode);
  const renderScope = (id,keepFilters) => {
    finYear='';
    monthlyInvoicesOpen=true;
    if(keepFilters) monthlyFiltersOpen=true;
    window.render();
    document.getElementById(id)?.focus({preventScroll:true});
  };
  mode.addEventListener('change',()=>{
    if(mode.value==='year')return;
    financeCalendarYear='';
    searchAllInvoiceRecords=mode.value==='all';
    invoiceRegisterYear='';
    invoiceRegisterMonth='';
    renderScope('invoice-scope-mode',false);
  });
  if(searchAllInvoiceRecords) {
    const year=dropdown('invoice-year-scope','Invoice plan year',[['all','All years'],...years.map(value=>[value,value])],selectedYear);
    filters.prepend(year);
    year.addEventListener('change',()=>{
      invoiceRegisterYear=year.value==='all'?'':year.value;
      invoiceRegisterMonth='';
      renderScope('invoice-year-scope',true);
    });
  }
  const heading = register.querySelector('h2');
  if (heading) heading.textContent = financeCalendarYear?'Invoices '+financeCalendarYear:'Invoices';
  const summary=register.querySelector('.invoice-load-summary');
  if(summary&&financeCalendarYear)summary.textContent=uniqueInvoiceDisplayRows(invoiceMonthRows()).length+' invoice records dated in '+financeCalendarYear+'.';
  const nav = document.querySelector('#finance-section-nav a[href="#invoice-register"]');
  if (nav) nav.textContent = 'Invoices';
  document.querySelector('#finance-section-nav a[href="#invoice-history-panel"]')?.remove();
  if (searchAllInvoiceRecords) {
    const empty = register.querySelector('.empty');
    if (empty) empty.textContent = 'No matching invoices. Try another search or filter.';
  }
}

  // Render the complete loaded invoice register below the monthly register.
  // Keep its filters independent of the monthly filters and paginate locally.
  const historyState = {query:'', status:'all', provider:'', year:'', funding:'', sort:'date', direction:'desc'};
  const historyColumns = [['date','Date'],['provider','Provider'],['abn','ABN'],['invoice','Invoice'],['amount','Amount'],['support','Support description'],['allocation','Funding allocation'],['claimId','Claim ID'],['goals','Goals'],['paid','Paid']];
  function historyFilteredRows(source, state) {
    const query = state.query.trim().toLowerCase();
    return uniqueInvoiceDisplayRows(source).filter(n =>
      invoiceMatchesStatus(n, state.status) &&
      (!state.provider || n.provider === state.provider) &&
      (!state.year || invoiceYear(n) === state.year) &&
      (!state.funding || n.allocation === state.funding) &&
      (!query || [n.provider,n.invoice,n.date,invoiceAbn(n),n.support,invoiceSupportDescription(n.support),n.allocation,n.claimId,n.goals,n.amount].map(v=>String(v??'')).join(' ').toLowerCase().includes(query))
    ).sort((a,b)=>{
      const value = n => state.sort==='date' ? invoiceDateKey(n) : state.sort==='abn' ? invoiceAbn(n) : invoiceSortValue(n,state.sort);
      const x=value(a), y=value(b);
      if(x===null||x==='')return y===null||y===''?0:1;
      if(y===null||y==='')return -1;
      const order=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),undefined,{numeric:true});
      return state.direction==='asc'?order:-order;
    });
  }
  function renderInlineInvoiceHistory(register) {
    if (invoiceHistoryMode || view !== 'finances' || !data?.financeUnlocked) return;
    const source = queueHistorySource();
    const records = uniqueInvoiceDisplayRows(source||[]);
    const section=document.createElement('section');
    section.id='invoice-history-panel';
    section.className='panel invoice-history-panel';
    section.setAttribute('aria-labelledby','inline-history-heading');
    const options=(key,values,placeholder)=>'<option value="">'+placeholder+'</option>'+values.map(value=>'<option value="'+esc(value)+'"'+(historyState[key]===value?' selected':'')+'>'+esc(value)+'</option>').join('');
    const distinct=values=>[...new Set(values.filter(Boolean))].sort();
    const statusOptions=[['all','All statuses'],['to be claimed','To be claimed'],['to be paid','To be paid'],['paid','Paid']].map(([value,label])=>'<option value="'+value+'"'+(historyState.status===value?' selected':'')+'>'+label+'</option>').join('');
    section.innerHTML='<div class="panel-head inline-history-heading"><h2 id="inline-history-heading">Invoice History</h2><div class="toolbar inline-history-filters"><input type="search" aria-label="Search invoice history" data-history-filter="query" placeholder="name or keyword" value="'+esc(historyState.query)+'"><select aria-label="Invoice history status" data-history-filter="status">'+statusOptions+'</select><select aria-label="Invoice history provider" data-history-filter="provider">'+options('provider',distinct(records.map(n=>n.provider)),'All providers')+'</select><select aria-label="Invoice history plan year" data-history-filter="year">'+options('year',distinct(records.map(invoiceYear)).reverse(),'All years')+'</select><select aria-label="Invoice history funding" data-history-filter="funding">'+options('funding',distinct(records.map(n=>n.allocation)),'All funding')+'</select></div><span class="tag" data-history-count role="status"></span></div><div class="table-wrap" tabindex="0" role="region" aria-label="Invoice History records"><table class="rows" role="table"><thead><tr>'+historyColumns.map(([key,label])=>'<th scope="col" data-history-column="'+key+'"><button type="button" class="invoice-sort" data-history-sort="'+key+'">'+label+'</button></th>').join('')+'</tr></thead><tbody></tbody></table></div><p class="muted" data-history-empty hidden></p>';
    register.after(section);
    // Index the loaded records once so a full history render remains linear.
    const sourceByRow = new Map();
    for (const record of source || []) {
      const row = Number(record.row);
      if (!sourceByRow.has(row)) sourceByRow.set(row, record);
    }
    const hyperlink=(url,label,displayLabel=label)=>/^https:[/][/]/i.test(url||'')?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" title="'+esc(label)+'">'+esc(displayLabel)+'</a>':esc(displayLabel);
    function paint() {
      const rows=historyFilteredRows(records,historyState);
      section.querySelector('[data-history-count]').textContent=source===null?'Not loaded':rows.length+' records';
      const empty=section.querySelector('[data-history-empty]');
      empty.hidden=rows.length>0;
      empty.textContent=source===null?'Invoice records have not loaded. Use Refresh to try again.':'No matching invoices.';
      section.querySelectorAll('[data-history-sort]').forEach(button=>{
        const key=button.dataset.historySort;
        const active=key===historyState.sort;
        button.closest('th').setAttribute('aria-sort',active?(historyState.direction==='asc'?'ascending':'descending'):'none');
        button.textContent=historyColumns.find(c=>c[0]===key)[1]+(active?(historyState.direction==='asc'?' ↑':' ↓'):'');
      });
      section.querySelector('tbody').innerHTML=rows.map(n=>{
        const row=Number(n.row),editable=Number.isInteger(row)&&row>=2&&sourceByRow.get(row)===n;
        const paid=invoiceQueueStage(n)==='paid';
        const file=n.invoice||'No invoice linked';
        const claim=n.claimId||missingClaimLabel(n);
        const values={date:esc(n.date||'Not recorded'),provider:esc(n.provider||'Not recorded'),abn:esc(invoiceAbn(n)||'Not recorded'),invoice:hyperlink(n.url,file,invoiceDisplayFilename(file,n.provider)),amount:esc(n.amount||'Not recorded'),support:esc(invoiceSupportDescription(n.support)||'Not recorded'),allocation:esc(n.allocation||'Not recorded'),claimId:hyperlink(n.claimUrl,claim),goals:esc(n.goals||'No goals recorded'),paid:'<label class="invoice-register-paid-control"><input type="checkbox" aria-label="Paid for '+esc(file)+'" '+(paid?'checked ':'')+(editable?'data-history-paid="'+row+'"':'disabled')+'></label>'+invoicePaidDateLabel(n)};
        return '<tr>'+historyColumns.map(([key,label])=>'<td data-history-column="'+key+'" data-label="'+label+'"'+(key==='support'?' title="'+esc(n.support||'Not recorded')+'"':'')+'>'+values[key]+'</td>').join('')+'</tr>';
      }).join('');
    }
    section.addEventListener('input',event=>{
      if(event.target.dataset.historyFilter!=='query')return;
      historyState.query=event.target.value;paint();section.querySelector('.table-wrap')?.scrollTo({top:0});
    });
    section.addEventListener('change',event=>{
      const key=event.target.dataset.historyFilter;
      if(key&&key!=='query'){historyState[key]=event.target.value;paint();section.querySelector('.table-wrap')?.scrollTo({top:0});}
      if(event.target.hasAttribute('data-history-paid'))setInvoicePaid(Number(event.target.dataset.historyPaid),event.target);
    });
    section.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-history-sort')){
        const key=button.dataset.historySort;
        historyState.direction=historyState.sort===key&&historyState.direction==='asc'?'desc':'asc';
        historyState.sort=key;paint();
        section.querySelector('.table-wrap')?.scrollTo({top:0});
      }
    });
    const nav=document.getElementById('finance-section-nav');
    const monthly=nav?.querySelector('a[href="#invoice-register"]');
    if(monthly&&!nav.querySelector('a[href="#invoice-history-panel"]')){
      const link=document.createElement('a');
      link.href='#invoice-history-panel';link.textContent='Invoice History';
      link.addEventListener('click',event=>{event.preventDefault();section.scrollIntoView({behavior:'smooth',block:'start'});});
      monthly.after(link);
    }
    paint();
  }

  // Monthly invoices are a glanceable list; keep optional filters separate.
  let monthlyInvoicesOpen = true;
  let monthlyFiltersOpen = false;
  function prepareMonthlyInvoiceDisclosure(register) {
    if (invoiceHistoryMode || view !== 'finances') return;
    const header=register.querySelector(':scope > .monthly-invoice-header');
    const heading=header?.querySelector('h2');
    if(!heading)return;
    const toolbar=header.querySelector(':scope > .toolbar');
    const actions=header.querySelector('.invoice-register-actions');
    let filterButton=null;
    if(toolbar&&actions){
      toolbar.classList.add('monthly-register-filters');
      toolbar.id='monthly-invoice-filters';
      header.after(toolbar);
      filterButton=document.createElement('button');
      filterButton.type='button';
      filterButton.className='monthly-filter-toggle';
      const active=[!!finQuery.trim(),financeFilter!=='all',!!finProvider,!!finAllocation,!!invoiceRegisterYear].filter(Boolean).length;
      filterButton.textContent=active?'Filters ('+active+')':'Filters';
      filterButton.setAttribute('aria-controls',toolbar.id);
      actions.prepend(filterButton);
    }
    const button=document.createElement('button');
    button.type='button';
    button.className='monthly-invoice-disclosure';
    button.textContent=heading.textContent.trim()||'Monthly Invoices';
    const controlled=[...register.querySelectorAll(':scope > .table-wrap, :scope > .empty')];
    controlled.forEach((element,index)=>{element.id='monthly-invoice-disclosure-content-'+index;});
    button.setAttribute('aria-controls',[...controlled.map(element=>element.id),...(toolbar?[toolbar.id]:[])].join(' '));
    heading.replaceChildren(button);
    function setOpen(open) {
      monthlyInvoicesOpen=open;
      register.classList.toggle('monthly-register-collapsed',!open);
      button.setAttribute('aria-expanded',String(open));
      controlled.forEach(element=>{element.hidden=!open;});
      if(toolbar)toolbar.hidden=!open||!monthlyFiltersOpen;
      if(filterButton)filterButton.setAttribute('aria-expanded',String(open&&monthlyFiltersOpen));
    }
    filterButton?.addEventListener('click',()=>{
      monthlyFiltersOpen=!monthlyFiltersOpen;
      setOpen(monthlyInvoicesOpen);
    });
    button.addEventListener('click',()=>setOpen(!monthlyInvoicesOpen));
    header.addEventListener('click',event=>{
      if(event.target.closest('button,a,input,select,label,textarea'))return;
      setOpen(!monthlyInvoicesOpen);
    });
    header.style.cursor='pointer';
    document.querySelector('#finance-section-nav a[href="#invoice-register"]')?.addEventListener('click',()=>setOpen(!monthlyInvoicesOpen));
    setOpen(monthlyInvoicesOpen);
  }
  if(typeof window.finances==='function'){
    const originalFinances=window.finances;
    window.finances=function(){
      // Match the register's labels to the queues and inline history.
      for (const column of invoiceRegisterColumns) {
        if (column[0] === 'support') column[1] = 'Support description';
        if (column[0] === 'claimId') column[1] = 'Claim ID';
      }
      if (!invoiceHistoryMode) finYear = '';
      const result=originalFinances.apply(this,arguments);
      // Use matching title case for finance navigation and section headings.
      for (const [id, label] of [['plan-expenditure','Funding Summary'], ['funding-history','Spending Overview'], ['support-needs','Estimated Needs']]) {
        const link = document.querySelector('#finance-section-nav a[href="#' + id + '"]');
        if (link) link.textContent = label;
        if (id !== 'plan-expenditure') {
          const heading = document.querySelector('#' + id + ' > h2');
          if (heading) heading.textContent = label;
        }
      }
      // Keep portal claim entry inside the shared claims card, below both queues.
      const rawClaims = document.getElementById('raw-ndis-claims');
      const queues = document.getElementById('claims-and-payments');
      if (rawClaims && queues) queues.append(rawClaims);
      document.querySelectorAll('.sheet-category-details > summary').forEach(summary => {
        summary.textContent = summary.textContent.replace(/,\s*whole plan\b/gi, '');
      });
      const register=document.getElementById('invoice-register');
      prepareFundingSummaryLayout();
      // Calendar-year invoice view keeps plan-wide funding and spending,
      // but omits the current month's figures.
      if(financeCalendarYear){
        const funding=document.getElementById('plan-expenditure');
        funding?.querySelectorAll('.sheet-month-columns').forEach(group=>group.remove());
        funding?.querySelectorAll('.sheet-category-details').forEach(detail=>{detail.open=true;});
      }
      prepareInvoiceProviderForm();
      updateInvoiceStatus();
      if(!register)return result;
      if (!invoiceHistoryMode) {
        register.querySelector('.invoice-register-actions > button[onclick="refresh()"]')?.remove();
        const historyLink = register.querySelector('.invoice-register-actions > .all-invoices-button');
        historyLink?.remove();
        document.getElementById('finance-history-nav')?.remove();
        const heading = register.querySelector(':scope > .panel-head');
        const searchRow = register.querySelector(':scope > .toolbar');
        if (heading && searchRow) {
          heading.classList.add('monthly-invoice-header');
          heading.insertBefore(searchRow, heading.querySelector('.invoice-register-actions'));
        }
      }
      register.querySelector('#fin-search')?.setAttribute('placeholder', 'name or keyword');
      prepareInvoiceSearchScope(register);
      register.querySelector('.invoice-load-summary')?.remove();
      if(queueHistorySource()===null){
        const count=register.querySelector('.invoice-register-actions .tag');
        if(count)count.textContent='Not loaded';
        const empty=register.querySelector('.empty');
        if(empty)empty.textContent='Invoice records have not loaded. Use Refresh to try again.';
      }
      addInvoiceHistoryAbn(register);
      const columns=['date','provider',...(register.classList.contains('has-invoice-abn')?['abn']:[]),'invoice','amount','support','allocation','claim','goals','paid'];
      const invoiceTable=register.querySelector('table.rows');
      if(invoiceTable){
        invoiceTable.setAttribute('role','table');
        invoiceTable.querySelectorAll('thead,tbody').forEach(group=>group.setAttribute('role','rowgroup'));
      }
      register.querySelectorAll('table.rows tr').forEach(row=>{
        row.setAttribute('role','row');
        Array.from(row.cells).forEach((cell,index)=>{
          cell.dataset.invoiceColumn=columns[index]||'';
          cell.setAttribute('role',cell.tagName==='TH'?'columnheader':'cell');
        });
      });
      register.querySelectorAll('tbody tr').forEach(row=>{
        const paid=row.querySelector('td[data-invoice-column="paid"] input[type="checkbox"]');
        if(paid&&!paid.closest('label')){
          const control=document.createElement('label');
          control.className='invoice-register-paid-control';
          paid.before(control);
          control.append(paid);
        }
        Array.from(row.cells).forEach(field=>{
          if(!field.querySelector('input'))field.title=field.textContent.trim();
        });
        const supportCell=row.querySelector('td[data-invoice-column="support"]');
        if(supportCell)supportCell.textContent=invoiceSupportDescription(supportCell.textContent);
        const cell=row.cells[register.classList.contains('has-invoice-abn')?3:2];
        if(!cell)return;
        const link=cell.querySelector('a');
        const target=link||cell;
        target.title=target.textContent.trim();
        if(link)link.classList.add('invoice-file-link');
        if(!target.querySelector('.invoice-file')){
          const label=document.createElement('span');
          label.className='invoice-file';
          while(target.firstChild)label.appendChild(target.firstChild);
          target.appendChild(label);
        }
        const fileLabel=target.querySelector('.invoice-file');
        if(fileLabel)fileLabel.textContent=invoiceDisplayFilename(target.title,row.cells[1]?.textContent);
      });
      prepareMonthlyInvoiceDisclosure(register);
      // The single register now switches between the selected month and all invoices.
      return result;
    };
  }
  // Preserve local payment feedback across the existing re-render and refresh.
  let paymentFeedback = null;
  function renderInvoicePaymentFeedback() {
    if (!paymentFeedback || !['finances','invoicehistory'].includes(view) || !data?.financeUnlocked) return;
    const host = document.getElementById(paymentFeedback.scope === 'queue' ? 'claims-and-payments' : paymentFeedback.scope === 'history' ? 'invoice-history-panel' : 'invoice-register');
    if (!host) return;
    let message = host.querySelector(':scope > .invoice-payment-feedback');
    if (!message) {
      message = document.createElement('p');
      message.className = 'invoice-payment-feedback';
      message.setAttribute('role','status');
      message.setAttribute('aria-live','polite');
      const heading = host.querySelector(':scope > .claims-and-payments-header, :scope > .panel-head');
      if (heading) heading.after(message); else host.prepend(message);
    }
    message.dataset.kind = paymentFeedback.kind;
    if (message.textContent !== paymentFeedback.message) message.textContent = paymentFeedback.message;
  }
  window.showInvoicePaymentFeedback = (message, kind, scope) => {
    paymentFeedback = {message, kind, scope};
    renderInvoicePaymentFeedback();
  };

  // Use the existing calendar records and event buttons in the narrow agenda.
  function prepareCalendarAgendaLabels() {
    // Use the existing worker palette on the whole shift, only during hover.
    const names = [...new Set([...workerNames(),'Ela','Elana','Mr Pea','Mr. Pea','Craig','Fab','Freya','Hannah','Ruby'])]
      .map(name => String(name).trim()).filter(Boolean).sort((a,b) => b.length-a.length);
    document.querySelectorAll('.calendar-shift-box').forEach(shift => {
      if (shift.dataset.workerHover === 'true') return;
      const heading = shift.querySelector('.calendar-shift-heading .calendar-event-button > span');
      if (!heading) return;
      const text = heading.textContent.trim();
      const name = names.find(worker => text.slice(0,worker.length).toLowerCase() === worker.toLowerCase() &&
        !/[\p{L}\p{N}]/u.test(text[worker.length] || ''));
      if (!name) return;
      const [colour] = workerColour(name);
      const prior = shift.style.getPropertyValue('background-color');
      const priority = shift.style.getPropertyPriority('background-color');
      shift.dataset.workerHover = 'true';
      shift.addEventListener('pointerenter',event => {
        if (event.pointerType !== 'touch') shift.style.setProperty('background-color','color-mix(in srgb,'+colour+' 22%,white)','important');
      });
      shift.addEventListener('pointerleave',() => {
        if (prior) shift.style.setProperty('background-color',prior,priority);
        else shift.style.removeProperty('background-color');
      });
    });
    // Share the note preview corner without replacing the calendar label lines.
    const noteColours = new Map();
    for (const note of (typeof noteRecords === 'function' ? noteRecords() : [])) {
      for (const label of (note.dayLabels || [])) {
        if (/^#[a-f0-9]{6}$/i.test(label.colour)) {
          noteColours.set(String(label.text).trim().toLowerCase().replace(/ day$/, ''), label.colour);
        }
      }
    }
    document.querySelectorAll('.calendar-shift-box').forEach(box => {
      if (box.querySelector('.note-preview-day-dot')) return;
      const labels = [...box.querySelectorAll(':scope > .calendar-note-box > .calendar-event-button')]
        .map(button => ({button, text: button.textContent.trim()}))
        .filter(({text}) => /^(good|better|ordinary|mediocre|worse|rough) day$|^worse mood$/i.test(text));
      if (!labels.length || typeof notePreviewDayDotMarkup !== 'function') return;
      const markerLabels = labels.map(({button,text}) => {
        const key = text.toLowerCase().replace(/ day$/, '');
        const colour = noteColours.get(key) || noteColours.get(key === 'mediocre' || key === 'worse mood' ? 'worse' : key) ||
          ({good:'#387c3b',better:'#387c3b',ordinary:'#327cb5',mediocre:'#ff8800',worse:'#ff8800','worse mood':'#ff8800',rough:'#ff0000'})[key];
        return {text,colour};
      });
      box.style.position = 'relative';
      const heading = box.querySelector('.calendar-shift-heading');
      if (heading) heading.style.paddingTop = '11px';
      box.insertAdjacentHTML('afterbegin', notePreviewDayDotMarkup(markerLabels));
    });
    document.querySelectorAll('.simple-calendar-scroll .day:not(.blank) .day-number').forEach(button => {
      if (button.querySelector('.mobile-calendar-weekday')) return;
      const day = parseInt(button.textContent, 10);
      if (!Number.isFinite(day)) return;
      const key = calendarDateKey(day);
      const date = new Date(key + 'T12:00:00Z');
      if (!Number.isFinite(date.getTime())) return;
      const label = document.createElement('span');
      label.className = 'mobile-calendar-weekday';
      label.setAttribute('aria-hidden','true');
      label.textContent = date.toLocaleDateString('en-AU',{weekday:'short',timeZone:'Australia/Melbourne'}) + ' ';
      button.prepend(label);
    });
  }
  // The calendar can retain its old title briefly after a note has been saved.
  // Remove the display marker only when the authoritative day model links a saved
  // Sheet row to that exact shift. The actual Calendar title is reconciled separately.
  const missingShiftTitle=/\bMISSING NOTES?\b/i;
  function withoutMissingShiftTitle(value){
    return String(value||'').replace(/\s*[-:!?]?\s*\bMISSING NOTES?\b\s*[!:]?\s*/gi,' ').trim();
  }
  function shiftHasSavedNote(model,shift){
    return (model.notesByEvent.get(shift)||[]).some(note=>Number.isInteger(Number(note.row))&&Number(note.row)>=2);
  }
  if(typeof window.calendarDayDisplayModel==='function'){
    const originalCalendarDayModel=window.calendarDayDisplayModel;
    window.calendarDayDisplayModel=function(day){
      const model=originalCalendarDayModel.apply(this,arguments);
      const replacements=new Map();
      for(const shift of model.shifts){
        if(missingShiftTitle.test(String(shift.title||''))&&shiftHasSavedNote(model,shift)){
          replacements.set(shift,{...shift,title:withoutMissingShiftTitle(shift.title)});
        }
      }
      if(!replacements.size)return model;
      const replace=event=>replacements.get(event)||event;
      return {...model,events:model.events.map(replace),shifts:model.shifts.map(replace),
        notesByEvent:new Map([...model.notesByEvent].map(([event,notes])=>[replace(event),notes])),
        labelsByEvent:new Map([...model.labelsByEvent].map(([event,labels])=>[replace(event),labels]))};
    };
    if(typeof window.calendarLineMarkup==='function'){
      const originalCalendarLineMarkup=window.calendarLineMarkup;
      window.calendarLineMarkup=function(line,dayNumber){
        const markup=originalCalendarLineMarkup.apply(this,arguments);
        if(!missingShiftTitle.test(String(line||'')))return markup;
        const day=(data?.calendar?.days||[]).find(d=>Number(d.number)===Number(dayNumber));
        if(!day)return markup;
        const model=originalCalendarDayModel.call(this,day);
        const meta=day.lineMetadata?.[line]||{};
        const id=String(meta.eventId||meta.id||'');
        const lineTitle=String(meta.title||String(line).split(/[·•]/)[0]);
        const shifts=model.shifts.filter(event=>id?String(event.id||'')===id:
          missingShiftTitle.test(String(event.title||''))&&calendarWorkerMatch(event.title,lineTitle));
        return shifts.length===1&&shiftHasSavedNote(model,shifts[0])?
          withoutMissingShiftTitle(markup):markup;
      };
    }
  }
  // During the initial calendar draw, never place old-month records below
  // a different selected month. The worker palette and calendar layout stay unchanged.
  function guardCalendarFirstDraw(){
    if(view!=='calendar'||yearViewActive())return;
    const grid=document.querySelector('.calendar-with-summary');
    if(!grid)return;
    const selected=document.getElementById('support-month-control')?.value;
    const label=String(data?.calendar?.month||'');
    const year=label.match(/\b\d{4}\b/)?.[0];
    const month=journalMonths.findIndex(name=>label.toLowerCase().includes(name.toLowerCase()))+1;
    const actual=year&&month?year+'-'+String(month).padStart(2,'0'):String(data?.calendar?.monthKey||'');
    const valid=/^\d{4}-(0[1-9]|1[0-2])$/;
    const mismatch=valid.test(selected||'')&&valid.test(actual)&&selected!==actual;
    grid.hidden=mismatch;
    const summary=document.querySelector('.intro > .calendar-summary');
    if(summary)summary.hidden=mismatch;
  }
  if(typeof window.loadGoogleCalendarMonth==='function'){
    const initialCalendarLoad=window.loadGoogleCalendarMonth;
    window.loadGoogleCalendarMonth=function(key){
      const selected=document.getElementById('support-month-control')?.value;
      if(!key&&/^\d{4}-(0[1-9]|1[0-2])$/.test(selected||''))key=selected;
      return initialCalendarLoad.call(this,key);
    };
  }
  if (typeof window.calendar === 'function') {
    const originalCalendar = window.calendar;
    window.calendar = function() {
      const result = originalCalendar.apply(this, arguments);
      prepareCalendarAgendaLabels();
      guardCalendarFirstDraw();
      return result;
    };
  }
  if(typeof window.supportMonthControl==='function'){
    const originalCalendarControl=window.supportMonthControl;
    window.supportMonthControl=function(){
      const result=originalCalendarControl.apply(this,arguments);
      guardCalendarFirstDraw();
      return result;
    };
  }
  // Replace only the presentation of the existing month selector. Keep its
  // selected value, disabled state, and original change handler.
  let monthStripResize;
  // Keep the original select as the source of available periods and loading.
  // The calendar can browse the full year range already accepted by its router.
  // Expand only its choices; other pages retain their recorded-month lists.
  function extendCalendarPeriods(native) {
    if(view!=='calendar')return;
    const previous=native.value;
    for(const option of Array.from(native.options)){
      const year=Number(option.value.match(/^(?:year:)?(\d{4})(?:-\d{2})?$/)?.[1]);
      if(year&&(year<2021||year>2030))option.remove();
    }
    const existing=new Set(Array.from(native.options,option=>option.value));
    const fragment=document.createDocumentFragment();
    for(let year=2021;year<=2030;year++){
      const yearValue='year:'+year;
      if(!existing.has(yearValue)){
        const option=document.createElement('option');
        option.value=yearValue;option.textContent=year+' year view';
        fragment.append(option);
      }
      for(let month=1;month<=12;month++){
        const key=year+'-'+String(month).padStart(2,'0');
        if(existing.has(key))continue;
        const option=document.createElement('option');
        option.value=key;option.textContent=journalMonths[month-1]+' '+year;
        fragment.append(option);
      }
    }
    native.append(fragment);
    if(previous)native.value=previous;
  }
  function mountMonthGrid(native) {
    const options = Array.from(native.options);
    const monthOptions = options.filter(option => /^\d{4}-(0[1-9]|1[0-2])$/.test(option.value));
    const years = [...new Set(options.flatMap(option => {
      const match = option.value.match(/^(?:year:)?(\d{4})(?:-\d{2})?$/);
      return match ? [Number(match[1])] : [];
    }))].sort((a,b) => a-b);
    if (!years.length) return false;
    const selectedYear = () => Number(native.value.match(/\d{4}/)?.[0]) || Number(melbourneToday().slice(0,4));
    let year = years.includes(selectedYear()) ? selectedYear() : years[years.length-1];
    const row = document.createElement('div');
    row.id = native.id;
    row.className = native.className + ' month-scroll-control month-grid-control';
    row.style.setProperty('display','flex','important');
    row.style.setProperty('align-items','center','important');
    row.setAttribute('role','group');
    row.setAttribute('aria-label',native.getAttribute('aria-label') || 'Select month');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'month-grid-trigger';
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.setAttribute('aria-expanded','false');
    trigger.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;height:100%;min-width:0;padding:0 10px;border:0;border-radius:5px;background:var(--unified-accent,#16777e);color:white;font-size:16px;font-weight:700;cursor:pointer';
    const panel = document.createElement('div');
    panel.setAttribute('popover','auto');
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-label','Choose month or year');
    panel.style.cssText = 'position:fixed;inset:auto;margin:0;box-sizing:border-box;width:min(310px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:14px;background:#fff;color:#245263;border:1px solid #b9d0da;border-radius:10px;box-shadow:0 8px 24px #183e5226;z-index:1000';
    if (typeof panel.showPopover !== 'function') return false;
    const makeButton = (text, label, callback) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.setAttribute('aria-label',label);
      button.style.cssText = 'min-height:38px;padding:7px 6px;border:1px solid transparent;border-radius:5px;background:transparent;color:#245263;font:inherit;font-weight:600;cursor:pointer';
      button.addEventListener('click',callback);
      return button;
    };
    function select(option) {
      if (!option || native.disabled || option.disabled) return;
      panel.hidePopover();
      if (native.value === option.value) return;
      native.value = option.value;
      native.dispatchEvent(new Event('change',{bubbles:true}));
    }
    function draw() {
      panel.replaceChildren();
      const header = document.createElement('div');
      header.style.cssText = 'display:grid;grid-template-columns:40px 1fr 40px;align-items:center;text-align:center;margin-bottom:8px;font-size:20px';
      const index = years.indexOf(year);
      const prev = makeButton('‹','Previous year',() => { year = years[index-1]; draw(); });
      const next = makeButton('›','Next year',() => { year = years[index+1]; draw(); });
      prev.disabled = index <= 0;
      next.disabled = index >= years.length-1;
      let heading;
      if(view==='calendar'){
        heading=document.createElement('select');
        heading.setAttribute('aria-label','Choose calendar year');
        heading.style.cssText='min-width:0;width:100%;text-align:center;font:inherit;font-weight:700;color:#245263;background:#fff;border:1px solid #b9d0da;border-radius:5px;padding:5px';
        for(const value of years){
          const choice=document.createElement('option');choice.value=String(value);choice.textContent=String(value);heading.append(choice);
        }
        heading.value=String(year);
        heading.addEventListener('change',()=>{year=Number(heading.value);draw();});
      }else{
        heading=document.createElement('strong');
        heading.textContent=year;
      }
      header.append(prev,heading,next);
      panel.append(header);
      const grid = document.createElement('div');
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px';
      for (let month=1;month<=12;month++) {
        const key = year+'-'+String(month).padStart(2,'0');
        const option = monthOptions.find(item => item.value === key);
        const date = new Date(Date.UTC(year,month-1,1));
        const short = date.toLocaleDateString('en-AU',{month:'short',timeZone:'UTC'});
        const long = date.toLocaleDateString('en-AU',{month:'long',year:'numeric',timeZone:'UTC'});
        const button = makeButton(short,long,() => select(option));
        button.disabled = !option || native.disabled || option.disabled;
        button.setAttribute('aria-pressed',String(key===native.value));
        if (key===native.value) { button.style.background='#16777e'; button.style.color='white'; }
        if (button.disabled) { button.style.opacity='.35'; button.style.cursor='default'; }
        grid.append(button);
      }
      panel.append(grid);
      const extras = options.filter(option => option.value === 'year:'+year || option.value === 'all');
      if (extras.length) {
        const footer = document.createElement('div');
        footer.style.cssText = 'display:flex;gap:6px;border-top:1px solid #dce6e9;padding-top:8px;margin-top:10px';
        extras.forEach(option => {
          const button = makeButton(option.value==='all'?'All months':'View '+year,option.textContent,() => select(option));
          button.style.flex='1';
          button.disabled = native.disabled || option.disabled;
          button.setAttribute('aria-pressed',String(option.value===native.value));
          if (option.value===native.value) { button.style.background='#16777e'; button.style.color='white'; }
          footer.append(button);
        });
        panel.append(footer);
      }
    }
    function sync() {
      trigger.replaceChildren();
      const label = document.createElement('span');
      label.textContent = native.selectedOptions[0]?.textContent || 'Select month';
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden','true');
      icon.textContent = '▾';
      trigger.append(label,icon);
      trigger.disabled = native.disabled;
      if (native.disabled && panel.matches(':popover-open')) panel.hidePopover();
    }
    trigger.addEventListener('click',() => {
      if (native.disabled) return;
      if (panel.matches(':popover-open')) { panel.hidePopover(); return; }
      year = years.includes(selectedYear()) ? selectedYear() : years[years.length-1];
      draw();
      const rect = trigger.getBoundingClientRect();
      panel.style.left = Math.max(12,Math.min(rect.left,window.innerWidth-Math.min(310,window.innerWidth-24)-12))+'px';
      panel.style.top = '12px';
      panel.showPopover();
      const height = panel.getBoundingClientRect().height;
      panel.style.top = Math.max(12,Math.min(rect.bottom+6,window.innerHeight-height-12))+'px';
    });
    panel.addEventListener('toggle',() => trigger.setAttribute('aria-expanded',String(panel.matches(':popover-open'))));
    Object.defineProperties(row,{
      value:{get:()=>native.value,set:value=>{native.value=value;sync();}},
      disabled:{get:()=>native.disabled,set:value=>{native.disabled=Boolean(value);sync();}}
    });
    native.removeAttribute('id');
    native.hidden=true;
    native.style.setProperty('display','none','important');
    native.replaceWith(row);
    row.append(native,trigger,panel);
    const title = document.getElementById('title');
    if (title) title.after(row);
    sync();
    return true;
  }
  // Finances uses a compact horizontal period selector, rather than the
  // scrolling strip or month-grid popover used on other pages.
  function mountFinanceMonthControl(native) {
    const months=Array.from(native.options).filter(option=>/^\d{4}-(0[1-9]|1[0-2])$/.test(option.value)&&!option.disabled).sort((a,b)=>a.value.localeCompare(b.value));
    if(!months.length)return false;
    const row=document.createElement('div');
    row.id=native.id;
    row.className=native.className+' month-scroll-control finance-period-control';
    row.setAttribute('role','group');
    row.setAttribute('aria-label','Financial month');
    row.style.cssText='display:flex!important;flex-wrap:nowrap;align-items:center;gap:0!important;width:min(285px,100%)!important;max-width:100%!important;height:44px!important;min-height:44px!important;padding:0!important;background:#fff!important;border:1px solid #91a8bc!important;border-radius:7px;overflow:visible';
    const makeArrow=(direction,label,symbol)=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='finance-period-arrow';
      button.setAttribute('aria-label',label);
      button.title=label;
      button.textContent=symbol;
      button.style.cssText='display:grid;place-items:center;flex:0 0 42px;width:42px;height:42px;min-height:42px;border:0;background:#e6eef6;color:#304e78;font:600 24px/1 Arial,sans-serif;padding:0;cursor:pointer;box-shadow:none;border-radius:'+(direction<0?'6px 0 0 6px':'0 6px 6px 0');
      button.addEventListener('click',()=>{
        if(native.disabled)return;
        const index=months.findIndex(option=>option.value===native.value),candidate=months[index+direction];
        if(index<0||!candidate)return;
        native.value=candidate.value;
        sync();
        native.dispatchEvent(new Event('change',{bubbles:true}));
      });
      return button;
    };
    const prev=makeArrow(-1,'Previous month','‹'),next=makeArrow(1,'Next month','›');
    function sync(){
      const index=months.findIndex(option=>option.value===native.value);
      prev.disabled=native.disabled||index<=0;
      next.disabled=native.disabled||index<0||index>=months.length-1;
      for(const arrow of [prev,next]){arrow.style.opacity=arrow.disabled?'.4':'1';arrow.style.cursor=arrow.disabled?'default':'pointer';}
    }
    Object.defineProperties(row,{
      value:{get:()=>native.value,set:value=>{native.value=value;sync();}},
      disabled:{get:()=>native.disabled,set:value=>{native.disabled=Boolean(value);sync();}}
    });
    native.removeAttribute('id');
    native.className='finance-period-select';
    native.setAttribute('aria-label','Choose financial month');
    native.style.cssText='display:block!important;flex:1 1 0;width:100%!important;min-width:0!important;min-height:42px!important;height:42px!important;margin:0!important;padding:0 10px!important;border:0!important;border-radius:0!important;background:#fff!important;color:#304e78!important;font:650 16px Arial,sans-serif!important;text-align:center;appearance:auto!important;box-shadow:none!important;cursor:pointer';
    native.addEventListener('change',sync);
    native.replaceWith(row);
    row.append(prev,native,next);
    const title=document.getElementById('title');
    if(title)title.after(row);
    sync();
    return true;
  }
  function mountMonthScroll() {
    const native = document.getElementById('support-month-control');
    if (!native || native.tagName !== 'SELECT') return;
    extendCalendarPeriods(native);
    if(view==='finances'){
      const years=[...new Set(Array.from(native.options,option=>option.value).filter(value=>/^\d{4}-(0[1-9]|1[0-2])$/.test(value)).map(value=>value.slice(0,4)))];
      for(const year of years){const option=document.createElement('option');option.value='year:'+year;option.textContent='View '+year;native.append(option);}
      if(financeCalendarYear){if(years.includes(financeCalendarYear))native.value='year:'+financeCalendarYear;else financeCalendarYear='';}
    }
    if (['calendar','notes','support','finances'].includes(view) && mountMonthGrid(native)) return;
    const options = Array.from(native.options);
    if (!options.length) return;
    const row = document.createElement('div');
    row.id = native.id;
    row.className = native.className + ' month-scroll-control';
    row.setAttribute('role','group');
    row.setAttribute('aria-label',native.getAttribute('aria-label') || 'Select month');
    const makeArrow = (direction,label,symbol) => {
      const arrow = document.createElement('button');
      arrow.type = 'button';
      arrow.className = 'month-scroll-arrow';
      arrow.setAttribute('aria-label',label);
      arrow.textContent = symbol;
      arrow.addEventListener('click',() => {
        if (native.disabled) return;
        const index = options.findIndex(option=>option.value===native.value);
        const candidate = options[index+direction];
        if (candidate && !candidate.disabled) {
          native.value = candidate.value;
          native.dispatchEvent(new Event('change',{bubbles:true}));
        }
      });
      return arrow;
    };
    const strip = document.createElement('div');
    strip.className = 'month-scroll-strip';
    strip.dataset.monthStrip = 'true';
    const buttons = options.map(option => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'month-scroll-option';
      button.dataset.monthValue = option.value;
      button.setAttribute('aria-label',option.textContent);
      button.setAttribute('aria-pressed',String(option.value === native.value));
      button.title = option.textContent;
      button.textContent = option.textContent;
      button.disabled = native.disabled || option.disabled;
      button.addEventListener('click',() => {
        if (native.disabled || option.disabled || native.value===option.value) return;
        native.value = option.value;
        native.dispatchEvent(new Event('change',{bubbles:true}));
      });
      strip.append(button);
      return button;
    });
    const prev = makeArrow(-1,'Scroll up through months','⌃');
    const next = makeArrow(1,'Scroll down through months','⌄');
    // Existing calendar guards read the id's value. Expose the same live
    // value without changing the option list or selection logic.
    Object.defineProperties(row,{
      value:{get:()=>native.value,set:value=>{native.value=value;buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.monthValue===native.value)));}},
      disabled:{get:()=>native.disabled,set:value=>{native.disabled=Boolean(value);buttons.forEach((button,index)=>button.disabled=native.disabled||options[index].disabled);}}
    });
    native.removeAttribute('id');
    native.hidden = true;
    native.style.setProperty('display','none','important');
    native.replaceWith(row);
    row.append(native,prev,strip,next);
    const title = document.getElementById('title');
    if (title) title.after(row);
    const updateArrows = () => {
      prev.disabled = native.disabled || strip.scrollTop <= 1;
      next.disabled = native.disabled || strip.scrollTop + strip.clientHeight >= strip.scrollHeight - 1;
    };
    let settleTimer;
    strip.addEventListener('scroll',() => {
      updateArrows();
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        if (!row.isConnected || native.disabled || !strip.clientHeight) return;
        const index = Math.max(0,Math.min(options.length-1,Math.round(strip.scrollTop/strip.clientHeight)));
        const candidate = options[index];
        if (candidate && !candidate.disabled && candidate.value!==native.value) {
          native.value = candidate.value;
          native.dispatchEvent(new Event('change',{bubbles:true}));
        }
      },180);
    },{passive:true});
    requestAnimationFrame(() => {
      if (!row.isConnected) return;
      const active = buttons.find(button=>button.dataset.monthValue===native.value);
      if (active) strip.scrollTop = Math.max(0,strip.scrollTop + active.getBoundingClientRect().top - strip.getBoundingClientRect().top - (strip.clientHeight-active.offsetHeight)/2);
      updateArrows();
    });
    if (typeof ResizeObserver === 'function') {
      monthStripResize = new ResizeObserver(updateArrows);
      monthStripResize.observe(strip);
    }
  }
  if (typeof window.supportMonthControl === 'function') {
    const originalScrollingMonthControl = window.supportMonthControl;
    window.supportMonthControl = function() {
      monthStripResize?.disconnect();
      const result = originalScrollingMonthControl.apply(this,arguments);
      mountMonthScroll();
      return result;
    };
    mountMonthScroll();
  }
  // A small status near the page title exposes refresh failures and cache age.
  function syncPageStatus() {
    const connection = document.getElementById('connection');
    const refresh = document.getElementById('refresh');
    if (!connection || !refresh) return;
    // Keep the original button in the top header across all view renders.
    const headerActions = connection.parentElement;
    if (refresh.parentElement !== headerActions) headerActions.append(refresh);
    connection.setAttribute('role','status');
    connection.setAttribute('aria-live','polite');
    let status = document.getElementById('page-sync-status');
    if (view === 'submit') { status?.remove(); return; }
    if (!status) {
      status = document.createElement('span');
      status.id = 'page-sync-status';
      status.className = 'page-sync-status';
      connection.parentElement.append(status);
    }
    const connectedText = connection.textContent || '';
    const failed = /failed|retrying|could not|connection required/i.test(connectedText);
    const busy = fullDataLoading || journalLoading || /loading|refreshing|connecting/i.test(refresh.textContent);
    const loaded = new Date(monthSourceData?.loadedAt || data?.loadedAt || '');
    const stamp = Number.isFinite(loaded.getTime()) ? loaded.toLocaleString('en-AU',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Australia/Melbourne'}) : '';
    const message = exampleMode ? '' : busy ? 'Refreshing records' : failed ? 'Refresh to retry' : stamp ? 'Updated ' + stamp : '';
    status.hidden = !message;
    status.dataset.kind = failed ? 'error' : busy ? 'pending' : 'ready';
    if (status.textContent !== message) status.textContent = message;
  }
  // Some original view functions move Refresh into their page-specific toolbar.
  // Restore its header placement after those synchronous renders, without
  // replacing the button or its existing click, loading and finance handlers.
  const intro = document.querySelector('#app-main > .intro');
  if (intro) new MutationObserver(() => {
    const refresh = document.getElementById('refresh');
    const connection = document.getElementById('connection');
    if (refresh && connection && refresh.parentElement !== connection.parentElement) syncPageStatus();
  }).observe(intro,{childList:true,subtree:true});
  const statusObserver = new MutationObserver(syncPageStatus);
  for (const id of ['refresh','connection','support-load-status']) {
    const el = document.getElementById(id);
    if (el) statusObserver.observe(el,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['disabled','hidden']});
  }
  // Refresh the notice after history or routing replaces the finance markup.
  if (typeof window.render === 'function') {
    const originalRender = window.render;
    window.render = function() {
      const result = originalRender.apply(this, arguments);
      updateInvoiceStatus();
      if (!['finances','invoicehistory'].includes(view)) paymentFeedback = null;
      renderInvoicePaymentFeedback();
      syncPageStatus();
      return result;
    };
  }
  // Keep year calendar month boundaries light and open notes without leaving the year.
  const yearCalendarHost = document.getElementById('content');
  if (yearCalendarHost) {
    let noteRequest = 0;
    function prepareYearCalendarDays() {
      for (const card of yearCalendarHost.querySelectorAll('.year-calendar-grid .year-month-card')) {
        card.style.setProperty('border','1px solid #cbd2d5','important');
        card.style.setProperty('box-sizing','border-box');
        const month = card.dataset.month;
        if (!/^\d{4}-\d{2}$/.test(month || '')) continue;
        for (const cell of card.querySelectorAll('.year-calendar-day:not(.adjacent-month)')) {
          if (cell.dataset.yearNoteDate) continue;
          const day = Number(cell.querySelector('.year-date-number')?.textContent);
          if (!Number.isInteger(day) || day < 1 || day > 31) continue;
          cell.dataset.yearNoteDate = month+'-'+String(day).padStart(2,'0');
          cell.tabIndex = 0;
          cell.setAttribute('role','button');
          cell.style.cursor = 'pointer';
          cell.addEventListener('pointerenter',()=>{cell.style.backgroundColor='#edf4f5';});
          cell.addEventListener('pointerleave',()=>{cell.style.removeProperty('background-color');});
        }
      }
    }
    function monthKey(calendar) {
      if (/^\d{4}-\d{2}$/.test(calendar?.monthKey || '')) return calendar.monthKey;
      const label = String(calendar?.month || '');
      const year = label.match(/\b\d{4}\b/)?.[0];
      const month = journalMonths.findIndex(name=>label.toLowerCase().includes(name.toLowerCase()))+1;
      return year && month ? year+'-'+String(month).padStart(2,'0') : '';
    }
    // Use the selected month's response, not the currently open month.
    function yearDayEventMarkup(calendar,date,day,notes,noteDetails) {
      const events=[],seenIds=new Map();
      const ids=event=>[event.id,event.eventId,event.googleEventId].filter(value=>value!=null&&String(value).trim()).map(String);
      const titleOf=event=>String(event.title||event.worker||'Untitled event').trim();
      const typeOf=event=>String(event.type||'').trim();
      const timeOf=event=>event.allDay?'All day':String(event.time||'').trim();
      const normal=value=>String(value||'').replace(/\bMISSING NOTES?!?\b/gi,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
      const statusKind=event=>{
        const value=typeOf(event)+' '+titleOf(event);
        if(/\b(?:cancelled|canceled|cancellation)\b|\bdid not happen\b/i.test(value))return 'cancelled';
        if(/\bmissed\b/i.test(value))return 'missed';
        if(/\baway\b/i.test(value))return 'away';
        return '';
      };
      const dateOf=value=>String(value||'').match(/^\d{4}-\d{2}-\d{2}/)?.[0]||'';
      const clock=event=>{
        const time=timeOf(event);
        if(event.allDay||/^all day$/i.test(time))return -1;
        const match=time.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
        if(!match)return null;
        let hour=Number(match[1]);if(match[3])hour=hour%12+(/pm/i.test(match[3])?12:0);
        return hour*60+Number(match[2]);
      };
      const isShift=event=>{
        const type=typeOf(event);
        if(statusKind(event)||/appointment|activity|outing|other activit/i.test(type)||calendarAppointmentFunding(type,titleOf(event)))return false;
        if(event.isShift===false)return false;
        return event.isShift===true||/regular|support|additional|changed|shift/i.test(type)||notes.some(note=>calendarWorkerMatch(note.worker,titleOf(event)));
      };
      const titleKey=event=>{
        let title=normal(titleOf(event)).replace(/\b(?:away|cancelled|canceled|missed)\b$/,'').trim();
        if(/^rebecca(?: psychology)?$/.test(title))title='rebecca';
        return isShift(event)?calendarWorkerKey(title):title;
      };
      const sameTitle=(a,b)=>statusKind(a)===statusKind(b)&&(titleKey(a)===titleKey(b)||(isShift(a)&&isShift(b)&&calendarWorkerMatch(titleOf(a),titleOf(b))));
      const duration=event=>Number.isFinite(Number(event.hours))&&Number(event.hours)>0?Number(event.hours):null;
      const sameOccurrence=(a,b)=>{
        if(!sameTitle(a,b)||clock(a)===null||clock(a)!==clock(b))return false;
        const x=duration(a),y=duration(b);
        return isShift(a)&&isShift(b)&&x!==null&&y!==null&&Math.abs(x-y)<0.05;
      };
      const mergeEvent=(index,event)=>{
        const prior=events[index];
        const richer=String(event.description||event.details||'').trim().length>String(prior.description||prior.details||'').trim().length?event:prior;
        const other=richer===event?prior:event;
        events[index]={...other,...richer};
        for(const id of [...ids(prior),...ids(event)])seenIds.set(id,index);
      };
      const addEvent=event=>{
        const byId=ids(event).map(id=>seenIds.get(id)).find(index=>index!==undefined);
        const byShift=events.findIndex(prior=>sameOccurrence(prior,event));
        if(byId!==undefined||byShift>=0){mergeEvent(byId??byShift,event);return;}
        const index=events.length;
        events.push(event);
        for(const id of ids(event))seenIds.set(id,index);
      };
      for(const event of Array.isArray(calendar.events)?calendar.events:[]){
        const from=dateOf(event.day),until=dateOf(event.until)||from;
        if(from&&date>=from&&date<=until)addEvent(event);
      }
      const noteLabels=new Set((day.supportLabels||[]).map(value=>String(value).trim()));
      for(const raw of [...new Set((day.lines||[]).map(value=>String(value).trim()).filter(Boolean))]){
        const meta=day.lineMetadata?.[raw]||{};
        const type=typeOf(meta);
        if(!ids(meta).length&&!meta.isShift&&(noteLabels.has(raw)||(!/appointment|activity|outing|shift|away|cancel|missed/i.test(type)&&(/^(?:good|better|ordinary|mediocre|worse|rough) day$/i.test(raw)||/\b(?:pain|swallowing risk|worse fatigue|increased fatigue)\b/i.test(raw)))))continue;
        const parts=raw.split(/\s*[·•]\s*/);
        const title=String(meta.title||parts[0]).trim(),time=String(meta.time||parts.slice(1).join(' · ')).trim();
        const candidate={...meta,title,time,day:date,type:type||'Event',allDay:meta.allDay===true||/^all day$/i.test(time)};
        if(ids(candidate).some(id=>seenIds.has(id)))continue;
        // A calendar day line is a summary of a real event, even when its
        // metadata ID or time formatting differs between the two sources.
        const represented=events.some(event=>{
          if(!sameTitle(event,candidate))return false;
          const a=clock(event),b=clock(candidate);
          return a===null||b===null||a===b;
        });
        if(!represented)addEvent(candidate);
      }
      events.sort((a,b)=>(statusKind(a)?-2:clock(a)??1440)-(statusKind(b)?-2:clock(b)??1440));
      const attached=new Map(events.map(event=>[event,[]])),unmatched=[];
      for(const note of notes){
        const possible=events.filter(event=>isShift(event)&&calendarWorkerMatch(note.worker,titleOf(event)));
        const durationMatches=possible.filter(event=>duration(event)!==null&&Number.isFinite(Number(note.hours))&&Math.abs(duration(event)-Number(note.hours))<0.05);
        const owner=possible.length===1?possible[0]:durationMatches.length===1?durationMatches[0]:null;
        if(owner)attached.get(owner).push(note);else unmatched.push(note);
      }
      const cards=events.map(event=>{
        const title=titleOf(event),type=typeOf(event)||'Event';
        const funding=calendarAppointmentFunding(type,title);
        const kind=statusKind(event)||funding||(/activity|outing/i.test(type)?(String(event.support||'').toLowerCase()==='supported'?'supported-activity':'other-activity'):'shift');
        const time=timeOf(event),hours=duration(event)?duration(event)+' '+(duration(event)===1?'hour':'hours'):'';
        const period=event.until&&event.until!==event.day?calendarAwayDateRange(event):'';
        const details=noteDetails(attached.get(event),String(event.description||event.details||'').trim());
        return '<article class="calendar-event-detail-card calendar-detail-'+kind+'"><h4 class="calendar-event-detail-heading">'+esc(title)+'</h4><p class="calendar-event-detail-meta">'+esc([type,time,hours,period].filter(Boolean).join(' · '))+'</p>'+details+'</article>';
      }).join('');
      const remaining=unmatched.map(note=>'<article class="calendar-event-detail-card calendar-detail-shift"><h4 class="calendar-event-detail-heading">'+esc(note.worker||'Support note')+'</h4><p class="calendar-event-detail-meta">Shift note'+(note.hours!=null&&note.hours!==''?' · '+esc(note.hours)+' hours':'')+'</p>'+noteDetails([note],'')+'</article>').join('');
      return '<section class="calendar-event-details-panel" style="margin-top:16px"><h3>Events ('+events.length+')</h3>'+(cards||'<p>No events recorded for this date.</p>')+'</section>'+
        (remaining?'<section class="calendar-event-details-panel" style="margin-top:16px"><h3>Other shift notes ('+unmatched.length+')</h3>'+remaining+'</section>':!notes.length?'<p>'+ (date>melbourneToday()?'No shift notes recorded for this future date.':'No shift notes recorded for this date.')+'</p>':'');
    }
    function showYearDayNotes(date) {
      const request = ++noteRequest;
      const key = date.slice(0,7);
      let dialog = document.getElementById('year-calendar-note-detail');
      if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.id = 'year-calendar-note-detail';
        dialog.style.cssText = 'box-sizing:border-box;width:min(660px,94vw);max-height:85vh;overflow:auto;border:1px solid #cbd2d5;border-radius:10px;background:white;color:#234e52;padding:18px';
        dialog.addEventListener('close',()=>{noteRequest++;});
        dialog.addEventListener('click',event=>{
          if(event.target!==dialog)return;
          const bounds=dialog.getBoundingClientRect();
          if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)dialog.close();
        });
        document.body.append(dialog);
      }
      const title = new Date(date+'T12:00:00Z').toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
      dialog.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><h2 style="margin:0">'+esc(title)+'</h2><button class="textbutton" type="button">Close</button></div><div class="year-day-note-results" aria-live="polite"></div>';
      dialog.querySelector('button').addEventListener('click',()=>dialog.close());
      const result = dialog.querySelector('.year-day-note-results');
      function message(text) { if (request===noteRequest && dialog.open) result.textContent=text; }
      function display(calendar,extraNotes=[],checked=false) {
        if (request!==noteRequest || !dialog.open) return;
        if (monthKey(calendar)!==key) {message('Events and shift notes could not be loaded for this month.');return;}
        const dateOf=note=>{
          for(const value of [note.dateKey,note.day,note.date]){
            const raw=String(value??'').trim();
            const iso=raw.match(/^\d{4}-\d{2}-\d{2}/);
            if(iso)return iso[0];
            const local=raw.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/);
            if(local)return local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0');
            const named=raw.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/);
            if(named){const month=journalMonths.findIndex(name=>name.slice(0,3).toLowerCase()===named[2].slice(0,3).toLowerCase())+1;if(month)return named[3]+'-'+String(month).padStart(2,'0')+'-'+named[1].padStart(2,'0');}
          }
          return '';
        };
        const textOf=note=>[note.text,note.detail].map(value=>String(value??'').trim()).find(Boolean)||'';
        const rowOf=note=>note.row!=null&&String(note.row).trim()!==''?String(note.row):'';
        const signature=note=>[note.worker,note.hours,note.text].map(value=>String(value??'').trim()).join('|');
        const byRow=new Map(),unidentified=new Map();
        for(const source of [calendar.supportNotes,calendar.notes,data?.notes,monthSourceData?.notes,extraNotes]){
          if(!Array.isArray(source))continue;
          for(const note of source){
            if(dateOf(note)!==date)continue;
            const row=rowOf(note),previous=row?byRow.get(row):undefined;
            const text=String(note.text??'').trim()||previous?.text||textOf(note);
            if(!text)continue;
            const merged={...previous,...note,text};
            if(row)byRow.set(row,merged);else unidentified.set(signature(merged),merged);
          }
        }
        const identified=[...byRow.values()],signatures=new Set(identified.map(signature));
        const notes=[...identified,...[...unidentified.values()].filter(note=>!signatures.has(signature(note)))];
        const day=(calendar.days||[]).find(item=>Number(item.number)===Number(date.slice(8)))||{};
        const noteDetails=(linked,description)=>{
          const labels=[...new Set(linked.flatMap(note=>{
            const values=note.wellbeing||note;
            const matching=(day.supportLabels||[]).filter(label=>{
              const sources=day.supportLabelSources?.[label]||[];
              return sources.length?sources.some(source=>source.row!=null?String(source.row)===String(note.row):calendarWorkerMatch(source.worker,note.worker)):notes.length===1;
            });
            if(['mood','swallowing','anxiety','energy','cognition','pain'].every(key=>String(values[key]??'').trim().toLowerCase()==='usual')&&!matching.some(label=>/^ordinary day$/i.test(label)))matching.unshift('Ordinary day');
            return matching;
          }))];
          const labelMarkup=labels.map(label=>{
            const colour=String(day.lineStyles?.[label]?.color||'');
            const fallback=/ordinary day/i.test(label)?'#347fba':/rough day|pain|swallowing risk/i.test(label)?'#d32f2f':/mediocre|worse/i.test(label)?'#ff8800':/good day|better day/i.test(label)?'#387c3b':'#133f52';
            return '<p class="calendar-shift-wellbeing-label" style="--calendar-label-color:'+(/^#[a-f0-9]{6}$/i.test(colour)?colour:fallback)+';--calendar-label-style:solid">'+esc(label)+'</p>';
          }).join('');
          const text=calendarDetailTextBlocks(description,linked.map(note=>({...note,text:note.text||note.detail||''})),labels).map(value=>'<p class="calendar-detail-note-text">'+esc(value)+'</p>').join('');
          return labelMarkup||text?'<div class="calendar-event-note calendar-detail-notes"><h5>Details and notes</h5>'+labelMarkup+text+'</div>':'';
        };
        result.innerHTML = yearDayEventMarkup(calendar,date,day,notes,noteDetails);
        // If the calendar copy lacks notes or references an absent row, check
        // the existing month-specific shift notes source without editing records.
        const expectedRows=new Set(Object.values(day.supportLabelSources||{}).flatMap(sources=>Array.isArray(sources)?sources:[]).map(rowOf).filter(Boolean));
        const missingRows=[...expectedRows].some(row=>!byRow.has(row));
        if(date<=melbourneToday()&&!checked&&(!notes.length||missingRows)){
          const run=window.google?.script?.run;
          if(run&&!exampleMode){
            result.insertAdjacentHTML('beforeend','<p class="muted">Checking saved shift notes…</p>');
            const failed=()=>{if(request===noteRequest&&dialog.open){result.lastElementChild?.remove();result.insertAdjacentHTML('beforeend','<p class="muted">Additional shift notes could not be checked. Please try again.</p>');}};
            run.withSuccessHandler(month=>Array.isArray(month?.notes)?display(calendar,month.notes,true):failed())
              .withFailureHandler(failed).SUPPORT_APP_data('',key);
          }
        }else if(checked&&missingRows){
          result.insertAdjacentHTML('beforeend','<p class="muted">Some recorded shift note details are unavailable.</p>');
        }
      }
      if (!dialog.open) dialog.showModal();
      if (monthKey(data?.calendar)===key && (exampleMode?Array.isArray(data.calendar.days):Array.isArray(data.calendar.events)&&Array.isArray(data.calendar.supportNotes))) {display(data.calendar);return;}
      if (exampleMode) {message('No example events or shift notes recorded for this date.');return;}
      const run = window.google?.script?.run;
      if (!run) {message('Events and shift notes could not be loaded. Check the connection.');return;}
      message('Loading events and shift notes…');
      run.withSuccessHandler(display).withFailureHandler(()=>message('Events and shift notes could not be loaded. Please try again.')).SUPPORT_APP_calendarMonth(key);
    }
    yearCalendarHost.addEventListener('click',event=>{
      const cell = event.target.closest('[data-year-note-date]');
      if (cell) showYearDayNotes(cell.dataset.yearNoteDate);
    });
    yearCalendarHost.addEventListener('keydown',event=>{
      const cell = event.target.closest('[data-year-note-date]');
      if (cell && (event.key==='Enter' || event.key===' ')) {
        event.preventDefault();
        showYearDayNotes(cell.dataset.yearNoteDate);
      }
    });
    new MutationObserver(prepareYearCalendarDays).observe(yearCalendarHost,{childList:true,subtree:true});
    prepareYearCalendarDays();
  }
  // Fill each month-row tracker cell vertically by its marked day count.
  const trackerHost=document.getElementById('content');
  if(trackerHost){
    function formatYearlyTrackerFill(){
      for(const row of trackerHost.querySelectorAll('.year-tracker-table tbody tr')){
        const month=row.querySelector('.year-tracker-month')?.getAttribute('onclick')?.match(/(\d{4})-(\d{2})/);
        if(!month)continue;
        const days=new Date(Date.UTC(Number(month[1]),Number(month[2]),0)).getUTCDate();
        for(const cell of row.querySelectorAll('td.year-tracker-marked')){
          const count=Number(cell.textContent.trim());
          if(!Number.isFinite(count)||count<=0)continue;
          const fill=Math.min(100,Math.max(0,count/days*100));
          cell.style.setProperty('background','linear-gradient(to top, color-mix(in srgb, var(--year-tracker-colour) 75%, white) 0%, color-mix(in srgb, var(--year-tracker-colour) 75%, white) '+fill+'%, #f6f8fb '+fill+'%, #f6f8fb 100%)','important');
        }
      }
    }
    const trackerFillObserver=new MutationObserver(formatYearlyTrackerFill);
    trackerFillObserver.observe(trackerHost,{childList:true,subtree:true});
    formatYearlyTrackerFill();
  }
  // Use the monthly funding disclosure layout for the yearly figures.
  const yearlyFundingHeader=document.getElementById('support-funding-header');
  if(yearlyFundingHeader){
    const openCategories=new Map();
    function formatYearlyFunding(){
      const panel=yearlyFundingHeader.querySelector('.year-funding-summary');
      if(!panel)return;
      panel.classList.add('funding-awareness');
      const heading=panel.querySelector(':scope > h2');
      if(heading){
        const head=document.createElement('div');head.className='panel-head';
        const title=document.createElement('div');head.append(title);
        heading.before(head);title.append(heading);
      }
      const stats=panel.querySelector('.year-funding-stats');
      if(!stats)return;
      stats.classList.add('awareness-cards','monthly-only');
      for(const card of stats.querySelectorAll(':scope > div.year-stat')){
        const label=card.querySelector(':scope > span'),percent=card.querySelector(':scope > strong'),track=card.querySelector(':scope > .year-funding-track'),reported=card.querySelector(':scope > small');
        if(!label||!percent||!track||!reported)continue;
        const category=label.textContent.trim();
        const details=document.createElement('details');details.className='year-stat awareness-card funding-category';
        const summary=document.createElement('summary');summary.className='funding-card-title';
        const title=document.createElement('h3');title.textContent=category;
        const value=document.createElement('span');value.textContent=percent.textContent;
        const progress=document.createElement('div');progress.className='monthly-funding-progress';
        track.classList.add('monthly-funding-track');
        if(track.classList.contains('year-funding-over'))track.classList.add('monthly-funding-over');
        progress.append(track);summary.append(title,value,progress);
        details.append(summary,reported);
        details.open=openCategories.get(category)===true;
        details.addEventListener('toggle',()=>openCategories.set(category,details.open));
        card.replaceWith(details);
      }
    }
    const yearFundingObserver=new MutationObserver(formatYearlyFunding);
    yearFundingObserver.observe(yearlyFundingHeader,{childList:true,subtree:true});
    formatYearlyFunding();
  }
  if (view === 'invoicehistory') window.go('invoicehistory');
  syncPageStatus();
  if (view === 'calendar') prepareCalendarAgendaLabels();
  // Remove only the initial placeholder. Real page headings still come from
  // the existing router, and the connection message remains unchanged.
  const title=document.getElementById('title');
  if(title?.textContent.trim()==='Your day, at a glance.')title.textContent='';
  // The offline app may initialise before this enhancement script is loaded.
  if (typeof exampleMode !== 'undefined' && exampleMode && data?.journal && data.journal.monthKey !== journalMonthKey) {
    window.loadAppMonth(journalMonthKey);
  }
})();




/* Local PDF record reports. Never request or transmit records during export. */
(function attachRecordPdfExport(){
  const list=value=>Array.isArray(value)?value:[];
  const string=value=>value==null?'':typeof value==='object'?'':String(value);
  const html=value=>string(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const values=value=>Array.isArray(value)?value.map(item=>string(typeof item==='object'?item?.text||item?.label||item?.name:item)).filter(Boolean).join(', '):string(value);
  const safeColour=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#52737e';
  const section=(title,body)=>'<section><h2>'+html(title)+'</h2>'+body+'</section>';
  function table(headers,rows){
    if(!rows.length)return '<p class="muted">No records returned.</p>';
    return '<table><thead><tr>'+headers.map(value=>'<th>'+html(value)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(row=>'<tr>'+row.map(value=>'<td>'+html(values(value))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
  function uniqueRecords(records,key){
    const seen=new Set();
    return list(records).filter(record=>{
      if(!record||typeof record!=='object')return false;
      const id=key(record);
      if(!id)return true;
      if(seen.has(id))return false;
      seen.add(id);return true;
    });
  }
  function noteList(records){
    return uniqueRecords(records,n=>n.row!=null&&String(n.row).trim()?'row:'+n.row:JSON.stringify([n.dateKey||n.day||n.date,n.worker,n.hours,n.text||n.detail]));
  }
  // Use the same paragraph evidence detection, colour tints and split-colour
  // backgrounds as the note reader. Keep the original text and line breaks;
  // the PDF does not add category cards or repeat evidence labels.
  function highlightEvidenceText(value,reviewed=null,passages=[]){
    const text=string(value);let offset=0;
    return text.split(/((?:\r?\n)[ \t]*(?:\r?\n)(?:[ \t]*\r?\n)*)/).map(part=>{
      const start=offset;offset+=part.length;
      if(!part.trim())return '<span class="report-note-gap" aria-hidden="true">'+html(part)+'</span>';
      const matched=new Set(noteKeywordMatches(part).filter(([,label])=>reviewed===null||reviewed.includes(label)).map(([,label])=>label));
      passages.filter(p=>p.end>start&&p.start<offset&&(reviewed===null||reviewed.includes(p.label))).forEach(p=>matched.add(p.label));
      const matches=noteKeywordCategories.filter(([,label])=>matched.has(label));
      const paragraphText=window.supportWorkerEvidenceMarkedText(part,passages,html,start,false);
      if(!matches.length)return '<span class="report-note-paragraph">'+paragraphText+'</span>';
      const colours=matches.map(([key])=>safeColour(noteKeywordColours[key]));
      const dots=colours.map(colour=>'<span class="report-evidence-dot" style="--dot-colour:'+html(colour)+'"></span>').join('');
      return '<span class="report-note-paragraph report-evidence-paragraph" title="'+html(matches.map(([,label])=>label).join(', '))+'">'+paragraphText+'<span class="report-evidence-dots" aria-hidden="true">'+dots+'</span></span>';
    }).join('');
  }
  function reportSubmissionTimestamp(note){
    const value=String(note.submittedAt||'').trim();
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return 'Submission timestamp not available';
    const date=new Date(value);
    if(!Number.isFinite(date.getTime()))return 'Submission timestamp not available';
    const day=date.toLocaleDateString('en-AU',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Australia/Melbourne'});
    const time=date.toLocaleTimeString('en-AU',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Australia/Melbourne'});
    return 'Submitted: '+day+' '+time;
  }
  function reportReviewedEvidence(note){
    const reviewed=window.supportWorkerReviewedEvidence(note);
    if(reviewed===null)return '';
    const labels=noteKeywordCategories.filter(([,label])=>reviewed.includes(label)).map(([key,label])=>'<span class="report-reviewed-label" style="--key-colour:'+safeColour(noteKeywordColours[key])+'">'+html(label)+'</span>').join(', ');
    return '<p class="meta report-reviewed-evidence">Worker highlighted: '+(labels||'None selected')+'</p>';
  }
  function noteReport(records){
    const notes=noteList(records);
    const rows=notes.length?notes.map(note=>{
      const text=string(note.text||note.detail),dayLabels=values(note.dayLabels);
      return '<tr><td><article class="note"><h3>'+html(note.worker||'Support note')+'</h3><p class="meta">'+html([note.date||note.day||note.dateKey,note.hours!=null&&note.hours!==''?note.hours+' hours':''].filter(Boolean).join(' · '))+'</p>'+
        '<p class="meta report-submission">'+html(reportSubmissionTimestamp(note))+'</p>'+(dayLabels?'<p class="meta">'+html(dayLabels)+'</p>':'')+reportReviewedEvidence(note)+'<div class="note-text">'+highlightEvidenceText(text,window.supportWorkerReviewedEvidence(note),window.supportWorkerReviewedPassages(note,text))+'</div></article></td></tr>';
    }).join(''):'<tr><td><p class="muted">No matching shift notes.</p></td></tr>';
    return '<section><table class="report-notes-table" role="presentation"><tbody>'+rows+'</tbody></table></section>'+reportBlankShiftNoteForm();
  }
  // Printable blank counterpart of the current shift note wizard. Only question
  // definitions are read; no draft, worker list, or current shift data is accessed.
  function reportBlankShiftNoteForm(){
    const fields=Object.fromEntries(noteFields.map(([key,label])=>[key,label]));
    const field=(label,large=false)=>'<div class="report-form-field"><h4>'+html(label)+'</h4><div class="report-form-blank'+(large?' report-form-blank-large':'')+'"></div></div>';
    const choices=(items,single=false)=>'<div class="report-form-choices">'+items.map(item=>{
      const pair=Array.isArray(item)?item:[item];
      return '<div class="report-form-choice"><span class="report-form-mark'+(single?' report-form-radio':'')+'" aria-hidden="true"></span><div>'+html(pair[0])+(pair[1]&&pair[1]!==pair[0]?'<small>'+html(pair[1])+'</small>':'')+'</div></div>';
    }).join('')+'</div>';
    const question=(label,body)=>'<div class="report-form-field"><h4>'+html(label)+'</h4>'+body+'</div>';
    const editLine='<p class="report-form-edit">Add detail or edit wording</p><div class="report-form-blank"></div>';
    const context=key=>{
      const group=contextChoices[key];
      return question(group.title,choices(group.choices,!!group.single)+editLine);
    };
    const step=(num,title,body)=>'<section class="report-form-step"><h3>'+num+'. '+html(title)+'</h3>'+body+'</section>';
    const tasks=taskChoices.map(t=>({'Dog walking':'Myra Care','Social activity':'Socialising','Changed sheets':'Sheet change'}[t]||t));
    const wellbeing=['mood','anxiety','cognition','energy','swallowing','pain'];
    const wellbeingTable='<table class="report-form-wellbeing"><thead><tr><th>Compared with usual</th><th>Better</th><th>Usual</th><th>Worse</th></tr></thead><tbody>'+
      wellbeing.map(key=>'<tr><td>'+html(fields[key])+'</td>'+['Better','Usual','Worse'].map(()=>'<td><span class="report-form-mark report-form-radio" aria-hidden="true"></span></td>').join('')+'</tr>').join('')+'</tbody></table>';
    return '<style>.report-form-appendix{break-before:page;page-break-before:always}.report-form-appendix .report-form-step{margin:15px 0}.report-form-appendix h3{background:#e6f1f3;padding:6px 8px;break-after:avoid}.report-form-appendix .report-form-field{break-inside:avoid;margin:8px 0 12px}.report-form-appendix h4{font-size:12px;margin:0 0 4px}.report-form-appendix .report-form-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px}.report-form-appendix .report-form-choice{display:flex;align-items:flex-start;gap:6px;font-size:11px}.report-form-appendix .report-form-choice small{display:block;font-size:10px;color:#526d78}.report-form-appendix .report-form-mark{flex:0 0 11px;display:inline-block;width:11px;height:11px;border:1px solid #526d78;vertical-align:middle;margin-top:2px}.report-form-appendix .report-form-radio{border-radius:50%}.report-form-appendix .report-form-edit{font-size:10px;margin:5px 0 2px;color:#526d78}.report-form-appendix .report-form-blank{min-height:20px;border-bottom:1px solid #a7bac2}.report-form-appendix .report-form-blank-large{min-height:48px;border:1px solid #a7bac2}.report-form-appendix .report-form-wellbeing th:not(:first-child),.report-form-appendix .report-form-wellbeing td:not(:first-child){text-align:center}.report-form-appendix .report-form-submit{display:inline-block;border:1px solid #174e5b;padding:4px 12px}</style><section class="report-form-appendix"><h2>Appendix. Current support worker shift note form</h2><p class="meta">Blank printable version of the current online form. No answers have been selected. The form has evolved over time.</p>'+
      step(1,'Shift and support','<p>Who was here, when, and for how long?</p>'+field(fields.worker)+field(fields.date)+field('Support hours')+question('What did you help with?',choices(tasks)+editLine)+context('assistance'))+
      step(2,'Out and about','<p>Any outings or appointments? Leave these blank if they were not part of the shift.</p>'+question('Outings during the shift',choices(outingOptions.map(option=>option[0])))+question('Which appointment? (if applicable)','<p class="meta">Choose or type an appointment. Options include Occupational therapy, Physiotherapy, Speech pathology, Psychology, Psychiatry, GP, Specialist and Dentist.</p><div class="report-form-blank"></div>')+field('Additional outing or appointment details',true))+
      step(3,'Goals and context',['goals','difficulties','enabled','risk','later'].map(context).join(''))+
      step(4,'Wellbeing','<p>How was it compared with usual? Choose only what you can report. Unselected answers stay unrecorded.</p>'+wellbeingTable+field(fields.painLocation+' (if pain was worse)')+field(fields.moodReason+' (if mood was worse)')+question('How do you know?',choices(evidenceOptions.map((option,index)=>[['I observed it','Georgia told me','Both'][index],option]),true))+field('Another source or more detail'))+
      step(5,'Finish',field(fields.notes,true)+field('Review / edit your shift note',true)+question('Review evidence labels','<p class="meta">Labels are suggested from the note text. Choose Edit note to edit the wording or select a passage, choose a support label and optionally explain how it relates. All labels can be left unselected.</p>'+choices(noteKeywordCategories.map(([,label])=>label)))+choices(['Send a copy of this shift note to me'])+field(fields.email)+field('Write a little message or heads up for the next person',true)+'<p class="report-form-submit">Submit shift note</p>')+'</section>';
  }
  // The invoice UI helpers are private to its separate closure. Use the same
  // read-only formatting and queue rules here without altering any records.
  function reportInvoiceAbn(invoice){
    const raw=String(invoice?.abn??invoice?.ABN??'').trim(),digits=raw.replace(/\s/g,'');
    return /^\d{11}$/.test(digits)?digits:raw;
  }
  function reportInvoiceQueueStage(invoice){
    const status=String(invoice.status||'').trim().toLowerCase();
    const paid=invoice.paid===true||String(invoice.paid).toLowerCase()==='true'||status==='paid';
    if(paid)return 'paid';
    return Boolean(String(invoice.claimId||'').trim())||status==='to be paid'||status==='claimed'?'to be paid':'to be claimed';
  }
  const recordList=value=>list(value).filter(n=>n&&typeof n==='object'&&!Array.isArray(n));
  const reportInvoices=records=>uniqueInvoiceDisplayRows(recordList(records));
  function reportInvoiceDisplayFilename(value, provider='') {
    const stem = String(value ?? '').replace(/\.pdf$/i, '').trim();
    const hireup = /\bhire\s*up\b/i.test(String(provider)) || /\bhire\s*up\b/i.test(stem);
    if (!hireup || !stem || /^no invoice linked$|^invoice$/i.test(stem)) return stem;
    const existing = /(?:^|[^a-z0-9])(HU(?=[\d\s_-]))/i.exec(stem);
    if (existing) return 'HU' + stem.slice(existing.index + existing[0].length);
    const rest = stem.replace(/^hire\s*up[\s_-]*/i,'').replace(/^invoice[\s_-]+/i,'');
    return 'HU'+(rest?' '+rest:'');
  }
  const invoiceRows=records=>reportInvoices(records).map(n=>[n.date,n.provider,reportInvoiceAbn(n),reportInvoiceDisplayFilename(n.invoice||'No invoice linked',n.provider),n.amount,n.allocation,n.claimId||n.claim,n.claimDate,n.paidDate,n.support,n.goals]);
  const invoiceHeaders=['Date','Provider','ABN','Invoice','Amount','Funding','Claim ID','Claim date','Provider paid','Support','Goals'];
  function financeReport(source,current){
    const p=current.planExpenditure||source.planExpenditure||{};
    const css='.report-finance h2{margin-top:20px}.report-finance h3{margin:0 0 7px;font-size:14px;color:#174e5b}.report-finance .finance-grid,.report-finance .funding-history-graphs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}.report-finance .finance-card,.report-finance .funding-history-chart{border:1px solid #bdd3d9;border-radius:7px;padding:11px;min-width:0;break-inside:avoid}.report-finance .finance-card>table{margin-bottom:6px}.report-finance .finance-label{font-size:11px;color:#526d78;margin:5px 0 0}.report-finance .finance-value{font-size:23px;font-weight:650;color:#174e5b;line-height:1.25;margin:1px 0 4px}.report-finance .finance-month-value{font-size:19px}.report-finance .finance-progress{height:9px;border-radius:5px;background:#dce9eb;margin:5px 0 7px;overflow:hidden}.report-finance .finance-progress span{display:block;background:#176b73;height:100%}.report-finance .finance-subheading{margin:9px 0 3px;font-size:11px;font-weight:650}.report-finance .finance-grid{width:100%;justify-items:stretch}.report-finance .finance-needs{width:100%;max-width:100%;min-width:0;box-sizing:border-box}.report-finance .finance-needs table{width:100%;max-width:100%;table-layout:fixed;font-size:10.5px}.report-finance .finance-needs th,.report-finance .finance-needs td{min-width:0;overflow-wrap:anywhere;word-break:normal}.report-finance .finance-needs .finance-supports col:first-child{width:26%}.report-finance .finance-needs .finance-supports col:nth-child(2),.report-finance .finance-needs .finance-supports col:nth-child(3){width:37%}.report-finance .finance-needs .finance-usage col{width:25%}.report-finance .finance-needs tfoot th,.report-finance .finance-needs tfoot td{font-weight:650;background:#e6f1f3}.report-finance .finance-needs .finance-usage th{width:auto}.report-finance .finance-usage td{text-align:center}.report-finance .history-series-key{display:flex;flex-wrap:wrap;gap:5px 9px;font-size:10px}.report-finance .history-series-key i{display:inline-block;width:9px;height:9px;border:1px solid #a7bac2;margin-right:4px}.report-finance .history-chart-scroll svg{display:block;width:100%;height:auto}.report-finance .finance-grid table th,.report-finance .finance-grid table td{padding:4px 5px}.report-finance .finance-appendix{margin-top:18px}.report-finance #support-needs{margin:0 0 18px;background:#fff;border:1px solid #a9c4c4;border-radius:8px;padding:8px}.report-finance #support-needs>h2{margin-top:0}.report-finance .sheet-needs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:start}.report-finance .sheet-needs-grid>section{min-width:0;width:100%;border:1px solid var(--finance-table-edge);border-radius:6px;padding:6px;background:var(--finance-table-alt)}.report-finance .sheet-needs-grid>section:first-child{--needs-heading:#3b587a;--finance-table-head:#dce5ed;--finance-table-alt:#f0f4f7;--finance-table-edge:#bdcbd4}.report-finance .sheet-needs-grid>section:nth-child(2){--needs-heading:#28747b;--finance-table-head:#d7e6e5;--finance-table-alt:#eff6f5;--finance-table-edge:#a9c4c4}.report-finance .sheet-needs-grid>section>h3{margin:0 0 5px;padding:5px 8px;background:var(--needs-heading);color:white;font-size:13px}.report-finance .sheet-needs-grid .table-wrap{width:100%;min-width:0;overflow:visible}.report-finance .sheet-needs-grid table{width:100%;table-layout:fixed;border-collapse:collapse;margin:0;font-size:10.5px}.report-finance .sheet-needs-grid th,.report-finance .sheet-needs-grid td{vertical-align:top;text-align:left;white-space:pre-line;overflow-wrap:anywhere;word-break:normal;padding:4px 5px;border:1px solid var(--finance-table-edge);line-height:1.25}.report-finance .sheet-needs-grid .support-goal-risk thead th{background:var(--finance-table-head);color:#274b59}.report-finance .sheet-needs-grid .support-goal-risk th:first-child{width:25%}.report-finance .sheet-needs-grid .support-goal-risk th:nth-child(2),.report-finance .sheet-needs-grid .support-goal-risk th:nth-child(3){width:37.5%}.report-finance .sheet-needs-grid .support-goal-risk tbody td{background:white;border-width:0 0 1px}.report-finance .sheet-needs-grid .support-goal-risk tfoot th,.report-finance .sheet-needs-grid .support-goal-risk tfoot td{background:var(--finance-table-head);color:var(--needs-heading);font-weight:650}.report-finance .sheet-weekly-comparison{margin-top:5px!important}.report-finance .sheet-weekly-comparison th:first-child,.report-finance .sheet-weekly-comparison td:first-child{background:var(--finance-table-head);color:#274b59}.report-finance .sheet-weekly-comparison th:last-child,.report-finance .sheet-weekly-comparison td:last-child{background:#1b6b82;color:white}.report-finance .sheet-needs-grid .sheet-weekly-comparison th,.report-finance .sheet-needs-grid .sheet-weekly-comparison td{padding:4px 5px;text-align:left}';
    const grid=cards=>'<div class="finance-grid">'+cards.join('')+'</div>';
    const card=(title,body,extra='')=>'<section class="finance-card '+extra+'"><h3>'+html(title)+'</h3>'+body+'</section>';
    const today=melbourneToday();
    const periodParts=String(p.period||'').split(/\s+(?:to|[-–—])\s+/i);
    const parsedStart=reportNoteDateKey({date:periodParts[0]});
    const parsedEnd=reportNoteDateKey({date:periodParts[periodParts.length-1]});
    const fallbackYear=Number(today.slice(0,4))-(today.slice(5)<'08-12'?1:0);
    const start=parsedStart||fallbackYear+'-08-12';
    const planEnd=parsedEnd&&parsedEnd>=start?parsedEnd:(Number(start.slice(0,4))+1)+'-08-11';
    const end=planEnd<today?planEnd:today;
    const displayDate=key=>new Date(key+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
    const inYear=(value)=>{const day=reportNoteDateKey({date:value});return day&&day>=start&&day<=end;};
    let out='<style>'+css+'</style>';
    const yearStart=start.slice(0,4),yearEnd=planEnd.slice(0,4);
    const history=recordList(p.history).map(group=>({...group,years:recordList(group.years).filter(n=>{
      const years=String(n.year||'').match(/\b(\d{4})\s+(?:to|[-–—])\s+(\d{4})\b/i);
      return years&&years[1]===yearStart&&years[2]===yearEnd;
    })})).filter(group=>group.years.length);
    if(history.length&&typeof window.fundingHistoryGraphs==='function')out+=section('Spending Overview',window.fundingHistoryGraphs(history,{omitRollover:true}));
    const needs=recordList(p.needs||source.planExpenditure?.needs);
    if(needs.length){
      const explanation='<p>'+html("Estimated Core hours are based on the support my occupational therapist documented as necessary for my safety and ability to function.")+'</p><p>'+html("Estimated Capacity Building hours are based on observations from the people who support me, my OT and my own experience of trying different levels of support.")+'</p><p>'+html("Weekly allocations are annual allocations divided by 52. Allocated hours are calculated using the average hourly cost for each category.")+'</p>';
      // Keep the live app's table layout, but omit all monetary amounts in the PDF needs section.
      const withoutCost=value=>String(value??'').replace(/(?:[ \t]*[,;]+[ \t]*|[ \t]+)?\$[ \t]*\d[\d,]*(?:\.\d+)?(?:[ \t]+(?:per|\/)[ \t]*(?:appointment|hour|week|month|session|visit))?/gi,'').replace(/[ \t]*[,;]+[ \t]*(?=\n|$)/g,'').trim();
      const markup=planNeedsPanel({...p,needs:needs.map(group=>({...group,estimatedCost:'',allocatedCost:'',usedCost:'',supports:recordList(group.supports).map(row=>({...row,support:withoutCost(row.support),goal:withoutCost(row.goal),risk:withoutCost(row.risk)}))}))});
      out+=markup.replace(/(<tfoot><tr><th>Estimated weekly total<\/th>)<td>([^<]*)<\/td><td>[^<]*<\/td>/g,'$1<td colspan="2">$2</td>').replace(/(<table class="sheet-weekly-comparison"><thead><tr>)<th colspan="2">Allocated in current plan<\/th><th colspan="2">Current usage<\/th>(<\/tr><\/thead><tbody><tr>)<td>[^<]*<\/td><td>([^<]*)<\/td><td>[^<]*<\/td><td>([^<]*)<\/td>/g,'$1<th>Allocated in current plan</th><th>Current usage</th>$2<td>$3</td><td>$4</td>').replace('</h2>','</h2>'+explanation);
    }

    const invoices=(Array.isArray(source.invoices)?source.invoices:list(current.invoices)).filter(n=>n&&inYear(n.date));
    out+=section('Invoice History ('+reportInvoices(invoices).length+')',table(invoiceHeaders,invoiceRows(invoices)));
    return '<div class="report-finance">'+out+'</div>';
  }
  function reportNoteDateKey(note){
    for(const value of [note.dateKey,note.date,note.day]){
      const text=String(value??'').trim();
      let m=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/),year,month,day;
      if(m){[,year,month,day]=m;}
      else if((m=text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))){[,day,month,year]=m;}
      else if((m=text.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/))){day=m[1];year=m[3];month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].slice(0,3).toLowerCase())+1;}
      if(!year||!month||!day)continue;
      const date=new Date(Date.UTC(Number(year),Number(month)-1,Number(day)));
      if(date.getUTCFullYear()!==Number(year)||date.getUTCMonth()+1!==Number(month)||date.getUTCDate()!==Number(day))continue;
      return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
    }
    return '';
  }
  function reportNotesPeriod(){return {start:'2026-08-12',end:melbourneToday()};}
  // Summarise only the records in this local export. No participant-specific
  // observations or counts are stored in the website source.
  function reportNotesSummary(records){
    const rows=noteList(records).map(note=>({note,day:reportNoteDateKey(note),text:string(note.text||note.detail)})).filter(x=>x.day).sort((a,b)=>a.day.localeCompare(b.day));
    if(!rows.length)return '';
    const date=key=>new Date(key+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
    const month=key=>new Date(key+'-01T12:00:00Z').toLocaleDateString('en-AU',{month:'long',year:'numeric',timeZone:'UTC'});
    const join=items=>items.length<2?items.join(''):items.slice(0,-1).join(', ')+' and '+items[items.length-1];
    const hours=rows.map(x=>Number(String(x.note.hours??'').trim())).filter(h=>Number.isFinite(h)&&h>0&&h<=24);
    const first=rows[0].day,last=rows[rows.length-1].day;
    const total=hours.reduce((sum,h)=>sum+h,0);
    const period=first===last?'On '+date(first):'Between '+date(first)+' and '+date(last);
    const count=period+', my support workers recorded '+rows.length+' shift'+(rows.length===1?'':'s')+(hours.length===rows.length?', totalling approximately '+Math.round(total).toLocaleString('en-AU')+' hours of support.':hours.length?', including approximately '+Math.round(total).toLocaleString('en-AU')+' hours where duration was recorded.':'.');
    const observations=x=>x.text.split(/\n\s*\n/).filter(part=>!/^(?:without (?:this |the )?(?:support|help|assistance)|if (?:this |the )?support had not|concerns after|when i left|the effects were still present)/i.test(part.trim())).join('\n');
    const needs=rows.map(x=>({text:string(x.note.activities)+' '+observations(x)}));
    const recurring=(data,patterns,threshold=0.15)=>patterns.filter(([,pattern])=>data.filter(x=>pattern.test(x.text)).length>=Math.max(1,Math.ceil(data.length*threshold))).map(([label])=>label);
    const tasks=recurring(needs,[
      ['household tasks',/\blaundry\b|\bdishes\b|cleaning|tidying|household tasks|rubbish|recycling/i],
      ['eating and drinking',/\beating\b|\bdrinking\b|food prep|meals|nutrition|hydration/i],
      ['self care',/self[ -]care|personal care/i],
      ['communication',/\bcommunicat(?:ion|e|ing)\b|being understood/i],
      ['planning and managing daily routines',/\bplanning\b|administrative tasks|admin\b|routine/i]
    ]);
    const difficulties=recurring(needs,[
      ['physical exhaustion',/physical(?:ly)? exhaust|reduced energy and stamina|fatigue reducing/i],
      ['the effort and physical strain involved in everyday tasks',/physical strain|tasks take longer|tasks took longer|everyday tasks taking longer/i],
      ['difficulties with thinking and planning',/difficulty (?:with )?(?:initiating|thinking|planning)|reduced capacity (?:for |to )?think|less capacity for thinking|thinking and planning were more difficult/i]
    ]);
    const recurringText=(tasks.length?'Recurring support needs included assistance with '+join(tasks)+'.':'')+(difficulties.length?' Workers repeatedly recorded '+join(difficulties)+'.':'');
    // Compare explicit recorded observations, rather than treating a keyword
    // anywhere in a note (including a hypothetical risk) as a change in function.
    const observed=(text,change)=>{
      const pattern=change==='worse'?/\bworse\b|\blower mood\b|\bhigher anxiety\b|\blower energy\b|\bmore difficulty\b|\bmore pain\b/i:/\bbetter\b|\bhigher mood\b|\blower anxiety\b|\bhigher energy\b|\bless difficulty\b|\bless pain\b/i;
      return text.split(/[.!?\n]+/).some(sentence=>/\b(?:I observed|I noticed|my observations were of|the note (?:also )?records|also observed)\b/i.test(sentence)&&pattern.test(sentence));
    };
    const groups=new Map();for(const row of rows){const key=row.day.slice(0,7),group=groups.get(key)||{key,count:0,worse:0,better:0};const t=observations(row);group.count++;if(observed(t,'worse'))group.worse++;if(observed(t,'better'))group.better++;groups.set(key,group);}
    const eligible=[...groups.values()].filter(g=>g.count>=3);
    let trend='';
    if(eligible.length>=2){
      const base=eligible[0],peak=eligible.reduce((max,g)=>g.worse/g.count>max.worse/max.count?g:max,base);
      if(peak.key>base.key&&peak.worse/peak.count-base.worse/base.count>=0.2)trend='Reports of worse functioning became more frequent in '+month(peak.key)+', appearing in '+peak.worse+' of '+peak.count+' records, compared with '+base.worse+' of '+base.count+' in '+month(base.key)+'.';
      const later=eligible.filter(g=>g.key>peak.key);
      if(later.some(g=>g.better>0)&&later.some(g=>g.worse>0))trend+=(trend?' ':'')+'Later records describe periods of improvement as well as continued difficulties, indicating that my capacity remained variable.';
      else if(!trend&&eligible.some(g=>g.worse>0)&&eligible.some(g=>g.better>0))trend='Workers described both periods of improvement and periods of worse functioning during the reporting period.';
    }
    const activityCost=rows.filter(x=>observations(x).split(/\n/).some(part=>/\b(?:work|writing|social|creative|market|errands|shopping|project)\b/i.test(part)&&/\b(?:pushing through|took its toll|overwhelmed (?:when|after|at the end)|exhausted (?:after|following)|overwhelm(?:ed)? (?:at the end|after))\b/i.test(part))).length;
    if(activityCost>=2)trend+=(trend?' ':'')+'Workers also described activities being completed despite the exhaustion or overwhelm that followed.';
    const risks=rows.map(x=>({text:x.text.split(/\n\s*\n/).filter(part=>/\bwithout (?:this |the )?(?:support|help|assistance)\b|\bsupport had not been provided\b|\bconcerns after the shift\b|\bwhen I left\b|\beffects were still present\b/i.test(part)).join('\n')}));
    const riskLabels=recurring(risks,[
      ['nutrition and hydration',/\bnutrition\b|\bhydration\b|food and fluids|eating and drinking/i],
      ['physical safety',/\bphysical safety\b|injur|falls?|less safe/i],
      ['communication and autonomy',/communication|autonomy|make (?:their |my )?decisions/i],
      ['mental wellbeing',/mental health|emotional regulation|worsen(?:ing|ed)? mood|mental wellbeing|isolation/i],
      ['essential household tasks',/household tasks|domestic tasks|household chores/i]
    ]);
    const after=recurring(risks,[
      ['worsening fatigue',/fatigue (?:getting worse|could have increased)|worsening fatigue|fatigue could increase/i],
      ['disrupted sleep',/sleep (?:being disrupted|might be disrupted)|disrupted sleep/i],
      ['the need for additional assistance the following day',/more support (?:needed|being needed) the next day|needing more support the next day|additional support the next day/i]
    ]);
    const consequences=(riskLabels.length?'Without sufficient support, workers identified recurring risks to '+join(riskLabels)+'.':'')+(after.length?' They also recorded concerns about '+join(after)+'.':'');
    return '<section class="report-notes-summary"><h2>Summary of recorded support</h2>'+[count,recurringText,trend,consequences].filter(x=>x.trim()).map(x=>'<p class="report-introduction">'+html(x.trim())+'</p>').join('')+'</section>';
  }
  function reportNotesHeading(identity,records){
    const {start}=reportNotesPeriod();
    const displayDate=key=>new Date(key+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
    const range=' ('+displayDate(start)+' to present)';
    return '<header class="report-identity"><h1>'+html(identity.name)+'</h1><p class="report-ndis">NDIS Number '+html(identity.ndisNumber)+'</p><h2>'+html('Support worker shift notes'+range)+'</h2><p class="report-introduction">'+html("These shift notes are partially auto-generated from information recorded by my support workers about individual shifts, using the attached form. As part of this process, workers need to write their own observations, review and approve their complete notes. They can edit their notes and what support they relate to before or after they submit them, but the original submission timestamps can't be changed.")+'</p><p class="report-introduction">'+html("I created this system because I was finding that shift notes didn't always provide a complete or accurate account of what had occurred, or the nature and extent of the support provided. The form has evolved in response to feedback from workers about gaps and information they were consistently having to enter manually.")+'</p></header>'+reportNotesSummary(records);
  }
  function reportEvidenceLegend(){
    return '<aside class="report-evidence-key" aria-label="Evidence colour key"><span class="report-key-title">Supports evidenced</span><div class="report-key-items">'+noteKeywordCategories.map(([key,label])=>'<span class="report-key-label" style="--key-colour:'+safeColour(noteKeywordColours[key])+'">'+html(label)+'</span>').join('')+'</div></aside>';
  }
  function reportDocument(title,scope,body,example,reportHeading=''){
    const notesPage=title==='Shift notes report';
    return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html(title)+'</title><style>'+
      '@page{size:A4 '+(notesPage?'portrait':'landscape')+';margin:14mm}*{box-sizing:border-box}body{font:14px/1.5 Arial,Helvetica,sans-serif;font-variant-ligatures:none;color:#203e4b;background:white;max-width:1100px;margin:20px auto;padding:0 16px}h1{font-size:30px;margin:0 0 5px;color:#174e5b}h2{font-size:20px;margin:22px 0 9px;padding-bottom:4px;border-bottom:2px solid #9bbfc5;break-after:avoid}.report-identity{margin:0 0 12px}.report-identity h1{margin-bottom:3px}.report-ndis{font-size:14px;color:#203e4b;margin:0 0 10px}.report-identity h2{font-size:18px;margin:0 0 8px;border:0;padding:0}.report-introduction{font-size:12px;line-height:1.5;margin:0 0 12px;color:#203e4b}.report-notes-summary{margin:8px 0 15px}.report-notes-summary h2{font-size:16px;margin:0 0 8px;padding-bottom:3px;border-bottom:1px solid #c7d9df}.report-submission{margin:1px 0 6px;font-size:11px;color:#526d78}h3{font-size:16px;margin:0 0 3px;break-after:avoid}p{margin:4px 0 9px}.meta,.muted{color:#526d78;font-size:12px}.report-actions{display:flex;align-items:center;gap:10px;margin:0 0 18px}.report-actions button{background:#16777e;color:white;border:0;border-radius:6px;font:inherit;font-weight:650;padding:10px 16px;cursor:pointer}.report-notes-table{font:inherit;table-layout:fixed;margin:0;border:0}.report-notes-table>thead>tr>td,.report-notes-table>tbody>tr>td{padding:0;border:0;white-space:normal}.report-notes-table>thead>tr>td{padding-bottom:5px}.report-evidence-key{background:#fff;border-bottom:1px solid #c7d9df;padding:0 0 5px;margin:0}.report-key-title{display:block;color:#174e5b;font-size:10px;font-weight:650;margin-bottom:3px}.report-key-items{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px 5px}.report-reviewed-evidence{margin:2px 0 5px}.report-reviewed-label{display:inline-block;background:color-mix(in srgb,var(--key-colour) 19%,white);border-left:2px solid var(--key-colour);border-radius:3px;padding:1px 4px;margin:1px 2px;font-size:10px}.report-key-label{font-size:10px;font-weight:600;line-height:1.2;background:color-mix(in srgb,var(--key-colour) 19%,white);border-left:3px solid var(--key-colour);border-radius:3px;padding:2px 5px;white-space:nowrap}.note{border:1px solid #c7d9df;border-radius:5px;padding:7px 9px;margin:0 0 6px}.note h3{font-size:14px;margin:0 0 2px}.note .meta{font-size:11px;line-height:1.25;margin:0 0 2px}.note .report-submission{font-size:10.5px;margin:0 0 2px}.note-text{font-size:12.5px;line-height:1.35;white-space:pre-wrap;overflow-wrap:break-word;margin:4px 0 0}.report-note-paragraph{display:block;white-space:pre-wrap;overflow-wrap:break-word}.report-note-gap{display:block;height:4px;overflow:hidden;font-size:0;line-height:0;white-space:pre-wrap}.report-evidence-paragraph{position:relative;padding-right:15px}.report-evidence-dots{position:absolute;top:3px;right:0;display:grid;grid-template-columns:repeat(2,5px);gap:2px;justify-content:end;align-content:start}.report-evidence-dot{display:block;width:5px;height:5px;border-radius:50%;background:var(--dot-colour)}.report-evidence-dot:only-child{grid-column:2}table{width:100%;border-collapse:collapse;font-size:11px;table-layout:auto;margin:8px 0 15px}th,td{text-align:left;vertical-align:top;padding:6px 5px;border-bottom:1px solid #c9d9de;overflow-wrap:break-word;white-space:pre-wrap}th{background:#e6f1f3;color:#174e5b}thead{display:table-header-group}tr{break-inside:avoid}.note h3{break-after:avoid}section{break-inside:auto}.report-notes-document{position:relative;padding-left:174px}.report-notes-document>.report-evidence-key{position:absolute;top:64px;left:16px;width:142px;border-bottom:0;padding:0 8px 0 0}.report-notes-document .report-key-items{grid-template-columns:minmax(0,1fr);gap:5px}.report-notes-document .report-key-label{white-space:normal;overflow-wrap:normal;line-height:1.25;padding:4px 5px}.report-notes-document .report-key-title{margin-bottom:6px}@media screen and (max-width:550px){.report-notes-document{padding-left:16px}.report-notes-document>.report-evidence-key{position:static;width:auto;margin:0 0 12px}.report-notes-document .report-key-items{grid-template-columns:repeat(2,minmax(0,1fr))}}@media print{*{font-family:Arial,Helvetica,sans-serif!important;font-variant-ligatures:none!important}body{max-width:none;margin:0;padding:0}.report-notes-document{padding:0 0 0 37mm}.report-notes-document>.report-evidence-key{position:fixed;left:0;top:0;width:32mm;padding:0 2mm 0 0;margin:0}.report-notes-document .report-key-items{grid-template-columns:minmax(0,1fr)} .report-actions{display:none!important}.report-notes-table>thead{display:table-header-group}.report-notes-table>thead>tr{break-inside:avoid}.report-notes-table>tbody>tr{break-inside:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}'+
      (notesPage?'.report-notes-document .report-identity{margin:0 0 18px;padding:0 0 10px;border-bottom:1px solid #9bbfc5}.report-notes-document .report-identity h1{font-size:27px;line-height:1.15;margin:0 0 4px}.report-notes-document .report-ndis{font-size:11.5px;margin:0 0 12px}.report-notes-document .report-identity h2{font-size:17px;line-height:1.3;margin:0 0 10px}.report-notes-document .report-introduction{font-size:12.5px;line-height:1.5;margin:0 0 8px;orphans:3;widows:3}.report-notes-document .report-introduction:last-child{margin-bottom:0}.report-notes-document .report-notes-summary{margin:0 0 17px;padding:0 0 12px;border-bottom:1px solid #c7d9df}.report-notes-document .report-notes-summary h2{font-size:16px;margin:0 0 8px;border:0;padding:0}.report-notes-document .note{border:0;border-top:1px solid #b8cdd2;border-radius:0;padding:9px 0 8px;margin:0 0 5px}.report-notes-document .note h3{font-size:15px;line-height:1.25;margin:0 0 3px;break-after:avoid}.report-notes-document .note .meta{font-size:11.5px;line-height:1.35;margin:0 0 3px;break-after:avoid}.report-notes-document .note .report-submission{font-size:10.5px;margin:0 0 5px}.report-notes-document .note-text{font-size:12.5px;line-height:1.45;margin:6px 0 0;orphans:3;widows:3}.report-notes-document .report-note-paragraph{orphans:3;widows:3}.report-notes-document .report-note-gap{height:6px}.report-notes-document .report-key-title{font-size:10px;line-height:1.3;margin-bottom:7px}.report-notes-document .report-key-label{font-size:10px;background:transparent;border-radius:0;border-left-width:2px;padding:3px 5px}.report-notes-document .report-reviewed-label{background:transparent;border-radius:0;margin:1px 3px 1px 0;padding:1px 4px}.report-notes-document .report-form-appendix h2{font-size:18px;line-height:1.3}.report-notes-document .report-form-appendix .report-form-field{margin:7px 0 10px}.report-notes-document .report-form-appendix .report-form-step{margin:12px 0}.report-notes-document .report-form-appendix .report-form-choice{line-height:1.35}@media print{.report-notes-document{padding-left:34mm}.report-notes-document>.report-evidence-key{width:29mm}.report-notes-document .report-notes-table>tbody>tr>td{padding:0}.report-notes-document .note{box-decoration-break:clone}.report-notes-document .report-form-appendix h3,.report-notes-document .report-form-appendix h4{break-after:avoid}}':'')+
      '</style></head><body'+(notesPage?' class="report-notes-document"':'')+'>'+(reportHeading||'<h1>'+html(title)+'</h1><p class="meta">'+html(scope)+'</p><p class="meta">Exported '+html(new Date().toLocaleString('en-AU',{timeZone:'Australia/Melbourne'}))+'</p>')+
      (example?'<p><strong>Example records only. Not live data.</strong></p>':'')+(notesPage?reportEvidenceLegend():'')+body+'</body></html>';
  }
  let reportNdisNumber='';
  function openRecordPdfPreview(){
    let preview=null;
    try{
      preview=window.open('','_blank');
      if(!preview)return null;
      preview.opener=null;
      preview.document.title='Preparing PDF';
      preview.document.body.textContent='Preparing PDF…';
      return preview;
    }catch(error){if(preview&&!preview.closed)preview.close();return null;}
  }
  function downloadNamedRecordPdf(file){
    const url=URL.createObjectURL(file),link=document.createElement('a');
    link.href=url;link.download=file.name;link.hidden=true;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function presentRecordPdf(blob,preview,notesPage){
    const filename=(exampleMode?'Example Participant':'Georgia Cranko')+', '+(notesPage?'Shift Notes':'Financial Records')+', '+melbourneToday()+'.pdf';
    const file=new File([blob],filename,{type:'application/pdf'});
    if(preview){
      if(preview.closed)return;
      let url;
      try{
        // Native PDF viewers can bypass service workers during PDF loading.
        // Use a local object URL owned by the preview tab instead, keeping
        // the PDF alive even if the originating app tab is refreshed.
        url=preview.URL.createObjectURL(file);
        const doc=preview.document;
        doc.title=filename;
        doc.documentElement.style.cssText='height:100%;margin:0';
        doc.body.style.cssText='height:100%;margin:0;display:flex;flex-direction:column;background:#525659;font:14px Arial,sans-serif';
        const bar=doc.createElement('header');
        bar.style.cssText='flex:0 0 auto;padding:8px 16px;background:#303134;color:white;overflow-wrap:anywhere';
        // The filename itself is a native named save link. The browser's own
        // PDF toolbar remains available, with no separate app download button.
        const link=doc.createElement('a');
        link.href=url;link.download=filename;link.textContent=filename;
        link.title='Save PDF with this filename';
        link.style.cssText='color:inherit;text-decoration:underline;text-underline-offset:3px';
        bar.append(link);
        const frame=doc.createElement('iframe');
        frame.title=filename;frame.style.cssText='flex:1 1 0;min-height:0;width:100%;border:0';
        frame.src=url;
        doc.body.replaceChildren(bar,frame);
        return;
      }catch(error){
        if(url){try{preview.URL.revokeObjectURL(url);}catch(_){}}
        if(preview.closed)return;
        preview.close();
      }
    }
    // If the preview cannot open, retain the correctly named local download.
    downloadNamedRecordPdf(file);
  }
  async function exportPdf(kind){
    if(view!=='finances'||!data?.financeUnlocked||(!exampleMode&&!financeToken))return;
    if(!data||fullDataLoading||journalLoading){alert('Wait for the records to finish loading before exporting.');return;}
    const notesPage=kind==='notes';
    const source=monthSourceData?.financeUnlocked?monthSourceData:data;
    const title=notesPage?'Shift notes report':'Support and financial records';
    const scope='';
    const loadedRecords=Array.isArray(source.notes)&&source.notes.length?source.notes:data.notes;
    // Include shifts from 12 August 2026 to today's Melbourne date, inclusive.
    const {start,end}=reportNotesPeriod();
    const records=notesPage?list(loadedRecords).filter(note=>{
      const day=note?reportNoteDateKey(note):'';
      return day>=start&&day<=end;
    }):loadedRecords;
    let identity={name:'Example participant',ndisNumber:'Not applicable'};
    if(!exampleMode){
      // Remember the number for both exports in this browser tab only. Never put
      // the actual identifier in public source, a server request or shared storage.
      let ndisNumber=reportNdisNumber;
      if(!ndisNumber){try{ndisNumber=sessionStorage.getItem('support-pdf-ndis-number')||'';}catch(_){}}
      if(!/^\d{9}$/.test(ndisNumber)){
        const number=window.prompt('NDIS number for both PDFs. Remembered in this browser tab.');
        if(number===null)return;
        ndisNumber=number.replace(/\s/g,'');
        if(!/^\d{9}$/.test(ndisNumber)){alert('Enter the nine digit NDIS number.');return;}
        try{sessionStorage.setItem('support-pdf-ndis-number',ndisNumber);}catch(_){}
      }
      reportNdisNumber=ndisNumber;
      identity={name:'Georgia Cranko',ndisNumber};
    }
    let report;
    try{const heading=notesPage?reportNotesHeading(identity,records):'<header class="report-identity"><h1>'+html(identity.name)+'</h1><p class="report-ndis">NDIS Number '+html(identity.ndisNumber)+'</p><h2>'+html(title)+'</h2></header>';report=reportDocument(title,scope,notesPage?noteReport(records):financeReport(source,data),exampleMode,heading);}
    catch(error){console.error('Record PDF preparation failed:',error);alert('The report could not be prepared. Refresh the records and try again.');return;}
    const button=document.querySelector('[data-record-pdf="'+kind+'"]');
    const previous=button?.textContent;
    if(button){button.disabled=true;button.textContent='Preparing PDF…';}
    const preview=openRecordPdfPreview();
    try{
      const {buildRecordPdf}=await import('/record-pdf.js');
      const blob=await buildRecordPdf(report,notesPage);
      if(view!=='finances'||!data?.financeUnlocked||(!exampleMode&&!financeToken)){if(preview&&!preview.closed)preview.close();return;}
      await presentRecordPdf(blob,preview,notesPage);
    }catch(error){if(preview&&!preview.closed)preview.close();console.error('PDF generation failed:',error);alert('The PDF could not be generated. Please try again.');}
    finally{if(button){button.disabled=false;button.textContent=previous;}}
  }
  function mount(){
    const host=document.getElementById('content');
    if(view!=='finances'||!data?.financeUnlocked||(!exampleMode&&!financeToken)||!host)return;
    let footer=host.querySelector(':scope > .finance-workbook-link');
    if(!footer){
      // Direct finance filter renders can replace the footer before the main
      // render function runs again. Restore the existing sheet link only.
      footer=document.createElement('div');footer.className='finance-workbook-link';
      const sheet=document.createElement('a');sheet.id='workbook';sheet.className='button secondary';sheet.textContent='Open Google Sheets';
      sheet.target='_blank';sheet.rel='noopener noreferrer';
      if(exampleMode){sheet.setAttribute('aria-disabled','true');sheet.title='Example record. There is no source row.';}
      else sheet.href=SHEET;
      footer.append(sheet);host.append(footer);
    }
    footer.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:24px';
    for(const [kind,label] of [['finance','Export finances PDF'],['notes','Export notes PDF']]){
      if(footer.querySelector('[data-record-pdf="'+kind+'"]'))continue;
      const button=document.createElement('button');button.type='button';button.className='button secondary';
      button.dataset.recordPdf=kind;button.textContent=label;
      button.style.cssText='min-height:44px;padding:8px 12px;font-size:14px;white-space:normal';
      button.addEventListener('click',()=>exportPdf(kind));
      footer.append(button);
    }
  }
  const host=document.getElementById('content');
  if(host)new MutationObserver(mount).observe(host,{childList:true});
  mount();
})();


// Read-only views over the same loaded shift notes. No changes to the form.
(function supportPatternsAndEvidence(){
  const categories=noteKeywordCategories.map(([key,label])=>({key,label,colour:noteKeywordColours[key]}));
  const themes=[
    {label:'Pain',pattern:/\b(?:pain|painful|hurting|aches?|cramps?)\b/i},
    {label:'Movement',pattern:/\b(?:movement|mobility|dystonia|spasticity|spasms?|walking|balance|physical strain|restricted movement|moving|stiffness)\b/i},
    {label:'Emotional regulation',pattern:/\b(?:emotional regulation|overwhelm(?:ed)?|anxiety|lower mood|worsening mood|distress(?:ed)?|frustrat(?:ion|ed))\b/i},
    {label:'Communication',pattern:/\b(?:communication|communicat(?:e|ed|ing)|AAC|lite\s*writer|fingerspelling)\b/i},
    {label:'Environment',pattern:/\b(?:home environment|environmental demands|sensory (?:demands|sensitivity|overload)|noise|lighting|clutter|environment(?:al)?|household tasks|cleaning|tidying|laundry)\b/i}
  ];
  function dateKey(note){
    for(const value of [note.dateKey,note.date,note.day]){
      const text=String(value??'').trim();let year,month,day,m;
      if((m=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/))){[,year,month,day]=m;}
      else if((m=text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))){[,day,month,year]=m;}
      else if((m=text.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/))){day=m[1];year=m[3];month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].slice(0,3).toLowerCase())+1;}
      if(!year||!month||!day)continue;
      const d=new Date(Date.UTC(+year,+month-1,+day));
      if(d.getUTCFullYear()===+year&&d.getUTCMonth()===+month-1&&d.getUTCDate()===+day)return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
    }
    return '';
  }
  function noteHours(note){const raw=String(note.hours??'').trim();return /^\d+(?:\.\d+)?(?:\s*(?:h|hr|hrs|hours?))?$/i.test(raw)?parseFloat(raw):null;}
  function records(){
    const source=monthSourceData?.notes??data?.notes??[],seen=new Set();
    return source.filter(n=>{if(!n||typeof n!=='object')return false;const key=n.row==null?null:String(n.row);if(key!==null&&seen.has(key))return false;if(key!==null)seen.add(key);return true;});
  }
  function monthLabel(key){return new Date(key+'-01T12:00:00Z').toLocaleDateString('en-AU',{month:'short',year:'numeric',timeZone:'UTC'});}
  const number=value=>Number(value.toFixed(2)).toLocaleString('en-AU',{maximumFractionDigits:2});
  function patternRows(notes){
    const rows=new Map();
    for(const note of notes){const day=dateKey(note);if(!day)continue;
      const key=day.slice(0,7);if(!rows.has(key))rows.set(key,{key,count:0,hours:0,known:0,topics:themes.map(()=>({count:0,hours:0,known:0}))});
      const row=rows.get(key),hours=noteHours(note);row.count++;if(hours!==null){row.hours+=hours;row.known++;}
      const text=String(note.text??'');
      themes.forEach((theme,i)=>{if(!theme.pattern.test(text))return;const topic=row.topics[i];topic.count++;if(hours!==null){topic.hours+=hours;topic.known++;}});
    }
    return [...rows.values()].sort((a,b)=>a.key.localeCompare(b.key));
  }
  let patternsOpen=false;
  function mountPatterns(){
    if(view!=='support'||!data||content.querySelector('#support-patterns-panel'))return;
    const panel=document.createElement('details');panel.className='panel';panel.id='support-patterns-panel';panel.open=patternsOpen;
    panel.innerHTML='<summary style="font-size:17px;font-weight:650;cursor:pointer;color:#174e5b">Support patterns</summary><div class="patterns-content" style="margin-top:12px"></div>';
    const host=panel.querySelector('.patterns-content');
    function draw(){
      const rows=patternRows(records()),max=Math.max(1,...rows.map(r=>r.hours));
      host.innerHTML='<p class="muted">Monthly patterns from loaded shift notes. Each topic counts shifts with a mention, not severity or a confirmed difficulty. Hours are recorded hours for the whole shift, not time spent on that topic. One shift can appear in more than one topic.</p>'+(exampleMode?'<p class="muted">Fictional example records.</p>':'')+(rows.length?'<div class="table-wrap" style="overflow:auto"><table style="min-width:660px"><thead><tr><th>Month</th><th>Recorded support hours</th>'+themes.map(t=>'<th>'+esc(t.label)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr><th>'+esc(monthLabel(r.key))+'<small style="display:block;font-weight:400">'+r.count+' notes</small></th><td><strong>'+(r.known?number(r.hours)+' h':'Not recorded')+'</strong>'+(r.known?'<div style="height:5px;background:#dbe9ec;margin:4px 0;border-radius:3px"><div style="height:5px;width:'+100*r.hours/max+'%;background:#16777e;border-radius:3px"></div></div>':'')+(r.known<r.count?'<small>'+r.known+' of '+r.count+' notes with hours</small>':'')+'</td>'+r.topics.map(t=>'<td><strong>'+t.count+'</strong> <small>'+ (t.count===1?'shift':'shifts')+'</small><div style="height:4px;background:#dbe9ec;margin:3px 0;border-radius:3px" title="'+Math.round(t.count/r.count*100)+'% of recorded shifts"><div style="height:4px;width:'+100*t.count/r.count+'%;background:#638c97;border-radius:3px"></div></div><small style="display:block;color:#526d78">'+(t.count?(t.known?number(t.hours)+' h'+(t.known<t.count?' (partial)':''):'Hours not recorded'):'No mention')+'</small></td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>No dated shift notes are loaded.</p>');
    }
    panel.addEventListener('toggle',()=>{patternsOpen=panel.open;if(panel.open)draw();});
    content.prepend(panel);if(panel.open)draw();
  }
  const originalSupport=window.support;
  window.support=function(){const result=originalSupport.apply(this,arguments);mountPatterns();return result;};

  // Exact worker-selected passages are authoritative. Keyword matches remain
  // visibly distinct; do not reintroduce a label removed by worker review.
  function evidenceFor(note,label){
    const source=String(note.text??''),reviewed=window.supportWorkerReviewedEvidence(note);
    if(reviewed!==null&&!reviewed.includes(label))return [];
    const manual=window.supportWorkerReviewedPassages(note,source,reviewed).filter(p=>p.label===label);
    const results=manual.map(p=>({text:p.text,detail:p.explanation||'',kind:'Worker highlighted',start:p.start,end:p.end}));
    let offset=0;
    for(const paragraph of source.split(/((?:\r?\n)[ \t]*(?:\r?\n)(?:[ \t]*\r?\n)*)/)){
      const start=offset;offset+=paragraph.length;
      if(!paragraph.trim()||!noteKeywordMatches(paragraph).some(([,name])=>name===label))continue;
      if(manual.some(p=>p.start<offset&&p.end>start))continue;
      results.push({text:paragraph.trim(),detail:'',kind:reviewed!==null?'Keyword match, worker reviewed label':'Automatic keyword match',start,end:offset});
    }
    if(!results.length&&reviewed?.includes(label))results.push({text:'',detail:'',kind:'Worker selected label, no matching passage',start:0,end:0});
    return results.sort((a,b)=>a.start-b.start);
  }
  let searchOpen=false,filters={category:categories[0].label,worker:'',from:'',to:'',search:''};
  function findEvidence(notes,filter){
    const search=filter.search.trim().toLowerCase();
    return notes.flatMap(note=>{
      const day=dateKey(note),month=day.slice(0,7);
      if(filter.worker&&note.worker!==filter.worker||filter.from&&(!month||month<filter.from)||filter.to&&(!month||month>filter.to))return [];
      return evidenceFor(note,filter.category).filter(p=>!search||[p.text,p.detail,note.worker,note.date,day].join(' ').toLowerCase().includes(search)).map(p=>({...p,note,day}));
    }).sort((a,b)=>b.day.localeCompare(a.day)||a.start-b.start);
  }
  function metadata(hit){return [hit.note.worker||'Worker not recorded',hit.day||hit.note.date||'Date not recorded',noteHours(hit.note)===null?'':number(noteHours(hit.note))+' hours',hit.kind].filter(Boolean).join(' · ');}
  async function exportEvidence(hits,scope,button){
    if(!hits.length)return;
    button.disabled=true;button.textContent='Preparing PDF…';
    try{
      const heading=scope.category+' evidence';
      const report='<!doctype html><html><body><h1>'+esc(heading)+'</h1><p class="meta">'+esc([scope.from||'All earlier months',scope.to||'All later months',scope.worker||'All workers',scope.search?'Search: '+scope.search:''].filter(Boolean).join(' · '))+'</p><p>'+hits.length+' matching passages or label records. Source wording is retained. Automatic keyword matches are not worker-selected evidence. '+(exampleMode?'Fictional example records.':'')+'</p>'+hits.map(h=>'<section><h3>'+esc(h.note.worker||'Worker not recorded')+' · '+esc(h.day||h.note.date||'Date not recorded')+'</h3><p class="meta">'+esc(h.kind)+(noteHours(h.note)===null?'':' · '+number(noteHours(h.note))+' hours')+'</p>'+(h.text?'<p>'+esc(h.text)+'</p>':'<p>No matching passage selected.</p>')+(h.detail?'<p>'+esc(h.detail)+'</p>':'')+'</section>').join('')+'</body></html>';
      const {buildRecordPdf}=await import('/record-pdf.js');const blob=await buildRecordPdf(report,true);
      const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='Georgia - '+scope.category+' evidence'+(scope.from?' '+scope.from:'')+(scope.to?' to '+scope.to:'')+'.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(error){console.error('Evidence PDF failed',error);alert('Could not create the evidence PDF. Please try again.');}
    finally{button.disabled=false;button.textContent='Download evidence PDF';}
  }
  function mountEvidence(){
    const layout=content.querySelector('.note-layout');if(view!=='notes'||!layout)return;
    const toolbar=document.querySelector('#notes-header-controls .notes-toolbar');if(!toolbar)return;
    const toggle=document.createElement('button');toggle.type='button';toggle.className='button secondary';toggle.textContent=searchOpen?'Back to shift notes':'Evidence search';toggle.setAttribute('aria-pressed',String(searchOpen));toolbar.append(toggle);
    toggle.addEventListener('click',()=>{searchOpen=!searchOpen;window.notes();});
    if(!searchOpen)return;layout.style.display='none';
    const panel=document.createElement('section');panel.className='panel';panel.id='evidence-search-panel';
    const notes=records(),workers=[...new Set(notes.map(n=>n.worker).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    panel.innerHTML='<div class="panel-head"><h2>Evidence search</h2></div><p class="muted">Search across all loaded months, with exact worker highlights and separately identified keyword matches.</p><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:end"><label class="form-field" style="min-width:155px"><span>Support category</span><select data-evidence-field="category">'+categories.map(c=>'<option value="'+esc(c.label)+'" '+(c.label===filters.category?'selected':'')+'>'+esc(c.label)+'</option>').join('')+'</select></label><label class="form-field"><span>Worker</span><select data-evidence-field="worker"><option value="">All workers</option>'+workers.map(name=>'<option value="'+esc(name)+'" '+(name===filters.worker?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label><label class="form-field"><span>From month</span><input type="month" data-evidence-field="from" value="'+esc(filters.from)+'"></label><label class="form-field"><span>To month</span><input type="month" data-evidence-field="to" value="'+esc(filters.to)+'"></label><label class="form-field" style="flex:1;min-width:140px"><span>Search passages</span><input type="search" data-evidence-field="search" placeholder="Keyword or detail" value="'+esc(filters.search)+'"></label><button type="button" class="button" data-evidence-export>Download evidence PDF</button></div><p role="status" class="muted" data-evidence-count></p><div data-evidence-results style="display:grid;gap:10px"></div>';
    const results=panel.querySelector('[data-evidence-results]'),count=panel.querySelector('[data-evidence-count]'),button=panel.querySelector('[data-evidence-export]');let hits=[];
    function draw(){
      hits=findEvidence(notes,filters);const invalid=filters.from&&filters.to&&filters.from>filters.to;
      count.textContent=invalid?'Choose an end month on or after the start month.':hits.length+' matching passages or label records across '+new Set(hits.map(h=>h.note)).size+' shift notes.';button.disabled=invalid||!hits.length;
      const colour=categories.find(c=>c.label===filters.category)?.colour||'#16777e';
      results.innerHTML=invalid?'':hits.map((h,index)=>'<article style="border-left:3px solid '+colour+';padding:10px 12px;background:#f5f8fa;border-radius:5px"><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between"><small class="muted">'+esc(metadata(h))+'</small>'+(h.note.row!=null?'<button type="button" class="textbutton" data-evidence-open="'+index+'">Open full note</button>':'')+'</div><p style="white-space:pre-wrap;margin:6px 0">'+esc(h.text||'No matching passage selected.')+'</p>'+(h.detail?'<p style="white-space:pre-wrap;margin:5px 0 0;background:color-mix(in srgb,'+colour+' 19%,white);padding:5px;border-radius:3px">'+esc(h.detail)+'</p>':'')+'</article>').join('')||'<p>No matching evidence in the loaded notes.</p>';
    }
    panel.querySelectorAll('[data-evidence-field]').forEach(field=>field.addEventListener(field.type==='search'?'input':'change',()=>{filters[field.dataset.evidenceField]=field.value;draw();}));
    button.addEventListener('click',()=>exportEvidence(hits.slice(),{...filters},button));
    results.addEventListener('click',event=>{const target=event.target.closest('[data-evidence-open]');if(!target)return;const note=hits[Number(target.dataset.evidenceOpen)]?.note;if(!note)return;searchOpen=false;notesAllMonths=true;noteDay='';query='';noteWorkers=[];noteCategories=[];evidenceSupports=[];supportCategory='';noteDayLabelFilter='';selected=note.row;window.notes();});
    layout.before(panel);draw();
  }
  const originalNotes=window.notes;
  window.notes=function(){const result=originalNotes.apply(this,arguments);mountEvidence();return result;};

  // Handle the page if it was rendered before this bundle finished loading.
  if(view==='support')mountPatterns();if(view==='notes')mountEvidence();
})();
