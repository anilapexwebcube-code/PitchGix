"use client";
// Campaign listing: search, status filter, cards or a table, and a menu of actions for each campaign.
// It shows the email campaigns, or a user's Link Building ones: their actions, pages and figures differ. A Link Building
// campaign is only viewed here once it is submitted; admins manage it on All Campaigns.
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { unstable_isUnrecognizedActionError as isOldVersion, useRouter } from "next/navigation";
import { useConfirm, type ConfirmOptions } from "@/components/confirm";
import type { ActionResult } from "@/components/forms";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Button, Card, EmptyState, Input, LinkButton, StatusBadge, Table, Td, Th, cx } from "@/components/ui";
import type { CampaignStatus, LinkCampaignStatus } from "@/db/schema";
import { STATUS_LABEL, canChange } from "@/lib/link-building/status";
import { deleteCampaign, setCampaignStatus } from "./actions";
import { linkCampaign } from "./link/client";
import { CampaignStatusBadge } from "./link/steps";
import { parseDraft, readDraft, watchDraft, writeDraft } from "./new/wizard-data";
import { Progress, ViewSwitch, useView } from "./view";

type AnyStatus = CampaignStatus | LinkCampaignStatus;
export type CampaignRow = {
  id: string; name: string; status: AnyStatus;
  /** Contacts whose sequence has ended, or links posted, out of all of them. */
  done: number; total: number;
  /** Three figures to show, in the order of the dashboard's headings. */
  figures: [string, string, string];
  /** Created on, ready to show. */
  date: string;
};

const FILTERS: { value: AnyStatus | ""; label: string }[] = [{ value: "", label: "All" }, { value: "active", label: "Active" }, { value: "paused", label: "Paused" }, { value: "completed", label: "Completed" }, { value: "draft", label: "Drafts" }];

/** The way of a Link Building campaign to its start. Shown only while there are campaigns in it. */
const WAITING = (["submitted", "review", "approved", "rejected"] as const).map((value) => ({ value, label: STATUS_LABEL[value] }));

const MENU = { id: "pgx-campaign-menu", width: 176 };
const menuItem = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left disabled:pointer-events-none disabled:opacity-40";

/** A draft from before drafts were kept in the database. It lives in this browser until it is saved again. */
function WizardDraft() {
  const ask = useConfirm();
  const draft = parseDraft(useSyncExternalStore(watchDraft, readDraft, () => ""));
  if (!draft) return null;
  const name = draft.business.name || "Unnamed business";
  const discard = async () => {
    if (await ask({ title: "Discard this draft?", message: `The unfinished campaign for "${name}" is removed from this browser. This cannot be undone.`, confirmLabel: "Discard draft", tone: "danger" })) writeDraft(null);
  };
  return (
    <section aria-label="Unfinished campaign" className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-brand-200 bg-brand-50 p-4 sm:px-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-brand-600"><Icon name="templates" size={18} /></span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
        <p className="text-xs text-slate-600">Unfinished campaign, saved in this browser on {new Date(draft.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>
      </div>
      <div className="flex gap-2"><Button variant="secondary" onClick={discard}>Discard</Button><LinkButton href="/campaigns/new">Continue Setup</LinkButton></div>
    </section>
  );
}

/** `email`: on the email Campaign dashboard, where new campaigns use the email form instead of the wizard. */
export function CampaignListing({ campaigns, email = false }: { campaigns: CampaignRow[]; email?: boolean }) {
  const ask = useConfirm();
  const router = useRouter();
  const unit = email ? "contacts" : "links", headings = email ? ["Sent", "Opened", "Replied"] : ["Posted", "Late", "Credits"];
  const pageOf = (c: CampaignRow) => (email ? `/campaigns/${c.id}` : `/campaigns/link/${c.id}`);
  const editOf = (c: CampaignRow) => (email ? `/campaigns/${c.id}?tab=settings` : `/campaigns/new?id=${c.id}`);
  /** Can more be done with it than view it? */
  const open = (c: CampaignRow) => email || canChange(c.status as LinkCampaignStatus, false);
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<AnyStatus | "">("");
  const [menu, setMenu] = useState<{ id: string; top: number; left: number } | null>(null);
  const [view, setView] = useView("pgx-campaign-view", "cards");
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

  const place = (id: string, button: HTMLButtonElement) => {
    const r = button.getBoundingClientRect();
    const below = r.bottom + 6, height = email ? 198 : 126; // five options, or three
    setMenu({ id, top: below + height > window.innerHeight ? Math.max(8, r.top - height - 6) : below, left: Math.max(8, r.right - MENU.width) });
  };

  const formOf = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return data;
  };
  async function act(action: () => Promise<ActionResult>, confirm: ConfirmOptions) {
    pop.current?.hidePopover();
    if (!(await ask(confirm))) return;
    start(async () => {
      try {
        const r = await action();
        if (r?.ok && r.message) toast.success(r.message);
        else if (r?.error) toast.error(r.error);
        if (!email) router.refresh();
      } catch (e) {
        // this tab is older than the version now live
        if (!isOldVersion(e)) throw e;
        toast.error("PitchGix was updated. Reload the page and try again.");
      }
    });
  }
  const pause = (c: CampaignRow) => act(() => setCampaignStatus(null, formOf({ id: c.id, status: "paused" })),
    { title: `Pause "${c.name}"?`, message: "No more emails or follow-ups go out from this campaign until you resume it.", confirmLabel: "Pause campaign", tone: "danger" });
  const resume = (c: CampaignRow) => act(() => setCampaignStatus(null, formOf({ id: c.id, status: "active" })),
    { title: `Resume "${c.name}"?`, message: "Emails start going out again to the contacts in progress.", confirmLabel: "Resume campaign" });
  const remove = (c: CampaignRow) => act(() => (email ? deleteCampaign(null, formOf({ id: c.id, from: "email" })) : linkCampaign.remove(c.id)),
    { title: `Delete "${c.name}"?`, message: email ? "Its queue of unsent emails is removed. Sent-email history and stats stay on the contacts. This cannot be undone." : "Its details, plan and history are removed. This cannot be undone.", confirmLabel: "Delete campaign", tone: "danger" });

  const badge = (c: CampaignRow) => (email ? <StatusBadge status={c.status} /> : <CampaignStatusBadge status={c.status as LinkCampaignStatus} />);
  const menuButton = (c: CampaignRow) => (
    <button type="button" disabled={pending} popoverTarget={MENU.id} onClick={(e) => place(c.id, e.currentTarget)} aria-label={`Actions for ${c.name}`}
      className="pgx-press grid size-9 shrink-0 place-items-center rounded-lg text-lg leading-none text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"><span aria-hidden>⋮</span></button>
  );
  /** The one thing most likely wanted next; the menu has the rest. */
  const mainAction = (c: CampaignRow) => {
    if (!open(c)) return <LinkButton href={pageOf(c)} variant="secondary" className="flex-1">View Campaign</LinkButton>;
    if (c.status === "paused") return <Button className="flex-1" disabled={pending} onClick={() => resume(c)}><Icon name="send" size={15} />Resume</Button>;
    if (c.status === "active") return <Button variant="secondary" className="flex-1" disabled={pending} onClick={() => pause(c)}><Icon name="clock" size={15} />Pause</Button>;
    if (c.status === "rejected") return <LinkButton href={editOf(c)} className="flex-1">Fix and Resubmit</LinkButton>;
    return <LinkButton href={c.status === "draft" && !email ? editOf(c) : pageOf(c)} variant={c.status === "draft" ? "primary" : "secondary"} className="flex-1">{c.status === "draft" ? "Continue Setup" : "View Results"}</LinkButton>;
  };

  if (!campaigns.length) {
    return (
      <>
        {!email && <WizardDraft />}
        <Card padded={false}>
          <EmptyState title="No campaigns yet" description={email ? "Choose who sends it, write the emails, then add contacts." : "Set up a business, plan the campaign, then review and launch it."}
            action={<LinkButton href={email ? "/campaigns/new/email" : "/campaigns/new"}><Icon name="plus" size={16} />{email ? "Create Email Campaign" : "Create Your First Campaign"}</LinkButton>} />
        </Card>
      </>
    );
  }

  return (
    <>
      {!email && <WizardDraft />}
      <div role="search" className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-2.5 text-slate-500" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search campaigns…" aria-label="Search campaigns" style={{ paddingLeft: "2.5rem" }} />
        </div>
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1">
          {(email ? FILTERS : [...FILTERS, ...WAITING.filter((f) => status === f.value || campaigns.some((c) => c.status === f.value))]).map((f) => {
            const on = status === f.value, n = f.value ? campaigns.filter((c) => c.status === f.value).length : campaigns.length;
            return (
              <button key={f.label} type="button" aria-pressed={on} onClick={() => setStatus(f.value)}
                className={cx("h-9 rounded-[10px] px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500", on ? "bg-selected text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
                {f.label} <span className="ml-0.5 text-xs font-normal tabular-nums">{n}</span>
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
                {badge(c)}
              </div>
              <div className="mb-5 mt-5 flex min-h-8 flex-col justify-center"><Progress c={c} unit={unit} /></div>
              <dl className="mb-5 mt-auto grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface-2 py-2.5 text-center">
                {headings.map((label, i) => (
                  <div key={label}><dt className="text-xs text-slate-600">{label}</dt><dd className="text-sm font-semibold tabular-nums text-slate-900">{c.figures[i]}</dd></div>
                ))}
              </dl>
              <div className="flex items-center gap-2">{mainAction(c)}{open(c) && menuButton(c)}</div>
            </li>
          ))}
        </ul>
      ) : (
        <Card padded={false}>
          <Table id={email ? "campaign-listing" : "link-campaign-listing"}>
            <thead><tr><Th>Campaign</Th><Th>Status</Th><Th>Progress</Th>{headings.map((h) => <Th key={h} className="text-right">{h}</Th>)}<Th>Created</Th><Th>Actions</Th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/60">
                  <Td><Link href={pageOf(c)} className="font-medium text-slate-900 hover:text-brand-700">{c.name}</Link></Td>
                  <Td>{badge(c)}</Td>
                  <Td><Progress c={c} unit={unit} /></Td>
                  {c.figures.map((f, i) => <Td key={headings[i]} className="text-right tabular-nums">{f}</Td>)}
                  <Td className="whitespace-nowrap text-slate-600">{c.date}</Td>
                  <Td>{open(c) ? menuButton(c) : <LinkButton href={pageOf(c)} size="sm" variant="secondary">View</LinkButton>}</Td>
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
            <Link href={editOf(chosen)} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="settings" size={15} />{email ? "Edit" : chosen.status === "draft" ? "Continue Setup" : "Fix and Resubmit"}</Link>
            {email && <button type="button" disabled={chosen.status !== "active"} onClick={() => pause(chosen)} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="clock" size={15} />Pause</button>}
            {email && <button type="button" disabled={chosen.status !== "paused"} onClick={() => resume(chosen)} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="send" size={15} />Resume</button>}
            <button type="button" onClick={() => remove(chosen)} className={cx(menuItem, "text-red-600 hover:bg-red-50")}><Icon name="x" size={15} />Delete</button>
          </>
        )}
      </div>
    </>
  );
}
