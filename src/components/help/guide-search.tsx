"use client";
// The search box of the Help page. While something is typed, the guides that match replace the categories (`children`).
import { useId, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { searchGuides, type SearchItem } from "@/lib/help/search";
import { GuideCard } from "./parts";

export function GuideSearch({ items, hero, aside, chips, children }: {
  items: SearchItem[]; /** above the box */ hero: ReactNode; /** beside it, on a wide screen */ aside: ReactNode; /** below */ chips: ReactNode; children: ReactNode;
}) {
  const [q, setQ] = useState("");
  const id = useId();
  const asked = q.trim();
  const found = searchGuides(items, asked);
  return (
    <>
      <section className="relative isolate overflow-hidden rounded-3xl border border-[var(--pgx-card-border)] bg-gradient-to-b from-brand-50/70 to-surface px-6 py-10 shadow-[var(--pgx-card-shadow)] sm:px-10 sm:py-12">
        <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-12">
          <div>
            {hero}
            <form role="search" className="mt-7" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor={id} className="sr-only">Search the guides</label>
              <div className="flex h-12 items-center gap-3 rounded-xl border border-slate-300 bg-surface px-4 text-slate-500 shadow-[0_1px_2px_rgb(15_23_42/.05)] transition-[border-color,box-shadow] focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-100">
                <Icon name="search" size={18} />
                <input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="Search, for example import contacts or QR code"
                  className="min-w-0 flex-1 bg-transparent text-[0.9375rem] text-slate-900 outline-none placeholder:text-slate-500" />
              </div>
            </form>
          </div>
          {aside}
        </div>
        {chips}
      </section>
      <p role="status" className="sr-only">{asked && `${found.length} ${found.length === 1 ? "guide" : "guides"} found`}</p>
      {asked ? (
        <section aria-label="Search results" className="mt-12 min-h-64">
          <h2 className="text-xl font-bold tracking-tight text-slate-900">{found.length ? `${found.length} ${found.length === 1 ? "guide" : "guides"} for “${asked}”` : `No guide for “${asked}”`}</h2>
          {found.length
            ? <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{found.map((g) => <GuideCard key={g.slug} guide={g} category={g.category} />)}</div>
            : <p className="mt-2 text-sm text-slate-600">Try one or two simpler words, such as the name of the tool. <button type="button" onClick={() => setQ("")} className="font-semibold text-brand-700 hover:underline">Show all guides</button></p>}
        </section>
      ) : children}
    </>
  );
}
