"use server";
// The audit widget: forms and their leads. Every action checks that the row is the user's (or the user is an admin).
import { redirect } from "next/navigation";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { randomToken } from "@/lib/crypto";
import { owned } from "@/lib/scope";
import { NoCreditsError } from "@/lib/gmb/grid/run";
import { advance, releaseFree, sendReport, startFull } from "@/lib/gmb/widget/run";
import { HEX, MAX_AUTO_DAILY, MAX_DAILY_LIMIT, siteOrigin } from "@/lib/gmb/widget/types";
import type { ActionResult } from "@/components/forms";

const TOOL = "gmb_audit_widget";
const uuid = z.string().uuid();

const Settings = z.object({
  name: z.string().trim().min(1, "Give the form a name.").max(60),
  active: z.boolean(),
  approvalMode: z.enum(["free", "manual", "auto"]),
  dailyLimit: z.number().int().min(1, "Requests a day must be 1 to 500.").max(MAX_DAILY_LIMIT, "Requests a day must be 1 to 500."),
  autoDailyMax: z.number().int().min(0).max(MAX_AUTO_DAILY, "Automatic audits a day must be 0 to 100."),
  autoSendReport: z.boolean(),
  notifyOwner: z.boolean(),
  brandName: z.string().trim().max(60),
  brandColor: z.string().regex(HEX, "Pick a colour like #7c3aed."),
  logoUrl: z.string().trim().max(500).refine((s) => !s || /^https:\/\/[^\s"'<>]+$/i.test(s), "The logo address must start with https://."),
  allowedSites: z.array(z.string().max(200)).max(10, "Add up to 10 websites."),
  mailboxId: z.string().uuid().nullable(),
});
export type WidgetSettings = z.input<typeof Settings>;

/** Saves a form's settings; with no id it makes a new form. Returns the form's id. */
export async function saveWidget(id: string | null, input: WidgetSettings): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const u = await requireTool(TOOL);
  const parsed = Settings.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the settings." };
  const s = parsed.data;
  const sites: string[] = [];
  for (const raw of s.allowedSites) {
    if (!raw.trim()) continue;
    const o = siteOrigin(raw);
    if (!o) return { ok: false, error: `“${raw.slice(0, 60)}” is not a website address.` };
    if (!sites.includes(o)) sites.push(o);
  }
  if (s.active && !s.mailboxId) return { ok: false, error: "Pick the mailbox the emails go out from, or switch the form off for now." };
  let ownerId = u.id;
  if (id) {
    if (!uuid.safeParse(id).success) return { ok: false, error: "That form no longer exists." };
    const [w] = await db.select({ ownerId: t.auditWidgets.ownerId }).from(t.auditWidgets).where(and(eq(t.auditWidgets.id, id), owned(u, t.auditWidgets.ownerId)));
    if (!w) return { ok: false, error: "That form no longer exists." };
    ownerId = w.ownerId;
  }
  if (s.mailboxId) {
    // the emails go out from a mailbox of the form's owner, never someone else's
    const [mb] = await db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(and(eq(t.mailboxes.id, s.mailboxId), eq(t.mailboxes.ownerId, ownerId)));
    if (!mb) return { ok: false, error: "Pick one of the form owner's own mailboxes." };
  }
  const values = { ...s, allowedSites: sites, updatedAt: new Date() };
  if (!id) {
    const [w] = await db.insert(t.auditWidgets).values({ ...values, ownerId: u.id, publicKey: randomToken(18) }).returning({ id: t.auditWidgets.id });
    await audit(u.id, "gmb.widget.create", { id: w.id });
    return { ok: true, id: w.id };
  }
  await db.update(t.auditWidgets).set(values).where(eq(t.auditWidgets.id, id));
  await audit(u.id, "gmb.widget.save", { id });
  return { ok: true, id };
}

export async function toggleWidget(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const [w] = await db.select({ active: t.auditWidgets.active, mailboxId: t.auditWidgets.mailboxId }).from(t.auditWidgets).where(and(eq(t.auditWidgets.id, id), owned(u, t.auditWidgets.ownerId)));
    if (!w) throw new Error("That form no longer exists.");
    if (!w.active && !w.mailboxId) throw new Error("Pick the mailbox the emails go out from in the form’s settings first.");
    await db.update(t.auditWidgets).set({ active: !w.active, updatedAt: new Date() }).where(eq(t.auditWidgets.id, id));
    return w.active ? "The form is off: visitors see a short note instead." : "The form takes requests again.";
  });
}

/** A new public key: the old embed code stops working at once (for a key that was copied somewhere it should not be). */
export async function newWidgetKey(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const [w] = await db.update(t.auditWidgets).set({ publicKey: randomToken(18), updatedAt: new Date() })
      .where(and(eq(t.auditWidgets.id, id), owned(u, t.auditWidgets.ownerId))).returning({ id: t.auditWidgets.id });
    if (!w) throw new Error("That form no longer exists.");
    await audit(u.id, "gmb.widget.new_key", { id });
    return "New code made. Paste it on your website: the old code no longer works.";
  });
}

export async function deleteWidget(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  let gone = false;
  const r = await run(async () => {
    const id = uuid.parse(str(f, "id"));
    const [w] = await db.delete(t.auditWidgets).where(and(eq(t.auditWidgets.id, id), owned(u, t.auditWidgets.ownerId))).returning({ id: t.auditWidgets.id });
    if (!w) throw new Error("That form no longer exists.");
    await audit(u.id, "gmb.widget.delete", { id });
    gone = true;
  });
  if (r?.ok && gone) redirect("/gmb/audit-widget");
  return r;
}

async function myLead(u: Awaited<ReturnType<typeof requireTool>>, f: FormData) {
  const id = uuid.parse(str(f, "id"));
  const [l] = await db.select().from(t.auditRequests).where(and(eq(t.auditRequests.id, id), owned(u, t.auditRequests.ownerId)));
  if (!l) throw new Error("That request no longer exists.");
  return l;
}

export async function sendLeadReport(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const l = await myLead(u, f);
    await sendReport(l.id);
    await audit(u.id, "gmb.widget.lead_send", { id: l.id });
    return `The report was emailed to ${l.email}.`;
  });
}

/** Approve (or retry, or upgrade a free report): runs the full audit and emails it when it is done. */
export async function runFullAudit(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const l = await myLead(u, f);
    if (l.stage === "blocked") throw new Error("This request was caught as spam, so it cannot be run.");
    if (l.stage === "running") throw new Error("An audit is already running for this request.");
    if (l.tier === "full" && (l.stage === "ready" || l.stage === "delivered")) throw new Error("The full audit is already done. Send the report instead.");
    try {
      await startFull(l.id, false);
    } catch (e) {
      if (!(e instanceof NoCreditsError)) throw e;
      await db.update(t.auditRequests).set({ stage: "queued", reason: "no_credits" }).where(eq(t.auditRequests.id, l.id));
      throw new Error("There are not enough grid credits for the full audit. Add credits, then approve it again.");
    }
    await audit(u.id, "gmb.widget.lead_run", { id: l.id });
    const started = Date.now();
    after(() => advance(l.id, started + 50_000).catch((e) => console.error("[audit widget] approve", e)));
    return `The full audit of ${l.business.name} started. It is emailed to ${l.email} when it is done.`;
  });
}

export async function rejectLead(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const l = await myLead(u, f);
    if (l.stage !== "pending" && l.stage !== "queued") throw new Error("Only a request that waits for you can be rejected.");
    await db.update(t.auditRequests).set({ stage: "rejected" }).where(eq(t.auditRequests.id, l.id));
    return "Rejected. Nothing was used.";
  });
}

/** A request that waits: send it the free report (its quick audit) instead of the full audit. No grid credits. */
export async function sendFreeReport(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const l = await myLead(u, f);
    if (l.stage !== "pending" && l.stage !== "queued" && l.stage !== "rejected") throw new Error("This request is not waiting for you.");
    await releaseFree(l.id);
    after(async () => {
      try {
        await advance(l.id, Date.now() + 50_000);
        const [now] = await db.select({ stage: t.auditRequests.stage }).from(t.auditRequests).where(eq(t.auditRequests.id, l.id)).limit(1);
        if (now?.stage === "ready") await sendReport(l.id); // the owner asked for it, so it goes out even with "Send the report on its own" off
      } catch (e) { console.error("[audit widget] free report", e); }
    });
    return `The free report goes to ${l.email} as soon as it is ready. No grid credits are used.`;
  });
}

export async function deleteLead(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const l = await myLead(u, f);
    await db.delete(t.auditRequests).where(eq(t.auditRequests.id, l.id));
    await audit(u.id, "gmb.widget.lead_delete", { id: l.id });
    return "The request was deleted. Its audit stays with the business.";
  });
}
