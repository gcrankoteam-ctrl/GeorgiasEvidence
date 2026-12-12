const handoverOwner = 'georgia.cranko@gmail.com';
// Only the signed sender can request today's handover.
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

const dayNoteLabels={
  supportPerson:'Support person',wellbeing:'How I feel',appointment:'Appointment or practitioner',
  appointmentOutcome:'Appointment changes',unmanaged:'Anything I could not manage',
  support:'Something support made possible',maintained:'What support helped maintain for me',assistance:'Assistance details',
  appreciation:'What I appreciated',observation:'What I appreciated or noticed about my support person',
  goals:'Goal details',outcome:'What happened with my goal or support?',priorities:'Tasks I am putting off',
  tomorrow:'Previous notes for tomorrow',handover:'Previous handover note'
};
const extraNoteLabels={mood:'Mood notes',medication:'Medication details',risks:'Worries, what happened and what helped'};

function handoverNoteBlocks(d){
  const blocks=[];
  if(!Array.isArray(d.handoverTextFields))return blocks;
  for(const path of new Set(d.handoverTextFields)){
    if(typeof path!=='string')continue;
    const extra=path.startsWith('extraDay.notes.');
    if(!extra&&!path.startsWith('notes.'))continue;
    const key=path.slice(extra?'extraDay.notes.'.length:'notes.'.length);
    const labels=extra?extraNoteLabels:dayNoteLabels,notes=extra?d.extraDay?.notes:d.notes;
    if(!Object.hasOwn(labels,key)||!notes||!Object.hasOwn(notes,key))continue;
    const value=notes[key];
    if(typeof value==='string'&&value.trim())blocks.push(labels[key]+'\n'+value.trim());
  }
  return blocks;
}

// Keep the selected reasons in sync with the My day form.
const worryReasonOptions=[
    'Pain or physical discomfort','Fatigue or poor sleep','Sensory overload','Difficulty communicating or being understood',
    'Difficulty starting or finishing tasks','Feeling overwhelmed','Changes to my routine or uncertainty',
    'Too many demands','Not enough support','Something that happened today','Upcoming appointments or commitments','Not sure'
  ];
const worryOptions=["Physical injury","Not eating or drinking enough","Feeling distressed and existential dread","Isolating myself or not going out","Pain getting worse","Difficulty communicating","Not showering or looking after myself","Unhelpful hyperfixating"];
function worryHandoverBlock(d){
  const e=d.extraDay||{};
  const reasons=Array.isArray(e.worryReasons)?[...new Set(e.worryReasons.filter(v=>worryReasonOptions.includes(v)))]:[];
  if(!reasons.length)return '';
  const worries=Array.isArray(e.risks)?[...new Set(e.risks.filter(v=>worryOptions.includes(v)))]:[];
  return (worries.length?'My worries: '+worries.join(', ')+'\n':'')+'Reasons for my worries: '+reasons.join(', ');
}

function handoverBody(d){
  if(Object.hasOwn(d,'handoverOverride')){
    return typeof d.handoverOverride==='string'&&d.handoverOverride.length<=8000?d.handoverOverride:'';
  }
  const includeWorries=!Object.hasOwn(d,'handoverEdit')||d.handoverWorriesVersion===1;
  const base=[...automaticHandoverLines(d),...handoverNoteBlocks(d),includeWorries?worryHandoverBlock(d):''].filter(Boolean).join('\n\n');
  if(!Object.hasOwn(d,'handoverEdit'))return base;
  if(!Array.isArray(d.handoverEdit)||d.handoverEdit.length!==3)return '';
  const [prefix,suffix,insert]=d.handoverEdit;
  if(!Number.isSafeInteger(prefix)||!Number.isSafeInteger(suffix)||prefix<0||suffix<0||
     prefix+suffix>base.length||typeof insert!=='string'||prefix+suffix+insert.length>8000)return '';
  return base.slice(0,prefix)+insert+base.slice(base.length-suffix);
}

function editedHandoverLines(d){
  const text=handoverBody(d).trim();
  if(!text)return [];
  const split=text.indexOf('\n\n');
  return split<0?[text]:[text.slice(0,split),text.slice(split+2)];
}

export function summary(record,date){
  if(!record?.outcome?.startsWith('MY_DAY_V1:'))return [];
  let d;try{d=JSON.parse(record.outcome.slice(10));}catch{return [];}
  if(d?.date!==date||!d.ratings||!d.choices)return [];
  return editedHandoverLines(d);
}

function supportHoursValue(value){
  if(value===null||value===undefined||String(value).trim()==='')return null;
  const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=24&&Math.abs(n*4-Math.round(n*4))<0.00001?n:null;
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
export function panelSummary(record,date){
  if(!record?.outcome?.startsWith('MY_DAY_V1:'))return null;
  let d;try{d=JSON.parse(record.outcome.slice(10));}catch{return null;}
  if(d?.date!==date)return null;
  const e=d.extraDay||{},r=d.ratings||{},c=d.choices||{},rows=[];
  const pick=(list,value)=>list.includes(value)?value:'';
  const add=(label,value)=>{if(typeof value==='string'&&value)rows.push({label,value});};
  const list=(allowed,values)=>Array.isArray(values)?[...new Set(values.filter(v=>allowed.includes(v)))].join(', '):'';
  const m=e.mood;
  let shade='';
  if(m&&[m.angle,m.radius,m.darkness].every(Number.isFinite)&&m.angle>=0&&m.angle<=360&&m.radius>=0&&m.radius<=100&&m.darkness>=0&&m.darkness<=100){
    const radius=1-m.radius/100,wave=(1+Math.cos(m.angle*Math.PI/180))/2,h=207+17*wave,s=(34+22*radius)/100,l=(97-96*radius)*(1-m.darkness/120)/100;
    const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};
    shade='#'+f(0)+f(8)+f(4);
  }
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
  add('Worry reasons',list(worryReasonOptions,e.worryReasons));
  if(Array.isArray(d.handoverTextFields)&&d.handoverTextFields.includes('extraDay.notes.risks')&&typeof e.notes?.risks==='string')add('Worry details',e.notes.risks.trim());
  const achievement=handoverAchievement(d);
  if(achievement)rows.push({label:'Achieved',...achievement});
  add('To do',list(['Emails, replies and messages','NDIS admin','Food preparation','Groceries','Cleaning and tidying','Professional participation','Organising an appointment','Finances','Making appointments','Domestic chores','Laundry','Dog walk','Self care','Getting out','Showering','Getting dressed','Preparing food','Making calls','Work','Creative projects','Social commitments','Making decisions'],c.priorities));
  add('Anxiety',Number.isInteger(d.anxiety)&&d.anxiety>=1&&d.anxiety<=5?['','None','Mild','Moderate','High','Overwhelming'][d.anxiety]:'');
  add('Pace',pick(['A slower pace','My usual pace','A faster pace','Decide on the day'],c.pace?.[0]));
  add('Approach',pick(["Wait until I bring it up, or write for the next person.","Wait until I bring it up.","Offer to actively help me.","Mention it, expect hesitation.","Ask if I feel up to it and set a timer.","Bring enthusiasm and support."],d.approach));
  return shade||rows.length?{date,shade,rows}:null;
}

export async function handover(request, env, fetcher = fetch, now = Date.now()) {
  const denied = () => new Response(null,{status:403});
  const stamp = request.headers.get('x-handover-time') || '';
  const sig = request.headers.get('x-handover-signature') || '';
  const panelDate = request.headers.get('x-handover-panel-date');
  const shiftMode = request.headers.get('x-handover-shift-panel');
  const expiry = request.headers.get('x-handover-link-expiry');
  const week = 7*86400000;
  if(panelDate!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(panelDate))return denied();
  if(shiftMode!==null||expiry!==null){
    if(shiftMode!=='1'||!panelDate||request.headers.has('x-handover-check')||
       !/^\d{13}$/.test(expiry)||Number(expiry)<=now||Number(expiry)>now+week)return denied();
  }
  if (request.method !== 'POST' || !(env.BRIDGE_SECRET?.length >= 32) ||
      !/^\d{13}$/.test(stamp) || Math.abs(now-Number(stamp)) > 90000 || !/^[a-f0-9]{64}$/.test(sig)) return denied();
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',enc.encode(env.BRIDGE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const bytes = Uint8Array.from(sig.match(/../g), v => parseInt(v,16));
  let signed='handover-v1:'+stamp;
  if(shiftMode==='1')signed='handover-shift-panel-v1:'+stamp+':'+panelDate+':'+expiry;
  else if(panelDate)signed='handover-panel-v1:'+stamp+':'+panelDate;
  if (!await crypto.subtle.verify('HMAC',key,bytes,enc.encode(signed))) return denied();
  const zone = 'Australia/Melbourne';
  const date = new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(now);
  const hour = Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(now));
  const check = request.headers.get('x-handover-check') === '1';
  if (panelDate) {
    const age=Date.parse(date)-Date.parse(panelDate);
    if(!Number.isFinite(age)||age<0||new Date(panelDate).toISOString().slice(0,10)!==panelDate)return denied();
    if(!shiftMode&&age>week)return denied();
  } else if (!check && hour < 21) return denied();
  const get = async path => {
    const response = await fetcher(env.SUPABASE_URL+path,{headers:{apikey:env.SUPABASE_CACHE_KEY,Authorization:'Bearer '+env.SUPABASE_CACHE_KEY},redirect:'error',signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw Error('Handover lookup failed');
    return response.json();
  };
  if(panelDate){
    const rows=await get('/rest/v1/support_personal_records?kind=eq.evidence&record_date=eq.'+panelDate+'&status=eq.done&outcome=like.MY%5C_DAY%5C_V1%3A*&select=user_id,outcome&order=updated_at.desc,id.asc&limit=1');
    if(!rows.length)return Response.json(shiftMode?{date:panelDate,lines:[]}:{date:panelDate,panel:null});
    const id=rows[0].user_id;
    if(!/^[a-f0-9-]{36}$/i.test(id))return denied();
    const account=await get('/auth/v1/admin/users/'+id);
    if(account.id!==id||!account.email_confirmed_at||account.email?.toLowerCase()!==handoverOwner)return denied();
    const result={date:panelDate,lines:summary(rows[0],panelDate)};
    if(!shiftMode)result.panel=panelSummary(rows[0],panelDate);
    return Response.json(result);
  }
  if (check) {
    const probe = await get('/rest/v1/support_personal_records?kind=eq.evidence&outcome=like.MY%5FDAY%5FV1%3A*&select=user_id&order=updated_at.desc&limit=1');
    if (probe.length) {
      const user = await get('/auth/v1/admin/users/'+encodeURIComponent(probe[0].user_id));
      if (user.id !== probe[0].user_id || !user.email_confirmed_at || user.email?.toLowerCase() !== handoverOwner) return denied();
    }
    return Response.json({date,ready:true});
  }
  const rows = await get('/rest/v1/support_personal_records?kind=eq.evidence&record_date=eq.'+date+
    '&status=eq.done&outcome=like.MY%5FDAY%5FV1%3A*&updated_at=lte.'+new Date(now-(hour-21)*3600000).toISOString().slice(0,14)+'00:00.000Z&select=user_id,outcome&order=updated_at.desc,id.asc&limit=1');
  if (!rows.length) return Response.json({date,lines:[]});
  const id = rows[0].user_id;
  if (!/^[a-f0-9-]{36}$/i.test(id)) return denied();
  const owner = await get('/auth/v1/admin/users/'+id);
  if (owner.id !== id || !owner.email_confirmed_at || owner.email?.toLowerCase() !== handoverOwner) return denied();
  // The scheduled sender only needs to know whether to create a View notes link.
  return Response.json({date,lines:summary(rows[0],date),panel:panelSummary(rows[0],date)?{date}:null});
}
