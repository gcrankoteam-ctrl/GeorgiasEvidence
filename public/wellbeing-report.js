
(function installWellbeingReport() {
  const renderSupport = window.support;
  if (typeof renderSupport !== 'function') return;
  window.support = function() {
    const result = renderSupport.apply(this, arguments);
    // Keep the native Chart values disclosure directly under the plot.
    // Only its expanded contents use the full-width row below the dashboard.
    const records = content.querySelector('.support-at-a-glance.support-records');
    const values = records?.querySelector('.support-chart-column > .functionality-chart > details');
    const summary = values?.querySelector(':scope > summary');
    if (summary && values.querySelector('.functionality-values-table')) {
      const panel = document.createElement('section');
      panel.id = 'functionality-values-panel';
      panel.className = 'panel functionality-chart functionality-values-panel';
      panel.setAttribute('aria-label','Functionality and Support chart values');
      panel.hidden = !values.open;
      const heading = document.createElement('h2');
      heading.textContent = 'Chart values';
      panel.append(heading,...Array.from(values.children).filter(child => child !== summary));
      summary.setAttribute('aria-controls',panel.id);
      values.addEventListener('toggle',() => {
        panel.hidden = !values.open;
        if (values.open) panel.scrollIntoView({behavior:'smooth',block:'nearest'});
      });
      records.append(panel);
    }
    const report = data?.wellbeingReport;
    if (!Array.isArray(report) || report.length !== 6) return result;
    const measures = [
      {name:'Energy', values:report[2], color:'#4b806b'},
      {name:'Mood', values:report[0], color:'#6d92ad'},
      {name:'Pain', values:report[5], color:'#36596b'}
    ];
    const months = ['Aug 26', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan 27', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug 27'];
    const x = i => 62 + i * 70;
    const y = v => 340 - v * 3;
    const grid = [0,20,40,60,80,100].map(v => `<path d="M58 ${y(v)} H910" stroke="var(--line)"/><text x="49" y="${y(v)+5}" text-anchor="end">${v}%</text>`).join('');
    const labels = months.map((m,i)=>`<text x="${x(i)}" y="371" text-anchor="middle">${m}</text>`).join('');
    const lines = measures.map(({name,values,color}) => {
      let path = '', dots = '';
      values.forEach((v,i) => {
        if (!Number.isFinite(v)) return;
        const previous = values[i-1];
        const mid = (x(i-1)+x(i))/2;
        path += Number.isFinite(previous) ? ` C${mid} ${y(previous)},${mid} ${y(v)},${x(i)} ${y(v)}` : ` M${x(i)} ${y(v)}`;
        dots += `<circle cx="${x(i)}" cy="${y(v)}" r="5" fill="${color}"><title>${name}, ${months[i]}, ${v}%</title></circle>`;
      });
      return `<path d="${path}" stroke="${color}" stroke-width="4.5" stroke-linecap="round" fill="none"/>${dots}`;
    }).join('');
    const legend = measures.map(({name,color})=>`<span><svg width="36" height="12" aria-hidden="true"><path d="M1 6H35" stroke="${color}" stroke-width="4"/></svg> ${name}</span>`).join('');
    content.insertAdjacentHTML('beforeend', `<section class="panel journal-panel" id="wellbeing-report" style="margin-top:22px"><div class="panel-head journal-heading"><div><h2 class="journal-title">Wellbeing by Month</h2></div></div>
      <p class="muted">Shifts noted worse than usual.</p>
      <div style="display:flex;gap:18px;flex-wrap:wrap">${legend}</div>
      <div style="overflow-x:auto;background:var(--paper);border-radius:6px" tabindex="0" role="region" aria-label="Wellbeing graph, August 2026 to August 2027"><svg viewBox="0 0 950 390" role="img" aria-label="Energy, Mood and Pain by month" style="display:block;width:100%;min-width:720px;font-size:16px;font-family:inherit;fill:var(--ink)"><desc>${measures.map(({name,values})=>name+': '+values.map((v,i)=>months[i]+' '+v+'%').join(', ')).join('. ')}</desc>${grid}${labels}${lines}</svg></div></section>`);
    return result;
  };
})();

/* Ordinary is the default for a recorded shift with no reported wellbeing
   deviation. An unanswered factor stays unanswered; no record is edited. */
(function installOrdinaryDayRule() {
  const factors = ['mood', 'swallowing', 'anxiety', 'energy', 'cognition', 'pain'];
  const normal = value => String(value ?? '').trim().toLowerCase();
  const workerKey = value => normal(value).replace(/[^a-z0-9]+/g, ' ').trim();
  const labelText = label => normal(typeof label === 'object' ? label?.text : label);
  const isOrdinaryLabel = label => /^ordinary(?: day| mood)?$/.test(labelText(label));
  const labels = note => Array.isArray(note?.dayLabels) ? note.dayLabels : [];
  function dayKey(note) {
    const raw = String(note?.day || note?.dateKey || note?.date || '').trim();
    const iso = raw.match(/^\d{4}-\d{2}-\d{2}/);
    if (iso) return iso[0];
    const local = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (local) return local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0');
    const named = raw.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/);
    const months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
    const index = named ? months.findIndex(month => month.startsWith(normal(named[2]))) : -1;
    return index >= 0 ? named[3]+'-'+String(index+1).padStart(2,'0')+'-'+named[1].padStart(2,'0') : '';
  }
  const isRecordedNote = note => !!(note && workerKey(note.worker) && dayKey(note) && (note.row || note.text || note.detail));
  function sameNote(a, b) {
    if (a.row && b.row) return String(a.row) === String(b.row);
    return dayKey(a) === dayKey(b) && workerKey(a.worker) === workerKey(b.worker);
  }
  function reportedDeviation(note) {
    const values = note.wellbeing && typeof note.wellbeing === 'object' ? note.wellbeing : note;
    if (factors.some(key => normal(values[key]) !== '' && normal(values[key]) !== 'usual')) return true;
    if (labels(note).some(label => labelText(label) && !isOrdinaryLabel(label))) return true;
    // Older snapshots may carry generated text but not the six answers.
    // Do not overwrite a clear reported comparison in such a note.
    const text = String(note.text || '');
    return /\b(?:higher mood|lower mood|higher energy|lower energy|higher anxiety|lower anxiety|more difficulty swallowing|less difficulty swallowing|more difficulty thinking|less difficulty thinking|more pain|less pain|worse pain)\b[^.!?\n]*\b(?:usual|normally)\b/i.test(text);
  }
  function isOrdinary(note, records) {
    if (!isRecordedNote(note)) return false;
    return ![note, ...records.filter(other => other !== note && sameNote(note, other))].some(reportedDeviation);
  }
  const currentRecords = () => [
    ...(data?.calendar?.supportNotes || []),
    ...(data?.notes || [])
  ];
  if (typeof window.noteRecords === 'function') {
    const original = window.noteRecords;
    window.noteRecords = function() {
      const notes = original.apply(this, arguments);
      const records = [...currentRecords(), ...notes];
      return notes.map(note => {
        if (labels(note).length || !isOrdinary(note, records)) return note;
        return {...note, dayLabels:[{text:'Ordinary day', colour:'#347fba'}]};
      });
    };
  }
  if (typeof window.calendarOrdinaryDay === 'function') {
    window.calendarOrdinaryDay = function(day, workerName) {
      const date = calendarDateKey(Number(day.number));
      const worker = workerKey(workerName);
      const records = currentRecords();
      return !!worker && records.some(note => {
        const submittedBy = workerKey(note.worker);
        if (!submittedBy || dayKey(note)!==date || (worker!==submittedBy && !worker.startsWith(submittedBy+' '))) return false;
        // Respect any labelled deviation tied to this exact shift in the calendar.
        const hasDeviation = Object.entries(day.supportLabelSources || {}).some(([label, sources]) =>
          !isOrdinaryLabel(label) && /\b(?:day|mood|pain|headache|anxi(?:ous|ety)|thinking|cognition|swallow(?:ing)?|fatigue|energy)\b/i.test(label) &&
          Array.isArray(sources) && sources.some(source => source.row && note.row && String(source.row)===String(note.row)));
        return !hasDeviation && isOrdinary(note, records);
      });
    };
  }
  if (typeof window.journalView === 'function') {
    const original = window.journalView;
    window.journalView = function() {
      const journal = data?.journal;
      if (!journal || !Array.isArray(journal.days) || !Array.isArray(journal.rows)) return original.apply(this, arguments);
      const records = currentRecords().filter(isRecordedNote);
      const marks = journal.days.map((day,index) => {
        if (day.future) return false;
        const key = journal.monthKey+'-'+String(day.number).padStart(2,'0');
        const dayNotes = records.filter(note => dayKey(note)===key);
        if (dayNotes.length) return dayNotes.every(note => isOrdinary(note, records));
        const row = journal.rows.find(row => isOrdinaryLabel(row.label));
        return !!(row?.marks?.[index] ?? journal.ordinaryMoodMarks?.[index]);
      });
      const derived = {...journal, ordinaryMoodMarks:marks, rows:journal.rows.map(row =>
        isOrdinaryLabel(row.label) ? {...row, marks} : row)};
      // Present only derived marks. Keep the loaded snapshot and sheet intact.
      data.journal = derived;
      try { return original.apply(this, arguments); }
      finally { data.journal = journal; }
    };
  }
})();

/* Rename the visible filter and calendar explanation without changing ratings. */
(function renameDailyFunctioning() {
  const labels = window.noteDayLabelFilterMarkup;
  if (typeof labels === 'function') {
    window.noteDayLabelFilterMarkup = function() {
      return labels.apply(this, arguments).replace('>Day labels<','>Daily functioning<');
    };
  }
  const summary = window.calendarSummaryPanel;
  if (typeof summary === 'function') {
    window.calendarSummaryPanel = function() {
      return summary.apply(this, arguments).replace('>About day labels<','>How days are labelled<').replace('Good, mediocre and rough day labels reflect how many wellbeing factors differed from usual and by how much. Other entries show the specific factor. Worse pain is always shown.','Better means one wellbeing factor was better than usual. Good means multiple factors were better. Mediocre or rough days reflect multiple factors being worse than usual and by how much. When just one factor is worse, the specific factor is shown. Worse pain is always shown.');
    };
  }
})();

/* Daily functioning uses Calendar's recorded classifications first. Match
   labels to the exact note row, and use saved note labels for other months.
   Keep the Notes names; only Better has a single-factor fallback. */
(function calendarAlignedDayFilters() {
  const original = window.filteredNotes;
  if (typeof original !== 'function') return;
  const fields = ['mood','swallowing','anxiety','energy','cognition','pain'];
  const improvements = [/\bhigher mood\b/i, /\bless difficulty swallowing\b/i, /\blower anxiety\b/i, /\bhigher energy\b/i, /\bless difficulty thinking\b/i, /\bless pain\b/i];
  const baseline = /\b(?:compared with|than (?:is )?usual)\b[^.!?]*\busual(?:ly)?\b|\bthan (?:is )?usual\b/i;
  const normal = value => String(value?.text ?? value ?? '').trim().toLowerCase();
  const rating = label => {
    const match = normal(label).match(/^(good|better|ordinary|worse|mediocre|rough)(?: days?)?$/);
    if (!match) return '';
    return match[1] === 'mediocre' ? 'Worse' : match[1][0].toUpperCase()+match[1].slice(1);
  };
  function calendarLabelsByRow() {
    const byRow = new Map();
    for (const day of data?.calendar?.days || []) {
      for (const label of day.supportLabels || []) {
        for (const source of day.supportLabelSources?.[label] || []) {
          if (source.row == null) continue;
          const key = String(source.row);
          if (!byRow.has(key)) byRow.set(key, []);
          byRow.get(key).push(label);
        }
      }
    }
    return byRow;
  }
  function countImproved(note) {
    const values = note.wellbeing && typeof note.wellbeing === 'object' ? note.wellbeing : note;
    const answers = fields.map(key => String(values[key] ?? '').trim().toLowerCase());
    if (answers.some(value => /\b(?:usual|better|worse|challenge)\b/.test(value))) {
      return answers.filter(value => /\bbetter\b/.test(value)).length;
    }
    const sentences = String(note.text ?? '').split(/[.!?\n]+/);
    const found = new Set();
    sentences.forEach((sentence,index) => {
      if (baseline.test(sentence) || (/^\s*(?:Georgia|I|My observations|The note)\b.*\balso\b/i.test(sentence) && baseline.test(sentences[index-1] || ''))) {
        improvements.forEach((pattern, factor) => { if (pattern.test(sentence)) found.add(factor); });
      }
    });
    return found.size || null;
  }
  function matchesRating(note, direction, byRow) {
    const saved = (note.dayLabels || []).map(normal);
    const current = (byRow.get(String(note.row)) || []).map(normal);
    const calendarRatings = current.map(rating).filter(Boolean);
    const savedRatings = saved.map(rating).filter(Boolean);
    const ratings = calendarRatings.length ? calendarRatings : savedRatings;
    if (ratings.length) return ratings.includes(direction);
    // Worse is the Notes name for Calendar's mediocre day rating.
    // A single worsening factor is recorded separately, not a Worse day.
    // Better is the one-factor improvement category the user requested.
    return direction === 'Better' && countImproved(note) === 1;
  }
  window.filteredNotes = function() {
    const direction = noteDayLabelFilter;
    if (!['Good','Better','Ordinary','Worse','Rough'].includes(direction)) return original.apply(this, arguments);
    const byRow = calendarLabelsByRow();
    let rows;
    noteDayLabelFilter = '';
    try { rows = original.apply(this, arguments); }
    finally { noteDayLabelFilter = direction; }
    return rows.filter(note => matchesRating(note, direction, byRow));
  };
})();

/* Past calendar events have a type-coloured underline. Funding is independent
   of whether a support worker attended an appointment. */
(function stylePastCalendarEvents() {
  const original = window.calendarLineStyle;
  if (typeof original !== 'function') return;
  const normal = value => String(value ?? '').trim().toLowerCase();
  window.calendarLineStyle = function(line, day) {
    const style = original.apply(this, arguments);
    const record = (data?.calendar?.days || []).find(item => Number(item.number) === Number(day));
    if (!record || calendarDateKey(Number(day)) >= melbourneToday()) return style;
    if (calendarStatusLine(line, day)) return style;
    if ((record.supportLabels || []).includes(String(line))) {
      const appointment = calendarNoteAppointmentFunding(record,line);
      return appointment ? style+'border:0;border-bottom:2px '+(appointment==='funded-appointment'?'solid':'dotted')+' #082a66;' : style;
    }
    const text = normal(line);
    const metadata = record.lineMetadata?.[line] || record.lineMetadata?.[String(line).trim()] || {};
    const event = (data?.calendar?.events || []).find(item => metadata.eventId && item.id === metadata.eventId);
    const type = normal(metadata.type || event?.type);
    if (!type && /^(?:good|mediocre|rough|better|worse|ordinary)\s+day\b|\b(?:headache|pain|worse mood|swallowing risk)\b/i.test(text)) return style;
    const title = normal(metadata.title || String(line).split(/[·•]/)[0]);
    const worker = workerNames().some(name => (' '+title+' ').includes(' '+normal(name)+' '));
    const isShift = typeof metadata.isShift === 'boolean' ? metadata.isShift :
      !/appointment|activity|outing|away|missed|cancel/.test(type) && (/regular|support|additional|changed|shift/.test(type) || worker);
    if (isShift) return style;
    const support = normal(metadata.support || event?.support);
    let colour = '#94c5df', border = 'solid';
    const appointment = calendarAppointmentFunding(type, metadata.title || event?.title || String(line).split(/[·•]/)[0]);
    if (appointment) {
      colour = '#082a66'; border = appointment === 'funded-appointment' ? 'solid' : 'dotted';
    } else if (/^(?:activity|outing)$/.test(type) && support === 'supported') {
      colour = '#a84b8f';
    } else if (!type && /#(?:a84b8f|9a5fa8)/i.test(style)) {
      colour = '#a84b8f';
    }
    return style+'border:0;border-bottom:2px '+border+' '+colour+';';
  };
})();

/* Plot support hours only after the relevant week is complete. */
(function hideIncompleteChartHours() {
  const original = window.functionalityWeeks;
  if (typeof original !== 'function') return;
  window.functionalityWeeks = function(weeks, monthKey) {
    const result = original.apply(this, arguments);
    const month = String(monthKey || '');
    const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
    const today = melbourneToday();
    return result.map((week, index) => {
      if (!validMonth) return {...week, hours:null};
      const [year, number] = month.split('-').map(Number);
      const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
      const end = Math.min((index+1)*7, lastDay);
      const complete = month+'-'+String(end).padStart(2,'0') < today && week.future !== true;
      return complete ? week : {...week, hours:null};
    });
  };
})();

/* Keep the Functionality and Support chart in a distinct blue/teal palette. */
(function applyFunctionalityPalette() {
  const original = window.functionalityChart;
  if (typeof original !== 'function') return;
  const colours = {
    '#bca7cf':'#83a5c9', // Outings
    '#87b6ab':'#689a83', // Social
    '#97b5d3':'#9781b4', // Appointments
    '#a6c8a0':'#269c9a', // Mood
    '#83aec7':'#62548a', // Need
    '#527e77':'#4778aa', // Hours line
    '#55716d':'#304e78', // Labels and hours markers
    '#c8d9d3':'#cbd4e1'  // Grid lines
  };
  window.functionalityChart = function() {
    const html = original.apply(this, arguments)
      .replace(/#[0-9a-f]{6}/gi, value => colours[value.toLowerCase()] || value);
    // The existing weekly values are scores. Put the individual usual values
    // directly under their headings, without changing the scores or the plot.
    return html.replace(/(<details><summary>Chart values<\/summary><div class="functionality-scroll"><table><thead><tr>)([\s\S]*?)(<\/tr><\/thead><tbody>)([\s\S]*?)(<\/tbody><\/table><\/div><\/details>)/, (whole, start, headings, middle, body, end) => {
      const rowPattern = /(<tr><th>[^<]*<\/th>(?:<td>[^<]*<\/td>){5})<td>([^<]*)<\/td><td>([^<]*)<\/td>(<td>[^<]*<\/td><\/tr>)/g;
      const rows = [...body.matchAll(rowPattern)];
      if (!rows.length || !headings.includes('<th>Usual</th><th>Need usual</th>')) return whole;
      const usual = rows.find(row => row[2] !== '')?.[2] || '2';
      const needUsual = rows.find(row => row[3] !== '')?.[3] || '3.5';
      const measures = ['Outings','Social','Appointments','Mood','Need'];
      const taggedCell = (html,index) => html.replace('<td>','<td data-measure="'+measures[index]+'">');
      const usualValues = [
        '3 shifts with outings',
        usual+' recorded social activity category matches',
        usual+' shifts with supported appointments',
        'Usual mood represented as 2',
        Number(needUsual) === 3.5 ? 'Between physical assistance or doing tasks for Georgia and taking over essential tasks, on the previous assistance scale.' : 'Usual highest assistance rating on the recorded scale, '+needUsual
      ];
      const usualRow = '<tr class="functionality-usual-row"><th scope="row">Usual</th>'+usualValues.map((value,index)=>taggedCell('<td>'+value+'</td>',index)).join('')+'</tr>';
      const header = headings.replace('<th>Outings</th>','<th>Outings score</th>').replace('<th>Usual</th><th>Need usual</th>','').replace('<th>Hours</th>','');
      const month = journalMonthKey || data?.selectedMonth || data?.journal?.monthKey || data?.fundingAwareness?.weekly?.monthKey || '';
      const validMonth = /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month);
      const [year, monthNumber] = validMonth ? month.split('-').map(Number) : [0,0];
      const lastDay = validMonth ? new Date(Date.UTC(year,monthNumber,0)).getUTCDate() : 0;
      const monthName = validMonth ? new Date(Date.UTC(year,monthNumber-1,1)).toLocaleDateString('en-AU',{month:'short',timeZone:'UTC'}) : '';
      const detail = text => '<small style="display:block;margin-top:3px;font-size:12px;line-height:1.35;color:var(--muted)">'+text+'</small>';
      const relative = (value, reference, less='Below usual', more='Above usual') =>
        value < reference ? less : value > reference ? more : 'Usual';
      // A shift may contain several social activity categories. Count its row
      // once using the same recorded outing/appointment fields as the sheet.
      const recordsByRow = new Map();
      for (const note of [...(data?.notes || []), ...(data?.calendar?.supportNotes || [])]) {
        if (note?.row == null) continue;
        const key = String(note.row);
        recordsByRow.set(key,{...recordsByRow.get(key),...note});
      }
      function noteDateKey(note) {
        const raw = String(note.day || note.dateKey || note.date || '').trim();
        const iso = raw.match(/^\d{4}-\d{2}-\d{2}/);
        if (iso) return iso[0];
        const local = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
        if (local) return local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0');
        const named = raw.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/);
        const index = named ? ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(named[2].slice(0,3).toLowerCase()) : -1;
        return index >= 0 ? named[3]+'-'+String(index+1).padStart(2,'0')+'-'+named[1].padStart(2,'0') : '';
      }
      const hasField = (record,key) => Object.prototype.hasOwnProperty.call(record,key);
      const activityText = value => String(value ?? '').trim();
      // Prefer the recorded highest assistance answer. For older payloads
      // without that field, recognise only exact generated assistance sentences.
      const assistanceChoices = [
        'Supervised','Reassured','Assisted when asked','Helped initiate tasks',
        'Helped finish tasks','Completed tasks for Georgia','Occasional prompting',
        'Step-by-step planning or sequencing','Keeping routines and essential things going',
        'Mixed assistance','Helping physically so tasks take less out of Georgia',
        'Taking over parts of tasks so Georgia can conserve energy',
        'Doing most essential things when Georgia has very little capacity',
        'Doing almost everything when Georgia has very little capacity to move and think',
        'Getting Georgia started with the basics','Staying close when risks were higher',
        'Continuous support or supervision'
      ];
      const assistancePhrases = {
        Supervised:'where supervision was needed',
        Reassured:'where reassurance was needed',
        'Assisted when asked':'where help was given when asked',
        'Helped initiate tasks':'where help was needed to start tasks',
        'Helped finish tasks':'where help was needed to finish tasks',
        'Completed tasks for Georgia':'where tasks were completed for Georgia'
      };
      const sentenceKey = value => String(value ?? '').trim().toLowerCase().replace(/[.!?]+$/,'').replace(/\s+/g,' ');
      const generatedAssistance = new Map();
      if (typeof NDISPara_assistanceSentence_ === 'function') {
        for (const label of assistanceChoices) {
          for (let seed=0;seed<32;seed++) {
            const sentence = sentenceKey(NDISPara_assistanceSentence_(label,seed));
            if (sentence) generatedAssistance.set(sentence,label);
          }
        }
      }
      function assistanceAnswer(note) {
        for (const answer of [note.assistance, note.assistanceLevel, note.highestAssistance]) {
          if ((typeof answer === 'string' || typeof answer === 'number') && String(answer).trim()) {
            const value = String(answer).trim();
            return typeof normalizeAssistanceAnswer === 'function' ? normalizeAssistanceAnswer(value) : value;
          }
        }
        const text = String(note.text || note.detail || '');
        const rating = text.match(/\bhighest level of assistance needed was rated (10|[1-9]) out of 10\b/i);
        if (rating) return rating[1];
        const matches = new Set(text.split(/[.!?\n]+/).map(sentence=>generatedAssistance.get(sentenceKey(sentence))).filter(Boolean));
        if (matches.size === 1) return [...matches][0];
        const recorded = text.match(/\bthe recorded assistance level was ([^.!?\n]+)/i);
        return matches.size === 0 && recorded ? recorded[1].trim() : '';
      }
      function weekShiftCounts(first,last) {
        const startKey = month+'-'+String(first).padStart(2,'0');
        const endKey = month+'-'+String(last).padStart(2,'0');
        const notes = [...recordsByRow.values()].filter(note => {
          const key = noteDateKey(note);
          return key >= startKey && key <= endKey;
        });
        const rawActivities = notes.length > 0 && notes.every(note => hasField(note,'outing') && hasField(note,'appointment'));
        let outings=0, social=0, socialMatches=0, appointments=0;
        const mood = {better:0,usual:0,worse:0,other:0,recorded:0};
        const assistance = new Map();
        for (const note of notes) {
          const level = assistanceAnswer(note);
          if (level) assistance.set(level,(assistance.get(level)||0)+1);
          const outing = activityText(note.outing);
          const appointment = activityText(note.appointment);
          if (outing) outings++;
          if (appointment) appointments++;
          const matches = ['saw family','social activity','professional activity','community'].filter(category => outing.toLowerCase().includes(category));
          if (!appointment && matches.length) { social++; socialMatches+=matches.length; }
          const answer = activityText(note.wellbeing?.mood ?? note.mood).toLowerCase();
          if (answer) mood.recorded++;
          if (/\bbetter\b/.test(answer)) mood.better++;
          else if (/\bworse\b/.test(answer)) mood.worse++;
          else if (answer === 'usual') mood.usual++;
          else if (answer) mood.other++;
        }
        return {rawActivities,shiftCount:notes.length,outings,social,socialMatches,appointments,mood,assistance};
      }
      const shiftText = (count, action) => count+' '+(count===1?'shift':'shifts')+' '+action;
      function describedCell(raw, index, complete, counts) {
        if (index === 4 && complete) {
          const levels = [...(counts?.assistance || new Map())];
          const descriptions = levels.map(([level,count]) => {
            const label = /^(?:[1-9]|10)$/.test(level) ? 'with assistance rated '+level+' out of 10' : (assistancePhrases[level] || 'recorded as '+level);
            return detail(esc(shiftText(count,label)));
          }).join('');
          const missing = Math.max(0,(counts?.shiftCount || 0)-levels.reduce((sum,[,count])=>sum+count,0));
          const unavailable = missing ? detail(shiftText(missing,'without an identifiable assistance level in the loaded notes')) : '';
          const score = raw === '' || !Number.isFinite(Number(raw)) || Number(raw) === 0 ? 'Current formula has not scored these answers.' : 'Weekly average score '+raw+'. '+relative(Number(raw),Number(needUsual),'Less assistance than usual','More assistance than usual')+'.';
          return '<td>'+(descriptions || detail('No assistance descriptions available'))+unavailable+detail(score)+'</td>';
        }
        if (raw === '' || !Number.isFinite(Number(raw))) return '<td>'+(complete?detail('Not recorded'):'')+'</td>';
        const value = Number(raw);
        let description;
        if (index === 0) {
          const known = counts?.rawActivities && Math.max(0,counts.outings-1) === value;
          description = known ? shiftText(counts.outings,'with outings') : value > 0 ? shiftText(value+1,'with outings') : '0 or 1 shift with outings';
          description += ', '+relative(value,Number(usual)).toLowerCase();
        } else if (index === 1) {
          const known = counts?.rawActivities && counts.socialMatches === value;
          description = known ? shiftText(counts.social,'with social activities') : value <= 1 ? shiftText(value,'with social activities') : value+' recorded activity category matches; distinct shift count unavailable';
          description += ', '+(known && counts.social!==value?'score ':'')+relative(value,Number(usual)).toLowerCase();
        } else if (index === 2) {
          description = shiftText(value,'with supported appointments')+', '+relative(value,Number(usual)).toLowerCase();
        } else if (index === 3) {
          const mood = counts?.mood;
          description = (mood?.recorded ? 'Average of '+shiftText(mood.recorded,'with recorded mood') : 'Average recorded mood rating')+', '+relative(value,Number(usual),'worse than usual','better than usual').toLowerCase();
          if (mood?.recorded) description += '. '+mood.worse+' worse, '+mood.usual+' usual, '+mood.better+' better'+(mood.other?', '+mood.other+' other answers':'');
        }
        else description = '';
        return '<td>'+raw+detail(description)+'</td>';
      }
      const describedRows = rows.map(row => {
        const label = row[1].match(/<tr><th>([^<]*)<\/th>/)?.[1] || '';
        const week = Number(label.match(/\d+/)?.[0] || 0);
        const first = (week-1)*7+1, last = Math.min(first+6,lastDay);
        const knownWeek = validMonth && week > 0 && first <= lastDay;
        const complete = !knownWeek || month+'-'+String(last).padStart(2,'0') < melbourneToday();
        const dateLabel = knownWeek ? detail(first+' to '+last+' '+monthName+(complete?'':' (not complete)')) : '';
        const values = [...row[1].matchAll(/<td>([^<]*)<\/td>/g)].map(match=>match[1]);
        const counts = knownWeek && complete ? weekShiftCounts(first,last) : null;
        return '<tr><th scope="row">'+label+dateLabel+(counts?.shiftCount?detail(shiftText(counts.shiftCount,'recorded')):'')+'</th>'+values.map((value,index)=>taggedCell(describedCell(value,index,complete,counts),index)).join('')+'</tr>';
      }).join('');
      const explanation = '<p class="muted" style="font-size:12px;line-height:1.5;margin-top:10px">Outings score counts shifts with an outing, minus one, with a minimum of zero. Social score counts the recorded family, social, professional and community activity categories without a supported appointment. One shift can contribute several categories. Appointments counts shifts with a supported appointment. Mood is the average recorded mood rating. Need is the recorded highest level of assistance for each shift.</p>';
      return start.replace('<table>','<table class="functionality-values-table">')+header+middle+usualRow+describedRows+end.replace('</details>',explanation+'</details>');
    });
  };
})();

/* Keep invoice actions beside the Claims and Payments heading. */
(function positionClaimsActions() {
  const original = window.financeQueues;
  if (typeof original !== 'function') return;
  window.financeQueues = function() {
    const html = original.apply(this, arguments);
    if (invoiceHistoryMode) return html;
    const heading = '<h2>Claims and Payments</h2>';
    const boundary = '</section><div class="invoice-check-action">';
    const split = html.indexOf(boundary);
    if (split < 0 || !html.includes(heading)) return html;
    const actions = html.slice(split + '</section>'.length);
    const queues = html.slice(0, split) + '</section>';
    return queues.replace(heading, '<div class="claims-and-payments-header">' + heading + actions + '</div>');
  };
})();

/* Show the claimed amount separately from the expected deposit, without
   changing the existing allowance matching or rounded deposit calculation. */
(function formatExpectedDepositLabels() {
  const original = window.expectedDepositsPanel;
  if (typeof original !== 'function') return;
  window.expectedDepositsPanel = function() {
    const html = original.apply(this, arguments);
    if (!Array.isArray(data?.expectedDeposits)) return html;
    const claims = data.expectedDeposits.filter(g =>
      g.kind !== 'travelAllowance' && /^\d{4}-\d{2}-\d{2}$/.test(String(g.date || '')) && g.date >= '2026-08-12'
    );
    const line = /<div class="expected-deposit-line"><span>Claims ([^<]+)<\/span> <strong>([^<]+)<\/strong>( <span>Includes travel allowance<\/span>)?<\/div>/g;
    const matches = Array.from(html.matchAll(line));
    if (matches.length !== claims.length || matches.some((m, i) =>
      esc(new Date(claims[i].date+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'short'})) !== m[1] ||
      !Number.isFinite(Number(claims[i].amount)))) return html;
    const allowance = data.expectedDeposits.find(g =>
      g.kind === 'travelAllowance' && /^\d{4}-\d{2}-\d{2}$/.test(String(g.date || '')) &&
      g.date >= '2026-08-12' && g.date >= melbourneToday()
    );
    const allowanceDate = allowance ? esc(new Date(allowance.date+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'short',timeZone:'Australia/Melbourne'})) : '';
    let index = 0;
    let finalClaim = '';
    const formatted = html.replace(line, (whole, date, total, included) => {
      const amount = esc((Math.round(Number(claims[index++].amount)*100)/100).toLocaleString('en-AU',{style:'currency',currency:'AUD'}));
      if (!included) return '<div class="expected-deposit-line"><span class="deposit-claimed">Claimed '+date+': '+amount+'</span><br><span class="deposit-expected">Invoices <strong>'+total+'</strong></span></div>';
      finalClaim = '<div class="expected-deposit-line"><span class="deposit-claimed">Claimed '+date+': '+amount+' + travel allowance'+(allowanceDate?' (expected '+allowanceDate+')':'')+'</span><br><span class="deposit-expected"><strong>'+total+'</strong></span></div>';
      return '';
    });
    return finalClaim ? formatted.replace(/<\/section>$/, finalClaim+'</section>') : formatted;
  };
})();
