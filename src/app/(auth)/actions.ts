"use server";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, pool, t } from "@/db";
import {
  audit, checkPasswordOrDummy, clearMfaPending, clientIp, createSession, destroySession, hashPassword,
  passwordSchema, readMfaPending, setMfaPending,
} from "@/lib/auth";
import { decrypt, sha256 } from "@/lib/crypto";
import { LIMITS, clearFailures, lockedFor, recordFailure } from "@/lib/rate-limit";
import { normalizeRecovery, verifyTotp } from "@/lib/totp";
import type { ActionResult } from "@/components/forms";
import { str } from "@/lib/action";
import { safeNext } from "@/lib/safe-next";


const lockedMsg = (m: number) => `Too many failed attempts. Try again in ${m} minute${m === 1 ? "" : "s"}.`;

export async function login(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const email = str(f, "email").toLowerCase().slice(0, 254);
  const password = String(f.get("password") ?? "").slice(0, 200);
  if (!email || !password) return { ok: false, error: "Enter your email and password." };
  const ip = await clientIp();
  const keys = [`login:email:${email}`, ...(ip ? [`login:ip:${ip}`] : [])];
  const locked = await lockedFor(keys);
  if (locked) return { ok: false, error: lockedMsg(locked) };

  const user = await db.query.users.findFirst({ where: eq(sql`lower(${t.users.email})`, email) });
  // passwords set before this release were saved with outer spaces trimmed
  const ok = ((await checkPasswordOrDummy(password, user?.passwordHash))
    || (password !== password.trim() && !!user && (await checkPasswordOrDummy(password.trim(), user.passwordHash)))) && !!user?.active;
  if (!ok || !user) {
    const lockedEmail = await recordFailure(keys[0], LIMITS.email);
    const lockedIp = ip ? await recordFailure(keys[1], LIMITS.ip) : false;
    await audit(user?.id ?? null, "login.failed", { email, ip, ...(lockedEmail || lockedIp ? { locked: lockedEmail ? "account" : "ip" } : {}) });
    return { ok: false, error: lockedEmail || lockedIp ? lockedMsg(lockedEmail ? LIMITS.email.lockMin : LIMITS.ip.lockMin) : "Email or password is incorrect." };
  }
  await clearFailures([keys[0]]);
  const next = safeNext(str(f, "next"));
  if (user.totpEnabledAt && user.totpSecretEnc) {
    await setMfaPending(user.id, next);
    redirect("/login/verify");
  }
  await createSession(user.id);
  await audit(user.id, "login", { ip });
  redirect(next);
}

/** Second step: a 6-digit code from the authenticator app, or one recovery code. */
export async function verifyLoginCode(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const pending = await readMfaPending();
  if (!pending) return { ok: false, error: "That took too long. Sign in again." };
  const key = `mfa:${pending.userId}`;
  const locked = await lockedFor([key]);
  if (locked) return { ok: false, error: lockedMsg(locked) };

  const user = await db.query.users.findFirst({ where: eq(t.users.id, pending.userId) });
  if (!user || !user.active || !user.totpSecretEnc) { await clearMfaPending(); return { ok: false, error: "Sign in again." }; }
  const code = str(f, "code");
  let how: "app" | "recovery" | null = null;

  if (/^\d[\d\s]{5,7}$/.test(code)) {
    const step = verifyTotp(decrypt(user.totpSecretEnc), code, user.totpLastStep);
    if (step !== null) {
      // the conditional update makes a code usable once, even if two requests race
      const r = await pool().query(
        `UPDATE users SET totp_last_step = $2 WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2)`, [user.id, step]);
      if (r.rowCount) how = "app";
    }
  } else if (normalizeRecovery(code).length === 12) {
    const h = sha256(normalizeRecovery(code));
    const r = await pool().query(
      `UPDATE users SET recovery_codes = recovery_codes - $2 WHERE id = $1 AND recovery_codes ? $2`, [user.id, h]);
    if (r.rowCount) how = "recovery";
  }

  if (!how) {
    const nowLocked = await recordFailure(key, LIMITS.mfa);
    await audit(user.id, "login.2fa-failed", { ip: await clientIp(), ...(nowLocked ? { locked: true } : {}) });
    return { ok: false, error: nowLocked ? lockedMsg(LIMITS.mfa.lockMin) : "That code is not right. Check the app and try again." };
  }
  await clearFailures([key]);
  await clearMfaPending();
  await createSession(user.id);
  await audit(user.id, "login", { ip: await clientIp(), twoStep: how });
  redirect(safeNext(pending.next));
}

export async function cancelLoginCode() {
  await clearMfaPending();
  redirect("/login");
}

const SetupSchema = z.object({
  name: z.string().min(2, "Enter your name").max(80),
  email: z.email("Enter a valid email"),
  password: passwordSchema,
});

export async function setupAdmin(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const parsed = SetupSchema.safeParse({ name: str(f, "name"), email: str(f, "email").toLowerCase(), password: String(f.get("password") ?? "") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => i.message).join(". ") };
  if (String(f.get("password")) !== String(f.get("confirm"))) return { ok: false, error: "The two passwords do not match." };
  const hash = await hashPassword(parsed.data.password);
  // one transaction under a lock: two setup requests at once can never both create an admin
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('pitchgix-setup'))`);
    const n = await tx.select({ n: sql<number>`count(*)::int` }).from(t.users);
    if ((n[0]?.n ?? 0) > 0) return null;
    const [u] = await tx.insert(t.users).values({
      name: parsed.data.name, email: parsed.data.email, role: "admin", passwordHash: hash, passwordChangedAt: new Date(),
    }).returning({ id: t.users.id });
    return u.id;
  });
  if (!id) return { ok: false, error: "Setup is already done. Sign in instead." };
  await createSession(id);
  await audit(id, "setup-admin", { ip: await clientIp() });
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
