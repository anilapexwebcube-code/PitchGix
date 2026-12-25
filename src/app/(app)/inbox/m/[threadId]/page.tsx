// A conversation of a mailbox that is not with a contact: read from the mailbox, answered from here. Only the mailbox's owner opens it.
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { requireTool } from "@/lib/auth";
import { actOnBox, openBox, pushMine } from "@/lib/webmail/box";
import { myLabels } from "@/lib/webmail/threads";
import { AnswerButtons, BoxMail, ThreadBar } from "../../thread-tools";

export const metadata = { title: "Conversation" };

async function Body({ params }: { params: Promise<{ threadId: string }> }) {
  const user = await requireTool("outreach");
  const x = await openBox(user.id, (await params).threadId);
  if (!x) notFound();
  if (x.contactId) redirect(`/inbox/${x.contactId}`); // it goes on with a contact since then
  const labels = await myLabels(user.id), last = x.mails.at(-1);
  if (x.unread) after(async () => { await actOnBox([x.id], "read"); await pushMine(user.id); });
  return (
    <>
      <PageHeader back={{ href: "/inbox", label: "Inbox" }} title={x.subject || "(no subject)"} description={`${x.mails.length} email${x.mails.length === 1 ? "" : "s"} in ${x.mailbox}`} />
      <ThreadBar key={x.id} id={x.id} labels={labels} ready replied={x.got} state={{ starred: x.starred, important: x.important, archived: x.got && !x.inbox && !x.spam && !x.trash, trashed: x.trash, spam: x.spam, snoozed: x.snoozedUntil?.toISOString() ?? null, labels: x.labels }} />
      <div className="space-y-3">
        {x.mails.map((m) => <BoxMail key={m.id} id={m.id} from={m.fromName} email={m.fromEmail} to={m.to} at={m.at.toISOString()} snippet={m.snippet} out={m.out} start={m === last} newest={m === last} />)}
        {last && <div className="pt-2"><AnswerButtons id={last.id} /></div>}
      </div>
    </>
  );
}

export default function BoxPage({ params }: PageProps<"/inbox/m/[threadId]">) {
  return <Suspense fallback={<PanelSkeleton rows={8} />}><Body params={params} /></Suspense>;
}
