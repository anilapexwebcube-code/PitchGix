"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Field, Input, Notice } from "@/components/ui";
import { ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { usePlaceSuggest } from "@/components/gmb/place-suggest";
import { readListingWithExtension } from "@/lib/gmb/extension-bridge";
import { cidFromPlaceId, parseReviewInput, ReviewLinkInputError } from "@/lib/gmb/review-link";
import { starsLabel, type FetchedReview, type ReviewedPlace } from "@/lib/gmb/review-response";

type Choice = { placeId: string; name: string; address: string };
/** `via`: read by the PitchGix extension in this browser (newest first), or by the server's Places key. */
/** via "profile": read from the connected Google profile (Business accounts), which also knows every owner reply. */
export type FoundReviews = { place: ReviewedPlace; reviews: FetchedReview[]; via?: "extension" | "api" | "profile" };

/** How many reviews the extension reads: enough to choose from, quick enough to wait for. */
const EXTENSION_REVIEWS = 30;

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

const AVATAR = ["bg-indigo-100 text-indigo-700", "bg-cyan-100 text-cyan-800", "bg-fuchsia-100 text-fuchsia-700", "bg-amber-100 text-amber-800",
  "bg-emerald-100 text-emerald-800", "bg-rose-100 text-rose-700", "bg-violet-100 text-violet-700", "bg-sky-100 text-sky-800"];

/** The first letter of a name on a colour picked from the name, so each reviewer looks distinct. */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const letter = name.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? "?";
  const hue = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR.length;
  return (
    <span aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.4 }}
      className={`grid shrink-0 place-items-center rounded-full font-semibold dark:bg-slate-700 dark:text-slate-100 ${AVATAR[hue]}`}>{letter}</span>
  );
}

type Filter = "open" | "all" | "answered" | "low";

/** One review in the list: the whole row picks it. */
function ReviewRow({ review, selected, onSelect }: { review: FetchedReview; selected: boolean; onSelect: () => void }) {
  return (
    <li>
      <button type="button" onClick={onSelect} aria-pressed={selected}
        className={`group relative flex w-full gap-3 px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 ${selected ? "bg-brand-50/80" : "hover:bg-surface-2"}`}>
        {selected && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-brand-600" aria-hidden="true" />}
        <Avatar name={review.author} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-slate-900">{review.author}</span>
            {review.ownerReply !== undefined && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[0.6875rem] font-medium text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300">
                <Icon name="check" size={11} />Answered
              </span>
            )}
            <span className="ml-auto shrink-0 text-xs text-slate-500">{review.relativeTime}</span>
          </span>
          <span className="mt-0.5 block"><Stars rating={review.rating} size={12} /></span>
          <span className={`mt-1.5 block text-[0.8125rem] leading-5 ${review.text ? "line-clamp-2 text-slate-600" : "italic text-slate-500"}`}>
            {review.text || "Rating only, with no written review."}
          </span>
        </span>
        <span className={`mt-1 grid size-6 shrink-0 place-items-center rounded-full transition-colors ${selected ? "bg-btn text-btn-fg" : "text-transparent group-hover:text-slate-400"}`} aria-hidden="true">
          <Icon name={selected ? "check" : "reply"} size={13} />
        </span>
      </button>
    </li>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${active ? "border-transparent bg-btn text-btn-fg shadow-sm" : "border-line bg-surface text-slate-600 hover:border-slate-300 hover:text-slate-900"}`}>
      {children}
    </button>
  );
}

/** The business, filters and a scrolling list of its reviews. */
export function ReviewList({ found, selectedId, onSelect }: { found: FoundReviews; selectedId: string | null; onSelect: (review: FetchedReview) => void }) {
  const { place, reviews } = found;
  const knowsAnswered = found.via === "extension" || found.via === "profile";
  const open = reviews.filter((r) => r.ownerReply === undefined);
  const low = reviews.filter((r) => r.rating != null && r.rating <= 3);
  const [filter, setFilter] = useState<Filter>(knowsAnswered && open.length ? "open" : "all");
  const shown = filter === "open" ? open : filter === "answered" ? reviews.filter((r) => r.ownerReply !== undefined) : filter === "low" ? low : reviews;

  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className="flex items-start gap-3 bg-surface-2 px-4 py-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name="store" size={19} /></span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
            <span className="truncate">{place.name || "This business"}</span>
            {STATUS_NOTE[place.status] && <Badge tone="amber">{STATUS_NOTE[place.status]}</Badge>}
          </p>
          {place.address && <p className="truncate text-xs text-slate-500">{place.address}</p>}
          {place.rating != null && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{place.rating.toFixed(1)}</span>
              <Stars rating={Math.round(place.rating)} size={12} />
              {place.reviewCount != null && <span>{place.reviewCount.toLocaleString()} reviews</span>}
            </p>
          )}
        </div>
        {place.mapsUrl && (
          <a href={place.mapsUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
            Maps<Icon name="external" size={12} />
          </a>
        )}
      </div>

      {reviews.length === 0
        ? <p className="border-t border-line px-4 py-6 text-center text-sm text-slate-500">Google didn’t share any reviews for this business. Copy the one you want to answer and paste it in the other tab.</p>
        : (
          <>
            <div className="flex gap-1.5 overflow-x-auto border-y border-line bg-surface px-4 py-2.5" role="group" aria-label="Show reviews">
              {knowsAnswered && <Chip active={filter === "open"} onClick={() => setFilter("open")}>To answer · {open.length}</Chip>}
              <Chip active={filter === "all"} onClick={() => setFilter("all")}>All · {reviews.length}</Chip>
              {knowsAnswered && <Chip active={filter === "answered"} onClick={() => setFilter("answered")}>Answered · {reviews.length - open.length}</Chip>}
              {low.length > 0 && <Chip active={filter === "low"} onClick={() => setFilter("low")}>3 stars or less · {low.length}</Chip>}
            </div>
            {shown.length === 0
              ? <p className="px-4 py-8 text-center text-sm text-slate-500">{filter === "open" ? "Every review here already has your reply. Nice work." : "No reviews match this filter."}</p>
              : (
                <ul className="max-h-[min(34rem,60vh)] divide-y divide-line overflow-y-auto overscroll-contain">
                  {shown.map((review) => (
                    <ReviewRow key={review.id} review={review} selected={review.id === selectedId} onSelect={() => onSelect(review)} />
                  ))}
                </ul>
              )}
            <p className="border-t border-line bg-surface-2 px-4 py-2.5 text-[0.6875rem] leading-4 text-slate-500">
              {found.via === "profile"
                ? "Read from the connected Google profile, newest first (up to 100). A reply you post replaces the one on Google."
                : found.via === "extension"
                ? `Read from Google Maps by your PitchGix extension, newest first (up to ${EXTENSION_REVIEWS}). For an older review, paste it instead.`
                : "Google shares up to five reviews per business, picked by relevance, so the newest may not be here. For another one, paste it instead."}
            </p>
          </>
        )}
    </div>
  );
}

/** Loading placeholder while the reviews are read. */
function ReadingReviews({ text }: { text: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line" role="status" aria-live="polite">
      <p className="flex items-center gap-2.5 bg-surface-2 px-4 py-3 text-sm font-medium text-brand-700">
        <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" /><ShimmerText>{text}</ShimmerText>
      </p>
      <ul className="divide-y divide-line" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex gap-3 px-4 py-3.5">
            <span className="size-9 animate-pulse rounded-full bg-slate-100" />
            <span className="flex-1 space-y-2 pt-1">
              <span className="block h-3 w-1/3 animate-pulse rounded bg-slate-100" />
              <span className="block h-3 w-5/6 animate-pulse rounded bg-slate-100" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "4 months ago Thank you…" from older extensions: the reply without its age. */
const withoutAge = (text: string) => text.replace(/^(?:Edited\s+)?(?:a|an|\d+)\s+(?:second|minute|hour|day|week|month|year)s?\s+ago\s*/i, "");

/** The listing's Google Maps link in English, as the extension expects it. */
function listingUrl(placeId: string) {
  const cid = cidFromPlaceId(placeId);
  return cid ? `https://www.google.com/maps?cid=${cid}&hl=en` : `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}&hl=en`;
}

/** Finds a business from its name, a Maps link or a Place ID, and lists its Google reviews: read by the
 *  PitchGix extension in this browser when it is installed (free, newest first), else by the server's Places key. */
export function ReviewFinder({ available, extension, found, selectedId, onFound, onSelect }: {
  /** the server can fetch reviews with a Places key */
  available: boolean | null;
  /** the PitchGix extension answered on this page */
  extension: boolean | null;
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
  const usable = available === true || extension === true ? true : available === false && extension === false ? false : null;
  const suggest = usePlaceSuggest({
    term: [query, area].map((part) => part.trim()).filter(Boolean).join(" "),
    enabled: usable !== false && !loading && picked !== query && looksLikeName(query),
    onPick: (place) => {
      setQuery(place.name);
      setPicked(place.name);
      void pick(place);
    },
  });

  /** Reviews read by the extension, or an error message when it couldn't read them. */
  async function readWithExtension(placeId: string): Promise<FoundReviews | string> {
    setLoading("Reading the reviews on Google Maps…");
    const url = listingUrl(placeId);
    const result = await readListingWithExtension(url, EXTENSION_REVIEWS, (text) => setLoading(text), { hidden: true });
    if (!result.ok) return result.error;
    const p = result.place;
    return {
      via: "extension",
      place: {
        placeId,
        name: p.name,
        address: p.address,
        category: p.category,
        rating: p.rating,
        reviewCount: p.reviews,
        mapsUrl: url.replace(/&hl=en$/, ""),
        status: "unknown",
      },
      reviews: result.reviews.list.filter((r) => r.text || r.stars != null).map((r) => ({
        id: r.id,
        author: r.author || "A Google user",
        authorUrl: "",
        rating: r.stars,
        text: r.text,
        language: "",
        relativeTime: r.ago,
        publishTime: "",
        googleMapsUrl: "",
        ...(r.replied ? { ownerReply: withoutAge(r.reply) } : {}),
      })),
    };
  }

  async function load(placeId: string) {
    if (extension) {
      const read = await readWithExtension(placeId);
      if (typeof read !== "string") {
        setChoices([]);
        onFound(read);
        return;
      }
      if (!available) throw new FinderError(`${read} You can also paste the review text instead.`);
    }
    if (!available) throw new FinderError("Reading reviews from Google isn’t available here. Paste the review text instead.");
    setLoading("Fetching the reviews Google shares…");
    const data = await post("/api/gmb/place-reviews", { placeId });
    if (!isFound(data)) throw new FinderError("Google sent an unexpected answer. Please try again.");
    setChoices([]);
    onFound({ place: data.place, reviews: data.reviews, via: "api" });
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
      {usable === false && (
        <Notice tone="amber">
          Reading reviews from Google isn’t available here right now. Paste the review text instead and you get the same reply.
          Teammates with the PitchGix browser extension can read reviews straight from Google Maps.
        </Notice>
      )}
      <form onSubmit={find} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 @3xl:grid-cols-[minmax(0,1fr)_10rem_auto]">
        <Field label="Business" className="col-span-2 @3xl:col-span-1">
          <div className="relative">
            <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={2_048} className="h-11 pl-9"
              placeholder="Type a business name, or paste a Maps link" autoComplete="off" disabled={usable === false} {...suggest.inputProps} />
            {suggest.list}
          </div>
        </Field>
        <Field label="City (optional)">
          <Input value={area} onChange={(event) => setArea(event.target.value)} maxLength={80} className="h-11" placeholder="e.g. Jaipur" disabled={usable === false} />
        </Field>
        <Button type="submit" className="h-11 gap-2 px-5" disabled={Boolean(loading) || usable === false}>
          {loading ? <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Icon name="search" size={15} />}
          Find reviews
        </Button>
      </form>

      {error && <Notice tone="red">{error}</Notice>}
      {loading && <ReadingReviews text={loading} />}

      {choices.length > 0 && !loading && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-800">Several businesses match. Which one is it?</p>
          <ul className="overflow-hidden rounded-xl border border-line divide-y divide-line">
            {choices.map((choice) => (
              <li key={choice.placeId}>
                <button type="button" onClick={() => pick(choice)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2">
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

      {found && !loading && <ReviewList key={found.place.placeId + found.reviews.length} found={found} selectedId={selectedId} onSelect={onSelect} />}

      {!found && !loading && !choices.length && usable !== false && (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-line px-4 py-5 text-sm text-slate-500">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-slate-400"><Icon name="star" size={18} /></span>
          <span>
            Start typing the business name and pick it from the list.
            {extension ? " Your PitchGix extension reads its newest reviews in the background." : " Its Google reviews show up here."}
          </span>
        </div>
      )}
    </div>
  );
}
