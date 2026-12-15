import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { env } from "@/lib/env";
import { InlineAction } from "@/components/forms";
import { Card, PageHeader, PanelSkeleton, Table, Td, Th, buttonClass, fmtDate } from "@/components/ui";
import { DeskTabs } from "../tabs";
import { revokeToken } from "./actions";
import { TokenMaker } from "./token-maker";

export const metadata = { title: "Browser extension · Reply Desk" };

async function Body() {
  const user = await requireTool("outreach");
  const tokens = await db.select().from(t.apiTokens)
    .where(and(eq(t.apiTokens.userId, user.id), isNull(t.apiTokens.revokedAt))).orderBy(desc(t.apiTokens.createdAt));
  return (
    <>
      <DeskTabs userId={user.id} active="extension" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="1. Install the extension" description="For Chrome, Edge, Brave and other Chromium browsers.">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
            <li><a href="/pitchgix-extension.zip" download className="font-medium text-brand-700 hover:underline">Download the extension (zip)</a> and unzip it to a folder you will keep.</li>
            <li>Open <code className="rounded bg-slate-100 px-1">chrome://extensions</code> and turn on <b>Developer mode</b> (top right).</li>
            <li>Click <b>Load unpacked</b> and choose the unzipped <b>pitchgix-extension</b> folder.</li>
            <li>Pin it: puzzle icon in the toolbar → pin <b>PitchGix Reply Desk</b>.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">It is not in the Chrome Web Store, so Chrome may show a &quot;developer mode extensions&quot; notice. When a new version comes out, download it again and replace the folder, then click the reload icon on the extension.</p>
        </Card>
        <Card title="2. Connect it to your account">
          <ol className="mb-4 list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
            <li>Create a token below and copy it.</li>
            <li>Click the extension icon → <b>Settings</b>. App address: <code className="rounded bg-slate-100 px-1">{env.appUrl}</code>, paste the token, <b>Save</b>.</li>
            <li>On WhatsApp Web, LinkedIn or any page: select the client&apos;s message, right-click → <b>Find a reply in PitchGix</b>. Or click the icon and paste the message.</li>
          </ol>
          <TokenMaker />
        </Card>
      </div>
      <Card title="Your tokens" description="Each token works until you revoke it. Revoke a token when a computer is lost or no longer used." padded={false} className="mt-6">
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
      <p className="mt-3 text-xs text-slate-500">
        The extension sends only the text you select or paste (and the client name and channel you choose) to PitchGix. With AI on, PitchGix sends it to OpenAI to write the answer, like the Ask box.{" "}
        <Link href="/reply-desk/ask" className={buttonClass("ghost", "sm")}>Open the Ask box</Link>
      </p>
    </>
  );
}

export default function ExtensionPage() {
  return (
    <>
      <PageHeader title="Reply Desk" description="Find the best reply for a client question on any website, without leaving the page." />
      <Suspense fallback={<PanelSkeleton />}><Body /></Suspense>
    </>
  );
}
