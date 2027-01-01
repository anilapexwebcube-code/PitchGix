"use client";
// The requests of every user, for admins: read them, approve or reject them, and complete the improvements that were approved.
import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Button, Card, EmptyState, Field, Input, LinkButton, Select, Textarea } from "@/components/ui";
import type { LinkRequestStatus } from "@/db/schema";
import { REQUEST_KIND, REQUEST_MAX, REQUEST_STATUS, decisionsFor, launched, type Decision } from "@/lib/link-building/status";
import type { RequestItem } from "@/lib/link-building/requests";
import { linkCampaign } from "../../client";
import { Popup } from "../../new/campaign-strategy";
import { RequestBadge, type RequestRow } from "../../requests";
import { CampaignStatusBadge, useAct } from "../../steps";

type AnyRequest = RequestRow & Pick<RequestItem, "campaign"> & { completed: string | null; by: NonNullable<RequestItem["by"]> | null; decidedBy: string | null };
const STATUSES = Object.keys(REQUEST_STATUS) as LinkRequestStatus[];
const LABEL: Record<Decision, string> = { approve: "Approve", reject: "Reject", complete: "Mark as Completed" };

function DecisionPopup({ request: r, decision, onClose }: { request: AnyRequest; decision: Decision; onClose: () => void }) {
  const { pending, act, router } = useAct();
  const [reply, setReply] = useState(""), [tried, setTried] = useState(false), missing = decision === "reject" && !reply.trim();
  const who = r.by?.name ?? "The user", erases = decision === "approve" && r.kind === "deletion";
  const text = erases ? `The campaign is deleted now, with its plan, links, reports and history.${r.campaign && launched(r.campaign.status) ? (r.campaign.prepaid ? " Credits of links that were not posted come back." : " Credits of published links stay used.") : ""} This cannot be undone.`
    : decision === "approve" ? `${who} can edit the campaign until you mark the request as completed. You can edit it too.${r.campaign && launched(r.campaign.status) ? (r.campaign.prepaid ? " Links added to it use credits at once, and links removed give them back." : " Each link uses its credits when it is published.") : ""}`
    : decision === "reject" ? `The campaign stays as it is. ${who} sees your reason.` : `${who} is told that the changes are made, and can no longer edit the campaign.`;
  const send = () => act(() => linkCampaign.decide(r.id, r.kind, decision, reply.trim()), () => { onClose(); router.refresh(); });
  return (
    <Popup title={erases ? `Approve and delete "${r.name}"?` : decision === "complete" ? `Complete the improvement of "${r.name}"?` : `${LABEL[decision]} the ${r.kind} of "${r.name}"?`} onClose={onClose}>
      <form className="mt-3 space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); if (missing) setTried(true); else send(); }}>
        <p className="text-sm text-slate-600">{text}</p>
        <Field label={decision === "reject" ? "Reason" : "Message to the user (optional)"} hint={tried && missing ? <span className="text-red-700">Enter a reason.</span> : undefined}><Textarea autoFocus rows={4} maxLength={REQUEST_MAX} value={reply} onChange={(e) => setReply(e.target.value)} aria-invalid={tried && missing} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant={erases || decision === "reject" ? "danger" : "primary"} disabled={pending}>{erases ? "Approve and Delete" : decision === "complete" ? "Complete request" : `${LABEL[decision]} request`}</Button></div>
      </form>
    </Popup>
  );
}

export function RequestList({ requests }: { requests: AnyRequest[] }) {
  const [query, setQuery] = useState(""), [status, setStatus] = useState<LinkRequestStatus | "">(""), [kind, setKind] = useState("");
  const [deciding, setDeciding] = useState<{ request: AnyRequest; decision: Decision } | null>(null);
  const q = query.trim().toLowerCase();
  const rows = requests.filter((r) => (!status || r.status === status) && (!kind || r.kind === kind) && [r.code, r.name, r.campaign?.business, r.by?.name, r.by?.email].some((x) => x?.toLowerCase().includes(q)));
  if (!requests.length) return <Card padded={false}><EmptyState title="No requests yet" description="Users can ask you to improve or delete a campaign once they have submitted it." /></Card>;
  return (
    <>
      <div role="search" className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-2.5 text-slate-500" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ID, campaign or user…" aria-label="Search requests" style={{ paddingLeft: "2.5rem" }} />
        </div>
        <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind of request" className="w-full sm:w-44"><option value="">All requests</option><option value="improvement">Improvement</option><option value="deletion">Deletion</option></Select>
        <div role="group" aria-label="Filter by status" className="pgx-seg">
          {(["", ...STATUSES.filter((s) => s === "pending" || s === status || requests.some((r) => r.status === s))] as const).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>{s ? REQUEST_STATUS[s] : "All"} <span className="pgx-seg-n">{s ? requests.filter((r) => r.status === s).length : requests.length}</span></button>
          ))}
        </div>
      </div>
      <p role="status" className="sr-only">{rows.length} request{rows.length === 1 ? "" : "s"} shown</p>
      {!rows.length ? <Card padded={false}><EmptyState title="No requests match" description="Try another search or filter." action={<Button variant="secondary" onClick={() => { setQuery(""); setStatus(""); setKind(""); }}>Clear filters</Button>} /></Card> : (
        <ul aria-label="Requests" className="space-y-4">
          {rows.map((r) => {
            const steps = decisionsFor(r.kind, r.status);
            return (
              <li key={r.id} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 text-sm shadow-[var(--pgx-card-shadow)]">
                <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
                  <div className="min-w-0 flex-1 basis-72">
                    <div className="flex flex-wrap items-center gap-2"><h2 className="text-[15px] font-semibold text-slate-900">{REQUEST_KIND[r.kind]} request</h2><RequestBadge status={r.status} /></div>
                    <p className="mt-1 break-words text-xs text-slate-600">{r.by ? <>{r.by.name} (<a href={`mailto:${r.by.email}`} className="text-brand-700 hover:underline">{r.by.email}</a>)</> : "A removed user"}, {r.asked}</p>
                  </div>
                  {steps.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {r.status === "approved" && r.campaignId && <LinkButton href={`/link-building/new?id=${r.campaignId}`} size="sm" variant="secondary">Edit Campaign</LinkButton>}
                      {steps.map((d) => <Button key={d} size="sm" variant={d === "reject" ? "danger" : "primary"} onClick={() => setDeciding({ request: r, decision: d })}>{LABEL[d]}</Button>)}
                    </div>
                  )}
                </div>
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-slate-700">
                  {r.campaignId ? <Link href={`/link-building/${r.campaignId}`} className="break-words font-medium text-slate-900 hover:text-brand-700">{r.code}: {r.name}</Link> : <span className="break-words font-medium text-slate-900">{r.code}: {r.name}</span>}
                  {r.campaign ? <><CampaignStatusBadge status={r.campaign.status} /><span className="text-xs text-slate-600">{r.campaign.business && `${r.campaign.business}, `}{r.campaign.posted} of {r.campaign.links} link{r.campaign.links === 1 ? "" : "s"} posted</span></> : <span className="text-xs text-slate-600">This campaign was deleted.</span>}
                </p>
                <p className="mt-3 whitespace-pre-line break-words rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-slate-800">{r.message}</p>
                {(r.answered || r.reply) && <p className="mt-3 whitespace-pre-line break-words text-slate-700">{r.answered && <span className="text-xs text-slate-600">{r.status === "completed" ? "Approved" : REQUEST_STATUS[r.status]} by {r.decidedBy ?? "a removed user"}, {r.answered}{r.completed && `. Completed ${r.completed}`}</span>}{r.reply && <>{"\n"}<b className="font-semibold">Your team&apos;s answer:</b> {r.reply}</>}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {deciding && <DecisionPopup {...deciding} onClose={() => setDeciding(null)} />}
    </>
  );
}
