// The same checklist reducer runs in the browser and on the authenticated server.
(function(root){
 const key=text=>String(text||'').trim().replace(/\s+/g,' ').toLowerCase();
 const taskLabel=value=>value==='Self-care'?'Shower/get dressed':value==='Professional participation'?'Work':value;
 const plan=day=>{
  const tasks=new Map(),selected=Array.isArray(day.choices?.priorities)?day.choices.priorities:[];
  const lines=typeof day.notes?.priorities==='string'?day.notes.priorities.split(/\r?\n/).map(x=>x.trim().replace(/^(?:[•*-]|\d+[.)])\s+/,'')):[];
  for(const text of [...selected.map(taskLabel),...lines])if(typeof text==='string'&&key(text)&&!tasks.has(key(text)))tasks.set(key(text),{text:text.trim(),done:false});
  return tasks;
 };
 function next(tasks,day){const result=plan(day),omitted=new Set(Array.isArray(day.checklistOmit)?day.checklistOmit:[]);for(const item of tasks)if(!item.done&&!result.has(key(item.text))&&!omitted.has(key(item.text)))result.set(key(item.text),item);return result;}
 function parse(record){try{if(record.kind!=='evidence'||!record.outcome?.startsWith('MY_DAY_V1:'))return null;const d=JSON.parse(record.outcome.slice(10));return d.date===record.record_date&&d.choices&&d.notes?{...d,_savedAt:record.updated_at||''}:null;}catch{return null;}}
 function derive(current,records=[],events=[]){
  const date=current.date,history=records.map(parse).filter(d=>d&&d.date<date).sort((a,b)=>a.date.localeCompare(b.date)||a._savedAt.localeCompare(b._savedAt));
  const days=new Map();for(const day of history){if(!days.has(day.date))days.set(day.date,[]);days.get(day.date).push(day);}
  const updates=new Map();for(const event of events)if(event&&typeof event.text==='string'&&key(event.text)&&event.date<=date&&typeof event.done==='boolean'){if(!updates.has(event.date))updates.set(event.date,[]);updates.get(event.date).push(event);}
  let tasks=new Map();
  function apply(day){const changes=new Map();for(const item of Array.isArray(day.dayChecklist)?day.dayChecklist:[]){const k=key(item?.text);if(!k||!['open','done','removed'].includes(item.state))continue;changes.set(k,item.changedAt||day._savedAt||'');if(item.state==='removed')tasks.delete(k);else tasks.set(k,{text:item.text,done:item.state==='done'});}return changes;}
  function overlay(when,changes){for(const e of (updates.get(when)||[]).sort((a,b)=>String(a.updated_at).localeCompare(String(b.updated_at)))){const k=key(e.text);if(e.added===true&&!tasks.has(k)&&String(e.updated_at||'')>String(changes.get(k)||''))tasks.set(k,{text:e.text,done:e.done});if(tasks.has(k)&&String(e.updated_at||'')>=String(changes.get(k)||'')){tasks.set(k,{...tasks.get(k),done:e.done});}}}
  for(const when of [...new Set([...days.keys(),...updates.keys()])].filter(x=>x<date).sort()){
   const entries=days.get(when)||[],changes=new Map();
   for(const day of entries)for(const [k,v] of apply(day))changes.set(k,v);
   overlay(when,changes);
   const last=entries.at(-1);
   if(last&&(when>='2026-12-13'||Date.parse(date)-Date.parse(when)===86400000))tasks=next(tasks.values(),last);
   else tasks=new Map([...tasks].filter(([,item])=>!item.done));
  }
  const saved=records.find(r=>r.record_date===date&&r.id===current.id);const changes=apply({...current,_savedAt:saved?.updated_at||current._savedAt||''});overlay(date,changes);
  return [...tasks.values()];
 }
 root.SupportChecklistModel={key,plan,next,parse,derive};
})(globalThis);
