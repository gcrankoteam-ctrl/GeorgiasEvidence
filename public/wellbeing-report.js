
(function installWellbeingReport() {
  const renderSupport = window.support;
  if (typeof renderSupport !== 'function') return;
  window.support = function() {
    const result = renderSupport.apply(this, arguments);
    const report = data?.wellbeingReport;
    if (!Array.isArray(report) || report.length !== 6) return result;
    const names = ['General mood','Anxiety','Energy','Cognition','Swallowing','Pain'];
    const colors = ['#005d88','#ac380e','#08745a','#77469c','#946000','#415361'];
    const patterns = ['', '9 4', '12 3 2 3', '2 3', '', '6 3'];
    const months = ['11 to 31 Aug','Sep','Oct','1 to 11 Nov'];
    const x = i => 62 + i * 145;
    const y = v => 225 - v * 2;
    const grid = [0,25,50,75,100].map(v => `<path d="M52 ${y(v)}h456" stroke="#d8dfe3"/><text x="46" y="${y(v)+5}" text-anchor="end">${v}%</text>`).join('');
    const labels = months.map((m,i) => `<text x="${x(i)}" y="250" text-anchor="middle">${m}</text>`).join('');
    const lines = report.map((series,i) => `<polyline fill="none" stroke="${colors[i]}" stroke-width="3" stroke-dasharray="${patterns[i] || 'none'}" points="${series.map((v,j)=>x(j)+','+y(Number(v))).join(' ')}"/>`).join('');
    const legend = names.map((name,i)=>`<span style="display:inline-flex;align-items:center;gap:.4em"><svg width="27" height="8" aria-hidden="true"><path d="M0 4h27" stroke="${colors[i]}" stroke-width="3" stroke-dasharray="${patterns[i] || 'none'}"/></svg>${name}</span>`).join('');
    const rows = report.map((series,i)=>`<tr><th scope="row">${names[i]}</th>${series.map(v=>'<td>'+Number(v)+'%</td>').join('')}</tr>`).join('');
    content.insertAdjacentHTML('beforeend',`<section class="panel" style="margin-top:22px"><h2>Wellbeing</h2><p>11 August to 11 November 2026. Share of rated shifts marked as a challenge or worse than usual.</p><svg viewBox="0 0 560 262" role="img" aria-label="Monthly wellbeing line graph. Exact percentages are below." style="display:block;width:100%;max-width:760px;font:15px sans-serif">${grid}${labels}${lines}</svg><div style="display:flex;flex-wrap:wrap;gap:8px 18px">${legend}</div><details style="margin-top:12px"><summary>View percentages</summary><table><thead><tr><th>Measure</th>${months.map(m=>'<th>'+m+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></details></section>`);
    return result;
  };
})();
