"use client";
// The Report branding tab: a person's own name, website, logo and colour on the reports they send, with a preview,
// then their offer, their report domain, where the branding applies, and the guides.
import { useRef, useState, useTransition, type CSSProperties } from "react";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Button, Card, Field, Input, cx } from "@/components/ui";
import type { ActionResult } from "@/components/forms";
import { ACCENTS, colourVars, isHex, type Look } from "@/lib/look/theme";
import { NAME_MAX, WEBSITE_MAX, cleanName, cleanWebsite, fitLogo, siteLabel, type Brand, type BrandLogo, type BrandUse, type Offer } from "@/lib/report-brand/rules";
import type { ReportDomain } from "@/lib/share-links/rules";
import { removeReportLogo, resetReportBrand, saveReportBrand } from "./brand-actions";
import { DomainCard } from "./brand-domain";
import { PlacesCard, SetupGuide } from "./brand-guides";
import { OfferCard } from "./brand-offer";
import { act, tick } from "./brand-parts";
import { UseCard } from "./brand-use";
import { useRouter } from "next/navigation";

const COLOURS = Object.entries(ACCENTS).filter(([k]) => k !== "pitchgix").map(([, a]) => a);
const outline = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

type Props = {
  saved: Brand; logo: BrandLogo | null; /** the workspace's theme, which reports wear without a colour of your own */ look: Look; /** the name used while yours is empty */ workspace: string;
  offer: Offer; use: BrandUse; domain: ReportDomain | null; /** what the domain's record points at; null while PitchGix runs locally */ target: string | null;
  boxes: { id: string; email: string; status: string }[]; /** has a tool with client links */ links: boolean; /** has Link Building */ campaigns: boolean;
};

export function ReportBranding({ saved, logo, look, workspace, offer, use, domain, target, boxes, links, campaigns }: Props) {
  const router = useRouter(), ask = useConfirm(), [guide, setGuide] = useState(false), [address, setAddress] = useState("");
  const [draft, setDraft] = useState(saved), [busy, start] = useTransition();
  // after a save (or one in another tab), start again from what is stored now
  const [from, setFrom] = useState(saved);
  if (JSON.stringify(from) !== JSON.stringify(saved)) { setFrom(saved); setDraft(saved); }
  const file = useRef<HTMLInputElement>(null);
  const website = cleanWebsite(draft.website), badColour = draft.accent !== "" && !isHex(draft.accent), ready = website !== null && !badColour;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (part: Partial<Brand>) => setDraft((d) => ({ ...d, ...part }));
  const run = (fn: () => Promise<ActionResult>) => start(async () => { await act(fn); });
  /** The file itself, or the address of one on the web. */
  const sendLogo = (body: File | { url: string }) => start(async () => {
    const file = body instanceof File, r = await fetch("/api/account/report-logo", { method: "POST", headers: { "content-type": file ? "application/octet-stream" : "application/json" }, body: file ? body : JSON.stringify(body) }).catch(() => null);
    const said = (await r?.json().catch(() => null)) as { message?: string } | null | undefined;
    // a session that ended answers with the sign-in page, which is no message of ours
    if (!r?.ok || !said?.message) { toast.error(said?.message ?? "The logo could not be saved. Load the page again, then try once more."); return; }
    toast.success(said.message); setAddress(""); router.refresh();
  });
  const reset = async () => {
    if (await ask({ title: "Reset your branding?", message: "Your agency name, website, logo, colour and offer are removed, and your reports show the workspace's name again. Your report domain, link passwords and email address stay.", confirmLabel: "Reset to default", tone: "danger" })) run(resetReportBrand);
  };
  const any = !!(logo || offer.service || Object.values(saved).some(Boolean)), own = isHex(draft.accent) ? { ...look, accent: draft.accent } : look;

  return (
    <div className="space-y-6">
      <Card title="Report branding" description="Your name, logo and colour on the reports you share with clients. Only your own reports change."
        actions={<>
          {any && !changed && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={reset}>Reset to default</Button>}
          {changed && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setDraft(saved)}>Undo changes</Button>}
          <Button type="button" size="sm" disabled={!changed || !ready || busy} onClick={() => run(() => saveReportBrand(draft))}>{busy ? "Saving…" : "Save branding"}</Button>
        </>}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="min-w-0 space-y-5">
            <Field label="Agency name" hint={draft.hide ? "Shown after \"Prepared by\". Empty: no name." : `Shown after "Prepared by". Empty: ${workspace}.`}>
              <Input value={draft.name} maxLength={NAME_MAX} placeholder={workspace} autoComplete="organization" onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field label="Website" hint={website === null ? <span className="text-red-700">Type a web address like agency.com.</span> : "Your logo and name link to it."}>
              <Input value={draft.website} maxLength={WEBSITE_MAX} placeholder="agency.com" inputMode="url" autoComplete="url" aria-invalid={website === null} onChange={(e) => set({ website: e.target.value })} />
            </Field>
            <div>
              <p className="mb-1 text-sm font-medium text-slate-700">Logo</p>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--pgx-card-border)] p-3">
                <span className="grid h-14 w-36 shrink-0 place-items-center rounded-lg border border-line bg-white p-2">
                  {logo
                    // eslint-disable-next-line @next/next/no-img-element -- a small picture we drew ourselves, inside the page
                    ? <img src={logo.src} alt="Your logo" {...fitLogo(logo, 124, 38)} />
                    : <span className="text-xs text-[#64748b]">No logo yet</span>}
                </span>
                <input ref={file} type="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" hidden aria-label="Logo file" onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (f.size > 2_000_000) return toast.error("The picture is over 2 MB. Pick a smaller one.");
                  sendLogo(f);
                }} />
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{logo ? "Change logo" : "Upload a logo"}</Button>
                {logo && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => run(removeReportLogo)}>Remove</Button>}
              </div>
              <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); sendLogo({ url: address }); }}>
                <Input aria-label="Web address of a logo" type="url" value={address} maxLength={1000} placeholder="Or paste its web address: https://agency.com/logo.png" onChange={(e) => setAddress(e.target.value)} className="min-w-0 flex-1" />
                <Button variant="secondary" disabled={busy || !address.trim()}>Use it</Button>
              </form>
              <p className="mt-1 text-xs text-slate-500">PNG or SVG with a transparent background works best, up to 2 MB. It sits on white, so pick one that shows there. Saved at once.</p>
            </div>
            <div role="group" aria-label="Report colour">
              <p className="mb-1 text-sm font-medium text-slate-700">Colour</p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" aria-pressed={!draft.accent} onClick={() => set({ accent: "" })}
                  className={cx("h-9 rounded-lg border px-3 text-xs font-medium", outline, draft.accent ? "border-[var(--pgx-card-border)] text-slate-700 hover:border-slate-400" : "border-brand-600 bg-[var(--pgx-selected)] text-slate-900")}>Usual colour</button>
                {COLOURS.map((c) => (
                  <button key={c.hex} type="button" title={c.label} aria-label={c.label} aria-pressed={draft.accent === c.hex} onClick={() => set({ accent: c.hex })}
                    className={cx("grid size-9 place-items-center rounded-lg border border-slate-900/15 text-white", outline, draft.accent === c.hex && "ring-2 ring-slate-900 ring-offset-2 ring-offset-surface")} style={{ background: c.hex }}>
                    {draft.accent === c.hex && <Icon name="check" size={15} strokeWidth={3} />}
                  </button>
                ))}
                <span className="flex items-center gap-2">
                  <input type="color" aria-label="Pick your own colour" value={isHex(draft.accent) ? draft.accent : "#155dfc"} onChange={(e) => set({ accent: e.target.value })} className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-surface p-1" />
                  <Input aria-label="Your own colour as a code" aria-invalid={badColour} placeholder="#1a73e8" maxLength={7} value={draft.accent} onChange={(e) => set({ accent: e.target.value.trim() })} className="w-24 font-mono" />
                </span>
              </div>
              <p className={cx("mt-1 text-xs", badColour ? "text-red-700" : "text-slate-500")}>{badColour ? "Type a colour like #1a73e8." : "Shades are made from it so that text stays easy to read."}</p>
            </div>
            <label className={cx(tick, "items-start py-3", draft.hide ? "border-brand-600 bg-[var(--pgx-selected)]" : "border-[var(--pgx-card-border)] hover:border-slate-400")}>
              <input type="checkbox" checked={draft.hide} onChange={(e) => set({ hide: e.target.checked })} className="mt-1 accent-[var(--color-brand-600)]" />
              <span><span className="block font-medium text-slate-900">Hide the PitchGix name</span><span className="mt-0.5 block text-xs leading-5 text-slate-600">Reports never fall back to the workspace name, and the client&apos;s browser tab shows no PitchGix icon.</span></span>
            </label>
          </div>
          <Preview name={cleanName(draft.name) || (draft.hide ? "" : workspace)} website={website ?? ""} logo={logo} own={!!(cleanName(draft.name) || website || logo)} look={own} />
        </div>
      </Card>
      <OfferCard saved={offer} look={own} />
      {links && <DomainCard domain={domain} target={target} guide={() => setGuide(true)} />}
      <UseCard use={use} boxes={boxes} links={links} campaigns={campaigns} agency={saved.name} />
      <PlacesCard links={links} campaigns={campaigns} guide={() => setGuide(true)} />
      {guide && <SetupGuide host={domain?.host ?? "report.youragency.com"} target={target} links={links} campaigns={campaigns} onClose={() => setGuide(false)} />}
    </div>
  );
}

/** A small copy of a report in light mode, whatever mode the app is in: it is what goes into the PDF. */
function Preview({ name, website, logo, own, look }: { name: string; website: string; logo: BrandLogo | null; own: boolean; look: Look }) {
  const site = siteLabel(website);
  const bars: [string, number][] = [["Profile", 88], ["Reviews", 72], ["Website", 61], ["Map rank", 45]];
  return (
    <div className="flex min-w-0 flex-col">
      <p className="mb-1 text-sm font-medium text-slate-700">Preview</p>
      <div role="img" aria-label={name ? `Preview of a report from ${name}` : "Preview of a report"} style={{ ...colourVars(look, false), colorScheme: "light" } as CSSProperties}
        className="flex flex-1 flex-col overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-white">
        <div className="p-5 text-white" style={{ background: "radial-gradient(120% 140% at 100% 0%, var(--pgx-cover-light), transparent 55%), linear-gradient(150deg, var(--pgx-cover-1), var(--pgx-cover-2) 55%, var(--pgx-cover-3))" }}>
          {own && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              {logo
                // eslint-disable-next-line @next/next/no-img-element -- a small picture we drew ourselves, inside the page
                ? <span className="inline-flex rounded-lg bg-white p-1.5"><img src={logo.src} alt="" {...fitLogo(logo, 130, 32)} /></span>
                : name && <span className="break-words text-base font-semibold">{name}</span>}
              {site && <span className="text-xs text-white/75">{site}</span>}
            </div>
          )}
          <p className="font-mono text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-[var(--pgx-cover-accent)]">Local SEO audit</p>
          <p className="mt-1 text-lg font-bold">Your client&apos;s business</p>
          {name && <p className="mt-0.5 break-words text-xs text-white/75">Prepared by {name}</p>}
        </div>
        <div className="flex flex-1 flex-col justify-between gap-4 p-5">
          <div>
            <p className="text-sm font-semibold text-slate-900"><span className="mr-2 font-mono text-brand-600">01</span>At a glance</p>
            <div className="mt-3 space-y-2.5">
              {bars.map(([label, n]) => (
                <div key={label} className="grid grid-cols-[4.5rem_1fr_1.5rem] items-center gap-2 text-xs text-slate-600">
                  <span>{label}</span><span className="h-1.5 rounded-full bg-[var(--pgx-track)]"><span className="block h-full rounded-full bg-[var(--pgx-chart)]" style={{ width: `${n}%` }} /></span><span className="text-right font-mono text-slate-900">{n}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900"><span className="mr-2 font-mono text-brand-600">02</span>Fix these first</p>
            {[["Answer 9 open reviews", "New customers read the answers too."], ["Add 6 new photos", "Profiles with recent photos get more calls."]].map(([what, why]) => (
              <div key={what} className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-[var(--pgx-card-border)] p-3 text-xs">
                <span className="min-w-0"><span className="block font-medium text-slate-900">{what}</span><span className="block text-slate-600">{why}</span></span>
                <span className="shrink-0 rounded-full bg-btn px-3 py-1 font-semibold text-btn-fg">Open</span>
              </div>
            ))}
          </div>
          {name && <p className="break-words border-t border-line pt-3 text-[0.6875rem] text-slate-500">Prepared by <span className={cx(site && "underline underline-offset-2")}>{name}</span>.</p>}
        </div>
      </div>
    </div>
  );
}
