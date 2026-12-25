"use client";
// Compose: a window for writing one email, bottom right like in Gmail (the whole screen on a phone).
// What is typed is kept in this browser until it is sent or discarded, so closing the window or the tab loses nothing.
import { useCallback, useEffect, useId, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { unstable_isUnrecognizedActionError as isOldVersion } from "next/navigation";
import { loadCompose, sendEmail, suggestRecipients, templateFor } from "@/app/(app)/inbox/compose-actions";
import type { ComposeSetup, Suggestion } from "@/lib/compose";
import { personText, splitRecipients } from "@/lib/recipients";
import { MISSING_RE } from "@/lib/saved-replies";
import { useConfirm } from "./confirm";
import { Icon } from "./icons";
import { RichEditor } from "./rich-editor";
import { toast } from "./toast";
import { Notice, buttonClass, cx } from "./ui";

type Draft = { id: string; mailboxId: string; to: string; cc: string; bcc: string; subject: string; html: string };
const fresh = (mailboxId = ""): Draft => ({ id: crypto.randomUUID(), mailboxId, to: "", cc: "", bcc: "", subject: "", html: "" });
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim();
const hasText = (d: Draft) => !!(d.to.trim() || d.cc.trim() || d.bcc.trim() || d.subject.trim() || words(d.html));

function readDraft(key: string): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(key) || "null") as Partial<Draft> | null;
    if (d && typeof d.id === "string") return { ...fresh(), ...Object.fromEntries(Object.entries(d).filter(([, v]) => typeof v === "string")) };
  } catch { /* no storage, or not ours */ }
  return fresh();
}

const PHONE = "(max-width: 639.98px)";
const line = "flex min-h-11 shrink-0 items-center gap-2 border-b border-[var(--pgx-card-border)] px-4";
const bare = "min-w-0 flex-1 bg-transparent py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-500 max-sm:text-base";
const iconButton = "grid size-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500";

/** To, Cc or Bcc: typed addresses, with the user's own contacts offered under the field. */
function People({ label, value, onChange, single, inputRef, children }: {
  label: string; value: string; onChange: (v: string) => void; single?: boolean; inputRef?: React.Ref<HTMLInputElement>; children?: ReactNode;
}) {
  const id = useId();
  const [found, setFound] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const asked = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const close = () => { asked.current++; clearTimeout(timer.current); setFound([]); setActive(-1); };

  function type(v: string) {
    onChange(v);
    close();
    const q = (single ? v : splitRecipients(v).at(-1) ?? "").trim();
    if (q.length < 2 || q.endsWith(">")) return;
    const n = asked.current;
    timer.current = setTimeout(() => {
      suggestRecipients(q).then((r) => { if (n === asked.current) setFound(r); }).catch(() => undefined); // typing it by hand still works
    }, 220);
  }
  function pick(s: Suggestion) {
    if (single) onChange(personText(s));
    else onChange([...splitRecipients(value).slice(0, -1).map((x) => x.trim()).filter(Boolean), personText(s)].join(", ") + ", ");
    close();
  }
  function keys(e: KeyboardEvent) {
    if (!found.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % found.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? found.length : a) - 1); }
    else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && active >= 0) { e.preventDefault(); pick(found[active]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  }
  return (
    <div className={cx(line, "relative")}>
      <label htmlFor={id} className="w-14 shrink-0 text-sm text-slate-500">{label}</label>
      <input id={id} ref={inputRef} value={value} onChange={(e) => type(e.target.value)} onKeyDown={keys} onBlur={close} className={bare}
        type="text" inputMode="email" autoComplete="off" autoCapitalize="off" spellCheck={false}
        role="combobox" aria-expanded={found.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined} />
      {children}
      {found.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label={`Contacts for ${label}`}
          className="absolute inset-x-3 top-full z-10 -mt-1 overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-surface py-1 shadow-xl">
          {found.map((s, i) => (
            <li key={s.email} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(s)}
              className={cx("flex cursor-pointer items-center gap-2 px-3 py-2 text-sm", i === active && "bg-brand-50")}>
              <span className="min-w-0 flex-1 truncate text-slate-900">{s.name || s.email}{s.name && <span className="ml-2 text-slate-500">{s.email}</span>}</span>
              {s.blocked && <span className="pgx-label shrink-0 rounded-full px-2 py-0.5 text-xs text-red-700">Do not contact</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ComposeWindow({ userId, call, onClose }: { userId: string; call: number; onClose: () => void }) {
  const key = `pgx-compose:${userId}`;
  const ask = useConfirm();
  const [draft, setDraft] = useState(() => readDraft(key));
  const [setup, setSetup] = useState<ComposeSetup | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [copies, setCopies] = useState(() => !!(draft.cc || draft.bcc));
  const [small, setSmall] = useState(false);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(0); // a new number starts the editor again with draft.html
  const [sending, startSending] = useTransition();
  const [filling, startFilling] = useTransition();
  const root = useRef<HTMLElement>(null), to = useRef<HTMLInputElement>(null);
  const titleId = useId(), errorId = useId();
  const set = (v: Partial<Draft>) => { setDraft((d) => ({ ...d, ...v })); setError(""); };

  const load = useCallback(() => {
    loadCompose().then((s) => {
      setSetup(s);
      setLoadError(false);
      // the mailbox of the draft or of the last email, else the first that can still send today
      setDraft((d) => (s.mailboxes.some((m) => m.id === d.mailboxId) ? d : { ...d, mailboxId: (s.mailboxes.find((m) => m.status === "active" && m.left > 0) ?? s.mailboxes[0])?.id ?? "" }));
    }).catch(() => setLoadError(true));
  }, []);
  useEffect(load, [load]);

  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(draft)); } catch { /* private mode or full */ } }, [key, draft]);

  // Compose was pressed: show the window and go to the first thing to fill in
  const [lastCall, setLastCall] = useState(call);
  if (call !== lastCall) { setLastCall(call); setSmall(false); }
  useEffect(() => {
    const timer = setTimeout(() => {
      if (to.current?.value) root.current?.querySelector<HTMLElement>(".ProseMirror")?.focus();
      else to.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [call]);

  // on a phone it covers the page: neither a tap, a scroll nor the Tab key may reach what is behind it
  useEffect(() => {
    const media = matchMedia(PHONE), page = document.getElementById("pgx-page"), html = document.documentElement;
    const apply = () => {
      const cover = media.matches && !small;
      if (page) page.inert = cover;
      html.style.overflow = cover ? "hidden" : "";
    };
    const timer = setTimeout(apply); // after the menu, which frees the page when it closes
    media.addEventListener("change", apply);
    return () => { clearTimeout(timer); media.removeEventListener("change", apply); if (page) page.inert = false; html.style.overflow = ""; };
  }, [small, call]);

  const mailbox = setup?.mailboxes.find((m) => m.id === draft.mailboxId);
  const gaps = [...new Set([...`${draft.subject} ${words(draft.html)}`.matchAll(MISSING_RE)].map((m) => m[0]))];
  const none = setup?.mailboxes.length === 0;
  const busy = sending || filling;
  // a pressed button is switched off while it works and loses the keyboard focus: give it back to the message
  const wasBusy = useRef(false);
  useEffect(() => {
    const done = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (!done) return;
    const timer = setTimeout(() => { if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>(".ProseMirror")?.focus(); }, 80);
    return () => clearTimeout(timer);
  }, [busy]);

  async function send() {
    if (busy || !setup || none) return;
    if (!draft.to.trim()) { setError("Add the email address of the person you write to."); to.current?.focus(); return; }
    if (!words(draft.html)) { setError("Write a message first."); root.current?.querySelector<HTMLElement>(".ProseMirror")?.focus(); return; }
    if (!draft.subject.trim() && !(await ask({ title: "Send without a subject?", message: "Emails with no subject are easy to miss and end up in spam more often.", confirmLabel: "Send anyway", cancelLabel: "Add a subject" }))) return;
    setError("");
    startSending(async () => {
      try {
        const r = await sendEmail(draft);
        if (!r?.ok) { setError(r?.error || "The email did not go out. Try again."); return; }
        toast.success(r.message || "Email sent.");
        try { localStorage.setItem(key, JSON.stringify(fresh(draft.mailboxId))); } catch { /* private mode */ }
        onClose();
      } catch (e) {
        setError(isOldVersion(e)
          ? "PitchGix was updated. Your message is kept: reload the page, open Compose and press Send again."
          : "PitchGix could not be reached. Your message is kept. Check your connection and press Send again; it will not go out twice.");
      }
    });
  }

  async function discard() {
    if (hasText(draft) && !(await ask({ title: "Discard this email?", message: "What you wrote is deleted. This cannot be undone.", confirmLabel: "Discard", tone: "danger" }))) return;
    try { localStorage.setItem(key, JSON.stringify(fresh(draft.mailboxId))); } catch { /* private mode */ }
    onClose();
  }

  async function pickTemplate(templateId: string) {
    if (!templateId) return;
    if (words(draft.html) && !(await ask({ title: "Use this template?", message: "It replaces the subject and message you have now.", confirmLabel: "Use template" }))) return;
    startFilling(async () => {
      try {
        const r = await templateFor({ templateId, to: draft.to, mailboxId: draft.mailboxId });
        if (!r.ok) { setError(r.error); return; }
        set({ subject: r.subject, html: r.html });
        setEditor((n) => n + 1);
      } catch { setError("The template could not be opened. Check your connection and try again."); }
    });
  }

  function keys(e: KeyboardEvent) {
    if (e.key === "Escape" && !e.defaultPrevented && !sending) { e.preventDefault(); onClose(); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); void send(); }
  }

  return (
    <section ref={root} role="dialog" aria-labelledby={titleId} onKeyDownCapture={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) keys(e); }} onKeyDown={(e) => { if (e.key === "Escape") keys(e); }}
      className={cx("fixed z-50 flex flex-col overflow-hidden border border-[var(--pgx-card-border)] bg-surface text-slate-900 shadow-2xl",
        small ? "bottom-0 right-4 w-72 rounded-t-2xl sm:right-8" : "inset-0 sm:inset-auto sm:bottom-0 sm:right-8 sm:h-[min(42rem,calc(100dvh-5rem))] sm:w-[min(38rem,calc(100vw-4rem))] sm:rounded-t-2xl")}>
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-[var(--pgx-card-border)] bg-slate-100 pl-4 pr-2">
        <h2 id={titleId} className="min-w-0 flex-1 truncate text-sm font-semibold">{draft.subject.trim() || "New email"}</h2>
        <button type="button" onClick={() => setSmall(!small)} aria-expanded={!small} aria-label={small ? "Open the email again" : "Minimise"} title={small ? "Open" : "Minimise"} className={iconButton}>
          <Icon name={small ? "expand" : "minimise"} size={16} />
        </button>
        <button type="button" onClick={onClose} disabled={sending} aria-label="Close and keep the draft" title="Close and keep the draft" className={iconButton}><Icon name="x" size={17} /></button>
      </header>

      <div className={cx("flex min-h-0 flex-1 flex-col", small && "hidden")}>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          {none && <div className="p-4 pb-0"><Notice tone="amber">Connect a mailbox first: emails go out from your own address. <Link href="/mailboxes/new" onClick={onClose} className="font-medium underline">Connect a mailbox</Link></Notice></div>}
          {loadError && !setup && <div className="p-4 pb-0"><Notice tone="red">Your mailboxes could not be loaded. <button type="button" onClick={load} className="font-medium underline">Try again</button></Notice></div>}
          <div className={line}>
            <label htmlFor={`${titleId}-from`} className="w-14 shrink-0 text-sm text-slate-500">From</label>
            <select id={`${titleId}-from`} value={draft.mailboxId} onChange={(e) => set({ mailboxId: e.target.value })} disabled={!setup || none} className={cx(bare, "cursor-pointer truncate")}>
              {!setup && <option value={draft.mailboxId}>Loading…</option>}
              {none && <option value="">No mailbox connected</option>}
              {setup?.mailboxes.map((m) => (
                <option key={m.id} value={m.id} disabled={m.status !== "active" || m.left === 0} className="bg-surface">
                  {m.email}{m.status !== "active" ? ` (${m.status === "error" ? "not working" : m.status})` : m.left === 0 ? " (today's limit is used up)" : ` (${m.left} left today)`}
                </option>
              ))}
            </select>
          </div>
          <People label="To" value={draft.to} onChange={(v) => set({ to: v })} single inputRef={to}>
            {!copies && <button type="button" onClick={() => setCopies(true)} className="shrink-0 rounded-md px-2 py-1.5 text-sm font-medium text-brand-700 hover:underline">Cc / Bcc</button>}
          </People>
          {copies && <>
            <People label="Cc" value={draft.cc} onChange={(v) => set({ cc: v })} />
            <People label="Bcc" value={draft.bcc} onChange={(v) => set({ bcc: v })} />
          </>}
          <div className={line}>
            <label htmlFor={`${titleId}-subject`} className="w-14 shrink-0 text-sm text-slate-500">Subject</label>
            <input id={`${titleId}-subject`} value={draft.subject} maxLength={300} onChange={(e) => set({ subject: e.target.value })} autoComplete="off" className={cx(bare, "font-medium")} />
          </div>
          {/* the editor takes all the room that is left, and a click anywhere in it starts typing */}
          <div className="flex flex-1 shrink-0 flex-col gap-3 p-4 [&>.om-editor]:flex [&>.om-editor]:flex-1 [&>.om-editor]:flex-col [&>.om-editor>:last-child]:grid [&>.om-editor>:last-child]:flex-1 [&>.om-editor>:last-child>div]:grid">
            <RichEditor key={editor} name="html" label="Message" defaultValue={draft.html} minHeight={220} onChange={(html) => { setError(""); setDraft((d) => (d.html === html ? d : { ...d, html })); }} />
            {gaps.length > 0 && <Notice tone="amber">Replace {gaps.slice(0, 5).join(", ")} with the real value before sending.</Notice>}
          </div>
        </div>

        <footer className="shrink-0 border-t border-[var(--pgx-card-border)] px-4 py-3">
          {error && <p id={errorId} role="alert" className="mb-3 max-h-32 overflow-y-auto rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void send()} disabled={busy || !setup || none || (mailbox && (mailbox.status !== "active" || mailbox.left === 0))} aria-describedby={error ? errorId : undefined} title="Ctrl + Enter" className={cx(buttonClass("primary"), "h-10 px-5")}>
              <Icon name="send" size={15} />{sending ? "Sending…" : "Send"}
            </button>
            {!!setup?.templates.length && (
              <select aria-label="Use a template" value="" disabled={busy} onChange={(e) => void pickTemplate(e.target.value)}
                className="h-10 w-36 min-w-0 rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-2.5 text-sm text-slate-700 hover:border-slate-400">
                <option value="">{filling ? "Opening…" : "Use template"}</option>
                {setup.templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            )}
            <button type="button" onClick={() => void discard()} disabled={busy} className={cx(buttonClass("danger"), "ml-auto h-10 px-3")}>Discard</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Your mailbox signature is added. The draft is kept in this browser until you send or discard it.</p>
        </footer>
      </div>
    </section>
  );
}
