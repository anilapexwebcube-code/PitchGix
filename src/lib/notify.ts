// In-app notifications: the bell in the top bar. Sending one never breaks the action that caused it.
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, t } from "@/db";
import type { NotificationKind } from "@/db/schema";

export type NotifyInput = { kind: NotificationKind; title: string; body?: string; href?: string };

/** Notify these users (duplicates, empty and inactive users are skipped). */
export async function notify(userIds: (string | null | undefined)[], n: NotifyInput): Promise<void> {
  try {
    const ids = [...new Set(userIds.filter((x): x is string => Boolean(x)))];
    if (!ids.length) return;
    const active = await db.select({ id: t.users.id }).from(t.users).where(and(inArray(t.users.id, ids), eq(t.users.active, true)));
    if (!active.length) return;
    await db.insert(t.notifications).values(active.map((u) => ({
      userId: u.id, kind: n.kind, title: n.title.slice(0, 200), body: (n.body ?? "").slice(0, 500), href: n.href ?? "",
    })));
  } catch (e) {
    console.error("[notify] failed", e);
  }
}

/** Every active admin: the fallback when nobody owns the thing. */
export async function adminIds(): Promise<string[]> {
  const rows = await db.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.role, "admin"), eq(t.users.active, true)));
  return rows.map((r) => r.id);
}
