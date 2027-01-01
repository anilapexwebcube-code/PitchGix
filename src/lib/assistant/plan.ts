import "server-only";
// Making a plan from an intent: which business, what may run, what it costs and what is still open. Nothing is started or saved here.
import { and, desc, eq, inArray, isNull, notExists, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { aiEnabled } from "@/lib/ai";
import type { CurrentUser } from "@/lib/auth";
import { loadBusiness, type LoadedBusiness } from "@/lib/gmb/businesses";
import { plainName } from "@/lib/gmb/business-match";
import { SPACINGS as DEEP_SPACINGS } from "@/lib/gmb/deep/types";
import { auditsLeft } from "@/lib/gmb/audit-credits";
import { credits, promised } from "@/lib/gmb/grid/credits";
import { inUnit, METRES } from "@/lib/gmb/grid/geo";
import { looksLikeMapsLink, placeFromLink } from "@/lib/gmb/grid/maps-link";
import { nextRun } from "@/lib/gmb/grid/schedule";
import type { GridBusiness, GridConfig, ScheduleRule, Unit } from "@/lib/gmb/grid/types";
import { findBranches, type PlaceDetails } from "@/lib/gmb/places";
import { planDays, planText, planTime, momentOf } from "@/lib/gmb/posts/rules";
import { loadPlan, planQueue } from "@/lib/gmb/posts/store";
import { loadInbox, type Client } from "@/lib/gmb/reviews/store";
import { getTerms } from "@/lib/link-building/store";
import { NEW_STRATEGY, addLine, addMonth, generateKeywords, summarise, type Strategy, type Terms } from "@/lib/link-building/strategy-data";
import { EMPTY, type BusinessSetup } from "@/lib/link-building/wizard-data";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { toolOf } from "@/lib/tools";
import { answerAll, needsBusiness } from "./answers";
import { guidesBy, mayUse } from "./guides";
import { PAGES, canOpen } from "./pages";
import { joinScan, newAsk, searches, siteHost } from "./rules";
import { ableText, withName } from "./talk";
import { KINDS, REPLIES_MAX, type Answer, type Ask, type Choice, type Intent, type Need, type Place, type Plan, type Step, type StepKind } from "./types";

const C = t.gmbClients, R = t.gmbReviews, I = t.gmbReviewInboxes, D = t.gmbReviewDrafts;
/** The assistant works for the signed-in user alone, an admin too: what it starts belongs to them and uses their credits. */
export const self = (u: { id: string }) => ({ id: u.id, role: "member" as const });

// ---------- which business ----------

const CHOICES = 100;
const choice = { id: C.id, name: C.name, hint: sql<string>`coalesce(nullif(${C.city}, ''), ${C.address})` };
const myBusinesses = (userId: string): Promise<Choice[]> => db.select(choice).from(C).where(eq(C.createdBy, userId)).orderBy(desc(C.updatedAt)).limit(CHOICES);

/** The user's businesses whose whole name is in the text; only those with the longest name. */
export async function businessesIn(userId: string, text: string): Promise<Choice[]> {
  const rows = await db.select(choice).from(C).where(and(eq(C.createdBy, userId), sql`length(${C.name}) > 2`, sql`position(lower(${C.name}) in ${text.toLowerCase()}) > 0`)).orderBy(desc(sql`length(${C.name})`)).limit(50);
  const low = text.toLowerCase(), letter = /[\p{L}\p{N}]/u;
  // "Spa" is not in "spare"
  const whole = rows.filter((r) => { const n = r.name.toLowerCase(), i = low.indexOf(n); return !letter.test(low[i - 1] ?? " ") && !letter.test(low[i + n.length] ?? " "); });
  return whole.filter((r) => r.name.length === whole[0].name.length);
}
async function businessesNamed(userId: string, name: string): Promise<Choice[]> {
  const like = `%${name.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db.select(choice).from(C).where(and(eq(C.createdBy, userId), sql`${C.name} ilike ${like}`)).orderBy(desc(C.updatedAt)).limit(CHOICES);
  const same = rows.filter((r) => plainName(r.name) === plainName(name));
  return same.length ? same : rows;
}

/** What the person chose: a saved business, one that was found on Google, or a name to look up. `settled`: as the answer to "Which business?", so it wins over a name in the request. */
export type Pick = { id?: string; place?: Place; find?: string; settled?: boolean };
type Found = { one: Choice | null; choices: Choice[]; note: string };

const placeOf = (p: PlaceDetails): Place => ({
  name: p.name.slice(0, 200), placeId: p.placeId, cid: p.cid, address: p.address.slice(0, 400), category: p.category.slice(0, 120), website: p.website.slice(0, 1000), mapsUrl: p.mapsUrl, rating: p.rating, reviews: p.reviews,
  lat: p.lat, lng: p.lng, country: p.country ?? "", photo: p.photo ?? "", city: p.city.slice(0, 80), phone: p.phone.slice(0, 40),
});
const asChoice = (p: Place): Choice => ({ id: "", name: p.name, hint: p.address || p.city, place: p });
/** The user's saved business for a Google listing, if there is one. */
export async function savedFor(userId: string, p: { placeId: string; cid: string; mapsUrl: string }): Promise<Client | null> {
  if (!p.placeId && !p.cid) return null;
  const [c] = await db.select().from(C).where(and(eq(C.createdBy, userId), p.placeId ? eq(C.placeId, p.placeId) : eq(C.mapsUrl, p.mapsUrl))).orderBy(desc(C.createdAt)).limit(1);
  return c ?? null;
}

/** Looks a business up on Google by its name and area, or by its Google Maps link. Nothing is saved. */
async function onGoogle(userId: string, name: string, near: string): Promise<Found> {
  const what = `"${name.slice(0, 80)}"`;
  if (!(await consumeRateLimit(`assistant-find:${userId}`, { max: 60, windowMin: 15, lockMin: 10 }))) return { one: null, choices: [], note: "That is a lot of searching in a few minutes. Wait a little, then try again." };
  try {
    const rows = looksLikeMapsLink(name) ? [await placeFromLink(name)] : await findBranches(`${name} ${near}`.trim());
    if (!rows.length) return { one: null, choices: [], note: `Google Maps has no business called ${what}. Check the spelling, or add its city.` };
    const same = rows.filter((r) => plainName(r.name) === plainName(name)), pick = rows.length === 1 ? rows[0] : same.length === 1 ? same[0] : null;
    if (!pick) {
      // Google answers a name it does not know with whatever is near it
      const words = plainName(name).split(" ").filter((w) => w.length > 2), close = rows.some((r) => { const has = plainName(r.name); return words.filter((w) => has.includes(w)).length * 2 >= words.length; });
      return { one: null, choices: rows.map((r) => asChoice(placeOf(r))), note: close ? "" : `Google Maps has no business called exactly ${what}. These came up instead.` };
    }
    const place = placeOf(pick), mine = await savedFor(userId, place);
    return { one: mine ? { id: mine.id, name: mine.name, hint: mine.city || mine.address } : asChoice(place), choices: [], note: "" };
  } catch (e) { return { one: null, choices: [], note: e instanceof Error && !(e instanceof TypeError) ? e.message.replace(/ Or fill the fields by hand\.$/, "") : "Google Maps could not be searched. Try again." }; }
}

async function findBusiness(userId: string, text: string, read: Intent, pick: Pick): Promise<Found> {
  const saved = async (id: string) => (await db.select(choice).from(C).where(and(eq(C.id, id), eq(C.createdBy, userId))))[0] ?? null;
  const fine = (one: Choice): Found => ({ one, choices: [], note: "" });
  if (pick.find) {
    const same = (await businessesNamed(userId, pick.find)).filter((b) => plainName(b.name) === plainName(pick.find!));
    return same.length === 1 ? fine(same[0]) : same.length ? { one: null, choices: same, note: "" } : onGoogle(userId, pick.find, "");
  }
  const chosen = pick.id ? await saved(pick.id) : null;
  if (pick.settled && chosen) return fine(chosen);
  if (pick.settled && pick.place) { const mine = await savedFor(userId, pick.place); return fine(mine ? { id: mine.id, name: mine.name, hint: mine.city || mine.address } : asChoice(pick.place)); }
  const named = await businessesIn(userId, text), list = named.length ? named : read.business ? await businessesNamed(userId, read.business) : [];
  if (list.length === 1) return fine(list[0]);
  if (list.length) return { one: list.find((b) => b.id === pick.id) ?? null, choices: list, note: "" };
  if (read.business) return onGoogle(userId, read.business, read.near);
  if (chosen) return fine(chosen);
  const all = await myBusinesses(userId);
  return { one: all.length === 1 ? all[0] : null, choices: all, note: "" };
}

/** The business a plan is about, saved or not, in the one shape the steps use. */
export type Target = { id: string; name: string; client: Client | null; b: LoadedBusiness | null; place: GridBusiness | null; city: string; website: string; keywords: string[]; country: string };
export async function targetOf(u: { id: string }, c: Choice | null): Promise<Target | null> {
  if (!c) return null;
  if (!c.id) return c.place ? { id: "", name: c.name, client: null, b: null, place: c.place, city: c.place.city, website: c.place.website, keywords: [], country: c.place.country } : null;
  const b = await loadBusiness(self(u), c.id);
  return b ? { id: c.id, name: b.client.name, client: b.client, b, place: b.listing, city: b.client.city, website: b.client.website, keywords: b.client.keywords, country: b.listing?.country ?? "" } : null;
}
/** What people would search for this kind of business, when nobody said: "dental clinic pune". */
export const usualWords = (x: Target): string[] => (x.place?.category ? [`${x.place.category} ${x.city.split(",")[0]}`.trim().toLowerCase().slice(0, 80)] : []);

// ---------- grids ----------

/** The newest finished scan of the business, with its points. One that is not saved can have been scanned too. */
export async function lastScan(x: Target, userId: string): Promise<{ id: string; at: Date; config: GridConfig } | null> {
  const S = t.gridScans, id = x.b?.scans.find((s) => s.status === "done")?.id;
  if (x.b ? !id : !x.place?.placeId) return null;
  const [s] = await db.select({ id: S.id, config: S.config, at: sql<Date>`coalesce(${S.finishedAt}, ${S.createdAt})`.mapWith(S.createdAt) }).from(S)
    .where(and(eq(S.createdBy, userId), id ? eq(S.id, id) : and(eq(S.status, "done"), sql`${S.config}->'business'->>'placeId' = ${x.place!.placeId}`))).orderBy(desc(S.createdAt)).limit(1);
  return s ?? null;
}
const unitFor = (x: Target): Unit => (/^(us|gb|lr|mm)$/i.test(x.country) ? "mi" : "km");
/** The grid an ask stands for. `same`: the points of the last scan are used again. */
export function gridOf(ask: Ask, last: GridConfig | null, b: Target) {
  if (last && ask.size == null && ask.spacing == null) return { same: last, size: last.size, spacingM: last.spacingM, unit: last.unit };
  const unit = ask.unit ?? last?.unit ?? unitFor(b);
  return { same: null, size: ask.size ?? 7, spacingM: Math.round(ask.spacing != null ? ask.spacing * METRES[unit] : last?.spacingM ?? METRES[unit]), unit };
}
export const deepGrid = (ask: Ask, b: Target) => {
  const unit = ask.unit ?? unitFor(b), want = ask.spacing ?? (unit === "mi" ? 1 : 1.6);
  const step = DEEP_SPACINGS.reduce((a, x) => (Math.abs(x[unit] - want) < Math.abs(a[unit] - want) ? x : a));
  return { size: Math.min(9, ask.size ?? 5), spacingM: Math.round(step[unit] * METRES[unit]), unit };
};
const listed = (words: string[]) => words.map((w) => `"${w}"`).join(", ");

// ---------- reviews ----------

/** Reviews without a reply and without a draft, newest first. `clientId` null: of every business of the user. */
export const toReply = (userId: string, clientId: string | null) => and(
  eq(C.createdBy, userId), clientId ? eq(R.clientId, clientId) : undefined, eq(R.source, I.source), eq(R.reply, ""), isNull(R.deletedAt),
  notExists(db.select({ one: sql`1` }).from(D).where(and(eq(D.reviewId, R.id), inArray(D.status, ["writing", "waiting", "posting"])))),
);

// ---------- posts ----------

/** Plan days in the next weeks that have no post yet. */
export async function openDays(clientId: string | null, weeks: number): Promise<{ days: string[]; text: string; mine: boolean; pictures: boolean }> {
  const plan = clientId ? await loadPlan(clientId) : null, times = plan ?? { days: [2, 5], monthly: false, hour: 10, timezone: (await getSettings()).timezone || "UTC" };
  const soon = new Set(planDays(times, new Date(), weeks));
  const days = plan ? (await planQueue(plan)).filter((d) => d.state === "open").map((d) => d.day) : [...soon];
  return { days: days.filter((d) => soon.has(d) && momentOf(d, planTime(times.hour), times.timezone)), text: planText(times), mine: !!plan?.saved, pictures: plan?.imageMode === "ai" };
}

// ---------- link campaigns ----------

/** A small, natural first campaign: citations and niche links with a mixed set of link texts. The user changes it in the wizard. */
export function draftCampaign(b: BusinessSetup, ask: Ask, terms: Terms, keyword: string): Strategy {
  const [first] = NEW_STRATEGY.months, made = generateKeywords(b, keyword, 0), some = (list: string[]) => list.filter((w) => w.trim());
  // without a business there is nothing to make link texts of yet: the wizard does that later
  const target = b.name || keyword ? { ...first.target, keywords: { primary: some(made.primary), generic: some(made.generic), branded: some(made.branded), partial: some(made.partial) }, round: 1 } : first.target;
  let month = { ...first, target };
  for (const kind of ["citation", "niche"] as const) month = addLine(month, kind, terms.modules[kind].limit);
  let s: Strategy = { ...NEW_STRATEGY, months: [month] };
  for (let i = 1; i < (ask.months ?? 1); i++) s = addMonth(s, s.months[0], true);
  return { ...s, active: s.months[0].id };
}
export const setupOf = (x: Target | null): BusinessSetup => (!x ? EMPTY : { ...EMPTY, name: x.name, website: x.website, phone: x.client?.phone ?? "", address: x.client?.address ?? x.place?.address ?? "", city: x.city, niche: x.keywords[0] ?? x.place?.category ?? "" });

// ---------- schedules ----------

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** When a repeated scan runs: at 9 in the morning of the workspace, on the day that was said, else Monday or the 1st. */
export async function ruleOf(ask: Ask): Promise<{ rule: ScheduleRule; text: string; next: Date }> {
  const frequency = ask.every ?? "weekly", weekday = ask.weekday ?? 1, rule: ScheduleRule = { frequency, weekday, monthday: 1, time: "09:00", timezone: (await getSettings()).timezone || "UTC" };
  const text = frequency === "daily" ? "every day" : frequency === "monthly" ? "on the 1st of every month" : `${frequency === "biweekly" ? "every 2 weeks" : "every week"} on ${DAY_NAMES[weekday - 1]}`;
  return { rule, text, next: nextRun(rule, new Date()) };
}

// ---------- steps ----------

const TITLE: Record<StepKind, string> = {
  scan: "Scan the map rank", schedule: "Scan the map again and again", deep: "Run a deep audit", crawl: "Crawl the website", replies: "Draft review replies", posts: "Draft Google posts", links: "Draft a link campaign",
  reply: "Write a reply to the review", reviewlink: "Make the review link", suspension: "Check the suspension risk", tags: "Write meta tags", email: "Write an email",
};
const NO_AI = "This needs AI, which is off. An admin can add an OpenAI key in Settings.";
const NO_PLACE = "This business has no Google listing saved, so it can't be looked up. Type its name and city to find it on Google.";
/** These keep what they make under the business, so one that is not saved yet is added when the plan starts. */
export const SAVES: StepKind[] = ["posts", "deep"];

type Made = Partial<Step> & { need?: Need };
async function makeStep(u: CurrentUser, ask: Ask, x: Target | null, ai: boolean): Promise<Made> {
  const { kind } = ask, c = x?.client;
  switch (kind) {
    case "replies": {
      const n = x && !c ? 0 : (await db.select({ n: sql<number>`count(*)::int` }).from(R).innerJoin(I, eq(I.clientId, R.clientId)).innerJoin(C, eq(C.id, R.clientId)).where(toReply(u.id, c?.id ?? null)))[0].n;
      const total = Math.min(n, REPLIES_MAX), href = c ? `/gmb/reviews/${c.id}` : "/gmb/reviews";
      if (!n) return { href, locked: (c ? await loadInbox(c.id) : !x) ? "No saved review waits for a reply. Paste a review in your request to get a reply to it." : `The reviews of ${x!.name} were not read yet. Read them in Reviews first, or paste a review in your request to get a reply to it.` };
      return { href, total, locked: ai ? "" : NO_AI, detail: `${total === 1 ? "1 review without a reply" : n > total ? `The ${total} newest of ${n.toLocaleString("en")} reviews without a reply` : `${total} reviews without a reply`}${c ? "" : ", of all your businesses"}. The drafts wait for your approval.` };
    }
    case "reply": return {
      href: "/gmb/review-replies", locked: ai ? "" : NO_AI, ...(!ask.text && !ask.stars && { need: { field: "review", text: "Paste the review you want to answer." } }),
      detail: `${ask.text ? `For: "${ask.text.length > 140 ? `${ask.text.slice(0, 140).trim()}…` : ask.text}"` : ask.stars ? `For a review of ${ask.stars} ${ask.stars === 1 ? "star" : "stars"} without words.` : "For the review you paste."} You copy it from here. Nothing is posted.`,
    };
    case "email": return { locked: ai ? "" : NO_AI, detail: "A subject and a text to copy, in the language you asked in. Nothing is sent." };
    case "tags": return {
      href: "/gmb/meta-tags", locked: ai ? "" : NO_AI, ...(!ask.url && { need: { field: "url", text: "Which page should get the tags? Type its web address." } }),
      detail: `3 titles and descriptions${ask.url ? ` for ${ask.url.replace(/^https?:\/\//, "").slice(0, 100)}` : ""}${ask.words[0] ? `, with "${ask.words[0]}"` : ""}, within Google's length limits.`,
    };
    case "crawl": {
      const from = ask.url || x?.website || "", s = siteHost(from);
      if ("error" in s) return { href: "/gmb/site-audit", detail: "Up to 500 pages, as a search engine reads them.", need: { field: "url", text: from ? `${s.error} Which website should be crawled?` : x ? `No website is known for ${x.name}. Which website should be crawled?` : "Which website should be crawled? Type its address." } };
      return { href: "/gmb/site-audit", detail: `Up to 500 pages of ${s.host.replace(/^www\./, "")}, as a search engine reads them.` };
    }
    case "links": {
      const terms = await getTerms(u.id), b = setupOf(x), sum = summarise(draftCampaign(b, ask, terms, x?.keywords[0] ?? ""), b, terms), months = ask.months ?? 1;
      return {
        href: "/link-building", detail: `${months === 1 ? "1 month" : `${months} months`}: ${[[sum.byKind.citation, "citations"], [sum.byKind.niche, "niche blog links"]].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(" and ")}. ${x ? "You" : "You fill in the business,"} change and submit it in the wizard.`,
        later: sum.credits ? `If you submit it, its links use ${sum.credits.toLocaleString("en")} link credits as they are published.` : "",
      };
    }
  }
  if (!x) return {};
  switch (kind) {
    case "scan": case "schedule": case "deep": {
      const last = (await lastScan(x, u.id))?.config ?? null, words = (ask.words.length ? ask.words : last?.keywords.length ? last.keywords : x.keywords.length ? x.keywords : usualWords(x)).slice(0, 5), full = { ...ask, words };
      const need: { need?: Need } = words.length ? {} : { need: { field: "words", text: "Which searches should be measured? Up to 5, with a comma between them." } };
      if (kind === "deep") {
        const g = deepGrid(ask, x), charged = (await getSettings()).linkCreditPlan.chargeAudits;
        return {
          ...need, ask: full, href: c ? `/gmb/audit/${c.id}/start` : "/gmb/deep-audit/new", cost: words.length ? [{ unit: "grid", n: searches(g.size, words.length) }, ...(charged ? [{ unit: "audit" as const, n: 1 }] : [])] : [],
          detail: `Profile, reviews, website and a ${g.size} × ${g.size} map scan, ${inUnit(g.spacingM, g.unit)} apart${words.length ? `, for ${listed(words)}` : ""}. Competitors to compare with are picked in the tool itself.`,
        };
      }
      const g = gridOf(ask, last, x), n = g.same ? g.same.points.length * words.length : searches(g.size, words.length), when = kind === "schedule" ? await ruleOf(ask) : null;
      const grid = `${g.same ? `The same ${g.same.points.length} points as your last scan, so you can compare them` : `${g.size} × ${g.size} points, ${inUnit(g.spacingM, g.unit)} apart`}${words.length ? `, for ${listed(words)}` : ""}.`;
      return {
        ...need, ask: full, href: when ? "/gmb/grid-scan?tab=scheduled" : "/gmb/grid-scan", cost: words.length && !when ? [{ unit: "grid", n }] : [], detail: grid,
        ...(when && { title: `Scan the map ${when.text}`, later: `${n ? `Each run uses up to ${n.toLocaleString("en")} grid credits. ` : ""}The first one is on ${when.next.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: when.rule.timezone })}. You can stop it in Map rank grid scan.` }),
      };
    }
    case "reviewlink": case "suspension": {
      const id = c?.placeId || x.place?.placeId || "", href = kind === "suspension" ? "/gmb/suspension-check" : "/gmb/review-link";
      return { href, locked: id ? "" : NO_PLACE, detail: kind === "suspension" ? "The listing, its website and its neighbours against Google's rules. It takes up to half a minute." : "A link that opens the form to leave a Google review." };
    }
    case "posts": {
      const weeks = ask.weeks ?? 2, o = await openDays(c?.id ?? null, weeks), n = Math.min(o.days.length, ask.count ?? 30), href = c ? `/gmb/posts/${c.id}` : "/gmb/posts", span = weeks === 1 ? "week" : `${weeks} weeks`;
      if (!n) return { href, locked: `Every day of its post plan already has a post in the next ${span}.` };
      return {
        href, total: n, ask: { ...ask, weeks }, locked: ai ? "" : NO_AI,
        detail: `${n === 1 ? "1 draft" : `${n} drafts`} for the next ${span}${ask.words.length ? ` about ${listed(ask.words)}` : ""}, ${o.mine ? "on the days of its post plan" : `${o.text}`}. None goes out before you approve it.${o.pictures ? " Its plan also makes an AI picture for each, from your pictures of the month." : ""}`,
      };
    }
  }
  return {};
}

/** The intent is kept as it was read, so the plan can be made again. */
export async function makePlan(u: CurrentUser, text: string, read: Intent, pick: Pick): Promise<Plan> {
  const one = joinScan(read, u.tools.includes("gmb_deep_audit")), { joined } = one;
  let { intent } = one;
  const has = (k: StepKind) => u.tools.includes(KINDS[k].tool), notes: string[] = [], needs: Need[] = [];
  // a website that was typed is enough for a crawl
  const wants = (a: Ask) => (a.kind === "crawl" && a.url ? "no" : KINDS[a.kind].business), asks = intent.asks.filter((a) => has(a.kind));
  const must = asks.some((a) => wants(a) === "must") || intent.questions.some(needsBusiness), may = asks.some((a) => wants(a) === "may") || intent.questions.includes("reviews");
  const named = !!(read.business || pick.id || pick.place || pick.find);
  const [found, ai, grid, running, audit] = await Promise.all([must || may ? findBusiness(u.id, text, read, pick) : { one: null, choices: [], note: "" } as Found, aiEnabled(), credits(u.id), promised(u.id), auditsLeft(u.id)]);
  if (found.note) notes.push(found.note);
  // replies and a campaign can do without; then it is only asked when a name was given and it is not clear which one
  const alone = !must && !intent.asks.some((a) => a.kind === "crawl" && !a.url && has("crawl")), open = !found.one && (must || (may && (named || asks.some((a) => a.kind === "links"))));
  if (open) needs.push({
    field: "business", choices: found.choices, ...(alone && { optional: true }),
    text: found.choices.length ? (read.business || pick.find ? "Which one is it?" : "Which business is this for?") : alone ? "Which business is it for? You can also leave this open." : "Which business is this for? Type its name and city. It does not have to be in your list.",
  });

  const x = await targetOf(u, found.one), steps: Step[] = [];
  // nothing saved to answer: then a pasted review is what it can work with
  if (intent.asks.length === 1 && intent.asks[0].kind === "replies" && has("reply") && (await makeStep(u, intent.asks[0], x, ai)).locked && ai) {
    intent = { ...intent, asks: [newAsk("reply")] };
    notes.push(x ? `PitchGix has no saved review of ${x.name} that waits for a reply.` : "No saved review waits for a reply.");
  }
  if (joined) notes.push("A deep audit scans the map too, so one step does both.");
  for (const a of intent.asks) {
    const base: Step = { kind: a.kind, title: TITLE[a.kind], detail: "", cost: [], later: "", locked: "", off: false, ask: newAsk(a.kind, a), state: "waiting", done: 0, total: 1, result: "", error: "", text: "", href: "" };
    if (!has(a.kind)) {
      const byHand = a.kind === "deep" && u.tools.includes("gmb_audit");
      steps.push({ ...base, locked: `Your team does not have ${toolOf(KINDS[a.kind].tool).label}.${byHand ? " You can fill in a Business Profile audit instead." : " An admin can switch it on."}`, href: byHand ? (x?.id ? `/gmb/audit/${x.id}/start` : "/gmb/audit/new") : "" });
      continue;
    }
    // shown once it is clear which business it is for
    if (!x && open && !alone && wants(a) !== "no") continue;
    const { need, ...made } = await makeStep(u, a, x, ai);
    if (need && !made.locked && !needs.some((n) => n.field === need.field)) needs.push(need);
    steps.push({ ...base, ...made });
  }
  const live = steps.filter((s) => !s.locked);
  if (x && !x.id && live.some((s) => SAVES.includes(s.kind))) notes.push(`${x.name} is not in your list yet. It is added by itself when you press Start, because this is kept with the business.`);
  if (x && !read.asks.some((a) => a.words.length) && live.some((s) => (s.kind === "scan" || s.kind === "deep" || s.kind === "schedule") && s.ask.words.length > 0 && s.ask.words.join() === usualWords(x).join())) notes.push("You named no searches, so I took what this kind of business is usually searched for. Change it if you like.");
  if (x?.b && live.some((s) => s.kind === "scan") && x.b.scans[0]?.status === "running") notes.push("A map scan of this business is still running. This would be a second one.");

  // the page of a tool that a step here already uses would only be in the way
  const used = (tools: readonly string[]) => !intent.cannot.length && tools.length === 1 && tools[0] !== "outreach" && intent.asks.some((a) => KINDS[a.kind].tool === tools[0]);
  const pages = intent.pages.flatMap((href) => PAGES.find((p) => p.href === href) ?? []).filter((p) => !used(p.tools)), mine = pages.filter((p) => canOpen(p, u)), closed = pages.filter((p) => !canOpen(p, u));
  // with words of its own, the pages are links below them
  const places = mine.map((p) => ({ href: p.href, link: `Open ${p.label}` })), ways: Answer[] = intent.say ? [] : mine.map((p, i) => ({ text: `${p.label}: ${p.what}.`, ...places[i] }));
  const helped = guidesBy(intent.guides ?? []), shut = helped.find((g) => !mayUse(g, u));
  if (shut) notes.push(shut.access === "admin" ? "Only an admin can do this." : "Your team does not have this tool yet. An admin can switch it on.");
  if (closed.length) notes.push(`${closed.map((p) => p.label).join(" and ")} ${closed.length === 1 ? "is" : "are"} not open to your team. An admin can change that.`);
  if (intent.cannot.length && !intent.say) notes.push(`I can't do this for you: ${intent.cannot.join("; ")}.${mine.length ? " You can do it here:" : ""}`);
  const own: Answer[] = intent.say ? [{ text: withName(intent.say, u.name), href: "", link: "", more: [...helped.map((g) => ({ href: `/help/${g.slug}`, link: `Guide: ${g.title}` })), ...places].slice(0, 4) }] : [];
  if (!intent.say && !intent.asks.length && !intent.questions.length && !pages.length && !intent.cannot.length) ways.unshift({ text: ableText(u), href: "", link: "" });
  const ready = intent.questions.filter((q) => x || !needsBusiness(q));
  return {
    madeAt: new Date().toISOString(), intent: read, business: x ? found.one : null, notes, needs: [...needs].sort((a, b) => Number(!!a.optional) - Number(!!b.optional)), steps, left: { grid: grid.left === null ? null : Math.max(0, grid.left - running), audit },
    answers: [...own, ...(ready.length ? await answerAll(u, ready, x) : []), ...ways],
  };
}
