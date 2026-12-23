import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { requireAnyTool } from "@/lib/auth";
import { EXTENSION_TOOLS } from "@/lib/api-tokens";
import { env } from "@/lib/env";
import { InlineAction } from "@/components/forms";
import { Card, PageHeader, PanelSkeleton, Table, Td, Th, fmtDate } from "@/components/ui";
import manifest from "../../../../extension/manifest.json";
import { revokeToken } from "./actions";
import { ExtensionStatus } from "./status";
import { TokenMaker } from "./token-maker";
import { Then } from "@/components/icons";

export const metadata = { title: "Browser extension" };

const code = "rounded bg-slate-100 px-1";

async function Body() {
  const user = await requireAnyTool(EXTENSION_TOOLS);
  const desk = user.tools.includes("outreach");
  const gmb = user.tools.includes("gmb_audit");
  const tokens = await db.select().from(t.apiTokens)
    .where(and(eq(t.apiTokens.userId, user.id), isNull(t.apiTokens.revokedAt))).orderBy(desc(t.apiTokens.createdAt));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="1. Install the extension" description={`Version ${manifest.version}. Free, for Chrome, Edge, Brave and other Chromium browsers.`}>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
            <li><a href="/pitchgix-extension.zip" download className="font-medium text-brand-700 hover:underline">Download the extension (zip)</a> and unzip it to a folder you will keep.</li>
            <li>Open <code className={code}>chrome://extensions</code> and turn on <b>Developer mode</b> (top right).</li>
            <li>Click <b>Load unpacked</b> and choose the unzipped <b>pitchgix-extension</b> folder.</li>
            <li>Pin it: puzzle icon in the toolbar <Then /> pin <b>PitchGix</b>.</li>
            <li>Already have an older PitchGix extension? Replace its folder with the new one and click its reload icon, then refresh your PitchGix and Google Maps tabs.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">It is not in the Chrome Web Store, so Chrome may show a &quot;developer mode extensions&quot; notice. When a new version comes out, this page says so.</p>
          <div className="mt-4"><ExtensionStatus latest={manifest.version} /></div>
        </Card>
        <Card title="2. Connect it to your account" description="Needed for Reply Desk and to send Google Maps data to PitchGix. The Google Maps panel itself works without it.">
          <ol className="mb-4 list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
            <li>Create a token below and copy it.</li>
            <li>Click the extension icon <Then /> <b>Settings</b>. App address: <code className={code}>{env.appUrl}</code>, paste the token, <b>Save</b>.</li>
          </ol>
          <TokenMaker />
        </Card>
      </div>

      <Card title="Your tokens" description="Each token works until you revoke it or your password changes. Revoke a token when a computer is lost or no longer used." padded={false}>
        {tokens.length ? (
          <Table>
            <thead><tr><Th>Name</Th><Th>Token</Th><Th>Last used</Th><Th>Created</Th><Th /></tr></thead>
            <tbody>
              {tokens.map((k) => (
                <tr key={k.id}>
                  <Td className="font-medium text-slate-900">{k.name}</Td>
                  <Td className="font-mono text-xs text-slate-500">{k.prefix}…</Td>
                  <Td className="text-xs">{k.lastUsedAt ? fmtDate(k.lastUsedAt) : "Never"}</Td>
                  <Td className="text-xs">{fmtDate(k.createdAt)}</Td>
                  <Td className="text-right">
                    <InlineAction action={revokeToken} fields={{ id: k.id }} label="Revoke" variant="danger"
                      confirm={{ title: `Revoke "${k.name}"?`, message: "The extension using this token stops working until you give it a new token.", confirmLabel: "Revoke token", tone: "danger" }} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <p className="px-5 py-4 text-sm text-slate-500">No tokens yet.</p>}
      </Card>

      {gmb && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="On Google Maps" description="Open any business on google.com/maps: a PitchGix panel opens on the right. Turn it off from the extension icon.">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
              <li><b>Profile</b>: score and checklist, primary and other categories, hours with the weekly total, attributes, description length, and the CID, Place ID, feature ID, Knowledge Graph ID and coordinates, each with a copy button. A <b>quick rank</b> for any search term at the business pin, and <b>Send to PitchGix</b> to add it as an audit client.</li>
              <li><b>Rank grid</b>: 3×3 to 15×15 points, 0.5 to 5 km apart, searched from your browser one point after another. Pins are drawn on Google&apos;s own map (<b>Fit map to grid</b> zooms to all of them); click one for the top 5 there. Map share, average rank, top 3, a competitor leaderboard, saved scans with the change since the last one, CSV, and <b>Save to client&apos;s audit</b> (replaces the grid of the client&apos;s latest finished audit and scores it again).</li>
              <li><b>Competitor gap</b>: the top 10 for a search term next to the business: categories and attributes they use and you don&apos;t, hours, reviews and rating against theirs. Copy as text or CSV.</li>
              <li><b>Search results</b>: every result in a Maps search gets its position and categories, with a summary card and CSV export.</li>
            </ul>
          </Card>
          <Card title="In the Business Profile audit">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
              <li>Sign in to your Google account in this browser. Google shows every review, and sorts them newest first, only to signed-in people.</li>
              <li>Open <Link href="/gmb/audit" className="font-medium text-brand-700 hover:underline">Business Profile audit</Link> <Then /> the client <Then /> <b>Run the audit</b> <Then /> <b>Fetch with extension</b>.</li>
              <li>A small Google Maps window opens, reads the listing and the reviews, and closes by itself. Keep it open until it closes.</li>
            </ol>
            <p className="mt-3 text-sm text-slate-700">It fills the name, category, phone, website link, address, hours, rating, reviews, star breakdown, new reviews in the last 30 days and reviews without a reply, and lists the 1–2 star reviews that still need an answer.</p>
            <p className="mt-3 text-xs text-slate-500">Good to know: rank searches go to Google Maps without your Google cookies, so results are not personalised. Each grid point is one Google search, with a pause between them (Settings in the extension; 1.5 s by default). Very large or fast scans can make Google pause you for a while. Google sometimes orders the same search a little differently from one try to the next, so a single quick rank can move by a few places; the grid gives the steadier picture. Scans are kept in this browser. Google changes its pages now and then; if something stops filling, tell the admin so the extension can be updated.</p>
          </Card>
        </div>
      )}

      {desk && (
        <Card title="Reply Desk">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>On WhatsApp Web, LinkedIn or any page: select the client&apos;s message, right-click <Then /> <b>Find a reply in PitchGix</b>.</li>
            <li>Or click the extension icon and paste the message. It shows the best saved replies and, when AI is on, a fresh draft.</li>
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <>
      <PageHeader title="Browser extension" description="One extension for the Google Maps tools, the Business Profile audit and Reply Desk." />
      <Suspense fallback={<PanelSkeleton />}><Body /></Suspense>
    </>
  );
}
