// Two branches each made a migration 0013. Tool_Campaigns had 0013_link_building; main has 0013_private_data,
// 0014_deep_audits and 0015_audit_widgets, and the Link Building tables are now 0016_link_building.
// Drizzle only looks at the newest migration a database has. Where 0013_link_building ran first, it therefore
// passes over 0013 and 0014 of main (they are older), and 0015 then fails on a table that was never made.
// This runs what was passed over, brings the existing Link Building tables up to date and records it all, in one
// transaction: it either completes or changes nothing. On every other database it does nothing.
import fs from "node:fs";
import path from "node:path";
import type { Pool, PoolClient } from "pg";
import { readMigrationFiles } from "drizzle-orm/migrator";

const HISTORY = `"drizzle"."__drizzle_migrations"`;
const TARGET = "0016_link_building", BRANCHED_AT = "0013_private_data";
/** `when` of 0013_link_building in the journal of Tool_Campaigns. */
const OLD_LINK_BUILDING = 1797953660849;

/** The migrations of this folder, with their names. */
export function migrationsIn(folder: string) {
  const { entries } = JSON.parse(fs.readFileSync(path.join(folder, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  return readMigrationFiles({ migrationsFolder: folder }).map((m, i) => ({ ...m, tag: entries[i].tag }));
}

const exists = async (c: Pool | PoolClient, table: string) => (await c.query("SELECT to_regclass($1) IS NOT NULL AS ok", [table])).rows[0].ok as boolean;

/** `created_at` of every migration this database has; empty for a new database. */
export async function appliedIn(c: Pool | PoolClient): Promise<Set<number>> {
  if (!(await exists(c, HISTORY))) return new Set();
  return new Set((await c.query(`SELECT created_at FROM ${HISTORY}`)).rows.map((r) => Number(r.created_at)));
}

/** Rows of every table, to prove that nothing was lost. */
async function rowCounts(c: PoolClient) {
  const { rows } = await c.query<{ name: string }>("SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  const out = new Map<string, number>();
  for (const { name } of rows) out.set(name, Number((await c.query(`SELECT count(*) AS n FROM public."${name}"`)).rows[0].n));
  return out;
}

/** Returns what it did, or null where there was nothing to repair. */
export async function repairLinkBuilding(pool: Pool, folder: string): Promise<string[] | null> {
  const all = migrationsIn(folder), at = all.findIndex((m) => m.tag === TARGET), from = all.findIndex((m) => m.tag === BRANCHED_AT);
  if (at < 0 || from < 0) return null;
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    if (await exists(c, HISTORY)) await c.query(`LOCK TABLE ${HISTORY} IN EXCLUSIVE MODE`); // one run at a time
    const applied = await appliedIn(c), tables = await exists(c, "public.link_campaigns");
    if (applied.has(all[at].folderMillis) || (!tables && !applied.has(OLD_LINK_BUILDING))) { await c.query("ROLLBACK"); return null; }

    const missing = all.slice(0, at).filter((m) => !applied.has(m.folderMillis));
    if (!tables || missing.some((m) => all.indexOf(m) < from))
      throw new Error(`The update history of this database is not one this repair knows, so nothing was changed. Not recorded: ${missing.map((m) => m.tag).join(", ") || "none"}. Link Building tables: ${tables ? "present" : "missing"}.`);

    const before = await rowCounts(c), done: string[] = [];
    const run = async (statements: string[]) => { for (const s of statements) if (s.trim()) await c.query(s); };
    const record = (m: (typeof all)[number]) => c.query(`INSERT INTO ${HISTORY} ("hash", "created_at") VALUES ($1, $2)`, [m.hash, m.folderMillis]);
    for (const m of missing) { await run(m.sql); await record(m); done.push(`applied ${m.tag}`); }

    const { rowCount: current } = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'link_activities' AND column_name = 'source'");
    if (!current) await run(fs.readFileSync(path.join(folder, "repair", "link_building.sql"), "utf8").split("--> statement-breakpoint"));
    await record(all[at]);
    done.push(`${current ? "kept" : "updated"} the existing Link Building tables and recorded ${TARGET}`);

    const after = await rowCounts(c), lost = [...before].filter(([name, n]) => after.get(name) !== n);
    if (lost.length) throw new Error(`Stopped, nothing was changed: the number of rows would change in ${lost.map(([name]) => name).join(", ")}.`);
    await c.query("COMMIT");
    return done;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

type Snapshot = { tables: Record<string, { name: string; columns: Record<string, unknown>; indexes: Record<string, unknown>; foreignKeys: Record<string, unknown>; uniqueConstraints: Record<string, unknown>; checkConstraints: Record<string, unknown> }> };

/** Compares the database with the newest snapshot. Reads only. */
export async function checkDatabase(pool: Pool, folder: string) {
  const all = migrationsIn(folder), applied = await appliedIn(pool);
  const snapshot = JSON.parse(fs.readFileSync(path.join(folder, "meta", `${all.at(-1)!.tag.slice(0, 4)}_snapshot.json`), "utf8")) as Snapshot;
  const names = async (sql: string) => new Set((await pool.query<{ n: string }>(sql)).rows.map((r) => r.n));
  const [columns, indexes, constraints] = await Promise.all([
    names("SELECT table_name || '.' || column_name AS n FROM information_schema.columns WHERE table_schema = 'public'"),
    names("SELECT indexname AS n FROM pg_indexes WHERE schemaname = 'public'"),
    names("SELECT conname AS n FROM pg_constraint WHERE connamespace = 'public'::regnamespace"),
  ]);
  const missing = all.filter((m) => !applied.has(m.folderMillis)).map((m) => `update ${m.tag}`), link = { tables: 0, relations: 0 };
  for (const t of Object.values(snapshot.tables)) {
    for (const c of Object.keys(t.columns)) if (!columns.has(`${t.name}.${c}`)) missing.push(`column ${t.name}.${c}`);
    for (const i of Object.keys(t.indexes)) if (!indexes.has(i)) missing.push(`index ${i}`);
    // PostgreSQL cuts names at 63 characters
    for (const k of [t.foreignKeys, t.uniqueConstraints, t.checkConstraints].flatMap(Object.keys)) if (!constraints.has(k.slice(0, 63))) missing.push(`constraint ${k}`);
    if (t.name.startsWith("link_")) { link.tables++; link.relations += Object.keys(t.foreignKeys).length; }
  }
  const rows: string[] = [];
  if (!missing.length) for (const n of ["link_campaigns", "link_activities", "link_media"]) rows.push(`${n} ${(await pool.query(`SELECT count(*) AS n FROM ${n}`)).rows[0].n}`);
  return { updates: all.length, tables: Object.keys(snapshot.tables).length, link, missing, rows };
}
