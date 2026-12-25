"use client";
// A small menu or panel that opens next to its button. It is drawn on top of the page, so no window or card cuts it off.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./icons";
import { cx } from "./ui";

export function Pop({ label, trigger, children, className, panel, disabled, keepFocus, menu = true, onOpen, tip = true }: {
  label: string; trigger: ReactNode; children: (close: () => void) => ReactNode;
  /** look of the button / of the panel */
  className?: string; panel?: string; disabled?: boolean;
  /** the button does not take the focus from the text that is being edited */
  keepFocus?: boolean;
  /** false: a panel with fields, where the arrow keys belong to the fields */
  menu?: boolean; onOpen?: () => void; tip?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useCallback(() => { setOpen(false); button.current?.focus({ preventScroll: true }); }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const b = button.current?.getBoundingClientRect(), p = box.current;
      if (!b || !p) return;
      const w = p.offsetWidth, h = p.scrollHeight, below = innerHeight - b.bottom - 12, above = b.top - 12;
      const up = h > below && above > below;
      p.style.maxHeight = `${Math.max(120, up ? above : below)}px`;
      p.style.left = `${Math.max(8, Math.min(b.left, innerWidth - w - 8))}px`;
      p.style.top = up ? "" : `${b.bottom + 4}px`;
      p.style.bottom = up ? `${innerHeight - b.top + 4}px` : "";
    };
    place();
    const seen = new ResizeObserver(place);
    if (box.current) seen.observe(box.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { seen.disconnect(); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const first = box.current?.querySelector<HTMLElement>("[data-autofocus]") ?? box.current?.querySelector<HTMLElement>("button:not(:disabled), input, select, a[href]");
    first?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      const el = e.target as Element;
      if (!box.current?.contains(el) && !button.current?.contains(el) && !el.closest?.("[data-pop]")) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  function keys(e: KeyboardEvent) {
    e.stopPropagation(); // what is behind the menu has its own shortcuts
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "Tab" && menu) { setOpen(false); return; }
    if (!menu || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not([type=hidden])") ?? [])];
    all[(all.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
  }
  return (
    <>
      <button ref={button} type="button" aria-label={label} title={tip ? label : undefined} aria-haspopup={menu ? "menu" : "dialog"} aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled}
        onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined} onClick={(e) => { e.stopPropagation(); e.preventDefault(); if (!open) onOpen?.(); setOpen(!open); }} className={className}>
        {trigger}
      </button>
      {open && createPortal(
        <div ref={box} id={id} data-pop role={menu ? "menu" : "dialog"} aria-label={label} onKeyDown={keys} onClick={(e) => e.stopPropagation()}
          className={cx("fixed z-[70] overflow-y-auto rounded-xl border border-[var(--pgx-card-border)] bg-surface p-1.5 text-sm text-slate-900 shadow-2xl", panel ?? "min-w-48")}>
          <Inside draw={children} close={close} />
        </div>, document.body)}
    </>
  );
}

const Inside = ({ draw, close }: { draw: (close: () => void) => ReactNode; close: () => void }) => <>{draw(close)}</>;

export function MenuItem({ icon, children, onClick, note, active, danger, disabled, swatch }: {
  icon?: IconName; children: ReactNode; onClick: () => void; note?: ReactNode; active?: boolean; danger?: boolean; disabled?: boolean; swatch?: string;
}) {
  return (
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick}
      className={cx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none hover:bg-slate-100 focus-visible:bg-slate-100 disabled:opacity-50", danger && "text-red-700", active && "font-semibold")}>
      {swatch && <span className="size-3 shrink-0 rounded-[4px] border border-black/25 dark:border-white/40" style={{ background: swatch }} />}
      {icon && <Icon name={icon} size={16} className="opacity-80" />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {active && <Icon name="check" size={15} />}
      {note && <span className="shrink-0 text-xs text-slate-500">{note}</span>}
    </button>
  );
}
export const MenuLine = () => <div role="separator" className="my-1.5 border-t border-[var(--pgx-line)]" />;
export const MenuHead = ({ children }: { children: ReactNode }) => <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-slate-500">{children}</p>;
