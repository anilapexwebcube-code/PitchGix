"use server";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, requireTool } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { owned } from "@/lib/scope";
import { MAP_SPAN } from "@/lib/gmb/map-check";
import { MapsLimitError, positionOf, rankedNear } from "@/lib/gmb/places";
import { makePoints, METRES } from "@/lib/gmb/grid/geo";
import { onWaterOrPark } from "@/lib/gmb/grid/land";
import { NoCreditsError } from "@/lib/gmb/grid/run";
import { Business, text, tidy } from "@/lib/gmb/grid/validate";
import type { GridBusiness, GridConfig } from "@/lib/gmb/grid/types";
import { createDeep, deepStep, loadDeep, type DeepProgress } from "@/lib/gmb/deep/run";
import { GOALS, MAX_KEYWORDS, MAX_RIVALS, SIZES, SPACINGS, type DeepGoal, type DeepRival } from "@/lib/gmb/deep/types";
import type { ActionResult } from "@/components/forms";

const TOOL = "gmb_deep_audit" as const;
type Res<T> = ({ ok: true } & T) | { ok: false; error: string };
const uuid = z.string().uuid();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A business Google shows for the keywords near the address, with the best place it got. */
export type FoundRival = Omit<DeepRival, "target" | "details" | "site"> & { best: number; keywords: number };

/** Who Google shows for these keywords at the business's address: the rivals to pick from. */
export async function findRivals(business: GridBusiness, keywords: string[]): Promise<Res<{ items: FoundRival[] }>> {
  await requireTool(TOOL);
  try {
    const b = Business.parse(business);
    const ks = z.array(text(80).min(1)).min(1).max(MAX_KEYWORDS).parse(keywords);
    if (b.lat == null || b.lng == null) throw new Error("Google gave no location for this business.");
    const all = new Map<string, FoundRival>();
    for (const [i, k] of ks.entries()) {
      if (i) await sleep(400);
      const list = await rankedNear(k, b.lat, b.lng, MAP_SPAN, b.country);
      const mine = positionOf(list, b);
      list.forEach((p, j) => {
        if (mine === j + 1) return;
        const key = p.placeId || p.cid || p.name.toLowerCase();
        const seen = all.get(key);
        if (seen) { seen.best = Math.min(seen.best, j + 1); seen.keywords++; return; }
        all.set(key, { name: p.name, placeId: p.placeId, cid: p.cid, address: p.address, category: p.category, rating: p.rating, reviews: p.reviews, photo: p.photo, best: j + 1, keywords: 1 });
      });
    }
    return { ok: true, items: [...all.values()].sort((x, y) => x.best - y.best || y.keywords - x.keywords).slice(0, 20) };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message || "Check the business and keywords." };
    if (e instanceof MapsLimitError) return { ok: false, error: "Google Maps asked us to slow down. Try again in a few minutes, or launch without picking rivals." };
    const m = e instanceof Error ? e.message : "";
    return { ok: false, error: m && !/^failed query/i.test(m) ? m : "Google Maps could not be searched. Try again." };
  }
}

const Rival = z.object({
  name: text(200).min(1), placeId: z.string().regex(/^[A-Za-z0-9_-]{0,300}$/), cid: z.string().regex(/^\d{0,24}$/),
  address: text(400), category: text(120), rating: z.number().min(0).max(5).nullable(), reviews: z.number().int().min(0).nullable(),
  photo: Business.shape.photo, target: z.boolean(),
});
const Launch = z.object({
  business: Business,
  name: text(120),
  keywords: z.array(text(80).min(1)).min(1, "Add at least one keyword.").max(MAX_KEYWORDS, `Use at most ${MAX_KEYWORDS} keywords.`),
  size: z.number().int().refine((n) => (SIZES as readonly number[]).includes(n), "Pick a grid size."),
  spacing: z.string().refine((k) => SPACINGS.some((s) => s.key === k), "Pick the spacing."),
  unit: z.enum(["mi", "km"]),
  rivals: z.array(Rival).max(MAX_RIVALS, `Pick at most ${MAX_RIVALS} competitors.`).refine((r) => r.filter((x) => x.target).length <= 1, "Mark one competitor to beat."),
  goal: z.string().refine((g) => GOALS.some((x) => x.key === g), "Pick a goal."),
  notes: text(1000),
});
export type LaunchInput = z.input<typeof Launch>;

/** Builds the grid on the server (points, minus water and parks) and starts everything. */
export async function launchDeep(input: LaunchInput): Promise<Res<{ href: string }>> {
  const u = await requireTool(TOOL);
  let id: string;
  try {
    const l = Launch.parse(input);
    const b = l.business;
    if (b.lat == null || b.lng == null) throw new Error("Google gave no location for this business. Pick it again from the search.");
    const step = SPACINGS.find((s) => s.key === l.spacing)!;
    const spacingM = Math.round(step[l.unit] * METRES[l.unit]);
    const centre = { lat: b.lat, lng: b.lng };
    const all = makePoints({ shape: "square", centre, size: l.size, spacingM, polygon: [] });
    const wet = await onWaterOrPark(all).catch(() => null);
    const points = wet ? all.filter((_, i) => !wet[i]) : all, skipped = wet ? all.filter((_, i) => wet[i]) : [];
    if (!points.length) throw new Error("Every point of this grid is on water or in a park. Pick a smaller spacing.");
    const config: GridConfig = tidy({ business: b, lat: centre.lat, lng: centre.lng, unit: l.unit, shape: "square", size: l.size, spacingM, polygon: [], points, skipped, keywords: l.keywords });
    const rivals: DeepRival[] = l.rivals
      .filter((r) => !(b.placeId && r.placeId === b.placeId))
      .map((r) => ({ ...r, details: null, site: null }));
    id = await createDeep(u.id, { config, name: l.name, rivals, goal: l.goal as DeepGoal, notes: l.notes });
    await audit(u.id, "gmb.deep.start", { id, business: b.name, searches: points.length * config.keywords.length, rivals: rivals.length });
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message || "Check the form." };
    if (e instanceof NoCreditsError) return { ok: false, error: e.message };
    const m = e instanceof Error ? e.message : "";
    if (!m || /^failed query/i.test(m) || e instanceof TypeError) { console.error("[deep]", e); return { ok: false, error: "The audit could not be started. Try again." }; }
    return { ok: false, error: m };
  }
  return { ok: true, href: `/gmb/deep-audit/${id}` };
}

/** One small piece of the work; the report page calls it until everything is measured. */
export async function stepDeep(id: string, turn: "checks" | "scan"): Promise<DeepProgress | null> {
  const u = await requireTool(TOOL);
  if (!uuid.safeParse(id).success) return null;
  return deepStep(id, u, turn === "scan" ? "scan" : "checks");
}

/** Deletes the deep audit with the audit and the scan it made. */
export async function deleteDeep(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  let gone = false;
  const r = await run(async () => {
    const id = uuid.parse(str(f, "id"));
    const [d] = await db.delete(t.gmbDeepAudits).where(and(eq(t.gmbDeepAudits.id, id), owned(u, t.gmbDeepAudits.createdBy))).returning();
    if (!d) throw new Error("That audit no longer exists.");
    if (d.auditId) await db.delete(t.gmbAudits).where(eq(t.gmbAudits.id, d.auditId));
    if (d.scanId) await db.delete(t.gridScans).where(eq(t.gridScans.id, d.scanId));
    await audit(u.id, "gmb.deep.delete", { id });
    gone = true;
  });
  if (r?.ok && gone) redirect("/gmb/deep-audit");
  return r;
}

/** Runs the same audit again: same business, keywords, grid, rivals and goal, so the two can be compared. */
export async function rerunDeep(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool(TOOL);
  let id = "";
  const r = await run(async () => {
    const l = await loadDeep(uuid.parse(str(f, "id")), u);
    if (!l) throw new Error("That audit no longer exists.");
    if (!l.scan) throw new Error("The rank grid of this audit was deleted, so it cannot be run again with the same settings.");
    try {
      id = await createDeep(u.id, {
        config: l.scan.config, name: l.deep.name, goal: l.deep.goal, notes: l.deep.notes,
        rivals: l.deep.rivals.map((x) => ({ ...x, details: null, site: null, error: undefined, read: undefined })),
      });
    } catch (e) { if (e instanceof NoCreditsError) throw new Error(e.message); throw e; }
    await audit(u.id, "gmb.deep.rerun", { id, from: l.deep.id });
  });
  if (r?.ok && id) redirect(`/gmb/deep-audit/${id}`);
  return r;
}
