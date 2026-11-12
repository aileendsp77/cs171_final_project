/* CS171 Milestone 8 · Prototype V1
 * Two functional D3 views plus a linked "degree-to-demand" shortlist:
 *   1. Degree-fit explorer  (NY Fed outcomes by major, 73 majors)
 *   2. Postings explorer    (Indeed Hiring Lab, 47 occupation sectors)
 *   3. Shortlist            (links the two through an editorial major -> sector crosswalk)
 */
(function () {
  "use strict";

  /* ---------- constants ---------- */
  const FIELD_COLORS = {
    "Engineering & Computing": "#0072B2",
    "Sciences & Math": "#009E73",
    "Health": "#D55E00",
    "Business": "#C9A227",
    "Education": "#CC79A7",
    "Social Sciences & Policy": "#7F6AB8",
    "Arts & Humanities": "#4D4D4D"
  };
  const LINE_COLORS = ["#0072B2", "#D55E00", "#009E73", "#CC79A7", "#B8860B", "#7F6AB8", "#17A2B8", "#8C564B"];
  const AGG = "All US postings";
  const AGG_COLOR = "#7b8794";
  const MAX_MAJORS = 6;
  const MAX_LINES = 8;

  const fmt1 = d3.format(".1f");
  const fmt0 = d3.format(",.0f");
  const money = d3.format("$,.0f");
  const signed1 = d3.format("+.1f");
  const signed0 = d3.format("+.0f");
  const dateFmt = d3.utcFormat("%b %Y");

  const state = {
    xMode: "under",
    isolate: null,
    majors: new Set(["Computer Science", "Nursing"]),
    pickedSectors: [],
    includeLinked: true
  };

  const tip = d3.select("#tip");
  function showTip(html, event) {
    tip.html(html).attr("hidden", null);
    const node = tip.node();
    const pad = 14;
    let x = event.clientX + pad, y = event.clientY + pad;
    const w = node.offsetWidth, h = node.offsetHeight;
    if (x + w > window.innerWidth - 8) x = event.clientX - w - pad;
    if (y + h > window.innerHeight - 8) y = event.clientY - h - pad;
    tip.style("left", Math.max(8, x) + "px").style("top", Math.max(8, y) + "px");
  }
  function hideTip() { tip.attr("hidden", true); }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ---------- data loading (CSV first, embedded bundle if opened from file://) ---------- */
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("Could not load " + src));
      document.head.appendChild(s);
    });
  }

  async function loadData() {
    let D;
    try {
      const [majors, sectors, ts, states, stateTs, crosswalk, meta, usTopo] = await Promise.all([
        d3.csv("../../data/processed/majors.csv", d3.autoType),
        d3.csv("../../data/processed/sector_latest.csv", d3.autoType),
        d3.csv("../../data/processed/sector_timeseries_weekly.csv", d3.autoType),
        d3.csv("../../data/processed/state_latest.csv", d3.autoType),
        d3.csv("../../data/processed/state_timeseries_weekly.csv", d3.autoType),
        d3.json("../../data/processed/major_sector_crosswalk.json"),
        d3.json("../../data/processed/meta.json"),
        d3.json("../../data/raw/us-states-10m.json")
      ]);
      D = { majors, sectors, ts, states, stateTs, crosswalk, meta, usTopo };
    } catch (err) {
      await loadScript("../../data/processed/data_bundle.js");
      const b = window.__CS171_DATA;
      D = { majors: b.majors, sectors: b.sectors, ts: b.timeseries, states: b.states, stateTs: b.state_timeseries, crosswalk: b.crosswalk, meta: b.meta, usTopo: b.us_topo };
    }
    D.ts.forEach(r => { if (!(r.date instanceof Date)) r.date = new Date(r.date + "T00:00:00Z"); });
    D.stateTs.forEach(r => { if (!(r.date instanceof Date)) r.date = new Date(r.date + "T00:00:00Z"); });
    D.states.forEach(s => { s.fips = String(s.fips).padStart(2, "0"); });  // autoType strips leading zeros
    D.sectors.forEach(r => { r.example_titles = r.example_titles || ""; });
    return D;
  }

  /* ---------- helpers on the data ---------- */
  function pearson(a, b) {
    const ma = d3.mean(a), mb = d3.mean(b);
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < a.length; i++) {
      num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2;
    }
    return num / Math.sqrt(da * db);
  }

  /* ---------- hero pictograms ---------- */
  function drawDots(sel, value, color, id) {
    const size = 380, cell = size / 10, r = cell * 0.36;
    sel.attr("viewBox", `0 0 ${size} ${size}`);
    const full = Math.floor(value), part = value - full;
    const defs = sel.append("defs");
    if (part > 0) {
      const gr = defs.append("linearGradient").attr("id", id);
      gr.append("stop").attr("offset", 0).attr("stop-color", color);
      gr.append("stop").attr("offset", part).attr("stop-color", color);
      gr.append("stop").attr("offset", part).attr("stop-color", "#dfe5ea");
      gr.append("stop").attr("offset", 1).attr("stop-color", "#dfe5ea");
    }
    sel.selectAll("circle").data(d3.range(100)).join("circle")
      .attr("cx", i => (i % 10) * cell + cell / 2)
      .attr("cy", i => Math.floor(i / 10) * cell + cell / 2)
      .attr("r", r)
      .attr("fill", i => i < full ? color : (i === full && part > 0 ? `url(#${id})` : "#dfe5ea"));
  }

  /* =====================================================================
   * VIEW 1 · Degree-fit explorer
   * ===================================================================== */
  function initFit(D, onChange) {
    const majors = D.majors;
    const byName = new Map(majors.map(d => [d.major, d]));
    const overall = D.meta.nyfed_overall;
    const XDEF = {
      under: { key: "underemployment_rate", dom: [0, 70], title: "Underemployment rate (%): share of employed recent graduates in jobs that typically do not require a degree", overall: overall.underemployment_rate },
      unemp: { key: "unemployment_rate", dom: [0, 9], title: "Unemployment rate (%): share of recent graduates in the labor force without a job", overall: overall.unemployment_rate }
    };

    const svg = d3.select("#fit-svg");
    const W = 900, H = 540, m = { t: 28, r: 30, b: 70, l: 78 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    svg.attr("viewBox", `0 0 ${W} ${H}`);
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);

    const x = d3.scaleLinear().domain(XDEF.under.dom).range([0, iw]);
    const y = d3.scaleLinear().domain([35000, 95000]).range([ih, 0]);

    const gridG = g.append("g").attr("class", "grid");
    gridG.call(d3.axisLeft(y).tickValues(d3.range(40000, 95001, 10000)).tickSize(-iw).tickFormat(""))
      .call(s => s.select(".domain").remove());
    const gridX = g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`);
    const xAxisG = g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`);
    g.append("g").attr("class", "axis")
      .call(d3.axisLeft(y).tickValues(d3.range(40000, 95001, 10000)).tickFormat(d => "$" + d / 1000 + "k"));
    g.append("text").attr("class", "axis-title").attr("transform", "rotate(-90)")
      .attr("x", -ih / 2).attr("y", -58).attr("text-anchor", "middle").text("Median early-career wage (full-time, bachelor’s only)");
    const xTitle = g.append("text").attr("class", "axis-title").attr("x", iw / 2).attr("y", ih + 48).attr("text-anchor", "middle");

    const refV = g.append("line").attr("class", "ref-line").attr("y1", 0).attr("y2", ih);
    const refVText = g.append("text").attr("class", "ref-text").attr("y", -8).attr("text-anchor", "middle");
    const refH = g.append("line").attr("class", "ref-line").attr("x1", 0).attr("x2", iw)
      .attr("y1", y(overall.wage_early_career)).attr("y2", y(overall.wage_early_career));
    g.append("text").attr("class", "ref-text").attr("x", iw).attr("y", y(overall.wage_early_career) - 6)
      .attr("text-anchor", "end").text(`All majors: ${money(overall.wage_early_career)}`);

    const ringG = g.append("g");
    const ptG = g.append("g");
    const lblG = g.append("g");

    const groups = D.meta.field_groups;
    const legend = d3.select("#fit-legend");
    legend.selectAll("button").data(groups).join("button")
      .attr("type", "button").attr("class", "chip").attr("aria-pressed", "false")
      .html(d => `<i style="background:${FIELD_COLORS[d]}"></i>${esc(d)}`)
      .on("click", (e, d) => { state.isolate = state.isolate === d ? null : d; render(false); });

    function ringMajors() {
      if (!state.pickedSectors.length) return new Set();
      const picked = new Set(state.pickedSectors);
      return new Set(majors.filter(d => (D.crosswalk[d.major] || []).some(s => picked.has(s))).map(d => d.major));
    }

    function tipHtml(d) {
      const links = (D.crosswalk[d.major] || []);
      return `<b>${esc(d.major)}</b><span>${esc(d.field_group)}</span>` +
        `<span>Underemployed: ${fmt1(d.underemployment_rate)}%</span>` +
        `<span>Unemployed: ${fmt1(d.unemployment_rate)}%</span>` +
        `<span>Early-career pay: ${money(d.wage_early_career)}</span>` +
        `<span>Mid-career pay: ${money(d.wage_mid_career)}</span>` +
        `<span>Have a graduate degree: ${fmt1(d.grad_degree_share)}%</span>` +
        `<span style="margin-top:4px">${state.majors.has(d.major) ? "Click to remove from shortlist" : "Click to add to shortlist"}</span>`;
    }

    function toggleMajor(name) {
      if (state.majors.has(name)) state.majors.delete(name);
      else if (state.majors.size >= MAX_MAJORS) { setCapMsg(`Your shortlist holds ${MAX_MAJORS} majors. Remove one to add ${name}.`); return; }
      else state.majors.add(name);
      setCapMsg("");
      onChange();
    }
    const cap = d3.select("#fit-reading").select(function () { return this.parentNode; }).append("p").attr("class", "note").attr("id", "cap-msg").attr("aria-live", "polite");
    function setCapMsg(t) { cap.text(t); d3.select("#shortlist-msg").text(t); }

    function render(animate) {
      const def = XDEF[state.xMode];
      x.domain(def.dom);
      const T = s => animate ? s.transition().duration(650) : s;

      T(xAxisG).call(d3.axisBottom(x).ticks(7).tickFormat(d => d + "%"));
      gridX.call(d3.axisBottom(x).ticks(7).tickSize(-ih).tickFormat("")).call(s => s.select(".domain").remove());
      xTitle.text(def.title);
      T(refV).attr("x1", x(def.overall)).attr("x2", x(def.overall));
      T(refVText).attr("x", x(def.overall));
      refVText.text(`All majors: ${fmt1(def.overall)}%`);

      const ringSet = ringMajors();
      const sel = state.majors;

      const pts = ptG.selectAll("circle.pt").data(majors, d => d.major).join(
        enter => enter.append("circle").attr("class", "pt")
          .attr("tabindex", 0).attr("role", "button")
          .attr("cx", d => x(d[def.key])).attr("cy", d => y(d.wage_early_career))
          .on("mousemove", (e, d) => showTip(tipHtml(d), e))
          .on("mouseleave", hideTip)
          .on("focus", (e, d) => { const b = e.target.getBoundingClientRect(); showTip(tipHtml(d), { clientX: b.right, clientY: b.top }); })
          .on("blur", hideTip)
          .on("click", (e, d) => toggleMajor(d.major))
          .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleMajor(d.major); } })
      );
      pts.attr("aria-pressed", d => sel.has(d.major))
        .attr("aria-label", d => `${d.major}, ${d.field_group}. Underemployed ${fmt1(d.underemployment_rate)} percent, unemployed ${fmt1(d.unemployment_rate)} percent, early-career pay ${money(d.wage_early_career)}.`)
        .attr("fill", d => FIELD_COLORS[d.field_group])
        .attr("stroke", d => sel.has(d.major) ? "#111" : "#fff")
        .attr("stroke-width", d => sel.has(d.major) ? 2.5 : 1.2)
        .style("opacity", d => state.isolate && d.field_group !== state.isolate ? 0.13 : 0.9)
        .style("pointer-events", d => state.isolate && d.field_group !== state.isolate ? "none" : null);
      T(pts).attr("cx", d => x(d[def.key])).attr("cy", d => y(d.wage_early_career))
        .attr("r", d => sel.has(d.major) ? 8 : 6);
      pts.filter(d => sel.has(d.major)).raise();

      // rings: majors linked to sectors the user picked in the postings view
      ringG.selectAll("circle").data(majors.filter(d => ringSet.has(d.major)), d => d.major).join("circle")
        .attr("fill", "none").attr("stroke", "#24648a").attr("stroke-width", 2).attr("stroke-dasharray", "3 2")
        .attr("r", 12).style("pointer-events", "none")
        .style("opacity", d => state.isolate && d.field_group !== state.isolate ? 0.13 : 1)
        .transition().duration(animate ? 650 : 0)
        .attr("cx", d => x(d[def.key])).attr("cy", d => y(d.wage_early_career));

      // labels: the extremes on the current axis, plus anything shortlisted
      const sorted = [...majors].sort((a, b) => d3.descending(a[def.key], b[def.key]));
      const names = new Set([sorted[0].major, sorted[1].major, sorted[sorted.length - 1].major, sorted[sorted.length - 2].major, ...sel]);
      const lab = majors.filter(d => names.has(d.major) && !(state.isolate && d.field_group !== state.isolate));
      const pos = lab.map(d => ({ d, px: x(d[def.key]), py: y(d.wage_early_career) })).sort((a, b) => a.py - b.py);
      for (let i = 1; i < pos.length; i++) {
        const p = pos[i], q = pos[i - 1];
        if (Math.abs(p.px - q.px) < 150 && p.py - q.py < 14) p.ly = (q.ly ?? q.py) + 14;
      }
      lblG.selectAll("text").data(pos, p => p.d.major).join("text")
        .attr("class", "pt-label")
        .text(p => p.d.major)
        .attr("text-anchor", p => p.px > iw - 150 ? "end" : "start")
        .transition().duration(animate ? 650 : 0)
        .attr("x", p => p.px + (p.px > iw - 150 ? -12 : 12))
        .attr("y", p => (p.ly ?? p.py) + 4);

      legend.selectAll("button")
        .classed("is-on", d => state.isolate === d)
        .classed("is-dim", d => state.isolate && state.isolate !== d)
        .attr("aria-pressed", d => String(state.isolate === d));

      d3.selectAll("#fit .seg-btn").classed("is-on", function () { return this.dataset.x === state.xMode; })
        .attr("aria-pressed", function () { return String(this.dataset.x === state.xMode); });

      // reading under the chart
      const rUnder = pearson(majors.map(d => d.wage_early_career), majors.map(d => d.underemployment_rate));
      const rUnemp = pearson(majors.map(d => d.wage_early_career), majors.map(d => d.unemployment_rate));
      const ce = byName.get("Computer Engineering"), cs = byName.get("Computer Science");
      d3.select("#fit-reading").text(state.xMode === "under"
        ? `Higher pay tends to come with better degree fit: across the ${majors.length} majors, early-career wages and underemployment move in opposite directions (correlation ${rUnder.toFixed(2).replace("-", "−")}).`
        : `On unemployment, that relationship largely disappears (correlation ${rUnemp.toFixed(2)}). Computer engineering (${fmt1(ce.unemployment_rate)}%) and computer science (${fmt1(cs.unemployment_rate)}%) pay well yet sit above the ${fmt1(overall.unemployment_rate)}% all-major average.`);
    }

    // controls
    d3.selectAll("#fit .seg-btn").on("click", function () { state.xMode = this.dataset.x; render(true); });
    const select = d3.select("#major-select");
    select.selectAll("option.m").data([...majors].sort((a, b) => d3.ascending(a.major, b.major)).map(d => d.major))
      .join("option").attr("class", "m").attr("value", d => d).text(d => d);
    select.on("change", function () {
      const v = this.value; this.value = "";
      if (v && !state.majors.has(v)) toggleMajor(v);
    });
    // the same picker, inside the shortlist, so a comparison can grow without scrolling back up
    const select2 = d3.select("#shortlist-select");
    select2.selectAll("option.m").data([...majors].sort((a, b) => d3.ascending(a.major, b.major)).map(d => d.major))
      .join("option").attr("class", "m").attr("value", d => d).text(d => d);
    select2.on("change", function () {
      const v = this.value; this.value = "";
      if (v && !state.majors.has(v)) toggleMajor(v);
    });

    // lead paragraph (computed from the data so the text can never drift from the chart)
    const n = byName.get("Nursing"), cj = byName.get("Criminal Justice");
    d3.select("#fit-lead").text(
      `Among criminal-justice graduates, ${fmt1(cj.underemployment_rate)}% work in jobs that do not require a degree; among nursing graduates, ${fmt1(n.underemployment_rate)}% do — a gap of ${fmt1(cj.underemployment_rate - n.underemployment_rate)} percentage points. The all-major average, ${fmt1(overall.underemployment_rate)}%, sits between them and conceals that range.`);

    return { render, byName, toggleMajor };
  }

  /* =====================================================================
   * VIEW 2 · Postings explorer (bars + lines)
   * ===================================================================== */
  function initDemand(D, onChange) {
    const sectors = D.sectors.filter(d => d.sector !== AGG).sort((a, b) => d3.descending(a.change_vs_feb2020_pct, b.change_vs_feb2020_pct));
    const agg = D.sectors.find(d => d.sector === AGG);
    const bySector = new Map(D.sectors.map(d => [d.sector, d]));
    const series = d3.group(D.ts, d => d.sector);
    series.forEach(arr => arr.sort((a, b) => d3.ascending(a.date, b.date)));
    const colorMap = new Map();
    const colorOf = s => colorMap.get(s);
    function syncColors(names) {
      [...colorMap.keys()].forEach(k => { if (!names.includes(k)) colorMap.delete(k); });
      names.forEach(n => {
        if (!colorMap.has(n)) {
          const used = new Set(colorMap.values());
          colorMap.set(n, LINE_COLORS.find(c => !used.has(c)) || LINE_COLORS[0]);
        }
      });
    }

    const sectorToMajors = new Map();
    Object.entries(D.crosswalk).forEach(([mj, ss]) => ss.forEach(s => {
      if (!sectorToMajors.has(s)) sectorToMajors.set(s, []);
      sectorToMajors.get(s).push(mj);
    }));

    const UP = "#14808c", DOWN = "#a8502b", NEUTRAL = "#9fb0bd";
    const topSec = sectors[0], botSec = sectors[sectors.length - 1];
    const upN = sectors.filter(d => d.change_vs_feb2020_pct > 0).length;
    const downN = sectors.length - upN;

    // how far through the annotation the reader has scrolled
    let stage = 3;          // 0 plain · 1 up/down split · 2 benchmark · 3 spotlight extremes

    function sectorTip(d) {
      const links = sectorToMajors.get(d.sector) || [];
      return `<b>${esc(d.sector)}</b>` +
        `<span>Index now: ${fmt1(d.index_latest)} (${signed1(d.change_vs_feb2020_pct)}% vs Feb 2020)</span>` +
        `<span>Past year: ${signed1(d.change_past_year_pct)}%</span>` +
        (d.example_titles ? `<span>Example titles: ${esc(d.example_titles)}</span>` : "") +
        (links.length ? `<span>Linked majors: ${esc(links.slice(0, 6).join(", "))}${links.length > 6 ? "…" : ""}</span>` : "") +
        `<span style="margin-top:4px">${state.pickedSectors.includes(d.sector) ? "Click to stop following" : "Click to follow over time"}</span>`;
    }
    function togglePick(s) {
      const i = state.pickedSectors.indexOf(s);
      if (i >= 0) state.pickedSectors.splice(i, 1); else state.pickedSectors.push(s);
      onChange();
    }

    /* distribution (beeswarm) */
    const ssvg = d3.select("#swarm-svg");
    const SW = 580, SH = 440, sm = { t: 56, r: 30, b: 48, l: 30 };
    const siw = SW - sm.l - sm.r, sih = SH - sm.t - sm.b;
    ssvg.attr("viewBox", `0 0 ${SW} ${SH}`);
    const sg = ssvg.append("g").attr("transform", `translate(${sm.l},${sm.t})`);
    const sx = d3.scaleLinear()
      .domain([Math.floor((d3.min(sectors, d => d.change_vs_feb2020_pct) - 6) / 10) * 10,
               Math.ceil((d3.max(sectors, d => d.change_vs_feb2020_pct) + 6) / 10) * 10])
      .range([0, siw]);
    sg.append("g").attr("class", "grid").attr("transform", `translate(0,${sih})`)
      .call(d3.axisBottom(sx).ticks(7).tickSize(-sih).tickFormat("")).call(s => s.select(".domain").remove());
    sg.append("g").attr("class", "axis").attr("transform", `translate(0,${sih})`)
      .call(d3.axisBottom(sx).ticks(7).tickFormat(d => (d > 0 ? "+" : d < 0 ? "−" : "") + Math.abs(d) + "%"));
    sg.append("text").attr("class", "axis-title").attr("x", siw / 2).attr("y", sih + 40).attr("text-anchor", "middle")
      .text("Change in postings since February 2020");
    const zeroLine = sg.append("line").attr("class", "zero-line").attr("x1", sx(0)).attr("x2", sx(0)).attr("y1", -6).attr("y2", sih).attr("stroke", "#46525e");
    const benchG = sg.append("g");
    benchG.append("line").attr("class", "ref-line").attr("x1", sx(agg.change_vs_feb2020_pct)).attr("x2", sx(agg.change_vs_feb2020_pct)).attr("y1", -6).attr("y2", sih);
    benchG.append("text").attr("class", "ref-text").attr("x", sx(agg.change_vs_feb2020_pct)).attr("y", -14).attr("text-anchor", "middle")
      .text(`All U.S. ${signed1(agg.change_vs_feb2020_pct)}%`);
    const dnLbl = sg.append("text").attr("class", "swarm-count down").attr("x", 0).attr("y", -32).attr("text-anchor", "start");
    const upLbl = sg.append("text").attr("class", "swarm-count up").attr("x", siw).attr("y", -32).attr("text-anchor", "end");

    // settle dot positions once with a short synchronous force run, then read x/y
    const R = 6;
    const nodes = sectors.map(d => ({ sec: d, x0: sx(d.change_vs_feb2020_pct) }));
    const sim = d3.forceSimulation(nodes)
      .force("x", d3.forceX(d => d.x0).strength(1))
      .force("y", d3.forceY(sih / 2).strength(0.045))
      .force("collide", d3.forceCollide(R + 1.1))
      .stop();
    for (let i = 0; i < 220; i++) sim.tick();
    nodes.forEach(n => { n.y = Math.max(R, Math.min(sih - R, n.y)); });

    const dotG = sg.append("g");
    const spotG = sg.append("g");
    const dots = dotG.selectAll("circle").data(nodes, d => d.sec.sector).join("circle")
      .attr("cx", d => d.x).attr("cy", d => d.y).attr("r", R)
      .attr("tabindex", 0).attr("role", "button").style("cursor", "pointer")
      .attr("aria-label", d => `${d.sec.sector}, ${signed1(d.sec.change_vs_feb2020_pct)} percent since February 2020`)
      .on("mousemove", (e, d) => showTip(sectorTip(d.sec), e)).on("mouseleave", hideTip)
      .on("focus", (e, d) => { const b = e.target.getBoundingClientRect(); showTip(sectorTip(d.sec), { clientX: b.right, clientY: b.top }); })
      .on("blur", hideTip)
      .on("click", (e, d) => togglePick(d.sec.sector))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); togglePick(d.sec.sector); } });

    function renderSwarm() {
      const spotlight = stage >= 3;
      const isSpot = d => d.sec === topSec || d.sec === botSec;
      dots.attr("fill", d => stage < 1 ? NEUTRAL : (d.sec.change_vs_feb2020_pct >= 0 ? UP : DOWN))
        .attr("stroke", d => state.pickedSectors.includes(d.sec.sector) ? "#111" : "#fff")
        .attr("stroke-width", d => state.pickedSectors.includes(d.sec.sector) ? 2.2 : 1)
        .attr("r", d => spotlight && isSpot(d) ? 9 : R)
        .style("opacity", d => spotlight && !isSpot(d) && !state.pickedSectors.includes(d.sec.sector) ? 0.22 : 0.9);
      zeroLine.style("opacity", stage >= 1 ? 1 : 0.25);
      benchG.style("opacity", stage >= 2 ? 1 : 0);
      dnLbl.style("opacity", stage >= 1 ? 1 : 0).text(`← ${downN} with fewer`);
      upLbl.style("opacity", stage >= 1 ? 1 : 0).text(`${upN} with more →`);
      const spot = spotlight ? [topSec, botSec] : [];
      spotG.selectAll("text").data(spot, d => d.sector).join("text").attr("class", "spot-label")
        .attr("x", d => nodes.find(n => n.sec === d).x)
        .attr("y", d => nodes.find(n => n.sec === d).y - 14)
        .attr("text-anchor", d => d === topSec ? "end" : "start")
        .text(d => `${shorten(d.sector)} ${signed0(d.change_vs_feb2020_pct)}%`);
    }

    /* lines */
    const lsvg = d3.select("#line-svg");
    const LW = 520, LH = 430, lm = { t: 26, r: 138, b: 34, l: 42 };
    const liw = LW - lm.l - lm.r, lih = LH - lm.t - lm.b;
    lsvg.attr("viewBox", `0 0 ${LW} ${LH}`);
    const lg = lsvg.append("g").attr("transform", `translate(${lm.l},${lm.t})`);
    const lx = d3.scaleUtc().domain(d3.extent(series.get(AGG), d => d.date)).range([0, liw]);
    const ly = d3.scaleLinear().range([lih, 0]);
    const lgrid = lg.append("g").attr("class", "grid");
    const lxAxis = lg.append("g").attr("class", "axis").attr("transform", `translate(0,${lih})`)
      .call(d3.axisBottom(lx).ticks(d3.utcYear.every(1)).tickFormat(d3.utcFormat("%Y")));
    const lyAxis = lg.append("g").attr("class", "axis");
    const base = lg.append("line").attr("class", "ref-line").attr("x1", 0).attr("x2", liw);
    lg.append("text").attr("class", "ref-text").attr("x", 4).attr("text-anchor", "start").attr("id", "base-lbl").text("Feb 2020 = 100");
    const linesG = lg.append("g");
    const lblG = lg.append("g");
    const annG = lg.append("g");
    const line = d3.line().x(d => lx(d.date)).y(d => ly(d.postings_index));

    function activeLines() {
      const linked = state.includeLinked
        ? [...new Set([...state.majors].flatMap(mj => D.crosswalk[mj] || []))]
        : [];
      const all = [...new Set([...state.pickedSectors, ...linked])];
      return { names: all.slice(0, MAX_LINES), overflow: Math.max(0, all.length - MAX_LINES), linked: new Set(linked) };
    }

    function renderLines() {
      const { names, overflow } = activeLines();
      syncColors(names);
      const shown = [AGG, ...names];
      const allVals = shown.flatMap(s => series.get(s).map(d => d.postings_index));
      const lo = Math.min(...allVals, 100), hi = Math.max(...allVals, 100);
      ly.domain([Math.max(0, Math.floor((lo - 8) / 20) * 20), Math.ceil((hi + 8) / 20) * 20]);
      const ticks = ly.ticks(6);
      lgrid.call(d3.axisLeft(ly).tickValues(ticks).tickSize(-liw).tickFormat("")).call(s => s.select(".domain").remove());
      lyAxis.call(d3.axisLeft(ly).tickValues(ticks));
      base.attr("y1", ly(100)).attr("y2", ly(100));
      lg.select("#base-lbl").attr("y", ly(100) - 5);

      const data = shown.map(s => ({ sector: s, values: series.get(s) }));
      linesG.selectAll("path").data(data, d => d.sector).join(
        enter => enter.append("path").attr("fill", "none").attr("stroke-linejoin", "round").attr("stroke-linecap", "round")
      ).attr("stroke", d => d.sector === AGG ? AGG_COLOR : colorOf(d.sector))
        .attr("stroke-width", d => d.sector === AGG ? 2.4 : 2)
        .attr("stroke-dasharray", d => d.sector === AGG ? "5 3" : null)
        .attr("d", d => line(d.values));

      // end labels with simple collision avoidance
      const ends = data.map(d => {
        const last = d.values[d.values.length - 1];
        return { sector: d.sector, v: last.postings_index, y: ly(last.postings_index) };
      }).sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
      lblG.selectAll("text").data(ends, d => d.sector).join("text").attr("class", "line-label")
        .attr("x", liw + 6).attr("y", d => d.y + 4)
        .attr("fill", d => d.sector === AGG ? "#55616e" : colorOf(d.sector))
        .style("fill", d => d.sector === AGG ? "#55616e" : colorOf(d.sector))
        .text(d => `${d.sector === AGG ? "All U.S." : shorten(d.sector)} ${fmt0(d.v)}`);

      // annotate the all-postings peak and low
      const av = series.get(AGG);
      const pk = d3.greatest(av, d => d.postings_index), lw = d3.least(av, d => d.postings_index);
      const notes = [{ d: pk, t: `${dateFmt(pk.date)} peak: ${fmt0(pk.postings_index)}`, dy: -9, anchor: "middle" },
                     { d: lw, t: `${dateFmt(lw.date)} low: ${fmt0(lw.postings_index)}`, dy: 17, anchor: "start" }];
      const a = annG.selectAll("g").data(notes, d => d.t).join(enter => { const e = enter.append("g"); e.append("circle").attr("r", 3.5).attr("fill", AGG_COLOR); e.append("text").attr("class", "ref-text"); return e; });
      a.attr("transform", d => `translate(${lx(d.d.date)},${ly(d.d.postings_index)})`);
      a.select("text").attr("y", d => d.dy).attr("text-anchor", d => d.anchor).attr("dx", d => d.anchor === "start" ? 6 : 0).text(d => d.t);

      d3.select("#line-note").text(
        names.length === 0 ? "Click a dot in the distribution, or shortlist a major, to add occupation sectors here." :
        overflow ? `Showing the first ${MAX_LINES} sectors; ${overflow} more not shown. Click a dot to remove one.` : "");
      return { names };
    }
    function shorten(s) {
      const alias = { "IT Infrastructure, Operations & Support": "IT Infra & Support", "Personal Care & Home Health": "Home Health",
        "Scientific Research & Development": "Scientific R&D", "Production & Manufacturing": "Manufacturing", "Community & Social Service": "Community Service",
        "Installation & Maintenance": "Install & Maint.", "Food Preparation & Service": "Food Service", "Education & Instruction": "Education" };
      return alias[s] || (s.length > 20 ? s.slice(0, 19) + "…" : s);
    }

    function render() {
      renderSwarm();
      renderLines();
    }

    /* which layer is shown is driven entirely by scroll position */
    function setView(v) {
      d3.select("#dist-layer").attr("hidden", v === "dist" ? null : true);
      d3.select("#time-layer").attr("hidden", v === "time" ? null : true);
    }

    // scroll steps 0-3 walk the distribution; 4-5 switch to the trajectories
    function step(n) {
      if (n <= 3) { stage = n; setView("dist"); }
      else { stage = 3; setView("time"); }
      if (n === 4 && !state.pickedSectors.length) state.pickedSectors = [topSec.sector, botSec.sector];
      render();
    }

    // linked sectors always appear in the over-time view (the old opt-in checkbox was removed)
    d3.select("#clear-sectors").on("click", () => { state.pickedSectors = []; onChange(); });

    /* computed copy — text is derived from the data so it can never drift from the chart */
    d3.select("#demand-lead").text(
      `Compared with February 2020, ${upN} of ${sectors.length} occupation sectors have more postings on Indeed and ${downN} have fewer. ${topSec.sector} is highest (${signed0(topSec.change_vs_feb2020_pct)}%) and ${botSec.sector} is lowest (${signed0(botSec.change_vs_feb2020_pct)}%). All U.S. postings are ${signed1(agg.change_vs_feb2020_pct)}%.`);
    d3.select("#step-split").text(
      `${upN} of the ${sectors.length} sectors are posting more jobs than before the pandemic; ${downN} are posting fewer — a near-even split that averages away who gained and who lost.`);
    d3.select("#step-bench").text(
      `Taken together, postings are up just ${signed1(agg.change_vs_feb2020_pct)}% — the dashed line. But that national figure is close to a fiction: almost no sector actually sits near it.`);
    d3.select("#step-extremes").text(
      `At the extremes the split is stark. ${topSec.sector} has posted ${fmt0(topSec.change_vs_feb2020_pct)}% more jobs than before the pandemic; ${botSec.sector}, ${fmt0(Math.abs(botSec.change_vs_feb2020_pct))}% fewer — ${fmt0(topSec.change_vs_feb2020_pct - botSec.change_vs_feb2020_pct)} points apart, within the same economy.`);

    return { render, step, bySector, colorOf };
  }

  /* =====================================================================
   * VIEW 3 · Shortlist (degree-to-demand)
   * ===================================================================== */
  function initShortlist(D, fit, demand) {
    const overall = D.meta.nyfed_overall;
    const cards = d3.select("#shortlist-cards");

    // per-metric scales so every bar is comparable within its column
    const maxUnder = d3.max(D.majors, m => Math.abs(m.underemployment_rate - overall.underemployment_rate)) || 1;
    const maxUnemp = d3.max(D.majors, m => Math.abs(m.unemployment_rate - overall.unemployment_rate)) || 1;
    const maxWage = d3.max(D.majors, m => Math.abs(m.wage_early_career - overall.wage_early_career)) || 1;
    const maxSecChg = d3.max(D.sectors.filter(s => s.sector !== AGG), s => Math.abs(s.change_vs_feb2020_pct)) || 1;

    // a centred deviation bar: good values grow right (teal), bad grow left (rust)
    function devBar(value, max, good) {
      const pct = Math.min(1, Math.abs(value) / max) * 50;
      const side = good ? `left:50%` : `right:50%`;
      return `<span class="dbar"><span class="dbar-fill ${good ? "good" : "bad"}" style="${side};width:${pct}%"></span></span>`;
    }

    function stat(label, valueStr, delta, max, lowerIsBetter) {
      const good = lowerIsBetter ? delta <= 0 : delta >= 0;
      const dtxt = max === maxWage
        ? `${delta >= 0 ? "+" : "−"}${money(Math.abs(delta))} vs avg`
        : `${signed1(delta)} pts vs avg`;
      return `<div class="sl-stat">` +
        `<div class="sl-stat-top"><span class="sl-k">${label}</span><span class="sl-val">${valueStr}</span></div>` +
        devBar(delta, max, good) +
        `<span class="delta ${good ? "good" : "bad"}">${dtxt}</span></div>`;
    }

    function cardHtml(d) {
      const links = D.crosswalk[d.major] || [];
      const secs = links.length
        ? links.map(s => {
            const r = demand.bySector.get(s);
            const up = r.change_vs_feb2020_pct >= 0;
            return `<li class="sec"><span class="sec-name">${esc(s)}</span>` +
              devBar(r.change_vs_feb2020_pct, maxSecChg, up) +
              `<span class="sec-val ${up ? "good" : "bad"}">${signed0(r.change_vs_feb2020_pct)}%<small> · ${signed0(r.change_past_year_pct)}% yr</small></span></li>`;
          }).join("")
        : `<li class="sec none">No close occupation sector in Indeed’s list.</li>`;
      return `<header class="sl-head">` +
        `<div class="sl-id"><h4 class="sl-major">${esc(d.major)}</h4>` +
        `<span class="sl-field"><i style="background:${FIELD_COLORS[d.field_group]}"></i>${esc(d.field_group)}</span></div>` +
        `<button type="button" class="rm" data-major="${esc(d.major)}" aria-label="Remove ${esc(d.major)} from shortlist">Remove</button></header>` +
        `<div class="sl-stats">` +
        stat("Underemployed", fmt1(d.underemployment_rate) + "%", d.underemployment_rate - overall.underemployment_rate, maxUnder, true) +
        stat("Unemployed", fmt1(d.unemployment_rate) + "%", d.unemployment_rate - overall.unemployment_rate, maxUnemp, true) +
        stat("Early pay", money(d.wage_early_career), d.wage_early_career - overall.wage_early_career, maxWage, false) +
        `</div>` +
        `<div class="sl-sectors"><h5>Linked occupation sectors <span class="sl-sub">vs Feb 2020 · past year</span></h5><ul>${secs}</ul></div>`;
    }

    function render() {
      const list = [...state.majors].map(n => fit.byName.get(n)).filter(Boolean);
      d3.select("#shortlist-empty").attr("hidden", list.length ? true : null);
      // majors already on the shortlist are marked and can't be picked twice
      d3.selectAll("#shortlist-select option.m, #major-select option.m")
        .property("disabled", d => state.majors.has(d))
        .text(d => state.majors.has(d) ? d + " (added)" : d);
      cards.style("display", list.length ? null : "none");
      const sel = cards.selectAll("article.sl-card").data(list, d => d.major).join("article").attr("class", "sl-card");
      sel.html(cardHtml);
      sel.selectAll("button.rm").on("click", function () { state.majors.delete(this.dataset.major); updateAll(); });
    }
    d3.select("#clear-majors").on("click", () => { state.majors.clear(); updateAll(); });
    return { render };
  }

  /* =====================================================================
   * VIEW 4 · State map (choropleth + date slider + linked trend chart)
   * ===================================================================== */
  function initMap(D) {
    const svg = d3.select("#map-svg");
    if (!D.usTopo || typeof topojson === "undefined") {
      d3.select("#map-lead").text("The map needs the U.S. shapes file, which the browser could not load from disk. Open this folder with a local web server (python3 -m http.server) and reload.");
      return;
    }

    const statesFC = topojson.feature(D.usTopo, D.usTopo.objects.states);
    const outline = topojson.mesh(D.usTopo, D.usTopo.objects.states, (a, b) => a === b);
    const byFips = new Map(D.states.map(d => [d.fips, d]));
    const byAbbr = new Map(D.states.map(d => [d.abbr, d]));

    // one shared weekly date axis; per-state index values aligned to it
    const dates = [...new Set(D.stateTs.map(d => +d.date))].sort((a, b) => a - b).map(t => new Date(t));
    const posOf = new Map(dates.map((d, i) => [+d, i]));
    const seriesByAbbr = new Map();
    D.stateTs.forEach(r => {
      if (!seriesByAbbr.has(r.abbr)) seriesByAbbr.set(r.abbr, new Array(dates.length));
      seriesByAbbr.get(r.abbr)[posOf.get(+r.date)] = r.postings_index;
    });
    // national benchmark reuses the sector series "All US postings" on the same dates
    const natByDate = new Map(D.ts.filter(d => d.sector === AGG).map(r => [+r.date, r.postings_index]));
    const national = dates.map(d => natByDate.get(+d));

    // fixed, symmetric diverging scale across every date and state
    const M = Math.ceil(d3.max(D.stateTs, d => Math.abs(d.postings_index - 100)) / 10) * 10;
    function color(change) {
      if (change == null || isNaN(change)) return "#e9eef2";
      const t = Math.min(1, Math.abs(change) / M);
      return change >= 0 ? d3.interpolateRgb("#eef3f2", "#14808c")(t) : d3.interpolateRgb("#f4ece9", "#a8502b")(t);
    }
    const valueAt = (abbr, i) => { const s = seriesByAbbr.get(abbr); return s ? s[i] : null; };

    let di = dates.length - 1;      // slider position
    const selected = [];            // ordered abbrs
    const colorMap = new Map();
    function assignColors() {
      [...colorMap.keys()].forEach(k => { if (!selected.includes(k)) colorMap.delete(k); });
      selected.forEach(a => { if (!colorMap.has(a)) { const used = new Set(colorMap.values()); colorMap.set(a, LINE_COLORS.find(c => !used.has(c)) || LINE_COLORS[0]); } });
    }

    /* --- choropleth --- */
    const MW = 960, MH = 600;
    svg.attr("viewBox", `0 0 ${MW} ${MH}`);
    const proj = d3.geoAlbersUsa().fitSize([MW, MH], statesFC);
    const path = d3.geoPath(proj);
    function stateTip(f) {
      const s = byFips.get(f.id); if (!s) return "";
      const idx = valueAt(s.abbr, di), chg = idx != null ? idx - 100 : null;
      return `<b>${esc(s.name)}</b>` +
        `<span>Postings index: ${idx != null ? fmt1(idx) : "—"} (Feb 2020 = 100)</span>` +
        `<span>${chg != null ? signed1(chg) + "% vs Feb 2020" : ""}</span>` +
        `<span>As of ${dateFmt(dates[di])}</span>` +
        `<span style="margin-top:4px">${selected.includes(s.abbr) ? "Click to remove" : "Click to pin its trend"}</span>`;
    }
    const paths = svg.append("g").selectAll("path").data(statesFC.features, d => d.id).join("path")
      .attr("class", "state").attr("d", path).style("cursor", "pointer")
      .on("mousemove", (e, f) => showTip(stateTip(f), e))
      .on("mouseenter", function () { d3.select(this).raise().classed("hover", true); })
      .on("mouseleave", function () { hideTip(); d3.select(this).classed("hover", false); })
      .on("click", (e, f) => { const s = byFips.get(f.id); if (s) toggleState(s.abbr); });
    svg.append("path").attr("d", path(outline)).attr("class", "state-outline").style("pointer-events", "none");

    function renderMap() {
      paths.attr("fill", f => { const s = byFips.get(f.id); return color(s ? (() => { const v = valueAt(s.abbr, di); return v != null ? v - 100 : null; })() : null); })
        .classed("sel", f => { const s = byFips.get(f.id); return s && selected.includes(s.abbr); });
    }

    /* --- legend --- */
    d3.select("#map-legend").html(
      `<div class="leg-scale" style="background:linear-gradient(to right, #a8502b 0%, #eef0ef 50%, #14808c 100%)"></div>` +
      `<div class="leg-labels"><span>${signed0(-M)}%</span><span>no change</span><span>+${M}%</span></div>`);

    /* --- linked trend chart --- */
    const tsvg = d3.select("#trend-svg");
    const TW = 460, TH = 300, tm = { t: 14, r: 92, b: 26, l: 40 };
    const tiw = TW - tm.l - tm.r, tih = TH - tm.t - tm.b;
    tsvg.attr("viewBox", `0 0 ${TW} ${TH}`);
    const tg = tsvg.append("g").attr("transform", `translate(${tm.l},${tm.t})`);
    const tx = d3.scaleUtc().domain(d3.extent(dates)).range([0, tiw]);
    const ty = d3.scaleLinear().range([tih, 0]);
    const tgrid = tg.append("g").attr("class", "grid");
    tg.append("g").attr("class", "axis").attr("transform", `translate(0,${tih})`)
      .call(d3.axisBottom(tx).ticks(d3.utcYear.every(1)).tickFormat(d3.utcFormat("%Y")));
    const tyAxis = tg.append("g").attr("class", "axis");
    const tbase = tg.append("line").attr("class", "ref-line").attr("x1", 0).attr("x2", tiw);
    const marker = tg.append("line").attr("class", "date-marker").attr("y1", 0).attr("y2", tih);
    const tlines = tg.append("g"), tlabels = tg.append("g"), natG = tg.append("g");
    const tline = d3.line().defined(d => d.v != null).x((d, i) => tx(dates[i])).y(d => ty(d.v));
    natG.append("path").attr("class", "nat-line");

    function renderTrend() {
      const has = selected.length > 0;
      d3.select("#trend-wrap").attr("hidden", has ? null : true);
      d3.select("#map-empty").attr("hidden", has ? true : null);
      if (!has) return;
      const seqs = selected.map(a => seriesByAbbr.get(a).map(v => ({ v })));
      const all = [...national, ...seqs.flat().map(d => d.v)].filter(v => v != null);
      ty.domain([Math.floor((d3.min(all) - 6) / 10) * 10, Math.ceil((d3.max(all) + 6) / 10) * 10]);
      const ticks = ty.ticks(6);
      tgrid.call(d3.axisLeft(ty).tickValues(ticks).tickSize(-tiw).tickFormat("")).call(s => s.select(".domain").remove());
      tyAxis.call(d3.axisLeft(ty).tickValues(ticks));
      tbase.attr("y1", ty(100)).attr("y2", ty(100));
      marker.attr("x1", tx(dates[di])).attr("x2", tx(dates[di]));

      natG.select(".nat-line").attr("d", tline(national.map(v => ({ v }))));
      tlines.selectAll("path").data(selected, a => a).join(
        enter => enter.append("path").attr("class", "trend-line").attr("fill", "none")
      ).attr("stroke", a => colorMap.get(a)).attr("d", a => tline(seriesByAbbr.get(a).map(v => ({ v }))));

      const ends = selected.map(a => ({ a, y: ty(valueAt(a, dates.length - 1)) })).sort((x, y) => x.y - y.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
      tlabels.selectAll("text").data(ends, d => d.a).join("text").attr("class", "trend-end")
        .attr("x", tiw + 5).attr("y", d => d.y + 4).attr("fill", d => colorMap.get(d.a)).text(d => d.a);
    }

    function renderLegendList() {
      const items = selected.length
        ? [{ k: "nat", name: "National benchmark", c: AGG_COLOR, chg: national[di] - 100 },
           ...selected.map(a => ({ k: a, name: byAbbr.get(a).name, c: colorMap.get(a), chg: (valueAt(a, di) ?? 100) - 100 }))]
        : [];
      d3.select("#trend-legend").selectAll("li").data(items, d => d.k).join("li")
        .attr("class", d => d.k === "nat" ? "nat" : null)
        .html(d => `<span class="dot" style="background:${d.c}"></span><span class="nm">${esc(d.name)}</span><span class="vv">${signed1(d.chg)}%</span>`);
    }

    function renderAll() { renderMap(); renderTrend(); renderLegendList(); updateSlider(); }

    function toggleState(abbr) {
      const i = selected.indexOf(abbr);
      if (i >= 0) selected.splice(i, 1); else selected.push(abbr);
      assignColors();
      renderAll();
    }

    /* --- controls --- */
    const sel = d3.select("#state-select");
    sel.selectAll("option.s").data([...D.states].sort((a, b) => d3.ascending(a.name, b.name)))
      .join("option").attr("class", "s").attr("value", d => d.abbr).text(d => d.name);
    sel.on("change", function () { const v = this.value; this.value = ""; if (v) toggleState(v); });
    d3.select("#clear-states").on("click", () => { selected.length = 0; assignColors(); renderAll(); });

    const slider = d3.select("#date-slider").attr("max", dates.length - 1).attr("value", di);
    function updateSlider() {
      slider.property("value", di);
      d3.select("#date-label").text(dateFmt(dates[di]));
    }
    slider.on("input", function () { di = +this.value; renderMap(); renderLegendList(); marker.attr("x1", tx(dates[di])).attr("x2", tx(dates[di])); d3.select("#date-label").text(dateFmt(dates[di])); });

    // lead copy, computed from the data
    const ranked = [...D.states].sort((a, b) => d3.descending(a.change_vs_feb2020_pct, b.change_vs_feb2020_pct));
    const nat = ranked.length ? national[dates.length - 1] - 100 : 0;
    d3.select("#map-lead").text(
      `Postings have recovered unevenly across the country. ${ranked[0].name} leads at ${signed0(ranked[0].change_vs_feb2020_pct)}% against February 2020, while ${ranked[ranked.length - 1].name} trails at ${signed0(ranked[ranked.length - 1].change_vs_feb2020_pct)}%; nationally, postings are ${signed1(nat)}%. Select states to compare their trajectories over time.`);

    renderAll();
  }

  /* ---------- chapter controller ---------- */
  // One chapter at a time, in order. Previous / Next buttons drive the chart; the last
  // chapter hands the reader on to the state map. (Scroll-driven progression is deferred.)
  function initScrolly(sceneEl, onStep) {
    if (!sceneEl) return;
    const steps = [...sceneEl.querySelectorAll('.step')];
    const prev = document.getElementById('chap-prev'), next = document.getElementById('chap-next');
    const count = document.getElementById('chap-count');
    if (!prev || !next || !count || !steps.length) return;
    const last = steps.length - 1;
    let cur = 0;
    function activate(n) {
      cur = Math.max(0, Math.min(last, n));
      steps.forEach((s, i) => { s.hidden = i !== cur; s.classList.toggle('is-active', i === cur); });
      count.textContent = `Chapter ${cur + 1} of ${steps.length} · ${steps[cur].querySelector('.step-kicker').textContent}`;
      prev.disabled = cur === 0;
      next.textContent = cur === last ? 'On to the map ↓' : 'Next →';
      onStep(cur);
    }
    prev.addEventListener('click', () => activate(cur - 1));
    next.addEventListener('click', () => {
      if (cur < last) activate(cur + 1);
      else document.getElementById('map').scrollIntoView({ behavior: 'smooth' });
    });
    activate(0);
  }

  /* ---------- boot ---------- */
  let fitView, demandView, listView;
  function updateAll() {
    fitView.render(false);
    demandView.render();
    listView.render();
  }

  loadData().then(D => {
    const H = D.meta.headline_2026Q2;
    d3.select("#kpi-unemp").text(H.unemployment_pct + "%");
    d3.select("#kpi-under").text(H.underemployment_pct + "%");
    drawDots(d3.select("#dots-unemp"), H.unemployment_pct, "#a8502b", "grad-unemp");
    drawDots(d3.select("#dots-under"), H.underemployment_pct, "#14808c", "grad-under");
    d3.select("#latest-date").text(D.meta.indeed_latest_date);

    fitView = initFit(D, updateAll);
    demandView = initDemand(D, updateAll);
    listView = initShortlist(D, fitView, demandView);
    fitView.render(false);
    demandView.render();
    listView.render();
    initMap(D);
    initScrolly(document.getElementById("demand-scene"), n => demandView.step(n));
    window.__ready = true;
  }).catch(err => {
    console.error(err);
    d3.select("main").insert("div", ":first-child").attr("class", "wrap").append("p").attr("class", "empty")
      .text("The data could not be loaded. Open this folder with a local web server (for example `python3 -m http.server`) and reload.");
  });
})();
