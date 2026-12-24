import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { AdminDashboard } from "../link-dashboard";

export const metadata = { title: "All campaigns" };

export default function AllCampaignsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <>
      <PageHeader title="All Campaigns" description="View and manage the link building campaigns of every user."
        actions={<LinkButton href="/link-building/new"><Icon name="plus" size={16} />Create Campaign</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><AdminDashboard searchParams={searchParams} /></Suspense>
    </>
  );
}
