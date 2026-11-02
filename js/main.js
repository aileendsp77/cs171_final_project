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
      const [majors, sectors, ts, states, crosswalk, meta] = await Promise.all([
        d3.csv("data/processed/majors.csv", d3.autoType),
        d3.csv("data/processed/sector_latest.csv", d3.autoType),
        d3.csv("data/processed/sector_timeseries_weekly.csv", d3.autoType),
        d3.csv("data/processed/state_latest.csv", d3.autoType),
        d3.json("data/processed/major_sector_crosswalk.json"),
        d3.json("data/processed/meta.json")
      ]);
      D = { majors, sectors, ts, states, crosswalk, meta };
    } catch (err) {
      await loadScript("data/processed/data_bundle.js");
      const b = window.__CS171_DATA;
      D = { majors: b.majors, sectors: b.sectors, ts: b.timeseries, states: b.states, crosswalk: b.crosswalk, meta: b.meta };
    }
    D.ts.forEach(r => { if (!(r.date instanceof Date)) r.date = new Date(r.date + "T00:00:00Z"); });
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
    function setCapMsg(t) { cap.text(t); }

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

      d3.selectAll(".seg-btn").classed("is-on", function () { return this.dataset.x === state.xMode; })
        .attr("aria-pressed", function () { return String(this.dataset.x === state.xMode); });

      // reading under the chart
      const rUnder = pearson(majors.map(d => d.wage_early_career), majors.map(d => d.underemployment_rate));
      const rUnemp = pearson(majors.map(d => d.wage_early_career), majors.map(d => d.unemployment_rate));
      const ce = byName.get("Computer Engineering"), cs = byName.get("Computer Science");
      d3.select("#fit-reading").text(state.xMode === "under"
        ? `Higher-paying majors tend to have better degree fit: across the ${majors.length} majors, early-career pay and underemployment move in opposite directions (correlation ${rUnder.toFixed(2).replace("-", "−")}).`
        : `Switch to unemployment and the pattern mostly disappears (correlation ${rUnemp.toFixed(2)}). Computer engineering (${fmt1(ce.unemployment_rate)}%) and computer science (${fmt1(cs.unemployment_rate)}%) pay well but sit above the ${fmt1(overall.unemployment_rate)}% average for all majors.`);
    }

    // controls
    d3.selectAll(".seg-btn").on("click", function () { state.xMode = this.dataset.x; render(true); });
    const select = d3.select("#major-select");
    select.selectAll("option.m").data([...majors].sort((a, b) => d3.ascending(a.major, b.major)).map(d => d.major))
      .join("option").attr("class", "m").attr("value", d => d).text(d => d);
    select.on("change", function () {
      const v = this.value; this.value = "";
      if (v && !state.majors.has(v)) toggleMajor(v);
    });

    // lead paragraph (computed from the data so the text can never drift from the chart)
    const n = byName.get("Nursing"), cj = byName.get("Criminal Justice");
    d3.select("#fit-lead").text(
      `${fmt1(cj.underemployment_rate - n.underemployment_rate)} percentage points separate the share of recent graduates in jobs that do not require a degree in criminal justice (${fmt1(cj.underemployment_rate)}%) and nursing (${fmt1(n.underemployment_rate)}%). The average across all majors is ${fmt1(overall.underemployment_rate)}%, so one number hides a lot.`);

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

    /* bars */
    const bsvg = d3.select("#bars-svg");
    const rowH = 17, bm = { t: 34, r: 14, b: 30, l: 176 };
    const BW = 520, BH = bm.t + sectors.length * rowH + bm.b;
    const biw = BW - bm.l - bm.r;
    bsvg.attr("viewBox", `0 0 ${BW} ${BH}`);
    const bg = bsvg.append("g").attr("transform", `translate(${bm.l},${bm.t})`);
    const minC = d3.min(sectors, d => d.change_vs_feb2020_pct), maxC = d3.max(sectors, d => d.change_vs_feb2020_pct);
    const bx = d3.scaleLinear().domain([Math.floor((minC - 22) / 10) * 10, Math.ceil((maxC + 14) / 10) * 10]).range([0, biw]);
    const by = d3.scaleBand().domain(sectors.map(d => d.sector)).range([0, sectors.length * rowH]).padding(0.2);

    bg.append("g").attr("class", "grid").call(d3.axisTop(bx).ticks(5).tickSize(-sectors.length * rowH).tickFormat(""))
      .call(s => s.select(".domain").remove());
    bg.append("g").attr("class", "axis").attr("transform", `translate(0,${sectors.length * rowH})`)
      .call(d3.axisBottom(bx).ticks(5).tickFormat(d => (d > 0 ? "+" : d < 0 ? "−" : "") + Math.abs(d) + "%"));
    bg.append("line").attr("x1", bx(0)).attr("x2", bx(0)).attr("y1", -4).attr("y2", sectors.length * rowH).attr("stroke", "#46525e").attr("stroke-width", 1.2);
    bg.append("line").attr("class", "ref-line").attr("x1", bx(agg.change_vs_feb2020_pct)).attr("x2", bx(agg.change_vs_feb2020_pct)).attr("y1", -4).attr("y2", sectors.length * rowH);
    bg.append("text").attr("class", "ref-text").attr("x", bx(agg.change_vs_feb2020_pct) + 5).attr("y", -10).attr("text-anchor", "start")
      .text(`All U.S. postings ${signed1(agg.change_vs_feb2020_pct)}%`);

    const rows = bg.selectAll("g.bar-row").data(sectors, d => d.sector).join("g").attr("class", "bar-row")
      .attr("transform", d => `translate(0,${by(d.sector)})`)
      .attr("tabindex", 0).attr("role", "button").style("cursor", "pointer");
    rows.append("rect").attr("class", "bar-bg").attr("x", -bm.l).attr("width", BW).attr("y", -2).attr("height", by.bandwidth() + 4).attr("fill", "transparent");
    rows.append("rect").attr("class", "bar")
      .attr("x", d => bx(Math.min(0, d.change_vs_feb2020_pct)))
      .attr("width", d => Math.abs(bx(d.change_vs_feb2020_pct) - bx(0)))
      .attr("height", by.bandwidth())
      .attr("fill", d => d.change_vs_feb2020_pct >= 0 ? "#14808c" : "#a8502b");
    rows.append("text").attr("class", "bar-label").attr("x", -22).attr("y", by.bandwidth() / 2).attr("dy", "0.35em").attr("text-anchor", "end").text(d => d.sector);
    rows.append("circle").attr("class", "bar-dot").attr("cx", -11).attr("cy", by.bandwidth() / 2).attr("r", 4.5).attr("fill", "none");
    rows.append("text").attr("class", "bar-val").attr("y", by.bandwidth() / 2).attr("dy", "0.35em")
      .attr("x", d => d.change_vs_feb2020_pct >= 0 ? bx(d.change_vs_feb2020_pct) + 4 : bx(d.change_vs_feb2020_pct) - 4)
      .attr("text-anchor", d => d.change_vs_feb2020_pct >= 0 ? "start" : "end")
      .text(d => (d.change_vs_feb2020_pct >= 0 ? "+" : "−") + Math.abs(d.change_vs_feb2020_pct).toFixed(0) + "%");

    function sectorTip(d) {
      const links = sectorToMajors.get(d.sector) || [];
      return `<b>${esc(d.sector)}</b>` +
        `<span>Index now: ${fmt1(d.index_latest)} (${signed1(d.change_vs_feb2020_pct)}% vs Feb 2020)</span>` +
        `<span>Past year: ${signed1(d.change_past_year_pct)}%</span>` +
        (d.example_titles ? `<span>Example titles: ${esc(d.example_titles)}</span>` : "") +
        (links.length ? `<span>Linked majors: ${esc(links.slice(0, 6).join(", "))}${links.length > 6 ? "…" : ""}</span>` : "") +
        `<span style="margin-top:4px">${state.pickedSectors.includes(d.sector) ? "Click to stop following" : "Click to follow in the line chart"}</span>`;
    }
    function togglePick(s) {
      const i = state.pickedSectors.indexOf(s);
      if (i >= 0) state.pickedSectors.splice(i, 1); else state.pickedSectors.push(s);
      onChange();
    }
    rows.on("mousemove", (e, d) => showTip(sectorTip(d), e)).on("mouseleave", hideTip)
      .on("focus", (e, d) => { const b = e.target.getBoundingClientRect(); showTip(sectorTip(d), { clientX: b.right, clientY: b.top }); })
      .on("blur", hideTip)
      .on("click", (e, d) => togglePick(d.sector))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); togglePick(d.sector); } });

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
        names.length === 0 ? "Click a bar or shortlist a major to add occupation sectors to this chart." :
        overflow ? `Showing the first ${MAX_LINES} sectors; ${overflow} more not shown. Click a bar to remove one.` : "");
      return { names };
    }
    function shorten(s) {
      const alias = { "IT Infrastructure, Operations & Support": "IT Infra & Support", "Personal Care & Home Health": "Home Health",
        "Scientific Research & Development": "Scientific R&D", "Production & Manufacturing": "Manufacturing", "Community & Social Service": "Community Service",
        "Installation & Maintenance": "Install & Maint.", "Food Preparation & Service": "Food Service", "Education & Instruction": "Education" };
      return alias[s] || (s.length > 20 ? s.slice(0, 19) + "…" : s);
    }

    function render() {
      const { names, linked } = renderLines();
      const on = new Set(names);
      rows.attr("aria-pressed", d => String(state.pickedSectors.includes(d.sector)))
        .attr("aria-label", d => `${d.sector}, ${signed1(d.change_vs_feb2020_pct)} percent since February 2020`);
      rows.select(".bar").attr("stroke", d => on.has(d.sector) ? colorOf(d.sector) : "none").attr("stroke-width", 2.5);
      rows.select(".bar-dot").attr("fill", d => on.has(d.sector) ? colorOf(d.sector) : "none")
        .attr("stroke", d => state.pickedSectors.includes(d.sector) ? "#111" : "none").attr("stroke-width", 1.5);
      rows.select(".bar-label").style("font-weight", d => on.has(d.sector) ? 700 : 400);
    }

    d3.select("#include-linked").on("change", function () { state.includeLinked = this.checked; onChange(); });
    d3.select("#clear-sectors").on("click", () => { state.pickedSectors = []; onChange(); });

    /* computed copy */
    const up = sectors.filter(d => d.change_vs_feb2020_pct > 0).length, down = sectors.length - up;
    const top = sectors[0], bottom = sectors[sectors.length - 1];
    d3.select("#demand-lead").text(
      `Compared with February 2020, ${up} of ${sectors.length} occupation sectors have more postings on Indeed and ${down} have fewer. ${top.sector} is highest (${signed0(top.change_vs_feb2020_pct)}%) and ${bottom.sector} is lowest (${signed0(bottom.change_vs_feb2020_pct)}%). All U.S. postings are ${signed1(agg.change_vs_feb2020_pct)}%.`);
    const sw = bySector.get("Software Development");
    d3.select("#rebound-text").html(
      `Software development postings are ${sw.change_past_year_pct >= 0 ? "up" : "down"} ${fmt0(Math.abs(sw.change_past_year_pct))}% from a year ago but still ${fmt0(Math.abs(sw.change_vs_feb2020_pct))}% ${sw.change_vs_feb2020_pct < 0 ? "below" : "above"} February 2020. Indeed Hiring Lab found that <strong>${D.meta.senior_share_software_growth_pct}%</strong> of the net increase in software postings between May 2025 and May 2026 came from senior roles, so a sector rebound may not help every new graduate.`);
    d3.select("#senior-num").text(D.meta.senior_share_software_growth_pct + "%");

    return { render, sectorToMajors, bySector, colorOf, activeLines };
  }

  /* =====================================================================
   * VIEW 3 · Shortlist (degree-to-demand)
   * ===================================================================== */
  function initShortlist(D, fit, demand) {
    const overall = D.meta.nyfed_overall;
    const body = d3.select("#shortlist-body");

    function delta(v, ref, unit, lowerIsBetter) {
      const d = v - ref;
      const cls = lowerIsBetter ? (d <= 0 ? "good" : "bad") : (d >= 0 ? "good" : "bad");
      const word = unit === "pts" ? `${signed1(d)} pts vs all majors` : `${d >= 0 ? "+" : "−"}${money(Math.abs(d))} vs all majors`;
      return `<span class="delta ${cls}">${word}</span>`;
    }

    function render() {
      const list = [...state.majors].map(n => fit.byName.get(n)).filter(Boolean);
      d3.select("#shortlist-empty").attr("hidden", list.length ? true : null);
      d3.select("#shortlist-table").style("display", list.length ? null : "none");
      const rows = body.selectAll("tr").data(list, d => d.major).join("tr");
      rows.html(d => {
        const links = D.crosswalk[d.major] || [];
        const secs = links.length
          ? links.map(s => {
              const r = demand.bySector.get(s);
              return `<span class="sector-line"><b>${esc(s)}</b>: ${signed0(r.change_vs_feb2020_pct)}% vs Feb 2020, ${signed0(r.change_past_year_pct)}% past year</span>`;
            }).join("")
          : `<span class="delta">No close occupation sector in Indeed’s list.</span>`;
        return `<th scope="row">${esc(d.major)}<span class="delta">${esc(d.field_group)}</span></th>` +
          `<td>${fmt1(d.underemployment_rate)}%${delta(d.underemployment_rate, overall.underemployment_rate, "pts", true)}</td>` +
          `<td>${fmt1(d.unemployment_rate)}%${delta(d.unemployment_rate, overall.unemployment_rate, "pts", true)}</td>` +
          `<td>${money(d.wage_early_career)}${delta(d.wage_early_career, overall.wage_early_career, "usd", false)}</td>` +
          `<td>${secs}</td>` +
          `<td><button type="button" class="rm" data-major="${esc(d.major)}" aria-label="Remove ${esc(d.major)} from shortlist">Remove</button></td>`;
      });
      rows.selectAll("button.rm").on("click", function () { state.majors.delete(this.dataset.major); updateAll(); });
    }
    d3.select("#clear-majors").on("click", () => { state.majors.clear(); updateAll(); });
    return { render };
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
    window.__ready = true;
  }).catch(err => {
    console.error(err);
    d3.select("main").insert("div", ":first-child").attr("class", "wrap").append("p").attr("class", "empty")
      .text("The data could not be loaded. Open this folder with a local web server (for example `python3 -m http.server`) and reload.");
  });
})();
