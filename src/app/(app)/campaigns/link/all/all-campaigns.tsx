"use client";
// Every user's Link Building campaigns as a table or cards, for admins: search, filters, sorting and the steps of a campaign's life.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Button, Card, EmptyState, Input, Select, SortTh, Table, Td, Th, cx } from "@/components/ui";
import { STATUSES, STATUS_LABEL, STEPS, stepsFor, unsent, type Step } from "@/lib/link-building/status";
import type { Creator } from "@/lib/link-building/store";
import type { SortState } from "@/lib/sort";
import { Progress, ViewSwitch, useView } from "../../view";
import { CampaignStatusBadge, useSteps, type Moving } from "../steps";

export type AnyCampaign = Moving & { /** LB-12 */ code: string; business: string; links: number; /** past their date, not posted */ late: number; months: number; /** ready to show; null for a draft */ submitted: string | null; /** null when that user no longer exists */ creator: Creator | null };
/** Stands for the campaigns whose user no longer exists. */
const NOBODY = "none", MENU = { id: "pgx-all-campaigns-menu", width: 192 };
/** The steps in the menu, in order. All of them can always be clicked; one the status does not allow says why instead. */
const MENU_STEPS: [Step, string][] = [["review", "Review"], ["approve", "Approve"], ["start", "Start Campaign"], ["pause", "Pause"], ["resume", "Resume"], ["complete", "Mark as Completed"], ["reject", "Reject"]];
const whyNot = (c: AnyCampaign, step: Step, label: string) => step === "resume" && c.status === "completed" ? `Every planned link of ${c.code} is posted, so there is nothing to resume.`
  : `${c.code} is ${STATUS_LABEL[c.status].toLowerCase()}. "${label}" works when a campaign is ${STEPS[step].from.map((s) => STATUS_LABEL[s].toLowerCase()).join(" or ")}.`;
const userOf = (c: AnyCampaign) => c.creator?.id ?? NOBODY;
const months = (c: AnyCampaign) => `${c.months} month${c.months === 1 ? "" : "s"}`;
const item = "flex w-full rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40";

export function AllCampaigns({ campaigns, sort }: { campaigns: AnyCampaign[]; sort: SortState }) {
  const { pending, move, remove, popup } = useSteps();
  const [query, setQuery] = useState(""), [status, setStatus] = useState(""), [picked, setPicked] = useState("");
  const [menu, setMenu] = useState<{ id: string; top: number; left: number } | null>(null), pop = useRef<HTMLDivElement>(null);
  const [view, setView] = useView("pgx-all-campaigns-view", "list");
  const users = [...new Map(campaigns.map((c) => [userOf(c), c.creator?.name ?? "No owner"]))].sort((a, b) => a[1].localeCompare(b[1]));
  const user = users.some(([id]) => id === picked) ? picked : ""; // their last campaign may be gone
  const q = query.trim().toLowerCase();
  const rows = campaigns.filter((c) => (!status || c.status === status) && (!user || userOf(c) === user) && [c.code, c.name, c.business, c.creator?.name].some((x) => x?.toLowerCase().includes(q)));

  // the menu is fixed on the screen, so it must not stay behind when the page moves
  useEffect(() => {
    const hide = () => pop.current?.hidePopover();
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => { window.removeEventListener("scroll", hide, true); window.removeEventListener("resize", hide); };
  }, []);
  const chosen = campaigns.find((c) => c.id === menu?.id);
  const allowed = (c: AnyCampaign, step: Step) => stepsFor(c.status, true, c.left).includes(step);
  const choose = (c: AnyCampaign, step: Step, label: string) => {
    pop.current?.hidePopover();
    if (allowed(c, step)) move(c, step); else toast.info(whyNot(c, step, label), "Not possible now");
  };
  const place = (c: AnyCampaign, button: HTMLButtonElement) => {
    const r = button.getBoundingClientRect(), height = 14 + 36 * (MENU_STEPS.length + 3); // with View, Edit and Delete
    setMenu({ id: c.id, top: r.bottom + 6 + height > window.innerHeight ? Math.max(8, r.top - height - 6) : r.bottom + 6, left: Math.max(8, r.right - MENU.width) });
  };

  /** One button that opens the menu with every action; those the campaign's status allows stand out. `wide`: over the full width of a card. */
  const actions = (c: AnyCampaign, wide = false) => (
    <Button type="button" size={wide ? "md" : "sm"} variant="secondary" className={cx(wide && "w-full")} disabled={pending} popoverTarget={MENU.id} onClick={(e) => place(c, e.currentTarget)} aria-label={`Actions for ${c.code}`}>
      Actions<Icon name="chevronRight" size={14} className="rotate-90" />
    </Button>
  );

  if (!campaigns.length) return <Card padded={false}><EmptyState title="No campaigns yet" description="Campaigns appear here as soon as a user creates one." /></Card>;
  return (
    <>
      <div role="search" className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-2.5 text-slate-500" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ID, user or business…" aria-label="Search all campaigns" style={{ paddingLeft: "2.5rem" }} />
        </div>
        <Select value={user} onChange={(e) => setPicked(e.target.value)} aria-label="User" className="w-full sm:w-48">
          <option value="">All users</option>
          {users.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="w-full sm:w-44">
          <option value="">All statuses</option>
          {STATUSES.map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
        </Select>
        <p role="status" className="text-sm text-slate-600 sm:ml-auto">{rows.length} of {campaigns.length} campaign{campaigns.length === 1 ? "" : "s"}</p>
        <ViewSwitch view={view} onChange={setView} className="ml-auto sm:ml-0" />
      </div>
      {!rows.length ? <Card padded={false}><EmptyState title="No campaigns match" description="Try another search or filter." action={<Button variant="secondary" onClick={() => { setQuery(""); setStatus(""); setPicked(""); }}>Clear filters</Button>} /></Card> : view === "cards" ? (
        <ul aria-label="Campaigns" className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {rows.map((c) => (
            <li key={c.id} className="flex min-w-0 flex-col rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)] transition-colors hover:border-brand-200">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon name="campaigns" size={18} /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[15px] font-semibold"><Link href={`/campaigns/link/${c.id}`} title={c.name} className="text-slate-900 hover:text-brand-700">{c.name}</Link></h2>
                  <p className="mt-0.5 text-xs text-slate-600">{c.code} · {c.submitted ? `Submitted ${c.submitted}` : "Not submitted"}</p>
                </div>
                <CampaignStatusBadge status={c.status} />
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="min-w-0"><dt className="text-xs text-slate-600">User Name</dt><dd className="truncate font-medium text-slate-900" title={c.creator?.name}>{c.creator?.name ?? "No owner"}</dd></div>
                <div className="min-w-0"><dt className="text-xs text-slate-600">Business Name</dt><dd className="truncate font-medium text-slate-900" title={c.business}>{c.business || "Not entered"}</dd></div>
              </dl>
              <div className="my-5 flex min-h-8 flex-col justify-center"><Progress c={{ name: c.name, done: c.links - c.left, total: c.links }} unit="links" /></div>
              <dl className="mb-5 mt-auto grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface-2 py-2.5 text-center">
                {[["Duration", months(c)], ["Late", c.late.toLocaleString("en")], ["Credits", c.credits.toLocaleString("en")]].map(([label, value]) => (
                  <div key={label}><dt className="text-xs text-slate-600">{label}</dt><dd className="text-sm font-semibold tabular-nums text-slate-900">{value}</dd></div>
                ))}
              </dl>
              {actions(c, true)}
            </li>
          ))}
        </ul>
      ) : (
        <Card padded={false}><Table id="all-link-campaigns">
          <thead><tr>
            <SortTh k="id" s={sort} first="desc">Campaign ID</SortTh><SortTh k="user" s={sort}>User Name</SortTh><SortTh k="business" s={sort}>Business Name</SortTh><SortTh k="links" s={sort} first="desc">Total Links</SortTh>
            <SortTh k="duration" s={sort} first="desc">Duration</SortTh><SortTh k="status" s={sort}>Status</SortTh><SortTh k="submitted" s={sort} first="desc">Submission Date</SortTh><Th>Actions</Th>
          </tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/60">
                <Td className="whitespace-nowrap"><Link href={`/campaigns/link/${c.id}`} title={c.name} className="font-medium text-slate-900 hover:text-brand-700">{c.code}</Link></Td>
                <Td>{c.creator?.name ?? <span className="text-slate-500">No owner</span>}</Td>
                <Td>{c.business || <span className="text-slate-500">Not entered</span>}</Td>
                <Td className="tabular-nums">{c.links.toLocaleString("en")}</Td>
                <Td className="whitespace-nowrap">{months(c)}</Td>
                <Td><CampaignStatusBadge status={c.status} /></Td>
                <Td className="whitespace-nowrap">{c.submitted ?? <span className="text-slate-500">Not submitted</span>}</Td>
                <Td>{actions(c)}</Td>
              </tr>
            ))}
          </tbody>
        </Table></Card>
      )}
      <div ref={pop} id={MENU.id} popover="auto" style={menu ? { top: menu.top, left: menu.left, width: MENU.width } : undefined}
        className="fixed inset-auto m-0 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-1.5 text-sm text-slate-700 shadow-[0_18px_40px_-12px_rgb(15_23_42/.35)]">
        {chosen && (
          <>
            <Link href={`/campaigns/link/${chosen.id}`} className={item}>View</Link>
            {MENU_STEPS.map(([k, label]) => <button key={k} type="button" className={cx(item, allowed(chosen, k) && "font-semibold text-slate-900")} onClick={() => choose(chosen, k, label)}>{label}</button>)}
            <Link href={`/campaigns/new?id=${chosen.id}`} className={item}>{chosen.status === "draft" ? "Continue Setup" : unsent(chosen.status) ? "Fix and Resubmit" : "Edit"}</Link>
            <button type="button" className={cx(item, "text-red-600")} onClick={() => { pop.current?.hidePopover(); remove(chosen); }}>Delete</button>
          </>
        )}
      </div>
      {popup}
    </>
  );
}
