"use client";
// Small parts of Rank alerts: the switch, a position, a change, and a line of positions.
import { useEffect, useRef, useState } from "react";
import SquishSwitch from "@/components/reactbits/SquishSwitch";
import { Icon, InlineIcon, type IconName } from "@/components/icons";
import { cx } from "@/components/ui";
import { shown, type Move } from "@/lib/gmb/rank/rules";

export const num = (n: number) => Math.round(n).toLocaleString("en-US");
export const words = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
/** "3 Dec 2026", "3 Dec" when the year is clear. Search Console days have no time zone. */
export const dayName = (day: string, year = true) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: year ? "numeric" : undefined, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
export const path = (url: string) => { try { const u = new URL(url); return decodeURI(u.pathname + u.search) || "/"; } catch { return url; } };

/** The width of a chart's box, so its letters keep their size on a phone. Put the ref on a box that is always there. */
export function useWidth(start: number) {
  const ref = useRef<HTMLDivElement>(null), [width, setWidth] = useState(start);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => { if (e.contentRect.width > 0) setWidth(Math.round(e.contentRect.width)); });
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, width] as const;
}

/** An on or off switch in the brand's colours (React Bits: SquishSwitch). */
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <SquishSwitch checked={on} onChange={onChange} ariaLabel={label} disabled={disabled} width={46} height={26} radius={13} colorDuration={180}
      trackColor="var(--color-slate-300)" trackOnColor="var(--color-brand-600)" thumbColor="#ffffff" thumbOnColor="#ffffff" className="shrink-0" />
  );
}

/** A row with a switch at its right; the whole row is not clickable, so a text can be selected. */
export function ToggleRow({ on, onChange, title, about, icon, children, disabled }: { on: boolean; onChange: (on: boolean) => void; title: string; about: React.ReactNode; icon?: IconName; children?: React.ReactNode; disabled?: boolean }) {
  return (
    <div className={cx("rounded-xl border p-4 transition-colors", on ? "border-brand-500 bg-brand-50/60" : "border-[var(--pgx-card-border)] bg-surface")}>
      <div className="flex items-start gap-3">
        {icon && <span className={cx("grid size-9 shrink-0 place-items-center rounded-lg border", on ? "border-brand-200 bg-surface text-brand-700" : "border-line bg-surface-2 text-slate-500")}><Icon name={icon} size={17} /></span>}
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-900">{title}</p><p className="mt-0.5 text-sm leading-5 text-slate-600">{about}</p></div>
        <Toggle on={on} onChange={onChange} label={title} disabled={disabled} />
      </div>
      {children && <div className={cx("mt-3", icon && "sm:pl-12")}>{children}</div>}
    </div>
  );
}

/** The group of a position, 1 to 4: the same four groups as the chart. */
const bandOf = (p: number) => { const n = Math.round(p); return n <= 3 ? 1 : n <= 10 ? 2 : n <= 20 ? 3 : 4; };
export function Position({ value, big }: { value: number | null; big?: boolean }) {
  if (value == null) return <span className="text-sm text-slate-500">None lately</span>;
  return (
    <span className={cx("inline-flex items-center gap-2 font-mono font-semibold tabular-nums text-slate-900", big ? "text-lg" : "text-sm")}>
      <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: `var(--pgx-band-${bandOf(value)})` }} />{shown(value)}
    </span>
  );
}

/** Places moved: up is better. A dotted line under it means few people saw the keyword on one of the two days. */
export function MoveMark({ move, days }: { move: Move; days?: number }) {
  if (!move) return <span className="text-slate-500" title="Google did not report both days">–</span>;
  const n = Math.abs(move.by), up = move.by > 0;
  const title = `${n ? `${up ? "Up" : "Down"} ${words(n, "place")}` : "Same place"}${days ? ` against ${words(days, "day")} before` : ""}${move.thin ? ". Under 10 views on one of the days, so it can be chance" : ""}`;
  return (
    <span title={title} className={cx("inline-flex items-center gap-0.5 whitespace-nowrap text-sm font-semibold tabular-nums", !n ? "text-slate-500" : up ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400", move.thin && "border-b border-dotted border-current")}>
      {n > 0 && <InlineIcon name={up ? "sortUp" : "sortDown"} />}<span className="sr-only">{n ? (up ? "Up " : "Down ") : ""}</span>{n}
    </span>
  );
}

/** Positions of the last weeks, 1 at the top. Days without a position leave a gap. */
export function RankLine({ values, label, width = 112, height = 30 }: { values: (number | null)[]; label: string; width?: number; height?: number }) {
  const at = values.flatMap((v, i) => (v == null ? [] : [{ v, i }]));
  if (at.length < 2) return <span className="whitespace-nowrap text-xs text-slate-500">Too few days</span>;
  const lo = Math.min(...at.map((p) => p.v)), hi = Math.max(...at.map((p) => p.v)), span = Math.max(hi - lo, 4), mid = (hi + lo) / 2;
  const x = (i: number) => 4 + (i * (width - 8)) / (values.length - 1), y = (v: number) => height / 2 + ((v - mid) / span) * (height - 10);
  const line = at.map((p, k) => `${k && p.i - at[k - 1].i === 1 ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const last = at.at(-1)!;
  return (
    <svg width={width} height={height} role="img" aria-label={`${label}: from ${shown(at[0].v)} to ${shown(last.v)} in ${values.length} days`}>
      <path d={line} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ stroke: "var(--pgx-chart)" }} />
      <circle cx={x(last.i)} cy={y(last.v)} r={3.5} strokeWidth={2} style={{ fill: "var(--pgx-chart)", stroke: "var(--pgx-surface)" }} />
    </svg>
  );
}

export function Search({ value, onChange, label, className }: { value: string; onChange: (v: string) => void; label: string; className?: string }) {
  return (
    <label className={cx("relative block", className)}>
      <span className="sr-only">{label}</span>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="search" size={15} /></span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} className="h-9 w-full rounded-lg border border-[var(--pgx-card-border)] bg-surface pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-brand-500" />
    </label>
  );
}
