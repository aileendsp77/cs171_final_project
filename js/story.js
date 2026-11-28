/* Story chrome: the full-screen snapping, the ticker bar, the steppers inside each part, the notes
 * drawers, and the market line that leads from one screen to the next.
 * Presentation only; it never changes the charts or their data. Charts restage themselves when
 * this file announces a step with a 'partstep' event (see onPartStep in main.js and studio.js). */
(function () {
  "use strict";
  const screens = [...document.querySelectorAll("main > .screen")];
  const N = screens.length;
  const pad = n => String(n).padStart(2, "0");
  const sg = (v, dp = 0) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(dp) + "%";
  const UP = "var(--up)", DN = "var(--dn)";
  let cur = 0;
  window.__partStep = window.__partStep || {};
  window.goScreen = i => screens[Math.max(0, Math.min(N - 1, i))].scrollIntoView({ behavior: "smooth" });

  /* ---------- dot navigation + screen counter ---------- */
  const nav = document.getElementById("dotnav"), progress = document.getElementById("progress");
  const LABEL = ["Intro", "Hiring", "Place", "Unemployment", "Degree", "Shortlist", "Costs", "Notes"];
  screens.forEach((s, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "nb"; b.textContent = LABEL[i] || s.dataset.part || s.id;
    b.setAttribute("aria-label", "Go to " + (s.dataset.part || s.id));
    b.addEventListener("click", () => window.goScreen(i));
    nav.append(b);
  });
  function setCurrent(i) {
    cur = i;
    [...nav.children].forEach((b, k) => k === i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"));
    const on = nav.children[i]; if (on) nav.scrollTo({ left: on.offsetLeft - nav.clientWidth / 2 + on.clientWidth / 2, behavior: "smooth" });
    progress.textContent = pad(i + 1) + " / " + pad(N);
    reveal(i); if (typeof updateGlow === "function") updateGlow();
  }
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) setCurrent(screens.indexOf(e.target)); }), { rootMargin: "-50% 0px -50% 0px", threshold: 0 });
    screens.forEach(s => io.observe(s));
  }

  /* ---------- steppers: short guided steps inside each part ---------- */
  document.querySelectorAll("[data-part-steps]").forEach(box => {
    const part = box.dataset.partSteps, steps = [...box.querySelectorAll(".pstep")];
    const screen = box.closest(".screen"), idx = screens.indexOf(screen), last = steps.length - 1;
    const bar = document.createElement("div");
    bar.className = "stepper";
    bar.innerHTML = '<button type="button" class="sbtn" data-dir="-1" aria-label="Previous step">←</button>' +
      '<span class="scount mono" role="status" aria-live="polite"></span>' +
      '<button type="button" class="sbtn go" data-dir="1" aria-label="Next step">→</button>';
    box.after(bar);
    const prev = bar.querySelector('[data-dir="-1"]'), next = bar.querySelector('[data-dir="1"]'), count = bar.querySelector(".scount");
    let at = -1;
    function activate(n) {
      n = Math.max(0, Math.min(last, n));
      if (n === at) return;
      at = n;
      steps.forEach((s, i) => s.classList.toggle("is-active", i === n));
      count.textContent = `Step ${n + 1} of ${steps.length}`;
      prev.disabled = n === 0;
      next.textContent = n === last ? "Next screen ↓" : "→";
      next.classList.toggle("wide", n === last);
      window.__partStep[part] = n;
      screen._parts = screen._parts || {}; screen._parts[part] = activate;
      document.dispatchEvent(new CustomEvent("partstep", { detail: { part, step: n } }));
    }
    prev.addEventListener("click", () => activate(at - 1));
    next.addEventListener("click", () => { if (at < last) activate(at + 1); else window.goScreen(idx + 1); });
    screen._goto = activate;
    screen._step = dir => { if (dir > 0 && at === last) return false; if (dir < 0 && at === 0) return false; activate(at + dir); return true; };
    activate(0);
  });

  /* ---------- notes drawers ---------- */
  const drawers = [...document.querySelectorAll(".drawer")];
  const closeAll = () => drawers.forEach(d => d.hidden = true);
  document.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => {
    const d = document.getElementById(b.dataset.open), was = d.hidden;
    closeAll(); d.hidden = !was;
  }));
  drawers.forEach(d => d.querySelector(".dclose").addEventListener("click", () => d.hidden = true));

  /* ---------- keyboard: ↑ ↓ change screen, ← → change step ---------- */
  addEventListener("keydown", e => {
    if (e.target.closest("input, select, textarea, svg, button")) { if (e.key === "Escape") closeAll(); return; }
    if (e.key === "Escape") { closeAll(); return; }
    if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); window.goScreen(cur + 1); }
    else if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); window.goScreen(cur - 1); }
    else if (e.key === "ArrowRight" && screens[cur]._step) { e.preventDefault(); screens[cur]._step(1); }
    else if (e.key === "ArrowLeft" && screens[cur]._step) { e.preventDefault(); screens[cur]._step(-1); }
  });


  /* ---------- ticker bar + market line (need the sector data) ---------- */
  const zones = [...document.querySelectorAll(".screen .zone")];
  const SRC = ["Software Development", "Pharmacy", "Marketing", "Data & Analytics", "Retail", "Nursing", "Accounting"];
  let series = null;

  function buildTicker(D) {
    const S = D.sectors.filter(d => d.sector !== "All US postings").sort((a, b) => b.change_vs_feb2020_pct - a.change_vs_feb2020_pct);
    const agg = D.sectors.find(d => d.sector === "All US postings");
    const item = (name, v, dp) => `<span class="i"><b>${name}</b><em class="${v >= 0 ? "up" : "dn"}">${v >= 0 ? "▲" : "▼"} ${sg(v, dp)}</em></span>`;
    const html = (agg ? item("ALL U.S. POSTINGS", agg.change_vs_feb2020_pct, 1) : "") + S.map(d => item(d.sector, d.change_vs_feb2020_pct, 0)).join("");
    document.getElementById("tr").innerHTML = html + html;
  }

  // each connector gets its own chart form, so the lines between screens don't repeat
  const STYLES = ["area"];
  function buildZones() {
    if (!series) return;
    zones.forEach((el, k) => {
      if (el._live) { el._live.stop(); el._live = null; }
      el.querySelectorAll("svg, a.pill").forEach(n => n.remove());
      const si = screens.indexOf(el.closest(".screen")), w = el.clientWidth, h = el.clientHeight, last = si === N - 1, style = STYLES[k % STYLES.length];
      const src = SRC[k % SRC.length];
      const sample = name => (series.get(name) || series.get("All US postings") || []).map(d => d.postings_index).filter((_, i) => i % 4 === 0);
      const rows = sample(src);
      if (rows.length < 3 || !w) return;
      const makePill = xePill => {
        const a = document.createElement("a");
        a.className = "pill"; a.href = last ? "#hook" : "#" + screens[si + 1].id;
        a.style.left = (xePill - 8) + "px";
        a.innerHTML = last ? "Back to the top ↑" : `Next: ${el.dataset.label} ↓`;
        a.addEventListener("click", e => { e.preventDefault(); window.goScreen(last ? 0 : si + 1); });
        el.appendChild(a);
        return a;
      };
      // The intro ends with a live-style market chart instead of the squiggle (wide screens only).
      if (k === 0 && w >= 720) {
        el._p = null; el._f = null;
        buildLive(el, makePill(w * 0.86), series.get("All US postings"));
        return;
      }
      const x0 = w * 0.42, xe = w * 0.86, y = d3.scaleLinear(d3.extent(rows), [h * 0.74, h * 0.34]);
      const X = i => x0 + (xe - x0) * (i / (rows.length - 1));
      const pts = rows.map((v, i) => [X(i), y(v)]);
      const color = UP;
      const svg = d3.select(el).append("svg").attr("aria-hidden", "true");
      svg.append("path").attr("class", "gh").attr("d", d3.line()([[x0, pts[0][1]], [xe, pts[pts.length - 1][1]]]));
      const tail = [[xe, pts[pts.length - 1][1]], [xe, h]];
      let p, fill = null;
      if (style === "bars") {
        const bw = Math.max(3, (xe - x0) / rows.length * 0.55);
        const d = pts.map(q => `M${q[0]},${h} L${q[0]},${q[1]}`).join(" ");
        p = svg.append("path").attr("class", "ln").attr("stroke", color).attr("stroke-width", bw).attr("stroke-linecap", "butt").attr("opacity", .85).attr("d", d);
      } else {
        const gen = d3.line();
        if (style === "step") gen.curve(d3.curveStepAfter);
        if (style === "smooth") gen.curve(d3.curveMonotoneX);
        if (style === "dual") {
          const r2 = sample(SRC[(k + 3) % SRC.length]), y2 = d3.scaleLinear(d3.extent(r2), [h * 0.78, h * 0.4]);
          svg.append("path").attr("fill", "none").attr("stroke", "#0e142055").attr("stroke-width", 1.6)
            .attr("d", d3.line()(r2.map((v, i) => [x0 + (xe - x0) * (i / (r2.length - 1)), y2(v)])));
        }
        if (style === "area" || style === "smooth") {
          const gid = "zg" + k;
          const gr = svg.append("defs").append("linearGradient").attr("id", gid).attr("x1", 0).attr("x2", 0).attr("y1", 0).attr("y2", 1);
          gr.append("stop").attr("offset", 0).attr("stop-color", color).attr("stop-opacity", .28);
          gr.append("stop").attr("offset", 1).attr("stop-color", color).attr("stop-opacity", 0);
          fill = svg.append("path").attr("fill", `url(#${gid})`).attr("opacity", 0)
            .attr("d", d3.area().curve(style === "smooth" ? d3.curveMonotoneX : d3.curveLinear).x(q => q[0]).y0(h).y1(q => q[1])(pts));
        }
        p = svg.append("path").attr("class", "ln").attr("stroke", color).attr("d", gen([...pts, ...tail]));
        if (style === "dual") svg.append("circle").attr("cx", xe).attr("cy", pts[pts.length - 1][1]).attr("r", 4).attr("fill", color);
      }
      svg.append("circle").attr("cx", x0).attr("cy", pts[0][1]).attr("r", 4).attr("fill", "var(--ink)");
      if (!last) svg.append("circle").attr("cx", xe).attr("cy", h - 1).attr("r", 4.5).attr("fill", color);
      const L = p.node().getTotalLength();
      p.attr("stroke-dasharray", L).attr("stroke-dashoffset", L);
      el._p = p; el._L = L; el._f = fill;
      makePill(xe);
    });
    document.querySelectorAll(".stub").forEach(s => { s.style.left = (document.documentElement.clientWidth * 0.86) + "px"; });
    reveal(cur); updateGlow();
  }
  /* ---------- live-style market chart at the bottom of the intro ----------
   * Replays the real national postings index (Indeed, all U.S. postings, Feb 2020 = 100) week by
   * week. A 110-week window slides across the history and the vertical scale re-fits to what is
   * on screen, so small week-to-week moves read as spikes (the 100 baseline is always in view). A pulsing
   * dot rides the newest week. Drag the chart, or scroll sideways on a trackpad, to scrub through
   * time; autoplay pauses while you do and resumes after 5 seconds. At the end it holds on the
   * latest week, then starts over. The data is not live; it is the series used elsewhere. */
  function buildLive(el, pill, rowsAll) {
    const pts = (rowsAll || []).filter(d => d.date && d.postings_index != null).sort((a, b) => a.date - b.date);
    const NP = pts.length, WIN = 110;
    if (NP < WIN + 2) return;
    const w = el.clientWidth, h = el.clientHeight;
    const xR = w - 150, x0 = 0;                          // spans the whole width; the pill sits on top of the line
    const yTop = -66, yBot = 12;                      // data band: stays above the Next pill, below the stat cards
    const vs = pts.map(d => d.postings_index), dx = (xR - x0) / (WIN - 1);
    const y = d3.scaleLinear().range([yBot, yTop]);
    const val = f => { const i = Math.floor(f), j = Math.min(NP - 1, i + 1); return vs[i] + (vs[j] - vs[i]) * (f - i); };
    const fmtDate = d3.timeFormat("%b %-d, %Y");
    const svg = d3.select(el).insert("svg", ":first-child").attr("aria-hidden", "true");
    const defs = svg.append("defs"), id = "lv" + Math.random().toString(36).slice(2, 7);
    const clipA = defs.append("clipPath").attr("id", id + "a").append("rect").attr("x", x0 - 2).attr("width", xR - x0 + 4);
    const clipB = defs.append("clipPath").attr("id", id + "b").append("rect").attr("x", x0 - 2).attr("width", xR - x0 + 4);
    // line color follows the baseline: teal above 100, rust below; the left edge fades out
    const sg = defs.append("linearGradient").attr("id", id + "s").attr("gradientUnits", "userSpaceOnUse").attr("x1", 0).attr("x2", 0).attr("y1", yTop).attr("y2", yBot);
    const stopA = sg.append("stop").attr("stop-color", UP), stopB = sg.append("stop").attr("stop-color", DN);
    const fg = defs.append("linearGradient").attr("id", id + "f");
    fg.append("stop").attr("offset", 0).attr("stop-color", "#fff").attr("stop-opacity", 0);
    fg.append("stop").attr("offset", .12).attr("stop-color", "#fff").attr("stop-opacity", 1);
    const mk = defs.append("mask").attr("id", id + "m").attr("maskUnits", "userSpaceOnUse").attr("x", 0).attr("y", yTop - 70).attr("width", w).attr("height", h + 140);
    mk.append("rect").attr("x", 0).attr("y", yTop - 70).attr("width", w).attr("height", h + 140).attr("fill", `url(#${id}f)`);
    // transparent drag surface (below the Next pill)
    const hit = svg.append("rect").attr("x", 0).attr("y", yTop - 16).attr("width", w).attr("height", h - yTop + 16)
      .attr("fill", "transparent").style("pointer-events", "all").style("cursor", "grab").style("touch-action", "pan-y");
    const g = svg.append("g").attr("mask", `url(#${id}m)`).style("pointer-events", "none");
    svg.append("text").attr("x", 28).attr("y", yTop - 12).attr("class", "lv-cap").style("pointer-events", "none").text("U.S. job posting monitor");
    const baseLab = svg.append("text").attr("x", 28).attr("class", "lv-base").style("pointer-events", "none").text("100 = Feb 2020");
    const baseline = g.append("line").attr("x1", x0).attr("x2", xR).attr("class", "lv-baseline");
    const up = g.append("path").attr("clip-path", `url(#${id}a)`).attr("fill", UP).attr("opacity", .16);
    const dn = g.append("path").attr("clip-path", `url(#${id}b)`).attr("fill", DN).attr("opacity", .18);
    const line = g.append("path").attr("class", "lv-line").style("stroke", `url(#${id}s)`);
    const ring = g.append("circle").attr("class", "live-ring").attr("r", 5);
    const dot = g.append("circle").attr("r", 5);
    const lab = g.append("text").attr("class", "lv-val").attr("text-anchor", "start");
    const dat = g.append("text").attr("class", "lv-date").attr("text-anchor", "start");

    let lo = 95, hi = 130;                              // current vertical range, eased toward the window's range
    function fit(head, dt) {
      const i0 = Math.max(0, Math.floor(head - (WIN - 1))), i1 = Math.min(NP - 1, Math.ceil(head));
      let mn = 100, mx = 100;
      for (let i = i0; i <= i1; i++) { if (vs[i] < mn) mn = vs[i]; if (vs[i] > mx) mx = vs[i]; }
      const pad = Math.max(1.5, (mx - mn) * 0.1), tl = mn - pad, th = mx + pad;
      const k = dt == null ? 1 : 1 - Math.exp(-dt / 260);
      lo += (tl - lo) * k; hi += (th - hi) * k;
      y.domain([lo, hi]);
    }
    function draw(head) {                              // head = fractional index of the newest week shown
      const y100raw = y(100), y100 = Math.max(yTop, Math.min(yBot, y100raw)), showBase = y100raw >= yTop && y100raw <= yBot + 2;
      const i0 = head - (WIN - 1), data = [[x0, val(Math.max(0, i0))]];
      for (let i = Math.ceil(i0 + 1e-9); i < head; i++) if (i > i0 && i >= 0) data.push([xR - (head - i) * dx, vs[i]]);
      data.push([xR, val(head)]);
      const xy = data.map(q => [q[0], y(q[1])]);
      line.attr("d", d3.line()(xy));
      const area = d3.area().x(q => q[0]).y0(y100).y1(q => q[1])(xy);
      up.attr("d", area); dn.attr("d", area);
      clipA.attr("y", yTop - 80).attr("height", y100 - (yTop - 80));
      clipB.attr("y", y100).attr("height", h + 80);
      const cut = Math.max(0, Math.min(1, (y100 - yTop) / (yBot - yTop)));
      stopA.attr("offset", cut); stopB.attr("offset", cut);
      baseline.attr("y1", y100).attr("y2", y100).attr("opacity", showBase ? 1 : 0);
      baseLab.attr("y", Math.min(yBot + 10, y100 + 14)).attr("opacity", showBase ? 1 : 0);
      const v = val(head), wk = v - val(Math.max(0, head - 4)), col = v >= 100 ? UP : DN, ly = y(v);
      ring.attr("cx", xR).attr("cy", ly).style("stroke", col);
      dot.attr("cx", xR).attr("cy", ly).attr("fill", col);
      // value and date sit to the right of the dot, where the line never goes
      lab.attr("x", xR + 18).attr("y", ly + 3).style("fill", col).text(`${v.toFixed(1)} ${wk >= 0 ? "▲" : "▼"}`);
      dat.attr("x", xR + 18).attr("y", ly + 18).text(fmtDate(pts[Math.min(NP - 1, Math.round(head))].date));
    }

    const DUR = 80000, HOLD = 6000, FADE = 500, FIRST = WIN - 1, LAST = NP - 1;
    let head = FIRST, hold = 0, sinceReset = FADE, prev = null, timer = null, dragging = false, lastUser = -1e9;
    const reduce = reduceMotionLive();
    const nudge = nh => { head = Math.max(FIRST, Math.min(LAST, nh)); lastUser = performance.now(); hold = 0; if (reduce) { fit(head); draw(head); } };
    function frame(now) {
      const dt = prev == null ? 16 : Math.min(100, now - prev); prev = now;
      if (!dragging && now - lastUser > 5000) {
        if (head >= LAST) { hold += dt; if (hold > HOLD) { head = FIRST; hold = 0; sinceReset = 0; } }
        else head = Math.min(LAST, head + dt * (LAST - FIRST) / DUR);
      }
      sinceReset += dt;
      const fade = head >= LAST && hold > HOLD - FADE ? (HOLD - hold) / FADE : sinceReset < FADE ? sinceReset / FADE : 1;
      g.attr("opacity", fade);
      fit(head, dt); draw(head);
    }
    // scrub: drag the chart, or scroll sideways
    let sx = 0, sh = 0;
    hit.on("pointerdown", e => { dragging = true; sx = e.clientX; sh = head; hit.style("cursor", "grabbing"); hit.node().setPointerCapture(e.pointerId); });
    hit.on("pointermove", e => { if (dragging) nudge(sh - (e.clientX - sx) / dx); });
    const endDrag = () => { dragging = false; lastUser = performance.now(); hit.style("cursor", "grab"); };
    hit.on("pointerup", endDrag).on("pointercancel", endDrag);
    hit.node().addEventListener("wheel", e => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); nudge(head + e.deltaX / dx); }
    }, { passive: false });

    fit(head); draw(head);
    if (reduce) { head = LAST; fit(head); draw(head); }
    else {
      timer = d3.timer(() => frame(performance.now()));
      timer.stop(); prev = null;
      const io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) { prev = null; timer.restart(() => frame(performance.now())); } else { timer.stop(); prev = null; }
      }, { threshold: 0.05 });
      io.observe(el);
      el._live = { stop() { timer.stop(); io.disconnect(); } };
    }
    if (!el._live) el._live = { stop() {} };
  }
  function reduceMotionLive() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
  // the line draws itself when its screen comes into view
  function reveal(i) {
    zones.forEach(z => {
      if (!z._p) return;
      const on = screens.indexOf(z.closest(".screen")) === i;
      z._p.interrupt().transition().duration(on ? 1500 : 0).ease(d3.easeCubicOut).attr("stroke-dashoffset", on ? 0 : z._L);
      if (z._f) z._f.interrupt().transition().duration(on ? 1500 : 0).attr("opacity", on ? 1 : 0);
    });
  }
  /* every "next" button glows more the further you scroll toward the end of its screen */
  function updateGlow() {
    const vh = innerHeight;
    document.querySelectorAll(".zone .pill").forEach(pl => {
      const sc = pl.closest(".screen"), r = sc.getBoundingClientRect();
      const base = screens[cur] === sc ? 0.4 : 0, p = Math.max(0, Math.min(1, -r.top / (vh * 0.4)));
      const g = Math.max(base, p); pl.style.setProperty("--g", g.toFixed(3)); pl.classList.toggle("hot", g > 0.75);
    });
    const cta = document.querySelector(".cta"); if (cta) { const r = screens[0].getBoundingClientRect(); cta.style.setProperty("--g", Math.max(0.55, Math.min(1, -r.top / (vh * 0.4))).toFixed(3)); }
  }
  addEventListener("scroll", () => requestAnimationFrame(updateGlow), { passive: true });
  function onData() {
    const D = window.__DATA;
    if (!D || series) return;
    series = d3.group(D.ts, d => d.sector);
    buildTicker(D); buildZones();
  }
  document.addEventListener("dataready", onData);
  if (window.__DATA) onData();
  let rz;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(buildZones, 150); });
  setCurrent(0);
})();
