import { z } from "zod";
import { recordRun } from "@/lib/activity";
import { aiEnabled } from "@/lib/ai";
import { generateMetaTags, MetaTagError } from "@/lib/meta-tags";
import { ALLOWANCES, spendAllowance, type Spender } from "@/lib/gmb/tool-allowance";
import { errorFor, jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

export const maxDuration = 60;

const Body = z.object({
  url: z.string().trim().min(1).max(2_048),
  keyword: z.string().trim().max(120).optional().default(""),
});

export async function POST(request: Request) {
  let spender: Spender | null = null;
  try {
    const parsed = Body.safeParse(await readJson(request, 4_096));
    if (!parsed.success) throw new ToolRequestError("Enter a webpage URL and a focus keyword under 120 characters.", 400);
    if (!(await aiEnabled())) {
      throw new ToolRequestError("The meta tag writer isn’t switched on for this site yet. An admin can add an OpenAI API key in Settings, under AI replies.", 503);
    }
    spender = await spendAllowance(ALLOWANCES.metaTags);
    const made = await generateMetaTags({ ...parsed.data, userId: spender.userId });
    await recordRun(spender, "tool.meta_tags", { url: parsed.data.url, keyword: parsed.data.keyword });
    return jsonOk(made);
  } catch (error) {
    if (error instanceof MetaTagError) return jsonError(error.message, error.status);
    if (!(error instanceof ToolRequestError)) console.error("[gmb/meta-tags]", error);
    const { message, status } = errorFor(error, spender?.member ?? false, "The meta tags couldn’t be written right now. Please try again in a minute.");
    return jsonError(message, status);
  }
}
