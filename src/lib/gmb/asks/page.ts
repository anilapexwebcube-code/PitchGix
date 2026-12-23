import "server-only";
// The public request page (/r/ask/<token>): which business it belongs to, and the private notes customers leave.
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { env } from "@/lib/env";
import { sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { notify } from "@/lib/notify";
import { mailboxOf, reviewLinkOf } from "./store";

export async function readAskPage(token: string) {
  if (!/^[\w-]{10,60}$/.test(token)) return null;
  const [x] = await db.select({ ask: t.gmbReviewAsks, client: t.gmbClients }).from(t.gmbReviewAsks).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbReviewAsks.clientId)).where(eq(t.gmbReviewAsks.pageToken, token)).limit(1);
  const link = x && reviewLinkOf(x.client);
  return x && link ? { ...x, link } : null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Saves a note, puts it in the owner's bell, and emails it to them when a mailbox is there. */
export async function saveNote(page: NonNullable<Awaited<ReturnType<typeof readAskPage>>>, n: { rating: number; name: string; contact: string; note: string }): Promise<void> {
  const { client, ask } = page;
  await db.insert(t.gmbReviewNotes).values({ clientId: client.id, ...n });
  const who = n.name || "A customer", href = `/gmb/get-reviews/${client.id}#notes`;
  await notify([client.createdBy], { kind: "review", title: `${who} left a private note for ${client.name}`, body: n.note, href });
  try {
    const mb = await mailboxOf(ask, client);
    const [u] = client.createdBy ? await db.select({ email: t.users.email, name: t.users.name }).from(t.users).where(and(eq(t.users.id, client.createdBy), eq(t.users.active, true))).limit(1) : [];
    if (!mb || mb.status !== "active" || !u) return;
    const link = `${env.appUrl.replace(/\/$/, "")}${href}`, facts = [`Rating: ${n.rating} of 5`, n.contact && `Contact: ${n.contact}`].filter(Boolean) as string[];
    await sendMail(mb, {
      from: { name: mb.fromName || "PitchGix", email: mb.email }, to: { name: u.name, email: u.email }, replyTo: mb.replyTo, headers: {}, messageId: newMessageId(crypto.randomUUID(), mb.email),
      subject: `Private note for ${client.name}`.slice(0, 200),
      text: [`${who} wrote on the review page of ${client.name}:`, "", n.note, "", ...facts, "", `Open it in PitchGix: ${link}`].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#334155;max-width:520px"><p>${esc(who)} wrote on the review page of <b>${esc(client.name)}</b>:</p><blockquote style="margin:0 0 16px;padding:12px 16px;background:#f1f5f9;border-left:4px solid #006cd9;white-space:pre-line">${esc(n.note)}</blockquote><p>${facts.map(esc).join("<br>")}</p><p><a href="${esc(link)}" style="color:#006cd9">Open it in PitchGix</a></p></div>`,
    });
  } catch (e) { console.error("[get reviews] note email", e); }
}
