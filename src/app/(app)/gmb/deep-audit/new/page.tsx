import { Suspense } from "react";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned } from "@/lib/scope";
import { UUID } from "@/lib/gmb/grid/access";
import { auditsLeft } from "@/lib/gmb/audit-credits";
import { credits } from "@/lib/gmb/grid/credits";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { DeepWizard } from "./wizard";

export const metadata = { title: "New deep audit" };

/** ?request=<id>: a lead from the audit widget, with its business and searches filled in. */
async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_deep_audit");
  const sp = await searchParams;
  const id = typeof sp.request === "string" && UUID.test(sp.request) ? sp.request : null;
  const [c, audits, [lead]] = await Promise.all([
    credits(u.id), auditsLeft(u.id),
    id ? db.select({ business: t.auditRequests.business, options: t.auditRequests.options }).from(t.auditRequests).where(and(eq(t.auditRequests.id, id), owned(u, t.auditRequests.ownerId))) : Promise.resolve([]),
  ]);
  return <DeepWizard creditsLeft={c.left} auditsLeft={audits} initial={lead?.business ?? null} initialKeywords={lead?.options.keywords ?? []} />;
}

export default function Page({ searchParams }: PageProps<"/gmb/deep-audit/new">) {
  return (
    <div>
      <PageHeader eyebrow="GBP Audits" back={{ href: "/gmb/deep-audit", label: "Deep audits" }} title={<>New <BrandGradient>deep audit</BrandGradient></>}
        description="Five steps: the business, its keywords, how much of the map to cover, the competitors to compare, and the goal." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams} /></Suspense>
    </div>
  );
}
