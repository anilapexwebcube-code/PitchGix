"use server";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { aiEnabled } from "@/lib/ai";
import { randomToken } from "@/lib/crypto";
import { isValidTimezone } from "@/lib/schedule";
import { searchPlaces, type PlaceDetails } from "@/lib/gmb/places";
import { aiIdeas, plainIdeas, writeSummary } from "@/lib/gmb/grid/ai";
import { onWaterOrPark } from "@/lib/gmb/grid/land";
import { looksLikeMapsLink, placeFromLink } from "@/lib/gmb/grid/maps-link";
import { distanceM } from "@/lib/gmb/grid/geo";
import { startScan, stepScan, stopScan, type Progress } from "@/lib/gmb/grid/run";
import { nextRun } from "@/lib/gmb/grid/schedule";
import { OK, MAX_KEYWORDS, MAX_POINTS, type AiSummary, type GridBusiness, type GridConfig, type LatLng, type ScheduleRule } from "@/lib/gmb/grid/types";
import type { ActionResult } from "@/components/forms";
import { canSeeGridScan, owned } from "@/lib/scope";

const TOOL = "gmb_grid_scan" as const;
type Res<T> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown, plain: string): { ok: false; error: string } => {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message || plain };
  const m = e instanceof Error ? e.message : "";
  if (!m || /^failed query/i.test(m) || e instanceof TypeError) { console.error("[grid]", e); return { ok: false, error: plain }; }
  return { ok: false, error: m };
};

const uuid = z.string().uuid();
const point = z.object({ lat: z.number().min(-85).max(85), lng: z.number().min(-180).max(180) });
const text = (max: number) => z.string().trim().max(max);
const Business = z.object({
  name: text(200).min(1, "Pick a business first."), placeId: z.string().regex(/^[A-Za-z0-9_-]{0,300}$/), cid: z.string().regex(/^\d{0,24}$/),
  address: text(400), category: text(120), website: text(1000), mapsUrl: text(2000),
  rating: z.number().min(0).max(5).nullable(), reviews: z.number().int().min(0).nullable(),
  lat: point.shape.lat.nullable(), lng: point.shape.lng.nullable(), country: z.string().regex(/^([A-Za-z]{2})?$/),
  photo: z.string().max(500).regex(/^(https:\/\/[a-z0-9]+\.googleusercontent\.com\/[^\s"'<>]+)?$/).optional(),
});
const Config = z.object({
  business: Business, lat: point.shape.lat, lng: point.shape.lng,
  unit: z.enum(["mi", "km"]), shape: z.enum(["square", "round", "draw"]),
  size: z.number().int().min(3).max(13), spacingM: z.number().min(50).max(60_000),
  polygon: z.array(point).max(200),
  points: z.array(point).min(1, "The grid has no points to search.").max(MAX_POINTS, `Use at most ${MAX_POINTS} points.`),
  skipped: z.array(point).max(MAX_POINTS * 2),
  keywords: z.array(text(80).min(1)).min(1, "Add at least one keyword.").max(MAX_KEYWORDS, `Use at most ${MAX_KEYWORDS} keywords.`),
}).refine((c) => c.points.every((p) => distanceM(c, p) < 250_000), "Some points are too far from the centre.");
const Rule = z.object({
  frequency: z.enum(["daily", "weekly", "biweekly", "monthly"]), weekday: z.number().int().min(1).max(7), monthday: z.number().int().min(1).max(28),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time."), timezone: z.string().max(60).refine(isValidTimezone, "Pick a time zone."),
});

// ---------- New scan form ----------

/** Businesses by name, or the one behind a pasted Google Maps link. */
export async function findPlaces(input: string): Promise<Res<{ items: PlaceDetails[] }>> {
  await requireTool(TOOL);
  const q = String(input).slice(0, 2000);
  try { return { ok: true, items: looksLikeMapsLink(q) ? [await placeFromLink(q)] : await searchPlaces(q) }; }
  catch (e) { const r = fail(e, "Google Maps could not be searched. Try again."); return { ...r, error: r.error.replace(/ Or fill the fields by hand\.$/, "") }; }
}

/** The location of an address, area or postcode. */
export async function findCentre(input: string): Promise<Res<LatLng>> {
  await requireTool(TOOL);
  const pair = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(input));
  if (pair) { const p = point.safeParse({ lat: Number(pair[1]), lng: Number(pair[2]) }); return p.success ? { ok: true, ...p.data } : { ok: false, error: "That location is not on the map." }; }
  try {
    const hit = (await searchPlaces(String(input).slice(0, 200))).find((p) => p.lat != null && p.lng != null);
    return hit ? { ok: true, lat: hit.lat!, lng: hit.lng! } : { ok: false, error: "No place found for that. Add the city, or click the map." };
  } catch { return { ok: false, error: "No place found for that. Add the city, or click the map." }; }
}

export async function checkLand(points: LatLng[]): Promise<boolean[] | null> {
  await requireTool(TOOL);
  const p = z.array(point).max(MAX_POINTS * 2).safeParse(points);
  return p.success ? onWaterOrPark(p.data) : null;
}

export async function suggestKeywords(business: GridBusiness, city: string): Promise<Res<{ keywords: string[]; ai: boolean }>> {
  const u = await requireTool(TOOL);
  try {
    const b = Business.parse(business), c = text(80).parse(city), plain = plainIdeas(b, c);
    if (await aiEnabled()) {
      try { return { ok: true, keywords: await aiIdeas(b, c, u.id), ai: true }; }
      catch (e) { if (!plain.length) throw e; }
    }
    if (!plain.length) throw new Error("Google shows no category for this business, so there is nothing to suggest from.");
    return { ok: true, keywords: plain, ai: false };
  } catch (e) { return fail(e, "No suggestions right now. Try again."); }
}

const tidy = (c: z.infer<typeof Config>): GridConfig => ({ ...c, keywords: [...new Map(c.keywords.map((k) => [k.toLowerCase(), k.replace(/\s+/g, " ")])).values()] });

/** Starts the scan and, when `schedule` is given, saves the schedule too (with or without a first run now). */
export async function launch(config: GridConfig, schedule: { rule: ScheduleRule; emailMe: boolean; now: boolean } | null): Promise<Res<{ href: string }>> {
  const u = await requireTool(TOOL);
  try {
    const c = tidy(Config.parse(config));
    let scheduleId: string | null = null;
    if (schedule) {
      const rule = Rule.parse(schedule.rule);
      const [row] = await db.insert(t.gridSchedules).values({ config: c, rule, emailMe: !!schedule.emailMe, nextRunAt: nextRun(rule, new Date()), createdBy: u.id }).returning({ id: t.gridSchedules.id });
      scheduleId = row.id;
      await audit(u.id, "gmb.grid.schedule", { id: row.id, business: c.business.name });
      if (!schedule.now) return { ok: true, href: "/gmb/grid-scan?tab=scheduled" };
    }
    const id = await startScan(c, u.id, scheduleId);
    if (scheduleId) await db.update(t.gridSchedules).set({ lastRunAt: new Date() }).where(eq(t.gridSchedules.id, scheduleId));
    await audit(u.id, "gmb.grid.start", { id, business: c.business.name, searches: c.points.length * c.keywords.length });
    return { ok: true, href: `/gmb/grid-scan/${id}` };
  } catch (e) { return fail(e, "The scan could not be started. Try again."); }
}

// ---------- A scan ----------

export async function stepAction(id: string): Promise<Progress | null> {
  const u = await requireTool(TOOL);
  // only the user's own scan (an admin: any)
  return uuid.safeParse(id).success && (await canSeeGridScan(u, id)) ? stepScan(id, 5000) : null;
}

export async function stopAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const id = uuid.parse(str(f, "id"));
    if (!(await canSeeGridScan(u, id))) throw new Error("That scan no longer exists.");
    await stopScan(id);
    return "Scan stopped. The points searched so far are kept.";
  });
}

/** The same grid, keywords and business again, as a new scan. */
export async function rerunAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  let id = "";
  const r = await run(async () => {
    const [scan] = await db.select().from(t.gridScans).where(and(eq(t.gridScans.id, uuid.parse(str(f, "id"))), owned(u, t.gridScans.createdBy)));
    if (!scan) throw new Error("That scan no longer exists.");
    id = await startScan(scan.config, u.id);
    await audit(u.id, "gmb.grid.start", { id, again: scan.id });
  });
  if (r?.ok) redirect(`/gmb/grid-scan/${id}`);
  return r;
}

export async function deleteAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  const r = await run(async () => {
    const id = uuid.parse(str(f, "id"));
    const gone = await db.delete(t.gridScans).where(and(eq(t.gridScans.id, id), owned(u, t.gridScans.createdBy))).returning({ id: t.gridScans.id });
    if (!gone.length) throw new Error("That scan no longer exists.");
    await audit(u.id, "gmb.grid.delete", { id });
    return "Scan deleted.";
  });
  if (r?.ok && str(f, "back") === "1") redirect("/gmb/grid-scan");
  return r;
}

export async function shareAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  return run(async () => {
    const id = uuid.parse(str(f, "id")), on = str(f, "on") === "1";
    // only the scan's owner (or an admin) creates or turns off its client link
    if (!(await canSeeGridScan(u, id))) throw new Error("That scan no longer exists.");
    const done = await db.update(t.gridScans).set({ shareToken: on ? randomToken(24) : null }).where(and(eq(t.gridScans.id, id), eq(t.gridScans.status, "done"))).returning({ id: t.gridScans.id });
    if (!done.length) throw new Error("The scan is not finished yet.");
    await audit(u.id, on ? "gmb.grid.share" : "gmb.grid.unshare", { id });
    return on ? "Client link created." : "Client link turned off. The old link no longer opens.";
  });
}

export async function summaryAction(resultId: string): Promise<Res<{ ai: AiSummary }>> {
  const u = await requireTool(TOOL);
  try {
    const [row] = await db.select({ r: t.gridResults, config: t.gridScans.config }).from(t.gridResults).innerJoin(t.gridScans, eq(t.gridScans.id, t.gridResults.scanId))
      .where(and(eq(t.gridResults.id, uuid.parse(resultId)), owned(u, t.gridScans.createdBy)));
    if (!row) throw new Error("That scan no longer exists.");
    if (!row.r.data.points.some((p) => p.s === OK)) throw new Error("No point of this keyword has been measured.");
    const ai = await writeSummary(row.config, row.r.keyword, row.r.data, u.id);
    await db.update(t.gridResults).set({ ai }).where(eq(t.gridResults.id, row.r.id));
    return { ok: true, ai };
  } catch (e) { return fail(e, "The summary could not be written. Try again."); }
}

// ---------- Schedules ----------

export async function scheduleFromScan(scanId: string, rule: ScheduleRule, emailMe: boolean): Promise<Res<{ next: string }>> {
  const u = await requireTool(TOOL);
  try {
    const r = Rule.parse(rule);
    const [scan] = await db.select().from(t.gridScans).where(and(eq(t.gridScans.id, uuid.parse(scanId)), owned(u, t.gridScans.createdBy)));
    if (!scan) throw new Error("That scan no longer exists.");
    const nextRunAt = nextRun(r, new Date());
    const [row] = await db.insert(t.gridSchedules).values({ config: scan.config, rule: r, emailMe: !!emailMe, nextRunAt, createdBy: u.id }).returning({ id: t.gridSchedules.id });
    await audit(u.id, "gmb.grid.schedule", { id: row.id, business: scan.config.business.name });
    return { ok: true, next: nextRunAt.toISOString() };
  } catch (e) { return fail(e, "The schedule could not be saved. Try again."); }
}

export async function scheduleAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  let href = "";
  const r = await run(async () => {
    const id = uuid.parse(str(f, "id")), op = z.enum(["pause", "resume", "delete", "run"]).parse(str(f, "op"));
    // only the user's own schedule (an admin: any)
    const [s] = await db.select().from(t.gridSchedules).where(and(eq(t.gridSchedules.id, id), owned(u, t.gridSchedules.createdBy)));
    if (!s) throw new Error("That schedule no longer exists.");
    if (op === "run") {
      // the scan belongs to whoever made the schedule, like a scheduled run
      href = `/gmb/grid-scan/${await startScan(s.config, s.createdBy ?? u.id, s.id)}`;
      await db.update(t.gridSchedules).set({ lastRunAt: new Date(), lastError: "" }).where(eq(t.gridSchedules.id, id));
      return;
    }
    if (op === "delete") await db.delete(t.gridSchedules).where(eq(t.gridSchedules.id, id));
    else await db.update(t.gridSchedules).set(op === "pause" ? { active: false } : { active: true, lastError: "", nextRunAt: nextRun(s.rule, new Date(), s.nextRunAt) }).where(eq(t.gridSchedules.id, id));
    await audit(u.id, `gmb.grid.schedule.${op}`, { id });
    return op === "pause" ? "Schedule paused." : op === "resume" ? "Schedule is on again." : "Schedule deleted. Its finished scans are kept.";
  });
  if (r?.ok && href) redirect(href);
  return r;
}
