import fs from "node:fs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import type { SqlDriverAdapterFactory } from "@prisma/client/runtime/client";
import { PrismaClient, type Prisma } from "../generated/prisma/client.ts";
import { sqliteFilePath } from "./database-url.ts";

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;
export type DbOrTx = Db | Tx;

/** Lo que espera una escritura a que otra suelte la base antes de fallar. */
const BUSY_TIMEOUT_MS = 5000;

type Connection = Awaited<ReturnType<PrismaBetterSqlite3["connect"]>>;
type ConnectionTransaction = Awaited<ReturnType<Connection["startTransaction"]>>;

/** Cola de turnos: cada llamada espera a que suelte el turno quien llegó antes y devuelve con qué soltar el suyo. */
function createTurnQueue(): () => Promise<() => void> {
  let previous: Promise<void> = Promise.resolve();
  return () => {
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const turn = previous.then(() => release);
    previous = released;
    return turn;
  };
}

/** La transacción del adaptador, que suelta el turno de la conexión al confirmarse o deshacerse. */
function holdTurnUntilEnd(transaction: ConnectionTransaction, releaseTurn: () => void): ConnectionTransaction {
  const end = async (finish: () => Promise<void>): Promise<void> => {
    try {
      await finish();
    } finally {
      releaseTurn();
    }
  };
  const held: ConnectionTransaction = {
    provider: transaction.provider,
    adapterName: transaction.adapterName,
    options: transaction.options,
    queryRaw: (query) => transaction.queryRaw(query),
    executeRaw: (query) => transaction.executeRaw(query),
    commit: () => end(() => transaction.commit()),
    rollback: () => end(() => transaction.rollback()),
  };
  if (transaction.createSavepoint) held.createSavepoint = transaction.createSavepoint.bind(transaction);
  if (transaction.rollbackToSavepoint) held.rollbackToSavepoint = transaction.rollbackToSavepoint.bind(transaction);
  if (transaction.releaseSavepoint) held.releaseSavepoint = transaction.releaseSavepoint.bind(transaction);
  return held;
}

/**
 * El adaptador abre una sola conexión y solo pone en fila las transacciones: una consulta suelta que llega con una
 * transacción abierta se ejecuta dentro de ella (ve lo que aún no se ha confirmado y, si la transacción se deshace,
 * se pierde con ella). Aquí todo pasa por la misma fila: mientras una transacción está abierta, nadie más usa la
 * conexión. Por eso, dentro de `$transaction`, todo tiene que ir por `tx`: una consulta por `db` esperaría a que
 * terminase la transacción que la está esperando, hasta que Prisma la corta a los 5 s («expired transaction»).
 */
function serializeConnection(connection: Connection): Connection {
  const nextTurn = createTurnQueue();
  const exclusive = async <T>(work: () => Promise<T>): Promise<T> => {
    const release = await nextTurn();
    try {
      return await work();
    } finally {
      release();
    }
  };
  const serialized: Connection = {
    provider: connection.provider,
    adapterName: connection.adapterName,
    queryRaw: (query) => exclusive(() => connection.queryRaw(query)),
    executeRaw: (query) => exclusive(() => connection.executeRaw(query)),
    executeScript: (script) => exclusive(() => connection.executeScript(script)),
    startTransaction: async (isolationLevel) => {
      const release = await nextTurn();
      try {
        return holdTurnUntilEnd(await connection.startTransaction(isolationLevel), release);
      } catch (error) {
        release();
        throw error;
      }
    },
    dispose: () => connection.dispose(),
  };
  if (connection.getConnectionInfo) serialized.getConnectionInfo = connection.getConnectionInfo.bind(connection);
  return serialized;
}

/** Cómo marcar como cerrada cada base abierta aquí. */
const markClosed = new WeakMap<Db, () => void>();

/** Abre la base con el adaptador de better-sqlite3 (timeout 5000 ms) y aplica los PRAGMA: journal_mode = WAL, synchronous = NORMAL, foreign_keys = ON. Por defecto exige que el fichero exista. */
export async function openDatabase(databaseUrl: string, options: { fileMustExist?: boolean } = {}): Promise<Db> {
  const file = sqliteFilePath(databaseUrl);
  const fileMustExist = options.fileMustExist ?? true;
  if (fileMustExist && !fs.existsSync(file)) {
    throw new Error(`No existe la base de datos ${file}. Créala con «npm run db:deploy».`);
  }
  // fileMustExist llega también a better-sqlite3: si el fichero desaparece, no se crea una base vacía en su sitio.
  const factory = new PrismaBetterSqlite3({ url: file, timeout: BUSY_TIMEOUT_MS, fileMustExist });
  let closed = false;
  const adapter: SqlDriverAdapterFactory = {
    provider: factory.provider,
    adapterName: factory.adapterName,
    // Tras $disconnect, Prisma vuelve a conectar solo en la siguiente consulta. Una base cerrada se queda cerrada:
    // si no, una consulta tardía reabriría el fichero (y en Windows ya no se podría borrar).
    connect: async () => {
      if (closed) throw new Error("La base de datos está cerrada.");
      return serializeConnection(await factory.connect());
    },
  };
  const db = new PrismaClient({ adapter });
  markClosed.set(db, () => {
    closed = true;
  });
  try {
    // journal_mode devuelve una fila con el modo resultante: por eso va con $queryRaw y no con $executeRaw.
    await db.$queryRaw`PRAGMA journal_mode = WAL`;
    await db.$executeRaw`PRAGMA synchronous = NORMAL`;
    await db.$executeRaw`PRAGMA foreign_keys = ON`;
  } catch (error) {
    await closeDatabase(db);
    throw error;
  }
  return db;
}

/** Cierra la conexión. Después, cualquier consulta falla: el cliente no se vuelve a abrir. */
export async function closeDatabase(db: Db): Promise<void> {
  markClosed.get(db)?.();
  await db.$disconnect();
}

/** true si la base responde a una consulta trivial. No lanza. */
export async function pingDatabase(db: Db): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
