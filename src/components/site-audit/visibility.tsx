// Search visibility for a site audit: Search Console, Google Analytics, AI mentions and (paid) backlinks and rankings.
// Server-rendered and hook-free, so the app, the client link and the PDF share it.
import type { ReactNode } from "react";
import type { GaData, GscData, MarketData, RunExtras } from "@/lib/site-audit/types";
import { competitorsOf } from "@/lib/site-audit/market";
import { cx } from "@/components/ui";
import { pathOf } from "./parts";
import { InlineIcon } from "@/components/icons";

const card = "rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] print:break-inside-avoid";
const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);

function Change({ now, before, kind = "pct" }: { now: number; before: number; kind?: "pct" | "pts" | "pos" }) {
  const c = kind === "pct" ? pct(now, before) : Math.round((now - before) * 10) / 10;
  if (c === null || c === 0 || !before) return <span className="text-xs text-slate-400">no change vs the 28 days before</span>;
  // a lower position is better
  const good = kind === "pos" ? c < 0 : c > 0;
  const text = kind === "pos" ? `${c < 0 ? "Up" : "Down"} ${Math.abs(c)} places` : kind === "pts" ? `${c > 0 ? "+" : ""}${c} pts` : `${c > 0 ? "+" : ""}${c}%`;
  return <span className={cx("text-xs font-semibold", good ? "text-emerald-700" : "text-red-600")}>{text} vs the 28 days before</span>;
}

function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <li className={cx(card, "p-4")}>
      <p className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      {sub && <p className="mt-0.5">{sub}</p>}
    </li>
  );
}

function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={cx(card, "flex flex-wrap items-center justify-between gap-4 p-5")}>
      <div className="max-w-2xl"><p className="font-semibold text-slate-900">{title}</p><p className="mt-1 text-sm text-slate-500">{children}</p></div>
      {action}
    </div>
  );
}

export function GscView({ g }: { g: GscData }) {
  const movers = g.queries.filter((q) => q.prevPosition !== null && Math.abs(q.prevPosition - q.position) >= 1)
    .sort((a, b) => Math.abs(b.prevPosition! - b.position) - Math.abs(a.prevPosition! - a.position)).slice(0, 8);
  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Clicks from Google" value={n(g.totals.clicks)} sub={<Change now={g.totals.clicks} before={g.before.clicks} />} />
        <Tile label="Times shown" value={n(g.totals.impressions)} sub={<Change now={g.totals.impressions} before={g.before.impressions} />} />
        <Tile label="Click rate" value={`${(g.totals.ctr * 100).toFixed(1)}%`} sub={<Change now={g.totals.ctr * 100} before={g.before.ctr * 100} kind="pts" />} />
        <Tile label="Average position" value={g.totals.position || "–"} sub={<Change now={g.totals.position} before={g.before.position} kind="pos" />} />
      </ul>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <section className={cx(card, "overflow-hidden")}>
          <h3 className="px-5 pt-4 font-semibold text-slate-900">Top searches</h3>
          <p className="px-5 text-xs text-slate-500">{g.from} to {g.to}. Position change is against the 28 days before.</p>
          <table className="mt-2 w-full table-fixed text-sm">
            <thead><tr className="border-y border-[var(--pgx-card-border)] text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-5 py-2 font-medium">Search</th><th className="w-16 px-2 py-2 text-right font-medium">Clicks</th><th className="w-20 px-2 py-2 text-right font-medium">Shown</th><th className="w-28 px-5 py-2 text-right font-medium">Position</th></tr></thead>
            <tbody>{g.queries.slice(0, 15).map((q) => {
              const d = q.prevPosition === null ? null : Math.round((q.prevPosition - q.position) * 10) / 10;
              return (
                <tr key={q.key} className="border-b border-[var(--pgx-card-border)] last:border-0">
                  <td className="truncate px-5 py-2 text-slate-800" title={q.key}>{q.key}</td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">{n(q.clicks)}</td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">{n(q.impressions)}</td>
                  <td className="whitespace-nowrap px-5 py-2 text-right font-mono tabular-nums">{q.position}{d ? <span className={cx("ml-1.5 text-xs", d > 0 ? "text-emerald-700" : "text-red-600")}><span className="sr-only">{d > 0 ? "Up " : "Down "}</span><InlineIcon name={d > 0 ? "sortUp" : "sortDown"} />{Math.abs(d)}</span> : null}</td>
                </tr>
              );
            })}</tbody>
          </table>
          {!g.queries.length && <p className="px-5 py-6 text-sm text-slate-500">Google has not shown the site for any search in these 28 days.</p>}
        </section>
        <div className="space-y-4">
          <section className={cx(card, "p-5")}>
            <h3 className="font-semibold text-slate-900">Biggest moves</h3>
            <p className="text-xs text-slate-500">Searches whose average position changed by a place or more.</p>
            {movers.length ? <ul className="mt-3 space-y-1.5 text-sm">{movers.map((q) => {
              const d = Math.round((q.prevPosition! - q.position) * 10) / 10;
              return <li key={q.key} className="flex items-center justify-between gap-3"><span className="truncate text-slate-700">{q.key}</span><span className={cx("shrink-0 font-mono text-xs tabular-nums", d > 0 ? "text-emerald-700" : "text-red-600")}>{q.prevPosition}<span className="sr-only"> to </span><InlineIcon name="arrowRight" className="mx-1" />{q.position}</span></li>;
            })}</ul> : <p className="mt-3 text-sm text-slate-500">No search moved by a full place.</p>}
          </section>
          <section className={cx(card, "p-5")}>
            <h3 className="font-semibold text-slate-900">Pages Google shows most</h3>
            {g.pages.length ? <ul className="mt-3 space-y-1.5 text-sm">{g.pages.slice(0, 8).map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-3"><a href={p.key} target="_blank" rel="noopener noreferrer" className="truncate text-slate-700 hover:text-brand-700">{pathOf(p.key)}</a><span className="shrink-0 font-mono text-xs tabular-nums text-slate-500">{n(p.clicks)} clicks · {n(p.impressions)} shown</span></li>
            ))}</ul> : <p className="mt-3 text-sm text-slate-500">Google has not shown any page of the site in these 28 days.</p>}
          </section>
        </div>
      </div>
      {g.inspected.length > 0 && (
        <section className={cx(card, "p-5")}>
          <h3 className="font-semibold text-slate-900">How Google sees the key pages</h3>
          <p className="text-xs text-slate-500">Search Console&apos;s URL Inspection for the home page and the pages one click from it.</p>
          <ul className="mt-3 divide-y divide-[var(--pgx-card-border)] text-sm">{g.inspected.map((x) => (
            <li key={x.url} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2">
              <span className="truncate text-slate-700">{pathOf(x.url)}</span>
              <span className={cx("text-xs font-medium", x.verdict === "PASS" ? "text-emerald-700" : "text-amber-700")}>{x.coverage || x.verdict || "–"}</span>
            </li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}

export function GaView({ g }: { g: GaData }) {
  const max = Math.max(1, ...g.channels.map((c) => c.sessions));
  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Visits" value={n(g.totals.sessions)} sub={<Change now={g.totals.sessions} before={g.before.sessions} />} />
        <Tile label="Visitors" value={n(g.totals.users)} sub={<Change now={g.totals.users} before={g.before.users} />} />
        <Tile label="Engaged visits" value={g.totals.sessions ? `${Math.round((g.totals.engaged / g.totals.sessions) * 100)}%` : "–"} sub={<span className="text-xs text-slate-500">stayed 10 s+, or did something</span>} />
        <Tile label="Key events" value={n(g.totals.conversions)} sub={<span className="text-xs text-slate-500">calls, forms and the like, as set up in GA</span>} />
      </ul>
      {!g.channels.length && !g.landing.length ? (
        <p className={cx(card, "p-5 text-sm text-slate-500")}>Google Analytics recorded no visits in these 28 days, so there are no sources or landing pages to show. If the site does get visitors, check that the GA4 tag is on every page and that this is the right property.</p>
      ) : <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <section className={cx(card, "p-5")}>
          <h3 className="font-semibold text-slate-900">Where visits come from</h3>
          <ul className="mt-3 space-y-2 text-sm">{g.channels.map((c) => (
            <li key={c.name} className="grid grid-cols-[120px_minmax(0,1fr)_56px] items-center gap-3">
              <span className="truncate text-slate-600">{c.name}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-[var(--pgx-track)]"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${(c.sessions / max) * 100}%` }} /></span>
              <span className="text-right font-mono tabular-nums">{n(c.sessions)}</span>
            </li>
          ))}</ul>
        </section>
        <section className={cx(card, "p-5")}>
          <h3 className="font-semibold text-slate-900">Pages visits start on</h3>
          <ul className="mt-3 space-y-1.5 text-sm">{g.landing.map((p) => (
            <li key={p.path} className="flex items-center justify-between gap-3"><span className="truncate text-slate-700">{p.path || "/"}</span><span className="shrink-0 font-mono text-xs tabular-nums text-slate-500">{n(p.sessions)} visits · {p.engagementRate}% engaged</span></li>
          ))}</ul>
        </section>
      </div>}
    </div>
  );
}

export function AiMentionsView({ a, business }: { a: NonNullable<RunExtras["aiMentions"]>; business: string }) {
  if ("error" in a) return <p className="text-sm text-red-700">{a.error}</p>;
  const hits = a.questions.filter((q) => q.mentioned).length;
  return (
    <div>
      <p className="text-slate-500"><span className="font-mono text-3xl font-semibold tabular-nums text-slate-900">{hits}</span> <span className="text-base">of {a.questions.length} answers name {business}</span></p>
      <ul className="mt-4 space-y-3">{a.questions.map((q) => (
        <li key={q.q} className="rounded-xl border border-[var(--pgx-card-border)] p-3">
          <p className="flex items-start gap-2 text-sm font-medium text-slate-900"><span className={cx("mt-1.5 size-2 shrink-0 rounded-full", q.mentioned ? "bg-emerald-500" : "bg-slate-300")} aria-hidden />{q.q}</p>
          <p className="mt-1 pl-4 text-xs text-slate-500">{q.mentioned ? `Named at #${q.position}.` : "Not named."} {q.named.length ? `Recommended: ${q.named.slice(0, 5).join(", ")}${q.named.length > 5 ? "…" : ""}` : "No businesses named."}</p>
        </li>
      ))}</ul>
      <p className="mt-3 text-xs text-slate-500">Asked {new Date(a.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} with OpenAI {a.model}, from the model&apos;s own knowledge (no live web search). The ChatGPT app with search turned on can answer differently.</p>
    </div>
  );
}

export function MarketView({ m, domain }: { m: MarketData; domain: string }) {
  const rivals = competitorsOf(m, domain);
  // as many columns as there are parts, so no card sits alone beside an empty space
  const parts = [!!m.serp?.length, rivals.length > 0, !!m.backlinks?.top.length].filter(Boolean).length;
  return (
    <div className="space-y-4">
      {m.backlinks && (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Backlinks" value={n(m.backlinks.backlinks)} />
          <Tile label="Linking sites" value={n(m.backlinks.referringDomains)} />
          <Tile label="Domain rank" value={m.backlinks.rank ?? "–"} sub={<span className="text-xs text-slate-500">{m.provider}, out of 100</span>} />
          <Tile label="Broken backlinks" value={n(m.backlinks.broken)} sub={<span className="text-xs text-slate-500">links to pages that error</span>} />
        </ul>
      )}
      <div className={cx("grid grid-cols-[minmax(0,1fr)] gap-4", parts === 2 && "lg:grid-cols-2", parts === 3 && "lg:grid-cols-3")}>
        {!!m.serp?.length && (
          <section className={cx(card, "p-5")}>
            <h3 className="font-semibold text-slate-900">Where the site ranks</h3>
            <p className="text-xs text-slate-500">Google, mobile, {m.serp[0].location}.</p>
            <ul className="mt-3 space-y-1.5 text-sm">{m.serp.map((s) => (
              <li key={s.keyword} className="flex items-center justify-between gap-3"><span className="truncate text-slate-700">{s.keyword}</span><span className={cx("shrink-0 font-mono text-xs tabular-nums", s.ownRank && s.ownRank <= 10 ? "text-emerald-700" : "text-slate-500")}>{s.ownRank ? `#${s.ownRank}` : "not in top 20"}</span></li>
            ))}</ul>
          </section>
        )}
        {rivals.length > 0 && (
          <section className={cx(card, "p-5")}>
            <h3 className="font-semibold text-slate-900">Search competitors</h3>
            <p className="text-xs text-slate-500">Sites in the top 10 for the most of these searches.</p>
            <ul className="mt-3 space-y-1.5 text-sm">{rivals.map((r) => (
              <li key={r.domain} className="flex items-center justify-between gap-3"><span className="truncate text-slate-700">{r.domain}</span><span className="shrink-0 font-mono text-xs tabular-nums text-slate-500">{r.searches} {r.searches === 1 ? "search" : "searches"} · best #{r.best}</span></li>
            ))}</ul>
          </section>
        )}
        {!!m.backlinks?.top.length && (
          <section className={cx(card, "p-5")}>
            <h3 className="font-semibold text-slate-900">Strongest linking sites</h3>
            <ul className="mt-3 space-y-1.5 text-sm">{m.backlinks.top.map((r) => (
              <li key={r.domain} className="flex items-center justify-between gap-3"><span className="truncate text-slate-700">{r.domain}</span><span className="shrink-0 font-mono text-xs tabular-nums text-slate-500">rank {r.rank ?? "–"} · {n(r.backlinks)} links</span></li>
            ))}</ul>
          </section>
        )}
      </div>
    </div>
  );
}

/** The whole tab: each part shows its data, its error, or what it needs. `actions` holds the app's buttons (none in the client report). */
export function VisibilityView({ extras, domain, business, actions }: {
  extras: RunExtras; domain: string; business: string;
  actions?: { google?: ReactNode; ai?: ReactNode; market?: ReactNode };
}) {
  const { gsc, ga, aiMentions, market } = extras;
  const head = (eyebrow: string, title: string, sub: string) => (
    <div className="mb-3"><p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{eyebrow}</p><h2 className="text-lg font-semibold text-slate-900">{title}</h2><p className="text-sm text-slate-500">{sub}</p></div>
  );
  return (
    <div className="space-y-8">
      <section>
        {head("Free · Google", "Google Search Console", "What people searched before they saw the site, and how often they clicked. Real data from Google, last 28 days.")}
        {gsc && "queries" in gsc ? <GscView g={gsc} /> : <Empty title={gsc ? "Search Console could not be read" : "Not connected"} action={actions?.google}>{gsc && "error" in gsc ? gsc.error : "Connect the client's Google account in Settings and pick the site's Search Console property. The next crawl reads it, and the four Search Console checks run too."}</Empty>}
      </section>
      <section>
        {head("Free · Google", "Google Analytics", "Visits, where they came from and the pages they started on. Last 28 days.")}
        {ga && "totals" in ga ? <GaView g={ga} /> : <Empty title={ga ? "Analytics could not be read" : "Not connected"} action={actions?.google}>{ga && "error" in ga ? ga.error : "Connect the same Google account in Settings and pick the GA4 property."}</Empty>}
      </section>
      <section>
        {head("OpenAI · a few cents a check", "Does ChatGPT name the business?", "Five questions a customer would ask, each answered on its own, with no hint of the business.")}
        {aiMentions ? <div className={cx(card, "p-5")}><AiMentionsView a={aiMentions} business={business || domain} />{actions?.ai && <div className="mt-4">{actions.ai}</div>}</div>
          : <Empty title="Not checked yet" action={actions?.ai}>Runs on request because each check uses OpenAI. It needs the business name in Settings and an OpenAI key in the app&apos;s Settings.</Empty>}
      </section>
      <section>
        {head("Paid data", "Backlinks and search competitors", "Links from other sites, and who ranks in the top 10 for the business's searches.")}
        {market && "provider" in market ? <MarketView m={market} domain={domain} />
          : <Empty title={market ? "The data provider returned an error" : "Not set up yet"} action={actions?.market}>{market && "error" in market ? market.error : "This part needs a paid data provider (DataForSEO, pay as you go). Once an admin adds its login, every crawl fills it in."}</Empty>}
      </section>
    </div>
  );
}
