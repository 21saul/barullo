/** Utilidades de redes sociales. Puras: valen en servidor y en cliente. */

/**
 * El usuario de Instagram («@usuario») a partir de la dirección del perfil: el primer tramo de la ruta, sin `@`
 * delante, sin barra final, sin parámetros ni ancla. `null` si no hay dirección, no es una URL o no tiene usuario.
 */
export function instagramHandle(url: string | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const first = parsed.pathname.split("/").find((part) => part !== "");
  if (first === undefined) return null;
  let user: string;
  try {
    user = decodeURIComponent(first);
  } catch {
    user = first;
  }
  user = user.replace(/^@+/, "");
  return user === "" ? null : `@${user}`;
}
