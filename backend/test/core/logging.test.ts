import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createTestApp } from "../helpers/app.ts";

describe("registro", () => {
  test("ni el token, ni el correo de la consulta, ni la cookie, ni la IP, ni el agente de usuario llegan al registro", async () => {
    const lines: string[] = [];
    const t = await createTestApp({
      env: { LOG_LEVEL: "info" },
      logStream: { write: (line) => lines.push(line) },
    });
    try {
      const response = await t.app.inject({
        method: "GET",
        url: "/health?email=a@b.es",
        headers: {
          authorization: "Bearer abc123",
          cookie: "sesion=galleta-secreta",
          "user-agent": "agente-de-prueba/1.0",
        },
        remoteAddress: "203.0.113.7",
      });
      assert.equal(response.statusCode, 200);
    } finally {
      await t.close();
    }

    const log = lines.join("");
    assert.match(log, /incoming request/, "la petición se registra");
    assert.match(log, /"url":"\/health"/, "con su ruta, sin la consulta");
    for (const secret of ["abc123", "a@b.es", "galleta-secreta", "agente-de-prueba", "203.0.113.7"]) {
      assert.ok(!log.includes(secret), `aparece en el registro: ${secret}`);
    }
  });

  test("de un error de Prisma solo se registran tipo, código, modelo y pila: ni el mensaje ni los datos de la consulta", async () => {
    const lines: string[] = [];
    const t = await createTestApp({
      env: { LOG_LEVEL: "error" },
      logStream: { write: (line) => lines.push(line) },
    });
    // Los mensajes que Prisma generó, para comprobar que de verdad llevaban el dato personal.
    const prismaMessages: string[] = [];
    const keepMessage = (error: unknown): never => {
      prismaMessages.push(error instanceof Error ? error.message : String(error));
      throw error;
    };
    try {
      await t.db.genre.create({ data: { slug: "persona@ejemplo.es", name: "Persona" } });
      t.app.post("/prueba/prisma-validacion", async () => {
        // A propósito: un número donde el esquema pide texto, para provocar un PrismaClientValidationError.
        const wrongType = 12345 as unknown as string;
        await t.db.genre.create({ data: { slug: "persona@ejemplo.es", name: wrongType } }).catch(keepMessage);
        return { ok: true };
      });
      t.app.post("/prueba/prisma-unica", async () => {
        // El mensaje de un P2002 no repite los argumentos, pero sí las líneas de código de antes de la llamada.
        const repeated = { slug: "persona@ejemplo.es", name: "Persona" };
        await t.db.genre.create({ data: repeated }).catch(keepMessage);
        return { ok: true };
      });

      for (const url of ["/prueba/prisma-validacion", "/prueba/prisma-unica"]) {
        const response = await t.app.inject({ method: "POST", url });
        assert.equal(response.statusCode, 500, url);
        assert.deepEqual(response.json(), { error: { code: "internal_error", message: "Algo ha fallado. Inténtalo de nuevo." } });
      }
    } finally {
      await t.close();
    }

    assert.equal(prismaMessages.length, 2);
    for (const message of prismaMessages) {
      assert.ok(message.includes("persona@ejemplo.es"), "el mensaje de Prisma llevaba el dato: la prueba tiene sentido");
    }
    const log = lines.join("");
    assert.match(log, /"type":"PrismaClientValidationError"/);
    assert.match(log, /"type":"PrismaClientKnownRequestError","code":"P2002","model":"Genre"/);
    assert.match(log, /"stack":"\s*at /, "la pila va sin el mensaje");
    assert.ok(!log.includes("persona@ejemplo.es"), "el dato personal llegó al registro");
  });
});
