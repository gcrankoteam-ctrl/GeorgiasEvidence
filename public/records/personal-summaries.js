const ratings = {easier: 'Easier', usual: 'Usual', harder: 'Harder'};
const dateFormatter = options => new Intl.DateTimeFormat('en-AU', {...options, timeZone:'UTC'});
const monthName = dateFormatter({month:'long', year:'numeric'});
const shortMonth = dateFormatter({month:'short'});
const sourceDate = dateFormatter({day:'numeric', month:'short'});
const fullDate = dateFormatter({day:'numeric', month:'long', year:'numeric'});
const asDate = value => new Date(value + 'T12:00:00Z');
const html = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const written = value => typeof value === 'string' && value.trim() !== '';

function monthNotes({rows, month, today}) {
  const firstDate = asDate(month + '-01');
  const totalDays = new Date(Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() + 1, 0)).getUTCDate();
  const iso = day => month + '-' + String(day).padStart(2, '0');
  const byDay = new Map((rows || []).map(row => [row.date, row]));
  const weeks = [];
  for (let first = 1; first <= totalDays; first += 7) {
    const last = Math.min(first + 6, totalDays);
    const notes = [];
    for (let day = first; day <= last; day++) {
      const date = iso(day);
      if (date <= today && byDay.has(date)) notes.push(byDay.get(date));
    }
    weeks.push({number:weeks.length + 1, notes, future:iso(first) > today,
      label:(first === last ? first : first + ' to ' + last) + ' ' + shortMonth.format(firstDate)});
  }
  const elapsed = iso(1) > today ? 0 : today >= iso(totalDays) ? totalDays : Number(today.slice(8));
  return {weeks, all:weeks.flatMap(w => w.notes), elapsed, name:monthName.format(firstDate)};
}

function supportTime(rows) {
  const minutes = rows.map(n => n.minutes).filter(v => Number.isSafeInteger(v) && v >= 0);
  if (!minutes.length) return {value:'Unrecorded', coverage:'0 of ' + count(rows.length, 'day') + ' with time'};
  const sum = minutes.reduce((total,n) => total + n, 0);
  const hours = Math.floor(sum / 60), remainder = sum % 60;
  const value = [hours || !remainder ? hours + ' h' : '', remainder ? remainder + ' min' : ''].filter(Boolean).join(' ');
  return {value, coverage:minutes.length + ' of ' + count(rows.length, 'day') + ' with time'};
}

function dateButton(date) {
  const instant = asDate(date);
  return '<button type="button" class="ps-source" data-personal="open-day" data-date="' + html(date) + '" aria-label="Read my day note for ' +
    fullDate.format(instant) + '">' + sourceDate.format(instant) + '</button>';
}

function weekButton(week) {
  return '<button type="button" class="ps-source" data-personal="week" data-week="' + week.number +
    '" aria-label="Show ' + week.label + ' in the tracker">View week in tracker</button>';
}

function ratingCounts(notes) {
  const totals = {easier:0, usual:0, harder:0, missing:0};
  for (const row of notes) {
    if (typeof row.rating === 'string' && Object.hasOwn(ratings, row.rating)) totals[row.rating]++;
    else totals.missing++;
  }
  return '<dl class="ps-ratings">' + Object.entries({...ratings, missing:'Unrecorded'}).map(([key,label]) =>
    '<div><dt>' + label + '</dt><dd>' + count(totals[key], 'day') + '</dd></div>').join('') + '</dl>';
}

function quotedFields(notes, key, noValue) {
  const datesByValue = new Map();
  for (const row of notes) {
    if (!written(row[key])) continue;
    const value = row[key].trim();
    if (!datesByValue.has(value)) datesByValue.set(value, []);
    datesByValue.get(value).push(row.date);
  }
  if (!datesByValue.size) return '<p class="ps-absent">' + noValue + '</p>';
  return '<ul class="ps-quotes">' + [...datesByValue].map(([value, dates]) =>
    '<li><span class="ps-words">' + html(value) + '</span>' +
    '<span class="ps-dates">' + dates.map(dateButton).join('') + '</span></li>'
  ).join('') + '</ul>';
}

function weekList(weeks, compact) {
  return '<ul class="ps-weeks">' + weeks.map(week => {
    const title = '<span>' + week.label + '</span>';
    if (!week.notes.length) return '<li class="ps-blank">' + title + '<small>' + (week.future ? 'Upcoming' : 'No day notes') + '</small></li>';
    const support = supportTime(week.notes);
    const detail = '<p class="ps-line"><span>Recorded support hours</span><strong>' + support.value + '</strong><small>' +
      support.coverage + '</small></p>' + '<h4>My day ratings</h4>' + ratingCounts(week.notes) +
      '<h4>Support I received</h4>' + quotedFields(week.notes, 'support', 'No support description recorded.') +
      '<h4>Highest assistance recorded</h4>' + quotedFields(week.notes, 'assistance', 'No assistance description recorded.') +
      (!compact ? ['goal', 'outcome'].map(field => week.notes.some(note => written(note[field]))
        ? '<h4>' + (field === 'goal' ? 'Goals in my notes' : 'Outcomes in my notes') + '</h4>' + quotedFields(week.notes, field, '') : '').join('') : '') +
      '<div class="ps-week-foot"><span class="ps-dates" aria-label="Dated notes">' + week.notes.map(n => dateButton(n.date)).join('') +
      '</span>' + weekButton(week) + '</div>';
    return '<li><details class="ps-week"><summary>' + title + '<small>' + count(week.notes.length, 'recorded day') +
      (compact && support.value !== 'Unrecorded' ? ', ' + support.value : '') + '</small></summary><div class="ps-week-body">' + detail + '</div></details></li>';
  }).join('') + '</ul>';
}

export function weekSummariesHTML(props) {
  const {weeks} = monthNotes(props);
  return '<details class="ps-compact"><summary>Week summaries</summary>' + weekList(weeks, true) + '</details>';
}

export function summariesHTML(props) {
  const {weeks, all, elapsed, name} = monthNotes(props);
  const title = '<header class="ps-head"><h2 id="personal-summary-title">Monthly summary</h2><span>' + name + '</span></header>';
  if (!all.length) {
    return '<section class="ps-summary" aria-labelledby="personal-summary-title">' + title +
      '<p class="ps-no-notes">' + (elapsed ? 'No day notes for this month.' : 'This month is upcoming.') + '</p></section>';
  }
  const time = supportTime(all);
  const personalFields = [
    ['support', 'Support I received', 'No support description recorded.'],
    ['assistance', 'Highest assistance recorded', 'No assistance description recorded.'],
    ['goal', 'Goals in my notes', 'No goal recorded.'],
    ['outcome', 'Outcomes in my notes', 'No outcome recorded.']
  ];
  return '<section class="ps-summary" aria-labelledby="personal-summary-title">' + title +
    '<div class="ps-body"><div class="ps-totals"><div><h3>Days with a note</h3><strong>' + all.length + ' of ' + elapsed + '</strong>' +
    '</div><div><h3>Recorded support hours</h3><strong>' + time.value + '</strong><small>' + time.coverage + '</small></div></div>' +
    '<section class="ps-tones"><h3>My day ratings</h3>' + ratingCounts(all) + '</section>' +
    personalFields.map(([field,label,empty]) => '<section class="ps-text-section"><h3>' + label + '</h3>' + quotedFields(all,field,empty) + '</section>').join('') +
    '<section class="ps-week-section"><h3>Week summaries</h3>' + weekList(weeks, false) + '</section></div></section>';
}
