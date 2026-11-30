// GET /admin/meta: lo que un panel necesita para pintar formularios sin duplicar reglas (las listas fijas, el registro
// de bloques, los marcadores de los legales, los límites de texto y la zona horaria).
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { BLOCK_REGISTRY } from "../../domain/blocks.ts";
import {
  BOOKING_STATUSES,
  DOMAIN_LISTS,
  EVENT_KINDS,
  EVENT_STATUSES,
  FAQ_GROUPS,
  MEDIA_CREDITS_MARKER,
  MEDIA_KINDS,
  MENUS,
  MESSAGE_STATUSES,
  PAGE_KEYS,
  RAMA_IDS,
  ROLES,
  SITE_MARKERS,
  SOCIAL_NETWORKS,
  SUBSCRIBER_STATUSES,
  TICKET_PROVIDERS,
  WEEKDAYS,
} from "../../domain/lists.ts";
import { errorResponses } from "../../lib/http.ts";
import { TEXT_LIMITS } from "../../lib/text.ts";
import { byKey } from "./settings.data.ts";

const listsSchema = z
  .object({
    eventKinds: z.array(z.enum(EVENT_KINDS)),
    eventStatuses: z.array(z.enum(EVENT_STATUSES)),
    ticketProviders: z.array(z.enum(TICKET_PROVIDERS)),
    ramas: z.array(z.object({ id: z.enum(RAMA_IDS), name: z.string() })),
    mediaKinds: z.array(z.enum(MEDIA_KINDS)),
    menus: z.array(z.enum(MENUS)),
    faqGroups: z.array(z.enum(FAQ_GROUPS)),
    pageKeys: z.array(z.enum(PAGE_KEYS)),
    weekdays: z.array(z.enum(WEEKDAYS)),
    socialNetworks: z.array(z.enum(SOCIAL_NETWORKS)),
    subscriberStatuses: z.array(z.enum(SUBSCRIBER_STATUSES)),
    messageStatuses: z.array(z.enum(MESSAGE_STATUSES)),
    bookingStatuses: z.array(z.enum(BOOKING_STATUSES)),
    roles: z.array(z.enum(ROLES)),
  })
  .describe("Las listas fijas del dominio, cada una con sus valores en orden");

const blockGroupSchema = z.object({
  description: z.string().describe("Qué es el grupo y dónde sale en la web"),
  fields: z.array(z.string()).describe("Los campos de bloque que usa el grupo; los demás tienen que ir vacíos"),
  required: z.array(z.string()).describe("Los campos obligatorios (están también en fields)"),
  min: z.number().int().describe("Mínimo de elementos"),
  max: z.number().int().describe("Máximo de elementos"),
  uniqueKey: z.boolean().describe("Si key no se puede repetir dentro del grupo"),
});

const metaSchema = z.object({
  lists: listsSchema,
  blocks: z
    .record(z.enum(PAGE_KEYS), z.record(z.string(), blockGroupSchema))
    .describe("El registro de bloques: para cada una de las diez páginas, sus grupos"),
  markers: z
    .object({
      site: z.array(z.string()).describe("Los marcadores de los ajustes del sitio, sin llaves"),
      media: z.array(z.string()).describe("El marcador de la sección de créditos de imágenes, sin llaves"),
    })
    .describe("Los marcadores que admiten los textos legales, que se escriben entre llaves dobles: {{site.email}}"),
  textLimits: z
    .object({ short: z.number().int(), url: z.number().int(), long: z.number().int() })
    .describe("Caracteres como mucho de cada clase de texto: corto, dirección web y largo"),
  tz: z.string().describe("La zona horaria del sitio"),
});

/** El registro de bloques en objetos normales: listas copiadas y uniqueKey siempre como sí/no. */
function blockRegistry(): z.infer<typeof metaSchema>["blocks"] {
  return byKey(PAGE_KEYS, (key) =>
    Object.fromEntries(
      Object.entries(BLOCK_REGISTRY[key]).map(([group, spec]) => [
        group,
        {
          description: spec.description,
          fields: [...spec.fields],
          required: [...spec.required],
          min: spec.min,
          max: spec.max,
          uniqueKey: spec.uniqueKey === true,
        },
      ]),
    ),
  );
}

export const metaRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/meta",
    {
      schema: {
        tags: ["Admin · Referencia"],
        summary: "Devuelve las listas fijas, el registro de bloques, los marcadores y los límites de texto",
        description: "Lo que necesita un panel para pintar los formularios con las mismas reglas que aplica la API.",
        response: { 200: metaSchema, ...errorResponses(401) },
      },
    },
    async () => ({
      lists: DOMAIN_LISTS,
      blocks: blockRegistry(),
      markers: { site: Object.keys(SITE_MARKERS), media: [MEDIA_CREDITS_MARKER] },
      textLimits: { short: TEXT_LIMITS.short, url: TEXT_LIMITS.url, long: TEXT_LIMITS.long },
      tz: app.config.siteTz,
    }),
  );
};
