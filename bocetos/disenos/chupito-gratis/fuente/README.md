# Chupito gratis: cómo se hizo la versión de imprenta (26-10-2026)

`PARA-IMPRENTA/` es lo que se envía: el PDF (y su versión con marcas de corte), los PNG y JPG a 1200 ppp, el logo en
vector y `LEEME-IMPRENTA.txt` con las especificaciones. `_v1-anterior/` guarda la primera exportación (25-10), que se hizo
con capturas del navegador.

## Qué se pidió

El mismo diseño, exportado a la mejor calidad para imprenta:
- el reverso con el mosaico continuo hasta el borde, sin las líneas del marco interior;
- el logo bien definido.

## Cómo está hecho

- **Logo** (`logo_limpio.py`). El logo de marca es un calco con bordes que ondulan entre 5 y 10 unidades. Se ha
  redibujado con geometría limpia sobre sus mismas medidas: verticales y horizontales exactas, esquinas circulares,
  curvas ajustadas por mínimos cuadrados a los vértices del calco y estrellas regulares. Después se pasa a líneas y
  curvas Bézier (`beziers.py`, ajuste de Schneider).
  - Se desvía del calco 1,3 unidades de media, unos 0,03 mm en el reverso.
  - Comprobación: `python logo_limpio.py . ../../logo/lettering-kufi/wordmark.json --png`.
- **Tarjeta** (`imprenta.py`). `python imprenta.py <carpeta>` genera todo en unos 3 minutos.
  - Mide 90 × 55 mm con 3 mm de sangrado y 1200 ppp (4535 × 2882 px).
  - Cada cara es un fondo aplanado (sin transparencias) y, encima, todo lo nítido en vectorial.
  - Las letras se convierten en curvas. Se usan Anton y Nunito 900 de `.next/static/media`, maquetadas con HarfBuzz
    como hace el navegador.
  - La maqueta cuadra con la primera versión a ±1 px (0,02 mm).
  - PDF: TrimBox y BleedBox definidos y DefaultRGB con perfil sRGB, generado con PyMuPDF.
  - JPG (27-10): los mismos píxeles que el PNG, calidad 100, 4:4:4, 1200 ppp y perfil sRGB incrustado
    (`save_jpg`). Difieren del PNG en ±1 nivel de media; el PNG sigue siendo el master sin pérdidas.
  - Dependencias: `pip install --user fonttools brotli uharfbuzz` (más pymupdf, numpy, scipy, shapely y Pillow).
- **Reverso**. Es el lacado de khatam de la primera versión, generado a 1200 ppp nativos (antes se ampliaba desde
  960) y sin el marco.
- **Anverso**. La medalla sale del PNG sin pérdidas (`estilos/negro-rubi-plata/medalla.png`), no del WebP, y se
  remuestrea una sola vez.

## Trampas

- **Sombras de Chrome**: el render aprobado tiene un desenfoque con σ igual al valor del blur, no a la mitad como
  dice la especificación CSS. Está medido en sus capas: σ = radio coincide al 0,1 %. Las sombras de la medalla giran
  con ella porque los filtros se aplican antes del `transform`.
- **MuPDF y los trazos discontinuos**: MuPDF ignora `stroke-dasharray` en SVG, así que los trazos discontinuos se
  dibujan uno a uno.
- **No re-renderizar la medalla**: `medal.py` y sus texturas cambiaron el 25-10 y hoy saldría con otro patrón de
  rosetas.
- **CMYK**: no hay perfil FOGRA39 en el equipo. Se entrega en sRGB; si la imprenta pide CMYK, hay que preguntar su
  perfil y convertir.