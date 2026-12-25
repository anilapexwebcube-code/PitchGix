// Admins only: what every user added and generated, newest first. How much each user has is on the Users page.
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { KINDS, listActivity } from "@/lib/activity";
import { ActivityRows } from "@/components/activity-log";
import { OwnerFilter } from "@/components/owner";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, buttonClass } from "@/components/ui";

export const metadata = { title: "Activity" };
const PAGE = 50;
type Search = Promise<Record<string, string | string[] | undefined>>;

async function Log({ searchParams }: { searchParams: Search }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const kind = KINDS.find((k) => k === sp.kind);
  const before = Math.max(0, Math.floor(Number(sp.before)) || 0) || undefined;
  const log = await listActivity(me, { by: sp.by, kind, limit: PAGE, before });
  if (!log) return null;
  const href = (p: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries({ kind: kind ?? "", by: log.owners.param, ...p }).filter(([, v]) => v));
    return q.size ? `/activity?${q}` : "/activity";
  };
  return (
    <section aria-labelledby="log">
      <h2 id="log" className="mb-3 text-[0.9375rem] font-semibold text-slate-900">Who did what</h2>
      <nav aria-label="Kind" className="pgx-seg mb-3">
        {["", ...KINDS].map((k) => (
          <Link key={k || "all"} href={href({ kind: k })} scroll={false} aria-current={(kind ?? "") === k ? "true" : undefined}>{k || "Everything"}</Link>
        ))}
      </nav>
      <OwnerFilter owners={log.owners} path="/activity" params={{ kind }} className="mb-4" />
      <Card padded={false}>
        {log.items.length ? <ActivityRows items={log.items} owners={log.owners} /> : <EmptyState title="Nothing here yet" description="What users add and generate shows here." />}
        {(before || log.next) && (
          <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3 text-sm">
            {before && <Link className={buttonClass("secondary", "sm")} href={href({})}>Newest</Link>}
            {log.next && <Link className={buttonClass("secondary", "sm")} href={href({ before: String(log.next) })}>Older</Link>}
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">Sign-ins, settings and team changes are in the audit log on the <Link href="/team" className="underline">Team</Link> page.</p>
    </section>
  );
}

export default function Page({ searchParams }: PageProps<"/activity">) {
  return (
    <>
      <PageHeader title="Activity" description="What every user added and generated. Only admins see this page." actions={<LinkButton href="/users" variant="secondary">What each user has</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Log searchParams={searchParams} /></Suspense>
    </>
  );
}
