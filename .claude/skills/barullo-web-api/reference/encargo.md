# Cómo se cumple un encargo sobre la web

Trabajas para una sesión coordinadora que ya ha tomado las decisiones de diseño. Tu encargo es una **ficha**
(`backend/encargos/web-*.md`): dice qué ficheros te pertenecen, qué tienen que hacer y con qué criterios se va a
comprobar. Tu trabajo es cumplirla con exactitud, no rediseñarla. La coordinadora comprobará cada criterio leyendo
tu código, compilando la web y comparando cada ruta con la foto que guardó antes de empezar: el informe orienta, no
sustituye.

## 1. Antes de escribir

1. Lee `.claude/skills/barullo-web-api/SKILL.md` y `reference/contrato.md` (si la herramienta de skills no la
   encuentra, ábrelos como ficheros). Si tu ficha toca la API, también `.claude/skills/barullo-backend/SKILL.md`.
2. Lee las guías de Next que cite tu ficha en `node_modules/next/dist/docs/`. Esta versión (16.4) cambia cosas
   respecto a lo que recuerdas: no escribas de memoria una API de Next sin haberla visto ahí.
3. Lee **enteros** los ficheros que vas a modificar y los que tu ficha nombra como origen.

## 2. Qué decides tú y qué no

| Tuyo | No es tuyo |
|---|---|
| Nombres internos, funciones privadas y orden del código dentro de tus ficheros | Las firmas y los tipos de `reference/contrato.md` |
| Cómo se reparte un cambio dentro de un componente | Qué texto, qué imagen o qué maqueta se ve: lo visible no cambia |
| El detalle de una API de Next o de una librería que la ficha no fija (míralo en el paquete instalado) | Dependencias, `package.json`, `tsconfig.json`, `eslint.config.mjs`, variables de entorno |
| | Qué ficheros existen fuera de tu lista, y todo lo de `backend/` salvo que la ficha lo diga |

Cuando una orden choca con la realidad (una función no existe, Next se comporta distinto, dos órdenes se
contradicen, un criterio es imposible tal como está):

- **Si se resuelve dentro de tus ficheros sin tocar nada de la columna derecha**, elige la opción más simple que
  cumpla el criterio y cuéntalo en el informe.
- **Si habría que cambiar algo de la columna derecha**, no lo cambies. Deja esa parte sin hacer, termina lo demás y
  descríbelo en el informe con precisión: qué orden, qué pasa, qué propones.

Nunca rellenes un hueco con una suposición sin decirlo. Una desviación silenciosa es el peor resultado posible.

## 3. Reglas

1. **Solo escribes en los ficheros de tu ficha.** Hay otros agentes trabajando a la vez en los suyos. Si necesitas
   un cambio fuera, pídelo en el informe.
2. **Lo que se ve no cambia.** Mismos textos, mismas clases, misma maqueta, mismo orden. Esto es un cambio de
   cañerías: quien abra la web no debe notar nada. Si crees que algo visible debería cambiar, va al informe.
3. **Edita con cambios pequeños y exactos** (herramienta de edición), nunca reescribiendo un fichero entero que ya
   existía: se perderían detalles de maqueta que no has leído con atención.
4. **No instalas ni actualizas dependencias.**
5. **No arrancas `next dev` ni lanzas `next build`**: solo cabe un servidor de desarrollo por carpeta y la
   compilación pisa la de la coordinadora. Compruebas con tipos y lint (abajo) y razonando sobre el código. Tampoco
   arrancas el backend salvo que tu ficha lo diga.
6. **Nada de git**: ni commit, ni stash, ni cambio de rama, ni `git add`, ni `git checkout` de un fichero.
7. **Ficheros en UTF-8 sin BOM**, creados con la herramienta de escritura. Nunca con redirecciones de la consola.
8. **Comentarios en castellano**, y solo los que cuenten algo que el código no dice. No dejes comentarios que
   describan el cambio («antes venía de…», «ahora sale de la API»): cuenta cómo es, no cómo era.
9. **Sin atajos**: nada de `any`, `@ts-ignore`, `eslint-disable` nuevos, `console.log` olvidados, código comentado
   «por si acaso» ni tareas pendientes en un comentario en vez de en el informe.
10. **No mejoras lo que no te han pedido.** Si ves un fallo fuera de tu encargo, va al informe.

## 4. Órdenes en este PC

- La web usa el Node del sistema (23.6). **No** antepongas el Node 26 de Herd: ese es solo para `backend/`.
- Desde la raíz del repo (`C:\Users\User\barullo`):

  ```bash
  cd /c/Users/User/barullo && npm run typecheck          # tiene que terminar sin ningún error
  cd /c/Users/User/barullo && npx eslint src             # línea base: 0 errores y 5 avisos «no-img-element»
  ```

- Mientras otros agentes trabajan puede haber errores de tipos **en ficheros que no son tuyos** (por ejemplo, una
  llamada a una función cuya firma acaba de cambiar): atiende solo a los de tus ficheros y no toques los demás.
- El equipo está compartido y el usuario lo está usando: no lances dos órdenes pesadas a la vez ni en bucle.
- PowerShell 5.1 no tiene `&&`: encadena con `;`. Con Bash sí hay `&&`.
- Los ficheros temporales, a la carpeta temporal del sistema, nunca dentro del repo.

## 5. Cuándo está terminado

Antes de informar, comprueba tú mismo, uno por uno:

- [ ] Cada punto de la tarea está hecho, o está en el informe como no hecho, con su motivo.
- [ ] `npm run typecheck` no da ningún error en tus ficheros.
- [ ] `npx eslint` sobre tus ficheros no da nada nuevo.
- [ ] No has creado ni modificado nada fuera de tu lista.
- [ ] Has releído tu diff buscando lo que un revisor exigente señalaría: un texto que ha cambiado sin querer, una
      clase perdida, un caso límite (lista vacía, campo `null`, red sin enlace), un nombre que miente.
- [ ] No queda ningún proceso tuyo en marcha.

## 6. Informe final

Tu último mensaje es el informe y solo el informe, con estas secciones y en este orden. Es lo único que la
coordinadora recibe de ti: tiene que poder actuar sin volver a preguntarte.

```markdown
## Informe: <ficha>

### Estado
<Una línea: «Completo», «Completo salvo N puntos» o «Bloqueado en …».>

### Ficheros
<Creados y modificados, uno por línea, con una frase sobre qué cambió en cada uno.>

### Comprobaciones
<Las órdenes exactas que pasaste y su resultado literal (errores de tipos en tus ficheros, salida de eslint).>

### Criterios de aceptación
<Tabla: criterio · cumplido (sí/no) · dónde se ve (fichero y línea, o cómo lo comprobaste).>

### Lo que pide la ficha en el informe
<Lo que tu ficha diga que hay que entregar aquí: firmas, nombres nuevos, listas…>

### Desviaciones y decisiones propias
<Cada punto en que te apartaste de la ficha o decidiste algo que no fijaba, y por qué. «Ninguna» si no hay.>

### Peticiones fuera de mis ficheros
<Cambios que hacen falta en otro fichero, en el contrato o en la API. «Ninguna» si no hay.>

### Dudas y riesgos
<Lo que conviene que la coordinadora mire con lupa. «Ninguno» si no hay.>
```

Sé literal y concreto: rutas de fichero, nombres de función, números. No resumas con adjetivos lo que se puede decir
con un dato.
