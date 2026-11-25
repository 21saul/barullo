import path from "node:path";

/** Carpeta `backend/`, absoluta. No depende del directorio desde el que se lance la orden. */
export const BACKEND_ROOT: string = path.resolve(import.meta.dirname, "..");

/** Raíz del repo: la carpeta de la web, padre de `backend/`. */
export const REPO_ROOT: string = path.dirname(BACKEND_ROOT);
