import "server-only";
import { db, t } from "@/db";
import { effectiveDailyLimit } from "./schedule";
import type { MailboxOption } from "@/app/(app)/campaigns/settings-fields";

export async function mailboxOptions(): Promise<MailboxOption[]> {
  const rows = await db.select().from(t.mailboxes).orderBy(t.mailboxes.email);
  return rows.map((m) => ({ id: m.id, email: m.email, status: m.status, limit: effectiveDailyLimit(m) }));
}
