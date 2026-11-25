import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { API_TAGS } from "@/lib/api/client";
import { revalidateSecret } from "@/lib/api/config";

/**
 * Aviso de cambios del backend: `POST` con la cabecera `x-revalidate-secret` y el cuerpo `{ "tags": [...] }`.
 * Ni el secreto ni el cuerpo van al registro.
 *
 * Cada etiqueta se marca como caducada con el perfil `max`: la primera visita a una página afectada la regenera en
 * segundo plano y todavía recibe la versión anterior; la siguiente ya ve la nueva. Con `{ expire: 0 }` el cambio se
 * vería a la primera, pero una página caducada no tendría versión anterior que servir: si la API se cae antes de que
 * alguien la visite, daría error en vez de seguir en pie. Aquí manda que la web no se caiga.
 */

const bodySchema = z.object({ tags: z.array(z.enum(API_TAGS)).min(1) });

/** Compara en tiempo constante: las huellas tienen siempre la misma longitud. */
function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

const reply = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const secret = revalidateSecret();
  if (secret === null) return reply(503, "Falta REVALIDATE_SECRET en la web.");

  const given = request.headers.get("x-revalidate-secret");
  if (given === null || !sameSecret(given, secret)) return reply(401, "Secreto no válido.");

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return reply(400, "El cuerpo tiene que ser JSON.");
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return reply(400, `El cuerpo tiene que ser { "tags": [...] } con: ${API_TAGS.join(", ")}.`);

  const revalidated = [...new Set(parsed.data.tags)];
  for (const tag of revalidated) revalidateTag(tag, "max");
  return Response.json({ revalidated });
}
