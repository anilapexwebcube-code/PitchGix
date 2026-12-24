import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireTool } from "@/lib/auth";
import { getCampaign, getHistory, getLinks, getTerms, termsOf, today } from "@/lib/link-building/store";
import { addDays } from "@/lib/link-building/plan";
import { listReports } from "@/lib/link-building/reports";
import { campaignCode, launched } from "@/lib/link-building/status";
import { getSettings } from "@/lib/settings";
import { Badge, Card, LinkButton, Notice, PageHeader, PanelSkeleton, Stat, cx, pct } from "@/components/ui";
import { KINDS, MODULES, MONTH_DAYS, liveLines, mixText, monthTotals, cityOpen, blogLinks, type Target } from "@/lib/link-building/strategy-data";
import { listLinks, readFilters } from "@/lib/link-building/links";
import { dashboardOf } from "../link-dashboard";
import { CampaignStatusBadge } from "../steps";
import { Reports } from "./reports";
import { BusinessDetails, Keywords, ModuleText } from "./submitted";
import { CampaignActions, LinkTable } from "./tracking";
import { LinkCampaignRefresh } from "../link-campaign-refresh";

export const metadata = { title: "Link Building campaign" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> };
const showDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const WAITING = {
  draft: "This campaign is a draft. Continue the setup to finish it and submit it for approval.",
  submitted: "This campaign is waiting for an admin to review it.", review: "An admin is reviewing this campaign.",
  approved: "This campaign is approved. An admin starts it, and then every link gets its date.",
};
const plural = (n: number, one: string) => `${n.toLocaleString("en")} ${one}${n === 1 ? "" : "s"}`;

async function Body({ params, searchParams }: Props) {
  const user = await requireTool("link_building");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const admin = user.role === "admin";
  const [c, links, history, reports, settings, now] = await Promise.all([getCampaign(user, id), getLinks(user, id), getHistory(user, id, admin ? 100 : 30), listReports(user, id), getSettings(), getTerms()]);
  if (!c) notFound();
  const { business: b, strategy: s } = c, day = today(settings.timezone), started = launched(c.status);
  const showTime = (d: Date) => d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: settings.timezone || "UTC" });
  const terms = await termsOf(c, now), open = cityOpen(terms, b.city), months = monthTotals(s, b, terms);
  const posted = links.filter((l) => l.status === "posted").length, late = c.status === "active" ? links.filter((l) => l.status === "planned" && l.dueOn < day).length : 0;
  const next = links.find((l) => l.status === "planned");
  // the month asked for, or the one running now
  const running = c.startDate ? months.findIndex((_, i) => day < addDays(c.startDate!, (i + 1) * MONTH_DAYS)) : 0;
  const asked = Number((await searchParams).month), month = asked >= 1 && asked <= months.length ? asked : running < 0 ? months.length : running + 1;
  const place = [b.city, b.region, b.country].filter(Boolean).join(", ");
  const targets: { id: string; name: string; target: Target; links: number }[] = [
    ...s.months.map((m, i) => ({ id: m.id, name: `Main page, month ${i + 1}`, target: m.target, links: blogLinks([m], "main", open) })),
    ...s.pages.map((p, i) => ({ id: p.id, name: p.name || `Service page ${i + 1}`, target: p.target, links: blogLinks(s.months, p.id, open) })),
  ];
  const details: [string, string][] = [["Campaign ID", campaignCode(c.number)], ["Business", b.name], ["Website", b.website], ["Location", place], ["Submitted", c.submittedAt ? showTime(c.submittedAt) : "Not submitted"], ["Start date", c.startDate ? showDay(c.startDate) : "Set when it starts"], ["Duration", plural(months.length, "month")], ["Credits", `${c.credits.toLocaleString("en")}${started ? " used" : " needed"}`]];
  if (c.creator !== undefined) details.push(["Created by", c.creator ? `${c.creator.name} (${c.creator.email})` : "No owner"]);
  if (admin && s.cityAnswer?.requested) details.push(["City Blog request", s.cityAnswer.city]);
  const home = dashboardOf(user);
  // links added by hand are not part of the plan, so an admin gets everything that was published in one list
  const live = admin ? await listLinks(user, readFilters({ campaign: id, status: "published" })) : null;
  return (
    <>
      {!admin && <LinkCampaignRefresh />}
      <PageHeader back={{ href: home, label: admin ? "All Campaigns" : "Link Building" }} title={c.name}
        description={<span className="inline-flex flex-wrap items-center gap-2"><CampaignStatusBadge status={c.status} /> {campaignCode(c.number)}, {plural(c.links, "link")} over {plural(months.length, "month")}</span>}
        actions={<CampaignActions campaign={{ id, name: c.name, status: c.status, left: links.length - posted, credits: c.credits, owner: admin ? c.creator?.name ?? null : undefined }} admin={admin} home={home} />} />
      {c.status === "rejected" ? <div className="mb-6"><Notice tone="red"><b className="font-semibold">This campaign was rejected.</b> <span className="whitespace-pre-line break-words">{c.rejectReason}</span></Notice></div>
        : !started && !(admin && c.status !== "draft") && <div className="mb-6"><Notice>{WAITING[c.status as keyof typeof WAITING]}</Notice></div>}
      <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Progress" value={pct(posted, c.links)} sub={`${posted} of ${plural(c.links, "link")} posted`} ring={c.links ? posted / c.links : 0} ringColor="green" />
        <Stat label="Late" value={late} sub="Planned before today" tone={late ? "bad" : "default"} />
        <Stat label="Next link" value={next ? showDay(next.dueOn) : "-"} sub="Earliest planned date" />
        <Stat label="Modules" value={s.months.reduce((n, m) => n + liveLines(m, open).length, 0)} sub={KINDS.filter((k) => months.some((m) => m[k])).map((k) => MODULES[k].label).join(", ") || "None yet"} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          {started && (
            <Card title="Planned links" description={admin ? "Mark a link as posted once it is live." : "An admin marks each link as posted once it is live."} padded={false} actions={<LinkButton href={`/link-building/links?campaign=${id}`} size="sm" variant="secondary">Open in My Links</LinkButton>}>
              <nav aria-label="Months" className="flex flex-wrap gap-1 border-b border-line px-5 py-3">
                {months.map((m, i) => {
                  const of = links.filter((l) => l.month === i + 1), on = month === i + 1;
                  return <Link key={m.id} href={`/link-building/${id}?month=${i + 1}`} scroll={false} aria-current={on ? "page" : undefined} className={cx("rounded-[10px] px-3 py-2 text-sm font-medium", on ? "bg-selected text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>Month {i + 1} <span className="text-xs font-normal tabular-nums">{of.filter((l) => l.status === "posted").length}/{of.length}</span></Link>;
                })}
              </nav>
              <LinkTable key={month} id={id} admin={admin} links={links.filter((l) => l.month === month).map((l) => ({ ...l, day: showDay(l.dueOn), late: c.status === "active" && l.status === "planned" && l.dueOn < day }))} />
            </Card>
          )}
          {live && (started || live.total > 0) && (
            <Card title="Published links" description={`${plural(live.total, "link")}, from the plan and added by hand`} padded={false} actions={live.total > 0 && <LinkButton href={`/link-building/links?campaign=${id}&status=published`} size="sm" variant="secondary">Manage in My Links</LinkButton>}>
              {!live.total ? <p className="px-5 py-4 text-sm text-slate-600">No links are published yet.</p> : (
                <ul className="divide-y divide-line">
                  {live.links.slice(0, 10).map((l) => (
                    <li key={l.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                      <div className="min-w-0">{l.url ? <a href={l.url} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-slate-900 hover:text-brand-700 hover:underline">{l.title || l.url}</a> : <span className="font-medium text-slate-700">No address saved</span>}<p className="text-xs text-slate-600">{l.lost && <><Badge dot tone="red">Lost</Badge> </>}{MODULES[l.kind].label}{l.source === "manual" && ", added by hand"}{l.anchorText && `, anchor: ${l.anchorText}`}</p></div>
                      <span className="text-xs tabular-nums text-slate-600">{showDay(l.date)}</span>
                    </li>
                  ))}
                  {live.total > 10 && <li className="px-5 py-3 text-xs text-slate-600">The newest 10 are shown. My Links has them all.</li>}
                </ul>
              )}
            </Card>
          )}
          {(admin ? started || links.length > 0 || reports.length > 0 : reports.length > 0) && <Reports campaign={id} admin={admin} ready={links.length > 0 || !!live?.total} reports={reports.map((r) => ({ id: r.id, name: r.name, links: r.links, created: showTime(r.createdAt), published: r.publishedAt && showTime(r.publishedAt) }))} />}
          {admin && <BusinessDetails id={id} business={b} media={c.media} />}
          <Card title="Timeline" description={`${plural(months.length, "month")} of ${MONTH_DAYS} days each`} padded={false}>
            <ul className="divide-y divide-line">
              {s.months.map((m, i) => (
                <li key={m.id} className="gap-4 px-5 py-4 text-sm sm:flex">
                  <div className="shrink-0 sm:w-48"><p className="font-semibold text-slate-900">Month {i + 1}</p><p className="text-xs text-slate-600">{c.startDate ? `${showDay(addDays(c.startDate, i * MONTH_DAYS))} to ${showDay(addDays(c.startDate, (i + 1) * MONTH_DAYS - 1))}` : m.drip > 1 ? `${m.drip}-day drip window` : "No drip window"}</p></div>
                  <div className="min-w-0 text-slate-800 max-sm:mt-1.5">{admin && m.lines.length ? <ul className="space-y-1">{m.lines.map((l) => <li key={l.id}><ModuleText line={l} pages={s.pages} counted={l.kind !== "city" || open} /></li>)}</ul> : KINDS.filter((k) => months[i][k]).map((k) => `${MODULES[k].label} × ${months[i][k]}`).join(", ") || "No modules"}<span className="block text-xs text-slate-600">{plural(months[i].credits, "credit")}{admin && c.startDate && m.drip > 1 && `, ${m.drip}-day drip window`}</span></div>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Target pages and anchors" description="Percentages are Primary / Generic / Branded / Partial Match." padded={false}>
            <ul className="divide-y divide-line">
              {targets.map((x) => (
                <li key={x.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-4 text-sm">
                  <div className="min-w-0"><p className="font-semibold text-slate-900">{x.name}</p><p className="break-all text-xs text-slate-600">{(x.target.url ?? b.website) || "No target URL"}</p>{!admin && <p className="mt-1 break-words text-xs text-slate-700">{Object.values(x.target.keywords).flat().join(", ") || "No keywords"}</p>}</div>
                  <p className="text-xs tabular-nums text-slate-600">{x.links ? plural(x.links, "blog link") : "Not used"}, {mixText(x.target.mix)}</p>
                  {admin && <div className="w-full"><Keywords target={x.target} links={x.links} /></div>}
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="min-w-0 space-y-6">
          <Card title="Campaign details"><dl className="space-y-3 text-sm">{details.map(([k, v]) => <div key={k} className="flex justify-between gap-5"><dt className="shrink-0 text-slate-600">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-slate-900">{v || <span className="font-normal text-slate-500">Not entered</span>}</dd></div>)}</dl></Card>
          <Card title="Activity history">
            <ol className="max-h-[36rem] space-y-3 overflow-y-auto text-sm">{history.map((h) => <li key={h.id}><p className="break-words text-slate-900">{h.text}</p><p className="text-xs text-slate-600">{h.by ? `${h.by}, ` : ""}{showTime(h.createdAt)}</p></li>)}</ol>
          </Card>
        </div>
      </div>
    </>
  );
}

export default function LinkCampaignPage(props: Props) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body {...props} /></Suspense>;
}
