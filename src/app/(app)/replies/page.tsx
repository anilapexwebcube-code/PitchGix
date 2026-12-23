import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { inMine, isAdmin, myMailboxIds, owned, ownerOf } from "@/lib/scope";
import { byOwner, ownersFrom } from "@/lib/owners";
import { Initials, OwnerFilter } from "@/components/owner";
import { Badge, Card, EmptyState, PageHeader, PanelSkeleton, buttonClass, cx, fmtDate } from "@/components/ui";

export const metadata = { title: "Mail log" };
const PAGE = 50;
const KINDS = { reply: "Replies", auto_reply: "Auto-replies", unsubscribe: "Asked to stop", bounce: "Bounces" } as const;
type SP = { kind?: string; page?: string; by?: string };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const kind = (sp.kind && sp.kind in KINDS ? sp.kind : "reply") as keyof typeof KINDS;
  const page = Math.max(1, Number(sp.page) || 1);
  // mail that came into the user's own mailboxes only (an admin sees every mailbox's)
  const owners = isAdmin(user) ? ownersFrom(user, sp.by, await db.select({ id: t.mailboxes.ownerId, name: t.users.name, n: sql<number>`count(*)::int` })
    .from(t.inboundMessages).innerJoin(t.mailboxes, eq(t.mailboxes.id, t.inboundMessages.mailboxId)).leftJoin(t.users, eq(t.users.id, t.mailboxes.ownerId))
    .groupBy(t.mailboxes.ownerId, t.users.name)) : null;
  const by = owners?.param ? `&by=${owners.param}` : "";
  const mine = and(inMine(user, t.inboundMessages.mailboxId, myMailboxIds), owners ? byOwner(user, owners, t.mailboxes.ownerId) : undefined);
  const where: SQL = and(eq(t.inboundMessages.kind, kind), mine)!;
  const [rows, counts, mailboxes] = await Promise.all([
    db.select({ m: t.inboundMessages, campaign: t.campaigns.name, mailbox: t.mailboxes.email, ownerId: t.mailboxes.ownerId, provider: t.mailboxes.provider, contactOk: t.contacts.id })
      .from(t.inboundMessages)
      // campaign and contact links only when they are the user's own
      .leftJoin(t.campaigns, and(eq(t.campaigns.id, t.inboundMessages.campaignId), owned(user, ownerOf.campaigns)))
      .leftJoin(t.contacts, and(eq(t.contacts.id, t.inboundMessages.contactId), owned(user, ownerOf.contacts)))
      .innerJoin(t.mailboxes, eq(t.mailboxes.id, t.inboundMessages.mailboxId))
      .where(where).orderBy(desc(t.inboundMessages.receivedAt)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ kind: t.inboundMessages.kind, n: sql<number>`count(*)::int` }).from(t.inboundMessages).innerJoin(t.mailboxes, eq(t.mailboxes.id, t.inboundMessages.mailboxId)).where(mine).groupBy(t.inboundMessages.kind),
    db.select({ n: sql<number>`count(*)::int`, noImap: sql<number>`count(*) FILTER (WHERE provider = 'smtp' AND imap_host IS NULL)::int` }).from(t.mailboxes).where(byOwner(user, owners, t.mailboxes.ownerId)),
  ]);
  const n = counts.find((c) => c.kind === kind)?.n ?? 0;
  return (
    <>
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-1.5">
        {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => (
          <Link key={k} href={`/replies?kind=${k}${by}`} aria-current={k === kind ? "true" : undefined}
            className={cx("pgx-press inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[0.8125rem] font-medium",
              k === kind ? "border-ink bg-ink text-ink-fg" : "border-slate-300 bg-surface text-slate-600 hover:border-slate-400 hover:text-slate-900")}>
            {KINDS[k]} <span className="tabular-nums opacity-70">{counts.find((c) => c.kind === k)?.n ?? 0}</span>
          </Link>
        ))}
      </nav>
      <OwnerFilter owners={owners} path="/replies" params={{ kind }} label="Mailboxes of" className="mb-4" />
      {mailboxes[0]?.noImap > 0 && (
        <p className="mb-4 text-xs text-amber-700">{mailboxes[0].noImap} SMTP mailbox(es) have no IMAP set, so their replies and bounces cannot be found.</p>
      )}
      <Card padded={false}>
        {rows.length === 0 ? (
          <EmptyState title={`No ${KINDS[kind].toLowerCase()} yet`} description="Mailboxes are checked for new mail every few minutes. Replies stop the contact's follow-ups automatically." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map(({ m, campaign, mailbox, ownerId, contactOk }) => (
              <li key={m.id} className="px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    {m.contactId && contactOk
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
                  {owners && <span className="inline-flex items-center gap-1.5"><Initials name={owners.nameOf(ownerId)} size={18} />Mailbox of <span className="font-semibold text-slate-800">{owners.nameOf(ownerId)}</span></span>}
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
              {page > 1 && <Link className={buttonClass("secondary", "sm")} href={`/replies?kind=${kind}&page=${page - 1}${by}`}>Previous</Link>}
              {page * PAGE < n && <Link className={buttonClass("secondary", "sm")} href={`/replies?kind=${kind}&page=${page + 1}${by}`}>Next</Link>}
            </div>
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">Read and answer replies in the <Link href="/inbox" className="underline">Inbox</Link>.</p>
    </>
  );
}

export default function RepliesPage({ searchParams }: PageProps<"/replies">) {
  return (
    <>
      <PageHeader back={{ href: "/inbox", label: "Inbox" }} title="Mail log" description="Every reply, out-of-office notice, stop request and bounce found in your connected mailboxes." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
