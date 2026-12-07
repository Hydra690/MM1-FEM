// ═══════════════════════════════════════════════════════════════
//  SECCIÓN DIBUJADA — motor de geometría (sin DOM; se prueba con node)
//  Unidades: las del que llama (la app usa m y Pa). Ángulos en radianes.
//
//  Contorno: { id, mat, kind: 'poly' | 'rect' | 'circ', pts: [{x, y, a}], cx, cy, r }
//    poly/rect: vértices en orden; el tramo i va de pts[i] a pts[i+1] (el último cierra
//    contra el primero). a = ángulo barrido del tramo si es un arco (+ antihorario), 0 si es recto.
//    circ: centro (cx, cy) y radio r (círculo exacto, sin polígono).
//    mat: id de material, o 'hueco'.
//  Material: { id, name, E, alpha, ref }   (E en Pa; alpha se guarda, no se usa en el cálculo)
//
//  Propiedades por el teorema de Green: A = ∮x dy, ∫y dA = ∮x·y dy, ∫x dA = ∮x²/2 dy,
//  ∫y² dA = ∮x·y² dy, ∫x² dA = ∮x³/3 dy, ∫xy dA = ∮x²y/2 dy. En los tramos rectos el
//  integrando es un polinomio de grado ≤ 4 en el parámetro: Gauss-Legendre de 5 puntos es
//  exacto. Los arcos se integran en trozos de ≤ 15° (error relativo < 1e-13).
//
//  Un contorno dentro de otro reemplaza el material de esa zona: la región de un contorno es
//  su interior menos el de sus hijos directos. «Hueco» deja la zona sin material.
// ═══════════════════════════════════════════════════════════════
const SG = (() => {
  const GX = [-0.9061798459386640, -0.5384693101056831, 0, 0.5384693101056831, 0.9061798459386640];
  const GW = [0.2369268850561891, 0.4786286704993665, 0.5688888888888889, 0.4786286704993665, 0.2369268850561891];
  const TAU = 2 * Math.PI;

  // Tramo en arco de P1 a P2 que barre da: centro, radio y ángulo inicial
  function arcOf(x1, y1, x2, y2, da) {
    const dx = x2 - x1, dy = y2 - y1, c = Math.hypot(dx, dy);
    if (c < 1e-15 || Math.abs(da) < 1e-12) return null;
    const r = c / (2 * Math.abs(Math.sin(da / 2)));
    const h = r * Math.cos(da / 2);                       // distancia (con signo) del punto medio al centro
    const nx = -dy / c, ny = dx / c, sg = Math.sign(da);   // normal a la izquierda de P1→P2
    const cx = (x1 + x2) / 2 + sg * h * nx, cy = (y1 + y2) / 2 + sg * h * ny;
    return { cx, cy, r, a0: Math.atan2(y1 - cy, x1 - cx), da };
  }

  // Lista de tramos de un contorno
  function edges(C) {
    if (C.kind === 'circ') {
      const { cx, cy, r } = C;
      return [{ t: 'A', cx, cy, r, a0: 0, da: TAU, x1: cx + r, y1: cy, x2: cx + r, y2: cy }];
    }
    const P = C.pts || [], n = P.length, E = [];
    for (let i = 0; i < n; i++) {
      const p = P[i], q = P[(i + 1) % n], a = +p.a || 0;
      const arc = a ? arcOf(p.x, p.y, q.x, q.y, a) : null;
      if (arc) E.push({ t: 'A', ...arc, x1: p.x, y1: p.y, x2: q.x, y2: q.y });
      else E.push({ t: 'L', x1: p.x, y1: p.y, x2: q.x, y2: q.y });
    }
    return E;
  }

  // Integrales de un contorno (con signo según el sentido de recorrido)
  function rawIntegrals(C) {
    const S = { A: 0, Sx: 0, Sy: 0, Ixx: 0, Iyy: 0, Ixy: 0 };
    const add = (x, y, dydt, w) => {
      const f = w * dydt;
      S.A += f * x; S.Sx += f * x * y; S.Sy += f * x * x / 2;
      S.Ixx += f * x * y * y; S.Iyy += f * x * x * x / 3; S.Ixy += f * x * x * y / 2;
    };
    edges(C).forEach(e => {
      if (e.t === 'L') {
        const dx = e.x2 - e.x1, dy = e.y2 - e.y1;
        for (let k = 0; k < 5; k++) { const t = (GX[k] + 1) / 2; add(e.x1 + t * dx, e.y1 + t * dy, dy, GW[k] / 2); }
      } else {
        const n = Math.max(1, Math.ceil(Math.abs(e.da) / (Math.PI / 12))), h = e.da / n;
        for (let j = 0; j < n; j++) for (let k = 0; k < 5; k++) {
          const a = e.a0 + h * (j + (GX[k] + 1) / 2);
          add(e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a), e.r * Math.cos(a) * h, GW[k] / 2);
        }
      }
    });
    return S;
  }
  function integrals(C) {
    const S = rawIntegrals(C);
    if (S.A < 0) Object.keys(S).forEach(k => { S[k] = -S[k]; });
    return S;
  }

  // ¿el ángulo a cae dentro del barrido del arco? (estricto, con tolerancia)
  function inSweep(e, a) {
    let t = (a - e.a0) / e.da;
    if (Math.abs(e.da) >= TAU - 1e-12) return true;
    // llevar a la vuelta correcta
    const per = TAU / Math.abs(e.da);
    t = ((t % per) + per) % per;
    return t > 1e-12 && t < 1 - 1e-12;
  }

  // Alturas donde cambia la forma de la sección (vértices y extremos de arcos)
  function breakY(C) {
    const ys = [];
    edges(C).forEach(e => {
      ys.push(e.y1);
      if (e.t === 'A') [Math.PI / 2, -Math.PI / 2].forEach(a => { if (inSweep(e, a) || Math.abs(e.da) >= TAU - 1e-12) ys.push(e.cy + e.r * Math.sin(a)); });
    });
    return ys;
  }
  function bounds(C) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const P = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    edges(C).forEach(e => {
      P(e.x1, e.y1);
      if (e.t === 'A') [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach(a => { if (Math.abs(e.da) >= TAU - 1e-12 || inSweep(e, a)) P(e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)); });
    });
    return { x0, x1, y0, y1 };
  }

  // Cortes de una horizontal y con el contorno → intervalos [xa, xb] interiores.
  // y no debe coincidir con una altura de quiebre (el que llama la corre si hace falta).
  function chords(C, y) {
    const xs = [];
    edges(C).forEach(e => {
      if (e.t === 'L') {
        if ((e.y1 <= y && y < e.y2) || (e.y2 <= y && y < e.y1)) xs.push(e.x1 + (y - e.y1) * (e.x2 - e.x1) / (e.y2 - e.y1));
      } else {
        const s = (y - e.cy) / e.r;
        if (s <= -1 || s >= 1) return;
        const a1 = Math.asin(s), a2 = Math.PI - a1;
        [a1, a2].forEach(a => { if (inSweep(e, a)) xs.push(e.cx + e.r * Math.cos(a)); });
      }
    });
    xs.sort((a, b) => a - b);
    const I = [];
    for (let i = 0; i + 1 < xs.length; i += 2) I.push([xs[i], xs[i + 1]]);
    return I;
  }
  const lenOf = I => I.reduce((s, [a, b]) => s + (b - a), 0);

  // Polilínea fina (para cruces, dibujo y referencias)
  function polyline(C, maxStep = Math.PI / 36) {
    const out = [];
    edges(C).forEach(e => {
      out.push([e.x1, e.y1]);
      if (e.t === 'A') {
        const n = Math.max(2, Math.ceil(Math.abs(e.da) / maxStep));
        for (let j = 1; j < n; j++) { const a = e.a0 + e.da * j / n; out.push([e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)]); }
      }
    });
    return out;
  }

  // Cruce propio de dos segmentos (sin contar toques en extremos ni tramos colineales)
  function segCross(p, q, r, s, eps) {
    const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d1 = o(r, s, p), d2 = o(r, s, q), d3 = o(p, q, r), d4 = o(p, q, s);
    return ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps));
  }
  function crossings(A, B, same, scale) {
    const eps = 1e-12 * scale * scale;
    const n = A.length, m = B.length;
    for (let i = 0; i < n; i++) {
      const p = A[i], q = A[(i + 1) % n];
      for (let j = same ? i + 2 : 0; j < m; j++) {
        if (same && i === 0 && j === n - 1) continue;           // tramos vecinos (primero y último)
        if (segCross(p, q, B[j], B[(j + 1) % m], eps)) return true;
      }
    }
    return false;
  }

  // Distancia mínima entre dos segmentos que no se cruzan (los cruces ya son error en analyze)
  function ptSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  const segSeg = (p, q, r, s) => Math.min(ptSeg(p, r, s), ptSeg(q, r, s), ptSeg(r, p, q), ptSeg(s, p, q));
  function touch(A, B, tol) {
    const bb = P => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; P.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); return { x0, y0, x1, y1 }; };
    const a = bb(A), b = bb(B);
    if (a.x0 > b.x1 + tol || b.x0 > a.x1 + tol || a.y0 > b.y1 + tol || b.y0 > a.y1 + tol) return false;
    for (let i = 0; i < A.length; i++) {
      const p = A[i], q = A[(i + 1) % A.length];
      if (Math.min(p[0], q[0]) > b.x1 + tol || Math.max(p[0], q[0]) < b.x0 - tol || Math.min(p[1], q[1]) > b.y1 + tol || Math.max(p[1], q[1]) < b.y0 - tol) continue;
      for (let j = 0; j < B.length; j++) if (segSeg(p, q, B[j], B[(j + 1) % B.length]) <= tol) return true;
    }
    return false;
  }
  // Piezas de material: se unen un contorno y el contorno de material que lo contiene (barras en el
  // hormigón) y dos contornos que se tocan (platina pegada a un perfil). Lo que está dentro de un
  // hueco sin tocar su borde es otra pieza. El borde de un hueco cuenta como borde de su dueño.
  // Tolerancia de toque: 1e-4 de la sección (los arcos van en una polilínea de 1°, cuerda ≈ 4e-5·r).
  function pieces(C, parent, scale) {
    const up = C.map((c, i) => i), find = i => up[i] === i ? i : (up[i] = find(up[i]));
    const join = (i, j) => { i = find(i); j = find(j); if (i !== j) up[Math.max(i, j)] = Math.min(i, j); };
    const own = k => C[k].mat === 'hueco' ? parent[k] : k;
    C.forEach((c, i) => { if (c.mat !== 'hueco' && parent[i] >= 0 && C[parent[i]].mat !== 'hueco') join(i, parent[i]); });
    const tol = 1e-4 * scale, PL = C.map(c => polyline(c, Math.PI / 180));
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
      const a = own(i), b = own(j);
      if (a < 0 || b < 0 || find(a) === find(b)) continue;
      if (touch(PL[i], PL[j], tol)) join(a, b);
    }
    const roots = [], of = C.map((c, k) => { const o = own(k); if (o < 0) return -1; const r = find(o); let n = roots.indexOf(r); if (n < 0) { roots.push(r); n = roots.length - 1; } return n; });
    return { n: roots.length, of, ids: roots.map((r, n) => C.filter((c, k) => of[k] === n).map(c => c.id)) };
  }

  // ═══ Análisis completo de la sección ═══
  // Devuelve { ok, err, ... }. Si ok: propiedades transformadas (E de referencia), regiones,
  // ancho por material y funciones para σ(y) y τ(y).
  function analyze(contours, mats) {
    const R = { ok: false, err: '' };
    const C = (contours || []).filter(c => c && (c.kind === 'circ' ? c.r > 0 : (c.pts || []).length >= 3 || ((c.pts || []).length === 2 && c.pts.some(p => +p.a))));
    if (!C.length) { R.err = 'La sección no tiene contornos cerrados.'; return R; }
    const M = {}; (mats || []).forEach(m => { M[m.id] = m; });
    for (const c of C) if (c.mat !== 'hueco' && !M[c.mat]) { R.err = `El contorno ${c.label || c.id} no tiene material.`; return R; }
    const B = C.map(bounds);
    const gx0 = Math.min(...B.map(b => b.x0)), gx1 = Math.max(...B.map(b => b.x1));
    const gy0 = Math.min(...B.map(b => b.y0)), gy1 = Math.max(...B.map(b => b.y1));
    const scale = Math.max(gx1 - gx0, gy1 - gy0) || 1, tol = 1e-9 * scale;
    const I = C.map(integrals);
    // lados que se cruzan (dentro de un contorno o entre dos)
    const PL = C.map(c => polyline(c));
    for (let i = 0; i < C.length; i++) {
      if (C[i].kind !== 'circ' && crossings(PL[i], PL[i], true, scale)) { R.err = `El contorno ${C[i].label || i + 1} tiene lados que se cruzan.`; return R; }
      for (let j = i + 1; j < C.length; j++) if (crossings(PL[i], PL[j], false, scale)) { R.err = `Los contornos ${C[i].label || i + 1} y ${C[j].label || j + 1} se cruzan.`; return R; }
    }
    for (let i = 0; i < C.length; i++) if (I[i].A < 1e-14 * scale * scale) { R.err = `El contorno ${C[i].label || i + 1} no encierra área.`; return R; }
    // franjas entre alturas de quiebre
    let ys = [];
    C.forEach(c => { ys = ys.concat(breakY(c)); });
    ys.sort((a, b) => a - b);
    const Y = [];
    ys.forEach(y => { if (!Y.length || y - Y[Y.length - 1] > tol) Y.push(y); });
    const strips = [];
    for (let k = 0; k + 1 < Y.length; k++) {
      const ym = (Y[k] + Y[k + 1]) / 2;
      strips.push({ y0: Y[k], y1: Y[k + 1], ch: C.map(c => chords(c, ym)) });
    }
    // relación entre cada par: dentro / fuera / se pisan
    const rel = C.map(() => C.map(() => null));   // rel[i][j] = 'in' si i está dentro de j, 'out' si no
    const eqs = C.map(() => C.map(() => false));   // franjas con el mismo ancho exacto (no deciden nada)
    const within = (a, b) => a[0] >= b[0] - tol && a[1] <= b[1] + tol;
    const apart  = (a, b) => a[1] <= b[0] + tol || b[1] <= a[0] + tol;
    const overlapMsg = (i, j) => `Los contornos ${C[i].label || i + 1} y ${C[j].label || j + 1} se pisan en parte: uno tiene que quedar entero dentro del otro o afuera.`;
    for (const st of strips) {
      for (let i = 0; i < C.length; i++) for (let j = 0; j < C.length; j++) {
        if (i === j) continue;
        const A = st.ch[i], Bq = st.ch[j];
        if (!A.length) continue;
        let r = null;
        if (!Bq.length) r = 'out';                         // i existe en una franja donde j no: i no está dentro de j
        else for (const a of A) {
          let rr;
          const inB = Bq.some(b => within(a, b));
          if (inB) rr = Bq.some(b => within(b, a) && within(a, b)) ? 'eq' : 'in';
          else if (Bq.every(b => apart(a, b) || within(b, a))) rr = 'out';
          else rr = 'x';
          if (rr === 'eq') { eqs[i][j] = true; continue; }
          if (r === null) r = rr; else if (r !== rr) r = 'x';
        }
        if (r === null) continue;
        if (r === 'x' || (rel[i][j] !== null && rel[i][j] !== r)) { R.err = overlapMsg(i, j); return R; }
        rel[i][j] = r;
      }
    }
    for (let i = 0; i < C.length; i++) for (let j = 0; j < C.length; j++) {
      if (i === j || rel[i][j] !== null || !eqs[i][j]) continue;
      if (Math.abs(I[i].A - I[j].A) <= 1e-9 * I[j].A) { if (i < j) { R.err = `Los contornos ${C[i].label || i + 1} y ${C[j].label || j + 1} son iguales.`; return R; } }
      else rel[i][j] = I[i].A < I[j].A ? 'in' : 'out';
    }
    // dos contornos no pueden estar cada uno dentro del otro
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) if (rel[i][j] === 'in' && rel[j][i] === 'in') { R.err = overlapMsg(i, j); return R; }
    // padre = el contenedor de menor área
    const parent = C.map((c, i) => {
      let best = -1;
      for (let j = 0; j < C.length; j++) if (rel[i][j] === 'in' && (best < 0 || I[j].A < I[best].A)) best = j;
      return best;
    });
    for (let i = 0; i < C.length; i++) if (C[i].mat === 'hueco' && parent[i] < 0) { R.err = `El hueco ${C[i].label || i + 1} tiene que estar dentro de otro contorno.`; return R; }
    for (let i = 0; i < C.length; i++) if (C[i].mat === 'hueco' && parent[i] >= 0 && C[parent[i]].mat === 'hueco') { R.err = `El hueco ${C[i].label || i + 1} está dentro de otro hueco.`; return R; }
    // material de referencia
    const used = [...new Set(C.map(c => c.mat).filter(m => m !== 'hueco'))];
    if (!used.length) { R.err = 'Todos los contornos son huecos.'; return R; }
    let refM = (mats || []).find(m => m.ref && used.includes(m.id)) || M[used[0]];
    const Eref = +refM.E;
    if (!(Eref > 0)) { R.err = `El material ${refM.name || refM.id} no tiene un E válido.`; return R; }
    for (const id of used) if (!(+M[id].E > 0)) { R.err = `El material ${M[id].name || id} no tiene un E válido.`; return R; }
    const nOf = id => id === 'hueco' ? 0 : +M[id].E / Eref;
    // regiones: interior del contorno menos el de sus hijos directos
    const kids = C.map((c, i) => C.map((d, j) => j).filter(j => parent[j] === i));
    const reg = C.map((c, i) => {
      const r = { ...I[i] };
      kids[i].forEach(j => Object.keys(r).forEach(k => { r[k] -= I[j][k]; }));
      return { i, mat: c.mat, n: nOf(c.mat), P: r };
    });
    let A = 0, Sx = 0, Sy = 0, Ixx = 0, Iyy = 0, Ixy = 0, Areal = 0;
    reg.forEach(r => { A += r.n * r.P.A; Sx += r.n * r.P.Sx; Sy += r.n * r.P.Sy; Ixx += r.n * r.P.Ixx; Iyy += r.n * r.P.Iyy; Ixy += r.n * r.P.Ixy; if (r.mat !== 'hueco') Areal += r.P.A; });
    if (!(A > 0)) { R.err = 'La sección no tiene área.'; return R; }
    const ybar = Sx / A, xbar = Sy / A;
    const Ic = Ixx - A * ybar * ybar, Iyc = Iyy - A * xbar * xbar, Ixyc = Ixy - A * xbar * ybar;
    // ancho de cada material a la altura y (y fuera de las alturas de quiebre)
    const matIds = used.concat(C.some(c => c.mat === 'hueco') ? ['hueco'] : []);
    function widthsAt(y, chs) {
      const ch = chs || C.map(c => chords(c, y));
      const w = {}; matIds.forEach(m => { w[m] = 0; });
      C.forEach((c, i) => {
        let L = lenOf(ch[i]);
        kids[i].forEach(j => { L -= lenOf(ch[j]); });
        w[c.mat] += L;
      });
      return w;
    }
    strips.forEach(st => { st.w = widthsAt((st.y0 + st.y1) / 2, st.ch); });
    // fibras extremas de cada material (σ es lineal en y dentro de cada material)
    const fibers = [];
    used.forEach(id => {
      const S = strips.filter(st => st.w[id] > tol);
      if (!S.length) return;
      const yTop = Math.max(...S.map(s => s.y1)), yBot = Math.min(...S.map(s => s.y0));
      fibers.push({ mat: id, n: nOf(id), y: yTop, side: 'sup' }, { mat: id, n: nOf(id), y: yBot, side: 'inf' });
    });
    // y en el interior de una franja (corre los valores que caen justo sobre un quiebre)
    const nudge = y => { for (const v of Y) if (Math.abs(y - v) < tol) return y + (y >= gy1 - tol ? -2 : 2) * tol; return y; };
    function bAt(y) { const w = widthsAt(nudge(y)); let real = 0, tr = 0; used.forEach(m => { real += w[m]; tr += nOf(m) * w[m]; }); return { real, tr, w }; }
    // Q*(y): momento estático de la sección transformada por encima de y, respecto del EN
    // ∫ b*(t)(t − ȳ) dt de ya a yb con t = ya + (yb − ya)(1 − cos θ)/2: el ancho de un arco crece
    // como √ en los extremos de la franja; con el cambio de variable el integrando queda suave
    function qInt(ya, yb) {
      if (!(yb > ya)) return 0;
      let q = 0; const n = 8, h = Math.PI / n, hw = (yb - ya) / 2;
      for (let j = 0; j < n; j++) for (let k = 0; k < 5; k++) {
        const th = h * (j + (GX[k] + 1) / 2), t = ya + hw * (1 - Math.cos(th));
        q += GW[k] / 2 * h * hw * Math.sin(th) * bAt(t).tr * (t - ybar);
      }
      return q;
    }
    const qStrip = strips.map(st => qInt(st.y0, st.y1));
    function Qabove(y) {
      let q = 0;
      strips.forEach((st, k) => { if (st.y0 >= y) q += qStrip[k]; else if (st.y1 > y) q += qInt(y, st.y1); });
      return q;
    }
    // barrido de Q*/b (b = ancho real con material): τ = V·Q*/(I*·b). Q se acumula de arriba hacia
    // abajo; la cadena incluye las alturas de quiebre, así ningún tramo de integración cruza un salto de ancho.
    const samp = [];
    strips.forEach(st => {
      const N = 24;
      for (let j = 0; j <= N; j++) samp.push(st.y0 + (st.y1 - st.y0) * (j === 0 ? 1e-7 : j === N ? 1 - 1e-7 : j / N));
    });
    if (ybar > gy0 && ybar < gy1) samp.push(nudge(ybar));   // el eje neutro, exacto
    const chain = [...new Set(samp.concat(Y))].sort((p, q) => q - p);
    const Qs = new Map(); let qAcc = 0;
    for (let k = 0; k < chain.length; k++) { if (k) qAcc += qInt(chain[k], chain[k - 1]); Qs.set(chain[k], qAcc); }
    const scan = { y: [], QoB: [], Q: [], b: [] };
    samp.sort((p, q) => p - q).forEach(y => {
      const b = bAt(y).real, Q = Qs.get(y);
      scan.y.push(y); scan.Q.push(Q); scan.b.push(b); scan.QoB.push(b > tol ? Math.abs(Q) / b : 0);
    });
    let QoBmax = 0, yQoB = ybar;
    scan.QoB.forEach((v, k) => { if (v > QoBmax) { QoBmax = v; yQoB = scan.y[k]; } });
    // piezas: grupos de material que se tocan o están uno dentro del otro. El cálculo es el mismo
    // (una sola sección, eje neutro común); el dato sirve para avisar que eso supone piezas unidas.
    const piece = pieces(C, parent, scale);
    Object.assign(R, {
      pieces: piece.n, pieceOf: piece.of, pieceIds: piece.ids,
      ok: true, Eref, refId: refM.id, A, Areal, ybar, xbar, I: Ic, Iy: Iyc, Ixy: Ixyc,
      yc: ybar - gy0, H: gy1 - gy0, W: gx1 - gx0, x0: gx0, x1: gx1, y0: gy0, y1: gy1,
      parent, regions: reg.map(r => ({ i: r.i, mat: r.mat, n: r.n, A: r.P.A, yc: r.P.A ? r.P.Sx / r.P.A : 0 })),
      fibers, strips: strips.map(s => ({ y0: s.y0, y1: s.y1, w: s.w })), nOf, bAt, Qabove, scan, QoBmax, yQoB, mats: used,
    });
    return R;
  }

  // Contornos de las secciones de siempre (para «Plantilla» y para pruebas)
  const rectC = (x, y, b, h, mat, id) => ({ id, mat, kind: 'rect', pts: [{ x, y }, { x: x + b, y }, { x: x + b, y: y + h }, { x, y: y + h }] });
  const circC = (cx, cy, r, mat, id) => ({ id, mat, kind: 'circ', cx, cy, r });

  // memoria: la misma sección y los mismos materiales dan el mismo análisis
  const memo = new Map();
  function analyzeMemo(contours, mats) {
    const key = JSON.stringify([contours, mats]);
    if (memo.has(key)) return memo.get(key);
    const r = analyze(contours, mats);
    if (memo.size > 40) memo.delete(memo.keys().next().value);
    memo.set(key, r);
    return r;
  }

  return { arcOf, edges, integrals, chords, breakY, bounds, polyline, analyze, analyzeMemo, rectC, circC };
})();
if (typeof module !== 'undefined') module.exports = SG;
