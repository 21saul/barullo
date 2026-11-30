// Tokens de sesión: el cliente guarda el token y la base solo su huella.
import crypto from "node:crypto";

/** 32 bytes aleatorios en base64url (43 caracteres). */
export function generateToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** SHA-256 en hexadecimal (64 caracteres). Es lo único que se guarda. */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}
