"use client";
// Your offer: what a person sells, at the end of the reports they pick.
import { useState, useTransition, type CSSProperties } from "react";
import { OfferBlock } from "@/components/offer-block";
import { Button, Card, Field, Input, Textarea, cx } from "@/components/ui";
import { colourVars, type Look } from "@/lib/look/theme";
import { OFFER_MAX, OFFER_REPORTS, cleanBooking, cleanName, offerButton, type Offer } from "@/lib/report-brand/rules";
import { saveReportOffer } from "./brand-actions";
import { act, tick } from "./brand-parts";

const EXAMPLE = ["Profile updates and weekly posts", "Review replies within 24 hours", "Monthly map rank report"];

export function OfferCard({ saved, look }: { saved: Offer; /** with the person's own colour */ look: Look }) {
  const start = { ...saved, includes: saved.includes.join("\n"), url: saved.url.replace(/^mailto:/, "") };
  const [draft, setDraft] = useState(start), [from, setFrom] = useState(saved), [busy, go] = useTransition();
  if (JSON.stringify(from) !== JSON.stringify(saved)) { setFrom(saved); setDraft(start); }
  const set = (part: Partial<typeof start>) => setDraft((d) => ({ ...d, ...part }));
  const url = cleanBooking(draft.url), lines = draft.includes.split("\n").map(cleanName).filter(Boolean), changed = JSON.stringify(draft) !== JSON.stringify(start);
  const long = lines.length > OFFER_MAX.lines ? `Keep it to ${OFFER_MAX.lines} lines.` : lines.some((l) => l.length > OFFER_MAX.line) ? `Keep each line under ${OFFER_MAX.line} characters.` : "";
  const nameless = !draft.service.trim() && !!(draft.price || lines.length || draft.url || draft.contact || draft.button);
  const offer: Offer = { ...draft, includes: lines, url: url ?? "" }, empty = !draft.service.trim();
  const shown: Offer = empty ? { service: "Local Visibility Plan", price: "$750 a month, no contract", includes: EXAMPLE, url: "https://example.com", button: "Book a call", contact: "Sam, (555) 010-2030, sam@agency.com", on: ["audit"] } : { ...offer, on: ["audit"] };
  return (
    <Card title="Your offer" description="The last part of the reports you pick: what you sell, what it costs and how the client says yes."
      actions={<>
        {changed && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setDraft(start)}>Undo changes</Button>}
        <Button type="button" size="sm" disabled={!changed || url === null || !!long || nameless || busy} onClick={() => go(async () => { await act(() => saveReportOffer({ ...offer, url: draft.url })); })}>{busy ? "Saving…" : "Save offer"}</Button>
      </>}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Service name" hint={nameless ? <span className="text-red-700">Give the service a name. Without one the offer is not shown.</span> : "Leave it empty to show no offer."}><Input value={draft.service} maxLength={OFFER_MAX.service} placeholder="Local Visibility Plan" onChange={(e) => set({ service: e.target.value })} /></Field>
            <Field label="Price"><Input value={draft.price} maxLength={OFFER_MAX.price} placeholder="$750 a month, no contract" onChange={(e) => set({ price: e.target.value })} /></Field>
          </div>
          <Field label="What is included, one per line" hint={long ? <span className="text-red-700">{long}</span> : `Up to ${OFFER_MAX.lines} lines.`}><Textarea rows={4} value={draft.includes} placeholder={EXAMPLE.join("\n")} onChange={(e) => set({ includes: e.target.value })} className="w-full" /></Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Booking link" hint={url === null ? <span className="text-red-700">Type a web address or an email address.</span> : "Calendly, a contact page, or an email address."}><Input value={draft.url} maxLength={OFFER_MAX.url} placeholder="calendly.com/you/intro" aria-invalid={url === null} onChange={(e) => set({ url: e.target.value })} /></Field>
            <Field label="Button label" hint="Shown once there is a booking link."><Input value={draft.button} maxLength={OFFER_MAX.button} placeholder={offerButton({ ...offer, button: "" })} onChange={(e) => set({ button: e.target.value })} /></Field>
          </div>
          <Field label="Contact line"><Input value={draft.contact} maxLength={OFFER_MAX.contact} placeholder="Sam, (555) 010-2030, sam@agency.com" onChange={(e) => set({ contact: e.target.value })} /></Field>
          <fieldset><legend className="mb-1.5 text-sm font-medium text-slate-700">Show it on</legend>
            <div className="flex flex-wrap gap-2">
              {OFFER_REPORTS.map((r) => { const on = draft.on.includes(r.key); return (
                <label key={r.key} className={cx(tick, on ? "border-brand-600 bg-[var(--pgx-selected)] text-slate-900" : "border-[var(--pgx-card-border)] text-slate-700 hover:border-slate-400")}>
                  <input type="checkbox" checked={on} className="accent-[var(--color-brand-600)]" onChange={() => set({ on: OFFER_REPORTS.map((x) => x.key).filter((k) => (k === r.key ? !on : draft.on.includes(k))) })} />{r.label}</label>
              ); })}
            </div>
          </fieldset>
        </div>
        <div className="flex min-w-0 flex-col">
          <p className="mb-1 text-sm font-medium text-slate-700">{empty ? "Example" : "Preview"}</p>
          <div inert aria-hidden style={{ ...colourVars(look, false), colorScheme: "light" } as CSSProperties} className={cx("flex flex-1 flex-col gap-4 rounded-xl border border-[var(--pgx-card-border)] bg-white p-4 sm:p-6", empty && "opacity-60")}>
            {/* the end of a report, so one sees where the offer stands */}
            <div className="flex min-h-14 flex-1 flex-col justify-evenly gap-2 overflow-hidden">{["w-2/5", "w-full", "w-11/12", "w-full", "w-3/4"].map((w, i) => <span key={i} className={cx("block h-2 shrink-0 rounded-full bg-slate-200", w)} />)}</div>
            <OfferBlock by={{ offer: shown }} kind="audit" />
          </div>
        </div>
      </div>
    </Card>
  );
}
