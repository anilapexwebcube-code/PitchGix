"use client";
// The hover cards of the admin's campaign list: who added a campaign, and the business it is for.
import Link from "next/link";
import { HoverCard, HoverHead, HoverLines } from "@/components/hover-card";
import { InlineIcon } from "@/components/icons";
import { Badge } from "@/components/ui";
import type { CampaignListItem } from "@/lib/link-building/store";
import { parseUrl } from "@/lib/link-building/wizard-data";
import type { AnyCampaign } from "./all-campaigns";

export type Contact = CampaignListItem["contact"];
const link = "text-brand-700 underline-offset-2 hover:underline";
const n = (x: number, one: string) => `${x.toLocaleString("en")} ${one}${x === 1 ? "" : "s"}`;

/** `campaigns`: all campaigns on the page, to count this user's. */
export function AddedByCard({ c, campaigns, className }: { c: AnyCampaign; campaigns: AnyCampaign[]; className?: string }) {
  const u = c.creator;
  if (!u) return <span className="text-slate-500">A removed user</span>;
  const own = campaigns.filter((x) => x.creator?.id === u.id), active = own.filter((x) => x.status === "active").length;
  const waiting = own.filter((x) => x.status === "submitted" || x.status === "review").length;
  return (
    <HoverCard label={`About ${u.name}`} trigger={u.name} className={className}>
      <HoverHead icon="user" title={u.name} sub={u.role === "admin" ? "Admin, sees every tool" : c.team ? `Member, ${c.team} team` : "Member, in no team"} badge={!u.active && <Badge tone="amber">Disabled</Badge>} />
      <HoverLines lines={[
        { icon: "mailboxes", label: "Email", value: <a href={`mailto:${u.email}`} className={link}>{u.email}</a> },
        { icon: "campaigns", label: "Campaigns", value: `${n(own.length, "campaign")}: ${active} active, ${waiting} waiting for approval` },
        { icon: "link", label: "Links", value: `${n(own.reduce((a, x) => a + x.links - x.left, 0), "link")} posted` },
      ]} />
      {own.length < campaigns.length && <Link href={`/link-building/all?by=${u.id}`} scroll={false} className={`mt-3 inline-flex items-center gap-1 text-[0.8125rem] font-medium ${link}`}>Show only their campaigns<InlineIcon name="arrowRight" /></Link>}
    </HoverCard>
  );
}

export function BusinessCard({ c, className }: { c: AnyCampaign; className?: string }) {
  if (!c.business) return <span className="text-slate-500">Not entered</span>;
  const x = c.contact, site = parseUrl(c.website), lines = [
    { icon: "globe", label: "Website", value: site ? <a href={site.href} target="_blank" rel="noopener noreferrer" className={link}>{site.host.replace(/^www\./, "")}{site.pathname.replace(/\/$/, "")}</a> : c.website },
    { icon: "phone", label: "Phone", value: x.phone && <a href={`tel:${x.phone.replace(/[^\d+]/g, "")}`} className={link}>{x.phone}</a> },
    { icon: "mailboxes", label: "Email", value: x.email && <a href={`mailto:${x.email}`} className={link}>{x.email}</a> },
    { icon: "user", label: "Contact person", value: x.person },
    { icon: "pin", label: "Address", value: x.address },
    { icon: "star", label: "Google rating", value: x.rating && `${x.rating} on Google${x.reviews ? `, ${x.reviews} reviews` : ""}` },
  ] as const;
  return (
    <HoverCard label={`About ${c.business}`} trigger={c.business} className={className}>
      <HoverHead icon="building" title={c.business} sub={x.category} />
      {lines.some((l) => l.value) ? <HoverLines lines={[...lines]} /> : <p className="mt-3 border-t border-line pt-3 text-[0.8125rem] text-slate-600">No other details entered yet.</p>}
    </HoverCard>
  );
}
