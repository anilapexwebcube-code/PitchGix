import { Suspense } from "react";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { AdminDashboard } from "../../link-dashboard";

export const metadata = { title: "All campaigns" };

export default function AllCampaignsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <>
      <PageHeader title="All Campaigns" description="View and manage the link building campaigns of every user." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><AdminDashboard searchParams={searchParams} /></Suspense>
    </>
  );
}
