import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { credits } from "@/lib/gmb/grid/credits";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { DeepWizard } from "./wizard";

export const metadata = { title: "New deep audit" };

async function Body() {
  await requireTool("gmb_deep_audit");
  const c = await credits();
  return <DeepWizard creditsLeft={c.left} initial={null} />;
}

export default function Page() {
  return (
    <div>
      <PageHeader eyebrow="GBP Audits" back={{ href: "/gmb/deep-audit", label: "Deep audits" }} title={<>New <BrandGradient>deep audit</BrandGradient></>}
        description="Five steps: the business, its keywords, how much of the map to cover, the competitors to compare, and the goal." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>
    </div>
  );
}
