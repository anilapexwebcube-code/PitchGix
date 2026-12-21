"use client";
// Business suggestions while a name is typed, for the review link and review reply tools.
// Same Google Maps search as the audit and grid scan pickers (no key), through /api/gmb/search-places.
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { BizPhoto } from "@/components/gmb/grid/parts";

export type PlaceSuggestion = {
  placeId: string;
  name: string;
  address: string;
  category: string;
  rating: number | null;
  reviews: number | null;
  photo: string;
};

type State = { term: string; items: PlaceSuggestion[]; note: string; loading: boolean };

const MIN_CHARS = 3;
const WAIT_MS = 450;

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const orNull = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

function toSuggestion(value: unknown): PlaceSuggestion | null {
  if (!record(value) || typeof value.placeId !== "string" || typeof value.name !== "string") return null;
  return {
    placeId: value.placeId,
    name: value.name,
    address: typeof value.address === "string" ? value.address : "",
    category: typeof value.category === "string" ? value.category : "",
    rating: orNull(value.rating),
    reviews: orNull(value.reviews),
    photo: typeof value.photo === "string" && value.photo.startsWith("https://") ? value.photo : "",
  };
}

async function fetchSuggestions(term: string, signal: AbortSignal): Promise<{ items: PlaceSuggestion[]; note: string }> {
  const response = await fetch("/api/gmb/search-places", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ suggest: term }),
    signal,
  });
  const data: unknown = await response.json().catch(() => null);
  if (!record(data)) return { items: [], note: "" };
  if (!response.ok) return { items: [], note: typeof data.message === "string" ? data.message : "" };
  const items = Array.isArray(data.places) ? data.places.map(toSuggestion).filter((p): p is PlaceSuggestion => p !== null) : [];
  return { items, note: typeof data.hint === "string" ? data.hint : items.length ? "" : "No Google listing matches yet. Keep typing, or add the city." };
}

/**
 * Suggestions for `term` (debounced; nothing under 3 characters or while `enabled` is false).
 * Spread `inputProps` on the text box and render `list` right after it, inside a `relative` wrapper.
 */
export function usePlaceSuggest({ term, enabled, onPick }: { term: string; enabled: boolean; onPick: (place: PlaceSuggestion) => void }) {
  const listId = useId();
  const [state, setState] = useState<State>({ term: "", items: [], note: "", loading: false });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wanted = term.trim().replace(/\s+/g, " ");
  const live = enabled && wanted.length >= MIN_CHARS;

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setState((s) => ({ ...s, term: wanted, loading: true }));
      try {
        const { items, note } = await fetchSuggestions(wanted, controller.signal);
        setState({ term: wanted, items, note, loading: false });
        setActive(-1);
      } catch {
        if (!controller.signal.aborted) setState({ term: wanted, items: [], note: "", loading: false });
      }
    }, WAIT_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [live, wanted]);

  const current = live && state.term === wanted;
  const items = current ? state.items : [];
  const note = current ? state.note : "";
  const loading = live && (state.loading || state.term !== wanted);
  const shown = open && live && (items.length > 0 || Boolean(note) || loading);

  function pick(place: PlaceSuggestion) {
    setOpen(false);
    setActive(-1);
    onPick(place);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") { setOpen(false); return; }
    if (!shown || !items.length) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setActive((a) => (a + 1) % items.length); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); }
    else if (event.key === "Enter" && active >= 0) { event.preventDefault(); pick(items[active]); }
  }

  const inputProps = {
    role: "combobox" as const,
    "aria-autocomplete": "list" as const,
    "aria-expanded": shown,
    "aria-controls": listId,
    "aria-activedescendant": shown && active >= 0 ? `${listId}-${active}` : undefined,
    onKeyDown,
    onFocus: () => setOpen(true),
    onBlur: () => setOpen(false),
    onInput: () => setOpen(true),
  };

  const list = shown ? (
    <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-line bg-surface shadow-lg">
      {items.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Matching Google listings" className="max-h-80 overflow-auto p-1">
          {items.map((p, i) => (
            <li key={p.placeId} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} onMouseEnter={() => setActive(i)}
                className={`flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${i === active ? "bg-brand-50" : "hover:bg-slate-50"}`}>
                <BizPhoto name={p.name} photo={p.photo} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-semibold text-slate-900">{p.name}</span>
                    {p.rating != null && (
                      <span className="shrink-0 text-xs text-slate-500">
                        <span className="text-amber-500">★</span> {p.rating.toFixed(1)}{p.reviews != null && ` (${p.reviews.toLocaleString()})`}
                      </span>
                    )}
                  </span>
                  <span className="line-clamp-2 text-xs leading-5 text-slate-500">{[p.category, p.address].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(loading || (note && !items.length)) && (
        <p role="status" aria-live="polite" className="flex items-center gap-2 border-t border-line px-3 py-2 text-xs text-slate-500 first:border-t-0">
          {loading && <span className="size-3 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" />}
          {loading ? "Searching Google Maps…" : note}
        </p>
      )}
    </div>
  ) : null;

  return { inputProps, list, close: () => setOpen(false) };
}
