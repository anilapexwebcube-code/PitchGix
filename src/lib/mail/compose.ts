import MailComposer from "nodemailer/lib/mail-composer";
import type { OutgoingMail } from "./types";

const person = (p: { name?: string; email: string }) => (p.name ? { name: p.name, address: p.email } : p.email);

/**
 * Builds the full RFC 5322 message, used as-is by SMTP, the Gmail API and Microsoft Graph.
 * `keepBcc` writes the Bcc header: the Gmail API and Graph read the recipients from the headers (and take Bcc out
 * themselves). Over SMTP the recipients are in the envelope, so there the header must stay out or everyone sees it.
 */
export async function buildMime(m: OutgoingMail, keepBcc = false): Promise<Buffer> {
  const composer = new MailComposer({
    from: { name: m.from.name, address: m.from.email },
    to: [m.to, ...(m.alsoTo ?? [])].map(person),
    cc: m.cc?.length ? m.cc.map(person) : undefined,
    bcc: m.bcc?.length ? m.bcc.map(person) : undefined,
    replyTo: m.replyTo || undefined,
    subject: m.subject,
    html: m.html,
    text: m.text,
    messageId: m.messageId,
    inReplyTo: m.inReplyTo || undefined,
    references: m.references && m.references.length ? m.references : undefined,
    headers: m.headers,
    attachments: m.files?.length ? m.files.map((f) => ({ filename: f.name, contentType: f.mime, content: f.data, ...(f.cid ? { cid: f.cid, contentDisposition: "inline" as const } : {}) })) : undefined,
    date: new Date(),
  });
  const mime = composer.compile();
  mime.keepBcc = keepBcc;
  return await mime.build();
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
