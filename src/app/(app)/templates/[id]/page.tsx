import { Suspense } from "react";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isUuid, owned } from "@/lib/scope";
import { editorVariables, previewSamples } from "@/lib/preview-data";
import { InlineAction } from "@/components/forms";
import { Notice, PageHeader, PanelSkeleton } from "@/components/ui";
import { TemplateEditor } from "../template-editor";
import { deleteTemplate, duplicateTemplate } from "../actions";
import { OwnerNote } from "@/components/owner";

export const metadata = { title: "Template" };

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const user = await requireTool("outreach");
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const tpl = await db.query.templates.findFirst({ where: and(eq(t.templates.id, id), owned(user, t.templates.createdBy)) });
  if (!tpl) notFound();
  const [variables, samples] = await Promise.all([editorVariables(user), previewSamples(user, { name: user.name, email: user.email })]);
  return (
    <>
      <PageHeader title={tpl.name} back={{ href: "/templates", label: "Templates" }} by={<OwnerNote viewer={user} by={[["Added by", tpl.createdBy]]} />}
        actions={<>
          <InlineAction action={duplicateTemplate} fields={{ id: tpl.id }} label="Duplicate" />
          <InlineAction action={deleteTemplate} fields={{ id: tpl.id }} label="Delete" variant="danger" confirm={{ title: `Delete the template "${tpl.name}"?`, message: "Campaigns that used it keep their own copy of the text. This cannot be undone.", confirmLabel: "Delete template", tone: "danger" }} />
        </>} />
      {sp.saved && <div className="mb-4"><Notice tone="green">Template created.</Notice></div>}
      <TemplateEditor key={tpl.updatedAt.toISOString()} tpl={tpl} variables={variables} samples={samples} />
    </>
  );
}

export default function TemplatePage({ params, searchParams }: PageProps<"/templates/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} searchParams={searchParams as Promise<{ saved?: string }>} /></Suspense>;
}
