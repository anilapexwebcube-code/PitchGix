import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { editorVariables, previewSamples } from "@/lib/preview-data";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { TemplateEditor } from "../template-editor";

export const metadata = { title: "New template" };

const STARTER = `<p>Hi {{first_name|there}},</p><p>{I came across|I was reading} {{company|your site}} and liked your recent posts.</p><p>I'd love to contribute a guest post written for your readers. Would you be open to it? If you have guidelines or a price for sponsored posts, please share them.</p><p>Thanks,<br>{{sender_first_name}}</p>`;

async function Body() {
  const user = await requireTool("outreach");
  const [variables, samples] = await Promise.all([editorVariables(user), previewSamples(user, { name: user.name, email: user.email })]);
  return <TemplateEditor variables={variables} samples={samples} tpl={{ id: "", name: "", subject: "{Guest post|Collaboration} idea for {{domain}}", bodyHtml: STARTER }} />;
}

export default function NewTemplatePage() {
  return (
    <>
      <PageHeader title="New template" back={{ href: "/templates", label: "Templates" }} description="A starter pitch is filled in - edit it freely." />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body /></Suspense>
    </>
  );
}
