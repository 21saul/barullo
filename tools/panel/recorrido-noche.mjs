// Recorrido completo de una noche en el panel, como lo haría una persona: entrar (con un intento fallido), crear una
// noche con cartel y line-up, publicarla, editarla, salir con cambios sin guardar, subir fotos a su álbum, ordenarlas,
// elegir portada, publicar el álbum, describir y borrar fotos y, al final, borrar la noche. Comprueba por la API que
// cada cosa quedó guardada y deja la base como estaba.
//
//   node tools/panel/recorrido-noche.mjs <carpeta de salida> [mobile|desktop]
//
// Contra la base de pruebas (backend con DATA_DIR=./data-pruebas), nunca contra la de verdad.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BASE, REPO, api, credentials, goTo, open } from "./comun.mjs";

const [outDir, mode = "mobile"] = process.argv.slice(2);
if (outDir === undefined) {
  console.error("Uso: node tools/panel/recorrido-noche.mjs <carpeta de salida> [mobile|desktop]");
  process.exit(1);
}
const FOTOS = ["01.jpg", "02.jpg", "03.jpg"].map((name) => path.join(REPO, "public/media/fotos/2025-07-18", name));
const CARTEL = path.join(REPO, "public/media/demo/confeti-azul.jpg");

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  // El 401 del intento fallido y el 409 de borrar una imagen que sigue en uso son parte del recorrido.
  const { page, problems, tap, close } = await open(mode, { ignore: [/401 POST .*auth\/login/, /Failed to load resource/] });
  const tapText = (text, scope) => tap(scope === undefined ? `text="${text}"` : `${scope} >> text="${text}"`);
  let step = 0;
  const shot = async (name) => {
    step += 1;
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(outDir, `${String(step).padStart(2, "0")}-${name}-${mode}.png`) });
  };
  const choose = async (trigger, files) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), trigger()]);
    await chooser.setFiles(files);
  };

  // Entrar: primero mal, después bien
  const { user, password } = credentials();
  await page.goto(`${BASE}/admin/`);
  await page.fill("#login-user", user);
  await page.fill("#login-password", "esta-no-es-la-contraseña");
  await tap("button[type=submit]");
  await page.waitForSelector(".login .banner-error");
  assert.match(await page.textContent(".login .banner-error"), /Usuario o contraseña incorrectos/);
  await shot("entrada-fallida");
  await page.fill("#login-password", password);
  await tap("button[type=submit]");
  await page.waitForSelector(".shell");

  // Noche nueva
  await goTo(page, "noches/nueva");
  const title = `Prueba del panel ${Date.now() % 100000}`;
  await page.getByLabel("Nombre de la noche").fill(title);
  await tapText("Crear noche");
  await page.waitForSelector(".field.has-error");
  await shot("falta-el-dia");
  await page.getByLabel("Día", { exact: true }).fill("2026-12-31");
  await page.getByLabel("Abre", { exact: true }).fill("23:59");
  await page.getByLabel("Cierra", { exact: true }).fill("06:00");
  await page.getByLabel("Cómo se lee en la web", { exact: true }).fill("Kingston Club · Vigo");
  await page.getByLabel("Frase corta").fill("Fin de año en el sótano");
  await choose(() => tapText("Subir cartel"), CARTEL);
  await page.waitForSelector(".image-preview.has-image img");

  await tapText("Añadir artista");
  await page.locator(".le-row").nth(0).getByLabel("Nombre", { exact: true }).fill("Nëro");
  await tap(".le-row:nth-child(1) .switch");
  await tapText("Añadir artista");
  await page.locator(".le-row").nth(1).getByLabel("Nombre", { exact: true }).fill("Lúa Vidal");
  await page.locator(".le-row").nth(1).getByLabel("Detalle").fill("warm up");
  await tap(".le-row:nth-child(2) .le-move-up");
  assert.equal(await page.locator(".le-row").nth(0).getByLabel("Nombre", { exact: true }).inputValue(), "Lúa Vidal");
  await tap(".le-row:nth-child(1) .le-move-down");
  assert.equal(await page.locator(".le-row").nth(0).getByLabel("Nombre", { exact: true }).inputValue(), "Nëro");

  await page.getByLabel("Precio desde").fill("12.5");
  await page.getByLabel("Enlace para comprar").fill("https://entradas.example/prueba");
  await page.getByLabel("Texto de la noche").fill("Primer párrafo de la prueba.\n\nSegundo párrafo, con eñe y acentos: celebración.");
  const chips = page.locator(".chips-input");
  for (const genre of ["Techno", "Hard Groove"]) {
    await chips.fill(genre);
    await chips.press("Enter");
  }
  assert.equal(await page.locator(".chip").count(), 2);
  await shot("nueva-rellena");

  await tapText("Crear noche");
  await page.waitForFunction(() => /#\/noches\/\d+$/.test(location.hash));
  await page.waitForSelector(".banner-warn");
  const eventId = Number(/(\d+)$/.exec(await page.evaluate(() => location.hash))[1]);
  await shot("creada-como-borrador");

  const { get, del } = await api(page);
  let saved = await get(`/events/${eventId}`);
  assert.equal(saved.title, title);
  assert.equal(saved.startsAtLocal, "2026-12-31T23:59");
  assert.equal(saved.endsAtLocal, "2027-01-01T06:00", "cierra de madrugada: es el día siguiente");
  assert.equal(saved.room, "Kingston Club · Vigo");
  assert.equal(saved.priceFrom, 12.5);
  assert.deepEqual(saved.genres, ["Techno", "Hard Groove"]);
  assert.deepEqual(saved.description, ["Primer párrafo de la prueba.", "Segundo párrafo, con eñe y acentos: celebración."]);
  assert.deepEqual(
    saved.lineup.map((line) => [line.name, line.role, line.isHeadliner]),
    [["Nëro", null, true], ["Lúa Vidal", "warm up", false]],
  );
  assert.ok(saved.flyer !== null, "tiene cartel");
  assert.equal(saved.isPublished, false);
  const flyerId = saved.flyerId;

  // Publicar
  await tapText("Publicar");
  await page.waitForSelector(".banner-ok");
  assert.equal((await get(`/events/${eventId}`)).isPublished, true);
  await shot("publicada");

  // Editar y salir sin guardar: pregunta
  await page.getByLabel("Nombre de la noche").fill(`${title} (editada)`);
  await page.waitForSelector(".savebar.is-visible");
  await page.evaluate(() => {
    location.hash = "#/noches";
  });
  await page.waitForSelector(".modal");
  await shot("cambios-sin-guardar");
  await tapText("Seguir aquí");
  await page.waitForSelector(".modal", { state: "detached" });
  assert.match(await page.evaluate(() => location.hash), new RegExp(`#/noches/${eventId}$`));
  await tapText("Guardar cambios");
  await page.waitForSelector(".savebar:not(.is-visible)", { state: "attached" });
  assert.equal((await get(`/events/${eventId}`)).title, `${title} (editada)`);

  // Fotos
  await goTo(page, `noches/${eventId}/fotos`);
  await page.waitForSelector(".empty");
  await shot("album-vacio");
  await choose(() => tap(".page-actions .btn-primary"), FOTOS);
  await page.waitForFunction(() => document.querySelectorAll(".photo").length === 3, null, { timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector(".upload-list"), null, { timeout: 30000 });
  await page.waitForSelector(".banner-warn");
  await shot("album-con-fotos");
  const original = (await get(`/events/${eventId}`)).photos.map((photo) => photo.id);
  assert.equal(original.length, 3);
  const order = async () => (await get(`/events/${eventId}`)).photos.map((photo) => photo.id);
  const orderSaved = () =>
    page.waitForResponse((response) => response.url().endsWith("/photos") && response.request().method() === "PUT", { timeout: 15000 });

  await tap(".photo:nth-child(3)");
  await page.waitForSelector(".selection-bar");
  await shot("foto-elegida");
  await Promise.all([orderSaved(), tapText("Primera")]);
  assert.deepEqual(await order(), [original[2], original[0], original[1]], "la tercera pasa a primera");
  await Promise.all([orderSaved(), tapText("Después")]);
  assert.deepEqual(await order(), [original[0], original[2], original[1]]);

  await tapText("Portada", ".selection-bar");
  await page.waitForSelector('.toast >> text="Portada cambiada"', { timeout: 15000 });
  assert.equal((await get(`/events/${eventId}`)).coverId, original[2]);

  await tapText("Publicar el álbum");
  await page.waitForFunction(() => !document.body.textContent.includes("El álbum no se ve en la web"));
  assert.equal((await get(`/events/${eventId}`)).galleryPublished, true);
  await shot("album-publicado");

  await tap(".photo:nth-child(1)");
  await tapText("Texto", ".selection-bar");
  await page.waitForSelector(".modal input");
  await page.fill(".modal input", "Gente bailando en la pista");
  await tapText("Guardar", ".modal");
  await page.waitForSelector(".modal", { state: "detached" });
  assert.equal((await get(`/events/${eventId}`)).photos[0].alt, "Gente bailando en la pista");

  // Borrar dos fotos, una de ellas la portada: tiene que desaparecer también como portada
  await tap(".photo:nth-child(2)");
  await tapText("Borrar", ".selection-bar");
  await page.waitForSelector(".modal");
  await shot("confirmar-borrado");
  await tap(".modal .btn-danger");
  await page.waitForFunction(() => document.querySelectorAll(".photo").length === 1, null, { timeout: 20000 });
  saved = await get(`/events/${eventId}`);
  assert.equal(saved.photos.length, 1);
  assert.equal(saved.coverId, null, "la portada borrada deja de ser portada");

  // Borrar la noche
  await goTo(page, `noches/${eventId}`);
  await tapText("Borrar esta noche");
  await page.waitForSelector(".modal");
  await tap(".modal .btn-danger");
  await page.waitForFunction(() => location.hash === "#/noches");
  await shot("lista-tras-borrar");

  // Limpieza: lo que quede de la prueba (la foto que sobrevivió y el cartel)
  for (const mediaId of [...original, flyerId]) await del(`/media/${mediaId}`);

  await close();
  const unexpected = problems.filter((line) => !/404 DELETE/.test(line));
  console.log(unexpected.length === 0 ? `RECORRIDO ${mode}: BIEN` : `RECORRIDO ${mode}: CON AVISOS\n${unexpected.join("\n")}`);
  process.exit(unexpected.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error("FALLO DEL RECORRIDO:", error);
  process.exit(1);
});
