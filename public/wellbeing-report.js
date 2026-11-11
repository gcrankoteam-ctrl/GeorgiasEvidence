
(function installWellbeingReport() {
  const renderSupport = window.support;
  if (typeof renderSupport !== 'function') return;
  window.support = function() {
    const result = renderSupport.apply(this, arguments);
    const report = data?.wellbeingReport;
    if (!Array.isArray(report) || report.length !== 6) return result;
    const measures = [
      {name:'Energy', values:report[2], color:'#b2c2ab'},
      {name:'Mood', values:report[0], color:'#56778a'},
      {name:'Pain', values:report[5], color:'#36596b'}
    ];
    const months = ['Aug 26', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan 27', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug 27'];
    const localDate = new Intl.DateTimeFormat('en-CA', {timeZone:'Australia/Melbourne',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part = name => Number(localDate.find(item => item.type === name).value);
    const year = part('year'), month = part('month');
    const currentMonth = (year - 2026) * 12 + month - 8;
    const markerPosition = 100 * (part('day') - 0.5) / new Date(Date.UTC(year,month,0)).getUTCDate();
    const marker = (index, header) => index === currentMonth
      ? `<span aria-hidden="true" class="wb-today" style="left:${markerPosition}%">${header ? '<b>Today</b>' : ''}</span>` : '';
    const timelineRows = measures.map(({name,values,color}) => `<tr style="--measure:${color}"><th scope="row">${name}</th>${months.map((_,j) => {
      const value = values[j];
      return `<td>${Number.isFinite(value) ? '<span class="wb-value">'+value+'%</span><span class="wb-track" aria-hidden="true"><span class="wb-bar" style="width:'+value+'%"></span></span>' : ''}${marker(j,false)}</td>`;
    }).join('')}</tr>`).join('');
    content.insertAdjacentHTML('beforeend', `<section class="panel journal-panel" id="wellbeing-report" style="margin-top:22px">
      <div class="panel-head journal-heading"><div><h2 class="journal-title">Wellbeing report</h2></div></div>
      <p class="muted">August 2026 to August 2027. Ratings cover 11 August to 11 November 2026. Percentage of rated shifts marked as a challenge or worse than usual.</p>
      <style>
        #wellbeing-report .wb-scroll{overflow-x:auto}
        #wellbeing-report .wb-year{width:100%;min-width:920px;table-layout:fixed;border-collapse:separate;border-spacing:0}
        #wellbeing-report .wb-year :is(th,td){position:relative;text-align:center;padding:11px 2px;border:1px solid var(--line);font-variant-numeric:tabular-nums}
        #wellbeing-report .wb-year tr>:first-child{position:sticky;left:0;z-index:2;width:110px;text-align:left;padding-left:8px;background:var(--paper,#fff)}
        #wellbeing-report .wb-year tbody th{border-left:6px solid var(--measure)}
        #wellbeing-report .wb-year td{background:var(--paper,#fff);padding:7px 3px}
        #wellbeing-report .wb-year thead th{padding-top:26px}
        #wellbeing-report .wb-track{display:block;position:relative;height:20px;border-radius:4px;overflow:hidden;background:color-mix(in srgb,var(--measure) 16%,white);box-shadow:inset 0 0 0 1px var(--line)}
        #wellbeing-report .wb-bar{display:block;height:100%;background:var(--measure)}
        #wellbeing-report .wb-value{display:block;font-weight:700;color:var(--ink);margin-bottom:4px;font-variant-numeric:tabular-nums}
        #wellbeing-report .wb-today{position:absolute;inset-block:0;border-left:2px solid var(--app-heading-ink,#195568);pointer-events:none}
        #wellbeing-report .wb-today b{position:absolute;top:0;left:0;transform:translateX(-50%);font-size:12px;color:var(--app-heading-ink,#195568);background:white}
      </style>
      <div class="journal-scroll wb-scroll" tabindex="0" role="region" aria-label="Monthly wellbeing timeline"><table class="wb-year"><thead><tr><th scope="col">Measure</th>${months.map((m,j)=>`<th scope="col">${m}${marker(j,true)}</th>`).join('')}</tr></thead><tbody>${timelineRows}</tbody></table></div>
    </section>`);
    return result;
  };
})();
