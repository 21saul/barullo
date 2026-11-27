// La configuración del servicio, leída una vez de las variables de entorno y validada. Es el único fichero que
// lee process.env (además de env.ts, que carga `.env`). El resto la recibe por `app.config`.
import "./env.ts";
import net from "node:net";
import path from "node:path";
import { z } from "zod";
import { resolveDatabaseUrl, resolveDataDir } from "./db/index.ts";

export type Config = {
  env: "development" | "production" | "test";
  isProduction: boolean;
  host: string;
  port: number;
  dataDir: string; // absolutas las cinco
  uploadsDir: string; // <dataDir>/uploads
  originalsDir: string; // <dataDir>/originals
  thumbsDir: string; // <dataDir>/thumbs: miniaturas de uploads/, se rehacen solas si faltan
  tmpDir: string; // <dataDir>/tmp
  databaseUrl: string;
  publicBaseUrl: string; // sin barra final
  siteTz: string;
  corsOrigins: string[];
  trustProxy: string[]; // vacío: no se confía en ningún proxy
  sessionTtlDays: number;
  ipHashSecret: string;
  uploadMaxBytes: number;
  mediaMaxEdge: number;
  docsEnabled: boolean;
  revalidateUrl: string | null;
  revalidateSecret: string | null;
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  seed: { adminEmail: string | null; adminUsername: string | null; adminPassword: string | null; demo: boolean };
};

const VARIABLES = [
  "NODE_ENV",
  "HOST",
  "PORT",
  "DATA_DIR",
  "DATABASE_URL",
  "PUBLIC_BASE_URL",
  "SITE_TZ",
  "CORS_ORIGINS",
  "TRUST_PROXY",
  "SESSION_TTL_DAYS",
  "IP_HASH_SECRET",
  "UPLOAD_MAX_MB",
  "MEDIA_MAX_EDGE",
  "DOCS_ENABLED",
  "REVALIDATE_URL",
  "REVALIDATE_SECRET",
  "ADMIN_EMAIL",
  "ADMIN_USERNAME",
  "ADMIN_PASSWORD",
  "SEED_DEMO",
  "LOG_LEVEL",
] as const;

type Variable = (typeof VARIABLES)[number];

const DEFAULT_PORT = 4000;
/** Solo fuera de producción: así las huellas de IP salen siempre iguales al desarrollar y al probar. */
const DEVELOPMENT_IP_HASH_SECRET = "barullo-desarrollo-no-usar-en-produccion";
const MIN_PRODUCTION_SECRET_LENGTH = 32;
const PROXY_KEYWORDS = new Set(["loopback", "linklocal", "uniquelocal"]);
/** Valor de TRUST_PROXY que dice «no hay ningún proxy delante». */
const NO_PROXY = "none";

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** La URL, si se puede analizar y es http(s); si no, null. */
function parseHttpUrl(value: string): URL | null {
  const url = parseUrl(value);
  return url !== null && (url.protocol === "http:" || url.protocol === "https:") ? url : null;
}

function isHttpUrl(value: string): boolean {
  return parseHttpUrl(value) !== null;
}

/** URL base para construir enlaces: http(s), sin consulta, sin fragmento y sin credenciales. */
function isBaseUrl(value: string): boolean {
  const url = parseHttpUrl(value);
  return url !== null && !url.search && !url.hash && !url.username && !url.password;
}

/** Un origen de navegador es esquema, dominio y puerto, sin ruta: así lo compara CORS. */
function asOrigin(value: string): string | null {
  const url = parseHttpUrl(value);
  if (!url || url.pathname !== "/" || url.search || url.hash || url.username) return null;
  return url.origin;
}

/** Zona IANA: la acepta Intl y no es un desfase suelto («+01:00»), que Intl también admite. */
function asTimeZone(value: string): string | null {
  if (/^[+-]/.test(value)) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** Dirección (o red, o una de las palabras de proxy-addr) de la que se acepta X-Forwarded-For. */
function isProxyAddress(value: string): boolean {
  if (PROXY_KEYWORDS.has(value) || net.isIP(value) !== 0) return true;
  const [address = "", prefix = "", ...rest] = value.split("/");
  const version = net.isIP(address);
  if (version === 0 || rest.length > 0 || !/^\d{1,3}$/.test(prefix)) return false;
  return Number(prefix) <= (version === 4 ? 32 : 128);
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

const integer = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d+$/, `tiene que ser un número entero entre ${min} y ${max}.`)
    .transform(Number)
    .refine((n) => n >= min && n <= max, `tiene que ser un número entero entre ${min} y ${max}.`);

const flag = z
  .string()
  .toLowerCase()
  .pipe(z.enum(["1", "true", "0", "false"], { error: "tiene que ser 1, true, 0 o false." }))
  .transform((value) => value === "1" || value === "true");

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"], { error: "tiene que ser development, production o test." })
    .default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: integer(0, 65535).default(DEFAULT_PORT),
  DATA_DIR: z.string().optional(),
  DATABASE_URL: z
    .string()
    .refine((value) => value.startsWith("file:") && value.length > "file:".length, {
      error: "tiene que ser la URL de un fichero SQLite: «file:» seguido de la ruta.",
    })
    .optional(),
  PUBLIC_BASE_URL: z
    .string()
    .refine(isBaseUrl, { error: "tiene que ser una URL http:// o https://, sin consulta ni fragmento." })
    .transform((value) => value.replace(/\/+$/, ""))
    .optional(),
  SITE_TZ: z
    .string()
    .transform((value, ctx) => {
      const zone = asTimeZone(value);
      if (zone === null) {
        ctx.addIssue({ code: "custom", message: "tiene que ser una zona horaria IANA, como Europe/Madrid." });
        return z.NEVER;
      }
      return zone;
    })
    .default("Europe/Madrid"),
  CORS_ORIGINS: z
    .string()
    .transform((value, ctx) => {
      const origins = splitList(value).map(asOrigin);
      if (origins.some((origin) => origin === null)) {
        ctx.addIssue({
          code: "custom",
          message: "cada origen, separado por comas, tiene que ser http(s)://dominio[:puerto], sin ruta.",
        });
        return z.NEVER;
      }
      return [...new Set(origins.filter((origin) => origin !== null))];
    })
    .default([]),
  TRUST_PROXY: z
    .string()
    .transform((value, ctx) => {
      const addresses = splitList(value);
      if (addresses.length === 1 && addresses[0]?.toLowerCase() === NO_PROXY) return [];
      if (!addresses.every(isProxyAddress)) {
        ctx.addIssue({
          code: "custom",
          message:
            "cada elemento, separado por comas, tiene que ser una IP, una red (IP/prefijo), loopback, linklocal o " +
            "uniquelocal; o none, sola, si no hay ningún proxy.",
        });
        return z.NEVER;
      }
      return addresses;
    })
    .default([]),
  SESSION_TTL_DAYS: integer(1, 365).default(30),
  IP_HASH_SECRET: z.string().optional(),
  UPLOAD_MAX_MB: z
    .string()
    .regex(/^\d+(\.\d+)?$/, "tiene que ser un número de megas mayor que 0 y no mayor que 1024.")
    .transform(Number)
    .refine((mb) => mb > 0 && mb <= 1024, "tiene que ser un número de megas mayor que 0 y no mayor que 1024.")
    .default(25),
  MEDIA_MAX_EDGE: integer(100, 10000).default(1600),
  DOCS_ENABLED: flag.optional(),
  REVALIDATE_URL: z.string().refine(isHttpUrl, { error: "tiene que ser una URL http:// o https://." }).optional(),
  REVALIDATE_SECRET: z.string().optional(),
  ADMIN_EMAIL: z.email({ error: "tiene que ser una dirección de correo." }).optional(),
  ADMIN_USERNAME: z
    .string()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/, {
      error: "tiene que tener de 3 a 32 caracteres: letras sin acento, números, punto, guion o guion bajo.",
    })
    .optional(),
  ADMIN_PASSWORD: z.string().optional(),
  SEED_DEMO: flag.default(false),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"], {
      error: "tiene que ser fatal, error, warn, info, debug, trace o silent.",
    })
    .default("info"),
});

/** Solo las variables que se conocen, sin espacios en los extremos. Una variable vacía cuenta como no definida. */
function readVariables(env: NodeJS.ProcessEnv): Partial<Record<Variable, string>> {
  const values: Partial<Record<Variable, string>> = {};
  for (const name of VARIABLES) {
    const value = env[name]?.trim();
    if (value) values[name] = value;
  }
  return values;
}

/** Comprobaciones que dependen de NODE_ENV. Se hacen aparte para informar de todo a la vez. */
function productionProblems(values: Partial<Record<Variable, string>>): string[] {
  if (values.NODE_ENV !== "production") return [];
  const problems: string[] = [];
  if (!values.IP_HASH_SECRET) {
    problems.push("IP_HASH_SECRET: es obligatoria en producción.");
  } else if (values.IP_HASH_SECRET.length < MIN_PRODUCTION_SECRET_LENGTH) {
    problems.push(`IP_HASH_SECRET: en producción tiene que tener al menos ${MIN_PRODUCTION_SECRET_LENGTH} caracteres.`);
  }
  if (!values.PUBLIC_BASE_URL) problems.push("PUBLIC_BASE_URL: es obligatoria en producción.");
  // Detrás de un proxy sin TRUST_PROXY, todas las peticiones llegan con la IP del proxy: los límites por IP se
  // vuelven globales y todas las huellas de IP son la misma. En producción hay que decidirlo.
  if (!values.TRUST_PROXY) {
    problems.push(
      "TRUST_PROXY: es obligatoria en producción. Pon la dirección del proxy que hay delante (por ejemplo, loopback) " +
        "o none si no hay ninguno.",
    );
  }
  return problems;
}

/**
 * Lee y valida la configuración. Por defecto, de `process.env` (con `backend/.env` ya cargado por env.ts).
 * Si algo no vale, lanza un Error que nombra cada variable y su problema, sin repetir los valores: pueden ser secretos.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const values = readVariables(env);
  const parsed = envSchema.safeParse(values);
  const problems = [
    ...(parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`)),
    ...productionProblems(values),
  ];
  let databaseUrl = "";
  try {
    databaseUrl = resolveDatabaseUrl(values);
  } catch {
    if (!problems.some((problem) => problem.startsWith("DATABASE_URL:"))) {
      problems.push("DATABASE_URL: no se puede convertir en la ruta de un fichero.");
    }
  }
  if (!parsed.success || problems.length > 0) {
    throw new Error(`La configuración no es válida:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  }

  const vars = parsed.data;
  const isProduction = vars.NODE_ENV === "production";
  const dataDir = resolveDataDir(values);
  return {
    env: vars.NODE_ENV,
    isProduction,
    host: vars.HOST,
    port: vars.PORT,
    dataDir,
    uploadsDir: path.join(dataDir, "uploads"),
    originalsDir: path.join(dataDir, "originals"),
    thumbsDir: path.join(dataDir, "thumbs"),
    tmpDir: path.join(dataDir, "tmp"),
    databaseUrl,
    // Sin PUBLIC_BASE_URL, la del propio servicio. Con PORT=0 el puerto no se sabe hasta escuchar: el de siempre.
    publicBaseUrl: vars.PUBLIC_BASE_URL ?? `http://localhost:${vars.PORT === 0 ? DEFAULT_PORT : vars.PORT}`,
    siteTz: vars.SITE_TZ,
    corsOrigins: vars.CORS_ORIGINS,
    trustProxy: vars.TRUST_PROXY,
    sessionTtlDays: vars.SESSION_TTL_DAYS,
    ipHashSecret: vars.IP_HASH_SECRET ?? DEVELOPMENT_IP_HASH_SECRET,
    uploadMaxBytes: Math.floor(vars.UPLOAD_MAX_MB * 1024 * 1024),
    mediaMaxEdge: vars.MEDIA_MAX_EDGE,
    docsEnabled: vars.DOCS_ENABLED ?? !isProduction,
    revalidateUrl: vars.REVALIDATE_URL ?? null,
    revalidateSecret: vars.REVALIDATE_SECRET ?? null,
    logLevel: vars.LOG_LEVEL,
    seed: {
      adminEmail: vars.ADMIN_EMAIL ?? null,
      adminUsername: vars.ADMIN_USERNAME ?? null,
      adminPassword: vars.ADMIN_PASSWORD ?? null,
      demo: vars.SEED_DEMO,
    },
  };
}
