import { Suspense } from "react";
import { SuspensionChecker, WhatWeCheck } from "@/components/gmb/suspension-checker";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { ToolRuns } from "@/components/activity-log";
import { requireTool } from "@/lib/auth";

export const metadata = { title: "Suspension check" };

async function ToolPage() {
  await requireTool("gmb_suspension_check");
  return (
    <SuspensionChecker page="app" useExtension idle={
      <section aria-labelledby="what-we-check" className="pt-2">
        <h2 id="what-we-check" className="mb-3 text-[0.9375rem] font-semibold text-slate-900">What the check looks at</h2>
        <WhatWeCheck />
      </section>
    } />
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/suspension-check">) {
  return (
    <>
      <PageHeader
        eyebrow="GMB tools"
        title={<>Business Profile <BrandGradient>suspension check</BrandGradient></>}
        description="Check a Google listing against Google's suspension rules: a risk score, a verdict for each rule with its source, and the fix and appeal steps."
      />
      <Suspense fallback={<PanelSkeleton rows={5} />}><ToolPage /></Suspense>
      <Suspense fallback={null}><ToolRuns action="tool.suspension_check" path="/gmb/suspension-check" searchParams={searchParams} /></Suspense>
    </>
  );
}
