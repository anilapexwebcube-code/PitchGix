"use client";
// One keyword's past, in a panel at the right: a line of positions (1 at the top), the pages Google showed, and every day.
import { useEffect, useMemo, useRef, useState } from "react";
import { historyAction, indexAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon } from "@/components/icons";
import { Badge, PanelSkeleton, buttonClass, cx } from "@/components/ui";
import { addDays, samePage, shown, sharing, type Day } from "@/lib/gmb/rank/rules";
import type { Note } from "@/lib/gmb/rank/store";
import type { GoogleUpdate } from "@/lib/gmb/rank/updates";
import { Position, dayName, num, path, useWidth, words } from "./parts";

type History = NonNullable<Awaited<ReturnType<typeof historyAction>>>;
const WINDOWS = [[30, "30 days"], [90, "90 days"], [183, "6 months"], [486, "16 months"]] as const;
const H = 230, L = 32, B = 22, T = 10;

function Chart({ days, from, to, notes, updates }: { days: Day[]; from: string; to: string; notes: Note[]; updates: GoogleUpdate[] }) {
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
        {updates.map((u) => { const a = x(u.from < from ? from : u.from), b = x(!u.to || u.to > to ? to : u.to); return <rect key={u.name} x={a - 1} y={T} width={Math.max(3, b - a + 2)} height={H - T - B} style={{ fill: "var(--color-amber-400)" }} opacity={0.16}><title>Google: {u.name}</title></rect>; })}
        {notes.map((n) => <line key={n.id} x1={x(n.day)} x2={x(n.day)} y1={T} y2={H - B} strokeWidth={1.5} strokeDasharray="4 3" style={{ stroke: "var(--color-slate-500)" }}><title>{n.text}</title></line>)}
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
          {notes.filter((n) => n.day === on.day).map((n) => <p key={n.id} className="mt-1 border-t border-line pt-1">Note: {n.text}</p>)}
          {updates.filter((u) => u.from <= on.day && (!u.to || u.to >= on.day)).map((u) => <p key={u.name} className="mt-1 border-t border-line pt-1">Google: {u.name}</p>)}
        </div>
      )}
    </div>
  );
}

/** Asks Google about the page that should rank: a page that is not in the index cannot have a position. */
function IndexCheck({ tracker, id, page, target }: { tracker: string; id: string; page: string; target: boolean }) {
  const [got, setGot] = useState<Awaited<ReturnType<typeof indexAction>> | null>(null), [busy, setBusy] = useState(false);
  const ask = async () => { setBusy(true); setGot(await indexAction(tracker, id).catch(() => ({ ok: false as const, error: "We couldn't reach the server. Try again." }))); setBusy(false); };
  return (
    <section aria-label="Is the page in Google" className="rounded-xl border border-[var(--pgx-card-border)] p-4">
      <div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1 basis-56"><h3 className="text-sm font-semibold">Is the page in Google?</h3><p className="truncate text-sm text-slate-600" title={page}>{target ? "Target page" : "Page shown last"}: {path(page)}</p></div><button type="button" onClick={ask} disabled={busy} className={buttonClass("secondary", "sm")}><Icon name="search" size={14} />{busy ? "Asking Google…" : got ? "Ask again" : "Check in Google"}</button></div>
      <div aria-live="polite">{got && (got.ok ? <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm text-slate-700"><p className="flex flex-wrap items-center gap-2"><Badge tone={got.state === "in" ? "green" : got.state === "out" ? "red" : "amber"} dot>{got.state === "in" ? "In Google" : got.state === "out" ? "Not in Google" : "Google does not say"}</Badge>{got.text && <span>{got.text}</span>}</p>{got.lastCrawl && <p>Google last read it on {dayName(got.lastCrawl)}.</p>}{got.instead && <p className="break-all">Google treats it as a copy of <a href={got.instead} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">{path(got.instead)}</a>, and shows that one.</p>}</div> : <p className="mt-3 border-t border-line pt-3 text-sm text-red-700">{got.error}</p>)}</div>
    </section>
  );
}

export function HistoryPanel({ tracker, id, keyword, onClose }: { tracker: string; id: string; keyword: string; onClose: () => void }) {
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
  const lines = h ? h.notes.filter((n) => n.day >= from && n.day <= to) : [], shades = h ? h.updates.filter((u) => u.from <= to && (!u.to || u.to >= from)) : [];
  const page = h ? h.target || h.days.findLast((d) => d.pages.length)?.pages[0].page : "", check = h && page && <IndexCheck tracker={tracker} id={id} page={page} target={!!h.target} />;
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
            <Chart days={rows} from={from} to={to} notes={lines} updates={shades} />
            {(shades.length > 0 || lines.length > 0) && <p className="!mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{shades.length > 0 && <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px] border border-amber-500 bg-amber-300/50" />{shades.length === 1 ? shades[0].name : `${shades.length} Google updates`}</span>}{lines.length > 0 && <span className="flex items-center gap-1.5"><span aria-hidden className="h-3 border-l-2 border-dashed border-slate-500" />{lines.length === 1 ? lines[0].text : words(lines.length, "note")}</span>}</p>}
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
            {check}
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
          {!rows.length && check}
        </>}
      </div>
    </dialog>
  );
}
