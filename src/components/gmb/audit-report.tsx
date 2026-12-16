// The Business Profile audit report. Server component, no data loading or auth here: the team
// page, the client link and the PDF all pass the rows in. `team` adds the fix steps and issue controls.
// Layout uses sm: breakpoints only, so the A4 PDF (about 720 CSS px wide) gets the same layout as a screen.
import type { ReactNode } from "react";
import {
  CHECKS, GRADE, PILLARS, SEVERITY_ORDER, band, checkCode, checkDef, gainIfFixed, mergedProfile, pillarLabel, ratingSteps, scoreIfFixed,
} from "@/lib/gmb/checks";
import { benchmark, gridStats, type Benchmark, type GridStats } from "@/lib/gmb/visibility";
import type { AuditResults, AuditSummary, CheckOutcome, GridData, MapResult, PlaceDetails, ProfileEntry, RankData, Severity, StepResult, WebsiteData } from "@/lib/gmb/types";
import { cx } from "@/components/ui";
import { GridMap, rankColor } from "./report-map";

export type ReportAudit = {
  id: string; kind: "first" | "followup"; website: string; keywords: string[];
  profile: ProfileEntry; results: AuditResults; summary: AuditSummary | null; createdAt: Date; finishedAt: Date | null;
};
export type ReportClient = { name: string; address: string; city: string; mapsUrl: string };

// ---------- small helpers ----------

const TZ = "Asia/Kolkata";
const day = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
const shortDay = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: TZ });
const time = (d: Date | string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ });
const fmt = (v: number | null | undefined, digits = 0) => (v == null ? "–" : v.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits }));
const ok = <T,>(r: StepResult<T> | undefined): T | null => (r?.ok ? r.data : null);
const ms = (v: number | null) => (v == null ? "–" : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const posLabel = (p: number | null) => (p == null ? "20+" : `#${p}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

const tone = (s: number | null) => (s == null ? "gray" : s >= 75 ? "good" : s >= 50 ? "ok" : "poor") as "gray" | "good" | "ok" | "poor";
const TONE = {
  good: { text: "text-emerald-700", bar: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-800 ring-emerald-200", label: "Good" },
  ok: { text: "text-amber-700", bar: "bg-amber-500", chip: "bg-amber-50 text-amber-800 ring-amber-200", label: "Needs work" },
  poor: { text: "text-red-700", bar: "bg-red-500", chip: "bg-red-50 text-red-800 ring-red-200", label: "Weak" },
  gray: { text: "text-slate-400", bar: "bg-slate-300", chip: "bg-slate-100 text-slate-600 ring-slate-200", label: "Not measured" },
};
const SEV: Record<Severity, { label: string; cls: string }> = {
  critical: { label: "Critical", cls: "bg-red-600 text-white" },
  warning: { label: "Important", cls: "bg-amber-500 text-white" },
  minor: { label: "Minor", cls: "bg-slate-500 text-white" },
};
const OWNER = { team: "Our team", client: "You (the owner)", both: "Together" } as const;

function Icon({ kind, className }: { kind: "pass" | "fail" | "na"; className?: string }) {
  const base = cx("inline-grid size-5 shrink-0 place-items-center rounded-full", className);
  if (kind === "pass") return <span className={cx(base, "bg-emerald-100 text-emerald-700")} aria-label="Done"><svg viewBox="0 0 16 16" className="size-3" aria-hidden><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>;
  if (kind === "fail") return <span className={cx(base, "bg-red-100 text-red-700")} aria-label="Needs work"><svg viewBox="0 0 16 16" className="size-3" aria-hidden><path d="M4.5 4.5l7 7m0-7l-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg></span>;
  return <span className={cx(base, "bg-slate-100 text-slate-400")} aria-label="Not measured"><svg viewBox="0 0 16 16" className="size-3" aria-hidden><path d="M4.5 8h7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg></span>;
}

function Star({ className }: { className?: string }) {
  return <svg viewBox="0 0 20 20" className={cx("inline-block size-3.5 fill-amber-400", className)} aria-hidden><path d="M10 1.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L10 14.9l-5.2 2.8 1-5.9L1.5 7.7l5.9-.8z" /></svg>;
}

function Section({ n, title, sub, children, newPage, keep }: { n: string; title: string; sub?: ReactNode; children: ReactNode; newPage?: boolean; keep?: boolean }) {
  return (
    <section className={cx("rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)] sm:p-6 print:rounded-none print:border-0 print:p-0 print:shadow-none", newPage && "print:break-before-page", keep && "print:break-inside-avoid")}>
      <header className="break-after-avoid">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">{n}</p>
        <h2 className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em] text-slate-900">{title}</h2>
        {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
      </header>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Block({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx("break-inside-avoid rounded-xl border border-line bg-surface p-4", className)}>
      {title && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>}
      {children}
    </div>
  );
}

function Stat({ label, value, note, className }: { label: string; value: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <div className={cx("break-inside-avoid rounded-xl border border-line bg-surface-2 px-3.5 py-3", className)}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 font-mono text-[22px] font-semibold leading-none tabular-nums text-slate-900">{value}</p>
      {note && <p className="mt-1.5 text-xs text-slate-500">{note}</p>}
    </div>
  );
}

function Row({ k, children, status }: { k: string; children: ReactNode; status?: "pass" | "fail" | "na" }) {
  return (
    <div className="grid grid-cols-[1.25rem_minmax(0,9.5rem)_1fr] items-start gap-2.5 border-b border-line py-2 text-sm last:border-0">
      <span className="pt-px">{status ? <Icon kind={status} className="size-[18px]" /> : null}</span>
      <dt className="text-slate-500">{k}</dt>
      <dd className="min-w-0 break-words text-slate-800">{children}</dd>
    </div>
  );
}

function Bar({ value, className }: { value: number | null; className?: string }) {
  const w = value == null ? 0 : Math.max(0, Math.min(100, value));
  return <div className="h-1.5 rounded-full bg-[var(--pgx-track)]"><div className={cx("h-full rounded-full", className)} style={{ width: `${w}%` }} /></div>;
}

function ScoreRing({ score, size = 132 }: { score: number | null; size?: number }) {
  const r = 52, c = 2 * Math.PI * r;
  const v = score ?? 0;
  const color = score == null ? "#94a3b8" : score >= 75 ? "#34d399" : score >= 50 ? "#fbbf24" : "#f87171";
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className="font-sans" aria-label={score == null ? "No score" : `Score ${score} out of 100`} role="img">
      <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(255 255 255 / .14)" strokeWidth="10" />
      <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 60 60)" />
      <text x="60" y="56" textAnchor="middle" fontSize="34" fontWeight="700" fill="#fff">{score ?? "–"}</text>
      <text x="60" y="78" textAnchor="middle" fontSize="11" fill="rgb(255 255 255 / .7)">out of 100</text>
    </svg>
  );
}

// ---------- structured data to paste on the website ----------

function to24(h: number, m: number, ap: string) {
  let hh = h % 12;
  if (/pm/i.test(ap)) hh += 12;
  return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Google's "9:30 AM–8 PM" (or "Open 24 hours") as schema.org opening hours. */
function openingHours(l: PlaceDetails | null) {
  if (!l || l.hours.length !== 7) return undefined;
  const out: { "@type": string; dayOfWeek: string; opens: string; closes: string }[] = [];
  for (const d of l.hours) {
    if (/open 24 hours/i.test(d.text)) { out.push({ "@type": "OpeningHoursSpecification", dayOfWeek: d.day, opens: "00:00", closes: "23:59" }); continue; }
    for (const part of d.text.split(",")) {
      const m = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*[–-]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(part);
      if (!m) continue;
      const closeAp = m[6];
      out.push({ "@type": "OpeningHoursSpecification", dayOfWeek: d.day, opens: to24(+m[1], +(m[2] ?? 0), m[3] ?? closeAp), closes: to24(+m[4], +(m[5] ?? 0), closeAp) });
    }
  }
  if (!out.length) return undefined;
  // one entry per distinct opening time, listing its days
  const groups = new Map<string, { "@type": string; dayOfWeek: string[]; opens: string; closes: string }>();
  for (const o of out) {
    const k = `${o.opens}-${o.closes}`;
    const g = groups.get(k);
    if (g) g.dayOfWeek.push(o.dayOfWeek);
    else groups.set(k, { "@type": "OpeningHoursSpecification", dayOfWeek: [o.dayOfWeek], opens: o.opens, closes: o.closes });
  }
  return [...groups.values()];
}

/** At most `max` characters, cut after a whole sentence (or else a whole word). */
function shortText(t: string, max: number) {
  const s = t.trim().replace(/\s+/g, " ");
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const end = cut.lastIndexOf(". ");
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

function schemaFor(a: ReportAudit, c: ReportClient, p: ProfileEntry, l: PlaceDetails | null, mapsUrl: string): string {
  const site = ok(a.results.website);
  const address = p.address || c.address;
  const postcode = /\b(\d{6}|\d{5})\b/.exec(address)?.[1];
  const sameAs = [...new Set([mapsUrl, ...(site?.schemaSameAs ?? []).filter((u) => /^https?:\/\//.test(u))].filter(Boolean))];
  const hours = openingHours(l);
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: p.businessName || c.name,
    ...(p.description ? { description: shortText(p.description, 300) } : {}),
    ...(a.website ? { url: a.website } : {}),
    ...(p.phone ? { telephone: p.phone } : {}),
    ...(address ? { address: { "@type": "PostalAddress", streetAddress: address, ...(c.city ? { addressLocality: c.city } : {}), ...(postcode ? { postalCode: postcode } : {}), addressCountry: "IN" } } : {}),
    ...(l?.lat != null && l.lng != null ? { geo: { "@type": "GeoCoordinates", latitude: l.lat, longitude: l.lng } } : {}),
    ...(hours ? { openingHoursSpecification: hours } : {}),
    ...(mapsUrl ? { hasMap: mapsUrl } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
  // arrays of plain values (days, links) on one line, so the block stays short
  const json = JSON.stringify(data, null, 2).replace(/\[\n\s+((?:"[^"\n]*",?\n\s+)+)\]/g, (_m, inner: string) => `[${inner.trim().split(/,?\n\s+/).join(", ")}]`);
  return `<script type="application/ld+json">\n${json}\n</script>`;
}

// ---------- the report ----------

/** The basics every owner should have, in the order a customer meets them. */
const GLANCE = ["verified", "hours", "description", "phone", "website_link", "photos", "rating", "reviews_replied", "map_top3", "local_schema", "speed_mobile", "ai_access"];

function headline(name: string, s: AuditSummary, failed: CheckOutcome[]): string {
  if (s.score == null) return `Not enough was measured to score ${name} yet.`;
  const scored = s.pillars.filter((x) => x.score != null);
  const best = [...scored].sort((x, y) => y.score! - x.score!)[0];
  const worst = [...scored].sort((x, y) => x.score! - y.score!)[0];
  const top = [...failed].sort((x, y) => gainIfFixed(s, y.key) - gainIfFixed(s, x.key))[0];
  const parts = [`${name} scores ${s.score} out of 100 (grade ${GRADE(s.score)}).`];
  if (best && worst && best.pillar !== worst.pillar) parts.push(`Strongest area: ${pillarLabel(best.pillar)} (${best.score}). Weakest: ${pillarLabel(worst.pillar)} (${worst.score}).`);
  if (top) {
    const g = gainIfFixed(s, top.key);
    parts.push(`The biggest single gain is "${top.label}"${g > 0 ? `, worth ${g} ${g === 1 ? "point" : "points"}` : ""}.`);
  }
  return parts.join(" ");
}

export function AuditReport({ audit: a, client: c, previous, team, issues, preparedBy }: {
  audit: ReportAudit; client: ReportClient; previous?: ReportAudit | null; team?: boolean;
  /** team view: the issue rows with their controls, keyed by check */
  issues?: Record<string, ReactNode>;
  preparedBy?: string;
}) {
  const s = a.summary;
  if (!s) return null;
  const p = mergedProfile(a.profile, a.results);
  const listing = ok(a.results.listing);
  const rank = ok(a.results.rank);
  const grid = ok(a.results.grid);
  const site = ok(a.results.website);
  const mob = ok(a.results.speed_mobile);
  const desk = ok(a.results.speed_desktop);
  const ai = ok(a.results.ai);
  const gs = grid ? gridStats(grid) : null;
  const main = rank?.keywords[0] ?? null;
  const bench = main ? benchmark(main, null) : null;
  const mapsUrl = c.mapsUrl || listing?.mapsUrl || "";
  const name = p.businessName || c.name;
  const status = new Map(s.checks.map((x) => [x.key, x]));
  const failed = s.checks.filter((x) => x.status === "fail")
    .sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity] || gainIfFixed(s, y.key) - gainIfFixed(s, x.key));
  const passed = s.checks.filter((x) => x.status === "pass").sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity]);
  const measured = s.checks.filter((x) => x.status !== "na").length;
  const prev = previous?.summary ? previous : null;
  const done = new Date(a.finishedAt ?? a.createdAt);
  const aiReady = ai ? Math.round((ai.crawlers.filter((x) => x.canRead).length / ai.crawlers.length) * 100) : null;

  const kpis: { label: string; value: ReactNode; note: string }[] = [
    { label: "Rating", value: p.rating != null ? <span className="inline-flex items-center gap-1">{p.rating.toFixed(1)}<Star className="size-4" /></span> : "–", note: p.rating != null ? "On Google Maps" : "Not read" },
    { label: "Reviews", value: fmt(p.reviews), note: bench?.avgReviews != null ? `Others here: ${fmt(bench.avgReviews)} on average` : "On Google" },
    { label: "Rank at address", value: main ? posLabel(main.position) : "–", note: main ? `"${main.keyword}"` : "Not measured" },
    { label: "Map share", value: gs ? `${fmt(gs.solv, 1)}%` : "–", note: gs ? `Top 3 at ${gs.top3} of ${gs.measured} points` : "Not measured" },
    { label: "Mobile speed", value: mob?.performance ?? "–", note: mob?.performance != null ? band(mob.performance) : "Not measured" },
    { label: "AI ready", value: aiReady != null ? `${aiReady}%` : "–", note: ai ? `${ai.crawlers.filter((x) => x.canRead).length} of ${ai.crawlers.length} crawlers can read` : "Not measured" },
  ];

  const week = failed.filter((x) => checkDef(x.key)?.when === "week");
  const month = failed.filter((x) => checkDef(x.key)?.when === "month");
  const afterWeek = scoreIfFixed(s, week.map((x) => x.key));
  const afterAll = scoreIfFixed(s, failed.map((x) => x.key));
  const due = (days: number) => shortDay(new Date(done.getTime() + days * 86_400_000));
  const toc: [string, string][] = ([
    ["glance", "At a glance"], ["fix", team ? "Issues and how to fix them" : "Fix these first"], prev ? ["compare", "What changed since the last audit"] : null,
    ["profile", "Your Google Business Profile"], p.hasProfile === "yes" ? ["reviews", "Reviews"] : null, ["market", "You and the businesses next to you"],
    ["rank", "Rank at your own address"], ["grid", "How far your visibility reaches"], ["website", "Your website"], ["speed", "Website speed"],
    ["ai", "AI assistants"], ["plan", "Your action plan"], ["method", "How this audit works"], ["all", "Every check"],
  ] as ([string, string] | null)[]).filter((x): x is [string, string] => !!x);
  const no = (key: string) => String(toc.findIndex(([k]) => k === key) + 1).padStart(2, "0");

  return (
    <div className="space-y-5 [print-color-adjust:exact] print:space-y-8">
      {/* ---------- Cover ---------- */}
      <section className="overflow-hidden rounded-3xl text-white print:flex print:min-h-[1080px] print:break-after-page print:flex-col print:rounded-2xl"
        style={{ background: "radial-gradient(120% 140% at 100% 0%, #0e7490 0%, rgb(14 116 144 / 0) 55%), linear-gradient(150deg, #0a1730 0%, #0c2a52 55%, #0b3a5e 100%)" }}>
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/70">
            <span className="font-mono font-semibold uppercase tracking-[0.18em] text-cyan-200">Local SEO audit{a.kind === "followup" ? " · progress" : ""}</span>
            <span>{day(done)}{preparedBy ? ` · Prepared by ${preparedBy}` : ""}</span>
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center">
            <div className="min-w-0">
              <h1 className="text-[30px] font-bold leading-tight tracking-[-0.02em] sm:text-[34px]">{name}</h1>
              {(p.address || c.address) && <p className="mt-1.5 text-sm text-white/75">{p.address || c.address}</p>}
              {p.primaryCategory && <p className="mt-1 text-sm text-white/75">{p.primaryCategory}{p.additionalCategories ? ` + ${plural(p.additionalCategories, "more category", "more categories")}` : ""}</p>}
              {a.keywords.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {a.keywords.map((k) => <span key={k} className="rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-white ring-1 ring-white/20">{k}</span>)}
                </div>
              )}
            </div>
            <div className="flex items-center gap-4">
              <ScoreRing score={s.score} />
              <div>
                {s.score != null && <p className="text-2xl font-bold">Grade {GRADE(s.score)}</p>}
                {prev?.summary?.score != null && s.score != null && (
                  <p className="mt-1 text-sm text-white/80"><DeltaText d={s.score - prev.summary.score} /> since {shortDay(prev.finishedAt ?? prev.createdAt)}</p>
                )}
                <p className="mt-1 text-xs text-white/60">{measured} of {s.checks.length} checks measured · {s.coverage}% coverage</p>
              </div>
            </div>
          </div>
          <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-white/90">{headline(name, s, failed)}</p>
        </div>
        <div className="hidden px-8 pb-8 print:block print:flex-1">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-200">Inside this report</p>
          <ol className="mt-3 grid grid-cols-2 gap-x-8 text-sm">
            {toc.map(([k, label], i) => (
              <li key={k} className="flex gap-3 border-b border-white/12 py-2"><span className="font-mono text-white/50">{String(i + 1).padStart(2, "0")}</span><span className="text-white/90">{label}</span></li>
            ))}
          </ol>
          <div className="mt-8 grid grid-cols-3 gap-3">
            {PILLARS.map((pl) => {
              const x = s.pillars.find((y) => y.pillar === pl.key);
              return (
                <div key={pl.key} className="rounded-xl bg-white/6 p-3 ring-1 ring-white/12">
                  <p className="text-xs text-white/60">{pl.label}</p>
                  <p className="mt-1 font-mono text-xl font-semibold">{x?.score ?? "–"}</p>
                  <div className="mt-1.5 h-1 rounded-full bg-white/15"><div className="h-full rounded-full bg-cyan-300" style={{ width: `${x?.score ?? 0}%` }} /></div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px bg-white/10 sm:grid-cols-3">
          {kpis.map((k) => (
            <div key={k.label} className="bg-[#0b2446]/60 px-5 py-4">
              <p className="text-[11px] font-medium uppercase tracking-wide text-white/60">{k.label}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{k.value}</p>
              <p className="mt-0.5 truncate text-xs text-white/60">{k.note}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- At a glance ---------- */}
      <Section n={no("glance")} title="At a glance" sub="The basics every local business should have, and how each part of the audit scored.">
        <div className="grid gap-5 sm:grid-cols-[1fr_1.15fr]">
          <Block title={`Basics: ${GLANCE.filter((k) => status.get(k)?.status === "pass").length} of ${GLANCE.filter((k) => status.get(k) && status.get(k)!.status !== "na").length} done`}>
            <ul className="space-y-1.5">
              {GLANCE.map((k) => status.get(k)).filter((x): x is CheckOutcome => !!x).map((x) => (
                <li key={x.key} className="flex items-start gap-2.5 text-sm">
                  <Icon kind={x.status} />
                  <span className="min-w-0"><span className={x.status === "na" ? "text-slate-500" : "text-slate-800"}>{x.label}</span>
                    {x.status === "na" && <span className="text-xs text-slate-400"> · not measured</span>}</span>
                </li>
              ))}
            </ul>
          </Block>
          <div className="grid grid-cols-2 gap-3">
            {PILLARS.map((pl) => {
              const x = s.pillars.find((y) => y.pillar === pl.key);
              const t = TONE[tone(x?.score ?? null)];
              return (
                <div key={pl.key} className="break-inside-avoid rounded-xl border border-line bg-surface-2 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-600">{pl.label}</p>
                    <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1", t.chip)}>{t.label}</span>
                  </div>
                  <p className={cx("mt-1.5 font-mono text-2xl font-semibold tabular-nums", t.text)}>{x?.score ?? "–"}</p>
                  <Bar value={x?.score ?? null} className={t.bar} />
                  <p className="mt-1.5 text-[11px] text-slate-500">{x ? `${x.measured} of ${x.total} checks measured` : "Not in this audit"} · weight {pl.weight}%</p>
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Block title="Working in your favour">
            {passed.length ? (
              <ul className="space-y-1.5 text-sm">{passed.slice(0, 6).map((x) => <li key={x.key} className="flex gap-2.5"><Icon kind="pass" /><span><span className="text-slate-800">{x.label}</span><span className="block text-xs text-slate-500">{x.evidence}</span></span></li>)}</ul>
            ) : <p className="text-sm text-slate-500">Nothing measured passed yet.</p>}
          </Block>
          <Block title="Holding you back">
            {failed.length ? (
              <ul className="space-y-1.5 text-sm">{failed.slice(0, 6).map((x) => <li key={x.key} className="flex gap-2.5"><Icon kind="fail" /><span><span className="text-slate-800">{x.label}</span><span className="block text-xs text-slate-500">{x.evidence}</span></span></li>)}</ul>
            ) : <p className="text-sm text-slate-500">No problems found in the measured checks.</p>}
          </Block>
        </div>
      </Section>

      {/* ---------- Fix first ---------- */}
      <Section n={no("fix")} newPage title={team ? "Issues and how to fix them" : "Fix these first"}
        sub={failed.length ? `${plural(failed.length, "problem")} found, most important first. "+ points" is exactly how much the score rises when that one item is fixed.` : undefined}>
        {failed.length === 0 ? <p className="text-sm text-slate-600">No problems found in the measured checks.</p> : (
          <ol className="space-y-3">
            {(team ? failed : failed.slice(0, 8)).map((x) => {
              const d = checkDef(x.key)!;
              const g = gainIfFixed(s, x.key);
              return (
                <li key={x.key} className="break-inside-avoid rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">{checkCode(x.key)}</span>
                    <span className={cx("rounded-md px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide", SEV[x.severity].cls)}>{SEV[x.severity].label}</span>
                    <span className="text-xs text-slate-500">{pillarLabel(x.pillar)} · {OWNER[d.owner]}</span>
                    {g > 0 && <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">+{g} {g === 1 ? "point" : "points"}</span>}
                  </div>
                  <p className="mt-2 font-semibold text-slate-900">{x.label}</p>
                  <p className="mt-1 text-sm text-slate-700"><span className="font-medium text-slate-500">Found: </span>{x.evidence}</p>
                  <p className="mt-1 text-sm text-slate-600">{d.why}</p>
                  {team ? (
                    <div className="mt-3 rounded-lg bg-surface-2 p-3">
                      <p className="text-xs font-semibold text-slate-700">How to fix</p>
                      <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-slate-700">{d.steps.map((st) => <li key={st}>{st}</li>)}</ol>
                      {issues?.[x.key]}
                    </div>
                  ) : <p className="mt-2 text-sm text-slate-800"><span className="font-semibold text-brand-700">Fix: </span>{d.steps[0]}</p>}
                </li>
              );
            })}
          </ol>
        )}
        {!team && failed.length > 8 && <p className="mt-3 text-sm text-slate-500">{plural(failed.length - 8, "more item")} in the action plan below.</p>}
      </Section>

      {/* ---------- Before / after ---------- */}
      {prev && <Compare n={no("compare")} before={prev} after={a} />}

      {/* ---------- Business Profile ---------- */}
      <Section n={no("profile")} newPage title="Your Google Business Profile"
        sub={p.hasProfile !== "yes" ? "No profile was found for this business." : `Read from ${a.profile.source === "dashboard" ? "the owner's Business Profile dashboard" : "the public Google Maps listing"} on ${day(a.profile.readOn)}${listing ? `, and from Google Maps when the audit ran (${time(a.results.listing!.at)})` : ""}.`}>
        {p.hasProfile === "yes" ? <ProfileSection p={p} l={listing} status={status} keywords={a.keywords} website={a.website} /> : (
          <p className="text-sm text-slate-600">Creating and verifying the profile is the first step. Its checks are marked as not measured until then.</p>
        )}
      </Section>

      {/* ---------- Reviews ---------- */}
      {p.hasProfile === "yes" && <ReviewsSection n={no("reviews")} p={p} bench={bench} />}

      {/* ---------- Competitors ---------- */}
      <Section n={no("market")} title="You and the businesses Google shows next to you"
        sub={main ? `Google Maps results for "${main.keyword}", searched from your address on ${time(a.results.rank!.at)}.` : undefined}>
        {main && bench ? <MarketSection k={main} b={bench} p={p} l={listing} /> : <NotMeasured r={a.results.rank} what="The comparison needs a search term and the listing's location." />}
      </Section>

      {/* ---------- Rank at the address ---------- */}
      <Section n={no("rank")} keep title="Where you rank at your own address"
        sub={rank ? "A search from the business address itself, one per search term. If you are not here, Google does not yet connect you with that search." : undefined}>
        {rank ? (
          <div className="grid gap-3 sm:grid-cols-3">
            {rank.keywords.map((k) => (
              <div key={k.keyword} className="break-inside-avoid rounded-xl border border-line p-4">
                <p className="truncate text-sm font-medium text-slate-700">&ldquo;{k.keyword}&rdquo;</p>
                <p className="mt-1 font-mono text-4xl font-semibold tabular-nums" style={{ color: rankColor(k.position).fill }}>{posLabel(k.position)}</p>
                <p className="text-xs text-slate-500">{k.position == null ? "Not in the top 20" : k.position <= 3 ? "In the top 3" : `${k.position - 3} below the top 3`}</p>
                <ol className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
                  {k.results.slice(0, 3).map((r, i) => (
                    <li key={i} className={cx("flex gap-2", r.you && "font-semibold text-brand-700")}>
                      <span className="w-3 shrink-0 font-mono text-slate-400">{i + 1}</span>
                      <span className="min-w-0 flex-1"><span className="line-clamp-2">{r.name}{r.you ? " (you)" : ""}</span>
                        <span className="text-slate-500">{r.rating != null ? `${r.rating.toFixed(1)} stars` : "No rating"} · {fmt(r.reviews ?? 0)} reviews</span></span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        ) : <NotMeasured r={a.results.rank} what="Needs the client's search terms and the listing's location." />}
      </Section>

      {/* ---------- Map visibility ---------- */}
      <Section n={no("grid")} newPage keep title="How far your visibility reaches"
        sub={grid ? `"${grid.keyword}" searched from ${grid.size * grid.size} points, ${grid.spacingM >= 1000 ? `${grid.spacingM / 1000} km` : `${grid.spacingM} m`} apart, around your address (${time(a.results.grid!.at)}).` : undefined}>
        {grid && gs ? <GridSection g={grid} st={gs} name={name} /> : <NotMeasured r={a.results.grid} what="Needs the client's main search term and the listing's location." />}
      </Section>

      {/* ---------- Website ---------- */}
      <Section n={no("website")} newPage title="Your website"
        sub={site ? `${site.finalUrl} · checked ${time(a.results.website!.at)}` : a.website ? (a.results.website && !a.results.website.ok ? `Could not be checked: ${a.results.website.error}` : "Not checked") : "No website was given."}>
        {site && <WebsiteSection site={site} status={status} />}
        <div className="mt-5 break-inside-avoid">
          <p className="text-sm font-semibold text-slate-800">Ready-to-paste business details for search engines and AI</p>
          <p className="mt-0.5 text-xs text-slate-500">LocalBusiness structured data built from the profile{listing ? " and Google Maps (location and opening hours)" : ""}. Your developer adds it to the home page HTML.</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-[#0f172a] p-4 font-mono text-[11px] leading-relaxed text-[#e2e8f0]">{schemaFor(a, c, p, listing, mapsUrl)}</pre>
        </div>
      </Section>

      {/* ---------- Speed ---------- */}
      <Section n={no("speed")} keep title="Website speed"
        sub={mob || desk ? `Google PageSpeed Insights lab test${mob?.lighthouseVersion ? ` (Lighthouse ${mob.lighthouseVersion})` : ""}. Scores move a few points from run to run.` : undefined}>
        {a.results.speed_mobile || a.results.speed_desktop ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {([["Phone", mob, a.results.speed_mobile], ["Computer", desk, a.results.speed_desktop]] as const).map(([label, d, r]) => (
              <Block key={label}>
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-700">{label}</p>
                    <p className={cx("mt-1 font-mono text-4xl font-semibold tabular-nums", TONE[tone(d?.performance ?? null)].text)}>{d?.performance ?? "–"}</p>
                  </div>
                  {d?.performance != null && <span className={cx("rounded-full px-2 py-0.5 text-xs font-semibold ring-1", TONE[tone(d.performance)].chip)}>{band(d.performance)}</span>}
                </div>
                {d ? (
                  <dl className="mt-3">
                    <Row k="Main content shows" status={d.lcpMs == null ? "na" : d.lcpMs <= 2500 ? "pass" : "fail"}>{ms(d.lcpMs)} <span className="text-xs text-slate-500">(LCP, good ≤ 2.5 s)</span></Row>
                    <Row k="First content" status={d.fcpMs == null ? "na" : d.fcpMs <= 1800 ? "pass" : "fail"}>{ms(d.fcpMs)} <span className="text-xs text-slate-500">(FCP, good ≤ 1.8 s)</span></Row>
                    <Row k="Page blocked" status={d.tbtMs == null ? "na" : d.tbtMs <= 200 ? "pass" : "fail"}>{ms(d.tbtMs)} <span className="text-xs text-slate-500">(TBT, good ≤ 200 ms)</span></Row>
                    <Row k="Layout jumps" status={d.cls == null ? "na" : d.cls <= 0.1 ? "pass" : "fail"}>{d.cls == null ? "–" : d.cls.toFixed(3)} <span className="text-xs text-slate-500">(CLS, good ≤ 0.1)</span></Row>
                    <Row k="SEO · Best practices">{`${d.seo ?? "–"} · ${d.bestPractices ?? "–"}`}</Row>
                  </dl>
                ) : <p className="mt-2 text-sm text-slate-500">{r && !r.ok ? `Not measured: ${r.error}` : "Not measured"}</p>}
              </Block>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">{a.website ? "Not measured." : "No website was given."}</p>}
      </Section>

      {/* ---------- AI ---------- */}
      <Section n={no("ai")} keep title="Can AI assistants find and read you?"
        sub="ChatGPT, Perplexity, Claude and Copilot answer “who is the best … near me” from websites they can read and from business details they can trust.">
        {ai ? (
          <div className="grid gap-4 sm:grid-cols-[1.2fr_1fr]">
            <Block title={`Crawlers: ${ai.crawlers.filter((x) => x.canRead).length} of ${ai.crawlers.length} can read the site`}>
              <ul className="divide-y divide-line text-sm">
                {ai.crawlers.map((x) => (
                  <li key={x.name} className="flex items-center gap-2.5 py-1.5">
                    <Icon kind={x.canRead ? "pass" : "fail"} />
                    <span className="flex-1 text-slate-800">{x.name}</span>
                    <span className="text-xs text-slate-500">{x.note}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-slate-500">robots.txt {ai.robotsTxtFound ? "found and read" : "not found, so nothing is blocked"}. Each crawler&apos;s name was used to load the home page ({time(a.results.ai!.at)}).</p>
            </Block>
            <Block title="Signals AI assistants use">
              <dl>
                <Row k="Business details" status={status.get("local_schema")?.status}>{site ? (site.localBusinessSchema ? "LocalBusiness data on the site" : "No LocalBusiness data") : "–"}</Row>
                <Row k="Linked to Maps" status={status.get("schema_maps_link")?.status}>{site ? (site.schemaHasMapsLink ? "Yes" : "No") : "–"}</Row>
                <Row k="Same details" status={status.get("nap")?.status}>{status.get("nap")?.evidence ?? "–"}</Row>
                <Row k="Social profiles" status={status.get("socials")?.status}>{site ? (site.socials.join(", ") || "None linked") : "–"}</Row>
              </dl>
              <p className="mt-2 text-xs text-slate-600">Copilot and ChatGPT search lean on Bing: claiming the free Bing Places listing with the same details helps them find you.</p>
            </Block>
          </div>
        ) : <p className="text-sm text-slate-500">{a.results.ai && !a.results.ai.ok ? `Not measured: ${a.results.ai.error}` : a.website ? "Not measured." : "No website was given."}</p>}
      </Section>

      {/* ---------- Action plan ---------- */}
      <Section n={no("plan")} newPage title="Your action plan"
        sub={failed.length ? "What to do and who does it. The score after each stage is worked out from the same checks, not guessed." : undefined}>
        {failed.length ? (
          <>
            <div className="mb-4 grid grid-cols-3 gap-3">
              <Stat label="Today" value={s.score ?? "–"} note={s.score != null ? `Grade ${GRADE(s.score)}` : undefined} />
              <Stat label="After week 1" value={afterWeek ?? "–"} note={afterWeek != null ? `Grade ${GRADE(afterWeek)} · ${plural(week.length, "fix", "fixes")}` : undefined} />
              <Stat label="After month 1" value={afterAll ?? "–"} note={afterAll != null ? `Grade ${GRADE(afterAll)} · all ${failed.length}` : undefined} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {([["This week", week, 7], ["This month", month, 30]] as const).map(([title, items, d]) => (
                <Block key={title} title={`${title} · by ${due(d)}`}>
                  {items.length ? (
                    <ul className="divide-y divide-line">
                      {items.map((x) => {
                        const g = gainIfFixed(s, x.key);
                        return (
                          <li key={x.key} className="flex items-start gap-2.5 py-2 text-sm">
                            <span className="mt-0.5 w-7 shrink-0 font-mono text-[11px] font-semibold text-slate-400">{checkCode(x.key)}</span>
                            <span className="min-w-0 flex-1"><span className="text-slate-800">{x.label}</span>
                              <span className="block text-xs text-slate-500">{OWNER[checkDef(x.key)!.owner]}</span></span>
                            {g > 0 && <span className="font-mono text-xs font-semibold text-emerald-700">+{g}</span>}
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="text-sm text-slate-500">Nothing for this stage.</p>}
                </Block>
              ))}
            </div>
          </>
        ) : <p className="text-sm text-slate-600">Every measured check passed. Keep reviews and posts coming, and run a follow-up audit next month.</p>}
      </Section>

      {/* ---------- Next moves ---------- */}
      {failed.length > 0 && (
        <section className="break-inside-avoid rounded-2xl p-6 text-white" style={{ background: "linear-gradient(150deg, #0a1730 0%, #0c2a52 100%)" }}>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-cyan-300">Your next three moves</p>
          <ol className="mt-3 grid gap-3 sm:grid-cols-3">
            {[...failed].sort((x, y) => gainIfFixed(s, y.key) - gainIfFixed(s, x.key)).slice(0, 3).map((x, i) => (
              <li key={x.key} className="rounded-xl bg-white/8 p-4 ring-1 ring-white/12">
                <p className="font-mono text-2xl font-semibold text-cyan-300">{i + 1}</p>
                <p className="mt-1 font-semibold">{x.label}</p>
                <p className="mt-1 text-sm text-white/75">{checkDef(x.key)!.steps[0]}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* ---------- Method + glossary ---------- */}
      <Section n={no("method")} keep title="How this audit works">
        <div className="grid gap-5 sm:grid-cols-2">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            <li>Profile details: {a.profile.source === "dashboard" ? "read by our team from the owner's Business Profile dashboard" : a.profile.source === "maps" ? "read from the public Google Maps listing" : "no profile found"} on {day(a.profile.readOn)}{listing ? "; gaps filled from the listing as Google Maps showed it during the audit" : ""}.</li>
            {a.profile.reviewInsights && <li>Reviews: read from the public Google reviews by our browser extension ({a.profile.reviewInsights.complete ? "every review" : `${a.profile.reviewInsights.read} of ${a.profile.reviewInsights.total}`}).</li>}
            {rank && <li>Ranks: Google Maps results for each search term, with the map centred on the address and about {rank.span / 1000} km across. Results change with the searcher&apos;s place and over time; every audit uses the same settings so they compare.</li>}
            <li>Website, sitemap and robots.txt: loaded by our server at the times shown. Speed: Google PageSpeed Insights.</li>
            <li>Scoring: critical checks count 3 points, important 2, minor 1. The total weighs {PILLARS.map((x) => `${x.label} ${x.weight}%`).join(", ")}. A check without data is left out, never counted as zero. These weights are our own.</li>
          </ul>
          <dl className="space-y-2.5 text-sm">
            {[
              ["Map share", "How much of the map you hold, 0–100. Each search point gives full marks for #1, about half for #10, almost nothing for #20 and zero outside the top 20."],
              ["Average rank", "Your average position at the points where you show up. “All points” counts every absence as 21."],
              ["Top-3 reach", "How far from your address you are still in the top 3, where most customers choose."],
              ["Coverage", "The share of checks that could be measured. Not measured is shown as –, never as a fail."],
              ["Structured data", "A short block of code that gives search engines and AI your name, address, phone and hours in a form they read without guessing."],
            ].map(([k, v]) => <div key={k}><dt className="font-semibold text-slate-800">{k}</dt><dd className="text-slate-600">{v}</dd></div>)}
          </dl>
        </div>
      </Section>

      {/* ---------- Appendix ---------- */}
      <Section n={no("all")} newPage title="Every check" sub={`${measured} of ${s.checks.length} measured. The result of each check and what it was based on.`}>
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          {PILLARS.map((pl) => {
            const mine = s.checks.filter((x) => x.pillar === pl.key);
            if (!mine.length) return null;
            const ps = s.pillars.find((x) => x.pillar === pl.key);
            return (
              <div key={pl.key} className="break-inside-avoid">
                <p className="flex items-baseline justify-between border-b border-line pb-1 text-sm font-semibold text-slate-800">
                  <span>{pl.label}</span><span className="font-mono text-xs text-slate-500">{ps?.score ?? "–"} · {mine.filter((x) => x.status !== "na").length}/{mine.length} measured</span>
                </p>
                <ul className="divide-y divide-line">
                  {mine.map((x) => (
                    <li key={x.key} className="flex items-start gap-2.5 py-1.5 text-sm">
                      <Icon kind={x.status} className="mt-px size-[18px]" />
                      <span className="min-w-0 flex-1"><span className="text-slate-800"><span className="mr-1 font-mono text-[11px] text-slate-400">{checkCode(x.key)}</span>{x.label}</span><span className="block text-xs text-slate-500">{x.evidence}</span></span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

// ---------- sections ----------

function NotMeasured({ r, what }: { r: StepResult<unknown> | undefined; what: string }) {
  return <p className="rounded-xl bg-surface-2 p-4 text-sm text-slate-500">{r && !r.ok ? `Not measured this time: ${r.error}` : `Not measured in this audit. ${what}`}</p>;
}

function ProfileSection({ p, l, status, keywords, website }: { p: ProfileEntry; l: PlaceDetails | null; status: Map<string, CheckOutcome>; keywords: string[]; website: string }) {
  const st = (k: string) => status.get(k)?.status;
  const link = p.websiteLink || website;
  const utm = link && !/[?&]utm_source=/i.test(link) ? `${link}${link.includes("?") ? "&" : "?"}utm_source=google&utm_medium=organic&utm_campaign=gbp` : "";
  const desc = p.description.trim();
  const words = desc ? desc.split(/\s+/).length : 0;
  const yn = (v: string) => (v === "yes" ? "Yes" : v === "no" ? "No" : v === "na" ? "Not used" : "Not checked");
  const on = l?.attributes.filter((x) => x.on) ?? [];
  const off = l?.attributes.filter((x) => !x.on) ?? [];
  return (
    <div className="space-y-5">
      <div className="grid gap-x-8 sm:grid-cols-2">
        <dl>
          <Row k="Business name">{p.businessName || "Not read"}</Row>
          <Row k="Verified (claimed)" status={st("verified")}>{yn(p.verified)}</Row>
          <Row k="Main category">{p.primaryCategory || "Not read"}</Row>
          <Row k="Other categories" status={st("categories")}>{l?.categories.length ? l.categories.slice(1).join(", ") || "None" : p.additionalCategories ?? "Not read"}</Row>
          <Row k="Phone" status={st("phone")}>{p.phone || "None"}</Row>
          <Row k="Website link" status={st("website_link")}><span className="break-all">{p.websiteLink || "None"}</span></Row>
          <Row k="Tracking on the link" status={st("utm")}>{status.get("utm")?.evidence ?? "–"}</Row>
        </dl>
        <dl>
          <Row k="Address">{p.address || "Not read"}</Row>
          <Row k="Opening hours" status={st("hours")}>{l?.hoursPerWeek != null ? `${l.hoursPerWeek} hours a week` : yn(p.hoursSet)}</Row>
          <Row k="Photos" status={st("photos")}>{p.photos ?? "Not read"}</Row>
          <Row k="Services listed" status={st("services")}>{p.services ?? "Not read"}</Row>
          <Row k="Posts, last 30 days" status={st("posts")}>{p.postsLast30 ?? "Not read"}</Row>
          <Row k="Booking link" status={st("booking")}>{yn(p.bookingLink)}</Row>
          <Row k="Rating" status={st("rating")}>{p.rating != null ? `${p.rating.toFixed(1)} from ${fmt(p.reviews)} reviews` : "Not read"}</Row>
        </dl>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
        <Block title="Description">
          {desc ? (
            <>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{desc}</p>
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5"><Icon kind={st("description") ?? "na"} className="size-4" />{desc.length} of 750 characters · {words} words</span>
                {keywords.length > 0 && <span className="inline-flex items-center gap-1.5"><Icon kind={st("description_keyword") ?? "na"} className="size-4" />{status.get("description_keyword")?.evidence}</span>}
              </p>
            </>
          ) : <p className="text-sm text-slate-500">No description. Google allows 750 characters: what you do, where, for whom, and why you.</p>}
        </Block>
        <Block title="Opening hours">
          {l?.hours.length ? (
            <ul className="space-y-1 text-sm">
              {l.hours.map((h) => <li key={h.day} className="flex justify-between gap-3"><span className="text-slate-500">{h.day}</span><span className={cx("text-right", /closed/i.test(h.text) ? "text-slate-400" : "text-slate-800")}>{h.text || "–"}</span></li>)}
            </ul>
          ) : <p className="text-sm text-slate-500">{p.hoursSet === "yes" ? "Set on the profile (day-by-day hours not read)." : p.hoursSet === "no" ? "No opening hours on the profile." : "Not read."}</p>}
        </Block>
      </div>

      {l && (l.highlights.length > 0 || l.attributes.length > 0) && (
        <Block title="Highlights and attributes shown on Google">
          <div className="flex flex-wrap gap-1.5">
            {l.highlights.map((h) => <span key={h} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-200">{h}</span>)}
            {on.map((x) => <span key={x.label} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800 ring-1 ring-emerald-200"><Icon kind="pass" className="size-3.5" />{x.label}</span>)}
            {off.map((x) => <span key={x.label} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500 ring-1 ring-slate-200"><Icon kind="fail" className="size-3.5" />{x.label}</span>)}
          </div>
          <p className="mt-2 text-xs text-slate-500">Attributes answer customers&apos; questions before they call. Set every one that is true under Edit profile, More.</p>
        </Block>
      )}

      {utm && (
        <div className="break-inside-avoid rounded-xl border border-dashed border-brand-300 bg-brand-50/50 p-4 text-sm">
          <p className="font-medium text-slate-800">Website link with tracking, ready to paste in the profile</p>
          <p className="mt-1 break-all font-mono text-xs text-brand-700">{utm}</p>
          <p className="mt-1 text-xs text-slate-500">Visits from Google Maps then show up separately in Google Analytics.</p>
        </div>
      )}
    </div>
  );
}

function ReviewsSection({ n, p, bench }: { n: string; p: ProfileEntry; bench: Benchmark | null }) {
  const stars = p.stars.every((x) => x != null) ? (p.stars as number[]) : null;
  const steps = ratingSteps(p.stars, 3);
  const i = p.reviewInsights;
  const total = stars ? stars.reduce((s, x) => s + x, 0) : 0;
  return (
    <Section n={n} keep title="Reviews" sub={i ? `${i.complete ? `All ${i.total}` : `${i.read} of ${i.total}`} public reviews read on ${new Date(i.readAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: TZ })}. Times are Google's own labels ("2 weeks ago").` : undefined}>
      <div className="grid gap-4 sm:grid-cols-[0.8fr_1.2fr]">
        <Block>
          <p className="font-mono text-5xl font-semibold tabular-nums text-slate-900">{p.rating != null ? p.rating.toFixed(1) : "–"}</p>
          <p className="mt-1 flex items-center gap-0.5">{[1, 2, 3, 4, 5].map((k) => <Star key={k} className={cx("size-4", p.rating != null && k <= Math.round(p.rating) ? "" : "fill-slate-200")} />)}</p>
          <p className="mt-1 text-sm text-slate-600">{p.reviews != null ? plural(p.reviews, "review") : "Number of reviews not read"}</p>
          {bench?.avgReviews != null && p.reviews != null && (
            <p className="mt-3 text-sm text-slate-700">The other {bench.count} businesses in your map results average <b>{fmt(bench.avgReviews)}</b> reviews{bench.avgRating != null ? ` and ${bench.avgRating.toFixed(1)} stars` : ""}.
              {p.reviews < bench.avgReviews ? <> You are <b className="text-red-700">{fmt(bench.avgReviews - p.reviews)} behind</b>.</> : <> You are <b className="text-emerald-700">{fmt(p.reviews - bench.avgReviews)} ahead</b>.</>}</p>
          )}
        </Block>
        <Block title="Star breakdown">
          {stars ? (
            <>
              <ul className="space-y-1.5">
                {stars.map((cnt, k) => (
                  <li key={k} className="grid grid-cols-[2.5rem_1fr_5.5rem] items-center gap-2 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-0.5">{5 - k}<Star className="size-3" /></span>
                    <span className="h-2.5 rounded-full bg-[var(--pgx-track)]"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${total ? (cnt / total) * 100 : 0}%` }} /></span>
                    <span className="text-right tabular-nums">{fmt(cnt)} · {total ? Math.round((cnt / total) * 100) : 0}%</span>
                  </li>
                ))}
              </ul>
              {steps.length > 0 && (
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Five-star reviews needed (in a row)</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {steps.map((x) => (
                      <div key={x.target} className="rounded-lg bg-surface-2 px-3 py-2">
                        <p className="font-mono text-lg font-semibold text-slate-900">{x.target.toFixed(1)}</p>
                        <p className="text-xs text-slate-500">after {plural(x.needed, "more")}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-500">From the exact average today ({steps[0].current.toFixed(2)}).</p>
                </div>
              )}
            </>
          ) : <p className="text-sm text-slate-500">Star counts not read. The browser extension reads them from the listing.</p>}
        </Block>
      </div>
      {i && (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Owner replied" value={`${i.read ? Math.round((i.replied / i.read) * 100) : 0}%`} note={`${i.replied} of ${i.read}`} />
          <Stat label="Newest review" value={<span className="text-base">{i.newestAgo || "–"}</span>} />
          <Stat label="Last 30 days" value={i.last30 ?? "–"} note="new reviews" />
          <Stat label="Last 90 days" value={i.last90 ?? "–"} note="new reviews" />
        </div>
      )}
      {i && i.toAnswer.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold text-slate-800">1–2 star reviews still waiting for a reply ({i.negativeUnreplied}{i.negativeUnreplied > i.toAnswer.length ? `, newest ${i.toAnswer.length} shown` : ""})</p>
          <ul className="space-y-2">
            {i.toAnswer.map((r, k) => (
              <li key={k} className="break-inside-avoid rounded-xl border border-red-200 bg-red-50/40 p-3 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 text-slate-900"><b>{r.author || "Google user"}</b><span className="inline-flex">{Array.from({ length: r.stars }, (_, j) => <Star key={j} className="size-3" />)}</span><span className="text-xs text-slate-500">{r.ago}</span></p>
                {r.text ? <p className="mt-1 text-slate-600">{r.text}</p> : <p className="mt-1 text-xs text-slate-500">Rating only, no text.</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function MarketSection({ k, b, p, l }: { k: RankData["keywords"][number]; b: Benchmark; p: ProfileEntry; l: PlaceDetails | null }) {
  const you = {
    reviews: p.reviews ?? b.you?.reviews ?? null,
    rating: p.rating ?? b.you?.rating ?? null,
    categories: l?.categories.length || (p.additionalCategories != null ? p.additionalCategories + 1 : b.you?.categories ?? null),
    hours: l?.hoursPerWeek ?? b.you?.hoursPerWeek ?? null,
  };
  const rows: { k: string; you: number | null; avg: number | null; lead: number | null; digits: number }[] = [
    { k: "Reviews", you: you.reviews, avg: b.avgReviews, lead: b.maxReviews, digits: 0 },
    { k: "Rating", you: you.rating, avg: b.avgRating, lead: b.leader?.rating ?? null, digits: 1 },
    { k: "Categories", you: you.categories, avg: b.avgCategories, lead: b.leader?.categories ?? null, digits: 1 },
    { k: "Hours open a week", you: you.hours, avg: b.avgHours, lead: b.leader?.hoursPerWeek ?? null, digits: 0 },
  ];
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-line">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-left text-xs text-slate-500">
            <tr><th className="px-3 py-2 font-medium">Measure</th><th className="px-3 py-2 text-right font-medium">You</th><th className="px-3 py-2 text-right font-medium">Average of {b.count}</th><th className="px-3 py-2 text-right font-medium">Most / #1</th><th className="px-3 py-2 text-right font-medium">You vs average</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const diff = r.you != null && r.avg ? Math.round(((r.you - r.avg) / r.avg) * 100) : null;
              return (
                <tr key={r.k} className="border-t border-line">
                  <td className="px-3 py-2 text-slate-700">{r.k}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">{fmt(r.you, r.k === "Rating" ? 1 : 0)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">{fmt(r.avg, r.digits)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">{fmt(r.lead, r.k === "Rating" ? 1 : 0)}</td>
                  <td className={cx("px-3 py-2 text-right font-mono text-xs font-semibold tabular-nums", diff == null ? "text-slate-400" : diff >= 0 ? "text-emerald-700" : "text-red-700")}>{diff == null ? "–" : `${diff > 0 ? "+" : ""}${diff}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {b.open247 != null && <p className="text-xs text-slate-500">{b.open247}% of them show “Open 24 hours”. List only the hours you really answer calls: Google shows “Closed” to customers outside them.</p>}
      <div className="overflow-hidden rounded-xl border border-line">
        <p className="bg-surface-2 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">The top {Math.min(10, k.results.length)} in Google Maps</p>
        <ol className="divide-y divide-line text-sm">
          {k.results.slice(0, 10).map((r: MapResult, i) => (
            <li key={i} className={cx("grid grid-cols-[1.75rem_1fr_auto] items-center gap-2 px-3 py-1.5", r.you && "bg-brand-50/60")}>
              <span className="font-mono text-xs text-slate-400">{i + 1}</span>
              <span className="min-w-0"><span className={cx("block truncate", r.you ? "font-semibold text-brand-700" : "text-slate-800")}>{r.name}{r.you ? " (you)" : ""}</span>
                <span className="block truncate text-xs text-slate-500">{r.category}{r.categories > 1 ? ` + ${r.categories - 1}` : ""}</span></span>
              <span className="whitespace-nowrap text-right text-xs text-slate-600">{r.rating != null ? <span className="inline-flex items-center gap-0.5">{r.rating.toFixed(1)}<Star className="size-3" /></span> : "No rating"} · {fmt(r.reviews ?? 0)}</span>
            </li>
          ))}
        </ol>
        {k.position != null && k.position > 10 && <p className="border-t border-line px-3 py-2 text-xs text-slate-600">You are #{k.position} in this list.</p>}
        {k.position == null && <p className="border-t border-line px-3 py-2 text-xs text-red-700">You are not in the top 20 for this search at your own address.</p>}
      </div>
    </div>
  );
}

function GridSection({ g, st, name }: { g: GridData; st: GridStats; name: string }) {
  const plain = st.top20 === 0
    ? `You do not show up in the top 20 anywhere on this map. Google needs more reasons to link ${name} with "${g.keyword}": the right category, the words on the profile and website, citations and reviews.`
    : `You are in the top 3 at ${st.top3} of ${st.measured} points and in the top 20 at ${st.top20}. ${st.top3 === 0 ? "Customers near you see other businesses first." : st.top3ReachKm != null && st.top3ReachKm > 0 ? `You stay in the top 3 up to ${st.top3ReachKm} km from your address.` : "Your top-3 spot holds only right at your address."}`;
  return (
    <div className="grid gap-5 sm:grid-cols-[1.25fr_1fr]">
      <GridMap grid={g} name={name} />
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Map share" value={`${fmt(st.solv, 1)}%`} note="0 = invisible, 100 = #1 everywhere" />
          <Stat label="Top 3" value={`${st.top3}/${st.measured}`} note="points" />
          <Stat label="Average rank" value={st.arp != null ? fmt(st.arp, 1) : "–"} note="where you show" />
          <Stat label="All points" value={fmt(st.atrp, 1)} note="absent = 21" />
          <Stat label="Top 20" value={`${Math.round((st.top20 / (st.measured || 1)) * 100)}%`} note={`${st.top20} of ${st.measured} points`} />
          <Stat label="Top-3 reach" value={st.top3ReachKm != null ? `${st.top3ReachKm} km` : "–"} note="from the address" />
        </div>
        <p className="rounded-xl bg-surface-2 p-3 text-sm leading-relaxed text-slate-700">{plain}</p>
      </div>
    </div>
  );
}

function WebsiteSection({ site, status }: { site: WebsiteData; status: Map<string, CheckOutcome> }) {
  const st = (k: string) => status.get(k)?.status;
  return (
    <div className="space-y-4">
      <div className="grid gap-x-8 sm:grid-cols-2">
        <dl>
          <Row k="Secure (https)" status={st("https")}>{site.https ? "Yes" : "No"}</Row>
          <Row k="Page title" status={st("title_keyword")}>{site.title || "None"}</Row>
          <Row k="City in the title" status={st("title_city")}>{status.get("title_city")?.evidence ?? "–"}</Row>
          <Row k="Main heading (H1)" status={st("h1")}>{site.h1.length ? site.h1.slice(0, 2).join(" · ") : "None"}</Row>
          <Row k="Meta description" status={st("meta_description")}>{site.metaDescription ? `${site.metaDescription.length} characters` : "None"}</Row>
        </dl>
        <dl>
          <Row k="Business data (schema)" status={st("local_schema")}>{site.localBusinessSchema ? "LocalBusiness found" : site.schemaTypes.length ? `Only ${site.schemaTypes.slice(0, 4).join(", ")}` : "None"}</Row>
          <Row k="Linked to Google Maps" status={st("schema_maps_link")}>{site.schemaHasMapsLink ? "Yes" : "No"}</Row>
          <Row k="Name, address, phone" status={st("nap")}>{[["name", site.napName], ["phone", site.napPhone], ["postcode", site.napAddress]].map(([k, v]) => `${k} ${v === null ? "not checked" : v ? "found" : "missing"}`).join(" · ")}</Row>
          <Row k="Social links" status={st("socials")}>{site.socials.length ? site.socials.join(", ") : "None"}</Row>
          <Row k="Sitemap" status={st("sitemap")}>{site.sitemapUrlCount === null ? "Not found" : `${site.sitemapUrlCount.toLocaleString("en-IN")} pages`}</Row>
        </dl>
      </div>
      {site.keywordPages.length > 0 && site.sitemapUrlCount !== null && (
        <Block title="A page for each search term (from the sitemap)">
          <ul className="space-y-1.5 text-sm">
            {site.keywordPages.map((k) => (
              <li key={k.keyword} className="flex flex-wrap items-center gap-2">
                <Icon kind={k.url ? "pass" : "fail"} /><span className="font-medium text-slate-800">{k.keyword}</span>
                <span className="break-all text-xs text-slate-500">{k.url ? new URL(k.url).pathname : "no page whose address has these words"}</span>
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}

function DeltaText({ d }: { d: number }) {
  return <b className={d > 0 ? "text-emerald-300" : d < 0 ? "text-red-300" : ""}>{d > 0 ? `+${d} points` : d < 0 ? `${d} points` : "No change"}</b>;
}

/** Before / after: scores, checks fixed, new problems, and the key numbers side by side. */
function Compare({ n, before, after }: { n: string; before: ReportAudit; after: ReportAudit }) {
  const b = before.summary!, a = after.summary!;
  const was = new Map(b.checks.map((x) => [x.key, x.status]));
  const fixed = a.checks.filter((x) => x.status === "pass" && was.get(x.key) === "fail");
  const broke = a.checks.filter((x) => x.status === "fail" && was.get(x.key) === "pass");
  const still = a.checks.filter((x) => x.status === "fail" && was.get(x.key) === "fail");
  const bp = mergedProfile(before.profile, before.results), ap = mergedProfile(after.profile, after.results);
  const sp = (r: ReportAudit) => ok(r.results.speed_mobile)?.performance ?? null;
  const rk = (r: ReportAudit) => { const k = ok(r.results.rank)?.keywords[0]; return k ? posLabel(k.position) : null; };
  const sv = (r: ReportAudit) => { const g = ok(r.results.grid); return g ? `${gridStats(g).solv}%` : null; };
  const rows: [string, string | number | null, string | number | null][] = [
    ["Overall score", b.score, a.score],
    ...PILLARS.map((p) => [p.label, b.pillars.find((x) => x.pillar === p.key)?.score ?? null, a.pillars.find((x) => x.pillar === p.key)?.score ?? null] as [string, number | null, number | null]),
    ["Rating", bp.rating?.toFixed(1) ?? null, ap.rating?.toFixed(1) ?? null],
    ["Reviews", bp.reviews, ap.reviews],
    ["Rank at the address", rk(before), rk(after)],
    ["Map share", sv(before), sv(after)],
    ["Photos", bp.photos, ap.photos],
    ["Mobile speed", sp(before), sp(after)],
  ];
  return (
    <Section n={n} title="What changed since the last audit" sub={`${day(before.finishedAt ?? before.createdAt)} compared with ${day(after.finishedAt ?? after.createdAt)}`}>
      <div className="grid gap-6 sm:grid-cols-2">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Measure</th><th className="pb-2 text-right font-medium">Before</th><th className="pb-2 text-right font-medium">Now</th></tr></thead>
          <tbody>
            {rows.map(([k, x, y]) => (
              <tr key={k} className="border-t border-line">
                <td className="py-1.5 text-slate-700">{k}</td>
                <td className="py-1.5 text-right font-mono tabular-nums text-slate-500">{x ?? "–"}</td>
                <td className="py-1.5 text-right font-mono font-semibold tabular-nums text-slate-900">{y ?? "–"}</td>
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

function CheckList({ title, items, tone: t }: { title: string; items: CheckOutcome[]; tone: string }) {
  return (
    <div>
      <p className={cx("font-semibold", t)}>{title}</p>
      {items.length ? <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">{items.map((x) => <li key={x.key}>{x.label}</li>)}</ul> : <p className="mt-1 text-slate-500">None</p>}
    </div>
  );
}

export const CHECK_COUNT = CHECKS.length;
