"use client";
// Where the keywords sit, day by day: stacked columns in four groups from best to worst, with the same numbers as a table.
import { useMemo, useState } from "react";
import { GROUPS, type BandDay } from "@/lib/gmb/rank/rules";
import { dayName, useWidth, words } from "./parts";

const H = 220, L = 30, B = 22, T = 8;
const WINDOWS = [7, 30, 90] as const;

export function Bands({ data }: { data: BandDay[] }) {
  const [days, setDays] = useState<number>(30), [at, setAt] = useState<number | null>(null), [table, setTable] = useState(false), [box, W] = useWidth(900);
  const rows = useMemo(() => data.slice(-days), [data, days]);
  const max = Math.max(1, ...rows.map((d) => d.counts.reduce((a, b) => a + b, 0)));
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => max / s <= 4) ?? 100, top = Math.ceil(max / step) * step;
  const slot = (W - L) / rows.length, bar = Math.min(28, slot * 0.72), y = (n: number) => T + (H - T - B) * (1 - n / top);
  const on = at == null ? null : rows[at], ticks = [1, 5, 10, 15, 30].find((n) => n * slot >= 52) ?? 30;
  return (
    <div ref={box}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">{GROUPS.map((g, i) => <li key={g.key} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: `var(--pgx-band-${i + 1})` }} />{g.label}</li>)}</ul>
        <div className="flex flex-wrap gap-2">
          <div role="group" aria-label="Show as" className="pgx-seg"><button type="button" aria-pressed={!table} onClick={() => setTable(false)}>Chart</button><button type="button" aria-pressed={table} onClick={() => setTable(true)}>Table</button></div>
          <div role="group" aria-label="Days" className="pgx-seg">{WINDOWS.map((d) => <button key={d} type="button" aria-pressed={d === days} onClick={() => { setDays(d); setAt(null); }}>{d} days</button>)}</div>
        </div>
      </div>
      {table ? (
        <div className="max-h-64 overflow-auto rounded-xl border border-[var(--pgx-card-border)]" tabIndex={0} role="region" aria-label="Keywords in each group by day">
          <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-[var(--pgx-thead)] text-xs text-[var(--pgx-thead-fg)]"><tr>{["Day", ...GROUPS.map((g) => g.label), "No position"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{rows.toReversed().map((d) => <tr key={d.day} className="border-t border-line text-slate-700"><td className="whitespace-nowrap px-3 py-1.5">{dayName(d.day)}</td>{[...d.counts, d.none].map((n, i) => <td key={i} className="px-3 py-1.5 tabular-nums">{n}</td>)}</tr>)}</tbody></table>
        </div>
      ) : (
        <div className="relative" onPointerLeave={() => setAt(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Keywords in each position group over ${days} days. The table shows the same numbers.`}
            onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((((e.clientX - r.left) / r.width) * W - L) / slot); setAt(i >= 0 && i < rows.length ? i : null); }}>
            {Array.from({ length: top / step + 1 }, (_, i) => i * step).map((n) => <g key={n}><line x1={L} x2={W} y1={y(n)} y2={y(n)} style={{ stroke: "var(--pgx-line)" }} /><text x={L - 8} y={y(n) + 4} textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">{n}</text></g>)}
            {on && <rect x={L + at! * slot} y={T} width={slot} height={H - T - B} className="fill-slate-900" opacity={0.06} />}
            {rows.map((d, i) => {
              const x = L + i * slot + (slot - bar) / 2, last = d.counts.findLastIndex((n) => n > 0);
              return d.counts.map((n, g) => {
                if (!n) return null;
                const below = d.counts.slice(0, g).reduce((a, b) => a + b, 0), y0 = y(below), y1 = y(below + n) + (g === last ? 0 : 2), h = Math.max(1, y0 - y1), r = g === last ? Math.min(4, h, bar / 2) : 0;
                return <path key={`${i}-${g}`} d={`M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bar - r}Q${x + bar},${y1} ${x + bar},${y1 + r}V${y0}Z`} style={{ fill: `var(--pgx-band-${g + 1})` }} />;
              });
            })}
            {rows.map((d, i) => ((rows.length - 1 - i) % ticks === 0 ? <text key={d.day} x={L + i * slot + slot / 2} y={H - 5} textAnchor={i === rows.length - 1 && days > 7 ? "end" : "middle"} className="fill-slate-500 text-[11px]">{dayName(d.day, false)}</text> : null))}
          </svg>
          {on && (
            <div className="pointer-events-none absolute top-0 z-10 w-40 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-3 text-xs text-slate-700 shadow-lg" style={at! < rows.length / 2 ? { left: `calc(${((L + (at! + 1) * slot) / W) * 100}% + 8px)` } : { right: `calc(${(1 - (L + at! * slot) / W) * 100}% + 8px)` }}>
              <p className="mb-1.5 font-semibold text-slate-900">{dayName(on.day)}</p>
              {GROUPS.map((g, i) => <p key={g.key} className="flex items-center gap-1.5 py-0.5"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: `var(--pgx-band-${i + 1})` }} />{g.label}<b className="ml-auto tabular-nums text-slate-900">{on.counts[i]}</b></p>)}
              {on.none > 0 && <p className="mt-1 border-t border-line pt-1">{words(on.none, "keyword")} without a position</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
