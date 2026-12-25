"use server";
import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import type { CampaignKind, CampaignSettings } from "@/db/schema";
import { KINDS } from "@/lib/webmail/shared";
import { audit, requireTool } from "@/lib/auth";
import { bool, run, str } from "@/lib/action";
import { getSettings } from "@/lib/settings";
import { BUILTIN_VARIABLES, htmlToText, render, variableValues } from "@/lib/template";
import { newMessageId } from "@/lib/mail/compose";
import { sendMail } from "@/lib/mail";
import { campaignOwner } from "@/lib/campaign-data";
import { isUuid, owned, type Viewer } from "@/lib/scope";
import type { ActionResult } from "@/components/forms";

const uuid = z.string().regex(/^[0-9a-f-]{36}$/i, "Invalid id");

function readSettings(f: FormData): CampaignSettings {
  const kind = str(f, "kind");
  return {
    ...(kind in KINDS ? { kind: kind as CampaignKind } : {}),
    trackOpens: bool(f, "trackOpens"), trackClicks: bool(f, "trackClicks"), includeUnsubscribe: bool(f, "includeUnsubscribe"),
    stopOnReply: bool(f, "stopOnReply"), stopDomainOnReply: bool(f, "stopDomainOnReply"), stopOnAutoReply: bool(f, "stopOnAutoReply"),
    skipIfInOtherCampaign: bool(f, "skipIfInOtherCampaign"),
  };
}
/** Keeps the ids of mailboxes that belong to `ownerId` (a campaign sends only from its owner's mailboxes). */
async function ownerMailboxIds(ownerId: string | null, ids: readonly unknown[]) {
  const clean = [...new Set(ids.filter(isUuid))];
  if (!clean.length || !ownerId) return [];
  const rows = await db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(and(inArray(t.mailboxes.id, clean), eq(t.mailboxes.ownerId, ownerId)));
  const found = new Set(rows.map((r) => r.id));
  return clean.filter((x) => found.has(x));
}
const readMailboxIds = (f: FormData, ownerId: string | null) => ownerMailboxIds(ownerId, f.getAll("mailboxIds").map(String));

/** The campaign with this id if the user may see it (their own; an admin: any). */
async function ownCampaign(user: Viewer, id: string) {
  if (!isUuid(id)) return undefined;
  return db.query.campaigns.findFirst({ where: and(eq(t.campaigns.id, id), owned(user, t.campaigns.ownerId)) });
}

export async function createCampaign(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  let id = "";
  const res = await run(async () => {
    const name = z.string().min(1, "Give the campaign a name").max(150).parse(str(f, "name"));
    const mailboxIds = await readMailboxIds(f, user.id);
    const [c] = await db.insert(t.campaigns).values({ name, ownerId: user.id, mailboxIds, settings: readSettings(f) }).returning({ id: t.campaigns.id });
    id = c.id;
    const tplId = str(f, "templateId");
    const tpl = isUuid(tplId) ? await db.query.templates.findFirst({ where: and(eq(t.templates.id, tplId), eq(t.templates.createdBy, user.id)) }) : undefined;
    await db.insert(t.campaignSteps).values({ campaignId: id, position: 0, delayMinutes: 0, subject: tpl?.subject ?? "", bodyHtml: tpl?.bodyHtml ?? "" });
    await audit(user.id, "campaign.create", { name });
  });
  if (res?.ok) redirect(`/campaigns/${id}?tab=sequence`);
  return res;
}

export async function updateCampaign(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const name = z.string().min(1, "Give the campaign a name").max(150).parse(str(f, "name"));
    const c = await ownCampaign(user, id);
    if (!c) throw new Error("Campaign not found.");
    const mailboxIds = await readMailboxIds(f, c.ownerId);
    if (c.status === "active" && !mailboxIds.length) throw new Error("An active campaign needs at least one mailbox. Pause it first.");
    await db.update(t.campaigns).set({ name, mailboxIds, settings: readSettings(f), updatedAt: new Date() }).where(eq(t.campaigns.id, id));
    await audit(user.id, "campaign.update", { id });
    return "Saved.";
  });
}

const StepSchema = z.object({
  delayMinutes: z.number().int().min(0).max(60 * 24 * 365),
  subject: z.string().max(300),
  bodyHtml: z.string().max(200_000),
});

export async function saveSequence(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const steps = z.array(StepSchema).min(1, "Keep at least one email").max(20, "At most 20 steps").parse(JSON.parse(String(f.get("steps") || "[]")));
    if (steps.some((s) => !htmlToText(s.bodyHtml).trim())) throw new Error("Every step needs a body.");
    if (!(await ownCampaign(user, id))) throw new Error("Campaign not found.");
    await db.transaction(async (tx) => {
      const [c] = await tx.select({ status: t.campaigns.status }).from(t.campaigns).where(eq(t.campaigns.id, id));
      if (!c) throw new Error("Campaign not found.");
      if (c.status === "active" && !steps[0].subject.trim()) throw new Error("This campaign is running, so the first email needs a subject. Add one, or pause the campaign first.");
      await tx.delete(t.campaignSteps).where(eq(t.campaignSteps.campaignId, id));
      await tx.insert(t.campaignSteps).values(steps.map((s, i) => ({ campaignId: id, position: i, delayMinutes: i === 0 ? 0 : s.delayMinutes, subject: s.subject.trim(), bodyHtml: s.bodyHtml })));
      // contacts that finished the old sequence but now have a new step continue with it
      await tx.execute(sql`
        UPDATE enrollments e SET status = 'active', status_reason = '',
          next_send_at = coalesce(e.last_sent_at, now()) + make_interval(mins => (SELECT delay_minutes FROM campaign_steps s WHERE s.campaign_id = e.campaign_id AND s.position = e.next_step))
        WHERE e.campaign_id = ${id} AND e.status = 'completed' AND e.next_step < ${steps.length}`);
      await tx.update(t.campaigns).set({ updatedAt: new Date() }).where(eq(t.campaigns.id, id));
    });
    await audit(user.id, "campaign.sequence", { id, steps: steps.length });
    return "Sequence saved.";
  });
}

/** Adds every emailable contact of a list. Reports exactly why the others were skipped. */
export async function addContactsFromList(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const listId = uuid.parse(str(f, "listId"));
    const c = await ownCampaign(user, id);
    if (!c) throw new Error("Campaign not found.");
    if (c.status === "completed") throw new Error("This campaign is completed. Duplicate it to email more contacts.");
    // the list and its contacts must be the campaign owner's (also when an admin adds them)
    const owner = campaignOwner(c).id;
    const [list] = await db.select({ id: t.lists.id }).from(t.lists).where(and(eq(t.lists.id, listId), eq(t.lists.createdBy, owner))).limit(1);
    if (!list) throw new Error("List not found.");
    const r = await db.execute<{ total: number; inactive: number; suppressed: number; already: number; other: number; added: number }>(sql`
      WITH src AS (
        SELECT ct.id, ct.status, lower(ct.email) AS email, lower(split_part(ct.email, '@', 2)) AS dom
        FROM list_contacts lc JOIN contacts ct ON ct.id = lc.contact_id WHERE lc.list_id = ${listId} AND ct.created_by = ${owner}
      ), flagged AS (
        SELECT s.*,
          s.status <> 'active' AS inactive,
          EXISTS (SELECT 1 FROM suppressions x WHERE (x.kind = 'email' AND x.value = s.email) OR (x.kind = 'domain' AND x.value = s.dom)) AS suppressed,
          EXISTS (SELECT 1 FROM enrollments e WHERE e.campaign_id = ${id} AND e.contact_id = s.id) AS already,
          ${c.settings.skipIfInOtherCampaign
            ? sql`EXISTS (SELECT 1 FROM enrollments e WHERE e.contact_id = s.id AND e.campaign_id <> ${id} AND e.status = 'active')`
            : sql`false`} AS other
        FROM src s
      ), ins AS (
        INSERT INTO enrollments (campaign_id, contact_id, status, next_send_at)
        SELECT ${id}, id, 'active', now() FROM flagged WHERE NOT (inactive OR suppressed OR already OR other)
        ON CONFLICT DO NOTHING RETURNING 1
      )
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE inactive)::int AS inactive,
        count(*) FILTER (WHERE NOT inactive AND suppressed)::int AS suppressed,
        count(*) FILTER (WHERE NOT inactive AND NOT suppressed AND already)::int AS already,
        count(*) FILTER (WHERE NOT inactive AND NOT suppressed AND NOT already AND other)::int AS other,
        (SELECT count(*) FROM ins)::int AS added
      FROM flagged`);
    const s = r.rows[0];
    await audit(user.id, "campaign.add-contacts", { id, listId, added: s.added });
    const skipped = [
      s.already && `${s.already} already in this campaign`,
      s.suppressed && `${s.suppressed} on the do-not-contact list`,
      s.inactive && `${s.inactive} unsubscribed/bounced`,
      s.other && `${s.other} active in another campaign`,
    ].filter(Boolean);
    return `Added ${s.added} of ${s.total} contacts.${skipped.length ? " Skipped: " + skipped.join(", ") + "." : ""}`;
  });
}

export async function enrollmentBulk(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const ids = f.getAll("ids").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    if (!ids.length) throw new Error("Select at least one contact.");
    if (!(await ownCampaign(user, id))) throw new Error("Campaign not found.");
    const where = and(eq(t.enrollments.campaignId, id), inArray(t.enrollments.id, ids));
    const op = str(f, "op");
    if (op === "stop") {
      await db.update(t.enrollments).set({ status: "stopped", statusReason: "Stopped by hand", nextSendAt: null }).where(and(where, eq(t.enrollments.status, "active")));
    } else if (op === "resume") {
      // continue where they left off (failed / stopped / skipped), unless they replied, bounced or unsubscribed
      await db.execute(sql`
        UPDATE enrollments SET status = 'active', status_reason = '', attempts = 0, next_send_at = now()
        WHERE campaign_id = ${id} AND id IN (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})
          AND status IN ('stopped', 'failed', 'skipped')
          AND next_step < (SELECT count(*) FROM campaign_steps s WHERE s.campaign_id = ${id})`);
    } else if (op === "remove") {
      await db.delete(t.enrollments).where(where);
    } else throw new Error("Unknown action.");
    await audit(user.id, `campaign.enrollments.${op}`, { id, count: ids.length });
    return `Done for ${ids.length} contact(s).`;
  });
}

export async function setCampaignStatus(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const to = str(f, "status");
    const c = await ownCampaign(user, id);
    if (!c) throw new Error("Campaign not found.");
    if (to === "paused") {
      await db.update(t.campaigns).set({ status: "paused", updatedAt: new Date() }).where(eq(t.campaigns.id, id));
      await audit(user.id, "campaign.pause", { id });
      return "Paused. Nothing more is sent until you resume.";
    }
    if (to !== "active") throw new Error("Unknown status.");
    // pre-flight checks
    const steps = await db.select().from(t.campaignSteps).where(eq(t.campaignSteps.campaignId, id)).orderBy(asc(t.campaignSteps.position));
    if (!steps.length) throw new Error("Add at least one email to the sequence.");
    if (!steps[0].subject.trim()) throw new Error("The first email needs a subject.");
    // a campaign sends only from its owner's mailboxes: drop any other (left from before mailboxes were private)
    const mailboxIds = await ownerMailboxIds(c.ownerId, c.mailboxIds);
    const mbs = mailboxIds.length ? await db.select().from(t.mailboxes).where(inArray(t.mailboxes.id, mailboxIds)) : [];
    if (!mbs.some((m) => m.status === "active")) throw new Error("Pick at least one active mailbox in the campaign settings.");
    // ... and only to its owner's contacts
    await db.update(t.enrollments).set({ status: "skipped", statusReason: "Contact belongs to another user", nextSendAt: null })
      .where(and(eq(t.enrollments.campaignId, id), eq(t.enrollments.status, "active"),
        sql`NOT EXISTS (SELECT 1 FROM contacts ct WHERE ct.id = ${t.enrollments.contactId} AND ct.created_by = ${campaignOwner(c).id})`));
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.enrollments).where(and(eq(t.enrollments.campaignId, id), eq(t.enrollments.status, "active")));
    if (!n) throw new Error("Add contacts first (Contacts tab).");
    await db.update(t.campaigns).set({ status: "active", mailboxIds, startedAt: c.startedAt ?? new Date(), updatedAt: new Date() }).where(eq(t.campaigns.id, id));
    // wake the mailboxes so sending starts on the next worker tick
    await db.update(t.mailboxes).set({ nextSendAt: null }).where(and(inArray(t.mailboxes.id, mailboxIds), eq(t.mailboxes.status, "active")));
    await audit(user.id, c.status === "draft" ? "campaign.start" : "campaign.resume", { id });
    return c.status === "draft"
      ? `Started. ${n} contacts queued - each mailbox sends within its window, daily limit and gaps. The worker process must be running.`
      : "Resumed.";
  });
}

export async function deleteCampaign(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  const res = await run(async () => {
    const id = uuid.parse(str(f, "id"));
    if (!(await ownCampaign(user, id))) throw new Error("Campaign not found.");
    await db.delete(t.campaigns).where(eq(t.campaigns.id, id));
    await audit(user.id, "campaign.delete", { id });
  });
  if (res?.ok) redirect("/campaigns");
  return res;
}

export async function duplicateCampaign(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  let newId = "";
  const res = await run(async () => {
    const src = await ownCampaign(user, uuid.parse(str(f, "id")));
    if (!src) throw new Error("Campaign not found.");
    const steps = await db.select().from(t.campaignSteps).where(eq(t.campaignSteps.campaignId, src.id));
    // the copy is the user's own, so it keeps only the mailboxes that are theirs
    const mailboxIds = await ownerMailboxIds(user.id, src.mailboxIds);
    const [c] = await db.insert(t.campaigns).values({ name: `${src.name} (copy)`, ownerId: user.id, mailboxIds, settings: src.settings }).returning({ id: t.campaigns.id });
    newId = c.id;
    if (steps.length) await db.insert(t.campaignSteps).values(steps.map((s) => ({ campaignId: newId, position: s.position, delayMinutes: s.delayMinutes, subject: s.subject, bodyHtml: s.bodyHtml })));
  });
  if (res?.ok) redirect(`/campaigns/${newId}?tab=sequence`);
  return res;
}

/** Sends one step to any address, rendered for a real or sample contact. No tracking, nothing recorded. */
export async function sendStepTest(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const position = Number(str(f, "position")) || 0;
    const to = z.email("Enter a valid address").parse(str(f, "to"));
    const c = await ownCampaign(user, id);
    if (!c) throw new Error("Campaign not found.");
    const owner = campaignOwner(c).id;
    const mbId = str(f, "mailboxId") || c.mailboxIds[0];
    if (!mbId) throw new Error("Pick a mailbox for this campaign first.");
    // only a mailbox and a contact of the campaign owner
    const mb = isUuid(mbId) ? await db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, mbId), eq(t.mailboxes.ownerId, owner)) }) : undefined;
    if (!mb) throw new Error("Mailbox not found.");
    const steps = await db.select().from(t.campaignSteps).where(eq(t.campaignSteps.campaignId, id)).orderBy(asc(t.campaignSteps.position));
    const step = steps.find((s) => s.position === position);
    if (!step) throw new Error("Save the sequence first.");
    const contactId = str(f, "contactId");
    const contact = isUuid(contactId) ? await db.query.contacts.findFirst({ where: and(eq(t.contacts.id, contactId), eq(t.contacts.createdBy, owner)) }) : undefined;
    if (contactId && !contact) throw new Error("Contact not found.");
    const sender = { name: mb.fromName, email: mb.email };
    const senderVals = variableValues({ email: "" }, sender);
    const values = contact ? variableValues(contact, sender) : {
      ...Object.fromEntries(BUILTIN_VARIABLES.map((v) => [v.key, v.sample])),
      sender_name: senderVals.sender_name, sender_first_name: senderVals.sender_first_name, sender_email: senderVals.sender_email,
    };
    const seed = `test:${position}`;
    const subjSrc = step.subject.trim() || steps[0]?.subject || "";
    const subj = render(subjSrc, values, { html: false, seed });
    const body = render(step.bodyHtml, values, { html: true, seed });
    const missing = [...new Set([...subj.missing, ...body.missing])];
    if (missing.length) throw new Error(`No value for ${missing.map((m) => `{{${m}}}`).join(", ")}${contact ? ` for ${contact.email}` : " in the sample data"}. Add a fallback like {{${missing[0]}|there}}.`);
    const settings = await getSettings();
    let html = body.text + (mb.signatureHtml.trim() ? `<div>${mb.signatureHtml}</div>` : "");
    if (c.settings.includeUnsubscribe) {
      const addr = [settings.companyName, settings.companyAddress].filter((x) => x.trim()).join(", ");
      html += `<p style="font-size:12px;color:#888;margin-top:24px">${settings.unsubscribeHtml.replace(/\{\{\s*unsubscribe_url\s*\}\}/g, "#test-unsubscribe-link")}${addr ? "<br>" + addr.replace(/</g, "&lt;") : ""}</p>`;
    }
    const finalHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">${html}</div>`;
    await sendMail(mb, {
      from: { name: mb.fromName, email: mb.email }, to: { email: to }, replyTo: mb.replyTo,
      subject: `[Test] ${(step.subject.trim() || position === 0) ? subj.text : "Re: " + subj.text}`, html: finalHtml, text: htmlToText(finalHtml),
      messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {},
    });
    await audit(user.id, "campaign.test-send", { id, position, to });
    return `Step ${position + 1} sent to ${to} from ${mb.email} (no tracking in tests).`;
  });
}
