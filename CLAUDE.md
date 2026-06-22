# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the Project

No build step, no bundler, no Node dependencies. Open `index.html` directly in a browser:

```
# Windows — any of these work:
start index.html
# Or just double-click index.html in Explorer
```

To syntax-check a JS file without running it:
```
node --check js/shared.js
node --check js/torsion.js
node --check js/flexion-model.js
node --check js/flexion-solve.js
node --check js/flexion-view.js
node --check js/axial.js
node --check js/main.js
```

Note: the app now references the manual screenshots from `assets/*.jpg` (previously inlined as base64 data-URIs in `index.html`). Because of this, opening `index.html` via `file://` may block the images in some browsers — serve over HTTP (e.g. `python -m http.server`) if they don't show. The FEM modules themselves work fine either way.

## Architecture

Single-page app, three switchable modules (Torsión / Flexión / Axial), loaded via plain `<script>` tags in `index.html`. Script load order matters: `shared.js` → `torsion.js` → `flexion-model.js` → `flexion-solve.js` → `flexion-view.js` → `axial.js` → `main.js`.

```
index.html         Layout for all three modules, all DOM. ~900 lines.
css/style.css      All styling (~1450 lines). CSS variables: --bg, --acc, --brd, --txt, --mono.
assets/            Manual screenshots (manual-1..5-*.jpg), lazy-loaded.
js/shared.js       Cross-module utilities: parseSci, evalExpr, luSolve, bandedSolve, unit factors,
                   sciField, downloadText/toCSV, lsSave/Load, share-link, createUndoManager, exportResultsPNG.
js/torsion.js      Torsion FEM module. Global state: segs[], loads[], charts{}, lastSolveData.
js/flexion-model.js Flexion state/undo/units/supports/segments/sections/loads. State: fSegs[], fLoads[], fSupports[].
js/flexion-solve.js Flexion FEM solver: fElemK, fSolveUI, fSolve.
js/flexion-view.js  Flexion charts, canvas diagrams, section viewer, fInit, save/load/share/export.
js/axial.js        Axial FEM module — two sub-modules (Ejes 1D, Barras 2D truss). State prefixed e*/b*.
js/main.js         Module switching, init, global error banner, autosave + share-link loading, manual drawer.
```

The flexion module is split across three files that share one global scope (no ES modules), so the
`<script>` order above is load-bearing: model → solve → view.

### Module Pattern

Each module is self-contained with its own state, DOM rendering, and solver. Modules share nothing except utilities from `shared.js`. Torsion uses unprefixed names (`segs`, `loads`, `solve`); Flexion uses `f` prefix (`fSegs`, `fLoads`, `fSolve`); Axial uses `a` prefix for shared bits and `e`/`b` for its two sub-modules (`eSegs`/`eSolve` for Ejes, `bNodes`/`bSolve` for Barras).

### Unit System (Critical Invariant)

**All internal state is always in SI (N, m, Pa, rad).** Conversions happen only at input (user → SI) and output (SI → display). Never store user-unit values in state.

- Torsion units: three independent selectors (torque, G modulus, stress). `tBuildUnits()` assembles `currentUnits` from `_tTorqueCfg`, `_tGCfg`, `_tStressCfg`.
- Flexion units: seven independent `fUnit*` variables. Each has its own `fXxxToSI` / `fXxxFromSI` pair.
- Axial units: five independent selectors (`aUnitForce`, `aUnitLen`, `aUnitDim`, `aUnitE`, `aUnitStress`) backed by lookup tables `_aForce`/`_aLen`/`_aDim`/`_aE`/`_aStress` and helpers `aFtoSI`/`aFfromSI`, etc.
- `currentUnits` is shared state (torsion writes it; flexion and axial each have their own separate variables).
- **Maintenance note:** unit-conversion logic is currently duplicated across all four files (`shared.js` `UNIT_SYSTEMS`, torsion `_t*Cfg`, flexion `fUnit*`, axial `_a*`). A future cleanup could consolidate these.

Conversion helpers in `shared.js`: `u2si_moment(v)`, `si2u_stress(v)`, etc.

### FEM Solver

**Torsion** (`torsion.js → solve()`): 1 DOF/node (angle φ). Element stiffness `ke = GJ/le × [1,-1;-1,1]`. Supports variable cross-section (tapered) and composite (bimaterial) shafts. `getGJ(x, L)` interpolates diameter linearly along a segment.

**Flexion** (`flexion-solve.js → fSolve()`): 2 DOF/node (deflection v, rotation θ). Euler-Bernoulli element. `fElemK(EI, le)` returns the 4×4 Hermitian stiffness matrix. Distributed loads use 5-point Gauss quadrature with Hermite shape functions. Thermal loads become equivalent fictitious moments: `M_T = EI·α·ΔT/h` per element. After solve, moment is `M_FEM - EI·κ_T` to remove the fictitious part.

For singular systems (pivot < 1e-15), `luSolve` returns `null` → displayed as "estructura inestable". Flexion also has a banded solver (`bandedSolve` in `shared.js`, O(n·bw²)) used by the main beam solve.

**Flexion axial sub-solver** (`fAxialSolve` inside `flexion-solve.js`): activated when any load has `tipo='axial'` or any support has `restrictU=true`. Runs as a separate FEM bar system in parallel with the bending solve. Results feed into `σ = N/A ± M·c/I`. This is distinct from the standalone Axial module below.

**Axial module** (`axial.js`) — two independent sub-modules switched via `switchAxialSub('ejes'|'barras')`:

- **Ejes** (`eSolve()`): 1D stepped bar, 1 DOF/node. Element stiffness `k = EA/le`. Supports variable (tapered) and composite sections, point/distributed/triangular/thermal loads, and **contact with gaps** (`eGaps[]`, `eGapA`/`eGapB`). Contact is solved in two phases: phase 1 with gaps open, then for any DOF that closes its gap, a master-slave constraint (or prescribed end displacement) is imposed and the system is re-solved. Thermal axial force is removed post-solve (`N = N_raw - N_thermal`).
- **Barras** (`bSolve()`): 2D plane truss, 2 DOF/node. Standard `EA/L · [c²,cs;...]` element rotated by direction cosines. Supports `pin`/`rollerH`/`rollerV` and lack-of-fit prestrain (`bar.delta`). Reduced free-DOF system solved with dense `luSolve`; reactions recovered as `K·u − F`.

Project save/load for the axial module is `aSaveProject()` / `aLoadProject(file)` (JSON, both sub-modules).

### Section Properties

`fSecProps(s)` dispatches by `s.secType`: `rect`, `circ`, `Isym`, `Tsec`, `Tinv`, `composite`. Returns `{Ix, A, yc, Qmax, b_for_tau_max, H_tot}`. For composite sections, `fCompositeSecProps(s)` uses transformed section method with layer 0 as reference material.

### Scientific Input Fields

`sciField({label, value, id, onChangeFn})` generates HTML for inputs that accept `1.5e3`, `5×10^4`, `5*10^4`. The `parseSci()` function normalizes these to floats. A live preview badge (`.sci-parsed`) shows the parsed value or `?` on error.

### Charts

All charts use Chart.js 4.4.1 (`'line'` type) with `chartjs-plugin-annotation` for the y=0 reference line. Created/updated via `fMkChart(id, xs, ys, opts)`. Click on a chart calls `fOnChartClick(x)` which redraws the section viewer (`drawFlexSection`) at that x position.

### Undo/Redo (all three modules)

Flexion has its own `fPushUndo()`/`fTrackEdit()`/`fApplySnap()`. Torsion and axial use the shared `createUndoManager({snapshot, restore, updateUI})` factory in `shared.js`, wired as `tPushUndo/tTrackEdit/tUndo/tRedo` and `aPushUndo/aTrackEdit/aUndo/aRedo`. In all cases: `push()` before destructive ops (add/delete), `trackEdit()` is a 900ms debounced snapshot for field edits, max 60 entries, Ctrl+Z / Ctrl+Y bound per visible module. Snapshots reuse each module's `getProjectData`/`applyProjectData` (axial covers both Ejes and Barras).

### Persistence, sharing & export (shared helpers in `shared.js`)

- **Autosave:** `lsSave/lsLoad/lsClear` persist each module to `localStorage`; `main.js` restores on load and saves on `beforeunload`/`visibilitychange`.
- **Share link:** `buildShareLink/copyShareLink/decodeShareHash` encode a project as base64 in the URL hash (`#fstate`/`#tstate`/`#astate`); `main.js loadFromHash()` dispatches and switches module.
- **Export:** `downloadText`/`toCSV` back the per-module CSV export; `exportResultsPNG(opts)` composites diagram + charts into a PNG for all three modules.
- **Import validation:** `validateImport`/`safeObjArray` guard JSON import in all modules.

## Adding a New Module

The three current modules (Torsión, Flexión, Axial) follow the same pattern. To add another:

1. Add `<div id="moduleXxx" class="main" style="display:none">` in `index.html` with the aside/results structure.
2. Create `js/xxx.js` with **prefixed** state (e.g. `xSegs`, `xLoads`) — do NOT pollute other modules' globals. Axial is the reference for a multi-sub-module file.
3. Add a button in `.mod-bar` and extend `switchModule()` in `main.js` (display toggle + active class + a deferred redraw via `setTimeout`).
4. Add `<script src="js/xxx.js">` in `index.html` before `main.js`, and call its `xInit()` from `main.js`.
5. Reuse `shared.js` utilities (`parseSci`, `sciField`, `luSolve`, `bandedSolve`, `evalExpr`).

## Known Conventions

- Positive directions: v↑, θ antihorario, M sagging, V toward-up on left face, σ tension-positive.
- Segment boundaries are stored in SI meters; the first segment always starts at `xa=0`.
- `drawBeamDiagram()` and `drawFlexSection()` are pure canvas renderers — they read from state but do not modify it.
- `fDrawSegBar()` is separate from `drawBeamDiagram()`: it draws the colored segment strip in the aside panel.
