"use client";
// The audit form visitors see on an agency's website (inside a frame), and its live preview in the settings.
// Three steps: the business, the searches it wants to be found for, and how to reach the person. Then the
// short audit runs step by step while the visitor watches, and ends with the score and the report link.
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { usePlaceSuggest, type PlaceSuggestion } from "@/components/gmb/place-suggest";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { MAX_WIDGET_KEYWORDS, lookText, onColor, safeColor, type WidgetLook } from "@/lib/gmb/widget/types";

type Phase =
  | { kind: "form" }
  | { kind: "running"; done: number; total: number; now: string }
  | { kind: "ready"; score: number | null; reportUrl: string | null; thanks: string }
  | { kind: "failed"; message: string };

const STEPS = ["Your business", "Searches", "Your details"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(body: object): Promise<Record<string, unknown>> {
  const res = await fetch("/api/embed/audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof data.message === "string" ? data.message : "Something went wrong. Please try again.");
  return data;
}

export function AuditWidgetForm({ widgetKey, look, preview = false, emails = false }: {
  widgetKey: string; look: WidgetLook;
  /** the owner's live preview: nothing is sent */
  preview?: boolean;
  /** the report is also emailed to the visitor */
  emails?: boolean;
}) {
  const text = lookText(look);
  const brand = safeColor(look.brandColor);
  const vars = { "--w-brand": brand, "--w-on": onColor(brand) } as CSSProperties;
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState<PlaceSuggestion | null>(null);
  const [keywords, setKeywords] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [company, setCompany] = useState("");
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const opened = useRef(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => { opened.current = Date.now(); }, []);

  // tell the page around the frame how tall the form is, so it never shows a scroll bar
  useEffect(() => {
    if (preview) return;
    let last = 0;
    const send = () => {
      // the form's own bottom edge: the page itself is never shorter than the frame, so it cannot shrink it
      const el = root.current;
      if (!el) return;
      const h = Math.ceil(el.getBoundingClientRect().bottom + window.scrollY + 6);
      if (h !== last) { last = h; window.parent?.postMessage({ type: "pgx-audit-height", key: widgetKey, height: h }, "*"); }
    };
    send();
    const timer = setInterval(send, 400);
    return () => clearInterval(timer);
  }, [preview, widgetKey]);

  const suggest = usePlaceSuggest({ term: query, enabled: !preview && !place, onPick: (p) => { setPlace(p); setQuery(p.name); setError(""); } });

  function addKeyword() {
    const k = typed.trim().replace(/\s+/g, " ");
    if (k.length < 2 || keywords.length >= MAX_WIDGET_KEYWORDS) return;
    if (!keywords.some((x) => x.toLowerCase() === k.toLowerCase())) setKeywords([...keywords, k]);
    setTyped("");
  }

  function next() {
    setError("");
    if (step === 0 && !place) return setError("Pick your business from the list.");
    if (step === 1 && typed.trim()) addKeyword();
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (preview) return setError("This is a preview: requests are not sent from here.");
    if (!place) { setStep(0); return setError("Pick your business from the list."); }
    if (!consent) return setError("Tick the box to agree to be contacted about your audit.");
    setPhase({ kind: "running", done: 0, total: 1, now: "Reading your Google listing" });
    try {
      const start = await call({
        action: "start", key: widgetKey, placeId: place.placeId, placeName: place.name, placeAddress: place.address, keywords, name, email, phone, consent, company,
        source: document.referrer.slice(0, 500), startedAt: opened.current,
      });
      if (start.ignored) return setPhase({ kind: "ready", score: null, reportUrl: null, thanks: text.thanksText });
      const id = String(start.id), token = String(start.token);
      for (let i = 0; i < 40; i++) {
        const v = await call({ action: "step", id, token });
        if (v.state === "checking") setPhase({ kind: "running", done: Number(v.done), total: Number(v.total), now: String(v.now) });
        else if (v.state === "ready") return setPhase({ kind: "ready", score: typeof v.score === "number" ? v.score : null, reportUrl: typeof v.reportUrl === "string" ? v.reportUrl : null, thanks: String(v.thanks) });
        else return setPhase({ kind: "failed", message: String(v.message) });
        await sleep(300);
      }
      setPhase({ kind: "ready", score: null, reportUrl: null, thanks: text.thanksText });
    } catch (err) {
      setPhase({ kind: "form" });
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  const input = "block h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[var(--w-brand)] focus:ring-3 focus:ring-[color-mix(in_srgb,var(--w-brand)_18%,transparent)]";
  const primary = "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--w-brand)] px-5 text-[15px] font-semibold text-[var(--w-on)] transition hover:brightness-110 disabled:opacity-60";
  const secondary = "inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50";

  return (
    <div ref={root} style={vars} className="w-full rounded-2xl border border-slate-300 bg-white p-5 text-slate-900 shadow-sm sm:p-7">
      {(look.logoUrl || look.brandName) && (
        <div className="mb-5 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the owner's logo, from any https address */}
          {look.logoUrl && <img src={look.logoUrl} alt="" className="h-9 max-w-40 object-contain" referrerPolicy="no-referrer" />}
          {look.brandName && <span className="text-sm font-semibold text-slate-700">{look.brandName}</span>}
        </div>
      )}

      {phase.kind === "form" && (
        <form onSubmit={submit} noValidate>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{text.heading}</h1>
          <p className="mt-1.5 text-sm leading-6 text-slate-600">{text.intro}</p>

          <ol className="mt-5 flex gap-2" aria-label="Steps">
            {STEPS.map((s, i) => (
              <li key={s} aria-current={i === step ? "step" : undefined} className="flex flex-1 flex-col gap-1.5">
                <span className={`h-1.5 rounded-full ${i <= step ? "bg-[var(--w-brand)]" : "bg-slate-200"}`} />
                <span className={`text-xs ${i === step ? "font-semibold text-slate-900" : "text-slate-500"}`}>{i + 1}. {s}</span>
              </li>
            ))}
          </ol>

          <div className="mt-5 min-h-36">
            {step === 0 && (
              <Label text="Which business should we audit?" hint="Type its name and city, then pick it from Google’s list.">
                {place ? (
                  <div className="flex items-center gap-3 rounded-xl border border-slate-300 bg-slate-50 p-3">
                    <BizPhoto name={place.name} photo={place.photo} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900">{place.name}</p>
                      <p className="truncate text-xs text-slate-500">{[place.category, place.address].filter(Boolean).join(" · ")}</p>
                    </div>
                    <button type="button" onClick={() => { setPlace(null); setQuery(""); }} className="text-sm font-medium text-[var(--w-brand)] hover:underline">Change</button>
                  </div>
                ) : (
                  <div className="relative">
                    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={preview ? "e.g. Sharma Sweets, Jaipur" : "e.g. Sharma Sweets, Jaipur"} autoComplete="off" className={input} {...suggest.inputProps} />
                    {suggest.list}
                  </div>
                )}
              </Label>
            )}

            {step === 1 && (
              <Label text="Which searches should customers find you for?" hint={`Up to ${MAX_WIDGET_KEYWORDS}, such as “dentist near me”. You can skip this.`}>
                <div className="flex gap-2">
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} disabled={keywords.length >= MAX_WIDGET_KEYWORDS}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKeyword(); } }} placeholder={keywords.length >= MAX_WIDGET_KEYWORDS ? "All searches added" : "e.g. best bakery near me"} className={input} />
                  <button type="button" onClick={addKeyword} disabled={!typed.trim() || keywords.length >= MAX_WIDGET_KEYWORDS} className={secondary}>Add</button>
                </div>
                {keywords.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {keywords.map((k) => (
                      <li key={k} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 py-1 pl-3 pr-1.5 text-sm text-slate-800">
                        {k}
                        <button type="button" aria-label={`Remove ${k}`} onClick={() => setKeywords(keywords.filter((x) => x !== k))} className="grid size-5 place-items-center rounded-full text-slate-500 hover:bg-slate-200">×</button>
                      </li>
                    ))}
                  </ul>
                )}
              </Label>
            )}

            {step === 2 && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Label text="Your name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" required className={input} /></Label>
                <Label text="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="email" required className={input} /></Label>
                {look.askPhone && <Label text="Phone (optional)"><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} autoComplete="tel" className={input} /></Label>}
                {/* only bots fill this in */}
                <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label>Company<input tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} /></label>
                </div>
                <label className="flex items-start gap-2.5 text-sm leading-5 text-slate-600 sm:col-span-2">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--w-brand)]" />
                  <span>Send me the audit, and {look.brandName || "the team"} may contact me about it.</span>
                </label>
              </div>
            )}
          </div>

          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
            {step > 0 ? <button type="button" onClick={() => { setError(""); setStep(step - 1); }} className={secondary}>Back</button> : <span />}
            {step < STEPS.length - 1
              ? <button type="button" onClick={next} className={primary}>Continue</button>
              : <button type="submit" className={primary}>{text.buttonText}</button>}
          </div>
        </form>
      )}

      {phase.kind === "running" && (
        <div aria-live="polite" className="py-6">
          <h2 className="text-lg font-semibold text-slate-900">Auditing {place?.name ?? "your business"}…</h2>
          <p className="mt-1 text-sm text-slate-600">{phase.now}. Please keep this page open, it takes about a minute.</p>
          <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-[var(--w-brand)] transition-all duration-500" style={{ width: `${Math.max(6, Math.round((phase.done / Math.max(1, phase.total)) * 100))}%` }} />
          </div>
          <p className="mt-2 text-xs tabular-nums text-slate-500">{phase.done} of {phase.total} checks</p>
        </div>
      )}

      {phase.kind === "ready" && (
        <div className="py-4 text-center" aria-live="polite">
          {phase.reportUrl && phase.score != null ? (
            <>
              <Score value={phase.score} />
              <h2 className="mt-4 text-xl font-bold text-slate-900">Your audit is ready</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-slate-600">
                {place?.name} scored {phase.score} out of 100. The report shows every check and what to fix first.{emails ? " We have emailed it to you too." : ""}
              </p>
              <a href={phase.reportUrl} target="_blank" rel="noopener" className={`${primary} mt-5`}>Open your report</a>
            </>
          ) : (
            <Done>{phase.thanks}</Done>
          )}
        </div>
      )}

      {phase.kind === "failed" && <Done>{phase.message}</Done>}
    </div>
  );
}

function Label({ text, hint, children }: { text: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-800">{text}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

function Done({ children }: { children: ReactNode }) {
  return (
    <div className="py-6 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-[color-mix(in_srgb,var(--w-brand)_14%,white)] text-xl text-[var(--w-brand)]">✓</span>
      <p className="mx-auto mt-4 max-w-md text-[15px] leading-6 text-slate-700">{children}</p>
    </div>
  );
}

function Score({ value }: { value: number }) {
  const r = 42, c = 2 * Math.PI * r, color = value >= 75 ? "#059669" : value >= 50 ? "#d97706" : "#dc2626";
  return (
    <div className="relative mx-auto grid size-28 place-items-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <span className="text-3xl font-bold tabular-nums text-slate-900">{value}<span className="block text-xs font-medium text-slate-500">of 100</span></span>
    </div>
  );
}
