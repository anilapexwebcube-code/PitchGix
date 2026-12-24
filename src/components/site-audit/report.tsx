// The site audit report, section by section. Server-rendered and hook-free, so the app, the client link and the PDF copy share it.
import type { ReactNode } from "react";
import { CATEGORIES, CATEGORY, CLOSING_STEP, PRIORITY_LABEL, SEVERITIES, SEVERITY, TIER, issue, priorityOf, severityOf, type Priority } from "@/lib/site-audit/catalogue";
import { isRead, linkGraph, passedChecks, type CheckPage } from "@/lib/site-audit/checks";
import type { Finding, RunDelta, RunExtras, RunSummary } from "@/lib/site-audit/types";
import { cx } from "@/components/ui";
import { CountUp } from "@/components/premium";
import { active, pageRows, tasksOf, type PageRow, type Task } from "@/lib/site-audit/rows";
import { HealthRing, SEV_DOT, SevBadge, detailText, gradeBand, pathOf } from "./parts";
import { InlineIcon } from "@/components/icons";

export type ReportRun = {
  id: string; score: number | null; findings: Finding[]; summary: RunSummary | null; extras: RunExtras; delta: RunDelta | null;
  pagesCrawled: number; truncated: boolean; finishedAt: Date | null; createdAt: Date;
};

const card = "rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] print:break-inside-avoid";
const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

// "opens in a new tab" mark, drawn so it shows in the PDF too (the print fonts have no such arrow)
const Ext = () => <svg aria-hidden="true" viewBox="0 0 12 12" className="ml-0.5 inline-block h-[0.8em] w-[0.8em] align-[-0.05em]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 2.5h5v5M9.5 2.5 3 9" /></svg>;

function H2({ eyebrow, title, sub, right }: { eyebrow?: string; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{eyebrow}</p>}
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        {sub && <p className="mt-0.5 max-w-3xl text-sm text-slate-500">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

// ---------------- Overview ----------------

export function OverviewHero({ run, history, actions }: { run: ReportRun; history: { score: number | null }[]; actions?: ReactNode }) {
  const s = run.summary, list = active(run.findings);
  const p1 = list.filter((f) => priorityOf(f.code) === "P1").length;
  const prev = run.delta?.prevScore;
  const moved = run.score !== null && prev !== null && prev !== undefined ? run.score - prev : null;
  const blocked = run.findings.some((f) => f.code === "HOMEPAGE_BLOCKED" && f.count);
  const pts = history.filter((h) => h.score !== null).map((h) => h.score!) ;
  return (
    <section className={cx(card, "relative overflow-hidden p-6 sm:p-8", blocked && "border-red-300")}>
      <div className="pointer-events-none absolute -right-20 -top-28 size-80 rounded-full bg-brand-400/10 blur-3xl" aria-hidden />
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">The short version</p>
          <h2 className="mt-1 text-2xl font-semibold leading-snug text-slate-900 sm:text-[1.625rem]">{s?.headline}</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            {blocked ? "The site turned our crawler away at the home page. Fix that first; the rest of this report covers only what we could read."
              : list.length ? `${plural(list.length, "kind")} of problem across ${plural(run.pagesCrawled, "page")} read. ${p1 ? `${p1} stop pages being found at all: start there.` : "Nothing stops pages being found; the fix plan is in the order it costs you."}`
              : "Every check that ran came back clean on the pages we read. The passed checks below say what was looked at."}
          </p>
          {actions && <div className="mt-5 flex flex-wrap gap-2">{actions}</div>}
        </div>
        <div className="flex items-center gap-5 justify-self-start lg:justify-self-end">
          <HealthRing score={run.score} size={150} stroke={4} label={`Health ${run.score ?? "not assessed"} out of 100`} />
          <div>
            <p className="text-sm font-semibold text-slate-900">Health</p>
            <p className="max-w-44 text-xs text-slate-500">{run.truncated ? "Partial crawl: " : ""}Share of the pages we read with no confirmed problem on them.</p>
            {moved !== null && <p className={cx("mt-2 text-sm font-semibold", moved >= 0 ? "text-emerald-700" : "text-red-700")}>{moved >= 0 ? "+" : ""}{moved} since last crawl</p>}
            {pts.length > 1 && <Spark values={pts} />}
          </div>
        </div>
      </div>
    </section>
  );
}

function Spark({ values }: { values: number[] }) {
  const w = 120, h = 30, n = values.length;
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (n - 1)) * w).toFixed(1)},${(h - (v / 100) * h).toFixed(1)}`).join(" ");
  return <svg width={w} height={h} className="mt-2" aria-label="Health over time" role="img"><path d={d} fill="none" stroke="var(--color-brand-500, #3b82f6)" strokeWidth="2" strokeLinecap="round" /></svg>;
}

export function Glance({ run, link }: { run: ReportRun; link?: (tab: string) => string }) {
  const s = run.summary;
  if (!s) return null;
  const list = active(run.findings);
  const issues = list.reduce((a, f) => a + f.count, 0);
  const tiles: { label: string; value: number | string; sub: string; tab?: string; warn?: boolean }[] = [
    { label: "Pages read", value: run.pagesCrawled, sub: run.truncated ? "cut short at the limit" : `${s.pages200} loaded fine`, tab: "pages" },
    { label: "Issues found", value: issues, sub: plural(list.length, "kind") + " of problem", tab: "issues" },
    { label: "Errors", value: s.errorsPages, sub: "pages with critical or high", tab: "issues", warn: s.errorsPages > 0 },
    { label: "Warnings", value: s.warningPages, sub: "pages with medium or low only", tab: "issues" },
    { label: "Broken pages", value: s.broken, sub: "error or no answer", tab: "pages", warn: s.broken > 0 },
    { label: "Orphan pages", value: s.orphans, sub: "nothing links to them", tab: "links", warn: s.orphans > 0 },
    { label: "Indexable", value: s.indexable, sub: s.pages200 - s.indexable ? `${s.pages200 - s.indexable} cannot be indexed` : "all can appear in Google", tab: "pages" },
    { label: "H1 problems", value: s.h1Problems, sub: "no H1, or more than one", tab: "issues" },
    { label: "Average words", value: s.avgWords, sub: "per page read", tab: "content" },
    { label: "Average response", value: `${s.avgResponse} ms`, sub: "time to answer", tab: "technical", warn: s.avgResponse > 1000 },
  ];
  return (
    <section>
      <H2 title="The crawl at a glance" />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 print:grid-cols-5">
        {tiles.map((x) => {
          const body = (
            <>
              <p className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">{x.label}</p>
              <p className={cx("mt-1 font-mono text-2xl font-semibold tabular-nums", x.warn ? "text-red-600" : "text-slate-900")}>{typeof x.value === "number" ? <CountUp to={x.value} duration={1} /> : x.value}</p>
              <p className="mt-0.5 text-xs text-slate-500">{x.sub}</p>
            </>
          );
          return (
            <li key={x.label}>
              {link && x.tab ? <a href={link(x.tab)} className={cx(card, "block h-full p-4 transition hover:border-brand-300")}>{body}</a> : <div className={cx(card, "h-full p-4")}>{body}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Grades({ summary }: { summary: RunSummary }) {
  const grades = [...summary.grades, { key: "visibility" as const, score: null, checks: 0, pages: 0, note: "Needs Search Console, which is not connected." }];
  return (
    <section>
      <H2 title="The site, graded area by area" sub="Each grade starts at 100 and loses points for every problem in that area, weighted by how bad it is and how much of the site it touches." />
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {grades.map((g) => {
          const b = gradeBand(g.score);
          return (
            <li key={g.key} className={cx(card, "flex items-start gap-4 p-4")}>
              <HealthRing score={g.score} size={56} color={b.color} label={`${CATEGORY[g.key].label}: ${g.score ?? "not measured"}`} />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{CATEGORY[g.key].label}</p>
                <p className="text-xs text-slate-500">{CATEGORY[g.key].hint}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className={cx("pgx-label rounded-full px-2 py-0.5 font-semibold", b.chip)}>{b.label}</span>
                  {g.checks > 0 && <span className="text-slate-500">{plural(g.checks, "check")} · {plural(g.pages, "page")}</span>}
                </p>
                {g.note && <p className="mt-1 text-xs text-slate-500">{g.note}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function TopIssues({ findings, link }: { findings: Finding[]; link?: string }) {
  const list = active(findings).slice(0, 6);
  if (!list.length) return null;
  return (
    <section className={cx(card, "p-5")}>
      <H2 title="Top issues" right={link && <a href={link} className="text-sm font-medium text-brand-700 hover:underline">Every issue, page by page <InlineIcon name="arrowRight" /></a>} />
      <ul className="divide-y divide-[var(--pgx-card-border)]">
        {list.map((f) => (
          <li key={f.code} className="flex items-center gap-3 py-2.5">
            <SevBadge sev={severityOf(f.code)} />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{issue(f.code).title}</span>
            <span className="shrink-0 font-mono text-sm tabular-nums text-slate-600">{issue(f.code).sitewide ? "site-wide" : plural(f.count, "page")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SinceLast({ run }: { run: ReportRun }) {
  const d = run.delta;
  return (
    <section className={cx(card, "p-5")}>
      <H2 title="Since your last crawl" sub={d ? `Compared with the crawl of ${new Date(d.prevFinishedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}. Counted only on pages read both times.` : undefined} />
      {!d ? <p className="text-sm text-slate-500">This is the first finished crawl of this site, so there is nothing to compare yet. Crawl again after fixes to see what moved.</p> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {([["No longer reported", d.fixedByCode, "text-emerald-700", "Nothing dropped off."], ["Newly reported", d.newByCode, "text-red-700", "Nothing new appeared."]] as const).map(([label, m, tone, none]) => (
            <div key={label}>
              <p className={cx("text-xs font-semibold uppercase tracking-wide", tone)}>{label}</p>
              {Object.keys(m).length ? (
                <ul className="mt-2 space-y-1 text-sm">{Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, n]) => <li key={c} className="flex justify-between gap-3"><span className="truncate text-slate-700">{issue(c).title}</span><span className="font-mono tabular-nums text-slate-500">×{n}</span></li>)}</ul>
              ) : <p className="mt-2 text-sm text-slate-500">{none}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------- Action plan ----------------


export function ActionPlan({ findings, compact, open = true, extra }: { findings: Finding[]; compact?: boolean; open?: boolean; extra?: (t: Task) => ReactNode }) {
  const tasks = tasksOf(findings);
  const shown = compact ? tasks.slice(0, 3) : tasks;
  if (!tasks.length) return <p className={cx(card, "p-5 text-sm text-slate-500")}>No problems to fix on the pages we read.</p>;
  const by = (p: Priority) => tasks.filter((t) => t.priority === p).length;
  return (
    <div className="space-y-3">
      {!compact && (
        <ul className="grid gap-3 sm:grid-cols-3">
          {(["P1", "P2", "P3"] as const).map((p) => (
            <li key={p} className={cx(card, "p-4")}>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{p} · {PRIORITY_LABEL[p]}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">{by(p)}</p>
            </li>
          ))}
        </ul>
      )}
      {shown.map((t) => {
        const d = issue(t.code), f = t.finding;
        return (
          <details key={t.code} open={open} className={cx(card, "group overflow-hidden")} id={`task-${t.code}`}>
            <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4">
              <span className={cx("grid size-9 shrink-0 place-items-center rounded-xl font-mono text-xs font-bold", t.priority === "P1" ? "bg-red-600 text-white" : t.priority === "P2" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600")}>{t.priority}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">{d.title}</span>
                <span className="block text-xs text-slate-500">{d.sitewide ? "Whole site" : plural(f.count, "page")} · Suggested owner: {d.owner}</span>
              </span>
              <SevBadge sev={severityOf(t.code)} />
              <span className="text-slate-400 transition group-open:rotate-45" aria-hidden>+</span>
            </summary>
            <div className="grid gap-5 border-t border-[var(--pgx-card-border)] px-5 py-4 lg:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Why it matters</p>
                <p className="mt-1 text-sm text-slate-700">{d.plain}</p>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">How to fix it</p>
                <ol className="mt-2 space-y-2">
                  {[...d.steps, CLOSING_STEP].map((s, i) => (
                    <li key={i} className="flex gap-3 text-sm text-slate-700"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[0.6875rem] font-bold text-brand-700 ring-1 ring-brand-200">{i + 1}</span>{s}</li>
                  ))}
                </ol>
                {d.url && <p className="mt-3 text-xs text-slate-500">Source: <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{d.source}<Ext /></a></p>}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Pages to fix {f.urls.length < f.count ? `(${f.urls.length} of ${f.count} listed)` : ""}</p>
                <ul className="mt-2 space-y-1.5">
                  {f.urls.slice(0, 10).map((u) => (
                    <li key={u.hash} className="min-w-0 text-sm">
                      <a href={u.url} target="_blank" rel="noopener noreferrer" className="block truncate font-medium text-slate-800 hover:text-brand-700">{d.sitewide ? "Whole site" : pathOf(u.url)}</a>
                      {detailText(t.code, u.detail) && <span className="block truncate text-xs text-slate-500">{detailText(t.code, u.detail)}</span>}
                    </li>
                  ))}
                </ul>
                {f.urls.length > 10 && <p className="mt-2 text-xs text-slate-500">First 10 shown. The Issues tab and the CSV export list the rest.</p>}
                {extra?.(t)}
              </div>
            </div>
          </details>
        );
      })}
    </div>
  );
}

// ---------------- Issues ----------------

export function SeverityCards({ findings, current, link }: { findings: Finding[]; current?: string; link?: (sev: string) => string }) {
  const list = active(findings);
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {SEVERITIES.map((s) => {
        const mine = list.filter((f) => severityOf(f.code) === s);
        const pages = mine.reduce((a, f) => a + f.count, 0);
        const body = (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><span className="size-2.5 rounded-full" style={{ background: SEV_DOT[s] }} aria-hidden />{SEVERITY[s].label}</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">{mine.length}</p>
            <p className="text-xs text-slate-500">{plural(mine.length, "check")} · {plural(pages, "page")}</p>
            <p className="mt-1 text-xs text-slate-500">{SEVERITY[s].means}</p>
          </>
        );
        return <li key={s}>{link ? <a href={link(current === s ? "" : s)} aria-current={current === s ? "true" : undefined} className={cx(card, "block h-full p-4 transition hover:border-brand-300", current === s && "border-brand-500 ring-2 ring-brand-200")}>{body}</a> : <div className={cx(card, "h-full p-4")}>{body}</div>}</li>;
      })}
    </ul>
  );
}

export function IssueGroup({ f, isNew, fixedNote, actions, open }: { f: Finding; isNew?: Set<string>; fixedNote?: number; actions?: (u: { url: string; hash: string } | null) => ReactNode; open?: boolean }) {
  const d = issue(f.code), sev = severityOf(f.code);
  const fresh = isNew ? f.urls.filter((u) => isNew.has(`${f.code}|${u.hash}`)).length : 0;
  return (
    <details open={open} id={`finding-${f.code}`} className={cx(card, "group overflow-hidden")}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-5 py-4">
        <SevBadge sev={sev} />
        <span className="min-w-0 flex-1 font-semibold text-slate-900">{d.title}</span>
        <span className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-mono tabular-nums">{d.sitewide ? "site-wide" : plural(f.count, "page")}</span>
          {fresh > 0 && <span className="pgx-label rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-700">{fresh} new</span>}
          {!!f.ignored && <span className="pgx-label rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">{f.ignored} ignored</span>}
          {!!fixedNote && <span className="pgx-label rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">{fixedNote} fixed</span>}
        </span>
      </summary>
      <div className="grid gap-5 border-t border-[var(--pgx-card-border)] px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <p className="text-sm text-slate-700">{d.plain}</p>
          {sev && <>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">How to fix it</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">{[...d.steps, CLOSING_STEP].map((s, i) => <li key={i}>{s}</li>)}</ol>
          </>}
          <p className="mt-3 text-xs text-slate-500">{TIER[d.tier].label} · {d.url && <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{d.source}<Ext /></a>}</p>
          {actions?.(null)}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Affected {d.sitewide ? "" : `pages · ${f.urls.length} of ${f.count} shown`}</p>
          <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto pr-1">
            {f.urls.map((u) => (
              <li key={u.hash} className="flex min-w-0 items-start gap-2 rounded-lg px-2 py-1.5 text-sm odd:bg-slate-50/70">
                <div className="min-w-0 flex-1">
                  <a href={u.url} target="_blank" rel="noopener noreferrer" className="block truncate font-medium text-slate-800 hover:text-brand-700">{d.sitewide ? "Whole site" : pathOf(u.url)}</a>
                  {detailText(f.code, u.detail) && <span className="block truncate text-xs text-slate-500">{detailText(f.code, u.detail)}</span>}
                </div>
                {isNew?.has(`${f.code}|${u.hash}`) && <span className="pgx-label shrink-0 rounded bg-red-50 px-1.5 text-[0.625rem] font-semibold text-red-700">NEW</span>}
                {!d.sitewide && actions?.(u)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}

export function PassedChecks({ findings, truncated, hasGsc }: { findings: Finding[]; truncated: boolean; hasGsc?: boolean }) {
  const list = passedChecks(findings, truncated, hasGsc);
  const ran = list.filter((x) => !x.notRun), skipped = list.filter((x) => x.notRun);
  return (
    <details className={cx(card, "overflow-hidden")}>
      <summary className="cursor-pointer list-none px-5 py-4">
        <span className="font-semibold text-slate-900">{ran.length} checks passed · {skipped.length} not run</span>
        <span className="block text-xs text-slate-500">Everything that ran and found nothing, so nobody has to ask whether it was looked at.</span>
      </summary>
      <ul className="grid gap-x-6 gap-y-1.5 border-t border-[var(--pgx-card-border)] px-5 py-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {list.map((x) => (
          <li key={x.code} className="flex items-start gap-2">
            <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: x.notRun ? "var(--pgx-track)" : x.severity ? SEV_DOT[x.severity] : "#94a3b8" }} aria-hidden />
            <span className={x.notRun ? "text-slate-400" : "text-slate-700"}>{x.title}{x.notRun && <span className="text-xs"> (not checked: {x.notRun})</span>}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

// ---------------- Links, content, technical ----------------

export function LinksView({ pages, extras }: { pages: CheckPage[]; extras: RunExtras }) {
  const { inbound } = linkGraph(pages);
  const read = pages.filter((p) => isRead(p.data));
  const home = pages.find((p) => p.depth === 0);
  const rows = read.map((p) => ({ url: p.url, depth: p.depth, inbound: inbound.get(p.url) ?? 0 }));
  const orphans = rows.filter((r) => r.url !== home?.url && !r.inbound);
  const most = [...rows].sort((a, b) => b.inbound - a.inbound).slice(0, 10);
  const least = [...rows].filter((r) => r.inbound > 0).sort((a, b) => a.inbound - b.inbound).slice(0, 10);
  const il = extras.internalLinks;
  const max = Math.max(1, ...most.map((r) => r.inbound));
  const depthBuckets = [0, 1, 2, 3, 4, 5].map((d) => ({ label: d === 0 ? "Home" : d === 5 ? "5+" : String(d), n: rows.filter((r) => (d === 5 ? (r.depth ?? -1) >= 5 : r.depth === d)).length }));
  depthBuckets.push({ label: "Not linked", n: rows.filter((r) => r.depth === null).length });
  const dmax = Math.max(1, ...depthBuckets.map((b) => b.n));
  return (
    <div className="space-y-6">
      <ul className="grid gap-3 sm:grid-cols-4">
        {[["Links between your pages", il?.total ?? 0, "counted once per page"], ["Typical page receives", il?.median ?? 0, "the median: half get fewer"], ["Linked from nowhere", orphans.length, "orphan pages"], ["Nofollowed internal links", il?.nofollowed ?? 0, "should be zero"]].map(([k, v, s]) => (
          <li key={k as string} className={cx(card, "p-4")}><p className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">{k}</p><p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">{v}</p><p className="text-xs text-slate-500">{s}</p></li>
        ))}
      </ul>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cx(card, "p-5")}>
          <H2 title="How deep pages sit" sub="Clicks from the home page. Over three, pages get crawled less." />
          <ul className="space-y-2">{depthBuckets.map((b, i) => (
            <li key={b.label} className="grid grid-cols-[80px_minmax(0,1fr)_40px] items-center gap-3 text-sm">
              <span className="text-slate-600">{b.label}</span>
              <span className="h-3 overflow-hidden rounded-full bg-[var(--pgx-track)]"><span className={cx("block h-full rounded-full", i >= 4 ? "bg-amber-400" : "bg-brand-500")} style={{ width: `${(b.n / dmax) * 100}%` }} /></span>
              <span className="text-right font-mono tabular-nums text-slate-700">{b.n}</span>
            </li>
          ))}</ul>
        </section>
        <section className={cx(card, "p-5")}>
          <H2 title="Where your links point most" />
          <ul className="space-y-2">{most.map((r) => (
            <li key={r.url} className="grid grid-cols-[minmax(0,1fr)_120px_36px] items-center gap-3 text-sm">
              <a href={r.url} target="_blank" rel="noopener noreferrer" className="truncate text-slate-700 hover:text-brand-700">{pathOf(r.url)}</a>
              <span className="h-2.5 overflow-hidden rounded-full bg-[var(--pgx-track)]"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${(r.inbound / max) * 100}%` }} /></span>
              <span className="text-right font-mono tabular-nums text-slate-700">{r.inbound}</span>
            </li>
          ))}</ul>
        </section>
        <section className={cx(card, "p-5")}>
          <H2 title="Pages nothing links to" sub="Found only in the sitemap. Link them from a related page." />
          {orphans.length ? <ul className="max-h-72 space-y-1 overflow-y-auto text-sm">{orphans.slice(0, 200).map((r) => <li key={r.url} className="truncate"><a href={r.url} target="_blank" rel="noopener noreferrer" className="text-slate-700 hover:text-brand-700">{pathOf(r.url)}</a></li>)}</ul> : <p className="text-sm text-slate-500">None: every page we read is linked from another.</p>}
        </section>
        <section className={cx(card, "p-5")}>
          <H2 title="Linked the least" sub="Pages with the fewest links in. Strengthen the ones that matter." />
          <ul className="space-y-1 text-sm">{least.map((r) => <li key={r.url} className="flex justify-between gap-3"><a href={r.url} target="_blank" rel="noopener noreferrer" className="truncate text-slate-700 hover:text-brand-700">{pathOf(r.url)}</a><span className="font-mono tabular-nums text-slate-500">{r.inbound}</span></li>)}</ul>
        </section>
      </div>
    </div>
  );
}

export function ContentView({ pages }: { pages: CheckPage[] }) {
  const read = pages.filter((p) => isRead(p.data) && (p.data!.words ?? 0) >= 20);
  const graded = read.filter((p) => p.data!.readingGrade != null);
  const grades = graded.map((p) => p.data!.readingGrade!).sort((a, b) => a - b);
  const med = grades.length ? grades[Math.floor(grades.length / 2)] : null;
  const easy = graded.filter((p) => p.data!.readingGrade! <= 8).length;
  const walls = read.filter((p) => { const d = p.data!; const h = (d.headings ?? []).reduce((a, b) => a + b, 0); return (d.words ?? 0) >= 400 && (h / (d.words ?? 1)) * 1000 < 2 && !d.listItems; }).length;
  const longPct = read.length ? Math.round(read.reduce((a, p) => a + (p.data!.longSentPct ?? 0), 0) / read.length) : 0;
  const buckets = [["Under 300", 0, 300], ["300–600", 300, 600], ["600–1k", 600, 1000], ["1k–2k", 1000, 2000], ["2k+", 2000, 1e9]] as const;
  const counts = buckets.map(([l, a, b]) => ({ l, n: read.filter((p) => (p.data!.words ?? 0) >= a && (p.data!.words ?? 0) < b).length }));
  const cmax = Math.max(1, ...counts.map((c) => c.n));
  const hardest = [...graded].sort((a, b) => b.data!.readingGrade! - a.data!.readingGrade!).slice(0, 15);
  return (
    <div className="space-y-6">
      <ul className="grid gap-3 sm:grid-cols-4">
        {[["Typical reading grade", med ?? "–", "median; 8 or under reads easily", med !== null && med > 12], ["Pages that read easily", `${easy} of ${graded.length}`, "grade 8 or under", false], ["Walls of text", walls, "400+ words, few headings, no lists", walls > 0], ["Long sentences", `${longPct}%`, "over 25 words", longPct > 25]].map(([k, v, s, warn]) => (
          <li key={k as string} className={cx(card, "p-4")}><p className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">{k}</p><p className={cx("mt-1 font-mono text-2xl font-semibold tabular-nums", warn ? "text-amber-600" : "text-slate-900")}>{v}</p><p className="text-xs text-slate-500">{s}</p></li>
        ))}
      </ul>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section className={cx(card, "p-5")}>
          <H2 title="How long the pages are" sub="Word count is not a ranking factor; this is here to spot thin or bloated templates." />
          <ul className="space-y-2">{counts.map((c) => (
            <li key={c.l} className="grid grid-cols-[80px_minmax(0,1fr)_40px] items-center gap-3 text-sm">
              <span className="text-slate-600">{c.l}</span><span className="h-3 overflow-hidden rounded-full bg-[var(--pgx-track)]"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${(c.n / cmax) * 100}%` }} /></span><span className="text-right font-mono tabular-nums">{c.n}</span>
            </li>
          ))}</ul>
        </section>
        <section className={cx(card, "overflow-hidden")}>
          <div className="p-5 pb-0"><H2 title="Hardest to read" sub="Reading grade is Flesch-Kincaid, on English pages with enough sentences to measure." /></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-y border-[var(--pgx-card-border)] text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-5 py-2 font-medium">Page</th><th className="px-3 py-2 font-medium">Grade</th><th className="px-3 py-2 font-medium">Words</th><th className="px-3 py-2 font-medium">Avg sentence</th></tr></thead>
              <tbody>{hardest.map((p) => (
                <tr key={p.url} className="border-b border-[var(--pgx-card-border)] last:border-0">
                  <td className="max-w-0 truncate px-5 py-2"><a href={p.url} target="_blank" rel="noopener noreferrer" className="text-slate-700 hover:text-brand-700">{pathOf(p.url)}</a></td>
                  <td className={cx("px-3 py-2 font-mono tabular-nums", p.data!.readingGrade! >= 15 ? "text-red-600" : p.data!.readingGrade! > 8 ? "text-amber-600" : "text-emerald-700")}>{p.data!.readingGrade}</td>
                  <td className="px-3 py-2 font-mono tabular-nums">{p.data!.words}</td><td className="px-3 py-2 font-mono tabular-nums">{p.data!.avgSentence}</td>
                </tr>
              ))}</tbody>
            </table>
            {!hardest.length && <p className="px-5 py-6 text-sm text-slate-500">No page had enough English sentences to grade.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}

const SEC_CHECKS: { key: string; label: string; weight: number; pass: (s: NonNullable<RunExtras["security"]>, mixed: number) => boolean | null; value: (s: NonNullable<RunExtras["security"]>, mixed: number) => string; why: string }[] = [
  { key: "https", label: "HTTPS", weight: 50, pass: (s) => s.https, value: (s) => (s.https ? "On" : "Off"), why: "A light Google ranking signal, and browsers mark plain-HTTP sites 'Not secure'." },
  { key: "cert", label: "Certificate expiry", weight: 25, pass: (s) => (s.certDaysLeft === null ? null : s.certDaysLeft > 14), value: (s) => (s.certDaysLeft === null ? "Could not read" : `${s.certDaysLeft} days left`), why: "An expired certificate stops every visitor with a full-page warning." },
  { key: "hsts", label: "HSTS", weight: 5, pass: (s) => s.headers.hsts ?? null, value: (s) => (s.headers.hsts ? "Set" : "Missing"), why: "Tells browsers to always use HTTPS for this site." },
  { key: "xFrame", label: "Clickjacking protection", weight: 5, pass: (s) => s.headers.xFrame ?? null, value: (s) => (s.headers.xFrame ? "Set" : "Missing"), why: "Stops other sites framing your pages to trick clicks." },
  { key: "xContentType", label: "Content-type sniffing", weight: 5, pass: (s) => s.headers.xContentType ?? null, value: (s) => (s.headers.xContentType ? "Blocked" : "Allowed"), why: "X-Content-Type-Options: nosniff stops browsers guessing file types." },
  { key: "csp", label: "Content Security Policy", weight: 5, pass: (s) => s.headers.csp ?? null, value: (s) => (s.headers.csp ? "Set" : "Missing"), why: "Limits which scripts can run, which blunts injected code." },
  { key: "referrer", label: "Referrer policy", weight: 5, pass: (s) => s.headers.referrerPolicy ?? null, value: (s) => (s.headers.referrerPolicy ? "Set" : "Missing"), why: "Controls how much of the address is sent to other sites." },
  { key: "permissions", label: "Permissions policy", weight: 5, pass: (s) => s.headers.permissionsPolicy ?? null, value: (s) => (s.headers.permissionsPolicy ? "Set" : "Missing"), why: "Switches off browser features (camera, location) the site does not use." },
  { key: "mixed", label: "Mixed content", weight: 15, pass: (_s, m) => m === 0, value: (_s, m) => (m ? plural(m, "page") : "None"), why: "HTTP files on HTTPS pages get blocked or warned about." },
];

export function TechnicalView({ extras, findings }: { extras: RunExtras; findings: Finding[] }) {
  const sec = extras.security, sp = extras.speed, ai = extras.ai;
  const mixed = findings.find((f) => f.code === "HTTP_ON_HTTPS_SITE")?.count ?? 0;
  const rows = sec ? SEC_CHECKS.map((c) => ({ ...c, ok: c.pass(sec, mixed), shown: c.value(sec, mixed) })) : [];
  const secScore = sec ? Math.max(0, 100 - rows.filter((r) => r.ok === false).reduce((a, r) => a + r.weight, 0)) : null;
  const metric = (label: string, v: number | null | undefined, fmt: (n: number) => string, good: number, poor: number) => {
    const tone = v == null ? "text-slate-400" : v <= good ? "text-emerald-700" : v <= poor ? "text-amber-600" : "text-red-600";
    return <li className={cx(card, "p-4")}><p className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">{label}</p><p className={cx("mt-1 font-mono text-2xl font-semibold tabular-nums", tone)}>{v == null ? "–" : fmt(v)}</p></li>;
  };
  return (
    <div className="space-y-6">
      <section>
        <H2 title="Speed" sub="Google PageSpeed's lab test of the home page on a simulated phone. The lab score is not used for ranking; the three vitals are what visitors feel." />
        {sp && "performance" in sp ? (
          <ul className="grid gap-3 sm:grid-cols-4">
            <li className={cx(card, "flex items-center gap-3 p-4")}><HealthRing score={sp.performance} size={52} color={gradeBand(sp.performance >= 90 ? 95 : sp.performance >= 50 ? 60 : 10).color} label={`Performance ${sp.performance}`} /><div><p className="whitespace-nowrap text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">Speed score</p><p className="text-xs text-slate-500">90+ good, 50+ needs work</p></div></li>
            {metric("Largest paint (LCP)", sp.lcp, (n) => `${(n / 1000).toFixed(1)} s`, 2500, 4000)}
            {metric("Blocking time (TBT)", sp.tbt, (n) => `${Math.round(n)} ms`, 200, 600)}
            {metric("Layout shift (CLS)", sp.cls, (n) => n.toFixed(2), 0.1, 0.25)}
          </ul>
        ) : <p className={cx(card, "p-5 text-sm text-slate-500")}>{sp && "error" in sp ? `PageSpeed could not measure the site: ${sp.error}` : "Mobile speed was not measured on this crawl (it needs the report page open for about a minute). Crawl again with the page open to include it."}</p>}
      </section>
      <section className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className={cx(card, "flex flex-col items-center justify-center gap-2 p-5 text-center")}>
          <HealthRing score={secScore} size={110} stroke={4} color={gradeBand(secScore).color} label={`Security ${secScore ?? "not measured"}`} />
          <p className="font-semibold text-slate-900">Security and trust</p>
          <p className="text-xs text-slate-500">{rows.filter((r) => r.ok).length} of {rows.length} checks pass. Only HTTPS is a ranking signal; HTTPS and the certificate carry most of the score.</p>
        </div>
        <ul className={cx(card, "divide-y divide-[var(--pgx-card-border)]")}>
          {rows.map((r) => (
            <li key={r.key} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-start gap-3 px-5 py-3">
              <span className={cx("mt-1 size-3 rounded-full", r.ok === null ? "bg-slate-300" : r.ok ? "bg-emerald-500" : "bg-red-500")} aria-hidden />
              <span><span className="block text-sm font-medium text-slate-900">{r.label}</span><span className="block text-xs text-slate-500">{r.why}</span></span>
              <span className={cx("text-sm font-semibold", r.ok === false ? "text-red-600" : "text-slate-700")}>{r.shown}</span>
            </li>
          ))}
          {!rows.length && <li className="px-5 py-4 text-sm text-slate-500">Not measured.</li>}
        </ul>
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <div className={cx(card, "p-5")}>
          <H2 title="Can AI assistants read this site?" sub="We fetched the home page once as each AI crawler and recorded what the server sent back." />
          {ai && "open" in ai ? (
            <>
              <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900">{ai.open} <span className="text-base text-slate-500">of {ai.total} reachable</span></p>
              {ai.blocked.length ? <ul className="mt-3 space-y-1 text-sm text-slate-700">{ai.blocked.map((b) => <li key={b} className="flex gap-2"><span className="mt-1.5 size-2 shrink-0 rounded-full bg-red-500" aria-hidden />{b}</li>)}</ul> : <p className="mt-2 text-sm text-emerald-700">Every AI crawler we tried could read the home page.</p>}
              <p className="mt-3 text-xs text-slate-500">llms.txt: {ai.llmsTxt ? "present" : "not found"}. It is unproven, so it is not scored.</p>
            </>
          ) : <p className="text-sm text-slate-500">{ai && "error" in ai ? ai.error : "Not measured."}</p>}
        </div>
        <div className={cx(card, "p-5")}>
          <H2 title="robots.txt and sitemaps" />
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">robots.txt</dt><dd className="font-medium text-slate-900">{extras.robots?.found ? "Found" : extras.robots?.status ? `HTTP ${extras.robots.status}` : "Not found"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Sitemaps listed in robots.txt</dt><dd className="font-medium text-slate-900">{extras.robots?.sitemaps.length ?? 0}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Sitemap files read</dt><dd className="font-medium text-slate-900">{extras.sitemap?.files ?? 0}{extras.sitemap?.badFiles ? ` (${extras.sitemap.badFiles} broken)` : ""}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Addresses in the sitemaps</dt><dd className="font-medium text-slate-900">{extras.sitemap?.urls ?? 0}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Start address</dt><dd className="truncate font-medium text-slate-900">{extras.startUrl}</dd></div>
          </dl>
        </div>
      </section>
    </div>
  );
}


export { CATEGORIES, active, pageRows, tasksOf, type PageRow, type Task };
