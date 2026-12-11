"use server";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, hashPassword, passwordSchema, requireAdmin } from "@/lib/auth";
import { run, str } from "@/lib/action";
import type { ActionResult } from "@/components/forms";

const raw = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function addMember(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  return run(async () => {
    const v = z.object({
      name: z.string().min(2, "Enter a name"),
      email: z.email("Enter a valid email"),
      role: z.enum(["admin", "member"]),
      password: passwordSchema,
    }).parse({ name: str(f, "name"), email: str(f, "email").toLowerCase(), role: str(f, "role"), password: raw(f, "password") });
    const exists = await db.query.users.findFirst({ where: eq(sql`lower(${t.users.email})`, v.email) });
    if (exists) throw new Error("A user with this email already exists.");
    await db.insert(t.users).values({ name: v.name, email: v.email, role: v.role, passwordHash: await hashPassword(v.password), passwordChangedAt: new Date() });
    await audit(admin.id, "team.add", { email: v.email, role: v.role });
    return `${v.name} added. Share the password with them privately; they can change it after signing in.`;
  });
}

export async function updateMember(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  return run(async () => {
    const id = str(f, "id");
    const op = str(f, "op");
    const target = await db.query.users.findFirst({ where: eq(t.users.id, id) });
    if (!target) throw new Error("User not found.");
    if (op === "reset") {
      const p = passwordSchema.parse(raw(f, "password"));
      await db.update(t.users).set({ passwordHash: await hashPassword(p), passwordChangedAt: new Date() }).where(eq(t.users.id, id));
      await db.delete(t.sessions).where(eq(t.sessions.userId, id));
      await audit(admin.id, "team.reset-password", { email: target.email });
      return `New password set for ${target.name}. They were signed out everywhere.`;
    }
    if (id === admin.id) throw new Error("You cannot change your own role or access here.");
    if (op === "reset2fa") {
      // for a lost phone: they sign in with the password only, then set it up again
      await db.update(t.users).set({ totpSecretEnc: null, totpPendingEnc: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] }).where(eq(t.users.id, id));
      await db.delete(t.sessions).where(eq(t.sessions.userId, id));
      await audit(admin.id, "team.reset-2fa", { email: target.email });
      return `Two-step sign-in turned off for ${target.name}. They were signed out everywhere.`;
    }
    if (op === "toggle") {
      await db.update(t.users).set({ active: !target.active }).where(eq(t.users.id, id));
      if (target.active) await db.delete(t.sessions).where(eq(t.sessions.userId, id));
      await audit(admin.id, target.active ? "team.deactivate" : "team.activate", { email: target.email });
      return;
    }
    if (op === "role") {
      const role = target.role === "admin" ? "member" : "admin";
      if (role === "member") {
        const others = await db.select({ n: sql<number>`count(*)::int` }).from(t.users)
          .where(and(eq(t.users.role, "admin"), eq(t.users.active, true), ne(t.users.id, id)));
        if ((others[0]?.n ?? 0) === 0) throw new Error("Keep at least one active admin.");
      }
      await db.update(t.users).set({ role }).where(eq(t.users.id, id));
      await audit(admin.id, "team.role", { email: target.email, role });
      return;
    }
    throw new Error("Unknown action.");
  });
}
