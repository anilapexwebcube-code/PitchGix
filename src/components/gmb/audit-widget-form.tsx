"use client";
// The audit form visitors see on an agency's website (inside a frame), and its live preview in the settings.
// Six steps: the business, its search terms, the service area, competitors, the goal, and the person's
// details. Then "we have your request": the report is built in the background and emailed.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePlaceSuggest, type PlaceSuggestion } from "@/components/gmb/place-suggest";
import { BizPhoto } from "@/components/gmb/grid/parts";
import {
  AREAS, MAX_WIDGET_KEYWORDS, MAX_WIDGET_RIVALS, WIDGET_GOALS, onColor, safeColor,
  type WidgetGoal, type WidgetLook, type WidgetRival,
} from "@/lib/gmb/widget/types";

const STEPS = ["Business", "Search terms", "Service area", "Competitors", "Goal", "Your details"];

type Place = { placeId: string; cid: string; name: string; address: string; category: string; website: string; phone: string; lat: number | null; lng: number | null; country: string; photo?: string };
type Rival = WidgetRival & { position: number };

const SAMPLE: Place = { placeId: "ChIJ_preview_business_0000", cid: "", name: "Your business", address: "12 High Street, Your city", category: "Dentist", website: "https://example.com", phone: "", lat: 0, lng: 0, country: "" };
const SAMPLE_RIVALS: Rival[] = ["Bright Smile Dental", "City Dental Care", "Family Dentists"].map((name, i) => ({
  name, placeId: `sample-${i}`, cid: "", address: "Your city", category: "Dentist", rating: 4.6 - i / 10, reviews: 210 - i * 60, position: i + 1,
}));

async function call<T>(body: object): Promise<T> {
  const res = await fetch("/api/embed/audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof data.message === "string" ? data.message : "Something went wrong. Please try again.");
  return data as T;
}

const usesMiles = (country: string) => ["US", "GB", "LR", "MM"].includes(country.toUpperCase());

export function AuditWidgetForm({ widgetKey, look, preview = false }: {
  widgetKey: string; look: WidgetLook;
  /** the owner's live preview: sample data, nothing is sent */
  preview?: boolean;
}) {
  const brand = safeColor(look.brandColor);
  const vars = { "--w-brand": brand, "--w-on": onColor(brand) } as CSSProperties;
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState<Place | null>(preview ? SAMPLE : null);
  const [loadingPlace, setLoadingPlace] = useState(false);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [ideasFor, setIdeasFor] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [unit, setUnit] = useState<"km" | "mi">("km");
  const [spacingKm, setSpacingKm] = useState<number>(AREAS.km[1].km);
  const [rivals, setRivals] = useState<{ keyword: string; items: Rival[]; note: string } | null>(null);
  const [loadingRivals, setLoadingRivals] = useState(false);
  const [picked, setPicked] = useState<Rival[]>([]);
  const [beat, setBeat] = useState<string | null>(null);
  const [goal, setGoal] = useState<WidgetGoal>("basics");
  const [notes, setNotes] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [hp, setHp] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const opened = useRef(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => { opened.current = Date.now(); }, []);

  // tell the page around the frame how tall the form is, so it never shows a scroll bar
  useEffect(() => {
    if (preview) return;
    let last = 0;
    const send = () => {
      const el = root.current;
      if (!el) return;
      const h = Math.ceil(el.getBoundingClientRect().bottom + window.scrollY + 6);
      if (h !== last) { last = h; window.parent?.postMessage({ type: "pgx-audit-height", key: widgetKey, height: h }, "*"); }
    };
    send();
    const timer = setInterval(send, 400);
    return () => clearInterval(timer);
  }, [preview, widgetKey]);

  async function pick(p: PlaceSuggestion) {
    setError(""); setQuery(p.name); setLoadingPlace(true);
    try {
      const full = await call<Place>({ action: "place", key: widgetKey, placeId: p.placeId, name: p.name, address: p.address });
      setPlace({ ...full, photo: p.photo });
      const miles = usesMiles(full.country);
      setUnit(miles ? "mi" : "km");
      setSpacingKm(AREAS[miles ? "mi" : "km"][1].km);
      setKeywords([]); setIdeas([]); setIdeasFor(""); setRivals(null); setPicked([]); setBeat(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn’t read that listing. Please try again.");
    } finally { setLoadingPlace(false); }
  }
  const suggest = usePlaceSuggest({ term: query, enabled: !preview && !place && !loadingPlace, onPick: pick });

  // search term ideas for the picked business; the first one is picked for them
  function loadIdeas(p: Place) {
    if (ideasFor === p.placeId) return;
    const fill = (list: string[]) => { setIdeas(list); setIdeasFor(p.placeId); setKeywords((k) => (k.length || !list[0] ? k : [list[0]])); };
    if (preview) return fill(["dentist near me", "emergency dentist", "teeth whitening"]);
    call<{ keywords: string[] }>({ action: "ideas", key: widgetKey, name: p.name, category: p.category, country: p.country })
      .then((r) => fill(r.keywords)).catch(() => fill(p.category ? [p.category.toLowerCase()] : []));
  }

  // nearby businesses for the first search term
  function loadRivals(p: Place, first: string) {
    if (!first || rivals?.keyword === first) return;
    const done = (r: { items: Rival[]; note: string }) => { setRivals({ keyword: first, ...r }); setPicked([]); setBeat(null); setLoadingRivals(false); };
    if (preview) return done({ items: SAMPLE_RIVALS, note: "" });
    if (p.lat == null || p.lng == null) return done({ items: [], note: "Google gave no location for this business, so you can skip this step." });
    setLoadingRivals(true);
    call<{ items: Rival[]; note: string }>({ action: "rivals", key: widgetKey, placeId: p.placeId, cid: p.cid, name: p.name, lat: p.lat, lng: p.lng, keyword: first, country: p.country })
      .then(done).catch((e) => done({ items: [], note: e instanceof Error ? e.message : "We could not load nearby businesses." }));
  }

  function addKeyword(raw: string) {
    const k = raw.trim().replace(/\s+/g, " ").toLowerCase();
    if (k.length < 2 || keywords.length >= MAX_WIDGET_KEYWORDS || keywords.includes(k)) return;
    setKeywords([...keywords, k]);
    setTyped("");
  }
  function toggleRival(r: Rival) {
    if (picked.some((x) => x.placeId === r.placeId)) {
      setPicked(picked.filter((x) => x.placeId !== r.placeId));
      if (beat === r.placeId) setBeat(null);
    } else if (picked.length < MAX_WIDGET_RIVALS) setPicked([...picked, r]);
  }

  function next() {
    setError("");
    if (step === 0 && !place) return setError("Search for your business and pick it from the list.");
    let kws = keywords;
    if (step === 1) {
      const k = typed.trim().replace(/\s+/g, " ").toLowerCase();
      if (k.length >= 2 && kws.length < MAX_WIDGET_KEYWORDS && !kws.includes(k)) { kws = [...kws, k]; setKeywords(kws); setTyped(""); }
      if (!kws.length) return setError("Add at least one search term.");
    }
    const to = Math.min(step + 1, STEPS.length - 1);
    if (to === 1 && place) loadIdeas(place);
    if (to === 3 && place) loadRivals(place, kws[0]);
    setStep(to);
  }

  async function submit() {
    setError("");
    if (preview) return setError("This is a preview: requests are not sent from here.");
    if (!place) { setStep(0); return setError("Search for your business and pick it from the list."); }
    if (name.trim().length < 2) return setError("Enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a valid email address.");
    setSending(true);
    try {
      await call({
        action: "start", key: widgetKey, placeId: place.placeId, placeName: place.name, placeAddress: place.address,
        keywords, unit, spacingKm,
        competitors: picked.map((r) => ({ name: r.name, placeId: r.placeId, cid: r.cid, address: r.address, category: r.category, rating: r.rating, reviews: r.reviews, ...(r.photo ? { photo: r.photo } : {}) })),
        beat, goal, notes: notes.trim(),
        name: name.trim(), email: email.trim(), phone: phone.trim(), referrer: document.referrer.slice(0, 500), startedAt: opened.current, hp,
      });
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally { setSending(false); }
  }

  const input = "block h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[0.9375rem] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[var(--w-brand)] focus:ring-3 focus:ring-[color-mix(in_srgb,var(--w-brand)_18%,transparent)]";
  const primary = "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--w-brand)] px-5 text-[0.9375rem] font-semibold text-[var(--w-on)] transition hover:brightness-110 disabled:opacity-60";
  const secondary = "inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const option = (on: boolean) => `rounded-xl border p-3 text-left transition ${on ? "border-[var(--w-brand)] bg-[color-mix(in_srgb,var(--w-brand)_8%,white)] ring-1 ring-[var(--w-brand)]" : "border-slate-300 bg-white hover:border-slate-400"}`;
  const areaIndex = Math.max(0, AREAS[unit].findIndex((a) => Math.abs(a.km - spacingKm) < 0.01));
  const area = AREAS[unit][areaIndex];
  const goalLabel = WIDGET_GOALS.find((g) => g.id === goal)?.label ?? "";

  return (
    <div ref={root} style={vars} className="w-full rounded-2xl border border-slate-300 bg-white p-5 text-slate-900 shadow-sm sm:p-7">
      {(look.logoUrl || look.brandName) && (
        <div className="mb-5 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the owner's logo, from any https address */}
          {look.logoUrl && <img src={look.logoUrl} alt="" className="h-9 max-w-40 object-contain" referrerPolicy="no-referrer" />}
          {look.brandName && <span className="text-sm font-semibold text-slate-700">{look.brandName}</span>}
        </div>
      )}

      {sent ? (
        <div className="py-6 text-center" aria-live="polite">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-[color-mix(in_srgb,var(--w-brand)_14%,white)] text-xl text-[var(--w-brand)]">✓</span>
          <h2 className="mt-4 text-xl font-bold text-slate-900">Thanks, we have your request</h2>
          <p className="mx-auto mt-2 max-w-md text-[0.9375rem] leading-6 text-slate-600">
            We will email the audit of <b className="text-slate-800">{place?.name}</b> to <b className="text-slate-800">{email}</b>
            {look.mode === "free" ? " in a few minutes" : " shortly"}. If it does not show up, check your spam folder.
          </p>
        </div>
      ) : (
        <>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Get a free Google Business Profile audit</h1>
          <p className="mt-1.5 text-sm leading-6 text-slate-600">See how your listing, website and rankings compare, and what to fix first. The report is emailed to you.</p>

          <ol className="mt-5 grid grid-cols-6 gap-1.5" aria-label="Steps">
            {STEPS.map((s, i) => (
              <li key={s} aria-current={i === step ? "step" : undefined} title={s} className="flex flex-col gap-1.5">
                <span className={`h-1.5 rounded-full ${i <= step ? "bg-[var(--w-brand)]" : "bg-slate-200"}`} />
                <span className={`hidden truncate text-[0.6875rem] sm:block ${i === step ? "font-semibold text-slate-900" : "text-slate-500"}`}>{s}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-slate-500 sm:hidden">Step {step + 1} of {STEPS.length}: {STEPS[step]}</p>

          <div className="mt-5">
            {step === 0 && (
              <Group text="Find your business" hint="Type its name and city, then pick it from Google’s list.">
                {place ? (
                  <div className="flex items-start gap-3 rounded-xl border border-slate-300 bg-slate-50 p-3">
                    <BizPhoto name={place.name} photo={place.photo} size={44} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900">{place.name}</p>
                      <p className="text-xs leading-5 text-slate-600">{[place.category, place.address].filter(Boolean).join(" · ")}</p>
                      <p className="truncate text-xs text-slate-500">{place.website ? place.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : "No website on the listing"}</p>
                    </div>
                    {!preview && <button type="button" onClick={() => { setPlace(null); setQuery(""); }} className="text-sm font-medium text-[var(--w-brand)] hover:underline">Change</button>}
                  </div>
                ) : (
                  <div className="relative">
                    <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Business name and city" placeholder="e.g. Sharma Sweets, Jaipur" autoComplete="off" disabled={loadingPlace} className={input} {...suggest.inputProps} />
                    {suggest.list}
                    {loadingPlace && <p className="mt-2 text-xs text-slate-500">Reading the listing…</p>}
                  </div>
                )}
              </Group>
            )}

            {step === 1 && (
              <Group text="Which searches should customers find you for?" hint={`Pick up to ${MAX_WIDGET_KEYWORDS}. We check where you rank for each one.`}>
                <div className="flex gap-2">
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} disabled={keywords.length >= MAX_WIDGET_KEYWORDS} aria-label="Search term"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKeyword(typed); } }}
                    placeholder={keywords.length >= MAX_WIDGET_KEYWORDS ? "All search terms added" : "Type a search term"} className={input} />
                  <button type="button" onClick={() => addKeyword(typed)} disabled={!typed.trim() || keywords.length >= MAX_WIDGET_KEYWORDS} className={secondary}>Add</button>
                </div>
                {keywords.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {keywords.map((k, i) => (
                      <li key={k} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--w-brand)] bg-[color-mix(in_srgb,var(--w-brand)_8%,white)] py-1 pl-3 pr-1.5 text-sm text-slate-800">
                        <span className="text-xs font-semibold text-[var(--w-brand)]">{i + 1}</span>{k}
                        <button type="button" aria-label={`Remove ${k}`} onClick={() => setKeywords(keywords.filter((x) => x !== k))} className="grid size-5 place-items-center rounded-full text-slate-500 hover:bg-slate-200">×</button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-4">
                  <p className="text-xs font-medium text-slate-600">{ideasFor ? "Ideas for your business" : "Loading ideas…"}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ideas.filter((k) => !keywords.includes(k)).map((k) => (
                      <button key={k} type="button" disabled={keywords.length >= MAX_WIDGET_KEYWORDS} onClick={() => addKeyword(k)}
                        className="rounded-full border border-slate-300 bg-white px-3 py-1 text-sm text-slate-700 hover:border-[var(--w-brand)] disabled:opacity-50">+ {k}</button>
                    ))}
                  </div>
                </div>
              </Group>
            )}

            {step === 2 && (
              <Group text="How far do your customers come from?" hint="The full audit checks your rank at 49 points across this area.">
                <div className="mb-3 inline-flex rounded-lg border border-slate-300 p-0.5 text-sm">
                  {(["km", "mi"] as const).map((u) => (
                    <button key={u} type="button" aria-pressed={unit === u} onClick={() => { setUnit(u); setSpacingKm(AREAS[u][areaIndex].km); }}
                      className={`rounded-md px-3 py-1 ${unit === u ? "bg-[var(--w-brand)] text-[var(--w-on)]" : "text-slate-600"}`}>{u === "km" ? "Kilometres" : "Miles"}</button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {AREAS[unit].map((a, i) => (
                    <button key={a.label} type="button" aria-pressed={i === areaIndex} onClick={() => setSpacingKm(a.km)} className={option(i === areaIndex)}>
                      <span className="block text-sm font-semibold text-slate-900">{a.label}</span>
                      <span className="block text-xs text-slate-500">{a.sub}</span>
                    </button>
                  ))}
                </div>
              </Group>
            )}

            {step === 3 && (
              <Group text="Who are your competitors?" hint={`Optional. Pick up to ${MAX_WIDGET_RIVALS} and mark the one to beat. These show up for “${keywords[0] ?? ""}” near you.`}>
                {loadingRivals ? <p className="py-6 text-center text-sm text-slate-500">Finding businesses near you…</p> : (
                  <>
                    {rivals?.note && <p className="mb-2 text-sm text-slate-600">{rivals.note}</p>}
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {rivals?.items.map((r) => {
                        const on = picked.some((x) => x.placeId === r.placeId);
                        return (
                          <li key={r.placeId || r.name} className={`${option(on)} flex items-start gap-2.5`}>
                            <button type="button" onClick={() => toggleRival(r)} aria-pressed={on} disabled={!on && picked.length >= MAX_WIDGET_RIVALS}
                              className="flex min-w-0 flex-1 items-start gap-2.5 text-left disabled:opacity-50">
                              <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border text-xs ${on ? "border-[var(--w-brand)] bg-[var(--w-brand)] text-[var(--w-on)]" : "border-slate-400"}`}>{on ? "✓" : ""}</span>
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-slate-900">{r.name}</span>
                                <span className="block truncate text-xs text-slate-500">#{r.position} in Maps{r.rating != null ? ` · ${r.rating.toFixed(1)}★` : ""}{r.reviews != null ? ` (${r.reviews})` : ""}</span>
                              </span>
                            </button>
                            {on && (
                              <button type="button" aria-pressed={beat === r.placeId} onClick={() => setBeat(beat === r.placeId ? null : r.placeId)}
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${beat === r.placeId ? "bg-[var(--w-brand)] text-[var(--w-on)]" : "border border-slate-300 text-slate-600"}`}>
                                {beat === r.placeId ? "To beat" : "Beat this one"}
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </Group>
            )}

            {step === 4 && (
              <Group text="What matters most to you?" hint="Optional. The fix plan starts with this.">
                <div className="grid gap-2 sm:grid-cols-2">
                  {WIDGET_GOALS.map((g) => (
                    <button key={g.id} type="button" aria-pressed={goal === g.id} onClick={() => setGoal(g.id)} className={`${option(goal === g.id)} text-sm font-semibold text-slate-900`}>{g.label}</button>
                  ))}
                </div>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={3} aria-label="Notes" placeholder="Anything we should know? (optional)"
                  className="mt-3 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[0.9375rem] text-slate-900 outline-none placeholder:text-slate-400 focus:border-[var(--w-brand)]" />
              </Group>
            )}

            {step === 5 && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid content-start gap-3">
                  <Label text="Your name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className={input} /></Label>
                  <Label text="Email (the report goes here)"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="email" className={input} /></Label>
                  <Label text="Phone (optional)"><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} autoComplete="tel" className={input} /></Label>
                </div>
                {/* only bots fill this in */}
                <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label>Website<input tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} /></label>
                </div>
                <dl className="grid content-start gap-1.5 rounded-xl border border-slate-300 bg-slate-50 p-3.5 text-xs leading-5">
                  <p className="mb-1 text-sm font-semibold text-slate-900">Your request</p>
                  <Sum k="Business" v={place?.name ?? ""} />
                  <Sum k="Searches" v={keywords.join(", ")} />
                  <Sum k="Area" v={`${area.label} (${area.sub})`} />
                  <Sum k="Competitors" v={picked.length ? picked.map((r) => r.name + (r.placeId === beat ? " (to beat)" : "")).join(", ") : "None picked"} />
                  <Sum k="Goal" v={goalLabel} />
                </dl>
              </div>
            )}
          </div>

          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
            {step > 0 ? <button type="button" onClick={() => { setError(""); setStep(step - 1); }} className={secondary}>Back</button> : <span />}
            <div className="flex items-center gap-2">
              {(step === 3 || step === 4) && <button type="button" onClick={() => { setError(""); setStep(step + 1); }} className="px-2 text-sm font-medium text-slate-500 hover:text-slate-800">Skip</button>}
              {step < STEPS.length - 1
                ? <button type="button" onClick={next} disabled={loadingPlace} className={primary}>Continue</button>
                : <button type="button" onClick={submit} disabled={sending} className={primary}>{sending ? "Sending…" : "Get my free audit"}</button>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Group({ text, hint, children }: { text: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-slate-800">{text}</legend>
      {hint && <p className="mb-2.5 text-xs text-slate-500">{hint}</p>}
      {children}
    </fieldset>
  );
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-800">{text}</span>{children}</label>;
}

function Sum({ k, v }: { k: string; v: string }) {
  return <div className="flex gap-2"><dt className="w-24 shrink-0 font-medium text-slate-500">{k}</dt><dd className="min-w-0 text-slate-800">{v}</dd></div>;
}
