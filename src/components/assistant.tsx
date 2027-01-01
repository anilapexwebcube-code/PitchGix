"use client";
// The assistant: a round button in the bottom right corner that opens a chat. The user types what they need; the plan with its costs, the
// progress and the results are messages in the conversation. The chat stays mounted in the layout, so work goes on while the user opens
// other pages. See docs/rank-assistant-study.md.
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ComponentProps, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { lastPlan, nextFor } from "@/lib/assistant/chat";
import { GIVES, canStart, costText, runs, shortOf, totals } from "@/lib/assistant/rules";
import { TEXT_MAX, type Chat, type Choice, type Need, type Opening, type Run, type RunState, type Step, type StepKind, type Suggestion } from "@/lib/assistant/types";
import { SIZES } from "@/lib/gmb/grid/types";
import { useConfirm } from "./confirm";
import { Icon, type IconName } from "./icons";
import { toast } from "./toast";
import { Badge, Button, Input, Select, cx } from "./ui";

// ---------- what this browser tab remembers ----------

/** The chat is open, its size, and the conversation: kept over a reload, in this tab only. The messages themselves stay on the server. */
type Kept = { open: boolean; big: boolean; chat: string };
const KEY = "pgx-assistant-chat", CLOSED: Kept = { open: false, big: false, chat: "" };
let kept: Kept | null = null;
const listeners = new Set<() => void>();
function read(): Kept {
  if (!kept) {
    try { const k = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<Kept> | null; kept = { open: k?.open === true, big: k?.big === true, chat: typeof k?.chat === "string" ? k.chat : "" }; }
    catch { kept = CLOSED; }
  }
  return kept;
}
const set = (next: Partial<Kept>) => { kept = { ...read(), ...next }; try { sessionStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* private mode: it is only forgotten on a reload */ } for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const useKept = () => useSyncExternalStore(subscribe, read, () => CLOSED);

// ---------- talking to the server ----------

async function call<T>(body: object): Promise<T> {
  let res: Response;
  try { res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch { throw new Error("There is no connection. Check your internet and try again."); }
  if (res.redirected) throw new Error("You are signed out. Sign in again, then open the assistant. Your conversations are saved.");
  const data = await res.json().catch(() => null) as (T & { message?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.message || "The assistant did not answer. Try again.");
  return data;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");


type Said = { runs: Run[]; go: string; changed: string };
const STATUS: Record<RunState, { label: string; tone: ComponentProps<typeof Badge>["tone"] }> = {
  planned: { label: "Not started", tone: "amber" }, answered: { label: "Answered", tone: "blue" }, running: { label: "Running", tone: "blue" }, done: { label: "Done", tone: "green" },
  partly: { label: "Partly done", tone: "amber" }, failed: { label: "Did not work", tone: "red" }, stopped: { label: "Stopped", tone: "gray" }, replaced: { label: "Changed", tone: "gray" },
};
const KIND_ICON: Record<StepKind, IconName> = { scan: "pin", schedule: "clock", deep: "layers", crawl: "globe", replies: "reviews", posts: "calendar", links: "link", reply: "reply", reviewlink: "qr", suspension: "shieldAlert", tags: "tag", email: "compose" };
/** The business of the page the user is on. */
const businessOn = (path: string) => path.match(/^\/gmb\/(?:businesses|reviews|posts|get-reviews|audit)\/([0-9a-f]{8}-[0-9a-f-]{27})(?:\/|$)/i)?.[1] ?? "";


// ---------- small parts ----------

const box = "rounded-xl border border-line bg-surface", textLink = "inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline";
const chip = "rounded-full border border-slate-300 bg-surface px-3 py-1.5 text-left text-sm font-medium text-slate-700 hover:border-brand-500 hover:text-brand-700 disabled:opacity-60";
const headButton = "grid size-9 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900";
/** What the assistant says, in a message of its own. */
const Says = ({ children }: { children: ReactNode }) => <div data-says className="w-fit max-w-full whitespace-pre-line break-words rounded-2xl rounded-tl-md border border-line bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900">{children}</div>;
const Typing = () => <div role="status" className="flex w-fit items-center gap-1 rounded-2xl rounded-tl-md border border-line bg-slate-50 px-3.5 py-3.5"><span className="sr-only">The assistant is thinking</span>{[0, 1, 2].map((i) => <span key={i} aria-hidden className="pgx-typing size-1.5 rounded-full bg-slate-500" style={{ animationDelay: `${i * 0.16}s` }} />)}</div>;
/** **Two stars** mark the name of a button or a page. */
const Marked = ({ text }: { text: string }) => text.split(/\*\*([^*\n]+)\*\*/g).map((x, i) => (i % 2 ? <b key={i} className="font-semibold">{x}</b> : x));
const dateOf = (at: string) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const COUNTS: Partial<Record<StepKind, string>> = { scan: "points measured", crawl: "pages read", deep: "parts done" };
/** Its cost is not known yet, because nobody said what to search for. */
const openCost = (s: Step) => !s.locked && (s.kind === "scan" || s.kind === "deep" || s.kind === "schedule") && !s.ask.words.length;

/** What a step wrote, to read and copy. */
function Written({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { toast.warning("Your browser did not allow copying. Select the text and copy it yourself.", "Assistant"); }
  }
  return (
    <div className="mt-2 rounded-lg border border-line bg-slate-50">
      <p tabIndex={0} className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words px-3 py-2.5 text-sm text-slate-900">{text}</p>
      <div className="border-t border-line px-3 py-1.5"><button type="button" onClick={() => void copy()} className={textLink}><Icon name={copied ? "check" : "copy"} size={14} />{copied ? "Copied" : "Copy"}</button></div>
    </div>
  );
}

/** Changes what is searched and how large the grid is. */
function GridForm({ step, pending, onSave }: { step: Step; pending: boolean; onSave: (words: string[], size: number | null) => void }) {
  const [words, setWords] = useState(step.ask.words.join(", ")), [size, setSize] = useState(step.ask.size ? String(step.ask.size) : "");
  const save = (e: FormEvent) => { e.preventDefault(); onSave(words.split(","), size ? Number(size) : null); };
  return (
    <form onSubmit={save} className="mt-3 grid gap-2 border-t border-line pt-3">
      <label className="text-xs font-medium text-slate-600">Searches, with a comma between them
        <Input value={words} onChange={(e) => setWords(e.target.value)} maxLength={450} required className="mt-1" />
      </label>
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs font-medium text-slate-600">Grid size
          <Select value={size} onChange={(e) => setSize(e.target.value)} className="mt-1">
            <option value="">{step.kind === "deep" ? "Usual (5 × 5)" : "As the last scan, else 7 × 7"}</option>
            {SIZES.filter((n) => step.kind !== "deep" || n <= 9).map((n) => <option key={n} value={n}>{n} × {n} points</option>)}
          </Select>
        </label>
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Updating…" : "Update plan"}</Button>
      </div>
    </form>
  );
}

function StepCard({ step, run, pending, onToggle, onGrid }: { step: Step; run: Run; pending: boolean; onToggle: () => void; onGrid: (words: string[], size: number | null) => void }) {
  const [edit, setEdit] = useState(false), planned = run.status === "planned", on = runs(step), id = useId();
  const grid = planned && !step.locked && (step.kind === "scan" || step.kind === "deep" || step.kind === "schedule") && step.ask.words.length > 0;
  const working = step.state === "working" && run.status === "running", busy = working && !!step.tries;
  const mark = step.state === "done" ? <Icon name="check" size={15} /> : step.state === "failed" ? <Icon name="alert" size={15} /> : working ? <Icon name="refresh" size={15} className="pgx-spin" /> : <Icon name={KIND_ICON[step.kind]} size={15} />;
  return (
    <li className={cx(box, "p-3", !on && "bg-slate-50")}>
      <div className="flex items-start gap-3">
        {planned && !step.locked
          ? <input id={id} type="checkbox" checked={!step.off} onChange={onToggle} disabled={pending} className="mt-1" />
          : <span className={cx("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", step.state === "done" ? "bg-emerald-50 text-emerald-700" : step.state === "failed" ? "bg-red-50 text-red-700" : working ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-500")}>{mark}</span>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <label htmlFor={planned && !step.locked ? id : undefined} className={cx("text-sm font-semibold", on ? "text-slate-900" : "text-slate-500")}>{step.title}</label>
            {!step.locked && <span className="text-xs font-medium text-slate-600">{step.cost.length ? step.cost.map(costText).join(" + ") : openCost(step) ? "Depends on the searches" : step.later ? "No credits now" : "No credits"}</span>}
          </div>
          <p className="mt-0.5 break-words text-sm text-slate-600">{step.locked || step.detail}</p>
          {planned && on && <p className="mt-0.5 text-sm text-slate-600">You get {GIVES[step.kind]}.</p>}
          {step.later && !step.locked && planned && <p className="mt-0.5 text-sm text-slate-600">{step.later}</p>}
          {!planned && !on && !step.locked && <p className="mt-1 text-sm text-slate-500">Left out.</p>}
          {working && <p role="status" className="mt-1 text-sm font-medium text-brand-700">{step.total > 1 ? `${step.done.toLocaleString("en")} of ${step.total.toLocaleString("en")} ${COUNTS[step.kind] ?? "written"}…` : "Working on it…"}{working && (step.pause ?? 0) > 20 && ` Google asked for a short break of ${Math.ceil(step.pause! / 60)} min.`}{busy && " OpenAI is busy, so I try again in a moment."}</p>}
          {step.state === "skipped" && <p className="mt-1 text-sm text-slate-500">Stopped before it was finished{step.done ? `, after ${step.done} of ${step.total}` : ""}.</p>}
          {step.state === "failed" && <p className="mt-1 text-sm text-red-700">{step.error}</p>}
          {step.state === "done" && <p className="mt-1 text-sm text-emerald-800">{step.result}</p>}
          {step.state === "done" && step.text && <Written text={step.text} />}
          <div className="flex flex-wrap gap-x-4">
            {step.href && (step.locked || (step.state !== "waiting" && !working)) && <Link href={step.href} className={cx(textLink, "mt-1")}>{step.state === "done" ? "Open it" : "Open"}<Icon name="arrowRight" size={13} /></Link>}
            {grid && <button type="button" onClick={() => setEdit(!edit)} aria-expanded={edit} className={cx(textLink, "mt-1")}>{edit ? "Close" : "Change searches or grid"}</button>}
          </div>
        </div>
      </div>
      {grid && edit && <GridForm key={`${step.ask.words.join()}-${step.ask.size}`} step={step} pending={pending} onSave={onGrid} />}
    </li>
  );
}


type Change = { businessId?: string; find?: string; place?: string; words?: string[]; size?: number | null };

/** The question which business it is, with the ones it can be. Another name is simply typed as a message. */
function WhichBusiness({ need, pending, onChange }: { need: Extract<Need, { field: "business" }>; pending: boolean; onChange: (c: Change) => void }) {
  const choose = (c: Choice) => onChange(c.id ? { businessId: c.id } : { place: c.place!.placeId || c.place!.cid });
  return (
    <>
      <Says>{need.text}{need.choices.length > 0 && " Choose one, or type another name and city."}</Says>
      {need.choices.length > 8 ? (
        <Select value="" disabled={pending} aria-label={need.text} onChange={(e) => { const c = need.choices[Number(e.target.value)]; if (e.target.value && c) choose(c); }}>
          <option value="">Choose a business</option>
          {need.choices.map((c, i) => <option key={i} value={i}>{c.name}{c.hint ? ` · ${c.hint}` : ""}</option>)}
        </Select>
      ) : need.choices.length > 0 && (
        <ul className={cx(box, "max-h-72 divide-y divide-line overflow-y-auto")}>
          {need.choices.map((c, i) => (
            <li key={i}>
              <button type="button" disabled={pending} onClick={() => choose(c)} className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-slate-50 disabled:opacity-60">
                <Icon name="store" size={15} className="mt-0.5 shrink-0 text-slate-500" />
                <span className="min-w-0"><span className="block break-words text-sm font-medium text-slate-900">{c.name}</span>
                  <span className="block break-words text-xs text-slate-600">{[c.place?.category, c.hint].filter(Boolean).join(" · ")}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The business a plan is about, and another one in its place. */
function About({ run, pending, onChange }: { run: Run; pending: boolean; onChange: (c: Change) => void }) {
  const [edit, setEdit] = useState(false), [name, setName] = useState(""), b = run.plan.business;
  if (!b) return null;
  return (
    <div className="text-sm text-slate-600">
      <p className="flex gap-1.5"><Icon name="store" size={14} className="mt-[3px] shrink-0" /><span className="min-w-0 break-words"><b className="font-medium text-slate-900">{b.name}</b>{b.hint && ` · ${b.hint}`}
        {run.status === "planned" && <> <button type="button" onClick={() => setEdit(!edit)} aria-expanded={edit} className="font-medium text-brand-700 hover:underline">{edit ? "Keep this one" : "Change"}</button></>}</span></p>
      {edit && run.status === "planned" && (
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim().length > 1) onChange({ find: name.trim() }); }} className="mt-2 flex items-end gap-2">
          <label className="min-w-0 flex-1 text-xs font-medium text-slate-600">Name and city, or a Google Maps link
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Smile Dental, Pune" maxLength={2000} required className="mt-1" />
          </label>
          <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Finding…" : "Find"}</Button>
        </form>
      )}
    </div>
  );
}

// ---------- one message and its answer ----------

const LEAD: Partial<Record<RunState, string>> = { running: "I am on it.", done: "Done. Here is what came of it.", partly: "Some of it worked.", failed: "That did not work.", stopped: "I stopped before everything was finished." };
type Does = { onChange: (run: Run, c: Change) => void; onToggle: (run: Run, kind: StepKind) => void; onStart: (run: Run) => void; onStop: (run: Run) => void; onRetry: (run: Run) => void; onContinue: (run: Run) => void };

function Turn({ run, changed, pending, driven, notice, onEdit, does }: { run: Run; /** it took the place of the plan before it */ changed: boolean; pending: string; driven: boolean; notice: string; onEdit: () => void; does: Does }) {
  // one question at a time, and the plan once everything that is needed is known
  const { plan, status } = run, open = status === "planned", asking = open ? plan.needs.slice(0, 1) : [], must = asking.some((n) => !n.optional), steps = must ? plan.steps.filter((s) => s.locked) : plan.steps, some = steps.some(runs), said = !!plan.intent.say;
  const many = steps.filter(runs).length > 1, lead = open ? (must ? (said || changed ? "" : "Sure, I can help with that.") : !some ? "" : changed ? "Here is the plan now. Shall I start?" : said ? "Here is the plan. Shall I start?" : many ? "Sure. Here is the plan. Shall I start?" : "Sure, I can do that. Shall I start?") : !steps.length ? "" : LEAD[status] ?? "";
  return (
    <div className="space-y-3">
      <div className="group flex items-end justify-end gap-1">
        <button type="button" onClick={onEdit} aria-label="Edit this message and send it again" title="Edit and send again" className="grid size-7 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"><Icon name="compose" size={14} /></button>
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-btn px-3.5 py-2.5 text-sm text-btn-fg">{run.text}</p>
      </div>
      <p className="!mt-1 text-right text-xs text-slate-500"><time dateTime={run.at}>{dateOf(run.at)}</time></p>
      {status === "replaced" ? <p className="text-sm text-slate-500">{steps.length ? `${steps.map((s) => s.title).join(", ")}. This goes on below.` : plan.needs[0]?.text ?? "This goes on below."}</p> : (
        <div className="space-y-2.5">
          {plan.answers.map((a, i) => {
            const links = [...(a.href ? [{ href: a.href, link: a.link }] : []), ...(a.more ?? [])];
            return <Says key={i}><Marked text={a.text} />{links.length > 0 && <span className="mt-2 flex flex-col items-start gap-1">{links.map((l) => <Link key={l.href} href={l.href} className={textLink}>{l.link}<Icon name="arrowRight" size={13} /></Link>)}</span>}</Says>;
          })}
          {lead && <Says>{lead}</Says>}
          {plan.business && (steps.length > 0 || asking.length > 0) && <About key={`${plan.business.id}${plan.business.place?.placeId}`} run={run} pending={!!pending} onChange={(c) => does.onChange(run, c)} />}
          {plan.notes.map((n) => <p key={n} className="flex gap-2 text-sm text-slate-600"><Icon name="help" size={15} className="mt-0.5 shrink-0" />{n}</p>)}
          {steps.length > 0 && <ol className="space-y-2">{steps.map((s) => <StepCard key={s.kind} step={s} run={run} pending={!!pending} onToggle={() => does.onToggle(run, s.kind)} onGrid={(words, size) => does.onChange(run, { words, size })} />)}</ol>}
          {asking.map((n) => n.field === "business" ? <WhichBusiness key={n.field} need={n} pending={!!pending} onChange={(c) => does.onChange(run, c)} /> : <Says key={n.field}>{n.text}</Says>)}
          {notice && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{notice}</p>}
          <Actions run={run} pending={pending} driven={driven} does={does} />
        </div>
      )}
    </div>
  );
}

/** What the plan costs, and the buttons to start, stop or try it again. */
function Actions({ run, pending, driven, does }: { run: Run; pending: string; driven: boolean; does: Does }) {
  const { plan, status } = run, sum = totals(plan.steps), short = shortOf(plan), left = sum.map((c) => plan.left[c.unit]), must = plan.needs.some((n) => !n.optional);
  if (status === "planned" && plan.steps.some((s) => !s.locked) && !must) return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button onClick={() => does.onStart(run)} disabled={!!pending || !canStart(plan)} className="min-w-20 shrink-0">{pending === "start" ? "Starting…" : "Start"}</Button>
      <p className={cx("min-w-0 flex-1 text-sm", short ? "text-red-700" : "text-slate-600")} role={short ? "alert" : undefined}>
        {short ? <>{short} Switch a step off, or <Link href="/credits" className="font-medium underline">get more credits</Link>.</>
          : sum.length ? <>Uses <b className="text-slate-900">{sum.map(costText).join(" and ")}</b> at most. {left.map((n, i) => (n === null ? "" : `${n.toLocaleString("en")} ${sum[i].unit} credits are left now.`)).filter(Boolean).join(" ")}</> : plan.steps.some(runs) ? "Uses no credits now." : "Choose at least one step."}
      </p>
    </div>
  );
  if (status === "running") return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {!driven && <Button onClick={() => does.onContinue(run)}>Continue</Button>}
      <Button variant="secondary" onClick={() => does.onStop(run)} disabled={!!pending}>{pending === "stop" ? "Stopping…" : "Stop"}</Button>
      {driven && <p className="min-w-0 flex-1 text-sm text-slate-600">You can open other pages in the meantime. Keep this browser tab open.</p>}
    </div>
  );
  if (status === "partly" || status === "failed" || status === "stopped") return <Button variant="secondary" onClick={() => does.onRetry(run)} disabled={!!pending || driven}>{status === "stopped" ? "Do the rest" : "Try again"}</Button>;
  return null;
}

// ---------- the chat ----------

const BUTTON = "pgx-assistant-button", PANEL = "pgx-assistant";
const ASKS: Record<Need["field"], string> = { business: "Name and city, or a Google Maps link", words: "For example: dentist pune, teeth cleaning", url: "For example: example.com", review: "Paste the review here" };
const touch = () => matchMedia("(pointer: coarse)").matches;

export function Assistant() {
  const { open, big, chat } = useKept(), path = usePathname(), here = businessOn(path), router = useRouter(), confirm = useConfirm();
  const [list, setList] = useState(false), [start, setStart] = useState<Opening | null>(null), [past, setPast] = useState<Chat[] | null>(null);
  const [turns, setTurns] = useState<Run[]>([]), [loading, setLoading] = useState(false), [text, setText] = useState(""), [sent, setSent] = useState("");
  const [pending, setPending] = useState(""), [error, setError] = useState(""), [notice, setNotice] = useState({ id: "", text: "" });
  /** runs this tab is working on */
  const [driven, setDriven] = useState<string[]>([]), driving = useRef(new Set<string>()), acting = useRef(false);
  /** goes up when another conversation is shown: an answer that was on its way for the old one is not put in the new one */
  const shown = useRef(0), loaded = useRef(""), stick = useRef(true), panel = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null);

  const focus = useCallback(() => setTimeout(() => (touch() ? panel : field).current?.focus({ preventScroll: true }), 0), []);
  const merge = useCallback((news: Run[]) => setTurns((now) => { const out = [...now]; for (const r of news) { const i = out.findIndex((x) => x.id === r.id); if (i < 0) out.push(r); else out[i] = r; } return out; }), []);
  /** Only changes a message that is on the screen. */
  const show = useCallback((r: Run) => setTurns((now) => now.map((x) => (x.id === r.id ? r : x))), []);
  const refresh = useCallback(async () => {
    const [o, c] = await Promise.allSettled([call<Opening>({ do: "open" }), call<{ chats: Chat[] }>({ do: "chats" })]);
    if (o.status === "fulfilled") setStart(o.value); else setError(messageOf(o.reason));
    if (c.status === "fulfilled") setPast(c.value.chats);
  }, []);

  /** Works on a run until it is over. It goes on while the chat is closed or another conversation is looked at. */
  const drive = useCallback(async (id: string) => {
    if (driving.current.has(id)) return;
    driving.current.add(id); setDriven([...driving.current]);
    try {
      for (;;) {
        const { run: r } = await call<{ run: Run }>({ do: "next", id });
        show(r);
        if (r.status !== "running") {
          router.refresh();
          if (!read().open) { if (r.status === "done") toast.success("The assistant has finished.", "Assistant"); else if (r.status !== "stopped") toast.warning("The assistant could not finish everything. Open it to see why.", "Assistant"); }
          break;
        }
        // another tab is working on it, or OpenAI is too busy
        const { tries = 0, pause = 0 } = r.plan.steps.find((s) => s.state === "working") ?? {};
        if (r.busy) await wait(3000); else if (tries || pause) await wait(Math.min(20, tries * 6 + pause) * 1000);
      }
    } catch (e) { setError(messageOf(e)); }
    finally { driving.current.delete(id); setDriven([...driving.current]); }
  }, [router, show]);

  /** `again`: the conversation this tab had open. When it is gone, or belongs to who was signed in before, a new one starts without a word. */
  const openChat = useCallback(async (id: string, again = false) => {
    const turn = ++shown.current;
    loaded.current = id; stick.current = true;
    setList(false); setError(""); setNotice({ id: "", text: "" }); setSent(""); setTurns([]); setLoading(!!id); set({ chat: id });
    if (!id) return;
    try { const { runs: rows } = await call<{ runs: Run[] }>({ do: "chat", id }); if (shown.current !== turn) return; setTurns(rows); for (const r of rows) if (r.status === "running") void drive(r.id); }
    catch (e) { if (shown.current === turn) { loaded.current = ""; set({ chat: "" }); if (!again || !/was removed/.test(messageOf(e))) setError(messageOf(e)); } }
    finally { if (shown.current === turn) setLoading(false); }
  }, [drive]);
  const close = useCallback(() => { set({ open: false }); setTimeout(() => document.getElementById(BUTTON)?.focus(), 0); }, []);
  const fresh = () => { void openChat(""); void refresh(); focus(); };

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => { void refresh(); if (chat && loaded.current !== chat) void openChat(chat, true); focus(); }, 0);
    return () => clearTimeout(t);
    // only when it opens: the conversation changes through openChat itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // the newest message stays in view, unless the user scrolled up to read
  useEffect(() => { const b = body.current; if (b && stick.current) b.scrollTop = b.scrollHeight; }, [turns, sent, error, notice, open, list, loading]);
  const newest = turns.at(-1), stamp = newest ? `${newest.id} ${newest.status}` : "";
  // the field is as tall as its text, or as its hint, which changes with the conversation
  useEffect(() => {
    const fit = () => { const f = field.current; if (f) { f.style.height = "auto"; f.style.height = `${Math.min(f.scrollHeight + 2, 168)}px`; } };
    fit(); window.addEventListener("resize", fit); return () => window.removeEventListener("resize", fit);
  }, [text, open, list, big, stamp]);
  // the list beside the large chat keeps up with what happens in it
  useEffect(() => { if (open && big) void call<{ chats: Chat[] }>({ do: "chats" }).then((x) => setPast(x.chats), () => {}); }, [open, big, stamp]);

  /** The chat's own buttons. A second press while the first is still on its way does nothing. */
  async function act<T>(name: string, work: () => Promise<T>): Promise<T | null> {
    if (acting.current) return null;
    acting.current = true; setPending(name); setError(""); setNotice({ id: "", text: "" });
    try { return await work(); } catch (e) { setError(messageOf(e)); return null; } finally { acting.current = false; setPending(""); }
  }

  const last = lastPlan(turns), openPlan = last?.status === "planned" ? last : null, offOf = (r: Run) => r.plan.steps.filter((s) => s.off).map((s) => s.kind);
  async function send(words: string, business = here) {
    const message = words.trim();
    if (!message || acting.current) return;
    const turn = shown.current;
    stick.current = true; setSent(message); setText("");
    const r = await act("ask", () => call<Said>({ do: "ask", text: message, chatId: loaded.current, businessId: business, ...(openPlan && { off: offOf(openPlan) }) }));
    if (r?.go) void drive(r.go);
    if (shown.current !== turn) return;
    setSent("");
    if (!r) { setText((now) => now || message); return; }
    const now = r.runs.at(-1)!;
    merge(r.runs); loaded.current = now.chatId; set({ chat: now.chatId });
    if (r.changed) setNotice({ id: now.id, text: `Nothing was started. ${r.changed} Look at the plan again.` });
  }
  const does: Does = {
    onChange: async (run, c) => { const r = await act("change", () => call<{ run: Run }>({ do: "change", id: run.id, off: offOf(run), ...c })); if (r) { show(r.run); if (r.run.status === "running") void drive(r.run.id); } },
    onToggle: (run, kind) => show({ ...run, plan: { ...run.plan, steps: run.plan.steps.map((s) => (s.kind === kind ? { ...s, off: !s.off } : s)) } }),
    onStart: async (run) => {
      const r = await act("start", () => call<{ run: Run; changed: string }>({ do: "start", id: run.id, off: offOf(run) }));
      if (!r) return;
      show(r.run);
      if (r.changed) setNotice({ id: run.id, text: `Nothing was started. ${r.changed} Look at the plan again.` }); else void drive(run.id);
    },
    onStop: async (run) => { const r = await act("stop", () => call<{ run: Run }>({ do: "stop", id: run.id })); if (r) show(r.run); },
    onRetry: async (run) => { const r = await act("retry", () => call<{ run: Run }>({ do: "retry", id: run.id })); if (r) { show(r.run); void drive(run.id); } },
    onContinue: (run) => void drive(run.id),
  };
  const edit = (words: string) => { setText(words); setTimeout(() => { const f = field.current; f?.focus(); f?.setSelectionRange(words.length, words.length); }, 0); };
  const showList = () => { setList(true); setError(""); void refresh(); };
  async function remove(c: Chat) {
    if (!(await confirm({ title: "Delete this conversation?", message: "What it made stays in its tools.", confirmLabel: "Delete", tone: "danger" }))) return;
    if (!(await act("forget", () => call({ do: "forget", id: c.id })))) return;
    setPast((xs) => xs?.filter((x) => x.id !== c.id) ?? null);
    if (loaded.current === c.id) { await openChat(""); setList(list); }
  }

  const working = driven.length > 0, kinds = start?.kinds ?? [], empty = !turns.length && !sent && !loading, need = openPlan && (openPlan.plan.needs.find((n) => !n.optional) ?? openPlan.plan.needs[0]);
  const quick = turns.length && !sent && !loading ? nextFor(turns.at(-1)!, kinds) : [];
  if (!open) return (
    <button id={BUTTON} type="button" onClick={() => set({ open: true })} aria-haspopup="dialog" aria-label={working ? "Open the assistant. It is working." : "Open the assistant"} title="Assistant"
      className="pgx-press pgx-chat-button fixed right-4 z-30 grid size-14 place-items-center rounded-full border border-white/25 bg-btn text-btn-fg shadow-[0_10px_28px_-8px_rgb(15_23_42/.55)] hover:bg-btn-hover sm:right-6">
      <Icon name={working ? "refresh" : "sparkle"} size={24} className={working ? "pgx-spin" : undefined} />
    </button>
  );
  return (
    <section id={PANEL} ref={panel} tabIndex={-1} role="dialog" aria-label="Assistant" onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); if (list) setList(false); else close(); } }}
      className={cx("pgx-chat fixed inset-0 z-40 flex h-dvh flex-col overflow-hidden bg-surface text-slate-900 outline-none sm:inset-auto sm:bottom-6 sm:right-6 sm:max-h-[calc(100dvh-3rem)] sm:rounded-2xl sm:border sm:border-[var(--pgx-card-border)] sm:shadow-[0_24px_64px_-16px_rgb(15_23_42/.45)]",
        big ? "sm:h-[calc(100dvh-3rem)] sm:w-[min(62rem,calc(100vw-3rem))]" : "sm:h-[42rem] sm:w-[27rem]")}>
      <header className="flex items-center gap-1 border-b border-line px-3 py-2.5">
        {list ? <button type="button" onClick={() => { setList(false); focus(); }} aria-label="Back to the chat" title="Back" className={headButton}><Icon name="arrowLeft" size={18} /></button>
          : <span aria-hidden className="mx-1 grid size-8 shrink-0 place-items-center rounded-full bg-btn text-btn-fg"><Icon name="sparkle" size={16} /></span>}
        <div className="min-w-0 flex-1 pl-1">
          <h2 className="text-sm font-semibold leading-5">{list ? "Your conversations" : "Assistant"}</h2>
          {!list && working && <p role="status" className="text-xs leading-4 text-slate-600">Working…</p>}
        </div>
        {!list && <button type="button" onClick={showList} aria-label="Your conversations" title="Your conversations" className={cx(headButton, big && "lg:hidden")}><Icon name="clock" size={18} /></button>}
        <button type="button" onClick={fresh} aria-label="New chat" title="New chat" className={headButton}><Icon name="plus" size={19} /></button>
        <button type="button" onClick={() => set({ big: !big })} aria-label={big ? "Make the chat smaller" : "Make the chat larger"} title={big ? "Smaller" : "Larger"} className={cx(headButton, "max-sm:hidden")}><Icon name={big ? "window" : "expand"} size={16} /></button>
        <button type="button" onClick={close} aria-label="Close the assistant" title="Close" className={headButton}><Icon name="x" size={19} /></button>
      </header>

      <div className="flex min-h-0 flex-1">
      {/* the large chat has room for the conversations beside it */}
      {big && <aside aria-label="Your conversations" className="hidden w-72 shrink-0 overflow-y-auto overscroll-contain border-r border-line bg-slate-50 p-3 lg:block"><h3 className="mb-2 px-1 text-sm font-semibold">Your conversations</h3><Chats list={past} now={chat} error="" onOpen={(c) => { void openChat(c.id); focus(); }} onRemove={(c) => void remove(c)} /></aside>}
      <div className="flex min-w-0 flex-1 flex-col">
      <div ref={body} role={list ? undefined : "log"} aria-live={list ? undefined : "polite"} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        {list ? <Chats list={past} now={loaded.current} error={error} onOpen={(c) => { void openChat(c.id); focus(); }} onRemove={(c) => void remove(c)} /> : (
          <div className={cx("space-y-5", empty && "flex min-h-full flex-col")}>
            {empty && <Welcome data={start} past={past} pending={!!pending} onSend={(x, b) => void send(x, b)} onOpen={(c) => void openChat(c.id)} />}
            {loading && <p role="status" className="text-sm text-slate-600">Opening the conversation…</p>}
            {turns.map((r, i) => <Turn key={r.id} run={r} changed={turns[i - 1]?.status === "replaced"} pending={pending} driven={driven.includes(r.id)} notice={notice.id === r.id ? notice.text : ""} onEdit={() => edit(r.text)} does={does} />)}
            {sent && <div className="space-y-3"><p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-btn px-3.5 py-2.5 text-sm text-btn-fg">{sent}</p><Typing /></div>}
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            {quick.length > 0 && <div className="flex flex-wrap gap-2">{quick.map((x) => <button key={x} type="button" disabled={!!pending} onClick={() => void send(x)} className={chip}>{x}</button>)}</div>}
          </div>
        )}
      </div>

      {!list && (
        <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="border-t border-line bg-surface p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          <div className="flex items-end gap-2 rounded-2xl border border-slate-400 bg-surface py-1 pl-3.5 pr-1 focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-100">
            <textarea ref={field} value={text} onChange={(e) => setText(e.target.value)} maxLength={TEXT_MAX} rows={1} aria-label="Message to the assistant" placeholder={need && !need.optional ? ASKS[need.field] : turns.length ? "Write a message" : "Ask a question, or tell me what you need"}
              className="max-h-42 min-w-0 flex-1 resize-none border-0 bg-transparent py-2 text-base text-slate-900 outline-none placeholder:text-slate-500 sm:text-sm"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} />
            <button type="submit" disabled={!text.trim() || !!pending} aria-label="Send" title="Send" className="pgx-press grid size-9 shrink-0 place-items-center rounded-full bg-btn text-btn-fg hover:bg-btn-hover disabled:bg-slate-200 disabled:text-slate-500"><Icon name="send" size={17} /></button>
          </div>
          <p className="mt-1.5 px-1 text-xs text-slate-600">Nothing that costs credits starts without your yes. AI can make mistakes, so check what matters.</p>
        </form>
      )}
      </div>
      </div>
    </section>
  );
}

/** Questions for an empty chat; the help guides answer them. */
const HOW_TO: [StepKind, string][] = [["scan", "How does a map scan work?"], ["email", "How do I connect a mailbox?"], ["replies", "How do I answer reviews?"], ["posts", "How do I plan Google posts?"]];
/** An empty chat: what really waits for the user, what they can ask, and the last conversations. */
function Welcome({ data, past, pending, onSend, onOpen }: { data: Opening | null; past: Chat[] | null; pending: boolean; onSend: (text: string, business?: string) => void; onOpen: (c: Chat) => void }) {
  const waiting: Suggestion[] = data?.suggestions.slice(0, 4) ?? [], recent = past?.slice(0, 3) ?? [], title = "mb-2 text-sm font-semibold text-slate-900";
  return (
    <div className="space-y-5">
      <div>
        <p className="text-lg font-semibold text-slate-900">{data?.name ? `Hi ${data.name}, how can I help?` : "Hi, how can I help?"}</p>
        <p className="mt-1 text-sm text-slate-600">Ask me how something works, or tell me what you want done. Any business on Google will do: its name and city are enough.</p>
      </div>
      {waiting.length > 0 && (
        <div>
          <h3 className={title}>Waiting for you</h3>
          <ul className={cx(box, "divide-y divide-line")}>
            {waiting.map((s) => (
              <li key={s.text} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <Link href={s.href} className="min-w-0 text-sm text-slate-800 hover:text-brand-700 hover:underline">{s.text}</Link>
                {s.ask && <Button variant="secondary" size="sm" disabled={pending} onClick={() => onSend(s.ask!, s.business ?? "")} title={s.ask} className="shrink-0">Do it</Button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {data && <div><h3 className={title}>Try one of these</h3><div className="flex flex-wrap gap-2">{[...HOW_TO.filter(([k]) => data.kinds.includes(k)).map(([, x]) => x).slice(0, 2), ...nextFor(null, data.kinds)].map((x) => <button key={x} type="button" disabled={pending} onClick={() => onSend(x)} className={chip}>{x}</button>)}</div></div>}
      {recent.length > 0 && (
        <div>
          <h3 className={title}>Go on with</h3>
          <ul className={cx(box, "divide-y divide-line overflow-hidden")}>
            {recent.map((c) => <li key={c.id}><button type="button" onClick={() => onOpen(c)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-50"><span className="min-w-0 flex-1 truncate">{c.title}</span><Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge></button></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function Chats({ list, now, error, onOpen, onRemove }: { list: Chat[] | null; now: string; error: string; onOpen: (c: Chat) => void; onRemove: (c: Chat) => void }) {
  const [find, setFind] = useState(""), want = find.trim().toLowerCase(), rows = list?.filter((c) => `${c.title} ${c.business}`.toLowerCase().includes(want)) ?? [];
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!list ? !error && <p role="status" className="text-sm text-slate-600">Loading…</p> : !list.length ? <p className="text-sm text-slate-600">No conversations yet. Everything you ask is kept here, so you can go on with it later.</p> : (
        <>
          {list.length > 6 && <Input type="search" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search your conversations" placeholder="Search your conversations" />}
          {!rows.length && <p className="text-sm text-slate-600">No conversation has these words.</p>}
          <ul className="space-y-2">
            {rows.map((c) => (
              <li key={c.id} className={cx("flex items-start gap-1 rounded-xl border bg-surface hover:border-slate-400", c.id === now ? "border-brand-500" : "border-line")}>
                <button type="button" onClick={() => onOpen(c)} aria-current={c.id === now || undefined} className="min-w-0 flex-1 p-3 pr-0 text-left">
                  <span className="line-clamp-2 break-words text-sm font-medium text-slate-900">{c.title}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600"><Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>{dateOf(c.at)}<span>{c.turns === 1 ? "1 message" : `${c.turns} messages`}</span>{c.business && <span className="min-w-0 truncate">{c.business}</span>}</span>
                </button>
                <button type="button" onClick={() => onRemove(c)} aria-label={`Delete "${c.title.slice(0, 60)}"`} title="Delete" className="m-2 grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-700"><Icon name="trash" size={15} /></button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
