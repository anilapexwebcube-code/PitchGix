"use client";
// The followed websites, one row each: find, filter by tag, sort, and change many at once.
import { useMemo, useState } from "react";
import Link from "next/link";
import { deleteSitesAction, tagSitesAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon } from "@/components/icons";
import { PersonCard } from "@/components/person-card";
import { Badge, Card, Select, cx } from "@/components/ui";
import { GROUPS, countryName, shown, siteName } from "@/lib/gmb/rank/rules";
import type { TrackerCard } from "@/lib/gmb/rank/store";
import { BulkBar, TagFilter, Tags, tagged } from "./tags";
import { Change, Search, dayName, words } from "./parts";

const SORT = [["new", "Newest first"], ["name", "Name"], ["average", "Best average position"], ["down", "Most keywords down"], ["unread", "Most unread alerts"]] as const;
type SortKey = (typeof SORT)[number][0];
const nameOf = (x: TrackerCard) => x.name || siteName(x.property);
const PATH = "/gmb/rank-alerts";

export const State = ({ x }: { x: TrackerCard }) => x.error ? <Badge tone="red" dot title={x.error}>Cannot read</Badge> : x.reading ? <Badge tone="blue" dot>Reading history</Badge> : x.unread > 0 ? <Link href={`${PATH}/${x.id}?tab=alerts&kind=unread`}><Badge tone="blue" dot>{words(x.unread, "new alert")}</Badge></Link> : <Badge tone="green" dot>Up to date</Badge>;

function Groups({ x }: { x: TrackerCard }) {
  const none = x.keywords - x.groups.reduce((a, b) => a + b, 0), label = [...GROUPS.map((g, i) => `${g.label}: ${x.groups[i]}`), `no position: ${none}`].join(", ");
  return <div className="flex h-3 w-full min-w-28 gap-0.5 overflow-hidden rounded-md" role="img" aria-label={label} title={label}>{x.groups.map((c, i) => c > 0 && <span key={i} style={{ flexGrow: c, background: `var(--pgx-band-${i + 1})` }} />)}{none > 0 && <span className="bg-slate-200" style={{ flexGrow: none }} />}</div>;
}
function Moves({ x }: { x: TrackerCard }) {
  const m = x.moved, cell = (n: number, icon: "sortUp" | "sortDown" | null, label: string, tone: string) => <span title={`${words(n, "keyword")} ${label}`} className={cx("inline-flex items-center gap-0.5 font-semibold tabular-nums", n ? tone : "text-slate-500")}>{icon ? <Icon name={icon} size={13} /> : <span aria-hidden className="h-0.5 w-2 rounded bg-current" />}{n}<span className="sr-only"> {label}</span></span>;
  return <span className="flex items-center gap-3 text-sm">{cell(m.up, "sortUp", "up", "text-emerald-700 dark:text-emerald-400")}{cell(m.same, null, "at the same place", "text-slate-700")}{cell(m.down, "sortDown", "down", "text-red-700 dark:text-red-400")}{m.none > 0 && <span className="text-xs text-slate-500" title="Google did not report both days">{m.none} no data</span>}</span>;
}
const Where = ({ x }: { x: TrackerCard }) => <>{x.name && <>{siteName(x.property)}, </>}{x.country ? countryName(x.country) : "every country"}{x.device && `, ${x.device.toLowerCase()}`}{x.business && <> · {x.business}</>}</>;

export function SiteList({ rows, owners }: { rows: TrackerCard[]; /** who added it, by user id: only for an admin who looks at everyone's */ owners: Record<string, string> | null }) {
  const [q, setQ] = useState(""), [tag, setTag] = useState(""), [sort, setSort] = useState<SortKey>("new"), [on, setOn] = useState<string[]>([]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase(), hit = rows.filter((x) => tagged(x, tag) && (!n || `${x.name} ${x.property} ${x.business} ${x.tags.join(" ")} ${owners?.[x.owner] ?? ""}`.toLowerCase().includes(n)));
    const by: Record<SortKey, (a: TrackerCard, b: TrackerCard) => number> = { new: () => 0, name: (a, b) => nameOf(a).localeCompare(nameOf(b)), average: (a, b) => (a.average ?? 999) - (b.average ?? 999), down: (a, b) => b.moved.down - a.moved.down, unread: (a, b) => b.unread - a.unread };
    return sort === "new" ? hit : hit.toSorted(by[sort]);
  }, [rows, q, tag, sort, owners]);
  const known = [...new Set(rows.flatMap((r) => r.tags))], picked = list.filter((x) => on.includes(x.id)), all = list.length > 0 && picked.length === list.length;
  const flip = (id: string) => setOn((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])), tick = (x: TrackerCard) => <input type="checkbox" checked={on.includes(x.id)} onChange={() => flip(x.id)} aria-label={`Tick ${nameOf(x)}`} />;
  const title = (x: TrackerCard) => <div className="min-w-0"><Link href={`${PATH}/${x.id}`} className="block break-words font-semibold text-slate-900 hover:text-brand-700 hover:underline">{nameOf(x)}</Link><p className="text-xs text-slate-600"><Where x={x} /></p>{owners && <p className="text-xs text-slate-500">Added by {owners[x.owner] ? <PersonCard kind="user" id={x.owner} name={owners[x.owner]} /> : "a removed user"}</p>}{x.tags.length > 0 && <p className="mt-1.5 flex flex-wrap gap-1"><Tags tags={x.tags} /></p>}</div>;
  return (
    <section aria-label="Websites" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3"><Search value={q} onChange={setQ} label="Find a website, business or tag" className="min-w-56 flex-1 sm:max-w-80" /><label className="flex items-center gap-2 text-sm text-slate-700 sm:ml-auto">Sort by <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="w-52">{SORT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label></div>
      <TagFilter rows={rows} value={tag} onChange={setTag} />
      <Card padded={false}>
        {!list.length ? <p className="px-6 py-12 text-center text-sm text-slate-600">No website matches. Change the search or the tag.</p> : <>
          <div className="hidden overflow-x-auto lg:block"><table className="w-full text-sm">
            <thead className="bg-[var(--pgx-thead)] text-left text-xs text-[var(--pgx-thead-fg)]"><tr><th className="w-10 py-2.5 pl-5"><input type="checkbox" checked={all} onChange={() => setOn(all ? [] : list.map((x) => x.id))} aria-label="Tick every website shown" /></th>{["Website", "Keywords", "Average position", "Moved in 7 days", "In the top 10", "Position groups", "Alerts"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold last:pr-5">{h}</th>)}</tr></thead>
            <tbody>{list.map((x) => (
              <tr key={x.id} className={cx("border-t border-line align-middle text-slate-700", on.includes(x.id) && "bg-brand-50/50")}><td className="py-3 pl-5">{tick(x)}</td><td className="min-w-56 px-3 py-3">{title(x)}</td><td className="px-3 py-3 tabular-nums">{x.keywords}</td>
                <td className="whitespace-nowrap px-3 py-3"><span className="font-mono text-base font-semibold tabular-nums text-slate-900">{shown(x.average)}</span>{x.average != null && x.averageBefore != null && <span className="block text-xs"><Change kind="places" now={x.average} before={x.averageBefore} /></span>}</td>
                <td className="px-3 py-3"><Moves x={x} /></td><td className="whitespace-nowrap px-3 py-3 tabular-nums"><b className="text-slate-900">{x.now.top10}</b> of {x.keywords}<span className="block text-xs text-slate-600">{x.now.top3} in the top 3</span></td>
                <td className="w-44 px-3 py-3"><Groups x={x} /></td><td className="whitespace-nowrap px-3 py-3 pr-5"><State x={x} />{x.latest && <span className="mt-1 block text-xs text-slate-500">Data to {dayName(x.latest, false)}</span>}</td></tr>
            ))}</tbody></table></div>
          <ul className="divide-y divide-line lg:hidden">{list.map((x) => (
            <li key={x.id} className={cx("space-y-3 p-4", on.includes(x.id) && "bg-brand-50/50")}><div className="flex items-start gap-3">{tick(x)}<div className="min-w-0 flex-1">{title(x)}</div><State x={x} /></div>
              <div className="grid grid-cols-2 gap-2"><div className="rounded-lg border border-line bg-surface-2 px-3 py-2"><p className="text-xs text-slate-600">Average position</p><p className="flex flex-wrap items-baseline gap-x-2"><b className="font-mono text-lg tabular-nums text-slate-900">{shown(x.average)}</b>{x.average != null && x.averageBefore != null && <span className="text-xs"><Change kind="places" now={x.average} before={x.averageBefore} /></span>}</p></div><div className="rounded-lg border border-line bg-surface-2 px-3 py-2"><p className="text-xs text-slate-600">In the top 10</p><p className="font-mono text-lg font-semibold tabular-nums text-slate-900">{x.now.top10} <span className="font-sans text-xs font-normal text-slate-600">of {x.keywords}</span></p></div></div>
              <Moves x={x} /><Groups x={x} /></li>
          ))}</ul>
        </>}
      </Card>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{GROUPS.map((g, i) => <span key={g.key} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: `var(--pgx-band-${i + 1})` }} />{g.label}</span>)}<span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px] bg-slate-200" />No position</span></p>
      <BulkBar picked={picked} one="website" known={known} onClear={() => setOn([])} onTags={(a, d) => tagSitesAction(picked.map((x) => x.id), a, d)} onDelete={() => deleteSitesAction(picked.map((x) => x.id))} deleteText="Their keywords, history, notes and alerts are deleted for good. Nothing changes in Search Console." />
    </section>
  );
}
