// The page behind a button in an approval email: the review, the reply, and one button to post it. Opening the page
// changes nothing, so a mail scanner that follows the link cannot post a reply.
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { readApproval } from "@/lib/gmb/reviews/work";
import { ConnectShell } from "@/components/gmb/connect-shell";
import { Icon } from "@/components/icons";
import { Stars } from "@/components/gmb/review-finder";
import { ApproveForm } from "@/components/gmb/reviews/approve-form";

export const metadata: Metadata = { title: "Post a review reply", robots: { index: false, follow: false } };

const Message = ({ title, text }: { title: string; text: string }) => (
  <ConnectShell agency="Review reply">
    <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-sm sm:p-8">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-700"><Icon name="reviews" size={22} /></span>
      <h1 className="mt-4 text-lg font-semibold text-slate-900">{title}</h1><p className="mt-2 text-sm text-slate-600">{text}</p>
    </div>
  </ConnectShell>
);

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const a = await readApproval(token);
  if (!a) return <Message title="This link is not right or has run out" text="Links in approval emails work for 7 days. You can still answer the review in PitchGix." />;
  if (a.draft.status !== "waiting") return <Message title={a.draft.status === "discarded" ? "This reply was thrown away" : "This review is answered"} text="There is nothing left to do here." />;
  return (
    <ConnectShell agency={a.business}>
      <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-semibold text-slate-900">Answer {a.review.reviewer || "a customer"}&apos;s review</h1>
        <div className="mt-4 rounded-xl border border-line bg-surface-2 p-4"><Stars rating={a.review.stars || null} size={16} /><p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">{a.review.comment || "Rating only, no written comment."}</p></div>
        <ApproveForm token={token} options={a.draft.options} first={a.option} reviewer={a.review.reviewer} />
      </div>
    </ConnectShell>
  );
}

export default function Page(props: { params: Promise<{ token: string }> }) {
  return <Suspense fallback={<ConnectShell agency="Review reply"><p className="text-center text-sm text-slate-500">Loading</p></ConnectShell>}><Body {...props} /></Suspense>;
}
