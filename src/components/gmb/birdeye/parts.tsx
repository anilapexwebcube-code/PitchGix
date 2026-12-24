"use client";
// Small parts of the Birdeye view.
import { useState } from "react";
import { InlineIcon } from "@/components/icons";
import { Badge, cx } from "@/components/ui";
import { STATUS, type BirdRow } from "@/lib/gmb/birdeye/types";

export const num = (n: number) => Math.round(n).toLocaleString("en-US");
export const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** What Google says about a profile, in a word; the title explains it. */
export function StatusPill({ google }: { google: BirdRow["google"] }) {
  if (!google) return null;
  if (!google.status) return <Badge title="PitchGix looks at every connected profile once an hour.">Checking</Badge>;
  const s = STATUS[google.status];
  return <Badge dot tone={s.rank === 0 ? "green" : s.rank === 3 ? "red" : "amber"} title={`${s.tip}${s.rank && google.since ? ` Since ${day(google.since)}.` : ""}${google.checkedAt ? ` Checked ${day(google.checkedAt)}.` : ""}`}>{s.label}</Badge>;
}

/** The change against the days before. Under 10 a percent says nothing, so the old number is shown instead. */
export function Change({ now, before, className }: { now: number; before: number | null | undefined; className?: string }) {
  const c = "whitespace-nowrap text-xs tabular-nums";
  if (before == null) return <span className={cx(c, "text-slate-500", className)}>No earlier data</span>;
  if (before === 0 || Math.max(now, before) < 10) return <span className={cx(c, "text-slate-500", className)}>was {num(before)}</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (!pct) return <span className={cx(c, "text-slate-500", className)}>No change</span>;
  return (
    <span title={`${num(before)} before`} className={cx(c, "font-semibold", pct > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400", className)}>
      <span className="sr-only">{pct > 0 ? "Up " : "Down "}</span><InlineIcon name={pct > 0 ? "sortUp" : "sortDown"} className="mr-0.5" />{num(Math.abs(pct))}%
    </span>
  );
}

/** Search position: a lower number is better. */
export function PositionChange({ now, before }: { now: number | null; before: number | null | undefined }) {
  if (now == null || before == null) return <span className="text-xs text-slate-500">No earlier data</span>;
  const d = Math.round((now - before) * 10) / 10;
  if (!d) return <span className="text-xs text-slate-500">No change</span>;
  return <span title={`${before} before`} className={cx("whitespace-nowrap text-xs font-semibold tabular-nums", d < 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400")}><InlineIcon name={d < 0 ? "sortUp" : "sortDown"} className="mr-0.5" />{Math.abs(d)} {d < 0 ? "better" : "worse"}</span>;
}

/** A small line of daily values; pointing at it names the day and the value. */
export function Sparkline({ data, label, height = 36, className }: { data: { day: string; value: number }[]; label: string; height?: number; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  if (data.length < 2) return null;
  const W = 240, max = Math.max(1, ...data.map((d) => d.value));
  const x = (i: number) => 3 + (i * (W - 6)) / (data.length - 1), y = (v: number) => height - 3 - (v / max) * (height - 6);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join("");
  const total = data.reduce((a, d) => a + d.value, 0), on = at == null ? null : data[at];
  return (
    <span className={cx("relative block", className)} role="img" aria-label={`${label}: ${num(total)} in ${data.length} days`}
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(data.length - 1, Math.round(((e.clientX - r.left) / r.width) * (data.length - 1))))); }} onPointerLeave={() => setAt(null)}>
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }} aria-hidden>
        <path d={`${line}L${x(data.length - 1)},${height}L${x(0)},${height}Z`} style={{ fill: "var(--pgx-chart)" }} opacity={0.1} />
        <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ stroke: "var(--pgx-chart)" }} />
        {at != null && <line x1={x(at)} x2={x(at)} y1={0} y2={height} strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: "var(--color-slate-400)" }} />}
      </svg>
      {on && <span className="pointer-events-none absolute -top-7 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-[var(--pgx-card-border)] bg-surface px-2 py-0.5 text-xs text-slate-900 shadow-sm"><b className="tabular-nums">{num(on.value)}</b> on {day(on.day)}</span>}
    </span>
  );
}
