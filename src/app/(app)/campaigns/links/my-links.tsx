"use client";
// The list of links: search, filters, export, page checks, and adding or changing a link.
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, Input, Select, Table, Td, Th, buttonClass, cx } from "@/components/ui";
import type { CampaignChoice, LinkFilters, MyLink, listLinks } from "@/lib/link-building/links";
import { KINDS, MODULES } from "../new/strategy-data";
import { useAct } from "../link/steps";
import { checkLink, linkCampaign } from "../link/client";
import { LinkForm } from "./link-form";

const STATUS = [["published", "Published"], ["planned", "Planned"], ["lost", "Lost"], ["attention", "Needs attention"], ["all", "All links"]] as const;
const HEALTH = { ok: ["green", "OK"], warning: ["amber", "Warning"], broken: ["red", "Broken"] } as const;
const plain = "text-slate-600 hover:text-brand-700 hover:underline disabled:opacity-50";
const showDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const query = (f: LinkFilters) => {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.campaign) p.set("campaign", f.campaign);
  if (f.creator) p.set("creator", f.creator);
  if (f.type) p.set("type", f.type);
  if (f.status !== "published") p.set("status", f.status);
  if (f.page > 1) p.set("page", String(f.page));
  return p.size ? `?${p}` : "";
};
const nameOf = (l: MyLink) => l.title || l.check?.title || (l.url ? l.url.replace(/^https?:\/\/(www\.)?/, "") : "Not published yet");

export function MyLinks({ list, filters, campaigns, today, everyone }: { list: Awaited<ReturnType<typeof listLinks>>; filters: LinkFilters; campaigns: CampaignChoice[]; today: string; everyone: boolean }) {
  const router = useRouter(), path = usePathname(), ask = useConfirm(), { pending, act } = useAct();
  const [loading, start] = useTransition();
  const [q, setQ] = useState(filters.q), [shown, setShown] = useState(filters.q);
  if (shown !== filters.q) { setShown(filters.q); setQ(filters.q); } // the address changed, for example with Back
  // what was asked for last, so that a second change made before the list answers does not undo the first
  const want = useRef(filters), typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { if (!typing.current) want.current = filters; }, [filters]);
  useEffect(() => () => clearTimeout(typing.current), []);
  const go = (change: Partial<LinkFilters>) => {
    clearTimeout(typing.current);
    typing.current = undefined;
    want.current = { ...want.current, page: 1, ...change };
    start(() => router.replace(path + query(want.current), { scroll: false }));
  };
  const search = (text: string) => { setQ(text); clearTimeout(typing.current); want.current = { ...want.current, q: text.trim() }; typing.current = setTimeout(() => go({}), 350); };

  const [form, setForm] = useState<{ link: MyLink | null; publish?: boolean } | null>(null);
  const files = useRef<HTMLInputElement>(null), proofFor = useRef("");
  const [checking, setChecking] = useState<string[]>([]);
  const check = async (links: MyLink[]) => {
    const waiting = links.filter((l) => l.url).map((l) => l.id), all = waiting.length;
    let failed = "", bad = 0;
    setChecking(waiting);
    // three at a time, so a long page does not wait for its slowest website
    await Promise.all([0, 1, 2].map(async () => {
      for (let id = waiting.shift(); id && !failed; id = waiting.shift()) {
        const done = id, r = await checkLink(id);
        if ("error" in r) failed = r.error; else if (r.health !== "ok") bad++;
        setChecking((x) => x.filter((y) => y !== done));
      }
    }));
    setChecking([]);
    router.refresh();
    if (failed) toast.error(failed);
    else toast.success(`${all === 1 ? "Link verified" : `${all} links verified`}. ${bad ? `${bad === 1 ? "1 needs" : `${bad} need`} attention.` : "All fine."}`);
  };
  const remove = async (l: MyLink) => {
    if (await ask({ title: "Delete this link?", message: `"${nameOf(l)}" is taken off your list. The page itself is not changed. This cannot be undone.`, confirmLabel: "Delete link", tone: "danger" })) act(() => linkCampaign.removeLink(l.id));
  };

  const markLost = async (l: MyLink) => {
    if (await ask({ title: "Mark this link as lost?", message: `Use this when "${nameOf(l)}" is gone, or no longer links to your page. It stays in the list and in the campaign's progress.`, confirmLabel: "Mark as lost", tone: "danger" })) act(() => linkCampaign.markLost(l.id, true));
  };
  const removeProof = async (l: MyLink) => {
    if (await ask({ title: "Remove the proof?", message: `"${l.proofName}" is deleted. This cannot be undone.`, confirmLabel: "Remove proof", tone: "danger" })) act(() => linkCampaign.removeProof(l.id));
  };
  const uploadProof = (id: string) => { proofFor.current = id; files.current?.click(); };

  const filtered = !!(filters.q || filters.campaign || filters.creator || filters.type), { counts, links } = list, withPage = links.filter((l) => l.url);
  // an admin sees the links of every user
  const creators = everyone ? [...new Map(campaigns.map((c) => [c.creator?.id ?? "none", c.creator?.name ?? "No owner"]))].sort((a, b) => a[1].localeCompare(b[1])) : [];
  const theirs = filters.creator ? campaigns.filter((c) => (c.creator?.id ?? "none") === filters.creator) : campaigns;
  return (
    <Card padded={false}>
      <div className="space-y-3 border-b border-line px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Search links" aria-label="Search links" className="w-full sm:w-64" />
          {everyone && (
            <Select value={filters.creator} onChange={(e) => go({ creator: e.target.value, campaign: "" })} aria-label="Creator" className="w-full sm:w-44">
              <option value="">All creators</option>
              {creators.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </Select>
          )}
          <Select value={filters.campaign} onChange={(e) => go({ campaign: e.target.value })} aria-label="Campaign" className="w-full sm:w-52">
            <option value="">All campaigns</option>
            {theirs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={filters.status} onChange={(e) => go({ status: e.target.value as LinkFilters["status"] })} aria-label="Status" className="w-full sm:w-44">
            {STATUS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {withPage.length > 0 && <Button variant="secondary" disabled={!!checking.length} onClick={() => check(links)}><Icon name="search" size={16} />{checking.length ? `Verifying, ${checking.length} left` : "Verify links"}</Button>}
            {list.total > 0
              ? <a href={`/api/link-campaigns/links/export${query({ ...filters, page: 1 })}`} download className={buttonClass("secondary")}><Icon name="download" size={16} />Export CSV</a>
              : <Button variant="secondary" disabled title="There are no links to export"><Icon name="download" size={16} />Export CSV</Button>}
            <Button onClick={() => setForm({ link: null })} disabled={!campaigns.length} title={campaigns.length ? undefined : everyone ? "There are no campaigns yet" : "Create a campaign first"}><Icon name="plus" size={16} />Add Link</Button>
          </div>
        </div>
        <div role="group" aria-label="Link type" className="flex flex-wrap gap-1">
          {(["", ...KINDS] as const).map((k) => (
            <button key={k} type="button" aria-pressed={filters.type === k} onClick={() => go({ type: k })} className={cx("rounded-[10px] px-3 py-1.5 text-sm font-medium", filters.type === k ? "bg-selected text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
              {k ? MODULES[k].label : "All types"} <span className="text-xs font-normal tabular-nums">{counts[k || "all"].toLocaleString("en")}</span>
            </button>
          ))}
        </div>
      </div>
      <div aria-busy={loading} className={cx("transition-opacity", loading && "opacity-60")}>
        {!links.length ? (
          <EmptyState title={filtered || filters.status !== "published" ? "No links match" : "No published links yet"}
            description={`${filtered || filters.status !== "published" ? "Try another search or filter." : campaigns.length ? "Links appear here once they are marked as posted in a campaign. You can also add one yourself." : everyone ? "No user has created a campaign yet." : "Create a campaign first. Every link belongs to one."} You can export to CSV once a link is listed.`}
            action={filtered || filters.status !== "published" ? <Button variant="secondary" onClick={() => { setQ(""); go({ q: "", campaign: "", creator: "", type: "", status: "published" }); }}>Clear filters</Button> : undefined} />
        ) : (
          <Table>
            <thead><tr><Th>Page</Th><Th>Campaign</Th><Th>Links to</Th><Th>Status</Th><Th>Verification</Th><Th>Action</Th></tr></thead>
            <tbody>
              {links.map((l) => (
                <tr key={l.id}>
                  <Td>
                    <div className="flex w-52 items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a private image from the database */}
                      {l.image && <img src={`/api/link-campaigns/${l.campaignId}/media/${l.image.id}`} alt={l.image.alt} loading="lazy" className="size-10 shrink-0 rounded-lg border border-line object-cover" />}
                      <div className="min-w-0">
                        {l.url ? <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url} className="block truncate font-medium text-slate-900 hover:text-brand-700 hover:underline">{nameOf(l)}</a> : <span className="block truncate font-medium text-slate-700">{nameOf(l)}</span>}
                        <span className="block truncate text-xs text-slate-500">{l.domain ?? (l.status === "posted" ? "No address saved" : MODULES[l.kind].label)}</span>
                      </div>
                    </div>
                  </Td>
                  <Td><Link href={`/campaigns/link/${l.campaignId}`} className="block max-w-40 truncate hover:text-brand-700 hover:underline" title={l.campaign}>{l.campaign}</Link><span className="block whitespace-nowrap text-xs text-slate-500">{MODULES[l.kind].label}{l.source === "manual" && ", added by hand"}</span>{everyone && <span className="block max-w-40 truncate text-xs text-slate-500" title={l.creator?.email}>{l.creator ? `By ${l.creator.name}` : "No owner"}</span>}</Td>
                  <Td><span className="block max-w-44 truncate" title={l.targetUrl}>{l.targetUrl}</span><span className="block max-w-44 truncate text-xs text-slate-500" title={l.anchorText ?? undefined}>{l.anchorText ? `Anchor: ${l.anchorText}` : "No anchor text"}</span></Td>
                  <Td className="whitespace-nowrap">
                    <Badge dot tone={l.lost ? "red" : l.status === "posted" ? "green" : l.late ? "amber" : "gray"}>{l.lost ? "Lost" : l.status === "posted" ? "Live" : l.late ? "Late" : "Planned"}</Badge><span className="mt-1 block text-xs text-slate-500">{showDay(l.date)}</span>{l.proofId && <a href={`/api/link-campaigns/${l.campaignId}/media/${l.proofId}`} target="_blank" rel="noopener noreferrer" title={l.proofName ?? undefined} className="mt-1 block text-xs text-brand-700 hover:underline">View proof</a>}
                    {everyone && l.status === "posted" && <span className="mt-1 flex gap-2.5 text-xs">{l.proofId ? <><button type="button" className={plain} disabled={pending} onClick={() => uploadProof(l.id)}>Replace</button><button type="button" className={plain} disabled={pending} onClick={() => removeProof(l)}>Remove</button></> : <button type="button" className={plain} disabled={pending} onClick={() => uploadProof(l.id)}>Upload proof</button>}</span>}
                  </Td>
                  <Td>
                    <div className="w-48">
                      {checking.includes(l.id) ? <span className="text-xs text-slate-500">Verifying…</span>
                        : l.health ? <><Badge dot tone={HEALTH[l.health][0]}>{HEALTH[l.health][1]}</Badge>{!!l.check?.notes.length && <ul className="mt-1 space-y-0.5 break-words text-xs text-slate-600">{l.check.notes.map((x) => <li key={x}>{x}</li>)}</ul>}</>
                          : <span className="text-xs text-slate-500">{l.url ? "Not verified" : l.status === "posted" ? "Add the address to verify it" : "After it is published"}</span>}
                    </div>
                  </Td>
                  <Td>
                    <div className={cx(everyone ? "grid w-max grid-cols-2 justify-items-start" : "flex flex-col items-start")}>
                      {l.url && <Button size="sm" variant="ghost" disabled={!!checking.length} onClick={() => check([l])}>Verify</Button>}
                      <Button size="sm" variant="ghost" onClick={() => setForm({ link: l })}>Edit</Button>
                      {everyone && (l.status === "planned" ? <Button size="sm" variant="ghost" onClick={() => setForm({ link: l, publish: true })}>Mark live</Button>
                        : l.lost ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => linkCampaign.markLost(l.id, false))}>Mark live</Button>
                          : <Button size="sm" variant="ghost" disabled={pending} onClick={() => markLost(l)}>Mark lost</Button>)}
                      {l.source === "manual" && <Button size="sm" variant="ghost" className="text-red-600" disabled={pending} onClick={() => remove(l)}>Delete</Button>}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      {list.pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm text-slate-600">
          <span>Page {list.page} of {list.pages}, {list.total.toLocaleString("en")} links</span>
          <span className="flex gap-2"><Button size="sm" variant="secondary" disabled={list.page === 1} onClick={() => go({ page: list.page - 1 })}>Previous</Button><Button size="sm" variant="secondary" disabled={list.page === list.pages} onClick={() => go({ page: list.page + 1 })}>Next</Button></span>
        </nav>
      )}
      {everyone && <input ref={files} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Proof image" onChange={(e) => { const file = e.target.files?.[0], id = proofFor.current; e.target.value = ""; if (file) act(() => linkCampaign.uploadProof(id, file)); }} />}
      {form && <LinkForm link={form.link} publish={form.publish} campaigns={campaigns} campaign={filters.campaign} today={today} onClose={() => setForm(null)} />}
    </Card>
  );
}
