// Who did what, for admins: the list on the Activity page, and "Who used this tool" under tools that keep no result.
import Link from "next/link";
import type { ReactNode } from "react";
import { listActivity, type ActivityItem, type ToolRun } from "@/lib/activity";
import { getCurrentUser } from "@/lib/auth";
import type { Owners } from "@/lib/owners";
import { Initials, OwnerFilter, UserName } from "./owner";
import { Card, EmptyState, fmtDate } from "./ui";

export function ActivityRows({ items, owners }: { items: ActivityItem[]; owners: Owners }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={i.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 px-5 py-2.5 text-sm sm:grid-cols-[auto_9rem_minmax(0,1fr)_auto]">
          <Initials name={i.auto ? "Automatic" : owners.nameOf(i.userId)} size={26} />
          <span className="truncate font-semibold text-slate-800"><UserName id={i.userId} name={i.auto ? "Automatic" : owners.nameOf(i.userId)} /></span>
          <span className="col-start-2 min-w-0 break-words text-slate-600 sm:col-start-auto">
            {i.text}{i.what && <>: {i.href ? <Link href={i.href} className="font-medium text-brand-700 hover:underline">{i.what}</Link> : <span className="font-medium text-slate-900">{i.what}</span>}</>}
          </span>
          <span className="col-start-2 text-xs tabular-nums text-slate-500 sm:col-start-auto">{fmtDate(i.at)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Admins only: the last runs of one tool, by user. `params` are the tool page's search params. */
export async function ToolRuns({ action, path, searchParams, note }: { action: ToolRun; path: string; searchParams: Promise<Record<string, string | string[] | undefined>>; note?: ReactNode }) {
  const user = await getCurrentUser();
  if (user?.role !== "admin") return null;
  const log = await listActivity(user, { by: (await searchParams).by, actions: action === "tool.review_reply" ? [action, "gbp.review_reply"] : [action], limit: 20 });
  if (!log) return null;
  return (
    <Card title="Who used this tool" className="mt-8" padded={false}
      description={note ?? "Only admins see this. Who ran it, when and for what; the result itself is not saved."}
      actions={<Link href="/activity" className="text-sm font-medium text-brand-700 hover:underline">All activity</Link>}>
      <OwnerFilter owners={log.owners} path={path} className="border-b border-line px-5 py-3" />
      {log.items.length ? <ActivityRows items={log.items} owners={log.owners} /> : <EmptyState title="No runs recorded yet" description="Each run by a signed-in user shows here from now on. Visitors of the free page are not listed." />}
    </Card>
  );
}
