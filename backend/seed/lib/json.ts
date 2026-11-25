// Los JSON de la carga inicial: UTF-8 sin BOM, sangría de dos espacios y salto de línea final.
import fs from "node:fs";
import { messageOf } from "./cli.ts";

/** El texto de un fichero JSON tal como se escribe en seed/data. */
export function toJsonText(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Lee un JSON en UTF-8 estricto. Un BOM o una secuencia que no es UTF-8 son un error, con el nombre del fichero. */
export function readJsonFile(file: string): unknown {
  const bytes = fs.readFileSync(file);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    throw new Error(`${file} empieza por un BOM: tiene que ser UTF-8 sin BOM.`);
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${file} no está en UTF-8.`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} no es un JSON válido: ${messageOf(error)}`);
  }
}
