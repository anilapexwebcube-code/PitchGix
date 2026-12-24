"use client";
// A name that shows more about itself in a small card: on hover, on keyboard focus, or on a tap.
// The card is a popover, so no table or card cuts it off, and the pointer can move into it to use its links.
import { useCallback, useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { cx } from "./ui";

const WIDTH = 288, GAP = 8, EDGE = 8;

/** `label`: what the card is about, for screen readers. */
export function HoverCard({ label, trigger, children, className }: { label: string; trigger: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false), id = useId();
  const button = useRef<HTMLButtonElement>(null), card = useRef<HTMLDivElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** A short wait, so that passing over a name shows nothing and moving on to the card keeps it open. */
  const later = (next: boolean) => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(next), next ? 200 : 180); };
  const now = (next: boolean) => { clearTimeout(timer.current); setOpen(next); };
  const outside = (x: EventTarget | null) => !button.current?.contains(x as Node | null) && !card.current?.contains(x as Node | null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const place = useCallback((el: HTMLDivElement | null) => {
    card.current = el;
    if (!el || !button.current) return;
    el.showPopover();
    const r = button.current.getBoundingClientRect(), height = el.offsetHeight, below = r.bottom + GAP;
    el.style.left = `${Math.max(EDGE, Math.min(r.left, window.innerWidth - el.offsetWidth - EDGE))}px`;
    el.style.top = `${below + height + EDGE > window.innerHeight && r.top - GAP - height >= EDGE ? r.top - GAP - height : below}px`;
  }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (outside(e.target)) now(false); };
    const hide = () => now(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (card.current?.contains(document.activeElement)) button.current?.focus();
      now(false);
    };
    // the card is fixed on the screen, so it must not stay behind when the page moves
    const scroll = (e: Event) => { if (!card.current?.contains(e.target as Node)) now(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", hide);
    };
  }, [open]);

  const enter = (e: PointerEvent) => { if (e.pointerType === "mouse") later(true); };
  const leave = (e: PointerEvent) => { if (e.pointerType === "mouse") later(false); };
  return (
    <span onBlur={(e) => { if (e.relatedTarget && outside(e.relatedTarget)) now(false); }}>
      <button ref={button} type="button" aria-expanded={open} aria-controls={open ? id : undefined}
        onPointerEnter={enter} onPointerLeave={leave} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) now(true); }}
        onClick={(e) => now(e.detail === 0 ? !open : true)}
        className={cx("max-w-full cursor-pointer rounded text-left underline decoration-slate-400 decoration-dotted underline-offset-4 transition-colors hover:text-brand-700 hover:decoration-brand-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500", open && "text-brand-700 decoration-brand-500", className)}>
        {trigger}
      </button>
      {open && (
        <div ref={place} id={id} popover="manual" role="group" aria-label={label} onPointerEnter={enter} onPointerLeave={leave} style={{ width: WIDTH }}
          className="fixed inset-auto m-0 max-h-[80vh] max-w-[calc(100vw-1rem)] overflow-y-auto whitespace-normal rounded-xl border border-[var(--pgx-card-border)] bg-surface p-4 text-left text-sm font-normal text-slate-700 shadow-[0_18px_40px_-12px_rgb(15_23_42/.35)]">
          {children}
        </div>
      )}
    </span>
  );
}

/** The top of a card: a picture, the name in full and a line below it. */
export const HoverHead = ({ icon, title, sub, badge }: { icon: IconName; title: string; sub?: ReactNode; badge?: ReactNode }) => (
  <div className="flex items-start gap-3">
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon name={icon} size={17} /></span>
    <div className="min-w-0 flex-1"><p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{title}</p>{sub && <p className="text-xs text-slate-600 [overflow-wrap:anywhere]">{sub}</p>}</div>
    {badge}
  </div>
);

/** The details, one line each. A line without a value is left out. */
export function HoverLines({ lines }: { lines: { icon: IconName; label: string; value: ReactNode }[] }) {
  const shown = lines.filter((l) => l.value);
  if (!shown.length) return null;
  return (
    <dl className="mt-3 space-y-2 border-t border-line pt-3">
      {shown.map((l) => <div key={l.label} className="flex items-start gap-2.5"><dt className="mt-0.5 shrink-0 text-slate-500"><Icon name={l.icon} size={14} /><span className="sr-only">{l.label}</span></dt><dd className="min-w-0 text-[0.8125rem] leading-5 [overflow-wrap:anywhere]">{l.value}</dd></div>)}
    </dl>
  );
}
