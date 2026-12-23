"use client";
// Who was asked, and the private notes customers left on the request page.
import { Badge, Button, Table, Td, Th, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { LocalTime, useRun } from "@/components/gmb/reviews/shared";
import type { NoteItem, RequestItem } from "@/lib/gmb/asks/types";
import { hideRequestAction, noteAction } from "@/app/(app)/gmb/get-reviews/actions";

const CHANNEL = { email: "Email", sms: "Text message", whatsapp: "WhatsApp" };

export function RequestLog({ clientId, rows }: { clientId: string; rows: RequestItem[] }) {
  const { busy, run } = useRun();
  return (
    <Table>
      <thead><tr><Th>Customer</Th><Th>How</Th><Th>When</Th><Th>Result</Th><Th><span className="sr-only">Remove</span></Th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td><p className="font-medium text-slate-900">{r.name || "No name"}</p><p className="text-xs text-slate-500">{r.to}</p></Td>
            <Td>{CHANNEL[r.channel]}<p className="text-xs text-slate-500">{[r.reminder && "Reminder", r.auto && "Automation"].filter(Boolean).join(" · ")}</p></Td>
            <Td><LocalTime iso={r.at} /></Td>
            <Td>{r.reviewer ? <><Badge tone="green" dot>Likely reviewed</Badge><p className="mt-1 text-xs text-slate-500">by {r.reviewer}</p></> : <Badge tone={r.status === "failed" ? "red" : "blue"} dot>{r.status === "failed" ? "Not sent" : r.status === "sending" ? "Sending" : r.channel === "email" ? "Sent" : "Opened"}</Badge>}{r.error && <p className="mt-1 max-w-64 text-xs text-slate-500">{r.error}</p>}</Td>
            <Td className="text-right"><Button type="button" size="sm" variant="danger" disabled={busy === r.id} aria-label={`Take ${r.name || r.to || "this entry"} off the log`} onClick={() => run(r.id, () => hideRequestAction(clientId, r.id), "Taken off the log.")}><Icon name="x" size={13} /></Button></Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export function Notes({ clientId, rows }: { clientId: string; rows: NoteItem[] }) {
  const { busy, run } = useRun();
  const ask = useConfirm();
  return (
    <ul className="divide-y divide-line">
      {rows.map((n) => (
        <li key={n.id} className={cx("px-5 py-4", !n.read && "bg-brand-50/50")}>
          <div className="flex flex-wrap items-center gap-2 text-sm"><Badge tone={n.rating <= 2 ? "red" : "amber"}>{n.rating} of 5</Badge><b className="font-semibold text-slate-900">{n.name || "No name"}</b>{n.contact && <span className="min-w-0 text-slate-500 [overflow-wrap:anywhere]">{n.contact}</span>}<span className="text-xs text-slate-500 sm:ml-auto"><LocalTime iso={n.at} /></span></div>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]">{n.note}</p>
          <div className="mt-3 flex gap-2">
            {!n.read && <Button type="button" size="sm" variant="secondary" disabled={busy === n.id} onClick={() => run(n.id, () => noteAction(clientId, [n.id], "read"))}><Icon name="check" size={13} />Mark as read</Button>}
            <Button type="button" size="sm" variant="danger" disabled={busy === n.id} onClick={async () => { if (await ask({ title: "Delete this note?", message: "It cannot be brought back.", confirmLabel: "Delete", tone: "danger" })) await run(n.id, () => noteAction(clientId, [n.id], "delete"), "Note deleted."); }}>Delete</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
