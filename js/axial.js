// ══════════════════════════════════════════════════════════════
// axial.js — Módulo Axial FEM
// Sub-módulos: Ejes (1D barra escalonada) y Barras (2D truss)
// ══════════════════════════════════════════════════════════════

// ── SHARED ────────────────────────────────────────────────────
let aCurSub = 'ejes';

function aShowErr(m) {
  const e = document.getElementById('aErrBox');
  if (!e) return;
  e.textContent = m;
  e.style.display = m ? 'block' : 'none';
}

// ── UNIT SYSTEM ───────────────────────────────────────────────
let aUnitForce  = 'kN';    // 'N'|'kN'|'kgf'|'tf'
let aUnitLen    = 'm';     // 'm'|'cm'|'mm'
let aUnitDim    = 'cm';    // 'm'|'cm'|'mm'  — section cross-section dimensions
let aUnitE      = 'GPa';   // 'GPa'|'MPa'|'kgf/cm2'|'tf/cm2'
let aUnitStress = 'MPa';   // 'MPa'|'kPa'|'kgf/cm2'|'tf/cm2'

const _aForce  = FORCE_TO_N;                                                // ← shared.js
const _aLen    = LEN_TO_M;                                                  // ← shared.js
const _aDim    = LEN_TO_M;                                                  // ← shared.js
const _aE      = { GPa:1e9, MPa:1e6, 'kgf/cm2':KGFCM2_TO_PA, 'tf/cm2':TFCM2_TO_PA };
const _aStress = { MPa:1e-6, kPa:1e-3, 'kgf/cm2':1/KGFCM2_TO_PA, 'tf/cm2':1/TFCM2_TO_PA };

function aFtoSI(v)        { return v * _aForce[aUnitForce]; }
function aFfromSI(v)      { return v / _aForce[aUnitForce]; }
function aLtoSI(v)        { return v * _aLen[aUnitLen]; }
function aLfromSI(v)      { return v / _aLen[aUnitLen]; }
function aDimToSI(v)      { return v * _aDim[aUnitDim]; }
function aDimFromSI(v)    { return v / _aDim[aUnitDim]; }
function aEtoSI(v)        { return v * _aE[aUnitE]; }
function aEfromSI(v)      { return v / _aE[aUnitE]; }
function aStressFromSI(v) { return v * _aStress[aUnitStress]; }
function aStressLbl()     { return aUnitStress.replace('cm2', 'cm²'); }   // solo para mostrar
function aELbl()          { return aUnitE.replace('cm2', 'cm²'); }
function aLfmt(v)         { return aLfromSI(v).toFixed(4); }
function aDimFmt(v)       { return aDimFromSI(v).toFixed(4); }
function aFfmt(v)         { return aFfromSI(v).toFixed(4); }
function aAreaFromSI(v)   { const f = _aLen[aUnitLen]; return v / (f*f); }
function aAreaToSI(v)     { const f = _aLen[aUnitLen]; return v * f*f; }

let _aUnitOpen = false;
function aRenderUnitPanel() {
  const el = document.getElementById('aUnitPanel');
  if (!el) return;
  function row(lbl, opts, cur, fn) {
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.04)">
      <span style="font-size:9px;color:var(--txt3);white-space:nowrap;flex-shrink:0">${lbl}</span>
      <div style="display:flex;gap:3px;flex-wrap:nowrap">${opts.map(([v,l])=>
        `<button class="sec-type-btn${cur===v?' on':''}" onclick="${fn}('${v}')" style="font-size:10px;padding:3px 7px">${l}</button>`
      ).join('')}</div></div>`;
  }
  const body = _aUnitOpen ? `<div style="padding:2px 12px 10px;display:flex;flex-direction:column;gap:1px">
    ${row('Fuerza',   [['N','N'],['kN','kN'],['kgf','kgf'],['tf','tf']], aUnitForce, 'aSetUnitForce')}
    ${row('Longitud', [['m','m'],['cm','cm'],['mm','mm']], aUnitLen, 'aSetUnitLen')}
    ${row('Sección',  [['m','m'],['cm','cm'],['mm','mm']], aUnitDim, 'aSetUnitDim')}
    ${row('Módulo E', [['GPa','GPa'],['MPa','MPa'],['kgf/cm2','kgf/cm²'],['tf/cm2','tf/cm²']], aUnitE, 'aSetUnitE')}
    ${row('Tensión',  [['MPa','MPa'],['kPa','kPa'],['kgf/cm2','kgf/cm²'],['tf/cm2','tf/cm²']], aUnitStress, 'aSetUnitStress')}
  </div>` : '';
  const cur = `${aUnitForce} · ${aUnitLen} · ${aUnitDim} · ${aELbl()} · ${aStressLbl()}`;
  el.innerHTML = `<div style="border:1px solid var(--brd);border-radius:9px;margin-bottom:8px;overflow:hidden">
    <button onclick="_aUnitOpen=!_aUnitOpen;aRenderUnitPanel()"
      style="width:100%;display:flex;align-items:center;justify-content:space-between;padding:7px 12px;background:rgba(255,255,255,0.02);border:none;cursor:pointer;font-family:var(--mono);font-size:9px;color:var(--txt3);letter-spacing:.08em;text-transform:uppercase">
      <span>⚙ Unidades &nbsp;·&nbsp; <span style="color:var(--acc)">${cur}</span></span>
      <span style="font-size:11px;transform:rotate(${_aUnitOpen?180:0}deg);display:inline-block">▾</span>
    </button>${body}</div>`;
}
// Las cargas de "Ejes" y los resortes de extremo (kA, kB) se guardan en la unidad elegida:
// al cambiarla se convierten para que el problema físico no cambie (antes quedaba el mismo
// número con otra etiqueta). Lo demás (geometría, E, barras) ya se guarda en SI.
function _aScaleEjes(fF, fL) {          // fF: factor de fuerza; fL: factor de (fuerza/longitud)/fuerza
  eLoads.forEach(l => {
    const t = l.tipo || 'pun';
    if (t === 'pun') l.val = _uScale(l.val, fF);
    else if (t === 'dis') l.val = _uScale(l.val, fF * fL);
    else if (t === 'tri') { l.va = _uScale(l.va, fF * fL); l.vb = _uScale(l.vb, fF * fL); }
  });
}
function _aResolveShown() {
  const shown = aCurSub === 'barras' ? (typeof bLastSolveData !== 'undefined' && bLastSolveData) : (typeof eLastSolveData !== 'undefined' && eLastSolveData);
  if (shown) { try { aSolve(); } catch (e) {} }
}
function aSetUnitForce(v)  { if (!isUnitKey(_aForce, v)) return; _aScaleEjes(_aForce[aUnitForce] / _aForce[v], 1); aUnitForce=v; aRefresh(); _aResolveShown(); }
function aSetUnitLen(v)    { if (!isUnitKey(_aLen, v)) return; _aScaleEjes(1, _aLen[v] / _aLen[aUnitLen]); aUnitLen=v; aRefresh(); _aResolveShown(); }
function aSetUnitDim(v)    { aUnitDim=v;    aRefresh(); }
function aSetUnitE(v)      { aUnitE=v;      aRefresh(); }
function aSetUnitStress(v) { aUnitStress=v; aRefresh(); }
function aRefresh() {
  aRenderUnitPanel();
  eRenderSegs(); eRenderLoads(); eRenderBCFields();
  bRenderNodes(); bRenderBars(); bRenderSupports(); bRenderLoads();
  if (aCurSub === 'ejes') eDrawDiagram(); else bDrawTruss();
}

// ══════════════════════════════════════════════════════════════
// SUB-MODULE SWITCHER
// ══════════════════════════════════════════════════════════════
function switchAxialSub(sub) {
  aCurSub = sub;
  document.getElementById('aEjesAside').style.display    = sub === 'ejes'   ? 'flex' : 'none';
  document.getElementById('aBarrasAside').style.display  = sub === 'barras' ? 'flex' : 'none';
  document.getElementById('aSubBtnEjes').className   = 'sub-mod-btn' + (sub === 'ejes'   ? ' on' : '');
  document.getElementById('aSubBtnBarras').className = 'sub-mod-btn' + (sub === 'barras' ? ' on' : '');
  document.getElementById('aEjesRes').style.display    = sub === 'ejes'   ? '' : 'none';
  document.getElementById('aBarrasRes').style.display  = sub === 'barras' ? '' : 'none';
  aShowErr('');
  setTimeout(() => { sub === 'ejes' ? eDrawDiagram() : bDrawTruss(); }, 60);
}

// ── UNDO / REDO (covers both sub-modules via aGetProjectData) ──
const _aUndo = createUndoManager({
  snapshot: () => JSON.stringify(aGetProjectData()),
  restore:  snap => aApplyProjectData(JSON.parse(snap)),
  updateUI: (canU, canR) => {
    const u = document.getElementById('aUndoBtn'); if (u) u.disabled = !canU;
    const r = document.getElementById('aRedoBtn'); if (r) r.disabled = !canR;
  },
});
function aPushUndo()  { _aUndo.push(); }
function aTrackEdit() { _aUndo.trackEdit(); }
function aUndo()      { _aUndo.undo(); }
function aRedo()      { _aUndo.redo(); }
document.addEventListener('keydown', e => {
  if (document.getElementById('moduleAxial')?.style.display === 'none') return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'TEXTAREA') return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); aUndo(); }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y' || (e.shiftKey && (e.key === 'z' || e.key === 'Z')))) { e.preventDefault(); aRedo(); }
});

// ══════════════════════════════════════════════════════════════
// EJES — 1D AXIAL BAR
// ══════════════════════════════════════════════════════════════

// ── State ─────────────────────────────────────────────────────
let eSegs = [], eLoads = [];
let eSid = 0, eLid = 0;
let eGaps = [];   // gap[i] = holgura SI (m) entre segmento i y i+1
let eGapA = 0, eGapB = 0;  // holguras de extremo (m SI)
let eSprings = [];  // eSprings[i] = rigidez SI (N/m) del resorte en la unión i (entre segmento i e i+1)
let eIfType  = [];  // tipo de unión i: 'rig' (rígida) | 'gap' (holgura Δ) | 'spr' (resorte k)
// Carga puntual justo en una unión con resorte u holgura: el solver la aplica al extremo
// del tramo izquierdo (nodo del lado izquierdo de la unión). Devuelve el texto de la nota
// para la tarjeta de la carga, o '' si la carga no cae en una de esas uniones.
function eJointNote(l) {
  if ((l.tipo || 'pun') !== 'pun' || eSegs.length < 2) return '';
  const L = eGetL(), x = +l.x || 0;
  for (let i = 0; i < eSegs.length - 1; i++) {
    if (Math.abs(x - eSegs[i].xb) > L * 1e-9) continue;
    const t = eIfTypeAt(i);
    const what = t === 'spr' && (eSprings[i] || 0) > 0 ? 'resorte' : t === 'gap' && (eGaps[i] || 0) > 1e-15 ? 'holgura' : '';
    if (!what) return '';
    return `Cae justo en la unión ${i + 1} (con ${what}): se aplica al extremo del tramo izquierdo, antes del ${what}. ` +
           `Para aplicarla al tramo derecho, corré x un poco hacia la derecha.`;
  }
  return '';
}
function eUpdateJointNotes() {
  eLoads.forEach(l => {
    const el = document.getElementById('eJN' + l.id); if (!el) return;
    const t = eJointNote(l); el.textContent = t; el.style.display = t ? '' : 'none';
  });
}

function eIfTypeAt(i) {
  const t = eIfType[i];
  if (t === 'rig' || t === 'gap' || t === 'spr') return t;
  return (eGaps[i] || 0) > 1e-15 ? 'gap' : 'rig';   // proyectos viejos: solo tenían holgura
}
let eCharts = {};
let eLastSolveData = null;
// Rigidez de los resortes de extremo K_A, K_B en SI (N/m); null = valor inicial 10⁴ (fuerza/longitud
// del usuario). Antes vivían solo en el campo de texto: se perdían al guardar, al compartir y al
// cambiar de unidad (volvían a 10⁴).
let eKAsi = null, eKBsi = null;
const _eKdef = () => aFtoSI(1e4) / aLtoSI(1);
const _eKshow = v => +(aFfromSI(v) * aLtoSI(1)).toPrecision(6);
function eSetEndK(which, v) { aTrackEdit(); const k = Math.max(0, aFtoSI(v) / aLtoSI(1)); if (which === 'A') eKAsi = k; else eKBsi = k; eDrawDiagram(); }
let _eRedrawTimer = null;

function eGetL() { return eSegs.length ? eSegs[eSegs.length-1].xb : 1; }
// Datos de entrada de "Ejes" (ver vFields/vPoint/vSpan en shared.js). '' si está todo bien.
const _E_SEC_FIELDS = {
  rect:  [['b', 'el ancho b', 'req'], ['h', 'la altura h', 'req']],
  rectH: [['b', 'el ancho b', 'req'], ['h', 'la altura h', 'req'], ['t', 'el espesor t', 'pos']],
  circ:  [['d', 'el diámetro d', 'req']],
  circH: [['d', 'el diámetro d', 'req'], ['di', 'el diámetro interior', 'req']],
  compRect: [['b', 'el ancho b', 'req'], ['h', 'la altura h', 'req'], ['bI', 'el ancho del núcleo', 'pos'], ['hI', 'la altura del núcleo', 'pos'], ['E2', 'el módulo E del núcleo', 'pos']],
  compCirc: [['d', 'el diámetro d', 'req'], ['di', 'el diámetro del núcleo', 'pos'], ['E2', 'el módulo E del núcleo', 'pos']],
};
const _E_VAR_FIELDS = {
  circ: [['d2', 'el diámetro final', 'pos']],
  circH: [['d2', 'el diámetro final', 'pos'], ['di2', 'el diámetro interior final', 'nonneg']],
  rect: [['b2', 'el ancho final', 'pos'], ['h2', 'la altura final', 'pos']],
  rectH: [['b2', 'el ancho final', 'pos'], ['h2', 'la altura final', 'pos'], ['t2', 'el espesor final', 'pos']],
};
function eValidate() {
  const L = eGetL(), fx = v => `${aLfmt(v)} ${aUnitLen}`;
  if (!['FF', 'FC', 'CF', 'FS', 'SF', 'SC', 'SS'].includes(eIBC())) return 'Elegí las condiciones de borde (apoyos).';
  for (let i = 0; i < eSegs.length; i++) {
    const s = eSegs[i], p = `Segmento ${i + 1}`, st = s.secType || 'circ';
    if (!_E_SEC_FIELDS[st]) return `${p}: tipo de sección desconocido ("${st}").`;
    const e = vFields(s, [['E', 'el módulo E', 'req'], ..._E_SEC_FIELDS[st]], p)
           || (s.variable ? vFields(s, (_E_VAR_FIELDS[st] || []), p) : '');
    if (e) return e;
    if ((st === 'circH' || st === 'compCirc') && isNum(s.di) && +s.di >= +s.d) return `${p}: el diámetro interior debe ser menor que el exterior.`;
    if (st === 'rectH' && isNum(s.t) && 2 * +s.t >= Math.min(+s.b, +s.h)) return `${p}: el espesor t debe ser menor que la mitad del lado menor.`;
  }
  for (let i = 0; i < eSegs.length - 1; i++)
    if (eIfTypeAt(i) === 'spr' && !(eSprings[i] > 0)) return `Unión ${i + 1}: la rigidez del resorte debe ser mayor que 0.`;
  for (let i = 0; i < eLoads.length; i++) {
    const l = eLoads[i], p = `Carga ${i + 1}`, t = l.tipo || 'pun';
    let e = '';
    if (t === 'pun') e = vPoint(l.x, L, p, fx) || vFinite(l, ['val'], p);
    else if (t === 'dis') e = vSpan(l, L, p, fx) || vFinite(l, ['val'], p);
    else if (t === 'tri') e = vSpan(l, L, p, fx) || vFinite(l, ['va', 'vb'], p);
    else if (t === 'temp') e = vSpan(l, L, p, fx) || vFinite(l, ['alpha', 'DT'], p);
    else e = `${p}: tipo de carga desconocido ("${t}").`;
    if (e) return e;
  }
  return '';
}

function eGetN() { return clampN(document.getElementById('eN'), 20); }
function eIBC()  { return document.getElementById('eBC')?.value || 'FC'; }

// ── Segments ──────────────────────────────────────────────────
function eMkSeg(id, xa, xb) {
  return { id, xa, xb,
    secType:'circ', variable:false,
    d:0.05, di:0,     d2:undefined, di2:undefined,
    b:0.05, h:0.08,   b2:undefined, h2:undefined,
    t:0.005,          t2:undefined,
    bI:0.03, hI:0.05,
    E:200e9, E2:70e9, A:1.963e-3 };
}

function eAddSeg() {
  aPushUndo();
  const n = eSegs.length;
  if (n === 0) {
    const s = eMkSeg(++eSid, 0, 1);
    eSegs.push(s);
  } else {
    const last = eSegs[n-1];
    const len  = last.xb - last.xa;
    const s    = { ...last, id:++eSid,
      xa:+last.xb.toFixed(6), xb:+(last.xb+len).toFixed(6) };
    eSegs.push(s);
    eGaps.push(0);  // new interface starts with no gap
    eSprings.push(0); eIfType.push('rig');
  }
  eUpdateL(); eRenderSegs();
}

function eDelSeg(id) {
  if (eSegs.length <= 1) return;
  const i = eSegs.findIndex(s => s.id===id);
  if (i < 0) return;
  aPushUndo();
  if (i < eSegs.length-1) eSegs[i+1].xa = eSegs[i].xa;
  eSegs.splice(i, 1);
  // Remove gap: if deleting last segment → remove last gap; else remove gap at i (interface before next segment)
  const _ig = Math.min(i, eGaps.length-1);
  eGaps.splice(_ig, 1); eSprings.splice(_ig, 1); eIfType.splice(_ig, 1);
  eSegs[0].xa = 0;
  eUpdateL(); eRenderSegs();
}

function eSetGap(i, val) {
  aTrackEdit();
  const v = parseFloat(val);
  eGaps[i] = isNaN(v) || v < 0 ? 0 : aLtoSI(v);
  eDrawDiagram();
}

function eSetIfType(i, t) {
  aPushUndo();
  eIfType[i] = t;
  if (t !== 'gap') eGaps[i] = 0;
  if (t !== 'spr') eSprings[i] = 0;
  else if (!(eSprings[i] > 0)) eSprings[i] = aFtoSI(1e4) / aLtoSI(1);   // valor inicial: 10⁴ (fuerza/longitud del usuario)
  eRenderSegs();
}
// k en unidades del usuario (fuerza/longitud) → SI N/m
function eSetSpring(i, raw) {
  aTrackEdit();
  const v = parseSci(String(raw));
  eSprings[i] = isNaN(v) || v <= 0 ? 0 : aFtoSI(v) / aLtoSI(1);
  eDrawDiagram();
}

function eGetGapA() {
  const el = document.getElementById('eGapAInput');
  if (!el) return eGapA;
  const v = parseFloat(el.value);
  return isNaN(v) || v < 0 ? 0 : aLtoSI(v);
}
function eGetGapB() {
  const el = document.getElementById('eGapBInput');
  if (!el) return eGapB;
  const v = parseFloat(el.value);
  return isNaN(v) || v < 0 ? 0 : aLtoSI(v);
}

function eUpdateL() {
  const el = document.getElementById('eL');
  if (el) el.value = aLfmt(eGetL()) + ' ' + aUnitLen;
}

function eSetSegBoundary(id, val) {
  const v = parseFloat(val);
  if (isNaN(v)) return;
  const vSI = aLtoSI(v);
  const s = eSegs.find(s => s.id===id); if (!s) return;
  aTrackEdit();
  const i = eSegs.indexOf(s);
  s.xb = Math.max(s.xa+1e-6, Math.min(i<eSegs.length-1 ? eSegs[i+1].xb-1e-6 : Infinity, vSI));
  if (i < eSegs.length-1) eSegs[i+1].xa = s.xb;
  eUpdateL(); eRenderSegs();
}

// All length-type fields → SI via aLtoSI. E fields → Pa via _aE factor.
function eSetSeg(id, field, rawVal) {
  const s = eSegs.find(s => s.id===id); if (!s) return;
  const v = typeof rawVal==='number' ? rawVal : (parseSci ? parseSci(String(rawVal)) : parseFloat(rawVal));
  if (isNaN(v)) return;
  aTrackEdit();
  const lenFields = ['d','di','d2','di2','b','h','b2','h2','t','t2','bI','hI'];
  if (lenFields.includes(field)) {
    s[field] = aDimToSI(v);
    // Safety clamps
    if (field==='di'  && s.di  >= s.d)              s.di  = s.d  * 0.8;
    if (field==='di2' && s.di2 >= (s.d2||s.d))      s.di2 = (s.d2||s.d) * 0.8;
    if (field==='bI'  && s.bI  >= s.b)              s.bI  = s.b  * 0.7;
    if (field==='hI'  && s.hI  >= s.h)              s.hI  = s.h  * 0.7;
    if (field==='t') {
      const tMax = Math.min(s.b, s.h) / 2 - 1e-4;
      if (s.t > tMax) s.t = Math.max(1e-4, tMax);
    }
  } else if (field === 'E')  { s.E  = v * _aE[aUnitE]; }
  else if   (field === 'E2') { s.E2 = v * _aE[aUnitE]; }
  else if   (field === 'A')  { s.A  = aAreaToSI(v); }
  s.A = eComputeA(s);
  clearTimeout(_eRedrawTimer);
  _eRedrawTimer = setTimeout(() => { eDrawDiagram(); eDrawSegPreview(s); }, 120);
}

// Area of the section at its START dimensions
function eComputeA(s) {
  const st = s.secType || 'circ';
  if (st === 'rect')      return (s.b||0.05) * (s.h||0.08);
  if (st === 'rectH') {
    const b=s.b||0.05, h=s.h||0.08, t=Math.min(s.t||0.005, b/2-1e-4, h/2-1e-4);
    return b*h - (b-2*t)*(h-2*t);
  }
  if (st === 'circ')      return Math.PI*(s.d||0.05)**2/4;
  if (st === 'circH')     return Math.PI*((s.d||0.05)**2-(s.di||0.03)**2)/4;
  if (st === 'compRect')  return (s.b||0.05)*(s.h||0.08);
  if (st === 'compCirc')  return Math.PI*(s.d||0.05)**2/4;
  return s.A || 1e-4;
}

// Effective EA (composite-aware)
function eComputeEA(s) {
  const st = s.secType || 'circ';
  const E = s.E || 200e9;
  if (st === 'compRect') {
    const A_tot = (s.b||0.05)*(s.h||0.08);
    const A_in  = Math.min((s.bI||0.03)*(s.hI||0.05), A_tot*0.9);
    return E*(A_tot-A_in) + (s.E2||E)*A_in;
  }
  if (st === 'compCirc') {
    const A_tot = Math.PI*(s.d||0.05)**2/4;
    const A_in  = Math.min(Math.PI*(s.di||0.03)**2/4, A_tot*0.9);
    return E*(A_tot-A_in) + (s.E2||E)*A_in;
  }
  return E * eComputeA(s);
}

// Area at element midpoint (handles variable sections, not composite-aware)
function eGetAAtXm(s, xm) {
  if (!s.variable) return eComputeA(s);
  const segL = s.xb - s.xa;
  if (segL < 1e-12) return eComputeA(s);
  const t  = Math.max(0, Math.min(1, (xm - s.xa) / segL));
  const ip = (a, b) => a + (b !== undefined ? b - a : 0) * t;
  const si = { ...s,
    d:  ip(s.d||0.05,  s.d2),
    di: ip(s.di||0,    s.di2),
    b:  ip(s.b||0.05,  s.b2),
    h:  ip(s.h||0.08,  s.h2),
    t:  ip(s.t||0.005, s.t2),
  };
  return eComputeA(si);
}

// Interpolated EA at position xm (handles variable sections)
function eGetEAAt(s, xm) {
  if (!s.variable) return eComputeEA(s);
  const segL = s.xb - s.xa;
  const t = segL > 1e-12 ? Math.max(0, Math.min(1, (xm-s.xa)/segL)) : 0;
  const interp = (a, b) => a + (b !== undefined ? b-a : 0)*t;
  const si = { ...s,
    d:  interp(s.d||0.05, s.d2),
    di: interp(s.di||0,   s.di2),
    b:  interp(s.b||0.05, s.b2),
    h:  interp(s.h||0.08, s.h2),
    t:  interp(s.t||0.005,s.t2),
  };
  return eComputeEA(si);
}

function eGetSecType(s) { return s.secType || 'circ'; }

function eSetSecType(id, type) {
  const s = eSegs.find(s => s.id===id); if (!s) return;
  aPushUndo();
  s.secType = type;
  // Sensible defaults when switching into composite types
  if (type==='compCirc' && !(s.di>0)) s.di = s.d * 0.5;
  if (type==='compRect' && !(s.bI>0)) { s.bI = s.b*0.6; s.hI = s.h*0.6; }
  s.A = eComputeA(s);
  eRenderSegs();
}

function eToggleVariable(id) {
  const s = eSegs.find(s => s.id===id); if (!s) return;
  aPushUndo();
  s.variable = !s.variable;
  if (s.variable) {
    if (s.d2  === undefined) s.d2  = s.d;
    if (s.b2  === undefined) s.b2  = s.b;
    if (s.h2  === undefined) s.h2  = s.h;
    if (s.t2  === undefined) s.t2  = s.t || 0.005;
    if (s.di2 === undefined) s.di2 = s.di || 0;
  } else {
    delete s.d2; delete s.di2; delete s.b2; delete s.h2; delete s.t2;
  }
  eRenderSegs();
}

function eRenderSegs() {
  const cont = document.getElementById('eCSeg');
  if (!cont) return;

  const mainTypes = [
    {id:'rect',     label:'Rect.'},
    {id:'rectH',    label:'Rect.H'},
    {id:'circ',     label:'Circ.'},
    {id:'circH',    label:'Circ.H'},
    {id:'compRect', label:'C.Rect'},
    {id:'compCirc', label:'C.Circ'},
  ];

  function lenInp(sid, field, val, lbl, step) {
    return `<div class="f"><label>${lbl} (${aUnitDim})</label>
      <input type="number" value="${aDimFmt(val)}" step="${step||0.01}" min="0.0001"
        onchange="eSetSeg(${sid},'${field}',this.value);eRenderSegs()"></div>`;
  }
  function lenInpOpt(sid, field, val, lbl) {  // nullable (0 allowed)
    return `<div class="f"><label>${lbl} (${aUnitDim})</label>
      <input type="number" value="${aDimFmt(val||0)}" step="0.01" min="0"
        onchange="eSetSeg(${sid},'${field}',this.value);eRenderSegs()"></div>`;
  }

  cont.innerHTML = eSegs.map((s, i) => {
    const cur = eGetSecType(s);
    const v   = s.variable;

    // ── Section type buttons (3×2 grid) ───────────────────────
    const secTypeRow = `<div class="sec-type-row" style="grid-template-columns:repeat(3,1fr)">${
      mainTypes.map(t => `<button class="sec-type-btn${cur===t.id?' on':''}" onclick="eSetSecType(${s.id},'${t.id}')">${t.label}</button>`).join('')
    }</div>`;

    // ── Variable toggle ────────────────────────────────────────
    const canBeVar = !cur.startsWith('comp');
    const varBtn = canBeVar ? `<button class="sec-type-btn${v?' on':''}"
      onclick="eToggleVariable(${s.id})"
      style="width:100%;margin-bottom:6px;font-size:9px">
      ${v ? '◀▶ Variable activo' : '◀▶ Sección variable'}
    </button>` : '';

    // ── Dimension fields ───────────────────────────────────────
    let dimRow = '';
    if (cur === 'rect') {
      if (v) {
        dimRow = `
        <p class="subhint" style="margin-bottom:3px">Inicio (x = ${aLfmt(s.xa)} ${aUnitLen})</p>
        <div class="r2">${lenInp(s.id,'b',s.b,'b — ancho')}${lenInp(s.id,'h',s.h,'h — alto')}</div>
        <p class="subhint" style="margin-bottom:3px">Fin (x = ${aLfmt(s.xb)} ${aUnitLen})</p>
        <div class="r2">${lenInp(s.id,'b2',s.b2??s.b,'b fin')}${lenInp(s.id,'h2',s.h2??s.h,'h fin')}</div>`;
      } else {
        dimRow = `<div class="r2">${lenInp(s.id,'b',s.b,'b — ancho')}${lenInp(s.id,'h',s.h,'h — alto')}</div>`;
      }
    } else if (cur === 'rectH') {
      const lbl = v ? 'Inicio — ' : '';
      dimRow = `<div class="r2">${lenInp(s.id,'b',s.b,lbl+'B ext.')}${lenInp(s.id,'h',s.h,lbl+'H ext.')}</div>
        <div class="r1">${lenInp(s.id,'t',s.t||0.005,'t — espesor pared',0.0005)}</div>`;
      if (v) dimRow += `
        <p class="subhint" style="margin-bottom:3px">Fin</p>
        <div class="r2">${lenInp(s.id,'b2',s.b2??s.b,'B fin')}${lenInp(s.id,'h2',s.h2??s.h,'H fin')}</div>
        <div class="r1">${lenInp(s.id,'t2',s.t2??s.t??0.005,'t fin',0.0005)}</div>`;
    } else if (cur === 'circ') {
      if (v) {
        dimRow = `
        <div class="r2">
          ${lenInp(s.id,'d',s.d,'d inicio')}
          ${lenInp(s.id,'d2',s.d2??s.d,'d fin')}
        </div>`;
      } else {
        dimRow = `<div class="r1">${lenInp(s.id,'d',s.d,'d — diámetro')}</div>`;
      }
    } else if (cur === 'circH') {
      if (v) {
        dimRow = `
        <div class="r2">${lenInp(s.id,'d',s.d,'D inicio')}${lenInp(s.id,'d2',s.d2??s.d,'D fin')}</div>
        <div class="r2">${lenInpOpt(s.id,'di',s.di,'d_i inicio')}${lenInpOpt(s.id,'di2',s.di2??s.di,'d_i fin')}</div>`;
      } else {
        dimRow = `<div class="r2">${lenInp(s.id,'d',s.d,'D — ext.')}${lenInpOpt(s.id,'di',s.di,'d — int.')}</div>`;
      }
    } else if (cur === 'compRect') {
      dimRow = `
        <p class="subhint" style="margin-bottom:3px">Sección exterior (material 1)</p>
        <div class="r2">${lenInp(s.id,'b',s.b,'B ext.')}${lenInp(s.id,'h',s.h,'H ext.')}</div>
        <p class="subhint" style="margin-bottom:3px">Sección interior (material 2)</p>
        <div class="r2">${lenInp(s.id,'bI',s.bI||s.b*0.6,'b int.')}${lenInp(s.id,'hI',s.hI||s.h*0.6,'h int.')}</div>`;
    } else if (cur === 'compCirc') {
      dimRow = `<div class="r2">${lenInp(s.id,'d',s.d,'D — ext.')}${lenInpOpt(s.id,'di',s.di,'d — int. (interfaz)')}</div>`;
    }

    // ── E fields ────────────────────────────────────────────────
    const isComp = cur.startsWith('comp');
    const Eval  = +aEfromSI(s.E).toFixed(6);
    const E2val = +aEfromSI(s.E2).toFixed(6);
    let eRows = `<div class="r1"><div class="f">
      <label>${isComp ? 'E₁ — material exterior' : 'E — módulo de elasticidad'} (${aELbl()})</label>
      <input type="number" value="${Eval}" step="any" min="0.0001"
        onchange="eSetSeg(${s.id},'E',this.value);eRenderSegs()">
    </div></div>`;
    if (isComp) {
      eRows += `<div class="r1"><div class="f">
        <label>E₂ — material interior (${aELbl()})</label>
        <input type="number" value="${E2val}" step="any" min="0.0001"
          onchange="eSetSeg(${s.id},'E2',this.value);eRenderSegs()">
      </div></div>`;
    }

    // ── Properties panel ────────────────────────────────────────
    const A_cm2 = (eComputeA(s) * 1e4).toFixed(4);
    const EA_eff = eComputeEA(s);
    const Eeff_GPa = (EA_eff / eComputeA(s) / 1e9).toFixed(2);
    const props = `
    <div style="background:rgba(245,200,66,0.05);border:1px solid rgba(245,200,66,0.15);border-radius:8px;padding:7px 10px;margin-top:6px">
      <p style="font-family:var(--mono);font-size:9px;color:var(--txt3);letter-spacing:.08em;text-transform:uppercase;margin-bottom:5px">Propiedades</p>
      <div style="display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font-family:var(--mono);font-size:10px">
        <span style="color:var(--txt3)">A =</span><span style="color:var(--acc)">${A_cm2} cm²</span>
        ${isComp ? `<span style="color:var(--txt3)">E_ef =</span><span style="color:var(--txt2)">${aEfromSI(EA_eff/eComputeA(s)).toFixed(4)} ${aELbl()}</span>` :
                   `<span style="color:var(--txt3)">E =</span><span style="color:var(--txt2)">${aEfromSI(s.E).toFixed(4)} ${aELbl()}</span>`}
        <span style="color:var(--txt3)">L =</span><span style="color:var(--txt2)">${aLfmt(s.xb-s.xa)} ${aUnitLen}</span>
      </div>
    </div>`;

    // (antes esto era un "return" y el separador de la unión de abajo nunca se mostraba)
    const card = `<div class="card">
      <div class="card-head">
        <span class="badge b-seg">segmento ${i+1}</span>
        ${eSegs.length>1 ? `<button class="del" onclick="eDelSeg(${s.id})">&#x2715;</button>` : ''}
      </div>
      <div class="r2">
        <div class="f readonly"><label>x inicio (${aUnitLen})</label><input type="number" value="${aLfmt(s.xa)}" disabled></div>
        <div class="f"><label>x fin (${aUnitLen})</label>
          <input type="number" value="${aLfmt(s.xb)}" step="0.001"
            min="${(aLfromSI(s.xa)+0.001).toFixed(4)}"
            onchange="eSetSegBoundary(${s.id},this.value)">
        </div>
      </div>
      ${secTypeRow}
      ${varBtn}
      ${dimRow}
      ${eRows}
      <canvas class="seg-sec-preview" id="eSegPrev_${s.id}"></canvas>
      ${props}
    </div>`;

    // ── Unión entre segmentos: rígida / holgura Δ / resorte k ───────
    if (i < eSegs.length - 1) {
      const typ = eIfTypeAt(i);
      const gapVal = aLfromSI(eGaps[i] || 0).toFixed(4);
      const kVal = eSprings[i] > 0 ? +(aFfromSI(eSprings[i]) * aLtoSI(1)).toPrecision(6) : '';
      const act = typ !== 'rig';
      const colT = typ === 'spr' ? '#f5c842' : '#60b8f5';
      const opt = (v, t) => `<option value="${v}"${typ===v?' selected':''}>${t}</option>`;
      const inp = typ === 'gap'
        ? `<span style="font-size:9px;color:var(--txt3)">Δ (${aUnitLen})</span>
           <input type="number" value="${gapVal}" step="0.0001" min="0" aria-label="Holgura de la unión ${i+1}"
             style="width:80px;font-family:var(--mono);font-size:10px;background:rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.15);border-radius:4px;padding:3px 6px;color:${colT}"
             onchange="eSetGap(${i},this.value);eRenderSegs()">`
        : typ === 'spr'
        ? `<span style="font-size:9px;color:var(--txt3)">k (${aUnitForce}/${aUnitLen})</span>
           <input type="text" value="${kVal}" aria-label="Rigidez del resorte de la unión ${i+1}"
             style="width:90px;font-family:var(--mono);font-size:10px;background:rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.15);border-radius:4px;padding:3px 6px;color:${colT}"
             onchange="eSetSpring(${i},this.value);eRenderSegs()">`
        : '';
      return card + `
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:5px 10px;margin:2px 0;
          background:${act?(typ==='spr'?'rgba(245,200,66,0.07)':'rgba(96,184,245,0.07)'):'rgba(255,255,255,0.02)'};
          border-radius:7px;border:1px dashed ${act?(typ==='spr'?'rgba(245,200,66,0.45)':'rgba(96,184,245,0.4)'):'rgba(255,255,255,0.1)'}">
          <span style="font-size:10px">${typ==='spr'?'⌇':'↔'}</span>
          <span style="font-size:9px;color:var(--txt3)">Unión ${i+1}</span>
          <select aria-label="Tipo de unión ${i+1}" onchange="eSetIfType(${i},this.value)"
            style="font-size:10px;background:rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.15);border-radius:4px;padding:2px 4px;color:var(--txt2)">
            ${opt('rig','Rígida')}${opt('gap','Holgura Δ')}${opt('spr','Resorte k')}
          </select>
          <span style="flex:1"></span>${inp}
        </div>`;
    }
    return card;
  }).join('');

  eUpdateL();
  eDrawDiagram();
  setTimeout(() => eSegs.forEach(s => eDrawSegPreview(s)), 0);
}

// ── BCs ───────────────────────────────────────────────────────
function eRenderBCFields() {
  const bc  = eIBC();
  const box = document.getElementById('eBCExtra');
  if (!box) return;
  let html = '';
  if (bc[0]==='S') { if (eKAsi === null) eKAsi = _eKdef();
    html += sciField({label:`K_A (${aUnitForce}/${aUnitLen})`, id:'eKA', value:_eKshow(eKAsi), min:0, onChangeFn:"eSetEndK('A',__v__)"}); }
  if (bc[1]==='S') { if (eKBsi === null) eKBsi = _eKdef();
    html += sciField({label:`K_B (${aUnitForce}/${aUnitLen})`, id:'eKB', value:_eKshow(eKBsi), min:0, onChangeFn:"eSetEndK('B',__v__)"}); }
  if (bc[0]==='F') html += `<div class="f"><label>Δ_A — holgura extremo izq. (${aUnitLen})</label>
    <input id="eGapAInput" type="number" value="${aLfromSI(eGapA).toFixed(4)}" step="0.001" min="0"
      onchange="eGapA=aLtoSI(parseFloat(this.value)||0);eDrawDiagram()"></div>`;
  if (bc[1]==='F') html += `<div class="f"><label>Δ_B — holgura extremo der. (${aUnitLen})</label>
    <input id="eGapBInput" type="number" value="${aLfromSI(eGapB).toFixed(4)}" step="0.001" min="0"
      onchange="eGapB=aLtoSI(parseFloat(this.value)||0);eDrawDiagram()"></div>`;
  box.innerHTML = html;
  box.style.display = html ? '' : 'none';
  setTimeout(initSciBadges, 0);
  eDrawDiagram();   // update canvas whenever BC changes
}
// Spring K in user units (force/length) → SI N/m
function eGetKA() {
  return eKAsi === null ? _eKdef() : eKAsi;
}
function eGetKB() {
  return eKBsi === null ? _eKdef() : eKBsi;
}

// ── Loads ─────────────────────────────────────────────────────
function eAddLoad(tipo) {
  aPushUndo();
  const L = eGetL();
  tipo = tipo || 'pun';
  if      (tipo==='pun')  eLoads.push({id:++eLid, tipo:'pun',  x:L/2, val:0});
  else if (tipo==='dis')  eLoads.push({id:++eLid, tipo:'dis',  xa:0, xb:L, val:0});
  else if (tipo==='tri')  eLoads.push({id:++eLid, tipo:'tri',  xa:0, xb:L, va:0, vb:0});
  else if (tipo==='temp') eLoads.push({id:++eLid, tipo:'temp', xa:0, xb:L, alpha:12e-6, DT:20, alphaUnit:'micro'});
  eRenderLoads();
}

function eDelLoad(id) {
  const i = eLoads.findIndex(l=>l.id===id);
  if (i < 0) return;
  aPushUndo();
  eLoads.splice(i, 1);
  eRenderLoads();
}

function eSetLoad(id, field, rawVal) {
  const l = eLoads.find(l => l.id===id); if (!l) return;
  aTrackEdit();
  const posFields = ['x','xa','xb'];
  if (posFields.includes(field)) {
    const v = parseFloat(rawVal); if (!isNaN(v)) l[field] = aLtoSI(v);
  } else if (field === 'DT') {
    l.DT = parseFloat(rawVal) || 0;
  } else if (field === 'alpha') {
    const v = typeof rawVal==='number' ? rawVal : parseSci(String(rawVal));
    const factor = l.alphaUnit === 'si' ? 1 : 1e-6;
    l.alpha = isNaN(v) ? 12e-6 : v * factor;
  } else {
    const v = typeof rawVal==='number' ? rawVal : parseSci(String(rawVal));
    l[field] = isNaN(v) ? 0 : v;             // val/va/vb in user units
  }
  clearTimeout(_eRedrawTimer);
  _eRedrawTimer = setTimeout(eDrawDiagram, 120);
}

function eRenderLoads() {
  eDrawDiagram();
  const hint = document.getElementById('eHLoad');
  if (hint) hint.style.display = eLoads.length ? 'none' : 'block';
  const cont = document.getElementById('eCLoad'); if (!cont) return;

  const qUnit = `${aUnitForce}/${aUnitLen}`;
  cont.innerHTML = eLoads.map(l => {
    const tipo = l.tipo || 'pun';
    const badge = {pun:'b-pun', dis:'b-dis', tri:'b-dis', temp:'b-pol'}[tipo] || 'b-pun';
    const label = {pun:'Puntual', dis:'Distribuida', tri:'Triangular', temp:'Temperatura'}[tipo];
    let body = '';

    if (tipo === 'pun') {
      body = `<div class="r2">
        <div class="f"><label>x (${aUnitLen})</label>
          <input type="number" value="${aLfmt(l.x||0)}" step="0.01"
            onchange="eSetLoad(${l.id},'x',this.value)">
        </div>
        ${sciField({label:`P (${aUnitForce}) <span style="font-size:8px;color:var(--txt3)">→+</span>`,
          value:l.val||0, onChangeFn:`eSetLoad(${l.id},'val',__v__)`})}
      </div>
      <div class="ejoint-note" id="eJN${l.id}" style="display:none"></div>`;

    } else if (tipo === 'dis') {
      body = `<div class="r2">
        <div class="f"><label>x inicio (${aUnitLen})</label>
          <input type="number" value="${aLfmt(l.xa||0)}" step="0.01"
            onchange="eSetLoad(${l.id},'xa',this.value)">
        </div>
        <div class="f"><label>x fin (${aUnitLen})</label>
          <input type="number" value="${aLfmt(l.xb||eGetL())}" step="0.01"
            onchange="eSetLoad(${l.id},'xb',this.value)">
        </div>
      </div>
      <div class="r1">
        ${sciField({label:`f (${qUnit}) <span style="font-size:8px;color:var(--txt3)">→+</span>`,
          value:l.val||0, onChangeFn:`eSetLoad(${l.id},'val',__v__)`})}
      </div>`;

    } else if (tipo === 'tri') {
      body = `<div class="r2">
        <div class="f"><label>x inicio (${aUnitLen})</label>
          <input type="number" value="${aLfmt(l.xa||0)}" step="0.01"
            onchange="eSetLoad(${l.id},'xa',this.value)">
        </div>
        <div class="f"><label>x fin (${aUnitLen})</label>
          <input type="number" value="${aLfmt(l.xb||eGetL())}" step="0.01"
            onchange="eSetLoad(${l.id},'xb',this.value)">
        </div>
      </div>
      <div class="r2">
        ${sciField({label:`f_a (${qUnit})`, value:l.va||0, onChangeFn:`eSetLoad(${l.id},'va',__v__)`})}
        ${sciField({label:`f_b (${qUnit})`, value:l.vb||0, onChangeFn:`eSetLoad(${l.id},'vb',__v__)`})}
      </div>
      <p class="subhint" style="margin-top:2px">q_a = intensidad en x inicio · q_b = intensidad en x fin · →+</p>`;

    } else if (tipo === 'temp') {
      body = `<div class="r2">
        <div class="f"><label>x inicio (${aUnitLen})</label>
          <input type="number" value="${aLfmt(l.xa||0)}" step="0.01"
            onchange="eSetLoad(${l.id},'xa',this.value)">
        </div>
        <div class="f"><label>x fin (${aUnitLen})</label>
          <input type="number" value="${aLfmt(l.xb||eGetL())}" step="0.01"
            onchange="eSetLoad(${l.id},'xb',this.value)">
        </div>
      </div>
      <div class="r2">
        <div style="display:flex;gap:4px;align-items:flex-end;margin-bottom:4px">
          <div style="flex:1">${sciField({
            label: `α (${l.alphaUnit==='si'?'1/°C':'µ/°C'})`,
            value: l.alphaUnit==='si' ? +(l.alpha||12e-6).toFixed(8) : +((l.alpha||12e-6)*1e6).toFixed(3),
            onChangeFn:`eSetLoad(${l.id},'alpha',__v__)`
          })}</div>
          <div style="display:flex;flex-direction:column;gap:2px;padding-bottom:2px">
            <button class="sec-type-btn${l.alphaUnit!=='si'?' on':''}" style="font-size:9px;padding:2px 6px"
              onclick="eLoads.find(l=>l.id===${l.id}).alphaUnit='micro';eRenderLoads()">µ/°C</button>
            <button class="sec-type-btn${l.alphaUnit==='si'?' on':''}" style="font-size:9px;padding:2px 6px"
              onclick="eLoads.find(l=>l.id===${l.id}).alphaUnit='si';eRenderLoads()">1/°C</button>
          </div>
        </div>
        <div class="f"><label>ΔT (°C) &nbsp;<span style="font-size:8px;color:var(--txt3)">+ = calentamiento</span></label>
          <input type="number" value="${l.DT??20}" step="1"
            onchange="eSetLoad(${l.id},'DT',this.value)">
        </div>
      </div>
      <p class="subhint" style="margin-top:2px">N_T = EA·α·ΔT · expansión libre bloqueda por apoyos</p>`;
    }

    return `<div class="card">
      <div class="card-head">
        <span class="badge ${badge}">${label}</span>
        <button class="del" onclick="eDelLoad(${l.id})">&#x2715;</button>
      </div>
      ${body}
    </div>`;
  }).join('');
  eUpdateJointNotes();
  setTimeout(initSciBadges, 0);
}

// ── Solver helpers ────────────────────────────────────────────
// Solve K·u = F with prescribed DOFs; returns full u or null.
// K: filas dispersas (Map columna → valor). La matriz de una barra 1D es de banda angosta
// (las uniones con holgura o resorte desdoblan un nodo en dos GDL vecinos), así que se
// resuelve en banda: O(n). Antes era densa con LU O(n³): 2000 elementos tardaban ~7 s y
// 4000, casi un minuto.
function eKAdd(K, i, j, v) { const r = K[i]; r.set(j, (r.get(j) || 0) + v); }
function eSolveSystem(K, F, prescribed, ndof) {
  const u = new Array(ndof).fill(0);
  const presMap = new Map(prescribed.map(p => [p.dof, p.val]));
  prescribed.forEach(p => { u[p.dof] = p.val; });
  const fi = new Int32Array(ndof).fill(-1), free = [];
  for (let i = 0; i < ndof; i++) if (!presMap.has(i)) { fi[i] = free.length; free.push(i); }
  if (free.length === 0) return u;
  const nF = free.length;
  let bw = 0;
  free.forEach((gi, i) => K[gi].forEach((v, gj) => { if (v !== 0 && fi[gj] >= 0) bw = Math.max(bw, Math.abs(fi[gj] - i)); }));
  const KB = Array.from({length:nF}, () => new Float64Array(2 * bw + 1));
  const Ff = new Array(nF).fill(0);
  free.forEach((gi, i) => {
    Ff[i] = F[gi];
    K[gi].forEach((v, gj) => {
      if (presMap.has(gj)) Ff[i] -= v * presMap.get(gj);
      else KB[i][bw + fi[gj] - i] += v;
    });
  });
  const uf = bandedSolve(bw, KB, Ff, PIVOT_REL);
  if (!uf) return null;
  free.forEach((gi, i) => { u[gi] = uf[i]; });
  return u;
}

// ── Solver ────────────────────────────────────────────────────
function eSolve() {
  aShowErr('');
  if (!eSegs.length) { aShowErr('Agrega al menos un segmento.'); return; }
  if (eSegs.some(s => !(+s.xb - +s.xa > 0))) { aShowErr('Hay un segmento de longitud nula: revisá sus extremos.'); return; }
  { const vErr = eValidate(); if (vErr) { aShowErr(vErr); return; } }
  const bc = eIBC();
  const L = eGetL(), nPer = eGetN();
  // Malla: cada segmento se divide en ≈ nPer elementos (hay un nodo exacto en cada unión)
  // y además se pone un nodo en cada carga puntual y en los bordes de las cargas
  // repartidas: antes una carga puntual entre nodos se corría al nodo más cercano
  // (hasta le/2). Dentro del segmento, los nPer elementos se reparten entre los
  // tramos que dejan esos puntos, en proporción a su largo (al menos uno por tramo).
  const lp = [];
  eLoads.forEach(l => {
    if ((l.tipo || 'pun') === 'pun') lp.push(+l.x || 0);
    else lp.push(+l.xa || 0, l.xb !== undefined ? +l.xb : L);
  });
  const X = [0];
  eSegs.forEach(s => {
    const xa = +s.xa, xb = +s.xb, len = xb - xa, tol = len * 1e-9;
    const p = [xa, ...lp.filter(x => isFinite(x) && x > xa + tol && x < xb - tol), xb].sort((u, v) => u - v)
                .filter((x, i, arr) => i === 0 || x - arr[i - 1] > tol);
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1], m = Math.max(1, Math.round(nPer * (b - a) / len));
      for (let k = 1; k <= m; k++) X.push(k === m ? b : a + (b - a) * k / m);
    }
  });
  X[X.length - 1] = L;
  const nEl = X.length - 1;
  const ndof = nEl + 1;
  const lee = Array.from({length:nEl}, (_, e) => X[e+1] - X[e]);
  const le  = L / nEl;   // longitud media (solo informativa)
  const nodeAt = x => {  // nodo más cercano a x
    let b = 0; for (let j = 1; j < ndof; j++) if (Math.abs(X[j]-x) < Math.abs(X[b]-x)) b = j;
    return b;
  };

  // Build EA per element
  const EAe = [];
  for (let e = 0; e < nEl; e++) {
    const xm = (X[e]+X[e+1])/2;
    const s = eSegs.find(s=>xm>=s.xa-1e-9&&xm<=s.xb+1e-9)||eSegs[eSegs.length-1];
    EAe.push(eGetEAAt(s, xm));
  }
  if (EAe.some(ea => !(ea > 0) || !isFinite(ea))) {
    aShowErr('Hay un segmento con rigidez EA inválida. Revisá el módulo E y las dimensiones de la sección.');
    return;
  }

  // ── Internal gap nodes ────────────────────────────────────────
  // Each active gap at a segment interface splits a mesh node into two DOFs (k_L, k_R).
  // dofL(j) = left-side expanded DOF of node j
  // dofR(j) = right-side expanded DOF of node j (= dofL(j)+1 if j is a gap node)
  // Uniones con holgura o con resorte: el nodo de la unión se desdobla en dos GDL.
  const gapEntries = [], sprEntries = [];
  for (let i = 0; i < eSegs.length - 1; i++) {
    const k = nodeAt(eSegs[i].xb);   // nodo exacto de la unión i (es un punto de quiebre de la malla)
    const typ = eIfTypeAt(i);
    if (typ === 'gap' && (eGaps[i] || 0) > 1e-15) gapEntries.push({k, delta: eGaps[i], i});
    if (typ === 'spr' && (eSprings[i] || 0) > 0)   sprEntries.push({k, ks: eSprings[i], i});
  }
  gapEntries.sort((a, b) => a.k - b.k);
  const gapSet = new Set([...gapEntries, ...sprEntries].map(g => g.k));

  const dofOffset = new Array(ndof).fill(0);
  let gOff = 0;
  for (let j = 0; j < ndof; j++) {
    dofOffset[j] = gOff;
    if (gapSet.has(j)) gOff++;
  }
  const dofL = j => j + dofOffset[j];
  const dofR = j => j + dofOffset[j] + (gapSet.has(j) ? 1 : 0);
  const ndof_exp = ndof + gapSet.size;

  // ── Assemble expanded stiffness and load vector ───────────────
  const K = Array.from({length:ndof_exp}, () => new Map());
  const Fv = new Array(ndof_exp).fill(0);
  // Cargas nodales equivalentes de cada elemento (extremo izq./der.); sirven para
  // recuperar N exacto en los extremos: N_izq = N_e + f1, N_der = N_e − f2.
  const fe1 = new Array(nEl).fill(0), fe2 = new Array(nEl).fill(0);

  for (let e = 0; e < nEl; e++) {
    const k = EAe[e]/lee[e];
    const iL = dofR(e), iR = dofL(e+1);
    eKAdd(K,iL,iL,k); eKAdd(K,iL,iR,-k); eKAdd(K,iR,iL,-k); eKAdd(K,iR,iR,k);
  }
  // Resortes en serie en las uniones: ks·(u_R − u_L)
  sprEntries.forEach(sp => {
    const a = dofL(sp.k), b = dofR(sp.k);
    eKAdd(K,a,a,sp.ks); eKAdd(K,a,b,-sp.ks); eKAdd(K,b,a,-sp.ks); eKAdd(K,b,b,sp.ks);
  });
  if (bc[0]==='S') eKAdd(K, dofR(0), dofR(0), eGetKA());
  if (bc[1]==='S') eKAdd(K, dofL(ndof-1), dofL(ndof-1), eGetKB());

  eLoads.forEach(l => {
    const tipo = l.tipo || 'pun';
    if (tipo === 'pun') {
      const Fsi = aFtoSI(l.val||0);
      const i   = nodeAt(l.x||0);
      Fv[dofL(i)] += Fsi;
    } else if (tipo === 'dis') {
      const q = aFtoSI(l.val||0) / aLtoSI(1);
      const xa = l.xa||0, xb = l.xb||L;
      for (let e = 0; e < nEl; e++) {
        const xe=X[e], xep1=X[e+1], le_=lee[e];
        const x1=Math.max(xa,xe), x2=Math.min(xb,xep1);
        if (x2<=x1+1e-15) continue;
        const f1 = q/le_ * (xep1*(x2-x1) - (x2**2-x1**2)/2);
        const f2 = q/le_ * ((x2**2-x1**2)/2 - xe*(x2-x1));
        Fv[dofR(e)] += f1; Fv[dofL(e+1)] += f2; fe1[e] += f1; fe2[e] += f2;
      }
    } else if (tipo === 'tri') {
      const va_si = aFtoSI(l.va||0) / aLtoSI(1);
      const vb_si = aFtoSI(l.vb||0) / aLtoSI(1);
      const xa=l.xa||0, xb=l.xb||L;
      const span = xb-xa; if (Math.abs(span)<1e-12) return;
      const A_c = va_si - (vb_si-va_si)*xa/span;
      const B_c = (vb_si-va_si)/span;
      for (let e = 0; e < nEl; e++) {
        const xe=X[e], xep1=X[e+1], le_=lee[e];
        const x1=Math.max(xa,xe), x2=Math.min(xb,xep1);
        if (x2<=x1+1e-15) continue;
        const Ii = x => A_c*xep1*x + B_c*xep1*x**2/2 - A_c*x**2/2 - B_c*x**3/3;
        const Ij = x => A_c*x**2/2 + B_c*x**3/3 - A_c*xe*x - B_c*xe*x**2/2;
        const f1 = (Ii(x2)-Ii(x1))/le_, f2 = (Ij(x2)-Ij(x1))/le_;
        Fv[dofR(e)] += f1; Fv[dofL(e+1)] += f2; fe1[e] += f1; fe2[e] += f2;
      }
    } else if (tipo === 'temp') {
      const alpha = l.alpha || 12e-6, DT = l.DT || 0;
      const xa=l.xa||0, xb=l.xb||L;
      for (let e = 0; e < nEl; e++) {
        const xe=X[e], xep1=X[e+1];
        const x1=Math.max(xa,xe), x2=Math.min(xb,xep1);
        if (x2<=x1+1e-15) continue;
        const fT = EAe[e]*alpha*DT*(x2-x1)/lee[e];
        Fv[dofR(e)]   -= fT; fe1[e] -= fT;
        Fv[dofL(e+1)] += fT; fe2[e] += fT;
      }
    }
  });

  // ── Phase 1: solve with gaps OPEN (no contact) ───────────────
  const gapA = eGetGapA(), gapB = eGetGapB();
  const pres1 = [];
  if (bc[0]==='F' && gapA <= 1e-15) pres1.push({dof: dofR(0),      val: 0});
  if (bc[1]==='F' && gapB <= 1e-15) pres1.push({dof: dofL(ndof-1), val: 0});

  // Check minimum stability (need at least one fixed DOF or spring)
  const hasFixedA = bc[0]==='F' || bc[0]==='S';
  const hasFixedB = bc[1]==='F' || bc[1]==='S';
  if (!hasFixedA && !hasFixedB) { aShowErr('Estructura inestable (sin apoyos).'); return; }

  // ── Contacto (conjunto activo) ────────────────────────────────
  // Se parte con todas las holguras abiertas y se itera: una holgura abierta que se
  // superpone (u_izq − u_der ≥ Δ) se cierra; una cerrada que tracciona se abre; hasta que
  // nada cambia. Antes había una sola pasada, y la primera resolvía un sistema singular
  // (tramo suelto) que dependía del redondeo del LU: daba u de 10⁹ m o "singular".
  // Cada holgura abierta lleva un resorte "débil" (1e-9 de la rigidez del elemento más
  // blando) para que un tramo suelto sin carga no deje el sistema singular; si al final ese
  // resorte transmite fuerza apreciable, la pieza está realmente suelta → inestable.
  const kW = 1e-9 * Math.min(...EAe.map((ea, e) => ea / lee[e]));
  const fRef = Math.max(1e-30, ...Fv.map(Math.abs));
  const endA = bc[0]==='F' && gapA > 1e-15 ? { dof: dofR(0),      val: -gapA, delta: gapA, sgn: +1, label: 'Tope A' } : null;
  const endB = bc[1]==='F' && gapB > 1e-15 ? { dof: dofL(ndof-1), val:  gapB, delta: gapB, sgn: -1, label: 'Tope B' } : null;
  const rowDot = (i, u) => { let v = 0; K[i].forEach((kij, j) => { v += kij * u[j]; }); return v; };
  const closedG = new Set();            // índices de gapEntries en contacto
  let closedA = false, closedB = false, u_exp = null, uFirst = null, iter = 0;
  for (; iter < 30; iter++) {
    const Kc = K.map(row => new Map(row)), Fc = [...Fv], pres = [...pres1];
    const addW = (a, b) => { eKAdd(Kc, a, a, kW); if (b >= 0) { eKAdd(Kc, b, b, kW); eKAdd(Kc, a, b, -kW); eKAdd(Kc, b, a, -kW); } };
    const slaves = [];
    gapEntries.forEach((g, gi) => {
      const kL = dofL(g.k), kR = dofR(g.k);
      if (!closedG.has(gi)) { addW(kL, kR); return; }
      // Contacto: u_kR = u_kL − Δ. Columnas: se sustituye u_kR; filas: la ecuación de kR se
      // suma a la de kL (equilibrio del nodo unido).
      for (let i = 0; i < ndof_exp; i++) {
        const v = Kc[i].get(kR); if (v === undefined) continue;
        Fc[i] += v * g.delta; eKAdd(Kc, i, kL, v); Kc[i].delete(kR);
      }
      Kc[kR].forEach((v, j) => eKAdd(Kc, kL, j, v));
      Kc[kR] = new Map([[kR, 1]]);
      Fc[kL] += Fc[kR]; Fc[kR] = 0;
      pres.push({dof: kR, val: 0});
      slaves.push({slave: kR, master: kL, delta: g.delta});
    });
    [[endA, closedA], [endB, closedB]].forEach(([en, cl]) => { if (!en) return; if (cl) pres.push({dof: en.dof, val: en.val}); else addW(en.dof, -1); });
    const uc = eSolveSystem(Kc, Fc, pres, ndof_exp);
    if (!uc) { aShowErr('Estructura inestable (sistema singular). Revisá los apoyos y que las rigideces de los resortes sean mayores que 0.'); return; }
    slaves.forEach(sl => { uc[sl.slave] = uc[sl.master] - sl.delta; });
    if (!uFirst) uFirst = uc;
    u_exp = uc;
    let changed = false;
    gapEntries.forEach((g, gi) => {
      const kL = dofL(g.k), kR = dofR(g.k);
      if (!closedG.has(gi)) { if (uc[kL] - uc[kR] >= g.delta - 1e-12) { closedG.add(gi); changed = true; } }
      else if (rowDot(kR, uc) - Fv[kR] < -1e-9 * fRef) { closedG.delete(gi); changed = true; }   // el contacto tiraría: se abre
    });
    [[endA, 'A'], [endB, 'B']].forEach(([en, w]) => {
      if (!en) return;
      const cl = w === 'A' ? closedA : closedB;
      let nv = cl;
      if (!cl) nv = en.sgn * (uc[en.dof] - en.val) <= 1e-12;                     // llegó al tope
      else nv = en.sgn * (rowDot(en.dof, uc) - Fv[en.dof]) >= -1e-9 * fRef;      // el tope sigue empujando
      if (nv !== cl) { changed = true; if (w === 'A') closedA = nv; else closedB = nv; }
    });
    if (!changed) break;
  }
  if (iter >= 30) { aShowErr('No se pudo determinar qué holguras se cierran (el cálculo de contacto no converge). Revisá las holguras.'); return; }
  {
    const open = [];
    gapEntries.forEach((g, gi) => { if (!closedG.has(gi)) open.push({ a: dofL(g.k), b: dofR(g.k), name: 'holgura ' + (gi + 1) }); });
    if (endA && !closedA) open.push({ a: endA.dof, b: -1, name: 'holgura del extremo A' });
    if (endB && !closedB) open.push({ a: endB.dof, b: -1, name: 'holgura del extremo B' });
    const loose = open.find(w => kW * Math.abs(u_exp[w.a] - (w.b >= 0 ? u_exp[w.b] : 0)) > 1e-6 * fRef);
    if (loose) {
      aShowErr(`Estructura inestable: con la ${loose.name} abierta, una parte de la barra queda suelta y las cargas no se equilibran. ` +
               `Revisá las holguras, los apoyos y el sentido de las cargas.`);
      return;
    }
  }
  const contactInfo = [];
  if (endB) contactInfo.push({label:'Tope B', state: closedB ? 'CONTACTO' : 'libre', delta: gapB, u_free: uFirst[endB.dof]});
  if (endA) contactInfo.push({label:'Tope A', state: closedA ? 'CONTACTO' : 'libre', delta: gapA, u_free: uFirst[endA.dof]});
  gapEntries.forEach((g, gi) => contactInfo.push({label:`Holgura ${gi+1}`, state: closedG.has(gi) ? 'CONTACTO' : 'libre', delta: g.delta,
                                                  u_free: uFirst[dofL(g.k)] - uFirst[dofR(g.k)]}));

  // ── Map expanded DOFs → original nodes ───────────────────────
  const u = new Array(ndof).fill(0);
  for (let j = 0; j < ndof; j++) u[j] = u_exp[dofL(j)];

  // ── Post-process N, σ, ε ─────────────────────────────────────
  const N_raw = EAe.map((ea, e) => ea*(u_exp[dofL(e+1)] - u_exp[dofR(e)])/lee[e]);

  const N_thermal = new Array(nEl).fill(0);
  eLoads.forEach(l => {
    if ((l.tipo||'pun') !== 'temp') return;
    const alpha = l.alpha||12e-6, DT = l.DT||0;
    const xa = l.xa||0, xb = l.xb||L;
    for (let e = 0; e < nEl; e++) {
      const xe=X[e], xep1=X[e+1];
      const x1=Math.max(xa,xe), x2=Math.min(xb,xep1);
      if (x2<=x1+1e-15) continue;
      N_thermal[e] += EAe[e]*alpha*DT*(x2-x1)/lee[e];
    }
  });
  const N = N_raw.map((n, e) => n - N_thermal[e]);

  const Ae_arr = Array.from({length:nEl}, (_, e) => {
    const xm = (X[e]+X[e+1])/2;
    const s = eSegs.find(s=>xm>=s.xa-1e-9&&xm<=s.xb+1e-9)||eSegs[eSegs.length-1];
    return eGetAAtXm(s, xm);
  });
  const Eeff_arr = Array.from({length:nEl}, (_, e) => {
    const xm = (X[e]+X[e+1])/2;
    const s = eSegs.find(s=>xm>=s.xa-1e-9&&xm<=s.xb+1e-9)||eSegs[eSegs.length-1];
    const A = Ae_arr[e];
    return A > 1e-20 ? eGetEAAt(s, xm) / A : s.E;
  });
  const sig = N.map((n, e) => n / (Ae_arr[e] || 1e-12));
  const eps = sig.map((sv, e) => sv / (Eeff_arr[e] || 1e9));

  // Valores exactos en los extremos de cada elemento (N_raw + f1 / N_raw − f2;
  // la parte térmica ya queda descontada porque f1 = −fT y f2 = +fT).
  const segOf = e => { const xm=(X[e]+X[e+1])/2; return eSegs.find(s=>xm>=s.xa-1e-9&&xm<=s.xb+1e-9)||eSegs[eSegs.length-1]; };
  const NL = N_raw.map((n, e) => n + fe1[e]);
  const NR = N_raw.map((n, e) => n - fe2[e]);
  const AL = Array.from({length:nEl}, (_, e) => eGetAAtXm(segOf(e), X[e])   || 1e-12);
  const AR = Array.from({length:nEl}, (_, e) => eGetAAtXm(segOf(e), X[e+1]) || 1e-12);
  const ends = { NL, NR,
    sL: NL.map((n, e) => n / AL[e]), sR: NR.map((n, e) => n / AR[e]) };
  ends.eL = ends.sL.map((v, e) => v / (Eeff_arr[e] || 1e9));
  ends.eR = ends.sR.map((v, e) => v / (Eeff_arr[e] || 1e9));

  // u(x) para graficar e informar el máximo: dentro de cada elemento N es lineal
  // (carga uniforme), así que u es cuadrática; si u' cambia de signo adentro se
  // agrega ese punto (antes u máx salía en el nodo más cercano). En las uniones
  // con holgura o resorte se dibujan los dos valores (salto de u).
  const uPts = [];
  for (let e = 0; e < nEl; e++) {
    const ua = u_exp[dofR(e)], ub = u_exp[dofL(e+1)], le_ = lee[e];
    if (e === 0 || dofR(e) !== dofL(e)) uPts.push({ x: X[e], y: ua });
    const gL = (NL[e] + N_thermal[e]) / EAe[e], gR = (NR[e] + N_thermal[e]) / EAe[e];   // u' en los extremos
    if (gL * gR < 0) {
      const xi = le_ * gL / (gL - gR);
      uPts.push({ x: X[e] + xi, y: ua + gL*xi - (gL - gR)*xi*xi/(2*le_) });
    }
    uPts.push({ x: X[e+1], y: ub });
  }
  ends.uPts = uPts;

  // ── Reactions ─────────────────────────────────────────────────
  const reacA = bc[0]==='F' ? -N_raw[0] - Fv[dofR(0)]
              : bc[0]==='S' ? -(eGetKA()*u_exp[dofR(0)])
              : null;
  const reacB = bc[1]==='F' ? N_raw[nEl-1] - Fv[dofL(ndof-1)]
              : bc[1]==='S' ? -(eGetKB()*u_exp[dofL(ndof-1)])
              : null;

  // Resortes internos: alargamiento Δ = u_der − u_izq (+ se alarga, − se acorta) y fuerza F = k·Δ
  const springInfo = sprEntries.map(sp => {
    const d = u_exp[dofR(sp.k)] - u_exp[dofL(sp.k)];
    return { i: sp.i, x: X[sp.k], k: sp.ks, delta: d, F: sp.ks * d };
  });

  eLastSolveData = { u, N, sig, eps, le, nEl, L, EAe, Ae_arr, X, springInfo, ends };
  eShowResults(u, N, sig, eps, le, nEl, L, reacA, reacB, contactInfo, X, springInfo, ends);
}

function eShowResults(u, N, sig, eps, le, nEl, L, reacA, reacB, contactInfo, X, springInfo, ends) {
  document.getElementById('aEmptyState').style.display  = 'none';
  document.getElementById('aResContent').style.display  = '';
  document.getElementById('aEjesRes').style.display     = '';
  document.getElementById('aBarrasRes').style.display   = 'none';

  const uMax  = ends && ends.uPts ? Math.max(...ends.uPts.map(p => Math.abs(p.y))) : Math.max(...u.map(Math.abs));
  const absMax = (a, b) => Math.max(...a.map(Math.abs), ...(b || []).map(Math.abs));
  const NMax  = ends ? absMax(ends.NL, ends.NR) : absMax(N);
  const sMax  = ends ? absMax(ends.sL, ends.sR) : absMax(sig);
  const epsMax= ends ? absMax(ends.eL, ends.eR) : absMax(eps);

  document.getElementById('eMrow').innerHTML = [
    {l:'<span class="sym">u</span> máx', v:(uMax*1e3).toFixed(4), u:'mm'},
    {l:'N máx', v:aFfmt(NMax), u:aUnitForce},
    {l:'<span class="sym">σ</span> máx', v:aStressFromSI(sMax).toFixed(3), u:aStressLbl()},
    {l:'<span class="sym">ε</span> máx', v:(epsMax*1e6).toFixed(2), u:'µε'},
  ].map(m=>`<div class="met"><p class="ml">${m.l}</p><p class="mv">${m.v}<span class="mu"> ${m.u}</span></p></div>`).join('');

  const Xn  = X || Array.from({length:nEl+1},(_,i)=>i*le);
  const xs  = Xn.map(x => +x.toFixed(5));
  const xsE = Array.from({length:nEl}, (_,i) => +((Xn[i]+Xn[i+1])/2).toFixed(5));

  // Unidades en los títulos de los gráficos (antes quedaban fijos en "kN" y "MPa")
  const elN = document.getElementById('elN');     if (elN)   elN.textContent   = aUnitForce;
  const elS = document.getElementById('elSig');   if (elS)   elS.textContent   = aStressLbl();

  if (ends && ends.uPts) eMkChart('ecU', ends.uPts.map(p => +p.x.toFixed(6)), ends.uPts.map(p => p.y*1e3), '#60b8f5', 'mm', true, false, 5);
  else                   eMkChart('ecU', xs, u.map(v=>v*1e3), '#60b8f5', 'mm', true, false, 5);
  if (ends) {
    // N, σ y ε como tramos rectos entre los extremos de cada elemento (con los saltos reales)
    const xs2 = []; Xn.slice(0, nEl).forEach((x, e) => xs2.push(+x.toFixed(6), +Xn[e+1].toFixed(6)));
    const pair = (a, b, f) => { const o = []; a.forEach((v, e) => o.push(f(v), f(b[e]))); return o; };
    eMkChart('ecN',   xs2, pair(ends.NL, ends.NR, v=>aFfromSI(v)),     '#f5c842', aUnitForce,  true, false, 3);
    eMkChart('ecSig', xs2, pair(ends.sL, ends.sR, v=>aStressFromSI(v)), '#f0a060', aStressLbl(), true, false, 3);
    eMkChart('ecEps', xs2, pair(ends.eL, ends.eR, v=>v*1e6),           '#50d4b8', 'µε',        true, false, 2);
  } else {
    eMkChart('ecN',   xsE, N.map(v=>aFfromSI(v)),        '#f5c842', aUnitForce,  true,  true,  3);
    eMkChart('ecSig', xsE, sig.map(v=>aStressFromSI(v)), '#f0a060', aStressLbl(), true,  true,  3);
    eMkChart('ecEps', xsE, eps.map(v=>v*1e6),            '#50d4b8', 'µε',        true,  true,  2);
  }

  // Reactions
  const fmtR = v => v===null?'libre':aFfromSI(v).toFixed(3)+' '+aUnitForce;
  document.getElementById('eReact').innerHTML =
    `<div class="ir"><span class="ik">R_A</span><span class="iv">${fmtR(reacA)}</span></div>
     <div class="ir"><span class="ik">R_B</span><span class="iv">${fmtR(reacB)}</span></div>`;

  // Contact / gap status
  const gapBox = document.getElementById('eGapStatus');
  if (gapBox) {
    if (contactInfo && contactInfo.length) {
      gapBox.style.display = '';
      gapBox.innerHTML = contactInfo.map(c => {
        const inContact = c.state === 'CONTACTO';
        const col = inContact ? '#f5c842' : '#60b8f5';
        const icon = inContact ? '⚡' : '↔';
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:2px 0">
          <span style="font-size:9px;color:var(--txt3)">${icon} ${c.label}</span>
          <span style="font-family:var(--mono);font-size:9px;color:${col}">${c.state}
            <span style="color:var(--txt3);font-size:8px"> (Δ=${aLfromSI(c.delta).toFixed(4)} ${aUnitLen}, u_libre=${(c.u_free*1e3).toFixed(3)} mm)</span>
          </span>
        </div>`;
      }).join('');
    } else {
      gapBox.style.display = 'none';
    }
    if (springInfo && springInfo.length) {
      gapBox.style.display = '';
      gapBox.innerHTML += springInfo.map((r, n) => {
        const dU = aLfromSI(r.delta);
        const st = Math.abs(r.delta) < 1e-15 ? 'sin carga' : r.delta < 0 ? 'se acorta' : 'se alarga';
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:2px 0">
          <span style="font-size:9px;color:var(--txt3)">⌇ Resorte unión ${r.i+1} (x = ${aLfmt(r.x)} ${aUnitLen})</span>
          <span style="font-family:var(--mono);font-size:9px;color:#f5c842">Δ = ${dU.toExponential(3)} ${aUnitLen} (${st})
            <span style="color:var(--txt3);font-size:8px"> · F = ${aFfmt(r.F)} ${aUnitForce}</span>
          </span>
        </div>`;
      }).join('');
    }
  }

  // Resultante de cargas externas: puntual = val; distribuida = val·longitud;
  // triangular = (va+vb)/2·longitud; temperatura = 0 (antes se sumaba solo val, y
  // con cargas distribuidas el error de equilibrio salía enorme).
  const totF = eLoads.reduce((s,l)=>{
    const t = l.tipo || 'pun';
    const len = aLfromSI((l.xb ?? L) - (l.xa || 0));
    if (t === 'pun') return s + aFtoSI(l.val||0);
    if (t === 'dis') return s + aFtoSI((l.val||0) * len);
    if (t === 'tri') return s + aFtoSI(((l.va||0) + (l.vb||0)) / 2 * len);
    return s;
  },0);
  const totR = (reacA||0)+(reacB||0);
  const err  = totF+totR===0 ? 0 : Math.abs((totF+totR)/(Math.abs(totF)||1));
  document.getElementById('eEq').innerHTML =
    `<div class="ir"><span class="ik">ΣF ext</span><span class="iv">${aFfmt(totF)} ${aUnitForce}</span></div>
     <div class="ir"><span class="ik">ΣR</span><span class="iv">${aFfmt(-totR)} ${aUnitForce}</span></div>
     <div class="ir"><span class="ik">Error</span><span class="iv" style="color:${err<1e-4?'#50d4b8':'#f07070'}">${(err*100).toFixed(4)}%</span></div>`;
}

// ── Section preview (flexion-quality) ────────────────────────
function eDrawSegPreview(s) {
  const cvs = document.getElementById('eSegPrev_' + s.id);
  if (!cvs) return;
  const dpr = window.devicePixelRatio || 1;
  const W = cvs.offsetWidth || 280;
  const H = 100;
  cvs.width  = W * dpr; cvs.height = H * dpr;
  const ctx  = cvs.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  // Background
  ctx.fillStyle = 'rgba(25,30,40,0.7)';
  ctx.beginPath(); ctx.roundRect(0, 0, W, H, 6); ctx.fill();

  const st = eGetSecType(s);
  const col = '#50d4b8';  // teal for axial

  // Compute bounding box of the section
  let H_tot, B_tot;
  if      (st==='circ'||st==='circH'||st==='compCirc') { H_tot=s.d||0.05; B_tot=s.d||0.05; }
  else if (st==='rect'||st==='rectH'||st==='compRect') { H_tot=s.h||0.08; B_tot=s.b||0.05; }
  else                                                   { H_tot=s.h||0.08; B_tot=s.b||0.05; }

  const pad=10, labW=36;
  const drawW = W - pad*2 - labW;
  const drawH = H - pad*2;
  const sc    = Math.min(drawW/B_tot, drawH/H_tot) * 0.78;
  const cx    = pad + labW + drawW/2;
  const yBot  = pad + drawH/2 + H_tot*sc/2;
  const toY   = yf => yBot - yf*sc;

  function fillStroke(fc, sc2) {
    ctx.fillStyle=fc||col+'22'; ctx.strokeStyle=sc2||col+'bb'; ctx.lineWidth=1.2;
  }

  if (st==='circ' || st==='compCirc') {
    const r = (s.d||0.05)/2*sc;
    const pcy = toY((s.d||0.05)/2);
    fillStroke(col+'22', col+'bb');
    ctx.beginPath(); ctx.arc(cx, pcy, r, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle=col+'88'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('⌀'+((s.d||0.05)*100).toFixed(1)+'cm', cx, pcy+r+11);
    if (st==='compCirc' && (s.di||0)>0) {
      const ri = (s.di||0)/2*sc;
      ctx.fillStyle='rgba(245,200,66,0.20)'; ctx.strokeStyle='rgba(245,200,66,0.80)'; ctx.lineWidth=1.2;
      ctx.beginPath(); ctx.arc(cx, pcy, Math.max(2,ri), 0, Math.PI*2); ctx.fill(); ctx.stroke();
    }
  } else if (st==='circH') {
    const ro = (s.d||0.05)/2*sc;
    const ri = Math.max(2, (s.di||0)/2*sc);
    const pcy = toY((s.d||0.05)/2);
    ctx.beginPath(); ctx.arc(cx,pcy,ro,0,Math.PI*2); ctx.arc(cx,pcy,ri,0,Math.PI*2,true);
    ctx.fillStyle=col+'28'; ctx.fill('evenodd');
    ctx.strokeStyle=col+'bb'; ctx.lineWidth=1.2;
    ctx.beginPath(); ctx.arc(cx,pcy,ro,0,Math.PI*2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx,pcy,ri,0,Math.PI*2); ctx.stroke();
    ctx.fillStyle=col+'88'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('D='+((s.d||0.05)*100).toFixed(1)+' d='+((s.di||0)*100).toFixed(1)+'cm', cx, pcy+ro+11);
  } else if (st==='rect') {
    const pw=(s.b||0.05)*sc, ph=(s.h||0.08)*sc;
    const ox=cx-pw/2, oy=toY(s.h||0.08);
    fillStroke(col+'22', col+'bb');
    ctx.fillRect(ox,oy,pw,ph); ctx.strokeRect(ox,oy,pw,ph);
    // Label: variable section shows taper
    if (s.variable && s.b2!==undefined) {
      const pw2=(s.b2)*sc, ph2=(s.h2??s.h)*sc;
      ctx.fillStyle=col+'10'; ctx.strokeStyle=col+'44'; ctx.lineWidth=1;
      ctx.strokeRect(cx-pw2/2, toY(s.h2??s.h), pw2, ph2);
    }
    ctx.fillStyle=col+'88'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(((s.b||0.05)*100).toFixed(1)+'×'+((s.h||0.08)*100).toFixed(1)+'cm', cx, oy+ph+11);
  } else if (st==='rectH') {
    const B=s.b||0.05, Hh=s.h||0.08;
    const t=Math.min(s.t||0.005, B/2-1e-4, Hh/2-1e-4);
    const t_px=t*sc;
    const ox=cx-B*sc/2, oy=toY(Hh), ow=B*sc, oh=Hh*sc;
    fillStroke(col+'28', col+'bb');
    ctx.fillRect(ox,oy+oh-t_px,ow,t_px); ctx.fillRect(ox,oy,ow,t_px);
    ctx.fillRect(ox,oy+t_px,t_px,oh-2*t_px); ctx.fillRect(ox+ow-t_px,oy+t_px,t_px,oh-2*t_px);
    ctx.strokeRect(ox,oy,ow,oh);
    ctx.strokeStyle=col+'55';
    ctx.strokeRect(ox+t_px,oy+t_px,ow-2*t_px,oh-2*t_px);
    ctx.fillStyle=col+'88'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(((B*100).toFixed(1))+'×'+((Hh*100).toFixed(1))+' t='+((t*100).toFixed(1))+'cm', cx, oy+oh+11);
  } else if (st==='compRect') {
    const B=s.b||0.05, Hh=s.h||0.08, bI=s.bI||B*0.6, hI=s.hI||Hh*0.6;
    const ox=cx-B*sc/2, oy=toY(Hh), ow=B*sc, oh=Hh*sc;
    // Outer (material 1)
    fillStroke(col+'22', col+'bb');
    ctx.fillRect(ox,oy,ow,oh); ctx.strokeRect(ox,oy,ow,oh);
    // Inner (material 2)
    const oxi=cx-bI*sc/2, oyi=toY(Hh/2+hI/2), owi=bI*sc, ohi=hI*sc;
    ctx.fillStyle='rgba(245,200,66,0.22)'; ctx.strokeStyle='rgba(245,200,66,0.80)'; ctx.lineWidth=1.2;
    ctx.fillRect(oxi,oyi,owi,ohi); ctx.strokeRect(oxi,oyi,owi,ohi);
    ctx.fillStyle=col+'88'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(((B*100).toFixed(1))+'×'+((Hh*100).toFixed(1))+'cm', cx, oy+oh+11);
  }

  // Variable indicator (if active)
  if (s.variable) {
    ctx.fillStyle='rgba(245,200,66,0.70)'; ctx.font='bold 8px DM Mono,monospace'; ctx.textAlign='left';
    ctx.fillText('VAR', pad+labW-1, pad+9);
  }
}

// ── Section viewer (results panel, flexion-quality) ───────────
function eDrawSectionAt(eIdx) {
  const cvs = document.getElementById('cvESection');
  if (!cvs || !eLastSolveData) return;
  const { N, sig, le, X } = eLastSolveData;
  const eN = eLastSolveData.N.length;
  const i   = Math.max(0, Math.min(eIdx, eN-1));
  const xm  = X ? (X[i] + X[i+1]) / 2 : (i + 0.5) * le;

  // Find segment (and interpolate for variable)
  const seg = eSegs.find(s => xm >= s.xa-1e-9 && xm <= s.xb+1e-9) || eSegs[eSegs.length-1];
  let sEff = seg;
  if (seg.variable) {
    const t = (seg.xb-seg.xa) > 1e-12 ? (xm-seg.xa)/(seg.xb-seg.xa) : 0;
    const ip = (a,b) => a + (b!==undefined?b-a:0)*t;
    sEff = { ...seg, d:ip(seg.d,seg.d2), di:ip(seg.di||0,seg.di2),
              b:ip(seg.b,seg.b2), h:ip(seg.h,seg.h2), t:ip(seg.t||0.005,seg.t2) };
  }

  const Nval = N[i] || 0;
  const sv   = sig[i] || 0;
  const sigMax = Math.max(...eLastSolveData.sig.map(Math.abs), 1e-15);
  const rel  = Math.min(1, Math.abs(sv)/sigMax);
  const alpha = 0.18 + rel*0.65;
  const isZero = Math.abs(sv) < sigMax*1e-4;
  const isTen  = sv > 0;
  const fCol   = isZero ? `rgba(80,212,184,${alpha})` : isTen ? `rgba(240,100,80,${alpha})` : `rgba(80,160,240,${alpha})`;
  const sCol   = isZero ? '#50d4b8' : isTen ? '#f06450' : '#50a0f0';

  const dpr = window.devicePixelRatio || 1;
  const W = cvs.offsetWidth || 150, H = cvs.offsetHeight || 150;
  cvs.width = W*dpr; cvs.height = H*dpr;
  const ctx = cvs.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  // Same scaling logic as preview
  const st = eGetSecType(sEff);
  let H_tot, B_tot;
  if (st==='circ'||st==='circH'||st==='compCirc') { H_tot=sEff.d||0.05; B_tot=sEff.d||0.05; }
  else { H_tot=sEff.h||0.08; B_tot=sEff.b||0.05; }
  const pad=14, labW=0;
  const drawW=W-pad*2, drawH=H-pad*2-18;
  const sc = Math.min(drawW/B_tot, drawH/H_tot)*0.82;
  const cx  = W/2;
  const yBot = pad + drawH/2 + H_tot*sc/2;
  const toY  = yf => yBot - yf*sc;

  // Draw shape with stress color
  if (st==='circ'||st==='compCirc') {
    const r=(sEff.d||0.05)/2*sc, pcy=toY((sEff.d||0.05)/2);
    ctx.fillStyle=fCol; ctx.strokeStyle=sCol; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(cx,pcy,r,0,Math.PI*2); ctx.fill(); ctx.stroke();
    if (st==='compCirc'&&(sEff.di||0)>0) {
      const ri=(sEff.di||0)/2*sc;
      const f2=isZero?'rgba(245,200,66,0.20)':'rgba(245,200,66,0.30)';
      ctx.fillStyle=f2; ctx.strokeStyle='rgba(245,200,66,0.90)'; ctx.lineWidth=1.5;
      ctx.beginPath(); ctx.arc(cx,pcy,Math.max(2,ri),0,Math.PI*2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle='rgba(255,255,255,0.35)'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('⌀'+((sEff.d||0.05)*100).toFixed(2)+'cm', cx, pcy+r+12);
  } else if (st==='circH') {
    const ro=(sEff.d||0.05)/2*sc, ri=Math.max(2,(sEff.di||0)/2*sc);
    const pcy=toY((sEff.d||0.05)/2);
    ctx.beginPath(); ctx.arc(cx,pcy,ro,0,Math.PI*2); ctx.arc(cx,pcy,ri,0,Math.PI*2,true);
    ctx.fillStyle=fCol; ctx.fill('evenodd');
    ctx.strokeStyle=sCol; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(cx,pcy,ro,0,Math.PI*2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx,pcy,ri,0,Math.PI*2); ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,0.35)'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('D='+((sEff.d||0.05)*100).toFixed(2)+' d='+((sEff.di||0)*100).toFixed(2)+'cm', cx, pcy+ro+12);
  } else if (st==='rect') {
    const pw=(sEff.b||0.05)*sc, ph=(sEff.h||0.08)*sc;
    const ox=cx-pw/2, oy=toY(sEff.h||0.08);
    ctx.fillStyle=fCol; ctx.strokeStyle=sCol; ctx.lineWidth=2;
    ctx.fillRect(ox,oy,pw,ph); ctx.strokeRect(ox,oy,pw,ph);
    ctx.fillStyle='rgba(255,255,255,0.35)'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(((sEff.b||0.05)*100).toFixed(2)+'×'+((sEff.h||0.08)*100).toFixed(2)+'cm', cx, oy+ph+12);
  } else if (st==='rectH') {
    const B=sEff.b||0.05, Hh=sEff.h||0.08, t=Math.min(sEff.t||0.005,B/2-1e-4,Hh/2-1e-4);
    const tp=t*sc, ox=cx-B*sc/2, oy=toY(Hh), ow=B*sc, oh=Hh*sc;
    ctx.fillStyle=fCol; ctx.strokeStyle=sCol; ctx.lineWidth=2;
    ctx.fillRect(ox,oy+oh-tp,ow,tp); ctx.fillRect(ox,oy,ow,tp);
    ctx.fillRect(ox,oy+tp,tp,oh-2*tp); ctx.fillRect(ox+ow-tp,oy+tp,tp,oh-2*tp);
    ctx.strokeRect(ox,oy,ow,oh);
    ctx.strokeStyle=sCol+'80'; ctx.lineWidth=1;
    ctx.strokeRect(ox+tp,oy+tp,ow-2*tp,oh-2*tp);
    ctx.fillStyle='rgba(255,255,255,0.35)'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(((B*100).toFixed(2))+'×'+((Hh*100).toFixed(2))+' t='+((t*100).toFixed(2))+'cm', cx, oy+oh+12);
  } else if (st==='compRect') {
    const B=sEff.b||0.05, Hh=sEff.h||0.08;
    const bI=sEff.bI||B*0.6, hI=sEff.hI||Hh*0.6;
    const ox=cx-B*sc/2, oy=toY(Hh), ow=B*sc, oh=Hh*sc;
    ctx.fillStyle=fCol; ctx.strokeStyle=sCol; ctx.lineWidth=2;
    ctx.fillRect(ox,oy,ow,oh); ctx.strokeRect(ox,oy,ow,oh);
    const oxi=cx-bI*sc/2, oyi=toY(Hh/2+hI/2), owi=bI*sc, ohi=hI*sc;
    ctx.fillStyle='rgba(245,200,66,0.25)'; ctx.strokeStyle='rgba(245,200,66,0.90)'; ctx.lineWidth=1.5;
    ctx.fillRect(oxi,oyi,owi,ohi); ctx.strokeRect(oxi,oyi,owi,ohi);
    ctx.fillStyle='rgba(255,255,255,0.35)'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(((B*100).toFixed(2))+'×'+((Hh*100).toFixed(2))+'cm', cx, oy+oh+12);
  }

  // Stress info
  const stateStr = isZero ? '—' : isTen ? 'Tracción' : 'Compresión';
  document.getElementById('eSecXBadge').textContent = 'x = ' + xm.toFixed(4) + ' m';
  document.getElementById('eSecInfo').innerHTML = `
    <div style="display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-family:var(--mono);font-size:10px">
      <span style="color:var(--txt3)">x</span><span>${xm.toFixed(4)} m</span>
      <span style="color:var(--txt3)">N</span><span style="color:${isTen?'#f09060':'#60a0f0'}">${aFfmt(Nval)} ${aUnitForce}</span>
      <span style="color:var(--txt3)">σ</span><span style="color:${sCol}">${aStressFromSI(sv).toFixed(4)} ${aStressLbl()}</span>
      <span style="color:var(--txt3)">A</span><span>${((eLastSolveData.Ae_arr?.[i] ?? eComputeA(sEff))*1e4).toFixed(4)} cm²</span>
      <span style="color:var(--txt3)">Estado</span><span style="color:${sCol}">${stateStr}</span>
    </div>`;
}

function eMkChart(id, xs, ys, color, unit, fill, stepped, dec) {
  const cvs = document.getElementById(id);
  if (!cvs) return;
  if (eCharts[id]) { eCharts[id].destroy(); delete eCharts[id]; }

  const n = ys.length;
  if (!n) return;

  // ── min/max annotations ────────────────────────────────────────
  let maxIdx = 0, minIdx = 0;
  for (let i = 1; i < n; i++) {
    if (ys[i] > ys[maxIdx]) maxIdx = i;
    if (ys[i] < ys[minIdx]) minIdx = i;
  }

  const threshold = Math.max(...ys.map(Math.abs)) * 0.001;
  const annotations = {};

  function mkAnn(idx, isMax) {
    const val = ys[idx];
    if (Math.abs(val) < threshold && threshold > 0) return null;
    return {
      type: 'point',
      xValue: xs[idx],
      yValue: val,
      radius: 4,
      backgroundColor: color,
      borderColor: '#0d0d0d',
      borderWidth: 2,
      label: {
        display: true,
        content: fmtVal(val, dec) + ' ' + unit,
        position: 'center',
        backgroundColor: '#1b1b1b',
        borderColor: color + '60',
        borderWidth: 1,
        borderRadius: 3,
        color: color,
        font: { family: 'DM Mono, monospace', size: 10 },
        padding: { x: 5, y: 3 },
        xAdjust: 0,
        yAdjust: isMax ? -18 : 18,
      }
    };
  }

  const added = new Set();
  const midIdx = Math.floor(n / 2);
  const candidates = [
    [maxIdx, true],
    [minIdx, false],
    [0,      ys[0] >= 0],
    [n - 1,  ys[n-1] >= 0],
    [midIdx, ys[midIdx] >= 0],
  ];
  candidates.forEach(([idx, up], ci) => {
    if (added.has(idx)) return;
    let tooClose = false;
    for (const ai of added) {
      if (Math.abs(ai - idx) < Math.floor(n / 8)) { tooClose = true; break; }
    }
    if (tooClose && ci > 1) return;
    added.add(idx);
    const ann = mkAnn(idx, up);
    if (ann) annotations['pt' + idx] = ann;
  });

  const hasNeg = ys.some(v => v < -threshold);
  const hasPos = ys.some(v => v >  threshold);
  if (hasNeg && hasPos) {
    annotations['zero'] = {
      type: 'line', yMin: 0, yMax: 0,
      borderColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderDash: [4, 3]
    };
  }

  // ── nearly-constant y-axis fix ─────────────────────────────────
  const yMin = Math.min(...ys), yMax = Math.max(...ys);
  const yMid = (yMin + yMax) / 2;
  const yAbs = Math.max(Math.abs(yMid), Math.abs(yMax), Math.abs(yMin));
  const relRange = yAbs > 1e-30 ? (yMax - yMin) / yAbs : 0;

  const yConfig = {
    grid: { color: 'rgba(255,255,255,0.03)' },
    ticks: { color: '#505048', font: { family: 'DM Mono', size: 10 }, maxTicksLimit: 5 }
  };
  if (relRange < 0.001 && yAbs > 1e-30) {
    const span = Math.max(yAbs * 0.05, 1e-6);
    yConfig.min = yMid - span;
    yConfig.max = yMid + span;
    yConfig.ticks.callback = v => parseFloat(v.toPrecision(6));
  }

  eCharts[id] = new Chart(cvs, {
    type: 'line',
    data: {
      datasets: [{ data: xs.map((x, i) => ({ x: +x, y: ys[i] })), borderColor: color, backgroundColor: color + '14',
        fill: fill, tension: 0, pointRadius: 0,
        pointHoverRadius: 4, pointHitRadius: 12, borderWidth: 1.5,
        stepped: stepped ? 'before' : false }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: { duration: 280 },
      interaction: { mode: 'nearest', intersect: false },
      onClick: (evt, _items, chartInstance) => {
        const points = chartInstance.getElementsAtEventForMode(evt, 'nearest', { intersect: false }, true);
        if (!points.length || !eLastSolveData) return;
        const xp = chartInstance.data.datasets[0].data[points[0].index].x;
        const Xs = eLastSolveData.X;
        let eIdx = 0;
        if (Xs) { while (eIdx < eLastSolveData.N.length - 1 && Xs[eIdx+1] <= xp + 1e-12) eIdx++; }
        else eIdx = Math.min(points[0].index, eLastSolveData.N.length - 1);
        eDrawSectionAt(eIdx);
      },
      onHover: (evt, active, ci) => {
        ci.canvas.style.cursor = active.length ? 'crosshair' : 'default';
      },
      plugins: {
        legend: { display: false },
        annotation: { annotations },
        tooltip: {
          enabled: true,
          backgroundColor: '#1b1b1b',
          borderColor: 'rgba(255,255,255,0.07)',
          borderWidth: 1,
          titleColor: '#8c8880',
          bodyColor: '#ede9e3',
          titleFont: { family: 'DM Mono', size: 10 },
          bodyFont:  { family: 'DM Mono', size: 12 },
          callbacks: {
            title: items => 'x = ' + parseFloat(aLfromSI(items[0].parsed.x).toFixed(4)) + ' ' + aUnitLen,
            label: c => 'y = ' + fmtVal(c.parsed.y, dec) + ' ' + unit
          }
        }
      },
      scales: {
        x: {
          type: 'linear', min: +xs[0], max: +xs[xs.length-1],
          grid: { color: 'rgba(255,255,255,0.03)' },
          ticks: { color: '#505048', font: { family: 'DM Mono', size: 10 },
            maxTicksLimit: 6, callback: v => parseFloat(aLfromSI(+v).toFixed(3)) }
        },
        y: yConfig
      }
    }
  });
}

// ── Ejes Diagram Canvas ────────────────────────────────────────
function eDrawDiagram() {
  eUpdateJointNotes();
  if (aCurSub !== 'ejes') return;
  const cvs = document.getElementById('cvAxial');
  if (!cvs) return;
  const W = (cvs.parentElement?.clientWidth||600);
  const H = 120;
  cvs.width=W; cvs.height=H;
  const ctx=cvs.getContext('2d');
  ctx.clearRect(0,0,W,H);

  if (!eSegs.length) return;
  const L=eGetL(), PAD=46;
  const sY=Math.round(H*0.55);
  const bX1=PAD, bX2=W-PAD, bW=bX2-bX1;
  const toX=x=>bX1+(x/L)*bW;

  const maxDim = Math.max(...eSegs.map(s=>{
    if (s.secType==='rect') return Math.max(s.b,s.h);
    return s.d||0.05;
  }));
  const maxH = H*0.38;
  const pal=['#f5c842','#60b8f5','#f0a060','#50d4b8','#b090f5','#f07070'];

  eSegs.forEach((s,i)=>{
    const x1=toX(s.xa), x2=toX(s.xb);
    const dim = s.secType==='rect' ? Math.max(s.b,s.h) : (s.d||0.05);
    const hh = Math.max(6, dim/maxDim*maxH);
    const col=pal[i%pal.length];
    ctx.fillStyle=col+'28'; ctx.fillRect(x1,sY-hh/2,x2-x1,hh);
    ctx.strokeStyle=col+'80'; ctx.lineWidth=1; ctx.strokeRect(x1,sY-hh/2,x2-x1,hh);
    // hollow cutout
    if ((s.secType==='circH')&&s.di>0) {
      const hi=Math.max(3,s.di/maxDim*maxH);
      ctx.fillStyle='rgba(13,15,16,0.92)';
      ctx.fillRect(x1,sY-hi/2,x2-x1,hi);
      ctx.strokeStyle=col+'30'; ctx.lineWidth=0.5;
      ctx.strokeRect(x1,sY-hi/2,x2-x1,hi);
    }
  });

  // centerline
  ctx.save(); ctx.strokeStyle='rgba(255,255,255,0.10)'; ctx.lineWidth=0.8;
  ctx.setLineDash([4,3]); ctx.beginPath(); ctx.moveTo(bX1,sY); ctx.lineTo(bX2,sY); ctx.stroke();
  ctx.setLineDash([]); ctx.restore();

  // BCs
  const bc=eIBC();
  function drawWall(x,side){
    const w=9,hh2=maxH+14,rx=side==='left'?x-w:x;
    ctx.fillStyle='rgba(96,184,245,0.16)'; ctx.fillRect(rx,sY-hh2/2,w,hh2);
    ctx.strokeStyle='rgba(96,184,245,0.80)'; ctx.lineWidth=1.4; ctx.strokeRect(rx,sY-hh2/2,w,hh2);
    ctx.strokeStyle='rgba(96,184,245,0.30)'; ctx.lineWidth=1;
    for(let yy=sY-hh2/2+5;yy<sY+hh2/2;yy+=5){
      const ex=side==='left'?rx:rx+w,dx=side==='left'?-5:5;
      ctx.beginPath();ctx.moveTo(ex,yy);ctx.lineTo(ex+dx,yy+4);ctx.stroke();
    }
  }
  function drawSpringH(x,side){
    const nCoil=4,amp=5,step=5,dir=side==='left'?-1:1;
    ctx.strokeStyle='rgba(240,160,96,0.90)'; ctx.lineWidth=1.4;
    ctx.beginPath(); let cx=x; ctx.moveTo(cx,sY); cx+=dir*3; ctx.lineTo(cx,sY);
    for(let i=0;i<nCoil*2;i++){cx+=dir*step;ctx.lineTo(cx,sY+(i%2===0?amp:-amp));}
    cx+=dir*3; ctx.lineTo(cx,sY); ctx.stroke();
    ctx.strokeStyle='rgba(240,160,96,0.90)'; ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(cx,sY-8);ctx.lineTo(cx,sY+8);ctx.stroke();
    ctx.strokeStyle='rgba(240,160,96,0.30)'; ctx.lineWidth=1;
    for(let yy=sY-8;yy<=sY+8;yy+=4){ctx.beginPath();ctx.moveTo(cx,yy);ctx.lineTo(cx+dir*4,yy+3);ctx.stroke();}
  }
  function drawFree(x){
    ctx.strokeStyle='rgba(255,255,255,0.20)'; ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(x,sY-maxH/2-4);ctx.lineTo(x,sY+maxH/2+4);ctx.stroke();
  }
  if (bc[0]==='F') drawWall(bX1,'left');
  else if(bc[0]==='S') drawSpringH(bX1,'left');
  else drawFree(bX1);
  if (bc[1]==='F') drawWall(bX2,'right');
  else if(bc[1]==='S') drawSpringH(bX2,'right');
  else drawFree(bX2);

  // Resortes en las uniones: zigzag amarillo sobre la junta, con k
  for (let i = 0; i < eSegs.length - 1; i++) {
    if (eIfTypeAt(i) !== 'spr' || !(eSprings[i] > 0)) continue;
    const xj = toX(eSegs[i].xb), hw = 9, amp = 6, n = 6;
    ctx.fillStyle = 'rgba(13,15,16,0.95)'; ctx.fillRect(xj-hw, sY-maxH/2-2, hw*2, maxH+4);
    ctx.strokeStyle = 'rgba(245,200,66,0.95)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(xj-hw, sY);
    for (let k = 0; k < n; k++) ctx.lineTo(xj-hw+3+(2*hw-6)*(k+0.5)/n, sY+(k%2?amp:-amp));
    ctx.lineTo(xj+hw, sY); ctx.stroke();
    ctx.font='9px DM Mono,monospace'; ctx.fillStyle='rgba(245,200,66,0.95)'; ctx.textAlign='center';
    ctx.fillText('k = ' + fmtSciPreview(aFfromSI(eSprings[i]) * aLtoSI(1)), xj, sY+maxH/2+12);
  }

  // Labels A / B
  ctx.font='9px DM Mono,monospace'; ctx.fillStyle='rgba(255,255,255,0.40)';
  ctx.textAlign='center';
  ctx.fillText('A',bX1-(bc[0]==='F'?18:bc[0]==='S'?22:6),sY+4);
  ctx.fillText('B',bX2+(bc[1]==='F'?18:bc[1]==='S'?22:6),sY+4);

  // ── Loads ─────────────────────────────────────────────────────
  const loadCol  = 'rgba(80,212,184,0.90)';
  const loadFnt  = 'rgba(80,212,184,0.55)';
  const tempHot  = 'rgba(240,100,72,0.75)';
  const tempLbl  = 'rgba(240,100,72,0.90)';

  function hArrow(px, color, dir) {
    // Horizontal arrow: tip at px, shaft going opposite to dir
    const AH=26, tip=8;
    const ax1=px-dir*AH;
    ctx.strokeStyle=color; ctx.fillStyle=color; ctx.lineWidth=1.8;
    ctx.beginPath(); ctx.moveTo(ax1,sY); ctx.lineTo(px,sY); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px,sY);
    ctx.lineTo(px-dir*tip, sY-5);
    ctx.lineTo(px-dir*tip, sY+5);
    ctx.closePath(); ctx.fill();
  }

  eLoads.forEach(l => {
    const tipo = l.tipo || 'pun';

    if (tipo === 'pun') {
      const val = l.val||0; if (Math.abs(val)<1e-15) return;
      const px  = toX(l.x||0), dir = val>0?1:-1;
      hArrow(px, loadCol, dir);
      ctx.font='9px DM Mono,monospace'; ctx.fillStyle=loadCol; ctx.textAlign='center';
      ctx.fillText(fmtSciPreview(Math.abs(val)), px-dir*13, sY-12);

    } else if (tipo === 'dis') {
      const val=l.val||0; if (Math.abs(val)<1e-15) return;
      const x1=toX(l.xa||0), x2=toX(l.xb||L);
      const dir=val>0?1:-1, sp=22;
      for (let px=x1+sp/2; px<=x2-sp/4; px+=sp) hArrow(px, loadFnt, dir);
      ctx.strokeStyle='rgba(80,212,184,0.30)'; ctx.lineWidth=1;
      const lineY = sY - (dir>0?1:-1)*38;
      ctx.beginPath(); ctx.moveTo(x1,lineY); ctx.lineTo(x2,lineY); ctx.stroke();
      ctx.font='9px DM Mono,monospace'; ctx.fillStyle=loadCol; ctx.textAlign='center';
      ctx.fillText(fmtSciPreview(Math.abs(val)), (x1+x2)/2, lineY-(dir>0?8:-18));

    } else if (tipo === 'tri') {
      const va=l.va||0, vb=l.vb||0;
      const maxAbs=Math.max(Math.abs(va),Math.abs(vb))||1;
      const x1=toX(l.xa||0), x2=toX(l.xb||L);
      const nArr=Math.max(3, Math.round((x2-x1)/22));
      const domDir=(Math.abs(va)>=Math.abs(vb)?(va||vb):(vb||va))>=0?1:-1;
      for (let i=0; i<=nArr; i++) {
        const frac=i/nArr, px=x1+(x2-x1)*frac;
        const qv=va*(1-frac)+vb*frac; if (Math.abs(qv)<1e-12*maxAbs) continue;
        const len=22*Math.abs(qv)/maxAbs, dir=qv>=0?1:-1;
        const tip=8*Math.abs(qv)/maxAbs;
        ctx.strokeStyle=loadFnt; ctx.fillStyle=loadFnt; ctx.lineWidth=1.4;
        ctx.beginPath(); ctx.moveTo(px-dir*len,sY); ctx.lineTo(px,sY); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(px,sY); ctx.lineTo(px-dir*tip,sY-4); ctx.lineTo(px-dir*tip,sY+4); ctx.closePath(); ctx.fill();
      }

    } else if (tipo === 'temp') {
      const DT=l.DT||0; if (Math.abs(DT)<1e-10) return;
      const x1=toX(l.xa||0), x2=toX(l.xb||L);
      const segH = maxH/2+3;
      ctx.fillStyle = DT>0 ? 'rgba(240,100,72,0.18)' : 'rgba(72,130,240,0.18)';
      ctx.fillRect(x1, sY-segH, x2-x1, segH*2);
      ctx.strokeStyle = DT>0 ? 'rgba(240,100,72,0.55)' : 'rgba(72,130,240,0.55)';
      ctx.lineWidth=1; ctx.strokeRect(x1, sY-segH, x2-x1, segH*2);
      const col2 = DT>0 ? tempLbl : 'rgba(72,130,240,0.90)';
      ctx.font='9px DM Mono,monospace'; ctx.fillStyle=col2; ctx.textAlign='center';
      const aDisp = l.alphaUnit==='si'
        ? `α=${(l.alpha||12e-6).toExponential(2)}/°C`
        : `α=${((l.alpha||12e-6)*1e6).toFixed(1)}µ/°C`;
      ctx.fillText(`ΔT=${DT>0?'+':''}${DT}°C  ${aDisp}`, (x1+x2)/2, sY-segH-5);
    }
  });

  // x-axis ticks
  ctx.font='8px DM Mono,monospace'; ctx.fillStyle='rgba(255,255,255,0.22)';
  ctx.strokeStyle='rgba(255,255,255,0.08)'; ctx.lineWidth=0.5;
  const nT=Math.min(6,Math.floor(bW/60));
  for(let i=0;i<=nT;i++){
    const frac=i/nT, px=bX1+frac*bW;
    ctx.textAlign='center';
    ctx.fillText((frac*L).toFixed(3)+'m',px,sY+maxH/2+16);
    ctx.beginPath();ctx.moveTo(px,sY+maxH/2+2);ctx.lineTo(px,sY+maxH/2+6);ctx.stroke();
  }

  // Positive direction indicator → +
  ctx.save();
  ctx.font='bold 9px DM Mono,monospace';
  ctx.fillStyle='rgba(80,212,184,0.55)';
  ctx.textAlign='left';
  ctx.fillText('→ +', bX2 + 4, sY + 3);
  ctx.restore();
}

// ══════════════════════════════════════════════════════════════
// BARRAS — 2D TRUSS FEM
// ══════════════════════════════════════════════════════════════

// ── State ─────────────────────────────────────────────────────
let bNodes    = [];
let bBars     = [];
let bSupports = [];
let bLoads    = [];
let bNid=0, bBid=0, bSpid=0, bLid2=0;
let bLastSolveData = null;

// ── Nodes ─────────────────────────────────────────────────────
function bAddNode() {
  aPushUndo();
  const n=bNodes.length;
  const x=n?bNodes[n-1].x+1:0, y=n?bNodes[n-1].y:0;
  bNodes.push({id:++bNid, x:aLtoSI(x), y:aLtoSI(y)});
  bRenderNodes(); bDrawTruss();
}
function bDelNode(id) {
  aPushUndo();
  // Remove connected bars and supports/loads
  bBars     = bBars.filter(b=>b.nA!==id&&b.nB!==id);
  bSupports = bSupports.filter(s=>s.nodeId!==id);
  bLoads    = bLoads.filter(l=>l.nodeId!==id);
  bNodes.splice(bNodes.findIndex(n=>n.id===id),1);
  bRenderNodes(); bRenderBars(); bRenderSupports(); bRenderLoads(); bDrawTruss();
}
function bSetNode(id, field, val) {
  const n=bNodes.find(n=>n.id===id); if(!n) return;
  const v=parseFloat(val); if(isNaN(v)) return;
  aTrackEdit();
  n[field]=aLtoSI(v);
  bDrawTruss();
}
function bRenderNodes() {
  const cont=document.getElementById('abNodes'); if(!cont) return;
  const hint=document.getElementById('abHNodes');
  if(hint) hint.style.display=bNodes.length?'none':'block';
  cont.innerHTML=bNodes.map((n,i)=>`<div class="card">
    <div class="card-head"><span class="badge b-seg">N${i+1}</span><button class="del" onclick="bDelNode(${n.id})">&#x2715;</button></div>
    <div class="r2">
      <div class="f"><label>x (${aUnitLen})</label><input type="number" value="${aLfmt(n.x)}" step="0.01" onchange="bSetNode(${n.id},'x',this.value);bRenderNodes()"></div>
      <div class="f"><label>y (${aUnitLen})</label><input type="number" value="${aLfmt(n.y)}" step="0.01" onchange="bSetNode(${n.id},'y',this.value);bRenderNodes()"></div>
    </div>
  </div>`).join('');
}

// ── Bars ──────────────────────────────────────────────────────
function bAddBar() {
  if(bNodes.length<2){aShowErr('Necesitás al menos 2 nodos para agregar una barra.');return;}
  aShowErr('');
  aPushUndo();
  const n1=bNodes[0],n2=bNodes[1];
  bBars.push({id:++bBid, nA:n1.id, nB:n2.id, E:200e9, A:1e-4, delta:0});
  bRenderBars(); bDrawTruss();
}
function bDelBar(id) {
  const i=bBars.findIndex(b=>b.id===id);
  if(i<0) return;
  aPushUndo();
  bBars.splice(i,1);
  bRenderBars(); bDrawTruss();
}
function bSetBar(id, field, rawVal) {
  const b=bBars.find(b=>b.id===id); if(!b) return;
  const v=parseSci?parseSci(String(rawVal)):parseFloat(rawVal);
  if(isNaN(v)) return;
  aTrackEdit();
  if(field==='E')     b.E     = aEtoSI(v);
  else if(field==='A') b.A    = aAreaToSI(v);
  else if(field==='delta') b.delta = aLtoSI(v);
  else if(field==='nA'||field==='nB') b[field]=parseInt(rawVal);
  bDrawTruss();
}
function bNodeLabel(id) {
  const i=bNodes.findIndex(n=>n.id===id); return i>=0?`N${i+1}`:'?';
}
function bRenderBars() {
  const cont=document.getElementById('abBars'); if(!cont) return;
  const hint=document.getElementById('abHBars');
  if(hint) hint.style.display=bBars.length?'none':'block';
  const nodeOpts=bNodes.map((n,i)=>`<option value="${n.id}">N${i+1} (${aLfmt(n.x)}, ${aLfmt(n.y)})</option>`).join('');
  cont.innerHTML=bBars.map((b,i)=>{
    const dx=bNodes.find(n=>n.id===b.nB)?.x-bNodes.find(n=>n.id===b.nA)?.x||0;
    const dy=bNodes.find(n=>n.id===b.nB)?.y-bNodes.find(n=>n.id===b.nA)?.y||0;
    const L=Math.sqrt(dx*dx+dy*dy);
    return `<div class="card">
      <div class="card-head"><span class="badge b-dis">Barra ${i+1}</span><button class="del" onclick="bDelBar(${b.id})">&#x2715;</button></div>
      <div class="r2">
        <div class="f"><label>Nodo A</label><select onchange="bSetBar(${b.id},'nA',this.value)">${nodeOpts.replace(`value="${b.nA}"`,`value="${b.nA}" selected`)}</select></div>
        <div class="f"><label>Nodo B</label><select onchange="bSetBar(${b.id},'nB',this.value)">${nodeOpts.replace(`value="${b.nB}"`,`value="${b.nB}" selected`)}</select></div>
      </div>
      <div class="r2">
        ${sciField({label:`E (${aELbl()})`, value:+(b.E/_aE[aUnitE]).toFixed(3), min:0.001, onChangeFn:`bSetBar(${b.id},'E',__v__)`})}
        ${sciField({label:`A (${aUnitLen}²)`, value:+aAreaFromSI(b.A).toFixed(6), min:1e-9, onChangeFn:`bSetBar(${b.id},'A',__v__)`})}
      </div>
      <div class="r2">
        <div class="f"><label>ΔL error montaje (${aUnitLen})</label><input type="number" value="${aLfmt(b.delta||0)}" step="0.0001" onchange="bSetBar(${b.id},'delta',this.value)"></div>
        <div class="f seg-ghost"><label>L barra (${aUnitLen})</label><input type="text" value="${aLfmt(L)}" disabled></div>
      </div>
    </div>`;
  }).join('');
  setTimeout(initSciBadges,0);
}

// ── Supports ──────────────────────────────────────────────────
function bAddSupport() {
  if(!bNodes.length){aShowErr('Agrega nodos primero.');return;}
  aShowErr('');
  aPushUndo();
  bSupports.push({id:++bSpid, nodeId:bNodes[0].id, type:'pin'});
  bRenderSupports(); bDrawTruss();
}
function bDelSupport(id) {
  const i=bSupports.findIndex(s=>s.id===id);
  if(i<0) return;
  aPushUndo();
  bSupports.splice(i,1);
  bRenderSupports(); bDrawTruss();
}
function bSetSupport(id, field, val) {
  const s=bSupports.find(s=>s.id===id); if(!s) return;
  aTrackEdit();
  if(field==='nodeId') s.nodeId=parseInt(val);
  else s[field]=val;
  bDrawTruss();
}
function bRenderSupports() {
  const cont=document.getElementById('abSupports'); if(!cont) return;
  const hint=document.getElementById('abHSupports');
  if(hint) hint.style.display=bSupports.length?'none':'block';
  const nodeOpts=bNodes.map((n,i)=>`<option value="${n.id}">N${i+1}</option>`).join('');
  const typeOpts=[
    ['pin','1er género / Pin (ux=uy=0)'],
    ['rollerH','2do género horizontal (uy=0)'],
    ['rollerV','2do género vertical (ux=0)'],
  ];
  cont.innerHTML=bSupports.map((s,i)=>`<div class="card">
    <div class="card-head"><span class="badge b-pol">Apoyo ${i+1}</span><button class="del" onclick="bDelSupport(${s.id})">&#x2715;</button></div>
    <div class="r2">
      <div class="f"><label>Nodo</label><select onchange="bSetSupport(${s.id},'nodeId',this.value);bRenderSupports()">${nodeOpts.replace(`value="${s.nodeId}"`,`value="${s.nodeId}" selected`)}</select></div>
      <div class="f"><label>Tipo</label><select onchange="bSetSupport(${s.id},'type',this.value);bRenderSupports();bDrawTruss()">${typeOpts.map(([v,l])=>`<option value="${v}"${s.type===v?' selected':''}>${l}</option>`).join('')}</select></div>
    </div>
  </div>`).join('');
}

// ── Loads ─────────────────────────────────────────────────────
function bAddLoad() {
  if(!bNodes.length){aShowErr('Agrega nodos primero.');return;}
  aShowErr('');
  aPushUndo();
  bLoads.push({id:++bLid2, nodeId:bNodes[0].id, Fx:0, Fy:0});
  bRenderLoads(); bDrawTruss();
}
function bDelLoad(id) {
  const i=bLoads.findIndex(l=>l.id===id);
  if(i<0) return;
  aPushUndo();
  bLoads.splice(i,1);
  bRenderLoads(); bDrawTruss();
}
function bSetLoad(id, field, rawVal) {
  const l=bLoads.find(l=>l.id===id); if(!l) return;
  aTrackEdit();
  if(field==='nodeId') { l.nodeId=parseInt(rawVal); bRenderLoads(); bDrawTruss(); return; }
  const v=parseSci?parseSci(String(rawVal)):parseFloat(rawVal);
  l[field]=isNaN(v)?0:aFtoSI(v);
  bDrawTruss();
}
function bRenderLoads() {
  const cont=document.getElementById('abLoads'); if(!cont) return;
  const hint=document.getElementById('abHLoads');
  if(hint) hint.style.display=bLoads.length?'none':'block';
  const nodeOpts=bNodes.map((n,i)=>`<option value="${n.id}">N${i+1}</option>`).join('');
  cont.innerHTML=bLoads.map((l,i)=>`<div class="card">
    <div class="card-head"><span class="badge b-pun">Carga ${i+1}</span><button class="del" onclick="bDelLoad(${l.id})">&#x2715;</button></div>
    <div class="r1"><div class="f"><label>Nodo</label><select onchange="bSetLoad(${l.id},'nodeId',this.value)">${nodeOpts.replace(`value="${l.nodeId}"`,`value="${l.nodeId}" selected`)}</select></div></div>
    <div class="r2">
      ${sciField({label:`Fx (${aUnitForce}) →+`, value:+aFfmt(l.Fx||0), onChangeFn:`bSetLoad(${l.id},'Fx',__v__)`})}
      ${sciField({label:`Fy (${aUnitForce}) ↑+`, value:+aFfmt(l.Fy||0), onChangeFn:`bSetLoad(${l.id},'Fy',__v__)`})}
    </div>
  </div>`).join('');
  setTimeout(initSciBadges,0);
}

// ── Solver ────────────────────────────────────────────────────
function bSolve() {
  aShowErr('');
  if(bNodes.length<2)  { aShowErr('Agrega al menos 2 nodos.'); return; }
  if(!bBars.length)    { aShowErr('Agrega al menos una barra.'); return; }
  if(!bSupports.length){ aShowErr('Agrega al menos un apoyo.'); return; }

  // Apoyos y cargas: nudo existente, tipo conocido, valores numéricos.
  for(let i=0;i<bSupports.length;i++){
    const sp=bSupports[i];
    if(!bNodes.some(n=>n.id===sp.nodeId)){ aShowErr(`Apoyo ${i+1}: el nudo ${sp.nodeId} no existe.`); return; }
    if(!['pin','rollerH','rollerV'].includes(sp.type)){ aShowErr(`Apoyo ${i+1}: tipo de apoyo desconocido ("${sp.type}").`); return; }
  }
  for(let i=0;i<bLoads.length;i++){
    const l=bLoads[i];
    if(!bNodes.some(n=>n.id===l.nodeId)){ aShowErr(`Carga ${i+1}: el nudo ${l.nodeId} no existe.`); return; }
    const e=vFinite(l,['Fx','Fy'],`Carga ${i+1}`); if(e){ aShowErr(e); return; }
  }
  for(let i=0;i<bNodes.length;i++){ const e=vFinite(bNodes[i],['x','y'],`Nudo ${bNodes[i].id}`); if(e){ aShowErr(e); return; } }
  for(let i=0;i<bBars.length;i++){ const e=vFinite(bBars[i],['delta'],`Barra ${bBars[i].id}`); if(e){ aShowErr(e); return; } }

  // Validate bar geometry and section properties (avoid Inf/NaN in σ = N/A).
  for(const bar of bBars){
    const iA=bNodes.findIndex(n=>n.id===bar.nA), iB=bNodes.findIndex(n=>n.id===bar.nB);
    if(iA<0||iB<0){ aShowErr('Hay una barra que referencia un nodo inexistente.'); return; }
    if(bar.nA===bar.nB){ aShowErr('Hay una barra con el mismo nodo en ambos extremos.'); return; }
    if(!(+bar.E>0)){ aShowErr(`Barra ${bar.id}: el módulo E debe ser un número mayor que 0.`); return; }
    if(!(+bar.A>0)){ aShowErr(`Barra ${bar.id}: el área A debe ser un número mayor que 0.`); return; }
    if(Math.hypot(bNodes[iB].x-bNodes[iA].x, bNodes[iB].y-bNodes[iA].y) < 1e-9){
      aShowErr('Hay una barra de longitud nula (nodos coincidentes).'); return;
    }
  }

  const nn=bNodes.length, nDOF=2*nn;
  const K=Array.from({length:nDOF},()=>new Array(nDOF).fill(0));
  const F=new Array(nDOF).fill(0);

  bBars.forEach(bar=>{
    const iA=bNodes.findIndex(n=>n.id===bar.nA);
    const iB=bNodes.findIndex(n=>n.id===bar.nB);
    if(iA<0||iB<0) return;
    const nA=bNodes[iA], nB=bNodes[iB];
    const dx=nB.x-nA.x, dy=nB.y-nA.y;
    const L=Math.sqrt(dx*dx+dy*dy);
    if(L<1e-12) return;
    const c=dx/L, s=dy/L, k=bar.E*bar.A/L;
    const d=[2*iA,2*iA+1,2*iB,2*iB+1];
    const km=[[c*c,c*s,-c*c,-c*s],[c*s,s*s,-c*s,-s*s],[-c*c,-c*s,c*c,c*s],[-c*s,-s*s,c*s,s*s]];
    for(let i=0;i<4;i++) for(let j=0;j<4;j++) K[d[i]][d[j]]+=k*km[i][j];
    if(bar.delta&&Math.abs(bar.delta)>1e-15){
      const f0=k*bar.delta;
      F[d[0]]-=f0*c; F[d[1]]-=f0*s; F[d[2]]+=f0*c; F[d[3]]+=f0*s;
    }
  });

  bLoads.forEach(load=>{
    const ni=bNodes.findIndex(n=>n.id===load.nodeId); if(ni<0) return;
    F[2*ni]+=(load.Fx||0); F[2*ni+1]+=(load.Fy||0);
  });

  // Fixed DOFs
  const fixed=new Set();
  bSupports.forEach(sup=>{
    const ni=bNodes.findIndex(n=>n.id===sup.nodeId); if(ni<0) return;
    if(sup.type==='pin')     { fixed.add(2*ni); fixed.add(2*ni+1); }
    if(sup.type==='rollerH') { fixed.add(2*ni+1); }
    if(sup.type==='rollerV') { fixed.add(2*ni); }
  });

  const freeList=[...Array(nDOF).keys()].filter(i=>!fixed.has(i));
  if(!freeList.length){ aShowErr('Sistema sobredeterminado.'); return; }

  const nF=freeList.length;
  const Kf=Array.from({length:nF},()=>new Array(nF).fill(0));
  const Ff=new Array(nF).fill(0);
  freeList.forEach((gi,i)=>{ Ff[i]=F[gi]; freeList.forEach((gj,j)=>{ Kf[i][j]=K[gi][gj]; }); });

  const uf=luSolve(Kf,Ff);
  if(!uf){ aShowErr('Estructura inestable (sistema singular). Verificá apoyos y conectividad.'); return; }

  const u=new Array(nDOF).fill(0);
  freeList.forEach((gi,i)=>{ u[gi]=uf[i]; });

  // Bar forces
  const barForces=bBars.map(bar=>{
    const iA=bNodes.findIndex(n=>n.id===bar.nA);
    const iB=bNodes.findIndex(n=>n.id===bar.nB);
    if(iA<0||iB<0) return {N:0,sigma:0,elong:0};
    const nA=bNodes[iA],nB=bNodes[iB];
    const dx=nB.x-nA.x,dy=nB.y-nA.y;
    const L=Math.sqrt(dx*dx+dy*dy); if(L<1e-12) return {N:0,sigma:0,elong:0};
    const c=dx/L,s=dy/L;
    const elong=c*(u[2*iB]-u[2*iA])+s*(u[2*iB+1]-u[2*iA+1]);
    const N=bar.E*bar.A/L*(elong-(bar.delta||0));
    return {N, sigma:N/bar.A, elong};
  });

  // Reactions
  const reactions=[];
  bSupports.forEach(sup=>{
    const ni=bNodes.findIndex(n=>n.id===sup.nodeId); if(ni<0) return;
    let Rx=0,Ry=0;
    for(let j=0;j<nDOF;j++){ Rx+=K[2*ni][j]*u[j]; Ry+=K[2*ni+1][j]*u[j]; }
    Rx-=F[2*ni]; Ry-=F[2*ni+1];
    const hasX=sup.type==='pin'||sup.type==='rollerV';
    const hasY=sup.type==='pin'||sup.type==='rollerH';
    reactions.push({sup,Rx:hasX?Rx:null,Ry:hasY?Ry:null});
  });

  bLastSolveData={u,barForces,reactions};
  bShowResults(barForces,reactions,u);
  bDrawTruss(bLastSolveData);
}

function bShowResults(barForces, reactions, u) {
  document.getElementById('aEmptyState').style.display='none';
  document.getElementById('aResContent').style.display='';
  document.getElementById('aEjesRes').style.display='none';
  document.getElementById('aBarrasRes').style.display='';

  const Nmax=Math.max(...barForces.map(f=>Math.abs(f.N)));
  const sMax=Math.max(...barForces.map(f=>Math.abs(f.sigma)));
  const uMax=Math.max(...u.map(Math.abs));
  document.getElementById('bMrow').innerHTML=[
    {l:'N máx',v:aFfmt(Nmax),u:aUnitForce},
    {l:'<span class="sym">σ</span> máx',v:aStressFromSI(sMax).toFixed(3),u:aStressLbl()},
    {l:'<span class="sym">u</span> máx',v:(uMax*1e3).toFixed(4),u:'mm'},
  ].map(m=>`<div class="met"><p class="ml">${m.l}</p><p class="mv">${m.v}<span class="mu"> ${m.u}</span></p></div>`).join('');

  // Bar forces table
  document.getElementById('bBarTable').innerHTML=`
    <table style="width:100%;font-family:var(--mono);font-size:10px;border-collapse:collapse">
      <thead><tr style="color:var(--txt3)"><th style="text-align:left;padding:4px 6px">Barra</th><th>N (${aUnitForce})</th><th>σ (${aStressLbl()})</th><th>δ (mm)</th><th>Estado</th></tr></thead>
      <tbody>${bBars.map((bar,i)=>{
        const f=barForces[i];
        const state=Math.abs(f.N)<1e-6*Math.max(1,Nmax)?'Nula':f.N>0?'<span style="color:var(--orange)">Tracción</span>':'<span style="color:var(--blue)">Compresión</span>';
        return `<tr style="border-top:1px solid rgba(255,255,255,0.05)">
          <td style="padding:4px 6px">B${i+1} (N${bNodes.findIndex(n=>n.id===bar.nA)+1}→N${bNodes.findIndex(n=>n.id===bar.nB)+1})</td>
          <td style="text-align:center">${aFfmt(f.N)}</td>
          <td style="text-align:center">${aStressFromSI(f.sigma).toFixed(3)}</td>
          <td style="text-align:center">${(f.elong*1e3).toFixed(4)}</td>
          <td style="text-align:center">${state}</td>
        </tr>`;
      }).join('')}</tbody>
    </table>`;

  // Node displacements
  document.getElementById('bNodeTable').innerHTML=`
    <table style="width:100%;font-family:var(--mono);font-size:10px;border-collapse:collapse">
      <thead><tr style="color:var(--txt3)"><th style="text-align:left;padding:4px 6px">Nodo</th><th>ux (mm)</th><th>uy (mm)</th></tr></thead>
      <tbody>${bNodes.map((n,i)=>`<tr style="border-top:1px solid rgba(255,255,255,0.05)">
        <td style="padding:4px 6px">N${i+1}</td>
        <td style="text-align:center">${(u[2*i]*1e3).toFixed(5)}</td>
        <td style="text-align:center">${(u[2*i+1]*1e3).toFixed(5)}</td>
      </tr>`).join('')}</tbody>
    </table>`;

  // Reactions
  document.getElementById('bReact').innerHTML=reactions.map((r,i)=>{
    const ni=bNodes.findIndex(n=>n.id===r.sup.nodeId);
    return `<div class="ir"><span class="ik">N${ni+1}</span><span class="iv">${r.Rx!==null?'Rx='+aFfmt(r.Rx)+' '+aUnitForce:''}${r.Rx!==null&&r.Ry!==null?' · ':''}${r.Ry!==null?'Ry='+aFfmt(r.Ry)+' '+aUnitForce:''}</span></div>`;
  }).join('');
}

// ── Truss Canvas ───────────────────────────────────────────────
function bDrawTruss(solveData=null) {
  if(aCurSub!=='barras') return;
  const cvs=document.getElementById('cvAxial'); if(!cvs) return;
  const W=(cvs.parentElement?.clientWidth||600);
  const H=300;
  cvs.width=W; cvs.height=H;
  const ctx=cvs.getContext('2d');
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle='rgba(255,255,255,0.04)';
  ctx.fillRect(0,0,W,H);

  if(!bNodes.length){ ctx.font='11px DM Mono,monospace'; ctx.fillStyle='rgba(255,255,255,0.20)'; ctx.textAlign='center'; ctx.fillText('Agrega nodos para visualizar la armadura',W/2,H/2); return; }

  // Bounding box
  const xs=bNodes.map(n=>n.x), ys=bNodes.map(n=>n.y);
  let minX=Math.min(...xs),maxX=Math.max(...xs);
  let minY=Math.min(...ys),maxY=Math.max(...ys);
  const spanX=maxX-minX||1, spanY=maxY-minY||1;
  const PAD=70;
  const scale=Math.min((W-2*PAD)/spanX,(H-2*PAD)/spanY);
  const offX=W/2-(minX+spanX/2)*scale;
  const offY=H/2+(minY+spanY/2)*scale;
  const tX=x=>offX+x*scale;
  const tY=y=>offY-y*scale;

  // Deformed scale
  let dispScale=0;
  if(solveData?.u){
    const uMax=Math.max(...bNodes.map((_,i)=>Math.hypot(solveData.u[2*i],solveData.u[2*i+1])));
    dispScale=uMax>1e-12?Math.min(spanX,spanY)*0.08/uMax:0;
  }

  // Draw original bars (faded)
  bBars.forEach((bar,idx)=>{
    const nA=bNodes.find(n=>n.id===bar.nA),nB=bNodes.find(n=>n.id===bar.nB);
    if(!nA||!nB) return;
    let col='rgba(255,255,255,0.18)';
    if(solveData?.barForces){
      const N=solveData.barForces[idx]?.N||0;
      const rel=Math.abs(N)/Math.max(1e-10,...solveData.barForces.map(f=>Math.abs(f.N)));
      if(N>1e-8)  col=`rgba(240,${Math.round(100-rel*60)},80,${0.5+rel*0.5})`;
      else if(N<-1e-8) col=`rgba(80,${Math.round(140+rel*60)},240,${0.5+rel*0.5})`;
    }
    ctx.strokeStyle=col; ctx.lineWidth=2.5;
    ctx.beginPath(); ctx.moveTo(tX(nA.x),tY(nA.y)); ctx.lineTo(tX(nB.x),tY(nB.y)); ctx.stroke();
    // Bar label
    const mx=(nA.x+nB.x)/2,my=(nA.y+nB.y)/2;
    ctx.font='8px DM Mono,monospace'; ctx.fillStyle='rgba(255,255,255,0.35)'; ctx.textAlign='center';
    ctx.fillText(`B${idx+1}`,tX(mx),tY(my)-6);
    // Force label
    if(solveData?.barForces){
      const N=solveData.barForces[idx]?.N||0;
      if(Math.abs(N)>1e-10){
        ctx.fillStyle=N>0?'rgba(240,150,80,0.90)':'rgba(80,160,240,0.90)';
        ctx.fillText(aFfmt(N)+' '+aUnitForce,tX(mx),tY(my)+12);
      }
    }
  });

  // Deformed shape
  if(solveData&&dispScale>0){
    ctx.strokeStyle='rgba(80,212,184,0.35)'; ctx.lineWidth=1; ctx.setLineDash([3,3]);
    bBars.forEach(bar=>{
      const iA=bNodes.findIndex(n=>n.id===bar.nA),iB=bNodes.findIndex(n=>n.id===bar.nB);
      if(iA<0||iB<0) return;
      const nA=bNodes[iA],nB=bNodes[iB];
      const uAx=solveData.u[2*iA]*dispScale,uAy=solveData.u[2*iA+1]*dispScale;
      const uBx=solveData.u[2*iB]*dispScale,uBy=solveData.u[2*iB+1]*dispScale;
      ctx.beginPath();
      ctx.moveTo(tX(nA.x+uAx),tY(nA.y+uAy));
      ctx.lineTo(tX(nB.x+uBx),tY(nB.y+uBy));
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }

  // Supports
  bSupports.forEach(sup=>{
    const node=bNodes.find(n=>n.id===sup.nodeId); if(!node) return;
    const px=tX(node.x),py=tY(node.y);
    ctx.strokeStyle='rgba(96,184,245,0.85)'; ctx.fillStyle='rgba(96,184,245,0.15)'; ctx.lineWidth=1.4;
    if(sup.type==='pin'){
      const hw=10,base=py+16;
      ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px-hw,base);ctx.lineTo(px+hw,base);ctx.closePath();ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.moveTo(px-hw-3,base+2);ctx.lineTo(px+hw+3,base+2);ctx.strokeStyle='rgba(96,184,245,0.50)';ctx.stroke();
      ctx.strokeStyle='rgba(96,184,245,0.30)'; ctx.lineWidth=1;
      for(let xx=px-hw-2;xx<=px+hw+2;xx+=5){ctx.beginPath();ctx.moveTo(xx,base+2);ctx.lineTo(xx+3,base+7);ctx.stroke();}
    } else if(sup.type==='rollerH'){
      const hw=10,base=py+14;
      ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px-hw,base);ctx.lineTo(px+hw,base);ctx.closePath();ctx.fill();ctx.strokeStyle='rgba(96,184,245,0.85)';ctx.stroke();
      [-5,0,5].forEach(dx=>{ctx.beginPath();ctx.arc(px+dx,base+4,3,0,Math.PI*2);ctx.strokeStyle='rgba(96,184,245,0.85)';ctx.lineWidth=1.2;ctx.stroke();});
      ctx.beginPath();ctx.moveTo(px-hw-3,base+10);ctx.lineTo(px+hw+3,base+10);ctx.strokeStyle='rgba(96,184,245,0.50)';ctx.stroke();
    } else if(sup.type==='rollerV'){
      const hh=10,base=px-14;
      ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(base,py-hh);ctx.lineTo(base,py+hh);ctx.closePath();ctx.fill();ctx.strokeStyle='rgba(96,184,245,0.85)';ctx.stroke();
      [-5,0,5].forEach(dy=>{ctx.beginPath();ctx.arc(base-4,py+dy,3,0,Math.PI*2);ctx.strokeStyle='rgba(96,184,245,0.85)';ctx.lineWidth=1.2;ctx.stroke();});
      ctx.beginPath();ctx.moveTo(base-10,py-hh-3);ctx.lineTo(base-10,py+hh+3);ctx.strokeStyle='rgba(96,184,245,0.50)';ctx.stroke();
    }
  });

  // Loads
  bLoads.forEach(load=>{
    const node=bNodes.find(n=>n.id===load.nodeId); if(!node) return;
    const px=tX(node.x),py=tY(node.y);
    function arrow(fx,fy,label){
      const len=32,ah=8;
      const dx=fx,dy=-fy; // screen y flipped
      const mag=Math.hypot(dx,dy)||1;
      const nx=dx/mag,ny=dy/mag;
      const x1=px-nx*len,y1=py-ny*len;
      ctx.strokeStyle='rgba(80,212,184,0.90)'; ctx.fillStyle='rgba(80,212,184,0.90)'; ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(px,py);ctx.stroke();
      ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px-nx*ah-ny*ah*0.5,py-ny*ah+nx*ah*0.5);ctx.lineTo(px-nx*ah+ny*ah*0.5,py-ny*ah-nx*ah*0.5);ctx.closePath();ctx.fill();
      ctx.font='9px DM Mono,monospace'; ctx.fillStyle='rgba(80,212,184,0.90)'; ctx.textAlign='center';
      ctx.fillText(label,x1+nx*8-ny*12,y1+ny*8+nx*12);
    }
    if(Math.abs(load.Fx||0)>1e-15) arrow(load.Fx>0?1:-1,0,aFfmt(Math.abs(load.Fx))+aUnitForce);
    if(Math.abs(load.Fy||0)>1e-15) arrow(0,load.Fy>0?1:-1,aFfmt(Math.abs(load.Fy))+aUnitForce);
  });

  // Nodes
  bNodes.forEach((node,i)=>{
    const px=tX(node.x),py=tY(node.y);
    ctx.beginPath();ctx.arc(px,py,6,0,Math.PI*2);
    ctx.fillStyle='#f5c842';ctx.fill();
    ctx.strokeStyle='#0d0f10';ctx.lineWidth=1.2;ctx.stroke();
    ctx.font='bold 9px DM Mono,monospace'; ctx.fillStyle='rgba(255,255,255,0.80)'; ctx.textAlign='center';
    ctx.fillText(`N${i+1}`,px,py-10);
    if(solveData){
      ctx.font='8px DM Mono,monospace'; ctx.fillStyle='rgba(80,212,184,0.70)';
      ctx.fillText(`(${(solveData.u[2*i]*1e3).toFixed(2)},${(solveData.u[2*i+1]*1e3).toFixed(2)})mm`,px,py+16);
    }
  });
}

// ── Tab switchers ──────────────────────────────────────────────
function aEjesSwitchTab(name,el){
  document.querySelectorAll('#aEjesAside .tab').forEach(t=>t.classList.remove('on'));
  el.classList.add('on');
  document.getElementById('ae-geo').style.display   = name==='geo'   ?'':'none';
  document.getElementById('ae-loads').style.display = name==='loads' ?'':'none';
}
function aBarrasSwitchTab(name,el){
  document.querySelectorAll('#aBarrasAside .tab').forEach(t=>t.classList.remove('on'));
  el.classList.add('on');
  ['nodes','bars','supports','loads'].forEach(s=>{
    document.getElementById('ab-'+s).style.display = name===s?'':'none';
  });
}

// ── Dispatcher ────────────────────────────────────────────────
function aSolve() {
  if(aCurSub==='ejes') eSolve(); else bSolve();
}

// ── Export CSV ────────────────────────────────────────────────
function aExportCSV() {
  if(aCurSub==='ejes') eExportCSV(); else bExportCSV();
}
function eExportCSV() {
  if(!eLastSolveData){ aShowErr('Calcula primero para exportar.'); setTimeout(()=>aShowErr(''),3500); return; }
  const d=eLastSolveData;
  const header=['x [m]', `u [${aUnitLen}]`, `N [${aUnitForce}]`, `sigma [${aUnitStress}]`, 'eps'];
  const rows=[];
  for(let i=0;i<=d.nEl;i++){
    const row=[(d.X ? d.X[i] : i*d.le).toFixed(6), aLfromSI(d.u[i]).toExponential(6)];
    if(i<d.nEl) row.push(aFfromSI(d.N[i]).toFixed(6), aStressFromSI(d.sig[i]).toFixed(6), d.eps[i].toExponential(6));
    else        row.push('','','');
    rows.push(row);
  }
  downloadText('resultados_axial_ejes.csv', toCSV(header, rows), 'text/csv');
}
function bExportCSV() {
  if(!bLastSolveData){ aShowErr('Calcula primero para exportar.'); setTimeout(()=>aShowErr(''),3500); return; }
  const d=bLastSolveData;
  const header=['barra','nodo A','nodo B', `N [${aUnitForce}]`, `sigma [${aUnitStress}]`, `elongacion [${aUnitLen}]`];
  const rows=bBars.map((bar,i)=>{
    const f=d.barForces[i]||{N:0,sigma:0,elong:0};
    return [i+1, bar.nA, bar.nB, aFfromSI(f.N).toFixed(6), aStressFromSI(f.sigma).toFixed(6), aLfromSI(f.elong).toExponential(6)];
  });
  downloadText('resultados_axial_barras.csv', toCSV(header, rows), 'text/csv');
}

// ── Export PNG (composites the diagram + result charts) ───────
function aExportPNG() {
  const solved = aCurSub==='ejes' ? eLastSolveData : bLastSolveData;
  if(!solved){ aShowErr('Calcula primero para exportar resultados.'); setTimeout(()=>aShowErr(''),3500); return; }
  const sub = aCurSub==='ejes'
    ? `${eSegs.length} segmento(s) · ${eLoads.length} carga(s)`
    : `${bNodes.length} nodo(s) · ${bBars.length} barra(s) · ${bSupports.length} apoyo(s)`;
  exportResultsPNG({
    title: 'MM1 FEM Libre v3.5 — Axial FEM ('+(aCurSub==='ejes'?'Ejes':'Barras')+')',
    subtitle: sub,
    accent: '#50d4b8',
    headerTint: 'rgba(80,212,184,0.08)',
    diagramId: 'cvAxial', diagramH: 160,
    chartIds: aCurSub==='ejes' ? ['ecU','ecN','ecSig','ecEps'] : [], charts: eCharts,
    filename: 'resultados_axial_'+aCurSub+'.png',
  });
}

// ── Save / Load ───────────────────────────────────────────────
function aGetProjectData() {
  return {
    version:'3.5', module:'axial', sub:aCurSub,
    ejes:{ segs:JSON.parse(JSON.stringify(eSegs)), loads:JSON.parse(JSON.stringify(eLoads)), eSid, eLid, bc:eIBC(),
           gaps:[...eGaps], gapA:eGapA, gapB:eGapB, springs:[...eSprings], ifType:[...eIfType], kA:eKAsi, kB:eKBsi,
           n: document.getElementById('eN')?.value || '20' },
    barras:{ nodes:JSON.parse(JSON.stringify(bNodes)), bars:JSON.parse(JSON.stringify(bBars)), supports:JSON.parse(JSON.stringify(bSupports)), loads:JSON.parse(JSON.stringify(bLoads)), bNid, bBid, bSpid, bLid2 },
    units:{ aUnitForce, aUnitLen, aUnitDim, aUnitE, aUnitStress },
  };
}

// Apply a parsed axial project to state + UI. Assumes data is an object.
function aApplyProjectData(data) {
  const u=data.units||{};
  // Unknown unit codes (hand-edited file or damaged link) keep the current unit.
  if(isUnitKey(_aForce,u.aUnitForce))   aUnitForce =u.aUnitForce;
  if(isUnitKey(_aLen,u.aUnitLen))       aUnitLen   =u.aUnitLen;
  if(isUnitKey(_aDim,u.aUnitDim))       aUnitDim   =u.aUnitDim;
  if(isUnitKey(_aE,u.aUnitE))           aUnitE     =u.aUnitE;
  if(isUnitKey(_aStress,u.aUnitStress)) aUnitStress=u.aUnitStress;
  const ej=(data.ejes&&typeof data.ejes==='object')?data.ejes:{};
  eSegs.length=0; safeObjArray(ej,'segs').forEach(s=>eSegs.push(s));
  eLoads.length=0;safeObjArray(ej,'loads').forEach(l=>eLoads.push(l));
  eSid=ej.eSid||eSegs.reduce((m,s)=>Math.max(m,s.id||0),0);
  eLid=ej.eLid||eLoads.reduce((m,l)=>Math.max(m,l.id||0),0);
  const nIf=Math.max(0,eSegs.length-1), num=v=>(typeof v==='number'&&isFinite(v)&&v>0)?v:0;
  const arr=k=>Array.isArray(ej[k])?ej[k]:[];
  eGaps.length=0;    for(let i=0;i<nIf;i++) eGaps.push(num(arr('gaps')[i]));
  eSprings.length=0; for(let i=0;i<nIf;i++) eSprings.push(num(arr('springs')[i]));
  eIfType.length=0;  for(let i=0;i<nIf;i++){ const t=arr('ifType')[i]; eIfType.push(t==='gap'||t==='spr'||t==='rig'?t:(eGaps[i]>0?'gap':'rig')); }
  eGapA=num(ej.gapA); eGapB=num(ej.gapB);
  const kOk=v=>(typeof v==='number'&&isFinite(v)&&v>=0)?v:null; eKAsi=kOk(ej.kA); eKBsi=kOk(ej.kB);
  const bcEl=document.getElementById('eBC');
  setSelectIf(bcEl, ej.bc);
  { const nEl=document.getElementById('eN'); if(nEl&&isNum(ej.n)) nEl.value=String(parseInt(ej.n)); }
  coerceNums(eSegs, ['xa','xb','d','di','d2','di2','b','h','t','b2','h2','t2','bI','hI','E','E2']);
  coerceNums(eLoads, ['x','xa','xb','val','va','vb','alpha','DT']);
  const br=(data.barras&&typeof data.barras==='object')?data.barras:{};
  bNodes.length=0;   safeObjArray(br,'nodes').forEach(n=>bNodes.push(n));
  bBars.length=0;    safeObjArray(br,'bars').forEach(b=>bBars.push(b));
  bSupports.length=0;safeObjArray(br,'supports').forEach(s=>bSupports.push(s));
  bLoads.length=0;   safeObjArray(br,'loads').forEach(l=>bLoads.push(l));
  bNid=br.bNid||0; bBid=br.bBid||0; bSpid=br.bSpid||0; bLid2=br.bLid2||0;
  aRenderUnitPanel();
  eRenderSegs(); eRenderLoads(); eRenderBCFields();
  bRenderNodes(); bRenderBars(); bRenderSupports(); bRenderLoads();
  if(data.sub) switchAxialSub(data.sub);
  aShowErr('');
}

function aShareLink() {
  const err = e => { aShowErr('No se pudo copiar el enlace: ' + e.message); setTimeout(() => aShowErr(''), 4000); };
  try { shareProject('axial', aGetProjectData(), 'aShareBtn', err); } catch(e) { err(e); }
}

function aSaveProject() {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(aGetProjectData(),null,2)],{type:'application/json'}));
  a.download='proyecto_axial.json'; a.click(); URL.revokeObjectURL(a.href);
}

function aLoadProject(file) {
  if(!file) return;
  const reader=new FileReader();
  reader.onload=e=>{
    try {
      const data=JSON.parse(e.target.result);
      if(data===null||typeof data!=='object'||Array.isArray(data)){
        aShowErr('El archivo no contiene un proyecto válido.'); return;
      }
      { const mErr=moduleMismatch(data,'axial'); if(mErr){aShowErr(mErr); return;} }
      aApplyProjectData(data);
    } catch(err){ aShowErr('Error al cargar: '+err.message); }
  };
  reader.readAsText(file);
}

// ── Init ──────────────────────────────────────────────────────
function aInit() {
  aRenderUnitPanel();
  eRenderBCFields();
  eAddSeg();
  eAddLoad();
  // Seed the Ejes example with a real load (10 kN at mid-span) so the default
  // results are not all zero. eLoads[].val is stored in user units.
  if (eLoads.length) { eLoads[0].val = +aFfromSI(10e3).toPrecision(6); eRenderLoads(); }
  // Default barras example: statically determinate 3-bar triangle
  // (b + r = 3 + 3 = 6 = 2n). Without the bottom chord N1–N2 the pin+roller
  // 2-bar version is a mechanism and the solver correctly reports it as singular.
  bNodes.push({id:++bNid,x:0,y:0});
  bNodes.push({id:++bNid,x:aLtoSI(2),y:0});
  bNodes.push({id:++bNid,x:aLtoSI(1),y:aLtoSI(1)});
  bBars.push({id:++bBid,nA:1,nB:3,E:200e9,A:1e-4,delta:0});
  bBars.push({id:++bBid,nA:2,nB:3,E:200e9,A:1e-4,delta:0});
  bBars.push({id:++bBid,nA:1,nB:2,E:200e9,A:1e-4,delta:0});
  bSupports.push({id:++bSpid,nodeId:1,type:'pin'});
  bSupports.push({id:++bSpid,nodeId:2,type:'rollerH'});
  bLoads.push({id:++bLid2,nodeId:3,Fx:0,Fy:-10e3});
  bRenderNodes(); bRenderBars(); bRenderSupports(); bRenderLoads();
  setTimeout(()=>{eDrawDiagram();bDrawTruss();},80);
}

// ── Resize ────────────────────────────────────────────────────
function aOnResize() {
  if(aCurSub==='ejes') eDrawDiagram(); else bDrawTruss(bLastSolveData);
}
