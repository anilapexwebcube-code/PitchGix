"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Card, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ReviewFinder, Stars, type FoundReviews } from "@/components/gmb/review-finder";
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

type Source = "google" | "paste";
type Review = { text: string; rating: number | null; author: string };
type Result = ReviewResponse & { id: number; googleUrl: string; author: string };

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

export function ReviewResponseGenerator() {
  const [source, setSource] = useState<Source>("google");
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

  const [loading, setLoading] = useState<"write" | "regenerate" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** A failed Regenerate is reported under the reply, where the user is looking. */
  const [errorAtReply, setErrorAtReply] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  useEffect(() => {
    let live = true;
    Promise.all([available("/api/gmb/place-reviews"), available("/api/gmb/review-response"), pingExtension()]).then(([reviews, ai, ext]) => {
      if (!live) return;
      setReviewsAvailable(reviews);
      setAiAvailable(ai);
      setExtension(ext !== null);
      if (!reviews && ext === null) setSource("paste");
    });
    return () => { live = false; };
  }, []);

  const review: Review | null = source === "google"
    ? picked && { text: picked.text, rating: picked.rating, author: picked.author }
    : pasted;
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
    if (next?.place.name) setBusinessName(next.place.name);
    if (next?.place.category) setCategory(next.place.category);
  }

  function onPick(next: FetchedReview) {
    setPicked(next);
    setResult(null);
    setError(null);
  }

  function editPasted(patch: Partial<Review>) {
    setPasted((current) => ({ ...current, ...patch }));
    setResult(null);
  }

  async function write(previousReply = "") {
    if (!review || !ready) {
      setError(source === "google" ? "Choose a review to reply to first." : "Paste the review, or at least choose the stars they left.");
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
        googleUrl: source === "google" ? picked?.googleMapsUrl ?? "" : "",
        author: review.author,
      });
      if (!previousReply) requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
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
    `flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors sm:flex-none ${source === value ? "bg-surface text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`;

  return (
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
      {aiAvailable === false && (
        <Notice tone="amber">The AI reply writer isn’t switched on for this site yet. An admin can add an OpenAI API key in Settings → AI replies.</Notice>
      )}

      <Card title="1. The review" description="Find the business on Google and pick a review, or paste one from anywhere.">
        <div className="mb-4 flex w-full rounded-xl border border-line bg-surface-2 p-1 sm:w-fit" role="tablist" aria-label="Where the review comes from">
          <button type="button" role="tab" id="tab-google" aria-controls="panel-google" aria-selected={source === "google"} onClick={() => switchSource("google")} className={tabClass("google")}>
            Find on Google
          </button>
          <button type="button" role="tab" id="tab-paste" aria-controls="panel-paste" aria-selected={source === "paste"} onClick={() => switchSource("paste")} className={tabClass("paste")}>
            Paste a review
          </button>
        </div>

        <div id="panel-google" role="tabpanel" aria-labelledby="tab-google" hidden={source !== "google"}>
          <ReviewFinder available={reviewsAvailable} extension={extension} found={found} selectedId={picked?.id ?? null} onFound={onFound} onSelect={onPick} />
        </div>
        <div id="panel-paste" role="tabpanel" aria-labelledby="tab-paste" hidden={source !== "paste"} className="space-y-3.5">
          <Field label="What the customer wrote">
            <Textarea value={pasted.text} onChange={(event) => editPasted({ text: event.target.value })} rows={5} maxLength={REVIEW_TEXT_LIMIT}
              placeholder="Paste the review here…" className="w-full" />
          </Field>
          <div className="grid gap-3.5 sm:grid-cols-2">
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
      </Card>

      <form onSubmit={submit} className="space-y-4 sm:space-y-5">
        <Card title="2. Your business and tone" description="Optional, but a business name and a way to get in touch make the reply sound like you.">
          {source === "google" && picked && (
            <div className="mb-4 rounded-xl border border-brand-200 bg-brand-50/50 px-4 py-3">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-700">
                Replying to {picked.author} <Stars rating={picked.rating} size={12} />
              </p>
              <p className="mt-1 line-clamp-2 text-sm text-slate-700">{picked.text || "Rating only, with no written review."}</p>
            </div>
          )}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Business name">
              <Input value={businessName} onChange={(event) => setBusinessName(event.target.value)} maxLength={150} className="h-10" placeholder="e.g. Joe's Plumbing" />
            </Field>
            <Field label="Type of business">
              <Input value={category} onChange={(event) => setCategory(event.target.value)} maxLength={100} className="h-10" placeholder="e.g. Plumber" />
            </Field>
            <Field label="Tone">
              <Select value={tone} onChange={(event) => setTone(event.target.value as Tone)} className="h-10 w-full">
                {TONE_KEYS.map((key) => <option key={key} value={key}>{TONES[key].label} · {TONES[key].hint}</option>)}
              </Select>
            </Field>
            <Field label="Sign-off (optional)">
              <Input value={signOff} onChange={(event) => setSignOff(event.target.value)} maxLength={120} className="h-10" placeholder="e.g. Sam, Owner" />
            </Field>
          </div>
          <div className="mt-3.5">
            <Field label="Details the reply may use (optional)">
              <Textarea value={details} onChange={(event) => setDetails(event.target.value)} rows={2} maxLength={BUSINESS_DETAILS_LIMIT} className="w-full"
                placeholder="e.g. For any problem, email help@joesplumbing.com or call 0113 496 0000. We've just added Saturday appointments." />
            </Field>
            <p className="mt-1 text-xs text-slate-500">The reply uses only what you write here. It never invents phone numbers, offers or policies.</p>
          </div>
          <Button type="submit" disabled={Boolean(loading) || !ready || aiAvailable === false} className="mt-4 h-11 w-full gap-2 font-semibold">
            {loading === "write"
              ? <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />Reading the review and writing…</>
              : <><Icon name="sparkle" size={16} />Read it and write the reply</>}
          </Button>
          {!ready && !loading && (
            <p className="mt-2 text-center text-xs text-slate-500">
              {source === "google" ? "Find the business and choose a review first." : "Paste the review, or choose the stars they left."}
            </p>
          )}
          {error && !errorAtReply && <div className="mt-4"><Notice tone="red">{error}</Notice></div>}
        </Card>
      </form>

      {result && (
        <div ref={resultRef} className="scroll-mt-6 space-y-4 sm:space-y-5">
          <ReviewAnalysisCard analysis={result.analysis} />
          <ReplyEditor key={result.id} reply={result.reply} author={result.author} regenerating={loading === "regenerate"}
            onRegenerate={(current) => void write(current || result.reply)} googleUrl={result.googleUrl} />
          {error && errorAtReply && <Notice tone="red">{error}</Notice>}
        </div>
      )}
    </div>
  );
}
