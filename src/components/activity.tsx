import Link from "next/link";
import { Badge, EmptyState, fmtDate } from "./ui";
import { PersonCard } from "./person-card";

type Row = {
  id: number; type: string; created_at: Date | string; is_bot: boolean; bot_reason: string | null; detail: string | null; url: string | null;
  email: string | null; contact_id: string | null; campaign: string | null; campaign_id: string | null;
};

const LABEL: Record<string, { text: string; tone: "blue" | "green" | "violet" | "red" | "amber" | "gray" }> = {
  open: { text: "Opened", tone: "blue" },
  click: { text: "Clicked", tone: "green" },
  reply: { text: "Replied", tone: "violet" },
  auto_reply: { text: "Auto-reply", tone: "gray" },
  bounce: { text: "Bounced", tone: "red" },
  unsubscribe: { text: "Unsubscribed", tone: "amber" },
  failed: { text: "Send failed", tone: "red" },
  sent: { text: "Sent", tone: "gray" },
};

export function ActivityList({ rows }: { rows: Row[] }) {
  if (!rows.length) return <EmptyState title="No activity yet" description="Opens, clicks and replies appear here as they happen." />;
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((r) => {
        const l = LABEL[r.type] || { text: r.type, tone: "gray" as const };
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
            <Badge tone={r.is_bot ? "gray" : l.tone} title={r.bot_reason || undefined}>{l.text}{r.is_bot ? " (bot?)" : ""}</Badge>
            {r.contact_id ? <PersonCard kind="contact" id={r.contact_id} name={r.email ?? "this contact"} href={`/contacts/${r.contact_id}`} className="font-medium text-slate-800 hover:text-brand-700">{r.email}</PersonCard> : <span className="text-slate-500">-</span>}
            {r.campaign && <Link href={`/campaigns/${r.campaign_id}`} className="text-xs text-slate-500 hover:text-slate-800">{r.campaign}</Link>}
            {r.url && <span className="max-w-xs truncate text-xs text-slate-500" title={r.url}>{r.url}</span>}
            {r.detail && r.type !== "open" && <span className="max-w-md truncate text-xs text-slate-500" title={r.detail}>{r.detail}</span>}
            <span className="ml-auto text-xs tabular-nums text-slate-400">{fmtDate(r.created_at)}</span>
          </li>
        );
      })}
    </ul>
  );
}
