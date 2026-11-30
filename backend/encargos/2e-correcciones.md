# Ficha 2E, segunda ronda: un ajuste de la puerta

La coordinadora ha recibido tu entrega y la acepta, con tus decisiones propias incluidas (la regla de `ogTitle`
aplicada a todas las páginas, lo que entra en `secciones`, el CIF de privacidad con marcador, el usuario
«Administración», las comprobaciones de más). Queda un ajuste, que es justo la decisión que tú mismo señalaste como
la más discutible. El texto de ayuda de `scripts/db-reset.ts` lo cambia la coordinadora.

## 1. `heroAlt` de las páginas cuyo héroe es un render

Guardaste en `heroAlt` de `agenda`, `galeria`, `club` y `contacto` el texto alternativo del render de
`src/content/heroes.ts`. Los renders 3D se quedan en el código de la web (plan §1): su texto alternativo lo escribe
el script que genera la imagen, junto a ella. Si se copia a la base, el día que se regenere el render la base
tendrá un texto que describe una imagen que ya no está.

- En `pages.json`, `heroAlt` pasa a `null` en `agenda`, `galeria`, `club` y `contacto`: «campo vacío» significa que
  la web usa el suyo, que es el del render.
- `propon` y `entradas` se quedan como están (su literal de la página).
- Quita `src/content/heroes.ts` de los orígenes de esas cuatro páginas en el comprobador si ya no hace falta, y
  ajusta las pruebas y los recuentos que cambien (textos comprobados, literales).

## Criterios de aceptación

1. `npm run verify:content` sale con 0.
2. `npm run typecheck` sin errores en tus ficheros.
3. `npm test -- test/seed test/arch` sin fallos.
4. No has tocado nada fuera de `seed/` y `test/seed/`.

## Informe

Breve, con el formato de la skill: qué cambiaste, los recuentos nuevos del comprobador y el resumen de las pruebas.
