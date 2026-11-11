
(function installWellbeingReport() {
  const renderSupport = window.support;
  if (typeof renderSupport !== 'function') return;
  window.support = function() {
    const result = renderSupport.apply(this, arguments);
    const report = data?.wellbeingReport;
    if (!Array.isArray(report) || report.length !== 6) return result;
    const measures = [
      {name:'Energy', values:report[2], color:'#39765a'},
      {name:'Mood', values:report[0], color:'#56778a'},
      {name:'Pain', values:report[5], color:'#36596b'}
    ];
    const months = ['Aug 26', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan 27', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug 27'];
    const x = i => 62 + i * 70;
    const y = v => 340 - v * 3;
    const grid = [0,20,40,60,80,100].map(v => `<path d="M58 ${y(v)} H910" stroke="var(--line)"/><text x="49" y="${y(v)+5}" text-anchor="end">${v}%</text>`).join('');
    const labels = months.map((m,i)=>`<text x="${x(i)}" y="371" text-anchor="middle">${m}</text>`).join('');
    const patterns = ['none','12 4','3 5'];
    const lines = measures.map(({name,values,color},index) => {
      let path = '', dots = '';
      values.forEach((v,i) => {
        if (!Number.isFinite(v)) return;
        const previous = values[i-1];
        const mid = (x(i-1)+x(i))/2;
        path += Number.isFinite(previous) ? ` C${mid} ${y(previous)},${mid} ${y(v)},${x(i)} ${y(v)}` : ` M${x(i)} ${y(v)}`;
        dots += `<circle cx="${x(i)}" cy="${y(v)}" r="5" fill="${color}"><title>${name}, ${months[i]}, ${v}%</title></circle>`;
      });
      return `<path d="${path}" stroke="${color}" stroke-width="4" stroke-dasharray="${patterns[index]}" fill="none"/>${dots}`;
    }).join('');
    const legend = measures.map(({name,color},i)=>`<span><svg width="36" height="12" aria-hidden="true"><path d="M1 6H35" stroke="${color}" stroke-width="4" stroke-dasharray="${patterns[i]}"/></svg> ${name}</span>`).join('');
    content.insertAdjacentHTML('beforeend', `<section class="panel journal-panel" id="wellbeing-report" style="margin-top:22px"><div class="panel-head journal-heading"><div><h2 class="journal-title">Wellbeing report</h2></div></div>
      <p class="muted">Percentage of rated shifts marked as a challenge or worse than usual. Ratings cover 11 August to 11 November 2026.</p>
      <div style="display:flex;gap:18px;flex-wrap:wrap">${legend}</div>
      <div style="overflow-x:auto" tabindex="0" role="region" aria-label="Wellbeing graph, August 2026 to August 2027"><svg viewBox="0 0 950 390" role="img" aria-label="Energy, Mood and Pain by month" style="display:block;width:100%;min-width:720px;font:16px inherit;fill:var(--ink)"><desc>${measures.map(({name,values})=>name+': '+values.map((v,i)=>months[i]+' '+v+'%').join(', ')).join('. ')}</desc>${grid}${labels}${lines}</svg></div></section>`);
    return result;
  };
})();
