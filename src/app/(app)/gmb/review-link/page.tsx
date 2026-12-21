import { Suspense } from "react";
import { ReviewLinkGenerator } from "@/components/gmb/review-link-generator";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { requireTool } from "@/lib/auth";

export const metadata = { title: "Review link and QR code Generator" };

async function ToolPage() {
  await requireTool("gmb_review_link");
  return <ReviewLinkGenerator embedded />;
}

export default function Page() {
  return (
    <>
      <PageHeader
        eyebrow="GMB tools"
        title="Review link and QR code Generator"
        description="Find your business on Google Maps and create a direct review link and a ready-to-print QR code."
      />
      <Suspense fallback={<PanelSkeleton rows={5} />}><ToolPage /></Suspense>
    </>
  );
}
