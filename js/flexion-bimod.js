// ═══════════════════════════════════════════════════════════════
//  FLEXIÓN · MATERIAL CON E DISTINTO A TRACCIÓN Y A COMPRESIÓN (BM)
//  Secciones simples (rect, cajón, circular, tubo, I, T, T invertida) con
//  E_t = s.E (tracción) y E_c = s.Ec (compresión). Secciones planas y
//  material elástico lineal a cada lado: σ = E_t·ε si ε > 0, E_c·ε si ε < 0.
//  · pure(s, sgn): flexión simple (N = 0); sgn = +1 si M > 0 (tracción abajo).
//    El eje neutro yn iguala los momentos estáticos ponderados de las dos
//    zonas: ∫ E (y − yn) dA = 0; EI = ∫ E (y − yn)² dA.
//  · state(s, N, M): flexión compuesta (N en el centroide geométrico, M respecto
//    de él): ε(y) = a − κ·y (y desde la fibra inferior), se resuelve por zonas.
//  · scan(s, sgn): Q*/b a lo largo de y (sección transformada, base E_t) para τ.
//  Sin DOM: se prueba con node (tests en el espacio de trabajo).
// ═══════════════════════════════════════════════════════════════
const BM = (() => {
  const GL = [[-0.9061798459386640, 0.2369268850561891], [-0.5384693101056831, 0.4786286704993665], [0, 0.5688888888888889],
              [0.5384693101056831, 0.4786286704993665], [0.9061798459386640, 0.2369268850561891]];
  const TYPES = ['rect', 'rectH', 'circ', 'circH', 'Isym', 'Tsec', 'Tinv'];
  const on = s => !!s && TYPES.includes(s.secType || 'rect') && +s.Ec > 0 && +s.E > 0;

  // Bandas [y0, y1] con su ancho w(y); y desde la fibra inferior. Las curvas se parten en muchas bandas.
  function bands(s) {
    const T = s.secType || 'rect', B = [];
    const cst = (y0, y1, b) => { if (y1 > y0) B.push({ y0, y1, w: () => b }); };
    // bandas más finas junto a los bordes (espaciado coseno): el ancho de un círculo tiene pendiente infinita ahí
    const curve = (y0, y1, f, n) => { const c = i => y0 + (y1 - y0) * (1 - Math.cos(Math.PI * i / n)) / 2;
      for (let i = 0; i < n; i++) B.push({ y0: c(i), y1: c(i + 1), w: f }); };
    if (T === 'rect') cst(0, s.h || 0.10, s.b || 0.05);
    else if (T === 'rectH') {
      const b = s.b || 0.10, h = s.h || 0.20, t = Math.min(Math.max(s.t || 0.01, 1e-4), Math.min(b, h) / 2 - 1e-4);
      cst(0, t, b); cst(t, h - t, 2 * t); cst(h - t, h, b);
    } else if (T === 'circ') {
      const r = (s.d || 0.05) / 2, f = y => 2 * Math.sqrt(Math.max(0, r * r - (y - r) ** 2));
      curve(0, 2 * r, f, 96);
    } else if (T === 'circH') {
      const R = (s.d || 0.10) / 2, t = Math.min(Math.max(s.t || 0.005, 1e-4), R - 1e-4), ri = R - t;
      const f = y => 2 * Math.sqrt(Math.max(0, R * R - (y - R) ** 2)) - 2 * Math.sqrt(Math.max(0, ri * ri - (y - R) ** 2));
      curve(0, t, f, 24); curve(t, 2 * R - t, f, 96); curve(2 * R - t, 2 * R, f, 24);
    } else if (T === 'Isym') {
      const bf = s.bf || 0.10, tf = s.tf || 0.01, hw = s.hw || 0.10, tw = s.tw || 0.008;
      cst(0, tf, bf); cst(tf, tf + hw, tw); cst(tf + hw, 2 * tf + hw, bf);
    } else if (T === 'Tsec') {                     // ala arriba
      const bf = s.bf || 0.10, tf = s.tf || 0.01, hw = s.hw || 0.10, tw = s.tw || 0.008;
      cst(0, hw, tw); cst(hw, hw + tf, bf);
    } else if (T === 'Tinv') {                     // ala abajo
      const bf = s.bf || 0.10, tf = s.tf || 0.01, hw = s.hw || 0.10, tw = s.tw || 0.008;
      cst(0, tf, bf); cst(tf, tf + hw, tw);
    }
    return B;
  }
  const height = s => { const B = bands(s); return B.length ? B[B.length - 1].y1 : 0; };

  // ∫ g(y)·w(y) dy, partiendo las bandas en los cortes dados (Gauss 5: exacto en bandas de ancho constante)
  function integ(B, g, cuts) {
    let sum = 0;
    for (const b of B) {
      const pts = [b.y0, ...(cuts || []).filter(c => c > b.y0 + 1e-15 && c < b.y1 - 1e-15), b.y1].sort((p, q) => p - q);
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], c = pts[i + 1], hm = (c - a) / 2, ym = (a + c) / 2;
        for (const [x, wt] of GL) { const y = ym + hm * x; sum += wt * hm * g(y) * b.w(y); }
      }
    }
    return sum;
  }

  const _cache = new Map();
  const key = s => JSON.stringify([s.secType, s.b, s.h, s.t, s.d, s.bf, s.tf, s.hw, s.tw, s.E, s.Ec]);
  function geo(s) {
    const k = 'g' + key(s); if (_cache.has(k)) return _cache.get(k);
    const B = bands(s), A = integ(B, () => 1), yc = integ(B, y => y) / A, H = height(s);
    const r = { B, A, yc, H }; _cache.set(k, r); return r;
  }

  // Flexión simple: eje neutro y EI para el signo del momento
  function pure(s, sgn) {
    const k = 'p' + (sgn > 0 ? '+' : '-') + key(s); if (_cache.has(k)) return _cache.get(k);
    const { B, H, yc } = geo(s), Et = +s.E, Ec = +s.Ec;
    const Ebelow = sgn > 0 ? Et : Ec, Eabove = sgn > 0 ? Ec : Et;
    const E = (y, yn) => (y < yn ? Ebelow : Eabove);
    const g = yn => integ(B, y => E(y, yn) * (y - yn), [yn]);       // decrece con yn
    let lo = 0, hi = H;
    for (let i = 0; i < 200 && hi - lo > 1e-15 * H; i++) { const m = (lo + hi) / 2; if (g(m) > 0) lo = m; else hi = m; }
    const yn = (lo + hi) / 2;
    const EI = integ(B, y => E(y, yn) * (y - yn) ** 2, [yn]);
    const r = { yn, EI, yc, H, Et, Ec, sgn, Ebelow, Eabove }; _cache.set(k, r); return r;
  }

  // Flexión compuesta: N (+ tracción) en el centroide geométrico y M (+ tracciona abajo) respecto de él
  function state(s, N, M) {
    const { B, A, yc, H } = geo(s), Et = +s.E, Ec = +s.Ec;
    if (!(Math.abs(M) > 0) && !(Math.abs(N) > 0)) return mk(0, 0);
    if (Math.abs(N) <= 1e-12 * Math.abs(M) / H) {            // flexión simple
      const p = pure(s, M >= 0 ? 1 : -1), k = M / p.EI;
      return mk(k * p.yn, k);
    }
    // por zonas: con la zona de cada fibra fija el sistema es lineal; se itera hasta que no cambia
    const Eof = (y, a, k) => ((a - k * y) >= 0 ? Et : Ec);
    let a = N / (Et * A), k = 0;                              // arranque: solo N con E_t
    { const Ig = integ(B, y => (y - yc) ** 2), kk = M / (Et * Ig); a += kk * yc; k = kk; }
    for (let it = 0; it < 80; it++) {
      const cut = Math.abs(k) > 1e-300 ? [a / k] : [];
      const AE = integ(B, y => Eof(y, a, k), cut), SE = integ(B, y => Eof(y, a, k) * y, cut), IE = integ(B, y => Eof(y, a, k) * y * y, cut);
      // N = a·AE − k·SE ;  M = −[a·SE − k·IE − yc·(a·AE − k·SE)]
      const a11 = AE, a12 = -SE, a21 = -(SE - yc * AE), a22 = IE - yc * SE;
      const det = a11 * a22 - a12 * a21;
      if (!(Math.abs(det) > 0)) break;
      const na = (N * a22 - a12 * M) / det, nk = (a11 * M - a21 * N) / det;
      const conv = Math.abs(na - a) <= 1e-13 * (Math.abs(na) + Math.abs(nk) * H + 1e-300) && Math.abs(nk - k) <= 1e-13 * (Math.abs(nk) + Math.abs(na) / H + 1e-300);
      // amortiguado si alterna (zonas que van y vienen en el quiebre)
      if (it > 20) { a = 0.5 * (a + na); k = 0.5 * (k + nk); } else { a = na; k = nk; }
      if (conv) break;
    }
    return mk(a, k);

    function mk(a, k) {
      const eps = y => a - k * y, sig = y => { const e = eps(y); return (e >= 0 ? Et : Ec) * e; };
      const yz = Math.abs(k) > 0 ? a / k : null;
      return { a, k, eps, sig, yz: yz !== null && yz > 0 && yz < H ? yz : null, top: sig(H), bot: sig(0), H, yc,
               EIsec: Math.abs(k) > 0 ? M / k : pure(s, M >= 0 ? 1 : -1).EI };
    }
  }

  // Q*/b (sección transformada, base E_t) para τ = V·Q*/(I*·b), en flexión simple con el signo dado
  function scan(s, sgn, n = 300) {
    const k = 'q' + (sgn > 0 ? '+' : '-') + n + key(s); if (_cache.has(k)) return _cache.get(k);
    const p = pure(s, sgn), { B, H } = geo(s), Et = +s.E;
    const E = y => (y < p.yn ? p.Ebelow : p.Eabove);
    const Istar = p.EI / Et, y_arr = [], QoB_arr = [];
    let QoB_max = 0, y_max = p.yn;
    const ys = []; for (let i = 0; i <= n; i++) ys.push(H * i / n);
    ys.push(p.yn); B.forEach(b => ys.push(b.y0, b.y1)); ys.sort((q1, q2) => q1 - q2);
    const width = y => { const b = B.find(q => y >= q.y0 - 1e-12 && y <= q.y1 + 1e-12); return b ? b.w(Math.min(Math.max(y, b.y0), b.y1)) : 0; };
    for (const y of ys) {
      if (y <= 1e-12 * H || y >= H * (1 - 1e-12)) { y_arr.push(y); QoB_arr.push(0); continue; }
      // momento estático (transformado) de lo que está arriba del corte, respecto del eje neutro
      const Bup = B.filter(b => b.y1 > y).map(b => ({ y0: Math.max(b.y0, y), y1: b.y1, w: b.w }));
      const Q = Math.abs(integ(Bup, yy => (E(yy) / Et) * (yy - p.yn), [p.yn]));
      const w = width(y), qob = w > 1e-12 ? Q / w : 0;
      y_arr.push(y); QoB_arr.push(qob);
      if (qob > QoB_max) { QoB_max = qob; y_max = y; }
    }
    const r = { y_arr, QoB_arr, QoB_max, y_max, I: Istar }; _cache.set(k, r); return r;
  }

  return { on, bands, height, integ, geo, pure, state, scan, TYPES };
})();
if (typeof module !== 'undefined') module.exports = { BM };
