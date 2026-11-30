// Lo común de las órdenes de seed/ y scripts/: saber si un fichero se está ejecutando como orden, sacar el mensaje
// de un error y terminar con un fallo.
import path from "node:path";

/**
 * true si el fichero `filename` (su `import.meta.filename`) es el que se ha lanzado con `tsx <fichero>`, y no uno
 * importado desde otro (una prueba, por ejemplo). En Windows las rutas se comparan sin distinguir mayúsculas.
 */
export function isMainModule(filename: string): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  const normalize = (file: string): string => {
    const resolved = path.resolve(file);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(entry) === normalize(filename);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Escribe `message` en la salida de errores y termina la orden con código 1. */
export function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
