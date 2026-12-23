import { Suspense } from "react";
import { countOwners, ownedBy, ownersFrom } from "@/lib/owners";
import { OwnerCell, OwnerFilter } from "@/components/owner";
import Link from "next/link";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isAdmin, owned } from "@/lib/scope";
import { campaignTable } from "@/lib/stats";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, SortTh, StatusBadge, Table, Td, Th, pct } from "@/components/ui";

export const metadata = { title: "Campaigns" };
type SP = { sort?: string; dir?: string; by?: string };
const rate = (n: number, d: number) => (d ? n / d : null);
const GET = {
  name: (c: Row) => c.name, status: (c: Row) => c.status, contacts: (c: Row) => c.enrolled, sent: (c: Row) => c.sent,
  opened: (c: Row) => rate(c.opened, c.sent), clicked: (c: Row) => rate(c.clicked, c.sent), replied: (c: Row) => c.replied, bounced: (c: Row) => c.bounced,
};
type Row = Awaited<ReturnType<typeof campaignTable>>[number];

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const s = readSort("/campaigns", sp, Object.keys(GET), null);
  // a member sees only their own campaigns; an admin sees everyone's
  const [table, mine] = await Promise.all([
    campaignTable(),
    isAdmin(user) ? null : db.select({ id: t.campaigns.id }).from(t.campaigns).where(owned(user, t.campaigns.ownerId)),
  ]);
  const myIds = mine && new Set(mine.map((r) => r.id));
  const seen = myIds ? table.filter((c) => myIds.has(c.id)) : table;
  const owners = ownersFrom(user, sp.by, countOwners(seen, (c) => ({ id: c.owner_id, name: c.owner_name })));
  const all = ownedBy(seen, owners, (c) => c.owner_id);
  const rows = s.key ? sortRows(all, GET[s.key as keyof typeof GET], s.dir) : all;
  if (!rows.length) {
    return <EmptyState title="No campaigns yet" description="A campaign = a list of contacts + a sequence of emails (first email and follow-ups) + the mailboxes that send it."
      action={<LinkButton href="/campaigns/new">New campaign</LinkButton>} />;
  }
  return (
    <>
    <OwnerFilter owners={owners} path="/campaigns" params={sortParams(s)} className="border-b border-line px-5 py-3" />
    <Table id="campaigns">
      <thead><tr><SortTh k="name" s={s}>Campaign</SortTh><SortTh k="status" s={s}>Status</SortTh><SortTh k="contacts" s={s} first="desc" className="text-right">Contacts</SortTh><SortTh k="sent" s={s} first="desc" className="text-right">Sent</SortTh><SortTh k="opened" s={s} first="desc" className="text-right">Opened</SortTh><SortTh k="clicked" s={s} first="desc" className="text-right">Clicked</SortTh><SortTh k="replied" s={s} first="desc" className="text-right">Replied</SortTh><SortTh k="bounced" s={s} first="desc" className="text-right">Bounced</SortTh>{owners && <Th>Added by</Th>}</tr></thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id} className="hover:bg-slate-50/60">
            <Td><Link href={`/campaigns/${c.id}`} className="font-medium text-slate-900 hover:text-brand-700">{c.name}</Link></Td>
            <Td><StatusBadge status={c.status} /></Td>
            <Td className="text-right tabular-nums">{c.enrolled}<span className="block text-xs text-slate-500">{c.active} in progress</span></Td>
            <Td className="text-right tabular-nums">{c.sent}</Td>
            <Td className="text-right tabular-nums">{pct(c.opened, c.sent)}</Td>
            <Td className="text-right tabular-nums">{pct(c.clicked, c.sent)}</Td>
            <Td className="text-right tabular-nums font-medium text-emerald-700">{c.replied}</Td>
            <Td className="text-right tabular-nums">{c.bounced}</Td>
            <OwnerCell owners={owners} id={c.owner_id} />
          </tr>
        ))}
      </tbody>
    </Table>
    </>
  );
}

export default function CampaignsPage({ searchParams }: PageProps<"/campaigns">) {
  return (
    <>
      <PageHeader title="Campaigns" description="Opens and clicks exclude bot / pre-load events. Replies count contacts who replied."
        actions={<LinkButton href="/campaigns/new">New campaign</LinkButton>} />
      <Card padded={false}><Suspense fallback={<PanelSkeleton />}><Body searchParams={searchParams as Promise<SP>} /></Suspense></Card>
    </>
  );
}
