"use client";
// The steps of a campaign's life, for the table of all campaigns and for a campaign's own page: each asks first, then acts.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useConfirm, type ConfirmOptions } from "@/components/confirm";
import type { ActionResult } from "@/components/forms";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Button, Field, LinkButton, Textarea } from "@/components/ui";
import type { LinkCampaignStatus } from "@/db/schema";
import { STATUS_LABEL, launched, type Step } from "@/lib/link-building/status";
import type { Short } from "@/lib/link-building/store";
import { Popup, ShortFacts } from "./new/campaign-strategy";
import { linkCampaign } from "./client";

const TONE = { draft: "gray", submitted: "blue", review: "violet", approved: "green", rejected: "red", active: "green", paused: "amber", completed: "gray" } as const;
export const CampaignStatusBadge = ({ status }: { status: LinkCampaignStatus }) => <Badge dot tone={TONE[status]}>{STATUS_LABEL[status]}</Badge>;

export function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  /** `send` gives "shown" when it already told the person what happened. */
  const act = (send: () => Promise<ActionResult | "shown">, then = () => router.refresh()) => start(async () => {
    const r = await send();
    if (r === "shown") return;
    if (r?.ok) { toast.success(r.message ?? "Saved."); then(); } else toast.error(r?.error ?? "Something went wrong.");
  });
  return { pending, act, router };
}

/** What the questions need to know about a campaign. `left`: planned links not posted yet; `owner`: whose it is, for an admin. */
export type Moving = { id: string; name: string; status: LinkCampaignStatus; left: number; credits: number; owner?: string | null };

const QUESTIONS: Record<Exclude<Step, "review" | "reject">, (c: Moving) => ConfirmOptions> = {
  approve: (c) => ({ title: `Approve "${c.name}"?`, message: `${c.owner ?? "The user"} is told that it was approved. No credits are used until you start it.`, confirmLabel: "Approve campaign" }),
  start: (c) => ({ title: `Start "${c.name}"?`, message: `${c.credits.toLocaleString("en")} credit${c.credits === 1 ? " is" : "s are"} used now, and every planned link gets a date. Month 1 starts today.`, confirmLabel: "Start campaign" }),
  pause: (c) => ({ title: `Pause "${c.name}"?`, message: "The campaign is marked as paused. Its plan and dates stay as they are.", confirmLabel: "Pause campaign", tone: "danger" }),
  resume: (c) => ({ title: `Resume "${c.name}"?`, message: "The campaign becomes active again. Its planned dates do not move.", confirmLabel: "Resume campaign" }),
  complete: (c) => ({ title: `Complete "${c.name}"?`, message: c.left ? `${c.left} planned link${c.left === 1 ? " is" : "s are"} not posted yet. They stay in the plan, and their credits do not come back.` : "Every planned link is posted.", confirmLabel: "Complete campaign", tone: c.left ? "danger" : "primary" }),
};

function RejectPopup({ campaign, onClose, onReject }: { campaign: Moving; onClose: () => void; onReject: (reason: string) => void }) {
  const [reason, setReason] = useState(""), [tried, setTried] = useState(false), empty = !reason.trim();
  return (
    <Popup title={`Reject "${campaign.name}"?`} onClose={onClose}>
      <form className="mt-3 space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); if (empty) setTried(true); else onReject(reason.trim()); }}>
        <p className="text-sm text-slate-600">{campaign.owner ?? "The user"} sees your reason, can change the campaign and submit it again.</p>
        <Field label="Reason" hint={tried && empty ? <span className="text-red-700">Enter a reason.</span> : undefined}><Textarea autoFocus rows={4} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={tried && empty} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="danger">Reject campaign</Button></div>
      </form>
    </Popup>
  );
}

/** The team has too few credits to start the campaign: what is missing, and the way to the Credits page, which leads back to it. */
function ShortPopup({ campaign, short, onClose }: { campaign: Moving; short: Short; onClose: () => void }) {
  return (
    <Popup title="Not enough credits" onClose={onClose}>
      <p className="mb-4 mt-1.5 break-words text-sm text-slate-600">{campaign.name}</p>
      <ShortFacts {...short} />
      <p className="mt-3 text-sm text-slate-600">The campaign was not started, and no credits were used. Buy the missing credits on the Credits page, then come back to start it.</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <LinkButton href={`/credits?campaign=${campaign.id}`}><Icon name="dollar" size={15} />Buy Credits</LinkButton>
      </div>
    </Popup>
  );
}

/** Put `popup` on the page. `then` runs after a delete. */
export function useSteps(then?: () => void) {
  const ask = useConfirm(), { pending, act, router } = useAct(), [rejecting, setRejecting] = useState<Moving | null>(null), [lacking, setLacking] = useState<{ campaign: Moving; short: Short } | null>(null);
  const move = async (c: Moving, step: Step) => {
    if (step === "reject") return setRejecting(c);
    if (step === "review" || (await ask(QUESTIONS[step](c)))) act(async () => {
      const r = await linkCampaign.move(c.id, step);
      if (!r?.short) return r;
      setLacking({ campaign: c, short: r.short });
      return "shown";
    });
  };
  const remove = async (c: Moving) => {
    const message = `${c.owner ? `This campaign belongs to ${c.owner}. ` : ""}Its details, plan, links, reports and history are removed.${launched(c.status) ? " Credits of links that were not posted come back." : ""}${c.owner === undefined ? "" : " The deletion is recorded in the audit log."} This cannot be undone.`;
    if (await ask({ title: `Delete "${c.name}"?`, message, confirmLabel: "Delete campaign", tone: "danger" })) act(() => linkCampaign.remove(c.id), then);
  };
  const popup = lacking ? <ShortPopup {...lacking} onClose={() => setLacking(null)} /> : rejecting && <RejectPopup campaign={rejecting} onClose={() => setRejecting(null)} onReject={(reason) => { setRejecting(null); act(() => linkCampaign.move(rejecting.id, "reject", reason)); }} />;
  return { pending, move, remove, popup, router };
}
