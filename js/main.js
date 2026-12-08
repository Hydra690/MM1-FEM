// ══════════════════════════════════════════════════════════════
// main.js — Inicialización y control de módulos
// Contenido:
//   · Global error handler (banner para excepciones inesperadas)
//   · switchModule: alterna entre Torsión, Flexión y Axial
//   · Init: inicializa los módulos al cargar la página
//   · Manual drawer: openManual, closeManual, mnav
// ══════════════════════════════════════════════════════════════
// ── GLOBAL ERROR HANDLER ──────────────────────────────────────
// Surfaces unexpected runtime errors that would otherwise die silently in the
// console, leaving the UI looking frozen with no feedback to the user.
function showGlobalError(msg) {
  let box = document.getElementById('globalErrBanner');
  if (!box) {
    box = document.createElement('div');
    box.id = 'globalErrBanner';
    box.className = 'global-err-banner';
    box.addEventListener('click', () => { box.style.display = 'none'; });
    document.body.appendChild(box);
  }
  box.textContent = '⚠ Error inesperado: ' + msg + '   (clic para cerrar)';
  box.style.display = 'block';
}
window.addEventListener('error', e => {
  const msg = (e && e.message) || '';
  // Ignore opaque cross-origin "Script error." events: the browser strips all
  // detail from exceptions raised in scripts from another origin (extensions,
  // a cached copy), so they carry nothing actionable.
  if (!msg || /^script error\.?$/i.test(msg)) return;
  showGlobalError(msg);
});
window.addEventListener('unhandledrejection', e => {
  const r = e && e.reason;
  showGlobalError((r && r.message) ? r.message : String(r || 'promesa rechazada'));
});
// ── MODULE SWITCHER ───────────────────────────────────────────
let currentModule = 'torsion';

function switchModule(mod) {
  currentModule = mod;
  document.getElementById('moduleTorsion').style.display = mod === 'torsion' ? '' : 'none';
  document.getElementById('moduleFlexion').style.display = mod === 'flexion'  ? '' : 'none';
  document.getElementById('moduleAxial').style.display   = mod === 'axial'    ? '' : 'none';
  document.getElementById('modBtnTorsion').className = 'mod-btn' + (mod === 'torsion' ? ' active' : '');
  document.getElementById('modBtnFlexion').className = 'mod-btn' + (mod === 'flexion' ? ' active-blue' : '');
  document.getElementById('modBtnAxial').className   = 'mod-btn' + (mod === 'axial'   ? ' active-teal' : '');
  if (_themeStale[mod]) {               // el modo cambió mientras este módulo estaba oculto
    _themeStale[mod] = false;
    setTimeout(() => redrawModule(mod), 60);
  } else if (mod === 'flexion') {
    setTimeout(() => { fDrawSegBar(); drawBeamDiagram(); }, 60);
  } else if (mod === 'torsion') {
    setTimeout(() => { drawSegBar('cvSeg'); drawShaftDiagram(); }, 60);
  } else if (mod === 'axial') {
    setTimeout(() => aOnResize(), 60);
  }
}

// ── TEMA (noche / día) ────────────────────────────────────────
// Los colores de canvas y gráficos se leen al dibujar (TH.c / TH.rgba),
// así que al cambiar de modo se vuelve a dibujar el módulo visible; los
// ocultos quedan marcados y se redibujan al abrirlos. Los resultados se
// vuelven a dibujar calculando otra vez con los MISMOS datos del último
// cálculo: si el alumno cambió algo sin tocar Calcular, se calcula con lo
// anterior (guardado en t/f/aSolvedSnap) y después se le devuelven sus datos,
// así cambiar de tema nunca cambia un resultado.
const _themeStale = { torsion: false, flexion: false, axial: false };
function _redrawSolved(cur, solved, apply, run) {
  if (!solved || cur === solved) { run(); return; }
  apply(solved); run(); apply(cur);
}
function _tApplyNow(snap) {   // como tApplyProjectData, pero con los K ya puestos (no espera el setTimeout)
  const d = JSON.parse(snap); tApplyProjectData(d);
  ['kA', 'kB'].forEach(k => { const el = document.getElementById(k === 'kA' ? 'iKA' : 'iKB'); if (el && d[k]) el.value = d[k]; });
}
function redrawModule(mod) {
  try {
    if (mod === 'torsion') {
      drawSegBar('cvSeg'); drawShaftDiagram();
      if (lastSolveData) _redrawSolved(JSON.stringify(tGetProjectData()), tSolvedSnap, _tApplyNow, solve);
      else drawSectionPanelEmpty();
    } else if (mod === 'flexion') {
      fDrawSegBar(); drawBeamDiagram();
      if (fLastSolveData) _redrawSolved(fSnapState(), fSolvedSnap, fApplySnap, () => { _fSecCache = null; fSolve(); _fSecCache = null; });
    } else if (mod === 'axial') {
      aOnResize();
      if (aCurSub === 'ejes' ? eLastSolveData : bLastSolveData)
        _redrawSolved(JSON.stringify(aGetProjectData()), aSolvedSnap[aCurSub], s => aApplyProjectData(JSON.parse(s), true), aSolve);
    }
  } catch (e) { console.error(e); }
}
window.addEventListener('mm1-theme', () => {
  for (const m in _themeStale) _themeStale[m] = (m !== currentModule);
  redrawModule(currentModule);
});
TH.refreshButton();
// Al imprimir (Imprimir / PDF) los diagramas se dibujan con la paleta de día,
// que es la que se lee sobre papel blanco; después se vuelve a la elegida.
let _printPrevMode = null;
window.addEventListener('beforeprint', () => {
  if (TH.mode === 'dia') return;
  _printPrevMode = TH.mode; TH.usePalette('dia'); redrawModule(currentModule);
});
window.addEventListener('afterprint', () => {
  if (!_printPrevMode) return;
  TH.usePalette(_printPrevMode); _printPrevMode = null; redrawModule(currentModule);
});
// Los canvas dibujan texto con Geist Mono: al terminar de cargar la letra se
// repinta el módulo visible para no dejar texto con la letra de reemplazo.
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => { for (const m in _themeStale) _themeStale[m] = (m !== currentModule); redrawModule(currentModule); });
}

fInit();
aInit();

// ── TORSION INIT ─────────────────────────────────────────────
tBuildUnits();  // populate currentUnits from independent selectors before anything else
tRenderUnitPanel();
addSeg();
addLoad('pol');
renderBCFields();
updateChartUnitLabels();
setTimeout(initSciBadges, 0);
setTimeout(drawSectionPanelEmpty, 0);

// ── AUTOSAVE / RESTORE ────────────────────────────────────────
// Restore each module's last session (if any), replacing the default example.
// Runs after all module inits so it overrides the seeded defaults.
function restoreAutosaved() {
  const t = lsLoad('torsion'); if (t) { try { tApplyProjectData(t); } catch (e) {} }
  const f = lsLoad('flexion'); if (f) { try { fApplyProjectData(f); } catch (e) {} }
  const a = lsLoad('axial');   if (a) { try { aApplyProjectData(a); } catch (e) {} }
}
function saveAllAutosave() {
  try { lsSave('torsion', tGetProjectData()); } catch (e) {}
  try { lsSave('flexion', fGetProjectData()); } catch (e) {}
  try { lsSave('axial',   aGetProjectData()); } catch (e) {}
}
restoreAutosaved();
// Deshacer arranca vacío en los tres módulos (antes Torsión y Axial traían los pasos del ejemplo
// inicial y Flexión, el del autoguardado: Deshacer volvía al ejemplo por defecto)
try { _tUndo.clear(); _aUndo.clear(); fClearUndo(); } catch (e) {}

// ── SHARE-LINK LOADING ────────────────────────────────────────
// A #tz= / #fz= / #az= hash (compressed project, see shared.js) takes
// precedence over the autosaved session and switches to the matching module.
// The same link is printed as a QR on the exported A4 sheet.
async function loadFromHash() {
  let sh;
  try { sh = await readShareHash(); }
  catch (e) {
    const mod = e.shareModule || 'torsion';
    switchModule(mod);
    ({ torsion: showErr, flexion: fShowErr, axial: aShowErr })[mod](
      'El enlace compartido está dañado o incompleto y no se pudo abrir (se mantiene el último cálculo guardado).');
    return;
  }
  if (!sh) return;
  const mErr = moduleMismatch(sh.data, sh.module);   // p. ej. #tz= con un proyecto de Flexión
  if (mErr) { switchModule(sh.module); ({ torsion: showErr, flexion: fShowErr, axial: aShowErr })[sh.module]('Enlace compartido: ' + mErr); return; }
  // Si ya trabajaste en ese módulo (hay un modelo guardado) y el enlace trae otro modelo,
  // se pregunta antes de reemplazarlo. Si se abre, el modelo anterior queda en Deshacer.
  const getData = { torsion: tGetProjectData, flexion: fGetProjectData, axial: aGetProjectData }[sh.module];
  const core = d => { const o = sanitizeProject(d) || {}; const c = {}; ['mats', 'segs', 'loads', 'supports', 'ejes', 'barras', 'bc', 'units'].forEach(k => { if (k in o) c[k] = o[k]; }); return JSON.stringify(c); };
  let ownModel = false;
  try { ownModel = !!lsLoad(sh.module) && core(getData()) !== core(sh.data); } catch (e) {}
  if (ownModel && !(await askOpenShared(sh.module))) {
    history.replaceState(null, '', location.pathname + location.search);   // queda tu modelo; recargar no vuelve a preguntar
    switchModule(sh.module);
    return;
  }
  const push = { torsion: tPushUndo, flexion: null, axial: aPushUndo }[sh.module];   // fApplyProjectData ya guarda el paso de Deshacer
  if (push) { try { push(); } catch (e) {} }
  const apply = { torsion: tApplyProjectData, flexion: fApplyProjectData, axial: aApplyProjectData }[sh.module];
  apply(sh.data);
  switchModule(sh.module);
  // Opening a shared link (or the QR of a sheet) shows the results directly.
  // Delay: tApplyProjectData restores spring fields in a setTimeout(0).
  const run = { torsion: solve, flexion: fSolveUI, axial: aSolve }[sh.module];
  setTimeout(() => { try { run(); } catch (e) {} }, 50);
}
// Diálogo propio (no confirm()): se ve igual en todos los navegadores y en el celular.
function askOpenShared(module) {
  return new Promise(resolve => {
    const name = MODULE_NAMES[module] || module;
    const ov = document.createElement('div');
    ov.className = 'share-ask';
    ov.innerHTML = `<div class="share-ask-box" role="dialog" aria-modal="true" aria-labelledby="shareAskT">
        <div class="share-ask-t" id="shareAskT">Abrir el proyecto compartido</div>
        <p>Este enlace trae un proyecto de <b>${name}</b>. Si lo abrís, reemplaza el modelo que tenías en ${name}.
           Podés volver al tuyo con <b>Deshacer</b>.</p>
        <div class="share-ask-b">
          <button class="btn btn-g" data-r="0">Mantener el mío</button>
          <button class="btn btn-a" data-r="1">Abrir el enlace</button>
        </div></div>`;
    const done = r => { document.removeEventListener('keydown', onKey, true); ov.remove(); resolve(r); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    ov.addEventListener('click', e => { const b = e.target.closest('button[data-r]'); if (b) done(b.dataset.r === '1'); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov);
    ov.querySelector('button[data-r="1"]').focus();
  });
}
loadFromHash();
window.addEventListener('hashchange', loadFromHash);

window.addEventListener('beforeunload', saveAllAutosave);
// visibilitychange→hidden is more reliable than beforeunload on mobile.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveAllAutosave();
});

// Al abrir, el manual va a la sección del módulo en pantalla
const MANUAL_SEC = { torsion: 'ms-t1', flexion: 'ms-f1', axial: 'ms-a1' };
function openManual(){
  document.getElementById('manualOverlay').classList.add('open');
  document.getElementById('manualDrawer').classList.add('open');
  document.body.style.overflow = 'hidden';
  let id = MANUAL_SEC[currentModule] || 'ms0';
  if (currentModule === 'axial' && typeof aCurSub !== 'undefined' && aCurSub === 'barras') id = 'ms-a2';
  const a = document.querySelector(`.manual-nav-item[href="#${id}"]`);
  if (a) mnav(a, true);
  const c = document.querySelector('#manualDrawer .manual-drawer-close');
  if (c) c.focus({ preventScroll: true });
}
function closeManual(){
  const d = document.getElementById('manualDrawer');
  if (!d.classList.contains('open')) return;
  document.getElementById('manualOverlay').classList.remove('open');
  d.classList.remove('open');
  document.body.style.overflow = '';
}
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeManual(); });

function mnav(el, instant){
  document.querySelectorAll('.manual-nav-item').forEach(a => a.classList.remove('on'));
  el.classList.add('on');
  mnavReveal(el);
  const target = document.querySelector(el.getAttribute('href'));
  if(target){
    const mc = document.getElementById('manualContent');
    mc.scrollTo({top: target.offsetTop - mc.offsetTop - 16, behavior: instant ? 'auto' : 'smooth'});
  }
  return false;   // no cambia el # de la dirección (lo usan los enlaces compartidos)
}

// En el celular el índice es una tira horizontal: que el ítem activo quede a la vista
function mnavReveal(el){
  const nav = document.getElementById('manualNav');
  if (!nav || nav.scrollWidth <= nav.clientWidth + 1) return;
  const l = el.offsetLeft - nav.offsetLeft, r = l + el.offsetWidth;
  if (l < nav.scrollLeft + 8) nav.scrollLeft = Math.max(0, l - 24);
  else if (r > nav.scrollLeft + nav.clientWidth - 8) nav.scrollLeft = r - nav.clientWidth + 24;
}

// Update nav highlight on scroll inside drawer
document.addEventListener('DOMContentLoaded', () => { try { DGChart.addZoomButtons(); } catch (e) {} });
document.addEventListener('DOMContentLoaded', () => {
  const mc = document.getElementById('manualContent');
  if(!mc) return;
  mc.addEventListener('scroll', () => {
    const sections = mc.querySelectorAll('h2[id]');
    let current = null;
    sections.forEach(s => {
      if(s.offsetTop - mc.offsetTop - mc.scrollTop <= 40) current = s.id;
    });
    if(current){
      document.querySelectorAll('.manual-nav-item').forEach(a => {
        const on = a.getAttribute('href') === '#' + current;
        if (on && !a.classList.contains('on')) mnavReveal(a);
        a.classList.toggle('on', on);
      });
    }
  });
});


// ── ACCIONES DEL ENCABEZADO (abrir / guardar / compartir / exportar) ──
// Van al módulo que está a la vista: t… (Torsión), f… (Flexión), a… (Axial).
const MOD_PREFIX = { torsion: 't', flexion: 'f', axial: 'a' };
function hdrAction(act) {
  const p = MOD_PREFIX[currentModule] || 't';
  hdrToggleExport(false);
  if (act === 'open') { const inp = document.getElementById(p + 'LoadInput'); if (inp) inp.click(); }
  else if (act === 'save')  window[p + 'SaveProject']();
  else if (act === 'share') window[p + 'ShareLink']();
  else if (act === 'lamina') LAM.open();
  else if (act === 'png')   window[p + 'ExportPNG']();
  else if (act === 'csv')   window[p + 'ExportCSV']();
  else if (act === 'print') window.print();
}
function hdrToggleExport(force) {
  const m = document.getElementById('hdrExpMenu'), b = document.getElementById('hdrExpBtn');
  if (!m || !b) return;
  const open = force === undefined ? m.hidden : !!force;
  m.hidden = !open; b.setAttribute('aria-expanded', String(open));
  if (open) { const f = m.querySelector('button'); if (f) f.focus(); }
}
document.addEventListener('click', e => { if (!e.target.closest('.hdr-exp')) hdrToggleExport(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const m = document.getElementById('hdrExpMenu'); if (m && !m.hidden) { hdrToggleExport(false); document.getElementById('hdrExpBtn').focus(); } } });

// ── CELULAR (≤ 860 px): pestañas Datos / Resultados y barra inferior ──
// Módulos con la clase has-mob: <p>MobTabD / <p>MobTabR, <p>MobBar, <p>MobMax
// (p = t Torsión, f Flexión). Al calcular se pasa a Resultados; desde Datos la barra
// inferior muestra el máximo principal y vuelve a los resultados.
const MOB_MOD = { t: 'moduleTorsion', f: 'moduleFlexion', a: 'moduleAxial' };
function isMobileW() { return window.matchMedia('(max-width: 860px)').matches; }
function mobHasData(p) { return p === 't' ? !!lastSolveData : p === 'f' ? !!fLastSolveData : p === 'a' ? !!(aCurSub === 'ejes' ? eLastSolveData : bLastSolveData) : false; }
// Torsión, Flexión y Axial · Ejes tienen una tercera pestaña, Malla (solo con Discretización prendida): muestra la tarjeta de la
// malla (esquema de elementos, elemento elegido, tabla y convergencia), que sale de Resultados.
function mobTab(p, t) {
  const m = document.getElementById(MOB_MOD[p]);
  if (!m) return;
  const malla = t === 'malla', res = t === 'res' || malla;
  m.classList.toggle('mob-res', res);
  m.classList.toggle('mob-malla', malla);
  const d = document.getElementById(p + 'MobTabD'), r = document.getElementById(p + 'MobTabR'), mm = document.getElementById(p + 'MobTabM');
  if (d) { d.setAttribute('aria-selected', String(!res)); d.tabIndex = res ? -1 : 0; }
  if (r) { r.setAttribute('aria-selected', String(res && !malla)); r.tabIndex = res && !malla ? 0 : -1; }
  if (mm) { mm.setAttribute('aria-selected', String(malla)); mm.tabIndex = malla ? 0 : -1; }
  updateMobBar(p);
  if (isMobileW()) {
    const top = m.getBoundingClientRect().top + window.scrollY - 4;
    if (window.scrollY > top) window.scrollTo(0, top);
    if (res && mobHasData(p)) requestAnimationFrame(() => {
      if (p === 't') { if (malla) { tDiscDrawMesh(); tConvDraw(); } else drawShaftDiagram(); }
      else if (malla) { const M = MALLA[p === 'a' ? 'e' : p]; if (M) { M.drawMesh(); M.convDraw(); } }
      else if (p === 'f') drawBeamDiagram(); else if (p === 'a') aOnResize();
    });
  }
}
function updateMobBar(p) {
  const bar = document.getElementById(p + 'MobBar'), m = document.getElementById(MOB_MOD[p]);
  if (!bar || !m) return;
  bar.hidden = !(mobHasData(p) && !m.classList.contains('mob-res'));
}
