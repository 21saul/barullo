// Las comprobaciones de src/lib/dates.ts, en un fichero aparte para pasarlas dos veces: en el proceso de la prueba
// (test/lib/dates.test.ts) y en procesos hijo con otra zona del proceso (TZ=UTC, TZ=America/New_York), lanzados así:
//   node --import tsx test/lib/dates-checks.ts
// Como proceso hijo, pasa todas y escribe una línea JSON con la zona que ve y cuántas pasó; si una falla, sale con 1.
import assert from "node:assert/strict";
import {
  isValidDay,
  isValidMonthKey,
  isValidTime,
  monthKeyOf,
  monthRange,
  parseDateTime,
  toLocalDateTime,
  toLocalDay,
  zDateTime,
  zDay,
  zMonthKey,
  zTime,
} from "../../src/lib/dates.ts";

const MADRID = "Europe/Madrid";

function iso(value: string, timeZone = MADRID): string {
  return parseDateTime(value, timeZone).toISOString();
}

export const DATE_CHECKS: { name: string; run: () => void }[] = [
  {
    name: "una fecha con zona se respeta (Z, +01:00, -05:00), sea cual sea la zona del sitio",
    run() {
      assert.equal(iso("2026-11-27T22:59:00Z"), "2026-11-27T22:59:00.000Z");
      assert.equal(iso("2026-11-27T23:59:00+01:00"), "2026-11-27T22:59:00.000Z");
      assert.equal(iso("2026-11-27T17:59:00-05:00"), "2026-11-27T22:59:00.000Z");
      assert.equal(iso("2026-11-27T22:59:00.123Z", "America/New_York"), "2026-11-27T22:59:00.123Z");
      assert.equal(iso("2026-11-27T22:59Z"), "2026-11-27T22:59:00.000Z");
    },
  },
  {
    name: "una fecha sin zona es hora de Madrid: 2025-11-07T23:59 es 22:59Z (invierno) y 2025-07-18T23:59 es 21:59Z (verano)",
    run() {
      assert.equal(iso("2025-11-07T23:59"), "2025-11-07T22:59:00.000Z");
      assert.equal(iso("2025-07-18T23:59"), "2025-07-18T21:59:00.000Z");
      assert.equal(iso("2025-07-18T23:59:30"), "2025-07-18T21:59:30.000Z");
      assert.equal(iso("2025-07-18T23:59:30.5"), "2025-07-18T21:59:30.500Z");
      assert.equal(iso("2025-07-18T23:59:30.250"), "2025-07-18T21:59:30.250Z");
      assert.equal(iso("2025-11-07T23:59", "America/New_York"), "2025-11-08T04:59:00.000Z");
    },
  },
  {
    name: "29 de marzo de 2026 en Madrid: las 02:30 no existen y se adelantan a las 03:30 de verano (01:30Z)",
    run() {
      assert.equal(iso("2026-03-29T02:30"), "2026-03-29T01:30:00.000Z");
      assert.equal(iso("2026-03-29T02:00"), "2026-03-29T01:00:00.000Z");
      assert.equal(iso("2026-03-29T01:59"), "2026-03-29T00:59:00.000Z");
      assert.equal(iso("2026-03-29T03:00"), "2026-03-29T01:00:00.000Z");
      assert.equal(toLocalDateTime(parseDateTime("2026-03-29T02:30", MADRID), MADRID), "2026-03-29T03:30");
    },
  },
  {
    name: "25 de octubre de 2026 en Madrid: las 02:30 se repiten y vale la primera, la de verano (00:30Z)",
    run() {
      assert.equal(iso("2026-10-25T02:30"), "2026-10-25T00:30:00.000Z");
      assert.equal(iso("2026-10-25T02:00"), "2026-10-25T00:00:00.000Z");
      assert.equal(iso("2026-10-25T01:59"), "2026-10-24T23:59:00.000Z");
      assert.equal(iso("2026-10-25T03:00"), "2026-10-25T02:00:00.000Z");
      // Las dos 02:30 (00:30Z y 01:30Z) se escriben igual en hora local.
      assert.equal(toLocalDateTime(new Date("2026-10-25T00:30:00Z"), MADRID), "2026-10-25T02:30");
      assert.equal(toLocalDateTime(new Date("2026-10-25T01:30:00Z"), MADRID), "2026-10-25T02:30");
    },
  },
  {
    name: "el instante vuelve a su hora local, día local y mes local de Madrid",
    run() {
      const night = new Date("2025-11-07T22:59:00.000Z");
      assert.equal(toLocalDateTime(night, MADRID), "2025-11-07T23:59");
      assert.equal(toLocalDay(night, MADRID), "2025-11-07");
      assert.equal(monthKeyOf(night, MADRID), "2025-11");
      assert.equal(toLocalDateTime(new Date("2025-07-18T21:59:00.000Z"), MADRID), "2025-07-18T23:59");
      assert.equal(toLocalDay(new Date("2026-03-29T22:30:00Z"), MADRID), "2026-03-30");
    },
  },
  {
    name: "monthKeyOf de 2026-10-31T23:30:00Z es 2026-11: en Madrid ya es día 1",
    run() {
      assert.equal(monthKeyOf(new Date("2026-10-31T23:30:00Z"), MADRID), "2026-11");
      assert.equal(toLocalDay(new Date("2026-10-31T23:30:00Z"), MADRID), "2026-11-01");
      assert.equal(monthKeyOf(new Date("2026-10-31T22:59:59Z"), MADRID), "2026-10");
      assert.equal(monthKeyOf(new Date("2026-10-31T23:30:00Z"), "UTC"), "2026-10");
    },
  },
  {
    name: "monthRange de 2026-03 y de 2026-10, con el cambio de hora dentro, da los instantes de medianoche local",
    run() {
      const march = monthRange("2026-03", MADRID);
      assert.equal(march.start.toISOString(), "2026-02-28T23:00:00.000Z");
      assert.equal(march.end.toISOString(), "2026-03-31T22:00:00.000Z");
      const october = monthRange("2026-10", MADRID);
      assert.equal(october.start.toISOString(), "2026-09-30T22:00:00.000Z");
      assert.equal(october.end.toISOString(), "2026-10-31T23:00:00.000Z");
      const december = monthRange("2026-12", MADRID);
      assert.equal(december.start.toISOString(), "2026-11-30T23:00:00.000Z");
      assert.equal(december.end.toISOString(), "2026-12-31T23:00:00.000Z");
      // Lo que cae en el mes según monthKeyOf cae dentro de [start, end).
      const lastMinute = new Date(october.end.getTime() - 60_000);
      assert.equal(monthKeyOf(lastMinute, MADRID), "2026-10");
      assert.equal(monthKeyOf(october.end, MADRID), "2026-11");
      assert.equal(monthKeyOf(october.start, MADRID), "2026-10");
    },
  },
  {
    name: "monthRange de una clave que no vale lanza RangeError",
    run() {
      for (const key of ["2026-13", "2026-00", "2026-1", "26-10", "2026-10-01", ""]) {
        assert.throws(() => monthRange(key, MADRID), RangeError, key);
      }
    },
  },
  {
    name: "parseDateTime lanza RangeError con un formato que no vale o una fecha que no existe",
    run() {
      for (const value of [
        "2026-02-30T22:00",
        "2026-02-29T22:00",
        "2026-13-01T22:00",
        "2026-11-27T24:00",
        "2026-11-27T23:60",
        "2026-11-27T23:59:60",
        "2026-11-27 23:59",
        "2026-11-27",
        "27/11/2026 23:59",
        "2026-11-27T23:59+0100",
        "2026-11-27T23:59:00+24:00",
        "mañana",
        "",
      ]) {
        assert.throws(() => parseDateTime(value, MADRID), RangeError, value);
      }
      assert.equal(iso("2028-02-29T22:00"), "2028-02-29T21:00:00.000Z");
      assert.throws(() => parseDateTime("2026-11-27T23:59", "Europa/Gotham"), RangeError);
    },
  },
  {
    name: "isValidDay, isValidTime e isValidMonthKey: 2026-02-30 no es un día; 24:00 no es una hora; 2026-13 no es un mes",
    run() {
      assert.equal(isValidDay("2026-02-30"), false);
      assert.equal(isValidDay("2026-02-28"), true);
      assert.equal(isValidDay("2024-02-29"), true);
      assert.equal(isValidDay("2100-02-29"), false);
      assert.equal(isValidDay("2026-2-28"), false);
      assert.equal(isValidTime("00:00"), true);
      assert.equal(isValidTime("23:59"), true);
      assert.equal(isValidTime("24:00"), false);
      assert.equal(isValidTime("9:30"), false);
      assert.equal(isValidMonthKey("2026-01"), true);
      assert.equal(isValidMonthKey("2026-13"), false);
    },
  },
  {
    name: "los validadores zod: zDateTime da un Date; zDay, zTime y zMonthKey rechazan con su mensaje",
    run() {
      const schema = zDateTime(MADRID);
      assert.equal(schema.parse(" 2025-11-07T23:59 ").toISOString(), "2025-11-07T22:59:00.000Z");
      const bad = schema.safeParse("2026-02-30T22:00");
      assert.deepEqual(bad.success ? [] : bad.error.issues.map((issue) => issue.message), [
        "No es una fecha y hora válida: AAAA-MM-DDTHH:MM, con zona (Z, +01:00) o sin ella.",
      ]);
      assert.equal(zDay().parse("2026-11-27"), "2026-11-27");
      const day = zDay("La fecha no es válida.").safeParse("2026-02-30");
      assert.deepEqual(day.success ? [] : day.error.issues.map((issue) => issue.message), ["La fecha no es válida."]);
      assert.equal(zTime().parse("23:59"), "23:59");
      assert.equal(zTime().safeParse("24:00").success, false);
      assert.equal(zMonthKey().parse("2026-11"), "2026-11");
      assert.equal(zMonthKey().safeParse("2026-13").success, false);
    },
  },
];

export function runDateChecks(): number {
  for (const check of DATE_CHECKS) check.run();
  return DATE_CHECKS.length;
}

// Como proceso hijo: todas las comprobaciones y una línea con lo que ve el proceso.
if (process.argv[1] !== undefined && import.meta.filename.toLowerCase() === process.argv[1].toLowerCase()) {
  const passed = runDateChecks();
  process.stdout.write(
    `${JSON.stringify({
      tz: process.env.TZ ?? null,
      resolvedTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      januaryOffset: new Date(2026, 0, 15).getTimezoneOffset(),
      julyOffset: new Date(2026, 6, 15).getTimezoneOffset(),
      passed,
    })}\n`,
  );
}
