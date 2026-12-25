import { Suspense } from "react";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { canEditReply, listedFor, visibleTo } from "@/lib/reply-desk";
import { InlineAction } from "@/components/forms";
import { Notice, PageHeader, PanelSkeleton, fmtDate } from "@/components/ui";
import { ReplyEditor } from "../reply-editor";
import { deleteSavedReply, duplicateSavedReply } from "../actions";

export const metadata = { title: "Saved reply" };
type SP = { saved?: string };

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const user = await requireTool("outreach");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [reply, cats] = await Promise.all([
    db.query.savedReplies.findFirst({ where: and(eq(t.savedReplies.id, id), listedFor(user)) }),
    db.selectDistinct({ c: t.savedReplies.category }).from(t.savedReplies).where(visibleTo(user.id)),
  ]);
  if (!reply) notFound();
  const canEdit = canEditReply(user, reply);
  const by = reply.createdBy ? await db.query.users.findFirst({ where: eq(t.users.id, reply.createdBy), columns: { name: true } }) : null;
  return (
    <>
      <PageHeader title={reply.title} back={{ href: "/reply-desk", label: "Get Replies" }}
        description={`Used ${reply.useCount} time${reply.useCount === 1 ? "" : "s"}${reply.lastUsedAt ? `, last on ${fmtDate(reply.lastUsedAt)}` : ""}${by ? ` · created by ${by.name}` : ""}`}
        actions={<>
          <InlineAction action={duplicateSavedReply} fields={{ id: reply.id }} label="Duplicate" />
          {canEdit && <InlineAction action={deleteSavedReply} fields={{ id: reply.id }} label="Delete" variant="danger"
            confirm={{ title: `Delete "${reply.title}"?`, message: reply.visibility === "team" ? "It is removed for the whole team, with its usage count. Replies already sent are not changed. This cannot be undone." : "Replies already sent are not changed. This cannot be undone.", confirmLabel: "Delete reply", tone: "danger" }} />}
        </>} />
      {sp.saved && <div className="mb-4"><Notice tone="green">Saved reply created.</Notice></div>}
      <ReplyEditor key={reply.updatedAt.toISOString()} categories={cats.map((c) => c.c)} canChangeVisibility={reply.createdBy === user.id} readOnly={!canEdit}
        reply={{ id: reply.id, title: reply.title, category: reply.category, shortcut: reply.shortcut, body: reply.body, visibility: reply.visibility }} />
    </>
  );
}

export default function SavedReplyPage({ params, searchParams }: PageProps<"/reply-desk/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body params={params} searchParams={searchParams as Promise<SP>} /></Suspense>;
}
