import { active } from "@/lib/site-audit/rows";
import { Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { and, desc, ilike } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { byOwner, nameOwners, ownersFor } from "@/lib/owners";
import { CARDS_MAX, LIST_MAX, emptyFor, likeOf } from "@/components/list-bar";
import { AddedBy, OwnerFilter, OwnerInput } from "@/components/owner";
import { latestRuns, type SiteRun } from "@/lib/site-audit/run";
import { RUNNING } from "@/lib/site-audit/types";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, PanelSkeleton, Select, buttonClass, cx } from "@/components/ui";
import { BrandGradient, GlowCard, GlowLink } from "@/components/premium";
import { InlineAction } from "@/components/forms";
import { Icon } from "@/components/icons";
import { dayText } from "@/components/gmb/business-parts";
import { HealthRing, TONE_LABEL, ago, healthTone, type Tone } from "@/components/site-audit/parts";
import { crawlAgain, removeSite } from "./actions";

export const metadata = { title: "Site audit" };

type Filter = "all" | "review" | "running" | Tone;
const FILTERS: { v: Filter; label: string }[] = [
  { v: "all", label: "All sites" }, { v: "review", label: "Need review" }, { v: "running", label: "In progress" },
  { v: "green", label: TONE_LABEL.green }, { v: "amber", label: TONE_LABEL.amber }, { v: "red", label: TONE_LABEL.red }, { v: "neutral", label: TONE_LABEL.neutral },
];
const SORTS = [{ v: "recent", label: "Most recent" }, { v: "lowest", label: "Lowest health first" }, { v: "domain", label: "Domain A–Z" }];

function statusOf(run: SiteRun | undefined, setup: string): { label: string; tone: "blue" | "red" | "amber" | "green" | "gray"; message: string } {
  if (!run) return setup ? { label: "Set-up not finished", tone: "gray", message: "Continue where you left off." } : { label: "Not crawled", tone: "gray", message: "Start a crawl to see the findings." };
  if (RUNNING.includes(run.status)) return { label: "In progress", tone: "blue", message: "Crawling now. Numbers fill in as it finishes." };
  if (run.status === "failed") return { label: "Failed", tone: "red", message: run.error || "The crawl could not finish. Open it to see why." };
  if (run.score === null) return { label: "Not assessed", tone: "gray", message: "No health score: the home page could not be read." };
  if (run.truncated) return { label: "Partial", tone: "amber", message: "Cut short at the page limit: these numbers cover the pages reached." };
  return { label: "Completed", tone: "green", message: run.summary?.headline || "Open the audit to see the findings." };
}

async function List({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_site_audit");
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim().toLowerCase().slice(0, 100);
  const filter = (FILTERS.find((f) => f.v === sp.filter)?.v ?? "all") as Filter;
  const sort = SORTS.find((s) => s.v === sp.sort)?.v ?? "recent";
  const owners = await ownersFor(u, sp.by);
  const found = await db.select().from(t.siteProjects).where(and(byOwner(u, owners, t.siteProjects.createdBy), q ? ilike(t.siteProjects.domain, likeOf(q)) : undefined)).orderBy(desc(t.siteProjects.createdAt)).limit(LIST_MAX + 1);
  const projects = found.slice(0, LIST_MAX);
  if (!projects.length && !owners?.other && !q) return (
    <div className="space-y-3">
    <OwnerFilter owners={owners} path="/gmb/site-audit" />
    <GlowCard className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
      <EmptyState title="Your first audit starts here" description="Add a website: we read it page by page the way a search engine does, then show what is wrong, where, and how to fix it."
        action={<LinkButton href="/gmb/site-audit/new">Add a site</LinkButton>} />
    </GlowCard>
    </div>
  );
  const runs = await latestRuns(projects.map((p) => p.id));
  let rows = projects.map((p) => ({ p, run: runs.get(p.id) }));
  rows = rows.filter(({ run, p }) => {
    const running = !!run && RUNNING.includes(run.status);
    const score = run?.status === "done" ? run.score : null;
    if (filter === "running") return running;
    if (filter === "review") return !p.settings.setupStep && (!run || run.status === "failed" || run.truncated || (run.status === "done" && (score === null || score < 80)));
    if (filter === "all") return true;
    return !running && healthTone(score) === filter;
  });
  const scoreOf = (r: SiteRun | undefined) => (r?.status === "done" ? r.score : null) ?? 101;
  if (sort === "lowest") rows.sort((a, b) => scoreOf(a.run) - scoreOf(b.run));
  if (sort === "domain") rows.sort((a, b) => a.p.domain.localeCompare(b.p.domain));
  const matching = rows.length;
  rows = rows.slice(0, CARDS_MAX);
  await nameOwners(owners, rows.map((r) => r.p.createdBy));

  return (
    <section aria-label="Your websites" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Your websites</h2>
          <p className="text-sm text-slate-500">{matching} of {found.length > LIST_MAX ? `the newest ${LIST_MAX}` : projects.length} {projects.length === 1 ? "site" : "sites"}{matching > CARDS_MAX && `. The first ${CARDS_MAX} are shown, use the search to find the others`}</p>
        </div>
        <Form action="/gmb/site-audit" role="search" className="flex flex-wrap items-center gap-2">
          <OwnerInput owners={owners} />
          <Input name="q" type="search" defaultValue={q} key={q} placeholder="Search by domain…" aria-label="Search by domain" className="w-56 min-w-0" />
          <Select name="filter" defaultValue={filter} aria-label="Filter sites" className="w-44">{FILTERS.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}</Select>
          <Select name="sort" defaultValue={sort} aria-label="Sort sites" className="w-44">{SORTS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}</Select>
          <button className={buttonClass("secondary")}>Apply</button>
          {(q || filter !== "all" || sort !== "recent") && <Link href={`/gmb/site-audit${owners?.param ? `?by=${owners.param}` : ""}`} className="text-sm font-medium text-brand-700 hover:underline">Clear</Link>}
        </Form>
      </div>
      <OwnerFilter owners={owners} path="/gmb/site-audit" params={{ q, filter: filter === "all" ? undefined : filter, sort: sort === "recent" ? undefined : sort }} />
      <p className="text-xs text-slate-500">Need review: failed or partial crawls, crawls without a score, and health below 80.</p>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map(({ p, run }) => {
            const st = statusOf(run, p.settings.setupStep);
            const done = run?.status === "done";
            const running = !!run && RUNNING.includes(run.status);
            const href = p.settings.setupStep ? `/gmb/site-audit/new?project=${p.id}` : `/gmb/site-audit/${p.id}`;
            const errors = done ? active(run.findings).length : null;
            return (
              <li key={p.id}>
                <GlowCard near={false} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
                  <div className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center">
                    <Link href={href} className="flex min-w-0 flex-1 items-center gap-4">
                      <HealthRing score={done ? run.score : null} size={52} label={`Health ${done && run.score !== null ? run.score : "not assessed"}`} />
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-base font-semibold text-slate-900">{p.domain}</span>
                          <Badge tone={st.tone} dot={running}>{st.label}</Badge>
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">
                          {run && <>Updated {ago(run.finishedAt ?? run.createdAt)} · </>}{done ? `${TONE_LABEL[healthTone(run.score)]} · ` : ""}{st.message}
                        </p>
                      </div>
                    </Link>
                    <dl className="grid shrink-0 grid-cols-4 gap-x-5 gap-y-1 text-center">
                      {[["Pages", run?.pagesCrawled ?? "–"], ["Findings", errors ?? "–"], ["Errors", done ? run.summary?.errorsPages ?? "–" : "–"], ["Indexable", done ? run.summary?.indexable ?? "–" : "–"]].map(([k, v]) => (
                        <div key={k}><dt className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">{k}</dt><dd className="font-mono text-base font-semibold tabular-nums text-slate-900">{v}</dd></div>
                      ))}
                    </dl>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
                      {!p.settings.setupStep && <InlineAction action={crawlAgain} fields={{ id: p.id }} label={<><Icon name="refresh" size={14} /> Crawl again</>} pendingText="Starting…" />}
                      <InlineAction action={removeSite} fields={{ id: p.id }} label="Remove" confirm={{ title: `Remove ${p.domain}?`, message: "Its reports and crawl history are deleted. This cannot be undone.", tone: "danger", confirmLabel: "Remove" }} />
                      <Link href={href} className={cx(buttonClass("primary", "sm"))}>{p.settings.setupStep ? "Continue set-up" : "Open"}</Link>
                    </div>
                  </div>
                  <AddedBy owners={owners} id={p.createdBy} className="mx-4 pb-3" end={dayText(p.createdAt)} />
                </GlowCard>
              </li>
            );
          })}
        </ul>
      ) : <Card><EmptyState title="No matching sites" description={(!projects.length && !q && emptyFor(owners, "", "sites")?.description) || "Try another domain or filter."} /></Card>}
    </section>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/site-audit">) {
  return (
    <div>
      <PageHeader eyebrow="Site intelligence" title={<>Site <BrandGradient>audit</BrandGradient></>}
        description="Crawl a client's website the way a search engine does, and see what actually matters, with the evidence next to every finding."
        actions={<GlowLink href="/gmb/site-audit/new"><Icon name="plus" size={16} /> Add a site</GlowLink>} />
      <Suspense fallback={<PanelSkeleton rows={6} />}><List searchParams={searchParams} /></Suspense>
    </div>
  );
}
