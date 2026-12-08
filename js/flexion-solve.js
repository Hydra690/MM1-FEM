// ══════════════════════════════════════════════════════════════
// flexion-solve.js — Módulo de Flexión FEM (parte 2 de 3): solver
// Depende de flexion-model.js (estado, secciones, cargas). Ver banner
// en flexion-model.js para el reparto completo.
// ══════════════════════════════════════════════════════════════
// ── EULER-BERNOULLI ELEMENT STIFFNESS ─────────────────────────
// k = EI/L³ * [[12,6l,-12,6l],[6l,4l²,-6l,2l²],[-12,-6l,12,-6l],[6l,2l²,-6l,4l²]]
function fElemK(EI, le) {
  const a = EI/le**3;
  const L = le;
  return [
    [ 12*a,    6*a*L,   -12*a,    6*a*L ],
    [  6*a*L,  4*a*L**2, -6*a*L,  2*a*L**2 ],
    [-12*a,   -6*a*L,    12*a,   -6*a*L ],
    [  6*a*L,  2*a*L**2, -6*a*L,  4*a*L**2 ]
  ];
}

// ── FLEXION SOLVE ─────────────────────────────────────────────
// ── q(x) en SI e integrales con Gauss-Legendre de 5 puntos (exacto hasta grado 9) ──
const _FGL5 = [[-0.9061798459386640,0.2369268850561891],[-0.5384693101056831,0.4786286704993665],[0,0.5688888888888889],[0.5384693101056831,0.4786286704993665],[0.9061798459386640,0.2369268850561891]];
function fQAt(x, L) {
  let q = 0;
  fLoads.forEach(l => {
    if (l.tipo==='dis' && x>=l.xa-1e-9 && x<=l.xb+1e-9) q += (+l.val||0);
    if (l.tipo==='tri' && x>=l.xa-1e-9 && x<=l.xb+1e-9) {
      const span=l.xb-l.xa; const tt=span>1e-12?(x-l.xa)/span:0;
      q += (+l.va||0)*(1-tt)+(+l.vb||0)*tt;
    }
    if (l.tipo==='pol' && x>=l.xa-1e-9 && x<=l.xb+1e-9) { const v=evalExpr(l.expr,x,L); if(!isNaN(v)) q += fForceToSI(v); }
  });
  return q;
}
// ∫_a^b q(u)·w(u) du  (w opcional)
function fIntQ(a, b, L, w) {
  if (!(b > a)) return 0;
  const h=(b-a)/2, m=(a+b)/2; let sum=0;
  for (const [t,wt] of _FGL5) { const u=m+h*t; sum += wt*fQAt(u,L)*(w?w(u):1); }
  return sum*h;
}
// Puntos intermedios por elemento para dibujar M(x) y V(x) exactos (≈ 400 en toda la viga, de 1 a 12 por
// elemento): solo donde hay carga repartida (para V, solo si no es uniforme: ahí V es recta)
function _fChartSub(xa, xb, varOnly, nEl, L) {
  const d = (xb - xa) * 1e-6, q0 = fQAt(xa + d, L), qm = fQAt((xa + xb) / 2, L), q1 = fQAt(xb - d, L);
  if (!q0 && !qm && !q1) return 0;
  const tol = 1e-9 * Math.max(Math.abs(q0), Math.abs(qm), Math.abs(q1));
  if (varOnly && Math.abs(q0 - qm) <= tol && Math.abs(q1 - qm) <= tol) return 0;
  return Math.max(1, Math.min(12, Math.round(400 / Math.max(1, nEl))));
}
// V y M exactos en cualquier x a partir de la última solución (equilibrio dentro del elemento)
function _fElemOf(xN, x) { const n=xN.length-1; let e=0; while (e<n-1 && x>=xN[e+1]-1e-12) e++; return e; }
function fVAtX(x) {
  const d=fLastSolveData; if (!d || !d.M_R) return 0;
  const e=_fElemOf(d.xN,x); return d.V_right[e] + fIntQ(d.xN[e], x, d.L);
}
function fMAtX(x) {
  const d=fLastSolveData; if (!d || !d.M_R) return 0;
  const e=_fElemOf(d.xN,x), xa=d.xN[e];
  return d.M_R[e] + d.V_right[e]*(x-xa) + fIntQ(xa, x, d.L, u => x-u);
}

function fSolveUI() {
  const btn = document.getElementById('fSolveBtn');
  const spin = document.getElementById('fSolveSpinner');
  if (btn)  btn.disabled = true;
  if (spin) spin.style.display = '';
  // Yield to the browser so the spinner renders before the computation starts
  requestAnimationFrame(() => {
    try {
      fSolve();
      if (fLastSolveData && fIsMobile()) fMobTab('res');   // en el celular, al calcular se pasa a Resultados
      fUpdateMobBar();
    } catch(err) {
      fShowErr('Error interno: ' + (err.message || err));
    } finally {
      _fSecCache = null;
      if (btn)  btn.disabled = false;
      if (spin) spin.style.display = 'none';
    }
  });
}

// Datos de entrada (ver vFields/vPoint/vSpan en shared.js). '' si está todo bien.
const _F_SEC_FIELDS = {
  circ:  [['d', 'el diámetro d', 'req']],
  circH: [['d', 'el diámetro d', 'req'], ['t', 'el espesor t', 'pos']],
  rect:  [['b', 'el ancho b', 'req'], ['h', 'la altura h', 'req']],
  rectH: [['b', 'el ancho b', 'req'], ['h', 'la altura h', 'req'], ['t', 'el espesor t', 'pos']],
  Isym:  [['bf', 'el ancho de ala bf', 'req'], ['tf', 'el espesor de ala tf', 'req'], ['hw', 'la altura del alma hw', 'req'], ['tw', 'el espesor del alma tw', 'req']],
  composite: [],
  drawn: [],
};
_F_SEC_FIELDS.Tsec = _F_SEC_FIELDS.Tinv = _F_SEC_FIELDS.Isym;
function fValidate(L) {
  const fx = v => `${fmtX(fSpanFromSI(v))} ${fUnitSpan}`;
  for (let i = 0; i < fSegs.length; i++) {
    const s = fSegs[i], p = `Segmento ${i + 1}`, st = s.secType || 'rect';
    if (!_F_SEC_FIELDS[st]) return `${p}: tipo de sección desconocido ("${st}").`;
    if (st === 'drawn') {   // sección dibujada: la controla el motor de geometría (contornos y materiales)
      const a = fDrawnAnalysis(s);
      if (!a) return `${p}: la sección dibujada no tiene contornos. Abrí «Editar sección».`;
      if (!a.ok) return `${p}: ${a.err}`;
      continue;
    }
    const e = vFields(s, [['E', 'el módulo E', 'req'], ...(st === 'composite' ? [['E2', 'el módulo E del segundo material', 'pos']] : []), ..._F_SEC_FIELDS[st]], p);
    if (e) return e;
    if (st === 'circH' && isNum(s.t) && +s.t >= +s.d / 2) return `${p}: el espesor t debe ser menor que el radio exterior.`;
    if (st === 'rectH' && isNum(s.t) && 2 * +s.t >= Math.min(+s.b, +s.h)) return `${p}: el espesor t debe ser menor que la mitad del lado menor.`;
    if ((st === 'Isym' || st === 'Tsec' || st === 'Tinv') && +s.tw >= +s.bf) return `${p}: el alma (tw) no puede ser más ancha que el ala (bf).`;
  }
  for (let i = 0; i < fSupports.length; i++) {
    const sp = fSupports[i], p = `Apoyo ${i + 1}`;
    const e = vPoint(sp.x, L, p, fx) || vFields(sp, [['kV', 'la rigidez del resorte vertical', 'pos'], ['kTheta', 'la rigidez del resorte de giro', 'pos']], p)
           || vFinite(sp, ['deltaV', 'deltaTheta'], p)
           || (sp.ten ? vFields(sp.ten, [['E', 'el E del tensor', 'pos'], ['A', 'el área del tensor', 'pos'], ['L', 'el largo del tensor', 'pos']], p) || vFinite(sp.ten, ['d0', 'n', 'paso'], p) : '')
           || (sp.gap ? vFinite(sp.gap, ['d'], p) : '');
    if (e) return e;
    if (sp.gap && +sp.gap.d < 0) return `${p}: la holgura va positiva (o 0).`;
  }
  for (let i = 0; i < fLoads.length; i++) {
    const l = fLoads[i], p = `Carga ${i + 1}`;
    let e = '';
    if (l.tipo === 'pun' || l.tipo === 'mom' || l.tipo === 'axial') e = vPoint(l.x, L, p, fx) || vFinite(l, ['val'], p);
    else if (l.tipo === 'dis') e = vSpan(l, L, p, fx) || vFinite(l, ['val'], p);
    else if (l.tipo === 'tri') e = vSpan(l, L, p, fx) || vFinite(l, ['va', 'vb'], p);
    else if (l.tipo === 'pol') e = vSpan(l, L, p, fx);
    else if (l.tipo === 'temp') e = vSpan(l, L, p, fx) || vFinite(l, ['T_inf', 'T_sup', 'alpha'], p);
    else e = `${p}: tipo de carga desconocido ("${l.tipo}").`;
    if (e) return e;
  }
  // Movimientos de cuerpo rígido (la viga no tiene rótulas internas): hace falta impedir la
  // traslación vertical y el giro: dos apoyos verticales en x distintos, o uno con empotramiento.
  const vSup = fSupports.filter(sp => sp.restrictV || +sp.kV > 0);
  const rot = fSupports.some(sp => sp.restrictTheta || +sp.kTheta > 0);
  if (!vSup.length) return 'Estructura inestable: ningún apoyo impide el desplazamiento vertical de la viga.';
  if (!rot && new Set(vSup.map(sp => (+sp.x).toFixed(9))).size < 2)
    return 'Estructura inestable: con un solo apoyo vertical y sin empotramiento, la viga puede girar. Agregá otro apoyo vertical o empotrá el apoyo.';
  if (fLoads.some(l => l.tipo === 'axial' && Math.abs(+l.val || 0) > 0) && !fSupports.some(sp => sp.restrictU))
    return 'Estructura inestable: hay una carga axial y ningún apoyo impide el desplazamiento horizontal.';
  return '';
}

// opts.headless: resuelve sin tocar la pantalla ni fLastSolveData y devuelve los resultados (o null con el
// mensaje en fHeadlessErr); opts.n: elementos por segmento (estudio de convergencia y malla fina).
let fHeadlessErr = '';
const _fSlack = new Set();   // apoyos unilaterales sueltos en esta pasada (cable flojo, holgura abierta)
function fSolve(opts) {
  const H = !!(opts && opts.headless);
  const _err = m => { if (H) fHeadlessErr = m; else fShowErr(m); };
  fHeadlessErr = '';
  if (!H) fShowErr('');
  _fSecCache = new Map();   // activate per-solve cache; cleared after solve
  const L = fGetL(), nps = (opts && opts.n) || fGetN();

  if (!L||L<=0)          { _err('Longitud inválida.'); return; }
  if (!fSegs.length)     { _err('Definí al menos un segmento.'); return; }
  if (!fSupports.length) { _err('Agregá al menos un apoyo.'); return; }
  fSupports.forEach(fTenSync);   // k y corrimiento de la base de cada tensor (E·A/L, δ₀, tornillo)
  _fSlack.clear();
  // Desplazamiento impuesto en un apoyo (asentamiento, giro, tensor acortado): también carga la viga
  const hasImposed = fSupports.some(sp => Math.abs(+sp.deltaV || 0) > 1e-14 || Math.abs(+sp.deltaTheta || 0) > 1e-14);
  if (!fLoads.length && !hasImposed) { _err('Agregá al menos una carga o un desplazamiento impuesto en un apoyo.'); return; }

  fNormalizeSegs();
  for (let i=0;i<fSegs.length;i++) {
    if (fSegs[i].xb<=fSegs[i].xa) { _err(`Segmento ${i+1} con longitud inválida.`); return; }
  }

  { const vErr = fValidate(L); if (vErr) { _err(vErr); return; } }

  // Validate section stiffness
  for (let i=0;i<fSegs.length;i++) {
    const EI = fGetEI2(fSegs[i]);
    if (!isFinite(EI) || EI <= 0) {
      _err(`Segmento ${i+1}: rigidez EI inválida. Verificá el módulo E y las dimensiones de la sección.`);
      return;
    }
  }

  // Validate loads
  for (const l of fLoads) {
    if (l.tipo==='pol') {
      const v = evalExpr(l.expr, L/2, L);
      if (isNaN(v)) { _err(`Expresión inválida: "${l.expr}"`); return; }
    }
  }
  const hasNonZeroLoad = hasImposed || fLoads.some(l => {
    if (l.tipo==='pun'||l.tipo==='dis'||l.tipo==='axial') return Math.abs(+l.val||0) > 1e-14;
    if (l.tipo==='tri') return Math.abs(+l.va||0)>1e-14 || Math.abs(+l.vb||0)>1e-14;
    if (l.tipo==='mom') return Math.abs(+l.val||0) > 1e-14;
    if (l.tipo==='pol') return true;
    if (l.tipo==='temp') return Math.abs((+l.T_inf||0)-(+l.T_sup||0)) > 1e-14
      || ((Math.abs(+l.T_inf||0) > 1e-14 || Math.abs(+l.T_sup||0) > 1e-14) && fSupports.filter(sp => sp.restrictU).length > 1);
    return false;
  });
  if (!hasNonZeroLoad) {
    const tempUnif = fLoads.some(l => l.tipo === 'temp' && Math.abs((+l.T_inf || 0) - (+l.T_sup || 0)) <= 1e-14 && Math.abs(+l.T_sup || 0) > 1e-14);
    _err(tempUnif
      ? 'Con la misma temperatura arriba y abajo la viga no se flexiona, y con u libre en un extremo (u = 0 en uno solo de los apoyos, o en ninguno) se alarga sin esfuerzo. Para ver la fuerza axial por temperatura, activá «↔ u = 0» en dos apoyos.'
      : 'Todas las cargas tienen valor cero. Ingresá al menos una carga distinta de cero.');
    return;
  }


  // ── Malla: nodo en cada apoyo, carga puntual, momento, borde de segmento y borde de
  //    carga repartida (nada se "redondea" al nodo más cercano); cada tramo entre esos
  //    puntos se divide en partes proporcionales a su largo.
  const brk = [0, L];
  fSegs.forEach(s => brk.push(+s.xa, +s.xb));
  fSupports.forEach(s => brk.push(+s.x || 0));
  fLoads.forEach(l => {
    if (l.tipo === 'pun' || l.tipo === 'mom' || l.tipo === 'axial') brk.push(+l.x || 0);
    else { if (l.xa !== undefined) brk.push(+l.xa); if (l.xb !== undefined) brk.push(+l.xb); }
  });
  const pts = brk.map(x => Math.max(0, Math.min(L, x))).filter(isFinite).sort((a, b) => a - b)
                 .filter((x, i, a) => i === 0 || x - a[i - 1] > L * 1e-9);
  const nTarget = fSegs.length * nps;
  const xN = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const m = Math.max(1, Math.round(nTarget * (b - a) / L));
    for (let k = 1; k <= m; k++) xN.push(k === m ? b : a + (b - a) * k / m);
  }
  const nEl  = xN.length - 1;
  const le   = L / nEl;                     // largo medio (solo referencia)
  const leA  = new Float64Array(nEl);
  for (let e = 0; e < nEl; e++) leA[e] = xN[e + 1] - xN[e];
  const nodeAt = x => {                      // nodo de la malla en x (por construcción, exacto)
    let lo = 0, hi = nEl;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xN[m] <= x) lo = m; else hi = m; }
    return Math.abs(xN[hi] - x) < Math.abs(xN[lo] - x) ? hi : lo;
  };
  const xmE = e => (xN[e] + xN[e + 1]) / 2;
  // nNodes = nEl+1; DOFs = 2 per node: [v0,θ0, v1,θ1, ..., vN,θN]
  const nDof = 2 * (nEl + 1);

  // ── Axial (antes de la flexión: con E_t ≠ E_c la rigidez a flexión depende de N) ──
  if (fSegs.some(BM.on) && fSupports.filter(sp => sp.restrictU).length > 1) {
    _err('Con E de tracción distinto al de compresión, u = 0 tiene que estar en un solo apoyo: el eje neutro no coincide con el eje de la viga y, con los dos extremos fijos en x, la flexión produce una fuerza axial que esta versión no calcula.');
    return;
  }
  // Pre-declare axial results (populated by axial solver below, before first use)
  let N_elem_arr = new Float64Array(nEl);
  let axialReactions = {};
  const hasAxialLoads = fLoads.some(l => l.tipo === 'axial');
  const hasRestrictU  = fSupports.some(s => s.restrictU);

  if (hasAxialLoads && !hasRestrictU) {
    _err('Sistema axial inestable: activá «↔ u = 0» en al menos un apoyo para equilibrar las cargas axiales.');
    return;
  }

  if (hasAxialLoads || hasRestrictU) {
    // Axial system: 1 DOF/node → tridiagonal (bw=1)
    const bwAx = 1, bw2Ax = 2;
    const KB_ax = Array.from({length: nEl+1}, () => new Float64Array(3));
    const F_ax  = new Float64Array(nEl+1);
    const EA_e  = new Float64Array(nEl);
    for (let e = 0; e < nEl; e++) {
      const xm = xmE(e);
      const EA = fGetEA_at(xm);
      EA_e[e] = EA;
      const k = EA / leA[e];
      KB_ax[e][1]   += k;  KB_ax[e][2]   -= k;
      KB_ax[e+1][0] -= k;  KB_ax[e+1][1] += k;
    }
    fLoads.forEach(l => {
      if (l.tipo === 'axial') {
        F_ax[nodeAt(Math.max(0, Math.min(L, +l.x || 0)))] += (+l.val || 0);
      }
    });
    // Temperatura: alargamiento libre del eje (fibra del baricentro) ε_T = α·[T_inf + (T_sup − T_inf)·ȳ/h],
    // con la temperatura lineal en la altura. Entra como deformación inicial: fuerzas nodales ∓EA·ε_T y
    // N = EA·(du/dx − ε_T). Sin u = 0 en dos apoyos no hay N (se alarga libre).
    const epsT = new Float64Array(nEl);
    fLoads.forEach(l => {
      if (l.tipo !== 'temp') return;
      const xa_t = Math.max(0, +l.xa || 0), xb_t = Math.min(L, l.xb !== undefined ? +l.xb : L);
      const alpha = Math.abs(+l.alpha || 12e-6), Ti = +l.T_inf || 0, Ts = +l.T_sup || 0;
      if (Math.abs(Ti) < 1e-14 && Math.abs(Ts) < 1e-14) return;
      for (let e = 0; e < nEl; e++) {
        const xm = xmE(e);
        if (xm < xa_t - 1e-9 || xm > xb_t + 1e-9) continue;
        const sg = fSegs.find(q => xm >= q.xa - 1e-9 && xm <= q.xb + 1e-9) || fSegs[fSegs.length - 1];
        const h = fGetH_at(xm), yc = fSecProps(sg).yc;
        epsT[e] += alpha * (Ti + (h > 0 ? (Ts - Ti) * yc / h : (Ts - Ti) / 2));
      }
    });
    for (let e = 0; e < nEl; e++) if (epsT[e]) { const f = EA_e[e] * epsT[e]; F_ax[e] -= f; F_ax[e+1] += f; }
    const fixedAxSet = new Set();
    fSupports.forEach(sup => {
      if (sup.restrictU) {
        fixedAxSet.add(nodeAt(Math.max(0, Math.min(L, +sup.x || 0))));
      }
    });
    const KBf_ax = KB_ax.map(r => new Float64Array(r));
    const Ff_ax  = new Float64Array(F_ax);
    fixedAxSet.forEach(ni => {
      const jMin = Math.max(0, ni-1), jMax = Math.min(nEl, ni+1);
      for (let k = 0; k <= bw2Ax; k++) KBf_ax[ni][k] = 0;
      for (let j = jMin; j <= jMax; j++) KBf_ax[j][1 + ni - j] = 0;
      KBf_ax[ni][1] = 1;
      Ff_ax[ni] = 0;
    });
    const u_axial = bandedSolve(bwAx, KBf_ax, Ff_ax);
    if (u_axial) {
      for (let e = 0; e < nEl; e++) {
        N_elem_arr[e] = EA_e[e] * ((u_axial[e+1] - u_axial[e]) / leA[e] - epsT[e]);
      }
      // ruido de redondeo (dilatación libre: N = 0 exacto) → 0, frente a la escala de las fuerzas axiales
      let scN = 0; fLoads.forEach(l => { if (l.tipo === 'axial') scN = Math.max(scN, Math.abs(+l.val || 0)); });
      for (let e = 0; e < nEl; e++) scN = Math.max(scN, Math.abs(EA_e[e] * epsT[e]));
      for (let e = 0; e < nEl; e++) if (Math.abs(N_elem_arr[e]) <= 1e-9 * scN) N_elem_arr[e] = 0;
      fixedAxSet.forEach(ni => {
        let r = 0;
        const jMin = Math.max(0, ni - bwAx), jMax = Math.min(nEl, ni + bwAx);
        for (let j = jMin; j <= jMax; j++) r += KB_ax[ni][1 + j - ni] * u_axial[j];
        r -= F_ax[ni];
        axialReactions[ni] = Math.abs(r) <= 1e-9 * scN ? 0 : r;
      });
    }
  }

  // ── Un paso de cálculo lineal con la rigidez EIe de cada elemento (con E_t ≠ E_c se repite: EI secante) ──
  const EIe = new Float64Array(nEl);
  for (let e = 0; e < nEl; e++) EIe[e] = fGetEI_at(xmE(e));
  const _femPass = () => {
    // Banded stiffness matrix: Euler-Bernoulli 2 DOF/node → half-bandwidth bw=3
    // KB[i][bw + j - i] = K[i][j] for |j-i| <= bw
    const bw = 3, bw2 = 2 * bw;
    const KB = Array.from({length: nDof}, () => new Float64Array(bw2 + 1));
    const F  = new Float64Array(nDof);
    const qVis = new Float64Array(nEl);

    // Assemble stiffness into banded storage
    for (let e=0;e<nEl;e++) {
      const xm = xmE(e);
      const EI = EIe[e];
      const ke = fElemK(EI, leA[e]);
      const dofs = [2*e, 2*e+1, 2*(e+1), 2*(e+1)+1];
      for (let i=0;i<4;i++) {
        const gi = dofs[i];
        for (let j=0;j<4;j++) {
          const off = dofs[j] - gi + bw;
          if (off >= 0 && off <= bw2) KB[gi][off] += ke[i][j];
        }
      }
    }

    // Assemble load vector (distributed + polynomial — consistent load vector)
    // For element e, consistent nodal loads: F = ∫N^T q dx
    // For uniform q over element: Fe = q*le/2 * [1, le/6, 1, -le/6]
    // For general q: use 5-point Gauss quadrature
    for (let e=0;e<nEl;e++) {
      const x1=xN[e], x2=xN[e+1], le=leA[e];
      let f0=0,f1=0,f2=0,f3=0;
      // Gauss-Legendre de 5 puntos: exacto para N_i (cúbicas) × q hasta grado 6
      for (const [gp, gw] of _FGL5) {
        const t  = (gp + 1) / 2;          // [0,1]
        const xi = x1 + (x2 - x1) * t;
        const q  = fQAt(xi, L);
        const dxi = gw * (x2 - x1) / 2;
        // Hermite shape functions N1=(1-3t²+2t³), N2=le*t(1-t)², N3=(3t²-2t³), N4=le*t²(t-1)
        f0 += q*(1-3*t**2+2*t**3)*dxi;
        f1 += q*le*t*(1-t)**2*dxi;
        f2 += q*(3*t**2-2*t**3)*dxi;
        f3 += q*le*t**2*(t-1)*dxi;
        qVis[e] += q*dxi;
      }
      qVis[e] /= le;  // average q
      const d=[2*e,2*e+1,2*(e+1),2*(e+1)+1];
      F[d[0]]+=f0; F[d[1]]+=f1; F[d[2]]+=f2; F[d[3]]+=f3;
    }

    // Point loads — consistent nodal forces via Hermite shape functions.
    // For P at local t∈[0,1] within element e:
    //   F[v_i]  += P·(1-3t²+2t³),  F[θ_i] += P·le·t·(1-t)²
    //   F[v_j]  += P·(3t²-2t³),    F[θ_j] += P·le·t²·(t-1)
    // Moments are applied directly to the rotation DOF of the nearest node.
    fLoads.forEach(l => {
      if (l.tipo==='pun') F[2*nodeAt(Math.max(0, Math.min(L, +l.x || 0)))]   += (+l.val || 0);   // SI (N)
      if (l.tipo==='mom') F[2*nodeAt(Math.max(0, Math.min(L, +l.x || 0)))+1] += (+l.val || 0);   // SI (N·m)
    });

    // Thermal gradient loads — equivalent nodal moments from Hermite shape functions
    // κ_T = α·ΔT/h,  ΔT = T_inf − T_sup  (bottom − top)
    // Physics: T_sup > T_inf → top fiber longer → beam curves UPWARD (hogging)
    // With +v=downward FEM convention: upward deflection = negative v → negate κ_T
    // Equivalent load vector per element: EI·κ_T·[0, +1, 0, -1]
    fLoads.forEach(l => {
      if (l.tipo !== 'temp') return;
      const xa_t  = Math.max(0, +l.xa  || 0);
      const xb_t  = Math.min(L, +l.xb  || L);
      const alpha = Math.abs(+l.alpha   || 12e-6);
      const dT    = (+l.T_inf || 0) - (+l.T_sup || 0);  // ΔT = T_bottom − T_top (sign: top hotter → dT < 0 → upward)
      if (Math.abs(dT) < 1e-14) return;
      for (let e = 0; e < nEl; e++) {
        const xm = xmE(e);
        if (xm < xa_t - 1e-9 || xm > xb_t + 1e-9) continue;
        const h = fGetH_at(xm);
        if (h <= 0) continue;
        const kappa_T = alpha * dT / h;
        F[2*e+1]       -= EIe[e] * kappa_T;  // left node moment
        F[2*(e+1)+1]   += EIe[e] * kappa_T;  // right node moment
      }
    });

    // Apply boundary conditions
    // Supported DOF sets per BC type:
    // SS: v(0)=0, v(L)=0
    // FF: v(0)=0,θ(0)=0, v(L)=0,θ(L)=0
    // FC: v(0)=0,θ(0)=0  (cantilever, free at B)
    // SF: v(0)=0, v(L)=0,θ(L)=0
    // SC: v(0)=0  (free at B — same as simply supported at A only, but unusual; treat as SS on left, free right)
    // CF: v(L)=0,θ(L)=0  (cantilever from right)

    // Construir prescribedBCs (DOFs rígidos con valor prescrito) y resortes desde fSupports
    const rawPrescribed = []; // { dof, val } — DOF rígido con desplazamiento prescrito (0 = sin asentamiento)
    const rawSprings = []; // [{dof, k_SI}]
    fSupports.forEach(sup => {
      const ni = nodeAt(Math.max(0, Math.min(L, +sup.x || 0)));
      // Resorte: su base puede estar corrida δ (asentamiento, tensor acortado, holgura ya cerrada):
      // la fuerza del resorte es k·(δ − v).
      if (sup.restrictV && !_fSlack.has(sup.id)) {
        if (sup.kV != null) rawSprings.push({ dof: 2*ni,   k: sup.kV,     d0: fSupD0(sup), sid: sup.id });  // SI (N/m); con holgura o tensor
        else                rawPrescribed.push({ dof: 2*ni,     val: +(sup.deltaV     || 0) });
      }
      if (sup.restrictTheta) {
        if (sup.kTheta != null) rawSprings.push({ dof: 2*ni+1, k: sup.kTheta, d0: +(sup.deltaTheta || 0) });  // SI (N·m/rad)
        else                    rawPrescribed.push({ dof: 2*ni+1, val: +(sup.deltaTheta || 0) });
      }
    });
    // Deduplicate (same DOF twice → keep last)
    const _bcMap = new Map();
    rawPrescribed.forEach(p => _bcMap.set(p.dof, p.val));
    const prescribedBCs = [..._bcMap.entries()].map(([dof, val]) => ({ dof, val }));
    const fixedDofs = prescribedBCs.map(p => p.dof).sort((a, b) => a - b);
    if (!fixedDofs.length && !rawSprings.length) {
      _err('Los apoyos no restringen ningún DOF. Activá al menos una restricción.');
      return null;
    }

    // Añadir rigidez de resortes a la diagonal (banded diagonal = index bw)
    rawSprings.forEach(({ dof, k, d0 }) => { KB[dof][bw] += k; F[dof] += k * (d0 || 0); });

    // BC application on a copy of the banded matrix
    const KBf = KB.map(r => new Float64Array(r));
    const Ff  = new Float64Array(F);
    prescribedBCs.forEach(({ dof, val }) => {
      const jMin = Math.max(0, dof - bw), jMax = Math.min(nDof - 1, dof + bw);
      if (Math.abs(val) > 1e-15) {
        for (let j = jMin; j <= jMax; j++) {
          if (j !== dof) Ff[j] -= KBf[j][bw + dof - j] * val;
        }
      }
      for (let k = 0; k <= bw2; k++) KBf[dof][k] = 0;
      for (let j = jMin; j <= jMax; j++) KBf[j][bw + dof - j] = 0;
      KBf[dof][bw] = 1;
      Ff[dof] = val;
    });

    const u_vec = bandedSolve(bw, KBf, Ff);
    if (!u_vec) {
      if (fixedDofs.length < 2 && rawSprings.length === 0)
        _err('Estructura inestable: la viga necesita al menos 2 restricciones rígidas para eliminar los modos de cuerpo rígido (traslación y rotación).');
      else if (fixedDofs.length === 0 && rawSprings.length > 0)
        _err('Estructura apoyada solo en resortes: la rigidez combinada es insuficiente. Aumentá las constantes de resorte o agregá un apoyo rígido.');
      else
        _err('Estructura inestable o mal condicionada. Verificá que los apoyos estén dentro de la viga y no haya segmentos superpuestos.');
      return null;
    }

    // Post-solve sanity check: catch near-singular (extreme or NaN displacements)
    const maxDefl = u_vec.reduce((m, v, i) => i%2===0 ? Math.max(m, Math.abs(v)) : m, 0);
    if (!isFinite(maxDefl) || maxDefl > 1e5) {
      _err('Resultado inválido: deflexión extrema detectada (posible mecanismo). Verificá que la viga tenga restricciones suficientes en ambos extremos.');
      return null;
    }

    // ── RESULT RECOVERY via Hermite shape functions ─────────────
    // DOF vector: u = [v0,θ0, v1,θ1, ..., vN,θN]
    // Hermite shape functions (ξ = x/le ∈ [0,1]):
    //   N1(ξ) =  1 - 3ξ² + 2ξ³       dN1/dξ = (-6ξ + 6ξ²)/le    d²N1/dξ² = (-6 + 12ξ)/le²
    //   N2(ξ) =  le·ξ(1-ξ)²           dN2/dξ = (1-4ξ+3ξ²)        d²N2/dξ² = (-4+6ξ)/le
    //   N3(ξ) =  3ξ² - 2ξ³            dN3/dξ = (6ξ - 6ξ²)/le     d²N3/dξ² = (6 - 12ξ)/le²
    //   N4(ξ) =  le·ξ²(ξ-1)           dN4/dξ = (2ξ-3ξ²+1-1)... = le·ξ(2ξ-1) → (-2+6ξ)/le ... 
    //
    // Exact formulas:
    //   v(ξ)  = N1·vi + N2·θi·le + N3·vj + N4·θj·le    [but N2,N4 absorb le already]
    //   θ(ξ)  = dv/dx = (1/le)·dv/dξ
    //   M(ξ)  = EI·d²v/dx² = (EI/le²)·d²v/dξ²
    //   V     = dM/dx = (EI/le³)·d³v/dξ³  (constant per element for linear shape)
    //
    // d²v/dξ² = (-6+12ξ)·vi + (-4+6ξ)·le·θi + (6-12ξ)·vj + (-2+6ξ)·le·θj
    //
    // V = constant within element (Euler-Bernoulli):
    // d³v/dξ³ = 12·vi + 6·le·θi - 12·vj + 6·le·θj  (coeff of ξ⁰)
    //   → but standard derivation: dV/dx = -q(x), V constant only if q=0
    //   For FEM with consistent load vector the element shear is recovered as:
    //   V_left  = -(EI/le³)·[12·vi + 6·le·θi - 12·vj + 6·le·θj]  (reaction at left node, sign depends on convention)
    //
    // SIGN CONVENTION used here:
    //   +v  = downward (positive load is downward)
    //   +M  = sagging (bottom fiber in tension) — standard structural sign
    //   +V  = beam-left upward / beam-right downward

    // Extract nodal displacements
    const v_nodes  = new Float64Array(nEl+1);  // deflection at nodes (m), positive down
    const th_nodes = new Float64Array(nEl+1);  // rotation at nodes (rad), positive CCW

    for (let i=0;i<=nEl;i++) {
      v_nodes[i]  = u_vec[2*i];
      th_nodes[i] = u_vec[2*i+1];
    }

    // Reactions: R_i = sum_j(K[i][j]*u[j]) - F[i] — use original banded KB
    const reactions = {};
    fixedDofs.forEach(i=>{
      let r = 0;
      const jMin = Math.max(0, i - bw), jMax = Math.min(nDof - 1, i + bw);
      for (let j = jMin; j <= jMax; j++) r += KB[i][bw + j - i] * u_vec[j];
      reactions[i] = r - F[i];
    });
    // Spring reactions: the spring opposes displacement → R = -k * u
    // (sign convention: +v = upward; downward deflection u < 0 → spring pushes up → R > 0)
    // Varios resortes en un mismo nudo (p. ej. tensor y resorte en el mismo x) se suman; supR guarda la de cada apoyo
    const supR = {}, _sprDofs = new Set(), _fixSet = new Set(fixedDofs);
    rawSprings.forEach(({ dof, k, d0, sid }) => {
      const R = k * ((d0 || 0) - u_vec[dof]);
      if (sid != null && dof % 2 === 0) supR[sid] = R;
      if (_fixSet.has(dof)) { reactions[dof] = R; return; }   // (caso raro: rígido y resorte en el mismo DOF, como antes)
      reactions[dof] = (_sprDofs.has(dof) ? reactions[dof] : 0) + R; _sprDofs.add(dof);
    });

    // ── SHEAR FORCE: equilibrio estático (sin oscilaciones FEM) ──
    // Convenio: +V = fuerza hacia arriba en cara izquierda del corte (convenio estándar).
    // Convenio FEM: +v = arriba, carga hacia abajo = negativa, reacción hacia arriba = positiva.
    const nodeNetV = new Float64Array(nEl + 1);
    fixedDofs.forEach(dof => {
      if (dof % 2 === 0) nodeNetV[dof / 2] += reactions[dof] || 0;
    });
    // Include spring vertical reactions in shear equilibrium
    _sprDofs.forEach(dof => {
      if (dof % 2 === 0) nodeNetV[dof / 2] += reactions[dof] || 0;
    });
    fLoads.forEach(l => {
      if (l.tipo === 'pun') {
        nodeNetV[nodeAt(Math.max(0, Math.min(L, +l.x || 0)))] += (+l.val || 0);  // already SI (N)
      }
    });
    // V justo antes (V_left) y justo después (V_right) de cada nodo
    // Integración de izquierda a derecha: V_right[i] = V_left[i] + (fuerzas ↑ en nodo i)
    // qVis[e] < 0 para carga distribuida hacia abajo → V decrece de izq a der ✓
    const V_left  = new Float64Array(nEl + 1);
    const V_right = new Float64Array(nEl + 1);
    V_right[0] = nodeNetV[0];
    for (let e = 0; e < nEl; e++) {
      V_left[e+1]  = V_right[e] + fIntQ(xN[e], xN[e+1], L);
      V_right[e+1] = V_left[e+1] + nodeNetV[e+1];
    }
    // Datos para el gráfico: un punto por nodo + puntos extra en discontinuidades
    const xs_v   = [];
    const V_data = [];
    xs_v.push((0).toFixed(5)); V_data.push(fForceFromSI(V_right[0]));
    for (let i = 1; i <= nEl; i++) {
      // dentro de un elemento con carga variable, V(x) = V(x_e⁺) + ∫q es curva: puntos intermedios exactos
      { const xa = xN[i-1], xb = xN[i], ns = _fChartSub(xa, xb, true, nEl, L);
        for (let k = 1; k <= ns; k++) { const xx = xa + (xb - xa) * k / (ns + 1); xs_v.push(xx.toFixed(6)); V_data.push(fForceFromSI(V_right[i-1] + fIntQ(xa, xx, L))); } }
      const x = xN[i].toFixed(6);
      xs_v.push(x); V_data.push(fForceFromSI(V_left[i]));
      // Agregar salto en nodos intermedios (no en el último nodo — no hay viga más allá de x=L)
      if (i < nEl && Math.abs(V_right[i] - V_left[i]) > 1e-4) {
        xs_v.push(x); V_data.push(fForceFromSI(V_right[i]));
      }
    }
    const V_nodes = V_left;

    // ── MOMENTO FLECTOR: equilibrio estático (exacto, con saltos) ──
    // Dentro de cada elemento: M(x) = M(x_e⁺) + V(x_e⁺)·(x − x_e) + ∫(x − u)·q(u) du.
    // En cada nudo, un par aplicado o una reacción de momento (empotramiento o resorte rotacional)
    // produce un salto ΔM = −M_nudo (antihorario +). Así M no arrastra el error q·lₑ²/12 de la
    // curvatura de Hermite, los saltos no se promedian, y con gradiente térmico no hace falta
    // corrección: el equilibrio da directamente el momento real (el que produce tensiones).
    const nodeNetM = new Float64Array(nEl + 1);
    fixedDofs.forEach(dof => { if (dof % 2 === 1) nodeNetM[(dof - 1) / 2] += reactions[dof] || 0; });
    _sprDofs.forEach(dof => { if (dof % 2 === 1) nodeNetM[(dof - 1) / 2] += reactions[dof] || 0; });
    fLoads.forEach(l => { if (l.tipo === 'mom') nodeNetM[nodeAt(Math.max(0, Math.min(L, +l.x || 0)))] += (+l.val || 0); });
    const M_L = new Float64Array(nEl + 1), M_R = new Float64Array(nEl + 1);
    const M_ext = [];   // máximos/mínimos locales dentro de un elemento (donde V = 0)
    const Vscale = Math.max(...Array.from(V_right).map(Math.abs), ...Array.from(V_left).map(Math.abs), 1e-30);
    M_R[0] = -nodeNetM[0];
    for (let e = 0; e < nEl; e++) {
      const xa = xN[e], xb = xN[e+1];
      M_L[e+1] = M_R[e] + V_right[e]*(xb - xa) + fIntQ(xa, xb, L, u => xb - u);
      M_R[e+1] = M_L[e+1] - nodeNetM[e+1];
      const Va = V_right[e], Vb = V_left[e+1];
      if (Va*Vb < 0 && Math.abs(Va) > 1e-9*Vscale && Math.abs(Vb) > 1e-9*Vscale) {
        let lo = xa, hi = xb;
        for (let it = 0; it < 60; it++) {
          const mid = 0.5*(lo + hi), Vm = Va + fIntQ(xa, mid, L);
          if (Vm*Va > 0) lo = mid; else hi = mid;
        }
        const xr = 0.5*(lo + hi);
        M_ext.push({ x: xr, M: M_R[e] + Va*(xr - xa) + fIntQ(xa, xr, L, u => xr - u), e });
      }
    }
    return { bw, bw2, KB, F, qVis, rawPrescribed, rawSprings, prescribedBCs, fixedDofs, u_vec, v_nodes, th_nodes, reactions, supR, nodeNetV, V_left, V_right, xs_v, V_data, V_nodes, nodeNetM, M_L, M_R, M_ext, Vscale };
  };
  // ── apoyos unilaterales (cable que solo tira, puntal apoyado, resorte con holgura): se sacan los que
  // quedarían con la reacción del signo prohibido y se vuelven a poner los que la viga alcanza; se repite
  const _uni = fSupports.filter(sp => fSupSign(sp) !== 0);
  const _cNode = sp => nodeAt(Math.max(0, Math.min(L, +sp.x || 0)));
  const _cR = (sp, Pp) => sp.kV * (fSupD0(sp) - Pp.u_vec[2 * _cNode(sp)]);
  const _cStep = Pp => {
    let ch = false;
    _uni.forEach(sp => {
      const r = fSupSign(sp) * _cR(sp, Pp), tol = sp.kV * 1e-12 * (Math.abs(fSupD0(sp)) + Math.abs(Pp.u_vec[2 * _cNode(sp)]) + 1e-6);
      if (!_fSlack.has(sp.id) && r < -tol) { _fSlack.add(sp.id); ch = true; }
      else if (_fSlack.has(sp.id) && r > tol) { _fSlack.delete(sp.id); ch = true; }
    });
    return ch;
  };
  const _slackFail = () => {
    if (_fSlack.size) { const nm = fSupportNames(); _err(`Con ${[..._fSlack].map(i => nm.get(i)).join(', ')} sin trabajar (cable flojo u holgura abierta) la viga queda sin apoyo suficiente: es un mecanismo. Revisá el tornillo, la holgura o las cargas.`); }
  };
  let P = _femPass(); if (!P) { _slackFail(); return; }
  const _R0 = new Map(_uni.map(sp => [sp.id, _cR(sp, P)]));   // con todos puestos (para el aviso)
  let cIter = 0;
  while (_uni.length && _cStep(P)) { if (++cIter > 40) break; P = _femPass(); if (!P) { _slackFail(); return; } }
  // ── E_t ≠ E_c: EI de cada elemento según el signo (y, con N, el valor) de M; se itera hasta que no cambia ──
  let bimIter = 0, bimConv = true;
  if (fSegs.some(BM.on)) {
    bimConv = false;
    for (bimIter = 1; bimIter <= 60; bimIter++) {
      let dmax = 0;
      for (let e = 0; e < nEl; e++) {
        const xa = xN[e], xb = xN[e + 1], sg = fSegs.find(q => (xa + xb) / 2 >= q.xa - 1e-9 && (xa + xb) / 2 <= q.xb + 1e-9) || fSegs[fSegs.length - 1];
        if (!BM.on(sg)) continue;
        // EI equivalente (energía): ∫M² dx / ∫M·κ(N, M) dx sobre el elemento (Gauss 5)
        let num = 0, den = 0;
        for (const [gp, gw] of _FGL5) {
          const x = xa + (xb - xa) * (gp + 1) / 2, M = P.M_R[e] + P.V_right[e] * (x - xa) + fIntQ(xa, x, L, u => x - u);
          num += gw * M * M; den += gw * M * BM.state(sg, N_elem_arr[e] || 0, M).k;
        }
        const ref = Math.max(Math.abs(P.M_R[e]), Math.abs(P.M_L[e + 1]));
        const EIn = den > 0 && num > 1e-24 * Math.max(1, ref * ref) ? num / den : BM.pure(sg, (P.M_R[e] + P.M_L[e + 1]) >= 0 ? 1 : -1).EI;
        dmax = Math.max(dmax, Math.abs(EIn - EIe[e]) / EIe[e]);
        EIe[e] = EIn;
      }
      P = _femPass(); if (!P) return;
      if (dmax < 1e-11) { bimConv = true; break; }
    }
  }
  while (_uni.length && _cStep(P)) { if (++cIter > 40) break; P = _femPass(); if (!P) { _slackFail(); return; } }
  const contact = _uni.map(sp => {
    const slack = _fSlack.has(sp.id), v = P.u_vec[2 * _cNode(sp)];
    return { id: sp.id, slack, spare: slack ? fSupSign(sp) * (v - fSupD0(sp)) : 0, R0: _R0.get(sp.id) || 0 };
  });
    const { bw, bw2, KB, F, qVis, rawPrescribed, rawSprings, prescribedBCs, fixedDofs, u_vec, v_nodes, th_nodes, reactions, supR, nodeNetV, V_left, V_right, xs_v, V_data, V_nodes, nodeNetM, M_L, M_R, M_ext, Vscale } = P;

  // Un valor por nudo (el lado de mayor |M|) para tablas, σ y exportación; los dos lados quedan en M_L / M_R
  const M_nodes = new Float64Array(nEl + 1);
  for (let i = 0; i <= nEl; i++) {
    const a = i > 0 ? M_L[i] : M_R[i], b = i < nEl ? M_R[i] : M_L[i];
    M_nodes[i] = Math.abs(a) >= Math.abs(b) ? a : b;
  }
  const M_elem = new Float64Array(nEl);
  for (let e = 0; e < nEl; e++) M_elem[e] = 0.5*(M_R[e] + M_L[e+1]);
  // Serie para el gráfico: salto vertical en pares y reacciones de momento + extremos interiores
  const xs_m = [], M_data = [];
  xs_m.push(xN[0].toFixed(6)); M_data.push(fMomentFromSI(M_R[0]));
  for (let e = 0; e < nEl; e++) {
    // M exacto dentro del elemento (equilibrio): con carga repartida es curvo, así que se agregan puntos
    // intermedios; antes se unían los nodos con rectas y con pocos elementos el diagrama era un polígono
    const xa = xN[e], xb = xN[e+1], ns = _fChartSub(xa, xb, false, nEl, L), pts = M_ext.filter(p => p.e === e).map(p => [p.x, p.M]);
    for (let k = 1; k <= ns; k++) { const xx = xa + (xb - xa) * k / (ns + 1); pts.push([xx, M_R[e] + V_right[e]*(xx - xa) + fIntQ(xa, xx, L, u => xx - u)]); }
    pts.sort((p, q) => p[0] - q[0]).forEach(([xx, M]) => { xs_m.push(xx.toFixed(6)); M_data.push(fMomentFromSI(M)); });
    xs_m.push(xN[e+1].toFixed(6)); M_data.push(fMomentFromSI(M_L[e+1]));
    if (e + 1 < nEl && Math.abs(nodeNetM[e+1]) > 1e-9) { xs_m.push(xN[e+1].toFixed(6)); M_data.push(fMomentFromSI(M_R[e+1])); }
  }
  // |M| máx con su x (nudos, ambos lados, y extremos interiores)
  let MMaxVal = 0, xMMax = 0, MMaxElem = 0;
  const _mCand = (x, M, e) => { if (Math.abs(M) > Math.abs(MMaxVal)) { MMaxVal = M; xMMax = x; MMaxElem = e; } };
  for (let i = 0; i <= nEl; i++) {
    if (i < nEl) _mCand(xN[i], M_R[i], i);
    if (i > 0)   _mCand(xN[i], M_L[i], i - 1);
  }
  M_ext.forEach(p => _mCand(p.x, p.M, p.e));

  // ── ESFUERZO CORTANTE τ_max en cada elemento ────────────────
  const tau_max_elem = new Float64Array(nEl);
  for (let e = 0; e < nEl; e++) {
    // Usar el cortante de mayor magnitud en el elemento
    const V_max_abs_in_elem = Math.max(Math.abs(V_right[e]), Math.abs(V_left[e+1]));
    const xm = xmE(e);
    const s = fSegs.find(s => xm >= s.xa - 1e-9 && xm <= s.xb + 1e-9) || fSegs[fSegs.length - 1];
    const props = fSecProps(s);
    if (BM.on(s)) {              // E_t ≠ E_c: τ = V·Q*/(I*·b) en la sección transformada (base E_t), con el signo de M del elemento
      const sc = BM.scan(s, (M_R[e] + M_L[e + 1]) >= 0 ? 1 : -1);
      tau_max_elem[e] = sc.I > 0 ? V_max_abs_in_elem * sc.QoB_max / sc.I : 0;
    } else if (props.Ix > 0 && props.b_for_tau_max > 0) {
      tau_max_elem[e] = (V_max_abs_in_elem * props.Qmax) / (props.Ix * props.b_for_tau_max);
    } else {
      tau_max_elem[e] = 0;
    }
  }

  // Maxima
  const vMax  = Math.max(...Array.from(v_nodes).map(Math.abs));
  const thMax = Math.max(...Array.from(th_nodes).map(Math.abs));
  const MMax  = Math.abs(MMaxVal);
  const VMax  = Math.max(...Array.from(V_left).map(Math.abs), ...Array.from(V_right).map(Math.abs));

  // σ por capa (secciones compuestas): la muestra fRenderCompPanel desde el visor de sección,
  // en la x de la lectura (flexion-view.js), con las mismas M, N y propiedades que el visor.
  let sigmaMax = 0;

  // σ_max: scan all nodes — σ = N/A ± M·c/I at extreme fibers
  const sigma_crit_nodes = new Float64Array(nEl + 1);
  const _sigPts = [];
  for (let ni = 0; ni <= nEl; ni++) _sigPts.push({ ni, x: xN[ni], M: M_nodes[ni], e: Math.min(ni, nEl - 1) });
  M_ext.forEach(p => _sigPts.push({ ni: -1, x: p.x, M: p.M, e: p.e }));
  // Donde N salta (carga axial en un nudo) se evalúa también el lado izquierdo del nudo
  { const nRef = Math.max(1e-30, ...Array.from(N_elem_arr).map(Math.abs));
    for (let ni = 1; ni < nEl; ni++) if (Math.abs(N_elem_arr[ni - 1] - N_elem_arr[ni]) > 1e-9 * nRef) _sigPts.push({ ni: -1, x: xN[ni], M: M_L[ni], e: ni - 1, left: true }); }
  const _sigFib = [];   // por punto: σ en cada fibra extrema (para tracción y compresión por separado)
  for (const _sp of _sigPts) {
    const ni = _sp.ni;
    const xm = _sp.x;
    const s = fSegs.find(s => xm >= s.xa-1e-9 && xm <= s.xb+1e-9) || fSegs[fSegs.length-1];
    const M_ni = _sp.M;
    const e_ni = _sp.e;
    const N_ni = N_elem_arr[e_ni] || 0;
    const props_ni = fSecProps(s);
    let H_total_ni;
    if      (s.secType==='circ')                       H_total_ni = s.d||0.05;
    else if (s.secType==='rect')                       H_total_ni = s.h||0.10;
    else if (s.secType==='Isym')                       H_total_ni = 2*(s.tf||0.01)+(s.hw||0.10);
    else if (s.secType==='Tsec'||s.secType==='Tinv')   H_total_ni = (s.tf||0.01)+(s.hw||0.10);
    else if (s.secType==='composite' || s.secType==='drawn') H_total_ni = props_ni.H_tot||0.10;
    else                                               H_total_ni = s.h||0.10;
    const c_top_ni = H_total_ni - props_ni.yc;
    const c_bot_ni = props_ni.yc;
    let sig_top_ni, sig_bot_ni;
    if (BM.on(s)) {
      // E_t ≠ E_c: estado de la sección con N y M (el eje neutro se corre); σ es lineal a cada lado de ε = 0
      const st = BM.state(s, N_ni, M_ni);
      _sigFib.push({ x: xm, left: !!_sp.left, fibs: [{ s: st.top, f: 'fibra superior' }, { s: st.bot, f: 'fibra inferior' }] });
      sig_top_ni = st.top; sig_bot_ni = st.bot;
    } else if (s.secType === 'drawn' && props_ni.drawn) {
      // σ = n·(N/A* − M·(y − ȳ)/I*) en la fibra extrema de cada material (σ es lineal dentro de cada material)
      const a = props_ni.drawn, sN = a.A > 0 ? N_ni / a.A : 0;
      let bestAbs = 0, bestSig = 0;
      const fibs = a.fibers.map(fb => {
        const sig = fb.n * (sN - (a.I > 0 ? M_ni * (fb.y - a.ybar) / a.I : 0));
        if (Math.abs(sig) > bestAbs) { bestAbs = Math.abs(sig); bestSig = sig; }
        const m = fMats.find(q => q.id === fb.mat);
        return { s: sig, f: `${m ? m.name || 'M' + m.id : 'M' + fb.mat}, fibra ${fb.side === 'sup' ? 'superior' : 'inferior'}` };
      });
      _sigFib.push({ x: xm, left: !!_sp.left, fibs });
      sig_top_ni = bestSig; sig_bot_ni = 0;
    } else if (s.secType === 'composite' && props_ni.layers_contribution && props_ni.layers_contribution.length) {
      // Real σ = n_i·(σ_N_tr − M·(y−ȳ)/I_tr); scan all layer faces for maximum
      const I_tr = props_ni.Ix, yc_g = props_ni.yc_global;
      const sigma_N_tr = props_ni.A > 0 ? N_ni / props_ni.A : 0;
      const layers = s.layers || [];
      let bestAbs = 0, bestSig = 0;
      const fibs = [];
      props_ni.layers_contribution.forEach(({ n }, li) => {
        const lay = layers[li]; if (!lay) return;
        const dims = fLayerDims(lay), yc_l = lay.y_center || 0;
        [yc_l - dims.h/2, yc_l + dims.h/2].forEach((y, k) => {
          const sig = I_tr > 0 ? n*(sigma_N_tr - M_ni*(y - yc_g)/I_tr) : n*sigma_N_tr;
          fibs.push({ s: sig, f: `capa ${li + 1}, cara ${k ? 'superior' : 'inferior'}` });
          if (Math.abs(sig) > bestAbs) { bestAbs = Math.abs(sig); bestSig = sig; }
        });
      });
      _sigFib.push({ x: xm, left: !!_sp.left, fibs });
      sig_top_ni = bestSig; sig_bot_ni = 0;
    } else {
      const sigma_N_ni = props_ni.A > 0 ? N_ni / props_ni.A : 0;
      sig_top_ni = (props_ni.Ix > 0 ? -M_ni * c_top_ni / props_ni.Ix : 0) + sigma_N_ni;
      sig_bot_ni = (props_ni.Ix > 0 ?  M_ni * c_bot_ni / props_ni.Ix : 0) + sigma_N_ni;
      _sigFib.push({ x: xm, left: !!_sp.left, fibs: [{ s: sig_top_ni, f: 'fibra superior' }, { s: sig_bot_ni, f: 'fibra inferior' }] });
    }
    const localMax = Math.max(Math.abs(sig_top_ni), Math.abs(sig_bot_ni));
    if (localMax > sigmaMax) sigmaMax = localMax;
    // Store signed stress of the critical (highest |σ|) fiber
    if (ni >= 0) sigma_crit_nodes[ni] = Math.abs(sig_top_ni) >= Math.abs(sig_bot_ni) ? sig_top_ni : sig_bot_ni;
  }

  // σ máx de tracción y de compresión (solo para mostrar; no cambia ningún resultado):
  // por punto, la fibra más traccionada y la más comprimida, ordenado por x
  _sigFib.sort((a, b) => a.x - b.x || (b.left ? 1 : 0) - (a.left ? 1 : 0));   // en un salto, el lado izquierdo primero
  const sigExt = { xs: [], pos: [], posF: [], neg: [], negF: [] };
  _sigFib.forEach(p => {
    let P = { s: 0, f: '' }, Q = { s: 0, f: '' };
    p.fibs.forEach(fb => { if (fb.s > P.s) P = fb; if (fb.s < Q.s) Q = fb; });
    sigExt.xs.push(p.x); sigExt.pos.push(P.s); sigExt.posF.push(P.f); sigExt.neg.push(Q.s); sigExt.negF.push(Q.f);
  });

  // Display conversions — use nodal arrays for smooth diagrams
  const disp_v    = Array.from(v_nodes).map(v => fDeflFromSI(v));
  const disp_th   = Array.from(th_nodes).map(t => t*1000);         // rad → mrad
  const disp_M    = Array.from(M_nodes).map(v => fMomentFromSI(v));
  const disp_qVis = Array.from(qVis).map(v => fForceFromSI(v));
  const disp_tau_max_elem  = Array.from(tau_max_elem).map(v => fStressFromSI(v));
  const disp_sigma_crit    = Array.from(sigma_crit_nodes).map(v => fStressFromSI(v));
  const disp_N    = Array.from(N_elem_arr).map(v => fForceFromSI(v));

  const disp_sigMax = fStressFromSI(sigmaMax);
  const disp_tauMax = fStressFromSI(Math.max(...tau_max_elem));
  const NMax        = Math.max(...Array.from(N_elem_arr).map(Math.abs));

  // Store results
  const _data = { v_nodes, th_nodes, M_nodes, M_L, M_R, M_ext, V_nodes, M_elem, EIe, le, nEl, L, reactions, axialReactions, fixedDofs, rawSprings, N_elem_arr, V_right, V_left, sigma_crit_nodes, sigExt, tau_max_elem, xN: Float64Array.from(xN), xMMax, bimIter, bimConv, contact, supR };
  if (H) { _fSecCache = null; return _data; }
  fLastSolveData = _data;
  if (!bimConv) _err('Advertencia: con E de tracción distinto al de compresión el cálculo no terminó de converger (60 pasos). Revisá los resultados o probá con más elementos.');
  fSolvedSnap = fSnapState();
  fUpdateEstado();   // tensores flojos u holguras abiertas: aviso en el cartel de estado

  // Show results
  document.getElementById('fEmptyState').style.display = 'none';
  document.getElementById('flexResContent').style.display = '';

  // Metric cards
  const MMaxDisp = fMomentFromSI(MMax);
  const VMaxDisp = fForceFromSI(VMax);
  // All diagrams use nodal coordinates xs_n for smooth continuous curves
  const xs_n = xN.map(x => x.toFixed(6));
  const xs_e = Array.from({length:nEl},   (_,i)=>xmE(i).toFixed(6));

  const decM = MMaxDisp < 0.01 ? 6 : MMaxDisp < 1 ? 4 : 2;
  const decV = VMaxDisp < 0.01 ? 6 : VMaxDisp < 1 ? 4 : 2;
  const decTau = disp_tauMax < 0.01 ? 6 : disp_tauMax < 1 ? 4 : 3;
  const decSig = disp_sigMax < 0.01 ? 6 : disp_sigMax < 1 ? 4 : 3;

  const decN = NMax > 0 ? (fForceFromSI(NMax) < 0.01 ? 6 : fForceFromSI(NMax) < 1 ? 4 : 2) : 2;
  fChartPad = fPad();                 // margen derecho mayor con una axial en el extremo (esquema alineado)
  fMkChart('fcQ',    xs_e, disp_qVis, TH.c('teal'), fFpLLabel(),      false, 2, false, 0.35, true);
  fMkChart('fcV',    xs_n, disp_v,    TH.c('purple'), fDeflLabel(),     false, 4);
  fMkChart('fcTheta',xs_n, disp_th,   TH.c('green'), 'mrad',           false, 4);
  fMkChart('fcM',    xs_m, M_data,    TH.c('blue'), fMomentLabel(),   false, decM, true, 0);
  fMkChart('fcV2',   xs_v, V_data,    TH.c('red'), fForceLabel(),    false, decV, false, 0);
  fMkChart('fcTau',  xs_e, disp_tau_max_elem, TH.c('red'), fStressLabel(), false, decTau, false, 0.35, true);
  fMkChart('fcSig',  xs_n, disp_sigma_crit,  TH.c('red'), fStressLabel(), false, decSig, true);
  // DFN — N(x) per element (stepped, since N is piecewise constant)
  const fcNel = document.getElementById('fcN');
  if (fcNel) {
    if (NMax > 1e-6 || hasAxialLoads || hasRestrictU) {   // con la tarjeta visible se dibuja aunque N = 0 (antes quedaba en blanco)
      fMkChart('fcN', xs_e, disp_N, TH.c('blue'), fForceLabel(), true, decN, false, 0, true);
    } else if (fCharts['fcN']) { fCharts['fcN'].destroy(); delete fCharts['fcN']; }
    const fUlNel = document.getElementById('fUlN');
    if (fUlNel) fUlNel.textContent = fForceLabel();
    // Show/hide DFN card based on whether there are axial loads or restrictU supports
    fNAvail = hasAxialLoads || NMax > 1e-6;   // (también con N por temperatura)   // la tarjeta N(x) la muestra fApplyShow (con u = 0 y sin carga axial, N = 0: no aporta)
  }

  // Update unit labels in DOM
  document.getElementById('fUlQ').textContent = fFpLLabel();
  document.getElementById('fUlM').textContent = fMomentLabel();
  document.getElementById('fUlV').textContent = fForceLabel();
  document.getElementById('fUlTauV').textContent = fStressLabel();
  document.getElementById('fUlSig').textContent  = fStressLabel();

  // Resumen, tabla de máximos y verificación de equilibrio (flexion-view.js)
  fRenderSummary({ reactions, axialReactions, xN, nEl, L, xs_m, M_data, MMaxVal, xMMax, v_nodes, th_nodes,
                   V_left, V_right, sigma_crit_nodes, sigExt, tau_max_elem, N_elem_arr });
  fApplyShow();
  F_MALLA.afterSolve(fElemAt(xMMax));   // discretización (malla.js): elemento del |M| máx

  _fSecCache = null;   // release solve cache so interactive features recompute freely

  setTimeout(() => { drawBeamDiagram(); if (LECT.f) { LECT.f.x = xMMax; fReadX = null; lectRender('f'); } }, 60);

  // Recompute rasante if a cut was already set
  if (fRasYcut !== null) setTimeout(fComputeRasante, 80);
}
