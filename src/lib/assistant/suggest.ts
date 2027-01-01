import "server-only";
// What the user could do next, from what is really open in their tools. No AI: a suggestion goes away when its work is done.
import { and, desc, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import type { CurrentUser } from "@/lib/auth";
import { dashboardCounts } from "@/lib/dashboard";
import { loadBusiness, listBusinesses } from "@/lib/gmb/businesses";
import type { ToolKey } from "@/lib/tools";
import type { Suggestion } from "./types";

const MOST = 5, OLD_DAYS = 30;
const C = t.gmbClients, R = t.gmbReviews, I = t.gmbReviewInboxes, D = t.gmbReviewDrafts, P = t.gmbPosts;
const n = (x: number, one: string, many = `${one}s`) => `${x.toLocaleString("en")} ${x === 1 ? one : many}`;
const days = (at: Date) => Math.floor((Date.now() - new Date(at).getTime()) / 86_400_000);

/** The business with the most reviews that have no reply and no draft. */
async function mostToAnswer(userId: string, clientId: string) {
  const [r] = await db.select({ id: C.id, name: C.name, n: sql<number>`count(*)::int` }).from(R).innerJoin(I, and(eq(I.clientId, R.clientId), eq(I.source, R.source))).innerJoin(C, eq(C.id, R.clientId))
    .where(and(eq(C.createdBy, userId), clientId ? eq(C.id, clientId) : undefined, eq(R.reply, ""), sql`${R.deletedAt} is null`, sql`not exists (select 1 from ${D} where ${D.reviewId} = ${R.id} and ${D.status} in ('writing', 'waiting', 'posting'))`))
    .groupBy(C.id, C.name).orderBy(desc(sql`count(*)`)).limit(1);
  return r ?? null;
}
/** The newest business without a single post ahead. */
async function withoutPosts(userId: string, clientId: string) {
  const [r] = await db.select({ id: C.id, name: C.name }).from(C)
    .where(and(eq(C.createdBy, userId), clientId ? eq(C.id, clientId) : undefined, sql`not exists (select 1 from ${P} where ${P.clientId} = ${C.id} and ${P.status} in ('draft', 'scheduled', 'writing') and ${P.scheduledAt} > now())`))
    .orderBy(desc(C.updatedAt)).limit(1);
  return r ?? null;
}
/** The business whose last map scan is the oldest; one that was never scanned comes first. */
async function oldestScan(userId: string, clientId: string): Promise<{ id: string; name: string; at: Date | null } | null> {
  const me = { id: userId, role: "member" as const };
  if (clientId) {
    const b = await loadBusiness(me, clientId);
    return !b || b.scans[0]?.status === "running" ? null : { id: clientId, name: b.client.name, at: b.latestScan ? b.latestScan.finishedAt ?? b.latestScan.at : null };
  }
  const list = (await listBusinesses(me, { limit: 30 })).businesses.filter((b) => !b.scans || b.map).map((b) => ({ id: b.id, name: b.name, at: b.map?.at ?? null }));
  return list.sort((a, b) => (a.at ? new Date(a.at).getTime() : 0) - (b.at ? new Date(b.at).getTime() : 0))[0] ?? null;
}

/** `clientId`: only what belongs to this business; "" for everything of the user. */
export async function suggestFor(u: CurrentUser, clientId = ""): Promise<Suggestion[]> {
  const has = (k: ToolKey) => u.tools.includes(k), now = new Date();
  const [c, answer, post, scan] = await Promise.all([
    clientId ? null : dashboardCounts({ id: u.id, role: "member" }, u.tools, now, now),
    has("gmb_reviews") ? mostToAnswer(u.id, clientId) : null, has("gmb_posts") ? withoutPosts(u.id, clientId) : null, has("gmb_grid_scan") ? oldestScan(u.id, clientId) : null,
  ]);
  const out: Suggestion[] = [];
  if (answer) out.push({ text: `${n(answer.n, "review")} of ${answer.name} ${answer.n === 1 ? "has" : "have"} no reply`, href: `/gmb/reviews/${answer.id}`, ask: `Draft replies to the unanswered reviews of ${answer.name}`, business: answer.id });
  if (c?.leadsWaiting) out.push({ text: `${n(c.leadsWaiting, "audit request")} from your website ${c.leadsWaiting === 1 ? "waits" : "wait"} for you`, href: "/gmb/audit-widget" });
  if (c?.linksRejected) out.push({ text: `${n(c.linksRejected, "link campaign")} came back with changes to make`, href: "/link-building" });
  if (c?.drafts) out.push({ text: `${n(c.drafts, "reply draft")} ${c.drafts === 1 ? "waits" : "wait"} for your approval`, href: "/gmb/reviews" });
  if (c?.postsAttention) out.push({ text: `${n(c.postsAttention, "post")} ${c.postsAttention === 1 ? "needs" : "need"} your attention`, href: "/gmb/posts" });
  else if (c?.postsWaiting) out.push({ text: `${n(c.postsWaiting, "post draft")} ${c.postsWaiting === 1 ? "waits" : "wait"} for your approval`, href: "/gmb/posts" });
  if (scan && (!scan.at || days(scan.at) >= OLD_DAYS)) out.push({
    text: scan.at ? `The last map scan of ${scan.name} is ${days(scan.at)} days old` : `${scan.name} has no map scan yet`, href: `/gmb/businesses/${scan.id}`, ask: `Run a map scan for ${scan.name}`, business: scan.id,
  });
  if (post) out.push({ text: `${post.name} has no posts planned`, href: `/gmb/posts/${post.id}`, ask: `Write posts for the next 2 weeks for ${post.name}`, business: post.id });
  if (c?.sitesPoor) out.push({ text: `${n(c.sitesPoor, "website")} ${c.sitesPoor === 1 ? "has" : "have"} a poor health score`, href: "/gmb/site-audit" });
  return out.slice(0, MOST);
}
