"use client";
// The search field with Gmail's words (from:, has:attachment, ...) and a form that writes them.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { Pop } from "@/components/pop";
import { buttonClass, cx } from "@/components/ui";
import { writeSearch } from "@/lib/webmail/search";

export function MailSearch({ q, by, ready }: { q: string; by: string; ready: boolean }) {
  const router = useRouter();
  const [text, setText] = useState(q), [was, setWas] = useState(q);
  if (q !== was) { setWas(q); setText(q); }
  const go = (s: string) => router.push(s.trim() ? `/inbox?q=${encodeURIComponent(s.trim())}${by}` : `/inbox${by ? `?${by.slice(1)}` : ""}`);
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); go(text); }}
      className="flex h-11 w-full min-w-0 items-center gap-1 rounded-full border border-[var(--pgx-card-border)] bg-surface pl-1.5 pr-1.5 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100 lg:max-w-2xl">
      <button type="submit" aria-label="Search the inbox" className="grid size-8 place-items-center rounded-full text-slate-600 hover:bg-slate-200"><Icon name="search" size={17} /></button>
      <input id="mail-search" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.blur(); }} maxLength={300} aria-label="Search mail" placeholder="Search mail" enterKeyHint="search" className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-500 max-sm:text-base" />
      {text && <button type="button" aria-label="Clear the search" onClick={() => { setText(""); if (q) go(""); }} className="grid size-8 place-items-center rounded-full text-slate-600 hover:bg-slate-200"><Icon name="x" size={15} /></button>}
      <Pop label="Search options" menu={false} panel="w-[min(26rem,calc(100vw-1rem))] p-4" className="grid size-8 place-items-center rounded-full text-slate-600 hover:bg-slate-200" trigger={<Icon name="settings" size={16} />}>
        {(close) => <Options ready={ready} onSearch={(s) => { close(); setText(s); go(s); }} />}
      </Pop>
    </form>
  );
}

function Options({ ready, onSearch }: { ready: boolean; onSearch: (q: string) => void }) {
  const [f, setF] = useState({ from: "", to: "", subject: "", words: "", not: "", within: "", attachment: false });
  const field = "h-9 min-w-0 flex-1 rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-2.5 text-sm text-slate-900";
  const q = writeSearch(f);
  return (
    <form className="space-y-2.5" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (q) onSearch(q); }}>
      {([["from", "From"], ["to", "To"], ["subject", "Subject"], ["words", "Has the words"], ["not", "Without"]] as const).map(([k, label]) => (
        <label key={k} className="flex items-center gap-3 text-sm text-slate-600"><span className="w-28 shrink-0">{label}</span><input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={field} /></label>
      ))}
      <label className="flex items-center gap-3 text-sm text-slate-600"><span className="w-28 shrink-0">Date within</span>
        <select value={f.within} onChange={(e) => setF({ ...f, within: e.target.value })} className={field}>
          {[["", "Any time"], ["1d", "1 day"], ["3d", "3 days"], ["1w", "1 week"], ["2w", "2 weeks"], ["1m", "1 month"], ["6m", "6 months"], ["1y", "1 year"]].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select>
      </label>
      {ready && <label className="flex items-center gap-2.5 text-sm text-slate-700"><input type="checkbox" checked={f.attachment} onChange={(e) => setF({ ...f, attachment: e.target.checked })} className="size-4 accent-[var(--color-brand-600)]" />I sent a file</label>}
      <div className="flex justify-end"><button type="submit" disabled={!q} className={cx(buttonClass("primary"), "px-6")}>Search</button></div>
    </form>
  );
}
