import { Suspense } from "react";
import { notFound } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isUuid, owned } from "@/lib/scope";
import { effectiveDailyLimit, startOfLocalDay } from "@/lib/schedule";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Card, Field, Input, Notice, PageHeader, PanelSkeleton, Stat, StatusBadge, fmtDate } from "@/components/ui";
import { deleteMailbox, sendTestEmail, setMailboxStatus, testMailbox, updateMailboxRules, updateSmtpConnection } from "../actions";
import { DnsCheck, RulesFields, SmtpFields } from "../mailbox-forms";
import { OwnerNote } from "@/components/owner";
import { feedsOf } from "@/lib/webmail/box";
import { AllMailSwitch } from "../../inbox/all-mail";

export const metadata = { title: "Mailbox" };

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; connected?: string }> }) {
  const user = await requireTool("outreach");
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const mb = await db.query.mailboxes.findFirst({ where: and(eq(t.mailboxes.id, id), owned(user, t.mailboxes.ownerId)) });
  if (!mb) notFound();
  const [today] = await db.select({ n: sql<number>`count(*)::int` }).from(t.messages)
    .where(sql`${t.messages.mailboxId} = ${mb.id} AND ${t.messages.status} = 'sent' AND ${t.messages.sentAt} >= ${startOfLocalDay(mb.timezone)}`);
  const [total] = await db.select({ n: sql<number>`count(*)::int`, b: sql<number>`count(*) FILTER (WHERE status = 'bounced')::int` }).from(t.messages).where(eq(t.messages.mailboxId, mb.id));
  const limit = effectiveDailyLimit(mb);
  const domain = mb.email.split("@")[1] || "";
  // only the mailbox's owner decides about all its mail, and sees it
  const feed = mb.ownerId === user.id ? (await feedsOf(user.id)).find((f) => f.mailboxId === mb.id) : undefined;

  return (
    <>
      <PageHeader back={{ href: "/mailboxes", label: "Mailboxes" }} title={mb.email} by={<OwnerNote viewer={user} by={[["Added by", mb.ownerId]]} />}
        description={<span className="inline-flex items-center gap-2"><StatusBadge status={mb.status} /> {mb.provider === "smtp" ? "SMTP / IMAP" : mb.provider === "gmail" ? "Gmail API (OAuth)" : "Microsoft Graph (OAuth)"}</span>}
        actions={
          <>
            <InlineAction action={testMailbox} fields={{ id: mb.id }} label="Test connection" pendingText="Testing…" />
            {mb.status === "paused"
              ? <InlineAction action={setMailboxStatus} fields={{ id: mb.id, status: "active" }} label="Resume sending" variant="primary" />
              : <InlineAction action={setMailboxStatus} fields={{ id: mb.id, status: mb.status === "error" ? "active" : "paused" }} label={mb.status === "error" ? "Retry (mark active)" : "Pause"}
                  confirm={mb.status === "error" ? undefined : { title: `Pause ${mb.email}?`, message: "This mailbox stops sending emails until you resume it.", confirmLabel: "Pause mailbox", tone: "danger" }} />}
          </>
        } />
      {sp.created && <div className="mb-4"><Notice tone="green">Mailbox saved and the login works. Check the sending rules below, then send yourself a test email.</Notice></div>}
      {sp.connected && <div className="mb-4"><Notice tone="green">Account connected. Check the sending rules below, then send yourself a test email.</Notice></div>}
      {mb.lastError && <div className="mb-4"><Notice tone="red"><strong>Last error:</strong> {mb.lastError}</Notice></div>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Sent today" value={`${today?.n ?? 0} / ${limit}`} sub={mb.warmupEnabled && limit < mb.dailyLimit ? `Warm-up - grows to ${mb.dailyLimit}` : "Daily limit"} />
        <Stat label="Sent all time" value={total?.n ?? 0} />
        <Stat label="Bounced" value={total?.b ?? 0} tone={(total?.b ?? 0) > 0 ? "bad" : "default"} />
        <Stat label="Last inbox sync" value={<span className="text-base">{fmtDate(mb.lastSyncAt)}</span>} sub={mb.provider === "smtp" && !mb.imapHost ? "IMAP not set - no reply detection" : "Replies & bounces"} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <ActionForm action={updateMailboxRules}>
            <input type="hidden" name="id" value={mb.id} />
            <Card title="Sending rules" actions={<SubmitButton size="sm">Save rules</SubmitButton>}>
              <RulesFields timezones={Intl.supportedValuesOf("timeZone")} d={mb} />
            </Card>
          </ActionForm>
          {mb.provider === "smtp" && (
            <ActionForm action={updateSmtpConnection}>
              <input type="hidden" name="id" value={mb.id} />
              <Card title="Connection" description="Saving tests the login first." actions={<SubmitButton size="sm" pendingText="Testing…">Test & save</SubmitButton>}>
                <SmtpFields editing defaults={mb} />
              </Card>
            </ActionForm>
          )}
          {mb.provider !== "smtp" && (
            <Card title="Connection">
              <p className="text-sm text-slate-600">Connected with OAuth. If access was revoked or the token expired, connect the same account again - this mailbox and its history are kept.</p>
              <a className="mt-3 inline-block text-sm font-medium text-brand-700 underline" href={`/api/oauth/${mb.provider === "gmail" ? "google" : "microsoft"}/start?hint=${encodeURIComponent(mb.email)}`}>Reconnect {mb.email}</a>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          {feed && (
            <Card title="All mail in the inbox" description="Shows every email of this Google mailbox in PitchGix, not only answers.">
              <AllMailSwitch feed={feed} />
            </Card>
          )}
          <Card title="Send a test email">
            <ActionForm action={sendTestEmail} className="space-y-3">
              <input type="hidden" name="id" value={mb.id} />
              <Field label="Send to"><Input name="to" type="email" required defaultValue={user.email} /></Field>
              <SubmitButton variant="secondary" pendingText="Sending…">Send test</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Domain health" description="SPF, DKIM and DMARC decide whether mail lands in the inbox.">
            <DnsCheck defaultDomain={domain} />
          </Card>
          <Card title="Danger zone">
            <p className="mb-3 text-sm text-slate-600">Deleting removes the mailbox and its saved login. Sent-email history stays; follow-ups that were due from this mailbox move to another mailbox of the campaign (outside the original thread).</p>
            <InlineAction action={deleteMailbox} fields={{ id: mb.id }} label="Delete mailbox" variant="danger" confirm={{ title: `Delete ${mb.email}?`, message: "PitchGix stops sending from and reading this mailbox. Its saved sign-in and the replies it received are deleted; sent-email history stays. Contacts in its campaigns continue from the campaign's other mailboxes, if it has any. This cannot be undone.", confirmLabel: "Delete mailbox", tone: "danger" }} />
          </Card>
        </div>
      </div>
    </>
  );
}

export default function MailboxPage({ params, searchParams }: PageProps<"/mailboxes/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} searchParams={searchParams as Promise<{ created?: string; connected?: string }>} /></Suspense>;
}
