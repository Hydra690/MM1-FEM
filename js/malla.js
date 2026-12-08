// ═══ DISCRETIZACIÓN · Flexión y Axial · Ejes ═══════════════════════════════════
// El mismo criterio que la de Torsión (torsion.js, tDisc*): interruptor «Discretización» en Resultados,
// tarjeta con la malla (nodos obligatorios, elementos), el elemento elegido, la tabla de elementos (CSV),
// «comparar con malla fina» (serie a trazos en los gráficos) y el estudio de convergencia (n = 1 … 80
// elementos por segmento, tabla, error relativo a la malla más fina en log-log y CSV). En el celular,
// con el interruptor prendido aparece la pestaña Malla.
//
// mallaCrear(cfg) arma el comportamiento; cada módulo le pasa un adaptador:
//   p              prefijo de los ids ('f' Flexión, 'e' Ejes) y de la pestaña del celular (mobP)
//   data()         resultados del último cálculo (con xN, nEl) o null
//   sig() / sigNoN()  firma de los datos (con y sin el n de la malla)
//   getN(), nSegs()   elementos por segmento y cantidad de segmentos
//   forced(xN)     Map nodo → [{ lab, why }]   (nodos obligatorios)
//   forcedTxt      texto de la leyenda de los nodos obligatorios
//   stripH(e)      alto relativo del elemento en el esquema (0…1), stripNote: qué representa
//   elem(e)        filas [clave, valor] de la tarjeta del elemento; ends(e): [[símbolo, color, vi, vj, unidad]]
//   head, row(e)   encabezado [[rótulo, unidad]] y fila de la tabla (2 índices, 3 posiciones, valores)
//   csvName, csvHead()
//   charts()       { id: gráfico }; chartIds, pointIds (puntos en los nodos), fineIds (serie de malla fina)
//   core(n)        resuelve con n elementos por segmento sin tocar la pantalla → datos | { err }
//   fineSeries(id, core)   puntos {x, y} de la malla fina en unidades del usuario
//   conv           [{ k, lab, unit(), val(core) (SI), show(v) (a unidades), col, plot }]
//   exactNote      nota cuando ningún resultado depende de la malla
//   redraw()       redibuja el esquema (superposición de nodos y elemento elegido)
//   onSelect(e)    al elegir un elemento desde la malla o la tabla
const MALLA = {};
const _MALLA_N = [1, 2, 3, 4, 6, 10, 20, 40, 80];
const _mSub = n => String(n).split('').map(c => '₀₁₂₃₄₅₆₇₈₉'[+c] || c).join('');
const _mRel = (v, r) => (Math.abs(r) < 1e-300 ? (Math.abs(v) < 1e-300 ? 0 : Infinity) : (v / r - 1) * 100);
function _mPct(p) {
  if (!isFinite(p)) return '—';
  const a = Math.abs(p);
  if (a < 0.005) return '0,00 %';
  const s = (p >= 0 ? '+' : '−') + (a < 1 ? a.toFixed(3) : a < 10 ? a.toFixed(2) : a.toFixed(1));
  return s.replace('.', ',') + ' %';
}
const _mFmt = v => tDiscFmt(v);              // mismas cifras que la malla de Torsión
const _mX = x => fmtSI(x, 4, 4);
const _mEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function mallaCrear(cfg) {
  const p = cfg.p;
  const $ = id => document.getElementById(p + id);
  const M = { on: false, sel: null, sig: null, fineOn: false, _fine: null, _conv: null, _init: false };
  const self = `MALLA.${p}`;
  const xf = v => cfg.xf(v);   // posiciones en la unidad de longitud del módulo (xu)

  M.init = function () {
    if (M._init) return;
    M._init = true;
    try { M.on = localStorage.getItem('mm1_' + p + 'Disc') === '1'; } catch (e) { M.on = false; }
    const cb = $('DiscToggle'); if (cb) cb.checked = M.on;
    const card = $('DiscCard');
    if (card && !card.innerHTML.trim()) card.innerHTML = `
      <div class="stp-head">
        <p class="stp-title"><span class="dot" style="background:var(--acc)"></span>Malla de elementos finitos</p>
        <span class="stp-xbadge" id="${p}DiscStats">—</span>
      </div>
      <p id="${p}DiscStale" class="tdisc-note" style="display:none;color:var(--orange)">Los datos cambiaron después de calcular: recalculá para ver la malla actual.</p>
      <div class="tdisc-legend">
        <span><svg width="10" height="10" aria-hidden="true"><path d="M5,0 L10,5 L5,10 L0,5 Z" fill="var(--acc)"/></svg> nodo obligatorio (${cfg.forcedTxt})</span>
        <span><svg width="22" height="10" aria-hidden="true"><rect x="0" y="1" width="11" height="8" fill="var(--beamfill)" stroke="var(--beam)" stroke-width=".8"/><rect x="11" y="1" width="11" height="8" fill="var(--beamfill2)" stroke="var(--beam)" stroke-width=".8"/></svg> elementos (${cfg.stripNote})</span>
        <span id="${p}FineLeg" style="display:none"><svg width="22" height="10" aria-hidden="true"><line x1="0" y1="5" x2="22" y2="5" stroke="var(--txt2)" stroke-width="1.4" stroke-dasharray="5 4"/></svg> en los gráficos: malla fina (n = <span id="${p}FineLegN">40</span> por segmento)</span>
      </div>
      <div id="${p}DiscMesh" class="tdisc-mesh"></div>
      <p class="tdisc-note">${cfg.meshNote}</p>
      <div class="tdisc-grid">
        <div class="tdisc-elem" id="${p}DiscElem"></div>
        <div class="tdisc-tablewrap">
          <div class="tdisc-tablehead"><span class="it" style="margin:0">Tabla de elementos</span><button type="button" class="btn btn-g" onclick="${self}.csv()">&#x1F4C4; CSV</button></div>
          <div id="${p}DiscTable" class="tdisc-table"></div>
        </div>
      </div>
      <div class="tconv">
        <div class="tdisc-tablehead"><span class="it" style="margin:0">Estudio de convergencia</span>
          <span style="display:flex;gap:6px"><button type="button" class="btn btn-g" id="${p}ConvCsv" style="display:none" onclick="${self}.convCSV()">&#x1F4C4; CSV</button><button type="button" class="btn btn-g tconv-btn" id="${p}ConvBtn" onclick="${self}.convRun()">Calcular con n = 1 … 80</button></span></div>
        <p class="tdisc-note">${cfg.convNote}</p>
        <div id="${p}ConvOut"></div>
      </div>`;
  };

  const fresh = () => !!cfg.data() && cfg.sig() === M.sig;
  M.fresh = fresh;

  M.setOn = function (on) {
    M.on = !!on;
    try { localStorage.setItem('mm1_' + p + 'Disc', M.on ? '1' : '0'); } catch (e) {}
    const d = cfg.data();
    if (M.on && d && (M.sel === null || M.sel >= d.nEl)) M.sel = 0;
    M.render();
  };
  M.setFine = function (on) { M.fineOn = !!on; M.render(); };

  // Al final de cada cálculo (con pantalla)
  M.afterSolve = function (sel) {
    M.init();
    M.sig = cfg.sig();
    const d = cfg.data();
    M.sel = d ? Math.max(0, Math.min(d.nEl - 1, sel || 0)) : null;
    M._fine = null;
    M.render();
  };

  M.select = function (e, fromChart) {
    const d = cfg.data(); if (!d) return;
    M.sel = Math.max(0, Math.min(d.nEl - 1, e));
    M.render();
    if (!fromChart && cfg.onSelect) { try { cfg.onSelect(M.sel); } catch (err) { console.warn(err); } }
    const row = document.querySelector(`#${p}DiscTable tr[data-e="${M.sel}"]`);
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  };
  // Elemento que contiene x (clic en un gráfico)
  M.selectX = function (x, fromChart) {
    const d = cfg.data(); if (!d || !M.on) return;
    let e = 0; while (e < d.nEl - 1 && x > d.xN[e + 1] + 1e-12) e++;
    M.select(e, fromChart);
  };

  M.render = function () {
    M.init();
    const d = cfg.data();
    const card = $('DiscCard');
    if (card) card.style.display = (M.on && d) ? '' : 'none';
    const mt = document.getElementById((cfg.mobP || p) + 'MobTabM');
    if (mt) {
      mt.hidden = !(M.on && d);
      const mod = document.getElementById(cfg.modId);
      if (mt.hidden && mod && mod.classList.contains('mob-malla') && typeof mobTab === 'function') mobTab(cfg.mobP || p, 'res');
    }
    const fw = $('FineWrap'); if (fw) fw.style.display = M.on ? '' : 'none';
    const fn = $('FineN'); if (fn) fn.textContent = 'n = ' + M.fineN();
    const fl = $('FineLeg'); if (fl) fl.style.display = (M.on && M.fineOn) ? '' : 'none';
    const fl2 = $('FineLegN'); if (fl2) fl2.textContent = M.fineN();
    M.refreshCharts();
    if (cfg.redraw) { try { cfg.redraw(); } catch (err) { console.warn(err); } }
    if (!M.on || !d) return;
    if (M.sel === null || M.sel >= d.nEl) M.sel = 0;
    const warn = $('DiscStale'); if (warn) warn.style.display = fresh() ? 'none' : '';
    M.drawMesh(); M.drawElem(); M.drawTable(); M.convDraw();
  };

  // ── Gráficos: líneas en los nodos obligatorios, banda del elemento, puntos en los nodos, malla fina ──
  M.decorate = function (id, chart) {
    if (!chart || !chart.options || !chart.options.plugins) return;
    const anns = chart.options.plugins.annotation.annotations;
    Object.keys(anns).forEach(k => { if (k.startsWith('disc')) delete anns[k]; });
    const fi = chart.data.datasets.findIndex(q => q._fine);
    if (fi >= 0) chart.data.datasets.splice(fi, 1);
    const d = cfg.data();
    if (!M.on || !d || !fresh()) return;
    if (M.fineOn && cfg.fineIds.includes(id)) {
      const c = M.fineCore();
      const pts = c ? cfg.fineSeries(id, c) : null;
      if (pts && pts.length) chart.data.datasets.push({ _fine: true, label: 'malla fina', data: pts, borderColor: TH.c('txt2'), borderWidth: 1.3,
        borderDash: [5, 4], pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0, fill: false, tension: 0 });
    }
    const xN = d.xN;
    cfg.forced(xN).forEach((_, i) => {
      anns['discN' + i] = { type: 'line', xMin: xN[i], xMax: xN[i], borderColor: TH.rgba('acc', 0.35), borderWidth: 1, drawTime: 'beforeDatasetsDraw' };
    });
    if (M.sel !== null && M.sel < d.nEl)
      anns['discSel'] = { type: 'box', xMin: xN[M.sel], xMax: xN[M.sel + 1], backgroundColor: TH.rgba('acc', 0.12), borderWidth: 0, drawTime: 'beforeDatasetsDraw' };
  };
  M.pointR = function (id) {
    const d = cfg.data();
    if (!M.on || !d || !cfg.pointIds.includes(id) || !fresh()) return 0;
    return d.nEl > 120 ? 1.4 : 2.6;
  };
  M.refreshCharts = function () {
    const ch = cfg.charts();
    cfg.chartIds.forEach(id => { const c = ch[id]; if (!c) return; M.decorate(id, c); try { c.update('none'); } catch (e) {} });
  };

  // ── Esquema de la malla (SVG): franja de elementos, nodos, números y nodos obligatorios ──
  M.drawMesh = function () {
    const host = $('DiscMesh'), d = cfg.data();
    if (!host || !d) return;
    const { xN, nEl } = d, L = xN[nEl];
    const W = Math.max(320, host.clientWidth || 900);
    const X0 = 30, X1 = W - 30, sx = x => X0 + (X1 - X0) * x / L;
    const forced = cfg.forced(xN);
    const Hmax = W < 520 ? 12 : 15;
    const yN = 14, yb = 26 + Hmax + 4, ye = yb + Hmax + 17, yf = ye + 15, H = yf + 34;
    const o = [], f1 = v => v.toFixed(1);
    const T = (x, y, s, fill, size, w, anchor) => o.push(`<text x="${f1(x)}" y="${f1(y)}" fill="${fill}" font-family="Geist Mono,monospace" font-size="${size}" font-weight="${w || 400}" text-anchor="${anchor || 'middle'}">${s}</text>`);
    const sel = M.sel;
    if (sel !== null && sel < nEl) o.push(`<rect x="${f1(sx(xN[sel]))}" y="${yN + 4}" width="${f1(sx(xN[sel + 1]) - sx(xN[sel]))}" height="${f1(ye + 6 - yN - 4)}" fill="${TH.rgba('acc', 0.12)}"/>`);
    for (let e = 0; e < nEl; e++) {
      const h = Math.max(3, Math.min(1, Math.max(0.2, cfg.stripH(e))) * Hmax), xa = sx(xN[e]), xb = sx(xN[e + 1]);
      o.push(`<rect x="${f1(xa)}" y="${f1(yb - h)}" width="${f1(Math.max(0.5, xb - xa))}" height="${f1(2 * h)}" fill="${e % 2 ? TH.c('beamfill2') : TH.c('beamfill')}" stroke="${TH.c('beam')}" stroke-width=".8"/>`);
      if (e === sel) o.push(`<rect x="${f1(xa)}" y="${f1(yb - h)}" width="${f1(Math.max(0.5, xb - xa))}" height="${f1(2 * h)}" fill="none" stroke="${TH.c('acc')}" stroke-width="2"/>`);
      o.push(`<rect x="${f1(xa)}" y="${f1(yb - Hmax - 2)}" width="${f1(Math.max(1, xb - xa))}" height="${f1(2 * Hmax + 4)}" fill="transparent" style="cursor:pointer" onclick="${self}.select(${e})"><title>Elemento ${e + 1} · nodos ${e + 1}–${e + 2}</title></rect>`);
    }
    o.push(`<line x1="${X0 - 6}" y1="${yb}" x2="${X1 + 6}" y2="${yb}" stroke="var(--txt3)" stroke-width=".8" stroke-dasharray="12 3 2 3" pointer-events="none"/>`);
    const minDx = Math.min(...Array.from({ length: nEl }, (_, e) => sx(xN[e + 1]) - sx(xN[e])));
    const stepN = Math.max(1, Math.ceil(18 / Math.max(minDx, 0.1)));
    for (let i = 0; i <= nEl; i++) {
      const X = sx(xN[i]), f = forced.has(i);
      if (f || minDx >= 3) o.push(`<line x1="${f1(X)}" y1="${yN + 6}" x2="${f1(X)}" y2="${ye - 10}" stroke="${f ? TH.c('acc') : TH.c('txt3')}" stroke-width="${f ? 1.2 : .7}" ${f ? '' : 'stroke-dasharray="2 2"'} pointer-events="none"/>`);
      if (f || minDx >= 5) o.push(`<circle cx="${f1(X)}" cy="${yb}" r="${f ? 2.8 : 2}" fill="${f ? TH.c('acc') : TH.c('txt2')}" pointer-events="none"/>`);
      if (f || i % stepN === 0 || (sel !== null && (i === sel || i === sel + 1))) T(X, yN, String(i + 1), f ? TH.c('acc') : TH.c('txt3'), 10.5, f ? 600 : 400);
    }
    for (let e = 0; e < nEl; e++) {
      const Xm = (sx(xN[e]) + sx(xN[e + 1])) / 2;
      if (e === sel) {
        const w = 8 + 6.5 * String(e + 1).length;
        o.push(`<rect x="${f1(Xm - w / 2)}" y="${ye - 11}" width="${w}" height="15" rx="3" fill="var(--acc)"/>`);
        T(Xm, ye, String(e + 1), '#121517', 10.5, 600);
      } else if ((e + 1) % stepN === 0 || stepN === 1) {
        if (sel === null || Math.abs(e - sel) * minDx > 16) T(Xm, ye, String(e + 1), TH.c('txt2'), 10.5);
      }
    }
    const lastEnd = [-1e9, -1e9];
    [...forced.keys()].sort((a, b) => a - b).forEach(i => {
      const X = sx(xN[i]);
      o.push(`<path d="M${f1(X)},${yf - 9} l4.5,4.5 l-4.5,4.5 l-4.5,-4.5 Z" fill="var(--acc)"/>`);
      const lab = forced.get(i).map(a => a.lab).join(' · ');
      const w = lab.length * 6.6, x0 = X - w / 2;
      const row = x0 >= lastEnd[0] + 4 ? 0 : x0 >= lastEnd[1] + 4 ? 1 : 0;
      const anchor = X - w / 2 < 2 ? 'start' : X + w / 2 > W - 2 ? 'end' : 'middle';
      const xl = anchor === 'start' ? X - 4 : anchor === 'end' ? X + 4 : X;
      T(xl, yf + 12 + row * 12, _mEsc(lab), TH.c('acc'), 10.5, 500, anchor);
      lastEnd[row] = X + w / 2;
    });
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Malla de ${nEl} elementos y ${nEl + 1} nodos" style="display:block;max-width:100%">${o.join('')}</svg>`;
    const st = $('DiscStats'); if (st) st.textContent = `${nEl} elementos · ${nEl + 1} nodos · ${forced.size} obligatorios`;
  };

  // ── Elemento elegido ──
  M.drawElem = function () {
    const host = $('DiscElem'), d = cfg.data();
    if (!host || !d || M.sel === null) return;
    const e = M.sel, { xN, nEl } = d, forced = cfg.forced(xN);
    const motivo = i => forced.has(i) ? ` <span style="color:var(--acc)">◆ ${_mEsc(forced.get(i).map(a => a.lab).join(' · '))}</span>` : '';
    const row = (k, v) => `<div class="ir"><span class="ik">${k}</span><span class="iv" style="color:var(--txt)">${v}</span></div>`;
    const par = ([sym, col, a, b, unit]) => `<tr><td style="color:${col};font-style:italic">${sym}</td><td>${_mFmt(a)}</td><td>${_mFmt(b)}</td><td class="tdisc-u">${unit}</td></tr>`;
    host.innerHTML = `
      <div class="tdisc-elem-head">
        <span class="tdisc-elem-title">ELEMENTO ${e + 1} <span style="color:var(--txt3)">DE ${nEl}</span></span>
        <span class="tdisc-nav"><button type="button" class="btn btn-g" onclick="${self}.select(${self}.sel-1)" ${e === 0 ? 'disabled' : ''} aria-label="Elemento anterior">‹</button><button type="button" class="btn btn-g" onclick="${self}.select(${self}.sel+1)" ${e === nEl - 1 ? 'disabled' : ''} aria-label="Elemento siguiente">›</button></span>
      </div>
      ${row('x', `${_mX(xf(xN[e]))} → ${_mX(xf(xN[e + 1]))} ${cfg.xu()}`)}
      ${row('Longitud l<sub>e</sub>', `${_mX(xf(xN[e + 1] - xN[e]))} ${cfg.xu()}`)}
      ${cfg.elem(e).map(r => row(r[0], r[1])).join('')}
      <table class="tdisc-ij">
        <thead><tr><th></th><th>nodo ${e + 1} (i)${motivo(e)}</th><th>nodo ${e + 2} (j)${motivo(e + 1)}</th><th></th></tr></thead>
        <tbody>${cfg.ends(e).map(par).join('')}</tbody>
      </table>`;
  };

  // ── Tabla de elementos y CSV ──
  M.rows = function () { const d = cfg.data(); return d ? Array.from({ length: d.nEl }, (_, e) => cfg.row(e)) : []; };
  M.drawTable = function () {
    const host = $('DiscTable'); if (!host || !cfg.data()) return;
    const th = cfg.head().map(h => `<th>${h[0]}<span>${h[1]}</span></th>`).join('');
    const body = M.rows().map((r, e) => `<tr data-e="${e}" class="${e === M.sel ? 'on' : ''}" onclick="${self}.select(${e})">` +
      r.map((v, k) => `<td>${k < 2 ? v : k < 5 ? _mX(v) : _mFmt(v)}</td>`).join('') + '</tr>').join('');
    host.innerHTML = `<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`;
  };
  M.csv = function () {
    if (!cfg.data()) return;
    const rows = M.rows().map(r => r.map((v, k) => k < 2 ? v : (+v).toPrecision(8)));
    downloadText(cfg.csvName, toCSV(cfg.csvHead(), rows), 'text/csv');
  };

  // Nodos y elemento elegido sobre el esquema del módulo (SVG)
  M.overlay = function (sx, yTop, yBot) {
    const d = cfg.data();
    if (!M.on || !d || !fresh()) return '';
    const { xN, nEl } = d, forced = cfg.forced(xN);
    const dxMin = Math.min(...Array.from({ length: nEl }, (_, e) => sx(xN[e + 1]) - sx(xN[e])));
    let o = '';
    for (let i = 0; i <= nEl; i++) {
      const f = forced.has(i);
      if (!f && dxMin < 3) continue;
      o += DGSym.line(sx(xN[i]), yTop - 4, sx(xN[i]), yBot + 4, f ? TH.rgba('acc', 0.85) : TH.rgba('txt', 0.30), f ? 1.2 : 0.7, f ? '' : 'stroke-dasharray="2 2"');
    }
    if (M.sel !== null && M.sel < nEl) {
      const xa = sx(xN[M.sel]), xb = sx(xN[M.sel + 1]);
      o += `<rect x="${xa.toFixed(1)}" y="${(yTop - 2).toFixed(1)}" width="${(xb - xa).toFixed(1)}" height="${(yBot - yTop + 4).toFixed(1)}" fill="${TH.rgba('acc', 0.14)}" stroke="${TH.c('acc')}" stroke-width="1.6"/>`;
    }
    return o;
  };

  // ── Malla fina y convergencia ──
  M.fineN = () => Math.min(400, Math.max(40, 4 * cfg.getN()));
  M.fineCore = function () {
    if (!fresh()) return null;
    const n = M.fineN();
    if (M._fine && M._fine.sig === M.sig && M._fine.n === n) return M._fine.core;
    let core = null;
    try { core = cfg.core(n); } catch (err) { core = null; }
    M._fine = { sig: M.sig, n, core: core && !core.err ? core : null };
    return M._fine.core;
  };

  M.convRun = function () {
    if (!cfg.data()) return;
    const btn = $('ConvBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Calculando…'; }
    setTimeout(() => {
      try {
        const nCur = cfg.getN(), ns0 = cfg.nSegs();
        let ns = _MALLA_N.filter(n => n * ns0 <= 1600);
        if (!ns.includes(nCur) && nCur * ns0 <= 1600) ns.push(nCur);
        ns = [...new Set(ns)].sort((a, b) => a - b);
        const rows = [];
        for (const n of ns) {
          const c = cfg.core(n);
          if (!c || c.err) throw new Error((c && c.err) || 'No se pudo resolver con n = ' + n + '.');
          const r = { n, nEl: c.nEl };
          cfg.conv.forEach(q => { r[q.k] = q.val(c); });
          rows.push(r);
        }
        M._conv = { sig: cfg.sigNoN(), rows, nRef: ns[ns.length - 1] };
      } catch (err) {
        M._conv = { sig: cfg.sigNoN(), error: String(err.message || err) };
      }
      if (btn) { btn.disabled = false; btn.textContent = 'Recalcular con n = 1 … 80'; }
      M.convDraw();
    }, 30);
  };

  M.convDraw = function () {
    const out = $('ConvOut'), csv = $('ConvCsv');
    if (!out) return;
    const C = M._conv;
    if (!C) { out.innerHTML = ''; if (csv) csv.style.display = 'none'; return; }
    if (C.sig !== cfg.sigNoN()) {
      out.innerHTML = '<p class="tdisc-note" style="color:var(--orange)">Los datos cambiaron: volvé a calcular la convergencia.</p>';
      if (csv) csv.style.display = 'none';
      return;
    }
    if (C.error) { out.innerHTML = `<p class="tdisc-note" style="color:var(--red)">${_mEsc(C.error)}</p>`; if (csv) csv.style.display = 'none'; return; }
    const { rows, nRef } = C, nCur = cfg.getN(), ref = rows[rows.length - 1];
    const th = ['Elem./seg.', 'Elementos', ...cfg.conv.flatMap(q => [`${q.lab} [${q.unit()}]`, 'Δ'])].map(h => `<th>${h}</th>`).join('');
    const body = rows.map(r => {
      const last = r.n === nRef;
      const cells = [r.n, r.nEl, ...cfg.conv.flatMap(q => [_mFmt(q.show(r[q.k])), last ? 'ref.' : _mPct(_mRel(r[q.k], ref[q.k]))])];
      return `<tr class="${r.n === nCur ? 'on' : ''}">${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
    }).join('');
    const errs = rows.slice(0, -1).flatMap(r => cfg.conv.map(q => Math.abs(_mRel(r[q.k], ref[q.k]))));
    const maxErr = errs.length ? Math.max(...errs) : 0;
    const nota = maxErr < 1e-6 ? cfg.exactNote
      : `Referencia: la malla más fina (n = ${nRef} por segmento). La fila resaltada es la malla actual (n = ${nCur}). ${cfg.convHint || ''}`;
    out.innerHTML = `
      <div class="tconv-grid">
        <div class="tdisc-table tconv-table"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>
        <figure class="tconv-fig">${maxErr < 1e-6 ? '' : M.convPlot(rows, ref, nCur)}</figure>
      </div>
      <p class="tdisc-note">${nota}</p>`;
    if (csv) csv.style.display = '';
  };

  M.convPlot = function (rows, ref, nCur) {
    const W = 400, H = 240, x1 = W - 14, y0 = 16, y1 = H - 42, ord = cfg.slope || 2;
    const pts = rows.slice(0, -1);
    const series = cfg.conv.filter(q => q.plot).map(q => ({ key: q.k, col: TH.c(q.col), lab: q.lab }));
    const errs = [];
    series.forEach(s => pts.forEach(r => { const e = Math.abs(_mRel(r[s.key], ref[s.key])); if (e > 1e-7 && isFinite(e)) errs.push(e); }));
    if (!errs.length || !pts.length) return '';
    const emin = Math.max(-5, Math.floor(Math.log10(Math.min(...errs)))), emax = Math.min(3, Math.ceil(Math.log10(Math.max(...errs))));
    const x0 = 22 + 6.4 * (emin < 0 ? 3 - emin : 5);   // lugar para el rótulo más largo («0,00001 %»)
    const nmin = pts[0].n, nmax = pts[pts.length - 1].n;
    const lx = n => x0 + (x1 - x0) * (Math.log10(n) - Math.log10(nmin)) / Math.max(1e-9, Math.log10(nmax) - Math.log10(nmin));
    const ly = e => y1 - (y1 - y0) * (Math.log10(e) - emin) / Math.max(1, emax - emin);
    const o = [];
    for (let k = emin; k <= emax; k++) {
      o.push(`<line x1="${x0}" y1="${ly(10 ** k).toFixed(1)}" x2="${x1}" y2="${ly(10 ** k).toFixed(1)}" stroke="var(--brdsolid)"/>`);
      const lab = k >= 0 ? (10 ** k) + ' %' : (10 ** k).toFixed(-k).replace('.', ',') + ' %';
      o.push(`<text x="${x0 - 6}" y="${(ly(10 ** k) + 4).toFixed(1)}" fill="var(--txt3)" font-size="10.5" text-anchor="end" font-family="Geist Mono,monospace">${lab}</text>`);
    }
    pts.forEach(r => {
      o.push(`<line x1="${lx(r.n).toFixed(1)}" y1="${y1}" x2="${lx(r.n).toFixed(1)}" y2="${y1 + 4}" stroke="var(--txt3)"/>`);
      o.push(`<text x="${lx(r.n).toFixed(1)}" y="${y1 + 16}" fill="var(--txt3)" font-size="10.5" text-anchor="middle" font-family="Geist Mono,monospace">${r.n}</text>`);
    });
    o.push(`<text x="${(x0 + x1) / 2}" y="${H - 6}" fill="var(--txt3)" font-size="10.5" text-anchor="middle">elementos por segmento (escala log)</text>`);
    // pendiente de referencia (−ord) desde el primer punto con error de la primera serie
    const s0 = series[0];
    const p0 = s0 && pts.find(r => Math.abs(_mRel(r[s0.key], ref[s0.key])) > 1e-7);
    if (p0) {
      const e0 = Math.abs(_mRel(p0[s0.key], ref[s0.key])), eEnd = e0 * (p0.n / nmax) ** ord;
      if (eEnd > 10 ** emin && nmax > p0.n) {
        o.push(`<line x1="${lx(p0.n).toFixed(1)}" y1="${(ly(e0) - 12).toFixed(1)}" x2="${lx(nmax).toFixed(1)}" y2="${(ly(eEnd) - 12).toFixed(1)}" stroke="var(--txt3)" stroke-dasharray="4 3"/>`);
        const nM = Math.sqrt(p0.n * nmax), eM = e0 * (p0.n / nM) ** ord;
        o.push(`<text x="${(lx(nM) + 6).toFixed(1)}" y="${(ly(eM) - 20).toFixed(1)}" fill="var(--txt3)" font-size="10.5" text-anchor="start">pendiente −${ord}</text>`);
      }
    }
    series.forEach(s => {
      const all = pts.map(r => ({ n: r.n, e: Math.abs(_mRel(r[s.key], ref[s.key])) }));
      for (let k = 0; k + 1 < all.length; k++) {
        const a = all[k], b = all[k + 1];
        if (a.e > 1e-7 && b.e > 1e-7 && isFinite(a.e) && isFinite(b.e))
          o.push(`<line x1="${lx(a.n).toFixed(1)}" y1="${ly(a.e).toFixed(1)}" x2="${lx(b.n).toFixed(1)}" y2="${ly(b.e).toFixed(1)}" stroke="${s.col}" stroke-width="1.8"/>`);
      }
      all.filter(q => q.e > 1e-7 && isFinite(q.e)).forEach(q => o.push(`<circle cx="${lx(q.n).toFixed(1)}" cy="${ly(q.e).toFixed(1)}" r="${q.n === nCur ? 5 : 3}" fill="${q.n === nCur ? TH.c('acc') : TH.c('bg2')}" stroke="${q.n === nCur ? TH.c('acc') : s.col}" stroke-width="1.6"><title>${s.lab}, n = ${q.n}: ${_mPct(q.e)}</title></circle>`));
    });
    const leg = series.map((s, i) => `<g transform="translate(${x1 - 78 * series.length + i * 78},${y0 + 2})"><line x1="0" y1="0" x2="16" y2="0" stroke="${s.col}" stroke-width="2"/><text x="20" y="4" fill="var(--txt2)" font-size="10.5">${s.lab}</text></g>`).join('');
    const hayCero = series.some(s => pts.some(r => Math.abs(_mRel(r[s.key], ref[s.key])) <= 1e-7));
    return `<figcaption class="tdisc-note" style="margin:0 0 4px">Error respecto de la malla más fina${hayCero ? ' · sin punto = error 0 (exacto)' : ''}</figcaption>
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;display:block" role="img" aria-label="Error según los elementos por segmento, en escala logarítmica">${o.join('')}${leg}</svg>`;
  };

  M.convCSV = function () {
    const C = M._conv; if (!C || !C.rows) return;
    const ref = C.rows[C.rows.length - 1];
    const header = ['elem_por_segmento', 'elementos', ...cfg.conv.flatMap(q => [`${q.csv} [${q.unit()}]`, `dif_${q.csv} [%]`])];
    const rows = C.rows.map(r => [r.n, r.nEl, ...cfg.conv.flatMap(q => [(+q.show(r[q.k])).toPrecision(8), _mRel(r[q.k], ref[q.k]).toPrecision(6)])]);
    downloadText(cfg.csvConv, toCSV(header, rows), 'text/csv');
  };

  window.addEventListener('resize', () => { if (M.on && cfg.data()) M.drawMesh(); });
  MALLA[p] = M;
  return M;
}
