"use client";
// Step 1 of the campaign wizard: everything about the business, as the sections of one panel.
import { useEffect, useId, useRef, useState, type ChangeEvent, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Button, Field, Input, Select, Textarea, buttonClass, cx } from "@/components/ui";
import { usePlaceSuggest } from "@/components/gmb/place-suggest";
import { ReviewLinkInputError } from "@/lib/gmb/review-link";
import { findBusiness, isBusinessName, loadListing, type Place } from "./lookup";
import { useWizard, type Media, type MediaSet } from "./wizard";
import { DAYS, NICHES, SITE_CATEGORIES, SOCIALS, buildSchema, galleryLinks, isMapEmbed, parseUrl, slugify, type BusinessSetup, type DirectionMap, type Hours } from "@/lib/link-building/wizard-data";

type TextKey = { [K in keyof BusinessSetup]: BusinessSetup[K] extends string ? K : never }[keyof BusinessSetup];
export const bad = "!border-red-600";
export const Err = ({ children }: { children?: string }) => children ? <span className="text-red-700">{children}</span> : null;
const Label = ({ children, required, note }: { children: ReactNode; required?: boolean; note?: string }) => <>{children}{required && <span className="text-red-600" aria-hidden> *</span>}{note && <span className="font-normal text-slate-500"> ({note})</span>}</>;

export function Section({ icon, title, note, action, children }: { icon?: IconName; title: string; note?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-line px-5 py-6 not-first:border-t">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">{icon && <Icon name={icon} size={17} className="text-brand-600" />}{title}</h2>
          {note && <p className="mt-0.5 text-[13px] text-slate-500">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
const grid = "grid gap-x-5 gap-y-5 md:grid-cols-2";

/** A text field of the business, with its error in place of the hint. */
function Text({ k, label, note, hint, required, className, ...p }: { k: TextKey; label: string; note?: string; hint?: ReactNode; required?: boolean } & Omit<ComponentProps<"input">, "value">) {
  const { business, update, errors } = useWizard();
  return (
    <Field label={<Label required={required} note={note}>{label}</Label>} hint={errors[k] ? <Err>{errors[k]}</Err> : hint} className={className}>
      <Input onChange={(e) => update({ [k]: e.target.value })} autoComplete="off" {...p} value={business[k]} data-field={k} aria-required={required} aria-invalid={!!errors[k]} className={errors[k] && bad} />
    </Field>
  );
}

function Area({ field, label, value, onChange, hint, mono, ...p }: { field: string; label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; mono?: boolean } & Omit<ComponentProps<"textarea">, "value" | "onChange">) {
  const { errors } = useWizard();
  return (
    <Field label={label} hint={errors[field] ? <Err>{errors[field]}</Err> : hint}>
      <Textarea rows={4} {...p} value={value} onChange={(e) => onChange(e.target.value)} data-field={field} aria-invalid={!!errors[field]} spellCheck={!mono} className={cx(mono && "font-mono text-xs leading-relaxed", errors[field] && bad)} />
    </Field>
  );
}

/** Type and press Enter (or a comma) to add; the cross removes. */
export function Tags({ label, hint, items, onChange, placeholder }: { label: string; hint?: string; items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const id = useId();
  const [text, setText] = useState("");
  const add = () => {
    const seen = new Set(items.map((x) => x.toLowerCase()));
    const more = text.split(",").map((x) => x.trim()).filter((x) => x && !seen.has(x.toLowerCase()) && !!seen.add(x.toLowerCase()));
    if (more.length) onChange([...items, ...more]);
    setText("");
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); }
    else if (e.key === "Backspace" && !text && items.length) onChange(items.slice(0, -1));
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
      <div className="flex gap-2">
        <Input id={id} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onBlur={add} placeholder={placeholder} />
        <Button variant="secondary" type="button" onClick={add}>Add</Button>
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {items.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-2">
          {items.map((x) => (
            <li key={x} className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1 text-xs font-medium text-brand-700">
              <span className="truncate">{x}</span>
              <button type="button" onClick={() => onChange(items.filter((i) => i !== x))} aria-label={`Remove ${x}`} className="grid size-5 shrink-0 place-items-center rounded-full hover:bg-brand-100"><Icon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A button that opens short instructions below it. */
function HelpButton({ open, toggle, children }: { open: boolean; toggle: () => void; children: ReactNode }) {
  return <Button type="button" size="sm" variant="secondary" aria-expanded={open} onClick={toggle}><Icon name="alert" size={14} className="rotate-180" />{children}</Button>;
}
const Steps = ({ items }: { items: string[] }) => <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">{items.map((x) => <li key={x}>{x}</li>)}</ol>;

/** One box for both: a business name to search for, or a Google Maps link. Same lookup as the GMB Review Link generator. */
function BusinessFinder() {
  const { fill } = useWizard();
  const id = useId();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [problem, setProblem] = useState("");
  const [choices, setChoices] = useState<Place[]>([]);
  const pasted = useRef(false);
  /** Goes up with every change, so an answer that arrives late is dropped. */
  const turn = useRef(0);
  // the form can change while Google answers: fill() must compare with what it holds then
  const latestFill = useRef(fill);
  useEffect(() => { latestFill.current = fill; }, [fill]);
  // leaving the page drops the answer, so the box must not wait for it on the way back
  useEffect(() => () => { turn.current++; setBusy(false); }, []);

  async function run(work: (current: () => boolean) => Promise<void>) {
    const mine = ++turn.current, current = () => mine === turn.current;
    setBusy(true);
    setProblem("");
    setChoices([]);
    try { await work(current); }
    catch (e) { if (current()) setProblem(e instanceof ReviewLinkInputError ? e.message : "The lookup did not work. Try again, or fill the fields by hand."); }
    finally { if (current()) setBusy(false); }
  }
  async function load(place: Place, current: () => boolean) {
    const listing = await loadListing(place);
    if (!current()) return;
    setBusy(false);
    if (!(await latestFill.current(listing)) || !current()) return;
    setText(listing.fields.name);
    setPicked(listing.fields.name);
  }
  const pick = (place: Place) => run((current) => load(place, current));
  const find = (input: string) => run(async (current) => {
    const found = await findBusiness(input);
    if (!current()) return;
    if ("place" in found) await load(found.place, current);
    else setChoices(found.choices);
  });

  const suggest = usePlaceSuggest({
    term: text,
    enabled: !busy && !choices.length && text !== picked && isBusinessName(text),
    onPick: (place) => { setText(place.name); setPicked(place.name); void pick(place); },
  });
  const search = () => { suggest.close(); void find(text); };

  function change(value: string) {
    turn.current++;
    setText(value);
    setBusy(false);
    setProblem("");
    setChoices([]);
    if (pasted.current && value.trim() && !isBusinessName(value)) void find(value); // a pasted link needs no button
    pasted.current = false;
  }

  return (
    <div className="mb-5">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">Business name or Google Maps link</label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Icon name="search" size={16} className="pointer-events-none absolute bottom-2.5 left-3.5 text-brand-600" />
          <Input id={id} {...suggest.inputProps} value={text} autoComplete="off" placeholder="Type a name and city, or paste a Google Maps link" aria-invalid={!!problem} aria-describedby={`${id}-status`} style={{ paddingLeft: "2.5rem" }}
            onPaste={() => { pasted.current = true; }} onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              suggest.inputProps.onKeyDown(e);
              if (e.key === "Enter" && !e.defaultPrevented && !e.nativeEvent.isComposing && text.trim() && !busy) { e.preventDefault(); search(); }
            }} />
          {suggest.list}
        </div>
        <Button type="button" onClick={search} disabled={busy || !text.trim()}>{busy ? "Finding…" : "Find"}</Button>
      </div>
      <p id={`${id}-status`} role="status" className="mt-1.5 text-xs text-slate-600">
        {problem ? <Err>{problem}</Err> : busy ? "Reading the details from Google Maps…" : <>Not in the list? Paste its Google Maps link here. <button type="button" aria-expanded={help} onClick={() => setHelp(!help)} className="font-medium text-brand-700 hover:underline">Where to find the link</button></>}
      </p>
      {choices.length > 0 && (
        <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50 p-3">
          <p className="mb-2 text-sm font-semibold text-slate-800">{choices.length === 1 ? "Is this the business?" : "Choose the business"}</p>
          <ul aria-label="Businesses found" className="space-y-2">
            {choices.map((p) => (
              <li key={p.placeId}>
                <button type="button" onClick={() => void pick(p)} className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5 text-left hover:border-brand-500">
                  <Icon name="pin" size={16} className="shrink-0 text-brand-600" />
                  <span className="min-w-0"><span className="block text-sm font-medium text-slate-900">{p.name}</span><span className="block text-xs text-slate-500">{p.address}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {help && <div className="mt-3 rounded-xl border border-line bg-surface-2 p-4"><Steps items={["Open the business in Google Maps.", "Choose Share, then Copy link. The address in the browser's address bar works too.", "Paste it in the box above. The details fill in by themselves."]} /></div>}
    </div>
  );
}

const MB = 1024 * 1024;
const IMAGE = ["image/png", "image/jpeg", "image/webp"];
const KINDS = {
  logo: { label: "logo", accept: IMAGE, types: "PNG, JPG or WebP", max: 5, count: 1 },
  video: { label: "video", accept: ["video/mp4", "video/webm"], types: "MP4 or WebM", max: 100, count: 1 },
  gallery: { label: "gallery images", accept: IMAGE, types: "PNG, JPG or WebP", max: 5, count: 10 },
};
const SLOTS = 6;

/** Adds chosen files to the shared state; says so when some do not fit. */
function useUpload(kind: keyof MediaSet, linked = 0) {
  const { media, setMedia } = useWizard();
  const [problem, setProblem] = useState("");
  const k = KINDS[kind], items = media[kind], many = k.count > 1, taken = items.length + linked;
  const add = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = ""; // the same file can be chosen again after it is removed
    const good = files.filter((f) => k.accept.includes(f.type) && f.size <= k.max * MB);
    const room = many ? Math.max(0, k.count - taken) : 1;
    setProblem(good.length < files.length ? `Some files were skipped. Use ${k.types} files of up to ${k.max} MB.` : good.length > room ? `Only the first ${room} were added. The limit is ${k.count}.` : "");
    const fresh = good.slice(0, room).map((f): Media => ({ id: crypto.randomUUID(), url: URL.createObjectURL(f), name: f.name, size: f.size, file: f }));
    if (fresh.length) setMedia(kind, many ? [...items, ...fresh] : fresh);
  };
  const full = many && taken >= k.count;
  return {
    k, items, full, problem, remove: (id: string) => setMedia(kind, items.filter((x) => x.id !== id)),
    input: <input type="file" accept={k.accept.join()} multiple={many} disabled={full} onChange={add} aria-label={`Choose ${k.label}`} className="sr-only" />,
  };
}

function Picture({ src, name, fit, onRemove }: { src: string; name: string; fit: "cover" | "contain"; onRemove?: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="group/pic relative size-full overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-surface-2">
      {failed ? <p className="grid size-full place-items-center break-all p-2 text-center text-xs text-slate-600">Could not load this image</p>
        // a file on this computer or a link still being typed: next/image cannot optimise either
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={src} alt={name} title={name} onError={() => setFailed(true)} className={cx("size-full", fit === "cover" ? "object-cover" : "object-contain p-1.5")} />}
      {onRemove && <RemoveButton name={name} onClick={onRemove} />}
    </div>
  );
}
const RemoveButton = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label={`Remove ${name}`} className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-surface text-slate-700 shadow hover:text-red-700"><Icon name="x" size={14} /></button>
);

function VideoFile({ m, onRemove }: { m: Media; onRemove: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative h-24 w-44 overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-surface-2">
      {failed ? <p className="flex size-full flex-col justify-center p-3 pr-9 text-xs text-slate-600"><span className="truncate font-semibold text-slate-800" title={m.name}>{m.name}</span>{(m.size / MB).toFixed(1)} MB, attached. Preview not available here.</p>
        : <video src={m.url} controls onError={() => setFailed(true)} className="size-full bg-slate-900" />}
      <RemoveButton name={m.name} onClick={onRemove} />
    </div>
  );
}

function MediaAssets() {
  const { business: b, update, errors } = useWizard();
  const allLinks = galleryLinks(b.galleryUrls).filter((x) => parseUrl(x));
  const logo = useUpload("logo"), video = useUpload("video"), gallery = useUpload("gallery", allLinks.length);
  const links = allLinks.slice(0, KINDS.gallery.count - gallery.items.length), over = allLinks.length - links.length;
  const shown = gallery.items.length + links.length;
  const tile = "rounded-xl border border-dashed border-slate-300 bg-surface-2 text-slate-600 transition-colors hover:border-brand-500 hover:text-brand-700 has-[:focus-visible]:border-brand-500 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-brand-100 flex h-24 cursor-pointer flex-col items-center justify-center gap-1 text-center text-xs font-medium";
  const logoLink = parseUrl(b.logoUrl)?.href;
  return (
    <Section icon="expand" title="Media Assets" note="Paste links or add files. Files stay on this computer for now.">
      <div className={grid}>
        <div>
          <Text k="logoUrl" label="Logo URL" type="url" placeholder="https://yoursite.com/logo.png" />
          <div className="mt-3 flex gap-3">
            {logo.items.map((m) => <div key={m.id} className="size-24"><Picture src={m.url} name={m.name} fit="contain" onRemove={() => logo.remove(m.id)} /></div>)}
            {!logo.items.length && logoLink && <div className="size-24"><Picture key={logoLink} src={logoLink} name="Logo from the link" fit="contain" /></div>}
            <label className={cx(tile, "w-24")}>{logo.input}<Icon name="plus" size={18} />{logo.items.length ? "Replace" : "Add logo"}</label>
          </div>
          {logo.problem && <p role="alert" className="mt-1.5 text-xs"><Err>{logo.problem}</Err></p>}
        </div>
        <div>
          <Text k="videoUrl" label="Video link" type="url" placeholder="https://youtube.com/watch?v=" />
          <div className="mt-3 flex flex-wrap gap-3">
            {video.items.map((m) => <VideoFile key={m.id} m={m} onRemove={() => video.remove(m.id)} />)}
            <label className={cx(tile, "w-24")}>{video.input}<Icon name="plus" size={18} />{video.items.length ? "Replace" : "Add video"}</label>
          </div>
          {video.problem && <p role="alert" className="mt-1.5 text-xs"><Err>{video.problem}</Err></p>}
        </div>
      </div>
      <div className="mt-6">
        <Area field="galleryUrls" label="Gallery image URLs" rows={3} value={b.galleryUrls} onChange={(galleryUrls) => update({ galleryUrls })} placeholder={"https://yoursite.com/photo-1.jpg\nhttps://yoursite.com/photo-2.jpg"} hint="One per line, or separated by commas." />
        <div className="mb-3 mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">{shown ? `${shown} of 10 photos` : "No photos yet"}. {gallery.k.types}, up to {gallery.k.max} MB each.</p>
          <label className={cx(buttonClass("secondary", "sm"), "cursor-pointer has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-brand-100", gallery.full && "pointer-events-none opacity-50")}>{gallery.input}<Icon name="plus" size={14} />Upload photos</label>
        </div>
        {gallery.problem && <p role="alert" className="mb-3 text-xs"><Err>{gallery.problem}</Err></p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {gallery.items.map((m) => <li key={m.id} className="aspect-square"><Picture src={m.url} name={m.name} fit="cover" onRemove={() => gallery.remove(m.id)} /></li>)}
          {links.map((x) => <li key={x} className="aspect-square"><Picture src={x} name={x} fit="cover" onRemove={() => update({ galleryUrls: galleryLinks(b.galleryUrls).filter((y) => y !== x).join("\n") })} /></li>)}
          {Array.from({ length: Math.max(0, SLOTS - shown) }, (_, i) => <li key={`slot-${i}`} aria-hidden className="rounded-xl border border-dashed border-slate-300 bg-surface-2 text-slate-600 grid aspect-square place-items-center text-xs">Photo {shown + i + 1}</li>)}
        </ul>
        {over > 0 && <p role="status" className="mt-2 text-xs"><Err>{`${over} ${over === 1 ? "link is" : "links are"} over the limit of ${KINDS.gallery.count} photos and will not be used.`}</Err></p>}
        {errors.galleryUrls && links.length > 0 && <p className="mt-2 text-xs text-slate-600">Links that are not complete are not shown.</p>}
      </div>
    </Section>
  );
}

function OpeningHours() {
  const { business: { hours }, update, errors } = useWizard();
  const set = (i: number, to: Partial<Hours>) => update({ hours: hours.map((h, n) => (n === i ? { ...h, ...to } : h)) });
  return (
    <Section icon="clock" title="Opening Hours" action={<Button type="button" size="sm" variant="secondary" onClick={() => update({ hours: DAYS.map(() => ({ ...hours[0] })) })}>Copy Monday to all days</Button>}>
      <ul className="space-y-3">
        {DAYS.map((d, i) => {
          const h = hours[i], error = errors[`hours-${i}`];
          return (
            <li key={d}>
              <div className="grid grid-cols-2 items-center gap-x-3 gap-y-2 sm:grid-cols-[9rem_1fr_1fr] sm:gap-x-5">
                <label className="flex items-center gap-2.5 text-sm font-semibold text-slate-800 max-sm:col-span-2"><input type="checkbox" checked={h.open} onChange={(e) => set(i, { open: e.target.checked })} />{d}</label>
                {h.open ? (
                  <>
                    <Input type="time" value={h.from} onChange={(e) => set(i, { from: e.target.value })} data-field={`hours-${i}`} aria-label={`${d} opens at`} className={error && bad} />
                    <Input type="time" value={h.to} onChange={(e) => set(i, { to: e.target.value })} aria-label={`${d} closes at`} className={error && bad} />
                  </>
                ) : <p className="col-span-2 flex h-9 items-center rounded-[10px] bg-surface-2 px-3 text-sm text-slate-600">Closed</p>}
              </div>
              {error && <p className="mt-1 text-xs"><Err>{error}</Err></p>}
            </li>
          );
        })}
      </ul>
      <FillAgain />
    </Section>
  );
}

function FillAgain() {
  const { fillAgain } = useWizard();
  return (
    <div className="mt-6 flex rounded-xl border border-brand-200 bg-brand-50 flex-wrap items-center gap-3 p-4">
      <Icon name="sparkle" className="text-brand-600" />
      <p className="min-w-0 flex-1 basis-60 text-sm text-slate-800">{fillAgain ? "Changed too much? Load the picked business again. Your files stay." : "Pick a business at the top and most of this form fills itself."}</p>
      <Button type="button" variant="secondary" size="sm" disabled={!fillAgain} onClick={() => fillAgain?.()}>Fill Again</Button>
    </div>
  );
}

/** Says whether pasted map code looks right. The map itself is not loaded: the app's security rules do not allow Google's frames. */
const mapHint = (code: string, otherwise: string) => isMapEmbed(code)
  ? <span className="inline-flex items-center gap-1 text-emerald-700"><Icon name="check" size={13} />Google Maps embed code recognised</span> : otherwise;
const IFRAME = '<iframe src="https://www.google.com/maps/embed?pb=…"></iframe>';

function MapEmbed() {
  const { business: b, update } = useWizard();
  const [help, setHelp] = useState(false);
  return (
    <Section icon="pin" title="Business Map" action={<HelpButton open={help} toggle={() => setHelp(!help)}>How to get the code</HelpButton>}>
      <div className="rounded-xl border border-line bg-surface-2 p-4">
        {help && <div className="mb-4"><Steps items={["Open the business in Google Maps.", "Choose Share, then Embed a map.", "Choose Copy HTML and paste it below."]} /></div>}
        <Area field="mapEmbed" label="Google Maps Embed Code" mono rows={3} value={b.mapEmbed} onChange={(mapEmbed) => update({ mapEmbed })} placeholder={IFRAME} hint={mapHint(b.mapEmbed, "Filled in when you pick a business. You can paste your own.")} />
      </div>
    </Section>
  );
}

export function BusinessSetupStep() {
  const { business: b, update, errors, clear, blank } = useWizard();
  const setMap = (i: 0 | 1, to: Partial<DirectionMap>) => {
    const maps: BusinessSetup["directionMaps"] = [...b.directionMaps];
    maps[i] = { ...maps[i], ...to };
    update({ directionMaps: maps });
  };
  return (
    <>
      <Section title="Find the business" note="Pick a business and its details from Google Maps fill the form. You can change every field."
        action={<Button type="button" variant="secondary" onClick={clear} disabled={blank}><Icon name="x" size={15} />Clear All</Button>}>
        <BusinessFinder />
        <div className={grid}>
          {/* the slug follows the name until it is changed by hand */}
          <Text k="name" label="Company name" required maxLength={150} placeholder="Business name" onChange={(e) => update({ name: e.target.value, ...(b.slug === slugify(b.name) ? { slug: slugify(e.target.value) } : {}) })} />
          <Text k="slug" label="Slug" required maxLength={150} placeholder="business-name" />
          <div className="md:col-span-2"><Area field="description" label="Description" rows={3} value={b.description} onChange={(description) => update({ description })} maxLength={750} placeholder="What the business does and who it serves" hint={`${b.description.length} of 750 characters`} /></div>
          <Field label={<Label required>Site Category</Label>} hint={errors.siteCategory ? <Err>{errors.siteCategory}</Err> : "Also sets the niche suggestions."}>
            <Select value={b.siteCategory} onChange={(e) => update({ siteCategory: e.target.value })} data-field="siteCategory" aria-required aria-invalid={!!errors.siteCategory} className={errors.siteCategory && bad}>
              <option value="">Choose a category</option>
              {SITE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <div>
            <Text k="niche" label="Niche" list="pgx-niches" placeholder="Choose or type a niche" />
            <datalist id="pgx-niches">{(NICHES[b.siteCategory] ?? []).map((n) => <option key={n} value={n} />)}</datalist>
          </div>
          <div className="md:col-span-2"><Tags label="GBP Categories" hint="The categories of the Google Business Profile. Press Enter after each one." items={b.gbpCategories} onChange={(gbpCategories) => update({ gbpCategories })} placeholder="For example, Dentist" /></div>
        </div>
      </Section>

      <MapEmbed />

      <Section icon="contacts" title="Contact Details">
        <div className={grid}>
          <Text k="address" label="Street address" required placeholder="210 Cedar Street" />
          <Text k="city" label="City" required placeholder="Austin" />
          <Text k="region" label="State or region" placeholder="Texas" />
          <Text k="postcode" label="Postal code" placeholder="78701" />
          <Text k="country" label="Country" required placeholder="United States" />
          <Text k="website" label="Website" type="url" placeholder="https://yoursite.com" required={b.citationMode === "website"} />
          <Text k="phone" label="Phone" type="tel" required />
          <Text k="email" label="Email" type="email" />
          <Text k="whatsapp" label="WhatsApp" note="optional" type="tel" />
          <Text k="contactName" label="Contact person" note="optional" />
          <Text k="priceRange" label="Price range" note="optional" placeholder="$$" />
          <Text k="rating" label="Rating" note="0 to 5" inputMode="decimal" />
          <Text k="reviewCount" label="Review count" inputMode="numeric" />
          <div className="grid grid-cols-2 gap-x-3">
            <Text k="latitude" label="Latitude" placeholder="30.2672" />
            <Text k="longitude" label="Longitude" placeholder="-97.7431" />
          </div>
        </div>
      </Section>

      <OpeningHours />
      <MediaAssets />

      <Section icon="tag" title="Products/Services Offered">
        <Tags label="Products or services" hint="Press Enter after each one." items={b.products} onChange={(products) => update({ products })} placeholder="For example, Teeth whitening" />
      </Section>

      <Section icon="share" title="Social Media Links" note="Leave out the ones the business does not use.">
        <div className={grid}>
          {SOCIALS.map((s) => (
            <Field key={s.key} label={s.label} hint={<Err>{errors[s.key]}</Err>}>
              <Input type="url" value={b.social[s.key]} onChange={(e) => update({ social: { ...b.social, [s.key]: e.target.value } })} placeholder={s.placeholder} data-field={s.key} aria-invalid={!!errors[s.key]} className={errors[s.key] && bad} />
            </Field>
          ))}
        </div>
      </Section>

      <Section icon="external" title="Citation URL" note="The link that citations and directory listings point to.">
        <fieldset className={grid}>
          <legend className="sr-only">Citation URL</legend>
          {([["website", "Use the website", b.website || "No website entered yet"], ["custom", "Use a custom URL", "For example, a location page"]] as const).map(([mode, title, sub]) => (
            <label key={mode} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-300 p-4 transition-colors hover:border-slate-400 has-[:checked]:border-brand-500 has-[:checked]:bg-selected text-sm text-slate-800">
              <input type="radio" name="citationMode" checked={b.citationMode === mode} onChange={() => update({ citationMode: mode })} className="mt-0.5" />
              <span className="min-w-0"><span className="font-semibold">{title}</span><span className="block break-words text-xs text-slate-600">{sub}</span></span>
            </label>
          ))}
          {b.citationMode === "custom" && <Text k="citationUrl" label="Citation URL" type="url" placeholder="https://" required className="md:col-span-2" />}
        </fieldset>
      </Section>

      <Section icon="target" title="Direction Maps" note="Two routes to the business, each from a point of interest (POI) nearby.">
        <div className="space-y-4">
          {([0, 1] as const).map((i) => (
            <fieldset key={i} className="grid min-w-0 gap-x-5 gap-y-4 rounded-xl border border-[var(--pgx-card-border)] bg-surface-2 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <legend className="sr-only">Direction map {i + 1}</legend>
              <Field label={`Map ${i + 1}: POI name`} hint={<Err>{errors[`poi-${i}`]}</Err>}>
                <Input value={b.directionMaps[i].poi} onChange={(e) => setMap(i, { poi: e.target.value })} placeholder={i ? "City Hall" : "Central Library"} data-field={`poi-${i}`} aria-invalid={!!errors[`poi-${i}`]} className={errors[`poi-${i}`] && bad} />
              </Field>
              <Area field={`iframe-${i}`} label={`Map ${i + 1}: iframe code`} mono rows={3} value={b.directionMaps[i].iframe} onChange={(iframe) => setMap(i, { iframe })} placeholder={IFRAME} hint={mapHint(b.directionMaps[i].iframe, "")} />
            </fieldset>
          ))}
        </div>
      </Section>

      <Section icon="templates" title="Schema Code (JSON-LD)" action={<Button type="button" size="sm" variant="secondary" disabled={blank} onClick={() => update({ schema: buildSchema(b) })}>Generate from the form</Button>}>
        <Area field="schema" label="Schema code" mono rows={8} value={b.schema} onChange={(schema) => update({ schema })} placeholder={'{ "@context": "https://schema.org", "@type": "LocalBusiness" }'} hint="Generating replaces the code in this box." />
      </Section>

      <Section icon="send" title="Driving Direction">
        <Area field="drivingDirection" label="How to get there" rows={4} value={b.drivingDirection} onChange={(drivingDirection) => update({ drivingDirection })} placeholder="From Central Library, head east on Cedar Street for two blocks." />
      </Section>
    </>
  );
}
