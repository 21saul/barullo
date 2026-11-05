# «El arco»: héroe de /eventos-privados y viaje de cámara desde la home (27-10-2026)

El arco de celosía de frente, con la taquilla a la derecha y un cuadro a la izquierda: la puerta a otra sala, que es
la metáfora de proponer tu noche (encuadre C de `../club-salon/tests_club.cmd`; P2 en escorzo metía la vitrina
delante y P3, de cerca, se quedaba sin contexto). La sala de detrás va más encendida que en la home (`next=70`) y el
arco con más luz (`archl=22`); en el viaje suben desde el nivel de la home (`next0=14 archl0=14`, misma rampa que el
panel del pavés). El punto «Propón tu noche» de la home es el arco. Método y parte web en `docs/agenda.md`.

| Fichero | Qué hace |
|---|---|
| `render_propon.cmd` | Fijos 16:9 y 4:5 a 512 muestras con `comp.py`, y los dos viajes a calidad máxima. Resumible |
| `renders/` | Másteres |

`../render_next_all.cmd` lo lanza detrás de los cuadros. Exportar: `python ../agenda-cabina/to_web.py <dir> propon`
(perfil `propon`: `propon-v1-*`, `riad-travel-propon-*`, bloque `<propon:generated>` de `PROPON_ARCO`, interruptor
`PROPON_TRAVEL_READY`).

Encuadres: apaisado `lens=32 campos=5.3,1.6,1.3 camtgt=5.45,7.0,1.35 shifty=0.03`; vertical
`lens=30 fit=v campos=5.4,2.6,1.3 camtgt=5.45,7.0,1.5 shifty=0.02` (el arco entero y centrado, la lámpara de
estrella a la izquierda).

## Actualización (27-10, noche): el arco solo, a 42 mm

Con el C a 32 mm la taquilla asomaba a la derecha, y la taquilla es ahora el héroe de /entradas. A 42 mm desde el
mismo punto el arco queda solo y centrado (prueba p4). El vertical no cambia (ya no la incluía). `render_propon.cmd`
admite `stills`; salidas en `C:/Users/Veintiuno/barullo-render/riad/propon`.
