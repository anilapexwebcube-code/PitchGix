import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { LinkDashboard } from "./link-dashboard";

export const metadata = { title: "Campaigns" };

export default function CampaignsPage() {
  return (
    <>
      <PageHeader title="Campaign Management" description="Create, track and manage your link building campaigns in one place."
        actions={<LinkButton href="/campaigns/new"><Icon name="plus" size={16} />Create New Campaign</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><LinkDashboard /></Suspense>
    </>
  );
}
