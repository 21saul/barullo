import "server-only";

import { cache } from "react";
import { apiEnabled } from "@/lib/api/client";
import * as api from "@/lib/api/source";
import * as local from "@/lib/local/site";
import type { Site } from "@/lib/types";

/** Ajustes del club: datos de contacto, horario, redes y menús. Una sola lectura por render. */
export const getSite = cache(async (): Promise<Site> => {
  return apiEnabled() ? api.site() : local.site();
});
