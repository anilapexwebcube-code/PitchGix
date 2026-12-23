"use client";
// Every address the crawl found: search, filter chips, sort and pages of 25, all in the browser.
import { Fragment, useMemo, useState } from "react";
import { Input, cx } from "@/components/ui";
import type { PageRow } from "./report";
import { InlineIcon } from "@/components/icons";

type Chip = { key: string; label: string; test: (r: PageRow) => boolean };
const CHIPS: Chip[] = [
  { key: "errors", label: "Has errors", test: (r) => r.errors > 0 },
  { key: "broken", label: "Broken", test: (r) => r.broken },
  { key: "notIndexable", label: "Not indexable", test: (r) => r.read && !!r.indexable },
  { key: "notRead", label: "Not read (blocked, errors, redirects)", test: (r) => !r.read },
  { key: "noTitle", label: "Missing title", test: (r) => r.read && !r.title },
  { key: "longTitle", label: "Title over 65", test: (r) => r.titleLen > 65 },
  { key: "noMeta", label: "Missing meta", test: (r) => r.read && !r.meta },
  { key: "noH1", label: "Missing H1", test: (r) => r.read && r.h1Count === 0 },
  { key: "multiH1", label: "Multiple H1s", test: (r) => r.h1Count > 1 },
  { key: "thin", label: "Under 300 words", test: (r) => r.read && r.words < 300 },
  { key: "orphan", label: "No internal links in", test: (r) => r.read && r.inbound === 0 && r.depth !== 0 },
  { key: "slow", label: "Slower than 2 s", test: (r) => r.ms > 2000 },
  { key: "noAlt", label: "Images without alt", test: (r) => r.noAlt > 0 },
];
type SortKey = "depth" | "url" | "titleLen" | "words" | "inbound" | "ms" | "errors" | "status";
const COLS: { k: SortKey; label: string; className?: string }[] = [
  { k: "url", label: "Page" }, { k: "status", label: "Status" }, { k: "titleLen", label: "Title" }, { k: "words", label: "Words" },
  { k: "depth", label: "Depth" }, { k: "inbound", label: "Links in" }, { k: "ms", label: "Speed" }, { k: "errors", label: "Issues" },
];
const PER = 25;

export function PagesTable({ rows, csvHref }: { rows: PageRow[]; csvHref?: string }) {
  const [q, setQ] = useState("");
  const [on, setOn] = useState<string[]>([]);
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "depth", dir: 1 });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  const counts = useMemo(() => new Map(CHIPS.map((c) => [c.key, rows.filter(c.test).length])), [rows]);
  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const list = rows.filter((r) => (!qq || r.url.toLowerCase().includes(qq) || r.title.toLowerCase().includes(qq) || r.h1.toLowerCase().includes(qq)) && on.every((k) => CHIPS.find((c) => c.key === k)!.test(r)));
    const val = (r: PageRow): number | string => sort.k === "depth" ? (r.depth ?? 999) : sort.k === "url" ? r.url : sort.k === "status" ? r.status : r[sort.k];
    return list.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, q, on, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / PER));
  const at = Math.min(page, pages - 1);
  const slice = shown.slice(at * PER, at * PER + PER);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search URL, title or H1…" aria-label="Search pages" className="w-72 min-w-0" />
        <span className="text-sm text-slate-500">{shown.length.toLocaleString("en-IN")} of {rows.length.toLocaleString("en-IN")} addresses</span>
        {csvHref && <a href={csvHref} className="ml-auto inline-flex h-9 items-center rounded-xl border border-[var(--pgx-card-border)] bg-surface px-3 text-sm font-medium text-slate-700 hover:border-brand-300">Export CSV</a>}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filters">
        {CHIPS.filter((c) => counts.get(c.key)).map((c) => {
          const active = on.includes(c.key);
          return (
            <button key={c.key} type="button" aria-pressed={active} onClick={() => { setOn(active ? on.filter((x) => x !== c.key) : [...on, c.key]); setPage(0); }}
              className={cx("rounded-full border px-2.5 py-1 text-xs font-medium transition", active ? "border-brand-500 bg-brand-600 text-white" : "border-[var(--pgx-card-border)] bg-surface text-slate-700 hover:border-brand-300")}>
              {c.label} <span className={cx("ml-0.5 font-mono", active ? "text-white/80" : "text-slate-400")}>{counts.get(c.key)}</span>
            </button>
          );
        })}
        {on.length > 0 && <button type="button" onClick={() => setOn([])} className="px-2 text-xs font-medium text-brand-700 hover:underline">Clear {on.length} {on.length === 1 ? "filter" : "filters"}</button>}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-[var(--pgx-card-border)] text-left text-xs uppercase tracking-wide text-slate-500">
              {COLS.map((c) => (
                <th key={c.k} className="px-3 py-2.5 font-medium first:pl-5" aria-sort={sort.k === c.k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => setSort(sort.k === c.k ? { k: c.k, dir: sort.dir === 1 ? -1 : 1 } : { k: c.k, dir: c.k === "url" || c.k === "depth" ? 1 : -1 })} className="inline-flex items-center gap-1 uppercase hover:text-slate-800">
                    {c.label}{sort.k === c.k && <InlineIcon name={sort.dir === 1 ? "sortUp" : "sortDown"} />}
                  </button>
                </th>
              ))}
              <th className="px-3 py-2.5 font-medium">Indexable</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((r) => (
              <Fragment key={r.hash}>
                <tr onClick={() => setOpen(open === r.hash ? null : r.hash)} className="cursor-pointer border-b border-[var(--pgx-card-border)] align-top hover:bg-slate-50/70">
                  <td className="max-w-[340px] py-2.5 pl-5 pr-3">
                    <span className="block truncate font-medium text-slate-900">{(() => { try { const u = new URL(r.url); return u.pathname + u.search; } catch { return r.url; } })()}</span>
                    <span className="block truncate text-xs text-slate-500">{r.title || (r.redirectTo ? <><span className="sr-only">Goes to </span><InlineIcon name="arrowRight" className="mr-1" />{r.redirectTo}</> : "")}</span>
                  </td>
                  <td className={cx("px-3 py-2.5 font-mono tabular-nums", r.broken ? "text-red-600" : r.status === "200" ? "text-emerald-700" : "text-amber-700")}>{r.status}</td>
                  <td className="px-3 py-2.5">{r.read ? <LenBar n={r.titleLen} max={65} /> : "–"}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums">{r.read ? r.words : "–"}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums">{r.depth ?? "–"}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums">{r.inbound}</td>
                  <td className={cx("whitespace-nowrap px-3 py-2.5 font-mono tabular-nums", r.ms > 2000 ? "text-red-600" : "")}>{r.ms ? `${r.ms} ms` : "–"}</td>
                  <td className="px-3 py-2.5 text-xs">{r.errors ? <span className="font-semibold text-red-600">{r.errors} {r.errors === 1 ? "error" : "errors"}</span> : r.warnings ? <span className="text-amber-700">{r.warnings} {r.warnings === 1 ? "warning" : "warnings"}</span> : <span className="text-slate-400">None</span>}</td>
                  <td className="px-3 py-2.5 text-xs">{!r.read ? "–" : r.indexable ? <span className="text-amber-700">No · {r.indexable}</span> : <span className="text-emerald-700">Yes</span>}</td>
                </tr>
                {open === r.hash && (
                  <tr className="border-b border-[var(--pgx-card-border)] bg-slate-50/60">
                    <td colSpan={9} className="px-5 py-4">
                      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                        {[["Address", <a key="a" href={r.url} target="_blank" rel="noopener noreferrer" className="break-all text-brand-700 hover:underline">{r.url}</a>], ["Title", r.title ? `${r.title} (${r.titleLen} characters)` : "–"],
                          ["Meta description", r.meta ? `${r.meta} (${r.metaLen})` : "–"], ["H1", r.h1 ? `${r.h1}${r.h1Count > 1 ? ` (+${r.h1Count - 1} more)` : ""}` : "–"],
                          ["Headings", `H2 ${r.h2} · H3 ${r.h3}`], ["Canonical", r.canonical || "–"], ["In sitemap", r.inSitemap ? "Yes" : "No"], ["Images without alt", String(r.noAlt)]].map(([k, v]) => (
                          <div key={k as string} className="min-w-0"><dt className="text-xs text-slate-500">{k}</dt><dd className="break-words text-slate-800">{v}</dd></div>
                        ))}
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!slice.length && <tr><td colSpan={9} className="px-5 py-8 text-center text-sm text-slate-500">No pages match this view.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{shown.length ? `${at * PER + 1}–${Math.min(shown.length, at * PER + PER)} of ${shown.length}` : ""}</span>
        <span className="flex gap-2">
          <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)} className="rounded-lg border border-[var(--pgx-card-border)] px-3 py-1 disabled:opacity-40">Previous</button>
          <button type="button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} className="rounded-lg border border-[var(--pgx-card-border)] px-3 py-1 disabled:opacity-40">Next</button>
        </span>
      </div>
      <p className="text-xs text-slate-500">Indexable means we found no noindex, robots.txt rule or canonical pointing elsewhere; it does not confirm Google has indexed the page.</p>
    </div>
  );
}

function LenBar({ n, max }: { n: number; max: number }) {
  const over = n > max, none = n === 0;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-[var(--pgx-track)]"><span className={cx("block h-full rounded-full", none ? "" : over ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${Math.min(100, (n / max) * 100)}%` }} /></span>
      <span className={cx("font-mono text-xs tabular-nums", none ? "text-red-600" : over ? "text-amber-700" : "text-slate-600")}>{n}</span>
    </span>
  );
}
