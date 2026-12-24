"use client";
// Cards or a table: the choice, its switch and a campaign's progress bar, for the User and the Admin Dashboard.
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { cx } from "@/components/ui";

export type View = "cards" | "list";

/** The view chosen on a page, remembered in this browser under `key`. */
export function useView(key: string, fallback: View) {
  const read = (): View => { try { const v = localStorage.getItem(key); return v === "list" || v === "cards" ? v : fallback; } catch { return fallback; } };
  const watch = (cb: () => void) => { window.addEventListener(key, cb); return () => window.removeEventListener(key, cb); };
  const save = (v: View) => { try { localStorage.setItem(key, v); } catch { /* the view stays as it is */ } window.dispatchEvent(new Event(key)); };
  return [useSyncExternalStore(watch, read, () => fallback), save] as const;
}

export const ViewSwitch = ({ view, onChange, className }: { view: View; onChange: (v: View) => void; className?: string }) => (
  <div role="group" aria-label="View" className={cx("flex rounded-[10px] border border-slate-300 bg-surface p-0.5", className)}>
    {([["cards", "grid", "Cards"], ["list", "lists", "List"]] as const).map(([v, icon, label]) => (
      <button key={v} type="button" aria-pressed={view === v} aria-label={label} title={label} onClick={() => onChange(v)}
        className={cx("grid h-8 w-9 place-items-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-brand-500", view === v ? "bg-selected text-brand-700" : "text-slate-600 hover:text-slate-900")}><Icon name={icon} size={16} /></button>
    ))}
  </div>
);

export function Progress({ c, unit }: { c: { name: string; done: number; total: number }; unit: string }) {
  if (!c.total) return <span className="text-xs text-slate-500">No {unit} yet</span>;
  const p = Math.floor((c.done / c.total) * 100);
  return (
    <div className="min-w-40">
      <div className="flex justify-between gap-3 text-xs tabular-nums"><span className="font-medium text-slate-700">{p}%</span><span className="text-slate-500">{c.done} of {c.total} {unit}</span></div>
      <div role="progressbar" aria-label={`Progress of ${c.name}`} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--pgx-track)]">
        <div className="pgx-bar h-full rounded-full bg-[var(--pgx-chart)]" style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}
