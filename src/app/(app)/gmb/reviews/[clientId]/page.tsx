// One business's reviews: the list with its filters, the replies that wait, posts, templates and the autopilot.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { gbpEnabled } from "@/lib/gmb/gbp-api";
import { monthBars } from "@/lib/gmb/reviews/rules";
import { businessFor, inboxStats, listPosts, listReviewItems, loadClient, loadInbox, waitingDrafts } from "@/lib/gmb/reviews/store";
import { autoOf, EXTENSION_READS, PAGE_SIZE, SHOW, showOf } from "@/lib/gmb/reviews/types";
import { Card, EmptyState, Notice, PageHeader, PanelSkeleton, Ring, buttonClass, cx } from "@/components/ui";
import { CountUp } from "@/components/premium";
import { Icon } from "@/components/icons";
import { OwnerNote } from "@/components/owner";
import { dayText } from "@/components/gmb/business-parts";
import { Stars } from "@/components/gmb/review-finder";
import { Autopilot } from "@/components/gmb/reviews/autopilot";
import { Pager } from "@/components/gmb/reviews/pager";
import { Posts } from "@/components/gmb/reviews/posts";
import { Queue } from "@/components/gmb/reviews/queue";
import { ReadReviews } from "@/components/gmb/reviews/read-reviews";
import { ReviewFeed } from "@/components/gmb/reviews/review-feed";
import { Templates } from "@/components/gmb/reviews/templates";

export const metadata = { title: "Reviews" };
export const maxDuration = 60;

type Stats = Awaited<ReturnType<typeof inboxStats>>;

function Numbers({ s, rating, total }: { s: Stats; rating: number | null; total: number | null }) {
  const rate = s.saved ? s.replied / s.saved : 0, months = monthBars(s.months), top = Math.max(1, ...months.map((m) => m.count));
  const partial = total != null && total > s.saved;
  const average = rating ?? s.average;
  return (
    <Card title="At a glance">
      <div className="grid grid-cols-2 gap-4">
        <div><p className="text-xs font-medium text-slate-500">Rating on Google</p><p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-slate-900">{average != null ? <CountUp to={Math.round(average * 10) / 10} decimals={1} duration={0.9} /> : "–"}</p><Stars rating={average != null ? Math.round(average) : null} size={13} /></div>
        <div className="flex items-center gap-3"><Ring value={rate} color={rate >= 0.8 ? "green" : rate >= 0.5 ? "brand" : "amber"} size={58} label={`${Math.round(rate * 100)}% answered`} /><div><p className="text-xs font-medium text-slate-500">Answered</p><p className="font-mono text-xl font-semibold tabular-nums text-slate-900"><CountUp to={Math.round(rate * 100)} suffix="%" duration={0.9} /></p><p className="text-xs text-slate-500">{s.replied} of {s.saved}</p></div></div>
      </div>
      <ul className="mt-5 space-y-1.5">
        {([[5, s.five], [4, s.four], [3, s.three], [2, s.two], [1, s.one]] as const).map(([n, c]) => (
          <li key={n} className="flex items-center gap-2 text-xs text-slate-600"><span className="w-6 tabular-nums">{n} ★</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--pgx-track)]"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${s.saved ? (c / s.saved) * 100 : 0}%` }} /></span><span className="w-8 text-right font-mono tabular-nums">{c}</span></li>
        ))}
      </ul>
      <p className="mb-2 mt-5 text-xs font-medium text-slate-500">New reviews per month</p>
      <ol className="flex h-24 items-end gap-2">
        {months.map((m) => <li key={m.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-[0.6875rem] text-slate-500"><span className="font-mono tabular-nums text-slate-700">{m.count}</span><span className="w-full rounded-t-md bg-brand-500" style={{ height: `${Math.max(m.count ? 6 : 2, (m.count / top) * 56)}px`, opacity: m.count ? 1 : 0.3 }} />{m.label}</li>)}
      </ol>
      {partial && <p className="mt-3 text-xs leading-5 text-slate-500">Worked out from the {s.saved} saved reviews; Google has {total!.toLocaleString("en-US")}. Dates read from Google Maps are rounded.</p>}
    </Card>
  );
}

async function Body({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_reviews");
  const [{ clientId }, sp] = await Promise.all([params, searchParams]);
  const c = await loadClient(u, clientId);
  if (!c) notFound();
  const show = showOf(sp.show), page = Math.min(2000, Math.max(1, Math.floor(Number(sp.page) || 1)));
  const [business, inbox, list, stats, drafts, posts, templates, aiOn, mailboxes] = await Promise.all([
    businessFor(c), loadInbox(c.id), listReviewItems(u, null, { show, business: c.id, page }), inboxStats(c.id), waitingDrafts(u, null, c.id), listPosts(c.id),
    db.select().from(t.gmbReplyTemplates).where(eq(t.gmbReplyTemplates.clientId, c.id)).orderBy(desc(t.gmbReplyTemplates.updatedAt)), aiEnabled(),
    c.createdBy ? db.select({ id: t.mailboxes.id, email: t.mailboxes.email, status: t.mailboxes.status }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, c.createdBy)) : [],
  ]);
  const items = templates.map((x) => ({ id: x.id, name: x.name, stars: x.stars, text: x.text }));
  const fill = { city: c.city, services: c.keywords };
  const reader = [{ id: c.id, name: c.name, connected: business.connected, readUrl: business.readUrl }];
  const moved = business.connected && inbox?.source === "extension";
  const path = `/gmb/reviews/${c.id}`;

  return (
    <div>
      <PageHeader back={{ href: "/gmb/reviews", label: "Reviews" }} title={c.name} description={[c.address, inbox?.lastReadAt ? `Read ${dayText(inbox.lastReadAt)}` : ""].filter(Boolean).join(" · ")}
        by={<OwnerNote viewer={u} by={[["Added by", c.createdBy]]} />}
        actions={<div className="flex flex-wrap items-start gap-2">
          <ReadReviews businesses={reader} label={inbox ? (business.connected ? "Refresh" : "Read again") : "Read reviews"} variant={inbox ? "secondary" : "primary"} />
          {!!list.total && <a href={`/api/gmb/reviews-csv?business=${c.id}&show=${show}`} className={buttonClass("secondary")}><Icon name="download" size={15} />Download CSV</a>}
          {u.tools.includes("gmb_get_reviews") && <Link href={`/gmb/get-reviews/${c.id}`} className={buttonClass("secondary")}><Icon name="megaphone" size={15} />Get more reviews</Link>}
          {business.googleUrl && <a href={business.googleUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}><Icon name="external" size={15} />View on Google</a>}
        </div>} />
      <div className="space-y-5">
        {inbox?.lastError && <Notice tone="red">The last read did not work, so this list may be out of date: {inbox.lastError}</Notice>}
        {moved && <Notice>This business is connected to Google now. Press Refresh to bring in all its reviews; the ones read from Google Maps make way for them.</Notice>}
        {inbox && !business.connected && (
          <Notice>These are the newest {EXTENSION_READS} reviews the extension reads from Google Maps each time; older ones already saved stay here.{" "}
            {gbpEnabled() ? <><Link href="/gmb/business-profiles" className="font-semibold underline">Connect the Google profile</Link> to bring in all of them and post replies from here.</> : "Reading all of them and posting replies from here start once Google approves PitchGix for its Business Profile API."}</Notice>
        )}
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="min-w-0 space-y-5">
            <Queue drafts={drafts} />
            <Posts posts={posts} business={business} />
            <section aria-label="Reviews">
              {inbox && <nav aria-label="Which reviews" className="mb-3 flex flex-wrap items-center gap-2">
                {SHOW.map((s) => <Link key={s.key} scroll={false} href={s.key === "all" ? path : `${path}?show=${s.key}`} aria-current={show === s.key ? "page" : undefined}
                  className={cx("rounded-full border px-3.5 py-1.5 text-sm font-medium", show === s.key ? "border-transparent bg-btn text-btn-fg" : "border-slate-300 bg-surface text-slate-700 hover:border-slate-400")}>{s.label}{s.key === "needs" && stats.saved > stats.replied ? ` (${stats.saved - stats.replied})` : ""}</Link>)}
              </nav>}
              {show === "deleted" && inbox && <p className="mb-3 text-sm text-slate-500">Watching for deleted reviews since {dayText(inbox.trackingSince)}. {business.connected ? "" : "Without a connected profile a deleted review is only noticed when Google Maps shows the complete list."}</p>}
              {list.items.length ? <ReviewFeed key={`${show}-${page}`} rows={list.items.map((x) => ({ review: x.review, business: x.business }))} templates={items} fill={fill} bulk={business} />
                : <Card><EmptyState title={!inbox ? "No reviews read yet" : show === "needs" ? "Everything is answered" : show === "all" ? "No reviews on Google yet" : "Nothing here"}
                    description={!inbox ? (business.connected ? "Press Read reviews to bring them in from Google." : "Press Read reviews: the PitchGix extension reads them on Google Maps in this browser.") : show === "all" ? "Share the business's review link to get the first ones." : "Pick another filter to see more reviews."}
                    action={!inbox ? undefined : show === "all" ? <Link href="/gmb/review-link" className={buttonClass("primary")}>Make a review link</Link> : undefined} /></Card>}
              <Pager path={path} params={{ show: show === "all" ? undefined : show }} page={page} pages={Math.ceil(list.total / PAGE_SIZE)} />
            </section>
          </div>
          <aside className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-1">
            {!!stats.saved && <Numbers s={stats} rating={inbox?.averageRating ?? null} total={inbox?.total ?? null} />}
            <Autopilot key={JSON.stringify([inbox?.auto, inbox?.mailboxId])} clientId={c.id} connected={business.connected} aiOn={aiOn} saved={autoOf(inbox?.auto)} mailboxId={inbox?.mailboxId ?? null}
              mailboxes={mailboxes.filter((m) => m.status === "active").map((m) => ({ id: m.id, email: m.email }))} ownerIsYou={c.createdBy === u.id} />
            <Templates clientId={c.id} name={c.name} fill={fill} templates={items} samples={list.items.slice(0, 25).map((x) => ({ reviewer: x.review.reviewer, stars: x.review.stars, comment: x.review.comment }))} />
          </aside>
        </div>
      </div>
    </div>
  );
}

export default function Page(props: PageProps<"/gmb/reviews/[clientId]">) {
  return <Suspense fallback={<PanelSkeleton rows={9} />}><Body params={props.params} searchParams={props.searchParams} /></Suspense>;
}
