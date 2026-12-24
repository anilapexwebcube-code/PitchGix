"use client";
// The parts of a Link Building campaign's page that change it: its actions, and marking links as posted. A user only views the links.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, EmptyState, Input, LinkButton, Table, Td, Th } from "@/components/ui";
import { STEPS, canChange, stepsFor, unsent } from "@/lib/link-building/status";
import type { LinkItem } from "@/lib/link-building/store";
import { ANCHORS, MODULES } from "@/lib/link-building/strategy-data";
import { parseUrl } from "@/lib/link-building/wizard-data";
import { linkCampaign } from "../client";
import { useAct, useSteps, type Moving } from "../steps";

/** What the viewer can do with the campaign now: its next steps, editing and deleting. Nothing for its user once it is submitted. */
export function CampaignActions({ campaign: c, admin, home }: { campaign: Moving; admin: boolean; home: string }) {
  const router = useRouter(), { pending, move, remove, popup } = useSteps(() => router.push(home));
  const open = unsent(c.status);
  if (!canChange(c.status, admin)) return null;
  return (
    <>
      {stepsFor(c.status, admin, c.left).map((k, i) => <Button key={k} variant={k === "reject" ? "danger" : i || k === "pause" ? "secondary" : "primary"} disabled={pending} onClick={() => move(c, k)}>{STEPS[k].label}</Button>)}
      <LinkButton href={`/link-building/new?id=${c.id}`} variant={open ? "primary" : "secondary"}>{c.status === "draft" ? "Continue Setup" : open ? "Fix and Resubmit" : "Edit"}</LinkButton>
      <Button variant="danger" disabled={pending} onClick={() => remove(c)}>Delete</Button>
      {popup}
    </>
  );
}

export function LinkTable({ id, admin, links }: { id: string; admin: boolean; links: (LinkItem & { day: string; late: boolean })[] }) {
  const { pending, act } = useAct();
  /** The link being marked, and the address typed for it. */
  const [open, setOpen] = useState<{ id: string; url: string } | null>(null);
  if (!links.length) return <EmptyState title="No links this month" description="This month has no modules that count." />;
  const ready = !!open && !!parseUrl(open.url), wrong = !!open?.url.trim() && !ready;
  return (
    <Table>
      <thead><tr><Th>Planned for</Th><Th>Module</Th><Th>Links to</Th><Th>Anchor text</Th><Th>Status</Th>{admin && <Th>Action</Th>}</tr></thead>
      <tbody>
        {links.map((l) => (
          <tr key={l.id}>
            <Td className="whitespace-nowrap">{l.day}</Td>
            <Td className="whitespace-nowrap">{MODULES[l.kind].label}</Td>
            <Td className="max-w-56"><span className="block truncate" title={l.targetUrl}>{l.targetUrl}</span></Td>
            <Td>{l.anchorText ? <>{l.anchorText}<span className="block text-xs text-slate-500">{ANCHORS.find((a) => a.key === l.anchorType)?.label}</span></> : <span className="text-slate-500">None</span>}</Td>
            <Td><Badge dot tone={l.lost ? "red" : l.status === "posted" ? "green" : l.late ? "amber" : "gray"}>{l.lost ? "Lost" : l.status === "posted" ? "Posted" : l.late ? "Late" : "Planned"}</Badge>{l.postedUrl && <a href={l.postedUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block text-xs text-brand-700 hover:underline">Open post</a>}</Td>
            {admin && <Td>
              {l.status === "posted" ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => linkCampaign.post(id, l.id, false))}>Undo</Button>
                : open?.id === l.id ? (
                  <form className="flex min-w-64 flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (ready) act(async () => { const r = await linkCampaign.post(id, l.id, true, open.url.trim()); if (r?.ok) setOpen(null); return r; }); }}>
                    <Input autoFocus value={open.url} onChange={(e) => setOpen({ id: l.id, url: e.target.value })} placeholder="https:// address of the published page" aria-label="Address of the published page" aria-invalid={wrong} />
                    {wrong && <span className="w-full text-xs text-red-700">Enter a full link, starting with https://</span>}
                    <Button type="submit" size="sm" disabled={pending || !ready}>Save</Button><Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
                  </form>
                ) : <Button size="sm" variant="secondary" disabled={pending} onClick={() => setOpen({ id: l.id, url: "" })}>Mark as posted</Button>}
            </Td>}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
