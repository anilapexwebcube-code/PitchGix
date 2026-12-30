// Audit credits: one for each Business Profile audit, unless an admin switched that off. The free report of the audit widget costs nothing.
import { and, eq, inArray, sql } from "drizzle-orm";
import { t, type Executor } from "@/db";
import { accountOf, balances, lockCredits, returnCredits, spendCredits } from "@/lib/link-building/credit-accounts";
import { getSettings } from "@/lib/settings";
import { NoCreditsError, noCredits } from "./grid/credits";

/** Uses one, in the transaction that saves the audit. Throws NoCreditsError. */
export async function takeAuditCredit(tx: Executor, audit: { id: string; business: string; ownerId: string | null }) {
  if (!(await getSettings(tx)).linkCreditPlan.chargeAudits) return;
  await noCredits(async () => spendCredits(tx, await accountOf(audit.ownerId, tx), { unit: "audit", amount: 1, note: `Audit of ${audit.business}`, ref: audit.id, ownerId: audit.ownerId }));
}
/** Gives it back when every check failed, so there is nothing to report. */
export async function returnAuditCredit(tx: Executor, audit: { id: string; results: Record<string, { ok: boolean } | undefined> }, business: string) {
  const checks = Object.values(audit.results);
  if (checks.length && checks.every((x) => !x?.ok)) await returnCredits(tx, audit.id, `Audit of ${business}: no check could be made`, null);
}
/** Uses it again when a check of such an audit is run again after all. Throws NoCreditsError. */
export async function retakeAuditCredit(tx: Executor, audit: { id: string; business: string; ownerId: string | null }) {
  const c = t.linkCredits;
  await lockCredits(tx);
  const [{ back }] = await tx.select({ back: sql<boolean>`count(*) filter (where ${c.kind} = 'refund') > 0 and sum(${c.amount}) = 0` }).from(c).where(and(eq(c.ref, audit.id), inArray(c.kind, ["usage", "refund"])));
  if (back) await takeAuditCredit(tx, audit);
}
/** What someone's team has; null when audits use no credits. */
export async function auditsLeft(userId: string): Promise<number | null> {
  if (!(await getSettings()).linkCreditPlan.chargeAudits) return null;
  return noCredits(async () => (await balances(await accountOf(userId))).audit.left).catch((e) => { if (e instanceof NoCreditsError) return 0; throw e; });
}
