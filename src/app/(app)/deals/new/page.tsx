import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { Card, PageHeader, PanelSkeleton } from "@/components/ui";
import { DealForm } from "../deal-form";

export const metadata = { title: "New deal" };

async function Body() {
  await requireTool("outreach");
  return <Card><DealForm /></Card>;
}

export default function NewDealPage() {
  return (
    <>
      <PageHeader back={{ href: "/deals", label: "Deals" }} title="New deal" description="For a site you are negotiating with outside a campaign. Deals from campaign replies are created for you." />
      <div className="max-w-3xl"><Suspense fallback={<PanelSkeleton rows={6} />}><Body /></Suspense></div>
    </>
  );
}
