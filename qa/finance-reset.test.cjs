const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const source=fs.readFileSync('qa/finance-reset.fixture.gs','utf8');
const owner='georgia.cranko@gmail.com',oldProof='A'.repeat(43)+'=',newProof='B'.repeat(43)+'=';
function app(){
 const p=new Map([['SUPPORT_APP_FINANCE_SALT','fictional-salt'],['SUPPORT_APP_FINANCE_PEPPER','fictional-pepper'],['SUPPORT_APP_FINANCE_VERIFIER',crypto.createHmac('sha256','fictional-pepper').update(oldProof).digest('base64')],['UNRELATED_SETTING','unchanged']]);
 const cache=new Map(),logs=[];let active=owner,effective=owner;
 const locks={script:{free:true,held:false},user:{free:true,held:false}};
 const lock=kind=>({tryLock(){if(!locks[kind].free||locks[kind].held)return false;locks[kind].held=true;return true;},releaseLock(){locks[kind].held=false;}});
 const context=vm.createContext({SUPPORT_WEB_REQUEST_:null,Session:{getActiveUser:()=>({getEmail:()=>active}),getEffectiveUser:()=>({getEmail:()=>effective})},PropertiesService:{getScriptProperties:()=>({getProperty:k=>p.get(k)||null,setProperties:values=>Object.entries(values).forEach(([k,v])=>p.set(k,v)),deleteProperty:k=>p.delete(k)})},CacheService:{getUserCache:()=>({get:k=>cache.get(k)||null,put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},LockService:{getScriptLock:()=>lock('script'),getUserLock:()=>lock('user')},Utilities:{getUuid:()=>crypto.randomUUID(),computeHmacSha256Signature:(v,k)=>crypto.createHmac('sha256',k).update(v).digest(),base64Encode:v=>Buffer.from(v).toString('base64')},console:{log:v=>logs.push(v)}});
 vm.runInContext(source,context);
 return {context,p,cache,logs,locks,setIdentity(a,e=a){active=a;effective=e;}};
}
test('existing password and finance sessions work unchanged before reset',()=>{
 const a=app(),token=a.context.SUPPORT_APP_financeUnlock_(oldProof,false).token;
 assert.equal(a.context.SUPPORT_APP_financeAllowed_(token),true);a.context.SUPPORT_APP_financeKeepAlive_(token);assert.equal(a.context.SUPPORT_APP_financeAllowed_(token),true);
 assert.throws(()=>a.context.SUPPORT_APP_financeUnlock_(newProof,false),/Incorrect password/);
});
test('reset clears only password settings, locks old sessions and reserves setup for the owner',()=>{
 const a=app(),oldToken=a.context.SUPPORT_APP_financeUnlock_(oldProof,false).token;
 a.context.RESET_FINANCES_PASSWORD();
 for(const key of ['SALT','PEPPER','VERIFIER'])assert.equal(a.p.has('SUPPORT_APP_FINANCE_'+key),false);
 assert.equal(a.p.get('UNRELATED_SETTING'),'unchanged');assert.equal(a.context.SUPPORT_APP_financeAllowed_(oldToken),false);assert.throws(()=>a.context.SUPPORT_APP_financeKeepAlive_(oldToken),/expired/);
 assert.equal(a.p.get('SUPPORT_APP_FINANCE_RESET_OWNER'),owner);assert.equal(a.context.SUPPORT_APP_financeChallenge_().configured,false);
 a.context.SUPPORT_WEB_REQUEST_={email:'someone@example.invalid'};assert.throws(()=>a.context.SUPPORT_APP_financeUnlock_(newProof,true),/Georgia must/);assert.equal(a.p.has('SUPPORT_APP_FINANCE_VERIFIER'),false);
 a.context.SUPPORT_WEB_REQUEST_={email:owner};const token=a.context.SUPPORT_APP_financeUnlock_(newProof,true).token;
 assert.equal(a.context.SUPPORT_APP_financeAllowed_(token),true);assert.equal(a.p.has('SUPPORT_APP_FINANCE_RESET_OWNER'),false);a.context.SUPPORT_APP_financeKeepAlive_(token);assert.equal(a.context.SUPPORT_APP_financeAllowed_(token),true);
 assert.throws(()=>a.context.SUPPORT_APP_financeUnlock_(oldProof,false),/Incorrect password/);assert.equal(a.context.SUPPORT_APP_financeAllowed_(oldToken),false);
 assert.doesNotMatch(a.logs.join(' '),new RegExp(newProof.replace(/[+]/g,'\\+')));
});
test('reset cannot run through the bridge or another account',()=>{
 const a=app(),before=JSON.stringify([...a.p]);a.context.SUPPORT_WEB_REQUEST_={email:owner};assert.throws(()=>a.context.RESET_FINANCES_PASSWORD(),/Only Georgia/);assert.equal(JSON.stringify([...a.p]),before);
 a.context.SUPPORT_WEB_REQUEST_=null;a.setIdentity('someone@example.invalid');assert.throws(()=>a.context.RESET_FINANCES_PASSWORD(),/Only Georgia/);assert.equal(JSON.stringify([...a.p]),before);
});
test('busy locks leave password settings intact and release acquired locks',()=>{
 for(const kind of ['script','user']){const a=app(),before=JSON.stringify([...a.p]);a.locks[kind].free=false;assert.throws(()=>a.context.RESET_FINANCES_PASSWORD(),/running/);assert.equal(JSON.stringify([...a.p]),before);assert.equal(a.locks.script.held,false);assert.equal(a.locks.user.held,false);}
});
test('an in-flight keepalive cannot revive a session after reset',()=>{
 const a=app(),token=a.context.SUPPORT_APP_financeUnlock_(oldProof,false).token;
 const allowed=a.context.SUPPORT_APP_financeAllowed_;a.context.SUPPORT_APP_financeAllowed_=t=>{const value=allowed(t);a.context.RESET_FINANCES_PASSWORD();return value;};
 a.context.SUPPORT_APP_financeKeepAlive_(token);a.context.SUPPORT_APP_financeAllowed_=allowed;assert.equal(allowed(token),false);
});
