# MM1-FEM Libre

Aplicación web educativa para el cálculo de elementos sólidos continuos por el método de
elementos finitos (FEM), para la cátedra de Mecánica de Materiales 1 (MM1).

JavaScript vanilla, sin build ni dependencias de Node. Tres módulos conmutables:

- **Torsión** — barras circulares (macizas/huecas, variables y bimateriales) bajo momento torsor.
- **Flexión** — vigas Euler-Bernoulli: deflexión, giro, momento, cortante, tensión normal y
  esfuerzo rasante, con secciones rect/circular/I/T/compuestas, cargas térmicas y axiales.
- **Axial** — *Ejes* (barra escalonada 1D con contacto/holguras y térmica) y *Barras* (truss plano 2D).

## Uso

No requiere instalación. Para que las capturas del manual carguen correctamente, conviene
servir la carpeta por HTTP en lugar de abrir el archivo directamente:

```bash
python -m http.server
# luego abrir http://localhost:8000/index.html
```

Abrir `index.html` con doble clic también funciona para todo el cálculo; solo las imágenes del
manual pueden no mostrarse bajo `file://` en algunos navegadores.

## Desarrollo

No hay bundler ni transpilación. Para verificar sintaxis de un archivo sin ejecutarlo:

```bash
node --check js/shared.js
node --check js/torsion.js
node --check js/flexion.js
node --check js/axial.js
node --check js/main.js
```

Ver [TECHNICAL.md](TECHNICAL.md) para la documentación técnica interna y [CLAUDE.md](CLAUDE.md)
para la guía de arquitectura.
