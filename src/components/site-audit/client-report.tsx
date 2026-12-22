// The site audit as a client reads it (shared link, PDF): the summary, the grades, the fix plan and the
// evidence. No page table, settings or ignore buttons.
import { severityOf } from "@/lib/site-audit/catalogue";
import { ActionPlan, Glance, Grades, IssueGroup, OverviewHero, PassedChecks, SinceLast, TechnicalView, TopIssues, active, type ReportRun } from "./report";

export function ClientReport({ run, print }: { run: ReportRun; print?: boolean }) {
  const list = active(run.findings);
  const disputed = run.findings.filter((f) => f.count > 0 && !severityOf(f.code));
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
      <section className="break-before-page space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">The evidence, check by check</h2>
        {list.map((f) => <IssueGroup key={f.code} f={f} open={print} />)}
        {disputed.length > 0 && <>
          <h3 className="pt-2 font-semibold text-slate-900">Worth a look, but not a ranking problem on its own</h3>
          {disputed.map((f) => <IssueGroup key={f.code} f={f} open={print} />)}
        </>}
        {!print && <PassedChecks findings={run.findings} truncated={run.truncated} />}
      </section>
    </div>
  );
}
