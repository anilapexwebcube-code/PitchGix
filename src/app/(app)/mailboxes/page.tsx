import { Suspense } from "react";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { effectiveDailyLimit, startOfLocalDay } from "@/lib/schedule";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, StatusBadge, Table, Td, Th, fmtDate } from "@/components/ui";

export const metadata = { title: "Mailboxes" };
const PROVIDER = { smtp: "SMTP / IMAP", gmail: "Gmail API", microsoft: "Microsoft 365" } as const;

async function List() {
  await requireUser();
  const mbs = await db.select().from(t.mailboxes).orderBy(t.mailboxes.email);
  if (!mbs.length) {
    return <EmptyState title="No mailboxes yet" description="Connect the email accounts your team sends from. Each one gets its own daily limit, sending window and warm-up."
      action={<LinkButton href="/mailboxes/new">Add mailbox</LinkButton>} />;
  }
  const rows = await Promise.all(mbs.map(async (mb) => {
    const r = await db.select({ n: sql<number>`count(*)::int` }).from(t.messages)
      .where(sql`${t.messages.mailboxId} = ${mb.id} AND ${t.messages.status} = 'sent' AND ${t.messages.sentAt} >= ${startOfLocalDay(mb.timezone)}`);
    return { mb, today: r[0]?.n ?? 0, limit: effectiveDailyLimit(mb) };
  }));
  const capacity = rows.reduce((a, r) => a + (r.mb.status === "active" ? r.limit : 0), 0);
  return (
    <>
      <p className="px-5 pt-4 text-sm text-slate-600">Total sending capacity today (active mailboxes): <strong className="text-slate-900">{capacity}</strong> emails</p>
      <Table>
        <thead><tr><Th>Mailbox</Th><Th>Connection</Th><Th>Status</Th><Th className="text-right">Sent today</Th><Th>Window</Th><Th>Last inbox sync</Th></tr></thead>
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
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}

export default function MailboxesPage() {
  return (
    <>
      <PageHeader title="Mailboxes" description="Accounts that send your outreach. More warmed-up mailboxes = more emails per day, safely."
        actions={<LinkButton href="/mailboxes/new">Add mailbox</LinkButton>} />
      <Card padded={false}><Suspense fallback={<PanelSkeleton />}><List /></Suspense></Card>
    </>
  );
}
