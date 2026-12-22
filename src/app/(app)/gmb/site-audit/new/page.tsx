import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { isUuid } from "@/lib/scope";
import { loadProject } from "@/lib/site-audit/run";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { SiteWizard } from "./wizard";

export const metadata = { title: "Set up a site audit" };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_site_audit");
  const id = String((await searchParams).project ?? "");
  const p = isUuid(id) ? await loadProject(id, u) : null;
  // a finished set-up is not reopened here: its settings live on the report
  const start = p && p.settings.setupStep ? { id: p.id, domain: p.domain, startUrl: p.startUrl, settings: p.settings } : null;
  return <SiteWizard start={start} />;
}

export default function Page({ searchParams }: PageProps<"/gmb/site-audit/new">) {
  return (
    <div>
      <PageHeader back={{ href: "/gmb/site-audit", label: "Site audit" }} title={<>Set up a <BrandGradient>site audit</BrandGradient></>}
        description="Four short steps. Your answers are saved as you go, so you can finish later." />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body searchParams={searchParams} /></Suspense>
    </div>
  );
}
