"use server";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, checkPassword, createSession, destroySession, hashPassword, userCount } from "@/lib/auth";
import type { ActionResult } from "@/components/forms";
import { str } from "@/lib/action";

const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") ? n : "/");

// simple in-memory throttle against password guessing (per email, per process)
const attempts = new Map<string, { n: number; until: number }>();

export async function login(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const email = str(f, "email").toLowerCase();
  const password = str(f, "password");
  if (!email || !password) return { ok: false, error: "Enter your email and password." };
  const a = attempts.get(email);
  if (a && a.until > Date.now()) return { ok: false, error: "Too many attempts. Try again in a few minutes." };

  const user = await db.query.users.findFirst({ where: eq(sql`lower(${t.users.email})`, email) });
  const ok = user && user.active && (await checkPassword(password, user.passwordHash));
  if (!ok) {
    const cur = attempts.get(email) || { n: 0, until: 0 };
    cur.n += 1;
    if (cur.n >= 5) { cur.until = Date.now() + 10 * 60_000; cur.n = 0; }
    attempts.set(email, cur);
    return { ok: false, error: "Email or password is incorrect." };
  }
  attempts.delete(email);
  await createSession(user.id);
  await audit(user.id, "login");
  redirect(safeNext(str(f, "next")));
}

const SetupSchema = z.object({
  name: z.string().min(2, "Enter your name"),
  email: z.email("Enter a valid email"),
  password: z.string().min(10, "Use at least 10 characters"),
});

export async function setupAdmin(_p: ActionResult, f: FormData): Promise<ActionResult> {
  if ((await userCount()) > 0) return { ok: false, error: "Setup is already done. Sign in instead." };
  const parsed = SetupSchema.safeParse({ name: str(f, "name"), email: str(f, "email").toLowerCase(), password: str(f, "password") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => i.message).join(". ") };
  if (str(f, "password") !== str(f, "confirm")) return { ok: false, error: "The two passwords do not match." };
  const [u] = await db.insert(t.users).values({
    name: parsed.data.name, email: parsed.data.email, role: "admin", passwordHash: await hashPassword(parsed.data.password),
  }).returning();
  await createSession(u.id);
  await audit(u.id, "setup-admin");
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
