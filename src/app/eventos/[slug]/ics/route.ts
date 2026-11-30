import { getSite } from "@/lib/site";
import { getEventBySlug } from "@/lib/events";
import { placeOf } from "@/lib/agenda";

/**
 * «Añadir al calendario» (.ics). Ningún club de la investigación lo ofrece y
 * es lo que convierte un «igual voy» en una alarma en el móvil. iOS lo abre
 * directamente en Calendario; Android, con la app de calendario que tenga.
 */
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** RFC 5545: comas, puntos y comas y barras invertidas van escapados. */
const esc = (s: string) => s.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");

export async function GET(_req: Request, ctx: RouteContext<"/eventos/[slug]/ics">) {
  const { slug } = await ctx.params;
  const event = await getEventBySlug(slug);
  if (!event) return new Response("Not found", { status: 404 });

  const site = await getSite();
  const url = `${site.url}/eventos/${slug}`;
  const lineup = event.lineup.map((a) => a.name).join(", ");
  // «Sala, calle, código postal ciudad», con lo que se sepa del sitio de esa noche.
  const place = placeOf(event, site);
  const location = [place.name, place.street, [place.postalCode, place.city].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Barullo//Agenda//ES",
    "BEGIN:VEVENT",
    `UID:${slug}@${new URL(site.url).host}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(event.date)}`,
    `DTEND:${stamp(event.endDate)}`,
    `SUMMARY:${esc(`${event.title} · ${site.name}`)}`,
    `DESCRIPTION:${esc(`${lineup}\n${url}`)}`,
    `LOCATION:${esc(location)}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="barullo-${slug}.ics"`,
    },
  });
}
