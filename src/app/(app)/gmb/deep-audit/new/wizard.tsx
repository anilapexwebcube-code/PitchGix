"use client";
// The five steps of a new deep audit: business, keywords, map coverage, competitors, launch.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Textarea, cx } from "@/components/ui";
import { GlowButton, GlowCard } from "@/components/premium";
import { Icon } from "@/components/icons";
import { BizPhoto, Segmented } from "@/components/gmb/grid/parts";
import type { GridBusiness, Unit } from "@/lib/gmb/grid/types";
import type { PlaceDetails } from "@/lib/gmb/places";
import { GOALS, MAX_KEYWORDS, MAX_RIVALS, SIZES, SPACINGS, type DeepGoal } from "@/lib/gmb/deep/types";
import { BusinessPicker } from "../../grid-scan/pickers";
import { suggestKeywords } from "../../grid-scan/actions";
import { findRivals, launchDeep, type FoundRival } from "../actions";

const STEPS = [
  { title: "Business", hint: "Who is audited" },
  { title: "Keywords", hint: `Up to ${MAX_KEYWORDS} searches` },
  { title: "Map coverage", hint: "Grid size and spacing" },
  { title: "Competitors", hint: `Up to ${MAX_RIVALS} to compare` },
  { title: "Launch", hint: "Goal and summary" },
];

const toBusiness = (p: PlaceDetails): GridBusiness => ({
  name: p.name, placeId: p.placeId, cid: p.cid, address: p.address, category: p.category, website: p.website, mapsUrl: p.mapsUrl,
  rating: p.rating, reviews: p.reviews, lat: p.lat, lng: p.lng, country: p.country ?? "", photo: p.photo,
});
const n0 = (n: number) => n.toLocaleString("en-IN");

export function DeepWizard({ creditsLeft, auditsLeft, initial, initialKeywords = [] }: { creditsLeft: number | null; /** null when audits use no credits */ auditsLeft: number | null; initial: GridBusiness | null; initialKeywords?: string[] }) {
  const router = useRouter();
  const [step, setStep] = useState(initial ? 1 : 0);
  const [business, setBusiness] = useState<GridBusiness | null>(initial);
  const [name, setName] = useState("");
  const [keywords, setKeywords] = useState<string[]>(initialKeywords.slice(0, MAX_KEYWORDS));
  const [typed, setTyped] = useState("");
  const [size, setSize] = useState<number>(5);
  const [spacing, setSpacing] = useState("city");
  const [unit, setUnit] = useState<Unit>("km");
  const [found, setFound] = useState<FoundRival[] | null>(null);
  const [foundFor, setFoundFor] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [goal, setGoal] = useState<DeepGoal>("visibility");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  const keyOf = (r: FoundRival) => r.placeId || r.cid || r.name;
  const space = SPACINGS.find((s) => s.key === spacing)!;
  const points = size * size, searches = points * keywords.length;
  const across = Math.round((size - 1) * space[unit] * 10) / 10;
  const short = creditsLeft != null && searches > creditsLeft;

  const add = (k: string) => {
    const v = k.trim().replace(/\s+/g, " ");
    if (!v || keywords.length >= MAX_KEYWORDS || keywords.some((x) => x.toLowerCase() === v.toLowerCase())) return false;
    setKeywords([...keywords, v.slice(0, 80)]);
    return true;
  };

  // rivals are looked up once per business + keyword list, when the competitors step opens
  function openRivals() {
    setStep(3);
    const sig = `${business?.placeId}|${keywords.join("|")}`;
    if (!business || foundFor === sig) return;
    setFoundFor(sig);
    setFound(null);
    setError("");
    start(async () => {
      const r = await findRivals(business, keywords).catch(() => ({ ok: false as const, error: "The search did not answer. Try again." }));
      if (!r.ok) { setError(r.error); setFound([]); return; }
      setFound(r.items);
      // the three Google shows first start ticked, the first one as the one to beat
      const top = r.items.slice(0, 3).map(keyOf);
      setPicked(top);
      setTarget(top[0] ?? "");
    });
  }

  function toggle(k: string) {
    if (picked.includes(k)) { setPicked(picked.filter((x) => x !== k)); if (target === k) setTarget(""); }
    else if (picked.length < MAX_RIVALS) setPicked([...picked, k]);
  }

  function launch() {
    if (!business) return;
    setError("");
    const rivals = (found ?? []).filter((r) => picked.includes(keyOf(r))).map((r) => ({
      name: r.name, placeId: r.placeId, cid: r.cid, address: r.address, category: r.category, rating: r.rating, reviews: r.reviews, photo: r.photo, target: keyOf(r) === target,
    }));
    start(async () => {
      const r = await launchDeep({ business, name, keywords, size, spacing, unit, rivals, goal, notes })
        .catch(() => ({ ok: false as const, error: "The connection dropped. Try again." }));
      if (!r.ok) { setError(r.error); return; }
      router.push(r.href);
    });
  }

  const can = [!!business, keywords.length > 0, !short, true, !short && !!business && keywords.length > 0];
  const go = (i: number) => {
    if (i > step && !can.slice(0, i).every(Boolean)) return;
    if (i === 3) openRivals(); else setStep(i);
  };
  const next = () => { if (step === 2) openRivals(); else setStep(step + 1); };

  return (
    <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-1" aria-label="Steps">
        {STEPS.map((s, i) => {
          const done = i < step, on = i === step;
          return (
            <li key={s.title} className="shrink-0">
              <button type="button" onClick={() => go(i)} aria-current={on ? "step" : undefined}
                className={cx("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors", on ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-slate-100")}>
                <span className={cx("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
                  done ? "bg-emerald-600 text-white" : on ? "bg-btn text-btn-fg" : "bg-slate-200 text-slate-600")}>
                  {done ? <Icon name="check" size={14} /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={cx("block text-sm font-semibold", on ? "text-brand-700" : "text-slate-800")}>{s.title}</span>
                  <span className="hidden text-xs text-slate-500 lg:block">{s.hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <GlowCard near={false} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)] sm:p-6">
        {step === 0 && (
          <section aria-labelledby="s0" className="space-y-5">
            <Head id="s0" title="Which business is this audit for?" text="Search it on Google Maps by name, or paste its Maps link. The address, website and location fill in by themselves." />
            <BusinessPicker business={business} onPick={(p) => { setBusiness(toBusiness(p)); setFoundFor(""); }} onClear={() => setBusiness(null)} />
            <Field label="Report name (optional)" hint="Shown on the report. Leave it empty to use the business name.">
              <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder={business?.name ?? "e.g. Q1 local SEO audit"} />
            </Field>
          </section>
        )}

        {step === 1 && (
          <section aria-labelledby="s1" className="space-y-5">
            <Head id="s1" title="Which searches matter to this business?" text="Each keyword gets its own full rank grid, so the report shows where the business wins and loses for every one of them." />
            <KeywordBox keywords={keywords} typed={typed} setTyped={setTyped} add={add} remove={(k) => setKeywords(keywords.filter((x) => x !== k))} business={business} />
          </section>
        )}

        {step === 2 && (
          <section aria-labelledby="s2" className="space-y-5">
            <Head id="s2" title="How much of the area should the map cover?" text="Every point is a real Google Maps search from that spot. The same grid is used when the audit is run again, so the two can be compared." />
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">Grid size</p>
              <div className="grid grid-cols-4 gap-2">
                {SIZES.map((s) => (
                  <button key={s} type="button" onClick={() => setSize(s)} aria-pressed={size === s}
                    className={cx("rounded-xl border p-3 text-center transition-colors", size === s ? "border-brand-500 bg-brand-50 text-brand-700" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-400")}>
                    <span className="block text-base font-semibold">{s}×{s}</span>
                    <span className="block text-xs text-slate-500">{s * s} points</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-center gap-3">
                <p className="text-sm font-medium text-slate-700">Spacing between points</p>
                <Segmented label="Unit" value={unit} onChange={setUnit} options={[{ value: "km", label: "km" }, { value: "mi", label: "miles" }]} />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SPACINGS.map((s) => (
                  <button key={s.key} type="button" onClick={() => setSpacing(s.key)} aria-pressed={spacing === s.key}
                    className={cx("rounded-xl border p-3 text-left transition-colors", spacing === s.key ? "border-brand-500 bg-brand-50" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-400")}>
                    <span className={cx("block text-sm font-semibold", spacing === s.key ? "text-brand-700" : "text-slate-800")}>{s.label}</span>
                    <span className="block text-xs text-slate-500">{s[unit]} {unit} apart</span>
                  </button>
                ))}
              </div>
            </div>
            <Summary short={short} creditsLeft={creditsLeft}>
              <b>{n0(searches)}</b> map searches ({points} points × {keywords.length} {keywords.length === 1 ? "keyword" : "keywords"}), covering about <b>{across} {unit}</b> across.
              Points on water or in a large park are left out.
            </Summary>
          </section>
        )}

        {step === 3 && (
          <section aria-labelledby="s3" className="@container space-y-4">
            <Head id="s3" title="Which competitors should be compared in depth?" text={`Everyone on the map is measured anyway. The ones you tick (up to ${MAX_RIVALS}) also get their listing and website read for the head-to-head. Star the one to beat.`} />
            {busy && !found && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600" aria-live="polite">Searching Google Maps for {keywords.map((k) => `“${k}”`).join(", ")} at the business address…</p>}
            {found && !found.length && !error && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Google showed no other business for these keywords here. You can launch without competitors.</p>}
            {found && found.length > 0 && (
              <>
                <p className="text-xs text-slate-500">{picked.length} of {MAX_RIVALS} ticked · the three Google shows first are ticked for you · “Best #” is the highest place it got for your keywords at the business address.</p>
                <ul className="grid max-h-[460px] gap-2 overflow-y-auto pr-1 @3xl:grid-cols-2">
                  {found.map((r) => {
                    const k = keyOf(r), on = picked.includes(k), star = target === k;
                    return (
                      <li key={k} className={cx("flex items-center gap-3 rounded-xl border p-2.5 transition-colors", on ? "border-brand-400 bg-brand-50/70" : "border-[var(--pgx-card-border)] bg-surface")}>
                        <input type="checkbox" checked={on} onChange={() => toggle(k)} disabled={!on && picked.length >= MAX_RIVALS} aria-label={`Compare ${r.name}`} className="size-4 shrink-0 accent-btn" />
                        <BizPhoto name={r.name} photo={r.photo} size={38} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">{r.name}</p>
                          <p className="truncate text-xs text-slate-500">{r.category}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                            {r.rating != null && <span className="pgx-label rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700">★ {r.rating}{r.reviews != null ? ` · ${n0(r.reviews)}` : ""}</span>}
                            <span className="pgx-label rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">Best #{r.best}</span>
                            <span className="pgx-label rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">{r.keywords} of {keywords.length} {keywords.length === 1 ? "keyword" : "keywords"}</span>
                          </p>
                        </div>
                        <button type="button" disabled={!on} onClick={() => setTarget(star ? "" : k)} aria-pressed={star} aria-label={`Mark ${r.name} as the one to beat`} title={on ? "The one to beat" : "Tick it first"}
                          className={cx("grid size-8 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-30", star ? "bg-amber-100 text-amber-600" : "text-slate-400 hover:bg-slate-100")}>
                          <Icon name="star" size={16} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        )}

        {step === 4 && business && (
          <section aria-labelledby="s4" className="space-y-5">
            <Head id="s4" title="What should the plan aim for?" text="The findings are the same either way. The goal decides which fixes come first in the plan." />
            <div className="grid gap-2 sm:grid-cols-2">
              {GOALS.map((g) => (
                <button key={g.key} type="button" onClick={() => setGoal(g.key)} aria-pressed={goal === g.key}
                  className={cx("rounded-xl border p-3 text-left transition-colors", goal === g.key ? "border-brand-500 bg-brand-50" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-400")}>
                  <span className={cx("block text-sm font-semibold", goal === g.key ? "text-brand-700" : "text-slate-800")}>{g.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{g.hint}</span>
                </button>
              ))}
            </div>
            <Field label="Notes for the report (optional)" hint="For example a rebrand, a new branch or a busy season.">
              <Textarea value={notes} maxLength={1000} rows={3} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <dl className="grid gap-x-6 gap-y-2 rounded-xl border border-line bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <Row k="Business" v={business.name} />
              <Row k="Keywords" v={keywords.join(", ")} />
              <Row k="Grid" v={`${size}×${size}, ${space[unit]} ${unit} apart`} />
              <Row k="Competitors" v={picked.length ? `${picked.length}${target ? `, one to beat: ${(found ?? []).find((r) => keyOf(r) === target)?.name ?? ""}` : ""}` : "None picked"} />
            </dl>
            <Summary short={short} creditsLeft={creditsLeft}>
              Uses <b>{n0(searches)}</b> grid credits{auditsLeft != null && <> and <b>1</b> audit credit ({n0(auditsLeft)} left)</>}. The checks take a few minutes and the map about {Math.max(2, Math.round(searches / 30))} min. Keep the report open to see it fill in; the map goes on by itself if you leave.
            </Summary>
          </section>
        )}

        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4">
          <Button type="button" variant="secondary" disabled={step === 0 || busy} onClick={() => setStep(step - 1)}>Back</Button>
          {step < 4
            ? <Button type="button" disabled={!can[step] || (step === 3 && busy)} onClick={next}>Continue</Button>
            : <GlowButton type="button" disabled={!can[4] || busy} onClick={launch}>{busy ? "Starting…" : "Launch the audit"}</GlowButton>}
        </div>
      </GlowCard>
    </div>
  );
}

function Head({ id, title, text }: { id: string; title: string; text: string }) {
  return (
    <div>
      <h2 id={id} className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">{text}</p>
    </div>
  );
}

function Summary({ short, creditsLeft, children }: { short: boolean; creditsLeft: number | null; children: React.ReactNode }) {
  return (
    <div className={cx("rounded-xl border p-3 text-sm", short ? "border-red-200 bg-red-50 text-red-800" : "border-brand-100 bg-brand-50/60 text-slate-700")}>
      <p>{children}</p>
      {creditsLeft != null && <p className="mt-1 text-xs">{short ? `Only ${n0(creditsLeft)} grid credits are left. Use a smaller grid or fewer keywords.` : `${n0(creditsLeft)} grid credits left.`}</p>}
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="min-w-0"><dt className="text-xs text-slate-500">{k}</dt><dd className="truncate font-medium text-slate-900">{v}</dd></div>
);

/** Up to five keywords: typed, or picked from suggestions. Each one shows as its own numbered tag. */
function KeywordBox({ keywords, typed, setTyped, add, remove, business }: {
  keywords: string[]; typed: string; setTyped: (s: string) => void; add: (k: string) => boolean; remove: (k: string) => void; business: GridBusiness | null;
}) {
  const [ideas, setIdeas] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const full = keywords.length >= MAX_KEYWORDS;
  const left = ideas.filter((k) => !keywords.some((x) => x.toLowerCase() === k.toLowerCase()));
  const enter = () => { if (add(typed)) setTyped(""); };
  const suggest = () => {
    if (!business) return;
    start(async () => {
      const r = await suggestKeywords(business, "").catch(() => ({ ok: false as const, error: "No suggestions right now. Try again." }));
      setError(r.ok ? "" : r.error);
      if (r.ok) setIdeas(r.keywords);
    });
  };
  return (
    <div className="@container space-y-4">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <label htmlFor="deep-keyword" className="text-sm font-medium text-slate-700">Add a keyword</label>
          <span className="text-xs tabular-nums text-slate-500">{keywords.length} of {MAX_KEYWORDS}</span>
        </div>
        <div className="flex gap-2">
          <Input id="deep-keyword" value={full ? "" : typed} maxLength={80} disabled={full} placeholder={full ? "All five keywords are added" : "e.g. pizza delivery, then press Enter"} className="w-auto min-w-0 flex-1"
            onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); enter(); } }} />
          <Button type="button" variant="secondary" disabled={full || !typed.trim()} onClick={enter}><Icon name="plus" size={16} /> Add</Button>
          <Button type="button" variant="secondary" disabled={!business || busy || full} onClick={suggest} title="Suggest keywords from the business category"><Icon name="sparkle" size={16} /> Suggest</Button>
        </div>
        <p className="mt-1.5 text-xs text-slate-500">Use the words customers type, such as “emergency plumber” or “dentist near me”. The business name itself is not a useful keyword.</p>
      </div>
      {keywords.length > 0 ? (
        <ol className="grid gap-2 @xl:grid-cols-2">
          {keywords.map((k, i) => (
            <li key={k} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{i + 1}</span>
              <span className="min-w-0 flex-1 break-words text-sm font-medium text-slate-900">{k}</span>
              <button type="button" aria-label={`Remove ${k}`} onClick={() => remove(k)} className="grid size-7 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"><Icon name="x" size={13} /></button>
            </li>
          ))}
        </ol>
      ) : <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-slate-500">No keywords yet. Add at least one.</p>}
      {busy && <p className="text-xs text-slate-500">Looking for ideas…</p>}
      {!full && left.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-600">Suggestions</p>
          <div className="flex flex-wrap gap-1.5">
            {left.map((k) => <button key={k} type="button" onClick={() => add(k)} className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-slate-700 hover:border-brand-500 hover:text-brand-700">+ {k}</button>)}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
