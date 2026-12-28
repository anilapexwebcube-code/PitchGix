"use server";
// Report branding, always of the signed-in user: the id comes from their session, never from the form.
import { z } from "zod";
import { audit, requireUser } from "@/lib/auth";
import { run } from "@/lib/action";
import { consumeRateLimit } from "@/lib/rate-limit";
import { NAME_MAX, cleanName, hasClientLinks, makesReports } from "@/lib/report-brand/rules";
import { brandSchema, clientBoxes, offerSchema, removeBrandLogo, resetBrand, saveBrand, saveOffer, saveUse } from "@/lib/report-brand/store";
import { addDomain, checkDomain, domainOf, removeDomain } from "@/lib/share-links/domain";
import type { ActionResult } from "@/components/forms";
import type { ToolKey } from "@/lib/tools";

/** `fn` answers with the message, and with what the activity log says besides the action. `may`: the same rule that shows the card. */
const change = (what: string, fn: (userId: string) => Promise<string | [message: string, about: Record<string, unknown>]>, may: (tools: readonly ToolKey[]) => boolean = makesReports): Promise<ActionResult> =>
  requireUser().then((u) => run(async () => {
    if (!makesReports(u.tools)) throw new Error("Your team has no tool that makes client reports.");
    if (!may(u.tools)) throw new Error("Your team has no tool that uses this setting.");
    const done = await fn(u.id), [message, about] = typeof done === "string" ? [done] : done;
    await audit(u.id, what, about);
    return message;
  }));
/** The first problem of a form, in its own words. */
function read<T>(shape: z.ZodType<T>, input: unknown): T {
  const v = shape.safeParse(input);
  if (!v.success) throw new Error(v.error.issues[0].message);
  return v.data;
}

export async function saveReportBrand(input: unknown): Promise<ActionResult> {
  return change("account.report_brand", async (id) => {
    const brand = read(brandSchema, input);
    await saveBrand(id, brand);
    return ["Saved. Your reports show it from now on, also the ones you already sent.", { name: brand.name }];
  });
}
export async function saveReportOffer(input: unknown): Promise<ActionResult> {
  return change("account.report_offer", async (id) => {
    const offer = read(offerSchema, input);
    await saveOffer(id, offer);
    return [!offer.service ? "Saved. Your reports show no offer." : offer.on.length ? "Saved. Your offer is at the end of the reports you picked." : "Saved, but no report is picked, so the offer shows nowhere yet.", { name: offer.service }];
  });
}
export async function removeReportLogo(): Promise<ActionResult> {
  return change("account.report_logo_removed", async (id) => {
    await removeBrandLogo(id);
    return "The logo is off your reports.";
  });
}
export async function resetReportBrand(): Promise<ActionResult> {
  return change("account.report_brand_reset", async (id) => {
    await resetBrand(id);
    return "Your reports are back to the default look.";
  });
}

export async function setBrandUse(key: "passwords" | "campaigns", on: boolean): Promise<ActionResult> {
  return change("account.report_use", async (id) => {
    if (key !== "passwords" && key !== "campaigns") throw new Error("That setting does not exist.");
    await saveUse(id, { [key]: on === true });
    return [key === "passwords" ? (on ? "New client links get a password." : "New client links open without a password.")
      : on ? "Campaign PDF and Word reports carry your branding." : "Campaign PDF and Word reports carry the workspace name.", { name: key === "passwords" ? "Password on new client links" : "Campaign link reports", on: on === true }];
  }, key === "campaigns" ? (tools) => tools.includes("link_building") : hasClientLinks);
}
const sender = z.strictObject({ on: z.boolean(), name: z.string().max(300).transform(cleanName).pipe(z.string().max(NAME_MAX, `Keep the name under ${NAME_MAX} characters.`)), mailboxId: z.uuid().or(z.literal("")) });
export async function saveClientSender(input: unknown): Promise<ActionResult> {
  return change("account.report_sender", async (id) => {
    const v = read(sender, input), box = (await clientBoxes(id)).find((b) => b.id === v.mailboxId);
    if (v.on && !box) throw new Error("Pick one of your mailboxes first.");
    if (v.on && box!.status === "error") throw new Error("That mailbox needs fixing first. Open Mailboxes, or pick another one.");
    await saveUse(id, { send: { ...v, mailboxId: box?.id ?? "" } });
    return [v.on ? `Emails to clients go out from ${box!.email}.` : "Off. You pick the mailbox for each email.", { on: v.on, email: box?.email }];
  });
}

export async function addReportDomain(typed: string): Promise<ActionResult> {
  return change("account.report_domain", async (id) => {
    const { host } = await addDomain(id, String(typed).slice(0, 300));
    return [`${host} was added. Now add its record at your DNS provider.`, { domain: host }];
  }, hasClientLinks);
}
export async function checkReportDomain(): Promise<ActionResult> {
  return change("account.report_domain_check", async (id) => {
    if (!(await consumeRateLimit(`report-domain:${id}`, { max: 30, windowMin: 10, lockMin: 10 }))) throw new Error("That was a lot of checks. Wait 10 minutes; nothing is lost meanwhile.");
    const d = await checkDomain(id);
    if (d.state === "dns") throw new Error(d.note);
    return [d.note || `${d.host} works. Your client links use it now.`, { domain: d.host }];
  }, hasClientLinks);
}
export async function removeReportDomain(): Promise<ActionResult> {
  return change("account.report_domain_removed", async (id) => {
    const domain = (await domainOf(id))?.host;
    await removeDomain(id);
    return ["The domain was removed. Your client links open on the PitchGix address again.", { domain }];
  }, hasClientLinks);
}
