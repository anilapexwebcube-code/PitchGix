import "server-only";
// The assistant's requests: made into a plan, changed, started, carried out step by step and kept as History.
// Messages with the same chat ID are one conversation, and a new message is read together with the ones before it.
// A request belongs to one user, and nobody else sees it, an admin neither. The browser only ever sends its id: the plan stays here.
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { AiBusyError } from "@/lib/ai";
import type { CurrentUser } from "@/lib/auth";
import { NoCreditsError } from "@/lib/gmb/grid/run";
import { FetchError } from "@/lib/gmb/safe-fetch";
import { consumeRateLimit } from "@/lib/rate-limit";
import { toolOf } from "@/lib/tools";
import { actOf, answerOf, changeOf, joined, lastBusiness, lastPlan, meansYes, pickOf } from "./chat";
import { businessesIn, makePlan, type Pick } from "./plan";
import { follow, halt } from "./follow";
import { readRequest } from "./read";
import { canStart, changedFor, endOf, newAsk, runs, shortOf, siteHost, starsIn, tidyWords, wholeIntent } from "./rules";
import { doStep, type Did } from "./steps";
import { smallTalk, talkOf, withName } from "./talk";
import { AT_ONCE, KINDS, PLAN_MINUTES, type Chat, type Choice, type Plan, type Run, type RunState, type Step, type StepKind } from "./types";

const A = t.assistantRuns;
type Row = typeof A.$inferSelect;
/** Something to tell the user, in plain words. */
export class AssistantError extends Error {}

const view = (r: Row): Run => ({ id: r.id, chatId: r.chatId, text: r.text, status: r.status, plan: { ...r.plan, intent: wholeIntent(r.plan.intent) }, at: r.createdAt.toISOString(), busy: !!r.busyUntil && r.busyUntil > new Date() });
const mine = (u: CurrentUser, id: string) => and(eq(A.id, id), eq(A.ownerId, u.id));
async function load(u: CurrentUser, id: string): Promise<Row> {
  const [r] = await db.select().from(A).where(mine(u, id));
  if (!r) throw new AssistantError("This request was removed. Ask again.");
  return r;
}
export const getRun = async (u: CurrentUser, id: string) => view(await load(u, id));

/** Words for the user from any error; what comes from the database or the code is logged instead. */
export function plainError(e: unknown, fallback: string): string {
  if (e instanceof AssistantError || e instanceof NoCreditsError || e instanceof FetchError) return e.message;
  if (e instanceof z.ZodError) return e.issues[0]?.message || fallback;
  const m = e instanceof Error ? e.message : "";
  if (m && m.length < 400 && !(e instanceof TypeError) && !/sql|relation|column|constraint|violates|ECONN|duplicate key|failed query/i.test(m)) return m;
  console.error("[assistant]", e);
  return fallback;
}

// ---------- the plan ----------

/** Free and quick work with nothing left to ask starts by itself. */
const atOnce = (p: Plan) => !p.needs.length && canStart(p) && p.steps.filter(runs).every((s) => AT_ONCE.includes(s.kind) && !s.cost.length);
const stateOf = (p: Plan): RunState => (p.needs.length || p.steps.some((s) => !s.locked) ? (atOnce(p) ? "running" : "planned") : "answered");
const STARTED = "This plan was already started. Write what you want to change.";

/** `runs`: the messages that are new or changed. `go`: the one to work on now, or "". */
export type Said = { runs: Run[]; go: string; changed: string };
export type Message = { text: string; /** "" starts a conversation */ chatId: string; /** the business of the page the user is on */ businessId: string; /** steps switched off in the open plan */ off?: StepKind[] };

const turnsOf = (u: CurrentUser, chatId: string): Promise<Row[]> => db.select().from(A).where(and(eq(A.ownerId, u.id), eq(A.chatId, chatId))).orderBy(desc(A.createdAt)).limit(TURNS).then((rows) => rows.reverse());
/** An answer in words, without a plan. */
const words = (u: CurrentUser, say: string, next: string[] = []): Plan => ({ intent: wholeIntent({ say, next }), business: null, answers: [{ text: withName(say, u.name), href: "", link: "" }], notes: [], needs: [], steps: [], left: { grid: null, audit: null } });
/** After a question in between, the plan that was being made is not forgotten. Said once, right after it. */
function backTo(plan: Plan, open: Run | null, turns: Run[]): Plan {
  if (!open || turns.at(-1)?.id !== open.id || plan.steps.length || plan.needs.length) return plan;
  const need = open.plan.needs.find((n) => !n.optional);
  return { ...plan, answers: [...plan.answers, { text: need ? `And for what we were doing: ${need.text}` : "Your plan above is still waiting. Say yes when you want me to start it.", href: "", link: "" }] };
}

/** Reads a message in its conversation and answers it: with words, a plan, a changed plan, or by starting or stopping the one that is there. */
export async function ask(u: CurrentUser, m: Message): Promise<Said> {
  if (!(await consumeRateLimit(`assistant-plan:${u.id}`, { max: 60, windowMin: 60, lockMin: 15 }))) throw new AssistantError("You have asked 60 things in an hour. Take a short break, then carry on.");
  const { text } = m, turns = (m.chatId ? await turnsOf(u, m.chatId) : []).map(view), chatId = turns.length ? m.chatId : randomUUID(), last = lastPlan(turns), off = m.off ?? (last ? offIn(last.plan) : []);
  /** Adds the message with its plan. `old`: the plan it changes, which then can't be started any more. */
  async function add(plan: Plan, old: Run | null, status = stateOf(plan)): Promise<Said> {
    return db.transaction(async (tx) => {
      const was = old && (await tx.update(A).set({ status: "replaced" }).where(and(mine(u, old.id), eq(A.status, "planned"))).returning())[0];
      const [r] = await tx.insert(A).values({ ownerId: u.id, chatId, text, status, plan }).returning();
      return { runs: [...(was ? [view(was)] : []), view(r)], go: status === "running" ? r.id : "", changed: "" };
    });
  }

  const act = actOf(text, last), open = last?.status === "planned" ? last : null, asking = !!open?.plan.needs.some((n) => !n.optional);
  const drop = () => add(words(u, "Okay, I left it. Nothing was started."), last);
  async function begin(r: Run): Promise<Said> {
    const said = await add({ ...r.plan, notes: [], answers: [], intent: { ...r.plan.intent, say: "" } }, r, "planned"), { run, changed } = await start(u, said.runs.at(-1)!.id, off);
    return { runs: [...said.runs.slice(0, -1), run], go: run.status === "running" ? run.id : "", changed };
  }
  async function halted(r: Run): Promise<Said> { const run = await stop(u, r.id), said = await add(words(u, "Stopped. What was already written is kept."), null); return { ...said, runs: [run, ...said.runs] }; }
  if (last && act === "cancel") return drop();
  if (open && act === "start" && !asking) return begin(open);
  if (last && act === "stop") return halted(last);
  if (last && act === "retry") { const run = await retry(u, last.id), said = await add(words(u, "I am trying the rest again."), null); return { ...said, runs: [run, ...said.runs], go: run.id }; }
  const talk = smallTalk(text, u, turns);
  if (talk) return add(backTo(words(u, talk), open, turns), null);

  // what the plan was waiting for
  const list = open?.plan.needs.find((n) => n.field === "business"), one = list?.field === "business" ? pickOf(text, list.choices) : null;
  const redo = async (c: Change) => { const plan = await remade(u, open!, { ...c, off }); return add({ ...plan, steps: plan.steps.map((s) => ({ ...s, off: off.includes(s.kind) })) }, open); };
  if (one) return redo(one.id ? { businessId: one.id } : { place: one.place!.placeId || one.place!.cid });
  const sure = act ? null : answerOf(text, last, true);
  if (sure) return redo(sure);

  const [named] = await businessesIn(u.id, text), read = changeOf(text, last, turns) ?? await readRequest(text, named?.name ?? "", u, turns, last);
  // AI took it for a yes or a no to the plan
  if (read.follows === "confirm" && open && !asking) return meansYes(text, open) ? begin(open) : add(words(u, "Just to be sure: shall I start it? Say yes, or press Start.", ["Yes, start it"]), null);
  if (read.follows === "cancel" && last?.status === "running") return halted(last);
  if (read.follows === "cancel" && open) return drop();
  if (read.follows === "answer") { const filled = answerOf(text, last, false); if (filled) return redo(filled); }
  const intent = joined(read, last, turns, text), follows = read.follows !== "new" && !!last;
  // a business that is named now, else the one of the plan, else the one of the conversation, else the one of the page
  const before = (follows ? last!.plan.business : null) ?? lastBusiness(turns), pick: Pick = named || intent.business ? { id: m.businessId } : before ? settled(before) : { id: m.businessId };
  const made = await makePlan(u, text, intent, pick), plan: Plan = read.note && made.steps.length && !turns.some((r) => r.plan.notes.includes(read.note!)) ? { ...made, notes: [...made.notes, read.note] } : made, skip = follows && open ? off.filter((k) => !read.intent.asks.some((x) => x.kind === k) || open.plan.intent.asks.some((x) => x.kind === k)) : [];
  return add(backTo({ ...plan, steps: plan.steps.map((s) => ({ ...s, off: skip.includes(s.kind) })) }, follows ? null : open, turns), follows ? open : null);
}

/** Puts a remade plan in place of the old one, unless it was started in the meantime. Steps switched off stay off. `starts`: free and quick work may begin. */
async function replace(u: CurrentUser, r: Row, plan: Plan, off: StepKind[], starts = true): Promise<Row> {
  const next = { ...plan, steps: plan.steps.map((s) => ({ ...s, off: off.includes(s.kind) })) };
  const [x] = await db.update(A).set({ plan: next, status: starts ? stateOf(next) : "planned" }).where(and(mine(u, r.id), eq(A.status, "planned"))).returning();
  if (!x) throw new AssistantError(STARTED);
  return x;
}
async function planned(u: CurrentUser, id: string): Promise<Row> {
  const r = await load(u, id);
  if (r.status !== "planned") throw new AssistantError(STARTED);
  return r;
}

/** The business the plan has now, kept when it is made again. */
const settled = (b: Choice | null): Pick => (b ? { id: b.id, place: b.place, settled: true } : {});
const keep = (r: { plan: Plan }): Pick => settled(r.plan.business);
/** `find`: a business to look up on Google. `place`: one of the businesses that were found, by its Google ID. */
export type Change = { businessId?: string; find?: string; place?: string; url?: string; review?: string; words?: string[]; size?: number | null; off?: StepKind[] };
/** The plan after an answer to what was open, or with other searches or another grid. Its costs are worked out again. */
async function remade(u: CurrentUser, r: { text: string; plan: Plan }, c: Change): Promise<Plan> {
  const read = wholeIntent(r.plan.intent), words = c.words && tidyWords(c.words);
  if (words && !words.length) throw new AssistantError("Type at least one search.");
  const site = c.url === undefined ? null : siteHost(c.url);
  if (site && "error" in site) throw new AssistantError(c.url?.trim() ? site.error : "Type the web address.");
  // only what the server itself found can be picked
  const place = c.place ? r.plan.needs.flatMap((n) => (n.field === "business" ? n.choices : [])).find((x) => x.place && (x.place.placeId || x.place.cid) === c.place)?.place : undefined;
  if (c.place && !place) throw new AssistantError("This business is not in the list any more. Search for it again.");
  const pick: Pick = c.find ? { find: c.find } : place ? { place, settled: true } : c.businessId ? { id: c.businessId, settled: true } : keep(r);
  const grid = (k: StepKind) => k === "scan" || k === "deep" || k === "schedule", web = (k: StepKind) => k === "crawl" || k === "tags";
  // a request for replies became one about the review that is pasted now
  const list = c.review && !read.asks.some((a) => a.kind === "reply") ? read.asks.map((a) => (a.kind === "replies" ? newAsk("reply") : a)) : read.asks;
  const asks = list.map((a) => (grid(a.kind) ? { ...a, ...(words && { words }), ...(c.size !== undefined && { size: c.size }) } : web(a.kind) && c.url ? { ...a, url: c.url.trim() } : a.kind === "reply" && c.review ? { ...a, text: c.review.trim(), stars: a.stars ?? starsIn(c.review) } : a));
  const plan = await makePlan(u, r.text, { ...read, asks }, pick);
  // nothing was found: what was there before stays
  if (c.find && !plan.business && r.plan.business && !plan.needs.some((n) => n.field === "business" && n.choices.length)) throw new AssistantError(plan.notes[0] ?? "Google Maps has no such business.");
  return plan;
}
const offIn = (p: Plan) => p.steps.filter((s) => s.off).map((s) => s.kind);
/** The same from the card of the plan itself: it changes where it stands. */
export async function change(u: CurrentUser, id: string, c: Change): Promise<Run> {
  const r = await planned(u, id);
  return view(await replace(u, r, await remade(u, r, c), c.off ?? offIn(r.plan)));
}

/** Starts the plan. Access, costs and credits are checked again first; when something got worse the new plan comes back instead. */
export async function start(u: CurrentUser, id: string, off: StepKind[]): Promise<{ run: Run; changed: string }> {
  const r = await planned(u, id), seen: Plan = { ...r.plan, steps: r.plan.steps.map((s) => ({ ...s, off: off.includes(s.kind) })) };
  const fresh = await makePlan(u, r.text, wholeIntent(r.plan.intent), keep(r)), now: Plan = { ...fresh, steps: fresh.steps.map((s) => ({ ...s, off: off.includes(s.kind) })) };
  const changed = changedFor(seen, now) || (now.needs.some((n) => !n.optional) ? "One more thing is needed." : "") || shortOf(now);
  if (changed || !canStart(now)) return { run: view(await replace(u, r, now, off, false)), changed: changed || "Choose at least one step that can run." };
  const [x] = await db.update(A).set({ plan: now, status: "running" }).where(and(mine(u, id), eq(A.status, "planned"))).returning();
  if (!x) throw new AssistantError(STARTED);
  return { run: view(x), changed: "" };
}

// ---------- the work ----------

const INTERRUPTED: Record<StepKind, string> = {
  scan: "This was interrupted. Look in Map rank grid scan whether it started, before you try again: a second scan uses credits again.",
  deep: "This was interrupted. Look in Deep GBP audit whether it started, before you try again: a second one uses credits again.",
  links: "This was interrupted. Look in Link Building whether the draft is there, before you try again.",
  schedule: "This was interrupted. Look at the schedules in Map rank grid scan whether it is there, before you try again.",
  crawl: "", replies: "", posts: "", reply: "", reviewlink: "", suspension: "", tags: "", email: "",
};
/** Changes one step of a run, on the newest copy of its plan: Stop may have been pressed in the meantime. `free`: the piece is over. */
async function put(id: string, kind: StepKind, did: Partial<Step>, free: boolean): Promise<Run> {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(A).where(eq(A.id, id)).for("update");
    if (!r) throw new AssistantError("This request was removed.");
    const set = r.status === "stopped" && did.state === "working" ? { ...did, state: "skipped" as const } : did;
    const plan = { ...r.plan, steps: r.plan.steps.map((s) => (s.kind === kind ? { ...s, ...set } : s)) }, end = endOf(plan.steps);
    const [x] = await tx.update(A).set({ plan, ...(free && { busyUntil: null }), ...(end !== "running" && { status: end, finishedAt: new Date() }) }).where(eq(A.id, id)).returning();
    return view(x);
  });
}

/** How often a piece is tried again by itself while OpenAI is too busy. */
const TRIES = 5;
/** Does one short piece of a running plan. The panel calls it until the run is over. Only one call at a time works on a run. */
export async function next(u: CurrentUser, id: string): Promise<Run> {
  const [r] = await db.update(A).set({ busyUntil: sql`now() + interval '3 minutes'` }).where(and(mine(u, id), eq(A.status, "running"), or(isNull(A.busyUntil), lt(A.busyUntil, sql`now()`)))).returning();
  if (!r) return getRun(u, id);
  // everything is started first; then what goes on for a while is moved along, one that Google asked to pause last
  const busy = r.plan.steps.filter((s) => runs(s) && (s.state === "waiting" || s.state === "working")), step = busy.find((s) => !s.job) ?? busy.sort((a, b) => (a.pause ?? 0) - (b.pause ?? 0))[0];
  if (!step) {
    const [x] = await db.update(A).set({ status: endOf(r.plan.steps), busyUntil: null, finishedAt: new Date() }).where(eq(A.id, id)).returning();
    return view(x);
  }
  const { kind } = step, { tool, once } = KINDS[kind];
  if (step.state === "working" && once && !step.job) return put(id, kind, { state: "failed", error: INTERRUPTED[kind] }, true);
  let did: Did & { tries?: number; turns?: number; pause?: number };
  const tries = step.tries ?? 0;
  try {
    if (step.state === "waiting" && (await put(id, kind, { state: "working", error: "" }, false)).status === "stopped") return put(id, kind, { state: "skipped" }, true);
    if (!u.tools.includes(tool)) throw new AssistantError(`Your team does not have ${toolOf(tool).label} any more.`);
    did = step.job ? { turns: (step.turns ?? 0) + 1, ...(await follow(u, step)) } : await doStep(u, { ...step, ask: newAsk(kind, step.ask) }, r.plan.business);
  } catch (e) {
    // the panel waits a little and asks for the same piece again
    did = e instanceof AiBusyError && !once && tries < TRIES ? { state: "working", tries: tries + 1 } : { state: "failed", error: plainError(e, "This step did not work. Try it again.") };
  }
  return put(id, kind, { tries: 0, ...did }, true);
}

/** Nothing new is started, and a map scan ends. A piece that is being worked on right now still finishes. */
export async function stop(u: CurrentUser, id: string): Promise<Run> {
  const was = (await load(u, id)).plan.steps.filter((s) => s.state === "working"), run = await end(u, id);
  if (run.status === "stopped") await Promise.all(was.map(halt));
  return run;
}
function end(u: CurrentUser, id: string): Promise<Run> {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(A).where(mine(u, id)).for("update");
    if (!r) throw new AssistantError("This request was removed.");
    if (r.status !== "running") return view(r);
    const plan = { ...r.plan, steps: r.plan.steps.map((s) => (runs(s) && (s.state === "waiting" || (s.state === "working" && (!!s.job || !KINDS[s.kind].once))) ? { ...s, state: "skipped" as const } : s)) };
    const [x] = await tx.update(A).set({ plan, status: "stopped", finishedAt: new Date() }).where(eq(A.id, id)).returning();
    return view(x);
  });
}

/** Runs the steps that failed or were set aside once more. */
export async function retry(u: CurrentUser, id: string): Promise<Run> {
  const r = await load(u, id);
  if (!["partly", "failed", "stopped"].includes(r.status)) return view(r);
  const plan = { ...r.plan, steps: r.plan.steps.map((s) => (runs(s) && (s.state === "failed" || s.state === "skipped") ? { ...s, state: s.job ? "working" as const : "waiting" as const, error: "" } : s)) };
  const [x] = await db.update(A).set({ plan, status: "running", finishedAt: null }).where(and(mine(u, id), eq(A.status, r.status))).returning();
  return x ? view(x) : getRun(u, id);
}

// ---------- conversations ----------

const TURNS = 80, CHATS = 60;
const plans = sql`${A.status} <> 'replaced' and jsonb_array_length(${A.plan}->'steps') + jsonb_array_length(${A.plan}->'needs') > 0`;
/** The user's conversations, the newest first. */
export async function chats(u: CurrentUser): Promise<Chat[]> {
  const at = sql<Date>`max(${A.createdAt})`.mapWith(A.createdAt);
  const rows = await db.select({
    id: A.chatId, at, turns: sql<number>`count(*)::int`, texts: sql<string[]>`(array_agg(left(${A.text}, 200) order by ${A.createdAt}))[1:8]`,
    business: sql<string | null>`(array_agg(${A.plan}->'business'->>'name' order by ${A.createdAt} desc) filter (where ${A.plan}->'business'->>'name' is not null))[1]`,
    status: sql<RunState | null>`(array_agg(${A.status} order by ${A.createdAt} desc) filter (where ${plans}))[1]`,
  }).from(A).where(eq(A.ownerId, u.id)).groupBy(A.chatId).orderBy(desc(at)).limit(CHATS);
  // named after the first message that is about something, not after a greeting
  const titleOf = (xs: string[]) => { const about = xs.filter((x) => !talkOf(x)); return about.find((x) => x.length >= 12) ?? about[0] ?? xs[0]; };
  return rows.map(({ texts, ...r }) => ({ ...r, title: titleOf(texts), at: r.at.toISOString(), business: r.business ?? "", status: r.status ?? "answered" }));
}

/** A whole conversation. An open plan whose costs are not fresh any more is worked out again first. */
export async function openChat(u: CurrentUser, chatId: string): Promise<Run[]> {
  const rows = await turnsOf(u, chatId);
  if (!rows.length) throw new AssistantError("This conversation was removed.");
  const open = rows.findLast((r) => r.status === "planned");
  if (open && new Date(open.plan.madeAt ?? 0).getTime() < Date.now() - PLAN_MINUTES * 60_000) {
    try {
      const plan = await makePlan(u, open.text, wholeIntent(open.plan.intent), keep(open)), off = offIn(open.plan);
      // opening a conversation starts nothing
      rows[rows.indexOf(open)] = await replace(u, open, plan, off, false);
    } catch (e) { console.error("[assistant] open", e instanceof Error ? e.message : e); }
  }
  return rows.map(view);
}

/** Removes a conversation. What it made stays in its tools. */
export async function forget(u: CurrentUser, chatId: string): Promise<void> {
  const [busy] = await db.select({ id: A.id }).from(A).where(and(eq(A.ownerId, u.id), eq(A.chatId, chatId), eq(A.status, "running"), sql`${A.createdAt} > now() - interval '1 day'`)).limit(1);
  if (busy) throw new AssistantError("Something in this conversation is still running. Stop it first.");
  await db.delete(A).where(and(eq(A.ownerId, u.id), eq(A.chatId, chatId)));
}
