// POST /api/embed/audit: the public audit widget on other websites (no account).
//   { action: "place", key, placeId, name, address }   → the picked business: location, website, phone
//   { action: "ideas", key, name, category, country }   → search term ideas
//   { action: "rivals", key, placeId, cid, name, lat, lng, keyword, country } → businesses near it for the first search
//   { action: "start", key, ... }                       → saves the request; the report is emailed later
// Every call is limited per network and for all visitors together. A request past the form's daily number,
// or one of several from the same network in an hour, is saved but waits for the owner. Spam (the hidden
// "hp" field, a form sent in under 3 seconds, a throwaway inbox) is saved as spam and nothing runs.
import { after, connection } from "next/server";
import { z } from "zod";
import { and, count, eq, gte, ne, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { aiEnabled } from "@/lib/ai";
import { clientIp } from "@/lib/auth";
import { sign } from "@/lib/crypto";
import { MAP_SPAN } from "@/lib/gmb/map-check";
import { aiIdeas, plainIdeas } from "@/lib/gmb/grid/ai";
import { placeDetails, positionOf, rankedNear } from "@/lib/gmb/places";
import { ALLOWANCES, spendAllowance } from "@/lib/gmb/tool-allowance";
import { jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";
import { AREAS, MAX_WIDGET_KEYWORDS, MAX_WIDGET_RIVALS, WIDGET_GOALS, isThrowawayEmail, type WidgetGoal } from "@/lib/gmb/widget/types";
import { afterRequest, takeRequest, widgetByKey } from "@/lib/gmb/widget/run";

export const maxDuration = 60;

const key = z.string().max(64);
const placeId = z.string().regex(/^ChIJ[\w-]{10,200}$/, "Pick your business from the list.");
const line = (n: number) => z.string().trim().max(n);
const keyword = z.string().trim().min(2).max(80).transform((k) => k.replace(/\s+/g, " ").toLowerCase());

const Place = z.object({ action: z.literal("place"), key, placeId, name: line(200).min(1), address: line(300) });
const Ideas = z.object({ action: z.literal("ideas"), key, name: line(200), category: line(120), country: line(4) });
const Rivals = z.object({
  action: z.literal("rivals"), key, placeId, cid: z.string().regex(/^\d{0,24}$/), name: line(200),
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), keyword, country: line(4),
});
const Rival = z.object({
  name: line(200).min(1), placeId: z.string().regex(/^[\w-]{0,300}$/), cid: z.string().regex(/^\d{0,24}$/), address: line(400), category: line(120),
  rating: z.number().min(0).max(5).nullable(), reviews: z.number().int().min(0).nullable(), photo: z.string().url().max(2000).optional(),
});
const Start = z.object({
  action: z.literal("start"), key, placeId,
  // only to find the listing again on Google Maps: what is stored comes from Google, and must have this place id
  placeName: line(200).min(1, "Pick your business from the list."), placeAddress: line(300),
  keywords: z.array(keyword).min(1, "Add at least one search term.").max(MAX_WIDGET_KEYWORDS),
  unit: z.enum(["km", "mi"]),
  spacingKm: z.number().refine((n) => [...AREAS.km, ...AREAS.mi].some((a) => Math.abs(a.km - n) < 0.001), "Pick the service area."),
  competitors: z.array(Rival).max(MAX_WIDGET_RIVALS),
  beat: z.string().max(300).nullable(),
  goal: z.string().refine((g) => WIDGET_GOALS.some((x) => x.id === g), "Pick a goal."),
  notes: line(1000),
  name: line(80).min(2, "Enter your name."),
  email: z.string().trim().toLowerCase().max(200).email("Enter a valid email address."),
  phone: line(30).regex(/^[+\d\s().-]*$/, "Enter a valid phone number."),
  referrer: z.string().max(500),
  startedAt: z.number().int(),
  hp: z.string().max(200),
});
const Body = z.discriminatedUnion("action", [Place, Ideas, Rivals, Start]);

async function liveWidget(k: string) {
  const w = await widgetByKey(k);
  if (!w) throw new ToolRequestError("This audit form is not available.", 404);
  if (!w.active) throw new ToolRequestError("This audit form is paused. Please try again later.", 409);
  return w;
}

export async function POST(request: Request) {
  await connection();
  try {
    const parsed = Body.safeParse(await readJson(request, 8_192));
    if (!parsed.success) throw new ToolRequestError(parsed.error.issues[0]?.message ?? "Check the form and try again.", 400);
    const d = parsed.data;
    const w = await liveWidget(d.key);

    if (d.action === "place") {
      await spendAllowance(ALLOWANCES.widgetLookup);
      const p = await placeDetails(d.placeId, d.name, d.address).catch(() => {
        throw new ToolRequestError("We couldn’t read that Google listing right now. Please try again in a minute.", 502);
      });
      return jsonOk({
        placeId: p.placeId, cid: p.cid, name: p.name, address: p.address, category: p.category, website: p.website, phone: p.phone ?? "",
        lat: p.lat, lng: p.lng, country: p.country ?? "",
      });
    }

    if (d.action === "ideas") {
      await spendAllowance(ALLOWANCES.widgetIdeas);
      const b = { name: d.name, category: d.category, country: d.country, placeId: "", cid: "", address: "", website: "", mapsUrl: "", rating: null, reviews: null, lat: null, lng: null };
      let ideas = plainIdeas(b, "");
      if (await aiEnabled()) ideas = await aiIdeas(b, "", w.ownerId).catch(() => ideas);
      return jsonOk({ keywords: ideas.map((k) => k.toLowerCase()).slice(0, 10) });
    }

    if (d.action === "rivals") {
      await spendAllowance(ALLOWANCES.widgetLookup);
      const list = await rankedNear(d.keyword, d.lat, d.lng, MAP_SPAN, d.country || undefined).catch(() => null);
      if (!list) return jsonOk({ items: [], note: "We could not load nearby businesses just now. You can skip this step." });
      const mine = positionOf(list, { placeId: d.placeId, cid: d.cid, name: d.name });
      const items = list.map((p, i) => ({ p, position: i + 1 })).filter((x) => x.position !== mine).slice(0, 12)
        .map(({ p, position }) => ({ name: p.name, placeId: p.placeId, cid: p.cid, address: p.address, category: p.category, rating: p.rating, reviews: p.reviews, photo: p.photo, position }));
      return jsonOk({ items, note: items.length ? "" : "No nearby businesses came back for that search. You can skip this step." });
    }

    // start
    await spendAllowance(ALLOWANCES.widgetRequest);
    const ip = (await clientIp()) ?? "";
    const ipHash = ip ? sign(ip, "audit-widget-ip") : "";
    const bot = !!d.hp || Date.now() - d.startedAt < 3_000;
    const blocked = bot ? "bot" as const : isThrowawayEmail(d.email) ? "throwaway" as const : null;
    let held: "cap" | "burst" | null = null;
    if (!blocked) {
      const live = and(eq(t.auditRequests.widgetId, w.id), ne(t.auditRequests.stage, "blocked"));
      const [[day], [hour]] = await Promise.all([
        db.select({ n: count() }).from(t.auditRequests).where(and(live, gte(t.auditRequests.createdAt, sql`now() - interval '1 day'`))),
        ipHash
          ? db.select({ n: count() }).from(t.auditRequests).where(and(live, eq(t.auditRequests.ipHash, ipHash), gte(t.auditRequests.createdAt, sql`now() - interval '1 hour'`)))
          : Promise.resolve([{ n: 0 }]),
      ]);
      held = day.n >= w.dailyLimit ? "cap" : hour.n >= 3 ? "burst" : null;
    }
    const competitors = d.competitors.filter((c) => c.placeId !== d.placeId);
    const id = await takeRequest(w, {
      placeId: d.placeId, placeName: d.placeName, placeAddress: d.placeAddress, name: d.name, email: d.email, phone: d.phone,
      referrer: d.referrer.slice(0, 500),
      options: {
        keywords: [...new Set(d.keywords)], unit: d.unit, spacingKm: d.spacingKm, competitors,
        beat: d.beat && competitors.some((c) => c.placeId === d.beat) ? d.beat : null, goal: d.goal as WidgetGoal, notes: d.notes,
      },
    }, ipHash, { blocked, held }).catch((e) => {
      console.error("[audit widget] start", e);
      throw new ToolRequestError("We couldn’t read that Google listing right now. Please try again in a minute.", 502);
    });
    // the emails and the report go on after the answer, so the visitor is not kept waiting
    const started = Date.now();
    after(() => afterRequest(id, started + 50_000).catch((e) => console.error("[audit widget] after", e)));
    return jsonOk({ ok: true });
  } catch (e) {
    if (!(e instanceof ToolRequestError)) console.error("[audit widget]", e);
    return e instanceof ToolRequestError ? jsonError(e.message, e.status) : jsonError("Something went wrong. Please try again.", 500);
  }
}
