import { Suspense } from "react";
import { ReviewResponseGenerator } from "@/components/gmb/review-response-generator";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { ToolRuns } from "@/components/activity-log";
import { requireTool } from "@/lib/auth";
import { gbpEnabled } from "@/lib/gmb/gbp-api";
import { linkedBusinesses } from "@/lib/gmb/gbp";
import { postReplyAction, profileReviewsAction } from "./actions";

export const metadata = { title: "AI review replies" };

async function ToolPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_review_reply");
  // businesses whose Google profile is connected (Business accounts): their reviews come straight from Google
  const businesses = gbpEnabled() ? await linkedBusinesses(u) : [];
  const wanted = (await searchParams).business;
  return <ReviewResponseGenerator profiles={businesses.length ? {
    businesses, initial: typeof wanted === "string" ? wanted : null, load: profileReviewsAction, post: postReplyAction,
  } : undefined} />;
}

export default function Page({ searchParams }: PageProps<"/gmb/review-replies">) {
  return (
    <>
      <PageHeader
        eyebrow="GMB tools"
        title={<><BrandGradient>AI</BrandGradient> review replies</>}
        description="Pick a Google review or paste one. It reads what went wrong and what they liked, flags reviews that need a manager, and drafts a reply you can edit."
      />
      <Suspense fallback={<PanelSkeleton rows={5} />}><ToolPage searchParams={searchParams} /></Suspense>
      <Suspense fallback={null}><ToolRuns action="tool.review_reply" path="/gmb/review-replies" searchParams={searchParams} /></Suspense>
    </>
  );
}
