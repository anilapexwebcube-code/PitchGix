import { Suspense } from "react";
import { desc, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Badge, Card, Check, Field, Input, PageHeader, PanelSkeleton, Select, Table, Td, Th, fmtDate } from "@/components/ui";
import { TOOLS, type ToolGroup } from "@/lib/tools";
import Link from "next/link";
import { ScrollToHash } from "../settings/scroll-to-hash";
import { addMember, createTeam, deleteTeam, setMemberTeam, updateMember, updateTeam } from "./actions";

const STATUS = { live: null, building: "Being built", planned: "Planned" } as const;

/** Tool checkboxes, grouped (Outreach, GMB). */
function ToolChecks({ selected }: { selected: readonly string[] }) {
  const groups = [...new Set(TOOLS.map((x) => x.group))] as ToolGroup[];
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      {groups.map((g) => (
        <fieldset key={g} className="space-y-3">
          <legend className="mb-2 text-xs font-semibold text-slate-500">{g}</legend>
          {TOOLS.filter((x) => x.group === g).map((x) => (
            <Check key={x.key} name="tools" value={x.key} defaultChecked={selected.includes(x.key)}
              label={<>{x.label}{STATUS[x.status] && <span className="ml-2 align-middle"><Badge tone="amber">{STATUS[x.status]}</Badge></span>}</>}
              description={x.description} />
          ))}
        </fieldset>
      ))}
    </div>
  );
}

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
  const teams = await db.select().from(t.teams).orderBy(sql`lower(${t.teams.name})`);
  const members = (id: string) => users.filter((u) => u.teamId === id).length;
  const teamOptions = teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>);
  const log = await db.select().from(t.auditLog).orderBy(desc(t.auditLog.createdAt)).limit(50);
  const enquiries = await db.select().from(t.contactEnquiries).orderBy(desc(t.contactEnquiries.createdAt)).limit(50);
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  return (
    <div className="space-y-6">
      <Card title="Members" padded={false}>
        <Table>
          <thead><tr><Th>Name</Th><Th>Role</Th><Th>Team</Th><Th>Status</Th><Th>Two-step</Th><Th>Last sign-in</Th><Th>Actions</Th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <Td><p className="font-medium text-slate-900">{u.name}{u.id === me.id && <span className="text-slate-400"> (you)</span>}</p><p className="text-xs text-slate-500">{u.email}</p></Td>
                <Td><Badge tone={u.role === "admin" ? "violet" : "gray"}>{u.role}</Badge></Td>
                <Td>
                  <ActionForm key={u.teamId ?? "none"} action={setMemberTeam} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={u.id} />
                    <Select name="teamId" defaultValue={u.teamId ?? ""} aria-label={`Team for ${u.name}`} className="h-8 w-36 text-sm">
                      <option value="">No team</option>{teamOptions}
                    </Select>
                    <SubmitButton size="sm" variant="secondary">Save</SubmitButton>
                  </ActionForm>
                  {u.role === "admin"
                    ? <p className="mt-1 text-xs text-slate-500">Admin: sees every tool</p>
                    : !u.teamId && <p className="mt-1 text-xs text-amber-700">No tools until a team is picked</p>}
                </Td>
                <Td><Badge tone={u.active ? "green" : "gray"}>{u.active ? "active" : "disabled"}</Badge></Td>
                <Td><Badge tone={u.totpEnabledAt ? "green" : "amber"}>{u.totpEnabledAt ? "on" : "off"}</Badge></Td>
                <Td className="text-xs">{fmtDate(u.lastLoginAt)}</Td>
                <Td>
                  {u.id !== me.id && (
                    <div className="flex flex-wrap gap-2">
                      <InlineAction action={updateMember} fields={{ id: u.id, op: "role" }} label={u.role === "admin" ? "Make member" : "Make admin"}
                        confirm={u.role === "admin"
                          ? { title: `Make ${u.name} a member?`, message: "They lose access to Team and Settings, and see only their team's tools.", confirmLabel: "Make member", tone: "danger" }
                          : { title: `Make ${u.name} an admin?`, message: "Admins see every tool, can add and remove team members, and change settings and OAuth credentials.", confirmLabel: "Make admin", tone: "primary" }} />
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
      <div id="enquiries" className="scroll-mt-20">
      <ScrollToHash />
      <Card title="Contact enquiries" description="The latest messages sent from the public Contact Us page." padded={false}>
        {enquiries.length ? (
          <ul className="divide-y divide-line">
            {enquiries.map((enquiry) => (
              <li key={enquiry.id} className="space-y-2 px-5 py-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-medium text-slate-900">{enquiry.name}</span>
                  <a href={`mailto:${enquiry.email}`} className="text-sm text-brand-700 underline">{enquiry.email}</a>
                  <span className="text-xs text-slate-500">{fmtDate(enquiry.createdAt)}</span>
                  <Badge tone="violet">{enquiry.type}</Badge>
                </div>
                <p className="text-sm font-medium text-slate-800">{enquiry.subject}</p>
                <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{enquiry.message}</p>
              </li>
            ))}
          </ul>
        ) : <p className="px-5 py-6 text-sm text-slate-500">There are no contact enquiries yet.</p>}
      </Card>
      </div>
      <Card title="Add a team member">
        <ActionForm action={addMember} resetOnSuccess className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-6 sm:items-end">
          <Field label="Name"><Input name="name" required /></Field>
          <Field label="Email"><Input name="email" type="email" required /></Field>
          <Field label="Role"><Select name="role" defaultValue="member"><option value="member">Member</option><option value="admin">Admin</option></Select></Field>
          <Field label="Team"><Select name="teamId" defaultValue={teams[0]?.id ?? ""}><option value="">No team</option>{teamOptions}</Select></Field>
          <Field label="Temporary password"><Input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
          <SubmitButton>Add member</SubmitButton>
        </ActionForm>
        <p className="mt-3 text-xs text-slate-500">Members see only the tools of their team. Admins see every tool and can also change settings and the team.</p>
      </Card>
      <Card title="Teams and tool access" description="Each member sees only the tools ticked for their team. A change applies the next time they load a page.">
        <div className="space-y-4">
          {teams.length === 0 && <p className="text-sm text-slate-500">No teams yet. Create one below.</p>}
          {teams.map((team) => {
            const n = members(team.id);
            return (
              <details key={team.id} className="rounded-xl border border-slate-200 p-4 open:pb-5">
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-slate-900">{team.name}</span>
                  <Badge tone="gray">{n} {n === 1 ? "person" : "people"}</Badge>
                  <span className="text-xs text-slate-500">{team.tools.length === 0 ? "No tools" : TOOLS.filter((x) => team.tools.includes(x.key)).map((x) => x.label).join(", ")}</span>
                </summary>
                <ActionForm key={`${team.name}|${team.tools.join()}`} action={updateTeam} className="mt-4 space-y-4">
                  <input type="hidden" name="id" value={team.id} />
                  <Field label="Team name" className="max-w-xs"><Input name="name" defaultValue={team.name} required maxLength={40} /></Field>
                  <ToolChecks selected={team.tools} />
                  <SubmitButton>Save team</SubmitButton>
                </ActionForm>
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <InlineAction action={deleteTeam} fields={{ id: team.id }} label="Delete team" variant="ghost"
                    confirm={{ title: `Delete the ${team.name} team?`, message: n > 0 ? `It still has ${n} ${n === 1 ? "person" : "people"}. Move them to another team first.` : "This cannot be undone.", confirmLabel: "Delete team", tone: "danger" }} />
                </div>
              </details>
            );
          })}
        </div>
        <details className="mt-5 rounded-xl border border-dashed border-slate-300 p-4">
          <summary className="cursor-pointer text-sm font-medium text-brand-700">Create a team</summary>
          <ActionForm action={createTeam} resetOnSuccess className="mt-4 space-y-4">
            <Field label="Team name" className="max-w-xs"><Input name="name" required maxLength={40} placeholder="e.g. GMB" /></Field>
            <ToolChecks selected={[]} />
            <SubmitButton>Create team</SubmitButton>
          </ActionForm>
        </details>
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
      <PageHeader title="Team" description="Who can use PitchGix, which tools each team sees, and what changed recently." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>
    </>
  );
}
