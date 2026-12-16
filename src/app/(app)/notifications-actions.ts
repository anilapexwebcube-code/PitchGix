"use server";
// The bell in the top bar: the signed-in user's own notifications only.
import { and, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";

export type NotificationItem = { id: string; kind: string; title: string; body: string; href: string; read: boolean; at: string };
export type NotificationFeed = { unread: number; items: NotificationItem[] };

export async function loadNotifications(): Promise<NotificationFeed> {
  const u = await requireUser({ allowNo2fa: true });
  const [rows, [{ n }]] = await Promise.all([
    db.select().from(t.notifications).where(eq(t.notifications.userId, u.id)).orderBy(desc(t.notifications.createdAt)).limit(30),
    db.select({ n: count() }).from(t.notifications).where(and(eq(t.notifications.userId, u.id), isNull(t.notifications.readAt))),
  ]);
  return {
    unread: Number(n),
    items: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, href: r.href, read: Boolean(r.readAt), at: r.createdAt.toISOString() })),
  };
}

export async function markNotificationRead(id: string): Promise<void> {
  const u = await requireUser({ allowNo2fa: true });
  const nid = z.string().uuid().parse(id);
  await db.update(t.notifications).set({ readAt: new Date() })
    .where(and(eq(t.notifications.id, nid), eq(t.notifications.userId, u.id), isNull(t.notifications.readAt)));
}

export async function markAllNotificationsRead(): Promise<void> {
  const u = await requireUser({ allowNo2fa: true });
  await db.update(t.notifications).set({ readAt: new Date() })
    .where(and(eq(t.notifications.userId, u.id), isNull(t.notifications.readAt)));
}

export async function clearReadNotifications(): Promise<void> {
  const u = await requireUser({ allowNo2fa: true });
  await db.delete(t.notifications).where(and(eq(t.notifications.userId, u.id), isNotNull(t.notifications.readAt)));
}
