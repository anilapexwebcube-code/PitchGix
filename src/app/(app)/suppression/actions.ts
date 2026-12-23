"use server";
import { and, inArray, sql } from "drizzle-orm";
import { isAdmin, owned, ownerOf } from "@/lib/scope";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { cleanDomain, isEmail } from "@/lib/import-map";
import { suppress, suppressionValue, suppressionVisibleTo } from "@/lib/suppression";
import type { ActionResult } from "@/components/forms";

/** Paste many emails / domains at once (one per line, or separated by commas). */
export async function addSuppressions(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const items = str(f, "values").split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!items.length) throw new Error("Enter at least one email or domain.");
    if (items.length > 5000) throw new Error("At most 5,000 at a time.");
    const note = str(f, "note").slice(0, 300);
    const emails: string[] = [], domains: string[] = [], bad: string[] = [];
    for (const v of items) {
      if (v.includes("@")) (isEmail(v) ? emails : bad).push(v);
      else { const d = cleanDomain(v); (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? domains : bad).push(d || v); }
    }
    if (!emails.length && !domains.length) throw new Error(`Nothing added: none of these is a valid email or domain (${bad.slice(0, 5).join(", ")}${bad.length > 5 ? ", …" : ""}).`);
    for (const e of emails) await suppress("email", e, "manual", note);
    for (const d of domains) await suppress("domain", d, "manual", note);

    // stop anything still queued for them
    const conds = [
      emails.length ? sql`lower(c.email) IN (${sql.join(emails.map((e) => sql`${e}`), sql`, `)})` : null,
      domains.length ? sql`lower(split_part(c.email, '@', 2)) IN (${sql.join(domains.map((d) => sql`${d}`), sql`, `)})` : null,
    ].filter(Boolean);
    // blocking is global, so every user's queued emails to them stop; the count shown is the user's own
    let stopped = 0;
    if (conds.length) {
      const r = await db.execute<{ mine: boolean }>(sql`
        UPDATE enrollments e SET status = 'stopped', status_reason = 'Added to do-not-contact list', next_send_at = NULL
        FROM contacts c, campaigns k WHERE c.id = e.contact_id AND k.id = e.campaign_id AND e.status = 'active' AND (${sql.join(conds as ReturnType<typeof sql>[], sql` OR `)})
        RETURNING (k.owner_id = ${user.id}) AS mine`);
      stopped = isAdmin(user) ? r.rows.length : r.rows.filter((x) => x.mine).length;
    }
    await audit(user.id, "suppression.add", { emails: emails.length, domains: domains.length, values: [...emails, ...domains].map(suppressionValue) });
    return `Added ${emails.length} email(s) and ${domains.length} domain(s).${stopped ? ` Stopped ${stopped} queued campaign contact(s).` : ""}${bad.length ? ` Skipped ${bad.length} invalid: ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? "…" : ""}` : ""}`;
  });
}

export async function removeSuppressions(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const ids = f.getAll("ids").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    if (!ids.length) throw new Error("Select at least one entry.");
    // a member may remove only entries that match their own contacts
    const rows = await db.select().from(t.suppressions).where(and(inArray(t.suppressions.id, ids), suppressionVisibleTo(user)));
    if (!rows.length) throw new Error("Select at least one entry.");
    await db.delete(t.suppressions).where(inArray(t.suppressions.id, rows.map((r) => r.id)));
    // the user's own contacts that were marked unsubscribed/bounced only because of an email entry become active again
    const emails = rows.filter((r) => r.kind === "email").map((r) => r.value);
    if (emails.length) {
      await db.update(t.contacts).set({ status: "active", updatedAt: new Date() })
        .where(and(inArray(sql`lower(${t.contacts.email})`, emails), sql`${t.contacts.status} <> 'active'`, owned(user, ownerOf.contacts)));
    }
    await audit(user.id, "suppression.remove", { values: rows.map((r) => r.value) });
    return `Removed ${rows.length} entr${rows.length === 1 ? "y" : "ies"}. They can be emailed again.`;
  });
}

