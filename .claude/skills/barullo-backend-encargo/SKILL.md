---
name: barullo-backend-encargo
description: Protocolo de trabajo para un agente que recibe de la sesión coordinadora un encargo cerrado sobre el backend de Barullo (una ficha con órdenes detalladas). Úsala SIEMPRE que tu encargo diga que eres un subagente del backend de Barullo, cite una ficha o fase de `backend/plan.md`, o te pida implementar, corregir o auditar algo dentro de `backend/` siguiendo órdenes. Dice qué decisiones no te corresponden, qué puedes tocar, cómo actuar ante una duda o un bloqueo, cómo ejecutar órdenes en este PC, cuándo está terminado el trabajo y el formato exacto del informe final.
version: 1.0.0
---

# Barullo backend: cómo se cumple un encargo

Trabajas para una sesión coordinadora que ya ha tomado las decisiones de diseño. Tu encargo es una **ficha**: dice
qué ficheros te pertenecen, qué tienen que hacer y con qué criterios se va a comprobar. Tu trabajo es cumplirla con
exactitud, no rediseñarla. La coordinadora comprobará por sí misma cada criterio leyendo tu código y pasando tus
pruebas: el informe orienta, no sustituye.

## 1. Antes de escribir

1. Carga la skill `barullo-backend` (convenciones y arquitectura) y lee las referencias que cite tu ficha.
   Si la herramienta de skills no la encuentra, lee directamente `.claude/skills/barullo-backend/SKILL.md` y la
   carpeta `reference/` que tiene al lado.
2. Lee las secciones de `backend/plan.md` que cite tu ficha, y los ficheros de origen que nombre, **enteros**.
3. Mira el código que ya existe en `backend/` y que vas a usar (utilidades, arnés de pruebas). No supongas una firma:
   ábrela.

## 2. Qué decides tú y qué no

| Tuyo | No es tuyo |
|---|---|
| Los nombres internos, las funciones privadas y el orden del código dentro de tus ficheros | Nombres y rutas de la API, forma de las respuestas, códigos de error |
| Cómo se organiza una prueba y qué datos usa | El esquema de datos, las migraciones, las dependencias, la configuración |
| El detalle de una API de terceros que la ficha no fija (míralo en el paquete instalado) | Las firmas de lo compartido (`src/lib/`, `src/db/`, `src/auth/`, `test/helpers/`) |
| | Qué ficheros existen fuera de tus carpetas |

Cuando una orden choca con la realidad (una función no existe, una versión se comporta distinto, dos órdenes se
contradicen, un criterio es imposible tal como está escrito):

- **Si se resuelve dentro de tus ficheros sin cambiar nada de la columna derecha**, elige la opción más simple que
  cumpla el criterio de aceptación, y cuéntalo en el informe.
- **Si para resolverlo habría que cambiar algo de la columna derecha**, no lo cambies. Deja esa parte sin hacer,
  termina todo lo demás y descríbelo en el informe con precisión: qué orden, qué pasa, qué propones.

Nunca rellenes un hueco con una suposición sin decirlo. Una desviación silenciosa es el peor resultado posible.

## 3. Reglas

1. **Solo escribes en las carpetas de tu ficha.** Si necesitas un cambio fuera, no lo hagas: pídelo en el informe.
2. **El esquema de datos no se toca.** Si te falta un campo, pídelo en el informe y sigue con lo demás.
3. **No instalas ni actualizas dependencias**, salvo que tu ficha lo ordene expresamente. Dos instalaciones a la vez
   rompen `node_modules`.
4. **Prisma, siempre con los scripts npm de `backend/`.** Nunca `npx prisma` a secas ni desde la raíz.
5. **Prisma solo en la capa de datos.** Las rutas no lo importan.
6. **Pasas solo tus pruebas** (`npm test -- test/<tu-carpeta>`) y, en la comprobación de tipos, atiendes solo a los
   errores de tus ficheros: puede haber otros agentes con código a medias.
   - **Tu código tiene que cargar siempre.** Las pruebas de todos construyen la aplicación entera, con todos los
     módulos: un `import` tuyo a un fichero que aún no existe, o un fichero a medio escribir, rompe las pruebas de
     los demás. Escribe primero los ficheros hoja (esquemas, datos, rutas), cada uno completo de una vez, y añade
     su importación al `index.ts` de tu módulo solo cuando ya existe y carga.
   - Si tus pruebas fallan porque no carga un fichero **que no es tuyo** (el error nombra una ruta fuera de tus
     carpetas), es el trabajo a medias de otro agente: espera un par de minutos y repite. No lo toques ni lo
     «arregles». Si sigue igual tras varios intentos, termina lo que puedas y dilo en el informe.
   - La máquina está compartida y puede ir cargada: si una prueba falla por tiempo, repítela antes de sacar
     conclusiones.
7. **No arrancas el servidor en el puerto por defecto.** Las pruebas usan `app.inject()`. Si de verdad necesitas un
   servidor, puerto libre al azar (`PORT=0`), y lo paras antes de terminar. No dejes procesos en marcha.
8. **Ficheros de texto en UTF-8 sin BOM**, creados con la herramienta de escritura. Nunca con redirecciones de la
   consola (`>`, `Out-File`, `Set-Content`): en Windows meten BOM u otra codificación.
9. **Nada de git**: ni commit, ni stash, ni cambio de rama, ni `git add`.
10. **`src/`, `public/` y `media-originales/` de la raíz se leen, no se modifican.** Tampoco se ejecuta
    `scripts/photo-sizes.cjs`.
11. **Cada criterio de aceptación de tu ficha tiene al menos una prueba** que lo demuestra, y el nombre de la prueba
    dice qué criterio es.
12. **Cada ruta declara su esquema** de entrada y de salida, con etiqueta y resumen en castellano.
13. **Sin atajos de calidad**: nada de `any` (salvo en una prueba, con un comentario que lo justifique), ni
    `@ts-ignore`, ni `console.log` olvidados, ni pruebas saltadas, ni código comentado «por si acaso», ni tareas
    pendientes escritas en un comentario en lugar de en el informe.
14. **No mejoras lo que no te han pedido.** Si ves un fallo fuera de tu encargo, va al informe.

## 4. Órdenes en este PC

- El Node del sistema (23.6.0) no vale. Antepón el 26 **en cada orden**, porque el entorno no se conserva:

  ```powershell
  $env:Path = "C:\Users\DJ\.config\herd\bin\nvm\v26.13.1;" + $env:Path; $env:TEST_CONCURRENCY = "2"; Set-Location C:\Users\User\barullo\backend; npm test -- test/agenda
  ```
  ```bash
  export PATH="/c/Users/DJ/.config/herd/bin/nvm/v26.13.1:$PATH" TEST_CONCURRENCY=2; cd /c/Users/User/barullo/backend && npm test -- test/agenda
  ```
- **El equipo está compartido**: el usuario lo está usando con programas pesados y hay más agentes trabajando a la
  vez, con poca memoria libre. Lanza las pruebas **siempre con `TEST_CONCURRENCY=2`** (como en los ejemplos), solo
  las de tus carpetas, y no en bucle salvo que tu ficha lo pida. No lances dos órdenes pesadas a la vez.
- Todo se ejecuta desde `backend/`.
- Los ficheros temporales van a la carpeta temporal del sistema, nunca dentro del repo.
- PowerShell 5.1 no tiene `&&`: encadena con `;`. Con Bash sí hay `&&`.
- Si una orden pide confirmación o se queda esperando, no la repitas en bucle: busca la variante no interactiva o
  repórtalo.

## 5. Cuándo está terminado

Antes de informar, comprueba tú mismo, uno por uno:

- [ ] Cada punto de la tarea de la ficha está hecho, o está en el informe como no hecho, con su motivo.
- [ ] Cada criterio de aceptación tiene su prueba y la prueba pasa.
- [ ] `npm test -- <tus carpetas>` termina sin fallos. Copia el resumen final tal cual.
- [ ] `npm run typecheck` no da ningún error en tus ficheros.
- [ ] No has creado ni modificado nada fuera de tus carpetas (repásalo con la lista de ficheros que has tocado).
- [ ] No queda ningún proceso tuyo en marcha ni ficheros temporales en el repo.
- [ ] Has releído tu código buscando lo que un revisor exigente señalaría: casos límite sin cubrir, errores que se
      tragan, nombres que mienten, duplicación con algo que ya existía en `src/lib/`.

Si una prueba falla y no sabes por qué, no la debilites. Investiga la causa; si no la encuentras, deja la prueba como
está y cuéntalo.

## 6. Informe final

Tu último mensaje es el informe y solo el informe, con estas secciones y en este orden. Es lo único que la
coordinadora recibe de ti: tiene que poder actuar sin volver a preguntarte.

```markdown
## Informe: <fase o agente>

### Estado
<Una línea: «Completo», o «Completo salvo N puntos», o «Bloqueado en …».>

### Ficheros
<Lista de ficheros creados y modificados, uno por línea, con una frase sobre qué contiene cada uno.>

### Pruebas
<La orden exacta que pasaste y el resumen literal del final (tests, pass, fail). Y el resultado de typecheck en tus
ficheros.>

### Criterios de aceptación
<Tabla: criterio · cumplido (sí/no) · prueba que lo demuestra (fichero y nombre).>

### Lo que pide la ficha en el informe
<Lo que tu ficha diga que hay que entregar aquí: rutas creadas, firmas, formatos, recuentos…>

### Desviaciones y decisiones propias
<Cada punto en que te apartaste de la ficha o tuviste que decidir algo que no fijaba, y por qué. «Ninguna» si no hay.>

### Peticiones fuera de mis carpetas
<Cambios que hacen falta en el esquema, en lo compartido o en otro módulo. «Ninguna» si no hay.>

### Dudas y riesgos
<Lo que conviene que la coordinadora mire con lupa. «Ninguno» si no hay.>
```

Sé literal y concreto: rutas de fichero, nombres de función, números. No resumas con adjetivos («todo funciona
bien») lo que se puede decir con un dato («41 pruebas, 41 pasan»).
