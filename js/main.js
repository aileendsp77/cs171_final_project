/* CS171 Milestone 8 · Prototype V1
 * Two functional D3 views plus a linked "degree-to-demand" shortlist:
 *   1. Degree-fit explorer  (NY Fed outcomes by major, 73 majors)
 *   2. Postings explorer    (Indeed Hiring Lab, 47 occupation sectors)
 *   3. Shortlist            (links the two through an editorial major -> sector crosswalk)
 */
(function () {
  "use strict";
  // On phones the cards stack above the chart (not on top of it), so the charts use a smaller, text-friendly canvas.
  const NARROW = window.matchMedia("(max-width: 900px)").matches;

  /* ---------- constants ---------- */
  const FIELD_COLORS = {
    "Engineering & Computing": "#0072B2",
    "Sciences & Math": "#009E73",
    "Health": "#D55E00",
    "Business": "#C9A227",
    "Education": "#CC79A7",
    "Social Sciences & Policy": "#7F6AB8",
    "Arts & Humanities": "#8a93a3"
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
    includeLinked: true,
    focus: []            // majors spotlighted by the guided steps (everything else is dimmed)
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

  const tease = (k, html) => { (window.__tease = window.__tease || {})[k] = html; document.dispatchEvent(new Event('teaser')); };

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
        d3.csv("data/processed/majors.csv", d3.autoType),
        d3.csv("data/processed/sector_latest.csv", d3.autoType),
        d3.csv("data/processed/sector_timeseries_weekly.csv", d3.autoType),
        d3.csv("data/processed/state_latest.csv", d3.autoType),
        d3.csv("data/processed/state_timeseries_weekly.csv", d3.autoType),
        d3.json("data/processed/major_sector_crosswalk.json"),
        d3.json("data/processed/meta.json"),
        d3.json("data/raw/us-states-10m.json")
      ]);
      D = { majors, sectors, ts, states, stateTs, crosswalk, meta, usTopo };
    } catch (err) {
      await loadScript("data/processed/data_bundle.js");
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
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 100 dots = 100 graduates. paint(n, colour, animate) colours the first n dots (n may be fractional).
  function drawDots(sel, id) {
    const size = 380, cell = size / 10, r = cell * 0.36, GREY = "var(--dot)";
    sel.attr("viewBox", `0 0 ${size} ${size}`);
    const gr = sel.append("defs").append("linearGradient").attr("id", id);
    const stops = [0, 1, 2, 3].map(() => gr.append("stop"));
    const dots = sel.selectAll("circle").data(d3.range(100)).join("circle")
      .attr("cx", i => (i % 10) * cell + cell / 2)
      .attr("cy", i => Math.floor(i / 10) * cell + cell / 2)
      .attr("r", r).attr("fill", GREY);
    function paint(value, color, animate) {
      const full = Math.floor(value), part = value - full;
      stops[0].attr("offset", 0).attr("stop-color", color);
      stops[1].attr("offset", part).attr("stop-color", color);
      stops[2].attr("offset", part).attr("stop-color", GREY);
      stops[3].attr("offset", 1).attr("stop-color", GREY);
      const fillOf = i => i < full ? color : (i === full && part > 0 ? `url(#${id})` : GREY);
      if (animate && !reduceMotion) dots.transition().duration(320).delay(i => i <= full ? i * 14 : 0).attr("fill", fillOf);
      else dots.interrupt().attr("fill", fillOf);
    }
    return { paint };
  }
  function countUp(sel, to, dp) {
    const el = d3.select(sel);
    if (reduceMotion) { el.text(to.toFixed(dp) + "%"); return; }
    el.transition().duration(900).ease(d3.easeCubicOut)
      .tween("text", () => { const i = d3.interpolateNumber(0, to); return t => el.text(i(t).toFixed(dp) + "%"); });
  }

  // Split-flap word in the headline. The word "uneven" is built from tiles that
  // spin through random letters and lock in left to right. It spins on load, and
  // again every 10 seconds and each time the cover scrolls back into view, always
  // landing on "uneven". It never shows another word. Reduced motion leaves the
  // plain text alone.
  function initTitleFlap() {
    const em = document.querySelector(".site-title em");
    if (!em || reduceMotion) return;
    const WORD = "uneven", ALPHA = "abcdefghijklmnopqrstuvwxyz";
    em.innerHTML = `<span class="sr-only">${WORD}</span>` +
      [...WORD].map(() => `<span class="flap-cell" aria-hidden="true"></span>`).join("");
    const cells = [...em.querySelectorAll(".flap-cell")];
    let timers = [], backstop = null;
    // Stop every spin and write the word straight into the tiles.
    function settle() {
      timers.forEach(clearInterval); timers = [];
      clearTimeout(backstop);
      cells.forEach((cell, i) => { cell.textContent = WORD[i]; });
    }
    function spin() {
      settle();
      cells.forEach((cell, i) => {
        let n = 0;
        const total = 7 + i * 4;                         // later tiles spin longer
        const t = setInterval(() => {
          n++;
          if (n >= total) { clearInterval(t); cell.textContent = WORD[i]; }
          else cell.textContent = ALPHA[Math.floor(Math.random() * 26)];
        }, 50);
        timers.push(t);
      });
      backstop = setTimeout(settle, (7 + 5 * 4) * 50 + 400);   // guarantees it ends on the word
    }
    let loop = null, onScreen = false;
    const start = () => { if (!loop) { spin(); loop = setInterval(spin, 10000); } };
    const stop = () => { clearInterval(loop); loop = null; settle(); };
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; onScreen ? start() : stop(); }, { threshold: 0.5 }).observe(em);
    document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else if (onScreen) start(); });
  }

  // Both grids fill in on load, one after the other, and the rates count up.
  function initHero(H) {
    initTitleFlap();
    const RUST = "var(--dn)", TEAL = "var(--up)";
    const unemp = drawDots(d3.select("#dots-unemp"), "grad-unemp");
    const under = drawDots(d3.select("#dots-under"), "grad-under");
    d3.select("#kpi-unemp").text(H.unemployment_pct + "%");
    d3.select("#kpi-under").text(H.underemployment_pct + "%");
    setTimeout(() => { unemp.paint(H.unemployment_pct, RUST, true); countUp("#kpi-unemp", H.unemployment_pct, 1); }, 400);
    setTimeout(() => { under.paint(H.underemployment_pct, TEAL, true); countUp("#kpi-under", H.underemployment_pct, 0); }, 1300);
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
    const W = NARROW ? 640 : 1100, H = NARROW ? 470 : 600, m = NARROW ? { t: 26, r: 24, b: 74, l: 76 } : { t: 232, r: 40, b: 84, l: 92 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    svg.attr("viewBox", `0 0 ${W} ${H}`);
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);

    const x = d3.scaleLinear().domain(XDEF.under.dom).range([0, iw]);
    const y = d3.scaleLinear().domain([35000, 112000]).range([ih, 0]);   // headroom under the floating title card

    const gridG = g.append("g").attr("class", "grid");
    gridG.call(d3.axisLeft(y).tickValues(d3.range(40000, 95001, 10000)).tickSize(-iw).tickFormat(""))
      .call(s => s.select(".domain").remove());
    const gridX = g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`);
    const xAxisG = g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`);
    g.append("g").attr("class", "axis")
      .call(d3.axisLeft(y).tickValues(d3.range(40000, 95001, 10000)).tickFormat(d => "$" + d / 1000 + "k"));
    g.append("text").attr("class", "axis-title").attr("transform", "rotate(-90)")
      .attr("x", -ih / 2).attr("y", -58).attr("text-anchor", "middle").text("Median early-career wage");
    const xTitle = g.append("text").attr("class", "axis-title").attr("x", iw / 2).attr("y", ih + 48).attr("text-anchor", "middle");

    const refV = g.append("line").attr("class", "ref-line").attr("y1", 0).attr("y2", ih);
    const refVText = g.append("text").attr("class", "ref-text").attr("y", -8).attr("text-anchor", "middle");
    const refH = g.append("line").attr("class", "ref-line").attr("x1", 0).attr("x2", iw)
      .attr("y1", y(overall.wage_early_career)).attr("y2", y(overall.wage_early_career));
    g.append("text").attr("class", "ref-text").attr("x", iw).attr("y", y(overall.wage_early_career) - 6)
      .attr("text-anchor", "end").text(`All majors: ${money(overall.wage_early_career)}`);

    const ringG = g.append("g");
    const haloG = g.append("g").style("pointer-events", "none");
    const ptG = g.append("g");
    const hoverG = g.append("g").style("pointer-events", "none");
    const lblG = g.append("g");
    // intro: the 73 majors start as a neat grid of identical dots, then fall into place when the screen is first seen
    let gridMode = !matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window;
    const gridPos = new Map(); { const cols = 11, gap = NARROW ? 20 : 30, rows = Math.ceil(majors.length / cols);
      [...majors].sort((a, b) => d3.ascending(a.major, b.major)).forEach((d, i) => gridPos.set(d.major, [iw / 2 - (cols - 1) * gap / 2 + (i % cols) * gap, ih / 2 - (rows - 1) * gap / 2 + Math.floor(i / cols) * gap])); }
    const introText = g.append("text").attr("class", "axis-title").attr("x", iw / 2).attr("y", ih / 2 - 118).attr("text-anchor", "middle").style("font-size", "16px").style("font-weight", 700).text("73 majors, one dot each").style("opacity", gridMode ? 1 : 0);
    function hl(name) {
      const d = name && byName.get(name), pos = d && (gridMode ? gridPos.get(name) : [x(d[XDEF[state.xMode].key]), y(d.wage_early_career)]);
      hoverG.selectAll("circle").data(pos ? [pos] : []).join("circle").attr("cx", p => p[0]).attr("cy", p => p[1]).attr("r", 14).attr("fill", "none").attr("stroke", "var(--acc)").attr("stroke-width", 2.5);
    }

    const groups = D.meta.field_groups;
    const legend = d3.select("#fit-legend");
    const setField = g => { state.isolate = g === "__all" || state.isolate === g ? null : g; render(false); };
    legend.selectAll("button").data(groups).join("button")
      .attr("type", "button").attr("class", "fl").attr("aria-pressed", "false")
      .html(d => `<i style="background:${FIELD_COLORS[d]}"></i><span>${esc(d)}</span>`)
      .on("click", (e, d) => setField(d));

    function ringMajors() {
      if (!state.pickedSectors.length) return new Set();
      const picked = new Set(state.pickedSectors);
      return new Set(majors.filter(d => (D.crosswalk[d.major] || []).some(s => picked.has(s))).map(d => d.major));
    }

    const maxU = d3.max(majors, d => d.underemployment_rate), maxE = d3.max(majors, d => d.unemployment_rate), maxW = d3.max(majors, d => d.wage_early_career);
    const tbar = (v, max, avg, good) => `<span class="tb"><u style="width:${Math.min(100, v / max * 100)}%;background:${good ? "#38d9b6" : "#ff8a70"}"></u><s style="left:${Math.min(100, avg / max * 100)}%"></s></span>`;
    function tipHtml(d) {
      const gu = d.underemployment_rate <= overall.underemployment_rate, ge = d.unemployment_rate <= overall.unemployment_rate, gw = d.wage_early_career >= overall.wage_early_career;
      return `<b>${esc(d.major)}</b><span class="tf"><i style="background:${FIELD_COLORS[d.field_group]}"></i>${esc(d.field_group)}</span>` +
        `<span class="tv2">${money(d.wage_early_career)} <small>early-career pay</small></span>` +
        `<span class="tr"><em>Pay</em>${tbar(d.wage_early_career, maxW, overall.wage_early_career, gw)}<b>${money(d.wage_early_career)}</b></span>` +
        `<span class="tr"><em>Using degree</em>${tbar(d.underemployment_rate, maxU, overall.underemployment_rate, gu)}<b>${fmt1(d.underemployment_rate)}%</b></span>` +
        `<span class="tr"><em>Finding a job</em>${tbar(d.unemployment_rate, maxE, overall.unemployment_rate, ge)}<b>${fmt1(d.unemployment_rate)}%</b></span>` +
        `<span class="tn">Tick = all-major average. Bars: pay (longer is better), underemployment and unemployment (shorter is better).</span>` +
        `<span class="th">${state.majors.has(d.major) ? "In your shortlist · click to remove" : "Click to add to your shortlist"}</span>`;
    }

    function toggleMajor(name) {
      if (state.majors.has(name)) state.majors.delete(name);
      else if (state.majors.size >= MAX_MAJORS) { setCapMsg(`Your shortlist holds ${MAX_MAJORS} majors. Remove one to add ${name}.`); return; }
      else state.majors.add(name);
      setCapMsg("");
      onChange();
    }
    const cap = d3.select("#major-select").select(function () { return this.closest(".ctl") || this.parentNode; }).append("p").attr("class", "note").attr("id", "cap-msg").attr("aria-live", "polite");
    function setCapMsg(t) { cap.text(t); d3.select("#shortlist-msg").text(t); }

    function render(animate) {
      const def = XDEF[state.xMode];
      x.domain(def.dom);
      const morph = animate === "morph";
      const T = s => animate ? s.transition().duration(morph ? 1000 : 650).ease(d3.easeCubicInOut) : s;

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
          .attr("cx", d => gridMode ? gridPos.get(d.major)[0] : x(d[def.key])).attr("cy", d => gridMode ? gridPos.get(d.major)[1] : y(d.wage_early_career))
          .on("mousemove", (e, d) => showTip(tipHtml(d), e))
          .on("mouseleave", hideTip)
          .on("focus", (e, d) => { const b = e.target.getBoundingClientRect(); showTip(tipHtml(d), { clientX: b.right, clientY: b.top }); })
          .on("blur", hideTip)
          .on("click", (e, d) => toggleMajor(d.major))
          .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleMajor(d.major); } })
      );
      pts.attr("aria-pressed", d => sel.has(d.major))
        .attr("aria-label", d => `${d.major}, ${d.field_group}. Underemployed ${fmt1(d.underemployment_rate)} percent, unemployed ${fmt1(d.unemployment_rate)} percent, early-career pay ${money(d.wage_early_career)}.`)
        .attr("fill", d => gridMode ? "var(--dot)" : FIELD_COLORS[d.field_group])
        .attr("stroke", d => sel.has(d.major) ? "var(--paper)" : state.focus.includes(d.major) ? "var(--ink)" : "var(--paper)")
        .attr("stroke-width", d => sel.has(d.major) ? 2 : state.focus.includes(d.major) ? 2.5 : 1.2)
        .style("opacity", d => state.isolate ? (d.field_group === state.isolate ? 0.95 : (sel.has(d.major) ? 0.35 : 0.08)) : (state.focus.length && !state.focus.includes(d.major) && !sel.has(d.major)) ? 0.5 : 0.9)
        .style("pointer-events", d => state.isolate && d.field_group !== state.isolate ? "none" : null);
      (morph ? pts.transition().delay((d, i) => i * 6).duration(1100).ease(d3.easeCubicInOut) : T(pts))
        .attr("cx", d => gridMode ? gridPos.get(d.major)[0] : x(d[def.key])).attr("cy", d => gridMode ? gridPos.get(d.major)[1] : y(d.wage_early_career))
        .attr("fill", d => gridMode ? "var(--dot)" : FIELD_COLORS[d.field_group])
        .attr("r", d => gridMode ? 9 : (state.isolate && d.field_group === state.isolate) ? 7.5 : state.focus.includes(d.major) ? 9.5 : sel.has(d.major) ? 8 : 6);
      // chrome (axes, reference lines, labels) is hidden while the dots are still a grid, then fades in after they land
      const chrome = svg.selectAll(".grid, .axis, .axis-title, .ref-line, .ref-text").filter(function () { return this !== introText.node(); });
      if (gridMode) { chrome.style("opacity", 0); lblG.style("opacity", 0); }
      else if (morph && state.revealing) { chrome.style("opacity", 0).transition().delay(900).duration(700).style("opacity", 1); lblG.style("opacity", 0).transition().delay(1500).duration(600).style("opacity", 1); introText.transition().duration(300).style("opacity", 0); state.revealing = false; }
      else { chrome.style("opacity", 1); lblG.style("opacity", 1); introText.style("opacity", 0); }
      pts.filter(d => sel.has(d.major)).raise();
      // light-blue halo behind every shortlisted dot, so the dot keeps its own colour
      const hp = d => gridMode ? gridPos.get(d.major) : [x(d[def.key]), y(d.wage_early_career)];
      haloG.selectAll("circle").data(majors.filter(d => sel.has(d.major)), d => d.major).join(
        e => e.append("circle").attr("r", 0).attr("cx", d => hp(d)[0]).attr("cy", d => hp(d)[1]).attr("fill", "#2a4fd62e").attr("stroke", "var(--acc)").attr("stroke-width", 1.6),
        u => u, ex => ex.transition().duration(200).attr("r", 0).remove())
        .transition().delay(d => morph ? majors.indexOf(d) * 6 : 0).duration(animate ? (morph ? 1100 : 650) : 250).ease(d3.easeCubicInOut)
        .attr("cx", d => hp(d)[0]).attr("cy", d => hp(d)[1]).attr("r", gridMode ? 15 : 14).style("opacity", state.isolate ? 0.4 : 1);

      // rings: majors linked to sectors the user picked in the postings view
      ringG.selectAll("circle").data(majors.filter(d => ringSet.has(d.major)), d => d.major).join("circle")
        .attr("fill", "none").attr("stroke", "var(--acc)").attr("stroke-width", 2).attr("stroke-dasharray", "3 2")
        .attr("r", 12).style("pointer-events", "none")
        .style("opacity", d => state.isolate && d.field_group !== state.isolate ? 0.13 : 1)
        .transition().duration(animate ? 650 : 0)
        .attr("cx", d => x(d[def.key])).attr("cy", d => y(d.wage_early_career));

      // labels: the extremes on the current axis, plus anything shortlisted
      const sorted = [...majors].sort((a, b) => d3.descending(a[def.key], b[def.key]));
      const names = state.focus.length ? new Set(state.focus) : new Set([sorted[0].major, sorted[1].major, sorted[sorted.length - 1].major, sorted[sorted.length - 2].major, ...sel]);
      const lab = majors.filter(d => names.has(d.major) && !(state.isolate && d.field_group !== state.isolate));
      const pos = lab.map(d => ({ d, px: x(d[def.key]), py: y(d.wage_early_career) })).sort((a, b) => a.py - b.py);
      for (let i = 1; i < pos.length; i++) {
        const p = pos[i], q = pos[i - 1];
        if (Math.abs(p.px - q.px) < 220 && (p.ly ?? p.py) - (q.ly ?? q.py) < 20) p.ly = (q.ly ?? q.py) + 20;
      }
      lblG.selectAll("text").data(pos, p => p.d.major).join("text")
        .attr("class", "pt-label")
        .text(p => p.d.major)
        .attr("text-anchor", p => p.px > iw - 150 ? "end" : "start")
        .transition().delay(morph ? 700 : 0).duration(animate ? (morph ? 500 : 650) : 0)
        .attr("x", p => p.px + (p.px > iw - 150 ? -12 : 12))
        .attr("y", p => (p.ly ?? p.py) + 4);

      legend.selectAll("button")
        .classed("is-on", d => state.isolate === d)
        .classed("is-dim", d => state.isolate && state.isolate !== d)
        .attr("aria-pressed", d => String(state.isolate === d));
      syncField();

      d3.selectAll("#fit .seg-btn").classed("is-on", function () { return this.dataset.x === state.xMode; })
        .attr("aria-pressed", function () { return String(this.dataset.x === state.xMode); });

      // reading under the chart
      const rUnder = pearson(majors.map(d => d.wage_early_career), majors.map(d => d.underemployment_rate));
      const rUnemp = pearson(majors.map(d => d.wage_early_career), majors.map(d => d.unemployment_rate));
      const ce = byName.get("Computer Engineering"), cs = byName.get("Computer Science");
      const cj0 = byName.get("Criminal Justice"), nu0 = byName.get("Nursing");
      d3.select("#fit-reading").text(state.xMode === "under"
        ? `Criminal-justice graduates: ${fmt1(cj0.underemployment_rate)}% work in jobs that do not require a degree, against ${fmt1(nu0.underemployment_rate)}% for nursing, a ${fmt1(cj0.underemployment_rate - nu0.underemployment_rate)}-point gap the all-major average (${fmt1(overall.underemployment_rate)}%) hides. Higher pay tends to come with better fit.`
        : `On finding any job, the pattern changes: pay and unemployment are barely related (correlation ${rUnemp.toFixed(2)}). Computer engineering (${fmt1(ce.unemployment_rate)}%) and computer science (${fmt1(cs.unemployment_rate)}%) pay well yet sit above the all-major average (${fmt1(overall.unemployment_rate)}%).`);
      // shortlist chips + hint
      const picks = d3.select("#fit-picks"); picks.html("");
      d3.select("#fit-count").text(sel.size ? `${sel.size} of ${MAX_MAJORS}` : "");
      if (!sel.size) picks.append("span").attr("class", "hint-pill").html("<i></i>Nothing yet. Click a dot, or use the search");
      [...sel].forEach(n => picks.append("span").attr("class", "fchip").html(`<i style="background:${FIELD_COLORS[byName.get(n).field_group]}"></i>${esc(n.length > 24 ? n.slice(0, 23) + "…" : n)}<button type="button" aria-label="Remove ${esc(n)}">×</button>`).select("button").on("click", () => toggleMajor(n)));
    }

    // controls
    d3.selectAll("#fit .seg-btn").on("click", function () {
      state.xMode = this.dataset.x;
      state.focus = state.xMode === "under" ? ["Nursing", "Criminal Justice"] : ["Computer Science", "Computer Engineering"];
      render("morph");
    });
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
      `Criminal-justice graduates: ${fmt1(cj.underemployment_rate)}% work in jobs that do not require a degree. Nursing graduates: ${fmt1(n.underemployment_rate)}%. That is a ${fmt1(cj.underemployment_rate - n.underemployment_rate)}-point gap, and the all-major average (${fmt1(overall.underemployment_rate)}%) hides it.`);

    // guided steps: 0 = the widest gap, 1 = pay vs finding any job, 2 = free exploration
    function stage(n) {
      state.xMode = "under"; state.focus = ["Nursing", "Criminal Justice"];
      render(false);
    }

    // first time the screen is in view: the grid falls into the scatter
    if (gridMode && document.getElementById("fit")) {
      const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); setTimeout(() => { gridMode = false; state.revealing = true; render("morph"); }, 500); } }, { threshold: 0.6 });
      io.observe(document.getElementById("fit"));
    }

    /* ---- toolbar: one search box (with suggestions), one field menu, one shortlist ---- */
    const fbtn = d3.select("#field-btn"), fmenu = d3.select("#field-menu");
    fmenu.selectAll("button").data(["__all", ...groups]).join("button").attr("type", "button").attr("role", "option").attr("class", "fm")
      .html(d => d === "__all" ? `<i class="all-dots"><b style="background:#0072B2"></b><b style="background:#D55E00"></b><b style="background:#009E73"></b></i><span>All fields</span><u></u>`
        : `<i style="background:${FIELD_COLORS[d]}"></i><span>${esc(d)}</span><em>${majors.filter(x => x.field_group === d).length}</em><u></u>`)
      .on("click", (e, d) => { setField(d); closeField(); });
    function syncField() {
      fbtn.select("#field-label").text(state.isolate || "All fields");
      fbtn.select(".fdot").style("background", state.isolate ? FIELD_COLORS[state.isolate] : "linear-gradient(90deg,#0072B2,#D55E00,#009E73)");
      fmenu.selectAll("button").classed("is-on", d => d === "__all" ? !state.isolate : state.isolate === d).select("u").text(d => (d === "__all" ? !state.isolate : state.isolate === d) ? "✓" : "");
    }
    const openField = () => { fmenu.attr("hidden", null); fbtn.attr("aria-expanded", "true"); closeSearch(); };
    function closeField() { fmenu.attr("hidden", true); fbtn.attr("aria-expanded", "false"); }
    fbtn.on("click", () => fmenu.attr("hidden") === null ? closeField() : openField());

    const find = d3.select("#major-find"), res = d3.select("#fit-results");
    const COMMON = ["Computer Science", "Nursing", "Psychology", "Business Management", "Biology", "Economics"].filter(n => byName.has(n));
    function openSearch() { res.attr("hidden", null); find.attr("aria-expanded", "true"); closeField(); renderResults(); }
    function closeSearch() { res.attr("hidden", true); find.attr("aria-expanded", "false"); }
    function renderResults() {
      if (res.attr("hidden") !== null) return;
      const q = find.property("value").toLowerCase().trim();
      let title, hits;
      if (q) { title = "Results"; hits = majors.filter(d => (!state.isolate || d.field_group === state.isolate) && (d.major.toLowerCase().includes(q) || d.field_group.toLowerCase().includes(q))).sort((a, b) => (b.major.toLowerCase().startsWith(q) - a.major.toLowerCase().startsWith(q)) || d3.ascending(a.major, b.major)).slice(0, 8); }
      else if (state.isolate) { title = `Top-paying in ${state.isolate}`; hits = majors.filter(d => d.field_group === state.isolate).sort((a, b) => b.wage_early_career - a.wage_early_career).slice(0, 8); }
      else { title = "Common picks"; hits = COMMON.map(n => byName.get(n)); }
      res.html(`<p class="sd-h">${esc(title)}</p>`);
      if (!hits.length) res.append("p").attr("class", "fnone").text("No major matches that. Try a shorter word.");
      res.selectAll("button").data(hits, d => d.major).join("button").attr("type", "button").attr("class", "fr").attr("role", "option").classed("is-sel", d => state.majors.has(d.major))
        .html(d => `<i style="background:${FIELD_COLORS[d.field_group]}"></i><span><b>${esc(d.major)}</b><small>${esc(d.field_group)} · ${money(d.wage_early_career)}</small></span><u>${state.majors.has(d.major) ? "✓" : "+"}</u>`)
        .on("mouseenter", (e, d) => hl(d.major)).on("mouseleave", () => hl(null)).on("click", (e, d) => { toggleMajor(d.major); });
    }
    find.on("focus", openSearch).on("input", () => { openSearch(); renderResults(); }).on("keydown", e => {
      if (e.key === "Escape") { find.property("value", ""); closeSearch(); find.node().blur(); }
      if (e.key === "Enter") { const first = res.select("button"); if (!first.empty()) first.dispatch("click"); }
    });
    document.addEventListener("mousedown", e => { if (!e.target.closest(".sbox")) closeSearch(); if (!e.target.closest(".fsel")) closeField(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") closeField(); });
    syncField();
    /* ---- browsable list of all majors (replaces the old table) ---- */
    let mSort = "major", mQ = "";
    const SORTS = { major: (a, b) => d3.ascending(a.major, b.major), pay: (a, b) => b.wage_early_career - a.wage_early_career, fit: (a, b) => a.underemployment_rate - b.underemployment_rate, job: (a, b) => a.unemployment_rate - b.unemployment_rate };
    const maxPay = d3.max(majors, d => d.wage_early_career), maxUnder = d3.max(majors, d => d.underemployment_rate), maxUnemp = d3.max(majors, d => d.unemployment_rate);
    function renderList() {
      const ul = d3.select("#major-list"); if (ul.empty()) return;
      const rows = majors.filter(d => d.major.toLowerCase().includes(mQ)).sort(SORTS[mSort]);
      d3.select("#major-count").text(`${rows.length} of ${majors.length} majors`);
      d3.selectAll("#major-sorts button").classed("is-on", function () { return this.dataset.s === mSort; });
      ul.selectAll("li").data(rows, d => d.major).join("li").attr("class", "mrow").classed("is-sel", d => state.majors.has(d.major)).order()
        .html(d => {
          const bar = (v, max, avg, good) => `<span class="bar"><u style="width:${v / max * 100}%;background:${good ? "var(--up)" : "var(--dn)"}"></u><s style="left:${avg / max * 100}%"></s></span>`;
          return `<i class="md" style="background:${FIELD_COLORS[d.field_group]}"></i><div class="mi"><b>${esc(d.major)}</b><span>${esc(d.field_group)}</span></div>` +
          `<div class="mm m1"><em>Early-career pay</em>${bar(d.wage_early_career, maxPay, overall.wage_early_career, d.wage_early_career >= overall.wage_early_career)}<b>${money(d.wage_early_career)}</b></div>` +
          `<div class="mm m2"><em>In a degree job</em>${bar(100 - d.underemployment_rate, 100, 100 - overall.underemployment_rate, d.underemployment_rate <= overall.underemployment_rate)}<b>${fmt1(100 - d.underemployment_rate)}%</b></div>` +
          `<div class="mm m3"><em>Unemployed</em>${bar(d.unemployment_rate, maxUnemp, overall.unemployment_rate, d.unemployment_rate <= overall.unemployment_rate)}<b>${fmt1(d.unemployment_rate)}%</b></div>` +
          `<button type="button" class="madd" aria-pressed="${state.majors.has(d.major)}" aria-label="${state.majors.has(d.major) ? "Remove" : "Add"} ${esc(d.major)} ${state.majors.has(d.major) ? "from" : "to"} your shortlist">${state.majors.has(d.major) ? "✓" : "+"}</button>`; })
        .on("mouseenter", (e, d) => hl(d.major)).on("mouseleave", () => hl(null))
        .on("click", (e, d) => toggleMajor(d.major));
    }
    d3.select("#major-search").on("input", function () { mQ = this.value.toLowerCase().trim(); renderList(); });
    d3.selectAll("#major-sorts button").on("click", function () { mSort = this.dataset.s; renderList(); });
    renderList();
    const baseRender = render;
    return { render: (a) => { baseRender(a); renderList(); renderResults(); }, byName, toggleMajor, stage };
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

    const UP = "var(--up)", DOWN = "var(--dn)", NEUTRAL = "var(--dot)";
    const topSec = sectors[0], botSec = sectors[sectors.length - 1];
    const upN = sectors.filter(d => d.change_vs_feb2020_pct > 0).length;
    const downN = sectors.length - upN;

    // how far through the annotation the reader has scrolled
    let stage = 3;          // 0 plain · 1 up/down split · 2 benchmark · 3 spotlight extremes

    function sectorTip(d) {
      const v = d.change_vs_feb2020_pct, on = state.pickedSectors.includes(d.sector);
      return `<b>${esc(d.sector)}</b>` +
        `<span class="tv ${v >= 0 ? "up" : "dn"}">${signed0(v)}% <small>vs Feb 2020</small></span>` +
        `<span>Past year ${signed1(d.change_past_year_pct)}%</span>` +
        `<span class="th">${on ? "Following · click to remove" : "Click to follow over time"}</span>`;
    }
    function togglePick(s) {
      const i = state.pickedSectors.indexOf(s);
      if (i >= 0) state.pickedSectors.splice(i, 1); else state.pickedSectors.push(s);
      onChange();
    }

    /* distribution (beeswarm) */
    const ssvg = d3.select("#swarm-svg");
    const SW = NARROW ? 640 : 1100, SH = NARROW ? 400 : 600, sm = NARROW ? { t: 64, r: 24, b: 56, l: 24 } : { t: 240, r: 56, b: 64, l: 56 };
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
    const zeroLine = sg.append("line").attr("class", "zero-line").attr("x1", sx(0)).attr("x2", sx(0)).attr("y1", -6).attr("y2", sih).attr("stroke", "var(--axis)");
    const benchG = sg.append("g");
    benchG.append("line").attr("class", "ref-line").attr("x1", sx(agg.change_vs_feb2020_pct)).attr("x2", sx(agg.change_vs_feb2020_pct)).attr("y1", -6).attr("y2", sih);
    benchG.append("text").attr("class", "ref-text").attr("x", sx(agg.change_vs_feb2020_pct)).attr("y", -14).attr("text-anchor", "middle")
      .text(`All U.S. ${signed1(agg.change_vs_feb2020_pct)}%`);
    const dnLbl = sg.append("text").attr("class", "swarm-count down").attr("x", 0).attr("y", -32).attr("text-anchor", "start");
    const upLbl = sg.append("text").attr("class", "swarm-count up").attr("x", siw).attr("y", -32).attr("text-anchor", "end");

    // settle dot positions once with a short synchronous force run, then read x/y
    const R = NARROW ? 6.5 : 9;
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
        .attr("stroke", d => state.pickedSectors.includes(d.sec.sector) ? "var(--ink)" : "var(--paper)")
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
    const LW = NARROW ? 640 : 1100, LH = NARROW ? 440 : 600, lm = NARROW ? { t: 24, r: 126, b: 40, l: 44 } : { t: 235, r: 210, b: 44, l: 58 };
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
      ly.domain([Math.max(0, Math.floor((lo - 8) / 20) * 20), Math.ceil((hi + 8 + (hi - lo) * 0.1) / 20) * 20]);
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
        .attr("fill", d => d.sector === AGG ? "var(--axis)" : colorOf(d.sector))
        .style("fill", d => d.sector === AGG ? "var(--axis)" : colorOf(d.sector))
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
      d3.select("#clear-sectors").attr("hidden", v === "time" ? null : true);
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
    d3.select("#tags-demand").html(`<span class="up">▲ ${upN} growing</span><span class="dn">▼ ${downN} shrinking</span><span>All U.S. ${signed1(agg.change_vs_feb2020_pct)}%</span>`);
    d3.select("#step-split").text(
      `${upN} of the ${sectors.length} sectors are posting more jobs than before the pandemic; ${downN} are posting fewer — a near-even split that averages away who gained and who lost.`);
    d3.select("#step-bench").text(
      `Taken together, postings are up just ${signed1(agg.change_vs_feb2020_pct)}% — the dashed line. But that national figure is close to a fiction: almost no sector actually sits near it.`);
    d3.select("#step-extremes").text(
      `At the extremes the split is stark. ${topSec.sector} has posted ${fmt0(topSec.change_vs_feb2020_pct)}% more jobs than before the pandemic; ${botSec.sector}, ${fmt0(Math.abs(botSec.change_vs_feb2020_pct))}% fewer — ${fmt0(topSec.change_vs_feb2020_pct - botSec.change_vs_feb2020_pct)} points apart, within the same economy.`);

    /* ---- the same two charts, reusable at a smaller size for the Hiring story ---- */
    const pickListeners = [];
    const notifyPick = () => pickListeners.forEach(f => f());
    function makeSwarm(svgSel, cfg) {
      const { W, H, m, R, stage: st } = cfg, iw = W - m.l - m.r, ih = H - m.t - m.b;
      svgSel.selectAll("*").remove(); svgSel.attr("viewBox", `0 0 ${W} ${H}`);
      const g = svgSel.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scaleLinear().domain([Math.floor((d3.min(sectors, d => d.change_vs_feb2020_pct) - 6) / 10) * 10, Math.ceil((d3.max(sectors, d => d.change_vs_feb2020_pct) + 6) / 10) * 10]).range([0, iw]);
      g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(7).tickSize(-ih).tickFormat("")).call(s => s.select(".domain").remove());
      g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(7).tickFormat(d => (d > 0 ? "+" : d < 0 ? "−" : "") + Math.abs(d) + "%"));
      g.append("text").attr("class", "axis-title").attr("x", iw / 2).attr("y", ih + 40).attr("text-anchor", "middle").text("Change in postings since February 2020");
      if (st >= 1) {
        g.append("rect").attr("x", 0).attr("y", -6).attr("width", x(0)).attr("height", ih + 6).attr("fill", DOWN).attr("opacity", 0.05);
        g.append("rect").attr("x", x(0)).attr("y", -6).attr("width", iw - x(0)).attr("height", ih + 6).attr("fill", UP).attr("opacity", 0.05);
      }
      if (st === 2) {
        const av = agg.change_vs_feb2020_pct, near = sectors.filter(d => Math.abs(d.change_vs_feb2020_pct - av) <= 10).length;
        g.append("rect").attr("x", x(av - 10)).attr("y", -6).attr("width", x(av + 10) - x(av - 10)).attr("height", ih + 6).attr("fill", "var(--ink)").attr("opacity", 0.07);
        g.append("text").attr("class", "ref-text").attr("x", iw).attr("y", -14).attr("text-anchor", "end").text(`Only ${near} of ${sectors.length} sectors within 10 points of it`);
      }
      g.append("line").attr("class", "zero-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", -6).attr("y2", ih).attr("stroke", "var(--axis)").style("opacity", st >= 1 ? 1 : 0.25);
      if (st >= 2) {
        g.append("line").attr("class", "ref-line").attr("x1", x(agg.change_vs_feb2020_pct)).attr("x2", x(agg.change_vs_feb2020_pct)).attr("y1", -6).attr("y2", ih);
        g.append("text").attr("class", "ref-text").attr("x", x(agg.change_vs_feb2020_pct)).attr("y", -14).attr("text-anchor", st === 2 ? "end" : "middle").attr("dx", st === 2 ? -6 : 0).text(`All U.S. ${signed1(agg.change_vs_feb2020_pct)}%`);
      }
      if (st >= 1) {
        g.append("text").attr("class", "swarm-count down").attr("x", 0).attr("y", -32).attr("text-anchor", "start").text(`← ${downN} with fewer`);
        g.append("text").attr("class", "swarm-count up").attr("x", iw).attr("y", -32).attr("text-anchor", "end").text(`${upN} with more →`);
      }
      const nodes = sectors.map(d => ({ sec: d, x0: x(d.change_vs_feb2020_pct) }));
      const sim = d3.forceSimulation(nodes).force("x", d3.forceX(d => d.x0).strength(1)).force("y", d3.forceY(ih / 2).strength(0.06)).force("collide", d3.forceCollide(R + 1.1)).stop();
      for (let i = 0; i < 220; i++) sim.tick();
      nodes.forEach(n => { n.y = Math.max(R, Math.min(ih - R, n.y)); });
      const spot = st >= 3, isSpot = d => d.sec === topSec || d.sec === botSec;
      const pk = d => state.pickedSectors.includes(d.sec.sector);
      let allOn = false;
      const hasPick = () => state.pickedSectors.length > 0 || allOn;
      const colored = d => st >= 1 || (cfg.reveal && (allOn || pk(d)));
      const op = d => pk(d) ? 1 : (spot && !isSpot(d) ? 0.22 : (hasPick() && !allOn && st <= 2 ? 0.5 : 0.92));
      const dots = g.append("g").selectAll("circle").data(nodes).join("circle").attr("cx", d => d.x).attr("cy", ih / 2).attr("r", d => spot && isSpot(d) ? R + 2 : R)
        .attr("fill", d => colored(d) ? (d.sec.change_vs_feb2020_pct >= 0 ? UP : DOWN) : NEUTRAL).attr("stroke", "var(--paper)").attr("stroke-width", 1).style("opacity", 0).style("cursor", "pointer")
        .attr("tabindex", 0).attr("role", "button").attr("aria-label", d => `${d.sec.sector}, ${signed1(d.sec.change_vs_feb2020_pct)} percent since February 2020. Activate to follow this sector`)
        .on("mousemove", (e, d) => showTip(sectorTip(d.sec), e)).on("mouseleave", hideTip)
        .on("click", (e, d) => { togglePick(d.sec.sector); notifyPick(); })
        .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); togglePick(d.sec.sector); notifyPick(); } });
      const labelG = g.append("g");
      const mark = () => {
        dots.transition().duration(400).attr("fill", d => colored(d) ? (d.sec.change_vs_feb2020_pct >= 0 ? UP : DOWN) : NEUTRAL)
          .attr("r", d => pk(d) ? R + 3 : (spot && isSpot(d) ? R + 2 : R)).attr("stroke", d => pk(d) ? "var(--ink)" : "var(--paper)").attr("stroke-width", d => pk(d) ? 2.6 : 1).style("opacity", op);
        const lab = state.pickedSectors.length <= 8 ? sectors.filter(d => state.pickedSectors.includes(d.sector) && !(spot && (d === topSec || d === botSec))) : [];
        labelG.selectAll("text").data(lab, d => d.sector).join(e => e.append("text").attr("class", "spot-label").attr("opacity", 0).call(t => t.transition().duration(300).attr("opacity", 1)), u => u, x => x.remove())
          .attr("x", d => nodes.find(n => n.sec === d).x).attr("y", d => nodes.find(n => n.sec === d).y - 17).attr("text-anchor", "middle")
          .text(d => `${shorten(d.sector)} ${signed0(d.change_vs_feb2020_pct)}%`);
      };
      pickListeners.push(mark);
      if (spot) g.append("g").selectAll("text").data([topSec, botSec]).join("text").attr("class", "spot-label")
        .attr("x", d => nodes.find(n => n.sec === d).x).attr("y", d => nodes.find(n => n.sec === d).y - 16).attr("text-anchor", d => d === topSec ? "end" : "start")
        .text(d => `${shorten(d.sector)} ${signed0(d.change_vs_feb2020_pct)}%`);
      return { value: n => sectors.find(d => d.sector === n), revealAll: on => { allOn = on; mark(); },
        play: () => dots.transition().delay((d, i) => i * 14).duration(750).ease(d3.easeCubicOut).attr("cy", d => d.y).style("opacity", op).on("end", (d, i, ns) => { if (i === ns.length - 1) mark(); }) };
    }

    function makeLines(svgSel, cfg) {
      const { W, H, m, names, colors } = cfg, iw = W - m.l - m.r, ih = H - m.t - m.b;
      svgSel.selectAll("*").remove(); svgSel.attr("viewBox", `0 0 ${W} ${H}`);
      const g = svgSel.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const shown = [AGG, ...names], vals = shown.flatMap(n => series.get(n).map(d => d.postings_index));
      const lo = Math.min(...vals, 100), hi = Math.max(...vals, 100);
      const x = d3.scaleUtc().domain(d3.extent(series.get(AGG), d => d.date)).range([0, iw]);
      const y = d3.scaleLinear().domain([Math.max(0, Math.floor((lo - 8) / 20) * 20), Math.ceil((hi + 8) / 20) * 20]).range([ih, 0]);
      const ticks = y.ticks(5);
      g.append("g").attr("class", "grid").call(d3.axisLeft(y).tickValues(ticks).tickSize(-iw).tickFormat("")).call(s => s.select(".domain").remove());
      g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(d3.utcYear.every(1)).tickFormat(d3.utcFormat("%Y")));
      g.append("g").attr("class", "axis").call(d3.axisLeft(y).tickValues(ticks));
      g.append("line").attr("class", "ref-line").attr("x1", 0).attr("x2", iw).attr("y1", y(100)).attr("y2", y(100));
      const line = d3.line().x(d => x(d.date)).y(d => y(d.postings_index));
      const col = n => n === AGG ? "var(--axis)" : colors[n];
      if (cfg.gap && names.length >= 2) {
        const a = series.get(names[0]), b = series.get(names[1]), k = Math.min(a.length, b.length);
        const gid = "gapg" + Math.round(Math.random() * 1e6);
        g.append("path").attr("fill", "var(--acc)").attr("opacity", 0.08).attr("d", d3.area().x((d, i) => x(a[i].date)).y0((d, i) => y(b[i].postings_index)).y1((d, i) => y(a[i].postings_index))(d3.range(k)));
      }
      const paths = shown.map(n => g.append("path").attr("fill", "none").attr("stroke", col(n)).attr("stroke-width", n === AGG ? 2.4 : 3.2).attr("stroke-linejoin", "round").attr("stroke-linecap", "round")
        .attr("stroke-dasharray", n === AGG ? "5 3" : null).attr("d", line(series.get(n))));
      const ends = shown.map(n => { const l = series.get(n)[series.get(n).length - 1]; return { n, v: l.postings_index, y: y(l.postings_index) }; }).sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
      g.selectAll("text.line-label").data(ends).join("text").attr("class", "line-label").attr("x", iw + 6).attr("y", d => d.y + 4).style("fill", d => col(d.n)).text(d => `${d.n === AGG ? "All U.S." : shorten(d.n)} ${fmt0(d.v)}`);
      const av = series.get(AGG), pk = d3.greatest(av, d => d.postings_index);
      g.append("line").attr("x1", x(pk.date)).attr("x2", x(pk.date)).attr("y1", -8).attr("y2", y(pk.postings_index)).attr("stroke", "var(--axis)").attr("stroke-dasharray", "2 3");
      g.append("circle").attr("cx", x(pk.date)).attr("cy", y(pk.postings_index)).attr("r", 4).attr("fill", "var(--paper)").attr("stroke", "var(--axis)").attr("stroke-width", 2);
      g.append("text").attr("class", "ref-text").attr("x", x(pk.date) + 7).attr("y", -1).attr("text-anchor", "start").text(`National peak ${dateFmt(pk.date)}: ${fmt0(pk.postings_index)}`);
      ends.forEach(e => g.append("circle").attr("cx", iw).attr("cy", e.y === undefined ? 0 : y(e.v)).attr("r", 4).attr("fill", col(e.n)));
      paths.forEach(p => { const L = p.node().getTotalLength(); p.attr("stroke-dasharray", `${L} ${L}`).attr("stroke-dashoffset", L); });
      return { show: () => paths.forEach((p, i) => p.attr("stroke-dashoffset", 0).attr("stroke-dasharray", shown[i] === AGG ? "5 3" : null)),
        play: () => paths.forEach((p, i) => p.transition().delay(i * 220).duration(1400).ease(d3.easeCubicOut).attr("stroke-dashoffset", 0).on("end", function () { if (shown[i] === AGG) d3.select(this).attr("stroke-dasharray", "5 3"); })) };
    }

    const linkedFor = () => [...new Set([...state.majors].flatMap(mj => D.crosswalk[mj] || []))].slice(0, MAX_LINES);
    return { render, step, bySector, colorOf, makeSwarm, makeLines, onPick: f => pickListeners.push(f), toggle: n => { togglePick(n); notifyPick(); }, picked: () => state.pickedSectors, topSec, botSec, linkedFor, upN, downN };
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
    const tsBy = d3.group(D.ts, d => d.sector); tsBy.forEach(a => a.sort((p, q) => d3.ascending(p.date, q.date)));
    function spark(sector, up) {
      const a = (tsBy.get(sector) || []).filter((_, i) => i % 4 === 0); if (a.length < 3) return `<span></span>`;
      const x = d3.scaleLinear([0, a.length - 1], [1, 99]), ext = d3.extent(a, d => d.postings_index), y = d3.scaleLinear([Math.min(ext[0], 100), Math.max(ext[1], 100)], [25, 3]);
      const d = d3.line().curve(d3.curveMonotoneX)(a.map((r, i) => [x(i), y(r.postings_index)]));
      return `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="100" y1="${y(100)}" y2="${y(100)}" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/><path d="${d}" fill="none" stroke="${up ? "#0f7a6c" : "#b3402a"}" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>`;
    }
    const hireAvg = d => { const ls = (D.crosswalk[d.major] || []).map(s => demand.bySector.get(s)).filter(Boolean); return ls.length ? d3.mean(ls, r => r.change_vs_feb2020_pct) : null; };
    let ctx = {};
    function verdict(d) {
      const beats = [], trails = [];
      (d.wage_early_career >= overall.wage_early_career ? beats : trails).push("pay");
      (d.underemployment_rate <= overall.underemployment_rate ? beats : trails).push("degree fit");
      (d.unemployment_rate <= overall.unemployment_rate ? beats : trails).push("unemployment");
      const h = hireAvg(d), join = a => a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0];
      return (beats.length ? `Beats the all-majors average on ${join(beats)}` : "Trails the all-majors average on every measure") + (trails.length && beats.length ? `; trails it on ${join(trails)}` : "") + "." +
        (h == null ? "" : ` Linked hiring ${h >= 0 ? "is up" : "is down"} ${Math.abs(h).toFixed(0)}% on average since Feb 2020.`);
    }
    function badges(d) {
      const b = [];
      if (ctx.pay === d.major) b.push("Highest pay"); if (ctx.fit === d.major) b.push("Best degree fit"); if (ctx.job === d.major) b.push("Fewest unemployed"); if (ctx.hire === d.major) b.push("Strongest hiring");
      return `<div class="sl-badges">${ctx.n < 2 ? "" : b.map(t => `<span>${t}</span>`).join("")}</div>`;
    }

    // a centred deviation bar: good values grow right (teal), bad grow left (rust)
    function devBar(value, max, good) {
      const pct = Math.min(1, Math.abs(value) / max) * 50;
      const side = good ? `left:50%` : `right:50%`;
      return `<span class="dbar"><span class="dbar-fill ${good ? "good" : "bad"}" style="${side};width:${pct}%"></span></span>`;
    }

    function stat(label, valueStr, delta, max, lowerIsBetter) {
      const good = lowerIsBetter ? delta <= 0 : delta >= 0;
      const dtxt = max === maxWage
        ? `${delta >= 0 ? "+" : "−"}${money(Math.abs(delta))}`
        : `${delta >= 0 ? "+" : "−"}${Math.abs(delta).toFixed(1)} pts`;
      return `<div class="sl-stat"><span class="sl-k">${label}</span><span class="sl-val">${valueStr}</span>` +
        devBar(delta, max, good) +
        `<span class="delta ${good ? "good" : "bad"}">${dtxt} vs avg</span></div>`;
    }

    function cardHtml(d) {
      const links = D.crosswalk[d.major] || [];
      const shown = links.slice(0, 4);
      const secs = shown.length
        ? shown.map(s => {
            const r = demand.bySector.get(s);
            const up = r.change_vs_feb2020_pct >= 0;
            return `<li class="sec"><span class="sec-name">${esc(s)}</span>` +
              spark(s, up) +
              `<span class="sec-val ${up ? "good" : "bad"}">${signed0(r.change_vs_feb2020_pct)}%</span></li>`;
          }).join("") + (links.length > shown.length ? `<li class="sec more">+${links.length - shown.length} more linked sectors</li>` : "")
        : `<li class="sec none">No close occupation sector in Indeed’s list.</li>`;
      return `<header class="sl-head">` +
        `<div class="sl-id"><h4 class="sl-major">${esc(d.major)}</h4>` +
        `<span class="sl-field"><i style="background:${FIELD_COLORS[d.field_group]}"></i>${esc(d.field_group)}</span></div>` +
        `<button type="button" class="rm" data-major="${esc(d.major)}" aria-label="Remove ${esc(d.major)} from shortlist">×</button></header>` +
        badges(d) + `<p class="sl-verdict">${verdict(d)}</p>` +
        `<div class="sl-stats">` +
        stat("Underemployed", fmt1(d.underemployment_rate) + "%", d.underemployment_rate - overall.underemployment_rate, maxUnder, true) +
        stat("Unemployed", fmt1(d.unemployment_rate) + "%", d.unemployment_rate - overall.unemployment_rate, maxUnemp, true) +
        stat("Early pay", money(d.wage_early_career), d.wage_early_career - overall.wage_early_career, maxWage, false) +
        `</div>` +
        `<div class="sl-sectors"><h5>Hiring in linked sectors <span class="sl-sub">vs Feb 2020</span></h5><ul>${secs}</ul></div>`;
    }

    function render() {
      const list = [...state.majors].map(n => fit.byName.get(n)).filter(Boolean);
      d3.select("#shortlist-empty").attr("hidden", list.length ? true : null);
      // majors already on the shortlist are marked and can't be picked twice
      d3.selectAll("#shortlist-select option.m, #major-select option.m")
        .property("disabled", d => state.majors.has(d))
        .text(d => state.majors.has(d) ? d + " (added)" : d);
      cards.style("display", list.length ? null : "none");
      const best = (arr, f, dir) => arr.length ? arr.reduce((p, q) => (dir > 0 ? f(q) > f(p) : f(q) < f(p)) ? q : p) : null;
      const withH = list.filter(d => hireAvg(d) != null);
      ctx = { n: list.length, pay: (best(list, d => d.wage_early_career, 1) || {}).major, fit: (best(list, d => d.underemployment_rate, -1) || {}).major, job: (best(list, d => d.unemployment_rate, -1) || {}).major, hire: (best(withH, hireAvg, 1) || {}).major };
      const sel = cards.selectAll("article.sl-card").data(list, d => d.major).join("article").attr("class", "sl-card").style("--fc", d => FIELD_COLORS[d.field_group]);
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

    // Convert + Build Map 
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
    // the map ramp has a light and a dark version: pale -> teal/rust on white, deep slate -> bright teal/coral on navy
    const RAMP = { light: ["#eef3f2", "#0f7a6c", "#f4ece9", "#b3402a", "#e9eef2"], dark: ["#2b3447", "#2fc4a3", "#2b3447", "#ff6a4a", "#2b3447"] };
    const ramp = () => RAMP[document.documentElement.dataset.theme === "dark" ? "dark" : "light"];
    function color(change) {
      const r = ramp();
      if (change == null || isNaN(change)) return r[4];
      const t = Math.min(1, Math.abs(change) / M);
      return change >= 0 ? d3.interpolateRgb(r[0], r[1])(t) : d3.interpolateRgb(r[2], r[3])(t);
    }
    const valueAt = (abbr, i) => { const s = seriesByAbbr.get(abbr); return s ? s[i] : null; };

    // 3D prism map (js/map3d.js), created the first time the reader switches to it
    let map3d = null, mode3d = false;

    // State Selection
    let di = dates.length - 1;      // slider position
    const selected = [];            // ordered abbrs
    const colorMap = new Map();
    function assignColors() {
      [...colorMap.keys()].forEach(k => { if (!selected.includes(k)) colorMap.delete(k); });
      selected.forEach(a => { if (!colorMap.has(a)) { const used = new Set(colorMap.values()); colorMap.set(a, LINE_COLORS.find(c => !used.has(c)) || LINE_COLORS[0]); } });
    }

    /* --- choropleth --- */
    // Draw The Map --> Converting LL 
    const MW = 960, MH = 600;
    svg.attr("viewBox", `0 0 ${MW} ${MH}`);
    const proj = d3.geoAlbersUsa().fitSize([MW, MH], statesFC);
    const path = d3.geoPath(proj);

    function stateTip(f) {
      const s = byFips.get(f.id); if (!s) return "";
      const idx = valueAt(s.abbr, di), chg = idx != null ? idx - 100 : null;
      return `<b>${esc(s.name)}</b>` +
        (chg != null ? `<span class="tv ${chg >= 0 ? "up" : "dn"}">${signed0(chg)}% <small>vs Feb 2020</small></span>` : "") +
        `<span>${dateFmt(dates[di])}</span>` +
        `<span class="th">${selected.includes(s.abbr) ? "Selected · click to remove" : "Click to compare"}</span>`;
    }

    // Clickable State
    const view = svg.append("g").attr("class", "zoom-layer");
    const paths = view.append("g").selectAll("path").data(statesFC.features, d => d.id).join("path")
      .attr("class", "state").attr("d", path).style("cursor", "pointer")
      .on("mousemove", (e, f) => showTip(stateTip(f), e))
      .on("mouseenter", function () { d3.select(this).raise().classed("hover", true); })
      .on("mouseleave", function () { hideTip(); d3.select(this).classed("hover", false); })
      .on("click", (e, f) => { const s = byFips.get(f.id); if (s) toggleState(s.abbr); });
    view.append("path").attr("d", path(outline)).attr("class", "state-outline").style("pointer-events", "none");

    const tagG = view.append("g").attr("class", "tags");
    let zk = 1;
    function renderMap() {
      paths.attr("fill", f => { const s = byFips.get(f.id); return color(s ? (() => { const v = valueAt(s.abbr, di); return v != null ? v - 100 : null; })() : null); })
        .classed("sel", f => { const s = byFips.get(f.id); return s && selected.includes(s.abbr); })
        .style("stroke", f => { const s = byFips.get(f.id); return s && selected.includes(s.abbr) ? colorMap.get(s.abbr) : null; })
        .style("stroke-width", f => { const s = byFips.get(f.id); return s && selected.includes(s.abbr) ? 3 : null; });
      paths.filter(f => { const s = byFips.get(f.id); return s && selected.includes(s.abbr); }).raise();
      const tags = tagG.selectAll("g.state-tag").data(selected, a => a).join(e => { const g = e.append("g").attr("class", "state-tag"); g.append("circle").attr("r", 12); g.append("text").attr("dy", "0.35em"); return g; });
      tags.attr("transform", a => { const f = statesFC.features.find(ft => ft.id === byAbbr.get(a).fips), [cx, cy] = path.centroid(f); return `translate(${cx},${cy}) scale(${1 / zk})`; });
      tags.select("circle").attr("fill", a => colorMap.get(a)).attr("stroke", "var(--paper)").attr("stroke-width", 2); tags.select("text").text(a => a);
      tagG.raise(); focusG.raise();
      d3.select("#map-hint").classed("gone", selected.length > 0);
      renderFocus();
      if (map3d && mode3d) map3d.update();
    }

    // guided step: spotlight the strongest and weakest state with direct labels
    let focus = [];
    const focusG = view.append("g").style("pointer-events", "none");
    function renderFocus() {
      focusG.selectAll("*").remove();
      focus.forEach((abbr, k) => {
        const s = byAbbr.get(abbr), f = statesFC.features.find(ft => ft.id === s.fips);
        if (!f) return;
        const [cx, cy] = path.centroid(f), v = di === dates.length - 1 ? s.change_vs_feb2020_pct : valueAt(abbr, di) - 100;   // latest figure matches the headline
        const flip = cx > MW * 0.7;                         // labels near the right edge point back into the map
        const dx = flip ? -64 : 70, dy = k === 0 ? -56 : 58, tx = cx + dx + (flip ? -6 : 6);
        focusG.append("line").attr("x1", cx).attr("y1", cy).attr("x2", cx + dx).attr("y2", cy + dy).attr("stroke", "var(--ink)");
        const t = focusG.append("text").attr("x", tx).attr("y", cy + dy).attr("text-anchor", flip ? "end" : "start").attr("paint-order", "stroke").attr("stroke", "var(--paper)").attr("stroke-width", 4).attr("stroke-linejoin", "round");
        t.append("tspan").attr("font-size", 15).attr("font-weight", 700).text(s.name);
        t.append("tspan").attr("x", tx).attr("dy", "1.3em").attr("font-size", 13).attr("fill", v >= 0 ? "var(--up)" : "var(--dn)").attr("font-weight", 700).text(`${signed0(v)}% vs Feb 2020`);
      });
    }

    /* --- zoom and pan (ctrl/⌘ + scroll, pinch, +/- buttons, drag when zoomed) --- */
    const zoom = d3.zoom().scaleExtent([1, 8]).translateExtent([[-MW * 0.3, -MH * 0.3], [MW * 1.3, MH * 1.3]]).extent([[0, 0], [MW, MH]])
      .filter(e => e.type === "wheel" ? (e.ctrlKey || e.metaKey) : (!e.ctrlKey && !e.button))
      .on("zoom", e => {
        view.attr("transform", e.transform); zk = e.transform.k;
        focusG.style("opacity", zk > 1.35 ? 0 : 1);
        tagG.selectAll("g.state-tag").each(function (a) { const f = statesFC.features.find(ft => ft.id === byAbbr.get(a).fips), [cx, cy] = path.centroid(f); d3.select(this).attr("transform", `translate(${cx},${cy}) scale(${1 / zk})`); });
        d3.select("#zoom-reset").classed("on", zk > 1.01);
      });
    svg.call(zoom).on("dblclick.zoom", null);
    d3.select("#zoom-in").on("click", () => mode3d ? map3d.dolly(1 / 1.25) : svg.transition().duration(300).call(zoom.scaleBy, 1.6));
    d3.select("#zoom-out").on("click", () => mode3d ? map3d.dolly(1.25) : svg.transition().duration(300).call(zoom.scaleBy, 1 / 1.6));
    d3.select("#zoom-reset").on("click", () => mode3d ? map3d.reset(true) : svg.transition().duration(400).call(zoom.transform, d3.zoomIdentity));
    // whenever the reader scrolls away from this screen, put the map back in the middle at default zoom
    if ("IntersectionObserver" in window) new IntersectionObserver(es => es.forEach(e => {
      if (e.intersectionRatio < 0.12) { svg.interrupt().call(zoom.transform, d3.zoomIdentity); if (map3d) map3d.reset(false); }
    }), { threshold: [0, 0.12, 0.5] }).observe(document.getElementById("map"));
    // a click on a state that is not selected zooms nothing; double-click zooms to the point
    svg.on("dblclick", e => { const [x, y] = d3.pointer(e); svg.transition().duration(350).call(zoom.scaleBy, 1.8, [x, y]); });

    /* --- legend --- */
    const drawLegend = () => { const r = ramp();
      d3.select("#map-legend").html(
        `<div class="leg-scale" style="background:linear-gradient(to right, ${r[3]} 0%, ${r[0]} 50%, ${r[1]} 100%)"></div>` +
        `<div class="leg-labels"><span>${signed0(-M)}%</span><span>no change</span><span>+${M}%</span></div>`); };
    drawLegend();

    /* --- 2D map / 3D prism map toggle --- */
    const mapSec = d3.select("#map"), zoomHint = d3.select(".zoomctl span");
    const hint2d = zoomHint.html(), note3d = d3.select(".map-key").append("p").attr("class", "leg3d").attr("hidden", true)
      .text("Each column rises from its state. Height is the postings index, and the ruler reads it. The pale plane is the February 2020 level: teal above it, rust below. Double-click for a top-down view.");
    function setView3d(on) {
      if (on && !map3d) {
        map3d = typeof window.createMap3D === "function" ? window.createMap3D({
          container: document.getElementById("map3d"), statesFC, proj, path, MW, MH, byFips, byAbbr, valueAt, getDi: () => di, color, selected, colorMap,
          toggleState: a => toggleState(a), stateTip, showTip, hideTip
        }) : null;
        if (!map3d) { d3.select("#map-lead").text("The 3D view needs WebGL, which this browser could not start. The flat map still works."); return; }
      }
      mode3d = on;
      d3.select("#view-2d").attr("aria-pressed", !on); d3.select("#view-3d").attr("aria-pressed", on);
      mapSec.classed("v3d", on); note3d.attr("hidden", on ? null : true);
      zoomHint.html(on ? "Drag to rotate<br>Ctrl + scroll" : hint2d);
      if (on) { hideTip(); map3d.show(); map3d.update(); } else if (map3d) map3d.hide();
    }
    d3.select("#view-2d").on("click", () => setView3d(false));
    d3.select("#view-3d").on("click", () => setView3d(true));

    /* --- linked trend chart --- */
    const tsvg = d3.select("#trend-svg");
    let TW = 460, TH = 300, tm = { t: 14, r: 92, b: 26, l: 40 };
    let tiw = TW - tm.l - tm.r, tih = TH - tm.t - tm.b;
    tsvg.attr("viewBox", `0 0 ${TW} ${TH}`);
    const tg = tsvg.append("g").attr("transform", `translate(${tm.l},${tm.t})`);
    const tx = d3.scaleUtc().domain(d3.extent(dates)).range([0, tiw]);
    const ty = d3.scaleLinear().range([tih, 0]);
    const tgrid = tg.append("g").attr("class", "grid");
    const txAxis = tg.append("g").attr("class", "axis");
    const tyAxis = tg.append("g").attr("class", "axis");
    const tbase = tg.append("line").attr("class", "ref-line").attr("x1", 0).attr("x2", tiw);
    const marker = tg.append("line").attr("class", "date-marker").attr("y1", 0).attr("y2", tih);
    const tlines = tg.append("g"), tlabels = tg.append("g"), natG = tg.append("g");
    const tline = d3.line().defined(d => d.v != null).x((d, i) => tx(dates[i])).y(d => ty(d.v));
    natG.append("path").attr("class", "nat-line");
    function layoutTrend(w, h, margins) {
      TW = w; TH = h; tm = margins; tiw = TW - tm.l - tm.r; tih = TH - tm.t - tm.b;
      tsvg.attr("viewBox", `0 0 ${TW} ${TH}`); tg.attr("transform", `translate(${tm.l},${tm.t})`);
      tx.range([0, tiw]); ty.range([tih, 0]);
      txAxis.attr("transform", `translate(0,${tih})`).call(d3.axisBottom(tx).ticks(d3.utcYear.every(1)).tickFormat(d3.utcFormat("%Y")));
      tbase.attr("x2", tiw); marker.attr("y2", tih);
    }
    layoutTrend(TW, TH, tm);

    function renderTrend() {
      const has = selected.length > 0;
      d3.select("#trend-wrap").attr("hidden", has ? null : true); d3.select("#expand-trend").attr("hidden", has ? null : true);
      if (!has && typeof expanded !== "undefined" && expanded) setExpanded(false);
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
      const box = d3.select("#trend-legend");
      box.html("");
      if (!selected.length) return;
      box.append("span").attr("class", "fchip nat").html(`National <em>${signed1(national[di] - 100)}%</em>`);
      selected.forEach(a => {
        const chg = (valueAt(a, di) ?? 100) - 100;
        box.append("span").attr("class", "fchip").html(`<i style="background:${colorMap.get(a)}"></i>${esc(byAbbr.get(a).name.length > 12 ? byAbbr.get(a).abbr : byAbbr.get(a).name)} <em style="color:${chg >= 0 ? "var(--up)" : "var(--dn)"}">${signed0(chg)}%</em><button type="button" aria-label="Remove ${esc(byAbbr.get(a).name)}" data-a="${a}">×</button>`);
      });
      box.selectAll("button").on("click", function () { toggleState(this.dataset.a); });
    }

    function renderAll() { renderMap(); renderTrend(); renderLegendList(); updateSlider(); }

    function toggleState(abbr) {
      const i = selected.indexOf(abbr);
      if (i >= 0) selected.splice(i, 1); else selected.push(abbr);
      assignColors();
      renderAll();
    }

    /* --- expand the selected-states graph into a large view --- */
    const detail = d3.select("#map .detail"), expBtn = d3.select("#expand-trend");
    let expanded = false;
    function setExpanded(on) {
      expanded = on;
      detail.classed("expanded", on); expBtn.text(on ? "✕ Close" : "⤢ Expand");
      if (on) layoutTrend(1040, 520, { t: 20, r: 150, b: 34, l: 52 }); else layoutTrend(460, 300, { t: 14, r: 92, b: 26, l: 40 });
      renderTrend();
    }
    expBtn.on("click", () => setExpanded(!expanded));
    document.addEventListener("mousedown", e => { if (expanded && !e.target.closest("#map .detail")) setExpanded(false); });
    addEventListener("keydown", e => { if (e.key === "Escape" && expanded) setExpanded(false); });
    // in the large view, hovering the chart scrubs the date (the map and the chips follow)
    tsvg.on("mousemove", function (e) {
      if (!expanded) return;
      const pt = this.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(this.getScreenCTM().inverse()), t = tx.invert(p.x - tm.l);
      if (t < dates[0] || t > dates[dates.length - 1]) return;
      const i = d3.bisectCenter(dates, t); if (i === di) return; di = i;
      renderMap(); renderLegendList(); updateSlider(); marker.attr("x1", tx(dates[di])).attr("x2", tx(dates[di]));
    });

    /* --- controls --- */
    const sel = d3.select("#state-select");
    sel.selectAll("option.s").data([...D.states].sort((a, b) => d3.ascending(a.name, b.name)))
      .join("option").attr("class", "s").attr("value", d => d.abbr).text(d => d.name);
    sel.on("change", function () { const v = this.value; this.value = ""; if (v) toggleState(v); });
    d3.select("#clear-states").on("click", () => { selected.length = 0; assignColors(); renderAll(); });
    const setSel = list => { selected.length = 0; list.forEach(a => selected.push(a)); assignColors(); renderAll(); };
    d3.select("#qp-top").on("click", () => setSel(ranked.slice(0, 3).map(d => d.abbr)));
    d3.select("#qp-bot").on("click", () => setSel(ranked.slice(-3).map(d => d.abbr)));
    /* --- playback: slow by default, adjustable, and it eases down around the low point and the peak --- */
    const last = dates.length - 1;
    const trough = d3.leastIndex(national.slice(0, 80), v => v ?? Infinity);          // national low point, within the first 80 weeks
    const peakAt = d3.leastIndex(national, v => v == null ? Infinity : -v);          // national peak
    const MILES = [trough, peakAt];
    const BASE_MS = 20000;                                                           // one full pass at 1x speed
    let speed = 1, timer = null;
    const playBtn = d3.select("#date-play");
    const stopPlay = () => { if (timer) { timer.stop(); timer = null; } playBtn.text("▶"); };
    function showDate() { renderMap(); renderLegendList(); updateSlider(); marker.attr("x1", tx(dates[di])).attr("x2", tx(dates[di])); updateNote(); }
    function updateNote() {
      const near = i => Math.abs(di - i) <= 8, pct = v => Math.round(v);
      const note = near(trough) ? `Low point (${dateFmt(dates[trough])}): national postings fell to ${pct(national[trough])}% of their February 2020 level.`
        : near(peakAt) ? `Peak (${dateFmt(dates[peakAt])}): national postings hit ${pct(national[peakAt])}, ${pct(national[peakAt] - 100)}% above February 2020.`
        : di === last ? `Latest (${dateFmt(dates[last])}): national postings are ${signed0(national[last] - 100)}% against February 2020.` : "";
      d3.select("#date-note").text(note);
    }
    playBtn.on("click", () => {
      if (timer) { stopPlay(); return; }
      if (di >= last) di = 0;
      playBtn.text("❚❚");
      let pos = di, prev = null;
      timer = d3.timer(() => {
        const now = performance.now(), dt = prev == null ? 16 : Math.min(80, now - prev); prev = now;
        const ease = MILES.some(m => Math.abs(pos - m) < 7) ? 0.5 : 1;            // slow down so the big moments are easy to see
        pos = Math.min(last, pos + dt * last / BASE_MS * speed * ease);
        const n = Math.round(pos);
        if (n !== di) { di = n; showDate(); }
        if (pos >= last) stopPlay();
      });
    });
    d3.selectAll(".speed button").on("click", function () {
      speed = +this.dataset.s; d3.selectAll(".speed button").attr("aria-pressed", function () { return +this.dataset.s === speed; });
    });
    const jump = i => { stopPlay(); di = i; showDate(); };
    d3.select("#jump-low").on("click", () => jump(trough)); d3.select("#jump-peak").on("click", () => jump(peakAt)); d3.select("#jump-now").on("click", () => jump(last));

    const slider = d3.select("#date-slider").attr("max", dates.length - 1).attr("value", di);
    function updateSlider() {
      slider.property("value", di);
      d3.select("#date-label").text(dateFmt(dates[di]));
    }
    slider.on("input", function () { stopPlay(); di = +this.value; renderMap(); renderLegendList(); marker.attr("x1", tx(dates[di])).attr("x2", tx(dates[di])); d3.select("#date-label").text(dateFmt(dates[di])); updateNote(); });

    // lead copy, computed from the data
    const ranked = [...D.states].sort((a, b) => d3.descending(a.change_vs_feb2020_pct, b.change_vs_feb2020_pct));
    const nat = ranked.length ? national[dates.length - 1] - 100 : 0;
    d3.select("#map-lead").text(
      `${ranked[0].name} leads at ${signed0(ranked[0].change_vs_feb2020_pct)}% against February 2020, while ${ranked[ranked.length - 1].name} trails at ${signed0(ranked[ranked.length - 1].change_vs_feb2020_pct)}%. Nationally, postings are ${signed1(nat)}%.`);

    renderAll();
    focus = [ranked[0].abbr, ranked[ranked.length - 1].abbr]; renderMap();
    // light / dark switch (js/theme.js): repaint the map ramp, its legend and the 3D scene
    document.addEventListener("themechange", () => { drawLegend(); renderMap(); renderLegendList(); if (map3d) map3d.setTheme(); });
    return { stage() {} };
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
    initHero(H);
    d3.select("#latest-date").text(D.meta.indeed_latest_date);

    fitView = initFit(D, updateAll);
    demandView = initDemand(D, updateAll);
    listView = initShortlist(D, fitView, demandView);
    fitView.render(false);
    demandView.render();
    listView.render();
    const mapView = initMap(D);
    // what each "next" card says about the screen it leads to, from the same data
    { const nm = s => s.length > 22 ? s.slice(0, 21) + "…" : s, row = (a, v) => `<span>${esc(nm(a))} <i class="${v >= 0 ? "up" : "dn"}">${v >= 0 ? "▲" : "▼"} ${Math.abs(v).toFixed(0)}%</i></span>`;
      const sec = D.sectors.filter(d => d.sector !== AGG).sort((a, b) => b.change_vs_feb2020_pct - a.change_vs_feb2020_pct), st = [...D.states].sort((a, b) => b.change_vs_feb2020_pct - a.change_vs_feb2020_pct);
      tease("hiring", row(sec[0].sector, sec[0].change_vs_feb2020_pct) + row(sec[sec.length - 1].sector, sec[sec.length - 1].change_vs_feb2020_pct));
      if (st.length) tease("map", row(st[0].name, st[0].change_vs_feb2020_pct) + row(st[st.length - 1].name, st[st.length - 1].change_vs_feb2020_pct));
      const n = D.majors.find(d => d.major === "Nursing"), cj = D.majors.find(d => d.major === "Criminal Justice");
      if (n && cj) tease("fit", `<span>Nursing <i class="up">${n.underemployment_rate.toFixed(0)}%</i> vs Criminal Justice <i class="dn">${cj.underemployment_rate.toFixed(0)}%</i></span><span>not using their degree</span>`);
      tease("shortlist", `<span>Up to six majors, side by side</span>`);
      tease("data", `<span>Sources, limits and caveats</span>`); }
    // guided steps in parts 2-4 (story.js announces which step is active)
    const onPartStep = (part, fn) => {
      document.addEventListener('partstep', e => { if (e.detail.part === part) fn(e.detail.step); });
      fn((window.__partStep || {})[part] || 0);
    };
    demandView.step(3);
    document.querySelectorAll('#demand-seg .seg-btn').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('#demand-seg .seg-btn').forEach(x => x.classList.toggle('is-on', x === b));
      demandView.step(b.dataset.v === 'time' ? 4 : 3);
    }));
    fitView.stage(0);
    window.__demand = demandView;
    window.__DATA = { sectors: D.sectors, ts: D.ts };
    document.dispatchEvent(new Event('dataready'));
    window.__ready = true;
  }).catch(err => {
    console.error(err);
    d3.select("main").insert("div", ":first-child").attr("class", "wrap").append("p").attr("class", "empty")
      .text("The data could not be loaded. Open this folder with a local web server (for example `python3 -m http.server`) and reload.");
  });
})();
