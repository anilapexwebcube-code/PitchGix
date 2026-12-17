"use client";
// The report of a grid scan: rank map, head-to-head, insights and AI summary, one keyword at a time.
// The team sees everything; a client opening the shared link sees the same without the buttons that change things.
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { Badge, Button, Card, Field, Select, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { BANDS, change, grade, mapsLink, myRanks, rankStats, ranksOf, rivals, type RankStats, type Rival } from "@/lib/gmb/grid/stats";
import { OK, type AiSummary, type GridConfig, type KeywordData } from "@/lib/gmb/grid/types";
import { InsightsView, PriorityBadge } from "./insights-view";
import { Segmented } from "./parts";
import { RankMap } from "./rank-map";

export type ReportKeyword = { id: string; keyword: string; data: KeywordData; done: boolean; ai: AiSummary | null };
export type EarlierScan = { id: string; date: string; byKeyword: Record<string, { stats: RankStats; before: (number | null | undefined)[] }> };
export type ReportProps = {
  grid: GridConfig;
  /** "17 Dec 2026" */
  date: string;
  keywords: ReportKeyword[];
  earlier: EarlierScan[];
  /** writes the AI summary of a keyword; missing on the client's page */
  summarise?: (resultId: string) => Promise<{ ok: true; ai: AiSummary } | { ok: false; error: string }>;
  aiOn?: boolean;
  /** where "Plan outreach" leads; missing when the person may not use Sales Engagement */
  campaignHref?: string;
  /** buttons under the numbers of the rank map (run again, delete) */
  manage?: ReactNode;
};

const TABS = [["map", "Rank map"], ["versus", "Head-to-head"], ["insights", "Insights"], ["ai", "AI summary"]] as const;
type Tab = (typeof TABS)[number][0];
const toneText = { excellent: "text-emerald-700", good: "text-lime-700", medium: "text-amber-700", poor: "text-red-700", none: "text-slate-600" } as const;
export const gradeText = (avg: number | null) => toneText[grade(avg).band];
export const avgText = (avg: number | null) => (avg == null ? "–" : avg > 20.5 ? "20+" : String(avg));

export function GridReport(p: ReportProps) {
  const [tab, setTab] = useState<Tab>("map");
  const [at, setAt] = useState(0);
  const [written, setWritten] = useState<Record<string, AiSummary>>({});
  const k = p.keywords[Math.min(at, p.keywords.length - 1)];
  const tabs = TABS.filter(([id]) => id !== "ai" || p.summarise || p.keywords.some((x) => x.ai));

  return (
    // pgx-flow: a text page, as long as it needs. The map tabs fill the screen instead.
    <div className={cx("flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:gap-3", (tab === "insights" || tab === "ai") && "pgx-flow")}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line">
      <div role="tablist" aria-label="Report" className="-mb-px flex max-w-full gap-1 overflow-x-auto overflow-y-hidden">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="grid-panel" onClick={() => setTab(id)}
            className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500",
              tab === id ? "border-brand-600 text-brand-700" : "border-transparent text-slate-600 hover:text-slate-900")}>{label}</button>
        ))}
      </div>
      {tab !== "map" && p.keywords.length > 1 && (
        <div className="flex flex-wrap gap-1.5 pb-1.5" role="group" aria-label="Keyword">
          {p.keywords.map((x, i) => (
            <button key={x.id} type="button" aria-pressed={x === k} disabled={!x.done} onClick={() => setAt(i)}
              className={cx("rounded-full border px-3 py-1 text-xs font-medium disabled:opacity-50", x === k ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-700 hover:border-slate-400")}>{x.keyword}</button>
          ))}
        </div>
      )}
      </div>

      <div role="tabpanel" id="grid-panel" className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col" aria-labelledby={`tab-${tab}`}>
        {tab === "map" ? <MapTab key={k.id} {...p} k={k} at={at} setAt={setAt} />
          : !k.done ? <Card><p className="text-sm text-slate-600">“{k.keyword}” is still being scanned.</p></Card>
          : tab === "versus" ? <Versus key={k.id} grid={p.grid} k={k} />
          : tab === "insights" ? <InsightsView key={k.id} grid={p.grid} keyword={k.keyword} data={k.data} campaignHref={p.campaignHref} />
          : <AiTab key={k.id} k={k} ai={written[k.id] ?? k.ai} summarise={p.summarise} aiOn={p.aiOn} onDone={(ai) => setWritten({ ...written, [k.id]: ai })} />}
      </div>
    </div>
  );
}

// ---------- Rank map ----------

function MapTab({ grid, date, keywords, earlier, manage, k, at, setAt }: ReportProps & { k: ReportKeyword; at: number; setAt: (i: number) => void }) {
  const [point, setPoint] = useState<number | null>(null);
  const history = earlier.filter((e) => e.byKeyword[k.keyword]);
  const [versus, setVersus] = useState("");
  const before = history.find((e) => e.id === versus)?.byKeyword[k.keyword];

  const ranks = useMemo(() => myRanks(k.data), [k.data]);
  const stats = useMemo(() => rankStats(ranks), [ranks]);
  const changes = useMemo(() => {
    const old = earlier.find((e) => e.id === versus)?.byKeyword[k.keyword]?.before;
    return old && ranks.map((r, i) => change(r, old[i]));
  }, [earlier, versus, k.keyword, ranks]);
  const here = point != null ? k.data.points[point] : null;
  const mine = here?.s === OK && here.rank != null ? here.list[here.rank - 1] : -1;
  const marks = useMemo(() => (here?.s === OK ? here.list.map((b, i) => ({ biz: k.data.biz[b], rank: i + 1, b })).filter((x) => x.b !== mine) : undefined), [here, k.data, mine]);

  return (
    <div className="pgx-fill grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-3">
      <RankMap grid={grid} ranks={ranks} changes={changes} rivals={marks} selected={point} onSelect={setPoint} label={`Map of ${grid.points.length} points around ${grid.business.name}, coloured by rank for ${k.keyword}`} className="h-[60vh] min-h-[360px] lg:h-auto lg:min-h-0">
        {here && (
          <div className="absolute inset-x-3 bottom-3 z-10 flex max-h-[60%] flex-col rounded-xl border border-line bg-surface shadow-xl sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-3 sm:max-h-none sm:w-80">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{here.s !== OK ? "This point was not measured" : here.rank != null ? `#${here.rank} at this point` : "Not in the top 20 at this point"}</p>
                <p className="text-xs text-slate-500">{here.s === OK ? `${here.list.length} businesses Google shows here` : "Google did not answer for it."}</p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setPoint(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Icon name="x" size={16} /></button>
            </div>
            <ol className="min-h-0 flex-1 overflow-y-auto p-2">
              {here.list.map((b, i) => {
                const x = k.data.biz[b], c = BANDS.find((n) => n.key === (i < 3 ? "excellent" : i < 5 ? "good" : i < 15 ? "medium" : "poor"))!;
                return (
                  <li key={b} className={cx("flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs", b === mine && "bg-brand-50")}>
                    <span className="grid size-5 shrink-0 place-items-center rounded text-[10px] font-bold" style={{ background: c.fill, color: c.text }}>{i + 1}</span>
                    <a href={mapsLink(x)} target="_blank" rel="noopener noreferrer" className={cx("min-w-0 flex-1 truncate hover:underline", b === mine ? "font-semibold text-brand-700" : "text-slate-800")} title={x.name}>{x.name}{b === mine && " (this business)"}</a>
                    <span className="shrink-0 tabular-nums text-slate-600">{x.rating != null ? `${x.rating}★ (${x.reviews ?? 0})` : "No reviews"}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </RankMap>

      <div className="pgx-thin-scroll space-y-3 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1.5">
        <Card padded={false}>
          <div className="border-b border-line px-4 py-3">
            <p className="flex items-baseline justify-between gap-3 text-sm font-semibold text-slate-900">{grid.business.name}{grid.business.rating != null && <span className="shrink-0 font-normal text-slate-600">★ {grid.business.rating} ({grid.business.reviews ?? 0})</span>}</p>
            <p className="mt-0.5 text-xs text-slate-500">{gridLabel(grid)} · {date}</p>
          </div>
          <div className="space-y-2 p-3" role="group" aria-label="Keywords">
            {keywords.map((x, i) => {
              const s = x === k ? stats : rankStats(myRanks(x.data)), g = grade(s.avg);
              return (
                <button key={x.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}
                  className={cx("flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-brand-500", i === at ? "border-brand-600 bg-brand-50" : "border-line hover:border-slate-400")}>
                  <span className="min-w-0"><span className="block truncate text-xs font-medium text-slate-700">{x.keyword}</span>
                    {x.done ? <span className={cx("text-lg font-semibold tabular-nums", gradeText(s.avg))}>{avgText(s.avg)} <span className="text-xs font-normal text-slate-500">average rank</span></span> : <span className="text-xs text-slate-500">Scanning…</span>}</span>
                  {x.done && <span className={cx("shrink-0 text-xs font-semibold", gradeText(s.avg))}>{g.label}</span>}
                </button>
              );
            })}
          </div>
        </Card>

        <StatsCard stats={stats} before={before?.stats} />

        {history.length > 0 && (
          <Card title="Compare over time">
            <Field label="Compare with" hint={changes ? "▲ and ▼ on the map show the places won and lost at each point." : undefined}>
              <Select value={versus} onChange={(e) => setVersus(e.target.value)}>
                <option value="">Nothing</option>
                {history.map((e) => <option key={e.id} value={e.id}>{e.date}</option>)}
              </Select>
            </Field>
            <table className="mt-4 w-full text-left text-xs">
              <thead className="text-slate-500"><tr><th scope="col" className="pb-1 font-medium">Scan</th><th scope="col" className="pb-1 text-right font-medium">Average rank</th><th scope="col" className="pb-1 text-right font-medium">Top 3</th></tr></thead>
              <tbody className="text-slate-700">
                <tr className="font-semibold text-slate-900"><td className="py-1">This scan</td><td className="py-1 text-right tabular-nums">{avgText(stats.avg)}</td><td className="py-1 text-right tabular-nums">{stats.top3Pct}%</td></tr>
                {history.map((e) => { const s = e.byKeyword[k.keyword].stats; return <tr key={e.id}><td className="py-1">{e.date}</td><td className="py-1 text-right tabular-nums">{avgText(s.avg)}</td><td className="py-1 text-right tabular-nums">{s.top3Pct}%</td></tr>; })}
              </tbody>
            </table>
          </Card>
        )}
        {manage && <div className="flex flex-wrap gap-2">{manage}</div>}
      </div>
    </div>
  );
}

const Diff = ({ d, unit = "" }: { d: number | null; unit?: string }) => (!d ? null
  : <span className={cx("ml-1 text-xs font-semibold", d > 0 ? "text-emerald-700" : "text-red-700")}>{d > 0 ? "▲" : "▼"}{Math.round(Math.abs(d) * 10) / 10}{unit}</span>);

function StatsCard({ stats: s, before: b }: { stats: RankStats; before?: RankStats }) {
  const total = s.measured || 1;
  const dash = BANDS.map((x, i) => ({ ...x, n: s.bands[x.key], from: BANDS.slice(0, i).reduce((sum, y) => sum + s.bands[y.key], 0) / total }));
  const cell = (label: string, value: React.ReactNode) => <div className="px-4 py-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-0.5 text-base font-semibold tabular-nums text-slate-900">{value}</p></div>;
  return (
    <Card padded={false}>
      <div className="grid grid-cols-3 divide-x divide-line border-b border-line text-center">
        {cell("Local voice", <>{s.voice}%<Diff d={b ? s.voice - b.voice : null} /></>)}
        {cell("Avg rank", <span className={gradeText(s.avg)}>{avgText(s.avg)}<Diff d={b && s.avg != null && b.avg != null ? b.avg - s.avg : null} /></span>)}
        {cell("Top 3", <>{s.top3Pct}%<Diff d={b ? s.top3Pct - b.top3Pct : null} /></>)}
      </div>
      <div className="flex items-center gap-4 border-b border-line px-4 py-3">
        <svg viewBox="0 0 42 42" className="size-20 shrink-0" role="img" aria-label={`${s.top3} of ${s.measured} points are in the top 3`}>
          {dash.filter((x) => x.n).map((x) => <circle key={x.key} cx="21" cy="21" r="15.9155" fill="none" stroke={x.fill} strokeWidth="5" strokeDasharray={`${(x.n / total) * 100} 100`} transform={`rotate(${x.from * 360 - 90} 21 21)`} />)}
          <text x="21" y="20.5" textAnchor="middle" dominantBaseline="central" fontSize="8" fontWeight="700" fill="currentColor">{s.top3Pct}%</text>
        </svg>
        <ul className="min-w-0 flex-1 space-y-1 text-xs">
          {BANDS.map((x) => <li key={x.key} className="flex items-center gap-2 text-slate-700"><span className="size-2.5 rounded-full" style={{ background: x.fill }} aria-hidden />{x.key === "none" ? x.label : `${x.label} · ${x.range}`}<span className="ml-auto font-semibold tabular-nums text-slate-900">{s.bands[x.key]}</span></li>)}
        </ul>
      </div>
      <div className="grid grid-cols-2 [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(odd)]:border-r [&>*]:border-line">
        {cell("Best", s.best ? `#${s.best}` : "–")}{cell("Worst found", s.worst ? `#${s.worst}` : "–")}
        {cell("Visible (top 20)", `${s.visiblePct}%`)}{cell("Quick wins (#4–7)", s.quickWins)}
      </div>
    </Card>
  );
}

// ---------- Head-to-head ----------

/** A card as tall as its place in the grid, its body filling what the title leaves. */
const FILL = "lg:flex lg:min-h-0 lg:flex-col lg:[&>div]:flex lg:[&>div]:min-h-0 lg:[&>div]:flex-1 lg:[&>div]:flex-col lg:[&>header]:py-3";

function Versus({ grid, k }: { grid: GridConfig; k: ReportKeyword }) {
  const all = useMemo(() => rivals(k.data, grid.business), [k.data, grid.business]);
  const me = all.find((r) => r.you)!;
  const [other, setOther] = useState<Rival | null>(() => all.find((r) => !r.you) ?? null);
  const [view, setView] = useState<"single" | "both">("both");
  const [shown, setShown] = useState<"me" | "other">("other");
  const mine = useMemo(() => myRanks(k.data), [k.data]);
  const theirs = useMemo(() => (other ? ranksOf(k.data, other.i) : []), [k.data, other]);
  const scored = mine.map((r, i) => change(theirs[i], r)), better = scored.filter((d) => d != null && d < 0).length, worse = scored.filter((d) => d != null && d > 0).length;

  const panel = (r: Rival, ranks: (number | null | undefined)[]) => (
    <div className="flex min-w-0 flex-col gap-2 lg:min-h-0 lg:flex-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <p className="min-w-0 flex-1 basis-40 truncate text-sm font-semibold text-slate-900" title={r.name}>{r.name}{r.you && " (this business)"}</p>
        <p className="flex gap-x-3 text-xs text-slate-500">
          {([["Average", avgText(r.avg)], ["Visible", `${r.visiblePct}%`], ["Best", r.best ? `#${r.best}` : "–"]] as const).map(([a, b]) => <span key={a}>{a} <b className="font-semibold tabular-nums text-slate-900">{b}</b></span>)}
        </p>
      </div>
      <RankMap grid={grid} ranks={ranks} label={`Ranks of ${r.name}`} className="h-[46vh] min-h-[300px] lg:h-auto lg:min-h-[180px] lg:flex-1" />
    </div>
  );

  return (
    <div className="pgx-fill grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-3">
      <Card padded={false} className={FILL} title={`Businesses in this scan (${all.length})`} description="Pick one to compare with.">
        <ol className="pgx-thin-scroll max-h-[45vh] space-y-2 overflow-y-auto p-3 lg:max-h-none lg:flex-1 lg:overscroll-contain">
          {all.map((r, i) => (
            <li key={r.i} className="relative">
              <button type="button" disabled={r.you} aria-pressed={r === other} onClick={() => { setOther(r); setShown("other"); }}
                className={cx("w-full rounded-xl border px-3 py-2.5 pr-10 text-left focus-visible:outline-2 focus-visible:outline-brand-500", r.you ? "border-emerald-300 bg-emerald-50" : r === other ? "border-brand-600 bg-brand-50" : "border-line hover:border-slate-400")}>
                <span className="flex gap-2 text-sm font-medium text-slate-900"><span className="text-slate-500 tabular-nums">{i + 1}.</span><span className="min-w-0">{r.name}{r.you && " (this business)"}</span></span>
                <span className="mt-0.5 block text-xs text-slate-500">{r.address || "Address hidden"}</span>
                <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600"><span>{r.rating != null ? `★ ${r.rating} (${r.reviews ?? 0})` : "No reviews"}</span><span>Average {avgText(r.avg)}</span><span>{r.visiblePct}% visible</span></span>
              </button>
              <a href={mapsLink(r)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${r.name} in Google Maps`} title="Open in Google Maps" className="absolute right-2 top-2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Icon name="external" size={14} /></a>
            </li>
          ))}
        </ol>
      </Card>

      {other ? (
        <Card className={`${FILL} lg:[&>div]:p-3`} title={`${me.name} and ${other.name}`} description={`Better at ${better}, behind at ${worse} of ${me.measured} points.`}
          actions={<Segmented label="Maps" value={view} onChange={setView} options={[{ value: "single", label: "Single" }, { value: "both", label: "Side by side" }]} />}>
          {view === "both" ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:min-h-0 lg:flex-1">{panel(me, mine)}{panel(other, theirs)}</div> : (
            <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
              <Segmented label="Business on the map" value={shown} onChange={setShown} className="max-w-sm" options={[{ value: "me", label: "This business" }, { value: "other", label: "The other one" }]} />
              {shown === "me" ? panel(me, mine) : panel(other, theirs)}
            </div>
          )}
        </Card>
      ) : <Card><p className="text-sm text-slate-600">Google showed no other business on this grid.</p></Card>}
    </div>
  );
}

// ---------- AI summary ----------

function AiTab({ k, ai, summarise, aiOn, onDone }: { k: ReportKeyword; ai: AiSummary | null; summarise: ReportProps["summarise"]; aiOn?: boolean; onDone: (ai: AiSummary) => void }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const write = () => start(async () => {
    const r = await summarise!(k.id).catch(() => ({ ok: false as const, error: "The summary did not arrive. Try again." }));
    setError(r.ok ? "" : r.error);
    if (r.ok) onDone(r.ai);
  });
  const button = summarise && aiOn && <Button variant={ai ? "secondary" : "primary"} disabled={busy} onClick={write}>{busy ? "Writing…" : ai ? "Write again" : "Write the summary"}</Button>;
  return (
    <div className="space-y-4">
      <Card title={`AI summary: ${k.keyword}`} actions={ai && button}>
        {ai ? <p className="max-w-prose text-sm leading-relaxed text-slate-700">{ai.summary}</p> : !summarise ? <p className="text-sm text-slate-600">There is no summary for this keyword.</p> : aiOn ? (
          <div className="space-y-3"><p className="max-w-prose text-sm text-slate-600">A plain-English summary of this keyword and what to do next. It is saved with the scan, so it is written only once. The business name, its ratings and the ranks are sent to OpenAI.</p>{button}</div>
        ) : <p className="text-sm text-slate-600">AI is off. An admin can add an OpenAI API key in Settings → AI replies.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      </Card>
      {ai && ai.recommendations.length > 0 && (
        <Card title="What to do next">
          <ol className="space-y-4">{ai.recommendations.map((r) => (
            <li key={r.title} className="max-w-prose"><p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">{r.title}<PriorityBadge p={r.priority} /></p>
              <p className="mt-1 text-sm text-slate-700">{r.text}</p><p className="mt-1 text-xs text-slate-500">{r.expected}</p></li>
          ))}</ol>
          <p className="mt-4"><Badge>Written by AI. Check it before you send it to a client.</Badge></p>
        </Card>
      )}
    </div>
  );
}
