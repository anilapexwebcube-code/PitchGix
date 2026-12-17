// Do-not-contact list: unsubscribed / bounced emails and blocked domains. Checked before every send.
import { and, eq, inArray, or } from "drizzle-orm";
import { db, t, type Executor } from "@/db";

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

export async function suppress(kind: "email" | "domain", value: string, reason: "unsubscribed" | "bounced" | "manual" | "complaint", note = "", x: Executor = db) {
  const v = value.trim().toLowerCase().replace(/^www\./, "");
  if (!v) return;
  await x.insert(t.suppressions).values({ kind, value: v, reason, note }).onConflictDoNothing();
}
