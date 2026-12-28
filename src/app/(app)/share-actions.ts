"use server";
// Password, last day and email of a client link. The link is looked up by its report, and only among the person's own.
import { z } from "zod";
import { audit, requireTool, type CurrentUser } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { clientBoxes } from "@/lib/report-brand/store";
import { emailLink } from "@/lib/share-links/mail";
import type { LinkInfo, LinkKind } from "@/lib/share-links/rules";
import { linkInfo, ownLink, setEnds, setPassword, takePassword, type OwnLink } from "@/lib/share-links/store";
import type { ToolKey } from "@/lib/tools";

const TOOL: Record<LinkKind, ToolKey> = { audit: "gmb_audit", deep: "gmb_deep_audit", grid: "gmb_grid_scan", site: "gmb_site_audit", rank: "gmb_rank_alerts" };
export type LinkRef = { kind: LinkKind; id: string };
type Done<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function change<T extends object>(ref: LinkRef, what: string, fn: (l: OwnLink, u: CurrentUser) => Promise<T>, about: Record<string, string> = {}): Promise<Done<T>> {
  const u = await requireTool(TOOL[ref?.kind] ?? "gmb_audit");
  try {
    const l = TOOL[ref.kind] ? await ownLink(ref.kind, String(ref.id), u) : null;
    if (!l) throw new Error("This link was turned off. Load the page again.");
    const out = await fn(l, u);
    if (what) await audit(u.id, what, { kind: ref.kind, id: ref.id, ...about });
    return { ok: true, ...out };
  } catch (e) {
    const x = e as Error & { severity?: unknown };
    if (x.severity || /^failed query/i.test(x.message) || x instanceof TypeError) { console.error("[client link]", e); return { ok: false, error: "Something went wrong on the server. Try again." }; }
    return { ok: false, error: x.message || "That did not work. Try again." };
  }
}
const infoOf = async (ref: LinkRef, l: OwnLink): Promise<{ link: LinkInfo }> => ({ link: (await linkInfo(ref.kind, l.token, l.name, l.ownerId))! });

export async function linkPasswordAction(ref: LinkRef, on: boolean): Promise<Done<{ link: LinkInfo }>> {
  return change(ref, on ? "share.password" : "share.password_off", async (l) => { await setPassword(l.token, on === true); return infoOf(ref, l); });
}
export async function showPasswordAction(ref: LinkRef): Promise<Done<{ password: string }>> {
  return change(ref, "", async (l) => {
    const password = await takePassword(l.token);
    if (!password) throw new Error("This password was already shown once. Make a new one if you no longer have it.");
    return { password };
  });
}
export async function linkEndsAction(ref: LinkRef, day: string | null): Promise<Done<{ link: LinkInfo }>> {
  return change(ref, "share.ends", async (l) => { await setEnds(l.token, day || null); return infoOf(ref, l); }, day ? { day: String(day).slice(0, 10) } : {});
}
export async function linkBoxesAction(ref: LinkRef): Promise<Done<{ boxes: { id: string; email: string }[] }>> {
  return change(ref, "", async (l) => ({ boxes: l.ownerId ? (await clientBoxes(l.ownerId)).filter((b) => b.status !== "error").map(({ id, email }) => ({ id, email })) : [] }));
}
const mail = z.object({ to: z.email("Type the client's email address.").max(200), mailboxId: z.uuid("Pick a mailbox to send from."), note: z.string().trim().max(1000, "Keep the note under 1,000 characters.") });
export async function emailLinkAction(ref: LinkRef, input: unknown): Promise<Done> {
  return change(ref, "share.email", async (l, u) => {
    const v = mail.safeParse(input);
    if (!v.success) throw new Error(v.error.issues[0].message);
    if (!(await consumeRateLimit(`link-mail:${u.id}`, { max: 40, windowMin: 60, lockMin: 30 }))) throw new Error("That was a lot of emails. Wait half an hour, then go on.");
    await emailLink(ref.kind, l, v.data);
    return {};
  });
}
