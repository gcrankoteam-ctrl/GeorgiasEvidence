
(function installWellbeingReport() {
  const renderSupport = window.support;
  if (typeof renderSupport !== 'function') return;
  window.support = function() {
    const result = renderSupport.apply(this, arguments);
    const report = data?.wellbeingReport;
    if (!Array.isArray(report) || report.length !== 6) return result;
    const names = ['General mood','Anxiety','Energy','Cognition','Swallowing','Pain'];
    const colors = ['#005d88','#ac380e','#08745a','#77469c','#946000','#415361'];
    const months = ['Aug', 'Sep', 'Oct', 'Nov'];
    const charts = report.map((series, index) => {
      const name = names[index];
      const color = colors[index];
      const points = series.map((value, month) => ({
        x: 32 + month * 80,
        y: 130 - Number(value),
        value: Number(value)
      }));
      const coordinates = points.map(point => point.x + ',' + point.y).join(' ');
      const labels = points.map(({x, y, value}, month) => `
        <circle cx="${x}" cy="${y}" r="4" fill="${color}"/>
        <text x="${x}" y="${y - 10}" font-weight="700" stroke="white" stroke-width="4" paint-order="stroke">${value}%</text>
        <text x="${x}" y="154">${months[month]}</text>`).join('');
      const description = points.map((point, month) => months[month] + ' ' + point.value + '%').join(', ');
      return `<figure style="margin:0;min-width:0;border-top:1px solid #c6d1d6;padding-top:12px">
        <figcaption style="font-size:18px;font-weight:700">${name}</figcaption>
        <svg viewBox="0 0 304 164" role="img" aria-label="${name}. ${description}" style="width:100%;display:block;font:16px sans-serif;fill:#193341;text-anchor:middle">
          <path d="M32 30h240 M32 80h240 M32 130h240" stroke="#d4dde0" fill="none"/>
          <polyline points="${coordinates}" fill="none" stroke="${color}" stroke-width="3.5" stroke-linejoin="round"/>
          ${labels}
        </svg></figure>`;
    }).join('');
    content.insertAdjacentHTML('beforeend', `<section class="panel" style="margin-top:22px">
      <h2>Wellbeing</h2>
      <p>11 August to 11 November 2026. Percentage of rated shifts marked as a challenge or worse than usual.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px 24px">${charts}</div>
    </section>`);
    return result;
  };
})();
