import "server-only";
// Facts about credits that are not in a help guide. The numbers come from the settings, the rules are the ones on the pricing page.
import { getSettings } from "@/lib/settings";

export async function creditFacts(): Promise<string[]> {
  const { linkCreditPlan: plan, linkRates: r } = await getSettings(), of = (x: number) => `${x} ${x === 1 ? "credit" : "credits"}`;
  return [
    "Grid credits: one is one search at one point of a map scan. A 7 x 7 grid uses up to 49 for each search term, a 5 x 5 grid up to 25, a 3 x 3 grid up to 9.",
    plan.chargeAudits ? "Audit credits: a Business Profile audit uses 1. A deep audit uses 1, and grid credits for its map scan." : "Business Profile audits use no credits. A deep audit uses grid credits for its map scan.",
    `Link credits: a published citation uses ${of(r.citation.credits)}, a niche blog link ${of(r.niche.credits)}, a city blog link ${of(r.city.credits)}. They are used when a link is published, not when a campaign is planned.`,
    "These use no credits: website crawls, suspension checks, review links, review replies, Google posts, meta tags, emails, and drafting a link campaign.",
    ...(plan.freeGrid > 0 ? [`A user without a package gets ${plan.freeGrid.toLocaleString("en")} free grid credits a month.`] : []),
    "Credits of a package and free monthly credits end with the month. Credits bought on their own never expire. Credits belong to the user who bought them.",
    "Credits and packages are on the Credits page (/credits). Prices are shown there.",
  ];
}
