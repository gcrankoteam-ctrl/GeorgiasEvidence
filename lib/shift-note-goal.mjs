// Goal category is required on the existing form. Enforce it on the live
// submission route too, without changing the bridge, account or payment code.
export function hasShiftGoal(value){
  if(typeof value!=='string')return false;
  const text=value.trim();
  if(!text||/^(?:none|no(?: goals?(?: (?:today|for this shift|recorded|identified))?)?|not (?:recorded|applicable|required|sure|relevant)|n\s*\/\s*a|na|unknown|other|skip|unsure|i don['’]t know|-)\s*[.!]?$/i.test(text))return false;
  return /\p{L}/u.test(text);
}
const message='Goal category is required. Choose or describe at least one goal for this shift.';
// Keep all existing authentication, origin, body-size and action checks for
// ordinary requests. Only reject the known missing-goal submission shape.
export async function shiftGoalError(request){
  const url=new URL(request.url);
  if(url.pathname!=='/api/rpc'||request.method!=='POST'||request.headers.get('Origin')!==url.origin||!request.headers.get('Authorization')?.startsWith('Bearer '))return '';
  if(Number(request.headers.get('Content-Length')||0)>150000)return '';
  try{
    const reader=request.clone().body?.getReader();if(!reader)return '';
    const decoder=new TextDecoder();let text='',length=0;
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>150000){void reader.cancel().catch(()=>{});return '';}
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    const input=JSON.parse(text);
    return input?.action==='SUPPORT_APP_submit'&&Array.isArray(input.args)&&!hasShiftGoal(input.args[0]?.fields?.goals)?message:'';
  }catch{return '';}
}
