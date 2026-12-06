// ══════════════════════════════════════════════════════════════
// draw.js — Diagramas en SVG propio (reemplaza a Chart.js)
// Contenido:
//   · DGChart: dibuja un diagrama (x lineal, y con signo) a partir de una
//     configuración con la misma forma que usaban los módulos con Chart.js
//     (data.datasets, options.scales, options.plugins.annotation, onClick…),
//     así los módulos cambian lo mínimo. Soporta solo lo que usa la app.
//   · Estilo del rediseño: relleno suave + rayado vertical, saltos verticales,
//     eje en y = 0, rótulos con halo ubicados sin pisar la curva ni otros
//     rótulos, regla de x con marcas, lectura al pasar el mouse.
//   · DGChart.getChart(id), chart.toImage(w, h) para exportar a PNG.
// Colores: los que pasa cada módulo (TH.c / TH.rgba), resueltos a valores
// concretos, así el SVG también se puede serializar para exportar.
// ══════════════════════════════════════════════════════════════
const DGChart = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const registry = Object.create(null);
  let uid = 0;
  const FONT = "'Geist Mono',ui-monospace,monospace";
  const CW = 0.61;                       // ancho medio de un carácter de Geist Mono / tamaño de letra

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = v => (typeof v === 'number' ? v : parseFloat(v));
  const r1 = v => (Math.round(v * 10) / 10);

  // Marcas "lindas" (1, 2, 2,5, 5 × 10^k) entre a y b, a lo sumo maxN
  function niceTicks(a, b, maxN) {
    if (!(isFinite(a) && isFinite(b))) return [];
    if (a === b) return [a];
    const span = b - a, raw = span / Math.max(1, maxN - 1);
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    let step = p;
    for (const m of [1, 2, 2.5, 5, 10]) { if (m * p >= raw) { step = m * p; break; } }
    const out = [];
    for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  }
  function tickTxt(v, step) {
    const d = Math.max(0, Math.min(6, -Math.floor(Math.log10(Math.abs(step) || 1) + 1e-9)));
    const t = (+v.toFixed(d)).toString();
    return t.replace('.', ',').replace(/^-/, '\u2212');              // coma decimal y signo menos (SI)
  }
  function resolve(v, ctx) { return typeof v === 'function' ? v(ctx) : v; }

  // @font-face de Geist Mono como data URL (se arma una sola vez, al exportar)
  let _fontCSS = null;
  function fontCSS() {
    if (_fontCSS) return _fontCSS;
    _fontCSS = fetch('assets/fonts/GeistMono-Variable.woff2').then(r => r.ok ? r.blob() : null).then(b => b && new Promise(res => {
      const fr = new FileReader(); fr.onload = () => res(`@font-face{font-family:'Geist Mono';src:url(${fr.result}) format('woff2');font-weight:100 900}`); fr.onerror = () => res(''); fr.readAsDataURL(b);
    })).catch(() => '');
    return _fontCSS;
  }

  class Chart {
    constructor(el, config) {
      this.host = typeof el === 'string' ? document.getElementById(el) : el;
      this.id = (this.host && this.host.id) || ('dg' + (++uid));
      if (registry[this.id]) registry[this.id].destroy();
      this.config = config || {};
      this.data = this.config.data || { datasets: [] };
      this.options = this.config.options || {};
      if (!this.options.plugins) this.options.plugins = {};
      if (!this.options.plugins.annotation) this.options.plugins.annotation = { annotations: {} };
      if (!this.options.plugins.annotation.annotations) this.options.plugins.annotation.annotations = {};
      this.uid = 'dg' + (++uid);
      this._build();
      registry[this.id] = this;
      this.render();
    }

    // ── estructura: <svg> + capa de lectura + globo de lectura ──
    _build() {
      const h = this.host;
      h.classList.add('dg-host');
      h.innerHTML = '';
      this.svg = document.createElementNS(NS, 'svg');
      this.svg.setAttribute('class', 'dg-svg');
      this.svg.setAttribute('role', 'img');
      this.canvas = this.svg;                         // compatibilidad: ci.canvas.style.cursor
      h.appendChild(this.svg);
      this.tip = document.createElement('div');
      this.tip.className = 'dg-tip';
      this.tip.style.display = 'none';
      h.appendChild(this.tip);
      this._onMove = e => this._hover(e);
      this._onLeave = () => this._hideHover();
      this._onClick = e => { const f = this.options.onClick; if (f) f(e, [], this); };
      this.svg.addEventListener('mousemove', this._onMove);
      this.svg.addEventListener('mouseleave', this._onLeave);
      this.svg.addEventListener('click', this._onClick);
      if (window.ResizeObserver) {
        this._ro = new ResizeObserver(() => { const w = this.host.clientWidth; if (w && w !== this._w) this.render(); });
        this._ro.observe(h);
      }
    }

    destroy() {
      if (this._ro) this._ro.disconnect();
      this.svg.removeEventListener('mousemove', this._onMove);
      this.svg.removeEventListener('mouseleave', this._onLeave);
      this.svg.removeEventListener('click', this._onClick);
      if (this.host) this.host.innerHTML = '';
      if (registry[this.id] === this) delete registry[this.id];
    }

    update() { this.render(); }

    // ── escalas ──
    _scales(W, H) {
      const sx = (this.options.scales && this.options.scales.x) || {};
      const sy = (this.options.scales && this.options.scales.y) || {};
      const ds = this.data.datasets || [];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, anyFill = false;
      ds.forEach(d => {
        if (d.fill) anyFill = true;
        (d.data || []).forEach(p => {
          const x = num(p.x), y = num(p.y);
          if (isFinite(x)) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
          if (isFinite(y)) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
        });
      });
      if (sx.min !== undefined && isFinite(sx.min)) x0 = +sx.min;
      if (sx.max !== undefined && isFinite(sx.max)) x1 = +sx.max;
      if (!(x1 > x0)) { x1 = x0 + 1; }
      let fixed = false;
      if (sy.min !== undefined && isFinite(sy.min)) { y0 = +sy.min; fixed = true; }
      if (sy.max !== undefined && isFinite(sy.max)) { y1 = +sy.max; fixed = true; }
      if (sy.suggestedMax !== undefined && isFinite(sy.suggestedMax)) y1 = Math.max(y1, +sy.suggestedMax);
      if (!isFinite(y0) || !isFinite(y1)) { y0 = -1; y1 = 1; }
      if (!fixed && anyFill) { y0 = Math.min(0, y0); y1 = Math.max(0, y1); }   // el eje y = 0 siempre a la vista
      if (y1 === y0) { const d = Math.abs(y0) * 0.05 || 1; y0 -= d; y1 += d; }
      const yt = niceTicks(y0, y1, (sy.ticks && sy.ticks.maxTicksLimit) || 5);
      if (!fixed && yt.length >= 2) {               // se ajusta a las marcas, con aire para los rótulos
        const step = yt[1] - yt[0];
        y0 = Math.min(y0, yt[0]); y1 = Math.max(y1, yt[yt.length - 1]);
        const pad = (y1 - y0) * 0.14;
        if (y1 > 0 || y0 >= 0) y1 += pad; if (y0 < 0) y0 -= pad;
        void step;
      }
      const ytk = niceTicks(y0, y1, (sy.ticks && sy.ticks.maxTicksLimit) || 5);
      const ytxt = ytk.map(v => (sy.ticks && sy.ticks.callback) ? sy.ticks.callback(v) : tickTxt(v, ytk.length > 1 ? ytk[1] - ytk[0] : 1));
      const lay = this.options.layout || {};
      const left = lay.padLeft || (12 + Math.max(2, ...ytxt.map(s => String(s).length)) * 10 * CW);   // padLeft: alinea con el esquema
      const P = { l: left, r: W - (lay.padRight || 14), t: 10, b: H - 24 };
      const rev = !!sy.reverse;
      const X = x => P.l + (P.r - P.l) * (x - x0) / (x1 - x0);
      const Y = y => rev ? P.t + (P.b - P.t) * (y - y0) / (y1 - y0) : P.b - (P.b - P.t) * (y - y0) / (y1 - y0);
      const xtk = niceTicks(x0, x1, (sx.ticks && sx.ticks.maxTicksLimit) || 6).filter(v => v >= x0 - 1e-12 && v <= x1 + 1e-12);
      const xtxt = xtk.map(v => (sx.ticks && sx.ticks.callback) ? sx.ticks.callback(v) : tickTxt(v, xtk.length > 1 ? xtk[1] - xtk[0] : 1));
      return { x0, x1, y0, y1, X, Y, P, xtk, xtxt, ytk, ytxt, rev };
    }

    // Puntos de un dataset ya escalados, con los escalones resueltos
    _path(d, S) {
      const pts = (d.data || []).map(p => [S.X(num(p.x)), S.Y(num(p.y)), num(p.y)]).filter(p => isFinite(p[0]) && isFinite(p[1]));
      const st = d.stepped;
      if (!st || pts.length < 2) return pts;
      const out = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (st === 'after') out.push([a[0], b[1], b[2]]); else if (st === 'middle') { const m = (a[0] + b[0]) / 2; out.push([m, a[1], a[2]], [m, b[1], b[2]]); }
        else out.push([b[0], a[1], a[2]]);
        out.push(b);
      }
      return out;
    }

    render() {
      const W = this.host.clientWidth, H = this.host.clientHeight || 180;
      this._w = W;
      if (!W) return;                               // oculto: se dibuja al aparecer (ResizeObserver)
      const { markup, S } = this._markup(W, H, false);
      this._S = S;
      this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      this.svg.setAttribute('width', W);
      this.svg.setAttribute('height', H);
      this.svg.setAttribute('font-family', FONT);
      this.svg.innerHTML = markup;
      this._hoverG = this.svg.querySelector('.dg-hover');
    }

    // Arma el contenido del SVG para un tamaño dado (pantalla o exportación)
    _markup(W, H, forExport) {
      const S = this._scales(W, H);
      const { X, Y, P } = S;
      const o = [];
      const bg = TH.c('bg2'), ink = TH.c('txt'), ink3 = TH.c('txt3');
      const anns = Object.entries(this.options.plugins.annotation.annotations || {}).filter(([, a]) => a && a.display !== false);
      const ds = this.data.datasets || [];
      // patrones de rayado
      o.push('<defs>');
      ds.forEach((d, i) => {
        const c = d.borderColor || ink;
        o.push(`<pattern id="${this.uid}h${i}" width="6" height="6" patternUnits="userSpaceOnUse"><line x1="3" y1="0" x2="3" y2="6" stroke="${c}" stroke-width="1" opacity=".38"/></pattern>`);
      });
      o.push(`<clipPath id="${this.uid}c"><rect x="${P.l}" y="${P.t - 2}" width="${P.r - P.l}" height="${P.b - P.t + 4}"/></clipPath></defs>`);
      // cuadrícula
      S.ytk.forEach(v => o.push(`<line x1="${P.l}" x2="${P.r}" y1="${r1(Y(v))}" y2="${r1(Y(v))}" stroke="${TH.rgba('txt', 0.05)}"/>`));
      S.xtk.forEach(v => o.push(`<line y1="${P.t}" y2="${P.b}" x1="${r1(X(v))}" x2="${r1(X(v))}" stroke="${TH.rgba('txt', 0.035)}"/>`));
      // anotaciones de fondo (banda y líneas de nodos)
      const drawAnn = (a) => {
        if (a.type === 'box') {
          const xa = X(num(a.xMin)), xb = X(num(a.xMax));
          o.push(`<rect x="${r1(Math.min(xa, xb))}" y="${P.t}" width="${r1(Math.abs(xb - xa))}" height="${P.b - P.t}" fill="${a.backgroundColor || TH.rgba('acc', 0.12)}"/>`);
        } else if (a.type === 'line') {
          const dash = a.borderDash ? ` stroke-dasharray="${a.borderDash.join(' ')}"` : '';
          if (a.xMin !== undefined) { const x = r1(X(num(a.xMin))); o.push(`<line x1="${x}" x2="${x}" y1="${P.t}" y2="${P.b}" stroke="${a.borderColor || ink3}" stroke-width="${a.borderWidth || 1}"${dash}/>`); }
          else if (a.yMin !== undefined) { const y = r1(Y(num(a.yMin))); o.push(`<line x1="${P.l}" x2="${P.r}" y1="${y}" y2="${y}" stroke="${a.borderColor || ink3}" stroke-width="${a.borderWidth || 1}"${dash}/>`); }
        }
      };
      anns.filter(([, a]) => a.drawTime === 'beforeDatasetsDraw' || a.type === 'box').forEach(([, a]) => drawAnn(a));
      // eje y = 0
      if (S.y0 <= 0 && S.y1 >= 0) o.push(`<line x1="${P.l}" x2="${P.r}" y1="${r1(Y(0))}" y2="${r1(Y(0))}" stroke="${TH.rgba('txt', 0.45)}" stroke-width="1.1"/>`);
      // series
      const curveOcc = [];
      ds.forEach((d, i) => {
        const pts = this._path(d, S);
        if (!pts.length) return;
        const c = d.borderColor || ink;
        const line = pts.map((p, k) => (k ? 'L' : 'M') + r1(p[0]) + ',' + r1(p[1])).join(' ');
        if (d.fill) {
          const y0p = r1(Math.max(P.t, Math.min(P.b, Y(0))));
          const area = `M${r1(pts[0][0])},${y0p} ` + pts.map(p => 'L' + r1(p[0]) + ',' + r1(p[1])).join(' ') + ` L${r1(pts[pts.length - 1][0])},${y0p} Z`;
          o.push(`<g clip-path="url(#${this.uid}c)"><path d="${area}" fill="${c}" opacity=".09"/><path d="${area}" fill="url(#${this.uid}h${i})"/></g>`);
        }
        const dash = d.borderDash ? ` stroke-dasharray="${d.borderDash.join(' ')}"` : '';
        o.push(`<path d="${line}" fill="none" stroke="${c}" stroke-width="${d._fine ? 1.3 : 1.9}" stroke-linejoin="round" stroke-linecap="round"${dash} clip-path="url(#${this.uid}c)"/>`);
        if (i === 0) for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          curveOcc.push([Math.min(a[0], b[0]) - 2, Math.min(a[1], b[1]) - 3, Math.max(a[0], b[0]) + 2, Math.max(a[1], b[1]) + 3]);
        }
        // puntos (p. ej. extremos de elemento en la vista de malla)
        const pr = resolve(d.pointRadius, { dataset: d });
        if (pr && pr > 0) {
          const fill = d.pointBackgroundColor || bg, stroke = d.pointBorderColor || c;
          o.push('<g>' + (d.data || []).map(p => `<circle cx="${r1(X(num(p.x)))}" cy="${r1(Y(num(p.y)))}" r="${pr}" fill="${fill}" stroke="${stroke}" stroke-width="${d.pointBorderWidth || 1}"/>`).join('') + '</g>');
        }
      });
      // anotaciones encima de las series
      anns.filter(([, a]) => a.type === 'line' && a.drawTime !== 'beforeDatasetsDraw').forEach(([, a]) => drawAnn(a));
      // ejes y marcas
      o.push(`<line x1="${P.l}" x2="${P.l}" y1="${P.t}" y2="${P.b}" stroke="${TH.rgba('txt', 0.25)}"/>`);
      o.push(`<line x1="${P.l}" x2="${P.r}" y1="${P.b}" y2="${P.b}" stroke="${TH.rgba('txt', 0.25)}"/>`);
      S.ytk.forEach((v, k) => o.push(`<text x="${r1(P.l - 6)}" y="${r1(Y(v) + 3.5)}" text-anchor="end" font-size="10" fill="${ink3}">${esc(S.ytxt[k])}</text>`));
      S.xtk.forEach((v, k) => {
        const x = r1(X(v));
        o.push(`<line x1="${x}" x2="${x}" y1="${P.b}" y2="${P.b + 4}" stroke="${TH.rgba('txt', 0.35)}"/><text x="${x}" y="${P.b + 16}" text-anchor="middle" font-size="10" fill="${ink3}">${esc(S.xtxt[k])}</text>`);
      });
      // puntos con rótulo (máximos, extremos…), ubicados sin solaparse
      const placed = [];
      const hits = (bx) => {
        if (bx[0] < P.l + 1 || bx[2] > W - 2 || bx[1] < 1 || bx[3] > P.b - 1) return 1e6;
        let n = 0;
        for (const q of curveOcc) if (!(bx[2] < q[0] || bx[0] > q[2] || bx[3] < q[1] || bx[1] > q[3])) n++;
        for (const q of placed) if (!(bx[2] < q[0] || bx[0] > q[2] || bx[3] < q[1] || bx[1] > q[3])) n += 500;
        return n;
      };
      const pointAnns = anns.filter(([, a]) => a.type === 'point').sort((p, q) => ((q[1].label && q[1].label.hl) ? 1 : 0) - ((p[1].label && p[1].label.hl) ? 1 : 0));
      const d0 = (ds[0] && ds[0].data) || [];
      const allZero = d0.length > 0 && d0.every(p => num(p.y) === 0);   // diagrama nulo: sin rótulos "0,00"
      const seen = new Set();                                            // el mismo valor no se rotula dos veces
      pointAnns.forEach(([, a]) => {
        const px = X(num(a.xValue)), py = Y(num(a.yValue));
        if (!isFinite(px) || !isFinite(py)) return;
        const dot = `<circle cx="${r1(px)}" cy="${r1(py)}" r="${a.radius || 3.5}" fill="${a.backgroundColor || ink}" stroke="${a.borderColor || bg}" stroke-width="${a.borderWidth != null ? a.borderWidth : 1.5}"/>`;
        const lb = a.label;
        if (!(lb && lb.optional)) o.push(dot);            // el punto de un rótulo optativo va solo si el rótulo entra
        if (!lb || lb.display === false || !lb.content) return;
        const txt = Array.isArray(lb.content) ? lb.content.join(' · ') : String(lb.content);
        if (allZero || seen.has(txt)) return;
        seen.add(txt);
        const fs = 10.5, w = txt.length * fs * CW, hgt = fs + 3;
        const up = (lb.yAdjust || 0) <= 0;                 // preferencia del módulo: arriba (máximo) o abajo (mínimo)
        const visUp = S.rev ? !up : up;
        const cand = [[0, visUp ? -9 : 17, 'm'], [0, visUp ? 17 : -9, 'm'], [8, -9, 's'], [-8, -9, 'e'], [8, 17, 's'], [-8, 17, 'e'], [9, 4, 's'], [-9, 4, 'e']];
        let best = null;
        for (const [dx, dy, an] of cand) {
          const xl = an === 'm' ? px + dx - w / 2 : an === 's' ? px + dx : px + dx - w;
          const bx = [xl - 3, py + dy - hgt + 2, xl + w + 3, py + dy + 3];
          const hsc = hits(bx);
          if (!best || hsc < best.h) best = { h: hsc, dx, dy, an, bx };
          if (hsc === 0) break;
        }
        if (best.h >= 1e6) return;                           // no entra en ningún lado: se omite el rótulo
        if (lb.optional && best.h >= 500) return;           // rótulo secundario que pisaría otro: se omite
        if (lb.optional) o.push(dot);
        placed.push(best.bx);
        const anchor = best.an === 'm' ? 'middle' : best.an === 's' ? 'start' : 'end';
        if (lb.hl) {                                        // resaltado opaco: la curva no se ve a través del rótulo
          const rr = `x="${r1(best.bx[0])}" y="${r1(best.bx[1])}" width="${r1(best.bx[2] - best.bx[0])}" height="${r1(best.bx[3] - best.bx[1])}" rx="2"`;
          o.push(`<rect ${rr} fill="${bg}"/><rect ${rr} fill="${TH.rgba('acc', 0.24)}"/>`);
        }
        o.push(`<text x="${r1(px + best.dx)}" y="${r1(py + best.dy)}" text-anchor="${anchor}" font-size="${fs}" font-weight="500" fill="${ink}" stroke="${bg}" stroke-width="${lb.hl ? 0 : 4}" stroke-linejoin="round" paint-order="stroke">${esc(txt)}</text>`);
      });
      // rótulo del punto elegido (recuadro)
      anns.filter(([, a]) => a.type === 'label').forEach(([, a]) => {
        const px = X(num(a.xValue)), py = Y(num(a.yValue));
        const lines = Array.isArray(a.content) ? a.content : [String(a.content)];
        const fs = 10, w = Math.max(...lines.map(s => s.length)) * fs * CW + 14, hh = lines.length * 14 + 8;
        // cuatro lugares alrededor del punto; el primero que no tape un rótulo ni se salga
        const opts = [[px + 12, py - hh - 8], [px - 12 - w, py - hh - 8], [px + 12, py + 10], [px - 12 - w, py + 10]];
        let bx, by, bestS = Infinity;
        for (const [cx, cy] of opts) {
          const qx = Math.max(P.l + 2, Math.min(P.r - w, cx)), qy = Math.max(P.t, Math.min(P.b - hh, cy));
          let sc = (qx !== cx ? 50 : 0) + (qy !== cy ? 50 : 0);
          for (const q of placed) if (!(qx + w < q[0] || qx > q[2] || qy + hh < q[1] || qy > q[3])) sc += 100;
          if (sc < bestS) { bestS = sc; bx = qx; by = qy; }
          if (sc === 0) break;
        }
        o.push(`<g><rect x="${r1(bx)}" y="${r1(by)}" width="${r1(w)}" height="${hh}" rx="5" fill="${a.backgroundColor || bg}" stroke="${a.borderColor || ink3}"/>` +
          lines.map((s, k) => `<text x="${r1(bx + 7)}" y="${r1(by + 16 + k * 14)}" font-size="${fs}" fill="${a.color || ink}">${esc(s)}</text>`).join('') + '</g>');
      });
      // capa de lectura (cruz que sigue al mouse)
      if (!forExport) o.push(`<g class="dg-hover" style="display:none"><line class="dg-hl" y1="${P.t}" y2="${P.b}" stroke="${TH.rgba('txt', 0.35)}" stroke-dasharray="3 3"/><circle class="dg-hc" r="4" fill="${bg}" stroke-width="2"/></g>`);
      return { markup: o.join(''), S };
    }

    // Índice del punto más cercano en x del primer dataset (el que se elige con clic)
    _nearest(clientX) {
      const S = this._S, d = (this.data.datasets || [])[0];
      if (!S || !d || !d.data || !d.data.length) return -1;
      const rect = this.svg.getBoundingClientRect();
      const xs = (clientX - rect.left) * (this._w / (rect.width || this._w));
      let best = -1, bd = Infinity;
      d.data.forEach((p, i) => { const dx = Math.abs(S.X(num(p.x)) - xs); if (dx < bd - 1e-9) { bd = dx; best = i; } });
      return best;
    }
    getElementsAtEventForMode(evt) {
      const i = this._nearest(evt.clientX);
      return i < 0 ? [] : [{ datasetIndex: 0, index: i, element: null }];
    }

    _hover(e) {
      const i = this._nearest(e.clientX);
      const d = (this.data.datasets || [])[0];
      const onH = this.options.onHover;
      if (onH) try { onH(e, i >= 0 ? [{ index: i, datasetIndex: 0 }] : [], this); } catch (err) {}
      if (i < 0 || !this._hoverG) return this._hideHover();
      const p = d.data[i], S = this._S;
      const X = S.X(num(p.x)), Y = S.Y(num(p.y));
      this._hoverG.style.display = '';
      const l = this._hoverG.querySelector('.dg-hl'), c = this._hoverG.querySelector('.dg-hc');
      l.setAttribute('x1', r1(X)); l.setAttribute('x2', r1(X));
      c.setAttribute('cx', r1(X)); c.setAttribute('cy', r1(Y)); c.setAttribute('stroke', d.borderColor || TH.c('txt'));
      const tt = this.options.plugins.tooltip || {};
      if (tt.enabled === false) return;
      const cb = tt.callbacks || {};
      const item = { parsed: { x: num(p.x), y: num(p.y) }, dataIndex: i, datasetIndex: 0 };
      const title = cb.title ? cb.title([item]) : 'x = ' + num(p.x);
      const label = cb.label ? cb.label(item) : 'y = ' + num(p.y);
      this.tip.innerHTML = `<div class="dg-tip-t">${esc(title)}</div><div class="dg-tip-v">${esc(label)}</div>`;
      this.tip.style.display = '';
      const rect = this.svg.getBoundingClientRect(), k = rect.width / (this._w || rect.width);
      const tw = this.tip.offsetWidth;
      let left = X * k + 12;
      if (left + tw > rect.width - 4) left = X * k - 12 - tw;
      this.tip.style.left = Math.max(2, left) + 'px';
      this.tip.style.top = Math.max(2, Y * k - 44) + 'px';
    }
    _hideHover() {
      if (this._hoverG) this._hoverG.style.display = 'none';
      this.tip.style.display = 'none';
      const onH = this.options.onHover;
      if (onH) try { onH(null, [], this); } catch (e) {}
    }

    // Imagen del diagrama (para exportar a PNG), dibujada de nuevo al tamaño pedido
    // y con Geist Mono incrustada (un SVG dentro de <img> no ve las letras de la página).
    async toImage(w, h) {
      const { markup } = this._markup(w, h, true);
      const css = await fontCSS();
      const svg = `<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${esc(FONT)}">` +
        (css ? `<style>${css}</style>` : '') + markup + '</svg>';
      const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
    }
  }

  // Imagen de un <svg> cualquiera (p. ej. el esquema) con Geist Mono incrustada
  Chart.svgToImage = async (svgEl, w, h) => {
    const css = await fontCSS();
    const c = svgEl.cloneNode(true);
    c.setAttribute('xmlns', NS); c.setAttribute('width', w); c.setAttribute('height', h);
    if (css) { const st = document.createElementNS(NS, 'style'); st.textContent = css; c.insertBefore(st, c.firstChild); }
    const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c));
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  };
  Chart.getChart = (idOrEl) => {
    const id = typeof idOrEl === 'string' ? idOrEl : (idOrEl && idOrEl.id);
    return registry[id] || null;
  };
  Chart._registry = registry;
  Chart.niceTicks = niceTicks;

  // ── Diagrama a pantalla completa, con zoom ──
  // Se dibuja otra instancia del mismo diagrama (mismos datos y anotaciones, sin los clics de la app)
  // dentro de una caja con desplazamiento. Acercar = dibujarlo más grande: las letras quedan del mismo
  // tamaño y la curva gana detalle. Ctrl + rueda o pellizco acercan; arrastrar mueve; doble clic alterna.
  let Z = null;
  function zoomClose() {
    if (!Z) return;
    const z = Z; Z = null;
    try { z.chart.destroy(); } catch (e) {}
    document.removeEventListener('keydown', z.onKey, true);
    window.removeEventListener('resize', z.onResize);
    z.ov.remove();
    document.body.style.overflow = z.prevOverflow;
    if (z.back && z.back.focus) z.back.focus();
  }
  Chart.zoomClose = zoomClose;
  Chart.zoom = (id, title, back) => {
    const src = registry[id];
    if (!src) return;
    zoomClose();
    const ov = document.createElement('div');
    ov.className = 'dgz'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Diagrama a pantalla completa' + (title ? ': ' + title : ''));
    ov.innerHTML = `<div class="dgz-hd"><span class="dgz-t"></span><span class="dgz-btns">` +
      `<button type="button" class="dgz-b" data-a="out" aria-label="Alejar">−</button><span class="dgz-pct" aria-live="polite">100 %</span>` +
      `<button type="button" class="dgz-b" data-a="in" aria-label="Acercar">+</button>` +
      `<button type="button" class="dgz-b" data-a="fit">Ajustar</button>` +
      `<button type="button" class="dgz-b" data-a="close">Cerrar (Esc)</button></span></div>` +
      `<div class="dgz-bd" tabindex="-1"><div class="dgz-host"></div></div><p class="dgz-help">Ctrl + rueda o pellizco para acercar · arrastrá para moverte · doble clic: acercar / ver todo</p>`;
    ov.querySelector('.dgz-t').textContent = title || '';
    document.body.appendChild(ov);
    const bd = ov.querySelector('.dgz-bd'), host = ov.querySelector('.dgz-host'), pct = ov.querySelector('.dgz-pct');
    const o = src.options || {}, plug = o.plugins || {};
    const opts = Object.assign({}, o, { onClick: null, onHover: null, layout: {}, plugins: Object.assign({}, plug) });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let z = 1, baseW = 0, baseH = 0;
    const chart = new Chart(host, { data: src.data, options: opts });
    const base = () => { baseW = Math.max(280, bd.clientWidth - 24); baseH = Math.max(200, Math.min(bd.clientHeight - 24, baseW * 0.62)); };
    const setZ = (nz, fx, fy) => {
      nz = Math.max(1, Math.min(8, nz));
      const r = bd.getBoundingClientRect();
      if (fx === undefined) { fx = r.width / 2; fy = r.height / 2; }
      const k = nz / z, sl = (bd.scrollLeft + fx) * k - fx, st = (bd.scrollTop + fy) * k - fy;
      z = nz;
      host.style.width = Math.round(baseW * z) + 'px'; host.style.height = Math.round(baseH * z) + 'px';
      chart.render();
      bd.scrollLeft = sl; bd.scrollTop = st;
      pct.textContent = Math.round(z * 100) + ' %';
    };
    base(); setZ(1);
    // ctrl + rueda (también el pellizco del touchpad)
    bd.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = bd.getBoundingClientRect();
      setZ(z * Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    // arrastrar con el mouse para moverse; pellizco con dos dedos
    const pts = new Map(); let drag = null, pinch = null;
    bd.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], r = bd.getBoundingClientRect();
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z, fx: (a[0] + b[0]) / 2 - r.left, fy: (a[1] + b[1]) / 2 - r.top }; drag = null;
      } else if (e.pointerType === 'mouse' && e.button === 0) { drag = { x: e.clientX, y: e.clientY, sl: bd.scrollLeft, st: bd.scrollTop }; bd.classList.add('drag'); }
    });
    bd.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; setZ(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / (pinch.d || 1), pinch.fx, pinch.fy); }
      else if (drag) { bd.scrollLeft = drag.sl - (e.clientX - drag.x); bd.scrollTop = drag.st - (e.clientY - drag.y); }
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { drag = null; bd.classList.remove('drag'); } };
    bd.addEventListener('pointerup', up); bd.addEventListener('pointercancel', up); bd.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') up(e); });
    bd.addEventListener('dblclick', e => { const r = bd.getBoundingClientRect(); setZ(z > 1.05 ? 1 : 2.5, e.clientX - r.left, e.clientY - r.top); });
    ov.querySelector('.dgz-btns').addEventListener('click', e => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      const act = a.dataset.a;
      if (act === 'in') setZ(z * 1.5); else if (act === 'out') setZ(z / 1.5); else if (act === 'fit') setZ(1); else zoomClose();
    });
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zoomClose(); }
      else if ((e.key === '+' || e.key === '=') && !e.ctrlKey) { e.preventDefault(); setZ(z * 1.5); }
      else if (e.key === '-' && !e.ctrlKey) { e.preventDefault(); setZ(z / 1.5); }
      else if (e.key === '0') setZ(1);
      else if (e.key === 'Tab') {                    // el foco queda dentro
        const f = [...ov.querySelectorAll('button')], i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    };
    const onResize = () => { base(); setZ(z); };
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    Z = { ov, chart, onKey, onResize, back, prevOverflow };
    ov.querySelector('[data-a="close"]').focus();
  };
  // Agrega el botón de pantalla completa a cada tarjeta de diagrama (.cc con .ct y .dg-host)
  Chart.addZoomButtons = (root = document) => {
    root.querySelectorAll('.cc').forEach(cc => {
      const ct = cc.querySelector('.ct'), host = cc.querySelector('.dg-host');
      if (!ct || !host || !host.id || ct.querySelector('.dgz-open')) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'dgz-open';
      const name = () => ct.textContent.replace(/\s+/g, ' ').trim();
      b.setAttribute('aria-label', 'Ver el diagrama a pantalla completa');
      b.title = 'Pantalla completa';
      b.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1,5V1h4M9,1h4v4M13,9v4H9M5,13H1V9" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
      b.addEventListener('click', () => Chart.zoom(host.id, name(), b));
      ct.appendChild(b);
    });
  };
  return Chart;
})();

// ══════════════════════════════════════════════════════════════
// DGSym — símbolos de los esquemas (SVG en texto) y ubicador de rótulos
// Portados de los generadores del lienzo de diseño (gen_casos.py,
// gen_resortes.py). Todo se dibuja en px; y crece hacia abajo.
// ══════════════════════════════════════════════════════════════
const DGSym = (() => {
  const r1 = v => (Math.round(v * 10) / 10);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const CW = 0.61, FONT = "'Geist Mono',ui-monospace,monospace";
  const line = (x1, y1, x2, y2, c, w = 1, extra = '') => `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${c}" stroke-width="${w}" ${extra}/>`;
  const pt = (X, Y, ang, rad) => [X + rad * Math.cos(ang * Math.PI / 180), Y - rad * Math.sin(ang * Math.PI / 180)];

  // Flecha recta con punta triangular (la punta queda en x2, y2)
  function arrow(x1, y1, x2, y2, c, w = 1.6, head = 7) {
    const a = Math.atan2(y2 - y1, x2 - x1), hx = head * Math.cos(a), hy = head * Math.sin(a), px = -hy * 0.5, py = hx * 0.5;
    return line(x1, y1, x2 - hx * 0.6, y2 - hy * 0.6, c, w, 'stroke-linecap="round"') +
      `<path d="M${r1(x2)},${r1(y2)} L${r1(x2 - hx + px)},${r1(y2 - hy + py)} L${r1(x2 - hx - px)},${r1(y2 - hy - py)} Z" fill="${c}"/>`;
  }
  // Par concentrado: arco + punta en "triángulo curvo" que sigue la circunferencia
  // (a0 → a1 en grados matemáticos; a1 > a0 = antihorario)
  function par(X, Y, R, a0, a1, c, sw = 2, Lh = 13, Wh = 9) {
    const sgn = a1 > a0 ? 1 : -1, dA = Lh / R * 180 / Math.PI, ab = a1 - sgn * dA;
    const arc = []; for (let i = 0; i <= 48; i++) { const a = a0 + (ab + sgn * 2 - a0) * i / 48; arc.push(pt(X, Y, a, R)); }
    const outer = [], inner = [];
    for (let i = 0; i <= 9; i++) { const t = i / 9; outer.push(pt(X, Y, ab + sgn * dA * t, R + Wh / 2 * (1 - t))); inner.unshift(pt(X, Y, ab + sgn * dA * t, R - Wh / 2 * (1 - t))); }
    return `<polyline points="${arc.map(p => r1(p[0]) + ',' + r1(p[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>` +
      `<polygon points="${outer.concat(inner.slice(1)).map(p => r1(p[0]) + ',' + r1(p[1])).join(' ')}" fill="${c}" stroke="${c}" stroke-width=".8" stroke-linejoin="round"/>`;
  }
  // Suelo rayado (línea + rayitas a 45°)
  function ground(x0, x1, y, c, step = 7) {
    let o = line(x0, y, x1, y, c, 1.5);
    for (let x = x0 + 4; x <= x1; x += step) o += line(x, y, x - 5, y + 6, c, 1);
    return o;
  }
  // Empotramiento: muro vertical rayado del lado de afuera (side = -1 izquierda, +1 derecha)
  function emp(X, yb, side, c) {
    let o = line(X, yb - 26, X, yb + 26, c, 2.4);
    for (let k = -24; k < 26; k += 7) o += line(X, yb + k, X + side * 9, yb + k + 7, c, 1.1);
    return { svg: o, box: side < 0 ? [X - 12, yb - 28, X + 3, yb + 30] : [X - 3, yb - 28, X + 12, yb + 30] };
  }
  // Apoyo articulado (fijo): triángulo + suelo; yTop = cara inferior de la viga
  function art(X, yTop, c) {
    return { svg: `<path d="M${r1(X)},${r1(yTop)} l-11,17 h22 Z" fill="none" stroke="${c}" stroke-width="1.5" stroke-linejoin="round"/>` + ground(X - 16, X + 16, yTop + 21, c),
      box: [X - 17, yTop, X + 17, yTop + 28] };
  }
  // Apoyo móvil: triángulo + dos rodillos + suelo
  function mov(X, yTop, c) {
    return { svg: `<path d="M${r1(X)},${r1(yTop)} l-11,15 h22 Z" fill="none" stroke="${c}" stroke-width="1.5" stroke-linejoin="round"/>` +
      `<circle cx="${r1(X - 6)}" cy="${r1(yTop + 19)}" r="3.2" fill="none" stroke="${c}" stroke-width="1.3"/><circle cx="${r1(X + 6)}" cy="${r1(yTop + 19)}" r="3.2" fill="none" stroke="${c}" stroke-width="1.3"/>` +
      ground(X - 16, X + 16, yTop + 24, c), box: [X - 17, yTop, X + 17, yTop + 31] };
  }
  // Resorte de traslación vertical: zigzag (color del resorte) + suelo
  function springV(X, yTop, c, cg) {
    const zz = [[X, yTop], [X, yTop + 6]];
    for (let i = 1; i <= 6; i++) zz.push([X + (i % 2 ? 8 : -8), yTop + 6 + i * 4]);
    zz.push([X, yTop + 34], [X, yTop + 40]);
    return { svg: `<polyline points="${zz.map(p => r1(p[0]) + ',' + r1(p[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/>` + ground(X - 16, X + 16, yTop + 40, cg),
      box: [X - 17, yTop, X + 17, yTop + 47] };
  }
  // Resorte de giro (k_θ): espiral de frente centrada en el nudo (2,5 vueltas, r 3 → 17),
  // con halo y punto central; termina abajo, en (X, yb + 17). Si ground = true baja al
  // suelo propio; si no, el que llama pone el apoyo (articulado, móvil o zigzag) debajo
  // del extremo (tablero "Resortes" del lienzo).
  function springR(X, yb, c, cg, halo, ground_ = true) {
    const p = [], r0 = 3, R = 17, turns = 2.5;
    for (let i = 0; i <= 160; i++) { const t = i / 160, a = 90 + 360 * turns * t; p.push(pt(X, yb, a, r0 + (R - r0) * t)); }
    const pts = p.map(q => r1(q[0]) + ',' + r1(q[1])).join(' ');
    const end = [X, yb + R];
    let o = (halo ? `<polyline points="${pts}" fill="none" stroke="${halo}" stroke-width="5" stroke-linecap="round"/>` : '') +
      `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/><circle cx="${r1(X)}" cy="${r1(yb)}" r="2.6" fill="${c}"/>`;
    let yEnd = end[1] + 4;
    if (ground_) { o += line(X, end[1], X, end[1] + 14, c, 1.8) + ground(X - 12, X + 12, end[1] + 14, cg); yEnd = end[1] + 21; }
    else o += line(X, end[1], X, yEnd, c, 1.8);
    return { svg: o, box: [X - R - 3, yb - R - 3, X + R + 3, yEnd + 1], yEnd };
  }
  // Guía (empotramiento deslizante: θ = 0 y v libre en vertical / u libre): muro con rodillos
  function guide(X, yb, side, c) {
    let o = line(X + side * 8, yb - 22, X + side * 8, yb + 22, c, 2.2);
    for (let k = -20; k < 22; k += 7) o += line(X + side * 8, yb + k, X + side * 15, yb + k + 6, c, 1);
    o += `<circle cx="${r1(X + side * 4)}" cy="${r1(yb - 9)}" r="3" fill="none" stroke="${c}" stroke-width="1.2"/><circle cx="${r1(X + side * 4)}" cy="${r1(yb + 9)}" r="3" fill="none" stroke="${c}" stroke-width="1.2"/>`;
    return { svg: o, box: side < 0 ? [X - 17, yb - 24, X + 2, yb + 24] : [X - 2, yb - 24, X + 17, yb + 24] };
  }
  // Cota horizontal con trazos a 45° en los extremos y el texto encima
  function cota(x1, x2, y, txt, c, cTxt, fs = 12) {
    return line(x1, y, x2, y, c, 1) + line(x1 - 4, y + 4, x1 + 4, y - 4, c, 1.2) + line(x2 - 4, y + 4, x2 + 4, y - 4, c, 1.2) +
      `<text x="${r1((x1 + x2) / 2)}" y="${r1(y - 6)}" text-anchor="middle" font-size="${fs}" fill="${cTxt}">${esc(txt)}</text>`;
  }

  // ── Ubicador de rótulos: cajas ocupadas + posiciones candidatas ──
  // place(texto, color, [[x, y, anchor], …]) prueba en orden y usa la primera sin solape
  // (o la de menor solape). Texto con subíndice: 'R_A = 69 kN' → R con A chico.
  function Labeler(W, top, bottom, halo, fs = 12) {
    const obst = [], out = []; let total = 0;
    const vis = t => String(t).replace(/_([\p{L}\p{N}])/gu, '$1');
    const box = (t, x, y, an) => {
      const lines = Array.isArray(t) ? t : [t];
      const w = Math.max(...lines.map(l => vis(l).length)) * fs * CW;
      const x0 = an === 'middle' ? x - w / 2 : an === 'start' ? x : x - w;
      return [x0 - 3, y - fs + 1, x0 + w + 3, y + 4 + 15 * (lines.length - 1)];
    };
    const hit = (a, b) => !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]);
    const pena = bx => obst.filter(o => hit(bx, o)).length + (bx[0] < 2 || bx[2] > W - 2 || bx[1] < top || bx[3] > bottom ? 5 : 0);
    const sub = s => esc(s).replace(/_([\p{L}\p{N}]+)/u, '<tspan font-size="' + (fs - 2) + '" dy="3">$1</tspan><tspan dy="-3">') + (/_[\p{L}\p{N}]/u.test(s) ? '</tspan>' : '');
    return {
      obst, add(b) { obst.push(b); },
      place(t, col, cands, weight = 500) {
        let best = null;
        for (const [x, y, an] of cands) {
          const bx = box(t, x, y, an), p = pena(bx);
          if (!best || p < best.p) best = { p, x, y, an, bx };
          if (p === 0) break;
        }
        if (!best) return;
        total += best.p; if (best.p) Labeler.log.push(t + ' (' + best.p + ')');
        obst.push(best.bx);
        const lines = Array.isArray(t) ? t : [t];
        const body = lines.map((l, i) => `<tspan x="${r1(best.x)}" dy="${i ? 15 : 0}">${sub(l)}</tspan>`).join('');
        out.push(`<text x="${r1(best.x)}" y="${r1(best.y)}" font-size="${fs}" fill="${col}" text-anchor="${best.an}" font-weight="${weight}" stroke="${halo}" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${body}</text>`);
        return best.p;
      },
      test(t, cands) { let m = Infinity; for (const [x, y, an] of cands) m = Math.min(m, pena(box(t, x, y, an))); return m; },
      svg() { return out.join(''); },
      overlaps() { return total; },                      // suma de solapes (0 = ningún rótulo pisado)
    };
  }
  Labeler.log = [];

  // Anillo de par en perspectiva alrededor de un eje horizontal (Torsión): un solo trazo que
  // arranca atrás (abajo), pasa por detrás y por arriba del eje y baja por delante; la punta
  // queda adelante-abajo (≈ −55°). positive = vector según +x (regla de la mano derecha).
  // Devuelve { back, front }: back va antes de dibujar el eje (queda tapado), front después.
  function ring3d(X, yb, ry, positive, c, sw, halo, Lh = 11, Wh = 9) {
    const rx = 0.34 * ry;
    const P = (a, dr = 0) => [X + (rx + dr) * Math.cos(a * Math.PI / 180), yb - (ry + dr) * Math.sin(a * Math.PI / 180)];
    const A = a => positive ? a : -a;
    const S = ps => ps.map(p => r1(p[0]) + ',' + r1(p[1])).join(' ');
    const bk = []; for (let i = 0; i <= 40; i++) bk.push(P(A(245 - 155 * i / 40)));
    const back = `<polyline points="${S(bk)}" fill="none" stroke="${c}" stroke-width="${r1(sw * 0.85)}" stroke-linecap="round" opacity=".5"/>`;
    const aEnd = -55; let acc = 0, a = aEnd, prev = P(A(a));
    while (acc < Lh && a < 90) { a += 0.5; const q = P(A(a)); acc += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
    const aBase = a;
    const fr = []; for (let i = 0; i <= 50; i++) fr.push(P(A(90 + (aBase - 1.5 - 90) * i / 50)));
    const o = [], inn = [];
    for (let i = 0; i <= 11; i++) { const t = i / 11, aa = A(aBase + (aEnd - aBase) * t); o.push(P(aa, Wh / 2 * (1 - t))); inn.unshift(P(aa, -Wh / 2 * (1 - t))); }
    const front = (halo ? `<polyline points="${S(fr)}" fill="none" stroke="${halo}" stroke-width="${r1(sw + 3.5)}" stroke-linecap="round"/>` : '') +
      `<polyline points="${S(fr)}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>` +
      `<polygon points="${S(o.concat(inn.slice(1)))}" fill="${c}"${halo ? ` stroke="${halo}" stroke-width="1" paint-order="stroke"` : ''} stroke-linejoin="round"/>`;
    return { back, front, box: [X - rx - 5, yb - ry - 6, X + rx + 7, yb + ry + 6] };
  }
  return { arrow, par, ground, emp, art, mov, springV, springR, guide, cota, Labeler, line, ring3d, FONT, esc };
})();
