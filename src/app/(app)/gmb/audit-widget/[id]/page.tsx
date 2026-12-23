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
import { OwnerNote } from "@/components/owner";
import { deleteWidget, newWidgetKey } from "../actions";
import { WidgetSettingsForm } from "./settings";

export const metadata = { title: "Audit widget settings" };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireTool("gmb_audit_widget");
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !UUID.test(id)) notFound();
  const [w] = isNew ? [null] : await db.select().from(t.auditWidgets).where(and(eq(t.auditWidgets.id, id), owned(u, t.auditWidgets.ownerId)));
  if (!isNew && !w) notFound();
  const ownerId = w?.ownerId ?? u.id;
  const boxes = await db.select({ id: t.mailboxes.id, email: t.mailboxes.email, status: t.mailboxes.status, fromName: t.mailboxes.fromName }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, ownerId));
  const origin = env.appUrl.replace(/\/$/, "");
  return (
    <div>
      <PageHeader eyebrow="Audit widget" by={w && <OwnerNote viewer={u} by={[["Added by", w.ownerId]]} />} back={{ href: "/gmb/audit-widget", label: "Audit widget" }} title={w ? <BrandGradient>{w.name}</BrandGradient> : <>New <BrandGradient>audit form</BrandGradient></>}
        description="Set the limits, what happens with each request and the look, then put the link or the code on your website."
        actions={w && (
          <div className="flex flex-wrap gap-2">
            <InlineAction action={newWidgetKey} fields={{ id: w.id }} label="New code"
              confirm={{ title: "Make a new code?", message: "The link and the code on your website stop working at once. Paste the new ones there afterwards.", confirmLabel: "Make a new code" }} />
            <InlineAction action={deleteWidget} fields={{ id: w.id }} label="Delete" variant="danger"
              confirm={{ title: "Delete this form?", message: "The form stops working on your website and its requests are deleted. The businesses and audits stay.", confirmLabel: "Delete", tone: "danger" }} />
          </div>
        )} />
      <WidgetSettingsForm id={w?.id ?? null} origin={origin} publicKey={w?.publicKey ?? null} mailboxes={boxes}
        initial={w ? {
          name: w.name, active: w.active, approvalMode: w.approvalMode, dailyLimit: w.dailyLimit, autoDailyMax: w.autoDailyMax, autoSendReport: w.autoSendReport,
          notifyOwner: w.notifyOwner, brandName: w.brandName, brandColor: w.brandColor, logoUrl: w.logoUrl, allowedSites: w.allowedSites, mailboxId: w.mailboxId,
        } : {
          name: "Home page", active: true, approvalMode: "manual", dailyLimit: 50, autoDailyMax: 10, autoSendReport: true, notifyOwner: true,
          brandName: boxes.find((b) => b.status === "active")?.fromName ?? "", brandColor: "#7c3aed", logoUrl: "", allowedSites: [], mailboxId: boxes.find((b) => b.status === "active")?.id ?? null,
        }} />
    </div>
  );
}

export default function Page({ params }: PageProps<"/gmb/audit-widget/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} /></Suspense>;
}
