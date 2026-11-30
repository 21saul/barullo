import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createAttemptLimiter } from "../../src/auth/attempts.ts";

const T0 = new Date("2026-11-24T12:00:00Z");

function at(ms: number): Date {
  return new Date(T0.getTime() + ms);
}

const MINUTE = 60_000;

describe("límite de intentos por clave", () => {
  test("con max fallos dentro de la ventana la clave queda bloqueada, y se libera cuando pasa la ventana", () => {
    const limiter = createAttemptLimiter({ max: 8, windowMs: 15 * MINUTE });
    for (let i = 0; i < 7; i++) limiter.fail("ana@barullo.test", at(i * 1000));
    assert.equal(limiter.isBlocked("ana@barullo.test", at(7000)), false, "con 7 todavía no");
    limiter.fail("ana@barullo.test", at(7000));
    assert.equal(limiter.isBlocked("ana@barullo.test", at(8000)), true);
    assert.equal(limiter.isBlocked("otra@barullo.test", at(8000)), false, "solo esa clave");
    // El primer fallo fue en T0: a los 15 minutos ya no cuenta y quedan 7.
    assert.equal(limiter.isBlocked("ana@barullo.test", at(15 * MINUTE - 1)), true);
    assert.equal(limiter.isBlocked("ana@barullo.test", at(15 * MINUTE)), false);
  });

  test("la ventana es deslizante: fallos espaciados más de la ventana no se acumulan", () => {
    const limiter = createAttemptLimiter({ max: 3, windowMs: 10 * MINUTE });
    limiter.fail("k", at(0));
    limiter.fail("k", at(6 * MINUTE));
    limiter.fail("k", at(12 * MINUTE)); // el de T0 ya caducó: quedan 2
    assert.equal(limiter.isBlocked("k", at(12 * MINUTE)), false);
    limiter.fail("k", at(13 * MINUTE));
    assert.equal(limiter.isBlocked("k", at(13 * MINUTE)), true);
  });

  test("reset pone el contador a cero", () => {
    const limiter = createAttemptLimiter({ max: 2, windowMs: MINUTE });
    limiter.fail("k", at(0));
    limiter.fail("k", at(1));
    assert.equal(limiter.isBlocked("k", at(2)), true);
    limiter.reset("k");
    assert.equal(limiter.isBlocked("k", at(3)), false);
    limiter.fail("k", at(4));
    assert.equal(limiter.isBlocked("k", at(5)), false);
  });

  test("no guarda más de maxKeys claves: la que lleva más tiempo sin fallar sale primero", () => {
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60 * MINUTE, maxKeys: 3 });
    limiter.fail("a", at(0));
    limiter.fail("b", at(1));
    limiter.fail("c", at(2));
    limiter.fail("a", at(3)); // «a» vuelve a ser la más reciente
    limiter.fail("d", at(4)); // no cabe: sale «b»
    assert.equal(limiter.isBlocked("b", at(5)), false);
    for (const key of ["a", "c", "d"]) assert.equal(limiter.isBlocked(key, at(5)), true, key);
  });

  test("se poda solo: las claves caducadas no ocupan sitio", () => {
    const limiter = createAttemptLimiter({ max: 1, windowMs: MINUTE, maxKeys: 2 });
    limiter.fail("a", at(0));
    limiter.fail("b", at(1));
    // Pasada la ventana, «a» y «b» han caducado: «c» y «d» caben sin echar a nadie vivo.
    limiter.fail("c", at(2 * MINUTE));
    limiter.fail("d", at(2 * MINUTE + 1));
    assert.equal(limiter.isBlocked("c", at(2 * MINUTE + 2)), true);
    assert.equal(limiter.isBlocked("d", at(2 * MINUTE + 2)), true);
    assert.equal(limiter.isBlocked("a", at(2 * MINUTE + 2)), false);
  });

  test("con 10 000 claves por defecto, la 10 001 no hace crecer la memoria", () => {
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60 * MINUTE });
    for (let i = 0; i <= 10_000; i++) limiter.fail(`correo-${i}@barullo.test`, at(i));
    assert.equal(limiter.isBlocked("correo-0@barullo.test", at(10_001)), false, "la más antigua salió");
    assert.equal(limiter.isBlocked("correo-1@barullo.test", at(10_001)), true);
    assert.equal(limiter.isBlocked("correo-10000@barullo.test", at(10_001)), true);
  });

  test("opciones absurdas son un error de quien llama", () => {
    assert.throws(() => createAttemptLimiter({ max: 0, windowMs: MINUTE }), RangeError);
    assert.throws(() => createAttemptLimiter({ max: 1, windowMs: 0 }), RangeError);
    assert.throws(() => createAttemptLimiter({ max: 1, windowMs: MINUTE, maxKeys: 0 }), RangeError);
  });
});
