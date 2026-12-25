import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { PanelSkeleton } from "@/components/ui";
import { UserSupport } from "@/components/support/user-panel";

export const metadata = { title: "Support" };

async function Body() {
  const { name, email } = await requireUser();
  return <UserSupport me={{ name, email }} />;
}

export default function SupportPage() {
  return <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>;
}
