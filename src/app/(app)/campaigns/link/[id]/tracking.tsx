"use client";
// The parts of a Link Building campaign's page that change it: its actions, and marking links as posted.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/confirm";
import type { ActionResult } from "@/components/forms";
import { toast } from "@/components/toast";
import { Badge, Button, EmptyState, Input, LinkButton, Table, Td, Th } from "@/components/ui";
import type { LinkCampaignStatus } from "@/db/schema";
import type { LinkItem } from "@/lib/link-building/store";
import { ANCHORS, MODULES } from "../../new/strategy-data";
import { parseUrl } from "../../new/wizard-data";
import { linkCampaign } from "../client";

export function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const act = (send: () => Promise<ActionResult>, then = () => router.refresh()) => start(async () => {
    const r = await send();
    if (r?.ok) { toast.success(r.message ?? "Saved."); then(); } else toast.error(r?.error ?? "Something went wrong.");
  });
  return { pending, act, router };
}

export function CampaignActions({ id, name, status }: { id: string; name: string; status: LinkCampaignStatus }) {
  const ask = useConfirm();
  const { pending, act, router } = useAct();
  const remove = async () => {
    if (await ask({ title: `Delete "${name}"?`, message: `Its details, plan, links and history are removed.${status === "draft" ? "" : " Credits of links that were not posted come back."} This cannot be undone.`, confirmLabel: "Delete campaign", tone: "danger" })) act(() => linkCampaign.remove(id), () => router.push("/campaigns"));
  };
  return (
    <>
      {status === "active" && <Button variant="secondary" disabled={pending} onClick={() => act(() => linkCampaign.pause(id))}>Pause</Button>}
      {status === "paused" && <Button disabled={pending} onClick={() => act(() => linkCampaign.resume(id))}>Resume</Button>}
      <LinkButton href={`/campaigns/new?id=${id}`} variant={status === "draft" ? "primary" : "secondary"}>{status === "draft" ? "Continue Setup" : "Edit"}</LinkButton>
      <Button variant="danger" disabled={pending} onClick={remove}>Delete</Button>
    </>
  );
}

export function LinkTable({ id, links }: { id: string; links: (LinkItem & { day: string; late: boolean })[] }) {
  const { pending, act } = useAct();
  /** The link being marked, and the address typed for it. */
  const [open, setOpen] = useState<{ id: string; url: string } | null>(null);
  if (!links.length) return <EmptyState title="No links this month" description="This month has no modules that count." />;
  const wrong = !!open?.url.trim() && !parseUrl(open.url);
  return (
    <Table>
      <thead><tr><Th>Planned for</Th><Th>Module</Th><Th>Links to</Th><Th>Anchor text</Th><Th>Status</Th><Th>Action</Th></tr></thead>
      <tbody>
        {links.map((l) => (
          <tr key={l.id}>
            <Td className="whitespace-nowrap">{l.day}</Td>
            <Td className="whitespace-nowrap">{MODULES[l.kind].label}</Td>
            <Td className="max-w-56"><span className="block truncate" title={l.targetUrl}>{l.targetUrl}</span></Td>
            <Td>{l.anchorText ? <>{l.anchorText}<span className="block text-xs text-slate-500">{ANCHORS.find((a) => a.key === l.anchorType)?.label}</span></> : <span className="text-slate-500">None</span>}</Td>
            <Td><Badge dot tone={l.status === "posted" ? "green" : l.late ? "amber" : "gray"}>{l.status === "posted" ? "Posted" : l.late ? "Late" : "Planned"}</Badge>{l.postedUrl && <a href={l.postedUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block text-xs text-brand-700 hover:underline">Open post</a>}</Td>
            <Td>
              {l.status === "posted" ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => linkCampaign.post(id, l.id, false))}>Undo</Button>
                : open?.id === l.id ? (
                  <form className="flex min-w-64 flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (!wrong) act(async () => { const r = await linkCampaign.post(id, l.id, true, open.url.trim()); if (r?.ok) setOpen(null); return r; }); }}>
                    <Input autoFocus value={open.url} onChange={(e) => setOpen({ id: l.id, url: e.target.value })} placeholder="Link to the post (optional)" aria-label="Link to the post" aria-invalid={wrong} />
                    {wrong && <span className="w-full text-xs text-red-700">Enter a full link, starting with https://</span>}
                    <Button type="submit" size="sm" disabled={pending || wrong}>Save</Button><Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
                  </form>
                ) : <Button size="sm" variant="secondary" disabled={pending} onClick={() => setOpen({ id: l.id, url: "" })}>Mark as posted</Button>}
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
