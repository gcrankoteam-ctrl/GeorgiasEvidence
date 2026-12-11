const sourceLabel = 'My saved day notes in Georgia’s Records';
const fullDate = new Intl.DateTimeFormat('en-AU', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
const fullMonth = new Intl.DateTimeFormat('en-AU', {month:'long', year:'numeric', timeZone:'UTC'});
const dayLabel = date => fullDate.format(new Date(date + 'T12:00Z'));
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
const hasText = value => typeof value === 'string' && value.trim().length > 0;
const hasDuration = row => Number.isSafeInteger(row.minutes) && row.minutes >= 0;
const plural = (number, label) => number + ' ' + label + (number === 1 ? '' : 's');

function validRows(rows, today) {
  const unique = new Map();
  for (const row of rows) {
    if (!row || row.source !== 'personal' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || row.date > today) continue;
    const parsed = new Date(row.date + 'T12:00Z');
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(row.date + 'T')) unique.set(row.date,row);
  }
  return [...unique.values()].sort((a,b) => a.date.localeCompare(b.date));
}

function selectedRows({allRows = [],selectedDates,today}) {
  return validRows(allRows,today).filter(row => selectedDates.has(row.date));
}

function duration(minutes) {
  const hours = Math.floor(minutes/60);
  const remainder = minutes % 60;
  return [hours ? plural(hours,'hour') : '', remainder || !hours ? plural(remainder,'minute') : ''].filter(Boolean).join(' ');
}

function selectionSummary(notes) {
  const timed = notes.filter(hasDuration);
  const minutes = timed.reduce((sum,row) => sum + row.minutes,0);
  const conflicts = notes.filter(note => !hasDuration(note) && new Set((note.entries || []).filter(hasDuration).map(entry => entry.minutes)).size > 1).length;
  const qualification = conflicts ? ' ' + plural(conflicts,'date') + (conflicts === 1 ? ' has' : ' have') + ' different recorded durations and ' + (conflicts === 1 ? 'is' : 'are') + ' excluded from the total.' : '';
  return `${plural(notes.length,'selected date')}. ${timed.length ? duration(minutes) + ' of support recorded across ' + plural(timed.length,'day') + '.' : 'No single recorded daily duration.'}${qualification}`;
}

function answer(label, text) {
  const recorded = hasText(text);
  return `<div><dt>${label}</dt><dd${recorded ? '' : ' class="pp-blank"'}>${recorded ? escape(text) : 'Unrecorded'}</dd></div>`;
}

function evidence(row, printable = false) {
  const date = dayLabel(row.date);
  const titleTag = printable ? 'h2' : 'h4';
  const labelTag = printable ? 'h3' : 'h5';
  const actions = printable ? '' : `<div class="pp-actions"><button type="button" data-personal="open-day" data-date="${row.date}" aria-label="Open day note for ${date}">Open day note</button><button type="button" data-personal="pack-toggle" data-date="${row.date}" aria-label="Remove ${date} from review pack">Remove</button></div>`;
  const entries = row.entries?.length ? row.entries : [row];
  const groups = entries.map((entry,index) => {
    const label = entries.length > 1 ? `<p class="pp-source-num">Original note ${index + 1} of ${entries.length}</p>` : '';
    return `${label}<div class="pp-fields"><section><${labelTag}>Support received</${labelTag}><dl>${answer('Recorded support time',hasDuration(entry) ? duration(entry.minutes) : null)}${answer('Support I received',entry.support)}${answer('Highest assistance recorded',entry.assistance)}</dl></section>
      <section><${labelTag}>Goals and outcomes</${labelTag}><dl>${answer('My goal',entry.goal)}${answer('What happened',entry.outcome)}</dl></section></div>`;
  }).join('');
  return `<article class="pp-evidence"><header><${titleTag}>${date}</${titleTag}><p>${sourceLabel}.</p></header>
    ${groups}${actions}</article>`;
}

function candidate(row, selected) {
  const date = dayLabel(row.date);
  const description = [row.goal,row.support,row.assistance,row.outcome].find(hasText);
  const detail = description || (hasDuration(row) ? duration(row.minutes) + ' of recorded support.' : 'Day note');
  return `<li><button type="button" class="pp-choice" data-personal="pack-toggle" data-date="${row.date}" aria-pressed="${selected}" aria-label="${selected ? 'Remove ' : 'Add '}${date} ${selected ? 'from' : 'to'} review pack"><span class="pp-mark" aria-hidden="true">${selected ? '&#10003;' : '+'}</span><span><strong>${date}</strong><small>${escape(detail)}</small></span></button></li>`;
}

export function packHTML(props) {
  const {rows = [],month,today,selectedDates} = props;
  const selected = selectedRows(props);
  const candidates = validRows(rows,today).filter(row => row.date.slice(0,7) === month).reverse();
  const monthText = fullMonth.format(new Date(month + '-01T12:00Z'));
  return `<section class="pp-pack" aria-labelledby="pp-title"><header class="pp-head"><div><h2 id="pp-title" tabindex="-1">Support and goals review pack</h2><p>${sourceLabel}.</p></div><button type="button" class="button primary" data-personal="pack-download"${selected.length ? '' : ' disabled'}>Download printable pack</button></header>
    <div class="pp-layout"><section class="pp-picker"><h3>Choose day notes</h3><p>${monthText}</p>${candidates.length ? `<ul>${candidates.map(row => candidate(row,selectedDates.has(row.date))).join('')}</ul>` : '<p>No day notes for this month.</p>'}</section>
    <section class="pp-preview" aria-labelledby="pp-preview-title"><h3 id="pp-preview-title">Pack preview</h3><p>${selected.length ? selectionSummary(selected) : 'Choose a date to include its recorded support, goals and outcomes.'}</p>
    ${selected.map(row => evidence(row)).join('')}</section></div></section>`;
}

export function downloadPersonalPack(props) {
  const selected = selectedRows(props);
  if (!selected.length) return false;
  const title = 'Support and goals review pack';
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title><style>*{box-sizing:border-box}body{max-width:53rem;margin:2rem auto;padding:0 clamp(1rem,4vw,3rem);font:1rem/1.5 system-ui,sans-serif;color:#253e47}h1,h2,h3{color:#125d66;line-height:1.25;margin:.8rem 0 .35rem}p{margin:.25rem 0}article{border-top:2px solid #83a5b3;padding:1rem 0;margin-top:1rem}dl{margin:.4rem 0}dl div{margin:.35rem 0}dt{font-weight:600}dd,blockquote{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}blockquote{border-left:3px solid #83a5b3;padding-left:.8rem}.pp-blank{color:#496270}.pp-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(14rem,100%),1fr));gap:.5rem 1.3rem}@media print{body{max-width:none;margin:0;padding:0;font-size:11pt}article header,h2,h3,dt{break-after:avoid}p,blockquote,dd{orphans:3;widows:3}@page{margin:17mm}}</style>
    </head><body><main><h1>${title}</h1><p>${sourceLabel}.</p><p>${selectionSummary(selected)}</p>${selected.map(row => evidence(row,true)).join('')}</main></body></html>`;
  const href = URL.createObjectURL(new Blob([html], {type:'text/html;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = href;
  const range = selected.length === 1 ? selected[0].date : selected[0].date + '-to-' + selected.at(-1).date;
  link.download = `my-support-and-goals-${range}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href),30000);
  return true;
}
