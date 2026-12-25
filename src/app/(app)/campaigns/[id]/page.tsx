import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import type { EnrollmentStatus } from "@/db/schema";
import { requireTool } from "@/lib/auth";
import { orderSql, readSort, sortParams } from "@/lib/sort";
import { getSettings } from "@/lib/settings";
import { isPublicBase, trackingBase } from "@/lib/tracking";
import { dailySeries, recentActivity, totals } from "@/lib/stats";
import { editorVariables, previewSamples } from "@/lib/preview-data";
import { campaignOwner, mailboxOptions } from "@/lib/campaign-data";
import { isUuid, owned } from "@/lib/scope";
import { engineHealthy, engineState } from "@/lib/engine/tick";
import { ActionForm, InlineAction, SelectAllBox, SubmitButton } from "@/components/forms";
import { DailyBars } from "@/components/bar-chart";
import { ActivityList } from "@/components/activity";
import { Card, EmptyState, Field, Notice, PageHeader, PanelSkeleton, Select, SortTh, Stat, StatusBadge, Table, Td, Th, buttonClass, cx, fmtDate, pct } from "@/components/ui";
import { addContactsFromList, deleteCampaign, duplicateCampaign, enrollmentBulk, setCampaignStatus, updateCampaign } from "../actions";
import { CampaignFields } from "../settings-fields";
import { SequenceEditor } from "../sequence-editor";
import { OwnerNote } from "@/components/owner";
import { PersonCard } from "@/components/person-card";

export const metadata = { title: "Campaign" };
const TABS = ["overview", "sequence", "contacts", "settings"] as const;
type Tab = (typeof TABS)[number];
type SP = { tab?: string; status?: string; page?: string; sort?: string; dir?: string };
const ENR_SORT = { email: t.contacts.email, status: t.enrollments.status, progress: t.enrollments.nextStep, next: t.enrollments.nextSendAt, mailbox: t.mailboxes.email, added: t.enrollments.createdAt };
type Campaign = typeof t.campaigns.$inferSelect;

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const c = await db.query.campaigns.findFirst({ where: and(eq(t.campaigns.id, id), owned(user, t.campaigns.ownerId)) });
  if (!c) notFound();
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab || "") ? (sp.tab as Tab) : "overview";
  const [stepCount, [{ active }], engine, settings] = await Promise.all([
    db.$count(t.campaignSteps, eq(t.campaignSteps.campaignId, id)),
    db.select({ active: sql<number>`count(*)::int` }).from(t.enrollments).where(and(eq(t.enrollments.campaignId, id), eq(t.enrollments.status, "active"))),
    engineState(), getSettings(),
  ]);
  const trackingLocal = !isPublicBase(trackingBase(settings.trackingBaseUrl));

  return (
    <>
      <PageHeader back={{ href: "/campaigns", label: "Campaigns" }} title={c.name} by={<OwnerNote viewer={user} by={[["Added by", c.ownerId]]} />}
        description={<span className="inline-flex items-center gap-2"><StatusBadge status={c.status} /> {stepCount} email{stepCount === 1 ? "" : "s"} in the sequence · {active} contacts in progress</span>}
        actions={<>
          {c.status === "active"
            ? <InlineAction action={setCampaignStatus} fields={{ id, status: "paused" }} label="Pause"
                confirm={{ title: `Pause "${c.name}"?`, message: "No more emails or follow-ups go out from this campaign until you resume it.", confirmLabel: "Pause campaign", tone: "danger" }} />
            : <InlineAction action={setCampaignStatus} fields={{ id, status: "active" }} variant="primary" pendingText="Checking…"
                label={c.status === "draft" ? "Start campaign" : "Resume"} confirm={c.status === "draft" ? { title: "Start this campaign?", message: "Emails start going out within a few minutes, from the selected mailboxes, inside their sending hours and daily limits.", confirmLabel: "Start sending", tone: "primary" } : undefined} />}
          <InlineAction action={duplicateCampaign} fields={{ id }} label="Duplicate" />
          <InlineAction action={deleteCampaign} fields={{ id }} label="Delete" variant="danger" confirm={{ title: `Delete "${c.name}"?`, message: "Its queue of unsent emails is removed. Sent-email history and stats stay on the contacts. This cannot be undone.", confirmLabel: "Delete campaign", tone: "danger" }} />
        </>} />
      {c.status === "active" && !engineHealthy(engine) && <div className="mb-4"><Notice tone="red">The sending engine has not run in the last 10 minutes{engine.lastTickAt ? ` (last run ${new Date(engine.lastTickAt).toLocaleString("en-GB", { timeZone: settings.timezone })})` : ""}, so nothing is being sent or synced. Check the cron job in <Link className="underline" href="/settings">Settings</Link>, or run <code>npm run worker</code> on a server.</Notice></div>}
      {c.status !== "completed" && trackingLocal && (c.settings.trackOpens || c.settings.trackClicks) && (
        <div className="mb-4"><Notice tone="blue">No-domain mode: this app has no public address yet, so emails go out without open/click tracking and people unsubscribe by replying. Replies and bounces are still tracked. <Link className="underline" href="/settings">Settings</Link></Notice></div>
      )}
      <nav className="mb-6 flex gap-1 border-b border-slate-200">
        {TABS.map((x) => (
          <Link key={x} href={`/campaigns/${id}?tab=${x}`}
            className={cx("-mb-px border-b-2 px-4 py-2 text-sm font-medium capitalize", tab === x ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}>{x}</Link>
        ))}
      </nav>
      {tab === "overview" && <Overview c={c} />}
      {tab === "sequence" && <Sequence c={c} userEmail={user.email} />}
      {tab === "contacts" && <Contacts c={c} sp={sp} />}
      {tab === "settings" && <SettingsTab c={c} />}
    </>
  );
}

async function Overview({ c }: { c: Campaign }) {
  const [tt, series, activity, byStatus, perStep] = await Promise.all([
    totals({ campaignId: c.id }), dailySeries(30, c.id), recentActivity(15, c.id),
    db.select({ status: t.enrollments.status, n: sql<number>`count(*)::int` }).from(t.enrollments).where(eq(t.enrollments.campaignId, c.id)).groupBy(t.enrollments.status),
    db.execute<{ position: number; subject: string; sent: number; opened: number; clicked: number; replied: number; bounced: number }>(sql`
      SELECT s.position, s.subject, count(m.id)::int AS sent,
        count(m.id) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.message_id = m.id AND e.type = 'open' AND NOT e.is_bot))::int AS opened,
        count(m.id) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.message_id = m.id AND e.type = 'click' AND NOT e.is_bot))::int AS clicked,
        count(m.id) FILTER (WHERE m.replied_at IS NOT NULL)::int AS replied,
        count(m.id) FILTER (WHERE m.status = 'bounced')::int AS bounced
      FROM campaign_steps s LEFT JOIN messages m ON m.campaign_id = s.campaign_id AND m.step_position = s.position AND m.status <> 'failed'
      WHERE s.campaign_id = ${c.id} GROUP BY s.position, s.subject ORDER BY s.position`),
  ]);
  const total = byStatus.reduce((a, b) => a + b.n, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Sent" value={tt.sent} />
        <Stat label="Opened" value={pct(tt.opened, tt.sent)} sub={`${tt.opened} · ${tt.openedAny - tt.opened} bot/pre-load not counted`} />
        <Stat label="Clicked" value={pct(tt.clicked, tt.sent)} sub={`${tt.clicked} · ${tt.clickedAny - tt.clicked} scanner not counted`} />
        <Stat label="Replied" value={pct(tt.replied, tt.sent)} sub={`${tt.replied} emails`} tone="good" />
        <Stat label="Bounced" value={pct(tt.bounced, tt.sent)} sub={`${tt.bounced} emails`} tone={tt.sent && tt.bounced / tt.sent > 0.03 ? "bad" : "default"} />
        <Stat label="Unsubscribed" value={tt.unsubscribed} />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Per email" padded={false} className="xl:col-span-2">
          <Table>
            <thead><tr><Th>Step</Th><Th className="text-right">Sent</Th><Th className="text-right">Opened</Th><Th className="text-right">Clicked</Th><Th className="text-right">Replied</Th><Th className="text-right">Bounced</Th></tr></thead>
            <tbody>
              {perStep.rows.map((s) => (
                <tr key={s.position}>
                  <Td><span className="font-medium text-slate-800">{s.position === 0 ? "Email 1" : `Follow-up ${s.position}`}</span><span className="block max-w-xs truncate text-xs text-slate-500">{s.subject || "Re: (same thread)"}</span></Td>
                  <Td className="text-right tabular-nums">{s.sent}</Td>
                  <Td className="text-right tabular-nums">{pct(s.opened, s.sent)}</Td>
                  <Td className="text-right tabular-nums">{pct(s.clicked, s.sent)}</Td>
                  <Td className="text-right tabular-nums">{s.replied}</Td>
                  <Td className="text-right tabular-nums">{s.bounced}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card title="Contacts" description={`${total} in this campaign`}>
          {total === 0 ? <p className="text-sm text-slate-500">None yet - add a list in the Contacts tab.</p> : (
            <ul className="space-y-2 text-sm">
              {byStatus.sort((a, b) => b.n - a.n).map((s) => (
                <li key={s.status} className="flex items-center justify-between">
                  <Link href={`/campaigns/${c.id}?tab=contacts&status=${s.status}`}><StatusBadge status={s.status} /></Link>
                  <span className="tabular-nums text-slate-700">{s.n}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card title="Emails sent per day" description="Last 30 days.">
        <DailyBars label="Emails sent" data={series.map((d) => ({ day: d.day, value: d.sent }))} />
      </Card>
      <Card title="Recent activity" padded={false}><ActivityList rows={activity} /></Card>
    </div>
  );
}

async function Sequence({ c, userEmail }: { c: Campaign; userEmail: string }) {
  // templates, mailboxes and contacts offered here are the campaign owner's (also when an admin looks)
  const owner = campaignOwner(c);
  const [steps, variables, templates, mailboxes, enr] = await Promise.all([
    db.select().from(t.campaignSteps).where(eq(t.campaignSteps.campaignId, c.id)).orderBy(asc(t.campaignSteps.position)),
    editorVariables(owner),
    db.select({ id: t.templates.id, name: t.templates.name, subject: t.templates.subject, bodyHtml: t.templates.bodyHtml }).from(t.templates).where(owned(owner, t.templates.createdBy)).orderBy(t.templates.name),
    c.mailboxIds.length ? db.select().from(t.mailboxes).where(and(inArray(t.mailboxes.id, c.mailboxIds), owned(owner, t.mailboxes.ownerId))) : Promise.resolve([]),
    db.select({ id: t.enrollments.id, contactId: t.enrollments.contactId, email: t.contacts.email }).from(t.enrollments)
      .innerJoin(t.contacts, eq(t.contacts.id, t.enrollments.contactId)).where(eq(t.enrollments.campaignId, c.id)).orderBy(asc(t.enrollments.createdAt)).limit(20),
  ]);
  const sender = mailboxes[0] ? { name: mailboxes[0].fromName, email: mailboxes[0].email } : {};
  const samples = await previewSamples(owner, sender, enr.length
    ? { contactIds: enr.slice(0, 10).map((e) => e.contactId), seeds: Object.fromEntries(enr.map((e) => [e.contactId, e.id])) }
    : { limit: 5 });
  return (
    <SequenceEditor key={c.id} campaignId={c.id} initial={steps.map(({ delayMinutes, subject, bodyHtml }) => ({ delayMinutes, subject, bodyHtml }))}
      variables={variables} samples={samples} templates={templates} defaultTo={userEmail}
      mailboxes={mailboxes.map((m) => ({ id: m.id, email: m.email }))} testContacts={enr.map((e) => ({ id: e.contactId, email: e.email }))} />
  );
}

const PAGE = 50;
async function Contacts({ c, sp }: { c: Campaign; sp: SP }) {
  const page = Math.max(1, Number(sp.page) || 1);
  const conds: SQL[] = [eq(t.enrollments.campaignId, c.id)];
  if (sp.status) conds.push(eq(t.enrollments.status, sp.status as EnrollmentStatus));
  const where = and(...conds);
  const s = readSort(`/campaigns/${c.id}`, { ...sp, tab: "contacts" }, Object.keys(ENR_SORT), "added");
  const [rows, [{ n }], lists, steps] = await Promise.all([
    db.select({ e: t.enrollments, email: t.contacts.email, contactId: t.contacts.id, mailbox: t.mailboxes.email }).from(t.enrollments)
      .innerJoin(t.contacts, eq(t.contacts.id, t.enrollments.contactId)).leftJoin(t.mailboxes, eq(t.mailboxes.id, t.enrollments.mailboxId))
      .where(where).orderBy(orderSql(ENR_SORT[s.key as keyof typeof ENR_SORT], s.dir), desc(t.enrollments.id)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ n: sql<number>`count(*)::int` }).from(t.enrollments).where(where),
    // only the campaign owner's lists can be added (also when an admin looks)
    db.execute<{ id: string; name: string; n: number }>(sql`SELECT l.id, l.name, count(lc.contact_id)::int AS n FROM lists l LEFT JOIN list_contacts lc ON lc.list_id = l.id WHERE l.created_by = ${campaignOwner(c).id} GROUP BY l.id ORDER BY l.name`),
    db.$count(t.campaignSteps, eq(t.campaignSteps.campaignId, c.id)),
  ]);
  const qs = (p: number) => `/campaigns/${c.id}?${new URLSearchParams({ tab: "contacts", ...(sp.status ? { status: sp.status } : {}), ...sortParams(s), page: String(p) })}`;
  return (
    <div className="space-y-6">
      <Card title="Add contacts from a list" description={c.settings.skipIfInOtherCampaign ? "Unsubscribed, bounced, do-not-contact and contacts active in another campaign are skipped." : "Unsubscribed, bounced and do-not-contact contacts are skipped."}>
        {lists.rows.length === 0 ? <p className="text-sm text-slate-500">No lists yet. <Link href="/contacts/import" className="text-brand-700 underline">Import contacts</Link> first.</p> : (
          <ActionForm action={addContactsFromList} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="id" value={c.id} />
            <Field label="List"><Select name="listId" className="w-72">{lists.rows.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.n})</option>)}</Select></Field>
            <SubmitButton pendingText="Adding…">Add to campaign</SubmitButton>
          </ActionForm>
        )}
      </Card>
      <Card padded={false} title="Contacts in this campaign" description={`${n}${sp.status ? ` ${sp.status}` : ""}`}
        actions={
          <Form action={`/campaigns/${c.id}`} className="flex items-center gap-2">
            <input type="hidden" name="tab" value="contacts" />
            <Select name="status" defaultValue={sp.status || ""} className="h-8 w-36 text-xs">
              <option value="">All statuses</option>
              {["active", "completed", "replied", "bounced", "unsubscribed", "stopped", "failed", "skipped"].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
            <button className={buttonClass("secondary", "sm")}>Filter</button>
          </Form>
        }>
        {rows.length === 0 ? <EmptyState title="No contacts here" description="Add a list above." /> : (
          <ActionForm action={enrollmentBulk} confirm={{ title: "Apply to {count} selected contacts?", message: "\"{op}\" will be applied to the {count} selected contacts in this campaign.", confirmLabel: "Apply", dangerOps: ["stop", "remove"] }}>
            <input type="hidden" name="id" value={c.id} />
            <div className="pgx-bulk flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
              <SelectAllBox />
              <Select name="op" className="h-8 w-56 text-xs" defaultValue="stop">
                <option value="stop">Stop (no more emails)</option>
                <option value="resume">Resume stopped / failed</option>
                <option value="remove">Remove from campaign</option>
              </Select>
              <SubmitButton size="sm" variant="secondary" pendingText="Working…">Apply to selected</SubmitButton>
            </div>
            <Table id="campaign-contacts">
              <thead><tr><Th className="w-8" /><SortTh k="email" s={s}>Contact</SortTh><SortTh k="status" s={s}>Status</SortTh><SortTh k="progress" s={s} first="desc">Progress</SortTh><SortTh k="next" s={s}>Next email</SortTh><SortTh k="mailbox" s={s}>Mailbox</SortTh></tr></thead>
              <tbody>
                {rows.map(({ e, email, contactId, mailbox }) => (
                  <tr key={e.id}>
                    <Td><input type="checkbox" name="ids" value={e.id} aria-label={`Select ${email}`} /></Td>
                    <Td><PersonCard kind="contact" id={contactId} name={email} href={`/contacts/${contactId}`} className="font-medium text-slate-900 hover:text-brand-700" /></Td>
                    <Td><StatusBadge status={e.status} />{e.statusReason && <span className="mt-1 block max-w-xs text-xs text-slate-500">{e.statusReason}</span>}</Td>
                    <Td className="text-xs tabular-nums">{Math.min(e.nextStep, steps)} / {steps} sent</Td>
                    <Td className="text-xs">{e.status === "active" ? (e.nextSendAt ? fmtDate(e.nextSendAt) : "-") : "-"}</Td>
                    <Td className="text-xs text-slate-500">{mailbox || "-"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </ActionForm>
        )}
        {n > PAGE && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
            <span className="text-slate-500">Page {page} of {Math.ceil(n / PAGE)}</span>
            <div className="flex gap-2">
              {page > 1 && <Link className={buttonClass("secondary", "sm")} href={qs(page - 1)}>Previous</Link>}
              {page * PAGE < n && <Link className={buttonClass("secondary", "sm")} href={qs(page + 1)}>Next</Link>}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

async function SettingsTab({ c }: { c: Campaign }) {
  const mailboxes = await mailboxOptions(c.ownerId);
  return (
    <ActionForm action={updateCampaign} className="space-y-4">
      <input type="hidden" name="id" value={c.id} />
      <Card><CampaignFields name={c.name} mailboxIds={c.mailboxIds} settings={c.settings} mailboxes={mailboxes} /></Card>
      <SubmitButton>Save settings</SubmitButton>
    </ActionForm>
  );
}

export default function CampaignPage({ params, searchParams }: PageProps<"/campaigns/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} searchParams={searchParams as Promise<SP>} /></Suspense>;
}
