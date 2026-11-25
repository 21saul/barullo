// La marca de agua de las fotos de las noches: la receta de `scripts/marca-agua.cjs` (líneas 31-65) de la web,
// reescrita aquí sin importar el script. El wordmark en hueso, abajo y centrado, con una sombra negra difuminada
// debajo para que se lea sobre luces y humo. Se corrige el defecto del script, que medía la foto antes de aplicar la
// orientación EXIF: aquí todas las medidas son las de la imagen que se recibe, ya orientada y reducida.
import sharp, { type Sharp } from "sharp";

/** Ancho del logo respecto al lado corto de la foto. */
const LOGO_SHARE = 0.2;
/** Margen inferior respecto al lado corto: verticales. */
const MARGIN_PORTRAIT = 0.03;
/** Ídem, verticales casi 4:5 (ancho / alto > 0,7), para que el recorte 4:5 de la web deje la marca entera. */
const MARGIN_NEAR_4_5 = 0.065;
/** Ídem, apaisadas y cuadradas (en el script, la condición de vertical es `alto > ancho`). */
const MARGIN_LANDSCAPE = 0.075;
const NEAR_4_5_RATIO = 0.7;

const LOGO_FILL = "#f2efe8";
const LOGO_OPACITY = 0.88;
const SHADOW_FILL = "#000000";
const SHADOW_OPACITY = 0.55;
/** Margen transparente alrededor de la sombra, para que el difuminado no se corte, respecto a la altura del logo. */
const SHADOW_PAD = 0.6;
/** Difuminado de la sombra respecto a la altura del logo, con un mínimo de 2. */
const SHADOW_BLUR = 0.14;
const SHADOW_MIN_BLUR = 2;
/** La sombra baja un 6 % de la altura del logo. */
const SHADOW_DROP = 0.06;
/** Resolución a la que se rasteriza el SVG antes de reducirlo al ancho del logo. */
const SVG_DENSITY = 600;

/** El relleno del wordmark original, que se cambia por el color de cada capa. */
const WORDMARK_FILL = /fill="#000"/g;

/** El wordmark tiene que traer su relleno negro (`fill="#000"`): es lo que se tiñe. Si no, no se puede marcar. */
export function assertWordmark(svg: string): void {
  if (!svg.includes('fill="#000"')) {
    throw new Error('El SVG del wordmark no tiene el relleno fill="#000" que la marca de agua tiñe.');
  }
}

function tint(svg: string, fill: string, opacity: number): Buffer {
  return Buffer.from(svg.replace(WORDMARK_FILL, `fill="${fill}" fill-opacity="${opacity}"`));
}

/** Los dos SVG teñidos (logo y sombra) del último wordmark: se preparan una vez, no en cada foto. */
let tinted: { svg: string; logo: Buffer; shadow: Buffer } | null = null;

function tintedWordmark(svg: string): { logo: Buffer; shadow: Buffer } {
  if (tinted?.svg !== svg) {
    tinted = { svg, logo: tint(svg, LOGO_FILL, LOGO_OPACITY), shadow: tint(svg, SHADOW_FILL, SHADOW_OPACITY) };
  }
  return tinted;
}

/** Margen inferior según la forma de la foto. */
function bottomMarginShare(width: number, height: number): number {
  if (height > width) return width / height > NEAR_4_5_RATIO ? MARGIN_NEAR_4_5 : MARGIN_PORTRAIT;
  return MARGIN_LANDSCAPE;
}

/**
 * Añade a `image` la marca de agua para una imagen de `size` (sus medidas tal como saldrá: ya orientada y reducida).
 * Devuelve la misma instancia de sharp, con las dos capas (sombra y logo) en su composición.
 */
export async function applyWatermark(
  image: Sharp,
  size: { width: number; height: number },
  wordmarkSvg: string,
): Promise<Sharp> {
  const { width, height } = size;
  const shortSide = Math.min(width, height);
  // Nunca 0: sharp no sabe reducir a un ancho de 0 píxeles.
  const logoWidth = Math.max(1, Math.round(shortSide * LOGO_SHARE));

  const svgs = tintedWordmark(wordmarkSvg);

  const { data: logo, info } = await sharp(svgs.logo, { density: SVG_DENSITY })
    .resize({ width: logoWidth })
    .png()
    .toBuffer({ resolveWithObject: true });
  const logoHeight = info.height;

  const pad = Math.round(logoHeight * SHADOW_PAD);
  const shadow = await sharp(svgs.shadow, { density: SVG_DENSITY })
    .resize({ width: logoWidth })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .blur(Math.max(SHADOW_MIN_BLUR, logoHeight * SHADOW_BLUR))
    .png()
    .toBuffer();

  const margin = Math.round(shortSide * bottomMarginShare(width, height));
  const left = Math.round((width - logoWidth) / 2);
  const top = height - logoHeight - margin;
  return image.composite([
    { input: shadow, left: left - pad, top: top - pad + Math.round(logoHeight * SHADOW_DROP) },
    { input: logo, left, top },
  ]);
}
