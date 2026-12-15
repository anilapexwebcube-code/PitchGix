import { Suspense } from "react";
import { desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { visibleTo } from "@/lib/reply-desk";
import type { PickerReply } from "@/lib/saved-replies";
import { LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { DeskTabs } from "../tabs";
import { AskBox, type PastAsk } from "./ask-box";

export const metadata = { title: "Ask · Reply Desk" };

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
      <DeskTabs userId={user.id} active="ask" />
      <AskBox replies={replies} aiOn={aiOn} senderName={user.name} past={history} />
    </>
  );
}

export default function AskPage() {
  return (
    <>
      <PageHeader title="Reply Desk" description="Got a question on WhatsApp, LinkedIn or a call? Paste it here and get the best answer from your saved replies and Team Knowledge."
        actions={<LinkButton href="/reply-desk/new" variant="secondary">New saved reply</LinkButton>} />
      <Suspense fallback={<PanelSkeleton />}><Body /></Suspense>
    </>
  );
}
