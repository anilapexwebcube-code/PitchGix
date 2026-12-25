"use client";
// What a user asks of the admins for a submitted campaign: the form that sends a request, its badge, and the list of their requests with the answers.
import { useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, Field, Textarea } from "@/components/ui";
import type { LinkRequestKind, LinkRequestStatus } from "@/db/schema";
import { REQUEST_KIND, REQUEST_MAX, REQUEST_STATUS } from "@/lib/link-building/status";
import { Popup } from "./new/campaign-strategy";
import { linkCampaign } from "./client";
import { useAct } from "./steps";

const TONE = { pending: "amber", approved: "green", rejected: "red", completed: "green", closed: "gray" } as const;
/** `kind`: names the request too, where it is not named beside the badge. */
export const RequestBadge = ({ status, kind }: { status: LinkRequestStatus; kind?: LinkRequestKind }) => <Badge dot tone={TONE[status]}>{kind && `${REQUEST_KIND[kind]} request: `}{REQUEST_STATUS[status]}</Badge>;

/** A request, its dates ready to show. */
export type RequestRow = { id: string; kind: LinkRequestKind; status: LinkRequestStatus; message: string; reply: string; asked: string; answered: string | null; code: string; name: string; /** null once the campaign is deleted */ campaignId: string | null };

const FORM = {
  improvement: { title: "Request an improvement of", intro: "Tell the admins what to change, for example the target pages, the anchor texts or the number of links. Once an admin approves, you can edit the campaign yourself.", label: "What should be improved?", empty: "Enter what should be improved.", send: "Send request" },
  deletion: { title: "Request the deletion of", intro: "Nothing is deleted until an admin approves. Then the campaign, its plan, links, reports and history are removed, and this cannot be undone.", label: "Why should it be deleted?", empty: "Enter why it should be deleted.", send: "Request deletion" },
};
export function RequestPopup({ campaign, kind, onClose }: { campaign: { id: string; name: string }; kind: LinkRequestKind; onClose: () => void }) {
  const { pending, act, router } = useAct(), f = FORM[kind];
  const [message, setMessage] = useState(""), [tried, setTried] = useState(false), empty = !message.trim();
  const send = () => act(() => linkCampaign.request(campaign.id, kind, message.trim()), () => { onClose(); router.refresh(); });
  return (
    <Popup title={`${f.title} "${campaign.name}"`} onClose={onClose}>
      <form className="mt-3 space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); if (empty) setTried(true); else send(); }}>
        <p className="text-sm text-slate-600">{f.intro}</p>
        <Field label={f.label} hint={tried && empty ? <span className="text-red-700">{f.empty}</span> : undefined}><Textarea autoFocus rows={5} maxLength={REQUEST_MAX} value={message} onChange={(e) => setMessage(e.target.value)} aria-invalid={tried && empty} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant={kind === "deletion" ? "danger" : "primary"} disabled={pending}>{f.send}</Button></div>
      </form>
    </Popup>
  );
}

/** What the status means for the user now. */
const meaning = (r: RequestRow) => r.status === "pending" ? "An admin has not answered yet." : r.status === "closed" ? "The campaign was deleted before this request was finished."
  : r.kind === "deletion" ? (r.status === "approved" ? "The campaign was deleted." : "The campaign stays as it is.")
  : r.status === "approved" ? "You can edit the campaign now: choose Edit Campaign in its menu." : r.status === "completed" ? "The changes are made." : "The campaign stays as it is.";
const FIRST = 5;
export function MyRequests({ requests }: { requests: RequestRow[] }) {
  const [all, setAll] = useState(false);
  if (!requests.length) return null;
  return (
    <Card className="mt-6" title="Your requests" description="What you asked the admins to improve or delete, and their answers." padded={false}
      actions={requests.length > FIRST && <Button size="sm" variant="secondary" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${requests.length}`}</Button>}>
      <ul aria-label="Your requests" className="divide-y divide-line">
        {(all ? requests : requests.slice(0, FIRST)).map((r) => (
          <li key={r.id} className="px-5 py-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <p className="break-words font-semibold text-slate-900">{REQUEST_KIND[r.kind]} of {r.campaignId ? <Link href={`/link-building/${r.campaignId}`} className="hover:text-brand-700">{r.name}</Link> : r.name}</p>
                <p className="mt-0.5 text-xs text-slate-600">{r.code}, sent {r.asked}{r.answered && `, ${r.status === "closed" ? "closed" : "answered"} ${r.answered}`}. {meaning(r)}</p>
              </div>
              <RequestBadge status={r.status} />
            </div>
            <p className="mt-2 whitespace-pre-line break-words text-slate-700">{r.message}</p>
            {r.reply && <p className="mt-3 whitespace-pre-line break-words rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-slate-800"><b className="font-semibold">Admin:</b> {r.reply}</p>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
