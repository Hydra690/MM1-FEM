# Letras para el PDF de la lámina

jsPDF necesita letras TrueType (.ttf) para incrustarlas en el PDF. Estas son copias **recortadas**
(solo latín, griego, flechas, operadores y signos que usa la app) para que pesen poco; se descargan
recién al exportar a PDF.

| Archivo | Origen | Licencia |
|---|---|---|
| `Geist-Regular.ttf`, `Geist-SemiBold.ttf`, `Geist-Italic.ttf` | Geist (Vercel), paquete npm `geist` 1.9.2, `dist/fonts/geist-sans` | SIL Open Font License 1.1 (`../OFL-Geist.txt`) |
| `GeistMono-Regular.ttf`, `GeistMono-SemiBold.ttf` | Geist Mono, mismo paquete, `dist/fonts/geist-mono` | SIL Open Font License 1.1 (`../OFL-Geist.txt`) |
| `osifont-lgpl3fe.ttf` | osifont (github.com/hikikomori82/osifont), variante LGPL | GNU LGPL v3 con excepción de fuentes |
| `DejaVuSans-sub.ttf` | DejaVu Sans 2.37 (solo griego, flechas, operadores, ✓ y ⚠: glifos que Geist no tiene) | Licencia Bitstream Vera + cambios de DejaVu en dominio público (`LICENSE-DejaVu.txt`) |

Recorte hecho con `pyftsubset` (fontTools 4.67), sin hinting. Los nombres de las familias no cambian;
ningún nombre contiene "Bitstream" ni "Vera".
