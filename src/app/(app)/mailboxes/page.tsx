import { Suspense } from "react";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { byOwner, ownersOf } from "@/lib/owners";
import { OwnerCell, OwnerFilter } from "@/components/owner";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { effectiveDailyLimit, startOfLocalDay } from "@/lib/schedule";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, SortTh, StatusBadge, Table, Td, Th, fmtDate } from "@/components/ui";

export const metadata = { title: "Mailboxes" };
const PROVIDER = { smtp: "SMTP / IMAP", gmail: "Gmail API", microsoft: "Microsoft 365" } as const;
type SP = { sort?: string; dir?: string; by?: string };

async function List({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const owners = await ownersOf(user, sp.by, t.mailboxes, t.mailboxes.ownerId);
  const mbs = await db.select().from(t.mailboxes).where(byOwner(user, owners, t.mailboxes.ownerId)).orderBy(t.mailboxes.email);
  if (!mbs.length) {
    return <EmptyState title="No mailboxes yet" description="Connect the email accounts your team sends from. Each one gets its own daily limit, sending window and warm-up."
      action={<LinkButton href="/mailboxes/new">Add mailbox</LinkButton>} />;
  }
  const all = await Promise.all(mbs.map(async (mb) => {
    const r = await db.select({ n: sql<number>`count(*)::int` }).from(t.messages)
      .where(sql`${t.messages.mailboxId} = ${mb.id} AND ${t.messages.status} = 'sent' AND ${t.messages.sentAt} >= ${startOfLocalDay(mb.timezone)}`);
    return { mb, today: r[0]?.n ?? 0, limit: effectiveDailyLimit(mb) };
  }));
  type Row = (typeof all)[number];
  const GET = {
    email: (r: Row) => r.mb.email, connection: (r: Row) => PROVIDER[r.mb.provider], status: (r: Row) => r.mb.status,
    today: (r: Row) => r.today, window: (r: Row) => r.mb.windowStart, sync: (r: Row) => r.mb.lastSyncAt,
  };
  const s = readSort("/mailboxes", sp, Object.keys(GET), "email", "asc");
  const rows = sortRows(all, GET[s.key as keyof typeof GET], s.dir);
  const capacity = rows.reduce((a, r) => a + (r.mb.status === "active" ? r.limit : 0), 0);
  return (
    <>
      <OwnerFilter owners={owners} path="/mailboxes" params={sortParams(s)} className="border-b border-line px-5 py-3" />
      <p className="px-5 pt-4 text-sm text-slate-600">Total sending capacity today (active mailboxes): <strong className="text-slate-900">{capacity}</strong> emails</p>
      <Table id="mailboxes">
        <thead><tr><SortTh k="email" s={s}>Mailbox</SortTh><SortTh k="connection" s={s}>Connection</SortTh><SortTh k="status" s={s}>Status</SortTh><SortTh k="today" s={s} first="desc" className="text-right">Sent today</SortTh><SortTh k="window" s={s}>Window</SortTh><SortTh k="sync" s={s} first="desc">Last inbox sync</SortTh>{owners && <Th>Added by</Th>}</tr></thead>
        <tbody>
          {rows.map(({ mb, today, limit }) => (
            <tr key={mb.id}>
              <Td>
                <Link href={`/mailboxes/${mb.id}`} className="font-medium text-slate-900 hover:text-brand-700">{mb.email}</Link>
                <p className="text-xs text-slate-500">{mb.fromName || "No sender name"}</p>
              </Td>
              <Td>{PROVIDER[mb.provider]}</Td>
              <Td>
                <StatusBadge status={mb.status} />
                {mb.lastError && <p className="mt-1 max-w-xs truncate text-xs text-red-600" title={mb.lastError}>{mb.lastError}</p>}
              </Td>
              <Td className="text-right tabular-nums">{today} / {limit}{mb.warmupEnabled && limit < mb.dailyLimit && <span className="block text-xs text-slate-500">warm-up (max {mb.dailyLimit})</span>}</Td>
              <Td className="text-xs">{mb.windowStart}-{mb.windowEnd}<br /><span className="text-slate-500">{mb.timezone}</span></Td>
              <Td className="text-xs">{fmtDate(mb.lastSyncAt)}</Td>
              <OwnerCell owners={owners} id={mb.ownerId} />
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}

export default function MailboxesPage({ searchParams }: PageProps<"/mailboxes">) {
  return (
    <>
      <PageHeader title="Mailboxes" description="Accounts that send your outreach. More warmed-up mailboxes = more emails per day, safely."
        actions={<LinkButton href="/mailboxes/new">Add mailbox</LinkButton>} />
      <Card padded={false}><Suspense fallback={<PanelSkeleton />}><List searchParams={searchParams as Promise<SP>} /></Suspense></Card>
    </>
  );
}
