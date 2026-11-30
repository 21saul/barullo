// La huella de la IP de quien envía un formulario: lo único que se guarda de su dirección. Con el secreto
// (IP_HASH_SECRET) sirve para reconocer envíos repetidos desde una misma dirección sin poder volver a ella.
import crypto from "node:crypto";

/** HMAC-SHA-256 de la IP con `secret`, en hexadecimal (64 caracteres). */
export function ipHash(secret: string, ip: string): string {
  return crypto.createHmac("sha256", secret).update(ip, "utf8").digest("hex");
}
