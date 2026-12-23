"use server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { isUuid, owned, ownedIds, ownerOf, type Viewer } from "@/lib/scope";
import { run, str } from "@/lib/action";
import { cleanDomain, isEmail, type ImportRow } from "@/lib/import-map";
import { domainOfEmail, suppressedSet, suppress, suppressionValue } from "@/lib/suppression";
import { checkDomains } from "@/lib/email-check";
import type { ActionResult } from "@/components/forms";

const RowSchema = z.object({
  email: z.string().refine(isEmail, "invalid email"),
  firstName: z.string().max(100), lastName: z.string().max(100), domain: z.string().max(255), website: z.string().max(500),
  company: z.string().max(200), contactPage: z.string().max(500), phone: z.string().max(60), notes: z.string().max(2000),
  custom: z.record(z.string(), z.string()),
});

/**
 * A list the viewer may change, or an error. Contacts linked to a list must have the list's owner,
 * so `forOwner` (the owner of the contacts being added) must match it.
 */
async function listFor(user: Viewer, listId: string, forOwner?: string): Promise<{ id: string; createdBy: string | null }> {
  if (!isUuid(listId)) throw new Error("List not found.");
  const [l] = await db.select({ id: t.lists.id, createdBy: t.lists.createdBy }).from(t.lists)
    .where(and(eq(t.lists.id, listId), owned(user, ownerOf.lists))).limit(1);
  if (!l) throw new Error("List not found.");
  if (forOwner !== undefined && l.createdBy !== forOwner) throw new Error("That list belongs to someone else. Pick one of your own lists.");
  return l;
}

export type ImportChunkResult = { ok: boolean; error?: string; created: number; updated: number; suppressed: number; noMailServer: number; listId?: string };

/** Imports one chunk (≤ 500 rows). New contacts are created; existing ones only get their empty fields filled. */
export async function importChunk(input: { rows: ImportRow[]; listId?: string; newListName?: string; tags?: string[]; source?: string }): Promise<ImportChunkResult> {
  const user = await requireTool("outreach");
  try {
    if (input.rows.length > 500) throw new Error("Send at most 500 rows per chunk.");
    const rows = z.array(RowSchema).parse(input.rows);
    // imported contacts are the importer's own, so the list must be too
    let listId = input.listId ? (await listFor(user, input.listId, user.id)).id : undefined;
    if (!listId && input.newListName?.trim()) {
      const [l] = await db.insert(t.lists).values({ name: input.newListName.trim().slice(0, 120), createdBy: user.id }).returning({ id: t.lists.id });
      listId = l.id;
    }
    const tags = (input.tags || []).map((x) => x.trim()).filter(Boolean).slice(0, 20);
    if (!rows.length) return { ok: true, created: 0, updated: 0, suppressed: 0, noMailServer: 0, listId };

    const values = rows.map((r) => sql`(${r.email}, ${r.firstName}, ${r.lastName}, ${cleanDomain(r.domain)}, ${r.website}, ${r.company}, ${r.contactPage}, ${r.phone}, ${r.notes}, ${JSON.stringify(r.custom)}::jsonb, ${JSON.stringify(tags)}::jsonb, ${input.source || "import"}, ${user.id}::uuid)`);
    const res = await db.execute<{ id: string; inserted: boolean }>(sql`
      INSERT INTO contacts (email, first_name, last_name, domain, website, company, contact_page, phone, notes, custom, tags, source, created_by)
      VALUES ${sql.join(values, sql`, `)}
      ON CONFLICT (created_by, (lower(email))) DO UPDATE SET
        first_name = CASE WHEN contacts.first_name = '' THEN EXCLUDED.first_name ELSE contacts.first_name END,
        last_name = CASE WHEN contacts.last_name = '' THEN EXCLUDED.last_name ELSE contacts.last_name END,
        domain = CASE WHEN contacts.domain = '' THEN EXCLUDED.domain ELSE contacts.domain END,
        website = CASE WHEN contacts.website = '' THEN EXCLUDED.website ELSE contacts.website END,
        company = CASE WHEN contacts.company = '' THEN EXCLUDED.company ELSE contacts.company END,
        contact_page = CASE WHEN contacts.contact_page = '' THEN EXCLUDED.contact_page ELSE contacts.contact_page END,
        phone = CASE WHEN contacts.phone = '' THEN EXCLUDED.phone ELSE contacts.phone END,
        custom = EXCLUDED.custom || contacts.custom,
        tags = (SELECT coalesce(jsonb_agg(DISTINCT x), '[]'::jsonb) FROM jsonb_array_elements(contacts.tags || EXCLUDED.tags) x),
        updated_at = now()
      RETURNING id, (xmax = 0) AS inserted`);
    const ids = res.rows.map((r) => r.id);
    if (listId && ids.length) {
      await db.insert(t.listContacts).values(ids.map((contactId) => ({ listId: listId!, contactId }))).onConflictDoNothing();
    }
    const blocked = await suppressedSet(rows.map((r) => r.email));
    const created = res.rows.filter((r) => r.inserted).length;
    const noMailServer = await markNoMailServer(ids);
    await audit(user.id, "contacts.import", { rows: rows.length, created, listId });
    return { ok: true, created, updated: res.rows.length - created, suppressed: blocked.size, noMailServer, listId };
  } catch (e) {
    return { ok: false, error: e instanceof z.ZodError ? "Some rows are not valid: " + e.issues.slice(0, 3).map((i) => i.message).join("; ") : (e as Error).message, created: 0, updated: 0, suppressed: 0, noMailServer: 0 };
  }
}

const ContactForm = z.object({
  email: z.string().transform((s) => s.trim().toLowerCase()).refine(isEmail, "Enter a valid email"),
  firstName: z.string().max(100), lastName: z.string().max(100), domain: z.string().max(255), website: z.string().max(500),
  company: z.string().max(200), contactPage: z.string().max(500), phone: z.string().max(60), notes: z.string().max(5000),
});
const readContact = (f: FormData) => ContactForm.parse({
  email: str(f, "email"), firstName: str(f, "firstName"), lastName: str(f, "lastName"), domain: cleanDomain(str(f, "domain")),
  website: str(f, "website"), company: str(f, "company"), contactPage: str(f, "contactPage"), phone: str(f, "phone"), notes: str(f, "notes"),
});
function readCustom(f: FormData) {
  const out: Record<string, string> = {};
  const keys = f.getAll("customKey").map(String), vals = f.getAll("customValue").map(String);
  keys.forEach((k, i) => { const key = k.trim(); if (key) out[key.slice(0, 60)] = (vals[i] || "").trim().slice(0, 2000); });
  return out;
}

export async function saveContact(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const v = readContact(f);
    const id = str(f, "id");
    const tags = str(f, "tags").split(",").map((x) => x.trim()).filter(Boolean);
    const domain = v.domain || v.email.split("@")[1];
    if (id) {
      if (!isUuid(id)) throw new Error("Contact not found.");
      const done = await db.update(t.contacts).set({ ...v, domain, tags, custom: readCustom(f), updatedAt: new Date() })
        .where(and(eq(t.contacts.id, id), owned(user, ownerOf.contacts))).returning({ id: t.contacts.id });
      if (!done.length) throw new Error("Contact not found.");
      await audit(user.id, "contact.update", { email: v.email });
      return "Saved.";
    }
    // emails are unique per owner: a new contact is always the current user's own
    const exists = await db.query.contacts.findFirst({ where: and(eq(sql`lower(${t.contacts.email})`, v.email), eq(t.contacts.createdBy, user.id)) });
    if (exists) throw new Error("A contact with this email already exists.");
    const listId = str(f, "listId") ? (await listFor(user, str(f, "listId"), user.id)).id : "";
    const [c] = await db.insert(t.contacts).values({ ...v, domain, tags, custom: readCustom(f), source: "manual", createdBy: user.id }).returning({ id: t.contacts.id });
    if (listId) await db.insert(t.listContacts).values({ listId, contactId: c.id }).onConflictDoNothing();
    await audit(user.id, "contact.create", { email: v.email });
    return "Contact added.";
  });
}

export async function bulkContacts(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    // only the viewer's own contacts (an admin: anyone's); ids of other people's contacts are dropped
    const ids = await ownedIds(user, "contacts", f.getAll("ids").map(String));
    if (!ids.length) throw new Error("Select at least one contact.");
    const op = str(f, "op");
    if (op === "add-to-list") {
      if (!str(f, "listId")) throw new Error("Pick a list.");
      const list = await listFor(user, str(f, "listId"));
      // a list holds only contacts of the list's owner
      const same = list.createdBy
        ? (await db.select({ id: t.contacts.id }).from(t.contacts).where(and(inArray(t.contacts.id, ids), eq(t.contacts.createdBy, list.createdBy)))).map((r) => r.id)
        : [];
      if (!same.length) throw new Error("These contacts and the list belong to different people.");
      await db.insert(t.listContacts).values(same.map((contactId) => ({ listId: list.id, contactId }))).onConflictDoNothing();
      const skipped = ids.length - same.length;
      return `${same.length} contact(s) added to the list.${skipped ? ` ${skipped} skipped: they belong to someone else.` : ""}`;
    }
    if (op === "remove-from-list") {
      const listId = (await listFor(user, str(f, "listId"))).id;
      await db.delete(t.listContacts).where(and(eq(t.listContacts.listId, listId), inArray(t.listContacts.contactId, ids)));
      return `${ids.length} contact(s) removed from the list.`;
    }
    if (op === "suppress") {
      const rows = await db.select({ email: t.contacts.email }).from(t.contacts).where(inArray(t.contacts.id, ids));
      for (const r of rows) await suppress("email", r.email, "manual", "Added from contacts");
      await db.update(t.enrollments).set({ status: "stopped", statusReason: "Added to do-not-contact list", nextSendAt: null })
        .where(and(inArray(t.enrollments.contactId, ids), eq(t.enrollments.status, "active")));
      await audit(user.id, "contacts.suppress", { count: ids.length, values: rows.map((r) => suppressionValue(r.email)) });
      return `${ids.length} contact(s) added to the do-not-contact list.`;
    }
    if (op === "check-mx") {
      const n = await markNoMailServer(ids);
      return n ? `${n} contact(s) have no mail server on their domain and were marked invalid.` : "Every selected contact's domain accepts email.";
    }
    if (op === "delete") {
      await db.delete(t.contacts).where(inArray(t.contacts.id, ids));
      await audit(user.id, "contacts.delete", { count: ids.length });
      return `${ids.length} contact(s) deleted.`;
    }
    throw new Error("Unknown action.");
  });
}

export async function createList(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const name = z.string().min(1, "Enter a name").max(120).parse(str(f, "name"));
    await db.insert(t.lists).values({ name, description: str(f, "description").slice(0, 500), createdBy: user.id });
    return `List "${name}" created.`;
  });
}

export async function deleteList(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = str(f, "id");
    const done = isUuid(id) ? await db.delete(t.lists).where(and(eq(t.lists.id, id), owned(user, ownerOf.lists))).returning({ id: t.lists.id }) : [];
    if (!done.length) throw new Error("List not found.");
    await audit(user.id, "list.delete", { id: str(f, "id") });
    return "List deleted. Its contacts were kept.";
  });
}

/** Marks active contacts whose email domain has no mail server as "invalid" (emailing them would only bounce). */
async function markNoMailServer(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const rows = await db.select({ id: t.contacts.id, email: t.contacts.email }).from(t.contacts)
    .where(and(inArray(t.contacts.id, ids), eq(t.contacts.status, "active")));
  const result = await checkDomains(rows.map((r) => domainOfEmail(r.email)));
  const bad = rows.filter((r) => result.get(domainOfEmail(r.email)) === "no").map((r) => r.id);
  if (bad.length) {
    await db.update(t.contacts).set({ status: "invalid", updatedAt: new Date() }).where(inArray(t.contacts.id, bad));
    await db.update(t.enrollments).set({ status: "stopped", statusReason: "Email domain has no mail server", nextSendAt: null })
      .where(and(inArray(t.enrollments.contactId, bad), eq(t.enrollments.status, "active")));
  }
  return bad.length;
}
