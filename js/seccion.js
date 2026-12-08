// ═══════════════════════════════════════════════════════════════
//  SECCIÓN DIBUJADA — editor (Flexión)
//  Trabaja en la unidad de sección de Datos (fUnitLen) y con E en fUnitE; al aplicar guarda
//  en SI: segmento.contours (m) y la lista común fMats (Pa). El cálculo usa SG (seccion-geom.js).
//
//  Comandos (como AutoCAD): L línea, REC rectángulo, CI círculo, A arco (dentro de la línea),
//  U deshacer, C cerrar, DESDE (punto base + desplazamiento), Supr borra el contorno elegido,
//  V vértices (mover, agregar en el medio de un lado, borrar), PL plantilla de perfiles (SPL).
//  Puntos: x;y (o x,y) absoluto · @dx;dy relativo · @d<ángulo polar · d sola = d en la
//  dirección del cursor (con ORTO, en el eje más cercano) · clic (con REFENT y FORZC).
// ═══════════════════════════════════════════════════════════════

// lista de materiales de las secciones dibujadas (común a todos los segmentos de Flexión; SI)
let fMats = [];

const SE = (() => {
  let st = null;                                 // estado del editor abierto
  let el = null;                                 // nodos fijos del editor
  const PAL = ['blue', 'orange', 'teal', 'purple', 'acc', 'red'];
  const SNAP_PX = 12;
  const deg = Math.PI / 180;

  // ── números en la unidad de pantalla ──
  const fx = (v, d = 2) => (Math.abs(v) < 1e-12 ? 0 : v).toFixed(d).replace('.', ',').replace('-', '−');
  const fA = v => fmtSI(v);
  const uL = () => fUnitLen;
  const uA = () => fUnitLen + '²';
  const nz = t => t.replace(/(,\d*?)0+$/, '$1').replace(/,$/, '');
  const fN = v => nz(fx(v, 3));
  const num = s => { const t = String(s).trim().replace(/−/g, '-').replace(',', '.'); if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return NaN; return parseFloat(t); };

  // ── conversión editor ⇄ SI ──
  const toSI = v => fLenToSI(v), fromSI = v => fLenFromSI(v);
  const r6 = v => Math.round(v * 1e9) / 1e9;    // redondeo de lo que se guarda (1 nm)
  function consFromSI(cs) {
    return (cs || []).map(c => c.kind === 'circ'
      ? { id: c.id, mat: c.mat, kind: 'circ', cx: fromSI(c.cx), cy: fromSI(c.cy), r: fromSI(c.r) }
      : { id: c.id, mat: c.mat, kind: c.kind || 'poly', pts: (c.pts || []).map(p => ({ x: fromSI(p.x), y: fromSI(p.y), a: +p.a || 0 })) });
  }
  function consToSI(cs) {
    return cs.map(c => c.kind === 'circ'
      ? { id: c.id, mat: c.mat, kind: 'circ', cx: r6(toSI(c.cx)), cy: r6(toSI(c.cy)), r: r6(toSI(c.r)) }
      : { id: c.id, mat: c.mat, kind: c.kind, pts: c.pts.map(p => p.a ? { x: r6(toSI(p.x)), y: r6(toSI(p.y)), a: +p.a.toFixed(12) } : { x: r6(toSI(p.x)), y: r6(toSI(p.y)) }) });
  }
  const matsFromSI = ms => ms.map(m => ({ id: m.id, name: m.name || ML(m.id), E: +fEFromSI(+m.E || 0).toPrecision(8), alpha: m.alpha != null ? +(+m.alpha * 1e6).toPrecision(6) : 10, ref: !!m.ref }));
  const matsToSI = ms => ms.map(m => ({ id: m.id, name: m.name, E: +fEToSI(m.E).toPrecision(10), alpha: +(+m.alpha * 1e-6).toPrecision(6), ref: !!m.ref }));
  // análisis en unidades del editor (E en la unidad de pantalla: n = E/E_ref no depende de la unidad)
  const analyze = () => SG.analyzeMemo(st.cons.map((c, i) => ({ ...c, label: 'C' + (i + 1) })), st.mats.map(m => ({ id: m.id, name: ML(m.id), E: +m.E, ref: m.ref })));

  // nombre sugerido por E (GPa)
  function matName(Epa) {
    const g = Epa / 1e9;
    if (g > 150 && g < 230) return 'Acero';
    if (g > 60 && g < 80) return 'Aluminio';
    if (g >= 15 && g <= 45) return 'Hormigón';
    if (g >= 6 && g < 15) return 'Madera';
    return '';
  }

  // ═══ Contornos iniciales a partir de la sección que ya tiene el segmento («Plantilla») ═══
  function seedFromSegment(s, mats) {
    const findOrAdd = Epa => {
      let m = mats.find(q => Math.abs(q.E - Epa) <= 1e-6 * Epa);
      if (!m) { m = { id: nextMatId(mats), name: matName(Epa) || 'Material ' + (mats.length + 1), E: Epa, alpha: 10e-6, ref: !mats.length }; mats.push(m); }
      return m.id;
    };
    const out = [], R = (x, y, b, h, mat) => out.push(SG.rectC(x, y, b, h, mat, 0));
    const t = s.secType || 'rect';
    const polyI = (x0, y0, bf, tf, hw, tw, mat) => ({ kind: 'poly', mat, pts: [[x0, y0], [x0 + bf, y0], [x0 + bf, y0 + tf], [x0 + (bf + tw) / 2, y0 + tf], [x0 + (bf + tw) / 2, y0 + tf + hw], [x0 + bf, y0 + tf + hw], [x0 + bf, y0 + 2 * tf + hw], [x0, y0 + 2 * tf + hw], [x0, y0 + tf + hw], [x0 + (bf - tw) / 2, y0 + tf + hw], [x0 + (bf - tw) / 2, y0 + tf], [x0, y0 + tf]].map(([x, y]) => ({ x, y })) });
    const polyT = (x0, y0, bf, tf, hw, tw, inv, mat) => ({ kind: 'poly', mat, pts: (inv
      ? [[x0, y0], [x0 + bf, y0], [x0 + bf, y0 + tf], [x0 + (bf + tw) / 2, y0 + tf], [x0 + (bf + tw) / 2, y0 + tf + hw], [x0 + (bf - tw) / 2, y0 + tf + hw], [x0 + (bf - tw) / 2, y0 + tf], [x0, y0 + tf]]
      : [[x0 + (bf - tw) / 2, y0], [x0 + (bf + tw) / 2, y0], [x0 + (bf + tw) / 2, y0 + hw], [x0 + bf, y0 + hw], [x0 + bf, y0 + hw + tf], [x0, y0 + hw + tf], [x0, y0 + hw], [x0 + (bf - tw) / 2, y0 + hw]]).map(([x, y]) => ({ x, y })) });
    if (t === 'composite') {
      const L = s.layers || [];
      L.forEach(l => {
        const mat = findOrAdd(+l.E || +s.E || 200e9), d = fLayerDims(l), x0 = (l.x_center || 0) - d.w / 2, y0 = (l.y_center || 0) - d.h / 2;
        if (l.type === 'circ') out.push(SG.circC(l.x_center || 0, l.y_center || 0, (l.d || 0.05) / 2, mat, 0));
        else if (l.type === 'Isym') out.push(polyI(x0, y0, l.bf || 0.10, l.tf || 0.01, l.hw || 0.10, l.tw || 0.008, mat));
        else if (l.type === 'Tsec' || l.type === 'Tinv') out.push(polyT(x0, y0, l.bf || 0.10, l.tf || 0.01, l.hw || 0.10, l.tw || 0.008, l.type === 'Tinv', mat));
        else R(x0, y0, d.w, d.h, mat);
      });
      // la app ponía las capas centradas en x = 0: se corre todo para que la esquina inferior izquierda quede en 0;0
      if (out.length) { const b = out.map(SG.bounds), dx = -Math.min(...b.map(q => q.x0)), dy = -Math.min(...b.map(q => q.y0)); out.forEach(c => { if (c.kind === 'circ') { c.cx += dx; c.cy += dy; } else c.pts.forEach(p => { p.x += dx; p.y += dy; }); }); }
      return out;
    }
    const mat = findOrAdd(+s.E || 200e9);
    if (t === 'circ') out.push(SG.circC((s.d || 0.05) / 2, (s.d || 0.05) / 2, (s.d || 0.05) / 2, mat, 0));
    else if (t === 'circH') { const R0 = (s.d || 0.10) / 2, e = Math.min(s.t || 0.005, R0 * 0.99); out.push(SG.circC(R0, R0, R0, mat, 0), SG.circC(R0, R0, R0 - e, 'hueco', 0)); }
    else if (t === 'rectH') { const B = s.b || 0.10, H = s.h || 0.20, e = Math.min(s.t || 0.01, Math.min(B, H) / 2 * 0.99); R(0, 0, B, H, mat); R(e, e, B - 2 * e, H - 2 * e, 'hueco'); }
    else if (t === 'Isym') out.push(polyI(0, 0, s.bf || 0.10, s.tf || 0.01, s.hw || 0.10, s.tw || 0.008, mat));
    else if (t === 'Tsec' || t === 'Tinv') out.push(polyT(0, 0, s.bf || 0.10, s.tf || 0.01, s.hw || 0.10, s.tw || 0.008, t === 'Tinv', mat));
    else R(0, 0, s.b || 0.05, s.h || 0.10, mat);
    return out;
  }
  // los materiales tienen id numérico (los ids de los archivos y enlaces se guardan como números); se muestran «M1», «M2»…
  function nextMatId(ms) { let k = 1; while (ms.some(m => m.id === k)) k++; return k; }
  const ML = id => id === 'hueco' ? 'hueco' : 'M' + id;
  const asMat = v => v === 'hueco' || v === '+' ? v : +v;
  let cid = 0;
  const newId = () => ++cid;

  // ═══ ABRIR / CERRAR ═══
  function open(segId) {
    const s = fSegs.find(q => q.id === segId); if (!s) return;
    build();
    const matsSI = JSON.parse(JSON.stringify(fMats || []));
    let consSI = s.secType === 'drawn' && Array.isArray(s.contours) && s.contours.length ? JSON.parse(JSON.stringify(s.contours)) : seedFromSegment(s, matsSI);
    if (!matsSI.length) matsSI.push({ id: 1, name: 'Material 1', E: +s.E || 200e9, alpha: 10e-6, ref: true });
    if (!matsSI.some(m => m.ref)) matsSI[0].ref = true;
    consSI.forEach(c => { c.id = newId(); });
    const idx = fSegs.indexOf(s);
    st = {
      segId, idx, u: uL(), mats: matsFromSI(matsSI), cons: consFromSI(consSI),
      cur: null, from: null, sel: null, hover: null, last: null, lastCmd: 'L',
      view: null, flags: { orto: true, refent: true, grid: true, snap: false, step: 0.5 },
      osnap: { end: true, mid: true, cen: true, qua: true, int: true, per: false },
      hist: [], undo: [], dirty: false, mouse: null, matPop: null, mobile: false,
      tpl: tplState(),
    };
    st.cons.forEach(c => { c.id = newId(); });
    el.root.hidden = false;
    document.body.classList.add('se-open');
    el.crumb.textContent = `Flexión › Datos › Segmentos › S${idx + 1} (${fmtX(fSpanFromSI(s.xa))} → ${fmtX(fSpanFromSI(s.xb))} ${fUnitSpan})`;
    el.title.textContent = `SECCIÓN DIBUJADA · S${idx + 1}`;
    el.apply.textContent = `Aplicar a S${idx + 1}`;
    el.unit.textContent = `Unidad de sección: ${uL()} (la de Datos)`;
    el.narrow.hidden = window.innerWidth >= 900;
    log(s.secType === 'drawn' ? `Sección de S${idx + 1}: ${st.cons.length} contorno${st.cons.length === 1 ? '' : 's'}.` : `Se partió de la sección actual de S${idx + 1} (${fSegSummary(s, fSecProps(s)).name.toLowerCase()}), convertida en contornos.`, 'info');
    setPrompt();
    requestAnimationFrame(() => { fit(); renderAll(); el.input.focus(); });
  }
  function close() {
    if (!st) return;
    st = null;
    el.root.hidden = true; el.conf.hidden = true;
    document.body.classList.remove('se-open');
  }
  function cancel() {
    if (!st) return;
    if (st.dirty && el.conf.hidden) { el.conf.hidden = false; el.confKeep.focus(); return; }
    close();
  }
  function apply() {
    if (!st) return;
    if (st.cur && st.cur.cmd === 'L' && st.cur.pts.length) { log(`C${st.cons.length + 1} está sin cerrar: cerralo (C) o terminá con Esc.`, 'err'); return; }
    const a = analyze();
    if (!a.ok) { log('No se puede aplicar: ' + a.err, 'err'); renderRight(); return; }
    const s = fSegs.find(q => q.id === st.segId); if (!s) { close(); return; }
    // un material que se usa en otro segmento no se puede haber borrado (se controla al borrar)
    fPushUndo();
    fMats = matsToSI(st.mats);
    s.secType = 'drawn';
    delete s.tpl;   // un perfil de tabla editado a mano pasa a ser una sección dibujada
    s.contours = consToSI(st.cons).map((c, i) => ({ ...c, id: i + 1 }));
    s.E = fEToSI(st.mats.find(m => m.id === a.refId).E);      // E de referencia (por si se vuelve a un tipo simple)
    close();
    fRenderSegs();
    if (typeof fDrawSegBar === 'function') fDrawSegBar();
    if (typeof drawBeamDiagram === 'function') drawBeamDiagram();
  }

  // ═══ DESHACER DEL EDITOR ═══
  const snap = () => JSON.stringify({ mats: st.mats, cons: st.cons });
  function push() { st.undo.push(snap()); if (st.undo.length > 100) st.undo.shift(); st.dirty = true; }
  function undo() {
    if (st.cur && st.cur.cmd === 'L' && st.cur.pts.length) { lineUndo(); return; }
    if (!st.undo.length) { log('No hay nada para deshacer.', 'info'); return; }
    const o = JSON.parse(st.undo.pop()); st.mats = o.mats; st.cons = o.cons; st.sel = null;
    log('Deshacer.', 'info'); renderAll();
  }

  // ═══ VISTA ═══
  function canvasSize() { const r = el.cv.getBoundingClientRect(); return { W: Math.max(200, r.width), H: Math.max(200, r.height) }; }
  function allBounds() {
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0, any = false;
    const P = (x, y) => { if (!any) { x0 = x1 = x; y0 = y1 = y; any = true; } x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    P(0, 0);
    st.cons.forEach(c => { const b = SG.bounds(c); P(b.x0, b.y0); P(b.x1, b.y1); });
    if (st.cur && st.cur.pts) st.cur.pts.forEach(p => P(p.x, p.y));
    if (st.cons.length === 0) P(defaultSpan(), defaultSpan());
    return { x0, x1, y0, y1 };
  }
  const defaultSpan = () => ({ m: 0.4, cm: 40, mm: 400 })[uL()] || 40;
  function fit() {
    const { W, H } = canvasSize(), b = allBounds();
    const bw = Math.max(b.x1 - b.x0, 1e-9), bh = Math.max(b.y1 - b.y0, 1e-9);
    const s = Math.min((W - 140) / bw, (H - 110) / bh);
    st.view = { s: isFinite(s) && s > 0 ? s : 10, ox: 0, oy: 0 };
    st.view.ox = W / 2 - (b.x0 + b.x1) / 2 * st.view.s;
    st.view.oy = H / 2 + (b.y0 + b.y1) / 2 * st.view.s;
  }
  const X = x => st.view.ox + x * st.view.s, Y = y => st.view.oy - y * st.view.s;
  const toW = (px, py) => ({ x: (px - st.view.ox) / st.view.s, y: (st.view.oy - py) / st.view.s });
  function zoomAt(px, py, f) {
    const w = toW(px, py), s = Math.max(1e-3, Math.min(1e7, st.view.s * f));
    st.view.s = s; st.view.ox = px - w.x * s; st.view.oy = py + w.y * s;
    renderCanvas(); renderOverlay();
  }
  // paso «lindo» de rejilla/escala
  function niceStep(minWorld) {
    const p = Math.pow(10, Math.floor(Math.log10(minWorld)));
    for (const k of [1, 2, 5, 10]) if (k * p >= minWorld) return k * p;
    return 10 * p;
  }

  // ═══ DIBUJO ═══
  const C = () => ({ ink: TH.c('txt'), ink2: TH.c('txt2'), ink3: TH.c('txt3'), acc: TH.c('acc'), teal: TH.c('teal'), grid: TH.rgba('txt', 0.05), grid2: TH.rgba('txt', 0.11), bg: TH.c('bg') });
  const matIdx = id => Math.max(0, st.mats.findIndex(m => m.id === id));
  const matCol = id => id === 'hueco' ? TH.c('txt3') : TH.c(PAL[matIdx(id) % PAL.length]);
  function pathOf(c) {
    if (c.kind === 'circ') return null;
    const E = SG.edges(c); if (!E.length) return '';
    let d = `M${X(E[0].x1).toFixed(2)},${Y(E[0].y1).toFixed(2)}`;
    E.forEach(e => {
      if (e.t === 'L') d += `L${X(e.x2).toFixed(2)},${Y(e.y2).toFixed(2)}`;
      else { const r = (e.r * st.view.s).toFixed(2); d += `A${r},${r} 0 ${Math.abs(e.da) > Math.PI ? 1 : 0} ${e.da > 0 ? 0 : 1} ${X(e.x2).toFixed(2)},${Y(e.y2).toFixed(2)}`; }
    });
    return d + 'Z';
  }
  function patterns() {
    const K = C();
    return '<defs>' + st.mats.map((m, i) => {
      const col = TH.c(PAL[i % PAL.length]), k = i % 3;
      const lines = k === 0 ? '<path d="M0,8 L8,0" />' : k === 1 ? '<path d="M0,8 L8,0 M0,0 L8,8" />' : '<path d="M0,4 L8,4" />';
      return `<pattern id="seP${m.id}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${TH.rgba(PAL[i % PAL.length], 0.10)}"/><g stroke="${col}" stroke-opacity=".55" stroke-width="1">${lines}</g></pattern>`;
    }).join('') + `<pattern id="sePhueco" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${K.bg}"/></pattern></defs>`;
  }
  // profundidad de anidamiento (para pintar de afuera hacia adentro)
  function depths(a) {
    if (!a || !a.ok) return st.cons.map(() => 0);
    return st.cons.map((c, i) => { let d = 0, p = a.parent[i]; while (p >= 0 && d < 50) { d++; p = a.parent[p]; } return d; });
  }
  function renderCanvas() {
    if (!st) return;
    const { W, H } = canvasSize(), K = C(), o = [];
    el.svg.setAttribute('viewBox', `0 0 ${W} ${H}`); el.svg.setAttribute('width', W); el.svg.setAttribute('height', H);
    o.push(patterns());
    // rejilla
    if (st.flags.grid) {
      const step = niceStep(14 / st.view.s), big = step * 5;
      const w0 = toW(0, H), w1 = toW(W, 0);
      const lines = (s0, s1, stp, col) => {
        let d = '';
        for (let x = Math.ceil(w0.x / stp) * stp; x <= w1.x; x += stp) d += `M${X(x).toFixed(1)},0V${H}`;
        for (let y = Math.ceil(w0.y / stp) * stp; y <= w1.y; y += stp) d += `M0,${Y(y).toFixed(1)}H${W}`;
        return `<path d="${d}" stroke="${col}" stroke-width="1" fill="none"/>`;
      };
      if ((w1.x - w0.x) / step < 400) o.push(lines(0, 0, step, K.grid));
      if ((w1.x - w0.x) / big < 400) o.push(lines(0, 0, big, K.grid2));
    }
    // origen
    o.push(`<g stroke="${K.ink3}" stroke-width="1"><path d="M${X(0)},${Y(0)}h22M${X(0)},${Y(0)}v-22" fill="none"/><path d="M${X(0) + 22},${Y(0)}l-5,-3v6z M${X(0)},${Y(0) - 22}l-3,5h6z" fill="${K.ink3}"/></g>` +
      `<text x="${X(0) + 25}" y="${Y(0) + 4}" class="se-t9">x</text><text x="${X(0) - 3}" y="${Y(0) - 26}" class="se-t9" text-anchor="middle">y</text><text x="${X(0) - 6}" y="${Y(0) + 14}" class="se-t9" text-anchor="end">0,0</text>`);
    // contornos, de afuera hacia adentro
    const a = st.cons.length ? analyze() : null, dep = depths(a);
    const order = st.cons.map((c, i) => i).sort((p, q) => dep[p] - dep[q]);
    order.forEach(i => {
      const c = st.cons[i], sel = st.sel === c.id, hov = st.hover === c.id;
      const fill = `url(#seP${c.mat === 'hueco' ? 'hueco' : c.mat})`;
      const stroke = sel ? K.acc : c.mat === 'hueco' ? K.ink3 : TH.rgba('txt', 0.62);
      const dash = c.mat === 'hueco' ? ' stroke-dasharray="5 4"' : '';
      const sw = sel || hov ? 2 : 1.3;
      if (c.kind === 'circ') o.push(`<circle cx="${X(c.cx).toFixed(2)}" cy="${Y(c.cy).toFixed(2)}" r="${(c.r * st.view.s).toFixed(2)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} data-c="${c.id}"/>`);
      else o.push(`<path d="${pathOf(c)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} stroke-linejoin="round" data-c="${c.id}"/>`);
      if (sel && c.kind !== 'circ' && !(st.cur && st.cur.cmd === 'V')) c.pts.forEach(p => o.push(`<rect x="${X(p.x) - 3}" y="${Y(p.y) - 3}" width="6" height="6" fill="none" stroke="${K.acc}" stroke-width="1.4"/>`));
    });
    // rótulos «C1 · M1» en el centro de cada región
    st.cons.forEach((c, i) => {
      const b = SG.bounds(c), w = (b.x1 - b.x0) * st.view.s, h = (b.y1 - b.y0) * st.view.s;
      const t = `C${i + 1} · ${ML(c.mat)}`;
      if (w < t.length * 7 + 8 || h < 16) return;
      let cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      // lejos de la marca del centroide y del eje neutro
      if (a && a.ok && Math.abs(Y(cy) - Y(a.ybar)) < 16 && b.y1 > a.ybar) cy = (Math.max(a.ybar, b.y0) + b.y1) / 2;
      // si un hijo tapa el centro, el rótulo va un poco más arriba
      if (a && a.ok && st.cons.some((d, j) => a.parent[j] === i && (() => { const q = SG.bounds(d); return cx >= q.x0 && cx <= q.x1 && cy >= q.y0 && cy <= q.y1; })())) cy = b.y1 - (b.y1 - b.y0) * 0.2;
      o.push(`<text x="${X(cx).toFixed(1)}" y="${(Y(cy) + 4).toFixed(1)}" class="se-t11" text-anchor="middle">${t}</text>`);
    });
    // eje neutro y centroide de la sección transformada
    if (a && a.ok && !(st.cur && st.cur.cmd)) {
      const ye = Y(a.ybar), xa = X(a.x0) - 30, xb = X(a.x1) + 30, xg = X(a.xbar);
      o.push(`<path d="M${xa},${ye}H${xb}" stroke="${K.acc}" stroke-width="1" stroke-dasharray="12 3 2 3" opacity=".8"/>` +
        `<circle cx="${xg}" cy="${ye}" r="6" fill="none" stroke="${K.ink}" stroke-width="1.2"/><path d="M${xg - 8},${ye}h16M${xg},${ye - 8}v16" stroke="${K.ink}" stroke-width="1.2"/>` +
        `<text x="${xa - 4}" y="${ye + 4}" class="se-t10" text-anchor="end" fill="${K.acc}">E.N.</text>`);
      // cota de ȳ desde la base
      const xd = X(a.x0) - 14, yb = Y(a.y0);
      o.push(`<path d="M${xd},${yb}V${ye}M${xd - 4},${yb}h8M${xd - 4},${ye}h8" stroke="${K.ink3}" stroke-width="1"/>` +
        `<text x="${xd - 5}" y="${(yb + ye) / 2}" class="se-t10" text-anchor="middle" transform="rotate(-90 ${xd - 5} ${(yb + ye) / 2})">y꜀ = ${fx(a.yc)}</text>`);
    }
    // barra de escala
    const sb = niceStep(70 / st.view.s), sbp = sb * st.view.s;
    o.push(`<g stroke="${K.ink3}" stroke-width="1"><path d="M${W - 24 - sbp},${H - 22}h${sbp}M${W - 24 - sbp},${H - 26}v8M${W - 24},${H - 26}v8" fill="none"/></g><text x="${W - 24 - sbp / 2}" y="${H - 30}" class="se-t9" text-anchor="middle">${nz(fx(sb, 3))} ${uL()}</text>`);
    o.push('<g id="seOv"></g>');
    el.svg.innerHTML = o.join('');
    el.ov = el.svg.querySelector('#seOv');
  }

  // ── capa de trazado (cursor, línea elástica, referencias) ──
  function renderOverlay() {
    if (!st || !el.ov) return;
    const K = C(), o = [], m = st.mouse;
    const cur = st.cur;
    // contorno en curso
    if (cur && cur.cmd === 'L' && cur.pts.length) {
      const P = cur.pts;
      let d = `M${X(P[0].x)},${Y(P[0].y)}`;
      for (let i = 1; i < P.length; i++) d += segPath(P[i - 1], P[i]);
      o.push(`<path d="${d}" fill="none" stroke="${K.acc}" stroke-width="2" stroke-linejoin="round"/>`);
      P.forEach((p, i) => o.push(`<rect x="${X(p.x) - 3.5}" y="${Y(p.y) - 3.5}" width="7" height="7" fill="${i === 0 ? K.bg : K.acc}" stroke="${K.acc}" stroke-width="1.4"/>`));
      if (P.length > 1) o.push(`<text x="${X(P[0].x) - 8}" y="${Y(P[0].y) + 4}" class="se-t10" text-anchor="end" fill="${K.acc}">inicio · C cierra</text>`);
      // largo de cada tramo
      for (let i = 1; i < P.length; i++) if (!P[i - 1].a) o.push(lenLabel(P[i - 1], P[i]));
    }
    const tgt = m ? target(m) : null;
    if (m && tgt) {
      const p = tgt.p, last = lastPoint();
      // elástico
      if (last && cur && (cur.cmd === 'L' || (cur.cmd === 'REC' && cur.p1) || (cur.cmd === 'CI' && cur.c))) {
        if (cur.cmd === 'L') {
          const nextA = arcNow(cur, p) || 0;
          o.push(`<path d="M${X(last.x)},${Y(last.y)}${segPath({ ...last, a: nextA }, p)}" fill="none" stroke="${K.acc}" stroke-width="1.4" stroke-dasharray="5 4"/>`);
          o.push(lenLabel(last, p, true));
        } else if (cur.cmd === 'REC') {
          const x0 = Math.min(cur.p1.x, p.x), y0 = Math.min(cur.p1.y, p.y), w = Math.abs(p.x - cur.p1.x), h = Math.abs(p.y - cur.p1.y);
          o.push(`<rect x="${X(x0)}" y="${Y(y0 + h)}" width="${w * st.view.s}" height="${h * st.view.s}" fill="${TH.rgba('acc', 0.06)}" stroke="${K.acc}" stroke-width="1.4" stroke-dasharray="5 4"/>`);
          o.push(`<text x="${X(x0 + w / 2)}" y="${Y(y0 + h) - 6}" class="se-t10" text-anchor="middle" fill="${K.acc}">${fx(w)}</text><text x="${X(x0) - 6}" y="${Y(y0 + h / 2) + 4}" class="se-t10" text-anchor="end" fill="${K.acc}">${fx(h)}</text>`);
        } else if (cur.cmd === 'CI') {
          const r = Math.hypot(p.x - cur.c.x, p.y - cur.c.y);
          o.push(`<circle cx="${X(cur.c.x)}" cy="${Y(cur.c.y)}" r="${r * st.view.s}" fill="none" stroke="${K.acc}" stroke-width="1.4" stroke-dasharray="5 4"/><path d="M${X(cur.c.x)},${Y(cur.c.y)}L${X(p.x)},${Y(p.y)}" stroke="${K.acc}" stroke-width="1" stroke-dasharray="2 3"/>`);
        }
      }
      if (cur && cur.cmd === 'CI' && cur.c) o.push(`<circle cx="${X(cur.c.x)}" cy="${Y(cur.c.y)}" r="9" fill="none" stroke="${K.acc}" stroke-width="1.6"/><path d="M${X(cur.c.x) - 5},${Y(cur.c.y)}h10M${X(cur.c.x)},${Y(cur.c.y) - 5}v10" stroke="${K.acc}" stroke-width="1.4"/>`);
      // DESDE: punto base y desplazamiento
      if (st.from && st.from.base) {
        const b = st.from.base;
        o.push(`<rect x="${X(b.x) - 6}" y="${Y(b.y) - 6}" width="12" height="12" fill="none" stroke="${K.teal}" stroke-width="1.6"/><text x="${X(b.x) + 10}" y="${Y(b.y) + 16}" class="se-t10" fill="${K.teal}">base: ${fx(b.x)} ; ${fx(b.y)}</text>`);
        o.push(`<path d="M${X(b.x)},${Y(b.y)}H${X(p.x)}V${Y(p.y)}" fill="none" stroke="${K.teal}" stroke-width="1" stroke-dasharray="3 3"/>` +
          `<text x="${(X(b.x) + X(p.x)) / 2}" y="${Y(b.y) - 5}" class="se-t10" text-anchor="middle" fill="${K.teal}">Δx = ${fx(p.x - b.x)}</text>` +
          `<text x="${X(p.x) - 5}" y="${(Y(b.y) + Y(p.y)) / 2}" class="se-t10" text-anchor="end" fill="${K.teal}">Δy = ${fx(p.y - b.y)}</text>`);
      }
      // plantilla: el perfil sigue al cursor (esquina inferior izquierda en el punto)
      if (cur && cur.cmd === 'PL') {
        const t = tplBuild(p);
        if (!t.err) {
          t.contours.forEach(cc => o.push(cc.kind === 'circ'
            ? `<circle cx="${X(cc.cx)}" cy="${Y(cc.cy)}" r="${cc.r * st.view.s}" fill="${cc.hole ? K.bg : TH.rgba('acc', 0.08)}" stroke="${K.acc}" stroke-width="1.4" stroke-dasharray="5 4"/>`
            : `<path d="${pathOf(cc)}" fill="${cc.hole ? K.bg : TH.rgba('acc', 0.08)}" stroke="${K.acc}" stroke-width="1.4" stroke-dasharray="5 4"/>`));
          o.push(`<text x="${X(p.x) + t.w * st.view.s / 2}" y="${Y(p.y) + 16}" class="se-t10" text-anchor="middle" fill="${K.acc}">${fx(t.w)} × ${fx(t.h)}</text>`);
        }
      }
      // vértice que se mueve: el contorno como quedaría
      if (cur && cur.cmd === 'V' && cur.vi != null) {
        const con = conById(cur.con), was = vertexAt(cur);
        if (con && was) {
          const n = vApply(con, cur, p), bad = !!conOK(n);
          o.push(n.kind === 'circ' ? `<circle cx="${X(n.cx)}" cy="${Y(n.cy)}" r="${Math.max(0, n.r) * st.view.s}" fill="none" stroke="${bad ? TH.c('red') : K.acc}" stroke-width="1.6" stroke-dasharray="5 4"/>`
            : `<path d="${pathOf(n)}" fill="none" stroke="${bad ? TH.c('red') : K.acc}" stroke-width="1.6" stroke-dasharray="5 4" stroke-linejoin="round"/>`);
          o.push(`<path d="M${X(was.x)},${Y(was.y)}L${X(p.x)},${Y(p.y)}" stroke="${K.ink3}" stroke-width="1" stroke-dasharray="2 3"/>`);
          if (bad) o.push(`<text x="${X(p.x) + 12}" y="${Y(p.y) - 10}" class="se-t10" fill="${TH.c('red')}">se cruza</text>`);
        }
      }
      // referencia a objeto
      if (tgt.snap) o.push(snapMark(tgt));
      // cruz del cursor
      o.push(`<path d="M${X(p.x) - 14},${Y(p.y)}h28M${X(p.x)},${Y(p.y) - 14}v28" stroke="${K.ink}" stroke-width="1"/><rect x="${X(p.x) - 4}" y="${Y(p.y) - 4}" width="8" height="8" fill="none" stroke="${K.ink}" stroke-width="1"/>`);
      el.xy.textContent = `x ${fx(p.x)} · y ${fx(p.y)} ${uL()}`;
    }
    if (cur && cur.cmd === 'V' && cur.con) {
      const con = conById(cur.con);
      if (con) {
        const G = vList(con), few = G.filter(g => g.kind === 'v').length <= 60;
        G.forEach(g => {
          const x = X(g.x), y = Y(g.y), on = cur.vi != null && ((g.kind === 'm' && cur.ins === g.i) || (g.kind !== 'm' && cur.ins == null && cur.vi === g.i));
          if (g.kind === 'm') o.push(`<g class="se-grip"><circle cx="${x}" cy="${y}" r="5" fill="${on ? K.acc : K.bg}" stroke="${K.acc}" stroke-width="1.2"/><path d="M${x - 3},${y}h6M${x},${y - 3}v6" stroke="${on ? K.bg : K.acc}" stroke-width="1.2"/></g>`);
          else o.push(`<rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9" fill="${on ? K.acc : K.bg}" stroke="${K.acc}" stroke-width="1.5"/>`);
          if (g.kind === 'v' && few) o.push(`<text x="${x + 7}" y="${y - 6}" class="se-t9" fill="${K.acc}">${g.i + 1}</text>`);
          if (g.kind === 'c' || g.kind === 'r') o.push(`<text x="${x + 7}" y="${y - 6}" class="se-t9" fill="${K.acc}">${g.kind === 'c' ? 'centro' : 'radio'}</text>`);
        });
      }
    }
    el.ov.innerHTML = o.join('');
    renderDyn(tgt);
  }
  function segPath(p, q) {
    if (!p.a) return `L${X(q.x)},${Y(q.y)}`;
    const arc = SG.arcOf(p.x, p.y, q.x, q.y, p.a);
    if (!arc) return `L${X(q.x)},${Y(q.y)}`;
    const r = arc.r * st.view.s;
    return `A${r},${r} 0 ${Math.abs(p.a) > Math.PI ? 1 : 0} ${p.a > 0 ? 0 : 1} ${X(q.x)},${Y(q.y)}`;
  }
  function lenLabel(p, q, live) {
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L * st.view.s < 30 && !live) return '';
    const mx = (X(p.x) + X(q.x)) / 2, my = (Y(p.y) + Y(q.y)) / 2, dx = X(q.x) - X(p.x), dy = Y(q.y) - Y(p.y), n = Math.hypot(dx, dy) || 1;
    const ox = -dy / n * 12, oy = dx / n * 12;
    return `<text x="${(mx + ox).toFixed(1)}" y="${(my + oy + 4).toFixed(1)}" class="se-t10" text-anchor="middle" fill="${live ? C().acc : C().ink2}">${fx(L)}</text>`;
  }
  const SNAP_NAME = { ori: 'origen', end: 'punto final', mid: 'punto medio', cen: 'centro', qua: 'cuadrante', int: 'intersección', per: 'perpendicular', grid: 'rejilla' };
  function snapMark(t) {
    const K = C(), x = X(t.p.x), y = Y(t.p.y), c = K.teal;
    const sh = { ori: `<rect x="${x - 6}" y="${y - 6}" width="12" height="12"/><circle cx="${x}" cy="${y}" r="2"/>`, end: `<rect x="${x - 6}" y="${y - 6}" width="12" height="12"/>`, mid: `<path d="M${x},${y - 7}L${x + 7},${y + 6}H${x - 7}Z"/>`, cen: `<circle cx="${x}" cy="${y}" r="7"/>`,
      qua: `<path d="M${x},${y - 7}L${x + 7},${y}L${x},${y + 7}L${x - 7},${y}Z"/>`, int: `<path d="M${x - 6},${y - 6}L${x + 6},${y + 6}M${x + 6},${y - 6}L${x - 6},${y + 6}"/>`, per: `<path d="M${x - 7},${y + 6}H${x + 7}M${x - 3},${y + 6}V${y - 7}"/>` }[t.snap] || '';
    const lab = `${SNAP_NAME[t.snap]}${t.of ? ' de ' + t.of : ''} · ${fx(t.p.x)} ; ${fx(t.p.y)}`;
    return `<g fill="none" stroke="${c}" stroke-width="1.6">${sh}</g><text x="${x + 12}" y="${y + 18}" class="se-t10" fill="${c}">${lab}</text>`;
  }
  // caja de datos junto al cursor (Longitud | Ángulo / Diámetro…)
  function renderDyn(tgt) {
    const d = el.dyn, cur = st.cur, m = st.mouse;
    if (!m || !tgt || !cur) { d.hidden = true; return; }
    const last = lastPoint(), p = tgt.p, typed = el.input.value;
    let html = '';
    if (cur.cmd === 'L' && last && cur.step !== 'sweep') {   // (en un tramo en arco con ángulo dado, la longitud es la de la cuerda)
      const L = Math.hypot(p.x - last.x, p.y - last.y), ang = ((Math.atan2(p.y - last.y, p.x - last.x) / deg) + 360) % 360;
      html = `<span class="se-dk">Longitud <b>${typed || fx(L)}</b></span><span class="se-dk">Ángulo ${fN(ang)}°${st.flags.orto ? ' <i>ORTO</i>' : ''}</span>`;
    } else if (cur.cmd === 'L' && (cur.step === 'sweep' || cur.sweep != null) && last) {
      const ph = arcNow(cur, p), given = cur.sweep != null;
      html = `<span class="se-dk">Ángulo barrido <b>${cur.step === 'sweep' && typed ? typed : ph != null ? fN(ph / deg) : '180'}</b> °</span>` +
        `<span class="se-dk${st.flip ? ' se-dk-on' : ''}">${st.flip ? 'del otro lado <i>Ctrl</i>' : (given ? 'ángulo escrito' : 'arco tangente') + ' · Ctrl: del otro lado'}</span>`;
    }
    else if (cur.cmd === 'CI' && cur.c) html = `<span class="se-dk">${cur.diam ? 'Diámetro' : 'Radio'} <b>${typed || fx(Math.hypot(p.x - cur.c.x, p.y - cur.c.y) * (cur.diam ? 2 : 1))}</b> ${uL()}</span>`;
    else if (cur.cmd === 'V' && cur.vi != null) { const w = vertexAt(cur); if (w) html = `<span class="se-dk">Δx <b>${fx(p.x - w.x)}</b></span><span class="se-dk">Δy <b>${fx(p.y - w.y)}</b></span>`; }
    else if (cur.cmd === 'REC' && cur.p1) html = `<span class="se-dk">Ancho <b>${fx(Math.abs(p.x - cur.p1.x))}</b></span><span class="se-dk">Alto <b>${fx(Math.abs(p.y - cur.p1.y))}</b></span>`;
    if (!html) { d.hidden = true; return; }
    d.innerHTML = html; d.hidden = false;
    const { W } = canvasSize(), px = X(p.x) + 18, py = Y(p.y) - 8;
    d.style.left = Math.min(px, W - 260) + 'px'; d.style.top = Math.max(4, py) + 'px';
  }

  // ═══ PUNTOS: referencias, ORTO, rejilla ═══
  function lastPoint() {
    const c = st.cur; if (!c) return null;
    if (c.cmd === 'L') return c.pts.length ? c.pts[c.pts.length - 1] : null;
    if (c.cmd === 'REC') return c.p1;
    if (c.cmd === 'CI') return c.c;
    if (c.cmd === 'V' && c.vi != null) return vertexAt(c);
    return null;
  }
  // candidatos de referencia en coordenadas del mundo
  function snapCands() {
    const out = [], O = st.osnap;
    if (O.end) out.push({ p: { x: 0, y: 0 }, snap: 'ori' });      // el origen de la grilla
    const segs = [];   // tramos rectos para intersección y perpendicular
    st.cons.forEach((c, i) => {
      const of = 'C' + (i + 1);
      if (c.kind === 'circ') {
        if (O.cen) out.push({ p: { x: c.cx, y: c.cy }, snap: 'cen', of });
        if (O.qua) [0, 90, 180, 270].forEach(a => out.push({ p: { x: c.cx + c.r * Math.cos(a * deg), y: c.cy + c.r * Math.sin(a * deg) }, snap: 'qua', of }));
        return;
      }
      SG.edges(c).forEach(e => {
        if (O.end) out.push({ p: { x: e.x1, y: e.y1 }, snap: 'end', of });
        if (e.t === 'L') {
          if (O.mid) out.push({ p: { x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 }, snap: 'mid', of });
          segs.push([e.x1, e.y1, e.x2, e.y2, of]);
        } else {
          const am = e.a0 + e.da / 2;
          if (O.mid) out.push({ p: { x: e.cx + e.r * Math.cos(am), y: e.cy + e.r * Math.sin(am) }, snap: 'mid', of });
          if (O.cen) out.push({ p: { x: e.cx, y: e.cy }, snap: 'cen', of });
        }
      });
    });
    if (st.cur && st.cur.cmd === 'L') {
      const P = st.cur.pts, of = 'C' + (st.cons.length + 1);
      P.forEach((p, i) => {
        if (O.end && i < P.length - 1) out.push({ p: { x: p.x, y: p.y }, snap: 'end', of });
        if (i > 0 && !P[i - 1].a) { const q = P[i - 1]; if (O.mid) out.push({ p: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, snap: 'mid', of }); segs.push([q.x, q.y, p.x, p.y, of]); }
      });
    }
    if (O.int) for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const [a, b, c, d] = segs[i], [e, f, g, h] = segs[j];
      const den = (c - a) * (h - f) - (d - b) * (g - e); if (Math.abs(den) < 1e-14) continue;
      const t = ((e - a) * (h - f) - (f - b) * (g - e)) / den, u = ((e - a) * (d - b) - (f - b) * (c - a)) / den;
      if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) out.push({ p: { x: a + t * (c - a), y: b + t * (d - b) }, snap: 'int', of: `${segs[i][4]} y ${segs[j][4]}` });
    }
    const last = lastPoint();
    if (O.per && last) segs.forEach(([a, b, c, d, of]) => {
      const dx = c - a, dy = d - b, L2 = dx * dx + dy * dy; if (L2 < 1e-18) return;
      const t = ((last.x - a) * dx + (last.y - b) * dy) / L2;
      if (t > 1e-9 && t < 1 - 1e-9) out.push({ p: { x: a + t * dx, y: b + t * dy }, snap: 'per', of });
    });
    return out;
  }
  // punto al que apunta el cursor: referencia > ORTO > rejilla > cursor libre
  function target(m) {
    const raw = toW(m.x, m.y);
    if (st.flags.refent) {
      let best = null, bd = SNAP_PX;
      snapCands().forEach(c => { const d = Math.hypot(X(c.p.x) - m.x, Y(c.p.y) - m.y); if (d < bd) { bd = d; best = c; } });
      if (best) return best;
    }
    let p = { x: raw.x, y: raw.y };
    const last = lastPoint(), cur = st.cur;
    const ortho = st.flags.orto && last && cur && ((cur.cmd === 'L' && cur.step !== 'sweep' && cur.sweep == null) || (cur.cmd === 'V' && cur.vi != null));
    if (st.flags.snap) { const s = st.flags.step; p = { x: Math.round(p.x / s) * s, y: Math.round(p.y / s) * s }; }
    if (ortho) { if (Math.abs(p.x - last.x) >= Math.abs(p.y - last.y)) p.y = last.y; else p.x = last.x; }
    return { p };
  }

  // ═══ LÍNEA DE COMANDOS ═══
  function log(t, cls) {
    st.hist.push({ t, cls: cls || '' });
    if (st.hist.length > 200) st.hist.shift();
    el.hist.innerHTML = st.hist.slice(-40).map(h => `<div class="se-hl ${h.cls ? 'sl-' + h.cls : ''}">${esc(h.t)}</div>`).join('');
    el.hist.scrollTop = el.hist.scrollHeight;
  }
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function promptText() {
    const c = st.cur;
    if (st.from) return st.from.base ? 'Desplazamiento desde el punto base (@dx;dy):' : 'DESDE · punto base (clic o x;y):';
    if (!c) return 'Comando:';
    if (c.cmd === 'L') {
      if (c.step === 'sweep') return `Punto final del arco (Ctrl: del otro lado) o ángulo° (− = horario) [Línea/Cerrar/Deshacer]:`;
      if (!c.pts.length) return c.arcFirst ? 'Arco · primer punto [DESDE]:' : 'Primer punto [DESDE]:';
      if (c.sweep != null) return `Punto final del arco de ${fN(c.sweep / deg)}° (Ctrl: del otro lado) [Cerrar/Deshacer]:`;
      return `Siguiente punto [Arco/${c.pts.length >= 3 || c.pts.some(p => p.a) ? 'Cerrar/' : ''}Deshacer]:`;
    }
    if (c.cmd === 'REC') return c.p1 ? 'Esquina opuesta (@ancho;alto o x;y):' : 'Primera esquina [DESDE]:';
    if (c.cmd === 'CI') return !c.c ? 'Centro [DESDE]:' : c.diam ? 'Diámetro:' : 'Radio o [Diámetro]:';
    if (c.cmd === 'PL') return 'Punto de inserción, esquina inferior izquierda (clic o x;y) [Girar/Espejar/DESDE]:';
    if (c.cmd === 'V') {
      if (!c.con) return 'Elegí el contorno (clic encima o su número):';
      if (c.vi == null) return `Vértice de ${conLabel(c.con)} (clic o su número; + en el medio de un lado agrega uno):`;
      return `Nuevo lugar del vértice ${c.ins ? 'nuevo' : c.vi + 1} (clic, x;y o @dx;dy desde donde estaba) [Borrar]:`;
    }
    return 'Comando:';
  }
  const arcOnOf = c => !!(c && c.cmd === 'L' && (c.arcFirst || c.step === 'sweep' || c.sweep != null));
  function setPrompt() {
    el.prompt.textContent = promptText();
    const c = st.cur;
    el.stat.textContent = !c ? (st.sel ? `C${st.cons.findIndex(q => q.id === st.sel) + 1} elegido · Supr lo borra` : 'Listo') :
      c.cmd === 'L' ? `Trazando C${st.cons.length + 1}${arcOnOf(c) ? ' · tramo en arco' : st.flags.orto ? ' con ORTO' : ''}` : c.cmd === 'REC' ? 'Rectángulo' : c.cmd === 'CI' ? (st.from ? 'Círculo: centro con DESDE' : 'Círculo') :
      c.cmd === 'PL' ? `Plantilla · ${SPL.byKey(st.tpl.key).name}` : c.cmd === 'V' ? (c.con ? `Vértices de ${conLabel(c.con)}` : 'Vértices') : '';
    const arcOn = !!(c && c.cmd === 'L' && (c.arcFirst || c.step === 'sweep' || c.sweep != null));
    el.tools.querySelectorAll('[data-cmd]').forEach(b => { const k = b.dataset.cmd; b.classList.toggle('on', !!c && (k === 'A' ? arcOn : k === 'L' ? c.cmd === 'L' && !arcOn : k === c.cmd)); b.setAttribute('aria-pressed', b.classList.contains('on')); });
  }
  const CMDS = { L: 'L', LINEA: 'L', 'LÍNEA': 'L', REC: 'REC', RECTANGULO: 'REC', 'RECTÁNGULO': 'REC', CI: 'CI', CIRCULO: 'CI', 'CÍRCULO': 'CI', A: 'A', ARCO: 'A', U: 'U', DESHACER: 'U', BORRAR: 'B', SUPR: 'B', B: 'B',
    V: 'V', VE: 'V', VERTICES: 'V', 'VÉRTICES': 'V', VERTICE: 'V', 'VÉRTICE': 'V', PL: 'PL', PLANTILLA: 'PL', PERFIL: 'PL', PERFILES: 'PL' };
  const LOGN = { L: 'LÍNEA (L)', REC: 'RECTÁNGULO (REC)', CI: 'CÍRCULO (CI)', A: 'ARCO (A)', B: 'BORRAR', U: 'DESHACER (U)', V: 'VÉRTICES (V)', PL: 'PLANTILLA (PL)' };
  function run(raw) {
    if (!st) return;
    const s = String(raw).trim(), S = s.toUpperCase();
    const c = st.cur;
    if (!s) {   // Enter vacío
      if (!c && !st.from) { if (st.lastCmd) start(st.lastCmd); return; }
      if (c && c.cmd === 'L' && c.step === 'sweep' && c.pts.length) { c.sweep = Math.PI; c.step = 'next'; log(`${promptText()} ↵`, 'in'); log('→ arco de 180°', 'out'); setPrompt(); renderAll(); return; }
      if (c && c.cmd === 'L' && c.pts.length) { log('C cierra el contorno; Esc termina sin cerrar.', 'info'); return; }
      if (c && c.cmd === 'PL' && !st.from) { if (!st.cons.length) { log(`${promptText()} ↵`, 'in'); insertTpl({ x: 0, y: 0 }); } else log('Dá el punto de inserción: clic en el dibujo o x;y (Enter solo la pone en 0;0 cuando el dibujo está vacío).', 'info'); return; }
      if (c && c.cmd === 'V') { if (c.vi != null) { c.vi = null; c.ins = null; log('→ vértice suelto', 'out'); setPrompt(); renderAll(); } else endCmd(); return; }
      return;
    }
    log(`${promptText()} ${s}`, 'in');
    // DESDE dentro de cualquier pedido de punto
    if ((S === 'DESDE' || S === 'DES' || S === 'FROM') && wantsPoint()) { st.from = { base: null }; setPrompt(); renderAll(); return; }
    if (st.from) {
      const p = parsePoint(s, st.from.base || { x: 0, y: 0 }, !!st.from.base);
      if (p.err) { log(p.err, 'err'); return; }
      if (!st.from.base) { st.from.base = p; log(`→ base ${fx(p.x)} ; ${fx(p.y)}`, 'out'); setPrompt(); renderOverlay(); return; }
      st.from = null; givePoint(p); return;
    }
    if (!c) {
      const k = CMDS[S];
      if (!k) { log(`«${s}» no es un comando. Probá L (línea), REC, CI (círculo), A (arco), PL (plantilla), V (vértices), U (deshacer).`, 'err'); return; }
      if (k === 'U') { undo(); return; }
      if (k === 'B') { delSel(); return; }
      start(k); return;
    }
    if ((c.cmd === 'V' || c.cmd === 'PL') && (S === 'U' || S === 'DESHACER')) {   // deshace sin salir del comando
      undo(); if (c.cmd === 'V') { c.vi = null; c.ins = null; if (!conById(c.con)) c.con = null; } setPrompt(); renderAll(); return;
    }
    if (c.cmd === 'V') {
      const nC = /^C?(\d+)$/.exec(S);
      if (!c.con || (c.vi == null && nC && S.startsWith('C'))) {
        if (nC && +nC[1] >= 1 && +nC[1] <= st.cons.length) { vPick(st.cons[+nC[1] - 1].id); return; }
        log(`Elegí el contorno con un clic o escribí su número (1 a ${st.cons.length}).`, 'err'); return;
      }
      if (c.vi == null) {
        const N = vCount(c.con);
        if (nC && +nC[1] >= 1 && +nC[1] <= N) { c.vi = +nC[1] - 1; c.ins = null; setPrompt(); renderAll(); return; }
        log(nC ? `${conLabel(c.con)} tiene ${N} vértices: escribí un número del 1 al ${N}.` : 'Elegí un vértice con un clic (o escribí su número).', 'err'); return;
      }
      if (S === 'B' || S === 'BORRAR') { vDelete(); return; }
    }
    if (c.cmd === 'PL') {
      if (S === 'G' || S === 'GIRAR') { tplOpt('rot'); return; }
      if (S === 'E' || S === 'ESPEJAR') { tplOpt('mir'); return; }
    }
    if (c.cmd === 'L') {
      if (c.step === 'sweep') {
        if (S === 'L' || S === 'LINEA' || S === 'LÍNEA') { c.step = 'next'; c.sweep = null; log('→ vuelve a tramos rectos', 'out'); setPrompt(); renderAll(); return; }
        if (S === 'U' || S === 'DESHACER' || S === 'H') { lineUndo(); return; }
        if (S === 'A' || S === 'ARCO') { setPrompt(); return; }
        if (S === 'C' || S === 'CERRAR') {               // cierra con un arco tangente hasta el primer punto
          if (c.pts.length < 2) { log('Para cerrar con un arco hace falta al menos un tramo antes.', 'err'); return; }
          const phi = arcSweepTo(c, c.pts[0]); c.sweep = phi || null; c.step = 'next'; lineClose(); return;
        }
        const a = num(s);
        if (isFinite(a)) {                               // número solo: ángulo barrido (como el tablero: A ↵ 180 ↵)
          if (a === 0 || Math.abs(a) >= 360) { log('El ángulo barrido va entre −360° y 360°, sin 0 (+ antihorario).', 'err'); return; }
          c.sweep = a * deg; c.step = 'next'; log(`→ arco de ${fN(a)}°`, 'out'); setPrompt(); renderAll(); return;
        }
        // si no, es el punto final del arco (tangente): sigue abajo como un punto
      }
      if (S === 'C' || S === 'CERRAR') { lineClose(); return; }
      if (S === 'U' || S === 'DESHACER' || S === 'H') { lineUndo(); return; }
      if ((S === 'A' || S === 'ARCO') && c.pts.length) { c.step = 'sweep'; c.sweep = null; setPrompt(); renderAll(); return; }
      if ((S === 'L' || S === 'LINEA' || S === 'LÍNEA') && c.pts.length) { c.sweep = null; c.step = 'next'; setPrompt(); renderOverlay(); return; }
    }
    if (c.cmd === 'CI' && c.c && !c.diam && (S === 'D' || S === 'DIAMETRO' || S === 'DIÁMETRO')) { c.diam = true; setPrompt(); renderOverlay(); return; }
    if (c.cmd === 'CI' && c.c) {
      const v = num(s);
      if (isFinite(v)) { if (v <= 0) { log('El tamaño tiene que ser positivo.', 'err'); return; } addCircle(c.c, c.diam ? v / 2 : v); return; }
    }
    if (c.cmd === 'REC' && c.p1) {
      const p = parsePoint(s, c.p1, true, true);
      if (p.err) { log(p.err, 'err'); return; }
      addRect(c.p1, p); return;
    }
    // un punto
    const base = lastPoint() || { x: 0, y: 0 };
    const p = parsePoint(s, base, !!lastPoint());
    if (p.err) { log(p.err, 'err'); return; }
    givePoint(p);
  }
  const wantsPoint = () => { const c = st.cur; return !!c && (c.cmd === 'L' || (c.cmd === 'REC') || (c.cmd === 'CI' && !c.c) || c.cmd === 'PL' || (c.cmd === 'V' && c.vi != null)); };
  // texto → punto. rel: hay punto anterior (permite «d» sola y @). recRel: en REC, x;y sin @ es absoluto igual
  function parsePoint(s, base, rel) {
    let t = s.replace(/\s+/g, '').replace(/−/g, '-');
    const isRel = t.startsWith('@');
    if (isRel) t = t.slice(1);
    if (isRel && !rel && !(st.from && st.from.base)) return { err: 'Todavía no hay un punto anterior: dá el primero como x;y o con un clic.' };
    const b = isRel ? base : { x: 0, y: 0 };
    if (t.includes('<')) {
      const [dS, aS] = t.split('<'), d = num(dS), a = num(aS);
      if (!isFinite(d) || !isFinite(a)) return { err: 'Polar: @distancia<ángulo, por ejemplo @20<90.' };
      const o = isRel ? base : { x: 0, y: 0 };
      return { x: o.x + d * Math.cos(a * deg), y: o.y + d * Math.sin(a * deg) };
    }
    let parts;
    if (t.includes(';')) parts = t.split(';');
    else if ((t.match(/,/g) || []).length === 1) parts = t.split(',');
    else if ((t.match(/,/g) || []).length > 1) return { err: 'Con decimales con coma, separá x e y con «;» (por ejemplo 2,5;4).' };
    else parts = [t];
    if (parts.length === 2) {
      const x = num(parts[0]), y = num(parts[1]);
      if (!isFinite(x) || !isFinite(y)) return { err: `No entiendo «${s}» como punto. Usá x;y, @dx;dy o @d<ángulo.` };
      return { x: b.x + x, y: b.y + y };
    }
    const d = num(parts[0]);
    if (isFinite(d) && parts.length === 1) {
      if (!rel) return { err: 'Para dar una distancia sola hace falta un punto anterior. El primer punto va como x;y o con un clic.' };
      // en la dirección del cursor (con ORTO, en el eje más cercano)
      let dx = 1, dy = 0;
      if (st.mouse) { const w = target(st.mouse).p; dx = w.x - base.x; dy = w.y - base.y; }
      if (Math.hypot(dx, dy) < 1e-12) { dx = 1; dy = 0; }
      if (st.flags.orto) { if (Math.abs(dx) >= Math.abs(dy)) { dx = Math.sign(dx) || 1; dy = 0; } else { dy = Math.sign(dy); dx = 0; } }
      const n = Math.hypot(dx, dy);
      return { x: base.x + d * dx / n, y: base.y + d * dy / n };
    }
    return { err: `No entiendo «${s}». Usá x;y, @dx;dy, @d<ángulo o una distancia.` };
  }
  function start(k) {
    if (k === 'A') { st.cur = { cmd: 'L', pts: [], step: 'next', sweep: null, arcFirst: true }; }
    else if (k === 'L') st.cur = { cmd: 'L', pts: [], step: 'next', sweep: null };
    else if (k === 'REC') st.cur = { cmd: 'REC', p1: null };
    else if (k === 'CI') st.cur = { cmd: 'CI', c: null, diam: false };
    else if (k === 'PL') st.cur = { cmd: 'PL' };
    else if (k === 'V') {
      if (!st.cons.length) { log('Todavía no hay contornos para editar.', 'err'); return; }
      st.cur = { cmd: 'V', con: st.sel && conById(st.sel) ? st.sel : st.cons.length === 1 ? st.cons[0].id : null, vi: null, ins: null };
    }
    st.lastCmd = k === 'A' ? 'L' : k; st.from = null;
    if (k !== 'V') st.sel = null; else st.sel = st.cur.con;
    log(`Comando: ${LOGN[k]}`, 'cmd');
    setPrompt(); renderAll();
  }
  function endCmd(msg) { st.cur = null; st.from = null; if (msg) log(msg, 'info'); setPrompt(); renderAll(); }
  function givePoint(p) {
    const c = st.cur; if (!c) return;
    if (c.cmd === 'L') {
      if (c.pts.length && Math.hypot(p.x - c.pts[c.pts.length - 1].x, p.y - c.pts[c.pts.length - 1].y) < 1e-9) { log('Es el mismo punto.', 'err'); return; }
      if (c.step === 'sweep' && c.pts.length) {         // punto final de un arco tangente (con Ctrl, del otro lado)
        const phi = arcNow(c, p); if (phi == null) { log('Ese punto no sirve para un arco tangente (es el mismo punto o queda justo detrás de la tangente). Escribí el ángulo o elegí otro punto.', 'err'); return; }
        c.sweep = phi; c.step = 'next';
        log(`→ arco${phi ? ` de ${fN(phi / deg)}°${st.flip ? ' (del otro lado, Ctrl)' : ''}` : ' (sobre la tangente: queda recto)'}`, 'out');
      } else if (c.sweep != null && st.flip) {          // ángulo escrito, dado vuelta con Ctrl al hacer clic
        c.sweep = -c.sweep; log(`→ arco de ${fN(c.sweep / deg)}° (del otro lado, Ctrl)`, 'out');
      }
      if (c.pts.length >= 2 && Math.hypot(p.x - c.pts[0].x, p.y - c.pts[0].y) < 1e-9) { if (c.sweep != null) c.pts[c.pts.length - 1].a = c.sweep; lineClose(true); return; }
      if (c.pts.length) { c.pts[c.pts.length - 1].a = c.sweep != null ? c.sweep : 0; c.sweep = null; }
      c.pts.push({ x: p.x, y: p.y, a: 0 });
      log(`→ ${fx(p.x)} ; ${fx(p.y)}`, 'out');
      if (c.arcFirst && c.pts.length === 1) { c.arcFirst = false; c.step = 'sweep'; }
    } else if (c.cmd === 'REC') {
      if (!c.p1) { c.p1 = p; log(`→ ${fx(p.x)} ; ${fx(p.y)}`, 'out'); }
      else { addRect(c.p1, p); return; }
    } else if (c.cmd === 'CI') {
      if (!c.c) { c.c = p; log(`→ centro ${fx(p.x)} ; ${fx(p.y)}`, 'out'); }
      else { addCircle(c.c, Math.hypot(p.x - c.c.x, p.y - c.c.y)); return; }
    } else if (c.cmd === 'PL') { insertTpl(p); return; }
    else if (c.cmd === 'V') { if (c.vi != null) vMove(p); return; }
    setPrompt(); renderAll();
  }
  // Arco tangente (como el arco de la polilínea de AutoCAD): sale del último punto en la dirección
  // en que terminaba el tramo anterior y llega a p. Sin tramo anterior: semicírculo (180°, antihorario).
  function tangentOut(c) {
    const P = c.pts, n = P.length; if (n < 2) return null;
    const a = P[n - 2], b = P[n - 1];
    if (!a.a) { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy); return L > 1e-12 ? { x: dx / L, y: dy / L } : null; }
    const arc = SG.arcOf(a.x, a.y, b.x, b.y, a.a); if (!arc) return null;
    const ang = arc.a0 + a.a, sg = Math.sign(a.a);      // tangente al final del arco anterior
    return { x: -Math.sin(ang) * sg, y: Math.cos(ang) * sg };
  }
  function arcSweepTo(c, p) {
    const last = c.pts[c.pts.length - 1], t = tangentOut(c);
    const cx = p.x - last.x, cy = p.y - last.y;
    if (Math.hypot(cx, cy) < 1e-12) return null;
    if (!t) return Math.PI;
    const phi = 2 * Math.atan2(t.x * cy - t.y * cx, t.x * cx + t.y * cy);
    if (Math.abs(phi) > 2 * Math.PI - 1e-6) return null;  // justo detrás de la tangente: no hay arco
    return Math.abs(phi) < 1e-9 ? 0 : phi;               // 0: el punto está sobre la tangente → tramo recto               // 0: el punto está sobre la tangente → tramo recto
  }
  // Ángulo del arco que sale si el punto final es p: el tangente (o el escrito); con Ctrl u Option apretado,
  // el mismo arco del otro lado de la cuerda (ángulo con el signo cambiado)
  function arcNow(c, p) {
    let a = c.sweep != null ? c.sweep : c.step === 'sweep' ? arcSweepTo(c, p) : 0;
    if (a == null) return null;
    return st.flip && a ? -a : a;
  }
  function lineUndo() {
    const c = st.cur; if (!c || c.cmd !== 'L' || !c.pts.length) return;
    c.pts.pop(); if (c.pts.length) c.pts[c.pts.length - 1].a = 0; c.sweep = null; c.step = 'next';
    log('→ tramo deshecho', 'out'); setPrompt(); renderAll();
  }
  function lineClose(viaPoint) {
    const c = st.cur;
    const P = c.pts;
    if (c.sweep != null && !viaPoint) { P[P.length - 1].a = c.sweep; c.sweep = null; }
    const ok = P.length >= 3 || (P.length === 2 && P.some(p => p.a));
    if (!ok) { log('Para cerrar hacen falta al menos 3 puntos (o 2 con un arco).', 'err'); return; }
    push();
    const con = { id: newId(), mat: null, kind: 'poly', pts: P.map(p => ({ x: p.x, y: p.y, a: p.a || 0 })) };
    st.cons.push(con);
    const nl = P.length;
    log(`→ contorno C${st.cons.length} cerrado (${nl} lado${nl === 1 ? '' : 's'})`, 'out');
    st.cur = null; st.from = null;
    askMat(con);
  }
  function addRect(p1, p2) {
    const x0 = Math.min(p1.x, p2.x), y0 = Math.min(p1.y, p2.y), w = Math.abs(p2.x - p1.x), h = Math.abs(p2.y - p1.y);
    if (w < 1e-9 || h < 1e-9) { log('El rectángulo no puede tener ancho o alto cero.', 'err'); return; }
    push();
    const con = SG.rectC(x0, y0, w, h, null, newId()); con.pts.forEach(p => { p.a = 0; });
    st.cons.push(con);
    log(`→ rectángulo ${fx(w)} × ${fx(h)} desde ${fx(x0)} ; ${fx(y0)} (C${st.cons.length})`, 'out');
    st.cur = null; st.from = null;
    askMat(con);
  }
  function addCircle(c0, r) {
    if (!(r > 1e-9)) { log('El radio tiene que ser positivo.', 'err'); return; }
    push();
    const con = SG.circC(c0.x, c0.y, r, null, newId());
    st.cons.push(con);
    log(`→ círculo Ø ${fx(2 * r)} con centro ${fx(c0.x)} ; ${fx(c0.y)} (C${st.cons.length})`, 'out');
    st.cur = null; st.from = null;
    askMat(con);
  }
  function delSel() {
    if (!st.sel) { log('Elegí un contorno (clic encima o en la lista) para borrarlo.', 'info'); return; }
    const i = st.cons.findIndex(c => c.id === st.sel); if (i < 0) return;
    push(); st.cons.splice(i, 1); st.sel = null;
    log(`→ C${i + 1} borrado (los siguientes se renumeran)`, 'out'); setPrompt(); renderAll();
  }

  // ═══ VÉRTICES: mover un vértice, agregar uno en el medio de un lado, borrar uno ═══
  const conById = id => st.cons.find(q => q.id === id);
  const conLabel = id => 'C' + (st.cons.findIndex(q => q.id === id) + 1);
  // agarraderas: vértices (v), medio de los lados rectos (m); en un círculo, centro (c) y radio (r)
  function vList(con) {
    if (con.kind === 'circ') return [{ x: con.cx, y: con.cy, kind: 'c', i: 0 }, { x: con.cx + con.r, y: con.cy, kind: 'r', i: 1 }];
    const P = con.pts, out = P.map((p, i) => ({ x: p.x, y: p.y, kind: 'v', i }));
    P.forEach((p, i) => { if (!p.a) { const q = P[(i + 1) % P.length]; out.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, kind: 'm', i }); } });
    return out;
  }
  const vCount = id => { const c = conById(id); return !c ? 0 : c.kind === 'circ' ? 2 : c.pts.length; };
  // dónde está ahora el vértice que se mueve (o el medio del lado donde se agrega uno)
  function vertexAt(cur) {
    const con = conById(cur.con); if (!con || cur.vi == null) return null;
    if (con.kind === 'circ') return cur.vi === 0 ? { x: con.cx, y: con.cy } : { x: con.cx + con.r, y: con.cy };
    if (cur.ins != null) { const p = con.pts[cur.ins], q = con.pts[(cur.ins + 1) % con.pts.length]; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
    const p = con.pts[cur.vi]; return p ? { x: p.x, y: p.y } : null;
  }
  // el contorno como quedaría con el vértice en p (los arcos que llegan conservan su ángulo barrido)
  function vApply(con, cur, p) {
    const n = JSON.parse(JSON.stringify(con)); delete n.name;
    if (n.kind === 'circ') { if (cur.vi === 0) { n.cx = p.x; n.cy = p.y; } else n.r = Math.hypot(p.x - n.cx, p.y - n.cy); return n; }
    n.kind = 'poly';
    if (cur.ins != null) n.pts.splice(cur.ins + 1, 0, { x: p.x, y: p.y, a: 0 });
    else { n.pts[cur.vi].x = p.x; n.pts[cur.vi].y = p.y; }
    return n;
  }
  // un contorno solo, ¿es válido? (sin cruces consigo mismo, con área)
  function conOK(n, label) {
    if (n.kind === 'circ') return n.r > 1e-9 ? null : 'el radio tiene que ser positivo';
    const a = SG.analyze([{ ...n, mat: 1, label: label || 'C' }], [{ id: 1, name: 'M', E: 1, ref: true }]);
    return a.ok ? null : a.err.replace(/\.$/, '').replace(/^El /, 'el ');
  }
  function vReplace(con, n, msg) {
    const why = conOK(n, conLabel(con.id));
    if (why) { log(`Así no: ${why}. Elegí otro lugar o Enter para soltar el vértice.`, 'err'); return false; }
    push();
    const i = st.cons.indexOf(con); st.cons[i] = { ...n, id: con.id, mat: con.mat };
    log(msg, 'out');
    return true;
  }
  function vMove(p) {
    const c = st.cur, con = conById(c.con); if (!con) return;
    const was = vertexAt(c);
    if (was && Math.hypot(p.x - was.x, p.y - was.y) < 1e-9 && c.ins == null) { log('Es el mismo lugar.', 'info'); return; }
    const what = con.kind === 'circ' ? (c.vi === 0 ? 'centro' : 'radio') : c.ins != null ? 'vértice nuevo' : `vértice ${c.vi + 1}`;
    const n = vApply(con, c, p);
    const ok = vReplace(con, n, con.kind === 'circ' && c.vi === 1 ? `→ ${conLabel(con.id)}: radio ${fx(n.r)}` : `→ ${conLabel(con.id)}: ${what} en ${fx(p.x)} ; ${fx(p.y)}`);
    if (!ok) return;
    c.vi = null; c.ins = null; setPrompt(); renderAll();
  }
  function vDelete() {
    const c = st.cur, con = c && c.cmd === 'V' ? conById(c.con) : null;
    if (!con || c.vi == null || c.ins != null) { log('Primero elegí un vértice.', 'info'); return; }
    if (con.kind === 'circ') { log('Un círculo no tiene vértices para borrar (se borra entero con Supr, sin el comando V).', 'err'); return; }
    const N = con.pts.length;
    if (N <= 3) { log('Tiene que quedar al menos un triángulo (3 vértices).', 'err'); return; }
    const n = JSON.parse(JSON.stringify(con)); delete n.name; n.kind = 'poly';
    const i = c.vi, prev = (i - 1 + N) % N, hadArc = n.pts[prev].a || n.pts[i].a;
    n.pts.splice(i, 1);
    if (hadArc) n.pts[(i - 1 + n.pts.length) % n.pts.length].a = 0;
    if (!vReplace(con, n, `→ ${conLabel(con.id)}: vértice ${i + 1} borrado${hadArc ? ' (el tramo nuevo queda recto)' : ''}`)) return;
    c.vi = null; c.ins = null; setPrompt(); renderAll();
  }
  // clic con el comando V: agarradera del contorno elegido, o elegir otro contorno
  function vClick(m) {
    const c = st.cur;
    if (c.con) {
      const con = conById(c.con);
      let best = null, bd = 10;
      if (con) vList(con).forEach(g => { const d = Math.hypot(X(g.x) - m.x, Y(g.y) - m.y); if (d < bd || (d <= bd + 1e-9 && best && best.kind === 'm' && g.kind !== 'm')) { bd = d; best = g; } });
      if (best) {
        if (best.kind === 'm') { c.ins = best.i; c.vi = best.i + 1; } else { c.ins = null; c.vi = best.i; }
        log(`Vértice: clic → ${best.kind === 'm' ? `nuevo, en el medio del lado ${best.i + 1}` : best.kind === 'c' ? 'centro' : best.kind === 'r' ? 'radio' : best.i + 1}`, 'in');
        setPrompt(); renderAll(); return;
      }
    }
    const h = hitCon(m);
    if (h) { vPick(h); return; }
    log(c.con ? 'Tocá un vértice (cuadradito numerado) o el + del medio de un lado; para otro contorno, clic encima de él.' : 'Tocá un contorno.', 'info');
  }
  function vPick(id) { const c = st.cur; c.con = id; c.vi = null; c.ins = null; st.sel = id; log(`→ ${conLabel(id)}`, 'out'); setPrompt(); renderAll(); }

  // ═══ PLANTILLA DE PERFILES (SPL, seccion-plantillas.js) ═══
  // medidas de cada familia en la unidad del editor (las de un perfil típico, en mm, convertidas)
  function tplState() {
    const vals = {};
    SPL.FAM.forEach(f => { vals[f.key] = {}; f.params.forEach(([k, , v, u]) => { vals[f.key][k] = v == null ? '' : u === '%' ? v : +fromSI(v / 1000).toPrecision(6); }); });
    return { key: 'Ipar', vals, rot: false, mir: false };
  }
  const mmPer = () => toSI(1) * 1000;                     // milímetros por unidad del editor
  function tplBuild(p) {
    const t = st.tpl;
    return SPL.build(t.key, t.vals[t.key], { rot: t.rot, mir: t.mir, x0: p ? p.x : 0, y0: p ? p.y : 0, mm: mmPer() });
  }
  function tplOpt(o) {
    st.tpl[o] = !st.tpl[o];
    log(o === 'rot' ? `→ ${st.tpl.rot ? 'girada 90°' : 'sin girar'}` : `→ ${st.tpl.mir ? 'espejada' : 'sin espejar'}`, 'out');
    renderRight(); renderOverlay();
  }
  function insertTpl(p) {
    const t = tplBuild(p); if (t.err) { log(t.err, 'err'); return; }
    push();
    const f = SPL.byKey(st.tpl.key), made = t.contours.map(cc => cc.kind === 'circ'
      ? { ...SG.circC(cc.cx, cc.cy, cc.r, cc.hole ? 'hueco' : null, newId()), hole: cc.hole }
      : { id: newId(), mat: cc.hole ? 'hueco' : null, kind: 'poly', pts: cc.pts.map(q => ({ x: q.x, y: q.y, a: q.a || 0 })), hole: cc.hole });
    const solid = made.filter(c => !c.hole), holes = made.filter(c => c.hole);
    const k0 = st.cons.length + 1;
    const dims = `${nz(fx(t.w, 3))} × ${nz(fx(t.h, 3))}`;
    solid.forEach(c => { delete c.hole; c.name = `${f.name} ${dims}`; st.cons.push(c); });
    const main = solid[0]; main.mat = proposeMat(main);   // el material se propone antes de poner los huecos
    holes.forEach(c => { delete c.hole; c.name = 'hueco del ' + f.name.toLowerCase(); st.cons.push(c); });
    log(`→ ${f.name} ${dims} desde ${fx(p.x)} ; ${fx(p.y)} (C${k0}${made.length > 1 ? `–C${st.cons.length}` : ''})`, 'out');
    st.cur = null; st.from = null;
    st.matPop = main.id; fitIfOut(main);
    setPrompt(); renderAll();
  }
  // dibujo chico de una plantilla (botones y vista previa del panel)
  function tplSVG(contours, W, H, pad, big) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    contours.forEach(c => { const b = SG.bounds(c); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); });
    const s = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1e-9), (H - 2 * pad) / Math.max(y1 - y0, 1e-9));
    const ox = (W - (x1 - x0) * s) / 2 - x0 * s, oy = (H + (y1 - y0) * s) / 2 + y0 * s;
    const px = x => (ox + x * s).toFixed(2), py = y => (oy - y * s).toFixed(2);
    const d = contours.map(c => {
      if (c.kind === 'circ') return `M${px(c.cx + c.r)},${py(c.cy)}A${(c.r * s).toFixed(2)},${(c.r * s).toFixed(2)} 0 1 0 ${px(c.cx - c.r)},${py(c.cy)}A${(c.r * s).toFixed(2)},${(c.r * s).toFixed(2)} 0 1 0 ${px(c.cx + c.r)},${py(c.cy)}Z`;
      const E = SG.edges(c); let t = `M${px(E[0].x1)},${py(E[0].y1)}`;
      E.forEach(e => { if (e.t === 'L') t += `L${px(e.x2)},${py(e.y2)}`; else { const r = (e.r * s).toFixed(2); t += `A${r},${r} 0 ${Math.abs(e.da) > Math.PI ? 1 : 0} ${e.da > 0 ? 0 : 1} ${px(e.x2)},${py(e.y2)}`; } });
      return t + 'Z';
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}" fill-rule="evenodd" fill="${big ? TH.rgba('acc', 0.14) : 'currentColor'}" fill-opacity="${big ? 1 : 0.22}" stroke="${big ? TH.c('acc') : 'currentColor'}" stroke-width="${big ? 1.4 : 1.1}" stroke-linejoin="round"/></svg>`;
  }
  const tplIcons = {};
  const tplIcon = key => tplIcons[key] || (tplIcons[key] = (() => { const f = SPL.byKey(key), v = {}; f.params.forEach(([k, , d]) => { v[k] = d == null ? '' : d; }); const t = SPL.build(key, v, { mm: 1 }); return t.err ? '' : tplSVG(t.contours, 34, 28, 2); })());
  function tplPanel() {
    const t = st.tpl, f = SPL.byKey(t.key), v = t.vals[t.key];
    const fams = SPL.FAM.map(q => `<button type="button" class="se-tf${q.key === t.key ? ' on' : ''}" aria-pressed="${q.key === t.key}" onclick="SE.tplFam('${q.key}')">${tplIcon(q.key)}<span><b>${q.name}</b><small>${q.sub}</small></span></button>`).join('');
    const rule = f.key === 'Upn' ? SPL.upnRule((+v.h || 0) * mmPer()) : null;
    const rows = f.params.map(([k, lab, , u]) => {
      const unit = u === '%' ? '%' : uL();
      const ph = k === 's' && f.key === 'Upn' ? ` placeholder="auto: ${rule.s}"` : '';
      return `<tr><td>${lab}</td><td><input class="se-in se-num" inputmode="decimal" value="${v[k] === '' ? '' : String(v[k]).replace('.', ',')}"${ph} aria-label="${lab} en ${unit}" onchange="SE.tplVal('${k}',this.value)"></td><td class="se-u">${unit}</td></tr>`;
    }).join('');
    const b = tplBuild();
    let prev = '', props = '';
    if (b.err) prev = `<p class="se-errbox">${esc(b.err)}</p>`;
    else {
      prev = `<div class="se-tpv">${tplSVG(b.contours, 232, 150, 14, true)}<span>${fx(b.w)} × ${fx(b.h)} ${uL()}</span></div>`;
      const cs = b.contours.map((c, i) => ({ ...c, id: i + 1, mat: c.hole ? 'hueco' : 1 })), a = SG.analyze(cs, [{ id: 1, name: 'M', E: 1, ref: true }]);
      if (a.ok) props = `<dl class="se-props"><dt>A</dt><dd><b>${fA(a.A)}</b> ${uA()}</dd><dt>I</dt><dd><b>${fA(a.I)}</b> ${uL()}⁴<span>eje horizontal por el baricentro</span></dd><dt>y꜀</dt><dd><b>${fx(a.yc)}</b> ${uL()}<span>desde la base de la plantilla</span></dd></dl>`;
    }
    return `<h3 class="se-h3">PLANTILLA</h3><div class="se-tfs">${fams}</div>
      <p class="se-mut se-tpt"><b>${f.name}</b> · medidas de un ${f.typical}: cambialas por las tuyas.</p>
      <table class="se-tpp"><tbody>${rows}</tbody></table>
      <div class="se-tpo"><button type="button" class="se-chip${t.rot ? ' on' : ''}" aria-pressed="${t.rot}" onclick="SE.tplOpt('rot')">Girar 90° <kbd>G</kbd></button><button type="button" class="se-chip${t.mir ? ' on' : ''}" aria-pressed="${t.mir}" onclick="SE.tplOpt('mir')">Espejar <kbd>E</kbd></button></div>
      ${prev}${props}
      <p class="se-note">${f.note}${rule && v.s === '' ? ` Con h = ${nz(fx((+v.h || 0) * mmPer(), 1))} mm: ${rule.s} %, tf medido a ${rule.at}.` : ''}</p>
      <p class="se-note"><b>Para ubicarla:</b> clic en el dibujo (con REFENT se engancha) o escribí x;y de la esquina inferior izquierda. Con el dibujo vacío, Enter la pone en 0;0. Después se elige el material; un tubo trae su hueco.</p>`;
  }

  // ── material del contorno recién cerrado ──
  // propone: dentro de otro contorno, el último material distinto del de ese contorno; afuera, el primero
  function proposeMat(con) {
    const tmp = st.cons.filter(c => c !== con && c.mat);
    const pt = innerPoint(con);
    let parent = null, pa = Infinity;
    tmp.forEach(c => { if (inside(c, pt)) { const A = SG.integrals(c).A; if (A < pa) { pa = A; parent = c; } } });
    if (!parent) return st.mats[0].id;
    const others = st.mats.filter(m => m.id !== parent.mat);
    return others.length ? others[others.length - 1].id : 'hueco';
  }
  function innerPoint(con) {
    const b = SG.bounds(con), y = b.y0 + (b.y1 - b.y0) * 0.5003;
    const ch = SG.chords(con, y);
    if (ch.length) return { x: (ch[0][0] + ch[0][1]) / 2, y };
    return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  }
  const inside = (c, p) => SG.chords(c, p.y).some(([a, b]) => p.x > a && p.x < b);
  function askMat(con) {
    con.mat = proposeMat(con);
    st.matPop = con.id;
    fitIfOut(con);
    setPrompt(); renderAll();
  }
  // si lo nuevo queda fuera de la vista, se encuadra todo
  function fitIfOut(con) {
    const b = SG.bounds(con), { W, H } = canvasSize(), m = 20;
    if (X(b.x0) < m || X(b.x1) > W - 50 || Y(b.y1) < m || Y(b.y0) > H - m) fit();
  }
  function setConMat(id, mat, fromPop) {
    mat = asMat(mat);
    const c = st.cons.find(q => q.id === id); if (!c) return;
    if (mat === '+') { push(); const m = addMat(); c.mat = m.id; }
    else { if (c.mat !== mat && !fromPop) push(); c.mat = mat; }
    if (fromPop) st.matPop = null;
    renderAll();
  }

  // ── materiales ──
  function addMat() {
    const id = nextMatId(st.mats);
    const m = { id, name: 'Material ' + id, E: +fEFromSI(200e9).toPrecision(8), alpha: 12, ref: false };
    st.mats.push(m); return m;
  }
  function usedElsewhere(mid) {
    mid = asMat(mid);
    return fSegs.filter(s => s.id !== st.segId && s.secType === 'drawn' && (s.contours || []).some(c => c.mat === mid)).map(s => 'S' + (fSegs.indexOf(s) + 1));
  }
  function delMat(mid) {
    mid = asMat(mid);
    if (st.mats.length < 2) { log('Tiene que quedar al menos un material.', 'err'); return; }
    const here = st.cons.filter(c => c.mat === mid).length, other = usedElsewhere(mid);
    if (here) { log(`${ML(mid)} se usa en ${here} contorno${here === 1 ? '' : 's'} de esta sección: cambiales el material antes de borrarlo.`, 'err'); return; }
    if (other.length) { log(`${ML(mid)} se usa en ${other.join(', ')}: no se puede borrar.`, 'err'); return; }
    push();
    const was = st.mats.find(m => m.id === mid);
    st.mats = st.mats.filter(m => m.id !== mid);
    if (was && was.ref) st.mats[0].ref = true;
    renderAll();
  }
  function setMat(mid, f, v) {
    mid = asMat(mid);
    const m = st.mats.find(q => q.id === mid); if (!m) return;
    if (f === 'ref') { push(); st.mats.forEach(q => { q.ref = q.id === mid; }); renderAll(); return; }
    if (f === 'name') { const t = String(v).trim().slice(0, 40); if (t && t !== m.name) { push(); m.name = t; } renderLeft(); return; }
    const x = num(v);
    if (!isFinite(x) || (f === 'E' && x <= 0)) { log(f === 'E' ? 'E tiene que ser un número positivo.' : 'α tiene que ser un número.', 'err'); renderLeft(); return; }
    if (m[f] !== x) { push(); m[f] = x; }
    renderAll();
  }

  // ═══ PANELES ═══
  function swatch(id) { return id === 'hueco' ? '<span class="se-sw se-sw-h"></span>' : `<span class="se-sw" style="--c:var(--${PAL[matIdx(id) % PAL.length]})"></span>`; }
  function conShape(c) {
    if (c.name) return c.name;
    if (c.kind === 'circ') return `círculo Ø ${nz(fx(2 * c.r, 3))}`;
    if (c.kind === 'rect') { const b = SG.bounds(c); return `rectángulo ${nz(fx(b.x1 - b.x0, 3))} × ${nz(fx(b.y1 - b.y0, 3))}`; }
    const n = c.pts.length, arcs = c.pts.filter(p => p.a).length;
    return `cerrado · ${n} lado${n === 1 ? '' : 's'}${arcs ? ` (${arcs} arco${arcs === 1 ? '' : 's'})` : ''}`;
  }
  function renderLeft() {
    const E = fELabel();
    const mats = st.mats.map(m => `<div class="se-mat">
        <div class="se-mr">${swatch(m.id)}<span class="se-mid">${ML(m.id)}</span>
          <input class="se-in se-name" value="${esc(m.name)}" aria-label="Nombre de ${ML(m.id)}" onchange="SE.setMat('${m.id}','name',this.value)">
          <button type="button" class="se-ref${m.ref ? ' on' : ''}" aria-pressed="${m.ref}" title="Material de referencia: n = E / E_ref" onclick="SE.setMat('${m.id}','ref')">ref.</button>
          ${st.mats.length > 1 ? `<button type="button" class="se-x" aria-label="Borrar ${ML(m.id)}" onclick="SE.delMat('${m.id}')">✕</button>` : ''}</div>
        <div class="se-mr2"><i>E</i><input class="se-in se-num" inputmode="decimal" value="${String(m.E).replace('.', ',')}" aria-label="E de ${ML(m.id)} en ${E}" onchange="SE.setMat('${m.id}','E',this.value)"><span class="se-u">${E}</span>
          <i>α</i><input class="se-in se-num se-al" inputmode="decimal" value="${String(m.alpha).replace('.', ',')}" aria-label="α de ${ML(m.id)} en 10⁻⁶/°C" onchange="SE.setMat('${m.id}','alpha',this.value)"><span class="se-u">·10⁻⁶/°C</span></div>
      </div>`).join('');
    const a = st.cons.length ? analyze() : null;
    const opts = c => st.mats.map(m => `<option value="${m.id}"${c.mat === m.id ? ' selected' : ''}>${ML(m.id)}</option>`).join('') + `<option value="hueco"${c.mat === 'hueco' ? ' selected' : ''}>Hueco</option>`;
    const rows = st.cons.map((c, i) => `<tr class="${st.sel === c.id ? 'on' : ''}" onclick="SE.select(${c.id})">
        <td class="se-cid">C${i + 1}</td><td>${conShape(c)}</td>
        <td class="se-nw" onclick="event.stopPropagation()">${swatch(c.mat)}<select class="se-sel" aria-label="Material de C${i + 1}" onchange="SE.setConMat(${c.id},this.value)">${opts(c)}</select></td>
        <td class="se-num2">${fA(SG.integrals(c).A)}</td></tr>`).join('');
    const curRow = st.cur && st.cur.cmd === 'L' && st.cur.pts.length ? `<tr class="cur"><td class="se-cid">C${st.cons.length + 1}</td><td>trazando · ${Math.max(0, st.cur.pts.length - 1)} lado${st.cur.pts.length === 2 ? '' : 's'}</td><td class="se-mut">al cerrar</td><td class="se-num2">–</td></tr>` : '';
    el.left.innerHTML = `<h3 class="se-h3">MATERIALES</h3>${mats}
      <button type="button" class="se-add" onclick="SE.addMatUI()">+ Material</button>
      <p class="se-note">Es la misma lista para todas las secciones dibujadas de la viga. n = E / E<sub>ref</sub>; el de referencia se elige con «ref.». α se guarda para cuando la temperatura use el material (hoy el cálculo térmico usa el α de la carga).</p>
      <h3 class="se-h3">CONTORNOS</h3>
      <table class="se-tab"><thead><tr><th></th><th>forma</th><th>material</th><th>A (${uA()})</th></tr></thead><tbody>${rows}${curRow}</tbody></table>
      ${!st.cons.length && !curRow ? '<p class="se-note">Todavía no hay contornos: L (línea), REC (rectángulo), CI (círculo) o PL (plantilla de perfiles: I, U, C, L, tubos).</p>' : ''}
      <p class="se-note">Un contorno dentro de otro reemplaza el material de esa zona (barras dentro del hormigón, alma de otro material). «Hueco» deja la zona sin material.</p>`;
  }
  const HELP = [['20 ↵', 'Distancia en la dirección del cursor; con ORTO solo →, ↑, ← o ↓.'], ['@20<90', '20 a 90° desde el último punto.'], ['@15;5', '15 a la derecha y 5 arriba (también @15,5).'],
    ['0;20', 'Punto absoluto x = 0, y = 20 (también 0,20). Con decimales: 2,5;4.'], ['A ↵ clic', 'El tramo siguiente es un arco tangente al anterior: clic (o x;y) en el punto final. Sin tramo anterior, semicírculo.'], ['Ctrl + clic', 'Con Ctrl apretado (Option en Mac) el arco se da vuelta: queda del otro lado de la cuerda.'], ['A ↵ 180 ↵', 'Arco que barre 180° en sentido antihorario; con −180 (o -180), horario: del otro lado. ↵ solo es 180°. Después, el punto final o C. L vuelve a recto.'],
    ['DESDE ↵', 'Punto base (clic en una referencia) y después @dx;dy.'], ['C ↵', 'Cierra el contorno (vuelve al primer punto).'], ['U ↵', 'Deshace el último tramo.'], ['Esc', 'Termina sin cerrar (no cuenta como sección).'],
    ['PL ↵', 'Plantilla: un perfil I, IPN, UPN, C, L o tubo con sus medidas, que se cambian por las tuyas.'], ['V ↵', 'Vértices: mover un vértice de un contorno ya cerrado, agregar uno o borrarlo.']];
  function renderRight() {
    const c = st.cur, a = st.cons.length ? analyze() : null, E = fELabel();
    let h = '';
    if (st.matPop) h += matPopHTML();
    else if ((c && c.cmd === 'CI') || st.from) {
      h += `<h3 class="se-h3">DAR UN PUNTO</h3><table class="se-help">${[['4;4', 'Punto absoluto (origen 0;0 de la grilla).'], ['@4;4', '4 a la derecha y 4 arriba del último punto.'], ['DESDE ↵ clic @4;4', '4 y 4 desde el punto que se toque (esquina, borde…).'], ['clic', 'Sobre una referencia a objeto (se engancha).']].map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join('')}</table>` + osnapHTML();
    } else if (c && c.cmd === 'PL') {
      h += tplPanel();
    } else if (c && c.cmd === 'V') {
      const con = c.con ? conById(c.con) : null;
      h += `<div class="se-tip" role="note"><h3 class="se-h3">VÉRTICES${con ? ' · ' + conLabel(con.id) : ''}</h3>
        <p><b>1.</b> ${con ? `Contorno ${conLabel(con.id)} elegido (clic en otro para cambiar).` : 'Clic en el contorno que querés corregir (o escribí su número).'}</p>
        <p><b>2.</b> Clic en un vértice (cuadradito numerado) o escribí su número. El <b>+</b> del medio de un lado agrega un vértice ahí.${con && con.kind === 'circ' ? ' En un círculo: centro (lo mueve) o radio.' : ''}</p>
        <p><b>3.</b> Clic en el lugar nuevo (con REFENT se engancha; con ORTO va derecho), o escribí <code>x;y</code>, o <code>@dx;dy</code> desde donde estaba.</p>
        <p><code>B</code> (o Supr) borra el vértice elegido · Enter lo suelta · Esc termina.</p></div>
        <p class="se-note">Los tramos en arco que llegan al vértice conservan su ángulo barrido: el arco se estira. Si el contorno quedaría cruzado, la vista previa sale en rojo y no se aplica.</p>`;
    } else if (c) {
      if (arcOnOf(c)) h += `<div class="se-tip" role="note"><h3 class="se-h3">ARCO</h3>
        <p><b>Clic en el punto final:</b> el arco sale tangente al tramo anterior${c.pts.length < 2 ? ' (como es el primer tramo, un semicírculo)' : ''}.</p>
        <p><b>Ctrl apretado</b> (Option en Mac) mientras movés el cursor: el arco se da vuelta y queda del otro lado. La vista previa muestra cuál sale.</p>
        <p><b>O escribí el ángulo</b> y Enter: <code>90</code>, <code>180</code>… positivo es antihorario; negativo (<code>-90</code>) es horario, del otro lado. Después, el punto final.</p>
        <p><code>L</code> vuelve a tramos rectos · <code>C</code> cierra con un arco.</p></div>`;
      h += `<h3 class="se-h3">CÓMO SE TRAZA</h3><table class="se-help">${HELP.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join('')}</table>` +
        `<h3 class="se-h3">ÁNGULOS</h3>${angSVG()}<p class="se-note">Como AutoCAD: 0° hacia la derecha, antihorario positivo. Con ORTO el ángulo lo da el cursor y solo se escribe la longitud.</p>`;
    }
    if (!st.matPop && !c && !st.from) {
      if (a && a.ok) {
        const ref = st.mats.find(m => m.id === a.refId);
        const regRows = a.regions.map(r => { const k = r.i; return `<tr><td>C${k + 1}</td><td>${swatch(r.mat)}${ML(r.mat)}</td><td>${fx(r.n)}</td><td>${fA(r.A)}</td><td>${fx(r.yc - a.y0)}</td></tr>`; }).join('');
        const EI = fEToSI(ref.E) * Math.pow(fLenToSI(1), 4) * a.I;
        if (a.pieces > 1) h += `<p class="pz-box" role="note">${pzShort(a.pieces, 'SE.piezas()')}</p>`;
        h += `<h3 class="se-h3">SECCIÓN TRANSFORMADA</h3>
          <p class="se-mut">E<sub>ref</sub> = ${ML(ref.id)} = ${nz(String(ref.E).replace('.', ','))} ${E} · n = E / E<sub>ref</sub></p>
          <table class="se-tab se-rt"><thead><tr><th></th><th>mat.</th><th>n</th><th>A (${uA()})</th><th>y (${uL()})</th></tr></thead><tbody>${regRows}</tbody></table>
          <p class="se-mut">A e y de cada región (sin los contornos que tiene adentro); y desde la base.</p>
          <h3 class="se-h3">PROPIEDADES</h3>
          <dl class="se-props">
            <dt>A*</dt><dd><b>${fA(a.A)}</b> ${uA()}<span>área equivalente en ${ML(ref.id)}</span></dd>
            <dt>y꜀</dt><dd><b>${fx(a.yc)}</b> ${uL()}<span>desde la base</span></dd>
            <dt>I*</dt><dd><b>${fA(a.I)}</b> ${uL()}⁴<span>respecto del eje neutro</span></dd>
            <dt>E·I</dt><dd><b>${fA(fForceFromSI(EI))}</b> ${fForceLabel()}·m²<span>E<sub>ref</sub> · I*</span></dd>
            <dt>c</dt><dd><b>${fx(a.y1 - a.ybar)} / ${fx(a.ybar - a.y0)}</b> ${uL()}<span>fibra superior / inferior</span></dd>
          </dl>
          <p class="se-note">σ en cada fibra = n · (N/A* − M·(y − ȳ)/I*). τ(y) = V·Q*/(I*·b) con el ancho real b de la sección a cada altura.</p>`;
      } else if (a && !a.ok) {
        h += `<h3 class="se-h3">TODAVÍA NO SE PUEDE APLICAR</h3><p class="se-errbox">${esc(a.err)}</p>`;
      } else {
        h += `<h3 class="se-h3">CÓMO SE TRAZA</h3><table class="se-help">${HELP.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join('')}</table>`;
      }
      if (!(a && a.ok)) h += `<h3 class="se-h3">HASTA AHORA</h3><p class="se-mut">${st.cons.length} contorno${st.cons.length === 1 ? '' : 's'} cerrado${st.cons.length === 1 ? '' : 's'}${st.cons.length ? ' · A = ' + fA(st.cons.reduce((s, c) => s + SG.integrals(c).A, 0)) + ' ' + uA() : ''}.</p><p class="se-note">Las propiedades se calculan cuando todos los contornos están cerrados y tienen material.</p>`;
    }
    el.right.innerHTML = h;
  }
  function osnapHTML() {
    const L = [['end', 'Punto final', 'vértices y extremos de tramos; la base típica de DESDE'], ['mid', 'Punto medio', 'centro de un lado, o de un semicírculo apoyado sobre una platina'], ['cen', 'Centro', 'tubo: el círculo interior en el mismo centro que el exterior'], ['qua', 'Cuadrante', 'puntos a 0°, 90°, 180° y 270° de un círculo'], ['int', 'Intersección', 'cruce de dos tramos'], ['per', 'Perpendicular', 'pie de la perpendicular a un tramo']];
    return `<h3 class="se-h3">REFERENCIAS A OBJETOS · F3</h3>` + L.map(([k, t, d]) => `<label class="se-os"><input type="checkbox"${st.osnap[k] ? ' checked' : ''} onchange="SE.osnap('${k}',this.checked)"><span><b>${t}</b><small>${d}</small></span></label>`).join('');
  }
  function angSVG() {
    return `<svg class="se-ang" viewBox="0 0 220 150" width="220" height="150" aria-hidden="true"><circle cx="110" cy="75" r="52" fill="none" stroke="var(--brd2)"/><path d="M40,75H186M110,140V12" stroke="var(--txt3)" stroke-width="1.2"/><path d="M186,75l-7,-4v8zM110,12l-4,7h8z" fill="var(--txt3)"/><path d="M148,75A38,38 0 0 0 110,37" fill="none" stroke="var(--acc)" stroke-width="1.6"/><path d="M110,37l7,-3l-2,7z" fill="var(--acc)"/><text x="196" y="79" class="se-t11">0°</text><text x="110" y="9" class="se-t11" text-anchor="middle">90°</text><text x="14" y="79" class="se-t11">180°</text><text x="110" y="149" class="se-t11" text-anchor="middle">270°</text><text x="136" y="48" class="se-t11" fill="var(--acc)">+</text></svg>`;
  }
  function matPopHTML() {
    const c = st.cons.find(q => q.id === st.matPop); if (!c) { st.matPop = null; return ''; }
    const i = st.cons.indexOf(c), A = SG.integrals(c).A, E = fELabel();
    const nl = c.kind === 'circ' ? 'círculo' : `${c.pts.length} lado${c.pts.length === 1 ? '' : 's'}`;
    return `<div class="se-pop" role="group" aria-label="Material de C${i + 1}">
      <div class="se-poph"><b>C${i + 1} CERRADO</b><span>${nl} · ${fA(A)} ${uA()}</span></div>
      <p class="se-mut">Material del contorno</p>
      <div class="se-popg">${st.mats.map((m, k) => `<button type="button" class="se-pb${c.mat === m.id ? ' on' : ''}" onclick="SE.setConMat(${c.id},'${m.id}',true)">${swatch(m.id)}${ML(m.id)} · ${nz(String(m.E).replace('.', ','))} ${E}<kbd>${k + 1}</kbd></button>`).join('')}
        <button type="button" class="se-pb${c.mat === 'hueco' ? ' on' : ''}" onclick="SE.setConMat(${c.id},'hueco',true)">${swatch('hueco')}Hueco<kbd>H</kbd></button>
        <button type="button" class="se-pb se-pbn" onclick="SE.setConMat(${c.id},'+',true)">+ Material nuevo</button></div>
      <p class="se-note">Enter acepta la propuesta (${c.mat === 'hueco' ? 'Hueco' : ML(c.mat)}). Se puede cambiar después en la lista de contornos.</p></div>`;
  }
  function renderAll() { if (!st) return; renderLeft(); renderRight(); renderCanvas(); renderOverlay(); setPrompt(); }

  // ═══ EVENTOS ═══
  function build() {
    if (el) return;
    const d = document.createElement('div');
    d.id = 'secEd'; d.className = 'se'; d.hidden = true;
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'seTitle');
    d.innerHTML = `
      <header class="se-head">
        <button type="button" class="se-back" aria-label="Volver sin aplicar" onclick="SE.cancel()"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button>
        <div class="se-tt"><div class="se-crumb" id="seCrumb"></div><h2 id="seTitle">SECCIÓN DIBUJADA</h2></div>
        <div class="se-stat" id="seStat"></div>
        <div class="se-unit" id="seUnit"></div>
        <button type="button" class="lam-btn" onclick="SE.cancel()">Cancelar</button>
        <button type="button" class="lam-btn lam-go" id="seApply" onclick="SE.apply()">Aplicar</button>
      </header>
      <div class="se-narrow" id="seNarrow" hidden>El editor de sección está pensado para pantallas de 900 px o más (computadora o tableta apaisada). En el celular la sección dibujada se ve y se calcula; para dibujarla o cambiarla, usá la computadora.</div>
      <div class="se-body">
        <aside class="se-l" id="seLeft"></aside>
        <section class="se-c">
          <div class="se-tools" id="seTools">
            <button type="button" data-cmd="L" onclick="SE.cmd('L')"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 14L14 2"/></svg>Línea <kbd>L</kbd></button>
            <button type="button" data-cmd="REC" onclick="SE.cmd('REC')"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="4" width="12" height="8"/></svg>Rectángulo <kbd>REC</kbd></button>
            <button type="button" data-cmd="CI" onclick="SE.cmd('CI')"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M8 8h5.5"/></svg>Círculo <kbd>CI</kbd></button>
            <button type="button" data-cmd="A" title="Arco: clic en el punto final (tangente). Ctrl o Option: del otro lado. O escribí el ángulo: 90, −90…" onclick="SE.cmd('A')"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 12A6 6 0 0 1 14 12"/></svg>Arco <kbd>A</kbd></button>
            <button type="button" data-cmd="PL" title="Plantilla: perfiles I, IPN, UPN, C, L y tubos con sus medidas; se cambian por las tuyas" onclick="SE.cmd('PL')"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.5h10M3 13.5h10M8 2.5v11"/></svg>Plantilla <kbd>PL</kbd></button>
            <span class="se-sep"></span>
            <button type="button" data-cmd="V" title="Vértices: mover un vértice, agregar uno en el medio de un lado o borrarlo" onclick="SE.cmd('V')"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 13L6 4l7.5 3"/><rect x="4.5" y="2.5" width="3" height="3"/></svg>Vértices <kbd>V</kbd></button>
            <button type="button" onclick="SE.cmd('B')"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4h10M6 4V2.5h4V4M4.5 4l1 9.5h5l1-9.5"/></svg>Borrar <kbd>Supr</kbd></button>
            <button type="button" onclick="SE.cmd('U')"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3L2 6l3 3M2 6h8a4 4 0 0 1 0 8H7"/></svg>Deshacer <kbd>U</kbd></button>
          </div>
          <div class="se-cv" id="seCv">
            <svg id="seSvg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Dibujo de la sección"></svg>
            <div class="se-dyn" id="seDyn" hidden></div>
            <div class="se-zoom"><button type="button" aria-label="Acercar" onclick="SE.zoom(1.25)">+</button><button type="button" aria-label="Alejar" onclick="SE.zoom(0.8)">−</button><button type="button" aria-label="Encuadrar todo" title="Encuadrar todo" onclick="SE.fitView()">⤢</button></div>
          </div>
          <div class="se-cmd">
            <div class="se-hist" id="seHist" aria-live="polite"></div>
            <label class="se-prompt"><span class="se-pr">›</span><span id="sePrompt">Comando:</span><input id="seIn" autocomplete="off" spellcheck="false" aria-label="Línea de comandos"></label>
          </div>
          <div class="se-bar">
            <button type="button" id="seFOrto" onclick="SE.flag('orto')">ORTO <kbd>F8</kbd></button>
            <button type="button" id="seFRef" onclick="SE.flag('refent')">REFENT <kbd>F3</kbd></button>
            <button type="button" id="seFGrid" onclick="SE.flag('grid')">REJILLA <kbd>F7</kbd></button>
            <button type="button" id="seFSnap" onclick="SE.flag('snap')">FORZC <span id="seStep">0,5</span> <kbd>F9</kbd></button>
            <span class="se-xy" id="seXY"></span>
          </div>
        </section>
        <aside class="se-r" id="seRight"></aside>
      </div>
      <div class="se-conf" id="seConf" hidden><div class="se-confb" role="alertdialog" aria-label="Descartar cambios">
        <p>Hay cambios sin aplicar en esta sección.</p>
        <div><button type="button" class="lam-btn" id="seKeep" onclick="SE.keep()">Seguir editando</button><button type="button" class="lam-btn lam-go" onclick="SE.discard()">Descartar</button></div></div></div>`;
    document.body.appendChild(d);
    const $ = id => d.querySelector('#' + id);
    el = { root: d, crumb: $('seCrumb'), title: $('seTitle'), stat: $('seStat'), unit: $('seUnit'), apply: $('seApply'), narrow: $('seNarrow'), left: $('seLeft'), right: $('seRight'),
      tools: $('seTools'), cv: $('seCv'), svg: $('seSvg'), dyn: $('seDyn'), hist: $('seHist'), prompt: $('sePrompt'), input: $('seIn'), xy: $('seXY'), conf: $('seConf'), confKeep: $('seKeep'), ov: null };
    // cursor y clics en el dibujo
    let pan = null;
    el.cv.addEventListener('pointermove', e => {
      if (!st) return;
      const r = el.cv.getBoundingClientRect();
      st.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
      st.flip = e.ctrlKey || e.altKey;
      if (pan) { st.view.ox = pan.ox + (e.clientX - pan.x); st.view.oy = pan.oy + (e.clientY - pan.y); renderCanvas(); }
      if ((!st.cur || (st.cur.cmd === 'V' && st.cur.vi == null)) && !st.from && !pan) { const h = hitCon(st.mouse); if (h !== st.hover) { st.hover = h; renderCanvas(); } }
      renderOverlay();
    });
    el.cv.addEventListener('pointerleave', () => { if (!st) return; st.mouse = null; st.hover = null; renderOverlay(); el.dyn.hidden = true; });
    el.cv.addEventListener('pointerdown', e => {
      if (!st) return;
      const r = el.cv.getBoundingClientRect(), m = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (e.target.closest('.se-zoom')) return;
      if (e.button === 1 || (e.button === 0 && e.shiftKey)) { pan = { x: e.clientX, y: e.clientY, ox: st.view.ox, oy: st.view.oy }; el.cv.setPointerCapture(e.pointerId); e.preventDefault(); return; }
      const ctrlClick = e.button === 2 && e.ctrlKey;     // Mac: Ctrl + clic llega como clic derecho
      if (e.button !== 0 && !ctrlClick) return;
      st.mouse = m; st.flip = e.ctrlKey || e.altKey;
      if (st.matPop) { st.matPop = null; renderAll(); }
      if (st.cur && st.cur.cmd === 'V' && !st.from && st.cur.vi == null) { vClick(m); el.input.focus(); return; }
      if (st.from || st.cur) {
        const p = target(m).p;
        if (st.from) { if (!st.from.base) { st.from.base = p; log(`${'DESDE · punto base:'} clic → ${fx(p.x)} ; ${fx(p.y)}`, 'in'); setPrompt(); renderOverlay(); } else { st.from = null; givePoint(p); } }
        else givePoint(p);
        el.input.focus();
        return;
      }
      // sin comando: elegir el contorno de abajo del cursor, o mover la vista
      const h = hitCon(m);
      if (h) { st.sel = h; setPrompt(); renderAll(); }
      else { if (st.sel) { st.sel = null; setPrompt(); renderAll(); } pan = { x: e.clientX, y: e.clientY, ox: st.view.ox, oy: st.view.oy }; el.cv.setPointerCapture(e.pointerId); }
      el.input.focus();
    });
    const endPan = () => { if (pan) { pan = null; renderAll(); } };
    el.cv.addEventListener('pointerup', endPan); el.cv.addEventListener('pointercancel', endPan);
    el.cv.addEventListener('wheel', e => { if (!st) return; e.preventDefault(); const r = el.cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
    // teclado
    el.input.addEventListener('keydown', e => {
      if (e.key === 'Enter' || (e.key === ' ' && el.input.value.trim())) { e.preventDefault(); const v = el.input.value; el.input.value = ''; if (st.matPop && !v.trim()) { st.matPop = null; renderAll(); return; } run(v); }
    });
    el.input.addEventListener('input', () => { if (st) renderOverlay(); });
    // con el foco afuera del editor (por ejemplo en el cuerpo de la página) las teclas igual van al editor
    document.addEventListener('keydown', e => { if (!st || d.contains(e.target) || pzOpen()) return; e.stopPropagation(); onKey(e); }, true);
    d.addEventListener('keydown', e => { if (!st || pzOpen()) return; e.stopPropagation(); onKey(e); });   // no siguen hacia la app (Ctrl+Z de Flexión, Esc, atajos)
    // el clic en el dibujo no le saca el foco a la línea de comandos
    el.cv.addEventListener('mousedown', e => { if (!e.target.closest('.se-zoom')) e.preventDefault(); });
    el.cv.addEventListener('contextmenu', e => { if (st && st.cur) e.preventDefault(); });
    // Ctrl / Option sueltos: la vista previa del arco se da vuelta sin mover el mouse
    document.addEventListener('keyup', e => {
      if (!st || (e.key !== 'Control' && e.key !== 'Alt')) return;
      if (e.key === 'Alt') e.preventDefault();
      st.flip = e.ctrlKey || e.altKey; renderOverlay();
    }, true);
    window.addEventListener('blur', () => { if (st && st.flip) { st.flip = false; renderOverlay(); } });
    function onKey(e) {
      const k = e.key, inField = e.target !== el.input && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
      if (k === 'Control' || k === 'Alt') { if (k === 'Alt') e.preventDefault(); st.flip = true; renderOverlay(); renderRight(); return; }
      if (k === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (!el.conf.hidden) { el.conf.hidden = true; return; }
        if (st.matPop) { st.matPop = null; renderAll(); return; }
        if (st.from) { st.from = null; log('*Cancelado*', 'info'); setPrompt(); renderAll(); return; }
        if (st.cur && st.cur.cmd === 'V' && st.cur.vi != null) { st.cur.vi = null; st.cur.ins = null; log('→ vértice suelto', 'out'); setPrompt(); renderAll(); return; }
        if (st.cur) { const open = st.cur.cmd === 'L' && st.cur.pts.length; endCmd(open ? '*Cancelado* (el contorno sin cerrar no cuenta)' : '*Cancelado*'); el.input.value = ''; return; }
        if (st.sel) { st.sel = null; setPrompt(); renderAll(); return; }
        if (el.input.value) { el.input.value = ''; return; }
        return;
      }
      const F = { F3: 'refent', F7: 'grid', F8: 'orto', F9: 'snap' }[k];
      if (F) { e.preventDefault(); flag(F); return; }
      if (inField) return;
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { e.preventDefault(); undo(); return; }
      if (k === 'Delete' && !el.input.value) { e.preventDefault(); if (st.cur && st.cur.cmd === 'V') vDelete(); else delSel(); return; }
      if (st.matPop && !el.input.value) {
        const n = parseInt(k, 10), c = st.cons.find(q => q.id === st.matPop);
        if (n >= 1 && n <= st.mats.length && c) { e.preventDefault(); setConMat(c.id, st.mats[n - 1].id, true); return; }
        if ((k === 'h' || k === 'H') && c) { e.preventDefault(); setConMat(c.id, 'hueco', true); return; }
      }
      if (e.target !== el.input && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); el.input.focus(); el.input.value += k; renderOverlay(); }
      else if (e.target !== el.input && !inField && (k === 'Enter' || k === 'Backspace')) {
        e.preventDefault(); el.input.focus();
        if (k === 'Backspace') { el.input.value = el.input.value.slice(0, -1); renderOverlay(); }
        else { const v = el.input.value; el.input.value = ''; if (st.matPop && !v.trim()) { st.matPop = null; renderAll(); } else run(v); }
      }
    }
    window.addEventListener('resize', () => { if (st) { el.narrow.hidden = window.innerWidth >= 900; renderCanvas(); renderOverlay(); } });
    window.addEventListener('mm1-theme', () => { if (st) renderAll(); });
  }
  // contorno debajo del cursor: el más chico que lo contiene
  function hitCon(m) {
    const w = toW(m.x, m.y);
    let best = null, ba = Infinity;
    st.cons.forEach(c => { if (inside(c, w)) { const A = SG.integrals(c).A; if (A < ba) { ba = A; best = c.id; } } });
    return best;
  }
  function flag(f) {
    st.flags[f] = !st.flags[f];
    const map = { orto: 'seFOrto', refent: 'seFRef', grid: 'seFGrid', snap: 'seFSnap' };
    el.root.querySelector('#' + map[f]).classList.toggle('on', st.flags[f]);
    log(`${({ orto: 'ORTO', refent: 'REFENT', grid: 'REJILLA', snap: 'FORZC' })[f]} ${st.flags[f] ? 'activado' : 'desactivado'}`, 'info');
    renderAll();
  }
  function syncFlags() { const map = { orto: 'seFOrto', refent: 'seFRef', grid: 'seFGrid', snap: 'seFSnap' }; Object.keys(map).forEach(f => el.root.querySelector('#' + map[f]).classList.toggle('on', st.flags[f])); el.root.querySelector('#seStep').textContent = nz(fx(st.flags.step, 3)); }

  // ═══ Piezas separadas: aviso corto + explicación con esquema ═══
  // El motor calcula todo lo dibujado como UNA sección (eje neutro común, Steiner). Vale si algo une
  // las piezas a lo largo de la viga (diagonales, alma, presillas); si están sueltas, la rigidez real es ΣI propios.
  function piecesInfo(cons, mats) {
    const lab = cons.map((c, i) => ({ ...c, label: 'C' + (i + 1) }));
    const a = SG.analyzeMemo(lab, mats);
    if (!a || !a.ok || !(a.pieces > 1)) return null;
    let EI = 0, ok = true;
    const groups = a.pieceIds.map(ids => {
      const sub = lab.filter(c => ids.includes(c.id)), b = SG.analyzeMemo(sub, mats);
      if (b && b.ok) EI += b.Eref * b.I; else ok = false;
      return sub.filter(c => c.mat !== 'hueco').map(c => c.label).join('+');
    });
    return { n: a.pieces, groups, Ijoint: a.I, Iloose: ok ? EI / a.Eref : null, comp: a.mats.length > 1 };
  }
  const pzShort = (n, call) => `<span class="pz-w">⚠ ${n} piezas separadas: se calculan como una sola sección.</span><button type="button" class="pz-q" onclick="${call}" aria-label="Qué significa: piezas separadas" title="Cómo se modela y qué supone la app">?</button>`;
  const pzFig = () => {
    const T = (x, y, t, a = 'middle', c = 'var(--txt2)') => `<text x="${x}" y="${y}" text-anchor="${a}" fill="${c}" font-size="11">${t}</text>`;
    const H = (x, t) => `<text x="${x}" y="18" text-anchor="middle" fill="var(--txt3)" font-size="11" letter-spacing=".08em">${t}</text>`;
    const chord = (x, y) => `<rect x="${x}" y="${y}" width="50" height="14" rx="1.5" fill="rgba(var(--acc-rgb),.28)" stroke="var(--acc)" stroke-width="1"/>`;
    const zig = [[20,190],[50,70],[80,190],[110,70],[140,190],[170,70],[200,190]];
    return `<svg class="pz-fig" viewBox="0 0 660 252" role="img" aria-label="Esquema: viga reticulada Warren, cómo la calcula la app como una sola sección y cómo sería con las piezas sueltas">
      ${H(108, 'ASÍ SE ARMA (WARREN)')}${H(330, 'ASÍ LA CALCULA LA APP')}${H(552, 'SI ESTUVIERAN SUELTAS')}
      <path d="M218,8V244M442,8V244" stroke="var(--brd2)"/>
      <path d="M20,70H200M20,190H200" stroke="var(--acc)" stroke-width="4" stroke-linecap="round"/>
      <polyline points="${zig.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--teal)" stroke-width="2" stroke-linejoin="round"/>
      ${zig.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="var(--txt)"/>`).join('')}
      <path d="M125,48V210" stroke="var(--txt3)" stroke-dasharray="4 3"/>
      ${T(108, 58, 'cordón superior')}${T(108, 206, 'cordón inferior')}${T(125, 42, 'corte', 'middle', 'var(--txt3)')}
      ${T(108, 228, 'cordones: toman M (C = T = M/h)', 'middle', 'var(--acc)')}${T(108, 244, 'diagonales: toman V y los unen', 'middle', 'var(--teal)')}
      ${chord(258, 62)}${chord(258, 184)}
      <path d="M246,69V191" stroke="var(--txt3)"/><path d="M243,69h6M243,191h6" stroke="var(--txt3)"/>${T(240, 134, 'h', 'end')}
      <path d="M252,130H398" stroke="var(--red)" stroke-dasharray="6 3"/>${T(283, 124, 'E.N. común', 'middle', 'var(--red)')}
      <path d="M362,56V204M412,56V204" stroke="var(--txt4)"/>
      <path d="M362,62L334,62L362,130Z M362,198L390,198L362,130Z" fill="rgba(var(--blue-rgb),.10)"/>
      <path d="M334,62L390,198" stroke="var(--blue)" stroke-width="1.4"/>
      <path d="M362,62H334V76H362ZM362,198H390V184H362Z" fill="rgba(var(--blue-rgb),.35)"/>
      ${T(362, 50, 'σ lineal')}${T(412, 50, 'τ')}
      <path d="M412,62Q414,73 427,76L412,76ZM412,198Q414,187 427,184L412,184Z" fill="rgba(var(--purple-rgb),.4)" stroke="var(--purple)"/>
      ${T(416, 150, 'τ = 0', 'start', 'var(--purple)')}${T(416, 163, 'hueco', 'start', 'var(--txt3)')}
      ${T(330, 228, 'I* = Σ I propio + Σ A·d²', 'middle', 'var(--txt)')}${T(330, 244, 'una sección, un eje neutro')}
      ${chord(480, 62)}${chord(480, 184)}
      <path d="M472,69H538M472,191H538" stroke="var(--red)" stroke-dasharray="4 3"/>
      <path d="M582,56V90M582,170V204" stroke="var(--txt4)"/>
      <path d="M568,62L596,76M568,184L596,198" stroke="var(--blue)" stroke-width="1.4"/>
      <path d="M582,62H568L582,69ZM582,69L596,76H582Z M582,184H568L582,191ZM582,191L596,198H582Z" fill="rgba(var(--blue-rgb),.35)"/>
      ${T(552, 134, 'cada pieza gira', 'middle', 'var(--txt3)')}${T(552, 148, 'sobre su propio eje', 'middle', 'var(--txt3)')}
      ${T(552, 228, 'I = Σ I propio (sin Steiner)', 'middle', 'var(--txt)')}${T(552, 244, 'mucho menos rígida')}
    </svg>`;
  };
  function pzOpen() { const o = document.getElementById('pzOv'); return !!(o && !o.hidden); }
  function pzClose() { const o = document.getElementById('pzOv'); if (!o || o.hidden) return; o.hidden = true; if (pzClose.last && pzClose.last.focus) pzClose.last.focus(); }
  function piezas(segId) {
    let cons, mats, call;
    if (segId == null) { if (!st) return; cons = st.cons; mats = st.mats.map(m => ({ id: m.id, name: ML(m.id), E: +m.E, ref: m.ref })); }
    else { const s = fSegs.find(q => q.id === segId); if (!s) return; cons = s.contours || []; mats = fMats; }
    const unit = segId == null ? 1 : Math.pow(fLenToSI(1), 4), fI = v => `${fmtSI(v / unit)} ${fUnitLen}⁴`;
    const P = piecesInfo(cons, mats);
    let ov = document.getElementById('pzOv');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'pzOv'; ov.className = 'lam-ov pz-ov'; ov.hidden = true;
      document.body.appendChild(ov);
      ov.addEventListener('click', e => { if (e.target === ov) pzClose(); });
      document.addEventListener('keydown', e => {
        if (!pzOpen()) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); pzClose(); }
        else if (e.key === 'Tab') { const b = ov.querySelector('.lam-x'); e.preventDefault(); if (b) b.focus(); }
      }, true);
    }
    const nums = P ? `<p>Esta sección tiene <b>${P.n} piezas que no se tocan</b> (${P.groups.join(' · ')}).</p>
        <table class="pz-tab"><tr><td>Como una sola sección <span>lo que usa la app</span></td><td><b>${fI(P.Ijoint)}</b></td></tr>
        <tr><td>Si cada pieza trabajara suelta <span>Σ I propios${P.comp ? ', transformados al mismo E' : ''}</span></td><td><b>${P.Iloose == null ? '—' : fI(P.Iloose)}</b>${P.Iloose == null ? '' : ` <span>(${(100 * P.Iloose / P.Ijoint).toFixed(P.Iloose / P.Ijoint < 0.1 ? 1 : 0).replace('.', ',')} %)</span>`}</td></tr></table>` : '';
    ov.innerHTML = `<div class="lam-dlg pz-dlg" role="dialog" aria-modal="true" aria-labelledby="pzT">
      <div class="lam-hd"><h2 id="pzT">PIEZAS SEPARADAS</h2><button type="button" class="lam-x" aria-label="Cerrar" onclick="SE.piezasClose()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>
      <div class="pz-bd">
        <p>Todo lo dibujado se calcula como <b>una sola sección</b>: las piezas giran juntas alrededor de un eje neutro común y cada una aporta su I propio más A·d² (Steiner) respecto de ese eje.</p>
        ${nums}
        ${pzFig()}
        <h3>CUÁNDO VALE</h3>
        <p>Cuando algo une las piezas a lo largo de la viga y les pasa el corte de una a otra: las diagonales de una viga reticulada (Warren, Pratt), el alma de una viga armada, presillas o forros soldados entre dos perfiles. Es el modelo simplificado de una reticulada como viga: la separación dibujada tiene que ser la real, de centroide a centroide de los cordones.</p>
        <h3>QUÉ CALCULA LA APP Y QUÉ NO</h3>
        <ul>
          <li><b>σ:</b> lineal en toda la altura, σ = M·y/I*. En los cordones de una reticulada equivale a C = T = M/h.</li>
          <li><b>τ:</b> en el hueco no hay material (b = 0), así que τ = 0. El corte real lo llevan las diagonales o presillas, y eso la app no lo calcula: en una Warren, cada diagonal toma N = V / sen θ. Hacelo aparte.</li>
          <li><b>Flecha:</b> sale solo con la deformación por flexión. En una reticulada las diagonales también se alargan y suman flecha, así que la real es mayor. Para cuantificarla, armá la cercha en <b>Barras</b> y compará.</li>
          <li><b>Pandeo:</b> el cordón comprimido entre nudos no lo ve la sección. Verificalo aparte.</li>
        </ul>
        <h3>CUÁNDO NO VALE</h3>
        <p>Si las piezas están sueltas (apoyadas una al lado de la otra, sin nada que las una), cada una flexa sobre su propio eje y la rigidez es solo la suma de los I propios, sin Steiner. La app no tiene esa opción: calculá cada pieza en su propio segmento o archivo y repartí la carga en proporción a su E·I (si tienen la misma flecha).</p>
      </div></div>`;
    pzClose.last = document.activeElement;
    ov.hidden = false;
    setTimeout(() => { const b = ov.querySelector('.lam-x'); if (b) b.focus(); }, 20);
  }

  return {
    open: id => { open(id); if (st) syncFlags(); },
    close, cancel, apply,
    piezas, piezasClose: pzClose, pzShort,
    keep: () => { el.conf.hidden = true; el.input.focus(); },
    discard: () => close(),
    cmd: k => { if (!st) return; if (k === 'U') { undo(); return; } if (k === 'B') { delSel(); return; }
      const c = st.cur;
      if (c && c.cmd === 'L' && c.pts.length && (k === 'A' || k === 'L')) {   // cambia el tramo que viene; el contorno sigue
        if (k === 'A' && !arcOnOf(c)) run('A');
        else if (k === 'L' && arcOnOf(c)) { c.step = 'next'; c.sweep = null; log('→ vuelve a tramos rectos', 'out'); setPrompt(); renderAll(); }
        el.input.focus(); return;
      }
      if (c && c.cmd === 'L' && !c.pts.length && (k === 'A' || k === 'L')) { c.arcFirst = k === 'A'; setPrompt(); renderAll(); el.input.focus(); return; }
      if (c) endCmd(); start(k); el.input.focus(); },
    run: v => run(v),
    select: id => { if (!st) return; st.sel = st.sel === id ? null : id; setPrompt(); renderAll(); },
    setConMat: (id, mat, fromPop) => setConMat(id, mat, fromPop),
    setMat, delMat, addMatUI: () => { push(); addMat(); renderAll(); },
    osnap: (k, v) => { st.osnap[k] = v; renderOverlay(); },
    tplFam: k => { if (!st || !SPL.byKey(k)) return; st.tpl.key = k; log(`→ ${SPL.byKey(k).name}`, 'out'); setPrompt(); renderRight(); renderOverlay(); },
    tplVal: (k, v) => {
      if (!st) return;
      const t = String(v).trim(), f = SPL.byKey(st.tpl.key), par = f.params.find(q => q[0] === k);
      if (t === '' && k === 's' && f.key === 'Upn') st.tpl.vals[f.key][k] = '';
      else { const x = num(t); if (!isFinite(x) || x < 0) { log(`${par ? par[1] : k}: escribí un número positivo.`, 'err'); renderRight(); return; } st.tpl.vals[f.key][k] = x; }
      renderRight(); renderOverlay();
    },
    tplOpt: o => { if (st) tplOpt(o); },
    flag, zoom: f => { const { W, H } = canvasSize(); zoomAt(W / 2, H / 2, f); }, fitView: () => { fit(); renderAll(); },
    // para pruebas
    _st: () => st, _analyze: () => st && analyze(), _arcNow: p => st && st.cur && arcNow(st.cur, p), _target: m => target(m), _toScreen: p => ({ x: X(p.x), y: Y(p.y) }),
    seed: seedFromSegment,
  };
})();
