// ═══════════════════════════════════════════════════════════════
//  SECCIÓN DIBUJADA — plantillas de perfiles (sin DOM; se prueba con node)
//  Una plantilla por familia, con las medidas de un perfil típico que el usuario cambia por las suyas.
//  Las medidas entran y salen en milímetros; el editor las convierte a su unidad.
//  Los radios de acuerdo se dibujan como arcos exactos (tramos con ángulo barrido a ≠ 0), así A e I
//  salen como en las tablas de los fabricantes (ver tests/plantillas en CLAUDE.md).
//
//  Alas inclinadas:
//   · IPN (DIN 1025-1, EN 10365): pendiente 14 %; tf se mide a b/4 del borde del ala.
//   · UPN (DIN 1026-1, EN 10365): h ≤ 300 mm → 8 % y tf medido a b/2 del dorso;
//     h > 300 mm → 5 % y tf medido en el medio del ala libre, a (b − tw)/2 de la punta.
// ═══════════════════════════════════════════════════════════════
const SPL = (() => {
  // Redondea las esquinas de un polígono: R[i] = radio en el vértice i (0 = esquina viva).
  // Cada esquina redondeada se reemplaza por dos puntos de tangencia unidos por un arco que barre
  // el ángulo de giro del contorno en esa esquina (+ izquierda, − derecha), que es lo que usa SG.
  function fillet(P, R) {
    const n = P.length, d = [], phi = [], U = [];
    for (let i = 0; i < n; i++) {
      const A = P[(i + n - 1) % n], V = P[i], B = P[(i + 1) % n];
      let ux = V[0] - A[0], uy = V[1] - A[1], vx = B[0] - V[0], vy = B[1] - V[1];
      const l1 = Math.hypot(ux, uy), l2 = Math.hypot(vx, vy);
      if (l1 < 1e-12 || l2 < 1e-12) return { err: 'Hay dos puntos que coinciden: revisá las medidas.' };
      ux /= l1; uy /= l1; vx /= l2; vy /= l2;
      phi[i] = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      const r = R[i] || 0;
      d[i] = r > 0 && Math.abs(phi[i]) > 1e-9 ? r * Math.tan(Math.abs(phi[i]) / 2) : 0;
      U[i] = [ux, uy, vx, vy, l2];
    }
    // que los radios entren: en cada lado, lo que se comen sus dos esquinas no puede pasar su largo
    for (let i = 0; i < n; i++) if (d[i] + d[(i + 1) % n] > U[i][4] * (1 + 1e-9)) return { err: 'Un radio es más grande de lo que entra en ese lado: achicá el radio o agrandá el lado.' };
    const pts = [];
    for (let i = 0; i < n; i++) {
      const V = P[i], [ux, uy, vx, vy] = U[i];
      if (!d[i]) { pts.push({ x: V[0], y: V[1], a: 0 }); continue; }
      pts.push({ x: V[0] - ux * d[i], y: V[1] - uy * d[i], a: phi[i] });
      pts.push({ x: V[0] + vx * d[i], y: V[1] + vy * d[i], a: 0 });
    }
    // fuera los puntos repetidos que deja un radio que ocupa todo el lado
    const out = [];
    pts.forEach(p => { const q = out[out.length - 1]; if (q && Math.hypot(q.x - p.x, q.y - p.y) < 1e-9) { q.a = p.a; return; } out.push(p); });
    while (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-9) out.pop();
    return { pts: out };
  }
  const poly = (P, R, hole) => { const f = fillet(P, R); return f.err ? f : { kind: 'poly', pts: f.pts, hole: !!hole }; };
  const pos = (v, name) => (v > 0 ? null : `${name} tiene que ser mayor que 0.`);
  const nonneg = (v, name) => (v >= 0 ? null : `${name} no puede ser negativo.`);

  // pendiente de los UPN según la altura (DIN 1026-1)
  const upnRule = h => (h <= 300 ? { s: 8, at: 'b/2 desde el dorso' } : { s: 5, at: '(b − tw)/2 desde la punta' });

  const FAM = [
    { key: 'Ipar', name: 'I alas paralelas', sub: 'IPE · HEB · W', typical: 'IPE 300',
      params: [['h', 'Altura h', 300], ['b', 'Ancho del ala b', 150], ['tw', 'Espesor del alma tw', 7.1], ['tf', 'Espesor del ala tf', 10.7], ['r', 'Radio de acuerdo r', 15]],
      note: 'Para un HEB o un W cambiá las medidas: HEB 200 = 200 · 200 · 9 · 15 · r 18; W 310×52 (Gerdau) = 317 · 167 · 7,6 · 13,2 · R 10.',
      build(p) {
        const { h, b, tw, tf, r } = p, e = [pos(h, 'h'), pos(b, 'b'), pos(tw, 'tw'), pos(tf, 'tf'), nonneg(r, 'r')].find(Boolean); if (e) return { err: e };
        if (tw >= b) return { err: 'El alma (tw) tiene que ser más angosta que el ala (b).' };
        if (2 * tf >= h) return { err: 'Las dos alas (2·tf) no entran en la altura h.' };
        const xw = (b - tw) / 2;
        return [poly([[0, 0], [b, 0], [b, tf], [b - xw, tf], [b - xw, h - tf], [b, h - tf], [b, h], [0, h], [0, h - tf], [xw, h - tf], [xw, tf], [0, tf]], [0, 0, 0, r, r, 0, 0, 0, 0, r, r, 0])];
      } },
    { key: 'Ipn', name: 'I alas inclinadas', sub: 'IPN', typical: 'IPN 200',
      params: [['h', 'Altura h', 200], ['b', 'Ancho del ala b', 90], ['tw', 'Espesor del alma tw', 7.5], ['tf', 'Espesor del ala tf', 11.3], ['r1', 'Radio de acuerdo r₁', 7.5], ['r2', 'Radio de la punta r₂', 4.5], ['s', 'Pendiente del ala', 14, '%']],
      note: 'En las tablas de IPN (DIN 1025-1, EN 10365) la cara interior del ala tiene 14 % de pendiente y tf se mide a b/4 del borde del ala.',
      build(p) {
        const { h, b, tw, tf, r1, r2 } = p, s = p.s / 100;
        const e = [pos(h, 'h'), pos(b, 'b'), pos(tw, 'tw'), pos(tf, 'tf'), nonneg(r1, 'r₁'), nonneg(r2, 'r₂'), nonneg(p.s, 'La pendiente')].find(Boolean); if (e) return { err: e };
        if (tw >= b) return { err: 'El alma (tw) tiene que ser más angosta que el ala (b).' };
        const xw = (b - tw) / 2, yt = tf - s * b / 4, yr = tf + s * (xw - b / 4);
        if (yt <= 0) return { err: 'Con esa pendiente el ala queda sin espesor en la punta: bajá la pendiente o subí tf.' };
        if (2 * yr >= h) return { err: 'Las alas no entran en la altura h.' };
        return [poly([[0, 0], [b, 0], [b, yt], [b - xw, yr], [b - xw, h - yr], [b, h - yt], [b, h], [0, h], [0, h - yt], [xw, h - yr], [xw, yr], [0, yt]], [0, 0, r2, r1, r1, r2, 0, 0, r2, r1, r1, r2])];
      } },
    { key: 'Upn', name: 'U alas inclinadas', sub: 'UPN', typical: 'UPN 200',
      params: [['h', 'Altura h', 200], ['b', 'Ancho del ala b', 75], ['tw', 'Espesor del alma tw', 8.5], ['tf', 'Espesor del ala tf', 11.5], ['r1', 'Radio de acuerdo r₁', 11.5], ['r2', 'Radio de la punta r₂', 6], ['s', 'Pendiente del ala', null, '%']],
      note: 'En las tablas de UPN (DIN 1026-1, EN 10365): hasta h = 300 mm la pendiente es 8 % y tf se mide a b/2 del dorso; más altos, 5 % y tf en el medio del ala libre. Con la pendiente vacía se usa esa regla.',
      build(p, hmm) {
        const { h, b, tw, tf, r1, r2 } = p;
        const rule = upnRule(hmm != null ? hmm : h), auto = p.s == null || p.s === '' || !isFinite(p.s);
        const s = (auto ? rule.s : p.s) / 100;
        const e = [pos(h, 'h'), pos(b, 'b'), pos(tw, 'tw'), pos(tf, 'tf'), nonneg(r1, 'r₁'), nonneg(r2, 'r₂'), auto ? null : nonneg(p.s, 'La pendiente')].find(Boolean); if (e) return { err: e };
        if (tw >= b) return { err: 'El alma (tw) tiene que ser más angosta que el ala (b).' };
        const xm = (hmm != null ? hmm : h) <= 300 ? b / 2 : (b + tw) / 2;
        const y = x => tf + s * (xm - x);
        if (y(b) <= 0) return { err: 'Con esa pendiente el ala queda sin espesor en la punta: bajá la pendiente o subí tf.' };
        if (2 * y(tw) >= h) return { err: 'Las alas no entran en la altura h.' };
        return [poly([[0, 0], [b, 0], [b, y(b)], [tw, y(tw)], [tw, h - y(tw)], [b, h - y(b)], [b, h], [0, h]], [0, 0, r2, r1, r1, r2, 0, 0])];
      } },
    { key: 'Ucf', name: 'C conformado en frío', sub: 'Ue (con labio) · U simple', typical: 'Ue 150 × 60 × 20 × 2',
      params: [['H', 'Altura H', 150], ['B', 'Ancho del ala B', 60], ['D', 'Labio D (0 = U simple)', 20], ['t', 'Espesor t', 2], ['ri', 'Radio interior de doblado', 2]],
      note: 'Medidas exteriores, como en las tablas de perfiles conformados (NBR 6355). Radio exterior = radio interior + t. Con D = 0 es un U simple.',
      build(p) {
        const { H, B, D, t, ri } = p;
        const e = [pos(H, 'H'), pos(B, 'B'), nonneg(D, 'D'), pos(t, 't'), nonneg(ri, 'El radio interior')].find(Boolean); if (e) return { err: e };
        if (2 * t >= H || t >= B) return { err: 'El espesor t es demasiado grande para H y B.' };
        if (D > 0 && D <= t) return { err: 'El labio D tiene que ser mayor que t (o 0 para un U simple).' };
        if (2 * D >= H) return { err: 'Los labios no entran en la altura H.' };
        const ro = ri + t;
        if (D > 0) return [poly([[0, 0], [B, 0], [B, D], [B - t, D], [B - t, t], [t, t], [t, H - t], [B - t, H - t], [B - t, H - D], [B, H - D], [B, H], [0, H]], [ro, ro, 0, 0, ri, ri, ri, ri, 0, 0, ro, ro])];
        return [poly([[0, 0], [B, 0], [B, t], [t, t], [t, H - t], [B, H - t], [B, H], [0, H]], [ro, 0, 0, ri, ri, 0, 0, ro])];
      } },
    { key: 'L', name: 'Angular', sub: 'L alas iguales o desiguales', typical: 'L 50 × 50 × 5',
      params: [['b', 'Ala horizontal b', 50], ['h', 'Ala vertical h', 50], ['t', 'Espesor t', 5], ['r1', 'Radio de acuerdo r₁', 7], ['r2', 'Radio de la punta r₂', 3.5]],
      note: 'Como en las tablas de angulares laminados (EN 10056): r₁ en el rincón y r₂ en las puntas de las alas.',
      build(p) {
        const { b, h, t, r1, r2 } = p;
        const e = [pos(b, 'b'), pos(h, 'h'), pos(t, 't'), nonneg(r1, 'r₁'), nonneg(r2, 'r₂')].find(Boolean); if (e) return { err: e };
        if (t >= b || t >= h) return { err: 'El espesor t tiene que ser menor que las alas.' };
        return [poly([[0, 0], [b, 0], [b, t], [t, t], [t, h], [0, h]], [0, 0, r2, r1, r2, 0])];
      } },
    { key: 'Trect', name: 'Tubo rectangular', sub: 'cuadrado o rectangular', typical: '100 × 100 × 5',
      params: [['B', 'Ancho B', 100], ['H', 'Alto H', 100], ['t', 'Espesor t', 5], ['ro', 'Radio exterior', 10], ['ri', 'Radio interior', 5]],
      note: 'Conformado en frío (EN 10219): radio exterior 2t e interior t (hasta t = 6 mm). Laminado en caliente (EN 10210): 1,5t y t.',
      build(p) {
        const { B, H, t, ro, ri } = p;
        const e = [pos(B, 'B'), pos(H, 'H'), pos(t, 't'), nonneg(ro, 'El radio exterior'), nonneg(ri, 'El radio interior')].find(Boolean); if (e) return { err: e };
        if (2 * t >= Math.min(B, H)) return { err: 'El espesor t es demasiado grande: no queda hueco.' };
        const rr = (x, y, w, hh, r) => [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]];
        return [poly(rr(0, 0, B, H), [ro, ro, ro, ro]), poly(rr(t, t, B - 2 * t, H - 2 * t), [ri, ri, ri, ri], true)];
      } },
    { key: 'Tcirc', name: 'Tubo circular', sub: 'caño', typical: 'Ø 114,3 × 5',
      params: [['D', 'Diámetro exterior D', 114.3], ['t', 'Espesor t', 5]],
      note: 'Para una barra maciza usá el círculo (CI).',
      build(p) {
        const { D, t } = p;
        const e = [pos(D, 'D'), pos(t, 't')].find(Boolean); if (e) return { err: e };
        if (2 * t >= D) return { err: 'El espesor t es demasiado grande: no queda hueco.' };
        return [{ kind: 'circ', cx: D / 2, cy: D / 2, r: D / 2 }, { kind: 'circ', cx: D / 2, cy: D / 2, r: D / 2 - t, hole: true }];
      } },
  ];
  const byKey = k => FAM.find(f => f.key === k);

  // Contornos de la plantilla: vals en la unidad que sea (todas iguales); mm = factor a milímetros
  // (solo para la regla de los UPN). Gira 90° antihorario y/o espeja (x → −x); la esquina inferior
  // izquierda del rectángulo que la envuelve queda en (x0, y0).
  function build(key, vals, opt) {
    const f = byKey(key); if (!f) return { err: 'No existe esa plantilla.' };
    const o = opt || {}, p = {};
    f.params.forEach(([k]) => { const v = vals[k]; p[k] = v === '' || v == null ? (k === 's' && key === 'Upn' ? null : NaN) : +v; });
    const missing = f.params.find(([k]) => !(k === 's' && key === 'Upn') && !isFinite(p[k]));
    if (missing) return { err: `Falta ${missing[1].toLowerCase()}.` };
    const hmm = key === 'Upn' && o.mm ? p.h * o.mm : null;
    const cs = f.build(p, hmm);
    if (cs.err) return cs;
    const bad = cs.find(c => c.err); if (bad) return { err: bad.err };
    // girar / espejar
    const T = (x, y) => { let X = x, Y = y; if (o.rot) { const t = X; X = -Y; Y = t; } if (o.mir) X = -X; return [X, Y]; };
    const flip = !!o.mir;
    const out = cs.map(c => {
      if (c.kind === 'circ') { const [cx, cy] = T(c.cx, c.cy); return { kind: 'circ', cx, cy, r: c.r, hole: c.hole }; }
      let pts = c.pts.map(q => { const [x, y] = T(q.x, q.y); return { x, y, a: flip ? -q.a : q.a }; });
      if (flip) {   // espejado: se recorre al revés para seguir en sentido antihorario (un arco recorrido al revés cambia de signo)
        const n = pts.length, r = [];
        for (let i = 0; i < n; i++) { const cur = pts[(n - i) % n], prev = pts[(n - i - 1 + n) % n]; r.push({ x: cur.x, y: cur.y, a: -prev.a }); }
        pts = r;
      }
      return { kind: 'poly', pts, hole: c.hole };
    });
    // a la posición pedida
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    out.forEach(c => {
      if (c.kind === 'circ') { x0 = Math.min(x0, c.cx - c.r); x1 = Math.max(x1, c.cx + c.r); y0 = Math.min(y0, c.cy - c.r); y1 = Math.max(y1, c.cy + c.r); }
      else c.pts.forEach(q => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); });
    });
    // (los arcos de acuerdo nunca salen del rectángulo de los vértices: están en esquinas interiores o entre lados del borde)
    const dx = (o.x0 || 0) - x0, dy = (o.y0 || 0) - y0;
    out.forEach(c => { if (c.kind === 'circ') { c.cx += dx; c.cy += dy; } else c.pts.forEach(q => { q.x += dx; q.y += dy; }); });
    return { contours: out, w: x1 - x0, h: y1 - y0 };
  }

  return { FAM, byKey, build, fillet, upnRule };
})();
if (typeof module !== 'undefined') module.exports = SPL;
