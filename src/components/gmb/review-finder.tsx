"use client";

import { useState, type FormEvent } from "react";
import { Badge, Button, Field, Input, Notice } from "@/components/ui";
import { Icon } from "@/components/icons";
import { usePlaceSuggest } from "@/components/gmb/place-suggest";
import { parseReviewInput, ReviewLinkInputError } from "@/lib/gmb/review-link";
import { starsLabel, type FetchedReview, type ReviewedPlace } from "@/lib/gmb/review-response";

type Choice = { placeId: string; name: string; address: string };
export type FoundReviews = { place: ReviewedPlace; reviews: FetchedReview[] };

class FinderError extends Error {}

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isChoice = (value: unknown): value is Choice =>
  record(value) && typeof value.placeId === "string" && typeof value.name === "string" && typeof value.address === "string";

async function post(path: string, body: Record<string, string>) {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new FinderError("We couldn’t reach the server. Check your connection and try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!record(data)) throw new FinderError("The server sent an unexpected answer. Please try again.");
  if (!response.ok) throw new FinderError(typeof data.message === "string" ? data.message : "That didn’t work. Please try again.");
  return data;
}

function isFound(value: Record<string, unknown>): value is FoundReviews & Record<string, unknown> {
  return record(value.place) && typeof value.place.placeId === "string" && Array.isArray(value.reviews);
}

/** A business name, not a link or an ID: worth suggesting listings for. */
function looksLikeName(text: string) {
  try {
    return parseReviewInput(text).kind === "search";
  } catch {
    return false;
  }
}

export function Stars({ rating, size = 14 }: { rating: number | null; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={starsLabel(rating)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"
          className={rating != null && n <= rating ? "fill-amber-400 text-amber-400" : "fill-transparent text-slate-300"}>
          <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      ))}
    </span>
  );
}

const STATUS_NOTE: Partial<Record<ReviewedPlace["status"], string>> = {
  temporarily_closed: "Temporarily closed",
  permanently_closed: "Permanently closed",
};

function ReviewCard({ review, selected, onSelect }: { review: FetchedReview; selected: boolean; onSelect: () => void }) {
  const [open, setOpen] = useState(false);
  const long = review.text.length > 280;
  return (
    <li className={`rounded-xl border p-4 transition-colors ${selected ? "border-brand-400 bg-brand-50/60 ring-2 ring-brand-100" : "border-line bg-surface hover:border-slate-300"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold uppercase text-slate-600" aria-hidden="true">
          {review.author.trim().charAt(0) || "?"}
        </span>
        <span className="min-w-0 flex-1">
          {review.authorUrl
            ? <a href={review.authorUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold text-slate-900 hover:underline">{review.author}</a>
            : <span className="block truncate text-sm font-semibold text-slate-900">{review.author}</span>}
          <span className="flex items-center gap-2 text-xs text-slate-500">
            <Stars rating={review.rating} size={13} />
            {review.relativeTime && <span>{review.relativeTime}</span>}
          </span>
        </span>
      </div>
      {review.text
        ? <p className={`mt-3 whitespace-pre-line break-words text-sm leading-6 text-slate-700 ${long && !open ? "line-clamp-4" : ""}`}>{review.text}</p>
        : <p className="mt-3 text-sm italic text-slate-500">Rating only, with no written review.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant={selected ? "primary" : "secondary"} onClick={onSelect} aria-pressed={selected} className="gap-1.5">
          <Icon name={selected ? "check" : "reply"} size={14} />{selected ? "Selected" : "Reply to this review"}
        </Button>
        {long && (
          <button type="button" onClick={() => setOpen(!open)} className="rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
            {open ? "Show less" : "Read all"}
          </button>
        )}
        {review.googleMapsUrl && (
          <a href={review.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="ml-auto rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            Open on Google
          </a>
        )}
      </div>
    </li>
  );
}

/** Finds a business from its name, a Maps link or a Place ID, and lists the reviews Google shares for it. */
export function ReviewFinder({ available, found, selectedId, onFound, onSelect }: {
  available: boolean | null;
  found: FoundReviews | null;
  selectedId: string | null;
  onFound: (found: FoundReviews | null) => void;
  onSelect: (review: FetchedReview) => void;
}) {
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const suggest = usePlaceSuggest({
    term: [query, area].map((part) => part.trim()).filter(Boolean).join(" "),
    enabled: available !== false && !loading && picked !== query && looksLikeName(query),
    onPick: (place) => {
      setQuery(place.name);
      setPicked(place.name);
      void pick(place);
    },
  });

  async function load(placeId: string) {
    setLoading("Fetching the reviews Google shares…");
    const data = await post("/api/gmb/place-reviews", { placeId });
    if (!isFound(data)) throw new FinderError("Google sent an unexpected answer. Please try again.");
    setChoices([]);
    onFound({ place: data.place, reviews: data.reviews });
  }

  async function search(text: string) {
    setLoading("Looking for the business on Google…");
    const data = await post("/api/gmb/search-places", { query: text });
    const places = Array.isArray(data.places) ? data.places.filter(isChoice) : [];
    if (places.length === 0) throw new FinderError(`No business matched “${text}”. Check the spelling, or add the city or street.`);
    if (places.length === 1) return load(places[0].placeId);
    setChoices(places);
  }

  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setChoices([]);
    onFound(null);
    const text = query.trim();
    suggest.close();
    if (!text) {
      setError("Enter the business name, its Google Maps link, or its Place ID.");
      return;
    }
    try {
      const parsed = parseReviewInput(text);
      if (parsed.kind === "search") {
        await search([parsed.query, area.trim()].filter(Boolean).join(" ").slice(0, 200));
        return;
      }
      let placeId = parsed.kind === "listing" ? parsed.placeId : null;
      let cid = parsed.kind === "listing" ? parsed.cid : null;
      if (parsed.kind === "resolve") {
        setLoading("Opening the Google Maps link…");
        const data = await post("/api/gmb/resolve-maps-link", { url: parsed.url });
        if (typeof data.placeId === "string") placeId = data.placeId;
        else if (typeof data.cid === "string") cid = data.cid;
        else if (typeof data.searchQuery === "string") {
          await search(data.searchQuery);
          return;
        } else throw new FinderError("That link doesn’t say which business it is. Open the business on Google Maps and copy its link again.");
      }
      if (!placeId && cid) {
        setLoading("Finding the business on Google…");
        const { listing } = await post("/api/gmb/search-places", { cid });
        if (!isChoice(listing)) throw new FinderError("Google sent an unexpected answer. Please try again.");
        placeId = listing.placeId;
      }
      if (!placeId) throw new FinderError("That doesn’t identify a business. Type its name and city instead.");
      await load(placeId);
    } catch (caught) {
      setError(caught instanceof FinderError || caught instanceof ReviewLinkInputError ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(null);
    }
  }

  async function pick(choice: Choice) {
    setError(null);
    setChoices([]);
    onFound(null);
    try {
      await load(choice.placeId);
    } catch (caught) {
      setError(caught instanceof FinderError ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="space-y-4">
      {available === false && (
        <Notice tone="amber">
          Fetching reviews from Google isn’t set up on this site yet (it needs a Google Places API key). You can still paste any review and get a reply.
        </Notice>
      )}
      <form onSubmit={find} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto] sm:items-end">
        <Field label="Business name, Google Maps link or Place ID">
          <div className="relative">
            <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={2_048} className="h-10 pl-9"
              placeholder="Start typing a business name, or paste a Maps link" autoComplete="off" disabled={available === false} {...suggest.inputProps} />
            {suggest.list}
          </div>
        </Field>
        <Field label="City or area (optional)">
          <Input value={area} onChange={(event) => setArea(event.target.value)} maxLength={80} className="h-10" placeholder="e.g. Leeds" disabled={available === false} />
        </Field>
        <Button type="submit" className="h-10 gap-2" disabled={Boolean(loading) || available === false}>
          {loading ? <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Icon name="search" size={15} />}
          Find reviews
        </Button>
      </form>

      {loading && <p className="text-sm text-brand-700" role="status" aria-live="polite">{loading}</p>}
      {error && <Notice tone="red">{error}</Notice>}

      {choices.length > 0 && !loading && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-800">Several businesses match. Which one is it?</p>
          <ul className="grid gap-2">
            {choices.map((choice) => (
              <li key={choice.placeId}>
                <button type="button" onClick={() => pick(choice)}
                  className="flex w-full items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/50">
                  <Icon name="pin" size={16} className="mt-0.5 shrink-0 text-brand-700" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900">{choice.name}</span>
                    <span className="block text-xs text-slate-500">{choice.address}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {found && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                {found.place.name || "This business"}
                {STATUS_NOTE[found.place.status] && <Badge tone="amber">{STATUS_NOTE[found.place.status]}</Badge>}
              </p>
              {found.place.address && <p className="text-xs text-slate-500">{found.place.address}</p>}
              {found.place.rating != null && (
                <p className="mt-1 flex items-center gap-2 text-sm text-slate-700">
                  <span className="font-semibold">{found.place.rating.toFixed(1)}</span>
                  <Stars rating={Math.round(found.place.rating)} size={13} />
                  {found.place.reviewCount != null && <span className="text-slate-500">{found.place.reviewCount.toLocaleString()} reviews</span>}
                </p>
              )}
            </div>
            {found.place.mapsUrl && (
              <a href={found.place.mapsUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
                View on Google Maps
              </a>
            )}
          </div>

          {found.reviews.length === 0
            ? <Notice tone="blue">Google didn’t share any reviews for this business. If it has reviews, copy the one you want to answer and paste it in the other tab.</Notice>
            : (
              <>
                <ul className="grid gap-3">
                  {found.reviews.map((review) => (
                    <ReviewCard key={review.id} review={review} selected={review.id === selectedId} onSelect={() => onSelect(review)} />
                  ))}
                </ul>
                <p className="text-xs leading-5 text-slate-500">
                  Reviews from Google. Google shares up to five reviews per business and picks them by relevance, so the newest may not be here. To answer another one, paste it instead.
                </p>
              </>
            )}
        </div>
      )}
    </div>
  );
}
