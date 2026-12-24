// Tells the workspace's admins about a new Contact Us enquiry: the bell for each of them, and an email through
// their own connected mailbox when they have one. The enquiry is already saved, so nothing here may fail the form.
import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, t } from "@/db";
import type { ContactEnquiry } from "./contact-enquiry-schema";
import { env } from "./env";
import { newMessageId } from "./mail/compose";
import { sendMail } from "./mail";
import { adminIds, notify } from "./notify";
import { consumeRateLimit } from "./rate-limit";

const HREF = "/team#enquiries";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function enquiryMail(e: ContactEnquiry, url: string): { subject: string; html: string; text: string } {
  const rows = [["Name", e.name], ["Email", e.email], ["Enquiry type", e.type], ["Subject", e.subject]] as const;
  return {
    subject: `New enquiry (${e.type}): ${e.subject}`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:600px"><p>Someone sent a message from the PitchGix Contact Us page.</p><p>${rows.map(([k, v]) => `<b>${k}:</b> ${esc(v)}`).join("<br>")}</p><p style="white-space:pre-wrap;border-left:3px solid #006cd9;padding-left:12px">${esc(e.message)}</p><p>Reply to this email to answer ${esc(e.name)}.</p><p><a href="${esc(url)}" style="color:#006cd9">See all enquiries in PitchGix</a></p></div>`,
    text: ["Someone sent a message from the PitchGix Contact Us page.", "", ...rows.map(([k, v]) => `${k}: ${v}`), "", e.message, "", `Reply to this email to answer ${e.name}.`, `All enquiries: ${url}`].join("\n"),
  };
}

export async function announceEnquiry(e: ContactEnquiry): Promise<void> {
  try {
    // a flood from many networks is still saved, but it must not fill the bell or use up a mailbox's daily sending
    if (!(await consumeRateLimit("contact:announce", { max: 30, windowMin: 60, lockMin: 60 }))) return;
    const admins = await adminIds();
    if (!admins.length) return;
    await notify(admins, { kind: "contact", title: `New enquiry from ${e.name}`, body: `${e.type}: ${e.subject}`, href: HREF });

    const users = await db.select({ id: t.users.id, name: t.users.name, email: t.users.email }).from(t.users).where(inArray(t.users.id, admins));
    const mailboxes = await db.select().from(t.mailboxes)
      .where(and(inArray(t.mailboxes.ownerId, admins), eq(t.mailboxes.status, "active"))).orderBy(asc(t.mailboxes.createdAt));
    const mail = enquiryMail(e, env.appUrl + HREF);
    await Promise.all(users.map(async (u) => {
      const mb = mailboxes.find((m) => m.ownerId === u.id);
      if (!mb) return;
      await sendMail(mb, {
        from: { name: "PitchGix", email: mb.email }, to: { name: u.name, email: u.email }, replyTo: e.email, ...mail,
        messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {},
      }).catch((err) => console.error("[contact] could not email an admin", err));
    }));
  } catch (err) {
    console.error("[contact] announce", err);
  }
}
