"use client";
// Column widths (drag a heading's right edge) and show/hide (Columns button), remembered per browser.
import { useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Icon } from "./icons";

type Prefs = { w?: Record<string, number>; hide?: number[] };
const EVT = "pgx-cols";
const MIN = 56;
const storeKey = (id: string) => `pgx-cols:${id}`;
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(EVT, cb);
  return () => { window.removeEventListener("storage", cb); window.removeEventListener(EVT, cb); };
};

export function ColumnTable({ id, children }: { id: string; children: ReactNode }) {
  const safeId = id.replace(/[^a-z0-9-]/gi, "");
  const raw = useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(storeKey(safeId)) ?? ""; } catch { return ""; } }, () => "");
  const prefs = useMemo<Prefs>(() => { try { return raw ? JSON.parse(raw) : {}; } catch { return {}; } }, [raw]);
  const [drag, setDrag] = useState<Record<string, number> | null>(null);
  const [menu, setMenu] = useState<{ top: number; left: number; cols: { i: number; label: string }[] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  const widths = drag ?? prefs.w ?? {};
  const hide = prefs.hide ?? [];
  const fixed = Object.keys(widths).length > 0;
  const total = Object.entries(widths).reduce((a, [i, w]) => a + (hide.includes(Number(i)) ? 0 : w), 0);
  const lastShown = Math.max(-1, ...Object.keys(widths).map(Number).filter((i) => !hide.includes(i)));
  const scope = `[data-cols="${safeId}"]`;
  const css = [
    // The last visible column has no fixed width, so it takes any space left over.
    ...Object.entries(widths).filter(([i]) => Number(i) !== lastShown).map(([i, w]) => `${scope} thead th:nth-child(${Number(i) + 1}){width:${w}px}`),
    ...hide.map((i) => `${scope} tr > :nth-child(${i + 1}){display:none}`),
    fixed ? `${scope} table{table-layout:fixed;width:${total}px;min-width:100%} ${scope} td{overflow-wrap:anywhere}` : "",
  ].join("\n");

  const save = (p: Prefs) => {
    try { localStorage.setItem(storeKey(safeId), JSON.stringify(p)); } catch { /* private mode */ }
    window.dispatchEvent(new Event(EVT));
  };
  const headCells = () => Array.from(box.current?.querySelector("thead tr")?.children ?? []) as HTMLTableCellElement[];

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    const grip = (e.target as HTMLElement).closest(".pgx-grip");
    if (!grip || e.button !== 0) return;
    e.preventDefault();
    const th = grip.parentElement as HTMLTableCellElement;
    const idx = th.cellIndex;
    const start: Record<string, number> = {};
    headCells().forEach((c, i) => { if (!hide.includes(i)) start[i] = Math.round(c.getBoundingClientRect().width); });
    const x0 = e.clientX, w0 = start[idx];
    let last = start;
    setDrag(start);
    const move = (ev: PointerEvent) => { last = { ...start, [idx]: Math.max(MIN, Math.round(w0 + ev.clientX - x0)) }; setDrag(last); };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.documentElement.classList.remove("pgx-resizing");
      save({ ...prefs, w: last });
      setDrag(null);
    };
    document.documentElement.classList.add("pgx-resizing");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const openMenu = (btn: HTMLButtonElement) => {
    const r = btn.getBoundingClientRect();
    const cols = headCells().map((c, i) => ({ i, label: (c.textContent || "").trim() })).filter((c) => c.label);
    setMenu({ top: r.bottom + 6, left: Math.max(8, r.right - 224), cols });
  };
  const toggle = (i: number) => save({ ...prefs, hide: hide.includes(i) ? hide.filter((x) => x !== i) : [...hide, i] });
  const changed = fixed || hide.length > 0;

  return (
    <div ref={box} data-cols={safeId} className="relative" onPointerDown={onPointerDown}>
      {css && <style>{css}</style>}
      <button type="button" popoverTarget={`pgx-cols-${safeId}`} onClick={(e) => openMenu(e.currentTarget)}
        aria-label="Choose and resize columns" title="Columns"
        className="pgx-press absolute right-2 top-1.5 z-[2] grid size-7 place-items-center rounded-lg border border-[var(--pgx-card-border)] bg-surface text-slate-500 hover:border-slate-400 hover:text-slate-900">
        <Icon name="columns" size={14} />
        {changed && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-brand-500 ring-2 ring-surface" aria-hidden />}
      </button>
      <div ref={pop} id={`pgx-cols-${safeId}`} popover="auto" style={menu ? { top: menu.top, left: menu.left } : undefined}
        className="pgx-colmenu fixed inset-auto m-0 w-56 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-1.5 text-sm text-slate-700 shadow-[0_18px_40px_-12px_rgb(15_23_42/.35)]">
        <p className="px-2.5 pb-1 pt-1.5 text-[0.6875rem] font-semibold uppercase tracking-[.06em] text-slate-500">Show columns</p>
        {menu?.cols.map((c, n) => (
          <label key={c.i} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 has-[:disabled]:cursor-default has-[:disabled]:opacity-60">
            <input type="checkbox" checked={!hide.includes(c.i)} disabled={n === 0} onChange={() => toggle(c.i)} />
            {c.label}
          </label>
        ))}
        <div className="mt-1 grid gap-0.5 border-t border-line pt-1">
          <button type="button" disabled={!fixed} onClick={() => save({ ...prefs, w: undefined })}
            className="rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-100 disabled:opacity-50">Reset column widths</button>
          <button type="button" disabled={!hide.length} onClick={() => save({ ...prefs, hide: [] })}
            className="rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-100 disabled:opacity-50">Show all columns</button>
        </div>
        <p className="px-2.5 pb-1 pt-1.5 text-[0.6875rem] text-slate-500">Tip: drag the edge of a heading to resize.</p>
      </div>
      <div className="relative overflow-x-auto">{children}</div>
    </div>
  );
}
