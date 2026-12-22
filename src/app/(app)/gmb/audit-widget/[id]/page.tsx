import { Suspense } from "react";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { env } from "@/lib/env";
import { owned } from "@/lib/scope";
import { UUID } from "@/lib/gmb/grid/access";
import { InlineAction } from "@/components/forms";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { deleteWidget, newWidgetKey } from "../actions";
import { WidgetSettingsForm } from "./settings";

export const metadata = { title: "Audit widget settings" };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireTool("gmb_audit_widget");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [w] = await db.select().from(t.auditWidgets).where(and(eq(t.auditWidgets.id, id), owned(u, t.auditWidgets.ownerId)));
  if (!w) notFound();
  const boxes = await db.select({ id: t.mailboxes.id, email: t.mailboxes.email, status: t.mailboxes.status }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, w.ownerId));
  return (
    <div>
      <PageHeader eyebrow="Audit widget" back={{ href: "/gmb/audit-widget", label: "Audit widget" }} title={<BrandGradient>{w.name}</BrandGradient>}
        description="Set how the form looks and what happens with each request, then paste the code on your website."
        actions={
          <div className="flex flex-wrap gap-2">
            <InlineAction action={newWidgetKey} fields={{ id }} label="New code"
              confirm={{ title: "Make a new code?", message: "The code on your website stops working at once. Paste the new code there afterwards.", confirmLabel: "Make a new code" }} />
            <InlineAction action={deleteWidget} fields={{ id }} label="Delete" variant="danger"
              confirm={{ title: "Delete this form?", message: "The form stops working on your website and its requests are deleted. The businesses and audits stay.", confirmLabel: "Delete", tone: "danger" }} />
          </div>
        } />
      <WidgetSettingsForm id={w.id} origin={env.appUrl.replace(/\/$/, "")} publicKey={w.publicKey} mailboxes={boxes}
        initial={{
          name: w.name, active: w.active, mode: w.mode, dailyLimit: w.dailyLimit, brandName: w.brandName, brandColor: w.brandColor, logoUrl: w.logoUrl,
          heading: w.heading, intro: w.intro, buttonText: w.buttonText, thanksText: w.thanksText, askPhone: w.askPhone, allowedSites: w.allowedSites, mailboxId: w.mailboxId,
        }} />
    </div>
  );
}

export default function Page({ params }: PageProps<"/gmb/audit-widget/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} /></Suspense>;
}
