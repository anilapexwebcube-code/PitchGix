"use server";
import { z } from "zod";
import { audit, requireTool } from "@/lib/auth";
import { run } from "@/lib/action";
import { composeSetup, fillSaved, fillTemplate, sendComposed, suggestPeople, type ComposeSetup, type Suggestion } from "@/lib/compose";
import type { ActionResult } from "@/components/forms";

export async function loadCompose(): Promise<ComposeSetup> {
  return composeSetup((await requireTool("outreach")).id);
}

export async function suggestRecipients(q: string): Promise<Suggestion[]> {
  const user = await requireTool("outreach");
  return typeof q === "string" ? suggestPeople(user.id, q) : [];
}

const TemplateInput = z.object({ templateId: z.string().max(60), to: z.string().max(5000), mailboxId: z.string().max(60), raw: z.boolean().optional() });

export async function templateFor(input: z.infer<typeof TemplateInput>): Promise<{ ok: true; subject: string; html: string } | { ok: false; error: string }> {
  const user = await requireTool("outreach");
  try {
    return { ok: true, ...(await fillTemplate(user.id, TemplateInput.parse(input))) };
  } catch (e) {
    console.error("[compose] template", e);
    return { ok: false, error: "The template could not be opened. It may have been deleted." };
  }
}

export async function savedReplyFor(input: { replyId: string; to: string }): Promise<{ ok: true; html: string } | { ok: false; error: string }> {
  const user = await requireTool("outreach");
  try {
    return { ok: true, html: await fillSaved(user.id, { replyId: String(input.replyId), to: String(input.to).slice(0, 5000) }) };
  } catch (e) {
    console.error("[compose] saved reply", e);
    return { ok: false, error: "The saved reply could not be opened. It may have been deleted." };
  }
}

const EmailInput = z.object({
  id: z.string().max(60), mailboxId: z.string().max(60), to: z.string().max(2000), cc: z.string().max(5000), bcc: z.string().max(5000),
  subject: z.string().max(300, "Make it shorter than 300 characters"), html: z.string().max(200_000, "The message is too long"),
});

export async function sendEmail(input: z.infer<typeof EmailInput>): Promise<ActionResult> {
  const user = await requireTool("outreach");
  return run(async () => {
    const r = await sendComposed(user.id, EmailInput.parse(input));
    if (r.again) return `This email was already sent to ${r.to}.`;
    await audit(user.id, "inbox.compose", { contactId: r.contactId, from: r.from, copies: r.copies }).catch((e) => console.error("[compose] audit", e));
    const copies = r.copies ? ` and ${r.copies} ${r.copies === 1 ? "copy" : "copies"}` : "";
    return r.refused.length
      ? `Sent from ${r.from}, but the mail server refused ${r.refused.join(", ")}. Everyone else got it.`
      : `Email sent to ${r.to}${copies} from ${r.from}.`;
  });
}
