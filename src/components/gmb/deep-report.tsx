// The deep audit report. Server-safe: no hooks. Every number comes from deepReport() or the audit's own results.
import Link from "next/link";
import { Badge, cx } from "@/components/ui";
import { CountUp, GlowCard } from "@/components/premium";
import { Icon, InlineIcon } from "@/components/icons";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { StaticRankMap } from "@/components/gmb/grid/static-map";
import { DeepKeywordMap } from "@/components/gmb/deep-map";
import { Rating, RankValue } from "@/components/gmb/business-parts";
import { toMetres } from "@/lib/gmb/grid/geo";
import { pillarLabel } from "@/lib/gmb/checks";
import type { DeepReport, FieldBiz, PlanItem, SoftSpot } from "@/lib/gmb/deep/analysis";
import type { DeepRival } from "@/lib/gmb/deep/types";
import type { GridConfig, KeywordData } from "@/lib/gmb/grid/types";
import type { AuditResults, CheckOutcome, PlaceDetails, Severity, WebsiteData } from "@/lib/gmb/types";

const n0 = (n: number) => n.toLocaleString("en-IN");
const SEV: Record<Severity, { tone: "red" | "amber" | "gray"; label: string }> = {
  critical: { tone: "red", label: "Critical" }, warning: { tone: "amber", label: "Warning" }, minor: { tone: "gray", label: "Minor" },
};
const scoreColor = (s: number | null) => (s == null ? "text-slate-400" : s >= 75 ? "text-emerald-600" : s >= 50 ? "text-amber-600" : "text-red-600");
const barColor = (s: number | null) => (s == null ? "bg-slate-200" : s >= 75 ? "bg-emerald-500" : s >= 50 ? "bg-amber-500" : "bg-red-500");

function Section({ id, n, title, text, children }: { id: string; n: number; title: string; text?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 break-inside-avoid">
      <div className="mb-3 flex items-baseline gap-3">
        <span className="font-mono text-xs font-semibold text-brand-600">{String(n).padStart(2, "0")}</span>
        <div>
          <h2 id={`${id}-h`} className="text-lg font-semibold text-slate-900">{title}</h2>
          {text && <p className="mt-0.5 text-sm text-slate-600">{text}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

const card = "rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]";

export function DeepReportView({ r, config, rivals, audit, auditHref, scanHref, notes, maps = null, print = false }: {
  r: DeepReport; config: GridConfig; rivals: DeepRival[]; audit: { results: AuditResults; checks: CheckOutcome[] } | null;
  auditHref: string | null; scanHref: string | null; notes: string;
  /** every business at every point, by keyword: turns each map into a live one you can click */
  maps?: Record<string, KeywordData> | null;
  /** the copy the PDF and Word makers open: sharp still maps and no links into the app */
  print?: boolean;
}) {
  const speed = audit?.results.speed_mobile?.ok ? audit.results.speed_mobile.data.performance : null;
  const ai = r.pillars.find((p) => p.pillar === "ai")?.score ?? null;
  const listing = audit?.results.listing?.ok ? audit.results.listing.data : null;
  const site = audit?.results.website?.ok ? audit.results.website.data : null;
  const picked = r.field.filter((b) => b.picked);
  const top = [...r.findings.slice(0, 3).map((f) => ({ title: f.title, detail: f.detail, fix: f.fix, severity: f.severity })),
    ...(audit?.checks ?? []).filter((c) => c.status === "fail" && c.severity === "critical").slice(0, 2).map((c) => ({ title: c.label, detail: c.evidence, fix: "", severity: c.severity }))];

  let n = 0;
  return (
    <div className="space-y-10">
      {/* 01 the score */}
      <Section id="score" n={++n} title="Score and grade" text="One score out of 100 from every check the audit could measure. What could not be measured is left out, never counted as zero.">
        <GlowCard className={cx(card, "p-5 sm:p-6")}>
          <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)]">
            <div className="flex items-center gap-5">
              <div className="relative grid size-32 place-items-center">
                <svg viewBox="0 0 48 48" className="absolute inset-0" aria-hidden>
                  <circle cx="24" cy="24" r="21" fill="none" strokeWidth="3.5" style={{ stroke: "var(--pgx-track)" }} />
                  {r.score != null && <circle className="pgx-ring" cx="24" cy="24" r="21" fill="none" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="132"
                    strokeDashoffset={Math.round(132 * (1 - r.score / 100))} transform="rotate(-90 24 24)" style={{ stroke: r.score >= 75 ? "#10b981" : r.score >= 50 ? "#f59e0b" : "#ef4444" }} />}
                </svg>
                <div className="text-center">
                  <p className={cx("text-3xl font-bold tabular-nums", scoreColor(r.score))}>{r.score == null ? "–" : <CountUp to={r.score} duration={1.2} />}</p>
                  <p className="text-xs text-slate-500">of 100</p>
                </div>
              </div>
              <div>
                <p className="text-sm text-slate-500">Grade</p>
                <p className={cx("text-4xl font-bold", scoreColor(r.score))}>{r.grade}</p>
                <p className="mt-1 text-xs text-slate-500">{r.coverage}% of checks measured</p>
                {r.plan.projected != null && r.score != null && r.plan.projected > r.score && (
                  <p className="mt-2 text-xs font-medium text-emerald-700"><InlineIcon name="arrowRight" /> {r.plan.projected} once the failed checks are fixed</p>
                )}
              </div>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <ul className="space-y-2" aria-label="Score by area">
                {r.pillars.map((p) => (
                  <li key={p.pillar} className="text-sm">
                    <div className="flex justify-between gap-3"><span className="text-slate-700">{p.label}</span><span className={cx("font-semibold tabular-nums", scoreColor(p.score))}>{p.score ?? "N/A"}</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={cx("h-full rounded-full", barColor(p.score))} style={{ width: `${p.score ?? 0}%` }} /></div>
                  </li>
                ))}
              </ul>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3 xl:grid-cols-2">
                <Fact k="Rating" v={r.you.rating != null ? `★ ${r.you.rating}` : "–"} />
                <Fact k="Reviews" v={r.you.reviews != null ? n0(r.you.reviews) : "–"} />
                <Fact k="Top-3 searches" v={`${r.you.sharePct}%`} />
                <Fact k="Average map rank" v={<RankValue avg={r.you.avg} />} />
                <Fact k="Mobile speed" v={speed != null ? `${speed} / 100` : "N/A"} />
                <Fact k="AI readiness" v={ai != null ? `${ai} / 100` : "N/A"} />
              </dl>
            </div>
          </div>
        </GlowCard>
      </Section>

      {/* 02 the biggest problems */}
      <Section id="issues" n={++n} title="What holds it back" text="The biggest problems first, each with the number behind it.">
        {top.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {top.map((x) => (
              <li key={x.title} className={cx(card, "p-4")}>
                <Badge tone={SEV[x.severity].tone}>{SEV[x.severity].label}</Badge>
                <p className="mt-2 font-semibold text-slate-900">{x.title}</p>
                <p className="mt-1 text-sm text-slate-600">{x.detail}</p>
                {x.fix && <p className="mt-2 text-sm text-slate-800"><b className="font-semibold">Fix:</b> {x.fix}</p>}
              </li>
            ))}
          </ul>
        ) : <p className={cx(card, "p-4 text-sm text-slate-600")}>No big problem found in what was measured.</p>}
      </Section>

      {/* 03 the rank grid of every keyword */}
      <Section id="grids" n={++n} title="Google Maps rank, keyword by keyword" text={`Each dot is a real Google Maps search from that spot: ${n0(r.searches.measured)} of ${n0(r.searches.total)} searches measured.`}>
        <div className="grid gap-4 xl:grid-cols-2">
          {r.keywords.map((k, i) => (
            <div key={k.keyword} className={cx(card, "break-inside-avoid p-4")}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">“{k.keyword}”</p>
                <p className="text-sm text-slate-600">Top 3 at <b className="text-slate-900">{k.stats.top3Pct}%</b> · average <RankValue avg={k.stats.avg} className="inline-flex" /></p>
              </div>
              {!print && maps?.[k.keyword] ? <DeepKeywordMap grid={config} data={maps[k.keyword]} keyword={k.keyword} />
                : <div id={`deep-map-${i}`}><StaticRankMap grid={config} ranks={k.ranks} hd={print} /></div>}
              <p className="mt-2 text-xs text-slate-500">
                Shown at {k.stats.visiblePct}% of points{k.stats.quickWins ? ` · ${k.stats.quickWins} points at #4–#7, close to the top 3` : ""}{k.leader && !k.leader.you ? ` · leader: ${k.leader.name}` : ""}
              </p>
            </div>
          ))}
        </div>
        {!print && scanHref && <p className="mt-3 text-sm"><Link href={scanHref} className="font-medium text-brand-700 hover:underline">Open the interactive map with every business at every point <InlineIcon name="arrowRight" /></Link></p>}
      </Section>

      {/* 04 where a push wins */}
      <Section id="win" n={++n} title="Where you can win" text="Green: you are in the top 3. Amber: a business in the top 3 there has fewer reviews than you, so a push can overtake it. Red: the top 3 are all stronger on reviews.">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {r.keywords.map((k) => {
            const count = (s: SoftSpot) => k.soft.filter((x) => x === s).length;
            return (
              <div key={k.keyword} className={cx(card, "p-4")}>
                <p className="mb-2 truncate text-sm font-semibold text-slate-900">“{k.keyword}”</p>
                <SpotGrid config={config} spots={k.soft} label={`Where you can win for ${k.keyword}`} />
                <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-slate-600">
                  <span><Dot c="#10b981" /> {count("hold")} held</span><span><Dot c="#f59e0b" /> {count("soft")} soft</span><span><Dot c="#ef4444" /> {count("hard")} hard</span>
                </p>
              </div>
            );
          })}
        </div>
      </Section>

      {/* 05 the field */}
      <Section id="field" n={++n} title="Share of the map pack" text="Every business Google showed on the grid, by how many searches it was in the top 3 across all keywords.">
        <div className={cx(card, "relative overflow-x-auto")}>
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-slate-500">
              <th className="px-4 py-2.5 font-medium">Business</th><th className="px-3 py-2.5 font-medium">Top-3 share</th>
              <th className="px-3 py-2.5 font-medium">Avg rank</th><th className="px-3 py-2.5 font-medium">Rating</th><th className="px-3 py-2.5 font-medium">Keywords</th>
            </tr></thead>
            <tbody>
              {r.field.slice(0, 15).map((b) => (
                <tr key={b.key} className={cx("border-b border-line last:border-0", b.you && "bg-brand-50/60")}>
                  <td className="px-4 py-2.5">
                    <div className="flex max-w-72 items-center gap-2.5">
                      <BizPhoto name={b.name} photo={b.photo} size={28} />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">{b.name}{b.you && <span className="ml-1.5 text-xs text-brand-700">(you)</span>}{b.target && <span className="ml-1.5 text-xs text-amber-600">★ to beat</span>}</p>
                        <p className="truncate text-xs text-slate-500">{b.category}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className={cx("h-full rounded-full", b.you ? "bg-brand-500" : "bg-slate-400")} style={{ width: `${b.sharePct}%` }} /></div>
                      <span className="tabular-nums text-slate-700">{b.sharePct}%</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5"><RankValue avg={b.avg} /></td>
                  <td className="px-3 py-2.5"><Rating rating={b.rating} reviews={b.reviews} /></td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-700">{b.keywords} of {r.keywords.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* 06 head-to-head */}
      {picked.length > 0 && (
        <Section id="h2h" n={++n} title="Head-to-head" text="Your listing and website next to the competitors you picked, as Google and their websites show them today.">
          <HeadToHead you={r.you} picked={picked} rivals={rivals} listing={listing} site={site} keywords={config.keywords} />
        </Section>
      )}

      {/* 07 reviews and categories */}
      <Section id="market" n={++n} title="Reviews and categories against the market" text="The market is every business that won a top-3 spot on the grid.">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={cx(card, "p-4")}>
            <p className="mb-3 text-sm font-semibold text-slate-900">Reviews</p>
            <dl className="grid grid-cols-3 gap-3 text-center">
              <Fact k="You" v={r.you.reviews != null ? n0(r.you.reviews) : "–"} big />
              <Fact k="Market median" v={r.market.medianReviews != null ? n0(r.market.medianReviews) : "–"} big />
              <Fact k={r.market.leader && !r.market.leader.you ? `Leader` : "Leader (you)"} v={r.market.leader?.reviews != null ? n0(r.market.leader.reviews) : "–"} big />
            </dl>
            <p className="mt-3 text-sm text-slate-600">
              {r.you.reviews != null && r.market.medianReviews != null
                ? r.you.reviews >= r.market.medianReviews ? "You have at least as many reviews as the typical top-3 business." : `${n0(Math.ceil(r.market.medianReviews - r.you.reviews))} more reviews reach the market median.`
                : "Not enough review counts were shown to compare."}
              {r.market.medianRating != null && r.you.rating != null && ` Rating ${r.you.rating} against a median of ${r.market.medianRating}.`}
            </p>
          </div>
          <div className={cx(card, "p-4")}>
            <p className="mb-3 text-sm font-semibold text-slate-900">Categories the top 3 use</p>
            {r.categories.length ? (
              <ul className="space-y-1.5 text-sm">
                {r.categories.map((c) => (
                  <li key={c.name} className="flex items-center gap-2">
                    <span className={cx("grid size-5 shrink-0 place-items-center rounded-full text-[0.6875rem]", c.yours ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500")}>{c.yours ? "✓" : "–"}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-800">{c.name}</span>
                    <span className="tabular-nums text-slate-500">{c.sharePct}% of wins</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-600">No business won a top-3 spot, so there is nothing to compare.</p>}
            <p className="mt-3 text-xs text-slate-500">✓ = on your profile. Only add a category that truly describes the business.</p>
          </div>
        </div>
      </Section>

      {/* 08 the plan */}
      <Section id="plan" n={++n} title="The fix plan" text="Ordered by the goal of this audit. Points show exactly how much the score rises when that check passes.">
        <div className="grid gap-4 lg:grid-cols-2">
          <Plan title="This week" items={r.plan.week} />
          <Plan title="This month" items={r.plan.month} />
        </div>
      </Section>

      {/* 09 the evidence */}
      <Section id="evidence" n={++n} title="Every check, with the evidence" text="What was measured for each check of the profile, reviews, website, speed and AI access.">
        <div className={cx(card, "divide-y divide-line")}>
          {(audit?.checks ?? []).filter((c) => c.pillar !== "map").map((c) => (
            <details key={c.key} className="group px-4 py-2.5">
              <summary className="flex cursor-pointer list-none items-center gap-3 text-sm">
                <span className={cx("grid size-5 shrink-0 place-items-center rounded-full text-[0.6875rem] font-bold",
                  c.status === "pass" ? "bg-emerald-100 text-emerald-700" : c.status === "fail" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-500")}>
                  {c.status === "pass" ? "✓" : c.status === "fail" ? "✕" : "–"}
                </span>
                <span className="min-w-0 flex-1 text-slate-800">{c.label}</span>
                <span className="hidden text-xs text-slate-500 sm:block">{pillarLabel(c.pillar)}</span>
                <Icon name="chevronRight" size={14} className="text-slate-400 transition-transform group-open:rotate-90" />
              </summary>
              <p className="mt-1.5 pl-8 text-sm text-slate-600">{c.evidence}</p>
            </details>
          ))}
          {!audit && <p className="p-4 text-sm text-slate-600">The audit checks are still running.</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {auditHref && <Link href={auditHref} className="font-medium text-brand-700 hover:underline">Open the full profile audit, with the fix steps for the team <InlineIcon name="arrowRight" /></Link>}
        </div>
        {notes && <p className={cx(card, "mt-4 p-4 text-sm text-slate-700")}><b className="font-semibold">Notes:</b> {notes}</p>}
        <p className="mt-4 text-xs text-slate-500">
          Not part of this audit, because they need paid data we do not invent: backlinks and domain authority, keyword search volumes, and listings on other directories.
        </p>
      </Section>
    </div>
  );
}

const Dot = ({ c }: { c: string }) => <span className="inline-block size-2 rounded-full align-middle" style={{ background: c }} />;

function Fact({ k, v, big }: { k: string; v: React.ReactNode; big?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{k}</dt>
      <dd className={cx("font-semibold tabular-nums text-slate-900", big ? "text-xl" : "text-base")}>{v}</dd>
    </div>
  );
}

const SPOT: Record<SoftSpot, string> = { hold: "#10b981", soft: "#f59e0b", hard: "#ef4444", none: "#cbd5e1" };

/** The grid's points as dots in their real layout (no map tiles), coloured by what a push can win. */
function SpotGrid({ config, spots, label }: { config: GridConfig; spots: SoftSpot[]; label: string }) {
  const c = { lat: config.lat, lng: config.lng };
  const all = [...config.points, ...config.skipped].map((p) => toMetres(c, p));
  const span = Math.max(1, ...all.map((m) => Math.max(Math.abs(m.east), Math.abs(m.north))));
  const S = 200, pad = 14, r = Math.max(4, Math.min(11, 70 / Math.sqrt(config.points.length + config.skipped.length)));
  const at = (p: { lat: number; lng: number }) => { const m = toMetres(c, p); return { x: S / 2 + (m.east / span) * (S / 2 - pad), y: S / 2 - (m.north / span) * (S / 2 - pad) }; };
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="aspect-square w-full rounded-xl bg-slate-50" role="img" aria-label={label}>
      {config.skipped.map((p, i) => { const d = at(p); return <circle key={`s${i}`} cx={d.x} cy={d.y} r={r * 0.5} fill="none" stroke="#94a3b8" strokeWidth={1} />; })}
      {config.points.map((p, i) => { const d = at(p); return <circle key={i} cx={d.x} cy={d.y} r={r} fill={SPOT[spots[i] ?? "none"]} fillOpacity={0.9} />; })}
      {config.business.lat != null && config.business.lng != null && (() => { const d = at({ lat: config.business.lat, lng: config.business.lng }); return <path d={`M${d.x} ${d.y - 7}l5 7-5 7-5-7z`} fill="#1e293b" stroke="#fff" strokeWidth={1.5} />; })()}
    </svg>
  );
}

function Plan({ title, items }: { title: string; items: PlanItem[] }) {
  return (
    <div className={cx(card, "p-4")}>
      <p className="mb-3 font-semibold text-slate-900">{title} <span className="font-normal text-slate-500">· {items.length}</span></p>
      {items.length ? (
        <ol className="space-y-3">
          {items.map((i) => (
            <li key={i.key} className="flex gap-3 text-sm">
              <span className={cx("mt-1 size-2 shrink-0 rounded-full", i.severity === "critical" ? "bg-red-500" : i.severity === "warning" ? "bg-amber-500" : "bg-slate-400")} aria-hidden />
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <p className="font-medium text-slate-900">{i.title}{i.points ? <span className="pgx-label ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">+{i.points} pts</span> : null}</p>
                {i.found && <p className="mt-0.5 text-slate-600">{i.found}</p>}
                {i.fix && <p className="mt-0.5 text-slate-800"><InlineIcon name="arrowRight" className="text-brand-700" /> {i.fix}</p>}
              </div>
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-slate-600">Nothing here.</p>}
    </div>
  );
}

type Listing = PlaceDetails;
type Site = WebsiteData;

function HeadToHead({ you, picked, rivals, listing, site, keywords }: {
  you: FieldBiz; picked: FieldBiz[]; rivals: DeepRival[]; listing: Listing | null; site: Site | null; keywords: string[];
}) {
  const of = (b: FieldBiz) => rivals.find((x) => (x.placeId && x.placeId === b.placeId) || (x.cid && x.cid === b.cid) || x.name === b.name);
  const head = `${site?.title ?? ""} ${site?.h1[0] ?? ""}`.toLowerCase();
  const yes = (v: boolean | null | undefined) => (v == null ? <span className="text-slate-400">–</span> : v ? <span className="text-emerald-600">Yes</span> : <span className="text-red-600">No</span>);
  const cols = picked.map((b) => ({ b, x: of(b) }));
  const rows: { k: string; you: React.ReactNode; them: (b: FieldBiz, x: DeepRival | undefined) => React.ReactNode }[] = [
    { k: "Rating and reviews", you: <Rating rating={you.rating} reviews={you.reviews} />, them: (b) => <Rating rating={b.rating} reviews={b.reviews} /> },
    { k: "Top-3 share of searches", you: `${you.sharePct}%`, them: (b) => `${b.sharePct}%` },
    { k: "Average map rank", you: <RankValue avg={you.avg} />, them: (b) => <RankValue avg={b.avg} /> },
    { k: "Main category", you: listing?.category || "–", them: (b, x) => x?.details?.categories[0] ?? b.category ?? "–" },
    { k: "Categories", you: listing ? listing.categories.length : "–", them: (_b, x) => x?.details ? x.details.categories.length : "–" },
    { k: "Opening hours set", you: yes(listing?.hoursSet), them: (_b, x) => yes(x?.details?.hoursSet) },
    { k: "Hours open a week", you: listing?.hoursPerWeek ?? "–", them: (_b, x) => x?.details?.hoursPerWeek ?? "–" },
    { k: "Description (characters)", you: listing ? listing.description.length : "–", them: (_b, x) => x?.details ? x.details.description : "–" },
    { k: "Attributes switched on", you: listing ? listing.attributes.filter((a) => a.on).length : "–", them: (_b, x) => x?.details ? x.details.attributes : "–" },
    { k: "Website on the profile", you: yes(listing ? !!listing.website : null), them: (_b, x) => yes(x?.details ? !!x.details.website : null) },
    { k: "Website on HTTPS", you: yes(site?.https), them: (_b, x) => yes(x?.site?.https) },
    { k: "Keywords in title or main heading", you: site ? `${keywords.filter((k) => head.includes(k.toLowerCase())).length} of ${keywords.length}` : "–", them: (_b, x) => x?.site ? `${x.site.keywordsInTitle} of ${keywords.length}` : "–" },
    { k: "LocalBusiness structured data", you: yes(site?.localBusinessSchema), them: (_b, x) => yes(x?.site?.localBusinessSchema) },
  ];
  return (
    <div className={cx(card, "relative overflow-x-auto")}>
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-line text-left align-bottom">
            <th className="min-w-44 px-4 py-3 text-xs font-medium text-slate-500" />
            <th className="bg-brand-50/60 px-3 py-3"><p className="max-w-40 truncate font-semibold text-brand-800">{you.name}</p><p className="text-xs font-normal text-brand-700">You</p></th>
            {cols.map(({ b, x }) => (
              <th key={b.key} className="px-3 py-3">
                <p className="max-w-40 truncate font-semibold text-slate-900">{b.name}</p>
                <p className="text-xs font-normal text-slate-500">{b.target ? <span className="text-amber-600">★ the one to beat</span> : "Competitor"}{x?.error ? <span title={x.error}> · partly read</span> : null}</p>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.k} className="border-b border-line last:border-0">
              <th scope="row" className="min-w-44 px-4 py-2.5 text-left font-normal text-slate-600">{row.k}</th>
              <td className="bg-brand-50/60 px-3 py-2.5 tabular-nums text-slate-900">{row.you}</td>
              {cols.map(({ b, x }) => <td key={b.key} className="px-3 py-2.5 tabular-nums text-slate-800">{row.them(b, x)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
