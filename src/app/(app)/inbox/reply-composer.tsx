"use client";
// Inbox reply box with saved replies: type "/" (or use the button) to pick one; variables are filled from the contact and deal.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Input, Select, Textarea, cx } from "@/components/ui";
import { MISSING_RE, fillReply, rankReplies, type PickerReply } from "@/lib/saved-replies";
import { replyToContact } from "./actions";

type Mailbox = { id: string; email: string; status: string; fromName: string };
type Picker = { mode: "slash"; start: number } | { mode: "button" };

export function ReplyComposer({ contactId, mailboxes, defaultMailboxId, values, replies, placeholder, footer }: {
  contactId: string; mailboxes: Mailbox[]; defaultMailboxId: string; values: Record<string, string>; replies: PickerReply[]; placeholder: string; footer?: ReactNode;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // controlled, so a failed send keeps what was typed (React resets uncontrolled fields after every form action)
  const [text, setText] = useState("");
  const [mailboxId, setMailboxId] = useState(defaultMailboxId);
  const [used, setUsed] = useState<string[]>([]);
  const caret = useRef<[number, number] | null>(null);
  const missing = useMemo(() => [...new Set([...text.matchAll(MISSING_RE)].map((m) => m[1]))], [text]);

  const matches = useMemo(() => rankReplies(replies, query).slice(0, 8), [replies, query]);
  const mb = mailboxes.find((m) => m.id === mailboxId);
  const senderName = (mb?.fromName || "").trim();

  // once React has put the new text in, place the caret / selection that insert() asked for
  useLayoutEffect(() => {
    const el = ta.current, c = caret.current;
    if (!el || !c) return;
    caret.current = null;
    el.focus();
    el.setSelectionRange(c[0], c[1]);
  }, [text]);
  useEffect(() => { list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }); }, [active]);
  useEffect(() => { if (picker?.mode === "button") search.current?.focus(); }, [picker?.mode]);

  function sent() { setText(""); setUsed([]); setPicker(null); setMailboxId(defaultMailboxId); }

  function onInput() {
    const el = ta.current!;
    setText(el.value);
    const before = el.value.slice(0, el.selectionStart);
    const m = /(?:^|\s)\/([a-z0-9_-]{0,30})$/i.exec(before);
    if (m) {
      setPicker({ mode: "slash", start: el.selectionStart - m[1].length - 1 });
      setQuery(m[1]);
      setActive(0);
    } else if (picker?.mode === "slash") setPicker(null);
  }

  function insert(r: PickerReply) {
    const el = ta.current!;
    const filled = fillReply(r.body, {
      ...values, sender_name: senderName, sender_first_name: senderName.split(/\s+/)[0] || "", sender_email: mb?.email || "",
    }, contactId).text;
    const from = picker?.mode === "slash" ? picker.start : el.selectionStart;
    const to = picker?.mode === "slash" ? el.selectionStart : el.selectionEnd;
    setText(el.value.slice(0, from) + filled + el.value.slice(to));
    setPicker(null);
    setQuery("");
    setUsed((u) => (u.includes(r.id) ? u : [...u, r.id]));
    // after React has put the text in: jump to the first value that still needs filling in, else to the end of the inserted text
    const gap = new RegExp(MISSING_RE.source).exec(filled);
    caret.current = gap ? [from + gap.index, from + gap.index + gap[0].length] : [from + filled.length, from + filled.length];
  }

  function onKeys(e: KeyboardEvent) {
    if (!picker) return;
    if (e.key === "Escape") { e.preventDefault(); setPicker(null); ta.current?.focus(); return; }
    if (!matches.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % matches.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + matches.length) % matches.length); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); insert(matches[Math.min(active, matches.length - 1)]); }
  }

  return (
    <ActionForm action={replyToContact} onSuccess={sent} className="space-y-3">
      <input type="hidden" name="contactId" value={contactId} />
      <input type="hidden" name="savedReplyIds" value={used.join(",")} />
      <Textarea ref={ta} name="text" rows={7} required placeholder={placeholder} value={text} onChange={onInput} onKeyDown={onKeys}
        aria-expanded={!!picker} aria-controls="saved-reply-list" aria-autocomplete="list"
        onBlur={() => { if (picker?.mode === "slash") setTimeout(() => setPicker((p) => (p?.mode === "slash" ? null : p)), 150); }} />

      {picker && (
        <div className="overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
          {picker.mode === "button" && (
            <div className="border-b border-line p-2">
              <Input ref={search} value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKeys}
                placeholder="Search saved replies…" aria-label="Search saved replies" aria-controls="saved-reply-list" />
            </div>
          )}
          {!replies.length ? (
            <p className="px-4 py-3 text-sm text-slate-500">No saved replies yet. <Link href="/reply-desk/new" className="font-medium text-brand-700 hover:underline">Create the first one</Link>.</p>
          ) : !matches.length ? (
            <p className="px-4 py-3 text-sm text-slate-500">No saved reply matches “{query}”.</p>
          ) : (
            <ul id="saved-reply-list" ref={list} role="listbox" aria-label="Saved replies" className="max-h-72 overflow-y-auto py-1">
              {matches.map((r, i) => (
                <li key={r.id} role="option" aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => insert(r)}
                  className={cx("cursor-pointer px-4 py-2", i === active ? "bg-brand-50" : "hover:bg-slate-50")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{r.title}</span>
                    {r.shortcut && <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">/{r.shortcut}</code>}
                    {r.category && <Badge tone="blue">{r.category}</Badge>}
                    {r.personal && <Badge tone="gray">Only me</Badge>}
                    {r.uses > 0 && <span className="text-[11px] text-slate-400">used {r.uses}×</span>}
                  </div>
                  <p className="truncate text-xs text-slate-500">{r.body.replace(/\s+/g, " ").slice(0, 140)}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="flex flex-wrap justify-between gap-2 border-t border-line px-4 py-1.5 text-[11px] text-slate-400">
            <span>↑ ↓ to move · Enter to insert · Esc to close</span>
            <Link href="/reply-desk" className="hover:text-slate-700">Manage saved replies</Link>
          </p>
        </div>
      )}

      {missing.length > 0 && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Fill in {missing.map((k) => `[${k}?]`).join(", ")} before sending. This contact or deal has no value for {missing.length === 1 ? "it" : "them"}.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Select name="mailboxId" value={mailboxId} onChange={(e) => setMailboxId(e.target.value)} className="w-auto">
          {mailboxes.map((m) => <option key={m.id} value={m.id} disabled={m.status !== "active"}>From {m.email}{m.status !== "active" ? ` (${m.status})` : ""}</option>)}
        </Select>
        <SubmitButton pendingText="Sending…">Send reply</SubmitButton>
        <button type="button" onClick={() => { setPicker((p) => (p?.mode === "button" ? null : { mode: "button" })); setQuery(""); setActive(0); }}
          className="ml-auto text-sm font-medium text-brand-700 hover:underline" aria-expanded={picker?.mode === "button"}>
          Saved replies <span className="text-slate-400">(or type /)</span>
        </button>
      </div>
      {footer}
    </ActionForm>
  );
}