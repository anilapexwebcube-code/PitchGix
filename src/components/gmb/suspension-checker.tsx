"use client";
// Google Business Profile suspension check: find a listing (name with suggestions, Maps link or Place ID),
// check it on the server against Google's rules, and show the risk, each check and the fix / appeal plan.
// Used in the app (/gmb/suspension-check) and as a free tool (/gbp-suspension-checker).
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Input } from "@/components/ui";
import { CountUp, GlowButton, GlowCard, ShimmerText } from "@/components/premium";
import { Icon, type IconName } from "@/components/icons";
import { usePlaceSuggest } from "@/components/gmb/place-suggest";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { agoDays } from "@/lib/gmb/extension";
import { pingExtension, readListingWithExtension } from "@/lib/gmb/extension-bridge";
import { parseReviewInput, ReviewLinkInputError } from "@/lib/gmb/review-link";
import {
  AREA_LABEL, COUNT_LABEL, LEVEL_LABEL, STATE_NOTE, reportFileName, reportText, sourceNote,
  type Area, type CheckResult, type Level, type SuspensionReport, type Verdict,
} from "@/lib/gmb/suspension";
import { RANK_TONES } from "@/lib/gmb/visibility";

type Choice = { placeId: string; name: string; address: string };
type Seal = { exp: number; sig: string };
/** which page the tool is on: the signed-in app or the free public page */
type Page = "app" | "public";
type ClientReviews = { sortedNewest: boolean; items: { stars: number | null; text: string; ageDays: number | null }[] };

class CheckError extends Error {}

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isChoice = (v: unknown): v is Choice => record(v) && typeof v.placeId === "string" && typeof v.name === "string" && typeof v.address === "string";
const isReport = (v: unknown): v is SuspensionReport => record(v) && v.version === 1 && Array.isArray(v.checks) && typeof v.score === "number";
const isSeal = (v: unknown): v is Seal => record(v) && typeof v.exp === "number" && typeof v.sig === "string";

async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new CheckError("We couldn’t reach the server. Check your connection and try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!record(data)) throw new CheckError("The server sent an unexpected answer. Please try again.");
  if (!response.ok) throw new CheckError(typeof data.message === "string" ? data.message : "That didn’t work. Please try again.");
  return data;
}

const looksLikeName = (text: string) => {
  try { return parseReviewInput(text).kind === "search"; } catch { return false; }
};

// ---------- Look ----------

/** Level colours from the six shared rank colours, so every GMB tool speaks the same colour language. */
const LEVEL_TONE: Record<Level, { fill: string; ink: string; badge: "green" | "amber" | "red" }> = {
  low: { fill: RANK_TONES.excellent.fill, ink: RANK_TONES.excellent.ink, badge: "green" },
  moderate: { fill: RANK_TONES.medium.fill, ink: RANK_TONES.medium.ink, badge: "amber" },
  high: { fill: RANK_TONES.low.fill, ink: RANK_TONES.low.ink, badge: "amber" },
  severe: { fill: RANK_TONES.poor.fill, ink: RANK_TONES.poor.ink, badge: "red" },
};

const VERDICT: Record<Verdict, { label: string; icon: IconName; chip: string; dot: string }> = {
  risk: { label: "Risk", icon: "alert", chip: "border-red-200 bg-red-50 text-red-700", dot: "bg-red-500" },
  warn: { label: "Check", icon: "alert", chip: "border-amber-200 bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  info: { label: "Note", icon: "sparkle", chip: "border-sky-200 bg-sky-50 text-sky-700", dot: "bg-sky-500" },
  unknown: { label: "Not checked", icon: "eye", chip: "border-slate-200 bg-slate-50 text-slate-600", dot: "bg-slate-400" },
  pass: { label: "OK", icon: "check", chip: "border-emerald-200 bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
};

const AREA_ICON: Record<Area, IconName> = {
  status: "pin", name: "tag", address: "home", category: "lists", contact: "external", duplicates: "copy", reviews: "star", hours: "clock", content: "templates",
};

const STEPS = [
  "Opening the listing on Google Maps",
  "Searching Google Maps for its own name",
  "Looking for duplicates and shared phone numbers nearby",
  "Reading the website for name, phone and review gating",
  "Checking reviews and hours",
  "Scoring it against Google’s rules",
];

function Progress({ step, name }: { step: number; name: string }) {
  return (
    <GlowCard className="p-5 sm:p-6" role="status" aria-live="polite">
      <p className="flex items-center gap-2.5 text-sm font-semibold text-brand-700">
        <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
        <ShimmerText>{name ? `Checking ${name}…` : "Checking the listing…"}</ShimmerText>
      </p>
      <ol className="mt-4 grid gap-2.5 text-sm">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-3 transition-opacity ${i > step ? "opacity-40" : ""}`}>
            <span className={`grid size-6 shrink-0 place-items-center rounded-full text-[0.6875rem] font-bold ${i < step ? "bg-emerald-50 text-emerald-700" : i === step ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-500"}`}>
              {i < step ? <Icon name="check" size={13} strokeWidth={3} /> : i + 1}
            </span>
            <span className={i === step ? "font-medium text-slate-900" : "text-slate-600"}>{s}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-slate-500">This takes 10 to 30 seconds. Nothing is changed on the listing.</p>
    </GlowCard>
  );
}

function Gauge({ score, level }: { score: number; level: Level }) {
  const tone = LEVEL_TONE[level];
  const r = 52, c = 2 * Math.PI * r * 0.75;
  return (
    <div className="relative size-40 shrink-0" role="img" aria-label={`Risk score ${score} out of 100, ${LEVEL_LABEL[level]}`}>
      <svg viewBox="0 0 128 128" className="size-full -rotate-[225deg]" aria-hidden="true">
        <circle cx="64" cy="64" r={r} fill="none" strokeWidth="11" strokeLinecap="round" strokeDasharray={`${c} 999`} style={{ stroke: "var(--pgx-track)" }} />
        {score > 0 && (
          <circle className="pgx-gauge" cx="64" cy="64" r={r} fill="none" strokeWidth="11" strokeLinecap="round"
            strokeDasharray={`${c} 999`} strokeDashoffset={c * (1 - score / 100)}
            style={{ stroke: tone.fill, "--pgx-gauge-empty": c } as CSSProperties} />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center" aria-hidden="true">
        <div>
          <p className="font-mono text-[2.5rem] font-semibold leading-none tracking-[-0.04em] text-slate-900 tabular-nums"><CountUp to={score} duration={1.1} /></p>
          <p className="mt-1 text-[0.6875rem] font-medium uppercase tracking-[.08em] text-slate-500">risk / 100</p>
        </div>
      </div>
    </div>
  );
}

function Basis({ c }: { c: CheckResult }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {c.basis.map((b) => (
        <li key={b.url}>
          <a href={b.url} target="_blank" rel="noopener noreferrer"
            className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-xs text-slate-700 hover:border-brand-300 hover:text-brand-700">
            <span className={`shrink-0 rounded px-1 py-px text-[0.625rem] font-semibold uppercase ${b.kind === "google" ? "bg-brand-50 text-brand-700" : "bg-violet-50 text-violet-700"}`}>
              {b.kind === "google" ? "Google" : "Industry"}
            </span>
            <span className="truncate">{b.label}</span>
            <Icon name="external" size={11} className="shrink-0 opacity-60" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function CheckRow({ c, open }: { c: CheckResult; open: boolean }) {
  const v = VERDICT[c.verdict];
  const act = c.verdict === "risk" || c.verdict === "warn" || c.verdict === "info";
  return (
    <li>
      <details open={open} className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-3.5 hover:bg-surface-2 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 sm:flex sm:gap-3">
            <span className={`mb-1.5 inline-flex shrink-0 items-center justify-center gap-1 rounded-full border px-2 py-0.5 text-[0.6875rem] font-semibold sm:mb-0 sm:mt-0.5 sm:w-[92px] sm:self-start ${v.chip}`}>
              <Icon name={v.icon} size={11} strokeWidth={2.6} />{v.label}
            </span>
            <span className="block min-w-0">
              <span className="block text-sm font-semibold text-slate-900">{c.title}</span>
              <span className="mt-0.5 block text-[0.8125rem] leading-5 text-slate-600">{c.found}</span>
            </span>
          </span>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"
            className="mt-1 shrink-0 text-slate-400 transition-transform group-open:rotate-180 print:hidden"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div className="space-y-3 px-4 pb-4 sm:pl-[124px] sm:pr-5">
          <p className="text-[0.8125rem] leading-5 text-slate-700"><span className="font-semibold text-slate-900">Google’s rule: </span>{c.rule}</p>
          {act && c.fix.length > 0 && (
            <div>
              <p className="text-[0.8125rem] font-semibold text-slate-900">What to do</p>
              <ul className="mt-1 space-y-1">
                {c.fix.map((f) => (
                  <li key={f} className="flex gap-2 text-[0.8125rem] leading-5 text-slate-700"><span className="mt-0.5 text-brand-600"><Icon name="check" size={13} /></span>{f}</li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <p className="mb-1.5 text-[0.6875rem] font-semibold uppercase tracking-[.08em] text-slate-500">Based on</p>
            <Basis c={c} />
          </div>
          <p className="flex gap-1.5 text-xs leading-5 text-slate-500"><Icon name="eye" size={13} className="mt-0.5 shrink-0" /><span><span className="font-medium">What this can’t see: </span>{c.limits}</span></p>
        </div>
      </details>
    </li>
  );
}

type Filter = "attention" | "all" | "pass" | "unknown";

function Checks({ report }: { report: SuspensionReport }) {
  const attention = report.checks.filter((c) => c.verdict === "risk" || c.verdict === "warn");
  const [filter, setFilter] = useState<Filter>(attention.length ? "attention" : "all");
  const shown = report.checks.filter((c) => filter === "all" ? true : filter === "attention" ? c.verdict === "risk" || c.verdict === "warn" : filter === "pass" ? c.verdict === "pass" : c.verdict === "unknown" || c.verdict === "info");
  const areas = [...new Set(shown.map((c) => c.area))];
  const chip = (key: Filter, label: string, n: number) => (
    <button key={key} type="button" onClick={() => setFilter(key)} aria-pressed={filter === key}
      className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${filter === key ? "border-transparent bg-btn text-btn-fg shadow-sm" : "border-line bg-surface text-slate-600 hover:border-slate-300 hover:text-slate-900"}`}>
      {label} · {n}
    </button>
  );
  return (
    <section aria-labelledby="checks-title" className="overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <h2 id="checks-title" className="text-[0.9375rem] font-semibold text-slate-900">{report.checks.length} checks against Google’s rules</h2>
        <div className="flex gap-1.5 overflow-x-auto print:hidden" role="group" aria-label="Show checks">
          {chip("attention", "Needs attention", attention.length)}
          {chip("all", "All", report.checks.length)}
          {chip("pass", "OK", report.counts.pass)}
          {chip("unknown", "Notes and not checked", report.counts.unknown + report.counts.info)}
        </div>
      </header>
      {shown.length === 0
        ? <p className="px-5 py-10 text-center text-sm text-slate-500">Nothing here. {filter === "attention" ? "No check needs attention." : ""}</p>
        : areas.map((area) => (
          <div key={area} className="border-b border-line last:border-b-0">
            <h3 className="flex items-center gap-2 bg-surface-2 px-4 py-2 text-[0.6875rem] font-semibold uppercase tracking-[.08em] text-slate-500 sm:px-5">
              <Icon name={AREA_ICON[area]} size={13} />{AREA_LABEL[area]}
            </h3>
            <ul className="divide-y divide-line">
              {shown.filter((c) => c.area === area).map((c) => <CheckRow key={c.key} c={c} open={false} />)}
            </ul>
          </div>
        ))}
    </section>
  );
}

function Recovery({ report }: { report: SuspensionReport }) {
  const r = report.recovery;
  const body = (
    <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] sm:p-6">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">The reinstatement path</h3>
        <ol className="relative mt-4 space-y-5 border-l border-brand-200 pl-6">
          {r.steps.map((s, i) => (
            <li key={s.title} className="relative">
              <span className="absolute -left-[37px] grid size-6 place-items-center rounded-full border border-brand-200 bg-surface text-[0.6875rem] font-bold text-brand-700">{i + 1}</span>
              <p className="text-sm font-semibold text-slate-900">{s.title}</p>
              <p className="mt-1 text-[0.8125rem] leading-5 text-slate-600">{s.text}</p>
              {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">Google’s page<Icon name="external" size={11} /></a>}
            </li>
          ))}
        </ol>
      </div>
      <div className="space-y-5">
        {r.fixFirst.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">Fix these before you appeal</p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[0.8125rem] leading-5 text-amber-900">
              {r.fixFirst.slice(0, 8).map((f) => <li key={f}>{f}</li>)}
            </ol>
          </div>
        )}
        <div className="rounded-xl border border-line bg-surface-2 p-4">
          <p className="text-sm font-semibold text-slate-900">Evidence Google accepts</p>
          <ul className="mt-2 space-y-1.5">
            {r.evidence.map((e) => (
              <li key={e} className="flex gap-2 text-[0.8125rem] leading-5 text-slate-700">
                <span aria-hidden="true" className="mt-0.5 grid size-4 shrink-0 place-items-center rounded border border-slate-300 bg-surface" />{e}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-800">Don’t</p>
          <ul className="mt-2 space-y-1.5 text-[0.8125rem] leading-5 text-red-800">
            {r.dont.map((d) => <li key={d} className="flex gap-2"><Icon name="x" size={13} className="mt-0.5 shrink-0" />{d}</li>)}
          </ul>
        </div>
        <div className="rounded-xl border border-line p-4 text-[0.8125rem] leading-5 text-slate-600">
          <p className="font-semibold text-slate-900">Soft or hard suspension?</p>
          <p className="mt-1">These are industry words; Google only says “suspended or disabled”. A <b>hard</b> suspension removes the listing from Search and Maps. A <b>soft</b> one (disabled) keeps it visible but locks the owner out, so it can’t be seen from outside: only Business Profile shows it.</p>
        </div>
      </div>
    </div>
  );
  return (
    <section aria-labelledby="recovery-title" className={`overflow-hidden rounded-2xl border bg-surface shadow-[var(--pgx-card-shadow)] ${r.urgent ? "border-red-200" : "border-[var(--pgx-card-border)]"}`}>
      <details open={r.urgent} className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-3">
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${r.urgent ? "bg-red-50 text-red-700" : "bg-brand-50 text-brand-700"}`}><Icon name="shield" size={19} /></span>
            <span>
              <span id="recovery-title" className="block text-[0.9375rem] font-semibold text-slate-900">{r.urgent ? "Fix and appeal plan" : "If this profile is ever suspended"}</span>
              <span className="block text-[0.8125rem] text-slate-500">What to fix, what evidence to prepare, and Google’s appeal steps.</span>
            </span>
          </span>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="shrink-0 text-slate-400 transition-transform group-open:rotate-180 print:hidden"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div className="border-t border-line">{body}</div>
      </details>
    </section>
  );
}

/** Copies text, with the same fallback as the review link tool for browsers that refuse the Clipboard API. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    try { return document.execCommand("copy"); } catch { return false; } finally { field.remove(); }
  }
}

/** The app's own share window (like the grid scan's), not the system share sheet. */
function ShareDialog({ report, link, open, onClose }: { report: SuspensionReport; link: string; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (open) ref.current?.showModal(); else ref.current?.close();
  }, [open]);
  const message = `Google Business Profile suspension check for ${report.business.name || "this business"}: ${report.headline}. Risk ${report.score}/100. ${link}`;
  const copy = async (text: string, what: string) => setCopied(await copyText(text) ? `${what} copied.` : "Couldn’t copy. Select the link and copy it.");
  return (
    <dialog ref={ref} aria-label="Share this check" onClose={() => { setCopied(""); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="pgx-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-surface p-0 text-slate-900 shadow-2xl">
      {open && (
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Share this check</h2>
            <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Icon name="x" size={18} /></button>
          </div>
          <p className="text-sm text-slate-600">The link runs the same check again, so whoever opens it sees the listing as it is then. The report itself is not saved.</p>
          <Input readOnly value={link} aria-label="Link to this check" className="mt-3 w-full font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={() => copy(link, "Link")}><Icon name="copy" size={14} />Copy link</Button>
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"
              className="pgx-press inline-flex h-8 items-center gap-1.5 rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-3 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Icon name="send" size={13} />WhatsApp
            </a>
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1 px-2 text-xs font-medium text-brand-700 hover:underline">Open<Icon name="external" size={12} /></a>
          </div>
          <p role="status" aria-live="polite" className="mt-2 min-h-4 text-xs font-medium text-emerald-700">{copied}</p>
        </div>
      )}
    </dialog>
  );
}

const FORMATS = {
  pdf: { label: "PDF", busy: "Making the PDF…", type: "pdf" },
  docx: { label: "Word", busy: "Making the Word file…", type: "wordprocessingml" },
} as const;

function ShareBar({ report, seal, page, link, onAgain }: { report: SuspensionReport; seal: Seal; page: Page; link: string; onAgain: () => void }) {
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<keyof typeof FORMATS | null>(null);
  const [sharing, setSharing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (text: string) => {
    setDone(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(""), 2200);
  };

  // One click: the server makes the file and the browser saves it, like the audit's PDF and Word buttons.
  async function download(format: keyof typeof FORMATS) {
    setBusy(format);
    setError("");
    try {
      let res: Response;
      try {
        res = await fetch("/api/gmb/suspension-check/download", {
          method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
          body: JSON.stringify({ format, report: JSON.stringify(report), seal, page }),
        });
      } catch {
        throw new CheckError("We couldn’t reach the server. Check your connection and try again.");
      }
      if (!res.ok || !(res.headers.get("content-type") || "").includes(FORMATS[format].type)) {
        const body = await res.json().catch(() => null) as { message?: string } | null;
        throw new CheckError(body?.message || "The file couldn’t be made. Please try again.");
      }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = reportFileName(report, format);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      flash(`${FORMATS[format].label} downloaded`);
    } catch (e) {
      setError(e instanceof CheckError ? e.message : "The file couldn’t be made. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const spin = <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />;
  return (
    <div className="flex flex-col gap-1.5 print:hidden xl:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setSharing(true)}><Icon name="share" size={14} />Share</Button>
        <Button variant="secondary" size="sm" onClick={async () => flash(await copyText(reportText(report, link)) ? "Report copied" : "Couldn’t copy. Download the PDF instead.")}>
          <Icon name="copy" size={14} />Copy report
        </Button>
        {(["pdf", "docx"] as const).map((format) => (
          <Button key={format} variant="secondary" size="sm" onClick={() => download(format)} disabled={busy != null}>
            {busy === format ? <>{spin}{FORMATS[format].busy}</> : <><Icon name="download" size={14} />{FORMATS[format].label}</>}
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={onAgain}><Icon name="refresh" size={14} />Check another</Button>
        <span role="status" aria-live="polite" className="text-xs font-medium text-emerald-700">{done}</span>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <ShareDialog report={report} link={link} open={sharing} onClose={() => setSharing(false)} />
    </div>
  );
}

function Result({ report, seal, page, link, onAgain }: { report: SuspensionReport; seal: Seal; page: Page; link: string; onAgain: () => void }) {
  const note = STATE_NOTE[report.state];
  const b = report.business;
  const checked = new Date(report.checkedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="space-y-5" data-suspension-report>
      <GlowCard className="p-5 sm:p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <div className="flex justify-center md:block"><Gauge score={report.score} level={report.level} /></div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={LEVEL_TONE[report.level].badge} dot>{LEVEL_LABEL[report.level]}</Badge>
              <span className="text-xs text-slate-500">Checked {checked}</span>
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl" style={{ textWrap: "balance" }}>{report.headline}</h2>
            <p className="mt-1.5 text-sm leading-6 text-slate-600">{report.summary}</p>
            <ul className="mt-4 flex flex-wrap gap-2 text-xs" aria-label="Checks by result">
              {(["risk", "warn", "pass", "info", "unknown"] as const).filter((k) => report.counts[k]).map((k) => (
                <li key={k} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${VERDICT[k].chip}`}>
                  <span className={`size-1.5 rounded-full ${VERDICT[k].dot}`} aria-hidden="true" />{report.counts[k]} {COUNT_LABEL[k]}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-4 border-t border-line pt-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <BizPhoto name={b.name} photo={b.photo} size={44} />
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 sm:truncate">{b.name || "This business"}</p>
              <p className="line-clamp-2 text-xs text-slate-500 sm:truncate">{[b.category, b.address].filter(Boolean).join(" · ")}</p>
              {b.rating != null && <p className="text-xs text-slate-600"><span className="text-amber-500">★</span> {b.rating.toFixed(1)}{b.reviews != null && ` · ${b.reviews.toLocaleString("en-IN")} reviews`}</p>}
            </div>
            {b.mapsUrl && (
              <a href={b.mapsUrl} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50 print:hidden">
                Maps<Icon name="external" size={12} />
              </a>
            )}
          </div>
          <ShareBar report={report} seal={seal} page={page} link={link} onAgain={onAgain} />
        </div>
      </GlowCard>

      {note && (
        <div className={`flex gap-3 rounded-2xl border p-4 text-sm leading-6 ${note.tone === "red" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`} role="alert">
          <Icon name="alert" size={18} className="mt-0.5 shrink-0" /><p>{note.text}</p>
        </div>
      )}

      {report.recovery.urgent && <Recovery report={report} />}
      <Checks report={report} />
      {!report.recovery.urgent && <Recovery report={report} />}

      <p className="text-xs leading-5 text-slate-500">{sourceNote(report)}</p>
    </div>
  );
}

// ---------- The tool ----------

type Phase = { kind: "idle" } | { kind: "choose"; choices: Choice[] } | { kind: "running"; name: string } | { kind: "done"; report: SuspensionReport; seal: Seal };

export function SuspensionChecker({ page = "public", useExtension = false, idle }: {
  /** where the tool is: "app" makes shared and downloaded links open the app page */
  page?: Page;
  /** offer reading the newest reviews with the PitchGix extension (signed-in app) */
  useExtension?: boolean;
  /** shown under the form until a check runs */
  idle?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [step, setStep] = useState(0);
  const [extension, setExtension] = useState(false);
  const [withReviews, setWithReviews] = useState(true);
  const [link, setLink] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const running = phase.kind === "running";

  const suggest = usePlaceSuggest({
    term: query,
    enabled: !running && looksLikeName(query),
    onPick: (p) => { setQuery(p.name); void check({ placeId: p.placeId, name: p.name, address: p.address }); },
  });

  // A shared link (?place=ChIJ…) checks that listing straight away.
  useEffect(() => {
    const placeId = new URLSearchParams(window.location.search).get("place");
    let live = true;
    Promise.resolve().then(() => { if (live && placeId && /^ChIJ[\w-]{10,}$/.test(placeId)) void check({ placeId, name: "", address: "" }); });
    if (useExtension) pingExtension().then((v) => { if (live) setExtension(v !== null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  // The steps move on while the server works, so the wait shows what is happening.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 3200);
    return () => clearInterval(t);
  }, [running]);

  async function readReviews(placeId: string): Promise<ClientReviews | undefined> {
    if (!extension || !withReviews) return undefined;
    const url = `https://www.google.com/maps/search/?api=1&query=Google&query_place_id=${encodeURIComponent(placeId)}`;
    const read = await readListingWithExtension(url, 40, () => {}, { hidden: true, waitMs: 90_000 });
    if (!read.ok) return undefined;
    return {
      sortedNewest: read.reviews.sortedNewest,
      items: read.reviews.list.slice(0, 60).map((r) => ({ stars: r.stars != null && r.stars >= 1 && r.stars <= 5 ? Math.round(r.stars) : null, text: r.text.slice(0, 2000), ageDays: agoDays(r.ago) })),
    };
  }

  async function check(choice: Choice) {
    setError("");
    setStep(0);
    suggest.close();
    setPhase({ kind: "running", name: choice.name });
    try {
      const reviews = await readReviews(choice.placeId);
      const data = await post("/api/gmb/suspension-check", { placeId: choice.placeId, ...(reviews ? { reviews } : {}) });
      if (!isReport(data.report) || !isSeal(data.seal)) throw new CheckError("The server sent an unexpected answer. Please try again.");
      const url = new URL(window.location.href);
      url.search = `?place=${encodeURIComponent(data.report.placeId)}`;
      window.history.replaceState(null, "", url);
      setLink(url.toString());
      setPhase({ kind: "done", report: data.report, seal: data.seal });
      requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (e) {
      setPhase({ kind: "idle" });
      setError(e instanceof CheckError ? e.message : "Something went wrong. Please try again.");
    }
  }

  async function search(text: string) {
    setBusy("Looking for the business on Google…");
    const data = await post("/api/gmb/search-places", { query: text });
    const places = Array.isArray(data.places) ? data.places.filter(isChoice) : [];
    if (!places.length) throw new CheckError(`No business matched “${text}”. Check the spelling, or add the city or street.`);
    if (places.length === 1) return check(places[0]);
    setPhase({ kind: "choose", choices: places });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    suggest.close();
    const text = query.trim();
    if (!text) { setError("Type the business name and city, or paste its Google Maps link or Place ID."); return; }
    try {
      const parsed = parseReviewInput(text);
      if (parsed.kind === "search") { await search(parsed.query); return; }
      let placeId = parsed.kind === "listing" ? parsed.placeId : null;
      let cid = parsed.kind === "listing" ? parsed.cid : null;
      if (parsed.kind === "resolve") {
        setBusy("Opening the Google Maps link…");
        const data = await post("/api/gmb/resolve-maps-link", { url: parsed.url });
        if (typeof data.placeId === "string") placeId = data.placeId;
        else if (typeof data.cid === "string") cid = data.cid;
        else if (typeof data.searchQuery === "string") { await search(data.searchQuery); return; }
        else throw new CheckError("That link doesn’t say which business it is. Open the business on Google Maps and copy its link again.");
      }
      if (!placeId && cid) {
        setBusy("Finding the business on Google…");
        const { listing } = await post("/api/gmb/search-places", { cid });
        if (!isChoice(listing)) throw new CheckError("Google sent an unexpected answer. Please try again.");
        placeId = listing.placeId;
      }
      if (!placeId) throw new CheckError("That doesn’t identify a business. Type its name and city instead.");
      await check({ placeId, name: "", address: "" });
    } catch (e) {
      setError(e instanceof CheckError || e instanceof ReviewLinkInputError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy("");
    }
  }

  function again() {
    setPhase({ kind: "idle" });
    setQuery("");
    setLink("");
    const url = new URL(window.location.href);
    url.search = "";
    window.history.replaceState(null, "", url);
    requestAnimationFrame(() => document.getElementById("suspension-input")?.focus());
  }

  const form = (
    <GlowCard className="p-5 sm:p-6">
      <form onSubmit={submit} noValidate>
        <label htmlFor="suspension-input" className="text-sm font-semibold text-slate-900">Which business?</label>
        <p id="suspension-help" className="mt-0.5 text-[0.8125rem] text-slate-500">Type its name and city and pick it from the list, or paste a Google Maps link or a Place ID.</p>
        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={17} /></span>
            <Input id="suspension-input" value={query} onChange={(e) => setQuery(e.target.value)} disabled={running} autoComplete="off" spellCheck={false}
              placeholder="e.g. Sharma Sweets Jaipur, or a maps.app.goo.gl link" aria-describedby="suspension-help" className="h-11 pl-10 text-[0.9375rem]" {...suggest.inputProps} />
            {suggest.list}
          </div>
          <GlowButton type="submit" disabled={running || Boolean(busy)} className="h-11 shrink-0 px-5 text-sm">
            {busy ? <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" /> : <Icon name="shield" size={16} />}
            Check the listing
          </GlowButton>
        </div>
        {extension && (
          <label className="mt-3 flex items-start gap-2 text-[0.8125rem] text-slate-600">
            <input type="checkbox" checked={withReviews} onChange={(e) => setWithReviews(e.target.checked)} className="mt-0.5" />
            <span>Also read the newest reviews with your PitchGix extension, to check how fast reviews arrive. A Google Maps window opens minimized for a few seconds.</span>
          </label>
        )}
        {busy && <p role="status" className="mt-3 text-[0.8125rem] text-brand-700"><ShimmerText>{busy}</ShimmerText></p>}
        {error && <p role="alert" className="mt-3 flex gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[0.8125rem] text-red-800"><Icon name="alert" size={15} className="mt-0.5 shrink-0" />{error}</p>}
      </form>
      {phase.kind === "choose" && (
        <div className="mt-4">
          <p className="text-[0.8125rem] font-medium text-slate-700">Google found several. Which one?</p>
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line">
            {phase.choices.map((c) => (
              <li key={c.placeId}>
                <button type="button" onClick={() => check(c)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-surface-2">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon name="store" size={15} /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{c.name}</span><span className="block truncate text-xs text-slate-500">{c.address}</span></span>
                  <Icon name="arrowRight" size={16} className="text-brand-700" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </GlowCard>
  );

  return (
    <div ref={top} className="scroll-mt-24 space-y-5">
      {phase.kind !== "done" && form}
      {(phase.kind === "idle" || phase.kind === "choose") && idle}
      {phase.kind === "running" && <Progress step={step} name={phase.name} />}
      {phase.kind === "done" && <Result report={phase.report} seal={phase.seal} page={page} link={link} onAgain={again} />}
    </div>
  );
}

/** What the tool checks, for the empty state and the public page. */
export function WhatWeCheck({ compact = false }: { compact?: boolean }) {
  const items: [IconName, string, string][] = [
    ["pin", "Listing status", "Removed from Maps, hidden from search, unclaimed, closed, or under a review restriction."],
    ["tag", "Business name", "Keywords, places, taglines and sales words that Google doesn’t allow."],
    ["home", "Address", "PO boxes, virtual offices and co-working, and the service-area rules."],
    ["lists", "Categories", "Spam-heavy and restricted types, and whether the website backs the category."],
    ["external", "Website and phone", "Redirects, directory links, toll-free numbers, and name/phone/address on the site."],
    ["copy", "Duplicates", "Listings with the same name next door, or the same phone on another business."],
    ["star", "Reviews", "Bursts, rewards for reviews, and review gating on the website."],
    ["clock", "Hours and content", "“Open 24 hours” misuse, and links or offers in the description."],
  ];
  return (
    <ul className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2 2xl:grid-cols-4"}`}>
      {items.map(([icon, title, text]) => (
        <li key={title} className="flex gap-3 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={icon} size={17} /></span>
          <span><span className="block text-sm font-semibold text-slate-900">{title}</span><span className="mt-0.5 block text-[0.8125rem] leading-5 text-slate-600">{text}</span></span>
        </li>
      ))}
    </ul>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="flex gap-2 text-xs leading-5 text-slate-500"><Icon name="shield" size={13} className="mt-0.5 shrink-0" />{children}</p>;
}
