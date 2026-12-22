import { Suspense } from "react";
import { desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { mailboxOptions } from "@/lib/campaign-data";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, PageHeader, PanelSkeleton, Select } from "@/components/ui";
import { createCampaign } from "../../actions";
import { CampaignFields } from "../../settings-fields";

export const metadata = { title: "Create an Email Campaign" };

async function Body() {
  const user = await requireTool("outreach");
  // the new campaign is the user's own: only their own mailboxes and templates (also for an admin)
  const [s, mailboxes, templates] = await Promise.all([
    getSettings(), mailboxOptions(user.id),
    db.select({ id: t.templates.id, name: t.templates.name }).from(t.templates).where(eq(t.templates.createdBy, user.id)).orderBy(desc(t.templates.updatedAt)),
  ]);
  return (
    <ActionForm action={createCampaign} className="space-y-6">
      <Card>
        <CampaignFields name="" mailboxes={mailboxes} mailboxIds={mailboxes.filter((m) => m.status === "active").map((m) => m.id)} settings={{
          trackOpens: s.defaultTrackOpens, trackClicks: s.defaultTrackClicks, includeUnsubscribe: s.defaultIncludeUnsubscribe,
          stopOnReply: true, stopDomainOnReply: false, stopOnAutoReply: false, skipIfInOtherCampaign: true,
        }} />
      </Card>
      <Card title="First email">
        <Field label="Start from a template (optional)" hint="You can edit everything on the next page.">
          <Select name="templateId" defaultValue=""><option value="">Blank email</option>{templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        </Field>
      </Card>
      <SubmitButton>Create campaign & write the emails</SubmitButton>
    </ActionForm>
  );
}

export default function NewCampaignPage() {
  return (
    <>
      <PageHeader title="Create an Email Campaign" back={{ href: "/campaigns/email", label: "Campaigns" }} description="Nothing is sent until you press Start." />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body /></Suspense>
    </>
  );
}
