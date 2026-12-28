"use client";
// Where the branding goes besides the reports: link passwords, campaign link reports, emails to clients.
import { useState, useTransition } from "react";
import Link from "next/link";
import { ToggleRow } from "@/components/gmb/rank/parts";
import { Button, Card, Field, Input, Select } from "@/components/ui";
import { NAME_MAX, type BrandUse } from "@/lib/report-brand/rules";
import { saveClientSender, setBrandUse } from "./brand-actions";
import { act } from "./brand-parts";

const FREE = /@(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|aol|proton|protonmail|gmx|zoho|rediffmail)\./i;

export function UseCard({ use, boxes, links, campaigns, agency }: { use: BrandUse; boxes: { id: string; email: string; status: string }[]; /** has a tool with client links */ links: boolean; /** has Link Building */ campaigns: boolean; agency: string }) {
  const [busy, go] = useTransition(), saved = { name: use.send.name, mailboxId: boxes.some((b) => b.id === use.send.mailboxId) ? use.send.mailboxId : boxes[0]?.id ?? "" };
  const [f, setF] = useState(saved), [open, setOpen] = useState(use.send.on);
  const picked = boxes.find((b) => b.id === f.mailboxId), dirty = !use.send.on || JSON.stringify(f) !== JSON.stringify({ name: use.send.name, mailboxId: use.send.mailboxId });
  const flip = (key: "passwords" | "campaigns") => (on: boolean) => go(async () => { await act(() => setBrandUse(key, on)); });
  return (
    <Card title="Apply branding to" description="Each switch is saved as soon as you change it.">
      <div className="space-y-3">
        {links && <ToggleRow icon="shield" title="Ask for a password on new client links" on={use.passwords} disabled={busy} onChange={flip("passwords")}
          about="Every new link gets a random password. You see it once, on the card of the link, and send it to the client separately. You can change or remove it on any link." />}
        {campaigns && <ToggleRow icon="link" title="Use my branding on campaign link reports" on={use.campaigns} disabled={busy} onChange={flip("campaigns")}
          about="The PDF and Word reports downloaded from a Link Building campaign carry your name, logo and colour. Off: they carry the workspace name." />}
        <ToggleRow icon="mailboxes" title="Send emails to clients from my own address" on={open} disabled={busy || (!boxes.length && !open)}
          onChange={(on) => { setOpen(on); if (!on && use.send.on) go(async () => { if (!(await act(() => saveClientSender({ ...f, on: false })))) setOpen(true); }); }}
          about={<>Report links, post approvals and Google Business Profile invites go out under this name, and this mailbox is picked first. Replies come to you. {!boxes.length && <>Connect a <Link href="/mailboxes" className="font-medium text-brand-700 hover:underline">mailbox</Link> to use it.</>}</>}>
          {open && boxes.length > 0 && (
            <form className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); go(async () => { await act(() => saveClientSender({ ...f, on: true })); }); }}>
              <Field label="From name" hint={agency ? `What your client sees. Empty: ${agency}.` : "What your client sees. Empty: the sender name of the mailbox."}><Input value={f.name} maxLength={NAME_MAX} placeholder={agency || "Your agency"} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field label="From address" hint={picked && FREE.test(picked.email) ? "It works, but an address at your own domain looks more professional." : "One of your connected mailboxes."}>
                <Select value={f.mailboxId} onChange={(e) => setF({ ...f, mailboxId: e.target.value })} className="w-full">{boxes.map((b) => <option key={b.id} value={b.id} disabled={b.status === "error"}>{b.email}{b.status === "error" ? " (needs fixing)" : ""}</option>)}</Select></Field>
              <Button disabled={busy || !dirty} className="lg:mt-6">{busy ? "Saving…" : "Save address"}</Button>
            </form>
          )}
        </ToggleRow>
      </div>
    </Card>
  );
}
