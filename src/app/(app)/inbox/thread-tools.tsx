"use client";
// The buttons of one conversation, and those of each email in it: reply all, forward, and the email as it arrived.
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { openCompose } from "@/components/compose";
import { SafeHtml } from "@/components/email-preview";
import { Icon } from "@/components/icons";
import { Pop } from "@/components/pop";
import { toast } from "@/components/toast";
import { Notice, buttonClass, cx } from "@/components/ui";
import { WhenMenu, whenText } from "@/components/when-menu";
import type { Original } from "@/lib/webmail/original";
import type { Label, ThreadAct } from "@/lib/webmail/shared";
import type { ActionResult } from "@/components/forms";
import { originalAction, snoozeAction, startDraft, threadAction } from "./mail-actions";
import { LabelMenu, LabelTag } from "./labels";
import { Act, tool, useBrowser } from "./mail-list";

type State = { starred: boolean; important: boolean; archived: boolean; trashed: boolean; spam: boolean; snoozed: string | null; labels: Label[] };

export function ThreadBar({ id, state, labels, ready, replied }: { id: string; state: State; labels: Label[]; ready: boolean; /** they wrote at least once */ replied: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [s, setS] = useState(state), [was, setWas] = useState(state);
  if (state !== was) { setWas(state); setS(state); }
  const call = (f: () => Promise<ActionResult>, after?: () => void) => start(async () => {
    const r = await f().catch(() => null);
    if (r?.ok) after?.(); else { setS(state); toast.error(r?.error || "PitchGix could not be reached. Try again."); }
  });
  /** These leave the conversation, like in Gmail. */
  const leave = (act: ThreadAct, title: string, back: ThreadAct) => call(() => threadAction([id], act), () => {
    router.push("/inbox");
    toast.action("1 conversation.", { title, label: "Undo", run: () => void threadAction([id], back).then(() => router.refresh()) });
  });
  const stay = (act: ThreadAct, v: Partial<State>) => { setS({ ...s, ...v }); call(() => threadAction([id], act)); };
  const away = s.trashed || s.spam || s.archived || !!s.snoozed;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-0.5 rounded-xl border border-[var(--pgx-card-border)] bg-surface px-2 py-1">
      <Act label="Back to the inbox" icon="arrowLeft" on={() => router.push("/inbox")} />
      <span className="mx-1 h-5 w-px bg-[var(--pgx-card-border)]" aria-hidden />
      {away ? <Act label={s.spam ? "Not spam" : "Move to Inbox"} icon="unarchive" disabled={busy} on={() => stay(ready ? "restore" : "inbox", { archived: false, trashed: false, spam: false, snoozed: null })} />
        : <Act label="Archive" icon="archive" disabled={busy} on={() => leave("archive", "Archived", "inbox")} />}
      {ready && !s.spam && <Act label="Report spam" icon="spam" disabled={busy} on={() => leave("spam", "Marked as spam", "notspam")} />}
      {ready && !s.trashed && <Act label="Delete" icon="trash" disabled={busy} on={() => leave("trash", "Moved to Trash", "restore")} />}
      <span className="mx-1 h-5 w-px bg-[var(--pgx-card-border)]" aria-hidden />
      {replied && <Act label="Mark as unread" icon="mailboxes" disabled={busy} on={() => call(() => threadAction([id], "unread"), () => router.push("/inbox"))} />}
      {ready && <Pop label="Snooze" disabled={busy} className={tool} trigger={<Icon name="clock" size={17} />}>
        {(close) => <WhenMenu kind="snooze" onPick={(d) => { close(); call(() => snoozeAction([id], d.toISOString()), () => { router.push("/inbox"); toast.action(`Until ${whenText(d)}.`, { title: "Snoozed", label: "Undo", run: () => void threadAction([id], "unsnooze").then(() => router.refresh()) }); }); }} />}
      </Pop>}
      {ready && <LabelMenu ids={[id]} labels={labels} on={s.labels.map((l) => l.id)} className={tool} trigger={<Icon name="tag" size={17} />} onChange={(l, on) => setS((x) => ({ ...x, labels: on ? [...x.labels, l] : x.labels.filter((y) => y.id !== l.id) }))} />}
      {ready && <>
        <button type="button" aria-label={s.starred ? "Remove star" : "Add star"} aria-pressed={s.starred} title={s.starred ? "Remove star" : "Add star"} onClick={() => stay(s.starred ? "unstar" : "star", { starred: !s.starred })} className={cx(tool, s.starred && "text-amber-500!")}><Icon name="star" size={17} className={s.starred ? "fill-current" : ""} /></button>
        <button type="button" aria-label={s.important ? "Mark as not important" : "Mark as important"} aria-pressed={s.important} title={s.important ? "Important" : "Not important"} onClick={() => stay(s.important ? "notimportant" : "important", { important: !s.important })} className={cx(tool, s.important && "text-amber-500!")}><Icon name="important" size={17} className={s.important ? "fill-current" : ""} /></button>
      </>}
      <span className="ml-2 flex flex-wrap items-center gap-1.5">
        {s.trashed && <span className="pgx-label rounded-full px-2 py-0.5 text-xs text-red-700">In Trash</span>}{s.spam && <span className="pgx-label rounded-full px-2 py-0.5 text-xs text-red-700">Spam</span>}
        {s.snoozed && <span className="pgx-label rounded-full px-2 py-0.5 text-xs text-amber-700">Snoozed</span>}{s.archived && !s.snoozed && !s.trashed && !s.spam && <span className="pgx-label rounded-full px-2 py-0.5 text-xs text-slate-600">Archived</span>}
        {s.labels.map((l) => <LabelTag key={l.id} label={l} />)}
      </span>
    </div>
  );
}

export function MessageTools({ kind, id, blocked }: { kind: "in" | "out" | "box"; id: string; /** no more emails to this person */ blocked: boolean }) {
  const [busy, start] = useTransition();
  const go = (mode: "reply" | "replyAll" | "forward", from: HTMLElement) => start(async () => {
    const r = await startDraft({ mode, kind, id }).catch(() => null);
    if (r?.ok) openCompose({ draft: r.draft, note: r.note, from }); else toast.error(r?.error || "PitchGix could not be reached. Try again.");
  });
  return (
    <div className="flex items-center gap-0.5">
      {!blocked && <Act label="Reply in a window" icon="reply" disabled={busy} on={() => go("reply", document.body)} className="size-8!" />}
      {!blocked && kind !== "out" && <Act label="Reply to all" icon="replyAll" disabled={busy} on={() => go("replyAll", document.body)} className="size-8!" />}
      <Act label="Forward" icon="forward" disabled={busy} on={() => go("forward", document.body)} className="size-8!" />
    </div>
  );
}

const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: 'self'; style-src 'unsafe-inline'; font-src 'none'">`;
const CSP_PICTURES = CSP.replace("img-src data: 'self'", "img-src data: https: 'self'");
const chip = "inline-flex max-w-full items-center gap-2 rounded-lg border border-[var(--pgx-card-border)] bg-surface px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-slate-100";

/** The email with its formatting and files, read from the mailbox when it is asked for. */
export function ShowOriginal({ id, children }: { id: string; children: React.ReactNode }) {
  const [o, setO] = useState<Original | null>(null), [on, setOn] = useState(false), [error, setError] = useState("");
  const [busy, start] = useTransition();
  const show = () => {
    if (o) { setOn(!on); return; }
    setError("");
    start(async () => {
      const r = await originalAction(id).catch(() => null);
      if (r?.ok) { setO(r.original); setOn(true); } else setError(r?.error || "PitchGix could not be reached. Try again.");
    });
  };
  return (
    <>
      {on && o ? (
        <div className="mt-2">
          {(o.to || o.cc) && <p className="mb-2 break-words text-xs text-slate-500">To: {o.to}{o.cc && ` · Cc: ${o.cc}`}</p>}
          {o.html ? <div className="overflow-hidden rounded-lg border border-[var(--pgx-card-border)]"><SafeHtml html={CSP + o.html} /></div> : children}
          {o.files.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{o.files.map((f) => <li key={f.n} className="max-w-full"><a href={`/api/mail/original/${id}?file=${f.n}`} className={chip}><Icon name="clip" size={14} /><span className="truncate">{f.name}</span><span className="text-xs text-slate-500">{f.size}</span></a></li>)}</ul>}
          <p className="mt-2 text-xs text-slate-500">Pictures from other websites are not loaded: they would tell the sender that you opened the email.</p>
        </div>
      ) : children}
      {error && <div className="mt-2"><Notice tone="amber">{error}</Notice></div>}
      <button type="button" disabled={busy} onClick={show} className={cx(buttonClass("ghost", "sm"), "-ml-2 mt-1.5")}><Icon name={on ? "templates" : "clip"} size={14} />{busy ? "Reading it from the mailbox…" : on ? "Show only the text" : "Show formatting and files"}</button>
    </>
  );
}

export type SentFile = { id: string; name: string; size: string; gone: boolean };
export function SentBody({ html, files, children }: { html: string; files: SentFile[]; children: React.ReactNode }) {
  const [on, setOn] = useState(false);
  return (
    <>
      {on ? <div className="mt-2 overflow-hidden rounded-lg border border-[var(--pgx-card-border)]"><SafeHtml html={html} /></div> : children}
      {files.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{files.map((f) => <li key={f.id} className="max-w-full">{f.gone
        ? <span className={cx(chip, "text-slate-500")} title="Kept here for 30 days. Look in the Sent folder of your mailbox."><Icon name="clip" size={14} /><span className="truncate">{f.name}</span></span>
        : <a href={`/api/mail/files/${f.id}`} target="_blank" rel="noreferrer" className={chip}><Icon name="clip" size={14} /><span className="truncate">{f.name}</span><span className="text-xs text-slate-500">{f.size}</span></a>}</li>)}</ul>}
      {html && <button type="button" onClick={() => setOn(!on)} className={cx(buttonClass("ghost", "sm"), "-ml-2 mt-1.5")}><Icon name="templates" size={14} />{on ? "Show only the text" : "Show formatting"}</button>}
    </>
  );
}

type Answer = "reply" | "replyAll" | "forward";
/** Reply, Reply to all and Forward below a conversation, like in Gmail. */
export function AnswerButtons({ id }: { id: string }) {
  const [busy, start] = useTransition();
  const go = (mode: Answer) => start(async () => {
    const r = await startDraft({ mode, kind: "box", id }).catch(() => null);
    if (r?.ok) openCompose({ draft: r.draft, note: r.note }); else toast.error(r?.error || "PitchGix could not be reached. Try again.");
  });
  return (
    <div className="flex flex-wrap gap-2">
      {([["reply", "Reply"], ["replyAll", "Reply to all"], ["forward", "Forward"]] as [Answer, string][]).map(([mode, name]) => (
        <button key={mode} type="button" disabled={busy} onClick={() => go(mode)} className={cx(buttonClass("secondary"), "rounded-full px-5")}><Icon name={mode} size={16} />{name}</button>
      ))}
    </div>
  );
}

/** One email of a conversation of the mailbox. Closed it is one line; open it is read from there, or from the kept text. */
export function BoxMail({ id, from, email, to, at, snippet, out, start: first, newest }: { id: string; from: string; email: string; to: string; at: string; snippet: string; out: boolean; /** open at the start */ start: boolean; newest?: boolean }) {
  const browser = useBrowser();
  const [open, setOpen] = useState(first), [o, setO] = useState<Original | null>(null), [error, setError] = useState(""), [pictures, setPictures] = useState(false);
  const [busy, start] = useTransition();
  const load = useCallback((withPictures: boolean) => start(async () => {
    setError("");
    const r = await originalAction(id, withPictures).catch(() => null);
    if (r?.ok) { setO(r.original); setPictures(withPictures); } else setError(r?.error || "PitchGix could not be reached. Try again.");
  }), [id]);
  const asked = useRef(false);
  useEffect(() => { if (open && !asked.current) { asked.current = true; load(false); } }, [open, load]);
  return (
    <article className={cx("rounded-xl border border-[var(--pgx-card-border)] bg-surface", newest && "shadow-sm")}>
      <div className="flex items-start gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <span className={cx("grid size-9 shrink-0 place-items-center rounded-full border border-[var(--pgx-card-border)] text-sm font-semibold uppercase", out ? "bg-brand-100 text-brand-800" : "bg-slate-100 text-slate-700")} aria-hidden>{(from || email).slice(0, 1)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm"><b className="font-semibold text-slate-900">{out ? "You" : from || email}</b>{!out && from && open && <span className="ml-1.5 text-xs text-slate-500">{email}</span>}</span>
            <span className={cx("block text-xs text-slate-500", open ? "break-words" : "truncate")}>{open ? `To: ${to}` : snippet}</span>
          </span>
        </button>
        <span className="flex shrink-0 items-center gap-1 text-xs tabular-nums text-slate-500"><time dateTime={at}>{browser ? new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : ""}</time>{open && <MessageTools kind="box" id={id} blocked={false} />}</span>
      </div>
      {open && (
        <div className="border-t border-[var(--pgx-line)] px-4 py-3">
          {o ? <>
            {o.remote && !pictures && <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">Pictures are not shown: they tell the sender that you opened the email.<button type="button" disabled={busy} onClick={() => load(true)} className="font-medium text-brand-700 hover:underline">{busy ? "Loading…" : "Show pictures"}</button></p>}
            {o.html ? <SafeHtml html={(pictures ? CSP_PICTURES : CSP) + o.html} /> : <p className="whitespace-pre-wrap text-sm text-slate-700">{snippet}</p>}
            {o.files.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{o.files.map((f) => <li key={f.n} className="max-w-full"><a href={`/api/mail/original/${id}?file=${f.n}`} className={chip}><Icon name="clip" size={14} /><span className="truncate">{f.name}</span><span className="text-xs text-slate-500">{f.size}</span></a></li>)}</ul>}
          </> : error ? <div className="space-y-2"><p className="whitespace-pre-wrap text-sm text-slate-700">{snippet}</p><Notice tone="amber">{error} <button type="button" onClick={() => load(false)} className="font-medium underline">Try again</button></Notice></div>
            : <div role="status" aria-label="Reading the email" className="space-y-2 py-1"><p className="text-sm text-slate-700">{snippet}</p>{["w-11/12", "w-4/5", "w-2/3"].map((w) => <span key={w} className={cx("block h-3 animate-pulse rounded bg-slate-200 motion-reduce:animate-none", w)} />)}</div>}
        </div>
      )}
    </article>
  );
}
