// Ayudantes de las pruebas de la agenda: el reloj fijo, la forma de los errores y un fetch falso para observar el
// aviso de cambios a la web.
import assert from "node:assert/strict";
import { mock } from "node:test";
import type { LightMyRequestResponse } from "fastify";

/** El «ahora» de todas las pruebas de la agenda. */
export const NOW = "2026-11-24T12:00:00.000Z";

/** Con esta variable, la aplicación de prueba avisa de los cambios por el fetch que se le pase. */
export const REVALIDATE_ENV = { REVALIDATE_URL: "https://web.example/api/revalidate" };

export type ErrorBody = { error: { code: string; message: string; fields?: Record<string, string[]> } };

/** Un error de la API entero: estado, código y, si se da, el mensaje general. */
export function assertError(response: LightMyRequestResponse, status: number, code: string, message?: string): void {
  assert.equal(response.statusCode, status, response.body);
  const body = response.json<ErrorBody>();
  assert.equal(body.error.code, code);
  if (message !== undefined) assert.equal(body.error.message, message);
}

/** 400 `validation_error` con exactamente esos mensajes en ese campo. */
export function assertFieldError(response: LightMyRequestResponse, field: string, messages: string | string[]): void {
  assertError(response, 400, "validation_error");
  const fields = response.json<ErrorBody>().error.fields ?? {};
  assert.deepEqual(fields[field], Array.isArray(messages) ? messages : [messages], JSON.stringify(fields));
}

/** Un fetch falso que responde 204: para pasarlo a createTestApp junto con REVALIDATE_ENV. */
export function fakeFetch() {
  return mock.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
}

/** Las etiquetas de cada aviso enviado por ese fetch falso, en orden. */
export function notifiedTags(fetch: ReturnType<typeof fakeFetch>): string[][] {
  return fetch.mock.calls.map((call) => (JSON.parse(String(call.arguments[1]?.body)) as { tags: string[] }).tags);
}
