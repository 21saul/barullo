// El orden por nombre de artistas y salas: el alfabético del castellano. Se hace aquí y no en la base para que sea el
// mismo en SQLite y en MySQL (SQLite compara bytes: «Ángel» y «alba» irían después de «Zeta»; MySQL no).

const NAME_COLLATOR = new Intl.Collator("es", { sensitivity: "base", numeric: true });

/**
 * Por nombre sin distinguir mayúsculas ni acentos y con los números por su valor («Óscar 2» antes que «Óscar 10»).
 * Dos nombres iguales con ese criterio van por `id`.
 */
export function byName(a: { name: string; id: number }, b: { name: string; id: number }): number {
  return NAME_COLLATOR.compare(a.name, b.name) || a.id - b.id;
}
