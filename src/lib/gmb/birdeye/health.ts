import "server-only";
// Watching connected Google profiles: their status every hour, their numbers twice a day, and an alert when a
// profile is suspended, lost, back to normal, or when its numbers fall. Run by the cron and the worker.
// Only reads from Google. Does nothing until GBP_API_ENABLED=1.
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { notify } from "@/lib/notify";
import { GbpError, fetchDailyMetrics, gbpEnabled, merchantState, plainGbpError } from "../gbp-api";
import { ConnectionEnded, linkedProfile, withProfileRaw } from "../gbp";
import { addDays, dayRows, falls, settle, statusFrom, statusFromError, type Day } from "./google-rules";
import { STATUS, isProblem, type AlertKind, type GoogleStatus } from "./types";

const H = t.gbpHealth, D = t.gbpDaily;
/** 90 days, the 90 before, and the days Google is late. */
const KEEP_DAYS = 190;
const HREF = "/gmb/birdeye?tab=alerts";

type Business = { id: string; name: string; owner: string | null };

async function alert(b: Business, kind: AlertKind, title: string, detail: string) {
  await db.insert(t.gbpAlerts).values({ clientId: b.id, kind, title, detail });
  await notify([b.owner], { kind: "gbp", title: `${b.name}: ${title}`, body: detail, href: HREF });
}

/** The status Google gives now; null with a reason when it could not be found out. */
async function readStatus(b: Business): Promise<{ status: GoogleStatus | null; error: string }> {
  const p = await linkedProfile({ id: "", role: "admin" }, b.id);
  if (!p) return { status: null, error: "" };
  try {
    return { status: statusFrom(await withProfileRaw(p, (token) => merchantState(token, p.location))), error: "" };
  } catch (e) {
    if (e instanceof ConnectionEnded) return { status: "no_access", error: e.message };
    if (e instanceof GbpError) return { status: statusFromError(e.status, e.reason), error: plainGbpError(e) };
    return { status: null, error: "Google could not be reached. PitchGix tries again within the hour." };
  }
}

async function readNumbers(b: Business, first: boolean) {
  const p = await linkedProfile({ id: "", role: "admin" }, b.id);
  if (!p) return;
  const now = Date.now(), day = 86_400_000;
  const rows = dayRows(await withProfileRaw(p, (token) => fetchDailyMetrics(token, p.location, new Date(now - (first ? KEEP_DAYS : 21) * day), new Date(now - day))));
  if (rows.length) {
    await db.insert(D).values(rows.map((r) => ({ clientId: b.id, ...r }))).onConflictDoUpdate({
      target: [D.clientId, D.day],
      set: { search: sql`excluded.search`, maps: sql`excluded.maps`, calls: sql`excluded.calls`, website: sql`excluded.website`, directions: sql`excluded.directions` },
    });
  }
  await db.delete(D).where(and(eq(D.clientId, b.id), lt(D.day, addDays(new Date(now).toISOString().slice(0, 10), -KEEP_DAYS - 5))));
}

/** One look at one business's profile. Exported for the tests. */
export async function checkProfile(b: Business, location: string) {
  let [h] = await db.select().from(H).where(eq(H.clientId, b.id)).limit(1);
  if (h && h.locationName !== location) {
    // another profile was connected to this business: the old one's numbers are not its own
    await db.delete(D).where(eq(D.clientId, b.id));
    [h] = await db.update(H).set({ locationName: location, status: null, since: null, seen: null, numbersAt: null, droppedAt: null, error: "" }).where(eq(H.clientId, b.id)).returning();
  }
  if (!h) [h] = await db.insert(H).values({ clientId: b.id, locationName: location }).returning();

  const { status: answer, error } = await readStatus(b);
  const now = new Date(), next = answer ? settle(h.status, h.seen, answer) : { status: h.status, seen: h.seen };
  const changed = next.status !== h.status;
  await db.update(H).set({
    ...next, error, ...(answer ? { checkedAt: now } : {}), ...(changed ? { since: now } : {}),
    nextAt: new Date(now.getTime() + (next.seen ? 10 : 60) * 60_000),
  }).where(eq(H.clientId, b.id));
  if (changed && isProblem(next.status)) {
    const s = STATUS[next.status];
    await alert(b, next.status === "suspended" || next.status === "disabled" ? "suspended" : "status", `${s.label} on Google`, s.tip);
  } else if (changed && isProblem(h.status)) {
    await alert(b, "back", "Back to normal on Google", `It was: ${STATUS[h.status].label.toLowerCase()}.`);
  }

  const stale = !h.numbersAt || h.numbersAt.getTime() < now.getTime() - 12 * 3_600_000;
  if (!answer || answer === "missing" || answer === "no_access" || !stale) return;
  try {
    await readNumbers(b, !h.numbersAt);
  } catch (e) {
    await db.update(H).set({ error: e instanceof GbpError ? plainGbpError(e) : "Google's numbers could not be read. PitchGix tries again within the hour." }).where(eq(H.clientId, b.id));
    return;
  }
  await db.update(H).set({ numbersAt: now }).where(eq(H.clientId, b.id));
  // one alert about falling numbers a week, not one every day while they stay low
  if (h.droppedAt && h.droppedAt.getTime() > now.getTime() - 7 * 86_400_000) return;
  const days: Day[] = await db.select({ day: D.day, search: D.search, maps: D.maps, calls: D.calls, website: D.website, directions: D.directions }).from(D).where(eq(D.clientId, b.id)).orderBy(D.day);
  const down = falls(days, now.toISOString().slice(0, 10));
  if (!down.length) return;
  await db.update(H).set({ droppedAt: now }).where(eq(H.clientId, b.id));
  await alert(b, "drop", `${down.map((f, i) => (i ? f.label.toLowerCase() : f.label)).join(" and ")} fell`,
    `${down.map((f) => `${f.label} ${f.from.toLocaleString("en-US")} a week before, ${f.to.toLocaleString("en-US")} now (down ${f.percent}%)`).join(". ")}. The last 7 days Google has published, against the average week of the 4 weeks before.`);
}

export async function healthTick(deadline: number): Promise<void> {
  if (!gbpEnabled()) return;
  const L = t.gbpLocations;
  const due = await db.selectDistinctOn([L.clientId], { id: t.gmbClients.id, name: t.gmbClients.name, owner: t.gmbClients.createdBy, location: L.locationName, nextAt: H.nextAt })
    .from(L).innerJoin(t.gmbClients, eq(t.gmbClients.id, L.clientId)).leftJoin(H, eq(H.clientId, L.clientId))
    .where(and(isNull(L.removedAt), or(isNull(H.clientId), lt(H.nextAt, sql`now()`), sql`${H.locationName} <> ${L.locationName}`))).orderBy(L.clientId, L.createdAt).limit(200);
  due.sort((a, b) => (a.nextAt?.getTime() ?? 0) - (b.nextAt?.getTime() ?? 0));
  for (const x of due) {
    if (Date.now() > deadline - 5_000) return;
    // claimed first: the cron and the worker must not both look at it and tell the user twice
    const claimed = x.nextAt
      ? await db.update(H).set({ nextAt: sql`now() + interval '10 minutes'` }).where(and(eq(H.clientId, x.id), or(lt(H.nextAt, sql`now()`), sql`${H.locationName} <> ${x.location}`))).returning({ id: H.clientId })
      : await db.insert(H).values({ clientId: x.id, locationName: x.location, nextAt: sql`now() + interval '10 minutes'` }).onConflictDoNothing().returning({ id: H.clientId });
    if (!claimed.length) continue;
    try { await checkProfile({ id: x.id, name: x.name, owner: x.owner }, x.location); } catch (e) { console.error("[birdeye] profile", x.id, e); }
  }
}
