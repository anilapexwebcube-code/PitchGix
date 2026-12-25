"use client";
// The keywords of one website: position, what changed, and the page Google shows. A row opens the history.
import { useMemo, useState } from "react";
import { addKeywordsAction, moreAction, removeKeyword, targetAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon } from "@/components/icons";
import { InlineAction } from "@/components/forms";
import { Dialog } from "@/components/gmb/reviews/shared";
import { toast } from "@/components/toast";
import { Badge, Card, Field, Input, Table, Td, Th, buttonClass, cx } from "@/components/ui";
import { MOST_KEYWORDS, samePage, type Move } from "@/lib/gmb/rank/rules";
import type { KeywordRow } from "@/lib/gmb/rank/store";
import { HistoryPanel } from "./history";
import { MoveMark, Position, RankLine, Search, dayName, num, path, words } from "./parts";
import { KeywordPicker, type Found } from "./picker";

const wrong = (r: KeywordRow) => !!r.target && !!r.page && !samePage(r.target, r.page);
const SHOW = [["all", "All"], ["up", "Up in 7 days"], ["down", "Down in 7 days"], ["look", "Needs a look"]] as const;
const kept: Record<(typeof SHOW)[number][0], (r: KeywordRow) => boolean> = { all: () => true, up: (r) => (r.d7?.by ?? 0) > 0, down: (r) => (r.d7?.by ?? 0) < 0, look: (r) => !r.reading && (wrong(r) || r.split > 1 || r.position == null) };
type Key = "keyword" | "position" | "d1" | "d3" | "d7" | "d30" | "impressions" | "clicks";
const HEADS: [Key, string, string][] = [["keyword", "Keyword", ""], ["position", "Position", ""], ["d1", "1 day", ""], ["d3", "3 days", ""], ["d7", "7 days", ""], ["d30", "30 days", ""]];
const NUMBERS: [Key, string][] = [["impressions", "Views"], ["clicks", "Clicks"]];
const ctr = (r: KeywordRow) => (r.impressions ? r.clicks / r.impressions : 0);
/** null always goes last */
const valueOf = (r: KeywordRow, k: Key): number | null => (k === "position" ? r.position : k === "keyword" ? 0 : k === "impressions" || k === "clicks" ? r[k] : (r[k] as Move)?.by ?? null);

function PageCell({ r }: { r: KeywordRow }) {
  if (!r.page) return <span className="text-slate-500">–</span>;
  return (
    <div className="min-w-0">
      <a href={r.page} target="_blank" rel="noreferrer" title={r.page} className="block truncate text-slate-700 hover:text-brand-700">{path(r.page)}</a>
      {(r.target || r.split > 1) && <span className="mt-1 flex flex-wrap gap-1">{r.target && (wrong(r) ? <Badge tone="amber" title={`Your target page is ${path(r.target)}`}>Not the target page</Badge> : <Badge tone="green">Target page</Badge>)}{r.split > 1 && <Badge tone="amber" title="In the last 7 days your pages shared this keyword">{r.split} pages share it</Badge>}</span>}
    </div>
  );
}

export function Keywords({ id, site, rows, latest }: { id: string; site: string; rows: KeywordRow[]; latest: string | null }) {
  const [q, setQ] = useState(""), [show, setShow] = useState<(typeof SHOW)[number][0]>("all"), [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "impressions", dir: -1 });
  const [open, setOpen] = useState<KeywordRow | null>(null), [target, setTarget] = useState<KeywordRow | null>(null), [adding, setAdding] = useState(false);
  const list = useMemo(() => rows.filter((r) => kept[show](r) && r.keyword.includes(q.trim().toLowerCase())).sort((a, b) => {
    if (sort.key === "keyword") return sort.dir * a.keyword.localeCompare(b.keyword);
    const x = valueOf(a, sort.key), y = valueOf(b, sort.key);
    return x == null || y == null ? Number(x == null) - Number(y == null) || a.keyword.localeCompare(b.keyword) : sort.dir * (x - y) || a.keyword.localeCompare(b.keyword);
  }), [rows, q, show, sort]);
  const by = (key: Key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "keyword" || key === "position" ? 1 : -1 }));
  const head = (key: Key, label: string) => {
    const on = sort.key === key;
    return <th key={key} scope="col" aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className="pgx-th whitespace-nowrap border-b border-[var(--pgx-card-border)] bg-[var(--pgx-thead)] text-xs font-semibold uppercase text-[var(--pgx-thead-fg)]">
      <button type="button" onClick={() => by(key)} title={`Sort by ${label.toLowerCase()}`} className={cx("flex items-center gap-1 px-2.5 py-2.5 uppercase hover:text-slate-900 hover:underline", on && "text-brand-700")}>{label}{on && <Icon name={sort.dir === 1 ? "sortUp" : "sortDown"} size={12} strokeWidth={2.4} />}</button></th>;
  };
  const actions = (r: KeywordRow) => (
    <span className="flex items-center justify-end gap-1.5">
      <button type="button" onClick={() => setTarget(r)} title={r.target ? `Target page: ${path(r.target)}` : "Set the page that should rank"} aria-label={`Target page of ${r.keyword}`} className={cx(buttonClass("secondary", "sm"), r.target && "text-brand-700")}><Icon name="target" size={14} /></button>
      <InlineAction action={removeKeyword} fields={{ id, keyword: r.id }} label={<><Icon name="x" size={14} /><span className="sr-only">Remove {r.keyword}</span></>} pendingText="…" confirm={{ title: `Remove “${r.keyword}”?`, message: "Its saved history goes too. Its old alerts stay in the list.", confirmLabel: "Remove keyword", tone: "danger" }} />
    </span>
  );
  const name = (r: KeywordRow) => <button type="button" onClick={() => setOpen(r)} className="break-words text-left font-semibold text-slate-900 hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500" title="Open the history">{r.keyword}</button>;
  return (
    <section aria-label="Keywords" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Show" className="pgx-seg">{SHOW.map(([k, label]) => <button key={k} type="button" aria-pressed={k === show} onClick={() => setShow(k)}>{label}{k !== "all" && <span className="tabular-nums opacity-70">{rows.filter(kept[k]).length}</span>}</button>)}</div>
        <Search value={q} onChange={setQ} label="Find a keyword" className="min-w-48 flex-1 sm:max-w-64" />
        <button type="button" onClick={() => setAdding(true)} className={cx(buttonClass("primary"), "sm:ml-auto")}><Icon name="plus" size={16} /> Add keywords</button>
      </div>
      <Card padded={false}>
        {!list.length ? <p className="px-6 py-12 text-center text-sm text-slate-600">{rows.length ? "No keyword matches. Change the search or the filter." : "No keywords yet. Add the searches that bring you customers."}</p> : <>
          <div className="hidden lg:block"><Table>
            <thead><tr>{HEADS.map(([k, label]) => head(k, label))}<Th className="!px-2.5">28 days</Th><Th className="!px-2.5">Page</Th>{NUMBERS.map(([k, label]) => head(k, label))}<Th className="!px-2.5"><span className="sr-only">Actions</span></Th></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.id}>
                <Td className="min-w-44 !px-2.5">{name(r)}</Td>
                {r.reading ? <Td colSpan={9} className="!px-2.5"><span className="flex items-center gap-2 text-sm text-slate-600"><Icon name="refresh" size={14} className="animate-spin" />Reading its history from Google</span></Td> : <>
                  <Td className="whitespace-nowrap !px-2.5"><Position value={r.position} />{r.day && latest && r.day !== latest && <span className="block text-xs text-slate-500">on {dayName(r.day, false)}</span>}</Td>
                  {([[r.d1, 1], [r.d3, 3], [r.d7, 7], [r.d30, 30]] as const).map(([m, n]) => <Td key={n} className="!px-2.5"><MoveMark move={m} days={n} /></Td>)}
                  <Td className="!px-2.5"><RankLine values={r.trend} label={r.keyword} width={92} /></Td>
                  <Td className="max-w-44 !px-2.5"><PageCell r={r} /></Td>
                  <Td className="!px-2.5 tabular-nums">{num(r.impressions)}</Td><Td className="!px-2.5 tabular-nums">{num(r.clicks)}<span className="block text-xs text-slate-500" title="Clicks for every 100 views">{(ctr(r) * 100).toFixed(1)}%</span></Td>
                </>}
                <Td className="!px-2.5">{actions(r)}</Td>
              </tr>
            ))}</tbody>
          </Table></div>
          <ul className="divide-y divide-line lg:hidden">{list.map((r) => (
            <li key={r.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">{name(r)}{actions(r)}</div>
              {r.reading ? <p className="flex items-center gap-2 text-sm text-slate-600"><Icon name="refresh" size={14} className="animate-spin" />Reading its history from Google</p> : <>
                <div className="flex items-center justify-between gap-3"><Position value={r.position} big /><RankLine values={r.trend} label={r.keyword} width={150} height={34} /></div>
                <dl className="grid grid-cols-4 gap-2 text-center">{([[r.d1, 1], [r.d3, 3], [r.d7, 7], [r.d30, 30]] as const).map(([m, n]) => <div key={n} className="rounded-lg border border-line bg-surface-2 py-1.5"><dt className="text-xs text-slate-600">{words(n, "day")}</dt><dd><MoveMark move={m} days={n} /></dd></div>)}</dl>
                <PageCell r={r} />
                <p className="text-xs tabular-nums text-slate-600">{words(r.impressions, "view")}, {words(r.clicks, "click")} in 28 days</p>
              </>}
            </li>
          ))}</ul>
        </>}
      </Card>
      <p className="text-xs leading-5 text-slate-600">Positions are Google&apos;s own averages for each day. A change shows only when Google reported both days; a dotted line under it means fewer than 10 views, so it can be chance. Views and clicks are for 28 days.</p>
      {open && <HistoryPanel id={open.id} keyword={open.keyword} onClose={() => setOpen(null)} />}
      {target && <TargetDialog id={id} site={site} row={target} onClose={() => setTarget(null)} />}
      {adding && <AddDialog id={id} have={rows.map((r) => r.keyword)} onClose={() => setAdding(false)} />}
    </section>
  );
}

function TargetDialog({ id, site, row, onClose }: { id: string; site: string; row: KeywordRow; onClose: () => void }) {
  const [url, setUrl] = useState(row.target), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const save = async (to: string) => {
    setBusy(true); setError("");
    const r = await targetAction(id, row.id, to).catch(() => null);
    setBusy(false);
    if (r?.ok) { toast.success(r.message ?? "Saved."); onClose(); } else setError(r?.error ?? "We couldn't reach the server. Try again.");
  };
  return (
    <Dialog title="Target page" description={`The page that should rank for “${row.keyword}”. You get an alert when Google shows another one.`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(url); }} className="space-y-4">
        <Field label="Page address" hint={`On ${site}`}><Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder={`https://${site.split("/")[0]}/page`} inputMode="url" /></Field>
        {row.page && !samePage(row.page, url || "-") && <button type="button" onClick={() => setUrl(row.page)} className="flex w-full items-center gap-2 rounded-xl border border-[var(--pgx-card-border)] px-3 py-2.5 text-left text-sm hover:bg-slate-50"><Icon name="search" size={15} className="shrink-0 text-slate-500" /><span className="min-w-0"><span className="block text-xs text-slate-600">Google shows this page now. Use it?</span><span className="block truncate font-medium text-slate-900">{path(row.page)}</span></span></button>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">{row.target && <button type="button" disabled={busy} onClick={() => save("")} className={cx(buttonClass("ghost"), "mr-auto")}>Remove target</button>}<button type="button" onClick={onClose} className={buttonClass("secondary")}>Cancel</button><button disabled={busy || !url.trim()} className={buttonClass()}>{busy ? "Saving…" : "Save target page"}</button></div>
      </form>
    </Dialog>
  );
}

function AddDialog({ id, have, onClose }: { id: string; have: string[]; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>([]), [busy, setBusy] = useState(false), [found, setFound] = useState<Found>({ state: "idle" });
  const [asked, setAsked] = useState(false), room = MOST_KEYWORDS - have.length;
  const read = () => {
    setAsked(true); setFound({ state: "loading" });
    moreAction(id).then((r) => setFound(r.ok ? { state: "ready", list: r.list } : { state: "error", error: r.error }), () => setFound({ state: "error", error: "We couldn't reach the server. Try again." }));
  };
  const save = async () => {
    setBusy(true);
    const r = await addKeywordsAction(id, picked).catch(() => null);
    setBusy(false);
    if (r?.ok) { toast.success(r.message ?? "Added."); onClose(); } else toast.error(r?.error ?? "We couldn't reach the server. Try again.");
  };
  return (
    <Dialog wide title="Add keywords" description={`${words(room, "more keyword")} ${room === 1 ? "fits" : "fit"} on this website.`} onClose={onClose}>
      {/* the list is read when the dialog is on screen */}
      <div ref={(el) => { if (el && !asked) read(); }}><KeywordPicker found={found} picked={picked} onChange={setPicked} most={room} have={have} onRetry={read} /></div>
      <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4"><button type="button" onClick={onClose} className={buttonClass("secondary")}>Cancel</button><button type="button" disabled={!picked.length || busy} onClick={save} className={buttonClass()}>{busy ? "Adding…" : picked.length ? `Add ${words(picked.length, "keyword")}` : "Add keywords"}</button></div>
    </Dialog>
  );
}
