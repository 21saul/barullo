# Movimiento

El movimiento en Barullo es lento, escaso y con origen físico. Lo que se mueve lo hace porque en el club se mueve (un
neón zumba, una bola gira, una cinta corre) o porque ayuda a orientarse (una tarjeta que se eleva, un título que sube).

## Tokens (`globals.css`)

| Token | Valor | Uso |
|---|---|---|
| `--ease-soft` | `cubic-bezier(0.22, 1, 0.36, 1)` | Casi todo: entradas, desplazamientos, escalas |
| `--dur-fast` | 150 ms | Color (hover de botones, enlaces, filetes) |
| `--dur-base` | 240 ms | Forma y posición (tarjetas, chips, iconos que giran) |
| `--dur-slow` | 420 ms | Entradas de bloques |
| `--animate-marquee` | 30 s lineal infinito | Tira de fotos de la galería (`NightIndex`); antes, la cinta de fechas |
| `--animate-pulse-dot` | 1,6 s | Punto de «Próxima noche» |
| `--animate-sheen` | 4,5 s | Cromo del wordmark |
| `--animate-neon` / `--animate-blink` / `--animate-glint` | 9 s / 3 s / 3,6 s | Vida del riad |
| `fill-x` | 5 s lineal | Barrita de progreso del pase automático |

## Microinteracciones por pieza

| Pieza | Reposo → hover/foco | Activo |
|---|---|---|
| Botón primario | `bg-acid` → `bg-milk` (150 ms) | `scale-[0.98]` |
| Botón contorno | `border-edge text-milk` → `border-acid text-acid` | `scale-[0.98]` |
| Enlace de texto | `text-ash` → `text-acid` / `text-milk` | — |
| Plato con `ArrowUpRight` | el disco `rotate-45` (240 ms) | — |
| Plato con `ArrowRight` | el disco `translate-x-0.5` | — |
| Tarjeta `card` | `border-rule bg-coal` → `border-edge bg-slate` (240 ms) | — |
| Imagen en tarjeta | `scale-[1.04]` 500 ms `ease-soft` (`group-hover`) | — |
| Fila de noche | fondo `coal`, título `text-acid`, cartel `scale-105` 300 ms | — |
| Chip | `border-acid` al pasar; encendido `bg-milk text-void` sin transición de forma | `aria-pressed` |
| Miniatura de la regla | `-translate-y-2 scale-115 ring-acid` con rebote `cubic-bezier(.34,1.5,.64,1)` 300 ms | `aria-current` |
| FAQ | el «+» gira 45° (200 ms) | `open:ring-edge` |
| Menú móvil | sin animación: aparece y desaparece (es más rápido y no marea) | — |
| Punto interactivo 3D | anillo `animate-ping` continuo; etiqueta aparece al pasar/tabular (escritorio) | |
| Sello al enviar | `sello-golpe` 0,6 s: cae grande, golpea, rebota y queda torcido 8° | |

## Aparición al hacer scroll (`reveal`)

CSS puro con `animation-timeline: view()` dentro de `@supports`: donde el navegador no lo entiende (WebView de iOS)
no se aplica nada y el contenido se ve entero desde el principio. `reveal` sube 24 px y aparece entre `entry 15%` y
`cover 35%`; `reveal-2`/`reveal-3` escalonan un mosaico. Nunca con `IntersectionObserver` + opacidad 0 por defecto:
si el JS no corre, la página se queda en blanco.

El texto del héroe interior usa `hero-rise` (0,9 s, escalonado 0 / 80 / 180 / 280 ms) al cargar.

## Carruseles y tiras que se mueven solas

- Pase automático de 5 s; al tocar, pausa de 7 s; con el ratón encima, parado; solo corre si el bloque está a la vista
  (`IntersectionObserver` al 35 %) y nunca con `prefers-reduced-motion`.
- Las diapositivas laterales se giran ±5° y encogen un 7 % según la distancia (`tween` de Embla), sin estado de React
  por fotograma: `transform` directo en el nodo.
- El muro de fotos corre por `requestAnimationFrame` con `translate3d`, cada columna a su velocidad y sentido; se
  frena al 25 % con el ratón encima y tiene botón «Pausar» (WCAG 2.2.2).

## Héroes animados

Dos formas, las dos del universo del club:

1. **Vídeo en bucle** (`HeroVideo`): dos másteres (9:16 y 16:9) renderizados en Blender o Remotion, bucle perfecto
   (todo depende de `t = frame / duración` con ciclos enteros), póster = fotograma 0, presupuesto 1,5–2,2 MB por
   vídeo (VP9 + H.264 a dos pasadas, el peso manda). Se carga diferido, solo el máster que toca, con botón de pausa.
2. **Render fijo con capas de vida** (`HeroRiad`, `StillHero`): la imagen pinta al instante (AVIF/WebP/JPEG a tres
   anchos, `<picture>`) y la animación se añade en capas ligeras que salen del mismo render: cada neón es un *light
   group* y su luz, recortada, se resta un instante con `mix-blend-mode: difference` (`animate-blink`, 3 s, desfasados);
   la bola de espejos es un vídeo de solo su luz, sumado con `plus-lighter`, cuyo póster es el fotograma 0. Sin vídeo
   o con reducir movimiento se ve la imagen completa y quieta.

Carácter obligatorio: lento (≈ 5 % del encuadre por segundo), una sola luz de color, sin flashes, estrobos, pulsos
a tempo ni temblores de cámara; grano fino como mucho. Lo que se mueve tiene que ser lo que se mueve en el club.

Pipeline: `tools/blender-pipeline` (`bp.setup()`), escena entera en Python con argumentos, renders largos lanzados
como proceso independiente (WMI) con baldosas; separación por grupos de luz y empalme en `bocetos/animaciones/riad/`
(`comp.py`, `overlays.py`, `frames_to_video.py`, `hero_encode.js`). Remotion en `remotion/` para piezas 2D y plantillas
de Instagram. Documentación: `docs/hero-riad.md`, `docs/agenda.md`.

## Viaje de cámara entre la home y las secciones (el patrón de cada héroe)

Cada sección que tiene punto en el riad de la home lleva el mismo trío, y es lo que se espera de las que vengan:

1. **Héroe fijo desde la misma escena** (`StillHero` + bloque generado en `heroes.ts`): una cámara en perspectiva del
   riad (`riad2.py cam=persp`), apaisado 16:9 y vertical 4:5, con el neón parpadeando por capas. El título abajo a la
   izquierda; el encuadre deja ese rincón tranquilo. Se eligen tres o cuatro encuadres a 640×360 y 24 muestras antes
   del render caro, y se enseñan en un tablero.
2. **Viaje de ida** (`TravelLink` en el punto del riad): clip de 2,5 s a 60 fps reales, sin desenfoque de movimiento,
   1920×800 / 1080×1350, del plano de la home al del héroe (`riad2.py travel=1`; la cola `render_cola.cmd`). La capa se
   desliza del marco del riad a la caja del héroe y sólo anima `transform`, `clip-path` y `opacity`.
3. **Viaje de vuelta** (`HomeTravelLink`, el logo): el mismo clip al revés desde el héroe al riad, si el héroe sigue a
   la vista.

Alrededor, los fundidos: `main.depart` al salir (lo de debajo del héroe, su texto y sus velos se apagan en 0,45 s) y
`main.arrive` al llegar: el fijo aparece limpio como el último fotograma, los velos (`.hero-veil`) se funden encima, el
título sube detrás y lo de debajo aparece subiendo; en la home, la luz de la bola y los puntos se encienden poco a
poco. Ningún cuadro debe saltar: ni color (los clips llevan la matriz BT.709 etiquetada), ni negro (la capa no se
retira hasta que la imagen de destino está decodificada), ni texto que aparece de golpe.

Reglas para cada héroe nuevo:

- **Que no se parezca a otro.** Cada uno tiene su tema propio y su altura de cámara: cabina con neón (agenda, de frente a
  la altura de la pista), salón desde arriba (club), pared de fotos en escorzo (galería), taquilla a la altura de los
  ojos de quien llega (contacto). Si al fondo asoma el tema de otro héroe, cierra el objetivo o cambia el punto.
- **Clips v2**: AV1 de 10 bits + H.264, BT.709 etiquetado, `-v2` en el nombre (`to_web.py`); el navegador elige con
  `mediaCapabilities`, y el clip se baja entero a memoria antes de poder arrancar.
- **Medir, no mirar**: primer fotograma contra el render de la home, último contra el fijo, color en el navegador
  (`color_check.cjs`) y fotogramas presentados en un Chrome con GPU y el render parado.

Todo en `src/components/home/travel.tsx` y `src/content/travel.ts`; el método y las trampas, en `docs/agenda.md` §3.
Calidad: nítido en todo momento, nada de desenfoque ni interpolación; es lo que pidió el usuario y lo que separa esto
de una transición cualquiera.

## Rendimiento

- Solo `transform` y `opacity` se animan; `will-change-transform` en lo que corre por rAF.
- Vídeos: `preload="none"`/`"metadata"`, `muted playsInline loop`, montados solo cuando toca (ocultar un `<video
  autoPlay>` con CSS no evita que se descargue). `saveData` y 2g: sin vídeo.
- Nada de JS por fotograma que toque el estado de React.
- `prefers-reduced-motion: reduce` apaga animaciones y transiciones en todo el sitio (regla global en `globals.css`);
  cada pieza que se mueve sola además comprueba `matchMedia` y se queda quieta.

## GSAP (05-11-2026)

GSAP 3 + ScrollTrigger + `@gsap/react` desde `src/lib/gsap.ts` (`MOTION_OK`, `WIDE_MOTION`). Reglas:
- Todo dentro de `gsap.matchMedia()` con `MOTION_OK`: con «reducir movimiento» no se registra nada.
- Estados de partida con `from`/`fromTo` desde JS, nunca en CSS: sin JS la página se ve entera.
- Arrastre (`scrub`) antes que reloj: lo que se mueve va al ritmo del pulgar.
- Sólo en componentes de cliente de `components/fx`, `club` y `gallery`; cada ruta carga lo suyo.
