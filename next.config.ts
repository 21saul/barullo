import type { NextConfig } from "next";

type RemotePattern = Exclude<NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>[number], URL>;

/** Los nombres con los que se llega a esta misma máquina. El backend anuncia `localhost` aunque se le llame por IP. */
const LOOPBACK_NAMES = ["localhost", "127.0.0.1"];

const PRIVATE_SUFFIXES = [".local", ".internal", ".lan", ".home.arpa", ".ts.net"];

/** ¿Es esta misma máquina? */
function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "[::1]" || /^127(\.\d{1,3}){3}$/.test(hostname);
}

/**
 * ¿Es un sitio de una red privada (casa, oficina, Tailscale, Docker)? Next 16 se niega a optimizar imágenes de un
 * nombre que resuelve a una IP privada salvo que se le diga, y aquí no se puede resolver el nombre: se decide por su
 * forma. Direcciones IPv4 privadas, de enlace local y del rango compartido 100.64/10 (Tailscale); IPv6 locales; un
 * nombre sin puntos (un servicio de Docker, otro PC de la red) y los dominios de uso interno.
 */
function isPrivateHost(hostname: string): boolean {
  if (isLoopback(hostname)) return true;
  const ipv4 = hostname.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    return (
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (hostname.startsWith("[")) return /^\[(f[cd]|fe[89ab])/i.test(hostname);
  return !hostname.includes(".") || PRIVATE_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

/**
 * Las imágenes de la API (`/uploads/**`) de BARULLO_API_URL y de cada origen de BARULLO_IMAGE_ORIGINS (separados por
 * comas). Con un origen de esta máquina valen sus dos nombres. Si algún origen es de una red privada, hace falta
 * `dangerouslyAllowLocalIP`: no abre nada más, porque solo se piden imágenes de los orígenes de esta lista.
 */
function remoteImages(): { patterns: RemotePattern[]; local: boolean } {
  const sources = [
    ["BARULLO_API_URL", process.env.BARULLO_API_URL ?? ""],
    ...(process.env.BARULLO_IMAGE_ORIGINS ?? "").split(",").map((value) => ["BARULLO_IMAGE_ORIGINS", value]),
  ];
  const patterns = new Map<string, RemotePattern>();
  let local = false;
  for (const [name, value] of sources) {
    const raw = value.trim();
    if (!raw) continue;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new Error(`${name} tiene un origen que no es una URL válida: «${raw}».`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error(`${name} tiene un origen que no es http(s): «${raw}».`);
    }
    const loopback = isLoopback(url.hostname);
    // Los corchetes de una dirección IPv6 son, en un patrón de Next, una clase de caracteres: no casaría nunca.
    if (url.hostname.startsWith("[") && !loopback) {
      throw new Error(`${name}: una dirección IPv6 no sirve como origen de imágenes («${raw}»). Usa un nombre o una IPv4.`);
    }
    const protocol = url.protocol === "https:" ? "https" : "http";
    local ||= isPrivateHost(url.hostname);
    for (const hostname of loopback ? LOOPBACK_NAMES : [url.hostname]) {
      const pattern: RemotePattern = { protocol, hostname, port: url.port, pathname: "/uploads/**" };
      patterns.set(`${protocol}://${hostname}:${url.port}`, pattern);
    }
  }
  return { patterns: [...patterns.values()], local };
}

const REMOTE_IMAGES = remoteImages();

const nextConfig: NextConfig = {
  // cacheComponents (el modelo de caché nuevo de Next 16) queda desactivado a
  // propósito: es incompatible con `export const revalidate` por segmento y
  // aquí el ISR por ruta nos da un control más simple para una agenda que
  // cambia poco. Reconsiderar cuando entre un CMS con webhooks.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Para probar `next dev` desde el móvil vía `cloudflared tunnel --url`.
  allowedDevOrigins: ["*.trycloudflare.com"],
  // Barullo es un club: no hay reserva de mesa. Los enlaces viejos (bio de
  // Instagram, Google) acaban en la página para proponer o alquilar una noche.
  async redirects() {
    return [{ source: "/reservas", destination: "/eventos-privados", permanent: true }];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: REMOTE_IMAGES.patterns,
    ...(REMOTE_IMAGES.local && { dangerouslyAllowLocalIP: true }),
  },
};

export default nextConfig;
