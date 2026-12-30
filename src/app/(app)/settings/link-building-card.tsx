// Link Building on the Settings page: prices, monthly limits and the City Blog network. The credits of the teams have their own page.
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, Input, LinkButton, Notice, Textarea } from "@/components/ui";
import type { LinkRates } from "@/db/schema";
import { requestedCities } from "@/lib/link-building/store";
import { KINDS, MODULES } from "@/lib/link-building/strategy-data";
import { saveLinkRates } from "./actions";

/** `payments`: how Stripe is connected on the Credits page; "" when it is not. */
export async function LinkBuildingCard({ rates, cities, payments }: { rates: LinkRates; cities: string[]; payments: "" | "test" | "live" }) {
  // the rest of Settings must keep working when the tables are not there yet
  const asked = await requestedCities(cities).catch((e) => { console.error("[settings] link building", e); return null; });
  return (
    <Card title="Link Building" description="What each link costs, how many a campaign can plan each month, and where City Blog can post.">
      {!asked ? <Notice tone="amber">The Link Building tables could not be read. Run <code>npm run db:migrate</code> on the server, then reload this page.</Notice> : (
        <div className="space-y-6">
          <ActionForm action={saveLinkRates}>
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 lg:grid-cols-2">
              <div className="space-y-4">
                {KINDS.map((k) => (
                  <div key={k} className="grid grid-cols-2 gap-4">
                    <Field label={`${MODULES[k].label}: credits for one link`}><Input name={`${k}Credits`} type="number" min={0} max={10000} step={1} required defaultValue={rates[k].credits} /></Field>
                    <Field label="Links a month"><Input name={`${k}Limit`} type="number" min={0} max={1000} step={1} required defaultValue={rates[k].limit} /></Field>
                  </div>
                ))}
              </div>
              <Field label="Cities City Blog can post in" hint="One on each line. City Blog is locked for any other city."><Textarea name="linkCities" rows={7} defaultValue={cities.join("\n")} /></Field>
              {asked.length > 0 && <div className="lg:col-span-2"><Notice>Cities people asked for: {asked.join(", ")}.</Notice></div>}
              <div className="lg:col-span-2"><SubmitButton>Save</SubmitButton></div>
            </div>
          </ActionForm>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <div className="min-w-0 flex-1 basis-72">
              <p className="text-sm font-medium text-slate-900">Credits and payments. Stripe is {payments === "live" ? "on" : payments === "test" ? "on, in test mode" : "off"}.</p>
              <p className="mt-0.5 text-sm text-slate-600">Each team has its own credits. Their balances, the packages, packs, promo codes and the Stripe key are on one page.</p>
            </div>
            <LinkButton href="/credits/manage" variant="secondary">Teams and prices</LinkButton>
          </div>
        </div>
      )}
    </Card>
  );
}
