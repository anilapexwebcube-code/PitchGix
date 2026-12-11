import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { campaignTable } from "@/lib/stats";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, StatusBadge, Table, Td, Th, pct } from "@/components/ui";

export const metadata = { title: "Campaigns" };

async function Body() {
  await requireUser();
  const rows = await campaignTable();
  if (!rows.length) {
    return <EmptyState title="No campaigns yet" description="A campaign = a list of contacts + a sequence of emails (first email and follow-ups) + the mailboxes that send it."
      action={<LinkButton href="/campaigns/new">New campaign</LinkButton>} />;
  }
  return (
    <Table>
      <thead><tr><Th>Campaign</Th><Th>Status</Th><Th className="text-right">Contacts</Th><Th className="text-right">Sent</Th><Th className="text-right">Opened</Th><Th className="text-right">Clicked</Th><Th className="text-right">Replied</Th><Th className="text-right">Bounced</Th></tr></thead>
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
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export default function CampaignsPage() {
  return (
    <>
      <PageHeader title="Campaigns" description="Opens and clicks exclude bot / pre-load events. Replies count contacts who replied."
        actions={<LinkButton href="/campaigns/new">New campaign</LinkButton>} />
      <Card padded={false}><Suspense fallback={<PanelSkeleton />}><Body /></Suspense></Card>
    </>
  );
}
