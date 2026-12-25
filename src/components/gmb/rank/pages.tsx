"use client";
// The website's pages in Google: every page with its numbers and searches, and pages that stand in each other's way.
import { Fragment, useMemo, useState } from "react";
import { pageSearchesAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon } from "@/components/icons";
import { Card, buttonClass, cx } from "@/components/ui";
import type { Overview, Rival, Row } from "@/lib/gmb/rank/overview-rules";
import { shown } from "@/lib/gmb/rank/rules";
import { TopList } from "./overview";
import { CsvButton, Position, Search, num, path, pct, words } from "./parts";
import { Cut } from "./searches";

export type PagesData = Pick<Overview, "days" | "pages" | "pageCount" | "rivals" | "cut">;
type Got = { state: "loading" } | { state: "error"; error: string } | { state: "ready"; list: Row[] };

function Searches({ id, page, days, name }: { id: string; page: string; days: number; name: string }) {
  const [got, setGot] = useState<Got>({ state: "loading" }), [asked, setAsked] = useState(false), [all, setAll] = useState(false);
  const read = () => { setAsked(true); setGot({ state: "loading" }); pageSearchesAction(id, page, days).then((r) => setGot(r.ok ? { state: "ready", list: r.list } : { state: "error", error: r.error }), () => setGot({ state: "error", error: "We couldn't reach the server. Try again." })); };
  return (
    <div ref={(el) => { if (el && !asked) read(); }} className="bg-surface-2 px-4 py-4">
      {got.state === "loading" ? <p className="flex items-center gap-2 text-sm text-slate-600" role="status"><Icon name="refresh" size={14} className="animate-spin" />Asking Google for the searches of this page</p>
        : got.state === "error" ? <p className="flex flex-wrap items-center gap-3 text-sm text-red-700">{got.error}<button type="button" onClick={read} className={buttonClass("secondary", "sm")}>Try again</button></p>
        : <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-900">{got.list.length >= 100 ? "The 100 searches with the most clicks" : words(got.list.length, "search", "searches")}</p><span className="flex gap-2"><a href={page} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}><Icon name="external" size={14} />Open the page</a><CsvButton what="the searches of this page" name={`${name} ${path(page)}`} rows={() => [["Search", "Clicks", "Views", "Position"], ...got.list.map((r) => [r.key, r.clicks, r.impressions, r.position])]} /></span></div>
          <TopList rows={all ? got.list : got.list.slice(0, 15)} empty="Google keeps the searches of this page private: too few people used them." />{got.list.length > 15 && !all && <button type="button" onClick={() => setAll(true)} className={buttonClass("ghost", "sm")}>Show all {got.list.length}</button>}</div>}
    </div>
  );
}

const STEP = 25;
type Key = "clicks" | "impressions" | "ctr" | "position";
const HEADS: [Key, string][] = [["clicks", "Clicks"], ["impressions", "Views"], ["ctr", "Click rate"], ["position", "Position"]];
const val = (r: Row, k: Key) => (k === "ctr" ? r.clicks / Math.max(1, r.impressions) : r[k]);

function RivalRow({ r }: { r: Rival }) {
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="font-semibold text-slate-900">{r.query}</p><p className="text-xs tabular-nums text-slate-600">{words(r.impressions, "view")}, {words(r.clicks, "click")}, {words(r.pages.length, "page")}</p></div>
      <ul className="mt-2 space-y-2">{r.pages.map((p, i) => (
        <li key={p.page} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_10rem]">
          <a href={p.page} target="_blank" rel="noreferrer" title={p.page} className="truncate text-slate-800 hover:text-brand-700">{path(p.page)}</a>
          <span className="order-last col-span-2 h-2 overflow-hidden rounded-full bg-slate-100 sm:order-none sm:col-span-1"><span className="block h-full rounded-full" style={{ width: `${Math.max(2, p.share * 100)}%`, background: i ? "var(--pgx-chart-2)" : "var(--pgx-chart)" }} /></span>
          <span className="text-right text-xs tabular-nums text-slate-600"><b className="text-slate-900">{Math.round(p.share * 100)}%</b> of views, place {shown(p.position)}</span>
        </li>
      ))}</ul>
    </li>
  );
}

export function PagesPanel({ id, name, d }: { id: string; name: string; d: PagesData }) {
  const [q, setQ] = useState(""), [most, setMost] = useState(STEP), [open, setOpen] = useState(""), [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "clicks", dir: -1 }), [rivals, setRivals] = useState(5);
  const list = useMemo(() => { const n = q.trim().toLowerCase(); return d.pages.filter((p) => !n || p.key.toLowerCase().includes(n) || path(p.key).toLowerCase().includes(n) || p.top.includes(n)).sort((a, b) => sort.dir * (val(a, sort.key) - val(b, sort.key)) || b.impressions - a.impressions); }, [d.pages, q, sort]);
  return (
    <div className="space-y-5">
      <Card padded={false} title="Pages in Google" description={`${words(d.pageCount, "page")} in the last ${d.days} days. Press a page to see its searches.`} actions={<span className="flex flex-wrap items-center gap-2"><Search value={q} onChange={(v) => { setQ(v); setMost(STEP); }} label="Find a page or search" className="w-56" /><CsvButton what="the pages" name={`${name} pages`} rows={() => [["Page", "Clicks", "Views", "Click rate %", "Position", "Top search"], ...list.map((p) => [p.key, p.clicks, p.impressions, Number((val(p, "ctr") * 100).toFixed(2)), p.position, p.top])]} /></span>}>
        {list.length ? <div className="relative overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-[var(--pgx-thead)] text-xs text-[var(--pgx-thead-fg)]"><tr><th scope="col" className="px-5 py-2.5 text-left font-semibold">Page</th>{HEADS.map(([k, label]) => <th key={k} scope="col" aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className={cx("whitespace-nowrap px-3 py-2.5 text-right font-semibold", k === "ctr" && "hidden sm:table-cell")}><button type="button" className={cx("inline-flex items-center gap-1 hover:underline", sort.key === k && "text-brand-700")} onClick={() => setSort((s) => (s.key === k ? { key: k, dir: s.dir === 1 ? -1 : 1 } : { key: k, dir: k === "position" ? 1 : -1 }))}>{label}{sort.key === k && <Icon name={sort.dir === 1 ? "sortUp" : "sortDown"} size={12} />}</button></th>)}<th scope="col" className="hidden px-5 py-2.5 text-left font-semibold md:table-cell">Top search</th></tr></thead>
          <tbody>{list.slice(0, most).map((p) => { const on = open === p.key; return (
            <Fragment key={p.key}>
              <tr className={cx("border-t border-line text-slate-700", on && "bg-surface-2")}><td className="min-w-40 max-w-md px-5 py-2.5"><button type="button" aria-expanded={on} onClick={() => setOpen(on ? "" : p.key)} title={p.key} className="flex w-full items-center gap-2 text-left font-medium text-slate-900 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500"><Icon name="chevronRight" size={14} className={cx("shrink-0 text-slate-500 transition-transform", on && "rotate-90")} /><span className="min-w-0"><span className="block break-all sm:truncate">{path(p.key)}</span>{p.top && <span className="block text-xs font-normal text-slate-600 md:hidden">{p.top}</span>}</span></button></td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">{num(p.clicks)}</td><td className="px-3 py-2.5 text-right tabular-nums">{num(p.impressions)}</td><td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{pct(val(p, "ctr"))}</td><td className="px-3 py-2.5 text-right"><Position value={p.position} /></td><td className="hidden min-w-40 px-5 py-2.5 md:table-cell">{p.top || <span className="text-slate-500">Private</span>}</td></tr>
              {on && <tr><td colSpan={6} className="border-t border-line p-0"><Searches id={id} page={p.key} days={d.days} name={name} /></td></tr>}
            </Fragment>); })}</tbody></table></div> : <p className="px-6 py-12 text-center text-sm text-slate-600">{d.pages.length ? "No page matches." : "Google did not show any page in these days."}</p>}
        {list.length > most && <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-sm text-slate-600"><span>{most} of {num(list.length)}</span><button type="button" onClick={() => setMost(most + STEP)} className={buttonClass("secondary", "sm")}>Show {Math.min(STEP, list.length - most)} more</button></div>}
      </Card>
      <Card padded={false} title="Pages competing for the same search" description="Two or more pages each took a tenth of the views or more. Google cannot decide, so both rank lower." actions={d.rivals.length > 0 && <CsvButton what="competing pages" name={`${name} competing pages`} rows={() => [["Search", "Page", "Share of views %", "Views", "Clicks", "Position"], ...d.rivals.flatMap((r) => r.pages.map((p) => [r.query, p.page, Math.round(p.share * 100), p.impressions, p.clicks, p.position]))]} />}>
        {d.rivals.length ? <>
          <div className="grid gap-3 border-b border-line px-5 py-4 text-sm text-slate-700 md:grid-cols-3">{["Pick the page that should rank, and link to it from the others with the search as the link text.", "If two pages say the same, join them and redirect the weaker one.", "If both are needed, give each its own subject in the title and headings."].map((x) => <p key={x} className="flex gap-2 leading-6"><Icon name="check" size={16} className="mt-1 shrink-0 text-emerald-600" />{x}</p>)}</div>
          <ul className="divide-y divide-line">{d.rivals.slice(0, rivals).map((r) => <RivalRow key={r.query} r={r} />)}</ul>
          {d.rivals.length > rivals && <div className="border-t border-line px-5 py-3"><button type="button" onClick={() => setRivals(rivals + 20)} className={buttonClass("secondary", "sm")}>Show {Math.min(20, d.rivals.length - rivals)} more of {d.rivals.length}</button></div>}
        </> : <p className="px-6 py-10 text-center text-sm text-slate-600">No two pages compete. Each search has its own page.</p>}
      </Card>
      {d.cut && <Cut />}
    </div>
  );
}
