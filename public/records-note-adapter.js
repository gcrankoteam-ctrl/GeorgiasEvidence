// The input is the signed-in participant's decoded MY_DAY_V1 entries from dayEntries().
const ratingKeys = new Set(['easier','usual','harder']);
const activityLabels = {
  outing: ['Went outside', 'Going out', 'Go out', 'Getting out', 'Outing', 'Community outing'],
  social: ['Socialised', 'Socialising', 'Social connection', 'Social', 'Social activity'],
  appointment: ['Appointment', 'Attended an appointment'],
  sheet: ['Sheet change', 'Changed sheets']
};
const severityAnswers = ['More', 'A bit more', 'Usual', 'A bit less', 'Less'];
const difficultyAnswers = ['Harder', 'A bit harder', 'Usual', 'A bit easier', 'Easier'];

function words(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function answerList(value) {
  return Array.isArray(value) ? value.map(words).filter(Boolean) : [];
}

function combinedText(values) {
  return [...new Set(values.map(words).filter(Boolean))].join('\n') || null;
}

function dayMinutes(value) {
  if (typeof value !== 'number' && !words(value)) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 24 || Math.abs(n*4 - Math.round(n*4)) >= 0.00001) return null;
  return Math.round(n*60);
}

// This is the same colour model used by the participant's existing shade picker.
// Requiring finite values preserves the distinction between an untouched control and a saved colour.
function shadeFromWheel(mood) {
  if (!mood || ![mood.angle,mood.radius,mood.darkness].every(Number.isFinite)
      || mood.angle < 0 || mood.angle > 360 || mood.radius < 0 || mood.radius > 100 || mood.darkness < 0 || mood.darkness > 100) return null;
  const r = 1 - mood.radius/100;
  const h = 207 + 17 * ((1+Math.cos(mood.angle*Math.PI/180))/2);
  const s = (34+22*r)/100;
  const l = (97-96*r)*(1-mood.darkness/120)/100;
  function channel(n) {
    const k = (n+h/30)%12;
    return Math.round(255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');
  }
  return '#'+channel(0)+channel(8)+channel(4);
}

function activityMark(choices, key, appointmentFlag) {
  const labels = activityLabels[key];
  const yes = (key === 'appointment' && appointmentFlag === true)
    || answerList(choices.activities).some(label => labels.includes(label));
  const no = answerList(choices.unmanaged).some(label => labels.includes(label));
  // appointment:false is written to every blank day. Only an explicit unmanaged mark is a no.
  return yes === no ? null : yes;
}

function increased(value, options) {
  const index = options.indexOf(value);
  return index === -1 ? null : index < 2;
}

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date+'T12:00:00Z');
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0,10) === date;
}

function adaptEntry(day) {
  const {choices, notes, ratings} = day;
  const shade = shadeFromWheel(day.extraDay?.mood);
  const assistance = words(day.assistance);
  const supportTasks = [...new Set([...answerList(choices.helped),...answerList(choices.enabled)])];
  const appointment = activityMark(choices, 'appointment', day.appointment);
  const appointmentOutcome = appointment === true ? words(notes.appointmentOutcome) : null;

  return {
    id:day.id, date:day.date, source:'personal', minutes:dayMinutes(day.supportHours),
    rating:ratingKeys.has(day.dayRating) ? day.dayRating : null,
    shade, shadeColor:shade, mood:words(day.extraDay?.notes?.mood),
    assistance, support:combinedText([supportTasks.filter(v => v !== 'Autonomy').join(', '), notes.assistance]),
    outing:activityMark(choices,'outing'), social:activityMark(choices,'social'), appointment,
    sheet:activityMark(choices,'sheet'), pain:increased(ratings.pain,severityAnswers),
    fatigue:increased(ratings.fatigue,severityAnswers), swallow:increased(ratings.swallowing,difficultyAnswers),
    goal:combinedText([answerList(choices.goals).join(', '),supportTasks.includes('Autonomy') && 'Autonomy',notes.goals]),
    outcome:combinedText([notes.outcome, notes.support, appointmentOutcome && 'Appointment outcome: '+appointmentOutcome]),
    // Keep the separate source fields for the review pack. Do not infer a risk from ratings.
    supportTasks:supportTasks.filter(v=>v!=='Autonomy'),
    unmanagedTasks:[...new Set(answerList(choices.unmanaged))],
    goalCategories:[...new Set(answerList(choices.goals))],
    goalDetails:words(notes.goals),
    supportEnabled:words(notes.support),
    supportMaintained:words(notes.maintained),
    reviewOutcome:combinedText([notes.outcome,appointmentOutcome && 'Appointment outcome: '+appointmentOutcome]),
    riskChoices:[...new Set(answerList(day.extraDay?.risks))],
    riskReasons:[...new Set(answerList(day.extraDay?.worryReasons))],
    riskDetails:words(day.extraDay?.notes?.risks),
    reviewContext:words(day.reviewContext),
    note:words(notes.wellbeing)
  };
}

function singleAnswer(entries, key) {
  const answers = new Set(entries.map(entry => entry[key]).filter(value => value !== null));
  return answers.size === 1 ? answers.values().next().value : null;
}

// Several independently saved day notes can share a date. Counts remain one per day.
// Hours describe the whole day: conflicting durations are unknown, never summed or averaged.
export function adaptPersonalNotes(notes) {
  const groups = new Map();
  const seen = new Set();
  for (const day of Array.isArray(notes) ? notes : []) {
    if (!day || !validDate(day.date) || !words(day.id) || seen.has(day.id)
        || !day.ratings || !day.choices || !day.notes || !day.share) continue;
    seen.add(day.id);
    if (!groups.has(day.date)) groups.set(day.date,[]);
    groups.get(day.date).push(adaptEntry(day));
  }
  return [...groups.values()].map(entries => {
    const row = {...entries[0], entries, sourceIds:entries.map(entry => entry.id)};
    if (entries.length > 1) {
      for (const key of ['rating','minutes','shade','shadeColor','outing','social','appointment','pain','fatigue','swallow','sheet']) {
        row[key] = singleAnswer(entries,key);
      }
      for (const key of ['mood','assistance','support','goal','outcome','note']) {
        row[key] = combinedText(entries.map(entry => entry[key]));
      }
    }
    return row;
  }).sort((a,b) => a.date.localeCompare(b.date));
}
