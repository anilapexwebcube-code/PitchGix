"use client";
// Set up a site audit in five short steps. Each answer is saved as you go, so an unfinished set-up can be picked up later.
import { useState, useTransition } from "react";
import Link from "next/link";
import { Button, Field, Input, cx } from "@/components/ui";
import { GlowButton } from "@/components/premium";
import { Icon } from "@/components/icons";
import { GoogleErrorText } from "@/components/site-audit/google-error";
import { addSite, pickGoogle, saveSettings, startAudit } from "../actions";
import type { SiteSettings } from "@/lib/site-audit/types";
import type { GoogleOptions } from "@/lib/site-audit/google";

const STEPS = ["Your site", "The business", "Connect your data", "Crawl depth", "Review and start"] as const;
const SAVED = ["business", "business", "data", "depth", "review"] as const;
const DEPTHS = [
  { v: 100, label: "Quick look", hint: "A small site, or a first pass" },
  { v: 500, label: "Standard", hint: "Right for most business sites" },
  { v: 1500, label: "Deep", hint: "Large sites with many pages" },
];
const select = "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20";
type Start = { id: string; domain: string; startUrl: string; settings: SiteSettings } | null;
const stepIndex = (s: SiteSettings["setupStep"]) => (s === "business" ? 1 : s === "data" ? 2 : s === "depth" ? 3 : s === "review" ? 4 : 0);
type Google = { ready: boolean; options: GoogleOptions | null; gscSite: string; gaProperty: string; notice: { ok: boolean; text: string } | null };

export function SiteWizard({ start, google }: { start: Start; google: Google }) {
  const [step, setStep] = useState(start ? stepIndex(start.settings.setupStep) : 0);
  const [project, setProject] = useState(start ? { id: start.id, domain: start.domain, startUrl: start.startUrl } : null);
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const [address, setAddress] = useState(start?.domain ?? "");
  const [biz, setBiz] = useState({ businessName: start?.settings.businessName ?? "", city: start?.settings.city ?? "", region: start?.settings.region ?? "" });
  const [depth, setDepth] = useState(start?.settings.maxPages && [100, 500, 1500].includes(start.settings.maxPages) ? start.settings.maxPages : 500);
  const [pick, setPick] = useState({ gsc: google.gscSite, ga: google.gaProperty });
  const [error, setError] = useState("");
  const [busy, go] = useTransition();

  const next = (to: number, save: Partial<SiteSettings> = {}) => go(async () => {
    setError("");
    if (project) {
      const r = await saveSettings(project.id, { ...save, setupStep: SAVED[to] });
      if (!r.ok) { setError(r.error); return; }
    }
    setStep(to);
  });

  const submitSite = () => go(async () => {
    setError("");
    const r = await addSite(address, project?.id);
    if (!r.ok) { setError(r.error); return; }
    setProject({ id: r.id, domain: r.domain, startUrl: r.startUrl });
    // keep the project in the address, so a reload (or coming back from Google's sign-in) picks up here
    window.history.replaceState(null, "", `/gmb/site-audit/new?project=${r.id}`);
    setMovedTo(r.movedTo);
    await saveSettings(r.id, { setupStep: "business" });
    setStep(1);
  });

  const o = google.options, linked = !!o;
  const saveData = () => go(async () => {
    setError("");
    if (!project) return;
    const r = await pickGoogle(project.id, pick.gsc, pick.ga);
    if (!r.ok) { setError(r.error); return; }
    const s = await saveSettings(project.id, { setupStep: "depth" });
    if (!s.ok) { setError(s.error); return; }
    setStep(3);
  });

  const launch = () => go(async () => {
    setError("");
    if (!project) return;
    const r = await startAudit(project.id, { ...biz, maxPages: depth });
    if (r && !r.ok) setError(r.error);
  });

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col" aria-label="Set-up steps">
        {STEPS.map((s, i) => (
          <li key={s} className={cx("flex shrink-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-sm",
            i === step ? "border-brand-400 bg-brand-50 font-semibold text-brand-800" : i < step ? "border-[var(--pgx-card-border)] bg-surface text-slate-700" : "border-[var(--pgx-card-border)] bg-surface text-slate-400")}
            aria-current={i === step ? "step" : undefined}>
            <span className={cx("grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold", i < step ? "bg-emerald-500 text-white" : i === step ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500")}>
              {i < step ? <Icon name="check" size={13} /> : i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>

      <section className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-6 shadow-[var(--pgx-card-shadow)] sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Step {step + 1} of {STEPS.length}</p>

        {step === 0 && (
          <form onSubmit={(e) => { e.preventDefault(); submitSite(); }} className="mt-2 space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Which site are we auditing?</h2>
              <p className="mt-1 text-sm text-slate-500">We read it the way a search engine does, so give the address a customer would visit.</p>
            </div>
            <Field label="Website address" hint="No need for https or www. If it redirects somewhere else, we follow it and tell you.">
              <Input autoFocus value={address} onChange={(e) => setAddress(e.target.value)} placeholder="example.com" className="h-11 text-base" />
            </Field>
            <Button disabled={busy || !address.trim()}>{busy ? "Checking the site…" : "Continue"}</Button>
          </form>
        )}

        {step === 1 && (
          <form onSubmit={(e) => { e.preventDefault(); next(2, biz); }} className="mt-2 space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Tell us about the business</h2>
              <p className="mt-1 text-sm text-slate-500">Optional. It names the client report and says which area the site serves.</p>
            </div>
            {project && (
              <p className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
                <Icon name="check" size={13} /> Reached {new URL(project.startUrl).host}{movedTo ? ` (the address you typed redirects here)` : ""}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Business name" hint="As customers would say it" className="sm:col-span-2">
                <Input value={biz.businessName} onChange={(e) => setBiz({ ...biz, businessName: e.target.value })} placeholder="Acme Plumbing" maxLength={120} />
              </Field>
              <Field label="Main city or town" hint="Where most customers are">
                <Input value={biz.city} onChange={(e) => setBiz({ ...biz, city: e.target.value })} placeholder="Jaipur" maxLength={80} />
              </Field>
              <Field label="Region or state" hint="Optional">
                <Input value={biz.region} onChange={(e) => setBiz({ ...biz, region: e.target.value })} placeholder="Rajasthan" maxLength={80} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => setStep(0)} disabled={busy}>Back</Button>
              <Button disabled={busy}>{busy ? "Saving…" : "Continue"}</Button>
            </div>
          </form>
        )}

        {step === 2 && project && (
          <div className="mt-2 space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Connect your data</h2>
              <p className="mt-1 text-sm text-slate-500">Optional, free and read-only. With Google Search Console the report shows the searches people used, clicks, positions and rank movement, and four more checks run. Google Analytics adds visits and where they came from.</p>
            </div>
            {google.notice && <p role="status" className={cx("rounded-xl border px-3 py-2 text-sm", google.notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700")}>{google.notice.text}</p>}
            {!linked ? (
              <div className="grid gap-4 rounded-xl border border-[var(--pgx-card-border)] p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name="globe" size={18} /></span>
                  <div>
                    <p className="font-semibold text-slate-900">Google Search Console and Analytics</p>
                    <p className="mt-0.5 text-sm text-slate-500">{google.ready ? "Sign in with the Google account that can see this site: yours, or the client's. Nothing in Google is changed." : "Google sign-in is not set up yet. An admin can add the Google OAuth client in Settings; until then, skip this step."}</p>
                  </div>
                </div>
                {google.ready && <a href={`/api/oauth/google/data?project=${project.id}&from=setup`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"><Icon name="globe" size={15} /> Connect Google</a>}
              </div>
            ) : (
              <div className="space-y-4 rounded-xl border border-[var(--pgx-card-border)] p-4">
                <p className="flex flex-wrap items-center gap-2 text-sm"><span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200"><Icon name="check" size={12} /> Connected</span><span className="text-slate-500">as</span><span className="font-medium text-slate-900">{o!.email}</span>
                  <a href={`/api/oauth/google/data?project=${project.id}&from=setup`} className="ml-auto text-xs font-medium text-brand-700 hover:underline">Use another account</a></p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Search Console property" hint={o!.gscErr ? <GoogleErrorText text={o!.gscErr} /> : (!o!.hasGsc ? "Search Console was not ticked at sign-in." : !o!.gsc.length ? "This account has no Search Console property." : "The match for this site is picked for you.")}>
                    <select value={pick.gsc} onChange={(e) => setPick({ ...pick, gsc: e.target.value })} className={select}>
                      <option value="">Don&apos;t read Search Console</option>
                      {o!.gsc.map((x) => <option key={x} value={x}>{x.replace(/^sc-domain:/, "Domain: ")}</option>)}
                    </select>
                  </Field>
                  <Field label="Analytics (GA4) property" hint={o!.gaErr ? <GoogleErrorText text={o!.gaErr} /> : (!o!.hasGa ? "Analytics was not ticked at sign-in." : !o!.ga.length ? "This account has no GA4 property." : "Optional.")}>
                    <select value={pick.ga} onChange={(e) => setPick({ ...pick, ga: e.target.value })} className={select}>
                      <option value="">Don&apos;t read Analytics</option>
                      {o!.ga.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </Field>
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => setStep(1)} disabled={busy}>Back</Button>
              {linked
                ? <Button onClick={saveData} disabled={busy}>{busy ? "Saving…" : "Continue"}</Button>
                : <Button variant="secondary" onClick={() => next(3)} disabled={busy}>{busy ? "Saving…" : "Skip for now"}</Button>}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-2 space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">How deep should we crawl?</h2>
              <p className="mt-1 text-sm text-slate-500">Bigger crawls find more but take longer. You can change this in the settings any time.</p>
            </div>
            <div role="radiogroup" aria-label="Crawl depth" className="grid gap-3 sm:grid-cols-3">
              {DEPTHS.map((d) => (
                <button key={d.v} type="button" role="radio" aria-checked={depth === d.v} onClick={() => setDepth(d.v)}
                  className={cx("rounded-xl border-2 p-4 text-left transition", depth === d.v ? "border-brand-500 bg-brand-50 ring-2 ring-brand-200" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-300")}>
                  <span className="block font-semibold text-slate-900">{d.label}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">{d.hint}</span>
                  <span className="mt-3 block font-mono text-sm font-semibold text-brand-700">up to {d.v.toLocaleString("en-IN")} pages</span>
                </button>
              ))}
            </div>
            <p className="text-sm text-slate-500">We stop early when the site is smaller than the limit. Pages are read a few a second, politely.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => setStep(2)} disabled={busy}>Back</Button>
              <Button onClick={() => next(4, { maxPages: depth })} disabled={busy}>{busy ? "Saving…" : "Continue"}</Button>
            </div>
          </div>
        )}

        {step === 4 && project && (
          <div className="mt-2 space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Ready to start</h2>
              <p className="mt-1 text-sm text-slate-500">Here is what we will do. The report fills in as each part lands; you can leave the page.</p>
            </div>
            <dl className="divide-y divide-[var(--pgx-card-border)] rounded-xl border border-[var(--pgx-card-border)]">
              {[
                ["Site", new URL(project.startUrl).host],
                ["Business", biz.businessName || "Not set"],
                ["Service area", [biz.city, biz.region].filter(Boolean).join(", ") || "Not set"],
                ["Your data", linked ? [pick.gsc && `Search Console (${pick.gsc.replace(/^sc-domain:/, "")})`, pick.ga && `Analytics (${o?.ga.find((x) => x.id === pick.ga)?.name ?? "GA4"})`].filter(Boolean).join(" and ") || `Google connected as ${o!.email}, no property picked` : "Not connected. You can connect Google later in the audit's Settings."],
                ["Crawl depth", `Up to ${depth.toLocaleString("en-IN")} pages`],
                ["Also checked", `robots.txt and sitemaps, mobile speed (Google PageSpeed), HTTPS and security headers, AI crawler access${pick.gsc && linked ? ", the four Search Console checks" : ""}`],
              ].map(([k, v]) => (
                <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-[150px_minmax(0,1fr)]">
                  <dt className="text-sm text-slate-500">{k}</dt><dd className="text-sm font-medium text-slate-900">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" onClick={() => setStep(3)} disabled={busy}>Back</Button>
              <GlowButton onClick={launch} disabled={busy}>{busy ? "Starting…" : <><Icon name="globe" size={16} /> Start the audit</>}</GlowButton>
            </div>
          </div>
        )}

        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <p className="mt-6 border-t border-[var(--pgx-card-border)] pt-4 text-sm"><Link href="/gmb/site-audit" className="font-medium text-slate-500 hover:text-slate-800">Cancel</Link></p>
      </section>
    </div>
  );
}
