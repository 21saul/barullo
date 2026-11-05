# «La taquilla»: héroe de /contacto y viaje de cámara desde la home (27-10-2026)

El quiosco de zellige con el neón de la taquilla era el punto «Entradas» de la home, que llevaba a /agenda (y su viaje
acababa en la cabina, que no es lo que se pulsó). El 28-10 el usuario quitó «Entradas» (repetía la agenda) y el punto
pasa a ser «Contacto» → /contacto: la taquilla es el mostrador del club, donde se pregunta, se compra y se pide. Su
héroe es el quiosco de frente, a la altura de los ojos de quien llega, con el farol delante y la sala detrás. Misma escena que la
home (`../riad/riad2.py`, `cam=persp`), mismo método que «La cabina» (`../agenda-cabina/README.md`, `docs/agenda.md` §3).

| Fichero | Qué hace |
|---|---|
| `render_taquilla.cmd` | Fijos 16:9 (3200×1800) y 4:5 (1080×1350) a 512 muestras + `comp.py` (tags `taq_w`, `taq_m`), y los dos viajes a calidad máxima (150 fotogramas a 60 fps reales, sin desenfoque, 96 muestras; `travel_tw/`, `travel_tn/`). Resumible; con `stills` solo hace los fijos. Lo llama `../render_cola.cmd` |
| `tests_vistas*.cmd` | Las pruebas de punto de vista (640×360 o 432×540 a 24 muestras, ~1 min cada una): taquilla (t1–t9, tm1–tm2), y también las que cambiaron el club (c1–c6, cm1–cm2), la galería (g4, g4b, gm1–gm3) y propón (p4, pm0) para que ningún héroe se parezca a otro |

Salidas en `C:\Users\Veintiuno\barullo-render\riad\taquilla` (local y permanente). Publicar en las dos copias del
sitio: `python ../agenda-cabina/to_web.py C:/Users/Veintiuno/barullo-render/riad/taquilla taquilla` (fijos; cuando
estén los dos viajes, también los clips `riad-travel-contacto-*` y `CONTACTO_TRAVEL_READY`). En la web parpadea el neón del quiosco (pase
`entr_off` de comp.py), no el cúfico. El cartel dice ENTRADAS: cambiarlo obligaría a rehacer la home y el viaje de la
agenda, y en un club la taquilla es el sitio natural para preguntar.

Encuadre elegido (t6): `lens=30 campos=7.75,2.2,1.55 camtgt=6.35,3.6,1.35`, `backlight=1.0` (el panel del pavés más
bajo que en la home, para que mande el cartel). Por qué: desde cualquier punto que lea el cartel de frente salen al
fondo el pavés con el neón (izquierda) y el arco (derecha); a 45–55 mm (t7–t9) seguían asomando y la imagen se
aplanaba. A 30 mm el cartel domina, el farol tapa medio arco y el fondo cuenta que detrás está el club. Propón pasó a
42 mm para quedarse con el arco solo.

Los viajes se renderizan en tramos de 25 fotogramas, cada uno en un Blender nuevo (el bucle `for %%p in (...)` de los
`.cmd`): un proceso que lleva horas se degrada en este PC (la GPU se queda esperando a la memoria y el fotograma pasa
de 3 a 5,5 minutos); cada tramo cuesta unos dos minutos de arranque y se salta si su último fotograma ya existe.
