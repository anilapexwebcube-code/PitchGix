// Who did what, for admins: the list on the Activity page, and "Who used this tool" under tools that keep no result.
import Link from "next/link";
import type { ReactNode } from "react";
import { listActivity, type ActivityEntry, type ActivityItem, type Kind, type ToolRun } from "@/lib/activity";
import { STATUS, type Status } from "@/lib/activity-status";
import { getCurrentUser } from "@/lib/auth";
import type { Owners } from "@/lib/owners";
import { Initials, OwnerFilter, UserName } from "./owner";
import { Icon, type IconName } from "./icons";
import { Badge, Card, EmptyState, fmtDate } from "./ui";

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

export const KIND_ICON: Record<Kind, IconName> = { Businesses: "store", "Audits and scans": "audit", Tools: "wand", "Client reports": "palette", Outreach: "campaigns", "Link building": "link", Credits: "dollar", "Reply desk": "replyDesk" };

function StatusMark({ status }: { status: Status }) {
  const x = STATUS[status];
  return <Badge tone={x.tone}><Icon name={x.icon} size={12} strokeWidth={2.4} />{x.label}</Badge>;
}

/** The Activity page's list, a heading for each day. One line per entry; on a narrow screen its parts wrap under the name. */
export function ActivityDays({ items, owners, tz }: { items: ActivityEntry[]; owners: Owners; tz: string }) {
  const key = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
  const now = new Date(), today = key(now), yesterday = key(new Date(now.getTime() - 86_400_000));
  const days: { day: string; items: ActivityEntry[] }[] = [];
  for (const i of items) {
    const day = key(i.at), last = days[days.length - 1];
    if (last?.day === day) last.items.push(i); else days.push({ day, items: [i] });
  }
  return (
    <div className="@container">
      {days.map((d) => (
        <section key={d.day} aria-labelledby={`day-${d.day}`} className="border-t border-line first:border-t-0">
          <h3 id={`day-${d.day}`} className="flex items-baseline gap-2 border-b border-line bg-[var(--pgx-surface-2)] px-4 py-1.5 text-xs text-slate-600 sm:px-5">
            {(d.day === today || d.day === yesterday) && <span className="font-semibold text-slate-900">{d.day === today ? "Today" : "Yesterday"}</span>}
            <span className="font-medium">{d.items[0].at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz })}</span>
          </h3>
          <ul className="divide-y divide-line">{d.items.map((i) => <Entry key={i.id} i={i} who={i.auto ? "Automatic" : owners.nameOf(i.userId)} tz={tz} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function Entry({ i, who, tz }: { i: ActivityEntry; who: string; tz: string }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 px-4 py-2.5 text-[0.8125rem] leading-5 transition-colors hover:bg-[var(--pgx-surface-2)] sm:px-5 @min-[44rem]:grid-cols-[auto_9.5rem_minmax(0,1fr)_7.25rem_4.25rem] @min-[44rem]:py-2 @min-[60rem]:grid-cols-[auto_10rem_minmax(0,1fr)_8.5rem_7.25rem_4.25rem]">
      {i.auto ? <span aria-hidden className="grid size-[26px] place-items-center rounded-full bg-slate-100 text-slate-600"><Icon name="refresh" size={13} /></span> : <Initials name={who} size={26} />}
      <span className="min-w-0 font-semibold text-slate-900"><UserName id={i.auto ? null : i.userId} name={who} className="block max-w-full truncate" /></span>
      <span className="col-span-2 col-start-2 row-start-2 min-w-0 break-words text-slate-600 @min-[44rem]:col-span-1 @min-[44rem]:col-start-3 @min-[44rem]:row-start-1">
        {i.text}
        {i.item && <>: {i.href ? <Link href={i.href} className="font-semibold text-brand-700 hover:underline">{i.item}</Link> : <span className="font-semibold text-slate-900">{i.item}</span>}</>}
        {i.facts.map((x) => <span key={x} className="text-xs text-slate-500"> · {x}</span>)}
      </span>
      <span className="col-span-2 col-start-2 row-start-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 @min-[44rem]:contents">
        <span className="order-2 inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-500 @min-[44rem]:hidden @min-[60rem]:order-none @min-[60rem]:col-start-4 @min-[60rem]:row-start-1 @min-[60rem]:inline-flex"><Icon name={KIND_ICON[i.kind]} size={14} />{i.kind}</span>
        <span className="@min-[44rem]:col-start-4 @min-[44rem]:row-start-1 @min-[60rem]:col-start-5"><StatusMark status={i.status} /></span>
      </span>
      <time dateTime={i.at.toISOString()} title={fmtDate(i.at, tz)} className="col-start-3 row-start-1 whitespace-nowrap text-right text-xs tabular-nums text-slate-500 @min-[44rem]:col-start-5 @min-[60rem]:col-start-6">
        {i.at.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: tz })}
      </time>
    </li>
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
      actions={<Link href="/activity#who" className="text-sm font-medium text-brand-700 hover:underline">All activity</Link>}>
      <OwnerFilter owners={log.owners} path={path} className="border-b border-line px-5 py-3" />
      {log.items.length ? <ActivityRows items={log.items} owners={log.owners} /> : <EmptyState title="No runs recorded yet" description="Each run by a signed-in user shows here from now on. Visitors of the free page are not listed." />}
    </Card>
  );
}
