// Posts calendar: every business, what is planned there and what waits for a person.
import { Suspense, type ReactNode } from "react";
import { UserName } from "@/components/owner";
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { PICK_MAX } from "@/lib/gmb/pick";
import { CARDS_MAX, ListBar, emptyFor, readQ } from "@/components/list-bar";
import { showTime } from "@/lib/gmb/posts/rules";
import { listPostBusinesses, type PostBusiness } from "@/lib/gmb/posts/store";
import { Badge, Card, EmptyState, PageHeader, PanelSkeleton, buttonClass, cx } from "@/components/ui";
import { BrandGradient, CountUp, GlowCard } from "@/components/premium";
import { Icon, type IconName } from "@/components/icons";
import { AddBusiness } from "@/components/gmb/reviews/add-business";
import { addBusinessAction } from "./actions";

export const metadata = { title: "Posts calendar" };
export const maxDuration = 60;

function Tile({ icon, label, value, note, tone }: { icon: IconName; label: string; value: number; note: string; tone: string }) {
  return (
    <GlowCard className="flex items-center gap-4 p-4">
      <span className={cx("grid size-11 shrink-0 place-items-center rounded-xl", tone)}><Icon name={icon} size={21} /></span>
      <div className="min-w-0"><p className="text-xs font-medium text-slate-500">{label}</p><p className="font-mono text-2xl font-semibold leading-tight tabular-nums text-slate-900"><CountUp to={value} separator="," duration={0.9} /></p><p className="truncate text-xs text-slate-500">{note}</p></div>
    </GlowCard>
  );
}

function BusinessCard({ b, owner }: { b: PostBusiness; owner?: ReactNode }) {
  const used = b.upcoming + b.waiting + b.attention + b.posted > 0 || b.plan;
  return (
    <GlowCard className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1"><Link href={`/gmb/posts/${b.id}`} className="font-semibold text-slate-900 hover:text-brand-700"><span className="line-clamp-2">{b.name}</span></Link>{b.address && <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">{b.address}</p>}</div>
        <Badge tone={b.error ? "red" : b.plan ? "green" : "gray"} dot>{b.error ? "Plan stopped" : b.plan ? "Auto posting" : "By hand"}</Badge>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line text-center">
        {([["Planned", b.upcoming], ["Waiting", b.waiting], ["Posted, 30 days", b.posted]] as const).map(([k, n]) => <div key={k} className="px-1 py-2"><dd className="font-mono text-lg font-semibold tabular-nums text-slate-900">{n.toLocaleString("en-US")}</dd><dt className="text-[0.6875rem] text-slate-500">{k}</dt></div>)}
      </dl>
      {b.error ? <p className="line-clamp-2 text-xs text-red-700 dark:text-red-300">{b.error}</p> : <p className="text-xs text-slate-500">{b.nextAt ? `Next post: ${showTime(b.nextAt, b.timezone)}` : "No post planned"}{b.connected ? "" : ". Google not connected"}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link href={`/gmb/posts/${b.id}`} className={buttonClass(used ? "secondary" : "primary", "sm")}>{used ? "Open the calendar" : "Plan its posts"}</Link>
        {b.attention > 0 && <Link href={`/gmb/posts/${b.id}`} className="text-xs font-semibold text-red-700 underline dark:text-red-300">{b.attention} {b.attention === 1 ? "needs" : "need"} you</Link>}
        {owner && <span className="ml-auto text-xs text-slate-500">Added by {owner}</span>}
      </div>
    </GlowCard>
  );
}

async function Overview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_posts");
  const sp = await searchParams, q = readQ(sp.q), owners = await ownersFor(u, sp.by);
  const { list, more } = await listPostBusinesses(viewAs(u, owners), q);
  const add = <AddBusiness className="w-80 max-w-full text-left" path="/gmb/posts" action={addBusinessAction} next="Now plan its posts." />;
  if (!list.length && !owners?.other && !q) return <div className="space-y-6"><ListBar owners={owners} path="/gmb/posts" shown={0} /><Card><EmptyState title="Plan the first post" description="Type the name of a business and pick it from Google's list. You get its calendar, with AI to help you write." action={add} /></Card></div>;
  const sum = (f: (b: PostBusiness) => number) => list.reduce((a, b) => a + f(b), 0);
  const cards = [...list].sort((a, b) => b.attention - a.attention || b.waiting - a.waiting || b.upcoming - a.upcoming || b.posted - a.posted || a.name.localeCompare(b.name));
  await nameOwners(owners, cards.slice(0, CARDS_MAX).map((b) => b.ownerId));
  return (
    <div className="space-y-6">
      <ListBar owners={owners} path="/gmb/posts" q={q} shown={list.length} max={PICK_MAX} placeholder="Name, city or address…" />
      {(more || cards.length > CARDS_MAX) && <p className="text-xs text-slate-500">{more && `The numbers cover the newest ${PICK_MAX} businesses. `}{cards.length > CARDS_MAX && `The ${CARDS_MAX} with the most going on are shown. `}Use the search to find another one.</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon="calendar" label="Planned" value={sum((b) => b.upcoming)} note={`In ${list.filter((b) => b.upcoming).length} of ${list.length} businesses`} tone="bg-brand-50 text-brand-700" />
        <Tile icon="clock" label="Waiting for approval" value={sum((b) => b.waiting)} note="Written by a plan" tone="bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300" />
        <Tile icon="alert" label="Need you" value={sum((b) => b.attention)} note="Sent back, or to put up by hand" tone="bg-red-50 text-red-700 dark:bg-red-400/10 dark:text-red-300" />
        <Tile icon="check" label="Posted" value={sum((b) => b.posted)} note="In the last 30 days" tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" />
      </div>
      <section aria-label="Businesses">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><h2 className="pt-1.5 text-base font-semibold text-slate-900">Businesses</h2>{add}</div>
        {cards.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{cards.slice(0, CARDS_MAX).map((b) => <BusinessCard key={b.id} b={b} owner={owners?.all ? <UserName id={b.ownerId} name={owners.nameOf(b.ownerId)} /> : undefined} />)}</div>
          : <Card><EmptyState title="No businesses" {...emptyFor(owners, q, "businesses")} /></Card>}
      </section>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/posts">) {
  return (
    <div>
      <PageHeader eyebrow="Google posts" title={<>Posts <BrandGradient>calendar</BrandGradient></>} description="Plan a month of Google posts, let AI write them, have the client approve, and see what is live." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Overview searchParams={searchParams} /></Suspense>
    </div>
  );
}
