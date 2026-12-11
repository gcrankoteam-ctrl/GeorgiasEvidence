// Owner-confirmed late My Day handover. No scheduled trigger is changed.
function NIGHT_lateContext_(date, fingerprint, lines, hasPanel) {
  if (!SUPPORT_WEB_REQUEST_ || SUPPORT_WEB_REQUEST_.email !== 'georgia.cranko@gmail.com') throw Error('Owner access required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[a-f0-9]{64}$/.test(fingerprint) ||
      !Array.isArray(lines) || lines.length > 2 || lines.some(l=>typeof l!=='string') || lines.join('\n\n').length>12000 ||
      typeof hasPanel!=='boolean' || (!lines.length&&!hasPanel)) throw Error('Invalid late handover.');
  const now=new Date(),today=NIGHT_day_(now),cut=Utilities.parseDate(date+' 21:00','Australia/Melbourne','yyyy-MM-dd HH:mm');
  if (NIGHT_day_(cut)!==date||now<cut||Date.parse(today)-Date.parse(date)>86400000) throw Error('Choose today or yesterday, after 9 pm on that date.');
  const ss=SpreadsheetApp.openById(SUPPORT_APP_SHEET_ID),helpers=NDIA_APP.nightHelpers_(),next=helpers.next(ss,now);
  if (!next||!next.visitors.length) throw Error('No next support person found.');
  const addresses=next.visitors.map(v=>helpers.address(v.name));
  if(addresses.some(a=>!a))throw Error('Next support person could not be verified.');
  const recipientKey=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([next.name,addresses.map(a=>a.toLowerCase()).sort()]),Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
  const props=PropertiesService.getScriptProperties(),key='NIGHT_MANUAL_'+date+'_'+fingerprint,scheduled=props.getProperty('NIGHT_MAIL_'+date);
  const state=props.getProperty(key)||'';
  return {next,helpers,recipientKey,key,state,scheduled:scheduled==='sent'?'sent':scheduled?'check_delivery':props.getProperty('NIGHT_DONE')===date?'completed':'unknown'};
}
function SUPPORT_APP_personalLateHandoverPreview_(date,fingerprint,lines,hasPanel){
  const c=NIGHT_lateContext_(date,fingerprint,lines,hasPanel);
  return {recipient:c.next.name,recipientKey:c.recipientKey,scheduled:c.scheduled,alreadySent:c.state==='sent',deliveryUncertain:!!c.state&&c.state!=='sent'};
}
function SUPPORT_APP_personalLateHandoverSend_(date,fingerprint,lines,hasPanel,recipientKey,shade){
  if(shade!==undefined&&shade!==''&&!/^#[0-9a-f]{6}$/i.test(shade))throw Error('Invalid mood shade.');
  const c=NIGHT_lateContext_(date,fingerprint,lines,hasPanel);
  if(c.recipientKey!==recipientKey)throw Error('The next support person changed. Preview again.');
  if(c.state==='sent')return {sent:true,alreadySent:true,recipient:c.next.name};
  if(c.state||c.scheduled==='check_delivery')throw Error('Check previous email delivery before retrying.');
  // Worker notes still follow their existing consent and scheduled sender.
  const batch={items:[],lines:lines,shade:shade||'',dayLink:hasPanel?SUPPORT_APP_createDayLink_(date,[]):''};
  const plan=NIGHT_plan_(c.next,c.helpers,batch);
  NIGHT_once_(c.key,plan.mail);
  return {sent:true,alreadySent:false,recipient:c.next.name};
}
