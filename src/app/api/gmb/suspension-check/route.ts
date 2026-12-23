// POST /api/gmb/suspension-check: checks one Google listing against Google's suspension rules.
// Works with or without an account: a teammate with the tool gets the member allowance, a visitor the
// free one (per network and per day, see tool-allowance.ts). The report is not stored (a teammate's run is
// noted for the admin: who, when, which business): the answer carries a seal
// so the same report can be downloaded later (see download/route.ts).
import { z } from "zod";
import { recordRun } from "@/lib/activity";
import { isGooglePlaceId } from "@/lib/gmb/review-link";
import { assess } from "@/lib/gmb/suspension";
import { gatherFacts, SuspensionCheckError } from "@/lib/gmb/suspension-facts";
import { sealReport } from "@/lib/gmb/suspension-seal";
import { ALLOWANCES, spendAllowance, type Spender } from "@/lib/gmb/tool-allowance";
import { errorFor, jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

// four Google Maps reads, a website and maybe Place Details: 5–25 seconds
export const maxDuration = 60;

const Body = z.object({
  placeId: z.string().trim().min(10).max(300).refine(isGooglePlaceId, "Not a Place ID"),
  /** reviews the PitchGix extension read in the person's own browser, newest first */
  reviews: z.object({
    sortedNewest: z.boolean(),
    items: z.array(z.object({
      stars: z.number().int().min(1).max(5).nullable(),
      text: z.string().max(2_000),
      ageDays: z.number().int().min(0).max(40_000).nullable(),
    })).max(60),
  }).optional(),
}).strict();

export async function POST(request: Request) {
  let spender: Spender | null = null;
  try {
    const parsed = Body.safeParse(await readJson(request, 160_000));
    if (!parsed.success) throw new ToolRequestError("Choose a business first. Business Place IDs start with “ChIJ”.", 400);
    spender = await spendAllowance(ALLOWANCES.suspensionCheck);
    const facts = await gatherFacts(parsed.data.placeId, parsed.data.reviews ?? null);
    const report = assess(facts);
    await recordRun(spender, "tool.suspension_check", { business: report.business.name, level: report.level, placeId: report.placeId });
    // the seal lets /download turn this exact report into a PDF or Word file without storing it
    return jsonOk({ report, seal: sealReport(JSON.stringify(report)) });
  } catch (error) {
    if (error instanceof SuspensionCheckError) return jsonError(error.message, error.status);
    if (!(error instanceof ToolRequestError)) console.error("[gmb/suspension-check]", error);
    const { message, status } = errorFor(error, spender?.member ?? false, "The check couldn’t finish right now. Please try again in a minute.");
    return jsonError(message, status);
  }
}
