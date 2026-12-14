import { Suspense } from "react";
import { desc } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Badge, Card, Field, Input, PageHeader, PanelSkeleton, Select, Table, Td, Th, fmtDate } from "@/components/ui";
import Link from "next/link";
import { addMember, updateMember } from "./actions";

export const metadata = { title: "Team" };

async function Body() {
  const me = await requireUser();
  const own = (
    <Card title="Your account">
      <p className="text-sm text-slate-600">Change your password, turn on two-step sign-in and see your signed-in devices on <Link href="/account" className="font-medium text-brand-700 underline">Account security</Link>.</p>
    </Card>
  );
  if (me.role !== "admin") return own;

  const users = await db.select().from(t.users).orderBy(t.users.createdAt);
  const log = await db.select().from(t.auditLog).orderBy(desc(t.auditLog.createdAt)).limit(50);
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  return (
    <div className="space-y-6">
      <Card title="Members" padded={false}>
        <Table>
          <thead><tr><Th>Name</Th><Th>Role</Th><Th>Status</Th><Th>Two-step</Th><Th>Last sign-in</Th><Th>Actions</Th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <Td><p className="font-medium text-slate-900">{u.name}{u.id === me.id && <span className="text-slate-400"> (you)</span>}</p><p className="text-xs text-slate-500">{u.email}</p></Td>
                <Td><Badge tone={u.role === "admin" ? "violet" : "gray"}>{u.role}</Badge></Td>
                <Td><Badge tone={u.active ? "green" : "gray"}>{u.active ? "active" : "disabled"}</Badge></Td>
                <Td><Badge tone={u.totpEnabledAt ? "green" : "amber"}>{u.totpEnabledAt ? "on" : "off"}</Badge></Td>
                <Td className="text-xs">{fmtDate(u.lastLoginAt)}</Td>
                <Td>
                  {u.id !== me.id && (
                    <div className="flex flex-wrap gap-2">
                      <InlineAction action={updateMember} fields={{ id: u.id, op: "role" }} label={u.role === "admin" ? "Make member" : "Make admin"}
                        confirm={u.role === "admin"
                          ? { title: `Make ${u.name} a member?`, message: "They lose access to Team and Settings.", confirmLabel: "Make member", tone: "danger" }
                          : { title: `Make ${u.name} an admin?`, message: "Admins can add and remove team members, change settings and OAuth credentials.", confirmLabel: "Make admin", tone: "primary" }} />
                      <InlineAction action={updateMember} fields={{ id: u.id, op: "toggle" }} label={u.active ? "Disable" : "Enable"} variant={u.active ? "danger" : "secondary"}
                        confirm={u.active ? { title: `Disable ${u.name}?`, message: "They are signed out at once and cannot sign in until enabled again.", confirmLabel: "Disable", tone: "danger" } : undefined} />
                      {u.totpEnabledAt && <InlineAction action={updateMember} fields={{ id: u.id, op: "reset2fa" }} label="Reset 2FA" variant="ghost"
                        confirm={{ title: `Reset two-step sign-in for ${u.name}?`, message: "Only for a lost phone. They are signed out and can sign in with just the password until they set it up again. Confirm it is really them first (call them).", confirmLabel: "Reset 2FA", tone: "danger" }} />}
                    </div>
                  )}
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer text-slate-500">Set a new password</summary>
                    <ActionForm action={updateMember} resetOnSuccess className="mt-2 flex items-end gap-2"
                      confirm={{ title: `Set a new password for ${u.name}?`, message: "Their old password stops working and they are signed out everywhere.", confirmLabel: "Set password", tone: "danger" }}>
                      <input type="hidden" name="id" value={u.id} /><input type="hidden" name="op" value="reset" />
                      <Input name="password" type="password" placeholder="New password (12+ chars)" autoComplete="new-password" className="w-56" />
                      <SubmitButton size="sm" variant="secondary">Set</SubmitButton>
                    </ActionForm>
                  </details>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card title="Add a team member">
        <ActionForm action={addMember} resetOnSuccess className="grid gap-4 sm:grid-cols-5 sm:items-end">
          <Field label="Name"><Input name="name" required /></Field>
          <Field label="Email"><Input name="email" type="email" required /></Field>
          <Field label="Role"><Select name="role" defaultValue="member"><option value="member">Member</option><option value="admin">Admin</option></Select></Field>
          <Field label="Temporary password"><Input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
          <SubmitButton>Add member</SubmitButton>
        </ActionForm>
        <p className="mt-3 text-xs text-slate-500">Members can run campaigns, import contacts and manage mailboxes. Admins can also change settings and the team.</p>
      </Card>
      {own}
      <Card title="Audit log" description="The last 50 sign-ins, failed sign-ins and account or configuration changes." padded={false}>
        <ul className="divide-y divide-slate-100 text-sm">
          {log.map((l) => (
            <li key={l.id} className="flex gap-3 px-5 py-2">
              <span className="w-28 shrink-0 text-xs tabular-nums text-slate-400">{fmtDate(l.createdAt)}</span>
              <span className="w-32 shrink-0 truncate text-slate-700">{l.userId ? nameOf.get(l.userId) ?? "-" : "system"}</span>
              <code className={l.action.includes("failed") ? "text-xs font-semibold text-red-600" : "text-xs text-slate-600"}>{l.action}</code>
              {l.details != null && <span className="truncate text-xs text-slate-500">{JSON.stringify(l.details)}</span>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function TeamPage() {
  return (
    <>
      <PageHeader title="Team" description="Who can use the tool, and what changed recently." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>
    </>
  );
}
