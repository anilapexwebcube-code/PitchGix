import { Suspense } from "react";
import { headers } from "next/headers";
import { requireTool } from "@/lib/auth";
import { isAdmin } from "@/lib/scope";
import { countryOf } from "@/lib/gmb/rank/rules";
import { listBusinessesOf, listProperties, listTrackers } from "@/lib/gmb/rank/store";
import { mailTo } from "@/lib/gmb/rank/work";
import { whoWants } from "@/lib/notify";
import { googleReady } from "@/lib/site-audit/google";
import { Setup } from "@/components/gmb/rank/setup";
import { Connect } from "@/components/gmb/rank/connect";
import { Card, EmptyState, Notice, PageHeader, PanelSkeleton } from "@/components/ui";
import { BrandGradient, GlowLink } from "@/components/premium";

export const metadata = { title: "Turn on rank alerts" };
export const maxDuration = 60;

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_rank_alerts"), sp = await searchParams;
  const error = typeof sp.google_error === "string" ? sp.google_error.slice(0, 300) : "";
  const [ready, { accounts, properties }, mail, h, businesses, mine, wanted] = await Promise.all([googleReady(), listProperties(u.id), mailTo(u.id), headers(), listBusinessesOf(u.id), listTrackers({ id: u.id, role: "member" }), whoWants([u.id], "rank")]);
  const broken = accounts.filter((a) => a.error);
  const notes = <>
    {error && <Notice tone="red">{error}</Notice>}
    {sp.google === "linked" && properties.length > 0 && <Notice tone="green">Search Console is connected. Now pick the website.</Notice>}
    {broken.map((a) => <Notice key={a.id} tone="amber"><b>{a.email}</b> could not be read: {a.error} <a href="/api/oauth/google/rank" className="font-semibold underline">Connect it again</a></Notice>)}
  </>;
  if (!accounts.length) return <div className="space-y-5">{notes}<Connect ready={ready} admin={isAdmin(u)} /></div>;
  if (!properties.length) return <div className="space-y-5">{notes}{!broken.length && <Card><EmptyState title="No website in this Google account" description={<>{accounts.map((a) => a.email).join(", ")} has no website in Search Console. Use the Google account that owns the website, or add the website in Search Console first.</>} action={<GlowLink external href="/api/oauth/google/rank" className="h-10 text-sm">Use another Google account</GlowLink>} /></Card>}</div>;
  return <div className="space-y-5">{notes}<Setup properties={properties} accounts={accounts.filter((a) => !a.error)} country={countryOf((h.get("accept-language") ?? "").split(",")[0])} mailbox={mail?.to ?? ""} bellOff={!wanted.length} businesses={businesses} known={[...new Set(mine.flatMap((x) => x.tags))].sort()} /></div>;
}

export default function Page({ searchParams }: PageProps<"/gmb/rank-alerts/new">) {
  return (
    <>
      <PageHeader back={{ href: "/gmb/rank-alerts", label: "Rank alerts" }} title={<>Turn on <BrandGradient>rank alerts</BrandGradient></>} description="Pick a website, its keywords, and where to be told. It takes about a minute." />
      <Suspense fallback={<PanelSkeleton rows={9} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
