import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isUuid, owned, ownerOf } from "@/lib/scope";
import { stageInfo } from "@/lib/deal-stages";
import { formatMoney } from "@/lib/price";
import { InlineAction } from "@/components/forms";
import { Card, PageHeader, PanelSkeleton, cx } from "@/components/ui";
import { DealForm } from "../deal-form";
import { deleteDeal } from "../actions";
import { DealActivity } from "../deal-activity";
import { OwnerNote } from "@/components/owner";
import { PersonCard } from "@/components/person-card";

export const metadata = { title: "Deal" };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireTool("outreach");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // only the viewer's own deal (an admin: anyone's), and its contact and campaign only when they are the viewer's too
  const deal = await db.query.deals.findFirst({ where: and(eq(t.deals.id, id), owned(user, ownerOf.deals)) });
  if (!deal) notFound();
  const [contact, campaign] = await Promise.all([
    deal.contactId ? db.query.contacts.findFirst({ where: and(eq(t.contacts.id, deal.contactId), owned(user, ownerOf.contacts)) }) : undefined,
    deal.campaignId ? db.query.campaigns.findFirst({ where: and(eq(t.campaigns.id, deal.campaignId), owned(user, ownerOf.campaigns)) }) : undefined,
  ]);
  const s = stageInfo(deal.stage);
  return (
    <>
      <PageHeader back={{ href: "/deals", label: "Deals" }} title={deal.website} by={<OwnerNote viewer={user} by={[["Added by", deal.ownerId]]} />}
        description={<span className="inline-flex flex-wrap items-center gap-2">
          <span className={cx("pgx-label rounded-full px-2 py-0.5 text-xs font-medium", s.tone)}>{s.label}</span>
          {deal.finalPrice ? <b>{formatMoney(deal.finalPrice, deal.currency)}</b> : deal.quotedPrice ? <span>quoted {formatMoney(deal.quotedPrice, deal.currency)}</span> : null}
          {contact && <PersonCard kind="contact" id={contact.id} name={contact.email} href={`/inbox/${contact.id}`} className="text-brand-700 hover:underline">Conversation with {contact.email}</PersonCard>}
          {campaign && <Link href={`/campaigns/${campaign.id}`} className="text-slate-500 hover:underline">from {campaign.name}</Link>}
        </span>}
        actions={<InlineAction action={deleteDeal} fields={{ id }} label="Delete" variant="danger" confirm={{ title: "Delete this deal?", message: "The deal and its activity history are deleted. The contact and the emails stay. This cannot be undone.", confirmLabel: "Delete deal", tone: "danger" }} />} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
        <Card title="Details"><DealForm deal={deal} /></Card>
        <Card title="Activity"><DealActivity dealId={deal.id} /></Card>
      </div>
    </>
  );
}

export default function DealPage({ params }: PageProps<"/deals/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={8} />}><Body params={params} /></Suspense>;
}
