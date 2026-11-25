import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, test } from "node:test";
import {
  DEFAULT_SCRYPT_PARAMS,
  hashPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  needsRehash,
  verifyPassword,
  zPassword,
} from "../../src/auth/passwords.ts";
import { generateToken, hashToken } from "../../src/auth/tokens.ts";

const CHEAP = { N: 1024, r: 8, p: 1 };
const SALT = crypto.randomBytes(16).toString("base64url");
const KEY = crypto.randomBytes(32).toString("base64url");

describe("contraseñas", () => {
  test("ida y vuelta: la contraseña buena verifica y otra no", async () => {
    const hash = await hashPassword("contraseña-larga-de-prueba");
    assert.equal(await verifyPassword("contraseña-larga-de-prueba", hash), true);
    assert.equal(await verifyPassword("contraseña-larga-de-prueb", hash), false);
    assert.equal(await verifyPassword("Contraseña-larga-de-prueba", hash), false);
    assert.equal(await verifyPassword("", hash), false);
  });

  test("la huella lleva scrypt, sus parámetros, sal de 16 bytes y clave de 32, y mide menos de 191", async () => {
    const hash = await hashPassword("contraseña-larga-de-prueba");
    const [scheme, n, r, p, salt, key, ...rest] = hash.split("$");
    assert.deepEqual([scheme, Number(n), Number(r), Number(p)], ["scrypt", 32768, 8, 3]);
    assert.equal(Buffer.from(salt ?? "", "base64url").length, 16);
    assert.equal(Buffer.from(key ?? "", "base64url").length, 32);
    assert.deepEqual(rest, []);
    assert.ok(hash.length < 191, `mide ${hash.length}`);
    // La más larga posible, con los parámetros más altos que se aceptan: sigue cabiendo.
    assert.ok(`scrypt$${2 ** 20}$16$16$${SALT}$${KEY}`.length < 191);
  });

  test("dos huellas de la misma contraseña son distintas (sal por usuario) y las dos verifican", async () => {
    const first = await hashPassword("misma-contraseña-12", CHEAP);
    const second = await hashPassword("misma-contraseña-12", CHEAP);
    assert.notEqual(first, second);
    assert.equal(await verifyPassword("misma-contraseña-12", first), true);
    assert.equal(await verifyPassword("misma-contraseña-12", second), true);
  });

  test("verifica con los parámetros que lleva la huella, no con los de por defecto", async () => {
    const hash = await hashPassword("parametros-propios", CHEAP);
    assert.match(hash, /^scrypt\$1024\$8\$1\$/);
    assert.equal(await verifyPassword("parametros-propios", hash), true);
  });

  test("una huella mal formada da false sin lanzar", async () => {
    const malformed = [
      "",
      "scrypt",
      "scrypt$",
      `bcrypt$1024$8$1$${SALT}$${KEY}`,
      `scrypt$1024$8$1$${SALT}`,
      `scrypt$1024$8$1$${SALT}$${KEY}$extra`,
      `scrypt$abc$8$1$${SALT}$${KEY}`,
      `scrypt$01024$8$1$${SALT}$${KEY}`,
      `scrypt$1024$8$1$${SALT}$no*es*base64`,
      `scrypt$1024$8$1$${SALT}$${KEY.slice(0, 20)}`,
      `scrypt$1024$8$1$${SALT.slice(0, 10)}$${KEY}`,
      "texto cualquiera",
    ];
    for (const hash of malformed) {
      assert.equal(await verifyPassword("contraseña-cualquiera", hash), false, hash);
    }
    // Un valor que no es texto (de un dato corrupto) tampoco lanza.
    assert.equal(await verifyPassword("x", null as unknown as string), false);
  });

  test("parámetros desorbitados en la huella se rechazan (false) sin intentar calcularlos", async () => {
    const absurd = [
      [2 ** 21, 8, 1],
      [2 ** 30, 8, 1],
      [1024, 17, 1],
      [1024, 8, 17],
      [3000, 8, 1],
      [1, 8, 1],
      [1024, 0, 1],
      [1024, 8, 0],
    ];
    const started = Date.now();
    for (const [n, r, p] of absurd) {
      assert.equal(await verifyPassword("contraseña-cualquiera", `scrypt$${n}$${r}$${p}$${SALT}$${KEY}`), false, `${n} ${r} ${p}`);
    }
    assert.ok(Date.now() - started < 2000, "no se ha intentado calcular ninguna");
    await assert.rejects(hashPassword("contraseña-cualquiera", { N: 2 ** 21, r: 8, p: 1 }), RangeError);
  });

  test("needsRehash: true con parámetros más débiles que los de por defecto o una huella ilegible; false con los de por defecto o más fuertes", async () => {
    assert.deepEqual(DEFAULT_SCRYPT_PARAMS, { N: 32768, r: 8, p: 3 });
    assert.equal(needsRehash(await hashPassword("contraseña-por-defecto")), false);
    assert.equal(needsRehash(await hashPassword("contraseña-barata-1", CHEAP)), true);
    assert.equal(needsRehash(`scrypt$32768$8$2$${SALT}$${KEY}`), true);
    assert.equal(needsRehash(`scrypt$32768$4$3$${SALT}$${KEY}`), true);
    assert.equal(needsRehash(`scrypt$65536$8$3$${SALT}$${KEY}`), false);
    assert.equal(needsRehash("no es una huella"), true);
  });

  test("zPassword: de 12 a 200 caracteres, sin recortar ni normalizar", () => {
    assert.equal(MIN_PASSWORD_LENGTH, 12);
    assert.equal(MAX_PASSWORD_LENGTH, 200);
    const eleven = zPassword().safeParse("a".repeat(11));
    assert.deepEqual(eleven.success ? [] : eleven.error.issues.map((issue) => issue.message), ["Como mínimo 12 caracteres."]);
    assert.equal(zPassword().parse("a".repeat(12)), "a".repeat(12));
    assert.equal(zPassword().parse("a".repeat(200)), "a".repeat(200));
    assert.equal(zPassword().safeParse("a".repeat(201)).success, false);
    assert.equal(zPassword().parse("  con espacios  "), "  con espacios  ");
    const decomposed = "contraseña-larga";
    assert.equal(zPassword().parse(decomposed), decomposed);
  });
});

describe("tokens", () => {
  test("generateToken da 43 caracteres base64url (32 bytes), distintos cada vez", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateToken()));
    assert.equal(tokens.size, 50);
    for (const token of tokens) {
      assert.match(token, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(Buffer.from(token, "base64url").length, 32);
    }
  });

  test("hashToken es SHA-256 en hexadecimal: 64 caracteres, siempre la misma para el mismo token", () => {
    const token = generateToken();
    assert.match(hashToken(token), /^[0-9a-f]{64}$/);
    assert.equal(hashToken(token), hashToken(token));
    assert.equal(hashToken(token), crypto.createHash("sha256").update(token).digest("hex"));
    assert.notEqual(hashToken(token), hashToken(generateToken()));
  });
});
