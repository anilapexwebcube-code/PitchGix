// Link Building on the Settings page: prices, monthly limits, the City Blog network and the team's credits.
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, Input, Notice, Textarea } from "@/components/ui";
import type { LinkRates } from "@/db/schema";
import { creditBalance, requestedCities } from "@/lib/link-building/store";
import { KINDS, MODULES } from "@/lib/link-building/strategy-data";
import { changeLinkCredits, saveLinkRates } from "./actions";

export async function LinkBuildingCard({ rates, cities }: { rates: LinkRates; cities: string[] }) {
  // the rest of Settings must keep working when the tables are not there yet
  const data = await Promise.all([creditBalance(), requestedCities(cities)]).catch((e) => { console.error("[settings] link building", e); return null; });
  return (
    <Card title="Link Building" description="What each link costs, how many a campaign can plan each month, and where City Blog can post.">
      {!data ? <Notice tone="amber">The Link Building tables could not be read. Run <code>npm run db:migrate</code> on the server, then reload this page.</Notice> : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ActionForm action={saveLinkRates}>
            <div className="space-y-4">
              {KINDS.map((k) => (
                <div key={k} className="grid grid-cols-2 gap-4">
                  <Field label={`${MODULES[k].label}: credits for one link`}><Input name={`${k}Credits`} type="number" min={0} max={10000} step={1} required defaultValue={rates[k].credits} /></Field>
                  <Field label="Links a month"><Input name={`${k}Limit`} type="number" min={0} max={1000} step={1} required defaultValue={rates[k].limit} /></Field>
                </div>
              ))}
              <Field label="Cities City Blog can post in" hint="One on each line. City Blog is locked for any other city."><Textarea name="linkCities" rows={6} defaultValue={cities.join("\n")} /></Field>
              {data[1].length > 0 && <Notice>Cities people asked for: {data[1].join(", ")}.</Notice>}
              <SubmitButton>Save</SubmitButton>
            </div>
          </ActionForm>
          <ActionForm action={changeLinkCredits} resetOnSuccess>
            <Field label={`Credits: ${data[0].toLocaleString("en-IN")} left`} hint="Add credits for the whole team, or type a number such as -100 to remove some. No payment is taken.">
              <div className="flex max-w-md gap-2"><Input name="amount" type="number" step={1} required placeholder="500" className="flex-1" /><SubmitButton>Change credits</SubmitButton></div>
            </Field>
          </ActionForm>
        </div>
      )}
    </Card>
  );
}
