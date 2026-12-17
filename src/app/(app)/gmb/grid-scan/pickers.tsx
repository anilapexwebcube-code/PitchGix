"use client";
// The business and keyword boxes of the new scan form.
import { useEffect, useState, useTransition } from "react";
import { Button, Input, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import type { PlaceDetails } from "@/lib/gmb/places";
import { MAX_KEYWORDS, type GridBusiness } from "@/lib/gmb/grid/types";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { findPlaces, suggestKeywords } from "./actions";

const stars = (p: { rating: number | null; reviews: number | null }) => (p.rating != null ? `★ ${p.rating}${p.reviews != null ? ` (${p.reviews})` : ""}` : "");

/** Search by name, or paste a Google Maps link. */
export function BusinessPicker({ business, onPick, onClear }: { business: GridBusiness | null; onPick: (p: PlaceDetails) => void; onClear: () => void }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PlaceDetails[]>([]);
  const [active, setActive] = useState(0);
  const [note, setNote] = useState("");
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 3) return;
    let stale = false;
    const timer = setTimeout(async () => {
      setNote("Searching Google Maps…");
      const r = await findPlaces(term).catch(() => ({ ok: false as const, error: "The search did not answer. Try again." }));
      if (stale) return;
      setItems(r.ok ? r.items : []);
      setActive(0);
      setNote(!r.ok ? r.error : r.items.length ? "" : "Nothing found. Add the city to the name, or paste the Google Maps link.");
    }, 500);
    return () => { stale = true; clearTimeout(timer); };
  }, [q]);

  function pick(p: PlaceDetails) {
    onPick(p);
    setQ("");
    setItems([]);
    setNote("");
  }

  if (business) {
    return (
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Business</p>
        <div className="flex items-start justify-between gap-3 rounded-xl bg-brand-50 p-3">
          <BizPhoto name={business.name} photo={business.photo} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">{business.name}</p>
            <p className="text-xs text-slate-500">{[business.category, business.address || "Address hidden"].filter(Boolean).join(" · ")}</p>
            {business.rating != null && <p className="mt-0.5 text-xs text-slate-600">{stars(business)}</p>}
          </div>
          <button type="button" onClick={onClear} className="shrink-0 text-xs font-medium text-brand-700 hover:underline">Change</button>
        </div>
      </div>
    );
  }

  const open = q.trim().length >= 3 && items.length > 0;
  return (
    <div className="relative">
      <label htmlFor="grid-business" className="mb-1 block text-sm font-medium text-slate-700">Business</label>
      <Input id="grid-business" value={q} autoComplete="off" placeholder="Name and city, or a Google Maps link" role="combobox" aria-expanded={open} aria-controls="grid-business-list" aria-autocomplete="list"
        onChange={(e) => { setQ(e.target.value); if (e.target.value.trim().length < 3) { setItems([]); setNote(""); } }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((active + 1) % items.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((active + items.length - 1) % items.length); }
          else if (e.key === "Enter") { e.preventDefault(); pick(items[active]); }
          else if (e.key === "Escape") setItems([]);
        }} />
      {open && (
        <ul id="grid-business-list" role="listbox" className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-xl border border-line bg-surface py-1 shadow-lg">
          {items.map((p, i) => (
            <li key={p.placeId || p.cid || i} role="option" aria-selected={i === active}>
              <button type="button" onClick={() => pick(p)} className={cx("flex w-full items-start gap-3 px-3 py-2 text-left hover:bg-brand-50", i === active && "bg-brand-50")}>
                <BizPhoto name={p.name} photo={p.photo} size={32} />
                <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium text-slate-900">{p.name}</span>
                  <span className="shrink-0 text-xs text-slate-500">{stars(p)}</span>
                </span>
                <span className="block text-xs text-slate-500">{[p.category, p.address].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-slate-500" aria-live="polite">
        {note || <>Service-area business not showing? Paste its Google Maps link. <button type="button" className="font-medium text-brand-700 hover:underline" aria-expanded={help} onClick={() => setHelp(!help)}>How to get the link</button></>}
      </p>
      {help && (
        <ol className="mt-2 list-decimal space-y-1 rounded-xl border border-line bg-surface-2 py-3 pl-8 pr-3 text-xs text-slate-600">
          <li>Open Google Maps and search for the business.</li>
          <li>Open its profile and press <b>Share</b>.</li>
          <li>Press <b>Copy link</b> and paste it in the box above.</li>
        </ol>
      )}
    </div>
  );
}

/** Up to five keywords, typed or picked from suggestions. */
export function Keywords({ keywords, typed, setTyped, add, remove, business, city }: {
  keywords: string[]; typed: string; setTyped: (s: string) => void; add: (k: string) => boolean; remove: (k: string) => void; business: GridBusiness | null; city: string;
}) {
  const [ideas, setIdeas] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const full = keywords.length >= MAX_KEYWORDS;
  const left = ideas.filter((k) => !keywords.some((x) => x.toLowerCase() === k));
  const enter = () => { if (add(typed)) setTyped(""); };

  function suggest() {
    if (!business) return;
    start(async () => {
      const r = await suggestKeywords(business, city);
      setError(r.ok ? "" : r.error);
      if (r.ok) setIdeas(r.keywords);
    });
  }

  return (
    <div>
      <label htmlFor="grid-keyword" className="mb-1 block text-sm font-medium text-slate-700">Keywords <span className="font-normal text-slate-500">(up to {MAX_KEYWORDS})</span></label>
      {keywords.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {keywords.map((k) => (
            <li key={k} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-xs font-medium text-brand-700">
              {k}
              <button type="button" aria-label={`Remove ${k}`} onClick={() => remove(k)} className="grid size-5 place-items-center rounded-full hover:bg-brand-100"><Icon name="x" size={11} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input id="grid-keyword" value={typed} maxLength={80} disabled={full} placeholder={full ? `${MAX_KEYWORDS} keywords added` : "Type a keyword, press Enter"} className="w-auto min-w-0 flex-1"
          onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); enter(); } }} />
        <Button type="button" variant="secondary" className="px-2.5" aria-label="Add keyword" title="Add keyword" disabled={full || !typed.trim()} onClick={enter}><Icon name="plus" size={16} /></Button>
        <Button type="button" variant="secondary" className="px-2.5" aria-label="Suggest keywords" title={business ? "Suggest keywords" : "Pick a business first"} disabled={!business || busy || full} onClick={suggest}><Icon name="sparkle" size={16} /></Button>
      </div>
      {busy && <p className="mt-1 text-xs text-slate-500">Looking for ideas…</p>}
      {!full && left.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {left.map((k) => <button key={k} type="button" onClick={() => add(k)} className="rounded-full border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:border-brand-500 hover:text-brand-700">+ {k}</button>)}
        </div>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
