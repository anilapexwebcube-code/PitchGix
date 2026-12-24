import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { LinkDashboard } from "./link-dashboard";

export const metadata = { title: "Link campaigns" };

/** Admins have the button on All campaigns, where this page sends them. */
async function CreateButton() {
  const user = await requireTool("link_building");
  return user.role === "admin" ? null : <LinkButton href="/link-building/new"><Icon name="plus" size={16} />Create New Campaign</LinkButton>;
}

export default function CampaignsPage() {
  return (
    <>
      <PageHeader title="Link campaigns" description="Plan citations and blog links for a client, send the plan for approval and follow it here."
        actions={<Suspense><CreateButton /></Suspense>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><LinkDashboard /></Suspense>
    </>
  );
}
