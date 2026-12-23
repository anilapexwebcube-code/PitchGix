// Get reviews: every business, who was asked for a review there and what came back.
import { Suspense } from "react";
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { ownersOf } from "@/lib/owners";
import { t } from "@/db";
import { listAskBusinesses, type AskBusiness } from "@/lib/gmb/asks/store";
import { Badge, Card, EmptyState, PageHeader, PanelSkeleton, buttonClass, cx } from "@/components/ui";
import { BrandGradient, CountUp, GlowCard } from "@/components/premium";
import { Icon, type IconName } from "@/components/icons";
import { OwnerFilter } from "@/components/owner";
import { AddBusiness } from "@/components/gmb/reviews/add-business";
import { addBusinessAction } from "./actions";

export const metadata = { title: "Get reviews" };
export const maxDuration = 60;

function Tile({ icon, label, value, note, tone }: { icon: IconName; label: string; value: number; note: string; tone: string }) {
  return (
    <GlowCard className="flex items-center gap-4 p-4">
      <span className={cx("grid size-11 shrink-0 place-items-center rounded-xl", tone)}><Icon name={icon} size={21} /></span>
      <div className="min-w-0"><p className="text-xs font-medium text-slate-500">{label}</p><p className="font-mono text-2xl font-semibold leading-tight tabular-nums text-slate-900"><CountUp to={value} separator="," duration={0.9} /></p><p className="truncate text-xs text-slate-500">{note}</p></div>
    </GlowCard>
  );
}

function BusinessCard({ b, owner }: { b: AskBusiness; owner?: string }) {
  return (
    <GlowCard className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1"><Link href={`/gmb/get-reviews/${b.id}`} className="font-semibold text-slate-900 hover:text-brand-700"><span className="line-clamp-2">{b.name}</span></Link>{b.address && <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">{b.address}</p>}</div>
        <Badge tone={b.error ? "red" : b.enabled ? "green" : "gray"} dot>{b.error ? "Stopped" : b.enabled ? "Automatic" : "By hand"}</Badge>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line text-center">
        {([["Customers", b.customers], ["Asked", b.asked], ["Likely reviews", b.likely]] as const).map(([k, n]) => <div key={k} className="px-1 py-2"><dd className="font-mono text-lg font-semibold tabular-nums text-slate-900">{n.toLocaleString("en-US")}</dd><dt className="text-[0.6875rem] text-slate-500">{k}</dt></div>)}
      </dl>
      {b.error && <p className="line-clamp-2 text-xs text-red-700 dark:text-red-300">{b.error}</p>}
      {!b.link && <p className="text-xs text-amber-800 dark:text-amber-300">Not matched to its Google listing yet.</p>}
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link href={`/gmb/get-reviews/${b.id}`} className={buttonClass(b.asked ? "secondary" : "primary", "sm")}>{b.asked ? "Open" : "Start asking"}</Link>
        {b.notes > 0 && <Link href={`/gmb/get-reviews/${b.id}#notes`} className="text-xs font-semibold text-amber-800 underline dark:text-amber-300">{b.notes} new private {b.notes === 1 ? "note" : "notes"}</Link>}
        {owner && <span className="ml-auto text-xs text-slate-500">Added by {owner}</span>}
      </div>
    </GlowCard>
  );
}

async function Overview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_get_reviews");
  const owners = await ownersOf(u, (await searchParams).by, t.gmbClients, t.gmbClients.createdBy);
  const list = await listAskBusinesses(u, owners);
  const add = <AddBusiness className="w-80 max-w-full text-left" path="/gmb/get-reviews" action={addBusinessAction} next="Now ask its customers." />;
  if (!list.length && !owners?.by) return <Card><EmptyState title="Ask your first customer for a review" description="Type the name of a business and pick it from Google's list. You get its review link, a QR code, and emails that ask for you." action={add} /></Card>;
  const sum = (f: (b: AskBusiness) => number) => list.reduce((a, b) => a + f(b), 0);
  const asked = sum((b) => b.asked), likely = sum((b) => b.likely);
  const cards = [...list].sort((a, b) => b.notes - a.notes || b.asked - a.asked || b.customers - a.customers || a.name.localeCompare(b.name));
  return (
    <div className="space-y-6">
      <OwnerFilter owners={owners} path="/gmb/get-reviews" params={{}} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon="contacts" label="Customers" value={sum((b) => b.customers)} note={`In ${list.filter((b) => b.customers).length} of ${list.length} businesses`} tone="bg-brand-50 text-brand-700" />
        <Tile icon="send" label="Asked" value={asked} note="Email, WhatsApp and text" tone="bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300" />
        <Tile icon="star" label="Likely reviews" value={likely} note={asked ? `${Math.round((likely / asked) * 100)}% of those asked` : "After the first requests"} tone="bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300" />
        <Tile icon="refresh" label="On automatic" value={list.filter((b) => b.enabled).length} note="Businesses that ask on their own" tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" />
      </div>
      <section aria-label="Businesses">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><h2 className="pt-1.5 text-base font-semibold text-slate-900">Businesses</h2>{add}</div>
        {cards.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{cards.map((b) => <BusinessCard key={b.id} b={b} owner={owners ? owners.nameOf(b.ownerId) : undefined} />)}</div>
          : <Card><EmptyState title="No businesses" description="This user has not added a business yet." /></Card>}
      </section>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/get-reviews">) {
  return (
    <div>
      <PageHeader eyebrow="Reputation" title={<>Get <BrandGradient>reviews</BrandGradient></>} description="Ask every customer for a Google review after the job: by email on its own, or by WhatsApp, text and QR code." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Overview searchParams={searchParams} /></Suspense>
    </div>
  );
}
