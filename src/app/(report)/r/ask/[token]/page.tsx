// The page a customer opens from a request link or QR code: pick a face, then the Google review box.
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { readAskPage } from "@/lib/gmb/asks/page";
import { RequestPage } from "@/components/gmb/asks/request-page";

export const metadata: Metadata = { title: "How was your experience?", robots: { index: false, follow: false }, referrer: "no-referrer" };

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const p = await readAskPage(token);
  if (!p) return <div className="rounded-3xl border border-line bg-surface p-8 text-center"><h1 className="text-lg font-semibold text-slate-900">This page is not in use any more</h1><p className="mt-2 text-sm text-slate-600">Ask the business for its current review link.</p></div>;
  return (
    <>
      <div className="mb-6 flex justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- the business's own logo, from its website */}
        {p.ask.logoUrl ? <img src={p.ask.logoUrl} alt={p.client.name} className="max-h-14 max-w-56 object-contain" /> : <span className="text-center text-lg font-semibold text-slate-900 [overflow-wrap:anywhere]">{p.client.name}</span>}
      </div>
      <RequestPage token={token} business={p.client.name} link={p.link} />
      {p.client.address && <p className="mt-6 text-center text-xs leading-5 text-slate-500">{p.client.address}</p>}
    </>
  );
}

export default function Page(props: PageProps<"/r/ask/[token]">) {
  return <main className="mx-auto w-full max-w-xl px-4 py-10 sm:py-16"><Suspense fallback={<p className="text-center text-sm text-slate-500">Loading</p>}><Body {...props} /></Suspense></main>;
}
