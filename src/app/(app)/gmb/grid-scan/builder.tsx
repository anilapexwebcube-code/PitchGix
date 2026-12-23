"use client";
// The new scan form: pick the business and keywords, shape the grid on the map, run it now or on a schedule.
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LayerGroup } from "leaflet";
import { Button, Field, Input, Select, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { EmailSwitch, MapButton, RuleFields, Segmented, Switch } from "@/components/gmb/grid/parts";
import { markBusiness, pin, pinSize, toggleFullscreen, useLeaflet } from "@/components/gmb/grid/leaflet";
import type { PlaceDetails } from "@/lib/gmb/places";
import { METRES, dotsIn, inUnit, makePoints, middleOf, offset, toMetres } from "@/lib/gmb/grid/geo";
import { MAX_KEYWORDS, MAX_POINTS, SIZES, SPACINGS, type GridBusiness, type GridConfig, type GridShape, type LatLng, type ScheduleRule, type Unit } from "@/lib/gmb/grid/types";
import { checkLand, findCentre, launch } from "./actions";
import { BusinessPicker, Keywords } from "./pickers";

type Base = { centre: LatLng | null; unit: Unit; shape: GridShape; size: number; step: number; byRadius: boolean; radius: number; polygon: LatLng[] };
type Dot = LatLng & { id: number; on: boolean; /** search it although it is on water or in a park */ keep?: boolean };

// the theme's own colour. The drawn area is an SVG line, which takes it from .pgx-map-area (globals.css).
const ACCENT = "var(--pgx-btn)";
const keyOf = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
const r6 = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 });
const spacingOf = (b: Base) => (b.byRadius && b.shape !== "draw" ? (b.radius * METRES[b.unit]) / ((b.size - 1) / 2) : b.step * METRES[b.unit]);

/** The form lies on the map from this width on (Tailwind lg). */
const wide = () => matchMedia("(min-width: 1024px)").matches;

let nextId = 1;
const asDots = (points: LatLng[]): Dot[] => points.map((p) => ({ ...p, id: nextId++, on: true }));
const dotsFor = (b: Base): Dot[] => (b.centre || b.shape === "draw"
  ? asDots(makePoints({ shape: b.shape, centre: b.centre ?? { lat: 0, lng: 0 }, size: b.size, spacingM: spacingOf(b), polygon: b.polygon })) : []);

const toBusiness = (p: PlaceDetails): GridBusiness => ({
  name: p.name, placeId: p.placeId, cid: p.cid, address: p.address, category: p.category, website: p.website, mapsUrl: p.mapsUrl,
  rating: p.rating, reviews: p.reviews, lat: p.lat, lng: p.lng, country: p.country ?? "", photo: p.photo,
});

function startBase(initial: GridConfig | null): Base {
  if (!initial) return { centre: null, unit: "km", shape: "square", size: 5, step: 1, byRadius: false, radius: 2, polygon: [] };
  const step = initial.spacingM / METRES[initial.unit], half = (initial.size - 1) / 2;
  const listed = SPACINGS[initial.unit].find((s) => Math.abs(s - step) < 0.001);
  return {
    centre: { lat: initial.lat, lng: initial.lng }, unit: initial.unit, shape: initial.shape, size: initial.size, polygon: initial.polygon,
    step: listed ?? (initial.shape === "draw" ? step : 1), byRadius: !listed && initial.shape !== "draw", radius: Math.round(step * half * 100) / 100,
  };
}

export type BuilderProps = {
  /** an earlier scan to start from */
  initial: GridConfig | null;
  creditsLeft: number | null;
  zones: string[];
  rule: ScheduleRule;
  /** the address a finished scan can be emailed from; null = the person has no mailbox connected */
  mailbox: string | null;
};

export function GridBuilder({ initial, creditsLeft, zones, rule: firstRule, mailbox }: BuilderProps) {
  const router = useRouter();
  const [business, setBusiness] = useState<GridBusiness | null>(initial?.business ?? null);
  const [city, setCity] = useState("");
  const [keywords, setKeywords] = useState<string[]>(initial?.keywords ?? []);
  const [typed, setTyped] = useState("");
  const [base, setBase] = useState<Base>(() => startBase(initial));
  const [dots, setDots] = useState<Dot[]>(() => (initial ? asDots([...initial.points, ...initial.skipped]) : []));
  const [edited, setEdited] = useState(false);
  const [mode, setMode] = useState<"" | "add" | "move">("");
  const [drawing, setDrawing] = useState(false);
  const [avoid, setAvoid] = useState(true);
  const [land, setLand] = useState<Record<string, boolean>>({});
  const [landState, setLandState] = useState<"" | "checking" | "ok" | "failed">("");
  const [place, setPlace] = useState("");
  const [placeError, setPlaceError] = useState("");
  const [finding, startFind] = useTransition();
  const [runMode, setRunMode] = useState<"now" | "scheduled">("now");
  const [rule, setRule] = useState(firstRule);
  const [firstNow, setFirstNow] = useState(true);
  const [emailMe, setEmailMe] = useState(false);
  const [error, setError] = useState("");
  const [starting, startRun] = useTransition();
  const fit = useRef(true);

  /** Changes the shape of the grid: the points are laid out again and edits are dropped. */
  function change(patch: Partial<Base>) {
    const next = { ...base, ...patch };
    setBase(next);
    setDots(dotsFor(next));
    setEdited(false);
    setMode("");
    fit.current = true;
  }

  const skipped = (d: Dot) => avoid && !d.keep && land[keyOf(d)] === true;
  const active = dots.filter((d) => d.on && !skipped(d));
  const hollow = dots.filter(skipped).length;
  const pending = typed.trim();
  // a keyword still in the box counts, so it is not forgotten
  const list = pending && !keywords.some((k) => k.toLowerCase() === pending.toLowerCase()) ? [...keywords, pending] : keywords;
  const cost = active.length * list.length;

  // ---------- water and parks ----------
  const unknown = useMemo(() => (avoid ? dots.filter((d) => land[keyOf(d)] === undefined) : []), [avoid, dots, land]);
  useEffect(() => {
    if (!unknown.length || unknown.length > MAX_POINTS * 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      setLandState("checking");
      const ask = unknown.map(({ lat, lng }) => ({ lat, lng }));
      const r = await checkLand(ask).catch(() => null);
      if (stale) return;
      setLandState(r ? "ok" : "failed");
      if (r) setLand((old) => ({ ...old, ...Object.fromEntries(ask.map((p, i) => [keyOf(p), r[i]])) }));
    }, 600);
    return () => { stale = true; clearTimeout(timer); };
  }, [unknown]);

  // ---------- map ----------
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const m = useLeaflet(box, base.centre ? { ...base.centre, zoom: 12 } : { lat: 22.5, lng: 79, zoom: 4.5 }, "bottomright");
  const layer = useRef<LayerGroup | null>(null);

  /** Width of the map that the form lies on. */
  const covered = () => (wide() && panel.current ? panel.current.offsetLeft + panel.current.offsetWidth : 0);
  const fitMap = useCallback(() => {
    const pts: LatLng[] = [...dots, ...base.polygon, ...(!dots.length && !base.polygon.length && base.centre ? [base.centre] : [])];
    if (!m || !pts.length) return;
    m.map.fitBounds(m.L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number])), { paddingTopLeft: [covered() + 36, 36], paddingBottomRight: [72, 36], maxZoom: 15 });
  }, [m, dots, base.polygon, base.centre]);

  function clickMap(p: LatLng) {
    if (drawing) { setBase({ ...base, polygon: [...base.polygon, p] }); return; }
    if (mode === "add") { setDots([...dots, { ...p, id: nextId++, on: true, keep: true }]); setEdited(true); return; }
    if (mode === "move" && base.centre) {
      // the whole grid moves, with every edit made to it
      const from = base.centre, shift = (q: LatLng) => { const d = toMetres(from, q); return offset(p, d.east, d.north); };
      setBase({ ...base, centre: p, polygon: base.polygon.map(shift) });
      setDots(dots.map((d) => ({ ...d, ...shift(d) })));
      setMode("");
      fit.current = true;
      return;
    }
    if (!base.centre && base.shape !== "draw") change({ centre: p });
  }
  function clickDot(d: Dot) {
    setEdited(true);
    if (mode === "add") setDots(dots.filter((x) => x.id !== d.id));
    else if (skipped(d)) setDots(dots.map((x) => (x.id === d.id ? { ...x, on: true, keep: true } : x)));
    else setDots(dots.map((x) => (x.id === d.id ? { ...x, on: !x.on } : x)));
  }
  function dragDot(d: Dot, p: LatLng) {
    setEdited(true);
    setDots(dots.map((x) => (x.id === d.id ? { ...x, ...p, keep: true } : x)));
  }
  // Leaflet keeps its listeners: they always call the newest version of these
  const on = useRef({ clickMap, clickDot, dragDot });
  useEffect(() => { on.current = { clickMap, clickDot, dragDot }; });

  useEffect(() => {
    if (!m) return;
    const click = (e: { latlng: LatLng }) => on.current.clickMap(r6(e.latlng));
    m.map.on("click", click);
    layer.current = m.L.layerGroup().addTo(m.map);
    if (fit.current && covered()) m.map.panBy([-covered() / 2, 0], { animate: false }); // the country, beside the form
    return () => { m.map.off("click", click); layer.current = null; };
  }, [m]);

  useEffect(() => {
    const g = layer.current;
    if (!m || !g) return;
    const { L } = m;
    g.clearLayers();
    if (base.shape === "draw" && base.polygon.length) {
      const line = base.polygon.map((p) => [p.lat, p.lng] as [number, number]), style = { className: "pgx-map-area", weight: 2, fillOpacity: 0.08, interactive: false };
      (base.polygon.length > 2 ? L.polygon(line, style) : L.polyline(line, style)).addTo(g);
      if (drawing) for (const p of base.polygon) L.marker([p.lat, p.lng], { icon: pin(L, { size: 12, fill: ACCENT }), interactive: false, keyboard: false }).addTo(g);
    }
    if (!drawing) {
      const size = Math.round(pinSize(dots.length) * 0.75);
      for (const d of dots) {
        const skip = avoid && !d.keep && land[keyOf(d)] === true, off = !d.on;
        const marker = L.marker([d.lat, d.lng], {
          draggable: true,
          title: skip ? "On water or in a park: not searched. Click to search it anyway." : off ? "Switched off. Click to switch it on." : "Click to switch off, drag to move",
          icon: pin(L, skip || off ? { size, fill: "rgb(255 255 255/.75)", border: off ? "2px dashed #94a3b8" : `2px solid ${ACCENT}` } : { size, fill: ACCENT }),
        });
        marker.on("click", () => on.current.clickDot(d));
        marker.on("dragend", () => on.current.dragDot(d, r6(marker.getLatLng())));
        marker.addTo(g);
      }
    }
    if (fit.current && !drawing) { fit.current = false; fitMap(); }
  }, [m, dots, avoid, land, base.polygon, base.shape, drawing, fitMap]);

  const gap = spacingOf(base);
  useEffect(() => (m ? markBusiness(m, business, drawing ? [] : dots, gap, Math.round(pinSize(dots.length) * 0.75)) : undefined), [m, business, drawing, dots, gap]);

  // ---------- form ----------
  function goTo(centre: LatLng) {
    // a drawn area stays where it was drawn: only the view moves
    if (base.shape !== "draw") { change({ centre }); return; }
    setBase({ ...base, centre });
    if (!base.polygon.length) m?.map.setView([centre.lat, centre.lng], 13);
  }
  function pickBusiness(p: PlaceDetails) {
    const b = toBusiness(p);
    setBusiness(b);
    setCity(p.city);
    setError("");
    setPlace(p.address);
    if (b.lat != null && b.lng != null) { setPlaceError(""); goTo({ lat: b.lat, lng: b.lng }); }
    else setPlaceError("This business hides its address. Click the map, or type an area, to set the centre.");
  }
  function addKeyword(k: string) {
    const clean = k.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!clean || keywords.length >= MAX_KEYWORDS || keywords.some((x) => x.toLowerCase() === clean.toLowerCase())) return false;
    setKeywords([...keywords, clean]);
    return true;
  }
  function lookUp() {
    if (!place.trim()) return;
    startFind(async () => {
      const r = await findCentre(place);
      setPlaceError(r.ok ? "" : r.error);
      if (r.ok) goTo({ lat: r.lat, lng: r.lng });
    });
  }
  function changeUnit(u: Unit) {
    change({ unit: u, step: SPACINGS[u].reduce((a, b) => (Math.abs(b - base.step) < Math.abs(a - base.step) ? b : a)) });
  }
  function go() {
    const centre = base.shape === "draw" && active.length ? middleOf(active) : base.centre;
    const problem = !business ? "Pick a business first." : !list.length ? "Add at least one keyword." : list.length > MAX_KEYWORDS ? `Use at most ${MAX_KEYWORDS} keywords.`
      : !centre || !active.length ? (base.shape === "draw" ? "Draw an area on the map first." : "Set the centre of the grid first.") : "";
    setError(problem);
    if (problem || !business || !centre) return;
    const bare = ({ lat, lng }: LatLng) => ({ lat, lng });
    const config: GridConfig = {
      business, ...centre, unit: base.unit, shape: base.shape, size: base.size, spacingM: spacingOf(base), polygon: base.shape === "draw" ? base.polygon : [],
      points: active.map(bare), skipped: dots.filter(skipped).map(bare), keywords: list,
    };
    startRun(async () => {
      const r = await launch(config, runMode === "scheduled" ? { rule, emailMe, now: firstNow } : null);
      if (r.ok) router.push(r.href);
      else setError(r.error);
    });
  }

  const draw = base.shape === "draw", spacing = spacingOf(base);
  const tooMany = active.length > MAX_POINTS, noCredit = creditsLeft != null && cost > creditsLeft && (runMode === "now" || firstNow);
  const hint = drawing ? (base.polygon.length < 3 ? "Click the map to add corners. Three or more make an area." : "Add more corners, or press Done to fill the area with points.")
    : mode === "add" ? "Click the map to add a point. Click a point to remove it. Press “Add points” again to stop."
    : mode === "move" ? "Click the place the grid should move to."
    : !base.centre && !draw ? "Pick a business, or click the map to set the centre."
    : "Click a point to switch it off or on. Drag a point to move it.";
  const landHint = !avoid ? "Every point is searched."
    : unknown.length && landState === "checking" ? "Checking for water and parks…"
    : unknown.length && landState === "failed" ? "The map data did not answer, so every point is kept."
    : hollow ? `${hollow} hollow ${hollow === 1 ? "point is" : "points are"} skipped and ${hollow === 1 ? "costs" : "cost"} nothing. Click ${hollow === 1 ? "it" : "one"} to search it anyway.`
    : dots.length && !unknown.length ? "No point is on water or in a large park." : "Skipped points are hollow and cost nothing.";

  return (
    // on a wide screen the form is a card on top of the map, with its own scroll and the Run button always in view
    <div ref={stage} className="relative flex flex-col gap-4 bg-canvas lg:min-h-0 lg:flex-1 lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[var(--pgx-card-border)]">
      <div ref={panel} className="flex flex-col rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] lg:absolute lg:inset-y-3 lg:left-3 lg:z-10 lg:w-[340px] lg:shadow-xl">
      <div className="pgx-thin-scroll space-y-4 p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
        <BusinessPicker business={business} onPick={pickBusiness} onClear={() => setBusiness(null)} />
        <Keywords keywords={keywords} typed={typed} setTyped={setTyped} add={addKeyword} remove={(k) => setKeywords(keywords.filter((x) => x !== k))} business={business} city={city} />

        <div>
          <label htmlFor="grid-centre" className="mb-1 block text-sm font-medium text-slate-700">Centre of the grid</label>
          <div className="flex gap-2">
            <Input id="grid-centre" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Filled from the business, or type an area" className="w-auto min-w-0 flex-1"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); lookUp(); } }} />
            <Button type="button" variant="secondary" className="px-2.5" onClick={lookUp} disabled={finding || !place.trim()} aria-label="Find this place" title="Find this place"><Icon name="search" size={16} /></Button>
          </div>
          <p className="mt-1 text-xs text-slate-500">{finding ? "Looking for the place…" : base.centre ? `${base.centre.lat.toFixed(5)}, ${base.centre.lng.toFixed(5)}` : "Pick a business above, or click the map."}</p>
          {placeError && <p role="alert" className="mt-1 text-xs text-red-700">{placeError}</p>}
        </div>

        <div className="flex flex-wrap gap-3">
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">Unit</p>
            <Segmented label="Distance unit" value={base.unit} onChange={changeUnit} options={[{ value: "km", label: "km" }, { value: "mi", label: "Miles" }]} />
          </div>
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">Grid shape</p>
            <Segmented label="Grid shape" value={base.shape} onChange={(shape: GridShape) => { change({ shape, polygon: [] }); setDrawing(shape === "draw"); }}
              options={[{ value: "square", label: "Square" }, { value: "round", label: "Round" }, { value: "draw", label: "Draw" }]} />
          </div>
        </div>

        {draw && (
          <div className="rounded-xl border border-line p-3">
            <p className="flex items-center justify-between text-sm font-medium text-slate-800">Draw the area <span className="text-xs font-normal text-slate-500">{base.polygon.length} corner{base.polygon.length === 1 ? "" : "s"}</span></p>
            <div className="mt-2 flex gap-2">
              {drawing ? (
                <>
                  <Button type="button" size="sm" variant="secondary" disabled={!base.polygon.length} onClick={() => setBase({ ...base, polygon: base.polygon.slice(0, -1) })}>Undo</Button>
                  <Button type="button" size="sm" variant="secondary" disabled={!base.polygon.length} onClick={() => setBase({ ...base, polygon: [] })}>Clear</Button>
                  <Button type="button" size="sm" disabled={base.polygon.length < 3} onClick={() => { setDrawing(false); change({}); }}>Done</Button>
                </>
              ) : (
                <Button type="button" size="sm" variant="secondary" onClick={() => { change({ polygon: [] }); setDrawing(true); }}>Draw again</Button>
              )}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-line p-3">
          <p className="text-sm font-medium text-slate-800">Edit the grid</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant={mode === "add" ? "primary" : "secondary"} aria-pressed={mode === "add"} disabled={drawing || (!base.centre && !dots.length)} onClick={() => setMode(mode === "add" ? "" : "add")}>Add points</Button>
            <Button type="button" size="sm" variant={mode === "move" ? "primary" : "secondary"} aria-pressed={mode === "move"} disabled={drawing || !base.centre || !dots.length} onClick={() => setMode(mode === "move" ? "" : "move")}>Move grid</Button>
            <Button type="button" size="sm" variant="secondary" disabled={drawing || draw || business?.lat == null} onClick={() => change({ centre: { lat: business!.lat!, lng: business!.lng! } })}>Recentre</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500" aria-live="polite">{hint}</p>
          {edited && (
            <p className="mt-2 flex items-center justify-between text-xs text-slate-600">
              <span>{active.length} points are on</span>
              <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => change({})}>Undo all edits</button>
            </p>
          )}
        </div>

        <Switch checked={avoid} onChange={setAvoid} label="Skip points on water and in large parks" hint={landHint} />

        <div className="space-y-3">
          {!draw && (
            <Switch checked={base.byRadius} label="Set by coverage radius" hint="Instead of the distance between points."
              onChange={(byRadius) => change(byRadius ? { byRadius, radius: Math.round(base.step * ((base.size - 1) / 2) * 100) / 100 } : { byRadius })} />
          )}
          <div className="grid grid-cols-2 gap-3">
            {!draw && (
              <Field label="Grid size">
                <Select value={base.size} onChange={(e) => change({ size: Number(e.target.value) })}>
                  {SIZES.map((n) => <option key={n} value={n}>{n} × {n} ({dotsIn(base.shape, n)})</option>)}
                </Select>
              </Field>
            )}
            {base.byRadius && !draw ? (
              <RadiusField key={`${base.unit}-${base.radius}`} radius={base.radius} unit={base.unit} onChange={(radius) => change({ radius })} />
            ) : (
              <Field label={`Spacing (${base.unit})`}>
                <Select value={base.step} disabled={drawing} onChange={(e) => change({ step: Number(e.target.value) })}>
                  {[...new Set([...SPACINGS[base.unit], base.step])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{Math.round(n * 1000) / 1000}</option>)}
                </Select>
              </Field>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {draw ? `The area is filled with points ${inUnit(spacing, base.unit)} apart.` : `Points ${inUnit(spacing, base.unit)} apart, out to ${inUnit(spacing * ((base.size - 1) / 2), base.unit)} from the centre.`}
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">When</p>
            <Segmented className="pgx-seg-fill" label="When to run" value={runMode} onChange={setRunMode} options={[{ value: "now", label: "Run once" }, { value: "scheduled", label: "On a schedule" }]} />
          </div>
          {runMode === "scheduled" && (
            <>
              <RuleFields rule={rule} onChange={setRule} zones={zones} />
              <Switch checked={firstNow} onChange={setFirstNow} label="Run the first scan now" />
              <EmailSwitch checked={emailMe} onChange={setEmailMe} mailbox={mailbox} />
            </>
          )}
        </div>

      </div>
        <div className="border-t border-line p-4 pt-3">
          {error && <p role="alert" className="mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="button" className="h-11 w-full" disabled={starting || tooMany || noCredit || drawing} onClick={go}>
            {starting ? "Starting…" : `${runMode === "now" ? "Run scan" : firstNow ? "Save and run" : "Save schedule"} · ${list.length > 1 ? `${list.length} keywords × ` : ""}${active.length} points`}
          </Button>
          <p className={cx("mt-2 flex items-baseline justify-between gap-3 text-xs", tooMany || noCredit ? "text-red-700" : "text-slate-500")}>
            <span>{tooMany ? `That is more than ${MAX_POINTS} points. Use a smaller grid or more spacing.`
              : noCredit ? `Needs ${cost} grid credits; ${creditsLeft} are left this month.`
              : `${cost} grid credit${cost === 1 ? "" : "s"}${runMode === "scheduled" ? " each run" : ""}: 1 per point and keyword`}</span>
            <Link href="/gmb/grid-scan" className="shrink-0 font-medium text-slate-600 hover:text-slate-900 hover:underline">Cancel</Link>
          </p>
        </div>
      </div>

      <div ref={frame} className={cx((drawing || mode) && "pgx-map-aim", "relative h-[48vh] min-h-[320px] overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-[#eef0f3] max-lg:order-first lg:absolute lg:inset-0 lg:h-auto lg:min-h-0 lg:rounded-none lg:border-0")}>
        {/* Leaflet adds its own classes to this box, so its className must never change */}
        <div ref={box} className="absolute inset-0 z-0" role="application" aria-label="Map of the grid" />
        <div className="absolute right-3 top-3 z-10 flex flex-col gap-2">
          <MapButton icon="target" label="Fit the grid" onClick={fitMap} />
          <MapButton icon="expand" label="Full screen" onClick={() => toggleFullscreen(wide() ? stage.current : frame.current)} />
        </div>
        {(drawing || mode) && <p className="pointer-events-none absolute left-1/2 top-3 z-10 w-max max-w-[60%] -translate-x-1/2 lg:left-[calc(50%+176px)] lg:max-w-[min(24rem,calc(100%-500px))] rounded-lg bg-[#0f172a] px-3 py-2 text-center text-xs text-white shadow">{hint}</p>}
      </div>
    </div>
  );
}

/** Applies the radius when the person leaves the box or presses Enter, so typing "12" does not draw a grid for "1". */
function RadiusField({ radius, unit, onChange }: { radius: number; unit: Unit; onChange: (r: number) => void }) {
  const [v, setV] = useState(String(radius));
  const apply = () => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0.1 || n > 60) setV(String(radius));
    else if (n !== radius) onChange(n);
  };
  return (
    <Field label={`Radius (${unit})`}>
      <Input type="number" min={0.1} max={60} step={0.1} value={v} onChange={(e) => setV(e.target.value)} onBlur={apply}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }} />
    </Field>
  );
}
