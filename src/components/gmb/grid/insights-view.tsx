"use client";
// What one keyword's grid means: numbers, who shows up most, what to fix first, and everyone Google showed.
import { useMemo, useState } from "react";
import { Badge, Card, LinkButton, cx } from "@/components/ui";
import { gridLabel, inUnit } from "@/lib/gmb/grid/geo";
import { bandColor, insights, type Rival } from "@/lib/gmb/grid/stats";
import type { GridConfig, KeywordData, Priority } from "@/lib/gmb/grid/types";
import { BizPhoto, avgText as avg, gradeText } from "./parts";
import { InlineIcon } from "@/components/icons";

const TONE = { high: "red", medium: "amber", low: "gray" } as const;
export const PriorityBadge = ({ p }: { p: Priority }) => <Badge tone={TONE[p]}>{p[0].toUpperCase() + p.slice(1)}</Badge>;
const km2 = (n: number) => `${n < 10 ? Math.round(n * 10) / 10 : Math.round(n)} km²`;
const people = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const COLUMNS = [
  ["pins", "Points", -1], ["avg", "Average rank", 1], ["top3Pct", "Top 3", -1], ["rating", "Rating", -1], ["reviews", "Reviews", -1],
] as const;
type Col = (typeof COLUMNS)[number][0];

export function InsightsView({ grid, keyword, data, campaignHref, print }: { grid: GridConfig; keyword: string; data: KeywordData; campaignHref?: string; print?: boolean }) {
  const x = useMemo(() => insights(grid, data), [grid, data]);
  const b = grid.business, s = x.stats, n = s.measured;
  const top = [...x.others].sort((p, q) => q.pins - p.pins || (p.avg ?? 99) - (q.avg ?? 99)).slice(0, 10);
  const [sort, setSort] = useState<{ by: Col; dir: 1 | -1 }>({ by: "avg", dir: 1 });
  const rows = useMemo(() => {
    const v = (r: Rival) => r[sort.by] ?? (sort.dir === 1 ? Infinity : -Infinity);
    return [...x.rivals].sort((p, q) => (v(p) - v(q)) * sort.dir || (p.avg ?? 99) - (q.avg ?? 99));
  }, [x.rivals, sort]);

  const facts = [
    `${people(x.others.length, "other business shows", "other businesses show")} up on this grid (${km2(x.areaKm2)}).`,
    `Position in the area: ${x.position}.`,
    x.leader ? `${x.leader.name} leads: in the top 3 at ${x.leader.top3Pct}% of the points.` : "No other business reaches the top 3 here.",
    x.dominators ? `${people(x.dominators, "business is", "businesses are")} in the top 3 on more than half of the grid.` : "No other business holds more than half of the grid.",
    x.avgRating != null ? `The others have a rating of ${x.avgRating} and ${x.avgReviews} reviews on average.` : "",
    x.categories.length ? `Most common categories: ${x.categories.slice(0, 3).map((c) => `${c.name} (${c.n})`).join(", ")}.` : "",
  ].filter(Boolean);

  const tile = (label: string, value: string, note: string, tint: string) => (
    <div className={cx("rounded-xl p-4", tint)}><p className="text-xs font-medium text-slate-600">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p><p className="mt-1 text-xs text-slate-600">{note}</p></div>
  );

  return (
    <div className="space-y-4">
      <Card title={`${b.name}: ${keyword}`} description={`${gridLabel(grid)} · ${n} points measured`} className="break-inside-avoid">
        <div className={cx("grid gap-3", print ? "grid-cols-4" : "grid-cols-2 lg:grid-cols-4")}>
          {tile("Share of local voice", `${s.voice}%`, "How much of the map you hold", "bg-violet-50")}
          {tile("Average rank", avg(s.avg), "A point outside the top 20 counts as 21", "bg-brand-50")}
          {tile("Rating", b.rating != null ? String(b.rating) : "–", x.avgRating != null ? `The others: ${x.avgRating}` : "No other ratings", "bg-amber-50")}
          {tile("Reviews", b.reviews != null ? String(b.reviews) : "–", x.avgReviews != null ? `The others: ${x.avgReviews} on average` : "", "bg-emerald-50")}
        </div>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-700">{facts.map((f) => <li key={f}>{f}</li>)}</ul>
      </Card>

      <Card title="What to fix first" description="In order of impact, from this scan." className="break-inside-avoid">
        <ol className="space-y-3">
          {x.actions.map((a, i) => (
            <li key={a.title} className="flex flex-wrap items-start gap-3 rounded-xl bg-surface-2 p-4 sm:flex-nowrap">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{i + 1}</span>
              <div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">{a.title}<PriorityBadge p={a.priority} /><span className="text-xs font-normal text-slate-500">{a.topic}</span></p>
                <p className="mt-1 max-w-prose text-sm text-slate-700">{a.text}</p></div>
              {campaignHref && a.priority !== "low" && a.topic !== "Reviews" && <LinkButton href={campaignHref} variant="secondary" size="sm">Plan outreach</LinkButton>}
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card title="Weakest side" className="break-inside-avoid">
          {x.weakest ? <><p className="text-xl font-semibold capitalize text-slate-900">{x.weakest.name}</p><p className="mt-1 text-sm text-slate-600">Average rank {avg(x.weakest.avg)} over {people(x.weakest.points, "point", "points")}.</p></>
            : <p className="text-sm text-slate-600">{s.pins ? "The rank is about the same in every direction." : "You are not in the top 20 anywhere on this grid."}</p>}
        </Card>
        <Card title="Rank by distance" className="break-inside-avoid">
          <dl className="space-y-1.5 text-sm">{x.rings.map((r) => <div key={r.name} className="flex justify-between gap-3"><dt className="text-slate-600">{r.name}</dt><dd className="font-semibold tabular-nums text-slate-900">{avg(r.avg)}</dd></div>)}</dl>
        </Card>
        <Card title="Quick wins" className="break-inside-avoid">
          <p className="text-xl font-semibold text-slate-900">{people(s.quickWins, "point", "points")}</p>
          <p className="mt-1 text-sm text-slate-600">At #4 to #7: the closest to the top 3.</p>
        </Card>
      </div>

      {top.length > 0 && (
        <Card title="Who shows up most" description={`At how many of the ${n} points each business is in the top 20. The colour shows its average rank.`} className="break-inside-avoid">
          <ul className="space-y-2">
            {top.map((r) => (
              <li key={r.i} className="grid grid-cols-[minmax(0,13rem)_1fr_3.5rem] items-center gap-3 text-xs">
                <span className="flex min-w-0 items-center gap-2 text-slate-700" title={r.name}><BizPhoto name={r.name} photo={r.photo} size={24} /><span className="truncate">{r.name}</span></span>
                <span className="h-3 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${(r.pins / (n || 1)) * 100}%`, background: bandColor(r.avg == null ? null : Math.round(r.avg)).fill }} /></span>
                <span className="text-right tabular-nums text-slate-900">{r.pins} of {n}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {x.categories.length > 0 && (
        <Card padded={false} className="break-inside-avoid" title="Category analysis" description="The other businesses on this grid by their main Google category.">
          <div className="relative overflow-x-auto">
            <table className="pgx-table w-full text-left text-sm">
              <thead><tr className="border-b border-line text-xs text-slate-600">
                {["Category", "Competitors", "Average rank", "Average rating", "Top competitors"].map((h, i) => <th key={h} scope="col" className={cx("whitespace-nowrap px-4 py-2.5 font-semibold", i > 0 && i < 4 && "text-right")}>{h}</th>)}
              </tr></thead>
              <tbody>
                {x.categories.map((c) => (
                  <tr key={c.name} className="break-inside-avoid border-b border-line last:border-0">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{c.name}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{c.n}</td>
                    <td className="px-4 py-2.5 text-right"><span className={cx("font-semibold tabular-nums", gradeText(c.avg))}>{avg(c.avg)}</span></td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{c.rating ?? "–"}</td>
                    <td className="min-w-64 px-4 py-2.5 text-xs text-slate-600">{c.top.map((r) => `${r.name} (${avg(r.avg)})`).join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card padded={false} title="Everyone on the grid" description={`${x.rivals.length} businesses. Points are ${inUnit(grid.spacingM, grid.unit)} apart.`}>
        <div className="relative overflow-x-auto">
          <table className="pgx-table w-full text-left text-sm">
            <thead><tr className="border-b border-line text-xs text-slate-600">
              <th scope="col" className="px-4 py-2.5 font-semibold">#</th><th scope="col" className="px-4 py-2.5 font-semibold">Business</th>
              {COLUMNS.map(([key, label, first]) => (
                <th key={key} scope="col" aria-sort={sort.by === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className="px-4 py-2.5 text-right font-semibold">
                  {print ? label : <button type="button" onClick={() => setSort(sort.by === key ? { by: key, dir: sort.dir === 1 ? -1 : 1 } : { by: key, dir: first })} className={cx("whitespace-nowrap hover:text-slate-900", sort.by === key && "text-brand-700")}>{label}{sort.by === key && <InlineIcon name={sort.dir === 1 ? "sortUp" : "sortDown"} className="ml-0.5" />}</button>}
                </th>
              ))}
            </tr></thead>
            <tbody>
              {(print ? rows.filter((r, i) => i < 15 || r.you) : rows).map((r) => (
                <tr key={r.i} className={cx("break-inside-avoid border-b border-line last:border-0", r.you && "bg-brand-50")}>
                  <td className="px-4 py-2.5 tabular-nums text-slate-500">{rows.indexOf(r) + 1}</td>
                  <td className="px-4 py-2.5"><span className="flex items-center gap-3"><BizPhoto name={r.name} photo={r.you ? b.photo : r.photo} size={32} /><span className="min-w-0"><span className={cx("block text-slate-900", r.you && "font-semibold")}>{r.name}{r.you && " (You)"}</span><span className="block text-xs text-slate-500">{r.address}</span></span></span></td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">{r.pins} of {n}</td>
                  <td className="px-4 py-2.5 text-right"><span className={cx("font-semibold tabular-nums", gradeText(r.avg))}>{avg(r.avg)}</span></td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.top3Pct}%</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.rating ?? "–"}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.reviews ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {print && rows.length > 15 && <p className="px-4 py-2 text-xs text-slate-500">The best 15 are shown. The full list is in the online report and the CSV file.</p>}
      </Card>
    </div>
  );
}
