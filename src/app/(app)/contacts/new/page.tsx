import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { Card, PageHeader, PanelSkeleton } from "@/components/ui";
import { ContactForm } from "../contact-form";

export const metadata = { title: "Add contact" };

async function Body() {
  const user = await requireTool("outreach");
  // new contacts are the user's own, so only the user's own lists are offered (also for an admin)
  const lists = await db.select({ id: t.lists.id, name: t.lists.name }).from(t.lists).where(eq(t.lists.createdBy, user.id)).orderBy(t.lists.name);
  return <Card><ContactForm lists={lists} /></Card>;
}

export default function NewContactPage() {
  return (
    <>
      <PageHeader title="Add contact" back={{ href: "/contacts", label: "Contacts" }} />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body /></Suspense>
    </>
  );
}
