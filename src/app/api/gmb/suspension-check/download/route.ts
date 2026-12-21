// POST /api/gmb/suspension-check/download: a suspension check as a PDF (headless Chrome) or Word file.
// The browser sends back the report with the seal /api/gmb/suspension-check gave it, so only a report
// this server made can be turned into a file. Same free-tool allowance rules as the check itself.
import { z } from "zod";
import { pdfFromHtml } from "@/lib/pdf";
import { reportFileName } from "@/lib/gmb/suspension";
import { suspensionDocx } from "@/lib/gmb/suspension-docx";
import { suspensionHtml } from "@/lib/gmb/suspension-html";
import { openSeal } from "@/lib/gmb/suspension-seal";
import { ALLOWANCES, spendAllowance, type Spender } from "@/lib/gmb/tool-allowance";
import { errorFor, jsonError, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

// starting Chrome and drawing the report takes 5–20 seconds
export const maxDuration = 60;

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const Body = z.object({
  format: z.enum(["pdf", "docx"]),
  /** JSON.stringify of the report, exactly as the check answered it */
  report: z.string().min(2).max(300_000),
  seal: z.object({ exp: z.number().int().positive(), sig: z.string().min(10).max(64) }).strict(),
  /** which page the "run it again" link opens */
  page: z.enum(["app", "public"]),
}).strict();

const attachment = (file: string) => {
  const ascii = file.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file)}`;
};

export async function POST(request: Request) {
  let spender: Spender | null = null;
  try {
    const parsed = Body.safeParse(await readJson(request, 400_000));
    if (!parsed.success) throw new ToolRequestError("Run the check first, then download it.", 400);
    const { format, report: json, seal, page } = parsed.data;
    const report = openSeal(json, seal);
    if (!report) throw new ToolRequestError("This result can’t be downloaded any more. Run the check again.", 410);
    spender = await spendAllowance(ALLOWANCES.suspensionDownload);
    const again = `${new URL(request.url).origin}${page === "app" ? "/gmb/suspension-check" : "/gbp-suspension-checker"}?place=${encodeURIComponent(report.placeId)}`;
    const file = format === "pdf"
      ? Buffer.from(await pdfFromHtml(suspensionHtml(report, again), `Suspension check · ${report.business.name || "Business"}`))
      : await suspensionDocx(report, again);
    return new Response(new Uint8Array(file), {
      headers: {
        "content-type": format === "pdf" ? "application/pdf" : DOCX,
        "content-disposition": attachment(reportFileName(report, format)),
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    if (!(error instanceof ToolRequestError)) console.error("[gmb/suspension-check/download]", error);
    const { message, status } = errorFor(error, spender?.member ?? false, "The file couldn’t be made right now. Please try again in a minute.");
    return jsonError(message, status);
  }
}
