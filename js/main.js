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
  // detail from exceptions raised inside CDN scripts (e.g. Chart.js), so they
  // carry nothing actionable and shouldn't alarm the user.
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
  if (mod === 'flexion') {
    setTimeout(() => { fDrawSegBar(); drawBeamDiagram(); }, 60);
  } else if (mod === 'torsion') {
    setTimeout(() => { drawSegBar('cvSeg'); drawShaftDiagram(); }, 60);
  } else if (mod === 'axial') {
    setTimeout(() => aOnResize(), 60);
  }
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
const _unitHint = document.getElementById('unitHint');
if (_unitHint) _unitHint.textContent = currentUnits.hintText;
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

// ── SHARE-LINK LOADING ────────────────────────────────────────
// A #?state= hash in the URL takes precedence over the autosaved session and
// switches to the matching module.
function loadFromHash() {
  const f = decodeShareHash('fstate'); if (f) { fApplyProjectData(f); switchModule('flexion'); return; }
  const t = decodeShareHash('tstate'); if (t) { tApplyProjectData(t); switchModule('torsion'); return; }
  const a = decodeShareHash('astate'); if (a) { aApplyProjectData(a); switchModule('axial');  return; }
}
loadFromHash();

window.addEventListener('beforeunload', saveAllAutosave);
// visibilitychange→hidden is more reliable than beforeunload on mobile.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveAllAutosave();
});

function openManual(){
  document.getElementById('manualOverlay').classList.add('open');
  document.getElementById('manualDrawer').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeManual(){
  document.getElementById('manualOverlay').classList.remove('open');
  document.getElementById('manualDrawer').classList.remove('open');
  document.body.style.overflow = '';
}
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeManual(); });

function mnav(el){
  document.querySelectorAll('.manual-nav-item').forEach(a => a.classList.remove('on'));
  el.classList.add('on');
  const target = document.querySelector(el.getAttribute('href'));
  if(target){
    document.getElementById('manualContent').scrollTo({top: target.offsetTop - 16, behavior:'smooth'});
  }
}

// Update nav highlight on scroll inside drawer
document.addEventListener('DOMContentLoaded', () => {
  const mc = document.getElementById('manualContent');
  if(!mc) return;
  mc.addEventListener('scroll', () => {
    const sections = mc.querySelectorAll('h2[id]');
    let current = null;
    sections.forEach(s => {
      if(s.offsetTop - mc.scrollTop <= 60) current = s.id;
    });
    if(current){
      document.querySelectorAll('.manual-nav-item').forEach(a => {
        a.classList.toggle('on', a.getAttribute('href') === '#' + current);
      });
    }
  });
});

