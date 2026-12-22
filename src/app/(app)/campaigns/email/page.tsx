import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { CampaignDashboard } from "../campaign-dashboard";

export const metadata = { title: "Campaign Dashboard" };

export default function EmailCampaignsPage() {
  return (
    <>
      <PageHeader title="Campaign Dashboard" description="Create, track and manage your email campaigns in one place."
        actions={<LinkButton href="/campaigns/new/email"><Icon name="plus" size={16} />Create Email Campaign</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><CampaignDashboard email /></Suspense>
    </>
  );
}
