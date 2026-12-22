import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { isAdmin, isUuid } from "@/lib/scope";
import { googleOptions, googleReady } from "@/lib/site-audit/google";
import { loadProject } from "@/lib/site-audit/run";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { SiteWizard } from "./wizard";

export const metadata = { title: "Set up a site audit" };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_site_audit");
  const sp = await searchParams;
  const id = String(sp.project ?? "");
  const p = isUuid(id) ? await loadProject(id, u) : null;
  // a finished set-up is not reopened here: its settings live on the report
  const start = p && p.settings.setupStep ? { id: p.id, domain: p.domain, startUrl: p.startUrl, settings: p.settings } : null;
  const g = start?.settings.google;
  const [ready, options] = await Promise.all([googleReady(), g ? googleOptions(g.linkId, isAdmin(u) ? null : u.id, start!.domain) : Promise.resolve(null)]);
  const notice = sp.google === "linked" ? { ok: true, text: "Google connected. Check the properties below." } : sp.google_error ? { ok: false, text: String(sp.google_error).slice(0, 300) } : null;
  return <SiteWizard start={start} google={{ ready, options, gscSite: g?.gscSite ?? "", gaProperty: g?.gaProperty ?? "", notice }} />;
}

export default function Page({ searchParams }: PageProps<"/gmb/site-audit/new">) {
  return (
    <div>
      <PageHeader back={{ href: "/gmb/site-audit", label: "Site audit" }} title={<>Set up a <BrandGradient>site audit</BrandGradient></>}
        description="Five short steps. Your answers are saved as you go, so you can finish later." />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body searchParams={searchParams} /></Suspense>
    </div>
  );
}
