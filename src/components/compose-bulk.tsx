"use client";
// The parts of the Compose window for one email to many people: who gets it, from which mailboxes, the follow-ups,
// and the check before it starts.
import { useEffect, useId, useRef, type ReactNode } from "react";
import type { BulkOptions, CampaignKind } from "@/db/schema";
import type { ComposeSetup } from "@/lib/compose";
import { parseRecipients } from "@/lib/recipients";
import type { BulkPlan } from "@/lib/webmail/bulk";
import { KINDS, MAX_FOLLOW } from "@/lib/webmail/shared";
import { Icon } from "./icons";
import { MenuHead, MenuItem, Pop } from "./pop";
import { Notice, buttonClass, cx } from "./ui";

const row = "flex min-h-11 shrink-0 items-start gap-2 border-b border-[var(--pgx-card-border)] px-4 py-1.5";
const name = "w-14 shrink-0 pt-1.5 text-sm text-slate-500";
const pick = "inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-300 px-3 text-[0.8125rem] font-medium text-slate-700 outline-none hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-brand-500";
const num = (n: number) => n.toLocaleString("en-IN");

function Chosen({ children, label, onRemove }: { children: ReactNode; label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-8 max-w-full items-center gap-1 rounded-full border border-slate-300 bg-slate-50 pl-3 pr-1 text-sm text-slate-800">
      <span className="truncate">{children}</span>
      <button type="button" aria-label={`Remove ${label}`} onClick={onRemove} className="grid size-6 shrink-0 place-items-center rounded-full hover:bg-slate-200"><Icon name="x" size={12} /></button>
    </span>
  );
}

export function BulkFields({ setup, bulk, people, onPeople, onChange, onVariable }: {
  setup: ComposeSetup; bulk: BulkOptions; people: string; onPeople: (v: string) => void; onChange: (v: Partial<BulkOptions>) => void; onVariable: (text: string) => void;
}) {
  const id = useId(), typed = people.trim() ? parseRecipients(people) : null;
  const lists = setup.lists.filter((l) => bulk.lists.includes(l.id)), boxes = setup.mailboxes.filter((m) => bulk.mailboxes.includes(m.id));
  const flip = (all: string[], x: string) => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x]);
  return (
    <>
      <div className={row}>
        <span className={name}>From</span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {boxes.map((m) => <Chosen key={m.id} label={m.email} onRemove={() => onChange({ mailboxes: flip(bulk.mailboxes, m.id) })}>{m.email} <span className="text-xs text-slate-500">{m.status === "active" ? `${m.left} left today` : "not working"}</span></Chosen>)}
          <Pop label="Choose mailboxes" tip={false} className={pick} panel="w-80" trigger={<><Icon name="plus" size={13} />{boxes.length ? "Mailbox" : "Choose mailboxes"}</>}>
            {() => setup.mailboxes.map((m) => <MenuItem key={m.id} active={bulk.mailboxes.includes(m.id)} disabled={m.status !== "active"} onClick={() => onChange({ mailboxes: flip(bulk.mailboxes, m.id) })}>{m.email}<span className="block text-xs text-slate-500">{m.status === "active" ? `${m.left} of ${m.limit} left today` : "Not working"}</span></MenuItem>)}
          </Pop>
        </div>
      </div>
      <div className={row}>
        <span className={name}>To</span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {lists.map((l) => <Chosen key={l.id} label={l.name} onRemove={() => onChange({ lists: flip(bulk.lists, l.id) })}>{l.name} <span className="text-xs text-slate-500">{num(l.n)}</span></Chosen>)}
            {setup.lists.length > 0 && (
              <Pop label="Choose lists" tip={false} className={pick} panel="w-72" trigger={<><Icon name="lists" size={14} />{lists.length ? "List" : "Choose lists"}</>}>
                {() => setup.lists.map((l) => <MenuItem key={l.id} active={bulk.lists.includes(l.id)} onClick={() => onChange({ lists: flip(bulk.lists, l.id) })}>{l.name}<span className="ml-2 text-xs text-slate-500">{num(l.n)}</span></MenuItem>)}
              </Pop>
            )}
          </div>
          <textarea aria-label="Addresses" value={people} onChange={(e) => onPeople(e.target.value)} rows={people ? 3 : 1} spellCheck={false} autoCapitalize="off" placeholder={setup.lists.length ? "Or paste addresses: Ann <ann@site.com>, bob@site.com" : "Paste addresses: Ann <ann@site.com>, bob@site.com"}
            className="block max-h-40 w-full resize-y bg-transparent py-1 text-sm text-slate-900 outline-none placeholder:text-slate-500 max-sm:text-base" />
          {typed && <p className="pb-1 text-xs text-slate-500">{num(typed.people.length)} {typed.people.length === 1 ? "address" : "addresses"}{typed.bad.length > 0 && <span className="text-red-700">. Not an email address: {typed.bad.slice(0, 3).join(", ")}{typed.bad.length > 3 ? ` and ${typed.bad.length - 3} more` : ""}</span>}. Nobody sees the others.</p>}
        </div>
      </div>
      <div className={cx(row, "flex-wrap items-center gap-y-1.5")}>
        <label htmlFor={`${id}-kind`} className={cx(name, "pt-0")}>Type</label>
        <select id={`${id}-kind`} value={bulk.kind} onChange={(e) => onChange({ kind: e.target.value as CampaignKind })} className="h-8 cursor-pointer rounded-full border border-slate-300 bg-surface px-3 pr-7! text-[0.8125rem] font-medium text-slate-800">
          {Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <Pop label="Insert a detail of the person" tip={false} keepFocus className={pick} panel="w-72" trigger={<><Icon name="user" size={14} />Insert name or detail</>}>
          {(shut) => <><MenuHead>Filled in for each person</MenuHead>{setup.variables.map((v) => <MenuItem key={v.key} onClick={() => { shut(); onVariable(v.key === "first_name" ? "{{first_name|there}}" : `{{${v.key}}}`); }}>{v.label}</MenuItem>)}</>}
        </Pop>
        <label className="ml-auto inline-flex h-8 cursor-pointer items-center gap-2 text-[0.8125rem] text-slate-700"><input type="checkbox" checked={bulk.unsubscribe} onChange={(e) => onChange({ unsubscribe: e.target.checked })} className="size-4 accent-brand-600" />Way to unsubscribe</label>
      </div>
    </>
  );
}

/** Emails to those who have not answered. They go into the same thread. */
export function FollowUps({ list, onChange }: { list: BulkOptions["follow"]; onChange: (v: BulkOptions["follow"]) => void }) {
  const set = (i: number, v: Partial<BulkOptions["follow"][number]>) => onChange(list.map((f, n) => (n === i ? { ...f, ...v } : f)));
  return (
    <div className="mx-4 mb-3 space-y-2">
      {list.map((f, i) => (
        <fieldset key={i} className="rounded-xl border border-[var(--pgx-card-border)] bg-slate-50 p-3">
          <div className="flex items-center gap-2 text-sm text-slate-700">
            <Icon name="reply" size={15} />
            <label className="flex flex-wrap items-center gap-1.5">No answer after <input type="number" min={1} max={60} value={f.days} onChange={(e) => set(i, { days: Math.max(1, Math.min(60, Math.floor(Number(e.target.value)) || 1)) })} className="h-8 w-16 rounded-lg border border-slate-300 bg-surface px-2 text-sm tabular-nums" /> days: send</label>
            <button type="button" aria-label={`Remove follow-up ${i + 1}`} onClick={() => onChange(list.filter((_, n) => n !== i))} className="ml-auto grid size-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-200"><Icon name="x" size={14} /></button>
          </div>
          <textarea aria-label={`Follow-up ${i + 1}`} value={f.text} onChange={(e) => set(i, { text: e.target.value })} rows={3} maxLength={20_000} placeholder="Hi {{first_name|there}}, did you have time to look at my last email?" className="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-slate-900 max-sm:text-base" />
        </fieldset>
      ))}
      {list.length < MAX_FOLLOW && <button type="button" onClick={() => onChange([...list, { days: 3, text: "" }])} className="inline-flex h-8 items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"><Icon name="plus" size={14} />Add a follow-up for people who do not answer</button>}
    </div>
  );
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => <div className="flex gap-3 py-2 text-sm"><dt className="w-28 shrink-0 text-slate-500">{label}</dt><dd className="min-w-0 flex-1 text-slate-900">{children}</dd></div>;

/** Covers the window: the numbers, and what should be fixed. */
export function BulkReview({ plan, at, busy, onBack, onTest, onStart }: { plan: BulkPlan; at: string | null; busy: boolean; onBack: () => void; onTest: () => void; onStart: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector<HTMLElement>("h3")?.focus(); }, []);
  const ok = plan.people > 0 && !plan.missing.length && plan.perDay > 0;
  return (
    <div ref={box} role="group" aria-label="Check before sending" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onBack(); } }} className="absolute inset-0 top-11 z-10 flex flex-col bg-surface">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <h3 tabIndex={-1} className="text-lg font-semibold text-slate-900 outline-none">{plan.people ? `${num(plan.people)} ${plan.people === 1 ? "person gets" : "people get"} this email` : "Nobody can get this email"}</h3>
        <dl className="mt-2 divide-y divide-[var(--pgx-line)]">
          {plan.skipped.length > 0 && <Line label="Left out">{plan.skipped.map((s) => <span key={s.why} className="block">{num(s.n)} {s.why}</span>)}</Line>}
          {plan.bad.length > 0 && <Line label="Not readable"><span className="break-words text-red-700">{plan.bad.join(", ")}</span></Line>}
          {plan.fresh > 0 && <Line label="New">{num(plan.fresh)} {plan.fresh === 1 ? "address is" : "addresses are"} added to your contacts</Line>}
          <Line label="From">{plan.mailboxes.join(", ")}</Line>
          <Line label="Sending">{plan.perDay === 0 ? <span className="text-red-700">These mailboxes cannot send anything with their hours and daily limit.</span> : <>{at ? `Starts ${at}. ` : ""}{plan.days <= 1 ? "Goes out in one day" : `Takes about ${num(plan.days)} sending days`}, up to {num(plan.perDay)} a day{at ? "" : ` (${num(plan.today)} still today)`}. Campaigns that are already running share this limit.</>}</Line>
          <Line label="You will see">{plan.tracked ? "Who opened it, who clicked which link, who answered and what bounced" : "Who answered and what bounced. Opens and clicks are not counted: tracking is off, or PitchGix has no public address"}</Line>
          <Line label="Unsubscribe">{plan.unsubscribeByLink ? "With one click" : plan.tips.some((x) => x.startsWith("There is no way to unsubscribe")) ? "Not in the email" : "By answering the email"}</Line>
        </dl>
        {plan.missing.length > 0 && <div className="mt-3"><Notice tone="red">{plan.missing.map((m) => <span key={m.key} className="block">{num(m.n)}{plan.part ? " or more" : ""} {m.n === 1 ? "person has" : "people have"} no {`{{${m.key}}}`}. Write {`{{${m.key}|there}}`} with a word that fits them.</span>)}</Notice></div>}
        {plan.tips.length > 0 && <div className="mt-3"><Notice tone="amber"><b className="font-semibold">Better chances to reach the inbox</b><ul className="mt-1 list-disc space-y-1 pl-4">{plan.tips.map((x) => <li key={x}>{x}</li>)}</ul></Notice></div>}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pgx-card-border)] px-4 py-3">
        <button type="button" onClick={onStart} disabled={busy || !ok} className={buttonClass("primary")}>{busy ? "Starting…" : at ? "Plan it" : `Send to ${num(plan.people)}`}</button>
        <button type="button" onClick={onBack} disabled={busy} className={buttonClass("secondary")}>Back to the email</button>
        <button type="button" onClick={onTest} disabled={busy} className={cx(buttonClass("ghost"), "ml-auto")}><Icon name="spam" size={15} />Spam test first</button>
      </div>
    </div>
  );
}
