"use client";
// Find the client's Google listing by name and fill the form from it.
import { useEffect, useRef, useState, useTransition } from "react";
import { Button, Input, Notice } from "@/components/ui";
import type { PlaceDetails, PlaceSuggestion } from "@/lib/gmb/places";
import { findBusiness, getBusiness } from "./actions";

const newSession = () => crypto.randomUUID();

function setField(form: HTMLFormElement, name: string, value: string | null | undefined) {
  if (value == null || value === "") return;
  const el = form.elements.namedItem(name);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = value;
}

function setChoice(form: HTMLFormElement, name: string, value: string) {
  const el = form.querySelector<HTMLInputElement>(`input[type=radio][name="${name}"][value="${value}"]`);
  if (el) el.checked = true;
}

const STATUS: Record<string, string> = {
  CLOSED_TEMPORARILY: "Google shows this business as temporarily closed.",
  CLOSED_PERMANENTLY: "Google shows this business as permanently closed.",
};

/** Search box on the client form: type the brand name, pick the listing, the client fields fill in. */
export function BusinessFinder({ placeId: initial, hasKey }: { placeId: string; hasKey: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const session = useRef("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState("");
  const [placeId, setPlaceId] = useState(initial);
  const [picked, setPicked] = useState("");
  const [loading, start] = useTransition();

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const timer = setTimeout(async () => {
      session.current ||= newSession();
      const r = await findBusiness(term, session.current);
      if (r.ok) { setItems(r.items); setError(""); setActive(-1); setOpen(true); } else { setItems([]); setError(r.error); }
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function pick(s: PlaceSuggestion) {
    setOpen(false);
    start(async () => {
      const r = await getBusiness(s.placeId, session.current);
      session.current = "";
      if (!r.ok) { setError(r.error); return; }
      const p = r.place;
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
      setQ("");
      setItems([]);
      setError(STATUS[p.status] || "");
    });
  }

  if (!hasKey) {
    return <Notice tone="amber">To find the business on Google by its name, an admin adds the Google API key in Settings → Google API key. You can still fill the fields by hand.</Notice>;
  }

  return (
    <div ref={box} className="relative">
      <input type="hidden" name="placeId" value={placeId} />
      <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="gmb-find">Find the business on Google</label>
      <Input id="gmb-find" value={q} autoComplete="off" placeholder="Type the brand name, e.g. Apex Web Cube Jaipur"
        role="combobox" aria-expanded={open && items.length > 0} aria-controls="gmb-find-list" aria-autocomplete="list"
        onChange={(e) => { setQ(e.target.value); if (e.target.value.trim().length < 2) { setItems([]); setOpen(false); } }} onFocus={() => items.length && setOpen(true)}
        onKeyDown={(e) => {
          if (!open || !items.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); }
          else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active]); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {open && items.length > 0 && (
        <ul id="gmb-find-list" role="listbox" className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-xl border border-line bg-surface py-1 shadow-lg">
          {items.map((s, i) => (
            <li key={s.placeId} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}
                className={`block w-full px-3 py-2 text-left hover:bg-slate-50 ${i === active ? "bg-slate-50" : ""}`}>
                <span className="block text-sm font-medium text-slate-900">{s.name}</span>
                {s.detail && <span className="block text-xs text-slate-500">{s.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-slate-500">
        {loading ? "Reading the listing from Google…"
          : picked ? <>Filled from Google: <b>{picked}</b>. Check the fields below.</>
          : placeId ? <>Linked to a Google listing. <button type="button" className="underline" onClick={() => setPlaceId("")}>Unlink</button></>
          : "Pick the listing and the fields below fill in. No listing? Fill them by hand."}
      </p>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** On the audit form: fill the profile fields from the client's Google listing, read now. */
export function FillFromGoogle({ placeId }: { placeId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState<{ tone: "green" | "red" | "amber"; text: string } | null>(null);
  const [loading, start] = useTransition();

  function fill() {
    start(async () => {
      const r = await getBusiness(placeId, "");
      if (!r.ok) { setMsg({ tone: "red", text: r.error }); return; }
      const p: PlaceDetails = r.place;
      const form = ref.current?.closest("form");
      if (!form) return;
      setChoice(form, "hasProfile", "yes");
      setField(form, "businessName", p.name);
      setField(form, "primaryCategory", p.category);
      setField(form, "phone", p.phone);
      setField(form, "websiteLink", p.website);
      setField(form, "address", p.address);
      setField(form, "rating", p.rating == null ? null : String(p.rating));
      setField(form, "reviews", p.reviews == null ? null : String(p.reviews));
      setChoice(form, "hoursSet", p.hoursSet ? "yes" : "no");
      const extra = STATUS[p.status] ? ` ${STATUS[p.status]}` : "";
      setMsg({ tone: extra ? "amber" : "green", text: `Filled name, category, phone, website, address, rating, reviews and hours from Google.${extra} Fill the rest (verified, description, photos, services, posts, reviews breakdown) from the dashboard.` });
    });
  }

  return (
    <div ref={ref} className="space-y-2">
      <Button type="button" variant="secondary" onClick={fill} disabled={loading}>{loading ? "Reading Google…" : "Fill from Google listing"}</Button>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
