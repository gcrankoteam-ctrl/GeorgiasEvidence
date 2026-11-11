
(function installWellbeingReport() {
  const renderSupport = window.support;
  if (typeof renderSupport !== 'function') return;
  window.support = function() {
    const result = renderSupport.apply(this, arguments);
    const report = data?.wellbeingReport;
    if (!Array.isArray(report) || report.length !== 6) return result;
    const names = ['General mood','Anxiety','Energy','Cognition','Swallowing','Pain'];
    const colors = ['#195568','#bd5847','#b77527','#81558d','#4b806b','#465c69'];
    const months = ['Aug 26', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan 27', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug 27'];
    const x = month => 15 + month * 78 / (months.length - 1);
    const y = value => 8 + (100 - value) * 0.78;
    const grid = [0,10,20,30,40,50,60,70,80,90,100].map(value =>
      `<line x1="13%" x2="96%" y1="${y(value)}%" y2="${y(value)}%" stroke="var(--line)"/>
       <text x="13%" y="${y(value)}%" text-anchor="end" dominant-baseline="middle">${value}%</text>`
    ).join('');
    const labels = months.map((month,i) => `<text class="${i % 3 ? 'wellbeing-minor-month' : ''}" x="${x(i)}%" y="96%" text-anchor="middle">${month.toUpperCase()}</text>`).join('');
    const series = report.map((values,i) => {
      if (!values.length) return '';
      let edge = 'M' + x(0) + ' ' + y(values[0]);
      for (let j = 1; j < values.length; j++) {
        const mid = (x(j - 1) + x(j)) / 2;
        edge += ' C' + mid + ' ' + y(values[j - 1]) + ' ' + mid + ' ' + y(values[j]) + ' ' + x(j) + ' ' + y(values[j]);
      }
      const area = edge + ' L' + x(values.length-1) + ' ' + y(0) + ' L' + x(0) + ' ' + y(0) + ' Z';
      return `<g data-measure="${i}"><svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${area}" fill="${colors[i]}" fill-opacity=".20"/><path d="${edge}" fill="none" stroke="${colors[i]}" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg></g>`;
    }).join('');
    const legend = names.map((name,i) => `<label style="display:inline-flex;align-items:center;gap:8px;min-height:48px;font-size:16px;font-weight:600;cursor:pointer"><input type="checkbox" checked data-line="${i}" style="accent-color:${colors[i]}"><span aria-hidden="true" style="width:16px;height:16px;border-radius:50%;background:${colors[i]}"></span>${name}</label>`).join('');
    const localDate = new Intl.DateTimeFormat('en-CA', {timeZone:'Australia/Melbourne',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part = name => Number(localDate.find(item => item.type === name).value);
    const year = part('year'), month = part('month');
    const currentMonth = (year - 2026) * 12 + month - 8;
    const markerPosition = 100 * (part('day') - 0.5) / new Date(Date.UTC(year,month,0)).getUTCDate();
    const marker = (index, header) => index === currentMonth
      ? `<span aria-hidden="true" class="wb-today" style="left:${markerPosition}%">${header ? '<b>Today</b>' : ''}</span>` : '';
    const timelineRows = report.map((values,i) => `<tr style="--measure:${colors[i]}"><th scope="row">${names[i]}</th>${months.map((_,j) => {
      const value = values[j];
      return `<td>${Number.isFinite(value) ? '<span class="wb-value">'+value+'%</span>' : ''}${marker(j,false)}</td>`;
    }).join('')}</tr>`).join('');
    content.insertAdjacentHTML('beforeend', `<section class="panel" id="wellbeing-report" style="margin-top:22px">
      <div class="panel-head"><h2>Wellbeing report</h2></div>
      <p class="muted">August 2026 to August 2027. Ratings cover 11 August to 11 November 2026. Percentage of rated shifts marked as a challenge or worse than usual.</p>
      <style>#wellbeing-report{container-type:inline-size}@container (max-width:800px){#wellbeing-report .wellbeing-minor-month{display:none}}</style>
      <style>
        #wellbeing-report .wb-scroll{overflow-x:auto}
        #wellbeing-report .wb-year{width:100%;min-width:920px;table-layout:fixed;border-collapse:separate;border-spacing:0}
        #wellbeing-report .wb-year :is(th,td){position:relative;text-align:center;padding:11px 2px;border:1px solid white;font-variant-numeric:tabular-nums}
        #wellbeing-report .wb-year tr>:first-child{position:sticky;left:0;z-index:2;width:110px;text-align:left;padding-left:8px;background:var(--paper,#fff)}
        #wellbeing-report .wb-year tbody th{border-left:6px solid var(--measure)}
        #wellbeing-report .wb-year td{background:color-mix(in srgb,var(--measure) 13%,white)}
        #wellbeing-report .wb-year thead th{padding-top:26px}
        #wellbeing-report .wb-value{font-weight:700;color:var(--measure);position:relative;z-index:1;background:white;border-radius:4px;padding:1px 3px}
        #wellbeing-report .wb-today{position:absolute;inset-block:0;border-left:2px solid #a43832;pointer-events:none}
        #wellbeing-report .wb-today b{position:absolute;top:0;left:0;transform:translateX(-50%);font-size:12px;color:#a43832;background:white}
      </style>
      <div class="wb-scroll" tabindex="0" role="region" aria-label="Monthly wellbeing timeline"><table class="wb-year"><thead><tr><th scope="col">Measure</th>${months.map((m,j)=>`<th scope="col">${m}${marker(j,true)}</th>`).join('')}</tr></thead><tbody>${timelineRows}</tbody></table></div>
      <details><summary>View curved graph</summary>
      <label style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">Focus on <select data-focus style="min-height:44px;font:inherit"><option value="">All selected measures</option>${names.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select></label>
      <svg role="img" aria-label="Monthly wellbeing percentages. Use the legend to select lines or open the table for exact values." style="display:block;width:100%;height:clamp(420px,64vw,720px);overflow:visible;font-size:18px;font-family:inherit;fill:var(--ink)">${grid}${labels}${series}</svg>
      <div style="display:flex;flex-wrap:wrap;gap:0 16px">${legend}</div>
      </details>
    </section>`);
    const panel = content.querySelector('#wellbeing-report');
    panel.addEventListener('change', event => {
      if (!event.target.matches('[data-focus],input[data-line]')) return;
      const focus = panel.querySelector('[data-focus]');
      if (event.target.matches('input[data-line]')) focus.value = '';
      for (const checkbox of panel.querySelectorAll('input[data-line]')) {
        const index = checkbox.dataset.line;
        const visible = focus.value === '' ? checkbox.checked : focus.value === index;
        panel.querySelector('[data-measure="' + index + '"]').style.display = visible ? '' : 'none';
      }
    });
    return result;
  };
})();
