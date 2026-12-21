// Do-not-contact list: unsubscribed / bounced emails and blocked domains. Checked before every send.
// Blocking is global (an unsubscribe stops mail from every user); seeing and removing entries is not.
import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import { isAdmin, type Viewer } from "./scope";

export const domainOfEmail = (email: string) => (email.split("@")[1] || "").toLowerCase().replace(/^www\./, "");

/** Returns why the address may not be emailed, or null. */
export async function isSuppressed(email: string): Promise<string | null> {
  const e = email.trim().toLowerCase();
  const d = domainOfEmail(e);
  const row = await db.query.suppressions.findFirst({
    where: or(and(eq(t.suppressions.kind, "email"), eq(t.suppressions.value, e)), and(eq(t.suppressions.kind, "domain"), eq(t.suppressions.value, d))),
  });
  return row ? `${row.kind === "domain" ? "domain " + row.value : row.value}: ${row.reason}` : null;
}

export async function suppressedSet(emails: string[]): Promise<Set<string>> {
  const list = [...new Set(emails.map((e) => e.trim().toLowerCase()))];
  if (!list.length) return new Set();
  const domains = [...new Set(list.map(domainOfEmail).filter(Boolean))];
  const rows = await db.select().from(t.suppressions).where(or(
    and(eq(t.suppressions.kind, "email"), inArray(t.suppressions.value, list)),
    domains.length ? and(eq(t.suppressions.kind, "domain"), inArray(t.suppressions.value, domains)) : undefined,
  ));
  const emailsBlocked = new Set(rows.filter((r) => r.kind === "email").map((r) => r.value));
  const domainsBlocked = new Set(rows.filter((r) => r.kind === "domain").map((r) => r.value));
  return new Set(list.filter((e) => emailsBlocked.has(e) || domainsBlocked.has(domainOfEmail(e))));
}

/**
 * Entries a user may see and remove: those matching the email or domain of one of their own
 * contacts. No filter for an admin. Entries for other addresses still block mail for everyone.
 */
export function suppressionVisibleTo(v: Viewer): SQL | undefined {
  if (isAdmin(v)) return undefined;
  return sql`EXISTS (SELECT 1 FROM contacts sc WHERE sc.created_by = ${v.id} AND (
    (${t.suppressions.kind} = 'email' AND lower(sc.email) = ${t.suppressions.value})
    OR (${t.suppressions.kind} = 'domain' AND (lower(split_part(sc.email, '@', 2)) = ${t.suppressions.value} OR lower(sc.domain) = ${t.suppressions.value}))))`;
}

export async function suppress(kind: "email" | "domain", value: string, reason: "unsubscribed" | "bounced" | "manual" | "complaint", note = "", x: Executor = db) {
  const v = value.trim().toLowerCase().replace(/^www\./, "");
  if (!v) return;
  await x.insert(t.suppressions).values({ kind, value: v, reason, note }).onConflictDoNothing();
}
