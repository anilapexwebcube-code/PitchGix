"use server";
// Conversations, labels and drafts of the inbox. Every action works only on what the signed-in user owns.
import { after } from "next/server";
import { z } from "zod";
import { audit, requireTool } from "@/lib/auth";
import { run } from "@/lib/action";
import { actOnThreads, deleteLabel, labelThreads, saveLabel, snoozeThreads } from "@/lib/webmail/threads";
import { deleteDrafts, openDraft, queueDraft, saveDraft } from "@/lib/webmail/drafts";
import { copyFiles, sentFiles, draftFiles } from "@/lib/webmail/files";
import type { CampaignKind } from "@/db/schema";
import { KINDS, MAX_FOLLOW, spamView, type SpamView } from "@/lib/webmail/shared";
import { planBulk, startBulk, type BulkPlan } from "@/lib/webmail/bulk";
import { spamTest, startSpamTest } from "@/lib/webmail/spam-test";
import { feedsOf, pushMine, switchFeed, type Feed } from "@/lib/webmail/box";
import { checkMail } from "@/lib/webmail/check";
import { originalOf, originalPeople, showOriginal, type Original } from "@/lib/webmail/original";
import { findSource } from "@/lib/webmail/source";
import { AI_JOBS, writeWithAi, type AiJob } from "@/lib/webmail/write-ai";
import { mailReady } from "@/lib/webmail/ready";
import { NEW_OPTIONS, UNDO_SECONDS, type Draft, type ThreadAct } from "@/lib/webmail/shared";
import type { ActionResult } from "@/components/forms";

const Ids = z.array(z.string().max(60)).min(1).max(200);
const Act = z.enum(["archive", "inbox", "trash", "restore", "spam", "notspam", "star", "unstar", "important", "notimportant", "read", "unread", "unsnooze"]);
const When = z.string().max(40).transform((s) => new Date(s));

export async function threadAction(ids: string[], act: ThreadAct): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => { await actOnThreads(user.id, Ids.parse(ids), Act.parse(act)); after(() => pushMine(user.id)); }); // then the mailbox itself
}
export async function snoozeAction(ids: string[], until: string): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => { await snoozeThreads(user.id, Ids.parse(ids), When.parse(until)); after(() => pushMine(user.id)); });
}
export async function labelAction(ids: string[], labelId: string, on: boolean): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => { await labelThreads(user.id, Ids.parse(ids), String(labelId), on === true); after(() => pushMine(user.id)); });
}
const LabelInput = z.object({ id: z.string().max(60).optional(), name: z.string().max(200), color: z.string().max(20) });
/** Saves a label, and puts it on `ids` when it is made from the label menu. */
export async function saveLabelAction(input: z.infer<typeof LabelInput>, ids: string[] = []): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const l = await saveLabel(user.id, LabelInput.parse(input));
    if (ids.length) { await labelThreads(user.id, Ids.parse(ids), l.id, true); after(() => pushMine(user.id)); }
  });
}
export async function deleteLabelAction(id: string): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(() => deleteLabel(user.id, String(id)));
}

// ---------- all mail of a mailbox ----------

export async function allMailAction(mailboxId: string, on: boolean): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const email = await switchFeed(user.id, String(mailboxId), on === true);
    await audit(user.id, on ? "inbox.all-mail.on" : "inbox.all-mail.off", { email });
    return on ? `All mail of ${email} is being read. The newest comes first.` : `The mail of ${email} was removed here. Nothing changed in the mailbox itself.`;
  });
}

/** While the inbox is open: looks for new mail now, and goes on with older mail. */
export async function checkMailAction(): Promise<{ changed: boolean; more: boolean; feeds: Feed[] }> {
  const user = await requireTool("outreach");
  const { found, more } = await checkMail(user.id);
  return { changed: found > 0, more, feeds: await feedsOf(user.id) };
}

// ---------- drafts ----------

const Line = z.string().max(5000, "Too many addresses");
const DraftInput = z.object({
  id: z.uuid(), mailboxId: z.string().max(60), to: z.string().max(200_000, "Too many addresses. Put these people on a list instead."), cc: Line, bcc: Line, subject: z.string().max(300, "Make it shorter than 300 characters"), html: z.string().max(400_000, "The message is too long"),
  options: z.object({
    mode: z.enum(["new", "reply", "forward"]), source: z.object({ kind: z.enum(["in", "out", "box"]), id: z.uuid() }).optional(), signature: z.boolean(), plain: z.boolean(), used: z.array(z.string().max(60)).max(20), track: z.boolean().optional(), from: z.uuid().optional(), quoted: z.boolean().optional(),
    bulk: z.object({
      kind: z.enum(Object.keys(KINDS) as [CampaignKind, ...CampaignKind[]]), lists: z.array(z.uuid()).max(50), mailboxes: z.array(z.uuid()).max(50), unsubscribe: z.boolean(),
      follow: z.array(z.object({ days: z.number().int().min(1, "A follow-up goes out after 1 day at the earliest").max(60, "A follow-up goes out within 60 days"), text: z.string().max(20_000) })).max(MAX_FOLLOW),
    }).optional(),
  }),
});
export type DraftSave = z.infer<typeof DraftInput>;
type Plain<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** For what runs while someone types: no page is refreshed, and a database error never shows its text. */
async function quiet<T extends object>(what: string, fn: () => Promise<T>): Promise<Plain<T>> {
  try { return { ok: true, ...(await fn()) }; }
  catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0].message };
    const internal = /^failed query/i.test((e as Error).message || "") || e instanceof TypeError;
    if (internal) console.error(`[mail] ${what}`, e);
    return { ok: false, error: internal ? "Something went wrong on the server. Try again." : (e as Error).message };
  }
}

export async function saveDraftAction(input: DraftSave): Promise<Plain> {
  const user = await requireTool("outreach");
  return quiet("save draft", async () => { await saveDraft(user.id, DraftInput.parse(input)); return {}; });
}
export async function openDraftAction(id: string): Promise<Draft | null> {
  return openDraft((await requireTool("outreach")).id, String(id)).catch((e) => { console.error("[drafts] open", e); return null; });
}
export async function deleteDraftsAction(ids: string[]): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => { await deleteDrafts(user.id, Ids.parse(ids)); after(() => pushMine(user.id)); });
}

/** Saves and puts the email in line: at `sendAt`, or in a few seconds, in which Send can still be undone. */
export async function queueDraftAction(input: DraftSave, sendAt?: string): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const o = DraftInput.parse(input), planned = typeof sendAt === "string";
    await saveDraft(user.id, o);
    // the browser sends it when the undo time is over; the engine takes over when the browser was closed
    await queueDraft(user.id, o.id, planned ? When.parse(sendAt) : new Date(Date.now() + (UNDO_SECONDS + 20) * 1000), planned);
    if (planned) await audit(user.id, "inbox.schedule", { to: o.to.slice(0, 200), at: sendAt }).catch((e) => console.error("[drafts] audit", e));
  });
}

// ---------- one email to many people ----------

export async function planBulkAction(input: DraftSave): Promise<Plain<{ plan: BulkPlan }>> {
  const user = await requireTool("outreach");
  return quiet("plan bulk", async () => ({ plan: await planBulk(user.id, DraftInput.parse(input)) }));
}
export async function startBulkAction(input: DraftSave, at?: string): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const o = DraftInput.parse(input), r = await startBulk(user.id, o, typeof at === "string" ? When.parse(at) : null);
    if (!r.again) await audit(user.id, "campaign.start", { id: o.id, name: r.name, contacts: r.queued, bulk: true }).catch((e) => console.error("[bulk] audit", e));
    return `${r.queued.toLocaleString("en-IN")} ${r.queued === 1 ? "person is" : "people are"} in line.`;
  });
}

const TestInput = z.object({ mailboxId: z.string().max(60), subject: z.string().max(300), html: z.string().max(400_000) });
export async function startSpamTestAction(input: z.infer<typeof TestInput>): Promise<Plain<{ test: SpamView }>> {
  const user = await requireTool("outreach");
  return quiet("spam test", async () => ({ test: spamView(await startSpamTest(user.id, TestInput.parse(input))) }));
}
export async function spamTestAction(id: string): Promise<SpamView | null> {
  const x = await spamTest((await requireTool("outreach")).id, String(id));
  return x && spamView(x);
}

const StartInput = z.object({ mode: z.enum(["reply", "replyAll", "forward"]), kind: z.enum(["in", "out", "box"]), id: z.uuid() });

/** A new draft that answers or forwards one email. Forwarding takes the email's files along. */
export async function startDraft(input: z.infer<typeof StartInput>): Promise<Plain<{ draft: Draft; note: string }>> {
  const user = await requireTool("outreach");
  return quiet("start draft", async () => {
    const o = StartInput.parse(input);
    if (!(await mailReady())) throw new Error("This needs a database update that has not been made yet.");
    const s = await findSource(user.id, { kind: o.kind, id: o.id });
    if (!s) throw new Error("Only an email in one of your own mailboxes can be answered or forwarded.");
    const subject = s.m.subject.trim(), forward = o.mode === "forward";
    let note = "", cc = "";
    if (o.mode === "replyAll" && s.kind === "in") {
      const p = await originalPeople(user.id, o.id);
      const skip = new Set([s.mb.email.toLowerCase(), s.m.fromEmail.toLowerCase()]);
      cc = [...new Set([...p.to, ...p.cc])].filter((e) => !skip.has(e)).join(", ");
      if (!cc) note = "Nobody else was on this email.";
    }
    const d = {
      id: crypto.randomUUID(), mailboxId: s.mb.id, to: forward ? "" : s.kind === "out" ? s.m.toEmail : s.box?.out ? s.box.to : s.m.fromEmail, cc, bcc: "", html: "",
      subject: (forward ? (/^fwd?:/i.test(subject) ? subject : `Fwd: ${subject}`) : /^re:/i.test(subject) ? subject : `Re: ${subject}`).slice(0, 300),
      options: { ...NEW_OPTIONS, mode: forward ? "forward" as const : "reply" as const, source: { kind: o.kind, id: o.id } },
    };
    await saveDraft(user.id, d);
    if (forward) {
      try {
        const files = s.kind === "in" ? (await originalOf(user.id, o.id)).attachments.filter((a) => !a.related).map((a, n) => ({ name: a.filename || `file-${n + 1}`, mime: a.contentType, data: a.content })) : await sentFiles(user.id, o.id, s.m.bodyHtml);
        const left = await copyFiles(user.id, d.id, files);
        if (left.length) note = `Not taken along: ${left.slice(0, 5).join(", ")}. The files are too large, or a kind that mail services refuse.`;
      } catch (e) { note = `The files of this email could not be taken along. ${(e as Error).message}`; }
    }
    return { draft: { ...d, files: await draftFiles(d.id) }, note };
  });
}

export async function originalAction(id: string, pictures = false): Promise<Plain<{ original: Original }>> {
  const user = await requireTool("outreach");
  return quiet("original", async () => ({ original: await showOriginal(user.id, String(id), pictures === true) }));
}

const AiInput = z.object({ job: z.enum(Object.keys(AI_JOBS) as [AiJob, ...AiJob[]]), ask: z.string().max(2000), text: z.string().max(10_000), subject: z.string().max(300) });
export async function aiWriteAction(input: z.infer<typeof AiInput>): Promise<Plain<{ subject: string; html: string }>> {
  const user = await requireTool("outreach");
  return quiet("ai", () => writeWithAi(user.id, { ...AiInput.parse(input), sender: user.name }));
}
