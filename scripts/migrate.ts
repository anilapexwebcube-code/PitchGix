// Applies the SQL migrations in ./drizzle. Safe to run many times; works against any Postgres.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { poolConfig } from "../src/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadEnv, env } from "../src/lib/env";

/** `only`: this database and no other, whatever .env says. */
export async function runMigrations(only?: string) {
  loadEnv();
  // Supabase: the transaction pooler (port 6543) is for the app; migrations need a session (port 5432, same host).
  const url = new URL(only || env.databaseUrl);
  if (url.hostname.endsWith(".pooler.supabase.com") && url.port === "6543") url.port = "5432";
  const pool = new Pool(poolConfig(only || process.env.MIGRATION_DATABASE_URL || url.toString(), 1));
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    console.log("[db] migrations applied");
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  runMigrations().catch((e) => { console.error(e); process.exit(1); });
}
