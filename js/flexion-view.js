// ══════════════════════════════════════════════════════════════
// flexion-view.js — Módulo de Flexión FEM (parte 3 de 3): vistas + IO
// Gráficas, diagramas canvas, visor de sección, fInit, guardar/cargar/
// compartir y export. Depende de flexion-model.js y flexion-solve.js.
// ══════════════════════════════════════════════════════════════
// ── FLEXION CHARTS ─────────────────────────────────────────────
let fSelQuiet = false;   // la lectura en x mueve la marca sin el recuadro con valores
let fReadX = null;
const F_CHART_SYM = { fcV2: '|V|', fcM: '|M|', fcTheta: '|θ|', fcV: '|v|', fcQ: '|q|', fcN: '|N|', fcTau: 'τ', fcSig: '|σ|', fcRas: '|q|' };
function fMkChart(id, labels, data, color, yLbl, stepped, dec, reverseY = false, tension = 0.35, includeZero = false) {
  if (fCharts[id]) fCharts[id].destroy();
  dec = dec !== undefined ? dec : 3;
  const n = data.length;
  if (!n) return;

  // Rótulos: |máx| con su x (resaltado), el extremo de signo contrario y los
  // extremos de la viga si no son nulos. Sin candidatos intermedios.
  let iMax = 0;
  for (let i = 1; i < n; i++) if (Math.abs(data[i]) > Math.abs(data[iMax])) iMax = i;
  const threshold = Math.abs(data[iMax]) * 1e-3;
  const annotations = {};
  const sym = F_CHART_SYM[id] || '|y|';
  const seenV = [];   // un mismo valor se rotula una sola vez (tramos constantes, extremos)
  const pt = (idx, content, hl, up) => {
    if (!hl && seenV.some(v => Math.abs(v - data[idx]) <= Math.abs(data[iMax]) * 1e-6)) return;
    seenV.push(data[idx]);
    annotations['pt' + idx] = { type: 'point', xValue: labels[idx], yValue: data[idx], radius: hl ? 4.5 : 3.5, backgroundColor: color, borderColor: TH.c('bg'), borderWidth: 2,
      label: { display: true, content, hl, yAdjust: up ? -18 : 18 } };
  };
  if (Math.abs(data[iMax]) > 0)
    pt(iMax, `${sym} máx = ${fmtSI(Math.abs(data[iMax]))} ${yLbl}` + (maxOnRange(labels, data, iMax) ? '' : ` · x = ${fmtX(+labels[iMax])} m`), true, data[iMax] >= 0);
  let iOpp = -1;
  for (let i = 0; i < n; i++) if (data[i] * data[iMax] < 0 && (iOpp < 0 || Math.abs(data[i]) > Math.abs(data[iOpp]))) iOpp = i;
  if (iOpp >= 0 && Math.abs(data[iOpp]) > threshold) pt(iOpp, `${fmtSI(data[iOpp])} ${yLbl}`, false, data[iOpp] >= 0);
  [0, n - 1].forEach(i => { if (!annotations['pt' + i] && Math.abs(data[i]) > threshold) pt(i, `${fmtSI(data[i])} ${yLbl}`, false, data[i] >= 0); });
  // quiebres: saltos (dos valores en la misma x: apoyos, cargas puntuales, pares) y, en M(x),
  // los apoyos interiores y las cargas puntuales. Son optativos: si no entran sin pisar, no van.
  const opt = (i, up) => {
    if (annotations['pt' + i] || !(Math.abs(data[i]) > threshold)) return;
    pt(i, `${fmtSI(data[i])} ${yLbl}`, false, up);
    if (annotations['pt' + i]) annotations['pt' + i].label.optional = true;   // pt() no rotula un valor ya rotulado
  };
  for (let i = 0; i + 1 < n; i++) if (labels[i] === labels[i + 1] && Math.abs(data[i] - data[i + 1]) > threshold) { opt(i, data[i] >= data[i + 1]); opt(i + 1, data[i + 1] > data[i]); }
  if (id === 'fcM') {
    const L = fGetL();
    const xs = [...fSupports.map(s => +s.x), ...fLoads.filter(l => l.tipo === 'pun').map(l => +l.x)].filter(x => x > L * 1e-6 && x < L * (1 - 1e-6));
    xs.forEach(x => {
      let k = 0; for (let i = 1; i < n; i++) if (Math.abs(+labels[i] - x) < Math.abs(+labels[k] - x)) k = i;
      if (Math.abs(+labels[k] - x) <= L * 1e-3) opt(k, data[k] >= 0);
    });
  }

  const hasNeg=data.some(v=>v<-threshold), hasPos=data.some(v=>v>threshold);
  if(hasNeg&&hasPos) annotations['zero']={type:'line',yMin:0,yMax:0,borderColor:TH.rgba('txt',0.08),borderWidth:1,borderDash:[4,3]};

  const selIdx = fSelectedPoints[id];
  if(selIdx!==undefined&&selIdx>=0&&selIdx<data.length){
    annotations['selLine']={type:'line',xMin:labels[selIdx],xMax:labels[selIdx],borderColor:color,borderWidth:1,borderDash:[3,3]};
    annotations['selPt']={type:'point',xValue:labels[selIdx],yValue:data[selIdx],radius:5,backgroundColor:TH.c('txt'),borderColor:color,borderWidth:2};
    if(!fSelQuiet) annotations['selLbl']={type:'label',xValue:labels[selIdx],yValue:data[selIdx],backgroundColor:TH.c('bg'),borderColor:color,borderWidth:1,color:TH.c('txt'),borderRadius:6,padding:6,
      content:[`x = ${fmtSI(+labels[selIdx],4,4)} m`,`y = ${fmtSI(data[selIdx])} ${yLbl}`],font:{family:'Geist Mono,monospace',size:10},position:{x:'start',y:'top'},xAdjust:10,yAdjust:-10};
  }

  const yMin=Math.min(...data),yMax=Math.max(...data),yMid=(yMin+yMax)/2;
  const yAbs=Math.max(Math.abs(yMid),Math.abs(yMax),Math.abs(yMin));
  const relRange=yAbs>1e-30?(yMax-yMin)/yAbs:0;
  const yConfig={grid:{color:TH.rgba('txt',0.03)},ticks:{color:TH.c('txt4'),font:{family:'Geist Mono,monospace',size:10},maxTicksLimit:5}};
  if(relRange<0.001&&yAbs>1e-30){const span=Math.max(yAbs*0.05,1e-6);yConfig.min=yMid-span;yConfig.max=yMid+span;yConfig.ticks.callback=v=>parseFloat(v.toPrecision(6));}
  if(reverseY) yConfig.reverse = true;
  if(includeZero){
    yConfig.min = Math.min(0, yMin);   // hard floor at 0
    delete yConfig.max;                // cancel narrow-range zoom ceiling
    yConfig.suggestedMax = yMax > 0 ? yMax * 1.15 : 0;
  }

  const chart = new DGChart(document.getElementById(id), {
    type:'line',
    data:{datasets:[{data:labels.map((x,i)=>({x:+x,y:data[i]})),borderColor:color,backgroundColor:color+'14',fill:true,tension:stepped?0:tension,pointRadius:0,pointHoverRadius:4,pointHitRadius:12,borderWidth:1.5,stepped:stepped||false}]},
    options:{responsive:true,maintainAspectRatio:false,animation:{duration:280},interaction:{mode:'nearest',intersect:false},layout:{padLeft:F_PAD_L},
      onClick:(evt,elements,ci)=>{
        // Wrapped so a redraw error can't bubble through the Chart.js CDN bundle
        // (where the browser would mask it as an opaque "Script error.").
        try {
          const pts=ci.getElementsAtEventForMode(evt,'nearest',{intersect:false},true);
          if(pts.length){
            fSelectedPoints[id]=pts[0].index;
            fLastClickedChart = id;
            if (LECT.f) { const xi = +labels[pts[0].index]; setTimeout(() => lectSet('f', xi, id, true), 0); return; }
            setTimeout(() => {
              try { fMkChart(id,labels,data,color,yLbl,stepped,dec,reverseY,tension,includeZero); drawBeamDiagram(); }
              catch(err) { console.error('Error al redibujar la gráfica de flexión:', err); }
            }, 0);
          }
        } catch(err) { console.error('Error en click de gráfica de flexión:', err); }
      },
      onHover:(event,active,ci)=>{ci.canvas.style.cursor=active.length?'crosshair':'default';},
      plugins:{legend:{display:false},annotation:{annotations},
        tooltip:{enabled:true,backgroundColor:TH.c('bg3'),borderColor:TH.rgba('txt',0.07),borderWidth:1,titleColor:TH.c('txt3'),bodyColor:TH.c('txt'),
          titleFont:{family:'Geist Mono',size:10},bodyFont:{family:'Geist Mono',size:12},
          callbacks:{title:items=>`x = ${fmtSI(items[0].parsed.x,4,4)} m`,label:c=>`y = ${fmtSI(c.parsed.y)} ${yLbl}`}}},
      scales:{x:{type:'linear',min:+labels[0],max:+labels[labels.length-1],grid:{color:TH.rgba('txt',0.03)},ticks:{color:TH.c('txt4'),font:{family:'Geist Mono,monospace',size:10},maxTicksLimit:6,callback:v=>fmtSI(+v,4,2)}},y:yConfig}
    }
  });
  chart._args = [id, labels, data, color, yLbl, stepped, dec, reverseY, tension, includeZero];
  fCharts[id] = chart;
}

// ── ESQUEMA DE LA VIGA (SVG) ───────────────────────────────────
// Misma escala x que los diagramas (márgenes F_PAD_L / F_PAD_R iguales a los
// de DGChart con options.layout.padLeft), para que esquema y diagramas queden
// alineados. Símbolos y ubicador de rótulos: DGSym (draw.js). Diseño: tableros
// "Flexión completa", "Apoyo elástico", "Gradiente térmico" y "Resortes" del lienzo.
const F_PAD_L = 60, F_PAD_R = 14;
let fSchemeOverlaps = 0;   // rótulos pisados en el último esquema (para las pruebas)

// Clasifica un apoyo según sus restricciones y resortes
function fSupportKind(s) {
  const rigidV = s.restrictV && s.kV == null, rigidT = s.restrictTheta && s.kTheta == null;
  const springV = s.restrictV && s.kV != null, springT = s.restrictTheta && s.kTheta != null;
  let base = 'libre';
  if (rigidV && rigidT) base = 'emp';
  else if (rigidT && !s.restrictV) base = 'guia';
  else if (rigidV) base = s.restrictU ? 'art' : 'mov';
  else if (springV) base = 'resV';
  return { base, rigidV, rigidT, springV, springT };
}

// Letras de los apoyos ordenados por x (A, B, C…)
function fSupportNames() {
  const sorted = [...fSupports].sort((a, b) => (+a.x) - (+b.x));
  const m = new Map(); sorted.forEach((s, i) => m.set(s.id, String.fromCharCode(65 + (i % 26))));
  return m;
}

function fSchemeSVG(W, selX, span) {
  const L = fGetL() || 1;
  const X0 = span ? span[0] : F_PAD_L, X1 = span ? span[1] : W - F_PAD_R;
  const sx = x => X0 + (X1 - X0) * (+x) / L;
  const C = { ink: TH.c('txt'), ink2: TH.c('txt2'), ink3: TH.c('txt3'), beam: TH.c('beam'), beamfill: TH.c('beamfill'),
              load: TH.c('teal'), spring: TH.c('acc'), hot: TH.c('orange'), cold: TH.c('cold'), halo: TH.c('bg2'), acc: TH.c('acc') };
  const S = DGSym, o = [], late = [];
  const res = fLastSolveData;
  const solved = !!(res && res.reactions && Math.abs((res.L || L) - L) < 1e-9);
  const top = 6, BH = 7;
  const distLoads = fLoads.filter(l => l.tipo === 'dis' || l.tipo === 'tri' || l.tipo === 'pol');
  const temps = fLoads.filter(l => l.tipo === 'temp');
  const yb = top + (distLoads.length || fLoads.some(l => l.tipo === 'pun' && (+l.val) < 0) ? 72 : 46);
  // apoyo con resorte de giro: el articulado / móvil / zigzag baja ~21 px (espiral en el nudo)
  const deep = fSupports.some(s => { const k = fSupportKind(s); return k.springT && (k.base === 'art' || k.base === 'mov' || k.base === 'resV'); }) ? 22 : 0;
  const yReac1 = yb + 60 + deep, yReac2 = yb + 94 + deep;
  const compact = W < 600;                              // celular: valores en dos líneas y más aire
  const yCota = yb + (solved ? (compact ? 172 : 128) : 78) + deep;
  const H = yCota + 12;
  const lab = S.Labeler(W, 0, H, C.halo, 12);
  const names = fSupportNames();
  const FU = fForceLabel(), MU = fMomentLabel(), QU = fFpLLabel();
  const v4 = v => fmtSI(v);

  lab.add([X0 - 2, yb - BH - 1, X1 + 2, yb + BH + 1]);              // la viga
  // ── temperatura: una línea por cara, fuera de la viga ──
  const gT = 6, yq = yb - BH - 2 - (temps.length ? 2 * gT : 0);    // las cargas apoyan sobre la línea térmica
  temps.forEach(t => {
    const xa = sx(Math.max(0, +t.xa || 0)), xb = sx(Math.min(L, +t.xb || L));
    const Ts = +t.T_sup || 0, Ti = +t.T_inf || 0;
    const cs = Ts >= Ti ? C.hot : C.cold, ci = Ts >= Ti ? C.cold : C.hot;
    const yh = yb - BH - gT, yc = yb + BH + gT;
    o.push(S.line(xa + 2, yh, xb - 2, yh, cs, 2.2, 'stroke-dasharray="8 4"'));
    // la línea de abajo se corta donde hay apoyos debajo de la viga
    const cuts = fSupports.filter(s => fSupportKind(s).base !== 'emp' && +s.x >= (+t.xa || 0) && +s.x <= (+t.xb || L)).map(s => [sx(s.x) - 15, sx(s.x) + 15]).sort((a, b) => a[0] - b[0]);
    let a = xa + 2;
    for (const [u, v] of cuts) { if (v <= a || u >= xb - 2) continue; if (u > a) o.push(S.line(a, yc, u, yc, ci, 2.2, 'stroke-dasharray="8 4"')); a = Math.max(a, v); }
    if (a < xb - 2) o.push(S.line(a, yc, xb - 2, yc, ci, 2.2, 'stroke-dasharray="8 4"'));
    lab.add([xa, yh - 4, xb, yh + 4]); lab.add([xa, yc - 4, xb, yc + 4]);
  });
  // ── cargas repartidas: franja con la forma de q(x) y flechitas ──
  const qOf = l => x => l.tipo === 'dis' ? (+l.val || 0)
    : l.tipo === 'tri' ? (+l.va || 0) + ((+l.vb || 0) - (+l.va || 0)) * (x - (+l.xa || 0)) / (((+l.xb || L) - (+l.xa || 0)) || 1)
    : fForceToSI(evalExpr(l.expr, x, L) || 0);                     // q(x) de la expresión está en unidades del usuario
  let qmax = 0;
  const qLabels = [];   // los rótulos de q van después de los pares: un par en el extremo usa el lugar arriba de la franja
  distLoads.forEach(l => { const f = qOf(l), a = +l.xa || 0, b = +l.xb || L; for (let i = 0; i <= 24; i++) qmax = Math.max(qmax, Math.abs(f(a + (b - a) * i / 24))); });
  distLoads.forEach(l => {
    const f = qOf(l), a = Math.max(0, +l.xa || 0), b = Math.min(L, +l.xb || L), hq = 40;
    if (!(b > a) || !qmax) return;
    const yt = x => yq - hq * Math.abs(f(x)) / qmax;
    const pts = []; for (let i = 0; i <= 40; i++) { const x = a + (b - a) * i / 40; pts.push([sx(x), yt(x)]); }
    o.push(`<polygon points="${sx(a).toFixed(1)},${yq} ${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')} ${sx(b).toFixed(1)},${yq}" fill="${C.load}" opacity=".08"/>`);
    o.push(`<polyline points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="${C.load}" stroke-width="1.4"/>`);
    const nar = Math.max(3, Math.round((b - a) / L * 24));
    for (let i = 0; i <= nar; i++) {
      const x = a + (b - a) * i / nar, q = f(x), y0 = yt(x);
      if (Math.abs(q) < qmax * 0.06) continue;
      o.push(q < 0 ? S.arrow(sx(x), y0, sx(x), yq, C.load, 1, 6) : S.arrow(sx(x), yq, sx(x), y0, C.load, 1, 6));
    }
    const ytop = Math.min(...pts.map(p => p[1])), xm = (sx(a) + sx(b)) / 2;
    lab.add([sx(a) - 3, ytop - 2, sx(b) + 3, yq]);
    let txt;
    if (l.tipo === 'dis') txt = 'q = ' + v4(fForceFromSI(+l.val || 0)) + ' ' + QU;
    else if (l.tipo === 'tri') {
      const va = fForceFromSI(+l.va || 0), vb = fForceFromSI(+l.vb || 0);
      if (va) qLabels.push(() => lab.place(v4(va) + ' ' + QU, C.load, [[sx(a) + 2, yt(a) - 6, 'start'], [sx(a) + 2, ytop - 22, 'start']]));
      if (vb) qLabels.push(() => lab.place(v4(vb) + ' ' + QU, C.load, [[sx(b) - 2, yt(b) - 6, 'end'], [sx(b) - 2, ytop - 22, 'end']]));
    } else txt = 'q(x) = ' + (l.expr || '');
    if (txt) qLabels.push(() => lab.place(txt, C.load, [[xm, ytop - 7, 'middle'], [sx(a) + 4, ytop - 7, 'start'], [sx(b) - 4, ytop - 7, 'end'], [xm, ytop - 22, 'middle']]));
  });
  // ── viga y cambios de segmento ──
  o.push(`<rect x="${X0}" y="${yb - BH}" width="${(X1 - X0).toFixed(1)}" height="${2 * BH}" fill="${C.beamfill}" stroke="${C.beam}" stroke-width="2"/>`);
  fSegs.forEach(s => { const xb = +s.xb; if (xb > 1e-9 && xb < L - 1e-9) o.push(S.line(sx(xb), yb - BH, sx(xb), yb + BH, C.beam, 1.2)); });
  // ── apoyos ──
  const supInfo = [], yBottom = new Map();   // (no se guarda nada en los objetos de apoyo: irían al archivo)
  [...fSupports].sort((a, b) => (+a.x) - (+b.x)).forEach(s => {
    const X = sx(s.x), k = fSupportKind(s), n = names.get(s.id), side = (+s.x) < L / 2 ? -1 : 1;
    let g = null;
    // con resorte de giro, la espiral va en el nudo y el apoyo (articulado, móvil o zigzag) baja a su extremo
    const sub = k.springT && (k.base === 'art' || k.base === 'mov' || k.base === 'resV');
    let yTop = yb + BH;
    if (k.springT) {
      const gr = S.springR(X, yb, C.spring, C.beam, C.halo, !sub);
      late.push(gr.svg); lab.add(gr.box);
      if (sub) yTop = gr.yEnd;
    }
    if (k.base === 'emp') g = S.emp(X, yb, side, C.beam);
    else if (k.base === 'guia') g = S.guide(X, yb, side, C.beam);
    else if (k.base === 'art') g = S.art(X, yTop, C.beam);
    else if (k.base === 'mov') g = S.mov(X, yTop, C.beam);
    else if (k.base === 'resV') {
      g = S.springV(X, yTop, C.spring, C.beam);
      lab.place('k_v = ' + v4(fSpringKVFromSI(s.kV)) + ' ' + fSpringKVLabel(), C.spring, [[X - 20, yTop + 30, 'end'], [X + 20, yTop + 30, 'start'], [X - 20, yTop + 44, 'end'], [X + 20, yTop + 44, 'start']], 400);
    }
    if (g) { o.push(g.svg); lab.add(g.box); }
    yBottom.set(s.id, g ? g.box[3] : yTop + 20);
    if (k.springT) {
      lab.place('k_θ = ' + v4(fSpringKTFromSI(s.kTheta)) + ' ' + fSpringKTLabel(), C.spring, [[X + 20, yb - 20, 'start'], [X - 20, yb - 20, 'end'], [X + 24, yb + BH + 14, 'start'], [X - 24, yb + BH + 14, 'end'], [X + 24, yb + BH + 32, 'start'], [X + 20, yb + 40, 'start']], 400);
    }
    // letra del apoyo, arriba de la viga, solo si no la tapa una carga
    supInfo.push({ s, X, k, n, side });
  });
  // ── cargas puntuales, pares y axiales ──
  fLoads.forEach(l => {
    if (l.tipo === 'pun') {
      const X = sx(l.x), val = +l.val || 0, txt = 'P = ' + v4(fForceFromSI(val)) + ' ' + FU;
      if (val < 0) {
        o.push(S.arrow(X, top + 6, X, yq, C.load, 2.2, 9)); lab.add([X - 5, top + 4, X + 5, yq]);
        lab.place(txt, C.load, [[X - 8, top + 16, 'end'], [X + 8, top + 16, 'start'], [X - 8, top + 34, 'end'], [X + 8, top + 34, 'start']]);
      } else if (val > 0) {
        o.push(S.arrow(X, yb + BH + 52, X, yb + BH + 2, C.load, 2.2, 9)); lab.add([X - 5, yb + BH, X + 5, yb + BH + 54]);
        lab.place(txt, C.load, [[X + 12, yb + BH + 50, 'start'], [X - 12, yb + BH + 50, 'end'], [X + 12, yb + BH + 30, 'start'], [X - 12, yb + BH + 30, 'end']]);
      }
    } else if (l.tipo === 'mom') {
      const X = sx(l.x), val = +l.val || 0, R = 18;
      if (!val) return;
      late.push(val < 0 ? S.par(X, yb, R, 225, -45, C.load, 2.2) : S.par(X, yb, R, -45, 225, C.load, 2.2));
      lab.add([X - R - 4, yb - R - 4, X + R + 4, yb + R + 4]);
      // si hay carga repartida encima, el rótulo sube por arriba de la franja (antes quedaba sobre las flechitas)
      lab.place('C = ' + v4(fMomentFromSI(Math.abs(val))) + ' ' + MU, C.load, [[X + R + 6, yb - R - 2, 'start'], [X - R - 8, yb - R - 4, 'end'], [X, yb - R - 10, 'middle'],
        [X - 6, yq - 47, 'end'], [X + 6, yq - 47, 'start'], [X, yq - 47, 'middle'],
        [X + R + 6, yb + R + 12, 'start'], [X - R - 6, yb + R + 12, 'end'], [X, yb + R + 18, 'middle'], [X + R + 8, yb + 26, 'start'], [X - R - 8, yb + 26, 'end'],
        [X - R - 30, yb + R + 14, 'end'], [X - R - 30, yb - R - 4, 'end']]);
    } else if (l.tipo === 'axial') {
      const X = sx(l.x), val = +l.val || 0, dir = val >= 0 ? 1 : -1;
      if (!val) return;
      late.push(S.arrow(X - dir * 30, yb, X, yb, C.load, 2.2, 8)); lab.add([Math.min(X, X - dir * 30) - 2, yb - 5, Math.max(X, X - dir * 30) + 2, yb + 5]);
      lab.place('N = ' + v4(fForceFromSI(val)) + ' ' + FU, C.load, [[X - dir * 34, yb - 10, dir > 0 ? 'end' : 'start'], [X, yb - 12, 'middle'], [X - dir * 34, yb + 22, dir > 0 ? 'end' : 'start']]);
    }
  });
  qLabels.forEach(f => f());
  // rótulos de temperatura en pareja (misma x, arriba y abajo)
  temps.forEach(t => {
    const Ts = +t.T_sup || 0, Ti = +t.T_inf || 0, a = +t.xa || 0, b = +t.xb || L;
    const cs = Ts >= Ti ? C.hot : C.cold, ci = Ts >= Ti ? C.cold : C.hot;
    const ts = 'T_sup = ' + fmtSI(Ts, 3) + ' °C', ti = 'T_inf = ' + fmtSI(Ti, 3) + ' °C';
    const y1 = yb - BH - gT - 8, y2 = yb + BH + gT + 18;
    let best = null;
    for (const f of [0.88, 0.12, 0.5, 0.7, 0.3]) {      // la pareja va en la misma x: la primera donde entran las dos
      const X = sx(a + (b - a) * f), p = lab.test(ts, [[X, y1, 'middle']]) + lab.test(ti, [[X, y2, 'middle']]);
      if (!best || p < best.p) best = { p, X };
      if (p === 0) break;
    }
    lab.place(ts, cs, [[best.X, y1, 'middle']], 400);
    lab.place(ti, ci, [[best.X, y2, 'middle']], 400);
  });
  o.push(...late);
  // ── cotas entre puntos notables (textos ya registrados como obstáculos) ──
  const keys = [0, L];
  fSupports.forEach(s => keys.push(+s.x));
  fLoads.forEach(l => { if (l.x !== undefined && l.tipo !== 'axial') keys.push(+l.x); if (l.xa !== undefined) keys.push(+l.xa, +l.xb); });
  const ks = [...new Set(keys.filter(x => isFinite(x) && x >= -1e-9 && x <= L + 1e-9).map(x => Math.round(x * 1e6) / 1e6))].sort((a, b) => a - b)
    .filter((x, i, arr) => i === 0 || x - arr[i - 1] > L * 0.004);
  for (let i = 0; i + 1 < ks.length; i++) {
    const txt = fmtSI(ks[i + 1] - ks[i], 4, 2) + ' m', w = txt.length * 12 * 0.61, xm = (sx(ks[i]) + sx(ks[i + 1])) / 2;
    if (sx(ks[i + 1]) - sx(ks[i]) > w + 8) lab.add([xm - w / 2 - 2, yCota - 17, xm + w / 2 + 2, yCota + 5]);
  }
  // ── reacciones (después de calcular) ──
  if (solved) {
    supInfo.forEach(({ s, X, k, n, side }) => {
      const ni = fNodeNear(+s.x), Rv = res.reactions[2 * ni] || 0, Rm = res.reactions[2 * ni + 1] || 0;
      const scale = Math.max(...Object.values(res.reactions).map(Math.abs)) || 1;
      const right = (+s.x) > L / 2;
      if ((k.rigidV || k.springV) && Math.abs(Rv) > scale * 1e-9) {
        o.push(Rv > 0 ? S.arrow(X, yReac2, X, yReac1, C.ink2, 1.5, 7) : S.arrow(X, yReac1, X, yReac2, C.ink2, 1.5, 7));
        lab.add([X - 5, yReac1 - 2, X + 5, yReac2 + 2]);
        const rt = compact ? ['R_' + n + ' =', v4(fForceFromSI(Math.abs(Rv))) + ' ' + FU] : 'R_' + n + ' = ' + v4(fForceFromSI(Math.abs(Rv))) + ' ' + FU;
        lab.place(rt, C.ink2,
          [[X + (right ? -10 : 10), yReac2 - 4, right ? 'end' : 'start'], [X + (right ? 10 : -10), yReac2 - 4, right ? 'start' : 'end'], [X, yReac2 + 16, 'middle']], 400);
      }
      if ((k.rigidT || k.springT) && Math.abs(Rm) > scale * 1e-9) {
        const izq = side < 0, Rr = k.base === 'emp' ? 40 : 28;
        const base = izq ? [110, 250] : [-70, 70];
        const ang = Rm > 0 ? base : [base[1], base[0]];
        o.push(S.par(X, yb, Rr, ang[0], ang[1], C.ink2, 1.5, 11, 8));
        lab.add(izq ? [X - Rr - 5, yb - Rr - 5, X + 3, yb + Rr + 5] : [X - 3, yb - Rr - 5, X + Rr + 5, yb + Rr + 5]);
        const one = compact ? ['M_' + n + ' =', v4(fMomentFromSI(Math.abs(Rm))) + ' ' + MU] : 'M_' + n + ' = ' + v4(fMomentFromSI(Math.abs(Rm))) + ' ' + MU;
        const c = izq ? [[X - Rr * 0.5, yb - Rr - 9, 'middle'], [X + 12, yb - Rr - 9, 'start'], [X - Rr * 0.5, yb + Rr + 19, 'middle'], [X + 12, yReac2 + (compact ? 32 : 16), 'start']]
                      : [[X + Rr * 0.5, yb - Rr - 9, 'middle'], [X - 12, yb - Rr - 9, 'end'], [X + Rr * 0.5, yb + Rr + 19, 'middle'], [X - 12, yReac2 + (compact ? 32 : 16), 'end']];
        lab.place(one, C.ink2, c, 400);                  // si no entra en ninguna, queda donde menos pisa
      }
    });
  }
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i], b = ks[i + 1], txt = fmtSI(b - a, 4, 2) + ' m', w = txt.length * 12 * 0.61;
    const fits = sx(b) - sx(a) > w + 8;
    o.push(S.line(sx(a), yCota, sx(b), yCota, C.ink3, 1) + S.line(sx(a) - 4, yCota + 4, sx(a) + 4, yCota - 4, C.ink3, 1.2) + S.line(sx(b) - 4, yCota + 4, sx(b) + 4, yCota - 4, C.ink3, 1.2));
    if (fits) o.push(`<text x="${((sx(a) + sx(b)) / 2).toFixed(1)}" y="${yCota - 6}" text-anchor="middle" font-size="11.5" fill="${C.ink2}">${txt}</text>`);
  }
  // ── x elegida (clic en un diagrama) ──
  if (selX !== null && selX !== undefined) o.push(S.line(sx(selX), 2, sx(selX), H - 2, C.acc, 1.2, 'stroke-dasharray="4 3"'));
  // letras de los apoyos (debajo de los símbolos, si hay lugar)
  supInfo.forEach(({ s, X, n, k }) => {
    const y = k.base === 'emp' || k.base === 'guia' ? yb + 44 : (yBottom.get(s.id) || yb + BH + 30) + 13;
    lab.place(n, C.ink3, [[X, y, 'middle'], [X + 14, y - 8, 'start'], [X - 14, y - 8, 'end'], [X + 22, y + 4, 'start'], [X - 22, y + 4, 'end'], [X, y + 14, 'middle']], 600);
  });
  fSchemeOverlaps = lab.overlaps();
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${S.FONT}" role="img" aria-label="Esquema de la viga con apoyos, cargas y reacciones">${o.join('')}${lab.svg()}</svg>`, H };
}

// x elegida en los diagramas (la del último diagrama tocado)
function fSelectedX() {
  if (fReadX !== null && fLastSolveData) return fReadX;
  const priorityCharts = ['fcN', 'fcM', 'fcV2', 'fcV', 'fcTheta', 'fcQ', 'fcTau', 'fcSig', 'fcRas'];
  const ordered = fLastClickedChart ? [fLastClickedChart, ...priorityCharts.filter(c => c !== fLastClickedChart)] : priorityCharts;
  for (const cid of ordered) {
    if (fSelectedPoints[cid] !== undefined && fLastSolveData) {
      const idx = fSelectedPoints[cid];
      const _ch = fCharts[cid], _pt = _ch && _ch.data.datasets[0].data[idx];
      if (_pt && isFinite(_pt.x)) return _pt.x;
      const isNode = (cid === 'fcV' || cid === 'fcTheta' || cid === 'fcM');
      const xNs = fLastSolveData.xN;
      return xNs ? (isNode ? xNs[Math.min(idx, xNs.length - 1)] : (xNs[idx] + xNs[Math.min(idx + 1, xNs.length - 1)]) / 2)
                 : (isNode ? idx * fLastSolveData.le : (idx + 0.5) * fLastSolveData.le);
    }
  }
  return null;
}

function drawBeamDiagram() {
  const host = document.getElementById('fBeam');
  if (!host) return;
  const W = host.clientWidth;
  const selXm = fSelectedX();
  if (W) {
    // misma x que los diagramas: se mide el área de dibujo de M(x) en pantalla
    // (las tarjetas pueden tener otro ancho que la del esquema)
    let span = null;
    const ref = [...document.querySelectorAll('#fCharts .cc:not(.off) .dg-host')].find(e => e.offsetParent), hb = host.getBoundingClientRect();
    if (ref && ref.offsetParent) {
      const rr = ref.getBoundingClientRect();
      if (rr.width > 100) span = [rr.left - hb.left + F_PAD_L, rr.right - hb.left - F_PAD_R];
      if (span && (span[0] < 20 || span[1] > W - 4)) span = null;
    }
    const { svg } = fSchemeSVG(W, selXm, span);
    host.innerHTML = svg;
  }
  const badge = document.getElementById('fBeamBadge');
  if (selXm !== null) {
    if (badge) badge.textContent = 'x = ' + fmtX(selXm) + ' m';
    drawFlexSection(selXm);
  } else {
    if (badge) badge.textContent = '—';
    drawFlexSection(null);
  }
}

// ── CROSS-SECTION VIEWER (below cortante, torsion-style) ──────
function fSecGoToX(val) {
  if (!fLastSolveData) return;
  const x = parseFloat(val);
  const L = fLastSolveData.L;
  if (isNaN(x)) return;
  const xClamped = Math.max(0, Math.min(L, x));
  drawFlexSection(xClamped);
}

function drawFlexSection(xPos) {
  const cvs   = document.getElementById('cvFlexSec');
  const info  = document.getElementById('fSecInfo');
  const badge = document.getElementById('fSecBadge');
  const xinput = document.getElementById('fSecXInput');
  if (!cvs || !info) return;

  const dpr = window.devicePixelRatio || 1;
  const W   = cvs.offsetWidth || 600;
  const H   = 280;
  cvs.width  = W * dpr;
  cvs.height = H * dpr;
  cvs.style.height = H + 'px';
  const ctx = cvs.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  // Background
  const bg = ctx.createLinearGradient(0,0,0,H);
  bg.addColorStop(0,TH.rgba('bg3',0.8));
  bg.addColorStop(1,TH.rgba('bg',0.8));
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.roundRect(0,0,W,H,8); ctx.fill();

  if (!xPos && xPos !== 0) {
    ctx.fillStyle=TH.rgba('txt',0.15);
    ctx.font='12px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('Hacé clic en un gráfico para', W/2, H/2-8);
    ctx.fillText('ver la sección transversal', W/2, H/2+10);
    badge.textContent = '—';
    info.innerHTML = '';
    return;
  }

  // Find segment
  const seg   = fSegs.find(s=>xPos>=s.xa-1e-9&&xPos<=s.xb+1e-9) || fSegs[fSegs.length-1];
  const props = fSecProps(seg);
  badge.textContent = 'x = ' + xPos.toFixed(4) + ' m · seg. ' + (fSegs.indexOf(seg)+1);
  if (xinput && document.activeElement !== xinput) xinput.value = xPos.toFixed(4);

  // Section geometry
  let H_tot, B_tot;
  if      (seg.secType==='circ')                         { H_tot=seg.d||0.05;  B_tot=seg.d||0.05; }
  else if (seg.secType==='circH')                        { H_tot=seg.d||0.10;  B_tot=seg.d||0.10; }
  else if (seg.secType==='rect')                         { H_tot=seg.h||0.10;  B_tot=seg.b||0.05; }
  else if (seg.secType==='rectH')                        { H_tot=seg.h||0.20;  B_tot=seg.b||0.10; }
  else if (seg.secType==='Isym')                         { H_tot=2*(seg.tf||0.01)+(seg.hw||0.10); B_tot=seg.bf||0.10; }
  else if (seg.secType==='Tsec'||seg.secType==='Tinv')   { H_tot=(seg.tf||0.01)+(seg.hw||0.10);   B_tot=seg.bf||0.10; }
  else if (seg.secType==='composite') {
    const bounds = fCompositeBounds(seg.layers||[]);
    H_tot = props.H_tot || Math.max(bounds.yMax - bounds.yMin, 0.05);
    B_tot = Math.max(bounds.xMax - bounds.xMin, 0.02);
  }
  else { H_tot=seg.h||0.10; B_tot=seg.b||0.05; }

  // M and V at xPos
  let M_at_x = 0, V_at_x = 0;
  if (fLastSolveData) {
    const { M_nodes, V_nodes, le, nEl, xN } = fLastSolveData;
    const ni = fNodeNear(xPos);
    M_at_x = fLastSolveData.M_R ? fMAtX(xPos) : (M_nodes[ni] || 0);
    V_at_x = fLastSolveData.M_R ? fVAtX(xPos) : (V_nodes ? (V_nodes[ni] || 0) : 0);
  }

  const isComposite = seg.secType === 'composite';

  // ── 3-zone layout: [ST | σ(y) | τ(y)] ───────────────────────
  const padTop  = 22, padBot = 10, padSide = 8;
  const zW      = W / 3;
  const drawH   = H - padTop - padBot;

  // Scale: fit section entirely in zone 0
  const stAvailW = zW - 2 * padSide;
  let sc = Math.min(stAvailW / B_tot, drawH / H_tot) * 0.85;
  sc = Math.max(sc, 15 / Math.max(B_tot, H_tot));

  const secW = B_tot * sc;
  const secH = H_tot * sc;

  // Common y anchor: vertically centre the section across the full canvas height
  const yBot    = padTop + (drawH + secH) / 2;   // canvas-y at y=0 (bottom fibre)
  const yTop_px = yBot - secH;                    // canvas-y at y=H_tot (top fibre)
  const toY     = yf => yBot - yf * sc;

  // Composite coordinate offset
  const yRef_c = isComposite ? fCompositeBounds(seg.layers||[]).yMin : 0;
  const toYc_d = yg => yBot - (yg - yRef_c) * sc;

  // Section x-centre (zone 0)
  const cx = zW / 2;

  // ── Zone dividers ─────────────────────────────────────────────
  ctx.strokeStyle = TH.rgba('txt',0.07); ctx.lineWidth = 1;
  [zW, 2*zW].forEach(x => {
    ctx.beginPath(); ctx.moveTo(x, 2); ctx.lineTo(x, H-2); ctx.stroke();
  });

  // Zone labels
  const lblY = padTop - 6;
  ctx.font = '9px Geist Mono,monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = TH.rgba('txt',0.30);
  ctx.fillText('sección transversal', zW/2, lblY);
  ctx.fillStyle = TH.rgba('blue',0.65);
  ctx.fillText('σ(y) · esfuerzo normal', zW + zW/2, lblY);
  ctx.fillStyle = TH.rgba('orange',0.65);
  ctx.fillText('τ(y) · esfuerzo tangencial', 2*zW + zW/2, lblY);

  // ── Draw section geometry (zone 0) ────────────────────────────
  const secColor = TH.c('orange');

  function drawRectSec(y_bot_m, h_m, w_m, label, labelSide) {
    const px = cx - w_m*sc/2;
    const py = toY(y_bot_m + h_m);
    const pw = w_m*sc, ph = h_m*sc;
    ctx.fillStyle   = secColor+'22';
    ctx.strokeStyle = secColor+'cc';
    ctx.lineWidth   = 1.5;
    ctx.fillRect(px,py,pw,ph); ctx.strokeRect(px,py,pw,ph);
    if (label) {
      ctx.fillStyle=TH.rgba('orange',0.55); ctx.font='9px Geist Mono,monospace';
      ctx.textAlign = labelSide==='left' ? 'right' : 'left';
      ctx.fillText(label, labelSide==='left' ? px-4 : px+pw+4, py+ph/2+3);
    }
  }

  if (seg.secType==='circ') {
    const r=(seg.d||0.05)/2*sc;
    const pcy=toY((seg.d||0.05)/2);
    ctx.beginPath(); ctx.arc(cx,pcy,r,0,Math.PI*2);
    ctx.fillStyle=secColor+'22'; ctx.fill();
    ctx.strokeStyle=secColor+'cc'; ctx.lineWidth=1.5; ctx.stroke();
    ctx.strokeStyle=TH.rgba('orange',0.4); ctx.lineWidth=0.8; ctx.setLineDash([3,3]);
    ctx.beginPath(); ctx.moveTo(cx-r-8,pcy); ctx.lineTo(cx+r+8,pcy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle=TH.rgba('orange',0.7); ctx.font='10px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('⌀ '+(((seg.d||0.05)*100).toFixed(1))+' cm', cx, Math.min(pcy+r+16, H-6));

  } else if (seg.secType==='circH') {
    const Ro=(seg.d||0.10)/2, t_m=Math.min(Math.max(seg.t||0.005,1e-4), Ro-1e-4);
    const Ri=Ro-t_m;
    const ro_px=Ro*sc, ri_px=Ri*sc;
    const pcy=toY(Ro);
    // Ring: outer filled, inner cleared (evenodd winding)
    ctx.beginPath(); ctx.arc(cx,pcy,ro_px,0,Math.PI*2); ctx.arc(cx,pcy,ri_px,0,Math.PI*2,true);
    ctx.fillStyle=secColor+'28'; ctx.fill('evenodd');
    ctx.strokeStyle=secColor+'cc'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.arc(cx,pcy,ro_px,0,Math.PI*2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx,pcy,ri_px,0,Math.PI*2); ctx.stroke();
    // Neutral axis
    ctx.strokeStyle=TH.rgba('orange',0.4); ctx.lineWidth=0.8; ctx.setLineDash([3,3]);
    ctx.beginPath(); ctx.moveTo(cx-ro_px-8,pcy); ctx.lineTo(cx+ro_px+8,pcy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle=TH.rgba('orange',0.7); ctx.font='9px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('⌀'+(Ro*2*100).toFixed(1)+' t='+(t_m*100).toFixed(1)+' cm', cx, Math.min(pcy+ro_px+14,H-6));
    // Thickness annotation
    ctx.strokeStyle=secColor+'90'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(cx+ri_px,pcy); ctx.lineTo(cx+ro_px,pcy); ctx.stroke();
    ctx.fillStyle=secColor+'bb'; ctx.font='8px Geist Mono,monospace'; ctx.textAlign='left';
    ctx.fillText('t', cx+ro_px+4, pcy+3);

  } else if (seg.secType==='rect') {
    drawRectSec(0, seg.h||0.10, seg.b||0.05, null, null);
    ctx.fillStyle=TH.rgba('orange',0.55); ctx.font='9px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('b='+(((seg.b||0.05)*100).toFixed(1))+'cm', cx, Math.min(yBot+14, H-4));
    ctx.textAlign='right';
    ctx.fillText('h='+(((seg.h||0.10)*100).toFixed(1))+'cm', cx-secW/2-5, toY((seg.h||0.10)/2)+3);

  } else if (seg.secType==='rectH') {
    const B=seg.b||0.10, Hh=seg.h||0.20, t_m=Math.min(Math.max(seg.t||0.01,1e-4),Math.min(B,Hh)/2-1e-4);
    const bi=B-2*t_m, hi=Hh-2*t_m;
    const t_px=t_m*sc;
    const ox=cx-B*sc/2, ow=B*sc, oh=Hh*sc, oy_top=toY(Hh);
    // Draw 4 wall strips
    ctx.fillStyle=secColor+'28'; ctx.strokeStyle=TH.rgba('field',0); ctx.lineWidth=0;
    ctx.fillRect(ox,           oy_top,        ow,    t_px);         // top flange
    ctx.fillRect(ox,           oy_top+oh-t_px, ow,   t_px);         // bottom flange
    ctx.fillRect(ox,           oy_top+t_px,   t_px,  oh-2*t_px);    // left web
    ctx.fillRect(ox+ow-t_px,   oy_top+t_px,   t_px,  oh-2*t_px);    // right web
    // Outer outline
    ctx.strokeStyle=secColor+'cc'; ctx.lineWidth=1.5;
    ctx.strokeRect(ox, oy_top, ow, oh);
    // Inner void outline
    ctx.strokeStyle=secColor+'55'; ctx.lineWidth=1;
    ctx.strokeRect(ox+t_px, oy_top+t_px, ow-2*t_px, oh-2*t_px);
    // Dimension labels
    ctx.fillStyle=TH.rgba('orange',0.65); ctx.font='9px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('B='+(B*100).toFixed(1)+' H='+(Hh*100).toFixed(1)+' t='+(t_m*100).toFixed(1)+' cm',
                 cx, Math.min(yBot+14, H-4));
    // Inner dims
    ctx.fillStyle=TH.rgba('orange',0.35); ctx.font='8px Geist Mono,monospace';
    ctx.fillText((bi*100).toFixed(1)+'×'+(hi*100).toFixed(1), cx, toY(Hh/2)+3);

  } else if (seg.secType==='Isym') {
    const tf=seg.tf||0.01, hw=seg.hw||0.10, bf=seg.bf||0.10, tw=seg.tw||0.008;
    drawRectSec(0,     tf, bf, 'ala',  'left');
    drawRectSec(tf,    hw, tw, 'alma', 'left');
    drawRectSec(tf+hw, tf, bf, 'ala',  'left');
    ctx.fillStyle=TH.rgba('orange',0.45); ctx.font='8px Geist Mono,monospace'; ctx.textAlign='left';
    const rx = Math.min(cx+secW/2+4, zW-2);
    ctx.fillText('bf='+((bf*100).toFixed(1))+'cm', rx, toY(tf+hw+tf/2)+3);
    ctx.fillText('hw='+((hw*100).toFixed(1))+'cm', rx, toY(tf+hw/2)+3);
    ctx.fillText('tf='+((tf*100).toFixed(1))+'cm', rx, toY(tf/2)+3);

  } else if (seg.secType==='Tsec') {
    const tf=seg.tf||0.01, hw=seg.hw||0.10, bf=seg.bf||0.10, tw=seg.tw||0.008;
    drawRectSec(0,  hw, tw, 'alma', 'left');
    drawRectSec(hw, tf, bf, 'ala',  'left');
    ctx.fillStyle=TH.rgba('orange',0.45); ctx.font='8px Geist Mono,monospace'; ctx.textAlign='left';
    const rx=Math.min(cx+secW/2+4, zW-2);
    ctx.fillText('bf='+((bf*100).toFixed(1))+'cm', rx, toY(hw+tf/2)+3);
    ctx.fillText('hw='+((hw*100).toFixed(1))+'cm', rx, toY(hw/2)+3);

  } else if (seg.secType==='Tinv') {
    const tf=seg.tf||0.01, hw=seg.hw||0.10, bf=seg.bf||0.10, tw=seg.tw||0.008;
    drawRectSec(0,  tf, bf, 'ala',  'left');
    drawRectSec(tf, hw, tw, 'alma', 'left');
    ctx.fillStyle=TH.rgba('orange',0.45); ctx.font='8px Geist Mono,monospace'; ctx.textAlign='left';
    const rx=Math.min(cx+secW/2+4, zW-2);
    ctx.fillText('bf='+((bf*100).toFixed(1))+'cm', rx, toY(tf/2)+3);
    ctx.fillText('hw='+((hw*100).toFixed(1))+'cm', rx, toY(tf+hw/2)+3);

  } else if (seg.secType==='composite') {
    const layerColors = [TH.c('blue'),TH.c('acc'),TH.c('teal'),TH.c('orange'),TH.c('purple'),TH.c('red')];
    const layers = seg.layers || [];
    const bounds = fCompositeBounds(layers);
    const yRef   = bounds.yMin;
    const toYc   = yg => yBot - (yg - yRef) * sc;
    const pxCtr  = xc => cx + xc * sc;

    function compBlock(pxL, pyT, pw, ph, col) {
      ctx.fillStyle=col+'22'; ctx.strokeStyle=col+'cc'; ctx.lineWidth=1.5;
      ctx.fillRect(pxL,pyT,pw,ph); ctx.strokeRect(pxL,pyT,pw,ph);
    }
    layers.forEach((lay, li) => {
      const col  = layerColors[li % layerColors.length];
      const dims = fLayerDims(lay);
      const xc_lay = lay.x_center||0, yc_lay = lay.y_center||0;
      const px_c = pxCtr(xc_lay);
      const lbl  = `${li+1}`;
      if (lay.type === 'rect') {
        const pw=dims.w*sc, ph=dims.h*sc;
        const pxL=px_c-pw/2, pyT=toYc(yc_lay+dims.h/2);
        compBlock(pxL,pyT,pw,ph,col);
        ctx.fillStyle=col+'dd'; ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
        ctx.fillText(((dims.w*100).toFixed(0))+'×'+((dims.h*100).toFixed(0)), pxL+pw/2, pyT+ph/2+3);
        ctx.fillText(lbl, pxL+pw/2, pyT+9);
      } else if (lay.type === 'circ') {
        const r=dims.w/2*sc;
        ctx.beginPath(); ctx.arc(px_c, toYc(yc_lay), r, 0, Math.PI*2);
        ctx.fillStyle=col+'22'; ctx.fill(); ctx.strokeStyle=col+'cc'; ctx.lineWidth=1.5; ctx.stroke();
        ctx.fillStyle=col+'dd'; ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
        ctx.fillText('⌀'+((dims.w*100).toFixed(0))+'·'+lbl, px_c, toYc(yc_lay)+r+11);
      } else if (lay.type === 'Isym') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0=yc_lay-dims.h/2;
        compBlock(px_c-bf*sc/2, toYc(y0+tf),      bf*sc, tf*sc, col);
        compBlock(px_c-tw*sc/2, toYc(y0+tf+hw),   tw*sc, hw*sc, col);
        compBlock(px_c-bf*sc/2, toYc(y0+2*tf+hw), bf*sc, tf*sc, col);
        ctx.fillStyle=col+'cc'; ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
        ctx.fillText('I·'+lbl, px_c, toYc(y0+tf+hw/2)+3);
      } else if (lay.type === 'Tsec') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0=yc_lay-dims.h/2;
        compBlock(px_c-tw*sc/2, toYc(y0+hw),    tw*sc, hw*sc, col);
        compBlock(px_c-bf*sc/2, toYc(y0+hw+tf), bf*sc, tf*sc, col);
        ctx.fillStyle=col+'cc'; ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
        ctx.fillText('T↑·'+lbl, px_c, toYc(y0+hw/2)+3);
      } else if (lay.type === 'Tinv') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0=yc_lay-dims.h/2;
        compBlock(px_c-bf*sc/2, toYc(y0+tf),    bf*sc, tf*sc, col);
        compBlock(px_c-tw*sc/2, toYc(y0+tf+hw), tw*sc, hw*sc, col);
        ctx.fillStyle=col+'cc'; ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
        ctx.fillText('T↓·'+lbl, px_c, toYc(y0+tf+hw/2)+3);
      }
    });
  }

  // ── Centroid dashed line (zone 0 only) ────────────────────────
  const yc_px = toY(props.yc);
  ctx.strokeStyle=TH.rgba('acc',0.55); ctx.lineWidth=1; ctx.setLineDash([5,4]);
  ctx.beginPath();
  ctx.moveTo(Math.max(cx - secW/2 - 10, 2), yc_px);
  ctx.lineTo(Math.min(cx + secW/2 + 10, zW - 4), yc_px);
  ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle=TH.rgba('acc',0.75); ctx.font='9px Geist Mono,monospace'; ctx.textAlign='center';
  ctx.fillText('ȳ='+(props.yc*100).toFixed(2)+'cm (filo inf.)', cx, yc_px - 5);

  // ── σ(y) zone (zone 1) ────────────────────────────────────────
  const c_top = H_tot - props.yc;
  const c_bot = props.yc;
  const c_max = Math.max(c_top, c_bot);
  const N_SI    = fGetN_at(xPos);
  const sigma_N = props.A > 0 ? N_SI / props.A : 0;  // σ_N_tr for composite; σ_N actual for simple
  let sig_top_SI, sig_bot_SI, sig_max_abs;
  let _cmpLayers = null;  // sorted layer data for piecewise diagram (composite only)
  if (isComposite && props.layers_contribution && props.layers_contribution.length) {
    const I_tr = props.Ix, yc_g = props.yc_global, sigma_N_tr = sigma_N;
    _cmpLayers = props.layers_contribution.map((lc, li) => {
      const lay = seg.layers[li];
      const dims = fLayerDims(lay);
      return { n: lc.n, y_b: (lay.y_center||0) - dims.h/2, y_t: (lay.y_center||0) + dims.h/2 };
    }).sort((a, b) => a.y_b - b.y_b);
    const bL = _cmpLayers[0], tL = _cmpLayers[_cmpLayers.length - 1];
    sig_bot_SI = I_tr > 0 ? bL.n*(sigma_N_tr - M_at_x*(bL.y_b - yc_g)/I_tr) : bL.n*sigma_N_tr;
    sig_top_SI = I_tr > 0 ? tL.n*(sigma_N_tr - M_at_x*(tL.y_t - yc_g)/I_tr) : tL.n*sigma_N_tr;
    sig_max_abs = 1e-12;
    _cmpLayers.forEach(({ n, y_b, y_t }) => {
      [y_b, y_t].forEach(y => {
        const s = I_tr > 0 ? n*(sigma_N_tr - M_at_x*(y - yc_g)/I_tr) : n*sigma_N_tr;
        sig_max_abs = Math.max(sig_max_abs, Math.abs(s));
      });
    });
  } else {
    sig_top_SI = (props.Ix > 0 ? -M_at_x * c_top / props.Ix : 0) + sigma_N;
    sig_bot_SI = (props.Ix > 0 ?  M_at_x * c_bot / props.Ix : 0) + sigma_N;
    sig_max_abs = Math.max(Math.abs(sig_top_SI), Math.abs(sig_bot_SI), 1e-12);
  }

  // σ axis is centred in zone 1; diagram extends ± sigRange on each side
  const sigAxisX = zW + zW / 2;          // centre of zone 1
  const sigRange  = zW / 2 - padSide;   // max half-width

  // Axis line (zero-stress line)
  ctx.strokeStyle=TH.rgba('txt',0.18); ctx.lineWidth=0.8;
  ctx.beginPath(); ctx.moveTo(sigAxisX, yTop_px - 8); ctx.lineTo(sigAxisX, yBot + 8); ctx.stroke();

  // Top / bottom edge ticks
  ctx.strokeStyle=TH.rgba('txt',0.15); ctx.lineWidth=0.6;
  [yTop_px, yBot].forEach(py => {
    ctx.beginPath(); ctx.moveTo(sigAxisX-4, py); ctx.lineTo(sigAxisX+4, py); ctx.stroke();
  });

  // N/A reference line (dashed) when axial load is present
  if (N_SI !== 0) {
    const sigma_N_px = sigAxisX + (sigma_N / sig_max_abs) * sigRange;
    ctx.strokeStyle = TH.rgba('txt',0.28); ctx.lineWidth = 0.8; ctx.setLineDash([3,3]);
    ctx.beginPath(); ctx.moveTo(sigma_N_px, yTop_px - 6); ctx.lineTo(sigma_N_px, yBot + 6); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = TH.rgba('txt',0.35); ctx.font = '8px Geist Mono,monospace'; ctx.textAlign = 'center';
    ctx.fillText('N/A', sigma_N_px, yTop_px - 8);
  }

  // σ polygon — axis at centre, positive right, negative left
  const sig_top_px = sigAxisX + (sig_top_SI/sig_max_abs)*sigRange;
  const sig_bot_px = sigAxisX + (sig_bot_SI/sig_max_abs)*sigRange;

  if (_cmpLayers) {
    // Composite: piecewise trapezoidal σ diagram, one trapezoid per layer
    const I_tr = props.Ix, yc_g = props.yc_global, sigma_N_tr = sigma_N;
    _cmpLayers.forEach(({ n, y_b, y_t }) => {
      const sig_b = I_tr > 0 ? n*(sigma_N_tr - M_at_x*(y_b - yc_g)/I_tr) : n*sigma_N_tr;
      const sig_t = I_tr > 0 ? n*(sigma_N_tr - M_at_x*(y_t - yc_g)/I_tr) : n*sigma_N_tr;
      const cy_b = yBot - (y_b - yRef_c) * sc;
      const cy_t = yBot - (y_t - yRef_c) * sc;
      const cx_b = sigAxisX + (sig_b/sig_max_abs)*sigRange;
      const cx_t = sigAxisX + (sig_t/sig_max_abs)*sigRange;
      const avgSig = (sig_b + sig_t) / 2;
      ctx.beginPath();
      ctx.moveTo(sigAxisX, cy_b); ctx.lineTo(cx_b, cy_b);
      ctx.lineTo(cx_t, cy_t); ctx.lineTo(sigAxisX, cy_t);
      ctx.closePath();
      ctx.fillStyle = avgSig >= 0 ? TH.rgba('red',0.18) : TH.rgba('blue',0.18);
      ctx.fill();
      ctx.strokeStyle = avgSig >= 0 ? '#f07070dd' : '#60b8f5dd';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx_b, cy_b); ctx.lineTo(cx_t, cy_t); ctx.stroke();
      if (sig_b * sig_t < 0) {  // zero crossing inside this layer
        const t_frac = -sig_b / (sig_t - sig_b);
        const cy_0 = cy_b + (cy_t - cy_b) * t_frac;
        ctx.strokeStyle = TH.rgba('txt',0.4); ctx.lineWidth = 1; ctx.setLineDash([4,3]);
        ctx.beginPath(); ctx.moveTo(sigAxisX-sigRange-4, cy_0); ctx.lineTo(sigAxisX+sigRange+4, cy_0); ctx.stroke();
        ctx.setLineDash([]);
      }
    });
  } else if (sig_top_SI * sig_bot_SI < 0) {
    // Non-composite, sign changes — split into two colored triangles
    const t = -sig_bot_SI / (sig_top_SI - sig_bot_SI);
    const na_y = yBot + (yTop_px - yBot) * t;
    const upperIsPos = sig_top_SI > 0;
    ctx.beginPath();
    ctx.moveTo(sigAxisX, yTop_px); ctx.lineTo(sig_top_px, yTop_px); ctx.lineTo(sigAxisX, na_y);
    ctx.closePath();
    ctx.fillStyle = upperIsPos ? TH.rgba('red',0.18) : TH.rgba('blue',0.18); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sigAxisX, na_y); ctx.lineTo(sig_bot_px, yBot); ctx.lineTo(sigAxisX, yBot);
    ctx.closePath();
    ctx.fillStyle = upperIsPos ? TH.rgba('blue',0.18) : TH.rgba('red',0.18); ctx.fill();
    ctx.strokeStyle = TH.rgba('txt',0.4); ctx.lineWidth = 1; ctx.setLineDash([4,3]);
    ctx.beginPath(); ctx.moveTo(sigAxisX - sigRange - 4, na_y); ctx.lineTo(sigAxisX + sigRange + 4, na_y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = upperIsPos ? '#f07070dd' : '#60b8f5dd'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sig_top_px, yTop_px); ctx.lineTo(sig_bot_px, yBot); ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(sigAxisX, yTop_px); ctx.lineTo(sig_top_px, yTop_px);
    ctx.lineTo(sig_bot_px, yBot); ctx.lineTo(sigAxisX, yBot);
    ctx.closePath();
    const isPos = sig_top_SI >= 0;
    ctx.fillStyle = isPos ? TH.rgba('red',0.18) : TH.rgba('blue',0.18); ctx.fill();
    ctx.strokeStyle = isPos ? '#f07070dd' : '#60b8f5dd'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sig_top_px, yTop_px); ctx.lineTo(sig_bot_px, yBot); ctx.stroke();
  }

  // σ labels — clipped to stay inside zone 1
  const sig_top_u = fStressFromSI(sig_top_SI);
  const sig_bot_u = fStressFromSI(sig_bot_SI);
  ctx.font='9px Geist Mono,monospace';
  ctx.fillStyle = sig_top_SI > 0 ? TH.c('red') : TH.c('blue');
  ctx.textAlign = sig_top_px >= sigAxisX ? 'left' : 'right';
  ctx.fillText(sig_top_u.toFixed(2)+' '+fStressLabel(),
    sig_top_px + (sig_top_px>=sigAxisX ? 3 : -3), yTop_px + 10);
  ctx.fillStyle = sig_bot_SI < 0 ? TH.c('red') : TH.c('blue');
  ctx.textAlign = sig_bot_px >= sigAxisX ? 'left' : 'right';
  ctx.fillText(sig_bot_u.toFixed(2)+' '+fStressLabel(),
    sig_bot_px + (sig_bot_px>=sigAxisX ? 3 : -3), yBot - 4);

  // ── τ(y) zone (zone 2) ────────────────────────────────────────
  const scan  = isComposite ? fCompositeShearScan(seg) : fSimpleShearScan(seg);
  const scanI = isComposite ? scan.I_tr : scan.I;

  let tau_max_SI_diag = 0;
  if (scan.QoB_max > 0 && scanI > 0)
    tau_max_SI_diag = Math.abs(V_at_x) * scan.QoB_max / scanI;

  const tauAxisX = 2*zW + padSide;
  const tauRange  = 3*zW - tauAxisX - padSide;
  const tauScale  = tau_max_SI_diag > 1e-12 ? tau_max_SI_diag : 1;

  // Axis line
  ctx.strokeStyle=TH.rgba('txt',0.18); ctx.lineWidth=0.8;
  ctx.beginPath(); ctx.moveTo(tauAxisX, yTop_px - 8); ctx.lineTo(tauAxisX, yBot + 8); ctx.stroke();

  // Top / bottom edge ticks
  ctx.strokeStyle=TH.rgba('txt',0.15); ctx.lineWidth=0.6;
  [yTop_px, yBot].forEach(py => {
    ctx.beginPath(); ctx.moveTo(tauAxisX-4, py); ctx.lineTo(tauAxisX+4, py); ctx.stroke();
  });

  if (scan.y_arr.length > 1) {
    const pts = scan.y_arr.map((yg, i) => {
      const tau_SI = scanI > 0 ? Math.abs(V_at_x) * scan.QoB_arr[i] / scanI : 0;
      return [tauAxisX + (tau_SI / tauScale) * tauRange, toYc_d(yg)];
    });

    if (isComposite) {
      (seg.layers || []).forEach(lay => {
        const dims = fLayerDims(lay);
        const yc_l = lay.y_center || 0;
        [yc_l - dims.h/2, yc_l + dims.h/2].forEach(yb => {
          const py = toYc_d(yb);
          ctx.strokeStyle=TH.rgba('txt',0.12); ctx.lineWidth=0.6; ctx.setLineDash([3,3]);
          ctx.beginPath(); ctx.moveTo(tauAxisX, py); ctx.lineTo(tauAxisX+tauRange+4, py); ctx.stroke();
          ctx.setLineDash([]);
        });
      });
    }

    ctx.beginPath();
    ctx.moveTo(tauAxisX, pts[0][1]);
    pts.forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.lineTo(tauAxisX, pts[pts.length-1][1]);
    ctx.closePath();
    ctx.fillStyle=TH.rgba('orange',0.15); ctx.fill();

    ctx.strokeStyle='#f0a060cc'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    pts.forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.stroke();

    // τ_max label at the y of maximum τ
    let y_at_max = isComposite
      ? (props.yc_global != null ? props.yc_global : yRef_c + H_tot/2)
      : props.yc;
    let maxQoB = -Infinity;
    scan.y_arr.forEach((yg, i) => {
      if (scan.QoB_arr[i] > maxQoB) { maxQoB = scan.QoB_arr[i]; y_at_max = yg; }
    });
    const tau_max_u = fStressFromSI(tau_max_SI_diag);
    ctx.fillStyle=TH.c('orange'); ctx.font='9px Geist Mono,monospace'; ctx.textAlign='left';
    const tauLblX = Math.min(tauAxisX + tauRange + 2, W - 60);
    ctx.fillText(tau_max_u.toFixed(2)+' '+fStressLabel(), tauLblX, toYc_d(y_at_max) + 3);
  }

  // ── Save state for hover ──────────────────────────────────────
  fSecDiagState = { xPos, seg, props, M_at_x, V_at_x, H_tot, B_tot,
                    yBot, yTop_px, secH, sc, W, H,
                    sigAxisX, sigRange, sig_max_abs, sigma_N,
                    tauAxisX, tauRange, tauScale,
                    scan, scanI, yRef_c, tau_max_SI_diag };
  fAttachSecHover();

  // ── Info panel (below canvas) ─────────────────────────────────
  const Ix_cm4 = (props.Ix*1e8).toFixed(3), Iy_cm4 = (props.Iy*1e8).toFixed(3);
  const A_cm2  = (props.A*1e4).toFixed(3),  yc_cm  = (props.yc*100).toFixed(3);
  const c_cm   = (c_max*100).toFixed(3);
  const EI_SI  = fERef(seg) * props.Ix;
  const EI_str = EI_SI > 1e6 ? (EI_SI/1e6).toFixed(3)+' MN·m²' : EI_SI.toExponential(3)+' N·m²';
  const M_u    = fMomentFromSI(M_at_x);
  const V_u    = fForceFromSI(V_at_x);

  const N_u   = fForceFromSI(N_SI);
  const rows = [
    ['Ix',      Ix_cm4+' cm⁴',   'var(--acc)'],
    ['Iy',      Iy_cm4+' cm⁴',   'var(--txt2)'],
    ['A',       A_cm2 +' cm²',   'var(--txt2)'],
    ['ȳ',       yc_cm +' cm',    'var(--txt2)'],
    ['c',       c_cm  +' cm',    'var(--orange)'],
    ['EI',      EI_str,          'var(--blue)'],
    ['M(x)',    M_u.toFixed(3)+' '+fMomentLabel(),                             'var(--acc)'],
    ['V(x)',    V_u.toFixed(3)+' '+fForceLabel(),                              'var(--red)'],
    ...(N_SI !== 0 ? [
      ['N(x)',  N_u.toFixed(3)+' '+fForceLabel(),                              N_SI>0?'var(--red)':'var(--blue)'],
      ['σ_N',   fStressFromSI(sigma_N).toFixed(3)+' '+fStressLabel(),          N_SI>0?'var(--red)':'var(--blue)'],
    ] : []),
    ['σ tope',  sig_top_u.toFixed(3)+' '+fStressLabel(), sig_top_SI>0?'var(--red)':'var(--blue)'],
    ['σ bot',   sig_bot_u.toFixed(3)+' '+fStressLabel(), sig_bot_SI<0?'var(--red)':'var(--blue)'],
    ['τ_v máx', fStressFromSI(tau_max_SI_diag).toFixed(3)+' '+fStressLabel(), 'var(--orange)'],
  ];

  info.innerHTML = rows.map(([k,v,c])=>`
    <div style="display:flex;gap:4px;align-items:baseline;padding:2px 7px;border-radius:5px;background:rgba(var(--txt-rgb),0.03);white-space:nowrap">
      <span style="color:var(--txt3);font-size:10px">${k}</span>
      <span style="color:${c};font-weight:600;font-size:11px">${v}</span>
    </div>`).join('');
}

// ── INTERACTIVE σ(y) HOVER ────────────────────────────────────
// Store diagram geometry for hover hit-testing
let fSecDiagState = null;

function fAttachSecHover() {
  const cvs = document.getElementById('cvFlexSec');
  if (!cvs || cvs._secHoverAttached) return;
  cvs._secHoverAttached = true;

  function getYfromEvent(e) {
    if (!fSecDiagState) return null;
    const rect = cvs.getBoundingClientRect();
    const my   = (e.clientY - rect.top) * (cvs.height / rect.height) / (window.devicePixelRatio||1);
    const { yBot, secH, H_tot } = fSecDiagState;
    // Convert pixel y → fiber y (0=bottom, H_tot=top)
    const yf = (yBot - my) / (secH / H_tot);
    if (yf < -H_tot*0.1 || yf > H_tot*1.1) return null;
    return Math.max(0, Math.min(H_tot, yf));
  }

  function showHoverTip(e) {
    const st = fSecDiagState;
    if (!st) return;
    const yf = getYfromEvent(e);
    if (yf === null) { removeHoverTip(); return; }

    const { props, seg, M_at_x, V_at_x, scan, scanI, yRef_c, sigma_N } = st;
    const y_from_centroid = yf - props.yc;
    const n_hover = fNatY(seg, yRef_c + yf);
    const sigma_SI = n_hover * ((props.Ix > 0 ? -M_at_x * y_from_centroid / props.Ix : 0) + (sigma_N || 0));
    const sigma_u  = fStressFromSI(sigma_SI);

    // τ at yf: find closest scan point
    let tau_SI = 0;
    if (scan && scan.y_arr.length > 1 && scanI > 0) {
      const yg_target = yRef_c + yf;
      let minD = Infinity, idx = 0;
      scan.y_arr.forEach((yg2, i) => {
        const d = Math.abs(yg2 - yg_target);
        if (d < minD) { minD = d; idx = i; }
      });
      tau_SI = Math.abs(V_at_x) * scan.QoB_arr[idx] / scanI;
    }
    const tau_u = fStressFromSI(tau_SI);

    let tip = document.getElementById('fSecTip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'fSecTip';
      tip.style.cssText = 'position:absolute;pointer-events:none;background:rgba(var(--bg-rgb),0.95);border:1px solid rgba(var(--orange-rgb),0.4);border-radius:7px;padding:6px 10px;font-family:var(--mono);font-size:11px;z-index:100;white-space:nowrap;box-shadow:0 4px 16px rgba(var(--field-rgb),0.5)';
      document.body.appendChild(tip);
    }
    const sigColor = sigma_SI > 0 ? TH.c('red') : TH.c('blue');
    const yc_dist  = (y_from_centroid*100).toFixed(2);
    tip.innerHTML =
      `<span style="color:var(--txt3)">y = </span><span style="color:var(--orange)">${(yf*100).toFixed(2)} cm</span>` +
      ` <span style="color:var(--txt3)">· Δy = </span><span style="color:var(--txt2)">${yc_dist} cm</span><br>` +
      `<span style="color:var(--txt3)">σ = </span><span style="color:${sigColor};font-weight:700">${sigma_u.toFixed(3)} ${fStressLabel()}</span>` +
      ` &nbsp;·&nbsp; ` +
      `<span style="color:var(--txt3)">τ = </span><span style="color:var(--orange);font-weight:700">${tau_u.toFixed(3)} ${fStressLabel()}</span>`;

    let tx = e.clientX + 14, ty = e.clientY - 20;
    if (tx + 240 > window.innerWidth) tx = e.clientX - 250;
    tip.style.left = tx + 'px'; tip.style.top = ty + 'px';

    drawFlexSectionCrosshair(yf);
  }

  function removeHoverTip() {
    const tip = document.getElementById('fSecTip');
    if (tip) tip.style.display = 'none';
    // Redraw without crosshair
    if (fSecDiagState) drawFlexSection(fSecDiagState.xPos);
  }

  cvs.addEventListener('mousemove', e => {
    const tip = document.getElementById('fSecTip');
    if (tip) tip.style.display = '';
    showHoverTip(e);
  });
  cvs.addEventListener('mouseleave', removeHoverTip);
  cvs.addEventListener('touchmove', e => { e.preventDefault(); showHoverTip(e.touches[0]); }, {passive:false});
}

function drawFlexSectionCrosshair(yf) {
  const st = fSecDiagState;
  if (!st) return;
  drawFlexSection(st.xPos);

  const cvs = document.getElementById('cvFlexSec');
  if (!cvs) return;
  const ctx = cvs.getContext('2d');
  const { yBot, sc, W, props, M_at_x, V_at_x,
          sigAxisX, sigRange, sig_max_abs, sigma_N,
          tauAxisX, tauRange, tauScale, scan, scanI, yRef_c } = st;

  const y_px = yBot - yf * sc;

  // σ at yf — flexión compuesta: N/A + M·(y−ȳ)/I
  const sigma_SI = (props.Ix > 0 ? M_at_x * (yf - props.yc) / props.Ix : 0) + (sigma_N || 0);
  const sig_px   = sigAxisX + (sigma_SI / sig_max_abs) * sigRange;

  // τ at yf: find closest scan point
  let tau_SI = 0;
  if (scan && scan.y_arr.length > 1 && scanI > 0) {
    const yg_target = yRef_c + yf;
    let minD = Infinity, idx = 0;
    scan.y_arr.forEach((yg2, i) => {
      const d = Math.abs(yg2 - yg_target);
      if (d < minD) { minD = d; idx = i; }
    });
    tau_SI = Math.abs(V_at_x) * scan.QoB_arr[idx] / scanI;
  }
  const tau_px = tauAxisX + (tau_SI / tauScale) * tauRange;

  ctx.save();
  // Horizontal crosshair across all 3 zones
  ctx.strokeStyle = TH.rgba('acc',0.55);
  ctx.lineWidth = 1; ctx.setLineDash([3,3]);
  ctx.beginPath(); ctx.moveTo(0, y_px); ctx.lineTo(W, y_px); ctx.stroke();
  ctx.setLineDash([]);

  // Dot on σ curve (zone 1)
  ctx.beginPath(); ctx.arc(sig_px, y_px, 4, 0, Math.PI*2);
  ctx.fillStyle = sigma_SI > 0 ? TH.c('red') : TH.c('blue');
  ctx.fill(); ctx.strokeStyle=TH.c('txt'); ctx.lineWidth=1; ctx.stroke();

  // Dot on τ curve (zone 2)
  ctx.beginPath(); ctx.arc(tau_px, y_px, 4, 0, Math.PI*2);
  ctx.fillStyle = TH.c('orange');
  ctx.fill(); ctx.strokeStyle=TH.c('txt'); ctx.lineWidth=1; ctx.stroke();

  ctx.restore();
}

// ── FLEXION INIT ──────────────────────────────────────────────
function fInit() {
  fUndoStack.length = 0; fRedoStack.length = 0;
  fSegs.length = 0; fLoads.length = 0; fSupports.length = 0; fSid=0; fLid=0; fSpId=0;
  const id = ++fSid;
  fSegs.push({ id, xa:0, xb:1.0, secType:'rect', b:0.05, h:0.10, d:0.05, E: 200e9 }); // E in Pa
  // Push initial load directly without undo hook (fInit clears stacks)
  const L0 = fGetL(); const lid0 = ++fLid;
  fLoads.push({id:lid0, tipo:'pun', x:+(L0/2).toFixed(4), val:-1000});
  fRenderUnitPanel();
  fRenderSegs();
  fRenderLoads();
  fSupports.push({ id: ++fSpId, x: 0,       restrictV: true, restrictU: false, restrictTheta: false, kV: null, kTheta: null, deltaV: 0, deltaTheta: 0 });
  fSupports.push({ id: ++fSpId, x: fGetL(), restrictV: true, restrictU: false, restrictTheta: false, kV: null, kTheta: null, deltaV: 0, deltaTheta: 0 });
  fRenderSupports();
  fUpdateUndoUI();
  setTimeout(() => {
    fDrawSegBar(); drawBeamDiagram();
    // Share-link loading is handled centrally in main.js (loadFromHash).
  }, 80);
}

// ── GUARDAR / CARGAR PROYECTO ─────────────────────────────────
function fSaveProject() {
  const blob = new Blob([JSON.stringify(fGetProjectData(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'proyecto_flexion.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

function fLoadProject(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      const mErr = moduleMismatch(data, 'flexion');
      if (mErr) { fShowErr(mErr); return; }
      fApplyProjectData(data);
    }
    catch(err) {
      const box = document.getElementById('fErrBox');
      if (box) { box.textContent = 'Error al cargar: ' + err.message; box.style.display = 'block'; }
    }
  };
  reader.readAsText(file);
}

// ── COMPARTIR POR ENLACE ──────────────────────────────────────
function fGetProjectData() {
  const nEl = document.getElementById('fN');
  return {
    version: APP_VERSION,
    module: 'flexion',
    segs: JSON.parse(JSON.stringify(fSegs)),
    loads: JSON.parse(JSON.stringify(fLoads)),
    supports: JSON.parse(JSON.stringify(fSupports)),
    sid: fSid, lid: fLid, spid: fSpId,
    n: nEl ? nEl.value : '40',
    units: { fUnitLen, fUnitE, fUnitSpan, fUnitForce, fUnitDefl, fUnitStress, fUnitDeltaV, fUnitDeltaR }
  };
}

function fApplyProjectData(data) {
  const err = validateImport(data, ['segs', 'loads', 'supports']);
  if (err) { fShowErr(err); return false; }
  fPushUndo();
  fSegs.length = 0;     safeObjArray(data, 'segs').forEach(sg => fSegs.push(sg));
  fLoads.length = 0;    safeObjArray(data, 'loads').forEach(l  => fLoads.push(l));
  fSupports.length = 0; safeObjArray(data, 'supports').forEach(sp => fSupports.push(sp));
  coerceNums(fSegs, ['xa', 'xb', 'b', 'h', 'd', 't', 'bf', 'tf', 'hw', 'tw', 'E', 'E2']);
  coerceNums(fLoads, ['x', 'xa', 'xb', 'val', 'va', 'vb', 'T_inf', 'T_sup', 'alpha']);
  coerceNums(fSupports, ['x', 'kV', 'kTheta', 'deltaV', 'deltaTheta']);
  fSid  = data.sid  || fSegs.reduce((m,s) => Math.max(m,s.id||0), 0);
  fLid  = data.lid  || fLoads.reduce((m,l) => Math.max(m,l.id||0), 0);
  fSpId = data.spid || fSupports.reduce((m,s) => Math.max(m,s.id||0), 0);
  const nEl = document.getElementById('fN');
  if (nEl && data.n) nEl.value = data.n;
  const u = data.units || {};
  // Unknown unit codes (hand-edited file or damaged link) keep the current unit.
  if (isUnitKey(_fLenFactor,    u.fUnitLen))    fUnitLen    = u.fUnitLen;
  if (isUnitKey(_fEFactor,      u.fUnitE))      fUnitE      = u.fUnitE;
  if (isUnitKey(_fSpanFactor,   u.fUnitSpan))   fUnitSpan   = u.fUnitSpan;
  if (isUnitKey(_fForceFactor,  u.fUnitForce))  fUnitForce  = u.fUnitForce;
  if (isUnitKey(_fDeflFactor,   u.fUnitDefl))   fUnitDefl   = u.fUnitDefl;
  if (isUnitKey(_fStressFactor, u.fUnitStress)) fUnitStress = u.fUnitStress;
  if (isUnitKey(_fDeltaVFactor, u.fUnitDeltaV)) fUnitDeltaV = u.fUnitDeltaV;
  if (isUnitKey(_fDeltaRFactor, u.fUnitDeltaR)) fUnitDeltaR = u.fUnitDeltaR;
  fLastSolveData = null;
  Object.keys(fCharts).forEach(k => { if (fCharts[k]) { fCharts[k].destroy(); fCharts[k] = null; } });
  fRenderUnitPanel(); fRenderSegs(); fRenderLoads(); fRenderSupports();
  fUpdateUndoUI();
  setTimeout(() => { fDrawSegBar(); drawBeamDiagram(); fSolveUI(); }, 150);
  return true;
}

function fShareLink() {
  const err = e => { fShowErr('No se pudo copiar el enlace: ' + e.message); setTimeout(() => fShowErr(''), 4000); };
  try { shareProject('flexion', fGetProjectData(), 'hdrShareBtn', err); } catch(e) { err(e); }
}

// ── EXPORTAR RESULTADOS (CSV) ─────────────────────────────────
function fExportCSV() {
  if (!fLastSolveData) { fShowErr('Calcula primero para exportar resultados.'); setTimeout(() => fShowErr(''), 3500); return; }
  const d = fLastSolveData, nN = d.nEl + 1;
  const header = ['x [m]', `v [${fDeflLabel()}]`, 'theta [mrad]', `M [${fMomentLabel()}]`, `sigma [${fStressLabel()}]`];
  const rows = [];
  for (let i = 0; i < nN; i++) {
    rows.push([
      (d.xN ? d.xN[i] : i * d.le).toFixed(6),
      fDeflFromSI(d.v_nodes[i]).toFixed(6),
      (d.th_nodes[i] * 1000).toFixed(6),
      fMomentFromSI(d.M_nodes[i]).toFixed(6),
      d.sigma_crit_nodes ? fStressFromSI(d.sigma_crit_nodes[i]).toFixed(6) : '',
    ]);
  }
  downloadText('resultados_flexion.csv', toCSV(header, rows), 'text/csv');
}

// ── EXPORTAR RESULTADOS (PNG) ─────────────────────────────────
function fExportPNG() {
  if (!fLastSolveData) { fShowErr('Calcula primero para exportar resultados.'); setTimeout(() => fShowErr(''), 3500); return; }
  const L = fLastSolveData.L || 0;
  exportResultsPNG({
    title: `MM1 Libre v${APP_VERSION} — Flexión Simple FEM`,
    subtitle: `L = ${fSpanFmt(L)} ${fUnitSpan}  ·  ${fSegs.length} segmento(s)  ·  ${fLoads.length} carga(s)  ·  ${fSupports.length} apoyo(s)`,
    accent: TH.c('blue'),
    headerTint: TH.rgba('blue',0.08),
    diagramId: 'fBeam', diagramH: (() => { const sv = document.querySelector('#fBeam svg'); const vb = sv && (sv.getAttribute('viewBox') || '').split(/\s+/).map(Number); return vb && vb[2] ? Math.round(900 * vb[3] / vb[2]) : 160; })(),
    chartIds: ['fcV2','fcM','fcTheta','fcV','fcQ','fcN','fcTau','fcSig','fcRas'], charts: fCharts,
    metrics: { rowId: 'fMrow', itemSel: '.rs', lblSel: '.rs-l', valSel: '.rs-v', spacing: 170 },
    filename: 'resultados_fem.png',
  });
}

window.addEventListener('resize', () => {
  fDrawSegBar();
  drawBeamDiagram();
});

// ── RESUMEN Y TABLA "MÁXIMOS Y VERIFICACIÓN" ──────────────────
// Recibe los resultados de fSolve (SI salvo M_data, que viene en unidades de
// pantalla) y arma: fichas de resumen (reacciones, |M| máx, |v| máx, |σ| máx),
// la tabla de máximos en valor absoluto con el signo en la nota, y la línea
// de equilibrio (ΣFy, ΣM respecto de x = 0 y ΣFx si hay axial), calculada
// aparte de la solución con las cargas tal como se ingresaron.
function fRenderSummary(r) {
  const { reactions, axialReactions, xN, nEl, xs_m, M_data, MMaxVal, xMMax, v_nodes, th_nodes,
          V_left, V_right, sigma_crit_nodes, sigExt, tau_max_elem, N_elem_arr, L } = r;
  const FU = fForceLabel(), MU = fMomentLabel(), DU = fDeflLabel(), SU = fStressLabel();
  const X = x => `x = ${fmtX(fSpanFromSI(x))} ${fUnitSpan}`;
  const XA = r => fmtXAt(r, x => fmtX(fSpanFromSI(x)), fUnitSpan);   // x o tramo del |máx| (absMaxAt)
  const names = fSupportNames();
  const sorted = [...fSupports].sort((a, b) => (+a.x) - (+b.x));
  const tiles = [], rows = [];
  const scaleR = Math.max(1e-30, ...Object.values(reactions).map(Math.abs));

  // reacciones por apoyo
  sorted.forEach(s => {
    const n = names.get(s.id), ni = fNodeNear(+s.x), k = fSupportKind(s);
    const Rv = reactions[2 * ni] || 0, Rm = reactions[2 * ni + 1] || 0, Rx = axialReactions[ni] || 0;
    if (s.restrictU && Math.abs(Rx) > scaleR * 1e-9) {
      const v = fmtSI(fForceFromSI(Math.abs(Rx)));
      tiles.push({ l: `H<sub>${n}</sub>`, v, u: FU, n: Rx > 0 ? '→' : '←' });
      rows.push([`H<sub>${n}</sub>`, `${v} ${FU} ${Rx > 0 ? '→' : '←'}`, X(+s.x)]);
    }
    if (k.rigidV || k.springV) {
      const v = fmtSI(fForceFromSI(Math.abs(Rv)));
      const note = (Math.abs(Rv) < scaleR * 1e-9 ? '' : Rv > 0 ? '↑' : 'hacia abajo') + (k.springV ? (Rv ? ' · resorte' : 'resorte') : '');
      tiles.push({ l: `R<sub>${n}</sub>`, v, u: FU, n: note.trim() });
      rows.push([`R<sub>${n}</sub>`, `${v} ${FU} ${Math.abs(Rv) < scaleR * 1e-9 ? '' : Rv > 0 ? '↑' : '↓'}`, X(+s.x) + (k.springV ? ' · resorte' : '')]);
    }
    if (k.rigidT || k.springT) {
      const v = fmtSI(fMomentFromSI(Math.abs(Rm))), rot = Math.abs(Rm) < scaleR * 1e-9 ? '' : Rm > 0 ? '↺' : '↻';
      tiles.push({ l: `M<sub>${n}</sub>`, v, u: MU, n: (rot + ' ' + (k.springT ? 'resorte de giro' : k.base === 'emp' ? 'en el empotramiento' : '')).trim() });
      rows.push([`M<sub>${n}</sub>`, `${v} ${MU} ${rot}`, X(+s.x) + (k.springT ? ' · resorte de giro' : '')]);
    }
  });
  // las reacciones van en fichas solo si son pocas (si no, quedan en la tabla)
  const nReac = tiles.length;
  if (nReac > 4) tiles.length = 0;

  // M: |M| máx con su signo y el extremo del signo contrario
  const Mabs = Math.abs(MMaxVal), MabsD = fmtSI(fMomentFromSI(Mabs));
  const sgnTxt = v => v > 0 ? 'positivo' : 'negativo';
  // M constante en un tramo (flexión pura): se informa el tramo, no un punto cualquiera
  let xMtxt = X(xMMax);
  { const rM = absMaxAt(M_data, xs_m); if (rM.x1 > rM.x0 && Math.abs(rM.m - fMomentFromSI(Mabs)) <= fMomentFromSI(Mabs) * 1e-6) xMtxt = XA(rM); }
  let iPos = -1, iNeg = -1;
  M_data.forEach((m, i) => { if (m > 0 && (iPos < 0 || m > M_data[iPos])) iPos = i; if (m < 0 && (iNeg < 0 || m < M_data[iNeg])) iNeg = i; });
  tiles.push({ l: '|M| máx', v: MabsD, u: MU, n: xMtxt + (Mabs > 0 ? ' · ' + sgnTxt(MMaxVal) : ''), hl: true });
  rows.push(['|M|<sub>máx</sub>', `${MabsD} ${MU}`, xMtxt + (Mabs > 0 ? ' · ' + sgnTxt(MMaxVal) : '')]);
  const iOpp = MMaxVal > 0 ? iNeg : iPos;
  if (iOpp >= 0 && Math.abs(M_data[iOpp]) > fMomentFromSI(Mabs) * 1e-6) {
    const m = M_data[iOpp];
    rows.push([m > 0 ? 'M<sub>máx</sub> positivo' : 'M<sub>mín</sub> negativo', `${m > 0 ? '+' : ''}${fmtSI(m)} ${MU}`, X(+xs_m[iOpp])]);
  }
  // V
  const xsV = [], VE = [];
  for (let e = 0; e < nEl; e++) { xsV.push(xN[e], xN[e + 1]); VE.push(V_right[e], V_left[e + 1]); }
  const rV = absMaxAt(VE, xsV);
  rows.push(['|V|<sub>máx</sub>', `${fmtSI(fForceFromSI(rV.m))} ${FU}`, XA(rV)]);
  // v y θ
  const iv = absMaxAt(v_nodes, xN).i, it = absMaxAt(th_nodes, xN).i;
  const vAt = sorted.find(s => Math.abs(xN[fNodeNear(+s.x)] - xN[iv]) < 1e-12);
  const vNote = X(xN[iv]) + (Math.abs(v_nodes[iv]) > 0 ? (v_nodes[iv] < 0 ? ' · hacia abajo' : ' · hacia arriba') : '') +
                (vAt ? ` · en el apoyo ${names.get(vAt.id)}` : '');
  const vD = fmtSI(fDeflFromSI(Math.abs(v_nodes[iv])));
  tiles.push({ l: '|v| máx', v: vD, u: DU, n: X(xN[iv]) + (vAt ? ` · en ${names.get(vAt.id)}` : '') });
  rows.push(['|v|<sub>máx</sub>', `${vD} ${DU}`, vNote]);
  // giro en los apoyos que lo dejan libre (o con resorte): θ_A / θ_B …
  const thSup = sorted.filter(s => !(s.restrictTheta && s.kTheta == null));
  const thAtMax = thSup.find(s => fNodeNear(+s.x) === it);
  // |θ| máx en un apoyo con varios apoyos que giran: ya está en la fila θ_A / θ_B (una fila menos)
  if (!(thAtMax && thSup.length > 1))
    rows.push(['|θ|<sub>máx</sub>', `${fmtSI(Math.abs(th_nodes[it]) * 1000)} mrad`, X(xN[it]) + (thAtMax ? ` · en el apoyo ${names.get(thAtMax.id)}` : '')]);
  // con un solo apoyo que gira y el máximo justo ahí, la fila diría lo mismo dos veces
  if (thSup.length && !(thSup.length === 1 && thAtMax)) {
    const sgn = v => (v > 0 ? '+' : '') + fmtSI(v);
    const tv = thSup.map(s => th_nodes[fNodeNear(+s.x)] * 1000);
    const lbl = thSup.map(s => names.get(s.id));
    // con varios apoyos la unidad va en la nota: la columna de valores queda angosta
    rows.push([lbl.map(n => `θ<sub>${n}</sub>`).join(' / '), thSup.length === 1 ? `${sgn(tv[0])} mrad` : tv.map(sgn).join(' / '),
      thSup.length === 1 ? X(+thSup[0].x) + ' · apoyo' : 'mrad · en los apoyos']);
  }
  // σ y τ
  const rs = absMaxAt(sigma_crit_nodes, xN), is = rs.i;
  // valores por elemento: cada uno vale en todo el elemento (tramo de bordes xN[e]…xN[e+1]);
  // si el máximo es un solo elemento, se informa su centro
  const elemMax = arr => {
    const xs = [], vs = [];
    for (let e = 0; e < arr.length; e++) { xs.push(xN[e], xN[e + 1]); vs.push(arr[e], arr[e]); }
    const r = absMaxAt(vs, xs), e0 = r.i >> 1;
    if (!(r.x1 > r.x0 + (xN[e0 + 1] - xN[e0]) * 1.001)) r.x0 = r.x1 = (xN[e0] + xN[e0 + 1]) / 2;
    r.i = e0; return r;
  };
  const ru = elemMax(tau_max_elem);
  // τ = V·Q/(I·b): si el elemento del máximo contiene el |V| máx, se informa esa x (y no el centro
  // del elemento, que depende de la malla)
  if (!(ru.x1 > ru.x0) && rV.x0 >= xN[ru.i] - 1e-12 && rV.x0 <= xN[ru.i + 1] + 1e-12) { ru.x0 = rV.x0; ru.x1 = rV.x1; }
  const sD = fmtSI(fStressFromSI(Math.abs(sigma_crit_nodes[is])));
  tiles.push({ l: '|σ| máx', v: sD, u: SU, n: XA(rs) + ' · fibra crítica' });
  // σ máx de tracción y de compresión por separado, con su fibra (sigExt, flexion-solve.js)
  if (sigExt && sigExt.xs.length) {
    const sm = Math.max(...sigExt.pos, ...sigExt.neg.map(Math.abs)) || 1;
    const rP = absMaxAt(sigExt.pos, sigExt.xs), rC = absMaxAt(sigExt.neg, sigExt.xs);
    const same = rP.m > sm * 1e-9 && rC.m > sm * 1e-9 && Math.abs(rP.m - rC.m) <= sm * 1e-6 &&
                 Math.abs(rP.x0 - rC.x0) <= (L || 1) * 1e-9 && Math.abs(rP.x1 - rC.x1) <= (L || 1) * 1e-9;
    if (same) {   // sección simétrica sin N: el mismo valor con los dos signos, en una sola fila
      const lado = f => ({ 'fibra superior': 'arriba', 'fibra inferior': 'abajo' })[f] || 'en la ' + f;
      rows.push(['σ<sub>máx</sub>', `±${fmtSI(fStressFromSI(rP.m))} ${SU}`, `${XA(rP)} · (+) ${lado(sigExt.posF[rP.i])}, (−) ${lado(sigExt.negF[rC.i])}`]);
    } else {
      if (rP.m > sm * 1e-9) rows.push(['σ<sub>máx</sub> tracción', `+${fmtSI(fStressFromSI(rP.m))} ${SU}`, XA(rP) + ' · ' + sigExt.posF[rP.i]]);
      if (rC.m > sm * 1e-9) rows.push(['σ<sub>máx</sub> compresión', `${fmtSI(fStressFromSI(-rC.m))} ${SU}`, XA(rC) + ' · ' + sigExt.negF[rC.i]]);
    }
  } else {
    rows.push(['|σ|<sub>máx</sub>', `${sD} ${SU}`, XA(rs) + ' · fibra crítica, ' + (sigma_crit_nodes[is] >= 0 ? 'tracción' : 'compresión')]);
  }
  rows.push(['|τ|<sub>máx</sub>', `${fmtSI(fStressFromSI(Math.abs(tau_max_elem[ru.i])))} ${SU}`, XA(ru) + ' · eje neutro (VQ/Ib)']);
  const NMax = N_elem_arr ? Math.max(0, ...Array.from(N_elem_arr).map(Math.abs)) : 0;
  if (NMax > 0) {
    const rN = elemMax(N_elem_arr), iN = rN.i;
    rows.push(['|N|<sub>máx</sub>', `${fmtSI(fForceFromSI(NMax))} ${FU}`, XA(rN) + ' · ' + (N_elem_arr[iN] > 0 ? 'tracción' : 'compresión')]);
  }

  // ── equilibrio (cargas tal como se ingresaron + reacciones) ──
  let Fy = 0, Mo = 0, Fx = 0, Fscale = 0, Mscale = 0;
  const addF = (F, x) => { Fy += F; Mo += F * x; Fscale += Math.abs(F); Mscale += Math.abs(F * x); };
  const addQ = (fn, a, b) => {                       // ∫q dx y ∫q·x dx por punto medio (400 tramos)
    const n = 400, h = (b - a) / n;
    for (let i = 0; i < n; i++) { const x = a + (i + 0.5) * h, q = fn(x); if (isFinite(q)) addF(q * h, x); }
  };
  fLoads.forEach(l => {
    if (l.tipo === 'pun') addF(+l.val || 0, +l.x || 0);
    else if (l.tipo === 'mom') { Mo += (+l.val || 0); Mscale += Math.abs(+l.val || 0); }
    else if (l.tipo === 'dis') { const a = +l.xa || 0, b = +l.xb || 0, q = +l.val || 0; addF(q * (b - a), (a + b) / 2); }
    else if (l.tipo === 'tri') {
      const a = +l.xa || 0, b = +l.xb || 0, qa = +l.va || 0, qb = +l.vb || 0, d = b - a;
      if (d > 0) { const F = (qa + qb) / 2 * d; const xc = (qa + qb) ? a + d * (qa + 2 * qb) / (3 * (qa + qb)) : a; addF(F, xc); if (!(qa + qb)) addQ(x => qa + (qb - qa) * (x - a) / d, a, b); }
    }
    else if (l.tipo === 'pol') addQ(x => fForceToSI(evalExpr(l.expr, x, L)), +l.xa || 0, l.xb != null ? +l.xb : L);
    else if (l.tipo === 'axial') { Fx += (+l.val || 0); }
  });
  for (let ni = 0; ni <= nEl; ni++) {
    const Rv = reactions[2 * ni], Rm = reactions[2 * ni + 1];
    if (Rv) addF(Rv, xN[ni]);
    if (Rm) { Mo += Rm; Mscale += Math.abs(Rm); }
  }
  let FxS = Math.abs(Fx);
  Object.entries(axialReactions).forEach(([ni, R]) => { Fx += R; FxS += Math.abs(R); });
  // tolerancia 10⁻⁴ de la escala: con mallas finas (le chico, EI/le³ enorme) el
  // redondeo de la solución deja residuos de ~10⁻⁶ relativos, que no son error del modelo
  const eqItem = (lbl, res, sc, conv, u) => {
    const good = Math.abs(res) <= 1e-4 * Math.max(sc, 1e-12);
    const dec = Math.min(8, Math.max(0, 3 - Math.floor(Math.log10(Math.max(Math.abs(conv(sc)), 1e-12)))));
    const tip = `residuo ${fmtSI(conv(res))} ${u} · ${(Math.abs(res) / Math.max(sc, 1e-30) * 100).toExponential(1)} % de la escala`;
    return `<span class="${good ? 'eq-ok' : 'eq-bad'}" title="${tip}">${lbl} = ${fmtSI(good ? 0 : conv(res), 4, good ? dec : null)} ${u} ${good ? '✓' : '⚠'}</span>`;
  };
  const eq = [];
  if (Fscale > 0) eq.push(eqItem('ΣF<sub>y</sub>', Fy, Fscale, fForceFromSI, FU));
  eq.push(eqItem('ΣM<sub>(x = 0)</sub>', Mo, Mscale + Fscale * L, fMomentFromSI, MU));
  if (FxS > 0) eq.push(eqItem('ΣF<sub>x</sub>', Fx, FxS, fForceFromSI, FU));
  if (!fLoads.length || Fscale + Mscale === 0) eq.push('<span>sin cargas mecánicas: reacciones solo por temperatura o desplazamientos impuestos</span>');
  const relErr = Fscale > 0 ? Math.abs(Fy) / Fscale : 0;
  if (relErr > 0.05) fShowErr(`Advertencia: error de equilibrio = ${(relErr * 100).toFixed(1)} %. Verificá los apoyos y el modelo (los resultados se muestran igual, pero pueden indicar un modelo incorrecto).`);

  document.getElementById('fMrow').innerHTML = tiles.map(t =>
    `<div class="rs${t.hl ? ' hl' : ''}"><span class="rs-l">${t.l}</span><span class="rs-v"><b>${t.v}</b> <span class="rs-u">${t.u}</span></span><span class="rs-n">${t.n || '&nbsp;'}</span></div>`).join('');
  document.getElementById('fTMaxV').innerHTML =
    `<table class="maxv"><tbody>${rows.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td class="num">${b}</td><td>${c}</td></tr>`).join('')}</tbody></table>
     <div class="eqline">${eq.join('')}</div>`;
  // barra inferior del celular
  const mb = document.getElementById('fMobMax');
  if (mb) mb.innerHTML = `<span class="rs-l">|M| máx</span> <b>${MabsD}</b> <span class="rs-u">${MU}</span>`;
}

// ── DIAGRAMAS A MOSTRAR ───────────────────────────────────────
// V, M, θ y v prendidos; q, τ y σ apagados. N(x) solo aparece cuando hay carga
// axial o algún apoyo con u = 0, y entonces está prendido. La elección se
// guarda en el navegador (no en el proyecto).
const F_SHOW_DEF = { V: true, M: true, th: true, v: true, q: false, N: true, tau: false, sig: false };
const F_SHOW_LBL = { V: 'V', M: 'M', th: 'θ', v: 'v', q: 'q', N: 'N', tau: 'τ(x)', sig: 'σ(x)' };
let fNAvail = false;
const fShow = (() => {
  let o = {};
  try { o = JSON.parse(localStorage.getItem('mm1_fshow') || '{}') || {}; } catch (e) { o = {}; }
  const r = {}; for (const k in F_SHOW_DEF) r[k] = typeof o[k] === 'boolean' ? o[k] : F_SHOW_DEF[k];
  return r;
})();
function fToggleShow(k, on) {
  fShow[k] = !!on;
  try { localStorage.setItem('mm1_fshow', JSON.stringify(fShow)); } catch (e) {}
  fApplyShow();
  if (fLastSolveData && LECT.f && LECT.f.x !== null) lectSet('f', LECT.f.x, null, true);
}
function fApplyShow() {
  document.querySelectorAll('#fCharts .cc[data-k]').forEach(el => {
    const k = el.dataset.k;
    if (k === 'ras') return;                         // la rasante sigue su propia lógica
    if (k === 'N') el.style.display = fNAvail ? '' : 'none';
    el.classList.toggle('off', !fShow[k]);
  });
  if (fLastSolveData) requestAnimationFrame(() => drawBeamDiagram());   // el esquema sigue la x del primer diagrama visible
  const bar = document.getElementById('fShow');
  if (!bar) return;
  bar.innerHTML = '<span class="mostrar-l">Mostrar</span>' + Object.keys(F_SHOW_DEF)
    .filter(k => k !== 'N' || fNAvail)
    .map(k => `<label><input type="checkbox"${fShow[k] ? ' checked' : ''} onchange="fToggleShow('${k}',this.checked)"><span class="sym">${F_SHOW_LBL[k]}</span></label>`).join('');
}

// ── CELULAR: pestañas Datos / Resultados y barra inferior ─────
// En pantallas ≤ 860 px el módulo muestra una sola de las dos columnas. Al
// calcular se pasa a Resultados; desde Datos, la barra inferior muestra |M| máx
// y vuelve a los resultados.
function fIsMobile() { return isMobileW(); }
function fMobTab(t) { mobTab('f', t); }
function fUpdateMobBar() { updateMobBar('f'); }


// ── LECTURA EN x (Flexión) ───────────────────────────────────
lectInit('f', {
  host: 'fLect',
  L: () => (fLastSolveData && fLastSolveData.L) || fGetL(),
  series: () => [['V', 'fcV2', 'red', () => fForceLabel()], ['M', 'fcM', 'blue', () => fMomentLabel()], ['th', 'fcTheta', 'green', () => 'mrad'], ['v', 'fcV', 'purple', () => fDeflLabel()],
                 ['q', 'fcQ', 'teal', () => fFpLLabel()], ['N', 'fcN', 'blue', () => fForceLabel()], ['tau', 'fcTau', 'red', () => fStressLabel()], ['sig', 'fcSig', 'red', () => fStressLabel()]]
    .filter(([k]) => fShow[k] && (k !== 'N' || fNAvail)).map(([k, id, c, u]) => ({ id, sym: F_SHOW_LBL[k], unit: u(), col: TH.c(c) })),
  where: x => {
    const i = fSegs.findIndex(q => x >= q.xa - 1e-9 && x <= q.xb + 1e-9);
    const sup = fSupports.find(s => Math.abs(+s.x - x) < 1e-9);
    return 'S' + ((i < 0 ? fSegs.length - 1 : i) + 1) + (sup ? ' · apoyo ' + fSupportNames().get(sup.id) : '');
  },
  notable: () => {
    const L = (fLastSolveData && fLastSolveData.L) || fGetL(), out = [{ x: 0, t: 'x = 0' }, { x: L, t: 'x = L' }];
    const names = fSupportNames();
    fSupports.forEach(s => out.push({ x: +s.x, t: 'apoyo ' + names.get(s.id) }));
    fSegs.slice(0, -1).forEach(s => out.push({ x: +s.xb, t: 'cambio de sección' }));
    fLoads.forEach(l => {
      if (l.tipo === 'pun') out.push({ x: +l.x, t: 'P' });
      else if (l.tipo === 'mom') out.push({ x: +l.x, t: 'C' });
      else if (l.tipo === 'axial') out.push({ x: +l.x, t: 'N' });
      else { out.push({ x: +l.xa || 0, t: 'inicio de carga' }); out.push({ x: l.xb != null ? +l.xb : L, t: 'fin de carga' }); }
    });
    const d = fLastSolveData;
    if (d) {
      const mc = DGChart.getChart('fcM'), vc = DGChart.getChart('fcV'), Vc = DGChart.getChart('fcV2');
      const amax = c => { if (!c) return null; const p = c.data.datasets[0].data; let k = 0; p.forEach((q, i) => { if (Math.abs(q.y) > Math.abs(p[k].y)) k = i; }); return +p[k].x; };
      const xm = amax(mc), xv = amax(vc);
      if (xm !== null) out.push({ x: xm, t: '|M| máx' });
      if (xv !== null) out.push({ x: xv, t: '|v| máx' });
      if (Vc) { const p = Vc.data.datasets[0].data; for (let i = 0; i + 1 < p.length; i++) if (+p[i].x < +p[i + 1].x && p[i].y * p[i + 1].y < 0) out.push({ x: +p[i].x + (+p[i + 1].x - +p[i].x) * p[i].y / (p[i].y - p[i + 1].y), t: 'V = 0' }); }
    }
    return out;
  },
  onX: (x, srcId) => {
    if (!fLastSolveData) return;
    Object.keys(fCharts).forEach(id => {
      const ch = fCharts[id]; if (!ch || !ch._args) return;
      fSelectedPoints[id] = lectNearestIdx(ch._args[1], x);
      fSelQuiet = id !== srcId;
      try { fMkChart(...ch._args); } finally { fSelQuiet = false; }
    });
    fReadX = x;
    drawBeamDiagram();
  },
});
