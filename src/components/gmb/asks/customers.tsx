"use client";
// The customer list with its actions, and the three ways to fill it: one by one, from a file, from another tool.
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Field, Input, Notice, Table, Td, Th, cx } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { LocalTime, copyText, useRun } from "@/components/gmb/reviews/shared";
import type { CustomerItem } from "@/lib/gmb/asks/types";
import { addCustomerAction, hookAction, jobDoneAction, removeCustomerAction, sendNowAction } from "@/app/(app)/gmb/get-reviews/actions";
import { ImportCustomers } from "./import-customers";

const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
const SOURCE = { manual: "Added by hand", csv: "From a file", hook: "From another tool" };

function State({ c }: { c: CustomerItem }) {
  const [tone, label, note] = ((): ["gray" | "blue" | "violet" | "green" | "red" | "amber", string, ReactNode] => {
    switch (c.status) {
      case "reviewed": return ["green", "Likely reviewed", <>by {c.reviewer}{c.reviewedAt && <>, {day(c.reviewedAt)}</>}</>];
      case "unsubscribed": return ["amber", "Stopped", c.error || "Wants no more emails"];
      case "bounced": return ["red", "Stopped", c.error || "The address does not work"];
      case "reminded": return ["violet", "Reminded", c.remindedAt && <LocalTime iso={c.remindedAt} />];
      case "asked": return ["blue", "Asked", c.nextAt ? <>Reminder <LocalTime iso={c.nextAt} /></> : c.askedAt && <LocalTime iso={c.askedAt} />];
      default: return c.nextAt ? ["blue", "Scheduled", <LocalTime key="t" iso={c.nextAt} />] : ["gray", "Waiting", c.jobDate ? "The automation is off" : "Job not done yet"];
    }
  })();
  return <div><Badge tone={tone} dot>{label}</Badge>{note && <p className="mt-1 text-xs text-slate-500">{note}</p>}{c.error && c.status !== "unsubscribed" && c.status !== "bounced" && <p className="mt-0.5 max-w-56 text-xs text-red-700 dark:text-red-300">{c.error}</p>}</div>;
}

export function CustomerTable({ clientId, rows, canSend }: { clientId: string; rows: CustomerItem[]; canSend: boolean }) {
  const { busy, run } = useRun();
  const ask = useConfirm();
  return (
    <Table>
      <thead><tr><Th>Customer</Th><Th>Job done</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
      <tbody>
        {rows.map((c) => {
          const stopped = c.status === "unsubscribed" || c.status === "bounced", mine = busy.endsWith(c.id);
          return (
            <tr key={c.id}>
              <Td><p className="font-medium text-slate-900">{c.name}</p><p className="text-xs text-slate-500">{c.email}</p>{c.phone && <p className="text-xs text-slate-500">{c.phone}</p>}<p className="text-xs text-slate-500">{SOURCE[c.source]}</p></Td>
              <Td className="whitespace-nowrap">{c.jobDate ? day(c.jobDate) : "Not yet"}</Td>
              <Td><State c={c} /></Td>
              <Td>
                <div className="flex flex-wrap justify-end gap-2">
                  {c.status === "new" && !c.jobDate && <Button type="button" size="sm" variant="secondary" disabled={mine} onClick={() => run(`done${c.id}`, () => jobDoneAction(clientId, c.id), "Marked as done today.")}><Icon name="check" size={13} />Job done</Button>}
                  {(c.status === "new" || c.status === "asked") && (
                    <Button type="button" size="sm" variant="secondary" disabled={mine || !canSend} title={canSend ? undefined : "Pick a mailbox in the automation settings first"} onClick={async () => {
                      const reminder = c.status === "asked";
                      if (await ask({ title: reminder ? "Send the reminder now?" : "Send the request now?", message: `${c.name} (${c.email}) gets the ${reminder ? "one reminder" : "review request"} right away.`, confirmLabel: "Send it" })) await run(`send${c.id}`, () => sendNowAction(clientId, c.id), `Sent to ${c.email}.`);
                    }}><Icon name="send" size={13} />{busy === `send${c.id}` ? "Sending…" : c.status === "asked" ? "Remind now" : "Send now"}</Button>
                  )}
                  {!stopped && (
                    <Button type="button" size="sm" variant="danger" disabled={mine} aria-label={`Remove ${c.name}`} onClick={async () => {
                      if (await ask({ title: "Remove this customer?", message: `${c.name} leaves the list and gets no more emails from it. What was already sent stays in the log.`, confirmLabel: "Remove", tone: "danger" })) await run(`gone${c.id}`, () => removeCustomerAction(clientId, c.id), "Removed.");
                    }}><Icon name="x" size={13} /></Button>
                  )}
                </div>
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

function AddOne({ clientId, today }: { clientId: string; today: string }) {
  const empty = { name: "", email: "", phone: "", jobDate: today, done: true };
  const [f, setF] = useState(empty);
  const { busy, run } = useRun();
  const set = (v: Partial<typeof f>) => setF((x) => ({ ...x, ...v }));
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await run("add", () => addCustomerAction(clientId, f), `${f.name.trim()} is on the list.`)) setF({ ...empty, done: f.done }); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><Input value={f.name} onChange={(e) => set({ name: e.target.value })} required maxLength={80} autoComplete="off" /></Field>
        <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} required maxLength={254} autoComplete="off" /></Field>
        <Field label="Phone (optional)"><Input type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} maxLength={40} autoComplete="off" /></Field>
        <Field label="Job done on"><Input type="date" value={f.done ? f.jobDate : ""} disabled={!f.done} required={f.done} onChange={(e) => set({ jobDate: e.target.value })} /></Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!f.done} onChange={(e) => set({ done: !e.target.checked })} />The job is not done yet</label>
        <Button disabled={!!busy}><Icon name="plus" size={14} />{busy ? "Adding…" : "Add the customer"}</Button>
      </div>
    </form>
  );
}

function Hook({ clientId, url, reachable }: { clientId: string; url: string | null; reachable: boolean }) {
  const { busy, run } = useRun();
  const ask = useConfirm();
  const sample = `{ "name": "Asha Verma", "email": "asha@example.com", "phone": "+91 98765 43210", "jobDoneAt": "2026-10-20" }`;
  if (!url) return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p className="max-w-xl text-sm leading-relaxed text-slate-600">When a job is finished in your booking, invoice or CRM tool, Zapier can put that customer on this list by itself. For that, this business needs its own secret address.</p>
      <Button type="button" disabled={!!busy} onClick={() => run("hook", () => hookAction(clientId, true), "Your address is ready.")}><Icon name="code" size={14} />Make the address</Button>
    </div>
  );
  return (
    <div className="space-y-4">
      {!reachable && <Notice tone="amber">This is a test address on this computer. Zapier runs on the internet and cannot reach it. Copy the address from this same page on your live PitchGix site.</Notice>}
      <div className="flex items-center gap-1.5 rounded-xl border border-line bg-surface-2 p-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">{url}</span>
        <Button type="button" size="sm" variant="secondary" onClick={() => copyText(url, "Address copied.")}><Icon name="copy" size={13} />Copy</Button>
      </div>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
        <li>In Zapier, start a Zap with the tool you use and its “job finished” or “invoice paid” event.</li>
        <li>As the action, pick <b className="font-semibold">Webhooks by Zapier</b>, then <b className="font-semibold">POST</b>.</li>
        <li>Paste the address above as the URL and choose <b className="font-semibold">json</b> as the payload type.</li>
        <li>Under Data, add <code>name</code>, <code>email</code>, <code>phone</code> and <code>jobDoneAt</code>, and pick the matching field of your tool for each.</li>
        <li>Test it. The customer shows up in the list here, then switch the Zap on.</li>
      </ol>
      <pre className="overflow-x-auto rounded-xl border border-line bg-surface-2 p-3 font-mono text-xs text-slate-700">{sample}</pre>
      <p className="text-xs leading-5 text-slate-500">The address is for tools, not a page to open. Without jobDoneAt the job counts as done today. The same email twice adds nobody twice. A <code>timezone</code> such as Europe/London makes the email arrive in the customer&apos;s own morning. Keep the address private: anyone who has it can add customers.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={async () => { if (await ask({ title: "Make a new address?", message: "The old address stops working at once. Paste the new one into your Zap.", confirmLabel: "Make a new one" })) await run("hook", () => hookAction(clientId, true), "New address made. The old one stopped."); }}><Icon name="refresh" size={13} />New address</Button>
        <Button type="button" size="sm" variant="danger" disabled={!!busy} onClick={async () => { if (await ask({ title: "Switch the address off?", message: "Other tools can no longer add customers here.", confirmLabel: "Switch it off", tone: "danger" })) await run("hook", () => hookAction(clientId, false), "The address is off."); }}>Switch off</Button>
      </div>
    </div>
  );
}

const ADD: { key: "one" | "file" | "hook"; label: string; icon: IconName }[] = [{ key: "one", label: "Add one", icon: "plus" }, { key: "file", label: "Import a file", icon: "contacts" }, { key: "hook", label: "Zapier and other tools", icon: "code" }];

/** The buttons above the list; the chosen one opens below them. */
export function AddCustomers({ clientId, today, timezone, hook, reachable, start }: { clientId: string; today: string; timezone: string; hook: string | null; /** false on localhost: other tools cannot reach the address */ reachable: boolean; start: boolean }) {
  const [open, setOpen] = useState<(typeof ADD)[number]["key"] | null>(start ? "one" : null);
  const router = useRouter();
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {ADD.map((a) => <button key={a.key} type="button" aria-expanded={open === a.key} aria-controls="add-customers" onClick={() => setOpen(open === a.key ? null : a.key)} className={cx("inline-flex items-center gap-1.5 rounded-[var(--pgx-r-ctl)] border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500", open === a.key ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-300 bg-surface text-slate-700 hover:border-slate-400")}><Icon name={a.icon} size={14} />{a.label}{a.key === "hook" && hook && <span className="size-1.5 rounded-full bg-emerald-500" title="On" />}</button>)}
      </div>
      {open && (
        <div id="add-customers" className="mt-4 rounded-xl border border-line p-4">
          {open === "one" ? <AddOne clientId={clientId} today={today} /> : open === "file" ? <ImportCustomers clientId={clientId} timezone={timezone} onDone={() => { setOpen(null); router.refresh(); }} /> : <Hook clientId={clientId} url={hook} reachable={reachable} />}
        </div>
      )}
    </div>
  );
}
