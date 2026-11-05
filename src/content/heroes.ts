import type { BrandFormat } from "@/content/brand";

/**
 * Fondos animados de los héroes de cada sección (bocetos/animaciones/heroes).
 *
 * Cada uno tiene dos másteres renderizados por separado, no un recorte del
 * otro: el vertical (9:16) para móvil, con el motivo arriba y sitio abajo
 * para el título, y el apaisado (16:9) para escritorio, con el motivo a la
 * derecha y el título abajo a la izquierda. `focus` es el `object-position`
 * de cada uno: cuando la ventana no tiene la proporción del máster, el
 * recorte sacrifica el lado donde va el texto, nunca el motivo.
 */
export interface HeroBackdrop {
  narrow: BrandFormat & {
    focus?: string;
    fit?: "cover" | "contain";
    /** Máscara CSS (mask-image) para fundir los bordes de un máster que no llena. */
    mask?: string;
    /** Ampliación en móvil (por defecto 1). */
    zoom?: number;
    /**
     * Desplazamiento vertical en móvil (CSS, p. ej. "-18px"). En los teléfonos
     * la caja es más estrecha que 9:16 y el máster entra por altura, así que
     * `focus` no mueve nada en vertical: esto sí.
     */
    shift?: string;
  };
  wide: BrandFormat & { focus?: string; fit?: "cover" | "contain" };
  /** false mientras sólo exista el póster (el render todavía no está). */
  animated: boolean;
}

const loop = (
  name: string,
  focus: { narrow?: string; wide?: string } = {},
  animated = true,
): HeroBackdrop => ({
  animated,
  narrow: {
    webm: `/media/heroes/${name}-narrow.webm`,
    mp4: `/media/heroes/${name}-narrow.mp4`,
    poster: `/media/heroes/${name}-narrow-poster.jpg`,
    focus: focus.narrow,
  },
  wide: {
    webm: `/media/heroes/${name}-wide.webm`,
    mp4: `/media/heroes/${name}-wide.mp4`,
    poster: `/media/heroes/${name}-wide-poster.jpg`,
    focus: focus.wide,
  },
});

/**
 * La alfombra voladora con el logo tejido (bocetos/animaciones/heroes/club).
 * Escritorio: alfombra arriba a la derecha, título abajo a la izquierda.
 * Móvil: la alfombra entera justo encima del título, pegada a él.
 */
export const CLUB_HERO: HeroBackdrop = (() => {
  const h = loop("club", { narrow: "50% 40%", wide: "60% 35%" });
  // que el badge empiece bajo la cenefa inferior, sin tocar el logo tejido
  return { ...h, narrow: { ...h.narrow, shift: "-18px" } };
})();

/** «Te extendemos la alfombra»: un corredor persa que se desenrolla sin fin. */
export const PROPON_HERO: HeroBackdrop = (() => {
  const h = loop("propon", { narrow: "50% 50%", wide: "62% 45%" });
  // en móvil el rollo sube por encima del título; el corredor sigue detrás
  return { ...h, narrow: { ...h.narrow, shift: "-15svh" } };
})();

/** Pulseras de tela tejidas con el kufi, flotando. */
export const ENTRADAS_HERO: HeroBackdrop = (() => {
  const h = loop("entradas", { narrow: "50% 40%", wide: "62% 45%" });
  // la pulsera roja baja hasta el 62 % del máster en parte del bucle: sube
  // para que en todo momento acabe por encima del badge
  return { ...h, narrow: { ...h.narrow, shift: "-16svh" } };
})();

/** El neón de Barullo sobre la pared de pavés del club. */
export const CONTACTO_HERO = loop("contacto", { narrow: "50% 40%", wide: "62% 40%" });

/**
 * «Cartelera» (remotion/src/compositions/AgendaWall.tsx): los carteles de las
 * próximas noches pegados en una pared negra, travelling lateral, pegatina
 * roja con la fecha y barrido de neón. Fue el héroe de /agenda hasta «La
 * cabina» (abajo) y sigue siendo su respaldo mientras los renders no estén.
 */
export const AGENDA_HERO = loop("agenda", { narrow: "50% 22%", wide: "60% 50%" });

/**
 * Héroe de render fijo con capas de vida (StillHero): la imagen a varios
 * anchos, los parpadeos de los neones (su luz recortada, que se resta) y, si
 * lo hay, el bucle de la bola (su luz, que se suma). Es el mismo método que
 * el riad de la home, y sale de la misma escena.
 */
export interface StillFormat {
  width: number;
  height: number;
  /** `{w}` se sustituye por cada ancho (hero_encode.js codifica a mano). */
  img: { avif: string; webp: string; jpg: string; widths: number[] };
  /** object-position del recorte cuando la caja no tiene la proporción del máster. */
  focus: string;
  /** Parpadeos: recorte con la luz del neón y su caja (fracciones del encuadre, desde arriba a la izquierda). */
  blinks: { src: string; x: number; y: number; w: number; h: number }[];
  disco?: BrandFormat;
}

export interface StillBackdrop {
  /** false hasta que `to_web.py` deje los ficheros y reescriba el bloque generado. */
  ready: boolean;
  alt: string;
  narrow: StillFormat;
  wide: StillFormat;
}

/**
 * «La cabina» (2026-10-27): el héroe de /agenda es la cabina del riad vista
 * desde la pista, bajo el neón cúfico, con los reproductores y el aro de luz
 * sobre la pared de pavés; la misma escena de la home con una cámara en
 * perspectiva (bocetos/animaciones/agenda-cabina). El neón parpadea igual que
 * en la home. Al pulsar la cabina en la home, la cámara viaja hasta este plano
 * (TravelLink) y la página aterriza aquí. Apaisado 16:9 con el motivo a la
 * derecha; vertical 4:5 (se ve entero en una caja de 100vw × 1,25) con el neón arriba y el frente de la cabina abajo para el título.
 */
export const AGENDA_CABINA: StillBackdrop = {
  alt: "La cabina de Barullo bajo el neón cúfico rojo: la consola con su frente de kilim, los reproductores y el aro de luz sobre la pared de pavés",
  // <cabina:generated> (bocetos/animaciones/agenda-cabina/to_web.py)
  ready: true,
  wide: {
    width: 3200,
    height: 1800,
    img: { avif: "/media/heroes/cabina-v1-wide-{w}.avif", webp: "/media/heroes/cabina-v1-wide-{w}.webp", jpg: "/media/heroes/cabina-v1-wide-{w}.jpg", widths: [1920, 2560] },
    focus: "62% 50%",
    blinks: [{ src: "/media/heroes/cabina-v1-wide-neon-off.webp", x: 0.0, y: 0.0, w: 1.0, h: 1.0 }],
  },
  narrow: {
    width: 1080,
    height: 1350,
    img: { avif: "/media/heroes/cabina-v1-narrow-{w}.avif", webp: "/media/heroes/cabina-v1-narrow-{w}.webp", jpg: "/media/heroes/cabina-v1-narrow-{w}.jpg", widths: [720, 1080] },
    focus: "50% 50%",
    blinks: [{ src: "/media/heroes/cabina-v1-narrow-neon-off.webp", x: 0.0, y: 0.0, w: 1.0, h: 1.0 }],
  },
  // </cabina:generated>
};

/**
 * «El salón» (2026-10-27): el héroe de /club es el salón del riad visto desde
 * arriba, como desde un altillo: la bandeja de té con los vasos, los pufs y el
 * farol delante, la alfombra «barullo» en la pista y la cabina en la esquina.
 * La v1 (desde un pufe, con el neón al fondo) se parecía demasiado a «La
 * cabina» de /agenda; to_web.py cambia imagen y alt juntos al publicar la v2
 * (bocetos/animaciones/club-salon). El punto «El club» de la home es la
 * alfombra, y el viaje de cámara aterriza aquí.
 */
export const CLUB_SALON: StillBackdrop = {
  alt: "El salón de Barullo visto desde arriba: la bandeja de té de latón con los vasos, los pufs y el farol delante, la alfombra «barullo» en la pista y la cabina en la esquina",
  // <club:generated> (bocetos/animaciones/agenda-cabina/to_web.py)
  ready: true,
  wide: {
    width: 3200,
    height: 1800,
    img: { avif: "/media/heroes/club-v2-wide-{w}.avif", webp: "/media/heroes/club-v2-wide-{w}.webp", jpg: "/media/heroes/club-v2-wide-{w}.jpg", widths: [1920, 2560] },
    focus: "50% 50%",
    blinks: [{ src: "/media/heroes/club-v2-wide-neon-off.webp", x: 0.0, y: 0.0, w: 1.0, h: 1.0 }],
  },
  narrow: {
    width: 1080,
    height: 1350,
    img: { avif: "/media/heroes/club-v2-narrow-{w}.avif", webp: "/media/heroes/club-v2-narrow-{w}.webp", jpg: "/media/heroes/club-v2-narrow-{w}.jpg", widths: [720, 1080] },
    focus: "50% 50%",
    blinks: [{ src: "/media/heroes/club-v2-narrow-neon-off.webp", x: 0.0, y: 0.0, w: 1.0, h: 1.0 }],
  },
  // </club:generated>
};

/**
 * «Los cuadros» (2026-10-27): el héroe de /galeria es la pared de fotos del
 * riad en escorzo, vista desde el lado del arco hacia el pavés (el arco es el
 * héroe de propón y no sale), con las verticales rectas. El punto «Galería» de
 * la home son esos cuadros (bocetos/animaciones/galeria-cuadros).
 */
export const GALERIA_CUADROS: StillBackdrop = {
  alt: "La pared de cuadros de Barullo en escorzo: las fotos de la pista enmarcadas en latón sobre el zellige, los apliques encendidos y el brillo violeta del pavés al fondo",
  // <galeria:generated> (bocetos/animaciones/agenda-cabina/to_web.py)
  ready: true,
  wide: {
    width: 3200,
    height: 1800,
    img: { avif: "/media/heroes/galeria-v1-wide-{w}.avif", webp: "/media/heroes/galeria-v1-wide-{w}.webp", jpg: "/media/heroes/galeria-v1-wide-{w}.jpg", widths: [1920, 2560] },
    focus: "50% 50%",
    blinks: [],
  },
  narrow: {
    width: 1080,
    height: 1350,
    img: { avif: "/media/heroes/galeria-v1-narrow-{w}.avif", webp: "/media/heroes/galeria-v1-narrow-{w}.webp", jpg: "/media/heroes/galeria-v1-narrow-{w}.jpg", widths: [720, 1080] },
    focus: "50% 50%",
    blinks: [],
  },
  // </galeria:generated>
};

/**
 * «El arco» (2026-10-27): el héroe de /eventos-privados es la puerta a la otra
 * sala, de frente y sola (la taquilla es el héroe de /entradas): la metáfora de
 * proponer tu noche. El punto «Propón tu noche» de la home es el arco
 * (bocetos/animaciones/propon-arco).
 */
export const PROPON_ARCO: StillBackdrop = {
  alt: "El arco de celosía de Barullo, con su cortina de cuentas y la luz de la otra sala detrás, entre la taquilla y un cuadro",
  // <propon:generated> (bocetos/animaciones/agenda-cabina/to_web.py)
  ready: false,
  wide: {
    width: 3200,
    height: 1800,
    img: { avif: "/media/heroes/propon-v1-wide-{w}.avif", webp: "/media/heroes/propon-v1-wide-{w}.webp", jpg: "/media/heroes/propon-v1-wide-{w}.jpg", widths: [1920, 2560] },
    focus: "50% 50%",
    blinks: [{ src: "/media/heroes/propon-v1-wide-neon-off.webp", x: 0.0, y: 0.0, w: 1.0, h: 1.0 }],
  },
  narrow: {
    width: 1080,
    height: 1350,
    img: { avif: "/media/heroes/propon-v1-narrow-{w}.avif", webp: "/media/heroes/propon-v1-narrow-{w}.webp", jpg: "/media/heroes/propon-v1-narrow-{w}.jpg", widths: [720, 1080] },
    focus: "50% 50%",
    blinks: [{ src: "/media/heroes/propon-v1-narrow-neon-off.webp", x: 0.0, y: 0.0, w: 1.0, h: 1.0 }],
  },
  // </propon:generated>
};

/**
 * «La taquilla» (2026-10-28): el héroe de /contacto es el mostrador del club, donde
 * se pregunta, se compra y se pide: el quiosco de zellige con su neón de cerca, el
 * farol delante y la sala detrás. El punto «Contacto» de la home es la taquilla
 * (bocetos/animaciones/contacto-taquilla); el usuario quitó «Entradas», que repetía la agenda.
 */
export const CONTACTO_TAQUILLA: StillBackdrop = {
  alt: "La taquilla de Barullo: el quiosco de zellige con su neón encendido, las entradas sobre el mostrador, el farol y la sala detrás",
  // <taquilla:generated> (bocetos/animaciones/agenda-cabina/to_web.py)
  ready: true,
  wide: {
    width: 3200,
    height: 1800,
    img: { avif: "/media/heroes/taquilla-v1-wide-{w}.avif", webp: "/media/heroes/taquilla-v1-wide-{w}.webp", jpg: "/media/heroes/taquilla-v1-wide-{w}.jpg", widths: [1920, 2560] },
    focus: "50% 50%",
    blinks: [{ src: "/media/heroes/taquilla-v1-wide-entradas-off.webp", x: 0.01281, y: 0.0, w: 0.93625, h: 1.0 }],
  },
  narrow: {
    width: 1080,
    height: 1350,
    img: { avif: "/media/heroes/taquilla-v1-narrow-{w}.avif", webp: "/media/heroes/taquilla-v1-narrow-{w}.webp", jpg: "/media/heroes/taquilla-v1-narrow-{w}.jpg", widths: [720, 1080] },
    focus: "50% 50%",
    blinks: [{ src: "/media/heroes/taquilla-v1-narrow-entradas-off.webp", x: 0.0, y: 0.0, w: 1.0, h: 0.98889 }],
  },
  // </taquilla:generated>
};
