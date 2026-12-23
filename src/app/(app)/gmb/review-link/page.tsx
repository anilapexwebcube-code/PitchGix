import { Suspense } from "react";
import { ReviewLinkGenerator } from "@/components/gmb/review-link-generator";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { ToolRuns } from "@/components/activity-log";
import { requireTool } from "@/lib/auth";

export const metadata = { title: "Review link and QR code Generator" };

async function ToolPage() {
  await requireTool("gmb_review_link");
  return <ReviewLinkGenerator embedded />;
}

export default function Page({ searchParams }: PageProps<"/gmb/review-link">) {
  return (
    <>
      <PageHeader
        eyebrow="GMB tools"
        title={<>Review link and <BrandGradient>QR code</BrandGradient> generator</>}
        description="Find your business on Google Maps and create a direct review link and a ready-to-print QR code."
      />
      <Suspense fallback={<PanelSkeleton rows={5} />}><ToolPage /></Suspense>
      <Suspense fallback={null}><ToolRuns action="tool.review_link" path="/gmb/review-link" searchParams={searchParams} /></Suspense>
    </>
  );
}
