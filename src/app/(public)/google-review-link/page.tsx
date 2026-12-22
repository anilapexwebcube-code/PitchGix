import type { Metadata } from "next";
import { publicMeta } from "@/lib/public-meta";
import { ReviewLinkGenerator } from "@/components/gmb/review-link-generator";

export const metadata: Metadata = publicMeta({
  title: "Google Review Link and QR Code Generator", path: "/google-review-link",
  description: "Find your business with Google Places and create a direct review link and downloadable QR code. Free, no sign-in required.",
});

export default function GoogleReviewLinkPage() {
  return <ReviewLinkGenerator showInAppLink showPublicContent />;
}
