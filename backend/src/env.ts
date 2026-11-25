// Carga `backend/.env` en `process.env`. Es el único sitio que llama a dotenv: Prisma 7 ya no lo hace por su cuenta.
// Lo que ya esté definido en el entorno manda sobre el fichero, y si el fichero no existe no pasa nada.
import path from "node:path";
import dotenv from "dotenv";
import { BACKEND_ROOT } from "./paths.ts";

dotenv.config({ path: path.join(BACKEND_ROOT, ".env"), quiet: true, override: false });
