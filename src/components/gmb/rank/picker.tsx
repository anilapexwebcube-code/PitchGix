"use client";
// Picking keywords: tick what Google already shows the website for, or type your own (one per line). Used by the
// set-up and by "Add keywords".
import { useMemo, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons";
import { Notice, Skeleton, Textarea, buttonClass, cx } from "@/components/ui";
import { cleanKeywords, shown } from "@/lib/gmb/rank/rules";
import type { Suggestion } from "@/lib/gmb/rank/search-console";
import { Search, num, words } from "./parts";

export type Found = { state: "idle" | "loading" } | { state: "error"; error: string } | { state: "ready"; list: Suggestion[] };

export function KeywordPicker({ found, picked, onChange, most, have = [], onRetry }: {
  found: Found; picked: string[]; onChange: (next: string[]) => void; most: number; /** already followed */ have?: string[]; onRetry: () => void;
}) {
  const [typed, setTyped] = useState(""), [q, setQ] = useState(""), [all, setAll] = useState(false);
  const old = useMemo(() => new Set(have), [have]), on = new Set(picked), full = picked.length >= most;
  const list = found.state === "ready" ? found.list.filter((s) => !old.has(s.query)) : [];
  const match = list.filter((s) => s.query.includes(q.trim().toLowerCase())), show = all || q ? match : match.slice(0, 10);
  const flip = (k: string) => onChange(on.has(k) ? picked.filter((x) => x !== k) : full ? picked : [...picked, k]);
  const ready = cleanKeywords(typed.split(/[\n,]/)).filter((k) => !on.has(k) && !old.has(k));
  const addTyped = () => { if (!ready.length) return; onChange([...picked, ...ready].slice(0, most)); setTyped(""); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addTyped(); } };
  return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-label="Your top searches" className="flex min-w-0 flex-col rounded-xl border border-[var(--pgx-card-border)]">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div><h3 className="text-sm font-semibold text-slate-900">Your top searches</h3><p className="text-xs text-slate-600">What Google showed you for in the last 90 days</p></div>
            {list.length > 10 && <Search value={q} onChange={setQ} label="Find a search" className="w-44" />}
          </header>
          {found.state === "loading" && <div className="space-y-2.5 p-4" role="status" aria-label="Reading Search Console">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-7 w-full" />)}</div>}
          {found.state === "idle" && <p className="grid flex-1 place-items-center px-4 py-10 text-center text-sm text-slate-600">Pick a website first.</p>}
          {found.state === "error" && <div className="space-y-3 p-4"><Notice tone="red">{found.error}</Notice><button type="button" onClick={onRetry} className={buttonClass("secondary", "sm")}><Icon name="refresh" size={14} /> Try again</button></div>}
          {found.state === "ready" && !match.length && <p className="grid flex-1 place-items-center px-4 py-10 text-center text-sm text-slate-600">{q ? "No search matches." : have.length && found.list.length ? "You already follow all of these. Type more at the side." : "Google has no searches for this country and device yet. Type the keywords you care about."}</p>}
          {show.length > 0 && <>
            <div className="grid grid-cols-[1fr_4.5rem_5rem] gap-2 px-4 pb-1 pt-3 text-xs font-medium text-slate-600"><span className="pl-7">Search</span><span className="text-right">Position</span><span className="text-right">Views</span></div>
            <ul className={cx("px-2 pb-2", all && "max-h-80 overflow-y-auto")}>{show.map((s) => (
              <li key={s.query}>
                <label className={cx("grid cursor-pointer grid-cols-[1fr_4.5rem_5rem] items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-100", on.has(s.query) && "bg-brand-50", full && !on.has(s.query) && "cursor-not-allowed opacity-60")}>
                  <span className="flex min-w-0 items-center gap-2.5"><input type="checkbox" checked={on.has(s.query)} disabled={full && !on.has(s.query)} onChange={() => flip(s.query)} /><span className="min-w-0 break-words text-slate-900">{s.query}</span></span>
                  <span className="text-right font-semibold tabular-nums text-slate-900">{shown(s.position)}</span><span className="text-right tabular-nums text-slate-600">{num(s.impressions)}</span>
                </label>
              </li>
            ))}</ul>
            {!all && !q && match.length > 10 && <button type="button" onClick={() => setAll(true)} className="border-t border-line px-4 py-2.5 text-left text-sm font-semibold text-brand-700 hover:bg-slate-50">Show {match.length - 10} more</button>}
          </>}
        </section>
        <section aria-label="Picked keywords" className="flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--pgx-card-border)] p-4">
          <div><h3 className="text-sm font-semibold text-slate-900">Type your own</h3><p className="text-xs text-slate-600">One per line. Paste a whole list if you have one.</p></div>
          <Textarea value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={onKey} onBlur={addTyped} rows={4} aria-label="Keywords, one per line" placeholder={"plumber in pune\nemergency plumber near me"} className="min-h-24 resize-y" />
          <button type="button" onClick={addTyped} disabled={!ready.length || full} className={cx(buttonClass("secondary"), "w-full")}><Icon name="plus" size={15} /> {ready.length ? `Add ${words(ready.length, "keyword")}` : "Add"}</button>
          <div aria-live="polite" className="min-h-0 flex-1 border-t border-line pt-3">
            <p className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700"><span><b className="tabular-nums text-slate-900">{picked.length}</b> of {most} picked</span>{picked.length > 1 && <button type="button" onClick={() => onChange([])} className="text-xs font-semibold text-slate-600 hover:text-slate-900">Clear all</button>}</p>
            {picked.length > 0 && <ul className="flex max-h-60 flex-wrap gap-2 overflow-y-auto">{picked.map((k) => (
              <li key={k} className="flex max-w-full items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 py-1 pl-2.5 pr-1 text-sm text-slate-900"><span className="truncate">{k}</span>
                <button type="button" onClick={() => flip(k)} aria-label={`Remove ${k}`} className="grid size-6 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-brand-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500"><Icon name="x" size={13} /></button></li>
            ))}</ul>}
          </div>
        </section>
      </div>
  );
}
