// POST /api/embed/audit: the public audit widget on other websites.
//   { action: "start", key, placeId, placeName, placeAddress, keywords, name, email, phone, consent, source, startedAt, company } → { id, token }
//   { action: "step", id, token } → the request's progress, one audit step per call
// No account. Each widget has its own daily limit; each network is limited per widget and per day, and all
// widgets together have a daily cap, since every request reads Google and the business's website.
// "company" is a field people never see: only bots fill it in.
import { connection } from "next/server";
import { z } from "zod";
import { and, count, eq, gte } from "drizzle-orm";
import { db, t } from "@/db";
import { clientIp } from "@/lib/auth";
import { sign } from "@/lib/crypto";
import { consumeRateLimit } from "@/lib/rate-limit";
import { jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";
import { MAX_WIDGET_KEYWORDS, isThrowawayEmail } from "@/lib/gmb/widget/types";
import { startRequest, stepRequest, widgetByKey } from "@/lib/gmb/widget/run";

export const maxDuration = 60;

const Start = z.object({
  action: z.literal("start"),
  key: z.string().max(64),
  placeId: z.string().regex(/^ChIJ[\w-]{10,200}$/, "Pick your business from the list."),
  // only to find the listing again on Google Maps: what is stored comes from Google, and must have this place id
  placeName: z.string().trim().min(1, "Pick your business from the list.").max(200),
  placeAddress: z.string().trim().max(300),
  keywords: z.array(z.string().trim().min(2).max(80)).max(MAX_WIDGET_KEYWORDS).default([]),
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: z.string().trim().toLowerCase().max(200).email("Enter a valid email address."),
  phone: z.string().trim().max(30).regex(/^[+\d\s().-]*$/, "Enter a valid phone number.").default(""),
  consent: z.literal(true, { message: "Tick the box to agree to be contacted about your audit." }),
  source: z.string().max(500).default(""),
  startedAt: z.number().int(),
  company: z.string().max(200).default(""),
});
const Step = z.object({ action: z.literal("step"), id: z.string().uuid(), token: z.string().min(20).max(64) });
const Body = z.discriminatedUnion("action", [Start, Step]);

const DAY = 24 * 60;
const BUSY = "Too many audits were asked for from your network. Please try again later.";

export async function POST(request: Request) {
  await connection();
  try {
    const parsed = Body.safeParse(await readJson(request, 4_096));
    if (!parsed.success) throw new ToolRequestError(parsed.error.issues[0]?.message ?? "Check the form and try again.", 400);
    const ip = await clientIp();
    if (!ip) throw new ToolRequestError("We couldn’t identify your network address. Please try again later.", 503);
    const ipHash = sign(ip, "audit-widget-ip");

    if (parsed.data.action === "step") {
      if (!(await consumeRateLimit(`audit-widget-step:${ipHash}`, { max: 240, windowMin: 15, lockMin: 15 }))) throw new ToolRequestError(BUSY, 429);
      const view = await stepRequest(parsed.data.id, parsed.data.token);
      if (!view) throw new ToolRequestError("This request was not found.", 404);
      return jsonOk(view);
    }

    const d = parsed.data;
    const w = await widgetByKey(d.key);
    if (!w) throw new ToolRequestError("This audit form was not found.", 404);
    if (!w.active) throw new ToolRequestError("This audit form is paused. Please try again later.", 409);
    // a bot: answer as if it worked, and do nothing
    const tooFast = Date.now() - d.startedAt < 4_000;
    if (d.company || tooFast) return jsonOk({ id: crypto.randomUUID(), token: "x".repeat(32), ignored: true });
    if (isThrowawayEmail(d.email)) throw new ToolRequestError("Use your own email address: the report is sent there.", 400);

    if (!(await consumeRateLimit(`audit-widget:${w.id}:${ipHash}`, { max: 3, windowMin: 60, lockMin: 60 }))) throw new ToolRequestError(BUSY, 429);
    if (!(await consumeRateLimit(`audit-widget-net:${ipHash}`, { max: 8, windowMin: DAY, lockMin: DAY }))) throw new ToolRequestError(BUSY, 429);
    const since = new Date(Date.now() - DAY * 60_000);
    const [{ n }] = await db.select({ n: count() }).from(t.auditRequests).where(and(eq(t.auditRequests.widgetId, w.id), gte(t.auditRequests.createdAt, since)));
    if (n >= w.dailyLimit) throw new ToolRequestError("This form has had all the audits it can take today. Please try again tomorrow.", 429);
    if (!(await consumeRateLimit("audit-widget:all", { max: 1_000, windowMin: DAY, lockMin: DAY }))) {
      throw new ToolRequestError("Audits are paused for today. Please try again tomorrow.", 429);
    }

    const out = await startRequest(w, {
      placeId: d.placeId, placeName: d.placeName, placeAddress: d.placeAddress, keywords: [...new Set(d.keywords.map((k) => k.replace(/\s+/g, " ")))], name: d.name, email: d.email, phone: w.askPhone ? d.phone : "",
      source: d.source.slice(0, 500),
    }, ipHash).catch((e) => {
      console.error("[audit widget] start", e);
      throw new ToolRequestError("We couldn’t read that Google listing right now. Please try again in a minute.", 502);
    });
    return jsonOk(out);
  } catch (e) {
    if (!(e instanceof ToolRequestError)) console.error("[audit widget]", e);
    return e instanceof ToolRequestError ? jsonError(e.message, e.status) : jsonError("Something went wrong. Please try again.", 500);
  }
}
