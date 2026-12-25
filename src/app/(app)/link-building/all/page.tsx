import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { AdminDashboard } from "../link-dashboard";
import { AdminTabs } from "./tabs";

export const metadata = { title: "Link campaigns" };

export default function AllCampaignsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <>
      <PageHeader title="Link campaigns" description="The link building campaigns of every user: approve them, start them and follow their links."
        actions={<LinkButton href="/link-building/new"><Icon name="plus" size={16} />Create Campaign</LinkButton>} />
      <AdminTabs on="/link-building/all" />
      <Suspense fallback={<PanelSkeleton rows={8} />}><AdminDashboard searchParams={searchParams} /></Suspense>
    </>
  );
}
