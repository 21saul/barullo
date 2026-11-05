/**
 * «Guardar en la galería»: las fotos ya llevan el logo de Barullo grabado en el
 * archivo (scripts/marca-agua.cjs, abajo a la derecha), así que se guarda la
 * foto tal cual, sin segunda firma. Se ofrece:
 *
 * - en el móvil, con la hoja de compartir del sistema (Web Share con
 *   archivos), donde está «Guardar imagen» / «Guardar en Fotos»;
 * - si el navegador no comparte archivos, como descarga normal.
 *
 * Sólo en cliente. Las fotos son del mismo origen.
 */
async function photoBlob(src: string) {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`No se pudo cargar ${src}`);
  return res.blob();
}

export async function savePhoto(src: string, name: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await photoBlob(src);
  const file = new File([blob], `${name}.jpg`, { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return "shared";
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}
