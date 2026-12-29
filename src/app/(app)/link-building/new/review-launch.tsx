"use client";
// Step 3 of the campaign wizard: the whole campaign at a glance, what still needs fixing, and sending it for approval.
// Everything is read from the shared state, so a change in Step 1 or 2 shows here at once. The server checks it all again.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Badge, Button, Field, Input, LinkButton, Notice, cx } from "@/components/ui";
import { Err, Section } from "./business-setup";
import { Facts, ICONS, LinkTable, Popup, ShortFacts, TopUp, box, count } from "./campaign-strategy";
import { ANCHORS, KINDS, MODULES, MONTH_DAYS, anchorAdvice, blogLinks, campaignName, checkStrategy, cityOpen, liveLines, mixText, monthTotals, postingDays, splitAnchors, summarise, type Strategy, type Target, type Terms } from "@/lib/link-building/strategy-data";
import { launched, unsent } from "@/lib/link-building/status";
import { useWizard } from "./wizard";
import { DAYS, SOCIALS, checkBusiness, parseUrl, type BusinessSetup } from "@/lib/link-building/wizard-data";

/** Something to look at before it is submitted, and where to change it. */
type Point = { text: string; step?: number; field?: string; month?: string };

const LABELS: Record<string, string> = {
  mapEmbed: "Map embed code", website: "Website", phone: "Phone", whatsapp: "WhatsApp", rating: "Rating", reviewCount: "Review count", latitude: "Latitude", longitude: "Longitude",
  logoUrl: "Logo URL", videoUrl: "Video link", galleryUrls: "Gallery images", citationUrl: "Citation URL", schema: "Schema code", "iframe-0": "Direction map 1", "iframe-1": "Direction map 2",
};
function labelOf(field: string) {
  return LABELS[field] ?? SOCIALS.find((s) => s.key === field)?.label ?? (field.startsWith("hours-") ? DAYS[Number(field.slice(6))] : undefined);
}

/** `problems` must be fixed before it is submitted, `warnings` need not. `short`: credits missing, which are bought first. */
export function reviewCampaign(s: Strategy, b: BusinessSetup, terms: Terms): { problems: Point[]; warnings: Point[]; short: number } {
  const problems: Point[] = [], warnings: Point[] = [], sum = summarise(s, b, terms), open = cityOpen(terms, b.city);
  if (!campaignName(s, b)) problems.push({ text: "Enter a campaign name.", step: 2, field: "campaignName" });
  for (const [field, text] of Object.entries(checkBusiness(b))) problems.push({ text: labelOf(field) ? `${labelOf(field)}: ${text}` : text, step: 0, field });
  for (const i of checkStrategy(s, b, terms)) problems.push({ text: i.text, step: 1, field: i.field, month: i.month });

  const optional = Object.entries({ description: "description", email: "email", mapEmbed: "map embed code", schema: "schema code" }).filter(([k]) => !String(b[k as keyof BusinessSetup]).trim());
  if (optional.length) warnings.push({ text: `Business details left empty: ${optional.map(([, label]) => label).join(", ")}.`, step: 0, field: optional[0][0] });
  const advise = (t: Target, where: string, prefix: string, month?: string) => {
    const a = anchorAdvice(t);
    if (a.mix) warnings.push({ text: `${where}: ${a.mix}`, step: 1, field: `${prefix}-mix`, month });
    for (const text of [a.missing, a.repeated]) if (text) warnings.push({ text: `${where}: ${text}`, step: 1, field: `${prefix}-keywords`, month });
  };
  s.months.forEach((m, i) => {
    const name = `Month ${i + 1}`, hidden = m.lines.length - liveLines(m, open).length;
    if (hidden) warnings.push({ text: `${name}: ${count(hidden, "City Blog module")} not counted, because ${b.city || "the city"} is not in the posting network.`, step: 1, field: "modules", month: m.id });
    if (liveLines(m, open).some((l) => postingDays(l, m.drip).last > MONTH_DAYS)) warnings.push({ text: `${name}: some links post after the month ends.`, step: 1, field: "modules", month: m.id });
    if (blogLinks([m], "main", open)) advise(m.target, name, "month", m.id);
  });
  s.pages.forEach((p, i) => {
    const name = p.name || `Service page ${i + 1}`;
    if (blogLinks(s.months, p.id, open)) advise(p.target, name, p.id);
    else warnings.push({ text: `${name}: no module links to this page yet.`, step: 1, field: `${p.id}-url` });
  });
  return { problems, warnings, short: sum.missing };
}

const cityText = (b: BusinessSetup) => [b.city, b.region, b.country].filter(Boolean).join(", ");
const None = () => <span className="text-slate-500">Not entered</span>;
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0"><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{children || <None />}</dd></div>
);
function Edit({ step, label }: { step: number; label: string }) {
  const { goTo } = useWizard();
  return <Button type="button" size="sm" variant="secondary" onClick={() => goTo(step)}>{label}</Button>;
}

function Checks() {
  const { strategy, business, terms, goTo, status } = useWizard();
  const { problems, warnings, short } = reviewCampaign(strategy, business, terms);
  const list = (points: Point[]) => (
    <ul className="mt-2 space-y-2">
      {points.map((p, i) => (
        <li key={i} className="flex items-start justify-between gap-3">
          <span className="min-w-0 break-words">{p.text}</span>
          {p.step !== undefined && <Button type="button" size="sm" variant="secondary" aria-label={`Fix: ${p.text}`} onClick={() => goTo(p.step ?? 0, p.field, p.month)}>Fix</Button>}
        </li>
      ))}
    </ul>
  );
  const paying = launched(status), stops = problems.length + (short && paying ? 1 : 0);
  return (
    <Section icon="check" title="Checks" note={`Problems must be fixed before you ${unsent(status) ? "submit" : "save"}. Warnings are advice.`}>
      <div tabIndex={-1} data-field="checks" className="space-y-3 rounded-xl">
        {stops > 0 && (
          <Notice tone="red">
            <b className="font-semibold">{count(stops, "problem")} to fix</b>
            {list(problems)}
            {short > 0 && paying && <p className="mt-2">Not enough credits: {count(short, "more credit")} needed. See Credit Summary below.</p>}
          </Notice>
        )}
        {short > 0 && !paying && <Notice tone="amber"><p className="mb-3">{count(short, "more credit")} needed before you can submit this campaign.</p><BuyCredits /></Notice>}
        {warnings.length > 0 && <Notice tone="amber"><b className="font-semibold">{count(warnings.length, "warning")}</b>{list(warnings)}</Notice>}
        {!stops && !(short && !paying) && <Notice tone="green">{!unsent(status) ? "Nothing needs fixing." : warnings.length ? "The campaign can be submitted." : "Everything is filled in. The campaign is ready to submit."}</Notice>}
      </div>
    </Section>
  );
}

function Overview() {
  const { strategy: s, setStrategy, business: b, terms } = useWizard();
  const name = campaignName(s, b), days = summarise(s, b, terms).lastDay;
  return (
    <Section icon="store" title="Campaign Overview" action={<Edit step={0} label="Edit Business Setup" />}>
      <Field label="Campaign name" hint={name ? undefined : <Err>Enter a campaign name.</Err>} className="mb-5 max-w-xl">
        <Input value={s.name ?? name} maxLength={120} onChange={(e) => setStrategy((x) => ({ ...x, name: e.target.value }))} data-field="campaignName" aria-invalid={!name} />
      </Field>
      <dl className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <Row label="Business">{b.name}</Row>
        <Row label="Category">{[b.siteCategory, b.niche].filter(Boolean).join(", ")}</Row>
        <Row label="Website">{parseUrl(b.website) ? <a href={b.website} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{b.website}</a> : b.website}</Row>
        <Row label="Address">{[b.address, b.city, [b.region, b.postcode].filter(Boolean).join(" "), b.country].filter(Boolean).join(", ")}</Row>
        <Row label="Phone and email">{[b.phone, b.email].filter(Boolean).join(", ")}</Row>
        <Row label="Target location">{cityText(b)}</Row>
        <Row label="Campaign duration">{count(s.months.length, "month")}{days > 0 && <span className="block text-xs font-normal text-slate-600">Last link on day {days}</span>}</Row>
      </dl>
    </Section>
  );
}

function ModuleSummary() {
  const { strategy: s, business: b, terms, open } = useWizard();
  const sum = summarise(s, b, terms), requested = s.cityAnswer?.city === b.city && s.cityAnswer.requested;
  return (
    <Section icon="puzzle" title="Module Summary" action={<Edit step={1} label="Edit Campaign Strategy" />}>
      <ul className="grid gap-3 md:grid-cols-3">
        {KINDS.map((k) => {
          const ok = k !== "city" || open;
          return (
            <li key={k} className={cx(box, "p-4")}>
              <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon name={ICONS[k]} size={16} className="text-brand-600" />{MODULES[k].label}</span><Badge tone={ok ? "green" : "amber"}>{ok ? "Available" : requested ? "Requested" : "Not available"}</Badge></div>
              <p className="mt-2 text-lg font-semibold tabular-nums text-slate-900">{count(sum.byKind[k], "link")}</p>
              <p className="text-xs text-slate-600">{ok ? `Up to ${terms.modules[k].limit} a month` : `${b.city || "The city"} is not in the posting network`}</p>
            </li>
          );
        })}
      </ul>
      <ul className="mt-4 divide-y divide-line rounded-xl border border-[var(--pgx-card-border)]">
        {s.months.map((m, i) => (
          <li key={m.id} className="gap-4 p-4 text-sm sm:flex">
            <div className="shrink-0 sm:w-36"><p className="font-semibold text-slate-900">Month {i + 1}</p><p className="text-xs text-slate-600">{m.drip > 1 ? `${m.drip}-day drip window` : "No drip window"}</p></div>
            <ul className="min-w-0 flex-1 space-y-1.5 max-sm:mt-2">
              {m.lines.map((l) => {
                const d = postingDays(l, m.drip), off = l.kind === "city" && !open, at = s.pages.findIndex((p) => p.id === l.page);
                const page = l.kind === "citation" ? "main website" : at < 0 ? "main page" : s.pages[at].name || `Service page ${at + 1}`;
                return <li key={l.id} className={cx("break-words text-slate-800", off && "text-slate-500")}><span className="font-medium">{MODULES[l.kind].label} × {l.quantity}</span>{off ? ", locked and not counted" : `, ${d.first === d.last ? `day ${d.first}` : `day ${d.first} to ${d.last}`}, links to ${page}`}</li>;
              })}
              {!m.lines.length && <li className="text-slate-600">No modules</li>}
            </ul>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function BacklinkSettings() {
  const { strategy: s, business: b, open } = useWizard();
  // months with the same settings are shown once
  const groups = new Map<string, { months: number[]; target: Target; links: number }>();
  s.months.forEach((m, i) => {
    const key = JSON.stringify([m.target.url ?? b.website, m.target.keywords, m.target.mix]), links = blogLinks([m], "main", open), g = groups.get(key);
    if (g) { g.months.push(i + 1); g.links += links; } else groups.set(key, { months: [i + 1], target: m.target, links });
  });
  const targets = [
    ...[...groups.values()].map((g) => ({ id: `m${g.months[0]}`, name: `Main page, ${g.months.length > 1 ? "months" : "month"} ${g.months.join(", ")}`, target: g.target, links: g.links })),
    ...s.pages.map((p, i) => ({ id: p.id, name: p.name || `Service page ${i + 1}`, target: p.target, links: blogLinks(s.months, p.id, open) })),
  ];
  return (
    <Section icon="share" title="SEO Backlink Settings" note={`Percentages are ${ANCHORS.map((a) => a.label).join(" / ")}.`} action={<Edit step={1} label="Edit Campaign Strategy" />}>
      <ul className="space-y-4">
        {targets.map(({ id, name, target: t, links }) => {
          const split = links ? splitAnchors(t, links) : null;
          return (
            <li key={id} className={cx(box, "p-4")}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0"><p className="text-sm font-semibold text-slate-900">{name}</p><p className="break-all text-xs text-slate-600">{(t.url ?? b.website) || "No target URL"}</p></div>
                <p className="text-xs text-slate-600">{links ? count(links, "blog link") : "Not used yet"}, <span className="tabular-nums">{mixText(t.mix)}</span></p>
              </div>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {ANCHORS.map((a) => (
                  <div key={a.key} className="min-w-0 rounded-xl border border-line bg-surface p-3">
                    <dt className="flex justify-between gap-2 text-xs font-semibold text-slate-800"><span>{a.label}</span><span className="tabular-nums">{t.mix[a.key]}%{split && `, ${count(split[a.key], "link")}`}</span></dt>
                    <dd className="mt-1.5 break-words text-xs leading-relaxed text-slate-700">{t.keywords[a.key].join(", ") || <span className="text-slate-500">No keywords</span>}</dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function LinkSummary() {
  const { strategy: s, business: b, terms } = useWizard();
  const sum = summarise(s, b, terms);
  return (
    <Section icon="columns" title="Link Summary" note={`${count(sum.links, "link")} from ${count(sum.modules, "module")}.`}>
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold text-slate-900">Links per page</h3><LinkTable first="Page" rows={sum.pages.map((p) => ({ ...p, sub: p.url || "No URL yet" }))} sum={sum} /></div>
        <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold text-slate-900">Links per month</h3><LinkTable first="Month" rows={monthTotals(s, b, terms).map((m, i) => ({ ...m, name: `Month ${i + 1}`, sub: count(m.credits, "credit") }))} sum={sum} /></div>
      </div>
    </Section>
  );
}

function CreditSummary() {
  const { strategy: s, business: b, terms, status } = useWizard();
  const sum = summarise(s, b, terms);
  return (
    <Section icon="dollar" title="Credit Summary" note="The balance must cover the campaign when you submit it. Credits are used when an admin starts it." action={<TopUp />}>
      <dl className={cx(box, "max-w-xl space-y-2 p-4 text-sm text-slate-800")}>
        {KINDS.map((k) => <div key={k} className="flex justify-between gap-4"><dt>{MODULES[k].label}: {sum.byKind[k]} × {count(terms.modules[k].credits, "credit")}</dt><dd className="tabular-nums">{sum.byKind[k] * terms.modules[k].credits}</dd></div>)}
        {([["Credits required", sum.credits], ["Available balance", terms.balance]] as const).map(([label, n], i) => <div key={label} className={cx("flex justify-between gap-4 font-semibold", !i && "border-t border-line pt-2")}><dt>{label}</dt><dd className="tabular-nums">{n.toLocaleString("en")}</dd></div>)}
        <div className={cx("flex justify-between gap-4 font-semibold", sum.missing ? "text-red-700" : "text-emerald-700")}><dt>{sum.missing ? "Credits missing" : "Left after the start"}</dt><dd className="tabular-nums">{(sum.missing || terms.balance - sum.credits).toLocaleString("en")}</dd></div>
      </dl>
      {sum.missing > 0 && <div className="mt-4" role="status"><Notice tone="red"><b className="font-semibold">Not enough credits.</b> Get {count(sum.missing, "credit")} more or lower the quantities before you {unsent(status) ? "submit" : "save"} the campaign.{unsent(status) && <div className="mt-3"><BuyCredits /></div>}</Notice></div>}
    </Section>
  );
}

/** Saves the draft and opens the Credits page for this campaign. Once the credits are paid, that page leads back here. */
function BuyCredits() {
  const { buy } = useWizard(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function go() {
    setBusy(true);
    setError("");
    const problem = await buy();
    if (problem) setError(problem);
    setBusy(false);
  }
  return (
    <div>
      <Button type="button" disabled={busy} aria-busy={busy} onClick={go}><Icon name="dollar" size={15} />{busy ? "Saving your draft…" : "Buy Credits"}</Button>
      <div role="alert">{error && <p className="mt-2 text-sm text-red-700">{error}</p>}</div>
    </div>
  );
}

/** Shown in place of the submit popup while the balance does not cover the campaign. */
export function ShortPopup({ onClose }: { onClose: () => void }) {
  const { strategy: s, business: b, terms } = useWizard(), sum = summarise(s, b, terms);
  return (
    <Popup title="Not enough credits" onClose={onClose}>
      <p className="mb-4 mt-1.5 break-words text-sm text-slate-600">{campaignName(s, b)}</p>
      <ShortFacts needed={sum.credits} left={terms.balance} />
      <p className="mt-3 text-sm text-slate-600">Buy the missing credits on the Credits page, then come back to submit. Your draft is saved first.</p>
      <div className="mt-5 flex flex-wrap items-start justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <BuyCredits />
      </div>
    </Popup>
  );
}

export function ReviewStep() {
  return <><Checks /><Overview /><ModuleSummary /><BacklinkSettings /><LinkSummary /><CreditSummary /></>;
}

const facts = (s: Strategy, b: BusinessSetup, terms: Terms): [string, string][] => {
  const sum = summarise(s, b, terms);
  return [["Business", b.name], ["Target location", cityText(b)], ["Duration", count(s.months.length, "month")], ["Modules", KINDS.filter((k) => sum.byKind[k]).map((k) => `${MODULES[k].label} × ${sum.byKind[k]}`).join(", ")], ["Total links", String(sum.links)], ["Credits", String(sum.credits)]];
};

/** Asks once more, then saves the campaign and sends it to the admins. */
export function SubmitPopup({ onClose, onSubmit }: { onClose: () => void; /** gives the reason when it did not work */ onSubmit: () => Promise<string | null> }) {
  const { strategy: s, business: b, terms } = useWizard();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    setBusy(true);
    setError("");
    setError((await onSubmit()) ?? "");
    setBusy(false);
  }
  return (
    <Popup title="Submit this campaign for approval?" onClose={() => { if (!busy) onClose(); }}>
      <p className="mb-4 mt-1.5 break-words text-sm text-slate-600">{campaignName(s, b)}</p>
      <Facts items={facts(s, b, terms)} />
      <p className="mt-3 text-xs text-slate-600">An admin reviews it first. The credits are used, and the links get their dates, when the admin starts the campaign.</p>
      <div role="alert">{error && <div className="mt-4"><Notice tone="red"><b className="font-semibold">The campaign was not submitted.</b> {error}</Notice></div>}</div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={busy} aria-busy={busy} onClick={submit}>{busy ? <><span className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />Submitting…</> : error ? "Try Again" : "Submit Campaign"}</Button>
      </div>
    </Popup>
  );
}

const NEXT: [IconName, string][] = [["clock", "An admin reviews the campaign. You get a notification when it is approved or needs changes."], ["check", "After it is approved, the admin starts it and every link gets its date."]];
export function SubmitDone({ id, restart }: { id: string; restart: () => void }) {
  const { strategy: s, business: b, terms } = useWizard();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div className="mx-auto max-w-xl px-5 py-10">
      <span className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Icon name="check" size={24} strokeWidth={3} /></span>
      <h2 ref={title} tabIndex={-1} className="text-center text-lg font-semibold text-slate-900 outline-none">Campaign submitted</h2>
      <p className="mb-5 mt-1 break-words text-center text-sm text-slate-600">{campaignName(s, b)}</p>
      <Facts items={facts(s, b, terms)} />
      <ul className="mt-4 space-y-2 text-sm text-slate-700">{NEXT.map(([icon, text]) => <li key={text} className="flex gap-2.5"><Icon name={icon} size={16} className="mt-0.5 shrink-0 text-brand-600" />{text}</li>)}</ul>
      <div className="mt-6 flex flex-wrap justify-center gap-2.5"><Button type="button" variant="secondary" onClick={restart}>Create Another Campaign</Button><LinkButton href={`/link-building/${id}`}>View Campaign</LinkButton></div>
    </div>
  );
}
