import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PanelSkeleton } from "@/components/ui";
import { AdminSupport } from "@/components/support/admin-panel";

export const metadata = { title: "Support tickets" };

async function Body() {
  const { name, email, role } = await requireUser();
  if (role !== "admin") redirect("/support");
  return <AdminSupport me={{ name, email }} />;
}

export default function AllTicketsPage() {
  return <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>;
}
