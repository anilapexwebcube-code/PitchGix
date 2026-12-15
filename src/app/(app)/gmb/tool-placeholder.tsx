import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { toolOf, type ToolKey } from "@/lib/tools";
import { Badge, Card, LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { Icon } from "@/components/icons";

async function Body({ tool }: { tool: ToolKey }) {
  await requireTool(tool);
  const x = toolOf(tool);
  return (
    <Card>
      <div className="flex flex-col items-start gap-4 py-6 sm:flex-row sm:items-center">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Icon name={x.icon} size={22} /></span>
        <div className="flex-1">
          <p className="font-semibold text-slate-900">{x.status === "planned" ? "This tool is planned" : "This tool is being built"}</p>
          <p className="mt-1 max-w-prose text-sm text-slate-600">
            Your team already has access, so it will appear here as soon as it is ready. Nothing needs to be set up on your side.
          </p>
        </div>
        <LinkButton href="/gmb" variant="secondary">All GMB tools</LinkButton>
      </div>
    </Card>
  );
}

/** Page for a GMB tool that is not built yet: checks access, then says it is coming. */
export function ToolPlaceholder({ tool }: { tool: ToolKey }) {
  const x = toolOf(tool);
  return (
    <>
      <PageHeader eyebrow="GMB tools" title={x.label} description={x.description}
        actions={<Badge tone="amber">{x.status === "planned" ? "Planned" : "Being built"}</Badge>} />
      <Suspense fallback={<PanelSkeleton rows={3} />}><Body tool={tool} /></Suspense>
    </>
  );
}
