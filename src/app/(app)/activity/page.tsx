// Admins only: what users bought, then what every user added and generated, newest first. How much each user has is on the Users page.
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { KINDS, listActivity } from "@/lib/activity";
import { getSettings } from "@/lib/settings";
import { ActivityDays, KIND_ICON } from "@/components/activity-log";
import { Icon } from "@/components/icons";
import { OwnerFilter } from "@/components/owner";
import { filterParams, readFilter } from "@/lib/purchases/filter";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, buttonClass } from "@/components/ui";

import { ScrollToPart } from "../credits/get-credits";
import { Purchases } from "./purchases";

export const metadata = { title: "Activity" };
const PAGE = 50;
type Params = Record<string, string | string[] | undefined>;
type Search = Promise<Params>;
/** The settings of the log in the address, kept while the purchases are filtered. */
const logParams = (sp: Params) => Object.fromEntries(["kind", "by", "before"].flatMap((k) => (typeof sp[k] === "string" && sp[k] ? [[k, sp[k]]] : [])));

async function Log({ searchParams }: { searchParams: Search }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const kind = KINDS.find((k) => k === sp.kind);
  const before = Math.max(0, Math.floor(Number(sp.before)) || 0) || undefined;
  const tz = (await getSettings()).timezone || "UTC";
  const log = await listActivity(me, { by: sp.by, kind, limit: PAGE, before, tz });
  if (!log) return null;
  const bought = filterParams(readFilter(sp)); // the filters of the purchases above stay
  const href = (p: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries({ kind: kind ?? "", by: log.owners.param, ...bought, ...p }).filter(([, v]) => v));
    return q.size ? `/activity?${q}` : "/activity";
  };
  return (
    <section id="who" aria-labelledby="log" className="scroll-mt-20">
      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 id="log" className="text-[0.9375rem] font-semibold text-slate-900">Who did what</h2>
          <OwnerFilter owners={log.owners} path="/activity" params={{ kind, ...bought }} />
          <nav aria-label="Kind" className="pgx-seg">
            {(["", ...KINDS] as const).map((k) => (
              <Link key={k || "all"} href={href({ kind: k })} scroll={false} aria-current={(kind ?? "") === k ? "true" : undefined}>{k && <Icon name={KIND_ICON[k]} size={14} className="max-sm:hidden" />}{k || "Everything"}</Link>
            ))}
          </nav>
        </div>
        {log.items.length ? <ActivityDays items={log.items} owners={log.owners} tz={tz} /> : <EmptyState title="Nothing here yet" description="What users add and generate shows here." />}
        {(before || log.next) && (
          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-5">
            <p className="text-xs text-slate-500">{log.items.length} {log.items.length === 1 ? "entry" : "entries"} on this page</p>
            <div className="flex gap-2">
              {before && <Link className={buttonClass("secondary", "sm")} href={`${href({})}#who`}>Newest</Link>}
              {log.next && <Link className={buttonClass("secondary", "sm")} href={`${href({ before: String(log.next) })}#who`}>Older</Link>}
            </div>
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">Times are in the workspace time zone ({tz}). Sign-ins, settings and team changes are in the audit log on the <Link href="/team" className="underline">Team</Link> page.</p>
      <ScrollToPart />
    </section>
  );
}

export default function Page({ searchParams }: PageProps<"/activity">) {
  return (
    <>
      <PageHeader title="Activity" description="What users bought, and what every user added and generated. Only admins see this page."
        actions={<><a href="#who" className={buttonClass("secondary")}>Who did what</a><LinkButton href="/users" variant="secondary">What each user has</LinkButton></>} />
      <div className="space-y-6">
        <Suspense fallback={<PanelSkeleton rows={8} />}><Purchases searchParams={searchParams} keep={logParams} /></Suspense>
        <Suspense fallback={<PanelSkeleton rows={8} />}><Log searchParams={searchParams} /></Suspense>
      </div>
    </>
  );
}
