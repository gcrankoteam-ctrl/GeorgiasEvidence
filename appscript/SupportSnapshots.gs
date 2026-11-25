// Server-only prepared app records. No records or credentials are logged.
const SUPPORT_CACHE_URL_='https://oedzjqxtaiymajhcsrzl.supabase.co';
function SUPPORT_CACHE_setupOwner_(){
  if(SUPPORT_WEB_REQUEST_||Session.getActiveUser().getEmail().toLowerCase()!=='georgia.cranko@gmail.com'||Session.getEffectiveUser().getEmail().toLowerCase()!=='georgia.cranko@gmail.com')throw Error('Owner sign in required.');
}
function SUPPORT_CACHE_rpc_(name,body){
  const p=PropertiesService.getScriptProperties(),key=p.getProperty('SUPPORT_CACHE_SERVICE_KEY');
  if(!key)throw Error('Prepared record storage is not configured.');
  const response=UrlFetchApp.fetch(SUPPORT_CACHE_URL_+'/rest/v1/rpc/'+name,{method:'post',contentType:'application/json',headers:{apikey:key,Authorization:'Bearer '+key},payload:JSON.stringify(body),muteHttpExceptions:true});
  if(response.getResponseCode()<200||response.getResponseCode()>=300)throw Error('Prepared record storage request failed.');
  return JSON.parse(response.getContentText());
}
function SUPPORT_CACHE_enabled_(){return PropertiesService.getScriptProperties().getProperty('SUPPORT_CACHE_ENABLED')==='1';}
function SUPPORT_CACHE_afterWork_(){
  try{SUPPORT_CACHE_markDirty_();}catch(error){PropertiesService.getScriptProperties().setProperty('SUPPORT_CACHE_PENDING','1');}
}
function SUPPORT_CACHE_markDirty_(){
  if(!SUPPORT_CACHE_enabled_())return;
  SUPPORT_CACHE_rpc_('support_cache_invalidate',{});
  const p=PropertiesService.getScriptProperties();p.setProperty('SUPPORT_CACHE_PENDING','1');
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='SUPPORT_CACHE_REFRESH'))
    ScriptApp.newTrigger('SUPPORT_CACHE_REFRESH').timeBased().after(60000).create();
}
function SUPPORT_CACHE_onEdit(e){
  if(!e||!e.range||e.source.getId()!==SUPPORT_APP_SHEET_ID)return;
  if(['Shift Notes','Schedule Changes','Regular Shifts','Financial Claims','Raw NDIS Records','Plan Expenditure','Support and Funding','Calendar','Transport'].includes(e.range.getSheet().getName()))SUPPORT_CACHE_markDirty_();
}
function SUPPORT_CACHE_onChange(e){
  if(e&&e.source&&e.source.getId()===SUPPORT_APP_SHEET_ID&&e.changeType!=='EDIT')SUPPORT_CACHE_markDirty_();
}
function SUPPORT_CACHE_INSTALL(){
  if(Session.getEffectiveUser().getEmail().toLowerCase()!=='georgia.cranko@gmail.com')throw Error('Owner access required.');
  if(!PropertiesService.getScriptProperties().getProperty('SUPPORT_CACHE_SERVICE_KEY'))throw Error('Add the server key first.');
  // Reuse the existing edit and change triggers through the reviewed source hooks.
  const names=['SUPPORT_CACHE_SCHEDULED'];
  if(ScriptApp.getProjectTriggers().filter(t=>!names.includes(t.getHandlerFunction())).length+2>20)throw Error('There is not enough trigger capacity. Existing triggers were kept.');
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='PROJECT_onEdit'))throw Error('The existing edit trigger is required.');
  ScriptApp.getProjectTriggers().filter(t=>names.includes(t.getHandlerFunction())).forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('SUPPORT_CACHE_SCHEDULED').timeBased().everyHours(3).create();
  PropertiesService.getScriptProperties().setProperty('SUPPORT_CACHE_ENABLED','1');
  SUPPORT_CACHE_markDirty_();
}
function SUPPORT_CACHE_SCHEDULED(){
  if(!SUPPORT_CACHE_enabled_())return;
  // A failed one-time trigger may remain listed after Google disables it.
  // The three-hour watchdog replaces expired refresh triggers rather than
  // letting their presence prevent all subsequent refreshes.
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='SUPPORT_CACHE_REFRESH').forEach(t=>ScriptApp.deleteTrigger(t));
  SUPPORT_CACHE_markDirty_();
}
function SUPPORT_CACHE_VERIFY_SETUP(){
  SUPPORT_CACHE_setupOwner_();
  const generation=SUPPORT_CACHE_rpc_('support_cache_generation',{});
  const report={connected:Number.isFinite(Number(generation)),existingTriggers:ScriptApp.getProjectTriggers().length,handlers:ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction()),enabled:SUPPORT_CACHE_enabled_()};
  Logger.log(JSON.stringify(report));return report;
}
function SUPPORT_CACHE_canonical_(value){
  if(Array.isArray(value))return '['+value.map(SUPPORT_CACHE_canonical_).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+SUPPORT_CACHE_canonical_(value[key])).join(',')+'}';
  return JSON.stringify(value);
}
function SUPPORT_CACHE_VERIFY_RECORDS(){
  SUPPORT_CACHE_setupOwner_();
  const ss=SpreadsheetApp.openById(SUPPORT_APP_SHEET_ID),names=['Shift Notes','Financial Claims'];
  const digest=()=>names.map(name=>Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(ss.getSheetByName(name).getDataRange().getValues()),Utilities.Charset.UTF_8)));
  const selectors=()=>[['Support and Funding','B5'],['Support and Funding','E5'],['Plan Expenditure','F12']].map(([name,cell])=>JSON.stringify([ss.getSheetByName(name).getRange(cell).getValue(),ss.getSheetByName(name).getRange(cell).getFormula()]));
  const before=digest(),selected=selectors();
  SUPPORT_CACHE_REFRESH();
  const after=digest();
  const report={sourceNotesUnchanged:before[0]===after[0],sourceClaimsUnchanged:before[1]===after[1],selectorsRestored:JSON.stringify(selected)===JSON.stringify(selectors()),lastPublished:PropertiesService.getScriptProperties().getProperty('SUPPORT_CACHE_LAST_SUCCESS')||''};
  if(!report.sourceNotesUnchanged||!report.sourceClaimsUnchanged||!report.selectorsRestored||!report.lastPublished)throw Error('Source comparison needs review. Live loading was not changed.');
  Logger.log(JSON.stringify(report));return report;
}
function SUPPORT_CACHE_timed_(operation,type,work){
  const start=Date.now();
  let status='failed';
  try{
    const result=work();
    status='ok';
    return result;
  }finally{
    Logger.log(operation+' '+type+' '+status+' '+(Date.now()-start)+' ms');
  }
}
function SUPPORT_CACHE_publish_(key,generation,payload){
  const text=JSON.stringify(payload),hash=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8));
  // Snapshots expire at Melbourne midnight or in three hours, whichever is first.
  const zone='Australia/Melbourne',today=Utilities.formatDate(new Date(),zone,'yyyy-MM-dd');
  const tomorrow=new Date(Utilities.parseDate(today+' 12:00',zone,'yyyy-MM-dd HH:mm').getTime()+86400000);
  const midnight=Utilities.parseDate(Utilities.formatDate(tomorrow,zone,'yyyy-MM-dd')+' 00:00',zone,'yyyy-MM-dd HH:mm');
  const expiry=new Date(Math.min(Date.now()+3*3600000,midnight.getTime()));
  const type=key.split(':')[0];
  SUPPORT_CACHE_timed_('write',type,()=>{
    if(!SUPPORT_CACHE_rpc_('support_cache_publish',{p_key:key,p_generation:generation,p_payload:payload,p_hash:hash,p_expires:expiry.toISOString()}))throw Error('Sheets changed while preparing records. Refresh will retry.');
  });
  SUPPORT_CACHE_timed_('verify',type,()=>{
    const rows=SUPPORT_CACHE_rpc_('support_cache_read',{p_key:key});
    if(!rows[0]||SUPPORT_CACHE_canonical_(rows[0].payload)!==SUPPORT_CACHE_canonical_(JSON.parse(text)))throw Error('Prepared record comparison failed.');
  });
}
function SUPPORT_CACHE_REFRESH(){
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='SUPPORT_CACHE_REFRESH').forEach(t=>ScriptApp.deleteTrigger(t));
  if(!SUPPORT_CACHE_enabled_())return;
  if(Session.getEffectiveUser().getEmail().toLowerCase()!=='georgia.cranko@gmail.com')throw Error('Owner access required.');
  const p=PropertiesService.getScriptProperties();
  // Never hold the bridge nonce lock while preparing records.
  const lease=LockService.getUserLock();if(!lease.tryLock(1000))return;
  try{
    if(Number(p.getProperty('SUPPORT_CACHE_LEASE_UNTIL')||0)>Date.now())return;
    p.setProperty('SUPPORT_CACHE_LEASE_UNTIL',String(Date.now()+7*60000));
  }finally{lease.releaseLock();}
  const previousRequest=SUPPORT_WEB_REQUEST_;
  let token='';
  try{
    SUPPORT_WEB_REQUEST_={email:'georgia.cranko@gmail.com'};
    const generation=SUPPORT_CACHE_timed_('generation','cache',()=>SUPPORT_CACHE_rpc_('support_cache_generation',{}));
    const current=Utilities.formatDate(new Date(),'Australia/Melbourne','yyyy-MM');
    const selected=SUPPORT_CACHE_timed_('read','support',()=>SUPPORT_APP_data_('',''));
    if(selected.financeUnlocked!==false)throw Error('Support snapshot unexpectedly contains unlocked finances.');
    SUPPORT_CACHE_publish_('support:selected',generation,selected);
    const selectedKey=selected.selectedMonth||selected.journal.monthKey;
    if(!/^\d{4}-\d{2}$/.test(selectedKey))throw Error('Selected month is unavailable.');
    selected.selectedMonth=selectedKey;
    SUPPORT_CACHE_publish_('support:'+selectedKey,generation,selected);
    SUPPORT_CACHE_publish_('journal:'+selectedKey,generation,selected.journal);
    // Read the finance projection internally, without changing anyone's app session.
    token=Utilities.getUuid()+Utilities.getUuid();
    CacheService.getUserCache().put('SUPPORT_APP_FINANCE_TOKEN_'+token,p.getProperty('SUPPORT_APP_FINANCE_EPOCH')||'unlocked',300);
    const months=[...new Set([selectedKey,current])];
    for(const month of months){
      const result=SUPPORT_CACHE_timed_('read','finance',()=>SUPPORT_APP_data_(token,month));
      if(!result.financeUnlocked||result.selectedMonth!==month)throw Error('Finance snapshot validation failed.');
      SUPPORT_CACHE_publish_('finance:'+month,generation,result);
      if(month===selectedKey)SUPPORT_CACHE_publish_('finance:selected',generation,result);
      SUPPORT_CACHE_publish_('calendar:'+month,generation,result.calendar);
      if(month!==selectedKey || SUPPORT_CACHE_canonical_(result.journal)!==SUPPORT_CACHE_canonical_(selected.journal)){
        SUPPORT_CACHE_publish_('journal:'+month,generation,result.journal);
      }
      if(month!==selectedKey){
        const support=SUPPORT_CACHE_timed_('read','support',()=>SUPPORT_APP_data_('',month));
        if(support.financeUnlocked!==false)throw Error('Support snapshot validation failed.');
        SUPPORT_CACHE_publish_('support:'+month,generation,support);
      }
    }
    SUPPORT_CACHE_publish_('init',generation,SUPPORT_CACHE_timed_('read','init',()=>SUPPORT_APP_submitInit_()));
    p.deleteProperty('SUPPORT_CACHE_PENDING');p.setProperty('SUPPORT_CACHE_LAST_SUCCESS',new Date().toISOString());
    Logger.log('Prepared app records published and verified.');
  }catch(error){
    p.setProperty('SUPPORT_CACHE_PENDING','1');
    if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='SUPPORT_CACHE_REFRESH'))ScriptApp.newTrigger('SUPPORT_CACHE_REFRESH').timeBased().after(180000).create();
    throw Error('Prepared app record refresh failed. Original Sheets records are retained.');
  }finally{
    if(token)CacheService.getUserCache().remove('SUPPORT_APP_FINANCE_TOKEN_'+token);
    SUPPORT_WEB_REQUEST_=previousRequest;p.deleteProperty('SUPPORT_CACHE_LEASE_UNTIL');
  }
}
