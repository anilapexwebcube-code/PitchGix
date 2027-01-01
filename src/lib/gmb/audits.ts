import "server-only";
// Running and reading Business Profile audits.
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";
import { isAdmin, owned, type Viewer } from "@/lib/scope";
import { evaluate } from "./checks";
import { checkAiAccess, checkSpeed, checkWebsite } from "./site-check";
import { returnAuditCredit } from "./audit-credits";
import { rankAtAddress, rankGrid, readListing } from "./map-check";
import { SITE_STEPS, STEPS, type AuditResults, type StepName, type StepResult } from "./types";

export type Audit = typeof t.gmbAudits.$inferSelect;
export type Client = typeof t.gmbClients.$inferSelect;

/**
 * The audit and its client. With a viewer: only when the client is theirs (an admin sees every one).
 * `null` only for code without a signed-in user that has already checked access itself (share token,
 * signed print link, finishing an audit that was loaded with a viewer).
 */
export async function loadAudit(id: string, viewer: Viewer | null) {
  const [row] = await db.select({ audit: t.gmbAudits, client: t.gmbClients }).from(t.gmbAudits)
    .innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbAudits.clientId))
    .where(and(eq(t.gmbAudits.id, id), viewer ? owned(viewer, t.gmbClients.createdBy) : undefined)).limit(1);
  return row ?? null;
}

/**
 * Who may be given an issue of a client owned by `owner`: people who can open the audit. A member:
 * only themself (their data is private). An admin: themself, the client's owner, or another admin.
 */
export async function assignable(viewer: Viewer, owner: string | null): Promise<string[]> {
  if (!isAdmin(viewer)) return [viewer.id];
  const admins = await db.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.role, "admin"), eq(t.users.active, true)));
  const ids = new Set([viewer.id, ...admins.map((a) => a.id)]);
  if (owner) ids.add(owner);
  return [...ids];
}

/** The finished audit of the same client just before this one (for "before / after"). */
export async function previousAudit(a: Audit): Promise<Audit | null> {
  const [row] = await db.select().from(t.gmbAudits)
    .where(and(eq(t.gmbAudits.clientId, a.clientId), eq(t.gmbAudits.status, "done"), lt(t.gmbAudits.createdAt, a.createdAt)))
    .orderBy(desc(t.gmbAudits.createdAt)).limit(1);
  return row ?? null;
}

/** Every automatic step of this audit: the Maps steps when there is a profile, the site steps when there is a website. */
export function stepsFor(a: Pick<Audit, "website" | "keywords" | "profile">): StepName[] {
  const out: StepName[] = [];
  if (a.profile.hasProfile === "yes") {
    out.push("listing");
    if (a.keywords.length) out.push("rank", "grid");
  }
  if (a.website) out.push(...SITE_STEPS);
  return STEPS.filter((s) => out.includes(s));
}

/** Steps that still have to run. */
export function pendingSteps(a: Pick<Audit, "website" | "keywords" | "profile" | "results">): StepName[] {
  return stepsFor(a).filter((s) => !a.results[s]);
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
    const results = a.results as AuditResults;
    const listing = results.listing?.ok ? results.listing.data : null;
    const needListing = () => {
      if (!listing) throw new Error("The Google listing could not be read, so its location is not known. Run the listing step again first.");
      return listing;
    };
    const data =
      step === "listing" ? await readListing(client)
      : step === "rank" ? await rankAtAddress(needListing(), a.keywords)
      : step === "grid" ? await rankGrid(needListing(), a.keywords[0], results.rank?.ok ? results.rank.data.keywords[0] : undefined)
      : step === "website" ? await checkWebsite(a.website, a.keywords, a.profile, client.name)
      : step === "ai" ? await checkAiAccess(a.website)
      : await checkSpeed(a.website, step === "speed_mobile" ? "mobile" : "desktop", await pagespeedKey());
    result = { ok: true, at, data };
    // remember the listing found by name, so the next audit reads exactly this one
    if (step === "listing" && !client.placeId && (data as { placeId: string }).placeId) {
      await db.update(t.gmbClients).set({ placeId: (data as { placeId: string }).placeId }).where(eq(t.gmbClients.id, client.id));
    }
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
  // callers have already checked that the audit is the user's
  const row = await loadAudit(id, null);
  if (!row) return;
  const { audit: a, client } = row;
  const summary = evaluate({ profile: a.profile, results: a.results as AuditResults, keywords: a.keywords, city: client.city, website: a.website });
  await db.transaction(async (tx) => {
    await tx.update(t.gmbAudits).set({ summary, score: summary.score, status: "done", finishedAt: a.finishedAt ?? new Date() }).where(eq(t.gmbAudits.id, id));
    await returnAuditCredit(tx, a, client.name);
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
