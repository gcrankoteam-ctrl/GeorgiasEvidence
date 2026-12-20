const calendarSavedRefreshTimers=[];
let calendarRenameVerification=null;
function calendarCheckRenamedEvent(calendar){
 const pending=calendarRenameVerification;if(!pending||calendar?.monthKey!==pending.month)return;
 const updated=(calendar.events||[]).find(event=>String(event.id)===pending.id);
 const normal=value=>String(value||'').replace(/\baway\b/gi,'').replace(/^[\s:()\-]+|[\s:()\-]+$/g,'').trim().toLowerCase();
 const matches=value=>pending.away?normal(value)===normal(pending.title):String(value||'').trim()===pending.title;
 if(updated&&matches(updated.title)&&(!pending.away||!updated.originalPerson||matches(updated.originalPerson))){
  calendarLastSaveMessage='Name updated in Google Calendar.';calendarRenameVerification=null;
 }else{
  pending.attempts++;calendarLastSaveMessage=pending.attempts>=4?'Google Calendar has not confirmed the renamed event. Check the event before trying again.':'Rename submitted. Waiting for Google Calendar to return the updated name.';
 }
 document.querySelectorAll('.calendar-save-feedback').forEach(el=>el.textContent=calendarLastSaveMessage);
}
function calendarRefreshAfterSavedChange(month){
 calendarSavedRefreshTimers.splice(0).forEach(clearTimeout);
 for(const delay of [60000,120000,240000])calendarSavedRefreshTimers.push(setTimeout(()=>{
  if(exampleMode||view!=='calendar'||journalLoading||data?.calendar?.monthKey!==month)return;
  if(document.getElementById('calendar-entry')?.open||document.getElementById('calendar-input-panel')?.open)return;
  loadGoogleCalendarMonth(month);
 },delay));
}
const calendarEventDrafts=new Map();
const calendarDraftStorageKey='support-calendar-event-drafts-v1';
function persistCalendarEventDrafts(){
 try{localStorage.setItem(calendarDraftStorageKey,JSON.stringify([...calendarEventDrafts]));}
 catch(error){console.warn('Calendar draft could not be stored on this device.',error);}
}
try{
 const saved=JSON.parse(localStorage.getItem(calendarDraftStorageKey)||'[]');
 if(Array.isArray(saved))for(const item of saved){
  if(Array.isArray(item)&&item.length===2&&typeof item[0]==='string'&&item[1]&&typeof item[1]==='object'&&!Array.isArray(item[1])&&typeof item[1].requestId==='string')calendarEventDrafts.set(item[0],item[1]);
 }
}catch(error){console.warn('Calendar drafts could not be restored.',error);}

const calendarEventLabels={Appointment:'Appointment',Activity:'Activity',Additional:'Additional Shift',Changed:'Shift Time Change',Away:'Away',Cancelled:'Cancelled/Missed'};
function calendarEntryType(value){
 const aliases={'Additional Shift':'Additional','Additional shift':'Additional','Shift Time Change':'Changed','Changed shift':'Changed',Regular:'Additional',Support:'Additional',Missed:'Cancelled','Cancelled/Missed':'Cancelled','Non NDIS appointment':'Appointment',Outing:'Activity',Other:'Activity'};
 const type=aliases[value]||value;return Object.hasOwn(calendarEventLabels,type)?type:'Activity';
}
function calendarChoiceGroups(type,model=data?.calendar||{}){
 const unique=values=>[...new Set(values.map(v=>String(v||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const people=unique(model.peopleNames?.length?model.peopleNames:['Georgia',...(model.workerNames||[]),...workerNames()]);
 const appointments=unique(['Psychology','Speech pathology','Occupational therapy','Neurophysiotherapy','Physiotherapy',...(model.appointmentNames||[]),...(model.events||[]).filter(e=>/appointment/i.test(e.type||'')).map(e=>e.title)]).filter(name=>name.toLowerCase()!=='other');
 const activities=unique([...(model.activityNames||[]),...(model.events||[]).filter(e=>/activity|outing/i.test(e.type||'')).map(e=>e.title)]);
 if(type==='Activity')return [];
 if(type==='Appointment')return [{label:'Appointments',kind:'appointment',names:appointments}];
 if(type==='Cancelled')return [{label:'People',kind:'person',names:people},{label:'Appointments',kind:'appointment',names:appointments},{label:'Activities',kind:'activity',names:activities}];
 return [{label:'People',kind:'person',names:people}];
}
function calendarCoverPerson(value){return String(value||'').replace(/\s+MISSING NOTES?!?$/i,'').replace(/^away(?:\s*[-:]\s*|\s+)/i,'').replace(/\s*(?:[-:(]\s*)?\baway\)?\s*$/i,'').trim();}
function calendarCoverShifts(events,replacement){
 const normal=value=>calendarCoverPerson(value).toLowerCase();
 return (events||[]).filter(e=>e.id&&/regular|support|additional|changed|shift|away/i.test(e.type||'')&&!/appointment|activity|outing|cancel|missed/i.test(e.type||'')&&normal(e.title)!==normal(replacement)).sort((a,b)=>a.day.localeCompare(b.day)||String(a.time||'').localeCompare(String(b.time||'')));
}
function calendarCoverOnDay(shift,day){return /away/i.test(shift.type||'')?day>=shift.day&&day<=(shift.until||shift.day):shift.day===day;}
function calendarCoverSelection(shifts,day,current){const matching=(shifts||[]).filter(shift=>calendarCoverOnDay(shift,day));return matching.some(shift=>shift.id===current)?current:matching.length===1?matching[0].id:'';}
function calendarCoverTimes(shift,day,events=[],roster=[]){
 const valid=e=>e&&/^\d{2}:\d{2}$/.test(String(e.time||''))&&Number(e.hours)>0&&Number(e.hours)<24;
 if(!/away/i.test(shift.type||''))return shift;
 const original={time:shift.originalTime,hours:shift.originalHours};
 if(valid(original))return original;
 const normal=value=>calendarCoverPerson(value).toLowerCase();
 const matches=events.filter(e=>e.id!==shift.id&&e.day===day&&/regular|support|additional|changed|shift/i.test(e.type||'')&&!/away|appointment|activity|outing|cancel|missed/i.test(e.type||'')&&normal(e.title)===normal(shift.title)&&valid(e));
 const times=[...new Map(matches.map(e=>[e.time+'|'+Number(e.hours),e])).values()];
 if(times.length===1)return times[0];
 if(valid(shift))return shift;
 const weekday=new Date(day+'T12:00:00Z').getUTCDay()||7;
 const usual=roster.filter(e=>Number(e.weekday)===weekday&&normal(e.worker)===normal(shift.title)&&valid(e));
 const unique=[...new Map(usual.map(e=>[e.time+'|'+Number(e.hours),e])).values()];
 return unique.length===1?unique[0]:null;
}
function calendarCoverAutoFill(shift,day,defaults={},events=[],roster=[]){const away=/away/i.test(shift.type||''),date=away&&day?day:shift.day,timed=calendarCoverTimes(shift,date,events,roster);return {day:date,until:away?date:shift.until||date,allDay:away?false:shift.allDay===true,time:away?timed?.time||defaults.time||'09:00':shift.allDay?'':shift.time||'',hours:away?timed?.hours??defaults.hours??1:shift.allDay?'':shift.hours??'',coverEventId:shift.id,coverEtag:shift.etag||''};}
function calendarChoiceValue(value){const at=String(value||'').indexOf('::');return at<0?{kind:'',title:''}:{kind:value.slice(0,at),title:value.slice(at+2)};}
function calendarEventDateField(name,label,value){
 return `<label class="form-field calendar-date-field ${name==='day'?'wide':''}" ${name==='until'?'data-field="until"':name==='originalDate'?'data-field="original-date"':''}><span>${esc(label)}</span><div class="support-date-display"><input name="${name}" class="support-date-editable" type="date" value="${esc(value||'')}" ${name==='day'?'required':''} aria-label="${esc(label)}" oninput="updateSupportDateDisplay(this)"><span class="support-date-readable" aria-hidden="true">${esc(formatSupportDate(value))}</span></div></label>`;
}
function calendarCoverLabel(shift){
 const date=new Date(shift.day+'T12:00:00Z');
 const weekday=new Intl.DateTimeFormat('en-AU',{weekday:'long',timeZone:'UTC'}).format(date);
 return calendarCoverPerson(shift.title)+' - '+weekday+(/away/i.test(shift.type||'')?' (Away)':'');
}
function calendarCoverOptions(shifts){
 const repeated=shifts.some((e,i)=>shifts.slice(0,i).some(other=>calendarCoverLabel(other)===calendarCoverLabel(e)));
 const option=e=>{const colour=workerColour(calendarCoverPerson(e.title));return `<option value="${esc(e.id)}" style="background-color:${esc(colour[0])};color:${esc(colour[1])}">${esc(calendarCoverLabel(e))}</option>`;};
 if(!repeated)return shifts.map(option).join('');
 const groups=new Map();for(const shift of shifts){const week=Math.ceil(Number(shift.day.slice(8))/7);if(!groups.has(week))groups.set(week,[]);groups.get(week).push(shift);}
 return [...groups].map(([week,events])=>`<optgroup label="Week ${week}">${events.map(option).join('')}</optgroup>`).join('');
}
// One day-level source of truth for event, label and note placement.
// Use actual shift identity rather than requiring exactly one raw calendar row.
function calendarWorkerKey(value){
 const raw=String(value||'').replace(/\bMISSING NOTES?!?\b/gi,'').trim()
  .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 return raw==='elana'?'ela':raw==='craig'?'mr pea':raw;
}
function calendarWorkerMatch(a,b){
 const x=calendarWorkerKey(a),y=calendarWorkerKey(b);
 return Boolean(x&&y&&(x===y||x.startsWith(y+' ')||y.startsWith(x+' ')));
}
function calendarDayDisplayModel(day){
 const date=calendarDateKey(Number(day.number));
 const rawNotes=(data?.calendar?.supportNotes||[]).filter(n=>String(n.day||'')===date);
 const rawEvents=(data?.calendar?.events||[]).filter(e=>
  !calendarStatusKind(e)&&date>=String(e.day||'')&&date<=String(e.until||e.day||''));
 const metadata=Object.values(day.lineMetadata||{});
 const isShift=event=>{
  const type=String(event.type||'').toLowerCase();
  if(/appointment|activity|outing|away|cancelled|canceled|missed/.test(type))return false;
  if(/regular|support|additional|changed|shift/.test(type))return true;
  const linked=metadata.filter(m=>String(m.eventId||'')===String(event.id||''));
  if(linked.some(m=>m.isShift===true||/regular|support|additional|changed|shift/i.test(String(m.type||''))))return true;
  if(linked.some(m=>m.isShift===false||/appointment|activity|outing/i.test(String(m.type||''))))return false;
  return rawNotes.some(n=>calendarWorkerMatch(n.worker,event.title));
 };
 const duplicateKey=(event,index)=>{
  if(!isShift(event))return 'event:'+String(event.id||index);
  const time=String(event.time||'').trim();
  const hours=Number(event.hours);
  // Unknown times may be separate shifts, so do not merge them by name.
  if(!time||!Number.isFinite(hours)||hours<=0)return 'shift-id:'+String(event.id||index);
  return ['shift',calendarWorkerKey(event.title),event.day,time,hours.toFixed(2)].join('|');
 };
 const rank=event=>{
  const type=String(event.type||'').toLowerCase();
  const primary=/regular|support/.test(type)?3:/additional|changed|shift/.test(type)?2:1;
  return primary*100+Number(Boolean(event.canEdit))*10+
   Number(Boolean(String(event.description||event.details||'').trim()));
 };
 const byKey=new Map();
 rawEvents.forEach((event,index)=>{
  const key=duplicateKey(event,index),current=byKey.get(key);
  if(!current||rank(event)>rank(current))byKey.set(key,event);
 });
 const events=[...byKey.values()];
 const shifts=events.filter(isShift);
 const notesByEvent=new Map(shifts.map(e=>[e,[]]));
 const labelsByEvent=new Map(shifts.map(e=>[e,[]]));
 const noteOwners=new Map(),unassignedNotes=[],seenNotes=new Set();
 const findShift=(worker,hours)=>{
  const possible=shifts.filter(e=>calendarWorkerMatch(e.title,worker));
  if(possible.length===1)return possible[0];
  const duration=Number(hours);
  if(possible.length>1&&Number.isFinite(duration)&&duration>0){
   const timed=possible.filter(e=>Number.isFinite(Number(e.hours))&&Math.abs(Number(e.hours)-duration)<0.05);
   if(timed.length===1)return timed[0];
  }
  return null;
 };
 for(const note of rawNotes){
  // A distinct Sheet row is a distinct note, even when the wording matches.
  // Only collapse the same row repeated in the calendar response.
  const noteKey=note.row!=null?'row:'+String(note.row):
   ['unidentified',calendarWorkerKey(note.worker),String(note.text||'').trim(),
    String(note.hours||'')].join('|');
  if(seenNotes.has(noteKey))continue;
  seenNotes.add(noteKey);
  const owner=findShift(note.worker,note.hours);
  if(owner){notesByEvent.get(owner).push(note);noteOwners.set(note,owner);}
  else unassignedNotes.push(note);
 }
 const assignedLabels=new Set(),unassignedLabels=[];
 for(const label of [...new Set(day.supportLabels||[])]){
  const sources=day.supportLabelSources?.[label]||[];
  const targets=new Set();
  if(sources.length){
   for(const source of sources){
    // Prefer the actual note row, then a unique worker match.
    let match=null;
    if(source.row!=null){
     const note=rawNotes.find(n=>String(n.row)===String(source.row));
     if(note)match=noteOwners.get(note)||findShift(note.worker,note.hours);
    }
    if(!match)match=findShift(source.worker,null);
    if(match)targets.add(match);
   }
  }else{
   const linked=[...new Set(noteOwners.values())];
   if(rawNotes.length===1&&linked.length===1)targets.add(linked[0]);
   else if(shifts.length===1)targets.add(shifts[0]);
  }
  if(targets.size){
   assignedLabels.add(String(label).trim());
   for(const event of targets){
    const list=labelsByEvent.get(event);
    if(list&&!list.includes(label))list.push(label);
   }
  }else unassignedLabels.push(label);
 }
 // Ordinary day belongs with the other wellbeing labels inside its shift.
 // Every wellbeing answer must explicitly be Usual; blanks never qualify.
 const wellbeingKeys=['mood','swallowing','anxiety','energy','cognition','pain'];
 for(const shift of shifts){
  const shiftNotes=notesByEvent.get(shift)||[];
  if(!shiftNotes.length||!shiftNotes.every(note=>{
   const answers=note.wellbeing&&typeof note.wellbeing==='object'?note.wellbeing:note;
   return wellbeingKeys.every(key=>String(answers[key]??'').trim().toLowerCase()==='usual');
  }))continue;
  const labels=labelsByEvent.get(shift);
  if(!labels.some(label=>String(label).trim().toLowerCase()==='ordinary day'))labels.unshift('Ordinary day');
  assignedLabels.add('Ordinary day');
 }
 return {events,shifts,notesByEvent,labelsByEvent,unassignedNotes,
  assignedLabels,unassignedLabels};
}
function calendarStatusKind(event){
 const type=String(event.type||'').trim().toLowerCase();
 if(/away/.test(type))return 'away';
 if(/missed/.test(type))return 'missed';
 if(/cancelled|canceled/.test(type))return 'cancelled';
 return '';
}
function calendarStatusEvents(day){
 const date=calendarDateKey(Number(day.number));
 return (data?.calendar?.events||[]).filter(e=>calendarStatusKind(e)&&date>=String(e.day||'')&&date<=String(e.until||e.day||''));
}
function calendarAwayEvents(day){return calendarStatusEvents(day).filter(e=>calendarStatusKind(e)==='away');}
function calendarAwayDateRange(event){
 const fmt=value=>{
  const date=new Date(String(value||'')+'T12:00:00Z');
  if(!Number.isFinite(date.getTime()))return String(value||'');
  const weekday=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][date.getUTCDay()];
  const shortened=weekday==='Thursday'?'Thurs':weekday;
  const day=date.getUTCDate(),month=new Intl.DateTimeFormat('en-AU',{month:'short',timeZone:'UTC'}).format(date);
  return shortened+', '+day+' '+month;
 };
 const start=fmt(event.day),end=fmt(event.until||event.day);
 return String(event.until||event.day)===String(event.day)?start:start+' to '+end;
}
function calendarAwayAboveEvents(day){
 const entries=calendarStatusEvents(day);
 if(!entries.length)return '';
 return '<section class="calendar-away-list" aria-label="Absences and cancellations">'+entries.map(e=>{
  const kind=calendarStatusKind(e),status=kind==='away'?'away':kind==='missed'?'missed':'cancelled';
  const name=String(e.title||'').trim();
  const title=/(?:^|\s)(?:away|missed|cancelled|canceled)(?:$|\s)/i.test(name)?name:(name?name+' '+status:status[0].toUpperCase()+status.slice(1));
  // The Google Calendar description can contain generated labels or metadata
  // without a human note. Keep only real, nonempty detail lines.
  const raw=String(e.description||e.details||e.notes||'');
  const note=raw.split(/\r?\n/).map(line=>line.trim())
   .filter(line=>line&&!/^(?:away|missed|cancelled|canceled|no notes?|none|website label:\s*(?:away|missed|cancelled(?:\/missed)?))$/i.test(line))
   .map(line=>line.replace(/^(?:away|missed|cancelled|canceled)\s*[:\-]\s*/i,'').trim())
   .filter(Boolean).join('\n');
  return '<article class="calendar-away-card calendar-detail-'+kind+'"><p class="calendar-away-name">'+esc(title)+'</p><p class="calendar-away-range">'+esc(calendarAwayDateRange(e))+'</p>'+(note?'<p class="calendar-away-description">'+esc(note)+'</p>':'')+calendarRenameButton(e)+'</article>';
 }).join('')+'</section>';
}

function calendarDetailNoteKey(value){
 return String(value||'').toLowerCase().replace(/\u00a0/g,' ')
  .replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'');
}
function calendarDetailTextBlocks(description,notes,labels){
 const labelKeys=new Set((labels||[]).map(calendarDetailNoteKey));
 const clean=value=>String(value||'').split(/\r?\n/)
  .filter(line=>!labelKeys.has(calendarDetailNoteKey(line))
   && !/^(?:shift notes|details and notes)$/i.test(line.trim()))
  .join('\n').trim();
 const blocks=[];
 for(const raw of [description,...(notes||[]).map(n=>n.text)]){
  const value=clean(raw),key=calendarDetailNoteKey(value);
  if(!key)continue;
  if(blocks.some(item=>item.key===key||(key.length>=40&&item.key.includes(key))))continue;
  for(let i=blocks.length-1;i>=0;i--)
   if(blocks[i].key.length>=40&&key.includes(blocks[i].key))blocks.splice(i,1);
  blocks.push({key,value});
 }
 return blocks.map(item=>item.value);
}
function calendarDetailLabelColor(day,label){
 if(calendarNoteAppointmentFunding(day,label))return '#082a66';
 // Match the existing Ordinary day legend blue, even if a stale line style exists.
 if(String(label||'').trim().toLowerCase()==='ordinary day')return '#347fba';
 const entry=day?.lineStyles?.[label]||day?.lineStyles?.[String(label).trim()];
 const colour=String(entry?.color||'');
 if(/^#[a-f0-9]{6}$/i.test(colour))return colour;
 const lower=String(label||'').toLowerCase();
 if(/rough day|pain|swallowing risk/.test(lower))return '#d32f2f';
 if(/mediocre|worse day|worse mood/.test(lower))return '#ff8800';
 if(/good day/.test(lower))return '#387c3b';
 if(/social|outing|walk|errands|grocer/.test(lower))return '#9a5fa8';
 return '#133f52';
}
// Funding is determined by appointment discipline, not support attendance.
function calendarAppointmentFunding(type, title) {
 const kind=String(type||'').trim().toLowerCase();
 const name=String(title||'').trim().toLowerCase();
 const funded=/\b(?:psychology|psychologist|physio|physiotherapy|physiotherapist|neuro[ -]?physio(?:therapy|therapist)?|occupational therap(?:y|ist)|ot|speech(?: pathology| pathologist| therapy| therapist)?)\b/.test(name) ||
  /^(?:psych|rebecca(?: somervaille)?|angela(?: mcmahon)?)$/.test(name);
 const medical=/\b(?:appointment|psychiatr(?:y|ist)|crisis team|doctor|dr|gp|dentist|specialist|hospital|clinic|urgent care|emergency department|emergency room|medical|nurse)\b/.test(name);
 if(!/appointment|non[ -]?ndis/.test(kind)&&!((!kind||kind==='other')&&(funded||medical)))return '';
 return funded?'funded-appointment':'nonfunded-appointment';
}
// Appointments recorded inside a shift note use the same discipline rule.
function calendarNoteAppointmentFunding(day,label) {
 if(!(day?.supportLabels||[]).includes(String(label)))return '';
 const sources=day.supportLabelSources?.[label]||[];
 const date=calendarDateKey(Number(day.number));
 const key=value=>String(value||'').trim().toLowerCase().replace(/^(?:appointment|appt)\s*[:\-]\s*/,'').replace(/[^a-z0-9]+/g,' ').trim();
 const wanted=key(label);
 if(!wanted)return '';
 const notes=(data?.calendar?.supportNotes||[]).filter(note=>String(note.day||'')===date&&
  (!sources.length||sources.some(source=>source.row!=null&&note.row!=null&&String(source.row)===String(note.row)||source.row==null&&calendarWorkerMatch(source.worker,note.worker))));
 const matching=notes.find(note=>{const appointment=key(note.appointment);return appointment&&(appointment===wanted||appointment.startsWith(wanted+' ')||wanted.startsWith(appointment+' '));});
 return matching?calendarAppointmentFunding('Appointment',matching.appointment):calendarAppointmentFunding('',label);
}
function calendarActivityHeading(type,support){
 const activity=/^(?:activity|outing|other activity|other activities)$/i.test(String(type||'').trim());
 if(!activity)return '';
 const status=String(support||'').trim().toLowerCase();
 return (status==='supported'?'Supported ':status==='unsupported'?'Unsupported ':'')+'Activity';
}
function calendarEventInputs(day){
 const model=calendarDayDisplayModel(day);
 const events=model.events;
 const label=(name,value)=>String(value??'').trim()?'<div class="calendar-event-detail-row"><dt>'+esc(name)+'</dt><dd>'+esc(String(value))+'</dd></div>':'';
 const formatDate=value=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return String(value||'');
  return new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
 };
 const display=e=>{
  const rawType=String(e.type||'').trim();
  const isShift=model.shifts.includes(e);
  const type=isShift&&/^(regular|support|regular shift|support shift|other)$/i.test(rawType)?'Regular Shift':calendarEventLabels[calendarEntryType(rawType)]||rawType||'Event';
  const time=e.allDay?'All day':[String(e.time||'').trim(),Number(e.hours)>0?Number(e.hours)+' '+(Number(e.hours)===1?'hour':'hours'):''].filter(Boolean).join(', ');
  const period=e.until&&e.until!==e.day?formatDate(e.day)+' to '+formatDate(e.until):formatDate(e.day);
  const activityHeading=calendarActivityHeading(rawType,e.support);
  const isActivity=Boolean(activityHeading);
  const appointmentFunding=calendarAppointmentFunding(rawType,e.title);
  const isAppointment=Boolean(appointmentFunding);
  // Event name, type and time are already in the heading.
  const rows=isShift?label('Support',e.support):
   isActivity||isAppointment?'':label('Type',type)+label('Date',period)+label('Time',time)+label('Support',e.support);
  // Strip only generated category-only lines, keeping meaningful notes.
  const rawDescription=String(e.description||e.details||'');
  const description=(isActivity||isAppointment?rawDescription.split(/\r?\n/)
   .filter(line=>!/^(?:activity|outing|appointment|non[ -]?ndis appointment|non[ -]?funded appointment|website label:\s*(?:activity|outing|appointment))$/i.test(line.trim()))
   .join('\n'):rawDescription).trim();
  const notes=model.notesByEvent.get(e)||[];
  const labels=[...new Set(model.labelsByEvent.get(e)||[])];
  const labelMarkup=labels.map(value=>'<p class="calendar-shift-wellbeing-label" style="--calendar-label-color:'+
   calendarDetailLabelColor(day,value)+';--calendar-label-style:'+(calendarNoteAppointmentFunding(day,value)==='nonfunded-appointment'?'dotted':'solid')+'">'+esc(value)+'</p>').join('');
  const textMarkup=calendarDetailTextBlocks(description,notes,labels)
   .map(text=>'<p class="calendar-detail-note-text">'+esc(text)+'</p>').join('');
  const editButtons=data?.calendar?.canEditNotes?
   [...new Set(notes.filter(n=>String(n.text||'').trim()).map(n=>Number(n.row))
    .filter(row=>Number.isInteger(row)&&row>=2))]
   .map(row=>'<button type="button" class="button secondary" onclick="openSupportNoteInput('+row+')">Edit shift note</button>')
   .join(''):'';
  const detailsMarkup=labelMarkup+textMarkup+editButtons;
  const supported=String(e.support||'').trim().toLowerCase()==='supported';
  const displayTitle=String(e.title||'Untitled event').trim().replace(/^Rebecca(?:\s*-\s*Psychology)?$/i,'Rebecca - Psychology');
  const borderType=appointmentFunding?appointmentFunding:!isShift&&/^(?:activity|outing|other|other activity|other activities)$/i.test(rawType)?(/^(?:activity|outing)$/i.test(rawType)&&supported?'supported-activity':'other-activity'):isShift&&/^(regular|support|regular shift|support shift|other)$/i.test(rawType)?'shift':/^(additional|additional shift)$/i.test(rawType)?'additional':/^(changed|shift time change)$/i.test(rawType)?'changed':/^(cancelled|missed)$/i.test(rawType)?rawType.toLowerCase():'shift';
  return '<article class="calendar-event-detail-card calendar-detail-'+borderType+'"><h4 class="calendar-event-detail-heading">'+esc(displayTitle)+'</h4><p class="calendar-event-detail-meta">'+esc(activityHeading||type)+' · '+esc(time||period)+'</p>'+(rows?'<dl class="calendar-event-detail-list">'+rows+'</dl>':'')+(detailsMarkup?'<div class="calendar-event-note calendar-detail-notes"><h5>Details and notes</h5>'+detailsMarkup+'</div>':'')+(e.canEdit?'<div class="calendar-event-actions" style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="button secondary" onclick="openGoogleCalendarInput(\'\','+esc(JSON.stringify(String(e.id||'')))+')">Edit event</button>'+calendarRenameButton({...e,isShift})+(calendarCanCancelEvent(e)?'<button type="button" class="button secondary" onclick="openCalendarCancellation('+esc(JSON.stringify(String(e.id)))+','+isShift+')">Cancel event</button>':'')+(isShift?calendarAwayButton(e,Number(day.number)):'')+'</div>':'')+'</article>';
 };
 return events.length?'<section class="panel calendar-event-details-panel" style="margin-top:16px"><h3>Events ('+events.length+')</h3>'+events.map(display).join('')+'</section>':'';
}
// Clicking the backdrop dismisses calendar popups, but not an active save.
// Using the dialog bounds avoids closing on clicks in its internal padding.
function calendarBackdropClick(event){
 const dialog=event.target;
 if(!dialog || !['calendar-day-detail','calendar-entry'].includes(dialog.id) || !dialog.open)return;
 const bounds=dialog.getBoundingClientRect();
 const outside=event.clientX<bounds.left||event.clientX>bounds.right||
  event.clientY<bounds.top||event.clientY>bounds.bottom;
 if(!outside)return;
 if(dialog.id==='calendar-entry'&&dialog.querySelector('form[data-saving="true"]'))return;
 dialog.close();
}
document.addEventListener('click',calendarBackdropClick);

function calendarInputDialog(title,body){
 document.getElementById('calendar-day-detail')?.close();
 const dialog=document.getElementById('calendar-entry');
 dialog.innerHTML=`<div class="panel-head"><h2>${esc(title)}</h2><button class="textbutton" type="button" onclick="document.getElementById('calendar-entry').close()">Close</button></div>${body}`;
 if(!dialog.open)dialog.showModal();return dialog;
}
// Name-only edits use the existing event save with its original ID and ETag.
// Worker names identify regular shifts; those stay in the roster/edit flow.
// Renaming a real Away event changes the person to whom the absence applies.
function calendarCanRenameEvent(event){
 if(!event?.canEdit||!event.id||!event.etag||event.derivedAwayCancellation)return false;
 const type=String(event.type||'').trim();
 if(/^away$/i.test(type))return true;
 if(event.isShift===true)return false;
 if(/^(?:appointment|non[ -]?ndis appointment|activity|outing|other activit(?:y|ies))$/i.test(type))return true;
 if(/^other$/i.test(type)&&event.isShift===false)return true;
 return /^(?:cancelled(?:\/missed)?|canceled|missed)$/i.test(type)&&/^(?:appointment|activity|outing)$/i.test(String(event.originalEventType||''));
}
function calendarRenameButton(event){
 return calendarCanRenameEvent(event)?'<button type="button" class="button secondary" onclick="openCalendarRename('+esc(JSON.stringify(String(event.id)))+')">Rename</button>':'';
}
function calendarRenameInput(item,name,requestId){
 if(!calendarCanRenameEvent(item))throw Error('Refresh the calendar before renaming this event.');
 const title=String(name||'').trim();
 if(!title||title.length>200)throw Error('Enter an event name of up to 200 characters.');
 const allDay=item.allDay===true,away=/^away$/i.test(String(item.type||''));
 // Preserve the original category, timing, support and details, including
 // all-day ranges and cancellation metadata. Do not create a replacement.
 return {
  id:item.id,etag:item.etag,scheduleVersion:item.scheduleVersion||'',requestId,
  title,type:item.type,day:item.day,until:allDay||away?item.until||item.day:item.day,
  allDay,time:allDay?'':item.time||'',hours:allDay?'':item.hours,
  support:item.support||'',
  description:String(item.description||item.details||'').split(/\r?\n/).filter(line=>!/^Website label:\s*/i.test(line)).join('\n'),
  originalDate:item.originalDate||item.day,originalPerson:away?title:item.originalPerson||item.title,
  originalEventType:item.originalEventType||'',covering:false,coverEventId:'',coverEtag:''
 };
}
function openCalendarRename(id){
 let item=(data?.calendar?.events||[]).find(e=>String(e.id)===String(id));
 if(item&&/^other$/i.test(String(item.type||''))&&item.isShift!==false){
  const day=(data?.calendar?.days||[]).find(d=>calendarDateKey(Number(d.number))===item.day);
  if(day){const model=calendarDayDisplayModel(day);const selected=model.events.find(e=>String(e.id)===String(id));if(selected)item={...item,isShift:model.shifts.includes(selected)};}
 }
 if(!calendarCanRenameEvent(item))return;
 const old=String(item.title||'').trim();
 const away=/^away$/i.test(String(item.type||''));
 const explanation=away?'Change who is marked as away. This changes which shifts the absence rule affects. The away dates and details stay the same.':'Change the event name only. The date, time, category and details stay the same.';
 const dialog=calendarInputDialog(away?'Rename away event':'Rename event',`<form class="form-grid calendar-event-form"><p class="wide">${esc(explanation)}</p><label class="form-field wide"><span>Event name</span><input name="title" type="text" value="${esc(old)}" maxlength="200" required></label><p class="wide" role="status" id="direct-result"></p><div class="wide" style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="button secondary" onclick="this.closest('dialog').close()">Keep name</button><button class="button" type="submit">Save name</button></div></form>`);
 const form=dialog.querySelector('form'),field=form.elements.namedItem('title'),status=form.querySelector('#direct-result');
 field.focus();field.select();
 let submittedName='',requestId='';
 form.onsubmit=event=>{
  event.preventDefault();if(!form.reportValidity())return;
  const name=field.value.trim();
  if(name===old){status.textContent='The event name is unchanged.';return;}
  if(name!==submittedName){submittedName=name;requestId=crypto.randomUUID();}
  try{
   const input=calendarRenameInput(item,name,requestId);
   saveCalendarInput(form,'SUPPORT_APP_calendarEventSave',input,()=>{
    calendarRenameVerification={id:String(item.id),title:name,away,month:data?.calendar?.monthKey||String(item.day||'').slice(0,7),requestId,attempts:0};
    calendarEventDrafts.delete(id);persistCalendarEventDrafts();
   });
  }catch(error){status.textContent=error.message;}
 };
}
// Cancellation uses the existing version-checked save, never a deletion.
function calendarCanCancelEvent(event){
 return Boolean(event?.canEdit&&event.id&&event.etag&&!calendarStatusKind(event));
}
// Away is a shift status, not a new event or a deletion.
function calendarAwayButton(event,dayNumber){
 if(!event?.canEdit||calendarStatusKind(event))return '';
 if(!event.id||!event.etag)return '<button type="button" class="button secondary" disabled title="Refresh the calendar before marking this shift away">Away</button>';
 return '<button type="button" class="button secondary" onclick="openCalendarAway('+esc(JSON.stringify(String(event.id)))+','+dayNumber+')">Away</button>';
}
function calendarAwayInput(item,requestId){
 const input=calendarCancellationInput(item,true,requestId);
 return {...input,type:'Away'};
}
function openCalendarAway(id,dayNumber){
 const item=(data?.calendar?.events||[]).find(event=>event.id===id);
 if(!calendarCanCancelEvent(item))return;
 const day=(data?.calendar?.days||[]).find(day=>Number(day.number)===Number(dayNumber));
 if(!day||!calendarDayDisplayModel(day).shifts.some(event=>event.id===id))return;
 const input=calendarAwayInput(item,crypto.randomUUID());
 const date=formatSupportDate(input.day)+(input.until!==input.day?' to '+formatSupportDate(input.until):'');
 const time=input.allDay?'':input.time?' at '+input.time:'';
 const dialog=calendarInputDialog('Mark away',`<form class="form-grid calendar-event-form"><p class="wide">Mark <strong>${esc(input.title)}</strong> as away for the shift on ${esc(date+time)}? The shift will stay in the calendar as Away and sync with Google Calendar.</p><p class="wide" role="status" id="direct-result"></p><div class="wide" style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="button secondary" onclick="this.closest('dialog').close()">Keep shift</button><button class="button" type="submit">Mark away</button></div></form>`);
 const form=dialog.querySelector('form');
 form.onsubmit=event=>{
  event.preventDefault();
  saveCalendarInput(form,'SUPPORT_APP_calendarEventSave',input,()=>{calendarEventDrafts.delete(id);persistCalendarEventDrafts();});
 };
}
function calendarCancellationInput(item,isShift,requestId){
 const rawType=String(item.type||'').trim();
 const originalEventType=isShift?'':calendarAppointmentFunding(rawType,item.title)?'Appointment':/appointment/i.test(rawType)?'Appointment':/activity|outing|other/i.test(rawType)?'Activity':'';
 const title=isShift?String(item.title||'').replace(/\s+(?:[·•-]\s*)?MISSING NOTES?!?\s*$/i,'').trim():String(item.title||'').trim();
 const description=String(item.description||item.details||'').split(/\r?\n/).filter(line=>!/^Website label:\s*/i.test(line)).join('\n');
 return {id:item.id,etag:item.etag,scheduleVersion:item.scheduleVersion||'',requestId,
  type:'Cancelled',title,day:item.day,until:item.allDay?item.until||item.day:item.day,
  allDay:item.allDay===true,time:item.allDay?'':item.time||'',hours:item.allDay?'':item.hours,
  originalDate:item.originalDate||item.day,originalPerson:item.originalPerson||title,originalEventType,
  support:'',description,covering:false,coverEventId:'',coverEtag:''};
}
function openCalendarCancellation(id,isShift=false){
 const item=(data?.calendar?.events||[]).find(event=>event.id===id);
 if(!calendarCanCancelEvent(item))return;
 const input=calendarCancellationInput(item,isShift,crypto.randomUUID());
 const date=formatSupportDate(input.day);
 const dialog=calendarInputDialog('Cancel event',`<form class="form-grid calendar-event-form"><p class="wide">Mark <strong>${esc(input.title)}</strong> on ${esc(date)} as cancelled? The event will stay in the calendar and sync with Google Calendar.</p><p class="wide" role="status" id="direct-result"></p><div class="wide" style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="button secondary" onclick="this.closest('dialog').close()">Keep event</button><button class="button" type="submit">Cancel event</button></div></form>`);
 const form=dialog.querySelector('form');
 form.onsubmit=event=>{
  event.preventDefault();
  saveCalendarInput(form,'SUPPORT_APP_calendarEventSave',input,()=>{calendarEventDrafts.delete(id);persistCalendarEventDrafts();});
 };
}

// The email tracker already has the actual sender's verified upcoming-week list.
// Copy only its visible event names and times, never the email's other content.
function calendarEmailUpcomingTracker(day){
 if(view!=='personal'||!/^\d{4}-\d{2}-\d{2}$/.test(String(day||'')))return null;
 const tracker=document.querySelector('#personal-space [data-weekly-preview-date]');
 const sunday=tracker?.dataset.weeklyPreviewDate;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(sunday||'')))return null;
 const next=new Date(Date.parse(sunday)+86400000);
 return Number.isFinite(next.getTime())&&next.toISOString().slice(0,10)===day?tracker:null;
}
function calendarEmailUpcomingRows(tracker){
 const frame=tracker?.querySelector('iframe.weekly-email-frame');
 if(!frame)return null;
 // A template is inert. Use it if the preview iframe has not finished loading.
 let root=frame.contentDocument;
 const heading=doc=>Array.from(doc?.querySelectorAll('div')||[]).find(el=>el.children.length===0&&el.textContent.trim()==='Upcoming Week');
 let title=heading(root);
 if(!title&&frame.getAttribute('srcdoc')){const template=document.createElement('template');template.innerHTML=frame.getAttribute('srcdoc');title=heading(template.content);}
 if(!title)return null;
 const groups=[];
 for(const group of Array.from(title.parentElement.children).slice(1)){
  if(group.tagName==='P'&&group.textContent.trim()==='No upcoming events listed.')return [];
  const events=Array.from(group.querySelectorAll('table a')).map(a=>({title:a.textContent.trim(),time:a.nextElementSibling?.textContent.trim()||'',url:a.getAttribute?.('href')||''})).filter(event=>event.title);
  if(events.length)groups.push({day:group.firstElementChild?.textContent.trim()||'',events});
 }
 return groups.length?groups:null;
}
function calendarEmailUpcomingMarkup(day,groups,items=[],editable=false){
 const fmt=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
 const end=new Date(Date.parse(day)+6*86400000);
 const range=fmt.format(new Date(day+'T12:00:00Z'))+' to '+fmt.format(end);
 const input=(group,event)=>{
  if(!editable||!event.url)return '';
  const previous=items.find(item=>item.eventUrl===event.url&&item.dayLabel===group.day)?.text||'';
  return '<details style="margin:4px 0 8px"><summary style="cursor:pointer">'+(previous?'Edit prelude':'Add prelude')+'</summary><label class="form-field" style="margin:8px 0"><span>Text before this event in Sunday email only</span><textarea rows="3" maxlength="400" data-email-prelude-text>'+esc(previous)+'</textarea></label><button type="button" class="button secondary" data-save-email-prelude data-event-url="'+esc(event.url)+'" data-event-day="'+esc(group.day)+'">Save prelude</button><p role="status" data-prelude-status style="margin:4px 0;font-size:12px"></p></details>';
 };
 const list=groups===null?'<p role="status">Upcoming email preview is not available yet. You can still add an event.</p>':!groups.length?'<p>No upcoming events listed.</p>':groups.map(group=>'<div style="padding:5px 0;border-top:1px solid #c9dbe1"><strong>'+esc(group.day)+'</strong>'+group.events.map(event=>'<div style="padding-left:8px">'+esc(event.title)+(event.time?', '+esc(event.time):'')+input(group,event)+'</div>').join('')+'</div>').join('');
 return '<section aria-label="Upcoming events" style="margin:0 0 15px;padding:10px;background:#eef6f8;border:1px solid #bdd4dc;border-radius:7px;font-size:14px"><strong>'+esc(range)+'</strong><div style="max-height:280px;overflow:auto;margin-top:4px">'+list+'</div></section>';
}
function openGoogleCalendarInput(day,id,options={}){
 const item=id?(data?.calendar?.events||[]).find(e=>e.id===id):null;if(id&&(!item||!item.canEdit))return;
 const emailWeek=!id&&!options.inline?calendarEmailUpcomingTracker(day):null;
 const preludeOptions=emailWeek&&typeof options.emailPrelude?.save==='function'?options.emailPrelude:null;
 const upcomingMarkup=groups=>calendarEmailUpcomingMarkup(day,groups,preludeOptions?.getItems?.()||[],!!preludeOptions);
 const draftKey=id||(emailWeek?'email-week:'+day:'new'),cached=calendarEventDrafts.get(draftKey);
 const draft=cached?{...cached}:item?{...item,sourceType:item.type,requestId:crypto.randomUUID()}:{day:day||melbourneToday(),until:day||melbourneToday(),title:'',type:emailWeek?'Activity':'Appointment',allDay:false,time:'09:00',hours:1,description:'',requestId:crypto.randomUUID()};
 if(day&&!id&&(!emailWeek||!cached)){draft.day=day;draft.until=day;}
 draft.type=calendarEntryType(draft.type);calendarEventDrafts.set(draftKey,draft);persistCalendarEventDrafts();
 const body=`<form id="${options.inline?'calendar-event-form':'direct-event-form'}" class="form-grid calendar-event-form"><label class="form-field wide"><span>Event label</span><select name="type">${Object.entries(calendarEventLabels).map(([value,label])=>`<option value="${value}" ${draft.type===value?'selected':''}>${label}</option>`).join('')}</select></label>${calendarEventDateField('day','Date',draft.day)}<label class="consent wide" data-field="covering"><input name="covering" type="checkbox" ${draft.covering?'checked':''}><span>Covering another person's shift</span></label><label class="form-field"><span data-field="title-label">Name</span><div class="event-name-control"><span class="event-name-badge" aria-hidden="true">?</span><select name="title" required></select><input name="titleText" type="text" maxlength="200" hidden disabled></div></label><label class="form-field wide" data-field="new-person" hidden><span>Name</span><input name="newPerson" type="text" maxlength="200" value="${esc(draft.newPerson||draft.title||'')}" placeholder="Name" disabled></label><label class="form-field wide" data-field="new-appointment" hidden><span>New appointment name</span><input name="newAppointment" maxlength="200" value="${esc(draft.title||'')}" disabled></label><label class="consent wide"><input name="allDay" type="checkbox" ${draft.allDay?'checked':''}><span>All day</span></label><label class="form-field wide" data-field="cover-shift"><span>Shift being covered</span><select name="coverEventId"><option value="">Choose the original shift</option></select></label>${calendarEventDateField('until','Until, inclusive',draft.until||draft.day)}<label class="form-field" data-field="time"><span>Start time</span><input name="time" type="time" step="900" value="${esc(draft.time||'09:00')}"></label><label class="form-field" data-field="hours"><span>Hours</span><input name="hours" type="number" min="0.25" max="24" step="0.25" value="${esc(draft.hours||'')}"></label><label class="form-field wide" data-field="support"><span>During a support shift?</span><select name="support"><option value="">Not recorded</option><option ${draft.support==='Supported'?'selected':''}>Supported</option><option ${draft.support==='Unsupported'?'selected':''}>Unsupported</option></select></label>${calendarEventDateField('originalDate','Original shift date',draft.originalDate||draft.day)}<details class="calendar-event-details wide"><summary>Add details</summary><label class="form-field"><span class="sr-only">Details</span><textarea name="description" maxlength="12000">${esc(draft.description||'')}</textarea></label></details><p class="wide" role="status" id="direct-result"></p><button class="button" type="submit">Save event</button></form>`;
 let host;
 if(options.inline&&document.getElementById('calendar-inline-host')){document.getElementById('calendar-day-detail')?.close();document.getElementById('calendar-input-panel').open=true;host=document.getElementById('calendar-inline-host');host.innerHTML='<h2>Add event or time away</h2>'+body;}
 else host=calendarInputDialog(item?'Edit calendar event':emailWeek?'Upcoming events':'Add calendar event',emailWeek?'<div data-email-upcoming-list>'+upcomingMarkup(calendarEmailUpcomingRows(emailWeek))+'</div><h3 style="margin:0 0 12px">Add event</h3>'+body:body);
 const form=host.querySelector('form'),field=name=>form.elements.namedItem(name),section=name=>form.querySelector('[data-field="'+name+'"]');
 const title=()=>field('type').value==='Activity'?field('titleText').value:calendarChoiceValue(field('title').value).title==='__new_person__'?field('newPerson').value:calendarChoiceValue(field('title').value).title==='__new__'?field('newAppointment').value:calendarChoiceValue(field('title').value).title;
 const remember=()=>{const values=Object.fromEntries(new FormData(form));calendarEventDrafts.set(draftKey,{...draft,...values,title:title(),allDay:field('allDay').checked,covering:field('covering').checked,coverEventId:field('coverEventId').value,requestId:draft.requestId});persistCalendarEventDrafts();};
 const paintName=()=>{const name=title(),colour=!String(name||'').trim()||field('type').value==='Activity'?['#ffffff','#345763']:workerColour(name);form.querySelector('.event-name-control').style.setProperty('--event-name-bg',colour[0]);form.querySelector('.event-name-control').style.setProperty('--event-name-ink',colour[1]);form.querySelector('.event-name-badge').textContent=workerInitials(name)||'?';};
 const updateTitle=initial=>{const type=field('type').value,previous=initial?draft.title:title(),groups=calendarChoiceGroups(type),activity=type==='Activity';section('title-label').textContent=type==='Appointment'?'Appointment':activity?'Activity':'Person or event';field('title').hidden=activity;field('title').disabled=activity;field('title').required=!activity;field('titleText').hidden=!activity;field('titleText').disabled=!activity;field('titleText').required=activity;
  field('titleText').value=activity?previous||'':field('titleText').value;
  field('title').innerHTML='<option value="">Specify</option>'+groups.map(g=>`<optgroup label="${g.label}">${g.names.map(name=>{const colour=workerColour(name);return `<option value="${esc(g.kind+'::'+name)}" style="background-color:${esc(colour[0])};color:${esc(colour[1])}">${esc(name)}</option>`;}).join('')}${g.kind==='person'?'<option value="person::__new_person__">Other person</option>':''}</optgroup>`).join('')+(type==='Appointment'?'<option value="appointment::__new__">Other</option>':'');
  const choice=[...field('title').options].find(o=>calendarChoiceValue(o.value).title===previous);if(choice)field('title').value=choice.value;else if(initial&&previous){if(type==='Appointment')field('title').value='appointment::__new__';else if(groups.some(g=>g.kind==='person'))field('title').value='person::__new_person__';}
  updateOther();paintName();
 };
 const updateOther=()=>{const other=field('type').value==='Appointment'&&calendarChoiceValue(field('title').value).title==='__new__';section('new-appointment').hidden=!other;field('newAppointment').disabled=!other;field('newAppointment').required=other;const person=calendarChoiceValue(field('title').value).title==='__new_person__'&&field('type').value!=='Activity';section('new-person').hidden=!person;field('newPerson').disabled=!person;field('newPerson').required=person;};
 const updateTimes=()=>{for(const name of ['day','until','originalDate'])updateSupportDateDisplay(field(name));const all=field('allDay').checked,type=field('type').value;section('until').hidden=!all;field('until').disabled=!all;section('time').hidden=all;section('hours').hidden=all;for(const name of ['time','hours']){field(name).disabled=all;field(name).required=!all;}section('support').hidden=!['Appointment','Activity'].includes(type);field('support').disabled=!['Appointment','Activity'].includes(type);section('original-date').hidden=type!=='Changed';field('originalDate').disabled=type!=='Changed';field('originalDate').required=type==='Changed';section('covering').hidden=type!=='Additional';field('covering').disabled=type!=='Additional';section('cover-shift').hidden=type!=='Additional'||!field('covering').checked;field('coverEventId').disabled=section('cover-shift').hidden;field('coverEventId').required=!section('cover-shift').hidden;};
 const applyCover=()=>{const shift=(data?.calendar?.events||[]).find(e=>e.id===field('coverEventId').value);if(!shift)return;const fill=calendarCoverAutoFill(shift,field('day').value,{time:field('time').value,hours:field('hours').value},data?.calendar?.events||[],data?.calendar?.regularShifts||[]);for(const key of ['day','until','time','hours'])field(key).value=fill[key];field('allDay').checked=fill.allDay;draft.coverEtag=fill.coverEtag;draft.coverEventId=fill.coverEventId;updateTimes();remember();};
 const updateCover=()=>{const previous=field('coverEventId').value||draft.coverEventId||'',previousDay=form.dataset.coverDay||'',day=field('day').value,shifts=calendarCoverShifts(data?.calendar?.events||[],title()).filter(shift=>calendarCoverOnDay(shift,day)).map(shift=>/away/i.test(shift.type||'')?{...shift,day:day}:shift);field('coverEventId').innerHTML='<option value="">Choose the original shift</option>'+calendarCoverOptions(shifts);
  const selected=field('covering').checked?calendarCoverSelection(shifts,day,previous):'';field('coverEventId').value=selected;draft.coverEventId=selected;if(!selected)draft.coverEtag='';else if(selected!==previous||!draft.coverEtag)draft.coverEtag=shifts.find(shift=>shift.id===selected)?.etag||'';
  form.dataset.coverDay=day;updateTimes();if(field('type').value==='Additional'&&field('covering').checked&&selected&&(selected!==previous||day!==previousDay))applyCover();
 };
 field('type').onchange=()=>{if(field('type').value==='Away')field('allDay').checked=true;else if(form.dataset.lastType==='Away')field('allDay').checked=false;updateTitle(false);form.dataset.lastType=field('type').value;updateCover();remember();};
 field('title').onchange=()=>{updateOther();paintName();updateCover();remember();};field('newPerson').oninput=()=>{paintName();updateCover();remember();};field('newAppointment').oninput=paintName;field('titleText').oninput=paintName;field('allDay').onchange=()=>{updateTimes();remember();};field('covering').onchange=()=>{updateCover();if(field('covering').checked&&field('coverEventId').value)applyCover();remember();};field('coverEventId').onchange=applyCover;field('day').onchange=()=>{if(field('type').value==='Changed'&&!item)field('originalDate').value=field('day').value;updateCover();remember();};
 form.oninput=remember;form.dataset.lastType=draft.type;updateTitle(true);updateCover();updateTimes();remember();
 if(emailWeek){
  (field('titleText').disabled?field('title'):field('titleText')).focus({preventScroll:true});
  const root=document.getElementById('personal-space'),outlet=host.querySelector('[data-email-upcoming-list]');
  if(outlet&&preludeOptions)outlet.onclick=async event=>{
   const button=event.target.closest('[data-save-email-prelude]');if(!button||button.disabled)return;
   const details=button.closest('details'),field=details.querySelector('[data-email-prelude-text]'),status=details.querySelector('[data-prelude-status]');
   button.disabled=true;field.disabled=true;status.textContent='Saving…';
   try{
    const result=await preludeOptions.save({eventUrl:button.dataset.eventUrl,dayLabel:button.dataset.eventDay,text:field.value});
    if(!result?.saved)throw Error('Prelude save was not confirmed.');
    status.textContent='Saved to Sunday email only.';details.querySelector('summary').textContent=field.value.trim()?'Edit prelude':'Add prelude';
   }catch(error){status.textContent=error.message||'Prelude not saved.';}
   finally{button.disabled=false;field.disabled=false;}
  };
  if(root&&outlet&&calendarEmailUpcomingRows(emailWeek)===null){
   const observer=new MutationObserver(()=>{const groups=calendarEmailUpcomingRows(calendarEmailUpcomingTracker(day));if(groups!==null){outlet.innerHTML=upcomingMarkup(groups);observer.disconnect();}});
   observer.observe(root,{childList:true,subtree:true});
   host.addEventListener('close',()=>observer.disconnect(),{once:true});
  }
 }
 form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity())return;remember();const values=Object.fromEntries(new FormData(form)),choice=calendarChoiceValue(field('title').value),cover=(data?.calendar?.events||[]).find(e=>e.id===field('coverEventId').value);
  const canonicalType=field('type').value,sourceType=item?.type==='Missed'&&canonicalType==='Cancelled'?'Missed':canonicalType;
  values.title=title();values.type=sourceType;values.allDay=field('allDay').checked;values.covering=canonicalType==='Additional'&&field('covering').checked;values.coverEventId=values.covering?cover?.id||'':'';values.coverEtag=values.covering?draft.coverEtag||'':'';values.originalPerson=draft.originalPerson||item?.title||values.title;values.originalEventType=canonicalType==='Cancelled'?(choice.kind==='appointment'?'Appointment':choice.kind==='activity'?'Activity':''):'';
  if(!values.allDay)values.until=values.day;
  saveCalendarInput(form,'SUPPORT_APP_calendarEventSave',{...values,id:draft.id||'',etag:draft.etag||'',scheduleVersion:draft.scheduleVersion||'',requestId:draft.requestId},()=>{calendarEventDrafts.delete(draftKey);persistCalendarEventDrafts();});
 };
}

function openSupportNoteInput(row){
 if(!data?.calendar?.canEditNotes)return;
 const note=(data.calendar.supportNotes||[]).find(n=>n.row===row);if(!note)return;
 const choices=['','Usual','Much better than usual','Better than usual','A bit better than usual','A bit worse than usual','Worse than usual','Much worse than usual'];
 const fields=[['mood','Mood'],['swallowing','Swallowing'],['anxiety','Anxiety'],['energy','Energy'],['cognition','Thinking'],['pain','Pain']];
 const dialog=calendarInputDialog('Edit support note',`<p>${esc(note.worker)} · ${esc(note.day)}. Previous values are kept in the private edit history. Updating these fields does not regenerate the paragraph or send email.</p><form class="form-grid"><label class="form-field"><span>Support hours</span><input name="hours" type="number" min="0" max="24" step="any" required value="${esc(note.hours)}"></label><label class="form-field"><span>Outing</span><input name="outing" maxlength="2000" value="${esc(note.outing)}"></label><label class="form-field"><span>Appointment supported</span><input name="appointment" maxlength="2000" value="${esc(note.appointment)}"></label>${fields.map(([key,label])=>{const options=[...new Set([...choices,note[key]||''])];return `<label class="form-field"><span>${label}</span><select name="${key}">${options.map(value=>`<option value="${esc(value)}" ${note[key]===value?'selected':''}>${esc(value||'Not recorded')}</option>`).join('')}</select></label>`;}).join('')}<label class="form-field"><span>Pain location</span><input name="painLocation" maxlength="2000" value="${esc(note.painLocation)}"></label><label class="form-field wide"><span>Support note text</span><textarea name="text" maxlength="20000" rows="9">${esc(note.text)}</textarea></label><p class="wide" role="status" id="direct-result"></p><button class="button" type="submit">Save note changes</button></form>`);
 const form=dialog.querySelector('form');form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;saveCalendarInput(form,'SUPPORT_APP_calendarNoteSave',{...Object.fromEntries(new FormData(form)),row:note.row,version:note.version});};
}
// Older Apps Script deployments expose calendarSave rather than calendarEventSave.
// Only retry through that path when the newer action is explicitly missing.
// Reuse the same identifier so a failed response cannot create a second event.
function legacyCalendarSaveRequest(input){
 if(input.id||input.etag)return null; // Legacy action cannot safely edit existing events.
 return {id:input.requestId,fields:{
  type:input.type,title:input.title,date:input.day,until:input.until,
  allDay:input.allDay,time:input.time,hours:input.hours,
  support:input.support,details:input.description||'',
  originalDate:input.originalDate,originalPerson:input.originalPerson,
  originalEventType:input.originalEventType
 }};
}
function calendarActionUnavailable(error){
 const message=String(error?.message||error||'');
 // Apps Script deployments use several different missing-function messages.
 // Do not retry validation, permissions, timeout, or ambiguous network failures.
 return /(?:unknown|unsupported|invalid)\s+(?:(?:backend|rpc)\s+)?action\b|(?:function|action)\s+(?:not found|not defined|does not exist|is not a function)\b|(?:not found|not defined)\s*:?\s*SUPPORT_APP_calendarEventSave\b|SUPPORT_APP_calendarEventSave\s+(?:is not defined|is not a function|not found|not defined)/i.test(message);
}
function saveCalendarInput(form,action,input,onSaved){
 if(form.dataset.saving==='true')return;
 if(exampleMode){form.querySelector('#direct-result').textContent='Example mode. Nothing was saved to Sheets.';return;}
 const status=form.querySelector('#direct-result'),fields=[...form.elements],disabledBefore=new Map(fields.map(field=>[field,field.disabled]));
 const restore=()=>{delete form.dataset.saving;fields.forEach(field=>field.disabled=disabledBefore.get(field));};
 // A busy lock rejects the request before writing. Retry that response only,
 // with the same request identifier. A network failure may follow a save.
 const retryUntil=Date.now()+10*60*1000;
 let retryDelay=5000;
 const failed=error=>{
  const message=String(error?.message||'The save could not be confirmed.');
  const busy=/another (?:workbook )?update is running/i.test(message);
  if(busy && form.isConnected && Date.now()+retryDelay<=retryUntil){
   const seconds=retryDelay/1000;
   status.textContent='Waiting for the sheet. Keep this form open. Trying again in '+seconds+' seconds.';
   setTimeout(()=>{if(form.isConnected)send();},retryDelay);
   retryDelay=Math.min(30000,retryDelay*2);
   return;
  }
  if(busy){restore();status.textContent='The sheet is still busy. Your entry is in this form. Press Save to try again.';return;}
  restore();status.textContent=message+' Your entry is retained.';
 };
 form.dataset.saving='true';fields.forEach(field=>field.disabled=true);status.textContent='Saving…';
 const send=(useLegacy=false)=>{try{google.script.run.withSuccessHandler(result=>{
  restore();
  if(!result||typeof result.saved!=='boolean'){failed(Error('The server did not confirm the save. Refresh the calendar before retrying.'));return;}
  status.textContent=result.message||'The save was not confirmed.';
  if(result.queued===true && result.saved!==true){
   status.textContent='Waiting for Google Sheets to confirm this queued change. Your form is retained. Refresh the calendar to check before submitting again.';
   return;
  }
  if(result.saved!==true)return;
  if(onSaved)onSaved();
  if(action==='SUPPORT_APP_calendarEventSave'){
   calendarLastSaveMessage=calendarRenameVerification?.requestId===input.requestId?'Rename submitted. Waiting for Google Calendar to return the updated name.':result.message||'Event saved. Calendar displays may take a few minutes to refresh.';
   form.reset();
   form.querySelector('button[type="submit"]').disabled=true;
   const dialog=document.getElementById('calendar-entry');if(dialog?.open&&dialog.contains(form))dialog.close();
   const panel=document.getElementById('calendar-input-panel');if(panel)panel.open=false;
   const host=document.getElementById('calendar-inline-host');if(host?.contains(form))host.replaceChildren();
   document.querySelectorAll('.calendar-save-feedback').forEach(el=>el.textContent=calendarLastSaveMessage);
   calendarRefreshAfterSavedChange(data?.calendar?.monthKey||'');
  }
  refresh();
 }).withFailureHandler(error=>{
  const legacy=action==='SUPPORT_APP_calendarEventSave'&&!useLegacy&&calendarActionUnavailable(error)?legacyCalendarSaveRequest(input):null;
  if(legacy){
   status.textContent='The newer calendar save action is unavailable. Trying the compatible save method.';
   send(true);return;
  }
  failed(error);
 })[useLegacy?'SUPPORT_APP_calendarSave':action](useLegacy?legacyCalendarSaveRequest(input):input);}catch(error){failed(error);}};
 send();
}


// Use the existing calendar loader for every calendar page and month control.
// Keep prior records visible when a read fails or returns a different month.
window.loadGoogleCalendarMonth=function loadGoogleCalendarMonth(key){
 if(journalLoading)return;
 key=key||melbourneToday().slice(0,7);
 const request=++journalRequest;journalLoading=true;document.body.classList.add('calendar-data-loading');supportMonthControl();if(view==='calendar')calendar();
 const button=document.getElementById('refresh');if(button){button.disabled=true;button.textContent='↻ Refresh';}
 const banner=document.getElementById('banner');banner.hidden=true;
 const failed=error=>{
  if(request!==journalRequest)return;
  journalLoading=false;document.body.classList.remove('calendar-data-loading');if(button){button.disabled=false;button.textContent='↻ Refresh';}
  supportMonthControl();banner.hidden=false;
  document.getElementById('banner-title').textContent='Could not load the calendar.';
  document.getElementById('banner-message').textContent=(error?.message||'The calendar could not be loaded.')+' The previous calendar is retained. Use Refresh to try again.';
  document.getElementById('connection').textContent='Calendar refresh failed. Previous records retained.';
 };
 google.script.run.withSuccessHandler(calendarData=>{
  if(request!==journalRequest)return;
  if(!calendarData||calendarData.monthKey!==key||!Array.isArray(calendarData.days)||!Array.isArray(calendarData.events)){
   failed(Error('The server did not return the requested month.'));return;
  }
  journalLoading=false;document.body.classList.remove('calendar-data-loading');data=data||{};data.calendar=calendarData;
  if(calendarData.source!=='google-calendar-and-support-notes'){
   if(button){button.disabled=false;button.textContent='↻ Refresh';}
   render();banner.hidden=false;
   document.getElementById('banner-title').textContent='Support notes have not loaded.';
   document.getElementById('banner-message').textContent='Google Calendar is connected, but this Apps Script deployment has the older calendar reader. Update GoogleCalendar.gs and Main.gs, then deploy a New version using the existing web app URL.';
   return;
  }
  if(button){button.disabled=false;button.textContent='↻ Refresh';}
  banner.hidden=true;setConnectedStatus(calendarData.loadedAt);render();calendarCheckRenamedEvent(calendarData);
 }).withFailureHandler(failed).SUPPORT_APP_calendarMonth(key,'fresh');
};

