"use server";
// The signed-in user's own security: password, two-step sign-in, devices.
// Every action here works before two-step sign-in is set up (it is how you set it up).
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, t } from "@/db";
import {
  audit, checkPassword, clientIp, hashPassword, passwordSchema, requireUser, revokeOtherSessions, type CurrentUser,
} from "@/lib/auth";
import { decrypt, encrypt, sha256 } from "@/lib/crypto";
import { LIMITS, clearFailures, lockedFor, recordFailure } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { newRecoveryCodes, newTotpSecret, normalizeRecovery, verifyTotp } from "@/lib/totp";
import { run } from "@/lib/action";
import { revokeTokens } from "@/lib/api-tokens";
import { notifyPrefsOf, saveNotifyPrefs } from "@/lib/notify";
import { canSwitch, setKind } from "@/lib/notify-prefs";
import type { ActionResult } from "@/components/forms";

export type CodesResult = (ActionResult & { codes?: string[] }) | null;

const raw = (f: FormData, k: string) => String(f.get(k) ?? "");
const me = () => requireUser({ allowNo2fa: true });

/** Checks the current password, with the same lockout as sign-in. */
async function reauth(u: CurrentUser, password: string) {
  const key = `reauth:${u.id}`;
  const locked = await lockedFor([key]);
  if (locked) throw new Error(`Too many wrong passwords. Try again in ${locked} minutes.`);
  const row = await db.query.users.findFirst({ where: eq(t.users.id, u.id) });
  if (!row || !(await checkPassword(password, row.passwordHash))) {
    await recordFailure(key, LIMITS.reauth);
    await audit(u.id, "account.reauth-failed", { ip: await clientIp() });
    throw new Error("Your current password is incorrect.");
  }
  await clearFailures([key]);
  return row;
}

/** Checks a code from the authenticator app against the enabled secret (once per code). */
async function checkCode(u: CurrentUser, code: string) {
  const key = `mfa:${u.id}`;
  const locked = await lockedFor([key]);
  if (locked) throw new Error(`Too many wrong codes. Try again in ${locked} minutes.`);
  const row = await db.query.users.findFirst({ where: eq(t.users.id, u.id) });
  const step = row?.totpSecretEnc ? verifyTotp(decrypt(row.totpSecretEnc), code, row.totpLastStep) : null;
  if (step === null) {
    await recordFailure(key, LIMITS.mfa);
    throw new Error("That code is not right. Use the current code from your authenticator app.");
  }
  await clearFailures([key]);
  await db.update(t.users).set({ totpLastStep: step }).where(eq(t.users.id, u.id));
}

const saveCodes = async (userId: string) => {
  const codes = newRecoveryCodes();
  await db.update(t.users).set({ recoveryCodes: codes.map((c) => sha256(normalizeRecovery(c))) }).where(eq(t.users.id, userId));
  return codes;
};

export async function updateProfile(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await me();
  return run(async () => {
    const name = raw(f, "name").trim().replace(/\s+/g, " ");
    if (!name) throw new Error("Enter your name.");
    if (name.length > 80) throw new Error("Keep your name under 80 characters.");
    await db.update(t.users).set({ name }).where(eq(t.users.id, u.id));
    await audit(u.id, "account.profile", { name });
    revalidatePath("/", "layout");
    return "Profile saved.";
  });
}

const notifyChange = z.union([
  z.strictObject({ paused: z.boolean() }),
  z.strictObject({ kind: z.string().refine(canSwitch, "This notification is always on."), on: z.boolean() }),
]);

/** One switch of the Notifications card, for the signed-in user only. Only the change is sent, so another tab's choices stay. */
export async function saveNotifyChoice(input: unknown): Promise<ActionResult> {
  const u = await me();
  return run(async () => {
    const c = notifyChange.parse(input), now = await notifyPrefsOf(u.id);
    await saveNotifyPrefs(u.id, "paused" in c ? { ...now, paused: c.paused } : setKind(now, c.kind, c.on));
  });
}

export async function changePassword(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await me();
  return run(async () => {
    await reauth(u, raw(f, "current"));
    const next = passwordSchema.parse(raw(f, "next"));
    if (next !== raw(f, "confirm")) throw new Error("The new passwords do not match.");
    await db.update(t.users).set({ passwordHash: await hashPassword(next), passwordChangedAt: new Date() }).where(eq(t.users.id, u.id));
    await revokeOtherSessions(u.id, u.sessionId);
    const tokens = await revokeTokens(u.id);
    await audit(u.id, "account.password", { tokensRevoked: tokens });
    return `Password changed. Your other devices were signed out.${tokens ? " The browser extension needs a new token (Browser extension page)." : ""}`;
  });
}

export async function startTwoStep(): Promise<ActionResult> {
  const u = await me();
  return run(async () => {
    if (u.totpEnabled) throw new Error("Two-step sign-in is already on.");
    await db.update(t.users).set({ totpPendingEnc: encrypt(newTotpSecret()) }).where(eq(t.users.id, u.id));
  });
}

export async function cancelTwoStep(): Promise<ActionResult> {
  const u = await me();
  return run(async () => {
    await db.update(t.users).set({ totpPendingEnc: null }).where(eq(t.users.id, u.id));
  });
}

/** Confirms the app works (first code), turns two-step on, returns the recovery codes once. */
export async function confirmTwoStep(_p: CodesResult, f: FormData): Promise<CodesResult> {
  const u = await me();
  try {
    const row = await db.query.users.findFirst({ where: eq(t.users.id, u.id) });
    if (!row?.totpPendingEnc) return { ok: false, error: "Start the setup again." };
    const secret = decrypt(row.totpPendingEnc);
    const step = verifyTotp(secret, raw(f, "code"), null);
    if (step === null) return { ok: false, error: "That code is not right. Check that the phone's clock is set automatically, then try the newest code." };
    await db.update(t.users).set({
      totpSecretEnc: row.totpPendingEnc, totpPendingEnc: null, totpEnabledAt: new Date(), totpLastStep: step,
    }).where(eq(t.users.id, u.id));
    const codes = await saveCodes(u.id);
    await revokeOtherSessions(u.id, u.sessionId);
    await audit(u.id, "account.2fa-on");
    // no revalidate here: the page refreshes when the user has saved the codes
    return { ok: true, codes };
  } catch (e) {
    console.error("[account] confirm 2fa", e);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}

export async function newRecoveryCodesAction(_p: CodesResult, f: FormData): Promise<CodesResult> {
  const u = await me();
  try {
    if (!u.totpEnabled) return { ok: false, error: "Turn on two-step sign-in first." };
    await checkCode(u, raw(f, "code"));
    const codes = await saveCodes(u.id);
    await audit(u.id, "account.2fa-new-codes");
    return { ok: true, codes };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function disableTwoStep(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await me();
  return run(async () => {
    if ((await getSettings()).require2fa) throw new Error("Your workspace requires two-step sign-in, so it cannot be turned off.");
    await reauth(u, raw(f, "password"));
    await checkCode(u, raw(f, "code"));
    await db.update(t.users).set({ totpSecretEnc: null, totpPendingEnc: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] })
      .where(eq(t.users.id, u.id));
    await audit(u.id, "account.2fa-off");
    return "Two-step sign-in is off.";
  });
}

export async function signOutDevice(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await me();
  return run(async () => {
    const id = raw(f, "id");
    if (id === u.sessionId) throw new Error("Use Sign out for this device.");
    await db.delete(t.sessions).where(and(eq(t.sessions.id, id), eq(t.sessions.userId, u.id)));
    await audit(u.id, "account.sign-out-device");
  });
}

export async function signOutOthers(): Promise<ActionResult> {
  const u = await me();
  return run(async () => {
    await revokeOtherSessions(u.id, u.sessionId);
    await audit(u.id, "account.sign-out-others");
    return "Signed out of all other devices.";
  });
}

export async function refreshAccount() {
  await me();
  revalidatePath("/account");
}
