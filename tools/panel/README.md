# Herramientas del panel

Para comprobar el panel de administración (`docs/panel.md`) en un navegador de verdad: el Chrome del sistema, por
Playwright, en un móvil simulado (390 × 844, con toque) y en escritorio (1440 × 900).

Hace falta el backend en marcha con la **base de pruebas** (`DATA_DIR=./data-pruebas` en `backend/.env`; ver
`backend/README.md`, «Los datos»). Se lanzan con el Node del sistema desde la raíz del repo.

| Script | Qué hace |
| --- | --- |
| `capturas.mjs <salida> [rutas…]` | Entra y captura cada pantalla en móvil y en escritorio. Avisa de errores de consola, respuestas 4xx/5xx, pantallas que no terminan de cargar y desbordes a lo ancho. Sin rutas, todas. Sale con 1 si hay algún problema. |
| `recorrido-noche.mjs <salida> [mobile\|desktop]` | Hace lo que haría una persona con una noche, de principio a fin (crear, cartel, publicar, editar, fotos, ordenar, portada, borrar), comprueba por la API que cada cosa se guardó y deja la base como estaba. |

```bash
node tools/panel/capturas.mjs /tmp/panel inicio noches web/club
node tools/panel/recorrido-noche.mjs /tmp/recorrido mobile
```

- **Rutas sin «#/»**: `noches/12`, no `#/noches/12` (Git Bash convierte lo que empieza por `/`). `inicio` es la portada.
- **Credenciales**: se leen de `PANEL_USER` y `PANEL_PASSWORD` o, si no están, del primer usuario de `backend/.env`
  (`ADMIN_USERNAME` y `ADMIN_PASSWORD`). No se escriben en ningún script.
- **Otra dirección**: `BASE=http://192.168.1.20:4000 node tools/panel/capturas.mjs …`
- `ONLY=mobile` o `ONLY=desktop` para un solo tamaño; `FULL=1` para capturar la página entera.
- Las capturas van a la carpeta que se indique, fuera del repo.
