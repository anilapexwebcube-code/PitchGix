// Audit credits: one for each Business Profile audit, also those of the audit widget, once an admin switched that on.
import { db, t, type Executor } from "@/db";
import { creditBalance, lockCredits } from "@/lib/link-building/store";
import { getSettings } from "@/lib/settings";
import { NoCreditsError } from "./grid/run";

const NONE = "No audit credits are left. Get more on the Credits page, or ask an admin.";
/** Throws before work starts that an audit would be refused for. */
export async function needAuditCredit(tx: Executor = db): Promise<boolean> {
  if (!(await getSettings(tx)).linkCreditPlan.chargeAudits) return false;
  if ((await creditBalance(tx, "audit")) < 1) throw new NoCreditsError(NONE);
  return true;
}
/** Uses one, in the transaction that saves the audit. */
export async function takeAuditCredit(tx: Executor, business: string, ownerId: string | null) {
  if (!(await getSettings(tx)).linkCreditPlan.chargeAudits) return;
  await lockCredits(tx);
  await needAuditCredit(tx);
  await tx.insert(t.linkCredits).values({ unit: "audit", kind: "usage", amount: -1, note: `Audit of ${business}`.slice(0, 300), ownerId, userId: ownerId });
}
