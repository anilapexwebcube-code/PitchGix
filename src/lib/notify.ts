// In-app notifications: the bell in the top bar. Sending one never breaks the action that caused it.
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import type { NotificationKind } from "@/db/schema";
import { readPrefs, wants, type NotifyPrefs } from "./notify-prefs";

export type NotifyInput = { kind: NotificationKind; title: string; body?: string; href?: string };

// A person's choices are one row in `settings`, like their theme (lib/look/store.ts).
const prefsKey = (userId: string) => `notify:user:${userId}`;

export async function notifyPrefsOf(userId: string): Promise<NotifyPrefs> {
  const [r] = await db.select({ v: t.settings.value }).from(t.settings).where(eq(t.settings.key, prefsKey(userId)));
  return readPrefs(r?.v);
}

export async function saveNotifyPrefs(userId: string, value: NotifyPrefs): Promise<void> {
  await db.insert(t.settings).values({ key: prefsKey(userId), value })
    .onConflictDoUpdate({ target: t.settings.key, set: { value, updatedAt: new Date() } });
}

/** The users who want this kind. When the choices cannot be read everyone gets it: one too many beats one lost. */
export async function whoWants(ids: string[], kind: NotificationKind, tx: Executor = db): Promise<string[]> {
  try {
    const rows = await tx.select({ key: t.settings.key, v: t.settings.value }).from(t.settings).where(inArray(t.settings.key, ids.map(prefsKey)));
    const saved = new Map(rows.map((r) => [r.key, r.v]));
    return ids.filter((id) => wants(readPrefs(saved.get(prefsKey(id))), kind));
  } catch (e) {
    console.error("[notify] choices not read", e);
    return ids;
  }
}

/** Notify these users (duplicates, empty and inactive users are skipped, and those who switched this kind off). `tx`: the open transaction of what caused it, so nobody is told of something that did not happen. */
export async function notify(userIds: (string | null | undefined)[], n: NotifyInput, tx: Executor = db): Promise<void> {
  try {
    const ids = [...new Set(userIds.filter((x): x is string => Boolean(x)))];
    if (!ids.length) return;
    const active = await tx.select({ id: t.users.id }).from(t.users).where(and(inArray(t.users.id, ids), eq(t.users.active, true)));
    const to = active.length ? await whoWants(active.map((u) => u.id), n.kind, tx) : [];
    if (!to.length) return;
    await tx.insert(t.notifications).values(to.map((userId) => ({
      userId, kind: n.kind, title: n.title.slice(0, 200), body: (n.body ?? "").slice(0, 500), href: n.href ?? "",
    })));
  } catch (e) {
    console.error("[notify] failed", e);
  }
}

/** Every active admin: the fallback when nobody owns the thing. */
export async function adminIds(tx: Executor = db): Promise<string[]> {
  const rows = await tx.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.role, "admin"), eq(t.users.active, true)));
  return rows.map((r) => r.id);
}
