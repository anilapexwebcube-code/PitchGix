import MailComposer from "nodemailer/lib/mail-composer";
import type { OutgoingMail } from "./types";

/** Builds the full RFC 5322 message, used as-is by SMTP, the Gmail API and Microsoft Graph. */
export async function buildMime(m: OutgoingMail): Promise<Buffer> {
  const composer = new MailComposer({
    from: { name: m.from.name, address: m.from.email },
    to: m.to.name ? { name: m.to.name, address: m.to.email } : m.to.email,
    replyTo: m.replyTo || undefined,
    subject: m.subject,
    html: m.html,
    text: m.text,
    messageId: m.messageId,
    inReplyTo: m.inReplyTo || undefined,
    references: m.references && m.references.length ? m.references : undefined,
    headers: m.headers,
    date: new Date(),
  });
  return await composer.compile().build();
}

export function domainOf(email: string) {
  return (email.split("@")[1] || "localhost").toLowerCase();
}

export const newMessageId = (uuid: string, fromEmail: string) => `<${uuid}@${domainOf(fromEmail)}>`;

/** Message ids in an In-Reply-To / References header value. */
export function parseIdList(v: string | string[] | undefined | null): string[] {
  const s = Array.isArray(v) ? v.join(" ") : v || "";
  return s.match(/<[^<>\s]+>/g) || [];
}
