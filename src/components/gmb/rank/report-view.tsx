"use client";
// The rankings report as the client sees it: the same on the shared link and in the PDF.
import { Badge, Stat, cx } from "@/components/ui";
import { AGAINST, change, type Mover } from "@/lib/gmb/rank/overview-rules";
import { GROUPS, shown } from "@/lib/gmb/rank/rules";
import type { RankReport } from "@/lib/gmb/rank/report";
import { DayChart } from "./day-chart";
import { mapText } from "./map-web";
import { Compare } from "./overview";
import { Change, MoveMark, Position, dayName, num, path, pct } from "./parts";

function Part({ title, about, children, keep }: { title: string; about?: string; children: React.ReactNode; /** never cut by a page end */ keep?: boolean }) {
  return <section className={cx("mt-8", keep && "break-inside-avoid")}><h2 className="break-after-avoid text-lg font-semibold text-slate-900">{title}</h2>{about && <p className="mt-0.5 text-sm text-slate-600">{about}</p>}<div className="mt-3">{children}</div></section>;
}
const th = "px-3 py-2 text-left text-xs font-semibold text-[var(--pgx-thead-fg)]", td = "border-t border-line px-3 py-2 align-top text-sm text-slate-700";
function Rows({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return <div className="overflow-x-auto rounded-xl border border-[var(--pgx-card-border)] print:overflow-visible"><table className="w-full"><thead className="bg-[var(--pgx-thead)]"><tr>{head.map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="break-inside-avoid">{r.map((c, k) => <td key={k} className={cx(td, !k && "break-words font-medium text-slate-900")}>{c}</td>)}</tr>)}</tbody></table></div>;
}
const Movers = ({ rows, title }: { rows: Mover[]; title: string }) => <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold text-slate-900">{title}</h3>{rows.length ? <Rows head={["Search", "Before", "Now", "Change"]} rows={rows.map((m) => [m.key, m.before ? num(m.before) : "–", num(m.now), m.before ? <Change key="c" kind="count" now={m.now} before={m.before} /> : <Badge key="c" tone="green">New</Badge>])} /> : <p className="text-sm text-slate-600">None.</p>}</div>;

export function RankReportView({ r, print }: { r: RankReport; print?: boolean }) {
  const { view: v, over: o } = r, now = o?.periods.now.sum, was = o?.periods.previous.sum, maps = v.rows.some((x) => x.map), last = v.bands.at(-1);
  const rows = v.rows.toSorted((a, b) => (a.position ?? 999) - (b.position ?? 999)).slice(0, 200), days = o ? o.daily.filter((d) => d.day >= r.from && d.day <= r.to) : [];
  const p = (a: number, b?: number) => { const c = b == null ? null : change(a, b); return c ? { text: `${Math.abs(c)}%`, good: c > 0, up: c > 0 } : null; };
  return (
    <div className={cx(print && "text-[0.94em]")}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 print:grid-cols-4">
        {now && <><Stat label="Clicks" value={num(now.clicks)} delta={p(now.clicks, was?.clicks)} sub={was ? `against the ${r.days} days before` : `${r.days} days`} /><Stat label="Views" value={num(now.impressions)} delta={p(now.impressions, was?.impressions)} sub={`against the ${r.days} days before, click rate ${pct(now.ctr)}`} /></>}
        <Stat label="In the top 10" value={v.now.top10} sub={`of ${v.rows.length} keywords`} /><Stat label="Average position" value={shown(v.average)} sub={v.averageBefore == null ? "of our keywords" : `was ${shown(v.averageBefore)} a week before`} />
      </div>
      {o && days.length > 1 && <Part keep title="In Google search" about={`${dayName(r.from)} to ${dayName(r.to)}. ${r.notes.length || r.updates.length ? "Numbered lines are our notes, shaded days are Google's own updates." : ""}`}>
        <DayChart tall={110} label="Clicks and views by day" days={days.map((d) => d.day)} notes={r.notes} updates={r.updates} panels={[{ title: "Clicks", series: [{ label: "Clicks", color: "var(--pgx-chart)", values: days.map((d) => d.clicks) }] }, { title: "Views", series: [{ label: "Views", color: "var(--pgx-chart-2)", values: days.map((d) => d.impressions) }] }]} />
      </Part>}
      {o && AGAINST.some(([k]) => o.periods[k].sum) && <Part keep title="Against earlier times"><Compare periods={o.periods} /></Part>}
      {last && <Part keep title="Where the keywords are" about={`On ${dayName(last.day)}. In 7 days ${v.moved.up} moved up, ${v.moved.down} moved down and ${v.moved.same} stayed.`}>
        <div className="flex h-5 gap-0.5 overflow-hidden rounded-md">{last.counts.map((c, i) => c > 0 && <span key={i} style={{ flexGrow: c, background: `var(--pgx-band-${i + 1})` }} />)}{last.none > 0 && <span className="bg-slate-200" style={{ flexGrow: last.none }} />}</div>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">{GROUPS.map((g, i) => <span key={g.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: `var(--pgx-band-${i + 1})` }} />{g.label} <b className="tabular-nums text-slate-900">{last.counts[i]}</b></span>)}<span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-slate-200" />No position that day <b className="tabular-nums text-slate-900">{last.none}</b></span></p></Part>}
      <Part title="Our keywords" about={maps ? "The place in web search, and the average place on Google Maps around the business." : undefined}>
        {rows.length ? <Rows head={["Keyword", "Position", "7 days", "30 days", ...(maps ? ["On the map", "Map top 3"] : []), "Page"]} rows={rows.map((x) => [x.keyword, <Position key="p" value={x.position} />, <MoveMark key="7" move={x.d7} />, <MoveMark key="30" move={x.d30} />, ...(maps ? [x.map ? mapText(x.map) : "–", x.map ? `${x.map.top3}%` : "–"] : []), <span key="u" className="break-all">{x.page ? path(x.page) : "–"}</span>])} /> : <p className="text-sm text-slate-600">No keyword yet.</p>}
        {v.rows.length > rows.length && <p className="mt-2 text-xs text-slate-600">The best {rows.length} of {v.rows.length} keywords.</p>}
      </Part>
      {o && <Part title="Winners and losers" about={`Clicks against the ${r.days} days before.`}><div className="grid gap-4 md:grid-cols-2 print:grid-cols-1"><Movers title="Gained" rows={o.movers.searches.clicks.up} /><Movers title="Lost" rows={o.movers.searches.clicks.down} /></div></Part>}
      {o && o.pages.length > 0 && <Part title="Pages people found"><Rows head={["Page", "Clicks", "Views", "Position", "Top search"]} rows={o.pages.slice(0, 15).map((x) => [<span key="p" className="break-all">{path(x.key)}</span>, num(x.clicks), num(x.impressions), shown(x.position), x.top || "–"])} /></Part>}
      {(r.notes.length > 0 || r.updates.length > 0) && <Part title="What happened in this time"><Rows head={["What", "Day"]} rows={[...r.notes.map((n) => ({ at: n.day, row: [n.text, dayName(n.day)] })), ...r.updates.map((u) => ({ at: u.from, row: [`Google: ${u.name}`, `${dayName(u.from)} to ${u.to ? dayName(u.to) : "now"}`] }))].sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.row)} /></Part>}
      {r.alerts.length > 0 && <Part title="Changes that held" about="A change counts after two days, so one odd day is not in this list."><Rows head={["Keyword", "What happened", "Day"]} rows={r.alerts.map((a) => [a.keyword, <span key="t" className={cx("font-medium", a.up ? "text-emerald-700" : a.up === false ? "text-red-700" : "")}>{a.text}</span>, dayName(a.day)])} /></Part>}
      <p className="mt-8 text-xs leading-5 text-slate-600">Positions, clicks and views are Google&apos;s own numbers from Search Console. A position is the average for the day. Google publishes them two to three days late.</p>
    </div>
  );
}
