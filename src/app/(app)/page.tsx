import { Suspense } from "react";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { campaignTable, dailySeries, recentActivity, totals } from "@/lib/stats";
import { effectiveDailyLimit, startOfLocalDay } from "@/lib/schedule";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, Stat, StatusBadge, Table, Td, Th, cx, pct } from "@/components/ui";
import { DailyBars } from "@/components/bar-chart";
import { ActivityList } from "@/components/activity";

export const metadata = { title: "Dashboard" };
const RANGES = [7, 30, 90];
const daysAgo = (days: number) => new Date(Date.now() - days * 86400_000);

async function Overview({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const range = RANGES.includes(Number(sp.range)) ? Number(sp.range) : 30;
  const since = daysAgo(range);
  const [tt, series] = await Promise.all([totals({ since }), dailySeries(range)]);
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1">
        {RANGES.map((r) => (
          <Link key={r} href={`/?range=${r}`}
            className={cx("rounded-md px-3 py-1 text-xs font-medium", r === range ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-200")}>
            Last {r} days
          </Link>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Sent" value={tt.sent} />
        <Stat label="Opened" value={pct(tt.opened, tt.sent)} sub={`${tt.opened} emails · ${tt.openedAny - tt.opened} bot/pre-load not counted`} />
        <Stat label="Clicked" value={pct(tt.clicked, tt.sent)} sub={`${tt.clicked} emails · ${tt.clickedAny - tt.clicked} scanner not counted`} />
        <Stat label="Replied" value={pct(tt.replied, tt.sent)} sub={`${tt.replied} emails`} tone="good" />
        <Stat label="Bounced" value={pct(tt.bounced, tt.sent)} sub={`${tt.bounced} emails`} tone={tt.sent && tt.bounced / tt.sent > 0.03 ? "bad" : "default"} />
        <Stat label="Unsubscribed" value={tt.unsubscribed} />
      </div>
      <Card title="Emails sent per day" description={`Last ${range} days. Opens are an estimate: some mail apps block or pre-load images.`}>
        <DailyBars label="Emails sent" data={series.map((d) => ({ day: d.day, value: d.sent }))} />
      </Card>
    </div>
  );
}

async function Mailboxes() {
  await requireUser();
  const mbs = await db.select().from(t.mailboxes).orderBy(t.mailboxes.email);
  if (!mbs.length) return <EmptyState title="No mailbox connected" description="Connect at least one mailbox to start sending." action={<LinkButton href="/mailboxes/new">Add mailbox</LinkButton>} />;
  const rows = await Promise.all(mbs.map(async (mb) => {
    const r = await db.select({ n: sql<number>`count(*)::int` }).from(t.messages)
      .where(sql`${t.messages.mailboxId} = ${mb.id} AND ${t.messages.status} = 'sent' AND ${t.messages.sentAt} >= ${startOfLocalDay(mb.timezone)}`);
    return { mb, sent: r[0]?.n ?? 0, limit: effectiveDailyLimit(mb) };
  }));
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map(({ mb, sent, limit }) => (
        <li key={mb.id} className="flex items-center gap-4 px-5 py-3">
          <div className="min-w-0 flex-1">
            <Link href={`/mailboxes/${mb.id}`} className="block truncate text-sm font-medium text-slate-800 hover:text-brand-700">{mb.email}</Link>
            <div className="mt-1.5 h-1.5 w-full max-w-xs rounded-full bg-slate-100">
              <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${Math.min(100, (sent / Math.max(1, limit)) * 100)}%` }} />
            </div>
          </div>
          <span className="text-xs tabular-nums text-slate-500">{sent} / {limit} today</span>
          <StatusBadge status={mb.status} title={mb.lastError || undefined} />
        </li>
      ))}
    </ul>
  );
}

async function Campaigns() {
  await requireUser();
  const rows = (await campaignTable()).slice(0, 8);
  if (!rows.length) return <EmptyState title="No campaigns yet" action={<LinkButton href="/campaigns/new">New campaign</LinkButton>} />;
  return (
    <Table>
      <thead><tr><Th>Campaign</Th><Th>Status</Th><Th className="text-right">Sent</Th><Th className="text-right">Open</Th><Th className="text-right">Reply</Th></tr></thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id}>
            <Td><Link className="font-medium text-slate-800 hover:text-brand-700" href={`/campaigns/${c.id}`}>{c.name}</Link></Td>
            <Td><StatusBadge status={c.status} /></Td>
            <Td className="text-right tabular-nums">{c.sent}</Td>
            <Td className="text-right tabular-nums">{pct(c.opened, c.sent)}</Td>
            <Td className="text-right tabular-nums">{pct(c.replied, c.enrolled)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

async function Activity() {
  await requireUser();
  return <ActivityList rows={await recentActivity(12)} />;
}

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <PageHeader title="Dashboard" description="Sending, tracking and replies across all campaigns."
        actions={<LinkButton href="/campaigns/new">New campaign</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Overview searchParams={searchParams} /></Suspense>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Campaigns" padded={false} actions={<Link href="/campaigns" className="text-xs font-medium text-brand-700">View all</Link>}>
          <Suspense fallback={<PanelSkeleton />}><Campaigns /></Suspense>
        </Card>
        <Card title="Mailboxes today" padded={false} actions={<Link href="/mailboxes" className="text-xs font-medium text-brand-700">Manage</Link>}>
          <Suspense fallback={<PanelSkeleton />}><Mailboxes /></Suspense>
        </Card>
      </div>
      <Card title="Recent activity" description="Opens, clicks, replies, bounces and unsubscribes." className="mt-6" padded={false}>
        <Suspense fallback={<PanelSkeleton />}><Activity /></Suspense>
      </Card>
    </>
  );
}

