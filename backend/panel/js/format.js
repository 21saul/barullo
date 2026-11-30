// Fechas, cifras y nombres en castellano. Las fechas de una noche llegan de la API ya en la hora del club
// (`startsAtLocal`: «2026-11-27T23:59») y se formatean tal cual, sin pasar por la zona del navegador: quien edite
// desde otro país ve y escribe siempre la hora de Vigo.

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Un día `AAAA-MM-DD` como fecha en UTC, solo para calcular y formatear (nunca para saber la hora). */
function dayAsUtc(day) {
  const match = DAY.exec(day);
  if (match === null) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function utcFormatter(options) {
  return new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", ...options });
}

const WEEKDAY_SHORT = utcFormatter({ weekday: "short" });
const WEEKDAY_LONG = utcFormatter({ weekday: "long" });
const DAY_MONTH = utcFormatter({ day: "numeric", month: "short" });
const DAY_MONTH_LONG = utcFormatter({ day: "numeric", month: "long" });
const MONTH_YEAR = utcFormatter({ month: "long", year: "numeric" });

function clean(text) {
  return text.replaceAll(".", "");
}

/** `{ date: "2026-11-27", time: "23:59" }` de una fecha local «2026-11-27T23:59». */
export function splitLocal(local) {
  const [date = "", time = ""] = String(local ?? "").split("T");
  return { date, time: time.slice(0, 5) };
}

/** «vie 27 nov» (o «vie 27 nov 2026» con `year`). */
export function formatDay(day, options = {}) {
  const date = dayAsUtc(day);
  if (date === null) return "";
  const text = `${clean(WEEKDAY_SHORT.format(date))} ${clean(DAY_MONTH.format(date))}`;
  return options.year === true ? `${text} ${date.getUTCFullYear()}` : text;
}

/** «viernes 27 de noviembre». */
export function formatDayLong(day) {
  const date = dayAsUtc(day);
  return date === null ? "" : `${WEEKDAY_LONG.format(date)} ${DAY_MONTH_LONG.format(date)}`;
}

/** «noviembre de 2026», de un día o de una clave de mes `AAAA-MM`. */
export function formatMonth(dayOrMonth) {
  const date = dayAsUtc(dayOrMonth.length === 7 ? `${dayOrMonth}-01` : dayOrMonth);
  return date === null ? "" : MONTH_YEAR.format(date);
}

/** «vie 27 nov · 23:59» de una fecha local de la API. Con `year`, «vie 27 nov 2026 · 23:59». */
export function formatLocal(local, options = {}) {
  const { date, time } = splitLocal(local);
  const day = formatDay(date, options);
  return time === "" ? day : `${day} · ${time}`;
}

/** Suma (o resta) días a un día `AAAA-MM-DD`. */
export function addDays(day, amount) {
  const date = dayAsUtc(day);
  if (date === null) return day;
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

/** Días de `from` a `to` (positivo si `to` es posterior). */
export function daysBetween(from, to) {
  const a = dayAsUtc(from);
  const b = dayAsUtc(to);
  return a === null || b === null ? 0 : Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** El día de hoy, `AAAA-MM-DD`, en la zona horaria del club. */
export function today(timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

/** «hoy», «mañana», «en 5 días», «ayer», «hace 3 días»… respecto a hoy en la zona del club. */
export function relativeDay(day, timeZone) {
  const diff = daysBetween(today(timeZone), day);
  if (diff === 0) return "hoy";
  if (diff === 1) return "mañana";
  if (diff === -1) return "ayer";
  if (diff > 1 && diff < 60) return `en ${diff} días`;
  if (diff < -1 && diff > -60) return `hace ${-diff} días`;
  const months = Math.round(Math.abs(diff) / 30);
  return diff > 0 ? `en ${months} meses` : `hace ${months} meses`;
}

/** Un instante de la API (ISO en UTC) en la hora del club: «27 nov 2026, 14:03». */
export function formatInstant(iso, timeZone) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return clean(
    new Intl.DateTimeFormat("es-ES", {
      timeZone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date),
  );
}

const EUROS = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** «12 €», «12,5 €», «Gratis» (0) o «» (sin precio). */
export function formatPrice(price) {
  if (price === null || price === undefined) return "";
  return price === 0 ? "Gratis" : `${EUROS.format(price)} €`;
}

/** «1,4 MB», «320 KB». */
export function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${EUROS.format(Math.round((bytes / 1024 / 1024) * 10) / 10)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** «1 foto», «3 fotos». */
export function count(amount, singular, plural = `${singular}s`) {
  return `${amount} ${amount === 1 ? singular : plural}`;
}

/** Ordena textos como lo haría una persona: «foto2» antes que «foto10», sin distinguir mayúsculas ni acentos. */
export const naturalCompare = new Intl.Collator("es", { numeric: true, sensitivity: "base" }).compare;

// ─────────────────────────── Nombres en castellano de los valores de la API ───────────────────────────

export const EVENT_STATUS = {
  anunciado: "Entradas a la venta",
  ultimas: "Últimas entradas",
  agotado: "Agotado",
  cancelado: "Cancelada",
  gratis: "Entrada gratis",
};

export const EVENT_KIND = { club: "Noche de club", directo: "Directo", showcase: "Showcase" };

export const TICKET_PROVIDER = {
  fourvenues: "Fourvenues",
  dice: "DICE",
  xceed: "Xceed",
  entradium: "Entradium",
  taquilla: "En taquilla",
};

export const WEEKDAY = {
  Monday: "Lunes",
  Tuesday: "Martes",
  Wednesday: "Miércoles",
  Thursday: "Jueves",
  Friday: "Viernes",
  Saturday: "Sábado",
  Sunday: "Domingo",
};

export const SOCIAL_NETWORK = {
  instagram: "Instagram",
  tiktok: "TikTok",
  soundcloud: "SoundCloud",
  spotify: "Spotify",
  youtube: "YouTube",
  ra: "Resident Advisor",
};

export const MESSAGE_STATUS = {
  nuevo: "Nuevo",
  leido: "Leído",
  respondido: "Respondido",
  archivado: "Archivado",
  spam: "Spam",
};

export const BOOKING_STATUS = {
  nueva: "Nueva",
  "en-curso": "En curso",
  aceptada: "Aceptada",
  descartada: "Descartada",
  spam: "Spam",
};

export const SUBSCRIBER_STATUS = { activo: "Activo", baja: "De baja" };

export const MEDIA_KIND = { foto: "Foto", cartel: "Cartel", imagen: "Imagen" };

export const MENU = {
  header: "Menú principal (arriba)",
  "footer-noches": "Pie: columna «Noches»",
  "footer-club": "Pie: columna «Club»",
  "footer-legal": "Pie: enlaces legales",
  links: "Página de enlaces (la de Instagram)",
};

export const PAGE = {
  home: "Portada",
  agenda: "Agenda",
  galeria: "Galería",
  club: "El club",
  contacto: "Contacto",
  entradas: "Entradas",
  propon: "Propón tu noche",
  links: "Enlaces (la de Instagram)",
  "not-found": "Página no encontrada (404)",
  global: "Textos comunes a toda la web",
};

export const FAQ_GROUP = { entradas: "Entradas", propon: "Propón tu noche" };

/** El nombre en castellano de un valor, o el propio valor si la lista no lo tiene. */
export function label(names, value) {
  return names[value] ?? String(value ?? "");
}

/** Opciones `{ value, label }` para un desplegable, a partir de la lista de valores de la API y sus nombres. */
export function optionsOf(values, names) {
  return values.map((value) => ({ value, label: label(names, value) }));
}
