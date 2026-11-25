/** Un fallo de la siembra que se explica solo (datos que no valen, base con contenido…): su mensaje se enseña tal cual. */
export class SeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedError";
  }
}
