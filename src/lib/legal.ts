import "server-only";

import { cache } from "react";
import { apiEnabled } from "@/lib/api/client";
import * as api from "@/lib/api/source";
import * as local from "@/lib/local/content";
import type { LegalDoc, LegalSummary } from "@/lib/types";

/** Los textos legales, sin sus secciones. */
export const getLegalDocs = cache(async (): Promise<LegalSummary[]> => {
  return apiEnabled() ? api.legalDocs() : local.legalDocs();
});

/** Un texto legal entero; null si no existe. */
export const getLegalDoc = cache(async (slug: string): Promise<LegalDoc | null> => {
  return apiEnabled() ? api.legalDoc(slug) : local.legalDoc(slug);
});
