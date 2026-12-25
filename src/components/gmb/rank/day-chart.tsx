"use client";
// Lines by day. Counts of a different size get a panel of their own under each other, never a second scale. Notes are
// numbered lines, Google's updates are shaded; the pointer shows a day in every panel at once.
import { useState } from "react";
import { cx } from "@/components/ui";
import type { GoogleUpdate } from "@/lib/gmb/rank/updates";
import { dayName, num, useWidth } from "./parts";

export type Series = { label: string; color: string; values: number[] };
export type Panel = { title: string; series: Series[] };
export type ChartNote = { id: string; day: string; text: string };
const L = 44, R = 8, T = 22, GAP = 26, FOOT = 22;

const niceTop = (max: number) => { const m = Math.max(4, max), p = 10 ** Math.floor(Math.log10(m)); return [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].map((k) => Math.round(k * p)).find((v) => v >= m && v % 2 === 0) ?? 10 * p; };
const compact = (n: number) => (n >= 1000 ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n) : String(n));

export function DayChart({ days, panels, notes = [], updates = [], label, tall = 128 }: { days: string[]; panels: Panel[]; notes?: ChartNote[]; updates?: GoogleUpdate[]; label: string; tall?: number }) {
  const [at, setAt] = useState<number | null>(null), [box, W] = useWidth(820), n = days.length, first = days[0], last = days[n - 1];
  const H = T + panels.length * tall + (panels.length - 1) * GAP + FOOT, x = (i: number) => L + (n < 2 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1)), index = new Map(days.map((d, i) => [d, i]));
  const shades = updates.filter((u) => u.from <= last && (!u.to || u.to >= first)).map((u) => ({ ...u, a: x(index.get(u.from) ?? 0), b: x(index.get(u.to ?? last) ?? n - 1) }));
  const marks = notes.filter((m) => index.has(m.day)).sort((a, b) => a.day.localeCompare(b.day)).map((m, i) => ({ ...m, n: i + 1, x: x(index.get(m.day)!) }));
  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - L) / 84)))), day = at == null ? null : days[at];
  return (
    <div ref={box} className="relative" onPointerLeave={() => setAt(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`${label}, ${dayName(first)} to ${dayName(last)}. The table has the same numbers.`}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W; setAt(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))))); }}>
        {shades.map((u) => <rect key={u.name} x={u.a - 1} y={T - 6} width={Math.max(3, u.b - u.a + 2)} height={H - T - FOOT + 6} style={{ fill: "var(--color-amber-400)" }} opacity={0.16} />)}
        {panels.map((p, k) => {
          const y0 = T + k * (tall + GAP), top = niceTop(Math.max(...p.series.flatMap((s) => s.values), 0)), y = (v: number) => y0 + (tall - 14) * (1 - v / top) + 14;
          return (
            <g key={p.title}>
              <text x={0} y={y0 + 1} className="fill-slate-700 text-[12px] font-semibold">{p.title}</text>
              {[0, top / 2, top].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} style={{ stroke: "var(--pgx-line)" }} /><text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">{compact(v)}</text></g>)}
              {p.series.map((s) => <path key={s.label} d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: s.color }} />)}
              {at != null && p.series.map((s) => <circle key={s.label} cx={x(at)} cy={y(s.values[at] ?? 0)} r={4} strokeWidth={2} style={{ fill: s.color, stroke: "var(--pgx-surface)" }} />)}
            </g>
          );
        })}
        {marks.map((m) => <g key={m.id}><line x1={m.x} x2={m.x} y1={T - 2} y2={H - FOOT} strokeWidth={1.5} strokeDasharray="4 3" style={{ stroke: "var(--color-slate-500)" }} /><circle cx={m.x} cy={T - 10} r={8} style={{ fill: "var(--color-slate-700)" }} /><text x={m.x} y={T - 6.5} textAnchor="middle" style={{ fill: "var(--pgx-surface)" }} className="text-[10px] font-bold">{m.n}</text></g>)}
        {at != null && <line x1={x(at)} x2={x(at)} y1={T} y2={H - FOOT} style={{ stroke: "var(--color-slate-400)" }} />}
        {days.map((d, i) => ((n - 1 - i) % step === 0 && x(i) > L + 14 ? <text key={d} x={x(i)} y={H - 5} textAnchor={i === n - 1 ? "end" : "middle"} className="fill-slate-500 text-[11px]">{dayName(d, n > 200 && W > 600)}</text> : null))}
      </svg>
      {day && (
        <div className="pointer-events-none absolute top-6 z-10 w-52 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-3 text-xs text-slate-700 shadow-lg" style={at! < n / 2 ? { left: `calc(${(x(at!) / W) * 100}% + 12px)` } : { right: `calc(${(1 - x(at!) / W) * 100}% + 12px)` }}>
          <p className="mb-1 font-semibold text-slate-900">{dayName(day)}</p>
          {panels.flatMap((p) => p.series).map((s) => <p key={s.label} className="flex items-center gap-1.5 py-0.5"><span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />{s.label}<b className="ml-auto tabular-nums text-slate-900">{num(s.values[at!] ?? 0)}</b></p>)}
          {marks.filter((m) => m.day === day).map((m) => <p key={m.id} className="mt-1 border-t border-line pt-1"><b className="text-slate-900">Note {m.n}:</b> {m.text}</p>)}
          {shades.filter((u) => u.from <= day && (!u.to || u.to >= day)).map((u) => <p key={u.name} className="mt-1 border-t border-line pt-1">Google: {u.name}</p>)}
        </div>
      )}
    </div>
  );
}

export const Legend = ({ items, className }: { items: { label: string; color: string; box?: boolean }[]; className?: string }) => (
  <ul className={cx("flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700", className)}>{items.map((s) => <li key={s.label} className="flex items-center gap-1.5"><span aria-hidden className={s.box ? "size-2.5 rounded-[3px]" : "h-0.5 w-4 rounded-full"} style={{ background: s.color }} />{s.label}</li>)}</ul>
);
