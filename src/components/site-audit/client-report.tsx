// The site audit as a client reads it (shared link, PDF): the summary, the grades, the fix plan and the
// evidence. No page table, settings or ignore buttons.
import { severityOf } from "@/lib/site-audit/catalogue";
import { AiMentionsView, GaView, GscView, MarketView } from "./visibility";
import { ActionPlan, Glance, Grades, IssueGroup, OverviewHero, PassedChecks, SinceLast, TechnicalView, TopIssues, active, type ReportRun } from "./report";

export function ClientReport({ run, print, domain = "", business = "" }: { run: ReportRun; print?: boolean; domain?: string; business?: string }) {
  const list = active(run.findings);
  const disputed = run.findings.filter((f) => f.count > 0 && !severityOf(f.code));
  // only the parts that hold data: a client report does not list what was not connected
  const { gsc, ga, aiMentions, market } = run.extras;
  const hasGsc = !!gsc && "queries" in gsc, hasGa = !!ga && "totals" in ga, hasAi = !!aiMentions && "questions" in aiMentions, hasMarket = !!market && "provider" in market;
  return (
    <div className="space-y-8">
      <OverviewHero run={run} history={[]} />
      <Glance run={run} />
      {run.delta ? <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2 print:grid-cols-1"><TopIssues findings={run.findings} /><SinceLast run={run} /></div> : <TopIssues findings={run.findings} />}
      {run.summary && <Grades summary={run.summary} />}
      <section className="break-before-page">
        <h2 className="mb-1 text-lg font-semibold text-slate-900">The action plan</h2>
        <p className="mb-4 text-sm text-slate-500">In the order it costs you: what stops pages being found first, then what costs traffic, then tidying. Owners are suggestions.</p>
        <ActionPlan findings={run.findings} open={print} />
      </section>
      <section className="break-before-page">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">Speed, security and AI access</h2>
        <TechnicalView extras={run.extras} findings={run.findings} />
      </section>
      {(hasGsc || hasGa || hasAi || hasMarket) && (
        <section className="break-before-page space-y-6">
          <h2 className="text-lg font-semibold text-slate-900">Search, visits and AI</h2>
          {hasGsc && <div><h3 className="mb-3 font-semibold text-slate-900">Google Search Console, last 28 days</h3><GscView g={gsc} /></div>}
          {hasGa && <div><h3 className="mb-3 font-semibold text-slate-900">Google Analytics, last 28 days</h3><GaView g={ga} /></div>}
          {hasAi && <div className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 print:break-inside-avoid"><h3 className="mb-3 font-semibold text-slate-900">Does ChatGPT name the business?</h3><AiMentionsView a={aiMentions} business={business || domain} /></div>}
          {hasMarket && <div><h3 className="mb-3 font-semibold text-slate-900">Rankings and backlinks</h3><MarketView m={market} domain={domain} /></div>}
        </section>
      )}
      <section className="break-before-page space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">The evidence, check by check</h2>
        {list.map((f) => <IssueGroup key={f.code} f={f} open={print} />)}
        {disputed.length > 0 && <>
          <h3 className="pt-2 font-semibold text-slate-900">Worth a look, but not a ranking problem on its own</h3>
          {disputed.map((f) => <IssueGroup key={f.code} f={f} open={print} />)}
        </>}
        {!print && <PassedChecks findings={run.findings} truncated={run.truncated} hasGsc={hasGsc} />}
      </section>
    </div>
  );
}
