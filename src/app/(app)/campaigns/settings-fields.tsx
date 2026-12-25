import type { CampaignSettings } from "@/db/schema";
import { KINDS } from "@/lib/webmail/shared";
import { Check, Field, Input, Select } from "@/components/ui";

export type MailboxOption = { id: string; email: string; status: string; limit: number };

export function CampaignFields({ name, mailboxIds, settings, mailboxes }: {
  name: string; mailboxIds: string[]; settings: CampaignSettings; mailboxes: MailboxOption[];
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_14rem]">
        <Field label="Campaign name"><Input name="name" required defaultValue={name} placeholder="e.g. Tech blogs - guest posts - Dec" /></Field>
        <Field label="Type"><Select name="kind" defaultValue={settings.kind ?? "approach"}>{Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</Select></Field>
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Send from these mailboxes</p>
        <p className="mb-3 text-xs text-slate-500">First emails rotate across them; each contact&apos;s follow-ups stay on the mailbox that sent the first email. Every mailbox keeps its own daily limit and window.</p>
        {mailboxes.length === 0 ? <p className="text-sm text-amber-700">No mailboxes yet - add one under Mailboxes first.</p> : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {mailboxes.map((m) => (
              <Check key={m.id} name="mailboxIds" value={m.id} defaultChecked={mailboxIds.includes(m.id)} label={m.email}
                description={m.status === "active" ? `Up to ${m.limit} emails today (all campaigns)` : `Mailbox is ${m.status} - it will not send`} />
            ))}
          </div>
        )}
      </div>
      <div>
        <p className="mb-3 text-sm font-medium text-slate-700">Tracking</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Check name="trackOpens" label="Track opens" description="Estimate - image blocking and pre-loading affect it." defaultChecked={settings.trackOpens} />
          <Check name="trackClicks" label="Track link clicks" defaultChecked={settings.trackClicks} />
          <Check name="includeUnsubscribe" label="Unsubscribe link + address" description="Recommended. Google requires one-click unsubscribe from bulk senders." defaultChecked={settings.includeUnsubscribe} />
        </div>
      </div>
      <div>
        <p className="mb-3 text-sm font-medium text-slate-700">Stopping rules</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Check name="stopOnReply" label="Stop when the contact replies" description="Also stops them in your other campaigns." defaultChecked={settings.stopOnReply} />
          <Check name="stopDomainOnReply" label="Stop the whole domain on a reply" description="One reply from site.com stops every site.com contact in this campaign." defaultChecked={settings.stopDomainOnReply} />
          <Check name="stopOnAutoReply" label="Stop on an auto-reply (out of office)" description="Off = keep following up after an auto-reply." defaultChecked={settings.stopOnAutoReply} />
          <Check name="skipIfInOtherCampaign" label="Skip contacts active in another campaign" description="Avoids emailing the same person from two campaigns at once." defaultChecked={settings.skipIfInOtherCampaign} />
        </div>
      </div>
    </div>
  );
}
