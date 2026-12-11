const fields = {
  outing: {label: 'Outings', help: 'Days I recorded going out.'},
  social: {label: 'Social activity', help: 'Days I recorded social contact.'},
  appointment: {label: 'Appointments attended', help: 'Days I recorded attending an appointment.'},
  mood: {label: 'Mood described', help: 'Days I described my mood in my note.'},
  assistance: {label: 'Assistance level recorded', help: 'Days I recorded a level of assistance.'},
  hours: {label: 'Recorded support hours', help: 'Total support time recorded in my day notes.'}
};
const keys = Object.keys(fields);
const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

function duration(minutes) {
  if (!minutes) return '0 h';
  const hours = Math.floor(minutes / 60);
  const extra = minutes % 60;
  return [hours ? hours + ' h' : '', extra ? extra + ' min' : ''].filter(Boolean).join(' ');
}

function summarise(rows, field) {
  if (field === 'hours') {
    const timed = rows.filter(row => Number.isFinite(row.minutes) && row.minutes >= 0);
    return {value: timed.length ? timed.reduce((sum, row) => sum + row.minutes, 0) : null, known: timed.length};
  }
  if (field === 'mood' || field === 'assistance') {
    const labels = rows.map(row => row[field]).filter(value => typeof value === 'string' && value.trim());
    const counts = new Map();
    for (const label of labels) counts.set(label, 1 + (counts.get(label) || 0));
    return {value: labels.length || null, known: labels.length, counts};
  }
  const known = rows.filter(row => typeof row[field] === 'boolean');
  return {value: known.length ? known.filter(row => row[field]).length : null, known: known.length};
}

function buildWeeks(rows, month, today) {
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const dates = rows.filter(row => row.date.startsWith(month + '-') && row.date <= today);
  const weeks = [];
  for (let first = 1; first <= last; first += 7) {
    const end = Math.min(first + 6, last);
    const start = month + '-' + String(first).padStart(2, '0');
    const endDate = month + '-' + String(end).padStart(2, '0');
    const notes = dates.filter(row => row.date >= start && row.date <= endDate);
    weeks.push({
      number: weeks.length + 1, count: notes.length, future: start > today,
      range: first === end ? String(first) : first + ' to ' + end,
      values: Object.fromEntries(keys.map(key => [key, summarise(notes, key)]))
    });
  }
  return weeks;
}

function valueText(week, field) {
  if (week.future) return 'Upcoming';
  if (!week.count) return 'No notes';
  const point = week.values[field];
  if (point.value === null) return 'Unrecorded';
  return field === 'hours' ? duration(point.value) : plural(point.value, 'day');
}

function weekButton(week, selected, text) {
  return 'type="button" data-personal="week" data-week="' + week.number + '" aria-controls="personal-tracker" aria-pressed="' + (week.number === Number(selected))
    + '" aria-label="' + escape(text) + '"';
}

function axis(ticks, side) {
  return '<div aria-hidden="true" class="pc-axis pc-axis-' + side + '">' + ticks.map((tick, index) =>
    '<span style="top:' + (100 * index / (ticks.length - 1)) + '%">' + tick + '</span>').join('') + '</div>';
}

function hoursTicks(weeks) {
  const max = Math.max(0, ...weeks.map(week => week.values.hours.value || 0));
  const increment = [15, 30, 60, 120, 240, 480, 720].find(minutes => 4 * minutes >= max)
    || Math.ceil(max / 240) * 60;
  return [4, 3, 2, 1, 0].map(tick => tick * increment);
}

function plot(weeks, chosen, selected) {
  const bars = chosen.filter(key => key !== 'hours');
  const hours = chosen.includes('hours');
  const leftMax = Math.max(2, 2 * Math.ceil(Math.max(0, ...weeks.flatMap(week => bars.map(key => week.values[key].value || 0))) / 2));
  const ticks = hoursTicks(weeks);
  const clusters = weeks.map(week => {
    const items = bars.map(key => {
      const val = week.values[key].value;
      return '<i class="pc-bar" aria-hidden="true" data-pc="' + key + '" style="height:' + (100 * (val || 0) / leftMax)
        + '%"' + (val === null || val === 0 ? ' data-flat' : '') + '></i>';
    }).join('');
    const title = week.count ? 'Days ' + week.range + '. ' + chosen.map(key => fields[key].label + ', ' + valueText(week, key)).join('. ') + '. Read my notes.' : '';
    if (!week.count) return '<span class="pc-group pc-empty">' + items + '</span>';
    return '<button class="pc-group" ' + weekButton(week, selected, title) + ' title="' + escape(title) + '">' + items + '</button>';
  }).join('');

  let overlay = '';
  if (hours) {
    let line = '';
    let points = '';
    let pen = false;
    weeks.forEach((week, index) => {
      const value = week.values.hours.value;
      if (value === null) { pen = false; return; }
      const x = 100 * (index + .5) / weeks.length;
      const y = 100 - (100 * value / ticks[0]);
      line += (pen ? ' L' : ' M') + x + ' ' + y;
      pen = true;
      const title = 'Days ' + week.range + ', ' + duration(value) + ' of recorded support. Read my notes.';
      const position = 'style="left:' + x + '%;top:' + y + '%"';
      const shortTime = duration(value).replace(' h', 'h').replace(' min', 'm');
      points += '<button class="pc-point" ' + weekButton(week, selected, title) + ' title="' + escape(title) + '" ' + position + '><i></i></button>'
        + '<span class="pc-point-label" aria-hidden="true" ' + (y <= 25 ? 'data-below ' : '') + position + '><span>' + shortTime + '</span></span>';
    });
    overlay = '<svg class="pc-line" viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false" aria-hidden="true"><path d="'
      + line.trim() + '" vector-effect="non-scaling-stroke"/></svg>' + points;
  }
  const dates = weeks.map(week => '<div><span>' + week.range + '</span><small>' + (week.count ?
    plural(week.count, 'note') :
    week.future ? 'Upcoming' : 'No notes') + '</small></div>').join('');
  return '<div class="pc-plot" style="--pc-weeks:' + weeks.length + '" data-left="' + Boolean(bars.length) + '" data-right="' + hours + '">'
    + '<div class="pc-axis-title"><span>' + (bars.length ? 'Days recorded' : '') + '</span><span>' + (hours ? 'Support time' : '') + '</span></div>'
    + '<div class="pc-figure">' + (bars.length ? axis([leftMax, leftMax / 2, 0], 'left') : '<span></span>')
    + '<div class="pc-plane"><div class="pc-groups">' + clusters + '</div>' + overlay + '</div>'
    + (hours ? axis(ticks.map(value => (value / 60) + ' h'), 'right') : '<span></span>') + '</div>'
    + '<div class="pc-ticks" aria-label="Days of the month">' + dates + '</div></div>';
}

function weekTable(weeks, chosen, selected) {
  const header = chosen.map(key => '<th scope="col">' + fields[key].label + '</th>').join('');
  const rows = weeks.map(week => {
    const label = 'Days ' + week.range + '. ' + plural(week.count, 'day note') + '. Read my notes.';
    const weekName = week.count ? '<button ' + weekButton(week, selected, label) + '>' + week.range + '</button>' : week.range;
    return '<tr><th scope="row">' + weekName + '</th>' + chosen.map(key => {
      const value = week.values[key];
      const tally = value.counts && [...value.counts].map(([category, n]) => escape(category) + ', ' + plural(n, 'day')).join('. ');
      const coverage = value.value !== null && value.known < week.count ? (value.known + ' of ' + plural(week.count, 'note') + ' with a value') : '';
      return '<td>' + valueText(week, key) + (coverage ? '<small>' + coverage + '</small>' : '')
        + (tally ? '<small>' + tally + '</small>' : '') + '</td>';
    }).join('') + '</tr>';
  }).join('');
  return '<div class="pc-table-wrap" tabindex="0" role="region" aria-label="My weekly values"><table><caption class="sr-only">Weekly counts and recorded duration from my day notes</caption>'
    + '<thead><tr><th scope="col">Days</th>' + header + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function recordedLabels(weeks, key, selected) {
  const documented = weeks.filter(period => period.values[key].counts?.size);
  if (!documented.length) return '';
  const title = key === 'mood' ? 'How I described my mood' : 'Assistance levels in my notes';
  return '<section class="pc-recorded" aria-labelledby="pc-recorded-title"><h3 id="pc-recorded-title">' + title + '</h3><ul>'
    + documented.map(period => {
      const labels = [...period.values[key].counts].map(([label, number]) =>
        '<span>' + escape(label) + ', ' + plural(number, 'day') + '</span>').join('');
      const name = 'Days ' + period.range + '. Read the day notes for this week.';
      return '<li><button ' + weekButton(period, selected, name) + '>Days ' + period.range + '</button><div>' + labels + '</div></li>';
    }).join('') + '</ul></section>';
}

export function personalChartHTML({rows, month, week, table = false, measure = 'all', today}) {
  const weeks = buildWeeks(rows, month, today);
  const focus = keys.includes(measure) ? measure : 'all';
  const present = key => weeks.some(w => w.values[key].value !== null);
  const visible = focus === 'all' ? keys.filter(present) : [focus];
  const options = ['<option value="all">All measures</option>', ...keys.map(key => '<option value="' + key + '"' +
    (key === focus ? ' selected' : '') + '>' + fields[key].label + '</option>')].join('');
  const legend = visible.map(key => '<li data-pc="' + key + '"><i aria-hidden="true"></i>' + fields[key].label + '</li>').join('');
  const missing = focus === 'all' ? keys.filter(key => !present(key)).map(key => fields[key].label) : [];
  const hasNotes = weeks.some(w => w.count);
  const values = table ? weekTable(weeks, focus === 'all' ? keys : [focus], week) :
    visible.some(present) ? '<ul class="pc-key" aria-label="Chart measures">' + legend + '</ul>' + plot(weeks, visible, week) :
      '<p class="pc-empty-text">' + (hasNotes ? 'No recorded values for this measure.' : 'No day notes for this month.') + '</p>';
  return '<section class="personal-chart" aria-labelledby="pc-title"><header class="pc-head"><h2 id="pc-title">Support hours and functionality</h2>'
    + '<button type="button" class="pc-display" data-personal="table" aria-controls="pc-values">' + (table ? 'Show chart' : 'Show table') + '</button></header>'
    + '<div id="pc-values">' + values
    + (!table && (focus === 'mood' || focus === 'assistance') ? recordedLabels(weeks, focus, week) : '') + '</div>'
    + '<label class="pc-picker"><span>Weekly measure</span><select data-personal="measure">' + options + '</select></label>'
    + '<p class="pc-intro">' + (focus === 'all' ? 'Each bar counts days in my notes. The blue line shows the support time I recorded.' : fields[focus].help) + '</p>'
    + (hasNotes && missing.length && !table ? '<p class="pc-missing">Unrecorded this month. ' + missing.join(', ') + '.</p>' : '')
    + (hasNotes ? '<p class="pc-hint">Select a week to read the day notes behind it.</p>' : '') + '</section>';
}
