// The assistant's rules that need no database: reading a clear request without AI, tidying what AI read, and the sums of a plan.
import { dotsIn } from "../gmb/grid/geo";
import { MAX_KEYWORDS, SIZES, SPACINGS, type Frequency, type Unit } from "../gmb/grid/types";
import { PAGE_KEYS, pagesIn } from "./pages";
import { STEP_KINDS, TOPICS, type Ask, type Cost, type CostUnit, type Intent, type Plan, type RunState, type Step, type StepKind, type Topic } from "./types";

export const newAsk = (kind: StepKind, more: Partial<Ask> = {}): Ask => ({
  words: [], size: null, spacing: null, unit: null, weeks: null, months: null, count: null, every: null, weekday: null, url: "", text: "", stars: null, draft: "", how: "", ...more, kind,
});
/** An intent saved before the newest fields existed is completed. */
export const wholeIntent = (i: Partial<Intent>): Intent => ({ business: "", near: "", questions: [], pages: [], cannot: [], say: "", ...i, guides: i.guides ?? (i.guide ? [i.guide] : []), next: i.next ?? [], asks: (i.asks ?? []).map((a) => newAsk(a.kind, a)) });

// ---------- spelling ----------

const KNOWN = ["campaign", "campaigns", "building", "reviews", "review", "replies", "website", "suspension", "suspended", "schedule", "description", "descriptions", "monthly", "routine", "citation", "citations", "keywords", "competitor", "credits", "ranking", "calendar", "audit", "crawl", "unanswered", "answer", "generate", "create", "email"];
/** Letters added, left out, changed or swapped between two words; stops counting above 2. */
function apart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
/** "create a link building campagin" is understood too. Only words close to one the rules look for are changed. */
export const spelled = (s: string) => s.replace(/[a-z]{5,}/g, (w) => {
  if (KNOWN.includes(w)) return w;
  const near = KNOWN.filter((k) => k[0] === w[0] && apart(w, k) <= (k.length > 7 ? 2 : 1));
  return near.sort((a, b) => apart(w, a) - apart(w, b))[0] ?? w;
});

// ---------- reading without AI ----------

const WORK: [StepKind, RegExp][] = [
  ["reviewlink", /\breviews?\s+(link|url)s?\b|\blink\b.*\b(leave|write|get)\b.*\breviews?\b|\bqr\b/],
  ["suspension", /\bsuspen(sion|ded|d)\b(\s+(check|risk))?/],
  ["tags", /\bmeta\b(\s+(tags?|titles?|descriptions?))?|\b(title|seo)\s+tags?\b|\bpage titles?\b|\btitles?\s+(and|&)\s+(a\s+)?descriptions?\b/],
  ["crawl", /\bcrawl\w*|\b(web ?site|site|seo|technical)\s+(audit|check|scan)s?|\b(audit|check|scan)\s+(of\s+)?(my|our|the|their|its)?\s*(web ?site|site)\b/],
  ["deep", /\baudit/],
  ["scan", /\b(map|grid|rank(ing)?s?)\s+(rank\s+)?(grid\s+)?(scan|check|report)|\bscans?\b|\bgrid\b|\b\d{1,2}\s*(x|×|by)\s*\d{1,2}\b|\b(check|measure|track)\b.*\brank/],
  ["replies", /\brepl(y|ies)\b|\b(answer|respond)\w*\b.*\breviews?\b/],
  ["posts", /\b(google\s+|gbp\s+)?posts?\b|\bcontent (plan|calendar)\b/],
  ["links", /\b(link|citation)s?[ -]?(building|campaigns?|plan)|\bcampaigns?\b|\b(build|get)\b.*\b(back)?(links?|citations?)\b|\bbacklinks?\b/],
];
const ASKED: [Topic, RegExp][] = [
  ["calls", /\bcalls?\b|\bphoned?\b/], ["views", /\bviews?\b|\bseen\b|\bimpressions?\b/], ["clicks", /\bclicks?\b|\bvisits?\b/], ["directions", /\bdirections?\b/],
  ["rank", /\brank(s|ed|ing|ings)?\b|\bposition\b|\btop 3\b/], ["reviews", /\breviews?\b|\brating\b|\bstars?\b/], ["credits", /\bcredits?\b/],
  ["website", /\b(web ?site|site)\b.*\b(health|score|doing)\b|\bhealth\b/], ["audit", /\baudit score\b|\bprofile score\b/],
  ["emails", /\be-?mails?\b|\b(open|reply) rate\b/], ["links", /\b(back)?links?\b|\blink campaigns?\b/],
  ["next", /\b(what|which)\b.*\b(next|first|should i|to do|needs? (me|attention|doing))\b|\bwhat now\b/],
];
const QUESTION = /^(how (many|much|is|are|did|do|does|well|often)|what|which|where|when|who|did|do i|does|is|are|am i|have i|show( me)?|tell me)\b/;
const OPEN = /^(please )?(open|go to|take me to|bring me to|where (is|are|do i|can i)|how do i|how can i|i want to see)\b/;
const ROUTINE = /\b(monthly|month'?s|usual|weekly)\s+(routine|round|work|check|tasks?|jobs?)\b/;
const EMAIL = /\b(write|draft|compose|create)\b.*\be-?mail\b(?!\s+(campaign|template|sequence|tracking))|^(please )?write to (a|an|the|my|our|some)\b/;
/** The words after "don't", "without"… that must not start anything. */
const NOT = /\b(do not|don'?t|no need to|without|except|skip|not|no)\s+(any\s+|the\s+|do\s+)?(\S+\s+){0,2}?\S*(scan|grid|audit|crawl|repl(y|ies)|posts?|links?|campaign|suspension|e-?mail|tags?)\b/g;
const EVERY: [Frequency, RegExp][] = [
  ["biweekly", /\b(every (2|two|other) weeks?|fortnightly|bi-?weekly)\b/], ["daily", /\b(every ?day|daily|each day)\b/],
  ["monthly", /\b(every month|monthly|each month|once a month)\b/], ["weekly", /\b(every week|weekly|each week|once a week|every (mon|tues|wednes|thurs|fri|satur|sun)day)\b/],
];
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

const quoted = (s: string) => [...s.matchAll(/["“”]([^"“”]{2,80})["“”]|(?:^|[\s(,:])['‘]([^'‘’]{2,80})['’](?=$|[\s),.;:?!])/g)].map((m) => (m[1] ?? m[2]).trim());
/** Search terms: in quotes, or a list after "keywords:". */
export function wordsIn(text: string): string[] {
  const list = quoted(text);
  if (list.length) return tidyWords(list);
  const m = text.match(/\b(?:keywords?|search terms?|topics?)\s*(?:are|is|:|=)\s*([^.;\n]{2,300})/i) ?? text.match(/\brank(?:s|ed|ing)?\s+for\s+([a-z][^.;:?\n]{2,200}?)(?=\s+(?:in|on) (?:google|the map)|\s+(?:every|each|daily|weekly|monthly)\b|[.;:?\n]|$)/);
  return m ? tidyWords(m[1].split(/,|\band\b/)) : [];
}
export function tidyWords(list: string[], most = MAX_KEYWORDS): string[] {
  const clean = list.map((w) => w.replace(/\s+/g, " ").trim().slice(0, 80)).filter((w) => w.length > 1), low = clean.map((w) => w.toLowerCase());
  return clean.filter((_, i) => low.indexOf(low[i]) === i).slice(0, most);
}

const LINK = /https?:\/\/[^\s<>"']+/gi, MAPS = /^https?:\/\/((www\.|maps\.)?google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl\/|goo\.gl\/maps|g\.page\/|share\.google\/)/i;
const trimEnd = (s: string) => s.replace(/[).,;:!?]+$/, "");
/** A pasted Google Maps link, or "". */
export const mapsLinkIn = (text: string) => trimEnd((text.match(LINK) ?? []).find((x) => MAPS.test(x)) ?? "");
/** The web address in a request, or "". An email address and a Google Maps link are not one. */
export function urlIn(text: string): string {
  const full = (text.match(LINK) ?? []).find((x) => !MAPS.test(x));
  if (full) return trimEnd(full);
  const bare = text.match(/(?:^|[\s(])((?:[a-z0-9][a-z0-9-]*\.)+(?:com|org|net|in|co|io|uk|us|au|ca|de|fr|info|biz|shop|store|online|site|dev|app|agency|clinic|dental|[a-z]{2})(?:\/[^\s<>"']*)?)(?=$|[\s),.;:?!])/i);
  return bare && !/^(e\.g|i\.e|etc|a\.m|p\.m)$/i.test(bare[1]) ? trimEnd(bare[1]) : "";
}

/** Is this about one review that the person has in front of them, not about the reviews of a business? */
const ONE_REVIEW = /\b(repl\w*|respond|response|answer)\b[^:\n"“]{0,60}\breview\b(?!\s+link)/i;
/** The review that was pasted into the request, or "". */
export function reviewIn(text: string): string {
  const q = [...text.matchAll(/["“]([^"“”]{8,5000})["”]/g)].map((m) => m[1]).sort((a, b) => b.length - a.length)[0];
  if (q) return q.trim();
  const m = text.match(/\breview\b[^:\n]{0,80}[:\n]\s*([\s\S]{3,})/i);
  return m ? m[1].trim().slice(0, 5000) : "";
}
export const starsIn = (text: string) => { const m = text.toLowerCase().match(/\b([1-5]|one|two|three|four|five)[ -]?stars?\b/); return m ? (Number(m[1]) || ["one", "two", "three", "four", "five"].indexOf(m[1]) + 1) : null; };

const NOT_A_NAME = /^(the |a |an |my |our |this |that |all |every |each |new |some |any |it$|me$|us$|them$|\d)|^(google|maps?|reviews?|posts?|website|site|replies|business(es)?|clients?|links?|free|now|today|tomorrow|next|last|example|approval|help|calls?|keywords?|suspension|rank(ing)?s?|credits?|audits?|scans?|emails?|campaigns?|seo|citations?|backlinks?|blog(s|gers?)?|customers?)\b/i;
const TOOL_NAME = /\b(map rank|grid scan|deep (gbp )?audit|site audit|link (building|campaigns?)|meta tags?|review (link|replies)|rank alerts?|gmb|gbp|seo|pitchgix|search console)\b/i;
const NAME_ENDS = /\s*(?:[.;!?\n]|\s-\s|,?\s+(?:and|then|also|plus|but)\s+(?:then\s+)?(?:please\s+)?(?:run|do|scan|draft|write|create|make|check|crawl|audit|reply|answer|get|give|send|show|tell|start|plan|build|measure|post|a|the|its|their|also)\b|\s+(?:for|with|using|every|each|over|during|on (?:google|the map)|this (?:week|month)|today|now|please|about|keywords?|daily|weekly|monthly|fortnightly)\b|\s+\d{1,2}\s*[x×]\s*\d|\s*["“(]|\s*:|,?\s*https?:)[\s\S]*$/i;
/** The business after "for" or "of", with its city, when the request names one. It is looked up, so a wrong guess is asked about. */
export function nameIn(text: string): { name: string; near: string } {
  const plain = text.replace(/["“][^"“”]*["”]/g, " \" ").replace(LINK, " ");
  for (const m of [...plain.matchAll(/(?<!\brank\w*\s+)\b(?:for|of)\s+(?=(\S[^\n]{1,160}))/gi)].reverse()) {
    const the = m[1].match(/^[Tt]he\s+(?=[A-Z])/), s = m[1].slice(the?.[0].length ?? 0).replace(NAME_ENDS, "").replace(/\s+/g, " ").trim().replace(/[,'’]+$/, "");
    if (s.length < 3 || NOT_A_NAME.test(the ? s.replace(/^the /i, "") : s) || urlIn(s)) continue;
    const [, name, near] = s.match(/^(.{2,}?)(?:\s+in\s+|,\s*)(.{2,60})$/i) ?? [, s, ""];
    return { name: ((the ? "The " : "") + name!).slice(0, 120), near: near!.slice(0, 60) };
  }
  // "How many reviews does Smile Dental have?", "where Smile Dental ranks": only with capitals, as "does it have" names nothing
  const asked = plain.match(/\b(?:does|did|do|is|has|where|how)\s+((?:The\s+)?[A-Z][^?\n]{1,80}?)(?:\s+in\s+([A-Z][^?\n]{1,58}?))?\s+(?:have|has|get|got|ranks?|ranked|ranking|doing|on|need)\b/);
  if (asked && !NOT_A_NAME.test(asked[1].replace(/^The /, "")) && !/^(I|We|You)\b/.test(asked[1])) return { name: asked[1].trim(), near: (asked[2] ?? "").trim() };
  // "check whether Harbour Cafe in Leeds is fine": two or more words with capitals, not counting the one that starts the sentence
  for (const m of plain.matchAll(/\b([A-Z][\w'’]*(?:\s+(?:(?:and|of|the|&)\s+)?[A-Z][\w'’]*)*)(?:\s+in\s+([A-Z][\w'’]*(?:\s+[A-Z][\w'’]*)*))?/g)) {
    const words = m[1].split(/\s+/), first = /(^|[.!?\n])\s*$/.test(plain.slice(0, m.index)), name = (first ? words.slice(1) : words).join(" ");
    if (/\s/.test(name) && !NOT_A_NAME.test(name.replace(/^The /, "")) && !TOOL_NAME.test(name)) return { name: name.slice(0, 120), near: (m[2] ?? "").slice(0, 60) };
  }
  return { name: "", near: "" };
}

const number = (s: RegExpMatchArray | null) => (s ? Number(s[1]) : null);
function weeksIn(s: string): number | null {
  const weeks = number(s.match(/\b(\d{1,2})[ -]?weeks?\b/)), days = number(s.match(/\b(\d{1,3})[ -]?days?\b/));
  return weeks ?? (days ? Math.ceil(days / 7) : /\bmonth\b/.test(s) ? 4 : /\bweek\b/.test(s) ? 1 : null);
}
const everyIn = (s: string) => EVERY.find(([, r]) => r.test(s))?.[0] ?? null;

/** Puts in what is taken from the request word for word, never from AI: the address, the review and what an email is about. */
export function fillFrom(text: string, asks: Ask[]): Ask[] {
  const url = urlIn(text);
  return asks.map((a) => a.kind === "crawl" || a.kind === "tags" ? { ...a, url: a.url || url } : a.kind === "reply" ? { ...a, text: a.text || reviewIn(text), stars: a.stars ?? starsIn(text) }
    : a.kind === "email" ? { ...a, text: a.text || text.trim().slice(0, 2000) } : a);
}

/** Reads a request with fixed rules. "name": the business that was found in it, left out of the reading. */
export function readPlainly(text: string, name = ""): Intent {
  const one = ONE_REVIEW.test(text), review = one ? reviewIn(text) : "", body = review ? text.replace(review, " ") : text, words = review ? [] : wordsIn(body);
  const found = name ? { name, near: "" } : mapsLinkIn(body) ? { name: mapsLinkIn(body), near: "" } : nameIn(body);
  let all = body.replace(LINK, " ").replace(/[“”]/g, "\"").replace(/["][^"]*["]/g, " ").toLowerCase().replace(/’/g, "'");
  for (const x of [found.name, found.near]) if (x.length > 2) all = all.split(x.toLowerCase()).join(" it ");
  all = spelled(all);
  const asks = new Map<StepKind, Ask>(), questions = new Set<Topic>(), pages = new Set<string>();
  const add = (kind: StepKind, more: Partial<Ask> = {}) => asks.set(kind, { ...(asks.get(kind) ?? newAsk(kind)), ...more, kind });
  if (one) { add("reply"); all = all.replace(/\b(repl\w*|respond|response|answer)\b[^:\n]{0,60}\breview\b/, " "); }
  for (const raw of all.split(/[.;!\n]+|(?<=\?)/).map((x) => x.trim()).filter(Boolean)) {
    const s = raw.replace(NOT, " ").replace(/\s+/g, " ").trim();
    if (ROUTINE.test(s)) { for (const k of ["scan", "crawl", "replies"] as const) add(k); add("posts", { weeks: 4 }); continue; }
    if (OPEN.test(s)) { const p = pagesIn(s); if (p.length) { for (const x of p.slice(0, 1)) pages.add(x); continue; } }
    if (QUESTION.test(s)) {
      const topics = ASKED.filter(([, r]) => r.test(s)).map(([k]) => k);
      // "what should I do about my reviews?" is about what to do, not about a number
      if (topics.length) { for (const k of topics.includes("next") ? (["next"] as const) : topics) questions.add(k); continue; }
    }
    if (EMAIL.test(s)) { add("email"); continue; }
    let rest = s;
    for (const p of ["/campaigns", "/gmb/get-reviews", "/gmb/audit-widget", "/gmb/rank-alerts"]) if (pagesIn(s).includes(p)) { pages.add(p); rest = rest.replace(/\b(e-?mail|outreach|sales|cold)[ -]campaigns?\b|\bfollow[ -]?ups?\b|\b(audit )?widget\b|\brank(ing)? alerts?\b/g, " "); }
    for (const [kind, r] of WORK) {
      if (!r.test(rest)) continue;
      if (["crawl", "reviewlink", "suspension", "tags"].includes(kind)) rest = rest.replace(r, " ");
      add(kind);
    }
    const every = everyIn(s), day = DAYS.findIndex((d) => s.includes(d)) + 1;
    // a scan that repeats is a schedule
    if (every && asks.has("scan")) { add("schedule", { ...asks.get("scan")!, every, weekday: day || null }); asks.delete("scan"); }
    const grid = s.match(/\b(\d{1,2})\s*(?:x|×|by)\s*\d{1,2}\b/), gap = s.match(/\b(\d+(?:\.\d+)?)\s*(km|kilomet(?:er|re)s?|mi|miles?)\b/);
    for (const k of ["scan", "schedule", "deep"] as const) {
      if (!asks.has(k)) continue;
      if (grid) add(k, { size: Number(grid[1]) });
      if (gap) add(k, { spacing: Number(gap[1]), unit: gap[2].startsWith("k") ? "km" : "mi" });
    }
    if (asks.has("posts") && /post/.test(s)) {
      const n = number(s.match(/\b(\d{1,2})\s+(?:\w+\s+)?posts\b/)) ?? (/\b(a|one)\s+(\w+\s+)?post\b/.test(s) ? 1 : null);
      add("posts", { weeks: weeksIn(s) ?? asks.get("posts")!.weeks, count: n });
    }
    if (asks.has("links")) { const n = number(s.match(/\b(\d{1,2})[ -]?months?\b/)); if (n) add("links", { months: n }); }
  }
  if (words.length) for (const k of ["scan", "schedule", "deep", "tags"] as const) if (asks.has(k)) add(k, { words });
  if (!asks.has("scan") && !asks.has("deep") && !asks.has("schedule") && asks.has("posts")) {
    const about = words.length ? words : tidyWords([body.match(/\bposts?\b[^.\n]*?\b(?:about|on)\s+(?!google\b|the calendar\b)([^.;,\n]{3,80}?)(?=\s+(?:for|and)\s|[.;,\n]|$)/i)?.[1] ?? ""]);
    if (about.length) add("posts", { words: about });
  }
  if (!asks.size && !questions.size && !pages.size) for (const p of pagesIn(spelled(body.toLowerCase()))) pages.add(p);
  return tidyIntent({ business: found.name, near: found.near, asks: fillFrom(text, [...asks.values()]), questions: [...questions], pages: [...pages], cannot: [], say: "" });
}

// ---------- tidying ----------

const near = (list: readonly number[], n: number) => list.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
const whole = (n: number | null, min: number, max: number) => (n == null || !Number.isFinite(n) ? null : Math.min(max, Math.max(min, Math.round(n))));

/** One ask per kind, only values the tools accept. Whatever AI answered goes through this. */
export function tidyIntent(i: Intent): Intent {
  const by = new Map<StepKind, Ask>();
  for (const a of i.asks) {
    if (!STEP_KINDS.includes(a.kind)) continue;
    const had = by.get(a.kind), unit: Unit | null = a.unit ?? had?.unit ?? null;
    by.set(a.kind, {
      kind: a.kind, words: tidyWords([...(had?.words ?? []), ...a.words]),
      size: a.size == null || !Number.isFinite(a.size) ? had?.size ?? null : Math.max(had?.size ?? 0, near(SIZES, a.size)),
      unit, spacing: a.spacing == null || !Number.isFinite(a.spacing) ? had?.spacing ?? null : near(SPACINGS[unit ?? "km"], a.spacing),
      weeks: whole(a.weeks, 1, 4) ?? had?.weeks ?? null, months: whole(a.months, 1, 12) ?? had?.months ?? null, count: whole(a.count, 1, 30) ?? had?.count ?? null,
      every: a.every ?? had?.every ?? (a.kind === "schedule" ? "weekly" : null), weekday: whole(a.weekday, 1, 7) ?? had?.weekday ?? null,
      url: (a.url || had?.url || "").slice(0, 2000), text: (a.text || had?.text || "").slice(0, 5000), stars: whole(a.stars, 1, 5) ?? had?.stars ?? null,
      draft: (a.draft || had?.draft || "").slice(0, 6000), how: (a.how || had?.how || "").slice(0, 500),
    });
  }
  return {
    business: i.business.replace(/\s+/g, " ").trim().slice(0, MAPS.test(i.business) ? 2000 : 120), near: i.near.replace(/\s+/g, " ").trim().slice(0, 80),
    asks: STEP_KINDS.flatMap((k) => by.get(k) ?? []), questions: TOPICS.filter((x) => i.questions.includes(x)),
    pages: [...new Set(i.pages)].filter((x) => PAGE_KEYS.includes(x)).slice(0, 3),
    cannot: i.cannot.map((x) => x.replace(/\s+/g, " ").trim().slice(0, 100)).filter(Boolean).slice(0, 5),
    say: i.say.trim().slice(0, 1800), guides: [...new Set(i.guides ?? [])].slice(0, 3),
    next: [...new Set((i.next ?? []).map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x.length > 2 && x.length <= 70))].slice(0, 3),
  };
}

const DID = "(?:started|scheduled|posted|published|sent|created|deleted|removed|finished|completed|launched|saved|changed|updated|connected|cancell?ed|refunded|bought|added|ran|run|set up|made|stopped|begun|done)";
const I_DID = new RegExp(`\\bi(?:'ve| have| just| already| went ahead and)(?: (?:now|just|already|successfully))* ${DID}\\b|\\bi (?:started|scheduled|posted|published|sent|deleted|launched|connected|bought)\\b|\\bi'?m (?:now )?(?:running|starting|posting|sending|publishing|deleting)\\b`, "i");
const IT_IS = new RegExp(`\\b(?:is|are|has been|have been) (?:now |already |successfully )*(?:running|${DID})\\b`, "i");
/**
 * What AI said, made safe to show. AI only writes words: it does not know whether something ran, so a sentence that claims it is not shown.
 * `plans`: the message asked for work, which has not started yet. `worked`: the conversation has work that did run, which may be talked about.
 * Web addresses are taken out unless they stand in `known`; the links to guides and pages are added by the server.
 */
export function cleanSay(say: string, o: { plans: boolean; worked: boolean; known: string }): string {
  const s = say.replace(/’/g, "'").replace(/\[([^\]]+)\]\((?:[^)\s]+)\)/g, "$1").replace(LINK, (x) => (o.known.includes(trimEnd(x)) ? x : "")).replace(/^#+\s*/gm, "").replace(/`/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (o.plans ? I_DID.test(s) || IT_IS.test(s) : !o.worked && I_DID.test(s)) return "";
  return s;
}

/** A deep audit scans the map too, so asked for together they are one step. */
export function joinScan(i: Intent, hasDeep: boolean): { intent: Intent; joined: boolean } {
  const scan = i.asks.find((a) => a.kind === "scan"), deep = i.asks.find((a) => a.kind === "deep");
  // its grid has at most 9 points on a side: a larger scan stays on its own
  if (!hasDeep || !scan || !deep || (scan.size ?? 0) > 9) return { intent: i, joined: false };
  const one: Ask = { ...deep, words: tidyWords([...deep.words, ...scan.words]), size: scan.size ?? deep.size, spacing: scan.spacing ?? deep.spacing, unit: scan.unit ?? deep.unit };
  return { intent: { ...i, asks: i.asks.filter((a) => a.kind !== "scan").map((a) => (a.kind === "deep" ? one : a)) }, joined: true };
}

// ---------- websites ----------

const SOCIAL = /(^|\.)(facebook|instagram|linkedin|x|twitter|tiktok|youtube|yelp|google|goo|linktr|wa|whatsapp)\.[a-z.]+$/i;
/** The host of a website the crawler can read, or why not. */
export function siteHost(website: string): { host: string } | { error: string } {
  if (!website.trim()) return { error: "No website is known for this business." };
  try {
    const host = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).hostname.toLowerCase();
    return SOCIAL.test(host) ? { error: `Its website is a page on ${host.replace(/^www\./, "")}, which is not a website of its own to check.` } : { host };
  } catch { return { error: "The website saved for this business is not a real address." }; }
}

// ---------- sums ----------

/** The most a scan can cost: points on water or in a park are left out later. */
export const searches = (size: number, words: number) => dotsIn("square", size) * words;
export const runs = (s: Step) => !s.off && !s.locked;
export function totals(steps: Step[]): Cost[] {
  const sum = new Map<CostUnit, number>();
  for (const s of steps.filter(runs)) for (const c of s.cost) sum.set(c.unit, (sum.get(c.unit) ?? 0) + c.n);
  return [...sum].map(([unit, n]) => ({ unit, n }));
}
const UNIT: Record<CostUnit, [string, string]> = { grid: ["grid credit", "grid credits"], audit: ["audit credit", "audit credits"] };
export const costText = (c: Cost) => `${c.n.toLocaleString("en")} ${UNIT[c.unit][c.n === 1 ? 0 : 1]}`;
/** What the chosen steps need beyond the credits that are left, in words; "" when it is covered. */
export function shortOf(p: Pick<Plan, "steps" | "left">): string {
  return totals(p.steps).filter((c) => p.left[c.unit] !== null && c.n > p.left[c.unit]!)
    .map((c) => `This needs ${costText(c)} and ${p.left[c.unit]!.toLocaleString("en")} ${p.left[c.unit] === 1 ? "is" : "are"} left.`).join(" ");
}
export const canStart = (p: Plan) => p.needs.every((n) => n.optional) && p.steps.some(runs) && !shortOf(p);
/** Is the new plan dearer, or does a step the user chose not run any more? Then they must see it first. */
export function changedFor(old: Plan, now: Plan): string {
  for (const s of old.steps.filter(runs)) {
    const n = now.steps.find((x) => x.kind === s.kind);
    if (!n || n.locked) return `"${s.title}" can no longer run. ${n?.locked ?? ""}`.trim();
  }
  const before = totals(old.steps);
  for (const c of totals(now.steps)) if (c.n > (before.find((x) => x.unit === c.unit)?.n ?? 0)) return `The cost went up to ${costText(c)}.`;
  return "";
}

/** What a job gives when it is done, shown with the plan. */
export const GIVES: Record<StepKind, string> = {
  scan: "the average rank and the share in the top 3 for each search, with a map report", schedule: "a new map report each time, so you can see the rank change", deep: "a report with what to fix first",
  crawl: "a health score and the problems to fix", replies: "reply drafts in Reviews, to approve", posts: "post drafts in the Posts calendar, to approve", links: "a campaign draft to change and submit",
  reply: "a reply to copy", reviewlink: "a link to copy and send", suspension: "the risk, and what to do about each finding", tags: "3 titles and descriptions to copy", email: "a subject and a text to copy",
};

/** How a run ended, from its steps. */
export function endOf(steps: Step[]): RunState {
  const mine = steps.filter(runs), done = mine.filter((s) => s.state === "done").length;
  if (mine.some((s) => s.state === "waiting" || s.state === "working")) return "running";
  if (done === mine.length) return "done";
  if (mine.some((s) => s.state === "skipped")) return "stopped";
  return done ? "partly" : "failed";
}
