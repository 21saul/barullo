import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { z } from "zod";
import {
  BOOKING_STATUSES,
  DOMAIN_LISTS,
  EVENT_KINDS,
  EVENT_STATUSES,
  FAQ_GROUPS,
  MEDIA_CREDITS_MARKER,
  MEDIA_KINDS,
  MENUS,
  MESSAGE_STATUSES,
  PAGE_KEYS,
  RAMA_IDS,
  RAMAS,
  RESERVED_EVENT_SLUGS,
  ROLES,
  SITE_MARKERS,
  SOCIAL_NETWORKS,
  SUBSCRIBER_STATUSES,
  TICKET_PROVIDERS,
  WEEKDAYS,
  zBookingStatus,
  zEventKind,
  zEventStatus,
  zFaqGroup,
  zMediaKind,
  zMenu,
  zMessageStatus,
  zPageKey,
  zRamaId,
  zRole,
  zSocialNetwork,
  zSubscriberStatus,
  zTicketProvider,
  zWeekday,
} from "../../src/domain/lists.ts";

const LISTS: { name: string; values: readonly string[]; validator: z.ZodType; expected: string[] }[] = [
  { name: "EVENT_KINDS", values: EVENT_KINDS, validator: zEventKind, expected: ["club", "directo", "showcase"] },
  {
    name: "EVENT_STATUSES",
    values: EVENT_STATUSES,
    validator: zEventStatus,
    expected: ["anunciado", "ultimas", "agotado", "cancelado", "gratis"],
  },
  {
    name: "TICKET_PROVIDERS",
    values: TICKET_PROVIDERS,
    validator: zTicketProvider,
    expected: ["fourvenues", "dice", "xceed", "entradium", "taquilla"],
  },
  { name: "RAMA_IDS", values: RAMA_IDS, validator: zRamaId, expected: ["B/00", "B/01", "B/02", "B/03"] },
  { name: "MEDIA_KINDS", values: MEDIA_KINDS, validator: zMediaKind, expected: ["foto", "cartel", "imagen"] },
  {
    name: "MENUS",
    values: MENUS,
    validator: zMenu,
    expected: ["header", "footer-noches", "footer-club", "footer-legal", "links"],
  },
  { name: "FAQ_GROUPS", values: FAQ_GROUPS, validator: zFaqGroup, expected: ["entradas", "propon"] },
  {
    name: "PAGE_KEYS",
    values: PAGE_KEYS,
    validator: zPageKey,
    expected: ["home", "agenda", "galeria", "club", "contacto", "entradas", "propon", "links", "not-found", "global"],
  },
  {
    name: "WEEKDAYS",
    values: WEEKDAYS,
    validator: zWeekday,
    expected: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  },
  {
    name: "SOCIAL_NETWORKS",
    values: SOCIAL_NETWORKS,
    validator: zSocialNetwork,
    expected: ["instagram", "tiktok", "soundcloud", "spotify", "youtube", "ra"],
  },
  { name: "SUBSCRIBER_STATUSES", values: SUBSCRIBER_STATUSES, validator: zSubscriberStatus, expected: ["activo", "baja"] },
  {
    name: "MESSAGE_STATUSES",
    values: MESSAGE_STATUSES,
    validator: zMessageStatus,
    expected: ["nuevo", "leido", "respondido", "archivado", "spam"],
  },
  {
    name: "BOOKING_STATUSES",
    values: BOOKING_STATUSES,
    validator: zBookingStatus,
    expected: ["nueva", "en-curso", "aceptada", "descartada", "spam"],
  },
  { name: "ROLES", values: ROLES, validator: zRole, expected: ["admin", "editor"] },
];

describe("listas fijas (plan §5.2)", () => {
  test("cada lista tiene exactamente sus valores, en su orden", () => {
    for (const { name, values, expected } of LISTS) assert.deepEqual([...values], expected, name);
  });

  test("cada validador acepta sus valores y rechaza otro, con un mensaje que dice cuáles valen", () => {
    for (const { name, values, validator } of LISTS) {
      for (const value of values) assert.equal(validator.parse(value), value, `${name}: ${value}`);
      const first = values[0] ?? "";
      for (const other of ["otro", "", ` ${first}`, `${first}x`, 1, null]) {
        assert.equal(validator.safeParse(other).success, false, `${name} acepta ${String(other)}`);
      }
      const result = validator.safeParse("otro");
      const message = result.success ? "" : (result.error.issues[0]?.message ?? "");
      assert.equal(message, `Tiene que ser uno de estos valores: ${values.join(", ")}.`, name);
    }
    assert.equal(zEventKind.safeParse("CLUB").success, false, "distingue mayúsculas");
    assert.equal(zWeekday.safeParse("monday").success, false, "distingue mayúsculas");
  });

  test("RAMAS da el nombre de cada rama, en el orden de RAMA_IDS", () => {
    assert.deepEqual(RAMAS, [
      { id: "B/00", name: "Mix" },
      { id: "B/01", name: "Techno" },
      { id: "B/02", name: "Urbano" },
      { id: "B/03", name: "DnB · Afro" },
    ]);
    assert.deepEqual(
      RAMAS.map((rama) => rama.id),
      [...RAMA_IDS],
    );
  });

  test("los slugs reservados, los marcadores de los legales con su campo de SiteSettings y el de créditos", () => {
    assert.deepEqual([...RESERVED_EVENT_SLUGS], ["months", "slugs"]);
    assert.deepEqual(SITE_MARKERS, {
      "site.name": "name",
      "site.legalName": "legalName",
      "site.taxId": "taxId",
      "site.url": "url",
      "site.email": "email",
      "site.phone": "phone",
      "site.street": "street",
      "site.postalCode": "postalCode",
      "site.city": "city",
      "site.region": "region",
      "site.minAge": "minAge",
    });
    assert.equal(MEDIA_CREDITS_MARKER, "media.credits");
  });

  test("DOMAIN_LISTS tiene las catorce listas, con sus claves en camelCase y sus valores", () => {
    assert.deepEqual(Object.keys(DOMAIN_LISTS), [
      "eventKinds",
      "eventStatuses",
      "ticketProviders",
      "ramas",
      "mediaKinds",
      "menus",
      "faqGroups",
      "pageKeys",
      "weekdays",
      "socialNetworks",
      "subscriberStatuses",
      "messageStatuses",
      "bookingStatuses",
      "roles",
    ]);
    assert.deepEqual(DOMAIN_LISTS.eventKinds, [...EVENT_KINDS]);
    assert.deepEqual(DOMAIN_LISTS.ramas, RAMAS);
    assert.deepEqual(DOMAIN_LISTS.pageKeys, [...PAGE_KEYS]);
    assert.deepEqual(DOMAIN_LISTS.roles, [...ROLES]);
    assert.deepEqual(JSON.parse(JSON.stringify(DOMAIN_LISTS)), DOMAIN_LISTS, "se puede devolver por la API tal cual");
  });

  test("tocar DOMAIN_LISTS no cambia las listas de verdad", () => {
    const copy = DOMAIN_LISTS.eventKinds;
    assert.notEqual(copy, EVENT_KINDS);
    assert.ok(Object.isFrozen(RAMAS));
    assert.throws(() => {
      (RAMAS as { id: string; name: string }[]).push({ id: "B/04", name: "Nueva" });
    }, TypeError);
  });
});
