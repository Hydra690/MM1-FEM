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
  if(relRange<0.001&&yAbs>1e-30){yConfig.min=Math.min(0,yMin*1.15);yConfig.max=Math.max(0,yMax*1.15);}   // casi constante: desde 0 (el ruido no se ve), marcas con coma (draw.js)
  if(reverseY) yConfig.reverse = true;
  if(includeZero){
    yConfig.min = Math.min(0, yMin);   // hard floor at 0
    delete yConfig.max;                // cancel narrow-range zoom ceiling
    yConfig.suggestedMax = yMax > 0 ? yMax * 1.15 : 0;
  }

  const chart = new DGChart(document.getElementById(id), {
    type:'line',
    data:{datasets:[{data:labels.map((x,i)=>({x:+x,y:data[i]})),borderColor:color,backgroundColor:color+'14',fill:true,tension:stepped?0:tension,pointRadius:()=>F_MALLA.pointR(id),pointBackgroundColor:TH.c('bg2'),pointBorderColor:color,pointBorderWidth:1.4,pointHoverRadius:4,pointHitRadius:12,borderWidth:1.5,stepped:stepped||false}]},
    options:{responsive:true,maintainAspectRatio:false,animation:{duration:280},interaction:{mode:'nearest',intersect:false},layout:{padLeft:fChartPad[0],padRight:fChartPad[1]},
      onClick:(evt,elements,ci)=>{
        // Wrapped so a redraw error can't bubble through the Chart.js CDN bundle
        // (where the browser would mask it as an opaque "Script error.").
        try {
          const pts=ci.getElementsAtEventForMode(evt,'nearest',{intersect:false},true);
          if(pts.length){
            fSelectedPoints[id]=pts[0].index;
            if (F_MALLA.on) F_MALLA.selectX(+labels[pts[0].index], true);   // discretización: elemento que contiene la x tocada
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
      scales:{x:{type:'linear',min:+labels[0],max:+labels[labels.length-1],grid:{color:TH.rgba('txt',0.03)},ticks:{color:TH.c('txt4'),font:{family:'Geist Mono,monospace',size:10},maxTicksLimit:6,callback:v=>fmtX(+v)}},y:yConfig}
    }
  });
  chart._args = [id, labels, data, color, yLbl, stepped, dec, reverseY, tension, includeZero];
  fCharts[id] = chart;
  if (F_MALLA.on) { F_MALLA.decorate(id, chart); try { chart.update('none'); } catch (e) {} }
}

// ── ESQUEMA DE LA VIGA (SVG) ───────────────────────────────────
// Misma escala x que los diagramas (márgenes F_PAD_L / F_PAD_R iguales a los
// de DGChart con options.layout.padLeft), para que esquema y diagramas queden
// alineados. Símbolos y ubicador de rótulos: DGSym (draw.js). Diseño: tableros
// "Flexión completa", "Apoyo elástico", "Gradiente térmico" y "Resortes" del lienzo.
const F_PAD_L = 60, F_PAD_R = 14;
// Una fuerza axial en un extremo se dibuja afuera de la viga (empuja o tira desde el lado de afuera): en el
// extremo derecho hace falta más margen. Lo usan los diagramas (al calcular) y el esquema, para alinear las x.
function fPad() {
  const L = fGetL() || 1;
  const d = fLastSolveData;
  const der = fLoads.some(l => l.tipo === 'axial' && +l.val && +l.x >= L * (1 - 1e-6))
    || !!(d && d.axialReactions && fSupports.some(sp => sp.restrictU && +sp.x >= L * (1 - 1e-6) && Math.abs(d.axialReactions[d.nEl] || 0) > 0));   // H en el extremo derecho
  return [F_PAD_L, der ? 52 : F_PAD_R];
}
let fChartPad = [F_PAD_L, F_PAD_R];   // márgenes con que se armaron los diagramas del último cálculo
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

function fSchemeSVG(W, selX, span, noMesh) {
  const L = fGetL() || 1;
  const PAD = fPad(), X0 = span ? span[0] : PAD[0], X1 = span ? span[1] : W - PAD[1];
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
  // reacciones horizontales (u = 0): una fila más entre los apoyos y las reacciones verticales
  const scR = solved ? fReacScale() : 0;
  const hasH = solved && fSupports.some(sp => sp.restrictU && Math.abs((res.axialReactions || {})[fNodeNear(+sp.x)] || 0) > scR * 1e-9);
  const dH = hasH ? 28 : 0, yH = yb + BH + 58 + deep;   // debajo de las letras de los apoyos
  const yReac1 = yb + 60 + deep + dH, yReac2 = yb + 94 + deep + dH;
  const compact = W < 600;                              // celular: valores en dos líneas y más aire
  const yCota = yb + (solved ? (compact ? 172 : 128) : 78) + deep + dH;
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
  if (!noMesh) o.push(F_MALLA.overlay(sx, yb - BH, yb + BH));   // discretización: nodos y elemento elegido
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
    else if (k.base === 'resV' && s.ten) {
      const ct = solved && (res.contact || []).find(c => c.id === s.id), loose = !!(ct && ct.slack), dash = loose ? 'stroke-dasharray="5 4"' : '';
      if (s.ten.up !== false) {          // al techo: barra hasta arriba con el techo rayado
        const yC = Math.max(2, top - 2);
        o.push(S.line(X, yb - BH, X, yC + 3, C.beam, 2.6, dash) + S.line(X - 16, yC, X + 16, yC, C.beam, 1.5));
        for (let xx = X - 12; xx <= X + 16; xx += 7) o.push(S.line(xx, yC, xx - 5, yC - 5, C.beam, 1));
        lab.add([X - 17, yC - 6, X + 17, yb - BH]);
        g = { svg: '', box: [X - 4, yTop, X + 4, yTop + 4] };
      } else {                           // al piso: puntal hasta el suelo
        o.push(S.line(X, yTop, X, yTop + 36, C.beam, 2.6, dash));
        g = { svg: S.ground(X - 16, X + 16, yTop + 36, C.beam), box: [X - 17, yTop, X + 17, yTop + 43] };
      }
      const kt = 'k = ' + v4(fSpringKVFromSI(s.kV)) + ' ' + fSpringKVLabel(), d0 = Math.abs(+s.deltaV || 0) > 0 ? 'δ₀ = ' + v4(fDeltaVFromSI(-(+s.deltaV) * (s.ten.up === false ? -1 : 1))) + ' ' + fDeltaVLabel() : '';
      const yk = s.ten.up !== false ? yb - BH - 22 : yTop + 26, lft = side > 0;   // del lado de adentro de la viga
      const cand = dy => lft ? [[X - 10, yk + dy, 'end'], [X + 10, yk + dy, 'start']] : [[X + 10, yk + dy, 'start'], [X - 10, yk + dy, 'end']];
      if (compact || !d0) { lab.place(kt, C.spring, [...cand(0), ...cand(-14), ...cand(14)], 400); if (d0) lab.place(d0, C.spring, [...cand(14), ...cand(-14), ...cand(28)], 400); }
      else lab.place(kt + ' · ' + d0, C.spring, [...cand(0), ...cand(-14), ...cand(14)], 400);
      if (loose) lab.place(s.ten.mode === 'tira' ? 'flojo' : 'despegado', C.hot, [...cand(28), ...cand(-28)].map(c => [c[0], c[1], c[2]]), 300);
    }
    else if (k.base === 'resV') {
      const gp = s.gap ? 6 : 0;
      g = S.springV(X, yTop + gp, C.spring, C.beam);
      if (gp) { o.push(S.line(X - 9, yTop + gp, X + 9, yTop + gp, C.spring, 1.6)); lab.place('Δ = ' + v4(fDeltaVFromSI(+s.gap.d || 0)) + ' ' + fDeltaVLabel(), C.spring, [[X - 20, yTop + 12, 'end'], [X + 20, yTop + 12, 'start']], 400); }
      lab.place('k_v = ' + v4(fSpringKVFromSI(s.kV)) + ' ' + fSpringKVLabel(), C.spring, [[X - 20, yTop + 30 + gp, 'end'], [X + 20, yTop + 30 + gp, 'start'], [X - 20, yTop + 44 + gp, 'end'], [X + 20, yTop + 44 + gp, 'start']], 400);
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
      const txt = 'N = ' + v4(fForceFromSI(val)) + ' ' + FU;
      // en un extremo, la flecha va afuera de la viga: empuja (compresión) o tira (tracción) desde ese lado
      const ext = +l.x >= L * (1 - 1e-6) ? 1 : +l.x <= L * 1e-6 ? -1 : 0;
      if (ext) {
        const xo = X + ext * 34, xa = dir === ext ? X + ext * 2 : xo, xb = dir === ext ? xo : X + ext * 2;
        late.push(S.arrow(xa, yb, xb, yb, C.load, 2.2, 8)); lab.add([Math.min(xa, xb) - 2, yb - 5, Math.max(xa, xb) + 2, yb + 5]);
        const an = ext > 0 ? 'end' : 'start';
        qLabels.push(() => lab.place(txt, C.load, [[xo, yb - 12, an], [xo, yb + 22, an], [X - ext * 6, yb - 14, an], [X - ext * 6, yb + 26, an]]));   // después de las flechas de P
      } else {
        late.push(S.arrow(X - dir * 30, yb, X, yb, C.load, 2.2, 8)); lab.add([Math.min(X, X - dir * 30) - 2, yb - 5, Math.max(X, X - dir * 30) + 2, yb + 5]);
        qLabels.push(() => lab.place(txt, C.load, [[X - dir * 34, yb - 10, dir > 0 ? 'end' : 'start'], [X, yb - 12, 'middle'], [X - dir * 34, yb + 22, dir > 0 ? 'end' : 'start']]));
      }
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
      const ni = fNodeNear(+s.x), sR = res.supR || {}, Rv = k.springV && sR[s.id] != null ? sR[s.id] : k.springV && (res.contact || []).some(c => c.id === s.id && c.slack) ? 0 : res.reactions[2 * ni] || 0, Rm = res.reactions[2 * ni + 1] || 0;
      const scale = fReacScale();
      const right = (+s.x) > L / 2;
      if ((k.rigidV || k.springV) && Math.abs(Rv) > scale * 1e-9) {
        o.push(Rv > 0 ? S.arrow(X, yReac2, X, yReac1, C.ink2, 1.5, 7) : S.arrow(X, yReac1, X, yReac2, C.ink2, 1.5, 7));
        lab.add([X - 5, yReac1 - 2, X + 5, yReac2 + 2]);
        const rt = compact ? ['R_' + n + ' =', v4(fForceFromSI(Math.abs(Rv))) + ' ' + FU] : 'R_' + n + ' = ' + v4(fForceFromSI(Math.abs(Rv))) + ' ' + FU;
        // si el de al lado ya ocupa el lugar (celular, apoyos cercanos), más abajo del mismo lado o del otro
        const dy = compact ? 30 : 16;
        lab.place(rt, C.ink2,
          [[X + (right ? -10 : 10), yReac2 - 4, right ? 'end' : 'start'], [X + (right ? 10 : -10), yReac2 - 4, right ? 'start' : 'end'],
           [X + (right ? -10 : 10), yReac2 - 4 + dy, right ? 'end' : 'start'], [X + (right ? 10 : -10), yReac2 - 4 + dy, right ? 'start' : 'end'], [X, yReac2 + 16, 'middle']], 400);
      }
      // reacción horizontal (u = 0): flecha debajo de la viga que llega al apoyo, con la cola del lado de donde empuja
      const Rx = (res.axialReactions || {})[ni] || 0;
      if (s.restrictU && Math.abs(Rx) > scale * 1e-9) {
        const d = Rx > 0 ? 1 : -1;
        o.push(S.arrow(X - d * 34, yH, X - d * 3, yH, C.ink2, 1.5, 7));
        lab.add([Math.min(X - d * 34, X - d * 3) - 2, yH - 5, Math.max(X - d * 34, X - d * 3) + 2, yH + 5]);
        const ht = compact ? ['H_' + n + ' =', v4(fForceFromSI(Math.abs(Rx))) + ' ' + FU] : 'H_' + n + ' = ' + v4(fForceFromSI(Math.abs(Rx))) + ' ' + FU;
        const xa = Math.min(X - d * 34, X - d * 3), xb = Math.max(X - d * 34, X - d * 3);   // rótulo hacia el centro de la viga
        lab.place(ht, C.ink2, right ? [[xa - 6, yH + 4, 'end'], [xa - 6, yH + 20, 'end'], [xa - 6, yH - 10, 'end']] : [[xb + 6, yH + 4, 'start'], [xb + 6, yH + 20, 'start'], [xb + 6, yH - 10, 'start']], 400);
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
      if (rr.width > 100) span = [rr.left - hb.left + fChartPad[0], rr.right - hb.left - fChartPad[1]];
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

// Sección en la x elegida (lectura o diagrama), en SVG: a la izquierda la sección dibujada a escala,
// al medio σ(y) y a la derecha τ(y), los tres con la misma escala vertical (cada fibra a la misma altura).
// σ(y) = n·(N/A* − M·(y − ȳ)/I*): + tracción hacia la derecha; en una compuesta salta en cada unión.
// τ(y) = V·Q/(I·b) del barrido de la sección. Pasar el cursor (o tocar) lee σ y τ en esa fibra.
let fSecDiagState = null;
function drawFlexSection(xPos) {
  const host  = document.getElementById('fSecSvg');
  const info  = document.getElementById('fSecInfo');
  const badge = document.getElementById('fSecBadge');
  const xt    = document.getElementById('fSecXTitle');
  if (!host || !info) return;
  const W = Math.max(300, host.clientWidth || 600), mob = W < 560;
  let H = mob ? 250 : 270;
  if (xPos === null || xPos === undefined || !fLastSolveData) {
    fSecDiagState = null;
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Sección: todavía sin calcular" style="display:block">` +
      `<rect x="30" y="40" width="${Math.min(110, W * 0.22)}" height="${H - 90}" fill="none" stroke="${TH.rgba('txt', 0.18)}" stroke-width="1.5" stroke-dasharray="4 5"/>` +
      `<text x="${Math.min(110, W * 0.22) + 56}" y="${H / 2}" font-family="Geist, system-ui, sans-serif" font-size="13" fill="${TH.c('txt3')}">Calculá y tocá un diagrama para ver la sección en esa x.</text></svg>`;
    if (badge) badge.textContent = ''; if (xt) xt.textContent = '';
    info.innerHTML = '';
    fRenderCompPanel(null);
    return;
  }
  try {
  const seg = fSegs.find(q => xPos >= q.xa - 1e-9 && xPos <= q.xb + 1e-9) || fSegs[fSegs.length - 1];
  const props = fSecProps(seg);
  const isComposite = seg.secType === 'composite';
  const DA = seg.secType === 'drawn' ? props.drawn : null, isDrawn = !!DA;   // sección dibujada (análisis del motor)
  const nMat = isDrawn ? DA.mats.length : 1;
  const segIdx = fSegs.indexOf(seg);
  // En un salto (par, apoyo o carga puntual en x) M, V o N tienen dos valores: se dibuja el
  // lado de mayor |M| (la misma regla que M_nodes, las tablas y σ máx) y se informan los dos.
  const hasMR = !!fLastSolveData.M_R, epsX = 1e-9 * Math.max(1, fLastSolveData.L || 1);
  const SD = { L: { M: hasMR ? fMAtX(xPos - epsX) : 0, V: hasMR ? fVAtX(xPos - epsX) : 0, N: fGetN_at(xPos - epsX) },
               R: { M: hasMR ? fMAtX(xPos) : 0,        V: hasMR ? fVAtX(xPos) : 0,        N: fGetN_at(xPos) } };
  // escala de toda la viga: un salto es real si supera 10⁻⁶ del máximo (no el ruido junto a M = 0)
  const dS = fLastSolveData, maxAbs = a => a ? Math.max(0, ...Array.from(a).map(Math.abs)) : 0;
  const scM = Math.max(maxAbs(dS.M_L), maxAbs(dS.M_R), 1e-12), scV = Math.max(maxAbs(dS.V_right), maxAbs(dS.V_left), 1e-12), scN = Math.max(maxAbs(dS.N_elem_arr), 1e-12);
  const differs = (a, b, sc) => Math.abs(a - b) > 1e-6 * sc;
  // ruido numérico junto a un cero (≤ 10⁻⁶ del máximo de la viga) → 0, como en la lectura en x
  ['L', 'R'].forEach(k => { if (Math.abs(SD[k].M) <= 1e-6 * scM) SD[k].M = 0; if (Math.abs(SD[k].V) <= 1e-6 * scV) SD[k].V = 0; if (Math.abs(SD[k].N) <= 1e-6 * scN) SD[k].N = 0; });
  const jumpM = differs(SD.L.M, SD.R.M, scM), jumpV = differs(SD.L.V, SD.R.V, scV), jumpN = differs(SD.L.N, SD.R.N, scN);
  const jump = xPos > epsX && (jumpM || jumpN);
  const side = jump && (jumpM ? Math.abs(SD.L.M) > Math.abs(SD.R.M) : Math.abs(SD.L.N) > Math.abs(SD.R.N)) ? 'L' : 'R';
  const M = SD[side].M, V = SD[side].V, N_SI = SD[side].N;
  const sigma_N = props.A > 0 ? N_SI / props.A : 0;
  const I = props.Ix;
  // geometría: alto y ancho total; y medida desde la fibra inferior (yRef = y global de esa fibra)
  let H_tot, B_tot, yRef = 0;
  const T = seg.secType;
  if (T === 'circ' || T === 'circH') { H_tot = B_tot = seg.d || (T === 'circ' ? 0.05 : 0.10); }
  else if (T === 'rect')  { H_tot = seg.h || 0.10; B_tot = seg.b || 0.05; }
  else if (T === 'rectH') { H_tot = seg.h || 0.20; B_tot = seg.b || 0.10; }
  else if (T === 'Isym')  { H_tot = 2 * (seg.tf || 0.01) + (seg.hw || 0.10); B_tot = seg.bf || 0.10; }
  else if (T === 'Tsec' || T === 'Tinv') { H_tot = (seg.tf || 0.01) + (seg.hw || 0.10); B_tot = seg.bf || 0.10; }
  else if (isComposite) {
    const bd = fCompositeBounds(seg.layers || []);
    yRef = bd.yMin; H_tot = props.H_tot || Math.max(bd.yMax - bd.yMin, 0.05); B_tot = Math.max(bd.xMax - bd.xMin, 0.02);
  } else if (isDrawn) { yRef = DA.y0; H_tot = DA.H; B_tot = DA.W; }
  else { H_tot = seg.h || 0.10; B_tot = seg.b || 0.05; }
  // E distinto a tracción y a compresión: estado de la sección con N y M (σ lineal a cada lado de ε = 0)
  const BIM = BM.on(seg) ? { st: BM.state(seg, N_SI, M) } : null;
  const ycG = BIM ? (BIM.st.yz !== null ? BIM.st.yz : props.yc) : isComposite || isDrawn ? props.yc_global : props.yc;   // eje neutro (y global)
  const nAt = yg => isComposite || isDrawn ? fNatY(seg, yg) : BIM ? (BIM.st.eps(yg) >= 0 ? 1 : seg.Ec / seg.E) : 1;
  const sigAt = (yg, nOverride) => BIM ? BIM.st.sig(yg) : (nOverride !== undefined ? nOverride : nAt(yg)) * (sigma_N - (I > 0 ? M * (yg - ycG) / I : 0));
  const sigSide = (yg, n, sd) => n * ((props.A > 0 ? SD[sd].N / props.A : 0) - (I > 0 ? SD[sd].M * (yg - ycG) / I : 0));

  // puntos de σ: fibras extremas y, en una compuesta, los dos lados de cada unión
  const sigPts = [];   // [yg, σ]
  if (isComposite && props.layers_contribution && props.layers_contribution.length) {
    const L = props.layers_contribution.map((lc, li) => { const lay = seg.layers[li], d = fLayerDims(lay); return { n: lc.n, y_b: (lay.y_center || 0) - d.h / 2, y_t: (lay.y_center || 0) + d.h / 2 }; }).sort((p, q) => p.y_b - q.y_b);
    L.forEach(l => { sigPts.push([l.y_b, sigAt(l.y_b, l.n)], [l.y_t, sigAt(l.y_t, l.n)]); });
  } else if (isDrawn) {
    // por franja y por material: con barras dentro del hormigón hay dos rectas a la misma altura
    DA.strips.forEach(st => DA.mats.forEach(m => { if (st.w[m] > 1e-12 * DA.W) { const n = DA.nOf(m); sigPts.push([st.y0, sigAt(st.y0, n)], [st.y1, sigAt(st.y1, n)]); } }));
  } else if (BIM && BIM.st.yz !== null) {
    sigPts.push([0, sigAt(0)], [BIM.st.yz, 0], [BIM.st.yz, 0], [H_tot, sigAt(H_tot)]);   // quiebre en ε = 0
  } else {
    sigPts.push([yRef, sigAt(yRef)], [yRef + H_tot, sigAt(yRef + H_tot)]);
  }
  const sigMax = Math.max(1e-12, ...sigPts.map(q => Math.abs(q[1])));
  // σ por capa (tarjeta debajo del visor): mismas M, N y propiedades que el dibujo
  if (isComposite && props.layers_contribution && props.layers_contribution.length) {
    fRenderCompPanel({ x: xPos, jump, jM: jump && jumpM, jN: jump && jumpN, M: SD.R.M, N: SD.R.N, ML: SD.L.M, NL: SD.L.N, yc: ycG - yRef, Eref: props.E_ref, layers: seg.layers.map((lay, li) => {
      const n = props.layers_contribution[li].n, d = fLayerDims(lay), yb = (lay.y_center || 0) - d.h / 2, yt = (lay.y_center || 0) + d.h / 2;
      return { idx: li, type: lay.type, E: lay.E, n, yb: yb - yRef, yt: yt - yRef, sb: sigSide(yb, n, 'R'), st: sigSide(yt, n, 'R'), sbL: sigSide(yb, n, 'L'), stL: sigSide(yt, n, 'L') };
    }) });
  } else if (isDrawn && fDrawnGroups(seg, DA).length > 1) {
    // σ por material (y por pieza si hay varias): fibras extremas de cada grupo, misma fórmula que el visor
    const G = fDrawnGroups(seg, DA);
    fRenderCompPanel({ x: xPos, drawn: true, kind: G.kind, jump, jM: jump && jumpM, jN: jump && jumpN, M: SD.R.M, N: SD.R.N, ML: SD.L.M, NL: SD.L.N, yc: ycG - yRef, Eref: props.E_ref,
      layers: G.map(g => { const n = DA.nOf(g.mat);
        const yg = g.A > 0 ? g.Ay / g.A : (g.y0 + g.y1) / 2;   // σ es lineal en el grupo: resultante = σ(centroide)·A
        return { idx: g.k, label: g.label, sub: g.sub, mat: g.mat, n, yb: g.y0 - yRef, yt: g.y1 - yRef, sb: sigSide(g.y0, n, 'R'), st: sigSide(g.y1, n, 'R'), sbL: sigSide(g.y0, n, 'L'), stL: sigSide(g.y1, n, 'L'),
          F: sigSide(yg, n, 'R') * g.A, FL: sigSide(yg, n, 'L') * g.A }; }) });
  } else fRenderCompPanel(fSegs.some(q => q.secType === 'composite' || (q.secType === 'drawn' && fDrawnGroups(q).length > 1)) ? { x: xPos, simple: true } : null);

  // τ(y)
  let scan, scanI;
  if (isDrawn) {
    const ord = DA.scan.y.map((y, i) => i).sort((p, q) => DA.scan.y[p] - DA.scan.y[q]);
    scan = { y_arr: ord.map(i => DA.scan.y[i]), QoB_arr: ord.map(i => DA.scan.QoB[i]) }; scanI = DA.I;
  } else if (BIM) { scan = BM.scan(seg, M >= 0 ? 1 : -1); scanI = scan.I; }   // sección transformada (base E_t) con el signo de M
  else { scan = isComposite ? fCompositeShearScan(seg) : fSimpleShearScan(seg); scanI = isComposite ? scan.I_tr : scan.I; }
  // en la unión exacta de dos capas el barrido da b ambiguo (Q/b = 0): se toma el promedio de los vecinos
  const qob = (scan.QoB_arr || []).map((q, i, A) => (q === 0 && i > 0 && i < A.length - 1 && A[i - 1] > 0 && A[i + 1] > 0) ? (A[i - 1] + A[i + 1]) / 2 : q);
  const tauOf = i => scanI > 0 ? Math.abs(V) * qob[i] / scanI : 0;
  let tauMax = 0, yTauMax = ycG;
  (scan.y_arr || []).forEach((yg, i) => { const t = tauOf(i); if (t > tauMax) { tauMax = t; yTauMax = yg; } });

  // ── diseño: tres zonas con la misma escala vertical ──
  const top = 38, bot = isComposite ? 60 : 46, drawH = H - top - bot;
  // la zona de la sección mide lo que ocupa la sección (más la cota y el rótulo EN); el resto, σ y τ
  const zSmax = Math.min(W * (mob ? 0.34 : 0.3), 230);
  let sc = Math.min((zSmax - 58) / B_tot, drawH / H_tot);
  sc = Math.max(sc, 15 / Math.max(B_tot, H_tot));
  const zS = Math.max(mob ? 96 : 120, Math.min(zSmax, B_tot * sc + 70));
  const zSig = (W - zS) * 0.58;
  const zTau = W - zS - zSig;
  const secH = H_tot * sc;
  H = Math.round(Math.max(mob ? 150 : 170, secH + top + bot + 16));   // sin aire de más arriba y abajo
  const yBot = top + 8 + secH;
  const toY = yg => yBot - (yg - yRef) * sc;
  const cx = 30 + (zS - 30 - 26) / 2;
  const f1 = v => (+v).toFixed(1);
  const C = { ink: TH.c('txt'), ink2: TH.c('txt2'), ink3: TH.c('txt3'), beam: TH.c('beam'), cap: TH.c('cylcap'), sig: TH.c('blue'), tau: TH.c('red'), acc: TH.c('acc'), ax: TH.rgba('txt', 0.45), guide: TH.rgba('txt', 0.3) };
  const MONO = 'font-family="Geist Mono, ui-monospace, monospace"';
  const Tx = (x, y, t, o = {}) => `<text x="${f1(x)}" y="${f1(y)}" ${MONO} font-size="${o.size || 11.5}" fill="${o.fill || C.ink3}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.weight ? ` font-weight="${o.weight}"` : ''}>${t}</text>`;
  const cmS = v => fmtSI(v * 100, 4, 2).replace(/,?0+$/, '').replace(/,$/, '');
  const nz = t => /·10/.test(t) ? t : t.replace(/(,\d*?)0+$/, '$1').replace(/,$/, '');   // sin ceros de más
  const o = [];
  // ── sección ──
  const rect = (xl, yb, w, h, fill = C.cap, stroke = C.beam, sw = 1.6) => o.push(`<rect x="${f1(cx + xl * sc)}" y="${f1(toY(yRef + yb + h))}" width="${f1(w * sc)}" height="${f1(h * sc)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
  const shapeI = (x0, y0, bf, tf, hw, tw, fill, stroke) => { rect(x0 - bf / 2, y0, bf, tf, fill, stroke); rect(x0 - tw / 2, y0 + tf, tw, hw, fill, stroke); rect(x0 - bf / 2, y0 + tf + hw, bf, tf, fill, stroke); };
  const shapeT = (x0, y0, bf, tf, hw, tw, inv, fill, stroke) => { if (inv) { rect(x0 - bf / 2, y0, bf, tf, fill, stroke); rect(x0 - tw / 2, y0 + tf, tw, hw, fill, stroke); } else { rect(x0 - tw / 2, y0, tw, hw, fill, stroke); rect(x0 - bf / 2, y0 + hw, bf, tf, fill, stroke); } };
  let desc = '';
  if (T === 'circ') {
    const r = H_tot / 2;
    o.push(`<circle cx="${f1(cx)}" cy="${f1(toY(yRef + r))}" r="${f1(r * sc)}" fill="${C.cap}" stroke="${C.beam}" stroke-width="1.6"/>`);
    desc = 'circular Ø ' + cmS(H_tot) + ' cm';
  } else if (T === 'circH') {
    const Ro = H_tot / 2, t = Math.min(Math.max(seg.t || 0.005, 1e-4), Ro - 1e-4);
    o.push(`<circle cx="${f1(cx)}" cy="${f1(toY(yRef + Ro))}" r="${f1(Ro * sc)}" fill="${C.cap}" stroke="${C.beam}" stroke-width="1.6"/><circle cx="${f1(cx)}" cy="${f1(toY(yRef + Ro))}" r="${f1((Ro - t) * sc)}" fill="${TH.c('bg2')}" stroke="${C.beam}" stroke-width="1.2"/>`);
    desc = 'tubo Ø ' + cmS(H_tot) + ' · e ' + cmS(t) + ' cm';
  } else if (T === 'rect') {
    rect(-B_tot / 2, 0, B_tot, H_tot); desc = 'rectangular ' + cmS(B_tot) + ' × ' + cmS(H_tot) + ' cm';
  } else if (T === 'rectH') {
    const t = Math.min(Math.max(seg.t || 0.01, 1e-4), Math.min(B_tot, H_tot) / 2 - 1e-4);
    rect(-B_tot / 2, 0, B_tot, H_tot); rect(-B_tot / 2 + t, t, B_tot - 2 * t, H_tot - 2 * t, TH.c('bg2'), C.beam, 1.2);
    desc = 'cajón ' + cmS(B_tot) + ' × ' + cmS(H_tot) + ' · e ' + cmS(t) + ' cm';
  } else if (T === 'Isym') {
    shapeI(0, 0, seg.bf || 0.10, seg.tf || 0.01, seg.hw || 0.10, seg.tw || 0.008, C.cap, C.beam);
    desc = 'I ' + cmS(seg.bf || 0.10) + ' × ' + cmS(H_tot) + ' cm';
  } else if (T === 'Tsec' || T === 'Tinv') {
    shapeT(0, 0, seg.bf || 0.10, seg.tf || 0.01, seg.hw || 0.10, seg.tw || 0.008, T === 'Tinv', C.cap, C.beam);
    desc = (T === 'Tinv' ? 'T invertida ' : 'T ') + cmS(seg.bf || 0.10) + ' × ' + cmS(H_tot) + ' cm';
  } else if (isComposite) {
    const pal = ['blue', 'orange', 'teal', 'purple', 'acc', 'red'];
    const layers = seg.layers || [];
    layers.forEach((lay, li) => {
      const d = fLayerDims(lay), fill = TH.rgba(pal[li % pal.length], 0.22), st = C.beam;
      const xc = lay.x_center || 0, y0 = (lay.y_center || 0) - d.h / 2 - yRef;
      if (lay.type === 'rect') rect(xc - d.w / 2, y0, d.w, d.h, fill, st);
      else if (lay.type === 'circ') o.push(`<circle cx="${f1(cx + xc * sc)}" cy="${f1(toY(yRef + y0 + d.h / 2))}" r="${f1(d.w / 2 * sc)}" fill="${fill}" stroke="${st}" stroke-width="1.6"/>`);
      else if (lay.type === 'Isym') shapeI(xc, y0, lay.bf || 0.10, lay.tf || 0.01, lay.hw || 0.10, lay.tw || 0.008, fill, st);
      else if (lay.type === 'Tsec' || lay.type === 'Tinv') shapeT(xc, y0, lay.bf || 0.10, lay.tf || 0.01, lay.hw || 0.10, lay.tw || 0.008, lay.type === 'Tinv', fill, st);
      const eTxt = 'E = ' + nz(fmtSI(fEFromSI(lay.E || 200e9))) + (d.w * sc > 120 ? ' ' + fELabel() : '');
      if (d.h * sc > 16 && eTxt.length * 6.6 < d.w * sc + 30) o.push(Tx(cx + xc * sc, toY(yRef + y0 + d.h / 2) + 4, eTxt, { size: 11, fill: C.ink2, anchor: 'middle' }));
    });
    desc = 'compuesta · ' + layers.length + ' capa' + (layers.length === 1 ? '' : 's') + ' · ' + cmS(B_tot) + ' × ' + cmS(H_tot) + ' cm';
  } else if (isDrawn) {
    const pal = ['blue', 'orange', 'teal', 'purple', 'acc', 'red'], cs = seg.contours || [], xm = (DA.x0 + DA.x1) / 2;
    const PX = x => cx + (x - xm) * sc;
    const dep = cs.map((c, i) => { let d = 0, q = DA.parent[i]; while (q >= 0 && d < 50) { d++; q = DA.parent[q]; } return d; });
    cs.map((c, i) => i).sort((p, q) => dep[p] - dep[q]).forEach(i => {
      const c = cs[i], hole = c.mat === 'hueco', k = Math.max(0, fMats.findIndex(m => m.id === c.mat));
      const fill = hole ? TH.c('bg2') : TH.rgba(pal[k % pal.length], 0.22), sw = hole ? 1.2 : 1.6, da = hole ? ' stroke-dasharray="4 3"' : '';
      if (c.kind === 'circ') o.push(`<circle cx="${f1(PX(c.cx))}" cy="${f1(toY(c.cy))}" r="${f1(c.r * sc)}" fill="${fill}" stroke="${C.beam}" stroke-width="${sw}"${da}/>`);
      else o.push(`<polygon points="${SG.polyline(c, Math.PI / 36).map(([x, y]) => f1(PX(x)) + ',' + f1(toY(y))).join(' ')}" fill="${fill}" stroke="${C.beam}" stroke-width="${sw}" stroke-linejoin="round"${da}/>`);
    });
    desc = 'dibujada · ' + cs.length + ' contorno' + (cs.length === 1 ? '' : 's') + ' · ' + cmS(B_tot) + ' × ' + cmS(H_tot) + ' cm';
  }
  // ancho abajo y alto a la izquierda
  const xL = cx - B_tot * sc / 2, xR = cx + B_tot * sc / 2;
  o.push(Tx(cx, yBot + 18, cmS(B_tot) + ' cm', { anchor: 'middle' }));
  o.push(`<line x1="${f1(xL - 12)}" y1="${f1(yBot)}" x2="${f1(xL - 12)}" y2="${f1(yBot - secH)}" stroke="${C.ink3}" stroke-width="1"/><line x1="${f1(xL - 16)}" y1="${f1(yBot)}" x2="${f1(xL - 8)}" y2="${f1(yBot)}" stroke="${C.ink3}" stroke-width="1"/><line x1="${f1(xL - 16)}" y1="${f1(yBot - secH)}" x2="${f1(xL - 8)}" y2="${f1(yBot - secH)}" stroke="${C.ink3}" stroke-width="1"/>`);
  o.push(`<text x="${f1(xL - 18)}" y="${f1(yBot - secH / 2)}" ${MONO} font-size="11.5" fill="${C.ink3}" text-anchor="middle" transform="rotate(-90 ${f1(xL - 18)} ${f1(yBot - secH / 2)})">${cmS(H_tot)} cm</text>`);
  // eje neutro (centroide) cruzando la sección y σ(y)
  const yEN = toY(ycG);
  // ── σ(y) ──
  const sx0 = zS + zSig / 2, sR = zSig / 2 - 44;
  const sX = v => sx0 + v / sigMax * sR;
  o.push(`<line x1="${f1(xL - 6)}" y1="${f1(yEN)}" x2="${f1(sx0 + sR + 10)}" y2="${f1(yEN)}" stroke="${C.acc}" stroke-width="1" stroke-dasharray="6 4" opacity=".8"/>`);
  o.push(Tx(xR + 6, yEN - 4, N_SI !== 0 && !BIM ? 'ȳ' : 'EN', { size: 11, fill: C.acc }));   // con N el eje neutro se corre: la línea es el centroide
  o.push(`<line x1="${f1(sx0)}" y1="${f1(yBot + 8)}" x2="${f1(sx0)}" y2="${f1(yBot - secH - 8)}" stroke="${C.ax}" stroke-width="1.2"/>`);
  o.push(Tx(sx0, top - 18, 'σ [' + fStressLabel() + ']', { anchor: 'middle', fill: C.sig }));
  o.push(Tx(sx0 - 6, yBot + 34, mob ? '−' : '− compr.', { size: 10.5, anchor: 'end' }) + Tx(sx0 + 6, yBot + 34, mob ? '+ tracción' : '+ tracc.', { size: 10.5 }));
  for (let i = 0; i < sigPts.length; i += 2) {
    const [ya, sa] = sigPts[i], [yb, sb] = sigPts[i + 1];
    const A = [sX(sa), toY(ya)], B = [sX(sb), toY(yb)];
    o.push(`<polygon points="${f1(sx0)},${f1(A[1])} ${f1(A[0])},${f1(A[1])} ${f1(B[0])},${f1(B[1])} ${f1(sx0)},${f1(B[1])}" fill="${C.sig}" opacity=".2"/>`);
    o.push(`<line x1="${f1(A[0])}" y1="${f1(A[1])}" x2="${f1(B[0])}" y2="${f1(B[1])}" stroke="${C.sig}" stroke-width="2"/>`);
    o.push(`<line x1="${f1(sx0)}" y1="${f1(A[1])}" x2="${f1(A[0])}" y2="${f1(A[1])}" stroke="${C.sig}" stroke-width="1" opacity=".6"/><line x1="${f1(sx0)}" y1="${f1(B[1])}" x2="${f1(B[0])}" y2="${f1(B[1])}" stroke="${C.sig}" stroke-width="1" opacity=".6"/>`);
  }
  // rótulos de σ: fibra superior e inferior; en la compuesta, cada unión con sus dos lados
  const fs = v => (v > 0 ? '+' : '') + fmtSI(fStressFromSI(v));
  // a la derecha si es tracción y entra antes del gráfico de τ; si no, a la izquierda
  // del lado del valor (tracción a la derecha); si no entra, del otro lado del eje; si tampoco, arriba o abajo
  // rótulos ya ubicados (cajas): los de las uniones no pueden pisarlos
  const boxes = [];
  const boxOf = (X, Y, w, anchor) => { const x0 = anchor === 'end' ? X - w : anchor === 'middle' ? X - w / 2 : X; return [x0 - 2, Y - 12, x0 + w + 2, Y + 4]; };
  const hit = b => boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
  const put = (X, Y, txt, anchor) => { boxes.push(boxOf(X, Y, 7.3 * txt.length, anchor)); o.push(Tx(X, Y, txt, { size: 12, fill: C.ink, anchor })); };
  const sigLab = (yg, txt, v, vert) => {
    const x = sX(v), y = toY(yg), w = 7.3 * txt.length, lo = xR + 22, hi = zS + zSig + 6;
    o.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="2.8" fill="${C.sig}"/>`);
    const fitR = x + 7 + w < hi, fitL = x - 7 - w > lo;
    if (v >= 0 && fitR) put(x + 7, y + 4, txt);
    else if (v < 0 && fitL) put(x - 7, y + 4, txt, 'end');
    else if (v >= 0 && !fitR && sx0 - 8 - w > lo) put(sx0 - 8, y + 4, txt, 'end');
    else if (v < 0 && !fitL && sx0 + 8 + w < hi) put(sx0 + 8, y + 4, txt);
    else put(Math.max(lo + w / 2, Math.min(hi - w / 2, x)), y + (vert < 0 ? -9 : 17), txt, 'middle');
  };
  let sTop = sigPts[sigPts.length - 1], sBot = sigPts[0];
  if (isDrawn) {   // arriba y abajo: el material de mayor |σ| en la fibra extrema
    const yT = DA.y1, yB = DA.y0, near = (y, v) => Math.abs(y - v) <= 1e-9 * Math.max(DA.H, 1e-9);
    const tops = sigPts.filter((q, i) => i % 2 === 1 && near(q[0], yT)), bots = sigPts.filter((q, i) => i % 2 === 0 && near(q[0], yB));
    if (tops.length) sTop = tops.reduce((p, q) => Math.abs(q[1]) > Math.abs(p[1]) ? q : p);
    if (bots.length) sBot = bots.reduce((p, q) => Math.abs(q[1]) > Math.abs(p[1]) ? q : p);
  }
  sigLab(sTop[0], fs(sTop[1]), sTop[1], -1);
  sigLab(sBot[0], fs(sBot[1]), sBot[1], 1);
  let sigInner = null;   // dibujada: el mayor |σ| puede estar adentro (barras de acero)
  if (isDrawn) {
    const pk = sigPts.reduce((p, q) => Math.abs(q[1]) > Math.abs(p[1]) ? q : p);
    if (Math.abs(pk[1]) > Math.max(Math.abs(sTop[1]), Math.abs(sBot[1])) * 1.0001) {
      const yy = pk[0], mid = (DA.y0 + DA.y1) / 2, s1 = sigAt(yy, 1);
      // el material de ese punto: el de n = σ / σ(n = 1)
      const nPk = Math.abs(s1) > 0 ? pk[1] / s1 : 1;
      const mm = DA.mats.reduce((p, q) => Math.abs(DA.nOf(q) - nPk) < Math.abs(DA.nOf(p) - nPk) ? q : p);
      const mat = fMats.find(q => q.id === mm);
      sigInner = { y: yy, v: pk[1], name: mat ? mat.name : '' };
      sigLab(yy, fs(pk[1]), pk[1], yy > mid ? -1 : 1);
    }
  }
  const joints = [];
  if (isComposite) {
    for (let i = 1; i < sigPts.length - 1; i += 2) {
      const lo = sigPts[i], hi = sigPts[i + 1];
      if (!hi || Math.abs(lo[0] - hi[0]) > 1e-9) continue;
      const v = Math.abs(lo[1]) > Math.abs(hi[1]) ? lo[1] : hi[1];
      // debajo de la unión, del lado contrario a donde baja la línea
      const txt = fs(lo[1]) + ' / ' + fs(hi[1]), x = sX(v), y = toY(lo[0]), goesRight = sBot[1] >= v, w = 7.3 * txt.length;
      o.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="2.8" fill="${C.sig}"/>`);
      // debajo y, si no, arriba de la unión; sin pisar otros rótulos ni la línea de ȳ / EN
      const X = goesRight ? x - 6 : x + 6, an = goesRight ? 'end' : null;
      const fitsX = goesRight ? x - 6 - w > xR + 4 : x + 6 + w < zS + zSig + 6;
      const okY = Y => { const b = boxOf(X, Y, w, an); return !hit(b) && !(yEN > b[1] - 2 && yEN < b[3] + 2) && b[1] > top - 4 && b[3] < yBot + 20; };
      const Y = !fitsX ? null : okY(y + 17) ? y + 17 : okY(y - 9) ? y - 9 : null;
      if (Y !== null) put(X, Y, txt, an);
      else joints.push(txt);                                   // no entra: va en la línea de datos de abajo
    }
    o.push(Tx(sx0, yBot + 48, 'salta en cada unión de materiales', { size: 10.5, anchor: 'middle' }));
  }
  let tauInfo = null;   // τ máx que no entró en el dibujo
  // ── τ(y) ──
  const tx0 = zS + zSig + 14, tW = Math.max(30, zTau - 84);
  o.push(`<line x1="${f1(tx0)}" y1="${f1(yBot + 8)}" x2="${f1(tx0)}" y2="${f1(yBot - secH - 8)}" stroke="${C.ax}" stroke-width="1.2"/>`);
  o.push(Tx(tx0, top - 18, 'τ [' + fStressLabel() + ']', { anchor: 'middle', fill: C.tau }));
  if (scan.y_arr && scan.y_arr.length > 1 && tauMax > 0) {
    const pts = scan.y_arr.map((yg, i) => [tx0 + tauOf(i) / tauMax * tW, toY(yg)]);
    o.push(`<polygon points="${f1(tx0)},${f1(pts[0][1])} ${pts.map(q => f1(q[0]) + ',' + f1(q[1])).join(' ')} ${f1(tx0)},${f1(pts[pts.length - 1][1])}" fill="${C.tau}" opacity=".18"/>`);
    o.push(`<polyline points="${pts.map(q => f1(q[0]) + ',' + f1(q[1])).join(' ')}" fill="none" stroke="${C.tau}" stroke-width="2"/>`);
    o.push(`<circle cx="${f1(tx0 + tW)}" cy="${f1(toY(yTauMax))}" r="2.8" fill="${C.tau}"/>`);
    const tl = fmtSI(fStressFromSI(tauMax));
    // a la derecha del pico; si no entra, arriba o abajo (sin pisar los rótulos de σ); si tampoco, a la línea de datos
    const wt = 7.3 * tl.length, yT = toY(yTauMax), xT = tx0 + tW;
    const cands = [[xT + 7, yT + 4, null], [xT - 4, yT - 9, 'end'], [xT - 4, yT + 17, 'end'], [xT - 4, yT - 24, 'end']];
    const okT = ([X, Y, an]) => { const b = boxOf(X, Y, wt, an); return b[2] < W - 1 && b[0] > zS + zSig - 2 && b[1] > top - 22 && b[3] < yBot + 22 && !hit(b); };
    const cT = cands.find(okT);
    if (cT) put(cT[0], cT[1], tl, cT[2]); else tauInfo = tl;
  } else o.push(Tx(tx0 + 8, yBot - secH / 2, 'V = 0: τ = 0', { size: 11.5, fill: C.ink2 }));
  const vt = 'con V = ' + fmtSI(fForceFromSI(V)) + ' ' + fForceLabel();
  if (tx0 + 6.6 * vt.length < W - 2) o.push(Tx(tx0, yBot + 34, vt, { size: 10.5 }));   // en el celular no entra: V ya está abajo
  o.push('<g id="fSecHover" pointer-events="none"></g>');
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Sección ${desc} en x = ${fmtX(xPos)} m: σ ${fs(sTop[1])} arriba y ${fs(sBot[1])} abajo, τ máx ${fmtSI(fStressFromSI(tauMax))} ${fStressLabel()}" style="display:block;touch-action:none;cursor:crosshair">${o.join('')}</svg>`;

  if (badge) badge.textContent = 'S' + (segIdx + 1) + ' · ' + desc;
  if (xt) xt.textContent = 'x = ' + fmtX(xPos) + ' m';
  const lenU = 'cm';
  // en un salto: «izquierda / derecha», como en la lectura en x
  const pl = v => (v > 0 ? '+' : '') + fmtSI(v);
  const two = (k, jmp, f) => jmp ? `${pl(f(SD.L[k]))} / ${pl(f(SD.R[k]))}` : fmtSI(f(SD[side][k]));
  const parts = [`M = <b style="color:var(--blue)">${two('M', jump && jumpM, fMomentFromSI)} ${fMomentLabel()}</b>`, `V = <b style="color:var(--red)">${two('V', jump && jumpV, fForceFromSI)} ${fForceLabel()}</b>`];
  if (N_SI !== 0 || (jump && jumpN)) parts.push(`N = <b>${two('N', jump && jumpN, fForceFromSI)} ${fForceLabel()}</b>`);
  if (jump) parts.push(`<span class="stp-jump">salto en x (izquierda / derecha): se dibuja el lado ${side === 'L' ? 'izquierdo' : 'derecho'}, el de mayor |M|</span>`);
  const star = isComposite || (isDrawn && nMat > 1);
  if (BIM) {
    const p1 = BM.pure(seg, M >= 0 ? 1 : -1);
    parts.push(`E<sub>t</sub> = ${nz(fmtSI(fEFromSI(seg.E)))} · E<sub>c</sub> = ${nz(fmtSI(fEFromSI(seg.Ec)))} ${fELabel()}`,
      BIM.st.yz !== null ? `eje neutro (ε = 0) a ${fmtSI(BIM.st.yz * 100)} ${lenU} desde abajo` : 'toda la sección ' + (BIM.st.eps(H_tot / 2) >= 0 ? 'traccionada' : 'comprimida'),
      `I* = ${fmtSI(p1.EI / seg.E * 1e8)} ${lenU}⁴ (E ref. E<sub>t</sub>, flexión simple con M ${M >= 0 ? '>' : '<'} 0${N_SI !== 0 ? '; τ con esa sección' : ''})`, `ȳ = ${fmtSI(props.yc * 100)} ${lenU} (centroide)`);
  } else
  parts.push(`I${star ? '*' : ''} = ${fmtSI(I * 1e8)} ${lenU}⁴` + (star ? ` (E ref. ${nz(fmtSI(fEFromSI(props.E_ref || 1)))} ${fELabel()})` : ''), `A${star ? '*' : ''} = ${fmtSI(props.A * 1e4)} ${lenU}²`, `ȳ = ${fmtSI((ycG - yRef) * 100)} ${lenU} desde abajo`);
  if (joints.length) parts.push('σ en la unión: ' + joints.join(' · ') + ' ' + fStressLabel());
  if (sigInner) parts.push(`σ máx ${fs(sigInner.v)} ${fStressLabel()}${sigInner.name ? ' en ' + sigInner.name.toLowerCase() : ''} a ${nz(fmtSI((sigInner.y - yRef) * 100))} ${lenU} de abajo`);
  if (tauInfo) parts.push(`τ máx = ${tauInfo} ${fStressLabel()}`);
  info.innerHTML = parts.map(t => `<span>${t}</span>`).join('') + '<span id="fSecRead" class="stp-read"></span>';
  fSecDiagState = { xPos, seg, yRef, H_tot, sc, yBot, toY, sX, tx0, tW, tauMax, tauOf, scan, sigAt, nAt, isComposite: isComposite || isDrawn, zS };
  fAttachSecHover(host);
  } catch (e) { console.warn('drawFlexSection error:', e); }
}

// lectura en una fibra: línea horizontal en las tres zonas, punto en σ y en τ, valores abajo
function fSecHover(clientY) {
  const S = fSecDiagState, host = document.getElementById('fSecSvg');
  if (!S || !host) return;
  const svg = host.querySelector('svg'), g = svg && svg.querySelector('#fSecHover');
  if (!g) return;
  const my = clientY - svg.getBoundingClientRect().top;
  const yRel = Math.max(0, Math.min(S.H_tot, (S.yBot - my) / S.sc)), yg = S.yRef + yRel, py = S.toY(yg);
  const sig = S.sigAt(yg);
  let tau = 0;
  if (S.scan && S.scan.y_arr && S.scan.y_arr.length > 1) {
    let best = 0, bd = Infinity;
    S.scan.y_arr.forEach((y2, i) => { const d = Math.abs(y2 - yg); if (d < bd) { bd = d; best = i; } });
    tau = S.tauOf(best);
  }
  const ink = TH.c('txt'), W = +svg.getAttribute('width');
  g.innerHTML = `<line x1="0" y1="${py.toFixed(1)}" x2="${W}" y2="${py.toFixed(1)}" stroke="${ink}" stroke-width="1" stroke-dasharray="3 3" opacity=".55"/>` +
    `<circle cx="${S.sX(sig).toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="${TH.c('blue')}" stroke="${ink}" stroke-width="1.5"/>` +
    (S.tauMax > 0 ? `<circle cx="${(S.tx0 + tau / S.tauMax * S.tW).toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="${TH.c('red')}" stroke="${ink}" stroke-width="1.5"/>` : '');
  const rd = document.getElementById('fSecRead');
  if (rd) rd.innerHTML = `y = <b>${fmtSI(yRel * 100, 4, 2)} cm</b> desde abajo → σ = <b style="color:var(--blue)">${(sig > 0 ? '+' : '') + fmtSI(fStressFromSI(sig))}</b> · τ = <b style="color:var(--red)">${fmtSI(fStressFromSI(tau))}</b> ${fStressLabel()}`;
}
function fAttachSecHover(host) {
  if (host._secOn) return;
  host._secOn = true;
  host.addEventListener('pointermove', e => fSecHover(e.clientY));
  host.addEventListener('pointerdown', e => fSecHover(e.clientY));
  host.addEventListener('pointerleave', e => {
    if (e.pointerType !== 'mouse') return;
    const g = host.querySelector('#fSecHover'); if (g) g.innerHTML = '';
    const rd = document.getElementById('fSecRead'); if (rd) rd.innerHTML = '';
  });
}

// ── FLEXION INIT ──────────────────────────────────────────────
function fInit() {
  fUndoStack.length = 0; fRedoStack.length = 0;
  fSegs.length = 0; fLoads.length = 0; fSupports.length = 0; fSid=0; fLid=0; fSpId=0; fMats = [];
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
    ...(fMats && fMats.length && fSegs.some(q => q.secType === 'drawn') ? { mats: JSON.parse(JSON.stringify(fMats)) } : {}),
    segs: JSON.parse(JSON.stringify(fSegs)),
    loads: JSON.parse(JSON.stringify(fLoads)),
    supports: JSON.parse(JSON.stringify(fSupports)),
    sid: fSid, lid: fLid, spid: fSpId,
    n: nEl ? nEl.value : '40',
    units: { fUnitLen, fUnitE, fUnitSpan, fUnitForce, fUnitDefl, fUnitStress, fUnitDeltaV, fUnitDeltaR }
  };
}

function fApplyProjectData(data) {
  data = sanitizeProject(data);   // como en Torsión: archivos, enlaces y autoguardado no pueden traer HTML ni ids armados
  const err = validateImport(data, ['segs', 'loads', 'supports']);
  if (err) { fShowErr(err); return false; }
  fPushUndo();
  fMats = fSanitizeMats(data.mats);
  fSegs.length = 0;     safeObjArray(data, 'segs').forEach(sg => fSegs.push(sg));
  fSegs.forEach(sg => { if (sg.secType === 'drawn') sg.contours = fSanitizeContours(sg.contours); fSanitizeTpl(sg); });
  fSegs.forEach(sg => { if (sg.tpl) fTplApply(sg); });   // un perfil de tabla se rearma desde su receta (si no da una sección, quedan los contornos del archivo)
  fLoads.length = 0;    safeObjArray(data, 'loads').forEach(l  => fLoads.push(l));
  fSupports.length = 0; safeObjArray(data, 'supports').forEach(sp => fSupports.push(sp));
  coerceNums(fSegs, ['xa', 'xb', 'b', 'h', 'd', 't', 'bf', 'tf', 'hw', 'tw', 'E', 'E2', 'Ec']);
  coerceNums(fLoads, ['x', 'xa', 'xb', 'val', 'va', 'vb', 'T_inf', 'T_sup', 'alpha']);
  coerceNums(fSupports, ['x', 'kV', 'kTheta', 'deltaV', 'deltaTheta']);
  fSupports.forEach(sp => {   // tensor y holgura: números y opciones conocidas; k y δ salen de los datos
    if (sp.ten && typeof sp.ten === 'object') {
      ['E', 'A', 'L', 'd0', 'n', 'paso'].forEach(k => { sp.ten[k] = +sp.ten[k] || 0; });
      sp.ten.up = sp.ten.up !== false;
      if (!['tira', 'empuja', 'ambas'].includes(sp.ten.mode)) sp.ten.mode = 'ambas';
      fTenSync(sp);
    } else delete sp.ten;
    if (sp.gap && typeof sp.gap === 'object') { sp.gap.d = Math.max(0, +sp.gap.d || 0); sp.gap.side = sp.gap.side === 'sube' ? 'sube' : 'baja'; }
    else delete sp.gap;
  });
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
  setTimeout(() => F_MALLA.render(), 0);   // sin resultados: la pestaña Malla se esconde
  fRenderUnitPanel(); fRenderSegs(); fRenderLoads(); fRenderSupports();
  fUpdateUndoUI();
  setTimeout(() => { fDrawSegBar(); drawBeamDiagram(); fSolveUI(); }, 150);
  return true;
}

// Materiales y contornos leídos de un archivo o enlace: solo números y textos cortos
function fSanitizeMats(ms) {
  if (!Array.isArray(ms)) return [];
  return ms.filter(m => m && typeof m === 'object' && parseInt(m.id, 10) > 0).slice(0, 50).map(m => ({
    id: Math.max(1, parseInt(m.id, 10) || 0), name: String(m.name == null ? 'Material ' + m.id : m.name).slice(0, 40), E: +m.E || 0, alpha: isFinite(+m.alpha) ? +m.alpha : 12e-6, ref: !!m.ref }));
}
// Receta de un perfil de tabla (s.tpl): familia conocida, medidas numéricas (la pendiente del UPN puede ir vacía)
function fSanitizeTpl(sg) {
  const t = sg.tpl;
  if (t === undefined) return;
  const f = t && typeof t === 'object' && sg.secType === 'drawn' && typeof SPL !== 'undefined' ? SPL.byKey(t.key) : null;
  if (!f) { delete sg.tpl; return; }
  const vals = {};
  f.params.forEach(([k, , d]) => { const v = t.vals && t.vals[k]; vals[k] = v === '' && k === 's' ? '' : isFinite(+v) && v !== '' && v !== null ? +v : (d == null ? '' : d); });
  sg.tpl = { key: f.key, vals, rot: !!t.rot };
}
function fSanitizeContours(cs) {
  if (!Array.isArray(cs)) return [];
  const N = v => (isFinite(+v) ? +v : 0);
  return cs.filter(c => c && typeof c === 'object').slice(0, 300).map((c, i) => c.kind === 'circ'
    ? { id: i + 1, mat: c.mat === 'hueco' ? 'hueco' : +c.mat || 0, kind: 'circ', cx: N(c.cx), cy: N(c.cy), r: N(c.r) }
    : { id: i + 1, mat: c.mat === 'hueco' ? 'hueco' : +c.mat || 0, kind: c.kind === 'rect' ? 'rect' : 'poly', pts: (Array.isArray(c.pts) ? c.pts : []).slice(0, 2000).map(q => q && +q.a ? { x: N(q.x), y: N(q.y), a: N(q.a) } : { x: N(q && q.x), y: N(q && q.y) }) });
}

function fShareLink() {
  const err = e => { fShowErr('No se pudo copiar el enlace: ' + e.message); setTimeout(() => fShowErr(''), 4000); };
  try { shareProject('flexion', fGetProjectData(), 'hdrShareBtn', err); } catch(e) { err(e); }
}

// ── EXPORTAR RESULTADOS (CSV) ─────────────────────────────────
function fExportCSV() {
  if (!fLastSolveData) { fShowErr('Calculá primero para exportar resultados.'); setTimeout(() => fShowErr(''), 3500); return; }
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
  if (!fLastSolveData) { fShowErr('Calculá primero para exportar resultados.'); setTimeout(() => fShowErr(''), 3500); return; }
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
// ── σ POR CAPA (sección compuesta) ─────────────────────────────
// Tarjeta debajo del visor de sección, en la misma x (la de la lectura):
// σ = n·(N/A* − M·(y − ȳ)/I*) en la cara de arriba y de abajo de cada capa
// (+ tracción). Los números los pasa drawFlexSection, así el visor y la tabla
// coinciden siempre. Capas de arriba hacia abajo, con el color del visor.
// Atajos: |M| máx y las x de σ máx de tracción y de compresión (sigExt).
const F_LAYER_PAL = ['blue', 'orange', 'teal', 'purple', 'acc', 'red'];
function fCompJumps(x) {
  const d = fLastSolveData; if (!d) return '';
  const L = (d.xN && d.xN.length) ? d.xN[d.xN.length - 1] : 1, tol = Math.max(L, 1) * 1e-6;
  const J = [];
  const add = (lbl, xx) => { if (xx == null || !isFinite(xx)) return; const j = J.find(q => Math.abs(q.x - xx) <= tol); if (j) j.l += ' · ' + lbl; else J.push({ l: lbl, x: xx }); };
  add('|M| máx', d.xMMax);
  const se = d.sigExt;
  if (se && se.xs && se.xs.length) {
    const sm = Math.max(...se.pos, ...se.neg.map(Math.abs)) || 1;
    const rP = absMaxAt(se.pos, se.xs), rC = absMaxAt(se.neg, se.xs);
    if (rP.m > sm * 1e-9) add('σ máx tracción', rP.x0);
    if (rC.m > sm * 1e-9) add('σ máx compresión', rC.x0);
  }
  return J.map(j => { const on = Math.abs(j.x - x) <= tol;
    return `<button type="button" class="comp-go${on ? ' on' : ''}"${on ? ' aria-current="true"' : ''} onclick="lectSet('f', ${j.x}, null, true)">${j.l} <span class="comp-gx">x = ${fmtX(j.x)} m</span></button>`; }).join('');
}
// Grupos de una sección dibujada para la tarjeta σ: un grupo por material y, si hay piezas separadas,
// por pieza y material. Extremos y0 / y1 = alturas extremas de los contornos de ese material en esa pieza.
function fDrawnGroups(seg, DA) {
  DA = DA || (fSecProps(seg).drawn); if (!DA || !DA.ok) return [];
  const cs = seg.contours || [], byPiece = DA.pieces > 1, G = [];
  cs.forEach((c, i) => {
    if (c.mat === 'hueco') return;
    const pc = byPiece ? DA.pieceOf[i] : 0, b = SG.bounds(c);
    let g = G.find(q => q.mat === c.mat && q.piece === pc);
    if (!g) { g = { mat: c.mat, piece: pc, y0: b.y0, y1: b.y1, cs: [] }; G.push(g); }
    g.y0 = Math.min(g.y0, b.y0); g.y1 = Math.max(g.y1, b.y1); g.cs.push('C' + (i + 1));
  });
  // área y centroide de cada grupo (regiones del motor: contorno menos lo que tiene adentro) → resultante
  G.forEach(g => { g.A = 0; g.Ay = 0; });
  (DA.regions || []).forEach(r => {
    const c = cs[r.i]; if (!c || c.mat === 'hueco') return;
    const g = G.find(q => q.mat === c.mat && q.piece === (byPiece ? DA.pieceOf[r.i] : 0)); if (!g) return;
    g.A += r.A; g.Ay += r.A * r.yc;
  });
  const nm = id => { const m = fMats.find(q => q.id === id); return m ? `M${id} · ${m.name || ''}` : `M${id}`; };
  const one = DA.mats.length === 1;
  G.forEach((g, k) => { g.k = Math.max(0, fMats.findIndex(m => m.id === g.mat));
    g.label = byPiece ? `Pieza ${g.piece + 1}${one ? '' : ' · ' + nm(g.mat)}` : nm(g.mat);
    g.sub = g.cs.join(' + '); });
  G.kind = byPiece ? (one ? 'pieza' : 'pieza y material') : 'material';
  return G;
}
function fRenderCompPanel(c) {
  const host = document.getElementById('fCompPanel');
  if (!host) return;
  if (!c) { host.style.display = 'none'; host.innerHTML = ''; return; }
  host.style.display = '';
  const what = c.drawn ? c.kind : 'capa';
  const head = `<div class="comp-head"><h3 class="maxv-t"><span class="nocap">σ</span> por ${what}</h3></div>` +
               `<div class="comp-jumps"><span class="comp-jl">Ir a</span>${fCompJumps(c.x)}</div>`;
  if (c.simple || !c.layers || !c.layers.length) {
    host.innerHTML = head.replace(/por capa</, 'por capa o material<') + `<p class="comp-note">En x = ${fmtX(c.x)} m la sección es de un solo material y una sola pieza: σ está en el visor de arriba.</p>`;
    return;
  }
  const SU = fStressLabel();
  const nz = t => /·10/.test(t) ? t : t.replace(/(,\d*?)0+$/, '$1').replace(/,$/, '');
  const cm = v => nz(fmtSI(v * 100, 4, 2));
  const sg1 = v => (v > 0 ? '+' : '') + fmtSI(fStressFromSI(v));
  const sg = (r, l) => c.jump ? `${sg1(l)} / ${sg1(r)}` : sg1(r);   // en un salto: izquierda / derecha
  const tipo = { rect: 'rectangular', circ: 'circular', Isym: 'perfil I', Tsec: 'T', Tinv: 'T invertida' };
  const rows = c.layers.slice().sort((a, b) => b.yt - a.yt).map(l => {
    const dot = `<span class="dot" style="background:var(--${F_LAYER_PAL[l.idx % F_LAYER_PAL.length]})"></span>`;
    const mE = c.drawn ? ((fMats.find(m => m.id === l.mat) || {}).E || 0) : l.E;
    const fr = v => (v > 0 ? '+' : '') + fmtSI(fForceFromSI(v));
    const desc = `${c.drawn ? escHtml(l.sub) + ' · ' : (tipo[l.type] || l.type) + ' · '}E = ${nz(fmtSI(fEFromSI(mE || 0)))} ${fELabel()} · n = ${nz(fmtSI(l.n, 4, 3))}` +
      (c.drawn ? `<br>resultante ${c.jump ? fr(l.FL) + ' / ' + fr(l.F) : fr(l.F)} ${fForceLabel()}${Math.abs(l.F) > 1e-9 ? (l.F > 0 ? ' (tracción)' : ' (compresión)') : ''}` : '');
    return `<tr class="cl-top"><th scope="rowgroup" rowspan="2">${dot}${c.drawn ? escHtml(l.label) : 'Capa ' + (l.idx + 1)}<span class="cl-d">${desc}</span></th>` +
             `<td class="num">${sg(l.st, l.stL)} ${SU}</td><td>arriba · y = ${cm(l.yt)} cm</td></tr>` +
           `<tr class="cl-bot"><td class="num">${sg(l.sb, l.sbL)} ${SU}</td><td>abajo · y = ${cm(l.yb)} cm</td></tr>`;
  }).join('');
  const notes = [
    `x = ${fmtX(c.x)} m`,
    c.jM ? `M = ${(c.ML > 0 ? '+' : '') + fmtSI(fMomentFromSI(c.ML))} / ${(c.M > 0 ? '+' : '') + fmtSI(fMomentFromSI(c.M))} ${fMomentLabel()}` : `M = ${fmtSI(fMomentFromSI(c.M))} ${fMomentLabel()}`,
    (c.N || c.NL) ? (c.jN ? `N = ${fmtSI(fForceFromSI(c.NL))} / ${fmtSI(fForceFromSI(c.N))} ${fForceLabel()}` : `N = ${fmtSI(fForceFromSI(c.N))} ${fForceLabel()}`) : '',
    c.jump ? 'salto en x: izquierda / derecha' : '',
    `ȳ = ${cm(c.yc)} cm desde abajo`,
    `n = E / E ref (E ref = ${nz(fmtSI(fEFromSI(c.Eref || 0)))} ${fELabel()})`,
  ].filter(Boolean);
  host.innerHTML = head +
    `<p class="comp-note">${notes.map(t => `<span>${t}</span>`).join(' ')}</p>` +
    `<table class="maxv comp-t"><tbody>${rows}</tbody></table>` +
    (c.drawn ? `<p class="comp-note">σ = n·(N/A* − M·(y − ȳ)/I*) en la fibra más alta y la más baja de cada ${c.kind === 'material' ? 'material' : 'grupo'} · + tracción · y desde el filo inferior de la sección. Sigue la lectura en x, como el visor.${c.kind !== 'material' ? ' Las piezas separadas se calculan como una sola sección (ver el ? de la fila del segmento).' : ''}</p>`
      : `<p class="comp-note">σ = n·(N/A* − M·(y − ȳ)/I*) · + tracción · y desde el filo inferior. Sigue la lectura en x, como el visor; la σ salta en cada unión porque cambia n.</p>`);
}

// Escala de las acciones térmicas (solo para separar resultados reales del ruido de redondeo):
// M = máx EI·α·|ΔT|/h (momento que impide la curvatura) y N = máx EA·α·|T| (fuerza que impide el alargamiento)
function fThermScale() {
  const d = fLastSolveData; let M = 0, N = 0;
  if (!d || !d.EIe) return { M, N };
  fLoads.forEach(l => {
    if (l.tipo !== 'temp') return;
    const a = Math.abs(+l.alpha || 12e-6), dT = Math.abs((+l.T_inf || 0) - (+l.T_sup || 0)), Tm = Math.max(Math.abs(+l.T_inf || 0), Math.abs(+l.T_sup || 0));
    const xa = +l.xa || 0, xb = l.xb !== undefined ? +l.xb : d.L;
    for (let e = 0; e < d.nEl; e++) {
      const xm = (d.xN[e] + d.xN[e + 1]) / 2; if (xm < xa - 1e-9 || xm > xb + 1e-9) continue;
      const h = fGetH_at(xm); if (h > 0) M = Math.max(M, d.EIe[e] * a * dT / h);
      N = Math.max(N, fGetEA_at(xm) * a * Tm);
    }
  });
  return { M, N };
}
// Escala de fuerzas del modelo (cargas, acciones térmicas y reacciones) para mostrar como 0 el ruido
function fReacScale() {
  const d = fLastSolveData; if (!d) return 1e-30;
  const L = d.L || fGetL() || 1, TS = fThermScale();
  let F = TS.M / L + TS.N;
  fLoads.forEach(l => {
    if (l.tipo === 'pun' || l.tipo === 'axial') F += Math.abs(+l.val || 0);
    else if (l.tipo === 'mom') F += Math.abs(+l.val || 0) / L;
    else if (l.tipo === 'dis') F += Math.abs(+l.val || 0) * Math.abs((+l.xb || 0) - (+l.xa || 0));
    else if (l.tipo === 'tri') F += (Math.abs(+l.va || 0) + Math.abs(+l.vb || 0)) / 2 * Math.abs((+l.xb || 0) - (+l.xa || 0));
  });
  return Math.max(1e-30, F, ...Object.values(d.reactions).map(Math.abs), ...Object.values(d.axialReactions || {}).map(Math.abs));
}
function fRenderSummary(r) {
  const { reactions, axialReactions, xN, nEl, xs_m, M_data, MMaxVal, xMMax, v_nodes, th_nodes,
          V_left, V_right, sigma_crit_nodes, sigExt, tau_max_elem, N_elem_arr, L } = r;
  const FU = fForceLabel(), MU = fMomentLabel(), DU = fDeflLabel(), SU = fStressLabel();
  const X = x => `x = ${fmtX(fSpanFromSI(x))} ${fUnitSpan}`;
  const XA = r => fmtXAt(r, x => fmtX(fSpanFromSI(x)), fUnitSpan);   // x o tramo del |máx| (absMaxAt)
  const names = fSupportNames();
  const sorted = [...fSupports].sort((a, b) => (+a.x) - (+b.x));
  const tiles = [], rows = [];
  // escala para el ruido: reacciones, cargas y acciones térmicas (con solo temperatura en una viga isostática,
  // las reacciones son todas ruido de 10⁻¹⁰ y la escala no puede salir solo de ellas)
  const TS = fThermScale();
  const scaleR = fReacScale();

  // reacciones por apoyo
  sorted.forEach(s => {
    const n = names.get(s.id), ni = fNodeNear(+s.x), k = fSupportKind(s);
    const sR = (fLastSolveData && fLastSolveData.supR) || {}, Rv = k.springV && sR[s.id] != null ? sR[s.id] : (k.springV && (fLastSolveData.contact || []).some(c => c.id === s.id && c.slack) ? 0 : reactions[2 * ni] || 0), Rm = reactions[2 * ni + 1] || 0, Rx = axialReactions[ni] || 0;
    if (s.restrictU && Math.abs(Rx) > scaleR * 1e-9) {
      const v = fmtSI(fForceFromSI(Math.abs(Rx)));
      tiles.push({ l: `H<sub>${n}</sub>`, v, u: FU, n: Rx > 0 ? '→' : '←' });
      rows.push([`H<sub>${n}</sub>`, `${v} ${FU} ${Rx > 0 ? '→' : '←'}`, X(+s.x)]);
    }
    const ct = (fLastSolveData && fLastSolveData.contact || []).find(c => c.id === s.id);
    if (s.ten && k.springV) {
      const N = ct && ct.slack ? 0 : (Math.abs(Rv) < scaleR * 1e-9 ? 0 : Rv * (s.ten.up === false ? -1 : 1)), nv = fmtSI(fForceFromSI(N));
      const sig = fmtSI(fStressFromSI(N / (+s.ten.A || 1))), est = ct && ct.slack ? (s.ten.mode === 'tira' ? 'flojo · no trabaja' : 'despegado · no trabaja') : N > 0 ? 'tracción' : N < 0 ? 'compresión' : '';
      tiles.push({ l: `N ${s.ten.up === false ? 'puntal' : 'tensor'} ${n}`, v: nv, u: FU, n: est + (N ? ` · σ = ${sig} ${SU}` : '') });
      rows.push([`N<sub>${n}</sub>`, `${nv} ${FU}`, X(+s.x) + ` · ${s.ten.up === false ? 'puntal' : 'tensor'}` + (est ? ' · ' + est : '') + (N ? ` · σ = N/A = ${sig} ${SU}` : '')]);
      if (ct && ct.slack) rows.push([`juego ${n}`, `${fmtSI(fDeltaVFromSI(Math.abs(ct.spare)))} ${fDeltaVLabel()}`, 'lo que le sobra al ' + (s.ten.mode === 'tira' ? 'cable flojo' : 'puntal despegado')]);
    } else if (k.rigidV || k.springV) {
      const v = fmtSI(fForceFromSI(Math.abs(Rv) < scaleR * 1e-9 ? 0 : Math.abs(Rv)));   // ruido (p. ej. solo pares) → 0
      const note = (Math.abs(Rv) < scaleR * 1e-9 ? '' : Rv > 0 ? '↑' : 'hacia abajo') + (k.springV ? (Rv ? ' · resorte' : 'resorte') : '');
      tiles.push({ l: `R<sub>${n}</sub>`, v, u: FU, n: note.trim() });
      rows.push([`R<sub>${n}</sub>`, `${v} ${FU} ${Math.abs(Rv) < scaleR * 1e-9 ? '' : Rv > 0 ? '↑' : '↓'}`, X(+s.x) + (k.springV ? ' · resorte' : '')]);
      if (s.gap && ct) rows.push([`contacto ${n}`, ct.slack ? 'abierto' : 'cerrado', ct.slack ? `faltan ${fmtSI(fDeltaVFromSI(Math.abs(ct.spare)))} ${fDeltaVLabel()} para tocar el resorte` : `la viga cerró la holgura de ${fmtSI(fDeltaVFromSI(+s.gap.d || 0))} ${fDeltaVLabel()}`]);
    }
    if (k.rigidT || k.springT) {
      const v = fmtSI(fMomentFromSI(Math.abs(Rm) < scaleR * 1e-9 ? 0 : Math.abs(Rm))), rot = Math.abs(Rm) < scaleR * 1e-9 ? '' : Rm > 0 ? '↺' : '↻';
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
    const thRef = Math.max(...Array.from(th_nodes).map(Math.abs));   // ruido de redondeo (p. ej. 0 por simetría) → 0
    const tv = thSup.map(s => { const t = th_nodes[fNodeNear(+s.x)]; return Math.abs(t) < 1e-9 * thRef ? 0 : t * 1000; });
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
      const lado = f => ({ 'fibra superior': 'arriba', 'fibra inferior': 'abajo' })[f]
        || (/, fibra (superior|inferior)$/.test(f) ? f.replace(/^(.*), fibra (superior|inferior)$/, (m, mat, sd) => `${sd === 'superior' ? 'arriba' : 'abajo'} (${mat})`) : 'en la ' + f);   // sección dibujada: «Material, fibra …»
      rows.push(['σ<sub>máx</sub>', `±${fmtSI(fStressFromSI(rP.m))} ${SU}`, `${XA(rP)} · (+) ${lado(sigExt.posF[rP.i])}, (−) ${lado(sigExt.negF[rC.i])}`]);
    } else {
      if (rP.m > sm * 1e-9) rows.push(['σ<sub>máx</sub> tracción', `+${fmtSI(fStressFromSI(rP.m))} ${SU}`, XA(rP) + ' · ' + sigExt.posF[rP.i]]);
      if (rC.m > sm * 1e-9) rows.push(['σ<sub>máx</sub> compresión', `${fmtSI(fStressFromSI(-rC.m))} ${SU}`, XA(rC) + ' · ' + sigExt.negF[rC.i]]);
    }
  } else {
    rows.push(['|σ|<sub>máx</sub>', `${sD} ${SU}`, XA(rs) + ' · fibra crítica, ' + (sigma_crit_nodes[is] >= 0 ? 'tracción' : 'compresión')]);
  }
  // dónde está τ máx en la sección: en el eje neutro, salvo en una sección dibujada donde Q/b es mayor en otra altura
  let tauWhere = 'eje neutro (VQ/Ib)';
  { const xm = (xN[ru.i] + xN[ru.i + 1]) / 2, sg = fSegs.find(q => xm >= q.xa - 1e-9 && xm <= q.xb + 1e-9);
    const da = sg && sg.secType === 'drawn' ? fSecProps(sg).drawn : null;
    if (da && Math.abs(da.yQoB - da.ybar) > 1e-3 * da.H) tauWhere = `a ${fmtSI((da.yQoB - da.y0) * 100)} cm de abajo (VQ/Ib: ahí Q/b es mayor que en el eje neutro)`; }
  rows.push(['|τ|<sub>máx</sub>', `${fmtSI(fStressFromSI(Math.abs(tau_max_elem[ru.i])))} ${SU}`, XA(ru) + ' · ' + tauWhere]);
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
  // escala de ΣFy: fuerzas y también pares/L (con solo pares, las reacciones verticales son ruido ~10⁻¹⁰)
  Mscale += TS.M;                                      // la temperatura da reacciones sin cargas: su escala cuenta
  const FyS = Fscale + Mscale / Math.max(L, 1e-9);
  if (Fscale > 0) eq.push(eqItem('ΣF<sub>y</sub>', Fy, FyS, fForceFromSI, FU));
  eq.push(eqItem('ΣM<sub>(x = 0)</sub>', Mo, Mscale + Fscale * L, fMomentFromSI, MU));
  if (FxS > 0) eq.push(eqItem('ΣF<sub>x</sub>', Fx, FxS, fForceFromSI, FU));
  if (!fLoads.length || Fscale + Mscale === 0) eq.push('<span>sin cargas mecánicas: reacciones solo por temperatura o desplazamientos impuestos</span>');
  const relErr = FyS > 0 ? Math.abs(Fy) / FyS : 0;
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

// ── Discretización (malla.js): adaptador de Flexión ──────────────────────────
function _fNearest(xN, x) { let b = 0; for (let i = 1; i < xN.length; i++) if (Math.abs(xN[i] - x) < Math.abs(xN[b] - x)) b = i; return b; }
function fDiscForced(xN) {
  const n = xN.length - 1, L = xN[n], out = new Map();
  const add = (x, lab, why) => {
    const i = _fNearest(xN, +x || 0);
    if (Math.abs(xN[i] - (+x || 0)) > 1e-7 * Math.max(1, L)) return;
    if (!out.has(i)) out.set(i, []);
    const arr = out.get(i); if (!arr.some(a => a.lab === lab)) arr.push({ lab, why });
  };
  const names = fSupportNames();
  fSupports.forEach(s => add(s.x, names.get(s.id) || '?', 'apoyo'));
  const ss = fSegs.slice().sort((a, b) => a.xa - b.xa);
  for (let i = 1; i < ss.length; i++) add(ss[i].xa, `S${i}|S${i + 1}`, 'cambio de sección');
  const k = {};
  fLoads.forEach(l => {
    const tag = { pun: 'P', mom: 'C', axial: 'N', dis: 'q', tri: 'q', pol: 'q', temp: 'ΔT' }[l.tipo] || 'q';
    k[tag] = (k[tag] || 0) + 1;
    const lab = tag + _mSub(k[tag]);
    if (l.x !== undefined && l.x !== null && l.xa === undefined) add(l.x, lab, 'carga puntual');
    else { add(Math.max(0, +l.xa || 0), lab, 'borde de carga'); add(Math.min(L, l.xb !== undefined ? +l.xb : L), lab, 'borde de carga'); }
  });
  return out;
}
function _fDiscSeg(e) {
  const d = fLastSolveData, xm = (d.xN[e] + d.xN[e + 1]) / 2;
  const ss = fSegs.slice().sort((a, b) => a.xa - b.xa);
  const i = Math.max(0, ss.findIndex(s => xm >= s.xa - 1e-12 && xm <= s.xb + 1e-12));
  return { s: ss[i], n: i + 1 };
}
// |v| máx de la solución de elementos finitos: dentro de cada elemento, la cúbica de Hermite con v y θ de sus
// nodos (sin esto el máximo salta según caiga o no un nodo cerca de él)
function fDiscVmax(c) {
  let m = 0;
  for (let e = 0; e < c.nEl; e++) {
    const le = c.xN[e + 1] - c.xN[e], vi = c.v_nodes[e], vj = c.v_nodes[e + 1], ti = c.th_nodes[e] * le, tj = c.th_nodes[e + 1] * le;
    const a1 = ti, a2 = -3 * vi - 2 * ti + 3 * vj - tj, a3 = 2 * vi + ti - 2 * vj + tj;
    const v = t => vi + a1 * t + a2 * t * t + a3 * t * t * t;
    m = Math.max(m, Math.abs(vi), Math.abs(vj));
    const A = 3 * a3, B = 2 * a2, C = a1;            // v'(ξ) = A ξ² + B ξ + C
    const roots = Math.abs(A) > 1e-300 ? (() => { const D = B * B - 4 * A * C; return D < 0 ? [] : [(-B + Math.sqrt(D)) / (2 * A), (-B - Math.sqrt(D)) / (2 * A)]; })()
      : Math.abs(B) > 1e-300 ? [-C / B] : [];
    roots.forEach(t => { if (t > 0 && t < 1) m = Math.max(m, Math.abs(v(t))); });
  }
  return m;
}
// Resumen de un cálculo para la convergencia: |v| máx, |M| máx y la reacción vertical del primer apoyo
function _fConvR(c) {
  const sp = fSupports.slice().sort((a, b) => a.x - b.x)[0];
  return sp ? (c.reactions[2 * _fNearest(c.xN, +sp.x)] || 0) : 0;
}
const F_MALLA = mallaCrear({
  p: 'f', mobP: 'f', modId: 'moduleFlexion', slope: 4,
  xf: v => fSpanFromSI(v), xu: () => fUnitSpan,
  data: () => fLastSolveData,
  sig: () => { try { return JSON.stringify(fGetProjectData()); } catch (e) { return null; } },
  sigNoN: () => { try { const d = fGetProjectData(); delete d.n; return JSON.stringify(d); } catch (e) { return null; } },
  getN: () => fGetN(), nSegs: () => fSegs.length,
  forced: fDiscForced,
  forcedTxt: 'apoyo, carga puntual o par, borde de carga repartida o térmica, cambio de sección',
  stripNote: 'alto ∝ ∛EI',
  stripH: e => { const d = fLastSolveData, m = Math.max(...d.EIe); return m > 0 ? Math.cbrt(d.EIe[e] / m) : 1; },
  meshNote: 'Entre los nodos obligatorios, los elementos se reparten según la longitud (≈ elementos/segmento × segmentos). Cada elemento es una viga de Euler-Bernoulli con EI constante (cúbica de Hermite): v y θ son incógnitas en sus nodos; V y M salen del equilibrio, exactos en cualquier x. Tocá un elemento del esquema, de un gráfico o de la tabla.',
  convNote: 'Resuelve la misma viga con mallas cada vez más finas y muestra cuánto cambian |v| máx (dentro de cada elemento, con su cúbica de Hermite), |M| máx y la reacción del primer apoyo. La referencia es la malla más fina.',
  exactNote: 'Los resultados no dependen de la malla: con EI constante en cada tramo, el elemento de viga da v y θ exactos en los nodos, y V y M salen del equilibrio. Afinar la malla cambia v(x) entre nodos (la cúbica del elemento se acerca a la elástica real), una q(x) que no es un polinomio o una viga con E distinto a tracción y a compresión.',
  convHint: 'M, V y las reacciones no cambian con la malla salvo con E_t ≠ E_c (EI secante por elemento) o una q(x) que no es un polinomio; v máx sí, porque entre nodos v es la cúbica del elemento. Si al duplicar n el error baja 16 veces, la convergencia es de orden 4.',
  elem: e => {
    const d = fLastSolveData, g = _fDiscSeg(e), le = d.xN[e + 1] - d.xN[e], EI = d.EIe[e];
    const sm = g.s ? fSegSummary(g.s) : { name: '', det: '' };
    const EIu = fForceLabel() + '·m²';
    return [['Sección', `S${g.n} · ${_mEsc(sm.name)}`], ['Rigidez EI' + (g.s && BM.on(g.s) ? ' (secante)' : ''), `${_mFmt(fForceFromSI(EI))} ${EIu}`],
      ['12EI / l<sub>e</sub>³', `${_mFmt(fForceFromSI(12 * EI / le ** 3))} ${fForceLabel()}/m`], ['4EI / l<sub>e</sub>', `${_mFmt(fMomentFromSI(4 * EI / le))} ${fMomentLabel()}/rad`]];
  },
  ends: e => {
    const d = fLastSolveData;
    return [['v', 'var(--purple)', fDeflFromSI(d.v_nodes[e]), fDeflFromSI(d.v_nodes[e + 1]), fDeflLabel()],
      ['θ', 'var(--green)', d.th_nodes[e] * 1000, d.th_nodes[e + 1] * 1000, 'mrad'],
      ['V', 'var(--red)', fForceFromSI(d.V_right[e]), fForceFromSI(d.V_left[e + 1]), fForceLabel()],
      ['M', 'var(--blue)', fMomentFromSI(d.M_R[e]), fMomentFromSI(d.M_L[e + 1]), fMomentLabel()]];
  },
  head: () => [['e', ''], ['nodos', ''], ['x<sub>i</sub>', fUnitSpan], ['x<sub>j</sub>', fUnitSpan], ['l<sub>e</sub>', fUnitSpan], ['EI', fForceLabel() + '·m²'],
    ['v<sub>i</sub>', fDeflLabel()], ['v<sub>j</sub>', fDeflLabel()], ['θ<sub>i</sub>', 'mrad'], ['θ<sub>j</sub>', 'mrad'],
    ['V<sub>i</sub>', fForceLabel()], ['V<sub>j</sub>', fForceLabel()], ['M<sub>i</sub>', fMomentLabel()], ['M<sub>j</sub>', fMomentLabel()]],
  row: e => {
    const d = fLastSolveData;
    return [e + 1, `${e + 1}–${e + 2}`, fSpanFromSI(d.xN[e]), fSpanFromSI(d.xN[e + 1]), fSpanFromSI(d.xN[e + 1] - d.xN[e]), fForceFromSI(d.EIe[e]),
      fDeflFromSI(d.v_nodes[e]), fDeflFromSI(d.v_nodes[e + 1]), d.th_nodes[e] * 1000, d.th_nodes[e + 1] * 1000,
      fForceFromSI(d.V_right[e]), fForceFromSI(d.V_left[e + 1]), fMomentFromSI(d.M_R[e]), fMomentFromSI(d.M_L[e + 1])];
  },
  csvName: 'malla_flexion.csv', csvConv: 'convergencia_flexion.csv',
  csvHead: () => ['elemento', 'nodos', `x_i [${fUnitSpan}]`, `x_j [${fUnitSpan}]`, `le [${fUnitSpan}]`, `EI [${fForceLabel()}·m²]`, `v_i [${fDeflLabel()}]`, `v_j [${fDeflLabel()}]`,
    'theta_i [mrad]', 'theta_j [mrad]', `V_i [${fForceLabel()}]`, `V_j [${fForceLabel()}]`, `M_i [${fMomentLabel()}]`, `M_j [${fMomentLabel()}]`],
  charts: () => fCharts,
  chartIds: ['fcV', 'fcTheta', 'fcM', 'fcV2', 'fcSig', 'fcTau', 'fcQ', 'fcN'],
  pointIds: ['fcV', 'fcTheta', 'fcSig'],
  fineIds: ['fcV', 'fcTheta', 'fcM', 'fcV2'],
  core: n => { try { const c = fSolve({ headless: true, n }); return c || { err: fHeadlessErr || 'No se pudo resolver.' }; } finally { _fSecCache = null; } },
  fineSeries: (id, c) => {
    const pts = [];
    if (id === 'fcV') for (let i = 0; i <= c.nEl; i++) pts.push({ x: c.xN[i], y: fDeflFromSI(c.v_nodes[i]) });
    else if (id === 'fcTheta') for (let i = 0; i <= c.nEl; i++) pts.push({ x: c.xN[i], y: c.th_nodes[i] * 1000 });
    else if (id === 'fcV2') for (let e = 0; e < c.nEl; e++) pts.push({ x: c.xN[e], y: fForceFromSI(c.V_right[e]) }, { x: c.xN[e + 1], y: fForceFromSI(c.V_left[e + 1]) });
    else if (id === 'fcM') for (let e = 0; e < c.nEl; e++) {
      pts.push({ x: c.xN[e], y: fMomentFromSI(c.M_R[e]) });
      c.M_ext.filter(q => q.e === e).forEach(q => pts.push({ x: q.x, y: fMomentFromSI(q.M) }));
      pts.push({ x: c.xN[e + 1], y: fMomentFromSI(c.M_L[e + 1]) });
    }
    return pts;
  },
  conv: [
    { k: 'v', lab: '|v| máx', csv: 'v_max', unit: () => fDeflLabel(), val: fDiscVmax, show: v => fDeflFromSI(v), col: 'purple', plot: true },
    { k: 'M', lab: '|M| máx', csv: 'M_max', unit: () => fMomentLabel(), val: c => Math.max(...Array.from(c.M_L).map(Math.abs), ...Array.from(c.M_R).map(Math.abs), ...c.M_ext.map(q => Math.abs(q.M))), show: v => fMomentFromSI(v), col: 'blue', plot: true },
    { k: 'R', lab: 'R del 1.er apoyo', csv: 'R_1', unit: () => fForceLabel(), val: _fConvR, show: v => fForceFromSI(v), col: 'red', plot: false },
  ],
  redraw: () => { if (fLastSolveData) drawBeamDiagram(); },
});
