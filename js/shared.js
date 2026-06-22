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

function tSetUnitTorque(u) { tUnitTorque = u; tRefresh(); }
function tSetUnitG(u)      { tUnitG = u;      tRefresh(); }
function tSetUnitStress(u) { tUnitStress = u; tRefresh(); }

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
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.04)">
      <span style="font-size:9px;color:var(--txt3);white-space:nowrap;flex-shrink:0">${label}</span>
      <div style="display:flex;gap:3px;flex-wrap:nowrap">${btns}</div></div>`;
  }
  const tc = _tTorqueCfg[tUnitTorque], gc = _tGCfg[tUnitG], sc = _tStressCfg[tUnitStress];
  const curLbl = `${tc.unit} · ${gc.unit} · ${sc.unit}`;
  const body = _tUnitOpen ? `
    <div style="padding:2px 12px 10px;display:flex;flex-direction:column;gap:1px">
      ${uRow('Torque / T dist.',  [['Nm','N\u00b7m'],['kNm','kN\u00b7m'],['kgfm','kgf\u00b7m'],['tfm','tf\u00b7m']], tUnitTorque, 'tSetUnitTorque')}
      ${uRow('M\u00f3dulo G',     [['GPa','GPa'],['MPa','MPa'],['kgcm2','kg/cm\u00b2'],['tcm2','t/cm\u00b2']], tUnitG, 'tSetUnitG')}
      ${uRow('Tensi\u00f3n (result.)', [['MPa','MPa'],['kPa','kPa'],['kgcm2','kgf/cm\u00b2'],['tcm2','tf/cm\u00b2']], tUnitStress, 'tSetUnitStress')}
    </div>` : '';
  el.innerHTML = `<div style="border:1px solid var(--brd);border-radius:9px;margin-bottom:8px;overflow:hidden">
    <button onclick="_tUnitOpen=!_tUnitOpen;tRenderUnitPanel()"
      style="width:100%;display:flex;align-items:center;justify-content:space-between;padding:7px 12px;background:rgba(255,255,255,0.02);border:none;cursor:pointer;font-family:var(--mono);font-size:9px;color:var(--txt3);letter-spacing:.08em;text-transform:uppercase">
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
  const idsOk = ids.every(id => _EXPR_VARS.has(id) || id in _EXPR_CONSTS || id in _EXPR_FUNCS);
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

function getGJ(x, L) {
  const s = segs.find(s => x >= s.xa - 1e-9 && x <= s.xb + 1e-9) || segs[segs.length - 1];
  const len = s.xb - s.xa;
  const t = len > 1e-12 ? (x - s.xa) / len : 0;

  // Outer diameter (interpolated if variable)
  const de2 = (s.d2 !== undefined) ? s.d2 : s.d;
  const de = s.d + (de2 - s.d) * t;

  // Interface / inner diameter
  const di2val = (s.di2 !== undefined) ? s.di2 : (s.di || 0);
  const di = (s.di || 0) + (di2val - (s.di || 0)) * t;

  const ro = de / 2;
  const ri = di / 2;

  if (s.composite && ri > 0) {
    // Composite: GJ_eq = G_core * J_core + G_annulus * J_annulus
    // J_core    = π/2 * ri⁴
    // J_annulus = π/2 * (ro⁴ - ri⁴)
    const J_core    = Math.PI / 2 * ri**4;
    const J_annulus = Math.PI / 2 * (ro**4 - ri**4);
    const G_core    = u2si_G(s.G2 || s.G);   // Material 1 = núcleo
    const G_annulus = u2si_G(s.G);            // Material 2 = anillo
    return G_core * J_core + G_annulus * J_annulus;
  } else {
    // Solid or hollow — single material
    const J = Math.PI / 2 * (ro**4 - ri**4);
    return u2si_G(s.G) * J;
  }
}

function qAt(x, L) {
  let q = 0;
  loads.forEach(l => {
    if (l.tipo === 'dis' && x >= l.xa - 1e-9 && x <= l.xb + 1e-9) q += u2si_momentPerLen(+l.val || 0);
    if (l.tipo === 'pol' && x >= l.xa - 1e-9 && x <= l.xb + 1e-9) {
      const v = evalExpr(l.expr,x,L);
      if (!isNaN(v)) q += u2si_momentPerLen(v);
    }
  });
  return q;
}

// ── PROJECT IMPORT VALIDATION ─────────────────────────────────
// Imported JSON arrives from untrusted files / shared links. These helpers
// guard against malformed data corrupting module state (they do NOT deep-check
// the physics — solvers validate that separately before computing).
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

// ── SHARE LINK (base64-encoded project in the URL hash) ───────
function buildShareLink(hashKey, data) {
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(data))));
  return location.origin + location.pathname + '#' + hashKey + '=' + encoded;
}
function copyShareLink(url, btnId) {
  return navigator.clipboard.writeText(url).then(() => {
    const btn = btnId && document.getElementById(btnId);
    if (btn) { const orig = btn.textContent; btn.textContent = '✓'; setTimeout(() => { btn.textContent = orig; }, 1800); }
  });
}
// Returns the decoded project object for hashKey, or null if absent/invalid.
function decodeShareHash(hashKey) {
  const prefix = '#' + hashKey + '=';
  if (!location.hash.startsWith(prefix)) return null;
  try { return JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(prefix.length))))); }
  catch (e) { return null; }
}

// ── RESULTS PNG EXPORT ────────────────────────────────────────
// Composites a header + optional diagram canvas + result chart canvases into a
// single PNG and downloads it. Shared by all three modules' export buttons.
//   opts: { title, subtitle, accent, headerTint, diagramId, diagramH,
//           chartIds, charts, metrics:{rowId,itemSel,lblSel,valSel,spacing}, filename }
function exportResultsPNG(opts) {
  const { title, subtitle, accent = '#f5c842', headerTint,
          diagramId, diagramH = 150, chartIds = [], charts = {}, metrics, filename } = opts;
  const BG = '#0d0f10', BG2 = '#14171a', BG3 = '#1b1f23';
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
  ctx.font = 'bold 17px "DM Mono", monospace';
  ctx.fillText(title, PAD, 30);
  if (subtitle) {
    ctx.font = '11px "DM Mono", monospace';
    ctx.fillStyle = '#8a857c';
    ctx.fillText(subtitle, PAD, 52);
  }
  if (metrics) {
    const mRow = document.getElementById(metrics.rowId);
    if (mRow) {
      const sp = metrics.spacing || 150;
      let mx = PAD, my = 70;
      ctx.font = '10px "DM Mono", monospace';
      mRow.querySelectorAll(metrics.itemSel).forEach(m => {
        const lbl = m.querySelector(metrics.lblSel)?.textContent || '';
        const val = (m.querySelector(metrics.valSel)?.textContent || '').trim();
        ctx.fillStyle = '#8a857c'; ctx.fillText(lbl + ':', mx, my);
        ctx.fillStyle = '#ffffff'; ctx.fillText(val, mx + ctx.measureText(lbl + ':  ').width, my);
        mx += sp;
        if (mx > W - sp) { mx = PAD; my += 16; }
      });
    }
  }
  let y = HEADER;
  if (diagramId) {
    const cv = document.getElementById(diagramId);
    if (cv) { ctx.fillStyle = BG3; ctx.fillRect(0, y, W, diagramH); ctx.drawImage(cv, 0, y, W, diagramH); y += diagramH + GAP; }
  }
  for (const id of visibleCharts) {
    const cv = document.getElementById(id);
    if (!cv) continue;
    ctx.fillStyle = BG3; ctx.fillRect(0, y, W, CHART_H);
    ctx.drawImage(cv, 0, y, W, CHART_H);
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
  return {
    push() { pushSnap(snapshot()); },
    trackEdit() {
      if (!preEdit) preEdit = snapshot();
      clearTimeout(timer);
      timer = setTimeout(() => { if (preEdit) { pushSnap(preEdit); preEdit = null; } }, 900);
    },
    undo() {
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
    refresh,
  };
}

function luSolve(A, b) {
  const n = b.length, M = A.map(r => [...r]), x = [...b];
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
    if (Math.abs(M[i][i]) < 1e-15) return null;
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

// Banded LU solver — O(n·bw²) vs O(n³) for dense LU.
// Safe for symmetric positive-definite systems (no pivoting needed).
// Storage: KB[i] is Float64Array(2*bw+1) where KB[i][bw+k] = A[i][i+k] for k in [-bw,bw].
function bandedSolve(bw, KB, b) {
  const n = b.length, bw2 = 2 * bw;
  const L = KB.map(r => new Float64Array(r));
  const x = new Float64Array(b);
  for (let i = 0; i < n; i++) {
    const diag = L[i][bw];
    if (Math.abs(diag) < 1e-15) return null;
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

