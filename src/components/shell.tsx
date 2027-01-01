"use client";
// Controls in the app frame: theme switch, menu collapse, refresh, search.
import Form from "next/form";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon, SIDE_ICON } from "./icons";
import { cx } from "./ui";

const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const ctl = "pgx-press inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-surface text-sm font-medium text-slate-700 shadow-[0_1px_2px_rgb(15_23_42/.05)] hover:border-slate-400 hover:bg-slate-50";

const flipTheme = () => {
  const dark = document.documentElement.classList.toggle("dark");
  save("pgx-theme", dark ? "dark" : "light");
};
const sideButton = "pgx-side-item relative flex h-10 w-full items-center gap-3 rounded-[var(--pgx-r-ctl)] px-3 text-sm text-[var(--pgx-side-muted)] transition-colors hover:bg-[var(--pgx-side-hover)] hover:text-[var(--pgx-side-fg)]";

/** The theme switch of the top bar. On a phone it is in the menu instead (SideTheme). */
export function ThemeToggle() {
  return (
    <button type="button" onClick={flipTheme} className={cx(ctl, "w-10 max-md:hidden")} aria-label="Switch light or dark mode" title="Light / dark mode">
      <span className="dark:hidden"><Icon name="moon" size={17} /></span>
      <span className="hidden dark:inline"><Icon name="sun" size={17} /></span>
    </button>
  );
}

export function SideTheme() {
  return (
    <button type="button" onClick={flipTheme} className={cx(sideButton, "md:hidden")}>
      <span className="dark:hidden"><Icon name="moon" size={SIDE_ICON} /></span>
      <span className="hidden dark:inline"><Icon name="sun" size={SIDE_ICON} /></span>
      <span className="pgx-side-label">Light or dark mode</span>
    </button>
  );
}

/**
 * On a phone the menu waits off screen and slides over the page (html[data-menu="open"], see globals.css).
 * While it is open the page behind it is inert, so neither a tap nor the Tab key reaches it.
 */
function setMenu(open: boolean) {
  const d = document.documentElement, page = document.getElementById("pgx-page");
  if (open === (d.dataset.menu === "open")) return;
  if (open) d.dataset.menu = "open"; else delete d.dataset.menu;
  if (page) page.inert = open;
  (open ? document.getElementById("pgx-menu") : document.getElementById("pgx-menu-button"))?.focus({ preventScroll: true });
}

export function MenuButton() {
  useEffect(() => {
    const close = () => setMenu(false);
    // a tap beside the menu closes it, and so does choosing a page or Compose. A row that opens a menu of its own does not.
    const onClick = (e: MouseEvent) => {
      const el = e.target as Element;
      if (el.closest("#pgx-menu-button, [data-pop], dialog") || (el.closest("#pgx-menu") && !el.closest("a:not([data-submenu]), [data-closes-menu]"))) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const wide = matchMedia("(min-width: 768px)");
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("popstate", close);
    wide.addEventListener("change", close);
    return () => {
      close();
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", close);
      wide.removeEventListener("change", close);
    };
  }, []);
  return (
    <button id="pgx-menu-button" type="button" onClick={() => setMenu(true)} aria-label="Open the menu" className={cx(ctl, "w-10 shrink-0 md:hidden")}>
      <Icon name="menu" size={18} />
    </button>
  );
}

export function MenuClose() {
  return (
    <button type="button" onClick={() => setMenu(false)} aria-label="Close the menu"
      className="absolute right-3 top-4 grid size-10 place-items-center rounded-[var(--pgx-r-ctl)] text-[var(--pgx-side-muted)] hover:bg-[var(--pgx-side-hover)] hover:text-[var(--pgx-side-fg)] md:hidden">
      <Icon name="x" size={18} />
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
    <button type="button" onClick={flip} aria-label="Collapse or expand the menu" data-tip="Expand menu" data-tip-full="Collapse menu"
      className={cx(sideButton, "max-md:hidden")}>
      <Icon name="collapse" size={SIDE_ICON} className="pgx-chevron transition-[rotate] duration-200" />
      <span className="pgx-side-label">Collapse</span>
    </button>
  );
}

/**
 * The tooltip of the side menu: the `data-tip` text of the item under the pointer or keyboard focus.
 * Shown when the menu is collapsed to icons, or when a name is cut off; `data-tip-full` is shown on the full menu.
 */
export function SideTip() {
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null);
  useEffect(() => {
    const side = document.querySelector<HTMLElement>(".pgx-side");
    if (!side) return;
    const show = (e: Event) => {
      const item = (e.target as Element).closest<HTMLElement>("[data-tip]");
      if (!item || (e.type === "focusin" && !item.matches(":focus-visible"))) return setTip(null);
      const label = item.querySelector(".pgx-side-label");
      const needed = !!label && (label.clientWidth === 0 || label.scrollWidth > label.clientWidth);
      const text = needed ? item.dataset.tip : item.dataset.tipFull;
      const box = item.getBoundingClientRect();
      setTip(text ? { text, top: box.top + box.height / 2, left: side.getBoundingClientRect().right + 8 } : null);
    };
    const hide = () => setTip(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    const on = ["mouseover", "focusin"], off = ["mouseleave", "focusout", "click"];
    on.forEach((n) => side.addEventListener(n, show));
    off.forEach((n) => side.addEventListener(n, hide));
    // scroll events do not bubble: catch the menu's own scroll area on the way down
    side.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", onKey);
    return () => {
      on.forEach((n) => side.removeEventListener(n, show));
      off.forEach((n) => side.removeEventListener(n, hide));
      side.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  // hidden from screen readers: every item already has this text as its name
  return tip && <div key={tip.text} className="pgx-tip" style={{ top: tip.top, left: tip.left }} aria-hidden>{tip.text}</div>;
}

/** Re-reads the page's data from the server without a full reload. */
export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [at, setAt] = useState<string | null>(null);
  return (
    <button type="button" className={cx(ctl, "px-3.5 max-sm:hidden")} disabled={pending} aria-label="Refresh this page's data"
      onClick={() => start(() => { router.refresh(); setAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })); })}>
      <Icon name="refresh" size={15} className={pending ? "pgx-spin" : undefined} />
      <span className="md:max-lg:sr-only">{pending ? "Refreshing…" : at ? `Updated ${at}` : "Refresh"}</span>
    </button>
  );
}

const noSubscribe = () => () => {};

/** Contact search; Ctrl+K (⌘K on a Mac) jumps here from anywhere. On a small screen it covers part of the top bar while someone types in it. */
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
    <Form action="/contacts" role="search" className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-slate-300 bg-surface px-3 text-slate-500 shadow-[0_1px_2px_rgb(15_23_42/.05)] transition-[border-color,box-shadow] focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-100 max-lg:focus-within:absolute max-lg:focus-within:inset-x-4 max-lg:focus-within:z-10 sm:max-lg:focus-within:inset-x-8 sm:max-w-md">
      <Icon name="search" size={16} />
      <input ref={ref} name="q" type="search" aria-label="Search contacts" placeholder="Search contacts by email, name or website…"
        className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-500" />
      <kbd className="hidden shrink-0 whitespace-nowrap rounded-md border border-slate-300 px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold text-slate-500 xl:block">{mac ? "⌘K" : "Ctrl K"}</kbd>
    </Form>
  );
}
