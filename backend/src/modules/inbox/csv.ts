// Exportación CSV (RFC 4180) para abrir en una hoja de cálculo, con las celdas a salvo de la inyección de fórmulas.
// El separador es la coma (RFC 4180: lo que esperan las herramientas de correo al importar) o el punto y coma (lo que
// espera un Excel en español para abrir el fichero con doble clic).

export type CsvSeparator = "," | ";";
type CsvOptions = { separator?: CsvSeparator };

/** Lo que una hoja de cálculo leería como el principio de una fórmula. */
const FORMULA_START = /^[=+\-@\t\r]/;
/** Lo que obliga a entrecomillar la celda: el separador, comillas, saltos de línea o espacios en los extremos. */
const NEEDS_QUOTES: Readonly<Record<CsvSeparator, RegExp>> = {
  ",": /[",\r\n]|^\s|\s$/,
  ";": /[";\r\n]|^\s|\s$/,
};
const LINE_END = "\r\n";
/** La marca BOM de UTF-8: sin ella, Excel lee el fichero con la codificación del sistema y rompe los acentos. */
const UTF8_BOM = "﻿";

/**
 * Una celda segura: neutraliza fórmulas y aplica las comillas de RFC 4180 con el separador de `options` (por defecto,
 * la coma). Lo que empieza por `=`, `+`, `-`, `@`, tabulador o retorno de carro lleva delante un apóstrofo, también un
 * número negativo: la regla no tiene excepciones. Sin valor, celda vacía.
 */
export function csvCell(value: string | number | null | undefined, options: CsvOptions = {}): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  const safe = FORMULA_START.test(text) ? `'${text}` : text;
  return NEEDS_QUOTES[options.separator ?? ","].test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/**
 * El fichero entero: la marca BOM, la cabecera y una línea por fila, cada una terminada en `\r\n`, con el separador de
 * `options` (por defecto, la coma).
 */
export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | number | null)[])[],
  options: CsvOptions = {},
): string {
  const separator = options.separator ?? ",";
  const lines = [header, ...rows].map(
    (cells) => `${cells.map((cell) => csvCell(cell, { separator })).join(separator)}${LINE_END}`,
  );
  return `${UTF8_BOM}${lines.join("")}`;
}
