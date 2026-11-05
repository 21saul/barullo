/**
 * Assets animados de marca. Están centralizados aquí porque el héroe de la
 * home va a cambiar: ahora mismo muestra el wordmark, y pasará a mostrar el
 * personaje hyperpop en cuanto esté renderizado. Cambiando `HERO_LOOP` se
 * cambia la home entera, sin tocar componentes.
 */
export interface BrandFormat {
  webm: string;
  mp4: string;
  poster: string;
}

export interface BrandLoop {
  /** Vertical/cuadrado: el que se sirve en móvil. */
  narrow: BrandFormat;
  /** Apaisado: el que se sirve de sm en adelante. */
  wide: BrandFormat;
  /**
   * Proporción del marco, con el salto de móvil a escritorio YA escrito.
   *
   * Tiene que estar aquí como texto literal y no componerse en el componente
   * (`sm:${algo}`): Tailwind genera CSS leyendo el código fuente, y una clase
   * que sólo existe al concatenar cadenas en tiempo de ejecución nunca llega
   * a la hoja de estilos. Eso dejaba el marco en `height: 0` y el héroe
   * invisible hasta que el vídeo cargaba.
   */
  frame: string;
}

export const WORDMARK_LOOP: BrandLoop = {
  narrow: {
    webm: "/media/brand/hero-loop-vertical.webm",
    mp4: "/media/brand/hero-loop-vertical.mp4",
    poster: "/media/brand/hero-poster.jpg",
  },
  wide: {
    webm: "/media/brand/hero-loop-wide.webm",
    mp4: "/media/brand/hero-loop-wide.mp4",
    poster: "/media/brand/hero-poster-wide.jpg",
  },
  frame: "aspect-[2/1] sm:aspect-[21/9]",
};

/**
 * Personaje hyperpop. El máster estrecho se entrega en 3:2 nativo, no en 4:5
 * recortado: recortar un 4:5 a 3:2 tira el 23 % por arriba y otro 23 % por
 * abajo, se pierde media composición y además pesa más.
 */
export const CHARACTER_LOOP: BrandLoop = {
  narrow: {
    webm: "/media/brand/hero-character-v4-3x2.webm",
    mp4: "/media/brand/hero-character-v4-3x2.mp4",
    poster: "/media/brand/hero-character-v4-3x2-poster.jpg",
  },
  wide: {
    webm: "/media/brand/hero-character-v4-wide.webm",
    mp4: "/media/brand/hero-character-v4-wide.mp4",
    poster: "/media/brand/hero-character-v4-wide-poster.jpg",
  },
  // Cuadrado en móvil: el héroe tiene que dominar la pantalla como en
  // Antídoto. Más alto que esto y el botón de entradas se cae del fold.
  frame: "aspect-square sm:aspect-[21/9]",
};

/**
 * Alfombra voladora (Blender, bocetos/animaciones/alfombra/rug): el wordmark tejido en una
 * alfombra persa. El máster estrecho es cuadrado nativo, como el marco móvil.
 */
export const RUG_LOOP: BrandLoop = {
  narrow: {
    webm: "/media/brand/hero-rug-square.webm",
    mp4: "/media/brand/hero-rug-square.mp4",
    poster: "/media/brand/hero-rug-square-poster.jpg",
  },
  wide: {
    webm: "/media/brand/hero-rug-wide.webm",
    mp4: "/media/brand/hero-rug-wide.mp4",
    poster: "/media/brand/hero-rug-wide-poster.jpg",
  },
  frame: "aspect-square sm:aspect-[21/9]",
};

/**
 * Colgante plateado: el pecho de alguien con camiseta de tirantes y el logo
 * de Barullo en un medallón tipo Jäger que rebota al andar (Blender,
 * bocetos/animaciones/colgante). Pensado para el héroe de la home; la alfombra pasa a /club.
 */
export const PENDANT_LOOP: BrandLoop = {
  narrow: {
    webm: "/media/brand/hero-pendant-square.webm",
    mp4: "/media/brand/hero-pendant-square.mp4",
    poster: "/media/brand/hero-pendant-square-poster.jpg",
  },
  wide: {
    webm: "/media/brand/hero-pendant-wide.webm",
    mp4: "/media/brand/hero-pendant-wide.mp4",
    poster: "/media/brand/hero-pendant-wide-poster.jpg",
  },
  frame: "aspect-square sm:aspect-[21/9]",
};

/**
 * Cadena (2026-10-25): una chica con abrigo de pelo rojo sujeta con los puños una cadena cubana helada de la
 * que cuelga la placa «barullo» en pavé de rubíes. Negro y rojos de marca, bucle de 8 s a 24 fps. Es la propuesta 03
 * (foto en rojos Barullo) animada, con la placa en 3D desde Blender (bocetos/animaciones/cadena/v2).
 */
export const CADENA_LOOP: BrandLoop = {
  narrow: {
    webm: "/media/brand/hero-cadena-square.webm",
    mp4: "/media/brand/hero-cadena-square.mp4",
    poster: "/media/brand/hero-cadena-square-poster.jpg",
  },
  wide: {
    webm: "/media/brand/hero-cadena-wide.webm",
    mp4: "/media/brand/hero-cadena-wide.mp4",
    poster: "/media/brand/hero-cadena-wide-poster.jpg",
  },
  // 16:9 en escritorio: la foto escala igual en los dos ejes y se recorta arriba y abajo (de los puños a la
  // placa). A 21:9 el corte se comía los puños o la placa.
  frame: "aspect-square sm:aspect-video",
};

/** Lo que se ve en el héroe de la home: la cadena (2026-10-25). El colgante sigue en PENDANT_LOOP. */
export const HERO_LOOP: BrandLoop = CADENA_LOOP;

/**
 * Fotos del héroe «Flash» (2026-10-25): de flash, con el neón de Barullo o la pista llena, elegidas a mano entre
 * las de /public/media/fotos. Pasan en este orden; la primera es la que se pinta antes de que cargue el JS.
 */
export const HERO_FLASH = [
  { src: "/media/fotos/2025-07-18/01.jpg", alt: "DJ en la cabina bajo el neón rojo de Barullo", caption: "Barullo 18·07 · Kingston Club" },
  { src: "/media/fotos/2025-09-05/07.jpg", alt: "Chica bailando con el brazo en alto en la pista", caption: "Barullo 05·09 · Kingston Club" },
  { src: "/media/fotos/2025-10-10/02.jpg", alt: "DJ con camiseta roja pinchando bajo el neón de Barullo", caption: "Barullo 10·10 · Kingston Club" },
  { src: "/media/fotos/2025-07-18/10.jpg", alt: "Dos chicas posando en la pista con luz roja", caption: "Barullo 18·07 · Kingston Club" },
  { src: "/media/fotos/2025-07-18/16.jpg", alt: "DJ rubio con auriculares bajo el neón de Barullo", caption: "Barullo 18·07 · Kingston Club" },
];

export interface RiadSpot {
  /** Posición del objeto en el render, 0..1 desde arriba a la izquierda (sale de riad.py, que la proyecta). */
  x: number;
  y: number;
  label: string;
  href: string;
  /** Hacia dónde se abre la etiqueta. Sin él: a la izquierda en la mitad derecha de la imagen, si no a la derecha. */
  side?: "left" | "right" | "top" | "bottom";
}

/** Un parpadeo: el recorte del render con ese neón apagado y su caja (fracciones del encuadre, desde arriba a la izquierda). */
export interface RiadBlink {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** La bola de espejos: vídeo de sólo su luz, que se suma a la imagen; el póster es el fotograma 0. */
export interface RiadDisco {
  webm: string;
  mp4: string;
  poster: string;
}

/** La imagen base a tres anchos; `{w}` se sustituye por cada ancho (hero_encode.js la codifica a mano). */
export interface RiadImage {
  avif: string;
  webp: string;
  jpg: string;
  widths: number[];
}

/**
 * Héroe «El riad» (2026-10-25, v5 2026-10-26): diorama 3D del club (bocetos/animaciones/riad). Dos renders
 * (panorámico 2,4:1 y cuadrado) y, para cada uno, los puntos, los dos parpadeos y el bucle de la bola. Todo sale
 * de la escena 3D: `riad2.py` proyecta los puntos (measures_<tag>.json), `comp.py` separa los pases de luz y
 * `overlays.py` recorta los apagados; `measures_to_ts.py` reescribe el bloque generado de abajo.
 */
export const HERO_RIAD = {
  alt: "Pared de pavés con el neón rojo de Barullo, la cabina con su tela persa, la alfombra en el suelo con la bola de espejos encima, faroles marroquíes, la galería de fotos, el arco abierto a otra sala y la taquilla.",
  // <riad:generated> (bocetos/animaciones/riad/measures_to_ts.py)
  wide: {
    width: 3840,
    height: 1600,
    img: { avif: "/media/brand/hero-riad-v5-wide-{w}.avif", webp: "/media/brand/hero-riad-v5-wide-{w}.webp", jpg: "/media/brand/hero-riad-v5-wide-{w}.jpg", widths: [1920, 2560, 3840] },
    disco: { webm: "/media/brand/hero-riad-v5-wide-disco.webm", mp4: "/media/brand/hero-riad-v5-wide-disco.mp4", poster: "/media/brand/hero-riad-v5-wide-disco-poster.webp" },
    blinks: {
      neon: { src: "/media/brand/hero-riad-v5-wide-neon-off.webp", x: 0.09089, y: 0.0, w: 0.89974, h: 1.0 },
      entradas: { src: "/media/brand/hero-riad-v5-wide-entradas-off.webp", x: 0.46146, y: 0.46625, w: 0.52865, h: 0.52 },
    },
    spots: [
      { x: 0.3701, y: 0.4403, label: "Agenda", href: "/agenda" },
      { x: 0.6217, y: 0.8575, label: "Contacto", href: "/contacto", side: "right" },
      { x: 0.6078, y: 0.1919, label: "Galería", href: "/galeria" },
      { x: 0.4897, y: 0.6562, label: "El club", href: "/club" },
    ] satisfies RiadSpot[],
  },
  narrow: {
    width: 1600,
    height: 1600,
    img: { avif: "/media/brand/hero-riad-v5-movil-{w}.avif", webp: "/media/brand/hero-riad-v5-movil-{w}.webp", jpg: "/media/brand/hero-riad-v5-movil-{w}.jpg", widths: [800, 1200, 1600] },
    disco: { webm: "/media/brand/hero-riad-v5-movil-disco.webm", mp4: "/media/brand/hero-riad-v5-movil-disco.mp4", poster: "/media/brand/hero-riad-v5-movil-disco-poster.webp" },
    blinks: {
      neon: { src: "/media/brand/hero-riad-v5-movil-neon-off.webp", x: 0.0, y: 0.0325, w: 1.0, h: 0.9675 },
      entradas: { src: "/media/brand/hero-riad-v5-movil-entradas-off.webp", x: 0.54125, y: 0.50375, w: 0.30562, h: 0.49625 },
    },
    spots: [
      { x: 0.3036, y: 0.4798, label: "Agenda", href: "/agenda", side: "right" },
      { x: 0.689, y: 0.7462, label: "Contacto", href: "/contacto", side: "right" },
      { x: 0.6677, y: 0.3213, label: "Galería", href: "/galeria", side: "left" },
      { x: 0.4867, y: 0.6176, label: "El club", href: "/club", side: "bottom" },
    ] satisfies RiadSpot[],
  },
  // </riad:generated>
};

/**
 * Ancho del marco del riad en la home (HeroRiad): todo el ancho, salvo que el
 * render no quepa en la pantalla menos la cabecera (73 px; 4,75 rem con aire). Vive aquí
 * para que el viaje de vuelta (travel.tsx) mida ese marco con el mismo CSS.
 * Lleva --ar-n y --ar-w (ancho/alto de cada formato) en el style del elemento.
 */
export const RIAD_STAGE_WIDTH = "w-[min(100%,calc((100svh-4.75rem)*var(--ar-n)))] sm:w-[min(100%,calc((100svh-4.75rem)*var(--ar-w)))]";
