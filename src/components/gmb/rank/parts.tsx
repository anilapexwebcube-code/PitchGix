"use client";
// Small parts of Rank alerts: the switch, a position, a change, and a line of positions.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import SquishSwitch from "@/components/reactbits/SquishSwitch";
import { Icon, InlineIcon, type IconName } from "@/components/icons";
import { buttonClass, cx } from "@/components/ui";
import { groupOf, shown, type Move } from "@/lib/gmb/rank/rules";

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

/** Why "In PitchGix" does nothing now: the person who gets the alerts turned rank alerts off, or paused the bell, in their profile. */
export function BellOff({ own }: { own: boolean }) {
  return own
    ? <>Rank alerts are off or paused in <Link href="/account#notifications" className="font-semibold text-brand-700 hover:underline">your profile</Link>, so none reach your bell.</>
    : <>The owner has rank alerts off or paused in their profile, so none reach their bell.</>;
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

export function Position({ value, big }: { value: number | null; big?: boolean }) {
  if (value == null) return <span className="text-sm text-slate-500">None lately</span>;
  return (
    <span className={cx("inline-flex items-center gap-2 font-mono font-semibold tabular-nums text-slate-900", big ? "text-lg" : "text-sm")}>
      <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: `var(--pgx-band-${groupOf(value) + 1})` }} />{shown(value)}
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

export const pct = (rate: number) => `${(rate * 100).toFixed(1)}%`;
const GOOD = "text-emerald-700 dark:text-emerald-400", BAD = "text-red-700 dark:text-red-400";
/** A change in words and colour. `kind`: a percent of a count, points of a rate, or places on the page (lower is better). */
export function Change({ now, before, kind = "percent", quiet }: { now: number | null; before: number | null | undefined; kind?: "percent" | "points" | "places" | "count"; /** no arrow */ quiet?: boolean }) {
  if (now == null || before == null) return <span className="text-slate-500" title="Nothing to compare with">–</span>;
  const d = kind === "places" ? before - now : now - before;
  if (kind === "percent" && !before) return <span className={cx("font-semibold", now ? GOOD : "text-slate-500")}>{now ? "New" : "–"}</span>;
  const text = kind === "percent" ? `${Math.abs(Math.round((d / before) * 1000) / 10)}%` : kind === "points" ? `${(Math.abs(d) * 100).toFixed(1)} points` : kind === "count" ? num(Math.abs(d)) : `${shown(Math.abs(d))} ${d > 0 ? "higher" : "lower"}`;
  if (!Number(text.replace(/[^\d.]/g, ""))) return <span className="font-semibold text-slate-600">No change</span>;
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap font-semibold tabular-nums", d > 0 ? GOOD : BAD)}>{!quiet && <InlineIcon name={d > 0 ? "sortUp" : "sortDown"} />}<span className="sr-only">{d > 0 ? "Up" : "Down"} </span>{text}</span>;
}

/** A few choices next to each other. */
export function Seg<T extends string | number>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string }) {
  return <div role="group" aria-label={label} className="pgx-seg">{options.map(([k, name]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>{name}</button>)}</div>;
}

type CsvCell = string | number | null | undefined;
/** Saves rows as a file Excel opens. A text that would start a formula gets a quote in front. */
export function saveCsv(name: string, rows: CsvCell[][]) {
  const cell = (v: CsvCell) => { let s = v == null ? "" : String(v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  a.download = `${name.replace(/[^a-z0-9.]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}.csv`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
export function CsvButton({ name, rows, what }: { name: string; rows: () => CsvCell[][]; /** for screen readers: which table */ what: string }) {
  return <button type="button" onClick={() => saveCsv(name, rows())} className={buttonClass("secondary", "sm")} title={`Save ${what} as CSV`}><Icon name="download" size={14} />CSV<span className="sr-only"> of {what}</span></button>;
}

/** A plain table in a box, for the numbers behind a chart. */
export function NumberTable({ head, rows, label }: { head: string[]; rows: (string | number)[][]; label: string }) {
  return (
    <div className="max-h-72 overflow-auto rounded-xl border border-[var(--pgx-card-border)]" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-[var(--pgx-thead)] text-xs text-[var(--pgx-thead-fg)]"><tr>{head.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line text-slate-700">{r.map((c, k) => <td key={k} className="whitespace-nowrap px-3 py-1.5 tabular-nums">{typeof c === "number" ? num(c) : c}</td>)}</tr>)}</tbody></table>
    </div>
  );
}
