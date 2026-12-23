"use client";
import { useActionState, useEffect, useState } from "react";
import { Check, Field, Input, Select, Badge } from "@/components/ui";
import { SubmitButton } from "@/components/forms";
import { RichEditor } from "@/components/rich-editor";
import { runDnsCheck, type DnsState } from "./actions";
import { toast } from "@/components/toast";

// Well-known server settings. "Other" leaves everything to fill in.
const PRESETS = {
  gmail: { label: "Gmail / Google Workspace (App Password)", smtpHost: "smtp.gmail.com", smtpPort: 465, smtpSecure: true, imapHost: "imap.gmail.com", imapPort: 993, imapSecure: true, saveSentCopy: false,
    note: "Turn on 2-Step Verification on the Google account, then create an App Password (in the Google Account under Security, App passwords) and paste it below. Gmail saves sent mail by itself." },
  zoho: { label: "Zoho Mail (zoho.com)", smtpHost: "smtp.zoho.com", smtpPort: 465, smtpSecure: true, imapHost: "imap.zoho.com", imapPort: 993, imapSecure: true, saveSentCopy: true,
    note: "IMAP access must be enabled in Zoho Mail settings. Accounts on the India data centre use smtp.zoho.in / imap.zoho.in." },
  zohoin: { label: "Zoho Mail (zoho.in, India)", smtpHost: "smtp.zoho.in", smtpPort: 465, smtpSecure: true, imapHost: "imap.zoho.in", imapPort: 993, imapSecure: true, saveSentCopy: true,
    note: "IMAP access must be enabled in Zoho Mail settings." },
  hostinger: { label: "Hostinger email", smtpHost: "smtp.hostinger.com", smtpPort: 465, smtpSecure: true, imapHost: "imap.hostinger.com", imapPort: 993, imapSecure: true, saveSentCopy: true, note: "" },
  other: { label: "Other (cPanel, custom server…)", smtpHost: "", smtpPort: 465, smtpSecure: true, imapHost: "", imapPort: 993, imapSecure: true, saveSentCopy: true,
    note: "Use the SMTP / IMAP settings from your email host. Port 465 = SSL, port 587 = STARTTLS (untick SSL)." },
} as const;
type PresetKey = keyof typeof PRESETS;

export type SmtpDefaults = {
  email?: string; username?: string | null; smtpHost?: string | null; smtpPort?: number | null; smtpSecure?: boolean | null;
  imapHost?: string | null; imapPort?: number | null; imapSecure?: boolean | null; saveSentCopy?: boolean;
};

export function SmtpFields({ defaults, editing }: { defaults?: SmtpDefaults; editing?: boolean }) {
  const [preset, setPreset] = useState<PresetKey>(editing ? "other" : "gmail");
  const p = PRESETS[preset];
  const k = editing ? "edit" : preset; // remount inputs when the preset changes
  return (
    <div className="space-y-4">
      {!editing && (
        <Field label="Email provider">
          <Select value={preset} onChange={(e) => setPreset(e.target.value as PresetKey)}>
            {Object.entries(PRESETS).map(([key, v]) => <option key={key} value={key}>{v.label}</option>)}
          </Select>
        </Field>
      )}
      {!editing && p.note && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{p.note}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Email address"><Input name="email" type="email" required defaultValue={defaults?.email} /></Field>
        <Field label="Login username" hint="Leave empty if it is the email address."><Input name="username" defaultValue={defaults?.username || ""} /></Field>
        <Field label={editing ? "Password / App Password" : "Password / App Password"} hint={editing ? "Leave empty to keep the saved one (needed again if you change the server, port, TLS setting or username). Stored encrypted." : "Stored encrypted (AES-256)."}>
          <Input name="password" type="password" autoComplete="new-password" required={!editing} />
        </Field>
      </div>
      <div key={k} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="SMTP host"><Input name="smtpHost" required defaultValue={defaults?.smtpHost ?? p.smtpHost} /></Field>
        <Field label="SMTP port"><Input name="smtpPort" type="number" required defaultValue={defaults?.smtpPort ?? p.smtpPort} /></Field>
        <div className="pt-7"><Check name="smtpSecure" label="SSL/TLS (port 465)" defaultChecked={defaults?.smtpSecure ?? p.smtpSecure} /></div>
        <Field label="IMAP host" hint="Needed to detect replies and bounces."><Input name="imapHost" defaultValue={defaults?.imapHost ?? p.imapHost} /></Field>
        <Field label="IMAP port"><Input name="imapPort" type="number" defaultValue={defaults?.imapPort ?? p.imapPort} /></Field>
        <div className="pt-7"><Check name="imapSecure" label="SSL/TLS (port 993)" defaultChecked={defaults?.imapSecure ?? p.imapSecure} /></div>
      </div>
      <Check key={k + "-sent"} name="saveSentCopy" label="Save a copy in the Sent folder (over IMAP)"
        description="Gmail and Outlook do this on their own - leave it off for them, or every email shows twice in Sent."
        defaultChecked={defaults?.saveSentCopy ?? p.saveSentCopy} />
    </div>
  );
}

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]] as const;

export type RulesDefaults = {
  fromName: string; replyTo: string | null; dailyLimit: number; minGapSec: number; maxGapSec: number; windowStart: string; windowEnd: string;
  sendDays: number[]; timezone: string; warmupEnabled: boolean; warmupStart: number; warmupIncrement: number; signatureHtml: string;
};

export function RulesFields({ d, timezones }: { d: RulesDefaults; timezones: string[] }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Sender name" hint="Shown as the From name."><Input name="fromName" defaultValue={d.fromName} /></Field>
        <Field label="Reply-to (optional)" hint="Replies go here instead of the sending address."><Input name="replyTo" type="email" defaultValue={d.replyTo || ""} /></Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Daily limit" hint="Emails per day from this mailbox. Cold outreach: ~30-50 is common practice."><Input name="dailyLimit" type="number" min={1} max={2000} defaultValue={d.dailyLimit} /></Field>
        <Field label="Min gap (seconds)" hint="Random wait between two emails."><Input name="minGapSec" type="number" min={10} defaultValue={d.minGapSec} /></Field>
        <Field label="Max gap (seconds)"><Input name="maxGapSec" type="number" min={10} defaultValue={d.maxGapSec} /></Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Send from"><Input name="windowStart" type="time" defaultValue={d.windowStart} /></Field>
        <Field label="Send until"><Input name="windowEnd" type="time" defaultValue={d.windowEnd} /></Field>
        <Field label="Timezone">
          <Select name="timezone" defaultValue={d.timezone}>{timezones.map((z) => <option key={z} value={z}>{z}</option>)}</Select>
        </Field>
      </div>
      <div>
        <span className="mb-1 block text-sm font-medium text-slate-700">Sending days</span>
        <div className="flex flex-wrap gap-2">
          {DAYS.map(([n, l]) => (
            <label key={n} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm has-checked:border-brand-500 has-checked:bg-brand-50">
              <input type="checkbox" name="sendDays" value={n} defaultChecked={d.sendDays.includes(n)} />{l}
            </label>
          ))}
        </div>
      </div>
      <div className="rounded-lg border border-slate-200 p-4">
        <Check name="warmupEnabled" label="Warm-up ramp" defaultChecked={d.warmupEnabled}
          description="Start with a few emails a day and add more each day until the daily limit - safer for new mailboxes and domains." />
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Start at (emails/day)"><Input name="warmupStart" type="number" min={1} defaultValue={d.warmupStart} /></Field>
          <Field label="Add per day"><Input name="warmupIncrement" type="number" min={0} defaultValue={d.warmupIncrement} /></Field>
        </div>
      </div>
      <div>
        <span className="mb-1 block text-sm font-medium text-slate-700">Signature</span>
        <RichEditor name="signatureHtml" defaultValue={d.signatureHtml} minHeight={90} />
      </div>
    </div>
  );
}

export function DnsCheck({ defaultDomain }: { defaultDomain: string }) {
  const [state, action] = useActionState<DnsState, FormData>(runDnsCheck, null);
  const tone = { pass: "green", warn: "amber", fail: "red" } as const;
  useEffect(() => { if (state?.error) toast.error(state.error, "DNS check failed"); }, [state]);
  return (
    <div>
      {/* React empties a form after every action: keep the domain that was checked next to its result */}
      <form action={action} onReset={(e) => e.preventDefault()} className="flex flex-wrap items-end gap-3">
        <Field label="Domain"><Input name="domain" defaultValue={defaultDomain} className="w-56" /></Field>
        <Field label="DKIM selector (optional)"><Input name="selector" placeholder="e.g. google" className="w-40" /></Field>
        <SubmitButton variant="secondary" pendingText="Checking…">Check DNS</SubmitButton>
      </form>
      {state?.error && <p className="mt-3 text-sm text-red-600">{state.error}</p>}
      {state?.checks && (
        <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {state.checks.map((c) => (
            <li key={c.name} className="flex gap-3 px-4 py-3">
              <span className="w-14 shrink-0 text-sm font-semibold text-slate-800">{c.name}</span>
              <Badge tone={tone[c.status]}>{c.status === "pass" ? "OK" : c.status === "warn" ? "Check" : "Missing"}</Badge>
              <div className="min-w-0 text-sm text-slate-600">
                {c.detail}
                {c.records?.map((r) => <code key={r} className="mt-1 block truncate rounded bg-slate-50 px-2 py-0.5 text-xs text-slate-700" title={r}>{r}</code>)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
