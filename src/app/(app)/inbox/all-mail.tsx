"use client";
// Offers to show all mail of a connected mailbox, shows how far it is, and looks for new mail while the inbox is open.
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { buttonClass, cx } from "@/components/ui";
import type { Feed } from "@/lib/webmail/box";
import { allMailAction, checkMailAction } from "./mail-actions";

const KEY = "pgx-all-mail-later", CHANGE = "pgx-all-mail";
const listen = (f: () => void) => { window.addEventListener(CHANGE, f); return () => window.removeEventListener(CHANGE, f); };
const later = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };

const nameOf = (f: Feed) => (f.provider === "gmail" ? "Gmail" : f.provider === "microsoft" ? "Outlook" : "the mailbox");
/** The sign-in, which asks for the missing permission. */
const again = (f: Feed) => `/api/oauth/${f.provider === "gmail" ? "google" : "microsoft"}/start?hint=${encodeURIComponent(f.email)}`;

export function AllMail({ feeds: given }: { feeds: Feed[] }) {
  const router = useRouter();
  const [now, setNow] = useState<{ of: Feed[]; feeds: Feed[] } | null>(null);
  const feeds = now?.of === given ? now.feeds : given;
  const hidden = useSyncExternalStore(listen, later, () => "all");
  const [busy, start] = useTransition();
  const props = useRef(given);
  useEffect(() => { props.current = given; });

  const loading = feeds.some((f) => f.on && !f.complete && !f.error);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, stop = false, runs = 0;
    const look = async () => {
      if (stop) return;
      let wait = 60_000;
      if (document.visibilityState === "visible") {
        const r = await checkMailAction().catch(() => null); // offline or a new version: tried again later
        if (stop) return;
        if (r) {
          setNow({ of: props.current, feeds: r.feeds });
          if (r.more) wait = 1500;
          // older mail comes in at the end of the list: the page itself is drawn again only now and then
          if (r.changed || (r.more && ++runs % 3 === 1)) router.refresh();
        }
      }
      timer = setTimeout(look, wait);
    };
    timer = setTimeout(look, loading ? 300 : 3000);
    return () => { stop = true; clearTimeout(timer); };
  }, [router, loading]);

  const turnOn = (list: Feed[]) => start(async () => {
    for (const f of list) {
      const r = await allMailAction(f.mailboxId, true).catch(() => null);
      if (!r?.ok) { toast.error(r?.error || "PitchGix could not be reached. Try again."); return; }
    }
    toast.success("The newest mail comes first. Older mail follows while you work.", "Reading your mail");
  });
  const noted = (key: string) => hidden === "all" || hidden.split(",").includes(key);
  const hide = (keys: string[]) => { try { localStorage.setItem(KEY, [hidden, ...keys].filter(Boolean).join(",")); } catch { /* private mode */ } window.dispatchEvent(new Event(CHANGE)); };
  const oneWay = feeds.filter((f) => f.on && !f.write && f.provider !== "smtp" && !noted(`w:${f.mailboxId}`));
  const off = feeds.filter((f) => !f.on && !noted(f.mailboxId)), reading = feeds.filter((f) => f.on && !f.complete), broken = feeds.filter((f) => f.on && f.error);
  const box = "mb-3 rounded-xl border border-[var(--pgx-card-border)] bg-surface px-4 py-3 text-sm";
  return (
    <>
      {off.length > 0 && (
        <section aria-label="All mail" className={cx(box, "flex flex-wrap items-center gap-x-4 gap-y-3")}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-800"><Icon name="allMail" size={19} /></span>
          <div className="min-w-60 flex-1">
            <p className="font-semibold text-slate-900">See all mail of {off.length > 1 ? `your ${off.length} mailboxes` : off[0].email} here, old and new</p>
            <p className="mt-0.5 text-slate-600">PitchGix then keeps who wrote, when, the subject and a one-line preview, also of personal emails, and the text of an email once you open it. Files stay in the mailbox. Only you see it, no admin.</p>
          </div>
          <span className="flex items-center gap-2">
            <button type="button" disabled={busy} onClick={() => turnOn(off)} className={buttonClass("primary")}>{busy ? "Starting…" : "Show all mail"}</button>
            <button type="button" onClick={() => hide(off.map((f) => f.mailboxId))} className={buttonClass("ghost")}>Not now</button>
          </span>
        </section>
      )}
      {oneWay.map((f) => (
        <section key={f.mailboxId} aria-label={`Connect ${f.email} again`} className={cx(box, "flex flex-wrap items-center gap-x-4 gap-y-3")}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-800"><Icon name="refresh" size={19} /></span>
          <div className="min-w-60 flex-1">
            <p className="font-semibold text-slate-900">Connect {f.email} again to control it from here</p>
            <p className="mt-0.5 text-slate-600">Until then its mail is shown, but read, star, archive, spam, trash and labels change only in PitchGix, not in {nameOf(f)}.</p>
          </div>
          <span className="flex items-center gap-2">
            <a href={again(f)} className={buttonClass("primary")}>Connect again</a>
            <button type="button" onClick={() => hide([`w:${f.mailboxId}`])} className={buttonClass("ghost")}>Not now</button>
          </span>
        </section>
      ))}
      {reading.filter((f) => !f.error).map((f) => {
        const part = f.total ? Math.min(99, Math.round((f.loaded / f.total) * 100)) : 0;
        return (
          <div key={f.mailboxId} className={box}>
            <p className="flex flex-wrap items-center justify-between gap-x-4 text-slate-700"><span>Reading the older mail of <b className="font-semibold text-slate-900">{f.email}</b>. You can go on working.</span><span className="tabular-nums text-slate-600">{f.loaded.toLocaleString("en-IN")}{f.total ? ` of ${f.total.toLocaleString("en-IN")}` : ""}</span></p>
            <div role="progressbar" aria-label={`Mail of ${f.email}`} aria-valuenow={part} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full origin-left rounded-full bg-brand-500 transition-transform duration-700" style={{ transform: `scaleX(${Math.max(1, part) / 100})` }} /></div>
          </div>
        );
      })}
      {broken.map((f) => <p key={f.mailboxId} role="status" className={cx(box, "text-amber-700")}><b className="font-semibold">{f.email}:</b> {f.error}</p>)}
    </>
  );
}

/** On the page of a mailbox: turns it on or off. */
export function AllMailSwitch({ feed: f }: { feed: Feed }) {
  const ask = useConfirm(), router = useRouter(), [busy, start] = useTransition();
  async function change() {
    if (f.on && !(await ask({ title: "Stop showing all mail?", message: `The list of emails of ${f.email} is removed from PitchGix, with the stars and labels you gave them here. Conversations with your contacts stay. Nothing changes in ${nameOf(f)}, and the labels stay in PitchGix.`, confirmLabel: "Stop and remove", tone: "danger" }))) return;
    start(async () => {
      const r = await allMailAction(f.mailboxId, !f.on).catch(() => null);
      if (r?.ok) { toast.success(r.message || "Saved."); router.refresh(); } else toast.error(r?.error || "PitchGix could not be reached. Try again.");
    });
  }
  return (
    <div className="space-y-3 text-sm text-slate-600">
      <p>{f.on ? (f.error ?? (f.complete ? `${f.loaded.toLocaleString("en-IN")} emails are in your inbox. New ones follow by themselves.` : `${f.loaded.toLocaleString("en-IN")}${f.total ? ` of ${f.total.toLocaleString("en-IN")}` : ""} emails read so far. It goes on while the inbox is open, and in the background.`))
        : "PitchGix then keeps who wrote, when, the subject and a one-line preview, also of personal emails, and the text of an email once you open it. Files stay in the mailbox. Only you see it, no admin."}</p>
      {f.on && <p>{f.write ? `What you do here (read, star, archive, spam, trash, labels) is done in ${nameOf(f)} too.` : f.provider === "smtp" ? "What you do here changes only in PitchGix." : <>What you do here changes only in PitchGix. <a href={again(f)} className="font-medium text-brand-700 underline">Connect it again</a> to change {nameOf(f)} too.</>}</p>}
      <button type="button" disabled={busy} onClick={() => void change()} className={buttonClass(f.on ? "secondary" : "primary")}>{busy ? "Saving…" : f.on ? "Stop showing all mail" : "Show all mail"}</button>
    </div>
  );
}
