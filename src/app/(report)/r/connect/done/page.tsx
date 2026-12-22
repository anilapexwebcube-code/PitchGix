// Where a client lands after signing in with Google from a Business Profile invite link.
import { Suspense } from "react";
import type { Metadata } from "next";
import { ConnectShell } from "@/components/gmb/connect-shell";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Google Business Profile", robots: { index: false, follow: false } };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 200) : "");
  const agency = one("agency") || "Your agency";
  const ok = one("ok") === "1";
  return (
    <ConnectShell agency={agency}>
      <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-sm sm:p-8">
        {ok ? (
          <>
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15"><Icon name="check" size={24} /></span>
            <h1 className="mt-4 text-xl font-semibold text-slate-900">Thank you, you are connected</h1>
            <p className="mt-2 text-sm text-slate-600">{agency} can now manage your Google Business Profile. You can close this page.</p>
            <p className="mt-4 text-xs text-slate-500">To remove the access later, open your Google account, go to Security, then Third-party apps and services, and remove it there.</p>
          </>
        ) : (
          <>
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/15"><Icon name="alert" size={22} /></span>
            <h1 className="mt-4 text-xl font-semibold text-slate-900">Nothing was connected</h1>
            {one("why") && <p className="mt-2 text-sm text-slate-700">{one("why")}</p>}
            <p className="mt-2 text-sm text-slate-600">Go back to the email and open the link again, or ask for a new one.</p>
          </>
        )}
      </div>
    </ConnectShell>
  );
}

export default function ConnectDonePage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={null}><Body {...props} /></Suspense>;
}
