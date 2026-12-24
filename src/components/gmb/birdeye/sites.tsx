"use client";
// The websites of the Search Console tab in one table, and the button that reads Google again.
import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icons";
import { Td, buttonClass, cx } from "@/components/ui";
import { GoogleErrorText } from "@/components/site-audit/google-error";
import type { SiteResult } from "@/lib/gmb/birdeye/search-console";
import { Change, PositionChange, Sparkline, num } from "./parts";

export const rate = (r: number) => `${(r * 100).toFixed(1)}%`;
type Key = "domain" | "clicks" | "impressions" | "rate" | "position";

export function SitesTable({ sites, owners }: { sites: SiteResult[]; owners: boolean }) {
  const [sort, setSort] = useState<{ k: Key; dir: 1 | -1 }>({ k: "clicks", dir: -1 });
  const value = (s: SiteResult, k: Exclude<Key, "domain">) => s.data?.now[k] ?? null;
  const shown = [...sites].sort((a, b) => {
    if (sort.k === "domain") return a.domain.localeCompare(b.domain) * sort.dir;
    const x = value(a, sort.k), y = value(b, sort.k);
    return x === y ? a.domain.localeCompare(b.domain) : x == null ? 1 : y == null ? -1 : (x - y) * sort.dir;
  });
  const th = "whitespace-nowrap border-b border-[var(--pgx-card-border)] bg-[var(--pgx-thead)] text-xs font-semibold uppercase text-[var(--pgx-thead-fg)]";
  const head = (k: Key, label: string, className = "") => (
    <th scope="col" aria-sort={sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className={cx(th, className)}>
      <button type="button" onClick={() => setSort((s) => (s.k === k ? { k, dir: s.dir === 1 ? -1 : 1 } : { k, dir: k === "domain" || k === "position" ? 1 : -1 }))}
        className={cx("inline-flex w-full items-center gap-1 px-3 py-2.5 uppercase hover:text-slate-900", className.includes("text-right") && "flex-row-reverse", sort.k === k && "text-brand-700")}>
        {label}<Icon name={sort.k === k ? (sort.dir === 1 ? "sortUp" : "sortDown") : "sortBoth"} size={12} strokeWidth={2.4} className={cx("shrink-0", sort.k !== k && "opacity-40")} />
      </button>
    </th>
  );
  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
      <table className="w-full text-left text-sm">
        <thead><tr>
          {head("domain", "Website", "pl-1 sm:pl-2")}{head("clicks", "Clicks", "text-right")}{head("impressions", "Impressions", "text-right hidden sm:table-cell")}{head("rate", "Click rate", "text-right hidden md:table-cell")}{head("position", "Position", "text-right hidden sm:table-cell")}
          <th scope="col" className={cx(th, "hidden px-3 py-2.5 lg:table-cell")}>Clicks by day</th><th scope="col" className={cx(th, "hidden px-3 py-2.5 lg:table-cell")}>Top search</th>
        </tr></thead>
        <tbody>
          {shown.map((s) => (
            <tr key={s.id} className="hover:bg-surface-2">
              <Td className="min-w-40 px-4 align-top sm:px-5">
                <Link href={`/gmb/site-audit/${s.id}?tab=search`} className="font-semibold text-slate-900 hover:text-brand-700">{s.domain}</Link>
                <p className="break-all text-xs text-slate-500">{s.property}{owners && ` · Added by ${s.ownerName ?? "a removed user"}`}</p>
                {s.data?.now.position != null && <p className="mt-1 text-xs tabular-nums text-slate-600 sm:hidden">{num(s.data.now.impressions)} impressions · position {s.data.now.position}</p>}
              </Td>
              {s.data ? <>
                <Td className="px-3 text-right align-top"><span className="block font-semibold tabular-nums text-slate-900">{num(s.data.now.clicks)}</span><Change now={s.data.now.clicks} before={s.data.before?.clicks} /></Td>
                <Td className="hidden px-3 text-right align-top sm:table-cell"><span className="block font-semibold tabular-nums text-slate-900">{num(s.data.now.impressions)}</span><Change now={s.data.now.impressions} before={s.data.before?.impressions} /></Td>
                <Td className="hidden px-3 text-right align-top tabular-nums md:table-cell">{rate(s.data.now.rate)}<span className="block text-xs text-slate-500">{s.data.before ? `was ${rate(s.data.before.rate)}` : ""}</span></Td>
                <Td className="hidden px-3 text-right align-top tabular-nums sm:table-cell">{s.data.now.position ?? "–"}<span className="block"><PositionChange now={s.data.now.position} before={s.data.before?.position} /></span></Td>
                <Td className="hidden w-40 px-3 align-top lg:table-cell"><Sparkline data={s.data.daily.map((d) => ({ day: d.day, value: d.clicks }))} label={`Clicks for ${s.domain}`} className="w-32" /></Td>
                <Td className="hidden max-w-56 px-3 align-top lg:table-cell">{s.top ? <><span className="block truncate text-slate-900" title={s.top.key}>{s.top.key}</span><span className="block text-xs tabular-nums text-slate-500">{num(s.top.clicks)} {s.top.clicks === 1 ? "click" : "clicks"}, position {s.top.position}</span></> : "–"}</Td>
              </> : <Td colSpan={6} className="px-3 align-top text-xs text-red-700 dark:text-red-300"><GoogleErrorText text={s.error} /> <Link href={`/gmb/site-audit/${s.id}?tab=settings`} className="font-medium underline">Site settings</Link></Td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Google's numbers are kept for an hour; this asks again now. */
export function RefreshSites() {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const [busy, start] = useTransition();
  return (
    <button type="button" disabled={busy} className={buttonClass("secondary", "sm")}
      onClick={() => { const q = new URLSearchParams(params); q.set("fresh", String(Date.now())); start(() => router.replace(`${path}?${q}`, { scroll: false })); }}>
      <Icon name="refresh" size={14} className={busy ? "animate-spin motion-reduce:animate-none" : ""} />{busy ? "Reading…" : "Read again"}
    </button>
  );
}
