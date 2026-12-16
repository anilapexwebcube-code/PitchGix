"use client";
// Controls in the app frame: theme switch, menu collapse, refresh, search.
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./icons";
import { cx } from "./ui";

const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const ctl = "pgx-press inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-surface text-sm font-medium text-slate-700 shadow-[0_1px_2px_rgb(15_23_42/.05)] hover:border-slate-400 hover:bg-slate-50";

export function ThemeToggle() {
  const flip = () => {
    const dark = document.documentElement.classList.toggle("dark");
    save("pgx-theme", dark ? "dark" : "light");
  };
  return (
    <button type="button" onClick={flip} className={cx(ctl, "w-10")} aria-label="Switch light or dark mode" title="Light / dark mode">
      <span className="dark:hidden"><Icon name="moon" size={17} /></span>
      <span className="hidden dark:inline"><Icon name="sun" size={17} /></span>
    </button>
  );
}

export function SideToggle() {
  const flip = () => {
    const d = document.documentElement;
    const rail = d.dataset.side !== "rail";
    if (rail) d.dataset.side = "rail"; else delete d.dataset.side;
    save("pgx-side", rail ? "rail" : "full");
  };
  return (
    <button type="button" onClick={flip} aria-label="Collapse or expand the menu" title="Collapse / expand menu"
      className="pgx-side-item relative flex h-10 w-full items-center gap-3 rounded-[10px] px-3 text-sm text-[#94a3b8] transition-colors hover:bg-white/[.07] hover:text-white">
      <Icon name="collapse" className="pgx-chevron transition-[rotate] duration-200" />
      <span className="pgx-side-label">Collapse</span>
      <span className="pgx-tip">Expand menu</span>
    </button>
  );
}

/** Re-reads the page's data from the server without a full reload. */
export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [at, setAt] = useState<string | null>(null);
  return (
    <button type="button" className={cx(ctl, "px-3.5")} disabled={pending} aria-label="Refresh this page's data"
      onClick={() => start(() => { router.refresh(); setAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })); })}>
      <Icon name="refresh" size={15} className={pending ? "pgx-spin" : undefined} />
      <span className="hidden sm:inline">{pending ? "Refreshing…" : at ? `Updated ${at}` : "Refresh"}</span>
    </button>
  );
}

const noSubscribe = () => () => {};

/** Contact search; Ctrl+K (⌘K on a Mac) jumps here from anywhere. */
export function SearchBox() {
  const ref = useRef<HTMLInputElement>(null);
  const mac = useSyncExternalStore(noSubscribe, () => /Mac|iPhone|iPad/.test(navigator.platform), () => false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); ref.current?.select(); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  return (
    <form action="/contacts" role="search" className="flex h-10 min-w-24 flex-1 items-center gap-2.5 rounded-xl border border-slate-300 bg-surface px-3 text-slate-500 shadow-[0_1px_2px_rgb(15_23_42/.05)] transition-[border-color,box-shadow] focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-100 sm:max-w-md">
      <Icon name="search" size={16} />
      <input ref={ref} name="q" type="search" aria-label="Search contacts" placeholder="Search contacts by email, name or website…"
        className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-500" />
      <kbd className="hidden shrink-0 whitespace-nowrap rounded-md border border-slate-300 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-500 sm:block">{mac ? "⌘K" : "Ctrl K"}</kbd>
    </form>
  );
}
