"use client";
// The website's searches: what won and lost against the period before, and where more clicks are within reach.
import { useState, type ReactNode } from "react";
import { addKeywordsAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Card, buttonClass, cx } from "@/components/ui";
import type { Mover, Overview } from "@/lib/gmb/rank/overview-rules";
import { shown } from "@/lib/gmb/rank/rules";
import { Change, CsvButton, Position, Seg, num, path, pct, words } from "./parts";

export type SearchesData = Pick<Overview, "days" | "movers" | "almost" | "low" | "fresh" | "goal" | "searchCount" | "cut">;

function MoverList({ rows, up, pages }: { rows: Mover[]; up: boolean; pages: boolean }) {
  return (
    <section aria-label={up ? "Winners" : "Losers"} className="relative min-w-0 overflow-hidden rounded-xl border border-[var(--pgx-card-border)]">
      <h3 className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-2.5 text-sm font-semibold text-slate-900"><Icon name={up ? "sortUp" : "sortDown"} size={15} className={up ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"} />{up ? "Winners" : "Losers"}</h3>
      {rows.length ? <ul className="divide-y divide-line">{rows.map((m) => (
        <li key={m.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto_5rem]">
          {pages ? <a href={m.key} target="_blank" rel="noreferrer" title={m.key} className="min-w-0 flex-1 truncate text-slate-900 hover:text-brand-700">{path(m.key)}</a> : <span className="min-w-0 flex-1 break-words text-slate-900">{m.key}</span>}
          <span className="order-last whitespace-nowrap text-xs tabular-nums text-slate-600 sm:order-none">{m.before ? `${num(m.before)} before, ${num(m.now)} now` : `${num(m.now)} now`}</span>
          <span className="text-right">{m.before ? <Change kind="count" now={m.now} before={m.before} /> : <Badge tone="green">New</Badge>}</span>
        </li>
      ))}</ul> : <p className="px-4 py-8 text-center text-sm text-slate-600">{up ? "Nothing gained in this period." : "Nothing lost in this period."}</p>}
    </section>
  );
}

const WHAT = [["searches", "Searches"], ["pages", "Pages"]] as const, BY = [["clicks", "Clicks"], ["impressions", "Views"]] as const;
const CHANCES = [["almost", "Almost there"], ["low", "Few clicks"], ["fresh", "New searches"]] as const;
type Chance = (typeof CHANCES)[number][0];
type Line = { key: string; position: number; impressions: number; clicks: number; gain: number | null; usual?: number };

export function SearchesPanel({ id, name, d, followed }: { id: string; name: string; d: SearchesData; /** keywords already on the list */ followed: string[] }) {
  const [what, setWhat] = useState<(typeof WHAT)[number][0]>("searches"), [by, setBy] = useState<(typeof BY)[number][0]>("clicks"), [kind, setKind] = useState<Chance>("almost");
  const [mine, setMine] = useState(() => new Set(followed)), [busy, setBusy] = useState(""), [all, setAll] = useState(false);
  const m = d.movers[what][by], rows: Line[] = kind === "almost" ? d.almost : kind === "low" ? d.low : d.fresh.map((r) => ({ ...r, gain: null })), show = all ? rows : rows.slice(0, 10), left = rows.filter((r) => !mine.has(r.key));
  const follow = async (keys: string[], mark: string) => {
    setBusy(mark);
    const r = await addKeywordsAction(id, keys).catch(() => null);
    setBusy("");
    if (r?.ok) { setMine((s) => new Set([...s, ...keys])); toast.success(r.message ?? "Added."); } else toast.error(r?.error ?? "We couldn't reach the server. Try again.");
  };
  const about: Record<Chance, ReactNode> = {
    almost: <>Places 4 to 20 with 50 views or more, without brand searches. A few places up bring them where people click.{d.goal != null && <> The extra clicks are what place 3 would bring: on this website {pct(d.goal)} of people click there.</>}</>,
    low: "On the first page, but clicked less than half as often as this website's other searches at the same place. A better title and description often fix it.",
    fresh: `Searches Google did not show the website for in the ${d.days} days before. Follow the ones that matter.`,
  };
  const gains = kind !== "fresh" && rows.some((r) => r.gain != null);
  return (
    <div className="space-y-5">
      <Card title="Chances" description={`From ${words(d.searchCount, "search", "searches")} in the last ${d.days} days.`} actions={<span className="flex flex-wrap items-center gap-2"><Seg label="Kind" value={kind} onChange={(k) => { setKind(k); setAll(false); }} options={CHANCES} /><CsvButton what="these searches" name={`${name} ${kind}`} rows={() => [["Search", "Position", "Views", "Clicks", "Click rate %", ...(gains ? ["Extra clicks"] : [])], ...rows.map((r) => [r.key, r.position, r.impressions, r.clicks, Number(((r.clicks / Math.max(1, r.impressions)) * 100).toFixed(2)), ...(gains ? [r.gain] : [])])]} /></span>}>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><p className="max-w-3xl flex-1 basis-72 text-sm leading-6 text-slate-700">{about[kind]}</p>{left.length > 1 && <button type="button" disabled={!!busy} onClick={() => follow(left.map((r) => r.key), "all")} className={buttonClass("secondary", "sm")}><Icon name="plus" size={14} />{busy === "all" ? "Adding…" : `Follow all ${left.length}`}</button>}</div>
        {rows.length ? <div className="relative overflow-x-auto rounded-xl border border-[var(--pgx-card-border)]"><table className="w-full text-sm">
          <thead className="bg-[var(--pgx-thead)] text-xs text-[var(--pgx-thead-fg)]"><tr><th scope="col" className="px-3 py-2 text-left font-semibold">Search</th>{["Position", "Views", "Clicks", "Click rate", ...(gains ? ["Extra clicks"] : [])].map((h) => <th key={h} scope="col" className={cx("whitespace-nowrap px-3 py-2 text-right font-semibold", h.startsWith("Click") && "hidden sm:table-cell")}>{h}</th>)}<th className="px-3 py-2"><span className="sr-only">Follow</span></th></tr></thead>
          <tbody>{show.map((r) => (
            <tr key={r.key} className="border-t border-line text-slate-700"><td className="min-w-28 break-words px-3 py-2 font-medium text-slate-900">{r.key}</td><td className="px-3 py-2 text-right"><Position value={r.position} /></td><td className="px-3 py-2 text-right tabular-nums">{num(r.impressions)}</td><td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{num(r.clicks)}</td>
              <td className="hidden whitespace-nowrap px-3 py-2 text-right tabular-nums sm:table-cell">{pct(r.clicks / Math.max(1, r.impressions))}{r.usual != null && <span className="block text-xs text-slate-500">usual {pct(r.usual)}</span>}</td>
              {gains && <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{r.gain ? `+${num(r.gain)}` : "–"}</td>}
              <td className="px-3 py-2 text-right">{mine.has(r.key) ? <Badge tone="green">Followed</Badge> : <button type="button" disabled={!!busy} onClick={() => follow([r.key], r.key)} className={buttonClass("secondary", "sm")}>{busy === r.key ? "Adding…" : "Follow"}<span className="sr-only"> {r.key}</span></button>}</td></tr>
          ))}</tbody></table></div> : <p className="rounded-xl border border-dashed border-[var(--pgx-card-border)] px-4 py-10 text-center text-sm text-slate-600">{kind === "low" ? "Nothing stands out: every search is clicked about as often as its place allows, or the website has too few views to tell." : kind === "fresh" ? "No new search with 5 views or more." : "No search between place 4 and 20 has 50 views yet. Try 90 days."}</p>}
        {rows.length > 10 && <button type="button" onClick={() => setAll(!all)} className={`${buttonClass("ghost", "sm")} mt-2`}>{all ? "Show 10" : `Show all ${rows.length}`}</button>}
      </Card>
      <Card title="Winners and losers" description={`The biggest changes against the ${d.days} days before.`} actions={<span className="flex flex-wrap items-center gap-2"><Seg label="Of" value={what} onChange={setWhat} options={WHAT} /><Seg label="By" value={by} onChange={setBy} options={BY} /><CsvButton what="winners and losers" name={`${name} winners losers ${what}`} rows={() => [[what === "pages" ? "Page" : "Search", "Now", "Before", "Change"], ...[...m.up, ...m.down].map((x) => [x.key, x.now, x.before, x.now - x.before])]} /></span>}>
        <div className="grid gap-4 xl:grid-cols-2"><MoverList rows={m.up} up pages={what === "pages"} /><MoverList rows={m.down} up={false} pages={what === "pages"} /></div>
      </Card>
      {d.cut && <Cut />}
      <p className="text-xs leading-5 text-slate-600">Google keeps very rare searches private, so they are not in these lists. Average positions: {shown(1)} is the first result.</p>
    </div>
  );
}
export const Cut = () => <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:text-amber-200"><Icon name="alert" size={16} className="mt-0.5 shrink-0" />Google has more rows than one report holds. The rarest searches and pages are missing here; the totals on the Overview are complete.</p>;
