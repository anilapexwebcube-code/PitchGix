// Local test database: a real PostgreSQL 18 server that runs from node_modules (no install needed).
// Data lives in ./.data/pg. Runs migrations on it at the start (never on the
// database in .env, which can be the live one), then stays up until Ctrl+C.
import path from "node:path";
import fs from "node:fs";
import EmbeddedPostgres from "embedded-postgres";
import { loadEnv } from "../src/lib/env";
import { runMigrations } from "./migrate";

loadEnv();
const password = process.env.DEV_PG_PASSWORD;
const port = Number(process.env.DEV_PG_PORT || 54329);
if (!password) throw new Error("DEV_PG_PASSWORD missing - run `npm run setup` first.");

const dir = path.join(process.cwd(), ".data", "pg");
// UTF8 like hosted Postgres (Supabase); without the flag Windows creates a WIN1252 cluster that rejects "₹", "→" and most names.
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "outreach", password, port, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"] });

async function main() {
  const fresh = !fs.existsSync(path.join(dir, "PG_VERSION"));
  if (fresh) {
    console.log("[db] creating a new database cluster in .data/pg ...");
    await pg.initialise();
  }
  await pg.start();
  if (fresh) await pg.createDatabase("outreach");
  console.log(`[db] PostgreSQL running on 127.0.0.1:${port}`);
  const enc = await pg.getPgClient("outreach");
  await enc.connect();
  const { rows } = await enc.query("SELECT pg_encoding_to_char(encoding) AS e FROM pg_database WHERE datname = 'outreach'");
  await enc.end();
  if (rows[0]?.e !== "UTF8") {
    console.warn(`[db] WARNING: the local database uses ${rows[0]?.e} encoding, so text such as "₹" or "→" cannot be saved.`);
    console.warn("[db] Stop this, delete the .data/pg folder (local test data only) and run npm run db:start again.");
  }
  await runMigrations(`postgres://outreach:${encodeURIComponent(password!)}@127.0.0.1:${port}/outreach`);
  console.log("[db] ready. Press Ctrl+C to stop.");
}

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  console.log("[db] stopping ...");
  try { await pg.stop(); } catch (e) { console.error(e); }
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

main().catch(async (e) => {
  console.error("[db] failed:", e);
  try { await pg.stop(); } catch { /* ignore */ }
  process.exit(1);
});
