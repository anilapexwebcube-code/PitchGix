import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { orderSql, readSort, sortParams } from "@/lib/sort";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isUuid, owned, ownerOf } from "@/lib/scope";
import { byOwner, nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { OwnerCell, OwnerFilter, OwnerInput } from "@/components/owner";
import { COUNT_CAP, countText } from "@/lib/count";
import { PageLinks } from "@/components/page-links";
import { ActionForm, SelectAllBox, SubmitButton } from "@/components/forms";
import { Card, EmptyState, Input, LinkButton, PageHeader, PanelSkeleton, Select, SortTh, StatusBadge, Table, Td, Th, fmtDate, buttonClass } from "@/components/ui";
import { bulkContacts } from "./actions";
import { PersonCard } from "@/components/person-card";

export const metadata = { title: "Contacts" };
const PAGE = 50;
type SP = { q?: string; list?: string; status?: string; tag?: string; page?: string; sort?: string; dir?: string; by?: string };
const SORT = { email: t.contacts.email, domain: t.contacts.domain, status: t.contacts.status, added: t.contacts.createdAt };

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  // a link to another user's list opens that user's contacts
  const listOwner = user.role === "admin" && !sp.by && isUuid(sp.list) ? (await db.select({ id: t.lists.createdBy }).from(t.lists).where(eq(t.lists.id, sp.list)))[0]?.id : null;
  const owners = await ownersFor(user, sp.by ?? listOwner);
  const mine = byOwner(user, owners, t.contacts.createdBy);
  const conds: SQL[] = mine ? [mine] : [];
  if (sp.q?.trim()) {
    const q = `%${sp.q.trim().replace(/[%_]/g, "\\$&")}%`;
    conds.push(or(ilike(t.contacts.email, q), ilike(t.contacts.domain, q), ilike(t.contacts.firstName, q), ilike(t.contacts.lastName, q), ilike(t.contacts.company, q))!);
  }
  if (sp.status && ["active", "unsubscribed", "bounced", "invalid"].includes(sp.status)) conds.push(eq(t.contacts.status, sp.status as "active"));
  if (sp.tag?.trim()) conds.push(sql`${t.contacts.tags} ? ${sp.tag.trim()}`);
  if (sp.list && isUuid(sp.list)) conds.push(sql`EXISTS (SELECT 1 FROM list_contacts lc WHERE lc.contact_id = ${t.contacts.id} AND lc.list_id = ${sp.list})`);
  const where = conds.length ? and(...conds) : undefined;
  const s = readSort("/contacts", sp, Object.keys(SORT), "added");

  const [rows, [{ n }], lists] = await Promise.all([
    db.select().from(t.contacts).where(where).orderBy(orderSql(SORT[s.key as keyof typeof SORT], s.dir), desc(t.contacts.id)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ n: sql<number>`count(*)::int` }).from(db.select({ one: sql`1`.as("one") }).from(t.contacts).where(where).limit(COUNT_CAP + 1).as("c")),
    db.select({ id: t.lists.id, name: t.lists.name, owner: t.users.name }).from(t.lists).leftJoin(t.users, eq(t.users.id, t.lists.createdBy)).where(owned(viewAs(user, owners), ownerOf.lists)).orderBy(t.lists.name).limit(500),
  ]);
  await nameOwners(owners, rows.map((r) => r.createdBy));
  // with everyone's lists, two users may use the same name
  const label = (l: (typeof lists)[number]) => (owners?.all && l.owner && l.owner !== user.name ? `${l.name} (${l.owner})` : l.name);
  const listName = lists.find((l) => l.id === sp.list)?.name;
  const qs = (p: number) => "?" + new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.list ? { list: sp.list } : {}), ...(sp.status ? { status: sp.status } : {}), ...(sp.tag ? { tag: sp.tag } : {}), ...(owners?.param ? { by: owners.param } : {}), ...sortParams(s), page: String(p) });

  return (
    <>
      <Form className="mb-4 flex flex-wrap items-end gap-2" action="/contacts">
        <OwnerInput owners={owners} />
        <Input name="q" defaultValue={sp.q} placeholder="Search email, domain, name…" className="w-72" />
        <Select name="list" defaultValue={sp.list || ""} className="w-48"><option value="">All lists</option>{lists.map((l) => <option key={l.id} value={l.id}>{label(l)}</option>)}</Select>
        <Select name="status" defaultValue={sp.status || ""} className="w-40"><option value="">Any status</option><option value="active">Active</option><option value="unsubscribed">Unsubscribed</option><option value="bounced">Bounced</option><option value="invalid">Invalid</option></Select>
        <Input name="tag" defaultValue={sp.tag} placeholder="Tag" className="w-32" />
        <button className={buttonClass("secondary")}>Filter</button>
        {(sp.q || sp.list || sp.status || sp.tag) && <Link href={`/contacts${owners?.param ? `?by=${owners.param}` : ""}`} className="px-2 text-sm text-slate-500 hover:text-slate-800">Clear</Link>}
      </Form>
      <OwnerFilter owners={owners} path="/contacts" params={{ q: sp.q, list: sp.list, status: sp.status, tag: sp.tag, ...sortParams(s) }} className="mb-4" />
      <Card padded={false} title={listName ? `List: ${listName}` : undefined} description={`${countText(n)} contact${n === 1 ? "" : "s"}`}>
        {rows.length === 0 ? (
          <EmptyState title="No contacts found" description="Import the export from Contact Details Finder, or add contacts one by one."
            action={<LinkButton href="/contacts/import">Import contacts</LinkButton>} />
        ) : (
          <ActionForm action={bulkContacts} confirm={{ title: "Apply to {count} selected contacts?", message: "\"{op}\" will be applied to the {count} selected contacts. Deleted contacts cannot be restored.", confirmLabel: "Apply", dangerOps: ["delete", "suppress"] }}>
            <div className="pgx-bulk flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
              <SelectAllBox />
              <Select name="op" className="h-8 w-48 text-xs" defaultValue="add-to-list">
                <option value="add-to-list">Add to list…</option>
                {sp.list && <option value="remove-from-list">Remove from this list</option>}
                <option value="check-mx">Check mail servers</option>
                <option value="suppress">Add to do-not-contact</option>
                <option value="delete">Delete</option>
              </Select>
              <Select name="listId" className="h-8 w-48 text-xs" defaultValue={sp.list || ""}>
                <option value="">- list -</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{label(l)}</option>)}
              </Select>
              <SubmitButton size="sm" variant="secondary" pendingText="Working…">Apply to selected</SubmitButton>
            </div>
            <Table id="contacts">
              <thead><tr><Th className="w-8" /><SortTh k="email" s={s}>Contact</SortTh><SortTh k="domain" s={s}>Domain</SortTh><SortTh k="status" s={s}>Status</SortTh><Th>Tags</Th><SortTh k="added" s={s} first="desc">Added</SortTh>{owners?.all && <Th>Added by</Th>}</tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <Td><input type="checkbox" name="ids" value={c.id} aria-label={`Select ${c.email}`} /></Td>
                    <Td>
                      <PersonCard kind="contact" id={c.id} name={c.email} href={`/contacts/${c.id}`} className="group block w-fit max-w-full">
                        <span className="block font-medium text-slate-900 group-hover:text-brand-700">{c.email}</span>
                        <span className="block text-xs text-slate-500">{[c.firstName, c.lastName].filter(Boolean).join(" ") || "No name"}{c.company ? ` · ${c.company}` : ""}</span>
                      </PersonCard>
                    </Td>
                    <Td>{c.domain}</Td>
                    <Td><StatusBadge status={c.status} /></Td>
                    <Td className="text-xs text-slate-500">{c.tags.join(", ")}</Td>
                    <Td className="text-xs text-slate-500">{fmtDate(c.createdAt)}</Td>
                    <OwnerCell owners={owners} id={c.createdBy} />
                  </tr>
                ))}
              </tbody>
            </Table>
          </ActionForm>
        )}
        <PageLinks page={page} per={PAGE} n={n} shown={rows.length} href={qs} />
      </Card>
    </>
  );
}

export default function ContactsPage({ searchParams }: PageProps<"/contacts">) {
  return (
    <>
      <PageHeader title="Contacts" description="Everyone you can email. Duplicates are merged by email address."
        actions={<><LinkButton variant="secondary" href="/contacts/new">Add contact</LinkButton><LinkButton href="/contacts/import">Import CSV / Excel</LinkButton></>} />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
