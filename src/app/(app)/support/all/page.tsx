import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listTickets } from "@/lib/support/store";
import { PanelSkeleton } from "@/components/ui";
import { AdminSupport } from "@/components/support/admin-panel";

export const metadata = { title: "Support tickets" };

async function Body() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/support");
  return <AdminSupport me={{ name: user.name, email: user.email }} tickets={await listTickets(user, "all")} />;
}

export default function AllTicketsPage() {
  return <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>;
}
