const format = options => new Intl.DateTimeFormat('en-AU', {...options, timeZone:'UTC'});
const monthName = format({month:'long', year:'numeric'});
const dayName = format({weekday:'long', day:'numeric', month:'long'});
const shortDate = format({weekday:'short', day:'numeric'});
const shortMonth = format({month:'short'});
const toDate = date => new Date(date + 'T12:00:00Z');
const ratings = {easier:'Easier than usual', usual:'About usual', harder:'Harder than usual'};
const columns = [
  {key:'easier', code:'E', label:'Easier than usual'},
  {key:'usual', code:'U', label:'About usual'},
  {key:'harder', code:'H', label:'Harder than usual'},
  {key:'outing', code:'O', label:'Outing'},
  {key:'appointment', code:'A', label:'Appointment attended'},
  {key:'social', code:'S', label:'Social activity'},
  {key:'mood', code:'M', label:'Mood described'},
  {key:'assistance', code:'AS', label:'Assistance described'},
  {key:'pain', code:'P', label:'Increased pain'},
  {key:'fatigue', code:'F', label:'Increased fatigue'},
  {key:'swallow', code:'SW', label:'Swallowing harder than usual'},
  {key:'sheet', code:'SC', label:'Sheet change'}
];

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[char]));
}

function recordedTime(minutes) {
  if (!Number.isSafeInteger(minutes) || minutes < 0) return null;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return [hours ? hours + (hours === 1 ? ' hour' : ' hours') : '',
    mins || !hours ? mins + (mins === 1 ? ' minute' : ' minutes') : ''].filter(Boolean).join(' ');
}

function observation(value) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function markCell(row, {key, label}) {
  let value = row[key];
  if (Object.hasOwn(ratings, key)) {
    if (row.rating === key) value = true;
    else if (Object.hasOwn(ratings, row.rating)) {
      return '<td><span class="sr-only">Another rating selected</span></td>';
    } else value = null;
  }
  const recorded = value === true || typeof value === 'string' && Boolean(value.trim());
  const status = recorded ? 'Recorded' : value === false ? 'Recorded no' : 'Unrecorded';
  const glyph = recorded ? '✓' : value === false ? '○' : '';
  return '<td data-field="' + key + '"' + (recorded ? ' class="pt-marked"' : '') + ' title="' + label + ', ' + status + '">' +
    '<span aria-hidden="true">' + glyph + '</span><span class="sr-only">' + status + '</span></td>';
}

function dateCell(date, row, selected, today) {
  const parsed = toDate(date);
  const label = dayName.format(parsed);
  const weekday = shortDate.formatToParts(parsed).find(part => part.type === 'weekday').value;
  const day = '<span class="pt-weekday">' + weekday + '</span><span class="pt-day-number">' + Number(date.slice(8)) + '</span>';
  if (date > today) return '<th scope="row" class="pt-date pt-later">' + day + '</th>';
  return '<th scope="row" class="pt-date"><button type="button" data-personal="day" data-date="' + date +
    '" aria-controls="personal-day-detail" aria-label="' + label + ', ' + (row ? 'open day note' : 'no day note') + '" aria-pressed="' +
    (date === selected) + '"' + (date === today ? ' aria-current="date"' : '') + '>' + day + '</button></th>';
}

function matrix(dates, notes, selected, today) {
  if (!dates.length) return '<p class="pt-empty">There are no day notes with this rating in the selected dates.</p>';
  const legend = columns.map(({key,code,label}) => '<li data-field="' + key + '"><i aria-hidden="true"></i><b>' + code + '</b> ' + label + '</li>').join('');
  const headings = columns.map(({code,label}) => '<th scope="col"><abbr title="' + label + '" aria-label="' + label + '">' + code + '</abbr></th>').join('');
  const rows = dates.map(date => {
    const row = notes.get(date);
    const data = row ? columns.map(col => markCell(row, col)).join('') :
      columns.map(() => '<td class="pt-blank" title="' + (date > today ? 'Upcoming' : 'No day note') + '"><span class="sr-only">' + (date > today ? 'Upcoming' : 'No day note') + '</span></td>').join('');
    return '<tr class="' + [date === selected ? 'pt-current' : '', date > today ? 'pt-future' : ''].filter(Boolean).join(' ') + '">' + dateCell(date,row,selected,today) + data + '</tr>';
  });
  return '<ul class="pt-legend" aria-label="Tracker columns">' + legend + '</ul>' +
    '<p class="pt-key"><span><b aria-hidden="true">✓</b> Recorded</span><span><b aria-hidden="true">○</b> Recorded no</span><span>Blank means unmarked.</span></p>' +
    '<div class="pt-matrix-scroll" role="region" aria-label="Scrollable monthly tracker" tabindex="0"><table class="pt-matrix">' +
    '<caption class="sr-only">Dated observations in my day notes</caption><colgroup><col class="pt-date-width"><col span="' + columns.length + '"></colgroup>' +
    '<thead><tr><th scope="col" class="pt-date">Day</th>' + headings + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
}

function pairs(fields) {
  return '<dl class="pt-values">' + fields.map(([label,value]) => '<div><dt>' + label + '</dt><dd' +
    (value == null ? ' class="pt-unrecorded">Unrecorded' : '>' + escapeHTML(value)) + '</dd></div>').join('') + '</dl>';
}

function detail(date, row, today, selectedDates, canEdit) {
  const start = '<div id="personal-day-detail" tabindex="-1" class="pt-detail">';
  if (!date) return start + '</div>';
  const formatted = dayName.format(toDate(date));
  const heading = '<h3>' + formatted + '</h3>';
  let edit = '';
  if (date <= today && canEdit) {
    const sourceCount = row?.sourceIds?.length || 0;
    if (sourceCount > 1) {
      edit = row.sourceIds.map((_, index) => '<button type="button" class="pt-edit" data-personal="edit" data-date="' + date +
        '" data-note-index="' + index + '">Open original note ' + (index + 1) + '</button>').join('');
    } else {
      edit = '<button type="button" class="pt-edit" data-personal="edit" data-date="' + date + '">' +
        (row ? 'Open saved day note' : 'Add day note') + '</button>';
    }
  }
  if (!row) return start + heading + '<p>No day note for this date in this view.</p>' + edit + '</div>';
  const fields = [
    ['Day rating', Object.hasOwn(ratings, row.rating) ? ratings[row.rating] : null], ['Today’s shade of blue', observation(row.shade)],
    ['Recorded support hours', recordedTime(row.minutes)], ['Support I received', observation(row.support)], ['Highest assistance recorded', observation(row.assistance)],
    ['My goal', observation(row.goal)], ['What happened', observation(row.outcome)]
  ];
  const additional = columns.slice(3).filter(col => col.key !== 'assistance').map(col => [col.label,observation(row[col.key])]);
  const note = typeof row.note === 'string' && row.note.trim()
    ? '<p class="pt-note-text">' + escapeHTML(row.note) + '</p>' : '';
  const included = selectedDates.has(date);
  const pack = '<button type="button" class="pt-pack" data-personal="pack-toggle" data-date="' + date + '" aria-pressed="' + included + '">' +
    (included ? 'Remove from review pack' : 'Add to review pack') + '</button>';
  return start + heading + '<p class="pt-from">' + (row.sourceIds?.length > 1 ? row.sourceIds.length + ' saved personal notes.' : 'My saved day note.') + '</p>' + note + pairs(fields) +
    '<details class="pt-other"><summary>Activities and observations</summary>' + pairs(additional) + '</details>' +
    '<div class="pt-actions">' + pack + edit + '</div></div>';
}

export function personalTrackerHTML({rows, month, week, day, today, rating, selectedDates = new Set(), canEdit = true}) {
  const firstDate = toDate(month + '-01');
  const daysInMonth = new Date(Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() + 1, 0)).getUTCDate();
  const chosenWeek = Number(week);
  const filtered = Number.isInteger(chosenWeek) && chosenWeek >= 1 && chosenWeek <= Math.ceil(daysInMonth / 7);
  const first = filtered ? (chosenWeek - 1) * 7 + 1 : 1;
  const last = filtered ? Math.min(first + 6, daysInMonth) : daysInMonth;
  const allDates = Array.from({length:last - first + 1}, (_, i) => month + '-' + String(i + first).padStart(2,'0'));
  const notes = new Map(rows.filter(row => allDates.includes(row.date) && row.date <= today).map(row => [row.date,row]));
  const hasRating = Object.hasOwn(ratings, rating);
  const dates = hasRating ? allDates.filter(date => notes.get(date)?.rating === rating) : allDates;
  const elapsed = dates.filter(date => date <= today);
  const noted = elapsed.filter(date => notes.has(date));
  const selected = elapsed.includes(day) ? day : noted.at(-1) || elapsed.at(-1);
  const period = filtered ? (first === last ? String(first) : first + ' to ' + last) + ' ' + shortMonth.format(firstDate) : monthName.format(firstDate);
  const ratingFilter = hasRating ? '<p class="pt-filter">' + ratings[rating] + '<button type="button" class="pt-all" data-personal="clear-rating">Clear rating</button></p>' : '';
  const coverage = noted.length + (noted.length === 1 ? ' day with a note' : ' days with notes');
  return '<section id="personal-tracker" class="pt-tracker" aria-labelledby="personal-tracker-title">' +
    '<header class="pt-head"><h2 id="personal-tracker-title" tabindex="-1">Monthly tracker</h2><div class="pt-month-row"><p>' + period + '</p>' +
    (filtered ? '<button type="button" class="pt-all" data-personal="all-weeks">Show whole month</button>' : '') +
    '</div><p class="pt-coverage">' + coverage + '</p>' + ratingFilter + '</header>' + matrix(dates,notes,selected,today) +
    detail(selected,notes.get(selected),today,selectedDates,canEdit) + '</section>';
}
