import type { Metadata } from "next";
import { ReviewLinkGenerator } from "@/components/gmb/review-link-generator";

export const metadata: Metadata = {
  title: "Google Review Link & QR Code Generator",
  description: "Find your business with Google Places and create a direct review link and downloadable QR code. Free, no sign-in required.",
};

export default function GoogleReviewLinkPage() {
  return <ReviewLinkGenerator showInAppLink showPublicContent />;
}
