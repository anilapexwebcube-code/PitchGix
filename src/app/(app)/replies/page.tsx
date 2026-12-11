import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, EmptyState, PageHeader, PanelSkeleton, buttonClass, cx, fmtDate } from "@/components/ui";

export const metadata = { title: "Replies" };
const PAGE = 50;
const KINDS = { reply: "Replies", auto_reply: "Auto-replies", unsubscribe: "Asked to stop", bounce: "Bounces" } as const;
type SP = { kind?: string; page?: string };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser();
  const sp = await searchParams;
  const kind = (sp.kind && sp.kind in KINDS ? sp.kind : "reply") as keyof typeof KINDS;
  const page = Math.max(1, Number(sp.page) || 1);
  const where: SQL = and(eq(t.inboundMessages.kind, kind))!;
  const [rows, counts, mailboxes] = await Promise.all([
    db.select({ m: t.inboundMessages, campaign: t.campaigns.name, mailbox: t.mailboxes.email, provider: t.mailboxes.provider })
      .from(t.inboundMessages)
      .leftJoin(t.campaigns, eq(t.campaigns.id, t.inboundMessages.campaignId))
      .innerJoin(t.mailboxes, eq(t.mailboxes.id, t.inboundMessages.mailboxId))
      .where(where).orderBy(desc(t.inboundMessages.receivedAt)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ kind: t.inboundMessages.kind, n: sql<number>`count(*)::int` }).from(t.inboundMessages).groupBy(t.inboundMessages.kind),
    db.select({ n: sql<number>`count(*)::int`, noImap: sql<number>`count(*) FILTER (WHERE provider = 'smtp' AND imap_host IS NULL)::int` }).from(t.mailboxes),
  ]);
  const n = counts.find((c) => c.kind === kind)?.n ?? 0;
  return (
    <>
      <div className="mb-4 flex gap-1">
        {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => (
          <Link key={k} href={`/replies?kind=${k}`}
            className={cx("rounded-md px-3 py-1.5 text-sm font-medium", k === kind ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-200")}>
            {KINDS[k]} <span className="opacity-60">{counts.find((c) => c.kind === k)?.n ?? 0}</span>
          </Link>
        ))}
      </div>
      {mailboxes[0]?.noImap > 0 && (
        <p className="mb-4 text-xs text-amber-700">{mailboxes[0].noImap} SMTP mailbox(es) have no IMAP set, so their replies and bounces cannot be found.</p>
      )}
      <Card padded={false}>
        {rows.length === 0 ? (
          <EmptyState title={`No ${KINDS[kind].toLowerCase()} yet`} description="Mailboxes are checked for new mail every few minutes while the worker runs. Replies stop the contact's follow-ups automatically." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map(({ m, campaign, mailbox }) => (
              <li key={m.id} className="px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    {m.contactId
                      ? <Link href={`/contacts/${m.contactId}`} className="font-medium text-slate-900 hover:text-brand-700">{m.fromName || m.fromEmail}</Link>
                      : <span className="font-medium text-slate-900">{m.fromName || m.fromEmail}</span>}
                    {m.fromName && <span className="ml-2 text-xs text-slate-500">{m.fromEmail}</span>}
                  </div>
                  <span className="text-xs tabular-nums text-slate-400">{fmtDate(m.receivedAt)}</span>
                </div>
                <p className="mt-1 text-sm font-medium text-slate-700">{m.subject || "(no subject)"}</p>
                {m.snippet && <p className="mt-1 line-clamp-3 text-sm text-slate-600">{m.snippet}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Badge tone="gray">to {mailbox}</Badge>
                  {campaign && m.campaignId && <Link href={`/campaigns/${m.campaignId}`}><Badge tone="blue">{campaign}</Badge></Link>}
                  {m.kind === "unsubscribe" && <Badge tone="amber">Added to do-not-contact</Badge>}
                  {!m.contactId && <span>Not matched to a contact</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {n > PAGE && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
            <span className="text-slate-500">Page {page} of {Math.ceil(n / PAGE)}</span>
            <div className="flex gap-2">
              {page > 1 && <Link className={buttonClass("secondary", "sm")} href={`/replies?kind=${kind}&page=${page - 1}`}>Previous</Link>}
              {page * PAGE < n && <Link className={buttonClass("secondary", "sm")} href={`/replies?kind=${kind}&page=${page + 1}`}>Next</Link>}
            </div>
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">Open your mailbox (Gmail, Outlook…) to read the full message and answer it - replies sent from there keep the thread.</p>
    </>
  );
}

export default function RepliesPage({ searchParams }: PageProps<"/replies">) {
  return (
    <>
      <PageHeader title="Replies" description="Replies, out-of-office notices, stop requests and bounce messages found in your connected mailboxes." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
