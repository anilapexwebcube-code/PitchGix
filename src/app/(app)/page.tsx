// The main dashboard: every tool the user has on one page. What needs a person, the key numbers, what runs next,
// the businesses and the tools. The sales numbers have a page of their own, /sales.
import { Suspense, cache } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { getLook } from "@/lib/look/store";
import { totalsSince } from "@/lib/stats";
import { needsReplyCount } from "@/lib/inbox-queries";
import { recentWork, workPerDay, workPerUser } from "@/lib/activity";
import { comingUp, dashboardCounts, POOR_SITE, type Counts, type Upcoming } from "@/lib/dashboard";
import { listBusinesses } from "@/lib/gmb/businesses";
import { countText } from "@/lib/count";
import { showTime } from "@/lib/gmb/posts/rules";
import { hasBusinesses, TOOLS, type ToolKey } from "@/lib/tools";
import { ownersFor, viewAs } from "@/lib/owners";
import type { Viewer } from "@/lib/scope";
import { GMB_MENU, MENUS } from "@/lib/menu";
import { Card, EmptyState, LinkButton, PanelSkeleton, Skeleton, Table, Td, Th, buttonClass, cx } from "@/components/ui";
import { Icon, InlineIcon, type IconName } from "@/components/icons";
import { GRACE_DAYS } from "@/lib/link-building/credit-accounts";
import { AuroraBackdrop, BrandGradient, CountUp, GlowCard, GlowLink } from "@/components/premium";
import { DailyBars } from "@/components/bar-chart";
import { Initials, OwnerFilter, UserName } from "@/components/owner";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { Rating, ScoreRing } from "@/components/gmb/business-parts";

export const metadata = { title: "Dashboard" };

type Search = Promise<Record<string, string | string[] | undefined>>;
type Props = { searchParams: Search };
const RANGES = [7, 30, 90];
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
const fmt = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// ---------- who is looking, at what ----------

/** The user, the days and whose data: an admin starts with their own and can pick a user or everyone (?by=). */
async function view(searchParams: Search) {
  const u = await requireUser();
  if (!u.tools.length) redirect("/welcome");
  const sp = await searchParams;
  const range = RANGES.includes(Number(sp.range)) ? Number(sp.range) : 30;
  const owners = await ownersFor(u, sp.by), admin = !!owners, seen = viewAs(u, owners);
  const viewer: Viewer = { id: seen.id, role: owners?.all ? "admin" : "member" };
  const withBy = (path: string, by: string | undefined) => (by ? `${path}${path.includes("?") ? "&" : "?"}by=${by}` : path);
  return {
    u, tools: u.tools, admin, owners, viewer, range, everyone: !!owners?.all,
    /** the admin's own data (a member's always is) */
    own: !owners?.other,
    /** another user's name, while an admin looks at their data */
    person: owners && !owners.all && owners.other ? owners.name : "",
    /** The same choice on the page a link opens. */
    to: (path: string) => withBy(path, owners?.param),
    /** The same for the admin pages that start with everyone's data. */
    toAll: (path: string) => withBy(path, owners && !owners.all ? (owners.other ? owners.by : "me") : ""),
    has: (k: ToolKey) => u.tools.includes(k),
  };
}
type View = Awaited<ReturnType<typeof view>>;

// one query for the page, however many parts ask for it
const countsFor = cache((id: string, role: Viewer["role"], tools: string, range: number, adminLinks: boolean) =>
  dashboardCounts({ id, role }, tools.split(",") as ToolKey[], daysAgo(range), daysAgo(2 * range), { adminLinks }));
const counts = (v: View) => countsFor(v.viewer.id, v.viewer.role, v.tools.join(), v.range, v.admin && v.own);
const waitingFor = cache((id: string, role: Viewer["role"]) => needsReplyCount({ id, role }));
const zone = cache(async () => (await getSettings()).timezone || "UTC");

// ---------- what needs a person ----------

type Todo = { n: number; text: string; note: string; icon: IconName; href: string; urgent?: boolean };

async function todos(v: View): Promise<Todo[]> {
  const [c, replies] = await Promise.all([counts(v), v.has("outreach") ? waitingFor(v.viewer.id, v.viewer.role) : 0]);
  const links = (path: string) => (v.person ? v.toAll(path) : path);
  const all: Todo[] = [
    { n: c.mailboxesBroken, text: plural(c.mailboxesBroken, "mailbox has stopped", "mailboxes have stopped"), note: "No email goes out from it until it is fixed", icon: "mailboxes", href: v.to("/mailboxes"), urgent: true },
    { n: c.googleBroken, text: plural(c.googleBroken, "Google account to connect again", "Google accounts to connect again"), note: "Google refused the sign-in", icon: "store", href: "/gmb/businesses/google", urgent: true },
    { n: c.leadsWaiting, text: plural(c.leadsWaiting, "audit request waits", "audit requests wait"), note: "From the audit form on your website", icon: "code", href: v.to("/gmb/audit-widget") },
    { n: replies, text: plural(replies, "email reply to answer", "email replies to answer"), note: "From your campaigns", icon: "inbox", href: v.to("/inbox") },
    { n: c.toAnswer, text: plural(c.toAnswer, "review without a reply", "reviews without a reply"), note: c.lowToAnswer ? `${fmt(c.lowToAnswer)} with 3 stars or less` : "None with 3 stars or less", icon: "reviews", href: v.to("/gmb/reviews?show=needs"), urgent: c.lowToAnswer > 0 },
    { n: c.drafts, text: plural(c.drafts, "review reply to approve", "review replies to approve"), note: "Written by the autopilot", icon: "check", href: v.to("/gmb/reviews") },
    { n: c.postsAttention, text: plural(c.postsAttention, "post needs you", "posts need you"), note: "Sent back, failed, or to put up by hand", icon: "alert", href: v.to("/gmb/posts"), urgent: true },
    { n: c.postsWaiting, text: plural(c.postsWaiting, "planned post to approve", "planned posts to approve"), note: "Written by the auto posting plan", icon: "calendar", href: v.to("/gmb/posts") },
    { n: c.notes, text: plural(c.notes, "private note to read", "private notes to read"), note: "From customers, not shown on Google", icon: "megaphone", href: v.to("/gmb/get-reviews") },
    { n: c.sitesPoor, text: plural(c.sitesPoor, `website below ${POOR_SITE} health`, `websites below ${POOR_SITE} health`), note: "In the newest Site audit", icon: "globe", href: v.to("/gmb/site-audit") },
    // admins approve, start and publish everyone's; the user of a campaign fixes one that was sent back
    ...(v.admin ? [
      { n: c.linksWaiting, text: plural(c.linksWaiting, "link campaign to approve", "link campaigns to approve"), note: "Sent by its user in Link Building", icon: "link" as const, href: links("/link-building/all") },
      { n: c.linksApproved, text: plural(c.linksApproved, "link campaign to start", "link campaigns to start"), note: "Approved, not started yet", icon: "link" as const, href: links("/link-building/all") },
      { n: c.linksLate, text: plural(c.linksLate, "planned link is late", "planned links are late"), note: "Its day has passed and it is not published", icon: "clock" as const, href: links("/link-building/links?status=planned") },
      { n: c.creditAsks, text: plural(c.creditAsks, "credit request to answer", "credit requests to answer"), note: "Users ask for link building, audit or grid credits", icon: "dollar" as const, href: links("/credits") },
      { n: c.packagesUnpaid, text: plural(c.packagesUnpaid, "user's package was not paid", "users' packages were not paid"), note: `The card could not be charged. A package ends after ${GRACE_DAYS} days`, icon: "dollar" as const, href: links("/credits/manage"), urgent: true },
    ] : []),
    { n: v.everyone ? 0 : c.linksRejected, text: plural(c.linksRejected, "link campaign was sent back", "link campaigns were sent back"), note: "Read the reason, fix it and submit it again", icon: "link", href: v.admin ? v.toAll("/link-building/all") : "/link-building", urgent: true },
  ];
  return all.filter((x) => x.n > 0);
}

// ---------- top of the page ----------

const ACTIONS: { tool: ToolKey; label: string; href: string; icon: IconName }[] = [
  { tool: "gmb_grid_scan", label: "New map scan", href: "/gmb/grid-scan/new", icon: "pin" },
  { tool: "gmb_deep_audit", label: "New deep audit", href: "/gmb/deep-audit/new", icon: "layers" },
  { tool: "gmb_site_audit", label: "Audit a website", href: "/gmb/site-audit/new", icon: "globe" },
  { tool: "gmb_posts", label: "Plan a post", href: "/gmb/posts", icon: "calendar" },
  { tool: "gmb_audit", label: "Audit a business", href: "/gmb/audit/new", icon: "audit" },
  { tool: "gmb_get_reviews", label: "Ask for reviews", href: "/gmb/get-reviews", icon: "megaphone" },
  { tool: "gmb_review_reply", label: "Reply to a review", href: "/gmb/review-replies", icon: "star" },
  { tool: "gmb_meta_tags", label: "Write meta tags", href: "/gmb/meta-tags", icon: "tag" },
  { tool: "gmb_review_link", label: "Make a review link", href: "/gmb/review-link", icon: "qr" },
  { tool: "gmb_suspension_check", label: "Check a profile", href: "/gmb/suspension-check", icon: "shieldAlert" },
  { tool: "outreach", label: "New campaign", href: "/campaigns/new", icon: "campaigns" },
  { tool: "link_building", label: "New link campaign", href: "/link-building/new", icon: "link" },
];

async function Summary({ searchParams }: Props) {
  const v = await view(searchParams), n = (await todos(v)).reduce((a, x) => a + x.n, 0);
  return <>{n ? <><strong className="font-semibold text-slate-900">{fmt(n)} {plural(n, "thing needs", "things need")} {v.person || "you"}</strong> right now.</> : `Nothing is waiting for ${v.person || "you"} right now.`}{v.everyone && " You see every user's data."}{v.person && <> You see {v.person}&apos;s data.</>}</>;
}

async function Hero({ searchParams }: Props) {
  const v = await view(searchParams), tz = await zone(), now = new Date();
  const hour = Number(now.toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: tz }));
  const [main, ...more] = ACTIONS.filter((a) => v.has(a.tool)).slice(0, 4);
  return (
    <>
      <p className="text-[0.8125rem] font-medium text-slate-600">{now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: tz })}</p>
      <h1 className="mt-1 text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-slate-900 sm:text-[2rem]">{hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, <BrandGradient>{v.u.name.split(/\s+/)[0]}</BrandGradient></h1>
      {/* a div: the loading bar is one too, and a <p> cannot hold it */}
      <div className="mt-1.5 min-h-6 text-[0.9375rem] text-slate-600"><Suspense fallback={<Skeleton className="inline-block h-4 w-56 align-middle" />}><Summary searchParams={searchParams} /></Suspense></div>
      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        {main && <GlowLink href={main.href} className="h-10 px-4 text-sm"><span className="flex items-center gap-2"><Icon name={main.icon} size={17} />{main.label}</span></GlowLink>}
        {more.map((a) => <Link key={a.href} href={a.href} className={cx(buttonClass("secondary"), "h-10 px-4")}><Icon name={a.icon} size={16} />{a.label}</Link>)}
      </div>
    </>
  );
}

async function Filters({ searchParams }: Props) {
  const v = await view(searchParams);
  const href = (range: number) => v.to(range === 30 ? "/" : `/?range=${range}`);
  return (
    <>
      <OwnerFilter owners={v.owners} path="/" params={{ range: v.range === 30 ? undefined : String(v.range) }} />
      <nav aria-label="Time range" className="pgx-seg">
        {RANGES.map((r) => <Link key={r} href={href(r)} scroll={false} aria-current={r === v.range ? "true" : undefined}>{r} days</Link>)}
      </nav>
    </>
  );
}

// ---------- key numbers ----------

function Tile({ icon, tone, label, value, decimals, sub, before, href }: { icon: IconName; tone: string; label: string; value: number | null; decimals?: number; sub: string; before?: number; href: string }) {
  const change = value != null && before ? Math.round(((value - before) / before) * 100) : null;
  return (
    <Link href={href} className="pgx-press block h-full rounded-2xl">
      <GlowCard className="flex h-full items-start gap-3.5 p-5 transition-colors hover:border-brand-400">
        <span className={cx("grid size-11 shrink-0 place-items-center rounded-xl", tone)}><Icon name={icon} size={21} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.8125rem] font-medium text-slate-500">{label}</span>
          <span className="flex flex-wrap items-baseline gap-x-2.5">
            <span className="font-mono text-[1.75rem] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-slate-900">{value == null ? "–" : <CountUp to={value} decimals={decimals} separator="," duration={0.9} />}</span>
            {change !== null && change !== 0 && (
              <span className={cx("whitespace-nowrap text-xs font-semibold", change > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-slate-600")} title="Against the same number of days before">
                <span className="sr-only">{change > 0 ? "Up" : "Down"} </span><InlineIcon name={change > 0 ? "sortUp" : "sortDown"} className="mr-0.5" />{fmt(Math.abs(change))}%
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">{sub}</span>
        </span>
      </GlowCard>
    </Link>
  );
}

const AUDIT_TOOLS: ToolKey[] = ["gmb_audit", "gmb_grid_scan", "gmb_deep_audit", "gmb_site_audit"];

async function Numbers({ searchParams }: Props) {
  const v = await view(searchParams);
  const [c, mail] = await Promise.all([
    counts(v),
    v.has("outreach") ? totalsSince(v.viewer, daysAgo(v.range), daysAgo(v.range * 2)) : null,
  ]);
  const [sent, both] = mail ?? [null, null];
  const audits = c.audits + c.scans + c.deeps + c.crawls;
  const auditTool = TOOLS.find((x) => x.key === [...AUDIT_TOOLS].sort((a, b) => auditCount(c, b) - auditCount(c, a)).find((k) => v.has(k)));
  const tiles = [
    hasBusinesses(v.tools) && <Tile key="b" icon="building" tone="bg-brand-50 text-brand-700" label="Businesses" value={c.businesses} sub={c.businessesNew ? `${fmt(c.businessesNew)} added in ${v.range} days` : `None added in ${v.range} days`} href={v.to("/gmb/businesses")} />,
    v.has("gmb_reviews") && <Tile key="r" icon="reviews" tone="bg-amber-50 text-amber-800" label="Average rating" value={c.reviews ? c.rating : null} decimals={1} sub={c.reviews ? `${fmt(c.reviews)} reviews saved, ${fmt(c.reviewsNew)} new` : "No reviews read yet"} href={v.to("/gmb/reviews")} />,
    auditTool && <Tile key="a" icon="audit" tone="bg-violet-50 text-violet-700" label="Audits and scans" value={audits} before={c.auditsBefore + c.scansBefore + c.deepsBefore + c.crawlsBefore} sub={`In ${v.range} days`} href={v.to(auditTool.href)} />,
    sent && both && <Tile key="s" icon="send" tone="bg-sky-50 text-sky-700" label="Emails sent" value={sent.sent} before={both.sent - sent.sent} sub={sent.sent ? `${((sent.replied / sent.sent) * 100).toFixed(1)}% replied, in ${v.range} days` : `None in ${v.range} days`} href={v.to("/sales")} />,
    v.has("gmb_posts") && <Tile key="p" icon="calendar" tone="bg-emerald-50 text-emerald-700" label="Posts on Google" value={c.posted} sub={`In ${v.range} days, ${fmt(c.postsPlanned)} planned`} href={v.to("/gmb/posts")} />,
    v.has("gmb_get_reviews") && <Tile key="g" icon="megaphone" tone="bg-sky-50 text-sky-700" label="Reviews asked for" value={c.asked} sub={`In ${v.range} days`} href={v.to("/gmb/get-reviews")} />,
    // seen by people who have few other tools
    sent && both && <Tile key="rr" icon="reply" tone="bg-emerald-50 text-emerald-700" label="Replies received" value={sent.replied} before={both.replied - sent.replied} sub={`In ${v.range} days`} href={v.to("/inbox")} />,
    sent && <Tile key="c" icon="campaigns" tone="bg-violet-50 text-violet-700" label="Active campaigns" value={c.campaigns} sub="Sending now" href={v.to("/campaigns")} />,
    v.has("link_building") && <Tile key="l" icon="link" tone="bg-brand-50 text-brand-700" label="Links published" value={c.linksPosted} sub={`In ${v.range} days, ${fmt(c.linksActive)} active ${plural(c.linksActive, "campaign", "campaigns")}`} href={v.to("/link-building/links?status=published")} />,
  ].filter(Boolean).slice(0, 4);
  if (!tiles.length) return null;
  return <section aria-label="Key numbers" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-4">{tiles}</section>;
}
const auditCount = (c: Counts, k: ToolKey) => ({ gmb_audit: c.audits, gmb_grid_scan: c.scans, gmb_deep_audit: c.deeps, gmb_site_audit: c.crawls } as Partial<Record<ToolKey, number>>)[k] ?? 0;

// ---------- needs you ----------

async function NeedsYou({ searchParams }: Props) {
  const v = await view(searchParams), list = await todos(v);
  if (!list.length) {
    return (
      <Card>
        <p className="flex items-center gap-3 text-sm text-slate-600"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Icon name="check" size={18} /></span><span><b className="font-semibold text-slate-900">{v.own ? "You are all caught up." : v.person ? `Nothing waits for ${v.person}.` : "Nothing waits for any user."}</b> Reviews, replies, requests and posts that need {v.own ? "you" : "a person"} show up here.</span></p>
      </Card>
    );
  }
  return (
    <Card title={v.own ? "Needs you" : v.person ? `Waiting for ${v.person}` : "Waiting, for all users"} description="Everything that waits for a person, from every tool.">
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,270px),1fr))] gap-3">
        {list.map((x) => (
          <li key={x.text}>
            <Link href={x.href} className="pgx-press group flex h-full items-center gap-3 rounded-[var(--pgx-r-ctl)] border border-line p-3 transition-colors hover:border-brand-400 hover:bg-surface-2">
              <span className={cx("grid size-10 shrink-0 place-items-center rounded-[var(--pgx-r-ctl)]", x.urgent ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800")}><Icon name={x.icon} size={19} /></span>
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold text-slate-900"><span className="tabular-nums">{fmt(x.n)}</span> {x.text}</span>
                <span className="block text-xs text-slate-500">{x.note}</span>
              </span>
              <Icon name="chevronRight" size={16} className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---------- work per day, coming up ----------

async function Work({ searchParams }: Props) {
  const v = await view(searchParams), series = await workPerDay(v.viewer, v.range, await zone());
  const n = series.reduce((a, d) => a + d.value, 0);
  return (
    <Card title="Work per day" className="h-full" description={`${fmt(n)} ${plural(n, "thing", "things")} done in ${v.range} days${v.everyone ? " by all users" : ""}: audits, scans, replies, posts, campaigns and more.`}
      actions={v.admin && <More href={`${v.toAll("/activity")}#who`}>All activity</More>}>
      <DailyBars label="Things done" data={series} />
    </Card>
  );
}

const More = ({ href, children }: { href: string; children: React.ReactNode }) => <Link href={href} className="inline-flex items-center gap-1 whitespace-nowrap text-[0.8125rem] font-medium text-brand-600 hover:text-brand-700">{children} <Icon name="arrowRight" size={14} /></Link>;

const NEXT: Record<Upcoming["kind"], { icon: IconName; tone: string }> = {
  post: { icon: "calendar", tone: "bg-emerald-50 text-emerald-700" }, scan: { icon: "pin", tone: "bg-brand-50 text-brand-700" }, ask: { icon: "megaphone", tone: "bg-sky-50 text-sky-700" },
};

const PLAN_MORE: { tool: ToolKey; label: string; note: string; href: string }[] = [
  { tool: "gmb_posts", label: "Plan a Google post", note: "Write it now, pick the day it goes up", href: "/gmb/posts" },
  { tool: "gmb_grid_scan", label: "Schedule a map scan", note: "Repeat a scan every week or month", href: "/gmb/grid-scan?tab=scheduled" },
  { tool: "gmb_get_reviews", label: "Ask for reviews on its own", note: "An email the day after the job is done", href: "/gmb/get-reviews" },
];

async function ComingUp({ searchParams }: Props) {
  const v = await view(searchParams), tz = await zone(), list = await comingUp(v.viewer, v.tools, 4);
  const more = PLAN_MORE.filter((x) => v.has(x.tool)).slice(0, 4 - list.length);
  const row = "flex h-full items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-surface-2";
  return (
    <Card title="Coming up" className="flex h-full flex-col [&>:last-child]:flex-1" padded={false} description={`What runs on its own next. Times are for ${tz}.`}>
      {/* the rows share the height of the card, so few of them leave no gap */}
      <ul className="grid h-full auto-rows-fr grid-cols-[minmax(0,1fr)] divide-y divide-line">
        {list.map((x) => (
          <li key={x.kind + x.id}>
            <Link href={x.href} className={row}>
              <span className={cx("grid size-9 shrink-0 place-items-center rounded-[var(--pgx-r-ctl)]", NEXT[x.kind].tone)}><Icon name={NEXT[x.kind].icon} size={17} /></span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium text-slate-900">{x.business || "A business"}</span><span className="block truncate text-xs text-slate-500">{x.text}</span></span>
              <span className="shrink-0 text-right text-xs tabular-nums text-slate-600">{showTime(x.at, tz)}</span>
            </Link>
          </li>
        ))}
        {more.map((x) => (
          <li key={x.tool}>
            <Link href={x.href} className={row}>
              <span className="grid size-9 shrink-0 place-items-center rounded-[var(--pgx-r-ctl)] border border-dashed border-line text-slate-500"><Icon name="plus" size={17} /></span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium text-brand-700">{x.label}</span><span className="block truncate text-xs text-slate-500">{x.note}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---------- businesses, people, recent work ----------

async function Businesses({ searchParams }: Props) {
  const v = await view(searchParams);
  const { businesses, total } = await listBusinesses(v.viewer, { limit: 60 }), rows = businesses.slice(0, 6);
  return (
    <Card title={v.own ? "Your businesses" : "Businesses"} padded={false} description="The ones worked on last, with the score of the newest scan and audit."
      actions={<More href={v.to("/gmb/businesses")}>{total > rows.length ? `All ${countText(total)}` : "View all"}</More>}>
      {rows.length ? (
        <Table>
          <thead><tr><Th className="pl-5">Business</Th><Th>Google rating</Th><Th>Map score</Th><Th>Profile audit</Th>{v.everyone && <Th>Added by</Th>}<Th className="pr-5 text-right">Last work</Th></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <Td className="pl-5">
                  <Link href={`/gmb/businesses/${b.id}`} className="flex min-w-[210px] items-center gap-3">
                    <BizPhoto name={b.name} photo={b.photo} size={38} />
                    <span className="min-w-0">
                      <span className="line-clamp-1 font-semibold text-slate-900">{b.name}</span>
                      <span className="line-clamp-1 text-xs text-slate-500">{[b.category, b.city].filter(Boolean).join(", ")}</span>
                    </span>
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">{b.rating != null ? <Rating rating={b.rating} reviews={b.reviews} /> : <span className="text-xs text-slate-500">No rating yet</span>}</Td>
                <Td>{b.map?.score != null ? <ScoreRing score={b.map.score} size={42} label={`Map score ${b.map.score} of 50`} /> : <span className="text-xs text-slate-500">No scan yet</span>}</Td>
                <Td>{b.audit?.score != null ? <ScoreRing score={b.audit.score} max={100} size={42} label={`Profile audit score ${b.audit.score} of 100`} /> : <span className="text-xs text-slate-500">No audit yet</span>}</Td>
                {v.everyone && <Td className="whitespace-nowrap text-[0.8125rem] text-slate-600">{b.ownerId === v.u.id ? "You" : <UserName id={b.ownerName ? b.ownerId : null} name={b.ownerName ?? "A removed user"} />}</Td>}
                <Td className="whitespace-nowrap pr-5 text-right text-xs tabular-nums text-slate-500">{ago(b.lastActivity)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EmptyState title="Add your first business" description="Its map score, audits, reviews and posts then sit together on one page." action={<LinkButton href="/gmb/businesses">Open Businesses</LinkButton>} />}
    </Card>
  );
}

/** "12m ago", "3h ago", "2d ago", else a date. */
function ago(d: Date) {
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d ago`;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

/** Admins, when they look at everyone: who did how much. */
async function People({ searchParams }: Props) {
  const v = await view(searchParams);
  if (!v.everyone) return null;
  const users = await workPerUser(daysAgo(v.range), 5), top = Math.max(1, users[0]?.n ?? 1);
  if (users.length < 2) return null;
  return (
    <Card title="Who did what" className="h-full" description={`Things done per user in ${v.range} days.`} actions={<More href="/users">All users</More>}>
      <ul className="space-y-3.5">
        {users.map((u) => (
          <li key={u.id}>
            <Link href={`/users/${u.id}`} className="group flex items-center gap-3 text-sm">
              <Initials name={u.name} size={32} />
              <span className="min-w-0 flex-1">
                <span className="mb-1 flex items-baseline justify-between gap-3"><span className="truncate font-medium text-slate-900 group-hover:text-brand-700"><UserName id={u.id} name={u.name} within />{u.id === v.u.id && <span className="font-normal text-slate-500"> (you)</span>}</span><span className="shrink-0 text-xs text-slate-500"><b className="font-semibold tabular-nums text-slate-900">{fmt(u.n)}</b>{u.last ? ` · ${ago(u.last)}` : ""}</span></span>
                <span className="block h-1.5 rounded-full bg-[var(--pgx-track)]"><span className="pgx-bar block h-1.5 rounded-full bg-[var(--pgx-chart)]" style={{ width: `${(u.n / top) * 100}%` }} /></span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

async function Recent({ searchParams, narrow = false }: Props & { narrow?: boolean }) {
  const v = await view(searchParams), items = await recentWork(v.viewer, narrow ? 4 : v.everyone ? 5 : 8);
  return (
    <Card title={v.own ? "Your latest work" : "Latest work"} padded={false} className="h-full">
      {items.length ? (
        <ol className={v.everyone || narrow ? "divide-y divide-line" : "grid grid-cols-1 gap-x-6 py-1.5 lg:grid-cols-2"}>
          {items.map((i) => (
            <li key={i.id} className="flex min-w-0 items-start gap-3 px-5 py-3 text-[0.8125rem] leading-snug">
              {v.everyone && <Initials name={i.auto ? "Automatic" : i.userName ?? "Removed user"} size={28} />}
              <span className="min-w-0 flex-1 text-slate-600">
                <span className="line-clamp-2 break-words">{i.text}{i.what && <>: {i.href ? <Link href={i.href} className="font-medium text-brand-700 hover:underline">{i.what}</Link> : <span className="font-medium text-slate-900">{i.what}</span>}</>}</span>
                {v.everyone && <span className="text-xs text-slate-500">{i.userId === v.u.id ? "You" : <UserName id={i.userName ? i.userId : null} name={i.auto ? "Automatic" : i.userName ?? "A removed user"} />}</span>}
              </span>
              <span className="shrink-0 text-xs tabular-nums text-slate-500">{ago(i.at)}</span>
            </li>
          ))}
        </ol>
      ) : <EmptyState title="No work yet" description="Audits, scans, replies and posts show here as you make them." />}
    </Card>
  );
}

// ---------- tools ----------

/** One live line per tool; a tool that saves nothing says what it is for. */
const lineOf = (c: Counts, range: number): Record<ToolKey, string> => ({
  outreach: `${fmt(c.campaigns)} active ${plural(c.campaigns, "campaign", "campaigns")}`,
  link_building: c.linksActive || c.linksWaiting ? `${fmt(c.linksActive)} active, ${fmt(c.linksWaiting)} waiting for approval` : "Plan citations and blog links",
  gmb_reviews: `${fmt(c.reviews)} saved, ${fmt(c.toAnswer)} to answer`,
  gmb_get_reviews: `${fmt(c.customers)} ${plural(c.customers, "customer", "customers")}, ${fmt(c.asked)} asked in ${range} days`,
  gmb_posts: `${fmt(c.postsPlanned)} planned, ${fmt(c.posted)} posted in ${range} days`,
  gmb_rank_alerts: `${fmt(c.rankSites)} ${plural(c.rankSites, "website", "websites")}, ${fmt(c.rankUnread)} unread ${plural(c.rankUnread, "alert", "alerts")}`,
  gmb_audit: `${fmt(c.auditsAll)} ${plural(c.auditsAll, "audit", "audits")} so far`,
  gmb_grid_scan: `${fmt(c.scansAll)} ${plural(c.scansAll, "scan", "scans")} so far`,
  gmb_deep_audit: `${fmt(c.deepsAll)} ${plural(c.deepsAll, "audit", "audits")} so far`,
  gmb_audit_widget: `${fmt(c.leadsNew)} ${plural(c.leadsNew, "request", "requests")} in ${range} days`,
  gmb_site_audit: `${fmt(c.sites)} ${plural(c.sites, "website", "websites")}`,
  gmb_suspension_check: "Check a profile against Google's rules",
  gmb_review_link: "Link and QR code to print",
  gmb_meta_tags: "Titles and descriptions for a page",
  gmb_review_reply: "Write a reply to one review",
});

async function Tools({ searchParams }: Props) {
  const v = await view(searchParams), [c, { labels }] = await Promise.all([counts(v), getLook()]);
  const line = lineOf(c, v.range), order = Object.keys(GMB_MENU);
  const mine = TOOLS.filter((x) => v.has(x.key)).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const name = (x: (typeof TOOLS)[number]) => (x.key === "outreach" ? labels["menu:sales"] ?? MENUS.sales : x.key === "link_building" ? labels["menu:links"] ?? MENUS.links : labels[x.href] ?? GMB_MENU[x.key]?.label ?? x.label);
  return (
    <section aria-labelledby="tools">
      <h2 id="tools" className="mb-3 text-base font-semibold text-slate-900">Your tools</h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-3">
        {mine.map((x) => (
          <li key={x.key}>
            <Link href={x.href} className="pgx-press group flex h-full items-center gap-3 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 transition-colors hover:border-brand-400">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-btn group-hover:text-btn-fg"><Icon name={x.icon} size={19} /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{name(x)}</span><span className="line-clamp-2 text-xs text-slate-500">{line[x.key]}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- the page ----------

const PLANS: ToolKey[] = ["gmb_posts", "gmb_grid_scan", "gmb_get_reviews"];

/** Beside the chart: what comes next, or the latest work of people whose tools do not plan ahead. */
async function Middle({ searchParams }: Props) {
  const v = await view(searchParams), plans = PLANS.some(v.has);
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0"><Suspense fallback={<PanelSkeleton rows={6} />}><Work searchParams={searchParams} /></Suspense></div>
      <div className="min-w-0"><Suspense fallback={<PanelSkeleton rows={6} />}>{plans ? <ComingUp searchParams={searchParams} /> : <Recent searchParams={searchParams} narrow />}</Suspense></div>
    </div>
  );
}

/** Businesses are shown only to people with a tool that keeps them. */
async function Lower({ searchParams }: Props) {
  const v = await view(searchParams);
  return (
    <>
      {hasBusinesses(v.tools) && <Suspense fallback={<PanelSkeleton rows={7} />}><Businesses searchParams={searchParams} /></Suspense>}
      <div className={cx("grid grid-cols-1 gap-4", v.everyone && "xl:grid-cols-[repeat(auto-fit,minmax(400px,1fr))]")}>
        <Suspense fallback={<PanelSkeleton rows={4} />}><People searchParams={searchParams} /></Suspense>
        {(v.everyone || PLANS.some(v.has)) && <Suspense fallback={<PanelSkeleton rows={5} />}><Recent searchParams={searchParams} /></Suspense>}
      </div>
    </>
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  const p = { searchParams: searchParams as Search };
  return (
    <div className="space-y-5">
      <section className="pgx-rise relative isolate overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)] sm:p-7">
        <AuroraBackdrop fill />
        <Suspense fallback={<div className="space-y-3"><Skeleton className="h-4 w-40" /><Skeleton className="h-9 w-72 max-w-full" /><Skeleton className="h-4 w-56" /><Skeleton className="h-10 w-80 max-w-full" /></div>}><Hero {...p} /></Suspense>
      </section>
      <Suspense fallback={<PanelSkeleton rows={3} />}><NeedsYou {...p} /></Suspense>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">How it is going</h2>
        <div className="flex flex-wrap items-center gap-2"><Suspense><Filters {...p} /></Suspense></div>
      </div>
      <Suspense fallback={<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>}><Numbers {...p} /></Suspense>
      <Suspense fallback={<PanelSkeleton rows={6} />}><Middle {...p} /></Suspense>
      <Suspense fallback={<PanelSkeleton rows={7} />}><Lower {...p} /></Suspense>
      <Suspense fallback={<PanelSkeleton rows={4} />}><Tools {...p} /></Suspense>
    </div>
  );
}
