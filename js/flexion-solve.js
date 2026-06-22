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

  const nEl  = fSegs.length * nps;
  const le   = L / nEl;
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
    const xm = (e+0.5)*le;
    const EI = fGetEI_at(xm);
    EIe[e] = EI;
    const ke = fElemK(EI, le);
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
    const x1=e*le, x2=(e+1)*le;
    let f0=0,f1=0,f2=0,f3=0;
    const nG=5;
    for (let g=0;g<nG;g++) {
      const xi = x1+(x2-x1)*(g+0.5)/nG;
      let q=0;
      fLoads.forEach(l=>{
        if(l.tipo==='dis'&&xi>=l.xa-1e-9&&xi<=l.xb+1e-9) q+=(+l.val||0);
        if(l.tipo==='tri'&&xi>=l.xa-1e-9&&xi<=l.xb+1e-9){
          const span=l.xb-l.xa; const tt=span>1e-12?(xi-l.xa)/span:0;
          q+=(+l.va||0)*(1-tt)+(+l.vb||0)*tt;
        }
        if(l.tipo==='pol'&&xi>=l.xa-1e-9&&xi<=l.xb+1e-9){
          const v=evalExpr(l.expr,xi,L); if(!isNaN(v)) q+=fForceToSI(v);
        }
      });
      const t=(xi-x1)/le;  // [0,1]
      const dxi=(x2-x1)/nG;
      // Hermite shape functions N1=(1-3t²+2t³), N2=le*t(1-t)², N3=(3t²-2t³), N4=le*t²(t-1)
      f0 += q*(1-3*t**2+2*t**3)*dxi;
      f1 += q*le*t*(1-t)**2*dxi;
      f2 += q*(3*t**2-2*t**3)*dxi;
      f3 += q*le*t**2*(t-1)*dxi;
      qVis[e] += q*(x2-x1)/nG;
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
    if (l.tipo==='pun') {
      const xi = Math.max(0, Math.min(L, +l.x || 0));
      const P  = +l.val || 0;
      const e  = Math.min(Math.floor(xi / le), nEl - 1);
      const t  = (xi - e * le) / le;                       // local [0,1]
      F[2*e]       += P * (1 - 3*t**2 + 2*t**3);
      F[2*e+1]     += P * le * t * (1-t)**2;
      F[2*(e+1)]   += P * (3*t**2 - 2*t**3);
      F[2*(e+1)+1] += P * le * t**2 * (t-1);
    }
    if (l.tipo==='mom') {
      const xi = Math.max(0, Math.min(L, +l.x || 0));
      const idx = Math.min(Math.round(xi / le), nEl);
      F[2*idx+1] += (+l.val || 0);                         // already SI (N·m)
    }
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
      const xm = (e + 0.5) * le;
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
    const ni = Math.min(Math.round(Math.max(0, sup.x) / le), nEl);
    if (sup.restrictV) {
      if (sup.kV != null) rawSprings.push({ dof: 2*ni,   k: sup.kV   });  // already SI (N/m)
      else                rawPrescribed.push({ dof: 2*ni,     val: +(sup.deltaV     || 0) });
    }
    if (sup.restrictTheta) {
      if (sup.kTheta != null) rawSprings.push({ dof: 2*ni+1, k: sup.kTheta });  // already SI (N·m/rad)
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
  rawSprings.forEach(({ dof, k }) => { KB[dof][bw] += k; });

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

  // ── BENDING MOMENT: nodal values from Hermite d²v/dx² ────────
  const M_nodes = new Float64Array(nEl+1);
  const M_cnt   = new Float64Array(nEl+1);
  const M_elem  = new Float64Array(nEl);

  for (let e=0;e<nEl;e++) {
    const vi=v_nodes[e], ti=th_nodes[e], vj=v_nodes[e+1], tj=th_nodes[e+1];
    const EI=EIe[e]; const h=le;
    // M at left node (ξ=0):  EI/h² · (-6vi - 4h·θi + 6vj - 2h·θj)
    const M_left_val  = EI/h**2 * (-6*vi - 4*h*ti + 6*vj - 2*h*tj);
    // M at right node (ξ=1): EI/h² · ( 6vi + 2h·θi - 6vj + 4h·θj)
    const M_right_val = EI/h**2 * ( 6*vi + 2*h*ti - 6*vj + 4*h*tj);
    M_nodes[e]   += M_left_val;  M_cnt[e]++;
    M_nodes[e+1] += M_right_val; M_cnt[e+1]++;
    M_elem[e]     = 0.5*(M_left_val + M_right_val);
  }
  for (let i=0;i<=nEl;i++) { if(M_cnt[i]>0) M_nodes[i] /= M_cnt[i]; }

  // ── THERMAL MOMENT CORRECTION ─────────────────────────────────
  // The FEM recovers M_FEM = EI·κ_actual from displacements.
  // Real (stress-generating) moment: M_real = EI·(κ_actual − κ_T) = M_FEM − EI·κ_T
  // Subtract the free thermal curvature contribution from M_nodes and M_elem.
  fLoads.forEach(l => {
    if (l.tipo !== 'temp') return;
    const xa_t  = Math.max(0, +l.xa  || 0);
    const xb_t  = Math.min(L, +l.xb  || L);
    const alpha = Math.abs(+l.alpha   || 12e-6);
    const dT    = (+l.T_inf || 0) - (+l.T_sup || 0);  // mismo signo que ensamblado de cargas
    if (Math.abs(dT) < 1e-14) return;
    // Correct nodal moments
    for (let i = 0; i <= nEl; i++) {
      const x = i * le;
      if (x < xa_t - 1e-9 || x > xb_t + 1e-9) continue;
      const h = fGetH_at(x);
      if (h <= 0) continue;
      // EI at node: average of adjacent elements
      const EI_L = i > 0   ? EIe[i - 1] : EIe[0];
      const EI_R = i < nEl ? EIe[i]     : EIe[nEl - 1];
      M_nodes[i] -= ((EI_L + EI_R) / 2) * (alpha * dT / h);
    }
    // Correct element midpoint moments
    for (let e = 0; e < nEl; e++) {
      const xm = (e + 0.5) * le;
      if (xm < xa_t - 1e-9 || xm > xb_t + 1e-9) continue;
      const h = fGetH_at(xm);
      if (h <= 0) continue;
      M_elem[e] -= EIe[e] * (alpha * dT / h);
    }
  });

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
  rawSprings.forEach(({ dof, k }) => {
    reactions[dof] = -k * u_vec[dof];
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
      const xi = Math.max(0, Math.min(L, +l.x || 0));
      const ni = Math.min(Math.round(xi / le), nEl);
      nodeNetV[ni] += (+l.val || 0);  // already SI (N)
    }
  });
  // V justo antes (V_left) y justo después (V_right) de cada nodo
  // Integración de izquierda a derecha: V_right[i] = V_left[i] + (fuerzas ↑ en nodo i)
  // qVis[e] < 0 para carga distribuida hacia abajo → V decrece de izq a der ✓
  const V_left  = new Float64Array(nEl + 1);
  const V_right = new Float64Array(nEl + 1);
  V_right[0] = nodeNetV[0];
  for (let e = 0; e < nEl; e++) {
    V_left[e+1]  = V_right[e] + qVis[e] * le;
    V_right[e+1] = V_left[e+1] + nodeNetV[e+1];
  }
  // Datos para el gráfico: un punto por nodo + puntos extra en discontinuidades
  const xs_v   = [];
  const V_data = [];
  xs_v.push((0).toFixed(5)); V_data.push(fForceFromSI(V_right[0]));
  for (let i = 1; i <= nEl; i++) {
    const x = (i * le).toFixed(5);
    xs_v.push(x); V_data.push(fForceFromSI(V_left[i]));
    // Agregar salto en nodos intermedios (no en el último nodo — no hay viga más allá de x=L)
    if (i < nEl && Math.abs(V_right[i] - V_left[i]) > 1e-4) {
      xs_v.push(x); V_data.push(fForceFromSI(V_right[i]));
    }
  }
  const V_nodes = V_left;

  // ── ESFUERZO CORTANTE τ_max en cada elemento ────────────────
  const tau_max_elem = new Float64Array(nEl);
  for (let e = 0; e < nEl; e++) {
    // Usar el cortante de mayor magnitud en el elemento
    const V_max_abs_in_elem = Math.max(Math.abs(V_right[e]), Math.abs(V_left[e+1]));
    const xm = (e + 0.5) * le;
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
  const MMax  = Math.max(...Array.from(M_nodes).map(Math.abs));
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
      const xm = (e + 0.5) * le;
      const EA = fGetEA_at(xm);
      EA_e[e] = EA;
      const k = EA / le;
      KB_ax[e][1]   += k;  KB_ax[e][2]   -= k;
      KB_ax[e+1][0] -= k;  KB_ax[e+1][1] += k;
    }
    fLoads.forEach(l => {
      if (l.tipo === 'axial') {
        const xi = Math.max(0, Math.min(L, +l.x || 0));
        const ni = Math.min(Math.round(xi / le), nEl);
        F_ax[ni] += (+l.val || 0);
      }
    });
    const fixedAxSet = new Set();
    fSupports.forEach(sup => {
      if (sup.restrictU) {
        const ni = Math.min(Math.round(Math.max(0, sup.x) / le), nEl);
        fixedAxSet.add(ni);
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
        N_elem_arr[e] = EA_e[e] * (u_axial[e+1] - u_axial[e]) / le;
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
  const MMaxIdx = Array.from(M_nodes).reduce((mi,v,i,a)=>Math.abs(v)>Math.abs(a[mi])?i:mi,0);
  {
    const xm = MMaxIdx * le;
    const s=fSegs.find(s=>xm>=s.xa-1e-9&&xm<=s.xb+1e-9)||fSegs[fSegs.length-1];
    const M_max = M_nodes[MMaxIdx];
    if (s.secType === 'composite') {
      const cp = fCompositeSecProps(s);
      const I_tr = cp.Ix, yc_global = cp.yc_global;
      const layerColors = ['#60b8f5','#f5c842','#50d4b8','#f0a060','#b090f5','#f07070'];
      if (I_tr > 0 && s.layers && s.layers.length) {
        const N_s = N_elem_arr[Math.min(MMaxIdx, nEl - 1)] || 0;  // N at M_max location from axial solver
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
             <p class="it">σ por capa &nbsp;·&nbsp; M en x=${(MMaxIdx*le).toFixed(3)} m = ${fMomentFromSI(M_max).toFixed(3)} ${fMomentLabel()} &nbsp;·&nbsp; Ȳ = ${(cp.yc*100).toFixed(2)} cm (filo inf.)${nLabel}</p>
             ${rowsHTML}
           </div></div>`;
      }
    } else {
      document.getElementById('fCompPanel').style.display = 'none';
    }
  }

  // σ_max: scan all nodes — σ = N/A ± M·c/I at extreme fibers
  const sigma_crit_nodes = new Float64Array(nEl + 1);
  for (let ni = 0; ni <= nEl; ni++) {
    const xm = ni * le;
    const s = fSegs.find(s => xm >= s.xa-1e-9 && xm <= s.xb+1e-9) || fSegs[fSegs.length-1];
    const M_ni = M_nodes[ni];
    const e_ni = Math.min(Math.max(Math.floor(xm / le), 0), nEl - 1);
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
    sigma_crit_nodes[ni] = Math.abs(sig_top_ni) >= Math.abs(sig_bot_ni) ? sig_top_ni : sig_bot_ni;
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
  fLastSolveData = { v_nodes, th_nodes, M_nodes, V_nodes, M_elem, EIe, le, nEl, L, reactions, fixedDofs, rawSprings, N_elem_arr, V_right, V_left, sigma_crit_nodes, tau_max_elem };

  // Show results
  document.getElementById('fEmptyState').style.display = 'none';
  document.getElementById('flexResContent').style.display = '';

  // Metric cards
  const MMaxDisp = fMomentFromSI(MMax);
  const VMaxDisp = fForceFromSI(VMax);
  document.getElementById('fMrow').innerHTML = [
    {l:'v máx',   v:fDeflFmt(vMax),            u:fDeflLabel(),    h:false},
    {l:'θ máx',   v:(thMax*1000).toFixed(4),   u:'mrad',          h:false},
    {l:'M máx',   v:MMaxDisp.toFixed(3),        u:fMomentLabel(),  h:false},
    {l:'V máx',   v:VMaxDisp.toFixed(3),        u:fForceLabel(),   h:false},
    {l:'σ_f máx', v:disp_sigMax.toFixed(3),     u:fStressLabel(),  h:true },
    {l:'τ_v máx', v:disp_tauMax.toFixed(3),     u:fStressLabel(),  h:true },
  ].map(m=>`<div class="met${m.h?' hi':''}"><p class="ml">${m.l}</p><p class="mv${m.h?' hi':''}">${m.v}<span class="mu"> ${m.u}</span></p></div>`).join('');

  // All diagrams use nodal coordinates xs_n for smooth continuous curves
  const xs_n = Array.from({length:nEl+1}, (_,i)=>(i*le).toFixed(5));
  const xs_e = Array.from({length:nEl},   (_,i)=>((i+0.5)*le).toFixed(5));

  const decM = MMaxDisp < 0.01 ? 6 : MMaxDisp < 1 ? 4 : 2;
  const decV = VMaxDisp < 0.01 ? 6 : VMaxDisp < 1 ? 4 : 2;
  const decTau = disp_tauMax < 0.01 ? 6 : disp_tauMax < 1 ? 4 : 3;
  const decSig = disp_sigMax < 0.01 ? 6 : disp_sigMax < 1 ? 4 : 3;

  const decN = NMax > 0 ? (fForceFromSI(NMax) < 0.01 ? 6 : fForceFromSI(NMax) < 1 ? 4 : 2) : 2;
  fMkChart('fcQ',    xs_e, disp_qVis, '#50d4b8', fFpLLabel(),      false, 2, false, 0.35, true);
  fMkChart('fcV',    xs_n, disp_v,    '#60b8f5', fDeflLabel(),     false, 4);
  fMkChart('fcTheta',xs_n, disp_th,   '#50d4b8', 'mrad',           false, 4);
  fMkChart('fcM',    xs_n, disp_M,    '#f5c842', fMomentLabel(),   false, decM, true);
  fMkChart('fcV2',   xs_v, V_data,    '#f07070', fForceLabel(),    false, decV, false, 0);
  fMkChart('fcTau',  xs_e, disp_tau_max_elem, '#f0a060', fStressLabel(), false, decTau, false, 0.35, true);
  fMkChart('fcSig',  xs_n, disp_sigma_crit,  '#e06090', fStressLabel(), false, decSig, true);
  // DFN — N(x) per element (stepped, since N is piecewise constant)
  const fcNel = document.getElementById('fcN');
  if (fcNel) {
    if (NMax > 1e-6) {
      fMkChart('fcN', xs_e, disp_N, '#b090f5', fForceLabel(), true, decN, false, 0, true);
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
    const xPos = (parseInt(ni) * le).toFixed(4);
    rHTML += `<div class="ir"><span class="ik" style="color:var(--purple)">R_x(x=${xPos})</span><span class="iv">${fForceFromSI(R_SI).toFixed(3)} ${fForceLabel()}</span></div>`;
  });
  fixedDofs.forEach(dof => {
    const node = Math.floor(dof/2);
    const isRot = dof%2===1;
    const xPos = (node*le).toFixed(4);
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
    const xPos = (node*le).toFixed(4);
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
  const MMaxIdxN = Array.from(M_nodes).reduce((mi,v,i,a)=>Math.abs(v)>Math.abs(a[mi])?i:mi,0);
  document.getElementById('fTMax').innerHTML = `
    <div class="ir"><span class="ik">x(v máx)</span><span class="iv">${(vMaxIdx*le).toFixed(4)} m</span></div>
    <div class="ir"><span class="ik">v máx</span><span class="iv" style="color:var(--blue)">${fDeflFmt(vMax)} ${fDeflLabel()}</span></div>
    <div class="ir"><span class="ik">x(M máx)</span><span class="iv">${(MMaxIdxN*le).toFixed(4)} m</span></div>
    <div class="ir"><span class="ik">M máx</span><span class="iv" style="color:var(--acc)">${MMaxDisp.toFixed(3)} ${fMomentLabel()}</span></div>
    <div class="ir"><span class="ik">σ_f máx</span><span class="iv" style="color:var(--orange)">${disp_sigMax.toFixed(3)} ${fStressLabel()}</span></div>`;

  _fSecCache = null;   // release solve cache so interactive features recompute freely

  setTimeout(() => drawBeamDiagram(), 60);

  // Recompute rasante if a cut was already set
  if (fRasYcut !== null) setTimeout(fComputeRasante, 80);
}
