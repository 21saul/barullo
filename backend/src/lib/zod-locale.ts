// Mensajes de validación de zod en castellano para todo el proceso. Se importa una vez, arriba de app.ts.
import { z } from "zod";

z.config(z.locales.es());
