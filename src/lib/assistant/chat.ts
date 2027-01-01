// The rules of a conversation: what a message means after the ones before it, and what to offer next. No database and no AI here.
import { newAsk, readPlainly, runs, starsIn, tidyWords, urlIn, reviewIn, wordsIn } from "./rules";
import type { Ask, Choice, Intent, Run, Step, StepKind } from "./types";

/** `new`: on its own. `change`: about the last plan; `asks` is then the whole list after the change. `answer`: what the last plan was waiting for. */
export type Reading = { follows: "new" | "change" | "answer" | "confirm" | "cancel"; intent: Intent; /** how a text that was written should change */ rework: string; /** something the user should know about the reading */ note?: string };
/** What to do with the last plan before any reading. */
export type Act = "start" | "stop" | "retry" | "cancel";

const GRID: StepKind[] = ["scan", "schedule", "deep"];
/** These give a text in the chat, which can be written again in another way. */
export const WRITTEN: StepKind[] = ["reply", "email", "tags"];

/** The last turn with a plan that is still of use. */
export const lastPlan = (turns: Run[]): Run | null => turns.findLast((r) => r.status !== "replaced" && (r.plan.steps.length > 0 || r.plan.needs.length > 0)) ?? null;
/** The business the conversation is about. */
export const lastBusiness = (turns: Run[]): Choice | null => turns.findLast((r) => r.plan.business)?.plan.business ?? null;
export const lastText = (turns: Run[], kind: StepKind): string => turns.flatMap((r) => r.plan.steps).findLast((s) => s.kind === kind && !!s.text)?.text ?? "";

const plain = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/[.!,\s]+$/g, "").replace(/\s+/g, " ").trim();
const GO = /^(?:(?:yes|yep|yeah|ok|okay|sure|haan|ha|ji|theek hai|please|great|perfect|looks good|good|fine)[, ]*)*(?:(?:please )?(?:start|run|begin|launch|do|go ahead|go|proceed|confirm|kar do|karo|shuru karo|chalu karo)(?: (?:it|this|that|the plan|all|now|them|with it))*(?: please)?)?$/;
const STOP = /^(?:please )?(?:stop|cancel|abort|halt|ruko|band karo)(?: (?:it|this|that|everything|all|now|the (?:run|scan|plan|work)))*(?: please)?$/;
const RETRY = /^(?:please )?(?:try (?:it |this |that )?again|retry(?: it)?|again|continue|carry on|do the rest|finish it|try the failed steps again)(?: please)?$/;
const NO = /^(?:no|nope|nahi|no thanks|no thank you|never ?mind|leave it|forget it|don't|not now)$/;

const UNSURE = /\b(?:no|not|don'?t|but|wait|stop|later|except|only|instead|without|if|how|what|which|when|why|change|before)\b|\?|\d/i, SURE = /\b(?:yes|yep|yeah|yup|sure|ok(?:ay)?|go|start|run|do it|please do|confirm(?:ed)?|approved?|proceed|launch|begin|haan|karo|shuru)\b/i;
/** AI took a message for a yes. That alone never spends credits: then a word for yes must really be in it, and nothing that holds it back. */
export const meansYes = (text: string, last: Run): boolean => text.length <= 120 && !UNSURE.test(text) && (SURE.test(text) || last.plan.steps.filter(runs).every((s) => !s.cost.length));

/** Short words about the last plan. Read by fixed rules only, never by AI, because "start" can spend credits. */
export function actOf(text: string, last: Run | null): Act | null {
  const s = plain(text);
  if (!last || !s) return null;
  if (last.status === "planned") return GO.test(s) ? "start" : NO.test(s) || STOP.test(s) ? "cancel" : null;
  if (last.status === "running") return STOP.test(s) ? "stop" : null;
  return ["partly", "failed", "stopped"].includes(last.status) && RETRY.test(s) ? "retry" : null;
}

const ORDER = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
/** One of the businesses that were shown: by its number, or by words only one of them has. */
export function pickOf(text: string, choices: Choice[]): Choice | null {
  const s = plain(text), n = s.match(/^(?:(?:number|no\.?|option|#) ?)?(\d{1,2})$/), nth = ORDER.findIndex((w) => new RegExp(`^(?:the )?${w}(?: one)?$`).test(s));
  if (n || nth >= 0) return choices[n ? Number(n[1]) - 1 : nth] ?? null;
  if (/^(?:the )?last(?: one)?$/.test(s)) return choices.at(-1) ?? null;
  const words = s.replace(/^(?:the )?one (?:in|on|at|near) |^the /, "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
  if (!words.length || words.length > 12) return null;
  const hit = choices.filter((c) => { const all = `${c.name} ${c.hint}`.toLowerCase(); return words.every((w) => all.includes(w)); });
  return hit.length === 1 ? hit[0] : null;
}

export type Filled = { find?: string; words?: string[]; url?: string; review?: string };
/** The message as the answer to what the plan was waiting for. `sure`: only when it can hardly be anything else. */
export function answerOf(text: string, last: Run | null, sure: boolean): Filled | null {
  if (last?.status !== "planned") return null;
  const need = last.plan.needs.find((n) => !n.optional) ?? last.plan.needs[0], s = text.trim();
  if (!need) return null;
  const read = readPlainly(s), other = read.asks.length > 0 || read.questions.length > 0 || read.pages.length > 0;
  const talk = /\?\s*$|^(?:i|we|what|which|how|why|who|when|can|could|do|does|is|are|not|don'?t|no|hi|hello|hey|thanks?|help|please|use|make|change|also|add|same|it)\b/i.test(s);
  switch (need.field) {
    case "url": { const url = urlIn(s); return url && (!sure || s.length < url.length + 15) ? { url } : null; }
    case "review": return other && !reviewIn(s) ? null : sure && (talk || s.length < 12) ? null : { review: reviewIn(s) || s };
    case "words": { const words = wordsIn(s); return words.length ? { words } : sure && (other || talk || s.length > 200) ? null : { words: tidyWords(s.split(/,|\n|\band\b/)) }; }
    case "business": return (sure && (other || talk || s.length > 160)) || s.length > 2000 ? null : { find: read.business ? `${read.business} ${read.near}`.trim() : s.replace(/^(?:it'?s |for |the business is )/i, "") };
  }
}

/** The jobs of a plan, with the searches that were filled in for it. */
export const jobsOf = (r: Run): Ask[] => r.plan.intent.asks.map((a) => { const s = r.plan.steps.find((x) => x.kind === a.kind); return newAsk(a.kind, { ...a, ...(s && { words: s.ask.words ?? a.words }) }); });

const EVERY = { "every day": "daily", daily: "daily", "every week": "weekly", weekly: "weekly", "every 2 weeks": "biweekly", "every two weeks": "biweekly", "every month": "monthly", monthly: "monthly" } as const;
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const LEAD = "(?:please )?(?:(?:use|make it|make that|try|do|do it|just|only|for|with|change it to|change the grid to|change to)\\s+)?(?:an? |for )?", TAIL = "(?: instead)?(?: please)?";
const SAME = { grid: new RegExp(`^${LEAD}(\\d{1,2})\\s*(?:x|×|by)\\s*\\d{1,2}(?: grid| points)?${TAIL}$`), months: new RegExp(`^${LEAD}(\\d{1,2}) months?${TAIL}$`), weeks: new RegExp(`^${LEAD}(\\d{1,2}) weeks?${TAIL}$`), posts: new RegExp(`^${LEAD}(\\d{1,2}) posts?${TAIL}$`) };
const AGAIN = /^(?:please )?(?:repeat|do|scan|run) (?:it|this|that|the scan|the map) (every (?:day|week|2 weeks|two weeks|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|daily|weekly|monthly)$/;
const REWORK = /^(?:please )?(?:(?:make|write|rewrite|put|translate|say) (?:it|this|that)\b.{0,160}|(?:a bit |much )?(?:shorter|longer|friendlier|simpler|more (?:formal|friendly|polite|detail))(?: please)?|(?:give me )?another (?:one|version))$/;

/** A short change of the last plan that needs no AI, such as "9 x 9" or "make it shorter". */
export function changeOf(text: string, last: Run | null, turns: Run[]): Reading | null {
  if (!last) return null;
  const s = plain(text), jobs = jobsOf(last), open = last.status === "planned", is = (...k: StepKind[]) => jobs.some((a) => k.includes(a.kind));
  // of a plan that already ran, only the job that is meant is done again
  const put = (kinds: StepKind[], more: Partial<Ask>): Reading => ({ follows: "change", rework: "", intent: { ...NOTHING, asks: (open ? jobs : jobs.filter((a) => kinds.includes(a.kind))).map((a) => (kinds.includes(a.kind) ? { ...a, ...more } : a)) } });
  let m = s.match(SAME.grid);
  if (m && is(...GRID)) return put(GRID, { size: Number(m[1]) });
  if ((m = s.match(SAME.months)) && is("links")) return put(["links"], { months: Number(m[1]) });
  if ((m = s.match(SAME.posts)) && is("posts")) return put(["posts"], { count: Number(m[1]) });
  if ((m = s.match(SAME.weeks)) && is("posts")) return put(["posts"], { weeks: Number(m[1]), count: null });
  if ((m = s.match(AGAIN)) && is("scan", "schedule")) {
    const day = DAYS.findIndex((d) => m![1].endsWith(d)) + 1, every = day ? "weekly" as const : EVERY[m[1] as keyof typeof EVERY];
    const from = jobs.find((a) => a.kind === "scan" || a.kind === "schedule")!, schedule: Ask = { ...from, kind: "schedule", every, weekday: day || null };
    return { follows: "change", rework: "", intent: { ...NOTHING, asks: [schedule, ...(open ? jobs.filter((a) => a.kind !== "scan" && a.kind !== "schedule") : [])] } };
  }
  const wrote = turns.findLast((r) => r.plan.steps.length > 0)?.plan.steps.findLast((x) => WRITTEN.includes(x.kind) && !!x.text);
  if (wrote && !open && REWORK.test(s)) return { follows: "change", rework: text.trim().slice(0, 500), intent: { ...NOTHING, asks: [newAsk(wrote.kind)] } };
  return null;
}
const NOTHING: Intent = { business: "", near: "", asks: [], questions: [], pages: [], cannot: [], say: "" };

/** What a message names replaces what the plan had; the rest stays. */
const over = (was: Ask, now: Ask): Ask => ({ ...was, ...Object.fromEntries(Object.entries(now).filter(([, v]) => (Array.isArray(v) ? v.length : v !== null && v !== ""))), kind: was.kind });
/** "use root canal jaipur": searches in a change, without quotes. */
export function searchesIn(text: string): string[] {
  const given = wordsIn(text);
  if (given.length) return given;
  const m = [...text.matchAll(/\b(?:use|using|search(?:es)?(?: for)?|measure|keywords?|rank(?:ing|s)? for)\s+(?:also\s+)?([a-z][^.,;:\n]{2,90}?)(?=\s+(?:instead|too|as well|also|please)\b|[.,;:\n]|$)/gi)].map((x) => x[1]).find((x) => !/\b(grids?|maps?|scans?|points?|km|miles?|weeks?|months?|it|them|links?|posts?|business|smaller|larger|bigger|this|that)\b|\d\s*(?:x|by)\s*\d/i.test(x));
  return m ? tidyWords(m.split(/\s+and\s+/i)) : [];
}

const SMALL = new Set("a an and are as at be but can do for from give go good grid great hmm i in instead is it just let lets like make maybe me more much my near no not now of ok okay on only or please points sure than thanks that the then this to too try use want what why with would yes you your".split(" "));
/** What a change of a scan says besides the grid: "dentist pratap nagar, and make it 3 by 3". `sure`: it is about the same things as the searches or the business, so it is a search. */
export function otherWords(text: string, last: Run, grid: Ask): { words: string[]; sure: boolean } {
  const parts = text.split(/[,;\n]|\.\s|\b(?:and|but|then)\b/i).map((x) => x.replace(/\b\d+(?:\.\d+)?\s*(?:(?:x|×|by)\s*\d+|(?:kms?|miles?|mi)\b)/gi, "|").trim()).filter((x) => !/\||\b(grids?|points?|scans?|maps?|credits?|posts?|links?|size|smaller|larger|bigger|every|weekly|monthly|daily)\b/i.test(x))
    .map((x) => x.replace(/^(?:for|with|use|search(?:es)?(?: for)?|please|ok|okay|yes)\s+/i, "").replace(/\s+(?:please|instead)$/i, "").replace(/[.!?]+$/, "").trim()).filter((x) => x && x.split(/\s+/).length <= 7);
  const content = (x: string) => plain(x).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !SMALL.has(w)), found = parts.filter((x) => content(x).length);
  const about = content([...grid.words, last.plan.business?.name, last.plan.business?.hint].join(" ")), fits = (x: string) => content(x).some((w) => about.some((a) => a === w || (w.length > 4 && a.slice(0, 4) === w.slice(0, 4))));
  return { words: tidyWords(found), sure: found.length > 0 && found.every(fits) && !/\?\s*$/.test(text) };
}

/** Without AI: words that tie a message to the plan before it. */
export function followsPlainly(text: string, last: Run | null, name = ""): Reading {
  const intent = readPlainly(text, name), s = plain(text), jobs = last ? jobsOf(last) : [];
  if (last?.status === "planned") {
    // "search for dentist pune" in a change names a search, not a business
    if (intent.business && jobs.some((a) => GRID.includes(a.kind)) && searchesIn(text).some((x) => plain(x).includes(plain(intent.business)))) intent.business = intent.near = "";
    const off = s.match(/^(?:please )?(?:without|remove|drop|skip|leave out|no)\b(.*)$/);
    if (off) {
      const gone = readPlainly(off[1]).asks.map((a) => a.kind), rest = jobs.filter((a) => !gone.includes(a.kind));
      if (gone.length && rest.length < jobs.length && rest.length) return { follows: "change", rework: "", intent: { ...NOTHING, asks: rest } };
    }
    const grid = jobs.find((a) => GRID.includes(a.kind)), named = grid ? searchesIn(text) : [], rest = grid && !named.length && !intent.business ? otherWords(text, last, grid) : { words: [], sure: false };
    // on its own, such a phrase counts only when nothing else was understood
    const words = named.length ? named : rest.sure && (intent.asks.length || !intent.pages.length) ? rest.words : [], missed = rest.words.length > 0 && !words.length;
    // a size on its own belongs to the scan, schedule or audit that is there
    const asks = intent.asks.map((a) => (a.kind === "scan" && grid && grid.kind !== "scan" && !/\bscans?\b/.test(s) ? { ...a, kind: grid.kind } : a));
    const same = asks.some((a) => jobs.some((b) => b.kind === a.kind)), more = /\b(?:also|too|as well|plus|add)\b|^and\b/.test(s);
    if (!intent.business && !intent.questions.length && (asks.length ? same || more : words.length)) {
      const list = jobs.map((a) => { const now = asks.find((b) => b.kind === a.kind), next = now ? over(a, now) : a; return words.length && GRID.includes(a.kind) ? { ...next, words: more && !now ? tidyWords([...a.words, ...words]) : words } : next; });
      return { follows: "change", rework: "", intent: { ...intent, asks: [...list, ...asks.filter((a) => !jobs.some((b) => b.kind === a.kind))] }, ...(missed && { note: `I kept the searches as they were. To change them, write for example: search for "${rest.words[0]}".` }) };
    }
  }
  const same = text.match(/^\s*(?:(?:do|and|now|please|run)\s+)*(?:the )?same\b.*?\bfor\s+(.{2,120})$|^\s*(?:(?:and|now|then|same|do it|do this|make it|what about|how about)\s+)*for\s+(?!\d)(.{2,120}?)(?:\s+(?:instead|too|as well))?\s*[.!?]?$/i);
  if (last && same && jobs.length) { const to = readPlainly(`scan for ${same[1] ?? same[2]}`); return { follows: "change", rework: "", intent: { ...NOTHING, asks: jobs, business: to.business || (same[1] ?? same[2]), near: to.near } }; }
  return { follows: "new", rework: "", intent };
}

/** The intent of a message together with what was said before. Addresses, reviews and texts stay as they were typed, whatever AI answered. */
export function joined(r: Reading, last: Run | null, turns: Run[], text: string): Intent {
  if (r.follows === "new" || !last) return r.intent;
  const jobs = jobsOf(last), asks = r.intent.asks.length ? r.intent.asks : r.rework ? [] : last.status === "planned" ? jobs : [];
  const list = asks.length || !r.rework ? asks : WRITTEN.filter((k) => lastText(turns, k)).slice(0, 1).map((k) => newAsk(k));
  // searches nobody typed belong to the old business
  const own = (a: Ask) => (r.intent.business && a.words.length && !last.plan.intent.asks.find((j) => j.kind === a.kind)?.words.length && a.words.join() === jobs.find((j) => j.kind === a.kind)?.words.join() ? { ...a, words: [] } : a);
  return {
    ...r.intent,
    asks: list.map(own).map((a) => {
      const was = jobs.find((j) => j.kind === a.kind) ?? turns.flatMap((x) => x.plan.intent.asks).findLast((j) => j.kind === a.kind), draft = r.rework && WRITTEN.includes(a.kind) ? lastText(turns, a.kind) : "";
      if (!was) return a;
      const kept = { ...a, url: urlIn(text) || was.url || "", stars: starsIn(text) ?? was.stars ?? null, text: (a.kind === "reply" && !r.rework && reviewIn(text)) || was.text || "", how: draft ? r.rework : "", draft };
      if (a.kind === "email" && !draft) return { ...kept, text: `${was.text}\n${text}`.trim().slice(0, 3000) };
      return a.kind === "reply" || a.kind === "crawl" || a.kind === "tags" || a.kind === "email" ? kept : a;
    }),
  };
}

// ---------- what to offer next ----------

/** Examples on an empty chat. The fixed rules read all of them, so a press costs no AI request. */
export const EXAMPLES: [StepKind | "any", string][] = [
  ["scan", "Run a map scan"], ["links", "Draft a link campaign for 3 months"], ["posts", "Write posts for the next 2 weeks"], ["suspension", "Check the suspension risk"], ["crawl", "Crawl the website"],
  ["reviewlink", "Make a review link"], ["deep", "Run a deep audit"], ["any", "What should I do next?"],
];
const AFTER: Partial<Record<StepKind, [StepKind, string][]>> = {
  scan: [["schedule", "Repeat it every month"], ["posts", "Write posts for the next 2 weeks"], ["links", "Draft a link campaign for 3 months"]],
  schedule: [["scan", "Run a map scan"], ["posts", "Write posts for the next 2 weeks"]],
  deep: [["posts", "Write posts for the next 2 weeks"], ["links", "Draft a link campaign for 3 months"], ["suspension", "Check the suspension risk"]],
  crawl: [["scan", "Run a map scan"], ["links", "Draft a link campaign for 3 months"]],
  suspension: [["scan", "Run a map scan"], ["reviewlink", "Make a review link"]],
  reviewlink: [["scan", "Run a map scan"], ["posts", "Write posts for the next 2 weeks"]],
  replies: [["reviewlink", "Make a review link"], ["posts", "Write posts for the next 2 weeks"]],
  posts: [["scan", "Run a map scan"], ["reviewlink", "Make a review link"]],
  links: [["scan", "Run a map scan"], ["suspension", "Check the suspension risk"]],
  reply: [["reply", "Make it shorter"], ["reply", "Make it friendlier"]], email: [["email", "Make it shorter"], ["email", "Make it more formal"]], tags: [["tags", "Give me another version"]],
};
const OFFERED = new Set([...EXAMPLES, ...Object.values(AFTER).flat()].map(([, x]) => x.toLowerCase()));
/** One of the app's own suggestions, also with a saved business behind it. */
export const isOffered = (text: string, name = "") => OFFERED.has((name ? text.split(` for ${name}`).join("") : text).trim().toLowerCase()) || (!!name && text === `Draft replies to the unanswered reviews of ${name}`);
/** Messages that fit what just happened; at most three. Only for tools the user has. */
export function nextFor(run: Run | null, kinds: StepKind[]): string[] {
  const may = (list: [StepKind | "any", string][]) => [...new Set(list.filter(([k]) => k === "any" || kinds.includes(k)).map(([, x]) => x))];
  if (!run) return may(EXAMPLES);
  const { steps, needs } = run.plan, on = steps.filter(runs), has = (k: StepKind) => on.some((s) => s.kind === k);
  if (run.status === "planned") {
    if (needs.some((n) => !n.optional) || !on.length) return [];
    const out: string[] = [], grid = on.find((s) => GRID.includes(s.kind));
    if (grid) out.push((grid.ask.size ?? (grid.kind === "deep" ? 5 : 7)) === 9 ? "Use a 5 × 5 grid" : "Use a 9 × 9 grid");
    if (has("scan") && kinds.includes("schedule")) out.push("Repeat it every week");
    const links = on.find((s) => s.kind === "links"), posts = on.find((s) => s.kind === "posts");
    if (links) out.push(links.ask.months === 6 ? "Make it 3 months" : "Make it 6 months");
    if (posts && posts.total > 3) out.push("Only 3 posts");
    return out.slice(0, 3);
  }
  if (run.status === "done") return may(on.flatMap((s) => AFTER[s.kind] ?? []).filter(([k]) => WRITTEN.includes(k) || !has(k))).slice(0, 3);
  return run.status !== "answered" ? [] : run.plan.intent.next?.length ? run.plan.intent.next : may(EXAMPLES).slice(0, 3);
}

// ---------- what AI is told about the conversation ----------

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const stepLine = (s: Step) => `${s.title}: ${s.locked || (s.state === "done" ? s.result : s.state === "failed" ? s.error : s.detail)}`;
/** One turn in a few words. */
export const told = (r: Run, texts: number): string => short([r.plan.intent.say, ...r.plan.answers.slice(r.plan.intent.say ? 1 : 0).map((a) => a.text), ...r.plan.needs.map((n) => n.text), ...r.plan.steps.map((s) => stepLine(s) + (texts && s.text ? `\n${short(s.text, texts)}` : ""))].filter(Boolean).join("\n"), 900 + texts);

export function contextOf(turns: Run[], last: Run | null) {
  if (!turns.length) return {};
  const seen = turns.filter((r) => r.status !== "replaced").slice(-8);
  return {
    earlier: seen.map((r, i) => ({ person: short(r.text, 500), tool: told(r, i === seen.length - 1 ? 1200 : 0) })),
    current: last && {
      state: last.status, business: last.plan.business?.name ?? "", waiting_for: last.plan.needs.filter((n) => !n.optional).slice(0, 1).map((n) => n.field),
      asks: jobsOf(last).map(({ kind, words, size, spacing, unit, weeks, months, count, every, weekday }) => ({ kind, words, size, spacing, unit, weeks, months, count, every, weekday })),
    },
  };
}
