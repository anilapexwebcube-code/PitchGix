// Other tools (Zapier, a booking or invoice system) send a finished job here, and the customer lands on the business's
// Get reviews list. The secret address is the permission; it can only add customers, never read anything.
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { consumeRateLimit } from "@/lib/rate-limit";
import { readCustomer } from "@/lib/gmb/asks/rules";
import { addCustomers, knownEmails } from "@/lib/gmb/asks/store";

export const maxDuration = 30;
const MAX_BYTES = 20_000;
const answer = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const FIELDS: Record<string, string[]> = {
  name: ["name", "full_name", "customer_name"], first: ["first_name"], last: ["last_name"], email: ["email", "email_address"], phone: ["phone", "phone_number", "mobile"],
  jobDate: ["job_done_at", "job_date", "date", "completed_at"], timezone: ["timezone", "time_zone"],
};
const plain = (k: string) => k.toLowerCase().replace(/[^a-z]/g, "");
/** Finds a field whatever way it is written: jobDoneAt, job_done_at, "Job done at". */
function pick(o: Record<string, unknown>, f: string): string {
  for (const want of FIELDS[f]) for (const [k, v] of Object.entries(o)) if (plain(k) === plain(want) && (typeof v === "string" || typeof v === "number")) return String(v);
  return "";
}

/** The body as text, read no further than the limit whatever length the sender claims. */
async function readBody(req: Request): Promise<string | null> {
  if (!req.body) return "";
  const parts: Uint8Array[] = [], reader = req.body.getReader();
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(parts).toString("utf8");
    if ((size += value.byteLength) > MAX_BYTES) { await reader.cancel(); return null; }
    parts.push(value);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const gone = () => answer(404, { ok: false, error: "This address is not in use any more. Copy the current one from Get reviews in PitchGix." });
  if (!/^[\w-]{20,80}$/.test(token)) return gone();
  const [ask] = await db.select().from(t.gmbReviewAsks).where(eq(t.gmbReviewAsks.hookToken, token)).limit(1);
  if (!ask) return gone();
  if (!(await consumeRateLimit(`review-hook:${ask.clientId}`, { max: 300, windowMin: 10, lockMin: 5 }))) return answer(429, { ok: false, error: "Too many customers in a few minutes. Try again in five minutes." });
  const text = await readBody(req).catch(() => "");
  if (text === null) return answer(413, { ok: false, error: "Send one customer at a time." });
  let body: Record<string, unknown> | null = null;
  try {
    const v: unknown = (req.headers.get("content-type") ?? "").includes("form-urlencoded") ? Object.fromEntries(new URLSearchParams(text)) : JSON.parse(text);
    if (v && typeof v === "object" && !Array.isArray(v)) body = v as Record<string, unknown>;
  } catch { /* answered below */ }
  if (!body) return answer(400, { ok: false, error: "Send the fields name, email, phone and jobDoneAt as JSON." });
  const v = readCustomer({ name: pick(body, "name").trim() || `${pick(body, "first")} ${pick(body, "last")}`, email: pick(body, "email"), phone: pick(body, "phone"), jobDate: pick(body, "jobDate"), timezone: pick(body, "timezone") }, ask.timezone);
  if (v.error) return answer(400, { ok: false, error: v.error });
  if ((await addCustomers(ask, [v], "hook")).added) return answer(201, { ok: true, added: true });
  const known = await knownEmails(ask.clientId, [v.email]);
  // a repeat is no error: tools that send the same job twice would keep trying
  return answer(200, { ok: true, added: false, reason: known.listed.length ? "This customer is already on the list." : "This address is on the do-not-contact list." });
}
