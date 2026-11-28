/* Companion interactions use the same project data; no fabricated observations. */
(async function () {
  const $ = id => document.getElementById(id);
  const money = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
  const safe = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let extra;
  try { const response=await fetch('data/processed/extras.json'); if(!response.ok)throw Error();extra=await response.json(); }
  catch(e) { extra={}; }
  if(extra.rpp && extra.rpp.length) {
    const rows=extra.rpp.slice().sort((p,q)=>p.state.localeCompare(q.state)),byRpp=extra.rpp.slice().sort((p,q)=>p.rpp-q.rpp);
    $('living-status').textContent=`BEA state price levels · ${extra.rpp_year}. U.S. average = 100. Compare any two states.`;
    const A='var(--acc)',B='#e8892f';
    const opts=rows.map(d=>`<option value="${safe(d.state)}">${safe(d.state)}</option>`).join('');
    const card=(k,col)=>`<div class="liv-card ${k}" style="--c:${col}"><label for="rpp-${k}">State ${k==='a'?1:2}</label><select id="rpp-${k}">${opts}</select><strong id="rpp-value-${k}"></strong><p id="rpp-note-${k}"></p><div class="meter" aria-hidden="true"><span class="m-track"><i class="m-avg"></i><b class="m-dot" id="m-${k}"></b></span><span class="m-lab"><em>cheaper</em><em>U.S. average</em><em>pricier</em></span></div></div>`;
    $('living-results').innerHTML=card('a',A)+card('b',B)+'<div class="liv-gap" id="rpp-gap"></div>';
    $('rpp-a').value=byRpp[byRpp.length-1].state;$('rpp-b').value=byRpp[0].state;               // start with the priciest and the cheapest state
    const lo=84,hi=116;
    function renderRpp(){
      const s=+$('salary').value;$('salary-label').textContent=money(s);
      const get=k=>rows.find(r=>r.state===$('rpp-'+k).value),eq=d=>s/(d.rpp/100);
      ['a','b'].forEach(k=>{const d=get(k),pct=d.rpp-100;
        $('rpp-value-'+k).textContent=money(eq(d));
        $('rpp-note-'+k).innerHTML=`Price level <b>${d.rpp.toFixed(1)}</b>: ${Math.abs(pct).toFixed(1)}% ${pct>=0?'above':'below'} the U.S. average.`;
        $('m-'+k).style.left=Math.max(2,Math.min(98,(d.rpp-lo)/(hi-lo)*100))+'%';});
      const da=get('a'),db=get('b'),ea=eq(da),eb=eq(db),mx=Math.max(ea,eb,s),diff=Math.abs(ea-eb),more=ea>=eb?da:db,less=ea>=eb?db:da;
      const bar=(lab,v,c,cls)=>`<div class="g-row ${cls||''}"><span class="g-l">${lab}</span><span class="g-t"><span class="g-b" style="width:${v/mx*100}%;background:${c}"></span></span><b>${money(v)}</b></div>`;
      $('rpp-gap').innerHTML=`<div class="g-text"><span class="dl">The gap</span><strong>${da.state===db.state?'$0':money(diff)}</strong><p>${da.state===db.state?'Pick two different states to compare.':`more purchasing power a year in <b>${safe(more.state)}</b> than in <b>${safe(less.state)}</b>, on the same ${money(s)} salary.`}</p></div>`+
        `<div class="g-bars">${bar(safe(da.state),ea,A)}${bar('U.S. average',s,'var(--refline)','avg')}${bar(safe(db.state),eb,B)}<i class="g-avgline" style="left:calc(90px + (100% - 90px - 80px) * ${s/mx})"></i></div>`;
    }
    { const hiS=byRpp[byRpp.length-1],loS=byRpp[0];(window.__tease=window.__tease||{}).living=`<span>$60,000 is <i class="dn">${money(60000/(hiS.rpp/100))}</i> in ${safe(hiS.state)}</span><span>and <i class="up">${money(60000/(loS.rpp/100))}</i> in ${safe(loS.state)}</span>`;document.dispatchEvent(new Event('teaser')); }
    ['a','b'].forEach(k=>$('rpp-'+k).addEventListener('change',renderRpp));
    $('salary').addEventListener('input',renderRpp);renderRpp();
  } else {
    $('salary').disabled=true;
    $('living-status').className='setup-note';$('living-status').textContent='Price data has not been imported yet. Follow SETUP.md to load the BEA state price file. No price estimates are displayed until then.';
  }
  if(extra.history && extra.history.length) {
    const rows=extra.history.map(d=>({...d,date:new Date(d.date+'T00:00:00Z')})).filter(d=>Number.isFinite(+d.date)&&Number.isFinite(d.rate)).sort((a,b)=>a.date-b.date);
    if(!rows.length)return;
    $('history-status').textContent=`Recent-graduate unemployment · ${rows.length} observations · ${rows[0].date.getUTCFullYear()}–${rows.at(-1).date.getUTCFullYear()}. Hover, tap, or use the arrow keys on the chart to read an exact value; the full table is under “Data table”.`;
    const NARROW=window.matchMedia('(max-width: 900px)').matches;
    const w=NARROW?640:1100,h=NARROW?380:600,m=NARROW?{left:44,right:24,top:24,bottom:44}:{left:60,right:120,top:170,bottom:56};
    const svg=d3.select('#history-chart').append('svg').attr('viewBox',`0 0 ${w} ${h}`).attr('role','img').attr('tabindex',0).attr('aria-label','Recent college graduate unemployment rate over time. Focus the chart and use the left and right arrow keys to move between months. Exact observations are also in the table below.');
    const x=d3.scaleUtc().domain(d3.extent(rows,d=>d.date)).range([m.left,w-m.right]),y=d3.scaleLinear().domain([0,d3.max(rows,d=>d.rate)*1.15]).nice().range([h-m.bottom,m.top]);
    svg.append('g').attr('transform',`translate(0,${h-m.bottom})`).call(d3.axisBottom(x).ticks(7));svg.append('g').attr('transform',`translate(${m.left},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d=>d+'%'));
    svg.append('path').datum(rows).attr('d',d3.line().x(d=>x(d.date)).y(d=>y(d.rate))).attr('fill','none').attr('stroke','var(--ink)').attr('stroke-width',3);

    // exact value on hover, tap or keyboard: a marker on the line plus a label and a text readout
    const fmtMonth=d3.utcFormat('%B %Y'),nearest=d3.bisector(d=>d.date).center;
    const mark=svg.append('g').style('display','none').style('pointer-events','none');
    const guide=mark.append('line').attr('y1',m.top).attr('y2',h-m.bottom).attr('stroke','var(--refline)').attr('stroke-dasharray','3 3');
    const dot=mark.append('circle').attr('r',6).attr('fill','var(--dn)').attr('stroke','var(--paper)').attr('stroke-width',2.5);
    const tag=mark.append('text').attr('font-size',13).attr('font-weight',700).attr('fill','var(--ink)').attr('paint-order','stroke').attr('stroke','var(--paper)').attr('stroke-width',4).attr('stroke-linejoin','round');
    let at=rows.length-1;
    function show(i,announce){
      at=Math.max(0,Math.min(rows.length-1,i));const d=rows[at],px=x(d.date),py=y(d.rate),text=`${fmtMonth(d.date)}: ${d.rate.toFixed(1)}% unemployed`;
      mark.style('display',null);guide.attr('x1',px).attr('x2',px);dot.attr('cx',px).attr('cy',py);
      tag.text(text).attr('x',px+(px>w*0.7?-10:10)).attr('y',m.top+4).attr('text-anchor',px>w*0.7?'end':'start');if(typeof annH!=='undefined')annH.style('opacity',.18);
      $('history-readout').textContent=text;
      if(announce)$('history-live').textContent=text;
    }
    $('history-readout').textContent='Hover or tap the line to read a month’s exact rate.';
    const pointAt=e=>{const r=svg.node().getBoundingClientRect(),px=(e.clientX-r.left)*(w/r.width);return nearest(rows,x.invert(px));};
    svg.append('rect').attr('x',m.left).attr('y',m.top).attr('width',w-m.left-m.right).attr('height',h-m.top-m.bottom).attr('fill','transparent').style('touch-action','pan-y').style('cursor','crosshair')
      .on('pointermove',e=>show(pointAt(e),false)).on('pointerdown',e=>show(pointAt(e),true))
      .on('pointerleave',e=>{if(e.pointerType==='mouse'){mark.style('display','none');annH.style('opacity',1);$('history-readout').textContent='Hover or tap the line to read a month’s exact rate.';}});
    svg.on('focus',()=>show(at,true)).on('blur',()=>{mark.style('display','none');annH.style('opacity',1);})
      .on('keydown',e=>{const step=e.shiftKey?12:1,k={ArrowLeft:at-step,ArrowRight:at+step,Home:0,End:rows.length-1}[e.key];if(k==null)return;e.preventDefault();show(k,true);});
    svg.selectAll('.tick text').attr('font-size',13).attr('fill','var(--axis)');
    svg.insert('g',':first-child').selectAll('line').data(y.ticks(5)).join('line').attr('x1',m.left).attr('x2',w-m.right).attr('y1',d=>y(d)).attr('y2',d=>y(d)).attr('stroke','#0e142014');
    // the whole story at once: shaded shock periods, the long-run average, and the three moments that matter
    const annH=svg.append('g').style('pointer-events','none');
    const inRange=(a,b)=>rows.filter(d=>d.date.getUTCFullYear()>=a&&d.date.getUTCFullYear()<=b).reduce((p,c)=>c.rate>p.rate?c:p);
    const crisis=inRange(2008,2013),spike=rows.reduce((p,c)=>c.rate>p.rate?c:p),latest=rows.at(-1),avg=d3.mean(rows,d=>d.rate);
    $('tags-history').innerHTML=`<div class="st"><b>Now</b><span>${latest.rate.toFixed(1)}%</span><small>${fmtMonth(latest.date)}</small></div><div class="st"><b>Peak</b><span class="dn">${spike.rate.toFixed(1)}%</span><small>${fmtMonth(spike.date)}</small></div><div class="st"><b>Average</b><span>${avg.toFixed(1)}%</span><small>since ${rows[0].date.getUTCFullYear()}</small></div>`;
    (window.__tease=window.__tease||{}).history=`<span>Now <i>${latest.rate.toFixed(1)}%</i> · peak <i class="dn">${spike.rate.toFixed(1)}%</i></span><span>of recent grads out of work</span>`;document.dispatchEvent(new Event('teaser'));
    $('history-lead').textContent=`Unemployment peaked at ${crisis.rate.toFixed(1)}% in ${fmtMonth(crisis.date)}, after the financial crisis, then spiked to ${spike.rate.toFixed(1)}% in ${fmtMonth(spike.date)}. Today it is ${latest.rate.toFixed(1)}%, against a ${avg.toFixed(1)}% average since ${rows[0].date.getUTCFullYear()}. These are national figures for all majors together.`;
    // shaded shock periods (NBER recession dates) behind the line
    const lineNode=svg.selectAll('path').filter(function(){return this.parentNode===svg.node();}).node();
    const bandsG=svg.insert('g',()=>lineNode).style('pointer-events','none');
    [['Financial crisis','2007-12-01','2009-06-30'],['Pandemic','2020-02-01','2020-04-30']].forEach(([name,a,b])=>{
      const x0=x(new Date(a+'T00:00:00Z')),x1=x(new Date(b+'T00:00:00Z'));
      bandsG.append('rect').attr('x',x0).attr('y',m.top).attr('width',Math.max(4,x1-x0)).attr('height',h-m.bottom-m.top).attr('fill','var(--axis)').attr('opacity',.13);
      bandsG.append('text').attr('class','band-label').attr('x',(x0+x1)/2).attr('y',h-m.bottom-8).text(name==='Pandemic'?'2020':'2008–09');
    });
    // long-run average and a soft area under the line
    const gid='hist-g';const defs=svg.append('defs');const g2=defs.append('linearGradient').attr('id',gid).attr('x1',0).attr('x2',0).attr('y1',0).attr('y2',1);
    g2.append('stop').attr('offset',0).attr('stop-color','var(--dn)').attr('stop-opacity',.22);g2.append('stop').attr('offset',1).attr('stop-color','var(--dn)').attr('stop-opacity',0);
    svg.insert('path',()=>lineNode).datum(rows).attr('d',d3.area().x(d=>x(d.date)).y0(h-m.bottom).y1(d=>y(d.rate))).attr('fill',`url(#${gid})`).style('pointer-events','none');
    annH.append('line').attr('x1',m.left).attr('x2',w-m.right).attr('y1',y(avg)).attr('y2',y(avg)).attr('stroke','var(--acc)').attr('stroke-width',2).attr('stroke-dasharray','7 5');
    annH.append('text').attr('x',w-m.right+8).attr('y',y(avg)+5).attr('text-anchor','start').attr('font-size',13).attr('font-weight',700).attr('fill','var(--acc)').text(`Avg ${avg.toFixed(1)}%`);
    // a small key so nothing on the chart is a mystery
    const key=svg.append('g').attr('transform',`translate(${m.left+4},${m.top-24})`).style('pointer-events','none');
    key.append('rect').attr('width',16).attr('height',12).attr('y',-10).attr('fill','var(--axis)').attr('opacity',.3);
    key.append('text').attr('x',22).attr('font-size',12.5).attr('fill','var(--ink2)').text('Recession');
    key.append('line').attr('x1',104).attr('x2',130).attr('y1',-4).attr('y2',-4).attr('stroke','var(--acc)').attr('stroke-width',2).attr('stroke-dasharray','7 5');
    key.append('text').attr('x',136).attr('font-size',12.5).attr('fill','var(--ink2)').text(`Average since ${rows[0].date.getUTCFullYear()}`);
    [[crisis,'Financial crisis',-16,-16,'end'],[spike,'Pandemic',16,-6,'start'],[latest,'Now',-14,-30,'end']].forEach(([d,name,dx,dy,anchor])=>{const px=x(d.date),py=y(d.rate);
      annH.append('line').attr('x1',px).attr('y1',py).attr('x2',px+dx).attr('y2',py+dy).attr('stroke','var(--ink)');
      annH.append('circle').attr('cx',px).attr('cy',py).attr('r',6).attr('fill','var(--dn)').attr('stroke','var(--paper)').attr('stroke-width',2.5);
      const tx=annH.append('text').attr('x',px+dx+(anchor==='start'?5:-5)).attr('y',py+dy).attr('text-anchor',anchor).attr('paint-order','stroke').attr('stroke','var(--paper)').attr('stroke-width',4).attr('stroke-linejoin','round');
      tx.append('tspan').attr('font-size',14).attr('font-weight',700).text(name);
      tx.append('tspan').attr('x',px+dx+(anchor==='start'?5:-5)).attr('dy','1.3em').attr('font-size',12.5).attr('fill','var(--axis)').text(`${d.rate.toFixed(1)}% · ${fmtMonth(d.date)}`);
    });
    // the line draws itself the first time this screen is in view
    const lineEl=svg.select('path[stroke-width="3"]');
    if(!lineEl.empty()&&'IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const L=lineEl.node().getTotalLength();lineEl.attr('stroke-dasharray',L).attr('stroke-dashoffset',L);annH.style('opacity',0);
      const io=new IntersectionObserver(es=>{if(es[0].isIntersecting){io.disconnect();lineEl.transition().duration(2200).ease(d3.easeCubicInOut).attr('stroke-dashoffset',0);annH.transition().delay(1500).duration(700).style('opacity',1);}},{threshold:.5});
      io.observe(document.getElementById('history'));
    }
    $('history-table').innerHTML='<table><caption>NY Fed · recent-graduate unemployment</caption><thead><tr><th>Date</th><th>Unemployment rate</th></tr></thead><tbody>'+rows.slice().reverse().map(d=>`<tr><td>${d.date.toISOString().slice(0,10)}</td><td>${d.rate.toFixed(2)}%</td></tr>`).join('')+'</tbody></table>';
  } else { $('history-status').className='setup-note';$('history-status').textContent='Historical observations are not downloaded yet. Run python3 pipeline/studio_data.py --fetch-history, then refresh. Your existing major and hiring charts work independently.'; }
})();
