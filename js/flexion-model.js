// ══════════════════════════════════════════════════════════════
// flexion-model.js — Módulo de Flexión FEM (parte 1 de 3)
// El módulo de flexión se reparte en 3 archivos cargados en orden:
//   flexion-model.js  → estado, undo, unidades, apoyos, segmentos,
//                       secciones, rasante, cargas (este archivo)
//   flexion-solve.js  → fElemK, fSolveUI, fSolve (FEM Euler-Bernoulli)
//   flexion-view.js   → gráficas, diagramas canvas, visor de sección,
//                       fInit, guardar/cargar/compartir, export
// Todos comparten el mismo scope global (sin módulos ES); el orden de
// <script> en index.html importa.
// ──────────────────────────────────────────────────────────────
// FLEXION FEM MODULE — Euler-Bernoulli beam element (2 DOF/node)
// DOFs per node: [v_i, θ_i] (deflection in m, rotation in rad)
// Element stiffness: k = EI/L³ * [[12,6L,-12,6L],[6L,4L²,-6L,2L²],...]
// ══════════════════════════════════════════════════════════════

// ── FLEXION STATE ─────────────────────────────────────────────
const fSegs = [];
const fLoads = [];
let fSid = 0, fLid = 0;
const fCharts = {};
const fSelectedPoints = {};
let fLastClickedChart = null;
let fLastSolveData = null;
let fSolvedSnap = null;   // datos con que se hizo el último cálculo (main.js: redibujar con otro tema)
let _fSecCache     = null;  // per-solve cache for fSecProps (keyed by segment id)
let fRasYcut     = null;   // y from bottom of section (m); null = not set
let fRasSpacing  = 0;      // connector spacing (m)
const fSupports = [];
let fSpId = 0;

// ── UNDO / REDO ───────────────────────────────────────────────
const fUndoStack = [];
const fRedoStack = [];
const F_MAX_UNDO = 60;
let _fPreEditSnap = null;
let _fEditTimer   = null;

function fSnapState() {
  const nEl = document.getElementById('fN');
  return JSON.stringify({
    mats: JSON.parse(JSON.stringify(fMats || [])),
    segs: JSON.parse(JSON.stringify(fSegs)),
    loads: JSON.parse(JSON.stringify(fLoads)),
    supports: JSON.parse(JSON.stringify(fSupports)),
    sid: fSid, lid: fLid, spid: fSpId,
    n: nEl ? nEl.value : '40',
    units: { fUnitLen, fUnitE, fUnitSpan, fUnitForce, fUnitDefl, fUnitStress, fUnitDeltaV, fUnitDeltaR }
  });
}

// Edición de campo pendiente (se guarda a los 900 ms): antes de otro paso o de Deshacer,
// se guarda primero, para que la pila quede en orden.
function _fFlushEdit() {
  if (!_fPreEditSnap) return;
  clearTimeout(_fEditTimer);
  fUndoStack.push(_fPreEditSnap);
  if (fUndoStack.length > F_MAX_UNDO) fUndoStack.shift();
  fRedoStack.length = 0;
  _fPreEditSnap = null;
  fUpdateUndoUI();
}
function fPushUndo() {
  _fFlushEdit();
  fUndoStack.push(fSnapState());
  if (fUndoStack.length > F_MAX_UNDO) fUndoStack.shift();
  fRedoStack.length = 0;
  fUpdateUndoUI();
}

function fTrackEdit() {
  if (!_fPreEditSnap) _fPreEditSnap = fSnapState();
  clearTimeout(_fEditTimer);
  _fEditTimer = setTimeout(_fFlushEdit, 900);
}

function fApplySnap(snap) {
  const s = JSON.parse(snap);
  fMats = Array.isArray(s.mats) ? s.mats : [];
  fSegs.length = 0;     s.segs.forEach(sg => fSegs.push(sg));
  fLoads.length = 0;    s.loads.forEach(l  => fLoads.push(l));
  fSupports.length = 0; s.supports.forEach(sp => fSupports.push(sp));
  fSid = s.sid; fLid = s.lid; fSpId = s.spid;
  const nEl = document.getElementById('fN');
  if (nEl) nEl.value = s.n;
  const u = s.units;
  fUnitLen = u.fUnitLen; fUnitE = u.fUnitE; fUnitSpan = u.fUnitSpan;
  fUnitForce = u.fUnitForce; fUnitDefl = u.fUnitDefl;
  fUnitStress = u.fUnitStress; fUnitDeltaV = u.fUnitDeltaV; fUnitDeltaR = u.fUnitDeltaR;
  fRenderUnitPanel(); fRenderSegs(); fRenderLoads(); fRenderSupports();
  setTimeout(() => { fDrawSegBar(); drawBeamDiagram(); }, 80);
}

function fUndo() {
  _fFlushEdit();
  if (!fUndoStack.length) return;
  fRedoStack.push(fSnapState());
  fApplySnap(fUndoStack.pop());
  fUpdateUndoUI();
  _fResolveAfterRestore();
}

function fRedo() {
  if (!fRedoStack.length) return;
  fUndoStack.push(fSnapState());
  fApplySnap(fRedoStack.pop());
  fUpdateUndoUI();
  _fResolveAfterRestore();
}

// Si había resultados a la vista, se recalculan con los datos restituidos (sin cambiar de pestaña en el celular)
function _fResolveAfterRestore() {
  if (!fLastSolveData) return;
  setTimeout(fResolveOrClear, 90);
}
// Si los datos restituidos tienen un error, se ve el mensaje y no quedan resultados de otro modelo
function fResolveOrClear() {
  fLastSolveData = null;
  try { _fSecCache = null; fSolve(); }
  catch (err) { fShowErr('Error interno: ' + (err.message || err)); }
  finally { _fSecCache = null; }
  if (!fLastSolveData) { document.getElementById('fEmptyState').style.display = ''; document.getElementById('flexResContent').style.display = 'none'; F_MALLA.render(); }
  try { fUpdateMobBar(); } catch (e) {}
}
function fClearUndo() { clearTimeout(_fEditTimer); _fPreEditSnap = null; fUndoStack.length = 0; fRedoStack.length = 0; fUpdateUndoUI(); }

function fUpdateUndoUI() {
  const u = document.getElementById('fUndoBtn');
  const r = document.getElementById('fRedoBtn');
  if (u) u.disabled = !fUndoStack.length;
  if (r) r.disabled = !fRedoStack.length;
}

document.addEventListener('keydown', e => {
  if (document.getElementById('moduleFlexion')?.style.display === 'none') return;
  if (document.body.classList.contains('se-open')) return;     // el editor de sección tiene su propio Deshacer
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z') { e.preventDefault(); fUndo(); }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); fRedo(); }
});

// ── UNIT SELECTORS — sección transversal ──────────────────────
// Dimensiones y E siempre se guardan en SI (m, Pa).
// fUnitLen / fUnitE sólo afectan display e input.
let fUnitLen = 'm';    // 'm' | 'cm' | 'mm'
let fUnitE   = 'MPa';  // 'MPa' | 'GPa' | 'kgcm2' | 'tcm2'
const _fLenFactor = LEN_TO_M;                                               // ← shared.js
const _fEFactor   = { MPa: 1e6, GPa: 1e9, kgcm2: KGFCM2_TO_PA, tcm2: TFCM2_TO_PA };
function fLenToSI(v)   { return (parseFloat(v) || 0) * (_fLenFactor[fUnitLen] || 1); }
function fLenFromSI(v) { return v / (_fLenFactor[fUnitLen] || 1); }
function fEToSI(v)     { return (parseFloat(v) || 0) * (_fEFactor[fUnitE]   || 1e6); }
function fEFromSI(v)   { return v / (_fEFactor[fUnitE]   || 1e6); }
function fLenFmt(v)    { return fLenFromSI(v).toFixed(fUnitLen==='m'?4:fUnitLen==='cm'?2:1); }
function fELabel()     { return fUnitE==='kgcm2'?'kgf/cm\u00b2':fUnitE==='tcm2'?'tf/cm\u00b2':fUnitE; }
function fSetUnitLen(u){ if (!isUnitKey(_fLenFactor, u)) return; fUnitLen = u; fRenderSegs(); fRenderUnitPanel(); document.querySelectorAll('.fRasUnitLbl').forEach(el => el.textContent = u); }
function fSetUnitE(u)  { if (!isUnitKey(_fEFactor, u)) return; fUnitE   = u; fRenderSegs(); fRenderUnitPanel(); }

// ── UNIT SELECTORS — posiciones, fuerzas, resultados ─────────
let fUnitSpan   = 'm';    // 'm'|'cm'|'mm'   — longitud viga y posiciones de carga/apoyo
let fUnitForce  = 'kN';   // 'N'|'kN'|'kgf'|'tf'  — fuerza (momento vinculado = ×m)
let fUnitDefl   = 'mm';   // 'm'|'mm'|'μm'   — flecha (resultados)
let fUnitStress = 'MPa';  // 'MPa'|'kPa'|'kgcm2'|'tcm2' — tensión (resultados)
let fUnitDeltaV = 'mm';   // 'm'|'cm'|'mm'   — asentamiento vertical
let fUnitDeltaR = 'mrad'; // 'rad'|'mrad'    — giro prescrito

const _fForceFactor  = FORCE_TO_N;                                          // ← shared.js
const _fSpanFactor   = LEN_TO_M;                                            // ← shared.js
const _fDeflFactor   = { m:1, mm:1e-3, 'μm':1e-6 };
const _fStressFactor = { MPa:1e6, kPa:1e3, kgcm2:KGFCM2_TO_PA, tcm2:TFCM2_TO_PA };
const _fDeltaVFactor = LEN_TO_M;                                            // ← shared.js
const _fDeltaRFactor = { rad:1, mrad:0.001 };

// Fuerza / Momento (factor idéntico — momento = fuerza × m)
function fForceToSI(v)    { return (parseFloat(v)||0) * (_fForceFactor[fUnitForce]||1e3); }
function fForceFromSI(v)  { return v / (_fForceFactor[fUnitForce]||1e3); }
function fForceFmt(v)     { const d=fUnitForce==='N'?1:3; return fForceFromSI(v).toFixed(d); }
function fForceLabel()    { return fUnitForce; }
function fMomentFromSI(v) { return fForceFromSI(v); }
function fMomentLabel()   { return fUnitForce + '\u00b7m'; }
function fFpLLabel()      { return fUnitForce + '/m'; }
// Resortes: kV en N/m (= misma base que fuerza), kTheta en N·m/rad (= misma base)
function fSpringKVFromSI(v)  { return fForceFromSI(v); }
function fSpringKTFromSI(v)  { return fForceFromSI(v); }
function fSpringKVToSI(v)    { return fForceToSI(v); }
function fSpringKTToSI(v)    { return fForceToSI(v); }
function fSpringKVLabel()    { return fUnitForce + '/m'; }
function fSpringKTLabel()    { return fUnitForce + '\u00b7m/rad'; }

// Posiciones en la viga (x, xa, xb de cargas/apoyos/segmentos)
function fSpanToSI(v)    { return (parseFloat(v)||0) * (_fSpanFactor[fUnitSpan]||1); }
function fSpanFromSI(v)  { return v / (_fSpanFactor[fUnitSpan]||1); }
function fSpanFmt(v)     { return fSpanFromSI(v).toFixed(fUnitSpan==='m'?4:fUnitSpan==='cm'?2:1); }
function fSpanStep()     { return fUnitSpan==='m'?'0.001':fUnitSpan==='cm'?'0.1':'1'; }

// Flecha (resultados)
function fDeflFromSI(v)  { return v / (_fDeflFactor[fUnitDefl]||1e-3); }
function fDeflLabel()    { return fUnitDefl; }

// Tensión (resultados)
function fStressFromSI(v){ return v / (_fStressFactor[fUnitStress]||1e6); }
function fStressLabel()  { const L={MPa:'MPa',kPa:'kPa',kgcm2:'kgf/cm\u00b2',tcm2:'tf/cm\u00b2'}; return L[fUnitStress]||fUnitStress; }

// Asentamiento vertical
function fDeltaVToSI(v)  { return (parseFloat(v)||0) * (_fDeltaVFactor[fUnitDeltaV]||0.001); }
function fDeltaVFromSI(v){ return v / (_fDeltaVFactor[fUnitDeltaV]||0.001); }
function fDeltaVFmt(v)   { return fDeltaVFromSI(v).toFixed(fUnitDeltaV==='m'?5:3); }
function fDeltaVLabel()  { return fUnitDeltaV; }

// Giro prescrito
function fDeltaRToSI(v)  { return (parseFloat(v)||0) * (_fDeltaRFactor[fUnitDeltaR]||0.001); }
function fDeltaRFromSI(v){ return v / (_fDeltaRFactor[fUnitDeltaR]||0.001); }
function fDeltaRFmt(v)   { return fDeltaRFromSI(v).toFixed(fUnitDeltaR==='rad'?6:3); }
function fDeltaRLabel()  { return fUnitDeltaR; }

// Setters de unidad — actualizan UI y re-calculan si ya hay solución
function fSetUnitSpan(u)   { if (!isUnitKey(_fSpanFactor, u)) return;   fUnitSpan=u;   fRenderSegs(); fRenderLoads(); fRenderSupports(); fRenderUnitPanel(); if(fLastSolveData) fSolve(); }
function fSetUnitForce(u)  { if (!isUnitKey(_fForceFactor, u)) return;  fUnitForce=u;  fRenderLoads(); fRenderSupports(); fRenderUnitPanel(); if(fLastSolveData) fSolve(); }
function fSetUnitDefl(u)   { if (!isUnitKey(_fDeflFactor, u)) return;   fUnitDefl=u;   fRenderUnitPanel(); if(fLastSolveData) fSolve(); }
function fSetUnitStress(u) { if (!isUnitKey(_fStressFactor, u)) return; fUnitStress=u; fRenderUnitPanel(); if(fLastSolveData) fSolve(); }
function fSetUnitDeltaV(u) { if (!isUnitKey(_fDeltaVFactor, u)) return; fUnitDeltaV=u; fRenderSupports(); drawBeamDiagram(); fRenderUnitPanel(); }
function fSetUnitDeltaR(u) { if (!isUnitKey(_fDeltaRFactor, u)) return; fUnitDeltaR=u; fRenderSupports(); drawBeamDiagram(); fRenderUnitPanel(); }

let _fUnitOpen = false;
function fRenderUnitPanel() {
  const el = document.getElementById('fUnitPanel');
  if (!el) return;
  function uRow(label, units, current, fn, lbl) {
    const btns = units.map(u =>
      `<button class="sec-type-btn${current===u?' on':''}" onclick="${fn}('${u}')" style="font-size:10px;padding:3px 7px;white-space:nowrap">${lbl?lbl(u):u}</button>`
    ).join('');
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 0;border-bottom:1px solid rgba(var(--txt-rgb),0.04)">
      <span style="font-size:9px;color:var(--txt3);white-space:nowrap;flex-shrink:0">${label}</span>
      <div style="display:flex;gap:3px;flex-wrap:nowrap">${btns}</div></div>`;
  }
  const eL = k=>({MPa:'MPa',GPa:'GPa',kgcm2:'kgf/cm\u00b2',tcm2:'tf/cm\u00b2'})[k]||k;
  const sL = k=>({MPa:'MPa',kPa:'kPa',kgcm2:'kgf/cm\u00b2',tcm2:'tf/cm\u00b2'})[k]||k;
  const curLbl = `${fUnitForce} · m · ${fELabel()}`;
  const body = _fUnitOpen ? `
    <div style="padding:2px 12px 10px;display:flex;flex-direction:column;gap:1px">
      ${uRow('Longitud (viga/cargas)',['m','cm','mm'],fUnitSpan,'fSetUnitSpan')}
      ${uRow('Dimensiones secci\u00f3n',['m','cm','mm'],fUnitLen,'fSetUnitLen')}
      ${uRow('Fuerza / Momento',['N','kN','kgf','tf'],fUnitForce,'fSetUnitForce')}
      ${uRow('M\u00f3dulo E',['MPa','GPa','kgcm2','tcm2'],fUnitE,'fSetUnitE',eL)}
      ${uRow('Flecha (result.)','m,mm,μm'.split(','),fUnitDefl,'fSetUnitDefl')}
      ${uRow('Tensi\u00f3n (result.)',['MPa','kPa','kgcm2','tcm2'],fUnitStress,'fSetUnitStress',sL)}
      ${uRow('Asentam. vertical',['m','cm','mm'],fUnitDeltaV,'fSetUnitDeltaV')}
      ${uRow('Giro prescrito',['rad','mrad'],fUnitDeltaR,'fSetUnitDeltaR')}
    </div>` : '';
  el.innerHTML = `<div style="border:1px solid var(--brd);border-radius:9px;margin-bottom:8px;overflow:hidden">
    <button onclick="_fUnitOpen=!_fUnitOpen;fRenderUnitPanel()"
      style="width:100%;display:flex;align-items:center;justify-content:space-between;padding:7px 12px;background:rgba(var(--txt-rgb),0.02);border:none;cursor:pointer;font-family:var(--mono);font-size:9px;color:var(--txt3);letter-spacing:.08em;text-transform:uppercase">
      <span>⚙ Unidades &nbsp;·&nbsp; <span style="color:var(--acc)">${curLbl}</span></span>
      <span style="font-size:11px;transition:transform .2s;display:inline-block;transform:rotate(${_fUnitOpen?'180deg':'0deg'})">\u25be</span>
    </button>
    ${body}
  </div>`;
}

// ── APOYOS (condiciones de borde por posición) ─────────────────
function fAddSupport(x, restrictV = true, restrictTheta = false) {
  fPushUndo();
  const L = fGetL();
  fSupports.push({ id: ++fSpId, x: Math.max(0, Math.min(L, parseFloat(x) || 0)), restrictV, restrictU: false, restrictTheta, kV: null, kTheta: null, deltaV: 0, deltaTheta: 0 });
  fRenderSupports();
  drawBeamDiagram();
}

function fDelSupport(id) {
  fPushUndo();
  const i = fSupports.findIndex(s => s.id === id);
  if (i >= 0) fSupports.splice(i, 1);
  fRenderSupports();
  drawBeamDiagram();
}

function fSetSupportX(id, val) {
  fTrackEdit();
  const s = fSupports.find(s => s.id === id);
  if (!s) return;
  const v = parseFloat(val);
  if (!isNaN(v)) s.x = Math.max(0, Math.min(fGetL(), v));
  fRenderSupports();
  drawBeamDiagram();
}

function fToggleSupDof(id, dof) {
  fTrackEdit();
  const s = fSupports.find(s => s.id === id);
  if (!s) return;
  if (dof === 'v') { s.restrictV = !s.restrictV; if (!s.restrictV) s.kV = null; }
  if (dof === 'u') s.restrictU = !s.restrictU;
  if (dof === 't') { s.restrictTheta = !s.restrictTheta; if (!s.restrictTheta) s.kTheta = null; }
  fRenderSupports();
  drawBeamDiagram();
}

function fToggleSpring(id, dof, enabled) {
  const s = fSupports.find(s => s.id === id);
  if (!s) return;
  fPushUndo();
  const defK = 1e6;  // 1 MN/m = 1000 kN/m (SI, N/m)
  if (dof === 'v') s.kV     = enabled ? defK : null;
  if (dof === 't') s.kTheta = enabled ? defK : null;
  fRenderSupports();
  drawBeamDiagram();
}

// k ≤ 0 o vacío se rechaza y queda el valor anterior. (Antes ponía el resorte en null y el
// apoyo pasaba a ser rígido sin aviso: lo contrario de k = 0.) Para sacar el resorte se
// desactiva la casilla del resorte.
function fSetSpringK(id, dof, val) {
  const s = fSupports.find(s => s.id === id);
  if (!s) return;
  const k = parseFloat(val);
  if (!(isFinite(k) && k > 0)) {
    fShowErr(`La rigidez del resorte ${dof === 'v' ? 'vertical' : 'de giro'} debe ser un número mayor que 0. ` +
             'Para quitar el resorte, desactivá su casilla.');
    setTimeout(() => fShowErr(''), 5000);
    fRenderSupports();            // vuelve a mostrar el valor anterior
    return;
  }
  fTrackEdit();
  if (dof === 'v') s.kV     = fSpringKVToSI(k);   // store SI (N/m)
  if (dof === 't') s.kTheta = fSpringKTToSI(k);   // store SI (N·m/rad)
  fRenderSupports();
  drawBeamDiagram();
}

function fSetSettlement(id, dof, val) {
  const s = fSupports.find(s => s.id === id);
  if (!s) return;
  const v = parseFloat(val);
  if (dof === 'v') s.deltaV     = isNaN(v) ? 0 : fDeltaVToSI(v);   // store SI (m)
  if (dof === 't') s.deltaTheta = isNaN(v) ? 0 : fDeltaRToSI(v);   // store SI (rad)
  drawBeamDiagram();
}

// ── TENSOR O PUNTAL Y HOLGURA EN UN APOYO VERTICAL ─────────────
// s.ten = { E, A, L, up, mode, d0, n, paso } (SI): barra que va al techo (up) o al piso, con k = E·A/L.
// Su largo libre cambia en δ₀ − n·paso (n > 0 aprieta: el tensor se acorta). Más largo al techo = la base
// del resorte baja; más largo al piso = sube. mode: 'tira' (cable), 'empuja' (apoyado), 'ambas' (barra).
// s.gap = { d, side } holgura de un resorte: la viga se mueve d antes de tocarlo ('baja': el resorte está
// abajo y solo empuja; 'sube': está arriba y solo tira hacia abajo).
function fTenSync(s) {
  const t = s && s.ten; if (!t) return;
  const E = +t.E, A = +t.A, Lt = +t.L;
  if (E > 0 && A > 0 && Lt > 0) s.kV = E * A / Lt;
  s.deltaV = (t.up === false ? 1 : -1) * ((+t.d0 || 0) - (+t.n || 0) * (+t.paso || 0));
  s.restrictV = true;
}
// Corrimiento de la base del resorte (con la holgura) y signo permitido de su reacción R (+ hacia arriba):
// 1 = solo R ≥ 0, −1 = solo R ≤ 0, 0 = cualquiera
function fSupD0(s) {
  let d = +s.deltaV || 0;
  if (s.gap && !s.ten && s.kV != null) d += (s.gap.side === 'sube' ? 1 : -1) * (+s.gap.d || 0);
  return d;
}
function fSupSign(s) {
  if (!s.restrictV || s.kV == null) return 0;
  if (s.ten) { const m = s.ten.mode || 'ambas'; if (m === 'ambas') return 0; const t = s.ten.up === false ? -1 : 1; return m === 'tira' ? t : -t; }
  if (s.gap) return s.gap.side === 'sube' ? -1 : 1;
  return 0;
}
function fAreaToSI(v)   { const f = _fLenFactor[fUnitLen] || 1; return (parseFloat(v) || 0) * f * f; }
function fAreaFromSI(v) { const f = _fLenFactor[fUnitLen] || 1; return v / (f * f); }
const fShowTen = new Map();   // apoyo → partes abiertas del tensor ('d0', 'torn'); solo interfaz
function fSetVMode(id, mode) {   // 'rig' | 'res' | 'ten' (se vuelve a tocar el botón encendido → rígido)
  const s = fSupports.find(q => q.id === id); if (!s) return;
  fPushUndo();
  const cur = s.ten ? 'ten' : s.kV != null ? 'res' : 'rig';
  if (mode === cur) mode = 'rig';
  if (mode === 'ten') {
    s.ten = s.ten || { E: 200e9, A: 1e-4, L: 1, up: true, mode: 'tira', d0: 0, n: 0, paso: 0 };
    delete s.gap; s.deltaV = 0; fTenSync(s);
  } else if (mode === 'res') {
    if (s.ten) { delete s.ten; s.deltaV = 0; }
    if (s.kV == null) s.kV = 1e6;
  } else {
    if (s.ten) s.deltaV = 0;
    delete s.ten; delete s.gap; s.kV = null;
  }
  fRenderSupports(); drawBeamDiagram();
}
function fSetTen(id, key, val) {
  const s = fSupports.find(q => q.id === id); if (!s || !s.ten) return;
  const raw = parseSci ? parseSci(val) : parseFloat(val), v = +raw;
  const conv = { E: fEToSI, A: fAreaToSI, L: fSpanToSI, d0: fDeltaVToSI, paso: fDeltaVToSI, n: x => +x };
  const pos = key === 'E' || key === 'A' || key === 'L';
  if (!isFinite(v) || (pos && v <= 0) || (key === 'paso' && v < 0)) {
    fShowErr(pos ? 'E, A y L del tensor deben ser mayores que 0.' : key === 'paso' ? 'El paso va positivo: el sentido lo da el signo de n.' : 'Valor inválido.');
    setTimeout(() => fShowErr(''), 5000); fRenderSupports(); return;
  }
  fTrackEdit();
  s.ten[key] = conv[key](v);
  fTenSync(s); fRenderSupports(); drawBeamDiagram();
}
function fSetTenOpt(id, key, val) {
  const s = fSupports.find(q => q.id === id); if (!s || !s.ten) return;
  fPushUndo();
  if (key === 'up') { s.ten.up = !!val; s.ten.mode = val ? 'tira' : 'ambas'; }
  if (key === 'mode') s.ten.mode = val;
  fTenSync(s); fRenderSupports(); drawBeamDiagram();
}
function fTenOpen(id, part) { const set = fShowTen.get(id) || new Set(); set.add(part); fShowTen.set(id, set); fRenderSupports(); }
function fTenClose(id, part) {
  const s = fSupports.find(q => q.id === id); if (!s || !s.ten) return;
  fPushUndo();
  if (part === 'd0') s.ten.d0 = 0; else { s.ten.n = 0; s.ten.paso = 0; }
  const set = fShowTen.get(id); if (set) set.delete(part);
  fTenSync(s); fRenderSupports(); drawBeamDiagram();
}
function fGapToggle(id) {
  const s = fSupports.find(q => q.id === id); if (!s || s.kV == null || s.ten) return;
  fPushUndo();
  if (s.gap) delete s.gap; else s.gap = { d: 0, side: 'baja' };
  fRenderSupports(); drawBeamDiagram();
}
function fSetGap(id, key, val) {
  const s = fSupports.find(q => q.id === id); if (!s || !s.gap) return;
  if (key === 'side') { fPushUndo(); s.gap.side = val === 'sube' ? 'sube' : 'baja'; }
  else {
    const v = parseFloat(val);
    if (!isFinite(v) || v < 0) { fShowErr('La holgura va positiva (o 0): el lado lo dan «toca si baja» / «toca si sube».'); setTimeout(() => fShowErr(''), 5000); fRenderSupports(); return; }
    fTrackEdit(); s.gap.d = fDeltaVToSI(v);
  }
  fRenderSupports(); drawBeamDiagram();
}

function fSupLabel(s) {
  const sv = s.restrictV, su = s.restrictU || false, st = s.restrictTheta;
  const kv = s.kV != null, kt = s.kTheta != null;
  if (!sv && !su && !st) return { icon:'○', name:'Libre', genus:'—', react:'—' };
  if (sv && s.ten) {
    const md = { tira: 'solo tira', empuja: 'solo empuja', ambas: 'tira y empuja' }[s.ten.mode] || '';
    return { icon:'│', name: s.ten.up === false ? 'Puntal' : 'Tensor', genus:'elástico', react: (s.ten.up === false ? 'baja al piso' : 'sube al techo') + ' · ' + md + (su ? ' · Rx' : '') + (st ? (kt ? ' · Mr (resorte)' : ' · Mr') : '') };
  }
  if (sv && kv && s.gap) return { icon:'⌇', name:'Resorte con holgura', genus:'elástico', react: 'Ry · ' + (s.gap.side === 'sube' ? 'solo tira' : 'solo empuja') + (su ? ' · Rx' : '') + (st ? (kt ? ' · Mr (resorte)' : ' · Mr') : '') };
  // Fully rigid cases (no springs)
  if (sv && su && st && !kv && !kt) return { icon:'▰', name:'Empotramiento',  genus:'3° gén.', react:'Rx + Ry + Mr' };
  if (sv && su && !st && !kv)       return { icon:'△', name:'Articulado fijo', genus:'2° gén.', react:'Rx + Ry'      };
  if (sv && !su && !st && !kv)      return { icon:'△', name:'Apoyo móvil',    genus:'1° gén.', react:'Ry'           };
  if (!sv && !su && st && !kt)      return { icon:'↔', name:'Deslizadera',    genus:'1° gén.', react:'Mr'           };
  if (!sv && su && !st)             return { icon:'→', name:'Pasador horiz.', genus:'axial',   react:'Rx'           };
  // Cases with springs / mixed
  const rParts = [];
  if (su) rParts.push('Rx');
  if (sv) rParts.push(kv ? 'Ry (resorte)' : 'Ry');
  if (st) rParts.push(kt ? 'Mr (resorte)' : 'Mr');
  const hasAnySpring = kv || kt;
  const allSpring    = (sv ? kv : true) && (st ? kt : true);
  return {
    icon: hasAnySpring ? '⌇' : '▰',
    name: allSpring ? 'Apoyo elástico' : hasAnySpring ? 'Rígido + resorte' : 'Mixto',
    genus: hasAnySpring ? 'elástico' : 'mixto',
    react: rParts.join(' + ')
  };
}

const fShowDelta = new Set();   // apoyos con los campos δ abiertos (solo interfaz, no se guarda)
function fRenderSupports() {
  const el = document.getElementById('fSupList');
  if (!el) return;
  if (!fSupports.length) {
    el.innerHTML = '<p class="hint">Sin apoyos: agregá al menos uno.</p>';
    fUpdateEstado();
    return;
  }
  const names = fSupportNames();
  const sorted = [...fSupports].sort((a, b) => (+a.x) - (+b.x));
  el.innerHTML = sorted.map(s => {
    const lb = fSupLabel(s), n = names.get(s.id);
    const chip = (on, txt, js, title) =>
      `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" onclick="${js}"${title ? ` title="${title}"` : ''}>${txt}</button>`;
    let body = fRiF('x', `<input type="number" inputmode="decimal" value="${fSpanFmt(s.x)}" step="${fSpanStep()}" min="0" onchange="fSetSupportX(${s.id},fSpanToSI(this.value))" aria-label="Posición del apoyo ${n}">`, fUnitSpan);
    body += `<div class="ri-chips">
        ${chip(s.restrictV, 'v = 0', `fToggleSupDof(${s.id},'v')`, 'Restringe el desplazamiento vertical')}
        ${chip(s.restrictU, 'u = 0', `fToggleSupDof(${s.id},'u')`, 'Restringe el desplazamiento horizontal (axial)')}
        ${chip(s.restrictTheta, 'θ = 0', `fToggleSupDof(${s.id},'t')`, 'Restringe el giro')}
      </div>`;
    const showD = fShowDelta.has(s.id) || (s.restrictV && !s.ten && (+s.deltaV || 0) !== 0) || (s.restrictTheta && (+s.deltaTheta || 0) !== 0);
    if (s.restrictV || s.restrictTheta) {
      body += `<div class="ri-chips">
        ${s.restrictV ? chip(s.kV != null && !s.ten, 'v: resorte', `fSetVMode(${s.id},'res')`, 'Apoyo elástico vertical: la reacción es k·(δ − v)').replace('class="chip', 'class="chip spring') : ''}
        ${s.restrictV ? chip(!!s.ten, 'v: tensor', `fSetVMode(${s.id},'ten')`, 'Tensor o puntal: una barra al techo o al piso, con k = E·A/L').replace('class="chip', 'class="chip spring') : ''}
        ${s.restrictTheta ? chip(s.kTheta != null, 'θ: resorte', `fToggleSpring(${s.id},'t',${s.kTheta == null})`, 'Resorte de giro: el momento es k·(δ − θ)').replace('class="chip', 'class="chip spring') : ''}
        ${showD || (s.ten && !s.restrictTheta) ? '' : `<button type="button" class="sec-add" onclick="fShowDelta.add(${s.id});fRenderSupports()" title="Asentamiento o giro impuesto al apoyo (o a la base del resorte)">+ δ impuesto</button>`}
      </div>`;
    }
    if (s.restrictV) {
      if (s.ten) body += fTenRowHTML(s);
      else if (s.kV != null) {
        body += fRiF('k<sub>v</sub>', fRiNum(fSpringKVFromSI(s.kV).toFixed(3), `fSetSpringK(${s.id},'v',this.value)`, 'min="0.001" class="spring"'), fSpringKVLabel());
        if (s.gap) {
          body += fRiF('Δ', fRiNum(fDeltaVFmt(+s.gap.d || 0), `fSetGap(${s.id},'d',this.value)`, 'min="0"'), fDeltaVLabel(), 'Holgura: lo que se mueve la viga antes de tocar el resorte');
          body += `<div class="ri-chips">${chip(s.gap.side !== 'sube', 'toca si la viga baja', `fSetGap(${s.id},'side','baja')`, 'El resorte está abajo: solo empuja hacia arriba')}${chip(s.gap.side === 'sube', 'toca si sube', `fSetGap(${s.id},'side','sube')`, 'El resorte está arriba: solo empuja hacia abajo')}<button type="button" class="sec-add" onclick="fGapToggle(${s.id})">quitar holgura</button></div>`;
          body += '<p class="ri-note">Hasta moverse Δ el resorte no trabaja; después empuja k·(|v| − Δ) y nunca tira. Si la holgura no se cierra, el resultado lo avisa.</p>';
        } else body += `<div class="ri-chips"><button type="button" class="sec-add" onclick="fGapToggle(${s.id})" title="La viga se mueve Δ antes de tocar el resorte; el resorte solo empuja">+ holgura</button></div>`;
      }
      // Asentamiento (apoyo rígido) o desplazamiento de la base del resorte (tensor acortado,
      // holgura que se cierra, error de montaje): la fuerza del resorte es k·(δ − v).
      if (showD && !s.ten) body += fRiF('δ<sub>v</sub>', fRiNum(fDeltaVFmt(s.deltaV || 0), `fSetSettlement(${s.id},'v',this.value)`), fDeltaVLabel(),
                   s.kV != null ? 'Desplazamiento de la base del resorte (+ hacia arriba). Holgura que se cierra: negativo.' : 'Asentamiento del apoyo (+ hacia arriba)');
    }
    if (s.restrictTheta) {
      if (s.kTheta != null) body += fRiF('k<sub>θ</sub>', fRiNum(fSpringKTFromSI(s.kTheta).toFixed(3), `fSetSpringK(${s.id},'t',this.value)`, 'min="0.001" class="spring"'), fSpringKTLabel());
      if (showD) body += fRiF('δ<sub>θ</sub>', fRiNum(fDeltaRFmt(s.deltaTheta || 0), `fSetSettlement(${s.id},'t',this.value)`), fDeltaRLabel(),
                   s.kTheta != null ? 'Giro de la base del resorte (+ antihorario)' : 'Giro impuesto al apoyo (+ antihorario)');
    }
    return `<div class="ri">
      <div class="ri-h"><span class="ri-tag">${n}</span><span class="ri-name">${lb.name}<span class="ri-sub">${lb.react === '—' ? 'sin reacciones' : lb.react}</span></span>
        <button class="del" type="button" onclick="fDelSupport(${s.id})" aria-label="Quitar apoyo ${n}">&#x2715;</button></div>
      ${body}
    </div>`;
  }).join('');
  fUpdateEstado();
}


// Fila del tensor (dentro de la del apoyo): sentido, comportamiento, E, A, L, k y, si se abren, δ₀ y tornillo
function fTenRowHTML(s) {
  const t = s.ten, id = s.id, open = fShowTen.get(id) || new Set();
  const chip = (on, txt, js, title) => `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" onclick="${js}"${title ? ` title="${title}"` : ''}>${txt}</button>`;
  const up = t.up !== false, m = t.mode || 'ambas';
  const fmt = v => { const a = Math.abs(v); return a === 0 ? '0' : (a >= 1e12 || a < 1e-6) ? v.toExponential(4).replace(/\.?0+e/, 'e') : +v.toPrecision(8) + ''; };
  let h = `<div class="ri-chips">${chip(up, '↑ sube al techo', `fSetTenOpt(${id},'up',true)`, 'Tensor colgado del techo')}${chip(!up, '↓ baja al piso', `fSetTenOpt(${id},'up',false)`, 'Puntal o barra al piso')}</div>`;
  h += `<div class="ri-chips">${chip(m === 'tira', 'solo tira (cable)', `fSetTenOpt(${id},'mode','tira')`, 'Si queda comprimido, se afloja: N = 0')}${chip(m === 'empuja', 'solo empuja (apoyado)', `fSetTenOpt(${id},'mode','empuja')`, 'Apoyado sin unir: si quedara traccionado, se despega')}${chip(m === 'ambas', 'tira y empuja (barra)', `fSetTenOpt(${id},'mode','ambas')`, 'Barra unida en los dos extremos')}</div>`;
  h += fRiF('E', fRiTxt(fmt(fEFromSI(+t.E)), `fSetTen(${id},'E',this.value)`), fELabel());
  h += fRiF('A', fRiTxt(fmt(fAreaFromSI(+t.A)), `fSetTen(${id},'A',this.value)`), fUnitLen + '²');
  h += fRiF('L', fRiTxt(fmt(fSpanFromSI(+t.L)), `fSetTen(${id},'L',this.value)`), fUnitSpan, 'Largo del tensor');
  h += fRiF('k', `<input type="text" value="${fmt(fSpringKVFromSI(+s.kV))}" disabled>`, fSpringKVLabel(), 'k = E·A / L');
  const hasD0 = open.has('d0') || Math.abs(+t.d0 || 0) > 0, hasT = open.has('torn') || Math.abs(+t.n || 0) > 0 || Math.abs(+t.paso || 0) > 0;
  const adds = (hasD0 ? '' : `<button type="button" class="sec-add" onclick="fTenOpen(${id},'d0')" title="Montaje (más largo o más corto) o dilatación α·ΔT·L, calculada a mano">+ δ₀ inicial</button>`) +
               (hasT ? '' : `<button type="button" class="sec-add" onclick="fTenOpen(${id},'torn')" title="Vueltas del tornillo del tensor">+ tornillo</button>`);
  if (adds) h += `<div class="ri-chips">${adds}</div>`;
  if (hasD0) {
    h += fRiF('δ<sub>0</sub>', fRiNum(fDeltaVFmt(+t.d0 || 0), `fSetTen(${id},'d0',this.value)`), fDeltaVLabel(), 'Alargamiento inicial: + más largo, − más corto');
    h += `<p class="ri-note">Alargamiento inicial, + si el tensor es más largo de lo que hace falta: error de montaje o dilatación (α·ΔT·L, la calculás vos). <button type="button" class="sec-add" onclick="fTenClose(${id},'d0')">quitar</button></p>`;
  }
  if (hasT) {
    h += fRiF('n', fRiNum(+(+t.n || 0).toPrecision(8), `fSetTen(${id},'n',this.value)`), 'vueltas', '+ aprieta (el tensor se acorta) · − afloja (se alarga)');
    h += fRiF('paso', fRiNum(fDeltaVFmt(+t.paso || 0), `fSetTen(${id},'paso',this.value)`, 'min="0"'), fDeltaVLabel() + '/vuelta', 'Lo que cambia el largo del tensor en una vuelta');
    h += `<p class="ri-note"><b>n &gt; 0 aprieta</b> (se acorta) · <b>n &lt; 0 afloja</b> (se alarga). El paso es lo que cambia el largo en una vuelta (cm/vuelta). Si el dato fuera el paso de la rosca de un torniquete con rosca derecha en un extremo e izquierda en el otro, cada vuelta cambia el largo 2 × ese paso. <button type="button" class="sec-add" onclick="fTenClose(${id},'torn')">quitar</button></p>`;
  }
  if (hasD0 || hasT) {
    const dn = -(+t.n || 0) * (+t.paso || 0), tot = (+t.d0 || 0) + dn;
    h += `<p class="ri-note">${hasT ? `tornillo: ${dn <= 0 ? 'se acorta' : 'se alarga'} <b>${fDeltaVFmt(Math.abs(dn))} ${fDeltaVLabel()}</b> · ` : ''}δ<sub>0</sub> total = <b>${fDeltaVFmt(tot)} ${fDeltaVLabel()}</b></p>`;
  }
  return h;
}

// ── ESTADO DEL MODELO (cartel arriba del panel de datos) ────────
// Grado de hiperestaticidad de la viga recta sin rótulas internas:
//   flexión: incógnitas v y θ (rígidas o elásticas) − 2 ecuaciones (ΣFy, ΣM);
//   axial:   incógnitas u − 1 ecuación (ΣFx), solo si hay alguna u restringida.
// Mecanismo si las restricciones de flexión no impiden los dos movimientos de
// cuerpo rígido (traslación vertical y giro), o si hay carga axial sin u = 0.
function fEstado() {
  if (!fSupports.length) return { cls: 'bad', txt: 'Sin apoyos: la viga es un mecanismo' };
  const L = fGetL();
  const rows = [];
  let nb = 0, nu = 0, nSpring = 0, nTen = 0, settle = false;
  fSupports.forEach(s => {
    if (s.restrictV)     { rows.push([1, (+s.x) - L / 2]); nb++; }
    if (s.restrictTheta) { rows.push([0, 1]); nb++; }
    if (s.restrictU) nu++;
    if (s.ten) nTen++; else if (s.kV != null || s.kTheta != null) nSpring++;
    if ((s.restrictV && Math.abs(+s.deltaV || 0) > 0) || (s.restrictTheta && Math.abs(+s.deltaTheta || 0) > 0)) settle = true;
  });
  let rank = 0;
  if (rows.length) {
    rank = 1;
    const [a, b] = rows[0];
    for (let i = 1; i < rows.length; i++) {
      if (Math.abs(a * rows[i][1] - b * rows[i][0]) > 1e-9 * Math.max(1, L)) { rank = 2; break; }
    }
  }
  if (rank < 2) {
    const falta = nb === 0 ? 'ningún apoyo restringe v ni θ' : 'las restricciones no impiden que la viga se traslade o gire';
    return { cls: 'bad', txt: `Mecanismo: ${falta}` };
  }
  const hasAxial = fLoads.some(l => l.tipo === 'axial' && Math.abs(+l.val || 0) > 0);
  if (hasAxial && nu === 0) return { cls: 'bad', txt: 'Mecanismo axial: hay carga N y ningún apoyo con u = 0' };
  const deg = (nb - 2) + (nu > 0 ? nu - 1 : 0);
  const parts = [deg === 0 ? 'Isostática' : `Hiperestática (grado ${deg})`];
  if (nSpring) parts.push(nSpring === 1 ? '1 apoyo elástico' : `${nSpring} apoyos elásticos`);
  if (nTen) parts.push(nTen === 1 ? '1 tensor' : `${nTen} tensores`);
  if (settle && fSupports.some(sp => !sp.ten && ((sp.restrictV && Math.abs(+sp.deltaV || 0) > 0) || (sp.restrictTheta && Math.abs(+sp.deltaTheta || 0) > 0)))) parts.push('con desplazamientos impuestos');
  if (fLoads.some(l => l.tipo === 'temp')) parts.push('con temperatura');
  if (!fLoads.length && !settle) return { cls: 'warn', txt: parts.join(' · ') + ' · sin cargas' };
  const ct = fContactNote();
  if (ct) return { cls: 'warn', txt: parts.join(' · ') + ' · ' + ct };
  return { cls: 'ok', txt: parts.join(' · ') };
}

// Tensores flojos u holguras que no se cerraron en el último cálculo (si los datos no cambiaron desde entonces)
function fContactNote() {
  const d = fLastSolveData;
  if (!d || !d.contact || !d.contact.some(c => c.slack) || typeof fSolvedSnap === 'undefined' || fSnapState() !== fSolvedSnap) return '';
  const names = fSupportNames();
  return d.contact.filter(c => c.slack).map(c => {
    const s = fSupports.find(q => q.id === c.id); if (!s) return '';
    const n = names.get(c.id), sp = `${fmtSI(fDeltaVFromSI(Math.abs(c.spare)))} ${fDeltaVLabel()}`;
    if (s.ten) {
      const N0 = c.R0 * (s.ten.up === false ? -1 : 1);
      const what = s.ten.mode === 'tira' ? `${s.ten.up === false ? 'el tensor' : 'el cable'} ${n} quedaría comprimido (N = ${fmtSI(fForceFromSI(N0))} ${fForceLabel()} con él puesto): un cable no empuja, se calculó flojo (N = 0)`
                                         : `el puntal ${n} quedaría traccionado (N = ${fmtSI(fForceFromSI(N0))} ${fForceLabel()}): apoyado no tira, se calculó despegado (N = 0)`;
      return `${what}; le sobran ${sp}`;
    }
    return `la holgura del resorte ${n} no se cierra: faltan ${sp} para tocarlo`;
  }).filter(Boolean).join(' · ');
}
function fUpdateEstado() {
  const el = document.getElementById('fEstado');
  if (!el) return;
  const e = fEstado();
  const ico = e.cls === 'ok'
    ? '<path d="M20 6 9 17l-5-5"/>'
    : '<path d="M12 8v5"/><path d="M12 16.5v.5"/><circle cx="12" cy="12" r="9.5"/>';
  el.className = 'estado ' + e.cls;
  el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${ico}</svg><span>${e.txt}</span>`;
}

// Las pestañas Geometría / Cargas se quitaron (panel en una columna); se deja
// la función por si algún enlace viejo o el manual la llama.
function fSwitchTab(name) {
  const id = name === 'loads' ? 'fCLoad' : 'fCSeg';
  const el = document.getElementById(id);
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
}

function fShowErr(m) {
  const e = document.getElementById('fErrBox');
  e.textContent = m;
  e.style.display = m ? 'block' : 'none';
}

// L is derived from segments, not an independent input
function fGetL() {
  if (!fSegs.length) return 1.0;
  return fSegs[fSegs.length-1].xb;
}
function fGetN() { return clampN(document.getElementById('fN'), 40); }

// Update the readonly L display
function fUpdateLDisplay() {
  const el = document.getElementById('fL');
  if (el) el.value = fmtX(fSpanFromSI(fGetL())) + ' ' + fUnitSpan;
}

// ── FLEXION SEGMENTS ──────────────────────────────────────────
// Each segment: { id, xa, xb, secType, b, h, d, E }
// xa is always = xb of previous segment (enforced)
// xb is user-editable — changing it shifts L

function fAddSeg() {
  fPushUndo();
  const id = ++fSid;
  const n = fSegs.length;
  const xa = n > 0 ? fSegs[n-1].xb : 0;
  const xb = +(xa + 1.0).toFixed(4);   // new segment defaults to 1 m length
  fSegs.push({ id, xa, xb, secType:'rect', b:0.05, h:0.10, d:0.05, E: 200e9 }); // E in Pa
  fRenderSegs();
}

function fDelSeg(id) {
  fPushUndo();
  const i = fSegs.findIndex(s => s.id === id);
  if (i < 0 || fSegs.length <= 1) return;
  // Absorb deleted segment into adjacent one
  if (i < fSegs.length - 1) {
    // deleted is not last: next segment takes over its xa
    fSegs[i+1].xa = fSegs[i].xa;
  }
  // if deleted is last: previous segment keeps its xb, L just shrinks
  fSegs.splice(i, 1);
  fSegs[0].xa = 0;
  fUpdateLDisplay();
  fRenderSegs();
}

function fNormalizeSegs() {
  // Ensure chain: each xa = previous xb
  fSegs[0].xa = 0;
  for (let i = 1; i < fSegs.length; i++) fSegs[i].xa = fSegs[i-1].xb;
  fUpdateLDisplay();
}

// Setters con conversión de unidades (display → SI)
function fSetSegDim(id, field, val) {
  fTrackEdit();
  const s = fSegs.find(s => s.id === id);
  if (!s) return;
  s[field] = fLenToSI(val);
}
function fSetSegE(id, val) {
  fTrackEdit();
  const s = fSegs.find(s => s.id === id);
  if (!s) return;
  s.E = fEToSI(val);
}
// E de compresión (material con E distinto a tracción y a compresión; s.E queda como E de tracción)
function fSetSegEc(id, val) {
  fTrackEdit();
  const s = fSegs.find(s => s.id === id);
  if (!s) return;
  s.Ec = fEToSI(val);
}
function fSegBimod(id, on) {
  const s = fSegs.find(s => s.id === id);
  if (!s) return;
  fPushUndo();
  if (on) s.Ec = s.Ec > 0 ? s.Ec : (s.E || 0); else delete s.Ec;
  fRenderSegs(); drawBeamDiagram();
}

function fSetSegBoundary(id, field, val) {
  fTrackEdit();
  const s = fSegs.find(s => s.id === id);
  if (!s) return;
  const v = fSpanToSI(val);   // convert from display span unit to SI (m)
  if (isNaN(v) || v <= 0) return;
  const i = fSegs.indexOf(s);

  if (field === 'xb') {
    // Must be > xa of this segment, and > xa of next (if exists) + epsilon
    const minXb = s.xa + 0.001;
    const newXb = Math.max(v, minXb);
    s.xb = +newXb.toFixed(6);
    // Re-chain: all subsequent xa = previous xb
    for (let j = i+1; j < fSegs.length; j++) {
      fSegs[j].xa = fSegs[j-1].xb;
      // Ensure each segment keeps positive length (push xb if needed)
      if (fSegs[j].xb <= fSegs[j].xa + 0.001) {
        fSegs[j].xb = +(fSegs[j].xa + 0.001).toFixed(6);
      }
    }
  }
  // xa is never directly editable by user (always = previous xb)

  fUpdateLDisplay();
  fRenderSegs();
}

// Compute I (moment of inertia) in m⁴ for a segment
// ── COMPOSITE SECTION HELPERS ─────────────────────────────────
// Each layer: { type, dims..., x_center, y_center, E }
// x_center/y_center = geometric center of the shape in user coords
// Uses transformed section method (method n): n_i = E_i / E_ref

function fInitComposite(s) {
  if (!s.layers) s.layers = [];
  // las capas leídas de un archivo .json no traen id: sin él no se pueden editar ni quitar desde la fila
  s.layers.forEach(l => { if (l.id == null) l.id = Math.random(); });
}

// Auto-arrange: stack layers vertically touching, all centered at x=0
function fCompositeAutoArrange(s) {
  const layers = s.layers || [];
  if (!layers.length) return;
  let y = 0;
  layers.forEach(l => {
    const dims = fLayerDims(l);
    l.x_center = 0;
    l.y_center = y + dims.h / 2;
    y += dims.h;
  });
}

// Bounding box of the composite section in user coords
function fCompositeBounds(layers) {
  if (!layers || !layers.length) return { xMin:-0.05, xMax:0.05, yMin:0, yMax:0.10 };
  let xMin=Infinity, xMax=-Infinity, yMin=Infinity, yMax=-Infinity;
  layers.forEach(l => {
    const dims = fLayerDims(l);
    const xc = l.x_center||0, yc = l.y_center||0;
    xMin = Math.min(xMin, xc - dims.w/2);
    xMax = Math.max(xMax, xc + dims.w/2);
    yMin = Math.min(yMin, yc - dims.h/2);
    yMax = Math.max(yMax, yc + dims.h/2);
  });
  return { xMin, xMax, yMin, yMax };
}

// ── SHEAR HELPERS FOR COMPOSITE ──────────────────────────────

// Effective width b of layer at global height y_global (user coords)
function fLayerWidthAt(lay, y_global) {
  const dims = fLayerDims(lay);
  const yc = lay.y_center || 0;
  if (lay.type === 'rect') return dims.w;
  if (lay.type === 'circ') {
    const r = dims.w / 2, dy = y_global - yc;
    return 2 * Math.sqrt(Math.max(0, r*r - dy*dy));
  }
  const y_loc = y_global - (yc - dims.h/2);   // y from bottom of this layer
  if (lay.type === 'Isym') {
    const tf = lay.tf||0.01, hw = lay.hw||0.10;
    return (y_loc <= tf || y_loc >= tf+hw) ? (lay.bf||0.10) : (lay.tw||0.008);
  }
  if (lay.type === 'Tsec') return y_loc >= (lay.hw||0.10) ? (lay.bf||0.10) : (lay.tw||0.008);
  if (lay.type === 'Tinv') return y_loc <= (lay.tf||0.01) ? (lay.bf||0.10) : (lay.tw||0.008);
  return dims.w;
}

// n · Q*(y_global): transformed first moment of the portion of `lay` ABOVE y_global
// (contribution to Q* for the full composite section at a cut at y_global)
function fLayerQAbove(lay, y_global, yc_global, n) {
  const dims  = fLayerDims(lay);
  const yc_lay = lay.y_center || 0;
  const y_bot  = yc_lay - dims.h / 2;
  const y_top  = yc_lay + dims.h / 2;
  if (y_global >= y_top - 1e-12) return 0;           // layer entirely below cut
  if (y_global <= y_bot + 1e-12)                      // layer entirely above cut
    return n * dims.A * (fLayerCentroidY(lay) - yc_global);   // baricentro (≠ centro en una T)

  // Partial layer
  const y_loc = y_global - y_bot;                     // local y from layer bottom

  if (lay.type === 'rect') {
    const h_ab = y_top - y_global;
    return n * (dims.w * h_ab) * (y_global + h_ab/2 - yc_global);
  }

  if (lay.type === 'circ') {
    const r = dims.w / 2;
    const t  = (y_global - yc_lay) / r;               // −1 to 1
    const sq = Math.sqrt(Math.max(0, 1 - t*t));
    const A_ab = r*r * (Math.PI/2 - t*sq - Math.asin(t));
    if (A_ab < 1e-15) return 0;
    const yc_ab = yc_lay + 2*r**3 * (1 - t*t)**1.5 / (3 * A_ab);
    return n * A_ab * (yc_ab - yc_global);
  }

  // Isym / Tsec / Tinv — sum rectangular sub-pieces above cut
  const pieces = lay.type === 'Isym' ? [
    { y0: 0,                    y1: lay.tf||0.01,                          b: lay.bf||0.10  },
    { y0: lay.tf||0.01,         y1: (lay.tf||0.01)+(lay.hw||0.10),         b: lay.tw||0.008 },
    { y0: (lay.tf||0.01)+(lay.hw||0.10), y1: dims.h,                      b: lay.bf||0.10  }
  ] : lay.type === 'Tsec' ? [
    { y0: 0,                    y1: lay.hw||0.10,                          b: lay.tw||0.008 },
    { y0: lay.hw||0.10,         y1: dims.h,                                b: lay.bf||0.10  }
  ] : /* Tinv */ [
    { y0: 0,                    y1: lay.tf||0.01,                          b: lay.bf||0.10  },
    { y0: lay.tf||0.01,         y1: dims.h,                                b: lay.tw||0.008 }
  ];

  let Q = 0;
  pieces.forEach(p => {
    const lo = Math.max(p.y0, y_loc), hi = p.y1;
    if (lo >= hi) return;
    const yc_piece = y_bot + (lo + hi) / 2;
    Q += n * (p.b * (hi - lo)) * (yc_piece - yc_global);
  });
  return Q;
}

// Numerical scan of τ(y) for simple (non-composite) sections.
// Returns { y_arr, QoB_arr, QoB_max, I }  (same shape as fCompositeShearScan)
// τ(y) = |V| · Q(y) / (I · b(y));  τ_max = |V| · QoB_max / I
function fSimpleShearScan(seg) {
  const type  = seg.secType;
  const props = fSecProps(seg);
  const I     = props.Ix;
  const yc    = props.yc;
  if (!I || !['rect','circ','rectH','circH','Isym','Tsec','Tinv'].includes(type))
    return { y_arr:[], QoB_arr:[], QoB_max:0, I: I || 1 };

  let H;
  if      (type === 'rect')                   H = seg.h || 0.10;
  else if (type === 'circ')                   H = seg.d || 0.05;
  else if (type === 'rectH')                  H = seg.h || 0.20;
  else if (type === 'circH')                  H = seg.d || 0.10;
  else if (type === 'Isym')                   H = 2*(seg.tf||0.01) + (seg.hw||0.10);
  else /* Tsec | Tinv */                      H = (seg.tf||0.01) + (seg.hw||0.10);

  // First moment of a rectangular strip [y0,y1] × width bw above cut y, about yc
  const stripQ = (y, y0, y1, bw) => {
    const lo = Math.max(y, y0), hi = y1;
    if (lo >= hi - 1e-12) return 0;
    return bw * (hi - lo) * ((lo + hi) / 2 - yc);
  };

  const N = 300;
  const y_arr = [], QoB_arr = [];
  let QoB_max = 0;

  for (let i = 0; i <= N; i++) {
    const y = (i / N) * H;
    let Q = 0, b = 0;

    if (type === 'rect') {
      const bw = seg.b || 0.05;
      Q = stripQ(y, 0, H, bw);
      b = bw;

    } else if (type === 'circ') {
      const r    = H / 2;
      const u_sq = Math.max(0, r*r - (y - r)**2);
      Q = 2/3 * u_sq**1.5;
      b = 2 * Math.sqrt(u_sq);

    } else if (type === 'rectH') {
      const bw = seg.b || 0.10, hw = seg.h || 0.20;
      const t  = Math.min(Math.max(seg.t || 0.01, 1e-4), Math.min(bw,hw)/2 - 1e-4);
      const bi = bw - 2*t,  hi = hw - 2*t;
      // Q = outer rect contribution − inner void contribution
      Q = stripQ(y, 0, hw, bw) - (bi > 0 && hi > 0 ? stripQ(y, t, hw - t, bi) : 0);
      // b at cut: full width in flange zones, 2 webs in the void zone
      b = (bi > 0 && hi > 0 && y > t + 1e-9 && y < hw - t - 1e-9) ? 2*t : bw;

    } else if (type === 'circH') {
      const ro   = H / 2;
      const t    = Math.min(Math.max(seg.t || 0.005, 1e-4), ro - 1e-4);
      const ri   = ro - t;
      const uq_o = Math.max(0, ro*ro - (y - ro)**2);
      const uq_i = ri > 0 ? Math.max(0, ri*ri - (y - ro)**2) : 0;
      Q = 2/3 * uq_o**1.5 - (ri > 0 ? 2/3 * uq_i**1.5 : 0);
      b = 2*Math.sqrt(uq_o) - (ri > 0 && uq_i > 0 ? 2*Math.sqrt(uq_i) : 0);

    } else if (type === 'Isym') {
      const tf = seg.tf||0.01, hw = seg.hw||0.10, bf = seg.bf||0.10, tw = seg.tw||0.008;
      Q = stripQ(y, 0, tf, bf) + stripQ(y, tf, tf+hw, tw) + stripQ(y, tf+hw, H, bf);
      b = (y <= tf || y >= tf+hw) ? bf : tw;

    } else if (type === 'Tsec') {
      const tf = seg.tf||0.01, hw = seg.hw||0.10, bf = seg.bf||0.10, tw = seg.tw||0.008;
      Q = stripQ(y, 0, hw, tw) + stripQ(y, hw, H, bf);
      b = y >= hw ? bf : tw;

    } else { // Tinv
      const tf = seg.tf||0.01, hw = seg.hw||0.10, bf = seg.bf||0.10, tw = seg.tw||0.008;
      Q = stripQ(y, 0, tf, bf) + stripQ(y, tf, H, tw);
      b = y <= tf ? bf : tw;
    }

    y_arr.push(y);
    if (b > 1e-10) {
      const QoB = Math.abs(Q) / b;
      QoB_arr.push(QoB);
      if (QoB > QoB_max) QoB_max = QoB;
    } else {
      QoB_arr.push(0);
    }
  }

  return { y_arr, QoB_arr, QoB_max, I };
}

// Numerical scan of τ(y) for composite sections.
// Returns { y_arr, QoB_arr, QoB_max, I_tr }
// τ(y) = |V| · Q*(y) / (I_tr · b(y));  τ_max = |V| · QoB_max / I_tr
function fCompositeShearScan(s) {
  const cp = fCompositeSecProps(s);
  const layers = s.layers || [];
  if (!cp || !cp.Ix || !layers.length)
    return { y_arr:[], QoB_arr:[], QoB_max:0, I_tr:1 };

  const { Ix: I_tr, yc_global, E_ref } = cp;
  const { yMin, yMax } = fCompositeBounds(layers);
  const ns = layers.map(l => (l.E||1) / (E_ref||1));
  const N = 300;

  const y_arr = [], QoB_arr = [];
  let QoB_max = 0;

  for (let i = 0; i <= N; i++) {
    const y = yMin + (i / N) * (yMax - yMin);

    let Q_star = 0;
    layers.forEach((lay, li) => { Q_star += fLayerQAbove(lay, y, yc_global, ns[li]); });

    let b_y = 0;
    layers.forEach(lay => {
      const dims  = fLayerDims(lay);
      const yc_l  = lay.y_center || 0;
      const y_b   = yc_l - dims.h/2, y_t = yc_l + dims.h/2;
      if (y > y_b + 1e-9 && y < y_t - 1e-9) b_y += fLayerWidthAt(lay, y);
    });

    y_arr.push(y);
    if (b_y > 1e-10) {
      const QoB = Math.abs(Q_star) / b_y;
      QoB_arr.push(QoB);
      if (QoB > QoB_max) QoB_max = QoB;
    } else {
      QoB_arr.push(0);
    }
  }
  return { y_arr, QoB_arr, QoB_max, I_tr };
}

// ── LAYER GEOMETRY HELPER ─────────────────────────────────────
// Returns { w, h, A, yc_local, Ix_own, Iy_own }
// w/h = bounding width/height; yc_local = centroid from layer bottom
// y_center es el centro geométrico de la capa (la mitad de su altura); el baricentro de
// una capa T no coincide con él. Antes se usaba y_center como baricentro: con una capa T,
// el eje neutro y las tensiones de la sección compuesta salían mal.
function fLayerCentroidY(lay) {
  const dims = fLayerDims(lay);
  return (lay.y_center || 0) - dims.h / 2 + dims.yc_local;
}

function fLayerDims(lay) {
  if (lay.type === 'rect') {
    const b = lay.b||0.05, h = lay.h||0.10;
    return { w: b, h, A: b*h, yc_local: h/2,
             Ix_own: b*h**3/12, Iy_own: h*b**3/12 };
  }
  if (lay.type === 'circ') {
    const r = (lay.d||0.05)/2;
    return { w: lay.d||0.05, h: lay.d||0.05, A: Math.PI*r**2, yc_local: r,
             Ix_own: Math.PI*r**4/4, Iy_own: Math.PI*r**4/4 };
  }
  if (lay.type === 'Isym') {
    const bf=lay.bf||0.10, tf=lay.tf||0.01, hw=lay.hw||0.10, tw=lay.tw||0.008;
    const H=2*tf+hw, A_fl=bf*tf, A_web=hw*tw, A=2*A_fl+A_web;
    const d_fl=hw/2+tf/2;
    return { w: bf, h: H, A, yc_local: H/2,
             Ix_own: 2*(bf*tf**3/12+A_fl*d_fl**2)+tw*hw**3/12,
             Iy_own: 2*(tf*bf**3/12)+hw*tw**3/12 };
  }
  if (lay.type === 'Tsec') {
    const bf=lay.bf||0.10, tf=lay.tf||0.01, hw=lay.hw||0.10, tw=lay.tw||0.008;
    const H=tf+hw, A_fl=bf*tf, A_web=hw*tw, A=A_fl+A_web;
    const yc_local=(A_web*(hw/2)+A_fl*(hw+tf/2))/A;
    const d_web=yc_local-hw/2, d_fl=(hw+tf/2)-yc_local;
    return { w: bf, h: H, A, yc_local,
             Ix_own: tw*hw**3/12+A_web*d_web**2+bf*tf**3/12+A_fl*d_fl**2,
             Iy_own: tf*bf**3/12+hw*tw**3/12 };
  }
  if (lay.type === 'Tinv') {
    const bf=lay.bf||0.10, tf=lay.tf||0.01, hw=lay.hw||0.10, tw=lay.tw||0.008;
    const H=tf+hw, A_fl=bf*tf, A_web=hw*tw, A=A_fl+A_web;
    const yc_local=(A_fl*(tf/2)+A_web*(tf+hw/2))/A;
    const d_fl=yc_local-tf/2, d_web=(tf+hw/2)-yc_local;
    return { w: bf, h: H, A, yc_local,
             Ix_own: bf*tf**3/12+A_fl*d_fl**2+tw*hw**3/12+A_web*d_web**2,
             Iy_own: tf*bf**3/12+hw*tw**3/12 };
  }
  return { w: 0.05, h: 0.10, A: 0, yc_local: 0.05, Ix_own: 0, Iy_own: 0 };
}

function fAddCompositeLayer(s, type = 'rect') {
  fInitComposite(s);
  const E_default = 200e9;  // Pa
  // Default center: stack above the last layer
  let y_center = 0.05;
  if (s.layers.length) {
    const last = s.layers[s.layers.length - 1];
    const lastDims = fLayerDims(last);
    y_center = (last.y_center||0) + lastDims.h/2 + fLayerDims({type,b:0.05,h:0.10,d:0.05,bf:0.10,tf:0.01,hw:0.10,tw:0.008}).h/2;
  }
  s.layers.push({
    type,
    b:0.05, h:0.10, d:0.05,
    bf:0.10, tf:0.01, hw:0.10, tw:0.008,
    x_center: 0, y_center,
    E: E_default,
    id: Math.random()
  });
}

function fDelCompositeLayer(s, layerId) {
  fInitComposite(s);
  const i = s.layers.findIndex(l => l.id === layerId);
  if (i >= 0) s.layers.splice(i, 1);
}

function fSetCompositeLayerField(segId, layerId, field, val) {
  const s = fSegs.find(x => x.id === segId);
  if (!s) return;
  const layer = (s.layers || []).find(l => l.id === layerId);
  if (!layer) return;
  const v = typeof val === 'string' ? parseSci(val) || +val : val;
  layer[field] = isNaN(v) ? val : v;
}

function fCompositeSecProps(s) {
  fInitComposite(s);
  const layers = s.layers || [];
  if (!layers.length) {
    return { Ix:0, Iy:0, A:0, yc:0, yc_global:0, layers_contribution:[], E_ref:1, H_tot:0, y_min:0 };
  }

  const E_ref = layers[0].E || 1;

  // Step 1: section bounds from layer centers + half-heights
  const bounds = fCompositeBounds(layers);
  const y_min  = bounds.yMin;
  const H_tot  = bounds.yMax - bounds.yMin;

  // Step 2: centroid of transformed section (in global user coords)
  let A_tr = 0, Q_tr = 0;
  const layer_data = [];

  layers.forEach(l => {
    const n    = (l.E || 1) / E_ref;
    const dims = fLayerDims(l);
    const A_l  = dims.A;
    // baricentro de la capa (y_center es su centro geométrico; difieren en una T)
    const yc_l = fLayerCentroidY(l);
    const A_l_tr = A_l * n;
    A_tr += A_l_tr;
    Q_tr += A_l_tr * yc_l;
    layer_data.push({ A_l, yc_l, A_l_tr, n, dims });
  });

  const yc_global = A_tr > 0 ? Q_tr / A_tr : 0;

  // Step 3: Ix/Iy about centroid (parallel-axis theorem)
  let Ix_tr = 0, Iy_tr = 0;
  layer_data.forEach(({ yc_l, A_l_tr, n, dims }) => {
    const d = yc_l - yc_global;
    Ix_tr += n * dims.Ix_own + A_l_tr * d**2;
    Iy_tr += n * dims.Iy_own;
  });

  // yc returned = distance from bottom fiber (y_min) to centroid
  // — keeps compatibility with drawing code that assumes yc is from bottom
  return {
    Ix: Ix_tr, Iy: Iy_tr, A: A_tr,
    yc: yc_global - y_min,   // from bottom fiber (for stress diagrams)
    yc_global,                // in user coords (for overlap/stress per layer)
    layers_contribution: layer_data,
    E_ref, H_tot, y_min
  };
}

// Returns n = E_layer/E_ref for the composite layer that contains y_global.
// If not composite (or no layers), returns 1.
function fNatY(seg, y_global) {
  if (seg.secType === 'drawn') {
    const a = fDrawnAnalysis(seg); if (!a || !a.ok) return 1;
    const w = a.bAt(y_global).w; let best = 1, bw = 0;   // el material más ancho a esa altura
    a.mats.forEach(m => { if (w[m] > bw) { bw = w[m]; best = a.nOf(m); } });
    return best;
  }
  if (seg.secType !== 'composite') return 1;
  const layers = seg.layers || [];
  if (!layers.length) return 1;
  const E_ref = layers[0].E || 1;
  let bestN = (layers[0].E || 1) / E_ref, bestDist = Infinity;
  layers.forEach(lay => {
    const dims = fLayerDims(lay);
    const y_b = (lay.y_center || 0) - dims.h / 2;
    const y_t = (lay.y_center || 0) + dims.h / 2;
    const dist = y_global < y_b ? y_b - y_global : y_global > y_t ? y_global - y_t : 0;
    if (dist < bestDist) { bestDist = dist; bestN = (lay.E || 1) / E_ref; }
  });
  return bestN;
}

// ── SECTION PROPERTIES ────────────────────────────────────────
// Returns { Ix, Iy, A, yc } all in SI (m⁴, m²,  m)
// yc = distance from BOTTOM fiber to centroid (for c = max(yc, h-yc))
// Sections:
//   rect : b × h
//   circ : diameter d
//   Isym : symmetric I — bf (flange width), tf (flange thickness), hw (web height), tw (web thickness)
//          total height H = 2*tf + hw
//   Tsec : T-section — flange on top — bf, tf, hw, tw
//          yc measured from bottom of web
//   Tinv : T inverted — flange on bottom — same params, yc from bottom of flange
//   composite : layered section with method n

function fSecProps(s) {
  // Cache per-solve to avoid recomputing fCompositeShearScan (301 iters) for every element
  if (_fSecCache) {
    const cached = _fSecCache.get(s.id);
    if (cached) return cached;
    const result = _fSecPropsCompute(s);
    _fSecCache.set(s.id, result);
    return result;
  }
  return _fSecPropsCompute(s);
}

function _fSecPropsCompute(s) {
  const type = s.secType || 'rect';

  if (type === 'circ') {
    const r = (s.d || 0.05) / 2;
    const I = Math.PI / 4 * r**4;
    return { Ix: I, Iy: I, A: Math.PI * r**2, yc: r,
             // Para esfuerzo cortante τ = VQ/Ib
             // Para círculo macizo, τ_max = 4V/3A en el eje neutro
             // Q_max = 2r³/3, b = 2r
             Qmax: 2 * r**3 / 3,
             b_for_tau_max: 2 * r
           };
  }

  if (type === 'rect') {
    const b = s.b || 0.05, h = s.h || 0.10;
    return {
      Ix: b * h**3 / 12,
      Iy: h * b**3 / 12,
      A:  b * h,
      yc: h / 2,
      Qmax: b * h**2 / 8,
      b_for_tau_max: b
    };
  }

  if (type === 'rectH') {
    const B = s.b || 0.10,  H = s.h || 0.20;
    const t = Math.min(Math.max(s.t || 0.01, 1e-4), Math.min(B, H) / 2 - 1e-4);
    const bi = B - 2*t,  hi = H - 2*t;
    const Ix = B*H**3/12 - bi*hi**3/12;
    const Iy = H*B**3/12 - hi*bi**3/12;
    const A  = B*H - bi*hi;
    return { Ix, Iy, A, yc: H/2,
             Qmax: B*H**2/8 - bi*hi**2/8,
             b_for_tau_max: 2*t };
  }

  if (type === 'circH') {
    const Ro = (s.d || 0.10) / 2;
    const t  = Math.min(Math.max(s.t || 0.005, 1e-4), Ro - 1e-4);
    const Ri = Ro - t;
    const Ix = Math.PI / 4 * (Ro**4 - Ri**4);
    const A  = Math.PI * (Ro**2 - Ri**2);
    return { Ix, Iy: Ix, A, yc: Ro,
             Qmax: 2/3 * (Ro**3 - Ri**3),
             b_for_tau_max: 2*t };
  }

  if (type === 'Isym') {
    const bf = s.bf || 0.10,  tf = s.tf || 0.01;
    const hw = s.hw || 0.10,  tw = s.tw || 0.008;
    const H  = 2 * tf + hw;
    const A_fl = bf * tf;          // one flange area
    const A_web = hw * tw;
    const A = 2 * A_fl + A_web;
    // Centroid at H/2 by symmetry
    const yc = H / 2;
    // Ix: parallel axis theorem
    const d_fl = hw/2 + tf/2;     // distance flange centroid to neutral axis
    const Ix_fl = bf * tf**3 / 12 + A_fl * d_fl**2;
    const Ix_web = tw * hw**3 / 12;
    const Ix = 2 * Ix_fl + Ix_web;
    // Iy: flanges dominate
    const Iy_fl = tf * bf**3 / 12;
    const Iy_web = hw * tw**3 / 12;
    const Iy = 2 * Iy_fl + Iy_web;
    // Q_max en el eje neutro: ala + semialma (tw·hw²/8 = tw·(hw/2)·(hw/4))
    const Qmax = A_fl * d_fl + tw * hw**2 / 8;
    return { Ix, Iy, A, yc, Qmax, b_for_tau_max: tw };
  }

  if (type === 'Tsec' || type === 'Tinv') {
    const bf = s.bf || 0.10,  tf = s.tf || 0.01;
    const hw = s.hw || 0.10,  tw = s.tw || 0.008;
    const H  = tf + hw;
    const A_fl  = bf * tf;
    const A_web = hw * tw;
    const A     = A_fl + A_web;

    let yc, Qmax, b_for_tau_max; // yc desde la fibra inferior
    if (type === 'Tsec') {
      // Flange on TOP: web bottom = 0, flange top = H
      // y_web_centroid from bottom = hw/2
      // y_fl_centroid from bottom  = hw + tf/2
      yc = (A_web * (hw/2) + A_fl * (hw + tf/2)) / A;
      b_for_tau_max = (yc <= hw) ? tw : bf; // Ancho en el eje neutro
      // Q en el EN calculado desde el lado más pequeño:
      //   EN en el alma (caso típico yc≤hw): Q = tw·yc²/2  (solo el alma bajo el EN)
      //   EN en el ala  (caso raro  yc>hw):  Q = bf·(H−yc)²/2
      Qmax = (yc <= hw) ? tw * yc**2 / 2 : bf * (H - yc)**2 / 2;
    } else {
      // Flange on BOTTOM (Tinv): flange bottom = 0, web top = H
      // y_fl_centroid from bottom = tf/2
      // y_web_centroid from bottom = tf + hw/2
      yc = (A_fl * (tf/2) + A_web * (tf + hw/2)) / A;
      b_for_tau_max = (yc >= tf) ? tw : bf; // Ancho en el eje neutro
      // Q en el EN calculado desde el lado más pequeño:
      //   EN en el alma (caso típico yc≥tf): Q = tw·(H−yc)²/2  (solo el alma sobre el EN)
      //   EN en el ala  (caso raro  yc<tf):  Q = bf·yc²/2
      Qmax = (yc >= tf) ? tw * (H - yc)**2 / 2 : bf * yc**2 / 2;
    }

    // Ix via parallel-axis
    let Ix;
    if (type === 'Tsec') {
      const d_web = yc - hw/2;
      const d_fl  = (hw + tf/2) - yc;
      Ix = tw * hw**3 / 12 + A_web * d_web**2
         + bf * tf**3 / 12 + A_fl  * d_fl**2;
    } else {
      const d_fl  = yc - tf/2;
      const d_web = (tf + hw/2) - yc;
      Ix = bf * tf**3 / 12 + A_fl  * d_fl**2
         + tw * hw**3 / 12 + A_web * d_web**2;
    }

    // Iy (about own vertical centroid — both pieces share same centroid x)
    const Iy_fl  = tf * bf**3 / 12;
    const Iy_web = hw * tw**3 / 12;
    const Iy = Iy_fl + Iy_web;

    // Si el eje neutro cae en el ala (T achatada, alma fina), τ máx no está en el eje neutro
    // sino en el alma, junto a la unión con el ala: ahí b = tw y Q = Q del ala. Se toma el
    // mayor Q/b de los dos puntos. (Antes solo se miraba el eje neutro: con bf = 30, tf = 5,
    // hw = 5, tw = 1 cm, τ máx salía 6,8 veces menor.)
    const Qj = A_fl * Math.abs(type === 'Tsec' ? (hw + tf/2) - yc : yc - tf/2);
    if (Qj / tw > Qmax / b_for_tau_max) { Qmax = Qj; b_for_tau_max = tw; }

    return { Ix, Iy, A, yc, Qmax, b_for_tau_max };
  }

  if (type === 'drawn') {
    const a = fDrawnAnalysis(s);
    if (!a || !a.ok) return { Ix: 0, Iy: 0, A: 0, yc: 0, Qmax: 0, b_for_tau_max: 1, drawnErr: a ? a.err : 'sin contornos' };
    // τ_max = V · (Q*/b)_max / I*  →  Qmax = (Q*/b)_max, b_for_tau_max = 1 (como la compuesta)
    return { Ix: a.I, Iy: a.Iy, A: a.A, yc: a.yc, yc_global: a.ybar, H_tot: a.H, y_min: a.y0, E_ref: a.Eref, Qmax: a.QoBmax, b_for_tau_max: 1, drawn: a };
  }

  if (type === 'composite') {
    const props = fCompositeSecProps(s);
    const scan  = fCompositeShearScan(s);
    // τ_max = V · QoB_max / I_tr  →  equiv. Qmax = QoB_max, b_for_tau_max = 1
    return { ...props, Qmax: scan.QoB_max, b_for_tau_max: 1 };
  }

  // fallback rect
  const b = s.b || 0.05, h = s.h || 0.10;
  return { Ix: b*h**3/12, Iy: h*b**3/12, A: b*h, yc: h/2, Qmax: b*h**2/8, b_for_tau_max: b };
}

// For composite sections EI = E_ref × I_tr (E_ref = layers[0].E, I_tr = fSecProps().Ix).
// s.E is the segment-level E used for simple sections; for composite it may differ from E_ref.
function fERef(s) {
  if (s.secType === 'drawn') { const a = fDrawnAnalysis(s); return a && a.ok ? a.Eref : (s.E || 1); }
  return (s.secType === 'composite' && s.layers && s.layers[0])
    ? (s.layers[0].E || s.E || 1)
    : (s.E || 1);
}
function fGetEI2(s) { return BM.on(s) ? BM.pure(s, 1).EI : fERef(s) * fSecProps(s).Ix; }   // E_t ≠ E_c: EI con tracción abajo (el cálculo usa la de cada elemento)

function fGetEI_at(x) {
  const s = fSegs.find(s => x >= s.xa - 1e-9 && x <= s.xb + 1e-9) || fSegs[fSegs.length-1];
  return fGetEI2(s);
}

function fGetEA_at(x) {
  const s = fSegs.find(s => x >= s.xa - 1e-9 && x <= s.xb + 1e-9) || fSegs[fSegs.length-1];
  return fERef(s) * fSecProps(s).A;
}

// Returns axial force N (SI, N) at position x from last solve
function fGetN_at(x) {
  if (!fLastSolveData || !fLastSolveData.N_elem_arr) return 0;
  const { N_elem_arr, le, nEl } = fLastSolveData;
  const e = fElemAt(x);
  return N_elem_arr[e] || 0;
}

// ── FUERZA RASANTE HELPERS ────────────────────────────────────
// Returns { Q, b_cut } for a cut at y_cut (from bottom of section, m).
// Q = first moment of area ABOVE the cut about the section centroid axis (m³).
// For composite sections uses the transformed section (Q*).
function fGetQcut(seg, y_cut) {
  if (y_cut == null) return { Q: 0, b_cut: 0 };
  const props = fSecProps(seg);
  const type  = seg.secType;
  const yc    = props.yc;
  const I     = props.Ix;

  // ── Composite sections ─────────────────────────────────────
  if (type === 'composite') {
    const cp     = fCompositeSecProps(seg);
    const layers = seg.layers || [];
    const bounds = fCompositeBounds(layers);
    const H      = bounds.yMax - bounds.yMin;
    const y_g    = bounds.yMin + y_cut;   // cut in global composite coords
    if (y_cut < 0 || y_cut > H) return { Q: 0, b_cut: 0 };
    const Q = layers.reduce((sum, lay, li) => {
      const n = cp.layers_contribution[li].n;
      return sum + fLayerQAbove(lay, y_g, cp.yc_global, n);
    }, 0);
    const b_cut = layers.reduce((s, lay) => s + fLayerWidthAt(lay, y_g), 0);
    return { Q: Math.abs(Q), b_cut, I: cp.Ix, yc: cp.yc_global - bounds.yMin };
  }

  // ── Simple sections — analytic or piecewise ────────────────
  let H, localB;
  if (type === 'rect' || type === 'rectH') {
    H = seg.h || 0.10;
    if (type === 'rect') {
      const bw = seg.b || 0.05;
      localB = () => bw;
    } else {
      const bo = seg.b || 0.05, bi = seg.bi || 0.03, hi = seg.hi || 0.06;
      const yi0 = (H - hi) / 2, yi1 = yi0 + hi;
      localB = y => (y >= yi0 - 1e-9 && y <= yi1 + 1e-9) ? (bo - bi) : bo;
    }
  } else if (type === 'circ' || type === 'circH') {
    H = seg.d || 0.05;
    const r = H / 2;
    if (type === 'circ') {
      localB = y => 2 * Math.sqrt(Math.max(0, r*r - (y - r)**2));
    } else {
      const ri = (seg.di || 0) / 2;
      localB = y => {
        const dy = y - r;
        return 2 * (Math.sqrt(Math.max(0, r*r - dy*dy)) - Math.sqrt(Math.max(0, ri*ri - dy*dy)));
      };
    }
  } else if (type === 'Isym') {
    const tf = seg.tf||0.01, hw = seg.hw||0.10, bf = seg.bf||0.10, tw = seg.tw||0.008;
    H = 2*tf + hw;
    localB = y => (y < tf || y > tf + hw) ? bf : tw;
  } else if (type === 'Tsec') {
    const tf = seg.tf||0.01, hw = seg.hw||0.10, bf = seg.bf||0.10, tw = seg.tw||0.008;
    H = tf + hw;
    localB = y => (y > hw) ? bf : tw;
  } else if (type === 'Tinv') {
    const tf = seg.tf||0.01, hw = seg.hw||0.10, bf = seg.bf||0.10, tw = seg.tw||0.008;
    H = tf + hw;
    localB = y => (y < tf) ? bf : tw;
  } else {
    return { Q: 0, b_cut: 0 };
  }

  if (y_cut < 0 || y_cut > H) return { Q: 0, b_cut: 0 };

  // Numerical integration: Q = ∫_{y_cut}^{H} (y−yc)·b(y) dy  (500 strips)
  const N  = 500;
  const dy = H / N;
  let Q = 0;
  for (let i = 0; i < N; i++) {
    const ym = (i + 0.5) * dy;
    if (ym < y_cut) continue;
    Q += localB(ym) * (ym - yc) * dy;
  }
  const b_cut = localB(y_cut);
  return { Q: Math.abs(Q), b_cut, I, yc };
}

// ── RASANTE UI ────────────────────────────────────────────────
function fUpdateRasante() {
  const ycutEl    = document.getElementById('fRasYcutInp');
  const spacingEl = document.getElementById('fRasSpacingInp');
  if (!ycutEl) return;

  // Refresh unit labels
  document.querySelectorAll('.fRasUnitLbl').forEach(el => el.textContent = fUnitLen);

  const ycut_disp    = parseFloat(ycutEl.value);
  const spacing_disp = parseFloat(spacingEl?.value) || 0;
  fRasYcut    = isNaN(ycut_disp) ? null : fLenToSI(ycut_disp);
  fRasSpacing = fLenToSI(spacing_disp);

  fComputeRasante();
}

function fComputeRasante() {
  const card = document.getElementById('fRasCard');
  if (!card || !fLastSolveData) return;
  if (fRasYcut === null) { return; }

  const { V_right, V_left, le, nEl, xN } = fLastSolveData;
  if (!V_right || !V_left) return;

  const q_elem = new Float64Array(nEl);
  for (let e = 0; e < nEl; e++) {
    const xm  = xN ? (xN[e] + xN[e + 1]) / 2 : (e + 0.5) * le;
    const seg  = fSegs.find(s => xm >= s.xa - 1e-9 && xm <= s.xb + 1e-9) || fSegs[fSegs.length-1];
    const { Q, I } = fGetQcut(seg, fRasYcut);
    const V_abs = Math.max(Math.abs(V_right[e]), Math.abs(V_left[e+1]));
    q_elem[e] = (I > 0 && Q > 0) ? V_abs * Q / I : 0;
  }

  const q_max = Math.max(...q_elem);
  const qLabel = fForceLabel() + '/m';
  document.getElementById('fUlRas').textContent = qLabel;

  // Info row
  const infoEl = document.getElementById('fRasInfo');
  if (infoEl) {
    let html = `<span style="color:var(--teal)">q<sub>máx</sub></span> = ${fForceFromSI(q_max).toFixed(3)} ${qLabel}`;
    if (fRasSpacing > 0 && q_max > 0) {
      const F_max = q_max * fRasSpacing;
      html += ` &nbsp;·&nbsp; <span style="color:var(--acc)">F/conector</span> = ${fForceFromSI(F_max).toFixed(3)} ${fForceLabel()} &nbsp;<span style="color:var(--txt3);font-size:9px">(a=${fLenFmt(fRasSpacing)} ${fUnitLen})</span>`;
    }
    infoEl.innerHTML = html;
  }

  const xs_e   = Array.from({length: nEl}, (_, i) => (xN ? (xN[i] + xN[i + 1]) / 2 : (i + 0.5) * le).toFixed(6));
  const disp_q = Array.from(q_elem).map(v => fForceFromSI(v));
  const decQ   = fForceFromSI(q_max) < 0.01 ? 6 : fForceFromSI(q_max) < 1 ? 4 : 3;
  fMkChart('fcRas', xs_e, disp_q, TH.c('teal'), qLabel, true, decQ, false, 0, true);
}

// Total section height (m) at position x — needed for thermal curvature κ_T = α·ΔT/h
function fGetH_at(x) {
  const s = fSegs.find(s => x >= s.xa - 1e-9 && x <= s.xb + 1e-9) || fSegs[fSegs.length-1];
  if (s.secType === 'circ')                         return s.d  || 0.05;
  if (s.secType === 'rect')                         return s.h  || 0.10;
  if (s.secType === 'rectH')                        return s.h  || 0.20;
  if (s.secType === 'circH')                        return s.d  || 0.10;
  if (s.secType === 'Isym')                         return 2*(s.tf||0.01) + (s.hw||0.10);
  if (s.secType === 'Tsec' || s.secType === 'Tinv') return (s.tf||0.01) + (s.hw||0.10);
  if (s.secType === 'composite') {
    const bounds = fCompositeBounds(s.layers || []);
    return (bounds.yMax - bounds.yMin) || 0.10;
  }
  return s.h || 0.10;
}

// ── SEGMENTOS EN FILAS (diseño: S1 · tipo · resumen · tramo; fichas; campos) ──
// Simple: fichas de sección, x_f, dimensiones, E; I y E·I solo de lectura.
// Compuesta: «Compuesta · n capas», miniatura a escala con los colores del visor y una
// tabla de capas (dimensiones, E, de qué altura a qué altura); tocando una capa se abre su
// editor (tipo, dimensiones, centro, E, quitar). Pie: I* con E de referencia e ȳ.
const F_SEC_TYPES = [['rect', 'Rect.', 'Rectangular'], ['rectH', 'Cajón', 'Cajón (rect. hueca)'], ['circ', 'Circ.', 'Circular'], ['circH', 'Tubo', 'Tubo (circ. hueca)'],
                     ['Isym', 'I', 'Perfil I'], ['Tsec', 'T', 'T'], ['Tinv', 'T inv.', 'T invertida'], ['composite', 'Compuesta', 'Compuesta'], ['perfil', 'Perfil', 'Perfil de tabla: I (IPE, HEB, W), IPN, UPN, C, L, tubos'], ['drawn', 'Dibujada ✎', 'Dibujada']];
const F_LAY_TYPES = [['rect', 'Rect.'], ['circ', 'Circ.'], ['Isym', 'I'], ['Tsec', 'T'], ['Tinv', 'T inv.']];
let fLayOpen = {};   // capa abierta por segmento: { segId: layerId }
const fLn = v => fmtX(fLenFromSI(+v || 0));                           // longitud de sección, en su unidad
const fLnIn = v => +fLenFromSI(+v || 0).toFixed(4);
// Medidas que la fila muestra por defecto (y que usa fSecProps) cuando el segmento no las tiene: se guardan
// en el segmento, así lo que se ve, lo que se calcula y lo que controla fValidate es lo mismo
// (antes, al pasar de Rect. a I o T, la fila mostraba bf = 0,1 pero fValidate decía «falta el ancho de ala»).
const F_SEC_SHOWN = {
  rect: { b: 0.05, h: 0.10 }, rectH: { b: 0.10, h: 0.20, t: 0.01 }, circ: { d: 0.05 }, circH: { d: 0.10, t: 0.005 },
  Isym: { bf: 0.10, tf: 0.01, hw: 0.10, tw: 0.008 },
};
F_SEC_SHOWN.Tsec = F_SEC_SHOWN.Tinv = F_SEC_SHOWN.Isym;
function fSecFill(s) {
  const d = F_SEC_SHOWN[s.secType || 'rect']; if (!d) return;
  for (const k in d) if (s[k] == null || s[k] === '' || (typeof s[k] === 'number' && isNaN(s[k]))) s[k] = d[k];
}
function fSegType(id, t) {
  const s = fSegs.find(q => q.id === id); if (!s) return;
  if (t === 'perfil') { if (!(s.secType === 'drawn' && s.tpl)) fTplStart(s); return; }
  if (s.secType === t && !(t === 'drawn' && s.tpl)) return;
  // «Dibujada» sobre un perfil: abre el editor con sus contornos (al aplicar deja de ser perfil)
  if (t === 'drawn' && s.tpl) { SE.open(id); return; }
  // «Dibujada»: sin contornos todavía, abre el editor (el tipo cambia al aplicar)
  if (t === 'drawn' && !(Array.isArray(s.contours) && s.contours.length)) { SE.open(id); return; }
  fPushUndo();
  s.secType = t;
  fSecFill(s);
  if (t === 'composite' && (!s.layers || !s.layers.length))
    s.layers = [{ type: 'rect', b: 0.05, h: 0.10, d: 0.05, bf: 0.10, tf: 0.01, hw: 0.10, tw: 0.008, x_center: 0, y_center: 0.05, E: s.E || 200e9, id: Math.random() }];
  fRenderSegs();
}
// ── Perfil de tabla desde la fila (sin abrir el editor) ──────────────────────
// Es una sección dibujada con la receta guardada: s.tpl = { key (familia de SPL), vals (medidas en mm;
// la pendiente en %), rot (girado 90°) }. Cada cambio rearma los contornos con SPL.build, así todo lo que
// ya sabe calcular una sección dibujada (I, ȳ, σ, τ, lámina) sirve igual. Si se edita en el editor, deja
// de ser perfil (s.tpl se borra al aplicar).
const fTplDefaults = key => { const v = {}; SPL.byKey(key).params.forEach(([k, , d]) => { v[k] = d == null ? '' : d; }); return v; };
// material con ese E en la lista común (se agrega si no está)
function fTplMat(E) {
  let m = fMats.find(q => Math.abs(q.E - E) <= 1e-6 * E);
  if (!m) { let id = 1; while (fMats.some(q => q.id === id)) id++; m = { id, name: E > 150e9 && E < 230e9 ? 'Acero' : E > 60e9 && E < 80e9 ? 'Aluminio' : 'Material ' + id, E, alpha: 12e-6, ref: !fMats.length }; fMats.push(m); }
  return m.id;
}
// los materiales que ya no usa ningún segmento se quitan de la lista
function fTplPruneMats() {
  const used = new Set(); fSegs.forEach(q => { if (q.secType === 'drawn') (q.contours || []).forEach(c => used.add(c.mat)); });
  fMats = fMats.filter(m => used.has(m.id));
  if (fMats.length && !fMats.some(m => m.ref)) fMats[0].ref = true;
}
// arma los contornos (SI) desde la receta; null si las medidas no dan una sección (el error queda en s._tplErr)
function fTplApply(s) {
  const t = s.tpl, b = SPL.build(t.key, t.vals, { rot: !!t.rot, mm: 1 });
  if (b.err) return b.err;
  const mat = fTplMat(+s.E || 200e9), k = 1e-3;
  s.contours = b.contours.map((c, i) => c.kind === 'circ'
    ? { id: i + 1, mat: c.hole ? 'hueco' : mat, kind: 'circ', cx: c.cx * k, cy: c.cy * k, r: c.r * k }
    : { id: i + 1, mat: c.hole ? 'hueco' : mat, kind: 'poly', pts: c.pts.map(q => q.a ? { x: q.x * k, y: q.y * k, a: q.a } : { x: q.x * k, y: q.y * k }) });
  fTplPruneMats();
  return '';
}
function fTplStart(s) {
  fPushUndo();
  if (!(+s.E > 0)) s.E = 200e9;
  const prev = s.secType;
  s.tpl = { key: 'Ipar', vals: fTplDefaults('Ipar'), rot: false };
  s.secType = 'drawn';
  const e = fTplApply(s);
  if (e) { s.secType = prev; delete s.tpl; fShowErr(e); }
  delete fTplErr[s.id];
  fRenderSegs();
}
const fTplErr = {};   // error de la última medida escrita (por segmento; solo interfaz)
function fTplFam(id, key) {
  const s = fSegs.find(q => q.id === id); if (!s || !s.tpl || !SPL.byKey(key) || s.tpl.key === key) return;
  fPushUndo();
  s.tpl = { key, vals: fTplDefaults(key), rot: !!s.tpl.rot };
  delete fTplErr[id];
  fTplApply(s); fRenderSegs();
}
function fTplRot(id) {
  const s = fSegs.find(q => q.id === id); if (!s || !s.tpl) return;
  fPushUndo(); s.tpl.rot = !s.tpl.rot; fTplApply(s); fRenderSegs();
}
// medida escrita en la unidad de sección (o % para la pendiente); si no da una sección, no se aplica
function fTplVal(id, k, raw) {
  const s = fSegs.find(q => q.id === id); if (!s || !s.tpl) return;
  const par = SPL.byKey(s.tpl.key).params.find(q => q[0] === k); if (!par) return;
  const str = String(raw).trim(), v = parseSci(str);
  const nv = par[3] === '%' ? (str === '' && s.tpl.key === 'Upn' ? '' : v) : fLenToSI(v) * 1000;
  if (nv !== '' && !isFinite(nv)) { fTplErr[id] = 'Ese valor no es un número.'; fRenderSegs(); return; }
  const old = s.tpl.vals[k];
  fTrackEdit();
  s.tpl.vals[k] = nv === '' ? '' : +(+nv).toPrecision(10);
  const e = fTplApply(s);
  if (e) { s.tpl.vals[k] = old; fTplApply(s); fTplErr[id] = e; } else delete fTplErr[id];
  fRenderSegs();
}
function fTplE(id, Eu) {
  const s = fSegs.find(q => q.id === id); if (!s || !s.tpl || !(Eu > 0)) return;
  fTrackEdit(); s.E = fEToSI(Eu); fTplApply(s); fRenderSegs();
}
// botones de familia: dibujo chico + nombre
// «I alas paralelas 300 × 150 × 7,1 × 10,7 mm» (sin radios ni pendiente)
function fTplDesc(s) {
  const f = s.tpl && SPL.byKey(s.tpl.key); if (!f) return '';
  const d = f.params.filter(([k, , , u]) => u !== '%' && !/^r/.test(k)).map(([k]) => fmtX(+s.tpl.vals[k] || 0)).join(' × ');
  return `${f.name} ${d} mm${s.tpl.rot ? ' (girado 90°)' : ''}`;
}
const F_TPL_SHORT = { Ipar: 'IPE · HEB · W', Ipn: 'IPN', Upn: 'UPN', Ucf: 'C en frío', L: 'L', Trect: 'Tubo rect.', Tcirc: 'Caño' };
const F_TPL_SYM = { tw: 't<sub>w</sub>', tf: 't<sub>f</sub>', r1: 'r<sub>1</sub>', r2: 'r<sub>2</sub>', ri: 'r<sub>i</sub>', ro: 'r<sub>o</sub>', s: 'pend.' };
const _fTplIco = {};
function fTplIcon(key) {
  if (_fTplIco[key]) return _fTplIco[key];
  const b = SPL.build(key, fTplDefaults(key), { mm: 1 }); if (b.err) return '';
  const cs = b.contours, W = 30, H = 24, pad = 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  cs.forEach(c => { const q = SG.bounds(c); x0 = Math.min(x0, q.x0); y0 = Math.min(y0, q.y0); x1 = Math.max(x1, q.x1); y1 = Math.max(y1, q.y1); });
  const sc = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (y1 - y0)), ox = W / 2 - (x0 + x1) / 2 * sc, oy = H / 2 + (y0 + y1) / 2 * sc;
  const d = cs.map(c => c.kind === 'circ'
    ? `M${(ox + (c.cx + c.r) * sc).toFixed(1)},${(oy - c.cy * sc).toFixed(1)}a${(c.r * sc).toFixed(1)},${(c.r * sc).toFixed(1)} 0 1 0 ${(-2 * c.r * sc).toFixed(1)},0a${(c.r * sc).toFixed(1)},${(c.r * sc).toFixed(1)} 0 1 0 ${(2 * c.r * sc).toFixed(1)},0Z`
    : 'M' + SG.polyline(c, Math.PI / 12).map(([x, y]) => (ox + x * sc).toFixed(1) + ',' + (oy - y * sc).toFixed(1)).join('L') + 'Z').join('');
  return (_fTplIco[key] = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}" fill-rule="evenodd" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1"/></svg>`);
}

// Capas (con paso de Deshacer; antes no guardaban ninguno)
function fLayAdd(segId, type) { const s = fSegs.find(q => q.id === segId); if (!s) return; fPushUndo(); fAddCompositeLayer(s, type); fLayOpen[segId] = s.layers[s.layers.length - 1].id; fRenderSegs(); }
function fLayDel(segId, layId) { const s = fSegs.find(q => q.id === segId); if (!s || (s.layers || []).length < 2) return; fPushUndo(); fDelCompositeLayer(s, layId); delete fLayOpen[segId]; fRenderSegs(); }
function fLaySet(segId, layId, field, v) { fTrackEdit(); fSetCompositeLayerField(segId, layId, field, v); fRenderSegs(); }
function fLayType(segId, layId, t) { const s = fSegs.find(q => q.id === segId), l = s && (s.layers || []).find(q => q.id === layId); if (!l || l.type === t) return; fPushUndo(); l.type = t; fRenderSegs(); }
function fLayArrange(segId) { const s = fSegs.find(q => q.id === segId); if (!s) return; fPushUndo(); fCompositeAutoArrange(s); fRenderSegs(); }
function fLayToggle(segId, layId) { fLayOpen[segId] = fLayOpen[segId] === layId ? null : layId; fRenderSegs(); }
// Miniatura de la sección compuesta (SVG, colores del tema)
function fLayThumb(s, props) {
  const L = s.layers || [], bd = fCompositeBounds(L), W = 64, H = 64, pad = 3;
  const sc = Math.min((W - 2 * pad) / Math.max(bd.xMax - bd.xMin, 1e-9), (H - 2 * pad) / Math.max(bd.yMax - bd.yMin, 1e-9));
  const ox = W / 2 - (bd.xMin + bd.xMax) / 2 * sc, oy = H / 2 + (bd.yMin + bd.yMax) / 2 * sc;
  const X = x => (ox + x * sc).toFixed(1), Y = y => (oy - y * sc).toFixed(1), o = [];
  const R = (x0, y0, w, h, c) => o.push(`<rect x="${X(x0)}" y="${Y(y0 + h)}" width="${(w * sc).toFixed(1)}" height="${(h * sc).toFixed(1)}" style="fill:var(--${c});fill-opacity:.35;stroke:var(--txt2);stroke-width:1"/>`);
  L.forEach((l, i) => {
    const c = F_LAYER_PAL_M[i % F_LAYER_PAL_M.length], d = fLayerDims(l), xc = l.x_center || 0, y0 = (l.y_center || 0) - d.h / 2;
    if (l.type === 'circ') o.push(`<circle cx="${X(xc)}" cy="${Y(y0 + d.h / 2)}" r="${(d.w / 2 * sc).toFixed(1)}" style="fill:var(--${c});fill-opacity:.35;stroke:var(--txt2);stroke-width:1"/>`);
    else if (l.type === 'Isym') { const bf = l.bf || 0.10, tf = l.tf || 0.01, hw = l.hw || 0.10, tw = l.tw || 0.008; R(xc - bf / 2, y0, bf, tf, c); R(xc - tw / 2, y0 + tf, tw, hw, c); R(xc - bf / 2, y0 + tf + hw, bf, tf, c); }
    else if (l.type === 'Tsec' || l.type === 'Tinv') { const bf = l.bf || 0.10, tf = l.tf || 0.01, hw = l.hw || 0.10, tw = l.tw || 0.008;
      if (l.type === 'Tinv') { R(xc - bf / 2, y0, bf, tf, c); R(xc - tw / 2, y0 + tf, tw, hw, c); } else { R(xc - tw / 2, y0, tw, hw, c); R(xc - bf / 2, y0 + hw, bf, tf, c); } }
    else R(xc - d.w / 2, y0, d.w, d.h, c);
  });
  if (props && isFinite(props.yc_global)) o.push(`<line x1="1" x2="${W - 1}" y1="${Y(props.yc_global)}" y2="${Y(props.yc_global)}" style="stroke:var(--acc);stroke-width:1;stroke-dasharray:3 2"/>`);
  return `<svg class="lay-thumb" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${o.join('')}</svg>`;
}
const F_LAYER_PAL_M = ['blue', 'orange', 'teal', 'purple', 'acc', 'red'];   // = F_LAYER_PAL del visor (flexion-view.js)
function fLayDimTxt(l) {
  const H = fLayerDims(l).h;
  if (l.type === 'circ') return `Ø ${fLn(l.d || 0.05)}`;
  if (l.type === 'Isym') return `I ${fLn(l.bf || 0.10)} × ${fLn(H)}`;
  if (l.type === 'Tsec' || l.type === 'Tinv') return `${l.type === 'Tinv' ? 'T inv.' : 'T'} ${fLn(l.bf || 0.10)} × ${fLn(H)}`;
  return `${fLn(l.b || 0.05)} × ${fLn(l.h || 0.10)}`;
}
// Sección dibujada: análisis (con memoria) y miniatura
function fDrawnAnalysis(s) {
  if (!s || !Array.isArray(s.contours) || !s.contours.length) return null;
  return SG.analyzeMemo(s.contours.map((c, i) => ({ ...c, label: 'C' + (i + 1) })), fMats);
}
function fDrawnThumb(s, a) {
  const cs = s.contours || [], W = 64, H = 64, pad = 4;
  if (!cs.length) return `<svg class="lay-thumb" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"></svg>`;
  const B = cs.map(SG.bounds), x0 = Math.min(...B.map(b => b.x0)), x1 = Math.max(...B.map(b => b.x1)), y0 = Math.min(...B.map(b => b.y0)), y1 = Math.max(...B.map(b => b.y1));
  const sc = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1e-9), (H - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const ox = W / 2 - (x0 + x1) / 2 * sc, oy = H / 2 + (y0 + y1) / 2 * sc;
  const dep = cs.map((c, i) => { let d = 0, p = a && a.ok ? a.parent[i] : -1; while (p >= 0 && d < 50) { d++; p = a.parent[p]; } return d; });
  const o = cs.map((c, i) => i).sort((p, q) => dep[p] - dep[q]).map(i => {
    const c = cs[i], hole = c.mat === 'hueco', k = Math.max(0, fMats.findIndex(m => m.id === c.mat));
    const sty = hole ? 'fill:var(--bg);stroke:var(--txt3);stroke-width:1;stroke-dasharray:2 2' : `fill:var(--${F_LAYER_PAL_M[k % F_LAYER_PAL_M.length]});fill-opacity:.35;stroke:var(--txt2);stroke-width:1`;
    if (c.kind === 'circ') return `<circle cx="${(ox + c.cx * sc).toFixed(1)}" cy="${(oy - c.cy * sc).toFixed(1)}" r="${(c.r * sc).toFixed(1)}" style="${sty}"/>`;
    const pts = SG.polyline(c, Math.PI / 18).map(([x, y]) => (ox + x * sc).toFixed(1) + ',' + (oy - y * sc).toFixed(1)).join(' ');
    return `<polygon points="${pts}" style="${sty}"/>`;
  });
  if (a && a.ok) { const yy = (oy - a.ybar * sc).toFixed(1); o.push(`<line x1="1" x2="${W - 1}" y1="${yy}" y2="${yy}" style="stroke:var(--acc);stroke-width:1;stroke-dasharray:3 2"/>`); }
  return `<svg class="lay-thumb" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${o.join('')}</svg>`;
}
function fSegSummary(s, props) {
  const t = s.secType, u = fUnitLen;
  const E = BM.on(s) ? `E ${fmtX(fEFromSI(s.E || 0))} / ${fmtX(fEFromSI(s.Ec || 0))} ${fELabel()} (tracc. / compr.)` : `E ${fmtX(fEFromSI(s.E || 0))} ${fELabel()}`;
  let name = (F_SEC_TYPES.find(q => q[0] === t) || [, , 'Rectangular'])[2], g;
  if (t === 'circ') g = `Ø ${fLn(s.d || 0.05)} ${u}`;
  else if (t === 'rectH') g = `${fLn(s.b || 0.10)} × ${fLn(s.h || 0.20)} · e ${fLn(s.t || 0.01)} ${u}`;
  else if (t === 'circH') g = `Ø ${fLn(s.d || 0.10)} · e ${fLn(s.t || 0.005)} ${u}`;
  else if (t === 'Isym' || t === 'Tsec' || t === 'Tinv') g = `${fLn(s.bf || 0.10)} × ${fLn(t === 'Isym' ? 2 * (s.tf || 0.01) + (s.hw || 0.10) : (s.tf || 0.01) + (s.hw || 0.10))} ${u}`;
  else if (t === 'composite') { const n = (s.layers || []).length, bd = fCompositeBounds(s.layers || []);
    name = `Compuesta · ${n} capa${n === 1 ? '' : 's'}`; g = `${fLn(bd.xMax - bd.xMin)} × ${fLn(bd.yMax - bd.yMin)} ${u}`; }
  else if (t === 'drawn' && s.tpl && SPL.byKey(s.tpl.key)) { const a = fDrawnAnalysis(s), f = SPL.byKey(s.tpl.key);
    name = `Perfil · ${f.name}${s.tpl.rot ? ' (girado)' : ''}`; g = (a && a.ok ? `${fLn(a.W)} × ${fLn(a.H)} ${u}` : 'con errores') + ` · E ${fmtX(fEFromSI(s.E || 0))} ${fELabel()}`; }
  else if (t === 'drawn') { const n = (s.contours || []).length, a = fDrawnAnalysis(s);
    name = `Dibujada · ${n} contorno${n === 1 ? '' : 's'}`; g = a && a.ok ? `${fLn(a.W)} × ${fLn(a.H)} ${u}` : 'con errores'; }
  else g = `${fLn(s.b || 0.05)} × ${fLn(s.h || 0.10)} ${u}`;
  return { name, det: t === 'composite' || t === 'drawn' ? g : `${g} · ${E}`, at: `${fmtX(fSpanFromSI(s.xa))} → ${fmtX(fSpanFromSI(s.xb))} ${fUnitSpan}` };
}
function fRenderSegs() {
  const cont = document.getElementById('fCSeg');
  if (!cont) return;
  const lu = fUnitLen, l4 = Math.pow(fLenToSI(1), 4), l2 = Math.pow(fLenToSI(1), 2);
  fSegs.forEach(fSecFill);   // archivos y enlaces viejos que no traen alguna medida (misma regla que la fila)
  cont.innerHTML = fSegs.map((s, i) => {
    const t = s.secType, comp = t === 'composite';
    if (comp) fInitComposite(s);
    const props = fSecProps(s);
    const tSel = t === 'drawn' && s.tpl ? 'perfil' : t;
    const chips = F_SEC_TYPES.map(([id, txt, full]) => `<button type="button" class="chip${tSel === id ? ' on' : ''}" aria-pressed="${tSel === id}" title="${full}" onclick="fSegType(${s.id},'${id}')">${txt}</button>`).join('');
    const dIn = (field, sym, val) => fRiF(sym, `<input type="number" inputmode="decimal" value="${fLnIn(val)}" step="any" min="0" aria-label="${sym.replace(/<[^>]+>/g, '')} del segmento ${i + 1}" onchange="fSetSegDim(${s.id},'${field}',this.value);fRenderSegs()">`, lu);
    let body = '';
    const xf = fRiF('x<sub>f</sub>', `<input type="number" inputmode="decimal" value="${+fSpanFromSI(s.xb).toFixed(4)}" step="any" aria-label="x final del segmento ${i + 1}" onchange="fSetSegBoundary(${s.id},'xb',this.value)">`, fUnitSpan);
    const ro = (sym, val, unit, title) => fRiF(sym, `<input type="text" value="${val}" disabled>`, unit, title);
    if (t === 'drawn' && s.tpl && SPL.byKey(s.tpl.key)) {
      const a = fDrawnAnalysis(s), f = SPL.byKey(s.tpl.key), v = s.tpl.vals;
      const fams = SPL.FAM.map(q => `<button type="button" class="chip tpl-f${q.key === f.key ? ' on' : ''}" aria-pressed="${q.key === f.key}" title="${q.name} · ${q.sub}" onclick="fTplFam(${s.id},'${q.key}')">${fTplIcon(q.key)}<span>${F_TPL_SHORT[q.key] || q.key}</span></button>`).join('');
      const rule = f.key === 'Upn' ? SPL.upnRule(+v.h || 0) : null;
      const pIn = f.params.map(([k, lab, , un]) => {
        const pct = un === '%', val = v[k] === '' ? '' : pct ? +v[k] : +fLenFromSI(+v[k] / 1000).toPrecision(6);
        const sym = F_TPL_SYM[k] || k;
        return fRiF(sym, fRiTxt(val, `fTplVal(${s.id},'${k}',this.value)`, `aria-label="${lab} del segmento ${i + 1}"${pct && f.key === 'Upn' ? ` placeholder="auto: ${rule.s}"` : ''}`), pct ? '%' : lu, lab);
      }).join('');
      const err = fTplErr[s.id];
      body = xf + `<div class="ri-chips tpl-fams">${fams}</div>` +
        `<p class="ri-note">${escHtml(f.name)} · medidas de un ${escHtml(f.typical)}: cambialas por las de tu perfil (tabla del fabricante).</p>` +
        `<div class="lay-box">${fDrawnThumb(s, a)}<div class="drw-side"><div class="ri-chips"><button type="button" class="chip${s.tpl.rot ? ' on' : ''}" aria-pressed="${!!s.tpl.rot}" onclick="fTplRot(${s.id})" title="Gira el perfil 90°: flexión respecto del eje débil (o el alma horizontal en un U o un L)">Girar 90°</button></div>
          <button type="button" class="chip-add drw-ed" onclick="SE.open(${s.id})" title="Abre el editor de secciones con este perfil (al aplicar pasa a ser una sección dibujada)">Editar en el editor ✎</button></div></div>` +
        pIn + fRiF('E', fRiTxt(+fEFromSI(s.E || 0).toPrecision(6), `fTplE(${s.id},parseSci(this.value))`, `aria-label="E del segmento ${i + 1}"`), fELabel()) +
        (err ? `<p class="ri-note ri-warn">⚠ ${escHtml(err)} Se mantiene la medida anterior.</p>` : '') +
        (a && a.ok
          ? ro('I', fmtSI(a.I / l4), lu + '⁴', 'Momento de inercia respecto del eje neutro (horizontal, por el baricentro)') + ro('E·I', fmtSI(fForceFromSI(a.Eref * a.I)), fForceLabel() + '·m²') +
            `<p class="ri-note">A = ${fmtSI(a.A / l2)} ${lu}² · ȳ = ${fLn(a.yc)} ${lu} desde abajo · c = ${fLn(a.y1 - a.ybar)} / ${fLn(a.ybar - a.y0)} ${lu}${rule && v.s === '' ? ` · pendiente ${rule.s} % (tf a ${rule.at})` : ''} · ${escHtml(f.note)}</p>`
          : `<p class="ri-note ri-warn">⚠ ${escHtml(a ? a.err : 'Sección sin contornos.')}</p>`);
    } else if (t === 'drawn') {
      const a = fDrawnAnalysis(s);
      const used = a && a.ok ? a.mats : [...new Set((s.contours || []).map(c => c.mat).filter(m => m !== 'hueco'))];
      const matTxt = used.map(id => { const m = fMats.find(q => q.id === id); return m ? `<span class="lay-i"><span class="dot" style="background:var(--${F_LAYER_PAL_M[Math.max(0, fMats.indexOf(m)) % F_LAYER_PAL_M.length]})"></span>M${id} · ${escHtml(m.name || '')} · ${fmtX(fEFromSI(m.E))} ${fELabel()}${a && a.ok && a.refId === id && used.length > 1 ? ' · ref.' : ''}</span>` : ''; }).join('');
      body = xf + `<div class="lay-box">${fDrawnThumb(s, a)}<div class="drw-side"><div class="drw-mats">${matTxt}</div>
          <button type="button" class="chip-add drw-ed" onclick="SE.open(${s.id})">Editar sección ✎</button></div></div>` +
        (a && a.ok
          ? ro(used.length > 1 ? 'I*' : 'I', fmtSI(a.I / l4), lu + '⁴', used.length > 1 ? 'Momento de inercia de la sección transformada respecto del eje neutro' : 'Momento de inercia respecto del eje neutro') + ro('E·I', fmtSI(fForceFromSI(a.Eref * a.I)), fForceLabel() + '·m²') +
            (a.pieces > 1 && typeof SE !== 'undefined' ? `<p class="ri-note pz-row">${SE.pzShort(a.pieces, `SE.piezas(${s.id})`)}</p>` : '') +
            `<p class="ri-note">A${used.length > 1 ? '*' : ''} = ${fmtSI(a.A / l2)} ${lu}² · ȳ = ${fLn(a.yc)} ${lu} desde abajo · c = ${fLn(a.y1 - a.ybar)} / ${fLn(a.ybar - a.y0)} ${lu}${used.length > 1 ? ` · E ref. ${fmtX(fEFromSI(a.Eref))} ${fELabel()}` : ''}</p>`
          : `<p class="ri-note ri-warn">⚠ ${escHtml(a ? a.err : 'Sección sin contornos.')} Abrí el editor para corregirla.</p>`);
    } else if (!comp) {
      let dims;
      if (t === 'circ') dims = dIn('d', 'd', s.d || 0.05);
      else if (t === 'rectH') dims = dIn('b', 'B', s.b || 0.10) + dIn('h', 'H', s.h || 0.20) + dIn('t', 'e', s.t || 0.01);
      else if (t === 'circH') dims = dIn('d', 'D', s.d || 0.10) + dIn('t', 'e', s.t || 0.005);
      else if (t === 'Isym' || t === 'Tsec' || t === 'Tinv') dims = dIn('bf', 'b<sub>f</sub>', s.bf || 0.10) + dIn('tf', 't<sub>f</sub>', s.tf || 0.01) + dIn('hw', 'h<sub>w</sub>', s.hw || 0.10) + dIn('tw', 't<sub>w</sub>', s.tw || 0.008);
      else dims = dIn('b', 'b', s.b || 0.05) + dIn('h', 'h', s.h || 0.10);
      const bim = BM.on(s);
      const eIn = bim
        ? fRiF('E<sub>t</sub>', fRiTxt(+fEFromSI(s.E || 0).toPrecision(6), `fSetSegE(${s.id},parseSci(this.value));fRenderSegs()`, `aria-label="E de tracción del segmento ${i + 1}"`), fELabel(), 'Módulo de elasticidad a tracción') +
          fRiF('E<sub>c</sub>', fRiTxt(+fEFromSI(s.Ec || 0).toPrecision(6), `fSetSegEc(${s.id},parseSci(this.value));fRenderSegs()`, `aria-label="E de compresión del segmento ${i + 1}"`), fELabel(), 'Módulo de elasticidad a compresión')
        : fRiF('E', fRiTxt(+fEFromSI(s.E || 0).toPrecision(6), `fSetSegE(${s.id},parseSci(this.value));fRenderSegs()`, `aria-label="E del segmento ${i + 1}"`), fELabel());
      const bimBtn = `<button type="button" class="lnk lnk-neu" onclick="fSegBimod(${s.id},${!bim})">${bim ? 'Usar un solo E' : 'E distinto a tracción y a compresión'}</button>`;
      const H = t === 'circ' ? (s.d || 0.05) : t === 'circH' ? (s.d || 0.10) : t === 'Isym' ? 2 * (s.tf || 0.01) + (s.hw || 0.10) : (t === 'Tsec' || t === 'Tinv') ? (s.tf || 0.01) + (s.hw || 0.10) : (s.h || 0.10);
      const c = Math.max(H - props.yc, props.yc);
      if (bim) {
        // eje neutro y E·I según qué lado tracciona (M > 0 tracciona abajo)
        const pp = BM.pure(s, 1), pn = BM.pure(s, -1);
        body = xf + dims + eIn +
          ro('E·I <sub>M+</sub>', fmtSI(fForceFromSI(pp.EI)), fForceLabel() + '·m²', 'Rigidez con M > 0 (tracción abajo)') +
          ro('E·I <sub>M−</sub>', fmtSI(fForceFromSI(pn.EI)), fForceLabel() + '·m²', 'Rigidez con M < 0 (tracción arriba)') +
          `<p class="ri-note">Eje neutro (flexión simple): ${fLn(pp.yn)} ${lu} desde abajo con M > 0, ${fLn(pn.yn)} ${lu} con M < 0 (centroide ȳ = ${fLn(props.yc)} ${lu}). La rigidez de cada tramo de la viga depende del signo de M y, con N, de su valor: el cálculo se repite hasta que no cambia. · ${bimBtn}</p>`;
      } else {
        body = xf + dims + eIn + ro('I', fmtSI(props.Ix / l4), lu + '⁴', 'Momento de inercia respecto del eje neutro') +
          ro('E·I', fmtSI(fForceFromSI((s.E || 0) * props.Ix)), fForceLabel() + '·m²') +
          `<p class="ri-note">A = ${fmtSI(props.A / l2)} ${lu}² · ȳ = ${fLn(props.yc)} ${lu} desde abajo · c = ${fLn(c)} ${lu}${t === 'Tsec' || t === 'Tinv' || t === 'Isym' ? ` · I<sub>y</sub> = ${fmtSI(props.Iy / l4)} ${lu}⁴` : ''} · ${bimBtn}</p>`;
      }
    } else {
      const L = s.layers, bd = fCompositeBounds(L), Eref = props.E_ref || (L[0] || {}).E || 1, open = fLayOpen[s.id];
      const rows = L.map((l, li) => {
        const d = fLayerDims(l), yb = (l.y_center || 0) - d.h / 2 - bd.yMin, on = open === l.id;
        const row = `<button type="button" class="lay-row${on ? ' on' : ''}" aria-expanded="${on}" onclick="fLayToggle(${s.id},${l.id})">
            <span class="lay-i"><span class="dot" style="background:var(--${F_LAYER_PAL_M[li % F_LAYER_PAL_M.length]})"></span>${li + 1}</span>
            <span>${fLayDimTxt(l)} ${lu}</span><span>${fmtX(fEFromSI(l.E || 0))} ${fELabel()}</span><span class="lay-y">${fLn(yb)} → ${fLn(yb + d.h)} ${lu}</span></button>`;
        if (!on) return row;
        const lIn = (field, sym, val) => fRiF(sym, `<input type="number" inputmode="decimal" value="${fLnIn(val)}" step="any" aria-label="${sym.replace(/<[^>]+>/g, '')} de la capa ${li + 1}" onchange="fLaySet(${s.id},${l.id},'${field}',fLenToSI(this.value))">`, lu);
        const tch = F_LAY_TYPES.map(([id, txt]) => `<button type="button" class="chip${l.type === id ? ' on' : ''}" aria-pressed="${l.type === id}" onclick="fLayType(${s.id},${l.id},'${id}')">${txt}</button>`).join('');
        const ld = l.type === 'circ' ? lIn('d', 'd', l.d || 0.05) : l.type === 'rect' ? lIn('b', 'b', l.b || 0.05) + lIn('h', 'h', l.h || 0.10)
          : lIn('bf', 'b<sub>f</sub>', l.bf || 0.10) + lIn('tf', 't<sub>f</sub>', l.tf || 0.01) + lIn('hw', 'h<sub>w</sub>', l.hw || 0.10) + lIn('tw', 't<sub>w</sub>', l.tw || 0.008);
        return row + `<div class="lay-ed">
            <div class="ri-chips">${tch}</div>
            ${ld}${lIn('x_center', 'x<sub>c</sub>', l.x_center || 0)}${lIn('y_center', 'y<sub>c</sub>', l.y_center || 0)}
            ${fRiF('E', fRiTxt(+fEFromSI(l.E || 0).toPrecision(6), `fLaySet(${s.id},${l.id},'E',fEToSI(parseSci(this.value)))`, `aria-label="E de la capa ${li + 1}"`), fELabel())}
            <p class="ri-note">n = E / E<sub>ref</sub> = ${fmtX((l.E || 0) / Eref)}${li === 0 ? ' (capa de referencia)' : ''} · x<sub>c</sub>, y<sub>c</sub>: centro de la figura (x = 0 es el eje de simetría)
              ${L.length > 1 ? ` · <button type="button" class="lnk" onclick="fLayDel(${s.id},${l.id})">Quitar capa ${li + 1}</button>` : ''}</p>
          </div>`;
      }).join('');
      // solapamiento entre figuras (la inercia transformada no sería la real)
      const ov = [];
      for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
        const A = L[a], B = L[b], da = fLayerDims(A), db = fLayerDims(B);
        if (Math.abs((A.x_center || 0) - (B.x_center || 0)) < (da.w + db.w) / 2 - 1e-4 && Math.abs((A.y_center || 0) - (B.y_center || 0)) < (da.h + db.h) / 2 - 1e-4) ov.push(`${a + 1}–${b + 1}`);
      }
      body = xf + `<div class="lay-box">${fLayThumb(s, props)}<div class="lay-tab">${rows}</div></div>` +
        (ov.length ? `<p class="ri-note ri-warn">⚠ Las capas ${ov.join(', ')} se superponen: corregí sus centros (o usá Auto-acomodar).</p>` : '') +
        `<div class="ri-chips lay-add"><span class="add-chips-l">Capa:</span>${F_LAY_TYPES.map(([id, txt]) => `<button type="button" class="chip-add" onclick="fLayAdd(${s.id},'${id}')">+ ${txt}</button>`).join('')}
           <button type="button" class="chip-add" onclick="fLayArrange(${s.id})" title="Apila las figuras tocándose, centradas en x = 0">Auto-acomodar</button></div>` +
        `<p class="ri-note">I* = ${fmtSI(props.Ix / l4)} ${lu}⁴ (E ref. ${fmtX(fEFromSI(Eref))} ${fELabel()}) · ȳ = ${fLn(props.yc)} ${lu} desde abajo · E·I* = ${fmtSI(fForceFromSI(Eref * props.Ix))} ${fForceLabel()}·m²</p>`;
    }
    const sm = fSegSummary(s, props);
    return `<div class="ri ri-seg">
      <div class="ri-h"><span class="ri-tag">S${i + 1}</span><span class="ri-name">${sm.name}<span class="ri-sub">${escHtml(sm.det)}<span class="ri-at">${escHtml(sm.at)}</span></span></span>
        ${fSegs.length > 1 ? `<button class="del" type="button" onclick="fDelSeg(${s.id})" aria-label="Quitar el segmento ${i + 1}">&#x2715;</button>` : '<span></span>'}</div>
      <div class="ri-chips">${chips}</div>
      ${body}
    </div>`;
  }).join('');
  fDrawSegBar();
  fUpdateLDisplay();
  fUpdateOverlapWarn();
}

// ── Global overlap warning (shown near Calcular button) ──────────
function fUpdateOverlapWarn() {
  const box = document.getElementById('fOverlapWarn');
  if (!box) return;
  const allMsgs = [];
  fSegs.forEach(s => {
    if (s.secType !== 'composite' || !s.layers || s.layers.length < 2) return;
    for (let ai = 0; ai < s.layers.length; ai++) {
      for (let bi2 = ai + 1; bi2 < s.layers.length; bi2++) {
        const la = s.layers[ai], lb = s.layers[bi2];
        const da = fLayerDims(la), db = fLayerDims(lb);
        const axMin = (la.x_center||0) - da.w/2, axMax = (la.x_center||0) + da.w/2;
        const ayMin = (la.y_center||0) - da.h/2, ayMax = (la.y_center||0) + da.h/2;
        const bxMin = (lb.x_center||0) - db.w/2, bxMax = (lb.x_center||0) + db.w/2;
        const byMin = (lb.y_center||0) - db.h/2, byMax = (lb.y_center||0) + db.h/2;
        const overlapX = axMin < bxMax - 1e-4 && bxMin < axMax - 1e-4;
        const overlapY = ayMin < byMax - 1e-4 && byMin < ayMax - 1e-4;
        if (overlapX && overlapY)
          allMsgs.push(`Seg.&nbsp;${s.id}&nbsp;— capas&nbsp;${ai+1}–${bi2+1}`);
      }
    }
  });
  if (allMsgs.length) {
    box.innerHTML = `<strong>⚠ Solapamiento de capas detectado:</strong> ${allMsgs.join(', ')}.<br>
      <span style="opacity:.8">Al haber solapamiento entre las figuras, la inercia transformada calculada <em>no</em> es la real; corrige las coordenadas de centro antes de calcular.</span>`;
    box.style.display = 'block';
  } else {
    box.style.display = 'none';
  }
}

function fDrawSegBar() {
  const cvs = document.getElementById('fCvSeg');
  if (!cvs) return;
  const dpr = window.devicePixelRatio || 1;
  const W = cvs.offsetWidth || cvs.parentElement?.offsetWidth || 290;
  const H = 56;
  cvs.width = W * dpr; cvs.height = H * dpr;
  cvs.style.height = H + 'px';
  const ctx = cvs.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);
  if (!fSegs.length) return;

  const L   = fGetL() || 1;
  const pal = [TH.c('blue'),TH.c('acc'),TH.c('teal'),TH.c('orange'),TH.c('purple'),TH.c('red')];

  // Beam height: proportional to section total height, longitudinal view
  function secTotH(s) {
    if (s.secType==='circ'  || s.secType==='circH') return s.d||0.05;
    if (s.secType==='rect'  || s.secType==='rectH') return s.h||0.10;
    if (s.secType==='Isym')                         return 2*(s.tf||0.01)+(s.hw||0.10);
    if (s.secType==='Tsec'||s.secType==='Tinv')     return (s.tf||0.01)+(s.hw||0.10);
    if (s.secType==='composite' || s.secType==='drawn') return fSecProps(s).H_tot || 0.10;
    return s.h||0.10;
  }
  const maxH = Math.max(...fSegs.map(secTotH));
  const barH = H - 16;   // max bar height in pixels
  const yC   = H / 2;    // vertical center

  fSegs.forEach((s, i) => {
    const x1  = s.xa / L * W;
    const x2  = s.xb / L * W;
    const hh  = Math.max(6, secTotH(s) / maxH * barH);
    const col = pal[i % pal.length];
    const y   = yC - hh / 2;

    // Fill + border
    ctx.fillStyle   = col + '28';
    ctx.strokeStyle = col + 'bb';
    ctx.lineWidth   = 1.2;
    ctx.fillRect(x1, y, x2 - x1, hh);
    ctx.strokeRect(x1, y, x2 - x1, hh);

    // Section type icon top-left of segment
    if (x2 - x1 > 18) {
      const typeLbl = {rect:'▭',circ:'◯',Isym:'I',Tsec:'T↑',Tinv:'T↓',composite:'≡',drawn:'✎'}[s.secType] || '▭';
      ctx.fillStyle = col + 'cc';
      ctx.font = '8px Geist Mono,monospace';
      ctx.textAlign = 'left';
      ctx.fillText(typeLbl, x1 + 4, y + 9);
    }

    // Dimension label centered
    if (x2 - x1 > 38) {
      let lbl;
      if      (s.secType==='circ') lbl = '⌀'  + ((s.d||0.05)*100).toFixed(0) + 'cm';
      else if (s.secType==='Isym') lbl = 'I '  + ((s.bf||0.10)*100).toFixed(0) + '×' + (secTotH(s)*100).toFixed(0);
      else if (s.secType==='Tsec'||s.secType==='Tinv') lbl = 'T ' + ((s.bf||0.10)*100).toFixed(0) + '×' + (secTotH(s)*100).toFixed(0);
      else if (s.secType==='drawn') { const a = fDrawnAnalysis(s); lbl = a && a.ok ? (a.W*100).toFixed(0) + '×' + (a.H*100).toFixed(0) : '✎'; }
      else if (s.secType==='composite') { const P = fSecProps(s); lbl = 'comp. ' + ((P.H_tot||0)*100).toFixed(0); }
      else                         lbl = ((s.b||0.05)*100).toFixed(0) + '×' + ((s.h||0.10)*100).toFixed(0);
      ctx.fillStyle = col + 'cc';
      ctx.font = '8px Geist Mono,monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, (x1 + x2) / 2, yC + 4);
    }

    // Segment divider line
    if (i > 0) {
      ctx.strokeStyle = TH.rgba('txt',0.15);
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(x1, y - 2); ctx.lineTo(x1, y + hh + 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  });

  // x-axis baseline
  ctx.strokeStyle = TH.rgba('txt',0.08);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, yC); ctx.lineTo(W, yC); ctx.stroke();

  // x = 0 and x = L labels
  ctx.fillStyle = TH.rgba('txt',0.22);
  ctx.font = '8px Geist Mono,monospace';
  ctx.textAlign = 'left';  ctx.fillText('0', 2, H - 3);
  ctx.textAlign = 'right'; ctx.fillText('L = ' + fmtX(fSpanFromSI(L)) + ' ' + fUnitSpan, W - 2, H - 3);
}

// ── FLEXION LOADS ─────────────────────────────────────────────
function fAddLoad(tipo) {
  fPushUndo();
  const L = fGetL();
  const id = ++fLid;
  if (tipo==='pun')  fLoads.push({id,tipo,x:+(L/2).toFixed(4),val:-1000});
  else if(tipo==='mom')   fLoads.push({id,tipo,x:+(L/2).toFixed(4),val:500});
  else if(tipo==='dis')   fLoads.push({id,tipo,xa:0,xb:+L.toFixed(4),val:-2000});
  else if(tipo==='tri')   fLoads.push({id,tipo,xa:0,xb:+L.toFixed(4),va:-2000,vb:0});
  else if(tipo==='temp')  fLoads.push({id,tipo,xa:0,xb:+L.toFixed(4),T_inf:20,T_sup:-20,alpha:12e-6});
  else if(tipo==='axial') fLoads.push({id,tipo,x:+(L/2).toFixed(4),val:0});
  else fLoads.push({id,tipo,xa:0,xb:+L.toFixed(4),expr:`${+fForceFromSI(-5000).toPrecision(6)}*(1+(x/L)^2)`}); // q(x) expr is in user units (−5 kN/m base)
  fRenderLoads();
}

function fDelLoad(id) {
  fPushUndo();
  const i = fLoads.findIndex(l => l.id===id);
  if (i>=0) fLoads.splice(i,1);
  fRenderLoads();
}

function fSetLoad(id, field, val) {
  fTrackEdit();
  const l = fLoads.find(l => l.id===id);
  if (!l) return;
  if (field==='expr') { l.expr = val; fUpdateLoadSummary(l); return; }
  const n = typeof val==='number'?val:parseSci(String(val));
  l[field] = isNaN(n)?+val:n;
  fUpdateLoadSummary(l);
  if (field === 'val' && l.tipo === 'axial') fUpdateEstado();
}

// Símbolo, nombre y resumen de una carga (fila del panel de datos)
const F_LOAD_INFO = {
  pun:  { tag: 'P',    name: 'Puntual' },
  mom:  { tag: 'C',    name: 'Momento' },
  dis:  { tag: 'q',    name: 'Distribuida' },
  tri:  { tag: 'q',    name: 'Triangular' },
  pol:  { tag: 'q(x)', name: 'Polinomio' },
  temp: { tag: 'ΔT',   name: 'Térmica' },
  axial:{ tag: 'N',    name: 'Axial' },
};
function fLoadSummary(l) {
  const sp = v => fmtX(fSpanFromSI(+v || 0));
  const at = l.x != null ? `x = ${sp(l.x)} ${fUnitSpan}` : `${sp(l.xa)} → ${sp(l.xb)} ${fUnitSpan}`;
  const F = v => fmtSI(fForceFromSI(Math.abs(+v || 0)));
  let det = '';
  if (l.tipo === 'pun') det = `${F(l.val)} ${fForceLabel()} ${(+l.val || 0) >= 0 ? '↑' : '↓'}`;
  else if (l.tipo === 'mom') det = `${F(l.val)} ${fMomentLabel()} ${(+l.val || 0) >= 0 ? '↺' : '↻'}`;
  else if (l.tipo === 'dis') det = `${F(l.val)} ${fFpLLabel()} ${(+l.val || 0) >= 0 ? '↑' : '↓'}`;
  else if (l.tipo === 'tri') det = `${fmtSI(fForceFromSI(+l.va || 0))} → ${fmtSI(fForceFromSI(+l.vb || 0))} ${fFpLLabel()}`;
  else if (l.tipo === 'temp') det = `sup ${fmtSI(+l.T_sup || 0)} °C / inf ${fmtSI(+l.T_inf || 0)} °C`;
  else if (l.tipo === 'axial') det = `${F(l.val)} ${fForceLabel()} ${(+l.val || 0) >= 0 ? '→' : '←'}`;
  else det = `${fFpLLabel()}`;
  return { det, at };
}
function fUpdateLoadSummary(l) {
  const el = document.getElementById('fLsum' + l.id);
  if (!el) return;
  const { det, at } = fLoadSummary(l);
  el.innerHTML = `${escHtml(det)}<span class="ri-at">${escHtml(at)}</span>`;
}

function fRenderLoads() {
  document.getElementById('fHLoad').style.display = fLoads.length?'none':'block';
  document.getElementById('fCLoad').innerHTML = fLoads.map(l => {
    const info = F_LOAD_INFO[l.tipo] || F_LOAD_INFO.pol;
    const set = (field, conv) => `fSetLoad(${l.id},'${field}',${conv ? conv + '(this.value)' : 'this.value'})`;
    const xF  = (field, sym, val) => fRiF(sym, `<input type="number" inputmode="decimal" value="${fSpanFmt(val || 0)}" step="${fSpanStep()}" onchange="${set(field, 'fSpanToSI')}">`, fUnitSpan);
    const frc = (field, sym, val, unit) => fRiF(sym, fRiNum(fForceFmt(val || 0), set(field, 'fForceToSI')), unit);
    let body = '';
    if (l.tipo==='pun') {
      body = xF('x', 'x', l.x) + frc('val', 'P', l.val, fForceLabel() + ' ↑+');
    } else if (l.tipo==='mom') {
      body = xF('x', 'x', l.x) + frc('val', 'C', l.val, fMomentLabel() + ' ↺+');
    } else if (l.tipo==='dis') {
      body = xF('xa', 'x<sub>i</sub>', l.xa) + xF('xb', 'x<sub>f</sub>', l.xb) + frc('val', 'q', l.val, fFpLLabel() + ' ↑+');
    } else if (l.tipo==='tri') {
      body = xF('xa', 'x<sub>i</sub>', l.xa) + xF('xb', 'x<sub>f</sub>', l.xb)
           + frc('va', 'q<sub>i</sub>', l.va, fFpLLabel() + ' ↑+') + frc('vb', 'q<sub>f</sub>', l.vb, fFpLLabel() + ' ↑+');
    } else if (l.tipo==='temp') {
      const dT = (+l.T_sup||0) - (+l.T_inf||0);
      const dTlbl = dT > 0 ? 'cara superior más caliente: la viga se curva hacia abajo en los extremos libres' : dT < 0 ? 'cara inferior más caliente: la viga se curva hacia arriba' : 'sin gradiente';
      body = xF('xa', 'x<sub>i</sub>', l.xa) + xF('xb', 'x<sub>f</sub>', l.xb)
           + fRiF('T<sub>sup</sub>', fRiNum(l.T_sup, `fSetLoad(${l.id},'T_sup',this.value);fRenderLoads()`, 'class="hot"'), '°C')
           + fRiF('T<sub>inf</sub>', fRiNum(l.T_inf, `fSetLoad(${l.id},'T_inf',this.value);fRenderLoads()`, 'class="cold"'), '°C')
           + `<div class="r1">${sciField({label:'Coef. dilatación α (1/°C)', value: l.alpha, onChangeFn:`fSetLoad(${l.id},'alpha',__v__)`})}</div>
              <p class="ri-note">ΔT = T<sub>sup</sub> − T<sub>inf</sub> = ${fmtSI(dT)} °C · ${dTlbl}. La temperatura en el baricentro alarga (o acorta) la viga: con «↔ u = 0» en dos apoyos aparece la fuerza axial N (si toda la viga entre esos apoyos tiene la misma T, N = −E·A·α·T(ȳ)); con u libre, se alarga sin esfuerzo.</p>`;
    } else if (l.tipo==='axial') {
      body = xF('x', 'x', l.x) + frc('val', 'N', l.val, fForceLabel() + ' →+')
           + `<p class="ri-note">+ tracción (→), − compresión (←). Requiere al menos un apoyo con u = 0.</p>`;
    } else {
      body = xF('xa', 'x<sub>i</sub>', l.xa) + xF('xb', 'x<sub>f</sub>', l.xb)
           + `<div class="r1"><div class="f"><label>q(x) en ${fFpLLabel()} · variables: x, L, PI</label>
                <textarea onchange="fSetLoad(${l.id},'expr',this.value)">${escHtml(l.expr||'')}</textarea></div></div>
              <p class="ri-note">ej.: -2*(1-(x/L)) · positivo hacia arriba</p>`;
    }
    const { det, at } = fLoadSummary(l);
    return `<div class="ri ri-load ri-${l.tipo}">
      <div class="ri-h"><span class="ri-tag">${info.tag}</span><span class="ri-name">${info.name}<span class="ri-sub" id="fLsum${l.id}">${escHtml(det)}<span class="ri-at">${escHtml(at)}</span></span></span>
        <button class="del" type="button" onclick="fDelLoad(${l.id})" aria-label="Quitar carga ${info.name}">&#x2715;</button></div>
      ${body}
    </div>`;
  }).join('');
  setTimeout(initSciBadges, 0);
  fUpdateEstado();
}

// ── FLEXION DISTRIBUTED LOAD AT x ────────────────────────────

// ── Malla de la última solución: nodo más cercano y elemento que contiene x ──
function fNodeNear(x) {
  const d = fLastSolveData; if (!d) return 0;
  if (!d.xN) return Math.min(Math.max(Math.round(x / d.le), 0), d.nEl);
  const xN = d.xN; let lo = 0, hi = xN.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xN[m] <= x) lo = m; else hi = m; }
  return Math.abs(xN[hi] - x) < Math.abs(xN[lo] - x) ? hi : lo;
}
function fElemAt(x) {
  const d = fLastSolveData; if (!d) return 0;
  if (!d.xN) return Math.min(Math.max(Math.floor(x / d.le), 0), d.nEl - 1);
  const xN = d.xN; let lo = 0, hi = xN.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xN[m] <= x) lo = m; else hi = m; }
  return Math.min(lo, d.nEl - 1);
}
