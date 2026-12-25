"use client";
// A user's Link Building campaigns: search, status filter, cards or a table, and a menu of actions for each campaign.
// Once a campaign is submitted, its user views it here and asks the admins to improve or delete it. An approved improvement lets them edit it; admins manage it on All Campaigns.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Button, Card, EmptyState, Input, LinkButton, Table, Td, Th, cx } from "@/components/ui";
import type { LinkCampaignStatus, LinkRequestKind, LinkRequestStatus } from "@/db/schema";
import { STATUS_LABEL, canChange, letsEdit } from "@/lib/link-building/status";
import { RequestBadge, RequestPopup } from "./requests";
import { CampaignStatusBadge, useSteps } from "./steps";
import { Progress, ViewSwitch, useView } from "./view";

export type CampaignRow = {
  id: string; name: string; status: LinkCampaignStatus; credits: number;
  /** Links posted, out of all of them. */
  done: number; total: number;
  /** Posted, late and credits, ready to show. */
  figures: [string, string, string];
  /** Created on, ready to show. */
  date: string;
  /** Its requests that an admin still has to answer or carry out. */
  requests: { id: string; kind: LinkRequestKind; status: LinkRequestStatus }[];
};

const HEADINGS = ["Posted", "Late", "Credits"];
const FILTERS: { value: LinkCampaignStatus | ""; label: string }[] = [{ value: "", label: "All" }, { value: "active", label: "Active" }, { value: "paused", label: "Paused" }, { value: "completed", label: "Completed" }, { value: "draft", label: "Drafts" }];

/** The way of a campaign to its start. Shown only while there are campaigns in it. */
const WAITING = (["submitted", "review", "approved", "rejected"] as const).map((value) => ({ value, label: STATUS_LABEL[value] }));

const MENU = { id: "pgx-campaign-menu", width: 240 };
const menuItem = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left disabled:pointer-events-none disabled:opacity-40";

const pageOf = (c: CampaignRow) => `/link-building/${c.id}`;
const editOf = (c: CampaignRow) => `/link-building/new?id=${c.id}`;
/** Does its user still set it up? If not, they ask an admin to improve or delete it. */
const open = (c: CampaignRow) => canChange(c.status, false);
const ASKS = [{ kind: "improvement", icon: "sparkle", label: "Request Improvement", sent: "Improvement Requested" }, { kind: "deletion", icon: "x", label: "Request Campaign Deletion", sent: "Deletion Requested" }] as const;
const Requests = ({ c, className }: { c: CampaignRow; className: string }) => c.requests.length > 0 && <div className={cx("flex flex-wrap gap-2", className)}>{c.requests.map((r) => <RequestBadge key={r.id} kind={r.kind} status={r.status} />)}</div>;

export function CampaignListing({ campaigns }: { campaigns: CampaignRow[] }) {
  const { pending, remove } = useSteps();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<LinkCampaignStatus | "">("");
  const [menu, setMenu] = useState<{ id: string; top: number; left: number } | null>(null);
  const [view, setView] = useView("pgx-campaign-view", "cards");
  const [asking, setAsking] = useState<{ campaign: CampaignRow; kind: LinkRequestKind } | null>(null);
  const pop = useRef<HTMLDivElement>(null);

  // the menu is fixed on the screen, so it must not stay behind when the page moves
  useEffect(() => {
    const hide = () => pop.current?.hidePopover();
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => { window.removeEventListener("scroll", hide, true); window.removeEventListener("resize", hide); };
  }, []);

  const q = query.trim().toLowerCase();
  const rows = campaigns.filter((c) => (!status || c.status === status) && c.name.toLowerCase().includes(q));
  const chosen = campaigns.find((c) => c.id === menu?.id);
  const clear = () => { setQuery(""); setStatus(""); };

  const place = (c: CampaignRow, button: HTMLButtonElement) => {
    const r = button.getBoundingClientRect();
    const below = r.bottom + 6, height = open(c) ? 126 : 162; // three options, or four
    setMenu({ id: c.id, top: below + height > window.innerHeight ? Math.max(8, r.top - height - 6) : below, left: Math.max(8, r.right - MENU.width) });
  };

  const menuButton = (c: CampaignRow) => (
    <button type="button" disabled={pending} popoverTarget={MENU.id} onClick={(e) => place(c, e.currentTarget)} aria-label={`Actions for ${c.name}`}
      className="pgx-press grid size-9 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"><Icon name="more" size={18} strokeWidth={3} /></button>
  );
  /** The one thing most likely wanted next; the menu has the rest. */
  const mainAction = (c: CampaignRow) => {
    if (!open(c)) return <LinkButton href={pageOf(c)} variant="secondary" className="flex-1">View Campaign</LinkButton>;
    return <LinkButton href={editOf(c)} className="flex-1">{c.status === "rejected" ? "Fix and Resubmit" : "Continue Setup"}</LinkButton>;
  };

  if (!campaigns.length) {
    return (
      <Card padded={false}>
        <EmptyState title="No campaigns yet" description="Set up a business, plan the campaign, then submit it for approval."
          action={<LinkButton href="/link-building/new"><Icon name="plus" size={16} />Create Your First Campaign</LinkButton>} />
      </Card>
    );
  }

  return (
    <>
      <div role="search" className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-2.5 text-slate-500" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search campaigns…" aria-label="Search campaigns" style={{ paddingLeft: "2.5rem" }} />
        </div>
        <div role="group" aria-label="Filter by status" className="pgx-seg">
          {[...FILTERS, ...WAITING.filter((f) => status === f.value || campaigns.some((c) => c.status === f.value))].map((f) => {
            const on = status === f.value, n = f.value ? campaigns.filter((c) => c.status === f.value).length : campaigns.length;
            return (
              <button key={f.label} type="button" aria-pressed={on} onClick={() => setStatus(f.value)}>
                {f.label} <span className="pgx-seg-n">{n}</span>
              </button>
            );
          })}
        </div>
        <ViewSwitch view={view} onChange={setView} className="ml-auto" />
      </div>
      <p role="status" className="sr-only">{rows.length} campaign{rows.length === 1 ? "" : "s"} shown</p>

      {!rows.length ? (
        <Card padded={false}><EmptyState title="No campaigns match" description="Try another search or status." action={<Button variant="secondary" onClick={clear}>Clear filters</Button>} /></Card>
      ) : view === "cards" ? (
        <ul aria-label="Campaigns" className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {rows.map((c) => (
            <li key={c.id} className="flex min-w-0 flex-col rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)] transition-colors hover:border-brand-200">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon name="campaigns" size={18} /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[15px] font-semibold"><Link href={pageOf(c)} title={c.name} className="text-slate-900 hover:text-brand-700">{c.name}</Link></h2>
                  <p className="mt-0.5 text-xs text-slate-600">Created {c.date}</p>
                </div>
                <CampaignStatusBadge status={c.status} />
              </div>
              <Requests c={c} className="mt-3" />
              <div className="mb-5 mt-5 flex min-h-8 flex-col justify-center"><Progress c={c} unit="links" /></div>
              <dl className="mb-5 mt-auto grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface-2 py-2.5 text-center">
                {HEADINGS.map((label, i) => (
                  <div key={label}><dt className="text-xs text-slate-600">{label}</dt><dd className="text-sm font-semibold tabular-nums text-slate-900">{c.figures[i]}</dd></div>
                ))}
              </dl>
              <div className="flex items-center gap-2">{mainAction(c)}{menuButton(c)}</div>
            </li>
          ))}
        </ul>
      ) : (
        <Card padded={false}>
          <Table id="link-campaign-listing">
            <thead><tr><Th>Campaign</Th><Th>Status</Th><Th>Progress</Th>{HEADINGS.map((h) => <Th key={h} className="text-right">{h}</Th>)}<Th>Created</Th><Th>Actions</Th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/60">
                  <Td><Link href={pageOf(c)} className="font-medium text-slate-900 hover:text-brand-700">{c.name}</Link></Td>
                  <Td><CampaignStatusBadge status={c.status} /><Requests c={c} className="mt-1.5" /></Td>
                  <Td><Progress c={c} unit="links" /></Td>
                  {c.figures.map((f, i) => <Td key={HEADINGS[i]} className="text-right tabular-nums">{f}</Td>)}
                  <Td className="whitespace-nowrap text-slate-600">{c.date}</Td>
                  <Td><div className="flex items-center gap-1">{!open(c) && <LinkButton href={pageOf(c)} size="sm" variant="secondary">View</LinkButton>}{menuButton(c)}</div></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      <div ref={pop} id={MENU.id} popover="auto" style={menu ? { top: menu.top, left: menu.left, width: MENU.width } : undefined}
        className="fixed inset-auto m-0 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-1.5 text-sm text-slate-700 shadow-[0_18px_40px_-12px_rgb(15_23_42/.35)]">
        {chosen && (
          <>
            <Link href={pageOf(chosen)} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="eye" size={15} />View</Link>
            {!open(chosen) && (chosen.requests.some(letsEdit)
              ? <Link href={editOf(chosen)} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="settings" size={15} />Edit Campaign</Link>
              : <button type="button" disabled className={menuItem}><Icon name="settings" size={15} />Edit Campaign</button>)}
            {!open(chosen) ? ASKS.map(({ kind, icon, label, sent }) => {
              const waits = chosen.requests.some((r) => r.kind === kind && r.status === "pending");
              return <button key={kind} type="button" disabled={waits} onClick={() => { pop.current?.hidePopover(); setAsking({ campaign: chosen, kind }); }} className={cx(menuItem, kind === "deletion" ? "text-red-600 hover:bg-red-50" : "hover:bg-slate-100")}><Icon name={icon} size={15} />{waits ? sent : label}</button>;
            }) : <>
            <Link href={editOf(chosen)} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="settings" size={15} />{chosen.status === "draft" ? "Continue Setup" : "Fix and Resubmit"}</Link>
            <button type="button" onClick={() => { pop.current?.hidePopover(); remove({ id: chosen.id, name: chosen.name, status: chosen.status, left: chosen.total - chosen.done, credits: chosen.credits }); }} className={cx(menuItem, "text-red-600 hover:bg-red-50")}><Icon name="x" size={15} />Delete</button>
            </>}
          </>
        )}
      </div>
      {asking && <RequestPopup {...asking} onClose={() => setAsking(null)} />}
    </>
  );
}
