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

/** How a blocked address or domain is written in the list. */
export const suppressionValue = (value: string) => value.trim().toLowerCase().replace(/^www\./, "");

/**
 * Who blocked each entry by hand (id, user_id), from the audit log: the first entry that names it after it was added.
 * Unsubscribes and bounces have no user, and entries blocked before the log kept the addresses have none either.
 */
export const blockedBy = sql`(
  SELECT DISTINCT ON (s.id) s.id, al.user_id
  FROM audit_log al
  CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(al.details->'values') = 'array' THEN al.details->'values' ELSE '[]'::jsonb END) AS v(value)
  JOIN suppressions s ON s.value = v.value AND s.reason = 'manual' AND al.created_at >= s.created_at
  WHERE al.action IN ('suppression.add', 'contacts.suppress')
  ORDER BY s.id, al.created_at)`;

export async function suppress(kind: "email" | "domain", value: string, reason: "unsubscribed" | "bounced" | "manual" | "complaint", note = "", x: Executor = db) {
  const v = suppressionValue(value);
  if (!v) return;
  await x.insert(t.suppressions).values({ kind, value: v, reason, note }).onConflictDoNothing();
}
