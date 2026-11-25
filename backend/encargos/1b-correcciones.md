# Ficha 1b, segunda ronda: una corrección de la puerta

La coordinadora ha leído tu código y ha pasado la batería. La entrega se acepta. Queda una orden, que sale de tu
propia duda 2, y las respuestas a tus peticiones.

## 0. Tus peticiones y dudas

| Lo que planteaste | Decisión |
|---|---|
| `test/core/headers.test.ts:44` fallará cuando exista `GET /admin/events` | Lo cambia la coordinadora (URL que ningún módulo tendrá) |
| `README.md`, `.env.example` (`USER_PASSWORD`) y las referencias de la skill | Los actualiza la coordinadora |
| Una ruta de administración que no existe da 404 sin sesión | Aceptado: las rutas no son secretas (están en la documentación) |
| `validateBlocks` rechaza campos que no son de bloque; `BLOCK_REGISTRY` con arrays `readonly` | Aceptado. Se le dirá al agente del sitio |
| Primer inicio de sesión con correo inexistente más lento; huella con parámetros máximos | Aceptado |

No toques nada de eso.

## 1. `POST /auth/password` sin límite de intentos

Con un token robado se podría probar la contraseña actual sin freno. Ciérralo:

- Un segundo limitador, creado en `src/auth/index.ts` igual que el del inicio de sesión y pasado a `authRoutes`
  como `passwordLimiter`: **5 fallos en 15 minutos** por usuario (clave: el `id` del usuario como texto).
- En la ruta: si el usuario está bloqueado, 429 `rate_limited` **sin comprobar la contraseña**. Una
  `currentPassword` incorrecta cuenta como fallo. Un cambio correcto pone el contador a cero.
- Además, `config: { rateLimit: { max: 10, timeWindow: "1 minute" } }` en la ruta, como en el inicio de sesión.
- Añade el 429 a sus respuestas declaradas y una frase a su `description` con los dos límites.

Pruebas en `test/auth/password-change.test.ts`:

- A los 5 fallos, el siguiente intento da 429 **aunque lleve la contraseña actual correcta**, y la contraseña no
  cambia. Pasada la ventana (`setNow`), el cambio funciona.
- Un cambio correcto pone el contador a cero (4 fallos, un acierto, y otros 4 fallos siguen dando 400, no 429).
- El bloqueo es por usuario: otro usuario cambia la suya sin problema mientras el primero está bloqueado.

## Criterios de aceptación

1. `npm run typecheck` sin errores.
2. `npm test -- test/auth test/arch` sin fallos, dos veces seguidas.
3. No has tocado nada fuera de `src/auth/` y `test/auth/`.

## Informe

Breve, con el formato de la skill: qué cambiaste, el resumen de las pruebas y la firma de `authRoutes` si cambia.
