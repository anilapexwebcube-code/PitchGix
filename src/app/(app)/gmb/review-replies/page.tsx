import { Suspense } from "react";
import { ReviewResponseGenerator } from "@/components/gmb/review-response-generator";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { requireTool } from "@/lib/auth";

export const metadata = { title: "AI review replies" };

async function ToolPage() {
  await requireTool("gmb_review_reply");
  return <ReviewResponseGenerator />;
}

export default function Page() {
  return (
    <>
      <PageHeader
        eyebrow="GMB tools"
        title="AI review replies"
        description="Pick a Google review or paste one. It reads what went wrong and what they liked, flags reviews that need a manager, and drafts a reply you can edit."
      />
      <Suspense fallback={<PanelSkeleton rows={5} />}><ToolPage /></Suspense>
    </>
  );
}
