"use client";
// The buttons above a finished scan: share with the client, schedule, and what to do next.
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Button, Input } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { InlineAction } from "@/components/forms";
import { toast } from "@/components/toast";
import { EmailSwitch, RuleFields } from "@/components/gmb/grid/parts";
import type { ScheduleRule } from "@/lib/gmb/grid/types";
import { LinkTools } from "@/components/share/link-tools";
import type { LinkInfo } from "@/lib/share-links/rules";
import { scheduleFromScan, shareAction } from "../actions";

/** A button that opens a small window. */
function Popup({ icon, label, title, children }: { icon: IconName; label: string; title: string; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); }, [open]);
  const close = () => setOpen(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}><Icon name={icon} size={16} /> {label}</Button>
      <dialog ref={ref} aria-label={title} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        className="pgx-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-surface p-0 text-slate-900 shadow-2xl">
        {open && (
          <div className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{title}</h2>
              <button type="button" aria-label="Close" onClick={close} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Icon name="x" size={18} /></button></div>
            {children(close)}
          </div>
        )}
      </dialog>
    </>
  );
}

export function ShareButton({ id, link: info }: { id: string; link: LinkInfo | null }) {
  const link = info?.url;
  return (
    <Popup icon="share" label={link ? "Shared" : "Share"} title="Share with the client">
      {() => (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">A read-only report that opens without signing in. Anyone with the link can see it.</p>
          {info && link ? (
            <>
              <Input readOnly value={link} aria-label="Client link" className="w-full font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Link copied."), () => toast.error("Copy did not work. Select the link and copy it."))}>Copy link</Button>
                <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center px-2 text-xs font-medium text-brand-700 hover:underline">Open</a>
                <InlineAction action={shareAction} fields={{ id, on: "0" }} label="Turn off link" variant="danger" />
              </div>
              <LinkTools of={{ kind: "grid", id }} start={info} />
            </>
          ) : <InlineAction action={shareAction} fields={{ id, on: "1" }} label="Create client link" variant="primary" pendingText="Creating…" />}
        </div>
      )}
    </Popup>
  );
}

export function ScheduleButton(p: { id: string; zones: string[]; rule: ScheduleRule; mailbox: string | null; credits: number }) {
  return <Popup icon="clock" label="Schedule" title="Schedule this scan">{(close) => <ScheduleForm {...p} close={close} />}</Popup>;
}

function ScheduleForm({ id, zones, rule: first, mailbox, credits, close }: { id: string; zones: string[]; rule: ScheduleRule; mailbox: string | null; credits: number; close: () => void }) {
  const [rule, setRule] = useState(first);
  const [emailMe, setEmailMe] = useState(false);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Scans the same grid again by itself, so you can see how the ranks change. Each run uses {credits} grid credits.</p>
      <RuleFields rule={rule} onChange={setRule} zones={zones} />
      <EmailSwitch checked={emailMe} onChange={setEmailMe} mailbox={mailbox} />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button type="button" className="w-full" disabled={busy} onClick={() => start(async () => {
        const r = await scheduleFromScan(id, rule, emailMe).catch(() => ({ ok: false as const, error: "The schedule could not be saved. Try again." }));
        if (!r.ok) { setError(r.error); return; }
        toast.success(`Scheduled. The next scan runs on ${new Date(r.next).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: rule.timezone })}.`);
        close();
      })}>{busy ? "Saving…" : "Save schedule"}</Button>
    </div>
  );
}

/** What to do with a weak result: the PitchGix tools that help. */
export function BoostMenu({ items }: { items: { href: string; label: string; note: string }[] }) {
  if (!items.length) return null;
  return (
    <Popup icon="sparkle" label="Improve ranks" title="Improve the ranks">
      {(close) => (
        <ul className="space-y-2">{items.map((x) => (
          <li key={x.href}><Link href={x.href} onClick={close} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 hover:border-brand-500">
            <span><span className="block text-sm font-medium text-slate-900">{x.label}</span><span className="block text-xs text-slate-500">{x.note}</span></span><Icon name="chevronRight" size={16} /></Link></li>
        ))}</ul>
      )}
    </Popup>
  );
}
