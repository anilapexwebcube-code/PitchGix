"use server";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { audit, requireAnyTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isUuid } from "@/lib/scope";
import { BUSINESS_TOOLS } from "@/lib/tools";
import { gbpEnabled } from "@/lib/gmb/gbp-api";
import { addProfiles, disconnect, emailInvite, inviteLink, loadConnection, loadProfiles, removeProfile, type AccountBlock } from "@/lib/gmb/gbp";
import type { ActionResult } from "@/components/forms";

const PAGE = "/gmb/businesses/google";

/** Our own messages are plain words; anything else (database, driver) is logged, not shown. */
function plain(e: unknown): string {
  unstable_rethrow(e);
  const m = e instanceof Error ? e.message : "";
  if (m && m.length < 300 && !/sql|relation|column|constraint|violates|ECONN|duplicate key/i.test(m)) return m;
  console.error("[business profiles]", e);
  return "That did not work. Try again.";
}

async function connectionFor(id: string) {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  if (!gbpEnabled()) throw new Error("Google has not switched on Business Profile access for PitchGix yet.");
  const c = isUuid(id) ? await loadConnection(u, id) : null;
  if (!c) throw new Error("That Google account is not connected any more. Reload the page.");
  return { u, c };
}

export async function loadProfilesAction(connectionId: string): Promise<{ ok: true; accounts: AccountBlock[] } | { ok: false; error: string }> {
  try {
    const { u, c } = await connectionFor(connectionId);
    // Google allows the whole app 300 calls a minute: one person can't use them all up
    if (!(await consumeRateLimit(`gbp-read:${u.id}`, { max: 20, windowMin: 1, lockMin: 1 }))) throw new Error("That is a lot of reading in one minute. Wait a moment, then try again.");
    return { ok: true, accounts: await loadProfiles(c) };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function addProfilesAction(connectionId: string, items: { account: string; location: string }[]):
  Promise<{ ok: true; added: { location: string; businessId: string; title: string }[]; failed: number } | { ok: false; error: string }> {
  try {
    const { u, c } = await connectionFor(connectionId);
    if (!Array.isArray(items) || items.length > 100) throw new Error("Add up to 100 profiles at a time.");
    if (!(await consumeRateLimit(`gbp-add:${u.id}`, { max: 30, windowMin: 10, lockMin: 10 }))) throw new Error("That is a lot of adding in a few minutes. Wait a moment, then try again.");
    const r = await addProfiles(c, items.map((x) => ({ account: String(x?.account ?? ""), location: String(x?.location ?? "") })));
    await audit(u.id, "gbp.add", { connection: c.id, locations: r.added.map((x) => x.location) });
    revalidatePath("/gmb/businesses");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function removeProfileAction(connectionId: string, location: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const u = await requireAnyTool(BUSINESS_TOOLS);
    const c = isUuid(connectionId) ? await loadConnection(u, connectionId) : null;
    if (!c) throw new Error("That Google account is not connected any more. Reload the page.");
    await removeProfile(c, String(location ?? ""));
    await audit(u.id, "gbp.remove", { connection: c.id, location });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function disconnectAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  return run(async () => {
    const id = str(f, "id");
    const c = isUuid(id) ? await loadConnection(u, id) : null;
    if (!c) throw new Error("That Google account is not connected any more.");
    await disconnect(c);
    await audit(u.id, "gbp.disconnect", { email: c.googleEmail });
    return `Disconnected ${c.googleEmail}. Its businesses stay in Businesses.`;
  });
}

export async function newInviteAction(): Promise<ActionResult> {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  return run(async () => {
    await inviteLink(u.id, true);
    await audit(u.id, "gbp.invite_new", {});
    return "New link made. The old link no longer works.";
  });
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function sendInviteAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  try {
    if (!gbpEnabled()) throw new Error("Google has not switched on Business Profile access for PitchGix yet.");
    const to = str(f, "email").trim().toLowerCase();
    if (!EMAIL.test(to) || to.length > 254) throw new Error("Enter a valid email address.");
    const note = str(f, "note").trim().slice(0, 500);
    const mailbox = str(f, "mailbox");
    if (!isUuid(mailbox)) throw new Error("Pick one of your mailboxes to send from.");
    if (!(await consumeRateLimit(`gbp-invite-mail:${u.id}`, { max: 20, windowMin: 24 * 60, lockMin: 60 }))) throw new Error("That is 20 invites today. Send more tomorrow, or copy the link.");
    await emailInvite(u.id, mailbox, to, note);
    await audit(u.id, "gbp.invite_sent", { to });
    revalidatePath(PAGE);
    return { ok: true, message: `Invite sent to ${to}.` };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}
