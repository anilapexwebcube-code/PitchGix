// The page a client opens from an approval link: one month of planned Google posts to approve or send back.
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { markOpened, readApproval } from "@/lib/gmb/posts/approval";
import { showMonth } from "@/lib/gmb/posts/rules";
import { ApprovePage } from "@/components/gmb/posts/approve-page";

export const metadata: Metadata = { title: "Posts to approve", robots: { index: false, follow: false }, referrer: "no-referrer" };

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params, v = await readApproval(token);
  if (!v || v === "gone") return (
    <div className="mx-auto max-w-lg rounded-3xl border border-[var(--pgx-card-border)] bg-surface p-8 text-center">
      <h1 className="text-lg font-semibold text-slate-900">{v ? "This link has ended" : "This link is not right"}</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">{v ? "It was turned off, replaced by a newer one, or it is too old. Ask the people who sent it for a new link." : "Check that you copied the whole address, or ask for the link again."}</p>
    </div>
  );
  await markOpened(v.approval);
  return (
    <>
      <header className="mb-6 text-center">
        {v.agency && <p className="text-sm text-slate-500">{v.agency}</p>}
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 [overflow-wrap:anywhere] sm:text-3xl">{v.client.name}</h1>
        <p className="mt-1.5 text-slate-600">Google posts for {showMonth(v.approval.month)}</p>
        {v.approval.note && <p className="mx-auto mt-4 max-w-xl whitespace-pre-line rounded-2xl border border-line bg-surface p-4 text-left text-sm leading-6 text-slate-700">{v.approval.note}</p>}
      </header>
      <ApprovePage token={token} business={v.client.name} timezone={v.timezone} posts={v.posts} />
    </>
  );
}

export default function Page(props: PageProps<"/r/posts/[token]">) {
  return <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14"><Suspense fallback={<p className="text-center text-sm text-slate-500">Loading</p>}><Body {...props} /></Suspense></main>;
}
