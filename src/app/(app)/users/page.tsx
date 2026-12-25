// Admins only: every user in one table, found by name, role, team or waiting work. A name opens everything that user has.
import { Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { USERS_PAGE, USER_SORTS, listUsers, type UserRow } from "@/lib/users/list";
import { readSort, sortParams } from "@/lib/sort";
import { Initials } from "@/components/owner";
import { readQ } from "@/components/list-bar";
import { PageLinks } from "@/components/page-links";
import { Icon } from "@/components/icons";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, PanelSkeleton, Select, SortTh, Table, Td, buttonClass } from "@/components/ui";
import { dayText } from "@/components/gmb/business-parts";
import { PersonCard } from "@/components/person-card";

export const metadata = { title: "Users" };
type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: unknown) => (typeof v === "string" ? v : "");

/** A number the background count has not reached yet shows as a dash. */
const Num = ({ n }: { n: number | null }) => <span className={n ? "font-medium text-slate-900" : "text-slate-400"}>{n == null ? "–" : n.toLocaleString("en-US")}</span>;

function Row({ u, me }: { u: UserRow; me: string }) {
  return (
    <tr className="hover:bg-surface-2">
      <Td>
        <PersonCard kind="user" id={u.id} name={u.name} href={`/users/${u.id}`} className="group flex min-w-44 max-w-60 items-center gap-3">
          <Initials name={u.name} size={34} />
          <span className="min-w-0"><span className="block truncate font-semibold text-slate-900 group-hover:text-brand-700">{u.name}{u.id === me && <span className="font-normal text-slate-500"> (you)</span>}</span><span title={u.email} className="block truncate text-xs text-slate-500">{u.email}</span></span>
        </PersonCard>
      </Td>
      <Td><span className="flex flex-wrap items-center gap-1.5"><Badge tone={u.role === "admin" ? "violet" : "gray"}>{u.role === "admin" ? "Admin" : "Member"}</Badge>{!u.active && <Badge tone="amber">Disabled</Badge>}</span><span className="mt-1 block whitespace-nowrap text-xs text-slate-500">{u.team ?? (u.role === "admin" ? "Every tool" : "No team")}</span></Td>
      <Td className="text-right tabular-nums"><Num n={u.businesses} /></Td>
      <Td className="text-right tabular-nums"><Num n={u.checks} /></Td>
      <Td className="text-right tabular-nums"><Num n={u.contacts} /></Td>
      <Td className="text-right tabular-nums"><Num n={u.campaigns} /></Td>
      <Td className="text-right tabular-nums">{u.waiting ? <Badge tone="amber">{u.waiting.toLocaleString("en-US")}</Badge> : <Num n={u.waiting} />}</Td>
      <Td className="whitespace-nowrap text-xs text-slate-600">{u.last_active_at ? dayText(new Date(u.last_active_at)) : "Never"}</Td>
    </tr>
  );
}

async function List({ searchParams }: { searchParams: Search }) {
  const me = await requireAdmin(), sp = await searchParams;
  const q = readQ(sp.q), role = one(sp.role), status = one(sp.status), team = one(sp.team), waiting = sp.waiting === "1";
  const s = readSort("/users", sp, USER_SORTS, "active");
  const page = Math.min(100_000, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const [{ rows, total, all }, teams] = await Promise.all([
    listUsers(me, { q, role, status, team, waiting, sort: s.key as (typeof USER_SORTS)[number], dir: s.dir, page }),
    db.select({ id: t.teams.id, name: t.teams.name }).from(t.teams).orderBy(sql`lower(${t.teams.name})`).limit(500),
  ]);
  const kept = { q, role, status, team, waiting: waiting ? "1" : "", ...sortParams(s) };
  const href = (p: number) => `/users?${new URLSearchParams(Object.entries({ ...kept, page: p > 1 ? String(p) : "" }).filter(([, v]) => v))}`;
  const filtered = !!(q || role || status || team || waiting);
  return (
    <div className="space-y-4">
      <Form action="/users" role="search" className="flex flex-wrap items-center gap-2">
        {Object.entries(sortParams(s)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <Input name="q" type="search" key={`q${q}`} defaultValue={q} maxLength={100} placeholder="Name or email…" aria-label="Search users" className="w-64 min-w-0 flex-1 sm:flex-none" />
        <Select name="role" key={`r${role}`} defaultValue={role} aria-label="Role" className="w-36"><option value="">Any role</option><option value="admin">Admins</option><option value="member">Members</option></Select>
        <Select name="team" key={`t${team}`} defaultValue={team} aria-label="Team" className="w-40"><option value="">Any team</option><option value="none">No team</option>{teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        <Select name="status" key={`s${status}`} defaultValue={status} aria-label="Status" className="w-36"><option value="">Any status</option><option value="active">Active</option><option value="disabled">Disabled</option></Select>
        <Select name="waiting" key={`w${waiting}`} defaultValue={waiting ? "1" : ""} aria-label="Waiting work" className="w-44"><option value="">Any work</option><option value="1">With waiting work</option></Select>
        <button className={buttonClass("secondary")}>Apply</button>
        {filtered && <Link href="/users" className="text-sm font-medium text-brand-700 hover:underline">Clear</Link>}
      </Form>
      <p className="text-sm text-slate-600">{filtered ? `${total.toLocaleString("en-US")} of ${all.toLocaleString("en-US")} users` : `${all.toLocaleString("en-US")} ${all === 1 ? "user" : "users"}`}. Open one to see everything they have.</p>
      <Card padded={false}>
        {rows.length ? (
          <>
            <Table id="users">
              <thead><tr>
                <SortTh k="name" s={s}>User</SortTh><SortTh k="role" s={s}>Role</SortTh>
                <SortTh k="businesses" s={s} first="desc" className="text-right">Businesses</SortTh><SortTh k="checks" s={s} first="desc" className="w-28 whitespace-normal! text-right leading-4">Audits and scans</SortTh>
                <SortTh k="contacts" s={s} first="desc" className="text-right">Contacts</SortTh><SortTh k="campaigns" s={s} first="desc" className="text-right">Campaigns</SortTh>
                <SortTh k="waiting" s={s} first="desc" className="text-right">Waiting</SortTh><SortTh k="active" s={s} first="desc" className="pr-10">Last active</SortTh>
              </tr></thead>
              <tbody>{rows.map((u) => <Row key={u.id} u={u} me={me.id} />)}</tbody>
            </Table>
            <PageLinks page={page} per={USERS_PAGE} n={total} shown={rows.length} href={href} />
          </>
        ) : <EmptyState title="No user matches" description="Try another name or fewer filters." action={<LinkButton href="/users" variant="secondary">Show every user</LinkButton>} />}
      </Card>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/users">) {
  return (
    <>
      <PageHeader title="Users" description="Everyone who uses PitchGix, what they have and what waits for them. Only admins see this page."
        actions={<LinkButton href="/team" variant="secondary"><Icon name="team" size={16} /> Team and access</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={10} />}><List searchParams={searchParams as Search} /></Suspense>
    </>
  );
}
