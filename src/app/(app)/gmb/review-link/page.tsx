import { Suspense } from "react";
import { ReviewLinkGenerator } from "@/components/gmb/review-link-generator";
import { requireTool } from "@/lib/auth";

export const metadata = { title: "Review link and QR code" };

async function ToolPage() {
  await requireTool("gmb_review_link");
  return <ReviewLinkGenerator />;
}

export default function Page() {
  return <Suspense fallback={<div className="pgx-shimmer h-96 rounded-2xl" />}><ToolPage /></Suspense>;
}
