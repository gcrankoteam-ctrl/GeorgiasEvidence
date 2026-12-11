import {panelSummary} from './handover.mjs';

const visible = new Set(['Mood notes','Emotional regulation','Sleep','Achieved','Risks']);
export function shiftDaySummary(record,date){
  const panel=panelSummary(record,date);
  const day=JSON.parse(record.outcome.slice('MY_DAY_V1:'.length));
  if(day.date!==date)return null;
  const rows=(panel?.rows||[]).filter(r=>visible.has(r.label));
  const goals=(Array.isArray(day.choices?.goals)?day.choices.goals:[]).filter(g=>typeof g==='string'&&g.trim());
  const detail=typeof day.notes?.goals==='string'?day.notes.goals.trim():'';
  return panel?.shade||rows.length||goals.length||detail?{shade:panel?.shade||'',rows,goals,detail}:null;
}
function noteDate(n){
  for(const field of [n.dateKey,n.day,n.date]){
    const s=String(field||'').trim();
    if(/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(s))return s.slice(0,10);
    const local=s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
    if(local)return local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0');
    const named=s.match(/\b(\d{1,2}) ([A-Za-z]+) (\d{4})\b/);
    if(named){const month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(named[2].slice(0,3).toLowerCase())+1;if(month)return named[3]+'-'+String(month).padStart(2,'0')+'-'+named[1].padStart(2,'0');}
  }
  return '';
}
export async function readShiftDay({args,loadDashboard,env,fetcher,owner}){
  const [row,date]=args;
  if(args.length!==2||!Number.isSafeInteger(row)||row<2||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const dashboard=await loadDashboard(date.slice(0,7));
  if(!dashboard?.notes?.some(n=>Number(n.row)===row&&noteDate(n)===date))return null;
  const headers={apikey:env.SUPABASE_CACHE_KEY,Authorization:'Bearer '+env.SUPABASE_CACHE_KEY};
  async function get(path){const res=await fetcher(env.SUPABASE_URL+path,{headers,signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('Lookup failed');return res.json();}
  const [record]=await get('/rest/v1/support_personal_records?kind=eq.evidence&status=eq.done&outcome=like.MY%5C_DAY%5C_V1%3A*&record_date=eq.'+date+'&select=user_id,outcome&order=updated_at.desc,id.asc&limit=1');
  if(!record||!/^[-a-f0-9]{36}$/i.test(record.user_id))return null;
  const account=await get('/auth/v1/admin/users/'+record.user_id);
  if(account.id!==record.user_id||!account.email_confirmed_at||account.email?.toLowerCase()!==owner)return null;
  return shiftDaySummary(record,date);
}
