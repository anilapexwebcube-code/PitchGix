import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { MetaTagGenerator } from "./meta-tag-generator";

export const metadata = { title: "AI meta tag generator" };

async function Body() {
  await requireTool("gmb_meta_tags");
  return (
    <>
      <PageHeader
        eyebrow="GMB tools"
        title="AI meta tag generator"
        description="Read a live webpage, then create search-ready titles and descriptions that fit Google's recommended lengths."
      />
      <MetaTagGenerator />
    </>
  );
}

export default function Page() {
  return <Suspense fallback={<PanelSkeleton rows={5} />}><Body /></Suspense>;
}
