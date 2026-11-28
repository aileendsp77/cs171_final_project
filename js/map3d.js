/* 3D column map for the "Place" screen.
 *
 * The real map of the states lies flat on the ground. Each state has a hexagon marker near its center, and a
 * hexagonal column rises from it. The column's height is the state's postings index (100 = February 2020) and
 * its color is teal above 100 and rust below. A pale plane marks the 100 level, so a column poking through it
 * is growth and one under it is decline, and a height ruler at the left corner reads the exact index. The
 * abbreviation is printed on top of each column, and the three highest and three lowest states are called out
 * with their change. Drag to rotate and tilt, Ctrl/Cmd + scroll to zoom, double-click for a top-down view,
 * click a state (its shape or its column) to compare it.
 *
 * It owns no data. main.js hands it accessors (valueAt, the date index, the selection, colors) and calls
 * update() whenever the date or selection changes, so play, the slider and the linked chart keep working.
 * Needs three.js (lib/three.min.js). If WebGL is unavailable createMap3D returns null and the flat map stays.
 */
(function () {
  "use strict";

  const K = 12.8 / 960;                    // map pixels -> world units (the map is 12.8 units wide)
  const R = 0.21;                          // hexagon column radius (slim, so columns hide less of what is behind them)
  const HS = 0.024;                        // column height per index point (100 -> 2.4)
  const BASE = 100 * HS;                   // height of the "no change" level

  window.createMap3D = function (ctx) {
    if (typeof THREE === "undefined" || typeof d3 === "undefined") return null;
    const { container, statesFC, proj, path, MW, MH, byFips, valueAt, getDi, selected, colorMap, toggleState, stateTip, showTip, hideTip } = ctx;

    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return null; }
    if (!renderer || !renderer.getContext()) return null;
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);
    const layer = cls => { const d = document.createElement("div"); d.className = cls; container.appendChild(d); return d; };
    const tagLayer = layer("tags3d"), labLayer = layer("tags3d"), axLayer = layer("tags3d");   // badges, top/bottom callouts, height ruler
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
    scene.add(new THREE.AmbientLight(0xffffff, 1));
    const wx = px => (px - MW / 2) * K, wz = py => (py - MH / 2) * K;

    /* ---- the ground: real state shapes as a thin pale slab with white borders ---- */
    // d3.geoPath can draw into any object with moveTo/lineTo/closePath, so it hands us projected rings
    function ringsOf(feature) {
      const rings = []; let cur = null;
      const sink = { moveTo(x, y) { cur = [[x, y]]; rings.push(cur); }, lineTo(x, y) { if (cur) cur.push([x, y]); }, closePath() {}, arc() {}, rect() {}, bezierCurveTo() {}, quadraticCurveTo() {} };
      d3.geoPath(proj, sink)(feature);
      const area = r => d3.polygonArea(r);
      const big = rings.filter(r => r.length > 3).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
      if (!big.length) return [];
      const sign = Math.sign(area(big[0]));              // outer rings share the largest ring's winding; holes are ignored
      const keep = big.filter((r, i) => Math.sign(area(r)) === sign && (i === 0 || Math.abs(area(r)) > 14));
      return keep.map(r => { const out = [r[0]]; for (let i = 1; i < r.length; i++) { const p = out[out.length - 1]; if (Math.hypot(r[i][0] - p[0], r[i][1] - p[1]) >= 1.4) out.push(r[i]); } return out.length > 3 ? out : r; });
    }
    /* light and dark palettes for the scene; applyTheme() copies the right one into the shared colours below */
    const THEMES = {
      light: { ground: 0xd9d6cf, groundHover: 0xe9e6df, border: 0xffffff, mark: 0xffffff, markEdge: 0x9aa3ad, capText: "#0e1420", capHalo: "rgba(255,255,255,0.9)", plane: 0xffffff, planeOp: 0.26, frame: 0x0e1420, frameOp: 0.3, ruler: 0x5d6677, shell: 0x000000, up: "#0f7a6c", dn: "#e04a2e", pale: "#cfd8d4", dim: [0.86, 0.86, 0.86] },
      dark:  { ground: 0x273046, groundHover: 0x36415c, border: 0x0f141f, mark: 0x182030, markEdge: 0x66728c, capText: "#f1f4fa", capHalo: "rgba(15,20,31,0.92)", plane: 0xaec0ff, planeOp: 0.12, frame: 0xffffff, frameOp: 0.34, ruler: 0xaab4c7, shell: 0xffffff, up: "#2fd0ad", dn: "#ff6a4a", pale: "#46526b", dim: [0.2, 0.25, 0.33] }
    };
    let dark = document.documentElement.dataset.theme === "dark", TH = dark ? THEMES.dark : THEMES.light;
    const GROUND = new THREE.Color(TH.ground), GROUND_HOVER = new THREE.Color(TH.groundHover);
    const uDimC = { value: new THREE.Vector3(...TH.dim) };
    const borderMat = new THREE.LineBasicMaterial({ color: TH.border, transparent: true, opacity: 0.95 });

    const states = [], pickables = [], nodes = [];
    statesFC.features.forEach(f => {
      const s = byFips.get(f.id); if (!s) return;
      const rings = ringsOf(f); if (!rings.length) return;
      const shapes = rings.map(r => new THREE.Shape(r.map(([x, y]) => new THREE.Vector2(wx(x), -wz(y)))));
      const geo = new THREE.ExtrudeGeometry(shapes, { depth: 0.06, bevelEnabled: false, curveSegments: 1, steps: 1 });
      geo.rotateX(-Math.PI / 2);                           // lie flat: north is -z, up is +y
      const gmat = new THREE.MeshBasicMaterial({ color: GROUND });
      const ground = new THREE.Mesh(geo, gmat); ground.position.y = -0.06; ground.userData.abbr = s.abbr; scene.add(ground);
      rings.forEach(r => {
        const pts = r.map(([x, y]) => new THREE.Vector3(wx(x), 0.012, wz(y)));
        scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), borderMat));
      });
      const [cx, cy] = path.centroid(f);
      nodes.push({ a: s.abbr, x: cx, y: cy, ox: cx, oy: cy });
      states.push({ a: s.abbr, s, gmat, ground });
      pickables.push(ground);
    });
    // crowded states (the Northeast) would put columns on top of each other, so nudge them apart a little
    const sim = d3.forceSimulation(nodes).force("x", d3.forceX(n => n.ox).strength(0.25)).force("y", d3.forceY(n => n.oy).strength(0.25)).force("collide", d3.forceCollide(20).strength(1)).stop();
    for (let i = 0; i < 160; i++) sim.tick();
    const nodeBy = new Map(nodes.map(n => [n.a, n]));

    /* ---- pillars: a hexagon marker on the ground, and a column that rises from it ---- */
    const colGeo = new THREE.CylinderGeometry(R, R, 1, 6);
    const markGeo = new THREE.CylinderGeometry(R * 1.5, R * 1.5, 0.04, 6);
    const markMat = new THREE.MeshBasicMaterial({ color: TH.mark, transparent: true, opacity: 0.92 });
    const markEdge = new THREE.LineBasicMaterial({ color: TH.markEdge, transparent: true, opacity: 0.8 });
    const vert = "varying vec3 vN; varying float vT; void main(){ vN = normalize(normalMatrix * normal); vT = position.y + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
    const frag = "uniform vec3 uColor; uniform float uHover; uniform float uDim; uniform vec3 uDimC; varying vec3 vN; varying float vT;" +
      "void main(){ vec3 base = mix(uColor * 0.78, mix(uColor, vec3(1.0), 0.5), vT); base = mix(base, uDimC, uDim * 0.62);" +
      "float l = 0.6 + 0.42 * max(dot(normalize(vN), normalize(vec3(-0.4, 0.8, 0.5))), 0.0);" +
      "gl_FragColor = vec4(base * l + vec3(uHover * 0.18), 1.0); }";
    function labelTexture(text) {                           // the abbreviation, printed on top of the column
      const c = document.createElement("canvas"); c.width = c.height = 128;
      const g = c.getContext("2d"); g.font = "800 68px Inter, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 10; g.strokeStyle = TH.capHalo; g.strokeText(text, 64, 68); g.fillStyle = TH.capText; g.fillText(text, 64, 68);
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
    }
    const capGeo = new THREE.PlaneGeometry(1, 1); capGeo.rotateX(-Math.PI / 2);
    states.forEach(c => {
      const n = nodeBy.get(c.a); c.x = wx(n.x); c.z = wz(n.y); c.cur = 0.05; c.tgt = 0.05;
      const mark = new THREE.Mesh(markGeo, markMat); mark.position.set(c.x, 0.02, c.z); scene.add(mark);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(markGeo), markEdge); edge.position.copy(mark.position); scene.add(edge);
      c.mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { uColor: { value: new THREE.Color(0x888888) }, uHover: { value: 0 }, uDim: { value: 0 }, uDimC: uDimC } }); c.dim = 0; c.dimT = 0;
      c.mesh = new THREE.Mesh(colGeo, c.mat); c.mesh.position.set(c.x, 0.06, c.z); c.mesh.scale.y = 0.05; c.mesh.userData.abbr = c.a; scene.add(c.mesh);
      c.cap = new THREE.Mesh(capGeo, new THREE.MeshBasicMaterial({ map: labelTexture(c.a), transparent: true, depthWrite: false })); c.cap.scale.set(R * 2.3, 1, R * 2.3); c.cap.renderOrder = 6; scene.add(c.cap);
      c.shellMat = new THREE.MeshBasicMaterial({ color: TH.shell, side: THREE.BackSide });      // selection outline: a larger shell behind the column
      c.shell = new THREE.Mesh(colGeo, c.shellMat); c.shell.visible = false; scene.add(c.shell);
      pickables.unshift(c.mesh);                           // columns come first, so a column wins over the ground behind it
    });
    const byA = new Map(states.map(c => [c.a, c]));
    const UPc = new THREE.Color(TH.up), DNc = new THREE.Color(TH.dn), PALE = new THREE.Color(TH.pale);
    const valueColor = idx => { const t = Math.min(1, Math.abs(idx - 100) / 45), c = (idx >= 100 ? UPc : DNc).clone(); return PALE.clone().lerp(c, 0.4 + 0.6 * t); };   // saturates sooner, so moderate changes still read clearly

    /* ---- the 100 level, and a height ruler in the front-left corner ---- */
    const W = MW * K, D = MH * K;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.04, D * 1.06), new THREE.MeshBasicMaterial({ color: TH.plane, transparent: true, opacity: TH.planeOp, depthWrite: false, side: THREE.DoubleSide }));
    plane.rotation.x = -Math.PI / 2; plane.position.y = BASE; plane.renderOrder = 5; scene.add(plane);
    const hw = W * 0.52, hd = D * 0.53;
    const frameMat = new THREE.LineBasicMaterial({ color: TH.frame, transparent: true, opacity: TH.frameOp });
    scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => new THREE.Vector3(x, BASE, z))), frameMat));
    const AX = { x: -hw + 0.3, z: hd - 0.15 }, TICKS = [50, 100, 150, 200];
    const axPts = [new THREE.Vector3(AX.x, 0, AX.z), new THREE.Vector3(AX.x, 200 * HS, AX.z)];
    TICKS.forEach(t => axPts.push(new THREE.Vector3(AX.x, t * HS, AX.z), new THREE.Vector3(AX.x + 0.18, t * HS, AX.z)));
    let rulerMat; scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(axPts), rulerMat = new THREE.LineBasicMaterial({ color: TH.ruler })));
    const axLabels = TICKS.map(t => { const n = document.createElement("div"); n.className = "ax3d" + (t === 100 ? " base" : ""); n.textContent = t === 100 ? "100 = Feb 2020" : String(t); axLayer.appendChild(n); return { t, n }; });

    /* ---- camera: orbit around the middle of the map ---- */
    const target = new THREE.Vector3(0, 1.0, 0.15);
    const DEFAULT = { th: 0, ph: 0.8, zoom: 1, fov: 32 }, TOP = { th: 0, ph: 0.05, zoom: 1, fov: 10 };   // the top-down view uses a narrow lens so columns do not lean into streaks
    let view = { ...DEFAULT }, goal = { ...DEFAULT }, hover = null;
    function placeCam() {
      if (camera.fov !== view.fov) { camera.fov = view.fov; camera.updateProjectionMatrix(); }
      const t = Math.tan(view.fov * Math.PI / 360), asp = camera.aspect || 1.6, r = Math.max(5.9 / t, 8.6 / (t * asp)) * view.zoom;
      camera.position.set(target.x + r * Math.sin(view.ph) * Math.sin(view.th), target.y + r * Math.cos(view.ph), target.z + r * Math.sin(view.ph) * Math.cos(view.th));
      camera.lookAt(target);
    }
    function resize() {
      const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
      camera.aspect = w / h; camera.updateProjectionMatrix(); request();
    }
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(container);

    /* ---- data -> look ---- */
    // Badges and callouts are persistent elements. Their text and membership refresh at most a few times a
    // second, and they fade in and out, so they do not flicker while the date is playing.
    const labEls = new Map(); let labels = [], lastLab = 0, labTimer = 0, lastSig = "";
    function updateLabels(force) {
      const now = performance.now();
      if (!force && now - lastLab < 500) { if (!labTimer) labTimer = setTimeout(() => { labTimer = 0; updateLabels(true); }, 520); return; }
      lastLab = now;
      const di = getDi(), sgn = v => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(0)}%`;
      const have = new Map([...tagLayer.children].map(n => [n.dataset.a, n]));
      have.forEach((n, a) => { if (!selected.includes(a)) n.remove(); });
      selected.forEach(a => {
        let n = have.get(a);
        if (!n) { n = document.createElement("div"); n.className = "tag3d"; n.dataset.a = a; tagLayer.appendChild(n); }
        const t = `${a} ${sgn((valueAt(a, di) ?? 100) - 100)}`; if (n.textContent !== t) n.textContent = t; n.style.background = colorMap.get(a);
      });
      const ranked = [...states].sort((a, b) => (valueAt(b.a, di) ?? 100) - (valueAt(a.a, di) ?? 100));
      const keep = new Set([...ranked.slice(0, 3), ...ranked.slice(-3)].filter(c => !selected.includes(c.a)).map(c => c.a));
      labels = [];
      states.forEach(c => {
        let n = labEls.get(c.a);
        if (!n) { n = document.createElement("div"); n.className = "lab3d"; n.style.opacity = 0; labLayer.appendChild(n); labEls.set(c.a, n); }
        const on = keep.has(c.a);
        if (on) {                                                                      // only touch the page when the text really changed
          const chg = (valueAt(c.a, di) ?? 100) - 100, html = `${c.a} <b>${sgn(chg)}</b>`, cls = "lab3d " + (chg >= 0 ? "up" : "dn");
          if (n._html !== html) { n.innerHTML = html; n._html = html; } if (n.className !== cls) n.className = cls; labels.push({ c, n });
        }
        n.style.opacity = on ? 1 : 0;
      });
      request();
    }
    function restyle() {
      const di = getDi();
      states.forEach(c => {
        const v = valueAt(c.a, di), idx = v == null ? 100 : v;
        c.tgt = Math.max(0.12, idx * HS); c.mat.uniforms.uColor.value.copy(valueColor(idx));
        const isSel = selected.includes(c.a);
        c.shell.visible = isSel; if (isSel) c.shellMat.color.set(colorMap.get(c.a));
        // focus: with a selection the others fade back, and hovering a state fades the rest a little
        c.dimT = selected.length ? (isSel || hover === c.a ? 0 : 0.9) : (hover && hover !== c.a ? 0.55 : 0);
        c.mat.uniforms.uHover.value = hover === c.a ? 1 : 0;
        c.gmat.color.copy(hover === c.a ? GROUND_HOVER : GROUND);
      });
      const sig = selected.join(","), force = sig !== lastSig; lastSig = sig;     // a selection change refreshes the tags at once
      updateLabels(force);
      request();
    }
    const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

    /* ---- render loop (only runs while something is changing) ---- */
    let raf = 0, last = 0;
    const v3 = new THREE.Vector3();
    function request() { if (!raf && !container.hidden) raf = requestAnimationFrame(frame); }
    function frame(now) {
      raf = 0;
      const dt = last ? Math.min(80, now - last) : 16; last = now;
      let moving = false;
      const k = reduce ? 1 : 1 - Math.exp(-dt / 140);
      states.forEach(c => {
        const d = c.tgt - c.cur;
        if (Math.abs(d) > 0.004) { c.cur += d * k; moving = true; } else c.cur = c.tgt;
        const dd = c.dimT - c.dim; if (Math.abs(dd) > 0.01) { c.dim += dd * k; moving = true; } else c.dim = c.dimT; c.mat.uniforms.uDim.value = c.dim;
        c.mesh.scale.y = c.cur; c.mesh.position.y = 0.06 + c.cur / 2;
        c.cap.position.set(c.x, 0.06 + c.cur + 0.012, c.z);
        c.shell.scale.set(1.2, c.cur + 0.1, 1.2); c.shell.position.set(c.x, 0.06 + c.cur / 2, c.z);
      });
      const kv = reduce ? 1 : 1 - Math.exp(-dt / 170);
      ["th", "ph", "zoom", "fov"].forEach(p => { const d = goal[p] - view[p]; if (Math.abs(d) > 0.0005) { view[p] += d * kv; moving = true; } else view[p] = goal[p]; });
      placeCam(); renderer.render(scene, camera);
      const w = container.clientWidth, h = container.clientHeight;
      const at = (x, y, z) => { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * w, (1 - v3.y) / 2 * h]; };
      tagLayer.querySelectorAll(".tag3d").forEach(n => { const c = byA.get(n.dataset.a); if (!c) return; const [px, py] = at(c.x, c.cur + 0.5, c.z); n.style.left = px + "px"; n.style.top = py + "px"; });
      labels.forEach(({ c, n }) => { const [px, py] = at(c.x, c.cur + 0.3, c.z); n.style.left = px + "px"; n.style.top = py + "px"; });
      axLabels.forEach(({ t, n }) => { const [px, py] = at(AX.x + 0.22, t * HS, AX.z); n.style.left = px + "px"; n.style.top = py + "px"; });
      if (moving) raf = requestAnimationFrame(frame); else last = 0;
    }

    /* ---- interaction: rotate, tilt, zoom, hover, click ---- */
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), el = renderer.domElement;
    function pick(e) {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const h = ray.intersectObjects(pickables, false)[0];
      return h ? h.object.userData.abbr : null;
    }
    const featureOf = a => ({ id: ctx.byAbbr.get(a).fips });   // stateTip expects a map feature; only its id is used
    let down = null;
    el.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY, moved: false, th: goal.th, ph: goal.ph }; el.setPointerCapture(e.pointerId); hideTip(); });
    el.addEventListener("pointermove", e => {
      if (down) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) down.moved = true;
        if (down.moved) {
          goal.th = down.th - dx * 0.006; goal.ph = Math.max(0.1, Math.min(1.45, down.ph - dy * 0.005)); goal.fov = DEFAULT.fov; view.fov = DEFAULT.fov;
          view.th = goal.th; view.ph = goal.ph; el.style.cursor = "grabbing"; request();
        }
        return;
      }
      const a = pick(e);
      if (a !== hover) { hover = a; restyle(); }
      el.style.cursor = a ? "pointer" : "grab";
      if (a) showTip(stateTip(featureOf(a)), e); else hideTip();
    });
    el.addEventListener("pointerup", e => {
      const was = down; down = null; el.style.cursor = "grab";
      if (was && !was.moved) { const a = pick(e); if (a) toggleState(a); }
    });
    el.addEventListener("pointercancel", () => { down = null; });
    el.addEventListener("pointerleave", () => { hideTip(); if (hover) { hover = null; restyle(); } });
    el.addEventListener("dblclick", () => { goal = (goal.ph < 0.3 ? { ...DEFAULT } : { ...TOP }); request(); });   // double-click: top-down view and back
    el.addEventListener("wheel", e => {
      if (!(e.ctrlKey || e.metaKey)) return;               // plain scroll still scrolls the page
      e.preventDefault(); goal.zoom = Math.max(0.5, Math.min(1.6, goal.zoom * Math.exp(e.deltaY * 0.0015))); request();
    }, { passive: false });

    /* switch palettes when the reader flips light / dark */
    function applyTheme() {
      dark = document.documentElement.dataset.theme === "dark"; TH = dark ? THEMES.dark : THEMES.light;
      GROUND.set(TH.ground); GROUND_HOVER.set(TH.groundHover); uDimC.value.set(...TH.dim);
      borderMat.color.set(TH.border); markMat.color.set(TH.mark); markEdge.color.set(TH.markEdge);
      plane.material.color.set(TH.plane); plane.material.opacity = TH.planeOp; frameMat.color.set(TH.frame); frameMat.opacity = TH.frameOp; rulerMat.color.set(TH.ruler);
      UPc.set(TH.up); DNc.set(TH.dn); PALE.set(TH.pale);
      states.forEach(c => { c.shellMat.color.set(TH.shell); c.cap.material.map.dispose(); c.cap.material.map = labelTexture(c.a); c.cap.material.needsUpdate = true; });
      restyle();
    }
    return {
      setTheme: applyTheme,
      update() { restyle(); },
      show() {
        container.hidden = false; resize();
        states.forEach(c => { c.cur = 0.05; });            // columns rise out of their hexagons each time you switch to 3D
        view = { ...DEFAULT, ph: 0.15 }; goal = { ...DEFAULT };   // and the camera tilts down from above
        lastSig = "x"; restyle();
      },
      hide() { container.hidden = true; hideTip(); },
      dolly(f) { goal.zoom = Math.max(0.5, Math.min(1.6, goal.zoom * f)); request(); },
      reset(animate) { goal = { ...DEFAULT }; if (!animate) view = { ...DEFAULT }; request(); },
      resize
    };
  };
})();
