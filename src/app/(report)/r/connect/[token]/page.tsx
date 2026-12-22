// The page a client opens from a Business Profile invite link: one button that signs them in with Google, so the
// agency that sent the link can manage their profile. No PitchGix account needed; the link works for 30 days.
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { readInvite } from "@/lib/gmb/gbp";
import { GoogleG } from "@/components/gmb/google-g";
import { Icon } from "@/components/icons";
import { ConnectShell } from "@/components/gmb/connect-shell";

export const metadata: Metadata = { title: "Connect your Google Business Profile", robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  busy: "Too many tries from this network. Wait an hour, then open the link again.",
  off: "Connecting is switched off for now. Ask the person who sent the link to try again later.",
};

async function Body({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { token } = await params;
  const sp = await searchParams;
  const inv = await readInvite(token);
  if (!inv || sp.error === "link") {
    return (
      <ConnectShell agency="Google Business Profile">
        <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/15"><Icon name="alert" size={22} /></span>
          <h1 className="mt-4 text-lg font-semibold text-slate-900">This link is not right or has expired</h1>
          <p className="mt-2 text-sm text-slate-600">Ask the person who sent it for a new link. Links work for 30 days.</p>
        </div>
      </ConnectShell>
    );
  }
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  return (
    <ConnectShell agency={inv.agency}>
      <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-brand-600 text-white shadow-[0_10px_24px_-12px_rgb(0_108_217/0.8)]"><Icon name="store" size={22} /></span>
        <h1 className="mt-5 text-xl font-semibold text-slate-900 sm:text-2xl">Connect your Google Business Profile</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          <strong className="font-semibold text-slate-900">{inv.agency}</strong> looks after your Google Business Profile. Press the button, choose the
          Google account that owns the listing, and allow access. You can remove it at any time in your Google account.
        </p>
        {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
        <a href={`/r/connect/${encodeURIComponent(token)}/start`}
          className="mt-6 inline-flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-line bg-white px-5 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-brand-500 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:bg-white dark:text-slate-800">
          <GoogleG size={20} /> Connect with Google
        </a>
        <ul className="mt-6 space-y-2 text-sm text-slate-600">
          {[
            <>You sign in on Google&apos;s own page. {inv.agency} never sees your password.</>,
            "Only the Business Profile listings you manage are shared, nothing else in your Google account.",
            "Takes about a minute.",
          ].map((line, i) => (
            <li key={i} className="flex gap-2.5"><span className="mt-0.5 text-emerald-600"><Icon name="check" size={16} /></span><span>{line}</span></li>
          ))}
        </ul>
      </div>
    </ConnectShell>
  );
}

export default function ConnectPage(props: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={<ConnectShell agency="Google Business Profile"><p className="text-center text-sm text-slate-500">Loading</p></ConnectShell>}><Body {...props} /></Suspense>;
}
