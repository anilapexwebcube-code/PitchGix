import "server-only";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import type { ActionResult } from "@/components/forms";

/** Runs a server action body: turns thrown errors into a message for the form, refreshes the UI on success. */
export async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const message = await fn();
    revalidatePath("/", "layout");
    return { ok: true, message: message || undefined };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ZodError) return { ok: false, error: e.issues.map((i) => `${i.path.join(".") || "value"}: ${i.message}`).join("; ") };
    const all = errorChain(e);
    if (all.some((x) => /duplicate key value/i.test(x.message))) return { ok: false, error: "That already exists." };
    // Database and driver errors can carry SQL, table names or values: log them, show a plain message.
    if (all.some(isInternal)) {
      console.error("[action]", e);
      return { ok: false, error: "Something went wrong on the server. Try again; if it keeps happening, tell your admin." };
    }
    return { ok: false, error: (e as Error).message || "Something went wrong." };
  }
}

type Err = Error & { code?: unknown; severity?: unknown; cause?: unknown };
const errorChain = (e: unknown): Err[] => {
  const out: Err[] = [];
  for (let x = e as Err | undefined, i = 0; x && typeof x === "object" && i < 5; x = x.cause as Err | undefined, i++) out.push(x);
  return out;
};
/**
 * Errors from the database (pg errors carry `severity`; Drizzle wraps them as "Failed query: <sql>")
 * and programming errors. Mail-server errors (SMTP/IMAP "EAUTH", ...) are not: they help fix a mailbox.
 */
const isInternal = (x: Err) =>
  typeof x.severity === "string" || /^failed query/i.test(x.message || "") ||
  x.name === "DrizzleQueryError" || x.name === "DatabaseError" || x instanceof TypeError || x instanceof ReferenceError;

export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
export const int = (f: FormData, k: string, def = 0) => {
  const n = parseInt(String(f.get(k) ?? ""), 10);
  return Number.isFinite(n) ? n : def;
};
