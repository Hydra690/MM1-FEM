// ══════════════════════════════════════════════════════════════
// shared.js — Utilidades comunes para Torsión y Flexión FEM
// Contenido:
//   · Factores de unidad canónicos + estado de unidades de Torsión + conversión
//   · parseSci, fmtSciPreview, sciField, initSciBadges
//   · evalExpr
//   · luSolve
//   · fmtVal
// ══════════════════════════════════════════════════════════════
// ── UNIT SYSTEM ───────────────────────────────────────────────
// All internal calculations are ALWAYS in SI: N, m, Pa, rad
// The unit system only affects INPUT display labels and OUTPUT display values.
//
// Conversion: userValue * toSI_force gives Newtons
//             userValue * toSI_moment gives N·m
//             userValue * toSI_stress gives Pa (G input)
//             userValue * toSI_springK gives N·m/rad
//
// For display: SIvalue / fromSI_xxx gives user units

// ── VERSIÓN DE LA APP ─────────────────────────────────────────
// Única fuente para los archivos guardados, títulos de exportación y
// enlaces. En index.html (título, .ver y pie del manual) va escrita a mano:
// al cambiarla, actualizar los tres lugares (tests/etapa7 lo verifica).
const APP_VERSION = '4.0';

// ── CANONICAL UNIT FACTORS (single source of truth) ──────────
// Every module's unit selectors reference these constants instead of
// re-hardcoding the magic numbers, so the conversions can never drift apart.
const KGF_TO_N     = 9.80665;    // 1 kgf      → N
const TF_TO_N      = 9806.65;    // 1 tf       → N  (= 1000 kgf)
const KGFCM2_TO_PA = 98066.5;    // 1 kgf/cm²  → Pa
const TFCM2_TO_PA  = 98066500;   // 1 tf/cm²   → Pa

const FORCE_TO_N = { N: 1, kN: 1e3, kgf: KGF_TO_N, tf: TF_TO_N };  // → N
const LEN_TO_M   = { m: 1, cm: 0.01, mm: 0.001 };                  // → m

let currentUnits = {};  // built by tBuildUnits() on init (see main.js)

// ── TORSION INDEPENDENT UNIT STATE ───────────────────────────
let tUnitTorque = 'kNm';   // 'Nm'|'kNm'|'kgfm'|'tfm'
let tUnitG      = 'GPa';   // 'GPa'|'MPa'|'kgcm2'|'tcm2'
let tUnitStress = 'MPa';   // 'MPa'|'kPa'|'kgcm2'|'tcm2'

const _tTorqueCfg = {
  Nm:   { toSI:1,          fromSI:1,            unit:'N\u00b7m',   unitPerLen:'N\u00b7m/m',   unitK:'N\u00b7m/rad',   unitGJ:'N\u00b7m\u00b2',   fromSI_GJ:1,         defK:1000 },
  kNm:  { toSI:1e3,        fromSI:1e-3,         unit:'kN\u00b7m',  unitPerLen:'kN\u00b7m/m',  unitK:'kN\u00b7m/rad',  unitGJ:'kN\u00b7m\u00b2',  fromSI_GJ:1e-3,      defK:1 },
  kgfm: { toSI:KGF_TO_N,    fromSI:1/KGF_TO_N,    unit:'kgf\u00b7m', unitPerLen:'kgf\u00b7m/m', unitK:'kgf\u00b7m/rad', unitGJ:'kgf\u00b7m\u00b2', fromSI_GJ:1/KGF_TO_N, defK:102 },
  tfm:  { toSI:TF_TO_N,    fromSI:1/TF_TO_N,    unit:'tf\u00b7m',  unitPerLen:'tf\u00b7m/m',  unitK:'tf\u00b7m/rad',  unitGJ:'tf\u00b7m\u00b2',  fromSI_GJ:1/TF_TO_N, defK:0.1 },
};
const _tGCfg = {
  GPa:   { toSI:1e9,       fromSI:1e-9,       unit:'GPa',       defG:79.3 },
  MPa:   { toSI:1e6,       fromSI:1e-6,       unit:'MPa',       defG:79300 },
  kgcm2: { toSI:KGFCM2_TO_PA,   fromSI:1/KGFCM2_TO_PA,  unit:'kgf/cm\u00b2', defG:+(79.3e9/KGFCM2_TO_PA).toFixed(0) },
  tcm2:  { toSI:TFCM2_TO_PA,  fromSI:1/TFCM2_TO_PA, unit:'tf/cm\u00b2',  defG:+(79.3e9/TFCM2_TO_PA).toFixed(3) },
};
const _tStressCfg = {
  MPa:   { fromSI:1e-6,       unit:'MPa' },
  kPa:   { fromSI:1e-3,       unit:'kPa' },
  kgcm2: { fromSI:1/KGFCM2_TO_PA,  unit:'kgf/cm\u00b2' },
  tcm2:  { fromSI:1/TFCM2_TO_PA, unit:'tf/cm\u00b2' },
};

function tBuildUnits() {
  const tc = _tTorqueCfg[tUnitTorque];
  const gc = _tGCfg[tUnitG];
  const sc = _tStressCfg[tUnitStress];
  currentUnits = {
    id: `${tUnitTorque}_${tUnitG}_${tUnitStress}`,
    label: `${tc.unit} · ${gc.unit} · ${sc.unit}`,
    toSI_moment:       tc.toSI,
    toSI_momentPerLen: tc.toSI,
    toSI_G:            gc.toSI,
    toSI_springK:      tc.toSI,
    fromSI_moment:     tc.fromSI,
    fromSI_momentPerLen: tc.fromSI,
    fromSI_G:          gc.fromSI,
    fromSI_springK:    tc.fromSI,
    fromSI_stress:     sc.fromSI,
    fromSI_GJ:         tc.fromSI_GJ,
    unitMoment:        tc.unit,
    unitMomentPerLen:  tc.unitPerLen,
    unitG:             gc.unit,
    unitSpringK:       tc.unitK,
    unitStress:        sc.unit,
    unitGJ:            tc.unitGJ,
    defaultG:          gc.defG,
    defaultSpringK:    tc.defK,
  };
}

function tRefresh() {
  tBuildUnits();
  tRenderUnitPanel();
  renderBCFields();
  renderSegs();
  renderLoads();
  updateChartUnitLabels();
}

// Cambio de unidad: las cargas, los G y las rigideces de resorte de Torsión se guardan en
// la unidad elegida, así que se convierten para que el problema físico no cambie (antes
// quedaba el mismo número con otra etiqueta: 500 kgf·m pasaba a ser 500 kN·m).
const _uScale = (v, f) => (v === '' || v === undefined || v === null || !isFinite(+v)) ? v : +(+v * f).toPrecision(12);
function _uScaleExpr(e, f) { return (typeof e === 'string' && e.trim()) ? `${+f.toPrecision(12)}*(${e})` : e; }
function _uScaleInput(id, f) {
  const el = document.getElementById(id); if (!el) return;
  const v = parseSci(el.value); if (isFinite(v) && el.value.trim() !== '') el.value = _uScale(v, f);
}
function _tResolveShown() { if (typeof lastSolveData !== 'undefined' && lastSolveData) { try { solve(); } catch (e) {} } }
function tSetUnitTorque(u) {
  if (!isUnitKey(_tTorqueCfg, u)) return;
  const f = _tTorqueCfg[tUnitTorque].toSI / _tTorqueCfg[u].toSI;
  if (f !== 1) {
    loads.forEach(l => {
      if (l.tipo === 'tri') { l.va = _uScale(l.va, f); l.vb = _uScale(l.vb, f); }
      else if (l.tipo === 'pol') l.expr = _uScaleExpr(l.expr, f);
      else l.val = _uScale(l.val, f);
    });
    _uScaleInput('iKA', f); _uScaleInput('iKB', f);
  }
  tUnitTorque = u; tRefresh(); _tResolveShown();
}
function tSetUnitG(u) {
  if (!isUnitKey(_tGCfg, u)) return;
  const f = _tGCfg[tUnitG].toSI / _tGCfg[u].toSI;
  if (f !== 1) segs.forEach(s => { s.G = _uScale(s.G, f); if (s.G2 !== undefined) s.G2 = _uScale(s.G2, f); });
  tUnitG = u; tRefresh(); _tResolveShown();
}
function tSetUnitStress(u) { if (!isUnitKey(_tStressCfg, u)) return; tUnitStress = u; tRefresh(); _tResolveShown(); }

// Collapsible unit panel for the Torsion aside
let _tUnitOpen = false;
function tRenderUnitPanel() {
  const el = document.getElementById('tUnitPanel');
  if (!el) return;
  function uRow(label, opts, cur, fn) {
    const btns = opts.map(([val, lbl]) =>
      `<button class="sec-type-btn${cur===val?' on':''}" onclick="${fn}('${val}')"
        style="font-size:10px;padding:3px 7px;white-space:nowrap">${lbl}</button>`
    ).join('');
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 0;border-bottom:1px solid rgba(var(--txt-rgb),0.04)">
      <span style="font-size:9px;color:var(--txt3);white-space:nowrap;flex-shrink:0">${label}</span>
      <div style="display:flex;gap:3px;flex-wrap:nowrap">${btns}</div></div>`;
  }
  const tc = _tTorqueCfg[tUnitTorque], gc = _tGCfg[tUnitG], sc = _tStressCfg[tUnitStress];
  const curLbl = `${tc.unit} · ${gc.unit} · ${sc.unit}`;
  const body = _tUnitOpen ? `
    <div style="padding:2px 12px 10px;display:flex;flex-direction:column;gap:1px">
      ${uRow('Torque / T dist.',  [['Nm','N\u00b7m'],['kNm','kN\u00b7m'],['kgfm','kgf\u00b7m'],['tfm','tf\u00b7m']], tUnitTorque, 'tSetUnitTorque')}
      ${uRow('M\u00f3dulo G',     [['GPa','GPa'],['MPa','MPa'],['kgcm2','kgf/cm\u00b2'],['tcm2','tf/cm\u00b2']], tUnitG, 'tSetUnitG')}
      ${uRow('Tensi\u00f3n (result.)', [['MPa','MPa'],['kPa','kPa'],['kgcm2','kgf/cm\u00b2'],['tcm2','tf/cm\u00b2']], tUnitStress, 'tSetUnitStress')}
    </div>` : '';
  el.innerHTML = `<div style="border:1px solid var(--brd);border-radius:9px;margin-bottom:8px;overflow:hidden">
    <button onclick="_tUnitOpen=!_tUnitOpen;tRenderUnitPanel()"
      style="width:100%;display:flex;align-items:center;justify-content:space-between;padding:7px 12px;background:rgba(var(--txt-rgb),0.02);border:none;cursor:pointer;font-family:var(--mono);font-size:9px;color:var(--txt3);letter-spacing:.08em;text-transform:uppercase">
      <span>\u2699 Unidades &nbsp;\u00b7&nbsp; <span style="color:var(--acc)">${curLbl}</span></span>
      <span style="font-size:11px;display:inline-block;transform:rotate(${_tUnitOpen?'180deg':'0deg'})">\u25be</span>
    </button>
    ${body}
  </div>`;
}

function updateChartUnitLabels() {
  const u = currentUnits;
  const el = (id,t) => { const e = document.getElementById(id); if(e) e.textContent = t; };
  el('ulQ', u.unitMomentPerLen);
  el('ulT', u.unitMoment);
  el('ulTau', u.unitStress);
  el('ulGJ', u.unitGJ);
}

// Convert from user units to SI (internal)
function u2si_moment(v) { return v * currentUnits.toSI_moment; }
function u2si_momentPerLen(v) { return v * currentUnits.toSI_momentPerLen; }
function u2si_G(v) { return v * currentUnits.toSI_G; }
function u2si_springK(v) { return v * currentUnits.toSI_springK; }

// Convert from SI to user units (display)
function si2u_moment(v) { return v * currentUnits.fromSI_moment; }
function si2u_momentPerLen(v) { return v * currentUnits.fromSI_momentPerLen; }
function si2u_stress(v) { return v * currentUnits.fromSI_stress; }
function si2u_GJ(v) { return v * currentUnits.fromSI_GJ; }
function si2u_springK(v) { return v * currentUnits.fromSI_springK; }

// ── SCIENTIFIC INPUT HELPERS ──────────────────────────────────
// Accepts: 1.5e3  |  5*10^4  |  5×10^4  |  5x10^4  |  plain number
// Returns NaN if unparseable.
function parseSci(raw) {
  if (raw === '' || raw === null || raw === undefined) return NaN;
  const s = String(raw).trim()
    // replace × or x followed by 10 with e notation
    .replace(/[×x\*]\s*10\s*\^\s*(-?\d+)/gi, 'e$1')
    // also handle "10^n" alone with implied × (e.g. "5·10^3" → "5e3")
    .replace(/·\s*10\s*\^\s*(-?\d+)/gi, 'e$1')
    // allow comma as decimal separator
    .replace(/,/g, '.');
  const v = Number(s);
  return isFinite(v) ? v : NaN;
}

function fmtSciPreview(v) {
  if (isNaN(v)) return '?';
  if (v === 0) return '0';
  const abs = Math.abs(v);
  if (abs >= 1e6 || (abs < 1e-3 && abs > 0)) {
    return v.toExponential(2);
  }
  // show up to 4 sig figs
  const s = +v.toPrecision(4);
  return String(s);
}

// Build a scientific-aware text input that stores its parsed value onchange.
// onChangeFn is a JS expression string, e.g. "setSeg(1,'G',__v__)"
// where __v__ gets replaced by the parsed numeric value.
function sciField({label, value, id, dataAttrs='', onChangeFn, min='-Infinity'}) {
  const idAttr = id ? `id="${id}"` : '';
  const valStr = value !== undefined && value !== null ? String(value) : '';
  return `<div class="f">
    <label>${label}</label>
    <div class="sci-wrap">
      <input type="text" class="sci-input" ${idAttr} value="${valStr}" autocomplete="off" spellcheck="false" ${dataAttrs}
        oninput="__sciUpdate(this,${JSON.stringify(min)})"
        onchange="const __v__=parseSci(this.value);if(!isNaN(__v__)){${onChangeFn}}">
      <span class="sci-parsed"></span>
    </div>
  </div>`;
}

// Updates the preview badge inside a sci-wrap
function __sciUpdate(inp, min) {
  const badge = inp.parentElement.querySelector('.sci-parsed');
  if (!badge) return;
  const v = parseSci(inp.value);
  const minV = min === '-Infinity' ? -Infinity : Number(min);
  if (isNaN(v)) {
    badge.textContent = '?';
    badge.className = 'sci-parsed err';
  } else if (v < minV) {
    badge.textContent = '< min';
    badge.className = 'sci-parsed err';
  } else {
    badge.textContent = fmtSciPreview(v);
    badge.className = 'sci-parsed ok';
  }
}

// Initialize all sci badges on page load / re-render
function initSciBadges() {
  document.querySelectorAll('.sci-input').forEach(inp => __sciUpdate(inp, '-Infinity'));
}

// ── SEGMENTS ──────────────────────────────────────────────────

// Whitelisted math helpers/constants available inside user expressions.
// Anything NOT listed here (window, document, constructor, Function, …) is
// rejected, so an `expr` arriving from a shared link or imported JSON can't
// inject arbitrary code through the `Function` constructor below.
const _EXPR_CONSTS = { PI: Math.PI, E: Math.E };
const _EXPR_FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  exp: Math.exp, log: Math.log, log10: Math.log10, log2: Math.log2,
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, sign: Math.sign,
  floor: Math.floor, ceil: Math.ceil, round: Math.round,
  min: Math.min, max: Math.max, pow: Math.pow,
};
const _EXPR_VARS = new Set(['x', 'L']);
const _EXPR_ARG_NAMES = ['x', 'L', ...Object.keys(_EXPR_CONSTS), ...Object.keys(_EXPR_FUNCS)];
const _EXPR_CACHE = new Map();   // sanitized expr → compiled function (or null if invalid)

function _compileExpr(expr) {
  if (_EXPR_CACHE.has(expr)) return _EXPR_CACHE.get(expr);
  let fn = null;
  // Normalize power operator ^ → **
  const s = expr.replace(/\^/g, '**');
  // Strip numeric literals (incl. 1e3 / 1.5E-2) so their letters don't look
  // like identifiers, then ensure every remaining identifier is whitelisted.
  const sNoNum = s.replace(/(\d+\.?\d*|\.\d+)([eE][+\-]?\d+)?/g, ' ');
  const ids = sNoNum.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || [];
  // hasOwn (no "in"): con "in" pasaban también los nombres heredados de Object.prototype
  // (constructor, toString, __proto__…), y constructor.constructor es Function.
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const idsOk = ids.every(id => _EXPR_VARS.has(id) || own(_EXPR_CONSTS, id) || own(_EXPR_FUNCS, id));
  // Reject any character outside the safe arithmetic set.
  const charsOk = !/[^0-9A-Za-z_$.\s+\-*/(),]/.test(s);
  if (idsOk && charsOk) {
    try {
      fn = Function(..._EXPR_ARG_NAMES, '"use strict";return(' + s + ')');
    } catch (e) { fn = null; }
  }
  _EXPR_CACHE.set(expr, fn);
  return fn;
}

function evalExpr(expr, x, L) {
  if (typeof expr !== 'string') return NaN;
  const fn = _compileExpr(expr);
  if (!fn) return NaN;
  try {
    const v = fn(x, L, ...Object.values(_EXPR_CONSTS), ...Object.values(_EXPR_FUNCS));
    return typeof v === 'number' && isFinite(v) ? v : NaN;
  } catch (e) {
    return NaN;
  }
}

// getGJ(x, L) y qAt(x, L) de Torsión están en torsion.js (acá había una copia vieja, sin
// la carga triangular, que torsion.js tapaba al cargarse después).

// ── PROJECT IMPORT VALIDATION ─────────────────────────────────
// Imported JSON arrives from untrusted files / shared links. These helpers
// guard against malformed data corrupting module state (they do NOT deep-check
// the physics — solvers validate that separately before computing).
// Which module a project file belongs to. New files carry "module"; files
// saved before that field existed are recognised by their shape.
const MODULE_NAMES = { torsion: 'Torsión', flexion: 'Flexión', axial: 'Axial' };
function detectModule(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return null;
  if (typeof data.module === 'string') return data.module;
  if (data.ejes || data.barras) return 'axial';
  if (Array.isArray(data.supports)) return 'flexion';
  if (Array.isArray(data.segs)) return 'torsion';
  return null;
}
// '' when the file fits module `want`, otherwise a message for the user.
function moduleMismatch(data, want) {
  const m = detectModule(data);
  if (m === null || m === want) return '';
  const name = MODULE_NAMES[m];
  return name ? `Este archivo es un proyecto de ${name}. Abrilo desde el módulo ${name}.`
              : `Este archivo es de otro módulo (${m}).`;
}
// Unit codes read from files/links: accept only the table's own keys
// (a plain lookup would also accept "constructor", "toString", …).
function isUnitKey(tbl, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(tbl, k); }

// ── VALIDACIÓN ANTES DE RESOLVER ──────────────────────────────
// Los solvers usaban valores por defecto en silencio (d = 0 → 5 cm) o aceptaban datos que
// dan resultados sin sentido (G < 0, carga fuera del elemento). Estas funciones devuelven
// un mensaje claro ('' si está todo bien).
const isNum = v => v !== '' && v !== null && v !== undefined && typeof v !== 'boolean' && isFinite(+v);
// spec: [[campo, etiqueta, tipo]] · tipo 'req' (obligatorio > 0), 'pos' (> 0 si está), 'nonneg' (≥ 0 si está)
function vFields(obj, spec, prefix) {
  for (const [k, lab, kind] of spec) {
    const v = obj[k];
    if (v === undefined || v === null || v === '') { if (kind === 'req') return `${prefix}: falta ${lab}.`; continue; }
    if (!isNum(v)) return `${prefix}: ${lab} no es un número válido.`;
    if (kind === 'nonneg' ? +v < 0 : !(+v > 0)) return `${prefix}: ${lab} debe ser ${kind === 'nonneg' ? 'mayor o igual que 0' : 'mayor que 0'}.`;
  }
  return '';
}
// Números finitos (cualquier signo) en los campos que estén presentes.
function vFinite(obj, keys, prefix) {
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '' && !isNum(obj[k])) return `${prefix}: el valor de "${k}" no es un número válido.`;
  return '';
}
// Posición puntual dentro de [0, L]; fx(x) da el texto de x con su unidad.
function vPoint(x, L, prefix, fx = v => `${(+v).toFixed(3)} m`) {
  if (!isNum(x)) return `${prefix}: la posición x no es un número válido.`;
  const tol = 1e-6 * L;
  if (+x < -tol || +x > L + tol) return `${prefix}: x = ${fx(+x)} está fuera del elemento [0, ${fx(L)}].`;
  return '';
}
// Tramo [xa, xb] dentro de [0, L] y con xb > xa.
function vSpan(l, L, prefix, fx = v => `${(+v).toFixed(3)} m`) {
  if (!isNum(l.xa) || !isNum(l.xb)) return `${prefix}: x inicio y x fin deben ser números.`;
  const tol = 1e-6 * L, xa = +l.xa, xb = +l.xb;
  if (!(xb - xa > tol)) return `${prefix}: x fin debe ser mayor que x inicio.`;
  if (xa < -tol || xb > L + tol) return `${prefix}: el tramo [${fx(xa)}, ${fx(xb)}] se sale del elemento [0, ${fx(L)}].`;
  return '';
}
// Número de elementos de un <input>: entero entre el mínimo del campo y un tope (1000 por
// defecto); si hubo que corregirlo, el campo muestra el valor usado. (n = 5000 colgaba Torsión.)
// hi: tope duro (por tiempo de cálculo); puede superar el max del campo, que solo guía las flechitas.
function clampN(el, def, hi = 1000) {
  if (!el) return def;
  const lo = +el.min || 1;
  let n = parseInt(el.value);
  if (!isFinite(n)) n = def;
  n = Math.max(lo, Math.min(hi, n));
  if (String(n) !== String(el.value).trim()) el.value = n;
  return n;
}
// <select>: solo acepta un valor que sea una de sus opciones (un código desconocido
// dejaba el select vacío y el solver sin apoyos).
function setSelectIf(el, v) {
  if (el && v !== undefined && v !== null && [...el.options].some(o => o.value === String(v))) { el.value = String(v); return true; }
  return false;
}
// Campos numéricos escritos como texto en un archivo: se pasan a número (NaN si no lo son),
// así la interfaz no se rompe al dibujarlos y la validación los informa.
function coerceNums(arr, keys) {
  arr.forEach(o => keys.forEach(k => { if (typeof o[k] === 'string' && k in o) o[k] = o[k].trim() === '' ? o[k] : +o[k]; }));
}

// Un proyecto llega de un archivo, de un enlace compartido o del almacenamiento local: es
// texto de terceros. Partes de él se escriben en el HTML (ids en onclick="…(id)", la
// expresión de una carga en un <textarea>), así que un enlace armado a mano podía ejecutar
// código en la página de quien lo abriera. Esta función devuelve una copia limpia:
//  · ids y referencias (id, nodeId, nA, nB, contadores) → números; un id no entero se reemplaza
//  · todo texto pierde los caracteres < > " ' ` & \ (ningún dato válido los usa)
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const _ID_KEYS = new Set(['id', 'nodeId', 'nA', 'nB', 'sid', 'lid', 'spid', 'eSid', 'eLid', 'bNid', 'bBid', 'bSpid', 'bLid2']);
function sanitizeProject(data) {
  if (data === null || typeof data !== 'object') return data;
  const clean = v => {
    if (typeof v === 'string') return v.replace(/[<>"'`&\\]/g, '');
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === 'object') {
      const o = {};
      for (const [k, x] of Object.entries(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        o[k] = _ID_KEYS.has(k) && x !== null && x !== undefined ? +x : clean(x);
      }
      return o;
    }
    return v;
  };
  const out = clean(data);
  // ids de cada lista: enteros y únicos (los inválidos o repetidos reciben uno nuevo)
  const fixIds = arr => {
    if (!Array.isArray(arr)) return;
    const seen = new Set(); let next = 1 + Math.max(0, ...arr.map(o => (o && Number.isInteger(o.id)) ? o.id : 0));
    arr.forEach(o => { if (!o || typeof o !== 'object') return; if (!Number.isInteger(o.id) || seen.has(o.id)) o.id = next++; seen.add(o.id); });
  };
  const walk = v => { if (Array.isArray(v)) { fixIds(v); v.forEach(walk); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(out);
  return out;
}

function validateImport(data, arrayKeys) {
  if (data === null || typeof data !== 'object' || Array.isArray(data))
    return 'El archivo no contiene un proyecto válido (se esperaba un objeto JSON).';
  for (const k of (arrayKeys || [])) {
    if (data[k] !== undefined && !Array.isArray(data[k]))
      return `Campo "${k}" inválido: se esperaba una lista.`;
  }
  return '';
}
// Returns obj[key] as an array of plain objects, filtering out anything that
// isn't an object so a malformed entry can't slip into state.
function safeObjArray(obj, key) {
  const arr = obj && obj[key];
  return Array.isArray(arr) ? arr.filter(o => o && typeof o === 'object') : [];
}

// ── DOWNLOAD / CSV HELPERS ────────────────────────────────────
// Trigger a client-side file download from in-memory text.
function downloadText(filename, text, mime) {
  const blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
// Build CSV text (CRLF rows) from a header array and rows of values, quoting
// any field that contains a comma, quote or newline.
function toCSV(header, rows) {
  const esc = v => {
    const s = (v === null || v === undefined) ? '' : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [header, ...rows].map(r => r.map(esc).join(',')).join('\r\n');
}

// ── LOCALSTORAGE AUTOSAVE ─────────────────────────────────────
// Best-effort persistence so an accidental refresh/close doesn't lose the model.
// All calls are guarded: private-mode / disabled storage just no-ops.
const LS_PREFIX = 'mm1fem:';
function lsSave(key, obj) {
  try { localStorage.setItem(LS_PREFIX + key, JSON.stringify(obj)); } catch (e) {}
}
function lsLoad(key) {
  try { const s = localStorage.getItem(LS_PREFIX + key); return s ? JSON.parse(s) : null; }
  catch (e) { return null; }
}
function lsClear(key) {
  try { localStorage.removeItem(LS_PREFIX + key); } catch (e) {}
}

// ── SHARE LINK (compressed project in the URL hash) ───────────
// The project JSON is compressed with deflate (zlib format, same as Python's
// zlib.compress) and written as base64url without padding:
//   #tz=… (Torsión) · #fz=… (Flexión) · #az=… (Axial)
// Compression keeps the link short enough to fit in the QR printed on the
// exported A4 sheet (≈ 350–650 characters instead of 1 000–1 600).
const SHARE_KEYS = { torsion: 'tz', flexion: 'fz', axial: 'az' };

function _b64urlFromBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function _bytesFromB64url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function _pipeBytes(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}
function shareCompressionSupported() {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}
// Returns a Promise<string> with the full share URL.
async function buildShareLink(module, data) {
  if (!shareCompressionSupported()) throw new Error('este navegador no permite comprimir el enlace; actualizalo');
  const json = new TextEncoder().encode(JSON.stringify(data));
  const z = await _pipeBytes(json, new CompressionStream('deflate'));
  return location.origin + location.pathname + '#' + SHARE_KEYS[module] + '=' + _b64urlFromBytes(z);
}
// Decodes the hash payload of a share link into the project object.
// Tope de 2 MB al descomprimir: un enlace armado a mano (texto muy repetido) podría
// inflarse a cientos de MB y colgar la pestaña. Un proyecto real ocupa unos pocos kB.
const SHARE_MAX_BYTES = 2 * 1024 * 1024;
async function decodeSharePayload(payload) {
  const z = _bytesFromB64url(payload);
  const reader = new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const parts = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > SHARE_MAX_BYTES) { reader.cancel(); throw new Error('enlace demasiado grande'); }
    parts.push(value);
  }
  const json = new Uint8Array(total); let o = 0;
  for (const p of parts) { json.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(json));
}
// Reads location.hash → { module, data } or null if there is no share link.
// Throws if the hash looks like a share link but cannot be decoded.
async function readShareHash() {
  const m = /^#(tz|fz|az)=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (!m) return null;
  const module = { tz: 'torsion', fz: 'flexion', az: 'axial' }[m[1]];
  try { return { module, data: await decodeSharePayload(m[2]) }; }
  catch (e) { e.shareModule = module; throw e; }
}
// Builds the link and copies it. The clipboard write starts inside the click
// (ClipboardItem with a promise) so Safari does not reject it for having
// lost the user gesture while compressing.
function shareProject(module, data, btnId, onErr) {
  const urlP = buildShareLink(module, data);
  let copyP;
  try {
    if (typeof ClipboardItem === 'function' && navigator.clipboard && navigator.clipboard.write) {
      const item = new ClipboardItem({ 'text/plain': urlP.then(u => new Blob([u], { type: 'text/plain' })) });
      copyP = navigator.clipboard.write([item]).catch(() => urlP.then(u => navigator.clipboard.writeText(u)));
    } else {
      copyP = urlP.then(u => navigator.clipboard.writeText(u));
    }
  } catch (e) {
    copyP = urlP.then(u => navigator.clipboard.writeText(u));
  }
  return copyP.then(() => {
    const btn = btnId && document.getElementById(btnId);
    const lbl = btn && (btn.querySelector('.lbl') || btn);
    if (lbl) { const orig = lbl.dataset.orig || lbl.textContent; lbl.dataset.orig = orig; lbl.textContent = 'Enlace copiado ✓'; btn.classList.add('done');
               setTimeout(() => { lbl.textContent = orig; btn.classList.remove('done'); }, 1800); }
  }).catch(e => { if (onErr) onErr(e); });
}

// ── RESULTS PNG EXPORT ────────────────────────────────────────
// Composites a header + optional diagram canvas + result chart canvases into a
// single PNG and downloads it. Shared by all three modules' export buttons.
//   opts: { title, subtitle, accent, headerTint, diagramId, diagramH,
//           chartIds, charts, metrics:{rowId,itemSel,lblSel,valSel,spacing}, filename }
async function exportResultsPNG(opts) {
  const { title, subtitle, accent = TH.c('acc'), headerTint,
          diagramId, diagramH = 150, chartIds = [], charts = {}, metrics, filename } = opts;
  const BG = TH.c('bg'), BG2 = TH.c('bg2'), BG3 = TH.c('bg3');
  const W = 900, PAD = 24, CHART_H = 190, GAP = 8;
  const HEADER = metrics ? 90 : 80;
  const visibleCharts = chartIds.filter(id => {
    const el = document.getElementById(id);
    return el && el.offsetParent !== null && charts[id];
  });
  const totalH = HEADER + (diagramId ? diagramH + GAP : 0) + visibleCharts.length * (CHART_H + GAP) + PAD;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = BG;  ctx.fillRect(0, 0, W, totalH);
  ctx.fillStyle = BG2; ctx.fillRect(0, 0, W, HEADER);
  if (headerTint) { ctx.fillStyle = headerTint; ctx.fillRect(0, 0, W, HEADER); }
  ctx.fillStyle = accent;
  ctx.font = 'bold 17px "Geist Mono", monospace';
  ctx.fillText(title, PAD, 30);
  if (subtitle) {
    ctx.font = '11px "Geist Mono", monospace';
    ctx.fillStyle = TH.c('txt3');
    ctx.fillText(subtitle, PAD, 52);
  }
  if (metrics) {
    const mRow = document.getElementById(metrics.rowId);
    if (mRow) {
      const sp = metrics.spacing || 150;
      let mx = PAD, my = 70;
      ctx.font = '10px "Geist Mono", monospace';
      mRow.querySelectorAll(metrics.itemSel).forEach(m => {
        const lbl = m.querySelector(metrics.lblSel)?.textContent || '';
        const val = (m.querySelector(metrics.valSel)?.textContent || '').trim();
        ctx.fillStyle = TH.c('txt3'); ctx.fillText(lbl + ':', mx, my);
        ctx.fillStyle = TH.c('txt'); ctx.fillText(val, mx + ctx.measureText(lbl + ':  ').width, my);
        mx += sp;
        if (mx > W - sp) { mx = PAD; my += 16; }
      });
    }
  }
  let y = HEADER;
  if (diagramId) {
    const cv = document.getElementById(diagramId);
    if (cv) {
      ctx.fillStyle = BG3; ctx.fillRect(0, y, W, diagramH);
      const sv = cv.tagName === 'CANVAS' ? null : cv.querySelector('svg');
      try {
        if (sv) {                                        // esquema SVG: se escala al ancho sin deformarlo
          const vb = (sv.getAttribute('viewBox') || '').split(/\s+/).map(Number);
          const h = vb.length === 4 && vb[2] ? Math.min(diagramH, W * vb[3] / vb[2]) : diagramH;
          const w = vb.length === 4 && vb[3] ? h * vb[2] / vb[3] : W;
          ctx.drawImage(await DGChart.svgToImage(sv, w, h), (W - w) / 2, y + (diagramH - h) / 2, w, h);
        } else ctx.drawImage(cv, 0, y, W, diagramH);
      } catch (e) { console.warn('No se pudo exportar el esquema', e); }
      y += diagramH + GAP;
    }
  }
  for (const id of visibleCharts) {
    const ch = charts[id];
    if (!ch) continue;
    ctx.fillStyle = BG3; ctx.fillRect(0, y, W, CHART_H);
    try {
      // los diagramas son SVG (js/draw.js): se pasan a imagen antes de copiarlos
      const im = ch.toImage ? await ch.toImage(W, CHART_H) : document.getElementById(id);
      if (im) ctx.drawImage(im, 0, y, W, CHART_H);
    } catch (e) { console.warn('No se pudo exportar el diagrama', id, e); }
    y += CHART_H + GAP;
  }
  const a = document.createElement('a');
  a.download = filename;
  a.href = canvas.toDataURL('image/png');
  a.click();
}

// ── GENERIC UNDO/REDO MANAGER ─────────────────────────────────
// Parameterised by a snapshot() → string and restore(string). Mirrors the
// flexion undo behaviour: push() before destructive ops, trackEdit() (debounced)
// for field edits, undo()/redo() walk the stacks. updateUI(canUndo,canRedo)
// is called whenever the stacks change.
function createUndoManager({ snapshot, restore, updateUI, max = 60 }) {
  const undoStack = [], redoStack = [];
  let preEdit = null, timer = null;
  const refresh = () => { if (updateUI) updateUI(undoStack.length > 0, redoStack.length > 0); };
  const pushSnap = snap => {
    undoStack.push(snap);
    if (undoStack.length > max) undoStack.shift();
    redoStack.length = 0;
    refresh();
  };
  // Una edición de campo guarda su paso recién a los 900 ms: si antes llega otro paso o un
  // Deshacer, primero se guarda el pendiente (si no, entraba tarde y desordenaba la pila).
  const flush = () => { if (preEdit) { clearTimeout(timer); pushSnap(preEdit); preEdit = null; } };
  return {
    push() { flush(); pushSnap(snapshot()); },
    trackEdit() {
      if (!preEdit) preEdit = snapshot();
      clearTimeout(timer);
      timer = setTimeout(flush, 900);
    },
    undo() {
      flush();
      if (!undoStack.length) return;
      redoStack.push(snapshot());
      restore(undoStack.pop());
      refresh();
    },
    redo() {
      if (!redoStack.length) return;
      undoStack.push(snapshot());
      restore(redoStack.pop());
      refresh();
    },
    clear() { clearTimeout(timer); preEdit = null; undoStack.length = 0; redoStack.length = 0; refresh(); },
    refresh,
  };
}

// Pivote despreciable frente a la escala de su fila → sistema singular (mecanismo).
// Antes la tolerancia era absoluta (1e-15) y, con rigideces del orden de 1e8, un mecanismo
// dejaba pivotes de ~1e-8 por redondeo: se "resolvía" y mostraba números sin sentido.
// Mecanismos medidos: |pivote|/escala ≤ 4e-15; casos válidos (batería): ≥ 5e-6.
const PIVOT_REL = 1e-12;
function luSolve(A, b) {
  const n = b.length, M = A.map(r => [...r]), x = [...b];
  const sc = M.map(r => { let m = 0; for (const v of r) { const a = Math.abs(v); if (a > m) m = a; } return m; });
  for (let i = 0; i < n; i++) {
    let mx = Math.abs(M[i][i]), mi = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(M[k][i]) > mx) {
        mx = Math.abs(M[k][i]);
        mi = k;
      }
    }
    [M[i], M[mi]] = [M[mi], M[i]];
    [x[i], x[mi]] = [x[mi], x[i]];
    [sc[i], sc[mi]] = [sc[mi], sc[i]];
    if (!(Math.abs(M[i][i]) > Math.max(1e-300, PIVOT_REL * sc[i]))) return null;
    for (let k = i + 1; k < n; k++) {
      const f = M[k][i] / M[i][i];
      for (let j = i; j < n; j++) M[k][j] -= f * M[i][j];
      x[k] -= f * x[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) x[i] -= M[i][j] * x[j];
    x[i] /= M[i][i];
  }
  return x;
}

// Sistema tridiagonal simétrico por el algoritmo de Thomas, O(n): d = diagonal,
// o[i] = A[i][i+1] = A[i+1][i]. null si un pivote es despreciable (mecanismo).
function triSolve(d, o, b) {
  const n = d.length, c = new Float64Array(n), x = new Float64Array(n);
  const scale = i => Math.max(Math.abs(d[i]), i > 0 ? Math.abs(o[i - 1]) : 0, i < n - 1 ? Math.abs(o[i]) : 0);
  let m = d[0];
  if (!(Math.abs(m) > Math.max(1e-300, PIVOT_REL * scale(0)))) return null;
  c[0] = n > 1 ? o[0] / m : 0; x[0] = b[0] / m;
  for (let i = 1; i < n; i++) {
    m = d[i] - o[i - 1] * c[i - 1];
    if (!(Math.abs(m) > Math.max(1e-300, PIVOT_REL * scale(i)))) return null;
    c[i] = i < n - 1 ? o[i] / m : 0;
    x[i] = (b[i] - o[i - 1] * x[i - 1]) / m;
  }
  for (let i = n - 2; i >= 0; i--) x[i] -= c[i] * x[i + 1];
  return Array.from(x);
}

// Banded LU solver — O(n·bw²) vs O(n³) for dense LU.
// Safe for symmetric positive-definite systems (no pivoting needed).
// Storage: KB[i] is Float64Array(2*bw+1) where KB[i][bw+k] = A[i][i+k] for k in [-bw,bw].
// relTol > 0: además, pivote despreciable frente a la escala de su fila → null (mecanismo).
function bandedSolve(bw, KB, b, relTol = 0) {
  const n = b.length, bw2 = 2 * bw;
  const L = KB.map(r => new Float64Array(r));
  const x = new Float64Array(b);
  const sc = relTol > 0 ? L.map(r => { let m = 0; for (const v of r) { const a = Math.abs(v); if (a > m) m = a; } return m; }) : null;
  for (let i = 0; i < n; i++) {
    const diag = L[i][bw];
    if (Math.abs(diag) < 1e-15) return null;
    if (sc && !(Math.abs(diag) > relTol * sc[i])) return null;
    const iEnd = Math.min(i + bw, n - 1);
    for (let k = i + 1; k <= iEnd; k++) {
      const f = L[k][bw - (k - i)] / diag;
      if (f === 0) continue;
      const jEnd = Math.min(i + bw, n - 1);   // L[i] only stores up to i+bw
      for (let j = i; j <= jEnd; j++) {
        const offK = bw + j - k;
        if (offK >= 0) L[k][offK] -= f * L[i][bw + j - i];
      }
      x[k] -= f * x[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    const iEnd = Math.min(i + bw, n - 1);
    for (let j = i + 1; j <= iEnd; j++) x[i] -= L[i][bw + j - i] * x[j];
    x[i] /= L[i][bw];
  }
  return Array.from(x);
}

function fmtVal(v, dec) {
  if (Math.abs(v) >= 1000) return v.toFixed(dec > 1 ? 1 : dec);
  if (Math.abs(v) >= 100) return v.toFixed(dec > 2 ? 2 : dec);
  return v.toFixed(dec);
}

// Número en formato SI para mostrar: 4 cifras significativas, coma decimal,
// miles separados con espacio fino y signo menos tipográfico (−).
// dec fija la cantidad de decimales (p. ej. cotas en m con 2). Ver CLAUDE.md.
function fmtSI(v, sig = 4, dec = null) {
  v = +v;
  if (!isFinite(v)) return '—';
  const av = Math.abs(v);
  if (dec === null && av !== 0 && (av < 1e-4 || av >= 1e7)) {     // muy chico o muy grande: m·10ⁿ
    const e = Math.floor(Math.log10(av)), sup = '⁰¹²³⁴⁵⁶⁷⁸⁹';
    const ex = String(Math.abs(e)).split('').map(c => sup[+c]).join('');
    return fmtSI(v / Math.pow(10, e), sig) + '·10' + (e < 0 ? '⁻' : '') + ex;
  }
  const auto = dec === null;
  if (auto) dec = v === 0 ? 0 : Math.min(8, Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(v)))));
  let a = Math.abs(v).toFixed(dec);
  // al redondear puede ganar una cifra (999,99 → 1000,0): se quita un decimal para seguir en «sig» cifras
  if (auto && dec > 0 && v !== 0 && +a >= Math.pow(10, Math.floor(Math.log10(Math.abs(v))) + 1)) a = Math.abs(v).toFixed(dec - 1);
  let [i, f] = a.split('.');
  if (i.length > 4) i = i.replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
  const neg = v < 0 && +a !== 0;
  return (neg ? '\u2212' : '') + i + (f ? ',' + f : '');
}

// Posiciones: 4 cifras sin ceros finales (1,25 · 0,3125 · 0)
function fmtX(v) {
  const t = fmtSI(v, 4);
  return /,/.test(t) && !/·10/.test(t) ? t.replace(/0+$/, '').replace(/,$/, '') : t;
}

// ¿El |máx| de una serie se alcanza en todo un tramo (valor constante)? Entonces
// su x no dice nada y el rótulo va sin x.
function maxOnRange(labels, data, iMax) {
  const m = Math.abs(data[iMax]); let x0 = Infinity, x1 = -Infinity;
  data.forEach((v, i) => { if (Math.abs(Math.abs(v) - m) <= m * 1e-9) { x0 = Math.min(x0, +labels[i]); x1 = Math.max(x1, +labels[i]); } });
  const span = Math.abs(+labels[labels.length - 1] - +labels[0]) || 1;
  return x1 - x0 > span * 1e-3;
}
// Dónde se da el |máx| de una serie (vals[i] en xs[i]; xs creciente, con x repetida en
// los saltos). Valores a menos de tol (relativa) del máximo cuentan como empate: se toma
// el primero, y si el empate sigue sin cortes (T, V o σ constantes en un tramo) se devuelve
// el tramo. Así la x informada no depende del redondeo de cada navegador.
// → { i, i1, m, x0, x1 }  (m = |máx|; i…i1 y x0…x1 son el tramo; i1 = i si es un punto)
function absMaxAt(vals, xs, tol = 1e-6) {
  const n = vals.length;
  let m = 0;
  for (let i = 0; i < n; i++) { const a = Math.abs(vals[i]); if (a > m) m = a; }
  const lim = m * (1 - tol);
  let i0 = -1, i1 = -1, run = true;
  for (let i = 0; i < n; i++) if (Math.abs(vals[i]) >= lim) {
    if (i0 < 0) i0 = i; else if (i1 !== i - 1) run = false;
    i1 = i;
  }
  if (i0 < 0) i0 = i1 = 0;
  if (!run) i1 = i0;
  const x0 = +xs[i0], x1 = +xs[i1];
  return { i: i0, i1, m, x0, x1: x1 > x0 ? x1 : x0 };
}
// "x = a" o "x = a … b" + unidad, a partir de absMaxAt (fx da formato a una x en SI)
function fmtXAt(r, fx, unit) {
  const span = Math.abs(r.x1 - r.x0) > 1e-12 * Math.max(1, Math.abs(r.x1));
  return `x = ${fx(r.x0)}${span ? ' … ' + fx(r.x1) : ''} ${unit}`;
}

// Fila de dato: símbolo · campo · unidad (panel de datos en una columna)
function fRiF(sym, input, unit, title) {
  return `<label class="ri-f"${title ? ` title="${title}"` : ''}><span class="ri-sym">${sym}</span>${input}<span class="ri-u">${unit || ''}</span></label>`;
}
function fRiNum(value, onchange, extra) {
  return `<input type="number" inputmode="decimal" value="${value}" step="any" onchange="${onchange}"${extra ? ' ' + extra : ''}>`;
}
// Igual, en texto: acepta notación científica (5e4, 2,5·10^3 → parseSci al guardar)
function fRiTxt(value, onchange, extra) {
  return `<input type="text" inputmode="decimal" value="${escHtml(String(value))}" onchange="${onchange}"${extra ? ' ' + extra : ''}>`;
}


// ── LECTURA EN x (pieza común de los módulos) ─────────────────
// Panel con un deslizador (la "manija") que recorre la viga o el eje, botones de punto
// anterior / siguiente entre puntos notables y el valor de cada diagrama visible en x.
// Cada módulo la registra con lectInit(p, cfg):
//   host: id del contenedor · L(): largo · notable(): [{x, t}] · series(): [{id, sym, unit, col}]
//   extra(x): [{sym, val, unit}] · where(x): texto corto (tramo) · onX(x, srcId): mover marcas
const LECT = {};
function lectInit(p, cfg) { LECT[p] = { cfg, x: null }; }
// valor de una serie {x, y} en x (interpolación lineal; en un salto, el valor de la derecha
// salvo en el extremo final)
function lectValueAt(data, x) {
  if (!data || !data.length) return NaN;
  const n = data.length, xe = +data[n - 1].x;
  if (x <= +data[0].x) return +data[0].y;
  if (x >= xe) { for (let i = n - 1; i > 0; i--) if (+data[i - 1].x < +data[i].x) return +data[i].y; return +data[n - 1].y; }
  for (let i = 0; i + 1 < n; i++) {
    const a = +data[i].x, b = +data[i + 1].x;
    if (b > a && x >= a && x < b) return +data[i].y + (+data[i + 1].y - +data[i].y) * (x - a) / (b - a);
  }
  return +data[n - 1].y;
}
// Si x cae en un salto de la serie (dos puntos con la misma x: par o fuerza puntual), los
// valores a la izquierda y a la derecha; si no, null
function lectJumpAt(data, x) {
  if (!data || data.length < 2) return null;
  const n = data.length, span = Math.abs(+data[n - 1].x - +data[0].x) || 1, tol = span * 1e-6;
  for (let i = 0; i + 1 < n; i++) {
    const a = +data[i].x, b = +data[i + 1].x;
    if (Math.abs(a - b) <= span * 1e-12 && Math.abs(a - x) <= tol) {
      let j = i + 1; while (j + 1 < n && Math.abs(+data[j + 1].x - a) <= span * 1e-12) j++;   // varios puntos en la misma x
      const yl = +data[i].y, yr = +data[j].y, sc = Math.max(...data.map(q => Math.abs(+q.y))) || 1;
      return Math.abs(yl - yr) > sc * 1e-6 ? [yl, yr] : null;
    }
  }
  return null;
}
// índice más cercano a x en una lista de abscisas (en un salto, el de la derecha)
function lectNearestIdx(xs, x) {
  let k = 0;
  for (let i = 1; i < xs.length; i++) if (Math.abs(+xs[i] - x) <= Math.abs(+xs[k] - x) + 1e-15) k = i;
  if (k + 1 < xs.length && +xs[k + 1] === +xs[k] && x < +xs[xs.length - 1]) k++;
  else if (k > 0 && +xs[k - 1] === +xs[k] && x >= +xs[xs.length - 1]) k = Math.max(0, k - 1);
  return k;
}
function lectNotable(p) {
  const st = LECT[p]; if (!st) return [];
  const L = st.cfg.L(), m = new Map();
  st.cfg.notable().forEach(({ x, t }) => {
    if (!isFinite(x) || x < -1e-12 || x > L + 1e-12) return;
    const key = Math.round(Math.max(0, Math.min(L, x)) / (L || 1) * 1e7);
    const o = m.get(key); if (o) { if (!o.t.includes(t)) o.t.push(t); } else m.set(key, { x: Math.max(0, Math.min(L, x)), t: [t] });
  });
  return [...m.values()].sort((a, b) => a.x - b.x);
}
function lectRender(p) {
  const st = LECT[p]; if (!st) return;
  const el = document.getElementById(st.cfg.host); if (!el) return;
  const L = st.cfg.L();
  if (st.x === null || st.x > L) st.x = 0;
  el.innerHTML = `<div class="lect-top">
      <span class="lect-t">Lectura en x</span>
      <span class="lect-x" id="${p}LectX"></span>
      <span class="lect-where" id="${p}LectW"></span>
      <span class="lect-nav">
        <button type="button" class="lect-btn" id="${p}LectPrev" onclick="lectStep('${p}',-1)"></button>
        <button type="button" class="lect-btn" id="${p}LectNext" onclick="lectStep('${p}',1)"></button>
      </span>
    </div>
    <input type="range" class="lect-range" id="${p}LectR" min="0" max="${L}" step="${L / 2000}" value="${st.x}" aria-label="Posición x de la lectura (m)"
      oninput="lectSet('${p}', +this.value)">
    <div class="lect-vals" id="${p}LectV"></div>
    ${typeof LAM !== 'undefined' ? `<div class="lect-pinrow"><button type="button" class="lect-fix" onclick="LAM.pinCurrent('${p}')" title="Fija esta x: sale marcada en los diagramas y en la tabla de la lámina A4"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l2.6 3.2H6.4z"/></svg><span>Fijar en la lámina</span></button><div class="lect-pins" id="${p}LectPins"></div></div>` : ''}`;
  lectSet(p, st.x, null, true);
  if (typeof LAM !== 'undefined') LAM.renderChips(p);
}
let _lectRaf = {};
function lectSet(p, x, srcId, now) {
  const st = LECT[p]; if (!st) return;
  const L = st.cfg.L();
  st.x = Math.max(0, Math.min(L, +x || 0));
  const fx = st.cfg.fmtX || fmtX, ux = st.cfg.unitX ? st.cfg.unitX() : 'm';
  const r = document.getElementById(p + 'LectR'); if (r && Math.abs(+r.value - st.x) > L / 4000) r.value = st.x;
  const xEl = document.getElementById(p + 'LectX'); if (xEl) xEl.innerHTML = `x = <b>${fx(st.x)}</b> ${ux}`;
  const wEl = document.getElementById(p + 'LectW'); if (wEl) wEl.textContent = st.cfg.where ? st.cfg.where(st.x) : '';
  // valores
  const vals = st.cfg.series().map(s => {
    const ch = (typeof DGChart !== 'undefined') && DGChart.getChart(s.id);
    const dd = ch ? ch.data.datasets[0].data : null;
    let y = dd ? lectValueAt(dd, st.x) : NaN;
    if (dd && isFinite(y)) { const mx = Math.max(...dd.map(q => Math.abs(+q.y))); if (Math.abs(y) <= mx * 1e-6) y = 0; }   // ruido de interpolación cerca de un cero
    // en un salto, los dos lados: izquierda / derecha
    const jp = dd ? lectJumpAt(dd, st.x) : null;
    const mxj = jp ? Math.max(...dd.map(q => Math.abs(+q.y))) : 0;
    const sg = v => Math.abs(v) <= mxj * 1e-6 ? '0' : (v > 0 ? '+' : '') + fmtSI(v);
    const txt = jp ? `${sg(jp[0])} / ${sg(jp[1])}` : fmtSI(y);
    return `<span class="lect-v"${jp ? ' title="Salto: valor a la izquierda / a la derecha de x"' : ''}><span class="lect-s" style="color:${s.col}">${s.sym}</span> <b>${txt}</b> <span class="lect-u">${s.unit}</span></span>`;
  }).concat((st.cfg.extra ? st.cfg.extra(st.x) : []).map(e => `<span class="lect-v"><span class="lect-s">${e.sym}</span> <b>${e.val}</b> <span class="lect-u">${e.unit}</span></span>`));
  const vEl = document.getElementById(p + 'LectV'); if (vEl) vEl.innerHTML = vals.join('');
  // anterior / siguiente
  const pts = lectNotable(p), eps = (L || 1) * 1e-6;
  const prev = [...pts].reverse().find(q => q.x < st.x - eps), next = pts.find(q => q.x > st.x + eps);
  const lbl = (q, dir) => q ? `<span class="lect-dir">${dir < 0 ? '‹ Punto anterior' : 'Punto siguiente ›'}</span><span class="lect-pt">${fx(q.x)} ${ux} · ${q.t.join(', ')}</span>` : `<span class="lect-dir">${dir < 0 ? '‹ Punto anterior' : 'Punto siguiente ›'}</span><span class="lect-pt">—</span>`;
  const pb = document.getElementById(p + 'LectPrev'), nb = document.getElementById(p + 'LectNext');
  const aria = (q, t) => t + (q ? ': ' + fx(q.x) + ' ' + ux + ', ' + q.t.join(', ') : '');
  if (pb) { pb.innerHTML = lbl(prev, -1); pb.disabled = !prev; pb.setAttribute('aria-label', aria(prev, 'Punto anterior')); }
  if (nb) { nb.innerHTML = lbl(next, 1); nb.disabled = !next; nb.setAttribute('aria-label', aria(next, 'Punto siguiente')); }
  // marcas en diagramas y esquema (una vez por cuadro)
  if (now) { st.cfg.onX(st.x, srcId); return; }
  cancelAnimationFrame(_lectRaf[p]);
  _lectRaf[p] = requestAnimationFrame(() => st.cfg.onX(st.x, srcId));
}
function lectStep(p, dir) {
  const st = LECT[p]; if (!st) return;
  const pts = lectNotable(p), eps = (st.cfg.L() || 1) * 1e-6;
  const q = dir < 0 ? [...pts].reverse().find(q => q.x < st.x - eps) : pts.find(q => q.x > st.x + eps);
  if (q) lectSet(p, q.x, null, true);
}
