/**
 * Las medallas de Barullo: la estrella de ocho puntas del emblema en todas sus
 * versiones (renders 768×768 con fondo transparente en public/media/brand/medallas).
 * Aquí, las que se usan como adorno en el club, la galería y la cabecera de cada álbum.
 */
export const medalSrc = (name: string) => `/media/brand/medallas/${name}.webp`;

/** Una por noche en el índice de la galería, en este orden (las que mejor se leen en pequeño). */
const NIGHT_MEDALS = [
  "plata-joya-rubi",
  "oro-girih-rubi",
  "rojo-d-girih",
  "obsidiana-b-sol",
  "negro-rubi-plata",
  "rojo-a-llamas",
  "obsidiana-d-rosetas",
  "martillado-b-contorno",
];

export const medalForNight = (i: number) => medalSrc(NIGHT_MEDALS[i % NIGHT_MEDALS.length]);
