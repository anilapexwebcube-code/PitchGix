"use client";
// Campaign listing: search, status filter, cards or a table, and a menu of actions for each campaign.
// The actions are the campaign page's own.
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { unstable_isUnrecognizedActionError as isOldVersion } from "next/navigation";
import { useConfirm, type ConfirmOptions } from "@/components/confirm";
import type { FormAction } from "@/components/forms";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Button, Card, EmptyState, Input, LinkButton, StatusBadge, Table, Td, Th, cx, pct } from "@/components/ui";
import type { CampaignStatus } from "@/db/schema";
import { deleteCampaign, setCampaignStatus } from "./actions";
import { parseDraft, readDraft, watchDraft, writeDraft } from "./new/wizard-data";

export type CampaignRow = {
  id: string; name: string; status: CampaignStatus;
  /** Contacts whose sequence has ended, out of all contacts in the campaign. */
  done: number; total: number;
  sent: number; opened: number; replied: number;
  /** Created on, ready to show. */
  date: string;
};

const FILTERS: { value: CampaignStatus | ""; label: string }[] = [{ value: "", label: "All" }, { value: "active", label: "Active" }, { value: "paused", label: "Paused" }, { value: "completed", label: "Completed" }, { value: "draft", label: "Drafts" }];

/** Cards or a table, remembered in this browser. */
type View = "cards" | "list";
const VIEW_KEY = "pgx-campaign-view";
const readView = (): View => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "cards"; } catch { return "cards"; } };
const watchView = (cb: () => void) => { window.addEventListener(VIEW_KEY, cb); return () => window.removeEventListener(VIEW_KEY, cb); };
const saveView = (v: View) => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* the view stays as it is */ } window.dispatchEvent(new Event(VIEW_KEY)); };

const MENU = { id: "pgx-campaign-menu", width: 176, height: 198 };
const menuItem = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left disabled:pointer-events-none disabled:opacity-40";

function Progress({ c }: { c: CampaignRow }) {
  if (!c.total) return <span className="text-xs text-slate-500">No contacts yet</span>;
  const p = Math.floor((c.done / c.total) * 100);
  return (
    <div className="min-w-40">
      <div className="flex justify-between gap-3 text-xs tabular-nums"><span className="font-medium text-slate-700">{p}%</span><span className="text-slate-500">{c.done} of {c.total} contacts</span></div>
      <div role="progressbar" aria-label={`Progress of ${c.name}`} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--pgx-track)]">
        <div className="pgx-bar h-full rounded-full bg-[var(--pgx-chart)]" style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

/** The campaign saved half-way in the wizard. It lives in this browser only. */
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
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<CampaignStatus | "">("");
  const [menu, setMenu] = useState<{ id: string; top: number; left: number } | null>(null);
  const view = useSyncExternalStore(watchView, readView, (): View => "cards");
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
    const below = r.bottom + 6;
    setMenu({ id, top: below + MENU.height > window.innerHeight ? Math.max(8, r.top - MENU.height - 6) : below, left: Math.max(8, r.right - MENU.width) });
  };

  async function act(action: FormAction, fields: Record<string, string>, confirm: ConfirmOptions) {
    pop.current?.hidePopover();
    if (!(await ask(confirm))) return;
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    start(async () => {
      try {
        const r = await action(null, data);
        if (r?.ok && r.message) toast.success(r.message);
        else if (r?.error) toast.error(r.error);
      } catch (e) {
        // this tab is older than the version now live
        if (!isOldVersion(e)) throw e;
        toast.error("PitchGix was updated. Reload the page and try again.");
      }
    });
  }
  const pause = (c: CampaignRow) => act(setCampaignStatus, { id: c.id, status: "paused" },
    { title: `Pause "${c.name}"?`, message: "No more emails or follow-ups go out from this campaign until you resume it.", confirmLabel: "Pause campaign", tone: "danger" });
  const resume = (c: CampaignRow) => act(setCampaignStatus, { id: c.id, status: "active" },
    { title: `Resume "${c.name}"?`, message: "Emails start going out again to the contacts in progress.", confirmLabel: "Resume campaign" });
  const remove = (c: CampaignRow) => act(deleteCampaign, { id: c.id, ...(email ? { from: "email" } : {}) },
    { title: `Delete "${c.name}"?`, message: "Its queue of unsent emails is removed. Sent-email history and stats stay on the contacts. This cannot be undone.", confirmLabel: "Delete campaign", tone: "danger" });

  const menuButton = (c: CampaignRow) => (
    <button type="button" disabled={pending} popoverTarget={MENU.id} onClick={(e) => place(c.id, e.currentTarget)} aria-label={`Actions for ${c.name}`}
      className="pgx-press grid size-9 shrink-0 place-items-center rounded-lg text-lg leading-none text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"><span aria-hidden>⋮</span></button>
  );
  /** The one thing most likely wanted next; the menu has the rest. */
  const mainAction = (c: CampaignRow) => {
    if (c.status === "paused") return <Button className="flex-1" disabled={pending} onClick={() => resume(c)}><Icon name="send" size={15} />Resume</Button>;
    if (c.status === "active") return <Button variant="secondary" className="flex-1" disabled={pending} onClick={() => pause(c)}><Icon name="clock" size={15} />Pause</Button>;
    return <LinkButton href={`/campaigns/${c.id}`} variant={c.status === "draft" ? "primary" : "secondary"} className="flex-1">{c.status === "draft" ? "Continue Setup" : "View Results"}</LinkButton>;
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
          {FILTERS.map((f) => {
            const on = status === f.value, n = f.value ? campaigns.filter((c) => c.status === f.value).length : campaigns.length;
            return (
              <button key={f.label} type="button" aria-pressed={on} onClick={() => setStatus(f.value)}
                className={cx("h-9 rounded-[10px] px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500", on ? "bg-selected text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
                {f.label} <span className="ml-0.5 text-xs font-normal tabular-nums">{n}</span>
              </button>
            );
          })}
        </div>
        <div role="group" aria-label="View" className="ml-auto flex rounded-[10px] border border-slate-300 bg-surface p-0.5">
          {([["cards", "grid", "Cards"], ["list", "lists", "List"]] as const).map(([v, icon, label]) => (
            <button key={v} type="button" aria-pressed={view === v} aria-label={label} title={label} onClick={() => saveView(v)}
              className={cx("grid h-8 w-9 place-items-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-brand-500", view === v ? "bg-selected text-brand-700" : "text-slate-600 hover:text-slate-900")}><Icon name={icon} size={16} /></button>
          ))}
        </div>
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
                  <h2 className="truncate text-[15px] font-semibold"><Link href={`/campaigns/${c.id}`} title={c.name} className="text-slate-900 hover:text-brand-700">{c.name}</Link></h2>
                  <p className="mt-0.5 text-xs text-slate-600">Created {c.date}</p>
                </div>
                <StatusBadge status={c.status} />
              </div>
              <div className="mb-5 mt-5 flex min-h-8 flex-col justify-center"><Progress c={c} /></div>
              <dl className="mb-5 mt-auto grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface-2 py-2.5 text-center">
                {([["Sent", c.sent.toLocaleString("en")], ["Opened", pct(c.opened, c.sent)], ["Replied", pct(c.replied, c.total)]]).map(([label, value]) => (
                  <div key={label}><dt className="text-xs text-slate-600">{label}</dt><dd className="text-sm font-semibold tabular-nums text-slate-900">{value}</dd></div>
                ))}
              </dl>
              <div className="flex items-center gap-2">{mainAction(c)}{menuButton(c)}</div>
            </li>
          ))}
        </ul>
      ) : (
        <Card padded={false}>
          <Table id="campaign-listing">
            <thead><tr><Th>Campaign</Th><Th>Status</Th><Th>Progress</Th><Th className="text-right">Sent</Th><Th className="text-right">Opened</Th><Th className="text-right">Replied</Th><Th>Created</Th><Th>Actions</Th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/60">
                  <Td><Link href={`/campaigns/${c.id}`} className="font-medium text-slate-900 hover:text-brand-700">{c.name}</Link></Td>
                  <Td><StatusBadge status={c.status} /></Td>
                  <Td><Progress c={c} /></Td>
                  <Td className="text-right tabular-nums">{c.sent.toLocaleString("en")}</Td>
                  <Td className="text-right tabular-nums">{pct(c.opened, c.sent)}</Td>
                  <Td className="text-right tabular-nums">{pct(c.replied, c.total)}</Td>
                  <Td className="whitespace-nowrap text-slate-600">{c.date}</Td>
                  <Td>{menuButton(c)}</Td>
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
            <Link href={`/campaigns/${chosen.id}`} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="eye" size={15} />View</Link>
            <Link href={`/campaigns/${chosen.id}?tab=settings`} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="settings" size={15} />Edit</Link>
            <button type="button" disabled={chosen.status !== "active"} onClick={() => pause(chosen)} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="clock" size={15} />Pause</button>
            <button type="button" disabled={chosen.status !== "paused"} onClick={() => resume(chosen)} className={cx(menuItem, "hover:bg-slate-100")}><Icon name="send" size={15} />Resume</button>
            <button type="button" onClick={() => remove(chosen)} className={cx(menuItem, "text-red-600 hover:bg-red-50")}><Icon name="x" size={15} />Delete</button>
          </>
        )}
      </div>
    </>
  );
}
