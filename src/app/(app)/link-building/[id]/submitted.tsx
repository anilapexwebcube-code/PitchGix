// Everything a user entered for a campaign, for the admin who reviews it. Codes are shown as text and never run.
import type { ReactNode } from "react";
import { Card } from "@/components/ui";
import type { SavedMedia } from "@/lib/link-building/store";
import { ANCHORS, MODULES, splitAnchors, type ModuleLine, type Strategy, type Target } from "@/lib/link-building/strategy-data";
import { DAYS, SOCIALS, parseUrl, type BusinessSetup } from "@/lib/link-building/wizard-data";

const None = () => <span className="font-normal text-slate-500">Not entered</span>;
const Url = ({ url }: { url: string }) => (parseUrl(url) ? <a href={url} target="_blank" rel="noopener noreferrer" className="break-all text-brand-700 hover:underline">{url}</a> : <span className="break-all">{url}</span>);
const urls = (list: string[]) => list.length > 0 && <ul className="space-y-0.5">{list.map((u, i) => <li key={i}><Url url={u} /></li>)}</ul>;
/** Wide fields take the whole row. */
const Row = ({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) => (
  <div className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-0.5 whitespace-pre-line break-words text-sm font-medium text-slate-900">{children || <None />}</dd></div>
);
const Code = ({ label, text }: { label: string; text: string }) => (
  <Row label={label} wide>{text.trim() && <details className="mt-1 rounded-lg border border-line bg-surface-2"><summary className="cursor-pointer px-3 py-2 text-xs font-medium text-slate-700">Show the code ({text.trim().length.toLocaleString("en")} characters)</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all border-t border-line p-3 text-xs font-normal">{text}</pre></details>}</Row>
);
const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className="px-5 py-4"><h3 className="mb-3 text-sm font-semibold text-slate-900">{title}</h3><dl className="grid gap-x-5 gap-y-4 sm:grid-cols-2">{children}</dl></section>;

export function BusinessDetails({ id, business: b, media }: { id: string; business: BusinessSetup; media: SavedMedia[] }) {
  const pictures = (kind: SavedMedia["kind"]) => {
    const list = media.filter((m) => m.kind === kind);
    return list.length > 0 && <span className="mt-1 flex flex-wrap gap-2">{list.map((m) => (
      <a key={m.id} href={`/api/link-campaigns/${id}/media/${m.id}`} target="_blank" rel="noopener noreferrer" title={m.name}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a private image from the database */}
        <img src={`/api/link-campaigns/${id}/media/${m.id}`} alt={m.name} loading="lazy" className="size-16 rounded-lg border border-line object-cover" />
      </a>
    ))}</span>;
  };
  const gallery = b.galleryUrls.split(/\s+/).filter(Boolean), logo = pictures("logo"), photos = pictures("gallery"), social = SOCIALS.filter((s) => b.social[s.key]);
  return (
    <Card title="Submitted business details" description="Everything entered in Business Setup" padded={false}>
      <div className="divide-y divide-line">
        <Group title="Business">
          <Row label="Company name">{b.name}</Row><Row label="Slug">{b.slug}</Row>
          <Row label="Site category">{b.siteCategory}</Row><Row label="Niche">{b.niche}</Row>
          <Row label="GBP categories" wide>{b.gbpCategories.join(", ")}</Row><Row label="Description" wide>{b.description}</Row>
          <Row label="Products and services" wide>{b.products.join(", ")}</Row>
        </Group>
        <Group title="Contact and location">
          <Row label="Contact name">{b.contactName}</Row><Row label="Phone">{b.phone}</Row><Row label="Email">{b.email}</Row><Row label="WhatsApp">{b.whatsapp}</Row>
          <Row label="Website" wide>{b.website && <Url url={b.website} />}</Row>
          <Row label="Address" wide>{[b.address, b.city, [b.region, b.postcode].filter(Boolean).join(" "), b.country].filter(Boolean).join(", ")}</Row>
          <Row label="Coordinates">{b.latitude && b.longitude && `${b.latitude}, ${b.longitude}`}</Row><Row label="Price range">{b.priceRange}</Row>
          <Row label="Rating">{b.rating}</Row><Row label="Reviews">{b.reviewCount}</Row>
        </Group>
        <Group title="Opening hours">{DAYS.map((d, i) => <Row key={d} label={d}>{b.hours[i]?.open ? `${b.hours[i].from} to ${b.hours[i].to}` : <span className="font-normal text-slate-600">Closed</span>}</Row>)}</Group>
        <Group title="Logo, video and gallery">
          <Row label="Logo" wide>{(logo || b.logoUrl) && <>{logo}{b.logoUrl && <Url url={b.logoUrl} />}</>}</Row>
          <Row label="Video" wide>{b.videoUrl && <Url url={b.videoUrl} />}</Row>
          <Row label="Gallery" wide>{(photos || gallery.length > 0) && <>{photos}{urls(gallery)}</>}</Row>
        </Group>
        <Group title="Social media and citations">
          {social.length ? social.map((s) => <Row key={s.key} label={s.label}><Url url={b.social[s.key]} /></Row>) : <Row label="Social media" wide>{null}</Row>}
          <Row label="Citations link to" wide>{b.citationMode === "custom" ? b.citationUrl && <Url url={b.citationUrl} /> : "The website"}</Row>
        </Group>
        <Group title="Maps and schema">
          <Code label="Google Maps embed code" text={b.mapEmbed} />
          {b.directionMaps.map((m, i) => <div key={i} className="contents"><Row label={`Direction map ${i + 1}, place`} wide>{m.poi}</Row><Code label={`Direction map ${i + 1}, code`} text={m.iframe} /></div>)}
          <Code label="Schema code (JSON-LD)" text={b.schema} />
          <Row label="Driving direction" wide>{b.drivingDirection}</Row>
        </Group>
      </div>
    </Card>
  );
}

/** One module as it was set up. `counted` is false for City Blog in a city that is not in the network. */
export function ModuleText({ line: l, pages, counted }: { line: ModuleLine; pages: Strategy["pages"]; counted: boolean }) {
  const at = pages.findIndex((p) => p.id === l.page), page = l.kind === "citation" ? "main website" : at < 0 ? "main page" : pages[at].name || `service page ${at + 1}`;
  return <>{MODULES[l.kind].label} × {l.quantity}, {l.delay ? `posting delay of ${l.delay} day${l.delay === 1 ? "" : "s"}` : "no posting delay"}, links to {page}{!counted && " (not counted: the city is not in the network)"}</>;
}
export function Keywords({ target: t, links }: { target: Target; links: number }) {
  const split = links ? splitAnchors(t, links) : null;
  return (
    <dl className="mt-3 grid gap-3 sm:grid-cols-2">
      {ANCHORS.map((a) => (
        <div key={a.key} className="min-w-0 rounded-xl border border-line p-3 text-xs">
          <dt className="flex justify-between gap-2 font-semibold text-slate-800"><span>{a.label}</span><span className="tabular-nums">{t.mix[a.key]}%{split && `, ${split[a.key]} link${split[a.key] === 1 ? "" : "s"}`}</span></dt>
          <dd className="mt-1 break-words text-slate-700">{t.keywords[a.key].join(", ") || <span className="text-slate-500">No keywords</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
