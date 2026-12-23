"use client";
// The automation: its switch, when the emails go out, from which mailbox, and what they look like.
import { useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, Select } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { Dialog, useRun } from "@/components/gmb/reviews/shared";
import { DAILY_MAX, WAIT_DAYS, type AskSettings } from "@/lib/gmb/asks/types";
import { previewAction, saveSettingsAction, switchAction } from "@/app/(app)/gmb/get-reviews/actions";

const waitText = (n: number) => (n === 0 ? "the next morning" : n === 1 ? "1 day after the job" : `${n} days after the job`);

function Settings({ clientId, saved, mailboxes, timezones, ownerIsYou, onClose }: { clientId: string; saved: AskSettings; mailboxes: { id: string; email: string }[]; timezones: string[]; ownerIsYou: boolean; onClose: () => void }) {
  const [s, setS] = useState({ ...saved, mailboxId: saved.mailboxId ?? (mailboxes.length === 1 ? mailboxes[0].id : null) });
  const [view, setView] = useState<{ subject: string; html: string; reminder: boolean } | null>(null);
  const { busy, run } = useRun();
  const set = (v: Partial<AskSettings>) => setS((x) => ({ ...x, ...v }));
  const see = async (reminder: boolean) => { const r = await run("see", () => previewAction(clientId, reminder, s.logoUrl)); if (r) setView({ subject: r.subject, html: r.html, reminder }); };
  return (
    <Dialog wide title="Automation settings" description="When customers are asked, from which mailbox, and what the email looks like." onClose={onClose}>
      <form onSubmit={async (e) => { e.preventDefault(); if (await run("save", () => saveSettingsAction(clientId, s), "Settings saved.")) onClose(); }} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Send from" hint={mailboxes.length ? "The business's name shows as the sender." : <>{ownerIsYou ? "You have" : "The person who added this business has"} no mailbox yet. <Link href="/mailboxes" className="font-semibold text-brand-700 underline">Connect one</Link></>}>
            <Select value={s.mailboxId ?? ""} onChange={(e) => set({ mailboxId: e.target.value || null })}><option value="">Pick a mailbox</option>{mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}</option>)}</Select>
          </Field>
          <Field label="Replies go to (optional)" hint="Empty: the mailbox above."><Input type="email" value={s.replyTo} onChange={(e) => set({ replyTo: e.target.value })} maxLength={254} placeholder="hello@business.com" /></Field>
          <Field label="First email" hint="Always at 10 in the morning."><Select value={s.waitDays} onChange={(e) => set({ waitDays: Number(e.target.value) })}>{WAIT_DAYS.map((n) => <option key={n} value={n}>{waitText(n)[0].toUpperCase() + waitText(n).slice(1)}</option>)}</Select></Field>
          <Field label="Time zone of the business"><Select value={s.timezone} onChange={(e) => set({ timezone: e.target.value })}>{[...new Set([s.timezone, ...timezones])].map((z) => <option key={z}>{z}</option>)}</Select></Field>
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">One reminder</span>
            <div className="flex h-9 items-center gap-2 text-sm text-slate-700">
              <input id="ask-reminder" type="checkbox" checked={s.reminder} onChange={(e) => set({ reminder: e.target.checked })} /><label htmlFor="ask-reminder">Yes, after</label>
              <Input type="number" min={1} max={30} disabled={!s.reminder} value={s.reminderDays} onChange={(e) => set({ reminderDays: Number(e.target.value) })} aria-label="Days until the reminder" className="w-18" /> days
            </div>
            <p className="mt-1 text-xs text-slate-500">Not sent to people who likely left a review.</p>
          </div>
          <Field label="Emails a day, at most" hint={`1 to ${DAILY_MAX}. The mailbox's own daily limit counts too.`}><Input type="number" min={1} max={DAILY_MAX} value={s.dailyCap} onChange={(e) => set({ dailyCap: Number(e.target.value) })} /></Field>
          <Field className="sm:col-span-2" label="Logo link (optional)" hint="A picture on the web, https://…. Empty: the business's name is shown."><Input type="url" value={s.logoUrl} onChange={(e) => set({ logoUrl: e.target.value })} maxLength={500} placeholder="https://business.com/logo.png" /></Field>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button type="button" variant="secondary" disabled={!!busy} onClick={() => see(false)}><Icon name="eye" size={14} />See the email</Button>
          <Button type="button" variant="secondary" disabled={!!busy} onClick={() => see(true)}><Icon name="eye" size={14} />See the reminder</Button>
          <Button disabled={!!busy} className="ml-auto">{busy === "save" ? "Saving…" : "Save settings"}</Button>
        </div>
        {view && (
          <div className="overflow-hidden rounded-xl border border-line">
            <p className="border-b border-line bg-surface-2 px-4 py-2.5 text-sm text-slate-700"><span className="text-slate-500">{view.reminder ? "Reminder" : "First email"} · Subject:</span> <b className="font-semibold text-slate-900">{view.subject}</b></p>
            <iframe title={view.reminder ? "The reminder" : "The first email"} sandbox="" srcDoc={view.html} className="h-[30rem] w-full bg-white" />
          </div>
        )}
      </form>
    </Dialog>
  );
}

export function Automation({ clientId, enabled, error, saved, mailboxes, timezones, from, ownerIsYou, scheduled }: {
  clientId: string; enabled: boolean; error: string; saved: AskSettings; mailboxes: { id: string; email: string }[]; timezones: string[]; from: string | null; ownerIsYou: boolean; scheduled: number;
}) {
  const [open, setOpen] = useState(false);
  const { busy, run } = useRun();
  const ask = useConfirm();
  const steps = [`First email at 10 am (${saved.timezone.replace(/_/g, " ")} time), ${waitText(saved.waitDays)}`, saved.reminder ? `One reminder ${saved.reminderDays} ${saved.reminderDays === 1 ? "day" : "days"} later` : "No reminder", `${saved.dailyCap} emails a day at most`, from ? `From ${from}` : "No mailbox picked yet"];
  return (
    <Card title={<span className="flex items-center gap-2">Automation <Badge tone={enabled ? "green" : "gray"} dot={enabled}>{enabled ? "On" : "Off"}</Badge></span>} description="Asks each customer on the list after their job, on its own.">
      <div className="space-y-4">
        {enabled && error && <Notice tone="red">Nothing goes out right now: {error}</Notice>}
        <ol className="space-y-2.5">
          {steps.map((x, i) => <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700"><span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${i === 3 && !from ? "bg-amber-50 text-amber-700" : "bg-brand-50 text-brand-700"}`}><Icon name={i === 3 && !from ? "alert" : (["send", "bell", "clock", "mailboxes"] as const)[i]} size={12} /></span><span className="min-w-0 [overflow-wrap:anywhere]">{x}</span></li>)}
        </ol>
        {enabled && <p className="text-xs text-slate-500">{scheduled ? `${scheduled} ${scheduled === 1 ? "customer is" : "customers are"} scheduled.` : "Nobody is scheduled. Add customers to the list."}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="secondary" onClick={() => setOpen(true)}><Icon name="settings" size={14} />Settings</Button>
          <Button type="button" variant={enabled ? "danger" : "primary"} disabled={!!busy} onClick={async () => {
            if (!enabled && !(await ask({ title: "Switch the automation on?", message: "Customers on the list whose job is done are asked from the next morning on, within your daily limit. Every email has an unsubscribe link.", confirmLabel: "Switch it on" }))) return;
            await run("switch", () => switchAction(clientId, !enabled), enabled ? "The automation is off. Nothing more goes out." : "The automation is on.");
          }}>{enabled ? "Switch off" : "Switch on"}</Button>
        </div>
      </div>
      {open && <Settings clientId={clientId} saved={saved} mailboxes={mailboxes} timezones={timezones} ownerIsYou={ownerIsYou} onClose={() => setOpen(false)} />}
    </Card>
  );
}
