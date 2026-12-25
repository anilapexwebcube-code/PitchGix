import "server-only";
// Posts calendar: a business's plan, its posts, its photos and the lists the pages show. The caller has checked with
// loadClient() that the viewer may open the business; the overview goes through pickClients().
import { and, asc, desc, eq, gte, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import sharp from "sharp";
import { db, t } from "@/db";
import { randomToken } from "@/lib/crypto";
import { env } from "@/lib/env";
import { pickClients } from "@/lib/gmb/pick";
import { isUuid, owned, type Viewer } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { connectedIds, type Client } from "../reviews/store";
import { postImagePath } from "../reviews/image-link";
import { isZone } from "../asks/rules";
import { listOwnPhotos } from "../gbp-api";
import { withProfile, type LinkedProfile } from "../gbp";
import { planDays } from "./rules";
import { AI_PICTURES, LIBRARY_MAX, type CalPost, type PhotoItem, type PhotoSource, type QueueDay } from "./types";

export type PlanRow = typeof t.gmbPostPlans.$inferSelect;
export type PostRow = typeof t.gmbPosts.$inferSelect;

const P = t.gmbPosts, F = t.gmbPhotos, L = t.gmbPostPlans;
const iso = (d: Date | null) => d?.toISOString() ?? null;

// ---------- the plan ----------

export async function loadPlan(clientId: string): Promise<PlanRow | null> {
  const [p] = await db.select().from(L).where(eq(L.clientId, clientId)).limit(1);
  return p ?? null;
}
/** The business's plan; made the first time, off, in the time zone it already uses in Get reviews or the app's. */
export async function ensurePlan(clientId: string): Promise<PlanRow> {
  const have = await loadPlan(clientId);
  if (have) return have;
  const [ask] = await db.select({ tz: t.gmbReviewAsks.timezone }).from(t.gmbReviewAsks).where(eq(t.gmbReviewAsks.clientId, clientId)).limit(1);
  const tz = ask?.tz || (await getSettings()).timezone;
  await db.insert(L).values({ clientId, timezone: isZone(tz) ? tz : "UTC" }).onConflictDoNothing();
  return (await loadPlan(clientId))!;
}

/** The coming days of the plan and what each one holds. */
export async function planQueue(plan: PlanRow, now = new Date()): Promise<QueueDay[]> {
  const days = planDays(plan, now);
  if (!days.length) return [];
  const rows = await db.select({ id: P.id, day: P.planDay, topic: P.topic, text: P.text }).from(P).where(and(eq(P.clientId, plan.clientId), gte(P.planDay, days[0])));
  const by = new Map(rows.map((r) => [r.day!, r])), out = new Set(plan.skipped);
  return days.map((day) => {
    const r = by.get(day);
    return { day, state: r ? "written" : out.has(day) ? "out" : "open", topic: r ? r.topic || r.text.slice(0, 60) : "", postId: r?.id ?? null };
  });
}

// ---------- posts ----------

/** The path of a post's picture on this site; the full address is what Google fetches. */
export const photoPath = (token: string) => `/r/post-photo/${token}`;
export const siteUrl = (path: string) => `${env.appUrl.replace(/\/$/, "")}${path}`;
export function picturePath(p: Pick<PostRow, "image">, photo: { token: string } | null): string {
  return photo ? photoPath(photo.token) : p.image ? postImagePath(p.image) : "";
}

const shape = (p: PostRow, f: { id: string; token: string; source: PhotoSource } | null): CalPost => ({
  id: p.id, text: p.text, topic: p.topic, source: p.source, status: p.status, scheduledAt: iso(p.scheduledAt), postedAt: iso(p.postedAt), cta: p.cta, ctaUrl: p.ctaUrl,
  picture: f ? { path: photoPath(f.token), kind: f.source, photo: f.id } : p.image ? { path: postImagePath(p.image), kind: "review", photo: "" } : null,
  error: p.error, approvedAt: iso(p.approvedAt), returnedAt: iso(p.returnedAt), returnReason: p.returnReason, googleName: p.googleName, happening: p.happening,
});
const photoCols = { id: F.id, token: F.token, source: F.source };

/** Everything not posted yet, and what went up in the last year. */
export async function listCalendar(clientId: string): Promise<CalPost[]> {
  const rows = await db.select({ p: P, f: photoCols }).from(P).leftJoin(F, eq(F.id, P.photoId))
    .where(and(eq(P.clientId, clientId), ne(P.status, "writing"), or(ne(P.status, "posted"), gte(P.postedAt, sql`now() - interval '1 year'`)))).orderBy(sql`${P.scheduledAt} asc nulls last`, asc(P.createdAt)).limit(800);
  return rows.map((r) => shape(r.p, r.f));
}

/** One post of a business the viewer may open. */
export async function loadPost(viewer: Viewer, id: string): Promise<{ post: PostRow; client: Client; photo: { id: string; token: string } | null } | null> {
  if (!isUuid(id)) return null;
  const [r] = await db.select({ post: P, client: t.gmbClients, photo: { id: F.id, token: F.token } }).from(P).innerJoin(t.gmbClients, eq(t.gmbClients.id, P.clientId)).leftJoin(F, eq(F.id, P.photoId))
    .where(and(eq(P.id, id), owned(viewer, t.gmbClients.createdBy))).limit(1);
  return r ?? null;
}

// ---------- photos ----------

const MIN_SIDE = 250, WIDE = 1200, MIN_BYTES = 10_240;

/** Turns any picture into the JPEG we keep: upright, at most 1,200 pixels wide, without camera data. */
export async function toJpeg(input: Buffer): Promise<Buffer> {
  let out: Buffer;
  try {
    const img = sharp(input, { limitInputPixels: 50_000_000, failOn: "error" }), meta = await img.metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format ?? "")) throw new Error("type");
    if (Math.min(meta.width ?? 0, meta.height ?? 0) < MIN_SIDE) throw new Error("small");
    out = await img.rotate().resize({ width: WIDE, height: WIDE * 1.5, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  } catch (e) {
    throw new Error((e as Error).message === "small" ? `Google wants photos of at least ${MIN_SIDE} pixels on the short side. Pick a larger one.` : "This file is not a photo we can read. Use a JPG, PNG or WebP picture.");
  }
  // Google refuses files under 10 KB; a very plain picture can end up smaller
  if (out.length < MIN_BYTES) out = await sharp(out).jpeg({ quality: 100, chromaSubsampling: "4:4:4" }).toBuffer();
  if (out.length < MIN_BYTES) throw new Error("This picture is too plain or too small for Google. Pick another one.");
  return out;
}

export async function savePhoto(o: { clientId: string; userId: string | null; data: Buffer; source: PhotoSource; library: boolean; googleName?: string }): Promise<PhotoItem> {
  if (o.library && (await db.$count(F, and(eq(F.clientId, o.clientId), eq(F.library, true)))) >= LIBRARY_MAX) throw new Error(`A business can keep ${LIBRARY_MAX} photos. Delete one first.`);
  const token = randomToken(18);
  const [r] = await db.insert(F).values({ clientId: o.clientId, createdBy: o.userId, token, data: o.data, bytes: o.data.length, source: o.source, library: o.library, googleName: o.googleName ?? "" }).returning({ id: F.id });
  return { id: r.id, path: photoPath(token), source: o.source, library: o.library };
}

export async function listPhotos(clientId: string): Promise<PhotoItem[]> {
  const rows = await db.select({ id: F.id, token: F.token, source: F.source, library: F.library }).from(F).where(and(eq(F.clientId, clientId), eq(F.library, true))).orderBy(desc(F.createdAt)).limit(LIBRARY_MAX);
  return rows.map((r) => ({ id: r.id, path: photoPath(r.token), source: r.source, library: r.library }));
}
export async function photoOf(clientId: string, id: string): Promise<PhotoItem | null> {
  if (!isUuid(id)) return null;
  const [r] = await db.select({ id: F.id, token: F.token, source: F.source, library: F.library }).from(F).where(and(eq(F.id, id), eq(F.clientId, clientId))).limit(1);
  return r ? { id: r.id, path: photoPath(r.token), source: r.source, library: r.library } : null;
}
/** The picture behind a public address. */
export async function readPhoto(token: string): Promise<Buffer | null> {
  if (!/^[\w-]{20,40}$/.test(token)) return null;
  const [r] = await db.select({ data: F.data }).from(F).where(eq(F.token, token)).limit(1);
  return r?.data ?? null;
}

/** Copies the business's own photos from its Google profile into its library. Google's addresses change, so a copy is needed. */
export async function copyGooglePhotos(p: LinkedProfile, clientId: string, userId: string, deadline: number): Promise<{ added: number; left: number }> {
  const [list, have, inLibrary] = await Promise.all([
    withProfile(p, listOwnPhotos), db.select({ n: F.googleName }).from(F).where(and(eq(F.clientId, clientId), ne(F.googleName, ""))), db.$count(F, and(eq(F.clientId, clientId), eq(F.library, true))),
  ]);
  const known = new Set(have.map((x) => x.n)), fresh = list.filter((x) => !known.has(x.name)).slice(0, Math.max(0, LIBRARY_MAX - inLibrary));
  let added = 0, seen = 0;
  for (const x of fresh) {
    if (Date.now() > deadline || added >= 20) break;
    seen++;
    try {
      const u = new URL(x.url);
      if (u.protocol !== "https:" || !/(^|\.)(googleusercontent|ggpht)\.com$/.test(u.hostname)) continue;
      const r = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(10_000), cache: "no-store" });
      if (!r.ok || Number(r.headers.get("content-length") ?? 0) > 20_000_000) continue;
      await savePhoto({ clientId, userId, data: await toJpeg(Buffer.from(await r.arrayBuffer())), source: "google", library: true, googleName: x.name });
      added++;
    } catch (e) { console.error("[posts] google photo", e instanceof Error ? e.message : e); }
  }
  return { added, left: fresh.length - seen };
}

/** Pictures no post uses and nobody keeps, a day after they were made. */
export async function dropLoosePhotos(): Promise<void> {
  await db.delete(F).where(and(eq(F.library, false), sql`${F.createdAt} < now() - interval '1 day'`, notExists(db.select({ one: sql`1` }).from(P).where(eq(P.photoId, F.id)))));
}

/** AI pictures this user made this month. */
export async function picturesUsed(userId: string): Promise<{ used: number; max: number }> {
  return { used: await db.$count(t.aiUsage, and(eq(t.aiUsage.userId, userId), eq(t.aiUsage.feature, "post_picture"), sql`${t.aiUsage.createdAt} >= date_trunc('month', now())`)), max: AI_PICTURES };
}

// ---------- the overview ----------

export type PostBusiness = { id: string; name: string; address: string; ownerId: string | null; connected: boolean; plan: boolean; error: string; upcoming: number; waiting: number; attention: number; posted: number; nextAt: string | null; timezone: string };

export async function listPostBusinesses(viewer: Viewer, q = ""): Promise<{ list: PostBusiness[]; more: boolean }> {
  const g = t.gmbClients, { ids, more } = await pickClients(viewer, { q, always: true });
  if (!ids.length) return { list: [], more };
  const [rows, posts] = await Promise.all([
    db.select({ id: g.id, name: g.name, address: g.address, ownerId: g.createdBy, plan: L.enabled, error: L.lastError, timezone: L.timezone }).from(g).leftJoin(L, eq(L.clientId, g.id)).where(inArray(g.id, ids)).orderBy(asc(g.name)),
    db.select({
      id: P.clientId,
      upcoming: sql<number>`count(*) filter (where ${P.status} = 'scheduled')::int`,
      waiting: sql<number>`count(*) filter (where ${P.status} = 'draft' and ${P.source} = 'plan' and ${P.scheduledAt} > now() and ${P.returnedAt} is null)::int`,
      attention: sql<number>`count(*) filter (where ${P.status} in ('due', 'failed') or (${P.status} = 'draft' and ${P.returnedAt} is not null))::int`,
      posted: sql<number>`count(*) filter (where ${P.status} = 'posted' and ${P.postedAt} > now() - interval '30 days')::int`,
      nextAt: sql<string | null>`min(${P.scheduledAt}) filter (where ${P.status} = 'scheduled')`,
    }).from(P).where(inArray(P.clientId, ids)).groupBy(P.clientId),
  ]);
  const by = new Map(posts.map((x) => [x.id, x])), linked = await connectedIds(rows.map((r) => r.id));
  const list = rows.map((r) => {
    const x = by.get(r.id);
    return { id: r.id, name: r.name, address: r.address, ownerId: r.ownerId, connected: linked.has(r.id), plan: !!r.plan, error: r.plan ? r.error ?? "" : "", timezone: r.timezone ?? "UTC",
      upcoming: x?.upcoming ?? 0, waiting: x?.waiting ?? 0, attention: x?.attention ?? 0, posted: x?.posted ?? 0, nextAt: x?.nextAt ? new Date(x.nextAt).toISOString() : null };
  });
  return { list, more };
}

/** Posts of the plan that wait for a person, soonest first. */
export const waitingWhere = (clientId: string) => and(eq(P.clientId, clientId), eq(P.status, "draft"), eq(P.source, "plan"), sql`${P.scheduledAt} > now()`, isNull(P.returnedAt));
