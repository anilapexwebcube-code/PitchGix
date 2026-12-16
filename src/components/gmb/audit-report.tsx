// The Business Profile audit report. Server component, no data loading or auth here:
// the team page and the client link both pass the rows in. `team` adds the internal fix steps.
import type { ReactNode } from "react";
import { CHECKS, GRADE, PILLARS, SEVERITY_ORDER, band, checkDef, pillarLabel, reviewsForNextStep } from "@/lib/gmb/checks";
import type { AuditResults, AuditSummary, CheckOutcome, ProfileEntry, Severity } from "@/lib/gmb/types";
import { Badge, cx } from "@/components/ui";

export type ReportAudit = {
  id: string; kind: "first" | "followup"; website: string; keywords: string[];
  profile: ProfileEntry; results: AuditResults; summary: AuditSummary | null; createdAt: Date; finishedAt: Date | null;
};
export type ReportClient = { name: string; address: string; city: string; mapsUrl: string };

const SEV: Record<Severity, { label: string; tone: "red" | "amber" | "gray" }> = {
  critical: { label: "Critical", tone: "red" }, warning: { label: "Important", tone: "amber" }, minor: { label: "Minor", tone: "gray" },
};
const day = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const time = (d: Date | string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const scoreTone = (s: number | null) => (s == null ? "text-slate-400" : s >= 75 ? "text-emerald-600" : s >= 50 ? "text-amber-600" : "text-red-600");
const barTone = (s: number | null) => (s == null ? "bg-slate-300" : s >= 75 ? "bg-emerald-500" : s >= 50 ? "bg-amber-500" : "bg-red-500");

function Section({ title, sub, children, className }: { title: string; sub?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("break-inside-avoid-page rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)] print:shadow-none", className)}>
      <h2 className="text-[17px] font-semibold text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Mark({ status }: { status: CheckOutcome["status"] }) {
  if (status === "pass") return <span className="inline-grid size-5 shrink-0 place-items-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-700" aria-label="Passed">✓</span>;
  if (status === "fail") return <span className="inline-grid size-5 shrink-0 place-items-center rounded-full bg-red-100 text-[11px] font-bold text-red-700" aria-label="Needs work">✕</span>;
  return <span className="inline-grid size-5 shrink-0 place-items-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-500" aria-label="Not measured">–</span>;
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,11rem)_1fr] gap-3 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-slate-500">{k}</dt><dd className="min-w-0 break-words text-slate-800">{children}</dd>
    </div>
  );
}

const yn = (v: string) => (v === "yes" ? "Yes" : v === "no" ? "No" : v === "na" ? "Not used" : "Not checked");
const n = (v: number | null, unit = "") => (v == null ? "Not entered" : `${v.toLocaleString("en-IN")}${unit}`);
const ms = (v: number | null) => (v == null ? "-" : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);

/** Ready-to-paste structured data built only from what the teammate entered (team view). */
function schemaFor(a: ReportAudit, c: ReportClient): string {
  const p = a.profile;
  const postcode = /\b(\d{6}|\d{5})\b/.exec(p.address || c.address)?.[1];
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: p.businessName || c.name,
    ...(a.website ? { url: a.website } : {}),
    ...(p.phone ? { telephone: p.phone } : {}),
    ...((p.address || c.address) ? { address: { "@type": "PostalAddress", streetAddress: p.address || c.address, ...(c.city ? { addressLocality: c.city } : {}), ...(postcode ? { postalCode: postcode } : {}) } } : {}),
    ...(c.mapsUrl ? { hasMap: c.mapsUrl, sameAs: [c.mapsUrl] } : {}),
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2)}\n</script>`;
}

export function AuditReport({ audit: a, client: c, previous, team, issues }: {
  audit: ReportAudit; client: ReportClient; previous?: ReportAudit | null; team?: boolean;
  /** team view: the issue rows with their controls, keyed by check */
  issues?: Record<string, ReactNode>;
}) {
  const s = a.summary;
  if (!s) return null;
  const failed = s.checks.filter((x) => x.status === "fail").sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity]);
  const measured = s.checks.filter((x) => x.status !== "na").length;
  const site = a.results.website?.ok ? a.results.website.data : null;
  const mob = a.results.speed_mobile?.ok ? a.results.speed_mobile.data : null;
  const desk = a.results.speed_desktop?.ok ? a.results.speed_desktop.data : null;
  const ai = a.results.ai?.ok ? a.results.ai.data : null;
  const p = a.profile;
  const next = reviewsForNextStep(p.stars);
  const prev = previous?.summary ? previous : null;

  return (
    <div className="space-y-5">
      {/* ---------- Score ---------- */}
      <section className="break-inside-avoid-page overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] print:shadow-none">
        <div className="grid gap-6 p-6 md:grid-cols-[auto_1fr] md:items-center">
          <div className="flex items-baseline gap-2">
            <span className={cx("font-mono text-[64px] font-semibold leading-none tracking-[-0.04em] tabular-nums", scoreTone(s.score))}>{s.score ?? "–"}</span>
            <span className="text-lg text-slate-400">/ 100</span>
            {s.score != null && <span className="ml-2 rounded-lg bg-slate-100 px-2 py-1 text-sm font-semibold text-slate-700">Grade {GRADE(s.score)}</span>}
          </div>
          <div className="min-w-0">
            <p className="text-sm text-slate-600">
              {failed.length === 0 ? "Every measured check passed." : <><b className="text-slate-900">{failed.length}</b> {failed.length === 1 ? "thing needs" : "things need"} work, <b className="text-slate-900">{failed.filter((x) => x.severity === "critical").length}</b> of them critical.</>}
              {" "}{measured} of {s.checks.length} checks measured ({s.coverage}%). Checks that could not be measured are left out of the score, not counted as zero.
            </p>
            {prev && prev.summary!.score != null && s.score != null && (
              <p className="mt-2 text-sm">
                <Delta from={prev.summary!.score} to={s.score} /> <span className="text-slate-500">since the audit of {day(prev.finishedAt ?? prev.createdAt)}</span>
              </p>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-5">
          {s.pillars.map((x) => (
            <div key={x.pillar} className="bg-surface px-4 py-3">
              <p className="text-xs text-slate-500">{pillarLabel(x.pillar)}</p>
              <p className={cx("mt-0.5 font-mono text-xl font-semibold tabular-nums", scoreTone(x.score))}>{x.score ?? "N/A"}</p>
              <div className="mt-1.5 h-1.5 rounded-full bg-[var(--pgx-track)]"><div className={cx("h-full rounded-full", barTone(x.score))} style={{ width: `${x.score ?? 0}%` }} /></div>
              <p className="mt-1 text-[11px] text-slate-500">{x.measured} of {x.total} measured</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Before / after ---------- */}
      {prev && <Compare before={prev} after={a} />}

      {/* ---------- Issues ---------- */}
      <Section title={team ? "Issues and how to fix them" : "What to fix first"}
        sub={failed.length ? "Most important first." : undefined}>
        {failed.length === 0 ? <p className="text-sm text-slate-600">No problems found in the measured checks.</p> : (
          <ol className="space-y-3">
            {failed.map((x, i) => {
              const d = checkDef(x.key)!;
              return (
                <li key={x.key} className="break-inside-avoid rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-400">{i + 1}</span>
                    <Badge tone={SEV[x.severity].tone}>{SEV[x.severity].label}</Badge>
                    <span className="text-xs text-slate-500">{pillarLabel(x.pillar)}</span>
                  </div>
                  <p className="mt-2 font-semibold text-slate-900">{x.label}</p>
                  <p className="mt-1 text-sm text-slate-700"><span className="text-slate-500">Found: </span>{x.evidence}</p>
                  <p className="mt-1 text-sm text-slate-600">{d.why}</p>
                  {team && (
                    <div className="mt-3 rounded-lg bg-surface-2 p-3">
                      <p className="text-xs font-semibold text-slate-700">How to fix</p>
                      <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-slate-700">{d.steps.map((st) => <li key={st}>{st}</li>)}</ol>
                      {issues?.[x.key]}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Section>

      {/* ---------- Profile ---------- */}
      <Section title="Google Business Profile"
        sub={p.source === "none" ? "No profile was found for this business." : `Read from the ${p.source === "dashboard" ? "owner's Business Profile dashboard" : "public Google Maps listing"} on ${day(p.readOn)}.`}>
        {p.hasProfile === "yes" ? (
          <div className="grid gap-x-8 md:grid-cols-2">
            <dl>
              <Row k="Business name">{p.businessName || "Not entered"}</Row>
              <Row k="Main category">{p.primaryCategory || "Not entered"}</Row>
              <Row k="Additional categories">{n(p.additionalCategories)}</Row>
              <Row k="Verified">{yn(p.verified)}</Row>
              <Row k="Phone">{p.phone || "None"}</Row>
              <Row k="Website link">{p.websiteLink || "None"}</Row>
              <Row k="Address">{p.address || "Not entered"}</Row>
            </dl>
            <dl>
              <Row k="Opening hours">{yn(p.hoursSet)}</Row>
              <Row k="Photos">{n(p.photos)}</Row>
              <Row k="Services listed">{n(p.services)}</Row>
              <Row k="Posts, last 30 days">{n(p.postsLast30)}</Row>
              <Row k="Booking link">{yn(p.bookingLink)}</Row>
              <Row k="Description">{p.description ? `${p.description.length} characters` : "None"}</Row>
            </dl>
          </div>
        ) : <p className="text-sm text-slate-600">Creating and verifying the profile is the first step; the checks for it are marked as not measured until then.</p>}
      </Section>

      {/* ---------- Reviews ---------- */}
      {p.hasProfile === "yes" && (
        <Section title="Reviews">
          <div className="grid gap-6 md:grid-cols-2">
            <dl>
              <Row k="Rating">{p.rating != null ? `★ ${p.rating.toFixed(1)}` : "Not entered"}</Row>
              <Row k="Reviews">{n(p.reviews)}</Row>
              <Row k="New in last 30 days">{n(p.reviewsLast30)}</Row>
              <Row k="Without a reply">{n(p.unrepliedReviews)}</Row>
            </dl>
            <div>
              {p.stars.every((x) => x != null) ? (
                <>
                  <p className="mb-2 text-sm font-medium text-slate-700">Star breakdown</p>
                  <StarBars stars={p.stars as number[]} />
                  {next && (
                    <p className="mt-3 text-sm text-slate-600">
                      For the exact average of these star counts to reach <b>{next.target.toFixed(1)}</b> (now {next.current.toFixed(2)}): <b>{next.needed}</b> more five-star review{next.needed === 1 ? "" : "s"}, if every new review is five stars.
                    </p>
                  )}
                </>
              ) : <p className="text-sm text-slate-500">Star breakdown not entered.</p>}
            </div>
          </div>
          {p.reviewInsights && <ReviewDetails i={p.reviewInsights} />}
        </Section>
      )}

      {/* ---------- Website ---------- */}
      <Section title="Website" sub={site ? `${site.finalUrl} · checked ${time(a.results.website!.at)}` : a.website ? (a.results.website && !a.results.website.ok ? `Could not be checked: ${a.results.website.error}` : "Not checked") : "No website given."}>
        {site && (
          <>
            <dl>
              <Row k="Page title">{site.title || "None"}</Row>
              <Row k="Main heading (H1)">{site.h1.length ? site.h1.slice(0, 3).join(" · ") : "None"}</Row>
              <Row k="Meta description">{site.metaDescription || "None"}</Row>
              <Row k="Secure (https)">{site.https ? "Yes" : "No"}</Row>
              <Row k="Words on home page">{site.words.toLocaleString("en-IN")}</Row>
              <Row k="Structured data">{site.schemaTypes.length ? site.schemaTypes.join(", ") : "None"}</Row>
              <Row k="Name / phone / address on page">
                {[["name", site.napName], ["phone", site.napPhone], ["postcode", site.napAddress]].map(([k, v]) => `${k}: ${v === null ? "not checked" : v ? "found" : "missing"}`).join(" · ")}
              </Row>
              <Row k="Social links">{site.socials.length ? site.socials.join(", ") : "None"}</Row>
              <Row k="Sitemap">{site.sitemapUrlCount === null ? "Not found" : `${site.sitemapUrlCount.toLocaleString("en-IN")} pages`}</Row>
            </dl>
            {site.keywordPages.length > 0 && site.sitemapUrlCount !== null && (
              <div className="mt-4">
                <p className="mb-2 text-sm font-medium text-slate-700">A page for each search term (from the sitemap)</p>
                <ul className="space-y-1 text-sm">
                  {site.keywordPages.map((k) => (
                    <li key={k.keyword} className="flex flex-wrap items-center gap-2">
                      <Mark status={k.url ? "pass" : "fail"} /><span className="font-medium text-slate-800">{k.keyword}</span>
                      <span className="break-all text-slate-500">{k.url ? new URL(k.url).pathname : "no page whose address has these words"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </Section>

      {/* ---------- Speed ---------- */}
      {(a.results.speed_mobile || a.results.speed_desktop) && (
        <Section title="Speed" sub={`Google PageSpeed Insights lab test${mob?.lighthouseVersion ? ` (Lighthouse ${mob.lighthouseVersion})` : ""}${a.results.speed_mobile ? ` · ${time(a.results.speed_mobile.at)}` : ""}. Scores change a little from run to run.`}>
          <div className="grid gap-4 md:grid-cols-2">
            {([["Mobile", mob, a.results.speed_mobile], ["Desktop", desk, a.results.speed_desktop]] as const).map(([label, d, r]) => (
              <div key={label} className="rounded-xl border border-line p-4">
                <p className="text-sm font-medium text-slate-700">{label}</p>
                {d ? (
                  <>
                    <p className={cx("mt-1 font-mono text-3xl font-semibold tabular-nums", scoreTone(d.performance))}>{d.performance ?? "–"}<span className="ml-1 text-sm font-normal text-slate-500">{d.performance != null ? band(d.performance) : ""}</span></p>
                    <dl className="mt-2">
                      <Row k="Main content (LCP)">{ms(d.lcpMs)}</Row>
                      <Row k="First paint (FCP)">{ms(d.fcpMs)}</Row>
                      <Row k="Blocking time (TBT)">{ms(d.tbtMs)}</Row>
                      <Row k="Layout shift (CLS)">{d.cls == null ? "-" : d.cls.toFixed(3)}</Row>
                      <Row k="SEO / Best practices">{`${d.seo ?? "-"} / ${d.bestPractices ?? "-"}`}</Row>
                    </dl>
                  </>
                ) : <p className="mt-1 text-sm text-slate-500">{r && !r.ok ? `Not measured: ${r.error}` : "Not measured"}</p>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* ---------- AI ---------- */}
      {a.results.ai && (
        <Section title="Can AI assistants and search engines read the site?"
          sub={ai ? `robots.txt ${ai.robotsTxtFound ? "found" : "not found (everything allowed)"} · home page loaded with each crawler's name · ${time(a.results.ai.at)}` : `Not measured: ${a.results.ai.ok ? "" : a.results.ai.error}`}>
          {ai && (
            <ul className="divide-y divide-line text-sm">
              {ai.crawlers.map((x) => (
                <li key={x.name} className="flex flex-wrap items-center gap-3 py-2">
                  <Mark status={x.canRead ? "pass" : "fail"} />
                  <span className="w-40 font-medium text-slate-800">{x.name}</span>
                  <span className="text-slate-500">{x.note}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {team && (
        <Section title="Structured data to start from" sub="Built only from the details entered above. Check the address parts and add opening hours before it goes on the site.">
          <pre className="overflow-x-auto rounded-xl bg-surface-2 p-4 text-xs leading-relaxed text-slate-800">{schemaFor(a, c)}</pre>
        </Section>
      )}

      {/* ---------- Every check ---------- */}
      <Section title="Every check" sub="The result of each check and what it was based on.">
        {PILLARS.map((pl) => (
          <div key={pl.key} className="mb-4 break-inside-avoid last:mb-0">
            <p className="mb-1 text-sm font-semibold text-slate-700">{pl.label}</p>
            <ul className="divide-y divide-line">
              {s.checks.filter((x) => x.pillar === pl.key).map((x) => (
                <li key={x.key} className="flex items-start gap-3 py-2 text-sm">
                  <Mark status={x.status} />
                  <span className="min-w-0 flex-1"><span className="text-slate-800">{x.label}</span><span className="block text-xs text-slate-500">{x.evidence}</span></span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      <Section title="How this audit works">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600">
          <li>Profile details were read by our team from {p.source === "dashboard" ? "the owner's Business Profile dashboard" : p.source === "maps" ? "the public Google Maps listing" : "Google Maps (no profile found)"} on {day(p.readOn)}.</li>
          <li>The website, sitemap and robots.txt were loaded by our server at the times shown. AI crawler access was tested by loading the home page with each crawler&apos;s name and reading robots.txt.</li>
          <li>Speed comes from Google PageSpeed Insights (a lab test on a simulated phone and desktop).</li>
          <li>Each section scores the checks that could be measured: critical checks count 3 points, important 2, minor 1. The total weighs {PILLARS.map((x) => `${x.label} ${x.weight}%`).join(", ")}. These weights are our own.</li>
          <li>Nothing in this report is estimated. A check without data is shown as not measured.</li>
        </ul>
      </Section>
    </div>
  );
}

/** What the browser extension read from the public reviews, and the bad reviews still waiting for an answer. */
function ReviewDetails({ i }: { i: NonNullable<ReportAudit["profile"]["reviewInsights"]> }) {
  const pct = i.read ? Math.round((i.replied / i.read) * 100) : 0;
  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="text-sm font-medium text-slate-700">From the public Google reviews</p>
      <p className="text-xs text-slate-500">
        {i.complete ? `All ${i.total} reviews read` : `${i.read} of ${i.total} reviews read${i.sortedNewest ? ", newest first" : ""}`} on {new Date(i.readAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}. Times are Google&apos;s own labels (&quot;2 weeks ago&quot;).
      </p>
      <dl className="mt-2 grid gap-x-6 md:grid-cols-2">
        <Row k="Owner replied">{`${i.replied} of ${i.read} (${pct}%)`}</Row>
        <Row k="Newest review">{i.newestAgo || "Not known"}</Row>
        <Row k="New in last 30 days">{i.last30 ?? "Not known"}</Row>
        <Row k="New in last 90 days">{i.last90 ?? "Not known"}</Row>
      </dl>
      {i.toAnswer.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium text-slate-700">
            1–2 star reviews without a reply ({i.negativeUnreplied}{i.negativeUnreplied > i.toAnswer.length ? `, newest ${i.toAnswer.length} shown` : ""})
          </p>
          <ul className="space-y-2">
            {i.toAnswer.map((r, k) => (
              <li key={k} className="break-inside-avoid rounded-xl border border-line p-3 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 text-slate-900"><b>{r.author || "Google user"}</b><span className="text-amber-600">{"★".repeat(r.stars)}</span><span className="text-xs text-slate-500">{r.ago}</span></p>
                {r.text ? <p className="mt-1 text-slate-600">{r.text}</p> : <p className="mt-1 text-xs text-slate-500">Rating only, no text.</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Delta({ from, to }: { from: number; to: number }) {
  const d = to - from;
  return <b className={d > 0 ? "text-emerald-700" : d < 0 ? "text-red-700" : "text-slate-700"}>{d > 0 ? `▲ +${d}` : d < 0 ? `▼ ${d}` : "No change"} points</b>;
}

function StarBars({ stars }: { stars: number[] }) {
  const total = stars.reduce((s, x) => s + x, 0) || 1;
  return (
    <ul className="space-y-1">
      {stars.map((c, i) => (
        <li key={i} className="grid grid-cols-[3.5rem_1fr_5rem] items-center gap-2 text-xs text-slate-600">
          <span>{5 - i} stars</span>
          <span className="h-2 rounded-full bg-[var(--pgx-track)]"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${(c / total) * 100}%` }} /></span>
          <span className="text-right tabular-nums">{c.toLocaleString("en-IN")} ({Math.round((c / total) * 100)}%)</span>
        </li>
      ))}
    </ul>
  );
}

/** Before / after: scores, checks fixed, new problems, and the key numbers side by side. */
function Compare({ before, after }: { before: ReportAudit; after: ReportAudit }) {
  const b = before.summary!, a = after.summary!;
  const was = new Map(b.checks.map((x) => [x.key, x.status]));
  const fixed = a.checks.filter((x) => x.status === "pass" && was.get(x.key) === "fail");
  const broke = a.checks.filter((x) => x.status === "fail" && was.get(x.key) === "pass");
  const still = a.checks.filter((x) => x.status === "fail" && was.get(x.key) === "fail");
  const bm = before.results.speed_mobile?.ok ? before.results.speed_mobile.data : null;
  const am = after.results.speed_mobile?.ok ? after.results.speed_mobile.data : null;
  const rows: [string, string | number | null, string | number | null][] = [
    ["Overall score", b.score, a.score],
    ...a.pillars.map((p) => [pillarLabel(p.pillar), b.pillars.find((x) => x.pillar === p.pillar)?.score ?? null, p.score] as [string, number | null, number | null]),
    ["Rating", before.profile.rating?.toFixed(1) ?? null, after.profile.rating?.toFixed(1) ?? null],
    ["Number of reviews", before.profile.reviews, after.profile.reviews],
    ["Photos", before.profile.photos, after.profile.photos],
    ["Mobile speed", bm?.performance ?? null, am?.performance ?? null],
  ];
  return (
    <Section title="Before and after" sub={`${day(before.finishedAt ?? before.createdAt)} compared with ${day(after.finishedAt ?? after.createdAt)}`}>
      <div className="grid gap-6 lg:grid-cols-2">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Measure</th><th className="pb-2 text-right font-medium">Before</th><th className="pb-2 text-right font-medium">Now</th></tr></thead>
          <tbody>
            {rows.map(([k, x, y]) => (
              <tr key={k} className="border-t border-line">
                <td className="py-1.5 text-slate-700">{k}</td>
                <td className="py-1.5 text-right font-mono tabular-nums text-slate-500">{x ?? "–"}</td>
                <td className="py-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">{y ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-4 text-sm">
          <CheckList title={`Fixed (${fixed.length})`} items={fixed} tone="text-emerald-700" />
          <CheckList title={`Still to fix (${still.length})`} items={still} tone="text-amber-700" />
          {broke.length > 0 && <CheckList title={`New problems (${broke.length})`} items={broke} tone="text-red-700" />}
        </div>
      </div>
    </Section>
  );
}

function CheckList({ title, items, tone }: { title: string; items: CheckOutcome[]; tone: string }) {
  return (
    <div>
      <p className={cx("font-semibold", tone)}>{title}</p>
      {items.length ? <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">{items.map((x) => <li key={x.key}>{x.label}</li>)}</ul> : <p className="mt-1 text-slate-500">None</p>}
    </div>
  );
}

export const CHECK_COUNT = CHECKS.length;
