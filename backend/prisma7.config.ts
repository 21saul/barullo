import "./src/env.ts";
import { defineConfig } from "prisma/config";
import { resolveDatabaseUrl } from "./src/db/database-url.ts";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx seed/seed.ts",
  },
  datasource: {
    url: resolveDatabaseUrl(process.env),
  },
});
