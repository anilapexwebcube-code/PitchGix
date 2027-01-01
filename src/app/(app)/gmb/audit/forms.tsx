// Forms of the Business Profile audit: the client's details, and what the teammate reads from the profile.
import type { ReactNode } from "react";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, Input, Textarea, cx } from "@/components/ui";
import type { ProfileEntry } from "@/lib/gmb/types";
import { saveClient, startAudit } from "./actions";
import { BusinessFinder, FillFromGoogle } from "./google-fill";
import { ExtensionFill } from "./ext-fill";

type ClientValues = { id?: string; placeId: string; name: string; website: string; mapsUrl: string; phone: string; address: string; city: string; keywords: string[]; notes: string };

export function ClientForm({ client }: { client?: ClientValues }) {
  return (
    <ActionForm action={saveClient}>
      {client?.id && <input type="hidden" name="id" value={client.id} />}
      <div className="mb-5"><BusinessFinder placeId={client?.placeId ?? ""} /></div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Business name"><Input name="name" required maxLength={200} defaultValue={client?.name} /></Field>
        <Field label="City" hint="Used to check the website title names the city."><Input name="city" maxLength={80} defaultValue={client?.city} placeholder="Jaipur" /></Field>
        <Field label="Website" hint="Leave empty if the business has no website."><Input name="website" maxLength={500} defaultValue={client?.website} placeholder="example.com" /></Field>
        <Field label="Google Maps link" hint="On the listing press Share, then Copy link. Empty if there is no profile yet."><Input name="mapsUrl" maxLength={2000} defaultValue={client?.mapsUrl} placeholder="https://maps.app.goo.gl/…" /></Field>
        <Field label="Phone"><Input name="phone" maxLength={40} defaultValue={client?.phone} /></Field>
        <Field label="Address"><Input name="address" maxLength={400} defaultValue={client?.address} /></Field>
        <Field label="Search terms (up to 3)" hint="One per line or separated by commas: what customers type to find this business." className="md:col-span-2">
          <Textarea name="keywords" rows={3} maxLength={400} defaultValue={client?.keywords.join("\n")} placeholder={"web design\nseo services"} />
        </Field>
        <Field label="Notes for the team" className="md:col-span-2"><Textarea name="notes" rows={2} maxLength={4000} defaultValue={client?.notes} /></Field>
      </div>
      <div className="mt-5"><SubmitButton>{client?.id ? "Save client" : "Add client"}</SubmitButton></div>
    </ActionForm>
  );
}

function Choice({ name, value, options, legend, hint }: { name: string; value: string; options: [string, string][]; legend: string; hint?: string }) {
  return (
    <fieldset>
      <legend className="mb-1 block text-sm font-medium text-slate-700">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, label]) => (
          <label key={v} className="cursor-pointer">
            <input type="radio" name={name} value={v} defaultChecked={value === v} className="peer sr-only" />
            <span className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-surface px-3 text-sm text-slate-700 peer-checked:border-brand-500 peer-checked:bg-brand-50 peer-checked:text-brand-800 peer-focus-visible:outline-2 peer-focus-visible:outline-brand-500">{label}</span>
          </label>
        ))}
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </fieldset>
  );
}

const YN: [string, string][] = [["yes", "Yes"], ["no", "No"], ["unknown", "Not checked"]];
const numVal = (v: number | null | undefined) => (v == null ? "" : String(v));

function Group({ title, sub, children, className }: { title: string; sub?: string; children: ReactNode; className?: string }) {
  return (
    <Card title={title} description={sub} className={className}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </Card>
  );
}

/** What the teammate reads from the profile. Empty fields = not measured; the hints say when empty means "none". */
export function ProfileForm({ clientId, prefill, today, left, client, googleFill, mapsUrl }: { clientId: string; prefill: ProfileEntry | null; today: string; /** audit credits left, null when audits use none */ left: number | null; client: { name: string; phone: string; address: string; website: string }; googleFill?: { placeId: string; name: string; address: string }; mapsUrl: string }) {
  const p = prefill;
  return (
    <ActionForm action={startAudit} className="space-y-5">
      <input type="hidden" name="clientId" value={clientId} />
      <Group title="Where you read it">
        <div className="md:col-span-2"><ExtensionFill mapsUrl={mapsUrl} editHref={`/gmb/audit/${clientId}`} /></div>
        {googleFill && <div className="md:col-span-2"><FillFromGoogle {...googleFill} /></div>}
        <Choice name="hasProfile" legend="Does the business have a Google Business Profile?" value={p?.hasProfile ?? "yes"} options={YN} />
        <Choice name="source" legend="Read from" value={p?.source === "maps" ? "maps" : "dashboard"}
          options={[["dashboard", "Owner's dashboard"], ["maps", "Public Maps listing"]]}
          hint="The dashboard shows everything; the public listing does not show posts or unanswered reviews reliably." />
        <Field label="Date read"><Input name="readOn" type="date" required defaultValue={today} /></Field>
      </Group>

      <Group title="Profile" sub="Copy the values exactly as they appear on the profile.">
        <Field label="Business name on the profile"><Input name="businessName" maxLength={200} defaultValue={p?.businessName ?? client.name} /></Field>
        <Choice name="verified" legend="Verified (claimed)" value={p?.verified ?? "unknown"} options={YN} />
        <Field label="Main category"><Input name="primaryCategory" maxLength={120} defaultValue={p?.primaryCategory} /></Field>
        <Field label="Number of additional categories"><Input name="additionalCategories" inputMode="numeric" defaultValue={numVal(p?.additionalCategories)} /></Field>
        <Field label="Phone on the profile" hint="Leave empty if the profile has no phone."><Input name="phone" maxLength={40} defaultValue={p?.phone ?? client.phone} /></Field>
        <Field label="Website link on the profile" hint="Exactly as on the profile, with any ?utm_ part. Empty if none."><Input name="websiteLink" maxLength={1000} defaultValue={p?.websiteLink ?? client.website} /></Field>
        <Field label="Address on the profile" className="md:col-span-2"><Input name="address" maxLength={400} defaultValue={p?.address ?? client.address} /></Field>
        <Field label="Description" hint="Paste the full description. Empty if the profile has none." className="md:col-span-2">
          <Textarea name="description" rows={4} maxLength={1000} defaultValue={p?.description} />
        </Field>
        <Choice name="hoursSet" legend="Opening hours set" value={p?.hoursSet ?? "unknown"} options={YN} />
        <Choice name="bookingLink" legend="Booking / appointment link" value={p?.bookingLink ?? "unknown"} options={[...YN.slice(0, 2), ["na", "Not used"], ["unknown", "Not checked"]]} />
        <Field label="Photos"><Input name="photos" inputMode="numeric" defaultValue={numVal(p?.photos)} /></Field>
        <Field label="Services listed"><Input name="services" inputMode="numeric" defaultValue={numVal(p?.services)} /></Field>
        <Field label="Posts in the last 30 days"><Input name="postsLast30" inputMode="numeric" defaultValue={numVal(p?.postsLast30)} /></Field>
      </Group>

      <Group title="Reviews" sub="Leave a field empty if you could not see it; it is then marked as not measured.">
        <Field label="Rating"><Input name="rating" inputMode="decimal" placeholder="4.8" defaultValue={numVal(p?.rating)} /></Field>
        <Field label="Number of reviews"><Input name="reviews" inputMode="numeric" defaultValue={numVal(p?.reviews)} /></Field>
        <Field label="New reviews in the last 30 days"><Input name="reviewsLast30" inputMode="numeric" defaultValue={numVal(p?.reviewsLast30)} /></Field>
        <Field label="Reviews without a reply"><Input name="unrepliedReviews" inputMode="numeric" defaultValue={numVal(p?.unrepliedReviews)} /></Field>
        <fieldset className="md:col-span-2">
          <legend className="mb-1 block text-sm font-medium text-slate-700">Star breakdown (optional)</legend>
          <div className="grid grid-cols-5 gap-2">
            {[5, 4, 3, 2, 1].map((s, i) => (
              <label key={s} className="block">
                <span className="mb-1 block text-xs text-slate-500">{s} stars</span>
                <Input name={`stars${s}`} inputMode="numeric" defaultValue={numVal(p?.stars[i])} />
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">Fill all five to see how many five-star reviews lift the rating.</p>
        </fieldset>
      </Group>

      <div className={cx("flex flex-wrap items-center gap-3")}>
        <SubmitButton pendingText="Starting…">Run the audit</SubmitButton>
        <p className="text-xs text-slate-500">{left !== null && <>Uses <b>1</b> audit credit (<Link href="/credits" className="font-medium text-brand-700 hover:underline">{left.toLocaleString("en")} left</Link>). </>}The website, AI crawler and speed checks then run automatically (about a minute).</p>
      </div>
    </ActionForm>
  );
}
