// Datos de prueba del módulo de sitio. SITE, NAV, FOOTER_NAV y FAQ_ENTRADAS son copias literales de la web
// (src/content/site.ts y src/content/faq.ts) y MANIFESTO, de src/app/club/page.tsx: las pruebas comparan la API con
// ellos. Aquí están también los cuerpos de las rutas de administración que cargan esos datos.
import assert from "node:assert/strict";
import type { LightMyRequestResponse as Response } from "fastify";
import type { Db } from "../../src/db/index.ts";

export const SITE = {
  name: "Barullo",
  legalName: "Barullo Club",
  /** Cambiar al dominio real antes de desplegar: afecta a canonical, sitemap y OG. */
  url: "https://barulloclub.com",
  city: "Vigo",
  region: "Pontevedra",
  country: "ES",
  locale: "es-ES",

  tagline: "Fiesta de música urbana y cultura club en Galicia",
  shortDescription:
    "Barullo Club es una fiesta nacida de la música urbana, hecha de forma independiente en Vigo y con Galicia en el horizonte: sonidos nuevos, talento emergente y una pista segura para todo el mundo. Agenda, entradas y fotos de cada noche.",

  // --- NAP: debe coincidir LETRA A LETRA con Google Business Profile ---
  address: {
    street: "Rúa do Areal, 00",
    postalCode: "36201",
    city: "Vigo",
    region: "Pontevedra",
    country: "ES",
  },
  geo: { lat: 42.2374, lng: -8.7196 },
  phone: "+34 986 00 00 00",
  email: "hola@barulloclub.com",
  bookingEmail: "booking@barulloclub.com",
  privateEmail: "eventos@barulloclub.com",

  /** Horario de apertura en formato schema.org */
  openingHours: [
    { days: ["Thursday"], opens: "23:59", closes: "05:30" },
    { days: ["Friday", "Saturday"], opens: "23:59", closes: "06:30" },
  ],
  openingHoursText: "Jue 23:59–05:30 · Vie y Sáb 23:59–06:30",
  capacity: 400,
  minAge: 18,

  socials: {
    instagram: "https://instagram.com/barulloclub",
    tiktok: "https://tiktok.com/@barulloclub",
    soundcloud: "https://soundcloud.com/barulloclub",
    spotify: "https://open.spotify.com/user/barulloclub",
    youtube: "https://youtube.com/@barulloclub",
    ra: "https://ra.co/clubs/00000",
  },

  /** Proveedor de ticketing por defecto. Ver src/content/events.ts */
  defaultTicketProvider: "fourvenues" as const,
} as const;

export const NAV = [
  { href: "/agenda", label: "Agenda" },
  { href: "/club", label: "El club" },
  { href: "/galeria", label: "Galería" },
  { href: "/contacto", label: "Contacto" },
] as const;

export const FOOTER_NAV = {
  Noches: [
    { href: "/agenda", label: "Agenda" },
    { href: "/entradas", label: "Entradas" },
    { href: "/galeria", label: "Galería" },
  ],
  Club: [
    { href: "/club", label: "Sobre Barullo" },
    { href: "/club#manifesto", label: "Manifesto" },
    { href: "/eventos-privados", label: "Propón una noche" },
    { href: "/contacto", label: "Contacto" },
  ],
  Legal: [
    { href: "/legal/admision", label: "Normas de acceso" },
    { href: "/legal/privacidad", label: "Privacidad" },
    { href: "/legal/cookies", label: "Cookies" },
    { href: "/legal/aviso-legal", label: "Aviso legal" },
  ],
} as const;

export const FAQ_ENTRADAS = [
  {
    q: "¿Dónde se compran las entradas de Barullo?",
    a: "Las entradas se venden online a través de Fourvenues y DICE, según el evento. En cada ficha de evento tienes el enlace directo al proveedor correspondiente. En taquilla se vende sólo si queda aforo.",
  },
  {
    q: "¿Hay lista de invitados o entrada gratuita?",
    a: "En las sesiones de jueves hay entrada libre apuntándote en lista antes de la 01:30. En el resto de noches la entrada es de pago, con precio reducido en preventa.",
  },
  {
    q: "¿Cuál es la edad mínima para entrar?",
    a: "La entrada general es para mayores de 18 años y es obligatorio presentar DNI, NIE o pasaporte en vigor. En algunos conciertos la edad mínima baja a 16 años: siempre viene indicado en la ficha del evento.",
  },
] as const;

export const FAQ_PRIVADOS = [
  {
    q: "¿Cómo se reparte la taquilla?",
    a: "Depende del formato: puerta a porcentaje, caché cerrado o una mezcla. Lo hablamos con cada propuesta y queda por escrito antes de anunciar nada.",
  },
  {
    q: "¿Qué pone el club?",
    a: "Sala, sonido e iluminación, técnico, seguridad, barra y la venta de entradas desde nuestra web. Vosotros ponéis la programación y la comunicación de vuestra parte.",
  },
] as const;

/** Manifesto de Barullo, en galego tal e como o escribiu o colectivo (cinco párrafos). */
export const MANIFESTO = [
  "Barullo Club é unha festa nacida da música urbana española, un movemento que experimentou un enorme crecemento nos últimos anos e que marcou a toda unha xeración. Con todo, a súa masificación e ultracomercialización fixeron que moitas propostas acabasen perdendo parte da súa identidade, repetindo fórmulas e afastándose da espontaneidade e a frescura que a caracterizaban nos seus inicios.",
  "Nese contexto nace Barullo. Un proxecto construído de maneira totalmente independente e artesanal, impulsado pola necesidade de descubrir novos sons e de recuperar a emoción de escoitar música que sorprenda. Cansos da monotonía e das tendencias repetidas ata a saciedade, buscamos explorar territorios diferentes, revisitar sons do pasado e dar espazo a propostas que, independentemente da súa etiqueta, compartan unha mesma esencia: música feita para conectar coa pista.",
  "Aínda que as nosas raíces están na música urbana, Barullo vai máis alá dese concepto. O noso interese está en todas aquelas sonoridades que achegan personalidade, enerxía e autenticidade á experiencia do club, desde influencias urbanas ata propostas máis electrónicas e experimentais.",
  "O noso obxectivo é levar esta visión por toda Galicia, creando festas que conecten cidades, escenas e persoas arredor dunha mesma paixón pola música. Apostamos polo talento emerxente, polas propostas arriscadas e pola creación dunha comunidade que valore a cultura, a creatividade e a liberdade de expresión por enriba das modas do momento.",
  "Entendemos a noite como un espazo de encontro, expresión e descubrimento. Por iso traballamos para que cada evento sexa un lugar seguro, inclusivo e respectuoso para todas as persoas, onde a música sexa a protagonista e onde cada quen poida sentirse libre de participar, bailar e expresarse sen prexuízos.",
] as const;

/** El cuerpo de PUT /admin/site con los datos de SITE (priceRange es el que hoy fija la web en seo.tsx). */
export const SITE_INPUT = {
  name: SITE.name,
  legalName: SITE.legalName,
  url: SITE.url,
  city: SITE.city,
  region: SITE.region,
  country: SITE.country,
  locale: SITE.locale,
  tagline: SITE.tagline,
  shortDescription: SITE.shortDescription,
  street: SITE.address.street,
  postalCode: SITE.address.postalCode,
  lat: SITE.geo.lat,
  lng: SITE.geo.lng,
  phone: SITE.phone,
  email: SITE.email,
  bookingEmail: SITE.bookingEmail,
  privateEmail: SITE.privateEmail,
  openingHoursText: SITE.openingHoursText,
  capacity: SITE.capacity,
  minAge: SITE.minAge,
  defaultTicketProvider: SITE.defaultTicketProvider,
  priceRange: "€€",
};

const SOCIAL_LABELS: Record<keyof typeof SITE.socials, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  soundcloud: "SoundCloud",
  spotify: "Spotify",
  youtube: "YouTube",
  ra: "Resident Advisor",
};

/** Las redes de SITE.socials, en su orden, todas activas. */
export const SOCIALS_INPUT = (Object.keys(SITE.socials) as (keyof typeof SITE.socials)[]).map((network) => ({
  network,
  label: SOCIAL_LABELS[network],
  url: SITE.socials[network],
}));

/** El horario de SITE.openingHours, un día por elemento. */
export const HOURS_INPUT = [
  { weekday: "Thursday", opens: "23:59", closes: "05:30" },
  { weekday: "Friday", opens: "23:59", closes: "06:30" },
  { weekday: "Saturday", opens: "23:59", closes: "06:30" },
];

/** Carga directamente en la base los ajustes, las redes y el horario de SITE (sustituye lo que hubiera). */
export async function seedSite(db: Db): Promise<void> {
  await db.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, ...SITE_INPUT }, update: SITE_INPUT });
  await db.socialLink.deleteMany();
  await db.socialLink.createMany({ data: SOCIALS_INPUT.map((social, position) => ({ ...social, position })) });
  await db.openingHours.deleteMany();
  await db.openingHours.createMany({ data: HOURS_INPUT });
}

export type ErrorBody = { error: { code: string; message: string; fields?: Record<string, string[]> } };

/** Un 400 de validación con ese campo; si se da `message`, ese es su único mensaje. */
export function assertFieldError(response: Response, field: string, message?: string): void {
  assert.equal(response.statusCode, 400, response.body);
  const body = response.json<ErrorBody>();
  assert.equal(body.error.code, "validation_error");
  const messages = body.error.fields?.[field];
  assert.ok(messages && messages.length > 0, `falta el campo ${field} en ${response.body}`);
  if (message !== undefined) assert.deepEqual(messages, [message]);
}

/** Un error con ese estado, ese código y ese mensaje. */
export function assertError(response: Response, status: number, code: string, message?: string): void {
  assert.equal(response.statusCode, status, response.body);
  const body = response.json<ErrorBody>();
  assert.equal(body.error.code, code);
  if (message !== undefined) assert.equal(body.error.message, message);
}
