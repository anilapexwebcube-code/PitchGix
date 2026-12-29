import "server-only";
// The audit widget's work on the server, the way the form's modes promise it:
//  - free:   every request gets the free report (the Business Profile audit with its map grid off), emailed.
//  - manual: requests wait for the owner; Approve runs the full audit (a deep audit on a 7 × 7 grid).
//  - auto:   the full audit starts on its own up to the form's number a day; without grid credits the free
//            report goes out instead.
// Reports are built in the background (right after the request, then by the cron tick) and emailed:
// the visitor never has to keep the page open.
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { env } from "@/lib/env";
import { randomToken } from "@/lib/crypto";
import { notify } from "@/lib/notify";
import { sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { isSuppressed } from "@/lib/suppression";
import { finishAudit, pendingSteps, runStep } from "../audits";
import { SEVERITY_ORDER } from "../checks";
import { gradeOf } from "../deep/analysis";
import { createDeep, deepStep, loadDeep, mapsProfile, reportOf } from "../deep/run";
import type { DeepGoal, DeepRival } from "../deep/types";
import { makePoints } from "../grid/geo";
import { onWaterOrPark } from "../grid/land";
import { NoCreditsError } from "../grid/run";
import { takeAuditCredit } from "../audit-credits";
import type { GridBusiness, GridConfig } from "../grid/types";
import { placeDetails } from "../places";
import type { CheckOutcome } from "../types";
import { rivalRanks } from "./rivals";
import { FULL_GRID_SIZE, REUSE_DAYS, WIDGET_GOALS, areaLabel, safeColor, type WidgetLook, type WidgetOptions } from "./types";

export type Widget = typeof t.auditWidgets.$inferSelect;
export type AuditRequest = typeof t.auditRequests.$inferSelect;

const base = () => env.appUrl.replace(/\/$/, "");
const owner = (id: string) => ({ id, role: "member" as const });

export async function widgetByKey(key: string): Promise<Widget | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) return null;
  const [w] = await db.select().from(t.auditWidgets).where(eq(t.auditWidgets.publicKey, key)).limit(1);
  return w ?? null;
}

export const publicLook = (w: Widget): WidgetLook => ({ brandName: w.brandName, brandColor: w.brandColor, logoUrl: w.logoUrl, mode: w.approvalMode });

/** The form's mailbox when it can send (the owner's own, active). */
async function mailboxOf(w: Widget) {
  if (!w.mailboxId) return null;
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.id, w.mailboxId), eq(t.mailboxes.ownerId, w.ownerId))).limit(1);
  return mb && mb.status === "active" ? mb : null;
}

// ---------- a request comes in ----------

export type StartInput = {
  placeId: string; placeName: string; placeAddress: string; options: WidgetOptions;
  name: string; email: string; phone: string; referrer: string;
};
/** Decided by the route before anything is read: spam is saved as spam, a held request waits for the owner. */
export type Gate = { blocked: "bot" | "throwaway" | null; held: "cap" | "burst" | null };

/** Saves the request and starts what the form's mode says. Returns the request's id. */
export async function takeRequest(w: Widget, inp: StartInput, ipHash: string, gate: Gate): Promise<string> {
  const common = {
    widgetId: w.id, ownerId: w.ownerId, name: inp.name, email: inp.email, phone: inp.phone, options: inp.options,
    referrer: inp.referrer, ipHash,
  };
  if (gate.blocked) {
    // nothing is read from Google for spam: the business is what the browser said
    const business: GridBusiness = { name: inp.placeName, placeId: inp.placeId, cid: "", address: inp.placeAddress, category: "", website: "", mapsUrl: "", rating: null, reviews: null, lat: null, lng: null, country: "" };
    const [r] = await db.insert(t.auditRequests).values({ ...common, business, stage: "blocked", reason: gate.blocked }).returning({ id: t.auditRequests.id });
    return r.id;
  }
  const p = await placeDetails(inp.placeId, inp.placeName, inp.placeAddress);
  const business: GridBusiness = {
    name: p.name, placeId: p.placeId, cid: p.cid, address: p.address, category: p.category, website: p.website, mapsUrl: p.mapsUrl,
    rating: p.rating, reviews: p.reviews, lat: p.lat, lng: p.lng, country: p.country ?? "", photo: p.photo,
  };
  const phone = inp.phone; // only what the person typed: the listing's number is the business's, not theirs
  const [found] = await db.select().from(t.gmbClients)
    .where(and(eq(t.gmbClients.placeId, business.placeId), eq(t.gmbClients.createdBy, w.ownerId))).orderBy(desc(t.gmbClients.createdAt)).limit(1);
  const client = found ?? (await db.insert(t.gmbClients).values({
    name: business.name, placeId: business.placeId, mapsUrl: business.mapsUrl, website: business.website, address: business.address,
    keywords: inp.options.keywords, createdBy: w.ownerId, notes: `From the audit widget “${w.name}”: ${inp.name} <${inp.email}>${phone ? `, ${phone}` : ""}.`,
  }).returning())[0];
  const [lead] = await db.insert(t.auditRequests).values({ ...common, phone, business, clientId: client.id, stage: "pending", reason: gate.held ?? "" }).returning();

  if (!gate.held) try {
    const reused = await reuseReport(lead);
    if (!reused) {
      if (w.approvalMode === "free") await startFree(lead.id);
      else if (w.approvalMode === "manual") await startQuick(lead.id);
      else if (w.approvalMode === "auto") {
        const [{ n }] = await db.select({ n: count() }).from(t.auditRequests)
          .where(and(eq(t.auditRequests.widgetId, w.id), eq(t.auditRequests.autoRun, true), gte(t.auditRequests.createdAt, sql`now() - interval '1 day'`)));
        if (n >= w.autoDailyMax) {
          await db.update(t.auditRequests).set({ reason: "auto_cap" }).where(eq(t.auditRequests.id, lead.id));
          await startQuick(lead.id);
        }
        else {
          try { await startFull(lead.id, true); }
          catch (e) {
            if (!(e instanceof NoCreditsError)) throw e;
            await startFree(lead.id, "sent_free");
          }
        }
      }
    }
  } catch (e) {
    // no audit credits: the request waits for the owner, as one without grid credits does
    if (!(e instanceof NoCreditsError)) throw e;
    await db.update(t.auditRequests).set({ stage: "queued", reason: "no_credits" }).where(eq(t.auditRequests.id, lead.id));
  }
  await notify([w.ownerId], {
    kind: "audit_lead", title: `New audit request: ${business.name}`,
    body: `${inp.name} (${inp.email}) asked for an audit from “${w.name}”.`, href: "/gmb/audit-widget",
  });
  return lead.id;
}

/** The same business audited for this owner within a week: the new request gets that report, at no cost. */
async function reuseReport(lead: AuditRequest): Promise<boolean> {
  const [prev] = await db.select().from(t.auditRequests).where(and(
    eq(t.auditRequests.ownerId, lead.ownerId), ne(t.auditRequests.id, lead.id), inArray(t.auditRequests.stage, ["ready", "delivered"]),
    sql`${t.auditRequests.business}->>'placeId' = ${lead.business.placeId}`, gte(t.auditRequests.createdAt, sql`now() - make_interval(days => ${REUSE_DAYS})`),
  )).orderBy(sql`case when ${t.auditRequests.tier} = 'full' then 0 else 1 end`, desc(t.auditRequests.createdAt)).limit(1);
  if (!prev?.auditId) return false;
  await db.update(t.auditRequests).set({
    tier: prev.tier, auditId: prev.auditId, deepId: prev.deepId, score: prev.score, auditScore: prev.auditScore, stage: "ready", reason: "reused",
  }).where(eq(t.auditRequests.id, lead.id));
  return true;
}

/** A new Business Profile audit of the request's business with its map grid off (the map needs grid credits). */
async function newFreeAudit(id: string): Promise<string> {
  const [lead] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, id)).limit(1);
  if (!lead?.clientId) throw new Error("This request has no business to audit.");
  const [client] = await db.select().from(t.gmbClients).where(eq(t.gmbClients.id, lead.clientId)).limit(1);
  const [done] = await db.select({ id: t.gmbAudits.id }).from(t.gmbAudits).where(and(eq(t.gmbAudits.clientId, lead.clientId), eq(t.gmbAudits.status, "done"))).limit(1);
  const [a] = await db.transaction(async (tx) => {
    await takeAuditCredit(tx, lead.business.name, lead.ownerId);
    return tx.insert(t.gmbAudits).values({
      clientId: lead.clientId!, kind: done ? "followup" : "first", website: client?.website || lead.business.website, keywords: lead.options.keywords,
      profile: mapsProfile(lead.business), createdBy: lead.ownerId,
      results: { grid: { ok: false, at: new Date().toISOString(), error: "The map of the whole area is part of the full audit." } },
    }).returning({ id: t.gmbAudits.id });
  });
  return a.id;
}

/** The free report: built now and emailed when it is done. */
export async function startFree(id: string, reason = ""): Promise<void> {
  const auditId = await newFreeAudit(id);
  await db.update(t.auditRequests).set({ tier: "free", auditId, deepId: null, stage: "running", score: null, auditScore: null, reason, error: "" }).where(eq(t.auditRequests.id, id));
}

/** The quick score of a request that waits for the owner: the free audit, built but not sent (no grid credits). */
async function startQuick(id: string): Promise<void> {
  const auditId = await newFreeAudit(id);
  await db.update(t.auditRequests).set({ tier: "free", auditId, deepId: null, score: null, auditScore: null }).where(eq(t.auditRequests.id, id));
}

/** Stages that wait for the owner; their quick score is worked on in the background. */
const WAITING = ["pending", "queued", "rejected"] as const;
const needsQuick = (l: AuditRequest) => (WAITING as readonly string[]).includes(l.stage) && l.tier === "free" && !!l.auditId && l.score == null;

/** Owner's choice for a waiting request: send it the free report (its quick audit), using no grid credits. */
export async function releaseFree(id: string): Promise<void> {
  const [lead] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, id)).limit(1);
  if (!lead) throw new Error("That request no longer exists.");
  if (!(WAITING as readonly string[]).includes(lead.stage)) throw new Error("This request is not waiting for you.");
  if (!lead.auditId || lead.tier !== "free") { await startFree(id); return; }
  const [a] = await db.select({ status: t.gmbAudits.status, score: t.gmbAudits.score }).from(t.gmbAudits).where(eq(t.gmbAudits.id, lead.auditId)).limit(1);
  if (!a) { await startFree(id); return; }
  if (a.status !== "done") { await db.update(t.auditRequests).set({ stage: "running", reason: "", error: "" }).where(eq(t.auditRequests.id, id)); return; }
  await db.update(t.auditRequests).set({ stage: "ready", score: a.score, reason: "", error: "" }).where(eq(t.auditRequests.id, id));
  await sendReport(id);
}

/** The full audit: a deep audit of the visitor's searches on a 7 × 7 grid, against the competitors they picked. Throws NoCreditsError. */
export async function startFull(id: string, auto: boolean): Promise<void> {
  const [lead] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, id)).limit(1);
  if (!lead) throw new Error("That request no longer exists.");
  const b = lead.business, o = lead.options;
  if (b.lat == null || b.lng == null) throw new Error("Google gave no location for this business, so its map cannot be built.");
  const centre = { lat: b.lat, lng: b.lng };
  const spacingM = Math.round(o.spacingKm * 1000);
  const all = makePoints({ shape: "square", centre, size: FULL_GRID_SIZE, spacingM, polygon: [] });
  const wet = await onWaterOrPark(all).catch(() => null);
  const points = wet ? all.filter((_, i) => !wet[i]) : all, skipped = wet ? all.filter((_, i) => wet[i]) : [];
  if (!points.length) throw new Error("Every point of this map is on water or in a park.");
  const config: GridConfig = {
    business: b, lat: centre.lat, lng: centre.lng, unit: o.unit, shape: "square", size: FULL_GRID_SIZE, spacingM, polygon: [], points, skipped,
    keywords: o.keywords,
  };
  const rivals: DeepRival[] = o.competitors.filter((r) => r.placeId !== b.placeId)
    .map((r) => ({ ...r, target: r.placeId === o.beat, details: null, site: null }));
  const goal: DeepGoal = o.goal;
  const notes = [o.notes, `Asked for by ${lead.name} <${lead.email}> through the audit widget.`].filter(Boolean).join("\n\n");
  const deepId = await createDeep(lead.ownerId, { config, name: "", rivals, goal, notes });
  const [d] = await db.select({ auditId: t.gmbDeepAudits.auditId }).from(t.gmbDeepAudits).where(eq(t.gmbDeepAudits.id, deepId));
  await db.update(t.auditRequests).set({ tier: "full", deepId, auditId: d?.auditId ?? null, stage: "running", autoRun: auto, score: null, auditScore: null, reason: "", error: "" })
    .where(eq(t.auditRequests.id, id));
}

// ---------- the background work ----------

/** Claims the request for one runner for a while; false when another runner has it. */
async function claim(id: string, seconds: number): Promise<boolean> {
  const r = await db.update(t.auditRequests).set({ leaseUntil: sql`now() + make_interval(secs => ${seconds})` })
    .where(and(eq(t.auditRequests.id, id), or(isNull(t.auditRequests.leaseUntil), lt(t.auditRequests.leaseUntil, sql`now()`))))
    .returning({ id: t.auditRequests.id });
  return r.length > 0;
}
const release = (id: string) => db.update(t.auditRequests).set({ leaseUntil: null }).where(eq(t.auditRequests.id, id));

/** Moves a running request forward until `deadline` (ms): runs its audit steps, and when it is done, emails it. */
export async function advance(id: string, deadline: number): Promise<void> {
  if (!(await claim(id, Math.max(30, Math.ceil((deadline - Date.now()) / 1000) + 60)))) return;
  try {
    const [lead] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, id)).limit(1);
    if (lead && needsQuick(lead)) {
      const score = await runFreeAudit(lead, deadline);
      if (score !== false) await db.update(t.auditRequests).set({ score }).where(eq(t.auditRequests.id, id));
      return;
    }
    if (!lead || lead.stage !== "running") return;
    const finished = lead.tier === "full" ? await advanceFull(lead, deadline) : await advanceFree(lead, deadline);
    if (!finished) return;
    const [w] = await db.select().from(t.auditWidgets).where(eq(t.auditWidgets.id, lead.widgetId)).limit(1);
    if (w?.autoSendReport) {
      await sendReport(lead.id).catch((e) => db.update(t.auditRequests).set({ error: (e as Error).message.slice(0, 300) }).where(eq(t.auditRequests.id, id)));
    }
  } catch (e) {
    console.error("[audit widget] advance", e);
    await db.update(t.auditRequests).set({ stage: "failed", error: "The audit could not be finished." }).where(eq(t.auditRequests.id, id));
  } finally {
    await release(id);
  }
}

/** Runs the request's free audit until `deadline`: its score when it is done, false when there was not time. */
async function runFreeAudit(lead: AuditRequest, deadline: number): Promise<number | null | false> {
  if (!lead.auditId || !lead.clientId) throw new Error("no audit");
  const [client] = await db.select().from(t.gmbClients).where(eq(t.gmbClients.id, lead.clientId)).limit(1);
  for (;;) {
    const [a] = await db.select().from(t.gmbAudits).where(eq(t.gmbAudits.id, lead.auditId)).limit(1);
    if (!a || !client) throw new Error("no audit");
    if (a.status === "done") return a.score;
    const next = pendingSteps(a)[0];
    if (!next) { await finishAudit(a.id); continue; }
    if (Date.now() > deadline) return false;
    await runStep(a, client, next);
  }
}

async function advanceFree(lead: AuditRequest, deadline: number): Promise<boolean> {
  const score = await runFreeAudit(lead, deadline);
  if (score === false) return false;
  await db.update(t.auditRequests).set({ stage: "ready", score }).where(and(eq(t.auditRequests.id, lead.id), eq(t.auditRequests.stage, "running")));
  return true;
}

async function advanceFull(lead: AuditRequest, deadline: number): Promise<boolean> {
  if (!lead.deepId) throw new Error("no deep audit");
  let turn: "checks" | "scan" = "checks", last = "";
  for (;;) {
    const p = await deepStep(lead.deepId, owner(lead.ownerId), turn);
    if (!p) throw new Error("no deep audit");
    if (p.done) break;
    // nothing moved (the map waits on the grid tick): the next tick carries on
    const now = JSON.stringify(p);
    if (Date.now() > deadline || now === last) return false;
    last = now;
    turn = p.checks?.pending.length || p.rivals.read < p.rivals.total ? "checks" : "scan";
  }
  const l = await loadDeep(lead.deepId, owner(lead.ownerId));
  const r = l ? reportOf(l) : null;
  await db.update(t.auditRequests).set({ stage: "ready", score: l?.audit?.score ?? null, auditScore: r?.score ?? null })
    .where(and(eq(t.auditRequests.id, lead.id), eq(t.auditRequests.stage, "running")));
  return true;
}

/** Called every minute (cron and worker): moves running requests forward. */
export async function widgetTick(deadline: number): Promise<void> {
  const rows = await db.select({ id: t.auditRequests.id }).from(t.auditRequests)
    .where(and(
      or(eq(t.auditRequests.stage, "running"), and(inArray(t.auditRequests.stage, [...WAITING]), isNotNull(t.auditRequests.auditId), isNull(t.auditRequests.score),
        eq(t.auditRequests.tier, "free"), gte(t.auditRequests.createdAt, sql`now() - interval '2 days'`))),
      or(isNull(t.auditRequests.leaseUntil), lt(t.auditRequests.leaseUntil, sql`now()`)),
    ))
    .orderBy(t.auditRequests.createdAt).limit(6);
  for (const r of rows) {
    if (Date.now() > deadline) return;
    await advance(r.id, deadline);
  }
}

/** Right after a request: the "we have it" email, the owner's lead email, then as much of the report as fits. */
export async function afterRequest(id: string, deadline: number): Promise<void> {
  const [lead] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, id)).limit(1);
  if (!lead || lead.stage === "blocked") return;
  const [w] = await db.select().from(t.auditWidgets).where(eq(t.auditWidgets.id, lead.widgetId)).limit(1);
  if (!w) return;
  const mb = await mailboxOf(w);
  if (mb) await receivedMail(lead, w, mb).catch((e) => console.error("[audit widget] received mail", e));
  // the quick score or the report first (as much as fits), so the owner's email can carry the score
  if (lead.stage === "running" || needsQuick(lead)) await advance(id, deadline - 8_000);
  else if (lead.stage === "ready" && w.autoSendReport) await sendReport(id).catch(() => undefined);
  if (mb && w.notifyOwner) {
    const [now] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, id)).limit(1);
    if (now) await ownerMail(now, w, mb).catch((e) => console.error("[audit widget] owner mail", e));
  }
}

// ---------- emails ----------

type Mailbox = typeof t.mailboxes.$inferSelect;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const brandOf = (w: Widget, mb: Mailbox) => w.brandName.trim() || mb.fromName || "our team";

function wrap(w: Widget, mb: Mailbox, body: string) {
  const logo = /^https:\/\//i.test(w.logoUrl) ? `<p><img src="${esc(w.logoUrl)}" alt="${esc(brandOf(w, mb))}" style="max-height:44px;max-width:200px"></p>` : "";
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:560px">${logo}${body}<p>${esc(brandOf(w, mb))}</p></div>${mb.signatureHtml ? `<div>${mb.signatureHtml}</div>` : ""}`;
}
const button = (w: Widget, href: string, label: string) =>
  `<p><a href="${esc(href)}" style="display:inline-block;background:${safeColor(w.brandColor)};color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:bold">${esc(label)}</a></p>`;

async function send(mb: Mailbox, w: Widget, to: { name?: string; email: string }, subject: string, html: string, text: string) {
  await sendMail(mb, {
    from: { name: brandOf(w, mb), email: mb.email }, to, replyTo: mb.replyTo, subject, html, text,
    messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {},
  });
}

async function receivedMail(lead: AuditRequest, w: Widget, mb: Mailbox) {
  if (lead.receivedMailAt || (await isSuppressed(lead.email))) return;
  const first = lead.name.split(/\s+/)[0] || "there", biz = lead.business.name;
  const free = lead.tier === "free" && (lead.stage === "running" || lead.stage === "ready");
  const line = free
    ? `We are building the free report for ${biz} now and will email it to you in a few minutes.`
    : `We have your request for the full audit of ${biz} and will send it to you shortly.`;
  await send(mb, w, { name: lead.name, email: lead.email }, `We have your audit request: ${biz}`,
    wrap(w, mb, `<p>Hi ${esc(first)},</p><p>${esc(line)}</p><p>If it does not show up, check your spam folder, or just reply to this email.</p>`),
    [`Hi ${first},`, "", line, "", "If it does not show up, check your spam folder, or just reply to this email.", "", brandOf(w, mb)].join("\n"));
  await db.update(t.auditRequests).set({ receivedMailAt: new Date() }).where(eq(t.auditRequests.id, lead.id));
}

async function ownerMail(lead: AuditRequest, w: Widget, mb: Mailbox) {
  if (lead.ownerMailAt) return;
  const [u] = await db.select({ email: t.users.email, name: t.users.name }).from(t.users).where(eq(t.users.id, lead.ownerId)).limit(1);
  if (!u) return;
  const o = lead.options;
  const rows: [string, string][] = [
    ["Name", lead.name], ["Email", lead.email], ...(lead.phone ? [["Phone", lead.phone] as [string, string]] : []),
    ["Business", `${lead.business.name}, ${lead.business.address}`],
    ...(lead.score != null ? [["Quick score", `${lead.score} out of 100 (grade ${gradeOf(lead.score)})`] as [string, string]] : []),
    ["Searches", o.keywords.join(", ")],
    ["Area", areaLabel(o.unit, o.spacingKm)],
    ...(o.competitors.length ? [["Competitors", o.competitors.map((c) => c.name + (c.placeId === o.beat ? " (the one to beat)" : "")).join(", ")] as [string, string]] : []),
    ["Goal", WIDGET_GOALS.find((g) => g.id === o.goal)?.label ?? ""], ...(o.notes ? [["Notes", o.notes] as [string, string]] : []),
    ...(lead.referrer ? [["Page", lead.referrer] as [string, string]] : []),
  ];
  const what = lead.stage === "running" ? (lead.tier === "full" ? "The full audit is running." : "The free report is being built.")
    : lead.stage === "ready" || lead.stage === "delivered" ? "Its report is ready." : "It waits for you: approve the full audit, send the free report, or reject it.";
  const href = `${base()}/gmb/audit-widget`;
  await send(mb, w, { name: u.name, email: u.email }, `New audit request: ${lead.business.name}`,
    wrap(w, mb, `<p>A new request came in from your form “${esc(w.name)}”. ${esc(what)}</p><table style="border-collapse:collapse;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#64748b;vertical-align:top">${esc(k)}</td><td style="padding:3px 0">${esc(v)}</td></tr>`).join("")}</table>${button(w, href, "Open the audit requests")}`),
    [`A new request came in from your form "${w.name}". ${what}`, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", href].join("\n"));
  await db.update(t.auditRequests).set({ ownerMailAt: new Date() }).where(eq(t.auditRequests.id, lead.id));
}

const topFails = (checks: CheckOutcome[] | undefined) =>
  (checks ?? []).filter((c) => c.status === "fail").sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity]).slice(0, 3);

/** Emails the finished report to the visitor (from the form's mailbox) and marks the request as sent. */
export async function sendReport(requestId: string): Promise<void> {
  const [lead] = await db.select().from(t.auditRequests).where(eq(t.auditRequests.id, requestId)).limit(1);
  if (!lead) throw new Error("That request no longer exists.");
  if (lead.stage !== "ready" && lead.stage !== "delivered") throw new Error("The report is not ready yet.");
  const [w] = await db.select().from(t.auditWidgets).where(eq(t.auditWidgets.id, lead.widgetId)).limit(1);
  if (!w?.mailboxId) throw new Error("Pick the mailbox this form sends from in its settings first.");
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.id, w.mailboxId), eq(t.mailboxes.ownerId, w.ownerId))).limit(1);
  if (!mb) throw new Error("The form's mailbox was removed. Pick another one in its settings.");
  if (mb.status !== "active") throw new Error(`${mb.email} is ${mb.status}. Resume it on the Mailboxes page first.`);
  const why = await isSuppressed(lead.email);
  if (why) throw new Error(`${lead.email} is on the do-not-contact list (${why}).`);

  const [a] = lead.auditId ? await db.select().from(t.gmbAudits).where(eq(t.gmbAudits.id, lead.auditId)).limit(1) : [];
  const full = lead.tier === "full" && !!lead.deepId;
  let link: string, score: number | null;
  if (full) {
    const [d] = await db.select({ share: t.gmbDeepAudits.shareToken }).from(t.gmbDeepAudits).where(eq(t.gmbDeepAudits.id, lead.deepId!)).limit(1);
    if (!d) throw new Error("The full audit of this request was deleted.");
    const share = d.share ?? randomToken(24);
    if (!d.share) await db.update(t.gmbDeepAudits).set({ shareToken: share }).where(eq(t.gmbDeepAudits.id, lead.deepId!));
    link = `${base()}/r/deep/${share}`;
    score = lead.auditScore ?? lead.score;
  } else {
    if (!a) throw new Error("The report of this request was deleted.");
    const share = a.shareToken ?? randomToken(24);
    if (!a.shareToken) await db.update(t.gmbAudits).set({ shareToken: share }).where(eq(t.gmbAudits.id, a.id));
    link = `${base()}/r/${share}`;
    score = a.score;
  }
  const first = lead.name.split(/\s+/)[0] || "there", biz = lead.business.name;
  const fails = topFails(a?.summary?.checks);
  const ranks = full ? [] : rivalRanks(a?.results.rank?.ok ? a.results.rank.data : null, lead.business, lead.options.competitors);
  const where = (p: number | null) => (p ? `#${p}` : "not in the top 20");
  const rankHtml = ranks.length ? `<p style="margin-bottom:6px">Where you rank at your own address:</p><ul style="padding-left:20px;margin-top:0">${ranks.map((k) =>
    `<li style="margin:0 0 6px"><b>${esc(k.keyword)}</b>: you ${where(k.you)}${k.rivals.map((r) => `, ${esc(r.name)} ${where(r.position)}`).join("")}</li>`).join("")}</ul>` : "";
  const kind = full ? "full local SEO audit" : "free audit";
  const subject = full ? `Your full local SEO audit: ${biz}` : `Your free Google Business Profile audit: ${biz}`;
  const scored = score != null ? ` It scored ${score} out of 100.` : "";
  const upsell = "The full audit maps where you rank across your whole area, street by street, and compares you with your competitors. Reply to this email and we will set it up.";
  const html = wrap(w, mb, `<p>Hi ${esc(first)},</p><p>Your ${kind} of <b>${esc(biz)}</b> is ready.${score != null ? ` It scored <b>${score} out of 100</b>.` : ""}</p>${rankHtml}${fails.length ? `<p style="margin-bottom:6px">The first things to fix:</p><ul style="padding-left:20px;margin-top:0">${fails.map((c) => `<li style="margin:0 0 6px">${esc(c.label)}</li>`).join("")}</ul>` : ""}${button(w, link, "Open your report")}${full ? "" : `<p>${upsell}</p>`}`);
  const text = [`Hi ${first},`, "", `Your ${kind} of ${biz} is ready.${scored}`,
    ...(ranks.length ? ["", "Where you rank at your own address:", ...ranks.map((k) => `- ${k.keyword}: you ${where(k.you)}${k.rivals.map((r) => `, ${r.name} ${where(r.position)}`).join("")}`)] : []),
    ...(fails.length ? ["", "The first things to fix:", ...fails.map((c) => `- ${c.label}`)] : []), "", `Open your report: ${link}`,
    ...(full ? [] : ["", upsell]), "", brandOf(w, mb)].join("\n");
  await send(mb, w, { name: lead.name, email: lead.email }, subject, html, text);
  await db.update(t.auditRequests).set({ stage: "delivered", emailedAt: new Date(), error: "" }).where(eq(t.auditRequests.id, lead.id));
}
