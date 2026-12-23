"use client";
// Client approval: a private link for one month of posts, copied or emailed, and how far the client is.
import { useState } from "react";
import { Button, Card, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { Dialog, copyText, useRun } from "@/components/gmb/reviews/shared";
import { addMonths, dayIn, showDay, showMonth } from "@/lib/gmb/posts/rules";
import { APPROVAL_DAYS, type ApprovalItem } from "@/lib/gmb/posts/types";
import { endApprovalAction, makeApprovalAction } from "@/app/(app)/gmb/posts/actions";

function Send({ clientId, tz, live, mailboxes, onClose }: { clientId: string; tz: string; live: ApprovalItem[]; mailboxes: { id: string; email: string }[]; onClose: () => void }) {
  const now = dayIn(new Date(), tz).slice(0, 7), next = addMonths(now, 1);
  const [f, setF] = useState({ month: now, email: live[0]?.email ?? "", note: "", mailboxId: mailboxes[0]?.id ?? "" });
  const [url, setUrl] = useState("");
  const { busy, run } = useRun();
  const set = (v: Partial<typeof f>) => setF((x) => ({ ...x, ...v }));
  if (url) return (
    <Dialog title="The link is ready" onClose={onClose}>
      <p className="text-sm text-slate-600">Anyone with this link can see and approve the posts, so send it only to the client.</p>
      <div className="mt-3 flex gap-2"><Input readOnly value={url} aria-label="Approval link" onFocus={(e) => e.target.select()} className="min-w-0 flex-1 font-mono text-xs" /><Button type="button" onClick={() => copyText(url, "Link copied.")}><Icon name="copy" size={14} />Copy</Button></div>
    </Dialog>
  );
  return (
    <Dialog title="Send a month to the client" description="The client sees the planned posts, approves them or sends them back with a reason. No sign-in needed." onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const r = await run("send", () => makeApprovalAction(clientId, f)); if (r) { toast[/did not go out/.test(r.message) ? "error" : "success"](r.message); setUrl(r.url); } }}>
        <Field label="Month"><Select value={f.month} onChange={(e) => set({ month: e.target.value })} className="w-full">{[now, next].map((m) => <option key={m} value={m}>{showMonth(m)}</option>)}</Select></Field>
        <Field label="Client's email (optional)" hint={mailboxes.length ? "Leave it empty to copy the link and send it yourself." : "Add a mailbox under Mailboxes to email the link from here. You can always copy it."}><Input type="email" value={f.email} disabled={!mailboxes.length} onChange={(e) => set({ email: e.target.value })} className="w-full" /></Field>
        {mailboxes.length > 0 && f.email && <Field label="Send from"><Select value={f.mailboxId} onChange={(e) => set({ mailboxId: e.target.value })} className="w-full">{mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}</option>)}</Select></Field>}
        <Field label="Note to the client (optional)"><Textarea value={f.note} rows={3} maxLength={1000} onChange={(e) => set({ note: e.target.value })} className="w-full" /></Field>
        {live.some((x) => x.month === f.month) && <p className="text-xs text-amber-800 dark:text-amber-300">There is a link for this month already. It stops working when you make a new one. The answers so far stay.</p>}
        <div className="flex flex-wrap gap-2"><Button disabled={!!busy}>{busy ? "Working…" : f.email ? "Email the link" : "Make the link"}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button></div>
      </form>
    </Dialog>
  );
}

export function ApprovalCard({ clientId, tz, live, mailboxes, reachable }: { clientId: string; tz: string; live: ApprovalItem[]; mailboxes: { id: string; email: string }[]; reachable: boolean }) {
  const [open, setOpen] = useState(false);
  const { busy, run } = useRun();
  const ask = useConfirm();
  return (
    <Card title="Client approval" description="Send one month of posts to the client on a private page.">
      <div className="space-y-3">
        {live.map((a) => {
          const answered = a.approved + a.returned;
          return (
            <div key={a.id} className="rounded-xl border border-line p-3">
              <p className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900">{showMonth(a.month)}<span className="text-xs font-normal text-slate-500">{a.openedAt ? `Opened ${showDay(dayIn(a.openedAt, tz))}` : "Not opened yet"}</span></p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${a.total ? (answered / a.total) * 100 : 0}%` }} /></div>
              <p className="mt-2 text-xs leading-5 text-slate-600">{a.approved} of {a.total} approved{a.returned ? `, ${a.returned} sent back` : ""}. {a.emailedAt ? `Emailed to ${a.email}. ` : ""}Works until {showDay(dayIn(a.expiresAt, tz))}.</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => copyText(a.url, "Link copied.")}><Icon name="copy" size={14} />Copy link</Button>
                <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={async () => { if (await ask({ title: "Turn this link off?", message: "The client can no longer open it. The answers so far stay.", confirmLabel: "Turn it off" })) await run("off", () => endApprovalAction(clientId, a.id), "The link is off."); }}>Turn off</Button>
              </div>
            </div>
          );
        })}
        {!live.length && <p className="text-sm leading-6 text-slate-600">An approved post is planned right away. One sent back does not go out until you change it. A link works for {APPROVAL_DAYS} days.</p>}
        {!reachable && <Notice tone="amber">You are on this computer&apos;s own address (localhost). A client cannot open such a link; make it on the live site.</Notice>}
        <Button type="button" variant={live.length ? "secondary" : "primary"} className="w-full" onClick={() => setOpen(true)}><Icon name="send" size={14} />Send a month to the client</Button>
      </div>
      {open && <Send clientId={clientId} tz={tz} live={live} mailboxes={mailboxes} onClose={() => setOpen(false)} />}
    </Card>
  );
}
