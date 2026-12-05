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
};
_F_SEC_FIELDS.Tsec = _F_SEC_FIELDS.Tinv = _F_SEC_FIELDS.Isym;
function fValidate(L) {
  const fx = v => `${fSpanFromSI(v).toFixed(3)} ${fUnitSpan}`;
  for (let i = 0; i < fSegs.length; i++) {
    const s = fSegs[i], p = `Segmento ${i + 1}`, st = s.secType || 'rect';
    if (!_F_SEC_FIELDS[st]) return `${p}: tipo de sección desconocido ("${st}").`;
    const e = vFields(s, [['E', 'el módulo E', 'req'], ...(st === 'composite' ? [['E2', 'el módulo E del segundo material', 'pos']] : []), ..._F_SEC_FIELDS[st]], p);
    if (e) return e;
    if (st === 'circH' && isNum(s.t) && +s.t >= +s.d / 2) return `${p}: el espesor t debe ser menor que el radio exterior.`;
    if (st === 'rectH' && isNum(s.t) && 2 * +s.t >= Math.min(+s.b, +s.h)) return `${p}: el espesor t debe ser menor que la mitad del lado menor.`;
    if ((st === 'Isym' || st === 'Tsec' || st === 'Tinv') && +s.tw >= +s.bf) return `${p}: el alma (tw) no puede ser más ancha que el ala (bf).`;
  }
  for (let i = 0; i < fSupports.length; i++) {
    const sp = fSupports[i], p = `Apoyo ${i + 1}`;
    const e = vPoint(sp.x, L, p, fx) || vFields(sp, [['kV', 'la rigidez del resorte vertical', 'pos'], ['kTheta', 'la rigidez del resorte de giro', 'pos']], p)
           || vFinite(sp, ['deltaV', 'deltaTheta'], p);
    if (e) return e;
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

function fSolve() {
  fShowErr('');
  _fSecCache = new Map();   // activate per-solve cache; cleared after solve
  const L = fGetL(), nps = fGetN();

  if (!L||L<=0)          { fShowErr('Longitud inválida.'); return; }
  if (!fSegs.length)     { fShowErr('Define al menos un segmento.'); return; }
  if (!fLoads.length)    { fShowErr('Agrega al menos una carga.'); return; }
  if (!fSupports.length) { fShowErr('Agrega al menos un apoyo.'); return; }

  fNormalizeSegs();
  for (let i=0;i<fSegs.length;i++) {
    if (fSegs[i].xb<=fSegs[i].xa) { fShowErr(`Segmento ${i+1} con longitud inválida.`); return; }
  }

  { const vErr = fValidate(L); if (vErr) { fShowErr(vErr); return; } }

  // Validate section stiffness
  for (let i=0;i<fSegs.length;i++) {
    const EI = fGetEI2(fSegs[i]);
    if (!isFinite(EI) || EI <= 0) {
      fShowErr(`Segmento ${i+1}: rigidez EI inválida. Verifica el módulo E y las dimensiones de la sección.`);
      return;
    }
  }

  // Validate loads
  for (const l of fLoads) {
    if (l.tipo==='pol') {
      const v = evalExpr(l.expr, L/2, L);
      if (isNaN(v)) { fShowErr(`Expresión inválida: "${l.expr}"`); return; }
    }
  }
  const hasNonZeroLoad = fLoads.some(l => {
    if (l.tipo==='pun'||l.tipo==='dis') return Math.abs(+l.val||0) > 1e-14;
    if (l.tipo==='tri') return Math.abs(+l.va||0)>1e-14 || Math.abs(+l.vb||0)>1e-14;
    if (l.tipo==='mom') return Math.abs(+l.val||0) > 1e-14;
    if (l.tipo==='pol') return true;
    if (l.tipo==='temp') return Math.abs((+l.T_inf||0)-(+l.T_sup||0)) > 1e-14;
    return false;
  });
  if (!hasNonZeroLoad) { fShowErr('Todas las cargas tienen valor cero. Ingresa al menos una carga distinta de cero.'); return; }

  // Validate load positions (point loads and moments)
  for (const l of fLoads) {
    if (l.tipo==='pun'||l.tipo==='mom') {
      const xL = +l.x||0;
      if (xL < -1e-9 || xL > L+1e-9) {
        fShowErr(`Carga en x=${xL.toFixed(3)} m está fuera de la viga [0, ${L.toFixed(3)} m].`);
        return;
      }
    }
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

  // Banded stiffness matrix: Euler-Bernoulli 2 DOF/node → half-bandwidth bw=3
  // KB[i][bw + j - i] = K[i][j] for |j-i| <= bw
  const bw = 3, bw2 = 2 * bw;
  const KB = Array.from({length: nDof}, () => new Float64Array(bw2 + 1));
  const F  = new Float64Array(nDof);
  const EIe = new Float64Array(nEl);
  const qVis = new Float64Array(nEl);

  // Assemble stiffness into banded storage
  for (let e=0;e<nEl;e++) {
    const xm = xmE(e);
    const EI = fGetEI_at(xm);
    EIe[e] = EI;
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
    if (sup.restrictV) {
      if (sup.kV != null) rawSprings.push({ dof: 2*ni,   k: sup.kV,     d0: +(sup.deltaV     || 0) });  // SI (N/m)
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
    fShowErr('Los apoyos no restringen ningún DOF. Activa al menos una restricción.');
    return;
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
      fShowErr('Estructura inestable: la viga necesita al menos 2 restricciones rígidas para eliminar los modos de cuerpo rígido (traslación y rotación).');
    else if (fixedDofs.length === 0 && rawSprings.length > 0)
      fShowErr('Estructura apoyada solo en resortes: la rigidez combinada es insuficiente. Aumenta las constantes de resorte o agrega un apoyo rígido.');
    else
      fShowErr('Estructura inestable o mal condicionada. Verifica que los apoyos estén dentro de la viga y no haya segmentos superpuestos.');
    return;
  }

  // Post-solve sanity check: catch near-singular (extreme or NaN displacements)
  const maxDefl = u_vec.reduce((m, v, i) => i%2===0 ? Math.max(m, Math.abs(v)) : m, 0);
  if (!isFinite(maxDefl) || maxDefl > 1e5) {
    fShowErr('Resultado inválido: deflexión extrema detectada (posible mecanismo). Verifica que la viga tenga restricciones suficientes en ambos extremos.');
    return;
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
  rawSprings.forEach(({ dof, k, d0 }) => {
    reactions[dof] = k * ((d0 || 0) - u_vec[dof]);
  });

  // ── SHEAR FORCE: equilibrio estático (sin oscilaciones FEM) ──
  // Convenio: +V = fuerza hacia arriba en cara izquierda del corte (convenio estándar).
  // Convenio FEM: +v = arriba, carga hacia abajo = negativa, reacción hacia arriba = positiva.
  const nodeNetV = new Float64Array(nEl + 1);
  fixedDofs.forEach(dof => {
    if (dof % 2 === 0) nodeNetV[dof / 2] += reactions[dof] || 0;
  });
  // Include spring vertical reactions in shear equilibrium
  rawSprings.forEach(({ dof }) => {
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
  rawSprings.forEach(({ dof }) => { if (dof % 2 === 1) nodeNetM[(dof - 1) / 2] += reactions[dof] || 0; });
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
    M_ext.filter(p => p.e === e).forEach(p => { xs_m.push(p.x.toFixed(6)); M_data.push(fMomentFromSI(p.M)); });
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
    if (props.Ix > 0 && props.b_for_tau_max > 0) {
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

  // Pre-declare axial results (populated by axial solver below, before first use)
  let N_elem_arr = new Float64Array(nEl);
  let axialReactions = {};
  const hasAxialLoads = fLoads.some(l => l.tipo === 'axial');
  const hasRestrictU  = fSupports.some(s => s.restrictU);

  if (hasAxialLoads && !hasRestrictU) {
    fShowErr('Sistema axial inestable: activa "↔ u=0" en al menos un apoyo para equilibrar las cargas axiales.');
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
        N_elem_arr[e] = EA_e[e] * (u_axial[e+1] - u_axial[e]) / leA[e];
      }
      fixedAxSet.forEach(ni => {
        let r = 0;
        const jMin = Math.max(0, ni - bwAx), jMax = Math.min(nEl, ni + bwAx);
        for (let j = jMin; j <= jMax; j++) r += KB_ax[ni][1 + j - ni] * u_axial[j];
        axialReactions[ni] = r - F_ax[ni];
      });
    }
  }

  // Flexión compuesta: σ = N/A ± M·c/I
  // Composite per-layer table shown at the M_max node (pedagogical)
  let sigmaMax = 0;
  {
    const xm = xMMax;
    const s=fSegs.find(s=>xm>=s.xa-1e-9&&xm<=s.xb+1e-9)||fSegs[fSegs.length-1];
    const M_max = MMaxVal;
    if (s.secType === 'composite') {
      const cp = fCompositeSecProps(s);
      const I_tr = cp.Ix, yc_global = cp.yc_global;
      const layerColors = [TH.c('blue'),TH.c('acc'),TH.c('teal'),TH.c('orange'),TH.c('purple'),TH.c('red')];
      if (I_tr > 0 && s.layers && s.layers.length) {
        const N_s = N_elem_arr[MMaxElem] || 0;  // N at M_max location from axial solver
        // A_tr = Σ n_i · A_i (transformed area for axial)
        const A_tr = s.layers.reduce((sum, lay, li) => {
          const n = cp.layers_contribution[li].n;
          return sum + n * fLayerDims(lay).A;
        }, 0);
        const sigma_N_tr = A_tr > 0 ? N_s / A_tr : 0;  // axial stress in transformed section
        const rowsHTML = (s.layers || []).map((lay, li) => {
          const ld   = cp.layers_contribution[li];
          const n    = ld.n;
          const dims = fLayerDims(lay);
          const yc_lay = lay.y_center || 0;
          const y_b  = yc_lay - dims.h / 2;
          const y_t  = yc_lay + dims.h / 2;
          // σ_i = n · (N/A_tr + M·(y−ȳ)/I_tr)
          const sb   = fStressFromSI(n * (sigma_N_tr - M_max * (y_b - yc_global) / I_tr));
          const st   = fStressFromSI(n * (sigma_N_tr - M_max * (y_t - yc_global) / I_tr));
          const col  = layerColors[li % layerColors.length];
          const typeLbl = {rect:'Rect',circ:'Circ',Isym:'I',Tsec:'T↑',Tinv:'T↓'}[lay.type]||lay.type;
          return `<div class="ir">
            <span class="ik" style="color:${col}">Capa ${li+1} · ${typeLbl} &nbsp;E=${(lay.E/1e9).toFixed(2)}GPa &nbsp;n=${n.toFixed(3)}</span>
            <span class="iv"></span>
          </div>
          <div class="ir" style="padding-left:14px">
            <span class="ik" style="font-size:9px">σ fibra inf. (y=${(y_b*100).toFixed(1)}cm)</span>
            <span class="iv" style="font-size:9px">${sb.toFixed(3)} ${fStressLabel()}</span>
          </div>
          <div class="ir" style="padding-left:14px">
            <span class="ik" style="font-size:9px">σ fibra sup. (y=${(y_t*100).toFixed(1)}cm)</span>
            <span class="iv" style="font-size:9px">${st.toFixed(3)} ${fStressLabel()}</span>
          </div>`;
        }).join('');
        const nLabel = N_s !== 0 ? ` &nbsp;·&nbsp; N=${fForceFromSI(N_s).toFixed(2)} ${fForceLabel()}` : '';
        document.getElementById('fCompPanel').style.display = '';
        document.getElementById('fCompPanel').innerHTML =
          `<div class="bgrid"><div class="ic" style="grid-column:1/-1">
             <p class="it">σ por capa &nbsp;·&nbsp; M en x=${xMMax.toFixed(3)} m = ${fMomentFromSI(M_max).toFixed(3)} ${fMomentLabel()} &nbsp;·&nbsp; Ȳ = ${(cp.yc*100).toFixed(2)} cm (filo inf.)${nLabel}</p>
             ${rowsHTML}
           </div></div>`;
      }
    } else {
      document.getElementById('fCompPanel').style.display = 'none';
    }
  }

  // σ_max: scan all nodes — σ = N/A ± M·c/I at extreme fibers
  const sigma_crit_nodes = new Float64Array(nEl + 1);
  const _sigPts = [];
  for (let ni = 0; ni <= nEl; ni++) _sigPts.push({ ni, x: xN[ni], M: M_nodes[ni], e: Math.min(ni, nEl - 1) });
  M_ext.forEach(p => _sigPts.push({ ni: -1, x: p.x, M: p.M, e: p.e }));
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
    else if (s.secType==='composite')                  H_total_ni = props_ni.H_tot||0.10;
    else                                               H_total_ni = s.h||0.10;
    const c_top_ni = H_total_ni - props_ni.yc;
    const c_bot_ni = props_ni.yc;
    let sig_top_ni, sig_bot_ni;
    if (s.secType === 'composite' && props_ni.layers_contribution && props_ni.layers_contribution.length) {
      // Real σ = n_i·(σ_N_tr − M·(y−ȳ)/I_tr); scan all layer faces for maximum
      const I_tr = props_ni.Ix, yc_g = props_ni.yc_global;
      const sigma_N_tr = props_ni.A > 0 ? N_ni / props_ni.A : 0;
      const layers = s.layers || [];
      let bestAbs = 0, bestSig = 0;
      props_ni.layers_contribution.forEach(({ n }, li) => {
        const lay = layers[li]; if (!lay) return;
        const dims = fLayerDims(lay), yc_l = lay.y_center || 0;
        [yc_l - dims.h/2, yc_l + dims.h/2].forEach(y => {
          const sig = I_tr > 0 ? n*(sigma_N_tr - M_ni*(y - yc_g)/I_tr) : n*sigma_N_tr;
          if (Math.abs(sig) > bestAbs) { bestAbs = Math.abs(sig); bestSig = sig; }
        });
      });
      sig_top_ni = bestSig; sig_bot_ni = 0;
    } else {
      const sigma_N_ni = props_ni.A > 0 ? N_ni / props_ni.A : 0;
      sig_top_ni = (props_ni.Ix > 0 ? -M_ni * c_top_ni / props_ni.Ix : 0) + sigma_N_ni;
      sig_bot_ni = (props_ni.Ix > 0 ?  M_ni * c_bot_ni / props_ni.Ix : 0) + sigma_N_ni;
    }
    const localMax = Math.max(Math.abs(sig_top_ni), Math.abs(sig_bot_ni));
    if (localMax > sigmaMax) sigmaMax = localMax;
    // Store signed stress of the critical (highest |σ|) fiber
    if (ni >= 0) sigma_crit_nodes[ni] = Math.abs(sig_top_ni) >= Math.abs(sig_bot_ni) ? sig_top_ni : sig_bot_ni;
  }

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
  fLastSolveData = { v_nodes, th_nodes, M_nodes, M_L, M_R, M_ext, V_nodes, M_elem, EIe, le, nEl, L, reactions, fixedDofs, rawSprings, N_elem_arr, V_right, V_left, sigma_crit_nodes, tau_max_elem, xN: Float64Array.from(xN) };

  // Show results
  document.getElementById('fEmptyState').style.display = 'none';
  document.getElementById('flexResContent').style.display = '';

  // Metric cards
  const MMaxDisp = fMomentFromSI(MMax);
  const VMaxDisp = fForceFromSI(VMax);
  document.getElementById('fMrow').innerHTML = [
    {l:'<span class="sym">v</span> máx',   v:fDeflFmt(vMax),            u:fDeflLabel(),    h:false},
    {l:'<span class="sym">θ</span> máx',   v:(thMax*1000).toFixed(4),   u:'mrad',          h:false},
    {l:'M máx',   v:MMaxDisp.toFixed(3),        u:fMomentLabel(),  h:false},
    {l:'V máx',   v:VMaxDisp.toFixed(3),        u:fForceLabel(),   h:false},
    {l:'<span class="sym">σ<sub>f</sub></span> máx', v:disp_sigMax.toFixed(3),     u:fStressLabel(),  h:true },
    {l:'<span class="sym">τ<sub>v</sub></span> máx', v:disp_tauMax.toFixed(3),     u:fStressLabel(),  h:true },
  ].map(m=>`<div class="met${m.h?' hi':''}"><p class="ml">${m.l}</p><p class="mv${m.h?' hi':''}">${m.v}<span class="mu"> ${m.u}</span></p></div>`).join('');

  // All diagrams use nodal coordinates xs_n for smooth continuous curves
  const xs_n = xN.map(x => x.toFixed(6));
  const xs_e = Array.from({length:nEl},   (_,i)=>xmE(i).toFixed(6));

  const decM = MMaxDisp < 0.01 ? 6 : MMaxDisp < 1 ? 4 : 2;
  const decV = VMaxDisp < 0.01 ? 6 : VMaxDisp < 1 ? 4 : 2;
  const decTau = disp_tauMax < 0.01 ? 6 : disp_tauMax < 1 ? 4 : 3;
  const decSig = disp_sigMax < 0.01 ? 6 : disp_sigMax < 1 ? 4 : 3;

  const decN = NMax > 0 ? (fForceFromSI(NMax) < 0.01 ? 6 : fForceFromSI(NMax) < 1 ? 4 : 2) : 2;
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
    const fNCard = document.getElementById('fNCard');
    if (fNCard) fNCard.style.display = (hasAxialLoads || hasRestrictU) ? '' : 'none';
  }

  // Update unit labels in DOM
  document.getElementById('fUlQ').textContent = fFpLLabel();
  document.getElementById('fUlM').textContent = fMomentLabel();
  document.getElementById('fUlV').textContent = fForceLabel();
  document.getElementById('fUlTauV').textContent = fStressLabel();
  document.getElementById('fUlSig').textContent  = fStressLabel();

  // Reactions panel
  let rHTML = '';
  // Axial reactions (Rx) first
  Object.entries(axialReactions).forEach(([ni, R_SI]) => {
    const xPos = xN[parseInt(ni)].toFixed(4);
    rHTML += `<div class="ir"><span class="ik" style="color:var(--purple)">R_x(x=${xPos})</span><span class="iv">${fForceFromSI(R_SI).toFixed(3)} ${fForceLabel()}</span></div>`;
  });
  fixedDofs.forEach(dof => {
    const node = Math.floor(dof/2);
    const isRot = dof%2===1;
    const xPos = xN[node].toFixed(4);
    const R_SI = reactions[dof] || 0;
    if (!isRot) {
      rHTML += `<div class="ir"><span class="ik">R_y(x=${xPos})</span><span class="iv">${fForceFromSI(R_SI).toFixed(3)} ${fForceLabel()}</span></div>`;
    } else {
      rHTML += `<div class="ir"><span class="ik">M_r(x=${xPos})</span><span class="iv">${fMomentFromSI(R_SI).toFixed(3)} ${fMomentLabel()}</span></div>`;
    }
  });
  // Spring reactions
  rawSprings.forEach(({ dof }) => {
    const node = Math.floor(dof/2);
    const isRot = dof%2===1;
    const xPos = xN[node].toFixed(4);
    const R_SI = reactions[dof] || 0;
    if (!isRot) {
      rHTML += `<div class="ir"><span class="ik" style="color:var(--orange)">R_y⌇(x=${xPos})</span><span class="iv">${fForceFromSI(R_SI).toFixed(3)} ${fForceLabel()}</span></div>`;
    } else {
      rHTML += `<div class="ir"><span class="ik" style="color:var(--orange)">M_r⌇(x=${xPos})</span><span class="iv">${fMomentFromSI(R_SI).toFixed(3)} ${fMomentLabel()}</span></div>`;
    }
  });
  document.getElementById('fTReact').innerHTML = rHTML || '<div class="ir"><span class="ik">Sin reacciones</span></div>';

  // Equilibrium check (loads already in SI)
  const totalQ = Array.from(fLoads).reduce((s,l) => {
    if(l.tipo==='pun') return s + (+l.val||0);
    if(l.tipo==='dis') return s + (+l.val||0)*(l.xb-l.xa);
    if(l.tipo==='tri') return s + ((+l.va||0)+(+l.vb||0))/2*(l.xb-l.xa);
    if(l.tipo==='pol') {
      // Integrate q(x) numerically over [xa, xb] with 20-point midpoint rule
      const nI=20, xa_p=+l.xa||0, xb_p=+l.xb||L, dx=(xb_p-xa_p)/nI;
      let sum=0;
      for(let k=0;k<nI;k++){
        const xk=xa_p+(k+0.5)*dx;
        const v=evalExpr(l.expr,xk,L);
        if(!isNaN(v)) sum+=fForceToSI(v)*dx;
      }
      return s + sum;
    }
    return s;
  }, 0);
  const totalR_SI = [
    ...fixedDofs.filter(d=>d%2===0),
    ...rawSprings.filter(sp=>sp.dof%2===0).map(sp=>sp.dof)
  ].reduce((s,d)=>s+(reactions[d]||0),0);
  const hasTransverseLoad = Math.abs(totalQ) > 1e-10;
  if (!hasTransverseLoad) {
    // Solo momentos o gradiente térmico: ΣFy no aplica (no hay fuerzas transversales)
    document.getElementById('fTEq').innerHTML = `
      <div class="ir"><span class="ik">Carga transversal</span><span class="iv">0 ${fForceLabel()}</span></div>
      <div class="ir"><span class="ik">Equilibrio ΣFy</span><span class="iv ok">N/A — carga es momento/térmica</span></div>`;
  } else {
    const eqErr = Math.abs(totalQ+totalR_SI)/(Math.abs(totalQ)+Math.abs(totalR_SI)+1e-10);
    document.getElementById('fTEq').innerHTML = `
      <div class="ir"><span class="ik">Carga total</span><span class="iv">${fForceFromSI(totalQ).toFixed(3)} ${fForceLabel()}</span></div>
      <div class="ir"><span class="ik">Reac. total</span><span class="iv">${fForceFromSI(totalR_SI).toFixed(3)} ${fForceLabel()}</span></div>
      <div class="ir"><span class="ik">Error</span><span class="iv ${eqErr<0.01?'ok':'warn'}">${(eqErr*100).toFixed(3)}%</span></div>`;
    if (eqErr > 0.05) fShowErr(`Advertencia: error de equilibrio = ${(eqErr*100).toFixed(1)}%. Verifica los apoyos y el modelo (esto no impide ver los resultados, pero puede indicar un modelo incorrecto).`);
  }

  const vMaxIdx  = Array.from(v_nodes).reduce((mi,v,i,a)=>Math.abs(v)>Math.abs(a[mi])?i:mi,0);
  document.getElementById('fTMax').innerHTML = `
    <div class="ir"><span class="ik">x(v máx)</span><span class="iv">${xN[vMaxIdx].toFixed(4)} m</span></div>
    <div class="ir"><span class="ik">v máx</span><span class="iv" style="color:var(--blue)">${fDeflFmt(vMax)} ${fDeflLabel()}</span></div>
    <div class="ir"><span class="ik">x(M máx)</span><span class="iv">${xMMax.toFixed(4)} m</span></div>
    <div class="ir"><span class="ik">M máx</span><span class="iv" style="color:var(--acc)">${MMaxDisp.toFixed(3)} ${fMomentLabel()}</span></div>
    <div class="ir"><span class="ik">σ_f máx</span><span class="iv" style="color:var(--orange)">${disp_sigMax.toFixed(3)} ${fStressLabel()}</span></div>`;

  _fSecCache = null;   // release solve cache so interactive features recompute freely

  setTimeout(() => drawBeamDiagram(), 60);

  // Recompute rasante if a cut was already set
  if (fRasYcut !== null) setTimeout(fComputeRasante, 80);
}
