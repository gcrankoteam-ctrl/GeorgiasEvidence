/**
 * Weekly reminder email renderer for Georgia Support.
 *
 * Source data must be verified by the calling Apps Script code before rendering.
 * This file deliberately does not install a trigger or send worker emails.
 * Deploy this module into the live bound Apps Script project and call
 * SUPPORT_WEEKLY_buildEmail_ after reading verified notes, shifts and calendar.
 */
var SUPPORT_WEEKLY_COLORS_ = {
  supported: '#AF4C9B',
  other: '#B7DFF2',
  funded: '#102D65',
  nonFunded: '#B4BAC5',
  away: '#D49B42'
};

function SUPPORT_WEEKLY_escape_(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function SUPPORT_WEEKLY_link_(url, allowedHost) {
  try {
    var match = /^https:\/\/([^\/?#]+)/i.exec(String(url || ''));
    if (!match) return '';
    var host = match[1].toLowerCase();
    if (host !== allowedHost) return '';
    return SUPPORT_WEEKLY_escape_(url);
  } catch (e) { return ''; }
}

function SUPPORT_WEEKLY_buildEmail_(data) {
  if (!data || !data.workerName) throw new Error('Verified worker required.');
  if (!Array.isArray(data.notes) || !Array.isArray(data.events))
    throw new Error('Verified notes and events arrays required.');
  if (data.notesVerified !== true || data.eventsVerified !== true)
    throw new Error('Notes and calendar must be verified before generating email.');
  var hasNotes = data.notes.length > 0;
  var subject = hasNotes ?
    'An annoying nudge to catch up on writing notes for Georgia' :
    'A nudge toward the upcoming week from Georgia';
  var greeting = 'Hey ' + String(data.workerName).trim() + ',';
  var lead = hasNotes ?
    'Just a reminder that you still need to fill in your shift notes for these shifts.' :
    'Well done for getting through the week, and for having no outstanding shift notes. 🩵';
  var secondary = hasNotes ?
    'Also, a more important reminder that Georgia appreciates everything you do, including taking the time to write these silly notes. 🩵' : '';
  var signinLabel = hasNotes ? 'Sign In' : "Sign in to check in with Georgia's existence.";
  var signin = 'https://georgias.supportevidence.deno.net/signin?view=support';
  var left = '<p style="margin:0 0 20px">' + SUPPORT_WEEKLY_escape_(greeting) + '</p>' +
    '<p style="margin:0 0 22px">' + SUPPORT_WEEKLY_escape_(lead) + '</p>' +
    (secondary ? '<p style="margin:0 0 24px">' + SUPPORT_WEEKLY_escape_(secondary) + '</p>' : '') +
    '<p style="margin:0 0 28px"><a href="' + signin + '" style="display:inline-block;background:#168496;color:#fff;text-decoration:none;padding:12px 18px;border-radius:7px;font-weight:600">' + SUPPORT_WEEKLY_escape_(signinLabel) + '</a></p>';
  var notePlain = [];
  data.notes.forEach(function (note) {
    if (!note || !note.dateLabel || !note.timeLabel) throw new Error('Note requires date and time.');
    var link = SUPPORT_WEEKLY_link_(note.url, 'georgias.supportevidence.deno.net');
    if (!link || !/\/app\.html\?/.test(String(note.url)) || !/[?&]view=shift(?:&|#|$)/.test(String(note.url)))
      throw new Error('Unverified shift note URL.');
    var title = String(note.dateLabel) + ', ' + String(note.timeLabel);
    left += '<p style="margin:0 0 20px"><a href="' + link +
      '" style="color:#155db0;text-decoration:underline">' +
      SUPPORT_WEEKLY_escape_(title) + '</a></p>';
    notePlain.push(title + '\n' + String(note.url));
  });
  var right = '<div style="font-weight:600;margin-bottom:12px">Upcoming Week</div>';
  var eventPlain = [];
  if (!data.events.length) right += '<p style="font-size:13px">No upcoming events listed.</p>';
  data.events.forEach(function (event) {
    if (!event || !event.dayLabel || !event.title || !event.timeLabel)
      throw new Error('Event requires day, title and time.');
    var link = SUPPORT_WEEKLY_link_(event.url, 'www.google.com') ||
      SUPPORT_WEEKLY_link_(event.url, 'calendar.google.com');
    if (!link || !/\/calendar\/event\?/.test(String(event.url)) && !/\/event\?/.test(String(event.url)))
      throw new Error('Unverified Google Calendar event URL.');
    var color = SUPPORT_WEEKLY_COLORS_[event.category];
    if (!color) throw new Error('Unrecognised calendar category.');
    var openSingleAway = event.category === 'away' &&
      event.singleShift === true && event.needsCover === true && event.coverConfirmed !== true;
    var detail = openSingleAway ? '<div style="margin-top:6px;font-size:12px">Text Georgia if you are able to come.</div>' : '';
    right += '<div style="border-top:1px solid #C9DBE1;padding:12px 0">' +
      '<div style="font-weight:600;font-size:13px;margin-bottom:6px">' +
      SUPPORT_WEEKLY_escape_(event.dayLabel) + '</div>' +
      '<table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
      '<td width="4" style="background:' + color + ';font-size:4px">&nbsp;</td>' +
      '<td style="padding-left:9px"><a style="color:#16465A;text-decoration:underline" href="' + link + '">' +
      SUPPORT_WEEKLY_escape_(event.title) + '</a><div style="font-size:12px">' +
      SUPPORT_WEEKLY_escape_(event.timeLabel) + '</div>' + detail + '</td></tr></table></div>';
    eventPlain.push(String(event.dayLabel) + ': ' + String(event.title) + ', ' +
      String(event.timeLabel) + (openSingleAway ? '\nText Georgia if you are able to come.' : '') +
      '\n' + String(event.url));
  });
  var html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#252525;font-size:16px;line-height:1.55;max-width:800px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>' +
    '<td valign="top" width="64%" style="padding:0 20px 0 0">' + left + '</td>' +
    '<td valign="top" width="36%" style="background:#EEF6F8;border:1px solid #BDD4DC;' +
    'padding:12px;color:#16465A;font-size:14px">' + right + '</td></tr></table></div>';
  var plain = greeting + '\n\n' + lead + (secondary ? '\n\n' + secondary : '') +
    '\n\n' + signinLabel + '\n' + signin +
    (notePlain.length ? '\n\n' + notePlain.join('\n\n') : '') +
    '\n\nUpcoming Week\n' + (eventPlain.length ? eventPlain.join('\n\n') : 'No upcoming events listed.');
  return {subject:subject, htmlBody:html, body:plain};
}

/**
 * Safe dry-run: log the rendered subject and return the complete preview.
 * Does not send mail. Demonstration data only.
 */
function SUPPORT_WEEKLY_previewExample() {
  return SUPPORT_WEEKLY_buildEmail_({
    workerName:'Hannah', notesVerified:true, eventsVerified:true,
    notes:[{dateLabel:'Monday (5 Oct)', timeLabel:'8am to 2:30pm',
      url:'https://georgias.supportevidence.deno.net/app.html?view=shift&date=2026-10-05&worker=Hannah&minutes=390#submit'}],
    events:[{dayLabel:'Tuesday, 24 Nov',title:'Mr Pea away',
      timeLabel:'2:30pm to 4:30pm',category:'away',singleShift:true,
      needsCover:true,coverConfirmed:false,
      url:'https://www.google.com/calendar/event?eid=Y3MzOGY3ZDBjMTQyOWY0OTMxMmFhYzQzYmZjN2ZjMGFkMmNjYTRiMmJhOSBjMzE5NmE3ODI0NDMzMmMyOTU3NjU2OTY3ODZmYWNmNWU5MzAyOWE0ZWRkZDliYjE1OGZkZGIxNWY4NzlkNmIwQGc&ctz=Australia/Melbourne'}]
  });
}
