import "server-only";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { effectiveDailyLimit } from "./schedule";
import type { Viewer } from "./scope";
import type { MailboxOption } from "@/app/(app)/campaigns/settings-fields";

/** Matches no user: stands in for the owner of a campaign whose owner was deleted. */
const NO_OWNER = "00000000-0000-0000-0000-000000000000";

/**
 * The campaign's owner as a plain member. Everything a campaign links to (mailboxes, templates, lists,
 * contacts) must be this user's, also when an admin edits the campaign.
 */
export function campaignOwner(c: { ownerId: string | null }): Viewer {
  return { id: c.ownerId ?? NO_OWNER, role: "member" };
}

/** The mailboxes a campaign of `ownerId` may send from: only that user's own (also when an admin edits it). */
export async function mailboxOptions(ownerId: string | null): Promise<MailboxOption[]> {
  if (!ownerId) return [];
  const rows = await db.select().from(t.mailboxes).where(eq(t.mailboxes.ownerId, ownerId)).orderBy(t.mailboxes.email);
  return rows.map((m) => ({ id: m.id, email: m.email, status: m.status, limit: effectiveDailyLimit(m) }));
}
