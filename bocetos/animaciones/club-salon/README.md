# «El salón»: héroe de /club y viaje de cámara desde la home (27-10-2026)

La misma escena del riad (`../riad/riad2.py`) vista desde un pufe del rincón de té: la bandeja de latón con la tetera
y los vasos, los pufs, el farol, la alfombra y, al fondo, la cabina bajo el neón y los cuadros. El punto «El club» de
la home es la alfombra, así que el viaje de cámara aterriza aquí. Método, trampas y la parte web (StillHero,
TravelLink, to_web.py) están en `docs/agenda.md`, que fue el primer héroe hecho así; aquí sólo lo propio de este.

| Fichero | Qué hace |
|---|---|
| `tests_club.cmd`, `tests_club2.cmd` | Las pruebas de encuadre (640×360 y 384×480, 24 muestras, dos minutos cada una): A el salón, B la alfombra a ras de suelo (un farol tapa la cámara), C el arco de frente (mejor para «Propón tu noche»), D contrapicado a la bola (enseña el techo negro del diorama); y las variantes A2, A3 y la vertical |
| `render_club.cmd` | La tanda definitiva: fijos 16:9 (3200×1800) y 4:5 (1080×1350) a 512 muestras con su `comp.py` (base y neón apagado), y los dos viajes (60 fotogramas, `far=120`, el panel del pavés de 3,5 a 1,5 en la primera mitad). Resumible |
| `renders/` | Másteres: fijos, pases, viajes fotograma a fotograma y storyboards |

Exportar a la web cuando acabe (los dos .cmd escriben en el scratchpad de la sesión, `set R=`):

```
python ../agenda-cabina/to_web.py <dir de render> club
```

Deja `club-v1-*` en `public/media/heroes`, `riad-travel-club-*` en `public/media/brand`, reescribe el bloque
`<club:generated>` de `CLUB_SALON` (heroes.ts, `ready: true`) y enciende `CLUB_TRAVEL_READY` (travel.ts) en las dos
copias. La página /club cambia sola de la alfombra voladora a este fijo cuando `CLUB_SALON.ready` es true.

Encuadres elegidos (A3 y la tercera vertical):

- Apaisado: `lens=26 campos=6.2,0.1,1.15 camtgt=2.8,2.8,0.7 shifty=0.05 backlight=1.5`. Todo el salón: el neón arriba
  a la izquierda del centro, la bandeja abajo en el centro, la alfombra con el «barullo» y los cuadros a la derecha,
  el farol en el borde izquierdo; la esquina inferior izquierda (un pufe oscuro) queda para el título.
- Vertical 4:5: `lens=26 fit=v campos=5.6,-0.6,1.15 camtgt=1.9,2.9,0.9 shifty=0.02`. El neón entero arriba, la bola
  asoma por la esquina superior derecha, la bandeja y los pufs abajo. Con `camtgt` en x=2,9 el neón salía cortado por
  la izquierda: con el ajuste vertical, el campo horizontal es estrecho (sensor de 24 mm) y hay que girar más.
- `backlight=1.5` (la home va a 3,5; la cabina, 0,5): el salón está más lejos del pavés y a 0,5 quedaba apagado.

## Actualización (27-10, noche): «El salón» v2, desde arriba

El encuadre A3 (desde la pista, con el neón cúfico de fondo) quedaba casi igual que «La cabina» de /agenda, y el
usuario pidió que ningún héroe se pareciera a otro. El v2 mira el salón desde arriba, como desde un altillo: la
bandeja de té con los vasos, los pufs y el farol delante, la alfombra «barullo» en la pista y la cabina en la esquina,
sin el neón (pruebas c1–c6 y cm1–cm2 en `../entradas-taquilla/tests_vistas3.cmd` y `tests_vistas6.cmd`).

- `render_club_v2.cmd`: fijos `salon2_w`/`salon2_m` (tags `clb2_w`, `clb2_m`) y viajes `travel_cw/`, `travel_cn/`,
  apaisado `lens=24 campos=5.3,-0.4,2.7 camtgt=3.2,2.9,0.2`, vertical `lens=22 fit=v campos=5.0,-0.2,2.8
  camtgt=3.3,2.6,0.25`, `backlight=1.5`. Con `stills` sólo los fijos. Lo llama `../render_cola.cmd`.
- Salidas en `C:/Users/Veintiuno/barullo-render/riad/club` (los fijos v1 también están allí). `to_web.py ... club`
  publica ya la v2 (`club-v2-*`, nombres versionados) y cambia el texto alternativo con la imagen.
- `render_travel_hq.cmd` (los viajes del A3) se borró: nunca llegó a renderizar.
