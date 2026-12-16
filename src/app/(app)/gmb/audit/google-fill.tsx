"use client";
// Find the client's Google listing by name and fill the form from it (Google Maps search, no key).
import { useEffect, useRef, useState, useTransition } from "react";
import { Button, Input, Notice } from "@/components/ui";
import type { PlaceDetails } from "@/lib/gmb/places";
import { findBusiness, getBusiness } from "./actions";

export function setField(form: HTMLFormElement, name: string, value: string | number | null | undefined) {
  if (value == null || value === "") return;
  const el = form.elements.namedItem(name);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = String(value);
}

export function setChoice(form: HTMLFormElement, name: string, value: string) {
  const el = form.querySelector<HTMLInputElement>(`input[type=radio][name="${name}"][value="${value}"]`);
  if (el) el.checked = true;
}

const stars = (p: PlaceDetails) => (p.rating != null ? `★ ${p.rating}${p.reviews != null ? ` (${p.reviews})` : ""}` : "");

/** Search box on the client form: type the brand name, pick the listing, the client fields fill in. */
export function BusinessFinder({ placeId: initial }: { placeId: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PlaceDetails[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const [placeId, setPlaceId] = useState(initial);
  const [picked, setPicked] = useState("");

  useEffect(() => {
    const term = q.trim();
    if (term.length < 3) return;
    let stale = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      const r = await findBusiness(term);
      if (stale) return;
      setSearching(false);
      if (r.ok) { setItems(r.items); setError(r.items.length ? "" : "No Google listing found. Add the city to the name, or fill the fields by hand."); setActive(-1); setOpen(true); }
      else { setItems([]); setError(r.error); }
    }, 500);
    return () => { stale = true; clearTimeout(timer); };
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function pick(p: PlaceDetails) {
    const form = box.current?.closest("form");
    if (form) {
      setField(form, "name", p.name);
      setField(form, "city", p.city);
      setField(form, "website", p.website);
      setField(form, "mapsUrl", p.mapsUrl);
      setField(form, "phone", p.phone);
      setField(form, "address", p.address);
    }
    setPlaceId(p.placeId);
    setPicked([p.name, p.address].filter(Boolean).join(", "));
    setOpen(false);
    setQ("");
    setItems([]);
    setError("");
  }

  return (
    <div ref={box} className="relative">
      <input type="hidden" name="placeId" value={placeId} />
      <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="gmb-find">Find the business on Google</label>
      <Input id="gmb-find" value={q} autoComplete="off" placeholder="Type the brand name and city, e.g. Apex Web Cube Jaipur"
        role="combobox" aria-expanded={open && items.length > 0} aria-controls="gmb-find-list" aria-autocomplete="list"
        onChange={(e) => { setQ(e.target.value); if (e.target.value.trim().length < 3) { setItems([]); setOpen(false); setError(""); } }}
        onFocus={() => items.length && setOpen(true)}
        onKeyDown={(e) => {
          if (!open || !items.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); }
          else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active]); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {open && items.length > 0 && (
        <ul id="gmb-find-list" role="listbox" className="absolute z-20 mt-1 max-h-96 w-full overflow-auto rounded-xl border border-line bg-surface py-1 shadow-lg">
          {items.map((p, i) => (
            <li key={p.placeId || `${p.name}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}
                className={`block w-full px-3 py-2 text-left hover:bg-slate-50 ${i === active ? "bg-slate-50" : ""}`}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium text-slate-900">{p.name}</span>
                  <span className="shrink-0 text-xs text-slate-500">{stars(p)}</span>
                </span>
                <span className="block text-xs text-slate-500">{[p.category, p.address].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-slate-500">
        {searching ? "Searching Google Maps…"
          : picked ? <>Filled from Google: <b>{picked}</b>. Check the fields below.</>
          : placeId ? <>Linked to a Google listing. <button type="button" className="underline" onClick={() => setPlaceId("")}>Unlink</button></>
          : "Pick the listing and the fields below fill in. No listing? Fill them by hand."}
      </p>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** On the audit form: fill the profile fields from the client's Google listing as it is now. */
export function FillFromGoogle({ placeId, name, address }: { placeId: string; name: string; address: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [loading, start] = useTransition();

  function fill() {
    start(async () => {
      const r = await getBusiness(placeId, name, address);
      if (!r.ok) { setMsg({ tone: "red", text: r.error }); return; }
      const p = r.place;
      const form = ref.current?.closest("form");
      if (!form) return;
      setChoice(form, "hasProfile", "yes");
      setChoice(form, "source", "maps");
      setField(form, "businessName", p.name);
      setField(form, "primaryCategory", p.category);
      setField(form, "additionalCategories", p.additionalCategories);
      setField(form, "phone", p.phone);
      setField(form, "websiteLink", p.website);
      setField(form, "address", p.address);
      setField(form, "rating", p.rating);
      setField(form, "reviews", p.reviews);
      setField(form, "description", p.description);
      setChoice(form, "hoursSet", p.hoursSet ? "yes" : "no");
      setMsg({ tone: "green", text: `Filled name, categories, phone, website, address, rating, reviews, hours${p.description ? ", description" : ""} from Google Maps. Fill the rest (verified, photos, services, posts) from the dashboard; the extension reads the star breakdown and reviews. Day-by-day hours, attributes and map ranks are read automatically when the audit runs.` });
    });
  }

  return (
    <div ref={ref} className="space-y-2">
      <Button type="button" variant="secondary" onClick={fill} disabled={loading}>{loading ? "Reading Google Maps…" : "Fill from Google listing"}</Button>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
