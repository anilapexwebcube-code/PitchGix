"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Field, Input, Notice, Textarea } from "@/components/ui";
import { GlowButton, GlowCard } from "@/components/premium";
import { Icon, Then } from "@/components/icons";
import { Avatar, ReviewFinder, ReviewList, Stars, type FoundReviews } from "@/components/gmb/review-finder";
import { pingExtension } from "@/lib/gmb/extension-bridge";
import { ReplyEditor, ReviewAnalysisCard } from "@/components/gmb/review-reply-result";
import {
  BUSINESS_DETAILS_LIMIT,
  REVIEW_TEXT_LIMIT,
  RISK_FLAG_KEYS,
  SENTIMENT_KEYS,
  TONE_KEYS,
  TONES,
  type FetchedReview,
  type ReviewResponse,
  type Tone,
} from "@/lib/gmb/review-response";

type Source = "google" | "paste" | "profile";
/** The signed-in tool's connected Google profiles (Business accounts), and the server actions that use them. */
export type ProfileSource = {
  businesses: { id: string; name: string; email: string }[];
  initial: string | null;
  load: (businessId: string) => Promise<{ ok: true; found: FoundReviews } | { ok: false; error: string }>;
  post: (businessId: string, reviewName: string, text: string) => Promise<{ ok: true } | { ok: false; error: string }>;
};
type Review = { text: string; rating: number | null; author: string };
type Result = ReviewResponse & { id: number; googleUrl: string; author: string; reviewName: string; replacing: boolean };

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const strings = (value: unknown) => Array.isArray(value) && value.every((item) => typeof item === "string");

function isResponse(value: unknown): value is ReviewResponse {
  if (!record(value) || typeof value.reply !== "string" || !record(value.analysis)) return false;
  const a = value.analysis;
  return SENTIMENT_KEYS.includes(a.sentiment as never) && strings(a.feelings) && typeof a.summary === "string"
    && strings(a.positives) && strings(a.complaints) && typeof a.riskAdvice === "string"
    && Array.isArray(a.riskFlags) && a.riskFlags.every((flag) => RISK_FLAG_KEYS.includes(flag as never));
}

async function available(path: string) {
  try {
    const response = await fetch(path, { cache: "no-store" });
    const data: unknown = await response.json();
    return response.ok && record(data) ? data.available === true : false;
  } catch {
    return false;
  }
}

function StarPicker({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  return (
    <div role="radiogroup" aria-label="Stars they left" className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n === 1 ? "" : "s"}`}
          onClick={() => onChange(value === n ? null : n)}
          className="rounded-md p-1 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500">
          <svg viewBox="0 0 24 24" width={26} height={26} aria-hidden="true"
            className={value != null && n <= value ? "fill-amber-400 text-amber-400" : "fill-transparent text-slate-300 dark:text-slate-500"}>
            <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        </button>
      ))}
      <span className="ml-2 text-xs text-slate-500">{value ? `${value} of 5` : "Not chosen"}</span>
    </div>
  );
}

/** A card with a numbered step in its header. */
function Step({ n, title, description, children, className = "" }: { n: number; title: string; description: string; children: ReactNode; className?: string }) {
  return (
    <GlowCard className={`@container ${className}`} role="region" aria-label={title}>
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-btn text-[0.8125rem] font-semibold text-btn-fg shadow-sm">{n}</span>
        <div className="min-w-0">
          <h2 className="text-[0.9375rem] font-semibold text-slate-900">{title}</h2>
          <p className="mt-0.5 text-[0.8125rem] leading-5 text-slate-500">{description}</p>
        </div>
      </header>
      <div className="p-5">{children}</div>
    </GlowCard>
  );
}

/** The review the reply will answer, or a prompt to choose one. */
function ReviewPreview({ review, ownerReply, relativeTime, source }: { review: Review | null; ownerReply?: string; relativeTime?: string; source: Source }) {
  if (!review || !(review.text.trim() || review.rating)) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-line bg-surface-2/60 px-4 py-4 text-sm text-slate-500">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-slate-400 ring-1 ring-line"><Icon name="reply" size={16} /></span>
        {source === "paste" ? "Paste the review, or choose the stars they left." : "Choose a review from the list and it shows up here."}
      </div>
    );
  }
  const author = review.author.trim() || "The customer";
  return (
    <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4 dark:border-brand-400/30">
      <div className="flex items-center gap-2.5">
        <Avatar name={author} size={30} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">{author}</p>
          <p className="flex items-center gap-2 text-xs text-slate-500"><Stars rating={review.rating} size={12} />{relativeTime}</p>
        </div>
      </div>
      <p className="mt-2.5 max-h-40 overflow-y-auto whitespace-pre-line break-words text-sm leading-6 text-slate-700">
        {review.text.trim() || <span className="italic text-slate-500">Rating only, with no written review.</span>}
      </p>
      {ownerReply !== undefined && (
        <div className="mt-3 rounded-lg bg-surface/80 px-3 py-2 text-xs leading-5 text-slate-600 ring-1 ring-line">
          <p className="mb-0.5 flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300"><Icon name="check" size={12} />Your reply on Google</p>
          <p className="line-clamp-3">{ownerReply || "Answered on Google."}</p>
        </div>
      )}
    </div>
  );
}

export function ReviewResponseGenerator({ profiles }: { profiles?: ProfileSource } = {}) {
  const hasProfiles = Boolean(profiles?.businesses.length);
  const [source, setSource] = useState<Source>(hasProfiles ? "profile" : "google");
  const [business, setBusiness] = useState(() => profiles?.businesses.find((b) => b.id === profiles.initial)?.id ?? profiles?.businesses[0]?.id ?? "");
  const [profileFound, setProfileFound] = useState<FoundReviews | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(hasProfiles);
  const [profilePicked, setProfilePicked] = useState<FetchedReview | null>(null);
  const [reviewsAvailable, setReviewsAvailable] = useState<boolean | null>(null);
  const [extension, setExtension] = useState<boolean | null>(null);
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);

  const [found, setFound] = useState<FoundReviews | null>(null);
  const [picked, setPicked] = useState<FetchedReview | null>(null);
  const [pasted, setPasted] = useState<Review>({ text: "", rating: null, author: "" });

  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState("");
  const [details, setDetails] = useState("");
  const [signOff, setSignOff] = useState("");
  const [tone, setTone] = useState<Tone>("professional");
  /** Business details stay folded once Google filled them in. */
  const [detailsOpen, setDetailsOpen] = useState(true);

  const [loading, setLoading] = useState<"write" | "regenerate" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** A failed Regenerate is reported under the reply, where the user is looking. */
  const [errorAtReply, setErrorAtReply] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const writerRef = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  useEffect(() => {
    let live = true;
    Promise.all([available("/api/gmb/place-reviews"), available("/api/gmb/review-response"), pingExtension()]).then(([reviews, ai, ext]) => {
      if (!live) return;
      setReviewsAvailable(reviews);
      setAiAvailable(ai);
      setExtension(ext !== null);
      if (!reviews && ext === null) setSource((s) => (s === "profile" ? s : "paste"));
    });
    return () => { live = false; };
  }, []);

  // the reviews of the chosen connected profile (choosing another one resets the list first: chooseBusiness)
  useEffect(() => {
    if (!profiles || !business) return;
    let live = true;
    profiles.load(business).then((r) => {
      if (!live) return;
      if (r.ok) {
        setProfileFound(r.found);
        if (r.found.place.name) { setBusinessName(r.found.place.name); setDetailsOpen(false); }
      } else setProfileError(r.error);
    }).catch(() => live && setProfileError("We couldn’t reach the server. Check your connection and try again."))
      .finally(() => live && setProfileLoading(false));
    return () => { live = false; };
  }, [profiles, business]);

  function chooseBusiness(id: string) {
    setBusiness(id);
    setProfileLoading(true); setProfileError(null); setProfileFound(null); setProfilePicked(null); setResult(null); setError(null);
  }

  const chosen = source === "profile" ? profilePicked : picked;
  const review: Review | null = source === "paste"
    ? pasted
    : chosen && { text: chosen.text, rating: chosen.rating, author: chosen.author };
  const ready = Boolean(review && (review.text.trim() || review.rating));

  function switchSource(next: Source) {
    setSource(next);
    setResult(null);
    setError(null);
  }

  function onFound(next: FoundReviews | null) {
    setFound(next);
    setPicked(null);
    setResult(null);
    setError(null);
    if (next?.place.name) {
      setBusinessName(next.place.name);
      setDetailsOpen(false);
    }
    if (next?.place.category) setCategory(next.place.category);
  }

  function onPick(next: FetchedReview) {
    if (source === "profile") setProfilePicked(next); else setPicked(next);
    setResult(null);
    setError(null);
    // When the writer sits below the list (phones, narrow pages), bring it into view.
    requestAnimationFrame(() => {
      const top = writerRef.current?.getBoundingClientRect().top ?? 0;
      if (top > window.innerHeight * 0.6) writerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function editPasted(patch: Partial<Review>) {
    setPasted((current) => ({ ...current, ...patch }));
    setResult(null);
  }

  async function write(previousReply = "") {
    if (!review || !ready) {
      setError(source === "paste" ? "Paste the review, or at least choose the stars they left." : "Choose a review to reply to first.");
      return;
    }
    setError(null);
    setErrorAtReply(Boolean(previousReply));
    setLoading(previousReply ? "regenerate" : "write");
    try {
      const response = await fetch("/api/gmb/review-response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          review: { text: review.text.trim(), rating: review.rating, author: review.author.trim() },
          business: { name: businessName.trim(), category: category.trim(), details: details.trim() },
          tone,
          signOff: signOff.trim(),
          previousReply,
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(record(data) && typeof data.message === "string" ? data.message : "The reply couldn’t be written. Please try again.");
      }
      if (!isResponse(data)) throw new Error("The server sent an unexpected answer. Please try again.");
      count.current += 1;
      setResult({
        ...data,
        // Regenerate keeps the first reading so the analysis doesn't shift under the user.
        analysis: previousReply && result ? result.analysis : data.analysis,
        id: count.current,
        googleUrl: source === "paste" ? "" : chosen?.googleMapsUrl ?? "",
        reviewName: source === "profile" ? chosen?.id ?? "" : "",
        replacing: source === "profile" && chosen?.ownerReply !== undefined,
        author: review.author,
      });
      if (!previousReply) requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    } catch (caught) {
      setError(caught instanceof TypeError ? "We couldn’t reach the server. Check your connection and try again." : caught instanceof Error ? caught.message : "Something went wrong.");
    } finally {
      setLoading(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void write();
  }

  const tabClass = (value: Source) =>
    `flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors @md:flex-none ${source === value ? "bg-surface text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`;

  const businessSummary = [businessName.trim(), category.trim()].filter(Boolean).join(" · ");

  return (
    <div className="@container mx-auto max-w-6xl space-y-4 sm:space-y-5">
      {aiAvailable === false && (
        <Notice tone="amber">The AI reply writer isn’t switched on for this site yet. An admin can add an OpenAI API key in Settings <Then /> AI replies.</Notice>
      )}

      <div className="grid items-start gap-4 sm:gap-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] @6xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <Step n={1} title="Choose a review" description={hasProfiles ? "Pick a review of a connected profile, find any business on Google, or paste one." : "Find the business and pick a review, or paste one from anywhere."}>
          <div className="mb-4 flex w-full rounded-xl border border-line bg-surface-2 p-1 @md:w-fit" role="tablist" aria-label="Where the review comes from">
            {hasProfiles && (
              <button type="button" role="tab" id="tab-profile" aria-controls="panel-profile" aria-selected={source === "profile"} onClick={() => switchSource("profile")} className={tabClass("profile")}>
                <Icon name="store" size={14} />Your profiles
              </button>
            )}
            <button type="button" role="tab" id="tab-google" aria-controls="panel-google" aria-selected={source === "google"} onClick={() => switchSource("google")} className={tabClass("google")}>
              <Icon name="search" size={14} />Find on Google
            </button>
            <button type="button" role="tab" id="tab-paste" aria-controls="panel-paste" aria-selected={source === "paste"} onClick={() => switchSource("paste")} className={tabClass("paste")}>
              <Icon name="templates" size={14} />Paste a review
            </button>
          </div>

          {hasProfiles && (
            <div id="panel-profile" role="tabpanel" aria-labelledby="tab-profile" hidden={source !== "profile"} className="space-y-3">
              <Field label="Business">
                <select value={business} onChange={(event) => chooseBusiness(event.target.value)} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20">
                  {profiles!.businesses.map((b) => <option key={b.id} value={b.id}>{b.name} · {b.email}</option>)}
                </select>
              </Field>
              {profileLoading && <p className="rounded-xl border border-line px-4 py-6 text-center text-sm text-slate-500">Reading the reviews from Google…</p>}
              {profileError && <Notice tone="red">{profileError}</Notice>}
              {profileFound && (profileFound.reviews.length
                ? <ReviewList found={profileFound} selectedId={profilePicked?.id ?? null} onSelect={onPick} />
                : <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-slate-500">This profile has no reviews on Google yet.</p>)}
            </div>
          )}
          <div id="panel-google" role="tabpanel" aria-labelledby="tab-google" hidden={source !== "google"}>
            <ReviewFinder available={reviewsAvailable} extension={extension} found={found} selectedId={picked?.id ?? null} onFound={onFound} onSelect={onPick} />
          </div>
          <div id="panel-paste" role="tabpanel" aria-labelledby="tab-paste" hidden={source !== "paste"} className="space-y-4">
            <Field label="What the customer wrote">
              <Textarea value={pasted.text} onChange={(event) => editPasted({ text: event.target.value })} rows={7} maxLength={REVIEW_TEXT_LIMIT}
                placeholder="Paste the review here…" className="w-full" />
            </Field>
            <div className="grid gap-4 @md:grid-cols-2">
              {/* Not a Field: a <label> around buttons would pick 1 star when its text is clicked. */}
              <div>
                <span className="mb-1 block text-sm font-medium text-slate-700">Stars they left</span>
                <StarPicker value={pasted.rating} onChange={(rating) => editPasted({ rating })} />
              </div>
              <Field label="Reviewer’s name (optional)">
                <Input value={pasted.author} onChange={(event) => editPasted({ author: event.target.value })} maxLength={120} className="h-10" placeholder="e.g. Priya S." />
              </Field>
            </div>
          </div>
        </Step>

        <div ref={writerRef} className="scroll-mt-4 space-y-4 sm:space-y-5">
          <form onSubmit={submit}>
            <Step n={2} title="Write the reply" description="Pick a tone. The reply uses only what you tell it about the business.">
              <div className="space-y-5">
                <ReviewPreview review={review} source={source}
                  ownerReply={source === "paste" ? undefined : chosen?.ownerReply}
                  relativeTime={source === "paste" ? undefined : chosen?.relativeTime} />

                <div role="radiogroup" aria-label="Tone">
                  <p className="mb-2 text-sm font-medium text-slate-700">Tone</p>
                  <div className="flex flex-wrap gap-1.5">
                    {TONE_KEYS.map((key) => (
                      <button key={key} type="button" role="radio" aria-checked={tone === key} onClick={() => setTone(key)}
                        className={`rounded-full border px-3 py-1.5 text-[0.8125rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${tone === key ? "border-transparent bg-btn text-btn-fg shadow-sm" : "border-line bg-surface text-slate-600 hover:border-slate-300 hover:text-slate-900"}`}>
                        {TONES[key].label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{TONES[tone].hint}</p>
                </div>

                <details className="group rounded-xl border border-line" open={detailsOpen} onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
                  <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                    <Icon name="store" size={16} className="shrink-0 text-slate-500" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-800">Business details</span>
                      <span className="block truncate text-xs text-slate-500">{businessSummary || "Name, type, sign-off and contact details"}</span>
                    </span>
                    <span className="text-xs font-medium text-brand-700 group-open:hidden">Edit</span>
                    <span className="hidden text-xs font-medium text-slate-500 group-open:inline">Close</span>
                  </summary>
                  <div className="space-y-3.5 border-t border-line px-4 pb-4 pt-3.5">
                    <div className="grid gap-3.5 @sm:grid-cols-2">
                      <Field label="Business name">
                        <Input value={businessName} onChange={(event) => setBusinessName(event.target.value)} maxLength={150} className="h-10" placeholder="e.g. Joe's Plumbing" />
                      </Field>
                      <Field label="Type of business">
                        <Input value={category} onChange={(event) => setCategory(event.target.value)} maxLength={100} className="h-10" placeholder="e.g. Plumber" />
                      </Field>
                    </div>
                    <Field label="Sign-off (optional)">
                      <Input value={signOff} onChange={(event) => setSignOff(event.target.value)} maxLength={120} className="h-10" placeholder="e.g. Sam, Owner" />
                    </Field>
                    <Field label="Details the reply may use (optional)">
                      <Textarea value={details} onChange={(event) => setDetails(event.target.value)} rows={3} maxLength={BUSINESS_DETAILS_LIMIT} className="w-full"
                        placeholder="e.g. For any problem, email help@joesplumbing.com or call 0113 496 0000." />
                    </Field>
                    <p className="text-xs text-slate-500">The reply uses only what you write here. It never invents phone numbers, offers or policies.</p>
                  </div>
                </details>

                <div>
                  <GlowButton type="submit" disabled={Boolean(loading) || !ready || aiAvailable === false} className="h-12 w-full text-[0.9375rem]">
                    {loading === "write"
                      ? <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />Reading the review and writing…</>
                      : <><Icon name="sparkle" size={16} />{result ? "Write it again" : "Write the reply"}</>}
                  </GlowButton>
                  {!ready && !loading && (
                    <p className="mt-2 text-center text-xs text-slate-500">
                      {source === "paste" ? "Paste the review, or choose the stars they left." : "Choose a review first."}
                    </p>
                  )}
                  {error && !errorAtReply && <div className="mt-3"><Notice tone="red">{error}</Notice></div>}
                </div>
              </div>
            </Step>
          </form>

          {result && (
            <div ref={resultRef} className="scroll-mt-4 space-y-4 sm:space-y-5">
              <ReplyEditor key={result.id} reply={result.reply} author={result.author} regenerating={loading === "regenerate"}
                onRegenerate={(current) => void write(current || result.reply)} googleUrl={result.googleUrl} replacing={result.replacing}
                onPost={profiles && result.reviewName ? async (text) => {
                  const r = await profiles.post(business, result.reviewName, text).catch(() => ({ ok: false as const, error: "We couldn’t reach the server. Try again." }));
                  if (!r.ok) return r.error;
                  // the list now shows it as answered
                  setProfileFound((f) => f && { ...f, reviews: f.reviews.map((x) => (x.id === result.reviewName ? { ...x, ownerReply: text } : x)) });
                  return null;
                } : undefined} />
              {error && errorAtReply && <Notice tone="red">{error}</Notice>}
              <ReviewAnalysisCard analysis={result.analysis} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
