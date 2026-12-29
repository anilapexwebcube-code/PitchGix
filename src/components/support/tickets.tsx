"use client";
// What the user and the admin support panels share: the number cards, the filters, the ticket list and a ticket's details.
import { type ReactNode } from "react";
import { Dialog, LocalTime } from "@/components/gmb/reviews/shared";
import { Icon, type IconName } from "@/components/icons";
import { CountUp, GlowCard } from "@/components/premium";
import { Badge, Button, EmptyState, Input, Select, cx } from "@/components/ui";
import { TicketFiles } from "./files";
import { RICH_TEXT, RichText, wordsOf } from "./rich-text";
import { ISSUE_LABEL, PRIORITY_LABEL, STATUSES, STATUS_LABEL, type Person, type Status, type Ticket } from "@/lib/support/tickets";
import { useDelete, useStatus } from "./store";

/** Whose panel it is: a customer reads their own tickets, the team manages everyone's. */
export type Side = "customer" | "team";
export type StatusFilter = Status | "all";

/* ---------- Numbers ---------- */

const CARDS: { status: StatusFilter; label: string; note: string; icon: IconName; tone: string }[] = [
  { status: "all", label: "All Tickets", note: "Every status", icon: "headset", tone: "bg-brand-50 text-brand-700" },
  { status: "open", label: "Open Tickets", note: "Not started", icon: "inbox", tone: "bg-sky-50 text-sky-700" },
  { status: "in_progress", label: "In Progress", note: "Team is on it", icon: "clock", tone: "bg-amber-50 text-amber-800" },
  { status: "resolved", label: "Resolved", note: "Solved", icon: "check", tone: "bg-emerald-50 text-emerald-700" },
  { status: "closed", label: "Closed", note: "Finished", icon: "folder", tone: "bg-violet-50 text-violet-700" },
];
const countOf = (tickets: Ticket[], s: StatusFilter) => (s === "all" ? tickets.length : tickets.filter((t) => t.status === s).length);

/** The number cards of the main dashboard, for all tickets and for each status. A press filters the list by it, a second press shows all again. */
export function StatusCards({ tickets, value, onChange }: { tickets: Ticket[]; value: StatusFilter; onChange: (s: StatusFilter) => void }) {
  return (
    <section aria-label="Tickets by status" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-6 xl:grid-cols-5">
      {CARDS.map((c, i) => {
        const on = value === c.status;
        return (
          <GlowCard key={c.status} className={cx("transition-colors hover:border-brand-400 xl:col-span-1", i === 0 ? "col-span-2 lg:col-span-3" : i === 1 ? "lg:col-span-3" : "lg:col-span-2", on && "!border-brand-500 ring-1 ring-brand-500")}>
            <button type="button" aria-pressed={on} onClick={() => onChange(on ? "all" : c.status)} className="pgx-press flex size-full items-start gap-3.5 rounded-2xl p-5 text-left xl:max-2xl:gap-3 xl:max-2xl:p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 max-sm:gap-3 max-sm:p-3.5">
              <span className={cx("grid size-11 shrink-0 place-items-center rounded-xl max-sm:size-9", c.tone)}><Icon name={c.icon} size={21} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.8125rem] font-medium text-slate-500">{c.label}</span>
                <span className="block font-mono text-[1.75rem] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-slate-900"><CountUp to={countOf(tickets, c.status)} separator="," duration={0.9} /></span>
                <span className="mt-0.5 block text-xs text-slate-500 max-sm:hidden">{c.note}</span>
              </span>
            </button>
          </GlowCard>
        );
      })}
    </section>
  );
}

/* ---------- Filters ---------- */

const TABS = ["all", "open", "in_progress", "resolved"] as const;
/** The status filter as tabs, without numbers: those are on the cards, which also have the closed tickets. */
export function StatusTabs({ value, onChange }: { value: StatusFilter; onChange: (s: StatusFilter) => void }) {
  return (
    <div role="group" aria-label="Filter by status" className="pgx-seg pgx-seg-scroll ![scrollbar-width:none]">
      {TABS.map((s) => <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(s)}>{s === "all" ? "All" : STATUS_LABEL[s]}</button>)}
    </div>
  );
}

/** Every word must be somewhere in the ticket: its number, subject, description or issue type, or (for the team) the customer. */
export function matches(t: Ticket, q: string, side: Side, me: Person) {
  const from = t.customer ?? me;
  const text = [`#${t.id}`, t.subject, wordsOf(t.body), ISSUE_LABEL[t.issue], ...(side === "team" ? [from.name, from.email] : [])].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

export function TicketSearch({ value, onChange, placeholder }: { value: string; onChange: (q: string) => void; placeholder: string }) {
  return (
    <div role="search" className="relative min-w-0 flex-1">
      <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
      <Input type="search" value={value} onChange={(e) => onChange(e.target.value)} maxLength={100} placeholder={placeholder} aria-label="Search tickets" style={{ paddingLeft: "2.5rem" }} />
    </div>
  );
}

/* ---------- One ticket ---------- */

const STATUS_TONE = { open: "blue", in_progress: "amber", resolved: "green", closed: "gray" } as const;
const PRIORITY_TONE = { low: "gray", medium: "blue", high: "amber", urgent: "red" } as const;

/** Chosen by whoever opens the ticket, and only shown after that, to the team too. */
const PriorityOf = ({ t }: { t: Ticket }) => <Badge tone={PRIORITY_TONE[t.priority]}>{PRIORITY_LABEL[t.priority]}</Badge>;

function StatusSelect({ t }: { t: Ticket }) {
  const [status, setStatus] = useStatus(t);
  return (
    <Select value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label={`Status of ticket ${t.id}`} className="h-9 w-full">
      {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
    </Select>
  );
}

/** The status: a control for the team, a label for the customer. */
const StatusOf = ({ t, side }: { t: Ticket; side: Side }) =>
  side === "team" ? <StatusSelect t={t} /> : <Badge tone={STATUS_TONE[t.status]} dot>{STATUS_LABEL[t.status]}</Badge>;

/** For the team only: a small button in the list, and one with its name in the details. */
function DeleteTicket({ t, small }: { t: Ticket; small?: boolean }) {
  const [busy, remove] = useDelete(t);
  if (!small) return <Button type="button" variant="danger" disabled={busy} onClick={remove}><Icon name="trash" size={15} />{busy ? "Deleting…" : "Delete ticket"}</Button>;
  return (
    <button type="button" disabled={busy} onClick={remove} aria-label={`Delete ticket ${t.id}`} title="Delete ticket"
      className="grid size-9 place-items-center rounded-[var(--pgx-r-ctl)] text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-500 disabled:opacity-50">
      <Icon name="trash" size={16} />
    </button>
  );
}

function Avatar({ name }: { name: string }) {
  const text = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  return <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">{text}</span>;
}

const Customer = ({ from }: { from: Person }) => (
  <div className="flex min-w-0 items-center gap-2.5">
    <Avatar name={from.name} />
    <div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800">{from.name}</p><p title={from.email} className="truncate text-xs text-slate-500">{from.email}</p></div>
  </div>
);

export function TicketDetails({ t, side, me, onClose }: { t: Ticket; side: Side; me: Person; onClose: () => void }) {
  const fact = (label: string, value: ReactNode, className?: string) => <div className={cx("min-w-0", className)}><dt className="mb-1 text-xs font-medium text-slate-500">{label}</dt><dd className="break-words text-sm font-medium text-slate-800">{value}</dd></div>;
  const heading = "mb-1.5 text-xs font-medium text-slate-500";
  return (
    <Dialog title={t.subject} description={<>Ticket #{t.id}, created <LocalTime iso={t.openedAt} />{t.updatedAt !== t.openedAt && <>, updated <LocalTime iso={t.updatedAt} /></>}</>} onClose={onClose}>
      <div className="space-y-5">
        <dl className={cx("grid grid-cols-2 gap-4", side === "customer" && "sm:grid-cols-[minmax(0,1fr)_8rem_8rem]")}>
          {side === "team" && fact("Customer", <Customer from={t.customer ?? me} />, "max-sm:col-span-2")}
          {fact("Issue type", ISSUE_LABEL[t.issue], "max-sm:col-span-2")}
          {fact("Priority", <PriorityOf t={t} />)}
          {fact("Status", <StatusOf t={t} side={side} />)}
        </dl>
        <section>
          <h3 className={heading}>Description</h3>
          <div className={cx(RICH_TEXT, "rounded-xl border border-line bg-surface-2 px-4 py-3")}><RichText doc={t.body} /></div>
        </section>
        {t.files.length > 0 && <section><h3 className={heading}>Attachments</h3><TicketFiles files={t.files} /></section>}
        {side === "team" && <div className="flex justify-end border-t border-line pt-4"><DeleteTicket t={t} /></div>}
      </div>
    </Dialog>
  );
}

/* ---------- Ticket list ---------- */

// columns on a wide screen; below it each ticket is a small block of its own
const GRID = {
  team: "grid grid-cols-[4.5rem_minmax(0,1fr)_auto] gap-x-3 gap-y-3 xl:grid-cols-[minmax(0,1fr)_14rem_6rem_9rem_10.5rem_2.25rem] xl:gap-x-4",
  customer: "grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-2.5 gap-y-3 xl:grid-cols-[minmax(0,1fr)_8rem_9rem_10.5rem] xl:gap-x-4",
};
const HEADINGS = { team: ["Ticket", "Customer", "Priority", "Status", "Created", ""], customer: ["Ticket", "Priority", "Status", "Created"] };

export function TicketList({ list, side, me, onOpen, empty }: { list: Ticket[]; side: Side; me: Person; onOpen: (id: number) => void; empty: { title: string; description: string; action?: ReactNode } }) {
  return (
    <div className="overflow-clip rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
      {!list.length ? <EmptyState {...empty} /> : (
        <>
          <div aria-hidden className={cx(GRID[side], "border-b border-line bg-surface-2 px-5 py-2.5 text-xs font-medium text-slate-600 max-xl:hidden")}>{HEADINGS[side].map((h) => <span key={h}>{h}</span>)}</div>
          <ul aria-label="Tickets" className="divide-y divide-line">
            {list.map((t) => (
              <li key={t.id} className={cx(GRID[side], "relative items-center px-4 py-3.5 transition-colors hover:bg-slate-50 sm:px-5")}>
                <div className="min-w-0 max-xl:col-span-full">
                  {/* its ::after covers the row, so a press anywhere on it opens the ticket; the status control and the delete button lie above it */}
                  <button type="button" aria-haspopup="dialog" onClick={() => onOpen(t.id)} className="block max-w-full break-words text-left text-sm font-semibold text-slate-900 outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand-500">{t.subject}</button>
                  <p className="mt-0.5 truncate text-xs text-slate-500">#{t.id} · {ISSUE_LABEL[t.issue]}</p>
                </div>
                {side === "team" && <div className="min-w-0 max-xl:col-span-2"><Customer from={t.customer ?? me} /></div>}
                <div className={cx(side === "team" && "max-xl:order-2")}><PriorityOf t={t} /></div>
                <div className={cx(side === "team" && "relative z-[1] max-xl:order-2 max-xl:col-span-2 max-xl:mr-11")}><StatusOf t={t} side={side} /></div>
                <p className="text-xs text-slate-500 max-xl:order-1 max-xl:text-right xl:text-[0.8125rem]"><LocalTime iso={t.openedAt} /></p>
                {side === "team" && <div className="relative z-[1] justify-self-end max-xl:absolute max-xl:bottom-3.5 max-xl:right-4 sm:max-xl:right-5"><DeleteTicket t={t} small /></div>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
