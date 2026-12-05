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
let fLastSecData   = null;  // stores geometry for hover interaction on σ(y)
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
    segs: JSON.parse(JSON.stringify(fSegs)),
    loads: JSON.parse(JSON.stringify(fLoads)),
    supports: JSON.parse(JSON.stringify(fSupports)),
    sid: fSid, lid: fLid, spid: fSpId,
    n: nEl ? nEl.value : '40',
    units: { fUnitLen, fUnitE, fUnitSpan, fUnitForce, fUnitDefl, fUnitStress, fUnitDeltaV, fUnitDeltaR }
  });
}

function fPushUndo() {
  fUndoStack.push(fSnapState());
  if (fUndoStack.length > F_MAX_UNDO) fUndoStack.shift();
  fRedoStack.length = 0;
  fUpdateUndoUI();
}

function fTrackEdit() {
  if (!_fPreEditSnap) _fPreEditSnap = fSnapState();
  clearTimeout(_fEditTimer);
  _fEditTimer = setTimeout(() => {
    if (_fPreEditSnap) {
      fUndoStack.push(_fPreEditSnap);
      if (fUndoStack.length > F_MAX_UNDO) fUndoStack.shift();
      fRedoStack.length = 0;
      fUpdateUndoUI();
      _fPreEditSnap = null;
    }
  }, 900);
}

function fApplySnap(snap) {
  const s = JSON.parse(snap);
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
  if (!fUndoStack.length) return;
  fRedoStack.push(fSnapState());
  fApplySnap(fUndoStack.pop());
  fUpdateUndoUI();
}

function fRedo() {
  if (!fRedoStack.length) return;
  fUndoStack.push(fSnapState());
  fApplySnap(fRedoStack.pop());
  fUpdateUndoUI();
}

function fUpdateUndoUI() {
  const u = document.getElementById('fUndoBtn');
  const r = document.getElementById('fRedoBtn');
  if (u) u.disabled = !fUndoStack.length;
  if (r) r.disabled = !fRedoStack.length;
}

document.addEventListener('keydown', e => {
  if (document.getElementById('moduleFlexion')?.style.display === 'none') return;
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
function fEFmt(v)      { return fEFromSI(v).toFixed(fUnitE==='GPa'?3:fUnitE==='tcm2'?2:0); }
function fLenStep()    { return fUnitLen==='m'?'0.001':fUnitLen==='cm'?'0.1':'1'; }
function fLenMin()     { return fUnitLen==='m'?'0.001':fUnitLen==='cm'?'0.1':'1'; }
function fEStep()      { return fUnitE==='GPa'?'1':fUnitE==='MPa'?'1000':fUnitE==='kgcm2'?'10000':'10'; }
function fELabel()     { return fUnitE==='kgcm2'?'kg/cm\u00b2':fUnitE==='tcm2'?'t/cm\u00b2':fUnitE; }
function fSetUnitLen(u){ fUnitLen = u; fRenderSegs(); fRenderUnitPanel(); document.querySelectorAll('.fRasUnitLbl').forEach(el => el.textContent = u); }
function fSetUnitE(u)  { fUnitE   = u; fRenderSegs(); fRenderUnitPanel(); }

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
function fMomentFmt(v)    { return fForceFmt(v); }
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
function fDeflFmt(v)     { return fDeflFromSI(v).toFixed(fUnitDefl==='m'?6:fUnitDefl==='mm'?3:1); }
function fDeflLabel()    { return fUnitDefl; }

// Tensión (resultados)
function fStressFromSI(v){ return v / (_fStressFactor[fUnitStress]||1e6); }
function fStressFmt(v)   { return fStressFromSI(v).toFixed(3); }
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
function fSetUnitSpan(u)   { fUnitSpan=u;   fRenderSegs(); fRenderLoads(); fRenderSupports(); fRenderUnitPanel(); }
function fSetUnitForce(u)  { fUnitForce=u;  fRenderLoads(); fRenderSupports(); fRenderUnitPanel(); if(fLastSolveData) fSolve(); }
function fSetUnitDefl(u)   { fUnitDefl=u;   fRenderUnitPanel(); if(fLastSolveData) fSolve(); }
function fSetUnitStress(u) { fUnitStress=u; fRenderUnitPanel(); if(fLastSolveData) fSolve(); }
function fSetUnitDeltaV(u) { fUnitDeltaV=u; fRenderSupports(); drawBeamDiagram(); fRenderUnitPanel(); }
function fSetUnitDeltaR(u) { fUnitDeltaR=u; fRenderSupports(); drawBeamDiagram(); fRenderUnitPanel(); }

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
  const eL = k=>({MPa:'MPa',GPa:'GPa',kgcm2:'kg/cm\u00b2',tcm2:'t/cm\u00b2'})[k]||k;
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

function fSupLabel(s) {
  const sv = s.restrictV, su = s.restrictU || false, st = s.restrictTheta;
  const kv = s.kV != null, kt = s.kTheta != null;
  if (!sv && !su && !st) return { icon:'○', name:'Libre', genus:'—', react:'—' };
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

// Fila de dato: símbolo · campo · unidad (panel de datos en una columna)
function fRiF(sym, input, unit, title) {
  return `<label class="ri-f"${title ? ` title="${title}"` : ''}><span class="ri-sym">${sym}</span>${input}<span class="ri-u">${unit || ''}</span></label>`;
}
function fRiNum(value, onchange, extra) {
  return `<input type="number" inputmode="decimal" value="${value}" step="any" onchange="${onchange}"${extra ? ' ' + extra : ''}>`;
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
    const showD = fShowDelta.has(s.id) || (s.restrictV && (+s.deltaV || 0) !== 0) || (s.restrictTheta && (+s.deltaTheta || 0) !== 0);
    if (s.restrictV || s.restrictTheta) {
      body += `<div class="ri-chips">
        ${s.restrictV ? chip(s.kV != null, 'v: resorte', `fToggleSpring(${s.id},'v',${s.kV == null})`, 'Apoyo elástico vertical: la reacción es k·(δ − v)').replace('class="chip', 'class="chip spring') : ''}
        ${s.restrictTheta ? chip(s.kTheta != null, 'θ: resorte', `fToggleSpring(${s.id},'t',${s.kTheta == null})`, 'Resorte de giro: el momento es k·(δ − θ)').replace('class="chip', 'class="chip spring') : ''}
        ${showD ? '' : `<button type="button" class="sec-add" onclick="fShowDelta.add(${s.id});fRenderSupports()" title="Asentamiento o giro impuesto al apoyo (o a la base del resorte)">+ δ impuesto</button>`}
      </div>`;
    }
    if (s.restrictV) {
      if (s.kV != null) body += fRiF('k<sub>v</sub>', fRiNum(fSpringKVFromSI(s.kV).toFixed(3), `fSetSpringK(${s.id},'v',this.value)`, 'min="0.001" class="spring"'), fSpringKVLabel());
      // Asentamiento (apoyo rígido) o desplazamiento de la base del resorte (tensor acortado,
      // holgura que se cierra, error de montaje): la fuerza del resorte es k·(δ − v).
      if (showD) body += fRiF('δ<sub>v</sub>', fRiNum(fDeltaVFmt(s.deltaV || 0), `fSetSettlement(${s.id},'v',this.value)`), fDeltaVLabel(),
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
  let nb = 0, nu = 0, nSpring = 0, settle = false;
  fSupports.forEach(s => {
    if (s.restrictV)     { rows.push([1, (+s.x) - L / 2]); nb++; }
    if (s.restrictTheta) { rows.push([0, 1]); nb++; }
    if (s.restrictU) nu++;
    if (s.kV != null || s.kTheta != null) nSpring++;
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
  if (settle) parts.push('con desplazamientos impuestos');
  if (fLoads.some(l => l.tipo === 'temp')) parts.push('con temperatura');
  if (!fLoads.length) return { cls: 'warn', txt: parts.join(' · ') + ' · sin cargas' };
  return { cls: 'ok', txt: parts.join(' · ') };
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
  if (el) el.value = fGetL().toFixed(4) + ' m';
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

function fHandleLengthChange() {
  // No-op: L is read-only, computed from segments
}

function fSetSegField(id, field, val) {
  const s = fSegs.find(s => s.id === id);
  if (!s) return;
  s[field] = typeof val === 'string' ? parseSci(val) || +val : val;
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

function fSetSecType(id, t) {
  fTrackEdit();
  const s = fSegs.find(s => s.id === id);
  if (!s) return;
  s.secType = t;
  if (t === 'composite') {
    if (!s.layers || !s.layers.length) {
      const E0 = s.E || 200e9;  // E already in Pa
      s.layers = [{ type:'rect', b:0.05, h:0.10, d:0.05,
                    bf:0.10, tf:0.01, hw:0.10, tw:0.008,
                    x_center:0, y_center:0.05, E:E0, id:Math.random() }];
    }
  }
  fRenderSegs();
}

// Compute I (moment of inertia) in m⁴ for a segment
// ── COMPOSITE SECTION HELPERS ─────────────────────────────────
// Each layer: { type, dims..., x_center, y_center, E }
// x_center/y_center = geometric center of the shape in user coords
// Uses transformed section method (method n): n_i = E_i / E_ref

function fInitComposite(s) {
  if (!s.layers) s.layers = [];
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

function fCompositeAutoArrangeAndRender(segId) {
  const s = fSegs.find(x => x.id === segId);
  if (s) { fCompositeAutoArrange(s); fRenderSegs(); }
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

function fCompositeMaxStress(s, M_val) {
  // Calculate max stress in a composite section under bending moment M_val
  // Uses transformed section method: σ_i = n * M * y_i / I_transformed
  // where n_i = E_i / E_ref
  
  const props = fCompositeSecProps(s);
  if (!props.E_ref || !props.layers_contribution || !props.layers_contribution.length) return 0;
  
  const M = Math.abs(M_val);
  const I_tr = props.Ix;
  if (I_tr <= 0) return 0;
  
  const layers = s.layers || [];
  let sigmaMax = 0;
  
  layers.forEach((lay, i) => {
    const { A_l, n } = props.layers_contribution[i];
    if (A_l <= 0) return;
    const dims = fLayerDims(lay);
    const yc = lay.y_center || 0;
    // extreme fibers in global coords; stress uses distance from global centroid
    [yc - dims.h/2, yc + dims.h/2].forEach(y => {
      const sigma = n * M * Math.abs(y - props.yc_global) / I_tr;
      sigmaMax = Math.max(sigmaMax, sigma);
    });
  });
  
  return sigmaMax;
}

// Returns n = E_layer/E_ref for the composite layer that contains y_global.
// If not composite (or no layers), returns 1.
function fNatY(seg, y_global) {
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

function fGetI(s) { return fSecProps(s).Ix; }

// For composite sections EI = E_ref × I_tr (E_ref = layers[0].E, I_tr = fSecProps().Ix).
// s.E is the segment-level E used for simple sections; for composite it may differ from E_ref.
function fERef(s) {
  return (s.secType === 'composite' && s.layers && s.layers[0])
    ? (s.layers[0].E || s.E || 1)
    : (s.E || 1);
}
function fGetEI2(s) { return fERef(s) * fSecProps(s).Ix; }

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

function fRenderSegs() {
  const cont = document.getElementById('fCSeg');
  if (!cont) return;

  const segsHTML = fSegs.map((s, i) => {
    const isFirst = i === 0, isLast = i === fSegs.length - 1;

    // ── Section type buttons ───────────────────────────────────
    const secTypes = [
      {id:'rect',      label:'Rect.'},
      {id:'rectH',     label:'□ H'},
      {id:'circ',      label:'Circ.'},
      {id:'circH',     label:'○ H'},
      {id:'Isym',      label:'I'},
      {id:'Tsec',      label:'T↑'},
      {id:'Tinv',      label:'T↓'},
      {id:'composite', label:'Comp.'},
    ];
    const secTypeRow = `<div class="sec-type-row">` +
      secTypes.map(t => `<button class="sec-type-btn ${s.secType===t.id?'on':''}" onclick="fSetSecType(${s.id},'${t.id}')">${t.label}</button>`).join('') +
      `</div>`;

    // ── Dimension fields by section type ──────────────────────
    let dimRow = '';
    if (s.secType === 'circ') {
      dimRow = `<div class="r1"><div class="f"><label>Diámetro d (${fUnitLen})</label>
        <input type="number" value="${fLenFmt(s.d||0.05)}" step="${fLenStep()}" min="${fLenMin()}"
          onchange="fSetSegDim(${s.id},'d',this.value);fRenderSegs()">
      </div></div>`;

    } else if (s.secType === 'rectH') {
      dimRow = `
      <div class="r2">
        <div class="f"><label>B — ancho ext. (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.b||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'b',this.value);fRenderSegs()">
        </div>
        <div class="f"><label>H — alto ext. (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.h||0.20)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'h',this.value);fRenderSegs()">
        </div>
      </div>
      <div class="r1">
        <div class="f"><label>t — espesor pared (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.t||0.01)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'t',this.value);fRenderSegs()">
        </div>
      </div>`;

    } else if (s.secType === 'circH') {
      dimRow = `
      <div class="r2">
        <div class="f"><label>D — diámetro ext. (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.d||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'d',this.value);fRenderSegs()">
        </div>
        <div class="f"><label>t — espesor pared (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.t||0.005)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'t',this.value);fRenderSegs()">
        </div>
      </div>`;

    } else if (s.secType === 'Isym') {
      dimRow = `
      <div class="r2">
        <div class="f"><label>b_f — ancho ala (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.bf||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'bf',this.value);fRenderSegs()">
        </div>
        <div class="f"><label>t_f — esp. ala (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.tf||0.01)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'tf',this.value);fRenderSegs()">
        </div>
      </div>
      <div class="r2">
        <div class="f"><label>h_w — altura alma (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.hw||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'hw',this.value);fRenderSegs()">
        </div>
        <div class="f"><label>t_w — esp. alma (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.tw||0.008)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'tw',this.value);fRenderSegs()">
        </div>
      </div>`;

    } else if (s.secType === 'Tsec' || s.secType === 'Tinv') {
      const orient = s.secType === 'Tsec' ? 'ala arriba ↑' : 'ala abajo ↓';
      dimRow = `
      <p class="subhint" style="margin-bottom:4px">${orient}</p>
      <div class="r2">
        <div class="f"><label>b_f — ancho ala (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.bf||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'bf',this.value);fRenderSegs()">
        </div>
        <div class="f"><label>t_f — esp. ala (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.tf||0.01)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'tf',this.value);fRenderSegs()">
        </div>
      </div>
      <div class="r2">
        <div class="f"><label>h_w — altura alma (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.hw||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'hw',this.value);fRenderSegs()">
        </div>
        <div class="f"><label>t_w — esp. alma (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.tw||0.008)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'tw',this.value);fRenderSegs()">
        </div>
      </div>`;

    } else if (s.secType === 'composite') {
      fInitComposite(s);
      const E_ref = (s.layers[0] || {}).E || 1;

      // ── Overlap warning (bounding-box check) ─────────────────
      let warnHTML = '';
      if (s.layers.length > 1) {
        const msgs = [];
        for (let ai = 0; ai < s.layers.length; ai++) {
          for (let bi2 = ai+1; bi2 < s.layers.length; bi2++) {
            const la = s.layers[ai], lb = s.layers[bi2];
            const da = fLayerDims(la), db = fLayerDims(lb);
            const axMin=( la.x_center||0)-da.w/2, axMax=(la.x_center||0)+da.w/2;
            const ayMin=(la.y_center||0)-da.h/2,  ayMax=(la.y_center||0)+da.h/2;
            const bxMin=(lb.x_center||0)-db.w/2,  bxMax=(lb.x_center||0)+db.w/2;
            const byMin=(lb.y_center||0)-db.h/2,  byMax=(lb.y_center||0)+db.h/2;
            const overlapX = axMin < bxMax-1e-4 && bxMin < axMax-1e-4;
            const overlapY = ayMin < byMax-1e-4 && byMin < ayMax-1e-4;
            if (overlapX && overlapY) msgs.push(`Solapamiento capas ${ai+1}–${bi2+1}`);
          }
        }
        if (msgs.length) warnHTML = `<div style="margin-bottom:8px;padding:6px 8px;background:rgba(var(--red-rgb),0.08);border:1px solid rgba(var(--red-rgb),0.3);border-radius:6px;font-family:var(--mono);font-size:9px;color:var(--red)">⚠ ${msgs.join(' · ')}</div>`;
      }

      // ── Layer cards ───────────────────────────────────────────
      const layerColors = [TH.c('blue'),TH.c('acc'),TH.c('teal'),TH.c('orange'),TH.c('purple'),TH.c('red')];
      const compLayersHTML = (s.layers || []).map((lay, li) => {
        const n_ratio = ((lay.E || 1) / E_ref).toFixed(3);
        const E_disp  = fEFmt(lay.E || 200e9);
        const isRef   = li === 0;
        const col     = layerColors[li % layerColors.length];
        const typeLbl = {rect:'RECT',circ:'CIRC',Isym:'I sim.',Tsec:'T↑',Tinv:'T↓'}[lay.type]||lay.type;

        const dimFields = lay.type==='rect'
          ? `<div class="r2" style="margin-bottom:4px">
               <div class="f"><label>b (${fUnitLen})</label><input type="number" value="${fLenFmt(lay.b||0.05)}" step="${fLenStep()}" min="${fLenMin()}"
                 onchange="fSetCompositeLayerField(${s.id},${lay.id},'b',fLenToSI(this.value));fRenderSegs()"></div>
               <div class="f"><label>h (${fUnitLen})</label><input type="number" value="${fLenFmt(lay.h||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
                 onchange="fSetCompositeLayerField(${s.id},${lay.id},'h',fLenToSI(this.value));fRenderSegs()"></div>
             </div>`
          : lay.type==='circ'
          ? `<div class="r1" style="margin-bottom:4px">
               <div class="f"><label>d (${fUnitLen})</label><input type="number" value="${fLenFmt(lay.d||0.05)}" step="${fLenStep()}" min="${fLenMin()}"
                 onchange="fSetCompositeLayerField(${s.id},${lay.id},'d',fLenToSI(this.value));fRenderSegs()"></div>
             </div>`
          : `<div class="r2" style="margin-bottom:2px">
               <div class="f"><label>bf (${fUnitLen})</label><input type="number" value="${fLenFmt(lay.bf||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
                 onchange="fSetCompositeLayerField(${s.id},${lay.id},'bf',fLenToSI(this.value));fRenderSegs()"></div>
               <div class="f"><label>tf (${fUnitLen})</label><input type="number" value="${fLenFmt(lay.tf||0.01)}" step="${fLenStep()}" min="${fLenMin()}"
                 onchange="fSetCompositeLayerField(${s.id},${lay.id},'tf',fLenToSI(this.value));fRenderSegs()"></div>
             </div>
             <div class="r2" style="margin-bottom:4px">
               <div class="f"><label>hw (${fUnitLen})</label><input type="number" value="${fLenFmt(lay.hw||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
                 onchange="fSetCompositeLayerField(${s.id},${lay.id},'hw',fLenToSI(this.value));fRenderSegs()"></div>
               <div class="f"><label>tw (${fUnitLen})</label><input type="number" value="${fLenFmt(lay.tw||0.008)}" step="${fLenStep()}" min="${fLenMin()}"
                 onchange="fSetCompositeLayerField(${s.id},${lay.id},'tw',fLenToSI(this.value));fRenderSegs()"></div>
             </div>`;

        return `<div class="card" style="margin-bottom:6px;background:linear-gradient(180deg,rgba(var(--purple-rgb),0.03),rgba(var(--purple-rgb),0.01));border-left:3px solid ${col}60;border-color:rgba(var(--purple-rgb),0.2)">
          <div class="card-head">
            <span style="font-family:var(--mono);font-size:10px;color:var(--txt2)">
              <strong style="color:${col}">${li+1}.</strong> ${typeLbl}
              &nbsp;·&nbsp;E = ${E_disp} ${fELabel()}
              &nbsp;·&nbsp;<span style="color:var(--purple)">n = ${n_ratio}</span>
              ${isRef ? `<span style="color:var(--txt3);font-size:9px"> (ref)</span>` : ''}
            </span>
            <button class="del" onclick="fDelCompositeLayer(fSegs.find(x=>x.id===${s.id}),${lay.id});fRenderSegs()">✕</button>
          </div>
          ${dimFields}
          <div class="r2" style="margin-bottom:4px">
            <div class="f"><label>x centro (${fUnitLen})</label>
              <input type="number" value="${fLenFmt(lay.x_center||0)}" step="${fLenStep()}"
                onchange="fSetCompositeLayerField(${s.id},${lay.id},'x_center',fLenToSI(this.value));fRenderSegs()"></div>
            <div class="f"><label>y centro (${fUnitLen})</label>
              <input type="number" value="${fLenFmt(lay.y_center||0)}" step="${fLenStep()}"
                onchange="fSetCompositeLayerField(${s.id},${lay.id},'y_center',fLenToSI(this.value));fRenderSegs()"></div>
          </div>
          <div class="r1">
            <div class="f"><label>E (${fELabel()})</label>
              <input type="number" value="${fEFmt(lay.E||200e9)}" step="${fEStep()}" min="0.001"
                onchange="fSetCompositeLayerField(${s.id},${lay.id},'E',fEToSI(this.value));fRenderSegs()"></div>
          </div>
        </div>`;
      }).join('');

      dimRow = `
      <div class="card" style="background:linear-gradient(180deg,rgba(var(--purple-rgb),0.04),rgba(var(--purple-rgb),0.01));border-color:rgba(var(--purple-rgb),0.25)">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <p class="sec-t" style="color:var(--purple);margin:0">Sección compuesta</p>
          <button class="btn btn-g" onclick="fCompositeAutoArrangeAndRender(${s.id})" style="font-size:10px;padding:3px 8px" title="Apila las figuras tocándose, centradas en x=0">⟳ Auto-acomodar</button>
        </div>
        <p style="font-family:var(--mono);font-size:9px;color:var(--txt3);margin-bottom:10px;line-height:1.5">
          Definí el centro geométrico de cada figura.<br>
          x=0 es el eje de simetría, y=0 es tu referencia.
        </p>
        ${warnHTML}
        <div style="margin-bottom:8px">${compLayersHTML}</div>
        <div class="brow" style="gap:4px;flex-wrap:wrap">
          <button class="btn btn-g" onclick="fAddCompositeLayer(fSegs.find(x=>x.id===${s.id}),'rect');fRenderSegs()" style="flex:1;font-size:11px;min-width:55px">+ Rect</button>
          <button class="btn btn-g" onclick="fAddCompositeLayer(fSegs.find(x=>x.id===${s.id}),'circ');fRenderSegs()" style="flex:1;font-size:11px;min-width:55px">+ Circ</button>
          <button class="btn btn-g" onclick="fAddCompositeLayer(fSegs.find(x=>x.id===${s.id}),'Isym');fRenderSegs()" style="flex:1;font-size:11px;min-width:55px">+ I</button>
          <button class="btn btn-g" onclick="fAddCompositeLayer(fSegs.find(x=>x.id===${s.id}),'Tsec');fRenderSegs()" style="flex:1;font-size:11px;min-width:55px">+ T↑</button>
          <button class="btn btn-g" onclick="fAddCompositeLayer(fSegs.find(x=>x.id===${s.id}),'Tinv');fRenderSegs()" style="flex:1;font-size:11px;min-width:55px">+ T↓</button>
        </div>
      </div>`;
    } else {
      // rect
      dimRow = `<div class="r2">
        <div class="f"><label>Base b (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.b||0.05)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'b',this.value);fRenderSegs()">
        </div>
        <div class="f"><label>Altura h (${fUnitLen})</label>
          <input type="number" value="${fLenFmt(s.h||0.10)}" step="${fLenStep()}" min="${fLenMin()}"
            onchange="fSetSegDim(${s.id},'h',this.value);fRenderSegs()">
        </div>
      </div>`;
    }

    // ── Section properties panel ───────────────────────────────
    const props = fSecProps(s);
    const Ix_cm4  = (props.Ix * 1e8).toFixed(4);
    const Iy_cm4  = (props.Iy * 1e8).toFixed(4);
    const A_cm2   = (props.A  * 1e4).toFixed(4);
    // c = max distance from centroid to extreme fiber
    // Need total height for each type
    let H_total;
    if      (s.secType==='circ')            H_total = s.d || 0.05;
    else if (s.secType==='rect')            H_total = s.h || 0.10;
    else if (s.secType==='Isym')            H_total = 2*(s.tf||0.01) + (s.hw||0.10);
    else if (s.secType==='Tsec'||s.secType==='Tinv') H_total = (s.tf||0.01) + (s.hw||0.10);
    else if (s.secType==='composite')       H_total = props.H_tot || 0.10;
    else                                    H_total = s.h || 0.10;

    const c_top = H_total - props.yc;   // distance centroid → top fiber
    const c_bot = props.yc;             // distance centroid → bottom fiber
    const c_max = Math.max(c_top, c_bot);
    const yc_cm = (props.yc * 100).toFixed(4);
    const c_cm  = (c_max * 100).toFixed(4);

    const isComp = s.secType === 'composite';
    const compHeader = isComp && props.E_ref
      ? `<div style="font-family:var(--mono);font-size:9px;color:var(--purple);margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid rgba(var(--purple-rgb),0.15)">
           Método n · E_ref = ${(props.E_ref/1e9).toFixed(2)} GPa (capa 1) · Sección transformada
         </div>` : '';
    const IxLabel = isComp ? 'Ix_tr =' : 'Ix =';
    const propsPanel = `<div style="background:rgba(var(--acc-rgb),0.05);border:1px solid rgba(var(--acc-rgb),0.15);border-radius:8px;padding:8px 10px;margin-top:6px">
      <p style="font-family:var(--mono);font-size:9px;color:var(--txt3);letter-spacing:.09em;text-transform:uppercase;margin-bottom:6px">Propiedades de sección</p>
      ${compHeader}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;font-family:var(--mono);font-size:10px">
        <span style="color:var(--txt3)">${IxLabel}</span><span style="color:var(--acc)">${Ix_cm4} cm⁴</span>
        <span style="color:var(--txt3)">Iy =</span><span style="color:var(--txt2)">${Iy_cm4} cm⁴</span>
        <span style="color:var(--txt3)">A =</span><span style="color:var(--txt2)">${A_cm2} cm²</span>
        <span style="color:var(--txt3)">ȳ (desde filo inf.) =</span><span style="color:var(--txt2)">${yc_cm} cm</span>
        <span style="color:var(--txt3)">c (fibra ext.) =</span><span style="color:var(--orange)">${c_cm} cm</span>
      </div>
    </div>`;

    return `<div class="card">
      <div class="card-head">
        <span class="badge b-seg">segmento ${i+1}</span>
        ${fSegs.length > 1 ? `<button class="del" onclick="fDelSeg(${s.id})">&#x2715;</button>` : ''}
      </div>
      <div class="r2">
        <div class="f readonly">
          <label>x inicio (${fUnitSpan})</label>
          <input type="number" value="${fSpanFmt(s.xa)}" disabled>
        </div>
        <div class="f">
          <label>x fin (${fUnitSpan})</label>
          <input type="number" value="${fSpanFmt(s.xb)}" step="${fSpanStep()}"
            min="${fSpanFromSI(s.xa + 0.001).toFixed(fUnitSpan==='m'?4:fUnitSpan==='cm'?2:1)}"
            onchange="fSetSegBoundary(${s.id},'xb',this.value)">
        </div>
      </div>
      ${secTypeRow}
      ${dimRow}
      <div class="r1">
        <div class="f">
          <label>E (${fELabel()})</label>
          <input type="number" value="${fEFmt(s.E)}" step="${fEStep()}" min="0.001"
            onchange="fSetSegE(${s.id},this.value);fRenderSegs()">
        </div>
      </div>
      <!-- Mini section preview -->
      <canvas class="seg-sec-preview" id="fSegPrev_${s.id}"></canvas>
      ${propsPanel}
    </div>`;
  }).join('');
  cont.innerHTML = segsHTML;
  fDrawSegBar();
  fUpdateLDisplay();
  fUpdateOverlapWarn();
  setTimeout(() => {
    fSegs.forEach(s => drawSegSecPreview(s));
    initSciBadges();
  }, 0);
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

// ── MINI SECTION PREVIEW (inside geometry card) ──────────────
function drawSegSecPreview(s) {
  const cvs = document.getElementById('fSegPrev_'+s.id);
  if (!cvs) return;
  const dpr = window.devicePixelRatio || 1;
  const W = cvs.offsetWidth || 280;
  const H = 100;
  cvs.width  = W * dpr;
  cvs.height = H * dpr;
  const ctx = cvs.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0,0,W,H);

  // Background
  ctx.fillStyle=TH.rgba('bg',0.7);
  ctx.beginPath(); ctx.roundRect(0,0,W,H,6); ctx.fill();

  const props = fSecProps(s);
  let H_tot, B_tot;
  if      (s.secType==='circ')                        { H_tot=s.d||0.05;  B_tot=s.d||0.05; }
  else if (s.secType==='circH')                       { H_tot=s.d||0.10;  B_tot=s.d||0.10; }
  else if (s.secType==='rect')                        { H_tot=s.h||0.10;  B_tot=s.b||0.05; }
  else if (s.secType==='rectH')                       { H_tot=s.h||0.20;  B_tot=s.b||0.10; }
  else if (s.secType==='Isym')                        { H_tot=2*(s.tf||0.01)+(s.hw||0.10); B_tot=s.bf||0.10; }
  else if (s.secType==='Tsec'||s.secType==='Tinv')    { H_tot=(s.tf||0.01)+(s.hw||0.10); B_tot=s.bf||0.10; }
  else if (s.secType==='composite') {
    const bounds = fCompositeBounds(s.layers||[]);
    H_tot = props.H_tot || (bounds.yMax - bounds.yMin) || 0.10;
    B_tot = Math.max(bounds.xMax - bounds.xMin, 0.02);
  }
  else                                                { H_tot=s.h||0.10; B_tot=s.b||0.05; }

  const pad = 12, labW = 40;
  const drawW = W - pad*2 - labW;
  const drawH = H - pad*2;
  const sc  = Math.min(drawW/B_tot, drawH/H_tot) * 0.82;
  const secW = B_tot*sc, secH = H_tot*sc;
  const cx  = pad + labW + drawW/2;
  const yBot = pad + drawH/2 + secH/2;
  const toY = yf => yBot - yf*sc;

  const col = TH.c('blue');

  function rr(y_bot, h_m, w_m, lbl, side) {
    const px=cx-w_m*sc/2, py=toY(y_bot+h_m), pw=w_m*sc, ph=h_m*sc;
    ctx.fillStyle=col+'20'; ctx.strokeStyle=col+'bb'; ctx.lineWidth=1.2;
    ctx.fillRect(px,py,pw,ph); ctx.strokeRect(px,py,pw,ph);
    if (lbl) {
      ctx.fillStyle=TH.rgba('blue',0.6); ctx.font='8px Geist Mono,monospace';
      ctx.textAlign = side==='l'?'right':'left';
      ctx.fillText(lbl, side==='l'?px-3:px+pw+3, py+ph/2+3);
    }
  }

  if (s.secType==='circ') {
    const r=(s.d||0.05)/2*sc, pcy=toY((s.d||0.05)/2);
    ctx.beginPath(); ctx.arc(cx,pcy,r,0,Math.PI*2);
    ctx.fillStyle=col+'20'; ctx.fill(); ctx.strokeStyle=col+'bb'; ctx.lineWidth=1.2; ctx.stroke();
    ctx.fillStyle=TH.rgba('blue',0.5); ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('⌀'+((H_tot*100).toFixed(1))+'cm', cx, pcy+r+11);

  } else if (s.secType==='circH') {
    const ro=(s.d||0.10)/2*sc;
    const t_px = Math.min(Math.max((s.t||0.005)*sc, 1.5), ro*0.45);
    const ri = ro - t_px;
    const pcy = toY((s.d||0.10)/2);
    // Outer ring fill, then clip out inner
    ctx.beginPath(); ctx.arc(cx,pcy,ro,0,Math.PI*2); ctx.arc(cx,pcy,ri,0,Math.PI*2,true);
    ctx.fillStyle=col+'28'; ctx.fill('evenodd');
    ctx.beginPath(); ctx.arc(cx,pcy,ro,0,Math.PI*2);
    ctx.strokeStyle=col+'bb'; ctx.lineWidth=1.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx,pcy,ri,0,Math.PI*2); ctx.stroke();
    ctx.fillStyle=TH.rgba('blue',0.5); ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('⌀'+((H_tot*100).toFixed(1))+' t='+((s.t||0.005)*100).toFixed(1)+'cm', cx, pcy+ro+11);

  } else if (s.secType==='rect') {
    rr(0, s.h||0.10, s.b||0.05, null, null);
    ctx.fillStyle=TH.rgba('blue',0.5); ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(((s.b||0.05)*100).toFixed(1)+' × '+((s.h||0.10)*100).toFixed(1)+' cm', cx, yBot+11);

  } else if (s.secType==='rectH') {
    const B=s.b||0.10, Hh=s.h||0.20, t=Math.min(s.t||0.01, Math.min(B,Hh)/2-1e-4);
    // Draw as 4 wall rectangles (2 flanges + 2 webs)
    const t_px = t*sc;
    const ox=cx-B*sc/2, oy=toY(Hh), ow=B*sc, oh=Hh*sc;
    // Bottom flange
    ctx.fillStyle=col+'28'; ctx.strokeStyle=col+'bb'; ctx.lineWidth=1.0;
    ctx.fillRect(ox, oy+oh-t_px, ow, t_px);        // bottom flange
    ctx.fillRect(ox, oy, ow, t_px);                  // top flange
    ctx.fillRect(ox, oy+t_px, t_px, oh-2*t_px);     // left web
    ctx.fillRect(ox+ow-t_px, oy+t_px, t_px, oh-2*t_px); // right web
    // Full outline
    ctx.strokeRect(ox, oy, ow, oh);
    // Inner void outline
    ctx.strokeStyle=col+'55';
    ctx.strokeRect(ox+t_px, oy+t_px, ow-2*t_px, oh-2*t_px);
    ctx.fillStyle=TH.rgba('blue',0.5); ctx.font='8px Geist Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(((B*100).toFixed(1))+'×'+((Hh*100).toFixed(1))+' t='+((t*100).toFixed(1))+'cm', cx, yBot+11);

  } else if (s.secType==='Isym') {
    const tf=s.tf||0.01, hw=s.hw||0.10, bf=s.bf||0.10, tw=s.tw||0.008;
    rr(0,     tf, bf, 'ala',  'l');
    rr(tf,    hw, tw, 'alma', 'l');
    rr(tf+hw, tf, bf, 'ala',  'l');

  } else if (s.secType==='Tsec') {
    const tf=s.tf||0.01, hw=s.hw||0.10, bf=s.bf||0.10, tw=s.tw||0.008;
    rr(0,  hw, tw, 'alma', 'l');
    rr(hw, tf, bf, 'ala',  'l');

  } else if (s.secType==='Tinv') {
    const tf=s.tf||0.01, hw=s.hw||0.10, bf=s.bf||0.10, tw=s.tw||0.008;
    rr(0,  tf, bf, 'ala',  'l');
    rr(tf, hw, tw, 'alma', 'l');
  } else if (s.secType==='composite') {
    const layerColors = [TH.c('blue'),TH.c('acc'),TH.c('teal'),TH.c('orange'),TH.c('purple'),TH.c('red')];
    const layers = s.layers || [];
    // bounds for coordinate mapping
    const bounds = fCompositeBounds(layers);
    const yRef = bounds.yMin; // y=yRef maps to canvas bottom

    // toYc: global y_center coord → canvas pixel
    const toYc = yg => yBot - (yg - yRef) * sc;

    function compRectP(pxL, pyT, pw, ph, cl) {
      ctx.fillStyle=cl+'22'; ctx.strokeStyle=cl+'bb'; ctx.lineWidth=1.0;
      ctx.fillRect(pxL,pyT,pw,ph); ctx.strokeRect(pxL,pyT,pw,ph);
    }

    layers.forEach((lay, li) => {
      const cl = layerColors[li % layerColors.length];
      const dims = fLayerDims(lay);
      const xc = lay.x_center||0, yc_lay = lay.y_center||0;
      // pixel center of the layer
      const px_c = cx + xc * sc;
      const py_c = toYc(yc_lay);

      if (lay.type === 'rect') {
        compRectP(px_c-dims.w*sc/2, py_c-dims.h*sc/2, dims.w*sc, dims.h*sc, cl);
      } else if (lay.type === 'circ') {
        ctx.beginPath(); ctx.arc(px_c, py_c, dims.w/2*sc, 0, Math.PI*2);
        ctx.fillStyle=cl+'22'; ctx.fill(); ctx.strokeStyle=cl+'bb'; ctx.lineWidth=1.0; ctx.stroke();
      } else if (lay.type === 'Isym') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0 = yc_lay - dims.h/2;
        compRectP(px_c-bf*sc/2, toYc(y0+tf),      bf*sc, tf*sc, cl);
        compRectP(px_c-tw*sc/2, toYc(y0+tf+hw),   tw*sc, hw*sc, cl);
        compRectP(px_c-bf*sc/2, toYc(y0+2*tf+hw), bf*sc, tf*sc, cl);
      } else if (lay.type === 'Tsec') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0 = yc_lay - dims.h/2;
        compRectP(px_c-tw*sc/2, toYc(y0+hw),    tw*sc, hw*sc, cl);
        compRectP(px_c-bf*sc/2, toYc(y0+hw+tf), bf*sc, tf*sc, cl);
      } else if (lay.type === 'Tinv') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0 = yc_lay - dims.h/2;
        compRectP(px_c-bf*sc/2, toYc(y0+tf),    bf*sc, tf*sc, cl);
        compRectP(px_c-tw*sc/2, toYc(y0+tf+hw), tw*sc, hw*sc, cl);
      }
    });
  }

  // Centroid line
  const yc_px = toY(props.yc);
  ctx.strokeStyle=TH.rgba('acc',0.5); ctx.lineWidth=0.8; ctx.setLineDash([3,3]);
  ctx.beginPath(); ctx.moveTo(cx-secW/2-5,yc_px); ctx.lineTo(cx+secW/2+5,yc_px); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle=TH.rgba('acc',0.6); ctx.font='8px Geist Mono,monospace'; ctx.textAlign='left';
  ctx.fillText('ȳ', cx+secW/2+7, yc_px+3);

  // Type label bottom-right
  const typeLbl = {rect:'Rect.',circ:'Circ.',Isym:'I',Tsec:'T↑',Tinv:'T↓',composite:'Comp.'}[s.secType]||'';
  ctx.fillStyle=TH.rgba('txt',0.20); ctx.font='9px Geist Mono,monospace'; ctx.textAlign='right';
  ctx.fillText(typeLbl, W-6, H-6);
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
      const typeLbl = {rect:'▭',circ:'◯',Isym:'I',Tsec:'T↑',Tinv:'T↓'}[s.secType] || '▭';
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
  ctx.textAlign = 'right'; ctx.fillText('L=' + L.toFixed(2) + 'm', W - 2, H - 3);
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
              <p class="ri-note">ΔT = T<sub>sup</sub> − T<sub>inf</sub> = ${fmtSI(dT)} °C · ${dTlbl}</p>`;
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
function fQat(x, L) {
  let q = 0;
  fLoads.forEach(l => {
    if (l.tipo==='dis' && x>=l.xa-1e-9 && x<=l.xb+1e-9) q += (+l.val||0);
    if (l.tipo==='tri' && x>=l.xa-1e-9 && x<=l.xb+1e-9) {
      const span = l.xb - l.xa;
      const t = span > 1e-12 ? (x - l.xa) / span : 0;
      q += (+l.va||0) * (1 - t) + (+l.vb||0) * t;
    }
    if (l.tipo==='pol' && x>=l.xa-1e-9 && x<=l.xb+1e-9) {
      const v = evalExpr(l.expr,x,L);
      if (!isNaN(v)) q += fForceToSI(v);  // expr entered in user units
    }
  });
  return q;  // SI: N/m (force per length)
}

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
