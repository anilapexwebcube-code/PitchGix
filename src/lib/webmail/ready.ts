import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

let ready = false;

/**
 * Whether the tables of migrations 0029 (labels, stars, snooze, drafts, files) and 0030 (all mail, spam tests) are in this database. Until then the
 * inbox and Compose keep working without them. Looked up again until they are there, then remembered.
 */
export async function mailReady(): Promise<boolean> {
  if (!ready) {
    const r = await db.execute<{ ok: boolean }>(sql`SELECT to_regclass('public.mail_files') IS NOT NULL AND to_regclass('public.spam_tests') IS NOT NULL AS ok`);
    ready = !!r.rows[0]?.ok;
  }
  return ready;
}

export async function needMail(): Promise<void> {
  if (!(await mailReady())) throw new Error("This needs a database update that has not been made yet. Ask your admin to run the updates 0029 and 0030.");
}
