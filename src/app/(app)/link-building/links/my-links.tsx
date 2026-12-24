"use client";
// The list of links with its search and filters; for admins also page checks, and adding or changing a link.
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, Input, Select, Table, Td, Th, cx } from "@/components/ui";
import type { CampaignChoice, LinkFilters, MyLink, listLinks } from "@/lib/link-building/links";
import { KINDS, MODULES } from "@/lib/link-building/strategy-data";
import { KIND, query } from "./shared";
import { useAct } from "../steps";
import { checkLink, linkCampaign } from "../client";
import { LinkForm } from "./link-form";

const STATUS = [["all", "All statuses"], ["published", "Published"], ["planned", "Planned"], ["lost", "Lost"], ["attention", "Needs attention"]] as const;
const HEALTH = { ok: ["green", "Verified"], warning: ["amber", "Warning"], broken: ["red", "Broken"] } as const;
const MENU = { id: "pgx-link-menu", width: 176 };
const item = "flex w-full rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40";
const showDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const titleOf = (l: MyLink) => l.title || l.check?.title;
/** The title of the page, or what is known of a link that has none yet. */
const nameOf = (l: MyLink) => titleOf(l) || (l.url ? l.url.replace(/^https?:\/\/(www\.)?/, "") : `${KIND[l.kind].label} link`);

type Option = "Verify" | "Edit" | "Mark live" | "Mark lost" | "Upload proof" | "Replace proof" | "Remove proof" | "Delete";
/** What an admin can do with a link now. */
const optionsOf = (l: MyLink): Option[] => {
  const all: [Option, boolean][] = [
    ["Verify", !!l.url], ["Edit", true], ["Mark live", l.status === "planned" || l.lost], ["Mark lost", l.status === "posted" && !l.lost],
    ["Upload proof", l.status === "posted" && !l.proofId], ["Replace proof", !!l.proofId], ["Remove proof", !!l.proofId], ["Delete", l.source === "manual"],
  ];
  return all.filter(([, on]) => on).map(([o]) => o);
};

export function MyLinks({ list, filters, campaigns, today, admin }: { list: Awaited<ReturnType<typeof listLinks>>; filters: LinkFilters; campaigns: CampaignChoice[]; today: string; /** sees the links of every user, and is the only one who can change them */ admin: boolean }) {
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

  // the menu is fixed on the screen, so it must not stay behind when the page moves
  const [menu, setMenu] = useState<{ id: string; top: number; left: number } | null>(null), pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hide = () => pop.current?.hidePopover();
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => { window.removeEventListener("scroll", hide, true); window.removeEventListener("resize", hide); };
  }, []);
  const choose = (l: MyLink, option: Option) => {
    pop.current?.hidePopover();
    if (option === "Verify") check([l]);
    else if (option === "Edit") setForm({ link: l });
    else if (option === "Mark lost") markLost(l);
    else if (option === "Remove proof") removeProof(l);
    else if (option === "Delete") remove(l);
    else if (option !== "Mark live") uploadProof(l.id);
    else if (l.status === "planned") setForm({ link: l, publish: true });
    else act(() => linkCampaign.markLost(l.id, false));
  };
  const place = (l: MyLink, button: HTMLButtonElement) => {
    const r = button.getBoundingClientRect(), height = 14 + 36 * optionsOf(l).length;
    setMenu({ id: l.id, top: r.bottom + 6 + height > window.innerHeight ? Math.max(8, r.top - height - 6) : r.bottom + 6, left: Math.max(8, Math.min(r.right, window.innerWidth - 8) - MENU.width) });
  };

  const filtered = !!(filters.q || filters.campaign || filters.creator || filters.type) || filters.status !== "all", { counts, links } = list, chosen = links.find((l) => l.id === menu?.id);
  // an admin sees the links of every user
  const creators = admin ? [...new Map(campaigns.map((c) => [c.creator?.id ?? "none", c.creator?.name ?? "No owner"]))].sort((a, b) => a[1].localeCompare(b[1])) : [];
  const theirs = filters.creator ? campaigns.filter((c) => (c.creator?.id ?? "none") === filters.creator) : campaigns;
  return (
    <>
      <div role="search" className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-2.5 text-slate-500" />
          <Input type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Search by title, domain…" aria-label="Search links" style={{ paddingLeft: "2.5rem" }} />
        </div>
        <div role="group" aria-label="Link type" className="flex flex-wrap gap-1">
          {(["", ...KINDS] as const).map((k) => (
            <button key={k} type="button" aria-pressed={filters.type === k} onClick={() => go({ type: k })}
              className={cx("inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500", filters.type === k ? "bg-selected text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
              {k && <span aria-hidden className={cx("size-1.5 rounded-full", KIND[k].dot)} />}{k ? MODULES[k].label : "All"} <span className="text-xs font-normal tabular-nums">{counts[k || "all"].toLocaleString("en")}</span>
            </button>
          ))}
        </div>
        <Select value={filters.campaign} onChange={(e) => go({ campaign: e.target.value })} aria-label="Campaign" className="w-full sm:w-52">
          <option value="">All campaigns</option>
          {theirs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select value={filters.status} onChange={(e) => go({ status: e.target.value as LinkFilters["status"] })} aria-label="Status" className="w-full sm:w-44">
          {STATUS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </Select>
        {admin && <>
          <Select value={filters.creator} onChange={(e) => go({ creator: e.target.value, campaign: "" })} aria-label="Creator" className="w-full sm:w-44">
            <option value="">All creators</option>
            {creators.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {links.some((l) => l.url) && <Button variant="secondary" disabled={!!checking.length} onClick={() => check(links)}><Icon name="check" size={16} />{checking.length ? `Verifying, ${checking.length} left` : "Verify links"}</Button>}
            <Button onClick={() => setForm({ link: null })} disabled={!campaigns.length} title={campaigns.length ? undefined : "There are no campaigns yet"}><Icon name="plus" size={16} />Add Link</Button>
          </div>
        </>}
      </div>
      <Card padded={false}>
        <div aria-busy={loading} className={cx("transition-opacity", loading && "opacity-60")}>
          {!links.length ? (
            <EmptyState title={filtered ? "No links match" : "No links yet"}
              description={filtered ? "Try another search or filter." : campaigns.length ? `Links appear here on their own once ${admin ? "a submitted campaign is started. You can also add one yourself." : "an admin starts your submitted campaign."}` : admin ? "No user has created a campaign yet." : "Create a campaign and submit it. Its links appear here once an admin starts it."}
              action={filtered ? <Button variant="secondary" onClick={() => { setQ(""); go({ q: "", campaign: "", creator: "", type: "", status: "all" }); }}>Clear filters</Button> : undefined} />
          ) : (
            <Table>
              <thead><tr><Th>Title</Th><Th>Type</Th><Th>Campaign</Th><Th>Domain</Th><Th>Published</Th><Th>Status</Th>{admin && <Th className="!sticky right-0 border-l">Action</Th>}</tr></thead>
              <tbody>
                {links.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/60">
                    <Td>
                      <div className="flex w-64 items-center gap-3 2xl:w-80">
                        {/* eslint-disable-next-line @next/next/no-img-element -- a private image from the database */}
                        {l.image ? <img src={`/api/link-campaigns/${l.campaignId}/media/${l.image.id}`} alt={l.image.alt} loading="lazy" className="size-8 shrink-0 rounded-lg border border-line object-cover" />
                          : <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-slate-500"><Icon name="globe" size={16} /></span>}
                        <div className="min-w-0">
                          {l.url ? (
                            <a href={l.url} target="_blank" rel="noopener noreferrer" title={`Open ${l.url} in a new tab`} className="group block">
                              {titleOf(l) && <span className="block truncate font-medium text-slate-900">{titleOf(l)}</span>}
                              <span className="flex items-center gap-1.5 text-brand-700 group-hover:underline"><span className="line-clamp-2 break-all">{l.url}</span><Icon name="external" size={13} className="shrink-0" /></span>
                            </a>
                          ) : <span className="block truncate font-medium text-slate-700">{nameOf(l)}</span>}
                          <span className="block truncate text-xs text-slate-500" title={`Links to ${l.targetUrl}${l.anchorText ? `, anchor: ${l.anchorText}` : ""}`}>Links to {l.targetUrl.replace(/^https?:\/\/(www\.)?/, "")}{l.anchorText && `, anchor: ${l.anchorText}`}</span>
                        </div>
                      </div>
                    </Td>
                    <Td><Badge tone={KIND[l.kind].tone}>{KIND[l.kind].label}</Badge>{l.source === "manual" && <span className="mt-1 block whitespace-nowrap text-xs text-slate-500">Added by hand</span>}</Td>
                    <Td><Link href={`/link-building/${l.campaignId}`} className="block max-w-44 truncate hover:text-brand-700 hover:underline" title={l.campaign}>{l.campaign}</Link>{admin && <span className="block max-w-44 truncate text-xs text-slate-500" title={l.creator?.email}>{l.creator ? `By ${l.creator.name}` : "No owner"}</span>}</Td>
                    <Td>{l.domain ? <span className="block max-w-48 truncate" title={l.domain}>{l.domain}</span> : <span className="whitespace-nowrap text-slate-500">{l.status === "posted" ? "No address saved" : "Not published"}</span>}</Td>
                    <Td className="whitespace-nowrap tabular-nums">{l.status === "posted" ? showDay(l.date) : <span className="text-slate-500">Planned {showDay(l.date)}</span>}</Td>
                    <Td>
                      <div className="flex w-40 flex-wrap items-center gap-1.5">
                        <Badge dot tone={l.lost ? "red" : l.status === "posted" ? "green" : l.late ? "amber" : "gray"}>{l.lost ? "Lost" : l.status === "posted" ? "Live" : l.late ? "Late" : "Planned"}</Badge>
                        {checking.includes(l.id) ? <span className="text-xs text-slate-500">Verifying…</span> : l.health ? <Badge tone={HEALTH[l.health][0]}>{HEALTH[l.health][1]}</Badge> : l.url && <span className="text-xs text-slate-500">Not verified</span>}
                        {l.proofId && <a href={`/api/link-campaigns/${l.campaignId}/media/${l.proofId}`} target="_blank" rel="noopener noreferrer" title={l.proofName ?? undefined} className="text-xs text-brand-700 hover:underline">View proof</a>}
                        {!!l.check?.notes.length && !checking.includes(l.id) && <ul className="w-full space-y-0.5 break-words text-xs text-slate-600">{l.check.notes.map((x) => <li key={x}>{x}</li>)}</ul>}
                      </div>
                    </Td>
                    {admin && <Td className="sticky right-0 border-l bg-surface"><Button type="button" size="sm" variant="secondary" disabled={pending || !!checking.length} popoverTarget={MENU.id} onClick={(e) => place(l, e.currentTarget)} aria-label={`Actions for ${nameOf(l)}`}>Actions<Icon name="chevronRight" size={14} className="rotate-90" /></Button></Td>}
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
      </Card>
      {admin && <>
        <div ref={pop} id={MENU.id} popover="auto" style={menu ? { top: menu.top, left: menu.left, width: MENU.width } : undefined}
          className="fixed inset-auto m-0 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-1.5 text-sm text-slate-700 shadow-[0_18px_40px_-12px_rgb(15_23_42/.35)]">
          {chosen && optionsOf(chosen).map((o) => <button key={o} type="button" className={cx(item, o === "Delete" && "text-red-600")} onClick={() => choose(chosen, o)}>{o}</button>)}
        </div>
        <input ref={files} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Proof image" onChange={(e) => { const file = e.target.files?.[0], id = proofFor.current; e.target.value = ""; if (file) act(() => linkCampaign.uploadProof(id, file)); }} />
      </>}
      {form && <LinkForm link={form.link} publish={form.publish} campaigns={campaigns} campaign={filters.campaign} today={today} onClose={() => setForm(null)} />}
    </>
  );
}
