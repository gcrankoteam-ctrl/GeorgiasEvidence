/**
 * Handover email body builder for the Google Apps Script backend.
 *
 * This file is a source template. It does not send email or install itself into
 * the live Apps Script project. Call it from the existing handover sender after
 * that sender resolves the next worker, submitter, note row and fields.
 *
 * Do not change the sender's recipient selection, deduplication, or auth logic.
 */
function SUPPORT_APP_formatHandoverEmail_(nextName, submittedBy, practicalNote, worthNoting, noteRow, siteUrl) {
  var recipient = String(nextName || '').trim();
  var worker = String(submittedBy || '').trim();
  var practical = String(practicalNote || '').trim();
  var written = String(worthNoting || '').trim();
  var row = Number(noteRow);
  var origin = String(siteUrl || '').trim().replace(/\/$/, '');
  var noteUrl = /^https:\/\/[^/?#]+(?::\d+)?$/i.test(origin) &&
      Number.isSafeInteger(row) && row >= 2
    ? origin + '/note.html?noteRow=' + encodeURIComponent(String(row))
    : '';

  var intro = 'Hi ' + recipient + ', as you are, or were, the next person to see Georgia and Myra, you are the chosen one to receive this note.';
  var paragraphs = [intro];
  if (practical) {
    paragraphs.push(worker + ' wanted to mention to you:');
    paragraphs.push(practical);
  }
  if (written) {
    paragraphs.push(practical ? 'They also wrote in their notes:' : worker + ' wrote in their notes:');
    paragraphs.push(written);
  }
  if (noteUrl) paragraphs.push('View shift note: ' + noteUrl);

  var esc = function(s) {
    return String(s).replace(/[&<>"']/g, function(ch) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
    });
  };
  var htmlParagraph = function(s) {
    return '<p style="font-size:16px;line-height:1.55;margin:0 0 18px;white-space:pre-wrap">' +
      esc(s) + '</p>';
  };
  var htmlParts = [htmlParagraph(intro)];
  if (practical) htmlParts.push(htmlParagraph(worker + ' wanted to mention to you:'), htmlParagraph(practical));
  if (written) htmlParts.push(htmlParagraph(practical ? 'They also wrote in their notes:' : worker + ' wrote in their notes:'), htmlParagraph(written));
  if (noteUrl) htmlParts.push('<p><a href="' + esc(noteUrl) + '" style="color:#146a87">View shift note</a></p>');

  return {
    subject: 'A note from ' + worker,
    plainBody: paragraphs.join('\n\n'),
    htmlBody: '<div style="max-width:640px;font-family:Arial,Helvetica,sans-serif;color:#243e47">' +
      htmlParts.join('') + '</div>',
    noteUrl: noteUrl
  };
}
