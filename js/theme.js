// ══════════════════════════════════════════════════════════════
// theme.js — Modo noche / día y colores del tema
// Contenido:
//   · TH.c(nombre)          → color '#RRGGBB' del tema actual (lee --nombre)
//   · TH.rgba(nombre, a)    → 'rgba(R,G,B,a)' (lee --nombre-rgb)
//   · TH.mode / TH.setMode  → 'noche' | 'dia'; se recuerda entre visitas
//   · evento 'mm1-theme'    → main.js redibuja lo que está en pantalla
// Los colores viven en css/style.css (:root y :root[data-theme="dia"]).
// Canvas y Chart.js no entienden var(--x): por eso el JS pide el valor acá.
// Este archivo se carga antes que los demás módulos.
// ══════════════════════════════════════════════════════════════
const TH = (() => {
  const KEY = 'mm1_theme';
  let cache = null;
  const css = () => getComputedStyle(document.documentElement);
  function get(name) {
    if (!cache) cache = Object.create(null);
    if (!(name in cache)) cache[name] = css().getPropertyValue('--' + name).trim();
    return cache[name];
  }
  function stored() {
    try { const v = localStorage.getItem(KEY); return v === 'dia' || v === 'noche' ? v : null; } catch (e) { return null; }
  }
  function apply(mode) {
    document.documentElement.dataset.theme = mode;
    cache = null;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', get('bg') || (mode === 'dia' ? '#F6F3EC' : '#121517'));
    const btn = document.getElementById('themeBtn');
    if (btn) {
      btn.setAttribute('aria-pressed', mode === 'dia' ? 'true' : 'false');
      btn.title = mode === 'dia' ? 'Pasar a modo noche' : 'Pasar a modo día';
      btn.setAttribute('aria-label', btn.title);
      const lbl = btn.querySelector('.btn-theme-lbl');
      if (lbl) lbl.textContent = mode === 'dia' ? 'Día' : 'Noche';
    }
  }
  // Se aplica de inmediato (antes del primer dibujo) para que no parpadee.
  apply(stored() || 'noche');
  return {
    c(name) { return get(name) || '#888888'; },
    rgba(name, a) { const v = get(name + '-rgb'); return 'rgba(' + (v || '136,136,136') + ',' + a + ')'; },
    get mode() { return document.documentElement.dataset.theme === 'dia' ? 'dia' : 'noche'; },
    setMode(mode) {
      if (mode !== 'dia' && mode !== 'noche') return;
      try { localStorage.setItem(KEY, mode); } catch (e) {}
      apply(mode);
      window.dispatchEvent(new CustomEvent('mm1-theme', { detail: { mode } }));
    },
    toggle() { this.setMode(this.mode === 'dia' ? 'noche' : 'dia'); },
    // Cambia la paleta sin guardarla (para imprimir siempre con la de día)
    usePalette(mode) { document.documentElement.dataset.theme = mode; cache = null; },
    refreshButton() { apply(this.mode); },
  };
})();
