"use client";
// Moves the crawl along while this page is open and shows where it is. With the page closed the cron tick carries on.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShimmerText } from "@/components/premium";
import { CountUp } from "@/components/premium";
import { cx } from "@/components/ui";
import { stepSite } from "../actions";

type P = { status: string; phase: string; pagesCrawled: number; pagesQueued: number; error: string };

const PHASES: { key: string; title: string; text: string }[] = [
  { key: "queued", title: "Getting ready", text: "Working out where the site lives and whether it lets us in." },
  { key: "discovering", title: "Reading robots.txt and the sitemaps", text: "Finding out which pages we may fetch, and which ones exist." },
  { key: "reading", title: "Reading your pages", text: "Fetching each page the way Google would, a few at a time." },
  { key: "site", title: "Checking the site as a whole", text: "HTTPS, the certificate, security headers and AI crawler access." },
  { key: "speed", title: "Measuring mobile speed", text: "Google PageSpeed loads the home page on a simulated phone (up to a minute)." },
  { key: "images", title: "Checking images", text: "Requesting each image once to find the ones that do not load." },
  { key: "checks", title: "Running every check", text: "Comparing pages with each other: duplicates, links, depth and the rest." },
];
const phaseKey = (p: P) => (p.status === "analysing" ? p.phase || "site" : p.status);

export function SiteRunner({ runId, domain, start }: { runId: string; domain: string; start: P }) {
  const router = useRouter();
  const [p, setP] = useState(start);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let gone = false, misses = 0;
    (async () => {
      while (!gone) {
        let next: P | null;
        try { next = await stepSite(runId); misses = 0; setOffline(false); }
        catch { if (gone) return; setOffline(true); await new Promise((r) => setTimeout(r, Math.min(30_000, 2000 * 2 ** misses++))); continue; }
        if (gone) return;
        if (!next || next.status === "done" || next.status === "failed") { router.refresh(); return; }
        setP(next);
        await new Promise((r) => setTimeout(r, 1200));
      }
    })();
    return () => { gone = true; };
  }, [runId, router]);

  const key = phaseKey(p);
  const at = Math.max(0, PHASES.findIndex((x) => x.key === key));
  const total = p.pagesCrawled + p.pagesQueued;
  const pct = p.status === "analysing" ? 100 : total ? Math.round((p.pagesCrawled / total) * 100) : 0;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-[var(--pgx-card-border)] bg-surface p-6 shadow-[var(--pgx-card-shadow)] sm:p-8" aria-live="polite">
      <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-brand-400/15 blur-3xl" aria-hidden />
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Auditing {domain}</p>
      <h2 className="mt-1 text-2xl font-semibold text-slate-900"><ShimmerText>{PHASES[at].title}{key === "reading" ? ` · ${p.pagesCrawled}` : ""}</ShimmerText></h2>
      <p className="mt-1 text-sm text-slate-500">{PHASES[at].text}</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[["Pages read", p.pagesCrawled], ["In queue", p.pagesQueued], ["Done", `${pct}%`]].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-[var(--pgx-card-border)] bg-slate-50/60 p-4">
            <p className="text-[0.6875rem] font-medium uppercase tracking-wide text-slate-500">{k}</p>
            <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-slate-900">{typeof v === "number" ? <CountUp to={v} duration={0.6} /> : v}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--pgx-track)]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Crawl progress">
        <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-cyan-400 transition-all duration-700" style={{ width: `${Math.max(4, pct)}%` }} />
      </div>
      <p className="mt-2 text-xs text-slate-500">{p.status === "analysing" ? "The crawl is done. Running every check across the pages we read." : "Share of the pages found so far. You can leave this page: the report will be here when you come back."}</p>

      <ol className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {PHASES.slice(1).map((ph, i) => {
          const idx = i + 1, done = idx < at, now = idx === at;
          return (
            <li key={ph.key} className={cx("flex items-center gap-2 rounded-xl border px-3 py-2 text-sm", now ? "border-brand-300 bg-brand-50 font-medium text-brand-800" : "border-[var(--pgx-card-border)]", done ? "text-slate-700" : !now && "text-slate-400")}>
              <span className={cx("size-2 shrink-0 rounded-full", done ? "bg-emerald-500" : now ? "animate-pulse bg-brand-500" : "bg-slate-300")} aria-hidden />
              {ph.title}
            </li>
          );
        })}
      </ol>
      {offline && <p role="status" className="mt-4 text-sm text-amber-700">Lost the connection for a moment. Trying again…</p>}
      {p.error && <p role="status" className="mt-4 text-sm text-amber-700">Last hiccup: {p.error}. The crawl carries on.</p>}
    </section>
  );
}
