import "server-only";
// The audit widget's work on the server: a visitor's request becomes a client, a short Business Profile
// audit and a lead for the widget's owner. The visitor's browser drives the audit one step at a time.
// The short audit leaves out the map of the whole area (it needs grid credits): that stays for the full audit.
import { and, desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { env } from "@/lib/env";
import { randomToken, sign, verify } from "@/lib/crypto";
import { notify } from "@/lib/notify";
import { sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { isSuppressed } from "@/lib/suppression";
import { finishAudit, pendingSteps, runStep, stepsFor } from "../audits";
import { SEVERITY_ORDER } from "../checks";
import { mapsProfile } from "../deep/run";
import { placeDetails } from "../places";
import type { GridBusiness } from "../grid/types";
import type { StepName } from "../types";
import { lookText, safeColor } from "./types";

export type Widget = typeof t.auditWidgets.$inferSelect;
export type AuditRequest = typeof t.auditRequests.$inferSelect;

const TOKEN_PURPOSE = "audit-widget-request";
export const LOCKED_MAP = "The map of your whole area, with your competitors at every point, is part of the full audit.";

const STEP_TEXT: Record<StepName, string> = {
  listing: "Reading your Google listing", rank: "Checking where you rank", grid: "Mapping your area", website: "Reading your website",
  ai: "Checking AI search access", speed_mobile: "Testing mobile speed", speed_desktop: "Testing desktop speed",
};

export async function widgetByKey(key: string): Promise<Widget | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) return null;
  const [w] = await db.select().from(t.auditWidgets).where(eq(t.auditWidgets.publicKey, key)).limit(1);
  return w ?? null;
}

export const reportUrl = (shareToken: string) => `${env.appUrl.replace(/\/$/, "")}/r/${shareToken}`;

export type StartInput = { placeId: string; placeName: string; placeAddress: string; keywords: string[]; name: string; email: string; phone: string; source: string };

/** Reads the listing, then makes (or reuses) the owner's client, the audit and the lead. */
export async function startRequest(w: Widget, inp: StartInput, ipHash: string): Promise<{ id: string; token: string }> {
  const p = await placeDetails(inp.placeId, inp.placeName, inp.placeAddress);
  const business: GridBusiness = {
    name: p.name, placeId: p.placeId, cid: p.cid, address: p.address, category: p.category, website: p.website, mapsUrl: p.mapsUrl,
    rating: p.rating, reviews: p.reviews, lat: p.lat, lng: p.lng, country: p.country ?? "", photo: p.photo,
  };
  const [found] = await db.select().from(t.gmbClients)
    .where(and(eq(t.gmbClients.placeId, business.placeId), eq(t.gmbClients.createdBy, w.ownerId))).orderBy(desc(t.gmbClients.createdAt)).limit(1);
  const client = found ?? (await db.insert(t.gmbClients).values({
    name: business.name, placeId: business.placeId, mapsUrl: business.mapsUrl, website: business.website, address: business.address,
    phone: p.phone.slice(0, 40), keywords: inp.keywords, createdBy: w.ownerId, notes: `From the audit widget “${w.name}”.`,
  }).returning())[0];
  const [earlier] = await db.select({ id: t.gmbAudits.id }).from(t.gmbAudits).where(and(eq(t.gmbAudits.clientId, client.id), eq(t.gmbAudits.status, "done"))).limit(1);
  const [audit] = await db.insert(t.gmbAudits).values({
    clientId: client.id, kind: earlier ? "followup" : "first", website: client.website || business.website, keywords: inp.keywords,
    profile: mapsProfile(business), createdBy: w.ownerId,
    results: { grid: { ok: false, at: new Date().toISOString(), error: LOCKED_MAP } },
    // instant: the visitor gets the report link as soon as it is done
    shareToken: w.mode === "instant" ? randomToken(24) : null,
  }).returning({ id: t.gmbAudits.id });
  const token = randomToken(24);
  const [req] = await db.insert(t.auditRequests).values({
    widgetId: w.id, ownerId: w.ownerId, name: inp.name, email: inp.email, phone: inp.phone, business, keywords: inp.keywords,
    clientId: client.id, auditId: audit.id, source: inp.source, ipHash, tokenHash: sign(token, TOKEN_PURPOSE),
  }).returning({ id: t.auditRequests.id });
  await notify([w.ownerId], {
    kind: "audit_lead", title: `New audit request: ${business.name}`,
    body: `${inp.name} (${inp.email}) asked for an audit from “${w.name}”.`, href: "/gmb/audit-widget",
  });
  return { id: req.id, token };
}

export type RequestView =
  | { state: "checking"; done: number; total: number; now: string }
  | { state: "ready"; score: number | null; reportUrl: string | null; thanks: string }
  | { state: "failed"; message: string };

/** One step of the visitor's audit. Only the browser holding the request's secret may drive it. */
export async function stepRequest(id: string, token: string): Promise<RequestView | null> {
  const [req] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, id)).limit(1);
  if (!req || !verify(token, TOKEN_PURPOSE, req.tokenHash)) return null;
  const [w] = await db.select().from(t.auditWidgets).where(eq(t.auditWidgets.id, req.widgetId)).limit(1);
  if (!w) return null;
  const thanks = lookText(w).thanksText;
  if (req.status === "failed") return { state: "failed", message: "The audit could not be finished. We have your request and will be in touch." };
  if (!req.auditId) return { state: "failed", message: "The audit could not be finished. We have your request and will be in touch." };
  const [a] = await db.select().from(t.gmbAudits).where(eq(t.gmbAudits.id, req.auditId)).limit(1);
  const [client] = a ? await db.select().from(t.gmbClients).where(eq(t.gmbClients.id, a.clientId)).limit(1) : [];
  if (!a || !client) return { state: "failed", message: "The audit could not be finished. We have your request and will be in touch." };

  const ready = (score: number | null) => ({ state: "ready" as const, score, thanks, reportUrl: w.mode === "instant" && a.shareToken ? reportUrl(a.shareToken) : null });
  if (req.status === "ready") return ready(req.score);

  const steps = stepsFor(a), pending = a.status === "done" ? [] : pendingSteps(a);
  if (pending.length) {
    await runStep(a, client, pending[0]);
    const left = pending.length - 1;
    return left ? { state: "checking", done: steps.length - left, total: steps.length, now: STEP_TEXT[pending[1]] } : { state: "checking", done: steps.length, total: steps.length, now: "Scoring the results" };
  }
  await finishAudit(a.id);
  const [after] = await db.select({ score: t.gmbAudits.score }).from(t.gmbAudits).where(eq(t.gmbAudits.id, a.id));
  // only the first browser call that finishes the request marks it ready and sends the email
  const [marked] = await db.update(t.auditRequests).set({ status: "ready", score: after?.score ?? null })
    .where(and(eq(t.auditRequests.id, req.id), eq(t.auditRequests.status, "checking"))).returning({ id: t.auditRequests.id });
  if (marked && w.mode === "instant" && w.mailboxId) await sendReport(req.id).catch((e) => console.error("[audit widget] email", e));
  return ready(after?.score ?? null);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Emails the visitor the link to their report from the widget's mailbox, and marks the lead as sent.
 * Makes the share link when there is none yet (a widget that waits for the owner's review).
 */
export async function sendReport(requestId: string): Promise<void> {
  const [req] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, requestId)).limit(1);
  if (!req?.auditId || req.status !== "ready") throw new Error("The audit of this request is not finished yet.");
  const [w] = await db.select().from(t.auditWidgets).where(eq(t.auditWidgets.id, req.widgetId)).limit(1);
  if (!w?.mailboxId) throw new Error("Pick the mailbox the report goes out from in the widget's settings first.");
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.id, w.mailboxId), eq(t.mailboxes.ownerId, w.ownerId))).limit(1);
  if (!mb) throw new Error("The widget's mailbox was removed. Pick another one in its settings.");
  if (mb.status !== "active") throw new Error(`${mb.email} is ${mb.status}. Resume it on the Mailboxes page first.`);
  const why = await isSuppressed(req.email);
  if (why) throw new Error(`${req.email} is on the do-not-contact list (${why}).`);

  const [a] = await db.select().from(t.gmbAudits).where(eq(t.gmbAudits.id, req.auditId)).limit(1);
  if (!a) throw new Error("The audit of this request was deleted.");
  let share = a.shareToken;
  if (!share) {
    share = randomToken(24);
    await db.update(t.gmbAudits).set({ shareToken: share }).where(eq(t.gmbAudits.id, a.id));
  }
  const link = reportUrl(share);
  const brand = w.brandName.trim() || mb.fromName || "our team";
  const color = safeColor(w.brandColor);
  const top = (a.summary?.checks ?? []).filter((c) => c.status === "fail").sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity]).slice(0, 3);
  const first = req.name.split(/\s+/)[0] || "there";
  const subject = `Your free Google Business Profile audit: ${req.business.name}`;
  const lines = top.map((c) => `<li style="margin:0 0 6px">${esc(c.label)}</li>`).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:560px">
<p>Hi ${esc(first)},</p>
<p>Your audit of <b>${esc(req.business.name)}</b> is ready.${a.score != null ? ` It scored <b>${a.score} out of 100</b>.` : ""}</p>
${lines ? `<p style="margin-bottom:6px">The first things to fix:</p><ul style="padding-left:20px;margin-top:0">${lines}</ul>` : ""}
<p><a href="${esc(link)}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:bold">Open your report</a></p>
<p>The full audit adds your ranking across the whole area and a side-by-side with your competitors. Reply to this email and we will set it up.</p>
<p>${esc(brand)}</p></div>${mb.signatureHtml ? `<div>${mb.signatureHtml}</div>` : ""}`;
  const text = [`Hi ${first},`, "", `Your audit of ${req.business.name} is ready.${a.score != null ? ` It scored ${a.score} out of 100.` : ""}`,
    ...(top.length ? ["", "The first things to fix:", ...top.map((c) => `- ${c.label}`)] : []), "", `Open your report: ${link}`, "",
    "The full audit adds your ranking across the whole area and a side-by-side with your competitors. Reply to this email and we will set it up.", "", brand].join("\n");
  const id = crypto.randomUUID();
  await sendMail(mb, {
    from: { name: mb.fromName || brand, email: mb.email }, to: { name: req.name, email: req.email }, replyTo: mb.replyTo,
    subject, html, text, messageId: newMessageId(id, mb.email), headers: {},
  });
  await db.update(t.auditRequests).set({ decision: "sent", emailedAt: new Date() }).where(eq(t.auditRequests.id, req.id));
}
