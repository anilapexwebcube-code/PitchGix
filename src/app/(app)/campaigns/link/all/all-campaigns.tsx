"use client";
// Every user's Link Building campaigns in one table, for admins: search, filters, sorting and actions.
import { useState } from "react";
import Link from "next/link";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { Button, Card, EmptyState, Input, LinkButton, Select, SortTh, StatusBadge, Table, Td, Th } from "@/components/ui";
import type { LinkCampaignStatus } from "@/db/schema";
import type { Creator } from "@/lib/link-building/store";
import type { SortState } from "@/lib/sort";
import { linkCampaign } from "../client";
import { useAct } from "../[id]/tracking";

export type AnyCampaign = { id: string; name: string; status: LinkCampaignStatus; links: number; posted: number; /** created on, ready to show */ date: string; /** null when that user no longer exists */ creator: Creator | null };
const STATUS: [LinkCampaignStatus, string][] = [["active", "Active"], ["paused", "Paused"], ["completed", "Completed"], ["draft", "Drafts"]];
/** Stands for the campaigns whose creator no longer exists. */
const NOBODY = "none";
const creatorOf = (c: AnyCampaign) => c.creator?.id ?? NOBODY;

export function AllCampaigns({ campaigns, sort }: { campaigns: AnyCampaign[]; sort: SortState }) {
  const ask = useConfirm(), { pending, act } = useAct();
  const [query, setQuery] = useState(""), [status, setStatus] = useState(""), [picked, setPicked] = useState("");
  const creators = [...new Map(campaigns.map((c) => [creatorOf(c), c.creator?.name ?? "No owner"]))].sort((a, b) => a[1].localeCompare(b[1]));
  const creator = creators.some(([id]) => id === picked) ? picked : ""; // their last campaign may be gone
  const q = query.trim().toLowerCase();
  const rows = campaigns.filter((c) => (!status || c.status === status) && (!creator || creatorOf(c) === creator) && [c.name, c.creator?.name, c.creator?.email].some((x) => x?.toLowerCase().includes(q)));

  const pause = async (c: AnyCampaign) => {
    if (await ask({ title: `Pause "${c.name}"?`, message: "The campaign is marked as paused. Its plan and dates stay as they are.", confirmLabel: "Pause campaign", tone: "danger" })) act(() => linkCampaign.pause(c.id));
  };
  const resume = async (c: AnyCampaign) => {
    if (await ask({ title: `Resume "${c.name}"?`, message: "The campaign becomes active again. Its planned dates do not move.", confirmLabel: "Resume campaign" })) act(() => linkCampaign.resume(c.id));
  };
  const remove = async (c: AnyCampaign) => {
    if (await ask({ title: `Delete "${c.name}"?`, message: `${c.creator ? `This campaign belongs to ${c.creator.name}. ` : ""}Its details, plan, links and history are removed.${c.status === "draft" ? "" : " Credits of links that were not posted come back."} The deletion is recorded in the audit log. This cannot be undone.`, confirmLabel: "Delete campaign", tone: "danger" })) act(() => linkCampaign.remove(c.id));
  };

  if (!campaigns.length) return <Card padded={false}><EmptyState title="No campaigns yet" description="Campaigns appear here as soon as a user creates one." /></Card>;
  return (
    <Card padded={false}>
      <div role="search" className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <div className="relative w-full sm:w-80">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-2.5 text-slate-500" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search campaign, creator or email…" aria-label="Search all campaigns" style={{ paddingLeft: "2.5rem" }} />
        </div>
        <Select value={creator} onChange={(e) => setPicked(e.target.value)} aria-label="Creator" className="w-full sm:w-48">
          <option value="">All creators</option>
          {creators.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="w-full sm:w-44">
          <option value="">All statuses</option>
          {STATUS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </Select>
        <p role="status" className="text-sm text-slate-600 sm:ml-auto">{rows.length} of {campaigns.length} campaign{campaigns.length === 1 ? "" : "s"}</p>
      </div>
      {!rows.length ? <EmptyState title="No campaigns match" description="Try another search or filter." action={<Button variant="secondary" onClick={() => { setQuery(""); setStatus(""); setPicked(""); }}>Clear filters</Button>} /> : (
        <Table id="all-link-campaigns">
          <thead><tr>
            <SortTh k="name" s={sort}>Campaign</SortTh><SortTh k="creator" s={sort}>Creator</SortTh><SortTh k="email" s={sort}>Email</SortTh><SortTh k="created" s={sort} first="desc">Created</SortTh>
            <SortTh k="status" s={sort}>Status</SortTh><SortTh k="progress" s={sort} first="desc">Progress</SortTh><Th>Actions</Th>
          </tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/60">
                <Td><Link href={`/campaigns/link/${c.id}`} className="font-medium text-slate-900 hover:text-brand-700">{c.name}</Link></Td>
                <Td>{c.creator?.name ?? <span className="text-slate-500">No owner</span>}</Td>
                <Td>{c.creator?.email ?? "-"}</Td>
                <Td className="whitespace-nowrap">{c.date}</Td>
                <Td><StatusBadge status={c.status} /></Td>
                <Td className="whitespace-nowrap tabular-nums">{c.status === "draft" ? <span className="text-slate-500">Not launched</span> : `${c.posted} of ${c.links} links`}</Td>
                <Td>
                  <div className="flex items-center">
                    <LinkButton href={`/campaigns/link/${c.id}`} size="sm" variant="ghost" aria-label={`View ${c.name}`}>View</LinkButton>
                    <LinkButton href={`/campaigns/new?id=${c.id}`} size="sm" variant="ghost" aria-label={`Edit ${c.name}`}>Edit</LinkButton>
                    {c.status === "active" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => pause(c)} aria-label={`Pause ${c.name}`}>Pause</Button>}
                    {c.status === "paused" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => resume(c)} aria-label={`Resume ${c.name}`}>Resume</Button>}
                    <Button size="sm" variant="ghost" className="text-red-600" disabled={pending} onClick={() => remove(c)} aria-label={`Delete ${c.name}`}>Delete</Button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
