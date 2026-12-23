// Admins only: how much each user has, and what every user added and generated, newest first.
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { KINDS, listActivity, totalsPerUser } from "@/lib/activity";
import { ActivityRows } from "@/components/activity-log";
import { Initials, OwnerFilter } from "@/components/owner";
import { Badge, Card, EmptyState, PageHeader, PanelSkeleton, buttonClass, cx } from "@/components/ui";

export const metadata = { title: "Activity" };
const PAGE = 50;
type Search = Promise<Record<string, string | string[] | undefined>>;

async function Users() {
  const me = await requireAdmin();
  const users = await totalsPerUser();
  return (
    <section aria-labelledby="per-user" className="mb-8">
      <h2 id="per-user" className="mb-3 text-[0.9375rem] font-semibold text-slate-900">What each user has now</h2>
      <ul className="grid gap-4 lg:grid-cols-2">
        {users.map((u) => (
          <li key={u.id} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
            <p className="flex flex-wrap items-center gap-2.5 text-sm">
              <Initials name={u.name} size={30} /><span className="font-semibold text-slate-900">{u.name}{u.id === me.id && <span className="font-normal text-slate-500"> (you)</span>}</span>
              <Badge tone={u.role === "admin" ? "violet" : "gray"}>{u.role}</Badge>{!u.active && <Badge tone="amber">disabled</Badge>}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {u.totals.map((x) => {
                const inner = <><span className="font-semibold tabular-nums text-slate-900">{x.n.toLocaleString("en-IN")}</span> {x.label}</>;
                const chip = "rounded-lg border border-line px-2.5 py-1 text-xs text-slate-600";
                return x.path
                  ? <Link key={x.label} href={`${x.path}${x.path.includes("?") ? "&" : "?"}by=${u.id === me.id ? "me" : u.id}`} className={cx(chip, "hover:border-brand-400 hover:text-brand-700")}>{inner}</Link>
                  : <span key={x.label} className={cx(chip, "bg-surface-2")}>{inner}</span>;
              })}
              {!u.totals.length && <span className="text-xs text-slate-500">Nothing added yet.</span>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Log({ searchParams }: { searchParams: Search }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const kind = KINDS.find((k) => k === sp.kind);
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const log = await listActivity(me, { by: sp.by, kind, limit: PAGE, page });
  if (!log) return null;
  const href = (p: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries({ kind: kind ?? "", by: log.owners.param, ...p }).filter(([, v]) => v));
    return q.size ? `/activity?${q}` : "/activity";
  };
  return (
    <section aria-labelledby="log">
      <h2 id="log" className="mb-3 text-[0.9375rem] font-semibold text-slate-900">Who did what</h2>
      <nav aria-label="Kind" className="mb-3 flex flex-wrap gap-1.5">
        {["", ...KINDS].map((k) => (
          <Link key={k || "all"} href={href({ kind: k })} scroll={false} aria-current={(kind ?? "") === k ? "true" : undefined}
            className={cx("pgx-press inline-flex h-8 items-center rounded-full border px-3.5 text-[0.8125rem] font-medium", (kind ?? "") === k ? "border-ink bg-ink text-ink-fg" : "border-line bg-surface text-slate-600 hover:border-slate-400 hover:text-slate-900")}>{k || "Everything"}</Link>
        ))}
      </nav>
      <OwnerFilter owners={log.owners} path="/activity" params={{ kind }} label="User" className="mb-4" />
      <Card padded={false}>
        {log.items.length ? <ActivityRows items={log.items} owners={log.owners} /> : <EmptyState title="Nothing here yet" description="What users add and generate shows here." />}
        {log.total > PAGE && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
            <span className="text-slate-500">Page {page} of {Math.ceil(log.total / PAGE)}</span>
            <div className="flex gap-2">
              {page > 1 && <Link className={buttonClass("secondary", "sm")} href={href({ page: String(page - 1) })}>Previous</Link>}
              {page * PAGE < log.total && <Link className={buttonClass("secondary", "sm")} href={href({ page: String(page + 1) })}>Next</Link>}
            </div>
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
      <PageHeader title="Activity" description="What every user added and generated. Only admins see this page." />
      <Suspense fallback={<PanelSkeleton rows={4} />}><Users /></Suspense>
      <Suspense fallback={<PanelSkeleton rows={8} />}><Log searchParams={searchParams} /></Suspense>
    </>
  );
}
