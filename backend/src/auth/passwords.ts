// Contraseñas con scrypt (node:crypto). La huella lleva sus parámetros: así se pueden endurecer más adelante sin
// invalidar las que ya hay (al entrar, needsRehash dice si toca rehacerla).
//
//   scrypt$<N>$<r>$<p>$<sal>$<clave>      sal de 16 bytes y clave de 32, en base64url; menos de 191 caracteres
import crypto from "node:crypto";
import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;

export type ScryptParams = { N: number; r: number; p: number };

export const DEFAULT_SCRYPT_PARAMS: ScryptParams = Object.freeze({ N: 32768, r: 8, p: 3 });

const SCHEME = "scrypt";
const SALT_BYTES = 16;
const KEY_BYTES = 32;
/** Lo más que se acepta leer de una huella. Fuera de esto, la huella no vale: no se intenta calcular. */
const MAX_N = 2 ** 20;
const MAX_R = 16;
const MAX_P = 16;
const DECIMAL = /^[1-9]\d{0,7}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** Entre 12 y 200 caracteres. NO se recorta ni se normaliza: la contraseña es exactamente lo que se escribe. */
export function zPassword(): z.ZodType<string> {
  return z
    .string({ error: "Tiene que ser texto." })
    .min(MIN_PASSWORD_LENGTH, { error: `Como mínimo ${MIN_PASSWORD_LENGTH} caracteres.`, abort: true })
    .max(MAX_PASSWORD_LENGTH, `Como mucho ${MAX_PASSWORD_LENGTH} caracteres.`);
}

function isAcceptable({ N, r, p }: ScryptParams): boolean {
  const isPowerOfTwo = Number.isSafeInteger(N) && N >= 2 && N <= MAX_N && (N & (N - 1)) === 0;
  return isPowerOfTwo && Number.isSafeInteger(r) && r >= 1 && r <= MAX_R && Number.isSafeInteger(p) && p >= 1 && p <= MAX_P;
}

/** La memoria que pide scrypt con esos parámetros: 128·r·(N + p + 2) bytes. Sin ella, Node se niega por encima de 32 MiB. */
function memoryFor({ N, r, p }: ScryptParams): number {
  return 128 * r * (N + p + 2);
}

function derive(password: string, salt: Buffer, params: ScryptParams, keyLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keyLength, { ...params, maxmem: memoryFor(params) }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string, params: ScryptParams = DEFAULT_SCRYPT_PARAMS): Promise<string> {
  if (!isAcceptable(params)) throw new RangeError("Parámetros de scrypt fuera de los límites admitidos.");
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = await derive(password, salt, params, KEY_BYTES);
  return [SCHEME, params.N, params.r, params.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

function decodeBase64url(text: string | undefined, bytes: number): Buffer | null {
  if (text === undefined || !BASE64URL.test(text)) return null;
  const buffer = Buffer.from(text, "base64url");
  return buffer.length === bytes && buffer.toString("base64url") === text ? buffer : null;
}

function parseNumber(text: string | undefined): number | null {
  return text !== undefined && DECIMAL.test(text) ? Number(text) : null;
}

/** La huella desmontada, o null si no tiene exactamente la forma de arriba o sus parámetros se salen de los límites. */
function parseHash(hash: string): { params: ScryptParams; salt: Buffer; key: Buffer } | null {
  if (typeof hash !== "string") return null;
  const [scheme, n, r, p, salt, key, ...rest] = hash.split("$");
  if (scheme !== SCHEME || rest.length > 0) return null;
  const N = parseNumber(n);
  const rValue = parseNumber(r);
  const pValue = parseNumber(p);
  if (N === null || rValue === null || pValue === null) return null;
  const params = { N, r: rValue, p: pValue };
  if (!isAcceptable(params)) return null;
  const saltBytes = decodeBase64url(salt, SALT_BYTES);
  const keyBytes = decodeBase64url(key, KEY_BYTES);
  if (saltBytes === null || keyBytes === null) return null;
  return { params, salt: saltBytes, key: keyBytes };
}

/** Nunca lanza: una huella mal formada da false. Usa los parámetros que lleva la huella, no los de por defecto. */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    if (typeof password !== "string") return false;
    const parsed = parseHash(hash);
    if (parsed === null) return false;
    const derived = await derive(password, parsed.salt, parsed.params, parsed.key.length);
    return crypto.timingSafeEqual(derived, parsed.key);
  } catch {
    return false;
  }
}

/** true si la huella usa parámetros más débiles que los de por defecto (alguno por debajo) o no se puede leer. */
export function needsRehash(hash: string): boolean {
  const parsed = parseHash(hash);
  if (parsed === null) return true;
  const { N, r, p } = parsed.params;
  return N < DEFAULT_SCRYPT_PARAMS.N || r < DEFAULT_SCRYPT_PARAMS.r || p < DEFAULT_SCRYPT_PARAMS.p;
}
