// Comprueba el campo «Dónde» de una noche nueva: «Crear una sala nueva» la crea sin salir del formulario y la deja
// elegida, y elegir una sala rellena el texto de la web. Crea dos salas de prueba: solo contra una base de usar y tirar.
//
//   node tools/panel/comprobar-donde.mjs <carpeta de salida> [mobile|desktop]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BASE, credentials, goTo, open } from "./comun.mjs";

const [outDir, mode = "mobile"] = process.argv.slice(2);
if (outDir === undefined) {
  console.error("Uso: node tools/panel/comprobar-donde.mjs <carpeta de salida> [mobile|desktop]");
  process.exit(1);
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const { page, problems, tap, close } = await open(mode);
  const { user, password } = credentials();
  await page.goto(`${BASE}/admin/`);
  await page.fill("#login-user", user);
  await page.fill("#login-password", password);
  await tap("button[type=submit]");
  await page.waitForSelector(".shell");

  await goTo(page, "noches/nueva");
  const where = page.getByLabel("Dónde", { exact: true });
  const room = page.getByLabel("Cómo se lee en la web", { exact: true });
  await where.waitFor();

  // Crear una sala sin salir del formulario: queda elegida y su nombre pasa al texto de la web.
  const create = async (name, city) => {
    await tap('text="Crear una sala nueva"');
    await page.waitForSelector(".modal");
    await page.getByLabel("Nombre de la sala").fill(name);
    await page.getByLabel("Ciudad").fill(city);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(outDir, `donde-sala-nueva-${mode}.png`) });
    await tap('.modal >> text="Crear sala"');
    await page.waitForSelector(".modal", { state: "detached" });
  };
  const stamp = Date.now() % 100000;
  const first = `Sala de prueba ${stamp}`;
  await create(first, "Vigo");
  assert.equal(await where.locator("option:checked").textContent(), `${first} · Vigo`, "la sala nueva queda elegida");
  assert.equal(await room.inputValue(), `${first} · Vigo`, "y su nombre pasa al texto de la web");

  // Elegir otra sala cambia el texto; si se ha retocado a mano, se respeta.
  const second = `Otra sala ${stamp}`;
  await create(second, "");
  assert.equal(await room.inputValue(), second);
  await where.selectOption({ label: `${first} · Vigo` });
  assert.equal(await room.inputValue(), `${first} · Vigo`, "al elegir otra sala se actualiza el texto");
  await room.fill("Texto a mano");
  await where.selectOption({ label: second });
  assert.equal(await room.inputValue(), "Texto a mano", "lo escrito a mano no se pisa");
  await page.screenshot({ path: path.join(outDir, `donde-${mode}.png`), fullPage: true });

  await close();
  assert.deepEqual(problems, [], "sin errores en la consola");
  console.log("Bien.");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
