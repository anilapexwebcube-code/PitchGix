import "server-only";
// Answers to questions about the user's own numbers. Every sentence is made here from the database or Google, never by AI.
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, t } from "@/db";
import type { CurrentUser } from "@/lib/auth";
import { auditsLeft } from "@/lib/gmb/audit-credits";
import { profileNumbers } from "@/lib/gmb/gbp";
import { credits } from "@/lib/gmb/grid/credits";
import { profileOf } from "@/lib/gmb/reviews/store";
import { linkBalance, accountOf } from "@/lib/link-building/credit-accounts";
import { bareHost } from "@/lib/site-audit/crawl";
import { hasBusinesses, toolOf, type ToolKey } from "@/lib/tools";
import { totals } from "@/lib/stats";
import { lastScan, type Target } from "./plan";
import { siteHost } from "./rules";
import { suggestFor } from "./suggest";
import type { Answer, Topic } from "./types";

const FROM_GOOGLE = { calls: ["calls", "calls"], views: ["views", "views"], clicks: ["websiteClicks", "website clicks"], directions: ["directions", "direction requests"] } as const;
export const needsBusiness = (x: Topic) => x !== "reviews" && x !== "credits" && x !== "next" && x !== "emails" && x !== "links";

const num = (n: number) => n.toLocaleString("en");
const count = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const day = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const say = (text: string, href = "", link = ""): Answer => ({ text, href, link });
const noTool = (k: ToolKey) => say(`Your team does not have ${toolOf(k).label}, so this can't be answered.`);

/** All the questions that need the connected profile are one answer. */
async function fromGoogle(topics: (keyof typeof FROM_GOOGLE)[], b: Target): Promise<Answer> {
  const name = b.name, p = b.id ? await profileOf(b.id) : null;
  if (!p) return say(`${name} is not connected to its Google profile, so Google gives no ${topics.map((x) => FROM_GOOGLE[x][1]).join(" or ")} for it.`, "/gmb/businesses/google", "Connect the profile");
  try {
    const { now, before, from, to } = await profileNumbers(p);
    const parts = topics.map((x) => {
      const [key, words] = FROM_GOOGLE[x], by = now[key] - before[key];
      return `${num(now[key])} ${words} (${by === 0 ? "the same as" : `${num(Math.abs(by))} ${by > 0 ? "more" : "fewer"} than`} the 28 days before)`;
    });
    return say(`${name} had ${parts.join(", ")} from Google in the last 28 days, ${day(from)} to ${day(to)}. Google's newest days come in a little later.`, `/gmb/businesses/${b.id}`, "Open the business");
  } catch (e) { return say(e instanceof Error && !/failed query/i.test(e.message) ? e.message : "Google did not give the numbers right now. Ask again in a few minutes."); }
}

async function rank(u: CurrentUser, x: Target): Promise<Answer> {
  const b = x.b, s = b?.latestScan, name = x.name;
  if (!b) {
    const last = await lastScan(x, u.id);
    return last ? say(`The last map scan of ${name} is from ${day(last.at)}.`, `/gmb/grid-scan/${last.id}`, "Open the scan") : say(`${name} has no finished map scan yet. Ask for a map scan to measure it.`);
  }
  if (!s) return say(`${name} has no finished map scan yet. Ask for a map scan to measure it.`);
  const terms = b.trends.filter((x) => x.latest.scanId === s.id).slice(0, 5).map((x) => `"${x.keyword}" ${x.latest.avgRank == null ? "not in the top 20" : x.latest.avgRank}`);
  const share = b.map.measured ? Math.round((b.map.top3 / b.map.measured) * 100) : 0;
  return say(`In its map scan of ${day(s.finishedAt ?? s.at)}, ${name} was in the top 3 at ${share}% of the points${b.map.avgRank == null ? "" : `, with an average rank of ${b.map.avgRank} where it showed up`}.${terms.length > 1 ? ` By search: ${terms.join(", ")}.` : ""}`, `/gmb/grid-scan/${s.id}`, "Open the scan");
}

async function reviews(u: CurrentUser, x: Target | null): Promise<Answer> {
  const b = x?.b ?? null;
  if (x && !b) return say(x.place?.reviews ? `${x.name} has ${count(x.place.reviews, "review")} on Google${x.place.rating == null ? "" : `, ${x.place.rating} stars on average`}. They are not in your Reviews yet.` : `Google shows no reviews of ${x.name}.`, "/gmb/reviews", "Open Reviews");
  const R = t.gmbReviews, I = t.gmbReviewInboxes, C = t.gmbClients;
  const [r] = await db.select({ n: sql<number>`count(*)::int`, open: sql<number>`(count(*) filter (where ${R.reply} = ''))::int`, stars: sql<number | null>`avg(nullif(${R.stars}, 0))::float8` })
    .from(R).innerJoin(I, and(eq(I.clientId, R.clientId), eq(I.source, R.source))).innerJoin(C, eq(C.id, R.clientId)).where(and(eq(C.createdBy, u.id), b ? eq(C.id, b.client.id) : undefined, isNull(R.deletedAt)));
  const who = b?.client.name ?? "Your businesses", href = b ? `/gmb/reviews/${b.client.id}` : "/gmb/reviews";
  if (!r.n) return say(`No reviews of ${b ? who : "your businesses"} were read yet.`, href, "Open Reviews");
  return say(`${who} ${b ? "has" : "have"} ${count(r.n, "review")} in PitchGix${r.stars == null ? "" : `, ${r.stars.toFixed(1)} stars on average`}. ${r.open ? `${num(r.open)} ${r.open === 1 ? "has" : "have"} no reply yet.` : "Every one has a reply."}`, href, "Open Reviews");
}

function profileScore(x: Target): Answer {
  const b = x.b;
  if (!b) return say(`${x.name} has no finished audit yet. Ask for a deep audit to get one.`);
  const a = b.audits.find((x) => x.status === "done" && x.score != null);
  return a ? say(`The last audit of ${b.client.name}, on ${day(a.at)}, gave ${a.score} out of 100.`, `/gmb/audit/report/${a.id}`, "Open the audit") : say(`${b.client.name} has no finished audit yet.`, `/gmb/audit/${b.client.id}/start`, "Start one");
}

async function website(u: CurrentUser, b: Target): Promise<Answer> {
  const s = siteHost(b.website);
  if ("error" in s) return say(s.error, ...(b.id ? [`/gmb/businesses/${b.id}`, "Open the business"] : []));
  const P = t.siteProjects, N = t.siteRuns;
  const [r] = await db.select({ id: P.id, score: N.score, at: N.finishedAt }).from(N).innerJoin(P, eq(P.id, N.projectId))
    .where(and(eq(P.createdBy, u.id), eq(P.domain, bareHost(s.host)), eq(N.status, "done"))).orderBy(desc(N.finishedAt)).limit(1);
  return r?.score != null ? say(`${bareHost(s.host)} had a health score of ${r.score} out of 100 in its last crawl${r.at ? `, on ${day(r.at)}` : ""}.`, `/gmb/site-audit/${r.id}`, "Open the site audit") : say(`${bareHost(s.host)} was not crawled yet. Ask for a website crawl to check it.`);
}

async function balance(u: CurrentUser): Promise<Answer> {
  const has = (...k: ToolKey[]) => k.some((x) => u.tools.includes(x)), parts: string[] = [], left = (n: number | null, one: string) => (n === null ? `no limit on ${one}s` : count(n, one));
  if (has("link_building")) parts.push(count(await linkBalance(await accountOf(u.id)), "link credit"));
  if (has("gmb_audit", "gmb_deep_audit")) { const n = await auditsLeft(u.id); if (n !== null) parts.push(count(n, "audit credit")); }
  if (has("gmb_grid_scan", "gmb_deep_audit")) parts.push(left((await credits(u.id)).left, "grid credit"));
  return parts.length ? say(`You have ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")} left.`, "/credits", "Open Credits") : say("None of your tools uses credits.");
}

async function emails(u: CurrentUser): Promise<Answer> {
  const x = await totals({ viewer: { id: u.id, role: "member" }, since: new Date(Date.now() - 30 * 86_400_000) });
  if (!x.sent) return say("You sent no outreach emails in the last 30 days.", "/campaigns", "Open Campaigns");
  const part = (n: number) => `${num(n)} (${Math.round((n / x.sent) * 100)}%)`;
  return say(`You sent ${count(x.sent, "outreach email")} in the last 30 days. ${part(x.opened)} were opened, ${part(x.replied)} got a reply and ${part(x.bounced)} bounced.`, "/sales", "Open the Sales dashboard");
}

async function campaigns(u: CurrentUser): Promise<Answer> {
  const L = t.linkCampaigns, rows = await db.select({ status: L.status, n: sql<number>`count(*)::int`, links: sql<number>`coalesce(sum(${L.links}), 0)::int` }).from(L).where(eq(L.ownerId, u.id)).groupBy(L.status);
  const n = rows.reduce((a, r) => a + r.n, 0);
  if (!n) return say("You have no link campaigns yet. Ask me to draft one.", "/link-building", "Open Link campaigns");
  return say(`You have ${count(n, "link campaign")} with ${count(rows.reduce((a, r) => a + r.links, 0), "planned link")}: ${rows.sort((a, b) => b.n - a.n).map((r) => `${r.n} ${r.status === "review" ? "in review" : r.status === "draft" ? (r.n === 1 ? "draft" : "drafts") : r.status}`).join(", ")}.`, "/link-building", "Open Link campaigns");
}

const NEEDS: Partial<Record<Topic, ToolKey>> = { emails: "outreach", links: "link_building", rank: "gmb_grid_scan", reviews: "gmb_reviews", audit: "gmb_audit", website: "gmb_site_audit" };
/** `b` is there for every question that needs one, or the question was not ready to be answered. */
export async function answerAll(u: CurrentUser, topics: Topic[], b: Target | null): Promise<Answer[]> {
  const google = topics.filter((x): x is keyof typeof FROM_GOOGLE => x in FROM_GOOGLE), out: Answer[] = [];
  if (google.length && b) out.push(hasBusinesses(u.tools) ? await fromGoogle(google, b) : say("Your team has none of the tools these numbers belong to."));
  for (const x of topics) {
    if (x in FROM_GOOGLE || (needsBusiness(x) && !b)) continue;
    const tool = NEEDS[x];
    if (tool && !u.tools.includes(tool)) out.push(noTool(tool));
    else if (x === "emails") out.push(await emails(u));
    else if (x === "links") out.push(await campaigns(u));
    else if (x === "rank") out.push(await rank(u, b!));
    else if (x === "reviews") out.push(await reviews(u, b));
    else if (x === "audit") out.push(profileScore(b!));
    else if (x === "website") out.push(await website(u, b!));
    else if (x === "credits") out.push(await balance(u));
    else {
      const list = b && !b.id ? [] : await suggestFor(u, b?.id ?? "");
      out.push(...(list.length ? list.slice(0, 3).map((s) => say(s.text, s.href, "Open")) : [say(b ? `Nothing of ${b.name} is waiting for you.` : "Nothing is waiting for you.")]));
    }
  }
  return out;
}
