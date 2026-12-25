import { Suspense } from "react";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { OwnerCell } from "@/components/owner";
import { LIST_MAX, ListBar, emptyFor, readQ } from "@/components/list-bar";
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { campaignTable } from "@/lib/stats";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { KINDS } from "@/lib/webmail/shared";
import { BulkButton } from "@/components/compose";
import { Badge, Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, SortTh, StatusBadge, Table, Td, Th, pct } from "@/components/ui";

export const metadata = { title: "Campaigns" };
type SP = { sort?: string; dir?: string; by?: string; q?: string };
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
  const owners = await ownersFor(user, sp.by), q = readQ(sp.q);
  const found = await campaignTable(viewAs(user, owners), { q, limit: LIST_MAX + 1 }), all = found.slice(0, LIST_MAX);
  await nameOwners(owners, all.map((c) => c.owner_id));
  const rows = s.key ? sortRows(all, GET[s.key as keyof typeof GET], s.dir) : all;
  const bar = <ListBar owners={owners} path="/campaigns" params={sortParams(s)} q={q} shown={found.length} className="border-b border-line px-5 py-3" />;
  if (!rows.length) {
    return <>{bar}<EmptyState title="No campaigns yet" description="A campaign = a list of contacts + a sequence of emails (first email and follow-ups) + the mailboxes that send it."
      action={<LinkButton href="/campaigns/new">New campaign</LinkButton>} {...emptyFor(owners, q, "campaigns")} /></>;
  }
  return (
    <>
    {bar}
    <Table id="campaigns">
      <thead><tr><SortTh k="name" s={s}>Campaign</SortTh><SortTh k="status" s={s}>Status</SortTh><SortTh k="contacts" s={s} first="desc" className="text-right">Contacts</SortTh><SortTh k="sent" s={s} first="desc" className="text-right">Sent</SortTh><SortTh k="opened" s={s} first="desc" className="text-right">Opened</SortTh><SortTh k="clicked" s={s} first="desc" className="text-right">Clicked</SortTh><SortTh k="replied" s={s} first="desc" className="text-right">Replied</SortTh><SortTh k="bounced" s={s} first="desc" className="text-right">Bounced</SortTh>{owners?.all && <Th>Added by</Th>}</tr></thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id} className="hover:bg-slate-50/60">
            <Td><Link href={`/campaigns/${c.id}`} className="font-medium text-slate-900 hover:text-brand-700">{c.name}</Link>{c.kind && c.kind in KINDS && <span className="ml-2"><Badge>{KINDS[c.kind as keyof typeof KINDS]}</Badge></span>}</Td>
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
        actions={<span className="flex flex-wrap gap-2"><BulkButton /><LinkButton href="/campaigns/new">New campaign</LinkButton></span>} />
      <Card padded={false}><Suspense fallback={<PanelSkeleton />}><Body searchParams={searchParams as Promise<SP>} /></Suspense></Card>
    </>
  );
}
