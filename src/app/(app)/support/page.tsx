import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { listTickets } from "@/lib/support/store";
import { PanelSkeleton } from "@/components/ui";
import { UserSupport } from "@/components/support/user-panel";

export const metadata = { title: "Support" };

async function Body() {
  const user = await requireUser();
  return <UserSupport me={{ name: user.name, email: user.email }} tickets={await listTickets(user, "mine")} />;
}

export default function SupportPage() {
  return <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>;
}
