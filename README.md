# MM1 Libre

**Versión 4.0 · diciembre 2026** · <https://mm1fem.netlify.app>

Aplicación web libre y gratuita para resolver por el **método de los elementos finitos (FEM 1D)**
los problemas de **Mecánica de Materiales I** (FIUNA, Paraguay). Funciona en el navegador, en
computadora y en celular, sin cuenta ni instalación. Los cálculos se hacen en el dispositivo:
no se manda ningún dato a un servidor.

| Módulo | Qué resuelve | Resultados |
|---|---|---|
| **Torsión** | Ejes circulares macizos, huecos, cónicos o de dos materiales; extremos empotrados, libres o con resorte | T(x), φ(x), τ(x), τ(r) en la sección, reacciones, malla y convergencia |
| **Flexión** | Vigas de Euler-Bernoulli con cualquier cantidad de apoyos, resortes, asentamientos, cargas térmicas y axiales; secciones rectangular, circular, I, T, compuestas y dibujadas en un editor tipo AutoCAD (perfiles de tabla, hormigón armado, varias piezas) | V(x), M(x), θ(x), v(x), σ(y) y τ(y) en la sección, reacciones |
| **Axial · Ejes** | Barras en línea con cambios de sección, holguras, uniones con resorte y temperatura | N(x), u(x), σ(x), ε(x), reacciones |
| **Axial · Barras** | Armaduras planas articuladas, isostáticas o hiperestáticas, con errores de montaje | N, σ y alargamiento por barra, desplazamientos, reacciones, deformada |

Además: lectura de valores en cualquier x, **lámina A4 para entregar** (PDF o PNG con rótulo, ID de
cálculo y código QR que abre el mismo cálculo), enlace para compartir con los datos comprimidos
adentro, PNG y CSV de los resultados, modo día (cuaderno) y noche, 49 ejemplos resueltos (uno por cada tipo de
ejercicio del curso que la app resuelve) con su fórmula cerrada o su fuente, y un manual de uso dentro de la app.

## Uso

Entrá a <https://mm1fem.netlify.app>. Para usarla desde una copia local, serví la carpeta por HTTP
(abrir `index.html` con doble clic calcula igual, pero algunos navegadores bloquean las imágenes del
manual y las letras de la lámina bajo `file://`):

```bash
python -m http.server
# luego abrir http://localhost:8000/index.html
```

## Desarrollo

HTML, CSS y JavaScript sin frameworks, sin bundler ni dependencias de Node. Los scripts se cargan en
este orden (importa): `theme.js` → `draw.js` → `shared.js` → `torsion.js` → `flexion-model.js` →
`flexion-solve.js` → `flexion-view.js` → `axial.js` → `lamina.js` → `main.js`.

Para revisar la sintaxis sin ejecutar:

```bash
for f in js/*.js; do node --check "$f"; done
```

La versión se cambia en `APP_VERSION` (`js/shared.js`) y, a mano, en tres lugares de `index.html`:
`<title>`, `.ver` del encabezado y el pie del manual.

### Validación

`tests/bateria/` tiene ejercicios de la cátedra con sus valores de referencia (`_esperado`); la
tabla de `tests/bateria/README.md` compara la referencia con lo que da la app. Cada archivo se abre
desde **Abrir** en la app.

`tests/correr.html` corre todas las comprobaciones en el navegador: abrí
`https://mm1fem.netlify.app/tests/correr.html` (o la copia local servida por HTTP, p. ej.
`python -m http.server` y `http://localhost:8000/tests/correr.html`). Carga cada caso en la app, calcula y
compara con la referencia: la batería (también contra el valor que daba la app al armarla, para detectar
cualquier número que cambie), las fórmulas cerradas, A-RES-01 y los 49 ejemplos de la galería (290 comprobaciones).
El inventario de tipos de ejercicio (qué resuelve la app, qué resuelve a medias, qué no y qué funciones
faltan) está en `tests/inventario.md`. Los casos y
las tolerancias están en `tests/casos.js`. Lo que el navegador tenía guardado se restituye al terminar.

## Documentación

- [TECHNICAL.md](TECHNICAL.md): documentación técnica (arquitectura, solvers, unidades, signos,
  formato de archivos y enlaces, lámina A4).
- [CLAUDE.md](CLAUDE.md): guía detallada de la arquitectura para trabajar en el código.
- `vendor/README.md` y `assets/fonts/README.md`: bibliotecas y letras de terceros con sus licencias.

## Autor

Celso Gómez — Facultad de Ingeniería, Universidad Nacional de Asunción (FIUNA), Paraguay.
