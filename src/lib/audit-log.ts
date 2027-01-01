// Writes the audit log. Apart from auth.ts, so that the background worker, which runs outside a web page, can use it too.
import "server-only";
import { db, t } from "@/db";

export async function audit(userId: string | null, action: string, details?: unknown) {
  await db.insert(t.auditLog).values({ userId, action, details: (details ?? null) as never });
}
