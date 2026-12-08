// ═══════════════════════════════════════════════════════════════
//  EJEMPLOS RESUELTOS — galería de casos típicos del curso
//  Botón «Ejemplos» del encabezado → ventana con miniaturas, filtrada
//  por el módulo en pantalla. Al elegir uno, se carga (lo anterior
//  queda en Deshacer) y se calcula. Cada caso trae la fórmula cerrada
//  con que se verificó (ver tests: los valores de la app coinciden).
//  Formatos: los mismos de «Guardar» (Flexión en SI; Torsión con el par
//  y G en las unidades elegidas; Axial Ejes con fuerzas en las unidades
//  elegidas y longitudes y E en SI; Axial Barras todo en SI).
// ═══════════════════════════════════════════════════════════════

const EJ_FU = { fUnitLen: 'cm', fUnitE: 'GPa', fUnitSpan: 'm', fUnitForce: 'kN', fUnitDefl: 'mm', fUnitStress: 'MPa', fUnitDeltaV: 'mm', fUnitDeltaR: 'mrad' };
const EJ_TU = { tUnitTorque: 'kNm', tUnitG: 'GPa', tUnitStress: 'MPa' };
const EJ_AU = { aUnitForce: 'kN', aUnitLen: 'm', aUnitDim: 'mm', aUnitE: 'GPa', aUnitStress: 'MPa' };
const ejSup  = (id, x, v, u, th) => ({ id, x, restrictV: v, restrictU: u, restrictTheta: th, kV: null, kTheta: null, deltaV: 0, deltaTheta: 0 });
// Tensor al techo (cable): E, A, L en SI; la app arma k = E·A/L
const ejTen  = (id, x, E, A, L, extra = {}) => Object.assign(ejSup(id, x, true, false, false), { ten: Object.assign({ E, A, L, up: true, mode: 'tira', d0: 0, n: 0, paso: 0 }, extra) });
const ejRect = (id, xa, xb) => ({ id, xa, xb, secType: 'rect', b: 0.2, h: 0.4, E: 25e9 });
const ejFlex = (L, loads, supports, segs) => ({ module: 'flexion', segs: segs || [ejRect(1, 0, L)], loads, supports,
  sid: (segs || [1]).length, lid: loads.length, spid: supports.length, n: '10', units: EJ_FU });
const ejTSeg = (id, xa, xb, d, di = 0) => ({ id, xa, xb, d, di, G: 80, G2: 80, composite: false });
const ejTor  = (segs, loads, bc) => ({ module: 'torsion', segs, loads, sid: segs.length, lid: loads.length, n: '40', bc, kA: '', kB: '', units: EJ_TU });
const ejASeg = (id, xa, xb, d) => ({ id, xa, xb, secType: 'circ', variable: false, d, di: 0, E: 200e9 });
const EJ_BAR0 = { nodes: [], bars: [], supports: [], loads: [], bNid: 0, bBid: 0, bSpid: 0, bLid2: 0 };
const ejEje = (segs, loads, bc, extra = {}) => ({ module: 'axial', sub: 'ejes', units: EJ_AU, barras: EJ_BAR0,
  ejes: Object.assign({ segs, loads, eSid: segs.length, eLid: loads.length, bc, gaps: segs.slice(1).map(() => 0), gapA: 0, gapB: 0,
    springs: segs.slice(1).map(() => 0), ifType: segs.slice(1).map(() => 'rig'), n: '20' }, extra) });

// Tipos de ejercicio (secciones de la ventana, en este orden); el inventario completo está en tests/inventario.md
const EJ_TIPOS = {
  flexion: [['iso', 'Isostáticas'], ['hip', 'Hiperestáticas'], ['res', 'Resortes, tensores y asentamientos'], ['tem', 'Temperatura'], ['sec', 'Secciones y materiales'], ['axi', 'Axial en la viga']],
  torsion: [['iso', 'Isostáticos'], ['hip', 'Hiperestáticos'], ['var', 'Sección variable y compuesta'], ['res', 'Resortes y cables']],
  axial:   [['ser', 'Ejes: tramos en serie'], ['tem', 'Temperatura y holguras'], ['uni', 'Uniones, secciones compuestas y variables'], ['bar', 'Reticulados (Barras)']],
};
const SEC_FLEX = 'sección 20 × 40 cm, E = 25 GPa';
const EJEMPLOS = [
  // ── Flexión ──
  { id: 'f-sa-q', mod: 'flexion', tipo: 'iso', title: 'Simplemente apoyada · carga uniforme',
    desc: `L = 6 m · q = 10 kN/m · ${SEC_FLEX}`,
    ref: 'R = qL/2 = 30 kN · M máx = qL²/8 = 45 kN·m · v máx = 5qL⁴/384EI = 6,328 mm',
    data: ejFlex(6, [{ id: 1, tipo: 'dis', xa: 0, xb: 6, val: -10e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 6, true, false, false)]) },
  { id: 'f-sa-p', mod: 'flexion', tipo: 'iso', title: 'Simplemente apoyada · carga puntual al centro',
    desc: `L = 4 m · P = 20 kN en x = 2 m · ${SEC_FLEX}`,
    ref: 'R = P/2 = 10 kN · M máx = PL/4 = 20 kN·m · v máx = PL³/48EI = 1,000 mm',
    data: ejFlex(4, [{ id: 1, tipo: 'pun', x: 2, val: -20e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 4, true, false, false)]) },
  { id: 'f-vol-p', mod: 'flexion', tipo: 'iso', title: 'Voladizo · carga en la punta',
    desc: `L = 3 m · P = 10 kN en el extremo libre · ${SEC_FLEX}`,
    ref: 'M_A = −PL = −30 kN·m · v máx = PL³/3EI = 3,375 mm · θ = PL²/2EI = 1,688 mrad',
    data: ejFlex(3, [{ id: 1, tipo: 'pun', x: 3, val: -10e3 }], [ejSup(1, 0, true, true, true)]) },
  { id: 'f-vol-q', mod: 'flexion', tipo: 'iso', title: 'Voladizo · carga uniforme',
    desc: `L = 3 m · q = 8 kN/m · ${SEC_FLEX}`,
    ref: 'M_A = −qL²/2 = −36 kN·m · v máx = qL⁴/8EI = 3,038 mm',
    data: ejFlex(3, [{ id: 1, tipo: 'dis', xa: 0, xb: 3, val: -8e3 }], [ejSup(1, 0, true, true, true)]) },
  { id: 'f-ea-q', mod: 'flexion', tipo: 'hip', title: 'Empotrada y apoyada · carga uniforme',
    desc: `Hiperestática de grado 1 · L = 6 m · q = 10 kN/m · ${SEC_FLEX}`,
    ref: 'R_B = 3qL/8 = 22,5 kN · M_A = −qL²/8 = −45 kN·m · M máx (+) = 9qL²/128 = 25,31 kN·m en x = 3,75 m',
    data: ejFlex(6, [{ id: 1, tipo: 'dis', xa: 0, xb: 6, val: -10e3 }], [ejSup(1, 0, true, true, true), ejSup(2, 6, true, false, false)]) },
  { id: 'f-ee-q', mod: 'flexion', tipo: 'hip', title: 'Biempotrada · carga uniforme',
    desc: `Hiperestática de grado 2 · L = 6 m · q = 10 kN/m · ${SEC_FLEX}`,
    ref: 'M extremos = −qL²/12 = −30 kN·m · M centro = qL²/24 = 15 kN·m · v máx = qL⁴/384EI = 1,266 mm',
    data: ejFlex(6, [{ id: 1, tipo: 'dis', xa: 0, xb: 6, val: -10e3 }], [ejSup(1, 0, true, true, true), ejSup(2, 6, true, false, true)]) },
  { id: 'f-cont', mod: 'flexion', tipo: 'hip', title: 'Viga continua de dos tramos iguales',
    desc: `2 × 4 m · q = 10 kN/m en todo el largo · ${SEC_FLEX}`,
    ref: 'R_B = 10qL/8 = 50 kN · R_A = R_C = 3qL/8 = 15 kN · M_B = −qL²/8 = −20 kN·m',
    data: ejFlex(8, [{ id: 1, tipo: 'dis', xa: 0, xb: 8, val: -10e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 4, true, false, false), ejSup(3, 8, true, false, false)]) },
  { id: 'f-volad', mod: 'flexion', tipo: 'iso', title: 'Viga con voladizo · carga en la punta',
    desc: `Apoyos en x = 0 y 4 m, voladizo hasta 6 m · P = 10 kN en la punta · ${SEC_FLEX}`,
    ref: 'R_B = P·6/4 = 15 kN ↑ · R_A = −P·2/4 = −5 kN (hacia abajo) · M_B = −P·2 = −20 kN·m',
    data: ejFlex(6, [{ id: 1, tipo: 'pun', x: 6, val: -10e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 4, true, false, false)]) },
  // ── Torsión ──
  { id: 't-vol', mod: 'torsion', tipo: 'iso', title: 'Eje macizo en voladizo · par en el extremo',
    desc: 'Ø 50 mm · L = 1,5 m · T = 2 kN·m · G = 80 GPa',
    ref: 'τ máx = 16T/πd³ = 81,49 MPa · φ = TL/GJ = 61,12 mrad',
    data: ejTor([ejTSeg(1, 0, 1.5, 0.05)], [{ id: 1, tipo: 'pun', x: 1.5, val: 2 }], 'FC') },
  { id: 't-tubo', mod: 'torsion', tipo: 'iso', title: 'Tubo en voladizo · par en el extremo',
    desc: 'Ø 60 / 40 mm · L = 1,5 m · T = 2 kN·m · G = 80 GPa',
    ref: 'J = π(D⁴ − d⁴)/32 · τ exterior = T·R/J = 58,76 MPa · τ interior = 39,18 MPa · φ = TL/GJ = 36,73 mrad',
    data: ejTor([ejTSeg(1, 0, 1.5, 0.06, 0.04)], [{ id: 1, tipo: 'pun', x: 1.5, val: 2 }], 'FC') },
  { id: 't-bie', mod: 'torsion', tipo: 'hip', title: 'Eje biempotrado · par intermedio',
    desc: 'Hiperestático de grado 1 · Ø 60 mm · L = 2 m · T = 3 kN·m en x = 0,8 m',
    ref: 'T_A = T·b/L = 1,8 kN·m · T_B = T·a/L = 1,2 kN·m · τ = 42,44 / 28,29 MPa · φ_C = 14,15 mrad',
    data: ejTor([ejTSeg(1, 0, 2, 0.06)], [{ id: 1, tipo: 'pun', x: 0.8, val: 3 }], 'FF') },
  { id: 't-esc', mod: 'torsion', tipo: 'iso', title: 'Eje escalonado en voladizo · dos pares',
    desc: 'Ø 60 mm (1 m) + Ø 40 mm (0,8 m) · 2 kN·m en x = 1 m y 1 kN·m en la punta',
    ref: 'T = 3 / 1 kN·m · τ = 16T/πd³ = 70,74 / 79,58 MPa · φ punta = Σ TL/GJ = 69,26 mrad',
    data: ejTor([ejTSeg(1, 0, 1, 0.06), ejTSeg(2, 1, 1.8, 0.04)], [{ id: 1, tipo: 'pun', x: 1, val: 2 }, { id: 2, tipo: 'pun', x: 1.8, val: 1 }], 'FC') },
  { id: 't-dist', mod: 'torsion', tipo: 'iso', title: 'Par distribuido uniforme en voladizo',
    desc: 'Ø 50 mm · L = 2 m · t = 1 kN·m/m · G = 80 GPa',
    ref: 'T_A = tL = 2 kN·m · τ máx = 81,49 MPa en el empotramiento · φ punta = tL²/2GJ = 40,74 mrad',
    data: ejTor([ejTSeg(1, 0, 2, 0.05)], [{ id: 1, tipo: 'dis', xa: 0, xb: 2, val: 1 }], 'FC') },
  // ── Axial ──
  { id: 'a-esc', mod: 'axial', tipo: 'ser', title: 'Barra escalonada empotrada · dos cargas',
    desc: 'Ø 40 mm (1 m) + Ø 25 mm (0,8 m) · −50 kN en x = 1 m, +20 kN en la punta · E = 200 GPa',
    ref: 'N = −30 / +20 kN · σ = N/A = −23,87 / +40,74 MPa · δ punta = Σ NL/EA = 0,0436 mm',
    data: ejEje([ejASeg(1, 0, 1, 0.04), ejASeg(2, 1, 1.8, 0.025)], [{ id: 1, tipo: 'pun', x: 1, val: -50 }, { id: 2, tipo: 'pun', x: 1.8, val: 20 }], 'FC') },
  { id: 'a-bie', mod: 'axial', tipo: 'ser', title: 'Barra biempotrada · carga intermedia',
    desc: 'Hiperestática de grado 1 · Ø 30 mm · L = 1,5 m · P = 60 kN en x = 0,5 m',
    ref: 'N = P·b/L = +40 kN y −P·a/L = −20 kN · σ = +56,59 / −28,29 MPa · u_C = 0,1415 mm',
    data: ejEje([ejASeg(1, 0, 1.5, 0.03)], [{ id: 1, tipo: 'pun', x: 0.5, val: 60 }], 'FF') },
  { id: 'a-temp', mod: 'axial', tipo: 'tem', title: 'Barra biempotrada · aumento de temperatura',
    desc: 'Ø 20 mm · L = 1 m · ΔT = +40 °C · α = 12·10⁻⁶ /°C · E = 200 GPa',
    ref: 'σ = −E·α·ΔT = −96 MPa · N = σ·A = −30,16 kN',
    data: ejEje([ejASeg(1, 0, 1, 0.02)], [{ id: 1, tipo: 'temp', xa: 0, xb: 1, alpha: 12e-6, DT: 40, alphaUnit: 'micro' }], 'FF') },
  { id: 'a-hol', mod: 'axial', tipo: 'tem', title: 'Holgura que se cierra',
    desc: 'Ø 30 mm · L = 1 m · P = 100 kN en x = 0,5 m · holgura de 0,2 mm en B',
    ref: 'Libre: δ = Pa/EA = 0,354 mm > 0,2 → toca · R_B = (Pa − Δ·EA)/L = 21,73 kN · R_A = 78,27 kN',
    data: ejEje([ejASeg(1, 0, 1, 0.03)], [{ id: 1, tipo: 'pun', x: 0.5, val: 100 }], 'FF', { gapB: 0.0002 }) },
  { id: 'a-arm', mod: 'axial', tipo: 'bar', title: 'Armadura de dos barras · carga en el nudo',
    desc: 'Apoyos articulados a 4 m · nudo a 1,5 m de altura · P = 30 kN · A = 5 cm² · E = 200 GPa',
    ref: 'N = −P/(2 sen θ) = −25 kN (compresión) · σ = −50 MPa · R_y = 15 kN · R_x = 20 kN',
    data: { module: 'axial', sub: 'barras', units: Object.assign({}, EJ_AU, { aUnitLen: 'cm' }),
      ejes: { segs: [], loads: [], eSid: 0, eLid: 0, bc: 'FF', gaps: [], gapA: 0, gapB: 0, springs: [], ifType: [] },
      barras: { nodes: [{ id: 1, x: 0, y: 0 }, { id: 2, x: 2, y: 1.5 }, { id: 3, x: 4, y: 0 }],
                bars: [{ id: 1, nA: 1, nB: 2, E: 200e9, A: 5e-4, delta: 0 }, { id: 2, nA: 3, nB: 2, E: 200e9, A: 5e-4, delta: 0 }],
                supports: [{ id: 1, nodeId: 1, type: 'pin' }, { id: 2, nodeId: 3, type: 'pin' }],
                loads: [{ id: 1, nodeId: 2, Fx: 0, Fy: -30e3 }], bNid: 3, bBid: 2, bSpid: 2, bLid2: 1 } } },
  // ── Un ejemplo por tipo de ejercicio (inventario de dic-2026, tests/inventario.md) ──
  //    bat: el mismo caso que tests/bateria (las comprobaciones se reutilizan)
  { id: 'f-def', bat: 'F-DEF-01', mod: 'flexion', tipo: 'iso', title: "Viga simple · carga puntual fuera del centro",
    desc: "L = 130 cm · P = 1000 kgf a 100 cm de A · sección 0,3 × 10 cm · E = 3·10⁵ kgf/cm²",
    ref: "R_A = 230,77 kgf · R_D = 769,23 kgf · δ_C = Pa²b²/3EIL = 3,077 cm · δ máx = 3,995 cm",
    src: "Ejercitario Deflexión (semana 9) #1",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":1.3,"secType":"rect","b":0.003,"h":0.1,"E":29419950000.0}],"loads":[{"tipo":"pun","x":1.0,"val":-9806.65,"id":1}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":1.3,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"500","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-tri', bat: 'F-FC-04', mod: 'flexion', tipo: 'iso', title: "Simplemente apoyada · carga triangular",
    desc: "L = 6 m · q de 0 a 12 kN/m · sección 20 × 40 cm, E = 25 GPa",
    ref: "R_A = wL/6 = 12 kN · M máx = wL²/9√3 = 27,71 kN·m en x = L/√3 = 3,464 m",
    src: "Fórmula cerrada",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":6.0,"secType":"rect","b":0.2,"h":0.4,"E":25000000000.0}],"loads":[{"tipo":"tri","xa":0,"xb":6.0,"va":0,"vb":-12000.0,"id":1}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":6.0,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"4","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-par', bat: 'F-FC-02', mod: 'flexion', tipo: 'hip', title: "Empotrada y apoyada · carga uniforme y un par",
    desc: "L = 6 m · q = 10 kN/m · par antihorario de 60 kN·m en x = 3 m · 20 × 40 cm, E = 25 GPa",
    ref: "M_A = −52,5 kN·m · R_B = 11,25 kN · M salta de 48,75 a −11,25 kN·m en el par",
    src: "Fórmula cerrada",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":6.0,"secType":"rect","b":0.2,"h":0.4,"E":25000000000.0}],"loads":[{"tipo":"mom","x":3.0,"val":60000.0,"id":1},{"tipo":"dis","xa":0,"xb":6.0,"val":-10000.0,"id":2}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":6.0,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":2,"spid":2,"n":"3","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-hipex', bat: 'F-HIP-EX', mod: 'flexion', tipo: 'hip', title: "Empotrada con voladizo · carga uniforme",
    desc: "Empotrada en A, apoyo en B a 100 cm, voladizo de 30 cm · q = 126,3 kgf/cm · sección 9,14 × 10 cm · E = 2·10⁶ kgf/cm²",
    ref: "R_B = 9375,6 kgf · M_A = 129 427 kgf·cm · σ máx = 850 kgf/cm² · δ máx = 0,0320 cm",
    src: "Ejercitario Deflexión (semana 9), ejercicio extra",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":1.3,"secType":"rect","b":0.09136,"h":0.1,"E":196133000000.0}],"loads":[{"tipo":"dis","xa":0,"xb":1.3,"val":-123828.56955,"id":1}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":1.0,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"500","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-giro', bat: 'F-FC-03', mod: 'flexion', tipo: 'res', title: "Empotramiento imperfecto (resorte de giro)",
    desc: "L = 6 m · q = 10 kN/m · resorte de giro k_θ = 10 000 kN·m/rad en A, apoyo móvil en B · 20 × 40 cm",
    ref: "M_A = (qL³/24EI)/(1/k_θ + L/3EI) = −19,29 kN·m · θ_A = M_A/k_θ = 1,929 mrad",
    src: "Fórmula cerrada",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":6.0,"secType":"rect","b":0.2,"h":0.4,"E":25000000000.0}],"loads":[{"tipo":"dis","xa":0,"xb":6.0,"val":-10000.0,"id":1}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":10000000.0,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":6.0,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"3","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-tensor', bat: 'F-TEN-05', mod: 'flexion', tipo: 'res', title: "Voladizo con tensor y resorte con holgura",
    desc: "L = 125 cm, 15 × 20 cm, E = 8·10⁵ kgf/cm² · q = 90 kgf/cm · M₀ = 9·10⁴ kgf·cm en B · el tensor (E = 7·10⁵, A = 1 cm², L = 100 cm) atraviesa la viga y toma el resorte de abajo (k = 10⁵ kg/m), a 0,20 cm de la viga: dos apoyos en B, el tensor con δ₀ = +0,20 cm y «solo tira» y el resorte con holgura de 0,20 cm",
    ref: "Doble integración: R = (qL⁴/8EI + M₀L²/2EI − Δ)/(L³/3EI + 1/(k_t + k_r)) = 1120,3 kgf · N tensor = 980,3 kgf · resorte = 140,0 kgf · σ máx = 653,1 kgf/cm². La respuesta del ejercitario (843,1 kgf) no sale con estos datos",
    src: "Ejercitario Deflexión 2022 #4 (resuelto a mano con los datos del enunciado)",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":1.25,"secType":"rect","b":0.15,"h":0.2,"E":78453200000.0}],"loads":[{"id":1,"tipo":"dis","xa":0,"xb":1.25,"val":-88259.84999999999},{"id":2,"tipo":"mom","x":1.25,"val":-8825.985}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0,"deltaTheta":0},{"id":2,"x":1.25,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0,"deltaTheta":0,"ten":{"E":68646550000.0,"A":0.0001,"L":1.0,"up":true,"mode":"tira","d0":0.002,"n":0,"paso":0}},{"id":3,"x":1.25,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":980665.0,"kTheta":null,"deltaV":0,"deltaTheta":0,"gap":{"d":0.002,"side":"baja"}}],"sid":1,"lid":2,"spid":3,"n":"40","units":{"fUnitLen":"cm","fUnitE":"kgcm2","fUnitSpan":"cm","fUnitForce":"kgf","fUnitDefl":"mm","fUnitStress":"kgcm2","fUnitDeltaV":"cm","fUnitDeltaR":"mrad"}} },
  { id: 'f-torn', bat: 'F-HIP-05', mod: 'flexion', tipo: 'res', title: "Tensor con tornillo: flecha impuesta en el extremo",
    desc: "Empotrada en A, L = 4 m, 6 × 20 cm · tensor al techo en x = 3 m: E = 5·10⁶ kgf/cm², A = 0,15 cm², L = 300 cm, δ₀ = α·ΔT·L = 0,15 cm, n = +26,99 vueltas de 0,1 cm · P = 1000 kgf en D",
    ref: "Con n = 26,99 vueltas (aprieta 2,699 cm) el extremo D sube 2 cm · N = 2825 kgf",
    src: "Ejercitario Deflexión (semana 9) #5 (#2 en la edición 2022)",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":4,"secType":"rect","b":0.06,"h":0.2,"E":205939650000.0}],"loads":[{"id":1,"tipo":"pun","x":4,"val":-9806.65}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0,"deltaTheta":0},{"id":2,"x":3,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0,"deltaTheta":0,"ten":{"E":490332500000.0,"A":1.5e-05,"L":3,"up":true,"mode":"tira","d0":0.0015,"n":26.99,"paso":0.001}}],"sid":1,"lid":1,"spid":2,"n":"40","units":{"fUnitLen":"cm","fUnitE":"kgcm2","fUnitSpan":"cm","fUnitForce":"kgf","fUnitDefl":"mm","fUnitStress":"kgcm2","fUnitDeltaV":"cm","fUnitDeltaR":"mrad"}} },
  { id: 'f-holg', mod: 'flexion', tipo: 'res', title: "Voladizo con resorte y holgura",
    desc: "L = 3 m · P = 20 kN en la punta · resorte k = 2000 kN/m debajo de la punta, a Δ = 2 mm · 20 × 40 cm, E = 25 GPa",
    ref: "La holgura se cierra: R_B = (PL³/3EI − Δ)/(L³/3EI + 1/k) = 5,672 kN · v = 4,836 mm",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":3,"secType":"rect","b":0.2,"h":0.4,"E":25000000000.0}],"loads":[{"id":1,"tipo":"pun","x":3,"val":-20000.0}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0,"deltaTheta":0},{"id":2,"x":3,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":2000000.0,"kTheta":null,"deltaV":0,"deltaTheta":0,"gap":{"d":0.002,"side":"baja"}}],"sid":1,"lid":1,"spid":2,"n":"20","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-ase', bat: 'F-ASE-01', mod: 'flexion', tipo: 'res', title: "Biempotrada · asentamiento de un apoyo",
    desc: "L = 6 m · B baja 10 mm · sin cargas · 20 × 40 cm, E = 25 GPa",
    ref: "V = 12EIΔ/L³ = 14,815 kN · M = 6EIΔ/L² = 44,444 kN·m",
    src: "Fórmula cerrada",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":6.0,"secType":"rect","b":0.2,"h":0.4,"E":25000000000.0}],"loads":[],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0,"deltaTheta":0},{"id":2,"x":6,"restrictV":true,"restrictU":false,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":-0.01,"deltaTheta":0}],"sid":1,"lid":0,"spid":2,"n":"10","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-gra', bat: 'F-GRA-04', mod: 'flexion', tipo: 'tem', title: "Empotrada y apoyada · gradiente térmico",
    desc: "L = 5 m · T_sup = 50 °C, T_inf = −10 °C · α = 2·10⁻⁵ · sección 100 × 50 cm · E = 10⁵ kgf/cm²",
    ref: "R_B = 3EI·αΔT/(2hL) = 7500 kgf · σ máx = 90 kgf/cm² · τ máx = 2,25 kgf/cm²",
    src: "Ejercitario Deflexión (semana 9) #4 (#1 en la edición 2022)",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":5.0,"secType":"rect","b":1.0,"h":0.5,"E":9806650000.0}],"loads":[{"tipo":"temp","xa":0,"xb":5.0,"T_inf":-10,"T_sup":50,"alpha":2e-05,"id":1}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":5.0,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"500","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-nt', bat: 'F-NT-01', mod: 'flexion', tipo: 'tem', title: "Biempotrada · aumento uniforme de temperatura",
    desc: "L = 5 m · ΔT = +30 °C arriba y abajo · α = 10⁻⁵ · u = 0 en los dos apoyos · 20 × 40 cm, E = 25 GPa",
    ref: "N = −EAαΔT = −600 kN · σ = −7,5 MPa en toda la sección · M = 0",
    src: "Fórmula cerrada",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":5.0,"secType":"rect","b":0.2,"h":0.4,"E":25000000000.0}],"loads":[{"id":1,"tipo":"temp","xa":0,"xb":5.0,"T_inf":30,"T_sup":30,"alpha":1e-05}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":5.0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"20","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-nt4', bat: 'F-NT-04', mod: 'flexion', tipo: 'tem', title: "Simplemente apoyada · gradiente sin esfuerzos",
    desc: "L = 5 m · T_sup = 0, T_inf = 40 °C · α = 10⁻⁵ · 20 × 40 cm: se alarga y se curva libremente",
    ref: "N = 0 · M = 0 · v(L/2) = −αΔT·L²/8h = −3,125 mm",
    src: "Fórmula cerrada",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":5.0,"secType":"rect","b":0.2,"h":0.4,"E":25000000000.0}],"loads":[{"id":1,"tipo":"temp","xa":0,"xb":5.0,"T_inf":40,"T_sup":0,"alpha":1e-05}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":5.0,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"20","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-bim', bat: 'F-BIM-01', mod: 'flexion', tipo: 'sec', title: "E distinto a tracción y a compresión",
    desc: "Voladizo de 2 m · par M = 2,4·10⁶ kg·cm en la punta · sección 15 × 30 cm · E_t = 1,5 E_c",
    ref: "σ_t = 1186,5 kg/cm² · σ_c = −968,8 kg/cm² · flecha = ML²/2EI = 57,53 mm",
    src: "Ejercitario Viga de dos materiales #3",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":2.0,"secType":"rect","b":0.15,"h":0.3,"E":30000000000.0,"Ec":20000000000.0}],"loads":[{"id":1,"tipo":"mom","x":2.0,"val":235359.6}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":true,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":1,"n":"4","units":{"fUnitLen":"cm","fUnitE":"kgcm2","fUnitSpan":"m","fUnitForce":"kgf","fUnitDefl":"mm","fUnitStress":"kgcm2","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-per', bat: 'F-PER-01', mod: 'flexion', tipo: 'sec', title: "Perfil IPE 300 de tabla · carga uniforme",
    desc: "L = 6 m · q = 10 kN/m · IPE 300 elegido desde la fila (A = 53,8 cm², I = 8356 cm⁴) · E = 200 GPa",
    ref: "v máx = 5qL⁴/384EI = 10,10 mm · σ máx = M·c/I = 80,78 MPa",
    src: "Tabla del fabricante",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":6.0,"secType":"drawn","E":200000000000.0,"tpl":{"key":"Ipar","vals":{"h":300,"b":150,"tw":7.1,"tf":10.7,"r":15},"rot":false},"contours":[]}],"loads":[{"tipo":"dis","xa":0,"xb":6.0,"val":-10000.0,"id":1}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0},{"id":2,"x":6.0,"restrictV":true,"restrictU":false,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0.0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"4","units":{"fUnitLen":"mm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 'f-ax', bat: 'F-AX-02', mod: 'flexion', tipo: 'axi', title: "Carga axial en la viga · dos apoyos fijos",
    desc: "L = 6 m · P axial = 60 kN en x = 2 m · u = 0 en los dos apoyos · 20 × 40 cm, E = 25 GPa",
    ref: "N = P·b/L = +40 kN (tracción) y −P·a/L = −20 kN (compresión)",
    src: "Fórmula cerrada",
    data: {"module":"flexion","segs":[{"id":1,"xa":0,"xb":6.0,"secType":"rect","b":0.2,"h":0.4,"E":25000000000.0}],"loads":[{"id":1,"tipo":"axial","x":2.0,"val":60000.0}],"supports":[{"id":1,"x":0,"restrictV":true,"restrictU":true,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0,"deltaTheta":0},{"id":2,"x":6,"restrictV":true,"restrictU":true,"restrictTheta":false,"kV":null,"kTheta":null,"deltaV":0,"deltaTheta":0}],"sid":1,"lid":1,"spid":2,"n":"10","units":{"fUnitLen":"cm","fUnitE":"GPa","fUnitSpan":"m","fUnitForce":"kN","fUnitDefl":"mm","fUnitStress":"MPa","fUnitDeltaV":"mm","fUnitDeltaR":"mrad"}} },
  { id: 't-esc2', bat: 'T-AV-02', mod: 'torsion', tipo: 'iso', title: "Eje escalonado · dos pares",
    desc: "Ø 8,73 cm (4,5 m) + Ø 5 cm (1,5 m) · pares de 235,6 y 78,5 kgf·m · G = 8,4·10⁵ kgf/cm²",
    ref: "φ_C ≈ 3,00° · τ en BC = 320 kgf/cm²",
    src: "Torsión, ejercicios resueltos (aula virtual)",
    data: {"module":"torsion","segs":[{"xa":0,"xb":4.5,"d":0.0873,"di":0,"G":840000.0,"G2":300000.0,"composite":false,"id":1},{"xa":4.5,"xb":6.0,"d":0.05,"di":0,"G":840000.0,"G2":300000.0,"composite":false,"id":2}],"loads":[{"tipo":"pun","x":4.5,"val":235.61944901923448,"id":1},{"tipo":"pun","x":6.0,"val":78.53981633974483,"id":2}],"sid":2,"lid":2,"n":"30","bc":"FC","kA":"","kB":"","units":{"tUnitTorque":"kgfm","tUnitG":"kgcm2","tUnitStress":"kgcm2"}} },
  { id: 't-lin', bat: 'T-AV-05', mod: 'torsion', tipo: 'hip', title: "Biempotrado · par distribuido lineal",
    desc: "L = 160 cm · t de 0 a 1,5 kgf·m/m · Ø 5,34 cm · G = 9·10⁴ kgf/cm²",
    ref: "T_A = tL/6 = 40 kgf·cm · T_B = tL/3 = 80 kgf·cm · φ máx en x = L/√3",
    src: "Torsión, ejercicios resueltos (aula virtual)",
    data: {"module":"torsion","segs":[{"xa":0,"xb":1.6,"d":0.0534284436030513,"di":0,"G":90000.0,"G2":30000.0,"composite":false,"id":1}],"loads":[{"tipo":"tri","xa":0,"xb":1.6,"va":0,"vb":1.5,"id":1}],"sid":1,"lid":1,"n":"30","bc":"FF","kA":"","kB":"","units":{"tUnitTorque":"kgfm","tUnitG":"kgcm2","tUnitStress":"kgcm2"}} },
  { id: 't-cono', bat: 'T-AV-03', mod: 'torsion', tipo: 'var', title: "Eje cónico · par distribuido",
    desc: "L = 80 cm · Ø de 40 a 20 cm · t = 1000 kgf·m/m uniforme · G = 8·10⁵ kgf/cm²",
    ref: "T en el empotramiento = 80 000 kgf·cm · τ máx = 7,545 kgf/cm² en x = 40 cm",
    src: "Torsión, ejercicios resueltos (aula virtual)",
    data: {"module":"torsion","segs":[{"xa":0,"xb":0.8,"d":0.4,"d2":0.2,"di":0,"G":800000.0,"G2":300000.0,"composite":false,"id":1}],"loads":[{"tipo":"dis","xa":0,"xb":0.8,"val":1000,"id":1}],"sid":1,"lid":1,"n":"40","bc":"FC","kA":"","kB":"","units":{"tUnitTorque":"kgfm","tUnitG":"kgcm2","tUnitStress":"kgcm2"}} },
  { id: 't-cable', bat: 'T-AV-01', mod: 'torsion', tipo: 'res', title: "Eje con un cable en el extremo (resorte)",
    desc: "Ø 6 cm (110 cm) + Ø 4 cm (80 cm) · T = 391,4 kgf·m en x = 100 cm · el cable que sujeta el brazo en B entra como resorte de giro k = EA·r²/L",
    ref: "El cable toma 0,1693 T = 6626 kgf·cm · τ máx en D = 766,7 kgf/cm² (la hoja da 850 por un error de 10× en la flexibilidad del cable)",
    src: "Torsión, ejercicios resueltos (aula virtual)",
    data: {"module":"torsion","segs":[{"xa":0,"xb":1.1,"d":0.06,"di":0,"G":800000.0,"G2":304000.0,"composite":false,"id":1},{"xa":1.1,"xb":1.9,"d":0.04,"di":0,"G":800000.0,"G2":304000.0,"composite":false,"id":2}],"loads":[{"tipo":"pun","x":1.0,"val":391.42,"id":1}],"sid":2,"lid":1,"n":"30","bc":"FS","kA":"","kB":"13440.0","units":{"tUnitTorque":"kgfm","tUnitG":"kgcm2","tUnitStress":"kgcm2"}} },
  { id: 'a-eje', bat: 'A-EJE-01', mod: 'axial', tipo: 'ser', title: "Barra escalonada con cuatro cargas",
    desc: "Ø 10, 8, 8 y 5 cm · cargas de −2000, +1500, +1000 y −1000 kgf · E = 2·10⁵ kgf/cm²",
    ref: "σ_AB = −6,37 · σ_BC = 29,84 · σ_DE = −50,93 kgf/cm² · δ total = −0,0125 cm",
    src: "Ejercitario Axial #1",
    data: {"module":"axial","sub":"ejes","ejes":{"segs":[{"id":1,"xa":0.0,"xb":1.0,"secType":"circ","variable":false,"d":0.1,"di":0,"E":19613300000.0},{"id":2,"xa":1.0,"xb":1.4000000000000001,"secType":"circ","variable":false,"d":0.08,"di":0,"E":19613300000.0},{"id":3,"xa":1.4000000000000001,"xb":1.8,"secType":"circ","variable":false,"d":0.08,"di":0,"E":19613300000.0},{"id":4,"xa":1.8,"xb":2.4,"secType":"circ","variable":false,"d":0.05,"di":0,"E":19613300000.0}],"loads":[{"id":1,"tipo":"pun","x":1.0,"val":-2000},{"id":2,"tipo":"pun","x":1.4,"val":1500},{"id":3,"tipo":"pun","x":1.8,"val":1000},{"id":4,"tipo":"pun","x":2.4,"val":-1000}],"eSid":4,"eLid":4,"bc":"FC","gaps":[0,0,0],"gapA":0,"gapB":0,"springs":[0,0,0],"ifType":["rig","rig","rig"]},"barras":{"nodes":[],"bars":[],"supports":[],"loads":[],"bNid":0,"bBid":0,"bSpid":0,"bLid2":0},"units":{"aUnitForce":"kgf","aUnitLen":"cm","aUnitDim":"mm","aUnitE":"kgf/cm2","aUnitStress":"kgf/cm2"}} },
  { id: 'a-holT', bat: 'A-HOL-01', mod: 'axial', tipo: 'tem', title: "Holgura que se cierra por temperatura",
    desc: "Aluminio 40 × 50 mm (300 mm) + acero 20 × 40 mm (250 mm) · holgura de 0,5 mm · ΔT = +120 °C",
    ref: "σ_al = −116,2 MPa · σ_ac = −290,5 MPa · ΔL_al = 0,363 mm",
    src: "Beer y Johnston 2.60 (material de clase)",
    data: {"module":"axial","sub":"ejes","ejes":{"segs":[{"id":1,"xa":0,"xb":0.3,"secType":"rect","variable":false,"b":0.04,"h":0.05,"E":75000000000.0},{"id":2,"xa":0.3,"xb":0.55,"secType":"rect","variable":false,"b":0.02,"h":0.04,"E":190000000000.0}],"loads":[{"id":1,"tipo":"temp","xa":0,"xb":0.3,"alpha":2.3e-05,"DT":120,"alphaUnit":"micro"},{"id":2,"tipo":"temp","xa":0.3,"xb":0.55,"alpha":1.73e-05,"DT":120,"alphaUnit":"micro"}],"eSid":2,"eLid":2,"bc":"FF","gaps":[0.0005],"gapA":0,"gapB":0,"springs":[0],"ifType":["gap"],"n":"20"},"barras":{"nodes":[],"bars":[],"supports":[],"loads":[],"bNid":0,"bBid":0,"bSpid":0,"bLid2":0},"units":{"aUnitForce":"kN","aUnitLen":"mm","aUnitDim":"mm","aUnitE":"GPa","aUnitStress":"MPa"}} },
  { id: 'a-res', bat: 'A-RES-01', mod: 'axial', tipo: 'uni', title: "Resorte en la unión de dos tramos",
    desc: "Biempotrada · Ø 5 cm (80 cm) + tubo Ø 5/3 cm (30 cm) · unión con resorte k = 10⁷ kgf/cm · q = 30 kgf/cm en el primer tramo",
    ref: "R_A = 1848,7 kgf · R_B = 551,3 kgf · N = 0 en x = 61,6 cm",
    src: "Caso armado a mano",
    data: {"module":"axial","sub":"ejes","ejes":{"segs":[{"id":1,"xa":0,"xb":0.8,"secType":"circ","variable":false,"d":0.05,"di":0,"E":19613300000.0},{"id":2,"xa":0.8,"xb":1.1,"secType":"circH","variable":false,"d":0.05,"di":0.03,"E":9806650000.0}],"loads":[{"id":1,"tipo":"dis","xa":0,"xb":0.8,"val":30}],"eSid":2,"eLid":1,"bc":"FF","gaps":[0],"gapA":0,"gapB":0,"springs":[9806650000.0],"ifType":["spr"]},"barras":{"nodes":[],"bars":[],"supports":[],"loads":[],"bNid":0,"bBid":0,"bSpid":0,"bLid2":0},"units":{"aUnitForce":"kgf","aUnitLen":"cm","aUnitDim":"mm","aUnitE":"kgf/cm2","aUnitStress":"kgf/cm2"}} },
  { id: 'a-bar3', bat: 'A-BAR-03', mod: 'axial', tipo: 'bar', title: "Dirección del desplazamiento del nudo",
    desc: "Dos barras a 90° (horizontal y a 45°), A = 1 cm², E = 2·10⁶ kgf/cm² · P inclinada en el nudo C",
    ref: "u_C sigue a P solo si P va a 17,63° de la vertical (la hoja dice 22,5°: las direcciones propias salen de tan 2φ = 1/√2)",
    src: "Ejercitario Axial #3 (1.er taller 2016)",
    data: {"module":"axial","sub":"barras","ejes":{"segs":[],"loads":[],"eSid":0,"eLid":0,"bc":"FF","gaps":[],"gapA":0,"gapB":0,"springs":[],"ifType":[]},"barras":{"nodes":[{"id":1,"x":0,"y":0},{"id":2,"x":1.0,"y":0},{"id":3,"x":0,"y":1.0}],"bars":[{"id":1,"nA":1,"nB":2,"E":196133000000.0,"A":0.0001,"delta":0},{"id":2,"nA":3,"nB":2,"E":196133000000.0,"A":0.0001,"delta":0}],"supports":[{"id":1,"nodeId":1,"type":"pin"},{"id":2,"nodeId":3,"type":"pin"}],"loads":[{"id":1,"nodeId":2,"Fx":-2964.256793727448,"Fy":-9347.917729812381}],"bNid":3,"bBid":2,"bSpid":2,"bLid2":1},"units":{"aUnitForce":"kgf","aUnitLen":"cm","aUnitDim":"mm","aUnitE":"kgf/cm2","aUnitStress":"kgf/cm2"}} },
  { id: 'a-mont', bat: 'A-BAR-09', mod: 'axial', tipo: 'bar', title: "Tres barras concurrentes con temperatura",
    desc: "Tres barras de acero de 5, 4 y 6 cm² concurrentes en un nudo · su dilatación entra como ΔL inicial (como un error de montaje)",
    ref: "σ_3 = −550 kgf/cm² · σ_1 = σ_2 = +177,35 kgf/cm²",
    src: "Ejercitario Axial #9",
    data: {"module":"axial","sub":"barras","ejes":{"segs":[],"loads":[],"eSid":0,"eLid":0,"bc":"FF","gaps":[],"gapA":0,"gapB":0,"springs":[],"ifType":[]},"barras":{"nodes":[{"id":1,"x":0,"y":0},{"id":2,"x":-3.0,"y":3.0},{"id":3,"x":3.0,"y":3.0},{"id":4,"x":8.242432258363868,"y":3.0}],"bars":[{"id":1,"nA":1,"nB":2,"E":196133000000.0,"A":0.0005,"delta":0.001637829010855529},{"id":2,"nA":1,"nB":3,"E":196133000000.0,"A":0.0004,"delta":0.001637829010855529},{"id":3,"nA":1,"nB":4,"E":196133000000.0,"A":0.0006,"delta":0.003386116351916875}],"supports":[{"id":1,"nodeId":2,"type":"pin"},{"id":2,"nodeId":3,"type":"pin"},{"id":3,"nodeId":4,"type":"pin"},{"id":4,"nodeId":1,"type":"rollerV"}],"loads":[],"bNid":4,"bBid":3,"bSpid":4,"bLid2":0},"units":{"aUnitForce":"kgf","aUnitLen":"cm","aUnitDim":"mm","aUnitE":"kgf/cm2","aUnitStress":"kgf/cm2"}} },
  { id: 'a-bt', bat: 'A-BT-01', mod: 'axial', tipo: 'bar', title: "Máximo ΔT en una barra de un reticulado",
    desc: "Barras de 50 cm, 3 cm², E = 2·10⁵ kgf/cm², α = 12·10⁻⁶ · solo se calienta la barra 1 · σ_adm = 800 kgf/cm²",
    ref: "ΔT₁ = 800·(11/6)/(Eα) = 611,1 °C · σ_1 = −800 · σ_2 = −461,9 · σ_3 = −230,9 kgf/cm²",
    src: "Ejercitario Axial #10",
    data: {"module":"axial","sub":"barras","units":{"aUnitForce":"kgf","aUnitLen":"cm","aUnitDim":"cm","aUnitE":"kgf/cm2","aUnitStress":"kgf/cm2"},"ejes":{"segs":[],"loads":[],"eSid":0,"eLid":0,"bc":"FF","gaps":[],"gapA":0,"gapB":0,"springs":[],"ifType":[]},"barras":{"nodes":[{"id":1,"x":0,"y":0.9330127018922194},{"id":2,"x":0,"y":0.4330127018922194},{"id":3,"x":-0.25,"y":0},{"id":4,"x":0.25,"y":0},{"id":5,"x":-0.75,"y":0},{"id":6,"x":0.75,"y":0}],"bars":[{"id":1,"nA":1,"nB":2,"E":19613300000.0,"A":0.0003,"delta":0,"DT":611.1111111111111,"alpha":1.2e-05},{"id":2,"nA":2,"nB":3,"E":19613300000.0,"A":0.0003,"delta":0,"DT":0,"alpha":1.2e-05},{"id":3,"nA":2,"nB":4,"E":19613300000.0,"A":0.0003,"delta":0,"DT":0,"alpha":1.2e-05},{"id":4,"nA":5,"nB":3,"E":19613300000.0,"A":0.0003,"delta":0,"DT":0,"alpha":1.2e-05},{"id":5,"nA":6,"nB":4,"E":19613300000.0,"A":0.0003,"delta":0,"DT":0,"alpha":1.2e-05}],"supports":[{"id":1,"nodeId":1,"type":"pin"},{"id":2,"nodeId":3,"type":"rollerH"},{"id":3,"nodeId":4,"type":"rollerH"},{"id":4,"nodeId":5,"type":"pin"},{"id":5,"nodeId":6,"type":"pin"}],"loads":[],"bNid":6,"bBid":5,"bSpid":5,"bLid2":0}} },
  { id: 'f-rig', mod: 'flexion', tipo: 'res', title: 'Barra rígida colgada de dos tensores',
    desc: 'Articulada en A · tensores al techo en x = 1 m y x = 3 m (acero E = 200 GPa, A = 2 cm², L = 2 m; la app arma k = EA/L = 20 MN/m) · P = 30 kN en B · la barra rígida entra con EI muy grande (E = 200 000 GPa)',
    ref: 'θ = PL/k(a² + L²) = 0,45 mrad · F_1 = k·a·θ = 9 kN · F_2 = k·L·θ = 27 kN · R_A = −6 kN',
    src: 'Tipo de parcial: barra rígida con tirantes (resuelto a mano)',
    data: ejFlex(3, [{ id: 1, tipo: 'pun', x: 3, val: -30e3 }],
      [ejSup(1, 0, true, true, false), ejTen(2, 1, 200e9, 2e-4, 2), ejTen(3, 3, 200e9, 2e-4, 2)],
      [{ id: 1, xa: 0, xb: 3, secType: 'rect', b: 0.3, h: 0.6, E: 2e14 }]) },
  { id: 'f-grad-res', mod: 'flexion', tipo: 'tem', title: 'Gradiente térmico con apoyo elástico central',
    desc: 'L = 6 m, apoyos en los extremos · resorte k = 5000 kN/m en el centro · T_sup = −10 °C, T_inf = +30 °C · α = 10⁻⁵ · 20 × 40 cm, E = 25 GPa',
    ref: 'Flecha libre = αΔT·L²/8h = 4,5 mm · R = flecha/(L³/48EI + 1/k) = 12,20 kN · M centro = RL/4 = −18,31 kN·m · δ resorte = 2,44 mm',
    src: 'Tipo de los TP de gradiente 2025/2026 (resuelto a mano)',
    data: ejFlex(6, [{ id: 1, tipo: 'temp', xa: 0, xb: 6, T_inf: 30, T_sup: -10, alpha: 1e-5 }],
      [ejSup(1, 0, true, true, false), Object.assign(ejSup(2, 3, true, false, false), { kV: 5e6 }), ejSup(3, 6, true, false, false)]) },
  { id: 'f-comp', mod: 'flexion', tipo: 'sec', title: 'Viga de madera reforzada con platina de acero',
    desc: 'Simplemente apoyada, L = 4 m · q = 5 kN/m · madera 20 × 30 cm (E = 10 GPa) sobre platina 20 × 1 cm (E = 200 GPa): sección transformada con n = 20',
    ref: 'ȳ = 9,80 cm · I_tr = 102 693 cm⁴ · σ madera arriba = −M·c/I = −2,064 MPa · σ acero abajo = n·M·c/I = 19,09 MPa · v máx = 1,623 mm',
    src: 'Tipo del Ejercitario de dos materiales (resuelto a mano)',
    data: ejFlex(4, [{ id: 1, tipo: 'dis', xa: 0, xb: 4, val: -5e3 }], [ejSup(1, 0, true, true, false), ejSup(2, 4, true, false, false)],
      [{ id: 1, xa: 0, xb: 4, secType: 'composite', b: 0.2, h: 0.31, E: 10e9, layers: [
        { type: 'rect', b: 0.2, h: 0.3, d: 0.05, bf: 0.1, tf: 0.01, hw: 0.1, tw: 0.008, x_center: 0, y_center: 0.16, E: 10e9, id: 1 },
        { type: 'rect', b: 0.2, h: 0.01, d: 0.05, bf: 0.1, tf: 0.01, hw: 0.1, tw: 0.008, x_center: 0, y_center: 0.005, E: 200e9, id: 2 }] }]) },
  { id: 't-comp', mod: 'torsion', tipo: 'var', title: 'Eje compuesto · núcleo de acero y manguito de aluminio',
    desc: 'Voladizo, L = 1 m · T = 2 kN·m en la punta · núcleo Ø 40 mm (G = 80 GPa) + manguito Ø 60 mm (G = 27 GPa) unidos',
    ref: 'φ = TL/(G₁J₁ + G₂J₂) = 41,95 mrad · el núcleo toma 0,843 kN·m y el manguito 1,157 kN·m · τ núcleo = 67,12 MPa · τ manguito = 33,98 MPa',
    src: 'Tipo del Ejercitario de Torsión C4-C5 (resuelto a mano)',
    data: ejTor([{ id: 1, xa: 0, xb: 1, d: 0.06, di: 0.04, G: 27, G2: 80, composite: true }], [{ id: 1, tipo: 'pun', x: 1, val: 2 }], 'FC') },
  { id: 'a-peso', mod: 'axial', tipo: 'ser', title: 'Cable colgado · peso propio y carga en la punta',
    desc: 'Cable de acero Ø 30 mm, L = 300 m, colgado de A · peso propio q = γA = 55,49 N/m (γ = 78,5 kN/m³) · P = 20 kN en el extremo',
    ref: 'N arriba = P + qL = 36,65 kN · σ máx = 51,84 MPa · δ = PL/EA + qL²/2EA = 60,10 mm',
    src: 'Tipo del Ejercitario Axial C6 (resuelto a mano)',
    data: ejEje([ejASeg(1, 0, 300, 0.03)], [{ id: 1, tipo: 'dis', xa: 0, xb: 300, val: 78.5 * Math.PI * 0.03 * 0.03 / 4 }, { id: 2, tipo: 'pun', x: 300, val: 20 }], 'FC') },
  { id: 'a-comp', mod: 'axial', tipo: 'uni', title: 'Núcleo de latón con cubierta de acero comprimidos',
    desc: 'Empotrada, L = 250 mm · cubierta de acero Ø 50 mm (E = 200 GPa) con núcleo de latón Ø 30 mm (E = 105 GPa) · P = −150 kN en la punta',
    ref: 'ε = P/(E₁A₁ + E₂A₂) · δ = −0,1152 mm · σ acero = −92,15 MPa · σ latón = −48,38 MPa · el acero lleva 115,8 kN',
    src: 'Tipo del Ejercitario Axial C2 (resuelto a mano)',
    data: ejEje([{ id: 1, xa: 0, xb: 0.25, secType: 'compCirc', variable: false, d: 0.05, di: 0.03, E: 200e9, E2: 105e9 }], [{ id: 1, tipo: 'pun', x: 0.25, val: -150 }], 'FC') },
  { id: 'a-cono', mod: 'axial', tipo: 'uni', title: 'Barra cónica · carga en la punta',
    desc: 'Empotrada, L = 1 m · Ø de 40 a 20 mm · P = 50 kN en la punta · E = 200 GPa',
    ref: 'δ = 4PL/(πE·d₁·d₂) = 0,3979 mm · σ en la punta = 159,15 MPa · σ en el empotramiento = 39,79 MPa',
    src: 'Tipo del Ejercitario Axial C1 (resuelto a mano)',
    data: ejEje([{ id: 1, xa: 0, xb: 1, secType: 'circ', variable: true, d: 0.04, d2: 0.02, di: 0, E: 200e9 }], [{ id: 1, tipo: 'pun', x: 1, val: 50 }], 'FC', { n: '40' }) },
];

// ── MINIATURAS (SVG con los colores del tema: var(--…)) ──────────
function exThumb(c) {
  const W = 220, H = 74, X0 = 18, X1 = W - 18, d = c.data, o = [];
  const ink = 'var(--txt2)', ld = 'var(--teal)', tq = 'var(--blue)', hot = 'var(--orange)', f = v => (+v).toFixed(1);
  const arrowD = (x, y0, y1, col = ld) => { const s = Math.sign(y1 - y0) || 1; o.push(`<line x1="${f(x)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y1 - 4 * s)}" stroke="${col}" stroke-width="1.5"/><path d="M${f(x - 3)},${f(y1 - 5 * s)} L${f(x)},${f(y1)} L${f(x + 3)},${f(y1 - 5 * s)}Z" fill="${col}"/>`); };
  const arrowH = (x0, x1, y, col = ld) => { const s = Math.sign(x1 - x0); o.push(`<line x1="${f(x0)}" y1="${f(y)}" x2="${f(x1 - 4 * s)}" y2="${f(y)}" stroke="${col}" stroke-width="1.5"/><path d="M${f(x1 - 5 * s)},${f(y - 3)} L${f(x1)},${f(y)} L${f(x1 - 5 * s)},${f(y + 3)}Z" fill="${col}"/>`); };
  const wall = (x, yc, h, side) => { o.push(`<line x1="${f(x)}" y1="${f(yc - h / 2)}" x2="${f(x)}" y2="${f(yc + h / 2)}" stroke="${ink}" stroke-width="1.8"/>`); for (let y = yc - h / 2 + 2; y <= yc + h / 2; y += 5) o.push(`<line x1="${f(x)}" y1="${f(y)}" x2="${f(x + 5 * side)}" y2="${f(y - 4)}" stroke="${ink}" stroke-width="1"/>`); };
  const ring = (x, yc, r) => o.push(`<ellipse cx="${f(x)}" cy="${f(yc)}" rx="${f(r * 0.3)}" ry="${f(r)}" fill="none" stroke="${tq}" stroke-width="1.6"/><path d="M${f(x + r * 0.3 - 3)},${f(yc - 2)} L${f(x + r * 0.3)},${f(yc + 3)} L${f(x + r * 0.3 + 3)},${f(yc - 2)}Z" fill="${tq}"/>`);
  // resorte en zigzag de (x0, y0) a (x1, y1)
  const zig = (x0, y0, x1, y1, col = ink) => { const n = 6, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, w = 3.5; let p = `M${f(x0)},${f(y0)}`;
    for (let i = 1; i < n; i++) { const t = i / n, sg = i % 2 ? 1 : -1; p += ` L${f(x0 + dx * t - uy * w * sg)},${f(y0 + dy * t + ux * w * sg)}`; } o.push(`<path d="${p} L${f(x1)},${f(y1)}" fill="none" stroke="${col}" stroke-width="1.2"/>`); };
  const ground = (x, y) => { o.push(`<line x1="${f(x - 8)}" y1="${f(y)}" x2="${f(x + 8)}" y2="${f(y)}" stroke="${ink}" stroke-width="1.2"/>`); for (let k = -6; k <= 6; k += 4) o.push(`<line x1="${f(x + k)}" y1="${f(y)}" x2="${f(x + k - 3)}" y2="${f(y + 3)}" stroke="${ink}" stroke-width="0.9"/>`); };
  const momArc = (x, y, ccw) => { const r = 9, s = ccw ? -1 : 1; o.push(`<path d="M${f(x + r * s)},${f(y)} A${r},${r} 0 1 ${ccw ? 1 : 0} ${f(x)},${f(y - r)}" fill="none" stroke="${ld}" stroke-width="1.5"/><path d="M${f(x - 4 * s)},${f(y - r - 3)} L${f(x)},${f(y - r)} L${f(x - 4 * s)},${f(y - r + 3)}Z" fill="${ld}"/>`); };
  if (c.mod === 'flexion') {
    const L = Math.max(...d.segs.map(s => s.xb)), sx = x => X0 + x / L * (X1 - X0), yb = 42;
    d.loads.forEach(l => {
      if (l.tipo === 'pun') { if (+l.val < 0) arrowD(sx(l.x), 10, yb - 2); else arrowD(sx(l.x), yb + 26, yb + 3); }
      else if (l.tipo === 'dis' || l.tipo === 'tri') { const a = sx(l.xa), b = sx(l.xb), n = Math.max(3, Math.round((b - a) / 16)), va = l.tipo === 'tri' ? Math.abs(+l.va || 0) : 1, vb = l.tipo === 'tri' ? Math.abs(+l.vb || 0) : 1, vm = Math.max(va, vb, 1e-12), yA = yb - 4 - 18 * va / vm, yB = yb - 4 - 18 * vb / vm;
        o.push(`<line x1="${f(a)}" y1="${f(yA)}" x2="${f(b)}" y2="${f(yB)}" stroke="${ld}" stroke-width="1.2"/>`);
        for (let i = 0; i <= n; i++) { const t = i / n, y = yA + (yB - yA) * t; if (yb - 2 - y > 5) arrowD(a + (b - a) * t, y, yb - 2); } }
      else if (l.tipo === 'mom') momArc(sx(l.x), yb - 8, +l.val > 0);
      else if (l.tipo === 'axial') arrowH(sx(l.x) - (+l.val > 0 ? 22 : -22), sx(l.x), yb - 8);
      else if (l.tipo === 'temp') { const a = sx(l.xa), b = sx(l.xb);
        o.push(`<rect x="${f(a)}" y="${yb - 9}" width="${f(b - a)}" height="4" fill="${hot}" opacity="${(+l.T_sup || 0) >= (+l.T_inf || 0) ? .7 : .25}"/><rect x="${f(a)}" y="${yb + 5}" width="${f(b - a)}" height="4" fill="${hot}" opacity="${(+l.T_inf || 0) > (+l.T_sup || 0) ? .7 : .25}"/><text x="${f((a + b) / 2)}" y="${yb - 13}" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="${hot}">ΔT</text>`); }
    });
    const comp = d.segs.some(s => s.secType === 'composite');
    o.push(`<rect x="${X0}" y="${yb - 2}" width="${X1 - X0}" height="4" fill="var(--bg3)" stroke="${ink}" stroke-width="1.3"/>`);
    if (comp) o.push(`<line x1="${X0}" y1="${yb + 1.4}" x2="${X1}" y2="${yb + 1.4}" stroke="${tq}" stroke-width="1.6"/>`);
    d.supports.forEach(s => {
      const x = sx(s.x);
      if (s.ten) {   // tensor al techo o puntal al piso
        if (s.ten.up !== false) o.push(`<line x1="${f(x)}" y1="${yb - 2}" x2="${f(x)}" y2="${yb - 24}" stroke="${ink}" stroke-width="1.8"/><line x1="${f(x - 8)}" y1="${yb - 24}" x2="${f(x + 8)}" y2="${yb - 24}" stroke="${ink}" stroke-width="1.3"/>`);
        else { o.push(`<line x1="${f(x)}" y1="${yb + 2}" x2="${f(x)}" y2="${yb + 20}" stroke="${ink}" stroke-width="1.8"/>`); ground(x, yb + 20); }
        return;
      }
      if (+s.kV > 0) { zig(x, yb + 2, x, yb + 20); ground(x, yb + 20); return; }
      if (s.restrictTheta && +s.kTheta > 0) { o.push(`<path d="M${f(x)},${yb + 2} L${f(x - 6)},${yb + 12} L${f(x + 6)},${yb + 12}Z" fill="none" stroke="${ink}" stroke-width="1.3"/><path d="M${f(x + 3)},${yb - 6} a5,5 0 1 1 -6,0" fill="none" stroke="${ink}" stroke-width="1.2"/>`); return; }
      if (s.restrictTheta) wall(x, yb, 26, s.x < L / 2 ? -1 : 1);
      else { o.push(`<path d="M${f(x)},${yb + 2} L${f(x - 6)},${yb + 12} L${f(x + 6)},${yb + 12}Z" fill="none" stroke="${ink}" stroke-width="1.3"/>`);
             if (!s.restrictU) o.push(`<line x1="${f(x - 8)}" y1="${yb + 16}" x2="${f(x + 8)}" y2="${yb + 16}" stroke="${ink}" stroke-width="1.2"/>`); }
      if (s.deltaV) arrowD(x + 9, yb + 6, s.deltaV < 0 ? yb + 18 : yb - 6, hot);
    });
  } else if (c.mod === 'torsion') {
    const L = Math.max(...d.segs.map(s => s.xb)), dm = Math.max(...d.segs.map(s => Math.max(s.d, s.d2 || 0))), sx = x => X0 + 10 + x / L * (X1 - X0 - 20), yc = 40;
    d.segs.forEach(s => { const r1 = 15 * s.d / dm, r2 = 15 * (s.d2 || s.d) / dm, a = sx(s.xa), b = sx(s.xb);
      o.push(`<path d="M${f(a)},${f(yc - r1)} L${f(b)},${f(yc - r2)} L${f(b)},${f(yc + r2)} L${f(a)},${f(yc + r1)}Z" fill="var(--bg3)" stroke="${ink}" stroke-width="1.3" stroke-linejoin="round"/>`);
      if (s.di) o.push(`<rect x="${f(a)}" y="${f(yc - r1 * s.di / s.d)}" width="${f(b - a)}" height="${f(2 * r1 * s.di / s.d)}" fill="${s.composite ? tq : 'none'}" fill-opacity=".18" stroke="${ink}" stroke-width="1" stroke-dasharray="3 2"/>`); });
    const bc = d.bc || 'FC', end = (code, x, side) => { if (code === 'F') wall(x, yc, 40, side); else if (code === 'S') { zig(x, yc, x + 12 * side, yc); wall(x + 12 * side, yc, 22, side); } };
    end(bc[0], sx(0), -1); end(bc[1], sx(L), 1);
    d.loads.forEach(l => { if (l.tipo === 'pun') ring(sx(l.x), yc, 21); else { const a = sx(l.xa), b = sx(l.xb); o.push(`<rect x="${f(a)}" y="6" width="${f(b - a)}" height="6" fill="${tq}" opacity=".25"/>`); for (let i = 1; i < 5; i++) ring(a + (b - a) * i / 5, yc, l.tipo === 'tri' ? 8 + 12 * i / 5 : 18); } });
  } else if (d.sub === 'barras') {
    const N = d.barras.nodes, xs = N.map(n => n.x), ys = N.map(n => n.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sc = Math.min((X1 - X0 - 40) / Math.max(x1 - x0, 1e-9), 44 / Math.max(y1 - y0, 1e-9)), ox = W / 2 - (x0 + x1) / 2 * sc, P = n => [ox + n.x * sc, 56 - (n.y - y0) * sc];
    d.barras.bars.forEach(b => { const a = P(N.find(n => n.id === b.nA)), e = P(N.find(n => n.id === b.nB)), th = (+b.DT || 0) !== 0 || (+b.delta || 0) !== 0;
      o.push(`<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(e[0])}" y2="${f(e[1])}" stroke="${th ? hot : 'var(--blue)'}" stroke-width="3"/>`); });
    N.forEach(n => { const p = P(n); o.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="2.6" fill="var(--bg2)" stroke="${ink}" stroke-width="1.3"/>`); });
    d.barras.supports.forEach(s => { const p = P(N.find(n => n.id === s.nodeId)); o.push(`<path d="M${f(p[0])},${f(p[1] + 3)} L${f(p[0] - 6)},${f(p[1] + 13)} L${f(p[0] + 6)},${f(p[1] + 13)}Z" fill="none" stroke="${ink}" stroke-width="1.3"/>`); });
    d.barras.loads.forEach(l => { const p = P(N.find(n => n.id === l.nodeId)); const fx = +l.Fx || 0, fy = +l.Fy || 0, m = Math.hypot(fx, fy); if (!m) return;
      const x0 = p[0] - 22 * fx / m, y0 = p[1] + 22 * fy / m; o.push(`<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(p[0] - 4 * fx / m)}" y2="${f(p[1] + 4 * fy / m)}" stroke="${ld}" stroke-width="1.5"/><circle cx="${f(p[0] - 5 * fx / m)}" cy="${f(p[1] + 5 * fy / m)}" r="2.2" fill="${ld}"/>`); });
  } else {
    const e = d.ejes, L = Math.max(...e.segs.map(s => s.xb)), dm = Math.max(...e.segs.map(s => Math.max(s.d || s.h || 0, s.d2 || s.h2 || 0))), sx = x => X0 + 8 + x / L * (X1 - X0 - 20), yc = 40;
    const ifs = e.ifType || [];
    e.segs.forEach((s, i) => { const r1 = 10 * (s.d || s.h) / dm, r2 = 10 * (s.variable ? (s.d2 || s.h2 || s.d || s.h) : (s.d || s.h)) / dm, gL = i > 0 && ifs[i - 1] && ifs[i - 1] !== 'rig' ? 5 : 0, a = sx(s.xa) + gL, b = sx(s.xb);
      o.push(`<path d="M${f(a)},${f(yc - r1)} L${f(b)},${f(yc - r2)} L${f(b)},${f(yc + r2)} L${f(a)},${f(yc + r1)}Z" fill="var(--bg3)" stroke="${ink}" stroke-width="1.3"/>`);
      if (s.di) o.push(`<rect x="${f(a)}" y="${f(yc - r1 * s.di / s.d)}" width="${f(b - a)}" height="${f(2 * r1 * s.di / s.d)}" fill="${String(s.secType).startsWith('comp') ? tq : 'none'}" fill-opacity=".18" stroke="${ink}" stroke-width="1" stroke-dasharray="3 2"/>`);
      if (gL && ifs[i - 1] === 'spr') zig(a - gL - 1, yc, a + 1, yc); });
    wall(sx(0) - (e.gapA ? 6 : 0), yc, 36, -1);
    if (e.bc === 'FF') wall(sx(L) + (e.gapB ? 6 : 0), yc, 36, 1);
    e.loads.forEach(l => { if (l.tipo === 'pun') { const x = sx(l.x); arrowH(l.val > 0 ? x - 18 : x + 18, x, yc - 18); o.push(`<line x1="${f(x)}" y1="${f(yc - 18)}" x2="${f(x)}" y2="${f(yc - 8)}" stroke="${ld}" stroke-width="1" stroke-dasharray="2 2"/>`); }
      else if (l.tipo === 'dis' || l.tipo === 'tri') { const a = sx(l.xa), b = sx(l.xb), n = Math.max(2, Math.round((b - a) / 30)); for (let i = 0; i < n; i++) { const x = a + (b - a) * (i + 0.5) / n; arrowH(x - 9, x + 9, yc - 16); } }
      else if (l.tipo === 'temp') o.push(`<rect x="${f(sx(l.xa))}" y="${f(yc - 22)}" width="${f(sx(l.xb) - sx(l.xa))}" height="5" fill="${hot}" opacity=".55"/><text x="${f((sx(l.xa) + sx(l.xb)) / 2)}" y="${f(yc - 26)}" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="${hot}">ΔT</text>`); });
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-hidden="true" preserveAspectRatio="xMidYMid meet">${o.join('')}</svg>`;
}

// ── VENTANA ───────────────────────────────────────────────────
let exFilter = null, exLastFocus = null;
function exOpen() {
  exClose();
  exLastFocus = document.activeElement;
  exFilter = (typeof currentModule === 'string' && MODULE_NAMES[currentModule]) ? currentModule : 'flexion';
  const ov = document.createElement('div');
  ov.className = 'ex-ov'; ov.id = 'exOv';
  ov.innerHTML = `<div class="ex-box" role="dialog" aria-modal="true" aria-labelledby="exT">
      <div class="ex-head"><div><div class="ex-t" id="exT">Ejemplos resueltos</div>
        <div class="ex-sub">Casos típicos del curso, cada uno con la fórmula cerrada que lo verifica. Al elegir uno se carga y se calcula; lo que tenías queda en <b>Deshacer</b>.</div></div>
        <button type="button" class="ex-x" onclick="exClose()" aria-label="Cerrar">✕</button></div>
      <div class="ex-tabs" role="tablist" aria-label="Módulo">${['torsion', 'flexion', 'axial'].map(m =>
        `<button type="button" role="tab" data-m="${m}" onclick="exSetFilter('${m}')">${MODULE_NAMES[m]}</button>`).join('')}</div>
      <div class="ex-grid" id="exGrid"></div></div>`;
  ov.addEventListener('click', e => { if (e.target === ov) exClose(); });
  document.addEventListener('keydown', exKey, true);
  document.body.appendChild(ov);
  document.body.classList.add('ex-open');
  exSetFilter(exFilter);
}
function exSetFilter(m) {
  exFilter = m;
  document.querySelectorAll('#exOv .ex-tabs button').forEach(b => { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  const g = document.getElementById('exGrid'); if (!g) return;
  const card = c => `<button type="button" class="ex-card" onclick="exPick('${c.id}')">
       <span class="ex-th">${exThumb(c)}</span>
       <span class="ex-ct">${c.title}</span>
       <span class="ex-cd">${exSub(c.desc)}</span>
       <span class="ex-cr">${exSub(c.ref)}</span>${c.src ? `<span class="ex-cs">${c.src}</span>` : ''}</button>`;
  const cs = EJEMPLOS.filter(c => c.mod === m);
  g.innerHTML = EJ_TIPOS[m].map(([k, lab]) => { const t = cs.filter(c => c.tipo === k);
    return t.length ? `<h3 class="ex-grp">${lab} <span>${t.length}</span></h3>` + t.map(card).join('') : ''; }).join('');
  const first = g.querySelector('.ex-card'); if (first) first.focus({ preventScroll: true });
}
// R_B → R<sub>B</sub> (los textos de referencia se escriben con _ para que se lean en el código)
// y espacios duros entre un número y su unidad y en «M máx» (no se corta en dos renglones)
const exSub = t => t.replace(/(\d) (?=[A-Za-zμ°])/g, '$1\u00a0').replace(/ (máx|mín)\b/g, '\u00a0$1').replace(/([A-Za-zθφτσδ])_([A-Za-z0-9]+)/g, '$1<sub>$2</sub>');
function exKey(e) {
  const ov = document.getElementById('exOv'); if (!ov) return;
  if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); exClose(); return; }
  if (e.key === 'Tab') {   // el foco queda dentro de la ventana
    const f = [...ov.querySelectorAll('button')]; if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
}
function exClose() {
  const ov = document.getElementById('exOv');
  document.removeEventListener('keydown', exKey, true);
  document.body.classList.remove('ex-open');
  if (ov) { ov.remove(); if (exLastFocus && exLastFocus.focus) try { exLastFocus.focus(); } catch (e) {} }
}
// Carga el caso (lo anterior queda en Deshacer) y lo calcula; en el celular muestra Resultados.
function exPick(id) {
  const c = EJEMPLOS.find(q => q.id === id); if (!c) return;
  exClose();
  const data = JSON.parse(JSON.stringify(c.data)); data.version = APP_VERSION;
  const push = { torsion: typeof tPushUndo === 'function' ? tPushUndo : null, flexion: null, axial: typeof aPushUndo === 'function' ? aPushUndo : null }[c.mod];   // fApplyProjectData ya guarda el paso
  if (push) { try { push(); } catch (e) {} }
  ({ torsion: tApplyProjectData, flexion: fApplyProjectData, axial: aApplyProjectData })[c.mod](data);
  switchModule(c.mod);
  const run = { torsion: solve, flexion: fSolveUI, axial: aSolve }[c.mod];
  setTimeout(() => {
    try { run(); } catch (e) {}
    if (window.matchMedia && matchMedia('(max-width: 860px)').matches && typeof mobTab === 'function') { try { mobTab({ torsion: 't', flexion: 'f', axial: 'a' }[c.mod], 'res'); } catch (e) {} }
  }, 50);
}
