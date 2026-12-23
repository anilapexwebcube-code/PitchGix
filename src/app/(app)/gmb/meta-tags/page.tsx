import { Suspense } from "react";
import { MetaTagGenerator } from "@/components/gmb/meta-tag-generator";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { ToolRuns } from "@/components/activity-log";
import { requireTool } from "@/lib/auth";

export const metadata = { title: "AI meta tag generator" };

async function ToolPage() {
  await requireTool("gmb_meta_tags");
  return <MetaTagGenerator />;
}

export default function Page({ searchParams }: PageProps<"/gmb/meta-tags">) {
  return (
    <>
      <PageHeader
        eyebrow="GMB tools"
        title={<><BrandGradient>AI</BrandGradient> meta tag generator</>}
        description="Analyze a public webpage, check its existing SEO metadata, and generate three title tag and meta description options."
      />
      <Suspense fallback={<PanelSkeleton rows={5} />}><ToolPage /></Suspense>
      <Suspense fallback={null}><ToolRuns action="tool.meta_tags" path="/gmb/meta-tags" searchParams={searchParams} /></Suspense>
    </>
  );
}
