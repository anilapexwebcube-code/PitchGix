"use server";
// The audit widget: forms and their leads. Every action checks that the row is the user's (or the user is an admin).
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { randomToken } from "@/lib/crypto";
import { owned } from "@/lib/scope";
import { sendReport } from "@/lib/gmb/widget/run";
import { HEX, MAX_DAILY_LIMIT, siteOrigin } from "@/lib/gmb/widget/types";
import type { ActionResult } from "@/components/forms";

const TOOL = "gmb_audit_widget";
const uuid = z.string().uuid();

export async function createWidget(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  let id = "";
  const r = await run(async () => {
    const name = str(f, "name").slice(0, 60) || "Home page";
    const [w] = await db.insert(t.auditWidgets).values({ ownerId: u.id, name, publicKey: randomToken(18) }).returning({ id: t.auditWidgets.id });
    await audit(u.id, "gmb.widget.create", { id: w.id });
    id = w.id;
  });
  if (r?.ok && id) redirect(`/gmb/audit-widget/${id}`);
  return r;
}

const Settings = z.object({
  name: z.string().trim().min(1, "Give the form a name.").max(60),
  active: z.boolean(),
  mode: z.enum(["instant", "review"]),
  dailyLimit: z.number().int().min(1).max(MAX_DAILY_LIMIT),
  brandName: z.string().trim().max(60),
  brandColor: z.string().regex(HEX, "Pick a colour like #006cd9."),
  logoUrl: z.string().trim().max(500).refine((s) => !s || /^https:\/\/[^\s"'<>]+$/i.test(s), "The logo address must start with https://."),
  heading: z.string().trim().max(120),
  intro: z.string().trim().max(400),
  buttonText: z.string().trim().max(40),
  thanksText: z.string().trim().max(400),
  askPhone: z.boolean(),
  allowedSites: z.array(z.string().max(200)).max(10, "Add up to 10 websites."),
  mailboxId: z.string().uuid().nullable(),
});
export type WidgetSettings = z.input<typeof Settings>;

export async function saveWidget(id: string, input: WidgetSettings): Promise<{ ok: true } | { ok: false; error: string }> {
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
  if (!uuid.safeParse(id).success) return { ok: false, error: "That form no longer exists." };
  const [w] = await db.select({ ownerId: t.auditWidgets.ownerId }).from(t.auditWidgets).where(and(eq(t.auditWidgets.id, id), owned(u, t.auditWidgets.ownerId)));
  if (!w) return { ok: false, error: "That form no longer exists." };
  if (s.mailboxId) {
    // the report goes out from a mailbox of the form's owner, never someone else's
    const [mb] = await db.select({ id: t.mailboxes.id }).from(t.mailboxes).where(and(eq(t.mailboxes.id, s.mailboxId), eq(t.mailboxes.ownerId, w.ownerId)));
    if (!mb) return { ok: false, error: "Pick one of the form owner's own mailboxes." };
  }
  await db.update(t.auditWidgets).set({ ...s, allowedSites: sites, updatedAt: new Date() }).where(eq(t.auditWidgets.id, id));
  await audit(u.id, "gmb.widget.save", { id });
  return { ok: true };
}

export async function toggleWidget(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    const [w] = await db.select({ active: t.auditWidgets.active }).from(t.auditWidgets).where(and(eq(t.auditWidgets.id, id), owned(u, t.auditWidgets.ownerId)));
    if (!w) throw new Error("That form no longer exists.");
    await db.update(t.auditWidgets).set({ active: !w.active, updatedAt: new Date() }).where(eq(t.auditWidgets.id, id));
    return w.active ? "The form is paused: visitors see a short note instead." : "The form takes requests again.";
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

export async function rejectLead(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const l = await myLead(u, f);
    await db.update(t.auditRequests).set({ decision: "rejected" }).where(eq(t.auditRequests.id, l.id));
    return "Marked as rejected.";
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
