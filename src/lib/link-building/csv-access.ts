// Who may download My Links as a CSV file: admins always, anyone else only after an admin allowed it on the Team page.
import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, t } from "@/db";
import { isAdmin, type Viewer } from "@/lib/scope";

// One row in `settings` per person who may, like their other choices (lib/notify.ts). No row = not allowed.
const PREFIX = "links-csv:user:", keyOf = (userId: string) => PREFIX + userId;

export async function mayDownloadLinks(user: Viewer): Promise<boolean> {
  return isAdmin(user) || (await db.$count(t.settings, eq(t.settings.key, keyOf(user.id)))) > 0;
}

/** Those of these users an admin allowed it. */
export async function linkDownloaders(userIds: string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const rows = await db.select({ key: t.settings.key }).from(t.settings).where(inArray(t.settings.key, userIds.map(keyOf)));
  return new Set(rows.map((r) => r.key.slice(PREFIX.length)));
}

/** Only for an admin's action: the caller checks that. */
export async function allowLinkDownload(userId: string, allowed: boolean): Promise<void> {
  if (allowed) await db.insert(t.settings).values({ key: keyOf(userId), value: { allowed: true } }).onConflictDoNothing();
  else await db.delete(t.settings).where(eq(t.settings.key, keyOf(userId)));
}
