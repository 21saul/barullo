import "server-only";

import { cache } from "react";
import { apiEnabled } from "@/lib/api/client";
import * as api from "@/lib/api/source";
import * as local from "@/lib/local/content";
import type { FaqGroup, FaqItem } from "@/lib/types";

/** Las preguntas frecuentes de un grupo, en su orden. */
export const getFaq = cache(async (group: FaqGroup): Promise<FaqItem[]> => {
  return apiEnabled() ? api.faq(group) : local.faq(group);
});
