function SUPPORT_APP_financeOwner_(){
  if(SUPPORT_WEB_REQUEST_) return;
  const active=String(Session.getActiveUser().getEmail()||'').toLowerCase();
  const effective=String(Session.getEffectiveUser().getEmail()||'').toLowerCase();
  if(!active||active!==effective)throw new Error('Use the private app while signed into the script owner account.');
}
function SUPPORT_APP_financeChallenge_(){
  SUPPORT_APP_financeOwner_();
  const props=PropertiesService.getScriptProperties(),cache=CacheService.getUserCache();
  const existing=props.getProperty('SUPPORT_APP_FINANCE_SALT');
  if(existing)return {configured:true,salt:existing,iterations:600000};
  let salt=cache.get('SUPPORT_APP_FINANCE_SETUP_SALT');
  if(!salt){salt=Utilities.getUuid()+Utilities.getUuid();cache.put('SUPPORT_APP_FINANCE_SETUP_SALT',salt,300);}
  return {configured:false,salt:salt,iterations:600000};
}
function SUPPORT_APP_financeUnlock_(proof,setup){
  SUPPORT_APP_financeOwner_();
  const props=PropertiesService.getScriptProperties(),cache=CacheService.getUserCache();
  if(!/^[A-Za-z0-9+/]{43}=$/.test(String(proof||'')))throw new Error('The password check is invalid.');
  const lock=setup===true?LockService.getScriptLock():LockService.getUserLock();
  if(!lock.tryLock(5000))throw new Error(setup===true?'Another update is running. Try again.':'Another finance sign-in is running. Try again.');
  try{
    const failures=Number(cache.get('SUPPORT_APP_FINANCE_FAILURES')||0);
    if(failures>=5)throw new Error('Too many incorrect attempts. Try again in 10 minutes.');
    const sessionEpoch=props.getProperty('SUPPORT_APP_FINANCE_EPOCH')||'unlocked';
    let expected=props.getProperty('SUPPORT_APP_FINANCE_VERIFIER'),pepper=props.getProperty('SUPPORT_APP_FINANCE_PEPPER');
    if(!expected){
      if(setup!==true)throw new Error('Set a password first.');
      const resetOwner=props.getProperty('SUPPORT_APP_FINANCE_RESET_OWNER');
      const setupEmail=String(SUPPORT_WEB_REQUEST_?SUPPORT_WEB_REQUEST_.email:Session.getActiveUser().getEmail()).toLowerCase();
      if(resetOwner&&setupEmail!==resetOwner)throw new Error('Georgia must set the new finances password.');
      const salt=cache.get('SUPPORT_APP_FINANCE_SETUP_SALT');if(!salt)throw new Error('Password setup expired. Reload this view.');
      pepper=Utilities.getUuid()+Utilities.getUuid();
      const verifier=Utilities.base64Encode(Utilities.computeHmacSha256Signature(String(proof),pepper));
      props.setProperties({SUPPORT_APP_FINANCE_SALT:salt,SUPPORT_APP_FINANCE_PEPPER:pepper,SUPPORT_APP_FINANCE_VERIFIER:verifier});
      props.deleteProperty('SUPPORT_APP_FINANCE_RESET_OWNER');
      cache.remove('SUPPORT_APP_FINANCE_SETUP_SALT');
    }else{
      if(setup===true)throw new Error('A password has already been set. Reload this view to unlock.');
      const actual=Utilities.base64Encode(Utilities.computeHmacSha256Signature(String(proof),pepper));
      let difference=expected.length^actual.length;for(let i=0;i<Math.max(expected.length,actual.length);i++)difference|=(expected.charCodeAt(i)||0)^(actual.charCodeAt(i)||0);
      if(difference){cache.put('SUPPORT_APP_FINANCE_FAILURES',String(failures+1),600);throw new Error('Incorrect password.');}
    }
    cache.remove('SUPPORT_APP_FINANCE_FAILURES');
    const token=Utilities.getUuid()+Utilities.getUuid();cache.put('SUPPORT_APP_FINANCE_TOKEN_'+token,sessionEpoch,900);
    return {token:token,expiresIn:900};
  }finally{lock.releaseLock();}
}function SUPPORT_APP_financeAllowed_(token){
  if(!token||!/^[a-zA-Z0-9-]{60,100}$/.test(String(token)))return false;
  try{SUPPORT_APP_financeOwner_();return CacheService.getUserCache().get('SUPPORT_APP_FINANCE_TOKEN_'+token)===(PropertiesService.getScriptProperties().getProperty('SUPPORT_APP_FINANCE_EPOCH')||'unlocked');}catch(error){return false;}
}
function SUPPORT_APP_financeKeepAlive_(token){
  SUPPORT_APP_financeOwner_();
  const cache=CacheService.getUserCache(),sessionEpoch=cache.get('SUPPORT_APP_FINANCE_TOKEN_'+String(token));
  if(!SUPPORT_APP_financeAllowed_(token))throw Error('Finance session expired. Enter your password again.');
  cache.put('SUPPORT_APP_FINANCE_TOKEN_'+String(token),sessionEpoch,900);
  return {expiresIn:900};
}
function RESET_FINANCES_PASSWORD() {
  const owner = 'georgia.cranko@gmail.com';
  const active = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  const effective = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if ((typeof SUPPORT_WEB_REQUEST_ !== 'undefined' && SUPPORT_WEB_REQUEST_) || active !== owner || effective !== owner) {
    throw new Error('Only Georgia can reset the finance password from the Apps Script editor.');
  }
  const scriptLock = LockService.getScriptLock();
  if (!scriptLock.tryLock(5000)) throw new Error('Another update is running. Try again.');
  const userLock = LockService.getUserLock();
  let userLocked = false;
  try {
    userLocked = userLock.tryLock(5000);
    if (!userLocked) throw new Error('A finance sign-in is running. Try again.');
    const props = PropertiesService.getScriptProperties();
    props.setProperties({SUPPORT_APP_FINANCE_RESET_OWNER:owner,SUPPORT_APP_FINANCE_EPOCH:Utilities.getUuid()});
    ['SUPPORT_APP_FINANCE_SALT','SUPPORT_APP_FINANCE_PEPPER','SUPPORT_APP_FINANCE_VERIFIER'].forEach(key => props.deleteProperty(key));
    const cache = CacheService.getUserCache();
    cache.remove('SUPPORT_APP_FINANCE_SETUP_SALT');
    cache.remove('SUPPORT_APP_FINANCE_FAILURES');
    console.log('Finance password reset. Reload the app, open Finances and set a new password. Existing finance sessions are now locked.');
  } finally {
    if (userLocked) userLock.releaseLock();
    scriptLock.releaseLock();
  }
}
