/**
 * Appointment and activity notifications for Georgia's support app.
 *
 * This is an Apps Script module, NOT executed by Deno.
 * Install in the live, bound Apps Script project. Invoke
 * SUPPORT_NOTIFY_afterConfirmedCalendarSave_ only AFTER the calendar save
 * has completed successfully and its authoritative affected workers are known.
 *
 * Never take recipient addresses from a browser request.
 * Pass verified worker email addresses from the server-side roster.
 */
function SUPPORT_NOTIFY_afterConfirmedCalendarSave_(change) {
  if (!change || !change.confirmedSaved) throw Error('A confirmed calendar save is required.');
  var type = String(change.type || '');
  if (type !== 'Appointment' && type !== 'Activity') return {status:'not-applicable'};
  var action = String(change.action || 'created').toLowerCase();
  if (['created','updated','cancelled'].indexOf(action) < 0) throw Error('Invalid calendar action.');
  var id = String(change.eventId || '').trim();
  var version = String(change.eventVersion || '').trim();
  if (!id || !version) throw Error('Saved event ID and version are required.');
  var contacts = Array.isArray(change.affectedWorkers) ? change.affectedWorkers : [];
  var recipients = {};
  contacts.forEach(function (worker) {
    if (!worker || worker.verifiedFromRoster !== true) return;
    var address = String(worker.email || '').toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return;
    recipients[address] = true;
  });
  var emails = Object.keys(recipients);
  if (!emails.length) return {status:'no-verified-recipients'};
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var pending = [];
  try {
    emails.forEach(function (email) {
      var key = 'SUPPORT_NOTIFY_' + Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
          [id,version,action,email].join('|'))).slice(0,42);
      // Reserve before sending. An uncertain send is never blindly retried.
      if (!props.getProperty(key)) {
        props.setProperty(key,JSON.stringify({state:'reserved',at:new Date().toISOString()}));
        pending.push({email:email,key:key});
      }
    });
  } finally { lock.releaseLock(); }
  var title = String(change.title || type).trim().slice(0,180);
  var date = String(change.date || '').trim();
  var time = String(change.time || '').trim();
  var link = String(change.calendarUrl || '');
  if (link && !/^https:\/\/(calendar\.google\.com|www\.google\.com)\//i.test(link)) link = '';
  var subject = type + ' ' + action + ': ' + (date || title);
  // No wellbeing, disability, clinical or private note text in notifications.
  var body = 'A scheduled ' + type.toLowerCase() + ' affecting your support shift was ' + action + '.\n\n' +
    'Event: ' + title + '\nDate: ' + date + (time ? '\nTime: ' + time : '') +
    (link ? '\nCalendar: ' + link : '') + '\n\nPlease check the updated calendar.';
  var sent = 0, uncertain = 0;
  pending.forEach(function (item) {
    try {
      MailApp.sendEmail({to:item.email,subject:subject,body:body,name:'Georgia Support Hub'});
      props.setProperty(item.key,JSON.stringify({state:'sent',at:new Date().toISOString()}));
      sent++;
    } catch (error) {
      // Message may have left the server before the error. Flag for manual
      // review instead of risking a second notification.
      props.setProperty(item.key,JSON.stringify({state:'delivery-uncertain',at:new Date().toISOString(),message:String(error.message || error).slice(0,200)}));
      uncertain++;
    }
  });
  return {status:uncertain?'review-required':'processed',sent:sent,uncertain:uncertain,alreadyHandled:emails.length-pending.length};
}
