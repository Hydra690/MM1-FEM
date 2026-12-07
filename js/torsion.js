// ══════════════════════════════════════════════════════════════
// torsion.js — Módulo de Torsión FEM
// Contenido:
//   · Estado: segs, loads, selectedPoints, lastSolveData
//   · Segmentos: addSeg, delSeg, renderSegs, drawSegBar
//   · Condiciones de borde: renderBCFields, getKA, getKB
//   · Cargas: addLoad, delLoad, setLoad, renderLoads
//   · Utilidades: iL, iN, iBC, showErr, switchTab, getGJ, qAt
//   · Solver: clearSelections, mkChart, solve
//   · Visualización: drawSectionPanel, stpAttachEvents, drawSegBarData
//   · Discretización: tSetDisc, tDiscRender, tDiscSelect, tDiscCSV (vista de la malla);
//     tSolveCore (solver sin pantalla), tSetFine (malla fina), tConvRun / tConvCSV (convergencia)
//   · Resize
// ══════════════════════════════════════════════════════════════
// ── STATE ──────────────────────────────────────────────────────
const segs = [];
const loads = [];
let sid = 0, lid = 0;
let _tShaftRedrawTimer = null;
const charts = {};
const selectedPoints = {};

// Last solve result — needed to redraw section panel on click
let lastSolveData = null;
let tSolvedSnap = null;   // datos con que se hizo el último cálculo (main.js: redibujar con otro tema)  // { T, tau, GJe, le, phi, nEl, L }

// State for interactive τ(r) diagram hover/click

// ── UNDO / REDO ───────────────────────────────────────────────
const _tUndo = createUndoManager({
  snapshot: () => JSON.stringify(tGetProjectData()),
  // Si había resultados a la vista, se recalculan con los datos restituidos (los K vuelven en un setTimeout(0))
  restore:  snap => { const had = !!lastSolveData; tApplyProjectData(JSON.parse(snap)); if (had) setTimeout(tResolveOrClear, 30); },
  updateUI: (canU, canR) => {
    const u = document.getElementById('tUndoBtn'); if (u) u.disabled = !canU;
    const r = document.getElementById('tRedoBtn'); if (r) r.disabled = !canR;
  },
});
function tPushUndo()  { _tUndo.push(); }
// Después de Abrir o Deshacer: se calcula con los datos nuevos; si tienen un error, se ve el
// mensaje y no quedan a la vista los resultados del modelo anterior
function tResolveOrClear() {
  lastSolveData = null;
  try { solve(); } catch (e) { showErr('Error interno: ' + (e.message || e)); }
  if (!lastSolveData) { document.getElementById('emptyState').style.display = ''; document.getElementById('resContent').style.display = 'none'; }
}
function tTrackEdit() { _tUndo.trackEdit(); }
function tUndo()      { _tUndo.undo(); }
function tRedo()      { _tUndo.redo(); }
document.addEventListener('keydown', e => {
  if (document.getElementById('moduleTorsion')?.style.display === 'none') return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'TEXTAREA') return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); tUndo(); }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y' || (e.shiftKey && (e.key === 'z' || e.key === 'Z')))) { e.preventDefault(); tRedo(); }
});

function addSeg() {
  tPushUndo();
  const n = segs.length;
  const u = currentUnits;

  if (n === 0) {
    segs.push({
      id: ++sid,
      xa: 0,
      xb: 0.312,
      d: 0.024, d2: undefined, di: 0, di2: undefined,
      G: u.defaultG,
      composite: false,
      G2: u.defaultG * 0.38,
    });
    updateLDisplay();
    renderSegs();
    return;
  }

  const last = segs[n - 1];
  // New segment: inherits last segment's properties, starts where last ends, adds same length
  const lastLen = last.xb - last.xa;
  const newSeg = {
    id: ++sid,
    xa: +last.xb.toFixed(6),
    xb: +(last.xb + lastLen).toFixed(6),
    d:  last.d,
    d2: last.d2,
    di: last.di !== undefined ? last.di : 0,
    di2: last.di2,
    G:  last.G,
    composite: last.composite || false,
    G2: last.G2 !== undefined ? last.G2 : u.defaultG * 0.38,
  };

  segs.push(newSeg);
  updateLDisplay();
  renderSegs();
}

function delSeg(id) {
  if (segs.length <= 1) return;
  tPushUndo();
  const i = segs.findIndex(s => s.id === id);
  if (i < 0) return;

  // Absorb into adjacent segment
  if (i < segs.length - 1) {
    segs[i + 1].xa = segs[i].xa;
  }
  segs.splice(i, 1);
  segs[0].xa = 0;
  updateLDisplay();
  renderSegs();
}

function updateLDisplay() {
  const el = document.getElementById('iL');
  if (!el) return;
  el.value = iL().toFixed(4) + ' m';
}

function handleLengthChange() {
  // No-op: L is read-only, derived from segments
}

function normalizeSegments() {
  if (!segs.length) return;
  segs[0].xa = 0;
  for (let i = 1; i < segs.length; i++) segs[i].xa = segs[i-1].xb;
  updateLDisplay();
}

function setSegBoundary(id, field, rawVal) {
  const val = parseFloat(rawVal);
  if (!isFinite(val) || val <= 0) return;

  const i = segs.findIndex(s => s.id === id);
  if (i < 0) return;
  tTrackEdit();
  const s = segs[i];

  if (field === 'xb') {
    const minXb = s.xa + 0.0001;
    s.xb = +Math.max(val, minXb).toFixed(6);
    // Re-chain all subsequent xa = previous xb
    for (let j = i + 1; j < segs.length; j++) {
      segs[j].xa = segs[j-1].xb;
      if (segs[j].xb <= segs[j].xa + 0.0001) {
        segs[j].xb = +(segs[j].xa + 0.0001).toFixed(6);
      }
    }
  }
  // xa is never directly editable (always = previous xb)

  updateLDisplay();
  renderSegs();
}

function setSeg(id, field, val) {
  const s = segs.find(s => s.id === id);
  if (!s) return;
  tTrackEdit();

  const n = typeof val === 'number' ? val : parseSci(String(val));
  s[field] = isNaN(n) ? +val : n;

  // Validate di < d always
  if (field === 'd' || field === 'di') {
    if (s.di && s.d && s.di >= s.d) {
      s.di = s.d * 0.9;
      const el = document.querySelector(`[data-seg="${id}"][data-field="di"]`);
      if (el) el.value = +(s.di * 1000).toFixed(4);
    }
  }
  if (field === 'd2' || field === 'di2') {
    if (s.di2 && s.d2 && s.di2 >= s.d2) {
      s.di2 = s.d2 * 0.9;
      const el = document.querySelector(`[data-seg="${id}"][data-field="di2"]`);
      if (el) el.value = +(s.di2 * 1000).toFixed(4);
    }
  }

  const isVariable = s.d2 !== undefined;
  if (!isVariable && field === 'd') {
    s.d2 = undefined;
  }

  drawSegBar('cvSeg');
  drawShaftDiagram();
}

// ── SECTION TYPE BUTTONS ──────────────────────────────────────
function tGetSecType(s) {
  const variable  = s.d2 !== undefined;
  const hollow    = !s.composite && (s.di > 0);
  if (s.composite) return 'compuesta';
  if (hollow && variable) return 'huevaVar';
  if (hollow)   return 'hueca';
  if (variable) return 'variable';
  return 'maciza';
}

function tSetSecType(id, type) {
  const s = segs.find(s => s.id === id);
  if (!s) return;
  switch (type) {
    case 'maciza':
      s.composite = false; s.di = 0; s.di2 = undefined; s.d2 = undefined;
      break;
    case 'variable':
      s.composite = false; s.di = 0; s.di2 = undefined;
      if (s.d2 === undefined) s.d2 = s.d;
      break;
    case 'hueca':
      s.composite = false;
      if (!(s.di > 0)) s.di = +(s.d * 0.6).toFixed(4);
      s.d2 = undefined; s.di2 = undefined;
      break;
    case 'huevaVar':
      s.composite = false;
      if (!(s.di > 0)) s.di = +(s.d * 0.6).toFixed(4);
      if (s.d2 === undefined) s.d2 = s.d;
      if (s.di2 === undefined) s.di2 = s.di;
      break;
    case 'compuesta':
      s.composite = true;
      if (!(s.di > 0)) s.di = +(s.d * 0.5).toFixed(4);
      s.d2 = undefined; s.di2 = undefined;
      break;
  }
  renderSegs();
}

function toggleVar(id, on) {
  const s = segs.find(s => s.id === id);
  if (!s) return;
  if (on) {
    s.d2 = s.d;
    if (s.di > 0) s.di2 = s.di;
  } else {
    s.d2 = undefined;
    s.di2 = undefined;
  }
  renderSegs();
}

function toggleHollow(id, on) {
  const s = segs.find(s => s.id === id);
  if (!s) return;
  if (on) {
    s.di = s.d * 0.5;
    if (s.d2 !== undefined) s.di2 = s.d2 * 0.5;
    s.composite = false;
  } else {
    s.di = 0;
    s.di2 = undefined;
    s.composite = false;
  }
  renderSegs();
}

function toggleComposite(id, on) {
  const s = segs.find(s => s.id === id);
  if (!s) return;
  if (on) {
    s.composite = true;
    // di is now the core/annulus boundary radius diameter
    if (!s.di || s.di <= 0) s.di = s.d * 0.6;
    if (s.d2 !== undefined && (!s.di2 || s.di2 <= 0)) s.di2 = s.d2 * 0.6;
    if (s.G2 === undefined) s.G2 = +(currentUnits.defaultG * 0.38).toFixed(4);
    // composite and hollow are mutually exclusive visually
  } else {
    s.composite = false;
    // keep di as-is (user can remove hollow separately)
  }
  renderSegs();
}

// ── SEGMENTOS EN FILAS (diseño: S1 · tipo · resumen · tramo; fichas; campos) ──
// Fichas Maciza / Hueca / Compuesta (una sola) + Variable (aparte: maciza o hueca de
// sección variable). Los diámetros se escriben en mm; se guardan en m como siempre.
const T_SEC_LBL = { maciza: 'Maciza', variable: 'Variable (cono)', hueca: 'Hueca', huevaVar: 'Hueca variable', compuesta: 'Compuesta' };
function tSegBase(id, base) {
  const s = segs.find(q => q.id === id); if (!s) return;
  const v = s.d2 !== undefined && base !== 'compuesta';
  const t = base === 'compuesta' ? 'compuesta' : base === 'hueca' ? (v ? 'huevaVar' : 'hueca') : (v ? 'variable' : 'maciza');
  if (t === tGetSecType(s)) return;
  tPushUndo(); tSetSecType(id, t);
}
function tSegVar(id) {
  const s = segs.find(q => q.id === id); if (!s) return;
  const cur = tGetSecType(s); if (cur === 'compuesta') return;
  tPushUndo();
  tSetSecType(id, { maciza: 'variable', variable: 'maciza', hueca: 'huevaVar', huevaVar: 'hueca' }[cur]);
}
// J (m⁴) de la sección del segmento en su inicio (end = false) o en su fin (end = true)
function tSegJ(s, end) {
  const d = end && s.d2 !== undefined ? s.d2 : s.d;
  const di = s.composite ? 0 : (end && s.di2 !== undefined ? s.di2 : (s.di || 0));
  return Math.PI * (Math.pow(d, 4) - Math.pow(di, 4)) / 32;
}
function tSegSummary(s) {
  const u = currentUnits, t = tGetSecType(s), mm = v => fmtX((+v || 0) * 1000);
  const v = s.d2 !== undefined;
  const D = v ? `${mm(s.d)} → ${mm(s.d2)}` : mm(s.d);
  const di = s.di > 0 ? (v && s.di2 !== undefined ? ` / ${mm(s.di)} → ${mm(s.di2)}` : ` / ${mm(s.di)}`) : '';
  const G = s.composite ? `G ${fmtX(+s.G)} / ${fmtX(+(s.G2 || 0))} ${u.unitG}` : `G ${fmtX(+s.G)} ${u.unitG}`;
  return { name: T_SEC_LBL[t] || 'Maciza', det: `Ø ${D}${di} mm · ${G}`, at: `${fmtX(s.xa)} → ${fmtX(s.xb)} m` };
}
function renderSegs() {
  const u = currentUnits;
  const cont = document.getElementById('cSeg');
  cont.innerHTML = segs.map((s, i) => {
    const t = tGetSecType(s), comp = t === 'compuesta', hollow = t === 'hueca' || t === 'huevaVar', varb = s.d2 !== undefined;
    const base = comp ? 'compuesta' : hollow ? 'hueca' : 'maciza';
    const chip = (b, txt) => `<button type="button" class="chip${base === b ? ' on' : ''}" aria-pressed="${base === b}" onclick="tSegBase(${s.id},'${b}')">${txt}</button>`;
    const chips = chip('maciza', 'Maciza') + chip('hueca', 'Hueca') + chip('compuesta', 'Compuesta') +
      `<button type="button" class="chip chip-tog${varb ? ' on' : ''}" aria-pressed="${varb}" onclick="tSegVar(${s.id})"${comp ? ' disabled title="La sección compuesta es constante"' : ' title="Diámetro que cambia linealmente a lo largo del segmento"'}>Variable</button>`;
    const mmIn = (field, sym, val) => fRiF(sym, `<input type="number" inputmode="decimal" value="${+((+val || 0) * 1000).toFixed(4)}" step="any" min="0" data-seg="${s.id}" data-field="${field}" aria-label="${sym.replace(/<[^>]+>/g, '')} del segmento ${i + 1} en mm" onchange="setSeg(${s.id},'${field}',parseSci(this.value)/1000);renderSegs()">`, 'mm');
    let dims;
    if (comp) dims = mmIn('d', 'D', s.d) + mmIn('di', 'D<sub>int</sub>', s.di);
    else if (hollow && varb) dims = mmIn('d', 'D<sub>i</sub>', s.d) + mmIn('d2', 'D<sub>f</sub>', s.d2) + mmIn('di', 'd<sub>i</sub>', s.di) + mmIn('di2', 'd<sub>f</sub>', s.di2 !== undefined ? s.di2 : s.di);
    else if (hollow) dims = mmIn('d', 'D', s.d) + mmIn('di', 'd', s.di);
    else if (varb) dims = mmIn('d', 'D<sub>i</sub>', s.d) + mmIn('d2', 'D<sub>f</sub>', s.d2);
    else dims = mmIn('d', 'D', s.d);
    const gIn = (field, sym, val) => fRiF(sym, fRiTxt(+(+val || 0).toPrecision(6), `setSeg(${s.id},'${field}',parseSci(this.value));renderSegs()`, `aria-label="${sym.replace(/<[^>]+>/g, '')} del segmento ${i + 1}"`), u.unitG);
    const gs = comp ? gIn('G', 'G<sub>anillo</sub>', s.G) + gIn('G2', 'G<sub>núcleo</sub>', s.G2 || u.defaultG) : gIn('G', 'G', s.G);
    // J (o GJ en la compuesta), solo de lectura
    let jRow;
    if (comp) {
      const Jc = Math.PI * Math.pow(s.di || 0, 4) / 32, Ja = Math.PI * (Math.pow(s.d, 4) - Math.pow(s.di || 0, 4)) / 32;
      const GJ = (+s.G || 0) * u.toSI_G * Ja + (+(s.G2 || 0)) * u.toSI_G * Jc;
      jRow = fRiF('GJ', `<input type="text" value="${fmtSI(GJ * u.fromSI_GJ)}" disabled aria-label="GJ equivalente">`, u.unitGJ, 'GJ = G·J del anillo + G·J del núcleo');
    } else {
      const j = v => fmtSI(v * 1e8);
      jRow = fRiF('J', `<input type="text" value="${varb ? j(tSegJ(s, false)) + ' → ' + j(tSegJ(s, true)) : j(tSegJ(s, false))}" disabled aria-label="J del segmento">`, 'cm⁴', 'J = π(D⁴ − d⁴)/32');
    }
    const xf = fRiF('x<sub>f</sub>', `<input type="number" inputmode="decimal" value="${+s.xb.toFixed(4)}" step="any" min="${+(s.xa + 0.0001).toFixed(4)}" aria-label="x final del segmento ${i + 1}" onchange="setSegBoundary(${s.id},'xb',this.value)">`, 'm');
    const sm = tSegSummary(s);
    return `<div class="ri ri-seg">
      <div class="ri-h"><span class="ri-tag">S${i + 1}</span><span class="ri-name">${sm.name}<span class="ri-sub">${escHtml(sm.det)}<span class="ri-at">${escHtml(sm.at)}</span></span></span>
        ${segs.length > 1 ? `<button class="del" type="button" onclick="delSeg(${s.id})" aria-label="Quitar el segmento ${i + 1}">&#x2715;</button>` : '<span></span>'}</div>
      <div class="ri-chips">${chips}</div>
      ${xf}${dims}${gs}${jRow}
    </div>`;
  }).join('');

  drawSegBar('cvSeg');
  drawShaftDiagram();
  updateLDisplay();
}

function drawSegBar(cvId) {
  const cvs = document.getElementById(cvId);
  if (!cvs) return;
  const W = cvs.offsetWidth || cvs.parentElement.offsetWidth || 290;
  const H = cvs.height = 56;
  cvs.width = W;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0,0,W,H);
  if (!segs.length) return;

  const L = +iL() || 0.312;
  const maxD = Math.max(...segs.map(s => Math.max(s.d, s.d2 !== undefined ? s.d2 : s.d)));
  const pal = [TH.c('acc'),TH.c('blue'),TH.c('orange'),TH.c('teal'),TH.c('purple'),TH.c('red')];

  segs.forEach((s,i) => {
    const x1 = s.xa / L * W;
    const x2 = s.xb / L * W;
    const d2 = (s.d2 !== undefined) ? s.d2 : s.d;
    const h1 = Math.max(5, s.d / maxD * (H - 8));
    const h2 = Math.max(5, d2 / maxD * (H - 8));
    const y1top = (H - h1) / 2, y1bot = (H + h1) / 2;
    const y2top = (H - h2) / 2, y2bot = (H + h2) / 2;
    const col = pal[i % pal.length];

    ctx.beginPath();
    ctx.moveTo(x1,y1top);
    ctx.lineTo(x2,y2top);
    ctx.lineTo(x2,y2bot);
    ctx.lineTo(x1,y1bot);
    ctx.closePath();

    ctx.fillStyle = col + '22';
    ctx.fill();
    ctx.strokeStyle = col + '80';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (x2 - x1 > 32) {
      ctx.fillStyle = col + 'cc';
      ctx.font = '9px Geist Mono,monospace';
      ctx.textAlign = 'center';
      const di = s.di || 0;
      const di2 = (s.di2 !== undefined) ? s.di2 : di;
      const hollow = !s.composite && di > 0;
      const comp   = s.composite && di > 0;
      // en mm y con coma, como el resto de la app
      const mm = v => fmtX((+v || 0) * 1000);
      const dd = s.d === d2 ? mm(s.d) : `${mm(s.d)}→${mm(d2)}`;
      let label;
      if (comp)        label = `⊕ ${dd}/${mm(di)}`;
      else if (hollow) label = `Ø ${dd}/${di === di2 ? mm(di) : mm(di) + '→' + mm(di2)}`;
      else             label = `Ø ${dd}`;
      ctx.fillText(label, (x1 + x2) / 2, H / 2 + 3);
    }

    // Draw hollow inner cutout or composite core fill on segment bar
    if ((s.di || 0) > 0) {
      const di = s.di || 0;
      const di2 = (s.di2 !== undefined) ? s.di2 : di;
      const hi1 = Math.max(2, di  / maxD * (H - 8));
      const hi2 = Math.max(2, di2 / maxD * (H - 8));
      const yi1top = (H - hi1) / 2, yi1bot = (H + hi1) / 2;
      const yi2top = (H - hi2) / 2, yi2bot = (H + hi2) / 2;
      ctx.beginPath();
      ctx.moveTo(x1, yi1top);
      ctx.lineTo(x2, yi2top);
      ctx.lineTo(x2, yi2bot);
      ctx.lineTo(x1, yi1bot);
      ctx.closePath();
      if (s.composite) {
        // Show core as purple-tinted fill
        ctx.fillStyle = TH.rgba('purple',0.22);
        ctx.fill();
        ctx.strokeStyle = TH.rgba('purple',0.5);
      } else {
        ctx.fillStyle = TH.rgba('bg',0.90);
        ctx.fill();
        ctx.strokeStyle = col + '40';
      }
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

  });  // end segs.forEach

  ctx.strokeStyle = TH.rgba('txt',0.08);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0,H/2);
  ctx.lineTo(W,H/2);
  ctx.stroke();
}

// ── BC FIELDS ─────────────────────────────────────────────────
// Filas de los extremos A y B (reemplazan al selector "Condición de borde", que queda
// oculto: iBC() y los archivos siguen usando los mismos códigos FF, FC, FS, SF, SC, SS).
const T_BC_CODE = { 'emp|emp': 'FF', 'emp|libre': 'FC', 'emp|res': 'FS', 'res|libre': 'SF', 'res|emp': 'SC', 'res|res': 'SS' };
function tSetEnd(end, kind) {
  const k = tSupportKinds(iBC());
  const A = end === 'A' ? kind : k.A, B = end === 'B' ? kind : k.B;
  const code = T_BC_CODE[A + '|' + B];
  if (!code || code === iBC()) return;
  tPushUndo();
  document.getElementById('iBC').value = code;
  renderBCFields();
}
function tRenderEnds() {
  const el = document.getElementById('tEnds');
  if (!el) return;
  const k = tSupportKinds(iBC());
  const chip = (end, kind, txt, on, title) =>
    `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" onclick="tSetEnd('${end}','${kind}')"${title ? ` title="${title}"` : ''}>${txt}</button>`;
  const name = kd => kd === 'emp' ? 'Empotrado' : kd === 'res' ? 'Resorte de giro' : 'Libre';
  const sub = kd => kd === 'emp' ? 'φ = 0' : kd === 'res' ? 'T = k·φ' : 'T = 0';
  const row = (end, x, kd, opts) => `<div class="ri">
      <div class="ri-h"><span class="ri-tag">${end}</span><span class="ri-name">${name(kd)}<span class="ri-sub">${sub(kd)}<span class="ri-at">${x}</span></span></span><span></span></div>
      <div class="ri-chips">${opts}</div>
      <div id="tK${end}box"></div>
    </div>`;
  el.innerHTML =
    row('A', 'x = 0', k.A, chip('A', 'emp', 'Empotrado', k.A === 'emp') + chip('A', 'res', 'Resorte', k.A === 'res')) +
    row('B', 'x = L', k.B, chip('B', 'emp', 'Empotrado', k.B === 'emp') + chip('B', 'libre', 'Libre', k.B === 'libre') + chip('B', 'res', 'Resorte', k.B === 'res'));
}

function renderBCFields() {
  const bc = iBC();
  const u = currentUnits;
  const defK = u.defaultSpringK;
  // valores de K escritos antes de rehacer las filas
  const prevKA = parseSci(document.getElementById('iKA')?.value);
  const prevKB = parseSci(document.getElementById('iKB')?.value);
  tRenderEnds();
  const kIn = (id, v) => fRiF(`k<sub>${id.slice(-1)}</sub>`, fRiTxt(v, 'tTrackEdit();drawShaftDiagram()', `id="${id}" class="spring" aria-label="Rigidez del resorte de giro en ${id.slice(-1)}"`), u.unitSpringK);
  const k = tSupportKinds(bc);
  const boxA = document.getElementById('tKAbox'), boxB = document.getElementById('tKBbox');
  if (boxA) boxA.innerHTML = k.A === 'res' ? kIn('iKA', isNaN(prevKA) ? defK : prevKA) : '';
  if (boxB) boxB.innerHTML = k.B === 'res' ? kIn('iKB', isNaN(prevKB) ? defK : prevKB) : '';
  tUpdateEstado();
  drawShaftDiagram();
}

// ── ESTADO DEL MODELO (cartel arriba del panel de datos) ──
// Una ecuación (ΣT = 0); incógnitas: la reacción de A (siempre restringido) y la de
// B si está empotrado o con resorte.
function tUpdateEstado() {
  const el = document.getElementById('tEstado');
  if (!el) return;
  const k = tSupportKinds(iBC());
  const deg = (k.B === 'libre' ? 1 : 2) - 1;
  const nS = (k.A === 'res' ? 1 : 0) + (k.B === 'res' ? 1 : 0);
  const parts = [deg ? `Hiperestática (grado ${deg})` : 'Isostática'];
  if (k.A === 'emp' && k.B === 'emp') parts.push('empotrado en ambos extremos');
  else if (k.B === 'libre') parts.push(k.A === 'emp' ? 'empotrado en A, libre en B' : 'resorte en A, libre en B');
  if (nS) parts.push(nS === 1 ? '1 apoyo elástico' : '2 apoyos elásticos');
  const cls = loads.length ? 'ok' : 'warn';
  if (!loads.length) parts.push('sin cargas');
  const ico = cls === 'ok' ? '<path d="M20 6 9 17l-5-5"/>' : '<path d="M12 8v5"/><path d="M12 16.5v.5"/><circle cx="12" cy="12" r="9.5"/>';
  el.className = 'estado ' + cls;
  el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${ico}</svg><span>${parts.join(' · ')}</span>`;
}

function getKA() {
  const el = document.getElementById('iKA');
  if (!el) return 0;
  const v = parseSci(el.value);
  return isNaN(v) ? 0 : Math.max(0, u2si_springK(v));
}

function getKB() {
  const el = document.getElementById('iKB');
  if (!el) return 0;
  const v = parseSci(el.value);
  return isNaN(v) ? 0 : Math.max(0, u2si_springK(v));
}

// ── LOADS ─────────────────────────────────────────────────────
function addLoad(tipo) {
  tPushUndo();
  const L = +iL();
  const id = ++lid;
  // Default values are defined in SI (N·m, N·m/m) and converted to the current
  // user units, so the seeded example stays physically sensible in any unit system
  // (stored as user units, converted back to SI at solve time).
  const u = v => +(v * currentUnits.fromSI_moment).toPrecision(6);
  if (tipo === 'pun') loads.push({id,tipo,x:+(L/2).toFixed(4),val:u(500)});
  else if (tipo === 'dis') loads.push({id,tipo,xa:0,xb:+L.toFixed(4),val:u(1000)});
  else if (tipo === 'tri') loads.push({id,tipo,xa:0,xb:+L.toFixed(4),va:u(1000),vb:0});
  else loads.push({id,tipo,xa:0,xb:+L.toFixed(4),expr:`${u(2899.93)}*(1+(x/L)^2)`});
  renderLoads();
}

function delLoad(id) {
  const i = loads.findIndex(l => l.id === id);
  if (i < 0) return;
  tPushUndo();
  loads.splice(i,1);
  renderLoads();
}

function setLoad(id, field, val) {
  const l = loads.find(l => l.id === id);
  if (!l) return;
  tTrackEdit();
  if (field === 'expr') {
    l[field] = val;
  } else {
    const n = typeof val === 'number' ? val : parseSci(String(val));
    l[field] = isNaN(n) ? (typeof val === 'string' ? +val : 0) : n;
  }
  tUpdateLoadSummary(l);
  clearTimeout(_tShaftRedrawTimer);
  _tShaftRedrawTimer = setTimeout(drawShaftDiagram, 120);
}

const T_LOAD_INFO = { pun: { tag: 'T', name: 'Puntual' }, dis: { tag: 't', name: 'Distribuida' }, tri: { tag: 't', name: 'Triangular' }, pol: { tag: 't(x)', name: 'Polinomio' } };
function tLoadSummary(l) {
  const u = currentUnits;
  const at = l.tipo === 'pun' ? `x = ${fmtX(+l.x || 0)} m` : `${fmtX(+l.xa || 0)} → ${fmtX(l.xb != null ? +l.xb : iL())} m`;
  let det;
  if (l.tipo === 'pun') det = `${fmtSI(+l.val || 0)} ${u.unitMoment}`;
  else if (l.tipo === 'dis') det = `${fmtSI(+l.val || 0)} ${u.unitMomentPerLen}`;
  else if (l.tipo === 'tri') det = `${fmtSI(+l.va || 0)} → ${fmtSI(+l.vb || 0)} ${u.unitMomentPerLen}`;
  else det = u.unitMomentPerLen;
  return { det, at };
}
function tUpdateLoadSummary(l) {
  const el = document.getElementById('tLsum' + l.id);
  if (!el) return;
  const { det, at } = tLoadSummary(l);
  el.innerHTML = `${escHtml(det)}<span class="ri-at">${escHtml(at)}</span>`;
}

function renderLoads() {
  const u = currentUnits;
  document.getElementById('hLoad').style.display = loads.length ? 'none' : 'block';
  drawShaftDiagram();
  document.getElementById('cLoad').innerHTML = loads.map(l => {
    const info = T_LOAD_INFO[l.tipo] || T_LOAD_INFO.pol;
    const xF = (field, sym) => fRiF(sym, `<input type="number" inputmode="decimal" value="${+l[field] || 0}" step="0.001" onchange="setLoad(${l.id},'${field}',this.value)">`, 'm');
    const vF = (field, sym, unit) => fRiF(sym, fRiTxt(l[field] != null ? l[field] : 0, `setLoad(${l.id},'${field}',this.value)`), unit);
    let body;
    if (l.tipo === 'pun') body = xF('x', 'x') + vF('val', 'T', u.unitMoment + ' (+x)');
    else if (l.tipo === 'dis') body = xF('xa', 'x<sub>i</sub>') + xF('xb', 'x<sub>f</sub>') + vF('val', 't', u.unitMomentPerLen);
    else if (l.tipo === 'tri') body = xF('xa', 'x<sub>i</sub>') + xF('xb', 'x<sub>f</sub>') + vF('va', 't<sub>i</sub>', u.unitMomentPerLen) + vF('vb', 't<sub>f</sub>', u.unitMomentPerLen);
    else body = xF('xa', 'x<sub>i</sub>') + xF('xb', 'x<sub>f</sub>') +
      `<div class="r1"><div class="f"><label>t(x) en ${u.unitMomentPerLen} · variables: x, L, PI</label>
        <textarea onchange="setLoad(${l.id},'expr',this.value)">${escHtml(l.expr || '')}</textarea></div></div>
       <p class="ri-note">Operadores: + − * / ^ ( ) · ej.: 5*10^4*(1+(x/L)^2)</p>`;
    const { det, at } = tLoadSummary(l);
    return `<div class="ri ri-load ri-${l.tipo}">
      <div class="ri-h"><span class="ri-tag">${info.tag}</span><span class="ri-name">${info.name}<span class="ri-sub" id="tLsum${l.id}">${escHtml(det)}<span class="ri-at">${escHtml(at)}</span></span></span>
        <button class="del" type="button" onclick="delLoad(${l.id})" aria-label="Quitar carga ${info.name}">&#x2715;</button></div>
      ${body}
    </div>`;
  }).join('') + '<p class="ri-note">Signo: (+) vector según +x, regla de la mano derecha.</p>';
  if (!loads.length) document.getElementById('cLoad').innerHTML = '';
  tUpdateEstado();
}

// ── UTILS ─────────────────────────────────────────────────────
function iL() {
  if (segs.length) return segs[segs.length-1].xb;
  return 0.312;
}
// Datos de entrada (ver vFields/vPoint/vSpan en shared.js). '' si está todo bien.
function tValidate(L, bc) {
  if (!['FF', 'FC', 'SF', 'FS', 'SC', 'SS'].includes(bc)) return 'Elegí las condiciones de borde (apoyos).';
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], p = `Segmento ${i + 1}`;
    const e = vFields(s, [['d', 'el diámetro exterior d', 'req'], ['di', 'el diámetro interior', 'nonneg'],
                          ['d2', 'el diámetro exterior final', 'pos'], ['di2', 'el diámetro interior final', 'nonneg'],
                          ['G', 'el módulo G', 'req']], p)
           || (s.composite ? vFields(s, [['G2', 'el G del núcleo', 'req']], p) : '');
    if (e) return e;
  }
  for (let i = 0; i < loads.length; i++) {
    const l = loads[i], p = `Carga ${i + 1}`;
    let e = '';
    if (l.tipo === 'pun') e = vPoint(l.x, L, p) || vFinite(l, ['val'], p);
    else if (l.tipo === 'dis') e = vSpan(l, L, p) || vFinite(l, ['val'], p);
    else if (l.tipo === 'tri') e = vSpan(l, L, p) || vFinite(l, ['va', 'vb'], p);
    else if (l.tipo === 'pol') e = vSpan(l, L, p);
    else e = `${p}: tipo de carga desconocido ("${l.tipo}").`;
    if (e) return e;
  }
  const kOk = (id, lab) => {
    const el = document.getElementById(id); if (!el) return '';
    const v = parseSci(el.value);
    if (!isFinite(v)) return `La rigidez ${lab} del resorte no es un número válido.`;
    if (v < 0) return `La rigidez ${lab} del resorte no puede ser negativa.`;
    return '';
  };
  if (bc === 'SF' || bc === 'SC' || bc === 'SS') { const e = kOk('iKA', 'K_A'); if (e) return e; }
  if (bc === 'FS' || bc === 'SS') { const e = kOk('iKB', 'K_B'); if (e) return e; }
  return '';
}

function iN() { return clampN(document.getElementById('iN'), 30); }
function iBC(){ return document.getElementById('iBC').value; }
function showErr(m) {
  const e = document.getElementById('errBox');
  e.textContent = m;
  e.style.display = m ? 'block' : 'none';
}

// Las pestañas Geometría / Cargas se quitaron (panel en una columna)
function switchTab(name) {
  const el = document.getElementById(name === 'loads' ? 'cLoad' : 'cSeg');
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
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
    if (l.tipo === 'tri' && x >= l.xa - 1e-9 && x <= l.xb + 1e-9) {
      const span = l.xb - l.xa;
      const t = span > 1e-12 ? (x - l.xa) / span : 0;
      q += u2si_momentPerLen((+l.va || 0) * (1 - t) + (+l.vb || 0) * t);
    }
    if (l.tipo === 'pol' && x >= l.xa - 1e-9 && x <= l.xb + 1e-9) {
      const v = evalExpr(l.expr,x,L);
      if (!isNaN(v)) q += u2si_momentPerLen(v);
    }
  });
  return q;
}


function clearSelections() {
  Object.keys(selectedPoints).forEach(k => delete selectedPoints[k]);
  solve();
}

// ── CHARTS ────────────────────────────────────────────────────
let tSelQuiet = false;   // la lectura en x mueve la marca sin el recuadro con valores
const T_CHART_SYM = { cT: '|T|', cPhi: '|φ|', cTau: '|τ|', cQ: '|t|', cGJ: 'GJ' };
function mkChart(id, labels, data, color, yLbl, stepped, dec) {
  if (charts[id]) charts[id].destroy();
  dec = dec !== undefined ? dec : 3;

  const n = data.length;
  if (n === 0) return;

  // Rótulos (como en Flexión): |máx| con su x, resaltado; extremo de signo contrario;
  // extremos no nulos; optativos (se omiten si pisarían otro) en los saltos. En T(x),
  // x₀ donde T pasa por cero sin salto (ahí φ tiene su extremo).
  let iMax = 0;
  for (let i = 1; i < n; i++) if (Math.abs(data[i]) > Math.abs(data[iMax])) iMax = i;
  const threshold = Math.abs(data[iMax]) * 1e-3;
  const annotations = {};
  const sym = T_CHART_SYM[id] || '|y|';
  const seenV = [];   // un mismo valor se rotula una sola vez (tramos constantes, extremos)
  const pt = (key, xv, yv, content, hl, up, opt) => {
    if (!/^x0/.test(key)) { if (!hl && seenV.some(v => Math.abs(v - yv) <= Math.abs(data[iMax]) * 1e-6)) return; seenV.push(yv); }
    annotations[key] = { type: 'point', xValue: xv, yValue: yv, radius: hl ? 4.5 : 3.5, backgroundColor: color, borderColor: TH.c('bg'), borderWidth: 2,
      label: { display: true, content, hl, optional: !!opt, yAdjust: up ? -18 : 18 } };
  };
  if (Math.abs(data[iMax]) > 0)
    pt('pt' + iMax, labels[iMax], data[iMax], `${sym} máx = ${fmtSI(Math.abs(data[iMax]))} ${yLbl}` + (maxOnRange(labels, data, iMax) ? '' : ` · x = ${fmtX(+labels[iMax])} m`), true, data[iMax] >= 0);
  let iOpp = -1;
  for (let i = 0; i < n; i++) if (data[i] * data[iMax] < 0 && (iOpp < 0 || Math.abs(data[i]) > Math.abs(data[iOpp]))) iOpp = i;
  if (iOpp >= 0 && Math.abs(data[iOpp]) > threshold) pt('pt' + iOpp, labels[iOpp], data[iOpp], `${fmtSI(data[iOpp])} ${yLbl}`, false, data[iOpp] >= 0);
  [0, n - 1].forEach(i => { if (!annotations['pt' + i] && Math.abs(data[i]) > threshold) pt('pt' + i, labels[i], data[i], `${fmtSI(data[i])} ${yLbl}`, false, data[i] >= 0); });
  for (let i = 0; i + 1 < n; i++) {
    if (labels[i] !== labels[i + 1] || !(Math.abs(data[i] - data[i + 1]) > threshold)) continue;
    [[i, data[i] >= data[i + 1]], [i + 1, data[i + 1] > data[i]]].forEach(([j, up]) => {
      if (!annotations['pt' + j] && Math.abs(data[j]) > threshold) pt('pt' + j, labels[j], data[j], `${fmtSI(data[j])} ${yLbl}`, false, up, true);
    });
  }
  if (id === 'cT') {
    // x₀: T cambia de signo dentro de un tramo continuo (no en un salto)
    for (let i = 0; i + 1 < n; i++) {
      const a = data[i], b = data[i + 1];
      if (labels[i] === labels[i + 1] || !(a * b < 0)) continue;
      const xa = +labels[i], xb = +labels[i + 1], x0 = xa + (xb - xa) * a / (a - b);
      pt('x0_' + i, x0, 0, `x₀ = ${fmtX(x0)} m`, false, true);
    }
  }

  const selIdx = selectedPoints[id];
  if (selIdx !== undefined && selIdx >= 0 && selIdx < data.length) {
    const xSel = labels[selIdx];
    const ySel = data[selIdx];

    annotations['selectedLine'] = {
      type: 'line',
      xMin: xSel,
      xMax: xSel,
      borderColor: color,
      borderWidth: 1,
      borderDash: [3,3]
    };

    annotations['selectedPoint'] = {
      type: 'point',
      xValue: xSel,
      yValue: ySel,
      radius: 5,
      backgroundColor: TH.c('txt'),
      borderColor: color,
      borderWidth: 2
    };

    if (!tSelQuiet) annotations['selectedLabel'] = {
      type: 'label',
      xValue: xSel,
      yValue: ySel,
      backgroundColor: TH.c('bg'),
      borderColor: color,
      borderWidth: 1,
      color: TH.c('txt'),
      borderRadius: 6,
      padding: 6,
      content: [
        `x = ${fmtX(+xSel)} m`,
        `y = ${fmtSI(ySel)} ${yLbl}`
      ],
      font: {
        family: 'Geist Mono, monospace',
        size: 10
      },
      position: {
        x: 'start',
        y: 'top'
      },
      xAdjust: 10,
      yAdjust: -10
    };
  }

  const xyPts = labels.map((x, i) => ({ x: +x, y: data[i] }));
  const chart = new DGChart(document.getElementById(id), {
    type: 'line',
    data: {
      datasets: [{
        data: xyPts,
        borderColor: color,
        backgroundColor: color + '14',
        fill: true,
        tension: 0,
        pointRadius: () => tDiscPointR(id),
        pointBackgroundColor: TH.c('bg2'),
        pointBorderColor: color,
        pointBorderWidth: 1.4,
        pointHoverRadius: 4,
        pointHitRadius: 12,
        borderWidth: 1.5,
        stepped: stepped || false
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 280 },
      interaction: {
        mode: 'nearest',
        intersect: false
      },
      layout: { padLeft: T_PAD_L, padRight: T_PAD_R },
      onClick: (evt, elements, chartInstance) => {
        const points = chartInstance.getElementsAtEventForMode(
          evt,
          'nearest',
          { intersect: false },
          true
        ).filter(p => p.datasetIndex === 0);   // la serie de la malla fina no se selecciona

        if (points.length) {
          const clickedIdx = points[0].index;
          selectedPoints[id] = clickedIdx;
          if (LECT.t) { setTimeout(() => lectSet('t', +labels[clickedIdx], id, true), 0); return; }
          setTimeout(() => {   // rehacer el gráfico fuera de su propio manejador de eventos
            mkChart(id, labels, data, color, yLbl, stepped, dec);
            drawShaftDiagram();
            if (lastSolveData) {
              try {
                const eIdx = tPointToElem(id, clickedIdx);
                drawSectionPanelForElem(eIdx);
                if (tDiscOn) tDiscSelect(eIdx, true);
              } catch(e) {
                console.warn('Section panel draw error:', e);
              }
            }
          }, 0);
        }
      },
      onHover: (event, activeElements, chartInstance) => {
        chartInstance.canvas.style.cursor = activeElements.length ? 'crosshair' : 'default';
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
          bodyFont: { family: 'Geist Mono', size: 12 },
          callbacks: {
            title: (items) => `x = ${fmtX(items[0].parsed.x)} m`,
            label: (c) => `y = ${fmtSI(c.parsed.y)} ${yLbl}`
          }
        }
      },
      scales: {
        x: {
          type: 'linear', min: +labels[0], max: +labels[labels.length - 1],
          grid: { color: TH.rgba('txt',0.03) },
          ticks: {
            color: TH.c('txt4'),
            font: { family: 'Geist Mono', size: 10 },
            maxTicksLimit: 6,
            callback: v => fmtSI(+v, 4, 2)
          }
        },
        y: (() => {
          // If data is nearly constant (relative range < 0.1%), Chart.js zooms in
          // so much that floating-point noise looks like a wave. Fix: force a
          // minimum axis span of 5% of |mean| so the chart always looks flat.
          const yMin = Math.min(...data);
          const yMax = Math.max(...data);
          const yMid = (yMin + yMax) / 2;
          const yRange = yMax - yMin;
          const yAbs = Math.max(Math.abs(yMid), Math.abs(yMax), Math.abs(yMin));
          const relRange = yAbs > 1e-30 ? yRange / yAbs : 0;

          const yConfig = {
            grid: { color: TH.rgba('txt',0.03) },
            ticks: {
              color: TH.c('txt4'),
              font: { family: 'Geist Mono', size: 10 },
              maxTicksLimit: 5
            }
          };

          // Nearly constant: force a readable fixed span (5% of |mean|, min 1e-6)
          if (relRange < 0.001 && yAbs > 1e-30) {
            const span = Math.max(yAbs * 0.05, 1e-6);
            yConfig.min = yMid - span;
            yConfig.max = yMid + span;
            // Round tick labels to 3 significant figures so axis isn't 499.9999...
            yConfig.ticks.callback = function(v) {
              return parseFloat(v.toPrecision(6));
            };
          }

          return yConfig;
        })()
      }
    }
  });

  chart._args = [id, labels, data, color, yLbl, stepped, dec];
  charts[id] = chart;
  if (tDiscOn && _T_DISC_CHARTS.includes(id)) { tDiscDecorate(id, chart); tDiscUpdate(chart); }
}

// ── SOLVE ─────────────────────────────────────────────────────
// ── SOLVER SIN PANTALLA ───────────────────────────────────────
// Arma la malla, resuelve y devuelve T, τ y φ en los extremos de cada elemento y las reacciones.
// Lo usan solve() (malla del usuario) y la vista de discretización (malla fina y convergencia).
// No valida datos: eso lo hace solve() antes de llamarlo.
function tSolveCore(L, nps, bc) {
  // ── Malla: nodos en los extremos de cada segmento, en cada par puntual y en los bordes
  //    de las cargas repartidas (nada queda "redondeado" al nodo más cercano). Cada tramo
  //    entre esos puntos se divide en partes proporcionales a su largo.
  const brk = [0, L];
  segs.forEach(s => { brk.push(+s.xa, +s.xb); });
  loads.forEach(l => {
    if (l.tipo === 'pun') brk.push(+l.x || 0);
    else { brk.push(+l.xa || 0); brk.push(l.xb !== undefined ? +l.xb : L); }
  });
  const pts = brk.map(x => Math.max(0, Math.min(L, x))).filter(isFinite).sort((a, b) => a - b)
                 .filter((x, i, a) => i === 0 || x - a[i - 1] > L * 1e-9);
  const nTarget = segs.length * nps;
  const xN = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const m = Math.max(1, Math.round(nTarget * (b - a) / L));
    for (let k = 1; k <= m; k++) xN.push(k === m ? b : a + (b - a) * k / m);
  }
  const nEl = xN.length - 1;
  const ndof = nEl + 1;
  const le = L / nEl;                       // promedio (solo referencia)
  const leA = new Float64Array(nEl);
  for (let e = 0; e < nEl; e++) leA[e] = xN[e + 1] - xN[e];
  const nodeAt = x => {                      // índice del nodo en x (x siempre es un nodo de la malla)
    let best = 0;
    for (let i = 1; i <= nEl; i++) if (Math.abs(xN[i] - x) < Math.abs(xN[best] - x)) best = i;
    return best;
  };

  // Rigidez tridiagonal: kd = diagonal, ko[e] = K[e][e+1] = K[e+1][e]. (Antes era una matriz
  // densa n×n con LU O(n³): 2000 elementos tardaban ~17 s y 4000 colgaban la página.)
  const kd = new Float64Array(ndof), ko = new Float64Array(nEl);
  const GJe = new Float64Array(nEl);        // GJ equivalente del elemento: le / ∫dx/GJ
  // Gauss–Legendre de 4 puntos en [0,1] (exacto para secciones constantes; error ínfimo en conos)
  const GP = [[0.0694318442, 0.1739274226], [0.3300094782, 0.3260725774],
              [0.6699905218, 0.3260725774], [0.9305681558, 0.1739274226]];
  for (let e = 0; e < nEl; e++) {
    const xm = (xN[e] + xN[e + 1]) / 2;
    const segE = segs.find(s => xm >= s.xa - 1e-12 && xm <= s.xb + 1e-12);
    let flex = 0;
    for (const [g, w] of GP) {
      let xg = xN[e] + g * leA[e];
      if (segE) xg = Math.max(segE.xa, Math.min(segE.xb, xg));   // no salir del segmento del elemento
      flex += w * leA[e] / getGJ(xg, L);
    }
    const k = 1 / flex;
    GJe[e] = k * leA[e];
    kd[e] += k; kd[e+1] += k; ko[e] -= k;
  }

  const F = new Float64Array(ndof);
  const qVis = new Float64Array(nEl);  // SI N·m/m for display conversion

  // Vector de cargas consistente (funciones de forma lineales). f0e/f1e guardan la parte
  // repartida de cada elemento para recuperar T exacto en los extremos.
  const f0e = new Float64Array(nEl), f1e = new Float64Array(nEl);
  loads.forEach(l => {
    if (l.tipo === 'pun') {
      F[nodeAt(Math.max(0, Math.min(L, +l.x || 0)))] += u2si_moment(+l.val || 0);   // user → SI N·m
    } else {
      for (let e = 0; e < nEl; e++) {
        const x1 = xN[e], x2 = xN[e + 1];
        let a0 = 0, a1 = 0;
        for (const [g, w] of GP) {
          const xi = x1 + (x2 - x1) * g;
          let v = 0;
          if (l.tipo === 'dis' && xi >= l.xa - 1e-9 && xi <= l.xb + 1e-9)
            v = u2si_momentPerLen(+l.val || 0);
          if (l.tipo === 'tri' && xi >= l.xa - 1e-9 && xi <= l.xb + 1e-9) {
            const span = l.xb - l.xa;
            const t = span > 1e-12 ? (xi - l.xa) / span : 0;
            v = u2si_momentPerLen((+l.va || 0) * (1 - t) + (+l.vb || 0) * t);
          }
          if (l.tipo === 'pol' && xi >= l.xa - 1e-9 && xi <= l.xb + 1e-9) {
            const ev = evalExpr(l.expr, xi, L);
            if (!isNaN(ev)) v = u2si_momentPerLen(ev);
          }
          a0 += v * (1 - g) * w * (x2 - x1);
          a1 += v * g * w * (x2 - x1);
        }
        F[e] += a0; F[e+1] += a1;
        f0e[e] += a0; f1e[e] += a1;
      }
    }
  });
  for (let e = 0; e < nEl; e++) qVis[e] = qAt((xN[e] + xN[e + 1]) / 2, L);   // SI

  const Kd = Float64Array.from(kd), Ko = Float64Array.from(ko);
  const Ff = [...F];

  const fixed = [];
  let springA = 0;
  let springB = 0;

  if (bc === 'FF') {
    fixed.push(0, nEl);
  } else if (bc === 'FC') {
    fixed.push(0);
  } else if (bc === 'SF') {
    springA = getKA();
  } else if (bc === 'SC') {
    springA = getKA();   // spring at A
    fixed.push(nEl);     // fixed at B
  } else if (bc === 'FS') {
    fixed.push(0);
    springB = getKB();
  } else if (bc === 'SS') {
    springA = getKA();
    springB = getKB();
  }

  if (springA > 0) Kd[0] += springA;
  if (springB > 0) Kd[nEl] += springB;

  fixed.forEach(i => {          // φ = 0: fila y columna del GDL fuera del sistema
    Kd[i] = 1;
    if (i > 0) Ko[i - 1] = 0;
    if (i < nEl) Ko[i] = 0;
    Ff[i] = 0;
  });

  const phi = triSolve(Kd, Ko, Ff);
  if (!phi) return { err: 'No se puede resolver: el eje puede girar libremente (mecanismo). Revisá los apoyos y que las rigideces K de los resortes sean mayores que 0.' };

  // T en los extremos de cada elemento por equilibrio del elemento (exacto en los nodos):
  //   T_izq = k·Δφ + f0 ,  T_der = k·Δφ − f1   (dT/dx = −t)
  // τ en los extremos con el diámetro del extremo. T[e]/tau[e] = valores del extremo crítico.
  const TL = new Float64Array(nEl), TR = new Float64Array(nEl);
  const tauL = new Float64Array(nEl), tauR = new Float64Array(nEl);
  const T = [], tau = [], dE = [];
  const tauAtX = (Tv, x, s) => {
    const len = s.xb - s.xa;
    const tt = len > 1e-12 ? Math.max(0, Math.min(1, (x - s.xa) / len)) : 0;
    const de2 = (s.d2 !== undefined) ? s.d2 : s.d;
    const de  = s.d + (de2 - s.d) * tt;
    const di2val = (s.di2 !== undefined) ? s.di2 : (s.di || 0);
    const di  = (s.di || 0) + (di2val - (s.di || 0)) * tt;
    const ro = de / 2, ri = di / 2;
    if (s.composite && ri > 0) {
      const GJ_eq = getGJ(x, L);
      const G_core = u2si_G(s.G2 || s.G), G_annulus = u2si_G(s.G);
      return Math.max(Math.abs(Tv) * ro * G_annulus / GJ_eq, Math.abs(Tv) * ri * G_core / GJ_eq);
    }
    const J = Math.PI / 2 * (ro**4 - ri**4);
    return Math.abs(Tv) * ro / J;
  };
  for (let e = 0; e < nEl; e++) {
    const k = GJe[e] / leA[e];
    TL[e] = k * (phi[e+1] - phi[e]) + f0e[e];
    TR[e] = k * (phi[e+1] - phi[e]) - f1e[e];
    const xm = (xN[e] + xN[e + 1]) / 2;
    const s = segs.find(s => xm >= s.xa - 1e-9 && xm <= s.xb + 1e-9) || segs[segs.length - 1];
    tauL[e] = tauAtX(TL[e], xN[e], s);
    tauR[e] = tauAtX(TR[e], xN[e + 1], s);
    const leftCrit = tauL[e] >= tauR[e];
    T.push(leftCrit ? TL[e] : TR[e]);
    tau.push(Math.max(tauL[e], tauR[e]));
    const len = s.xb - s.xa, tt = len > 1e-12 ? (xm - s.xa) / len : 0;
    const de2 = (s.d2 !== undefined) ? s.d2 : s.d;
    dE.push(s.d + (de2 - s.d) * tt);
  }

  const baseReacA = -(kd[0] * phi[0] + ko[0] * phi[1]) + F[0];
  const baseReacB = -(ko[nEl - 1] * phi[nEl - 1] + kd[nEl] * phi[nEl]) + F[nEl];

  const springAUsed = (bc === 'SF' || bc === 'SC' || bc === 'SS') ? getKA() : 0;
  const springBUsed = (bc === 'FS' || bc === 'SS') ? getKB() : 0;

  const reacA = fixed.includes(0)   ? baseReacA : springAUsed * phi[0];
  const reacB = fixed.includes(nEl) ? baseReacB : springBUsed * phi[nEl];

  return { xN, nEl, le, leA, GJe, K: { diag: kd, off: ko }, F, qVis, phi, TL, TR, tauL, tauR, T, tau, dE, reacA, reacB, fixed };
}

function solve() {
  showErr('');
  const L = iL(), nps = iN(), bc = iBC();
  const u = currentUnits;

  if (!L || L <= 0) { showErr('Longitud inválida.'); return; }
  if (!segs.length) { showErr('Define al menos un segmento.'); return; }
  if (!loads.length) { showErr('Agrega al menos una carga.'); return; }

  // Validate hollow and composite sections
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if ((s.di > 0 || s.composite) && s.di >= s.d) {
      showErr(`Segmento ${i+1}: diámetro interior/interfaz ≥ exterior.`); return;
    }
    if (s.composite && s.d2 !== undefined && s.di2 !== undefined && s.di2 >= s.d2) {
      showErr(`Segmento ${i+1}: diámetro interfaz fin ≥ exterior fin.`); return;
    }
    if (s.composite && (!s.di || s.di <= 0)) {
      showErr(`Segmento ${i+1}: sección compuesta requiere D interfaz > 0.`); return;
    }
  }

  normalizeSegments();

  for (let i = 0; i < segs.length; i++) {
    if (segs[i].xb <= segs[i].xa) {
      showErr(`El segmento ${i + 1} tiene longitud no válida.`);
      return;
    }
  }
  { const vErr = tValidate(L, bc); if (vErr) { showErr(vErr); return; } }

  for (const l of loads) {
    if (l.tipo === 'pol') {
      const v = evalExpr(l.expr, L / 2, L);
      if (isNaN(v)) {
        showErr(`Expresión inválida: "${l.expr}"`);
        return;
      }
    }
  }

  const core = tSolveCore(L, nps, bc);
  if (core.err) { showErr(core.err); return; }
  const { xN, nEl, le, leA, GJe, F, qVis, phi, TL, TR, tauL, tauR, T, tau, dE, reacA, reacB } = core;

  const phiMax = Math.max(...phi.map(Math.abs));
  const tMax   = Math.max(...Array.from(TL).map(Math.abs), ...Array.from(TR).map(Math.abs));
  const tauMax = Math.max(...tau);
  const tauIdx = tau.indexOf(tauMax);
  const totalF = Array.from(F).reduce((a,b) => a + b, 0);

  // includeB: B entra en el equilibrio. FF, SC → B empotrado | FS, SS → B con resorte |
  // SF → B libre (reacB = 0, se incluye sin efecto). Ojo: en Torsión los códigos son
  // A–B con F = empotrado, C = libre, S = resorte, salvo SF = resorte–libre y SC =
  // resorte–empotrado (en Axial, SF = resorte–empotrado y SC = resorte–libre).
  const includeB = (bc === 'FF' || bc === 'SC' || bc === 'FS' || bc === 'SS' || bc === 'SF');
  // Signed sum: TA + TB (with sign) must equal totalF (with sign)
  const totalRShown = reacA + (includeB ? reacB : 0);
  const eqErrShown  = Math.abs(totalF - totalRShown) /
                      (Math.max(Math.abs(totalF), Math.abs(totalRShown)) + 1e-10);

  // ── Convert to display units ──────────────────────────────────
  const disp_T    = T.map(v => si2u_moment(v));
  const disp_qVis = Array.from(qVis).map(v => si2u_momentPerLen(v));
  const disp_tau  = tau.map(v => si2u_stress(v));
  // Series por extremos de elemento (x_izq, x_der) para T y τ: muestran saltos y la variación real
  const xsP = [], dTp = [], dTauP = [];
  for (let e = 0; e < nEl; e++) {
    xsP.push(xN[e].toFixed(6), xN[e+1].toFixed(6));
    dTp.push(si2u_moment(TL[e]), si2u_moment(TR[e]));
    // τ con signo: el de T (en sección circular elástica τ tiene un solo signo en toda la sección)
    dTauP.push(Math.sign(TL[e]) * si2u_stress(tauL[e]), Math.sign(TR[e]) * si2u_stress(tauR[e]));
  }
  const disp_GJ   = Array.from(GJe).map(v => si2u_GJ(v));
  const disp_phi  = phi.map(v => v * 1000);  // always mrad

  const disp_tMax   = si2u_moment(tMax);
  const disp_tauMax = si2u_stress(tauMax);
  const disp_reacA  = si2u_moment(reacA);
  const disp_reacB  = si2u_moment(reacB);
  const disp_totalR = si2u_moment(totalRShown);  // signed
  const disp_totalF = si2u_moment(totalF);  // signed

  document.getElementById('emptyState').style.display = 'none';
  document.getElementById('resContent').style.display = '';

  const xs  = xN.map(x => x.toFixed(6));
  const xsE = Array.from({length:nEl},  (_,i) => ((xN[i] + xN[i + 1]) / 2).toFixed(6));

  // Adaptive decimal places for small numbers
  const decT   = disp_tMax   < 0.01 ? 6 : disp_tMax   < 1 ? 4 : 2;
  const decTau = disp_tauMax < 0.01 ? 6 : disp_tauMax < 1 ? 4 : 3;
  const decGJ  = disp_GJ.reduce((m,v) => Math.max(m,Math.abs(v)),0) < 0.01 ? 5 : 2;

  mkChart('cQ',   xsE, disp_qVis, TH.c('teal'), u.unitMomentPerLen, false, 2);
  mkChart('cT',   xsP, dTp,       TH.c('blue'), u.unitMoment,       false, decT);
  mkChart('cPhi', xs,  disp_phi,  TH.c('green'), 'mrad',             false, 4);
  mkChart('cTau', xsP, dTauP,     TH.c('red'), u.unitStress,       false, decTau);
  mkChart('cGJ',  xsE, disp_GJ,  TH.c('purple'),  u.unitGJ,          true,  decGJ);

  // Update chart title units in DOM
  updateChartUnitLabels();


  // Resumen, tabla de máximos y verificación (equilibrio ΣT, compatibilidad φ_B)
  tRenderSummary({ xN, nEl, L, TL, TR, tauL, tauR, phi, reacA, reacB, totalF, bc });
  tApplyShow();

  // ── Store solve results and draw section panel at τ_max ───────
  lastSolveData = { T, tau, GJe, le, nEl, L, xN: Float64Array.from(xN), TL, TR, tauL, tauR, phi: Float64Array.from(phi), tauIdx, reacA, reacB, bc };
  try { tSolvedSnap = JSON.stringify(tGetProjectData()); } catch (e) { tSolvedSnap = null; }
  tDiscAfterSolve(tauIdx);
  // Reset selected points so we start fresh at τ_max location
  Object.keys(selectedPoints).forEach(k => delete selectedPoints[k]);
  selectedPoints['cTau'] = tauL[tauIdx] >= tauR[tauIdx] ? 2 * tauIdx : 2 * tauIdx + 1;
  setTimeout(() => {
    drawSectionPanelForElem(tauIdx);
    // Also re-render cTau to show the selected point
    mkChart('cTau', xsP, dTauP, TH.c('red'), u.unitStress, false, decTau);
    drawShaftDiagram();                       // reacciones y x elegida en el esquema
    if (LECT.t) { LECT.t.x = xTauSel(); lectRender('t'); }
  }, 80);
}


// ── SECCIÓN TRANSVERSAL Y τ(r) (SVG) ─────────────────────────
// La sección en la x de la lectura (si cae en el elemento) o en el centro del elemento. A la izquierda
// el círculo (hueco o con núcleo); a la derecha τ(r): eje r vertical alineado con el radio dibujado
// (r = 0 en el centro, rₑ arriba) y τ hacia la derecha, de un solo lado con el signo de T en los rótulos.
// Pasar el cursor (o tocar) por el círculo o el gráfico lee τ en ese radio.
let stpDiagState = null;
function drawSectionPanel(elemIdx) {
  try {
  if (!lastSolveData) return drawSectionPanelEmpty();
  const { nEl, xN, TL, TR } = lastSolveData;
  const u = currentUnits;
  if (elemIdx < 0 || elemIdx >= nEl) return;
  const host = document.getElementById('tSecSvg');
  if (!host) return;
  const xa = xN[elemIdx], xb = xN[elemIdx + 1];
  const xm = (xa + xb) / 2;
  const x = (tReadX !== null && tReadX >= xa - 1e-9 && tReadX <= xb + 1e-9) ? tReadX : xm;
  // tramo por el centro del elemento (en un cambio de sección manda el elemento elegido)
  const s = segs.find(q => xm >= q.xa - 1e-9 && xm <= q.xb + 1e-9) || segs[segs.length - 1];
  const sLen = s.xb - s.xa, tt = sLen > 1e-12 ? Math.max(0, Math.min(1, (x - s.xa) / sLen)) : 0;
  const de2 = s.d2 !== undefined ? s.d2 : s.d, di2v = s.di2 !== undefined ? s.di2 : (s.di || 0);
  const de = s.d + (de2 - s.d) * tt, di = (s.di || 0) + (di2v - (s.di || 0)) * tt;
  const ro = de / 2, ri = di / 2;
  const isComposite = !!s.composite && ri > 0, isHollow = !s.composite && ri > 0;
  const Tx = TL[elemIdx] + (TR[elemIdx] - TL[elemIdx]) * ((xb - xa) > 1e-15 ? (x - xa) / (xb - xa) : 0);
  const Ga = u2si_G(s.G), Gc = u2si_G(s.G2 || s.G);
  const Jo = Math.PI / 2 * (ro ** 4 - ri ** 4), Jc = Math.PI / 2 * ri ** 4;
  const GJx = isComposite ? Ga * Jo + Gc * Jc : Ga * Jo;
  // τ(r) [Pa], magnitud; en el núcleo de una compuesta τ = T·r·G₂/GJ
  const tauAt = (r, core) => {
    if (r <= 0) return 0;
    if (isComposite) return Math.abs(Tx) * r * (core ? Gc : Ga) / Math.max(GJx, 1e-60);
    if (isHollow && r < ri - 1e-15) return 0;
    return Math.abs(Tx) * r / Math.max(Jo, 1e-60);
  };
  const sg = Tx < 0 ? -1 : 1, st = v => fmtSI(sg * si2u_stress(v));
  const tO = tauAt(ro), tRa = isComposite ? tauAt(ri, false) : tauAt(ri), tRc = isComposite ? tauAt(ri, true) : 0;
  const tMaxPlot = Math.max(tO, tRa, tRc, 1e-30);
  const segIdx = segs.indexOf(s);
  const typeStr = isComposite ? 'compuesta' : isHollow ? 'hueca' : (tGetSecType(s) === 'variable' ? 'variable' : 'maciza');
  const mmS = v => fmtSI(v * 1000, 4, 2).replace(/,?0+$/, '').replace(/,$/, '');
  const dTxt = 'Ø ' + mmS(de) + (ri > 0 ? (isComposite ? ' · núcleo Ø ' : ' / ') + mmS(di) : '') + ' mm';

  // ── geometría ──
  const W = Math.max(300, host.clientWidth || 600), mob = W < 520;
  const H = mob ? 196 : 214;
  const R = Math.min(mob ? 56 : 70, (H - 60) / 2, W * 0.18);
  const cx = R + 14, cy = H / 2 + 8;
  const gx = cx + R + (mob ? 50 : 62);
  const gw = Math.max(60, Math.min(W - gx - (mob ? 86 : 110), 440));
  const k = gw / tMaxPlot;
  const ry = r => cy - R * r / ro;
  const f1 = v => (+v).toFixed(1);
  const C = { ink: TH.c('txt'), ink2: TH.c('txt2'), ink3: TH.c('txt3'), beam: TH.c('beam'), red: TH.c('red'), bg: TH.c('bg2'), cap: TH.c('cylcap'), guide: TH.rgba('txt', 0.35), ax: TH.rgba('txt', 0.45) };
  const MONO = 'font-family="Geist Mono, ui-monospace, monospace"';
  const T_ = (x, y, t, o = {}) => `<text x="${f1(x)}" y="${f1(y)}" ${MONO} font-size="${o.size || 11.5}" fill="${o.fill || C.ink3}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.weight ? ` font-weight="${o.weight}"` : ''}>${t}</text>`;
  const o = [];
  // sección
  o.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(R)}" fill="${C.cap}" stroke="${C.beam}" stroke-width="2"/>`);
  if (isHollow) o.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(R * ri / ro)}" fill="${C.bg}" stroke="${C.beam}" stroke-width="1.5"/>`);
  if (isComposite) o.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(R * ri / ro)}" fill="${TH.rgba('txt', 0.08)}" stroke="${C.ink2}" stroke-width="1.2" stroke-dasharray="3 3"/>`);
  o.push(`<line x1="${f1(cx - R - 8)}" y1="${f1(cy)}" x2="${f1(cx + R + 8)}" y2="${f1(cy)}" stroke="${C.ink3}" stroke-width=".8" stroke-dasharray="12 3 2 3"/><line x1="${f1(cx)}" y1="${f1(cy - R - 8)}" x2="${f1(cx)}" y2="${f1(cy + R + 8)}" stroke="${C.ink3}" stroke-width=".8" stroke-dasharray="12 3 2 3"/>`);
  o.push(`<line x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(cx)}" y2="${f1(cy - R)}" stroke="${C.red}" stroke-width="1.6"/>`);
  // guías de rₑ y rᵢ hasta el valor de τ
  const tipX = t => gx + t * k;
  // (cortadas donde va el número de r, para no tacharlo)
  const guide = (r, tv, lab) => {
    const cut = gx - 10 - (lab ? 7.2 * lab.length : 0);
    o.push(`<line x1="${f1(cx)}" y1="${f1(ry(r))}" x2="${f1(cut)}" y2="${f1(ry(r))}" stroke="${C.guide}" stroke-width="1" stroke-dasharray="2 3"/>`);
    if (tipX(tv) > gx + 1) o.push(`<line x1="${f1(gx)}" y1="${f1(ry(r))}" x2="${f1(tipX(tv))}" y2="${f1(ry(r))}" stroke="${C.guide}" stroke-width="1" stroke-dasharray="2 3"/>`);
  };
  const riLab = ri > 0 && R * ri / ro > 13 && R * (ro - ri) / ro > 13;
  guide(ro, tO, mmS(ro));
  if (ri > 0) guide(ri, Math.max(tRa, tRc), riLab ? mmS(ri) : '');
  // ejes del gráfico
  o.push(`<line x1="${f1(gx)}" y1="${f1(cy + 6)}" x2="${f1(gx)}" y2="${f1(ry(ro) - 12)}" stroke="${C.ax}" stroke-width="1.2"/><line x1="${f1(gx)}" y1="${f1(cy)}" x2="${f1(gx + gw + 10)}" y2="${f1(cy)}" stroke="${C.ax}" stroke-width="1.2"/>`);
  const P = pts => pts.map(([a, b]) => f1(a) + ',' + f1(b)).join(' ');
  const area = (pts, op) => o.push(`<polygon points="${P(pts)}" fill="${C.red}" opacity="${op}"/>`);
  const line = (pts, w = 2.2, extra = '') => o.push(`<polyline points="${P(pts)}" fill="none" stroke="${C.red}" stroke-width="${w}" ${extra}/>`);
  const dot = (x, y) => o.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="3" fill="${C.red}"/>`);
  if (Math.abs(Tx) > 0 && tO > 0) {
    if (isComposite) {
      area([[gx, cy], [tipX(tRc), ry(ri)], [gx, ry(ri)]], 0.12);
      area([[gx, ry(ri)], [tipX(tRa), ry(ri)], [tipX(tO), ry(ro)], [gx, ry(ro)]], 0.2);
      line([[gx, cy], [tipX(tRc), ry(ri)]], 2, 'stroke-dasharray="5 3"');
      line([[tipX(tRa), ry(ri)], [tipX(tO), ry(ro)]]);
      o.push(`<line x1="${f1(tipX(tRc))}" y1="${f1(ry(ri))}" x2="${f1(tipX(tRa))}" y2="${f1(ry(ri))}" stroke="${C.red}" stroke-width="1" stroke-dasharray="2 2"/>`);
      dot(tipX(tRc), ry(ri)); dot(tipX(tRa), ry(ri));
    } else if (isHollow) {
      area([[gx, ry(ri)], [tipX(tRa), ry(ri)], [tipX(tO), ry(ro)], [gx, ry(ro)]], 0.2);
      line([[tipX(tRa), ry(ri)], [tipX(tO), ry(ro)]]);
      dot(tipX(tRa), ry(ri));
    } else {
      area([[gx, cy], [tipX(tO), ry(ro)], [gx, ry(ro)]], 0.2);
      line([[gx, cy], [tipX(tO), ry(ro)]]);
    }
    dot(tipX(tO), ry(ro));
    o.push(T_(tipX(tO) + 8, ry(ro) + 4.5, st(tO), { size: 13, fill: C.ink, weight: 500 }));
    if (ri > 0) {
      if (isComposite) {
        const big = tRc > tRa, xr = tipX(Math.max(tRa, tRc)), xl = tipX(Math.min(tRa, tRc));
        o.push(T_(xr + 8, ry(ri) + 4.5, st(Math.max(tRa, tRc)) + (big ? ' núcleo' : ' anillo'), { size: 12, fill: C.ink }));
        const lowLab = st(Math.min(tRa, tRc)) + (big ? ' anillo' : ' núcleo');
        if (xl - gx > 70) o.push(T_(xl - 8, ry(ri) + 4.5, lowLab, { size: 12, fill: C.ink2, anchor: 'end' }));
        else o.push(T_(xl + 4, ry(ri) + 17, lowLab, { size: 12, fill: C.ink2 }));
      } else o.push(T_(tipX(tRa) + 8, ry(ri) + 4.5, st(tRa), { size: 12, fill: C.ink }));
    }
  } else {
    o.push(T_(gx + 12, cy - R / 2, 'T = 0 en esta x: τ = 0', { size: 12, fill: C.ink2 }));
  }
  // marcas de r (mm) y títulos de ejes
  o.push(T_(gx - 6, ry(ro) + 4, mmS(ro), { anchor: 'end' }));
  if (riLab) o.push(T_(gx - 6, ry(ri) + 4, mmS(ri), { anchor: 'end' }));
  o.push(T_(gx - 6, cy + 4, '0', { anchor: 'end' }));
  o.push(T_(gx, ry(ro) - 17, 'r [mm]', { anchor: 'middle' }));
  o.push(T_(gx + gw + 10, cy + 18, 'τ [' + u.unitStress + ']', { anchor: 'end' }));
  o.push('<g id="tSecHover" pointer-events="none"></g>');
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Sección en x = ${fmtX(x)} m, ${typeStr} ${dTxt}: τ(r) lineal con el radio, ${st(tO)} ${u.unitStress} en el borde" style="display:block;touch-action:none;cursor:crosshair">${o.join('')}</svg>`;

  document.getElementById('stpXBadge').textContent = 'S' + (segIdx + 1) + ' · ' + typeStr + ' ' + dTxt;
  document.getElementById('stpXTitle').textContent = 'x = ' + fmtX(x) + ' m';
  const Jtxt = (() => {
    const cm = /cm/.test(u.unitStress), f = cm ? 1e8 : 1e12;
    return isComposite ? `GJ = ${fmtSI(GJx * (u.fromSI_GJ || 1))} ${u.unitGJ}`
                       : `J = ${fmtSI(Jo * f)} ${cm ? 'cm⁴' : 'mm⁴'}`;
  })();
  const info = document.getElementById('stpInfo');
  info.innerHTML = `<span>T = <b style="color:var(--blue)">${fmtSI(si2u_moment(Tx))} ${u.unitMoment}</b></span><span>${Jtxt}</span>` +
    `<span>${isComposite ? 'τ = T·r·G / GJ (G del material en r)' : 'τ = T·r / J'}</span><span id="stpRead" class="stp-read"></span>`;
  stpDiagState = { elemIdx, x, ro, ri, R, cx, cy, gx, k, ry, tauAt, isComposite, isHollow, sg };
  stpAttachEvents(host);
  } catch (e) { console.warn('drawSectionPanel error:', e); }
}

// lectura de τ en un radio: círculo de radio r en la sección, guía y punto en τ(r), valor abajo
function stpHover(clientX, clientY) {
  const S = stpDiagState, host = document.getElementById('tSecSvg');
  if (!S || !host) return;
  const svg = host.querySelector('svg'), g = svg && svg.querySelector('#tSecHover');
  if (!g) return;
  const b = svg.getBoundingClientRect(), mx = clientX - b.left, my = clientY - b.top;
  let r;
  if (mx < S.cx + S.R + 10) r = Math.hypot(mx - S.cx, my - S.cy) / S.R * S.ro;     // sobre la sección: distancia al centro
  else r = (S.cy - my) / S.R * S.ro;                                                 // sobre el gráfico: altura
  r = Math.max(0, Math.min(S.ro, r));
  const inHole = S.isHollow && r < S.ri;
  const core = S.isComposite && r <= S.ri;
  const t = inHole ? 0 : S.tauAt(r, core), y = S.ry(r), rp = S.R * r / S.ro, tx = S.gx + t * S.k;
  const red = TH.c('red'), ink = TH.c('txt');
  g.innerHTML = `<circle cx="${S.cx}" cy="${S.cy}" r="${rp.toFixed(1)}" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="3 3" opacity=".7"/>` +
    `<line x1="${S.cx}" y1="${y.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${ink}" stroke-width="1" stroke-dasharray="2 3" opacity=".6"/>` +
    (inHole ? '' : `<circle cx="${tx.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${red}" stroke="${ink}" stroke-width="1.5"/>`);
  const rd = document.getElementById('stpRead');
  if (rd) rd.innerHTML = `r = <b>${fmtSI(r * 1000, 4, 2)} mm</b> → τ = <b style="color:var(--red)">${inHole ? '0 (hueco)' : fmtSI(S.sg * si2u_stress(t)) + ' ' + currentUnits.unitStress}</b>` +
    (S.isComposite ? ` · ${core ? 'núcleo' : 'anillo'}` : '');
}
function stpHoverOff() {
  const host = document.getElementById('tSecSvg'), g = host && host.querySelector('#tSecHover');
  if (g) g.innerHTML = '';
  const rd = document.getElementById('stpRead'); if (rd) rd.innerHTML = '';
}
function stpAttachEvents(host) {
  if (host._stpOn) return;
  host._stpOn = true;
  host.addEventListener('pointermove', e => stpHover(e.clientX, e.clientY));
  host.addEventListener('pointerdown', e => stpHover(e.clientX, e.clientY));
  host.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') stpHoverOff(); });
}

function drawSectionPanelEmpty() {
  const host = document.getElementById('tSecSvg');
  if (!host) return;
  stpDiagState = null;
  const W = Math.max(300, host.clientWidth || 600), H = W < 520 ? 196 : 214, R = Math.min(W < 520 ? 56 : 70, (H - 60) / 2);
  const cx = R + 14, cy = H / 2 + 8;
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Sección: todavía sin calcular" style="display:block">` +
    `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${TH.rgba('txt', 0.18)}" stroke-width="1.5" stroke-dasharray="4 5"/>` +
    `<text x="${cx + R + 30}" y="${cy + 4}" font-family="Geist, system-ui, sans-serif" font-size="13" fill="${TH.c('txt3')}">Calculá y tocá un diagrama para ver la sección en esa x.</text></svg>`;
  const b = document.getElementById('stpXBadge'); if (b) b.textContent = '';
  const t = document.getElementById('stpXTitle'); if (t) t.textContent = '';
  const i = document.getElementById('stpInfo'); if (i) i.innerHTML = '';
}

function drawSectionPanelFromSelected() {
  const priority = ['cT','cTau','cPhi','cGJ','cQ'];
  for (const id of priority) {
    if (selectedPoints[id] !== undefined) {
      drawSectionPanel(tPointToElem(id, selectedPoints[id]));
      return;
    }
  }
  drawSectionPanelEmpty();
}

function drawSectionPanelForElem(elemIdx) {
  drawSectionPanel(elemIdx);
}

// Índice de punto de un gráfico → elemento. T y τ tienen dos puntos por elemento; φ uno por nodo.
function tPointToElem(id, idx) {
  if (!lastSolveData) return idx;
  const n = lastSolveData.nEl;
  if (id === 'cT' || id === 'cTau') return Math.min(Math.floor(idx / 2), n - 1);
  return Math.max(0, Math.min(idx, n - 1));
}

function drawSectionPanelResize() {
  if (lastSolveData) {
    drawSectionPanelFromSelected();
  } else {
    drawSectionPanelEmpty();
  }
}

function drawSegBarData(cvs, xsE, dE, L) {
  const W = cvs.offsetWidth || 600, H = 44;
  cvs.width = W;
  cvs.height = H;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0,0,W,H);

  const maxD = Math.max(...dE, 0.001);
  const pal = [TH.c('acc'),TH.c('blue'),TH.c('orange'),TH.c('teal'),TH.c('purple'),TH.c('red')];
  const n = xsE.length;

  xsE.forEach((x,i) => {
    const x1 = i / n * W, x2 = (i + 1) / n * W;
    const h = Math.max(4, dE[i] / maxD * (H - 6));
    const y = (H - h) / 2;
    const si = segs.findIndex(s => parseFloat(x) >= s.xa - 1e-9 && parseFloat(x) <= s.xb + 1e-9);
    ctx.fillStyle = pal[Math.max(0,si) % pal.length] + '22';
    ctx.fillRect(x1,y,x2-x1,h);

    // Draw hollow inner hole or composite core if applicable
    const seg = si >= 0 ? segs[si] : null;
    if (seg && (seg.di || 0) > 0) {
      const xm = parseFloat(x);
      const len = seg.xb - seg.xa;
      const tt = len > 1e-12 ? (xm - seg.xa) / len : 0;
      const di2val = (seg.di2 !== undefined) ? seg.di2 : seg.di;
      const di = seg.di + (di2val - seg.di) * tt;
      const hi = Math.max(0, di / maxD * (H - 6));
      const yi = (H - hi) / 2;
      if (seg.composite) {
        ctx.fillStyle = TH.rgba('purple',0.20);
      } else {
        ctx.fillStyle = TH.c('bg');
      }
      ctx.fillRect(x1, yi, x2-x1, hi);
    }
  });

  ctx.strokeStyle = TH.rgba('txt',0.08);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0,H/2);
  ctx.lineTo(W,H/2);
  ctx.stroke();
}

// ── SHAFT DIAGRAM ─────────────────────────────────────────────
// ── ESQUEMA DEL EJE (SVG, en perspectiva) ────────────────────
// Misma escala x que los diagramas (márgenes T_PAD_L / T_PAD_R iguales a los de
// DGChart con layout.padLeft / padRight). Diseño: tableros "Torsión · noche" y
// "Torsión · distribuidos" del lienzo (generador esquema_torsion.py, estilo '3d').
// Cilindros con sombreado, conos, tapas, juntas y escalones; anillos de par de un
// trazo; franja de intensidad para t(x) con anillos chicos que dan el sentido;
// reacciones en gris (después de calcular); cotas y rótulo de cada segmento.
const T_PAD_L = 60, T_PAD_R = 40;
let tSchemeOverlaps = 0;   // rótulos pisados en el último esquema (para las pruebas)

// x elegida en los diagramas (punto marcado), o null
function tSelectedX() {
  if (tReadX !== null && lastSolveData) return tReadX;
  for (const id of ['cT', 'cPhi', 'cTau', 'cQ', 'cGJ']) {
    const i = selectedPoints[id], ch = charts[id];
    if (i === undefined || !ch) continue;
    const p = ch.data.datasets[0].data[i];
    if (p) return +p.x;
  }
  return null;
}

// Apoyos del código de borde: A (x = 0) y B (x = L)
function tSupportKinds(bc) {
  const A = (bc === 'SF' || bc === 'SC' || bc === 'SS') ? 'res' : 'emp';
  const B = (bc === 'FF' || bc === 'SC') ? 'emp' : (bc === 'FS' || bc === 'SS') ? 'res' : 'libre';
  return { A, B };
}

function tSchemeSVG(W, selX, span, extra = 0) {
  const L = iL() || 1;
  const compact = W < 600;
  const X0 = span ? span[0] : T_PAD_L, X1 = span ? span[1] : W - T_PAD_R;
  const sx = x => X0 + (X1 - X0) * (+x) / L;
  const C = { ink: TH.c('txt'), ink2: TH.c('txt2'), ink3: TH.c('txt3'), beam: TH.c('beam'), load: TH.c('teal'), spring: TH.c('acc'),
              halo: TH.c('bg2'), acc: TH.c('acc'), bg: TH.c('bg'), cap: TH.c('cylcap') };
  const S = DGSym, r1 = v => Math.round(v * 10) / 10, FS = 12;
  const u = currentUnits, MU = u.unitMoment, QU = u.unitMomentPerLen;
  const v4 = v => fmtSI(v);
  const sg = segs.length ? segs : [{ xa: 0, xb: L, d: 0.05, di: 0 }];
  // radios: el diámetro mayor dibuja Rmax
  const Rmax = compact ? 20 : 24;
  const dmax = Math.max(...sg.map(s => Math.max(+s.d || 0, s.d2 !== undefined ? +s.d2 : 0))) || 1;
  const rad = d => (+d || 0) / 2 * (2 * Rmax / dmax);
  const segAt = x => sg.find(s => x >= s.xa - 1e-9 && x <= s.xb + 1e-9) || sg[sg.length - 1];
  const dAt = (s, x, key2, key1) => { const a = +s[key1] || 0, b = s[key2] !== undefined ? +s[key2] : a, len = (s.xb - s.xa) || 1; return a + (b - a) * (x - s.xa) / len; };
  const Rx = x => rad(dAt(segAt(x), x, 'd2', 'd'));
  // cargas repartidas: intensidad t(x) en unidades del usuario
  const tOf = l => x => l.tipo === 'dis' ? (+l.val || 0)
    : l.tipo === 'tri' ? (+l.va || 0) + ((+l.vb || 0) - (+l.va || 0)) * (x - (+l.xa || 0)) / (((+l.xb || L) - (+l.xa || 0)) || 1)
    : (evalExpr(l.expr, x, L) || 0);
  const dist = loads.filter(l => l.tipo === 'dis' || l.tipo === 'tri' || l.tipo === 'pol');
  const hs = compact ? 26 : 30;
  let tmax = 0, hpos = 0, hneg = 0;
  dist.forEach(l => { const f = tOf(l), a = +l.xa || 0, b = l.xb != null ? +l.xb : L; for (let i = 0; i <= 60; i++) tmax = Math.max(tmax, Math.abs(f(a + (b - a) * i / 60))); });
  dist.forEach(l => { const f = tOf(l), a = +l.xa || 0, b = l.xb != null ? +l.xb : L; for (let i = 0; i <= 60; i++) { const v = f(a + (b - a) * i / 60) / (tmax || 1); hpos = Math.max(hpos, hs * v); hneg = Math.max(hneg, -hs * v); } });
  const top = 6, conv = !compact;
  const yb = top + (conv ? 20 : 4) + (Rmax + 12) + (dist.length ? hpos + hneg + 16 : 18) + 14;
  const ysb = yb - Rmax - 14 - hneg;                       // línea base de la franja de intensidad
  const yRing = x => Rx(x) + 17;                            // radio de los anillos de par puntual
  const res = lastSolveData, solved = !!(res && Math.abs((res.L || L) - L) < 1e-9);
  // extra: aire adicional debajo del eje cuando los rótulos no entran (drawShaftDiagram reintenta)
  const yc = yb + (compact ? 104 : 96) + extra, ys = yc + 24;
  const H = ys + (segs.length ? 26 : 4);
  const lab = S.Labeler(W, top, H, C.halo, FS);
  // prueba cada variante (una línea, dos líneas) en todos los lugares y usa la que menos pisa
  const placeBest = (variants, col, cands, weight, optional) => {
    let best = variants[0], bp = Infinity;
    for (const v of variants) { const p = lab.test(v, cands); if (p < bp) { bp = p; best = v; } if (!p) break; }
    if (optional && bp > 0) return;                 // secundario (k en el celular): si no entra, va solo en los datos
    lab.place(best, col, cands, weight);
  };
  const jobsLoads = [], jobsReac = [], jobsK = [];
  const back = [], body = [], front = [], late = [];
  const bc = iBC(), kinds = tSupportKinds(bc);
  if (conv) {
    const t = '(+) vector según +x · regla de la mano derecha';
    late.push(`<text x="${W - 4}" y="${top + 12}" text-anchor="end" font-size="11" fill="${C.ink3}">${S.esc(t)}</text>`);
    lab.add([W - 4 - t.length * 11 * 0.61 - 2, top, W - 2, top + 16]);
  }
  // ── pares distribuidos: franja con signo respecto de la línea base + anillos chicos ──
  const reacX = solved ? [0, ...(kinds.B !== 'libre' ? [L] : [])] : [];
  dist.forEach(l => {
    const f = tOf(l), xa = Math.max(0, +l.xa || 0), xb = Math.min(L, l.xb != null ? +l.xb : L);
    if (!(xb > xa) || !tmax) return;
    const k = hs / tmax, Xa = sx(xa), Xb = sx(xb);
    const pts = []; for (let i = 0; i <= 80; i++) { const x = xa + (xb - xa) * i / 80; pts.push([sx(x), ysb - k * f(x)]); }
    const poly = [[Xa, ysb], ...pts, [Xb, ysb]].map(p => r1(p[0]) + ',' + r1(p[1])).join(' ');
    back.push(`<polygon points="${poly}" fill="${C.load}" opacity=".10"/>`);
    back.push(S.line(Xa, ysb, Xb, ysb, C.load, 1, 'opacity=".55"'));
    const nh = Math.floor((Xb - Xa) / 7);
    for (let i = 1; i < nh; i++) { const X = Xa + (Xb - Xa) * i / nh, v = f(xa + (xb - xa) * i / nh); if (Math.abs(v) > 0.02 * tmax) back.push(S.line(X, ysb, X, ysb - k * v, C.load, 1, 'opacity=".35"')); }
    back.push(`<polyline points="${poly}" fill="none" stroke="${C.load}" stroke-width="1.6" stroke-linejoin="round"/>`);
    const ymin = Math.min(ysb, ...pts.map(p => p[1])), ymax = Math.max(ysb, ...pts.map(p => p[1]));
    lab.add([Xa - 2, ymin - 2, Xb + 2, ymax + 2]);
    // anillos chicos sobre el eje (sentido de t en cada lugar)
    const nr = Math.max(compact ? 2 : 3, Math.floor((Xb - Xa) / (compact ? 42 : 64)));
    for (let i = 0; i < nr; i++) {
      const x = xa + (xb - xa) * (i + 0.5) / nr, v = f(x);
      if (Math.abs(v) < 0.04 * tmax) continue;
      if (reacX.some(xr => Math.abs(sx(x) - sx(xr)) < (compact ? 30 : 34) + 16)) continue;
      const rg = S.ring3d(sx(x), yb, Rx(x) + 11, v > 0, C.load, 1.6, C.halo, 10, 8);
      back.push(rg.back); front.push(rg.front);
    }
    let Rloc = 0; for (let i = 0; i <= 40; i++) Rloc = Math.max(Rloc, Rx(xa + (xb - xa) * i / 40));
    lab.add([Xa - 2, yb - Rloc - 13, Xb + 2, yb + Rloc + 13]);
    // rótulos de la franja
    const near = (xr, v) => { const Yr = ysb - k * v; return v >= 0 ? [Yr - 6] : [Yr + 16]; };
    const put = (xr, txt) => {
      const v = f(xr), Xr = sx(xr), an = Math.abs(xr - xa) < 1e-9 ? 'start' : Math.abs(xr - xb) < 1e-9 ? 'end' : 'middle', dx = an === 'start' ? 4 : an === 'end' ? -4 : 0;
      lab.place(txt, C.load, [...near(xr, v).map(y => [Xr + dx, y, an]), [Xr + dx, ymin - 6, an], [Xr + dx, ymin - 22, an]]);
    };
    if (l.tipo === 'dis') put((xa + xb) / 2, 't = ' + v4(Math.abs(+l.val || 0)) + ' ' + QU);
    else if (l.tipo === 'tri') { if (+l.va) put(xa, v4(+l.va) + ' ' + QU); if (+l.vb) put(xb, v4(+l.vb) + ' ' + QU); }
    else put((xa + xb) / 2, 't(x) = ' + (l.expr || ''));
  });
  // ── eje: cilindros, conos, huecos, compuestos ──
  const gid = 'tcyl' + Math.random().toString(36).slice(2, 7);
  body.push(`<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TH.c('cyl1')}"/><stop offset=".28" stop-color="${TH.c('cyl2')}"/><stop offset=".55" stop-color="${TH.c('cyl3')}"/><stop offset="1" stop-color="${TH.c('cyl4')}"/></linearGradient></defs>`);
  const R1 = s => rad(s.d), R2 = s => rad(s.d2 !== undefined ? s.d2 : s.d);
  const ri1 = s => rad(s.di || 0), ri2 = s => rad(s.di2 !== undefined ? s.di2 : (s.di || 0));
  // Vista: se mira desde −x y de frente (como los anillos de par: la mitad de adelante va a la derecha).
  // Se ven las caras izquierdas (normal −x); el extremo derecho de cada tramo es solo su silueta (media
  // elipse hacia la derecha). Se dibuja de derecha a izquierda: lo de la izquierda queda más cerca y tapa.
  // · escalón que baja (grueso → fino): la silueta redondeada del grueso tapa el arranque del fino
  // · escalón que sube (fino → grueso): se ve la cara izquierda del grueso (anillo) y el fino sale de ella
  // · mismo diámetro: junta (mitad de adelante llena, la de atrás a trazos)
  const ARC = (x, R, side) => `M${r1(x)},${r1(yb - R)} A${r1(0.34 * R)},${r1(R)} 0 0 ${side > 0 ? 1 : 0} ${r1(x)},${r1(yb + R)}`;
  for (let i = sg.length - 1; i >= 0; i--) {
    const s = sg[i], prv = sg[i - 1], nxt = sg[i + 1];
    const x0 = sx(s.xa), x1 = sx(s.xb), Ra = R1(s), Rb = R2(s);
    const round = nxt || kinds.B !== 'emp';                // contra el muro de B el extremo queda recto
    const rxb = 0.34 * Rb;
    body.push(`<path d="M${r1(x0)},${r1(yb - Ra)} L${r1(x1)},${r1(yb - Rb)}` + (round ? ` A${r1(rxb)},${r1(Rb)} 0 0 1 ${r1(x1)},${r1(yb + Rb)}` : ` L${r1(x1)},${r1(yb + Rb)}`) + ` L${r1(x0)},${r1(yb + Ra)} Z" fill="url(#${gid})"/>`);
    body.push(S.line(x0, yb - Ra, x1, yb - Rb, C.beam, 1.6) + S.line(x0, yb + Ra, x1, yb + Rb, C.beam, 1.6));
    if ((+s.di || 0) > 0) {
      const a = ri1(s), b = ri2(s), dash = s.composite ? 'stroke-dasharray="2 3"' : 'stroke-dasharray="6 4"';
      [-1, 1].forEach(k => body.push(S.line(x0 + 2, yb + k * a, x1 - 2, yb + k * b, s.composite ? C.ink2 : C.beam, 1, dash + ' opacity=".8"')));
    }
    if (round) {
      const junta = nxt && Math.abs(R1(nxt) - Rb) <= 0.5;
      body.push(`<path d="${ARC(x1, Rb, 1)}" fill="none" stroke="${C.beam}" stroke-width="${junta ? 1.4 : 1.6}"/>`);
      if (junta) body.push(`<path d="${ARC(x1, Rb, -1)}" fill="none" stroke="${C.beam}" stroke-width="1" stroke-dasharray="3 3" opacity=".6"/>`);
    }
    // cara izquierda a la vista: extremo A libre o con resorte, o escalón que sube
    const faceL = prv ? R2(prv) < Ra - 0.5 : kinds.A !== 'emp';
    if (faceL) {
      body.push(`<ellipse cx="${r1(x0)}" cy="${r1(yb)}" rx="${r1(0.34 * Ra)}" ry="${r1(Ra)}" fill="${C.cap}" stroke="${C.beam}" stroke-width="1.6"/>`);
      const ri = ri1(s);
      if (ri > 0 && !s.composite) body.push(`<ellipse cx="${r1(x0)}" cy="${r1(yb)}" rx="${r1(0.34 * ri)}" ry="${r1(ri)}" fill="${C.bg}" stroke="${C.beam}" stroke-width="1.2"/>`);
      if (ri > 0 && s.composite) body.push(`<ellipse cx="${r1(x0)}" cy="${r1(yb)}" rx="${r1(0.34 * ri)}" ry="${r1(ri)}" fill="none" stroke="${C.ink2}" stroke-width="1" stroke-dasharray="2 2"/>`);
    }
    lab.add([x0 - (faceL ? 0.34 * Ra : 0), yb - Math.max(Ra, Rb) - 1, x1 + (round ? rxb : 0), yb + Math.max(Ra, Rb) + 1]);
  }
  body.push(S.line(sx(0) - 14, yb, sx(L) + 14, yb, C.ink3, 0.8, 'stroke-dasharray="14 3 2 3" opacity=".9"'));
  // ── malla de elementos finitos (interruptor "Discretización") ──
  body.push(tDiscShaftOverlaySVG(sx, yb, Rmax));
  // ── pares puntuales ──
  loads.filter(l => l.tipo === 'pun').forEach(l => {
    const x = Math.max(0, Math.min(L, +l.x || 0)), X = sx(x), val = +l.val || 0;
    if (!val) return;
    const ry = Math.max(Rx(x - 1e-6), Rx(x + 1e-6)) + 17;
    const rg = S.ring3d(X, yb, ry, val > 0, C.load, 2.2, C.halo, 11, 9);
    back.push(rg.back); front.push(rg.front); lab.add(rg.box);
    const vt = v4(Math.abs(val)) + ' ' + MU, cands = [];
    const rows = [yb - ry - 10, yb + ry + 20, yb - ry - 26];
    for (let y = yb + ry + 36; y <= yc - 22; y += 16) rows.push(y);
    rows.forEach(y => cands.push([X, y, 'middle'], [X + 12, y, 'start'], [X - 12, y, 'end']));
    jobsLoads.push(() => placeBest(['T = ' + vt, ...(compact ? [['T =', vt]] : [])], C.load, cands, 500));
  });
  // ── apoyos ──
  const hW = Rmax + 14;
  const wall = (X, side) => {
    let o = S.line(X, yb - hW, X, yb + hW, C.beam, 2.4);
    for (let k = -hW + 2; k < hW; k += 7) o += S.line(X, yb + k, X + side * 9, yb + k + 7, C.beam, 1.1);
    front.push(o); lab.add([Math.min(X, X + side * 12) - 1, yb - hW - 1, Math.max(X, X + side * 12) + 1, yb + hW + 8]);
  };
  const spring = (X, side, k, name) => {
    const R = Rx(side < 0 ? 0 : L);
    if (side > 0) X += 0.34 * R;                              // en B el resorte sale de la punta de la silueta redondeada
    const zz = [[X, yb], [X + side * 4, yb]];
    for (let i = 1; i <= 6; i++) zz.push([X + side * (4 + i * 3.6), yb + (i % 2 ? -7 : 7)]);
    zz.push([X + side * 28, yb], [X + side * 31, yb]);
    let o = `<polyline points="${zz.map(p => r1(p[0]) + ',' + r1(p[1])).join(' ')}" fill="none" stroke="${C.spring}" stroke-width="1.8" stroke-linejoin="round"/>`;
    const Xw = X + side * 31, h = 13;
    o += S.line(Xw, yb - h, Xw, yb + h, C.beam, 2.2);
    for (let kk = -h + 2; kk < h; kk += 6) o += S.line(Xw, yb + kk, Xw + side * 7, yb + kk + 6, C.beam, 1);
    front.push(o); lab.add([Math.min(X, Xw + side * 8) - 1, yb - h - 2, Math.max(X, Xw + side * 8) + 1, yb + h + 6]);
    if (k) {
      const vk = v4(k) + ' ' + u.unitSpringK, an = side < 0 ? 'start' : 'end', d = side < 0 ? -2 : 2;
      const cands = [[X + d, yb - R - 12, an], [X + d, yb + R + 22, an], [X - side * 12, yb - R - 26, an]];
      for (let y = yb + R + 38; y <= yc - 22; y += 16) cands.push([X + d, y, an]);
      jobsK.push(() => placeBest(['k_' + name + ' = ' + vk, ['k_' + name + ' =', vk]], C.spring, cands, 400, compact));
    }
  };
  const kA = parseSci(document.getElementById('iKA')?.value), kB = parseSci(document.getElementById('iKB')?.value);
  if (kinds.A === 'emp') wall(sx(0), -1); else spring(sx(0), -1, isNaN(kA) ? 0 : kA, 'A');
  if (kinds.B === 'emp') wall(sx(L), 1); else if (kinds.B === 'res') spring(sx(L), 1, isNaN(kB) ? 0 : kB, 'B');
  // ── reacciones (después de calcular), en gris ──
  if (solved) {
    const rs = [[0, -(res.reacA || 0), 'A', 1]];
    if (kinds.B !== 'libre') rs.push([L, -(res.reacB || 0), 'B', -1]);
    rs.forEach(([xr, R, n, lado]) => {
      if (!(Math.abs(R) > 0)) return;
      const ry = Rx(xr) + 10, X = sx(xr) + lado * ((compact ? 16 : 20) + 0.34 * ry - 6);
      const rg = S.ring3d(X, yb, ry, R > 0, C.ink2, 1.5, C.halo, 8, 7);
      back.push(rg.back); front.push(rg.front); lab.add(rg.box);
      const an = lado > 0 ? 'start' : 'end', val = v4(si2u_moment(Math.abs(R))) + ' ' + MU;
      const one = 'T_' + n + ' = ' + val, two = ['T_' + n + ' =', val];
      const cands = [[X, yb + ry + 20, an], [sx(xr) + lado * 6, yb + ry + 18, an], [X, yb - ry - 10, an], [X + lado * 14, yb + ry + 34, an]];
      for (let y = yb + ry + 50; y <= yc - 22; y += 16) cands.push([X, y, an]);
      jobsReac.push(() => placeBest(compact ? [two, one] : [one, two], C.ink2, cands, 400));
    });
  }
  // la fila de cotas ocupa su lugar antes de ubicar los rótulos de abajo
  lab.add([0, yc - 18, W, H]);
  [...jobsLoads, ...jobsReac, ...jobsK].forEach(f => f());
  // ── cotas entre puntos notables y rótulo de cada segmento ──
  const ks = [...new Set([0, L, ...sg.map(s => +s.xb), ...loads.filter(l => l.tipo === 'pun').map(l => +l.x),
    ...dist.flatMap(l => [+l.xa || 0, l.xb != null ? +l.xb : L])].map(x => +Math.max(0, Math.min(L, x)).toFixed(9)))].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i], b = ks[i + 1]; if (b - a < L * 1e-6) continue;
    const txt = fmtSI(b - a, 4, 2) + ' m', w = txt.length * 12 * 0.61;
    late.push(S.line(sx(a), yc, sx(b), yc, C.ink3, 1) + S.line(sx(a) - 4, yc + 4, sx(a) + 4, yc - 4, C.ink3, 1.2) + S.line(sx(b) - 4, yc + 4, sx(b) + 4, yc - 4, C.ink3, 1.2));
    if (sx(b) - sx(a) > w + 8) late.push(`<text x="${r1((sx(a) + sx(b)) / 2)}" y="${yc - 6}" text-anchor="middle" font-size="12" fill="${C.ink2}">${txt}</text>`);
  }
  if (segs.length) sg.forEach((s, i) => {
    const a = sx(s.xa), b = sx(s.xb), mm = v => fmtX((+v || 0) * 1000);
    const var_ = s.d2 !== undefined, hol = (+s.di || 0) > 0, arr = compact ? '→' : ' → ';
    let d = 'Ø ' + mm(s.d) + (var_ ? arr + mm(s.d2) : '');
    if (hol) d += (s.composite ? ' · núcleo ' : ' / ') + mm(s.di) + (s.di2 !== undefined && var_ ? arr + mm(s.di2) : '');
    const cands = ['S' + (i + 1) + ' · ' + d + ' mm', 'S' + (i + 1) + ' · ' + d, 'S' + (i + 1)];
    const txt = cands.find(t => t.length * 12 * 0.61 < b - a - 8);
    late.push(S.line(a + 3, ys - 4, b - 3, ys - 4, C.beam, 1, 'opacity=".5"') + S.line(a + 3, ys - 8, a + 3, ys, C.beam, 1, 'opacity=".5"') + S.line(b - 3, ys - 8, b - 3, ys, C.beam, 1, 'opacity=".5"'));
    if (txt) late.push(`<text x="${r1((a + b) / 2)}" y="${ys + 14}" text-anchor="middle" font-size="12" fill="${C.ink2}">${S.esc(txt)}</text>`);
  });
  // x elegida en un diagrama
  if (selX !== null && selX !== undefined) late.push(S.line(sx(selX), top + 18, sx(selX), yc - 14, C.acc, 1.2, 'stroke-dasharray="4 3"'));
  tSchemeOverlaps = lab.overlaps();
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${S.FONT}" role="img" aria-label="Esquema del eje con apoyos, pares aplicados y reacciones">${back.join('')}${body.join('')}${front.join('')}${late.join('')}${lab.svg()}</svg>`, H };
}

function drawShaftDiagram() {
  const host = document.getElementById('tShaft');
  if (!host) return;
  const W = host.clientWidth;
  if (!W) return;
  // misma x que los diagramas: se mide el área de dibujo del primer diagrama visible
  let span = null;
  const ref = [...document.querySelectorAll('#tCharts .cc:not(.off) .dg-host')].find(e => e.offsetParent), hb = host.getBoundingClientRect();
  if (ref) {
    const rr = ref.getBoundingClientRect();
    if (rr.width > 100) span = [rr.left - hb.left + T_PAD_L, rr.right - hb.left - T_PAD_R];
    if (span && (span[0] < 30 || span[1] > W - 30)) span = null;
  }
  const selX = tSelectedX();
  let out = null;
  for (const extra of [0, 22, 44]) { out = tSchemeSVG(W, selX, span, extra); if (!tSchemeOverlaps) break; }
  host.innerHTML = out.svg;
  const badge = document.getElementById('tShaftBadge');
  if (badge) badge.textContent = selX !== null ? 'x = ' + fmtX(selX) + ' m' : '—';
}


// ══════════════════════════════════════════════════════════════
// ── DISCRETIZACIÓN: vista de la malla de elementos finitos ─────
// Interruptor "Discretización" (apagado por defecto). Muestra nodos y elementos,
// los nodos obligatorios (apoyos, pares puntuales, bordes de cargas repartidas y
// cambios de sección), un punto en cada extremo de elemento en los gráficos, y el
// elemento seleccionado con sus valores en los nodos i y j, más la tabla completa.
// ══════════════════════════════════════════════════════════════
let tDiscOn  = false;
let tDiscSel = null;     // índice del elemento seleccionado
let tDiscSig = null;     // firma de los datos resueltos (no dibujar una malla vieja)
let _tDiscInit = false;
const _T_DISC_CHARTS = ['cQ', 'cT', 'cPhi', 'cTau', 'cGJ'];
const _tSub = n => String(n).split('').map(c => '₀₁₂₃₄₅₆₇₈₉'[+c] || c).join('');

function tDiscInit() {
  if (_tDiscInit) return;
  _tDiscInit = true;
  try { tDiscOn = localStorage.getItem('mm1_tDisc') === '1'; } catch (e) { tDiscOn = false; }
  const cb = document.getElementById('tDiscToggle');
  if (cb) cb.checked = tDiscOn;
}

function tDiscSigNow() {
  try { return JSON.stringify(tGetProjectData()); } catch (e) { return null; }
}

// Nodos obligatorios: índice de nodo → lista de motivos (rótulos cortos)
function tDiscForced(xN) {
  const n = xN.length - 1, L = xN[n];
  const out = new Map();
  const add = (x, lab, why) => {
    let best = 0;
    for (let i = 1; i <= n; i++) if (Math.abs(xN[i] - x) < Math.abs(xN[best] - x)) best = i;
    if (Math.abs(xN[best] - x) > 1e-7 * Math.max(1, L)) return;
    if (!out.has(best)) out.set(best, []);
    const arr = out.get(best);
    if (!arr.some(a => a.lab === lab)) arr.push({ lab, why });
  };
  add(0, 'A', 'apoyo A');
  add(L, 'B', 'extremo B');
  const ss = segs.slice().sort((a, b) => a.xa - b.xa);
  for (let i = 1; i < ss.length; i++) add(ss[i].xa, `S${i}|S${i + 1}`, 'cambio de sección');
  let kp = 0, kd = 0;
  loads.forEach(l => {
    if (l.tipo === 'pun') { kp++; add(+l.x || 0, 'T' + _tSub(kp), 'par puntual'); }
    else {
      kd++;
      const xa = Math.max(0, +l.xa || 0), xb = l.xb !== undefined ? Math.min(L, +l.xb) : L;
      add(xa, 't' + _tSub(kd), 'borde de carga repartida');
      add(xb, 't' + _tSub(kd), 'borde de carga repartida');
    }
  });
  return out;
}

// Sección del elemento e: segmento, tipo y diámetros en sus extremos [m]
function tDiscSeg(e) {
  const { xN } = lastSolveData;
  const xm = (xN[e] + xN[e + 1]) / 2;
  const ss = segs.slice().sort((a, b) => a.xa - b.xa);
  const si = Math.max(0, ss.findIndex(s => xm >= s.xa - 1e-12 && xm <= s.xb + 1e-12));
  const s = ss[si];
  const dAt = x => {
    const len = s.xb - s.xa, t = len > 1e-12 ? Math.max(0, Math.min(1, (x - s.xa) / len)) : 0;
    const d2 = s.d2 !== undefined ? s.d2 : s.d;
    return s.d + (d2 - s.d) * t;
  };
  const tipo = { maciza: 'maciza', hueca: 'hueca', variable: 'variable', huevaVar: 'hueca variable', compuesta: 'compuesta' }[tGetSecType(s)] || '';
  return { s, n: si + 1, tipo, di: xN[e], dj: xN[e + 1], Di: dAt(xN[e]), Dj: dAt(xN[e + 1]), dint: s.di || 0 };
}

// Números de la malla: más cifras que fmtSI (se comparan elemento a elemento), pero con
// la misma escritura que el resto de la app: coma decimal, espacio fino de miles, signo −.
function tDiscFmt(v) {
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 1e5 || a < 1e-4) {
    const e = Math.floor(Math.log10(a));
    return fmtSI(v / Math.pow(10, e), 4, 3) + '·10' + (e < 0 ? '⁻' : '') + String(Math.abs(e)).split('').map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('');
  }
  if (a >= 1000) return fmtSI(v, 5, 1);
  if (a >= 100) return fmtSI(v, 5, 2);
  if (a >= 1) return fmtSI(v, 4, 3);
  return fmtSI(v, 4);
}
const tDiscX = x => fmtSI(x, 4, 4);   // posiciones de la malla: 4 decimales fijos (columnas alineadas)

function tSetDisc(on) {
  tDiscOn = !!on;
  try { localStorage.setItem('mm1_tDisc', tDiscOn ? '1' : '0'); } catch (e) {}
  if (tDiscOn && lastSolveData && (tDiscSel === null || tDiscSel >= lastSolveData.nEl)) tDiscSel = lastSolveData.tauIdx || 0;
  tDiscRender();
}

// Llamado al final de solve()
function tDiscAfterSolve(tauIdx) {
  tDiscInit();
  tDiscSig = tDiscSigNow();
  tDiscSel = tauIdx;
  tDiscRender();
}

function tDiscSelect(e, fromChart) {
  if (!lastSolveData) return;
  const n = lastSolveData.nEl;
  tDiscSel = Math.max(0, Math.min(n - 1, e));
  tDiscRender();
  if (!fromChart) { try { drawSectionPanelForElem(tDiscSel); } catch (err) { console.warn(err); } }
  const row = document.querySelector(`#tDiscTable tr[data-e="${tDiscSel}"]`);
  if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
}

function tDiscRender() {
  const card = document.getElementById('tDiscCard');
  if (card) card.style.display = (tDiscOn && lastSolveData) ? '' : 'none';
  // celular: pestaña Malla solo con la malla a la vista; si se apaga estando en ella, vuelve a Resultados
  const mt = document.getElementById('tMobTabM');
  if (mt) {
    mt.hidden = !(tDiscOn && lastSolveData);
    const mod = document.getElementById('moduleTorsion');
    if (mt.hidden && mod && mod.classList.contains('mob-malla')) mobTab('t', 'res');
  }
  const fw = document.getElementById('tFineWrap');
  if (fw) fw.style.display = tDiscOn ? '' : 'none';
  const fn = document.getElementById('tFineN');
  if (fn) fn.textContent = 'n = ' + tFineN();
  const fl = document.getElementById('tFineLeg');
  if (fl) fl.style.display = (tDiscOn && tFineOn) ? '' : 'none';
  const fl2 = document.getElementById('tFineLegN');
  if (fl2) fl2.textContent = tFineN();
  tDiscRefreshCharts();
  drawShaftDiagram();
  if (!tDiscOn || !lastSolveData) return;
  if (tDiscSel === null) tDiscSel = lastSolveData.tauIdx || 0;
  const stale = tDiscSigNow() !== tDiscSig;
  const warn = document.getElementById('tDiscStale');
  if (warn) warn.style.display = stale ? '' : 'none';
  tDiscDrawMesh();
  tDiscDrawElem();
  tDiscDrawTable();
  tConvDraw();
}

// ── Gráficos: punto en cada extremo de elemento, nodos obligatorios y banda del elemento ──
function tDiscDecorate(id, chart) {
  if (!chart || !chart.options || !chart.options.plugins) return;
  const anns = chart.options.plugins.annotation.annotations;
  Object.keys(anns).forEach(k => { if (k.startsWith('disc')) delete anns[k]; });
  const on = tDiscOn && lastSolveData;
  const nEl = on ? lastSolveData.nEl : 0;
  const fi = chart.data.datasets.findIndex(d => d._fine);
  if (fi >= 0) chart.data.datasets.splice(fi, 1);
  if (on && tFineOn && (id === 'cT' || id === 'cPhi' || id === 'cTau')) {
    const pts = tFineSeries(id);
    if (pts) chart.data.datasets.push({ _fine: true, label: 'malla fina', data: pts, borderColor: TH.c('txt2'), borderWidth: 1.3,
      borderDash: [5, 4], pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0, fill: false, tension: 0 });
  }
  if (!on) return;
  const { xN } = lastSolveData;
  tDiscForced(xN).forEach((_, i) => {
    anns['discN' + i] = { type: 'line', xMin: xN[i], xMax: xN[i], borderColor: TH.rgba('acc',0.35), borderWidth: 1, drawTime: 'beforeDatasetsDraw' };
  });
  if (tDiscSel !== null && tDiscSel < nEl) {
    anns['discSel'] = { type: 'box', xMin: xN[tDiscSel], xMax: xN[tDiscSel + 1], backgroundColor: TH.rgba('acc',0.12), borderWidth: 0, drawTime: 'beforeDatasetsDraw' };
  }
}

// Radio de los puntos (opción "scriptable" del dataset: se evalúa en cada update, también con update('none'))
function tDiscPointR(id) {
  if (!tDiscOn || !lastSolveData || id === 'cQ' || id === 'cGJ') return 0;
  return lastSolveData.nEl > 120 ? 1.4 : 2.6;
}
function tDiscUpdate(ch) { try { ch.update('none'); } catch (e) {} }

function tDiscRefreshCharts() {
  _T_DISC_CHARTS.forEach(id => {
    const ch = charts[id];
    if (!ch) return;
    tDiscDecorate(id, ch);
    tDiscUpdate(ch);
  });
}

// ── Esquema de la malla (SVG) ──
function tDiscDrawMesh() {
  const host = document.getElementById('tDiscMesh');
  if (!host || !lastSolveData) return;
  const { xN, nEl, GJe } = lastSolveData;
  const L = xN[nEl];
  const W = Math.max(320, host.clientWidth || 900);
  const X0 = 30, X1 = W - 30, sx = x => X0 + (X1 - X0) * x / L;
  const forced = tDiscForced(xN);
  const segOf = [];
  let dmax = 0;
  for (let e = 0; e < nEl; e++) { const g = tDiscSeg(e); segOf.push(g); dmax = Math.max(dmax, g.Di, g.Dj); }
  const Rmax = W < 520 ? 13 : 16;
  const R = d => Math.max(3, d / dmax * Rmax);
  const yN = 14, yb = 26 + Rmax + 4, ye = yb + Rmax + 17, yf = ye + 15, H = yf + 34;
  const o = [];
  const T = (x, y, s, fill, size, w, anchor) => o.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${fill}" font-family="Geist Mono,monospace" font-size="${size}" font-weight="${w || 400}" text-anchor="${anchor || 'middle'}">${s}</text>`);
  // elemento seleccionado: banda
  const sel = tDiscSel;
  if (sel !== null && sel < nEl) o.push(`<rect x="${sx(xN[sel]).toFixed(1)}" y="${yN + 4}" width="${(sx(xN[sel + 1]) - sx(xN[sel])).toFixed(1)}" height="${(ye + 6 - yN - 4).toFixed(1)}" fill="rgba(var(--acc-rgb),0.12)"/>`);
  // elementos (cilindro de Ø equivalente en tramos de sección variable maciza), en perspectiva como el
  // esquema: vista desde −x; de derecha a izquierda; tono alternado; cara izquierda donde el eje engrosa
  // (y en A si no está empotrado), silueta redondeada donde se afina (y en B si no está empotrado)
  let hayEq = false;
  const RR = [];
  for (let e = 0; e < nEl; e++) {
    const g = segOf[e];
    let Ra = R(g.Di), Rb = R(g.Dj);
    if (tGetSecType(g.s) === 'variable') {
      const deq = Math.pow(32 * GJe[e] / (Math.PI * u2si_G(g.s.G)), 0.25);
      Ra = Rb = R(deq); hayEq = true;
    }
    RR.push([Ra, Rb]);
  }
  const kinds = tSupportKinds(iBC());
  const gidM = 'tmcyl' + Math.random().toString(36).slice(2, 7);
  o.push(`<defs><linearGradient id="${gidM}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TH.c('cyl1')}"/><stop offset=".28" stop-color="${TH.c('cyl2')}"/><stop offset=".55" stop-color="${TH.c('cyl3')}"/><stop offset="1" stop-color="${TH.c('cyl4')}"/></linearGradient></defs>`);
  const f1 = v => v.toFixed(1);
  for (let e = nEl - 1; e >= 0; e--) {
    const [Ra, Rb] = RR[e], xa = sx(xN[e]), xb = sx(xN[e + 1]);
    const round = e < nEl - 1 ? RR[e + 1][0] < Rb - 0.5 : kinds.B !== 'emp';
    const face = e > 0 ? RR[e - 1][1] < Ra - 0.5 : kinds.A !== 'emp';
    const d = `M${f1(xa)},${f1(yb - Ra)} L${f1(xb)},${f1(yb - Rb)}` + (round ? ` A${f1(0.34 * Rb)},${f1(Rb)} 0 0 1 ${f1(xb)},${f1(yb + Rb)}` : ` L${f1(xb)},${f1(yb + Rb)}`) + ` L${f1(xa)},${f1(yb + Ra)} Z`;
    let g = `<path d="${d}" fill="url(#${gidM})"/>`;
    if (e % 2) g += `<path d="${d}" fill="${TH.c('txt')}" opacity=".15" pointer-events="none"/>`;
    g += `<path d="${d}" fill="none" stroke="${TH.c('beam')}" stroke-width="1" pointer-events="none"/>`;
    if (face) g += `<ellipse cx="${f1(xa)}" cy="${yb}" rx="${f1(0.34 * Ra)}" ry="${f1(Ra)}" fill="${TH.c('cylcap')}" stroke="${TH.c('beam')}" stroke-width="1.1" pointer-events="none"/>`;
    if (e === sel) g += `<path d="${d}" fill="none" stroke="${TH.c('acc')}" stroke-width="2" pointer-events="none"/>`;
    // zona de clic: el elemento completo
    g += `<path d="${d}" fill="transparent" style="cursor:pointer" onclick="tDiscSelect(${e})"><title>Elemento ${e + 1} · nodos ${e + 1}–${e + 2}</title></path>`;
    o.push(g);
  }
  if (hayEq) {   // contorno real del cono a trazos
    for (let e = 0; e < nEl; e++) {
      const g = segOf[e]; if (tGetSecType(g.s) !== 'variable') continue;
      const xa = sx(xN[e]), xb = sx(xN[e + 1]);
      o.push(`<path d="M${xa.toFixed(1)},${(yb - R(g.Di)).toFixed(1)} L${xb.toFixed(1)},${(yb - R(g.Dj)).toFixed(1)} M${xa.toFixed(1)},${(yb + R(g.Di)).toFixed(1)} L${xb.toFixed(1)},${(yb + R(g.Dj)).toFixed(1)}" stroke="var(--txt)" stroke-width="1" stroke-dasharray="5 3" opacity=".7" fill="none" pointer-events="none"/>`);
    }
  }
  o.push(`<line x1="${X0 - 6}" y1="${yb}" x2="${X1 + 6}" y2="${yb}" stroke="var(--txt3)" stroke-width=".8" stroke-dasharray="12 3 2 3" pointer-events="none"/>`);
  // nodos
  const minDx = Math.min(...Array.from({ length: nEl }, (_, e) => sx(xN[e + 1]) - sx(xN[e])));
  const stepN = Math.max(1, Math.ceil(18 / Math.max(minDx, 0.1)));
  for (let i = 0; i <= nEl; i++) {
    const X = sx(xN[i]), f = forced.has(i);
    if (f || minDx >= 3) o.push(`<line x1="${X.toFixed(1)}" y1="${yN + 6}" x2="${X.toFixed(1)}" y2="${ye - 10}" stroke="${f ? TH.c('acc') : TH.c('txt3')}" stroke-width="${f ? 1.2 : .7}" ${f ? '' : 'stroke-dasharray="2 2"'} pointer-events="none"/>`);
    if (f || minDx >= 5) o.push(`<circle cx="${X.toFixed(1)}" cy="${yb}" r="${f ? 2.8 : 2}" fill="${f ? TH.c('acc') : TH.c('txt2')}" pointer-events="none"/>`);
    if (f || i % stepN === 0 || (sel !== null && (i === sel || i === sel + 1))) T(X, yN, String(i + 1), f ? TH.c('acc') : TH.c('txt3'), 10.5, f ? 600 : 400);
  }
  // números de elemento
  for (let e = 0; e < nEl; e++) {
    const Xm = (sx(xN[e]) + sx(xN[e + 1])) / 2;
    if (e === sel) {
      const w = 8 + 6.5 * String(e + 1).length;
      o.push(`<rect x="${(Xm - w / 2).toFixed(1)}" y="${ye - 11}" width="${w}" height="15" rx="3" fill="var(--acc)"/>`);
      T(Xm, ye, String(e + 1), '#121517', 10.5, 600);
    } else if ((e + 1) % stepN === 0 || stepN === 1) {
      if (sel === null || Math.abs(e - sel) * minDx > 16) T(Xm, ye, String(e + 1), TH.c('txt2'), 10.5);
    }
  }
  // nodos obligatorios: rombo + motivo (dos filas si no entran)
  let lastEnd = [-1e9, -1e9];
  [...forced.keys()].sort((a, b) => a - b).forEach(i => {
    const X = sx(xN[i]);
    o.push(`<path d="M${X.toFixed(1)},${yf - 9} l4.5,4.5 l-4.5,4.5 l-4.5,-4.5 Z" fill="var(--acc)"/>`);
    const lab = forced.get(i).map(a => a.lab).join(' · ');
    const w = lab.length * 6.6;
    const x0 = X - w / 2;
    const row = x0 >= lastEnd[0] + 4 ? 0 : x0 >= lastEnd[1] + 4 ? 1 : 0;
    const anchor = X - w / 2 < 2 ? 'start' : X + w / 2 > W - 2 ? 'end' : 'middle';
    const xl = anchor === 'start' ? X - 4 : anchor === 'end' ? X + 4 : X;
    T(xl, yf + 12 + row * 12, lab, TH.c('acc'), 10.5, 500, anchor);
    lastEnd[row] = X + w / 2;
  });
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Malla de ${nEl} elementos y ${nEl + 1} nodos" style="display:block;max-width:100%">${o.join('')}</svg>`;
  const st = document.getElementById('tDiscStats');
  if (st) st.textContent = `${nEl} elementos · ${nEl + 1} nodos · ${forced.size} obligatorios`;
  const eqNote = document.getElementById('tDiscEqNote');
  if (eqNote) eqNote.style.display = hayEq ? '' : 'none';
}

// ── Tarjeta del elemento seleccionado ──
function tDiscDrawElem() {
  const host = document.getElementById('tDiscElem');
  if (!host || !lastSolveData || tDiscSel === null) return;
  const u = currentUnits;
  const { xN, nEl, GJe, TL, TR, tauL, tauR, phi } = lastSolveData;
  const e = tDiscSel, g = tDiscSeg(e);
  const le = xN[e + 1] - xN[e];
  const mm = d => fmtX(+(d * 1000).toFixed(d * 1000 < 10 ? 2 : 1));
  const D = Math.abs(g.Di - g.Dj) > 1e-12 ? `Ø ${mm(g.Di)} → ${mm(g.Dj)}` : `Ø ${mm(g.Di)}`;
  const sec = `S${g.n} · ${g.tipo} ${D}${g.dint > 0 ? ' / ' + mm(g.dint) : ''} mm`;
  const forced = tDiscForced(xN);
  const motivo = i => forced.has(i) ? ` <span style="color:var(--acc)">◆ ${forced.get(i).map(a => a.lab).join(' · ')}</span>` : '';
  const row = (k, v) => `<div class="ir"><span class="ik">${k}</span><span class="iv" style="color:var(--txt)">${v}</span></div>`;
  const par = (sym, col, a, b, unit) => `<tr><td style="color:${col};font-style:italic">${sym}</td><td>${tDiscFmt(a)}</td><td>${tDiscFmt(b)}</td><td class="tdisc-u">${unit}</td></tr>`;
  host.innerHTML = `
    <div class="tdisc-elem-head">
      <span class="tdisc-elem-title">ELEMENTO ${e + 1} <span style="color:var(--txt3)">DE ${nEl}</span></span>
      <span class="tdisc-nav"><button class="btn btn-g" onclick="tDiscSelect(tDiscSel-1)" ${e === 0 ? 'disabled' : ''} aria-label="Elemento anterior">‹</button><button class="btn btn-g" onclick="tDiscSelect(tDiscSel+1)" ${e === nEl - 1 ? 'disabled' : ''} aria-label="Elemento siguiente">›</button></span>
    </div>
    ${row('x', `${tDiscX(xN[e])} → ${tDiscX(xN[e + 1])} m`)}
    ${row('Longitud l<sub>e</sub>', `${tDiscX(le)} m`)}
    ${row('Sección', sec)}
    ${row('Rigidez GJ', `${tDiscFmt(si2u_GJ(GJe[e]))} ${u.unitGJ}`)}
    ${row('k = GJ / l<sub>e</sub>', `${tDiscFmt(si2u_moment(GJe[e] / le))} ${u.unitSpringK || (u.unitMoment + '/rad')}`)}
    <table class="tdisc-ij">
      <thead><tr><th></th><th>nodo ${e + 1} (i)${motivo(e)}</th><th>nodo ${e + 2} (j)${motivo(e + 1)}</th><th></th></tr></thead>
      <tbody>
        ${par('T', 'var(--blue)', si2u_moment(TL[e]), si2u_moment(TR[e]), u.unitMoment)}
        ${par('|τ|', 'var(--red)', si2u_stress(tauL[e]), si2u_stress(tauR[e]), u.unitStress + ' · r ext.')}
        ${par('φ', 'var(--green)', phi[e] * 1000, phi[e + 1] * 1000, 'mrad')}
      </tbody>
    </table>`;
}

// ── Tabla de elementos ──
function tDiscRows() {
  const u = currentUnits;
  const { xN, nEl, GJe, TL, TR, tauL, tauR, phi } = lastSolveData;
  const rows = [];
  for (let e = 0; e < nEl; e++) {
    rows.push([e + 1, `${e + 1}–${e + 2}`, xN[e], xN[e + 1], xN[e + 1] - xN[e], si2u_GJ(GJe[e]),
      si2u_moment(TL[e]), si2u_moment(TR[e]), si2u_stress(tauL[e]), si2u_stress(tauR[e]), phi[e] * 1000, phi[e + 1] * 1000]);
  }
  return rows;
}

function tDiscDrawTable() {
  const host = document.getElementById('tDiscTable');
  if (!host || !lastSolveData) return;
  const u = currentUnits;
  const head = [['e', ''], ['nodos', ''], ['x<sub>i</sub>', 'm'], ['x<sub>j</sub>', 'm'], ['l<sub>e</sub>', 'm'], ['GJ', u.unitGJ],
    ['T<sub>i</sub>', u.unitMoment], ['T<sub>j</sub>', u.unitMoment], ['|τ|<sub>i</sub>', u.unitStress], ['|τ|<sub>j</sub>', u.unitStress], ['φ<sub>i</sub>', 'mrad'], ['φ<sub>j</sub>', 'mrad']];
  const th = head.map(h => `<th>${h[0]}<span>${h[1]}</span></th>`).join('');
  const body = tDiscRows().map((r, e) => `<tr data-e="${e}" class="${e === tDiscSel ? 'on' : ''}" onclick="tDiscSelect(${e})">` +
    r.map((v, k) => `<td>${k < 2 ? v : k < 5 ? tDiscX(v) : tDiscFmt(v)}</td>`).join('') + '</tr>').join('');
  host.innerHTML = `<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`;
}

function tDiscCSV() {
  if (!lastSolveData) return;
  const u = currentUnits;
  const header = ['elemento', 'nodos', 'x_i [m]', 'x_j [m]', 'le [m]', `GJ [${u.unitGJ}]`, `T_i [${u.unitMoment}]`, `T_j [${u.unitMoment}]`,
    `tau_i [${u.unitStress}]`, `tau_j [${u.unitStress}]`, 'phi_i [mrad]', 'phi_j [mrad]'];
  const rows = tDiscRows().map(r => r.map((v, k) => k < 2 ? v : (+v).toPrecision(8)));
  downloadText('malla_torsion.csv', toCSV(header, rows), 'text/csv');
}

// Superposición en el esquema del eje (canvas): nodos y elemento seleccionado
// Nodos y elemento elegido sobre el esquema del eje (SVG)
function tDiscShaftOverlaySVG(sx, yb, R) {
  if (!tDiscOn || !lastSolveData || tDiscSigNow() !== tDiscSig) return '';
  const { xN, nEl } = lastSolveData;
  const forced = tDiscForced(xN);
  const dxMin = Math.min(...Array.from({ length: nEl }, (_, e) => sx(xN[e + 1]) - sx(xN[e])));
  let o = '';
  for (let i = 0; i <= nEl; i++) {
    const f = forced.has(i);
    if (!f && dxMin < 3) continue;
    o += DGSym.line(sx(xN[i]), yb - R - 5, sx(xN[i]), yb + R + 5, f ? TH.rgba('acc', 0.85) : TH.rgba('txt', 0.30), f ? 1.2 : 0.7, f ? '' : 'stroke-dasharray="2 2"');
  }
  if (tDiscSel !== null && tDiscSel < nEl) {
    const xa = sx(xN[tDiscSel]), xb = sx(xN[tDiscSel + 1]);
    o += `<rect x="${xa.toFixed(1)}" y="${(yb - R - 3).toFixed(1)}" width="${(xb - xa).toFixed(1)}" height="${(2 * R + 6).toFixed(1)}" fill="${TH.rgba('acc', 0.14)}" stroke="${TH.c('acc')}" stroke-width="1.6"/>`;
  }
  return o;
}

window.addEventListener('resize', () => { if (tDiscOn && lastSolveData) tDiscDrawMesh(); });

// ── Discretización, segunda etapa: comparar con malla fina y estudio de convergencia ──
// Ambas resuelven el mismo eje con otras mallas usando tSolveCore (sin tocar la pantalla).
let tFineOn = false;
let _tFineCache = null;      // { sig, nps, core }
let _tConv = null;           // { sig, rows, nRef, nCur }
const _T_CONV_N = [1, 2, 3, 4, 6, 10, 20, 40, 80];
// Firma de los datos sin el n de la malla: la convergencia no depende del n elegido
function _tSigNoN() {
  try { const d = tGetProjectData(); delete d.n; return JSON.stringify(d); } catch (e) { return null; }
}

function tFineN() {
  const nps = iN();
  return Math.min(400, Math.max(40, 4 * nps));
}

function tSetFine(on) {
  tFineOn = !!on;
  tDiscRender();
}

// Solución con la malla fina (en caché mientras no cambien los datos)
function tFineCore() {
  if (!lastSolveData || tDiscSigNow() !== tDiscSig) return null;
  const nps = tFineN();
  if (_tFineCache && _tFineCache.sig === tDiscSig && _tFineCache.nps === nps) return _tFineCache.core;
  const core = tSolveCore(iL(), nps, iBC());
  _tFineCache = { sig: tDiscSig, nps, core: core.err ? null : core };
  return _tFineCache.core;
}

// Serie de la malla fina para cada gráfico, en unidades del usuario
function tFineSeries(id) {
  const c = tFineCore();
  if (!c) return null;
  const pts = [];
  if (id === 'cPhi') {
    for (let i = 0; i <= c.nEl; i++) pts.push({ x: c.xN[i], y: c.phi[i] * 1000 });
  } else {
    for (let e = 0; e < c.nEl; e++) {
      const a = id === 'cT' ? si2u_moment(c.TL[e]) : Math.sign(c.TL[e]) * si2u_stress(c.tauL[e]);
      const b = id === 'cT' ? si2u_moment(c.TR[e]) : Math.sign(c.TR[e]) * si2u_stress(c.tauR[e]);
      pts.push({ x: c.xN[e], y: a }, { x: c.xN[e + 1], y: b });
    }
  }
  return pts;
}

// Resumen de una solución: φ máx, |τ| máx (con su x) y reacciones
function _tConvSummary(c) {
  let phiMax = 0, tauMax = 0, xTau = 0;
  for (let i = 0; i <= c.nEl; i++) phiMax = Math.max(phiMax, Math.abs(c.phi[i]));
  for (let e = 0; e < c.nEl; e++) {
    if (c.tauL[e] > tauMax) { tauMax = c.tauL[e]; xTau = c.xN[e]; }
    if (c.tauR[e] > tauMax) { tauMax = c.tauR[e]; xTau = c.xN[e + 1]; }
  }
  return { nEl: c.nEl, phiMax, tauMax, xTau, TA: c.reacA, TB: c.reacB };
}

function tConvRun() {
  if (!lastSolveData) return;
  const btn = document.getElementById('tConvBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Calculando…'; }
  setTimeout(() => {
    try {
      const L = iL(), bc = iBC(), nCur = iN();
      // tope: con muchos segmentos no pasar de ~1600 elementos en la malla más fina
      let ns = _T_CONV_N.filter(n => n * segs.length <= 1600);
      if (!ns.includes(nCur) && nCur * segs.length <= 1600) ns.push(nCur);
      ns = [...new Set(ns)].sort((a, b) => a - b);
      const rows = [];
      for (const n of ns) {
        const c = tSolveCore(L, n, bc);
        if (c.err) throw new Error(c.err);
        rows.push({ n, ...(_tConvSummary(c)) });
      }
      _tConv = { sig: _tSigNoN(), rows, nRef: ns[ns.length - 1] };
    } catch (err) {
      _tConv = { sig: _tSigNoN(), error: String(err.message || err) };
    }
    if (btn) { btn.disabled = false; btn.textContent = 'Recalcular con n = 1 … 80'; }
    tConvDraw();
  }, 30);
}

const _tRel = (v, r) => (Math.abs(r) < 1e-300 ? (Math.abs(v) < 1e-300 ? 0 : Infinity) : (v / r - 1) * 100);
function _tPct(p) {
  if (!isFinite(p)) return '—';
  const a = Math.abs(p);
  if (a < 0.005) return '0,00 %';
  const s = (p >= 0 ? '+' : '−') + (a < 1 ? a.toFixed(3) : a < 10 ? a.toFixed(2) : a.toFixed(1));
  return s.replace('.', ',') + ' %';
}

function tConvDraw() {
  const out = document.getElementById('tConvOut');
  const csv = document.getElementById('tConvCsv');
  if (!out) return;
  if (!_tConv) { out.innerHTML = ''; if (csv) csv.style.display = 'none'; return; }
  if (_tConv.sig !== _tSigNoN()) {
    out.innerHTML = '<p class="tdisc-note" style="color:var(--orange)">Los datos cambiaron: volvé a calcular la convergencia.</p>';
    if (csv) csv.style.display = 'none';
    return;
  }
  if (_tConv.error) { out.innerHTML = `<p class="tdisc-note" style="color:var(--red)">${_tConv.error}</p>`; return; }
  const u = currentUnits;
  const { rows, nRef } = _tConv;
  const nCur = iN();
  const ref = rows[rows.length - 1];
  const hayB = rows.some(r => Math.abs(r.TB) > 1e-12);
  const th = ['Elem./seg.', 'Elementos', 'φ máx [mrad]', 'Δ φ', `|τ| máx [${u.unitStress}]`, 'Δ |τ|', `T<sub>A</sub> [${u.unitMoment}]`, 'Δ T<sub>A</sub>']
    .map(h => `<th>${h}</th>`).join('');
  const body = rows.map(r => {
    const last = r.n === nRef;
    const cells = [r.n, r.nEl, fmtSI(r.phiMax * 1000, 6), last ? 'ref.' : _tPct(_tRel(r.phiMax, ref.phiMax)),
      tDiscFmt(si2u_stress(r.tauMax)), last ? 'ref.' : _tPct(_tRel(r.tauMax, ref.tauMax)),
      tDiscFmt(si2u_moment(r.TA)), last ? 'ref.' : _tPct(_tRel(r.TA, ref.TA))];
    return `<tr class="${r.n === nCur ? 'on' : ''}">${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
  }).join('');
  // ¿depende de la malla?
  const maxErr = Math.max(...rows.slice(0, -1).map(r => Math.max(Math.abs(_tRel(r.phiMax, ref.phiMax)), Math.abs(_tRel(r.tauMax, ref.tauMax)), Math.abs(_tRel(r.TA, ref.TA)))));
  const nota = maxErr < 1e-6
    ? 'Los resultados no dependen de la malla: con GJ constante en cada tramo, el elemento lineal da valores exactos en los nodos. Afinar la malla cambia algo solo en tramos de sección variable o cuando un máximo cae entre nodos.'
    : `Referencia: la malla más fina (n = ${nRef} por segmento). La fila resaltada es la malla actual (n = ${nCur}). Si al duplicar n el error baja a la cuarta parte, la convergencia es de orden 2.`;
  out.innerHTML = `
    <div class="tconv-grid">
      <div class="tdisc-table tconv-table"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>
      <figure class="tconv-fig">${maxErr < 1e-6 ? '' : tConvPlot(rows, ref, nCur)}</figure>
    </div>
    <p class="tdisc-note">${nota}</p>`;
  if (csv) csv.style.display = '';
}

// Gráfico log-log del error respecto de la malla más fina
function tConvPlot(rows, ref, nCur) {
  const W = 400, H = 240, x0 = 54, x1 = W - 14, y0 = 16, y1 = H - 42;
  const pts = rows.slice(0, -1);
  const series = [
    { key: 'phiMax', col: TH.c('green'), lab: 'φ máx' },
    { key: 'tauMax', col: TH.c('red'), lab: '|τ| máx' },
  ];
  const errs = [];
  series.forEach(s => pts.forEach(r => { const e = Math.abs(_tRel(r[s.key], ref[s.key])); if (e > 1e-7 && isFinite(e)) errs.push(e); }));
  if (!errs.length) return '';
  const emin = Math.max(-5, Math.floor(Math.log10(Math.min(...errs)))), emax = Math.min(3, Math.ceil(Math.log10(Math.max(...errs))));
  const nmin = pts[0].n, nmax = pts[pts.length - 1].n;
  const lx = n => x0 + (x1 - x0) * (Math.log10(n) - Math.log10(nmin)) / Math.max(1e-9, Math.log10(nmax) - Math.log10(nmin));
  const ly = e => y1 - (y1 - y0) * (Math.log10(e) - emin) / Math.max(1, emax - emin);
  const o = [];
  for (let k = emin; k <= emax; k++) {
    o.push(`<line x1="${x0}" y1="${ly(10 ** k).toFixed(1)}" x2="${x1}" y2="${ly(10 ** k).toFixed(1)}" stroke="var(--brdsolid)"/>`);
    const lab = k >= 0 ? (10 ** k) + ' %' : (10 ** k).toFixed(-k).replace('.', ',') + ' %';
    o.push(`<text x="${x0 - 6}" y="${(ly(10 ** k) + 4).toFixed(1)}" fill="var(--txt3)" font-size="10.5" text-anchor="end" font-family="Geist Mono,monospace">${lab}</text>`);
  }
  pts.forEach(r => {
    o.push(`<line x1="${lx(r.n).toFixed(1)}" y1="${y1}" x2="${lx(r.n).toFixed(1)}" y2="${y1 + 4}" stroke="var(--txt3)"/>`);
    o.push(`<text x="${lx(r.n).toFixed(1)}" y="${y1 + 16}" fill="var(--txt3)" font-size="10.5" text-anchor="middle" font-family="Geist Mono,monospace">${r.n}</text>`);
  });
  o.push(`<text x="${(x0 + x1) / 2}" y="${H - 6}" fill="var(--txt3)" font-size="10.5" text-anchor="middle">elementos por segmento (escala log)</text>`);
  // referencia de pendiente −2 desde el primer punto de φ con error
  const p0 = pts.find(r => Math.abs(_tRel(r.phiMax, ref.phiMax)) > 1e-7);
  if (p0) {
    const e0 = Math.abs(_tRel(p0.phiMax, ref.phiMax));
    const nEnd = nmax, eEnd = e0 * (p0.n / nEnd) ** 2;
    if (eEnd > 10 ** emin) {
      o.push(`<line x1="${lx(p0.n).toFixed(1)}" y1="${(ly(e0) - 12).toFixed(1)}" x2="${lx(nEnd).toFixed(1)}" y2="${(ly(eEnd) - 12).toFixed(1)}" stroke="var(--txt3)" stroke-dasharray="4 3"/>`);
      const nM = Math.sqrt(p0.n * nEnd), eM = e0 * (p0.n / nM) ** 2;
      o.push(`<text x="${(lx(nM) + 6).toFixed(1)}" y="${(ly(eM) - 20).toFixed(1)}" fill="var(--txt3)" font-size="10.5" text-anchor="start">pendiente −2</text>`);
    }
  }
  series.forEach(s => {
    const ps = pts.map(r => ({ n: r.n, e: Math.abs(_tRel(r[s.key], ref[s.key])) })).filter(p => p.e > 1e-7 && isFinite(p.e));
    if (!ps.length) return;
    // línea solo entre mallas consecutivas con error > 0 (un error 0 = exacto no se puede dibujar en escala log)
    const all = pts.map(r => ({ n: r.n, e: Math.abs(_tRel(r[s.key], ref[s.key])) }));
    for (let k = 0; k + 1 < all.length; k++) {
      const a = all[k], b = all[k + 1];
      if (a.e > 1e-7 && b.e > 1e-7 && isFinite(a.e) && isFinite(b.e))
        o.push(`<line x1="${lx(a.n).toFixed(1)}" y1="${ly(a.e).toFixed(1)}" x2="${lx(b.n).toFixed(1)}" y2="${ly(b.e).toFixed(1)}" stroke="${s.col}" stroke-width="1.8"/>`);
    }
    ps.forEach(p => o.push(`<circle cx="${lx(p.n).toFixed(1)}" cy="${ly(p.e).toFixed(1)}" r="${p.n === nCur ? 5 : 3}" fill="${p.n === nCur ? TH.c('acc') : TH.c('bg2')}" stroke="${p.n === nCur ? TH.c('acc') : s.col}" stroke-width="1.6"><title>${s.lab}, n = ${p.n}: ${_tPct(p.e)}</title></circle>`));
  });
  const leg = series.map((s, i) => `<g transform="translate(${x1 - 150 + i * 78},${y0 + 2})"><line x1="0" y1="0" x2="16" y2="0" stroke="${s.col}" stroke-width="2"/><text x="20" y="4" fill="var(--txt2)" font-size="10.5">${s.lab}</text></g>`).join('');
  const hayCero = series.some(s => pts.some(r => Math.abs(_tRel(r[s.key], ref[s.key])) <= 1e-7));
  return `<figcaption class="tdisc-note" style="margin:0 0 4px">Error respecto de la malla más fina${hayCero ? ' · sin punto = error 0 (exacto)' : ''}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;display:block" role="img" aria-label="Error de φ máx y |τ| máx según los elementos por segmento, en escala logarítmica">${o.join('')}${leg}</svg>`;
}

function tConvCSV() {
  if (!_tConv || !_tConv.rows) return;
  const u = currentUnits;
  const ref = _tConv.rows[_tConv.rows.length - 1];
  const header = ['elem_por_segmento', 'elementos', 'phi_max [mrad]', 'dif_phi [%]', `tau_max [${u.unitStress}]`, 'x_tau_max [m]', 'dif_tau [%]', `T_A [${u.unitMoment}]`, 'dif_TA [%]', `T_B [${u.unitMoment}]`];
  const rows = _tConv.rows.map(r => [r.n, r.nEl, (r.phiMax * 1000).toPrecision(8), _tRel(r.phiMax, ref.phiMax).toPrecision(6),
    si2u_stress(r.tauMax).toPrecision(8), r.xTau.toPrecision(6), _tRel(r.tauMax, ref.tauMax).toPrecision(6),
    si2u_moment(r.TA).toPrecision(8), _tRel(r.TA, ref.TA).toPrecision(6), si2u_moment(r.TB).toPrecision(8)]);
  downloadText('convergencia_torsion.csv', toCSV(header, rows), 'text/csv');
}

// ── SAVE / LOAD PROJECT ───────────────────────────────────────
function tGetProjectData() {
  const kAEl = document.getElementById('iKA');
  const kBEl = document.getElementById('iKB');
  return {
    version: APP_VERSION,
    module: 'torsion',
    segs:  JSON.parse(JSON.stringify(segs)),
    loads: JSON.parse(JSON.stringify(loads)),
    sid, lid,
    n:  document.getElementById('iN')?.value || '30',
    bc: iBC(),
    kA: kAEl ? kAEl.value : '',
    kB: kBEl ? kBEl.value : '',
    units: { tUnitTorque, tUnitG, tUnitStress },
  };
}

// Apply a parsed project object to state + UI. Assumes data already validated.
function tApplyProjectData(data) {
  data = sanitizeProject(data);
  segs.length = 0;  safeObjArray(data, 'segs').forEach(s => segs.push(s));
  loads.length = 0; safeObjArray(data, 'loads').forEach(l => loads.push(l));
  coerceNums(segs, ['xa', 'xb', 'd', 'di', 'd2', 'di2', 'G', 'G2']);
  coerceNums(loads, ['x', 'xa', 'xb', 'val', 'va', 'vb']);
  sid = data.sid  || segs.reduce((m,s) => Math.max(m, s.id||0), 0);
  lid = data.lid  || loads.reduce((m,l) => Math.max(m, l.id||0), 0);
  const nEl = document.getElementById('iN');
  if (nEl && data.n) nEl.value = data.n;
  const bcEl = document.getElementById('iBC');
  setSelectIf(bcEl, data.bc);
  const u = data.units || {};
  // Unknown unit codes (hand-edited file or damaged link) keep the current unit.
  if (isUnitKey(_tTorqueCfg, u.tUnitTorque)) tUnitTorque = u.tUnitTorque;
  if (isUnitKey(_tGCfg, u.tUnitG))           tUnitG      = u.tUnitG;
  if (isUnitKey(_tStressCfg, u.tUnitStress)) tUnitStress = u.tUnitStress;
  tBuildUnits();
  tRenderUnitPanel();
  // K del archivo o, si no trae, el valor por defecto (antes quedaba el K del modelo anterior)
  ['iKA', 'iKB'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  renderBCFields();
  // Restore spring K values after BC fields are rendered
  setTimeout(() => {
    if (data.kA) { const el = document.getElementById('iKA'); if (el) el.value = data.kA; }
    if (data.kB) { const el = document.getElementById('iKB'); if (el) el.value = data.kB; }
    initSciBadges();
  }, 0);
  renderSegs();
  renderLoads();
  updateChartUnitLabels();
  updateLDisplay();
  showErr('');
}

function tShareLink() {
  const err = e => { showErr('No se pudo copiar el enlace: ' + e.message); setTimeout(() => showErr(''), 4000); };
  try { shareProject('torsion', tGetProjectData(), 'hdrShareBtn', err); } catch(e) { err(e); }
}

function tSaveProject() {
  const blob = new Blob([JSON.stringify(tGetProjectData(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'proyecto_torsion.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

function tLoadProject(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      const mErr = moduleMismatch(data, 'torsion');
      if (mErr) { showErr(mErr); return; }
      const vErr = validateImport(data, ['segs', 'loads']);
      if (vErr) { showErr(vErr); return; }
      tPushUndo();                 // lo anterior queda en Deshacer (como en Flexión, enlaces y ejemplos)
      tApplyProjectData(data);
      setTimeout(tResolveOrClear, 50);   // se calcula al abrir, como un enlace

    } catch(err) {
      showErr('Error al cargar: ' + err.message);
    }
  };
  reader.readAsText(file);
}

// ── EXPORT PNG ────────────────────────────────────────────────
function tExportCSV() {
  if (!lastSolveData) { showErr('Calcula primero para exportar resultados.'); setTimeout(() => showErr(''), 3500); return; }
  const u = currentUnits;
  const { nEl, xN, TL, TR, tauL, tauR } = lastSolveData;
  const header = ['x [m]', `T [${u.unitMoment}]`, `tau_max [${u.unitStress}]`];
  const rows = [];
  for (let e = 0; e < nEl; e++) {
    rows.push([xN[e].toFixed(6), si2u_moment(TL[e]).toFixed(6), si2u_stress(tauL[e]).toFixed(6)]);
    rows.push([xN[e+1].toFixed(6), si2u_moment(TR[e]).toFixed(6), si2u_stress(tauR[e]).toFixed(6)]);
  }
  downloadText('resultados_torsion.csv', toCSV(header, rows), 'text/csv');
}

function tExportPNG() {
  if (!lastSolveData) { showErr('Calcula primero para exportar resultados.'); setTimeout(() => showErr(''), 3500); return; }
  const L = lastSolveData.L || 0;
  exportResultsPNG({
    title: `MM1 Libre v${APP_VERSION} — Torsión FEM`,
    subtitle: `L = ${L.toFixed(4)} m  ·  ${segs.length} segmento(s)  ·  ${loads.length} carga(s)  ·  BC: ${iBC()}`,
    accent: TH.c('acc'),
    diagramId: 'tShaft', diagramH: (() => { const sv = document.querySelector('#tShaft svg'); const vb = sv && (sv.getAttribute('viewBox') || '').split(/\s+/).map(Number); return vb && vb[2] ? Math.round(900 * vb[3] / vb[2]) : 160; })(),
    chartIds: ['cT','cPhi','cTau','cQ','cGJ'], charts,
    metrics: { rowId: 'mrow', itemSel: '.rs', lblSel: '.rs-l', valSel: '.rs-v', spacing: 170 },
    filename: 'resultados_torsion.png',
  });
}

// ── RESIZE ────────────────────────────────────────────────────
window.addEventListener('resize', () => {
  drawSegBar('cvSeg');
  drawShaftDiagram();
  drawSectionPanelResize();

  const res = document.getElementById('resContent');
  const cvRes = document.getElementById('cvRes');
  if (res && cvRes && res.style.display !== 'none') {
    const L = iL();
    const xN = lastSolveData && lastSolveData.xN;
    const nEl = xN ? xN.length - 1 : segs.length * iN();
    const xmAt = e => xN ? (xN[e] + xN[e + 1]) / 2 : (e + 0.5) * L / nEl;
    const dE = [];
    for (let e = 0; e < nEl; e++) {
      const xm = xmAt(e);
      const s = segs.find(s => xm >= s.xa - 1e-9 && xm <= s.xb + 1e-9) || segs[segs.length - 1];
      const len = s.xb - s.xa;
      const tt = len > 1e-12 ? (xm - s.xa) / len : 0;
      const de2 = (s.d2 !== undefined) ? s.d2 : s.d;
      dE.push(s.d + (de2 - s.d) * tt);
    }
    const xsE = Array.from({length:nEl}, (_,i) => xmAt(i).toFixed(6));
    drawSegBarData(cvRes, xsE, dE, L);
  }
});


// ── RESUMEN Y TABLA "MÁXIMOS Y VERIFICACIÓN" ──────────────────
// Reacciones como vectores: la del extremo es −reacA / −reacB (reacA = T(0⁺), reacB = −T(L⁻)
// con el signo de las cargas). τ con el signo de T. El equilibrio ΣT se arma aparte con las
// cargas tal como se ingresaron (totalF) y las reacciones.
function tRenderSummary(r) {
  const { xN, nEl, L, TL, TR, tauL, tauR, phi, reacA, reacB, totalF, bc } = r;
  const u = currentUnits, MU = u.unitMoment, SU = u.unitStress;
  const k = tSupportKinds(bc);
  const X = x => `x = ${fmtX(x)} m`;
  const segN = x => { const i = segs.findIndex(s => x >= s.xa - 1e-9 && x <= s.xb + 1e-9); return 'S' + ((i < 0 ? segs.length - 1 : i) + 1); };
  const tiles = [], rows = [];
  const rA = -reacA, rB = k.B === 'libre' ? 0 : -reacB;
  const rot = v => v > 0 ? '(+x)' : v < 0 ? '(−x)' : '';
  tiles.push({ l: 'T<sub>A</sub>', v: fmtSI(si2u_moment(Math.abs(rA))), u: MU, n: k.A === 'res' ? 'resorte' : 'reacción' });
  rows.push(['T<sub>A</sub>', `${fmtSI(si2u_moment(Math.abs(rA)))} ${MU}`, 'x = 0 · ' + (k.A === 'res' ? 'resorte de giro' : 'reacción del empotramiento') + ' · vector ' + rot(rA)]);
  if (k.B !== 'libre') {
    tiles.push({ l: 'T<sub>B</sub>', v: fmtSI(si2u_moment(Math.abs(rB))), u: MU, n: k.B === 'res' ? 'resorte' : 'reacción' });
    rows.push(['T<sub>B</sub>', `${fmtSI(si2u_moment(Math.abs(rB)))} ${MU}`, X(L) + ' · ' + (k.B === 'res' ? 'resorte de giro' : 'reacción del empotramiento') + ' · vector ' + rot(rB)]);
  }
  // |T| máx y |τ| máx (extremos de cada elemento; si el máximo se mantiene en un tramo, el tramo)
  const xsE = [], TE = [], tauE = [];
  for (let e = 0; e < nEl; e++) { xsE.push(xN[e], xN[e + 1]); TE.push(TL[e], TR[e]); tauE.push(tauL[e], tauR[e]); }
  const XA = r => fmtXAt(r, fmtX, 'm');
  const rT = absMaxAt(TE, xsE), Tm = rT.m, sT = Math.sign(TE[rT.i]);
  tiles.push({ l: '|T| máx', v: fmtSI(si2u_moment(Tm)), u: MU, n: XA(rT) });
  rows.push(['|T|<sub>máx</sub>', `${fmtSI(si2u_moment(Tm))} ${MU}`, XA(rT) + (sT < 0 ? ' · negativo' : ' · positivo')]);
  // |τ| máx (radio exterior), con el signo de T
  const rt = absMaxAt(tauE, xsE), tm = rt.m, xt = rt.x0, st = Math.sign(TE[rt.i]) || 1;
  // segmento y diámetro por el elemento (en un cambio de sección la x sola no dice de qué lado)
  const eC = e => (xN[e] + xN[e + 1]) / 2;
  // elementos del tramo: un extremo que solo toca el elemento vecino en un punto no cuenta
  const eA = (rt.i1 > rt.i && rt.i % 2 === 1) ? (rt.i + 1) >> 1 : rt.i >> 1;
  const eB = (rt.i1 > rt.i && rt.i1 % 2 === 0) ? (rt.i1 - 1) >> 1 : rt.i1 >> 1;
  const sg0 = segN(eC(eA)), sg1 = segN(eC(eB)), segTxt = sg0 === sg1 ? sg0 : sg0 + '–' + sg1;
  const sAt = segs.find(s => eC(rt.i >> 1) >= s.xa - 1e-9 && eC(rt.i >> 1) <= s.xb + 1e-9) || segs[segs.length - 1];
  const dAt = sAt ? (sAt.d + ((sAt.d2 !== undefined ? sAt.d2 : sAt.d) - sAt.d) * ((xt - sAt.xa) / ((sAt.xb - sAt.xa) || 1))) : 0;
  tiles.push({ l: '|τ| máx', v: fmtSI(si2u_stress(tm)), u: SU, n: XA(rt) + ' · ' + segTxt, hl: true });
  rows.push(['|τ|<sub>máx</sub>', `${fmtSI(si2u_stress(tm))} ${SU}`, XA(rt) + ` · r = ${fmtX(dAt * 500)} mm (${segTxt}) · ` + (st < 0 ? 'negativo' : 'positivo')]);
  // τ por tramo (con 2 o más segmentos): valor al principio y al final de cada uno, con el signo de T;
  // si dentro del tramo hay un |τ| mayor que en los extremos, también se dice dónde
  if (segs.length >= 2) {
    const tipoN = { maciza: 'maciza', hueca: 'hueca', variable: 'variable', huevaVar: 'hueca variable', compuesta: 'compuesta' };
    segs.forEach((sg, si) => {
      const els = [];
      for (let e = 0; e < nEl; e++) { const c = eC(e); if (c >= sg.xa - 1e-9 && c <= sg.xb + 1e-9) els.push(e); }
      if (!els.length) return;
      const e0 = els[0], e1 = els[els.length - 1];
      const t0 = (Math.sign(TL[e0]) || 1) * tauL[e0], t1 = (Math.sign(TR[e1]) || 1) * tauR[e1];
      const xs = [], ts = [];
      els.forEach(e => { xs.push(xN[e], xN[e + 1]); ts.push(tauL[e], tauR[e]); });
      const ri = absMaxAt(ts, xs);
      const extra = ri.m > Math.max(Math.abs(t0), Math.abs(t1)) * (1 + 1e-3) ? ` · |τ| máx ${fmtSI(si2u_stress(ri.m))} en ${fmtXAt(ri, fmtX, 'm')}` : '';
      const v0 = fmtSI(si2u_stress(t0)), v1 = fmtSI(si2u_stress(t1)), cte = v0 === v1;   // τ constante en el tramo: un solo valor
      rows.push([`τ en S${si + 1}`, cte ? v0 : `${v0} → ${v1}`,   // la unidad va en la nota: columna de valores angosta
        `${SU} · x = ${fmtX(sg.xa)} → ${fmtX(sg.xb)} m · ${cte ? 'constante · ' : ''}${tipoN[tGetSecType(sg)] || ''}${extra}`]);
    });
  }
  // x₀ donde T = 0 (dentro de un tramo continuo)
  const x0s = [];
  for (let e = 0; e < nEl; e++) if (TL[e] * TR[e] < 0) x0s.push(xN[e] + (xN[e + 1] - xN[e]) * TL[e] / (TL[e] - TR[e]));
  if (x0s.length) rows.push(['x<sub>0</sub>', x0s.map(x => fmtX(x)).join(' · ') + ' m', 'T = 0: ahí φ tiene un extremo']);
  // φ máx
  const ip = absMaxAt(Array.from(phi).slice(0, nEl + 1), xN).i;
  tiles.push({ l: 'φ máx', v: fmtSI(Math.abs(phi[ip]) * 1000), u: 'mrad', n: X(xN[ip]) });
  rows.push(['|φ|<sub>máx</sub>', `${fmtSI(Math.abs(phi[ip]) * 1000)} mrad`, X(xN[ip]) + ` · = ${fmtSI(Math.abs(phi[ip]) * 180 / Math.PI, 4)}° · máximo en los nodos`]);
  if (k.B !== 'emp') rows.push(['φ<sub>B</sub>', `${fmtSI(phi[nEl] * 1000)} mrad`, X(L) + ' · giro del extremo B']);
  // verificación
  const sumT = totalF + rA + rB, sc = Math.abs(totalF) + Math.abs(rA) + Math.abs(rB);
  const okT = Math.abs(sumT) <= 1e-4 * Math.max(sc, 1e-12);
  const decT = Math.min(8, Math.max(0, 3 - Math.floor(Math.log10(Math.max(si2u_moment(sc), 1e-12)))));
  const eq = [`<span class="${okT ? 'eq-ok' : 'eq-bad'}" title="residuo ${fmtSI(si2u_moment(sumT))} ${MU}">ΣT = T<sub>A</sub> + cargas${k.B !== 'libre' ? ' + T<sub>B</sub>' : ''} = ${fmtSI(okT ? 0 : si2u_moment(sumT), 4, okT ? decT : null)} ${MU} ${okT ? '✓' : '⚠'}</span>`];
  if (k.B === 'emp') {
    const pm = Math.max(...Array.from(phi).map(Math.abs)) || 1, okP = Math.abs(phi[nEl]) <= 1e-9 * pm;
    eq.push(`<span class="${okP ? 'eq-ok' : 'eq-bad'}">φ<sub>B</sub> = ${okP ? '0' : fmtSI(phi[nEl] * 1000)} mrad ${okP ? '✓' : '⚠'}</span>`);
  }
  document.getElementById('mrow').innerHTML = tiles.map(t =>
    `<div class="rs${t.hl ? ' hl' : ''}"><span class="rs-l">${t.l}</span><span class="rs-v"><b>${t.v}</b> <span class="rs-u">${t.u}</span></span><span class="rs-n">${t.n || '&nbsp;'}</span></div>`).join('');
  document.getElementById('tTMaxV').innerHTML =
    `<table class="maxv"><tbody>${rows.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td class="num">${b}</td><td>${c}</td></tr>`).join('')}</tbody></table>
     <div class="eqline">${eq.join('')}</div>`;
  const mb = document.getElementById('tMobMax');
  if (mb) mb.innerHTML = `<span class="rs-l">|τ| máx</span> <b>${fmtSI(si2u_stress(tm))}</b> <span class="rs-u">${SU}</span>`;
}

// ── DIAGRAMAS A MOSTRAR ───────────────────────────────────────
// T, φ y τ prendidos; t(x) y GJ apagados. Se recuerda en el navegador.
const T_SHOW_DEF = { T: true, phi: true, tau: true, q: false, GJ: false };
const T_SHOW_LBL = { T: 'T', phi: 'φ', tau: 'τ', q: 't(x)', GJ: 'GJ' };
const tShow = (() => {
  let o = {};
  try { o = JSON.parse(localStorage.getItem('mm1_tshow') || '{}') || {}; } catch (e) { o = {}; }
  const r = {}; for (const k in T_SHOW_DEF) r[k] = typeof o[k] === 'boolean' ? o[k] : T_SHOW_DEF[k];
  return r;
})();
function tToggleShow(k, on) {
  tShow[k] = !!on;
  try { localStorage.setItem('mm1_tshow', JSON.stringify(tShow)); } catch (e) {}
  tApplyShow();
  if (lastSolveData && LECT.t && LECT.t.x !== null) lectSet('t', LECT.t.x, null, true);
}
function tApplyShow() {
  document.querySelectorAll('#tCharts .cc[data-k]').forEach(el => el.classList.toggle('off', !tShow[el.dataset.k]));
  if (lastSolveData) requestAnimationFrame(() => drawShaftDiagram());
  const bar = document.getElementById('tShow');
  if (!bar) return;
  bar.innerHTML = '<span class="mostrar-l">Mostrar</span>' + Object.keys(T_SHOW_DEF)
    .map(k => `<label><input type="checkbox"${tShow[k] ? ' checked' : ''} onchange="tToggleShow('${k}',this.checked)"><span class="sym">${T_SHOW_LBL[k]}</span></label>`).join('');
}

// Calcular desde el botón: en el celular pasa a Resultados
function tSolveUI() {
  solve();
  const ok = lastSolveData && !(document.getElementById('errBox').textContent || '').trim();
  if (ok && isMobileW()) mobTab('t', 'res');
  updateMobBar('t');
}


// ── LECTURA EN x (Torsión) ───────────────────────────────────
function xTauSel() {
  const d = lastSolveData; if (!d) return 0;
  const i = d.tauIdx; return d.tauL[i] >= d.tauR[i] ? d.xN[i] : d.xN[i + 1];
}
function tElemAt(x) {
  const d = lastSolveData; if (!d) return 0;
  let e = 0; while (e < d.nEl - 1 && x >= d.xN[e + 1] - 1e-12) e++; return e;
}
lectInit('t', {
  host: 'tLect',
  L: () => (lastSolveData && lastSolveData.L) || iL(),
  series: () => [['T', 'cT', 'blue', 'unitMoment'], ['phi', 'cPhi', 'green', null], ['tau', 'cTau', 'red', 'unitStress'], ['q', 'cQ', 'teal', 'unitMomentPerLen']]
    .filter(([k]) => tShow[k]).map(([k, id, c, uk]) => ({ id, sym: T_SHOW_LBL[k], unit: uk ? currentUnits[uk] : 'mrad', col: TH.c(c) })),
  extra: x => {
    const s = segs.find(q => x >= q.xa - 1e-9 && x <= q.xb + 1e-9) || segs[segs.length - 1];
    if (!s) return [];
    const t = (x - s.xa) / ((s.xb - s.xa) || 1), d = s.d + ((s.d2 !== undefined ? s.d2 : s.d) - s.d) * t;
    const out = [{ sym: 'Ø', val: fmtX(d * 1000), unit: 'mm' }];
    if ((+s.di || 0) > 0) { const di = s.di + ((s.di2 !== undefined ? s.di2 : s.di) - s.di) * t; out.push({ sym: s.composite ? 'Ø núcleo' : 'Ø int.', val: fmtX(di * 1000), unit: 'mm' }); }
    return out;
  },
  where: x => {
    const i = segs.findIndex(q => x >= q.xa - 1e-9 && x <= q.xb + 1e-9);
    const inT = loads.some(l => l.tipo !== 'pun' && x >= (+l.xa || 0) - 1e-9 && x <= (l.xb != null ? +l.xb : iL()) + 1e-9);
    return 'S' + ((i < 0 ? segs.length - 1 : i) + 1) + (inT ? ' · dentro de t' : '');
  },
  notable: () => {
    const L = (lastSolveData && lastSolveData.L) || iL(), out = [{ x: 0, t: 'A' }, { x: L, t: 'B' }];
    segs.slice(0, -1).forEach(s => out.push({ x: +s.xb, t: 'cambio de sección' }));
    loads.forEach(l => { if (l.tipo === 'pun') out.push({ x: +l.x, t: 'T aplicado' }); else { out.push({ x: +l.xa || 0, t: 'inicio de t' }); out.push({ x: l.xb != null ? +l.xb : L, t: 'fin de t' }); } });
    const d = lastSolveData;
    if (d) {
      for (let e = 0; e < d.nEl; e++) if (d.TL[e] * d.TR[e] < 0) out.push({ x: d.xN[e] + (d.xN[e + 1] - d.xN[e]) * d.TL[e] / (d.TL[e] - d.TR[e]), t: 'T = 0' });
      out.push({ x: xTauSel(), t: '|τ| máx' });
      let ip = 0; for (let i = 1; i <= d.nEl; i++) if (Math.abs(d.phi[i]) > Math.abs(d.phi[ip])) ip = i;
      out.push({ x: d.xN[ip], t: 'φ máx' });
    }
    return out;
  },
  onX: (x, srcId) => {
    if (!lastSolveData) return;
    ['cT', 'cPhi', 'cTau', 'cQ', 'cGJ'].forEach(id => {
      const ch = charts[id]; if (!ch || !ch._args) return;
      selectedPoints[id] = lectNearestIdx(ch._args[1], x);
      tSelQuiet = id !== srcId;
      try { mkChart(...ch._args); } finally { tSelQuiet = false; }
    });
    tReadX = x;
    drawShaftDiagram();
    const e = tElemAt(x);
    try { drawSectionPanelForElem(e); if (tDiscOn) tDiscSelect(e, true); } catch (err) { console.warn(err); }
  },
});
let tReadX = null;
