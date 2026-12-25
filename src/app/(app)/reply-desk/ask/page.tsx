import { Suspense } from "react";
import { desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { visibleTo } from "@/lib/reply-desk";
import type { PickerReply } from "@/lib/saved-replies";
import { isAdmin } from "@/lib/scope";
import { byOwner, nameOwners, ownersFor } from "@/lib/owners";
import { Initials, OwnerFilter, UserName } from "@/components/owner";
import { Badge, Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, fmtDate } from "@/components/ui";
import { DeskTabs } from "../tabs";
import { AskBox, type PastAsk } from "./ask-box";

export const metadata = { title: "Ask · Get Replies" };

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Admins only: every user's questions and the answers they got. */
async function Everyone({ searchParams }: { searchParams: Search }) {
  const user = await requireTool("outreach");
  if (!isAdmin(user)) return null;
  const owners = await ownersFor(user, (await searchParams).by, "all");
  const rows = await db.select().from(t.deskQueries).where(byOwner(user, owners, t.deskQueries.userId)).orderBy(desc(t.deskQueries.createdAt)).limit(100);
  await nameOwners(owners, rows.map((r) => r.userId));
  return (
    <Card title="Questions from all users" description="Only admins see this list. The newest 100 are shown." padded={false} className="mt-6">
      <OwnerFilter owners={owners} path="/reply-desk/ask" className="border-b border-line px-5 py-3" />
      {!rows.length ? <EmptyState title="No questions yet" description="A question asked in the Ask box or the browser extension shows here." /> : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="px-5 py-3">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800"><Initials name={owners!.nameOf(r.userId)} /><UserName id={r.userId} name={owners!.nameOf(r.userId)} within /></span>
                  <span className="min-w-0 flex-1 basis-60 truncate text-slate-700">{r.message}</span>
                  {r.source === "extension" && <Badge tone="blue">Extension</Badge>}
                  <span className="text-xs text-slate-500">{fmtDate(r.createdAt)}</span>
                </summary>
                <div className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                  <div className="rounded-xl border border-line bg-surface-2 p-3"><p className="mb-1 text-xs font-medium text-slate-500">Question{r.clientName ? ` from ${r.clientName}` : ""}</p><p className="whitespace-pre-wrap text-slate-800">{r.message}</p></div>
                  <div className="rounded-xl border border-line bg-surface-2 p-3"><p className="mb-1 text-xs font-medium text-slate-500">Answer</p><p className="whitespace-pre-wrap text-slate-800">{r.answer || "No answer was written."}</p></div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

async function Body() {
  const user = await requireTool("outreach");
  const [saved, aiOn, past] = await Promise.all([
    db.select().from(t.savedReplies).where(visibleTo(user.id)).orderBy(desc(t.savedReplies.useCount)).limit(500),
    aiEnabled(),
    db.select().from(t.deskQueries).where(eq(t.deskQueries.userId, user.id)).orderBy(desc(t.deskQueries.createdAt)).limit(15),
  ]);
  const replies: PickerReply[] = saved.map((r) => ({
    id: r.id, title: r.title, category: r.category, shortcut: r.shortcut, body: r.body,
    mine: r.createdBy === user.id, personal: r.visibility === "personal", uses: r.useCount,
  }));
  const history: PastAsk[] = past.map((q) => ({
    id: q.id, at: q.createdAt.toISOString(), channel: q.channel, clientName: q.clientName, message: q.message,
    answer: q.answer, result: q.result, helpful: q.helpful,
  }));
  return (
    <>
      <DeskTabs viewer={user} active="ask" />
      <AskBox replies={replies} aiOn={aiOn} senderName={user.name} past={history} />
    </>
  );
}

export default function AskPage({ searchParams }: PageProps<"/reply-desk/ask">) {
  return (
    <>
      <PageHeader title="Get Replies" description="Got a question on WhatsApp, LinkedIn or a call? Paste it here and get the best answer from your saved replies and Knowledge."
        actions={<LinkButton href="/reply-desk/new" variant="secondary">New saved reply</LinkButton>} />
      <Suspense fallback={<PanelSkeleton />}><Body /></Suspense>
      <Suspense fallback={null}><Everyone searchParams={searchParams} /></Suspense>
    </>
  );
}
