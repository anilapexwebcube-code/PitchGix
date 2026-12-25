import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

let ready = false;

/**
 * Whether the tables of migration 0029 (labels, stars, snooze, drafts, files) are in this database. Until then the
 * inbox and Compose keep working without them. Looked up again until they are there, then remembered.
 */
export async function mailReady(): Promise<boolean> {
  if (!ready) {
    const r = await db.execute<{ ok: boolean }>(sql`SELECT to_regclass('public.mail_files') IS NOT NULL AS ok`);
    ready = !!r.rows[0]?.ok;
  }
  return ready;
}

export async function needMail(): Promise<void> {
  if (!(await mailReady())) throw new Error("This needs a database update that has not been made yet. Ask your admin to run the update (0029).");
}
