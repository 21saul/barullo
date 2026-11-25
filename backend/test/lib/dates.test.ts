import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, test } from "node:test";
import { BACKEND_ROOT } from "../../src/paths.ts";
import { DATE_CHECKS } from "./dates-checks.ts";

const CHECKS_SCRIPT = path.join(BACKEND_ROOT, "test", "lib", "dates-checks.ts");

/** Desfase de enero y de julio que da `Date` en cada zona del proceso: así se ve que la zona cambió de verdad. */
const PROCESS_ZONES = [
  { tz: "UTC", januaryOffset: 0, julyOffset: 0 },
  { tz: "America/New_York", januaryOffset: 300, julyOffset: 240 },
];

describe("fechas con la zona del sitio (Europe/Madrid), en el proceso de la prueba", () => {
  for (const check of DATE_CHECKS) {
    test(check.name, () => {
      check.run();
    });
  }
});

describe("fechas: el resultado no depende de la zona del proceso", () => {
  for (const zone of PROCESS_ZONES) {
    test(`con TZ=${zone.tz}, un proceso hijo pasa las ${DATE_CHECKS.length} comprobaciones de arriba`, () => {
      const result = spawnSync(process.execPath, ["--import", "tsx", CHECKS_SCRIPT], {
        cwd: BACKEND_ROOT,
        env: { ...process.env, TZ: zone.tz },
        encoding: "utf8",
        windowsHide: true,
      });
      assert.equal(result.status, 0, `el proceso hijo falló:\n${result.stdout}\n${result.stderr}`);
      const line = result.stdout.trim().split(/\r?\n/).at(-1) ?? "";
      const report = JSON.parse(line) as { tz: string; januaryOffset: number; julyOffset: number; passed: number };
      assert.equal(report.tz, zone.tz);
      assert.equal(report.januaryOffset, zone.januaryOffset, "la zona del proceso hijo no es la pedida");
      assert.equal(report.julyOffset, zone.julyOffset, "la zona del proceso hijo no es la pedida");
      assert.equal(report.passed, DATE_CHECKS.length);
    });
  }
});
