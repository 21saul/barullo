import "server-only";

import { FAQ_ENTRADAS, FAQ_PRIVADOS } from "@/content/faq";
import { LEGAL_DOCS } from "@/content/legal";
import type { FaqGroup, FaqItem, LegalDoc, LegalSummary, PageContent, PageKey } from "@/lib/types";

/** La fuente local de páginas, FAQ y legales. */

/** Sin API no hay textos de página: todo null y sin bloques, y cada página pinta los suyos. */
export function page(key: PageKey): PageContent {
  return {
    key,
    seo: { title: null, description: null, ogTitle: null, ogDescription: null, ogImage: null },
    hero: { eyebrow: null, title: null, lead: null, leadLang: null, alt: null },
    blocks: {},
  };
}

const FAQ: Record<FaqGroup, readonly { q: string; a: string }[]> = {
  entradas: FAQ_ENTRADAS,
  propon: FAQ_PRIVADOS,
};

export function faq(group: FaqGroup): FaqItem[] {
  return FAQ[group].map((item) => ({ q: item.q, a: item.a }));
}

export function legalDocs(): LegalSummary[] {
  return LEGAL_DOCS.map((doc) => ({
    slug: doc.slug,
    title: doc.title,
    description: doc.description,
    updated: doc.updated,
  }));
}

export function legalDoc(slug: string): LegalDoc | null {
  const doc = LEGAL_DOCS.find((d) => d.slug === slug);
  if (!doc) return null;
  return {
    slug: doc.slug,
    title: doc.title,
    description: doc.description,
    updated: doc.updated,
    sections: doc.sections.map((section) => ({ heading: section.heading, body: [...section.body] })),
  };
}
