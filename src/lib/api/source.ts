import "server-only";

import type { Album, ClubEvent, FaqGroup, FaqItem, LegalDoc, LegalSummary, PageContent, PageKey, Site } from "@/lib/types";
import { apiGet, apiGetOrNull } from "./client";
import { toAlbum, toEvent, toFaq, toLegalDoc, toLegalSummary, toPage, toSite } from "./map";
import type {
  ApiEventDetail,
  ApiEventSlug,
  ApiEventSummary,
  ApiFaq,
  ApiLegalDoc,
  ApiLegalSummary,
  ApiList,
  ApiMonth,
  ApiPage,
  ApiSite,
} from "./types";

/** La fuente API: cada función pide una ruta y devuelve tipos de dominio. */

function withLimit(params: URLSearchParams, limit?: number): URLSearchParams {
  // Como en la fuente local: sin límite (o con 0), todas.
  if (limit) params.set("limit", String(limit));
  return params;
}

async function eventList(params: URLSearchParams): Promise<ClubEvent[]> {
  const body = await apiGet<ApiList<ApiEventSummary>>(`/events?${params}`, "events");
  return body.items.map(toEvent);
}

export function upcomingEvents(limit?: number): Promise<ClubEvent[]> {
  return eventList(withLimit(new URLSearchParams({ scope: "upcoming" }), limit));
}

export function pastEvents(limit?: number): Promise<ClubEvent[]> {
  return eventList(withLimit(new URLSearchParams({ scope: "past" }), limit));
}

export function eventsOfMonth(key: string): Promise<ClubEvent[]> {
  return eventList(new URLSearchParams({ month: key }));
}

export async function eventBySlug(slug: string): Promise<ClubEvent | null> {
  const event = await apiGetOrNull<ApiEventDetail>(`/events/${encodeURIComponent(slug)}`, "events");
  return event === null ? null : toEvent(event);
}

export async function eventSlugs(): Promise<string[]> {
  return (await eventIndex()).map((item) => item.slug);
}

export async function eventIndex(): Promise<{ slug: string; updatedAt: Date | null; isPast: boolean }[]> {
  const body = await apiGet<ApiList<ApiEventSlug>>("/events/slugs", "events");
  return body.items.map((item) => ({ slug: item.slug, updatedAt: new Date(item.updatedAt), isPast: item.isPast }));
}

export async function upcomingMonths(): Promise<{ key: string; count: number }[]> {
  const body = await apiGet<ApiList<ApiMonth>>("/events/months", "events");
  return body.items.map((item) => ({ key: item.key, count: item.count }));
}

export async function albums(): Promise<Album[]> {
  const body = await apiGet<ApiList<ApiEventDetail>>("/albums", "albums");
  return body.items.map(toAlbum);
}

export async function site(): Promise<Site> {
  return toSite(await apiGet<ApiSite>("/site", "site"));
}

export async function page(key: PageKey): Promise<PageContent> {
  return toPage(await apiGet<ApiPage>(`/pages/${encodeURIComponent(key)}`, "pages"));
}

export async function faq(group: FaqGroup): Promise<FaqItem[]> {
  const body = await apiGet<ApiList<ApiFaq>>(`/faq?${new URLSearchParams({ group })}`, "faq");
  return body.items.map(toFaq);
}

export async function legalDocs(): Promise<LegalSummary[]> {
  const body = await apiGet<ApiList<ApiLegalSummary>>("/legal", "legal");
  return body.items.map(toLegalSummary);
}

export async function legalDoc(slug: string): Promise<LegalDoc | null> {
  const doc = await apiGetOrNull<ApiLegalDoc>(`/legal/${encodeURIComponent(slug)}`, "legal");
  return doc === null ? null : toLegalDoc(doc);
}
