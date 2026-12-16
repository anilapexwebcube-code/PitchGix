import { Suspense } from "react";
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { Card, PageHeader, PanelSkeleton } from "@/components/ui";
import { ExtensionStatus } from "./status";

export const metadata = { title: "Browser extension · GMB tools" };

async function Body() {
  await requireTool("gmb_audit");
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="1. Install the extension" description="Free, for Chrome, Edge, Brave and other Chromium browsers. Takes a minute.">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
          <li><a href="/pitchgix-extension.zip" download className="font-medium text-brand-700 hover:underline">Download the extension (zip)</a> and unzip it to a folder you will keep.</li>
          <li>Open <code className="rounded bg-slate-100 px-1">chrome://extensions</code> and turn on <b>Developer mode</b> (top right).</li>
          <li>Click <b>Load unpacked</b> and choose the unzipped <b>pitchgix-extension</b> folder.</li>
          <li>Already have the older PitchGix Reply Desk extension? Remove it first, or replace its folder with the new one and click its reload icon.</li>
          <li>Refresh your PitchGix tabs.</li>
        </ol>
        <p className="mt-3 text-xs text-slate-500">It is not in the Chrome Web Store, so Chrome may show a &quot;developer mode extensions&quot; notice. When a new version comes out, download it again, replace the folder and click the reload icon on the extension.</p>
        <div className="mt-4"><ExtensionStatus /></div>
      </Card>
      <Card title="2. Use it in an audit">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
          <li>Sign in to your Google account in this browser. Google shows every review, and lets them be sorted newest first, only to signed-in people.</li>
          <li>Save the client&apos;s Google Maps link (pick the listing when you add the client).</li>
          <li>Open <Link href="/gmb/audit" className="font-medium text-brand-700 hover:underline">Business Profile audit</Link> → the client → <b>Run the audit</b> → <b>Fetch with extension</b>.</li>
          <li>A small Google Maps window opens, reads the listing and the reviews, and closes by itself. Keep it open until it closes.</li>
        </ol>
        <p className="mt-3 text-sm text-slate-700">It fills the name, category, phone, website link, address, hours, rating, reviews, star breakdown, new reviews in the last 30 days and reviews without a reply, and lists the 1–2 star reviews that still need an answer.</p>
        <p className="mt-3 text-xs text-slate-500">The extension reads only the public Google Maps page you ask it to open, in your own browser. No Google API, no key, no cost. Google changes its pages now and then; if a field stops filling, tell the admin so the extension can be updated.</p>
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <>
      <PageHeader title="Browser extension" description="Read a client's full Google listing and every review into the Business Profile audit, in one click." />
      <Suspense fallback={<PanelSkeleton />}><Body /></Suspense>
    </>
  );
}
