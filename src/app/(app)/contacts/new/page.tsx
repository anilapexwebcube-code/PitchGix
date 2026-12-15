import { Suspense } from "react";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { Card, PageHeader, PanelSkeleton } from "@/components/ui";
import { ContactForm } from "../contact-form";

export const metadata = { title: "Add contact" };

async function Body() {
  await requireTool("outreach");
  const lists = await db.select({ id: t.lists.id, name: t.lists.name }).from(t.lists).orderBy(t.lists.name);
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
