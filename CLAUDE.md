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
# Battery of course exercises with references: tests/bateria/*.json (see tests/bateria/README.md)
node --check js/axial.js
node --check js/main.js
```

Note: the manual screenshots are `assets/manual/*.jpg` (lazy-loaded), and the A4 sheet export fetches fonts and `vendor/` scripts. Opening `index.html` via `file://` may block those in some browsers — serve over HTTP (e.g. `python -m http.server`). The FEM modules themselves work fine either way.

## Architecture

Single-page app, three switchable modules (Torsión / Flexión / Axial), loaded via plain `<script>` tags in `index.html`. Script load order matters: `theme.js` (in `<head>`) → `draw.js` → `shared.js` → `torsion.js` → `flexion-model.js` → `flexion-solve.js` → `flexion-view.js` → `axial.js` → `lamina.js` → `ejemplos.js` → `main.js`.

```
index.html         Layout for all three modules, all DOM. ~900 lines.
css/style.css      All styling (~2030 lines). Theme tokens in :root (modo noche) and :root[data-theme="dia"]:
                   --bg..--bg4, --txt..--txt4, --brd, --acc, colors by magnitude (--red V/τ/σ, --blue M/T/N,
                   --green θ/φ, --purple v/u, --teal loads, --orange temperature), each with a --x-rgb twin.
                   Modo día = cuaderno: 5 mm grid paper on body, cards in --bg2 on top (no grid in print).
assets/            Manual screenshots, icons (icon.svg, favicons), fonts/ (Geist, Geist Mono, osifont + licenses).
js/theme.js        TH.c(name) / TH.rgba(name, a) read the CSS tokens (canvas and SVG strings need resolved colors);
                   TH.setMode('noche'|'dia') saves mm1_theme and fires 'mm1-theme' → main.js redrawModule().
                   Never hard-code a color in JS: use TH. Printing always uses the 'dia' palette.
js/draw.js         DGChart: the app's own SVG chart (replaced Chart.js, Dec 2026). Takes the same config
                   shape the modules used with Chart.js (data.datasets, options.scales, plugins.annotation
                   point/line/box/label, onClick/onHover, tooltip callbacks), draws hatched fills, jumps,
                   halo labels placed without overlap, hover readout; DGChart.getChart(id); toImage(w,h).
js/shared.js       Cross-module utilities: parseSci, evalExpr, luSolve, bandedSolve, unit factors,
                   sciField, downloadText/toCSV, lsSave/Load, share-link, createUndoManager, exportResultsPNG.
js/torsion.js      Torsion FEM module. Global state: segs[], loads[], charts{}, lastSolveData.
js/flexion-model.js Flexion state/undo/units/supports/segments/sections/loads. State: fSegs[], fLoads[], fSupports[].
js/flexion-solve.js Flexion FEM solver: fElemK, fSolveUI, fSolve.
js/flexion-view.js  Flexion charts, canvas diagrams, section viewer, fInit, save/load/share/export.
js/axial.js        Axial FEM module — two sub-modules (Ejes 1D, Barras 2D truss). State prefixed e*/b*.
js/lamina.js       A4 sheet export (LAM): sheet SVG, print palette, QR, ID de cálculo, PNG/PDF, "Exportar lámina" dialog, pinned reading points.
js/ejemplos.js     "Ejemplos resueltos" gallery: EJEMPLOS (18 typical cases, same format as saved files: Flexión in SI; Torsión torque and G in the chosen units; Axial Ejes forces in the chosen units, lengths/E in SI; Axial Barras all SI), exThumb (mini SVG with var(--…) colours), exOpen/exPick (loads through the same path as a share link: undo step, apply, switchModule, solve; on phones jumps to Resultados). Button #modExBtn in .mod-bar (desktop) and #hdrExBtn in the header (≤ 640 px). Each case's `ref` is its closed-form check; the values were verified against the app (all 18 match).
js/main.js         Module switching, init, global error banner, autosave + share-link loading, manual drawer.
```

The flexion module is split across three files that share one global scope (no ES modules), so the
`<script>` order above is load-bearing: model → solve → view.

### Module Pattern

Each module is self-contained with its own state, DOM rendering, and solver. Modules share nothing except utilities from `shared.js`. Torsion uses unprefixed names (`segs`, `loads`, `solve`); Flexion uses `f` prefix (`fSegs`, `fLoads`, `fSolve`); Axial uses `a` prefix for shared bits and `e`/`b` for its two sub-modules (`eSegs`/`eSolve` for Ejes, `bNodes`/`bSolve` for Barras).

### Unit System (Critical Invariant)

**All internal state is in SI (N, m, Pa, rad)**, with two exceptions kept for file compatibility: Torsión stores loads, G and the spring K fields in the selected units, and Axial "Ejes" stores its loads in the selected force/length units. For those, the unit setters (`tSetUnitTorque`, `tSetUnitG`, `aSetUnitForce`, `aSetUnitLen`) convert the stored values so the physical problem does not change, and re-solve if results are shown. Unit codes read from files go through `isUnitKey()` (own keys only).

- Torsion units: three independent selectors (torque, G modulus, stress). `tBuildUnits()` assembles `currentUnits` from `_tTorqueCfg`, `_tGCfg`, `_tStressCfg`.
- Flexion units: seven independent `fUnit*` variables. Each has its own `fXxxToSI` / `fXxxFromSI` pair.
- Axial units: five independent selectors (`aUnitForce`, `aUnitLen`, `aUnitDim`, `aUnitE`, `aUnitStress`) backed by lookup tables `_aForce`/`_aLen`/`_aDim`/`_aE`/`_aStress` and helpers `aFtoSI`/`aFfromSI`, etc.
- `currentUnits` is shared state (torsion writes it; flexion and axial each have their own separate variables).
- **Maintenance note:** unit-conversion logic is currently duplicated across all four files (`shared.js` `UNIT_SYSTEMS`, torsion `_t*Cfg`, flexion `fUnit*`, axial `_a*`). A future cleanup could consolidate these.

Conversion helpers in `shared.js`: `u2si_moment(v)`, `si2u_stress(v)`, etc.

### FEM Solver

**Torsion** (`torsion.js → solve()`): 1 DOF/node (angle φ). K is tridiagonal (`kd`/`ko`) and solved with `triSolve` (Thomas, O(n), relative pivot check → "mecanismo" message). Mesh `xN[]` with a node at every segment end, point torque and distributed-load edge (each interval split proportionally to its length; nothing is rounded to the nearest node). Element stiffness `k = 1/∫dx/GJ` (4-point Gauss, so tapered elements are exact enough), consistent load vector. T is recovered exactly at both ends of each element by element equilibrium (`TL = k·Δφ + f0`, `TR = k·Δφ − f1`) and τ with the end diameter; `T[e]`/`tau[e]` hold the critical end. Charts use a linear x axis with two points per element (jumps and linear variation show correctly); `tPointToElem()` maps a chart point to its element. `lastSolveData` = `{T, tau, GJe, le, nEl, L, xN, TL, TR, tauL, tauR, phi}`. Supports variable cross-section (tapered) and composite (bimaterial) shafts. `getGJ(x, L)` interpolates diameter linearly along a segment.

**Torsion mesh view** (`torsion.js`, section "DISCRETIZACIÓN"): switch `#tDiscToggle` → `tSetDisc()` (off by default, remembered in localStorage `mm1_tDisc`). When on: card `#tDiscCard` with an SVG of the mesh (`tDiscDrawMesh`; forced nodes from `tDiscForced(xN)` = supports, point torques, distributed-load edges, section changes; variable solid segments drawn as equivalent-GJ cylinders with the true cone dashed), the selected element card (`tDiscDrawElem`: x, lₑ, section, GJ, k = GJ/lₑ, T/|τ|/φ at nodes i and j), the element table (`tDiscDrawTable`, CSV via `tDiscCSV`), node lines and the selected element on the shaft canvas (`tDiscShaftOverlay`), and in the charts a point per element end (scriptable `pointRadius: () => tDiscPointR(id)`, so `update('none')` re-evaluates it) plus forced-node lines and a band for the selected element (`tDiscDecorate`). Selection `tDiscSel` syncs schematic, charts (click → `tPointToElem`), table and section panel; `tDiscAfterSolve(tauIdx)` runs at the end of `solve()`; `tDiscSig` (project JSON at solve time) hides the overlay and shows a warning when inputs changed since the last solve. Second stage: `tSolveCore(L, nps, bc)` is the solver without UI (mesh, K, F, φ, TL/TR, τ, reactions; returns `{err}` on a singular system) — `solve()` validates inputs, calls it and renders. `#tFineToggle` → `tSetFine()` overlays a dashed series of a fine mesh (`tFineN()` = max(40, 4·n), ≤ 400 per segment; cached per signature) on T, φ and τ (extra dataset marked `_fine`; chart clicks only pick dataset 0). `tConvRun()` solves n = 1, 2, 3, 4, 6, 10, 20, 40, 80 (+ the current n; ≤ 1600 elements) and `tConvDraw()` shows φ máx, |τ| máx and T_A with the difference to the finest mesh plus a log–log error plot with a slope −2 guide; `tConvCSV()` exports it. The convergence result is keyed by the project data without `n` (`_tSigNoN`), so changing only n keeps it and just moves the highlighted row.

**Flexion** (`flexion-solve.js → fSolve()`): 2 DOF/node (deflection v, rotation θ). Mesh `xN[]` (saved in `fLastSolveData.xN`) with a node at every support, point load, moment, segment end and distributed/thermal load edge; element lengths `leA[e]`; `fNodeNear(x)` / `fElemAt(x)` (flexion-model.js) look up the last mesh. Springs accept a base displacement (`deltaV`/`deltaTheta` with `kV`/`kTheta`): spring force `k·(δ − v)`, used for a shortened tensor, a closing gap or a settling elastic support. Charts use a linear x axis. Euler-Bernoulli element. `fElemK(EI, le)` returns the 4×4 Hermitian stiffness matrix. Distributed loads: consistent load vector with 5-point Gauss-Legendre (`_FGL5`, `fQAt(x)` gives q in SI, `fIntQ(a,b,L,w)` integrates q·w); the old 5-slice midpoint rule was not exact for N_i·q (error ∝ lₑ² in reactions and deflections). Thermal loads become equivalent fictitious moments `M_T = EI·α·ΔT/h` per element. Internal forces come from statics, not from Hermite curvature: V by integrating q between nodes plus nodal forces (`V_left`/`V_right`), M(x) = M(x_e⁺) + V(x_e⁺)·(x − x_e) + ∫(x − u)q du inside each element, with a jump ΔM = −(applied CCW couple + reaction moment of a fixed θ or rotational spring) at each node. `fLastSolveData.M_L/M_R` hold both sides of every node, `M_ext` the local extrema where V = 0 inside an element, `M_nodes` the larger-|M| side. This is exact for any mesh, keeps jumps, and needs no thermal correction (statics already gives the real moment). `fMAtX(x)` / `fVAtX(x)` read exact M and V anywhere (section viewer). Closed-form checks with 2–4 elements: tests/bateria/F-FC-*.json.

For singular systems (pivot < 1e-15), `luSolve` returns `null` → displayed as "estructura inestable". Flexion also has a banded solver (`bandedSolve` in `shared.js`, O(n·bw²)) used by the main beam solve.

**Flexion axial sub-solver** (`fAxialSolve` inside `flexion-solve.js`): activated when any load has `tipo='axial'` or any support has `restrictU=true`. Runs as a separate FEM bar system in parallel with the bending solve. Results feed into `σ = N/A ± M·c/I`. This is distinct from the standalone Axial module below.

**Axial module** (`axial.js`) — two independent sub-modules switched via `switchAxialSub('ejes'|'barras')`:

- **Ejes** (`eSolve()`): 1D stepped bar, 1 DOF/node. Mesh: each segment is split into ≈ `eN` elements, with extra nodes at every point load and distributed-load edge (node arrays `X[]`, `lee[]`); there is always a node exactly at every segment interface. K is stored as sparse rows (`Map` per row, `eKAdd`) and solved banded (`eSolveSystem` → `bandedSolve` with relative pivot check). Element stiffness `k = EA/le_e`. Supports variable (tapered) and composite sections, point/distributed/triangular/thermal loads, and an interface type per segment union (`eIfType[i]` = `'rig'` | `'gap'` | `'spr'`): **contact with gaps** (`eGaps[]`, plus end gaps `eGapA`/`eGapB`) or an **internal series spring** (`eSprings[i]`, N/m SI; the interface node is split in two DOFs joined by `k`). Contact is solved by an active set: start with every gap open (each open gap carries a weak spring, 1e-9 of the softest element, so a loose piece is not singular), close gaps that overlap (master-slave: column substitution + row summation; end gaps as prescribed displacement), open closed gaps that would pull, repeat until nothing changes; if a weak spring ends up carrying force the piece is really loose → "Estructura inestable". A point load exactly at a spring/gap joint acts on the left piece (the load card shows a note, `eJointNote`). End springs K_A/K_B are state in SI (`eKAsi/eKBsi`, saved as `ejes.kA/kB`); `ejes.n` is saved too. Validation: `eValidate()`. Checks: tests/bateria/A-HOL-*.json. Thermal axial force is removed post-solve (`N = N_raw - N_thermal`). N, σ and ε are also recovered exactly at both ends of every element (`ends.NL/NR = N_raw ± equivalent loads`) and charted on a linear x axis; maxima use those end values. Gaps, springs and interface types are saved in the project JSON (`ejes.gaps/gapA/gapB/springs/ifType`).
- **Barras** (`bSolve()`): 2D plane truss, 2 DOF/node. Standard `EA/L · [c²,cs;...]` element rotated by direction cosines. Supports `pin`/`rollerH`/`rollerV` and lack-of-fit prestrain (`bar.delta`). Reduced free-DOF system solved with dense `luSolve` (relative pivot check, `PIVOT_REL`); reactions recovered as `K·u − F`.

Project save/load for the axial module is `aSaveProject()` / `aLoadProject(file)` (JSON, both sub-modules).

### Section Properties

`fSecProps(s)` dispatches by `s.secType`: `rect`, `circ`, `Isym`, `Tsec`, `Tinv`, `composite`. Returns `{Ix, A, yc, Qmax, b_for_tau_max, H_tot}`. For composite sections, `fCompositeSecProps(s)` uses transformed section method with layer 0 as reference material.

### Scientific Input Fields

`sciField({label, value, id, onChangeFn})` generates HTML for inputs that accept `1.5e3`, `5×10^4`, `5*10^4`. The `parseSci()` function normalizes these to floats. A live preview badge (`.sci-parsed`) shows the parsed value or `?` on error.

### Charts

All result diagrams are `DGChart` (js/draw.js) drawn into `<div class="dg-host">` hosts with the old chart ids (cT, cPhi, fcM, ecN…). Each module builds a Chart.js-shaped config in `mkChart` / `fMkChart` / `eMkChart` and calls `new DGChart(el, config)`; registries `charts{}`, `fCharts{}`, `eCharts{}` keep the instances (`destroy()`, `update()`, `data.datasets[0].data`). Only the Chart.js features the app used are supported: line datasets ({x,y} points, `stepped`, `fill` to y = 0, `borderDash`, `pointRadius` number or function), annotations `point` (with `label.content`), `line` (xMin or yMin), `box`, `label` (array content), scales `min/max/suggestedMax/reverse/ticks.callback/maxTicksLimit`, `onClick` + `getElementsAtEventForMode` (nearest point of dataset 0 in x), tooltip `callbacks.title/label`. Flexion M and σ use `reverse` (positive down). Click on a chart selects that x (section viewer, mesh element). `exportResultsPNG` is async and asks each chart for `toImage(W, H)` (re-drawn at that size with Geist Mono embedded).

### Flexion beam schematic (SVG)

`drawBeamDiagram()` (flexion-view.js) draws `#fBeam` with `fSchemeSVG(W, selX, span)`: beam, segment changes, supports by kind (`fSupportKind`: emp / guia / art / mov / resV, plus a k_θ spiral at the node with the pin, roller or zigzag hanging from it), distributed loads as an intensity band with arrows (dis / tri / pol), point loads, couples (270° arc), axial loads, temperature lines (one per face, cut at supports), reactions after solving (`R_A`, `M_A`, letters A, B, C… by x) and dimension lines between key points. Symbols and the label placer (`Labeler`: occupied boxes + candidate positions + halo; `overlaps()` counts labels that still overlap, exposed as `fSchemeOverlaps` for tests) live in `DGSym` (draw.js), ported from the design generators. The x scale is measured from the plot area of `#fcM` so the schematic lines up with the diagrams (charts use `layout.padLeft = F_PAD_L`). Below 600 px wide, reaction values go on two lines. Never store drawing data on `fSupports`/`fLoads` objects: they are saved to files and share links.

### Number format

`fmtSI(v, sig = 4, dec = null)` (shared.js): 4 significant figures, decimal comma, thin-space thousands (5+ digits), typographic minus, `m·10ⁿ` below 1e-4 or from 1e7. Used in the flexion schematic and diagram labels; the other modules switch to it as they are redesigned. Values the user types are shown as typed.

### Flexion layout (redesign, stage 3)

- **Data panel, one column** (`#fAside.f-aside`): status banner `#fEstado` (`fEstado()` / `fUpdateEstado()` in flexion-model.js: degree = (v and θ restraints, rigid or spring) − 2 + (u restraints − 1 if any); mechanism when the bending restraints don't stop vertical translation and rotation, or there is an axial load without u = 0), units, VIGA, SEGMENTOS Y SECCIÓN, APOYOS, CARGAS + "Agregar:" chips. Supports and loads are rows (`.ri`, helpers `fRiF` / `fRiNum`): support letter A, B… by x (`fSupportNames`), chips v = 0 / u = 0 / θ = 0, spring chips, k and δ fields (δ fields only when nonzero or opened with "+ δ impuesto"; `fShowDelta` is UI-only). Load rows have a summary (`fLoadSummary`, updated in place by `fSetLoad` so tabbing between fields keeps focus). `fSwitchTab` is kept as a no-op scroll (old tabs removed).
- **Results:** `fRenderSummary()` (flexion-view.js, called at the end of `fSolve`) fills the summary tiles `#fMrow` (reactions if ≤ 4 values, |M| máx highlighted, |v| máx, |σ| máx) and the table `#fTMaxV` "Máximos y verificación" (absolute values, sign and x in the note) with an equilibrium line ΣFy, ΣM about x = 0 and ΣFx, computed independently from the loads as entered (tolerance 1e-4 of the scale: fine meshes leave ~1e-6 round-off; the exact residual is in the tooltip).
- **Diagram toggles** (`fShow`, `fApplyShow`, `fToggleShow`; localStorage `mm1_fshow`, not saved in projects): V, M, θ, v on; q, τ, σ off; N(x) only when there is an axial load or N ≠ 0 (`fNAvail`). Cards in `#fCharts` carry `data-k`. The rasante card keeps its own logic (still hidden). The schematic takes its x scale from the first visible diagram.
- **Diagram labels** (`fMkChart`): |max| with its x, highlighted (`label.hl`); the opposite-sign extreme; nonzero ends; optional labels (`label.optional`, dropped if they would overlap) at jumps (two values at the same x) and, in M(x), at interior supports and point loads.
- **Header actions** (`hdrAction` in main.js): Abrir / Guardar / Compartir enlace / Exportar (PNG, CSV, print) go to the visible module through the `t/f/a` prefix (`tSaveProject`, `fShareLink`, `aExportPNG`…). The share button feedback is on `#hdrShareBtn`. The per-module icons in the aside foot and the export buttons in the module headers were removed.
- **Phone (≤ 860 px):** tabs Datos / Resultados (`fMobTab`, class `mob-res` on `#moduleFlexion`); after "Calcular" it switches to Resultados; on Datos a fixed bottom bar shows |M| máx and "Ver resultados" (`fUpdateMobBar`). Fields 44 px tall with 16 px text.
- `fmtX(v)` (shared.js): positions with 4 significant figures and no trailing zeros.

### Torsion layout (redesign, stage 4)

- **Shaft schematic** (`tSchemeSVG(W, selX, span, extra)` / `drawShaftDiagram()` in torsion.js, host `#tShaft`): profile view in perspective (gradient cylinders from tokens `--cyl1..4`, `--cylcap`; cones; hollow bores dashed; composite core dotted; end caps, joints and steps), torque rings of one stroke (`DGSym.ring3d`, positive = vector along +x), distributed torque as a signed intensity band with small rings giving the sense, walls / torsional springs at A and B (`tSupportKinds(bc)`), grey reaction rings with `T_A`, `T_B` after solving (actual reaction = −reacA, −reacB), dimension lines and one label per segment (Ø, Ø→Ø, /bore, · núcleo). Labels are placed after all geometry, in order loads → reactions → spring constants (`k` is optional on phones); `drawShaftDiagram` retries with 22 / 44 px more room below the shaft until no label overlaps (`tSchemeOverlaps`). The x scale comes from the first visible chart in `#tCharts` (charts use `layout.padLeft = T_PAD_L`, `padRight = T_PAD_R`; DGChart now accepts `padRight`). `tDiscShaftOverlaySVG` draws the mesh on the shaft.
- **Perspective rule (Torsión scheme, Ejes scheme, Torsión mesh view):** the shaft is seen from −x and from the front, the same view as the torque rings (their front half is on the right). So the visible faces are the LEFT ones (normal −x) and the right end of each piece is only its silhouette (half ellipse bulging right, rx = 0.34·R). Pieces are painted right to left (left = nearer): a step down (thick → thin) shows the thick piece's rounded end covering the start of the thin one; a step up (thin → thick) shows the thick piece's left face (annulus, `--cylcap`, with the bore if hollow) with the thin piece's rounded end on it; same diameter = seam (front half solid, back half dashed). A fixed end has no face / no bulge (it goes into the wall); a free or spring end at A shows its face; at B the spring, or the wall when there is an end gap, starts at the tip of the silhouette. In Ejes, gaps and springs between segments are widened by the bulge so the separation stays visible; rectangular prisms stay flat.
- **Diagrams** stacked in `#tCharts` (T, φ, τ, then t(x) and GJ off by default; `tShow`, `tApplyShow`, localStorage `mm1_tshow`). Labels as in Flexion (|max| with x, highlighted; opposite sign; ends; optional at jumps) plus `x₀` where T crosses zero inside an element. **τ(x) is drawn with the sign of T** (display only: `lastSolveData.tau/tauL/tauR` stay as magnitudes for the battery); the fine-mesh overlay too; the section viewer τ(r) stays one-sided with the sign in its labels (`sgnT`).
- **Data panel** in one column (`#tAside.f-aside`): status banner `#tEstado` (`tUpdateEstado`), units, EJE, EXTREMOS (rows A and B with chips; `tSetEnd` sets the hidden `#iBC` select, so `iBC()`, files and links keep the codes FF FC FS SF SC SS; `k` inputs `#iKA` / `#iKB` live inside the rows), SEGMENTOS (unchanged cards), CARGAS (rows via `fRiF` / `fRiTxt`, summary `tLoadSummary`).
- **Results:** tiles `#mrow` (T_A, T_B, |T| máx, |τ| máx highlighted, φ máx) and table `#tTMaxV` with ΣT (loads as entered + reactions) and φ_B = 0 when B is fixed (`tRenderSummary`). `tSolveUI()` is the button (switches to Resultados on phones).

### Axial layout (redesign, stage 5)

- **Ejes schematic** (`eSchemeSVG(W, selX, span, extra)` / `eDrawDiagram()`, host `#eScheme`): bar in profile (cylinders or prisms with the `--cyl*` gradients; hollow dashed, composite dotted), joints as a 4 px gap (`Δ = …`) or spring zigzag (`k = …`), f(x) as an intensity band above the bar, ΔT strip below, end walls / springs / end gaps (`eKinds(bc)` → `emp | res | libre` per end), point loads `P = …`, grey reactions `R_A`, `R_B` after solving (`reacA/reacB` are the actual forces along +x; |R| ≤ 1e-6·max is not drawn), dimension lines and one label per segment. Same retry pattern as Torsión (22 / 44 px more room until `eSchemeOverlaps` = 0). x scale from the first visible chart in `#eCharts` (`E_PAD_L`, `E_PAD_R`).
- **Ejes data panel** in one column: `#eEstado` (`eUpdateEstado`), PIEZA, EXTREMOS (rows A / B with chips Empotrado / Libre / Resorte; `eSetEnd` writes the hidden `#eBC` select through `E_BC_CODE`, so files keep FF FC CF FS SF SC SS), SEGMENTOS Y UNIONES, CARGAS (rows, `eLoadSummary`). Results: tiles `#eMrow`, MOSTRAR (`eShow`, localStorage `mm1_eshow`: N, u, σ on; ε off), lectura en x (`lectInit('a', …)`, `fmtX` / `unitX` in the cfg), charts `#eCharts`, table `#eTMaxV` with ΣF = cargas + R_A + R_B (`eRenderSummary`).
- **Barras schematic** (`bSchemeSVG(W, extra, lvl)` / `bDrawTruss()`, host `#bScheme`): bars colored by sign after solving (tracción `--red`, compresión `--blue`, width ∝ |N|, N = 0 grey dashed), labels `N_i = … (T/C)`, node letters A, B… (`bNodeName`, placed in the clearest of 16 directions), supports `DGSym.art` / `mov` rotated away from the bars (pin any side, rollerH up/down, rollerV left/right), nodal loads (push arrow, or pull when bars occupy the push side), reactions `R_Ax`, `R_Ay` (grey), deformed shape dashed with a 1-2-5 factor, dimension chains in x and y, legend inside the SVG (so PNG export includes it). The viewBox is the real bounding box of everything drawn. Retries: desktop more room (0 / 24 / 48 / 72 px), phones shorter labels (`lvl` 1: reaction labels only if they fit) and then optional N labels (`lvl` 2); dropped labels add "rótulos que no entran: ver tablas". Results are drawn only while `bLastSolveData.sig === bSig()` (model unchanged since the solve). `bSchemeOverlaps` / `bSchemeDropped` for tests.
- **Barras data panel** in one column: `#bEstado` (`bUpdateEstado`: b + r vs 2n → mecanismo / isostático / hiperestático grado g), NUDOS Y APOYOS (one row per node with x, y and chips Libre / Articulado / Móvil ↔ / Móvil ↕ → `bSetNodeSupport`; one support per node, still stored in `bSupports` with types pin / rollerH / rollerV), BARRAS (nodes, E, A, ΔL de montaje), CARGAS EN NUDOS (Fx, Fy). Renderers blur a focused field inside their list before rebuilding it.
- **Barras results** (`bShowResults`): tiles `#bMrow` (|σ| máx highlighted, N máx, N mín, δ máx at a node, barras + grado), MOSTRAR (`bShow`, localStorage `mm1_bshow`: N en barras, Reacciones, Deformada, Cotas), table "Esfuerzos en barras" (`table.dtab`: L, A, N, σ, δ = elongation, Estado) and "Nudos" (x, y, u, v, apoyo, reacción) with ΣFx, ΣFy = 0 ✓. `aSolveUI()` is the button; `aMobMax` shows |σ| máx.

### Lámina A4 (stage 6, js/lamina.js)

- **Entry:** Exportar → "Lámina A4 para entregar" (`hdrAction('lamina')` → `LAM.open()`). Before opening, the visible module is solved again (`solve()` / `fSolve()` / `aSolve()`) so DATOS and RESULTADOS always come from the same data; with an error in the data or nothing solved, the dialog does not open.
- **Adapters** `LAM._AD.t | f | e | b`: `data()` (project for the QR link; Axial drops the unused sub-module to shorten it), `head()`, `rot()` (default rótulo title), `datos()` (rows `{h}` / `{s, v, n}`, simple HTML with `<sub>`/`<i>`), `res()` (rows read from `#tTMaxV`, `#fTMaxV`, `#eTMaxV` or the `#bMrow` tiles, plus the `.eqline` checks), `nota`, `charts()` (from the `.cc[data-k]` cards: title, symbol, unit, color, MOSTRAR state), `scheme(W, span)` (module scheme function with its overlap retries), Barras `tables()` (read from `#bBarTable` / `#bNodeTable`).
- **Sheet** (`LAM.build(op)` → `{ pages: [svg…], id, qr, hc }`): 794 × 1123 px = A4 at 96 ppp; frame 20 / 10 / 10 / 10 mm, lines 0,25 / 0,7 mm; title + HOJA n / N; DATOS | RESULTADOS (DATOS takes its natural width within 38–50 %, unless another split in 2 % steps makes the taller of the two blocks lower; RESULTADOS values of the form `a → b` (τ por tramo) are left-aligned and do not widen the value column); PUNTOS DE LECTURA (pins ≤ 4 and charts ≥ 66 px tall; otherwise the table goes to sheet 2); figure = scheme + charts at the real sheet width (no scaling: letters ≥ 2,5 mm, IRAM 4503; the scheme may shrink only to 90 %; subscripts ≥ 9,5 px); Barras: truss scheme (drawn narrower only if both tables then fit with no overlapping labels) + tables, the rest on sheet 2; rótulo 46 mm: title (osifont, shrinks to fit), the app logo (`logoMarkup(C)`: a clone of the header `.logo-mark` SVG with `var(--txt*)` replaced by sheet colors, 24 px high; text fallback 'MM1 LIBRE'), ALUMNO/ALUMNOS (up to 8), GRUPO only if filled, ID DE CÁLCULO, FECHA, VERSIÓN and the QR column (40 mm, module 0,42 mm when it fits, never under 0,3 mm; error correction M, 4-module margin, dark on white also in the dark PNG). When the app runs from a local copy (file:, localhost, 127.x, 10.x, 192.168.x, 172.16–31.x, *.local) the QR link uses `https://mm1fem.netlify.app/` instead, since a phone cannot open the local address; the dialog says so.
- **Colors:** the figure is drawn with `data-theme="papel"` (new print palette in style.css: white, ink #111, darkened colors per magnitude) or `"noche"` for the dark PDF / PNG, switched and restored inside one synchronous call (`withPalette`), so the screen never repaints. Chart datasets keep the colors resolved when they were built: `colorMap(from, to)` swaps them (hex and `rgba(r,g,b,`) token by token. On-screen selection annotations (`sel*`) are left out.
- **ID de cálculo:** FNV-style hash of `JSON.stringify(data) + '|' + version`, shown as `XXXX-XXXX`.
- **Export:** PNG at 300 ppp (`toPNG`: Geist, Geist Mono and osifont embedded as data URLs in the SVG, one file per sheet); PDF (`toPDF`): `vendor/jspdf.umd.min.js` + `vendor/svg2pdf.umd.min.js` loaded on demand, fonts from `assets/fonts/pdf/*.ttf` (subset TTF: Geist Regular / SemiBold / Italic, Geist Mono Regular / SemiBold, osifont, DejaVu Sans with the Greek, arrows, ✓ and ⚠ that Geist lacks). `pdfPrep` rewrites the SVG for svg2pdf: one family per text, weight 'bold'/'normal', italic only for Geist, halo texts (paint-order stroke) split into a stroke copy placed before the group's first halo text, and characters missing from a font moved into `<tspan font-family="osifont|dejavu">` using the glyph ranges in `GLY` (regenerate them if the subset changes). `vendor/qrcode.js` (qrcode-generator) is loaded when the dialog opens. Rich text in the sheet is drawn as one `<text>` per run with measured x (edge spaces are advanced by hand: SVG drops them).
- **Pinned points:** `LAM.pins(lk)`, `addPin`, `delPin`, `pinCurrent` (lk = t / f / a, x in m), up to 8. The Lectura en x card has "Fijar en la lámina" and numbered chips (`<lk>LectPins`, drawn by `LAM.renderChips` from `lectRender`). In the sheet: dashed line behind each chart, dot on the curve and the number on the last chart's x axis; table with x, each visible diagram, `cfg.extra` (Ø, A…) and `cfg.where`.
- **Dialog** (`#lamOv`, built once): ARCHIVO (`op.file`: `pdf` PDF claro / `pdfd` PDF oscuro / `png` PNG claro / `pngd` PNG oscuro; the oscuro ones use mode `noche` and the download name ends in `-oscuro`), RÓTULO (names, + otro nombre, grupo, título; names, group and file are kept in localStorage `mm1_lamina`), DIAGRAMAS (default = MOSTRAR) + Esquema, PUNTOS DE LECTURA (list + "x = … Agregar punto"), live preview of sheet 1 with ID, QR size and a hint when charts end up under 80 px. Focus stays inside; Escape or Cancelar closes and returns the focus. On phones it is full screen. **Pantalla completa** (`#lamBig` → `LAM.zoom()`) opens the overlay `#lamZoom` (class `dark` in noche) with every sheet; `#lamZFit` (`LAM.zoomFit`) toggles fit-to-height; Escape closes the zoom first (capture listener), then the dialog; `close()` also calls `zoomClose()`.
- `DGChart` y ticks now use the decimal comma and the minus sign (−).

### Version and user manual (stage 7)

- **Version:** `APP_VERSION` in shared.js (project files `version`, export titles). index.html repeats it by hand in `<title>`, `.ver` and the manual footer; the A4 sheet reads `.ver` (and the ID de cálculo hashes it). Change all four together.
- **Manual** (`#manualDrawer` in index.html, voseo): Inicio (qué es, pantalla, unidades, archivos y enlaces, celular), Torsión, Flexión, Axial Ejes / Barras, Lectura en x, Lámina A4, signos, verificación, consejos. Screenshots in `assets/manual/` (noche, 1200 px wide; regenerate them when the UI changes). `openManual()` jumps to the section of the visible module (`MANUAL_SEC`; Barras → `ms-a2`); `mnav(el, instant)` returns false so the URL hash (used by share links) never changes; `mnavReveal` keeps the active item visible in the horizontal index on phones (≤ 640 px the index becomes a strip on top).
- **Phones:** the header hides Manual and Apoyar, so the Exportar menu has a `.hdr-menu-mob` group with both (shown ≤ 860 px). `header` has `position:relative; z-index:60` because its backdrop-filter makes a stacking context that otherwise put the menu under the sticky phone tabs.

### Location of maxima (shared.js)

`absMaxAt(vals, xs, tol = 1e-6)` → `{ i, i1, m, x0, x1 }`: values within 1e-6 of the max are ties; the first one wins, and if the tie runs without gaps (T, V, σ constant on a stretch) the stretch is returned; `fmtXAt(r, fx, unit)` prints `x = a` or `x = a … b`. Used by the "Máximos y verificación" tables and tiles of Torsión, Flexión and Ejes (before, a strict `>` picked an arbitrary point of a constant stretch, and WebKit and Chromium picked different ones). Segment labels for a maximum are taken from the element (centre), not from x, so a value at a section change is not attributed to the wrong side (`S1–S2` when the stretch spans both).

### Results tables: per-segment τ, support rotations, σ by sign

- **Torsión** (`tRenderSummary`): with 2 or more segments, one row `τ en S{n}` per segment: τ at its start and end with the sign of T (`a → b`, a single value plus "constante" when both print the same), unit and `x = a → b m · tipo` in the note, and "· |τ| máx … en x" when the interior exceeds both ends. The segment of |τ|máx (and of `segR` in axial.js) skips an element that only touches the stretch at a boundary point (`eA` / `eB`).
- **Flexión** (`flexion-solve.js` → `sigExt = {xs, pos, posF, neg, negF}` from `_sigFib`, passed to `fRenderSummary`): rows "σmáx tracción" / "σmáx compresión" with their fiber (or composite layer face); one `±` row when both are equal at the same x. θ at each support that can rotate (one row; several supports → `a / b` with "en los apoyos"); the |θ|máx row is dropped when it sits on one of those supports. |τ|máx is placed at the |V|máx location when that element contains it. Nothing calculated changes.

### Lectura en x (shared, shared.js)

`lectInit(p, cfg)` registers a module (`t`, `f`, `a`); `lectRender(p)` builds the card in `cfg.host` (range input = the handle, previous / next notable point, value of each visible diagram at x via `lectValueAt` on the chart data, plus `cfg.extra(x)` such as Ø). `lectSet(p, x, srcId, now)` moves it and calls `cfg.onX`, which sets the selected point of every chart (`lectNearestIdx`, rebuilding from `chart._args`; the value box only on the clicked chart: `tSelQuiet` / `fSelQuiet`), the dashed x in the schematic (`tReadX` / `fReadX`) and the section viewer. Chart clicks go through `lectSet`. At a jump (`lectJumpAt(data, x)`: two points with the same x), the card shows `left / right`; values under 1e-6 of the jump are printed as 0 (no `−6·10⁻¹²` noise). On phones the card is sticky under the tabs and the buttons show only ‹ ›.

### Phone tabs (shared, main.js)

Modules with class `has-mob` get Datos / Resultados tabs: `mobTab(p, t)`, `updateMobBar(p)`, `isMobileW()` (ids `<p>MobTabD`, `<p>MobTabR`, `<p>MobBar`, `<p>MobMax`). Flexion's `fMobTab` / `fUpdateMobBar` are thin wrappers. Torsión has a third tab, **Malla** (`#tMobTabM`, `mobTab('t','malla')`, class `mob-malla`), shown only while Discretización is on (`tDiscRender`); it shows `#tDiscCard` alone, and Resultados then leaves that card out (CSS in the 860 px block). Turning the mesh off while on that tab goes back to Resultados.

### Diagram full screen (draw.js)

`DGChart.addZoomButtons()` (on DOMContentLoaded) adds a button to every `.cc` card with `.ct` + `.dg-host`; `DGChart.zoom(id, title, back)` opens `.dgz`, a full-screen overlay with a second chart instance (same data and annotations, no app click/hover callbacks, no padLeft) inside a scrollable box. Zoom = drawing it bigger (letters keep their size): + / − buttons and keys, Ctrl + wheel (touchpad pinch), two-finger pinch, double click (1 ↔ 2,5×), drag to pan, Ajustar = 1×, Esc closes and returns the focus. `DGChart.zoomClose()`.

### Undo/Redo (all three modules)

Flexion has its own `fPushUndo()`/`fTrackEdit()`/`fApplySnap()`. Torsion and axial use the shared `createUndoManager({snapshot, restore, updateUI})` factory in `shared.js`, wired as `tPushUndo/tTrackEdit/tUndo/tRedo` and `aPushUndo/aTrackEdit/aUndo/aRedo`. In all cases: `push()` before destructive ops (add/delete), `trackEdit()` is a 900ms debounced snapshot for field edits, max 60 entries, Ctrl+Z / Ctrl+Y bound per visible module. Snapshots reuse each module's `getProjectData`/`applyProjectData` (axial covers both Ejes and Barras).

### Persistence, sharing & export (shared helpers in `shared.js`)

- **Autosave:** `lsSave/lsLoad/lsClear` persist each module to `localStorage`; `main.js` restores on load and saves on `beforeunload`/`visibilitychange`.
- **Share link:** `buildShareLink` (async) compresses the project JSON with `CompressionStream('deflate')` (zlib format) and writes it as base64url without padding in the hash: `#tz=` Torsión, `#fz=` Flexión, `#az=` Axial. `shareProject()` copies it (ClipboardItem with a promise, so Safari keeps the click gesture); `readShareHash()`/`decodeSharePayload()` read it; `main.js loadFromHash()` (also on `hashchange`) applies it, switches module and runs the solver (the link opens with results). Unknown unit codes in a project are ignored (current unit kept). The same link goes in the QR of the exported A4 sheet. The old uncompressed `#fstate/#tstate/#astate` links are no longer read (decided 04-dic-2026).
- **Export:** `downloadText`/`toCSV` back the per-module CSV export; `exportResultsPNG(opts)` composites diagram + charts into a PNG for all three modules.
- **Import validation:** every `*ApplyProjectData` first runs `sanitizeProject()` (ids/references → integers; strings lose the characters < > " ' ` & and backslash; a crafted share link could otherwise inject code through `onclick="…(id)"` or the polynomial `<textarea>`), then `validateImport`/`safeObjArray`/`coerceNums`. Files and links from another module are rejected (`detectModule`/`moduleMismatch`; old files are recognised by shape). Share links decompress at most 2 MB, and opening a link over an own autosaved model asks first (`askOpenShared`; the previous model stays in Undo).
- **Input validation before solving:** `tValidate`, `fValidate`, `eValidate` and the truss checks give one clear message (helpers `vFields`, `vPoint`, `vSpan`, `vFinite` in shared.js) instead of silently using defaults; `clampN()` caps n at 1000 per segment. `evalExpr` whitelists identifiers with own-property checks.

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
- `drawBeamDiagram()` and `drawFlexSection()` are pure renderers — they read from state but do not modify it.
- `fDrawSegBar()` is separate from `drawBeamDiagram()`: it draws the colored segment strip in the aside panel.

### Section viewers (SVG, all three modules)

`drawSectionPanel(e)` (torsion.js, host `#tSecSvg`), `drawFlexSection(x)` (flexion-view.js, `#fSecSvg`) and `eDrawSectionAt(e)` (axial.js, `#eSecSvg`) draw the section at the reading x (`tReadX` / `eReadX` when it falls inside the element, else the element midpoint; Flexión gets x directly) in a `.stp-card` that sits next to `.maxv-card` inside `.sec-row` (two columns from 1280 px). Section drawn with `--cylcap` fill and `--beam` stroke; the stress diagram shares the section's vertical scale. Torsión: τ(r) with the r axis along the drawn radius, T interpolated between `TL[e]` and `TR[e]`, J from the geometry at x (composite: τ = T·r·G/GJ with GJ = G·J_ann + G₂·J_core), sign of T in the labels. Flexión: σ(y) = n·(N/A* − M·(y − ȳ)/I*) (+ tension to the right; blue), τ(y) from `fSimpleShearScan` / `fCompositeShearScan` (red; the scan's Q/b = 0 exactly at a layer joint is replaced by the neighbours' mean), EN line (ȳ when N ≠ 0); interface σ labels that do not fit go to the info line. Ejes: σ = N/A uniform; composite σ = E·ε per material (ε = N/EA). Hover / touch (`stpHover`, `fSecHover`) reads τ at a radius or σ and τ at a fibre into the info line (`#stpRead`, `#fSecRead`). Axial redraws its viewer on resize (`eSecIdx`). `fmtSI` now drops one decimal when rounding adds a digit (999,99 → 1000, not 1000,0). Flexión composite sections also get **σ por capa** (`fRenderCompPanel(c)` in flexion-view.js, `#fCompPanel` under the viewer in the left `.sec-col`): `drawFlexSection` passes, at the same x as the viewer, σ = n·(N/A* − M·(y − ȳ)/I*) at the top and bottom of each layer (SI, y from the bottom edge); layers top to bottom with the viewer's layer colour (`F_LAYER_PAL`); "Ir a" buttons (`fCompJumps`) call `lectSet('f', x)` for |M|max (`fLastSolveData.xMMax`) and the σ máx tracción / compresión x (`sigExt`). **Jumps in the viewer:** M/V/N are taken on both sides (`fMAtX(x − ε)` / `fMAtX(x)`); a jump (difference > 1e-6 of the beam max) draws the side with larger |M| (same rule as `M_nodes`) and shows `izquierda / derecha` values; noise ≤ 1e-6 of the max is shown as 0. Labels go through a small box registry (`boxes`, `put`, `hit`): joint labels try below/above and avoid the ȳ/EN line, τ máx tries right/above/below; whatever does not fit goes to the info line.

