"use client";
// Every business side by side, with the filters above. Sorting and filtering happen here: all rows are already loaded.
import { Fragment, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { PersonCard } from "@/components/person-card";
import { EmptyState, Td, buttonClass, cx } from "@/components/ui";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { RankValue } from "@/components/gmb/business-parts";
import { matches, specText } from "@/lib/gmb/birdeye/filters";
import { STATUS, type BirdRow, type SavedFilter } from "@/lib/gmb/birdeye/types";
import { FilterBar, useFilter } from "./filters";
import { Change, StatusPill, day, num } from "./parts";

type Key = "name" | "views" | "calls" | "website" | "directions" | "rating" | "map" | "audit" | "todo";
const none = Number.NEGATIVE_INFINITY;
/** The value a column sorts by. Businesses without one always come last. */
const valueOf = (b: BirdRow, k: Exclude<Key, "name">): number => {
  switch (k) {
    case "rating": return b.reviews === 0 ? none : b.rating ?? none;
    case "map": return b.map ? b.map.avg ?? 21 : none;
    case "audit": return b.audit?.score ?? none;
    case "todo": return b.checked ? b.todo.reduce((a, x) => a + (x.level === "bad" ? 100 : 1), 0) : none;
    default: return b.now?.[k] ?? none;
  }
};
/** The way round that is useful first: most views, but the best (lowest) map rank. */
const firstDir = (k: Key): 1 | -1 => (k === "name" || k === "map" ? 1 : -1);

export function BirdTable({ rows, saved, days, google, owners, canScan, canAudit }: {
  rows: BirdRow[]; saved: SavedFilter[]; days: number;
  /** one of the businesses has a connected Google profile: only then are Google's columns of use */
  google: boolean;
  /** names by user id, for an admin */
  owners: Record<string, string> | null; canScan: boolean; canAudit: boolean;
}) {
  const router = useRouter();
  const [current, pick] = useFilter();
  const [sort, setSort] = useState<{ k: Key; dir: 1 | -1 }>(google ? { k: "views", dir: -1 } : { k: "todo", dir: -1 });
  const [open, setOpen] = useState("");

  const shown = (current ? rows.filter((r) => matches(r, current.spec)) : [...rows]).sort((a, b) => {
    if (sort.k === "name") return a.name.localeCompare(b.name) * sort.dir;
    const x = valueOf(a, sort.k), y = valueOf(b, sort.k);
    if (x === y) return a.name.localeCompare(b.name);
    return x === none ? 1 : y === none ? -1 : (x - y) * sort.dir;
  });
  const allViews = rows.reduce((a, r) => a + (r.now?.views ?? 0), 0);

  const head = (k: Key, label: string, className?: string) => (
    <th key={k} scope="col" aria-sort={sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
      className={cx("whitespace-nowrap border-b border-[var(--pgx-card-border)] bg-[var(--pgx-thead)] text-xs font-semibold uppercase text-[var(--pgx-thead-fg)]", className)}>
      <button type="button" onClick={() => setSort((s) => (s.k === k ? { k, dir: s.dir === 1 ? -1 : 1 } : { k, dir: firstDir(k) }))}
        className={cx("group/sort inline-flex w-full items-center gap-1 px-3 py-2.5 uppercase hover:text-slate-900", className?.includes("text-right") && "flex-row-reverse", sort.k === k && "text-brand-700")}>
        {label}<Icon name={sort.k === k ? (sort.dir === 1 ? "sortUp" : "sortDown") : "sortBoth"} size={12} strokeWidth={2.4} className={cx("shrink-0", sort.k !== k && "opacity-0 group-hover/sort:opacity-60 group-focus-visible/sort:opacity-60")} />
      </button>
    </th>
  );
  const dash = <span className="text-slate-400" aria-label="No number">–</span>;
  const count = (n: number | undefined, before: number | undefined, className: string): ReactNode => (
    <Td className={cx("px-3 text-right align-top tabular-nums", className)}>{n == null ? dash : <span title={before == null ? undefined : `${num(before)} in the ${days} days before`}>{num(n)}</span>}</Td>
  );
  /** The whole row opens the business, but a link or button inside it does its own thing. */
  const go = (e: MouseEvent, id: string) => { if (!(e.target as HTMLElement).closest("a, button") && !window.getSelection()?.toString()) router.push(`/gmb/businesses/${id}`); };
  const cols = google ? 9 : 5;

  return (
    <div className="space-y-4">
      <FilterBar rows={rows} saved={saved} google={google} current={current} pick={pick} />
      <section aria-label="Your businesses" className="overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Your businesses</h2>
            <p className="text-sm text-slate-500" aria-live="polite">
              {current ? <>Showing {shown.length} of {rows.length}: {specText(current.spec)}. <button type="button" onClick={() => pick(null)} className="font-medium text-brand-700 hover:underline">Show all</button></>
                : google ? `Last ${days} days on Google, against the ${days} days before.` : "Click a business to open it."}
            </p>
          </div>
          <Link href="/gmb/businesses" className={buttonClass("secondary", "sm")}>Add or edit businesses</Link>
        </div>
        {shown.length ? (
          <div className="relative overflow-x-auto border-t border-line">
            <table className="w-full text-left text-sm">
              <thead><tr>
                {head("name", "Business", "pl-1 sm:pl-2")}
                {google && <>{head("views", "Views", "text-right")}{head("calls", "Calls", "text-right hidden md:table-cell")}{head("website", "Website", "text-right hidden md:table-cell")}{head("directions", "Directions", "text-right hidden lg:table-cell")}</>}
                {head("rating", "Rating", "text-right hidden sm:table-cell")}
                {head("map", "Map rank", "hidden pl-3 lg:table-cell")}
                {head("audit", "Audit", "text-right hidden lg:table-cell")}
                {head("todo", "To do", "text-right pr-2 hidden sm:table-cell")}
              </tr></thead>
              <tbody>
                {shown.map((b) => {
                  const share = b.now && allViews ? Math.round((b.now.views / allViews) * 100) : null;
                  const bad = b.todo.filter((x) => x.level === "bad").length;
                  const todo = !b.checked ? <span className="text-xs text-slate-500">Not checked</span>
                    : !b.todo.length ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><Icon name="check" size={14} />All good</span>
                    : <button type="button" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? "" : b.id)}
                        className={cx("pgx-label inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand-500", bad ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800")}>
                        <Icon name="alert" size={13} />{b.todo.length} {b.todo.length === 1 ? "item" : "items"}<Icon name="chevronRight" size={12} className={cx("transition-transform", open === b.id ? "-rotate-90" : "rotate-90")} />
                      </button>;
                  return (
                    <Fragment key={b.id}>
                      <tr onClick={(e) => go(e, b.id)} className="cursor-pointer transition-colors hover:bg-surface-2">
                        <Td className="min-w-44 px-4 align-top sm:px-5">
                          <div className="flex items-start gap-3">
                            <span className="hidden sm:block"><BizPhoto name={b.name} photo={b.photo || undefined} size={36} /></span>
                            <div className="min-w-0">
                              <Link href={`/gmb/businesses/${b.id}`} className="font-semibold text-slate-900 hover:text-brand-700">{b.name}</Link>
                              <p className="line-clamp-1 text-xs text-slate-500">{owners ? <>{b.sub && `${b.sub} · `}Added by {b.owner && owners[b.owner] ? <PersonCard kind="user" id={b.owner} name={owners[b.owner]} /> : "a removed user"}</> : b.sub || "Business"}</p>
                              {share != null && (
                                <p className="mt-1.5 flex items-center gap-2 whitespace-nowrap text-xs tabular-nums text-slate-500">
                                  <span className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-[var(--pgx-track)]" aria-hidden><span className="block h-full rounded-full bg-[var(--pgx-chart)]" style={{ width: `${share}%` }} /></span>{share}% of views
                                </p>
                              )}
                              {b.google && <p className="mt-1.5"><StatusPill google={b.google} /></p>}
                              {/* what the narrow screen has no column for */}
                              <p className="mt-1 text-xs tabular-nums text-slate-600 lg:hidden">{[b.map && `Map rank ${b.map.avg == null || b.map.avg > 20.5 ? "20+" : b.map.avg}`, b.audit && `Audit ${b.audit.score}`].filter(Boolean).join(" · ")}</p>
                              {b.rating != null && <p className="text-xs tabular-nums text-slate-600 sm:hidden">{b.rating.toFixed(1)} stars{b.unreplied ? ` · ${b.unreplied} without a reply` : ""}</p>}
                              <p className="mt-2 sm:hidden">{todo}</p>
                            </div>
                          </div>
                        </Td>
                        {google && <>
                          <Td className="px-3 text-right align-top">{b.now ? <><span className="block font-semibold tabular-nums text-slate-900">{num(b.now.views)}</span><Change now={b.now.views} before={b.before?.views} /></> : <span className="text-xs text-slate-500">{b.google ? "Not read yet" : "Not connected"}</span>}</Td>
                          {count(b.now?.calls, b.before?.calls, "hidden md:table-cell")}{count(b.now?.website, b.before?.website, "hidden md:table-cell")}{count(b.now?.directions, b.before?.directions, "hidden lg:table-cell")}
                        </>}
                        <Td className="hidden whitespace-nowrap px-3 text-right align-top sm:table-cell">
                          {b.reviews === 0 ? <span className="text-xs text-slate-500">No reviews</span> : b.rating == null ? dash : <>
                            <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-slate-900"><Icon name="star" size={13} className="text-amber-500" />{b.rating.toFixed(1)}</span>
                            <span className="block text-xs tabular-nums text-slate-500">{b.reviews != null && `${num(b.reviews)} ${b.reviews === 1 ? "review" : "reviews"}`}</span>
                            {!!b.unreplied && <span className="block text-xs font-medium tabular-nums text-amber-800 dark:text-amber-300">{b.unreplied} without a reply</span>}
                          </>}
                        </Td>
                        <Td className="hidden pl-6 pr-3 align-top lg:table-cell">
                          {b.map ? <>
                            <Link href={`/gmb/grid-scan/${b.map.scanId}`} title="Open the scan" className="inline-flex items-center gap-2 whitespace-nowrap hover:underline"><RankValue avg={b.map.avg ?? 21} /><span className="text-xs text-slate-500">{day(b.map.at)}</span></Link>
                            {b.map.keyword && <span className="mt-1 block"><span title={b.map.keyword} className="pgx-label inline-block max-w-40 truncate rounded-full bg-slate-100 px-2 py-0.5 align-bottom text-xs font-medium text-slate-700">{b.map.keyword}</span>{b.map.more > 0 && <span className="ml-1 text-xs text-slate-500">+{b.map.more}</span>}</span>}
                          </> : canScan ? <Link href="/gmb/grid-scan/new" className="whitespace-nowrap text-xs font-medium text-brand-700 underline underline-offset-2">Run a scan</Link> : dash}
                        </Td>
                        <Td className="hidden whitespace-nowrap px-3 text-right align-top lg:table-cell">
                          {b.audit ? <><span className="font-semibold tabular-nums text-slate-900">{b.audit.score}<span className="text-xs font-normal text-slate-500">/100</span></span><span className="block text-xs text-slate-500">{day(b.audit.at)}</span></>
                            : canAudit ? <Link href={`/gmb/audit/${b.id}`} className="text-xs font-medium text-brand-700 underline underline-offset-2">Audit it</Link> : dash}
                        </Td>
                        <Td className="hidden whitespace-nowrap px-3 text-right align-top sm:table-cell sm:px-5">
                          {todo}
                        </Td>
                      </tr>
                      {open === b.id && (
                        <tr><td colSpan={cols} className="border-b border-line bg-surface-2 px-4 py-3 sm:px-5">
                          <ul className="flex flex-wrap gap-2">
                            {b.todo.map((x) => (
                              <li key={x.text} className="min-w-0"><Link href={x.href} className="inline-flex max-w-full items-center gap-2 rounded-lg border border-[var(--pgx-card-border)] bg-surface px-3 py-2 text-sm text-slate-800 hover:text-brand-700">
                                <span className={cx("size-2 shrink-0 rounded-full", x.level === "bad" ? "bg-red-500" : "bg-amber-500")} aria-hidden /><span className="sr-only">{x.level === "bad" ? "Urgent: " : ""}</span><span className="min-w-0">{x.text}</span><Icon name="arrowRight" size={14} className="shrink-0" />
                              </Link></li>
                            ))}
                          </ul>
                          {b.google?.status && b.google.status !== "ok" && <p className="mt-2 text-xs text-slate-600">{STATUS[b.google.status].tip}</p>}
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="border-t border-line"><EmptyState title={current ? "No business matches this filter" : "No business here"} description={current ? "That can be good news. Show all businesses, or change the filter." : "Pick another workspace or user above."} action={current ? <button type="button" onClick={() => pick(null)} className={buttonClass("secondary")}>Show all businesses</button> : undefined} /></div>}
      </section>
    </div>
  );
}
