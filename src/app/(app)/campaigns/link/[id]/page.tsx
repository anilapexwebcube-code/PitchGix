import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireTool } from "@/lib/auth";
import { getCampaign, getHistory, getLinks, getTerms, termsOf, today } from "@/lib/link-building/store";
import { addDays } from "@/lib/link-building/plan";
import { getSettings } from "@/lib/settings";
import { Card, LinkButton, Notice, PageHeader, PanelSkeleton, Stat, StatusBadge, cx, pct } from "@/components/ui";
import { KINDS, MODULES, MONTH_DAYS, liveLines, mixText, monthTotals, cityOpen, blogLinks, type Target } from "../../new/strategy-data";
import { CampaignActions, LinkTable } from "./tracking";

export const metadata = { title: "Link Building campaign" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> };
const showDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const plural = (n: number, one: string) => `${n.toLocaleString("en")} ${one}${n === 1 ? "" : "s"}`;

async function Body({ params, searchParams }: Props) {
  const user = await requireTool("outreach");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [c, links, history, settings, now] = await Promise.all([getCampaign(user, id), getLinks(id), getHistory(id, 30), getSettings(), getTerms()]);
  if (!c) notFound();
  const { business: b, strategy: s } = c, day = today(settings.timezone), draft = c.status === "draft";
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
  const details: [string, string][] = [["Business", b.name], ["Website", b.website], ["Location", place], ["Start date", c.startDate ? showDay(c.startDate) : "Set at launch"], ["Duration", plural(months.length, "month")], ["Credits", `${c.credits.toLocaleString("en")}${draft ? " needed" : " used"}`]];
  return (
    <>
      <PageHeader back={{ href: "/campaigns", label: "Link Building" }} title={c.name}
        description={<span className="inline-flex flex-wrap items-center gap-2"><StatusBadge status={c.status} /> {plural(c.links, "link")} over {plural(months.length, "month")}</span>}
        actions={<CampaignActions id={id} name={c.name} status={c.status} />} />
      {draft && <div className="mb-6"><Notice>This campaign is a draft. Continue the setup to finish and launch it. Every link gets its date at launch.</Notice></div>}
      <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Progress" value={pct(posted, c.links)} sub={`${posted} of ${plural(c.links, "link")} posted`} ring={c.links ? posted / c.links : 0} ringColor="green" />
        <Stat label="Late" value={late} sub="Planned before today" tone={late ? "bad" : "default"} />
        <Stat label="Next link" value={next ? showDay(next.dueOn) : "-"} sub="Earliest planned date" />
        <Stat label="Modules" value={s.months.reduce((n, m) => n + liveLines(m, open).length, 0)} sub={KINDS.filter((k) => months.some((m) => m[k])).map((k) => MODULES[k].label).join(", ") || "None yet"} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          {!draft && (
            <Card title="Planned links" description="Mark a link as posted once it is live." padded={false} actions={<LinkButton href={`/campaigns/links?campaign=${id}`} size="sm" variant="secondary">Open in My Links</LinkButton>}>
              <nav aria-label="Months" className="flex flex-wrap gap-1 border-b border-line px-5 py-3">
                {months.map((m, i) => {
                  const of = links.filter((l) => l.month === i + 1), on = month === i + 1;
                  return <Link key={m.id} href={`/campaigns/link/${id}?month=${i + 1}`} scroll={false} aria-current={on ? "page" : undefined} className={cx("rounded-[10px] px-3 py-2 text-sm font-medium", on ? "bg-selected text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>Month {i + 1} <span className="text-xs font-normal tabular-nums">{of.filter((l) => l.status === "posted").length}/{of.length}</span></Link>;
                })}
              </nav>
              <LinkTable key={month} id={id} links={links.filter((l) => l.month === month).map((l) => ({ ...l, day: showDay(l.dueOn), late: c.status === "active" && l.status === "planned" && l.dueOn < day }))} />
            </Card>
          )}
          <Card title="Timeline" description={`${plural(months.length, "month")} of ${MONTH_DAYS} days each`} padded={false}>
            <ul className="divide-y divide-line">
              {s.months.map((m, i) => (
                <li key={m.id} className="gap-4 px-5 py-4 text-sm sm:flex">
                  <div className="shrink-0 sm:w-48"><p className="font-semibold text-slate-900">Month {i + 1}</p><p className="text-xs text-slate-600">{c.startDate ? `${showDay(addDays(c.startDate, i * MONTH_DAYS))} to ${showDay(addDays(c.startDate, (i + 1) * MONTH_DAYS - 1))}` : m.drip > 1 ? `${m.drip}-day drip window` : "No drip window"}</p></div>
                  <p className="min-w-0 text-slate-800 max-sm:mt-1.5">{KINDS.filter((k) => months[i][k]).map((k) => `${MODULES[k].label} × ${months[i][k]}`).join(", ") || "No modules"}<span className="block text-xs text-slate-600">{plural(months[i].credits, "credit")}</span></p>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Target pages and anchors" description="Percentages are Primary / Generic / Branded / Partial Match." padded={false}>
            <ul className="divide-y divide-line">
              {targets.map((x) => (
                <li key={x.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-4 text-sm">
                  <div className="min-w-0"><p className="font-semibold text-slate-900">{x.name}</p><p className="break-all text-xs text-slate-600">{(x.target.url ?? b.website) || "No target URL"}</p><p className="mt-1 break-words text-xs text-slate-700">{Object.values(x.target.keywords).flat().join(", ") || "No keywords"}</p></div>
                  <p className="text-xs tabular-nums text-slate-600">{x.links ? plural(x.links, "blog link") : "Not used"}, {mixText(x.target.mix)}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="min-w-0 space-y-6">
          <Card title="Campaign details"><dl className="space-y-3 text-sm">{details.map(([k, v]) => <div key={k} className="flex justify-between gap-5"><dt className="shrink-0 text-slate-600">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-slate-900">{v || <span className="font-normal text-slate-500">Not entered</span>}</dd></div>)}</dl></Card>
          <Card title="Activity history">
            <ol className="space-y-3 text-sm">{history.map((h) => <li key={h.id}><p className="break-words text-slate-900">{h.text}</p><p className="text-xs text-slate-600">{h.by ? `${h.by}, ` : ""}{h.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: settings.timezone || "UTC" })}</p></li>)}</ol>
          </Card>
        </div>
      </div>
    </>
  );
}

export default function LinkCampaignPage(props: Props) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body {...props} /></Suspense>;
}
