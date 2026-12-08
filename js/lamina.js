// ══════════════════════════════════════════════════════════════
// lamina.js — Lámina A4 para entregar (PDF claro, PNG claro u oscuro)
// Contenido:
//   · LAM.build(op)   → páginas SVG de la lámina (210 × 297 mm, 1 px = 1/96")
//     marco, título, DATOS, RESULTADOS, puntos de lectura, esquema + diagramas
//     (o tablas en Barras) y rótulo con alumnos, grupo, ID de cálculo, fecha,
//     versión y QR con el enlace del proyecto.
//   · Paleta de impresión: la figura se dibuja con data-theme="papel" (lámina
//     clara) o "noche" (PNG oscuro) sin tocar lo que está en pantalla.
//   · Exportar: PNG a 300 ppp (letras incrustadas en el SVG) y PDF vectorial
//     con jsPDF + svg2pdf.js (vendor/, MIT) y letras TTF recortadas
//     (assets/fonts/pdf/). Las bibliotecas se cargan recién al exportar a PDF.
//   · Puntos de lectura fijados (LAM.pins): hasta 4 en la hoja; con más, la
//     tabla pasa a una hoja 2. Se fijan desde Lectura en x o desde el diálogo.
//   · Diálogo "Exportar lámina" (LAM.open()).
// Letra mínima en la hoja: 2,5 mm (IRAM 4503) = 9,45 px.
// ══════════════════════════════════════════════════════════════
const LAM = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const MM = 96 / 25.4;                                   // px por mm
  const PW = 794, PH = 1123;                              // A4 a 96 ppp
  const FR = { l: 20 * MM, t: 10 * MM, r: PW - 10 * MM, b: PH - 10 * MM };
  const LW = { fina: 0.25 * MM, media: 0.5 * MM, gruesa: 0.7 * MM };
  const QBOX = 40 * MM, ROT_H = 46 * MM, PAD = 12;
  const HC_STD = 96;   // alto de cada diagrama en la lámina (px a 96 ppp ≈ 25 mm), el mismo en las dos hojas
  const FAM = { sans: 'Geist', mono: "'Geist Mono'", osi: 'osifont' };
  const r1 = v => Math.round(v * 10) / 10;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ── puntos de lectura fijados (x en m, por módulo de lectura t / f / a) ──
  const PINS = { t: [], f: [], a: [] };
  const MAXPAGE1 = 4;

  // ── módulo visible → adaptador ──
  function key() {
    if (typeof currentModule === 'undefined') return 't';
    if (currentModule === 'torsion') return 't';
    if (currentModule === 'flexion') return 'f';
    return aCurSub === 'ejes' ? 'e' : 'b';
  }
  const lectKey = k => (k === 'e' ? 'a' : k);

  // ── medir texto ──
  let _ctx = null;
  function tw(str, fam, size, italic, weight) {
    if (!_ctx) _ctx = document.createElement('canvas').getContext('2d');
    _ctx.font = `${italic ? 'italic ' : ''}${weight || 400} ${size}px ${FAM[fam] || fam}`;
    return _ctx.measureText(str).width;
  }
  async function fontsReady() {
    if (!document.fonts || !document.fonts.load) return;
    try { await Promise.all(['12px Geist', "12px 'Geist Mono'", '12px osifont', 'italic 12px Geist', '600 12px Geist'].map(f => document.fonts.load(f))); } catch (e) {}
  }

  // ── texto con <sub>, <sup>, <i>, <b> → tramos ──
  function runs(html) {
    const d = document.createElement('div');
    d.innerHTML = String(html == null ? '' : html);
    const out = [];
    (function walk(n, st) {
      n.childNodes.forEach(c => {
        if (c.nodeType === 3) { if (c.nodeValue) out.push(Object.assign({ t: c.nodeValue.replace(/\s+/g, ' ') }, st)); return; }
        if (c.nodeType !== 1) return;
        const tg = c.tagName.toLowerCase(), s2 = Object.assign({}, st);
        if (tg === 'sub') s2.sub = true; else if (tg === 'sup') s2.sup = true;
        else if (tg === 'i' || tg === 'em') s2.i = true; else if (tg === 'b' || tg === 'strong') s2.b = true;
        else if (tg === 'br') { out.push({ t: ' ' }); return; }
        walk(c, s2);
      });
    })(d, {});
    return out;
  }
  // Dibuja un texto rico: cada tramo es un <text> con su x (sirve igual en el navegador y en el PDF)
  function rich(x, y, html, o) {
    const size = o.size || 12, fam = o.fam || 'sans', fill = o.fill || '#111';
    const rs = runs(html);
    const pieces = rs.map(r => {
      const sz = (r.sub || r.sup) ? Math.max(size * 0.72, 9.5) : size;      // índices: ≥ 2,5 mm (IRAM 4503)
      const it = !!(r.i || o.italic), f = it ? 'sans' : fam;
      const wt = r.b || o.weight >= 600 ? 600 : (o.weight || 400);
      return { r, sz, it, f, wt, w: tw(r.t, f, sz, it, wt) };
    });
    const W = pieces.reduce((s, p) => s + p.w, 0) + (o.ls ? o.ls * Math.max(0, rs.reduce((s, r) => s + r.t.length, 0) - 1) : 0);
    let cx = o.anchor === 'end' ? x - W : o.anchor === 'middle' ? x - W / 2 : x;
    const out = [];
    pieces.forEach(p => {
      if (!p.r.t) return;
      const dy = p.r.sub ? size * 0.28 : p.r.sup ? -size * 0.38 : 0;
      // los espacios de los bordes no se dibujan (SVG los descarta): se avanza a mano
      const lead = /^ +/.exec(p.r.t), t = p.r.t.trim();
      const x0 = cx + (lead ? tw(lead[0], p.f, p.sz, p.it, p.wt) : 0);
      if (t) out.push(`<text x="${r1(x0)}" y="${r1(y + dy)}" font-family="${FAM[p.f]}" font-size="${r1(p.sz)}"${p.it ? ' font-style="italic"' : ''}${p.wt !== 400 ? ` font-weight="${p.wt}"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''} fill="${fill}">${esc(t)}</text>`);
      cx += p.w + (o.ls ? o.ls * p.r.t.length : 0);
    });
    return { svg: out.join(''), w: W };
  }
  const richW = (html, o) => rich(0, 0, html, o).w;
  // Corta un texto plano en renglones de ancho máximo w
  function wrap(text, fam, size, w, italic) {
    const words = String(text).split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    words.forEach(wd => {
      const t = cur ? cur + ' ' + wd : wd;
      if (!cur || tw(t, fam, size, italic) <= w) cur = t; else { lines.push(cur); cur = wd; }
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  const plain = html => { const d = document.createElement('div'); d.innerHTML = String(html || ''); return d.textContent.replace(/\s+/g, ' ').trim(); };

  // ── colores: paleta de la hoja y traducción de los colores ya resueltos de los diagramas ──
  const TOKENS = ['bg', 'bg2', 'bg3', 'bg4', 'txt', 'txt2', 'txt3', 'txt4', 'acc', 'red', 'blue', 'green', 'purple', 'teal', 'orange', 'cold', 'beam', 'beamfill', 'beamfill2', 'cyl1', 'cyl2', 'cyl3', 'cyl4', 'cylcap'];
  function readPalette(mode) {
    const root = document.documentElement, prev = root.dataset.theme;
    root.dataset.theme = mode;
    const cs = getComputedStyle(root), o = {};
    TOKENS.forEach(t => { o[t] = cs.getPropertyValue('--' + t).trim(); o[t + '-rgb'] = cs.getPropertyValue('--' + t + '-rgb').trim(); });
    root.dataset.theme = prev;
    return o;
  }
  // Los diagramas guardan el color del tema con que se calcularon: se cambian por los del destino
  function colorMap(from, to) {
    const hex = [], rgb = [], seen = new Set();
    TOKENS.forEach(t => {
      const a = (from[t] || '').toLowerCase(), b = (to[t] || '').toLowerCase();
      if (a && b && a !== b && !seen.has(a)) { seen.add(a); hex.push([a, b]); }
      const ra = (from[t + '-rgb'] || '').replace(/\s/g, ''), rb = (to[t + '-rgb'] || '').replace(/\s/g, '');
      if (ra && rb && ra !== rb && !seen.has(ra)) { seen.add(ra); rgb.push([ra, rb]); }
    });
    return s => {
      s = s.replace(/#[0-9a-fA-F]{6}\b/g, m => { const f = hex.find(p => p[0] === m.toLowerCase()); return f ? f[1] : m; });
      return s.replace(/rgba\((\d+),\s*(\d+),\s*(\d+),/g, (m, r, g, b) => { const f = rgb.find(p => p[0] === `${r},${g},${b}`); return f ? `rgba(${f[1]},` : m; });
    };
  }
  // Ejecuta fn con la paleta del destino (sin redibujar la pantalla: todo pasa en el mismo instante)
  function withPalette(mode, fn) {
    const root = document.documentElement, prev = root.dataset.theme;
    root.dataset.theme = mode;
    try { if (typeof TH !== 'undefined') TH.usePalette(mode); return fn(); }
    finally { root.dataset.theme = prev; if (typeof TH !== 'undefined') TH.usePalette(prev); }
  }

  // ── SVG anidado: el contenido de otro <svg> con ids propios, ubicado y escalado ──
  let _nid = 0;
  function nest(svgStr, x, y, w) {
    const m = /<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(String(svgStr).trim());
    if (!m) return { svg: '', h: 0 };
    const vb = (/viewBox="([^"]+)"/.exec(m[1]) || [])[1];
    const v = vb ? vb.trim().split(/[\s,]+/).map(Number) : [0, 0, +((/width="([\d.]+)"/.exec(m[1]) || [])[1] || w), +((/height="([\d.]+)"/.exec(m[1]) || [])[1] || 100)];
    const k = w / (v[2] || w), ff = (/font-family="([^"]+)"/.exec(m[1]) || [])[1];
    const pre = 'n' + (++_nid) + '_';
    let body = m[2].replace(/\bid="([^"]+)"/g, (a, id) => `id="${pre}${id}"`).replace(/url\(#([^)]+)\)/g, (a, id) => `url(#${pre}${id})`).replace(/href="#([^"]+)"/g, (a, id) => `href="#${pre}${id}"`);
    return { svg: `<g transform="translate(${r1(x - v[0] * k)},${r1(y - v[1] * k)}) scale(${+k.toFixed(5)})"${ff ? ` font-family="${ff}"` : ''}>${body}</g>`, h: v[3] * k };
  }

  // ── ID de cálculo: hash de los datos de entrada + versión ──
  function idCalc(data, ver) {
    const s = JSON.stringify(data) + '|' + ver;
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    let h2 = 0x9747b28c;
    for (let i = s.length - 1; i >= 0; i--) { h2 ^= s.charCodeAt(i); h2 = Math.imul(h2, 0x5bd1e995) >>> 0; }
    const hx = ((h ^ (h2 >>> 7)) >>> 0).toString(16).toUpperCase().padStart(8, '0');
    return hx.slice(0, 4) + '-' + hx.slice(4);
  }
  const version = () => { const v = document.querySelector('.logo .ver'); return v ? v.textContent.trim() : ''; };
  const today = () => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };

  // ── QR del enlace del proyecto ──
  // En una copia local (archivo, localhost, 127.x, red de la casa) el QR no abriría en otro
  // aparato: se usa el sitio publicado, que lee el mismo formato de enlace.
  const PUBLIC = 'https://mm1fem.netlify.app/';
  function isLocal() {
    const h = location.hostname;
    return location.protocol === 'file:' || !h || h === 'localhost' || h === '::1' || h === '[::1]' || /\.local$/.test(h) ||
      /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
  }
  async function shareURL(ad) {
    const u = await buildShareLink(ad.shareMod, ad.data());
    return isLocal() ? u.replace(/^.*?#/, PUBLIC + '#') : u;
  }
  function qrSVG(url, x, y, box, C) {
    if (typeof qrcode !== 'function' || !url) return { svg: '', ok: false };
    let q;
    try { q = qrcode(0, 'M'); q.addData(url, 'Byte'); q.make(); } catch (e) { return { svg: '', ok: false, err: 'enlace demasiado largo para el QR' }; }
    const n = q.getModuleCount(), N = n + 8;                 // margen de 4 módulos
    const side = Math.min(0.42 * N * MM, box);               // módulo de 0,42 mm si entra
    if (side / N < 0.3 * MM) return { svg: '', ok: false, err: 'enlace demasiado largo para el QR' };
    const k = side / N, ox = x + (box - side) / 2, oy = y;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4},${r + 4}h1v1h-1z`;
    return { svg: `<rect x="${r1(ox)}" y="${r1(oy)}" width="${r1(side)}" height="${r1(side)}" fill="#FFFFFF"/><g transform="translate(${r1(ox)},${r1(oy)}) scale(${+k.toFixed(5)})"><path d="${d}" fill="#111111"/></g>`, ok: true, side, n: N, mod: k / MM };
  }

  // ── adaptadores por módulo ──
  const SUP_T = { emp: 'empotrado', libre: 'libre', res: 'resorte de giro' };
  function chartsFrom(hostSel, list, show) {
    return list.map(([k, id]) => {
      const card = document.querySelector(`${hostSel} .cc[data-k="${k}"]`);
      if (!card) return null;
      if (card.style.display === 'none') return null;                 // p. ej. N(x) en Flexión sin carga axial
      const ct = card.querySelector('.ct'), syms = ct ? ct.querySelectorAll('.sym') : [];
      let name = '';
      if (ct) for (const n of ct.childNodes) { if (n.nodeType === 3) name += n.nodeValue; else if (n.classList && n.classList.contains('sym')) break; }
      const sym = syms[0] ? syms[0].textContent.replace(/\(x\)/, '').trim() : k;
      const unit = syms.length > 1 ? syms[syms.length - 1].textContent.trim() : '';
      const dot = ct && ct.querySelector('.dot'), col = dot ? (/var\(--([a-z]+)\)/.exec(dot.getAttribute('style') || '') || [])[1] : 'txt';
      return { k, id, title: (name.trim().toUpperCase() + ' ' + sym).replace(/\s+/g, ' '), name: name.trim(), sym, unit, col: col || 'txt', on: !!show[k] };
    }).filter(Boolean);
  }
  function maxvRows(id) {
    const host = document.getElementById(id); if (!host) return { rows: [], eq: [] };
    const rows = [...host.querySelectorAll('table.maxv tr')].map(tr => {
      const th = tr.querySelector('th'), tds = tr.querySelectorAll('td');
      return [th ? th.innerHTML : '', tds[0] ? tds[0].textContent.trim() : '', tds[1] ? tds[1].textContent.trim() : ''];
    });
    const eq = [...host.querySelectorAll('.eqline > span')].map(s => s.innerHTML);
    return { rows, eq };
  }
  const AD = {
    t: {
      name: 'Torsión', shareMod: 'torsion', lect: 't',
      solved: () => !!(typeof lastSolveData !== 'undefined' && lastSolveData),
      data: () => tGetProjectData(),
      head: () => 'TORSIÓN · DIAGRAMAS',
      rot: () => {
        const k = tSupportKinds(iBC());
        const t = k.A === 'emp' && k.B === 'emp' ? 'EJE BIEMPOTRADO' : (k.A === 'libre' || k.B === 'libre') ? (k.A === 'res' || k.B === 'res' ? 'EJE CON RESORTE DE GIRO' : 'EJE EMPOTRADO-LIBRE') : 'EJE CON RESORTES DE GIRO';
        return 'TORSIÓN · ' + t;
      },
      datos: () => {
        const u = currentUnits, mm = v => fmtX(v * 1000), rows = [{ h: 'EJE' }];
        segs.forEach((s, i) => {
          const st = tGetSecType(s);
          const sec = st === 'maciza' ? `Ø ${mm(s.d)} mm` : st === 'variable' ? `Ø ${mm(s.d)} → ${mm(s.d2)} mm` : st === 'hueca' ? `Ø ${mm(s.d)}/${mm(s.di)} mm`
            : st === 'huevaVar' ? `Ø ${mm(s.d)}/${mm(s.di)} → ${mm(s.d2)}/${mm(s.di2 != null ? s.di2 : s.di)} mm` : `Ø ${mm(s.d)} · núcleo Ø ${mm(s.di)} mm`;
          rows.push({ s: 'S' + (i + 1), v: `${sec} · ${fmtX(s.xa)} → ${fmtX(s.xb)} m`, n: s.composite ? `G ${fmtX(+s.G)} / ${fmtX(+s.G2)} ${u.unitG}` : `G ${fmtX(+s.G)} ${u.unitG}` });
        });
        const k = tSupportKinds(iBC());
        // k tal como se escribió, pero con coma decimal y miles separados (6 cifras: no se redondea lo tipeado)
        const kTxt = raw => { const v = parseSci(String(raw).replace(',', '.')); if (!isFinite(v)) return esc(String(raw)); const t = fmtSI(v, 6); return /,/.test(t) && !/·10/.test(t) ? t.replace(/0+$/, '').replace(/,$/, '') : t; };
        rows.push({ h: 'EXTREMOS' });
        [['A', k.A, 'iKA', '0'], ['B', k.B, 'iKB', fmtX(iL())]].forEach(([n, kd, id, x]) => {
          const el = document.getElementById(id);
          rows.push({ s: n, v: SUP_T[kd] + (kd === 'res' && el ? ` · k = ${kTxt(el.value)} ${u.unitSpringK || ''}` : ''), n: `x = ${x} m` });
        });
        rows.push({ h: 'CARGAS' });
        if (!loads.length) rows.push({ s: '—', v: 'sin cargas', n: '' });
        loads.forEach(l => { const { det, at } = tLoadSummary(l); rows.push({ s: (T_LOAD_INFO[l.tipo] || {}).tag || 'T', v: l.tipo === 'pol' ? `${esc(l.expr || '')} ${det}` : det, n: at }); });
        return rows;
      },
      res: () => maxvRows('tTMaxV'),
      nota: 'Convención: <i>T</i> y <i>t</i> (+) con el vector según +x (regla de la mano derecha); <i>τ</i> en el radio exterior, con el signo de <i>T</i>.',
      charts: () => chartsFrom('#tCharts', [['T', 'cT'], ['phi', 'cPhi'], ['tau', 'cTau'], ['q', 'cQ'], ['GJ', 'cGJ']], tShow),
      pad: () => tChartPad,   // los márgenes con que se armaron los diagramas (dependen de los apoyos)
      scheme: (W, span) => { let o = null; for (const ex of [0, 22, 44]) { o = tSchemeSVG(W, null, span, ex); if (!tSchemeOverlaps) break; } return o && o.svg; },
    },
    f: {
      name: 'Flexión', shareMod: 'flexion', lect: 'f',
      solved: () => !!(typeof fLastSolveData !== 'undefined' && fLastSolveData),
      data: () => fGetProjectData(),
      head: () => 'FLEXIÓN · DIAGRAMAS DE ESFUERZOS',
      rot: () => { let g = null; try { g = fEstado(); } catch (e) {} const t = g && g.txt || '';
        return 'FLEXIÓN · ' + (/^Isost/.test(t) ? 'VIGA ISOSTÁTICA' : /^Hiperest/.test(t) ? 'VIGA HIPERESTÁTICA' : 'VIGA'); },
      datos: () => {
        const sp = v => fmtX(fSpanFromSI(+v || 0)), U = fUnitSpan, rows = [{ h: 'VIGA' }];
        const NAME = { rect: 'rectangular', circ: 'circular', rectH: 'rectangular hueca', circH: 'tubo', Isym: 'doble T', Tsec: 'T', Tinv: 'T invertida', composite: 'compuesta', drawn: 'dibujada' };
        rows.push({ s: 'L', v: `${sp(fGetL())} ${U}`, n: '' });
        fSegs.forEach((s, i) => {
          let I = NaN; try { I = fSecProps(s).Ix; } catch (e) {}
          const pf = s.secType === 'drawn' && s.tpl, tr = s.secType === 'composite' || (s.secType === 'drawn' && !pf), Er = tr ? fERef(s) : +s.E || 0;
          if (BM.on(s)) { const pp = BM.pure(s, 1), pn = BM.pure(s, -1);   // E distinto a tracción y a compresión
            rows.push({ s: 'S' + (i + 1), v: `${NAME[s.secType] || s.secType} · ${sp(s.xa)} → ${sp(s.xb)} ${U}`, n: `E<sub>t</sub> ${fmtX(fEFromSI(+s.E))} · E<sub>c</sub> ${fmtX(fEFromSI(+s.Ec))} ${fELabel()} · E·I ${fmtSI(fForceFromSI(pp.EI))} (M+) / ${fmtSI(fForceFromSI(pn.EI))} (M−) ${fForceLabel()}·m²` }); return; }
          rows.push({ s: 'S' + (i + 1), v: `${pf ? 'perfil ' + fTplDesc(s) : NAME[s.secType] || s.secType} · ${sp(s.xa)} → ${sp(s.xb)} ${U}`, n: `E${tr ? ' ref.' : ''} ${fmtX(fEFromSI(Er))} ${fELabel()}` + (isFinite(I) ? ` · I${tr ? '*' : ''} ${fmtSI(I * 1e8)} cm⁴` : '') });
        });
        rows.push({ h: 'APOYOS' });
        const names = fSupportNames(), KIND = { emp: 'empotramiento', guia: 'guía', art: 'articulado', mov: 'móvil', resV: 'apoyo elástico', libre: 'libre' };
        [...fSupports].sort((a, b) => (+a.x) - (+b.x)).forEach(s => {
          const kd = fSupportKind(s);
          rows.push({ s: names.get(s.id), v: s.ten ? (s.ten.up === false ? 'puntal' : 'tensor') + ` (E·A/L${(+s.deltaV || 0) ? ', δ₀ ' + fmtSI(fDeltaVFromSI(-(+s.deltaV) * (s.ten.up === false ? -1 : 1))) + ' ' + fDeltaVLabel() : ''})` : s.gap && kd.springV ? `resorte con holgura ${fmtSI(fDeltaVFromSI(+s.gap.d || 0))} ${fDeltaVLabel()}` : KIND[kd.base] || kd.base, n: `x = ${sp(s.x)} ${U}` + (kd.springV ? ` · k ${fmtSI(fSpringKVFromSI(+s.kV))} ${fForceLabel()}/m` : '') + (kd.springT ? ` · k_θ ${fmtSI(fSpringKTFromSI(+s.kTheta))} ${fMomentLabel()}/rad` : '') });
        });
        rows.push({ h: 'CARGAS' });
        if (!fLoads.length) rows.push({ s: '—', v: 'sin cargas', n: '' });
        fLoads.forEach(l => { const { det, at } = fLoadSummary(l); rows.push({ s: (F_LOAD_INFO[l.tipo] || {}).tag || 'P', v: det, n: at }); });
        return rows;
      },
      secs: () => fSegs.map((s, i) => ({ s, i })).filter(q => q.s.secType === 'drawn').map(q => ({ label: 'S' + (q.i + 1), cons: q.s.contours || [], a: fDrawnAnalysis(q.s) })).filter(q => q.a && q.a.ok),
      res: () => maxvRows('fTMaxV'),
      nota: 'Convención: <i>V</i> (+) sube en la cara izquierda; <i>M</i> (+) tracciona abajo y se dibuja hacia abajo; <i>θ</i> (+) antihorario; <i>v</i> (+) hacia arriba.',
      charts: () => chartsFrom('#fCharts', [['V', 'fcV2'], ['M', 'fcM'], ['th', 'fcTheta'], ['v', 'fcV'], ['q', 'fcQ'], ['N', 'fcN'], ['tau', 'fcTau'], ['sig', 'fcSig']], fShow),
      pad: () => fChartPad,   // los del último cálculo (más margen con una axial en el extremo derecho)
      scheme: (W, span) => { const o = fSchemeSVG(W, null, span, true); return o && o.svg; },   // sin la malla
    },
    e: {
      name: 'Axial · Ejes', shareMod: 'axial', lect: 'a',
      solved: () => !!(typeof eLastSolveData !== 'undefined' && eLastSolveData),
      data: () => { const d = aGetProjectData(); d.sub = 'ejes'; d.barras = { nodes: [], bars: [], supports: [], loads: [], bNid: 0, bBid: 0, bSpid: 0, bLid2: 0 }; return d; },
      head: () => 'AXIAL · EJES',
      rot: () => { const k = eKinds(eIBC()); const both = k.A !== 'libre' && k.B !== 'libre';
        return 'AXIAL · ' + (both ? (k.A === 'emp' && k.B === 'emp' ? 'BARRA BIEMPOTRADA' : 'BARRA CON RESORTE') : 'BARRA EMPOTRADA-LIBRE'); },
      datos: () => {
        const Lu = aUnitLen, lf = v => fmtX(aLfromSI(+v || 0)), rows = [{ h: 'PIEZA' }];
        eSegs.forEach((s, i) => {
          const st = s.secType || 'circ', mm = v => fmtX(+v * 1000);
          const sec = st === 'circ' ? `Ø ${mm(s.d)}${s.variable && s.d2 != null ? ' → ' + mm(s.d2) : ''} mm` : st === 'circH' ? `Ø ${mm(s.d)}/${mm(s.di)} mm` : st === 'compCirc' ? `Ø ${mm(s.d)} · núcleo ${mm(s.di)} mm`
            : st === 'compRect' ? `${mm(s.b)}×${mm(s.h)} · núcleo ${mm(s.bI)}×${mm(s.hI)} mm` : `${mm(s.b)}×${mm(s.h)}${st === 'rectH' ? ' · e ' + mm(s.t) : ''} mm`;
          rows.push({ s: 'S' + (i + 1), v: `${sec} · ${lf(s.xa)} → ${lf(s.xb)} ${Lu}`, n: `E ${fmtX(aEfromSI(+s.E || 0))} ${aELbl()}` });
        });
        const k = eKinds(eIBC()), KN = { emp: 'empotrado', libre: 'libre', res: 'resorte' };
        rows.push({ h: 'EXTREMOS' });
        [['A', k.A, 0], ['B', k.B, eGetL()]].forEach(([n, kd, x]) => rows.push({ s: n, v: KN[kd], n: `x = ${lf(x)} ${Lu}` }));
        rows.push({ h: 'CARGAS' });
        if (!eLoads.length) rows.push({ s: '—', v: 'sin cargas', n: '' });
        eLoads.forEach(l => { const { det, at } = eLoadSummary(l); rows.push({ s: (E_LOAD_INFO[l.tipo || 'pun'] || {}).tag || 'P', v: det, n: at }); });
        return rows;
      },
      res: () => maxvRows('eTMaxV'),
      nota: 'Convención: <i>N</i> y <i>σ</i> (+) tracción; <i>u</i> (+) según +x (de A hacia B).',
      charts: () => chartsFrom('#eCharts', [['N', 'ecN'], ['u', 'ecU'], ['sig', 'ecSig'], ['eps', 'ecEps']], eShow),
      pad: () => [E_PAD_L, E_PAD_R],
      scheme: (W, span) => { let o = null; for (const ex of [0, 22, 44]) { o = eSchemeSVG(W, null, span, ex, true); if (!eSchemeOverlaps) break; } return o && o.svg; },
    },
    b: {
      name: 'Axial · Barras', shareMod: 'axial', lect: null,
      solved: () => !!(typeof bFresh === 'function' && bFresh()),
      data: () => { const d = aGetProjectData(); d.sub = 'barras'; d.ejes = { segs: [], loads: [], eSid: 0, eLid: 0, bc: d.ejes ? d.ejes.bc : 'FC', gaps: [], gapA: 0, gapB: 0, springs: [], ifType: [] }; return d; },
      head: () => 'AXIAL · RETICULADO',
      rot: () => { const G = bGrado(); return 'AXIAL · RETICULADO ' + (G.g > 0 ? 'HIPERESTÁTICO' : 'ISOSTÁTICO'); },
      datos: () => {
        const rows = [{ h: 'RETICULADO' }], G = bGrado();
        rows.push({ s: 'n · b', v: `${G.n} nudos · ${G.b} barras`, n: G.g > 0 ? `grado ${G.g}` : 'isostático' });
        const Es = [...new Set(bBars.map(b => fmtX(aEfromSI(b.E))))];
        rows.push({ s: 'E', v: Es.length === 1 ? `${Es[0]} ${aELbl()}` : 'según la barra', n: Es.length === 1 ? 'todas las barras' : 'ver tabla' });
        const dl = bBars.map((b, i) => b.delta ? `${i + 1}: ${fmtSI(aLfromSI(b.delta))}` : '').filter(Boolean);
        if (dl.length) rows.push({ s: 'ΔL', v: dl.join(' · ') + ' ' + aUnitLen, n: 'montaje' });
        const tl = bDTGroups();
        if (tl) { const al = [...new Set(bBars.filter(b => bDT(b)).map(b => fmtSI(bAlpha(b) * 1e6, 4)))];
          rows.push({ s: 'ΔT', v: tl.replace(/^ΔT =? ?/, ''), n: 'α = ' + (al.length === 1 ? al[0] + '·10⁻⁶/°C' : 'según la barra') }); }
        rows.push({ h: 'APOYOS' });
        const TY = { pin: 'articulado', rollerH: 'móvil ↔ (v = 0)', rollerV: 'móvil ↕ (u = 0)' };
        bSupports.forEach(sp => { const i = bNodes.findIndex(n => n.id === sp.nodeId); if (i >= 0) rows.push({ s: bNodeName(i), v: TY[sp.type], n: `(${fmtX(aLfromSI(bNodes[i].x))} ; ${fmtX(aLfromSI(bNodes[i].y))}) ${aUnitLen}` }); });
        rows.push({ h: 'CARGAS' });
        if (!bLoads.length) rows.push({ s: '—', v: 'sin cargas en nudos', n: '' });
        bLoads.forEach(l => { const i = bNodes.findIndex(n => n.id === l.nodeId); rows.push({ s: i >= 0 ? bNodeName(i) : '?', v: `F<sub>x</sub> ${fmtSI(aFfromSI(l.Fx || 0))} · F<sub>y</sub> ${fmtSI(aFfromSI(l.Fy || 0))} ${aUnitForce}`, n: '' }); });
        return rows;
      },
      res: () => {
        const rows = [...document.querySelectorAll('#bMrow .rs')].map(r => [r.querySelector('.rs-l').innerHTML, r.querySelector('.rs-v').textContent.replace(/\s+/g, ' ').trim(), r.querySelector('.rs-n').textContent.trim()]);
        const eq = [...document.querySelectorAll('#bNodeTable .eqline > span')].map(s => s.innerHTML);
        return { rows, eq };
      },
      nota: 'Convención: <i>N</i> (+) tracción; <i>u</i> y <i>R</i><sub>x</sub> (+) hacia la derecha, <i>v</i> y <i>R</i><sub>y</sub> (+) hacia arriba. Ancho de barra ∝ |<i>N</i>|.',
      charts: () => [],
      tables: () => ['bBarTable', 'bNodeTable'].map((id, j) => {
        const t = document.querySelector('#' + id + ' table.dtab'); if (!t) return null;
        const head = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
        const rows = [...t.querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => ({ html: td.innerHTML, cls: td.className })));
        return { title: j ? 'NUDOS · DESPLAZAMIENTOS Y REACCIONES' : 'ESFUERZOS EN BARRAS', head, rows };
      }).filter(Boolean),
      scheme: (W) => { let o = null; for (const [ex, lv] of [[0, 0], [24, 0], [48, 0], [24, 1]]) { o = bSchemeSVG(W, ex, lv); if (!bSchemeOverlaps) break; } return o && o.svg; },
    },
  };
  const ad = k => AD[k || key()];

  // ── valores de los diagramas en una x (para los puntos de lectura) ──
  function seriesAt(chs, x) {
    return chs.map(c => {
      const ch = DGChart.getChart(c.id), dd = ch ? ch.data.datasets[0].data : null;
      let y = dd ? lectValueAt(dd, x) : NaN;
      if (dd && isFinite(y)) { const mx = Math.max(...dd.map(q => Math.abs(+q.y))); if (Math.abs(y) <= mx * 1e-6) y = 0; }
      return y;
    });
  }

  // ══════════════ ARMADO DE LAS PÁGINAS ══════════════
  // Logo del encabezado (<svg class="logo-mark">, glifos ya convertidos a trazos) con los colores
  // de la hoja: var(--txt) → tinta, var(--txt3) → tinta suave
  function logoMarkup(C) {
    const el = document.querySelector('.logo-mark'); if (!el) return '';
    return el.innerHTML.replace(/<title>[\s\S]*?<\/title>/, '')
      .replace(/var\(--txt3\)/g, C.ink3).replace(/var\(--txt\)/g, C.ink);
  }
  // op: { file:'pdf'|'pdfd'|'png'|'pngd', names:[], group, title, charts:{k:bool}, scheme:bool, pins:[x…], url, qrErr }
  function build(op) {
    const k = op.k || key(), A = ad(k), mode = (op.file === 'pngd' || op.file === 'pdfd') ? 'noche' : 'papel';
    const cur = document.documentElement.dataset.theme || 'noche';
    const palFrom = readPalette(cur), palTo = readPalette(mode), recolor = colorMap(palFrom, palTo);
    const C = { bg: palTo.bg2 || '#FFFFFF', ink: palTo.txt, ink2: palTo.txt2, ink3: palTo.txt3, rule: mode === 'papel' ? '#9A9A9A' : palTo.txt4, rule2: mode === 'papel' ? '#D9D9D9' : 'rgba(' + palTo['txt-rgb'] + ',0.16)', acc: palTo.acc };
    const ver = version(), id = idCalc(A.data(), ver);
    const W = FR.r - FR.l, X0 = FR.l + PAD, XW = W - 2 * PAD;
    const chs = A.charts().filter(c => op.charts ? op.charts[c.k] : c.on);
    const lk = A.lect, L = lk && LECT[lk] ? LECT[lk].cfg.L() : 0;
    const pins = (op.pins || []).filter(x => isFinite(x) && x >= -1e-12 && x <= L + 1e-12);
    const fxx = lk && LECT[lk] && LECT[lk].cfg.fmtX ? LECT[lk].cfg.fmtX : fmtX, ux = lk && LECT[lk] && LECT[lk].cfg.unitX ? LECT[lk].cfg.unitX() : 'm';

    // ---------- piezas comunes ----------
    const frame = () => `<rect x="0" y="0" width="${PW}" height="${PH}" fill="${C.bg}"/>` +
      `<rect x="${r1(FR.l)}" y="${r1(FR.t)}" width="${r1(W)}" height="${r1(FR.b - FR.t)}" fill="none" stroke="${C.ink}" stroke-width="${r1(LW.gruesa)}"/>`;
    const hline = (x1, x2, y, w, c) => `<line x1="${r1(x1)}" y1="${r1(y)}" x2="${r1(x2)}" y2="${r1(y)}" stroke="${c || C.ink}" stroke-width="${+(w || LW.fina).toFixed(2)}"/>`;
    const vline = (x, y1, y2, w, c) => `<line x1="${r1(x)}" y1="${r1(y1)}" x2="${r1(x)}" y2="${r1(y2)}" stroke="${c || C.ink}" stroke-width="${+(w || LW.fina).toFixed(2)}"/>`;
    const T = (x, y, html, o) => rich(x, y, html, Object.assign({ fill: C.ink }, o)).svg;
    function header(pg, npg, sub) {
      const y = FR.t + PAD + 16;
      return T(X0, y, A.head() + (sub ? ' · ' + sub : ''), { fam: 'osi', size: 18.9 }) + T(FR.r - PAD, y, `HOJA ${pg} / ${npg}`, { fam: 'osi', size: 13, anchor: 'end' }) +
        hline(X0, FR.r - PAD, y + 7, LW.fina);
    }
    // Rótulo: título, MM1 LIBRE, alumnos, grupo, ID, fecha, versión y QR
    function rotulo() {
      const y0 = FR.b - ROT_H, xq = FR.r - QBOX, xm = FR.l, wm = xq - xm, o = [];
      o.push(hline(FR.l, FR.r, y0, LW.gruesa), vline(xq, y0, FR.b, LW.fina));
      const r1h = 30, r3h = 38, y1 = y0 + r1h, y3 = FR.b - r3h;
      o.push(hline(xm, xq, y1), hline(xm, xq, y3));
      // fila 1: título del rótulo + marca
      // logo de la app (el del encabezado: MM1 Libre sobre la viga), alto 24 px a la derecha
      const LG = logoMarkup(C), lgH = 24, lgS = lgH / 112, lgW = 420 * lgS, bw = lgW + 16;
      let tt = (op.title || '').trim() || A.rot(), fs = 18.9;
      while (fs > 12 && tw(tt.toUpperCase(), 'osi', fs) > wm - bw - 24) fs -= 0.5;
      o.push(T(xm + 8, y0 + 22, tt.toUpperCase(), { fam: 'osi', size: fs }));
      if (LG) o.push(`<g transform="translate(${r1(xq - 8 - lgW - 20 * lgS)},${r1(y0 + (r1h - lgH) / 2 - 14 * lgS)}) scale(${+lgS.toFixed(5)})">${LG}</g>`);
      else o.push(T(xq - 8, y0 + 20, 'MM1 LIBRE', { fam: 'osi', size: 13, anchor: 'end' }));
      // fila 2: alumnos | grupo
      const names = (op.names || []).map(s => s.trim()).filter(Boolean), grp = (op.group || '').trim();
      const wg = grp ? wm * 0.24 : 0, wa = wm - wg;
      if (grp) o.push(vline(xm + wa, y1, y3));
      const lab = (x, y, t) => T(x, y, t, { fam: 'osi', size: 11.5, fill: C.ink3, ls: 0.4 });
      o.push(lab(xm + 8, y1 + 15, names.length > 1 ? 'ALUMNOS' : 'ALUMNO'));
      const cols = names.length > 3 ? 2 : names.length > 1 && wa > 300 ? 2 : 1, cw = (wa - 16) / cols;
      const lh = names.length > 4 ? 14 : 16, fsN = names.length > 4 ? 11.5 : 13;
      names.slice(0, 8).forEach((nm, i) => {
        let t = nm; while (t.length > 3 && tw(t, 'sans', fsN) > cw - 10) t = t.slice(0, -2) + '…';
        o.push(T(xm + 8 + (i % cols) * cw, y1 + 33 + Math.floor(i / cols) * lh, esc(t), { size: fsN }));
      });
      if (!names.length) o.push(T(xm + 8, y1 + 33, '—', { size: 13, fill: C.ink3 }));
      if (grp) { o.push(lab(xm + wa + 8, y1 + 15, 'GRUPO')); o.push(T(xm + wa + 8, y1 + 33, esc(grp), { fam: 'mono', size: 13 })); }
      // fila 3: ID | fecha | versión
      const c1 = wm * 0.5, c2 = wm * 0.25;
      o.push(vline(xm + c1, y3, FR.b), vline(xm + c1 + c2, y3, FR.b));
      [[xm, 'ID DE CÁLCULO', id], [xm + c1, 'FECHA', today()], [xm + c1 + c2, 'VERSIÓN', ver]].forEach(([x, l, v]) => { o.push(lab(x + 8, y3 + 14, l)); o.push(T(x + 8, y3 + 31, esc(v), { fam: 'mono', size: 13 })); });
      // QR
      const q = op.url ? qrSVG(op.url, xq + 2 * MM, y0 + 2 * MM, QBOX - 4 * MM, C) : { ok: false };
      if (q.ok) {
        o.push(q.svg);
        o.push(T(xq + QBOX / 2, y0 + 2 * MM + q.side + 13, 'escaneá para abrir', { fam: 'sans', size: 10, anchor: 'middle', fill: C.ink3 }));
        o.push(T(xq + QBOX / 2, y0 + 2 * MM + q.side + 25, 'este cálculo', { fam: 'sans', size: 10, anchor: 'middle', fill: C.ink3 }));
      } else {
        wrap(op.qrErr || q.err || 'sin enlace', 'sans', 10.5, QBOX - 16).forEach((ln, i) => o.push(T(xq + QBOX / 2, y0 + 60 + i * 14, esc(ln), { size: 10.5, anchor: 'middle', fill: C.ink3 })));
      }
      return { svg: o.join(''), top: y0, qr: q };
    }

    // ---------- DATOS y RESULTADOS ----------
    function blockDatos(x, y, w, rows) {
      const o = [], lh = 14.5;
      o.push(T(x, y + 11, 'DATOS', { fam: 'osi', size: 13, ls: 0.4 }));
      let cy = y + 16;
      const ws = Math.min(46, Math.max(22, ...rows.filter(r => !r.h).map(r => richW(r.s, { fam: 'sans', size: 12, italic: true })))) + 8;
      const wv = Math.min(w * 0.62, Math.max(60, ...rows.filter(r => !r.h).map(r => richW(r.v, { fam: 'mono', size: 11.5 })))) + 10;
      rows.forEach(r => {
        if (r.h) { cy += 6; o.push(T(x, cy + 10, r.h, { fam: 'osi', size: 11.5, fill: C.ink3, ls: 0.4 })); cy += 14; return; }
        // valor: si no entra, se corta en renglones
        const vls = richW(r.v, { fam: 'mono', size: 11.5 }) > w - ws - 4 ? wrap(plain(r.v), 'mono', 11.5, w - ws - 4) : [r.v];
        const vW = richW(vls[0], { fam: 'mono', size: 11.5 }), nW = r.n ? tw(plain(r.n), 'mono', 10.5) : 0;
        const sameLine = vls.length === 1 && !!r.n && ws + vW + 16 + nW <= w;
        const nls = r.n ? (sameLine ? [plain(r.n)] : wrap(plain(r.n), 'mono', 10.5, w - ws)) : [];
        o.push(T(x, cy + 11, r.s, { fam: 'sans', size: 12, italic: !/^[—\d]/.test(plain(r.s)) && !/·/.test(plain(r.s)) }));
        vls.forEach((v, i) => o.push(T(x + ws, cy + 11 + i * 13, v, { fam: 'mono', size: 11.5 })));
        cy += 11 + (vls.length - 1) * 13;
        if (nls.length) {
          if (sameLine) o.push(T(x + w, cy, esc(plain(r.n)), { fam: 'mono', size: 10.5, fill: C.ink2, anchor: 'end' }));
          else nls.forEach((t, i) => { o.push(T(x + ws, cy + 13 + i * 12.5, esc(t), { fam: 'mono', size: 10.5, fill: C.ink2 })); if (i === nls.length - 1) cy += 13 + i * 12.5; });
        }
        cy += lh - 11;
      });
      return { svg: o.join(''), h: cy - y };
    }
    // Secciones dibujadas (Flexión): cada una a escala en un recuadro, con su material, el E.N. y las medidas
    function blockSecs(x, y, w, secs, opt2) {
      if (!secs || !secs.length) return { svg: '', h: 0 };
      const o = [], PAL = ['blue', 'orange', 'teal', 'purple', 'acc', 'red'], gap = 12, big = !!opt2;
      const nRow = Math.min(secs.length, big ? 4 : 3), cw = Math.max(110, Math.min(big ? 220 : 170, (w - gap * (nRow - 1)) / nRow));
      const per = Math.max(1, Math.floor((w + gap) / (cw + gap))), bh = big ? 120 : 58;
      o.push(T(x, y + 16, 'SECCIONES DIBUJADAS', { fam: 'osi', size: big ? 13 : 11.5, fill: big ? C.ink : C.ink3, ls: 0.4 }));
      const y0 = y + 22, rowH = bh + 36;
      const usedMats = [];
      secs.forEach((q, j) => {
        const a = q.a, cx0 = x + (j % per) * (cw + gap), cy0 = y0 + Math.floor(j / per) * rowH;
        const k = Math.min((cw - 34) / (a.W || 1), bh / (a.H || 1));
        const ox = cx0 + 24 + (cw - 34 - a.W * k) / 2, oy = cy0 + 4 + bh;   // y hacia arriba
        const P = (px, py) => `${r1(ox + (px - a.x0) * k)},${r1(oy - (py - a.y0) * k)}`;
        const order = q.cons.map((c, i) => ({ c, A: Math.abs(SG.integrals(c).A) })).sort((m, n) => n.A - m.A);
        order.forEach(({ c }) => {
          const pts = SG.polyline(c); if (pts.length < 2) return;
          const hole = c.mat === 'hueco', mi = Math.max(0, fMats.findIndex(m => m.id === c.mat));
          if (!hole && !usedMats.includes(c.mat)) usedMats.push(c.mat);
          const col = palTo[PAL[mi % PAL.length]] || C.ink2;
          o.push(`<path d="M${pts.map(p => P(p[0], p[1])).join('L')}Z" fill="${hole ? C.bg : col}"${hole ? '' : ' fill-opacity="0.35"'} stroke="${C.ink}" stroke-width="0.8"${hole ? ' stroke-dasharray="2 2"' : ''}/>`);
        });
        const yEN = oy - (a.ybar - a.y0) * k;
        o.push(`<line x1="${r1(ox - 8)}" y1="${r1(yEN)}" x2="${r1(ox + a.W * k + 8)}" y2="${r1(yEN)}" stroke="${palTo.red || C.ink}" stroke-width="0.9" stroke-dasharray="5 3"/>`);
        o.push(T(ox - 10, yEN + 3.5, 'E.N.', { fam: 'mono', size: 9.5, fill: palTo.red || C.ink, anchor: 'end' }));
        o.push(T(cx0, cy0 + bh + 18, `<b>${esc(q.label)}</b> ${esc(fLn(a.W))} × ${esc(fLn(a.H))} ${esc(fUnitLen)}`, { fam: 'mono', size: 10.5 }));
        o.push(T(cx0, cy0 + bh + 30, `ȳ ${esc(fLn(a.yc))} ${esc(fUnitLen)}${a.pieces > 1 ? ` · ${a.pieces} piezas` : ''}`, { fam: 'mono', size: 10, fill: C.ink2 }));
      });
      let cy = y0 + Math.ceil(secs.length / per) * rowH + 6;
      // materiales (color del recuadro)
      let lx = x;
      usedMats.forEach(id => {
        const m = fMats.find(q => q.id === id) || {}, mi = Math.max(0, fMats.indexOf(m)), col = palTo[PAL[mi % PAL.length]] || C.ink2;
        const t = `M${id} ${m.name || ''} · E ${fmtX(fEFromSI(m.E || 0))} ${fELabel()}`, tW = tw(t, 'mono', 10);
        if (lx + 12 + tW > x + w && lx > x) { lx = x; cy += 13; }
        o.push(`<rect x="${r1(lx)}" y="${r1(cy - 7)}" width="8" height="8" fill="${col}" fill-opacity="0.35" stroke="${C.ink}" stroke-width="0.6"/>`);
        o.push(T(lx + 12, cy, esc(t), { fam: 'mono', size: 10, fill: C.ink2 }));
        lx += 12 + tW + 14;
      });
      return { svg: o.join(''), h: cy + 6 - y };
    }
    function blockRes(x, y, w, R, nota) {
      const o = [];
      o.push(T(x, y + 11, 'RESULTADOS', { fam: 'osi', size: 13, ls: 0.4 }));
      let cy = y + 18;
      const ws = Math.min(118, Math.max(24, ...R.rows.map(r => richW(r[0], { fam: 'sans', size: 12, italic: true })))) + 8;
      // los valores «a → b» (τ por tramo) no ensanchan la columna: van alineados a la izquierda y la nota sigue después
      const isRun = r => / → /.test(r[1]);
      const wv = Math.max(60, ...R.rows.filter(r => !isRun(r)).map(r => tw(r[1], 'mono', 11.5))) + 10;
      R.rows.forEach(r => {
        o.push(T(x, cy + 11, r[0], { fam: 'sans', size: 12, italic: true }));
        const vw = tw(r[1], 'mono', 11.5), run = isRun(r) && vw + 10 > wv;
        const nx = run ? ws + vw + 8 : ws + wv;
        if (run) o.push(T(x + ws, cy + 11, esc(r[1]), { fam: 'mono', size: 11.5 }));
        else o.push(T(x + ws + wv - 10, cy + 11, esc(r[1]), { fam: 'mono', size: 11.5, anchor: 'end' }));
        const ls = r[2] ? wrap(r[2], 'sans', 10.5, w - nx - 2) : [];
        ls.forEach((t, i) => o.push(T(x + nx, cy + 11 + i * 12.5, esc(t), { fam: 'sans', size: 10.5, fill: C.ink2 })));
        cy += Math.max(15, 15 + (ls.length - 1) * 12.5);
      });
      cy += 4; o.push(hline(x, x + w, cy, LW.fina, C.rule));
      cy += 4;
      // convención y verificación
      const txt = nota + (R.eq.length ? ' ' + R.eq.map(plainKeep).join(' · ') + '.' : '');
      const ls = wrapRich(txt, w, 10.5);
      ls.forEach((ln, i) => o.push(T(x, cy + 11 + i * 13.5, ln, { fam: 'sans', size: 10.5, fill: C.ink2 })));
      cy += 11 + (ls.length - 1) * 13.5 + 4;
      return { svg: o.join(''), h: cy - y };
    }
    // texto de una verificación: se conservan <sub> e <i>; ⚠ y ✓ quedan
    function plainKeep(html) { return String(html).replace(/<(?!\/?(sub|sup|i|em|b)\b)[^>]*>/g, ''); }
    function wrapRich(html, w, size) {
      // corta por palabras respetando las etiquetas simples
      const toks = String(html).split(/(\s+)/), lines = []; let cur = '';
      toks.forEach(t => {
        if (/^\s+$/.test(t)) { cur += ' '; return; }
        const nx = cur + t;
        if (cur.trim() && richW(nx, { fam: 'sans', size }) > w) { lines.push(cur.trim()); cur = t; } else cur = nx;
      });
      if (cur.trim()) lines.push(cur.trim());
      return lines;
    }

    // ---------- PUNTOS DE LECTURA (tabla) ----------
    function pinTable(x, y, w, list, first) {
      if (!list.length) return { svg: '', h: 0 };
      const st = LECT[lk], ser = chs.map(c => ({ c, unit: c.unit, sym: c.sym }));
      const extra = st.cfg.extra ? st.cfg.extra(list[0].x).map(e => ({ sym: e.sym, unit: e.unit })) : [];
      const cols = [{ h: 'N.º', w: 34, al: 'start' }, { h: `x (${ux})`, w: 62 }]
        .concat(ser.map(s => ({ h: `${s.sym} (${s.unit})`, w: Math.max(70, tw(`${s.sym} (${s.unit})`, 'sans', 10.5) + 14) })))
        .concat(extra.map(e => ({ h: `${e.sym} (${e.unit})`, w: Math.max(56, tw(`${e.sym} (${e.unit})`, 'sans', 10.5) + 12) })));
      const used = cols.reduce((s, c) => s + c.w, 0), wt = Math.max(80, w - used);
      cols.push({ h: 'TRAMO', w: wt, al: 'start' });
      const o = [];
      o.push(hline(x, x + w, y, LW.fina, C.ink));
      o.push(T(x, y + 15, 'PUNTOS DE LECTURA', { fam: 'osi', size: 13, ls: 0.4 }) + T(x + tw('PUNTOS DE LECTURA', 'osi', 13) + 8 + 0.4 * 17, y + 15, '· fijados por el usuario', { size: 10.5, fill: C.ink3 }));
      let cy = y + 22, cx = x;
      cols.forEach(c => { o.push(T(c.al === 'start' ? cx : cx + c.w - 8, cy + 11, esc(c.h), { size: 10.5, fill: C.ink3, anchor: c.al === 'start' ? 'start' : 'end' })); cx += c.w; });
      cy += 16;
      list.forEach(p => {
        o.push(hline(x, x + w, cy, 0.6, C.rule2));
        const vals = seriesAt(chs, p.x), ex = st.cfg.extra ? st.cfg.extra(p.x) : [];
        const cells = [null, fxx(p.x)].concat(vals.map(v => fmtSI(v))).concat(extra.map((e, j) => (ex[j] ? ex[j].val : '—'))).concat([st.cfg.where ? st.cfg.where(p.x) : '']);
        cx = x;
        cols.forEach((c, j) => {
          if (j === 0) o.push(badge(cx + 9, cy + 9, p.n, C));
          else if (j === cols.length - 1) o.push(T(cx, cy + 13, esc(cells[j]), { size: 11, fill: C.ink2 }));
          else o.push(T(cx + c.w - 8, cy + 13, esc(cells[j]), { fam: 'mono', size: 11.5, anchor: 'end' }));
          cx += c.w;
        });
        cy += 19;
      });
      void first;
      return { svg: o.join(''), h: cy - y + 4 };
    }
    function badge(cx, cy, n, Cc) {
      return `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="7.6" fill="${Cc.ink}"/>` + T(cx, cy + 3.7, String(n), { fam: 'mono', size: 10.5, weight: 600, anchor: 'middle', fill: Cc.bg });
    }

    // ---------- FIGURA: esquema + diagramas (con la paleta del destino) ----------
    // list: los diagramas de esta hoja (por defecto, todos); noSch: sin el esquema (hoja 2)
    function figure(x, y, w, hAv, withPins, list, noSch, hcFix) {
      const o = [];
      const [pl, pr] = A.pad ? A.pad() : [60, 40];
      const span = [pl, w - pr];
      const pieces = withPalette(mode, () => {
        const sch = !noSch && op.scheme !== false && A.scheme ? A.scheme(w, span) : null;
        const ch = (list || chs).map(c => ({ c, chart: DGChart.getChart(c.id) })).filter(q => q.chart);
        return { sch, ch };
      });
      // alto del esquema (natural, se achica si hace falta)
      let schH = 0, schK = 1;
      if (pieces.sch) { const n0 = nest(pieces.sch, 0, 0, w); schH = n0.h; }
      const nC = pieces.ch.length, TITLE = 15, GAP = 4;
      const room = hAv - (nC ? nC * (TITLE + GAP) : 0);
      let hc = nC ? (room - schH) / nC : 0;
      if (nC && hc < 96 && schH > 0) {                           // el esquema cede hasta el 90 % (letra ≥ 2,5 mm) para que los diagramas no queden chatos
        const minS = schH * 0.9, take = Math.min(schH - minS, (96 - hc) * nC);
        schK = (schH - take) / schH; schH -= take; hc = (room - schH) / nC;
      }
      const hcFree = hc;
      // todos los diagramas de la lámina del mismo alto: HC_STD (25 mm) si entran; si no, lo que entre
      // (≥ 66 px; con menos se pasan a la hoja 2). En la hoja 2, el mismo alto que en la hoja 1 (hcFix).
      hc = Math.max(64, Math.min(hcFix || HC_STD, hc));
      let cy = y;
      if (pieces.sch) {
        const ws = w * schK, n1 = nest(pieces.sch, x + (w - ws) / 2, cy, ws);
        o.push(`<g>${n1.svg}</g>`); cy += n1.h + 4;
      }
      const marks = [];
      pieces.ch.forEach(({ c, chart }, j) => {
        const col = palTo[c.col] || C.ink;
        // sin la selección de pantalla (línea, punto y globo de la lectura en x). El rótulo resaltado del
        // máximo (recuadro opaco) tapa la forma de un diagrama bajo: en la hoja va en la línea del título
        // y en la curva queda solo su punto.
        const an = chart.options.plugins.annotation, keep = an.annotations;
        const clean = {}; let maxTxt = '';
        Object.keys(keep).forEach(kk => {
          if (/^sel/.test(kk) || /^selected/.test(kk)) return;
          const a = keep[kk];
          if (a && a.type === 'point' && a.label && a.label.hl && a.label.display !== false && a.label.content) {
            maxTxt = Array.isArray(a.label.content) ? a.label.content.join(' · ') : String(a.label.content);
            clean[kk] = Object.assign({}, a, { label: Object.assign({}, a.label, { display: false }) });
          } else clean[kk] = a;
        });
        o.push(T(x + 2, cy + 11, esc(c.title), { fam: 'osi', size: 12, fill: col, ls: 0.3 }) + T(x + 6 + tw(c.title, 'osi', 12) + 0.3 * c.title.length + 6, cy + 11, esc(c.unit), { fam: 'mono', size: 10.5, fill: C.ink3 }));
        if (maxTxt) o.push(T(x + w - 2, cy + 11, esc(maxTxt), { fam: 'mono', size: 10.5, fill: col, anchor: 'end' }));
        cy += TITLE;
        an.annotations = clean;
        let mk;
        try { mk = withPalette(mode, () => chart._markup(w, hc, true)); } finally { an.annotations = keep; }
        let body = recolor(mk.markup);
        const pre = 'c' + (++_nid) + '_';
        body = body.replace(/\bid="([^"]+)"/g, (a, id) => `id="${pre}${id}"`).replace(/url\(#([^)]+)\)/g, (a, id) => `url(#${pre}${id})`);
        if (withPins && pins.length) {                          // líneas de los puntos detrás del diagrama; punto y número encima
          const S = mk.S, dd = chart.data.datasets[0].data;
          pins.forEach((px, i) => {
            const X = x + S.X(px); if (!isFinite(X)) return;
            let v = lectValueAt(dd, px);
            o.push(`<line x1="${r1(X)}" y1="${r1(cy + S.P.t)}" x2="${r1(X)}" y2="${r1(cy + S.P.b)}" stroke="${C.ink2}" stroke-width="0.9" stroke-dasharray="3 3"/>`);
            if (isFinite(v)) marks.push(`<circle cx="${r1(X)}" cy="${r1(cy + S.Y(v))}" r="3.4" fill="${C.bg}" stroke="${C.ink}" stroke-width="1.4"/>`);
            if (j === pieces.ch.length - 1) marks.push(badge(X, cy + S.P.b, i + 1, C));
          });
        }
        o.push(`<g transform="translate(${r1(x)},${r1(cy)})" font-family="${DGSym.FONT}">${body}</g>`);
        cy += hc + GAP;
      });
      o.push(marks.join(''));
      return { svg: o.join(''), h: cy - y, hc: nC ? hcFree : Infinity, hcUsed: hc };
    }

    // ---------- tablas de Barras ----------
    function dataTable(x, y, w, t, maxH) {
      const o = [], fs = 11, rh = 17;
      o.push(T(x, y + 12, t.title, { fam: 'osi', size: 12.5, ls: 0.4 }));
      let cy = y + 18;
      const n = t.head.length;
      // anchos: medida del contenido
      const wd = t.head.map((h, j) => Math.max(tw(h, 'sans', 10.5), ...t.rows.map(r => r[j] ? tw(plain(r[j].html), j === n - 1 && /Estado|Reacci/.test(h) ? 'sans' : 'mono', fs) : 0)) + 14);
      const tot = wd.reduce((s, v) => s + v, 0), kx = tot > w ? w / tot : 1;
      const W2 = wd.map(v => v * (tot > w ? kx : 1)), extra = tot < w ? (w - tot) : 0;
      W2[n - 1] += extra;
      let cx = x;
      t.head.forEach((h, j) => { const left = j === 0 || /Estado|Reacci|Apoyo/.test(h); o.push(T(left ? cx : cx + W2[j] - 8, cy + 11, esc(h), { size: 10.5, fill: C.ink3, anchor: left ? 'start' : 'end' })); cx += W2[j]; });
      cy += 15; o.push(hline(x, x + w, cy, LW.fina, C.ink));
      let shown = 0;
      for (const r of t.rows) {
        if (maxH && cy + rh - y > maxH) break;
        cx = x;
        r.forEach((cell, j) => {
          const left = j === 0 || /Estado|Reacci|Apoyo/.test(t.head[j]);
          const fill = /\btr\b/.test(cell.cls) ? palTo.red : /\bco\b/.test(cell.cls) ? palTo.blue : /\b(nu|mut)\b/.test(cell.cls) ? C.ink3 : C.ink;
          const fam = /\bst\b/.test(cell.cls) || /Reacci/.test(t.head[j]) ? 'sans' : 'mono';
          o.push(T(left ? cx : cx + W2[j] - 8, cy + 12.5, cell.html.replace(/<span class="mut"[^>]*>(.*?)<\/span>/g, '$1'), { fam, size: fs, fill, anchor: left ? 'start' : 'end' }));
          cx += W2[j];
        });
        cy += rh; shown++;
        o.push(hline(x, x + w, cy - 1, 0.6, C.rule2));
      }
      return { svg: o.join(''), h: cy - y + 6, shown };
    }

    // ══════ página 1 ══════
    const rot = rotulo();
    const pages = [];
    const topY = FR.t + PAD + 30;
    // DATOS toma lo que necesita (entre 38 % y 50 %); RESULTADOS, el resto
    const dRows = A.datos(), R = A.res();
    const nat = Math.max(...dRows.filter(r => !r.h).map(r => 54 + richW(r.v, { fam: 'mono', size: 11.5 }) + (r.n ? 14 + tw(plain(r.n), 'mono', 10.5) : 0)), 120);
    // ancho de DATOS: el natural, salvo que otro reparto (38–50 %) deje más bajo el bloque más alto
    // (con muchos resultados, DATOS cede ancho y las notas de RESULTADOS no se cortan en dos renglones)
    const secs = A.secs ? A.secs() : [];
    let secsP1 = secs.length > 0;
    const top2 = cw => { const d = blockDatos(X0, topY, cw, dRows), r = blockRes(X0 + cw + 18, topY, XW - 18 - cw, R, A.nota);
      if (secsP1) { const b = blockSecs(X0, topY + d.h, cw, secs); d.svg += b.svg; d.h += b.h; }
      return { cw, d, r, h: Math.max(d.h, r.h) }; };
    const layTop = () => { let b = top2(Math.max(0.38 * (XW - 18), Math.min(0.5 * (XW - 18), nat)));
      for (let f = 0.38; f <= 0.5001; f += 0.02) { const c = top2(f * (XW - 18)); if (c.h < b.h - 0.5) b = c; } return b; };
    let best = layTop();
    if (secsP1 && k !== 'b') {                                      // las secciones dibujadas van a la hoja 2 si los diagramas quedarían chatos
      const fy = topY + Math.max(best.d.h, best.r.h) + 14, test = figure(X0, fy, XW, rot.top - 8 - fy, true);
      if (test.hc < 66) { secsP1 = false; best = layTop(); }
    }
    const colW = best.cw, dat = best.d, res = best.r;
    let y = topY + Math.max(dat.h, res.h) + 8;
    const pinList = pins.map((x, i) => ({ x, n: i + 1 }));
    let pinsOnP1 = pinList.length && pinList.length <= MAXPAGE1;
    const p1 = [frame(), header(1, 0, ''), dat.svg, res.svg];
    let overflow = null, hcOut = Infinity;
    if (pinsOnP1 && k !== 'b') {                                    // ¿entran los diagramas con la tabla de puntos? si no, la tabla va a la hoja 2
      const pt = pinTable(X0, y, XW, pinList, true), fy = y + pt.h + 10;
      const test = figure(X0, fy, XW, rot.top - 8 - fy, true);
      if (test.hc < 66) pinsOnP1 = false;
    }
    if (pinsOnP1) { const pt = pinTable(X0, y, XW, pinList, true); p1.push(pt.svg); y += pt.h + 4; }
    p1.push(hline(X0, FR.r - PAD, y, LW.fina));
    const figTop = y + 6, figH = rot.top - 8 - figTop;
    if (k === 'b') {
      const tabs0 = A.tables(), need = tabs0.reduce((s2, t) => s2 + 18 + 15 + t.rows.length * 17 + 14, 0);
      // el esquema se dibuja más angosto solo si así entran las dos tablas y sigue sin rótulos pisados
      let fig = null;
      for (const f of [1, 0.9, 0.8, 0.72]) {
        const wS = XW * f, fg = figure(X0 + (XW - wS) / 2, figTop, wS, figH, false);
        if (fg.h + need <= figH && !bSchemeOverlaps && !bSchemeDropped) { fig = fg; break; }
      }
      if (!fig) fig = figure(X0, figTop, XW, figH, false);
      p1.push(fig.svg);
      let ty = figTop + fig.h + 6;
      const tabs = A.tables(), rest = [];
      tabs.forEach(t => {
        const left = rot.top - 8 - ty;
        if (left < 60) { rest.push(t); return; }
        const dt = dataTable(X0, ty, XW, t, left);
        p1.push(dt.svg); ty += dt.h + 8;
        if (dt.shown < t.rows.length) rest.push({ title: t.title + ' (continúa)', head: t.head, rows: t.rows.slice(dt.shown) });
      });
      if (rest.length) overflow = { kind: 'tables', tabs: rest };
    } else {
      // si con todos los diagramas quedarían más bajos que 66 px (se pisarían con el rótulo), los últimos
      // pasan a la hoja 2, sin el esquema; en la hoja 1 queda siempre al menos uno
      let ch1 = chs.slice(), fig = figure(X0, figTop, XW, figH, true, ch1);
      while (fig.hc < 66 && ch1.length > 1) { ch1 = ch1.slice(0, -1); fig = figure(X0, figTop, XW, figH, true, ch1); }
      p1.push(fig.svg); hcOut = fig.hc;
      if (ch1.length < chs.length) overflow = { kind: 'charts', charts: chs.slice(ch1.length), hc: fig.hcUsed };
    }
    if (pinList.length && !pinsOnP1 && k !== 'b') { overflow = overflow || { kind: 'pins' }; overflow.pins = true; }
    if (secs.length && !secsP1) { overflow = overflow || { kind: 'secs' }; overflow.secs = true; }
    p1.push(rot.svg);
    const npg = overflow ? 2 : 1;
    p1[1] = header(1, npg, '');
    pages.push(p1.join(''));
    // ══════ página 2 ══════
    if (overflow) {
      const parts = [overflow.charts ? 'CONTINUACIÓN' : '', overflow.pins ? 'PUNTOS DE LECTURA' : '', overflow.secs ? 'SECCIONES' : ''].filter(Boolean);
      const t2 = overflow.kind === 'tables' ? 'TABLAS' : parts.length === 1 && overflow.secs ? 'SECCIONES DIBUJADAS'
        : parts.length > 1 ? parts.slice(0, -1).join(', ') + ' Y ' + parts[parts.length - 1] : parts[0];
      const p2 = [frame(), header(2, 2, t2)];
      let y2 = FR.t + PAD + 36;
      if (overflow.pins) { const pt = pinTable(X0, y2, XW, pinList, false); p2.push(pt.svg); y2 += pt.h + 14; }
      if (overflow.secs) { const b = blockSecs(X0, y2, XW, secs, true); p2.push(b.svg); y2 += b.h + 10; }
      if (overflow.charts) {                                        // diagramas que no entraban en la hoja 1
        const f2 = figure(X0, y2, XW, rot.top - 8 - y2, true, overflow.charts, true, overflow.hc);
        p2.push(f2.svg); y2 += f2.h + 10; hcOut = Math.min(hcOut, f2.hc);
      }
      if (overflow.kind === 'tables') overflow.tabs.forEach(t => { const dt = dataTable(X0, y2, XW, t, rot.top - 8 - y2); p2.push(dt.svg); y2 += dt.h + 10; });
      p2.push(rot.svg);
      pages.push(p2.join(''));
    }
    const wrapSvg = body => `<svg xmlns="${NS}" width="${PW}" height="${PH}" viewBox="0 0 ${PW} ${PH}" font-family="Geist">${body}</svg>`;
    return { pages: pages.map(wrapSvg), id, qr: rot.qr, mode, k, hc: hcOut, chP2: overflow && overflow.charts ? overflow.charts.length : 0 };
  }

  // ══════════════ EXPORTAR ══════════════
  let _fontCSS = null;
  function dataURL(url) {
    return fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.blob(); }).then(b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); }));
  }
  function fontCSS() {
    if (_fontCSS) return _fontCSS;
    _fontCSS = Promise.all([['Geist', 'assets/fonts/Geist-Variable.woff2', 'woff2'], ['Geist Mono', 'assets/fonts/GeistMono-Variable.woff2', 'woff2'], ['osifont', 'assets/fonts/osifont-lgpl3fe.woff', 'woff']]
      .map(([f, u, t]) => dataURL(u).then(d => `@font-face{font-family:'${f}';src:url(${d}) format('${t}');font-weight:100 900}`).catch(() => ''))).then(a => a.join(''));
    return _fontCSS;
  }
  async function toPNG(svg, dpi) {
    const css = await fontCSS();
    const s2 = svg.replace(/^<svg([^>]*)>/, `<svg$1><style>${css}</style>`);
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s2); });
    const k = dpi / 96, cv = document.createElement('canvas');
    cv.width = Math.round(PW * k); cv.height = Math.round(PH * k);
    const ctx = cv.getContext('2d'); ctx.drawImage(im, 0, 0, cv.width, cv.height);
    return new Promise(res => cv.toBlob(b => res(b), 'image/png'));
  }
  const _scripts = {};
  function loadScript(src) {
    if (!_scripts[src]) _scripts[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('no se pudo cargar ' + src)); document.head.appendChild(s); });
    return _scripts[src];
  }
  async function b64(url) {
    const buf = await (await fetch(url)).arrayBuffer(), u = new Uint8Array(buf);
    let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  }
  const PDF_FONTS = [['Geist-Regular', 'Geist', 'normal'], ['Geist-SemiBold', 'Geist', 'bold'], ['Geist-Italic', 'Geist', 'italic'], ['Geist-Italic', 'Geist', 'bolditalic'],
    ['GeistMono-Regular', 'Geist Mono', 'normal'], ['GeistMono-SemiBold', 'Geist Mono', 'bold'], ['GeistMono-Regular', 'Geist Mono', 'italic'], ['GeistMono-SemiBold', 'Geist Mono', 'bolditalic'],
    ['osifont-lgpl3fe', 'osifont', 'normal'], ['osifont-lgpl3fe', 'osifont', 'bold'], ['osifont-lgpl3fe', 'osifont', 'italic'], ['osifont-lgpl3fe', 'osifont', 'bolditalic'],
    ['DejaVuSans-sub', 'dejavu', 'normal'], ['DejaVuSans-sub', 'dejavu', 'bold'], ['DejaVuSans-sub', 'dejavu', 'italic'], ['DejaVuSans-sub', 'dejavu', 'bolditalic']];
  let _ttf = null;
  function ttfData() {
    if (!_ttf) _ttf = Promise.all([...new Set(PDF_FONTS.map(f => f[0]))].map(f => b64('assets/fonts/pdf/' + f + '.ttf').then(d => [f, d]))).then(a => Object.fromEntries(a));
    return _ttf;
  }
  // Glifos de cada letra recortada (rangos de código): lo que falta se escribe con osifont o DejaVu
  const GLY = {"geist":[[32,126],[160,172],[174,275],[278,299],[302,311],[313,318],[321,328],[330,333],[336,382],[923,923],[937,937],[955,956],[960,960],[8211,8212],[8216,8218],[8220,8222],[8224,8226],[8230,8230],[8232,8233],[8240,8240],[8242,8243],[8249,8250],[8260,8260],[8304,8304],[8308,8313],[8320,8329],[8364,8364],[8470,8471],[8482,8482],[8486,8486],[8592,8601],[8605,8605],[8617,8618],[8624,8625],[8627,8629],[8676,8677],[8679,8679],[8706,8706],[8710,8710],[8719,8719],[8721,8722],[8730,8730],[8734,8734],[8747,8747],[8758,8758],[8776,8776],[8800,8800],[8804,8805],[9650,9651],[9654,9655],[9660,9661],[9664,9665],[9674,9676],[9679,9679]],"mono":[[32,126],[160,172],[174,275],[278,299],[302,305],[308,311],[313,318],[321,328],[330,333],[336,382],[923,923],[937,937],[955,956],[960,960],[8211,8212],[8216,8218],[8220,8222],[8224,8226],[8230,8230],[8232,8233],[8240,8240],[8242,8243],[8249,8250],[8260,8260],[8304,8304],[8308,8313],[8320,8329],[8364,8364],[8455,8455],[8470,8471],[8482,8482],[8592,8601],[8605,8605],[8617,8618],[8624,8625],[8627,8629],[8676,8677],[8679,8679],[8706,8706],[8710,8710],[8719,8719],[8721,8722],[8730,8730],[8734,8734],[8747,8747],[8758,8758],[8776,8776],[8800,8800],[8804,8805],[8998,8999],[9003,9003],[9166,9166],[9650,9651],[9654,9655],[9660,9661],[9664,9665],[9674,9676],[9679,9679]],"osi":[[32,126],[160,164],[167,167],[169,169],[171,171],[174,174],[176,183],[185,185],[187,275],[278,299],[302,305],[308,311],[313,318],[321,328],[332,333],[336,341],[344,357],[360,371],[376,382],[913,929],[931,969],[8211,8212],[8214,8214],[8217,8217],[8219,8219],[8226,8226],[8240,8240],[8266,8266],[8304,8304],[8308,8316],[8364,8364],[8452,8452],[8470,8470],[8482,8482],[8592,8601],[8615,8615],[8709,8709],[8729,8730],[8734,8734],[8736,8736],[8738,8738],[8741,8742],[8776,8776],[8784,8784],[8793,8793],[8800,8801],[8804,8805],[8853,8854],[8869,8869],[8901,8901],[8960,8960],[8978,8979],[8982,8982],[9005,9005],[9007,9013],[9077,9077],[9162,9162],[9188,9189],[9632,9633],[9650,9657],[9660,9667],[9675,9675],[9678,9678],[9696,9697]],"dejavu":[[32,32],[160,160],[880,887],[890,895],[900,906],[908,908],[910,929],[931,1023],[8201,8201],[8230,8230],[8239,8239],[8304,8305],[8308,8334],[8336,8348],[8592,8977],[9632,9679],[9888,9888],[10003,10007]]};
  const has = (f, cp) => { const r = GLY[f]; let lo = 0, hi = r.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (cp < r[m][0]) hi = m - 1; else if (cp > r[m][1]) lo = m + 1; else return true; } return false; };
  const FKEY = { 'Geist': 'geist', 'Geist Mono': 'mono', 'osifont': 'osi', 'dejavu': 'dejavu' };
  // Prepara el SVG para svg2pdf: una sola letra por texto, negrita/cursiva que existan,
  // halos en dos pasadas y los glifos que faltan con otra letra
  function pdfPrep(root) {
    const famOf = el => {
      for (let e = el; e && e.getAttribute; e = e.parentNode) {
        const f = e.getAttribute('font-family');
        if (f) { const first = f.split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).find(s => FKEY[s]); return first || 'Geist'; }
      }
      return 'Geist';
    };
    const attrUp = (el, a) => { for (let e = el; e && e.getAttribute; e = e.parentNode) { const v = e.getAttribute(a); if (v) return v; } return null; };
    root.querySelectorAll('text, tspan').forEach(el => {
      const fam = famOf(el); el.setAttribute('font-family', fam);
      const w = attrUp(el, 'font-weight'); const wn = w === 'bold' ? 700 : +w || 400;
      el.setAttribute('font-weight', wn >= 550 ? 'bold' : 'normal');
      const st = attrUp(el, 'font-style'); el.setAttribute('font-style', st === 'italic' && fam === 'Geist' ? 'italic' : 'normal');
      el.removeAttribute('letter-spacing');
    });
    // halos: copia con el trazo detrás y el texto sin trazo
    const firstHalo = new Map();
    root.querySelectorAll('text[paint-order]').forEach(el => { if (!firstHalo.has(el.parentNode)) firstHalo.set(el.parentNode, el); });
    root.querySelectorAll('text').forEach(el => {
      const po = el.getAttribute('paint-order'), sk = el.getAttribute('stroke');
      if (!sk || sk === 'none') return;
      if (po && /stroke/.test(po)) {                              // el halo va antes de todos los textos del grupo
        const cl = el.cloneNode(true); cl.setAttribute('fill', sk); cl.removeAttribute('paint-order');
        const par = el.parentNode;
        par.insertBefore(cl, firstHalo.get(par) || el);
      }
      el.removeAttribute('stroke'); el.removeAttribute('stroke-width'); el.removeAttribute('paint-order'); el.removeAttribute('stroke-linejoin');
    });
    // glifos que faltan
    const fix = (txtNode, fam) => {
      const s = txtNode.nodeValue; if (!s) return;
      const fk = FKEY[fam] || 'geist';
      let need = false; for (const ch of s) { if (!has(fk, ch.codePointAt(0))) { need = true; break; } }
      if (!need) return;
      const frag = document.createDocumentFragment(); let buf = '', bufF = null;
      const flush = () => { if (!buf) return; if (bufF) { const t = document.createElementNS(NS, 'tspan'); t.setAttribute('font-family', bufF); t.textContent = buf; frag.appendChild(t); } else frag.appendChild(document.createTextNode(buf)); buf = ''; };
      for (const ch of s) {
        const cp = ch.codePointAt(0);
        let f = null, c2 = ch;
        if (!has(fk, cp)) {
          if (cp === 0x2009 || cp === 0x202F || cp === 0x00A0) { c2 = ' '; f = null; }
          else f = has('osi', cp) ? 'osifont' : has('dejavu', cp) ? 'dejavu' : null;
        }
        if (f !== bufF) { flush(); bufF = f; }
        buf += c2;
      }
      flush();
      txtNode.parentNode.replaceChild(frag, txtNode);
    };
    root.querySelectorAll('text, tspan').forEach(el => {
      const fam = el.getAttribute('font-family');
      [...el.childNodes].forEach(n => { if (n.nodeType === 3) fix(n, fam); });
    });
  }
  async function toPDF(pages, name) {
    await loadScript('vendor/jspdf.umd.min.js');
    await loadScript('vendor/svg2pdf.umd.min.js');
    const fonts = await ttfData();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    const added = new Set();
    PDF_FONTS.forEach(([f, fam, st]) => { if (!added.has(f)) { doc.addFileToVFS(f + '.ttf', fonts[f]); added.add(f); } doc.addFont(f + '.ttf', fam, st); });
    doc.setProperties({ title: name, creator: 'MM1 Libre', subject: 'Lámina de cálculo' });
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;overflow:hidden';
    document.body.appendChild(host);
    try {
      for (let i = 0; i < pages.length; i++) {
        host.innerHTML = pages[i];
        const el = host.firstElementChild;
        pdfPrep(el);
        if (i) doc.addPage('a4', 'portrait');
        await doc.svg(el, { x: 0, y: 0, width: 210, height: 297 });
      }
    } finally { host.remove(); }
    return doc.output('blob');
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ══════════════ DIÁLOGO ══════════════
  const ST_KEY = 'mm1_lamina';
  const st = (() => { let o = {}; try { o = JSON.parse(localStorage.getItem(ST_KEY) || '{}') || {}; } catch (e) {} return { file: o.file || 'pdf', names: Array.isArray(o.names) ? o.names.slice(0, 8) : ['', ''], group: o.group || '', title: '', charts: null, scheme: true }; })();
  const save = () => { try { localStorage.setItem(ST_KEY, JSON.stringify({ file: st.file, names: st.names, group: st.group })); } catch (e) {} };
  let _url = null, _qrErr = null, _prevT = 0, _busy = false;

  function opts() {
    const k = key(), A = ad(k);
    return { k, file: st.file, names: st.names, group: st.group, title: st.title, charts: st.charts, scheme: st.scheme, pins: A.lect ? PINS[A.lect].slice() : [], url: _url, qrErr: _qrErr };
  }
  function ensureDialog() {
    let ov = document.getElementById('lamOv');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'lamOv'; ov.className = 'lam-ov'; ov.hidden = true;
    ov.innerHTML = `<div class="lam-dlg" role="dialog" aria-modal="true" aria-labelledby="lamT">
      <div class="lam-hd"><h2 id="lamT">EXPORTAR LÁMINA <span id="lamMod"></span></h2><button type="button" class="lam-x" aria-label="Cerrar" onclick="LAM.close()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>
      <div class="lam-bd">
        <div class="lam-opts">
          <section><h3>ARCHIVO</h3><div class="lam-seg" role="radiogroup" aria-label="Archivo" id="lamFile"></div><p class="lam-h">A4 vertical. Para imprimir, el claro; el oscuro es para ver en pantalla.</p></section>
          <section><h3>RÓTULO</h3><div class="lam-names" id="lamNames"></div>
            <div class="lam-2"><input type="text" id="lamGroup" placeholder="Grupo (opcional)" aria-label="Grupo"><input type="text" id="lamTitle" placeholder="Título (opcional)" aria-label="Título del rótulo"></div>
            <p class="lam-h">Con un nombre dice ALUMNO; con dos o más, ALUMNOS. Si el grupo queda vacío, no se imprime. <span id="lamTitleH"></span></p></section>
          <section id="lamDiaS"><h3>DIAGRAMAS</h3><div class="lam-chk" id="lamDia"></div></section>
          <section id="lamPinS"><h3>PUNTOS DE LECTURA</h3><div id="lamPins"></div>
            <div class="lam-addpin"><label for="lamPinX" class="lam-xl">x =</label><input type="text" inputmode="decimal" id="lamPinX" placeholder="0,00"><span id="lamPinU" class="lam-u">m</span><button type="button" class="lam-btn" onclick="LAM.addPinFromInput()">Agregar punto</button></div>
            <p class="lam-h" id="lamPinH">También se fijan desde Lectura en x. Hasta 4 puntos entran en la hoja; con más, la tabla pasa a una hoja 2.</p></section>
          <p class="lam-err" id="lamErr" role="alert"></p>
        </div>
        <div class="lam-prev"><div class="lam-prevhd"><h3>VISTA PREVIA</h3><button type="button" class="lam-btn lam-big" id="lamBig" onclick="LAM.zoom()" title="Ver la lámina en grande (todas las hojas)"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>Pantalla completa</button></div><div class="lam-pv" id="lamPv"></div><p class="lam-h" id="lamInfo"></p></div>
      </div>
      <div class="lam-ft"><button type="button" class="lam-btn" onclick="LAM.close()">Cancelar</button><button type="button" class="lam-btn lam-go" id="lamGo" onclick="LAM.go()">Descargar PDF</button></div>
    </div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || ov.hidden) return;
      e.preventDefault(); e.stopPropagation();
      if (document.getElementById('lamZoom')) zoomClose(); else close();   // Escape cierra primero la vista grande
    }, true);
    ov.addEventListener('keydown', e => {
      if (e.key === 'Tab') {                                       // el foco no sale del diálogo
        const f = [...ov.querySelectorAll('button, input, [tabindex="0"]')].filter(x => !x.disabled && x.offsetParent);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    ov.querySelector('#lamGroup').addEventListener('input', e => { st.group = e.target.value; save(); preview(); });
    ov.querySelector('#lamTitle').addEventListener('input', e => { st.title = e.target.value; preview(); });
    ov.querySelector('#lamPinX').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addPinFromInput(); } });
    return ov;
  }
  function renderDialog() {
    const ov = ensureDialog(), k = key(), A = ad(k);
    ov.querySelector('#lamMod').textContent = '· ' + A.name;
    const FILES = [['pdf', 'PDF · claro'], ['pdfd', 'PDF · oscuro'], ['png', 'PNG · claro'], ['pngd', 'PNG · oscuro']];
    ov.querySelector('#lamFile').innerHTML = FILES.map(([v, t]) => `<button type="button" role="radio" aria-checked="${st.file === v}" class="${st.file === v ? 'on' : ''}" onclick="LAM.setFile('${v}')">${t}</button>`).join('');
    ov.querySelector('#lamGo').textContent = /^pdf/.test(st.file) ? 'Descargar PDF' : 'Descargar PNG';
    // nombres
    while (st.names.length < 2) st.names.push('');
    const nn = ov.querySelector('#lamNames');
    nn.innerHTML = st.names.map((v, i) => `<input type="text" value="${esc(v)}" placeholder="Apellido, Nombre" aria-label="Alumno ${i + 1}" data-i="${i}">`).join('') +
      (st.names.length < 8 ? `<button type="button" class="lam-link" onclick="LAM.addName()">+ otro nombre</button>` : '');
    nn.querySelectorAll('input').forEach(inp => inp.addEventListener('input', e => { st.names[+e.target.dataset.i] = e.target.value; save(); preview(); }));
    ov.querySelector('#lamGroup').value = st.group;
    ov.querySelector('#lamTitle').value = st.title;
    ov.querySelector('#lamTitleH').textContent = 'Sin título, el rótulo dice: ' + A.rot() + '.';
    // diagramas
    const chs = A.charts();
    if (!st.charts || st._k !== k) { st.charts = {}; chs.forEach(c => { st.charts[c.k] = c.on; }); st._k = k; st.scheme = true; }
    const dia = ov.querySelector('#lamDia');
    ov.querySelector('#lamDiaS').hidden = !chs.length;
    dia.innerHTML = chs.map(c => `<label><input type="checkbox"${st.charts[c.k] ? ' checked' : ''} data-k="${c.k}"><i style="background:var(--${c.col})"></i>${esc(c.name)} <span class="lam-sym">${esc(c.sym)}</span></label>`).join('') +
      `<label><input type="checkbox"${st.scheme ? ' checked' : ''} data-k="__esquema"><i style="background:var(--txt)"></i>Esquema</label>`;
    dia.querySelectorAll('input').forEach(inp => inp.addEventListener('change', e => { const kk = e.target.dataset.k; if (kk === '__esquema') st.scheme = e.target.checked; else st.charts[kk] = e.target.checked; preview(); }));
    renderPins();
    preview(true);
  }
  function renderPins() {
    const ov = document.getElementById('lamOv'); if (!ov) return;
    const A = ad(), lk = A.lect;
    ov.querySelector('#lamPinS').hidden = !lk;
    if (!lk) return;
    const cfg = LECT[lk] && LECT[lk].cfg, fx = cfg && cfg.fmtX ? cfg.fmtX : fmtX, ux = cfg && cfg.unitX ? cfg.unitX() : 'm';
    ov.querySelector('#lamPinU').textContent = ux;
    const chs = A.charts().filter(c => st.charts ? st.charts[c.k] : c.on);
    ov.querySelector('#lamPins').innerHTML = PINS[lk].map((x, i) => {
      const v = seriesAt(chs, x).map((y, j) => `${chs[j].sym} ${fmtSI(y)}`).join(' · ');
      return `<div class="lam-pin"><span class="lam-badge">${i + 1}</span><span class="lam-px">x = ${fx(x)} ${ux}</span><span class="lam-pv2">${esc(v)}</span><button type="button" class="lam-del" aria-label="Quitar el punto ${i + 1}" onclick="LAM.delPin('${lk}',${i})">&#x2715;</button></div>`;
    }).join('');
  }
  async function refreshURL() {
    _url = null; _qrErr = null;
    try { _url = await shareURL(ad()); } catch (e) { _qrErr = 'sin QR: ' + (e.message || e); }
  }
  function preview(now) {
    clearTimeout(_prevT);
    _prevT = setTimeout(() => {
      const ov = document.getElementById('lamOv'); if (!ov || ov.hidden) return;
      const pv = ov.querySelector('#lamPv'), info = ov.querySelector('#lamInfo'), err = ov.querySelector('#lamErr');
      try {
        const r = build(opts());
        pv.innerHTML = r.pages[0].replace('<svg ', '<svg role="img" aria-label="Vista previa de la hoja 1 de la lámina" ');
        info.textContent = `Hoja 1 de ${r.pages.length} · ID de cálculo ${r.id}` + (r.qr && r.qr.ok ? ` · QR de ${fmtSI(r.qr.side / MM, 3)} mm (módulo ${fmtSI(r.qr.mod, 2)} mm)` : '') +
          (r.chP2 ? ` · ${r.chP2 === 1 ? 'El último diagrama pasa' : `Los últimos ${r.chP2} diagramas pasan`} a la hoja 2 (en la hoja 1 quedarían demasiado bajos).` : '') +
          (r.hc < 80 ? ' · Los diagramas quedan bajos: con menos diagramas (o sin el esquema) se leen mejor.' : '') +
          (isLocal() && r.qr && r.qr.ok ? ' · Copia local: el QR abre el cálculo en mm1fem.netlify.app.' : '') +
          (r.qr && !r.qr.ok && _url ? ' · Sin QR: el enlace de este cálculo no entra en el QR (pasa con secciones dibujadas con muchos vértices o radios). Se puede compartir igual con Compartir o guardando el archivo.' : '');
        err.textContent = '';
      } catch (e) { console.error(e); err.textContent = 'No se pudo armar la lámina: ' + (e.message || e); }
    }, now ? 0 : 160);
  }
  // Se vuelve a calcular con los datos de ahora: así DATOS y RESULTADOS siempre coinciden
  function resolve() {
    try {
      const k = key();
      if (k === 't' && typeof lastSolveData !== 'undefined' && lastSolveData) solve();
      else if (k === 'f' && typeof fLastSolveData !== 'undefined' && fLastSolveData) fSolve();
      else if ((k === 'e' && eLastSolveData) || (k === 'b' && bLastSolveData)) aSolve();
    } catch (e) { console.warn(e); }
  }
  async function open() {
    resolve();
    const A = ad(), eb = document.getElementById({ t: 'errBox', f: 'fErrBox', e: 'aErrBox', b: 'aErrBox' }[key()]);
    if (eb && eb.textContent.trim()) return;                      // datos con error: el módulo ya muestra el aviso
    if (!A.solved()) {
      const p = typeof MOD_PREFIX !== 'undefined' ? MOD_PREFIX[currentModule] : 't';
      const msg = 'Calculá primero para exportar la lámina.';
      const show = window[p === 't' ? 'showErr' : p + 'ShowErr']; if (show) { show(msg); setTimeout(() => show(''), 3500); } else alert(msg);
      return;
    }
    await fontsReady();
    try { await loadScript('vendor/qrcode.js'); } catch (e) {}
    const ov = ensureDialog();
    ov.hidden = false; document.body.classList.add('lam-open');
    _lastFocus = document.activeElement;
    renderDialog();
    refreshURL().then(() => preview(true));
    setTimeout(() => { const f = ov.querySelector('#lamNames input'); if (f) f.focus(); }, 30);
  }
  // Vista grande: todas las hojas a lo ancho de la pantalla, se recorre con la rueda o el dedo
  function zoom() {
    const ov = document.getElementById('lamOv'); if (!ov || ov.hidden) return;
    let r;
    try { r = build(opts()); } catch (e) { const err = ov.querySelector('#lamErr'); if (err) err.textContent = 'No se pudo armar la lámina: ' + (e.message || e); return; }
    zoomClose();
    const z = document.createElement('div');
    z.id = 'lamZoom'; z.className = 'lam-zoom' + (r.mode === 'noche' ? ' dark' : '');
    z.setAttribute('role', 'dialog'); z.setAttribute('aria-modal', 'true'); z.setAttribute('aria-label', 'Lámina en pantalla completa');
    z.innerHTML = `<div class="lam-zhd"><span>Lámina · ${r.pages.length > 1 ? r.pages.length + ' hojas' : '1 hoja'} · ID ${r.id}</span>
        <button type="button" class="lam-btn" id="lamZFit" onclick="LAM.zoomFit()">Ajustar al alto</button>
        <button type="button" class="lam-btn" id="lamZClose" onclick="LAM.zoomClose()">Cerrar (Esc)</button></div>
      <div class="lam-zbd">${r.pages.map((p, i) => `<div class="lam-zpg">${p.replace('<svg ', `<svg role="img" aria-label="Hoja ${i + 1} de ${r.pages.length}" `)}</div>`).join('')}</div>`;
    ov.appendChild(z);
    z.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const b = [...z.querySelectorAll('button')]; const i = b.indexOf(document.activeElement); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); } });
    z.querySelector('#lamZClose').focus();
  }
  function zoomFit() {
    const z = document.getElementById('lamZoom'); if (!z) return;
    const fit = z.classList.toggle('fit');
    z.querySelector('#lamZFit').textContent = fit ? 'Ajustar al ancho' : 'Ajustar al alto';
  }
  function zoomClose() {
    const z = document.getElementById('lamZoom'); if (!z) return;
    z.remove();
    const b = document.getElementById('lamBig'); if (b) b.focus();
  }
  let _lastFocus = null;
  function close() {
    zoomClose();
    const ov = document.getElementById('lamOv'); if (!ov) return;
    ov.hidden = true; document.body.classList.remove('lam-open');
    if (_lastFocus && _lastFocus.focus) try { _lastFocus.focus(); } catch (e) {}
  }
  async function go() {
    if (_busy) return;
    const ov = document.getElementById('lamOv'), btn = ov && ov.querySelector('#lamGo'), err = ov && ov.querySelector('#lamErr');
    _busy = true; const lbl = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Preparando…'; }
    try {
      await fontsReady();
      try { await loadScript('vendor/qrcode.js'); } catch (e) {}
      if (!_url && !_qrErr) await refreshURL();
      const r = build(opts());
      const base = `lamina-${({ t: 'torsion', f: 'flexion', e: 'axial-ejes', b: 'axial-barras' })[r.k]}-${r.id}`;
      const dark = r.mode === 'noche' ? '-oscuro' : '';
      if (/^pdf/.test(st.file)) download(await toPDF(r.pages, base), base + dark + '.pdf');
      else for (let i = 0; i < r.pages.length; i++) download(await toPNG(r.pages[i], 300), base + (r.pages.length > 1 ? `-hoja${i + 1}` : '') + dark + '.png');
      if (err) err.textContent = '';
    } catch (e) { console.error(e); if (err) err.textContent = 'No se pudo exportar: ' + (e.message || e); }
    finally { _busy = false; if (btn) { btn.disabled = false; btn.textContent = lbl; } }
  }

  // ── puntos de lectura ──
  function pinsOf(lk) { return PINS[lk] || []; }
  function addPin(lk, x) {
    if (!PINS[lk] || !isFinite(x)) return;
    const L = LECT[lk] ? LECT[lk].cfg.L() : Infinity;
    x = Math.max(0, Math.min(L, x));
    if (PINS[lk].some(q => Math.abs(q - x) <= (L || 1) * 1e-6)) return;
    if (PINS[lk].length >= 8) return;
    PINS[lk].push(x); PINS[lk].sort((a, b) => a - b);
    renderChips(lk); renderPins(); preview();
  }
  function delPin(lk, i) { if (!PINS[lk]) return; PINS[lk].splice(i, 1); renderChips(lk); renderPins(); preview(); }
  function addPinFromInput() {
    const ov = document.getElementById('lamOv'), inp = ov && ov.querySelector('#lamPinX'); if (!inp) return;
    const A = ad(), lk = A.lect; if (!lk) return;
    const v = parseSci(String(inp.value).replace(',', '.'));
    if (!isFinite(v)) { inp.focus(); return; }
    const xSI = lk === 'a' ? aLtoSI(v) : lk === 'f' && typeof fSpanToSI === 'function' ? fSpanToSI(v) : v;
    addPin(lk, xSI); inp.value = '';
  }
  // Chips en la tarjeta de Lectura en x
  function renderChips(lk) {
    const host = document.getElementById(lk + 'LectPins'); if (!host) return;
    const cfg = LECT[lk] && LECT[lk].cfg, fx = cfg && cfg.fmtX ? cfg.fmtX : fmtX, ux = cfg && cfg.unitX ? cfg.unitX() : 'm';
    const list = PINS[lk];
    host.innerHTML = list.length ? `<span class="lect-pins-l">En la lámina</span>` + list.map((x, i) =>
      `<span class="lect-pin"><span class="lam-badge">${i + 1}</span>x = ${fx(x)} ${ux}<button type="button" aria-label="Quitar el punto ${i + 1} de la lámina" onclick="LAM.delPin('${lk}',${i})">&#x2715;</button></span>`).join('') : '';
  }
  function pinCurrent(lk) { const s = LECT[lk]; if (s && s.x !== null) addPin(lk, s.x); }

  return {
    build, open, close, go, idCalc, pdfPrep, toPDF, toPNG, zoom, zoomFit, zoomClose,
    setFile(v) { st.file = v; save(); renderDialog(); },
    addName() { if (st.names.length < 8) { st.names.push(''); renderDialog(); const ins = document.querySelectorAll('#lamNames input'); if (ins.length) ins[ins.length - 1].focus(); } },
    pins: pinsOf, addPin, delPin, addPinFromInput, renderChips, pinCurrent,
    _st: st, _AD: AD, key,
  };
})();
