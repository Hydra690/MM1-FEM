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
function aLfmt(v)         { return fmtX(aLfromSI(v)); }
function aAreaFromSI(v)   { const f = _aDim[aUnitDim]; return v / (f*f); }   // A en (unidad de dimensión)², igual en Ejes y Barras
function aAreaToSI(v)     { const f = _aDim[aUnitDim]; return v * f*f; }

let _aUnitOpen = false;
function aRenderUnitPanel() {
  const el = document.getElementById('aUnitPanel');
  if (!el) return;
  function row(lbl, opts, cur, fn) {
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 0;border-bottom:1px solid rgba(var(--txt-rgb),0.04)">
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
      style="width:100%;display:flex;align-items:center;justify-content:space-between;padding:7px 12px;background:rgba(var(--txt-rgb),0.02);border:none;cursor:pointer;font-family:var(--mono);font-size:9px;color:var(--txt3);letter-spacing:.08em;text-transform:uppercase">
      <span>⚙ Unidades &nbsp;·&nbsp; <span style="color:var(--acc)">${cur}</span></span>
      <span style="font-size:11px;transform:rotate(${_aUnitOpen?180:0}deg);display:inline-block">▾</span>
    </button>${body}</div>`;
}
// Las cargas de "Ejes" se guardan en la unidad elegida: al cambiarla se convierten para que
// el problema físico no cambie (antes quedaba el mismo número con otra etiqueta). Lo demás
// (geometría, E, barras y los resortes de extremo eKAsi / eKBsi) ya se guarda en SI.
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
function aSetUnitDim(v)    { if (!isUnitKey(_aDim, v)) return;    aUnitDim=v;    aRefresh(); _aResolveShown(); }
function aSetUnitE(v)      { if (!isUnitKey(_aE, v)) return;      aUnitE=v;      aRefresh(); _aResolveShown(); }
function aSetUnitStress(v) { if (!isUnitKey(_aStress, v)) return; aUnitStress=v; aRefresh(); _aResolveShown(); }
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
  if (typeof E_MALLA !== 'undefined') setTimeout(() => E_MALLA.render(), 0);   // la pestaña Malla y la tarjeta son solo de Ejes
  document.getElementById('aEjesAside').style.display    = sub === 'ejes'   ? 'flex' : 'none';
  document.getElementById('aBarrasAside').style.display  = sub === 'barras' ? 'flex' : 'none';
  document.getElementById('aSubBtnEjes').className   = 'sub-mod-btn' + (sub === 'ejes'   ? ' on' : '');
  document.getElementById('aSubBtnBarras').className = 'sub-mod-btn' + (sub === 'barras' ? ' on' : '');
  document.getElementById('aEjesRes').style.display    = sub === 'ejes'   ? '' : 'none';
  document.getElementById('aBarrasRes').style.display  = sub === 'barras' ? '' : 'none';
  { const has = sub === 'ejes' ? eLastSolveData : bLastSolveData;   // cada sub-pestaña con sus resultados o el estado vacío
    document.getElementById('aEmptyState').style.display = has ? 'none' : '';
    document.getElementById('aResContent').style.display = has ? '' : 'none'; }
  const sc = document.getElementById('eSchemeCard'), cv = document.getElementById('aTrussWrap');
  if (sc) sc.style.display = sub === 'ejes' ? '' : 'none';
  if (cv) cv.style.display = sub === 'barras' ? '' : 'none';
  aShowErr('');
  updateMobBar('a');
  setTimeout(() => { sub === 'ejes' ? eDrawDiagram() : bDrawTruss(); }, 60);
  if (_aStale[sub]) { _aStale[sub] = false; setTimeout(() => aResolveOrClear(sub), 70); }   // datos cambiados por Abrir o Deshacer
}

// ── UNDO / REDO (covers both sub-modules via aGetProjectData) ──
const _aUndo = createUndoManager({
  snapshot: () => JSON.stringify(aGetProjectData()),
  // Si había resultados a la vista, se recalculan con los datos restituidos; los de la otra
  // sub-pestaña quedan marcados y se recalculan al volver a ella
  restore:  snap => aApplyProjectData(JSON.parse(snap)),
  updateUI: (canU, canR) => {
    const u = document.getElementById('aUndoBtn'); if (u) u.disabled = !canU;
    const r = document.getElementById('aRedoBtn'); if (r) r.disabled = !canR;
  },
});
function aPushUndo()  { _aUndo.push(); }
// Datos cambiados por Abrir, Deshacer, un enlace o un ejemplo: la sub-pestaña que tenía resultados
// se vuelve a calcular (la visible enseguida; la otra, al volver a ella)
const _aStale = { ejes: false, barras: false };
function aResolveOrClear(sub) {
  if (sub === 'ejes') eLastSolveData = null; else bLastSolveData = null;
  try { sub === 'ejes' ? eSolve() : bSolve(); } catch (e) { aShowErr('Error interno: ' + (e.message || e)); }
  const ok = sub === 'ejes' ? eLastSolveData : bLastSolveData;
  if (!ok && sub === aCurSub) { document.getElementById('aEmptyState').style.display = ''; document.getElementById('aResContent').style.display = 'none'; }
  if (sub === 'ejes') E_MALLA.render();
}
let aSolvedSnap = { ejes: null, barras: null };   // datos con que se hizo el último cálculo de cada sub-pestaña (main.js: redibujar con otro tema)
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
  s.A = eComputeA(s);
  clearTimeout(_eRedrawTimer);
  _eRedrawTimer = setTimeout(() => { eDrawDiagram(); }, 120);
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

// ── SEGMENTOS EN FILAS (diseño: S1 · tipo · resumen · tramo; fichas; campos) ──
// Fichas de sección (una sola) + Variable (aparte; las compuestas son constantes).
// Las uniones van en su propia sección (Rígida / Holgura Δ / Resorte k).
const E_SEC_TYPES = [['rect', 'Rect.'], ['rectH', 'Rect. H'], ['circ', 'Circ.'], ['circH', 'Circ. H'], ['compRect', 'Comp. rect.'], ['compCirc', 'Comp. circ.']];
const E_SEC_NAME = { rect: 'Rectangular', rectH: 'Rectangular hueca', circ: 'Circular maciza', circH: 'Circular hueca', compRect: 'Compuesta rectangular', compCirc: 'Compuesta circular' };
function eSegSummary(s) {
  const t = eGetSecType(s), v = !!s.variable && !t.startsWith('comp');
  const n = x => fmtX(aDimFromSI(+x || 0)), to = (a, b) => v && b !== undefined && b !== a ? `${n(a)} → ${n(b)}` : n(a);
  let g;
  if (t === 'rect') g = v ? `${n(s.b)} × ${n(s.h)} → ${n(s.b2 ?? s.b)} × ${n(s.h2 ?? s.h)}` : `${n(s.b)} × ${n(s.h)}`;
  else if (t === 'rectH') g = (v ? `${n(s.b)} × ${n(s.h)} → ${n(s.b2 ?? s.b)} × ${n(s.h2 ?? s.h)}` : `${n(s.b)} × ${n(s.h)}`) + ` · t ${to(s.t || 0.005, s.t2)}`;
  else if (t === 'circ') g = `Ø ${to(s.d, s.d2)}`;
  else if (t === 'circH') g = `Ø ${to(s.d, s.d2)} / ${to(s.di || 0, s.di2)}`;
  else if (t === 'compRect') g = `${n(s.b)} × ${n(s.h)} / ${n(s.bI || s.b * 0.6)} × ${n(s.hI || s.h * 0.6)}`;
  else g = `Ø ${n(s.d)} / ${n(s.di || 0)}`;
  const E = t.startsWith('comp') ? `E ${fmtX(aEfromSI(s.E))} / ${fmtX(aEfromSI(s.E2 || s.E))} ${aELbl()}` : `E ${fmtX(aEfromSI(s.E))} ${aELbl()}`;
  return { name: E_SEC_NAME[t] + (v ? ' variable' : ''), det: `${g} ${aUnitDim} · ${E}`, at: `${fmtX(aLfromSI(s.xa))} → ${fmtX(aLfromSI(s.xb))} ${aUnitLen}` };
}
function eRenderSegs() {
  const cont = document.getElementById('eCSeg');
  if (!cont) return;
  cont.innerHTML = eSegs.map((s, i) => {
    const cur = eGetSecType(s), comp = cur.startsWith('comp'), v = !!s.variable && !comp;
    const chips = E_SEC_TYPES.map(([id, txt]) => `<button type="button" class="chip${cur === id ? ' on' : ''}" aria-pressed="${cur === id}" title="${E_SEC_NAME[id]}" onclick="${cur === id ? '' : `eSetSecType(${s.id},'${id}')`}">${txt}</button>`).join('') +
      `<button type="button" class="chip chip-tog${v ? ' on' : ''}" aria-pressed="${v}" onclick="eToggleVariable(${s.id})"${comp ? ' disabled title="La sección compuesta es constante"' : ' title="Dimensiones que cambian linealmente a lo largo del segmento"'}>Variable</button>`;
    const dimIn = (field, sym, val) => fRiF(sym, `<input type="number" inputmode="decimal" value="${+aDimFromSI(+val || 0).toFixed(4)}" step="any" min="0" aria-label="${sym.replace(/<[^>]+>/g, '')} del segmento ${i + 1}" onchange="eSetSeg(${s.id},'${field}',this.value);eRenderSegs()">`, aUnitDim);
    let dims = '';
    if (cur === 'rect') dims = v ? dimIn('b', 'b<sub>i</sub>', s.b) + dimIn('h', 'h<sub>i</sub>', s.h) + dimIn('b2', 'b<sub>f</sub>', s.b2 ?? s.b) + dimIn('h2', 'h<sub>f</sub>', s.h2 ?? s.h)
                                  : dimIn('b', 'b', s.b) + dimIn('h', 'h', s.h);
    else if (cur === 'rectH') dims = v ? dimIn('b', 'B<sub>i</sub>', s.b) + dimIn('h', 'H<sub>i</sub>', s.h) + dimIn('t', 't<sub>i</sub>', s.t || 0.005) + dimIn('b2', 'B<sub>f</sub>', s.b2 ?? s.b) + dimIn('h2', 'H<sub>f</sub>', s.h2 ?? s.h) + dimIn('t2', 't<sub>f</sub>', s.t2 ?? s.t ?? 0.005)
                                       : dimIn('b', 'B', s.b) + dimIn('h', 'H', s.h) + dimIn('t', 't', s.t || 0.005);
    else if (cur === 'circ') dims = v ? dimIn('d', 'd<sub>i</sub>', s.d) + dimIn('d2', 'd<sub>f</sub>', s.d2 ?? s.d) : dimIn('d', 'd', s.d);
    else if (cur === 'circH') dims = v ? dimIn('d', 'D<sub>i</sub>', s.d) + dimIn('d2', 'D<sub>f</sub>', s.d2 ?? s.d) + dimIn('di', 'd<sub>i</sub>', s.di || 0) + dimIn('di2', 'd<sub>f</sub>', s.di2 ?? s.di ?? 0)
                                       : dimIn('d', 'D', s.d) + dimIn('di', 'd', s.di || 0);
    else if (cur === 'compRect') dims = dimIn('b', 'B', s.b) + dimIn('h', 'H', s.h) + dimIn('bI', 'b<sub>int</sub>', s.bI || s.b * 0.6) + dimIn('hI', 'h<sub>int</sub>', s.hI || s.h * 0.6);
    else dims = dimIn('d', 'D', s.d) + dimIn('di', 'd<sub>int</sub>', s.di || 0);
    const eIn = (field, sym, val) => fRiF(sym, fRiTxt(+(+aEfromSI(val)).toPrecision(6), `eSetSeg(${s.id},'${field}',parseSci(this.value));eRenderSegs()`, `aria-label="${sym.replace(/<[^>]+>/g, '')} del segmento ${i + 1}"`), aELbl());
    const es = comp ? eIn('E', 'E<sub>ext</sub>', s.E) + eIn('E2', 'E<sub>int</sub>', s.E2 || s.E) : eIn('E', 'E', s.E);
    // área, solo de lectura (en la unidad de las secciones, al cuadrado)
    const aTxt = x => fmtSI(eGetAAtXm(s, x) / Math.pow(aDimToSI(1), 2));
    const aRow = fRiF('A', `<input type="text" value="${v ? aTxt(s.xa) + ' → ' + aTxt(s.xb) : aTxt(s.xa)}" disabled aria-label="Área del segmento ${i + 1}">`, aUnitDim + '²', comp ? 'Área total (los dos materiales)' : '');
    const xf = fRiF('x<sub>f</sub>', `<input type="number" inputmode="decimal" value="${+aLfromSI(s.xb).toFixed(4)}" step="any" aria-label="x final del segmento ${i + 1}" onchange="eSetSegBoundary(${s.id},this.value)">`, aUnitLen);
    const sm = eSegSummary(s);
    return `<div class="ri ri-seg">
      <div class="ri-h"><span class="ri-tag">S${i + 1}</span><span class="ri-name">${sm.name}<span class="ri-sub">${escHtml(sm.det)}<span class="ri-at">${escHtml(sm.at)}</span></span></span>
        ${eSegs.length > 1 ? `<button class="del" type="button" onclick="eDelSeg(${s.id})" aria-label="Quitar el segmento ${i + 1}">&#x2715;</button>` : '<span></span>'}</div>
      <div class="ri-chips">${chips}</div>
      ${xf}${dims}${es}${aRow}
    </div>`;
  }).join('');
  eRenderUnions();
  eUpdateL();
  eDrawDiagram();
}
// Uniones entre segmentos: Rígida / Holgura Δ / Resorte k (en su propia sección)
function eRenderUnions() {
  const sec = document.getElementById('eUniSec'), box = document.getElementById('eCUni');
  if (!sec || !box) return;
  sec.hidden = eSegs.length < 2; sec.style.display = eSegs.length < 2 ? 'none' : '';   // .sec pone display: hidden solo no alcanza
  box.innerHTML = eSegs.slice(0, -1).map((s, i) => {
    const typ = eIfTypeAt(i);
    const chip = (t, txt) => `<button type="button" class="chip${typ === t ? ' on' : ''}" aria-pressed="${typ === t}" onclick="${typ === t ? '' : `eSetIfType(${i},'${t}')`}">${txt}</button>`;
    const name = typ === 'gap' ? 'Unión con holgura' : typ === 'spr' ? 'Unión con resorte' : 'Unión rígida';
    let sub = '', field = '';
    if (typ === 'gap') {
      sub = `Δ = ${fmtSI(aLfromSI(eGaps[i] || 0))} ${aUnitLen}`;
      field = fRiF('Δ', `<input type="number" inputmode="decimal" value="${+aLfromSI(eGaps[i] || 0).toFixed(6)}" step="any" min="0" aria-label="Holgura de la unión S${i + 1}–S${i + 2}" onchange="eSetGap(${i},this.value);eRenderUnions();eUpdateEstado()">`, aUnitLen);
    } else if (typ === 'spr') {
      const k = eSprings[i] > 0 ? +(aFfromSI(eSprings[i]) * aLtoSI(1)).toPrecision(6) : '';
      sub = `k = ${k === '' ? '—' : fmtSI(k)} ${aUnitForce}/${aUnitLen}`;
      field = fRiF('k', fRiTxt(k, `eSetSpring(${i},this.value);eRenderUnions();eUpdateEstado()`, `class="spring" aria-label="Rigidez del resorte de la unión S${i + 1}–S${i + 2}"`), `${aUnitForce}/${aUnitLen}`);
    } else sub = 'u continuo';
    return `<div class="ri ri-uni">
      <div class="ri-h"><span class="ri-tag">S${i + 1}–S${i + 2}</span><span class="ri-name">${name}<span class="ri-sub">${escHtml(sub)}<span class="ri-at">x = ${fmtX(aLfromSI(s.xb))} ${aUnitLen}</span></span></span><span></span></div>
      <div class="ri-chips">${chip('rig', 'Rígida')}${chip('gap', 'Holgura Δ')}${chip('spr', 'Resorte k')}</div>
      ${field}
    </div>`;
  }).join('');
}

// ── BCs ───────────────────────────────────────────────────────
// Extremos A y B en filas con fichas (el selector #eBC queda oculto: archivos y enlaces
// siguen con FF, FC, CF, FS, SF, SC, SS). Libre–libre y libre–resorte no existen (mecanismo).
const E_BC_CODE = { 'emp|emp': 'FF', 'emp|libre': 'FC', 'libre|emp': 'CF', 'emp|res': 'FS', 'res|emp': 'SF', 'res|libre': 'SC', 'res|res': 'SS' };
function eSetEnd(end, kind) {
  const k = eKinds(eIBC());
  const A = end === 'A' ? kind : k.A, B = end === 'B' ? kind : k.B;
  const code = E_BC_CODE[A + '|' + B];
  if (!code) { aShowErr('Esa combinación deja la pieza libre de moverse: un extremo tiene que estar empotrado o con resorte del otro lado.'); setTimeout(() => aShowErr(''), 4000); return; }
  if (code === eIBC()) return;
  aPushUndo();
  document.getElementById('eBC').value = code;
  eRenderBCFields();
}
function eRenderBCFields() {
  const bc = eIBC(), k = eKinds(bc);
  const box = document.getElementById('eEnds');
  if (!box) return;
  const chip = (end, kind, txt, on) => `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" onclick="eSetEnd('${end}','${kind}')">${txt}</button>`;
  const name = kd => kd === 'emp' ? 'Empotrado' : kd === 'res' ? 'Resorte' : 'Libre';
  const sub = kd => kd === 'emp' ? 'u = 0' : kd === 'res' ? 'R = k·u' : 'R = 0';
  const fields = (end, kd) => {
    if (kd === 'res') {
      const v = end === 'A' ? (eKAsi === null ? (eKAsi = _eKdef()) : eKAsi) : (eKBsi === null ? (eKBsi = _eKdef()) : eKBsi);
      return fRiF(`k<sub>${end}</sub>`, fRiTxt(_eKshow(v), `eSetEndK('${end}',parseSci(this.value))`, `class="spring" id="eK${end}" aria-label="Rigidez del resorte en ${end}"`), `${aUnitForce}/${aUnitLen}`);
    }
    if (kd === 'emp') {
      const g = end === 'A' ? eGapA : eGapB;
      return fRiF(`Δ<sub>${end}</sub>`, `<input type="number" inputmode="decimal" id="eGap${end}Input" value="${+aLfromSI(g).toFixed(6)}" step="any" min="0" onchange="aTrackEdit();eGap${end}=aLtoSI(Math.max(0,parseFloat(this.value)||0));eDrawDiagram();eUpdateEstado()" aria-label="Holgura entre el extremo ${end} y el muro">`, aUnitLen, 'Holgura entre el extremo y el muro (0 = apoyado)');
    }
    return '';
  };
  const row = (end, x, kd) => `<div class="ri">
      <div class="ri-h"><span class="ri-tag">${end}</span><span class="ri-name">${name(kd)}<span class="ri-sub">${sub(kd)}<span class="ri-at">${x}</span></span></span><span></span></div>
      <div class="ri-chips">${chip(end, 'emp', 'Empotrado', kd === 'emp')}${chip(end, 'libre', 'Libre', kd === 'libre')}${chip(end, 'res', 'Resorte', kd === 'res')}</div>
      ${fields(end, kd)}
    </div>`;
  box.innerHTML = row('A', 'x = 0', k.A) + row('B', 'x = L', k.B);
  eUpdateEstado();
  eDrawDiagram();
}
// Cartel de estado: una ecuación (ΣF = 0); incógnitas = reacciones de los extremos
// empotrados o con resorte. Las holguras hacen el problema no lineal (contacto).
function eUpdateEstado() {
  const el = document.getElementById('eEstado');
  if (!el) return;
  const k = eKinds(eIBC());
  const n = (k.A !== 'libre' ? 1 : 0) + (k.B !== 'libre' ? 1 : 0), deg = n - 1;
  const nS = (k.A === 'res' ? 1 : 0) + (k.B === 'res' ? 1 : 0) + eSegs.slice(0, -1).filter((_, i) => eIfTypeAt(i) === 'spr').length;
  const nG = (k.A === 'emp' && eGapA > 0 ? 1 : 0) + (k.B === 'emp' && eGapB > 0 ? 1 : 0) + eSegs.slice(0, -1).filter((_, i) => eIfTypeAt(i) === 'gap' && (eGaps[i] || 0) > 1e-15).length;
  const parts = [deg ? `Hiperestática (grado ${deg})` : 'Isostática'];
  if (k.A === 'emp' && k.B === 'emp') parts.push('empotrada en A y B');
  if (nS) parts.push(nS === 1 ? '1 resorte' : `${nS} resortes`);
  if (nG) parts.push(nG === 1 ? '1 holgura' : `${nG} holguras`);
  if (eLoads.some(l => l.tipo === 'temp')) parts.push('con temperatura');
  const cls = eLoads.length ? 'ok' : 'warn';
  if (!eLoads.length) parts.push('sin cargas');
  const ico = cls === 'ok' ? '<path d="M20 6 9 17l-5-5"/>' : '<path d="M12 8v5"/><path d="M12 16.5v.5"/><circle cx="12" cy="12" r="9.5"/>';
  el.className = 'estado ' + cls;
  el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${ico}</svg><span>${parts.join(' · ')}</span>`;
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

const E_LOAD_INFO = { pun: { tag: 'P', name: 'Puntual' }, dis: { tag: 'f', name: 'Distribuida' }, tri: { tag: 'f', name: 'Triangular' }, temp: { tag: 'ΔT', name: 'Temperatura' } };
function eLoadSummary(l) {
  const t = l.tipo || 'pun', q = `${aUnitForce}/${aUnitLen}`, lf = v => fmtX(aLfromSI(+v || 0));
  const at = t === 'pun' ? `x = ${lf(l.x)} ${aUnitLen}` : `${lf(l.xa)} → ${lf(l.xb != null ? l.xb : eGetL())} ${aUnitLen}`;
  const det = t === 'pun' ? `${fmtSI(+l.val || 0)} ${aUnitForce}` : t === 'dis' ? `${fmtSI(+l.val || 0)} ${q}` : t === 'tri' ? `${fmtSI(+l.va || 0)} → ${fmtSI(+l.vb || 0)} ${q}` : `${(+l.DT || 0) > 0 ? '+' : ''}${fmtSI(+l.DT || 0)} °C`;
  return { det, at };
}
function eUpdateLoadSummary(l) {
  const el = document.getElementById('eLsum' + l.id); if (!el) return;
  const { det, at } = eLoadSummary(l);
  el.innerHTML = `${escHtml(det)}<span class="ri-at">${escHtml(at)}</span>`;
}
function eRenderLoads() {
  eDrawDiagram();
  const hint = document.getElementById('eHLoad');
  if (hint) hint.style.display = eLoads.length ? 'none' : 'block';
  const cont = document.getElementById('eCLoad'); if (!cont) return;
  const q = `${aUnitForce}/${aUnitLen}`;
  cont.innerHTML = eLoads.map(l => {
    const t = l.tipo || 'pun', info = E_LOAD_INFO[t] || E_LOAD_INFO.pun;
    const xF = (field, sym, v) => fRiF(sym, `<input type="number" inputmode="decimal" value="${+aLfromSI(v || 0).toFixed(6)}" step="any" onchange="eSetLoad(${l.id},'${field}',this.value);eUpdateLoadSummary(eLoads.find(q=>q.id===${l.id}))">`, aUnitLen);
    const vF = (field, sym, unit) => fRiF(sym, fRiTxt(l[field] != null ? l[field] : 0, `eSetLoad(${l.id},'${field}',this.value);eUpdateLoadSummary(eLoads.find(q=>q.id===${l.id}))`), unit);
    let body;
    if (t === 'pun') body = xF('x', 'x', l.x) + vF('val', 'P', aUnitForce + ' (+x)') + `<div class="ejoint-note" id="eJN${l.id}" style="display:none"></div>`;
    else if (t === 'dis') body = xF('xa', 'x<sub>i</sub>', l.xa) + xF('xb', 'x<sub>f</sub>', l.xb != null ? l.xb : eGetL()) + vF('val', 'f', q + ' (+x)');
    else if (t === 'tri') body = xF('xa', 'x<sub>i</sub>', l.xa) + xF('xb', 'x<sub>f</sub>', l.xb != null ? l.xb : eGetL()) + vF('va', 'f<sub>i</sub>', q) + vF('vb', 'f<sub>f</sub>', q);
    else {
      const au = l.alphaUnit === 'si', av = au ? +(l.alpha || 12e-6).toPrecision(6) : +((l.alpha || 12e-6) * 1e6).toPrecision(6);
      body = xF('xa', 'x<sub>i</sub>', l.xa) + xF('xb', 'x<sub>f</sub>', l.xb != null ? l.xb : eGetL()) +
        fRiF('ΔT', `<input type="number" inputmode="decimal" value="${l.DT ?? 20}" step="any" onchange="eSetLoad(${l.id},'DT',this.value);eUpdateLoadSummary(eLoads.find(q=>q.id===${l.id}))" class="${(+l.DT || 0) >= 0 ? 'hot' : 'cold'}">`, '°C') +
        fRiF('α', fRiTxt(av, `eSetLoad(${l.id},'alpha',this.value)`), au ? '1/°C' : '10⁻⁶/°C') +
        `<div class="ri-chips"><button type="button" class="chip${!au ? ' on' : ''}" onclick="eLoads.find(q=>q.id===${l.id}).alphaUnit='micro';eRenderLoads()">α en 10⁻⁶/°C</button><button type="button" class="chip${au ? ' on' : ''}" onclick="eLoads.find(q=>q.id===${l.id}).alphaUnit='si';eRenderLoads()">α en 1/°C</button></div>
         <p class="ri-note">ΔT > 0 calienta. Si los apoyos impiden la dilatación libre aparece N = −EA·α·ΔT.</p>`;
    }
    const { det, at } = eLoadSummary(l);
    return `<div class="ri ri-load ri-${t}">
      <div class="ri-h"><span class="ri-tag">${info.tag}</span><span class="ri-name">${info.name}<span class="ri-sub" id="eLsum${l.id}">${escHtml(det)}<span class="ri-at">${escHtml(at)}</span></span></span>
        <button class="del" type="button" onclick="eDelLoad(${l.id})" aria-label="Quitar carga ${info.name}">&#x2715;</button></div>
      ${body}
    </div>`;
  }).join('');
  eUpdateJointNotes();
  eUpdateEstado();
}

function aSolveUI() {
  aSolve();
  const ok = !(document.getElementById('aErrBox').textContent || '').trim() && (aCurSub === 'ejes' ? eLastSolveData : bLastSolveData);
  if (ok && isMobileW()) mobTab('a', 'res');
  updateMobBar('a');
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
// opts.headless: resuelve sin tocar la pantalla ni eLastSolveData y devuelve los resultados (o null con el
// mensaje en eHeadlessErr); opts.n: elementos por segmento (estudio de convergencia y malla fina).
let eHeadlessErr = '';
function eSolve(opts) {
  const H = !!(opts && opts.headless);
  const _err = m => { if (H) eHeadlessErr = m; else aShowErr(m); };
  eHeadlessErr = '';
  if (!H) aShowErr('');
  if (!eSegs.length) { _err('Agregá al menos un segmento.'); return; }
  if (eSegs.some(s => !(+s.xb - +s.xa > 0))) { _err('Hay un segmento de longitud nula: revisá sus extremos.'); return; }
  { const vErr = eValidate(); if (vErr) { _err(vErr); return; } }
  const bc = eIBC();
  const L = eGetL(), nPer = (opts && opts.n) || eGetN();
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
    _err('Hay un segmento con rigidez EA inválida. Revisá el módulo E y las dimensiones de la sección.');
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
  if (!hasFixedA && !hasFixedB) { _err('Estructura inestable (sin apoyos).'); return; }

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
    if (!uc) { _err('Estructura inestable (sistema singular). Revisá los apoyos y que las rigideces de los resortes sean mayores que 0.'); return; }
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
  if (iter >= 30) { _err('No se pudo determinar qué holguras se cierran (el cálculo de contacto no converge). Revisá las holguras.'); return; }
  {
    const open = [];
    gapEntries.forEach((g, gi) => { if (!closedG.has(gi)) open.push({ a: dofL(g.k), b: dofR(g.k), name: 'holgura ' + (gi + 1) }); });
    if (endA && !closedA) open.push({ a: endA.dof, b: -1, name: 'holgura del extremo A' });
    if (endB && !closedB) open.push({ a: endB.dof, b: -1, name: 'holgura del extremo B' });
    const loose = open.find(w => kW * Math.abs(u_exp[w.a] - (w.b >= 0 ? u_exp[w.b] : 0)) > 1e-6 * fRef);
    if (loose) {
      _err(`Estructura inestable: con la ${loose.name} abierta, una parte de la barra queda suelta y las cargas no se equilibran. ` +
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
  const uPts = [], uL = [], uR = [];   // uL/uR: u en los extremos de cada elemento (vista de malla)
  for (let e = 0; e < nEl; e++) {
    const ua = u_exp[dofR(e)], ub = u_exp[dofL(e+1)], le_ = lee[e];
    uL.push(ua); uR.push(ub);
    if (e === 0 || dofR(e) !== dofL(e)) uPts.push({ x: X[e], y: ua });
    const gL = (NL[e] + N_thermal[e]) / EAe[e], gR = (NR[e] + N_thermal[e]) / EAe[e];   // u' en los extremos
    if (gL * gR < 0) {
      const xi = le_ * gL / (gL - gR);
      uPts.push({ x: X[e] + xi, y: ua + gL*xi - (gL - gR)*xi*xi/(2*le_) });
    }
    uPts.push({ x: X[e+1], y: ub });
  }
  // Ruido de redondeo (p. ej. barra biempotrada con ΔT: u = 0 exacto) → 0; escala = |ε| máx · L
  { const uTol = 1e-9 * Math.max(...eps.map(Math.abs), 0) * L;
    uPts.forEach(p => { if (Math.abs(p.y) < uTol) p.y = 0; });
    for (let j = 0; j < u.length; j++) if (Math.abs(u[j]) < uTol) u[j] = 0;
    [uL, uR].forEach(a => { for (let j = 0; j < a.length; j++) if (Math.abs(a[j]) < uTol) a[j] = 0; }); }
  ends.uPts = uPts; ends.uL = uL; ends.uR = uR;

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

  const _data = { u, N, sig, eps, le, nEl, L, EAe, Ae_arr, X, xN: X, springInfo, ends, reacA, reacB, contactInfo, bc };
  if (H) return _data;
  eLastSolveData = _data;
  try { aSolvedSnap.ejes = JSON.stringify(aGetProjectData()); } catch (e) { aSolvedSnap.ejes = null; }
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

  const Xn  = X || Array.from({length:nEl+1},(_,i)=>i*le);
  const xs  = Xn.map(x => +x.toFixed(5));
  const xsE = Array.from({length:nEl}, (_,i) => +((Xn[i]+Xn[i+1])/2).toFixed(5));

  // Unidades en los títulos de los gráficos (antes quedaban fijos en "kN" y "MPa")
  const elN = document.getElementById('elN');     if (elN)   elN.textContent   = aUnitForce;
  const elS = document.getElementById('elSig');   if (elS)   elS.textContent   = aStressLbl();

  if (ends && ends.uPts) eMkChart('ecU', ends.uPts.map(p => +p.x.toFixed(6)), ends.uPts.map(p => p.y*1e3), TH.c('purple'), 'mm', true, false, 5);
  else                   eMkChart('ecU', xs, u.map(v=>v*1e3), TH.c('purple'), 'mm', true, false, 5);
  if (ends) {
    // N, σ y ε como tramos rectos entre los extremos de cada elemento (con los saltos reales)
    const xs2 = []; Xn.slice(0, nEl).forEach((x, e) => xs2.push(+x.toFixed(6), +Xn[e+1].toFixed(6)));
    const pair = (a, b, f) => { const o = []; a.forEach((v, e) => o.push(f(v), f(b[e]))); return o; };
    eMkChart('ecN',   xs2, pair(ends.NL, ends.NR, v=>aFfromSI(v)),     TH.c('blue'), aUnitForce,  true, false, 3);
    eMkChart('ecSig', xs2, pair(ends.sL, ends.sR, v=>aStressFromSI(v)), TH.c('red'), aStressLbl(), true, false, 3);
    eMkChart('ecEps', xs2, pair(ends.eL, ends.eR, v=>v*1e6),           TH.c('teal'), 'µε',        true, false, 2);
  } else {
    eMkChart('ecN',   xsE, N.map(v=>aFfromSI(v)),        TH.c('blue'), aUnitForce,  true,  true,  3);
    eMkChart('ecSig', xsE, sig.map(v=>aStressFromSI(v)), TH.c('red'), aStressLbl(), true,  true,  3);
    eMkChart('ecEps', xsE, eps.map(v=>v*1e6),            TH.c('teal'), 'µε',        true,  true,  2);
  }

  eRenderSummary(eLastSolveData);
  eApplyShow();
  if (ends) { let iS = 0, sM = -1; for (let e = 0; e < nEl; e++) { const v = Math.max(Math.abs(ends.sL[e]), Math.abs(ends.sR[e])); if (v > sM * (1 + 1e-9)) { sM = v; iS = e; } }
    E_MALLA.afterSolve(iS); }   // discretización (malla.js): elemento del |σ| máx
  setTimeout(() => { eDrawDiagram(); if (LECT.a) { LECT.a.x = eLectX0(); eReadX = null; lectRender('a'); } }, 60);
}

// ── RESUMEN Y TABLA "MÁXIMOS Y VERIFICACIÓN" (Ejes) ───────────
// R positivo = hacia +x. El equilibrio ΣF = cargas + R_A + R_B se arma aparte con las
// cargas tal como se ingresaron (la temperatura no aporta fuerza externa).
function eRenderSummary(d) {
  const { L, nEl, X, ends, reacA, reacB, springInfo, contactInfo, bc } = d;
  const FU = aUnitForce, SU = aStressLbl(), Lu = aUnitLen;
  const kd = eKinds(bc || eIBC());
  const xs = x => `x = ${fmtX(aLfromSI(x))} ${Lu}`;
  const segN = x => { const i = eSegs.findIndex(q => x >= q.xa - 1e-12 && x <= q.xb + 1e-12); return 'S' + ((i < 0 ? eSegs.length - 1 : i) + 1); };
  const dir = v => v > 0 ? 'hacia +x' : v < 0 ? 'hacia −x' : '';
  const tiles = [], rows = [];
  const Rsc = Math.max(Math.abs(reacA || 0), Math.abs(reacB || 0));
  [['A', reacA, 0, kd.A], ['B', reacB, L, kd.B]].forEach(([n, R, x, k]) => {
    if (k === 'libre' || R === null || R === undefined) return;
    if (Math.abs(R) <= Rsc * 1e-6) R = 0;                       // tope que no toca: 0 exacto
    tiles.push({ l: `R<sub>${n}</sub>`, v: fmtSI(aFfromSI(Math.abs(R))), u: FU, n: (k === 'res' ? 'resorte · ' : '') + dir(R) });
    rows.push([`R<sub>${n}</sub>`, `${fmtSI(aFfromSI(Math.abs(R)))} ${FU}`, [xs(x), dir(R) || (R === 0 ? 'no toca el muro' : ''), k === 'res' ? 'resorte' : ''].filter(Boolean).join(' · ')]);
  });
  // σ y N por extremo de elemento; si el máximo se mantiene en un tramo, se informa el tramo
  const xsA = r => fmtXAt(r, x => fmtX(aLfromSI(x)), Lu);
  const xE = [], sP = [], sM = [], NE = [];
  for (let e = 0; e < nEl; e++) {
    xE.push(X[e], X[e + 1]);
    sP.push(Math.max(0, ends.sL[e]), Math.max(0, ends.sR[e]));
    sM.push(Math.min(0, ends.sL[e]), Math.min(0, ends.sR[e]));
    NE.push(ends.NL[e], ends.NR[e]);
  }
  const rP = absMaxAt(sP, xE), rC = absMaxAt(sM, xE), rN = absMaxAt(NE, xE);
  const sT = rP.m, sC = -rC.m, Nm = rN.m, sN = Math.sign(NE[rN.i]);
  let xT = rP.x0, xC = rC.x0;
  // segmento(s) del tramo, por el centro de los elementos (en una unión la x sola es ambigua)
  const segR = r => {
    const c = e => (X[e] + X[e + 1]) / 2;
    const eA = (r.i1 > r.i && r.i % 2 === 1) ? (r.i + 1) >> 1 : r.i >> 1;   // un extremo que solo toca el vecino no cuenta
    const eB = (r.i1 > r.i && r.i1 % 2 === 0) ? (r.i1 - 1) >> 1 : r.i1 >> 1;
    const a = segN(c(eA)), b = segN(c(eB)); return a === b ? a : a + '–' + b;
  };
  { const sm = Math.max(Math.abs(sT), Math.abs(sC)); if (!(sT > sm * 1e-6)) xT = null; if (!(-sC > sm * 1e-6)) xC = null; }   // ruido numérico ≈ 0
  if (xT !== null) tiles.push({ l: 'σ máx', v: fmtSI(aStressFromSI(sT)), u: SU, n: 'tracción · ' + xsA(rP), hl: Math.abs(sT) >= Math.abs(sC) });
  if (xC !== null) tiles.push({ l: 'σ mín', v: fmtSI(aStressFromSI(sC)), u: SU, n: 'compresión · ' + segR(rC), hl: Math.abs(sC) > Math.abs(sT) });
  rows.push(['|N|<sub>máx</sub>', `${fmtSI(aFfromSI(Nm))} ${FU}`, xsA(rN) + ' · ' + (sN >= 0 ? 'tracción' : 'compresión')]);
  if (xT !== null) rows.push(['σ<sub>máx</sub> tracción', `${fmtSI(aStressFromSI(sT))} ${SU}`, xsA(rP) + ' · ' + segR(rP)]);
  if (xC !== null) rows.push(['σ<sub>máx</sub> compresión', `${fmtSI(aStressFromSI(Math.abs(sC)))} ${SU}`, xsA(rC) + ' · ' + segR(rC)]);
  // u
  const up = ends.uPts || [];
  const iu = up.length ? absMaxAt(up.map(p => p.y), up.map(p => p.x)).i : 0;
  const umm = up.length ? up[iu].y * 1e3 : 0;
  if (!(springInfo && springInfo.length)) tiles.push({ l: '|u| máx', v: fmtSI(Math.abs(umm)), u: 'mm', n: up.length ? xs(up[iu].x) : '' });
  rows.push(['|u|<sub>máx</sub>', `${fmtSI(Math.abs(umm))} mm`, (up.length ? xs(up[iu].x) : '') + (umm > 0 ? ' · hacia +x' : umm < 0 ? ' · hacia −x' : '')]);
  // x₀ (N = 0 dentro de un tramo)
  const x0s = [];
  for (let e = 0; e < nEl; e++) if (ends.NL[e] * ends.NR[e] < 0) x0s.push(X[e] + (X[e + 1] - X[e]) * ends.NL[e] / (ends.NL[e] - ends.NR[e]));
  if (x0s.length) rows.push(['x<sub>0</sub>', x0s.map(x => fmtX(aLfromSI(x))).join(' · ') + ' ' + Lu, 'N = 0: ahí u tiene un extremo']);
  // resortes y holguras
  (springInfo || []).forEach((r, i) => {
    const dmm = r.delta * 1e3, st = Math.abs(r.delta) < 1e-15 ? 'sin carga' : r.delta < 0 ? 'se acorta' : 'se alarga';
    if (i === 0) tiles.push({ l: 'Δ resorte', v: fmtSI(Math.abs(dmm)), u: 'mm', n: st });
    rows.push([`Δ resorte ${r.i + 1}`, `${fmtSI(Math.abs(dmm))} mm`, `${xs(r.x)} · ${st} · F = ${fmtSI(aFfromSI(r.F))} ${FU}`]);
  });
  (contactInfo || []).forEach(c => rows.push([c.label, c.state === 'CONTACTO' ? 'se cierra' : 'queda abierta',
    `Δ = ${fmtSI(aLfromSI(c.delta))} ${Lu}`]));
  // equilibrio
  let F = 0, sc = 0;
  eLoads.forEach(l => {
    const t = l.tipo || 'pun', len = (l.xb ?? L) - (l.xa || 0);
    let f = 0;
    if (t === 'pun') f = aFtoSI(+l.val || 0);
    else if (t === 'dis') f = aFtoSI(+l.val || 0) / aLtoSI(1) * len;
    else if (t === 'tri') f = aFtoSI(((+l.va || 0) + (+l.vb || 0)) / 2) / aLtoSI(1) * len;
    F += f; sc += Math.abs(f);
  });
  const RA = kd.A === 'libre' ? 0 : (reacA || 0), RB = kd.B === 'libre' ? 0 : (reacB || 0);
  const sum = F + RA + RB; sc += Math.abs(RA) + Math.abs(RB);
  const ok = Math.abs(sum) <= 1e-4 * Math.max(sc, 1e-12);
  const dec = Math.min(8, Math.max(0, 3 - Math.floor(Math.log10(Math.max(aFfromSI(sc), 1e-12)))));
  const eq = [`<span class="${ok ? 'eq-ok' : 'eq-bad'}" title="residuo ${fmtSI(aFfromSI(sum))} ${FU}">ΣF = cargas + R<sub>A</sub> + R<sub>B</sub> = ${fmtSI(ok ? 0 : aFfromSI(sum), 4, ok ? dec : null)} ${FU} ${ok ? '✓' : '⚠'}</span>`];
  if (!sc) eq.push('<span>sin fuerzas externas: N solo por temperatura o holguras</span>');
  document.getElementById('eMrow').innerHTML = tiles.map(t =>
    `<div class="rs${t.hl ? ' hl' : ''}"><span class="rs-l">${t.l}</span><span class="rs-v"><b>${t.v}</b> <span class="rs-u">${t.u}</span></span><span class="rs-n">${t.n || '&nbsp;'}</span></div>`).join('');
  document.getElementById('eTMaxV').innerHTML =
    `<table class="maxv"><tbody>${rows.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td class="num">${b}</td><td>${c}</td></tr>`).join('')}</tbody></table>
     <div class="eqline">${eq.join('')}</div>`;
  const mb = document.getElementById('aMobMax');
  const sm = Math.abs(sT) >= Math.abs(sC) ? sT : sC;
  if (mb) mb.innerHTML = `<span class="rs-l">|σ| máx</span> <b>${fmtSI(aStressFromSI(Math.abs(sm)))}</b> <span class="rs-u">${SU}</span>`;
}
function eLectX0() {
  const d = eLastSolveData; if (!d || !d.ends) return 0;
  let m = 0, x = 0;
  for (let e = 0; e < d.nEl; e++) { if (Math.abs(d.ends.sL[e]) > m * (1 + 1e-9)) { m = Math.abs(d.ends.sL[e]); x = d.X[e]; } if (Math.abs(d.ends.sR[e]) > m * (1 + 1e-9)) { m = Math.abs(d.ends.sR[e]); x = d.X[e + 1]; } }
  return x;
}

// ── DIAGRAMAS A MOSTRAR (Ejes) ────────────────────────────────
const E_SHOW_DEF = { N: true, u: true, sig: true, eps: false };
const E_SHOW_LBL = { N: 'N', u: 'u', sig: 'σ', eps: 'ε' };
const eShow = (() => {
  let o = {};
  try { o = JSON.parse(localStorage.getItem('mm1_eshow') || '{}') || {}; } catch (e) { o = {}; }
  const r = {}; for (const k in E_SHOW_DEF) r[k] = typeof o[k] === 'boolean' ? o[k] : E_SHOW_DEF[k];
  return r;
})();
function eToggleShow(k, on) {
  eShow[k] = !!on;
  try { localStorage.setItem('mm1_eshow', JSON.stringify(eShow)); } catch (e) {}
  eApplyShow();
  if (eLastSolveData && LECT.a && LECT.a.x !== null) lectSet('a', LECT.a.x, null, true);
}
function eApplyShow() {
  document.querySelectorAll('#eCharts .cc[data-k]').forEach(el => el.classList.toggle('off', !eShow[el.dataset.k]));
  if (eLastSolveData) requestAnimationFrame(() => eDrawDiagram());
  const bar = document.getElementById('eShow');
  if (!bar) return;
  bar.innerHTML = '<span class="mostrar-l">Mostrar</span>' + Object.keys(E_SHOW_DEF)
    .map(k => `<label><input type="checkbox"${eShow[k] ? ' checked' : ''} onchange="eToggleShow('${k}',this.checked)"><span class="sym">${E_SHOW_LBL[k]}</span></label>`).join('');
}

// ── LECTURA EN x (Ejes) ──────────────────────────────────────
lectInit('a', {
  host: 'eLect',
  L: () => (eLastSolveData && eLastSolveData.L) || eGetL(),
  fmtX: x => fmtX(aLfromSI(x)), unitX: () => aUnitLen,
  series: () => [['N', 'ecN', 'blue', () => aUnitForce], ['u', 'ecU', 'purple', () => 'mm'], ['sig', 'ecSig', 'red', () => aStressLbl()], ['eps', 'ecEps', 'teal', () => 'µε']]
    .filter(([k]) => eShow[k]).map(([k, id, c, u]) => ({ id, sym: E_SHOW_LBL[k], unit: u(), col: TH.c(c) })),
  extra: x => { const s = eSegs.find(q => x >= q.xa - 1e-12 && x <= q.xb + 1e-12) || eSegs[eSegs.length - 1]; return s ? [{ sym: 'A', val: fmtSI(eGetAAtXm(s, x) * 1e4), unit: 'cm²' }] : []; },
  where: x => { const i = eSegs.findIndex(q => x >= q.xa - 1e-12 && x <= q.xb + 1e-12); return 'S' + ((i < 0 ? eSegs.length - 1 : i) + 1); },
  notable: () => {
    const L = (eLastSolveData && eLastSolveData.L) || eGetL(), out = [{ x: 0, t: 'A' }, { x: L, t: 'B' }];
    eSegs.slice(0, -1).forEach((s, i) => out.push({ x: +s.xb, t: 'unión ' + (i + 1) }));
    eLoads.forEach(l => { if ((l.tipo || 'pun') === 'pun') out.push({ x: +l.x, t: 'P' }); else { out.push({ x: +l.xa || 0, t: 'inicio de carga' }); out.push({ x: l.xb != null ? +l.xb : L, t: 'fin de carga' }); } });
    const d = eLastSolveData;
    if (d && d.ends) {
      for (let e = 0; e < d.nEl; e++) if (d.ends.NL[e] * d.ends.NR[e] < 0) out.push({ x: d.X[e] + (d.X[e + 1] - d.X[e]) * d.ends.NL[e] / (d.ends.NL[e] - d.ends.NR[e]), t: 'N = 0' });
      out.push({ x: eLectX0(), t: '|σ| máx' });
    }
    return out;
  },
  onX: (x, srcId) => {
    if (!eLastSolveData) return;
    eReadX = x;
    Object.keys(eCharts).forEach(id => { const ch = eCharts[id]; if (ch && ch._args) eMkChart(...ch._args); });
    eDrawDiagram();
    const Xs = eLastSolveData.X; let e = 0;
    if (Xs) while (e < eLastSolveData.N.length - 1 && Xs[e + 1] <= x + 1e-12) e++;
    try { eDrawSectionAt(Math.min(e, eLastSolveData.N.length - 1)); } catch (err) { console.warn(err); }
  },
});

// ── Section viewer (results panel, flexion-quality) ───────────
// Sección en la x de la lectura (o en el centro del elemento), en SVG: la sección a escala y, a su
// derecha, σ(y) con la misma escala vertical. En axial σ es la misma en toda la sección (N/A); en una
// compuesta cada material tiene la misma deformación, así que σ = E·ε: el núcleo y el resto difieren.
let eSecIdx = null;
function eDrawSectionAt(eIdx) {
  const host = document.getElementById('eSecSvg');
  if (!host || !eLastSolveData) return;
  eSecIdx = eIdx;
  try {
  const d = eLastSolveData, { N, sig, eps, X } = d;
  const i = Math.max(0, Math.min(eIdx, N.length - 1));
  const xa = X ? X[i] : i * d.le, xb = X ? X[i + 1] : (i + 1) * d.le, xm = (xa + xb) / 2;
  const x = (typeof eReadX === 'number' && eReadX >= xa - 1e-9 && eReadX <= xb + 1e-9) ? eReadX : xm;
  const seg = eSegs.find(q => xm >= q.xa - 1e-9 && xm <= q.xb + 1e-9) || eSegs[eSegs.length - 1];
  let sE = seg;
  if (seg.variable) {
    const t = (seg.xb - seg.xa) > 1e-12 ? Math.max(0, Math.min(1, (x - seg.xa) / (seg.xb - seg.xa))) : 0;
    const ip = (a, b) => a + (b !== undefined ? b - a : 0) * t;
    sE = { ...seg, d: ip(seg.d, seg.d2), di: ip(seg.di || 0, seg.di2), b: ip(seg.b, seg.b2), h: ip(seg.h, seg.h2), t: ip(seg.t || 0.005, seg.t2) };
  }
  const st = eGetSecType(sE);
  // N en x (lineal dentro del elemento si hay carga repartida) y σ = N/A en esa x
  const Nx = d.ends ? d.ends.NL[i] + (d.ends.NR[i] - d.ends.NL[i]) * ((xb - xa) > 1e-15 ? (x - xa) / (xb - xa) : 0) : N[i];
  const A = eComputeA(sE);
  const comp = st === 'compRect' || st === 'compCirc';
  const E1 = sE.E || 200e9, E2 = sE.E2 || E1;
  let Ain = 0;
  if (st === 'compRect') Ain = Math.min((sE.bI || 0.03) * (sE.hI || 0.05), A * 0.9);
  if (st === 'compCirc') Ain = Math.min(Math.PI * (sE.di || 0.03) ** 2 / 4, A * 0.9);
  const EA = comp ? E1 * (A - Ain) + E2 * Ain : E1 * A;
  const epsx = Nx / Math.max(EA, 1e-30);
  const sOut = comp ? E1 * epsx : Nx / Math.max(A, 1e-30), sIn = comp ? E2 * epsx : sOut;
  const sMax = Math.max(Math.abs(sOut), Math.abs(sIn), 1e-30);
  const state = Math.abs(Nx) < 1e-9 * Math.max(...N.map(Math.abs), 1) ? 'sin carga' : Nx > 0 ? 'tracción' : 'compresión';

  // ── geometría ──
  const circ = st === 'circ' || st === 'circH' || st === 'compCirc';
  const H_tot = circ ? (sE.d || 0.05) : (sE.h || 0.08), B_tot = circ ? (sE.d || 0.05) : (sE.b || 0.05);
  const W = Math.max(300, host.clientWidth || 600), mob = W < 520;
  const top = 34, bot = 40, Hmax = mob ? 200 : 220;
  const zSmax = Math.min(W * 0.36, 220);
  let sc = Math.min((zSmax - 60) / B_tot, (Hmax - top - bot) / H_tot);
  const secH = H_tot * sc, H = Math.round(Math.max(150, secH + top + bot + 10));
  const yBot = top + 6 + secH, toY = yr => yBot - yr * sc;          // yr desde la fibra inferior
  const zS = Math.max(110, Math.min(zSmax, B_tot * sc + 64)), cx = 30 + (zS - 30 - 20) / 2;
  const f1 = v => (+v).toFixed(1);
  const C = { ink: TH.c('txt'), ink2: TH.c('txt2'), ink3: TH.c('txt3'), beam: TH.c('beam'), cap: TH.c('cylcap'), bg: TH.c('bg2'), red: TH.c('red'), ax: TH.rgba('txt', 0.45) };
  const MONO = 'font-family="Geist Mono, ui-monospace, monospace"';
  const Tx = (x, y, t, o = {}) => `<text x="${f1(x)}" y="${f1(y)}" ${MONO} font-size="${o.size || 11.5}" fill="${o.fill || C.ink3}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}>${t}</text>`;
  const dimS = v => { const t = fmtSI(aDimFromSI(v), 4, 2); return /·10/.test(t) ? t : t.replace(/(,\d*?)0+$/, '$1').replace(/,$/, ''); };
  const DU = aUnitDim;
  const o = [];
  const core = TH.rgba('acc', 0.22);
  let desc = '';
  if (circ) {
    const R = H_tot / 2 * sc, cy = toY(H_tot / 2);
    o.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(R)}" fill="${C.cap}" stroke="${C.beam}" stroke-width="1.6"/>`);
    if (st === 'circH') o.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1((sE.di || 0) / 2 * sc)}" fill="${C.bg}" stroke="${C.beam}" stroke-width="1.2"/>`);
    if (st === 'compCirc') o.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1((sE.di || 0.03) / 2 * sc)}" fill="${core}" stroke="${C.ink2}" stroke-width="1.2" stroke-dasharray="3 3"/>`);
    desc = (st === 'circH' ? 'circular hueca Ø ' + dimS(sE.d || 0.05) + ' / ' + dimS(sE.di || 0) : st === 'compCirc' ? 'compuesta Ø ' + dimS(sE.d || 0.05) + ' · núcleo Ø ' + dimS(sE.di || 0.03) : 'circular Ø ' + dimS(sE.d || 0.05)) + ' ' + DU;
  } else {
    const b = B_tot, h = H_tot, x0 = cx - b * sc / 2, y0 = toY(h);
    o.push(`<rect x="${f1(x0)}" y="${f1(y0)}" width="${f1(b * sc)}" height="${f1(h * sc)}" fill="${C.cap}" stroke="${C.beam}" stroke-width="1.6"/>`);
    if (st === 'rectH') { const t = Math.min(sE.t || 0.005, b / 2 - 1e-4, h / 2 - 1e-4); o.push(`<rect x="${f1(x0 + t * sc)}" y="${f1(y0 + t * sc)}" width="${f1((b - 2 * t) * sc)}" height="${f1((h - 2 * t) * sc)}" fill="${C.bg}" stroke="${C.beam}" stroke-width="1.2"/>`); desc = 'cajón ' + dimS(b) + ' × ' + dimS(h) + ' · e ' + dimS(t) + ' ' + DU; }
    else if (st === 'compRect') { const bi = sE.bI || b * 0.6, hi = sE.hI || h * 0.6; o.push(`<rect x="${f1(cx - bi * sc / 2)}" y="${f1(toY(h / 2 + hi / 2))}" width="${f1(bi * sc)}" height="${f1(hi * sc)}" fill="${core}" stroke="${C.ink2}" stroke-width="1.2" stroke-dasharray="3 3"/>`); desc = 'compuesta ' + dimS(b) + ' × ' + dimS(h) + ' · núcleo ' + dimS(bi) + ' × ' + dimS(hi) + ' ' + DU; }
    else desc = 'rectangular ' + dimS(b) + ' × ' + dimS(h) + ' ' + DU;
  }
  const xL = cx - B_tot * sc / 2;
  o.push(Tx(cx, yBot + 18, dimS(B_tot) + ' ' + DU, { anchor: 'middle' }));
  o.push(`<line x1="${f1(xL - 12)}" y1="${f1(yBot)}" x2="${f1(xL - 12)}" y2="${f1(yBot - secH)}" stroke="${C.ink3}" stroke-width="1"/><line x1="${f1(xL - 16)}" y1="${f1(yBot)}" x2="${f1(xL - 8)}" y2="${f1(yBot)}" stroke="${C.ink3}" stroke-width="1"/><line x1="${f1(xL - 16)}" y1="${f1(yBot - secH)}" x2="${f1(xL - 8)}" y2="${f1(yBot - secH)}" stroke="${C.ink3}" stroke-width="1"/>`);
  o.push(`<text x="${f1(xL - 18)}" y="${f1(yBot - secH / 2)}" ${MONO} font-size="11.5" fill="${C.ink3}" text-anchor="middle" transform="rotate(-90 ${f1(xL - 18)} ${f1(yBot - secH / 2)})">${dimS(H_tot)} ${DU}</text>`);
  // ── σ(y): uniforme (o escalonada en la compuesta), + tracción a la derecha ──
  const gx = zS + Math.min(150, (W - zS) * 0.42), gR = Math.min(170, W - gx - 96);
  const sX = v => gx + v / sMax * gR;
  o.push(`<line x1="${f1(gx)}" y1="${f1(yBot + 8)}" x2="${f1(gx)}" y2="${f1(yBot - secH - 8)}" stroke="${C.ax}" stroke-width="1.2"/>`);
  o.push(Tx(gx, top - 14, 'σ [' + aStressLbl() + ']', { anchor: 'middle', fill: C.red }));
  o.push(Tx(gx - 6, yBot + 30, mob ? '−' : '− compr.', { size: 10.5, anchor: 'end' }) + Tx(gx + 6, yBot + 30, mob ? '+ tracción' : '+ tracc.', { size: 10.5 }));
  const band = (y1, y2, v, op = 0.22) => {
    o.push(`<rect x="${f1(Math.min(gx, sX(v)))}" y="${f1(toY(y2))}" width="${f1(Math.abs(sX(v) - gx))}" height="${f1((y2 - y1) * sc)}" fill="${C.red}" opacity="${op}"/>`);
    o.push(`<line x1="${f1(sX(v))}" y1="${f1(toY(y1))}" x2="${f1(sX(v))}" y2="${f1(toY(y2))}" stroke="${C.red}" stroke-width="2"/>`);
  };
  const fs = v => (v > 0 ? '+' : '') + fmtSI(aStressFromSI(v));
  const lab = (v, y, extra) => { const t = fs(v) + (extra || ''), x = sX(v), right = v >= 0; o.push(Tx(right ? x + 7 : x - 7, y, t, { size: 12, fill: C.ink, anchor: right ? null : 'end' })); };
  if (comp) {
    const hi = circ ? (sE.di || 0.03) : (sE.hI || H_tot * 0.6), yi1 = (H_tot - hi) / 2, yi2 = (H_tot + hi) / 2;
    band(0, yi1, sOut); band(yi2, H_tot, sOut); band(yi1, yi2, sIn, 0.3);
    o.push(`<line x1="${f1(sX(sOut))}" y1="${f1(toY(yi1))}" x2="${f1(sX(sIn))}" y2="${f1(toY(yi1))}" stroke="${C.red}" stroke-width="1" stroke-dasharray="2 2"/><line x1="${f1(sX(sOut))}" y1="${f1(toY(yi2))}" x2="${f1(sX(sIn))}" y2="${f1(toY(yi2))}" stroke="${C.red}" stroke-width="1" stroke-dasharray="2 2"/>`);
    lab(sOut, toY(H_tot) + 12, mob ? '' : ' exterior');
    lab(sIn, toY(H_tot / 2) + 4, mob ? '' : ' núcleo');
  } else {
    band(0, H_tot, sOut);
    lab(sOut, toY(H_tot / 2) + 4);
  }
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Sección ${desc} en x = ${fmtX(aLfromSI(x))} ${aUnitLen}: σ ${fs(sOut)} ${aStressLbl()}${comp ? ', núcleo ' + fs(sIn) : ''}, ${state}" style="display:block">${o.join('')}</svg>`;
  document.getElementById('eSecXBadge').textContent = 'S' + (eSegs.indexOf(seg) + 1) + ' · ' + desc;
  document.getElementById('eSecXTitle').textContent = 'x = ' + fmtX(aLfromSI(x)) + ' ' + aUnitLen;
  const aU = aUnitDim + '²';
  const parts = [`N = <b style="color:var(--blue)">${fmtSI(aFfromSI(Nx))} ${aUnitForce}</b> (${state})`, `A = ${fmtSI(A / (_aDim[aUnitDim] ** 2))} ${aU}`, `ε = ${fmtSI(epsx * 1e6)} µε`,
    comp ? `σ = E·ε: exterior E = ${fmtSI(aEfromSI(E1))}, núcleo E = ${fmtSI(aEfromSI(E2))} ${aELbl()}` : 'σ = N / A, igual en toda la sección'];
  document.getElementById('eSecInfo').innerHTML = parts.map(t => `<span>${t}</span>`).join('');
  } catch (e) { console.warn('eDrawSectionAt error:', e); }
}

const E_CHART_SYM = { ecN: '|N|', ecU: '|u|', ecSig: '|σ|', ecEps: '|ε|' };
function eMkChart(id, xs, ys, color, unit, fill, stepped, dec) {
  const cvs = document.getElementById(id);
  if (!cvs) return;
  if (eCharts[id]) { eCharts[id].destroy(); delete eCharts[id]; }

  const n = ys.length;
  if (!n) return;

  // Rótulos (como en Flexión y Torsión): |máx| con su x, resaltado; extremo de signo
  // contrario; extremos no nulos; optativos en los saltos; en N(x), x₀ donde N = 0.
  const xl = x => fmtX(aLfromSI(+x)) + ' ' + aUnitLen;
  let iMax = 0;
  for (let i = 1; i < n; i++) if (Math.abs(ys[i]) > Math.abs(ys[iMax])) iMax = i;
  const threshold = Math.abs(ys[iMax]) * 1e-3;
  const annotations = {};
  const sym = E_CHART_SYM[id] || '|y|';
  const seenV = [];   // un mismo valor se rotula una sola vez (tramos constantes, extremos)
  const pt = (key, xv, yv, content, hl, up, opt) => {
    if (!/^x0/.test(key)) { if (!hl && seenV.some(v => Math.abs(v - yv) <= Math.abs(ys[iMax]) * 1e-6)) return; seenV.push(yv); }
    annotations[key] = { type: 'point', xValue: xv, yValue: yv, radius: hl ? 4.5 : 3.5, backgroundColor: color, borderColor: TH.c('bg'), borderWidth: 2,
      label: { display: true, content, hl, optional: !!opt, yAdjust: up ? -18 : 18 } };
  };
  if (Math.abs(ys[iMax]) > 0)
    pt('pt' + iMax, xs[iMax], ys[iMax], `${sym} máx = ${fmtSI(Math.abs(ys[iMax]))} ${unit}` + (maxOnRange(xs, ys, iMax) ? '' : ` · x = ${xl(xs[iMax])}`), true, ys[iMax] >= 0);
  let iOpp = -1;
  for (let i = 0; i < n; i++) if (ys[i] * ys[iMax] < 0 && (iOpp < 0 || Math.abs(ys[i]) > Math.abs(ys[iOpp]))) iOpp = i;
  if (iOpp >= 0 && Math.abs(ys[iOpp]) > threshold) pt('pt' + iOpp, xs[iOpp], ys[iOpp], `${fmtSI(ys[iOpp])} ${unit}`, false, ys[iOpp] >= 0);
  [0, n - 1].forEach(i => { if (!annotations['pt' + i] && Math.abs(ys[i]) > threshold) pt('pt' + i, xs[i], ys[i], `${fmtSI(ys[i])} ${unit}`, false, ys[i] >= 0); });
  for (let i = 0; i + 1 < n; i++) {
    if (+xs[i] !== +xs[i + 1] || !(Math.abs(ys[i] - ys[i + 1]) > threshold)) continue;
    [[i, ys[i] >= ys[i + 1]], [i + 1, ys[i + 1] > ys[i]]].forEach(([j, up]) => {
      if (!annotations['pt' + j] && Math.abs(ys[j]) > threshold) pt('pt' + j, xs[j], ys[j], `${fmtSI(ys[j])} ${unit}`, false, up, true);
    });
  }
  if (id === 'ecN') for (let i = 0; i + 1 < n; i++) {
    const p = ys[i], q = ys[i + 1];
    if (+xs[i] === +xs[i + 1] || !(p * q < 0)) continue;
    const x0 = +xs[i] + (+xs[i + 1] - +xs[i]) * p / (p - q);
    pt('x0_' + i, x0, 0, `x₀ = ${xl(x0)}`, false, true);
  }
  // marca de la lectura en x
  if (eReadX !== null) {
    const k = lectNearestIdx(xs, eReadX);
    annotations['selLine'] = { type: 'line', xMin: xs[k], xMax: xs[k], borderColor: color, borderWidth: 1, borderDash: [3, 3] };
    annotations['selPt'] = { type: 'point', xValue: xs[k], yValue: ys[k], radius: 5, backgroundColor: TH.c('txt'), borderColor: color, borderWidth: 2 };
  }

  const hasNeg = ys.some(v => v < -threshold);
  const hasPos = ys.some(v => v >  threshold);
  if (hasNeg && hasPos) {
    annotations['zero'] = {
      type: 'line', yMin: 0, yMax: 0,
      borderColor: TH.rgba('txt',0.08), borderWidth: 1, borderDash: [4, 3]
    };
  }

  // ── nearly-constant y-axis fix ─────────────────────────────────
  const yMin = Math.min(...ys), yMax = Math.max(...ys);
  const yMid = (yMin + yMax) / 2;
  const yAbs = Math.max(Math.abs(yMid), Math.abs(yMax), Math.abs(yMin));
  const relRange = yAbs > 1e-30 ? (yMax - yMin) / yAbs : 0;

  const yConfig = {
    grid: { color: TH.rgba('txt',0.03) },
    ticks: { color: TH.c('txt4'), font: { family: 'Geist Mono', size: 10 }, maxTicksLimit: 5 }
  };
  if (relRange < 0.001 && yAbs > 1e-30) {   // casi constante: desde 0 hasta el valor + 15 % (el ruido no se ve; marcas con coma)
    yConfig.min = Math.min(0, yMin * 1.15);
    yConfig.max = Math.max(0, yMax * 1.15);
  }

  eCharts[id] = new DGChart(cvs, {
    type: 'line',
    data: {
      datasets: [{ data: xs.map((x, i) => ({ x: +x, y: ys[i] })), borderColor: color, backgroundColor: color + '14',
        fill: fill, tension: 0, pointRadius: () => E_MALLA.pointR(id), pointBackgroundColor: TH.c('bg2'), pointBorderColor: color, pointBorderWidth: 1.4,
        pointHoverRadius: 4, pointHitRadius: 12, borderWidth: 1.5,
        stepped: stepped ? 'before' : false }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: { duration: 280 },
      interaction: { mode: 'nearest', intersect: false },
      layout: { padLeft: E_PAD_L, padRight: E_PAD_R },
      onClick: (evt, _items, chartInstance) => {
        const points = chartInstance.getElementsAtEventForMode(evt, 'nearest', { intersect: false }, true);
        if (!points.length || !eLastSolveData) return;
        if (E_MALLA.on) E_MALLA.selectX(+chartInstance.data.datasets[0].data[points[0].index].x, true);   // discretización
        if (LECT.a) { const xi = +chartInstance.data.datasets[0].data[points[0].index].x; setTimeout(() => lectSet('a', xi, id, true), 0); return; }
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
          backgroundColor: TH.c('bg3'),
          borderColor: TH.rgba('txt',0.07),
          borderWidth: 1,
          titleColor: TH.c('txt3'),
          bodyColor: TH.c('txt'),
          titleFont: { family: 'Geist Mono', size: 10 },
          bodyFont:  { family: 'Geist Mono', size: 12 },
          callbacks: {
            title: items => 'x = ' + fmtX(aLfromSI(items[0].parsed.x)) + ' ' + aUnitLen,
            label: c => 'y = ' + fmtSI(c.parsed.y) + ' ' + unit
          }
        }
      },
      scales: {
        x: {
          type: 'linear', min: +xs[0], max: +xs[xs.length-1],
          grid: { color: TH.rgba('txt',0.03) },
          ticks: { color: TH.c('txt4'), font: { family: 'Geist Mono', size: 10 },
            maxTicksLimit: 6, callback: v => fmtX(aLfromSI(+v)) }
        },
        y: yConfig
      }
    }
  });
  eCharts[id]._args = [id, xs, ys, color, unit, fill, stepped, dec];
}

// ── ESQUEMA DE "EJES" (SVG) ───────────────────────────────────
// Tablero "Axial · ejes" del lienzo: tramos como cilindros (sección circular) o prismas
// (rectangular), huecos punteados, núcleo compuesto, uniones (rígida / holgura / resorte)
// dibujadas, extremos (empotrado con holgura, resorte, libre), cargas axiales (puntuales,
// franja para f(x) con flechitas sobre el eje), temperatura, reacciones y cotas.
// Escala x tomada del primer diagrama visible (E_PAD_L / E_PAD_R iguales a los de DGChart).
const E_PAD_L = 60, E_PAD_R = 40;
let eSchemeOverlaps = 0, eReadX = null;
function eSelectedX() {
  if (eReadX !== null && eLastSolveData) return eReadX;
  return null;
}
function eKinds(bc) { return { A: bc[0] === 'F' ? 'emp' : bc[0] === 'S' ? 'res' : 'libre', B: bc[1] === 'F' ? 'emp' : bc[1] === 'S' ? 'res' : 'libre' }; }

function eSchemeSVG(W, selX, span, extra = 0, noMesh = false) {
  const L = eGetL() || 1, compact = W < 600;
  const X0 = span ? span[0] : E_PAD_L, X1 = span ? span[1] : W - E_PAD_R;
  const sx = x => X0 + (X1 - X0) * (+x) / L;
  const C = { ink: TH.c('txt'), ink2: TH.c('txt2'), ink3: TH.c('txt3'), beam: TH.c('beam'), load: TH.c('teal'), spring: TH.c('acc'),
              halo: TH.c('bg2'), acc: TH.c('acc'), bg: TH.c('bg'), cap: TH.c('cylcap'), hot: TH.c('orange'), cold: TH.c('cold') };
  const S = DGSym, r1 = v => Math.round(v * 10) / 10, FS = 12, FU = aUnitForce, QU = aUnitForce + '/' + aUnitLen;
  const v4 = v => fmtSI(v);
  const sg = eSegs.length ? eSegs : [eMkSeg(0, 0, 1)];
  const Rmax = compact ? 18 : 22;
  const big = s => { const st = s.secType || 'circ'; return st.startsWith('rect') || st === 'compRect' ? Math.max(+s.h || 0, s.variable && s.h2 ? +s.h2 : 0) : Math.max(+s.d || 0, s.variable && s.d2 ? +s.d2 : 0); };
  const dmax = Math.max(...sg.map(big)) || 1, k = 2 * Rmax / dmax;
  const half = (s, end) => { const st = s.secType || 'circ', isR = st.startsWith('rect') || st === 'compRect';
    const a = isR ? +s.h || 0 : +s.d || 0, b = s.variable ? (isR ? (s.h2 !== undefined ? +s.h2 : a) : (s.d2 !== undefined ? +s.d2 : a)) : a; return (end ? b : a) / 2 * k; };
  const inner = (s, end) => { const st = s.secType || 'circ';
    if (st === 'circH' || st === 'compCirc') { const a = +s.di || 0, b = s.variable && s.di2 !== undefined ? +s.di2 : a; return (end ? b : a) / 2 * k; }
    if (st === 'compRect') return (+s.hI || 0) / 2 * k;
    if (st === 'rectH') { const t = +s.t || 0; return Math.max(0, half(s, end) - t * k); }
    return 0; };
  const dist = eLoads.filter(l => l.tipo === 'dis' || l.tipo === 'tri');
  const temps = eLoads.filter(l => l.tipo === 'temp' && Math.abs(+l.DT || 0) > 0);
  const top = 6, conv = !compact, hs = compact ? 22 : 26;
  const hasP = eLoads.some(l => (l.tipo || 'pun') === 'pun' && +l.val);
  const yb = top + (conv ? 20 : 4) + (dist.length ? hs + 14 : 0) + Rmax + 18 + (hasP && !dist.length ? 16 : 0);
  const ysb = yb - Rmax - 10;                          // base de la franja de f(x)
  const yTemp = yb + Rmax + 8;
  const res = eLastSolveData, solved = !!(res && Math.abs((res.L || L) - L) < 1e-9);
  const yc = yb + (compact ? 96 : 84) + (temps.length ? 14 : 0) + extra, ys = yc + 24;
  const H = ys + (eSegs.length ? 26 : 4);
  const lab = S.Labeler(W, top, H, C.halo, FS);
  const placeBest = (variants, col, cands, weight, optional) => {
    let best = variants[0], bp = Infinity;
    for (const v of variants) { const p = lab.test(v, cands); if (p < bp) { bp = p; best = v; } if (!p) break; }
    if (optional && bp > 0) return;
    lab.place(best, col, cands, weight);
  };
  const back = [], body = [], front = [], late = [], jobs = [];
  if (conv) {
    const t = 'x desde A · (+) tracción';
    late.push(`<text x="${W - 4}" y="${top + 12}" text-anchor="end" font-size="11" fill="${C.ink3}">${S.esc(t)}</text>`);
    lab.add([W - 4 - t.length * 11 * 0.61 - 2, top, W - 2, top + 16]);
  }
  const bc = eIBC(), kd = eKinds(bc);
  // extremos visuales de cada tramo: las uniones con holgura o resorte separan los tramos
  const gapPx = i => { const t = eIfTypeAt(i); return t === 'spr' && eSprings[i] > 0 ? 13 : t === 'gap' && (eGaps[i] || 0) > 1e-15 ? 4 : 0; };
  // vista como en Torsión: desde −x y de frente; el extremo derecho de un tramo circular es una silueta
  // redondeada (sobresale 0,34·R), así que con holgura o resorte el tramo se corta antes para que se vea la separación
  const isRs = s => { const st = s.secType || 'circ'; return st.startsWith('rect') || st === 'compRect'; };
  const rxEnd = s => isRs(s) ? 0 : 0.34 * half(s, 1), rxIni = s => isRs(s) ? 0 : 0.34 * half(s, 0);
  const xs0 = sg.map((s, i) => sx(s.xa) + (i && gapPx(i - 1) ? gapPx(i - 1) + rxIni(s) : 0)), xs1 = sg.map((s, i) => sx(s.xb) - (i < sg.length - 1 && gapPx(i) ? gapPx(i) + rxEnd(s) : 0));
  // ── f(x): franja arriba del eje, flechitas sobre el eje ──
  let fmax = 0;
  const fOf = l => x => l.tipo === 'dis' ? (+l.val || 0) : (+l.va || 0) + ((+l.vb || 0) - (+l.va || 0)) * (x - (+l.xa || 0)) / (((+l.xb || L) - (+l.xa || 0)) || 1);
  dist.forEach(l => { const f = fOf(l); fmax = Math.max(fmax, Math.abs(f(+l.xa || 0)), Math.abs(f(l.xb != null ? +l.xb : L))); });
  dist.forEach(l => {
    const f = fOf(l), xa = Math.max(0, +l.xa || 0), xb = Math.min(L, l.xb != null ? +l.xb : L);
    if (!(xb > xa) || !fmax) return;
    const kk = hs / fmax, Xa = sx(xa), Xb = sx(xb);
    const pts = []; for (let i = 0; i <= 40; i++) { const x = xa + (xb - xa) * i / 40; pts.push([sx(x), ysb - kk * Math.abs(f(x))]); }
    const poly = [[Xa, ysb], ...pts, [Xb, ysb]].map(p => r1(p[0]) + ',' + r1(p[1])).join(' ');
    back.push(`<polygon points="${poly}" fill="${C.load}" opacity=".10"/>`);
    const nh = Math.floor((Xb - Xa) / 7);
    for (let i = 1; i < nh; i++) { const X = Xa + (Xb - Xa) * i / nh, v = f(xa + (xb - xa) * i / nh); if (Math.abs(v) > 0.02 * fmax) back.push(S.line(X, ysb, X, ysb - kk * Math.abs(v), C.load, 1, 'opacity=".35"')); }
    back.push(`<polyline points="${poly}" fill="none" stroke="${C.load}" stroke-width="1.6" stroke-linejoin="round"/>`);
    lab.add([Xa - 2, ysb - hs - 2, Xb + 2, ysb + 2]);
    const na = Math.max(2, Math.floor((Xb - Xa) / (compact ? 34 : 44)));
    for (let i = 0; i < na; i++) {
      const x = xa + (xb - xa) * (i + 0.5) / na, v = f(x); if (Math.abs(v) < 0.04 * fmax) continue;
      const X = sx(x), d = v > 0 ? 1 : -1;
      front.push(S.arrow(X - d * 7, yb, X + d * 7, yb, C.load, 1.6, 6));
    }
    const ymin = Math.min(...pts.map(p => p[1]));
    const put = (xr, txt) => { const Xr = sx(xr), an = Math.abs(xr - xa) < 1e-12 ? 'start' : Math.abs(xr - xb) < 1e-12 ? 'end' : 'middle', dx = an === 'start' ? 4 : an === 'end' ? -4 : 0;
      jobs.push(() => placeBest([txt], C.load, [[Xr + dx, ymin - 6, an], [Xr + dx, ymin - 20, an]], 500)); };
    if (l.tipo === 'dis') put((xa + xb) / 2, 'f = ' + v4(+l.val || 0) + ' ' + QU);
    else { if (+l.va) put(xa, v4(+l.va) + ' ' + QU); if (+l.vb) put(xb, v4(+l.vb) + ' ' + QU); }
  });
  // ── tramos ──
  const gid = 'ecyl' + Math.random().toString(36).slice(2, 7);
  const gidR = gid + 'r';
  body.push(`<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TH.c('cyl1')}"/><stop offset=".28" stop-color="${TH.c('cyl2')}"/><stop offset=".55" stop-color="${TH.c('cyl3')}"/><stop offset="1" stop-color="${TH.c('cyl4')}"/></linearGradient>` +
    `<linearGradient id="${gidR}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TH.c('cyl2')}"/><stop offset="1" stop-color="${TH.c('cyl3')}"/></linearGradient></defs>`);
  // de derecha a izquierda: lo de la izquierda queda más cerca y tapa (escalón que baja: la silueta del grueso
  // tapa el arranque del fino; escalón que sube o tramo separado: se ve la cara izquierda, con el hueco si hay)
  const ARC = (x, R, side) => `M${r1(x)},${r1(yb - R)} A${r1(0.34 * R)},${r1(R)} 0 0 ${side > 0 ? 1 : 0} ${r1(x)},${r1(yb + R)}`;
  for (let i = sg.length - 1; i >= 0; i--) {
    const s = sg[i], st = s.secType || 'circ', isR = isRs(s);
    const x0 = xs0[i], x1 = xs1[i], Ra = half(s, 0), Rb = half(s, 1);
    const nxt = sg[i + 1], prv = sg[i - 1], sepR = !!nxt && gapPx(i) > 0, sepL = !!prv && gapPx(i - 1) > 0;
    const round = !isR && (nxt || !(kd.B === 'emp' && !(eGapB > 0)));
    const rxb = 0.34 * Rb;
    if (isR) body.push(`<polygon points="${r1(x0)},${r1(yb - Ra)} ${r1(x1)},${r1(yb - Rb)} ${r1(x1)},${r1(yb + Rb)} ${r1(x0)},${r1(yb + Ra)}" fill="url(#${gidR})" stroke="${C.beam}" stroke-width="1.4"/>`);
    else {
      body.push(`<path d="M${r1(x0)},${r1(yb - Ra)} L${r1(x1)},${r1(yb - Rb)}` + (round ? ` A${r1(rxb)},${r1(Rb)} 0 0 1 ${r1(x1)},${r1(yb + Rb)}` : ` L${r1(x1)},${r1(yb + Rb)}`) + ` L${r1(x0)},${r1(yb + Ra)} Z" fill="url(#${gid})"/>`);
      body.push(S.line(x0, yb - Ra, x1, yb - Rb, C.beam, 1.6) + S.line(x0, yb + Ra, x1, yb + Rb, C.beam, 1.6));
    }
    const ia = inner(s, 0), ib = inner(s, 1);
    if (ia > 0) {
      const comp = st.startsWith('comp'), dash = comp ? 'stroke-dasharray="2 3"' : 'stroke-dasharray="6 4"';
      [-1, 1].forEach(q => body.push(S.line(x0 + 2, yb + q * ia, x1 - 2, yb + q * ib, comp ? C.ink2 : C.beam, 1, dash + ' opacity=".8"')));
    }
    if (round) {
      const junta = nxt && !sepR && !isRs(nxt) && Math.abs(half(nxt, 0) - Rb) <= 0.5;
      body.push(`<path d="${ARC(x1, Rb, 1)}" fill="none" stroke="${C.beam}" stroke-width="${junta ? 1.3 : 1.5}"/>`);
      if (junta) body.push(`<path d="${ARC(x1, Rb, -1)}" fill="none" stroke="${C.beam}" stroke-width="1" stroke-dasharray="3 3" opacity=".6"/>`);
    }
    const faceL = !isR && (prv ? (sepL || half(prv, 1) < Ra - 0.5) : (kd.A !== 'emp' || eGapA > 0));
    if (faceL) {
      body.push(`<ellipse cx="${r1(x0)}" cy="${r1(yb)}" rx="${r1(0.34 * Ra)}" ry="${r1(Ra)}" fill="${C.cap}" stroke="${C.beam}" stroke-width="1.4"/>`);
      if (ia > 0 && st === 'circH') body.push(`<ellipse cx="${r1(x0)}" cy="${r1(yb)}" rx="${r1(0.34 * ia)}" ry="${r1(ia)}" fill="${C.bg}" stroke="${C.beam}" stroke-width="1.1"/>`);
      if (ia > 0 && st === 'compCirc') body.push(`<ellipse cx="${r1(x0)}" cy="${r1(yb)}" rx="${r1(0.34 * ia)}" ry="${r1(ia)}" fill="none" stroke="${C.ink2}" stroke-width="1" stroke-dasharray="2 2"/>`);
    }
    lab.add([x0 - (faceL ? 0.34 * Ra : 0), yb - Math.max(Ra, Rb) - 1, x1 + (round ? rxb : 0), yb + Math.max(Ra, Rb) + 1]);
  }
  body.push(S.line(sx(0) - 12, yb, sx(L) + 12, yb, C.ink3, 0.8, 'stroke-dasharray="14 3 2 3" opacity=".9"'));
  if (!noMesh) body.push(E_MALLA.overlay(sx, yb - Rmax, yb + Rmax));   // discretización: nodos y elemento elegido
  // ── uniones con resorte u holgura ──
  for (let i = 0; i < sg.length - 1; i++) {
    const t = eIfTypeAt(i), xj = sx(sg[i].xb);
    if (t === 'spr' && eSprings[i] > 0) {
      const a = xs1[i] + rxEnd(sg[i]), b = xs0[i + 1], zz = [[a, yb]];
      for (let q = 1; q <= 6; q++) zz.push([a + (b - a) * q / 7, yb + (q % 2 ? -6 : 6)]);
      zz.push([b, yb]);
      front.push(`<polyline points="${zz.map(p => r1(p[0]) + ',' + r1(p[1])).join(' ')}" fill="none" stroke="${C.spring}" stroke-width="1.8" stroke-linejoin="round"/>`);
      const txt = 'k = ' + v4(_eKshow(eSprings[i])) + ' ' + QU;
      jobs.push(() => placeBest([txt], C.spring, [[xj, yb - Rmax - 8, 'middle'], [xj + 6, yb - Rmax - 8, 'start'], [xj - 6, yb - Rmax - 8, 'end'], [xj, yb + Rmax + 22, 'middle'], [xj, yb - Rmax - 24, 'middle']], 400, compact));
    } else if (t === 'gap' && (eGaps[i] || 0) > 1e-15) {
      const txt = 'Δ = ' + v4(aLfromSI(eGaps[i])) + ' ' + aUnitLen;
      jobs.push(() => placeBest([txt], C.acc, [[xj, yb - Rmax - 8, 'middle'], [xj, yb + Rmax + 22, 'middle'], [xj, yb - Rmax - 24, 'middle']], 400, compact));
    }
  }
  // ── temperatura: franja debajo del eje ──
  temps.forEach(l => {
    const xa = Math.max(0, +l.xa || 0), xb = Math.min(L, l.xb != null ? +l.xb : L), DT = +l.DT || 0, c = DT > 0 ? C.hot : C.cold;
    late.push(`<rect x="${r1(sx(xa))}" y="${r1(yTemp)}" width="${r1(sx(xb) - sx(xa))}" height="4" fill="${c}" opacity=".85"/>`);
    lab.add([sx(xa), yTemp - 1, sx(xb), yTemp + 5]);
    const txt = 'ΔT = ' + (DT > 0 ? '+' : '') + v4(DT) + ' °C';
    const cands = [];
    for (let yy = yTemp + 18; yy <= yc - 22; yy += 16) cands.push([(sx(xa) + sx(xb)) / 2, yy, 'middle'], [sx(xa) + 4, yy, 'start'], [sx(xb) - 4, yy, 'end']);
    jobs.push(() => placeBest([txt], c, cands, 500));
  });
  // ── extremos ──
  const hW = Rmax + 12;
  const wall = (X, side) => {
    let o = S.line(X, yb - hW, X, yb + hW, C.beam, 2.4);
    for (let q = -hW + 2; q < hW; q += 7) o += S.line(X, yb + q, X + side * 9, yb + q + 7, C.beam, 1.1);
    front.push(o); lab.add([Math.min(X, X + side * 12) - 1, yb - hW - 1, Math.max(X, X + side * 12) + 1, yb + hW + 6]);
  };
  const spring = (X, side, kv, name) => {
    const zz = [[X, yb], [X + side * 4, yb]];
    for (let q = 1; q <= 6; q++) zz.push([X + side * (4 + q * 3.6), yb + (q % 2 ? -7 : 7)]);
    zz.push([X + side * 28, yb], [X + side * 31, yb]);
    let o = `<polyline points="${zz.map(p => r1(p[0]) + ',' + r1(p[1])).join(' ')}" fill="none" stroke="${C.spring}" stroke-width="1.8" stroke-linejoin="round"/>`;
    const Xw = X + side * 31, h = 13;
    o += S.line(Xw, yb - h, Xw, yb + h, C.beam, 2.2);
    for (let q = -h + 2; q < h; q += 6) o += S.line(Xw, yb + q, Xw + side * 7, yb + q + 6, C.beam, 1);
    front.push(o); lab.add([Math.min(X, Xw + side * 8) - 1, yb - h - 2, Math.max(X, Xw + side * 8) + 1, yb + h + 6]);
    const vk = v4(_eKshow(kv)) + ' ' + QU, an = side < 0 ? 'start' : 'end', d = side < 0 ? -2 : 2;
    jobs.push(() => placeBest(['k_' + name + ' = ' + vk, ['k_' + name + ' =', vk]], C.spring, [[X + d, yb - Rmax - 12, an], [X - side * 12, yb - Rmax - 26, an], [X + d, yb + Rmax + 40, an]], 400, compact));
  };
  const gapEnd = (X, side, g, name) => {           // holgura entre el extremo y el muro
    const txt = 'Δ_' + name + ' = ' + v4(aLfromSI(g)) + ' ' + aUnitLen;
    const an = side < 0 ? 'start' : 'end';
    jobs.push(() => placeBest([txt], C.acc, [[X - side * 4, yb - Rmax - 12, an], [X - side * 4, yb + Rmax + 40, an], [X - side * 4, yb - Rmax - 28, an], [X - side * 40, yb - Rmax - 12, an], [X - side * 4, yb + Rmax + 56, an]], 400, compact));
  };
  const rxA = rxIni(sg[0]);                                // A con holgura: el muro queda afuera de la cara visible
  if (kd.A === 'emp') { wall(sx(0) - (eGapA > 0 ? 5 + rxA : 0), -1); if (eGapA > 0) gapEnd(sx(0) - rxA, -1, eGapA, 'A'); }
  else if (kd.A === 'res') spring(sx(0), -1, eGetKA(), 'A');
  const rxB = rxEnd(sg[sg.length - 1]);                   // B: el muro (con holgura) o el resorte arrancan en la punta de la silueta
  if (kd.B === 'emp') { wall(sx(L) + (eGapB > 0 ? 5 + rxB : 0), 1); if (eGapB > 0) gapEnd(sx(L) + rxB, 1, eGapB, 'B'); }
  else if (kd.B === 'res') spring(sx(L) + rxB, 1, eGetKB(), 'B');
  // ── cargas puntuales ──
  eLoads.filter(l => (l.tipo || 'pun') === 'pun').forEach(l => {
    const val = +l.val || 0; if (!val) return;
    const X = sx(Math.max(0, Math.min(L, +l.x || 0))), d = val > 0 ? 1 : -1, y = yb - Rmax - 8;
    front.push(S.line(X, y + 2, X, yb - 2, C.load, 1, 'opacity=".6"') + S.arrow(X - d * 26, y, X, y, C.load, 2.2, 8));
    lab.add([Math.min(X, X - d * 26) - 2, y - 5, Math.max(X, X - d * 26) + 2, y + 5]);
    const txt = 'P = ' + v4(Math.abs(val)) + ' ' + FU, an = d > 0 ? 'end' : 'start';
    const cands = [[X - d * 30, y + 4, an], [X, y - 10, 'middle'], [X - d * 30, y - 12, an], [X + d * 4, y + 4, d > 0 ? 'start' : 'end'], [X, y - 26, 'middle'], [X - 4, y - 26, 'end'], [X + 4, y - 26, 'start']];
    for (let yy = yb + Rmax + 40; yy <= yc - 22; yy += 16) cands.push([X, yy, 'middle'], [X - 4, yy, 'end'], [X + 4, yy, 'start']);
    jobs.push(() => placeBest([txt, ['P =', v4(Math.abs(val)) + ' ' + FU]], C.load, cands, 500));
  });
  // ── reacciones (después de calcular) ──
  if (solved) {
    const Rsc = Math.max(Math.abs(res.reacA || 0), Math.abs(res.reacB || 0));
    [[0, res.reacA, 'A', 1], [L, res.reacB, 'B', -1]].forEach(([x, R, n, lado]) => {
      if (R === null || R === undefined || !(Math.abs(R) > Rsc * 1e-6)) return;   // reacción nula (tope que no toca)
      const X = sx(x) + lado * 6, y = yb + Rmax + 22, d = R > 0 ? 1 : -1;
      const a0 = lado > 0 ? X : X - 34, a1 = lado > 0 ? X + 34 : X;
      late.push(d > 0 ? S.arrow(a0, y, a1, y, C.ink2, 1.5, 7) : S.arrow(a1, y, a0, y, C.ink2, 1.5, 7));
      lab.add([a0 - 2, y - 5, a1 + 2, y + 5]);
      const val = v4(aFfromSI(Math.abs(R))) + ' ' + FU, an = lado > 0 ? 'start' : 'end';
      jobs.unshift(() => placeBest(['R_' + n + ' = ' + val, ['R_' + n + ' =', val]], C.ink2,
        [[lado > 0 ? a1 + 6 : a0 - 6, y + 4, an], [X, y + 20, an], [X, y + 36, an]], 400));
    });
  }
  lab.add([0, yc - 18, W, H]);
  jobs.forEach(f => f());
  // ── cotas y rótulo por segmento ──
  const lf = v => fmtX(aLfromSI(v));
  const ks = [...new Set([0, L, ...sg.map(s => +s.xb), ...eLoads.filter(l => (l.tipo || 'pun') === 'pun').map(l => +l.x),
    ...eLoads.filter(l => l.tipo !== 'pun' && l.tipo).flatMap(l => [+l.xa || 0, l.xb != null ? +l.xb : L])].map(x => +Math.max(0, Math.min(L, x)).toFixed(12)))].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i], b = ks[i + 1]; if (b - a < L * 1e-6) continue;
    const txt = lf(b - a) + ' ' + aUnitLen, w = txt.length * 12 * 0.61;
    late.push(S.line(sx(a), yc, sx(b), yc, C.ink3, 1) + S.line(sx(a) - 4, yc + 4, sx(a) + 4, yc - 4, C.ink3, 1.2) + S.line(sx(b) - 4, yc + 4, sx(b) + 4, yc - 4, C.ink3, 1.2));
    if (sx(b) - sx(a) > w + 8) late.push(`<text x="${r1((sx(a) + sx(b)) / 2)}" y="${yc - 6}" text-anchor="middle" font-size="12" fill="${C.ink2}">${txt}</text>`);
  }
  if (eSegs.length) sg.forEach((s, i) => {
    const a = sx(s.xa), b = sx(s.xb), mm = v => fmtX((+v || 0) * 1000), st = s.secType || 'circ', arr = compact ? '→' : ' → ', va = s.variable;
    let d;
    if (st === 'circ') d = 'Ø ' + mm(s.d) + (va && s.d2 !== undefined ? arr + mm(s.d2) : '');
    else if (st === 'circH') d = 'Ø ' + mm(s.d) + (va && s.d2 !== undefined ? arr + mm(s.d2) : '') + ' / ' + mm(s.di) + (va && s.di2 !== undefined ? arr + mm(s.di2) : '');
    else if (st === 'compCirc') d = 'Ø ' + mm(s.d) + ' · núcleo ' + mm(s.di);
    else if (st === 'rect') d = mm(s.b) + '×' + mm(s.h) + (va && s.h2 !== undefined ? arr + mm(s.b2 !== undefined ? s.b2 : s.b) + '×' + mm(s.h2) : '');
    else if (st === 'rectH') d = mm(s.b) + '×' + mm(s.h) + ' · e ' + mm(s.t);
    else d = mm(s.b) + '×' + mm(s.h) + ' · núcleo ' + mm(s.bI) + '×' + mm(s.hI);
    const cands = ['S' + (i + 1) + ' · ' + d + ' mm', 'S' + (i + 1) + ' · ' + d, 'S' + (i + 1)];
    const txt = cands.find(t => t.length * 12 * 0.61 < b - a - 8);
    late.push(S.line(a + 3, ys - 4, b - 3, ys - 4, C.beam, 1, 'opacity=".5"') + S.line(a + 3, ys - 8, a + 3, ys, C.beam, 1, 'opacity=".5"') + S.line(b - 3, ys - 8, b - 3, ys, C.beam, 1, 'opacity=".5"'));
    if (txt) late.push(`<text x="${r1((a + b) / 2)}" y="${ys + 14}" text-anchor="middle" font-size="12" fill="${C.ink2}">${S.esc(txt)}</text>`);
  });
  if (selX !== null && selX !== undefined) late.push(S.line(sx(selX), top + 18, sx(selX), yc - 14, C.acc, 1.2, 'stroke-dasharray="4 3"'));
  eSchemeOverlaps = lab.overlaps();
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${S.FONT}" role="img" aria-label="Esquema de la pieza con apoyos, uniones, cargas axiales y reacciones">${back.join('')}${body.join('')}${front.join('')}${late.join('')}${lab.svg()}</svg>`, H };
}

function eDrawDiagram() {
  eUpdateJointNotes();
  if (aCurSub !== 'ejes') return;
  const host = document.getElementById('eScheme');
  if (!host) return;
  const W = host.clientWidth;
  if (!W) return;
  let span = null;
  const ref = [...document.querySelectorAll('#eCharts .cc:not(.off) .dg-host')].find(e => e.offsetParent), hb = host.getBoundingClientRect();
  if (ref) {
    const rr = ref.getBoundingClientRect();
    if (rr.width > 100) span = [rr.left - hb.left + E_PAD_L, rr.right - hb.left - E_PAD_R];
    if (span && (span[0] < 30 || span[1] > W - 30)) span = null;
  }
  const selX = eSelectedX();
  let out = null;
  for (const extra of [0, 22, 44]) { out = eSchemeSVG(W, selX, span, extra); if (!eSchemeOverlaps) break; }
  host.innerHTML = out.svg;
  const badge = document.getElementById('eSchemeBadge');
  if (badge) badge.textContent = selX !== null ? 'x = ' + fmtX(aLfromSI(selX)) + ' ' + aUnitLen : '—';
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
// Nudos con letras (A, B, C…) y su apoyo en la misma fila
function bNodeName(i) { return i < 26 ? String.fromCharCode(65 + i) : 'N' + (i + 1); }
function bSetNodeSupport(nodeId, type) {
  aPushUndo();
  const i = bSupports.findIndex(q => q.nodeId === nodeId);
  if (type === 'libre') { if (i >= 0) bSupports.splice(i, 1); }
  else if (i >= 0) bSupports[i].type = type;
  else bSupports.push({ id: ++bSpid, nodeId, type });
  bRenderNodes(); bDrawTruss();
}
function bRenderNodes() {
  const cont = document.getElementById('abNodes'); if (!cont) return;
  { const ae = document.activeElement; if (ae && cont.contains(ae)) ae.blur(); }   // el change pendiente se aplica antes de redibujar
  const hint = document.getElementById('abHNodes');
  if (hint) hint.style.display = bNodes.length ? 'none' : 'block';
  const chip = (id, t, txt, on, title) => `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" onclick="bSetNodeSupport(${id},'${t}')" title="${title}">${txt}</button>`;
  cont.innerHTML = bNodes.map((n, i) => {
    const sp = bSupports.find(q => q.nodeId === n.id), t = sp ? sp.type : 'libre';
    return `<div class="ri">
      <div class="ri-h"><span class="ri-tag">${bNodeName(i)}</span><span class="ri-name">Nudo<span class="ri-sub">${(() => { const k = bBars.filter(b => b.nA === n.id || b.nB === n.id).length; return k ? k + ' barra' + (k > 1 ? 's' : '') : 'sin barras'; })()}</span></span>
        <button class="del" type="button" onclick="bDelNode(${n.id})" aria-label="Quitar nudo ${bNodeName(i)}">&#x2715;</button></div>
      <div class="ri-2">${fRiF('x', `<input type="number" inputmode="decimal" value="${+aLfromSI(n.x).toFixed(6)}" step="any" onchange="bSetNode(${n.id},'x',this.value);bRenderNodes();bRenderBars()">`, aUnitLen)}${fRiF('y', `<input type="number" inputmode="decimal" value="${+aLfromSI(n.y).toFixed(6)}" step="any" onchange="bSetNode(${n.id},'y',this.value);bRenderNodes();bRenderBars()">`, aUnitLen)}</div>
      <div class="ri-chips">${chip(n.id, 'libre', 'Libre', t === 'libre', 'Sin apoyo')}${chip(n.id, 'pin', 'Articulado', t === 'pin', 'u = v = 0')}${chip(n.id, 'rollerH', 'Móvil ↔', t === 'rollerH', 'v = 0, se mueve en x')}${chip(n.id, 'rollerV', 'Móvil ↕', t === 'rollerV', 'u = 0, se mueve en y')}</div>
    </div>`;
  }).join('');
  bUpdateEstado();
}
// Cartel de estado: b + r frente a 2n
function bUpdateEstado() {
  const el = document.getElementById('bEstado'); if (!el) return;
  const nb = bBars.length, nn = bNodes.length;
  const r = bSupports.reduce((t, q) => t + (q.type === 'pin' ? 2 : 1), 0);
  const deg = nb + r - 2 * nn;
  let cls = 'ok', txt;
  if (!nn || !nb) { cls = 'warn'; txt = 'Agregá nudos y barras'; }
  else if (deg < 0) { cls = 'bad'; txt = `Mecanismo: b + r = ${nb} + ${r} = ${nb + r} < 2n = ${2 * nn}`; }
  else txt = (deg ? `Hiperestático (grado ${deg})` : 'Isostático') + ` · b + r = ${nb} + ${r} = ${nb + r} ${deg ? '>' : '='} 2n = ${2 * nn}`;
  if (deg >= 0 && nn && nb && !bLoads.length && !bBars.some(q => q.delta || bDT(q))) { cls = 'warn'; txt += ' · sin cargas'; }
  const ico = cls === 'ok' ? '<path d="M20 6 9 17l-5-5"/>' : '<path d="M12 8v5"/><path d="M12 16.5v.5"/><circle cx="12" cy="12" r="9.5"/>';
  el.className = 'estado ' + cls;
  el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${ico}</svg><span>${txt}</span>`;
}

// ── Bars ──────────────────────────────────────────────────────
function bAddBar() {
  if(bNodes.length<2){aShowErr('Necesitás al menos 2 nudos para agregar una barra.');return;}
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
  else if(field==='DT') b.DT = v;
  else if(field==='alpha') b.alpha = Math.abs(v) < 1e-3 ? v : v * 1e-6;   // en 10⁻⁶/°C; un valor chico (1,2e-5) se toma ya en 1/°C
  else if(field==='nA'||field==='nB') b[field]=parseInt(rawVal);
  bDrawTruss();
}
// Temperatura de cada barra: ΔT (°C, + calienta) y α (1/°C). Alargamiento libre α·ΔT·L, que se suma al
// ΔL de montaje: N = EA/L·(δ − ΔL − α·ΔT·L).
const B_ALPHA_DEF = 12e-6;
function bDT(b) { return isNum(b.DT) ? +b.DT : 0; }
function bAlpha(b) { return isNum(b.alpha) && +b.alpha > 0 ? +b.alpha : B_ALPHA_DEF; }
// Texto corto de las temperaturas: «ΔT = +40 °C en todas las barras» o «ΔT +40 °C: barras 1, 3 · −10 °C: barra 2»
function bDTGroups() {
  const g = new Map();
  bBars.forEach((b, i) => { const t = bDT(b); if (t) { const k = (t > 0 ? '+' : '−') + fmtSI(Math.abs(t), 4) + ' °C'; if (!g.has(k)) g.set(k, []); g.get(k).push(i + 1); } });
  if (!g.size) return '';
  if (g.size === 1 && [...g.values()][0].length === bBars.length && bBars.length > 1) return `ΔT = ${[...g.keys()][0]} en todas las barras`;
  return 'ΔT ' + [...g].map(([k, v]) => `${k}: barra${v.length > 1 ? 's' : ''} ${v.join(', ')}`).join(' · ');
}
const bShowT = new Set();   // barras con los campos de temperatura abiertos (solo interfaz, no se guarda)
function bSameDT(id) {
  const b0 = bBars.find(b => b.id === id); if (!b0) return;
  aPushUndo();
  bBars.forEach(b => { b.DT = bDT(b0); if (b.alpha === undefined) b.alpha = bAlpha(b0); bShowT.add(b.id); });
  bRenderBars(); bDrawTruss();
}
function bRenderBars() {
  const cont = document.getElementById('abBars'); if (!cont) return;
  { const ae = document.activeElement; if (ae && cont.contains(ae)) ae.blur(); }   // el change pendiente se aplica antes de redibujar
  const hint = document.getElementById('abHBars');
  if (hint) hint.style.display = bBars.length ? 'none' : 'block';
  const opts = sel => bNodes.map((n, i) => `<option value="${n.id}"${n.id === sel ? ' selected' : ''}>${bNodeName(i)}</option>`).join('');
  const nm = id => { const i = bNodes.findIndex(n => n.id === id); return i >= 0 ? bNodeName(i) : '?'; };
  cont.innerHTML = bBars.map((b, i) => {
    const A = bNodes.find(n => n.id === b.nA), B = bNodes.find(n => n.id === b.nB);
    const L = A && B ? Math.hypot(B.x - A.x, B.y - A.y) : 0;
    return `<div class="ri ri-bar">
      <div class="ri-h"><span class="ri-tag">${i + 1}</span><span class="ri-name">Barra ${nm(b.nA)}–${nm(b.nB)}<span class="ri-sub">L = ${fmtSI(aLfromSI(L))} ${aUnitLen}${b.delta ? ` · ΔL = ${fmtSI(aLfromSI(b.delta))} ${aUnitLen}` : ''}${bDT(b) ? ` · ΔT = ${fmtSI(bDT(b), 4)} °C` : ''}</span></span>
        <button class="del" type="button" onclick="bDelBar(${b.id})" aria-label="Quitar barra ${i + 1}">&#x2715;</button></div>
      <div class="ri-f"><span class="ri-sym">nudos</span><span class="ri-pair"><select onchange="bSetBar(${b.id},'nA',this.value);bRenderBars();bRenderNodes()" aria-label="Nudo inicial">${opts(b.nA)}</select><span class="ri-arr">—</span><select onchange="bSetBar(${b.id},'nB',this.value);bRenderBars();bRenderNodes()" aria-label="Nudo final">${opts(b.nB)}</select></span><span class="ri-u"></span></div>
      <div class="ri-2">${fRiF('E', fRiTxt(+(b.E / _aE[aUnitE]).toPrecision(6), `bSetBar(${b.id},'E',this.value)`), aELbl())}${fRiF('A', fRiTxt(+aAreaFromSI(b.A).toPrecision(6), `bSetBar(${b.id},'A',this.value)`), aUnitDim + '²')}</div>
      ${fRiF('ΔL', fRiTxt(+aLfromSI(b.delta || 0).toPrecision(6), `bSetBar(${b.id},'delta',this.value);bRenderBars()`), aUnitLen, 'Error de montaje o ajuste (tornillo, tensor): + la barra es más larga que la distancia entre nudos')}
      ${bShowT.has(b.id) || bDT(b) ? `<div class="ri-2">${fRiF('ΔT', fRiTxt(+bDT(b).toPrecision(6), `bSetBar(${b.id},'DT',this.value);bRenderBars()`), '°C', 'Cambio de temperatura de la barra: + calienta')}${fRiF('α', fRiTxt(+(bAlpha(b) * 1e6).toPrecision(6), `bSetBar(${b.id},'alpha',this.value);bRenderBars()`), '10⁻⁶/°C', 'Coeficiente de dilatación (acero ≈ 12, aluminio ≈ 23, cobre ≈ 17)')}</div>
      <p class="ri-note">Alargamiento libre α·ΔT·L = ${fmtSI(aLfromSI(bAlpha(b) * bDT(b) * L))} ${aUnitLen}${bBars.length > 1 ? ` · <button type="button" class="lnk lnk-neu" onclick="bSameDT(${b.id})" title="Copia este ΔT a todas las barras (cada una conserva su α)">mismo ΔT en todas</button>` : ''}</p>`
      : `<button type="button" class="sec-add" onclick="bShowT.add(${b.id});bRenderBars()" title="Calentamiento o enfriamiento de la barra">+ temperatura</button>`}
    </div>`;
  }).join('');
  bUpdateEstado();
}

// ── Apoyos ───────────────────────────────────────────────────
// Los apoyos se eligen en la fila de cada nudo (bRenderNodes)
function bRenderSupports() { bRenderNodes(); }

// ── Loads ─────────────────────────────────────────────────────
function bAddLoad() {
  if(!bNodes.length){aShowErr('Agregá nudos primero.');return;}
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
  const cont = document.getElementById('abLoads'); if (!cont) return;
  { const ae = document.activeElement; if (ae && cont.contains(ae)) ae.blur(); }   // el change pendiente se aplica antes de redibujar
  const hint = document.getElementById('abHLoads');
  if (hint) hint.style.display = bLoads.length ? 'none' : 'block';
  const opts = sel => bNodes.map((n, i) => `<option value="${n.id}"${n.id === sel ? ' selected' : ''}>${bNodeName(i)}</option>`).join('');
  cont.innerHTML = bLoads.map((l, i) => `<div class="ri ri-load">
      <div class="ri-h"><span class="ri-tag">F</span><span class="ri-name">Fuerza en ${(() => { const k = bNodes.findIndex(n => n.id === l.nodeId); return k >= 0 ? bNodeName(k) : '?'; })()}<span class="ri-sub">F<sub>x</sub> ${fmtSI(aFfromSI(l.Fx || 0))} · F<sub>y</sub> ${fmtSI(aFfromSI(l.Fy || 0))} ${aUnitForce}</span></span>
        <button class="del" type="button" onclick="bDelLoad(${l.id})" aria-label="Quitar fuerza ${i + 1}">&#x2715;</button></div>
      <div class="ri-f"><span class="ri-sym">nudo</span><select onchange="bSetLoad(${l.id},'nodeId',this.value)" aria-label="Nudo">${opts(l.nodeId)}</select><span class="ri-u"></span></div>
      <div class="ri-2">${fRiF('F<sub>x</sub>', fRiTxt(+aFfromSI(l.Fx || 0).toPrecision(6), `bSetLoad(${l.id},'Fx',this.value);bRenderLoads()`), aUnitForce)}${fRiF('F<sub>y</sub>', fRiTxt(+aFfromSI(l.Fy || 0).toPrecision(6), `bSetLoad(${l.id},'Fy',this.value);bRenderLoads()`), aUnitForce)}</div>
    </div>`).join('');
  bUpdateEstado();
}

// ── Solver ────────────────────────────────────────────────────
function bSolve() {
  aShowErr('');
  if(bNodes.length<2)  { aShowErr('Agregá al menos 2 nudos.'); return; }
  if(!bBars.length)    { aShowErr('Agregá al menos una barra.'); return; }
  if(!bSupports.length){ aShowErr('Agregá al menos un apoyo (elegilo en la fila del nudo).'); return; }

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
  for(let i=0;i<bBars.length;i++){ const e=vFinite(bBars[i],['delta','DT','alpha'],`Barra ${bBars[i].id}`); if(e){ aShowErr(e); return; } }

  // Validate bar geometry and section properties (avoid Inf/NaN in σ = N/A).
  for(const bar of bBars){
    const iA=bNodes.findIndex(n=>n.id===bar.nA), iB=bNodes.findIndex(n=>n.id===bar.nB);
    if(iA<0||iB<0){ aShowErr('Hay una barra que usa un nudo inexistente.'); return; }
    if(bar.nA===bar.nB){ aShowErr('Hay una barra con el mismo nudo en ambos extremos.'); return; }
    if(!(+bar.E>0)){ aShowErr(`Barra ${bar.id}: el módulo E debe ser un número mayor que 0.`); return; }
    if(!(+bar.A>0)){ aShowErr(`Barra ${bar.id}: el área A debe ser un número mayor que 0.`); return; }
    if(Math.hypot(bNodes[iB].x-bNodes[iA].x, bNodes[iB].y-bNodes[iA].y) < 1e-9){
      aShowErr('Hay una barra de longitud nula (nudos coincidentes).'); return;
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
    const d0=(bar.delta||0)+bAlpha(bar)*bDT(bar)*L;   // montaje + dilatación libre
    if(Math.abs(d0)>1e-15){
      const f0=k*d0;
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
    const N=bar.E*bar.A/L*(elong-(bar.delta||0)-bAlpha(bar)*bDT(bar)*L);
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

  // Ruido numérico → 0 frente a la escala de fuerzas del problema (cargas y EA/L·(ΔL + α·ΔT·L)): una
  // dilatación libre daba N ≈ 10⁻¹⁴ kN, y la tolerancia relativa a N máx no lo veía como cero.
  let Fsc=0;
  bLoads.forEach(l=>{ Fsc=Math.max(Fsc,Math.abs(l.Fx||0),Math.abs(l.Fy||0)); });
  bBars.forEach(bar=>{ const iA=bNodes.findIndex(n=>n.id===bar.nA), iB=bNodes.findIndex(n=>n.id===bar.nB); if(iA<0||iB<0) return;
    const L=Math.hypot(bNodes[iB].x-bNodes[iA].x,bNodes[iB].y-bNodes[iA].y); if(L<1e-12) return;
    Fsc=Math.max(Fsc,Math.abs(bar.E*bar.A/L*((bar.delta||0)+bAlpha(bar)*bDT(bar)*L))); });
  const nz=v=>(v!==null&&Math.abs(v)<=Fsc*1e-9)?0:v;
  barForces.forEach(f=>{ if(nz(f.N)===0){ f.N=0; f.sigma=0; } });
  reactions.forEach(r=>{ r.Rx=nz(r.Rx); r.Ry=nz(r.Ry); });

  bLastSolveData={u,barForces,reactions};
  try { aSolvedSnap.barras = JSON.stringify(aGetProjectData()); } catch (e) { aSolvedSnap.barras = null; }
  bShowResults(barForces,reactions,u);
  bDrawTruss(bLastSolveData);
}

// ── Resultados (Barras): resumen, tablas, mostrar ─────────────
function bSig() { return JSON.stringify([bNodes, bBars, bSupports, bLoads]); }
function bFresh() { return bLastSolveData && bLastSolveData.sig === bSig() ? bLastSolveData : null; }
function bGrado() {
  const r = bSupports.reduce((t, q) => t + (q.type === 'pin' ? 2 : 1), 0);
  return { b: bBars.length, r, n: bNodes.length, g: bBars.length + r - 2 * bNodes.length };
}
function bShowResults(barForces, reactions, u) {
  document.getElementById('aEmptyState').style.display = 'none';
  document.getElementById('aResContent').style.display = '';
  document.getElementById('aEjesRes').style.display = 'none';
  document.getElementById('aBarrasRes').style.display = '';
  if (bLastSolveData) bLastSolveData.sig = bSig();
  const FU = aUnitForce, SU = aStressLbl(), Lu = aUnitLen;
  const nm = id => { const i = bNodes.findIndex(n => n.id === id); return i >= 0 ? bNodeName(i) : '?'; };
  const Nmax = Math.max(0, ...barForces.map(f => Math.abs(f.N)));
  const tolN = Nmax * 1e-6;
  const z = (v, tol) => Math.abs(v) <= tol ? 0 : v;
  const est = N => Math.abs(N) <= tolN ? 'nu' : N > 0 ? 'tr' : 'co';
  const EST = { tr: 'Tracción', co: 'Compresión', nu: 'Nula' };
  const tiles = [];
  // σ con mayor valor absoluto
  let is = -1; barForces.forEach((f, i) => { if (est(f.N) !== 'nu' && (is < 0 || Math.abs(f.sigma) > Math.abs(barForces[is].sigma) * (1 + 1e-9))) is = i; });
  if (is >= 0) tiles.push({ l: '|σ| máx', v: fmtSI(aStressFromSI(Math.abs(barForces[is].sigma))), u: SU, n: `barra ${is + 1} · ${EST[est(barForces[is].N)].toLowerCase()}`, hl: true });
  let iT = -1, iC = -1;
  barForces.forEach((f, i) => { if (est(f.N) === 'tr' && (iT < 0 || f.N > barForces[iT].N)) iT = i; if (est(f.N) === 'co' && (iC < 0 || f.N < barForces[iC].N)) iC = i; });
  const bn = i => `barra ${i + 1} · ${nm(bBars[i].nA)}–${nm(bBars[i].nB)}`;
  if (iT >= 0) tiles.push({ l: 'N máx', v: fmtSI(aFfromSI(barForces[iT].N)), u: FU, n: bn(iT) + ' · T' });
  if (iC >= 0) tiles.push({ l: 'N mín', v: fmtSI(aFfromSI(barForces[iC].N)), u: FU, n: bn(iC) + ' · C' });
  let iu = 0, um = 0;
  bNodes.forEach((n, i) => { const d = Math.hypot(u[2 * i], u[2 * i + 1]); if (d > um * (1 + 1e-9)) { um = d; iu = i; } });
  tiles.push({ l: 'δ máx', v: fmtSI(um * 1e3), u: 'mm', n: um > 0 ? `nudo ${bNodeName(iu)}` : '' });
  const G = bGrado();
  tiles.push({ l: 'Barras', v: String(G.b), u: '', n: G.g > 0 ? `hiperestático · grado ${G.g}` : 'isostático' });
  document.getElementById('bMrow').innerHTML = tiles.map(t =>
    `<div class="rs${t.hl ? ' hl' : ''}"><span class="rs-l">${t.l}</span><span class="rs-v"><b>${t.v}</b> <span class="rs-u">${t.u}</span></span><span class="rs-n">${t.n || '&nbsp;'}</span></div>`).join('');

  // Tabla de barras
  const fA = v => fmtSI(aAreaFromSI(v));
  document.getElementById('bBarTable').innerHTML = `<table class="dtab"><thead><tr>
      <th scope="col">Barra</th><th scope="col">Nudos</th><th scope="col">L (${Lu})</th><th scope="col">A (${aUnitDim}²)</th><th scope="col">N (${FU})</th><th scope="col">σ (${SU})</th><th scope="col">δ (mm)</th><th scope="col" style="text-align:left">Estado</th></tr></thead><tbody>${
    bBars.map((b, i) => {
      const f = barForces[i], A = bNodes.find(n => n.id === b.nA), B = bNodes.find(n => n.id === b.nB);
      const L = A && B ? Math.hypot(B.x - A.x, B.y - A.y) : 0, e = est(f.N);
      return `<tr><td>${i + 1}${b.delta ? ' <span class="mut" title="ΔL de montaje">ΔL</span>' : ''}${bDT(b) ? ` <span class="mut" title="ΔT = ${fmtSI(bDT(b), 4)} °C">ΔT</span>` : ''}</td><td class="mut">${nm(b.nA)}–${nm(b.nB)}</td><td>${fmtX(aLfromSI(L))}</td><td>${fA(b.A)}</td>
        <td class="${e}">${fmtSI(aFfromSI(z(f.N, tolN)))}</td><td class="${e}">${fmtSI(aStressFromSI(e === 'nu' ? 0 : f.sigma))}</td><td>${fmtSI(z(f.elong, um * 1e-9) * 1e3)}</td><td class="st ${e}">${EST[e]}</td></tr>`;
    }).join('')}</tbody></table>`;

  // Tabla de nudos (desplazamientos y reacciones) + equilibrio
  const Rall = reactions.flatMap(r => [r.Rx, r.Ry]).filter(v => v !== null);
  let Fx = 0, Fy = 0, sc = 0;
  bLoads.forEach(l => { Fx += l.Fx || 0; Fy += l.Fy || 0; sc += Math.abs(l.Fx || 0) + Math.abs(l.Fy || 0); });
  Rall.forEach(v => { sc += Math.abs(v); });
  const tolR = Math.max(sc, 1e-12) * 1e-6;
  const rCell = id => {
    const r = reactions.find(q => q.sup.nodeId === id); if (!r) return '<td class="mut">—</td>';
    const p = [];
    if (r.Rx !== null) p.push(`R<sub>x</sub> = ${fmtSI(aFfromSI(z(r.Rx, tolR)))}`);
    if (r.Ry !== null) p.push(`R<sub>y</sub> = ${fmtSI(aFfromSI(z(r.Ry, tolR)))}`);
    return `<td style="text-align:left">${p.join(' · ')} ${FU}</td>`;
  };
  const SUP = { pin: 'articulado', rollerH: 'móvil ↔', rollerV: 'móvil ↕' };
  document.getElementById('bNodeTable').innerHTML = `<table class="dtab"><thead><tr>
      <th scope="col">Nudo</th><th scope="col">x (${Lu})</th><th scope="col">y (${Lu})</th><th scope="col">u (mm)</th><th scope="col">v (mm)</th><th scope="col" style="text-align:left">Apoyo</th><th scope="col" style="text-align:left">Reacción</th></tr></thead><tbody>${
    bNodes.map((n, i) => { const sp = bSupports.find(q => q.nodeId === n.id);
      return `<tr><td>${bNodeName(i)}</td><td class="mut">${fmtX(aLfromSI(n.x))}</td><td class="mut">${fmtX(aLfromSI(n.y))}</td>
        <td>${fmtSI(z(u[2 * i], um * 1e-9) * 1e3)}</td><td>${fmtSI(z(u[2 * i + 1], um * 1e-9) * 1e3)}</td><td class="st mut">${sp ? SUP[sp.type] : '—'}</td>${rCell(n.id)}</tr>`; }).join('')}</tbody></table>`;
  let Rx = 0, Ry = 0; reactions.forEach(r => { Rx += r.Rx || 0; Ry += r.Ry || 0; });
  const sx = Fx + Rx, sy = Fy + Ry;
  const okx = Math.abs(sx) <= 1e-4 * Math.max(sc, 1e-12), oky = Math.abs(sy) <= 1e-4 * Math.max(sc, 1e-12);
  const dec = Math.min(8, Math.max(0, 3 - Math.floor(Math.log10(Math.max(aFfromSI(sc), 1e-12)))));
  const eq = (n, ok, s) => `<span class="${ok ? 'eq-ok' : 'eq-bad'}" title="residuo ${fmtSI(aFfromSI(s))} ${FU}">ΣF<sub>${n}</sub> = cargas + reacciones = ${fmtSI(ok ? 0 : aFfromSI(s), 4, ok ? dec : null)} ${FU} ${ok ? '✓' : '⚠'}</span>`;
  document.getElementById('bNodeTable').insertAdjacentHTML('beforeend',
    `<div class="eqline">${eq('x', okx, sx)}${eq('y', oky, sy)}${sc ? '' : `<span>sin cargas: N solo por ${[bBars.some(b => b.delta) ? 'ΔL de montaje' : '', bBars.some(b => bDT(b)) ? 'temperatura' : ''].filter(Boolean).join(' y ') || 'ΔL de montaje'}</span>`}</div>
     <p class="ri-note" style="margin-top:6px">Signos: u y R<sub>x</sub> (+) hacia la derecha · v y R<sub>y</sub> (+) hacia arriba · δ = alargamiento de la barra.</p>`);

  const mb = document.getElementById('aMobMax');
  if (mb) mb.innerHTML = is >= 0 ? `<span class="rs-l">|σ| máx</span> <b>${fmtSI(aStressFromSI(Math.abs(barForces[is].sigma)))}</b> <span class="rs-u">${SU}</span>` : '';
  bApplyShow();
}

const B_SHOW_DEF = { N: true, R: true, def: true, cot: true };
const B_SHOW_LBL = { N: 'N en barras', R: 'Reacciones', def: 'Deformada', cot: 'Cotas' };
const bShow = (() => {
  let o = {};
  try { o = JSON.parse(localStorage.getItem('mm1_bshow') || '{}') || {}; } catch (e) { o = {}; }
  const r = {}; for (const k in B_SHOW_DEF) r[k] = typeof o[k] === 'boolean' ? o[k] : B_SHOW_DEF[k];
  return r;
})();
function bToggleShow(k, on) {
  bShow[k] = !!on;
  try { localStorage.setItem('mm1_bshow', JSON.stringify(bShow)); } catch (e) {}
  bApplyShow();
}
function bApplyShow() {
  const bar = document.getElementById('bShow');
  if (bar) bar.innerHTML = '<span class="mostrar-l">Mostrar</span>' + Object.keys(B_SHOW_DEF)
    .map(k => `<label class="w"><input type="checkbox"${bShow[k] ? ' checked' : ''} onchange="bToggleShow('${k}',this.checked)"><span>${B_SHOW_LBL[k]}</span></label>`).join('');
  requestAnimationFrame(() => bDrawTruss());
}

// ── Esquema SVG de la armadura ───────────────────────────────
let bSchemeOverlaps = 0, bSchemeDropped = 0;
function bSchemeSVG(W, extra = 0, lvl = 0) {
  const compact = W < 600, S = DGSym, r1 = v => Math.round(v * 10) / 10, FS = 12, esc = S.esc;
  const C = { ink: TH.c('txt'), ink2: TH.c('txt2'), ink3: TH.c('txt3'), beam: TH.c('beam'), load: TH.c('teal'), halo: TH.c('bg2'),
              acc: TH.c('acc'), bg: TH.c('bg'), tr: TH.c('red'), co: TH.c('blue') };
  const FU = aUnitForce, Lu = aUnitLen;
  if (!bNodes.length) {
    const H = 150;
    return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${S.FONT}" role="img" aria-label="Esquema vacío"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="13" fill="${C.ink3}">Agregá nudos y barras para ver la armadura</text></svg>`, H };
  }
  const sd = bFresh();
  const sh = { N: !!sd && bShow.N, R: !!sd && bShow.R, def: !!sd && bShow.def, cot: bShow.cot };
  const idx = {}; bNodes.forEach((n, i) => { idx[n.id] = i; });
  const xsU = bNodes.map(n => n.x), ysU = bNodes.map(n => n.y);
  const minX = Math.min(...xsU), maxX = Math.max(...xsU), minY = Math.min(...ysU), maxY = Math.max(...ysU);
  const spanX = maxX - minX, spanY = maxY - minY, span = Math.max(spanX, spanY) || 1;
  const uniq = (arr) => { const s = [...arr].sort((a, b) => a - b), o = []; s.forEach(v => { if (!o.length || v - o[o.length - 1] > span * 1e-6) o.push(v); }); return o; };
  const cx = sh.cot ? uniq(xsU) : [], cy = sh.cot && !(compact && spanY < spanX * 0.4) ? uniq(ysU) : [];
  const hasCX = cx.length > 1, hasCY = cy.length > 1;
  // leyenda (se arma antes para saber cuánto alto ocupa)
  const lg = [];
  if (sd && sh.N) {
    lg.push({ k: 'line', c: C.tr, t: 'tracción' }, { k: 'line', c: C.co, t: 'compresión' });
    const Nm0 = Math.max(0, ...sd.barForces.map(f => Math.abs(f.N)));
    if (sd.barForces.some(f => Math.abs(f.N) <= Nm0 * 1e-6)) lg.push({ k: 'dash', c: C.ink3, t: 'N = 0' });
  }
  let fdef = 0;
  const uMax = sd ? Math.max(0, ...bNodes.map((_, i) => Math.hypot(sd.u[2 * i], sd.u[2 * i + 1]))) : 0;
  const dl = bBars.map((b, i) => b.delta ? i + 1 : 0).filter(Boolean);
  if (dl.length) lg.push({ k: 'txt', c: C.ink2, t: `ΔL de montaje: barra${dl.length > 1 ? 's' : ''} ${dl.join(', ')}` });
  const tl = bDTGroups();
  if (tl) lg.push({ k: 'txt', c: C.ink2, t: tl });
  const pad = (compact ? 40 : 62) + extra;
  const side = compact ? 26 : 48;                       // reacciones horizontales y sus rótulos a los costados
  const padL = pad + side + (hasCY ? (compact ? 24 : 34) : 0), padR = pad + side, padT = pad;
  const maxDH = compact ? 280 : 330;
  let sc = Infinity;
  if (spanX > 0) sc = (W - padL - padR) / spanX;
  if (spanY > 0) sc = Math.min(sc, maxDH / spanY);
  if (!isFinite(sc) || sc <= 0) sc = 1;
  if (sd && sh.def && uMax > 0) {
    const raw = (compact ? 16 : 22) / (uMax * sc), e10 = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / e10;
    fdef = (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e10;
    lg.push({ k: 'dash', c: C.acc, t: `deformada ×${fmtSI(fdef)}` });
  }
  // filas de leyenda
  const CW = FS * 0.61, lw = it => (it.k === 'txt' ? 0 : 28) + it.t.length * CW + 18;
  let lrows = lg.length ? 1 : 0, lx = 8; lg.forEach(it => { if (lx + lw(it) > W - 4 && lx > 8) { lrows++; lx = 8; } lx += lw(it); });
  const dw = spanX * sc, dh = spanY * sc;
  const padB = pad + (hasCX ? 30 : 0) + lrows * 18 + (lrows ? 6 : 0);
  let H = padT + dh + padB, top = padT;
  if (H < 210) { top += (210 - H) / 2; H = 210; }
  const ox = padL + ((W - padL - padR) - dw) / 2;
  const X = x => ox + (x - minX) * sc, Y = y => top + (maxY - y) * sc;
  const P = n => [X(n.x), Y(n.y)];
  const lab = S.Labeler(W, 0, H + 400, C.halo, FS);
  const back = [], body = [], front = [];
  const tolR = sd ? Math.max(1e-30, ...sd.reactions.flatMap(r => [r.Rx, r.Ry]).filter(v => v !== null).map(Math.abs), ...bLoads.map(l => Math.abs(l.Fx || 0) + Math.abs(l.Fy || 0))) * 1e-6 : 0;
  // direcciones de las barras en cada nudo (pantalla, y hacia abajo)
  const dirs = bNodes.map(() => []);
  bBars.forEach(b => {
    const iA = idx[b.nA], iB = idx[b.nB]; if (iA === undefined || iB === undefined || iA === iB) return;
    const [ax, ay] = P(bNodes[iA]), [bx, by] = P(bNodes[iB]), L = Math.hypot(bx - ax, by - ay) || 1;
    dirs[iA].push([(bx - ax) / L, (by - ay) / L]); dirs[iB].push([(ax - bx) / L, (ay - by) / L]);
  });
  const used = bNodes.map(() => []);                   // apoyos, cargas y reacciones que salen de cada nudo
  const mean = i => { let mx = 0, my = 0; dirs[i].forEach(([a, b]) => { mx += a; my += b; }); const L = Math.hypot(mx, my); return L > 1e-9 ? [mx / L, my / L] : [0, 0]; };
  const occ = (i, d) => dirs[i].reduce((m, q) => Math.max(m, q[0] * d[0] + q[1] * d[1]), -1);   // 1 = una barra justo en esa dirección
  // candidatos alrededor de un punto, ordenados según una dirección preferida
  const around = (px, py, r, pref, n = 12) => {
    const a0 = Math.atan2(pref[1], pref[0]), out = [];
    for (let k = 0; k < n; k++) {
      const s = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2), a = a0 + s * 2 * Math.PI / n;
      const dx = Math.cos(a), dy = Math.sin(a);
      out.push([px + dx * r, py + dy * r + (dy > 0.4 ? FS - 2 : dy < -0.4 ? -1 : FS / 2 - 3), dx > 0.35 ? 'start' : dx < -0.35 ? 'end' : 'middle']);
    }
    return out;
  };
  const segBoxes = (x1, y1, x2, y2, h = 3) => { const L = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.ceil(L / 8)); for (let k = 0; k <= n; k++) { const x = x1 + (x2 - x1) * k / n, y = y1 + (y2 - y1) * k / n; lab.add([x - h, y - h, x + h, y + h]); } };
  const rotBox = (bx, cxp, cyp, deg) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const pts = [[bx[0], bx[1]], [bx[2], bx[1]], [bx[0], bx[3]], [bx[2], bx[3]]].map(([x, y]) => [cxp + (x - cxp) * c - (y - cyp) * s, cyp + (x - cxp) * s + (y - cyp) * c]);
    return [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  };

  // ── Barras ──
  const Nm = sd ? Math.max(1e-30, ...sd.barForces.map(f => Math.abs(f.N))) : 1;
  const barJobs = []; let dropped = 0;
  bBars.forEach((b, i) => {
    const iA = idx[b.nA], iB = idx[b.nB]; if (iA === undefined || iB === undefined) return;
    const [ax, ay] = P(bNodes[iA]), [bx, by] = P(bNodes[iB]);
    let col = C.beam, w = 2.6, dash = '', st = '';
    if (sd && sh.N) {
      const N = sd.barForces[i].N;
      if (Math.abs(N) <= Nm * 1e-6) { col = C.ink3; w = 1.6; dash = 'stroke-dasharray="6 4"'; st = 'nu'; }
      else { col = N > 0 ? C.tr : C.co; w = 2 + 3.5 * Math.abs(N) / Nm; st = N > 0 ? 'tr' : 'co'; }
    }
    const tt = `Barra ${i + 1} (${bNodeName(iA)}–${bNodeName(iB)})` + (sd ? ` · N = ${fmtSI(aFfromSI(sd.barForces[i].N))} ${FU}` : '');
    body.push(`<line x1="${r1(ax)}" y1="${r1(ay)}" x2="${r1(bx)}" y2="${r1(by)}" stroke="${col}" stroke-width="${r1(w)}" stroke-linecap="round" ${dash}><title>${esc(tt)}</title></line>`);
    segBoxes(ax, ay, bx, by, Math.max(3, w / 2 + 1));
    barJobs.push({ i, ax, ay, bx, by, st });
  });
  // ── Deformada ──
  if (sd && sh.def && fdef > 0) {
    const D = i => [X(bNodes[i].x + sd.u[2 * i] * fdef), Y(bNodes[i].y + sd.u[2 * i + 1] * fdef)];
    bBars.forEach(b => {
      const iA = idx[b.nA], iB = idx[b.nB]; if (iA === undefined || iB === undefined) return;
      const [ax, ay] = D(iA), [bx, by] = D(iB);
      front.push(`<line x1="${r1(ax)}" y1="${r1(ay)}" x2="${r1(bx)}" y2="${r1(by)}" stroke="${C.acc}" stroke-width="1.4" stroke-dasharray="5 4" opacity=".9"/>`);
    });
    bNodes.forEach((n, i) => { const [x, y] = D(i); front.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="2.4" fill="${C.acc}"/>`); });
  }
  // ── Apoyos ──
  const supDir = [];
  bSupports.forEach(sp => {
    const i = idx[sp.nodeId]; if (i === undefined) return;
    const [x, y] = P(bNodes[i]), m = mean(i);
    const opts = sp.type === 'rollerH' ? [[0, 1, 0], [0, -1, 180]] : sp.type === 'rollerV' ? [[-1, 0, 90], [1, 0, -90]] : [[0, 1, 0], [-1, 0, 90], [1, 0, -90], [0, -1, 180]];
    let best = opts[0], bs = -Infinity;
    opts.forEach((o, k) => { const s = -(m[0] * o[0] + m[1] * o[1]) - 0.8 * Math.max(0, occ(i, o)) + (k === 0 ? 0.15 : 0); if (s > bs + 1e-9) { bs = s; best = o; } });
    const [dx, dy, deg] = best;
    supDir[i] = [dx, dy]; used[i].push([dx, dy]);
    const g = sp.type === 'pin' ? S.art(x, y + 5, C.ink2) : S.mov(x, y + 5, C.ink2);
    back.push(deg ? `<g transform="rotate(${deg} ${r1(x)} ${r1(y)})">${g.svg}</g>` : g.svg);
    lab.add(rotBox(g.box, x, y, deg));
  });
  // ── Cargas ──
  const Lf = compact ? 34 : 42, loadJobs = [];
  bLoads.forEach(l => {
    const i = idx[l.nodeId]; if (i === undefined) return;
    const [x, y] = P(bNodes[i]);
    [[l.Fx || 0, [1, 0]], [l.Fy || 0, [0, -1]]].forEach(([F, a]) => {
      if (!F) return;
      const f = [Math.sign(F) * a[0], Math.sign(F) * a[1]];
      const busy = v => Math.max(occ(i, v), supDir[i] ? supDir[i][0] * v[0] + supDir[i][1] * v[1] : -1);
      const pull = busy([-f[0], -f[1]]) > 0.6 && busy(f) < busy([-f[0], -f[1]]);
      used[i].push(pull ? f : [-f[0], -f[1]]);
      let t, h;
      if (!pull) { t = [x - f[0] * (7 + Lf), y - f[1] * (7 + Lf)]; h = [x - f[0] * 7, y - f[1] * 7]; }
      else { t = [x + f[0] * 7, y + f[1] * 7]; h = [x + f[0] * (7 + Lf), y + f[1] * (7 + Lf)]; }
      front.push(S.arrow(t[0], t[1], h[0], h[1], C.load, 2, 8));
      segBoxes(t[0], t[1], h[0], h[1], 4);
      const end = pull ? h : t, away = pull ? f : [-f[0], -f[1]];
      loadJobs.push({ t: `${fmtSI(aFfromSI(Math.abs(F)))}${compact && lvl ? '' : ' ' + FU}`, c: around(end[0], end[1], 7, away) });
    });
  });
  // ── Reacciones ──
  const Lr = compact ? 26 : 32, reacJobs = [];
  if (sd && sh.R) sd.reactions.forEach(r => {
    const i = idx[r.sup.nodeId]; if (i === undefined) return;
    const [x, y] = P(bNodes[i]), d = supDir[i] || [0, 1], nmN = bNodeName(i);
    [['x', r.Rx, [1, 0]], ['y', r.Ry, [0, -1]]].forEach(([k, R, a]) => {
      if (R === null || Math.abs(R) <= tolR) return;
      const f = [Math.sign(R) * a[0], Math.sign(R) * a[1]];
      let t, h;
      if (Math.abs(a[0] * d[0] + a[1] * d[1]) > 0.5) {
        const pb = [x + d[0] * 36, y + d[1] * 36];
        if (f[0] * d[0] + f[1] * d[1] < 0) { t = [pb[0] + d[0] * Lr, pb[1] + d[1] * Lr]; h = pb; }
        else { t = pb; h = [pb[0] + d[0] * Lr, pb[1] + d[1] * Lr]; }
      } else {
        const pc = [x + d[0] * 18, y + d[1] * 18];
        h = [pc[0] - f[0] * 21, pc[1] - f[1] * 21]; t = [pc[0] - f[0] * (21 + Lr), pc[1] - f[1] * (21 + Lr)];
      }
      front.push(S.arrow(t[0], t[1], h[0], h[1], C.ink2, 1.7, 7));
      { const v = [(t[0] + h[0]) / 2 - x, (t[1] + h[1]) / 2 - y], L = Math.hypot(...v) || 1; used[i].push([v[0] / L, v[1] / L]); }
      segBoxes(t[0], t[1], h[0], h[1], 4);
      const v = [t[0] - h[0], t[1] - h[1]], L = Math.hypot(...v) || 1;
      reacJobs.push({ t: `R_${nmN}${k} = ${fmtSI(aFfromSI(Math.abs(R)))}${compact ? '' : ' ' + FU}`, c: around(t[0], t[1], 7, [v[0] / L, v[1] / L]) });
    });
  });
  // ── Nudos ──
  bNodes.forEach((n, i) => {
    const [x, y] = P(n);
    front.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="4.2" fill="${C.bg}" stroke="${C.ink}" stroke-width="1.6"/>`);
    lab.add([x - 5, y - 5, x + 5, y + 5]);
  });
  // ── Cotas ──
  const lowest = Math.max(top + dh, ...lab.obst.map(o => o[3])), leftmost = Math.min(ox, ...lab.obst.map(o => o[0]));
  if (hasCX) {
    const yc = lowest + FS + 16;
    for (let k = 0; k + 1 < cx.length; k++) {
      const x1 = X(cx[k]), x2 = X(cx[k + 1]), t = fmtX(aLfromSI(cx[k + 1] - cx[k]));
      const fits = (x2 - x1) > t.length * FS * 0.61 + 6;
      back.push(S.cota(x1, x2, yc, fits ? t : '', C.ink3, C.ink2, FS));
      lab.add([x1 - 4, yc - (fits ? FS + 7 : 5), x2 + 4, yc + 5]);
    }
  }
  if (hasCY) {
    const xc = Math.min(compact ? 18 : 26, leftmost - 14);
    for (let k = 0; k + 1 < cy.length; k++) {
      const y1 = Y(cy[k + 1]), y2 = Y(cy[k]), t = fmtX(aLfromSI(cy[k + 1] - cy[k])), ym = (y1 + y2) / 2;
      const fits = (y2 - y1) > t.length * FS * 0.61 + 6;
      back.push(S.line(xc, y1, xc, y2, C.ink3, 1) + S.line(xc - 4, y1 + 4, xc + 4, y1 - 4, C.ink3, 1.2) + S.line(xc - 4, y2 + 4, xc + 4, y2 - 4, C.ink3, 1.2) +
        (fits ? `<text x="${r1(xc - 6)}" y="${r1(ym)}" transform="rotate(-90 ${r1(xc - 6)} ${r1(ym)})" text-anchor="middle" font-size="${FS}" fill="${C.ink2}">${esc(t)}</text>` : ''));
      lab.add([xc - FS - 9, y1 - 4, xc + 5, y2 + 4]);
    }
  }
  // ── Rótulos: nudos, N, cargas, reacciones ──
  bNodes.forEach((n, i) => {
    const [x, y] = P(n), u = dirs[i].concat(used[i]);
    // 16 direcciones, de la más despejada (lejos de barras, apoyo y flechas) a la menos
    const cand = [];
    for (let k = 0; k < 16; k++) {
      const a = -Math.PI / 4 + k * Math.PI / 8, d = [Math.cos(a), Math.sin(a)];
      const clr = u.length ? Math.min(...u.map(q => 1 - (q[0] * d[0] + q[1] * d[1]))) : 1 + (k === 0 ? 1 : 0);
      cand.push([clr, around(x, y, 10, d, 1)[0]]);
    }
    cand.sort((p, q) => q[0] - p[0]);
    lab.place(bNodeName(i), C.ink, cand.map(c => c[1]), 650);
  });
  barJobs.forEach(j => {
    const b = bBars[j.i];
    const L = Math.hypot(j.bx - j.ax, j.by - j.ay) || 1, tx = (j.bx - j.ax) / L, ty = (j.by - j.ay) / L;
    let nx = -ty, ny = tx; if (ny > 0 || (Math.abs(ny) < 1e-9 && nx < 0)) { nx = -nx; ny = -ny; }       // normal hacia arriba primero
    const cands = [];
    for (const s of [0.5, 0.36, 0.64, 0.25, 0.75, 0.15, 0.85]) for (const side of [1, -1]) for (const off of [8, 17, 28, 40]) {
      const px = j.ax + (j.bx - j.ax) * s + nx * side * off, py = j.ay + (j.by - j.ay) * s + ny * side * off, dx = nx * side, dy = ny * side;
      cands.push([px, py + (dy > 0.4 ? FS - 2 : dy < -0.4 ? -1 : FS / 2 - 3), dx > 0.35 ? 'start' : dx < -0.35 ? 'end' : 'middle']);
    }
    let t, col;
    if (sd && sh.N) {
      const N = sd.barForces[j.i].N;
      t = j.st === 'nu' ? `N_${j.i + 1} = 0` : lvl ? `N_${j.i + 1} ${fmtSI(aFfromSI(Math.abs(N)))} ${N > 0 ? 'T' : 'C'}` : `N_${j.i + 1} = ${fmtSI(aFfromSI(Math.abs(N)))}${compact ? '' : ' ' + FU} (${N > 0 ? 'T' : 'C'})`;
      col = j.st === 'tr' ? C.tr : j.st === 'co' ? C.co : C.ink3;
    } else { t = String(j.i + 1) + (b.delta ? ' · ΔL' : '') + (bDT(b) ? ' · ΔT' : ''); col = C.ink3; }
    if (lvl >= 2 && sd && sh.N && lab.test(t, cands) > 0) { dropped++; return; }
    lab.place(t, col, cands, sd && sh.N ? 600 : 500);
  });
  loadJobs.forEach(j => lab.place(j.t, C.load, j.c, 600));
  reacJobs.forEach(j => { if (lvl >= 1 && lab.test(j.t, j.c) > 0) { dropped++; return; } lab.place(j.t, C.ink2, j.c, 500); });
  bSchemeOverlaps = lab.overlaps();
  bSchemeDropped = dropped;
  if (dropped) lg.push({ k: 'txt', c: C.ink3, t: 'rótulos que no entran: ver tablas' });
  // ── Caja real del dibujo (flechas y rótulos pueden salir del margen) ──
  let bx0 = 0, by0 = Infinity, bx1 = W, by1 = -Infinity;
  lab.obst.forEach(o => { bx0 = Math.min(bx0, o[0] - 3); bx1 = Math.max(bx1, o[2] + 3); by0 = Math.min(by0, o[1] - 4); by1 = Math.max(by1, o[3] + 4); });
  if (!isFinite(by0)) { by0 = 0; by1 = H; }
  // ── Leyenda ──
  const leg = [];
  H = by1 + 4;
  if (lg.length) {
    let x = bx0 + 8, y = by1 + 18;
    lg.forEach(it => {
      if (x + lw(it) > bx1 - 4 && x > bx0 + 8) { x = bx0 + 8; y += 18; }
      if (it.k !== 'txt') leg.push(`<line x1="${r1(x)}" y1="${r1(y - 4)}" x2="${r1(x + 22)}" y2="${r1(y - 4)}" stroke="${it.c}" stroke-width="${it.k === 'line' ? 3 : 1.6}" ${it.k === 'dash' ? 'stroke-dasharray="5 4"' : ''}/>`);
      leg.push(`<text x="${r1(x + (it.k === 'txt' ? 0 : 28))}" y="${r1(y)}" font-size="${FS - 1}" fill="${C.ink2}">${esc(it.t)}</text>`);
      x += lw(it); H = y + 7;
    });
  }
  const VW = bx1 - bx0, VH = H - by0;
  const svg = `<svg viewBox="${r1(bx0)} ${r1(by0)} ${r1(VW)} ${r1(VH)}" width="${r1(VW)}" height="${r1(VH)}" font-family="${S.FONT}" role="img" aria-label="Esquema de la armadura${sd ? ' con esfuerzos' : ''}">
    ${back.join('')}${body.join('')}${front.join('')}${lab.svg()}${leg.join('')}</svg>`;
  return { svg, H };
}
function bDrawTruss() {
  if (aCurSub !== 'barras') return;
  const host = document.getElementById('bScheme'); if (!host) return;
  const W = host.clientWidth; if (!W) return;
  let out = null;
  // primero más aire; si no alcanza (celular), rótulos más cortos y luego opcionales
  const tries = W < 600 ? [[0, 0], [0, 1], [0, 2], [16, 2]] : [[0, 0], [24, 0], [48, 0], [72, 0], [24, 1], [48, 2]];
  let best = null;
  for (const [ex, lv] of tries) {
    out = bSchemeSVG(W, ex, lv);
    if (!best || bSchemeOverlaps < best.o) best = { out, o: bSchemeOverlaps, d: bSchemeDropped };
    if (!bSchemeOverlaps) break;
  }
  out = best.out; bSchemeOverlaps = best.o; bSchemeDropped = best.d;
  host.innerHTML = out.svg;
  const badge = document.getElementById('bSchemeBadge');
  if (badge) {
    const G = bGrado();
    badge.textContent = !G.n || !G.b ? '—' : G.g < 0 ? 'mecanismo' : G.g ? `hiperestático · grado ${G.g}` : 'isostático';
  }
}

// ── Tab switchers ──────────────────────────────────────────────
// ── Dispatcher ────────────────────────────────────────────────
function aSolve() {
  if(aCurSub==='ejes') eSolve(); else bSolve();
}

// ── Export CSV ────────────────────────────────────────────────
function aExportCSV() {
  if(aCurSub==='ejes') eExportCSV(); else bExportCSV();
}
function eExportCSV() {
  if(!eLastSolveData){ aShowErr('Calculá primero para exportar.'); setTimeout(()=>aShowErr(''),3500); return; }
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
  if(!bLastSolveData){ aShowErr('Calculá primero para exportar.'); setTimeout(()=>aShowErr(''),3500); return; }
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
  if(!solved){ aShowErr('Calculá primero para exportar resultados.'); setTimeout(()=>aShowErr(''),3500); return; }
  const sub = aCurSub==='ejes'
    ? `${eSegs.length} segmento(s) · ${eLoads.length} carga(s)`
    : `${bNodes.length} nudo(s) · ${bBars.length} barra(s) · ${bSupports.length} apoyo(s)`;
  exportResultsPNG({
    title: `MM1 Libre v${APP_VERSION} — Axial FEM (`+(aCurSub==='ejes'?'Ejes':'Barras')+')',
    subtitle: sub,
    accent: TH.c('teal'),
    headerTint: TH.rgba('teal',0.08),
    diagramId: aCurSub==='ejes' ? 'eScheme' : 'bScheme',
    diagramH: (() => { const sv = document.querySelector((aCurSub==='ejes' ? '#eScheme' : '#bScheme') + ' svg'); const vb = sv && (sv.getAttribute('viewBox') || '').split(/\s+/).map(Number); return vb && vb[2] ? Math.round(900 * vb[3] / vb[2]) : 160; })(),
    chartIds: aCurSub==='ejes' ? ['ecN','ecU','ecSig','ecEps'] : [], charts: eCharts,
    metrics: { rowId: aCurSub==='ejes' ? 'eMrow' : 'bMrow', itemSel: '.rs', lblSel: '.rs-l', valSel: '.rs-v', spacing: 170 },
    filename: 'resultados_axial_'+aCurSub+'.png',
  });
}

// ── Save / Load ───────────────────────────────────────────────
function aGetProjectData() {
  return {
    version:APP_VERSION, module:'axial', sub:aCurSub,
    ejes:{ segs:JSON.parse(JSON.stringify(eSegs)), loads:JSON.parse(JSON.stringify(eLoads)), eSid, eLid, bc:eIBC(),
           gaps:[...eGaps], gapA:eGapA, gapB:eGapB, springs:[...eSprings], ifType:[...eIfType], kA:eKAsi, kB:eKBsi,
           n: document.getElementById('eN')?.value || '20' },
    barras:{ nodes:JSON.parse(JSON.stringify(bNodes)), bars:JSON.parse(JSON.stringify(bBars)), supports:JSON.parse(JSON.stringify(bSupports)), loads:JSON.parse(JSON.stringify(bLoads)), bNid, bBid, bSpid, bLid2 },
    units:{ aUnitForce, aUnitLen, aUnitDim, aUnitE, aUnitStress },
  };
}

// Apply a parsed axial project to state + UI. Assumes data is an object.
// quiet: sin marcar resultados para recalcular (main.js, al redibujar con otro tema)
function aApplyProjectData(data, quiet) {
  data = sanitizeProject(data);   // como en Torsión: archivos, enlaces y autoguardado no pueden traer HTML ni ids armados
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return;
  if (!quiet) { _aStale.ejes = !!eLastSolveData; _aStale.barras = !!bLastSolveData; }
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
  coerceNums(bBars, ['E','A','delta','DT','alpha']);
  bNid=br.bNid||0; bBid=br.bBid||0; bSpid=br.bSpid||0; bLid2=br.bLid2||0;
  aRenderUnitPanel();
  eRenderSegs(); eRenderLoads(); eRenderBCFields();
  bRenderNodes(); bRenderBars(); bRenderSupports(); bRenderLoads();
  if(data.sub) switchAxialSub(data.sub);
  aShowErr('');
  if (!quiet && _aStale[aCurSub]) { _aStale[aCurSub] = false; const s = aCurSub; setTimeout(() => aResolveOrClear(s), 30); }
}

function aShareLink() {
  const err = e => { aShowErr('No se pudo copiar el enlace: ' + e.message); setTimeout(() => aShowErr(''), 4000); };
  try { shareProject('axial', aGetProjectData(), 'hdrShareBtn', err); } catch(e) { err(e); }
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
      aPushUndo();                 // lo anterior queda en Deshacer (como en Flexión, enlaces y ejemplos)
      aApplyProjectData(data);
      _aStale[aCurSub] = false;
      setTimeout(() => aResolveOrClear(aCurSub), 50);   // se calcula al abrir, como un enlace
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
  if(aCurSub==='ejes') { eDrawDiagram(); if (eLastSolveData && eSecIdx !== null) eDrawSectionAt(eSecIdx); } else bDrawTruss(bLastSolveData);
}

// ── Discretización (malla.js): adaptador de Axial · Ejes ─────────────────────
function eDiscForced(xN) {
  const n = xN.length - 1, L = xN[n], out = new Map();
  const add = (x, lab, why) => {
    let i = 0; for (let j = 1; j <= n; j++) if (Math.abs(xN[j] - x) < Math.abs(xN[i] - x)) i = j;
    if (Math.abs(xN[i] - x) > 1e-7 * Math.max(1, L)) return;
    if (!out.has(i)) out.set(i, []);
    const arr = out.get(i); if (!arr.some(a => a.lab === lab)) arr.push({ lab, why });
  };
  add(0, 'A', 'extremo A'); add(L, 'B', 'extremo B');
  const ss = eSegs.slice().sort((a, b) => a.xa - b.xa);
  for (let i = 1; i < ss.length; i++) { const t = eIfTypeAt(i - 1); add(+ss[i].xa, `S${i}|S${i + 1}` + (t === 'gap' ? ' Δ' : t === 'spr' ? ' k' : ''), 'unión'); }
  const k = {};
  eLoads.forEach(l => {
    const tag = { pun: 'P', dis: 'q', tri: 'q', temp: 'ΔT' }[l.tipo || 'pun'] || 'q';
    k[tag] = (k[tag] || 0) + 1;
    const lab = tag + _mSub(k[tag]);
    if ((l.tipo || 'pun') === 'pun') add(+l.x || 0, lab, 'carga puntual');
    else { add(Math.max(0, +l.xa || 0), lab, 'borde de carga'); add(Math.min(L, l.xb !== undefined ? +l.xb : L), lab, 'borde de carga'); }
  });
  return out;
}
function _eDiscSeg(e) {
  const d = eLastSolveData, xm = (d.X[e] + d.X[e + 1]) / 2;
  const ss = eSegs.slice().sort((a, b) => a.xa - b.xa);
  const i = Math.max(0, ss.findIndex(s => xm >= s.xa - 1e-12 && xm <= s.xb + 1e-12));
  return { s: ss[i], n: i + 1 };
}
const _eKU = () => aUnitForce + '/' + aUnitLen;
const _eK = k => aFfromSI(k * aLtoSI(1));          // N/m → unidad de fuerza / unidad de longitud
const _eSig = () => { try { const d = aGetProjectData(); return JSON.stringify([d.ejes, d.units]); } catch (e) { return null; } };
const E_MALLA = mallaCrear({
  p: 'e', mobP: 'a', modId: 'moduleAxial', slope: 2,
  xf: v => aLfromSI(v), xu: () => aUnitLen,
  data: () => (aCurSub === 'ejes' ? eLastSolveData : null),
  sig: _eSig,
  sigNoN: () => { try { const d = aGetProjectData(); delete d.ejes.n; return JSON.stringify([d.ejes, d.units]); } catch (e) { return null; } },
  getN: () => eGetN(), nSegs: () => eSegs.length,
  forced: eDiscForced,
  forcedTxt: 'extremo, unión entre segmentos, carga puntual, borde de carga repartida o térmica',
  stripNote: 'alto ∝ √A',
  stripH: e => { const d = eLastSolveData, m = Math.max(...d.Ae_arr); return m > 0 ? Math.sqrt(d.Ae_arr[e] / m) : 1; },
  meshNote: 'Entre los nodos obligatorios, los elementos se reparten según la longitud (≈ elementos/segmento × segmentos). Cada elemento es una barra de EA constante (lineal): u es la incógnita en sus nodos; N, σ y ε se dan en sus dos extremos. En un tramo de sección variable, EA es la del centro del elemento. Tocá un elemento del esquema, de un gráfico o de la tabla.',
  convNote: 'Resuelve la misma pieza con mallas cada vez más finas y muestra cuánto cambian |u| máx, |σ| máx y la reacción en A (o en B si A está libre). La referencia es la malla más fina.',
  exactNote: 'Los resultados no dependen de la malla: con EA constante en cada tramo, el elemento lineal da u exacto en los nodos y N, σ exactos en los extremos de cada elemento. Afinar la malla cambia algo solo en tramos de sección variable.',
  convHint: 'Con sección variable, EA de cada elemento es la del centro: si al duplicar n el error baja a la cuarta parte, la convergencia es de orden 2.',
  elem: e => {
    const d = eLastSolveData, g = _eDiscSeg(e), le = d.X[e + 1] - d.X[e], EA = d.EAe[e];
    const sm = g.s ? eSegSummary(g.s) : { name: '' };
    return [['Sección', `S${g.n} · ${_mEsc(sm.name)}`], ['Rigidez EA', `${_mFmt(aFfromSI(EA))} ${aUnitForce}`], ['k = EA / l<sub>e</sub>', `${_mFmt(_eK(EA / le))} ${_eKU()}`]];
  },
  ends: e => {
    const d = eLastSolveData, t = d.ends;
    return [['u', 'var(--purple)', t.uL[e] * 1e3, t.uR[e] * 1e3, 'mm'],
      ['N', 'var(--blue)', aFfromSI(t.NL[e]), aFfromSI(t.NR[e]), aUnitForce],
      ['σ', 'var(--red)', aStressFromSI(t.sL[e]), aStressFromSI(t.sR[e]), aStressLbl()],
      ['ε', 'var(--teal)', t.eL[e] * 1e6, t.eR[e] * 1e6, 'µε']];
  },
  head: () => [['e', ''], ['nodos', ''], ['x<sub>i</sub>', aUnitLen], ['x<sub>j</sub>', aUnitLen], ['l<sub>e</sub>', aUnitLen], ['EA', aUnitForce],
    ['u<sub>i</sub>', 'mm'], ['u<sub>j</sub>', 'mm'], ['N<sub>i</sub>', aUnitForce], ['N<sub>j</sub>', aUnitForce], ['σ<sub>i</sub>', aStressLbl()], ['σ<sub>j</sub>', aStressLbl()]],
  row: e => {
    const d = eLastSolveData, t = d.ends;
    return [e + 1, `${e + 1}–${e + 2}`, aLfromSI(d.X[e]), aLfromSI(d.X[e + 1]), aLfromSI(d.X[e + 1] - d.X[e]), aFfromSI(d.EAe[e]),
      t.uL[e] * 1e3, t.uR[e] * 1e3, aFfromSI(t.NL[e]), aFfromSI(t.NR[e]), aStressFromSI(t.sL[e]), aStressFromSI(t.sR[e])];
  },
  csvName: 'malla_axial.csv', csvConv: 'convergencia_axial.csv',
  csvHead: () => ['elemento', 'nodos', `x_i [${aUnitLen}]`, `x_j [${aUnitLen}]`, `le [${aUnitLen}]`, `EA [${aUnitForce}]`, 'u_i [mm]', 'u_j [mm]',
    `N_i [${aUnitForce}]`, `N_j [${aUnitForce}]`, `sigma_i [${aStressLbl()}]`, `sigma_j [${aStressLbl()}]`],
  charts: () => eCharts,
  chartIds: ['ecN', 'ecU', 'ecSig', 'ecEps'],
  pointIds: ['ecN', 'ecSig', 'ecEps'],
  fineIds: ['ecU', 'ecN', 'ecSig'],
  core: n => { const c = eSolve({ headless: true, n }); return c || { err: eHeadlessErr || 'No se pudo resolver.' }; },
  fineSeries: (id, c) => {
    const t = c.ends, pts = [];
    if (id === 'ecU') t.uPts.forEach(q => pts.push({ x: q.x, y: q.y * 1e3 }));
    else for (let e = 0; e < c.nEl; e++) {
      const a = id === 'ecN' ? aFfromSI(t.NL[e]) : aStressFromSI(t.sL[e]), b = id === 'ecN' ? aFfromSI(t.NR[e]) : aStressFromSI(t.sR[e]);
      pts.push({ x: c.X[e], y: a }, { x: c.X[e + 1], y: b });
    }
    return pts;
  },
  conv: [
    { k: 'u', lab: '|u| máx', csv: 'u_max', unit: () => 'mm', val: c => Math.max(...c.ends.uPts.map(q => Math.abs(q.y))), show: v => v * 1e3, col: 'purple', plot: true },
    { k: 's', lab: '|σ| máx', csv: 'sigma_max', unit: () => aStressLbl(), val: c => Math.max(...c.ends.sL.map(Math.abs), ...c.ends.sR.map(Math.abs)), show: v => aStressFromSI(v), col: 'red', plot: true },
    { k: 'R', lab: 'R', csv: 'R', unit: () => aUnitForce, val: c => (c.reacA !== null && c.reacA !== undefined ? c.reacA : (c.reacB || 0)), show: v => aFfromSI(v), col: 'blue', plot: false },
  ],
  redraw: () => { if (aCurSub === 'ejes' && eLastSolveData) eDrawDiagram(); },
  onSelect: e => { try { eDrawSectionAt(e); } catch (err) { console.warn(err); } },
});
