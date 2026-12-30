"use server";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/db";
import { audit, hashPassword, passwordSchema, requireAdmin } from "@/lib/auth";
import { run, str } from "@/lib/action";
import { revokeTokens } from "@/lib/api-tokens";
import { releasePayer } from "@/lib/link-building/credit-orders";
import { allowLinkDownload } from "@/lib/link-building/csv-access";
import type { ActionResult } from "@/components/forms";
import { TOOL_KEYS } from "@/lib/tools";

const raw = (f: FormData, k: string) => String(f.get(k) ?? "");

/** The team id from a form ("" = no team), checked to exist. */
async function teamIdFrom(f: FormData): Promise<string | null> {
  const id = str(f, "teamId");
  if (!id) return null;
  if (!z.uuid().safeParse(id).success) throw new Error("Pick a team.");
  const [team] = await db.select().from(t.teams).where(eq(t.teams.id, id)).limit(1);
  if (!team) throw new Error("That team no longer exists.");
  return team.id;
}

const teamSchema = z.object({
  name: z.string().trim().min(2, "Enter a team name").max(40, "Use at most 40 characters"),
  tools: z.array(z.string()).transform((a) => TOOL_KEYS.filter((k) => a.includes(k))),
});

export async function createTeam(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  return run(async () => {
    const v = teamSchema.parse({ name: str(f, "name"), tools: f.getAll("tools").map(String) });
    await db.insert(t.teams).values({ name: v.name, tools: v.tools });
    await audit(admin.id, "team.create", { team: v.name, tools: v.tools });
    return `Team "${v.name}" created. Add people to it from the members list.`;
  });
}

export async function updateTeam(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  return run(async () => {
    const [team] = await db.select().from(t.teams).where(eq(t.teams.id, z.uuid().parse(str(f, "id")))).limit(1);
    if (!team) throw new Error("That team no longer exists.");
    const v = teamSchema.parse({ name: str(f, "name"), tools: f.getAll("tools").map(String) });
    await db.update(t.teams).set({ name: v.name, tools: v.tools }).where(eq(t.teams.id, team.id));
    await audit(admin.id, "team.update", { team: v.name, tools: v.tools });
    return `Saved. Members of ${v.name} see these tools the next time a page loads.`;
  });
}

const NO_CARD = " Their saved card no longer pays for credits; someone else has to set up the payments on the Credits page.";
export async function deleteTeam(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  return run(async () => {
    const [team] = await db.select().from(t.teams).where(eq(t.teams.id, z.uuid().parse(str(f, "id")))).limit(1);
    if (!team) throw new Error("That team no longer exists.");
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(t.users).where(eq(t.users.teamId, team.id));
    const n = r?.n ?? 0;
    if (n > 0) throw new Error(`Move the ${n} ${n === 1 ? "person" : "people"} in ${team.name} to another team first.`);
    const paid = await db.query.creditAccounts.findFirst({ where: eq(t.creditAccounts.teamId, team.id) });
    if (paid?.package?.price && (paid.renews || (paid.paidUntil && paid.paidUntil > new Date()))) throw new Error(`${team.name} pays for the ${paid.package.name} package. Cancel it on the Credits page, and delete the team once it has ended.`);
    if (paid) await db.update(t.creditAccounts).set({ payerId: null, card: null, customer: null, renews: false, auto: { ...paid.auto, on: false } }).where(eq(t.creditAccounts.id, paid.id));
    await db.delete(t.teams).where(eq(t.teams.id, team.id));
    await audit(admin.id, "team.delete", { team: team.name });
    return `Team "${team.name}" deleted.`;
  });
}

export async function setMemberTeam(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  return run(async () => {
    const target = await db.query.users.findFirst({ where: eq(t.users.id, z.uuid().parse(str(f, "id"))) });
    if (!target) throw new Error("User not found.");
    const teamId = await teamIdFrom(f);
    await db.update(t.users).set({ teamId }).where(eq(t.users.id, target.id));
    await audit(admin.id, "team.member-team", { email: target.email, teamId });
    return `${target.name}'s team changed.${(await releasePayer(target.id)) ? NO_CARD : ""}`;
  });
}

export async function addMember(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  return run(async () => {
    const v = z.object({
      name: z.string().min(2, "Enter a name"),
      email: z.email("Enter a valid email"),
      role: z.enum(["admin", "member"]),
      password: passwordSchema,
    }).parse({ name: str(f, "name"), email: str(f, "email").toLowerCase(), role: str(f, "role"), password: raw(f, "password") });
    const teamId = await teamIdFrom(f);
    if (v.role === "member" && !teamId) throw new Error("Pick a team, so the new member can see their tools.");
    const exists = await db.query.users.findFirst({ where: eq(sql`lower(${t.users.email})`, v.email) });
    if (exists) throw new Error("A user with this email already exists.");
    await db.insert(t.users).values({ name: v.name, email: v.email, role: v.role, teamId, passwordHash: await hashPassword(v.password), passwordChangedAt: new Date() });
    await audit(admin.id, "team.add", { email: v.email, role: v.role, teamId });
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
      await revokeTokens(id);
      await audit(admin.id, "team.reset-password", { email: target.email });
      return `New password set for ${target.name}. They were signed out everywhere.`;
    }
    if (id === admin.id) throw new Error("You cannot change your own role or access here.");
    if (op === "reset2fa") {
      // for a lost phone: they sign in with the password only, then set it up again
      await db.update(t.users).set({ totpSecretEnc: null, totpPendingEnc: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] }).where(eq(t.users.id, id));
      await db.delete(t.sessions).where(eq(t.sessions.userId, id));
      await revokeTokens(id);
      await audit(admin.id, "team.reset-2fa", { email: target.email });
      return `Two-step sign-in turned off for ${target.name}. They were signed out everywhere.`;
    }
    if (op === "links-csv") {
      const allowed = str(f, "allow") === "yes";
      await allowLinkDownload(target.id, allowed);
      await audit(admin.id, "team.links-csv", { email: target.email, allowed });
      return allowed ? `${target.name} can now download their links as CSV.` : `${target.name} can no longer download their links as CSV.`;
    }
    if (op === "toggle") {
      await db.update(t.users).set({ active: !target.active }).where(eq(t.users.id, id));
      if (target.active) {
        await db.delete(t.sessions).where(eq(t.sessions.userId, id));
        await revokeTokens(id);
      }
      await audit(admin.id, target.active ? "team.deactivate" : "team.activate", { email: target.email });
      return (await releasePayer(id)) ? `${target.name} is disabled.${NO_CARD}` : undefined;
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
      return (await releasePayer(id)) ? `${target.name} is a member now.${NO_CARD}` : undefined;
    }
    throw new Error("Unknown action.");
  });
}
