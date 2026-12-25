"use client";
// The admin's "Viewing: My data" button: my data, all users, or one user found by name or email. The list is read
// from the server while typing (20 at most), so it opens as fast with 50,000 users as with 5.
import { useEffect, useId, useRef, useState, useTransition, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "./icons";
import { cx } from "./ui";

type Person = { id: string; name: string; email: string };
type Choice = { v: string; name: string; note?: string };

const WAIT_MS = 200;
const letters = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export function OwnerPicker({ label, allLabel, path, params, start, me, now, className }: {
  label: string; allLabel: string; path: string; params: Record<string, string>; start: "mine" | "all"; me: string; now: Choice; className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; people: Person[]; more: boolean; error?: boolean } | null>(null);
  const [active, setActive] = useState(0);
  const [pending, go] = useTransition();
  const button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const id = useId(), term = q.trim();

  useEffect(() => {
    if (!open) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`/api/admin/users?q=${encodeURIComponent(term)}`, { signal: stop.signal });
        if (!r.ok) throw new Error(String(r.status));
        const data = (await r.json()) as { people: Person[]; more: boolean };
        setFound({ q: term, ...data });
      } catch {
        if (!stop.signal.aborted) setFound({ q: term, people: [], more: false, error: true });
      }
    }, term ? WAIT_MS : 0);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [open, term]);

  // the panel is a native popover (always on top, closes on Esc and on a click outside); this puts it at the button
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const b = button.current?.getBoundingClientRect(), p = panel.current;
      if (!b || !p) return;
      const w = Math.min(320, window.innerWidth - 24), below = window.innerHeight - b.bottom - 18, above = b.top - 18, up = below < 300 && above > below;
      p.style.width = `${w}px`;
      p.style.maxHeight = `${Math.max(180, Math.min(440, up ? above : below))}px`;
      p.style.left = `${Math.max(12, Math.min(b.left, window.innerWidth - w - 12))}px`;
      p.style.top = up ? "auto" : `${b.bottom + 6}px`;
      p.style.bottom = up ? `${window.innerHeight - b.top + 6}px` : "auto";
    };
    place();
    input.current?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);

  const fixed: Choice[] = term ? [] : [{ v: "me", name: "My data" }, { v: "all", name: allLabel, note: "Each row says whose it is" }];
  const people: Choice[] = (found?.people ?? []).filter((p) => p.id !== me).map((p) => ({ v: p.id, name: p.name, note: p.email }));
  const choices = [...fixed, ...people], at = Math.min(active, choices.length - 1);

  const hrefOf = (v: string) => {
    const by = v === (start === "mine" ? "me" : "all") ? "" : v, s = new URLSearchParams(by ? { ...params, by } : params);
    return s.size ? `${path}?${s}` : path;
  };
  const pick = (c: Choice) => {
    panel.current?.hidePopover();
    if (c.v !== now.v) go(() => router.push(hrefOf(c.v), { scroll: false }));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!choices.length) return;
      const n = (at + (e.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
      setActive(n);
      document.getElementById(`${id}-${n}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      // an answer for older words must not be picked
      if (choices[at] && (!term || found?.q === term)) pick(choices[at]);
    }
  };
  const other = now.v !== "me" && now.v !== "all";

  const row = (c: Choice, i: number) => (
    <li key={c.v} id={`${id}-${i}`} role="option" aria-selected={c.v === now.v} onClick={() => pick(c)} onMouseMove={() => setActive(i)}
      className={cx("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm", i === at && "bg-slate-100")}>
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-100 text-[0.6875rem] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
        {c.v === "all" ? <Icon name="team" size={15} /> : c.v === "me" ? <Icon name="user" size={15} /> : letters(c.name)}
      </span>
      <span className="min-w-0 flex-1"><span className="block truncate font-medium text-slate-900">{c.name}</span>{c.note && <span className="block truncate text-xs text-slate-500">{c.note}</span>}</span>
      {c.v === now.v && <Icon name="check" size={16} className="shrink-0 text-brand-600" />}
    </li>
  );

  return (
    <div className={cx("flex flex-wrap items-center gap-2", className)}>
      <button ref={button} type="button" popoverTarget={`${id}-panel`} aria-haspopup="listbox" aria-expanded={open}
        className={cx("inline-flex h-9 max-w-full items-center gap-2 rounded-[var(--pgx-r-ctl)] border px-3 text-sm shadow-[0_1px_2px_rgb(15_23_42/0.06)] transition-colors",
          other || now.v === "all" ? "border-brand-500 bg-brand-50 text-brand-800 hover:bg-brand-100 dark:text-brand-300" : "border-[var(--pgx-card-border)] bg-surface text-slate-700 hover:border-slate-400")}>
        <Icon name={now.v === "all" ? "team" : "user"} size={16} className="shrink-0" />
        <span className="min-w-0 truncate">{label}: <span className="font-semibold">{now.name}</span></span>
        <Icon name="chevronDown" size={14} className={cx("shrink-0 transition-transform", open && "rotate-180", pending && "animate-pulse")} />
      </button>
      {(other || (now.v === "all" && start === "mine")) && (
        <Link href={hrefOf(start === "mine" ? "me" : "all")} scroll={false} className="text-xs font-medium text-brand-700 hover:underline">{start === "mine" ? "Back to my data" : "Show all"}</Link>
      )}
      <div ref={panel} id={`${id}-panel`} popover="auto" role="dialog" aria-label="Whose data to show"
        onToggle={(e) => { const o = e.newState === "open"; setOpen(o); if (o) { setQ(""); setActive(0); } }}
        className="fixed inset-auto m-0 flex-col overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-0 text-slate-700 shadow-xl [&:popover-open]:flex">
        <div className="border-b border-line p-2">
          <input ref={input} type="search" role="combobox" aria-expanded="true" aria-controls={`${id}-list`} aria-activedescendant={choices[at] ? `${id}-${at}` : undefined} aria-label="Find a user by name or email"
            value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey} placeholder="Find a user by name or email" autoComplete="off" spellCheck={false}
            className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20" />
        </div>
        <ul id={`${id}-list`} role="listbox" aria-label="Whose data" className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {choices.map(row)}
          {!found && <li role="presentation" className="px-2.5 py-2 text-xs text-slate-500">Reading the users…</li>}
          {found?.error && <li role="presentation" className="px-2.5 py-2 text-xs text-red-700">The users could not be read. Close this and try again.</li>}
          {found && !found.error && !people.length && <li role="presentation" className="px-2.5 py-2 text-xs text-slate-500">{term ? "No user matches." : "There are no other users yet."}</li>}
          {found?.more && <li role="presentation" className="px-2.5 py-2 text-xs text-slate-500">Type a name or an email to find the others.</li>}
        </ul>
        <Link href="/users" className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-slate-50"><Icon name="team" size={15} />Open the Users page</Link>
      </div>
    </div>
  );
}
