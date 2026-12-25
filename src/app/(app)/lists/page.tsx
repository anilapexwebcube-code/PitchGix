import { Suspense } from "react";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireTool } from "@/lib/auth";
import { isAdmin } from "@/lib/scope";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { OwnerCell } from "@/components/owner";
import { LIST_MAX, ListBar, emptyFor, likeOf, readQ } from "@/components/list-bar";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Card, EmptyState, Field, Input, PageHeader, PanelSkeleton, SortTh, Table, Td, Th, fmtDate } from "@/components/ui";
import { createList, deleteList } from "../contacts/actions";

export const metadata = { title: "Lists" };
type SP = { sort?: string; dir?: string; by?: string; q?: string };
type Row = { id: string; name: string; description: string; created_at: Date; total: number; active: number; created_by: string | null };
const GET = { name: (l: Row) => l.name, contacts: (l: Row) => l.total, emailable: (l: Row) => l.active, created: (l: Row) => new Date(l.created_at) };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const s = readSort("/lists", sp, Object.keys(GET), "created");
  const owners = await ownersFor(user, sp.by), v = viewAs(user, owners), q = readQ(sp.q);
  const found = (await db.execute<Row>(sql`
    SELECT l.id, l.name, l.description, l.created_at, l.created_by, n.total, n.active
    FROM (SELECT * FROM lists WHERE ${isAdmin(v) ? sql`true` : sql`created_by = ${v.id}`} ${q ? sql`AND name ILIKE ${likeOf(q)}` : sql``} ORDER BY created_at DESC LIMIT ${LIST_MAX + 1}) l
    CROSS JOIN LATERAL (SELECT count(*)::int AS total, count(*) FILTER (WHERE c.status = 'active')::int AS active
      FROM list_contacts lc JOIN contacts c ON c.id = lc.contact_id WHERE lc.list_id = l.id) n
    ORDER BY l.created_at DESC`)).rows;
  const all = found.slice(0, LIST_MAX);
  await nameOwners(owners, all.map((l) => l.created_by));
  const rows = sortRows(all, GET[s.key as keyof typeof GET], s.dir);
  return (
    <div className="space-y-6">
      <Card padded={false}>
        <ListBar owners={owners} path="/lists" params={sortParams(s)} q={q} shown={found.length} className="border-b border-line px-5 py-3" />
        {rows.length === 0 ? <EmptyState title="No lists yet" description="Lists group contacts for a campaign - e.g. one list per niche or per finder export." {...emptyFor(owners, q, "lists")} /> : (
          <Table id="lists">
            <thead><tr><SortTh k="name" s={s}>List</SortTh><SortTh k="contacts" s={s} first="desc" className="text-right">Contacts</SortTh><SortTh k="emailable" s={s} first="desc" className="text-right">Emailable</SortTh><SortTh k="created" s={s} first="desc">Created</SortTh>{owners?.all && <Th>Added by</Th>}<Th /></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <Td><Link href={`/contacts?list=${l.id}`} className="font-medium text-slate-900 hover:text-brand-700">{l.name}</Link>{l.description && <p className="text-xs text-slate-500">{l.description}</p>}</Td>
                  <Td className="text-right tabular-nums">{l.total}</Td>
                  <Td className="text-right tabular-nums">{l.active}</Td>
                  <Td className="text-xs text-slate-500">{fmtDate(l.created_at)}</Td>
                  <OwnerCell owners={owners} id={l.created_by} />
                  <Td className="text-right"><InlineAction action={deleteList} fields={{ id: l.id }} label="Delete" variant="danger" confirm={{ title: `Delete the list "${l.name}"?`, message: "Only the list is deleted; its contacts stay in Contacts.", confirmLabel: "Delete list", tone: "danger" }} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card title="New list">
        <ActionForm action={createList} resetOnSuccess className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
          <Field label="Name"><Input name="name" required placeholder="e.g. Tech blogs - Dec" /></Field>
          <Field label="Description (optional)"><Input name="description" /></Field>
          <SubmitButton>Create list</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}

export default function ListsPage({ searchParams }: PageProps<"/lists">) {
  return (
    <>
      <PageHeader title="Lists" description="Groups of contacts. A campaign sends to one or more lists." />
      <Suspense fallback={<PanelSkeleton />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
