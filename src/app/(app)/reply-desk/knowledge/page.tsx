import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { isAdmin, owned } from "@/lib/scope";
import { InlineAction, SubmitButton } from "@/components/forms";
import { Card, EmptyState, Field, Input, LinkButton, PageHeader, PanelSkeleton, Textarea, buttonClass, fmtDate } from "@/components/ui";
import { DeskTabs } from "../tabs";
import { deleteFact } from "../actions";
import { FactForm } from "./fact-form";

export const metadata = { title: "Knowledge" };
type SP = { q?: string; edit?: string };
const TOPICS = ["Prices", "Payment", "Turnaround", "Content rules", "Link policy", "Sites we work with", "Company details"];

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const sp = await searchParams;
  const q = (sp.q || "").trim().slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  // facts are private: a member sees only their own, an admin sees everyone's
  const mine = owned(user, t.knowledgeFacts.createdBy);
  const [rows, editing] = await Promise.all([
    db.select({ f: t.knowledgeFacts, by: t.users.name }).from(t.knowledgeFacts)
      .leftJoin(t.users, eq(t.users.id, t.knowledgeFacts.createdBy))
      .where(and(mine, q ? or(ilike(t.knowledgeFacts.topic, like), ilike(t.knowledgeFacts.content, like)) : undefined))
      .orderBy(asc(t.knowledgeFacts.topic), asc(t.knowledgeFacts.createdAt)),
    sp.edit && /^[0-9a-f-]{36}$/i.test(sp.edit) ? db.query.knowledgeFacts.findFirst({ where: and(eq(t.knowledgeFacts.id, sp.edit), mine) }) : null,
  ]);
  const admin = isAdmin(user);
  const topics = [...new Set([...rows.map((r) => r.f.topic), ...TOPICS])];
  const groups = new Map<string, typeof rows>();
  for (const r of rows) groups.set(r.f.topic, [...(groups.get(r.f.topic) ?? []), r]);

  return (
    <>
      <DeskTabs viewer={user} active="knowledge" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="min-w-0 space-y-4">
          <Form className="flex flex-wrap items-end gap-2" action="/reply-desk/knowledge">
            <Input name="q" defaultValue={q} placeholder="Search facts…" className="w-72" />
            <button className={buttonClass("secondary")}>Search</button>
            {q && <Link href="/reply-desk/knowledge" className="px-2 text-sm text-slate-500 hover:text-slate-800">Clear</Link>}
          </Form>
          {!rows.length ? (
            <Card>
              {q ? <EmptyState title="Nothing matches" description="Try other words." />
                : <EmptyState title="No facts yet" description="Write down what you answer with: your prices, payment methods, turnaround time, content and link rules. Only you (and an admin) can see them, and the AI answers you get use only your own facts." />}
            </Card>
          ) : [...groups].map(([topic, facts]) => (
            <Card key={topic} title={topic} padded={false}>
              <ul className="divide-y divide-[var(--pgx-card-border)]">
                {facts.map(({ f, by }) => (
                  <li key={f.id} className="flex gap-4 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="whitespace-pre-wrap text-sm text-slate-800">{f.content}</p>
                      <p className="mt-1 text-[11px] text-slate-400">Updated {fmtDate(f.updatedAt)}{admin && by && f.createdBy !== user.id ? ` · ${by}'s fact` : ""}</p>
                    </div>
                    <div className="flex shrink-0 items-start gap-1">
                      <LinkButton href={`/reply-desk/knowledge?edit=${f.id}`} variant="ghost" size="sm" scroll={false}>Edit</LinkButton>
                      <InlineAction action={deleteFact} fields={{ id: f.id }} label="Delete" variant="ghost"
                        confirm={{ title: "Delete this fact?", message: `"${f.content.slice(0, 120)}${f.content.length > 120 ? "…" : ""}" is removed. This cannot be undone.`, confirmLabel: "Delete fact", tone: "danger" }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        <div>
          <Card title={editing ? "Edit fact" : "Add a fact"} className="lg:sticky lg:top-4"
            actions={editing && <Link href="/reply-desk/knowledge" className="text-xs font-medium text-slate-500 hover:text-slate-800">Cancel</Link>}>
            <FactForm key={editing?.id ?? "new"} editing={!!editing}>
              {editing && <input type="hidden" name="id" value={editing.id} />}
              <Field label="Topic">
                <Input name="topic" list="fact-topics" required maxLength={80} defaultValue={editing?.topic} placeholder="Prices" />
                <datalist id="fact-topics">{topics.map((x) => <option key={x} value={x} />)}</datalist>
              </Field>
              <Field label="Fact" hint="One clear fact per entry, with exact numbers.">
                <Textarea name="content" required rows={5} maxLength={5000} defaultValue={editing?.content}
                  placeholder="Guest post on DA 50+ sites: USD 150. Includes one do-follow link." />
              </Field>
              <SubmitButton>{editing ? "Save fact" : "Add fact"}</SubmitButton>
            </FactForm>
          </Card>
        </div>
      </div>
    </>
  );
}

export default function KnowledgePage({ searchParams }: PageProps<"/reply-desk/knowledge">) {
  return (
    <>
      <PageHeader title="Reply Desk" description="The facts you answer clients with, in one place. Private to you."
        actions={<LinkButton href="/reply-desk/new" variant="secondary">New saved reply</LinkButton>} />
      <Suspense fallback={<PanelSkeleton />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
