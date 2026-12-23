import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, ilike, sql, type SQL } from "drizzle-orm";
import { orderSql, readSort, sortParams } from "@/lib/sort";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isAdmin } from "@/lib/scope";
import { blockedBy, suppressionVisibleTo } from "@/lib/suppression";
import { ownersFrom } from "@/lib/owners";
import { Initials, OwnerFilter, OwnerInput } from "@/components/owner";
import { ActionForm, SelectAllBox, SubmitButton } from "@/components/forms";
import { Badge, Card, EmptyState, Field, Input, PageHeader, PanelSkeleton, Select, SortTh, Table, Td, Textarea, Th, buttonClass, fmtDate } from "@/components/ui";
import { addSuppressions, removeSuppressions } from "./actions";

export const metadata = { title: "Do-not-contact" };
const PAGE = 100;
type SP = { q?: string; reason?: string; page?: string; sort?: string; dir?: string; by?: string };
const SORT = { value: t.suppressions.value, reason: t.suppressions.reason, note: t.suppressions.note, added: t.suppressions.createdAt };
const TONE = { unsubscribed: "amber", bounced: "red", manual: "gray", complaint: "red" } as const;

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  // a member sees the entries that match their own contacts; an admin sees all
  const visible = suppressionVisibleTo(user);
  const conds: SQL[] = visible ? [visible] : [];
  if (sp.q?.trim()) conds.push(ilike(t.suppressions.value, `%${sp.q.trim().replace(/[%_]/g, "\\$&")}%`));
  if (sp.reason && sp.reason in TONE) conds.push(eq(t.suppressions.reason, sp.reason as "manual"));
  // an admin: who blocked each entry by hand
  const owners = isAdmin(user) ? ownersFrom(user, sp.by, (await db.execute<{ id: string; name: string | null; n: number }>(sql`
    SELECT b.user_id AS id, u.name, count(*)::int AS n FROM ${blockedBy} b JOIN users u ON u.id = b.user_id GROUP BY b.user_id, u.name`)).rows) : null;
  if (owners?.by) conds.push(sql`${t.suppressions.id} IN (SELECT b.id FROM ${blockedBy} b WHERE b.user_id = ${owners.by})`);
  const where = conds.length ? and(...conds) : undefined;
  const s = readSort("/suppression", sp, Object.keys(SORT), "added");
  const everything = owners ? await db.$count(t.suppressions) : 0;
  const [rows, [{ n }], counts] = await Promise.all([
    db.select().from(t.suppressions).where(where).orderBy(orderSql(SORT[s.key as keyof typeof SORT], s.dir), desc(t.suppressions.id)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ n: sql<number>`count(*)::int` }).from(t.suppressions).where(where),
    db.select({ reason: t.suppressions.reason, n: sql<number>`count(*)::int` }).from(t.suppressions).where(visible).groupBy(t.suppressions.reason),
  ]);
  const adders = new Map(owners && rows.length
    ? (await db.execute<{ id: string; user_id: string | null }>(sql`SELECT b.id, b.user_id FROM ${blockedBy} b WHERE b.id IN (${sql.join(rows.map((r) => sql`${r.id}`), sql`, `)})`)).rows.map((r) => [r.id, r.user_id])
    : []);
  const qs = (p: number) => "?" + new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.reason ? { reason: sp.reason } : {}), ...(owners?.param ? { by: owners.param } : {}), ...sortParams(s), page: String(p) });

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <div className="xl:col-span-2">
        <Form className="mb-4 flex flex-wrap items-end gap-2" action="/suppression">
          <OwnerInput owners={owners} />
          <Input name="q" defaultValue={sp.q} placeholder="Search email or domain…" className="w-72" />
          <Select name="reason" defaultValue={sp.reason || ""} className="w-44">
            <option value="">Any reason</option>
            {Object.keys(TONE).map((r) => <option key={r} value={r}>{r} ({counts.find((c) => c.reason === r)?.n ?? 0})</option>)}
          </Select>
          <button className={buttonClass("secondary")}>Filter</button>
          {(sp.q || sp.reason) && <Link href={`/suppression${owners?.param ? `?by=${owners.param}` : ""}`} className="px-2 text-sm text-slate-500 hover:text-slate-800">Clear</Link>}
        </Form>
        <OwnerFilter owners={owners} path="/suppression" params={{ q: sp.q, reason: sp.reason, ...sortParams(s) }} label="Blocked by" allLabel="All entries" total={everything} className="mb-4" />
        <Card padded={false} description={`${n} entr${n === 1 ? "y" : "ies"}`}>
          {rows.length === 0 ? (
            <EmptyState title="Nothing here" description="Unsubscribes and hard bounces are added automatically. You can also block emails or whole domains yourself." />
          ) : (
            <ActionForm action={removeSuppressions} confirm={{ title: "Remove {count} entries from do-not-contact?", message: "Those addresses and domains can be emailed again by campaigns. Only do this if you are sure they want to hear from you.", confirmLabel: "Remove", tone: "danger" }}>
              <div className="pgx-bulk flex items-center gap-3 border-b border-slate-100 px-4 py-3">
                <SelectAllBox />
                <SubmitButton size="sm" variant="secondary" pendingText="Removing…">Remove selected</SubmitButton>
              </div>
              <Table id="suppression">
                <thead><tr><Th className="w-8" /><SortTh k="value" s={s}>Email / domain</SortTh><SortTh k="reason" s={s}>Reason</SortTh><SortTh k="note" s={s}>Note</SortTh><SortTh k="added" s={s} first="desc">Added</SortTh>{owners && <Th>Blocked by</Th>}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <Td><input type="checkbox" name="ids" value={r.id} aria-label={`Select ${r.value}`} /></Td>
                      <Td className="font-medium text-slate-900">{r.kind === "domain" && <span className="mr-1 text-xs font-normal text-slate-500">domain</span>}{r.value}</Td>
                      <Td><Badge tone={TONE[r.reason]}>{r.reason}</Badge></Td>
                      <Td className="text-xs text-slate-500"><span className="block max-w-xs truncate" title={r.note}>{r.note || "-"}</span></Td>
                      <Td className="text-xs text-slate-500">{fmtDate(r.createdAt)}</Td>
                      {owners && <Td className="whitespace-nowrap text-xs">{adders.get(r.id)
                        ? <span className="flex items-center gap-2 font-medium text-slate-700"><Initials name={owners.nameOf(adders.get(r.id))} />{owners.nameOf(adders.get(r.id))}</span>
                        : <span className="text-slate-500">{r.reason === "manual" ? "Not recorded" : "Automatic"}</span>}</Td>}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </ActionForm>
          )}
          {n > PAGE && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
              <span className="text-slate-500">Page {page} of {Math.ceil(n / PAGE)}</span>
              <div className="flex gap-2">
                {page > 1 && <Link className={buttonClass("secondary", "sm")} href={qs(page - 1)}>Previous</Link>}
                {page * PAGE < n && <Link className={buttonClass("secondary", "sm")} href={qs(page + 1)}>Next</Link>}
              </div>
            </div>
          )}
        </Card>
      </div>
      <Card title="Block emails or domains" description="Never email these again - in any campaign, from any mailbox.">
        <ActionForm action={addSuppressions} resetOnSuccess className="space-y-3">
          <Field label="Emails or domains" hint="One per line or comma separated. A domain (e.g. competitor.com) blocks every address at it.">
            <Textarea name="values" rows={8} required placeholder={"someone@site.com\ncompetitor.com"} />
          </Field>
          <Field label="Note (optional)"><Input name="note" placeholder="e.g. asked not to be contacted" /></Field>
          <SubmitButton>Add to do-not-contact</SubmitButton>
          {!isAdmin(user) && <p className="text-xs text-slate-500">The list shows only entries for your own contacts. Addresses you block that are not in your contacts are still blocked.</p>}
        </ActionForm>
      </Card>
    </div>
  );
}

export default function SuppressionPage({ searchParams }: PageProps<"/suppression">) {
  return (
    <>
      <PageHeader title="Do-not-contact" description="Checked before every single email. Unsubscribes and hard bounces land here automatically." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
