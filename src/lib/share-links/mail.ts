// The email that brings a client the link of their report, from one of the owner's own mailboxes.
import "server-only";
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { fromNameFor, reportBy } from "@/lib/report-brand/store";
import { isSuppressed } from "@/lib/suppression";
import type { LinkKind } from "./rules";
import { linkInfo, type OwnLink } from "./store";

const WHAT: Record<LinkKind, string> = { audit: "local SEO audit", deep: "local SEO audit", grid: "map rank report", site: "website audit", rank: "Google rankings report" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function emailLink(kind: LinkKind, l: OwnLink, o: { mailboxId: string; to: string; note: string }) {
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.id, o.mailboxId), eq(t.mailboxes.ownerId, l.ownerId ?? ""))).limit(1);
  if (!mb) throw new Error("Pick a mailbox to send from.");
  if (mb.status === "error") throw new Error("That mailbox needs fixing first. Open Mailboxes, or pick another one.");
  const why = await isSuppressed(o.to);
  if (why) throw new Error(`${o.to} is on the do-not-contact list (${why}).`);
  const info = (await linkInfo(kind, l.token, l.name, l.ownerId))!, by = await reportBy(l.ownerId);
  if (info.ended) throw new Error("This link has ended. Pick a later last day first.");
  const from = await fromNameFor(mb.ownerId!, mb.id, mb.fromName || by.agency || mb.email), color = by.accent || "#006cd9";
  const line = `The ${WHAT[kind]} for ${l.name} is ready.`;
  const facts = [info.pass && "The report asks for a password. You get it separately.", info.ends && `The link works until ${new Date(`${info.ends}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.`, "No sign-in is needed."].filter(Boolean).join(" ");
  // a light colour cannot carry white text, so it gets a dark one
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), ink = r * 0.299 + g * 0.587 + b * 0.114 > 160 ? "#0f172a" : "#ffffff";
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:560px">
${o.note ? `<p style="white-space:pre-line">${esc(o.note)}</p>` : ""}<p>${esc(line)}</p>
<p><a href="${esc(info.url)}" style="display:inline-block;background:${color};color:${ink};text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Open the report</a></p>
<p style="color:#475569;font-size:13px">${esc(facts)}</p>
<p style="color:#94a3b8;font-size:12px">If the button does not work, paste this into your browser: ${esc(info.url)}</p><p>${esc(from)}</p></div>`;
  const text = [...(o.note ? [o.note, ""] : []), line, "", info.url, "", facts, "", from].join("\n");
  await sendMail(mb, { from: { name: from, email: mb.email }, to: { email: o.to }, replyTo: mb.replyTo, subject: `Your ${WHAT[kind]}: ${l.name}`.replace(/[\r\n]+/g, " "), html, text, messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {} });
}
