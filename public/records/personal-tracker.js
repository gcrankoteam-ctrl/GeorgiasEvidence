const format = options => new Intl.DateTimeFormat('en-AU', {...options, timeZone:'UTC'});
const monthName = format({month:'long', year:'numeric'});
const dayName = format({weekday:'long', day:'numeric', month:'long'});
const shortDate = format({weekday:'short', day:'numeric'});
const shortMonth = format({month:'short'});
const toDate = date => new Date(date + 'T12:00:00Z');
const ratings = {easier:'Easier than usual', usual:'About usual', harder:'Harder than usual'};
const columns = [
  {colour:'#5b8e83', key:'easier', code:'E', label:'Easier than usual', short:'Easier day'},
  {colour:'#adc3cb', key:'usual', code:'U', label:'About usual', short:'Usual day'},
  {colour:'#8a889b', key:'harder', code:'H', label:'Harder than usual', short:'Harder day'},
  {colour:'#487d90', key:'outing', code:'O', label:'Outing', short:'Outing', position:'outing'},
  {colour:'#668aa4', key:'appointment', code:'A', label:'Appointment attended', short:'Appt', position:'appt'},
  {colour:'#7a9d94', key:'social', code:'S', label:'Social activity', short:'Social', position:'social'},
  {colour:'#556d86', key:'pain', code:'P', label:'Increased pain', short:'Pain', position:'pain'},
  {colour:'#777e9b', key:'mood', code:'M', label:'Mood described', short:'Mood noted', position:'worse-mood'},
  {colour:'#a5b8c7', key:'fatigue', code:'F', label:'Increased fatigue', short:'Worse fatigue', position:'worse-fatigue'},
  {colour:'#678f9a', key:'swallow', code:'SW', label:'Swallowing harder than usual', short:'Swallow risk', position:'swallow-risk'},
  {colour:'#97b2b6', key:'sheet', code:'SC', label:'Sheet change', short:'Sheet change', position:'sheet-change'},
  {colour:'#817198', key:'assistance', code:'AS', label:'Assistance described', short:'Assistance'}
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

function matrix(dates, notes, selected, today, period) {
  // Use the same short key labels and positioning as the support journal.
  const keyGroups = [['easier','harder','usual','pain'],['appointment','social','outing','sheet'],['mood','fatigue','swallow','assistance']];
  const legend = keyGroups.map((keys,index) => '<div class="journal-key-group'+(index>0?' journal-key-bottom':'')+'" role="presentation">'+
    keys.map(key => {
      const col=columns.find(item=>item.key===key);
      return '<div class="paper-key-row" role="listitem" data-key-position="'+(col.position||col.key)+'" title="'+col.label+'"><span class="paper-key-square" aria-hidden="true" style="background:'+col.colour+'"></span><span aria-label="'+col.label+'">'+col.short+'</span></div>';
    }).join('')+'</div>').join('');
  const headings = columns.map(({code,label,colour}) =>
    '<th scope="col" class="journal-category" style="--journal-color:'+colour+'"><span class="journal-short-code" title="'+label+'">'+code+'</span><span class="sr-only">'+label+'</span></th>').join('');
  const rows = dates.map(date => {
    const row=notes.get(date), future=date>today, number=Number(date.slice(8));
    const weekday=shortDate.formatToParts(toDate(date)).find(part=>part.type==='weekday').value;
    const attrs=' data-personal="day" data-date="'+date+'"'+(future?' disabled':'');
    const cells=columns.map(({key,label,colour})=>{
      const value=Object.hasOwn(ratings,key)?(row?.rating===key||null):row?.[key];
      const marked=value===true||typeof value==='string'&&Boolean(value.trim());
      const status=future?'Future date':!row?'No day note':marked?'Recorded':value===false?'Recorded no':'Unmarked';
      const name=label+', '+dayName.format(toDate(date))+'. '+status;
      return '<td style="--journal-color:'+colour+'"><button type="button" class="journal-cell'+(marked?' marked':'')+'"'+attrs+' aria-label="'+name+'" title="'+name+'"><span aria-hidden="true">'+(marked?'●':'·')+'</span></button></td>';
    }).join('');
    return '<tr class="'+(future?'journal-future ':'')+(date===today?'journal-today ':'')+(date===selected?'journal-focus':'')+'"><th scope="row" class="journal-name journal-day-name"><span class="journal-weekday">'+weekday+'</span><button type="button" class="journal-date"'+attrs+' aria-label="'+dayName.format(toDate(date))+'">'+number+'</button></th>'+cells+'</tr>';
  }).join('');
  const table='<div class="paper-journal-layout"><div class="journal-scroll" tabindex="0" role="region" aria-label="Scrollable monthly tracker"><table class="journal-table journal-transposed"><caption class="journal-caption">My day tracker for '+period+'</caption><thead><tr><th scope="col" class="journal-name journal-day-name">Day</th>'+headings+'</tr></thead><tbody>'+rows+'</tbody></table></div></div>';
  return '<div slot="monthly-grid" class="support-visuals support-at-a-glance support-records" style="display:block;min-width:0;margin:0"><section class="panel journal-panel"><div class="panel-head journal-heading"><div><h2 class="journal-title" id="personal-tracker-title" tabindex="-1">Monthly tracker</h2></div><div class="paper-category-key journal-heading-key" role="list" aria-label="Tracker key">'+legend+'</div></div>'+(dates.length?table:'<p>There are no day notes with this rating in the selected dates.</p>')+'</section></div>';
}

function pairs(fields) {
  const recorded = fields.filter(([, value]) => value != null);
  return recorded.length ? '<dl class="pt-values">' + recorded.map(([label,value]) =>
    '<div><dt>' + label + '</dt><dd>' + escapeHTML(value) + '</dd></div>').join('') + '</dl>' : '';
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
  if (!row) return start + heading + '<p>No note for this day.</p>' + edit + '</div>';
  const fields = [
    ['Day rating', Object.hasOwn(ratings, row.rating) ? ratings[row.rating] : null], ['Today’s shade of blue', observation(row.shade)],
    ['Support hours', recordedTime(row.minutes)], ['Support I received', observation(row.support)], ['Most help I needed', observation(row.assistance)],
    ['My goal', observation(row.goal)], ['What happened', observation(row.outcome)]
  ];
  const additional = columns.slice(3).filter(col => col.key !== 'assistance').map(col => [col.label,observation(row[col.key])]);
  const note = typeof row.note === 'string' && row.note.trim()
    ? '<p class="pt-note-text">' + escapeHTML(row.note) + '</p>' : '';
  const included = selectedDates.has(date);
  const pack = '<button type="button" class="pt-pack" data-personal="pack-toggle" data-date="' + date + '" aria-pressed="' + included + '">' +
    (included ? 'Remove from review pack' : 'Add to review pack') + '</button>';
  const sources = row.sourceIds?.length > 1 ? '<p class="pt-from">' + row.sourceIds.length + ' saved notes.</p>' : '';
  const more = pairs(additional);
  return start + heading + sources + note + pairs(fields) +
    (more ? '<details class="pt-other"><summary>Activities and observations</summary>' + more + '</details>' : '') +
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
  return '<section id="personal-tracker" aria-label="Monthly tracker"><slot name="monthly-grid">'+matrix(dates,notes,selected,today,period)+'</slot>'+
    '<div class="pt-tracker">'+
    (filtered || hasRating ? '<header class="pt-head"><div class="pt-month-row"><p>'+period+'</p>'+
    (filtered ? '<button type="button" class="pt-all" data-personal="all-weeks">Show whole month</button>' : '') +
    '</div><p class="pt-coverage">'+coverage+'</p>'+ratingFilter+'</header>' : '')+
    detail(selected,notes.get(selected),today,selectedDates,canEdit)+'</div></section>';
}
