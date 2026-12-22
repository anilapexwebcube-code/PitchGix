import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireTool } from "@/lib/auth";
import { getCampaign, getTerms, termsOf } from "@/lib/link-building/store";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { CampaignWizard } from "./wizard";

export const metadata = { title: "Create new campaign" };

type SP = Promise<{ id?: string | string[] }>;

/** ?id= opens a saved campaign to edit. */
async function Body({ searchParams }: { searchParams: SP }) {
  const user = await requireTool("outreach"), { id } = await searchParams, admin = user.role === "admin";
  if (!id) return <CampaignWizard key="new" opened={null} terms={await getTerms()} admin={admin} />;
  const [c, now] = await Promise.all([z.uuid().safeParse(id).success ? getCampaign(String(id)) : null, getTerms()]);
  if (!c) notFound();
  const { revision, status, business, strategy, media } = c;
  return <CampaignWizard key={c.id} opened={{ id: c.id, revision, status, paid: status === "draft" ? 0 : c.credits, business, strategy, media }} terms={await termsOf(c, now)} admin={admin} />;
}

async function Title({ searchParams }: { searchParams: SP }) {
  return (await searchParams).id ? "Edit Campaign" : "Create New Campaign";
}

export default function NewCampaignPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title={<Suspense fallback="Create New Campaign"><Title searchParams={searchParams} /></Suspense>} back={{ href: "/campaigns", label: "Campaigns" }} description="Set up the business, plan the campaign, then review and launch it."
        actions={<LinkButton variant="secondary" href="/campaigns/new/email">Create an email campaign</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
