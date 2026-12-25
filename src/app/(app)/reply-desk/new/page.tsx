import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { db, t } from "@/db";
import { visibleTo } from "@/lib/reply-desk";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { ReplyEditor } from "../reply-editor";

export const metadata = { title: "New saved reply" };

async function Body() {
  const user = await requireTool("outreach");
  const cats = await db.selectDistinct({ c: t.savedReplies.category }).from(t.savedReplies).where(visibleTo(user.id));
  return <ReplyEditor categories={cats.map((c) => c.c)} canChangeVisibility />;
}

export default function NewSavedReplyPage() {
  return (
    <>
      <PageHeader title="New saved reply" back={{ href: "/reply-desk", label: "Get Replies" }} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>
    </>
  );
}
