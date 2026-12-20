// Apply absence rules to the returned calendar view, not the stored roster,
// Google Calendar events, or support notes. A later edit to an away period
// automatically restores the original underlying schedule.
const dateKey=value=>String(value||'').match(/^\d{4}-\d{2}-\d{2}/)?.[0]||'';
const personKey=value=>{
  const name=String(value||'').replace(/\bmissing notes?\b/gi,'').replace(/\baway\b/gi,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  return name==='elana'?'ela':name==='craig'?'mr pea':name;
};
const typeOf=e=>String(e?.type||'').toLowerCase().trim();
const titleOf=e=>String(e?.title||e?.worker||'').trim();
const isAway=e=>/\baway\b/.test(typeOf(e));
// Renaming an absence to a trip or a joint absence must not change who is
// away. Prefer a structured person, then the leading or coordinated name
// in the title. Never match a participant mentioned only in the details.
const participantAway=(e,owner)=>{
  if([e?.originalPerson,e?.person,e?.worker].some(value=>personKey(value)===owner))return true;
  const title=personKey(titleOf(e));
  if(title===owner||title.startsWith(owner+' '))return true;
  return title.includes(' and '+owner+' ')||title.endsWith(' and '+owner)||
    /&/.test(titleOf(e))&&(title.includes(' '+owner+' ')||title.endsWith(' '+owner));
};
const isStatus=e=>/away|cancel|missed/.test(typeOf(e));
const isShift=e=>!isStatus(e)&&!(/appointment|activity|outing|note|wellbeing/.test(typeOf(e)))&&(e?.isShift===true||(e?.isShift!==false&&/regular|support|additional|changed|shift/.test(typeOf(e))));
const isRegular=e=>isShift(e)&&!/additional|changed|cover|replacement/.test(typeOf(e))&&/regular|^support(?: shift)?$/.test(typeOf(e));
const active=(e,date)=>dateKey(e.day)&&date>=dateKey(e.day)&&date<=(dateKey(e.until)||dateKey(e.day));
const monthOf=c=>/^\d{4}-\d{2}$/.test(c.monthKey||'')?c.monthKey:'';
const labelTitle=line=>String(line||'').split(/[·•]/)[0].trim();
export function calendarWithAwayPolicy(calendar,participant){
  if(!calendar||!Array.isArray(calendar.days)||!Array.isArray(calendar.events))return calendar;
  const owner=personKey(participant),month=monthOf(calendar);
  if(!owner||!month)return calendar;
  const notes=Array.isArray(calendar.supportNotes)?calendar.supportNotes:[];
  const away=[...calendar.events,...(Array.isArray(calendar.labels)?calendar.labels:[])].filter(isAway);
  if(!away.length)return {...calendar,awayPolicyApplied:true};
  const eventIndex=new Map(calendar.events.filter(e=>e.id).map(e=>[String(e.id),e]));
  const hasNote=(e,date)=>notes.some(n=>dateKey(n.day||n.dateKey||n.date)===date&&personKey(n.worker)===personKey(titleOf(e))&&String(n.text||n.detail||'').trim());
  const policy=(e,date)=>{
    if(!date||!isShift(e)||hasNote(e,date))return '';
    const onDate=away.filter(a=>active(a,date));
    // A worker already away has no regular shift to cancel, even when
    // the participant's absence overlaps theirs.
    if(isRegular(e)&&onDate.some(a=>!participantAway(a,owner)&&personKey(titleOf(a))===personKey(titleOf(e))))return 'remove';
    if(onDate.some(a=>participantAway(a,owner)))return 'cancel';
    return '';
  };
  const eventForDay=(e,date)=>({...e,day:date,until:date});
  const cancelled=(e,date,id)=>({...eventForDay(e,date),id,type:'Cancelled',title:titleOf(e).replace(/\bmissing notes?\b/gi,'').trim(),canEdit:false,etag:'',isShift:false,derivedAwayCancellation:true,description:String(participant).trim()+' is away'});
  const events=[];
  const changed=new Map();
  const dates=calendar.days.filter(d=>Number.isInteger(Number(d.number))&&Number(d.number)>=1&&Number(d.number)<=31).map(d=>month+'-'+String(d.number).padStart(2,'0'));
  for(const e of calendar.events){
    const relevant=dates.filter(d=>active(e,d));
    const affected=relevant.filter(d=>policy(e,d));
    if(!affected.length){events.push(e);continue;}
    // Shifts are normally single-day. Preserve unaffected dates for the rare
    // multi-day shift without exposing synthetic copies as editable events.
    for(const date of relevant){
      const action=policy(e,date),key=String(e.id||'')+'|'+date;
      if(action==='cancel'){
        const synthetic=cancelled(e,date,'away-cancelled:'+String(e.id||events.length)+':'+date);
        const already=calendar.events.some(other=>other!==e&&/cancel/.test(typeOf(other))&&active(other,date)&&personKey(titleOf(other))===personKey(titleOf(e))&&String(other.time||'')===String(e.time||''));
        changed.set(key,{action,event:synthetic,already});
        if(!already)events.push(synthetic);
      }else if(action==='remove'){changed.set(key,{action});}
      else events.push({...eventForDay(e,date),canEdit:false,etag:'',id:'away-unaffected:'+String(e.id||events.length)+':'+date});
    }
  }
  const days=calendar.days.map(day=>{
    const date=month+'-'+String(day.number).padStart(2,'0');
    if(!away.some(e=>active(e,date)))return day;
    const metadata={...(day.lineMetadata||{})},styles={...(day.lineStyles||{})};
    const rename=new Map();
    for(const line of Array.isArray(day.lines)?day.lines:[]){
      const raw=metadata[line]||{},record=eventIndex.get(String(raw.eventId||raw.id||''));
      const e=record?{...raw,...record,isShift:record.isShift??raw.isShift}:{...raw,title:raw.title||labelTitle(line)};
      const decision=changed.get(String(record?.id||'')+'|'+date)||{action:policy(e,date)};
      if(!decision.action)continue;
      delete metadata[line];delete styles[line];
      if(decision.action==='remove'||decision.already){rename.set(line,null);continue;}
      const title=titleOf(e).replace(/\bmissing notes?\b/gi,'').trim();
      const next=title+' - cancelled'+(e.time?' · '+e.time:'');
      const derived=decision.event||cancelled(e,date,'away-cancelled-line:'+date+':'+line);
      if(!decision.event&&!events.some(other=>/cancel/.test(typeOf(other))&&active(other,date)&&personKey(titleOf(other))===personKey(titleOf(e))&&String(other.time||'')===String(e.time||'')))events.push(derived);
      metadata[next]={...raw,type:'Cancelled',title,isShift:false,eventId:derived.id,derivedAwayCancellation:true};
      rename.set(line,next);
    }
    const mapLines=values=>Array.isArray(values)?[...new Set(values.flatMap(line=>rename.has(line)?(rename.get(line)?[rename.get(line)]:[]):[line]))]:values;
    return {...day,lines:mapLines(day.lines),lineMetadata:metadata,lineStyles:styles,
      ...(Array.isArray(day.regularLines)?{regularLines:mapLines(day.regularLines)}:{}),
      ...(Array.isArray(day.statusLines)?{statusLines:mapLines(day.statusLines)}:{})};
  });
  // Labels may contain the same roster entries used by the month and year
  // views. Preserve the actual absence itself and unrelated calendar labels.
  const labels=Array.isArray(calendar.labels)?calendar.labels.flatMap(e=>{
    if(!isShift(e))return [e];
    const relevant=dates.filter(d=>active(e,d));
    if(!relevant.some(d=>policy(e,d)))return [e];
    return relevant.flatMap(d=>{
      const action=policy(e,d);
      if(action==='remove')return [];
      if(action==='cancel')return [cancelled(e,d,'away-cancelled-label:'+String(e.id||titleOf(e))+':'+d)];
      return [eventForDay(e,d)];
    });
  }):calendar.labels;
  return {...calendar,events,days,labels,awayPolicyApplied:true};
}
export async function awayPolicyResponse(response,participant){
  if(!response.ok||!String(response.headers.get('content-type')||'').includes('application/json'))return response;
  try{
    const payload=await response.clone().json(),result=payload?.result;
    if(!result||typeof result!=='object')return response;
    const next=Array.isArray(result.days)&&Array.isArray(result.events)?calendarWithAwayPolicy(result,participant):
      result.calendar?{...result,calendar:calendarWithAwayPolicy(result.calendar,participant)}:result;
    if(next===result)return response;
    const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('etag');
    return new Response(JSON.stringify({...payload,result:next}),{status:response.status,statusText:response.statusText,headers});
  }catch{return response;}
}
