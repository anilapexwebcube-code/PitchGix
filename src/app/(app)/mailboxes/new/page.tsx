import { Suspense } from "react";
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { getSettings, SETTINGS_DEFAULTS } from "@/lib/settings";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Notice, PageHeader, PanelSkeleton, buttonClass, cx } from "@/components/ui";
import { createSmtpMailbox } from "../actions";
import { RulesFields, SmtpFields } from "../mailbox-forms";
import { Then } from "@/components/icons";

export const metadata = { title: "Add mailbox" };

const TABS = [
  { key: "smtp", label: "SMTP / IMAP", sub: "Gmail (App Password), Zoho, Hostinger, any host" },
  { key: "gmail", label: "Google (OAuth)", sub: "Workspace / Gmail via Gmail API" },
  { key: "microsoft", label: "Microsoft (OAuth)", sub: "Outlook.com / Microsoft 365" },
] as const;

async function Body({ searchParams }: { searchParams: Promise<{ type?: string; error?: string }> }) {
  await requireTool("outreach");
  const sp = await searchParams;
  const type = TABS.some((x) => x.key === sp.type) ? sp.type! : "smtp";
  const s = await getSettings();
  const timezones = Intl.supportedValuesOf("timeZone");
  return (
    <>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {TABS.map((x) => (
          <Link key={x.key} href={`/mailboxes/new?type=${x.key}`}
            className={cx("rounded-xl border bg-surface p-4 shadow-sm transition", type === x.key ? "border-brand-500 ring-2 ring-brand-100" : "border-slate-200 hover:border-slate-300")}>
            <p className="text-sm font-semibold text-slate-900">{x.label}</p>
            <p className="mt-0.5 text-xs text-slate-500">{x.sub}</p>
          </Link>
        ))}
      </div>
      {sp.error && <div className="mb-4"><Notice tone="red">{sp.error}</Notice></div>}

      {type === "smtp" ? (
        <ActionForm action={createSmtpMailbox} className="space-y-6">
          <Card title="Connection" description="We log in once to check the details before saving."><SmtpFields /></Card>
          <Card title="Sending rules">
            <RulesFields timezones={timezones} d={{
              fromName: "", replyTo: null, dailyLimit: 30, minGapSec: 120, maxGapSec: 300, windowStart: "09:00", windowEnd: "18:00",
              sendDays: [1, 2, 3, 4, 5], timezone: s.timezone || SETTINGS_DEFAULTS.timezone, warmupEnabled: true, warmupStart: 5, warmupIncrement: 2, signatureHtml: "",
            }} />
          </Card>
          <AllMailNote />
          <SubmitButton pendingText="Testing login…">Test login & save mailbox</SubmitButton>
        </ActionForm>
      ) : (
        <OAuthPanel provider={type as "gmail" | "microsoft"} configured={type === "gmail" ? !!(s.googleClientId && s.googleClientSecretEnc) : !!(s.microsoftClientId && s.microsoftClientSecretEnc)} />
      )}
    </>
  );
}

/** What happens with the mail after connecting. */
const AllMailNote = () => (
  <p className="mb-4 rounded-lg border border-[var(--pgx-card-border)] bg-surface px-3.5 py-2.5 text-sm text-slate-600">All mail of this account then appears in your inbox: old and new, with drafts, spam, trash and labels. Only you see it, no admin. You can switch this off on the page of the mailbox.</p>
);

function OAuthPanel({ provider, configured }: { provider: "gmail" | "microsoft"; configured: boolean }) {
  const name = provider === "gmail" ? "Google" : "Microsoft";
  if (!configured) {
    return (
      <Card title={`${name} sign-in is not set up yet`}>
        <p className="text-sm text-slate-600">
          To connect {name} accounts with OAuth, an admin first adds your own {name} app&apos;s Client ID and Secret in{" "}
          <Link href="/settings#oauth" className="font-medium text-brand-700 underline">Settings <Then /> OAuth apps</Link>. The steps are shown there.
        </p>
        {provider === "gmail" && <p className="mt-3 text-sm text-slate-600">No time for that? A Google mailbox also works through the <Link href="/mailboxes/new?type=smtp" className="font-medium text-brand-700 underline">SMTP / IMAP tab</Link> with an App Password.</p>}
      </Card>
    );
  }
  return (
    <Card title={`Connect a ${name} account`} description="You will be sent to the provider's sign-in page and asked to allow sending, reading and sorting mail.">
      <p className="mb-4 text-sm text-slate-600">
        {provider === "gmail"
          ? "Permissions requested: send email (gmail.send), read email (gmail.readonly) and sort it (gmail.modify: read, star, archive, spam, trash, labels). Nothing is ever deleted for good."
          : "Permissions requested: Mail.Send, Mail.ReadWrite (to read your mail, sort it and create a message before sending), User.Read and offline_access."}
        {" "}Sending rules can be changed after connecting.
      </p>
      <AllMailNote />
      <a href={`/api/oauth/${provider === "gmail" ? "google" : "microsoft"}/start`} className={buttonClass("primary")}>Continue to {name}</a>
    </Card>
  );
}

export default function NewMailboxPage({ searchParams }: PageProps<"/mailboxes/new">) {
  return (
    <>
      <PageHeader title="Add mailbox" back={{ href: "/mailboxes", label: "Mailboxes" }} description="Pick how this account connects." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<{ type?: string; error?: string }>} /></Suspense>
    </>
  );
}
