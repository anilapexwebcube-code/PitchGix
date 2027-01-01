"use client";
// Compose: a window for writing one email, bottom right like in Gmail (the whole screen on a phone, or when enlarged).
// What is typed is saved as a draft on the server while typing, and in this browser until the server has it.
import { useCallback, useEffect, useId, useRef, useState, useTransition, type KeyboardEvent } from "react";
import Link from "next/link";
import { unstable_isUnrecognizedActionError as isOldVersion } from "next/navigation";
import type { Editor } from "@tiptap/react";
import { loadCompose, savedReplyFor, sendEmail, templateFor } from "@/app/(app)/inbox/compose-actions";
import { aiWriteAction, deleteDraftsAction, planBulkAction, queueDraftAction, saveDraftAction, startBulkAction } from "@/app/(app)/inbox/mail-actions";
import type { ComposeSetup } from "@/lib/compose";
import type { BulkPlan } from "@/lib/webmail/bulk";
import { joinChips, movePerson, toChips, type Dragged, type Field } from "@/lib/recipients";
import { MISSING_RE } from "@/lib/saved-replies";
import { SpamTest } from "./spam-test";
import { NEW_BULK, PART_BYTES, fileSize, isProgram, type Draft, type DraftFile } from "@/lib/webmail/shared";
import { dropLocal, hasText, keepLocal } from "./compose";
import { BulkFields, BulkReview, FollowUps } from "./compose-bulk";
import { People } from "./compose-people";
import { useConfirm } from "./confirm";
import { Icon } from "./icons";
import { LinkForm } from "./link-form";
import { EmojiGrid, FormatBar, MailEditor } from "./mail-editor";
import { MenuHead, MenuItem, MenuLine, Pop } from "./pop";
import { toast } from "./toast";
import { Notice, buttonClass, cx } from "./ui";
import { WhenMenu, whenText } from "./when-menu";

const words = (html: string) => html.replace(/<\/(p|div|li|h2|blockquote)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const input = ({ id, mailboxId, to, cc, bcc, subject, html, options }: Draft) => ({ id, mailboxId, to, cc, bcc, subject, html, options });

const PHONE = "(max-width: 639.98px)";
const line = "flex min-h-11 shrink-0 items-center gap-2 border-b border-[var(--pgx-card-border)] px-4";
const bare = "min-w-0 flex-1 bg-transparent py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-500 max-sm:text-base";
const iconButton = "grid size-9 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-40";
const JOBS = [["polish", "Polish"], ["formal", "More formal"], ["friendly", "More friendly"], ["shorter", "Shorter"], ["longer", "More detail"]] as const;

type Upload = { key: string; name: string; size: number; done: number; error?: string };

export function ComposeWindow({ userId, start, call, small, big, right, top, note, onSize, onClose, onQueued, onStarted }: {
  userId: string; start: Draft; call: number; small: boolean; big: boolean; right: number; top: boolean; note?: string;
  onSize: (v: { small?: boolean; big?: boolean }) => void; onClose: () => void; onQueued: (d: Draft, at: string | null) => void; onStarted: (d: Draft, text: string, at: string | null) => void;
}) {
  const ask = useConfirm();
  const [draft, setDraft] = useState<Draft>(() => ({ ...start, ...Object.fromEntries((["to", "cc", "bcc"] as const).map((k) => [k, start[k].trim() && !/,\s*$/.test(start[k]) ? `${start[k].trim()}, ` : start[k]])) }));
  const [setup, setSetup] = useState<ComposeSetup | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [cc, setCc] = useState(!!start.cc), [bcc, setBcc] = useState(!!start.bcc);
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [error, setError] = useState(start.error ?? "");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [format, setFormat] = useState(true);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [saved, setSaved] = useState<"" | "saving" | "saved" | "failed">("");
  const [aiAsk, setAiAsk] = useState(""), [aiBusy, setAiBusy] = useState(false), [find, setFind] = useState("");
  const [review, setReview] = useState<{ plan: BulkPlan; at?: Date } | null>(null), [testing, setTesting] = useState(false);
  const [sending, startSending] = useTransition();
  const [filling, startFilling] = useTransition();
  const root = useRef<HTMLElement>(null), toField = useRef<HTMLInputElement>(null), picker = useRef<HTMLInputElement>(null), pictures = useRef<HTMLInputElement>(null);
  const titleId = useId(), errorId = useId();
  const set = useCallback((v: Partial<Draft>) => { setDraft((d) => ({ ...d, ...v })); setError(""); }, []);
  const option = (v: Partial<Draft["options"]>) => setDraft((d) => ({ ...d, options: { ...d.options, ...v } }));

  function move(text: string, to: Field, at?: number, from?: Dragged) {
    setDraft((d) => ({ ...d, ...movePerson({ to: d.to, cc: d.cc, bcc: d.bcc }, text, to, at, from) }));
    setError("");
    if (to === "cc") setCc(true);
    if (to === "bcc") setBcc(true);
  }
  const people = (field: Field) => ({ field, value: draft[field], onChange: (v: string) => set({ [field]: v }), onMove: move, dragged, onDrag: setDragged });

  const load = useCallback(() => {
    loadCompose().then((s) => {
      setSetup(s);
      setLoadError(false);
      // the mailbox of the draft, else the first that can still send today
      setDraft((d) => (s.mailboxes.some((m) => m.id === d.mailboxId) ? d : { ...d, mailboxId: (s.mailboxes.find((m) => m.status === "active" && m.left > 0) ?? s.mailboxes[0])?.id ?? "" }));
    }).catch(() => setLoadError(true));
  }, []);
  useEffect(load, [load]);

  // ---------- saving ----------
  const latest = useRef(draft), stored = useRef(JSON.stringify(input(start))), chain = useRef<Promise<boolean>>(Promise.resolve(true)), onServer = useRef(start.options.mode !== "new" || start.files.length > 0), closed = useRef(false);
  useEffect(() => { latest.current = draft; });
  const ready = setup?.ready ?? false;
  /** Saves what is there now. `force` also saves an empty email: a file needs a draft to belong to. */
  const flush = useCallback((force = false) => {
    chain.current = chain.current.then(async () => {
      const d = latest.current, now = JSON.stringify(input(d));
      if (closed.current || (now === stored.current && (onServer.current || !force)) || (!force && !onServer.current && !hasText(d))) return true;
      setSaved("saving");
      const r = await saveDraftAction(input(d)).catch(() => ({ ok: false as const, error: "" }));
      if (r.ok) { stored.current = now; onServer.current = true; if (JSON.stringify(input(latest.current)) === now) dropLocal(userId, d.id); }
      setSaved(r.ok ? "saved" : "failed");
      return r.ok;
    });
    return chain.current;
  }, [userId]);
  useEffect(() => {
    if (closed.current || JSON.stringify(input(draft)) === stored.current) return;
    if (hasText(draft)) keepLocal(userId, draft); else dropLocal(userId, draft.id);
    if (!ready) return;
    const timer = setTimeout(() => void flush(), 1200);
    return () => clearTimeout(timer);
  }, [draft, ready, flush, userId]);

  // Compose was pressed: go to the first thing to fill in
  useEffect(() => {
    const timer = setTimeout(() => {
      if (latest.current.to.trim()) root.current?.querySelector<HTMLElement>(".ProseMirror")?.focus(); else toField.current?.focus();
    }, 80);
    return () => clearTimeout(timer);
  }, [call]);

  // on a phone it covers the page: neither a tap, a scroll nor the Tab key may reach what is behind it
  useEffect(() => {
    if (!top) return;
    const media = matchMedia(PHONE), page = document.getElementById("pgx-page"), html = document.documentElement;
    const apply = () => {
      const cover = media.matches && !small;
      if (page) page.inert = cover;
      html.style.overflow = cover ? "hidden" : "";
    };
    const timer = setTimeout(apply); // after the menu, which frees the page when it closes
    media.addEventListener("change", apply);
    return () => { clearTimeout(timer); media.removeEventListener("change", apply); if (page) page.inert = false; html.style.overflow = ""; };
  }, [small, call, top]);

  const mailbox = setup?.mailboxes.find((m) => m.id === draft.mailboxId);
  const gaps = [...new Set([...`${draft.subject} ${words(draft.html)}`.matchAll(MISSING_RE)].map((m) => m[0]))];
  const none = setup?.mailboxes.length === 0;
  const uploading = uploads.some((u) => !u.error);
  const busy = sending || filling || aiBusy;
  const attached = draft.files.filter((f) => !f.inline);
  // pictures that were taken out of the text again do not count
  const bytes = draft.files.filter((f) => !f.inline || draft.html.includes(f.id)).reduce((n, f) => n + f.size, 0);
  const max = mailbox?.maxFiles ?? Infinity;
  const bulk = draft.options.bulk, track = draft.options.track ?? setup?.track ?? false;
  const isAnswer = draft.options.mode === "reply", isForward = draft.options.mode === "forward";
  const focusText = () => root.current?.querySelector<HTMLElement>(".ProseMirror")?.focus();

  // a pressed button is switched off while it works and loses the keyboard focus: give it back to the message
  const wasBusy = useRef(false);
  useEffect(() => {
    const done = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (!done) return;
    const timer = setTimeout(() => { if (document.activeElement === document.body) focusText(); }, 80);
    return () => clearTimeout(timer);
  }, [busy]);

  // ---------- files ----------
  async function upload(file: File, inline: boolean) {
    const key = crypto.randomUUID(), patch = (v: Partial<Upload>) => setUploads((us) => us.map((u) => (u.key === key ? { ...u, ...v } : u)));
    setUploads((us) => [...us, { key, name: file.name || "picture.png", size: file.size, done: 0 }]);
    try {
      if (!file.size) throw new Error("This file is empty.");
      if (isProgram(file.name)) throw new Error("Mail services refuse programs and scripts. Share a link instead.");
      if (!(await flush(true))) throw new Error("The draft could not be saved. Try again.");
      const q = new URLSearchParams({ draft: draft.id, name: file.name || "picture.png", type: file.type, size: String(file.size), ...(inline ? { inline: "1" } : {}) });
      const call = async (url: string, method: string, part: Blob) => {
        const r = await fetch(url, { method, body: part, headers: { "Content-Type": "application/octet-stream" } });
        const j = (await r.json().catch(() => ({}))) as DraftFile & { error?: string };
        if (!r.ok) throw new Error(j.error || "The upload did not work. Try again.");
        return j;
      };
      const f = await call(`/api/mail/files?${q}`, "POST", file.slice(0, PART_BYTES));
      for (let at = PART_BYTES; at < file.size; at += PART_BYTES) {
        patch({ done: at });
        await call(`/api/mail/files/${f.id}?at=${at}`, "PUT", file.slice(at, at + PART_BYTES));
      }
      if (closed.current) return;
      const clean = { id: f.id, name: f.name, mime: f.mime, size: f.size, inline: f.inline };
      setDraft((d) => ({ ...d, files: [...d.files, clean] }));
      setUploads((us) => us.filter((u) => u.key !== key));
      if (inline) editor?.chain().focus().insertContent({ type: "picture", attrs: { src: `/api/mail/files/${f.id}`, alt: f.name } }).run();
    } catch (e) { patch({ error: (e as Error).message || "The upload did not work." }); }
  }
  const attach = (files: Iterable<File>, inline = false) => { for (const f of files) void upload(f, inline); };
  function removeFile(f: DraftFile) {
    setDraft((d) => ({ ...d, files: d.files.filter((x) => x.id !== f.id) }));
    fetch(`/api/mail/files/${f.id}`, { method: "DELETE" }).then((r) => { if (!r.ok) throw new Error(); }).catch(() => { setDraft((d) => ({ ...d, files: [...d.files, f] })); toast.error("The file could not be removed. Try again."); });
  }

  // ---------- sending ----------
  /** Bulk: shows who gets it and what to fix first. Nothing goes out before the user starts it there. */
  function look(at?: Date) {
    setError("");
    startSending(async () => {
      const r = await planBulkAction(input(draft)).catch(() => null);
      if (r?.ok) setReview({ plan: r.plan, at }); else setError(r?.error || "PitchGix could not be reached. Your message is kept. Try again.");
    });
  }
  function startBulk() {
    const at = review?.at;
    startSending(async () => {
      await chain.current;
      const r = await startBulkAction(input(draft), at?.toISOString()).catch(() => null);
      if (!r?.ok) { setReview(null); setError(r?.error || "PitchGix could not be reached. Try again; nobody gets it twice."); return; }
      closed.current = true;
      dropLocal(userId, draft.id);
      onStarted(draft, r.message || "", at ? whenText(at) : null);
    });
  }
  function setBulk(on: boolean) {
    if (on && draft.files.length) { setError("A bulk email cannot carry files or pictures: they push it into spam. Remove them first, or put them online and add a link."); return; }
    setError("");
    // a bulk email has no Cc or Bcc: those people get their own email too
    if (on && (draft.cc.trim() || draft.bcc.trim())) set({ to: joinChips([draft.to, draft.cc, draft.bcc].flatMap((x) => { const c = toChips(x); return [...c.chips, c.typing.trim()].filter(Boolean); })), cc: "", bcc: "" });
    option({ bulk: on ? { ...NEW_BULK, mailboxes: draft.mailboxId ? [draft.mailboxId] : [] } : undefined, ...(on ? { plain: false } : {}) });
  }

  async function send(at?: Date) {
    if (busy || !setup || none) return;
    if (bulk) return look(at);
    if (!draft.to.replace(/[,\s]/g, "")) { setError("Add the email address of the person you write to."); toField.current?.focus(); return; }
    if (uploading) { setError("A file is still being uploaded. Wait a moment, then press Send again."); return; }
    if (bytes > max) { setError(`The files are ${fileSize(bytes)} together. ${mailbox?.email} sends ${fileSize(max)} at most. Remove a file or share it with a link.`); return; }
    if (!hasText({ ...draft, to: "", cc: "", bcc: "", subject: "" })) { setError("Write a message first."); focusText(); return; }
    if (!draft.subject.trim() && !(await ask({ title: "Send without a subject?", message: "Emails with no subject are easy to miss and end up in spam more often.", confirmLabel: "Send anyway", cancelLabel: "Add a subject" }))) return;
    if (!attached.length && /\b(attached|attachment|enclosed|attach kiya|attach kar)\b/i.test(words(draft.html)) && !(await ask({ title: "Send without a file?", message: "Your message mentions an attachment, but no file is attached.", confirmLabel: "Send anyway", cancelLabel: "Go back" }))) return;
    setError("");
    startSending(async () => {
      try {
        if (!setup.ready) {
          const r = await sendEmail(input(draft));
          if (!r?.ok) { setError(r?.error || "The email did not go out. Try again."); return; }
          toast.success(r.message || "Email sent.");
          closed.current = true;
          dropLocal(userId, draft.id);
          onClose();
          return;
        }
        await chain.current; // a save that is on its way goes first
        const r = await queueDraftAction(input(draft), at?.toISOString());
        if (!r?.ok) { setError(r?.error || "The email did not go out. Try again."); return; }
        closed.current = true;
        dropLocal(userId, draft.id);
        onQueued(draft, at ? whenText(at) : null);
      } catch (e) {
        setError(isOldVersion(e)
          ? "PitchGix was updated. Your message is kept: reload the page, open Compose and press Send again."
          : "PitchGix could not be reached. Your message is kept. Check your connection and press Send again; it will not go out twice.");
      }
    });
  }

  async function close() {
    if (sending) return;
    if (ready && hasText(draft)) {
      if (await flush()) toast.success("Your draft is saved.", "Draft saved");
      else { keepLocal(userId, draft); toast.warning("The draft is only kept in this browser: the server could not be reached. Open Compose to go on with it."); }
    } else if (ready && onServer.current) { closed.current = true; await deleteDraftsAction([draft.id]).catch(() => undefined); }
    closed.current = true;
    onClose();
  }
  async function discard() {
    if (hasText(draft) && !(await ask({ title: "Discard this email?", message: "What you wrote is deleted, with its files. This cannot be undone.", confirmLabel: "Discard", tone: "danger" }))) return;
    closed.current = true;
    await chain.current;
    dropLocal(userId, draft.id);
    if (onServer.current) await deleteDraftsAction([draft.id]).catch(() => toast.error("The draft could not be deleted. You find it in Drafts."));
    onClose();
  }

  // ---------- templates, saved replies, AI ----------
  const replaceText = (html: string) => { editor?.commands.setContent(html, { emitUpdate: true }); setTimeout(focusText, 60); };
  async function pickTemplate(templateId: string) {
    if (words(draft.html) && !(await ask({ title: "Use this template?", message: "It replaces the subject and message you have now.", confirmLabel: "Use template" }))) return;
    startFilling(async () => {
      try {
        const r = await templateFor({ templateId, to: bulk ? "" : draft.to, mailboxId: draft.mailboxId, raw: !!bulk });
        if (!r.ok) { setError(r.error); return; }
        set({ subject: r.subject });
        replaceText(r.html);
      } catch { setError("The template could not be opened. Check your connection and try again."); }
    });
  }
  function pickReply(replyId: string) {
    startFilling(async () => {
      try {
        const r = await savedReplyFor({ replyId, to: draft.to });
        if (!r.ok) { setError(r.error); return; }
        editor?.chain().focus().insertContent(r.html).run();
        option({ used: [...new Set([...draft.options.used, replyId])].slice(0, 20) });
      } catch { setError("The saved reply could not be opened. Check your connection and try again."); }
    });
  }
  async function ai(job: "write" | (typeof JOBS)[number][0]) {
    setAiBusy(true);
    setError("");
    const before = editor?.getHTML() ?? "", subject = draft.subject;
    try {
      const r = await aiWriteAction({ job, ask: aiAsk, text: words(draft.html).slice(0, 10_000), subject });
      if (!r.ok) { setError(r.error); return; }
      replaceText(r.html);
      if (!subject.trim() && r.subject) set({ subject: r.subject });
      if (words(before)) toast.action("Read it before you send it.", { title: "Rewritten by AI", label: "Undo", run: () => { replaceText(before); set({ subject }); }, ms: 12_000 });
    } catch { setError("The AI could not be reached. Try again."); }
    finally { setAiBusy(false); }
  }
  function togglePlain() {
    if (!draft.options.plain) replaceText(words(draft.html).split(/\n+/).map((x) => `<p>${escapeText(x)}</p>`).join(""));
    option({ plain: !draft.options.plain });
  }

  const enter = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); void send(); } };
  const cannotSend = busy || !setup || none || (!bulk && mailbox && (mailbox.status !== "active" || mailbox.left === 0));
  const wanted = find.trim().toLowerCase(), match = (s: string) => !wanted || s.toLowerCase().includes(wanted);
  const title = draft.subject.trim() || (isAnswer ? "Reply" : isForward ? "Forward" : bulk ? "New bulk email" : "New message");

  return (
    <>
      {big && !small && <div className="fixed inset-0 z-40 hidden bg-slate-950/50 sm:block" onClick={() => onSize({ big: false })} aria-hidden />}
      <section ref={root} data-corner="full" role="dialog" aria-labelledby={titleId} onKeyDownCapture={enter} style={{ "--right": `${right}px` } as React.CSSProperties}
        onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); void close(); } }}
        onDragOver={(e) => { if (ready && !bulk && e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
        onDrop={(e) => { if (ready && !bulk && e.dataTransfer.files.length && !e.defaultPrevented) { e.preventDefault(); attach(e.dataTransfer.files); } }}
        className={cx("fixed z-50 flex flex-col overflow-hidden border border-[var(--pgx-card-border)] bg-surface text-slate-900 shadow-2xl",
          small ? "bottom-0 right-4 w-72 rounded-t-2xl sm:right-[var(--right)]"
            : big ? "inset-0 sm:inset-x-[max(2rem,calc(50vw-32rem))] sm:inset-y-10 sm:rounded-2xl"
              : "inset-0 sm:inset-auto sm:bottom-0 sm:right-[var(--right)] sm:h-[min(41rem,calc(100dvh-4rem))] sm:w-[min(38rem,calc(100vw-4rem))] sm:rounded-t-2xl")}>
        <header className="flex h-11 shrink-0 items-center gap-0.5 border-b border-[var(--pgx-card-border)] bg-slate-100 pl-4 pr-1.5" onDoubleClick={() => onSize({ small: !small })}>
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
          <button type="button" onClick={() => onSize({ small: !small })} aria-expanded={!small} aria-label={small ? "Open the email again" : "Minimise"} title={small ? "Open" : "Minimise"} className={iconButton}><Icon name={small ? "sortUp" : "minimise"} size={16} /></button>
          <button type="button" onClick={() => onSize({ small: false, big: small || !big })} aria-label={big && !small ? "Leave full screen" : "Full screen"} title={big && !small ? "Leave full screen" : "Full screen"} className={cx(iconButton, "max-sm:hidden")}><Icon name={big && !small ? "window" : "expand"} size={15} /></button>
          <button type="button" onClick={() => void close()} disabled={sending} aria-label="Save and close" title="Save and close" className={iconButton}><Icon name="x" size={17} /></button>
        </header>

        <div className={cx("flex min-h-0 flex-1 flex-col", small && "hidden")}>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
            {none && <div className="p-4 pb-0"><Notice tone="amber">Connect a mailbox first: emails go out from your own address. <Link href="/mailboxes/new" onClick={() => void close()} className="font-medium underline">Connect a mailbox</Link></Notice></div>}
            {loadError && !setup && <div className="p-4 pb-0"><Notice tone="red">Your mailboxes could not be loaded. <button type="button" onClick={load} className="font-medium underline">Try again</button></Notice></div>}
            {note && <div className="p-4 pb-0"><Notice tone="amber">{note}</Notice></div>}
            {ready && draft.options.mode === "new" && (
              <div role="group" aria-label="Who gets it" className="flex shrink-0 gap-1 border-b border-[var(--pgx-card-border)] px-3 py-2">
                {([[false, "compose", "One email"], [true, "megaphone", "Bulk, one email each"]] as const).map(([on, icon, name]) => (
                  <button key={name} type="button" aria-pressed={!!bulk === on} onClick={() => { if (!!bulk !== on) setBulk(on); }}
                    className={cx("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500", !!bulk === on ? "border-brand-500 bg-brand-50 text-brand-800" : "border-slate-300 text-slate-600 hover:bg-slate-100")}><Icon name={icon} size={14} />{name}</button>
                ))}
              </div>
            )}
            {bulk && setup ? <BulkFields setup={setup} bulk={bulk} people={draft.to} onPeople={(to) => set({ to })} onChange={(v) => { option({ bulk: { ...bulk, ...v } }); setError(""); }} onVariable={(text) => editor?.chain().focus().insertContent(text).run()} /> : <>
            <div className={line}>
              <label htmlFor={`${titleId}-from`} className="w-14 shrink-0 text-sm text-slate-500">From</label>
              <select id={`${titleId}-from`} value={draft.mailboxId} onChange={(e) => set({ mailboxId: e.target.value })} disabled={!setup || none} className={cx(bare, "cursor-pointer truncate pr-7!")}>
                {!setup && <option value={draft.mailboxId}>Loading…</option>}
                {none && <option value="">No mailbox connected</option>}
                {setup?.mailboxes.map((m) => (
                  <option key={m.id} value={m.id} disabled={m.status !== "active" || m.left === 0} className="bg-surface">
                    {m.email}{m.status !== "active" ? ` (${m.status === "error" ? "not working" : m.status})` : m.left === 0 ? " (today's limit is used up)" : ` (${m.left} left today)`}
                  </option>
                ))}
              </select>
            </div>
            <People {...people("to")} inputRef={toField}>
              {!cc && <button type="button" onClick={() => setCc(true)} className="rounded-md px-1.5 py-1 text-sm font-medium text-slate-600 hover:text-brand-700 hover:underline">Cc</button>}
              {!bcc && <button type="button" onClick={() => setBcc(true)} className="rounded-md px-1.5 py-1 text-sm font-medium text-slate-600 hover:text-brand-700 hover:underline">Bcc</button>}
            </People>
            {/* while a chip is dragged both lines are there to drop it on */}
            {(cc || dragged) && <People {...people("cc")} />}
            {(bcc || dragged) && <People {...people("bcc")} />}
            </>}
            <div className={line}>
              <input aria-label="Subject" placeholder="Subject" value={draft.subject} maxLength={300} onChange={(e) => set({ subject: e.target.value })} autoComplete="off" className={cx(bare, "font-medium")} />
            </div>
            {/* the text takes all the room that is left, and a click anywhere in it starts typing */}
            <div className="flex flex-1 shrink-0 flex-col" onClick={(e) => { if (e.target === e.currentTarget) editor?.commands.focus("end"); }}>
              <MailEditor html={start.html} label="Message" onReady={setEditor}
                onChange={(html) => { setError(""); setDraft((d) => (d.html === html ? d : { ...d, html })); }}
                onPictures={(files) => { if (!ready || bulk) return false; attach(files, true); return true; }} />
              {(isAnswer || isForward) && <p className="mx-4 mb-3 rounded-lg border border-[var(--pgx-card-border)] bg-slate-50 px-3 py-2 text-xs text-slate-600">{isAnswer ? "Their email is quoted below your answer, and it stays in the same thread." : "The original email is added below your message."}</p>}
              {bulk && <FollowUps list={bulk.follow} onChange={(follow) => option({ bulk: { ...bulk, follow } })} />}
              {testing && setup && <div className="mx-4 mb-3"><SpamTest mailboxId={bulk ? bulk.mailboxes[0] ?? "" : draft.mailboxId} subject={draft.subject} html={draft.html} onClose={() => setTesting(false)} /></div>}
              {gaps.length > 0 && <div className="mx-4 mb-3"><Notice tone="amber">Replace {gaps.slice(0, 5).join(", ")} with the real value before sending.</Notice></div>}
              {(attached.length > 0 || uploads.length > 0) && (
                <ul aria-label="Files" className="mx-4 mb-3 space-y-1.5">
                  {attached.map((f) => (
                    <li key={f.id} className="flex items-center gap-2 rounded-lg border border-[var(--pgx-card-border)] bg-slate-50 py-1 pl-3 pr-1 text-sm">
                      <Icon name="clip" size={14} className="text-slate-500" />
                      <a href={`/api/mail/files/${f.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-medium text-brand-700 hover:underline">{f.name}</a>
                      <span className="text-xs text-slate-500">{fileSize(f.size)}</span>
                      <button type="button" onClick={() => removeFile(f)} aria-label={`Remove ${f.name}`} className={cx(iconButton, "size-7")}><Icon name="x" size={14} /></button>
                    </li>
                  ))}
                  {uploads.map((u) => (
                    <li key={u.key} role={u.error ? "alert" : "status"} className={cx("relative flex items-center gap-2 overflow-hidden rounded-lg border py-1 pl-3 pr-1 text-sm", u.error ? "border-red-300 bg-red-50 text-red-700" : "border-[var(--pgx-card-border)] bg-slate-50")}>
                      <span className="min-w-0 flex-1 truncate">{u.name}{u.error && <span className="ml-2">{u.error}</span>}</span>
                      {u.error ? <button type="button" onClick={() => setUploads((us) => us.filter((x) => x.key !== u.key))} aria-label="Close this message" className={cx(iconButton, "size-7")}><Icon name="x" size={14} /></button>
                        : <span className="py-1 pr-2 text-xs text-slate-500">Uploading… {Math.round((u.done / Math.max(1, u.size)) * 100)}%</span>}
                      {!u.error && <span className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-brand-500 transition-transform" style={{ transform: `scaleX(${Math.max(0.05, u.done / Math.max(1, u.size))})` }} />}
                    </li>
                  ))}
                </ul>
              )}
              {bytes > max && <div className="mx-4 mb-3"><Notice tone="amber">The files are {fileSize(bytes)} together. This mailbox sends {fileSize(max)} at most.</Notice></div>}
            </div>
          </div>

          <footer className="shrink-0 space-y-2 px-3 pb-3 pt-2">
            {error && <p id={errorId} role="alert" className="max-h-32 overflow-y-auto rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            {format && editor && !draft.options.plain && <FormatBar editor={editor} />}
            <div className="flex flex-wrap items-center gap-0.5">
              <span className="mr-1.5 inline-flex">
                <button type="button" onClick={() => void send()} disabled={cannotSend} aria-describedby={error ? errorId : undefined} title="Ctrl + Enter" className={cx(buttonClass("primary"), "h-9 px-5", ready ? "rounded-r-none" : "")}>{bulk ? (sending ? "Checking…" : "Check and send") : sending ? "Sending…" : "Send"}</button>
                {ready && (
                  <Pop label="More ways to send" disabled={busy || !setup || none || (!bulk && mailbox?.status !== "active")} panel="w-auto" className={cx(buttonClass("primary"), "h-9 rounded-l-none border-l border-l-white/40 px-2")} trigger={<Icon name="chevronDown" size={15} />}>
                    {(shut) => <WhenMenu kind="send" onPick={(d) => { shut(); void send(d); }} />}
                  </Pop>
                )}
              </span>
              <button type="button" aria-pressed={format} aria-label="Formatting" title="Formatting" disabled={draft.options.plain} onClick={() => setFormat(!format)} className={cx(iconButton, "text-[0.9375rem] font-semibold", format && !draft.options.plain && "bg-brand-100 text-brand-800")}>Aa</button>
              {setup?.ai && (
                <Pop label="Help me write" menu={false} disabled={busy} panel="w-80 p-3" className={iconButton} trigger={<Icon name="wand" size={17} />}>
                  {(shut) => (
                    <div className="space-y-3">
                      <label className="block text-xs font-semibold text-slate-500">What should the email say?
                        <textarea data-autofocus value={aiAsk} onChange={(e) => setAiAsk(e.target.value)} rows={3} maxLength={2000} placeholder="Ask for their guest post price for a travel website"
                          className="mt-1.5 w-full resize-y rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-2.5 py-2 text-sm font-normal text-slate-900" />
                      </label>
                      <button type="button" disabled={!aiAsk.trim()} onClick={() => { shut(); void ai("write"); }} className={cx(buttonClass("primary", "sm"), "w-full")}>Write it</button>
                      {words(draft.html) && <div className="flex flex-wrap gap-1.5 border-t border-[var(--pgx-line)] pt-3">{JOBS.map(([k, label]) => <button key={k} type="button" onClick={() => { shut(); void ai(k); }} className={buttonClass("secondary", "sm")}>{label}</button>)}</div>}
                    </div>
                  )}
                </Pop>
              )}
              {ready && !bulk && <button type="button" disabled={busy} onClick={() => picker.current?.click()} aria-label="Attach files" title="Attach files" className={iconButton}><Icon name="clip" size={17} /></button>}
              {editor && !draft.options.plain && <Pop label="Insert link" menu={false} disabled={busy} className={iconButton} trigger={<Icon name="link" size={17} />}>{(shut) => <LinkForm editor={editor} close={shut} />}</Pop>}
              {editor && <Pop label="Insert emoji" disabled={busy} className={iconButton} trigger={<Icon name="smile" size={17} />}>{(shut) => <EmojiGrid onPick={(x) => { shut(); editor.chain().focus().insertContent(x).run(); }} />}</Pop>}
              {ready && !bulk && !draft.options.plain && <button type="button" disabled={busy} onClick={() => pictures.current?.click()} aria-label="Insert a picture" title="Insert a picture" className={iconButton}><Icon name="image" size={17} /></button>}
              <input ref={picker} type="file" multiple hidden onChange={(e) => { attach([...(e.target.files ?? [])]); e.target.value = ""; }} />
              <input ref={pictures} type="file" multiple hidden accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => { attach([...(e.target.files ?? [])], true); e.target.value = ""; }} />

              <span className="ml-auto flex items-center gap-0.5">
                <Pop label="More options" className={iconButton} trigger={<Icon name="more" size={18} strokeWidth={3} />}>
                  {(shut) => <>
                    <MenuItem icon="expand" onClick={() => { shut(); onSize({ big: !big }); }}>{big ? "Leave full screen" : "Full screen"}</MenuItem>
                    <MenuItem icon="compose" active={draft.options.signature} note={mailbox && !mailbox.signature ? "None set" : undefined} onClick={() => { shut(); option({ signature: !draft.options.signature }); }}>Add my signature</MenuItem>
                    {setup && <MenuItem icon="eye" active={track && setup.canTrack && !draft.options.plain} note={setup.canTrack ? undefined : "Needs a public address"} onClick={() => { shut(); if (!setup.canTrack) { toast.info("PitchGix has no public address yet, so opens and clicks cannot be counted. An admin sets it in Settings."); return; } option({ track: !track }); }}>Track opens and clicks</MenuItem>}
                    {ready && <MenuItem icon="spam" onClick={() => { shut(); setTesting(true); }}>Spam test</MenuItem>}
                    {!bulk && <MenuItem icon="templates" active={draft.options.plain} onClick={() => { shut(); togglePlain(); }}>Plain text</MenuItem>}
                    <MenuLine />
                    <MenuItem icon="trash" danger onClick={() => { shut(); void discard(); }}>Discard draft</MenuItem>
                  </>}
                </Pop>
                <button type="button" onClick={() => void discard()} disabled={busy} aria-label="Discard draft" title="Discard draft" className={iconButton}><Icon name="trash" size={17} /></button>
                {!!(setup?.replies.length || setup?.templates.length) && (
                  <Pop label="Quick Reply" tip={false} menu={false} disabled={busy} onOpen={() => setFind("")} panel="w-80" className="pgx-press ml-1 inline-flex h-9 items-center gap-1.5 rounded-[var(--pgx-r-ctl)] bg-gradient-to-r from-[#4f46e5] to-[#9333ea] px-3.5 text-sm font-semibold text-white disabled:opacity-50"
                    trigger={<><Icon name="sparkle" size={15} />{filling ? "Opening…" : "Quick Reply"}<Icon name="chevronDown" size={13} /></>}>
                    {(shut) => {
                      const replies = setup!.replies.filter((x) => match(`${x.title} ${x.body}`)), templates = setup!.templates.filter((x) => match(x.name));
                      return <>
                        <input data-autofocus value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search saved replies and templates" aria-label="Search saved replies and templates" className="mb-1 h-9 w-full rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-2.5 text-sm" />
                        {replies.length > 0 && <MenuHead>Saved replies</MenuHead>}
                        {replies.slice(0, 40).map((x) => <MenuItem key={x.id} icon="replyDesk" onClick={() => { shut(); pickReply(x.id); }}>{x.title}<span className="block truncate text-xs text-slate-500">{x.body}</span></MenuItem>)}
                        {templates.length > 0 && <MenuHead>Templates</MenuHead>}
                        {templates.slice(0, 40).map((x) => <MenuItem key={x.id} icon="templates" onClick={() => { shut(); void pickTemplate(x.id); }}>{x.name}</MenuItem>)}
                        {!replies.length && !templates.length && <p className="px-2.5 py-3 text-slate-500">Nothing found.</p>}
                      </>;
                    }}
                  </Pop>
                )}
              </span>
            </div>
            <p aria-live="polite" className="px-1 text-xs text-slate-500">
              {aiBusy ? "The AI is writing…" : saved === "failed" ? "The draft is kept in this browser. The server could not save it yet." : saved === "saving" ? "Saving…" : saved === "saved" ? "Draft saved." : setup && !ready ? "The draft is kept in this browser until you send or discard it." : ""}
              {!aiBusy && draft.options.signature && mailbox?.signature && " Your signature is added."}
            </p>
          </footer>
        </div>
        {review && !small && <BulkReview plan={review.plan} at={review.at ? whenText(review.at) : null} busy={sending} onBack={() => { setReview(null); setTimeout(focusText, 60); }} onTest={() => { setReview(null); setTesting(true); }} onStart={startBulk} />}
      </section>
    </>
  );
}
