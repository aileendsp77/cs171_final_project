/* Hiring story: one wide chart per chapter, joined by a vertical market line.
 * The line is the real national postings index (time runs down the page, value runs left to right).
 * It draws as you scroll and carries a quote chip at every chapter. Presentation only. */
(function () {
  "use strict";
  const UP = "var(--up)", DN = "var(--dn)", INK = "var(--ink)", GREY = "var(--dot)";
  const sg = (v, dp = 0) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(dp) + "%";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = () => matchMedia("(max-width: 900px)").matches;
  const W = 700;
  const chaps = [...document.querySelectorAll("#hiring .chap")];
  let D = null, built = false, line = null, chips = [];

  /* beeswarm-ish strip: dots stack up/down so none overlap */
  function strip(vals, x, y0, r) {
    const placed = [];
    return vals.map(d => {
      const px = x(d.v);
      for (let k = 0; k < 40; k++) {
        const py = y0 + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (r * 2 + 0.8);
        if (placed.every(p => Math.hypot(p[0] - px, p[1] - py) >= r * 2 + 0.8)) { placed.push([px, py]); return { ...d, x: px, y: py }; }
      }
      return { ...d, x: px, y: y0 };
    });
  }
  const dots = (g, pts, fill, y0) => {
    const c = g.selectAll("circle").data(pts).join("circle").attr("cx", d => d.x).attr("cy", y0).attr("r", 6).attr("fill", fill).attr("fill-opacity", 0);
    return () => c.transition().delay((d, i) => reduce ? 0 : i * 16).duration(reduce ? 0 : 700).ease(d3.easeCubicOut).attr("cy", d => d.y).attr("fill-opacity", .9);
  };
  const axis = (svg, x, y) => {
    const g = svg.append("g").attr("transform", `translate(0,${y})`);
    g.append("line").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("stroke", "#0e142030");
    x.ticks(7).forEach(t => {
      svg.append("line").attr("x1", x(t)).attr("x2", x(t)).attr("y1", 14).attr("y2", y).attr("stroke", t === 0 ? "#0e142040" : "#0e14200f");
      g.append("text").attr("x", x(t)).attr("y", 17).attr("text-anchor", "middle").text((t > 0 ? "+" : t < 0 ? "−" : "") + Math.abs(t) + "%");
    });
  };
  const dash = p => { const L = p.node().getTotalLength(); p.attr("stroke-dasharray", L).attr("stroke-dashoffset", L); return L; };

  function build() {
    if (built || !D) return; built = true;
    const sectors = D.sectors.filter(d => d.sector !== "All US postings"), agg = D.sectors.find(d => d.sector === "All US postings");
    const all = sectors.map(d => ({ n: d.sector, v: d.change_vs_feb2020_pct })).sort((a, b) => a.v - b.v);
    const lo = d3.min(all, d => d.v), hi = d3.max(all, d => d.v);
    const x = d3.scaleLinear([Math.floor((lo - 8) / 20) * 20, Math.ceil((hi + 8) / 20) * 20], [20, W - 20]);
    const pts = strip(all, x, 78, 6);
    const play = {}, S = i => d3.select("#mini-" + i);
    const up = all.filter(d => d.v >= 0).length, dn = all.length - up, avg = agg ? agg.change_vs_feb2020_pct : d3.mean(all, d => d.v);
    const grp = d3.group(D.ts, d => d.sector), nat = (grp.get("All US postings") || []).map(d => d.postings_index);
    const peak = d3.max(nat), now = nat[nat.length - 1];

    // the same beeswarm and line chart as the explorer, one stage of it per chapter
    const dm = window.__demand, SWM = { W: 780, H: 330, m: { t: 52, r: 26, b: 52, l: 26 }, R: 8 };
    [0, 1, 2, 3].forEach(i => { const v = dm.makeSwarm(S(i), { ...SWM, stage: i, reveal: i === 0 }); play[i] = v.play; if (i === 0) intro(v); });
    function intro(v) {
      const box = document.querySelector(".pills[data-for='0']"); if (!box) return;
      const names = ["Nursing", "Software Development", "Marketing", "Retail", "Education & Instruction", "Civil Engineering", "Banking & Finance", "Data & Analytics"].filter(n => v.value(n));
      const short = { "Education & Instruction": "Education", "Software Development": "Software Dev." };
      box.innerHTML = `<span class="hint"><i></i>Pick a field to see its dot</span>` + names.map(n => `<button type="button" class="fpill" data-n="${n}">${short[n] || n}</button>`).join("") + `<button type="button" class="fpill all" data-n="*">Color all ${all.length}</button><span class="carry"></span>`;
      let allOn = false;
      box.addEventListener("click", e => { const b = e.target.closest(".fpill"); if (!b) return;
        if (b.dataset.n === "*") { allOn = !allOn; v.revealAll(allOn); b.classList.toggle("on", allOn); b.textContent = allOn ? "Reset colors" : `Color all ${all.length}`; } else dm.toggle(b.dataset.n); });
      const sync = () => { const list = dm.picked();
        box.querySelector(".hint").style.display = list.length ? "none" : "";
        box.querySelector(".carry").textContent = list.length ? "Your picks stay highlighted in the next steps →" : "";
        box.querySelectorAll(".fpill").forEach(b => { const n = b.dataset.n; if (n === "*") return;
          const on = list.includes(n), d = v.value(n); b.classList.toggle("on", on); b.classList.toggle("up", on && d.change_vs_feb2020_pct >= 0); b.classList.toggle("dn", on && d.change_vs_feb2020_pct < 0);
          b.innerHTML = (short[n] || n) + (on ? ` <b>${d.change_vs_feb2020_pct >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(d.change_vs_feb2020_pct))}%</b>` : ""); }); };
      dm.onPick(sync); sync();
    }
    const LM = { W: 780, H: 340, m: { t: 30, r: 160, b: 34, l: 46 } };
    const LCOL = ["#0072B2", "#D55E00", "#CC79A7", "#B8860B", "#7F6AB8", "#17A2B8", "#8C564B", "#e0a800"];
    let roads = null;
    const drawRoads = animate => {
      const base = [dm.topSec.sector, dm.botSec.sector], extra = dm.picked().filter(n => !base.includes(n) && grp.get(n)).slice(0, 6), names = [...base, ...extra];
      const colors = { [dm.topSec.sector]: UP, [dm.botSec.sector]: DN }; extra.forEach((n, i) => colors[n] = LCOL[i % LCOL.length]);
      roads = dm.makeLines(S(4), { ...LM, names, colors, gap: true }); if (animate) roads.play(); else roads.show();
    };
    const colorFor = n => { const base = [dm.topSec.sector, dm.botSec.sector]; if (n === base[0]) return UP; if (n === base[1]) return DN; const ex = dm.picked().filter(m => !base.includes(m)); return LCOL[Math.max(0, ex.indexOf(n)) % LCOL.length]; };
    const follow = () => document.querySelectorAll(".follow").forEach(box => {
      const ch4 = box.dataset.for === "3", p = dm.picked();
      box.innerHTML = (p.length ? `<span class="lbl">Following</span>` : `<span class="hint"><i></i>${ch4 ? "Click any dot to follow that sector over time" : "Nothing followed yet. Click dots in step 4 to add lines"}</span>`) +
        p.map(n => `<span class="fchip"><i style="background:${ch4 ? "var(--ink)" : colorFor(n)}"></i>${n.length > 26 ? n.slice(0, 25) + "…" : n}<button type="button" aria-label="Stop following ${n}" data-n="${n.replace(/"/g, "&quot;")}">×</button></span>`).join("") +
        (p.length && ch4 ? `<span class="lbl">→ see the lines in step 5</span>` : "");
    });
    document.addEventListener("click", e => { const b = e.target.closest(".fchip button"); if (b) dm.toggle(b.dataset.n); });
    follow(); dm.onPick(follow);
    drawRoads(false); play[4] = () => drawRoads(true);
    dm.onPick(() => { if (chaps[4].classList.contains("in")) drawRoads(false); else drawRoads(false); });
    { const LC = ["#0072B2", "#D55E00", "#009E73", "#CC79A7", "#B8860B", "#7F6AB8", "#17A2B8", "#8C564B"];
      let names = dm.linkedFor(); if (names.length < 3) names = [dm.topSec.sector, dm.botSec.sector, ...all.filter(d => d.v > 0 && d.v < 40).slice(0, 3).map(d => d.n)];
      names = names.filter(n => grp.get(n));
      const colors = {}; names.forEach((n, i) => colors[n] = LC[i % LC.length]);
      play[5] = dm.makeLines(S(5), { ...LM, names, colors }).play; }

    // chapter reveal
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; io.unobserve(e.target); e.target.classList.add("in");
      const i = chaps.indexOf(e.target); setTimeout(() => play[i] && play[i](), 250);
    }), { rootMargin: "0px 0px -22% 0px", threshold: 0.15 });
    chaps.forEach(c => io.observe(c));

    // quote chip text, one per chapter
    const hiN = all[all.length - 1], loN = all[0];
    window.__chipText = [
      `${all.length} SECTORS`,
      `<span class="u">▲ ${up}</span> · <span class="d">▼ ${dn}</span>`,
      `ALL U.S. <span class="${avg >= 0 ? "u" : "d"}">${sg(avg, 1)}</span>`,
      `<span class="u">${sg(hiN.v)}</span> / <span class="d">${sg(loN.v)}</span>`,
      `PEAK ${Math.round(peak)} → NOW ${Math.round(now)}`,
      `47 MARKETS`.replace("47", all.length)
    ];
    window.__natSeries = nat;
    market();
  }

  /* the market line: the national index turned on its side and run down the page */
  function market() {
    const wrap = document.getElementById("story-wrap"), svg = d3.select("#vline"), nat = window.__natSeries || [];
    if (!wrap || nat.length < 10) return;
    svg.selectAll("*").remove();
    const H = wrap.clientHeight, nr = narrow(), gw = nr ? 28 : 170, xl = nr ? 6 : 26, xr = nr ? 22 : 144, top = 8, bot = H - 100;
    svg.attr("viewBox", `0 0 ${gw} ${H}`).attr("preserveAspectRatio", "none");
    const wr = wrap.getBoundingClientRect();
    // anchors: one node per chapter, alternating sides so the line zig-zags down the page
    const anchors = chaps.map((ch, i) => ({ x: i % 2 ? xr : xl, y: ch.getBoundingClientRect().top - wr.top + 34 }));
    const pts = [[xl, top]], stops = [{ x: xl, y: top }, ...anchors, { x: chaps.length % 2 ? xr : xl, y: bot }];
    const m = nat.length, amp = nr ? 3 : 11, smooth = t => t * t * (3 - 2 * t);
    for (let k = 0; k < stops.length - 1; k++) {
      const a = stops[k], b = stops[k + 1], off = Math.floor(k * m / stops.length), seg = nat.slice(off, off + 40);
      const tr = d3.scaleLinear([0, seg.length - 1], [seg[0], seg[seg.length - 1]]), dev = seg.map((v, j) => v - tr(j)), mx = d3.max(dev, Math.abs) || 1;
      for (let j = 1; j <= 36; j++) { const t = j / 36, w = (dev[Math.min(seg.length - 1, Math.round(t * (seg.length - 1)))] / mx) * amp * Math.sin(Math.PI * t);
        pts.push([a.x + (b.x - a.x) * smooth(t) + w, a.y + (b.y - a.y) * t]); }
    }
    const gen = d3.line().curve(d3.curveMonotoneY);
    // chart-style gridlines along the gutter, like the price axis of a trading chart
    for (let gy = 60; gy < H - 60; gy += 90) svg.append("line").attr("x1", 0).attr("x2", gw).attr("y1", gy).attr("y2", gy).attr("stroke", "#0e14200d");
    svg.append("path").attr("class", "gh").attr("d", gen(pts));
    const defs = svg.append("defs");
    const gr = defs.append("linearGradient").attr("id", "vfill").attr("x1", 0).attr("x2", 1).attr("y1", 0).attr("y2", 0);
    gr.append("stop").attr("offset", 0).attr("stop-color", UP).attr("stop-opacity", 0.0); gr.append("stop").attr("offset", 1).attr("stop-color", UP).attr("stop-opacity", 0.2);
    const clip = defs.append("clipPath").attr("id", "vclip").append("rect").attr("x", -20).attr("y", 0).attr("width", gw + 60).attr("height", 0);
    const area = d3.area().curve(d3.curveMonotoneY).y(d => d[1]).x0(0).x1(d => d[0]);
    svg.append("path").attr("d", area(pts)).attr("fill", "url(#vfill)").attr("clip-path", "url(#vclip)");
    const cross = svg.append("line").attr("class", "cross").attr("x1", 0).attr("x2", gw + 18).attr("y1", top).attr("y2", top).attr("clip-path", "none");
    svg.append("path").attr("class", "ln").attr("d", gen(pts)).attr("clip-path", "url(#vclip)");
    const nodes = anchors.map((a, i) => {
      const g = svg.append("g").attr("class", "nd-g");
      g.append("line").attr("class", "leader").attr("x1", a.x + (a.x > gw / 2 ? 18 : 18)).attr("x2", gw + 16).attr("y1", a.y).attr("y2", a.y);
      const c = g.append("circle").attr("class", "nd").attr("cx", a.x).attr("cy", a.y).attr("r", nr ? 10 : 16);
      const t = g.append("text").attr("x", a.x).attr("y", a.y + (nr ? 3.6 : 5)).attr("text-anchor", "middle").attr("class", "nd-n").text(i + 1);
      return { c, t, y: a.y, g };
    });
    const head = svg.append("g").attr("class", "head").attr("transform", `translate(${pts[0][0]},${top})`);
    head.append("circle").attr("class", "ring").attr("r", 6); head.append("circle").attr("class", "dot").attr("r", 5.5);
    svg.append("circle").attr("cx", stops[stops.length - 1].x).attr("cy", bot).attr("r", 4).attr("fill", "#0e142040");
    const v = document.getElementById("vend"); if (v) v.style.left = (nr ? 34 : 190) + "px";
    market.state = { pts, clip, head, cross, nodes, wrap, top, bot, H };
    tick();
  }
  function tick() {
    const s = market.state; if (!s) return;
    const r = s.wrap.getBoundingClientRect(), vy = innerHeight * 0.55 - r.top, hy = reduce ? s.bot : Math.max(s.top, Math.min(s.bot, vy));
    // x of the line at the head's height (points run top to bottom)
    const P = s.pts; let lo = 0, hi = P.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][1] < hy) lo = m; else hi = m; }
    const t = (hy - P[lo][1]) / Math.max(0.001, P[hi][1] - P[lo][1]), hx = P[lo][0] + (P[hi][0] - P[lo][0]) * Math.max(0, Math.min(1, t));
    s.clip.attr("height", hy); s.head.attr("transform", `translate(${hx},${hy})`); s.cross.attr("x1", hx).attr("y1", hy).attr("y2", hy);
    let cur = 0, best = 1e9;
    s.nodes.forEach((nd, i) => { const on = reduce || vy >= nd.y - 2; nd.c.classed("on", on); nd.t.classed("on", on); const d = Math.abs(chaps[i].getBoundingClientRect().top + chaps[i].offsetHeight / 2 - innerHeight * 0.5); if (d < best) { best = d; cur = i; } });
    const ve = document.getElementById("vend"); if (ve) { const g = Math.max(0, Math.min(1, ((hy - s.top) / (s.bot - s.top) - 0.62) / 0.38)); ve.style.setProperty("--g", g.toFixed(3)); ve.classList.toggle("hot", g > 0.8); }
    s.nodes.forEach((nd, i) => { nd.g.classed("cur", i === cur); chaps[i].classList.toggle("cur", i === cur); });
  }
  let raf = 0; addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; tick(); }); }, { passive: true });
  let rz; const again = () => { clearTimeout(rz); rz = setTimeout(() => built && market(), 200); };
  addEventListener("resize", again); addEventListener("load", again);
  if ("ResizeObserver" in window) { const w = document.getElementById("story-wrap"); if (w) new ResizeObserver(again).observe(w); }
  const go = () => { D = window.__DATA; if (D) build(); };
  document.addEventListener("dataready", go); if (window.__DATA) go();
})();
