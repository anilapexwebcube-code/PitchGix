import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isUuid } from "@/lib/scope";
import { env } from "@/lib/env";
import { loadProject, runHistory, runPages } from "@/lib/site-audit/run";
import { RUNNING } from "@/lib/site-audit/types";
import { issue, severityOf, TIER } from "@/lib/site-audit/catalogue";
import { Badge, Card, EmptyState, PageHeader, PanelSkeleton, buttonClass, cx } from "@/components/ui";
import { BrandGradient } from "@/components/premium";
import { InlineAction } from "@/components/forms";
import { Icon, InlineIcon } from "@/components/icons";
import { ago } from "@/components/site-audit/parts";
import { ActionPlan, ContentView, Glance, Grades, IssueGroup, LinksView, OverviewHero, PassedChecks, SeverityCards, SinceLast, TechnicalView, TopIssues, active, pageRows } from "@/components/site-audit/report";
import { PagesTable } from "@/components/site-audit/pages-table";
import { checkAiMentionsAction, crawlAgain, shareReport, stopCrawl, stopIgnoring } from "../actions";
import { SiteRunner } from "./runner";
import { CopyLink, IgnoreButton, SettingsForm } from "./controls";
import { DataSources } from "./data-sources";
import { VisibilityView } from "@/components/site-audit/visibility";
import { OwnerNote } from "@/components/owner";

export const metadata = { title: "Site audit report" };
export const maxDuration = 60;

const TABS = [
  { key: "overview", label: "Overview" }, { key: "plan", label: "Action plan" }, { key: "issues", label: "Issues" }, { key: "pages", label: "Pages" },
  { key: "links", label: "Links" }, { key: "content", label: "Content" }, { key: "technical", label: "Speed, security & AI" }, { key: "search", label: "Search & AI" }, { key: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["key"];

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_site_audit");
  const { id } = await params, sp = await searchParams;
  if (!isUuid(id)) notFound();
  const project = await loadProject(id, u);
  if (!project) notFound();
  if (project.settings.setupStep) redirect(`/gmb/site-audit/new?project=${project.id}`);
  const wanted = String(sp.run ?? "");
  const [run] = await db.select().from(t.siteRuns)
    .where(and(eq(t.siteRuns.projectId, project.id), isUuid(wanted) ? eq(t.siteRuns.id, wanted) : undefined)).orderBy(desc(t.siteRuns.createdAt)).limit(1);
  const tab = (TABS.find((x) => x.key === sp.tab)?.key ?? "overview") as Tab;
  const href = (to: string, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ ...(isUuid(wanted) ? { run: wanted } : {}), ...(to !== "overview" ? { tab: to } : {}), ...extra });
    return `/gmb/site-audit/${project.id}${q.size ? `?${q}` : ""}`;
  };

  const header = (
    <PageHeader back={{ href: "/gmb/site-audit", label: "Site audit" }} by={<OwnerNote viewer={u} by={[["Added by", project.createdBy], ...(run ? [["Crawled by", run.createdBy] as [string, string | null]] : [])]} />} eyebrow={project.settings.businessName || "Site audit"}
      title={<BrandGradient>{project.domain}</BrandGradient>}
      description={!run ? "Not crawled yet." : RUNNING.includes(run.status) ? `Crawl started ${ago(run.createdAt)}` : <>{run.status === "done" ? (run.truncated ? "Partial crawl" : "Crawl completed") : "Crawl stopped"} · {run.pagesCrawled} pages · {ago(run.finishedAt ?? run.createdAt)}</>}
      actions={run?.status === "done" ? (
        <span className="flex flex-wrap gap-2">
          <a href={`/api/gmb/site-pdf?run=${run.id}`} className={buttonClass("secondary")}><Icon name="download" size={15} /> PDF</a>
          <a href={`/api/gmb/site-docx?run=${run.id}`} className={buttonClass("secondary")}><Icon name="download" size={15} /> Word</a>
          <InlineAction action={crawlAgain} fields={{ id: project.id }} label={<><Icon name="refresh" size={14} /> Crawl again</>} variant="primary" pendingText="Starting…" />
        </span>
      ) : undefined} />
  );

  if (!run) return <>{header}<Card><EmptyState title="Not crawled yet" description="Start a crawl to see the findings." action={<InlineAction action={crawlAgain} fields={{ id: project.id }} label="Start the crawl" variant="primary" />} /></Card></>;

  if (RUNNING.includes(run.status)) return (
    <>
      {header}
      <SiteRunner runId={run.id} domain={project.domain} start={{ status: run.status, phase: run.phase, pagesCrawled: run.pagesCrawled, pagesQueued: run.pagesQueued, error: run.error }} />
      <div className="mt-4"><InlineAction action={stopCrawl} fields={{ run: run.id }} label="Stop this crawl" confirm={{ title: "Stop this crawl?", message: "What was read so far is kept, but no report is made. You can crawl again any time.", tone: "danger", confirmLabel: "Stop" }} /></div>
    </>
  );

  if (run.status === "failed") return (
    <>
      {header}
      <Card><EmptyState title="The crawl stopped" description={`${run.error || "Something went wrong on our side."} Nothing on the site was changed.`}
        action={<InlineAction action={crawlAgain} fields={{ id: project.id }} label="Try again" variant="primary" />} /></Card>
    </>
  );

  const history = await runHistory(project.id);
  const needsPages = tab === "pages" || tab === "links" || tab === "content";
  const pages = needsPages ? await runPages(run.id) : [];
  const ignores = tab === "issues" ? await db.select().from(t.siteIgnores).where(eq(t.siteIgnores.projectId, project.id)).orderBy(desc(t.siteIgnores.createdAt)) : [];
  const appUrl = env.appUrl;
  const r = { ...run, summary: run.summary };

  return (
    <>
      {header}
      <nav aria-label="Report sections" className="sticky top-0 z-10 -mx-1 mb-6 flex gap-1 overflow-x-auto rounded-2xl border border-[var(--pgx-card-border)] bg-surface/90 p-1 shadow-[var(--pgx-card-shadow)] backdrop-blur">
        {TABS.map((x) => (
          <Link key={x.key} href={href(x.key)} aria-current={tab === x.key ? "page" : undefined}
            className={cx("shrink-0 rounded-xl px-3.5 py-2 text-sm font-medium transition", tab === x.key ? "bg-brand-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>{x.label}</Link>
        ))}
      </nav>
      {history.length > 1 && (
        <p className="-mt-3 mb-5 flex flex-wrap items-center gap-2 text-xs text-slate-500">Crawls:
          {[...history].reverse().slice(0, 8).map((h) => <Link key={h.id} href={`/gmb/site-audit/${project.id}?run=${h.id}${tab !== "overview" ? `&tab=${tab}` : ""}`} className={cx("rounded-full border px-2 py-0.5", h.id === run.id ? "border-brand-500 bg-brand-50 font-semibold text-brand-800" : "border-[var(--pgx-card-border)] hover:border-brand-300")}>{h.at?.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {h.score ?? "–"}</Link>)}
        </p>
      )}

      {tab === "overview" && (
        <div className="space-y-6">
          <OverviewHero run={r} history={history} actions={<>
            <Link href={href("plan")} className={buttonClass("primary")}>Open the action plan</Link>
            <Link href={href("issues")} className={buttonClass("secondary")}>Every issue, page by page</Link>
          </>} />
          <Glance run={r} link={(x) => href(x)} />
          {run.delta ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <TopIssues findings={run.findings} link={href("issues")} />
              <SinceLast run={r} />
            </div>
          ) : <TopIssues findings={run.findings} link={href("issues")} />}
          {run.summary && <Grades summary={run.summary} />}
          <section>
            <div className="mb-3 flex items-end justify-between"><h2 className="text-lg font-semibold text-slate-900">Start with these</h2><Link href={href("plan")} className="text-sm font-medium text-brand-700 hover:underline">View the full plan <InlineIcon name="arrowRight" /></Link></div>
            <ActionPlan findings={run.findings} compact open={false} />
          </section>
          <ShareCard runId={run.id} token={run.shareToken} appUrl={appUrl} />
        </div>
      )}

      {tab === "plan" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-brand-700">From findings to fixes</p><h2 className="text-lg font-semibold text-slate-900">Your action plan</h2>
              <p className="text-sm text-slate-500">In the order it costs you: what stops pages being found first, then what costs traffic, then tidying. Owners are suggestions.</p></div>
            <a href={`/api/gmb/site-csv?run=${run.id}&kind=plan`} className={buttonClass("secondary")}><Icon name="download" size={15} /> Export plan</a>
          </div>
          <ActionPlan findings={run.findings} open={false} />
        </div>
      )}

      {tab === "issues" && <Issues run={r} sev={String(sp.sev ?? "")} onlyNew={sp.new === "1"} ignores={ignores} href={href} />}

      {tab === "pages" && <PagesTable rows={pageRows(pages, run.findings)} csvHref={`/api/gmb/site-csv?run=${run.id}&kind=pages`} />}
      {tab === "links" && <LinksView pages={pages} extras={run.extras} />}
      {tab === "content" && <ContentView pages={pages} />}
      {tab === "technical" && <TechnicalView extras={run.extras} findings={run.findings} />}
      {tab === "search" && (
        <VisibilityView extras={run.extras} domain={project.domain} business={project.settings.businessName}
          actions={{
            google: <Link href={href("settings")} className={buttonClass("secondary")}>Connect in Settings</Link>,
            ai: run.status === "done" ? <InlineAction action={checkAiMentionsAction} fields={{ run: run.id }} label={<><Icon name="refresh" size={14} /> {run.extras.aiMentions ? "Ask again" : "Check now"}</>} variant={run.extras.aiMentions ? "secondary" : "primary"} pendingText="Asking ChatGPT…" /> : undefined,
            market: <Link href={href("settings")} className={buttonClass("secondary")}>Searches to check</Link>,
          }} />
      )}
      {tab === "settings" && (
        <div className="space-y-4">
          <Card title="Audit settings" description="Changes apply from the next crawl.">
            <SettingsForm id={project.id} settings={project.settings} domain={project.domain} />
          </Card>
          <DataSources id={project.id} domain={project.domain} settings={project.settings} viewer={u}
            notice={sp.google === "linked" ? { ok: true, text: "Google connected. Pick the properties below and save." } : sp.google_error ? { ok: false, text: String(sp.google_error).slice(0, 300) } : undefined} />
        </div>
      )}
    </>
  );
}

function ShareCard({ runId, token, appUrl }: { runId: string; token: string | null; appUrl: string }) {
  const url = token ? `${appUrl}/r/site/${token}` : "";
  return (
    <section className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Icon name="share" size={16} /> Client report link</h2>
          <p className="mt-1 text-sm text-slate-500">A read-only report with your company name: the summary, the fix plan and the evidence, without your page table or settings. Search engines do not index it. It works until you turn it off.</p>
        </div>
        {token ? <InlineAction action={shareReport} fields={{ run: runId, off: "1" }} label="Turn the link off" confirm={{ title: "Turn the client link off?", message: "Anyone who has it will no longer be able to open the report.", tone: "danger", confirmLabel: "Turn off" }} />
          : <InlineAction action={shareReport} fields={{ run: runId }} label="Create the client link" variant="primary" />}
      </div>
      {token && <div className="mt-4"><CopyLink url={url} /></div>}
    </section>
  );
}

function Issues({ run, sev, onlyNew, ignores, href }: {
  run: Parameters<typeof OverviewHero>[0]["run"] & { id: string }; sev: string; onlyNew: boolean;
  ignores: (typeof t.siteIgnores.$inferSelect)[]; href: (to: string, extra?: Record<string, string>) => string;
}) {
  const isNew = new Set(run.delta?.newKeys ?? []);
  let list = active(run.findings);
  if (sev) list = list.filter((f) => severityOf(f.code) === sev);
  if (onlyNew) list = list.filter((f) => f.urls.some((u) => isNew.has(`${f.code}|${u.hash}`)));
  const disputed = run.findings.filter((f) => f.count > 0 && !severityOf(f.code));
  const fixed = run.delta?.fixedByCode ?? {};
  const newCount = run.delta ? Object.values(run.delta.newByCode).reduce((a, b) => a + b, 0) : 0;
  return (
    <div className="space-y-5">
      <SeverityCards findings={run.findings} current={sev} link={(s) => href("issues", s ? { sev: s } : {})} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {newCount > 0 && <Link href={href("issues", { ...(sev ? { sev } : {}), ...(onlyNew ? {} : { new: "1" }) })} aria-current={onlyNew ? "true" : undefined} className={cx("rounded-full border px-3 py-1 font-medium", onlyNew ? "border-brand-500 bg-brand-600 text-white" : "border-[var(--pgx-card-border)] text-slate-700 hover:border-brand-300")}>{newCount} new since last crawl</Link>}
        {(sev || onlyNew) && <Link href={href("issues")} className="font-medium text-brand-700 hover:underline">Show all</Link>}
        <span className="text-slate-500">{list.length} of {active(run.findings).length} findings</span>
        <a href={`/api/gmb/site-csv?run=${run.id}&kind=issues`} className={cx(buttonClass("secondary", "sm"), "ml-auto")}><Icon name="download" size={14} /> Export CSV</a>
      </div>
      {Object.keys(fixed).length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-sm"><span className="font-semibold text-emerald-700">Fixed since the last crawl:</span>
          {Object.entries(fixed).map(([c, n]) => <span key={c} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800 ring-1 ring-emerald-200">{issue(c).title} ×{n}</span>)}</p>
      )}
      {list.length ? list.map((f, i) => (
        <IssueGroup key={f.code} f={f} isNew={isNew} open={i < 3} actions={(u) => u
          ? <IgnoreButton run={run.id} code={f.code} hash={u.hash} url={u.url} />
          : <IgnoreButton run={run.id} code={f.code} sitewide />} />
      )) : <Card><EmptyState title="Nothing matches this filter" description="The passed checks below say what was looked at." /></Card>}
      {disputed.length > 0 && (
        <section className="space-y-3">
          <div><h2 className="text-lg font-semibold text-slate-900">{TIER.disputed.label} <span className="text-slate-400">{disputed.length}</span></h2><p className="text-sm text-slate-500">{TIER.disputed.blurb}</p></div>
          {disputed.map((f) => <IssueGroup key={f.code} f={f} />)}
        </section>
      )}
      <PassedChecks findings={run.findings} truncated={run.truncated} hasGsc={!!run.extras.gsc && "queries" in run.extras.gsc} />
      {ignores.length > 0 && (
        <details className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
          <summary className="cursor-pointer list-none px-5 py-4"><span className="font-semibold text-slate-900">{ignores.length} ignored</span><span className="block text-xs text-slate-500">Findings someone chose to hide, with their reason. The checks still run; these stay out of the lists and exports.</span></summary>
          <ul className="divide-y divide-[var(--pgx-card-border)] border-t border-[var(--pgx-card-border)]">
            {ignores.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1"><span className="font-medium text-slate-900">{issue(g.code).title}</span> · <span className="text-slate-500">{g.urlHash ? g.url : "whole site"}</span>
                  <span className="block text-xs text-slate-500">{g.note ? `Reason: ${g.note}` : "No reason given"} · {g.createdAt.toLocaleDateString("en-IN")}</span></span>
                <InlineAction action={stopIgnoring} fields={{ id: g.id }} label="Stop ignoring" />
              </li>
            ))}
          </ul>
        </details>
      )}
      <Badge tone="gray">Severity follows the evidence: critical stops a page being found, high costs traffic, medium changes how results look, low is tidying.</Badge>
    </div>
  );
}

export default function Page({ params, searchParams }: PageProps<"/gmb/site-audit/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={8} />}><Body params={params} searchParams={searchParams} /></Suspense>;
}
