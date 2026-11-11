
(function installWellbeingReport() {
  const renderSupport = window.support;
  if (typeof renderSupport !== 'function') return;
  window.support = function() {
    const result = renderSupport.apply(this, arguments);
    const report = data?.wellbeingReport;
    if (!Array.isArray(report) || report.length !== 6) return result;
    const names = ['General mood','Anxiety','Energy','Cognition','Swallowing','Pain'];
    const colors = ['#d35e68','#038d9a','#d29024','#8568ae','#51885e','#5976ab'];
    const months = ['Aug', 'Sep', 'Oct', 'Nov'];
    const x = month => 9 + month * 28;
    const y = value => 8 + (100 - value) * 0.78;
    const grid = [0,20,40,60,80,100].map(value =>
      `<line x1="6%" x2="96%" y1="${y(value)}%" y2="${y(value)}%" stroke="#d5d7cb"/>
       <text x="5%" y="${y(value)}%" text-anchor="end" dominant-baseline="middle">${value}</text>`
    ).join('');
    const labels = months.map((month,i) => `<text x="${x(i)}%" y="96%" text-anchor="middle">${month}</text>`).join('');
    const series = report.map((values,i) => {
      let curve = `M ${x(0)} ${y(values[0])}`;
      for (let j = 1; j < values.length; j++) {
        const mid = (x(j-1) + x(j)) / 2;
        curve += ` C ${mid} ${y(values[j-1])}, ${mid} ${y(values[j])}, ${x(j)} ${y(values[j])}`;
      }
      const dots = values.map((v,j) => `<circle cx="${x(j)}%" cy="${y(v)}%" r="4" fill="${colors[i]}"><title>${names[i]}, ${months[j]}, ${Number(v)}%</title></circle>`).join('');
      return `<g data-measure="${i}"><svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${curve}" fill="none" stroke="${colors[i]}" stroke-width="3.5" vector-effect="non-scaling-stroke"/></svg>${dots}</g>`;
    }).join('');
    const legend = names.map((name,i) => `<label style="display:inline-flex;align-items:center;gap:5px;min-height:44px;cursor:pointer"><input type="checkbox" checked data-line="${i}" style="accent-color:${colors[i]}"><span aria-hidden="true" style="background:${colors[i]};width:19px;height:4px;border-radius:2px"></span>${name}</label>`).join('');
    const rows = report.map((values,i) => `<tr><th scope="row">${names[i]}</th>${values.map(v=>'<td>'+Number(v)+'%</td>').join('')}</tr>`).join('');
    content.insertAdjacentHTML('beforeend', `<section class="panel" id="wellbeing-report" style="margin-top:22px;background:#fffff5;color:#414842">
      <h2 style="text-align:center">Wellbeing</h2>
      <p style="text-align:center">11 August to 11 November 2026. Percentage of rated shifts marked as a challenge or worse than usual.</p>
      <svg role="img" aria-label="Monthly wellbeing percentages. Use the legend to select lines or open the table for exact values." style="display:block;width:100%;height:clamp(240px,34vw,380px);overflow:visible;font:14px sans-serif;fill:#4b524b">${grid}${labels}${series}</svg>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:0 16px">${legend}</div>
      <details><summary>View percentages</summary><div style="overflow-x:auto"><table><thead><tr><th>Measure</th>${months.map(m=>'<th scope="col">'+m+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div></details>
    </section>`);
    const panel = content.querySelector('#wellbeing-report');
    panel.addEventListener('change', event => {
      if (!event.target.matches('input[data-line]')) return;
      const line = panel.querySelector('[data-measure="' + event.target.dataset.line + '"]');
      line.style.display = event.target.checked ? '' : 'none';
    });
    return result;
  };
})();
