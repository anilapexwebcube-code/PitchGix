import { after } from "next/server";
import { db, t } from "@/db";
import { clientIp } from "@/lib/auth";
import { announceEnquiry } from "@/lib/contact-enquiry-notify";
import { contactEnquirySchema, contactErrors } from "@/lib/contact-enquiry-schema";
import { sign } from "@/lib/crypto";
import { consumeRateLimit } from "@/lib/rate-limit";
import { jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

const invalid = "Please check the highlighted fields and try again.";

export async function POST(request: Request) {
  try {
    const body = await readJson(request, 24_000); // also refuses other origins and anything that is not JSON
    if (!body || typeof body !== "object" || Array.isArray(body)) return jsonError("Please check your details and try again.", 400);
    // the hidden field: only a script fills it in
    const { website } = body as Record<string, unknown>;
    if (typeof website === "string" && website.trim()) return jsonError("Please check your details and try again.", 400);

    const parsed = contactEnquirySchema.safeParse(body);
    if (!parsed.success) return jsonError(invalid, 400, { errors: contactErrors(parsed.error) });

    // counted after the checks, so a typo does not use up one of the five
    const ip = await clientIp();
    if (!ip) return jsonError("We couldn’t identify your network address. Please try again later.", 503);
    if (!(await consumeRateLimit(`contact:${sign(ip, "contact-limit")}`, { max: 5, windowMin: 15, lockMin: 15 }))) {
      return jsonError("Too many messages have been sent from your network. Please try again in 15 minutes.", 429);
    }

    await db.insert(t.contactEnquiries).values(parsed.data);
    after(() => announceEnquiry(parsed.data)); // the visitor does not wait for the emails
    return jsonOk({ ok: true });
  } catch (error) {
    if (error instanceof ToolRequestError) return jsonError(error.message, error.status);
    console.error("[api/contact]", error);
    return jsonError("Your message couldn’t be sent right now. Please try again shortly.", 500);
  }
}
