import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { LinkDashboard } from "./link-dashboard";

export const metadata = { title: "Campaigns" };

/** Admins create campaigns from the All Campaigns section. */
async function CreateButton() {
  const user = await requireTool("link_building");
  return user.role === "admin" ? null : <LinkButton href="/link-building/new"><Icon name="plus" size={16} />Create New Campaign</LinkButton>;
}

export default function CampaignsPage() {
  return (
    <>
      <PageHeader title="Campaign Management" description="Create, track and manage your link building campaigns in one place."
        actions={<Suspense><CreateButton /></Suspense>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><LinkDashboard /></Suspense>
    </>
  );
}
