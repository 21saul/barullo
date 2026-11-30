// Comprueba la versión de Node antes de arrancar o de pasar las pruebas. Sin dependencias, para que funcione
// con cualquier Node: Prisma 7 y los módulos nativos (better-sqlite3, sharp) piden ^22.12 o >=24.
const REQUIRED = "^22.12 || >=24";

const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
const supported = (major === 22 && minor >= 12) || major >= 24;

if (!supported) {
  process.stderr.write(
    [
      `Este proyecto necesita Node ${REQUIRED} y estás usando la ${process.versions.node}.`,
      "Cambia de versión antes de seguir: backend/README.md explica cómo.",
      "",
    ].join("\n"),
  );
  process.exit(1);
}
