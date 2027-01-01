import { Suspense } from "react";
import { sql } from "drizzle-orm";
import { databaseTls, db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { env } from "@/lib/env";
import { redirectUri } from "@/lib/mail/oauth";
import { isPublicBase, trackingBase } from "@/lib/tracking";
import { engineHealthy, engineState } from "@/lib/engine/tick";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Badge, Card, Check, Field, Input, Notice, PageHeader, PanelSkeleton, Select, Textarea } from "@/components/ui";
import { saveAi, saveGeneral, saveGridCredits, saveOAuth, savePagespeed, saveSecurity, saveTracking } from "./actions";
import { LinkBuildingCard } from "./link-building-card";
import { ScrollToHash } from "./scroll-to-hash";
import { AI_MODEL, AI_PRICE, IMAGE_MODEL, aiCost } from "@/lib/ai";
import { Then } from "@/components/icons";

export const metadata = { title: "Settings" };

async function Body() {
  const u = await requireUser();
  if (u.role !== "admin") return <Notice tone="amber">Only an admin can change settings.</Notice>;
  const s = await getSettings();
  const appUrl = env.appUrl;
  const byModel = (await db.execute<{ model: string; n: number; input: number; output: number }>(sql`
    SELECT model, count(*)::int AS n, coalesce(sum(input_tokens), 0)::int AS input, coalesce(sum(output_tokens), 0)::int AS output
    FROM ai_usage WHERE created_at >= date_trunc('month', now()) GROUP BY model`)).rows;
  const usage = byModel.reduce((a, r) => ({ n: a.n + r.n, input: a.input + r.input, output: a.output + r.output, cost: a.cost + aiCost(r.input, r.output, r.model) }), { n: 0, input: 0, output: 0, cost: 0 });
  const localOnly = !isPublicBase(trackingBase(s.trackingBaseUrl));
  const counts = await db.select({
    members: sql<number>`count(*) filter (where ${t.users.active})::int`,
    without: sql<number>`count(*) filter (where ${t.users.active} and ${t.users.totpEnabledAt} is null)::int`,
  }).from(t.users);
  const { members, without } = counts[0] ?? { members: 0, without: 0 };
  const engine = await engineState();
  const healthy = engineHealthy(engine);
  return (
    <div className="space-y-6">
      <Card title="Sending engine" description="Sends due emails, checks inboxes for replies and bounces, and finishes completed campaigns.">
        <div className="space-y-3 text-sm">
          <Notice tone={healthy ? "green" : engine.lastTickAt ? "red" : "amber"}>
            {engine.lastTickAt
              ? <>Last run: <b>{new Date(engine.lastTickAt).toLocaleString("en-GB", { timeZone: s.timezone })}</b> ({engine.lastSource}) - {engine.lastSummary}{engine.lastError ? <> - error: {engine.lastError}</> : null}{!healthy && " - no run in the last 10 minutes."}</>
              : "The engine has not run yet."}
          </Notice>
          <p className="text-slate-600">On a server, run <code>npm run worker</code>. On Vercel (or any serverless host), a free cron service such as cron-job.org calls this address every 2-5 minutes:</p>
          <code className="block break-all rounded-md bg-slate-100 px-3 py-2 text-xs">{appUrl}/api/cron?key=&lt;CRON_SECRET&gt;</code>
          <p className="text-xs text-slate-500">CRON_SECRET is the environment variable set on the host. Keep the full address private.</p>
        </div>
      </Card>
      <ActionForm action={saveSecurity}>
        <Card title="Security" actions={<SubmitButton size="sm">Save</SubmitButton>}>
          <div className="space-y-3">
            {databaseTls() === "unverified" && (
              <Notice tone="amber">
                <b>The database certificate is not checked.</b> The connection is encrypted, but the app cannot tell a fake database server from the real one.
                In Supabase, download the certificate under Database settings <Then /> SSL Configuration. Put its text in the environment variable <code>DATABASE_CA</code> on the host, then redeploy.
              </Notice>
            )}
            <Check name="require2fa" defaultChecked={s.require2fa} label="Require two-step sign-in for everyone"
              description={`Each user must set up an authenticator app before they can use PitchGix. Active users without it now: ${without} of ${members}.`} />
            <p className="text-xs text-slate-500">
              Always on: passwords hashed with bcrypt; mailbox passwords, tokens and OAuth secrets encrypted with AES-256-GCM;
              accounts lock for 15 minutes after 5 wrong passwords or codes; sessions end after 24 hours idle or 7 days;
              every sign-in and failed sign-in is in the audit log on Team.
            </p>
          </div>
        </Card>
      </ActionForm>
      <ActionForm action={saveGeneral}>
        <Card title="General" actions={<SubmitButton size="sm">Save</SubmitButton>}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="App name" hint="Shown in the sidebar, on the sign-in page and in browser tabs."><Input name="appName" defaultValue={s.appName} /></Field>
            <Field label="Default timezone" hint="Used for new mailboxes.">
              <Select name="timezone" defaultValue={s.timezone}>{Intl.supportedValuesOf("timeZone").map((z) => <option key={z}>{z}</option>)}</Select>
            </Field>
            <Field label="Company name (email footer)" hint="Also after &quot;Prepared by&quot; on client reports, unless the sender set their own name under Report branding in their profile."><Input name="companyName" defaultValue={s.companyName} /></Field>
            <Field label="Company postal address (email footer)" hint="US CAN-SPAM rules require a valid postal address in commercial email."><Input name="companyAddress" defaultValue={s.companyAddress} /></Field>
          </div>
        </Card>
      </ActionForm>

      <ActionForm action={saveTracking}>
        <Card title="Tracking & unsubscribe" actions={<SubmitButton size="sm">Save</SubmitButton>}>
          <div className="space-y-5">
            {localOnly && (
              <Notice tone="blue">
                <b>No-domain mode.</b> The app address <code>{s.trackingBaseUrl || appUrl}</code> cannot be reached from the internet, so emails go out
                without open/click tracking and without links to this app. Unsubscribe works by reply instead: the footer asks people to reply
                &quot;unsubscribe&quot;, a <code>mailto:</code> List-Unsubscribe header is added, and such replies put the contact on the do-not-contact list.
                Replies, bounces and stop-requests are still tracked. Set a public address below to turn tracking on.
              </Notice>
            )}
            <Field label="Tracking domain" hint={`Public https address of this app, e.g. https://track.yourdomain.com (a CNAME to your server). Empty = APP_URL (${appUrl}).`}>
              <Input name="trackingBaseUrl" defaultValue={s.trackingBaseUrl} placeholder="https://track.yourdomain.com" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Check name="defaultTrackOpens" label="Track opens (new campaigns)" description="Adds a 1×1 image. Some apps block images (missed opens) or pre-load them (false opens)." defaultChecked={s.defaultTrackOpens} />
              <Check name="defaultTrackClicks" label="Track link clicks (new campaigns)" description="Links go through your tracking domain, then to the real page." defaultChecked={s.defaultTrackClicks} />
              <Check name="defaultIncludeUnsubscribe" label="Unsubscribe link (new campaigns)" description="Adds the footer below with your company address." defaultChecked={s.defaultIncludeUnsubscribe} />
              <Check name="addListUnsubscribeHeader" label="List-Unsubscribe header" description="Lets mail apps show their own Unsubscribe button. With a public address it is one-click (RFC 8058, as Gmail asks of bulk senders); without one it is a mailto: address." defaultChecked={s.addListUnsubscribeHeader} />
            </div>
            <Field label="How people unsubscribe" hint="Automatic uses the link when the app has a public address, and reply otherwise.">
              <Select name="unsubscribeMode" defaultValue={s.unsubscribeMode}>
                <option value="auto">Automatic</option>
                <option value="link">Unsubscribe link (needs a public address)</option>
                <option value="reply">Reply &quot;unsubscribe&quot;</option>
              </Select>
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Unsubscribe link text (HTML)" hint="Must contain {{unsubscribe_url}}.">
                <Textarea name="unsubscribeHtml" rows={2} defaultValue={s.unsubscribeHtml} className="font-mono text-xs" />
              </Field>
              <Field label="Reply-to-unsubscribe text (HTML)" hint="Used when unsubscribing is by reply.">
                <Textarea name="replyUnsubscribeHtml" rows={2} defaultValue={s.replyUnsubscribeHtml} className="font-mono text-xs" />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Bot window (seconds)" hint="Opens/clicks this soon after sending are marked 'possible bot' and not counted.">
                <Input name="botWindowSeconds" type="number" min={0} max={600} defaultValue={s.botWindowSeconds} />
              </Field>
              <Field label="Inbox check every (minutes)" hint="How often mailboxes are checked for replies and bounces.">
                <Input name="inboxSyncMinutes" type="number" min={1} max={120} defaultValue={s.inboxSyncMinutes} />
              </Field>
            </div>
          </div>
        </Card>
      </ActionForm>

      <div id="oauth" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ActionForm action={saveOAuth}>
          <input type="hidden" name="which" value="google" />
          <Card title="Google OAuth app" description="Needed only for 'Google (OAuth)' mailboxes." actions={<SubmitButton size="sm">Save</SubmitButton>}>
            <ol className="mb-3 list-decimal space-y-1 pl-5 text-xs text-slate-600">
              <li>Open <b>console.cloud.google.com</b> (signed in with your Google account) <Then /> create a project, e.g. &quot;PitchGix&quot;. No billing account is needed.</li>
              <li>APIs &amp; Services <Then /> Library <Then /> <b>Gmail API</b> <Then /> Enable.</li>
              <li>Google Auth Platform (OAuth consent screen) <Then /> Get started: app name, support email, Audience <b>External</b> (a free @gmail.com account has no &quot;Internal&quot; option; that is only for Workspace).</li>
              <li>Data Access <Then /> Add or remove scopes <Then /> add <code>gmail.send</code>, <code>gmail.readonly</code> and <code>gmail.modify</code> (sending, reading, and sorting: read, star, archive, spam, trash, labels).</li>
              <li>Audience <Then /> <b>Publish app</b> (status &quot;In production&quot;). Do not submit for verification. In &quot;Testing&quot; the login expires every 7 days; in production it does not. Google allows unverified apps for personal use by you and people you know.</li>
              <li>Clients <Then /> Create client <Then /> <b>Web application</b> <Then /> Authorized redirect URI:<code className="mt-1 block break-all rounded bg-slate-100 px-2 py-1 text-slate-800">{redirectUri("gmail")}</code></li>
              <li>Paste the Client ID and Client secret below and Save. Then Mailboxes <Then /> Add mailbox <Then /> Google (OAuth). Google will show &quot;Google hasn&apos;t verified this app&quot;: click <b>Advanced <Then /> Go to … (unsafe)</b> <Then /> Continue.</li>
            </ol>
            <p className="mb-4 text-xs text-slate-500">A free Gmail account can send at most 500 emails a day, and Gmail&apos;s policy forbids unsolicited bulk mail - keep volume low and every email personal. If the app address changes (e.g. after deploying), add the new redirect URI in Google Cloud too.</p>
            <div className="space-y-3">
              <Field label="Client ID"><Input name="clientId" defaultValue={s.googleClientId} /></Field>
              <Field label="Client secret" hint={s.googleClientSecretEnc ? "Saved (encrypted). Leave empty to keep it." : "Not saved yet."}><Input name="clientSecret" type="password" autoComplete="off" /></Field>
            </div>
          </Card>
        </ActionForm>
        <ActionForm action={saveOAuth}>
          <input type="hidden" name="which" value="microsoft" />
          <Card title="Microsoft OAuth app" description="Needed only for 'Microsoft (OAuth)' mailboxes." actions={<SubmitButton size="sm">Save</SubmitButton>}>
            <ol className="mb-4 list-decimal space-y-1 pl-5 text-xs text-slate-600">
              <li>Azure portal <Then /> Microsoft Entra ID <Then /> App registrations <Then /> New registration.</li>
              <li>Redirect URI, platform <b>Web</b>:<code className="mt-1 block break-all rounded bg-slate-100 px-2 py-1 text-slate-800">{redirectUri("microsoft")}</code></li>
              <li>Certificates &amp; secrets <Then /> new client secret. API permissions <Then /> Microsoft Graph, delegated: Mail.Send, Mail.ReadWrite, User.Read, offline_access.</li>
            </ol>
            <div className="space-y-3">
              <Field label="Application (client) ID"><Input name="clientId" defaultValue={s.microsoftClientId} /></Field>
              <Field label="Client secret value" hint={s.microsoftClientSecretEnc ? "Saved (encrypted). Leave empty to keep it." : "Not saved yet."}><Input name="clientSecret" type="password" autoComplete="off" /></Field>
              <Field label="Tenant" hint="common = work and personal accounts; organizations = work only; or your tenant id."><Input name="tenant" defaultValue={s.microsoftTenant} /></Field>
            </div>
          </Card>
        </ActionForm>
      </div>

      <div id="ai" className="scroll-mt-20" />
      <Card title="AI replies" description="Powers the AI help in inbox conversations and the Ask box: what the client is asking, priority, suggested saved replies and drafts."
          actions={s.openaiKeyEnc ? <Badge tone="green" dot>AI on</Badge> : <Badge tone="gray" dot>AI off</Badge>}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <ActionForm action={saveAi} resetOnSuccess>
                <Field label="OpenAI API key" hint={s.openaiKeyEnc ? "A key is saved (encrypted). Paste a new one to replace it." : "Not saved yet, so AI features are off."}>
                  <div className="flex gap-2">
                    <Input name="openaiKey" type="password" autoComplete="off" placeholder={s.openaiKeyEnc ? "••••••••  (saved)" : "sk-..."} className="flex-1" />
                    <SubmitButton pendingText="Checking…">{s.openaiKeyEnc ? "Replace key" : "Check & save"}</SubmitButton>
                  </div>
                </Field>
              </ActionForm>
              <p className="text-xs text-slate-500">
                Create a key at <b>platform.openai.com <Then /> API keys</b>. The key is checked with OpenAI before it is saved.
              </p>
              {s.openaiKeyEnc && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-100 bg-red-50/50 px-3 py-2.5">
                  <p className="flex-1 text-xs text-slate-600">Removing the key turns off every AI feature for the whole team right away.</p>
                  <InlineAction action={saveAi} fields={{ remove: "1" }} variant="danger" label="Remove key" pendingText="Removing…"
                    confirm={{ title: "Remove the OpenAI key?", message: "AI help in the inbox and the Ask box stops working for everyone until an admin adds a key again.", confirmLabel: "Remove key", tone: "danger" }} />
                </div>
              )}
            </div>
            <div className="space-y-2 text-sm text-slate-600">
              <p>Model: <b>{AI_MODEL}</b> (OpenAI GPT-6 Luna), ${AI_PRICE.input.toFixed(2)} per 1M input tokens and ${AI_PRICE.output.toFixed(2)} per 1M output tokens. Pictures for Google posts use {IMAGE_MODEL}, about 1 cent each.</p>
              <p>This month: <b className="tabular-nums">{usage.n}</b> AI request{usage.n === 1 ? "" : "s"}, about <b className="tabular-nums">{usage.n > 0 && usage.cost < 0.01 ? "under $0.01" : "$" + usage.cost.toFixed(2)}</b>
                <span className="text-xs text-slate-400"> ({usage.input.toLocaleString()} input + {usage.output.toLocaleString()} output tokens; OpenAI&apos;s bill is the final word)</span></p>
              <p className="text-xs text-slate-500">
                What is sent to OpenAI: the conversation with the contact, the deal details, your saved replies and Knowledge facts. Requests are sent with <code>store: false</code> (OpenAI does not store the response for later retrieval); OpenAI&apos;s own data-retention policy still applies. AI runs only when someone opens a conversation or clicks a button; nothing is ever sent to a client without a person pressing Send.
              </p>
            </div>
          </div>
        </Card>
      <ScrollToHash />
      <div id="grid-credits" className="scroll-mt-20" />
      <Card title="Map rank grid scan" description="One credit is one point searched for one keyword. A 5 × 5 grid with two keywords uses 50.">
        <ActionForm action={saveGridCredits}>
          <Field label="Credits of each admin each month" hint="For admins without a package. What other users get is on the Credits page, under Users and prices. Use 0 for no limit.">
            <div className="flex max-w-md gap-2">
              <Input name="gridMonthlyCredits" type="number" min={0} max={1000000} step={1} required defaultValue={s.gridMonthlyCredits} className="flex-1" />
              <SubmitButton>Save limit</SubmitButton>
            </div>
          </Field>
        </ActionForm>
      </Card>
      <LinkBuildingCard rates={s.linkRates} cities={s.linkCities} payments={s.stripeKeyEnc ? (s.stripeMode === "live" ? "live" : "test") : ""} />
      <div id="pagespeed" className="scroll-mt-20" />
      <Card title="Google PageSpeed (Business Profile audit)" description="The audit measures mobile and desktop speed with Google PageSpeed Insights, which is free. Without a key Google allows a small shared number of tests; a free key from your own Google Cloud project gives the audit its own limit."
          actions={s.pagespeedKeyEnc ? <Badge tone="green" dot>Key saved</Badge> : <Badge tone="gray" dot>No key</Badge>}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ActionForm action={savePagespeed} resetOnSuccess>
            <Field label="Google API key" hint={s.pagespeedKeyEnc ? "A key is saved (encrypted). Paste a new one to replace it." : "Optional."}>
              <div className="flex gap-2">
                <Input name="pagespeedKey" type="password" autoComplete="off" placeholder={s.pagespeedKeyEnc ? "••••••••  (saved)" : "AIza..."} className="flex-1" />
                <SubmitButton>{s.pagespeedKeyEnc ? "Replace key" : "Save key"}</SubmitButton>
              </div>
            </Field>
          </ActionForm>
          <div className="space-y-2 text-sm text-slate-600">
            <p>In Google Cloud Console: create or pick a project, enable <b>PageSpeed Insights API</b>, then <b>APIs &amp; Services <Then /> Credentials <Then /> Create credentials <Then /> API key</b>. Restrict the key to the PageSpeed Insights API.</p>
            {s.pagespeedKeyEnc && <InlineAction action={savePagespeed} fields={{ remove: "1" }} variant="danger" label="Remove key" pendingText="Removing…"
              confirm={{ title: "Remove the Google API key?", message: "PageSpeed falls back to Google's keyless limit.", confirmLabel: "Remove key", tone: "danger" }} />}
          </div>
        </div>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Workspace-wide options. Every campaign can still override tracking." />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body /></Suspense>
    </>
  );
}
