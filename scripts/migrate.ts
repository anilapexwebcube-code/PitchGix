// Applies the SQL migrations in ./drizzle. Safe to run many times; works against any Postgres.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { poolConfig } from "../src/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadEnv, env } from "../src/lib/env";
import { checkDatabase, repairLinkBuilding } from "./repair-link-building";

const folder = path.join(process.cwd(), "drizzle");

/** `check`: also compare the result with the schema and report it. */
export async function runMigrations({ check = false } = {}) {
  loadEnv();
  // Supabase: the transaction pooler (port 6543) is for the app; migrations need a session (port 5432, same host).
  const url = new URL(env.databaseUrl);
  if (url.hostname.endsWith(".pooler.supabase.com") && url.port === "6543") url.port = "5432";
  const pool = new Pool(poolConfig(process.env.MIGRATION_DATABASE_URL || url.toString(), 1));
  try {
    for (const step of (await repairLinkBuilding(pool, folder)) ?? []) console.log(`[db] repair: ${step}`);
    await migrate(drizzle(pool), { migrationsFolder: folder });
    console.log("[db] migrations applied");
    if (!check) return;
    const r = await checkDatabase(pool, folder);
    if (r.missing.length) throw new Error(`The database does not match the schema. Missing: ${r.missing.join(", ")}.`);
    console.log(`[db] check: ${r.updates} updates and ${r.tables} tables are in place, Link Building has ${r.link.tables} tables with ${r.link.relations} relationships`);
    console.log(`[db] rows: ${r.rows.join(", ")}`);
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  runMigrations({ check: true }).catch((e) => {
    const cause = e?.cause ?? e, codes = [cause, ...(cause?.errors ?? [])].map((x) => x?.code);
    if (codes.includes("ECONNREFUSED")) console.error("[db] The database is not running. Start it with `npm run db:start` in another terminal, leave that open, and run this again.");
    else console.error(e);
    process.exit(1);
  });
}
