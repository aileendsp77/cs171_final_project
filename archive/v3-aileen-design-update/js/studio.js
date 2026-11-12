/* Companion interactions use the same project data; no fabricated observations. */
(async function () {
  const $ = id => document.getElementById(id);
  const money = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
  const safe = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  try {
    const majors = await d3.csv('../../data/processed/majors.csv', d3.autoType);
    function renderMajors() {
      const q = $('major-search').value.toLowerCase().trim(), sort = $('major-sort').value;
      const rows = majors.filter(d=>String(d.major).toLowerCase().includes(q)).sort((a,b)=>sort==='major'?a.major.localeCompare(b.major):sort==='wage_early_career'?b[sort]-a[sort]:a[sort]-b[sort]);
      $('major-count').textContent = `${rows.length} majors shown. Unemployment: among the labor force. Underemployment: among employed graduates.`;
      $('major-rows').innerHTML = rows.map(d=>`<tr><th scope="row">${safe(d.major)}</th><td>${d.unemployment_rate.toFixed(1)}%</td><td>${d.underemployment_rate.toFixed(1)}%</td><td>${money(d.wage_early_career)}</td><td>${money(d.wage_mid_career)}</td></tr>`).join('');
    }
    $('major-search').addEventListener('input',renderMajors); $('major-sort').addEventListener('change',renderMajors); renderMajors();
  } catch(e) { $('major-count').textContent='Start the local server to load the major table.'; }
  let extra;
  try { const response=await fetch('../../data/processed/extras.json'); if(!response.ok)throw Error();extra=await response.json(); }
  catch(e) { extra={}; }
  if(extra.rpp && extra.rpp.length) {
    const rows=extra.rpp;
    $('living-status').textContent=`BEA state price data · ${extra.rpp_year}. U.S. price level = 100. Compare any two states.`;
    ['a','b'].forEach((key,i)=>{
      const card=document.createElement('div');card.className='living-card';
      card.innerHTML=`<label for="rpp-${key}">Compare state ${i+1}</label><select id="rpp-${key}">${rows.map(d=>`<option value="${safe(d.state)}">${safe(d.state)}</option>`).join('')}</select><strong id="rpp-value-${key}"></strong><p id="rpp-note-${key}"></p>`;
      $('living-results').append(card);card.querySelector('select').selectedIndex=Math.min(i,rows.length-1);card.querySelector('select').addEventListener('change',renderRpp);
    });
    function renderRpp(){const salary=+$('salary').value;$('salary-label').textContent=money(salary);['a','b'].forEach(key=>{const d=rows.find(r=>r.state===$('rpp-'+key).value);$('rpp-value-'+key).textContent=money(salary/(d.rpp/100));$('rpp-note-'+key).textContent=`Equivalent purchasing power at U.S. average prices. State price index: ${d.rpp.toFixed(1)}.`;});}
    $('salary').addEventListener('input',renderRpp);renderRpp();
  } else {
    $('salary').disabled=true;
    $('living-status').className='setup-note';$('living-status').textContent='Price data has not been imported yet. Follow SETUP.md to load the BEA state price file. No price estimates are displayed until then.';
  }
  if(extra.history && extra.history.length) {
    const rows=extra.history.map(d=>({...d,date:new Date(d.date+'T00:00:00Z')})).filter(d=>Number.isFinite(+d.date)&&Number.isFinite(d.rate)).sort((a,b)=>a.date-b.date);
    if(!rows.length)return;
    $('history-status').textContent=`Recent-graduate unemployment · ${rows.length} observations · ${rows[0].date.getUTCFullYear()}–${rows.at(-1).date.getUTCFullYear()}. Hover or focus the table for exact values.`;
    const w=900,h=320,m={left:48,right:24,top:24,bottom:40};
    const svg=d3.select('#history-chart').append('svg').attr('viewBox',`0 0 ${w} ${h}`).attr('role','img').attr('aria-label','Recent college graduate unemployment rate over time. Exact observations are in the table below.');
    const x=d3.scaleUtc().domain(d3.extent(rows,d=>d.date)).range([m.left,w-m.right]),y=d3.scaleLinear().domain([0,d3.max(rows,d=>d.rate)*1.15]).nice().range([h-m.bottom,m.top]);
    svg.append('g').attr('transform',`translate(0,${h-m.bottom})`).call(d3.axisBottom(x).ticks(7));svg.append('g').attr('transform',`translate(${m.left},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d=>d+'%'));
    svg.append('path').datum(rows).attr('d',d3.line().x(d=>x(d.date)).y(d=>y(d.rate))).attr('fill','none').attr('stroke','#714c9e').attr('stroke-width',3);
    $('history-table').innerHTML='<table><caption>NY Fed · recent-graduate unemployment</caption><thead><tr><th>Date</th><th>Unemployment rate</th></tr></thead><tbody>'+rows.slice().reverse().map(d=>`<tr><td>${d.date.toISOString().slice(0,10)}</td><td>${d.rate.toFixed(2)}%</td></tr>`).join('')+'</tbody></table>';
  } else { $('history-status').className='setup-note';$('history-status').textContent='Historical observations are not downloaded yet. Run python3 pipeline/studio_data.py --fetch-history, then refresh. Your existing major and hiring charts work independently.'; }
})();
