
(function installWellbeingReport() {
  const renderSupport = window.support;
  if (typeof renderSupport !== 'function') return;
  window.support = function() {
    const result = renderSupport.apply(this, arguments);
    const report = data?.wellbeingReport;
    if (!Array.isArray(report) || report.length !== 6) return result;
    const names = ['General mood','Anxiety','Energy','Cognition','Swallowing','Pain'];
    const colors = ['#424d78','#bd5847','#b77527','#81558d','#277970','#465c69'];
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
    const legend = names.map((name,i) => `<label style="display:inline-flex;align-items:center;gap:8px;min-height:48px;font-size:18px;font-weight:700;cursor:pointer"><input type="checkbox" checked data-line="${i}" style="accent-color:${colors[i]}"><span aria-hidden="true" style="width:22px;height:22px;border-radius:50%;background:${colors[i]}"></span>${name}</label>`).join('');
    const rows = report.map((values,i) => `<tr><th scope="row">${names[i]}</th>${months.map((_,j)=>'<td>'+(Number.isFinite(values[j]) ? values[j]+'%' : '')+'</td>').join('')}</tr>`).join('');
    content.insertAdjacentHTML('beforeend', `<section class="panel" id="wellbeing-report" style="margin-top:22px;background:linear-gradient(155deg,#fff 0%,#f8f9fb 44%,#eff1f6 44%,#fafbfc 85%,#e9ecf3 85%)">
      <h2 style="text-align:center;font-size:clamp(28px,4vw,48px);font-weight:800;color:#151820;text-transform:uppercase">Wellbeing report</h2>
      <p style="text-align:center">August 2026 to August 2027. Ratings cover 11 August to 11 November 2026. Percentage of rated shifts marked as a challenge or worse than usual.</p>
      <style>#wellbeing-report{container-type:inline-size}@container (max-width:800px){#wellbeing-report .wellbeing-minor-month{display:none}}</style>
      <label style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap">Focus on <select data-focus style="min-height:44px;font:inherit"><option value="">All selected measures</option>${names.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select></label>
      <svg role="img" aria-label="Monthly wellbeing percentages. Use the legend to select lines or open the table for exact values." style="display:block;width:100%;height:clamp(420px,64vw,720px);overflow:visible;font:18px sans-serif;fill:var(--ink)">${grid}${labels}${series}</svg>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:0 16px">${legend}</div>
      <details><summary>View percentages</summary><div style="overflow-x:auto"><table><thead><tr><th>Measure</th>${months.map(m=>'<th scope="col">'+m+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div></details>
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
