// Lo único de src/db/ que importa el resto del proyecto. El cliente generado y el adaptador no salen de aquí:
// PrismaClient no se reexporta a propósito (la base se abre con openDatabase).
export { closeDatabase, openDatabase, pingDatabase, type Db, type DbOrTx, type Tx } from "./client.ts";
export { resolveDatabaseUrl, resolveDataDir, sqliteFilePath } from "./database-url.ts";
export { isForeignKeyViolation, isRecordNotFound, isUniqueViolation } from "./errors.ts";
export { deployMigrations } from "./migrate.ts";
export { Prisma } from "../generated/prisma/client.ts";
export type {
  Artist,
  BookingRequest,
  ContactMessage,
  Event,
  EventGenre,
  Faq,
  Genre,
  LegalDoc,
  LegalSection,
  Media,
  NavLink,
  OpeningHours,
  Page,
  PageBlock,
  Performance,
  Photo,
  Session,
  SiteSettings,
  SocialLink,
  Subscriber,
  User,
  Venue,
} from "../generated/prisma/client.ts";
