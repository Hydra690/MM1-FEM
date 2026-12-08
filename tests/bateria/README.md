# Batería de ejercicios de la cátedra (04-dic-2026)

Cada JSON se abre en la app (Abrir proyecto). `_fuente` dice de dónde sale y `_esperado` los valores de referencia.
Referencias: respuesta del enunciado o de la resolución, corregida con la solución exacta cuando la resolución tiene un error (ver nota).

| Caso | Magnitud | Referencia | App | Error |
|---|---|---|---|---|
| F-DEF-01 | R_A [kgf] | 230.77 | 230.769 | 0.000 % |
| F-DEF-01 | R_D [kgf] | 769.23 | 769.231 | 0.000 % |
| F-DEF-01 | δ_C [cm] (exacta 3,077; la hoja dice 3,099) | -3.07692 | -3.07692 | 0.000 % |
| F-DEF-01 | δ máx [cm] (hoja 3,99) | 3.99479 | 3.99478 | 0.000 % |
| F-DEF-01 | x de δ máx [cm] (hoja 72,92) | 73.0297 | 72.987 | 0.058 % |
| F-DEF-01 | θ_A [rad] (hoja 0,0818) | 0.0820513 | 0.0820513 | 0.000 % |
| F-HIP-03 | R_A [kgf] | 481.48 | 481.481 | 0.000 % |
| F-HIP-03 | M_A [kgf·cm] | 22222 | 22222.2 | 0.001 % |
| F-HIP-03 | R_C [kgf] | 518.52 | 518.518 | 0.000 % |
| F-GRA-04 | R_B [kgf] | 7500 | 7500 | 0.000 % |
| F-GRA-04 | σ máx [kgf/cm²] | 90 | 90 | 0.000 % |
| F-GRA-04 | τ máx [kgf/cm²] | 2.25 | 2.25 | 0.000 % |
| F-HIP-05 | δ_D [cm] con n = 26,99 (hacia arriba) | 2 | 1.99979 | 0.010 % |
| F-HIP-07 | F en el tensor [kgf] (k total 5185 kgf/cm: reproduce la respuesta, pero no sale de los datos del enunciado 2022; ver F-TEN-05) | 843.07 | 843.123 | 0.006 % |
| F-HIP-07 | σ máx [kgf/cm²] | 687.74 | 687.739 | 0.000 % |
| F-HIP-EX | R_B [kgf] | 9375.55 | 9375.55 | 0.000 % |
| F-HIP-EX | M_A [kgf·cm] | 129427 | 129427 | 0.000 % |
| F-HIP-EX | σ máx [kgf/cm²] | 850 | 850.001 | 0.000 % |
| F-HIP-EX | δ máx [cm] (hoja 0,0319; exacta 0,03199) | 0.0319876 | 0.0319875 | 0.000 % |
| T-AV-01 | τ máx en D [kgf/cm²] (hoja 850; exacto 766,7) | 766.679 | 766.679 | 0.000 % |
| T-AV-01 | T en el tramo d [kgf·cm] (hoja 0,0786 T; exacto 0,1693 T) | 6626 | 6625.98 | 0.000 % |
| T-AV-02 | φ_C [°] (≈ 3°) | 3.00064 | 3.00064 | 0.000 % |
| T-AV-02 | τ en BC [kgf/cm²] | 320 | 320 | 0.000 % |
| T-AV-03 | τ máx [kgf/cm²] | 7.54512 | 7.54512 | 0.000 % |
| T-AV-03 | x de τ máx [cm] | 40 | 40 | 0.000 % |
| T-AV-03 | T en el empotramiento [kgf·cm] | 80000 | 80000 | 0.000 % |
| T-AV-05 | T_A [kgf·cm] | 40 | 40 | 0.000 % |
| T-AV-05 | T_B [kgf·cm] | 80 | 80 | 0.000 % |
| T-AV-05 | φ máx [rad] | 0.000342133 | 0.000341959 | 0.051 % |
| T-AV-05 | x de φ máx [cm] | 92.376 | 90.6667 | 1.850 % |
| A-EJE-01 | σ_AB [kgf/cm²] | -6.366 | -6.3662 | 0.003 % |
| A-EJE-01 | σ_BC [kgf/cm²] | 29.84 | 29.8416 | 0.005 % |
| A-EJE-01 | σ_DE [kgf/cm²] | -50.93 | -50.9296 | 0.001 % |
| A-EJE-01 | δ total [cm] | -0.012494 | -0.0124937 | 0.003 % |
| A-EJE-01 | δ_C [cm] | 0.002785 | 0.00278521 | 0.008 % |
| A-BAR-03 | ángulo de u_C desde la vertical [°] con P a 17,594° (hoja: θ = 22,5°) | -17.594 | -17.6259 | 0.181 % |
| A-BAR-09 | σ_3 [kgf/cm²] (la hoja usa F + = compresión) | -550 | -549.958 | 0.008 % |
| A-BAR-09 | σ_1 [kgf/cm²] | 177.35 | 177.339 | 0.006 % |
| A-BAR-09 | σ_2 [kgf/cm²] | 177.35 | 177.339 | 0.006 % |

## Errores encontrados en las resoluciones (no en la app)

- **F-DEF-01:** δ_C exacta = P·a²·b²/(3EIL) = 3,077 cm; la resolución da 3,099 cm (redondeo).
- **T-AV-01:** la flexibilidad del cable está escrita 10 veces más grande (5,95·10⁻⁵ en vez de 5,95·10⁻⁶ cm/kgf). Con el valor correcto el extremo toma 0,1693 T (no 0,0786 T) y T máx = 43 396 kg·cm (no 39 142).
- **A-BAR-03:** θ = 22,5° no hace que el desplazamiento de C siga a P: las direcciones propias del nudo están a 17,63° (y 72,37°) de la vertical (tan 2φ = 1/√2). La app y un solver independiente coinciden.
- **A-BAR-09:** la resolución toma F positiva como compresión (δ = l·α·ΔT − F·l/AE); en la app σ₃ = −550 (compresión) y σ₁ = σ₂ = +177,35 (tracción): mismas magnitudes.
- **F-HIP-EX:** δ máx = 0,0320 cm en x = 54,6 cm (la resolución da 0,0319 cm en x = 75,41 cm).

## Fórmulas cerradas con malla gruesa (Flexión, 04-dic)

Casos chicos que se resuelven a mano y se corren con 2 a 4 elementos, para que cualquier error de la malla se note.
Al armarlos aparecieron dos errores de la app, ya corregidos:

1. El vector de cargas equivalentes de una carga repartida se integraba con la regla del punto medio (5 tramos), que no es exacta para N_i·q: reacciones y flechas con error ∝ lₑ² (F-FC-01 con 2 elementos: M_A −45,225 en vez de −45,000; voladizo de 3 elementos: flecha 60,705 en vez de 60,750 mm). Ahora: Gauss-Legendre de 5 puntos.
2. M en los nudos salía de la curvatura de Hermite promediada entre elementos: quedaba corrido q·lₑ²/12 y los saltos (par aplicado, empotramiento, resorte rotacional) se promediaban. F-FC-02 con n = 3 (4 elementos) daba M_A −50,64 (exacto −52,50), M = 20,63 en el nudo del par (exacto +48,75 / −11,25) y M_B 1,91 (exacto 0). Ahora: M por equilibrio en cada elemento, con los dos lados de cada nudo, y el máximo dentro del elemento donde V = 0.

| Caso | Magnitud | Exacto | App |
|---|---|---|---|
| F-FC-01 | M_A [kN·m] | −45,000 | −45,000 |
| F-FC-01 | M(3 m) [kN·m] | 22,500 | 22,500 |
| F-FC-01 | M máx [kN·m] en x = 3,75 m | 25,3125 | 25,3125 (x = 3,7500) |
| F-FC-02 | M_A [kN·m] | −52,50 | −52,50 |
| F-FC-02 | M(3⁻) / M(3⁺) [kN·m] | 48,75 / −11,25 | 48,75 / −11,25 |
| F-FC-02 | M extremo [kN·m] en x = 4,875 m | 6,328 | 6,328 |
| F-FC-03 | M_A [kN·m] | −19,2857 | −19,2857 |
| F-FC-04 | M máx [kN·m] en x = L/√3 | 27,7128 | 27,7128 (x = 3,4641) |

## Holguras en Axial (05-dic)

Casos para el cálculo de contacto (se reescribió: ahora itera hasta que ninguna holgura cambia de estado).
A-HOL-01 sale del material de clase; los otros tres se resuelven a mano. A-HOL-04 tiene un tramo que flota
hasta tocar: el cálculo anterior daba u ≈ 10¹³ mm en ese caso.

| Caso | Magnitud | Referencia | App | Error |
|---|---|---|---|---|
| A-HOL-01 | σ aluminio [kgf/cm²] (libro: −116,2 MPa) | -1184.91 | -1184.86 | 0.004 % |
| A-HOL-01 | σ acero [kgf/cm²] (a mano: −290,49 MPa) | -2962.17 | -2962.15 | 0.001 % |
| A-HOL-01 | ΔL aluminio [cm] (libro: 0,363 mm) | 0.0363 | 0.036322 | 0.061 % |
| A-HOL-02 | σ en el tramo cargado [kgf/cm²] (−50 MPa) | -509.858 | -509.858 | 0.000 % |
| A-HOL-02 | u(A) [cm] (= −holgura) | -0.02 | -0.02 | 0.000 % |
| A-HOL-02 | u(B) [cm] (−0,2 − 0,15 mm) | -0.035 | -0.035 | 0.000 % |
| A-HOL-03 | σ en [0; 0,3] [kgf/cm²] (+90 MPa) | 917.745 | 917.745 | 0.000 % |
| A-HOL-03 | σ en [0,3; 1] [kgf/cm²] (−10 MPa) | -101.972 | -101.972 | 0.000 % |
| A-HOL-03 | u en x = 0,3 m [cm] (0,135 mm) | 0.0135 | 0.0135 | 0.000 % |
| A-HOL-04 | σ en [0,3; 1] [kgf/cm²] (−100 MPa) | -1019.72 | -1019.72 | 0.000 % |
| A-HOL-04 | u(A) [cm] (0,48 mm: la barra se corrió sin tocar A) | 0.048 | 0.048 | 0.000 % |
| A-HOL-04 | u(B) [cm] (= holgura de B) | 0.005 | 0.005 | 0.000 % |

## Flexión sin cargas transversales (07-dic)

Antes daban «Todas las cargas tienen valor cero» (o «Agregá al menos una carga»): una carga axial sola y un
asentamiento impuesto sin cargas. Con la misma temperatura arriba y abajo, Flexión ahora avisa que no hay
flexión y que el esfuerzo axial por temperatura se calcula en Axial · Ejes (desde el 08-dic Flexión calcula
N térmico: ver abajo).

| Caso | Magnitud | Exacto | App |
|---|---|---|---|
| F-ASE-01 | R_A [kN] = 12EIΔ/L³ (biempotrada, Δ = 10 mm en B) | 14,815 | 14,815 |
| F-ASE-01 | M_A [kN·m] = 6EIΔ/L² | 44,444 | 44,444 |
| F-AX-01 | N en [0; 3] / [3; 6] [kN] (u = 0 en A) | 50 / 0 | 50 / 0 |
| F-AX-01 | σ máx [MPa] = N/A, en x = 0 … 3 m | 0,625 | 0,625 |
| F-AX-02 | N en [0; 2] / [2; 6] [kN] (u = 0 en A y B) | 40 / −20 | 40 / −20 |

## Flexión con E distinto a tracción y a compresión (07-dic)

El eje neutro sale de ∫E·(y − y_n) dA = 0 y la rigidez depende del signo de M; con N, ε(y) = a − κ·y por
zonas. Las referencias de F-BIM-02 y F-BIM-04 vienen de un programa independiente en Python (mismo modelo,
otra integración); F-BIM-01 y F-BIM-03 son ejercicios de la cátedra.

| Caso | Magnitud | Referencia | App |
|---|---|---|---|
| F-BIM-01 | σ_t / σ_c [kg/cm²] (Ejercitario #3, ménsula con par en la punta) | 1186,53 / −968,80 | 1186,53 / −968,80 |
| F-BIM-01 | flecha en la punta [mm] = ML²/2EI⁺ | 57,526 | 57,526 |
| F-BIM-02 | M_A [kN·m] (biempotrada, T, q = 20 kN/m; con un solo E: −26,667) | −28,178 | −28,178 |
| F-BIM-02 | σ_t / σ_c en x = 0 [MPa] | 12,710 / −52,853 | 12,710 / −52,853 |
| F-BIM-03 | R_B [kgf] (examen 2021_02, empotrada-apoyada con T_sup = 60 °C) | 126,135 | 126,135 |
| F-BIM-03 | σ_t / σ_c [kgf/cm²] (gabarito σ2 / σ1) | 137,551 / −445,716 | 137,551 / −445,716 |
| F-BIM-04 | σ_t / σ_c en la raíz [MPa] (ménsula, N = −200 kN y P = −20 kN) | 3,3511 / −11,2301 | 3,3511 / −11,2301 |
| F-BIM-04 | flecha en la punta [mm] | 2,4006 | 2,4006 |

## Temperatura en Axial · Barras (07-dic)

ΔT y α por barra; el alargamiento libre α·ΔT·L se suma al ΔL de montaje. Referencias resueltas a mano por el
método de las fuerzas (X = N de la barra calentada, Σn²L/EA·X + Σn·α·ΔT·L = 0).

| Caso | Magnitud | Exacto | App |
|---|---|---|---|
| A-BT-01 | σ_1 [kg/cm²] con ΔT_1 = 611,11 °C (Ejercitario Axial #10: ΔT máx = 800·(11/6)/(E·α)) | −800 | −800,00 |
| A-BT-01 | σ_2 / σ_3 [kg/cm²] | −461,88 / −230,94 | −461,88 / −230,94 |
| A-BT-02 | σ_III / σ_I / σ_II [kg/cm²] (Ejercitario Axial #16, problema 86, Δt₃ = 17,3 °C) | −104,10 / 60,10 / −104,10 | −104,10 / 60,10 / −104,10 |
| A-BT-03 | máx \|N\| (isostático, ΔT = 40 °C en todas) | 0 | 0 |
| A-BT-03 | u del apoyo móvil / v del nudo alto [mm] = α·ΔT·r | 2,88 / 0,96 | 2,88 / 0,96 |

- **A-BT-01:** la figura dibuja los apoyos de abajo como triángulos; se tomaron móviles ↔ (si fueran fijos, las
  barras 3 no trabajarían y el resultado sería ΔT = 555,6 °C). Vale la pena confirmarlo con la cátedra.

## Perfil de tabla desde la fila de Flexión (07-dic)

| Caso | Magnitud | Referencia | App |
|---|---|---|---|
| F-PER-01 | A / I del IPE 300 [cm² / cm⁴] (tabla del fabricante) | 53,8 / 8356 | 53,81 / 8356,1 |
| F-PER-01 | v máx [mm] = 5qL⁴/384EI (simplemente apoyada, L = 6 m, q = 10 kN/m) | 10,098 | 10,098 |
| F-PER-01 | σ máx [MPa] = M·c/I | 80,78 | 80,78 |

Además, en la interfaz (sin archivo): HEB 200 da 78,08 cm² / 5696 cm⁴ (tabla 78,1 / 5696), girado 2003 cm⁴
(tabla I_z 2003); UPN 200, 32,18 / 1911 (tabla 32,2 / 1910); caño Ø 114,3 × 5, 17,17 / 256,9 (tabla 17,2 / 257).

## N térmico en Flexión (08-dic)

La temperatura en el baricentro, T(ȳ) = T_inf + (T_sup − T_inf)·ȳ/h, alarga la viga; con u = 0 en dos apoyos
aparece N. Totalmente restringida (empotrada en los dos extremos con u = 0): σ(y) = −E·α·T(y).

| Caso | Magnitud | Exacto | App |
|---|---|---|---|
| F-NT-01 | N [kN] = −EAαΔT (rect. 20 × 40, E 25 GPa, ΔT 30 °C, α 10⁻⁵) | −600 | −600 |
| F-NT-01 | σ [MPa] = −EαΔT; M | −7,5; 0 | −7,5; 0 |
| F-NT-02 | N [kN] = −EAα·T(ȳ) (T, ȳ = 14,808 cm, T_sup 40, T_inf 0) | −1478,4 | −1478,4 |
| F-NT-02 | M [kN·m] = EIα·ΔT/h | 58,203 | 58,203 |
| F-NT-02 | σ arriba / abajo [MPa] = −Eα·T_sup / −Eα·T_inf | −96 / 0 | −96 / 0 |
| F-NT-03 | N [kN] = −EAαΔT·L₁/L (ΔT en media viga) | −400 | −400 |
| F-NT-04 | N (u = 0 solo en A); v(L/2) [mm] = −αΔT·L²/(8h) | 0; −3,125 | 0; −3,125 |


## Tensor con tornillo, cable que se afloja y resorte con holgura (08-dic)

Voladizo del Ejercitario Deflexión 2022 #2 (400 cm, 6 × 20 cm, E 2,1·10⁶ kgf/cm²; tensor en x = 300 cm, L 300 cm,
A 0,15 cm², E 5·10⁶ kgf/cm², δ₀ = α·ΔT·L = 0,15 cm, paso 0,1 cm/vuelta; P = 1000 kgf). A mano con las flexibilidades
del voladizo f_ij = a²(3b − a)/6EI: N = k(P·f_BD − δ₀)/(1 + k·f_BB), k = EA/L = 2500 kgf/cm. Resorte con holgura: voladizo
3 m, 20 × 40 cm, E 25 GPa, k = 2000 kN/m, Δ = 2 mm.

| Caso | Magnitud | Exacto | App |
|---|---|---|---|
| F-TEN-01 | v_D [cm] con n = +26,99 (el ejercitario da 2, sube) | 1,99979 | 1,99979 |
| F-TEN-01 | N tensor [kgf] | 2824,56 | 2824,56 |
| F-TEN-02 | n = −20, cable: N; v_D [cm] = −PL³/3EI; le sobran [cm] | 0; −2,53968; 0,54286 | 0; −2,53968; 0,54286 |
| F-TEN-03 | n = −20, barra: N [kgf]; v_D [cm] | −368,93; −3,13261 | −368,93; −3,13261 |
| F-TEN-04 | puntal al piso, n = +10: N [kgf]; v_D [cm] | −514,56; −1,71271 | −514,56; −1,71271 |
| F-GAP-01 | R_B [kN] = (PL³/3EI − Δ)/(L³/3EI + 1/k); v_B [mm] | 5,67164; −4,83582 | 5,67164; −4,83582 |
| F-GAP-02 | P = 1 kN: R_B; v_B [mm]; faltan [mm] | 0; −0,3375; 1,6625 | 0; −0,3375; 1,6625 |
| F-GAP-03 | espejo (resorte arriba): R_B [kN] | −5,67164 | −5,67164 |
| F-TEN-05 | Deflexión 2022 #4 con los datos del enunciado (tensor y resorte de 10⁵ kg/m en paralelo después de 0,20 cm): N tensor; resorte [kgf] | 980,286; 140,041 | 980,286; 140,041 |
| F-TEN-05 | v_B [cm]; M_A [kgf·cm]; σ máx [kgf/cm²] (doble integración) | −0,340041; −653 084,1; 653,084 | −0,340041; −653 084,1; 653,084 |
