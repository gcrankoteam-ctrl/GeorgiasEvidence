export const ratingLabels = {
  easier: 'Easier than usual',
  usual: 'About usual',
  harder: 'Harder than usual'
};

const monthFormat = new Intl.DateTimeFormat('en-AU', {month:'long', year:'numeric', timeZone:'UTC'});
const shortMonthFormat = new Intl.DateTimeFormat('en-AU', {month:'short', timeZone:'UTC'});
const weekdayFormat = new Intl.DateTimeFormat('en-AU', {weekday:'short', timeZone:'UTC'});
const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const duration = minutes => minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '');

function monthDays(month) {
  const first = new Date(month + '-01T12:00:00Z');
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return Array.from({length:last}, (_, i) => month + '-' + String(i + 1).padStart(2, '0'));
}

function dayRange(first, last, monthName) {
  const start = Number(first.slice(8)), end = Number(last.slice(8));
  return (start === end ? start : start + ' to ' + end) + ' ' + monthName;
}

function weekTotals(days, byDate, today, monthName, selectedWeek) {
  const totals = [];
  for (let start = 0; start < days.length; start += 7) {
    const dates = days.slice(start, start + 7);
    const week = totals.length + 1;
    const notes = dates.map(date => byDate.get(date)).filter(Boolean);
    const timed = notes.filter(row => Number.isSafeInteger(row.minutes) && row.minutes >= 0);
    const minutes = timed.reduce((sum, row) => sum + row.minutes, 0);
    totals.push({
      label:dayRange(dates[0], dates.at(-1), monthName), kind:'recorded', value:minutes,
      amount:timed.length ? duration(minutes) : dates[0] > today ? 'Upcoming' : notes.length ? 'Time unrecorded' : 'No notes',
      action:'week', key:week, selected:week === Number(selectedWeek), disabled:!notes.length
    });
  }
  return totals;
}

function ratingTotals(rows, selected) {
  return Object.entries(ratingLabels).map(([key,label]) => {
    const value = rows.filter(row => row.rating === key).length;
    return {label, kind:key, value, amount:count(value,'day'), action:'rating', key, selected:selected === key, disabled:!value};
  });
}

function choice(group) {
  return 'type="button" data-personal="' + group.action + '" data-' + group.action + '="' + group.key
    + '" aria-controls="personal-tracker" aria-pressed="' + group.selected + '"' + (group.disabled ? ' disabled' : '');
}

function bars(groups, max) {
  return '<div class="chart-bars">' + groups.map(group =>
    '<button class="chart-row" ' + choice(group) + ' data-kind="' + group.kind + '"><span class="bar-label">' + group.label
    + '</span><span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:' + (max ? group.value / max * 100 : 0)
    + '%"></span></span><span class="bar-value">' + group.amount + '</span></button>'
  ).join('') + '</div>';
}

function table(groups, time) {
  return '<div class="table-wrap"><table class="chart-table"><caption class="sr-only">'
    + (time ? 'Recorded support time by week' : 'Day rating counts') + '</caption><thead><tr><th scope="col">'
    + (time ? 'Dates' : 'Rating') + '</th><th scope="col">' + (time ? 'Recorded support time' : 'Days') + '</th></tr></thead><tbody>'
    + groups.map(group => '<tr><th scope="row"><button class="text-button" ' + choice(group) + '>' + group.label
      + '</button></th><td>' + group.amount + '</td></tr>').join('') + '</tbody></table></div>';
}

export function ratingsHTML({rows, month, today, rating, week, ratingsTable = false, ratingsMode = 'ratings'}) {
  const monthDate = new Date(month + '-01T12:00:00Z');
  const days = monthDays(month);
  const dateSet = new Set(days);
  const byDate = new Map(rows.filter(row => dateSet.has(row.date) && row.date <= today).map(row => [row.date, row]));
  const notes = [...byDate.values()];
  const time = ratingsMode === 'time';
  const title = time ? 'Support time' : 'Day ratings';
  const groups = time ? weekTotals(days, byDate, today, shortMonthFormat.format(monthDate), week) : ratingTotals(notes, rating);
  const completed = time ? notes.filter(row => Number.isSafeInteger(row.minutes) && row.minutes >= 0).length : groups.reduce((sum, g) => sum + g.value, 0);
  const blank = notes.length - completed;
  const max = time ? Math.max(0, ...groups.map(g => g.value)) : completed;
  const coverage = count(completed,'day') + (time ? ' with recorded support time' : ' rated') + ' in ' + monthFormat.format(monthDate) + '.'
    + (blank ? ' ' + count(blank,'note') + (time ? ' without a duration.' : ' without a rating.') : '');
  return '<section class="pr-ratings chart-panel" id="personal-ratings" aria-labelledby="pr-ratings-title"><div class="chart-head"><h2 id="pr-ratings-title">'
    + title + '</h2><button class="table-toggle" type="button" data-personal="ratings-table" aria-controls="pr-ratings-values">'
    + (ratingsTable ? 'Show chart' : 'Show table') + '</button></div>'
    + '<div class="chart-tabs" role="group" aria-label="Rating or time chart"><button type="button" data-personal="ratings-mode" data-mode="ratings" aria-pressed="'
    + !time + '">Day ratings</button><button type="button" data-personal="ratings-mode" data-mode="time" aria-pressed="' + time + '">Support time</button></div>'
    + '<p class="chart-context">' + coverage + '</p><div id="pr-ratings-values">' + (ratingsTable ? table(groups,time) : bars(groups,max)) + '</div>'
    + (max && !ratingsTable ? '<p class="chart-scale">Scale, 0 to ' + (time ? duration(max) : count(max,'day')) + '.</p>' : '')
    + '<p class="chart-note">Select a ' + (time ? 'week' : 'rating') + ' to see its dated entries in the tracker.</p></section>';
}

// The midpoint colour gives neighbouring recorded days a continuous transition.
// A missing colour never borrows a neighbouring day's shade.
function shadeMidpoint(first, second) {
  return '#' + [1,3,5].map(i => Math.round((parseInt(first.slice(i,i+2),16) + parseInt(second.slice(i,i+2),16))/2).toString(16).padStart(2,'0')).join('');
}

function ordinalDay(number) {
  const ending = number % 100;
  return number + (ending >= 11 && ending <= 13 ? 'th' : ({1:'st',2:'nd',3:'rd'}[number % 10] || 'th'));
}

export function shadeTimelineHTML({rows, month, today, day}) {
  const days = monthDays(month).filter(date => date <= today);
  const dateSet = new Set(days);
  const notes = new Map(rows.filter(row => dateSet.has(row.date) && row.date <= today).map(row => [row.date, row]));
  const monthDate = new Date(month + '-01T12:00:00Z');
  const name = shortMonthFormat.format(monthDate);
  const entries = days.map(date => {
    const note = notes.get(date);
    const color = typeof note?.shadeColor === 'string' && /^#[0-9a-f]{6}$/i.test(note.shadeColor) ? note.shadeColor : '';
    const label = typeof note?.shade === 'string' && note.shade.trim() ? note.shade.trim() : color;
    const kind = !note ? 'absent' : color ? 'recorded' : label ? 'label-only' : 'blank';
    return {date, color, label, kind};
  });
  const meanings = {blank:'Shade unrecorded', absent:'No note', 'label-only':'Colour unavailable'};
  const shaded = entries.filter(e => e.kind === 'recorded' || e.kind === 'label-only').length;
  const list = entries.map((entry, i) => {
    const {date, color, kind} = entry, number = i + 1;
    const dateText = number + ' ' + name;
    const label = entry.label || meanings[kind];
    const hasNote = kind !== 'absent';
    const previous = entries[i-1]?.color, next = entries[i+1]?.color;
    const swatch = color ? ' style="--shade-color:' + color + ';--shade-start:' + (previous ? shadeMidpoint(previous,color) : color) + ';--shade-end:' + (next ? shadeMidpoint(color,next) : color) + '"' : '';
    const description = dateText + ', ' + label + (kind === 'label-only' ? ', colour unavailable' : '');
    const content = '<span class="sr-only">' + escape(description) + '</span>';
    const weekday = weekdayFormat.format(new Date(date + 'T12:00:00Z')).toLowerCase().slice(0,3);
    const tick = '<span>' + weekday + '</span><span>' + ordinalDay(number) + '</span>';
    return '<li data-kind="' + kind + '"' + swatch + '>'
      + (hasNote ? '<button class="pr-shade-segment" type="button" data-personal="timeline-day" data-date="' + date
        + '" aria-controls="personal-tracker" aria-pressed="' + (date === day) + '" aria-label="' + escape(description + '. Open day note.') + '" title="' + escape(description) + '">' + content + '</button>'
        : '<div class="pr-shade-segment" title="' + escape(description) + '">' + content + '</div>')
      + '<span class="pr-shade-tick" aria-hidden="true">' + tick + '</span></li>';
  }).join('');
  const legend = Object.entries(meanings).filter(([kind]) => entries.some(e => e.kind === kind)).map(([kind,label]) =>
    '<span class="pr-shade-legend-item" data-kind="' + kind + '"><span class="pr-shade-legend-swatch" aria-hidden="true"></span>' + label + '</span>').join('');
  const selected = entries.find(e => e.date === day);
  return '<section class="pr-shades" id="personal-shade-timeline" aria-labelledby="pr-shades-title"><h2 id="pr-shades-title">Shade of blue timeline</h2>'
    + '<p class="pr-shade-coverage">' + count(shaded,'day') + ' with a recorded shade in ' + monthFormat.format(monthDate) + '.</p>'
    + (days.length ? '<div class="pr-shade-scroll" tabindex="0" role="region" aria-label="Monthly shade timeline, scroll horizontally if needed"><ol class="pr-shade-ribbon" style="--shade-days:' + days.length + '" aria-label="Daily shades in date order">' + list + '</ol></div>' : '')
    + (legend ? '<div class="pr-shade-legend" aria-label="Timeline key">' + legend + '</div>' : '')
    + (selected ? '<p class="pr-shade-selection">' + Number(selected.date.slice(8)) + ' ' + name + ', ' + escape(selected.label || meanings[selected.kind]) + '</p>' : '')
    + '</section>';
}
