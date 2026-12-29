// Link Building on the Settings page: prices, monthly limits and the City Blog network. The team's credits have their own page.
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, Input, LinkButton, Notice, Textarea } from "@/components/ui";
import type { LinkRates } from "@/db/schema";
import { creditBalance, requestedCities } from "@/lib/link-building/store";
import { KINDS, MODULES } from "@/lib/link-building/strategy-data";
import { saveLinkRates } from "./actions";

/** `payments`: how Stripe is connected on the Credits page; "" when it is not. */
export async function LinkBuildingCard({ rates, cities, payments }: { rates: LinkRates; cities: string[]; payments: "" | "test" | "live" }) {
  // the rest of Settings must keep working when the tables are not there yet
  const data = await Promise.all([creditBalance(), requestedCities(cities)]).catch((e) => { console.error("[settings] link building", e); return null; });
  return (
    <Card title="Link Building" description="What each link costs, how many a campaign can plan each month, and where City Blog can post.">
      {!data ? <Notice tone="amber">The Link Building tables could not be read. Run <code>npm run db:migrate</code> on the server, then reload this page.</Notice> : (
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
              {data[1].length > 0 && <div className="lg:col-span-2"><Notice>Cities people asked for: {data[1].join(", ")}.</Notice></div>}
              <div className="lg:col-span-2"><SubmitButton>Save</SubmitButton></div>
            </div>
          </ActionForm>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <div>
              <p className="text-sm font-medium text-slate-900">Credits: {data[0].toLocaleString("en")} left</p>
              <p className="mt-0.5 text-sm text-slate-600">Add or remove credits, answer requests, and set packs and the automatic top-up on the Credits page.</p>
            </div>
            <LinkButton href="/credits" variant="secondary">Open Credits</LinkButton>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <div className="min-w-0 flex-1 basis-72">
              <p className="text-sm font-medium text-slate-900">Payments with Stripe: {payments === "live" ? "on" : payments === "test" ? "on, in test mode" : "off"}</p>
              <p className="mt-0.5 text-sm text-slate-600">{payments ? "Users pay for credits on Stripe's page." : "Users ask an admin for credits until Stripe is connected."} The Stripe key, promo codes and whether audits use credits are on the Credits page.</p>
            </div>
            <LinkButton href="/credits#payments" variant="secondary">{payments ? "Payments and promo codes" : "Connect Stripe"}</LinkButton>
          </div>
        </div>
      )}
    </Card>
  );
}
