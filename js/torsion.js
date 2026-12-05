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
let lastSolveData = null;  // { T, tau, GJe, le, phi, nEl, L }

// State for interactive τ(r) diagram hover/click
let stpDiagState = null;

// ── UNDO / REDO ───────────────────────────────────────────────
const _tUndo = createUndoManager({
  snapshot: () => JSON.stringify(tGetProjectData()),
  restore:  snap => tApplyProjectData(JSON.parse(snap)),
  updateUI: (canU, canR) => {
    const u = document.getElementById('tUndoBtn'); if (u) u.disabled = !canU;
    const r = document.getElementById('tRedoBtn'); if (r) r.disabled = !canR;
  },
});
function tPushUndo()  { _tUndo.push(); }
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
      if (el) el.value = +s.di.toFixed(6);
    }
  }
  if (field === 'd2' || field === 'di2') {
    if (s.di2 && s.d2 && s.di2 >= s.d2) {
      s.di2 = s.d2 * 0.9;
      const el = document.querySelector(`[data-seg="${id}"][data-field="di2"]`);
      if (el) el.value = +s.di2.toFixed(6);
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

function renderSegs() {
  const u = currentUnits;
  const cont = document.getElementById('cSeg');
  cont.innerHTML = segs.map((s, i) => {
    const variable   = s.d2 !== undefined;
    const hollow     = !s.composite && (s.di > 0);
    const composite  = s.composite === true;
    const isFirst    = i === 0;
    const isLast     = i === segs.length - 1;

    // ── Section type buttons (same style as flexion) ────────────
    const secTypes = [
      {id:'maciza',    label:'Maciza'},
      {id:'variable',  label:'Variable'},
      {id:'hueca',     label:'Hueca'},
      {id:'huevaVar',  label:'Hueca Var.'},
      {id:'compuesta', label:'Comp.'},
    ];
    const curType = tGetSecType(s);
    const secTypeRow = `<div class="sec-type-row">` +
      secTypes.map(t => `<button class="sec-type-btn${curType === t.id ? ' on' : ''}" onclick="tSetSecType(${s.id},'${t.id}')">${t.label}</button>`).join('') +
      `</div>`;

    // ── Outer diameter row ──────────────────────────────────────
    let dRow = '';
    if (variable) {
      dRow = `<div class="r2">
        <div class="f">
          <label>${composite ? 'D_e inicio (m)' : hollow ? 'D_e inicio (m)' : 'D inicio (m)'}</label>
          <input type="number" value="${s.d}" step="0.001" min="0.001"
            data-seg="${s.id}" data-field="d"
            onchange="setSeg(${s.id},'d',this.value);renderSegs()">
        </div>
        <div class="f">
          <label>${composite ? 'D_e fin (m)' : hollow ? 'D_e fin (m)' : 'D fin (m)'}</label>
          <input type="number" value="${s.d2}" step="0.001" min="0.001"
            data-seg="${s.id}" data-field="d2"
            onchange="setSeg(${s.id},'d2',this.value);renderSegs()">
        </div>
      </div>`;
    } else {
      dRow = `<div class="r2">
        <div class="f">
          <label>${composite ? 'D exterior (m)' : hollow ? 'D exterior (m)' : 'Diámetro d (m)'}</label>
          <input type="number" value="${s.d}" step="0.001" min="0.001"
            data-seg="${s.id}" data-field="d"
            onchange="setSeg(${s.id},'d',this.value);renderSegs()">
        </div>
        <div class="f seg-ghost">
          <label>Sección</label>
          <input type="text" value="Constante" disabled>
        </div>
      </div>`;
    }

    // ── Inner diameter / composite boundary row ─────────────────
    let diRow = '';
    if (hollow || composite) {
      if (variable) {
        diRow = `<div class="r2">
          <div class="f">
            <label>${composite ? 'D_int inicio (m)' : 'D_i inicio (m)'}</label>
            <input type="number" value="${s.di || 0}" step="0.001" min="0"
              data-seg="${s.id}" data-field="di"
              onchange="setSeg(${s.id},'di',this.value);renderSegs()">
          </div>
          <div class="f">
            <label>${composite ? 'D_int fin (m)' : 'D_i fin (m)'}</label>
            <input type="number" value="${s.di2 !== undefined ? s.di2 : (s.di||0)}" step="0.001" min="0"
              data-seg="${s.id}" data-field="di2"
              onchange="setSeg(${s.id},'di2',this.value);renderSegs()">
          </div>
        </div>`;
      } else {
        const label = composite ? 'D interfaz (m)' : 'D interior (m)';
        const hint  = composite
          ? `núcleo ⌀${(s.di||0).toFixed(4)} — anillo ${(s.di||0).toFixed(4)}→${s.d.toFixed(4)}`
          : `e = ${((s.d-(s.di||0))/2).toFixed(4)} m`;
        diRow = `<div class="r2">
          <div class="f">
            <label>${label}</label>
            <input type="number" value="${s.di || 0}" step="0.001" min="0"
              data-seg="${s.id}" data-field="di"
              onchange="setSeg(${s.id},'di',this.value);renderSegs()">
          </div>
          <div class="f seg-ghost">
            <label>${composite ? 'Geometría' : 'Espesor'}</label>
            <input type="text" value="${hint}" disabled>
          </div>
        </div>`;
      }
    }

    // ── Composite material panel ────────────────────────────────
    let compPanel = '';
    if (composite) {
      compPanel = `
      <div class="comp-panel">
        <p class="comp-title">
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="5" stroke="var(--blue)" stroke-width="1.2"/><circle cx="6" cy="6" r="2.5" fill="var(--blue)" opacity=".5"/></svg>
          Sección compuesta — 2 materiales
        </p>
        <div>
          <span class="mat-badge mat1-badge">Material 1 — núcleo (d ≤ D_int)</span>
          <div class="r1 mat-row">
            ${sciField({label:`G núcleo (${u.unitG})`, value:+(s.G2||currentUnits.defaultG).toFixed(4), min:0, onChangeFn:`setSeg(${s.id},'G2',__v__)`})}
          </div>
        </div>
        <div>
          <span class="mat-badge mat2-badge">Material 2 — anillo exterior (D_int ≤ d ≤ D_e)</span>
          <div class="r1 mat-row">
            ${sciField({label:`G anillo (${u.unitG})`, value:+(s.G).toFixed(4), min:0, onChangeFn:`setSeg(${s.id},'G',__v__)`})}
          </div>
        </div>
        <p class="subhint" style="margin-top:4px">GJ_eq = G₁·J₁(núcleo) + G₂·J₂(anillo)</p>
      </div>`;
    } else {
      // Normal single-material G row
      compPanel = `<div class="r2">
        <div style="grid-column:1/-1">
          ${sciField({label:`G (${u.unitG})`, value:+(s.G).toFixed(4), min:0, onChangeFn:`setSeg(${s.id},'G',__v__)`})}
        </div>
      </div>`;
    }

    return `
    <div class="card">
      <div class="card-head">
        <span class="badge b-seg">segmento ${i + 1}</span>
        ${segs.length > 1 ? `<button class="del" onclick="delSeg(${s.id})">&#x2715;</button>` : ''}
      </div>
      ${secTypeRow}

      <div class="r2">
        <div class="f readonly">
          <label>x inicio (m)</label>
          <input type="number" value="${s.xa.toFixed(4)}" disabled>
        </div>
        <div class="f">
          <label>x fin (m)</label>
          <input type="number" value="${s.xb.toFixed(4)}" step="0.001" min="${(s.xa+0.0001).toFixed(4)}"
            onchange="setSegBoundary(${s.id},'xb',this.value)">
        </div>
      </div>

      <div class="r1">
        <div class="f">
          <label>Longitud del segmento (m)</label>
          <input type="text" value="${(s.xb - s.xa).toFixed(4)}" disabled>
        </div>
      </div>

      ${dRow}
      ${diRow}
      ${compPanel}
    </div>`;
  }).join('');

  drawSegBar('cvSeg');
  drawShaftDiagram();
  updateLDisplay();
  setTimeout(initSciBadges, 0);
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
      let label;
      if (comp)    label = s.d === d2 ? `⊕${s.d}(${di})` : `${s.d}→${d2}`;
      else if (hollow) label = s.d === d2 ? `⌀${s.d}(${di})` : `${s.d}→${d2}`;
      else         label = s.d === d2 ? `d=${s.d}` : `${s.d}→${d2}`;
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
function renderBCFields() {
  const bc = iBC();
  const box = document.getElementById('bcExtra');
  if (!box) return;

  const u = currentUnits;
  const defK = u.defaultSpringK;

  let html = '';

  // Spring at A: SF, SC, SS
  if (bc === 'SF' || bc === 'SC' || bc === 'SS') {
    const prevKA = parseSci(document.getElementById('iKA')?.value);
    const valKA  = isNaN(prevKA) ? defK : prevKA;
    html += sciField({
      label: `Rigidez torsional K_A (${u.unitSpringK})`,
      value: valKA,
      id: 'iKA',
      min: 0,
      onChangeFn: `/* stored via id */`
    });
  }

  // Spring at B: FS, SS
  if (bc === 'FS' || bc === 'SS') {
    const prevKB = parseSci(document.getElementById('iKB')?.value);
    const valKB  = isNaN(prevKB) ? defK : prevKB;
    html += sciField({
      label: `Rigidez torsional K_B (${u.unitSpringK})`,
      value: valKB,
      id: 'iKB',
      min: 0,
      onChangeFn: `/* stored via id */`
    });
  }

  // Fixed at B: SC
  if (bc === 'SC') {
    html += `<div class="f seg-ghost"><label>Extremo B</label><input type="text" value="Empotrado" disabled></div>`;
  }

  box.innerHTML = html;
  box.style.display = html ? '' : 'none';
  setTimeout(initSciBadges, 0);
  drawShaftDiagram();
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
  clearTimeout(_tShaftRedrawTimer);
  _tShaftRedrawTimer = setTimeout(drawShaftDiagram, 120);
}

function renderLoads() {
  const u = currentUnits;
  document.getElementById('hLoad').style.display = loads.length ? 'none' : 'block';
  drawShaftDiagram();
  document.getElementById('cLoad').innerHTML = loads.map(l => {
    const bcls = l.tipo === 'pun' ? 'b-pun' : l.tipo === 'pol' ? 'b-pol' : 'b-dis';
    const blbl = l.tipo === 'pun' ? 'Puntual' : l.tipo === 'dis' ? 'Distribuida' : l.tipo === 'tri' ? 'Triangular' : 'Polinomio';
    let body = '';

    if (l.tipo === 'pun') {
      body = `<div class="r2">
        <div class="f"><label>posición x (m)</label><input type="number" value="${l.x}" step="0.001" onchange="setLoad(${l.id},'x',this.value)"></div>
        ${sciField({label:`T (${u.unitMoment})`, value:l.val, onChangeFn:`setLoad(${l.id},'val',__v__)`})}
      </div>`;
    } else if (l.tipo === 'dis') {
      body = `<div class="r3">
        <div class="f"><label>x inicio (m)</label><input type="number" value="${l.xa}" step="0.001" onchange="setLoad(${l.id},'xa',this.value)"></div>
        <div class="f"><label>x fin (m)</label><input type="number" value="${l.xb}" step="0.001" onchange="setLoad(${l.id},'xb',this.value)"></div>
        ${sciField({label:`t₀ (${u.unitMomentPerLen})`, value:l.val, onChangeFn:`setLoad(${l.id},'val',__v__)`})}
      </div>`;
    } else if (l.tipo === 'tri') {
      body = `<div class="r2">
        <div class="f"><label>x inicio (m)</label><input type="number" value="${l.xa}" step="0.001" onchange="setLoad(${l.id},'xa',this.value)"></div>
        <div class="f"><label>x fin (m)</label><input type="number" value="${l.xb}" step="0.001" onchange="setLoad(${l.id},'xb',this.value)"></div>
      </div>
      <div class="r2">
        ${sciField({label:`t(x inicio) (${u.unitMomentPerLen})`, value:l.va, onChangeFn:`setLoad(${l.id},'va',__v__)`})}
        ${sciField({label:`t(x fin) (${u.unitMomentPerLen})`, value:l.vb, onChangeFn:`setLoad(${l.id},'vb',__v__)`})}
      </div>`;
    } else {
      body = `<div class="r2">
        <div class="f"><label>x inicio (m)</label><input type="number" value="${l.xa}" step="0.001" onchange="setLoad(${l.id},'xa',this.value)"></div>
        <div class="f"><label>x fin (m)</label><input type="number" value="${l.xb}" step="0.001" onchange="setLoad(${l.id},'xb',this.value)"></div>
      </div>
      <div class="r1"><div class="f"><label>expresión T(x) en ${u.unitMomentPerLen} — usa: x, L, PI</label>
        <textarea onchange="setLoad(${l.id},'expr',this.value)">${escHtml(l.expr || '')}</textarea>
      </div></div>
      <div style="font-family:var(--mono);font-size:9px;color:var(--txt3);margin-top:2px">Operadores: + − * / ^ ( ) &nbsp; ej: 5*10^4*(1+(x/L)^2)</div>`;
    }

    return `<div class="card"><div class="card-head"><span class="badge ${bcls}">${blbl}</span><button class="del" onclick="delLoad(${l.id})">&#x2715;</button></div>${body}</div>`;
  }).join('');
  setTimeout(initSciBadges, 0);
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

function switchTab(name, el) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('on'));
  el.classList.add('on');
  document.getElementById('t-geo').style.display = name === 'geo' ? '' : 'none';
  document.getElementById('t-loads').style.display = name === 'loads' ? '' : 'none';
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
function mkChart(id, labels, data, color, yLbl, stepped, dec) {
  if (charts[id]) charts[id].destroy();
  dec = dec !== undefined ? dec : 3;

  const n = data.length;
  if (n === 0) return;

  let maxIdx = 0, minIdx = 0;
  for (let i = 1; i < n; i++) {
    if (data[i] > data[maxIdx]) maxIdx = i;
    if (data[i] < data[minIdx]) minIdx = i;
  }

  const annotations = {};
  const threshold = Math.max(...data.map(Math.abs)) * 0.001;

  function mkAnnotation(idx, pos, isMax) {
    const val = data[idx];
    if (Math.abs(val) < threshold && threshold > 0) return null;

    const lbl = fmtVal(val, dec);
    return {
      type: 'point',
      xValue: labels[idx],
      yValue: val,
      radius: 4,
      backgroundColor: color,
      borderColor: TH.c('bg'),
      borderWidth: 2,
      label: {
        display: true,
        content: lbl + ' ' + yLbl,
        position: pos,
        backgroundColor: TH.c('bg3'),
        borderColor: color + '60',
        borderWidth: 1,
        borderRadius: 3,
        color: color,
        font: { family: 'Geist Mono, monospace', size: 10 },
        padding: { x: 5, y: 3 },
        xAdjust: 0,
        yAdjust: isMax ? -18 : 18,
      }
    };
  }

  const added = new Set();
  const candidates = [
    [maxIdx, 'center', true],
    [minIdx, 'center', false],
    [0, 'center', data[0] >= 0],
    [n - 1, 'center', data[n - 1] >= 0],
  ];

  const midIdx = Math.floor(n / 2);
  candidates.push([midIdx, 'center', data[midIdx] >= 0]);

  candidates.forEach(([idx, pos, up], ci) => {
    if (added.has(idx)) return;

    let tooClose = false;
    for (const ai of added) {
      if (Math.abs(ai - idx) < Math.floor(n / 8)) {
        tooClose = true;
        break;
      }
    }

    if (tooClose && ci > 1) return;
    added.add(idx);

    const ann = mkAnnotation(idx, pos, up);
    if (ann) annotations['pt' + idx] = ann;
  });

  const hasNeg = data.some(v => v < -threshold);
  const hasPos = data.some(v => v > threshold);
  if (hasNeg && hasPos) {
    annotations['zero'] = {
      type: 'line',
      yMin: 0,
      yMax: 0,
      borderColor: TH.rgba('txt',0.08),
      borderWidth: 1,
      borderDash: [4,3]
    };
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

    annotations['selectedLabel'] = {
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
        `x = ${parseFloat(xSel).toFixed(4)} m`,
        `y = ${fmtVal(ySel, dec)} ${yLbl}`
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
          setTimeout(() => {   // rehacer el gráfico fuera de su propio manejador de eventos
            mkChart(id, labels, data, color, yLbl, stepped, dec);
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
            title: (items) => `x = ${items[0].parsed.x.toFixed(4)} m`,
            label: (c) => `y = ${fmtVal(c.parsed.y, dec)} ${yLbl}`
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
            callback: v => (+v).toFixed(3)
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
    dTauP.push(si2u_stress(tauL[e]), si2u_stress(tauR[e]));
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

  document.getElementById('mrow').innerHTML = [
    {l:'<span class="sym">φ</span> máx',    v:(phiMax*1000).toFixed(4), u:'mrad',         h:false},
    {l:'T máx',      v:disp_tMax.toFixed(3),     u:u.unitMoment,   h:false},
    {l:'<span class="sym">τ</span> máx',    v:disp_tauMax.toFixed(3),   u:u.unitStress,   h:true },
    {l:'T<sub>A</sub>',        v:disp_reacA.toFixed(3),    u:u.unitMoment,   h:false},
    {l:'Error eq.',  v:(eqErrShown*100).toFixed(3), u:'%',          h:false},
  ].map(m => `<div class="met${m.h?' hi':''}"><p class="ml">${m.l}</p><p class="mv${m.h?' hi':''}">${m.v}<span class="mu"> ${m.u}</span></p></div>`).join('');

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

  setTimeout(() => {
    const cvs = document.getElementById('cvRes');
    if (cvs) {
      cvs.style.width = '100%';
      drawSegBarData(cvs, xsE, dE, L);
    }
  }, 50);

  const fmt3 = v => si2u_moment(v).toFixed(3);

  const rightSupportText =
    bc === 'FF' ? `<div class="ir"><span class="ik">TB (x=L)</span><span class="iv">${fmt3(reacB)} ${u.unitMoment}</span></div>` :
    bc === 'SC' ? `<div class="ir"><span class="ik">TB (x=L) empotrado</span><span class="iv">${fmt3(reacB)} ${u.unitMoment}</span></div>` :
    bc === 'FS' || bc === 'SS' ? `<div class="ir"><span class="ik">TB = K_B·φ(L)</span><span class="iv">${fmt3(reacB)} ${u.unitMoment}</span></div>` :
    `<div class="ir"><span class="ik">Extremo B</span><span class="iv" style="color:var(--txt3)">libre</span></div>`;

  const leftSupportText =
    bc === 'SF' || bc === 'SC' || bc === 'SS'
      ? `<div class="ir"><span class="ik">TA = K_A·φ(0)</span><span class="iv">${fmt3(reacA)} ${u.unitMoment}</span></div>`
      : `<div class="ir"><span class="ik">TA (x=0)</span><span class="iv">${fmt3(reacA)} ${u.unitMoment}</span></div>`;

  document.getElementById('tReact').innerHTML = `
    ${leftSupportText}
    ${rightSupportText}
    <div class="ir"><span class="ik">TA${includeB?' + TB':''}</span><span class="iv">${disp_totalR.toFixed(3)} ${u.unitMoment}</span></div>`;

  document.getElementById('tEq').innerHTML = `
    <div class="ir"><span class="ik">Carga total</span><span class="iv">${disp_totalF.toFixed(3)} ${u.unitMoment}</span></div>
    <div class="ir"><span class="ik">TA${includeB?' + TB':''}</span><span class="iv">${disp_totalR.toFixed(3)} ${u.unitMoment}</span></div>
    <div class="ir"><span class="ik">Error</span><span class="iv ${eqErrShown<0.01?'ok':'warn'}">${(eqErrShown*100).toFixed(4)}% ${eqErrShown<0.01?'✓':'!'}</span></div>`;

  document.getElementById('tMax').innerHTML = `
    <div class="ir"><span class="ik">x(tau máx)</span><span class="iv">${(tauL[tauIdx] >= tauR[tauIdx] ? xN[tauIdx] : xN[tauIdx+1]).toFixed(4)} m</span></div>
    <div class="ir"><span class="ik">tau máx</span><span class="iv" style="color:var(--orange)">${disp_tauMax.toFixed(3)} ${u.unitStress}</span></div>
    <div class="ir"><span class="ik">T(x tau máx)</span><span class="iv">${si2u_moment(T[tauIdx]).toFixed(3)} ${u.unitMoment}</span></div>
    <div class="ir"><span class="ik">phi máx</span><span class="iv">${(phiMax*1000).toFixed(4)} mrad</span></div>`;

  // ── Store solve results and draw section panel at τ_max ───────
  lastSolveData = { T, tau, GJe, le, nEl, L, xN: Float64Array.from(xN), TL, TR, tauL, tauR, phi: Float64Array.from(phi), tauIdx };
  tDiscAfterSolve(tauIdx);
  // Reset selected points so we start fresh at τ_max location
  Object.keys(selectedPoints).forEach(k => delete selectedPoints[k]);
  selectedPoints['cTau'] = tauL[tauIdx] >= tauR[tauIdx] ? 2 * tauIdx : 2 * tauIdx + 1;
  setTimeout(() => {
    drawSectionPanelForElem(tauIdx);
    // Also re-render cTau to show the selected point
    mkChart('cTau', xsP, dTauP, TH.c('red'), u.unitStress, false, decTau);
  }, 80);
}


// ── SECTION TRANSVERSAL PANEL ─────────────────────────────────
function drawSectionPanel(elemIdx) {
  try {
  if (!lastSolveData) return;
  const { T, GJe, le, nEl, xN } = lastSolveData;
  const u = currentUnits;
  if (elemIdx < 0 || elemIdx >= nEl) return;

  const xm = xN ? (xN[elemIdx] + xN[elemIdx + 1]) / 2 : (elemIdx + 0.5) * le;

  // Segment geometry interpolated at xm
  const s    = segs.find(s => xm >= s.xa - 1e-9 && xm <= s.xb + 1e-9) || segs[segs.length - 1];
  const sLen = s.xb - s.xa;
  const tt   = sLen > 1e-12 ? (xm - s.xa) / sLen : 0;

  const de2  = (s.d2  !== undefined) ? s.d2  : s.d;
  const di2v = (s.di2 !== undefined) ? s.di2 : (s.di || 0);
  const de   = s.d  + (de2  - s.d)  * tt;
  const di   = (s.di || 0) + (di2v - (s.di || 0)) * tt;

  const ro = de / 2;
  const ri = di / 2;
  const isHollow    = !s.composite && ri > 0;
  const isComposite =  s.composite && ri > 0;

  const T_elem  = T[elemIdx];
  const GJ_elem = GJe[elemIdx];
  const J_solid = Math.max(Math.PI / 2 * (ro**4 - ri**4), 1e-60);  // guard /0

  // τ(r) in SI Pa — fully guarded
  function tauAt(r) {
    if (r <= 0 || !isFinite(r)) return 0;
    if (isComposite) {
      const G_layer = r <= ri ? u2si_G(s.G2 || s.G) : u2si_G(s.G);
      const gj = GJ_elem > 0 ? GJ_elem : 1e-60;
      return Math.abs(T_elem) * r * G_layer / gj;
    }
    return Math.abs(T_elem) * r / J_solid;
  }

  // Canvas — use parent width, fixed aspect ratio height
  const cvs = document.getElementById('cvSection');
  if (!cvs) return;
  const W = (cvs.parentElement ? cvs.parentElement.clientWidth : 0) || 500;
  const H = Math.round(W * 0.38);
  cvs.width  = W;
  cvs.height = H;
  const ctx  = cvs.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Layout: left ~42% = section circle, right ~58% = τ(r) diagram
  const PAD  = 18;
  const secW = Math.round(W * 0.42);
  const cx   = secW / 2;
  const cy   = H / 2;
  const maxR = Math.min(secW / 2 - PAD, H / 2 - PAD);

  const pxPerM = ro > 0 ? maxR / ro : 1;
  const roPx   = Math.max(maxR, 2);
  const riPx   = Math.max(ri * pxPerM, 0);  // 0 is valid — just no inner circle drawn

  // Segment palette
  const pal    = [TH.c('acc'),TH.c('blue'),TH.c('orange'),TH.c('teal'),TH.c('purple'),TH.c('red')];
  const segIdx = segs.indexOf(s);
  const segCol = pal[Math.max(0, segIdx) % pal.length];

  // ── Draw section ──────────────────────────────────────────────
  if (isComposite) {
    // Outer circle (annulus — blue)
    ctx.beginPath();
    ctx.arc(cx, cy, roPx, 0, Math.PI * 2);
    ctx.fillStyle = TH.rgba('blue',0.22);
    ctx.fill();
    ctx.strokeStyle = TH.rgba('blue',0.65);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Core circle (green)
    if (riPx > 1) {
    ctx.beginPath();
    ctx.arc(cx, cy, riPx, 0, Math.PI * 2);
    ctx.fillStyle = TH.rgba('acc',0.22);
    ctx.fill();
    ctx.strokeStyle = TH.rgba('acc',0.65);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, roPx, 0, Math.PI * 2);
    ctx.fillStyle = segCol + '28';
    ctx.fill();
    ctx.strokeStyle = segCol + 'aa';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (isHollow && riPx > 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, riPx, 0, Math.PI * 2);
      ctx.fillStyle = TH.c('bg');
      ctx.fill();
      ctx.strokeStyle = TH.rgba('txt',0.22);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Crosshair
  ctx.save();
  ctx.strokeStyle = TH.rgba('txt',0.10);
  ctx.lineWidth = 0.8;
  ctx.setLineDash([3, 4]);
  ctx.beginPath(); ctx.moveTo(cx - roPx, cy); ctx.lineTo(cx + roPx, cy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, cy - roPx); ctx.lineTo(cx, cy + roPx); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Radius dimension line
  ctx.strokeStyle = TH.rgba('txt',0.18);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + roPx, cy); ctx.stroke();

  // Labels
  ctx.font = 'bold 9px Geist Mono,monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = segCol + 'cc';
  ctx.fillText('R=' + (ro*1000).toFixed(1) + 'mm', cx + roPx/2, cy - 6);
  if (ri > 0 && riPx > 1) {
    ctx.fillStyle = isComposite ? TH.rgba('acc',0.75) : TH.rgba('txt',0.40);
    ctx.fillText('r=' + (ri*1000).toFixed(1) + 'mm', cx, cy - riPx/2 - 6);
  }
  const typeStr = isComposite ? 'Compuesta' : isHollow ? 'Hueca' : 'Maciza';
  ctx.font = '8px Geist Mono,monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = TH.rgba('txt',0.25);
  ctx.fillText(typeStr, 5, H - 5);

  // Divider
  ctx.strokeStyle = TH.rgba('txt',0.07);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(secW, PAD);
  ctx.lineTo(secW, H - PAD);
  ctx.stroke();

  // ── τ(r) diagram ─────────────────────────────────────────────
  const dL  = secW + 36;   // left edge of plot area (space for y labels)
  const dR  = W - PAD;
  const dB  = H - 24;
  const dT  = PAD + 6;
  const dW  = dR - dL;
  const dH  = dB - dT;

  if (dW < 20 || dH < 20) { return; } // too narrow to draw

  const tau_max = tauAt(ro);

  // ── FIX: for composite sections the nucleus can have higher τ than the
  //    outer fiber, so we must scale the Y axis to the true maximum.
  let tau_max_plot = tau_max;
  if (isComposite && ri > 0) {
    tau_max_plot = Math.max(tau_max, tauAt(ri * 0.9999), tauAt(ri * 1.0001));
  } else if (isHollow && ri > 0) {
    tau_max_plot = Math.max(tau_max, tauAt(ri));
  }

  // If T_elem is zero, nothing to draw — just axes
  function px(r) { return dL + (ro > 0 ? (r / ro) * dW : 0); }
  function py(t) {
    if (tau_max_plot < 1e-30) return dB;
    return dB - (t / tau_max_plot) * dH;
  }

  // Subtle grid
  ctx.strokeStyle = TH.rgba('txt',0.04);
  ctx.lineWidth = 1;
  for (let i = 1; i <= 4; i++) {
    const yg = dB - (i / 4) * dH;
    ctx.beginPath(); ctx.moveTo(dL, yg); ctx.lineTo(dR, yg); ctx.stroke();
  }

  // Axes
  ctx.strokeStyle = TH.rgba('txt',0.22);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(dL, dB); ctx.lineTo(dR + 4, dB); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(dL, dT - 4); ctx.lineTo(dL, dB); ctx.stroke();

  // Axis arrowheads
  ctx.fillStyle = TH.rgba('txt',0.22);
  ctx.beginPath(); ctx.moveTo(dR+4,dB-3); ctx.lineTo(dR+8,dB); ctx.lineTo(dR+4,dB+3); ctx.fill();
  ctx.beginPath(); ctx.moveTo(dL-3,dT-4); ctx.lineTo(dL,dT-8); ctx.lineTo(dL+3,dT-4); ctx.fill();

  // Axis labels
  ctx.font = '8px Geist Mono,monospace';
  ctx.fillStyle = TH.rgba('txt',0.30);
  ctx.textAlign = 'center';
  ctx.fillText('r', dR + 10, dB + 2);
  ctx.fillText('0', dL, dB + 12);
  ctx.fillText('R', dR, dB + 12);
  ctx.textAlign = 'left';
  ctx.fillText('τ', dL - 14, dT - 6);

  // ri marker
  if (ri > 0) {
    const riColor = isComposite ? TH.rgba('acc',0.50) : TH.rgba('txt',0.25);
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = riColor;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px(ri), dT); ctx.lineTo(px(ri), dB); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = riColor;
    ctx.textAlign = 'center';
    ctx.fillText(isComposite ? 'r\u1D62' : 'r\u1D62', px(ri), dB + 12);
  }

  // ── Plot τ(r) curve ───────────────────────────────────────────
  if (tau_max > 1e-30) {
    if (isComposite) {
      // Core: 0 → ri, linear from origin (τ = T·r·G_core/GJ)
      const tauRiCore = tauAt(ri * 0.9999);
      ctx.beginPath();
      ctx.moveTo(px(0), py(0));
      ctx.lineTo(px(ri), py(tauRiCore));
      ctx.strokeStyle = TH.rgba('acc',0.90);
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px(0), dB);
      ctx.lineTo(px(0), py(0));
      ctx.lineTo(px(ri), py(tauRiCore));
      ctx.lineTo(px(ri), dB);
      ctx.closePath();
      ctx.fillStyle = TH.rgba('acc',0.09);
      ctx.fill();

      // Annulus: ri → ro, linear starting at tauAt(ri+ε)
      const tauRiAnn = tauAt(ri * 1.0001);
      ctx.beginPath();
      ctx.moveTo(px(ri), py(tauRiAnn));
      ctx.lineTo(px(ro), py(tau_max));
      ctx.strokeStyle = TH.rgba('red',0.90);
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px(ri), dB);
      ctx.lineTo(px(ri), py(tauRiAnn));
      ctx.lineTo(px(ro), py(tau_max));
      ctx.lineTo(px(ro), dB);
      ctx.closePath();
      ctx.fillStyle = TH.rgba('red',0.09);
      ctx.fill();

      // Jump marker at ri
      ctx.strokeStyle = TH.rgba('txt',0.35);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px(ri), py(tauRiCore));
      ctx.lineTo(px(ri), py(tauRiAnn));
      ctx.stroke();

      // Dots at kink
      [py(tauRiCore), py(tauRiAnn)].forEach((yy, i) => {
        ctx.beginPath();
        ctx.arc(px(ri), yy, 3, 0, Math.PI*2);
        ctx.fillStyle = i === 0 ? TH.rgba('acc',0.8) : TH.rgba('red',0.8);
        ctx.fill();
      });

    } else if (isHollow) {
      // Trapezoidal: ri → ro
      const tauRi = tauAt(ri);
      ctx.beginPath();
      ctx.moveTo(px(ri), py(tauRi));
      ctx.lineTo(px(ro), py(tau_max));
      ctx.strokeStyle = TH.rgba('red',0.90);
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px(ri), dB);
      ctx.lineTo(px(ri), py(tauRi));
      ctx.lineTo(px(ro), py(tau_max));
      ctx.lineTo(px(ro), dB);
      ctx.closePath();
      ctx.fillStyle = TH.rgba('red',0.10);
      ctx.fill();

      // Dashed zero for r < ri
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = TH.rgba('red',0.20);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px(0), dB); ctx.lineTo(px(ri), dB); ctx.stroke();
      ctx.setLineDash([]);

      // Dot at ri
      ctx.beginPath();
      ctx.arc(px(ri), py(tauRi), 3, 0, Math.PI*2);
      ctx.fillStyle = TH.rgba('red',0.8);
      ctx.fill();

    } else {
      // Solid: triangle 0 → ro
      ctx.beginPath();
      ctx.moveTo(px(0), py(0));
      ctx.lineTo(px(ro), py(tau_max));
      ctx.strokeStyle = TH.rgba('red',0.90);
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px(0), dB);
      ctx.lineTo(px(0), py(0));
      ctx.lineTo(px(ro), py(tau_max));
      ctx.lineTo(px(ro), dB);
      ctx.closePath();
      ctx.fillStyle = TH.rgba('red',0.10);
      ctx.fill();
    }

    // τ_max label — use tau_max_plot so it always points to the top of the axis
    const tauMaxDisp = si2u_stress(tau_max_plot);
    ctx.font = 'bold 9px Geist Mono,monospace';
    ctx.fillStyle = TH.rgba('red',0.90);
    ctx.textAlign = 'right';
    ctx.fillText(fmtSciPreview(tauMaxDisp) + ' ' + u.unitStress, dR, dT + 10);

    // τ at ri label — composite: show both nucleus and annulus values
    if ((isHollow || isComposite) && ri > 0) {
      if (isComposite) {
        // Annulus side
        const tauRiAnnDisp = si2u_stress(tauAt(ri * 1.0001));
        ctx.font = '8px Geist Mono,monospace';
        ctx.fillStyle = TH.rgba('red',0.70);
        ctx.textAlign = 'left';
        ctx.fillText(fmtSciPreview(tauRiAnnDisp), px(ri) + 3, py(tauAt(ri * 1.0001)) - 3);
        // Nucleus side (may be above annulus)
        const tauRiCoreDisp = si2u_stress(tauAt(ri * 0.9999));
        ctx.fillStyle = TH.rgba('acc',0.80);
        ctx.textAlign = 'right';
        ctx.fillText(fmtSciPreview(tauRiCoreDisp), px(ri) - 3, py(tauAt(ri * 0.9999)) - 3);
      } else {
        const tauRiVal  = tauAt(ri);
        const tauRiDisp = si2u_stress(tauRiVal);
        ctx.font = '8px Geist Mono,monospace';
        ctx.fillStyle = TH.rgba('red',0.70);
        ctx.textAlign = 'left';
        ctx.fillText(fmtSciPreview(tauRiDisp), px(ri) + 3, py(tauRiVal) - 3);
      }
    }
  } else {
    // T = 0 — note
    ctx.font = '9px Geist Mono,monospace';
    ctx.fillStyle = TH.rgba('txt',0.20);
    ctx.textAlign = 'center';
    ctx.fillText('T = 0 en este x', dL + dW/2, dB - dH/2);
  }

  // ── Info strip below canvas ───────────────────────────────────
  const mkChip = (lbl, val, col) =>
    '<span style="color:var(--txt3);font-size:9px">' + lbl + '</span>&nbsp;' +
    '<span style="color:' + col + ';font-size:11px">' + val + '</span>';

  const T_disp      = si2u_moment(T_elem);
  const tau_ro_disp = si2u_stress(tau_max);

  const chips = [
    mkChip('x =', xm.toFixed(4) + ' m',               'var(--txt2)'),
    mkChip('seg.',  (segIdx+1) + ' — ' + typeStr,      'var(--txt2)'),
    mkChip('D_e =', (de*1000).toFixed(2) + ' mm',      segCol),
  ];
  if (ri > 0) chips.push(mkChip(isComposite ? 'D_int =' : 'D_i =', (di*1000).toFixed(2) + ' mm', 'var(--txt2)'));
  chips.push(mkChip('T =',     fmtSciPreview(T_disp) + ' ' + u.unitMoment,     'var(--blue)'));
  chips.push(mkChip('τ_max =', fmtSciPreview(tau_ro_disp) + ' ' + u.unitStress,'var(--red)'));
  if (isHollow) {
    const v = si2u_stress(tauAt(ri));
    chips.push(mkChip('τ(r_i) =', fmtSciPreview(v) + ' ' + u.unitStress, 'var(--orange)'));
  }
  if (isComposite) {
    const vA = si2u_stress(tauAt(ri * 1.0001));
    const vC = si2u_stress(tauAt(ri * 0.9999));
    chips.push(mkChip('τ_anillo(r_i) =', fmtSciPreview(vA) + ' ' + u.unitStress, 'var(--orange)'));
    chips.push(mkChip('τ_núcleo(r_i) =', fmtSciPreview(vC) + ' ' + u.unitStress, 'var(--acc)'));
  }

  const sep = '<span style="color:var(--brd2);margin:0 4px">|</span>';
  document.getElementById('stpInfo').innerHTML = chips.join(sep);
  document.getElementById('stpXBadge').textContent = 'x = ' + xm.toFixed(4) + ' m';

  // Save diagram geometry for interactive hover/click
  stpDiagState = { dL, dR, dB, dT, dW, dH, ro, ri, isHollow, isComposite, tauFn: tauAt, tauMaxPlot: tau_max_plot, s, elemIdx, xm };
  stpAttachEvents();

  } catch(e) { console.warn('drawSectionPanel error:', e); }
}

function drawSectionPanelEmpty() {
  const cvs = document.getElementById('cvSection');
  if (!cvs) return;
  const W = (cvs.parentElement ? cvs.parentElement.clientWidth : 0) || 500;
  const H = Math.round(W * 0.38);
  cvs.width = W; cvs.height = H;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Left: dashed circle placeholder
  const cx = W * 0.21, cy = H / 2, r = Math.min(cx - 14, cy - 12);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = TH.rgba('txt',0.07);
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 5]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Right: faint axes + diagonal hint of a curve
  const dL = W * 0.42 + 36, dR = W - 14, dB = H - 22, dT = 22;
  ctx.strokeStyle = TH.rgba('txt',0.08);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(dL, dB); ctx.lineTo(dR, dB); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(dL, dT); ctx.lineTo(dL, dB); ctx.stroke();
  ctx.strokeStyle = TH.rgba('red',0.12);
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(dL, dB); ctx.lineTo(dR, dT + 8); ctx.stroke();

  ctx.fillStyle = TH.rgba('txt',0.13);
  ctx.font = '10px Geist Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Haz click en cualquier gráfico', W / 2, H / 2 + 4);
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

// ── INTERACTIVE τ(r) DIAGRAM ──────────────────────────────────
let _stpEventsAttached = false;

function stpAttachEvents() {
  if (_stpEventsAttached) return;
  _stpEventsAttached = true;
  const cvs = document.getElementById('cvSection');
  const tip = document.getElementById('stpTooltip');
  if (!cvs || !tip) return;

  cvs.addEventListener('mousemove', e => stpHandlePointer(e, false));
  cvs.addEventListener('click',     e => stpHandlePointer(e, true));
  cvs.addEventListener('mouseleave', () => {
    tip.style.display = 'none';
    // Restore clean panel on leave
    if (stpDiagState && !_stpRafPending) {
      _stpRafPending = true;
      requestAnimationFrame(() => {
        _stpRafPending = false;
        if (stpDiagState) drawSectionPanel(stpDiagState.elemIdx);
      });
    }
  });
}

let _stpRafPending = false;
let _stpPendingR = 0, _stpPendingTau = 0, _stpPendingVoid = false;

function stpHandlePointer(e, isClick) {
  if (!stpDiagState) return;
  const { dL, dR, dB, dT, dW, dH, ro, ri, isHollow, isComposite, tauFn, s } = stpDiagState;
  const u = currentUnits;
  const tip = document.getElementById('stpTooltip');
  const cvs = document.getElementById('cvSection');
  if (!tip || !cvs) return;

  const rect  = cvs.getBoundingClientRect();
  const scaleX = cvs.width  / rect.width;
  const scaleY = cvs.height / rect.height;
  const mx = (e.clientX - rect.left)  * scaleX;
  const my = (e.clientY - rect.top)   * scaleY;

  // Only respond inside the diagram area (right side)
  if (mx < dL - 8 || mx > dR + 8 || my < dT - 8 || my > dB + 8) {
    tip.style.display = 'none';
    return;
  }

  const rFrac = (mx - dL) / dW;
  if (rFrac < -0.02 || rFrac > 1.02) { tip.style.display = 'none'; return; }

  const r_m   = Math.max(0, Math.min(ro, rFrac * ro));
  const inVoid = isHollow && r_m < ri;
  const tau_SI = inVoid ? 0 : tauFn(r_m);
  const tau_d  = si2u_stress(tau_SI);
  const r_mm   = r_m * 1000;

  let matLabel = '';
  if (isComposite) {
    matLabel = r_m <= ri
      ? '<span style="color:var(--acc)">núcleo (mat 1)</span>'
      : '<span style="color:var(--blue)">anillo (mat 2)</span>';
  } else if (isHollow) {
    matLabel = inVoid
      ? '<span style="color:var(--txt3)">sin material (hueco)</span>'
      : '<span style="color:var(--teal)">sección</span>';
  }

  tip.innerHTML =
    '<span style="color:var(--txt3)">r =</span> <b style="color:var(--txt)">' + r_mm.toFixed(3) + ' mm</b><br>' +
    '<span style="color:var(--red)">τ =</span> <b style="color:var(--red)">' +
    (inVoid ? '—' : fmtSciPreview(tau_d) + ' ' + u.unitStress) + '</b>' +
    (matLabel ? '<br>' + matLabel : '');

  const tipW = 148, tipH = matLabel ? 58 : 44;
  let tx = (e.clientX - rect.left) + 14;
  let ty = (e.clientY - rect.top)  - tipH / 2;
  if (tx + tipW > rect.width - 4)  tx = (e.clientX - rect.left) - tipW - 10;
  if (ty < 2) ty = 2;
  if (ty + tipH > rect.height - 2) ty = rect.height - tipH - 2;
  tip.style.left    = tx + 'px';
  tip.style.top     = ty + 'px';
  tip.style.display = 'block';

  // Throttled redraw with marker via rAF
  _stpPendingR    = r_m;
  _stpPendingTau  = tau_SI;
  _stpPendingVoid = inVoid;

  if (!_stpRafPending) {
    _stpRafPending = true;
    requestAnimationFrame(() => {
      _stpRafPending = false;
      // Redraw base panel without triggering event re-attach
      if (stpDiagState) {
        try { _stpBaseRedraw(); } catch(ex) {}
        stpDrawMarker(_stpPendingR, _stpPendingTau, _stpPendingVoid);
      }
    });
  }
}

// Redraw base canvas without re-saving stpDiagState (avoids recursion)
function _stpBaseRedraw() {
  if (!stpDiagState) return;
  drawSectionPanel(stpDiagState.elemIdx);
}

function stpDrawMarker(r_m, tau_SI, inVoid) {
  if (!stpDiagState) return;
  const { dL, dR, dB, dT, dW, dH, ro } = stpDiagState;

  const cvs = document.getElementById('cvSection');
  if (!cvs) return;
  const ctx = cvs.getContext('2d');

  const tau_max = stpDiagState.tauMaxPlot || stpDiagState.tauFn(ro);
  if (tau_max < 1e-30) return;

  function px(r) { return dL + (ro > 0 ? (r / ro) * dW : 0); }
  function py(t) { return dB - (t / tau_max) * dH; }

  const xPx = px(r_m);
  const yPx = inVoid ? dB : py(tau_SI);

  ctx.save();

  // Vertical hairline
  ctx.strokeStyle = TH.rgba('txt',0.30);
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(xPx, dT); ctx.lineTo(xPx, dB); ctx.stroke();
  ctx.setLineDash([]);

  if (!inVoid) {
    // Horizontal hairline to y axis
    ctx.strokeStyle = TH.rgba('red',0.30);
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(dL, yPx); ctx.lineTo(xPx, yPx); ctx.stroke();
    ctx.setLineDash([]);

    // Marker dot
    ctx.beginPath();
    ctx.arc(xPx, yPx, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = TH.c('red');
    ctx.fill();
    ctx.strokeStyle = TH.c('txt');
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.restore();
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
function drawShaftDiagram() {
  const cvs = document.getElementById('cvShaft');
  if (!cvs) return;
  const W = (cvs.parentElement ? cvs.parentElement.clientWidth : 600) || 600;
  const H = 120;
  cvs.width = W; cvs.height = H;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const L   = iL() || 0.312;
  const PAD = 46;
  const sY  = Math.round(H * 0.62);  // shaft centerline Y — low enough for labels above
  const sH  = 20;
  const bX1 = PAD, bX2 = W - PAD;
  const bW  = bX2 - bX1;
  const toX = x => bX1 + (x / L) * bW;
  const pal = [TH.c('acc'),TH.c('blue'),TH.c('orange'),TH.c('teal'),TH.c('purple'),TH.c('red')];

  // ── Shaft body ──────────────────────────────────────────────
  if (!segs.length) {
    ctx.fillStyle = TH.rgba('txt',0.06);
    ctx.fillRect(bX1, sY - sH/2, bW, sH);
  } else {
    segs.forEach((s, i) => {
      const x1 = toX(s.xa), x2 = toX(s.xb);
      const col = pal[i % pal.length];
      ctx.fillStyle = col + '28';
      ctx.fillRect(x1, sY - sH/2, x2 - x1, sH);
      ctx.strokeStyle = col + '80';
      ctx.lineWidth = 1;
      ctx.strokeRect(x1, sY - sH/2, x2 - x1, sH);
    });
  }

  // centerline dashed
  ctx.save();
  ctx.strokeStyle = TH.rgba('txt',0.10);
  ctx.lineWidth = 0.8;
  ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(bX1, sY); ctx.lineTo(bX2, sY); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // ── BCs ──────────────────────────────────────────────────────
  // First letter = A (left): F=fixed, S=spring
  // Second letter = B (right): F=free, C=fixed, S=spring
  const bc = iBC();
  const leftFixed   = (bc === 'FF' || bc === 'FC' || bc === 'FS');
  const leftSpring  = (bc === 'SF' || bc === 'SC' || bc === 'SS');
  const rightFixed  = (bc === 'FF' || bc === 'SC');
  const rightFree   = (bc === 'FC' || bc === 'SF');
  const rightSpring = (bc === 'FS' || bc === 'SS');

  function drawFixed(x, side) {
    const w = 9, hh = sH + 14;
    const rx = side === 'left' ? x - w : x;
    ctx.fillStyle = TH.rgba('blue',0.16);
    ctx.fillRect(rx, sY - hh/2, w, hh);
    ctx.strokeStyle = TH.rgba('blue',0.80);
    ctx.lineWidth = 1.4;
    ctx.strokeRect(rx, sY - hh/2, w, hh);
    ctx.strokeStyle = TH.rgba('blue',0.30);
    ctx.lineWidth = 1;
    for (let yy = sY - hh/2 + 5; yy < sY + hh/2; yy += 5) {
      const ex = side === 'left' ? rx : rx + w;
      const dx = side === 'left' ? -5 : 5;
      ctx.beginPath(); ctx.moveTo(ex, yy); ctx.lineTo(ex + dx, yy + 4); ctx.stroke();
    }
  }

  function drawFreeEnd(x) {
    ctx.strokeStyle = TH.rgba('txt',0.22);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, sY - sH/2 - 3); ctx.lineTo(x, sY + sH/2 + 3); ctx.stroke();
  }

  function drawTorsionalSpring(x, side) {
    const nCoil = 4, amp = 6, step = 6;
    const dir   = side === 'left' ? -1 : 1;
    ctx.strokeStyle = TH.rgba('orange',0.90);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let cx = x;
    ctx.moveTo(cx, sY);
    cx += dir * 3; ctx.lineTo(cx, sY);
    for (let i = 0; i < nCoil * 2; i++) {
      cx += dir * step;
      ctx.lineTo(cx, sY + (i % 2 === 0 ? amp : -amp));
    }
    cx += dir * 3; ctx.lineTo(cx, sY);
    ctx.stroke();
    // Ground wall
    const gX = cx;
    const hw = 9;
    ctx.strokeStyle = TH.rgba('orange',0.90); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(gX, sY - hw); ctx.lineTo(gX, sY + hw); ctx.stroke();
    ctx.strokeStyle = TH.rgba('orange',0.30); ctx.lineWidth = 1;
    for (let yy = sY - hw; yy <= sY + hw; yy += 5) {
      ctx.beginPath(); ctx.moveTo(gX, yy); ctx.lineTo(gX + dir * 4, yy + 3); ctx.stroke();
    }
  }

  if (leftFixed)        drawFixed(bX1, 'left');
  else if (leftSpring)  drawTorsionalSpring(bX1, 'left');
  else                  drawFreeEnd(bX1);

  if (rightFixed)       drawFixed(bX2, 'right');
  else if (rightFree)   drawFreeEnd(bX2);
  else if (rightSpring) drawTorsionalSpring(bX2, 'right');

  // End labels A / B
  ctx.font = '9px Geist Mono,monospace';
  ctx.fillStyle = TH.rgba('txt',0.40);
  ctx.textAlign = 'center';
  ctx.fillText('A', bX1 - (leftFixed ? 18 : leftSpring ? 22 : 6), sY + 4);
  ctx.fillText('B', bX2 + (rightFixed ? 18 : rightSpring ? 22 : 6), sY + 4);

  // ── Loads ────────────────────────────────────────────────────
  const arcCol = TH.rgba('acc',0.90);
  const arcFnt = TH.rgba('acc',0.52);

  // Draws a torque ring that wraps around the shaft in 3D perspective.
  // Front half (right side of ellipse): solid.  Back half (left side): dashed.
  // Arrowhead at the rightmost point of the front face:
  //   positive (CCW from right) → arrowhead points UP ↑
  //   negative (CW from right)  → arrowhead points DOWN ↓
  function drawTorqueRing(cx, ry, positive, color) {
    const rx = Math.max(4, ry * 0.42);  // horizontal depth for perspective
    const AH = 5;
    const faint = color.replace(/[\d.]+\)$/, m => (parseFloat(m) * 0.32).toFixed(2) + ')');

    ctx.save();

    // Back half (left side, dashed)
    ctx.strokeStyle = faint;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.ellipse(cx, sY, rx, ry, 0, -Math.PI / 2, Math.PI / 2, true);  // top→bottom through left
    ctx.stroke();
    ctx.setLineDash([]);

    // Front half (right side, solid)
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (positive) {
      ctx.ellipse(cx, sY, rx, ry, 0, Math.PI / 2, -Math.PI / 2, true);  // bottom→top through right
    } else {
      ctx.ellipse(cx, sY, rx, ry, 0, -Math.PI / 2, Math.PI / 2, false); // top→bottom through right
    }
    ctx.stroke();

    // Arrowhead at rightmost point of front arc (cx+rx, sY): ↑ or ↓
    ctx.fillStyle = color;
    const tx = cx + rx, ty = sY;
    ctx.beginPath();
    if (positive) {
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - AH, ty + AH * 1.4);
      ctx.lineTo(tx + AH, ty + AH * 1.4);
    } else {
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - AH, ty - AH * 1.4);
      ctx.lineTo(tx + AH, ty - AH * 1.4);
    }
    ctx.closePath(); ctx.fill();

    ctx.restore();
  }

  loads.forEach(l => {
    if (l.tipo === 'pun') {
      const px  = toX(+l.x || 0);
      const val = +l.val || 0;
      const ry  = sH / 2 + 7;
      drawTorqueRing(px, ry, val >= 0, arcCol);
      ctx.font = '9px Geist Mono,monospace';
      ctx.fillStyle = arcCol;
      ctx.textAlign = 'center';
      ctx.fillText(fmtSciPreview(Math.abs(val)), px, sY - ry - 5);

    } else if (l.tipo === 'dis') {
      const x1  = toX(+l.xa || 0);
      const x2  = toX(+l.xb || L);
      const val = +l.val || 0;
      const ry  = sH / 2 + 5;
      const sp  = ry * 1.8 + 8;
      for (let px = x1 + sp / 2; px <= x2 - sp / 4; px += sp)
        drawTorqueRing(px, ry, val >= 0, arcFnt);
      // Envelope lines connecting ring tops and bottoms
      const lineTop = sY - ry, lineBot = sY + ry;
      ctx.strokeStyle = TH.rgba('acc',0.30);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x1, lineTop); ctx.lineTo(x2, lineTop); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1, lineBot); ctx.lineTo(x2, lineBot); ctx.stroke();
      ctx.font = '9px Geist Mono,monospace';
      ctx.fillStyle = arcCol;
      ctx.textAlign = 'center';
      ctx.fillText(fmtSciPreview(Math.abs(val)), (x1 + x2) / 2, lineTop - 5);

    } else if (l.tipo === 'tri') {
      const x1     = toX(+l.xa || 0);
      const x2     = toX(+l.xb || L);
      const va     = +l.va || 0, vb = +l.vb || 0;
      const maxAbs = Math.max(Math.abs(va), Math.abs(vb)) || 1;
      const domVal = Math.abs(va) >= Math.abs(vb) ? (va || vb) : (vb || va);
      const ryMax  = sH / 2 + 7;
      const nArr   = Math.max(3, Math.round((x2 - x1) / (ryMax * 1.6 + 6)));
      for (let i = 0; i <= nArr; i++) {
        const frac = i / nArr;
        const px   = x1 + (x2 - x1) * frac;
        const qv   = va * (1 - frac) + vb * frac;
        if (Math.abs(qv) < 1e-12 * maxAbs) continue;
        const ry = Math.max(4, ryMax * Math.abs(qv) / maxAbs);
        drawTorqueRing(px, ry, qv >= 0, arcFnt);
      }

    } else if (l.tipo === 'pol') {
      const x1     = toX(+l.xa || 0);
      const x2     = toX(+l.xb || L);
      const midX   = (+l.xa + (+l.xb || L)) / 2;
      const midVal = evalExpr(l.expr, midX, iL()) || 0;
      const ry     = sH / 2 + 5;
      const sp     = ry * 1.8 + 8;
      for (let px = x1 + sp / 2; px <= x2 - sp / 4; px += sp)
        drawTorqueRing(px, ry, midVal >= 0, arcFnt);
      const lineTop = sY - ry;
      ctx.strokeStyle = TH.rgba('acc',0.30);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x1, lineTop); ctx.lineTo(x2, lineTop); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1, sY + ry); ctx.lineTo(x2, sY + ry); ctx.stroke();
      ctx.font = '9px Geist Mono,monospace';
      ctx.fillStyle = arcCol;
      ctx.textAlign = 'center';
      ctx.fillText(l.expr || 't(x)', (x1 + x2) / 2, lineTop - 5);
    }
  });

  // ── x-axis ticks ─────────────────────────────────────────────
  ctx.font = '8px Geist Mono,monospace';
  ctx.fillStyle = TH.rgba('txt',0.22);
  ctx.strokeStyle = TH.rgba('txt',0.08);
  ctx.lineWidth = 0.5;
  const nTicks = Math.min(6, Math.floor(bW / 60));
  for (let i = 0; i <= nTicks; i++) {
    const frac = i / nTicks;
    const px   = bX1 + frac * bW;
    ctx.textAlign = 'center';
    ctx.fillText((frac * L).toFixed(3) + 'm', px, sY + sH/2 + 14);
    ctx.beginPath(); ctx.moveTo(px, sY + sH/2); ctx.lineTo(px, sY + sH/2 + 4); ctx.stroke();
  }
  tDiscShaftOverlay(ctx, toX, sY, sH);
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

function tDiscFmt(v) {
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 1e5 || a < 1e-4) {
    const [m, ex] = v.toExponential(3).split('e');
    return m + '·10' + String(+ex).split('').map(c => c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('');
  }
  if (a >= 1000) return v.toFixed(1);
  if (a >= 100) return v.toFixed(2);
  if (a >= 1) return v.toFixed(3);
  return v.toPrecision(4);
}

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
  // elementos (cilindro de Ø equivalente en tramos de sección variable maciza)
  let hayEq = false;
  for (let e = 0; e < nEl; e++) {
    const g = segOf[e];
    let Ra = R(g.Di), Rb = R(g.Dj);
    const tipo = tGetSecType(g.s);
    if (tipo === 'variable') {
      const Gsi = u2si_G(g.s.G);
      const deq = Math.pow(32 * GJe[e] / (Math.PI * Gsi), 0.25);
      Ra = Rb = R(deq); hayEq = true;
    }
    const xa = sx(xN[e]), xb = sx(xN[e + 1]);
    const d = `M${xa.toFixed(1)},${(yb - Ra).toFixed(1)} L${xb.toFixed(1)},${(yb - Rb).toFixed(1)} L${xb.toFixed(1)},${(yb + Rb).toFixed(1)} L${xa.toFixed(1)},${(yb + Ra).toFixed(1)} Z`;
    o.push(`<path d="${d}" fill="${e % 2 ? TH.c('beamfill2') : TH.c('beamfill')}" stroke="${e === sel ? TH.c('acc') : TH.c('beam')}" stroke-width="${e === sel ? 2 : 1}" style="cursor:pointer" onclick="tDiscSelect(${e})"><title>Elemento ${e + 1} · nodos ${e + 1}–${e + 2}</title></path>`);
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
  const mm = d => (d * 1000).toFixed(d * 1000 < 10 ? 2 : 1).replace(/\.0$/, '');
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
    ${row('x', `${xN[e].toFixed(4)} → ${xN[e + 1].toFixed(4)} m`)}
    ${row('Longitud l<sub>e</sub>', `${le.toFixed(4)} m`)}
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
    r.map((v, k) => `<td>${k < 2 ? v : k < 5 ? v.toFixed(4) : tDiscFmt(v)}</td>`).join('') + '</tr>').join('');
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
function tDiscShaftOverlay(ctx, toX, sY, sH) {
  if (!tDiscOn || !lastSolveData || tDiscSigNow() !== tDiscSig) return;
  const { xN, nEl } = lastSolveData;
  const forced = tDiscForced(xN);
  const dxMin = Math.min(...Array.from({ length: nEl }, (_, e) => toX(xN[e + 1]) - toX(xN[e])));
  ctx.save();
  for (let i = 0; i <= nEl; i++) {
    const f = forced.has(i);
    if (!f && dxMin < 3) continue;
    const X = toX(xN[i]);
    ctx.strokeStyle = f ? TH.rgba('acc',0.85) : TH.rgba('txt',0.30);
    ctx.lineWidth = f ? 1.2 : 0.7;
    ctx.setLineDash(f ? [] : [2, 2]);
    ctx.beginPath(); ctx.moveTo(X, sY - sH / 2 - 5); ctx.lineTo(X, sY + sH / 2 + 5); ctx.stroke();
  }
  ctx.setLineDash([]);
  if (tDiscSel !== null && tDiscSel < nEl) {
    const xa = toX(xN[tDiscSel]), xb = toX(xN[tDiscSel + 1]);
    ctx.fillStyle = TH.rgba('acc',0.14);
    ctx.fillRect(xa, sY - sH / 2 - 3, xb - xa, sH + 6);
    ctx.strokeStyle = TH.c('acc'); ctx.lineWidth = 1.6;
    ctx.strokeRect(xa, sY - sH / 2 - 3, xb - xa, sH + 6);
  }
  ctx.restore();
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
      const a = id === 'cT' ? si2u_moment(c.TL[e]) : si2u_stress(c.tauL[e]);
      const b = id === 'cT' ? si2u_moment(c.TR[e]) : si2u_stress(c.tauR[e]);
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
    const cells = [r.n, r.nEl, (r.phiMax * 1000).toPrecision(6), last ? 'ref.' : _tPct(_tRel(r.phiMax, ref.phiMax)),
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
    version: '3.6',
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
      tApplyProjectData(data);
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
    title: 'MM1 Libre v3.6 — Torsión FEM',
    subtitle: `L = ${L.toFixed(4)} m  ·  ${segs.length} segmento(s)  ·  ${loads.length} carga(s)  ·  BC: ${iBC()}`,
    accent: TH.c('acc'),
    diagramId: 'cvShaft', diagramH: 120,
    chartIds: ['cQ','cT','cPhi','cTau','cGJ'], charts,
    metrics: { rowId: 'mrow', itemSel: '.met', lblSel: '.ml', valSel: '.mv', spacing: 160 },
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
