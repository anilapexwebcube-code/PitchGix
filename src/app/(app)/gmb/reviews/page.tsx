// Reviews: every business's Google reviews in one list, newest first, with the replies that wait for a person.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import Form from "next/form";
import { requireTool } from "@/lib/auth";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { countText } from "@/lib/count";
import { PICK_MAX } from "@/lib/gmb/pick";
import { CARDS_MAX, ListBar, emptyFor, readQ } from "@/components/list-bar";
import { listReviewBusinesses, listReviewItems, waitingDrafts, type BusinessLine } from "@/lib/gmb/reviews/store";
import { chipCounts, inWorkspace, loadWorkspaces } from "@/lib/gmb/birdeye/workspaces";
import { WorkspaceBar } from "@/components/gmb/birdeye/workspaces";
import { PAGE_SIZE, SHOW, showOf } from "@/lib/gmb/reviews/types";
import { Card, EmptyState, Input, PageHeader, PanelSkeleton, Select, buttonClass, cx } from "@/components/ui";
import { BrandGradient, CountUp, GlowCard } from "@/components/premium";
import { Icon, type IconName } from "@/components/icons";
import { OwnerInput, UserName } from "@/components/owner";
import { dayText } from "@/components/gmb/business-parts";
import { AddBusiness } from "@/components/gmb/reviews/add-business";
import { ReadReviews } from "@/components/gmb/reviews/read-reviews";
import { ReviewFeed } from "@/components/gmb/reviews/review-feed";
import { Pager } from "@/components/gmb/reviews/pager";

export const metadata = { title: "Reviews" };
export const maxDuration = 60;

const FIRST = 6;

function Tile({ icon, label, value, note, tone }: { icon: IconName; label: string; value: number; note: string; tone: string }) {
  return (
    <GlowCard near={false} className="flex items-center gap-4 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
      <span className={cx("grid size-11 shrink-0 place-items-center rounded-xl", tone)}><Icon name={icon} size={21} /></span>
      <div className="min-w-0"><p className="text-xs font-medium text-slate-500">{label}</p><p className="font-mono text-2xl font-semibold leading-tight tabular-nums text-slate-900"><CountUp to={value} separator="," duration={0.9} /></p><p className="truncate text-xs text-slate-500">{note}</p></div>
    </GlowCard>
  );
}

function BusinessCard({ b, owner }: { b: BusinessLine; owner?: ReactNode }) {
  return (
    <GlowCard near={false} className="flex h-full flex-col gap-3 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
      <div className="flex items-start gap-3">
        <Link href={`/gmb/reviews/${b.id}`} className="min-w-0 flex-1 font-semibold text-slate-900 hover:text-brand-700"><span className="line-clamp-2">{b.name}</span></Link>
        {b.rating != null && <span className="flex shrink-0 items-center gap-1 text-sm font-semibold tabular-nums text-slate-900"><Icon name="star" size={14} className="text-amber-500" />{b.rating.toFixed(1)}</span>}
      </div>
      <p className="text-xs leading-5 text-slate-500">
        {b.source ? <>{b.saved.toLocaleString("en-US")}{b.total && b.total > b.saved ? ` of ${b.total.toLocaleString("en-US")}` : ""} reviews · <span className={b.unanswered ? "font-semibold text-amber-700 dark:text-amber-300" : ""}>{b.unanswered} without a reply</span><br />Read {dayText(b.lastReadAt)}</> : "Reviews not read yet."}
        {b.connected && " · Google connected"}{b.autopilot && " · Autopilot on"}{owner && <><br />Added by {owner}</>}
      </p>
      {b.error && <p className="line-clamp-2 text-xs text-red-700 dark:text-red-300">{b.error}</p>}
      <div className="mt-auto flex flex-wrap items-start gap-2">
        <ReadReviews businesses={[{ id: b.id, name: b.name, connected: b.connected, readUrl: b.readUrl }]} label={b.source ? "Read again" : "Read reviews"} size="sm" variant={b.source ? "secondary" : "primary"} />
        <Link href={`/gmb/reviews/${b.id}`} className={buttonClass("secondary", "sm")}>Open</Link>
      </div>
    </GlowCard>
  );
}

async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_reviews");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const owners = await ownersFor(u, sp.by), v = viewAs(u, owners), biz = readQ(sp.biz);
  const show = showOf(sp.show), q = one("q").trim().slice(0, 100), stars = [1, 2, 3, 4, 5].find((n) => String(n) === one("stars"));
  const page = Math.min(2000, Math.max(1, Math.floor(Number(one("page")) || 1)));
  const ws = await loadWorkspaces(u, owners, sp.ws);
  const [{ list: everyBusiness, capped, more, total: owned }, everyWaiting] = await Promise.all([listReviewBusinesses(v, { q: biz, workspace: ws.picked }), waitingDrafts(v)]);
  const chips = chipCounts(ws, everyBusiness, capped, owned);
  const businesses = inWorkspace(everyBusiness, ws), waiting = everyWaiting.filter((d) => !(ws.picked || biz) || businesses.some((b) => b.id === d.business.id));
  const business = businesses.find((b) => b.id === one("business"))?.id;
  const { items, total } = await listReviewItems(v, { show, business, stars, q, page, within: ws.picked || biz ? businesses.map((b) => b.id) : undefined });
  const read = businesses.filter((b) => b.source);
  const sum = (f: (b: BusinessLine) => number) => businesses.reduce((a, b) => a + f(b), 0);
  const waitingAll = sum((b) => b.waiting);
  const filtered = !!(q || business || stars || show !== "all");
  const params = { biz: biz || undefined, by: owners?.param || undefined, ws: ws.picked || undefined, show: show === "all" ? undefined : show, business, stars: stars ? String(stars) : undefined, q: q || undefined };
  const cards = [...businesses].sort((a, b) => Number(!!b.source) - Number(!!a.source) || b.unanswered - a.unanswered || a.name.localeCompare(b.name));
  const allCards = one("all") === "1";

  await nameOwners(owners, [...cards.slice(0, CARDS_MAX).map((b) => b.ownerId), ...items.map((x) => x.ownerId)]);
  if (!everyBusiness.length && !owners?.other && !biz) return (
    <div className="space-y-6"><ListBar owners={owners} path="/gmb/reviews" shown={0} />
    <Card><EmptyState title="Bring your first reviews in" description="Type the name of a business and pick it from Google's list. Then PitchGix reads its reviews and helps you answer them." action={<AddBusiness className="w-80 max-w-full text-left" />} /></Card></div>
  );

  return (
    <div className="space-y-6">
      <ListBar owners={owners} path="/gmb/reviews" name="biz" q={biz} shown={everyBusiness.length} max={PICK_MAX} params={{ ws: params.ws, show: params.show, stars: params.stars, q: params.q }} placeholder="Find a business…" />
      {more && <p className="text-xs text-slate-500">The numbers cover the newest {PICK_MAX} businesses. Use the search to find another one.</p>}
      {!owners?.all && <WorkspaceBar path="/gmb/reviews" params={{ by: params.by, show: params.show, stars: params.stars, q: params.q }} me={u.id} picked={ws.picked} {...chips} />}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon="building" label="Businesses" value={businesses.length} note={`${read.length} with reviews read`} tone="bg-brand-50 text-brand-700" />
        <Tile icon="reviews" label="Reviews saved" value={sum((b) => b.saved)} note="Kept even if one is deleted on Google" tone="bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300" />
        <Tile icon="reply" label="Without a reply" value={sum((b) => b.unanswered)} note="Answer these first" tone="bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300" />
        <Tile icon="check" label="Waiting for your OK" value={waitingAll} note="Replies written, not sent" tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" />
      </div>

      {waitingAll > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="font-semibold">{waitingAll} {waitingAll === 1 ? "reply waits" : "replies wait"} for your OK</span>
          {[...new Map(waiting.map((d) => [d.business.id, d.business])).values()].slice(0, 6).map((b) => <Link key={b.id} href={`/gmb/reviews/${b.id}#queue`} className="underline">{b.name}</Link>)}
        </div>
      )}

      <section aria-label="Businesses">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <h2 className="pt-1.5 text-base font-semibold text-slate-900">Businesses</h2>
          <div className="flex flex-wrap items-start gap-2">
            <AddBusiness className="w-72 max-w-full" />
            {read.length > 1 && <ReadReviews businesses={read.slice(0, 25).map((b) => ({ id: b.id, name: b.name, connected: b.connected, readUrl: b.readUrl }))} label={read.length > 25 ? "Read the first 25 again" : "Read all again"} />}
          </div>
        </div>
        {cards.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{cards.slice(0, allCards ? CARDS_MAX : FIRST).map((b) => <BusinessCard key={b.id} b={b} owner={owners?.all ? <UserName id={b.ownerId} name={owners.nameOf(b.ownerId)} /> : undefined} />)}</div>
          : <Card><EmptyState title="No businesses" description={ws.picked ? "This workspace has no business yet. Pick it on a card in All businesses." : emptyFor(owners, biz, "businesses")?.description} /></Card>}
        {cards.length > FIRST && <p className="mt-3 text-sm"><Link scroll={false} href={{ pathname: "/gmb/reviews", query: clean({ ...params, all: allCards ? undefined : "1" }) }} className="font-medium text-brand-700 hover:underline">{allCards ? "Show fewer" : cards.length > CARDS_MAX ? `Show ${CARDS_MAX} of ${cards.length} businesses` : `Show all ${cards.length} businesses`}</Link></p>}
      </section>

      <section aria-label="Reviews">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-base font-semibold text-slate-900">Latest reviews</h2><p className="text-sm text-slate-500">{countText(total)} found, newest first</p></div>
          <Form action="/gmb/reviews" role="search" scroll={false} className="flex flex-wrap items-center gap-2">
            <OwnerInput owners={owners} />
            {biz && <input type="hidden" name="biz" value={biz} />}
            {ws.picked && <input type="hidden" name="ws" value={ws.picked} />}
            <Input name="q" type="search" defaultValue={q} key={q} placeholder="Search words or a name…" aria-label="Search reviews" className="w-52 min-w-0" />
            <Select name="business" defaultValue={business ?? ""} aria-label="Business" className="w-48">
              <option value="">All businesses</option>
              {/* grouped by workspace when there are any */}
              {ws.list.map((w) => ({ w, list: read.filter((b) => ws.of.get(b.id) === w.id) })).filter((g) => g.list.length).map((g) => <optgroup key={g.w.id} label={g.w.name}>{g.list.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>)}
              {read.filter((b) => !ws.of.has(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
            <Select name="stars" defaultValue={stars ? String(stars) : ""} aria-label="Rating" className="w-32"><option value="">Any rating</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {n === 1 ? "star" : "stars"}</option>)}</Select>
            <Select name="show" defaultValue={show} aria-label="Which reviews" className="w-36">{SHOW.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select>
            <button className={buttonClass("secondary")}>Apply</button>
            {filtered && <Link scroll={false} href={{ pathname: "/gmb/reviews", query: clean({ by: params.by, ws: params.ws }) }} className="text-sm font-medium text-brand-700 hover:underline">Clear</Link>}
          </Form>
        </div>
        {items.length ? <ReviewFeed showBusiness rows={items.map((x) => ({ review: x.review, business: x.business, owner: owners?.all ? <UserName id={x.ownerId} name={owners.nameOf(x.ownerId)} /> : undefined }))} />
          : <Card><EmptyState title={filtered ? "No review matches" : "No reviews yet"} description={filtered ? "Try another word, rating or business." : "Press Read reviews on a business above."} /></Card>}
        <Pager path="/gmb/reviews" params={params} page={page} pages={Math.ceil(total / PAGE_SIZE)} />
      </section>
    </div>
  );
}

const clean = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter((e): e is [string, string] => !!e[1]));

export default function Page({ searchParams }: PageProps<"/gmb/reviews">) {
  return (
    <div>
      <PageHeader eyebrow="Reputation" title={<>Reviews <BrandGradient>inbox</BrandGradient></>} description="Every business's Google reviews in one place. Answer them, let the autopilot help, and turn the good ones into posts." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Inbox searchParams={searchParams} /></Suspense>
    </div>
  );
}
