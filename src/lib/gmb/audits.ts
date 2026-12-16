import "server-only";
// Running and reading Business Profile audits.
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";
import { evaluate } from "./checks";
import { checkAiAccess, checkSpeed, checkWebsite } from "./site-check";
import { STEPS, type AuditResults, type StepName, type StepResult } from "./types";

export type Audit = typeof t.gmbAudits.$inferSelect;
export type Client = typeof t.gmbClients.$inferSelect;

export async function loadAudit(id: string) {
  const [row] = await db.select({ audit: t.gmbAudits, client: t.gmbClients }).from(t.gmbAudits)
    .innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbAudits.clientId)).where(eq(t.gmbAudits.id, id)).limit(1);
  return row ?? null;
}

/** The finished audit of the same client just before this one (for "before / after"). */
export async function previousAudit(a: Audit): Promise<Audit | null> {
  const [row] = await db.select().from(t.gmbAudits)
    .where(and(eq(t.gmbAudits.clientId, a.clientId), eq(t.gmbAudits.status, "done"), lt(t.gmbAudits.createdAt, a.createdAt)))
    .orderBy(desc(t.gmbAudits.createdAt)).limit(1);
  return row ?? null;
}

/** Steps that still have to run (no website = only the profile checks). */
export function pendingSteps(a: Pick<Audit, "website" | "results">): StepName[] {
  if (!a.website) return [];
  return STEPS.filter((s) => !a.results[s]);
}

async function pagespeedKey(): Promise<string> {
  const enc = (await getSettings()).pagespeedKeyEnc;
  if (!enc) return "";
  try { return decrypt(enc); } catch { return ""; }
}

/** Runs one automatic check and stores its result (also a failure, with the reason). */
export async function runStep(a: Audit, client: Client, step: StepName): Promise<StepResult<unknown>> {
  const at = new Date().toISOString();
  let result: StepResult<unknown>;
  try {
    const data =
      step === "website" ? await checkWebsite(a.website, a.keywords, a.profile, client.name)
      : step === "ai" ? await checkAiAccess(a.website)
      : await checkSpeed(a.website, step === "speed_mobile" ? "mobile" : "desktop", await pagespeedKey());
    result = { ok: true, at, data };
  } catch (e) {
    result = { ok: false, at, error: (e as Error).message || "The check failed." };
  }
  // jsonb merge in SQL, so steps running at the same time do not overwrite each other
  await db.update(t.gmbAudits)
    .set({ results: sql`${t.gmbAudits.results} || ${JSON.stringify({ [step]: result })}::jsonb` })
    .where(eq(t.gmbAudits.id, a.id));
  return result;
}

/** Scores the audit and opens an issue for every failed check. Safe to call again. */
export async function finishAudit(id: string) {
  const row = await loadAudit(id);
  if (!row) return;
  const { audit: a, client } = row;
  const summary = evaluate({ profile: a.profile, results: a.results as AuditResults, keywords: a.keywords, city: client.city, website: a.website });
  await db.transaction(async (tx) => {
    await tx.update(t.gmbAudits).set({ summary, score: summary.score, status: "done", finishedAt: a.finishedAt ?? new Date() }).where(eq(t.gmbAudits.id, id));
    const failed = summary.checks.filter((c) => c.status === "fail").map((c) => c.key);
    if (failed.length) {
      await tx.insert(t.gmbIssues).values(failed.map((checkKey) => ({ auditId: id, checkKey }))).onConflictDoNothing();
    }
    // a check that passes now is no longer an open issue of this audit
    const passed = summary.checks.filter((c) => c.status !== "fail").map((c) => c.key);
    if (passed.length) {
      await tx.delete(t.gmbIssues).where(and(eq(t.gmbIssues.auditId, id), inArray(t.gmbIssues.checkKey, passed)));
    }
  });
}
