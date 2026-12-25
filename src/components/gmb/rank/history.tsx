"use client";
// One keyword's past, in a panel at the right: a line of positions (1 at the top), the pages Google showed, and every day.
import { useEffect, useMemo, useRef, useState } from "react";
import { historyAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon } from "@/components/icons";
import { Badge, PanelSkeleton, buttonClass, cx } from "@/components/ui";
import { addDays, samePage, shown, sharing, type Day } from "@/lib/gmb/rank/rules";
import { Position, dayName, num, path, useWidth, words } from "./parts";

type History = NonNullable<Awaited<ReturnType<typeof historyAction>>>;
const WINDOWS = [[30, "30 days"], [90, "90 days"], [183, "6 months"], [486, "16 months"]] as const;
const H = 230, L = 32, B = 22, T = 10;

function Chart({ days, from, to }: { days: Day[]; from: string; to: string }) {
  const [at, setAt] = useState<number | null>(null), [box, W] = useWidth(640);
  const t0 = Date.parse(from), span = Math.max(1, Date.parse(to) - t0);
  const deep = Math.max(...days.map((d) => d.position)), low = Math.max(5, Math.ceil(deep / 5) * 5), step = low <= 10 ? 2 : low <= 25 ? 5 : low <= 50 ? 10 : 20;
  const x = (day: string) => L + 6 + ((Date.parse(day) - t0) / span) * (W - L - 14), y = (p: number) => T + ((p - 1) / (low - 1)) * (H - T - B);
  const line = days.map((d, i) => `${i && Date.parse(d.day) - Date.parse(days[i - 1].day) <= 3 * 86_400_000 ? "L" : "M"}${x(d.day).toFixed(1)},${y(d.position).toFixed(1)}`).join("");
  const on = at == null ? null : days[at], grid = [1, ...Array.from({ length: Math.floor(low / step) }, (_, i) => (i + 1) * step).filter((n) => n > 1)];
  return (
    <div ref={box} className="relative" onPointerLeave={() => setAt(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Position from ${dayName(from)} to ${dayName(to)}. 1 is at the top. The table below has every day.`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
          setAt(days.reduce((best, d, i) => (Math.abs(x(d.day) - px) < Math.abs(x(days[best].day) - px) ? i : best), 0));
        }}>
        {grid.map((n) => <g key={n}><line x1={L} x2={W} y1={y(n)} y2={y(n)} style={{ stroke: "var(--pgx-line)" }} /><text x={L - 7} y={y(n) + 4} textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">{n}</text></g>)}
        <path d={line} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ stroke: "var(--pgx-chart)" }} />
        {days.length < 3 && days.map((d) => <circle key={d.day} cx={x(d.day)} cy={y(d.position)} r={4} style={{ fill: "var(--pgx-chart)" }} />)}
        {on && <><line x1={x(on.day)} x2={x(on.day)} y1={T} y2={H - B} style={{ stroke: "var(--color-slate-400)" }} /><circle cx={x(on.day)} cy={y(on.position)} r={4.5} strokeWidth={2} style={{ fill: "var(--pgx-chart)", stroke: "var(--pgx-surface)" }} /></>}
        <text x={L} y={H - 4} className="fill-slate-500 text-[11px]">{dayName(from)}</text><text x={W} y={H - 4} textAnchor="end" className="fill-slate-500 text-[11px]">{dayName(to)}</text>
      </svg>
      {on && (
        <div className="pointer-events-none absolute top-1 z-10 w-40 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-3 text-xs text-slate-700 shadow-lg" style={x(on.day) < W / 2 ? { left: `calc(${(x(on.day) / W) * 100}% + 10px)` } : { right: `calc(${(1 - x(on.day) / W) * 100}% + 10px)` }}>
          <p className="font-semibold text-slate-900">{dayName(on.day)}</p>
          <p className="mt-1">Position <b className="tabular-nums text-slate-900">{shown(on.position)}</b></p>
          <p>{words(on.impressions, "view")}, {words(on.clicks, "click")}</p>
          {on.pages[0] && <p className="mt-1 truncate border-t border-line pt-1">{path(on.pages[0].page)}</p>}
        </div>
      )}
    </div>
  );
}

export function HistoryPanel({ id, keyword, onClose }: { id: string; keyword: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<History | "failed" | null>(null), [days, setDays] = useState(90), [most, setMost] = useState(60);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  useEffect(() => {
    let here = true;
    historyAction(id).then((h) => here && setData(h ?? "failed"), () => here && setData("failed"));
    return () => { here = false; };
  }, [id]);
  const h = data && data !== "failed" ? data : null, to = h?.latest ?? h?.days.at(-1)?.day ?? "", from = to && addDays(to, -days + 1);
  const all = h?.days, rows = useMemo(() => (all ?? []).filter((d) => d.day >= from && d.day <= to), [all, from, to]);
  const pages = useMemo(() => {
    const sum = new Map<string, number>();
    for (const d of rows) for (const p of d.pages) sum.set(p.page, (sum.get(p.page) ?? 0) + p.impressions);
    const total = [...sum.values()].reduce((a, b) => a + b, 0);
    return [...sum].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([page, n]) => ({ page, n, share: total ? Math.round((n / total) * 100) : 0 }));
  }, [rows]);
  const split = to ? sharing((all ?? []).filter((d) => d.day > addDays(to, -7))).length : 0;
  const best = rows.length ? Math.min(...rows.map((d) => d.position)) : null, now = rows.at(-1)?.position ?? null;
  return (
    <dialog ref={ref} aria-label={`History of ${keyword}`} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="pgx-drawer w-full max-w-2xl overflow-y-auto border-l border-[var(--pgx-card-border)] bg-surface p-0 text-slate-900 shadow-2xl">
      <header className="sticky top-0 z-20 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
        <div className="min-w-0"><p className="text-xs text-slate-500">Ranking history</p><h2 className="break-words text-lg font-bold leading-snug">{keyword}</h2></div>
        <div className="flex shrink-0 items-center gap-2">
          <a href={`/api/gmb/rank-csv?keyword=${id}`} download className={buttonClass("secondary", "sm")}><Icon name="download" size={14} /> CSV</a>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500"><Icon name="x" size={16} /></button>
        </div>
      </header>
      <div className="space-y-6 p-5">
        {data === null && <PanelSkeleton rows={8} />}
        {data === "failed" && <p role="alert" className="text-sm text-red-700">The history could not be read. Close this and try again.</p>}
        {h && <>
          <div role="group" aria-label="Days" className="pgx-seg">{WINDOWS.map(([n, label]) => <button key={n} type="button" aria-pressed={n === days} onClick={() => { setDays(n); setMost(60); }}>{label}</button>)}</div>
          {rows.length ? <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([["Position now", <Position key="n" value={now} big />], ["Best", <Position key="b" value={best} big />], ["Views", num(rows.reduce((a, d) => a + d.impressions, 0))], ["Clicks", num(rows.reduce((a, d) => a + d.clicks, 0))]] as const).map(([k, v]) => (
                <div key={k} className="rounded-xl border border-[var(--pgx-card-border)] bg-surface-2 px-3 py-2.5"><dt className="text-xs text-slate-600">{k}</dt><dd className="mt-0.5 font-mono text-lg font-semibold tabular-nums">{v}</dd></div>
              ))}
            </dl>
            <Chart days={rows} from={from} to={to} />
            <section aria-label="Pages Google showed">
              <h3 className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold">Pages Google showed{split > 1 && <Badge tone="amber" title="In the last 7 days, two or more of your pages each took at least a fifth of the views">Split between {split} pages</Badge>}</h3>
              <ul className="space-y-2">{pages.map((p) => (
                <li key={p.page}>
                  <div className="flex items-center justify-between gap-3 text-sm"><a href={p.page} target="_blank" rel="noreferrer" className="min-w-0 truncate text-slate-800 hover:text-brand-700" title={p.page}>{path(p.page)}</a>
                    <span className="flex shrink-0 items-center gap-2 tabular-nums text-slate-600">{h.target && samePage(p.page, h.target) && <Badge tone="green">Target page</Badge>}{p.share}% of views</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${Math.max(1, p.share)}%`, background: "var(--pgx-chart)" }} /></div>
                </li>
              ))}</ul>
            </section>
            <section aria-label="Every day">
              <h3 className="mb-2 text-sm font-semibold">Every day</h3>
              <div className="overflow-x-auto rounded-xl border border-[var(--pgx-card-border)]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--pgx-thead)] text-xs text-[var(--pgx-thead-fg)]"><tr>{["Day", "Position", "Views", "Clicks", "Page"].map((c) => <th key={c} scope="col" className="px-3 py-2 font-semibold">{c}</th>)}</tr></thead>
                  <tbody>{rows.toReversed().slice(0, most).map((d, i, list) => {
                    const page = d.pages[0]?.page ?? "", before = list[i + 1]?.pages[0]?.page, changed = !!page && !!before && !samePage(page, before);
                    return <tr key={d.day} className="border-t border-line text-slate-700"><td className="whitespace-nowrap px-3 py-2">{dayName(d.day)}</td><td className="px-3 py-2 font-semibold tabular-nums text-slate-900">{shown(d.position)}</td><td className="px-3 py-2 tabular-nums">{num(d.impressions)}</td><td className="px-3 py-2 tabular-nums">{num(d.clicks)}</td>
                      <td className="max-w-56 px-3 py-2"><span className="block truncate" title={page}>{path(page)}</span>{changed && <Badge tone="amber">Page changed</Badge>}</td></tr>;
                  })}</tbody>
                </table>
              </div>
              {rows.length > most && <button type="button" onClick={() => setMost(rows.length)} className={cx(buttonClass("secondary", "sm"), "mt-3")}>Show all {rows.length} days</button>}
            </section>
          </> : <p className="rounded-xl border border-dashed border-[var(--pgx-card-border)] px-4 py-10 text-center text-sm text-slate-600">Google did not show your website for this keyword in these days.{h.days.length > 0 && " Try a longer time."}</p>}
        </>}
      </div>
    </dialog>
  );
}
