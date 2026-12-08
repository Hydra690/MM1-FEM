# MM1 Libre — Documentación técnica
**Versión 4.0 — Diciembre 2026**

Documento de referencia para quien mantenga el código. La guía detallada, con los nombres de cada
función y sus decisiones de diseño, está en [CLAUDE.md](CLAUDE.md); este documento resume la
arquitectura, la teoría de cada solver y los formatos de datos.

---

## 1. Visión general

Aplicación web educativa de cálculo por elementos finitos (FEM 1D y armaduras 2D) para la cátedra
de Mecánica de Materiales I (FIUNA). Tres módulos conmutables: **Torsión**, **Flexión Simple** y
**Axial** (con dos submódulos: *Ejes* 1D y *Barras*, armadura plana).

**Stack:**
- HTML5 + CSS3 + JavaScript, sin frameworks, sin bundler ni transpilación, sin `node_modules`.
- Diagramas: `DGChart` (`js/draw.js`), graficador SVG propio. Reemplazó a Chart.js en diciembre de 2026
  y acepta la misma forma de configuración que usaban los módulos.
- Esquemas (eje, viga, barra, armadura) dibujados como SVG con un ubicador de rótulos sin
  superposiciones (`DGSym`, `Labeler` en `draw.js`).
- Letras servidas desde el propio sitio: Geist y Geist Mono (interfaz y números), osifont (rótulos y
  cotas, ISO 3098). Ningún recurso externo al cargar la página.
- Bibliotecas de terceros solo para la lámina A4, cargadas a pedido: jsPDF, svg2pdf.js y
  qrcode-generator (`vendor/`).

**Archivos:**
```
index.html            (~1010 líneas) Estructura de los tres módulos, encabezado y manual de uso
manifest.webmanifest  Nombre, colores e íconos de la app
css/style.css         (~2030 líneas) Estilos; tokens de color de los modos noche, día (cuaderno) y papel
js/theme.js           (~55)   Modo noche/día y lectura de los tokens de color (TH)
js/draw.js            (~550)  DGChart (diagramas SVG) y DGSym (símbolos y rótulos de los esquemas)
js/shared.js          (~920)  Utilidades comunes: versión, unidades, notación científica, evalExpr,
                              solvers lineales, formato de números, archivos y enlaces, Lectura en x
js/torsion.js         (~3100) Módulo Torsión
js/flexion-model.js   (~2110) Flexión: estado, unidades, apoyos, segmentos, secciones, cargas
js/flexion-solve.js   (~760)  Flexión: solver FEM
js/flexion-view.js    (~1420) Flexión: diagramas, esquema, visor de sección, archivos y exportación
js/axial.js           (~2730) Módulo Axial (Ejes y Barras)
js/lamina.js          (~1010) Lámina A4 (PDF/PNG), QR, ID de cálculo y puntos fijados
js/ejemplos.js        (~220)  Ejemplos resueltos: 49 casos (uno por tipo de ejercicio) con referencia y miniatura
js/main.js            (~315)  Conmutación de módulos, autoguardado, enlaces, menú, manual, celular
assets/               Íconos, capturas del manual (assets/manual/*.jpg, carga diferida), letras
vendor/               jsPDF, svg2pdf.js, qrcode-generator y sus licencias
tests/bateria/        Ejercicios de la cátedra con valores de referencia
```

---

## 2. Arquitectura

Página única. Los scripts se cargan con `<script>` comunes y comparten el ámbito global, así que el
orden importa: `theme.js` (en `<head>`) → `draw.js` → `shared.js` → `torsion.js` →
`flexion-model.js` → `flexion-solve.js` → `flexion-view.js` → `axial.js` → `lamina.js` → `main.js`.

```
index.html
├── header            Abrir · Guardar · Compartir enlace · Exportar ▾ · Noche/Día · Manual · Apoyar
├── .mod-bar          Torsión | Flexión Simple | Axial
├── #moduleTorsion    aside de datos + panel de resultados
├── #moduleFlexion
├── #moduleAxial      submódulos Ejes / Barras (switchAxialSub)
├── #lamOv            diálogo de la lámina A4 (lo arma lamina.js)
└── #manualDrawer     manual de uso
```

**Patrón de módulo.** Cada módulo maneja su propio estado, su interfaz y su solver; solo comparten
las utilidades de `shared.js`. Prefijos: Torsión sin prefijo (`segs`, `loads`, `solve`), Flexión
`f` (`fSegs`, `fSolve`), Axial `a` para lo común y `e` / `b` para Ejes y Barras (`eSegs`, `bNodes`).

**Acciones del encabezado.** `hdrAction()` (main.js) las manda al módulo visible a través del prefijo
`t` / `f` / `a` (`tSaveProject`, `fShareLink`, `aExportPNG`…). En pantallas de 860 px o menos, el
menú de Exportar suma *Manual de uso* y *Apoyar el proyecto*.

**Colores.** Nunca se escriben colores en JS: `TH.c(nombre)` y `TH.rgba(nombre, a)` leen los tokens
de `style.css` (`--bg…`, `--txt…`, `--acc`, y uno por magnitud: `--red` V/τ/σ, `--blue` M/T/N,
`--green` θ/φ, `--purple` v/u, `--teal` cargas, `--orange` temperatura). Paletas: `noche`, `dia` y
`papel` (impresión y lámina). El modo día es el "cuaderno": el `body` lleva papel cuadriculado de 5 mm
(líneas finas cada 20 px y gruesas cada 100 px, con `linear-gradient`) y las tarjetas en `--bg2` encima;
la cuadrícula no se imprime.

**Versión.** `APP_VERSION` en `shared.js` se usa en los archivos guardados y en los títulos de
exportación; `index.html` la repite en `<title>`, `.ver` y el pie del manual. La lámina lee `.ver`.

---

## 3. Sistema de unidades

**Invariante:** el estado interno está en SI (N, m, Pa, rad), con dos excepciones conservadas por
compatibilidad de archivos: Torsión guarda cargas, G y las rigideces de resorte en las unidades
elegidas, y Axial Ejes guarda sus cargas en las unidades de fuerza y longitud elegidas. En esos casos
los cambios de unidad (`tSetUnitTorque`, `tSetUnitG`, `aSetUnitForce`, `aSetUnitLen`) **convierten
los valores guardados**, de modo que el problema físico no cambia, y se vuelve a calcular si hay
resultados en pantalla.

| Módulo | Selectores |
|---|---|
| Torsión | momento (N·m, kN·m, kgf·m, tf·m), módulo G, tensión de resultados |
| Flexión | siete variables `fUnit*` (dimensiones de sección, E, posiciones, fuerzas, flecha, tensión, asentamientos/giros impuestos) |
| Axial | fuerza, longitud, dimensiones de sección, E y tensión (`aUnit*`, tablas `_a*`) |

Los factores canónicos (`KGF_TO_N`, `KGFCM2_TO_PA`…) están una sola vez en `shared.js`.

**Entrada de números.** `parseSci()` acepta coma o punto decimal y notación científica (`2e5`,
`2*10^5`, `2×10^5`). `evalExpr(expr, x, L)` evalúa las cargas polinómicas con una lista blanca de
identificadores (`x`, `L`, `PI`, `E` y funciones matemáticas).

**Salida.** `fmtSI(v, sig = 4)`: 4 cifras significativas, coma decimal, espacio fino de miles,
signo menos tipográfico y `m·10ⁿ` fuera de [1e-4, 1e7). `fmtX(v)` para posiciones.

---

## 4. Solvers

### 4.1 Torsión (`torsion.js → solve()` / `tSolveCore()`)

- 1 grado de libertad por nodo: el giro φ.
- Malla `xN[]` con nodo en cada extremo de segmento, par puntual y borde de carga distribuida; cada
  intervalo se divide en proporción a su largo (n elementos por segmento en promedio).
- Rigidez del elemento `k = 1 / ∫ dx / GJ(x)` (Gauss de 4 puntos, válido para tramos cónicos);
  matriz `k·[1, −1; −1, 1]`. Vector de cargas consistente.
- Sistema tridiagonal resuelto con Thomas (`triSolve`, O(n)); un pivote relativo nulo se informa
  como mecanismo.
- T se recupera exacto en los dos extremos de cada elemento por equilibrio del elemento
  (`TL = k·Δφ + f0`, `TR = k·Δφ − f1`), y τ = T·r/J con el diámetro de cada extremo.
- Secciones: maciza, cónica, hueca, hueca cónica y compuesta (núcleo y anillo de distinto G:
  GJ = G_anillo·J_anillo + G_núcleo·J_núcleo).
- Extremos: empotrado, libre (solo B) o resorte; los códigos de archivo son FF, FC, FS, SF, SC, SS.
- Vista de discretización (malla, tabla de elementos, comparación con malla fina) y estudio de
  convergencia con n = 1 … 80 (`tConvRun`). Flexión y Ejes tienen la misma vista desde `js/malla.js`
  (`mallaCrear(adaptador)`, objetos `F_MALLA` y `E_MALLA`, registro `MALLA.f` / `MALLA.e`): los solvers
  aceptan `fSolve({ headless: true, n })` y `eSolve({ headless: true, n })`, que devuelven los resultados
  sin tocar la pantalla (o null con el mensaje en `fHeadlessErr` / `eHeadlessErr`). En Flexión el
  |v| máx de la convergencia sale de la cúbica de Hermite de cada elemento (`fDiscVmax`), no solo de los
  nodos; la guía del gráfico es de pendiente −4 (Ejes y Torsión, −2).

### 4.2 Flexión (`flexion-solve.js → fSolve()`)

- Elemento de Euler-Bernoulli, 2 grados de libertad por nodo (v, θ); `fElemK(EI, le)` da la matriz
  hermítica 4×4:
  ```
  ke = (EI/le³) · [ 12    6le   −12    6le  ]
                  [ 6le   4le²  −6le   2le² ]
                  [ −12  −6le    12   −6le  ]
                  [ 6le   2le²  −6le   4le² ]
  ```
- Malla con nodo en cada apoyo, carga puntual, par, extremo de segmento y borde de carga distribuida
  o térmica.
- Cargas distribuidas (uniforme, triangular, polinómica) con vector consistente y Gauss-Legendre de
  5 puntos. La carga térmica se pasa a momentos ficticios equivalentes `M_T = EI·α·ΔT/h` por elemento.
- **N térmico** (dic-2026): con la temperatura lineal en la altura, la fibra del baricentro se alarga
  ε_T = α·[T_inf + (T_sup − T_inf)·ȳ/h] (ȳ desde abajo, `fSecProps(s).yc`, h = `fGetH_at`). En el sistema
  axial entra como deformación inicial (fuerzas ∓EA·ε_T en los nodos del elemento) y
  N = EA·(du/dx − ε_T). Con u = 0 en un solo apoyo (o en ninguno) N = 0; el ruido ≤ 10⁻⁹ de la escala
  axial se deja en 0. Totalmente restringida, σ(y) = −E·α·T(y) (casos F-NT-01…04). En secciones de varios
  materiales se usa el α de la carga para toda la sección. Las reacciones horizontales H se dibujan en el
  esquema (flecha debajo de la viga, con la cola del lado de donde empuja); `fReacScale()` (cargas, acciones
  térmicas `fThermScale()` y reacciones) separa los resultados reales del ruido en fichas, esquema y ΣF.
- Apoyos: restricciones v, u, θ rígidas o con resorte (`kV`, `kTheta`), con desplazamiento impuesto
  (`deltaV`, `deltaTheta`); en un resorte la fuerza es k·(δ − v).
- Tensor o puntal en un apoyo vertical (`s.ten = { E, A, L, up, mode, d0, n, paso }`, SI): `fTenSync` arma
  `kV = E·A/L` y `deltaV = ∓(d0 − n·paso)` (al techo, más largo = la base baja). `mode`: `tira` (cable),
  `empuja` (apoyado) o `ambas` (barra). Holgura de un resorte (`s.gap = { d, side }`): la base se corre d
  (`fSupD0`) y el resorte solo empuja. Los unilaterales (`fSupSign` ≠ 0) se resuelven por conjunto activo en
  `fSolve`: se sacan los de reacción prohibida (`_fSlack`) y se reponen los que la viga alcanza, hasta que no
  cambia nada; `fLastSolveData.contact` guarda flojo/abierto, lo que sobra y R con todos puestos (`R0`) para el
  aviso del cartel de estado (`fContactNote`). Casos F-TEN-01…04 y F-GAP-01…03.
- Solver bandeado (`bandedSolve`, O(n·bw²)); sistema singular → "estructura inestable".
- **Esfuerzos internos por estática**, no por derivar la curvatura hermítica: V integrando q entre
  nodos más las fuerzas nodales; M(x) = M(xₑ⁺) + V(xₑ⁺)·(x − xₑ) + ∫(x − u)·q du dentro de cada
  elemento, con salto en cada nodo por pares aplicados o momentos de reacción. Es exacto para
  cualquier malla y no necesita corrección térmica. `fMAtX(x)` y `fVAtX(x)` leen M y V en cualquier x.
  Los diagramas de M y V agregan puntos exactos dentro de cada elemento cargado (`_fChartSub`: ≈ 400 en
  toda la viga, 1 a 12 por elemento; V solo con carga no uniforme), así que no dependen de la malla.
- **Subsolver axial** (dentro de `fSolve`): si hay cargas `axial` o apoyos con u = 0 se resuelve en paralelo
  un sistema de barra (1 GDL por nodo) para N(x); σ = N/A ± M·c/I.
- Grado de hiperestaticidad del estado: restricciones de v y θ − 2, más restricciones de u − 1 si hay
  alguna; mecanismo si no se impiden la traslación vertical y el giro, o si hay carga axial sin u = 0.

**Propiedades de sección** (`fSecProps(s)`, según `secType`: `rect`, `rectH`, `circ`, `circH`, `Isym`,
`Tsec`, `Tinv`, `composite`): `Ix`, `A`, `yc` (desde la fibra inferior), `Qmax`,
`b_for_tau_max`, `H_tot`. Las compuestas (`fCompositeSecProps`) usan la sección transformada con la
capa 0 como material de referencia: nᵢ = Eᵢ/E₀, A_tr = Σ nᵢ·Aᵢ, I_tr = Σ nᵢ·(Iᵢ + Aᵢ·dᵢ²).

**Sección dibujada (Flexión)** — `js/seccion-geom.js` (motor, sin DOM, se prueba con node) y `js/seccion.js`
(editor). Contornos en m: polígonos con tramos rectos o en arco (`a` = ángulo barrido del tramo) y círculos
exactos; cada uno con un material (`fMats`, lista común con `{ id numérico, name, E, alpha, ref }`) o «hueco».
Propiedades por el teorema de Green (A, ∫y dA, ∫y² dA…): Gauss-Legendre de 5 puntos, exacto en los tramos
rectos; arcos en trozos de ≤ 15°. Un contorno dentro de otro reemplaza el material de esa zona (región =
interior menos el de los hijos directos); se controla por franjas entre las alturas de quiebre que no haya
cruces ni contornos que se pisen en parte. A* = Σ nᵢ·Aᵢ, ȳ, I* = Σ nᵢ·Iᵢ − A*·ȳ² con n = E/E_ref. σ se evalúa
en las fibras extremas de cada material; τ = V·Q*(y)/(I*·b(y)) con b el ancho real con material a cada altura
y Q* acumulado de arriba hacia abajo (cambio de variable coseno en cada franja: el ancho de un arco crece como
√ en los extremos). Verificado contra las 10 tarjetas del tablero de geometrías (`etapa13/t_geom.js`).
α por material se guarda, pero el cálculo térmico sigue usando el α de la carga.
Plantillas (`js/seccion-plantillas.js`, `SPL`): una por familia (I de alas paralelas, IPN, UPN, C conformado
en frío, angular, tubos) con las medidas de un perfil típico; los radios de acuerdo son arcos exactos, así A e I
coinciden con las tablas (IPE 300, HEB 200, W 310, IPN 100/200/300, UPN 100/200/300/350, L 50×5, tubo 100×5:
diferencias ≤ 0,4 %). En los IPN la cara interior del ala tiene 14 % de pendiente y tf se mide a b/4 del borde;
en los UPN, 8 % con tf a b/2 del dorso hasta h = 300 mm, y 5 % con tf en el medio del ala libre por encima.
El comando V del editor mueve, agrega (en el medio de un lado) o borra vértices de un contorno cerrado.
Piezas separadas: todo lo dibujado se calcula como una sola sección (eje neutro común, Steiner), que es el
modelo simplificado de una viga reticulada o armada cuyas piezas une algo (diagonales, alma, presillas). El
motor cuenta las piezas (contornos de material que se tocan o están uno dentro del otro; lo que flota dentro de
un hueco es otra pieza) y, si hay más de una, el editor y la fila del segmento avisan con una explicación que
compara I* con Σ I propios (piezas sueltas) y recuerda que en el hueco τ = 0. El cálculo no cambia.
Con más de un material o más de una pieza, la tarjeta σ por material (o por pieza) da σ en la fibra más alta y
la más baja de cada grupo y su resultante (σ en el centroide del grupo × A; en una reticulada, la fuerza del
cordón). La lámina dibuja las secciones dibujadas a escala debajo de DATOS, o en la hoja 2 si no entran.

**Filas de segmentos de Flexión** (`fRenderSegs`, flexion-model.js): una fila `.ri.ri-seg` por tramo con
fichas de sección (`fSegType`, con paso de Deshacer), x_f, dimensiones (unidad de sección), E e I, E·I solo
de lectura. La compuesta muestra una miniatura SVG a escala (`fLayThumb`, colores del visor) y una tabla
de capas (dimensiones, E, altura desde el filo inferior); la capa abierta (`fLayOpen`) tiene su editor.
Agregar, quitar, cambiar el tipo o auto-acomodar capas guarda un paso de Deshacer (`fLayAdd`, `fLayDel`,
`fLayType`, `fLayArrange`; los campos usan `fTrackEdit`). `fInitComposite` asigna un `id` a las capas
leídas de un archivo, que no lo traen (sin él no se podían editar ni quitar desde la interfaz).

**E distinto a tracción y a compresión** (`flexion-bimod.js`, objeto `BM`; dic-2026). Solo secciones
simples (rect, rectH, circ, circH, Isym, Tsec, Tinv) con `s.Ec > 0` (`s.E` es E_t). Geometría en franjas
(cosenos en los círculos) integradas con Gauss de 5 puntos. `BM.pure(s, ±1)`: eje neutro de
∫E·(y − y_n) dA = 0 con la zona traccionada abajo (M > 0) o arriba (M < 0), y EI± = ∫E·(y − y_n)² dA.
`BM.state(s, N, M)`: ε(y) = a − κ·y, sistema lineal por zonas iterado hasta que la frontera no cambia;
devuelve σ en las fibras extremas. En `fSolve` el bloque axial va antes que la flexión (N por elemento es
estático, porque con E_t ≠ E_c se exige un solo apoyo con u = 0) y la rigidez de cada elemento es la secante
de energía EIe = ∫M² / ∫M·κ(M, N) (Gauss 5 en el elemento), iterada hasta un cambio relativo < 10⁻¹¹
(máx. 60 pasadas; `fLastSolveData.bimIter`, `bimConv`, aviso si no converge). Los momentos ficticios de
temperatura usan EIe. σ en el visor con `BM.state` (quiebre en el eje neutro); τ = V·Q*/(I*·b) con
`BM.scan` sobre la sección transformada de flexión simple (E ref. E_t, signo de M). Validación:
F-BIM-01…04 (ejercitario y examen de la cátedra, más una referencia independiente en Python).

**Perfil de tabla desde la fila** (dic-2026): ficha «Perfil» en el segmento. Es una sección dibujada con
su receta `s.tpl = { key, vals, rot }` (familia de `SPL`, medidas en mm, pendiente en %, girado 90°);
`fTplApply` rearma los contornos con `SPL.build` (radios como arcos exactos) y un material de `fMats` con
el E del segmento. Validación F-PER-01: IPE 300 con A e I de la tabla del fabricante (53,8 cm², 8356 cm⁴).

**Visor de sección** (`drawFlexSection(x)`, SVG): la sección a escala y, a la misma altura,
σ(y) = N/A − M·(y − ȳ)/I (+ tracción; M > 0 tracciona abajo; en una compuesta σ = n·(…) con I* y A*
transformados, y salta en cada unión) y τ(y) = V·Q(y)/(I·b(y)). Torsión (`drawSectionPanel`) muestra el
círculo y τ(r) = T·r/J (en la compuesta T·r·G/GJ) con el eje r alineado con el radio; Ejes
(`eDrawSectionAt`) muestra σ = N/A, o E·ε por material en una compuesta. Las tres van en la x de la
lectura y al lado de la tabla de máximos en pantallas anchas (`.sec-row`).

**σ por capa** (solo secciones compuestas): `drawFlexSection` pasa a `fRenderCompPanel` (flexion-view.js),
en la misma x del visor, σ = n·(N/A* − M·(y − ȳ)/I*) arriba y abajo de cada capa; la tarjeta
`#fCompPanel`, debajo del visor, muestra E, n, ȳ, M y N, y atajos a |M| máx y a las x de σ máx de
tracción y de compresión (`sigExt`). **Saltos:** si en x M o N tienen dos valores (par, apoyo, carga
puntual; diferencia > 10⁻⁶ del máximo de la viga), el visor dibuja el lado de mayor |M| (la regla de
`M_nodes`) y avisa, y los valores van como izquierda / derecha. El ruido ≤ 10⁻⁶ del máximo se muestra
como 0. Los rótulos del visor no se pisan: los de las uniones y τ máx que no entran pasan a la línea
de datos.

### 4.3 Axial · Ejes (`axial.js → eSolve()`)

- 1 GDL por nodo (u); k = EA/lₑ. Cada segmento se divide en ≈ n elementos, con nodos extra en cargas
  puntuales y bordes de cargas distribuidas, y siempre un nodo en cada unión.
- Secciones rectangular, circular, huecas, compuestas (dos materiales) y variables.
- Cargas puntual, distribuida, triangular y térmica; N = N_bruto − N_térmico después de resolver.
- Uniones entre segmentos (`eIfType`): rígida, **holgura Δ** o **resorte en serie k** (el nodo de la
  unión se desdobla). Holguras también en los extremos (`eGapA`, `eGapB`).
- **Contacto por conjunto activo:** se empieza con todas las holguras abiertas (cada una con un
  resorte débil, 1e-9 de la rigidez menor, para que una pieza suelta no deje el sistema singular); se
  cierran las que se superponen (maestro-esclavo), se abren las cerradas que traccionan y se repite
  hasta que no cambia nada. Si un resorte débil termina tomando carga, la pieza está suelta y se
  informa "Estructura inestable".
- Rigidez dispersa por filas y `bandedSolve`. N, σ y ε exactos en los dos extremos de cada elemento.

### 4.4 Axial · Barras (`axial.js → bSolve()`)

- Armadura plana, 2 GDL por nudo (u, v). Matriz del elemento `EA/L · [c², cs, −c², −cs; …]` con los
  cosenos directores.
- Apoyos por nudo: articulado (`pin`, u = v = 0), móvil horizontal (`rollerH`, v = 0), móvil vertical
  (`rollerV`, u = 0).
- Error de montaje por barra (`bar.delta`, + si la barra es más larga que la distancia entre nudos).
- Temperatura por barra (dic-2026): `bar.DT` (°C, + calienta) y `bar.alpha` (1/°C; sin dato 12·10⁻⁶,
  `bDT`, `bAlpha`). El alargamiento libre α·ΔT·L se suma a ΔL como deformación inicial: fuerzas
  nodales equivalentes ±EA/L·(ΔL + α·ΔT·L) a lo largo de la barra y N = EA/L·(δ − ΔL − α·ΔT·L).
  Validación: A-BT-01 (Ejercitario Axial #10), A-BT-02 (#16, problema 86), A-BT-03 (dilatación libre).
- N y reacciones con |valor| ≤ 10⁻⁹ de la escala de fuerzas (cargas y EA/L·(ΔL + α·ΔT·L)) quedan en 0:
  una dilatación libre daba N ≈ 10⁻¹⁴ kN, que la tolerancia relativa a N máx no veía como ruido.
- Sistema reducido a los GDL libres, `luSolve` denso con control de pivote relativo; reacciones
  R = K·u − F.
- Estado: b + r contra 2n → mecanismo, isostática o hiperestática de grado b + r − 2n.

---

## 5. Convenciones de signo

| Módulo | Magnitud | Positivo |
|---|---|---|
| Torsión | Pares aplicados | Vector según +x (regla de la mano derecha) |
| Torsión | T interno | Vector saliente de la cara del corte |
| Torsión | τ(x) en los diagramas | Con el signo de T (el visor τ(r) lo da en los rótulos) |
| Flexión | P, q · C | Hacia arriba · antihorario |
| Flexión | v · θ | Hacia arriba · antihorario |
| Flexión | V(x) | Suma de fuerzas hacia arriba a la izquierda del corte (dV/dx = q) |
| Flexión | M(x) | Tracciona la fibra inferior (dM/dx = V). En los diagramas M y σ se dibujan con el eje invertido (positivo hacia abajo) |
| Flexión | Carga térmica | La tarjeta muestra ΔT = T_sup − T_inf; con la cara superior más caliente los extremos libres bajan |
| Axial | Cargas, u | Hacia +x (de A hacia B) |
| Barras | Fx, Fy · u, v | Derecha, arriba |
| Todos | N, σ | Tracción |

Las reacciones se muestran en valor absoluto con su sentido (texto o flecha en el esquema).

---

## 6. Interfaz de resultados

- **Segmentos en filas** (Torsión y Ejes): una fila por tramo con el tipo, un resumen y el tramo;
  fichas de sección (Maciza / Hueca / Compuesta + Variable en Torsión; Rect. / Rect. H / Circ. / Circ. H /
  Comp. rect. / Comp. circ. + Variable en Ejes) y los datos. Torsión pide los diámetros en mm (se guardan
  en m) y muestra J (GJ en la compuesta); Ejes muestra A. Las uniones de Ejes van en su propia sección.
  Deshacer guarda primero una edición de campo pendiente antes de otro paso.
- **Perspectiva de los ejes** (Torsión, Ejes y la vista de malla): se miran desde −x, igual que los anillos
  de par. Se ven las caras izquierdas; el extremo derecho de cada tramo es su silueta redondeada. En un
  escalón que baja, la silueta del tramo grueso tapa el arranque del fino; en uno que sube se ve la cara
  (anillo) del grueso con el fino saliendo de ella.
- **Esquemas SVG** por módulo (`tSchemeSVG`, `fSchemeSVG`, `eSchemeSVG`, `bSchemeSVG`): geometría,
  apoyos, cargas, reacciones después de calcular, cotas. Los rótulos se ubican sin superponerse;
  si no entran, el esquema se reintenta con más alto o con rótulos más cortos. La escala en x se toma
  del primer diagrama visible para que esquema y diagramas queden alineados.
- **Diagramas** (`DGChart`): rotulan el máximo absoluto con su x (resaltado), el extremo de signo
  contrario, los extremos no nulos y, si entran, los saltos. Cada diagrama tiene un botón de pantalla
  completa (`DGChart.zoom`): otra copia del diagrama en una caja con desplazamiento, que se acerca
  dibujándola más grande (+ / −, Ctrl + rueda, pellizco, doble clic) y se mueve arrastrando. Casillas **Mostrar** por módulo
  (recordadas en `localStorage`: `mm1_tshow`, `mm1_fshow`, `mm1_eshow`, `mm1_bshow`).
- **Lectura en x** (`lectInit` / `lectRender` / `lectSet` en `shared.js`): manija, puntos notables
  anterior/siguiente, valor de cada diagrama visible en x y botón para fijar el punto en la lámina.
- **Máximos y verificación**: tabla por módulo con reacciones, máximos y su ubicación, y una línea de
  equilibrio calculada aparte a partir de las cargas tal como se ingresaron (Torsión ΣT; Flexión ΣFy,
  ΣM y ΣFx; Ejes ΣF; Barras ΣFx y ΣFy). Verde con ✓ si cierra; rojo con ⚠ si no (el residuo exacto
  está en el texto emergente).
  La ubicación de cada máximo sale de `absMaxAt(vals, xs)` (`shared.js`): valores a menos de 1e-6
  del máximo cuentan como empate y se toma el primero; si el empate cubre un tramo continuo se informa
  el tramo (`fmtXAt` → `x = a … b`). Así la x no depende del redondeo de cada navegador.
  Torsión agrega, con dos o más tramos, τ al principio y al final de cada uno (`a → b`, o un solo
  valor si es constante). Flexión agrega el giro en los apoyos que pueden girar y separa σ máx de
  tracción y de compresión con su fibra (`sigExt`, armado en `flexion-solve.js`); si son iguales
  queda una fila ±. Solo cambia cómo se muestran: los valores calculados son los mismos.
- **Saltos en la lectura**: `lectJumpAt(data, x)` detecta dos puntos con la misma x y la lectura
  muestra `izquierda / derecha`; lo menor que 1e-6 del salto se escribe 0.
- **Celular (≤ 860 px)**: pestañas Datos / Resultados (`mobTab`; en Torsión, con Discretización prendida,
  también Malla), barra inferior con el máximo
  principal, campos de 44 px y Lectura en x fija debajo de las pestañas.

---

## 7. Archivos, autoguardado y enlaces

- **Proyecto (`.json`)**: `*GetProjectData()` / `*ApplyProjectData()` por módulo, con `version` y
  `module`. Undo/Redo usa esas mismas instantáneas (máximo 60; ediciones de campos agrupadas cada
  900 ms).
- **Autoguardado** en `localStorage` al salir o al ocultar la pestaña; se restaura al abrir.
- **Enlace para compartir**: el JSON se comprime con `CompressionStream('deflate')` y va en base64url
  en el `#` de la dirección: `#tz=` Torsión, `#fz=` Flexión, `#az=` Axial. Al abrirlo se cambia de
  módulo y se calcula. Si había un modelo propio autoguardado, se pregunta antes (el anterior queda en
  Deshacer). El mismo enlace va en el QR de la lámina.
- **Ejemplos resueltos** (`ejemplos.js`): 49 casos (25 de Flexión, 10 de Torsión, 14 de Axial), uno por
  cada tipo de ejercicio del inventario (`tests/inventario.md`), agrupados por tipo (`EJ_TIPOS`; campo
  `tipo`, y `src` con la fuente). Los que tienen `bat` son el mismo JSON de `tests/bateria` (se reutilizan sus
  comprobaciones con `BAT(id)` en `casos.js`). Todos en el mismo formato que «Guardar», cada uno con su
  referencia (fórmula cerrada o resolución de la cátedra). Se cargan por el mismo camino que un enlace
  (paso de Deshacer, `*ApplyProjectData`, cambio de módulo, cálculo). Las miniaturas
  son SVG con los colores del tema (`var(--…)`). Los 49 se comprueban en `tests/correr.html`.
- **Validación al importar** (archivos y enlaces): `sanitizeProject()` (ids enteros, texto sin
  caracteres que puedan inyectar código), `validateImport`, `coerceNums`; se rechazan archivos de
  otro módulo; los enlaces se descomprimen hasta 2 MB como máximo.
- **Validación antes de calcular**: `tValidate`, `fValidate`, `eValidate` y los controles de Barras
  dan un mensaje claro en vez de usar valores por defecto; n ≤ 1000 por segmento.
- **Exportar**: PNG de resultados (`exportResultsPNG`), CSV (`toCSV`), impresión (paleta día) y
  lámina A4.

---

## 8. Lámina A4 (`lamina.js`, objeto `LAM`)

- Antes de abrir el diálogo se recalcula el módulo visible, para que datos y resultados salgan del
  mismo cálculo; con un error en los datos no se abre.
- Adaptadores por módulo (`LAM._AD.t | f | e | b`): datos del proyecto para el QR, filas de DATOS y
  RESULTADOS (leídas de las tablas de máximos), diagramas, esquema y, en Barras, las tablas.
- Hoja de 794 × 1123 px (A4 a 96 ppp); marco 20/10/10/10 mm; letras de al menos 2,5 mm (IRAM 4503);
  rótulo de 46 mm con título, logo de la app, alumnos, grupo, **ID de cálculo** (hash FNV de los datos y la versión),
  fecha, versión y QR (corrección M, módulo de 0,42 mm, nunca menos de 0,3 mm). Con más de 4 puntos
  fijados, o diagramas demasiado bajos, la tabla de puntos pasa a una hoja 2. El ancho de DATOS es el
  natural (38–50 %), salvo que otro reparto deje más bajo el bloque más alto de DATOS / RESULTADOS.
- Paletas `papel` (PDF y PNG claro) o `noche` (PDF y PNG oscuro), cambiadas dentro de una sola
  llamada sincrónica para que la pantalla no parpadee.
- Vista previa en el diálogo y **Pantalla completa** (`LAM.zoom`, `zoomFit`, `zoomClose`) con todas
  las hojas; Esc cierra primero la pantalla completa y después el diálogo.
- PNG a 300 ppp con las letras embebidas; PDF vectorial con jsPDF + svg2pdf.js y TTF recortados
  (`assets/fonts/pdf/`): Geist, Geist Mono, osifont y DejaVu Sans para griegas, flechas, ✓ y ⚠.
- Desde una copia local (file:, localhost, redes privadas) el QR apunta a
  `https://mm1fem.netlify.app/`, porque un celular no puede abrir la dirección local.

---

## 9. Validación

- `tests/bateria/*.json`: ejercicios de la cátedra con `_fuente` y `_esperado`. La tabla de
  `tests/bateria/README.md` compara referencia y resultado de la app (errores de 0,000 % en casi todos
  los casos; donde la resolución de la hoja tenía un error, la referencia es la solución exacta).
- Los casos F-FC-* son verificaciones en forma cerrada con 2 a 4 elementos; A-HOL-* cubren holguras.
- `tests/correr.html` + `tests/casos.js`: corredor en el navegador (iframe con la app). Cada comprobación es
  `[magnitud, expresión evaluada en la app, referencia, tolerancia, valor de la app al armar la batería]`;
  las ayudas viven en `__Q` (no pisan nombres de la app). Torsión: se calcula después de un `setTimeout`,
  porque `tApplyProjectData` restituye los K en un `setTimeout(0)`; Flexión con `fSolve()` directo
  (`fSolveUI` usa requestAnimationFrame). 290 comprobaciones (dic-2026: todas bien en Chromium y WebKit).
- La interfaz se prueba de forma automática en Chromium y en WebKit (WebKitGTK, el motor de Safari),
  en escritorio y a ancho de celular: carga de cada caso, cálculo sin errores, mismos resultados en
  ambos motores, enlace, Lectura en x, lámina PNG y PDF (con lectura del QR) y manual. Firefox y los
  celulares reales se prueban a mano.

---

## 10. Dependencias y licencias

| Componente | Versión | Uso | Licencia |
|---|---|---|---|
| jsPDF | 4.2.1 | PDF de la lámina | MIT |
| svg2pdf.js | 2.9.0 | SVG → PDF vectorial | MIT |
| qrcode-generator (Kazuhiko Arase) | 2.0.4 | QR del rótulo | MIT |
| Geist, Geist Mono (Vercel) | 1.9.2 | Letras de la interfaz | SIL OFL 1.1 |
| osifont | lgpl3fe | Rótulos y cotas | GNU LGPL v3 con excepción de fuentes |
| DejaVu Sans (recorte) | — | Caracteres que faltan en el PDF | Licencia Bitstream Vera (cambios DejaVu de dominio público) |

Detalle en `vendor/README.md`, `assets/fonts/README.md` y `assets/fonts/pdf/README.md`.

---

## 11. Cómo agregar un módulo

1. **HTML:** `<div id="moduleXxx" class="main" style="display:none">` con aside y resultados, y un
   botón en `.mod-bar`.
2. **JS:** `js/xxx.js` con estado **con prefijo** propio, solver y render. `axial.js` es la referencia
   para un archivo con submódulos.
3. **main.js:** extender `switchModule()` (mostrar/ocultar, clase activa, redibujo diferido) y llamar
   a `xInit()`; sumar el prefijo en `hdrAction` (`xSaveProject`, `xShareLink`, `xExportPNG`…).
4. **index.html:** `<script src="js/xxx.js">` antes de `lamina.js` y `main.js`.
5. Reutilizar `shared.js` (`parseSci`, `sciField`, `evalExpr`, `luSolve`, `bandedSolve`, `fmtSI`,
   `lectInit`, `createUndoManager`) y, para la lámina, agregar un adaptador en `LAM._AD`.

---

## 12. Historial

- **4.0 (diciembre 2026):** rediseño completo de la interfaz (modo día y noche, letras propias,
  paneles de datos en una columna, esquemas SVG con rótulos sin superposición, diagramas propios en
  lugar de Chart.js, Lectura en x, Máximos y verificación, versión para celular); Axial Barras
  rehecho; enlaces comprimidos; lámina A4 en PDF y PNG con QR; manual nuevo para los tres módulos.
- **3.6 (junio 2026):** módulo Axial (Ejes y Barras), capturas del manual como archivos externos.
