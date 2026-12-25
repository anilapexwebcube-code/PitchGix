import "server-only";
// A received email as it arrived, with its formatting and files, read from the mailbox when someone asks for it. The text of
// an email of the mailbox (box_mails) is kept from then on, so it opens at once the next time; files are always read there.
import { eq } from "drizzle-orm";
import { simpleParser, type ParsedMail } from "mailparser";
import { db, t } from "@/db";
import { MailboxAuthError, readOriginal } from "../mail";
import { findSource } from "./source";
import { fileSize } from "./shared";

const cache = new Map<string, { at: number; mail: ParsedMail }>();

/** Only an email in the user's own mailboxes. Read once for a few minutes, so its files open quickly. */
export async function originalOf(userId: string, inboundId: string): Promise<ParsedMail> {
  const s = await findSource(userId, { kind: "in", id: inboundId }) ?? await findSource(userId, { kind: "box", id: inboundId });
  if (!s || s.kind !== "in") throw new Error("Email not found.");
  const known = cache.get(inboundId);
  if (known && Date.now() - known.at < 300_000) return known.mail;
  let raw: Buffer | null;
  try { raw = await readOriginal(s.mb, s.m.providerId); }
  catch (e) {
    console.error("[original]", e);
    throw new Error(e instanceof MailboxAuthError ? `${s.mb.email} could not sign in. Reconnect it on the Mailboxes page.` : `${s.mb.email} could not be reached. Try again in a minute.`);
  }
  if (!raw) throw new Error("This email is no longer in the mailbox: it was moved or deleted there.");
  const mail = await simpleParser(raw);
  for (const [k, x] of cache) if (cache.size >= 10 || Date.now() - x.at > 300_000) cache.delete(k);
  if (raw.length < 10_000_000) cache.set(inboundId, { at: Date.now(), mail });
  return mail;
}

export type Original = { html: string; /** it has pictures on other websites */ remote: boolean; to: string; cc: string; files: { n: number; name: string; size: string }[] };

const addresses = (a: ParsedMail["to"]) => (Array.isArray(a) ? a : a ? [a] : []).flatMap((x) => x.value).map((x) => x.address?.toLowerCase() ?? "").filter(Boolean);

/** `pictures`: also those on other websites. They tell the sender when and where the email was opened, so the reader has to ask for them. */
export async function showOriginal(userId: string, inboundId: string, pictures = false): Promise<Original> {
  const box = await findSource(userId, { kind: "box", id: inboundId });
  const kept = box ? await db.query.boxTexts.findFirst({ where: eq(t.boxTexts.mailId, inboundId) }) : undefined;
  const o = kept ?? await fresh(userId, inboundId);
  if (box && !kept) await db.insert(t.boxTexts).values({ mailId: inboundId, html: o.html, to: o.to, cc: o.cc, files: o.files }).onConflictDoNothing().catch((e) => console.error("[original] not kept", e));
  const remote = /(<img\b[^>]*?\ssrc\s*=\s*)(["']?)https?:[^"'\s>]*\2/gi;
  return { html: pictures ? o.html : o.html.replace(remote, '$1""'), remote: remote.test(o.html), to: o.to, cc: o.cc, files: o.files };
}

async function fresh(userId: string, inboundId: string): Promise<Omit<Original, "remote">> {
  const m = await originalOf(userId, inboundId);
  const html = (m.html || m.textAsHtml || "").replace(/<(script|style|link|meta|base|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>|<(script|link|meta|base|iframe|object|embed)\b[^>]*>/gi, (all, tag) => (/^style$/i.test(tag ?? "") ? all : ""));
  return {
    html: html.replace(/\u0000/g, "").slice(0, 1_500_000),
    to: addresses(m.to).join(", "), cc: addresses(m.cc).join(", "),
    files: m.attachments.map((a, n) => ({ n, name: a.filename || `file-${n + 1}`, size: fileSize(a.size || a.content.length), related: a.related })).filter((a) => !a.related).map(({ n, name, size }) => ({ n, name, size })),
  };
}

export async function originalPeople(userId: string, inboundId: string) {
  const m = await originalOf(userId, inboundId);
  return { to: addresses(m.to), cc: addresses(m.cc) };
}
