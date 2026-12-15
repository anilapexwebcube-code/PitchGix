import { Suspense } from "react";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { ImportWizard } from "./import-wizard";

export const metadata = { title: "Import contacts" };

async function Body() {
  await requireTool("outreach");
  const lists = await db.select({ id: t.lists.id, name: t.lists.name }).from(t.lists).orderBy(t.lists.name);
  return <ImportWizard lists={lists} />;
}

export default function ImportPage() {
  return (
    <>
      <PageHeader title="Import contacts" back={{ href: "/contacts", label: "Contacts" }}
        description="CSV or Excel - for example the export of the Contact Details Finder extension. The file is read in your browser; only the mapped contacts are sent." />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body /></Suspense>
    </>
  );
}
