import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { CampaignWizard } from "./wizard";

export const metadata = { title: "Create new campaign" };

async function Body() {
  await requireTool("outreach");
  return <CampaignWizard />;
}

export default function NewCampaignPage() {
  return (
    <>
      <PageHeader title="Create New Campaign" back={{ href: "/campaigns", label: "Campaigns" }} description="Set up the business, plan the campaign, then review and launch it."
        actions={<LinkButton variant="secondary" href="/campaigns/new/email">Create an email campaign</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body /></Suspense>
    </>
  );
}
