# Ficha 4 (acceso): correcciones de la revisión

Los cinco módulos están entregados e integrados (674 pruebas). Esta ronda aplica en el acceso lo que ha encontrado
la revisión de corrección. **Otros cuatro agentes trabajan a la vez**, cada uno en su módulo: mismas reglas de
siempre (skill `barullo-backend-encargo`; Node 26 antepuesto al `PATH` y `TEST_CONCURRENCY=2`; sin git; tu código
carga siempre).

**Te pertenece en esta ronda:** `src/auth/` y `test/auth/`. Nada más.

## 1. El bloqueo por correo dejaba fuera al usuario de verdad

Hoy los fallos de inicio de sesión se cuentan por correo: con 8 fallos en 15 minutos, **ese correo** queda
bloqueado, venga de donde venga. Quien conozca el correo de un administrador puede dejarlo sin entrar de forma
permanente mandando 8 contraseñas falsas cada cuarto de hora.

Los fallos pasan a contarse **por correo y por IP** (clave: el correo normalizado y `request.ip`):

- 8 fallos en 15 minutos desde una IP para un correo bloquean a **esa IP** para ese correo: 429 sin comprobar la
  contraseña, hasta que pase la ventana. Un acierto pone a cero el contador de esa pareja.
- El mismo correo desde otra IP no está bloqueado: con la contraseña buena, entra.
- El límite de la ruta por IP (10 por minuto) no cambia.
- Ya no hay ningún bloqueo de la cuenta entera.

Actualiza la `description` de la ruta, el comentario de `attempts.ts` y las pruebas de `login.test.ts` (en
`inject`, la IP se fija con `remoteAddress`): tras 8 fallos desde una IP, esa IP recibe 429 aun con la contraseña
buena, y desde otra IP la contraseña buena entra; pasada la ventana, la primera IP vuelve a poder.

## 2. `truncateText`

`src/auth/sessions.data.ts` tiene una función privada que recorta el agente de usuario. Ahora existe en lo común:
`truncateText(value, max?)` en `src/lib/text.ts` (recorta a 191 sin partir un carácter; vacío o ausente, `null`).
Úsala y borra la copia.

## Criterios de aceptación

1. `npm run typecheck` sin errores en tus ficheros.
2. `npm test -- test/auth test/arch` sin fallos.
3. No has tocado nada fuera de `src/auth/` y `test/auth/`.

## Informe

Breve, con el formato de la skill: qué cambiaste en cada punto y el resumen de las pruebas.
