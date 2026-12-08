# Inventario de tipos de ejercicio · qué resuelve MM1 Libre (08-dic-2026)

Objetivo: saber qué ejercicios del curso **no** se pueden resolver con la app, qué funciones faltan,
cuáles valen la pena y cuáles no, y tener **un ejemplo resuelto por cada tipo que sí se resuelve**
(en la galería «Ejemplos» y verificado por `tests/correr.html`).

## Fuentes y método

- **142 PDF** del material de la cátedra: 46 finales, 29 parciales, 26 talleres (TAA), 34 ejercitarios y
  clases (Axial, Torsión, Deflexión y gradiente, Flexión simple, dos materiales, complementario,
  resueltos del Prof. Fuster) y las 6 compilaciones de TP 2025/2026 (isostáticas, hiperestáticas, gradiente).
  878 páginas leídas con texto o con OCR (`tesseract spa`); los TP son manuscritos y se revisaron
  a ojo en hojas de miniaturas. Los libros no se incluyeron.
- Cada ejercicio (o grupo de ejercicios iguales) se clasificó en **184 filas**:

| Estado | Significado | Filas |
|---|---|---|
| **Sí** | se resuelve directo con la app | 80 |
| **A medias** | la app hace el cálculo de fondo; falta un paso a mano (k = EA/L, vueltas × paso, buscar un valor probando, pernos, …) | 54 |
| **No** | falta una función de la app | 30 |
| **Fuera** | es de otro tema (recipientes, estado plano/Mohr, pandeo, Poisson, núcleo central, teoría de falla, pórticos) | 17 |
| Revisar | figura ilegible en el OCR | 3 |

Por fuente: exámenes 107 filas, ejercitarios 73, TP 4 (los TP son casi todos del mismo tipo).
La lista completa está al final (apéndice).

---

## Flexión

| Tipo de ejercicio | Estado | Cómo se hace en la app / qué falta | Ejemplo de la galería |
|---|---|---|---|
| Isostáticas: P, q, triangular, par, voladizos | Sí | directo | f-sa-q, f-sa-p, f-vol-p, f-vol-q, f-volad, f-def, f-tri |
| Hiperestáticas (empotrada-apoyada, biempotrada, continua, con voladizo, con par) | Sí | directo | f-ea-q, f-ee-q, f-cont, f-par, f-hipex |
| Apoyo elástico (resorte vertical, pontones) | Sí | apoyo con k_V | f-grad-res |
| Empotramiento imperfecto (resorte de giro) | Sí | apoyo con k_θ | f-giro |
| Asentamiento de un apoyo | Sí | δ impuesto en el apoyo | f-ase |
| Tensor o cable al que llega la viga (k = EA/L), con ΔT, error de montaje o tornillo | Sí / a medias | resorte con su base corrida δ; **k = EA/L, δ = αΔT·L y δ = n·paso se calculan a mano** | f-tensor, f-torn |
| Vueltas de tornillo para una flecha dada, fuerza para que un punto no baje | A medias | lineal: dos corridas y superposición, o un apoyo con v = 0 que da la fuerza | f-torn |
| Barra rígida colgada de tensores (también los de Axial) | A medias | **truco: E muy grande (EI → ∞) y cada tensor como resorte** | f-rig |
| Gradiente térmico (isostática e hiperestática) | Sí | carga de temperatura T_sup / T_inf | f-gra, f-nt4 |
| Gradiente + resorte (TP de gradiente 2025/2026) | Sí | temperatura + apoyo con k_V | f-grad-res |
| Temperatura uniforme con apoyos fijos (N térmico) | Sí | u = 0 en dos apoyos | f-nt |
| Carga axial en la viga (flexión compuesta) | Sí | carga axial | f-ax |
| Secciones: T, I, perfiles de tabla, dibujadas | Sí | tipos de sección, perfil desde la fila, editor | f-per |
| Dos materiales (sección transformada, n = E/E_ref) | Sí | sección compuesta o dibujada con materiales | f-comp |
| E distinto a tracción y a compresión | Sí | E_c en la fila de la sección | f-bim |
| Rasante, clavos, pernos, uniones pegadas | Sí / a medias | corte de rasante en la sección; **resistencia de cada clavo y su separación, a mano** | — |
| Dimensionar (b, h, «a») o elegir la posición de la sección | A medias | probar medidas (la app da σ y τ al instante) | — |
| ΔT que varía a lo largo de la viga | A medias | por tramos (aproximado) | — |
| Dos vigas unidas por una barra o tensor | A medias | **a mano: la otra viga como resorte (k = 48EI/L³ en el centro de una simple, en serie con el tensor)** | — |
| Flexión oblicua (carga o par inclinado) | **No** | falta la flexión en dos planos | — |
| Resorte o tensor con holgura (tensor que atraviesa la viga, alarma) | **No** | falta contacto en Flexión | — |
| Apoyo fuera del eje (excéntrico) con temperatura | **No** | falta el apoyo con excentricidad | — |
| Viga de altura o ancho variable | **No** | falta sección variable en Flexión | — |
| Viga bimetálica con temperatura (α distinto por material) | **No** | el cálculo térmico usa un solo α | — |
| Viga apoyada sobre una superficie rígida (contacto con un cilindro o un plano) | **No** | contacto unilateral distribuido | — |
| Viga armada, viga + puntal + tirantes | **No** | viga y barras en un mismo modelo | — |
| Pórticos, columnas cortas con carga excéntrica, núcleo central | Fuera | otro tema | — |

## Torsión

| Tipo de ejercicio | Estado | Cómo se hace en la app / qué falta | Ejemplo de la galería |
|---|---|---|---|
| Voladizo macizo o tubo, escalonado, pares puntuales o distribuidos | Sí | directo | t-vol, t-tubo, t-esc, t-dist, t-esc2 |
| Biempotrado (par puntual, uniforme o lineal, maciza + hueca) | Sí | directo | t-bie, t-lin |
| Eje cónico o de sección variable | Sí | tramo variable | t-cono |
| Eje de dos materiales (núcleo + manguito) | Sí | tramo compuesto | t-comp |
| Empotramiento imperfecto en un extremo | Sí | resorte K en A o B | t-cable |
| Cable o barra que sujeta un brazo en el extremo | Sí / a medias | resorte de giro k = EA·r²/L **calculado a mano** | t-cable |
| Resorte de torsión «plegado» (eje interior + tubo unidos en B) | Sí | mismos tramos en serie (el par es el mismo) | — |
| Apuntador o brazo soldado con una carga | Sí | par = carga × brazo, a mano | — |
| Potencia y velocidad (P = T·ω, HP, rpm) | A medias | **el par se calcula a mano** | — |
| Bridas con pernos, pasadores, aplastamiento | A medias | la app da T en el tramo; pernos a mano | — |
| Holgura angular (bridas con juego, empotramiento con juego) | **No** | faltan uniones con holgura en Torsión | — |
| Giro inicial: agujeros desalineados con pasador, barra cortada y apretada | **No** | falta el giro relativo inicial en una unión | — |
| Cables en brazos intermedios (con ΔT) | **No** | falta un resorte de giro en un punto intermedio | — |
| Tren de engranajes (varios ejes acoplados) | **No** | varios ejes en un modelo | — |
| Torsión combinada con flexión, teoría de falla | Fuera | otro tema | — |

## Axial (Ejes y Barras)

| Tipo de ejercicio | Estado | Cómo se hace en la app / qué falta | Ejemplo de la galería |
|---|---|---|---|
| Barra escalonada con cargas, biempotrada | Sí | Ejes | a-esc, a-bie, a-eje |
| Peso propio, fricción distribuida (q uniforme o lineal) | Sí | carga repartida o triangular (q = γA a mano) | a-peso |
| Temperatura, tramos de distinto material entre paredes | Sí | Ejes con ΔT | a-temp |
| Holguras (en un extremo o en una unión), con carga o con ΔT | Sí | holgura Δ | a-hol, a-holT |
| Resorte en una unión | Sí | unión con resorte k | a-res |
| Núcleo + cubierta (dos materiales en paralelo) | Sí | sección compuesta | a-comp |
| Barra cónica o placa ahusada | Sí | tramo variable | a-cono |
| Reticulados: esfuerzos, desplazamiento de un nudo, dirección de u | Sí | Barras | a-arm, a-bar3 |
| Error de montaje, tornillo con vueltas, ΔT en reticulados | Sí | ΔL o ΔT de la barra (ΔL = n·paso a mano) | a-mont, a-bt |
| Barra rígida + tensores (cartel colgado, barra con rosca, peso propio) | A medias | **en Flexión con E muy grande y resortes** (ver f-rig) | f-rig |
| Buscar el ΔT, el Δ o la carga máxima | A medias | lineal: una corrida y escalar | a-bt |
| ΔT que varía a lo largo (ΔT·x³/L³) | A medias | por tramos | — |
| Paralelo con holgura (cilindro y tubo de distinta largura) | **No** | las holguras de Ejes van en serie | — |
| Dos materiales en paralelo con ΔT (α distintos) | **No** | un solo α por carga | — |
| Cilindros entre placas con tornillos, ΔT y vueltas | **No** / a medias | paralelo con δ inicial; con barra rígida + resortes | — |
| Recipientes, Poisson, presión de contacto, pandeo | Fuera | otro tema | — |

---

## Funciones que faltan

Frecuencia = filas del inventario que pasan a «Sí» con la función.

### Valen la pena

Revisadas con Celso el 8-dic-2026 sobre los tableros de diseño (lienzo «MM1 FEM Libre — referencias y direcciones de diseño»). Criterio: el solver **verifica** (el alumno resuelve, carga su respuesta y ve que se cumplen las condiciones del enunciado); no resuelve problemas inversos.

| # | Función | Módulo | Frecuencia | Costo | Decisión |
|---|---|---|---|---|---|
| 1 | **Tensor o puntal en un apoyo**: se define con E, A y L (k = EA/L), sube al techo o baja al piso; «+ δ₀ inicial» (montaje, o α·ΔT·L calculado por el alumno) y «+ tornillo» (n × paso, acorta o alarga). Sin ΔT propio ni holgura | Flexión | ~5 a medias | bajo | Caso: Ejercitario Deflexión 2022 #2 (26,99 vueltas → D sube 2 cm) |
| 2 | **Cuerpo rígido en Barras**: nudos que se mueven juntos (u, v, θ) y barras deformables en cualquier dirección | Axial · Barras | ~10 a medias | medio | Reemplaza al «tramo rígido» de Flexión: con barra rígida el problema es axial. Caso: Ejercitario Axial #7 (v_A = 1,330 mm) |
| 3 | **Uniones en Torsión**: rígida / holgura angular / resorte / giro inicial | Torsión | 6 no | bajo-medio | Igual que las uniones de Ejes |
| 4 | **Extremos de Torsión con holgura Δφ o giro inicial φ₀** (con Empotrado o Resorte) | Torsión | 1-2 no | bajo | Caso: 1F 2019_01 (empotramiento con juego de 0,15°) |
| 5 | **Brazo con uno o más cables** (k = Σ EA·r²/L, δ₀ por cable) | Torsión | 2 no | bajo-medio | Caso: Ejercitario Torsión #3 (dos cabos, uno al techo y otro al piso) |
| 6 | **Resorte con holgura** (contacto; solo empuja o solo tira; avisa si no se cierra) | Flexión | 3 no | medio | Reusa la iteración de contacto de Ejes. Ejercitario Deflexión #4: tensor y resorte en serie, k a mano |
| 7 | **Apoyo excéntrico** con la sección y el punto del apoyo a la vista (eje / cara inferior / cara superior / otro e) | Flexión | 2-3 no | medio | Flexión compuesta: vínculo u = u₀ − e·θ |
| 8 | **Sección variable en Flexión**: solo Rect., Cajón, Circ. y Tubo (macizos o huecos), cada medida con valor inicial y final | Flexión | 2 no | medio | La malla ya admite EI por elemento |
| 9 | **Potencia → par**: P (W, kW, HP, CV) y rpm o Hz | Torsión | 5 a medias | muy bajo | Fuera por ahora: Celso deja de lado los ejercicios de transmisión de potencia |

### No merecen la pena (por ahora)

| Función | Frecuencia | Por qué no |
|---|---|---|
| Flexión oblicua (dos planos) | 7 no | Descartada el 8-dic-2026: necesita I_y en todas las secciones y β en cargas y momentos; mejor como proyecto aparte si algún día |
| α por material en secciones compuestas | 3 no | Descartada el 8-dic-2026: los casos del curso usan un solo α (Complementario #44 parece errata; Axial #8 es en serie y ya sale) |
| Tramo rígido en Flexión | — | Con barra rígida el problema es axial: va como cuerpo rígido en Barras |
| Ayudas para el problema inverso (τ_adm → carga admisible, buscar dimensión, brazo r → δ = φ·r) | ~12 a medias | El alumno resuelve y verifica cargando su resultado |
| Dos vigas unidas por una barra en un mismo modelo | 5 a medias | Se resuelve con la otra viga como resorte (k a mano); un modelo de varias vigas es casi un programa de pórticos |
| Viga + barras (viga armada, puntal y tirantes) | 3 no | Ídem: pórtico/reticulado mixto, poco frecuente |
| Tren de engranajes | 3 no | Relación de pares a mano y cada eje en la app; modelar varios ejes cuesta mucho |
| Contacto con superficies rígidas (cilindro, plano) | 2 no | No lineal geométrico; muy raro |
| Problemas inversos (dimensionar, buscar P, Δ óptimo, vueltas) | ~12 a medias | Son lineales: dos corridas y superposición. Mejor explicarlo en el manual que un «buscar objetivo» |
| ΔT variable a lo largo (lineal, x³) | 2-3 a medias | Por tramos alcanza para el curso |
| Pernos, bridas, clavos, pasadores | ~8 a medias | Fórmulas cortas a mano con lo que da la app (T en el tramo, rasante) |
| Resultante de tensiones en un área parcial de la sección | 2 a medias | Integral a mano con σ(y) de la app |
| Recipientes, estado plano/Mohr, pandeo, Poisson, núcleo central, teoría de falla | 17 fuera | Son otros temas del curso (otros módulos, si algún día) |

---

## Ejemplos de la galería (un tipo, un ejemplo)

La galería pasó de 18 a **49 ejemplos**, agrupados por tipo dentro de cada módulo (`EJ_TIPOS` en
`js/ejemplos.js`). Los 24 que vienen de la batería (campo `bat`) son el mismo JSON de `tests/bateria` y
reutilizan sus comprobaciones; los 7 nuevos (f-rig, f-grad-res, f-comp, t-comp, a-peso, a-comp, a-cono)
se resolvieron a mano con fórmula cerrada y se comprobaron en `tests/correr.html` (290/290).

| Módulo | Tipo | Ejemplos |
|---|---|---|
| Flexión | Isostáticas | f-sa-q, f-sa-p, f-vol-p, f-vol-q, f-volad, f-def (Ejercitario Deflexión #1), f-tri |
| Flexión | Hiperestáticas | f-ea-q, f-ee-q, f-cont, f-par, f-hipex (Ejercitario Deflexión, extra) |
| Flexión | Resortes, tensores y asentamientos | f-giro, f-tensor (#7), f-torn (#5), f-ase, f-rig |
| Flexión | Temperatura | f-gra (#4), f-nt, f-nt4, f-grad-res |
| Flexión | Secciones y materiales | f-bim (Dos materiales #3), f-per, f-comp |
| Flexión | Axial en la viga | f-ax |
| Torsión | Isostáticos | t-vol, t-tubo, t-esc, t-dist, t-esc2 (aula virtual) |
| Torsión | Hiperestáticos | t-bie, t-lin (aula virtual) |
| Torsión | Sección variable y compuesta | t-cono (aula virtual), t-comp |
| Torsión | Resortes y cables | t-cable (aula virtual) |
| Axial | Ejes: tramos en serie | a-esc, a-bie, a-eje (Ejercitario Axial #1), a-peso |
| Axial | Temperatura y holguras | a-temp, a-hol, a-holT (Beer 2.60) |
| Axial | Uniones, compuestas y variables | a-res, a-comp, a-cono |
| Axial | Reticulados (Barras) | a-arm, a-bar3 (#3), a-mont (#9), a-bt (#10) |

---

## Apéndice: clasificación completa

Fuente · ejercicio · módulo (FL Flexión, TO Torsión, AX Axial, MIX varios) · tipo · estado · nota.

| Fuente | Ej. | Mód. | Tipo | Estado | Nota |
|---|---|---|---|---|---|
| 1F 2021_02 | 5 | FL | dos vigas empotradas vinculadas por una barra | **No** | una sola viga |
| 1R 2020 | 2 | FL | viga hiperestática con ΔT uniforme y apoyo descentrado (excéntrico) | **No** | apoyo fuera del eje |
| 2F 2021_02 | 1 | FL | viga de sección variable (ancho y alto variables), resistencia óptima | **No** | sección variable en Flexión |
| 2P 2012 | 3 | FL | viga de dos materiales con carga inclinada en el empotramiento | **No** | oblicua |
| 2P 2018 | 1 | FL | viga empotrada-apoyada con P en plano inclinado 15° | **No** | oblicua |
| 2P 2021_01 | 2 | FL | voladizo de altura variable con temperatura: radio de curvatura | **No** | sección variable |
| 3F 2022_02 | 3 | FL | voladizo con carga inclinada (flexión oblicua) | **No** |  |
| 3T 2020 Ayolas | 1 | FL | viga de dos materiales con carga inclinada en el empotramiento | **No** | oblicua |
| 4P 2020 Ayolas | 2 | FL | voladizo con par inclinado (oblicua) | **No** |  |
| 4T 2021_02 | 1 | FL | sistema con temperaturas arriba y abajo y apoyo B fuera del baricentro | **No** | apoyo excéntrico |
| Ejercitario Complementario | 73 | FL | viga sobre plano rígido que se levanta (contacto) | **No** | contacto unilateral |
| Ejercitario Deflexión | #4 | FL | tensor que atraviesa la viga con resorte y holgura 0,20 cm | **No** | resorte con holgura en Flexión |
| Ejercitario Dos materiales | #1,#10 | FL | viga bimetálica con temperatura (α distintos) | **No** | térmico usa un solo α (no el del material) |
| Ejercitario Dos materiales | #9 | FL | carga inclinada en viga de dos materiales | **No** | oblicua |
| Fuster Flexión 11-52 (resueltos) | varios | FL | viga que se apoya en una fundación cilíndrica rígida / tubo levantado del suelo | **No** | contacto unilateral con superficie |
| 1F 2011 | 2 | FL | viga con aumento uniforme de temperatura, tensión en dirección a-a | A medias | N térmico sí; tensión rotada (Mohr) a mano |
| 1R 2020 | 1 | FL | viga cajón clavada, corte en clavos | A medias | rasante sí; resistencia de clavos a mano |
| 1T 2022_01 | 2 | FL | sistema con carga P desconocida a partir de tensiones medidas | A medias | inverso: probando P |
| 2F 2013 | 2 | FL | viga empotrada-apoyada con carga en plano inclinado + gradiente | A medias | parte vertical sí; oblicua no |
| 2F 2022_01 | P3 | FL | viga AB con barras AD y AC del mismo material | A medias | barra inclinada: resorte equivalente a mano |
| 2P 2010 | 1 | FL | viga AB con gradiente + tornillo en D (tirante) para que quede horizontal | A medias | resorte con δ en D; vueltas = δ/paso a mano |
| 2P 2011 | 1 | FL | viga continua: asiento de apoyos intermedios para anular M | A medias | asentamientos sí; buscar d probando |
| 2P 2011 | 2 | FL | viga con fuerza F para que no haya desplazamiento en un punto | A medias | apoyo con v=0 da la F (reacción) |
| 2P 2012 | 1 | FL | viga con gradiente + tornillo en D para que quede horizontal | A medias | ídem 2P 2010 |
| 2P 2013 | 3 | FL | viga empotrada-apoyada con barra rígida soldada en C (ménsula), gradiente | A medias | carga excéntrica: par equivalente a mano |
| 2P 2016 | 1 | FL | viga E_t ≠ E_c + tensor que atraviesa la viga + resorte con holgura 0,20 cm | A medias | E_t≠E_c sí; resorte con holgura no (contacto) |
| 2P 2020 | 1 | FL | resultante normal en un área de una sección doble T | A medias | σ sí; integral en el área a mano |
| 2P 2022_02 | 3 | FL | viga empotrada-apoyada con q parcial; resultante normal en un área de la sección | A medias | viga sí; fuerza en un área a mano |
| 2R 2012 | 2 | FL | refuerzo de viga con clavos (rasante) | A medias | rasante sí; largo de refuerzo y clavos a mano |
| 2T 2016 | 1 | FL | viga de tablones con tornillos: distribución | A medias | rasante sí |
| 2T 2019_01 | 1 | FL | viga con refuerzo: posición, longitud y clavos | A medias | rasante sí; longitud de refuerzo a mano |
| 2T 2020 | 1 | FL | viga clavada: relación P/F óptima, clavos verticales y horizontales | A medias | rasante sí; clavos a mano |
| 2T 2022_02 | 1 | FL | fuerza total de tensión en una sección (volumen de tensiones) | A medias | a mano |
| 3T 2021_01 | 1 | FL | viga compuesta de madera con clavos: separación | A medias | rasante sí; clavos a mano |
| Ejercitario Complementario | 79-80 | FL | elegir z o I1:I2 para una condición | A medias | inverso |
| Ejercitario Deflexión | #2 | FL | viga con P + tensor vertical con ΔT: vueltas de tornillo para δ_D dado | A medias | resorte con δ; vueltas por tanteo/superposición |
| Ejercitario Deflexión | #5 | FL | alarma: barra de cobre que se dilata y cierra un contacto | A medias | holgura en Flexión; a mano |
| Ejercitario Deflexión | #9 | FL | viga empotrada AB + tensor BC al centro de otra viga simple ED | A medias | ED = resorte k = 48EI/L³ a mano (dos vigas) |
| Ejercitario Flexión simple | #3,#4,#6,#8 | FL | dimensionar b, h o "a" por σ_adm / τ_adm | A medias | inverso: probar dimensiones |
| Ejercitario Flexión simple | #4b | FL | voladizos óptimos (momentos iguales) | A medias | inverso |
| Fuster Flexión 11-52 (resueltos) | varios | FL | calentamiento no uniforme a lo largo (T variable con x) | A medias | ΔT por tramos |
| Fuster Flexión 11-52 (resueltos) | varios | FL | viga empotrada + cabo con tornillo: vueltas para δ_A = 0 | A medias | resorte con δ; inverso lineal |
| Parciales 2020 | 1 | FL | viga simplemente apoyada con par en A y gradiente: deformación de una fibra | A medias | σ en la fibra sí; ε total a lo largo a mano |
| Parciales 2020 | 2 | FL | viga empotrada + tensor BC al medio de otra viga simplemente apoyada | A medias | resorte equivalente: tensor en serie con la viga ED (k a mano) |
| TP Gradiente 2025 | p.18 | FL | viga simple AC + voladizo DE vinculados por barra 2 | A medias | dos vigas: resorte equivalente a mano |
| 1F 2010 | 1 | FL | viga E_t ≠ E_c (E_t/E_c = 3) con gradiente de temperatura | Sí | E_t ≠ E_c |
| 1F 2012 | 2 | FL | viga + varilla acoplada con error de montaje | Sí | resorte k=EA/L con δ |
| 1F 2020 | 3 | FL | empotramiento imperfecto + apoyo fijo + temperatura | Sí |  |
| 1F 2020 Ayolas | 3 | FL | empotramiento imperfecto (resorte de giro) + apoyo fijo + temperatura uniforme | Sí | resorte θ + N térmico |
| 2F 2020 Ayolas | 1 | FL | barra con pasador y resorte torsional, P en el extremo | Sí | apoyo con resorte de giro |
| 2F 2020 Ayolas | 3 | FL | viga de dos materiales: módulo resistente a flexión y torsión | Sí |  |
| 2P 2020 | 2 | FL | sección E_t ≠ E_c: línea neutra y M máximo | Sí | E_t≠E_c |
| 2P 2020 Ayolas | 1 | FL | viga simplemente apoyada con gradiente y carga; deformación de la fibra inferior | Sí |  |
| 2P 2020 Ayolas | 2 | FL | empotramiento imperfecto con carga uniforme | Sí | resorte θ |
| 2P 2022_01 | 2 | FL | barra con pasador y resorte torsional (giro con Mohr) | Sí |  |
| 2T 2012 | 1 | FL | viga ABC con temperaturas distintas arriba y abajo: desplazamiento y LN | Sí | gradiente + N térmico |
| 2T 2020 Ayolas | 1 | FL | viga simplemente apoyada: perfil S reforzado con canal C (sección armada) | Sí | sección dibujada / perfiles |
| 3F 2013 | 3 | FL | viga de tres materiales con asentamiento | Sí | compuesta + δ |
| 3F 2020 Ayolas | 3 | FL | viga ABC con q vertical y P horizontal en el extremo (flexión compuesta) | Sí | carga axial + q |
| 3T 2011 | 2 | FL | voladizo E_t ≠ E_c: posición de la LN | Sí |  |
| 3T 2020 | 1 | FL | viga de dos materiales, P máx en el extremo, σ y τ en A | Sí | compuesta |
| 3T 2021_02 | 1 | FL | viga con voladizo: falla en M, deflexión en C por superposición | Sí |  |
| 3T 2023_01 | 1 | FL | viga circular simplemente apoyada con voladizo: flecha máx y pendiente en C | Sí |  |
| 4P 2020 Ayolas | 3 | FL | máxima flecha, EI constante | Sí |  |
| 4T 2021_01 | 1 | FL | viga continua de dos tramos (reacciones A, B, C, diagramas) | Sí |  |
| 5T 2021_02 | 1 | FL | viga E_t ≠ E_c con gradiente (empotrada-apoyada) | Sí | F-BIM-03 |
| Ejercitario Complementario | 32-36 | FL | hiperestáticas: momento en extremo, empotramiento parcial, asentamiento | Sí | resorte de giro / δ |
| Ejercitario Complementario | 35 | FL | viga sobre pontones (apoyos elásticos) | Sí | resortes verticales |
| Ejercitario Complementario | 58-62 | FL | flechas con resortes y giros máximos | Sí |  |
| Ejercitario Deflexión | #1 | FL | tensiones por variación de temperatura (gradiente) en viga hiperestática | Sí | ΔT sup/inf |
| Ejercitario Deflexión | #3 | FL | deflexión en P por enfriamiento del cable | Sí | resorte con δ = αΔT·L |
| Ejercitario Deflexión | #7 | FL | simple apoyada con M y gradiente: deformación longitudinal | Sí | N térmico / ε_T |
| Ejercitario Deflexión | #8 | FL | temperatura con empotramiento imperfecto en B | Sí | resorte de giro |
| Ejercitario Dos materiales | C1-C8 | FL | sección compuesta (madera+acero, aluminio+latón, plásticos) | Sí | sección compuesta n = E/E_ref |
| Ejercitario Dos materiales | #3 | FL | material bimodular E_t = 1,5 E_c | Sí | E_t ≠ E_c |
| Ejercitario Dos materiales | #4 | FL | viga de dos materiales con extremo elástico que asienta Δ | Sí | compuesta + resorte con δ |
| Ejercitario Flexión simple | C1-C7 | FL | σ = My/I en secciones (T, trapecio, tubo, tiras pegadas) | Sí | Sección + Flexión |
| Ejercitario Flexión simple | #1,#5 | FL | posición más conveniente de la sección (σ_t ≠ σ_c admisibles) | Sí | comparar dos cargas |
| Ejercitario Flexión simple | #7 | FL | represa: viga con carga triangular de agua | Sí | carga lineal |
| Ejercitario Flexión simple | #10-#13 | FL | rasante en uniones clavadas/pegadas | Sí | corte de rasante |
| Fuster Flexión 11-52 (resueltos) | varios | FL | apoyo medio elástico + gradiente | Sí | resorte + ΔT |
| TP Gradiente 2025/2026 | Ej. 2-4 | FL | viga con gradiente T1/T2 + resorte vertical intermedio | Sí | ΔT + resorte |
| TP Hiperestáticas 2025/2026 | varios | FL | empotrada-apoyada, continuas, con voladizo y carga triangular | Sí |  |
| TP Isostáticas 2025/2026 | varios | FL | isostáticas con cargas puntuales, repartidas y momentos | Sí |  |
| Ejercitario Dos materiales | #6 | FL | columna corta compuesta con carga excéntrica | Fuera | flexión compuesta en columna |
| Fuster Flexión 11-52 (resueltos) | varios | FL | marco continuo ABC (pórtico) | Fuera | pórtico |
| 2P 2018 | 2 | FL | sistema: carga q máxima (figura) | Revisar |  |
| 1F 2019_01 | 1 | TO | eje biempotrado: maciza + compuesta (núcleo + lámina), brida remachada, empotramiento con juego angular (holgura) de 0,15° | **No** | holgura angular en Torsión |
| 1F 2020 Ayolas | 2 | TO | tren de engranajes, potencia máxima | **No** | varios ejes acoplados por engranajes; P=Tω a mano |
| 3F 2012 | 1 | TO | sistema de engranajes: dimensionar ejes y giro relativo A-F | **No** | tren de engranajes |
| Ejercitario Complementario | 7 | TO | reductor con potencia y engranajes | **No** | P=Tω y engranajes a mano |
| Ejercitario Torsión | C12 | TO | barra cortada y apretada con giro (pretorsión) | **No** | giro relativo inicial en una unión |
| Ejercitario Torsión | #3 | TO | eje con brazo y cabos (cables) que se enfrían: giro del extremo | **No** | barras deformables unidas al eje |
| Ejercitario Torsión | #4,#12 | TO | tubo sobre barra, agujeros desalineados y pasador (pretorsión) | Fuera | se deja de lado (8-dic-2026) |
| Ejercitario Torsión | #9 | TO | maciza + compuesta con brida y juego angular inicial | **No** | holgura angular |
| Ejercitario Torsión | #11 | TO | bridas con pernos holgados (1,5° de juego) | **No** | holgura angular |
| 1F 2020 | 2 | TO | eje de dos materiales (barra + tubo) con pasador, potencia HP y giro relativo | A medias | P=Tω a mano |
| 2F 2011 | 3 | TO | mecanismo con pasador, potencia (aplastamiento) | A medias | P=Tω y pasador a mano |
| 2R 2010 | 1 | TO | posición de un torsor para igualar τ máx en dos tramos | A medias | directo sí; posición probando |
| 2R 2020 | 2 | TO | eje con m distribuido, refuerzo con tubo G2 desconocido | A medias | directo sí; buscar G2 probando |
| 3F 2013 | 1 | TO | mecanismo que transmite potencia, velocidad angular mínima | A medias | P=Tω a mano |
| Ejercitario Torsión | C13 | TO | acoplamiento por bridas con pernos | A medias | pernos a mano |
| 1F 2012 | 3 | TO | ensamble biempotrado: maciza + hueca con núcleo, brida con pernos | Sí | pernos a mano |
| 1F 2013 | 2 | TO | biempotrado, m distribuido en AB, tramo BC de dos materiales | Sí |  |
| 1F 2018_02 | 3 | TO | empotramiento imperfecto (rigidez torsional) en A, perfecto en B | Sí | resorte en A |
| 1P 2011 | 1 | TO | sistema biempotrado: reacciones, giro, τ | Sí |  |
| 1P 2013 | 3 | TO | torsor distribuido máximo, giro relativo E-F | Sí |  |
| 2F 2012 | 1 | TO | biempotrado, m distribuido, maciza + hueca | Sí |  |
| 2F 2018_02 | 2 | TO | barra de dos materiales: reparto del torsor | Sí |  |
| 2F 2020 | 2 | TO | biempotrado con empotramiento imperfecto en C (k), m uniforme, maciza/hueca | Sí | resorte en C |
| 2F 2022_01 | T4 | TO | eje circular de dos materiales, sección transformada | Sí |  |
| 3F 2022_02 | 2 | TO | eje de dos materiales, voladizo | Sí |  |
| Ejercitario Complementario | 69 | TO | árbol biempotrado mitad hueca | Sí |  |
| Ejercitario Torsión | C1 | TO | eje ahusado biempotrado con T al medio | Sí | cónico |
| Ejercitario Torsión | C2-C3 | TO | par distribuido uniforme o lineal, biempotrado | Sí |  |
| Ejercitario Torsión | C4-C5 | TO | eje compuesto (manguito + núcleo) | Sí |  |
| Ejercitario Torsión | #5 | TO | biempotrado hueco/macizo; apuntador en C que solo indica el giro (δ = 50·φ_C) | Sí | el alumno escala T para τ_máx = 400 y verifica; en c) «óptimo» con τ_CD = τ_máx(ABC) no tiene solución con estos datos |
| Ejercitario Torsión | #6 | TO | biempotrado, empotramiento imperfecto en C | Sí | resorte |
| Ejercitario Torsión | #8 | TO | segmento de área variable | Sí | cónico |
| Ejercitario Torsión | #14 | TO | resorte de torsión: eje interior + tubo unidos en B | Sí | en serie (plegado) |
| 2R 2012 | 1 | AX | paralelo con holgura (cilindro y tubo concéntricos, P hasta cerrar la holgura) | **No** | Ejes: holguras solo en serie |
| Ejercitario Axial | #8 | AX | dos materiales concéntricos con ΔT (α distintos) | **No** | Ejes compuesta: un solo α por carga |
| Ejercitario Axial | #11 | AX | cilindros entre placas con tornillos (paralelo), ΔT y vueltas | **No** | paralelo con tornillos y ΔT: Ejes no; viga rígida + resortes sí con truco |
| 1F 2018_01 | 1 | AX | barra rígida articulada + 2 varillas, temperatura (relación de áreas) | A medias | Flexión con EI enorme y resortes; δ=αΔTL a mano |
| 1P 2018 | 1 | AX | recipiente con placas y pernos apretados (vueltas) | A medias | pernos + cilindro en paralelo con δ inicial; recipiente fuera |
| 1P 2023_01 | 1 | AX | cilindro con presión superficial y carga axial en el perímetro (deformación axial) | A medias | parte axial sí; Poisson/presión no |
| 1T 2017_02 | 1 | AX | cartel rígido colgado de 3 cables, dimensionar para que quede horizontal | A medias | viga rígida + resortes; inverso a mano |
| 1T 2019_01 | 1 | AX | barras horizontales rígidas + barras deformables, máximo ΔT | A medias | viga rígida + resortes con δ térmico |
| 1T 2019_02 | 1 | AX | barra rígida BCD con peso propio + barras AC y DE (DE 1 mm más corta) | A medias | viga rígida + resortes con δ (truco) |
| 1T 2020 | 1 | AX | pilar cónico / pirámide de hormigón con peso propio | A medias | Ejes: cono sí (variable circ); pirámide no; peso propio como q(x) a mano |
| 1T 2021_02 | 1 | AX | armadura que sostiene un cartel rígido que se dilata con ΔT | A medias | cartel rígido = barras muy rígidas con ΔT; o ΔL equivalente |
| 2F 2010 | 1 | AX | bloque rígido colgado de tres alambres, zona de la carga | A medias | viga rígida + resortes (truco) |
| 2F 2011 | 2 | AX | dos barras con error de montaje y temperatura, pandeo inelástico | A medias | montaje y ΔT sí (Barras); pandeo no |
| 2T 2021_01 | 1 | AX | bloques (Poisson en dirección x) y desplazamiento de P | A medias | Poisson fuera |
| Ejercitario Axial | C7 | AX | barra biempotrada con ΔT no uniforme (x³) | A medias | ΔT por tramos (aprox.) |
| Ejercitario Axial | #2 | AX | cartel rígido colgado de 3 cables | A medias | viga rígida + resortes |
| Ejercitario Axial | #7 | AX | barra 1 mm más corta: desplazamiento de A | A medias | según haya barra rígida |
| Ejercitario Axial | #14 | AX | barra rígida B3 apoyada + dos barras (tensores) | A medias | viga rígida + resortes |
| Ejercitario Axial | #15 | AX | barra más corta montada estirando: Δ para capacidad máxima | A medias | Barras ΔL; Δ óptimo probando |
| Ejercitario Axial | #18 | AX | barra rígida BCD con peso propio + DE 1 mm más corta | A medias | viga rígida + resortes |
| Ejercitario Axial | #19 | AX | barra rígida + 3 barras, una con rosca | A medias | viga rígida + resortes con δ |
| 1P 2013 | 1 | AX | tres cuerpos A, B, C con temperatura en A y carga en B (desplazamiento) | Sí | Ejes con ΔT parcial |
| 1P 2014 | 1 | AX | dos bloques con F1, F2 y q, longitud a para distancia constante | Sí | Ejes |
| 1P 2019_01 | 1 | AX | barras AB y BC horizontales: descenso del nudo B | Sí | Barras |
| 1P 2022_01 | 3 | AX | poste con fricción distribuida (q uniforme o lineal) | Sí | Ejes q(x) |
| 1T 2016 | 1 | AX | estructura articulada BCD con P inclinada: ángulo para que la deflexión siga a P | Sí | Barras (A-BAR-03) |
| 1T 2021_01 | 1 | AX | conjunto colgado con peso propio + fuerza distribuida f para llegar al tope (holgura) | Sí | Ejes q(x) + holgura en el extremo |
| 2F 2020 | 1 | AX | estructura articulada BCD con barra de dos materiales | Sí | Barras (E·A equivalente a mano) |
| 2F 2020 Ayolas | 2 | AX | nudo de barras con una más corta (montaje) | Sí | Barras ΔL |
| Ejercitario Axial | C1 | AX | placa ahusada (ancho variable) con P | Sí | Ejes rect. variable |
| Ejercitario Axial | C2 | AX | núcleo de latón + cubierta de acero comprimidos | Sí | Ejes compuesta |
| Ejercitario Axial | C3 | AX | dos varillas con holgura y temperatura (Beer 2.60) | Sí | A-HOL-01 |
| Ejercitario Axial | C4 | AX | grúa pescante: rigidez y deflexión en B | Sí | Barras |
| Ejercitario Axial | C6 | AX | barra escalonada vertical con peso propio y temperatura | Sí | q = γA por tramo a mano |
| Ejercitario Axial | C8 | AX | tres barras de distinto material entre paredes con ΔT | Sí | Ejes |
| Ejercitario Axial | #3 | AX | estructura BCD con P inclinada | Sí | Barras |
| Ejercitario Axial | #4 | AX | reticulado de 3 barras: peso máximo | Sí | Barras |
| Ejercitario Axial | #5 | AX | tornillo: vueltas máximas antes de fallar | Sí | Barras ΔL = n·paso |
| Ejercitario Axial | #10 | AX | sistema articulado con ΔT en la barra 1 | Sí | A-BT-01 |
| Ejercitario Axial | #13 | AX | error de montaje en la barra vertical (capacidad) | Sí | Barras ΔL |
| Ejercitario Axial | #16 | AX | temperatura en armaduras (problemas 80–87) | Sí | A-BT-02 |
| Ejercitario Axial | #17 | AX | fuerzas y temperatura en un sistema de barras | Sí | Barras |
| Ejercitario Axial | #20 | AX | barras con peso propio y tope a pequeña distancia | Sí | Ejes q + holgura |
| Ejercitario Complementario | 66 | AX | nudo sostenido por dos barras | Sí | Barras |
| 1P 2011 | 2 | AX | recipiente + barra con tornillo (vueltas) | Fuera | recipientes |
| 1P 2017 | 1 | AX | tubo que envuelve un cilindro, carga N (contacto lateral) | Fuera | Poisson / presión de contacto |
| 1T 2020 Ayolas | 1 | AX | columna con tirantes a la fundación (estática) | Fuera | estática |
| 1T 2020 Ayolas | 2 | AX | barras 1, 2, 3 iguales sosteniendo una carga: P admisible | Revisar | viga rígida o nudo |
| 1F 2011 | 3 | MIX | barra con cables y torsor (giro nulo) | **No** | combina torsión y axial |
| Ejercitario Complementario | 39 | MIX | viga + puntal + tirantes (armadura combinada) | **No** | viga + barras en un mismo modelo |
| Fuster Flexión 11-52 (resueltos) | varios | MIX | viga armada (viga + tensor inferior + montante) | **No** | viga + barras |
| Ejercitario Axial | #12 | MIX | viga de aluminio + barra de acero + placa rígida + viga hueca | Revisar |  |
| 1F 2010 | 2 | COMB | interacción F-T en fluencia | Fuera |  |
| 2R 2012 | 3 | COMB | eje con polea flexo-torsión, teoría de falla | Fuera | estado combinado |
| 1F 2013 | 3 | OTRO | barras tubulares 3D + pandeo | Fuera |  |
| 1F 2021_02 | 4 | OTRO | dos bloques con temperatura y Mohr | Fuera | estado plano |
| 1P 2020 Ayolas | 1 | OTRO | anillos de pared delgada con holgura y enfriamiento | Fuera | recipientes |
| 2F 2013 | 1 | OTRO | cilindros zunchados con presión y temperatura | Fuera | recipientes |
| 2F 2013 | 3 | OTRO | pilar con riostra, pandeo | Fuera | pandeo |
| 2P 2013 | 1 | OTRO | pilar corto de dos materiales, núcleo central | Fuera | flexión compuesta 2D |
| 2R 2011 | 1 | OTRO | pandeo con temperatura | Fuera |  |
| 2T 2022_01 | 1 | OTRO | carga excéntrica en soporte: núcleo central | Fuera | flexión compuesta 2D |
| 3F 2010 | 1 | OTRO | barras tubulares 3D con pandeo | Fuera |  |
| Ejercitario Complementario | 1-6,47-57 | - | presa, recipientes, estado de esfuerzo, núcleo central | Fuera |  |
