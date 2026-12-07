// ═══════════════════════════════════════════════════════════════
//  EJEMPLOS RESUELTOS — galería de casos típicos del curso
//  Botón «Ejemplos» del encabezado → ventana con miniaturas, filtrada
//  por el módulo en pantalla. Al elegir uno, se carga (lo anterior
//  queda en Deshacer) y se calcula. Cada caso trae la fórmula cerrada
//  con que se verificó (ver tests: los valores de la app coinciden).
//  Formatos: los mismos de «Guardar» (Flexión en SI; Torsión con el par
//  y G en las unidades elegidas; Axial Ejes con fuerzas en las unidades
//  elegidas y longitudes y E en SI; Axial Barras todo en SI).
// ═══════════════════════════════════════════════════════════════

const EJ_FU = { fUnitLen: 'cm', fUnitE: 'GPa', fUnitSpan: 'm', fUnitForce: 'kN', fUnitDefl: 'mm', fUnitStress: 'MPa', fUnitDeltaV: 'mm', fUnitDeltaR: 'mrad' };
const EJ_TU = { tUnitTorque: 'kNm', tUnitG: 'GPa', tUnitStress: 'MPa' };
const EJ_AU = { aUnitForce: 'kN', aUnitLen: 'm', aUnitDim: 'mm', aUnitE: 'GPa', aUnitStress: 'MPa' };
const ejSup  = (id, x, v, u, th) => ({ id, x, restrictV: v, restrictU: u, restrictTheta: th, kV: null, kTheta: null, deltaV: 0, deltaTheta: 0 });
const ejRect = (id, xa, xb) => ({ id, xa, xb, secType: 'rect', b: 0.2, h: 0.4, E: 25e9 });
const ejFlex = (L, loads, supports, segs) => ({ module: 'flexion', segs: segs || [ejRect(1, 0, L)], loads, supports,
  sid: (segs || [1]).length, lid: loads.length, spid: supports.length, n: '10', units: EJ_FU });
const ejTSeg = (id, xa, xb, d, di = 0) => ({ id, xa, xb, d, di, G: 80, G2: 80, composite: false });
const ejTor  = (segs, loads, bc) => ({ module: 'torsion', segs, loads, sid: segs.length, lid: loads.length, n: '40', bc, kA: '', kB: '', units: EJ_TU });
const ejASeg = (id, xa, xb, d) => ({ id, xa, xb, secType: 'circ', variable: false, d, di: 0, E: 200e9 });
const EJ_BAR0 = { nodes: [], bars: [], supports: [], loads: [], bNid: 0, bBid: 0, bSpid: 0, bLid2: 0 };
const ejEje = (segs, loads, bc, extra = {}) => ({ module: 'axial', sub: 'ejes', units: EJ_AU, barras: EJ_BAR0,
  ejes: Object.assign({ segs, loads, eSid: segs.length, eLid: loads.length, bc, gaps: segs.slice(1).map(() => 0), gapA: 0, gapB: 0,
    springs: segs.slice(1).map(() => 0), ifType: segs.slice(1).map(() => 'rig'), n: '20' }, extra) });

const SEC_FLEX = 'sección 20 × 40 cm, E = 25 GPa';
const EJEMPLOS = [
  // ── Flexión ──
  { id: 'f-sa-q', mod: 'flexion', title: 'Simplemente apoyada · carga uniforme',
    desc: `L = 6 m · q = 10 kN/m · ${SEC_FLEX}`,
    ref: 'R = qL/2 = 30 kN · M máx = qL²/8 = 45 kN·m · v máx = 5qL⁴/384EI = 6,328 mm',
    data: ejFlex(6, [{ id: 1, tipo: 'dis', xa: 0, xb: 6, val: -10e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 6, true, false, false)]) },
  { id: 'f-sa-p', mod: 'flexion', title: 'Simplemente apoyada · carga puntual al centro',
    desc: `L = 4 m · P = 20 kN en x = 2 m · ${SEC_FLEX}`,
    ref: 'R = P/2 = 10 kN · M máx = PL/4 = 20 kN·m · v máx = PL³/48EI = 1,000 mm',
    data: ejFlex(4, [{ id: 1, tipo: 'pun', x: 2, val: -20e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 4, true, false, false)]) },
  { id: 'f-vol-p', mod: 'flexion', title: 'Voladizo · carga en la punta',
    desc: `L = 3 m · P = 10 kN en el extremo libre · ${SEC_FLEX}`,
    ref: 'M_A = −PL = −30 kN·m · v máx = PL³/3EI = 3,375 mm · θ = PL²/2EI = 1,688 mrad',
    data: ejFlex(3, [{ id: 1, tipo: 'pun', x: 3, val: -10e3 }], [ejSup(1, 0, true, true, true)]) },
  { id: 'f-vol-q', mod: 'flexion', title: 'Voladizo · carga uniforme',
    desc: `L = 3 m · q = 8 kN/m · ${SEC_FLEX}`,
    ref: 'M_A = −qL²/2 = −36 kN·m · v máx = qL⁴/8EI = 3,038 mm',
    data: ejFlex(3, [{ id: 1, tipo: 'dis', xa: 0, xb: 3, val: -8e3 }], [ejSup(1, 0, true, true, true)]) },
  { id: 'f-ea-q', mod: 'flexion', title: 'Empotrada y apoyada · carga uniforme',
    desc: `Hiperestática de grado 1 · L = 6 m · q = 10 kN/m · ${SEC_FLEX}`,
    ref: 'R_B = 3qL/8 = 22,5 kN · M_A = −qL²/8 = −45 kN·m · M máx (+) = 9qL²/128 = 25,31 kN·m en x = 3,75 m',
    data: ejFlex(6, [{ id: 1, tipo: 'dis', xa: 0, xb: 6, val: -10e3 }], [ejSup(1, 0, true, true, true), ejSup(2, 6, true, false, false)]) },
  { id: 'f-ee-q', mod: 'flexion', title: 'Biempotrada · carga uniforme',
    desc: `Hiperestática de grado 2 · L = 6 m · q = 10 kN/m · ${SEC_FLEX}`,
    ref: 'M extremos = −qL²/12 = −30 kN·m · M centro = qL²/24 = 15 kN·m · v máx = qL⁴/384EI = 1,266 mm',
    data: ejFlex(6, [{ id: 1, tipo: 'dis', xa: 0, xb: 6, val: -10e3 }], [ejSup(1, 0, true, true, true), ejSup(2, 6, true, false, true)]) },
  { id: 'f-cont', mod: 'flexion', title: 'Viga continua de dos tramos iguales',
    desc: `2 × 4 m · q = 10 kN/m en todo el largo · ${SEC_FLEX}`,
    ref: 'R_B = 10qL/8 = 50 kN · R_A = R_C = 3qL/8 = 15 kN · M_B = −qL²/8 = −20 kN·m',
    data: ejFlex(8, [{ id: 1, tipo: 'dis', xa: 0, xb: 8, val: -10e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 4, true, false, false), ejSup(3, 8, true, false, false)]) },
  { id: 'f-volad', mod: 'flexion', title: 'Viga con voladizo · carga en la punta',
    desc: `Apoyos en x = 0 y 4 m, voladizo hasta 6 m · P = 10 kN en la punta · ${SEC_FLEX}`,
    ref: 'R_B = P·6/4 = 15 kN ↑ · R_A = −P·2/4 = −5 kN (hacia abajo) · M_B = −P·2 = −20 kN·m',
    data: ejFlex(6, [{ id: 1, tipo: 'pun', x: 6, val: -10e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 4, true, false, false)]) },
  // ── Torsión ──
  { id: 't-vol', mod: 'torsion', title: 'Eje macizo en voladizo · par en el extremo',
    desc: 'Ø 50 mm · L = 1,5 m · T = 2 kN·m · G = 80 GPa',
    ref: 'τ máx = 16T/πd³ = 81,49 MPa · φ = TL/GJ = 61,12 mrad',
    data: ejTor([ejTSeg(1, 0, 1.5, 0.05)], [{ id: 1, tipo: 'pun', x: 1.5, val: 2 }], 'FC') },
  { id: 't-tubo', mod: 'torsion', title: 'Tubo en voladizo · par en el extremo',
    desc: 'Ø 60 / 40 mm · L = 1,5 m · T = 2 kN·m · G = 80 GPa',
    ref: 'J = π(D⁴ − d⁴)/32 · τ exterior = T·R/J = 58,76 MPa · τ interior = 39,18 MPa · φ = TL/GJ = 36,73 mrad',
    data: ejTor([ejTSeg(1, 0, 1.5, 0.06, 0.04)], [{ id: 1, tipo: 'pun', x: 1.5, val: 2 }], 'FC') },
  { id: 't-bie', mod: 'torsion', title: 'Eje biempotrado · par intermedio',
    desc: 'Hiperestático de grado 1 · Ø 60 mm · L = 2 m · T = 3 kN·m en x = 0,8 m',
    ref: 'T_A = T·b/L = 1,8 kN·m · T_B = T·a/L = 1,2 kN·m · τ = 42,44 / 28,29 MPa · φ_C = 14,15 mrad',
    data: ejTor([ejTSeg(1, 0, 2, 0.06)], [{ id: 1, tipo: 'pun', x: 0.8, val: 3 }], 'FF') },
  { id: 't-esc', mod: 'torsion', title: 'Eje escalonado en voladizo · dos pares',
    desc: 'Ø 60 mm (1 m) + Ø 40 mm (0,8 m) · 2 kN·m en x = 1 m y 1 kN·m en la punta',
    ref: 'T = 3 / 1 kN·m · τ = 16T/πd³ = 70,74 / 79,58 MPa · φ punta = Σ TL/GJ = 69,26 mrad',
    data: ejTor([ejTSeg(1, 0, 1, 0.06), ejTSeg(2, 1, 1.8, 0.04)], [{ id: 1, tipo: 'pun', x: 1, val: 2 }, { id: 2, tipo: 'pun', x: 1.8, val: 1 }], 'FC') },
  { id: 't-dist', mod: 'torsion', title: 'Par distribuido uniforme en voladizo',
    desc: 'Ø 50 mm · L = 2 m · t = 1 kN·m/m · G = 80 GPa',
    ref: 'T_A = tL = 2 kN·m · τ máx = 81,49 MPa en el empotramiento · φ punta = tL²/2GJ = 40,74 mrad',
    data: ejTor([ejTSeg(1, 0, 2, 0.05)], [{ id: 1, tipo: 'dis', xa: 0, xb: 2, val: 1 }], 'FC') },
  // ── Axial ──
  { id: 'a-esc', mod: 'axial', title: 'Barra escalonada empotrada · dos cargas',
    desc: 'Ø 40 mm (1 m) + Ø 25 mm (0,8 m) · −50 kN en x = 1 m, +20 kN en la punta · E = 200 GPa',
    ref: 'N = −30 / +20 kN · σ = N/A = −23,87 / +40,74 MPa · δ punta = Σ NL/EA = 0,0436 mm',
    data: ejEje([ejASeg(1, 0, 1, 0.04), ejASeg(2, 1, 1.8, 0.025)], [{ id: 1, tipo: 'pun', x: 1, val: -50 }, { id: 2, tipo: 'pun', x: 1.8, val: 20 }], 'FC') },
  { id: 'a-bie', mod: 'axial', title: 'Barra biempotrada · carga intermedia',
    desc: 'Hiperestática de grado 1 · Ø 30 mm · L = 1,5 m · P = 60 kN en x = 0,5 m',
    ref: 'N = P·b/L = +40 kN y −P·a/L = −20 kN · σ = +56,59 / −28,29 MPa · u_C = 0,1415 mm',
    data: ejEje([ejASeg(1, 0, 1.5, 0.03)], [{ id: 1, tipo: 'pun', x: 0.5, val: 60 }], 'FF') },
  { id: 'a-temp', mod: 'axial', title: 'Barra biempotrada · aumento de temperatura',
    desc: 'Ø 20 mm · L = 1 m · ΔT = +40 °C · α = 12·10⁻⁶ /°C · E = 200 GPa',
    ref: 'σ = −E·α·ΔT = −96 MPa · N = σ·A = −30,16 kN',
    data: ejEje([ejASeg(1, 0, 1, 0.02)], [{ id: 1, tipo: 'temp', xa: 0, xb: 1, alpha: 12e-6, DT: 40, alphaUnit: 'micro' }], 'FF') },
  { id: 'a-hol', mod: 'axial', title: 'Holgura que se cierra',
    desc: 'Ø 30 mm · L = 1 m · P = 100 kN en x = 0,5 m · holgura de 0,2 mm en B',
    ref: 'Libre: δ = Pa/EA = 0,354 mm > 0,2 → toca · R_B = (Pa − Δ·EA)/L = 21,73 kN · R_A = 78,27 kN',
    data: ejEje([ejASeg(1, 0, 1, 0.03)], [{ id: 1, tipo: 'pun', x: 0.5, val: 100 }], 'FF', { gapB: 0.0002 }) },
  { id: 'a-arm', mod: 'axial', title: 'Armadura de dos barras · carga en el nudo',
    desc: 'Apoyos articulados a 4 m · nudo a 1,5 m de altura · P = 30 kN · A = 5 cm² · E = 200 GPa',
    ref: 'N = −P/(2 sen θ) = −25 kN (compresión) · σ = −50 MPa · R_y = 15 kN · R_x = 20 kN',
    data: { module: 'axial', sub: 'barras', units: Object.assign({}, EJ_AU, { aUnitLen: 'cm' }),
      ejes: { segs: [], loads: [], eSid: 0, eLid: 0, bc: 'FF', gaps: [], gapA: 0, gapB: 0, springs: [], ifType: [] },
      barras: { nodes: [{ id: 1, x: 0, y: 0 }, { id: 2, x: 2, y: 1.5 }, { id: 3, x: 4, y: 0 }],
                bars: [{ id: 1, nA: 1, nB: 2, E: 200e9, A: 5e-4, delta: 0 }, { id: 2, nA: 3, nB: 2, E: 200e9, A: 5e-4, delta: 0 }],
                supports: [{ id: 1, nodeId: 1, type: 'pin' }, { id: 2, nodeId: 3, type: 'pin' }],
                loads: [{ id: 1, nodeId: 2, Fx: 0, Fy: -30e3 }], bNid: 3, bBid: 2, bSpid: 2, bLid2: 1 } } },
];

// ── MINIATURAS (SVG con los colores del tema: var(--…)) ──────────
function exThumb(c) {
  const W = 220, H = 74, X0 = 18, X1 = W - 18, d = c.data, o = [];
  const ink = 'var(--txt2)', ld = 'var(--teal)', tq = 'var(--blue)', f = v => (+v).toFixed(1);
  const arrowD = (x, y0, y1, col = ld) => o.push(`<line x1="${f(x)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y1 - 4)}" stroke="${col}" stroke-width="1.5"/><path d="M${f(x - 3)},${f(y1 - 5)} L${f(x)},${f(y1)} L${f(x + 3)},${f(y1 - 5)}Z" fill="${col}"/>`);
  const arrowH = (x0, x1, y, col = ld) => { const s = Math.sign(x1 - x0); o.push(`<line x1="${f(x0)}" y1="${f(y)}" x2="${f(x1 - 4 * s)}" y2="${f(y)}" stroke="${col}" stroke-width="1.5"/><path d="M${f(x1 - 5 * s)},${f(y - 3)} L${f(x1)},${f(y)} L${f(x1 - 5 * s)},${f(y + 3)}Z" fill="${col}"/>`); };
  const wall = (x, yc, h, side) => { o.push(`<line x1="${f(x)}" y1="${f(yc - h / 2)}" x2="${f(x)}" y2="${f(yc + h / 2)}" stroke="${ink}" stroke-width="1.8"/>`); for (let y = yc - h / 2 + 2; y <= yc + h / 2; y += 5) o.push(`<line x1="${f(x)}" y1="${f(y)}" x2="${f(x + 5 * side)}" y2="${f(y - 4)}" stroke="${ink}" stroke-width="1"/>`); };
  const ring = (x, yc, r) => o.push(`<ellipse cx="${f(x)}" cy="${f(yc)}" rx="${f(r * 0.3)}" ry="${f(r)}" fill="none" stroke="${tq}" stroke-width="1.6"/><path d="M${f(x + r * 0.3 - 3)},${f(yc - 2)} L${f(x + r * 0.3)},${f(yc + 3)} L${f(x + r * 0.3 + 3)},${f(yc - 2)}Z" fill="${tq}"/>`);
  if (c.mod === 'flexion') {
    const L = Math.max(...d.segs.map(s => s.xb)), sx = x => X0 + x / L * (X1 - X0), yb = 44;
    d.loads.forEach(l => {
      if (l.tipo === 'pun') arrowD(sx(l.x), 10, yb - 2);
      else if (l.tipo === 'dis') { const a = sx(l.xa), b = sx(l.xb), n = Math.max(3, Math.round((b - a) / 16)); o.push(`<line x1="${f(a)}" y1="22" x2="${f(b)}" y2="22" stroke="${ld}" stroke-width="1.2"/>`); for (let i = 0; i <= n; i++) arrowD(a + (b - a) * i / n, 22, yb - 2); }
    });
    o.push(`<rect x="${X0}" y="${yb - 2}" width="${X1 - X0}" height="4" fill="var(--bg3)" stroke="${ink}" stroke-width="1.3"/>`);
    d.supports.forEach(s => {
      const x = sx(s.x);
      if (s.restrictTheta) wall(s.x < L / 2 ? x : x, yb, 26, s.x < L / 2 ? -1 : 1);
      else { o.push(`<path d="M${f(x)},${yb + 2} L${f(x - 6)},${yb + 12} L${f(x + 6)},${yb + 12}Z" fill="none" stroke="${ink}" stroke-width="1.3"/>`);
             if (!s.restrictU) o.push(`<line x1="${f(x - 8)}" y1="${yb + 16}" x2="${f(x + 8)}" y2="${yb + 16}" stroke="${ink}" stroke-width="1.2"/>`); }
    });
  } else if (c.mod === 'torsion') {
    const L = Math.max(...d.segs.map(s => s.xb)), dm = Math.max(...d.segs.map(s => s.d)), sx = x => X0 + 6 + x / L * (X1 - X0 - 12), yc = 40;
    d.segs.forEach(s => { const r = 15 * s.d / dm; o.push(`<rect x="${f(sx(s.xa))}" y="${f(yc - r)}" width="${f(sx(s.xb) - sx(s.xa))}" height="${f(2 * r)}" rx="2" fill="var(--bg3)" stroke="${ink}" stroke-width="1.3"/>`);
      if (s.di) o.push(`<rect x="${f(sx(s.xa))}" y="${f(yc - r * s.di / s.d)}" width="${f(sx(s.xb) - sx(s.xa))}" height="${f(2 * r * s.di / s.d)}" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="3 2"/>`); });
    wall(sx(0), yc, 40, -1);
    if (d.bc === 'FF') wall(sx(L), yc, 40, 1);
    d.loads.forEach(l => { if (l.tipo === 'pun') ring(sx(l.x), yc, 21); else { const a = sx(l.xa), b = sx(l.xb); o.push(`<rect x="${f(a)}" y="6" width="${f(b - a)}" height="6" fill="${tq}" opacity=".25"/>`); for (let i = 1; i < 5; i++) ring(a + (b - a) * i / 5, yc, 18); } });
  } else if (d.sub === 'barras') {
    const N = d.barras.nodes, xs = N.map(n => n.x), ys = N.map(n => n.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sc = Math.min((X1 - X0 - 40) / Math.max(x1 - x0, 1e-9), 44 / Math.max(y1 - y0, 1e-9)), ox = W / 2 - (x0 + x1) / 2 * sc, P = n => [ox + n.x * sc, 56 - (n.y - y0) * sc];
    d.barras.bars.forEach(b => { const a = P(N.find(n => n.id === b.nA)), e = P(N.find(n => n.id === b.nB)); o.push(`<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(e[0])}" y2="${f(e[1])}" stroke="var(--blue)" stroke-width="3"/>`); });
    N.forEach(n => { const p = P(n); o.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="2.6" fill="var(--bg2)" stroke="${ink}" stroke-width="1.3"/>`); });
    d.barras.supports.forEach(s => { const p = P(N.find(n => n.id === s.nodeId)); o.push(`<path d="M${f(p[0])},${f(p[1] + 3)} L${f(p[0] - 6)},${f(p[1] + 13)} L${f(p[0] + 6)},${f(p[1] + 13)}Z" fill="none" stroke="${ink}" stroke-width="1.3"/>`); });
    d.barras.loads.forEach(l => { const p = P(N.find(n => n.id === l.nodeId)); if (l.Fy) arrowD(p[0], p[1] - 22, p[1] - 3); });
  } else {
    const e = d.ejes, L = Math.max(...e.segs.map(s => s.xb)), dm = Math.max(...e.segs.map(s => s.d)), sx = x => X0 + 8 + x / L * (X1 - X0 - 20), yc = 40;
    e.segs.forEach(s => { const r = 10 * s.d / dm; o.push(`<rect x="${f(sx(s.xa))}" y="${f(yc - r)}" width="${f(sx(s.xb) - sx(s.xa))}" height="${f(2 * r)}" fill="var(--bg3)" stroke="${ink}" stroke-width="1.3"/>`); });
    wall(sx(0), yc, 36, -1);
    if (e.bc === 'FF') wall(sx(L) + (e.gapB ? 6 : 0), yc, 36, 1);
    e.loads.forEach(l => { if (l.tipo === 'pun') { const x = sx(l.x); arrowH(l.val > 0 ? x - 18 : x + 18, x, yc - 18); o.push(`<line x1="${f(x)}" y1="${f(yc - 18)}" x2="${f(x)}" y2="${f(yc - 8)}" stroke="${ld}" stroke-width="1" stroke-dasharray="2 2"/>`); }
      else if (l.tipo === 'temp') o.push(`<rect x="${f(sx(l.xa))}" y="${f(yc - 22)}" width="${f(sx(l.xb) - sx(l.xa))}" height="5" fill="var(--orange)" opacity=".55"/><text x="${f((sx(l.xa) + sx(l.xb)) / 2)}" y="${f(yc - 26)}" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="var(--orange)">ΔT</text>`); });
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-hidden="true" preserveAspectRatio="xMidYMid meet">${o.join('')}</svg>`;
}

// ── VENTANA ───────────────────────────────────────────────────
let exFilter = null, exLastFocus = null;
function exOpen() {
  exClose();
  exLastFocus = document.activeElement;
  exFilter = (typeof currentModule === 'string' && MODULE_NAMES[currentModule]) ? currentModule : 'flexion';
  const ov = document.createElement('div');
  ov.className = 'ex-ov'; ov.id = 'exOv';
  ov.innerHTML = `<div class="ex-box" role="dialog" aria-modal="true" aria-labelledby="exT">
      <div class="ex-head"><div><div class="ex-t" id="exT">Ejemplos resueltos</div>
        <div class="ex-sub">Casos típicos del curso, cada uno con la fórmula cerrada que lo verifica. Al elegir uno se carga y se calcula; lo que tenías queda en <b>Deshacer</b>.</div></div>
        <button type="button" class="ex-x" onclick="exClose()" aria-label="Cerrar">✕</button></div>
      <div class="ex-tabs" role="tablist" aria-label="Módulo">${['torsion', 'flexion', 'axial'].map(m =>
        `<button type="button" role="tab" data-m="${m}" onclick="exSetFilter('${m}')">${MODULE_NAMES[m]}</button>`).join('')}</div>
      <div class="ex-grid" id="exGrid"></div></div>`;
  ov.addEventListener('click', e => { if (e.target === ov) exClose(); });
  document.addEventListener('keydown', exKey, true);
  document.body.appendChild(ov);
  document.body.classList.add('ex-open');
  exSetFilter(exFilter);
}
function exSetFilter(m) {
  exFilter = m;
  document.querySelectorAll('#exOv .ex-tabs button').forEach(b => { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  const g = document.getElementById('exGrid'); if (!g) return;
  g.innerHTML = EJEMPLOS.filter(c => c.mod === m).map(c =>
    `<button type="button" class="ex-card" onclick="exPick('${c.id}')">
       <span class="ex-th">${exThumb(c)}</span>
       <span class="ex-ct">${c.title}</span>
       <span class="ex-cd">${c.desc}</span>
       <span class="ex-cr">${exSub(c.ref)}</span></button>`).join('');
  const first = g.querySelector('.ex-card'); if (first) first.focus({ preventScroll: true });
}
// R_B → R<sub>B</sub> (los textos de referencia se escriben con _ para que se lean en el código)
// y espacios duros entre un número y su unidad y en «M máx» (no se corta en dos renglones)
const exSub = t => t.replace(/(\d) (?=[A-Za-zμ°])/g, '$1\u00a0').replace(/ (máx|mín)\b/g, '\u00a0$1').replace(/([A-Za-zθφτσδ])_([A-Za-z0-9]+)/g, '$1<sub>$2</sub>');
function exKey(e) {
  const ov = document.getElementById('exOv'); if (!ov) return;
  if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); exClose(); return; }
  if (e.key === 'Tab') {   // el foco queda dentro de la ventana
    const f = [...ov.querySelectorAll('button')]; if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
}
function exClose() {
  const ov = document.getElementById('exOv');
  document.removeEventListener('keydown', exKey, true);
  document.body.classList.remove('ex-open');
  if (ov) { ov.remove(); if (exLastFocus && exLastFocus.focus) try { exLastFocus.focus(); } catch (e) {} }
}
// Carga el caso (lo anterior queda en Deshacer) y lo calcula; en el celular muestra Resultados.
function exPick(id) {
  const c = EJEMPLOS.find(q => q.id === id); if (!c) return;
  exClose();
  const data = JSON.parse(JSON.stringify(c.data)); data.version = APP_VERSION;
  const push = { torsion: typeof tPushUndo === 'function' ? tPushUndo : null, flexion: null, axial: typeof aPushUndo === 'function' ? aPushUndo : null }[c.mod];   // fApplyProjectData ya guarda el paso
  if (push) { try { push(); } catch (e) {} }
  ({ torsion: tApplyProjectData, flexion: fApplyProjectData, axial: aApplyProjectData })[c.mod](data);
  switchModule(c.mod);
  const run = { torsion: solve, flexion: fSolveUI, axial: aSolve }[c.mod];
  setTimeout(() => {
    try { run(); } catch (e) {}
    if (window.matchMedia && matchMedia('(max-width: 860px)').matches && typeof mobTab === 'function') { try { mobTab({ torsion: 't', flexion: 'f', axial: 'a' }[c.mod], 'res'); } catch (e) {} }
  }, 50);
}
