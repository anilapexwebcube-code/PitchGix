"use client";
// Under a client link: its password, its last day, and an email that brings it to the client.
import { useState, useTransition } from "react";
import Link from "next/link";
import { emailLinkAction, linkBoxesAction, linkEndsAction, linkPasswordAction, showPasswordAction, type LinkRef } from "@/app/(app)/share-actions";
import { copyText } from "@/components/gmb/reviews/shared";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import type { LinkInfo } from "@/lib/share-links/rules";

const box = "rounded-xl border border-[var(--pgx-card-border)] p-3";
const showDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function LinkTools({ of, start, className }: { of: LinkRef; start: LinkInfo; className?: string }) {
  const [link, setLink] = useState(start), [password, setPassword] = useState(""), [day, setDay] = useState(start.ends ?? "");
  const [busy, go] = useTransition(), [boxes, setBoxes] = useState<{ id: string; email: string }[] | null>(null), [mail, setMail] = useState({ to: "", mailboxId: "", note: "" });
  // the page was loaded again after a change somewhere else
  const [from, setFrom] = useState(start);
  if (JSON.stringify(from) !== JSON.stringify(start)) { setFrom(start); setLink(start); setDay(start.ends ?? ""); }

  const run = <T extends object>(fn: () => Promise<({ ok: true } & T) | { ok: false; error: string }>, then: (r: T) => void) => go(async () => {
    const r = await fn().catch(() => ({ ok: false as const, error: "We couldn't reach the server. Try again." }));
    if (r.ok) then(r); else toast.error(r.error);
  });
  const show = () => run(() => showPasswordAction(of), (r) => { setPassword(r.password); setLink((l) => ({ ...l, fresh: false })); });
  const turn = (on: boolean) => run(() => linkPasswordAction(of, on), (r) => {
    setLink(r.link); setPassword("");
    if (on) show(); else toast.success("The password is off. Anyone with the link can open the report.");
  });
  const ends = (d: string) => run(() => linkEndsAction(of, d || null), (r) => { setLink(r.link); setDay(d); toast.success(d ? `The link works until ${showDay(d)}.` : "The link has no last day any more."); });
  const openMail = () => run(() => linkBoxesAction(of), (r) => { setBoxes(r.boxes); setMail((m) => ({ ...m, mailboxId: r.boxes[0]?.id ?? "" })); });

  return (
    <div className={cx("@container space-y-3", className)}>
      <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
        <div className={box}>
          <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-slate-900">Password</p><Badge dot tone={link.pass ? "green" : "gray"}>{link.pass ? "On" : "Off"}</Badge></div>
          {password ? (
            <div className="mt-2"><div className="flex gap-2"><Input readOnly value={password} aria-label="The new password" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 font-mono" /><Button type="button" size="sm" variant="secondary" onClick={() => void copyText(password, "Password copied.")}><Icon name="copy" size={14} />Copy</Button></div>
              <p className="mt-1.5 text-xs text-slate-600">Copy it now, it is shown only this once. Send it apart from the link.</p></div>
          ) : (
            <><p className="mt-1 text-xs text-slate-600">{link.fresh ? "A password was made with the link. You can look at it once." : link.pass ? "The report opens only with its password." : "Anyone with the link can open the report."}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {link.fresh && <Button type="button" size="sm" disabled={busy} onClick={show}><Icon name="eye" size={14} />Show it once</Button>}
                {!link.fresh && <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => turn(true)}>{link.pass ? "New password" : "Add a password"}</Button>}
                {link.pass && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => turn(false)}>Remove</Button>}
              </div></>
          )}
        </div>
        <div className={box}>
          <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-slate-900">Last day</p><Badge dot tone={link.ended ? "red" : link.ends ? "green" : "gray"}>{link.ended ? "Ended" : link.ends ? "Set" : "None"}</Badge></div>
          <p className="mt-1 text-xs text-slate-600">{link.ended ? `It stopped working after ${showDay(link.ends!)}.` : link.ends ? `It works until the end of ${showDay(link.ends)}.` : "It works until you turn it off."}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Input type="date" aria-label="Last day of the link" value={day} disabled={busy} onChange={(e) => setDay(e.target.value)} className="h-8 w-40 text-xs" />
            <Button type="button" size="sm" variant="secondary" disabled={busy || !day || day === link.ends} onClick={() => ends(day)}>Set</Button>
            {link.ends && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => ends("")}>Remove</Button>}
          </div>
        </div>
      </div>
      {!boxes ? <Button type="button" size="sm" variant="secondary" disabled={busy || link.ended} onClick={openMail}><Icon name="mailboxes" size={14} />Email the link</Button>
        : !boxes.length ? <p className={cx(box, "text-sm text-slate-600")}>To email the link from here, connect a <Link href="/mailboxes" className="font-medium text-brand-700 hover:underline">mailbox</Link> first. You can always copy the link and send it yourself.</p> : (
          <form className={cx(box, "space-y-3")} onSubmit={(e) => { e.preventDefault(); run(() => emailLinkAction(of, mail), () => { toast.success(`Sent to ${mail.to}.`); setBoxes(null); setMail({ to: "", mailboxId: "", note: "" }); }); }}>
            <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
              <Field label="Client's email"><Input type="email" required maxLength={200} value={mail.to} onChange={(e) => setMail({ ...mail, to: e.target.value })} /></Field>
              <Field label="Send from"><Select value={mail.mailboxId} onChange={(e) => setMail({ ...mail, mailboxId: e.target.value })} className="w-full">{boxes.map((b) => <option key={b.id} value={b.id}>{b.email}</option>)}</Select></Field>
            </div>
            <Field label="Note (optional)" hint={link.pass ? "The email says that a password follows. It does not contain it." : undefined}><Textarea rows={2} maxLength={1000} value={mail.note} onChange={(e) => setMail({ ...mail, note: e.target.value })} className="w-full" /></Field>
            <div className="flex gap-2"><Button size="sm" disabled={busy}>{busy ? "Sending…" : "Send"}</Button><Button type="button" size="sm" variant="ghost" onClick={() => setBoxes(null)}>Cancel</Button></div>
          </form>
        )}
    </div>
  );
}
