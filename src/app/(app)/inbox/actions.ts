"use server";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { audit, requireUser } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { sendInboxReply } from "@/lib/inbox";
import type { ActionResult } from "@/components/forms";

export async function replyToContact(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const user = await requireUser();
  return run(async () => {
    const r = await sendInboxReply({ contactId: str(f, "contactId"), mailboxId: str(f, "mailboxId") || undefined, text: String(f.get("text") ?? ""), userId: user.id });
    await audit(user.id, "inbox.reply", { contactId: str(f, "contactId"), from: r.from });
    return `Reply sent to ${r.to} from ${r.from}.`;
  });
}

export async function setConversationDone(_p: ActionResult, f: FormData): Promise<ActionResult> {
  await requireUser();
  return run(async () => {
    const done = str(f, "done") === "1";
    const id = str(f, "contactId");
    await db.update(t.contacts).set({ inboxDoneAt: done ? new Date() : null }).where(eq(t.contacts.id, id));
    if (done) await db.update(t.inboundMessages).set({ readAt: new Date() }).where(and(eq(t.inboundMessages.contactId, id), eq(t.inboundMessages.kind, "reply")));
  });
}

export async function markUnread(_p: ActionResult, f: FormData): Promise<ActionResult> {
  await requireUser();
  return run(async () => {
    const id = str(f, "contactId");
    const last = await db.query.inboundMessages.findFirst({
      where: and(eq(t.inboundMessages.contactId, id), eq(t.inboundMessages.kind, "reply")),
      orderBy: (m, { desc }) => desc(m.receivedAt),
    });
    if (last) await db.update(t.inboundMessages).set({ readAt: null }).where(eq(t.inboundMessages.id, last.id));
  });
}
