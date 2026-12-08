// ═══════════════════════════════════════════════════════════════
//  Casos de prueba de MM1 Libre (los usa tests/correr.html)
//  Cada comprobación: [magnitud, expresión, referencia, tolerancia, valor de la app]
//   · expresión: se evalúa dentro de la app, después de calcular (ayudas en AYUDAS)
//   · referencia: fórmula cerrada, resolución a mano o enunciado (ver bateria/README.md)
//   · tolerancia: relativa (0.001 = 0,1 %), o { abs: n } en las unidades de la magnitud
//   · valor de la app: el que daba la app cuando se armó la batería (04-dic-2026); si se
//     indica, cualquier cambio mayor que 1·10⁻⁵ relativo se informa como «cambió el número»
// ═══════════════════════════════════════════════════════════════

// Ayudas que se definen dentro de la app (todo lo interno está en SI)
const AYUDAS = `
var __Q = {};
var __KGF = 9.80665, __KCM2 = 98066.5, __KGCM = 0.0980665;
function __ni(xs, x) { let b = 0; for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[b] - x)) b = i; return b; }
function __el(xs, x) { for (let e = 0; e < xs.length - 1; e++) if (x >= xs[e] - 1e-12 && x <= xs[e + 1] + 1e-12) return e; return xs.length - 2; }
// Torsión (lastSolveData)
__Q.tPhi = function (x) { const d = lastSolveData; return d.phi[__ni(d.xN, x)]; }
__Q.tT = function (x) { const d = lastSolveData; return d.TL[__el(d.xN, x)]; }
__Q.tTau = function (x) { const d = lastSolveData; return d.tauL[__el(d.xN, x)]; }
__Q.tTauMax = function () { const d = lastSolveData; let v = 0, x = 0;
  for (let e = 0; e < d.nEl; e++) { if (Math.abs(d.tauL[e]) > v) { v = Math.abs(d.tauL[e]); x = d.xN[e]; } if (Math.abs(d.tauR[e]) > v + 1e-12 * v) { v = Math.abs(d.tauR[e]); x = d.xN[e + 1]; } }
  return { v, x }; }
__Q.tPhiMax = function () { const d = lastSolveData; let v = 0, x = 0; d.phi.forEach((p, i) => { if (Math.abs(p) > v) { v = Math.abs(p); x = d.xN[i]; } }); return { v, x }; }
// Flexión (fLastSolveData)
__Q.fV = function (x) { const d = fLastSolveData; return d.v_nodes[__ni(d.xN, x)]; }
__Q.fTh = function (x) { const d = fLastSolveData; return d.th_nodes[__ni(d.xN, x)]; }
__Q.fR = function (x) { const d = fLastSolveData; return d.reactions[2 * __ni(d.xN, x)] || 0; }
__Q.fMr = function (x) { const d = fLastSolveData; return d.reactions[2 * __ni(d.xN, x) + 1] || 0; }
__Q.fM = function (x, lado) { const d = fLastSolveData, i = __ni(d.xN, x); return lado === 'L' ? d.M_L[i] : d.M_R[i]; }
__Q.fVmax = function () { const d = fLastSolveData; let v = 0, x = 0; d.v_nodes.forEach((p, i) => { if (Math.abs(p) > v) { v = Math.abs(p); x = d.xN[i]; } }); return { v, x }; }
__Q.fMmax = function () { const d = fLastSolveData; let v = 0, x = 0;
  for (let i = 0; i < d.xN.length; i++) [d.M_L[i], d.M_R[i]].forEach(m => { if (Math.abs(m) > v) { v = Math.abs(m); x = d.xN[i]; } });
  (d.M_ext || []).forEach(p => { if (Math.abs(p.M) > v) { v = Math.abs(p.M); x = p.x; } });
  return { v, x }; }
__Q.fMext = function () { const e = (fLastSolveData.M_ext || []).slice().sort((a, b) => Math.abs(b.M) - Math.abs(a.M))[0]; return e || { M: NaN, x: NaN }; }
__Q.fSigT = function () { return Math.max(...fLastSolveData.sigExt.pos); }
__Q.fSigC = function () { return Math.min(...fLastSolveData.sigExt.neg); }
__Q.fSigMax = function () { const s = fLastSolveData.sigExt; return Math.max(...s.pos, ...s.neg.map(v => -v)); }
__Q.fTauMax = function () { return Math.max(...fLastSolveData.tau_max_elem); }
// Axial · Ejes (eLastSolveData) y Barras (bLastSolveData)
__Q.eSig = function (x) { const d = eLastSolveData; return d.sig[__el(d.X, x)]; }
__Q.eN = function (x) { const d = eLastSolveData; return d.N[__el(d.X, x)]; }
__Q.eU = function (x) { const d = eLastSolveData; return d.u[__ni(d.X, x)]; }
__Q.eN0 = function () { const d = eLastSolveData, n = d.ends; for (let e = 0; e < d.nEl; e++) if (n.NL[e] * n.NR[e] < 0) return d.X[e] + (d.X[e + 1] - d.X[e]) * n.NL[e] / (n.NL[e] - n.NR[e]); return NaN; }
__Q.bSig = function (i) { return bLastSolveData.barForces[i].sigma; }
__Q.bN = function (i) { return bLastSolveData.barForces[i].N; }
__Q.bU = function (i) { return [bLastSolveData.u[2 * i], bLastSolveData.u[2 * i + 1]]; }
__Q.bR = function (nodeId) { return bLastSolveData.reactions.find(r => r.sup.nodeId === nodeId); }
`;

const ABS = n => ({ abs: n });

// ── Batería de la cátedra y fórmulas cerradas (tests/bateria/*.json) ──
const CASOS_BATERIA = [
  { id: 'F-DEF-01', checks: [
    ['R_A [kgf]', '__Q.fR(0)/__KGF', 230.77, 1e-3, 230.769],
    ['R_D [kgf]', '__Q.fR(1.3)/__KGF', 769.23, 1e-3, 769.231],
    ['δ_C [cm] (exacta 3,077; la hoja dice 3,099)', '__Q.fV(1.0)*100', -3.07692, 1e-3, -3.07692],
    ['δ máx [cm] (hoja 3,99)', '__Q.fVmax().v*100', 3.99479, 1e-3, 3.99478],
    ['x de δ máx [cm] (un elemento = 0,26 cm)', '__Q.fVmax().x*100', 73.0297, ABS(0.26), 72.987],
    ['θ_A [rad] (hoja 0,0818)', 'Math.abs(__Q.fTh(0))', 0.0820513, 1e-3, 0.0820513] ] },
  { id: 'F-HIP-03', checks: [
    ['R_A [kgf]', '__Q.fR(0)/__KGF', 481.48, 1e-3, 481.481],
    ['M_A [kgf·cm]', 'Math.abs(__Q.fMr(0))/__KGCM', 22222, 1e-3, 22222.2],
    ['R_C [kgf]', '__Q.fR(1.5)/__KGF', 518.52, 1e-3, 518.518] ] },
  { id: 'F-GRA-04', checks: [
    ['R_B [kgf]', 'Math.abs(__Q.fR(5))/__KGF', 7500, 1e-3, 7500],
    ['σ máx [kgf/cm²]', '__Q.fSigMax()/__KCM2', 90, 1e-3, 90],
    ['τ máx [kgf/cm²]', '__Q.fTauMax()/__KCM2', 2.25, 1e-3, 2.25] ] },
  { id: 'F-HIP-05', checks: [
    ['δ_D [cm] con n = 26,99 (hacia arriba)', '__Q.fV(4)*100', 2, 1e-3, 1.99979] ] },
  { id: 'F-HIP-07', checks: [
    ['F en el tensor [kgf]', '__Q.fR(1.25)/__KGF', 843.07, 1e-3, 843.123],
    ['σ máx [kgf/cm²]', '__Q.fSigMax()/__KCM2', 687.74, 1e-3, 687.739] ] },
  { id: 'F-HIP-EX', checks: [
    ['R_B [kgf]', '__Q.fR(1.0)/__KGF', 9375.55, 1e-3, 9375.55],
    ['M_A [kgf·cm]', 'Math.abs(__Q.fMr(0))/__KGCM', 129427, 1e-3, 129427],
    ['σ máx [kgf/cm²]', '__Q.fSigMax()/__KCM2', 850, 1e-3, 850.001],
    ['δ máx [cm] (hoja 0,0319; exacta 0,03199)', '__Q.fVmax().v*100', 0.0319876, 1e-3, 0.0319875] ] },
  { id: 'F-FC-01', checks: [
    ['M_A [kN·m] = −qL²/8', '__Q.fM(0,"R")/1e3', -45, 1e-6],
    ['M(3 m) [kN·m]', '__Q.fM(3,"L")/1e3', 22.5, 1e-6],
    ['M máx [kN·m] = 9qL²/128', '__Q.fMext().M/1e3', 25.3125, 1e-6],
    ['x de M máx [m]', '__Q.fMext().x', 3.75, 1e-6],
    ['M_B [kN·m]', '__Q.fM(6,"L")/1e3', 0, ABS(1e-6)] ] },
  { id: 'F-FC-02', checks: [
    ['R_B [kN]', '__Q.fR(6)/1e3', 11.25, 1e-6],
    ['M_A [kN·m]', '__Q.fM(0,"R")/1e3', -52.5, 1e-6],
    ['M(3⁻) [kN·m]', '__Q.fM(3,"L")/1e3', 48.75, 1e-6],
    ['M(3⁺) [kN·m]', '__Q.fM(3,"R")/1e3', -11.25, 1e-6],
    ['M extremo [kN·m]', '__Q.fMext().M/1e3', 6.328125, 1e-6],
    ['x del extremo [m]', '__Q.fMext().x', 4.875, 1e-6] ] },
  { id: 'F-FC-03', checks: [
    ['M_A [kN·m]', '__Q.fM(0,"R")/1e3', -19.2857, 1e-5],
    ['θ_A [mrad] = M_A/k_θ', 'Math.abs(__Q.fTh(0))*1e3', 1.92857, 1e-5] ] },
  { id: 'F-FC-04', checks: [
    ['R_A [kN] = wL/6', '__Q.fR(0)/1e3', 12, 1e-6],
    ['M máx [kN·m] = wL²/9√3', '__Q.fMext().M/1e3', 27.7128, 1e-5],
    ['x de M máx [m] = L/√3', '__Q.fMext().x', 3.4641, 1e-5] ] },
  { id: 'T-AV-01', checks: [
    ['τ máx en D [kgf/cm²] (hoja 850; exacto 766,7)', '__Q.tTauMax().v/__KCM2', 766.679, 1e-3, 766.679],
    ['T en el tramo d [kgf·cm] (exacto 0,1693 T)', 'Math.abs(__Q.tT(1.5))/__KGCM', 6626, 1e-3, 6625.98] ] },
  { id: 'T-AV-02', checks: [
    ['φ_C [°] (≈ 3°)', 'Math.abs(__Q.tPhi(6))*180/Math.PI', 3.00064, 1e-3, 3.00064],
    ['τ en BC [kgf/cm²]', 'Math.abs(__Q.tTau(5))/__KCM2', 320, 1e-3, 320] ] },
  { id: 'T-AV-03', checks: [
    ['τ máx [kgf/cm²]', '__Q.tTauMax().v/__KCM2', 7.54512, 1e-3, 7.54512],
    ['x de τ máx [cm]', '__Q.tTauMax().x*100', 40, ABS(2), 40],
    ['T en el empotramiento [kgf·cm]', 'Math.abs(lastSolveData.TL[0])/__KGCM', 80000, 1e-3, 80000] ] },
  { id: 'T-AV-05', checks: [
    ['T_A [kgf·cm]', 'Math.abs(lastSolveData.reacA)/__KGCM', 40, 1e-3, 40],
    ['T_B [kgf·cm]', 'Math.abs(lastSolveData.reacB)/__KGCM', 80, 1e-3, 80],
    ['φ máx [rad] (en los nodos)', '__Q.tPhiMax().v', 0.000342133, 1e-3, 0.000341959],
    ['x de φ máx [cm] (un elemento = 5,33 cm)', '__Q.tPhiMax().x*100', 92.376, ABS(5.34), 90.6667] ] },
  { id: 'A-EJE-01', checks: [
    ['σ_AB [kgf/cm²]', '__Q.eSig(0.5)/__KCM2', -6.366, 1e-3, -6.3662],
    ['σ_BC [kgf/cm²]', '__Q.eSig(1.2)/__KCM2', 29.84, 1e-3, 29.8416],
    ['σ_DE [kgf/cm²]', '__Q.eSig(2.1)/__KCM2', -50.93, 1e-3, -50.9296],
    ['δ total [cm]', '(__Q.eU(2.4)-__Q.eU(0))*100', -0.012494, 1e-3, -0.0124937],
    ['δ_C [cm]', '__Q.eU(1.4)*100', 0.002785, 1e-3, 0.00278521] ] },
  { id: 'A-BAR-03', checks: [
    ['ángulo de u_C desde la vertical [°] (direcciones propias del nudo)', '-Math.atan(__Q.bU(1)[0]/__Q.bU(1)[1])*180/Math.PI', -17.594, 3e-3, -17.6259] ] },
  { id: 'A-BAR-09', checks: [
    ['σ_3 [kgf/cm²] (la hoja usa F + = compresión)', '__Q.bSig(2)/__KCM2', -550, 1e-3, -549.958],
    ['σ_1 [kgf/cm²]', '__Q.bSig(0)/__KCM2', 177.35, 1e-3, 177.339],
    ['σ_2 [kgf/cm²]', '__Q.bSig(1)/__KCM2', 177.35, 1e-3, 177.339] ] },
  { id: 'A-HOL-01', checks: [
    ['σ aluminio [kgf/cm²] (libro: −116,2 MPa)', '__Q.eSig(0.15)/__KCM2', -1184.91, 1e-3, -1184.86],
    ['σ acero [kgf/cm²] (a mano: −290,49 MPa)', '__Q.eSig(0.4)/__KCM2', -2962.17, 1e-3, -2962.15],
    ['ΔL aluminio [cm] (libro: 0,363 mm)', '(__Q.eU(0.3)-__Q.eU(0))*100', 0.0363, 1e-3, 0.036322] ] },
  { id: 'A-HOL-02', checks: [
    ['σ en el tramo cargado [kgf/cm²] (−50 MPa)', '__Q.eSig(0.3)/__KCM2', -509.858, 1e-3, -509.858],
    ['u(A) [cm] (= −holgura)', '__Q.eU(0)*100', -0.02, 1e-3, -0.02],
    ['u(B) [cm] (−0,2 − 0,15 mm)', '__Q.eU(1)*100', -0.035, 1e-3, -0.035] ] },
  { id: 'A-HOL-03', checks: [
    ['σ en [0; 0,3] [kgf/cm²] (+90 MPa)', '__Q.eSig(0.15)/__KCM2', 917.745, 1e-3, 917.745],
    ['σ en [0,3; 1] [kgf/cm²] (−10 MPa)', '__Q.eSig(0.6)/__KCM2', -101.972, 1e-3, -101.972],
    ['u en x = 0,3 m [cm] (0,135 mm)', '__Q.eU(0.3)*100', 0.0135, 1e-3, 0.0135] ] },
  { id: 'A-HOL-04', checks: [
    ['σ en [0,3; 1] [kgf/cm²] (−100 MPa)', '__Q.eSig(0.6)/__KCM2', -1019.72, 1e-3, -1019.72],
    ['u(A) [cm] (la barra se corrió sin tocar A)', '__Q.eU(0)*100', 0.048, 1e-3, 0.048],
    ['u(B) [cm] (= holgura de B)', '__Q.eU(1)*100', 0.005, 1e-3, 0.005] ] },
];
// Caso aparte (tests/A-RES-01_resorte_union.json), resuelto a mano
const CASOS_EXTRA = [
  { id: 'A-RES-01', src: 'A-RES-01_resorte_union.json', checks: [
    ['|R_A| [kgf]', 'Math.abs(eLastSolveData.reacA)/__KGF', 1848.7, 1e-3],
    ['|R_B| [kgf]', 'Math.abs(eLastSolveData.reacB)/__KGF', 551.3, 1e-3],
    ['x donde N = 0 [cm]', '__Q.eN0()*100', 61.62, 1e-3],
    ['σ en x = 0 [kgf/cm²]', 'eLastSolveData.ends.sL[0]/__KCM2', 94.15, 1e-3],
    ['σ en x = 80⁻ [kgf/cm²]', 'eLastSolveData.ends.sR[__el(eLastSolveData.X,0.79)]/__KCM2', -28.08, 1e-3],
    ['σ en el tubo [kgf/cm²]', '__Q.eSig(0.95)/__KCM2', -43.87, 1e-3],
    ['Δ del resorte [cm] (se acorta)', 'eLastSolveData.springInfo[0].delta*100', -5.51e-5, 2e-3],
    ['u(80) [cm]', '__Q.eU(0.8)*100', 0.013216, 1e-3] ] },
  // Flexión sin cargas transversales (dic-2026: antes daban «Todas las cargas tienen valor cero»)
  { id: 'F-ASE-01', src: 'bateria/F-ASE-01.json', checks: [
    ['R_A [kN] = 12EIΔ/L³', 'Math.abs(__Q.fR(0))/1e3', 14.8148, 1e-4],
    ['M_A [kN·m] = 6EIΔ/L²', 'Math.abs(__Q.fM(0,"R"))/1e3', 44.4444, 1e-4],
    ['v_B [mm] (asentamiento impuesto)', '__Q.fV(6)*1e3', -10, 1e-6] ] },
  { id: 'F-AX-01', src: 'bateria/F-AX-01.json', checks: [
    ['N en [0; 3] [kN]', 'fLastSolveData.N_elem_arr[0]/1e3', 50, 1e-6],
    ['N en [3; 6] [kN]', 'fLastSolveData.N_elem_arr[fLastSolveData.nEl-1]/1e3', 0, ABS(1e-9)],
    ['σ máx [MPa] = N/A', '__Q.fSigMax()/1e6', 0.625, 1e-6] ] },
  { id: 'F-AX-02', src: 'bateria/F-AX-02.json', checks: [
    ['N en [0; 2] [kN] = P·b/L', 'fLastSolveData.N_elem_arr[0]/1e3', 40, 1e-6],
    ['N en [2; 6] [kN] = −P·a/L', 'fLastSolveData.N_elem_arr[fLastSolveData.nEl-1]/1e3', -20, 1e-6] ] },
  // E de tracción distinto al de compresión (dic-2026); referencias: fórmula cerrada, gabarito 5T 2021_02 e integración independiente
  { id: 'F-BIM-01', src: 'bateria/F-BIM-01.json', checks: [
    ['σ_t [kg/cm²] (Ejercitario #3)', '__Q.fSigT()/__KCM2', 1186.5306, 1e-6],
    ['σ_c [kg/cm²]', '__Q.fSigC()/__KCM2', -968.7982, 1e-6],
    ['flecha en la punta [mm] = ML²/2EI', 'Math.abs(__Q.fV(2))*1e3', 57.526416, 1e-6],
    ['giro en la punta [mrad] = ML/EI', 'Math.abs(__Q.fTh(2))*1e3', 57.526416, 1e-6] ] },
  { id: 'F-BIM-02', src: 'bateria/F-BIM-02.json', checks: [
    ['M_A [kN·m] (lineal −26,667)', '__Q.fM(0,"R")/1e3', -28.178296, 1e-4],
    ['M centro [kN·m]', '__Q.fM(2,"L")/1e3', 11.821704, 1e-4],
    ['v máx [mm]', '__Q.fVmax().v*1e3', 1.969767, 1e-4],
    ['σ_t en x = 0 [MPa] (arriba)', '__Q.fSigT()/1e6', 12.70989, 1e-4],
    ['σ_c en x = 0 [MPa] (abajo)', '__Q.fSigC()/1e6', -52.85277, 1e-4] ] },
  { id: 'F-BIM-03', src: 'bateria/F-BIM-03.json', checks: [
    ['R_B [kgf] (gabarito 126,135)', 'Math.abs(__Q.fR(2))/__KGF', 126.13496, 1e-5],
    ['M_A [kgf·cm]', 'Math.abs(__Q.fMr(0))/__KGCM', 25226.99, 1e-5],
    ['σ_t [kgf/cm²] (gabarito σ2)', '__Q.fSigT()/__KCM2', 137.5509, 1e-5],
    ['σ_c [kgf/cm²] (gabarito σ1)', '__Q.fSigC()/__KCM2', -445.7158, 1e-5] ] },
  { id: 'F-BIM-04', src: 'bateria/F-BIM-04.json', checks: [
    ['σ_t en la raíz [MPa] (con N)', '__Q.fSigT()/1e6', 3.35113, 2e-5],
    ['σ_c en la raíz [MPa]', '__Q.fSigC()/1e6', -11.23008, 2e-5],
    ['flecha en la punta [mm]', 'Math.abs(__Q.fV(2))*1e3', 2.400572, 1e-4],
    ['giro en la punta [mrad]', 'Math.abs(__Q.fTh(2))*1e3', 1.746017, 1e-4] ] },
  // Perfil de tabla desde la fila de Flexión (dic-2026): contornos armados con SPL desde s.tpl
  { id: 'F-PER-01', src: 'bateria/F-PER-01.json', checks: [
    ['I del IPE 300 [cm⁴] (tabla 8356)', 'fDrawnAnalysis(fSegs[0]).I*1e8', 8356, 1e-4],
    ['A [cm²] (tabla 53,8)', 'fDrawnAnalysis(fSegs[0]).A*1e4', 53.81, 1e-3],
    ['v máx [mm] = 5qL⁴/384EI (I de tabla)', '__Q.fVmax().v*1e3', 10.097535, 1e-4],
    ['σ máx [MPa] = M·c/I (I de tabla)', '__Q.fSigMax()/1e6', 80.780278, 1e-4] ] },
  // N térmico en Flexión (dic-2026): temperatura media en la fibra del baricentro con u = 0 en dos apoyos; resueltos a mano
  { id: 'F-NT-01', src: 'bateria/F-NT-01.json', checks: [
    ['N [kN] = −EAαΔT', 'fLastSolveData.N_elem_arr[0]/1e3', -600, 1e-9],
    ['σ [MPa] = −EαΔT (toda la sección)', '__Q.fSigC()/1e6', -7.5, 1e-9],
    ['M_A [kN·m] = 0', '__Q.fM(0,"R")/1e3', 0, ABS(1e-9)] ] },
  { id: 'F-NT-02', src: 'bateria/F-NT-02.json', checks: [
    ['N [kN] = −EAα·T(ȳ) (T no simétrica)', 'fLastSolveData.N_elem_arr[0]/1e3', -1478.4, 1e-9],
    ['M [kN·m] = EIα·ΔT/h', '__Q.fM(2,"L")/1e3', 58.203077, 1e-7],
    ['σ arriba [MPa] = −Eα·T_sup', '__Q.fSigC()/1e6', -96, 1e-7],
    ['σ abajo [MPa] = −Eα·T_inf = 0', 'Math.max(0, ...fLastSolveData.sigExt.pos)/1e6', 0, ABS(1e-6)] ] },
  { id: 'F-NT-03', src: 'bateria/F-NT-03.json', checks: [
    ['N en el tramo caliente [kN] = −EAαΔT·L₁/L', 'fLastSolveData.N_elem_arr[0]/1e3', -400, 1e-9],
    ['N en el tramo frío [kN]', 'fLastSolveData.N_elem_arr[fLastSolveData.nEl-1]/1e3', -400, 1e-9] ] },
  { id: 'F-NT-04', src: 'bateria/F-NT-04.json', checks: [
    ['máx |N| [kN] (u libre en B)', 'Math.max(...Array.from(fLastSolveData.N_elem_arr).map(Math.abs))/1e3', 0, ABS(1e-12)],
    ['v(L/2) [mm] = −αΔT·L²/(8h)', '__Q.fV(2.5)*1e3', -3.125, 1e-9] ] },
  // Tensor con tornillo, cable que se afloja y resorte con holgura (dic-2026): a mano con flexibilidades del voladizo
  //   f_ij = a²(3b − a)/6EI; N = k(P·f_BD − δ₀)/(1 + k·f_BB) para el tensor al techo
  { id: 'F-TEN-01', src: 'bateria/F-TEN-01.json', checks: [
    ['v_D [cm] = 2 (respuesta del ejercitario, sube)', '__Q.fV(4)*100', 2, 1e-3],
    ['v_D [cm] a mano con n = 26,99', '__Q.fV(4)*100', 1.9997938819540755, 1e-6],
    ['N tensor [kgf]', '__Q.fR(3)/__KGF', 2824.5631067961162, 1e-6],
    ['R_A [kgf] = P − N', '__Q.fR(0)/__KGF', -1824.5631067961162, 1e-6] ] },
  { id: 'F-TEN-02', src: 'bateria/F-TEN-02.json', checks: [
    ['N tensor [kgf] (cable flojo)', '__Q.fR(3)/__KGF', 0, ABS(1e-9)],
    ['cable flojo', 'fLastSolveData.contact[0].slack ? 1 : 0', 1, ABS(0)],
    ['v_D [cm] = −PL³/3EI', '__Q.fV(4)*100', -2.5396825396825395, 1e-6],
    ['le sobran [cm] = δ₀ − P·f_BD', 'fLastSolveData.contact[0].spare*100', 0.5428571428571427, 1e-6] ] },
  { id: 'F-TEN-03', src: 'bateria/F-TEN-03.json', checks: [
    ['N barra [kgf] (comprimida)', '__Q.fR(3)/__KGF', -368.9320388349513, 1e-6],
    ['v_D [cm]', '__Q.fV(4)*100', -3.1326090306672825, 1e-6] ] },
  { id: 'F-TEN-04', src: 'bateria/F-TEN-04.json', checks: [
    ['N puntal [kgf] = −R (compresión)', '-__Q.fR(3)/__KGF', -514.5631067961166, 1e-6],
    ['v_D [cm]', '__Q.fV(4)*100', -1.7127061180459235, 1e-6] ] },
  { id: 'F-GAP-01', src: 'bateria/F-GAP-01.json', checks: [
    ['R_B [kN] = (PL³/3EI − Δ)/(L³/3EI + 1/k)', '__Q.fR(3)/1e3', 5.671641791044775, 1e-6],
    ['v_B [mm]', '__Q.fV(3)*1e3', -4.835820895522387, 1e-6] ] },
  { id: 'F-GAP-02', src: 'bateria/F-GAP-02.json', checks: [
    ['R_B [kN] (no toca)', '__Q.fR(3)/1e3', 0, ABS(1e-9)],
    ['v_B [mm] = PL³/3EI', '__Q.fV(3)*1e3', -0.3375, 1e-6],
    ['faltan [mm] = Δ − v', 'fLastSolveData.contact[0].spare*1e3', 1.6625, 1e-6] ] },
  { id: 'F-GAP-03', src: 'bateria/F-GAP-03.json', checks: [
    ['R_B [kN] (resorte arriba)', '__Q.fR(3)/1e3', -5.671641791044775, 1e-6] ] },
  // Ejercitario Deflexión 2022 #4 con los datos del enunciado: tensor (atraviesa la viga) y resorte en paralelo
  // después de 0,20 cm. Doble integración: R = (qL⁴/8EI + M₀L²/2EI − Δ)/(L³/3EI + 1/(k_t + k_r))
  { id: 'F-TEN-05', src: 'bateria/F-TEN-05.json', checks: [
    ['N tensor [kgf] = k_t·(|v_B| − Δ)', '(fLastSolveData.supR[2])/__KGF', 980.2863761829653, 1e-6],
    ['resorte [kgf] = k_r·(|v_B| − Δ)', '(fLastSolveData.supR[3])/__KGF', 140.04091088328076, 1e-6],
    ['R_B total [kgf]', '__Q.fR(1.25)/__KGF', 1120.327287066246, 1e-6],
    ['v_B [cm]', '__Q.fV(1.25)*100', -0.34004091088328076, 1e-6],
    ['M_A [kgf·cm] = −qL²/2 − M₀ + R·L', '__Q.fM(0,"R")/__KGCM', -653084.0891167192, 1e-6],
    ['σ máx [kgf/cm²] = |M_A|/W', '__Q.fSigMax()/__KCM2', 653.0840891167193, 1e-6] ] },
  // Temperatura en Barras (dic-2026): Ejercitario Axial #10 y #16-86 resueltos a mano; dilatación libre
  { id: 'A-BT-01', src: 'bateria/A-BT-01.json', checks: [
    ['σ_1 [kg/cm²] con ΔT_1 = 611,1 °C (= −σ_adm)', '__Q.bSig(0)/__KCM2', -800, 1e-6],
    ['σ_2 [kg/cm²] = σ_1/(2 cos 30°)', '__Q.bSig(1)/__KCM2', -461.88022, 1e-6],
    ['σ_3 [kg/cm²] = σ_1/(4 cos 30°)', '__Q.bSig(3)/__KCM2', -230.94011, 1e-6] ] },
  { id: 'A-BT-02', src: 'bateria/A-BT-02.json', checks: [
    ['σ_III [kg/cm²] (problema 86, Δt₃ = 17,3 °C)', '__Q.bSig(4)/__KCM2', -104.09896, 1e-5],
    ['σ_I [kg/cm²]', '__Q.bSig(0)/__KCM2', 60.10156, 1e-5],
    ['σ_II [kg/cm²]', '__Q.bSig(2)/__KCM2', -104.09896, 1e-5] ] },
  { id: 'A-BT-03', src: 'bateria/A-BT-03.json', checks: [
    ['máx |N| [kN] (dilatación libre)', 'Math.max(...bLastSolveData.barForces.map(f => Math.abs(f.N)))/1e3', 0, ABS(1e-6)],
    ['u del apoyo móvil [mm] = α·ΔT·6 m', '__Q.bU(2)[0]*1e3', 2.88, 1e-9],
    ['v del nudo (1,5; 2) [mm] = α·ΔT·2 m', '__Q.bU(3)[1]*1e3', 0.96, 1e-9] ] },
];

// Ejemplos de la galería que son el mismo caso que la batería (campo bat): se reutilizan sus comprobaciones
const BAT = id => [...CASOS_BATERIA, ...CASOS_EXTRA].find(c => c.id === id).checks;

// ── Ejemplos resueltos de la galería (js/ejemplos.js), con su fórmula cerrada ──
const CASOS_EJEMPLOS = [
  { id: 'f-sa-q', checks: [['R_A [kN] = qL/2', '__Q.fR(0)/1e3', 30, 1e-4], ['M máx [kN·m] = qL²/8', '__Q.fMmax().v/1e3', 45, 1e-4], ['v máx [mm] = 5qL⁴/384EI', '__Q.fVmax().v*1e3', 6.328125, 1e-4], ['malla: v máx con 1 elemento [mm] = qL⁴/96EI (cúbica de Hermite)', 'fDiscVmax(fSolve({headless:true,n:1}))*1e3', 5.0625, 1e-6], ['malla: v máx con 2 elementos [mm] (nodo en el centro: exacto)', 'fDiscVmax(fSolve({headless:true,n:2}))*1e3', 6.328125, 1e-6]] },
  { id: 'f-sa-p', checks: [['R_A [kN] = P/2', '__Q.fR(0)/1e3', 10, 1e-4], ['M máx [kN·m] = PL/4', '__Q.fMmax().v/1e3', 20, 1e-4], ['v máx [mm] = PL³/48EI', '__Q.fVmax().v*1e3', 1, 1e-4]] },
  { id: 'f-vol-p', checks: [['M_A [kN·m] = −PL', '__Q.fM(0,"R")/1e3', -30, 1e-4], ['v máx [mm] = PL³/3EI', '__Q.fVmax().v*1e3', 3.375, 1e-4], ['θ punta [mrad] = PL²/2EI', 'Math.abs(__Q.fTh(3))*1e3', 1.6875, 1e-4]] },
  { id: 'f-vol-q', checks: [['M_A [kN·m] = −qL²/2', '__Q.fM(0,"R")/1e3', -36, 1e-4], ['v máx [mm] = qL⁴/8EI', '__Q.fVmax().v*1e3', 3.0375, 1e-4]] },
  { id: 'f-ea-q', checks: [['R_B [kN] = 3qL/8', '__Q.fR(6)/1e3', 22.5, 1e-4], ['M_A [kN·m] = −qL²/8', '__Q.fM(0,"R")/1e3', -45, 1e-4], ['M máx (+) [kN·m] = 9qL²/128', '__Q.fMext().M/1e3', 25.3125, 1e-4], ['x de M máx [m]', '__Q.fMext().x', 3.75, 1e-4]] },
  { id: 'f-ee-q', checks: [['M_A [kN·m] = −qL²/12', '__Q.fM(0,"R")/1e3', -30, 1e-4], ['M centro [kN·m] = qL²/24', '__Q.fM(3,"L")/1e3', 15, 1e-4], ['v máx [mm] = qL⁴/384EI', '__Q.fVmax().v*1e3', 1.265625, 1e-4]] },
  { id: 'f-cont', checks: [['R_B [kN] = 10qL/8', '__Q.fR(4)/1e3', 50, 1e-4], ['R_A [kN] = 3qL/8', '__Q.fR(0)/1e3', 15, 1e-4], ['R_C [kN]', '__Q.fR(8)/1e3', 15, 1e-4], ['M_B [kN·m] = −qL²/8', '__Q.fM(4,"L")/1e3', -20, 1e-4]] },
  { id: 'f-volad', checks: [['R_B [kN] = P·6/4', '__Q.fR(4)/1e3', 15, 1e-4], ['R_A [kN] = −P·2/4', '__Q.fR(0)/1e3', -5, 1e-4], ['M_B [kN·m] = −P·2', '__Q.fM(4,"L")/1e3', -20, 1e-4]] },
  { id: 't-vol', checks: [['τ máx [MPa] = 16T/πd³', '__Q.tTauMax().v/1e6', 81.487, 1e-4], ['φ punta [mrad] = TL/GJ', 'Math.abs(__Q.tPhi(1.5))*1e3', 61.115, 1e-4]] },
  { id: 't-tubo', checks: [['τ exterior [MPa] = T·R/J', '__Q.tTauMax().v/1e6', 58.765, 1e-4], ['φ punta [mrad]', 'Math.abs(__Q.tPhi(1.5))*1e3', 36.728, 1e-4]] },
  { id: 't-bie', checks: [['T_A [kN·m] = T·b/L', 'Math.abs(lastSolveData.reacA)/1e3', 1.8, 1e-4], ['T_B [kN·m] = T·a/L', 'Math.abs(lastSolveData.reacB)/1e3', 1.2, 1e-4], ['τ en AC [MPa]', 'Math.abs(__Q.tTau(0.4))/1e6', 42.441, 1e-4], ['τ en CB [MPa]', 'Math.abs(__Q.tTau(1.4))/1e6', 28.294, 1e-4], ['φ_C [mrad]', 'Math.abs(__Q.tPhi(0.8))*1e3', 14.147, 1e-4]] },
  { id: 't-esc', checks: [['T en S1 [kN·m]', 'Math.abs(__Q.tT(0.5))/1e3', 3, 1e-4], ['T en S2 [kN·m]', 'Math.abs(__Q.tT(1.4))/1e3', 1, 1e-4], ['τ en S1 [MPa]', 'Math.abs(__Q.tTau(0.5))/1e6', 70.736, 1e-4], ['τ en S2 [MPa]', 'Math.abs(__Q.tTau(1.4))/1e6', 79.577, 1e-4], ['φ punta [mrad]', 'Math.abs(__Q.tPhi(1.8))*1e3', 69.262, 1e-4]] },
  { id: 't-dist', checks: [['T_A [kN·m] = tL', 'Math.abs(lastSolveData.reacA)/1e3', 2, 1e-4], ['τ máx [MPa]', '__Q.tTauMax().v/1e6', 81.487, 1e-4], ['x de τ máx [m]', '__Q.tTauMax().x', 0, ABS(1e-9)], ['φ punta [mrad] = tL²/2GJ', 'Math.abs(__Q.tPhi(2))*1e3', 40.744, 1e-4]] },
  { id: 'a-esc', checks: [['N en S1 [kN]', '__Q.eN(0.5)/1e3', -30, 1e-4], ['N en S2 [kN]', '__Q.eN(1.4)/1e3', 20, 1e-4], ['σ en S1 [MPa]', '__Q.eSig(0.5)/1e6', -23.873, 1e-4], ['σ en S2 [MPa]', '__Q.eSig(1.4)/1e6', 40.744, 1e-4], ['δ punta [mm] = Σ NL/EA', '__Q.eU(1.8)*1e3', 0.043608, 1e-4], ['malla: δ punta con 1 elemento por segmento [mm] (exacta)', 'eSolve({headless:true,n:1}).ends.uR.slice(-1)[0]*1e3', 0.043608, 1e-4]] },
  { id: 'a-bie', checks: [['N en AC [kN]', '__Q.eN(0.25)/1e3', 40, 1e-4], ['N en CB [kN]', '__Q.eN(1)/1e3', -20, 1e-4], ['σ en AC [MPa]', '__Q.eSig(0.25)/1e6', 56.588, 1e-4], ['u_C [mm]', '__Q.eU(0.5)*1e3', 0.14147, 1e-4]] },
  { id: 'a-temp', checks: [['σ [MPa] = −E·α·ΔT', '__Q.eSig(0.5)/1e6', -96, 1e-4], ['N [kN]', '__Q.eN(0.5)/1e3', -30.159, 1e-4]] },
  { id: 'a-hol', checks: [['|R_B| [kN] = (Pa − Δ·EA)/L', 'Math.abs(eLastSolveData.reacB)/1e3', 21.726, 1e-4], ['|R_A| [kN]', 'Math.abs(eLastSolveData.reacA)/1e3', 78.274, 1e-4]] },
  { id: 'a-arm', checks: [['N barra 1 [kN] = −P/(2 sen θ)', '__Q.bN(0)/1e3', -25, 1e-4], ['N barra 2 [kN]', '__Q.bN(1)/1e3', -25, 1e-4], ['σ [MPa]', '__Q.bSig(0)/1e6', -50, 1e-4], ['R_y en A [kN]', '__Q.bR(1).Ry/1e3', 15, 1e-4], ['|R_x| en A [kN]', 'Math.abs(__Q.bR(1).Rx)/1e3', 20, 1e-4]] },
  // Un ejemplo por tipo de ejercicio (inventario dic-2026): los de la batería reutilizan sus comprobaciones
  ...[['f-def', 'F-DEF-01'], ['f-tri', 'F-FC-04'], ['f-par', 'F-FC-02'], ['f-hipex', 'F-HIP-EX'], ['f-giro', 'F-FC-03'], ['f-tensor', 'F-TEN-05'],
      ['f-torn', 'F-HIP-05'], ['f-ase', 'F-ASE-01'], ['f-gra', 'F-GRA-04'], ['f-nt', 'F-NT-01'], ['f-nt4', 'F-NT-04'], ['f-bim', 'F-BIM-01'],
      ['f-per', 'F-PER-01'], ['f-ax', 'F-AX-02'], ['t-esc2', 'T-AV-02'], ['t-lin', 'T-AV-05'], ['t-cono', 'T-AV-03'], ['t-cable', 'T-AV-01'],
      ['a-eje', 'A-EJE-01'], ['a-holT', 'A-HOL-01'], ['a-res', 'A-RES-01'], ['a-bar3', 'A-BAR-03'], ['a-mont', 'A-BAR-09'], ['a-bt', 'A-BT-01']]
     .map(([id, b]) => ({ id, checks: BAT(b) })),
  { id: 'f-holg', checks: [['R_B [kN] = (PL³/3EI − Δ)/(L³/3EI + 1/k)', '__Q.fR(3)/1e3', 5.671641791044775, 1e-6], ['v_B [mm]', '__Q.fV(3)*1e3', -4.835820895522387, 1e-6]] },
  { id: 'f-rig', checks: [['F en el tensor 1 [kN] = k·a·θ', '__Q.fR(1)/1e3', 9, 1e-4], ['F en el tensor 2 [kN] = k·L·θ', '__Q.fR(3)/1e3', 27, 1e-4],
    ['R_A [kN] (hacia abajo)', '__Q.fR(0)/1e3', -6, 1e-4], ['v_B [mm] = −L·θ', '__Q.fV(3)*1e3', -1.35, 1e-4]] },
  { id: 'f-grad-res', checks: [['R del resorte [kN] = δ/(L³/48EI + 1/k)', '__Q.fR(3)/1e3', 12.203390, 1e-6], ['M centro [kN·m] = −RL/4', '__Q.fM(3,"L")/1e3', -18.305085, 1e-6],
    ['v centro [mm] = −R/k', '__Q.fV(3)*1e3', -2.440678, 1e-6]] },
  { id: 'f-comp', checks: [['σ acero abajo [MPa] = n·M·ȳ/I_tr', '__Q.fSigT()/1e6', 19.085952, 1e-6], ['σ madera arriba [MPa] = −M·c/I_tr', '__Q.fSigC()/1e6', -2.064399, 1e-6],
    ['v máx [mm] = 5qL⁴/384·E_ref·I_tr', '__Q.fVmax().v*1e3', 1.622955, 1e-6]] },
  { id: 't-comp', checks: [['φ punta [mrad] = TL/ΣGJ', '__Q.tPhi(1)*1e3', 41.951880, 1e-6], ['τ máx [MPa] (núcleo, r = 20 mm)', '__Q.tTauMax().v/1e6', 67.123007, 1e-6]] },
  { id: 'a-peso', checks: [['N arriba [kN] = P + qL', 'eLastSolveData.ends.NL[0]/1e3', 36.646514, 1e-6], ['N abajo [kN] = P', 'eLastSolveData.ends.NR.slice(-1)[0]/1e3', 20, 1e-6],
    ['σ máx [MPa]', 'eLastSolveData.ends.sL[0]/1e6', 51.844212, 1e-6], ['δ [mm] = PL/EA + qL²/2EA', '__Q.eU(300)*1e3', 60.103818, 1e-6]] },
  { id: 'a-comp', checks: [['δ [mm] = PL/ΣEA', '__Q.eU(0.25)*1e3', -0.115191, 1e-5], ['N [kN]', '__Q.eN(0.1)/1e3', -150, 1e-6],
    ['σ acero [MPa] = E_1·ε', 'eLastSolveData.eps[0]*200e9/1e6', -92.152440, 1e-5], ['σ latón [MPa] = E_2·ε', 'eLastSolveData.eps[0]*105e9/1e6', -48.380031, 1e-5]] },
  { id: 'a-cono', checks: [['δ [mm] = 4PL/πE·d₁d₂ (40 elementos: EA del centro de cada uno)', '__Q.eU(1)*1e3', 0.397887, 5e-4],
    ['σ en la punta [MPa] = P/A(20 mm)', 'eLastSolveData.ends.sR.slice(-1)[0]/1e6', 159.154943, 1e-6], ['σ en el empotramiento [MPa]', 'eLastSolveData.ends.sL[0]/1e6', 39.788736, 1e-6]] },
];
