import { Suspense, cache } from "react";
import Link from "next/link";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned, ownerOf, type Viewer } from "@/lib/scope";
import { nameOwners, ownersFor, viewAs, type Owners } from "@/lib/owners";
import { OwnerFilter, UserName } from "@/components/owner";
import { getSettings } from "@/lib/settings";
import { campaignTable, dailySeries, recentActivity, sentTodayBy, totalsSince, type Totals } from "@/lib/stats";
import { effectiveDailyLimit } from "@/lib/schedule";
import { engineHealthy, engineState } from "@/lib/engine/tick";
import { waitingReplies } from "@/lib/inbox-queries";
import { stageInfo } from "@/lib/deal-stages";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, Ring, Skeleton, Stat, StatusBadge, Table, Td, Th, cx, pct } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { DailyBars } from "@/components/bar-chart";
import { PersonCard } from "@/components/person-card";

export const metadata = { title: "Sales dashboard" };
const RANGES = [7, 30, 90];
const daysAgo = (days: number) => new Date(Date.now() - days * 86400_000);
type SP = { range?: string; by?: string };
const rangeOf = (v?: string) => (RANGES.includes(Number(v)) ? Number(v) : 30);

/** "12m", "3h", "2d" (with "ago" when asked), else a date. */
function ago(d: Date | string, suffix = false) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  const unit = s < 3600 ? `${Math.max(1, Math.round(s / 60))}m` : s < 86400 ? `${Math.round(s / 3600)}h` : s < 7 * 86400 ? `${Math.round(s / 86400)}d` : null;
  if (unit) return suffix ? `${unit} ago` : unit;
  return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

const AVATAR = ["bg-brand-50 text-brand-700", "bg-violet-50 text-violet-700", "bg-emerald-50 text-emerald-700", "bg-amber-50 text-amber-800", "bg-sky-50 text-sky-700", "bg-red-50 text-red-700"];
const avatarTone = (s: string) => AVATAR[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length];

/** Whose sales: an admin starts with their own and can pick a user or everyone (?by=). */
async function view(searchParams: Promise<SP>) {
  const u = await requireTool("outreach"), sp = await searchParams, owners = await ownersFor(u, sp.by), range = rangeOf(sp.range);
  const to = (path: string) => (owners?.param ? `${path}${path.includes("?") ? "&" : "?"}by=${owners.param}` : path);
  return { u, owners, viewer: viewAs(u, owners), range, to };
}

/** The mailboxes with emails sent today against today's limit (read once per request). */
const mailboxesToday = cache(async (id: string, role: Viewer["role"]) => {
  const mbs = await db.select().from(t.mailboxes).where(owned({ id, role }, ownerOf.mailboxes)).orderBy(t.mailboxes.email).limit(1000), sent = await sentTodayBy(mbs);
  return mbs.map((mb) => ({ mb, sent: sent.get(mb.id) ?? 0, limit: mb.status === "active" ? effectiveDailyLimit(mb) : 0 }));
});

// ---------- header ----------

async function Greeting() {
  const u = await requireTool("outreach");
  const tz = (await getSettings()).timezone || "UTC";
  const now = new Date();
  const hour = Number(now.toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: tz }));
  const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const day = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: tz });
  return <>{part}, {u.name.split(/\s+/)[0]} · {day}</>;
}

function RangeTabs({ range, owners = null }: { range: number; owners?: Owners | null }) {
  return (
    <nav aria-label="Time range" className="pgx-seg">
      {RANGES.map((r) => (
        <Link key={r} href={`/sales?range=${r}${owners?.param ? `&by=${owners.param}` : ""}`} scroll={false} aria-current={r === range ? "true" : undefined}>
          {r} days
        </Link>
      ))}
    </nav>
  );
}

async function Range({ searchParams }: { searchParams: Promise<SP> }) {
  const { owners, range } = await view(searchParams);
  return <><OwnerFilter owners={owners} path="/sales" params={{ range: range === 30 ? undefined : String(range) }} /><RangeTabs range={range} owners={owners} /></>;
}

// ---------- KPIs ----------

const rate = (n: number, d: number) => (d > 0 ? n / d : 0);
/** Change against the previous period of the same length, in percentage points. */
function ptsDelta(cur: number, curD: number, prev: number, prevD: number, higherIsGood: boolean) {
  if (!curD || !prevD) return null;
  const d = (rate(cur, curD) - rate(prev, prevD)) * 100;
  if (Math.abs(d) < 0.05) return { text: "±0 pts", good: true };
  return { up: d > 0, text: `${Math.abs(d).toFixed(1)} pts`, good: d > 0 === higherIsGood };
}
const minus = (a: Totals, b: Totals) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k as keyof Totals] - b[k as keyof Totals]])) as Totals;

async function Kpis({ searchParams }: { searchParams: Promise<SP> }) {
  const { viewer, range } = await view(searchParams);
  const [[cur, both], boxes] = await Promise.all([
    totalsSince(viewer, daysAgo(range), daysAgo(range * 2)), mailboxesToday(viewer.id, viewer.role),
  ]);
  const prev = minus(both, cur);
  const sentToday = boxes.reduce((a, b) => a + b.sent, 0);
  const cap = boxes.reduce((a, b) => a + b.limit, 0);
  const sentDelta = prev.sent > 0 ? Math.round(((cur.sent - prev.sent) / prev.sent) * 100) : null;
  const bounce = rate(cur.bounced, cur.sent);
  const delay = (i: number) => ({ animationDelay: `${i * 0.06}s` });
  return (
    <section aria-label="Key numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat style={delay(0)} label="Sent today" ring={cap ? sentToday / cap : 0} ringLabel={`${sentToday} of ${cap} sent today`}
        value={<>{sentToday}<span className="text-[0.9375rem] text-slate-500"> / {cap}</span></>}
        delta={sentDelta === null ? null : { up: sentDelta >= 0, text: `${Math.abs(sentDelta)}%`, good: sentDelta >= 0 }}
        sub={`${cur.sent} in ${range} days`} />
      <Stat style={delay(1)} label="Open rate" ring={rate(cur.opened, cur.sent)} ringColor="violet" value={pct(cur.opened, cur.sent)}
        delta={ptsDelta(cur.opened, cur.sent, prev.opened, prev.sent, true)} sub={`${cur.opened} opened · bots not counted`} />
      <Stat style={delay(2)} label="Reply rate" ring={rate(cur.replied, cur.sent)} ringColor="green" value={pct(cur.replied, cur.sent)}
        delta={ptsDelta(cur.replied, cur.sent, prev.replied, prev.sent, true)} sub={`${cur.replied} replies`} />
      <Stat style={delay(3)} label="Bounce rate" ring={bounce} ringColor={bounce > 0.03 ? "red" : "amber"} value={pct(cur.bounced, cur.sent)}
        tone={bounce > 0.03 ? "bad" : "default"}
        delta={ptsDelta(cur.bounced, cur.sent, prev.bounced, prev.sent, false)} sub={`${cur.unsubscribed} unsubscribed`} />
    </section>
  );
}

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)]">
          <Skeleton className="size-14 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-20" /><Skeleton className="h-7 w-24" /><Skeleton className="h-3 w-28" /></div>
        </div>
      ))}
    </div>
  );
}

// ---------- replies waiting ----------

const WAIT = 6;
async function Waiting({ searchParams }: { searchParams: Promise<SP> }) {
  const { viewer, to } = await view(searchParams);
  const rows = await waitingReplies(viewer, WAIT + 1);
  if (!rows.length) return <EmptyState title="You're all caught up" description="Replies to your campaigns that need an answer show up here." />;
  return (
    <>
      <Table>
        <thead><tr><Th className="w-[34%] pl-5">Contact</Th><Th>Last message</Th><Th>Stage</Th><Th className="text-right">Price</Th><Th className="pr-5 text-right">When</Th></tr></thead>
        <tbody>
          {rows.slice(0, WAIT).map((r) => {
            const name = [r.first_name, r.last_name].join(" ").trim();
            const st = r.stage ? stageInfo(r.stage) : null;
            return (
              <tr key={r.contact_id}>
                <Td className="pl-5">
                  <Link href={`/inbox/${r.contact_id}`} className="flex items-center gap-3">
                    <span className={cx("grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold", avatarTone(r.email))}>
                      {(name || r.email).slice(0, 2).toUpperCase()}
                    </span>
                    <PersonCard kind="contact" id={r.contact_id} name={name || r.email} within className="min-w-0">
                      <span className="flex items-center gap-1.5 truncate font-semibold text-slate-900">
                        {name || r.email.split("@")[0]}{r.unread > 0 && <span className="size-1.5 rounded-full bg-brand-500" aria-label="Unread" />}
                      </span>
                      <span className="block truncate text-xs text-slate-500">{r.domain || r.email}</span>
                    </PersonCard>
                  </Link>
                </Td>
                <Td><p className="max-w-[230px] truncate text-slate-500">{r.snippet}</p></Td>
                <Td>{st && <span className={cx("pgx-label inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", st.tone)}><span className={cx("size-1.5 rounded-full", st.dot)} />{st.label}</span>}</Td>
                <Td className="text-right font-semibold tabular-nums text-slate-900">{r.price || <span className="font-normal text-slate-400">-</span>}</Td>
                <Td className="whitespace-nowrap pr-5 text-right text-slate-500">
                  <Link href={`/inbox/${r.contact_id}`} className="pgx-row-actions mr-2 inline-flex h-7 items-center rounded-lg bg-btn px-2.5 text-xs font-semibold text-btn-fg hover:bg-btn-hover">Reply</Link>
                  <span className="tabular-nums">{ago(r.last_in)}</span>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line bg-surface-2 px-5 py-3 text-[0.8125rem] text-slate-500">
        <span>{rows.length > WAIT ? `Newest ${WAIT} shown` : `${rows.length} waiting`}</span>
        <Link href={to("/inbox")} className="inline-flex items-center gap-1.5 font-medium text-brand-600 hover:text-brand-700">Open inbox <Icon name="arrowRight" size={14} /></Link>
      </div>
    </>
  );
}

// ---------- engine and mailboxes ----------

async function Engine({ searchParams }: { searchParams: Promise<SP> }) {
  const { viewer } = await view(searchParams);
  const [s, boxes, tz] = await Promise.all([engineState(), mailboxesToday(viewer.id, viewer.role), getSettings().then((x) => x.timezone || "UTC")]);
  const ok = engineHealthy(s);
  const sent = boxes.reduce((a, b) => a + b.sent, 0);
  const cap = boxes.reduce((a, b) => a + b.limit, 0);
  return (
    <div className="p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[0.9375rem] font-semibold text-slate-900">Sending engine</h2>
        <span className={cx("pgx-label inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
          <span className={cx("size-1.5 rounded-full", ok ? "pgx-glow bg-emerald-500" : "bg-amber-500")} />{ok ? "Running" : "Not running"}
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Last run {s.lastTickAt ? new Date(s.lastTickAt).toLocaleString("en-GB", { timeZone: tz, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "never"}
        {!ok && <> · <Link href="/settings" className="underline">check the cron job</Link></>}
      </p>
      {!boxes.length ? (
        <p className="mt-4 text-sm text-slate-500">No mailbox yet. <Link href="/mailboxes/new" className="font-medium text-brand-600 hover:text-brand-700">Add one</Link> to start sending.</p>
      ) : (
        <>
          <div className="my-4 flex items-center gap-3.5">
            <Ring value={cap ? sent / cap : 0} label={`${sent} of ${cap} sent today`} />
            <div>
              <p className="font-mono text-2xl font-semibold tracking-[-0.03em] tabular-nums text-slate-900">{sent}<span className="text-sm text-slate-500"> / {cap}</span></p>
              <p className="text-xs text-slate-500">sent today, all mailboxes</p>
            </div>
          </div>
          <ul className="space-y-3.5 text-[0.8125rem]">
            {boxes.map(({ mb, sent, limit }) => {
              const warm = mb.warmupEnabled && limit < mb.dailyLimit;
              return (
                <li key={mb.id}>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <Link href={`/mailboxes/${mb.id}`} className="truncate font-medium text-slate-800 hover:text-brand-700">{mb.email}</Link>
                    {mb.status === "active"
                      ? <span className={cx("shrink-0 tabular-nums", warm ? "text-amber-700" : "text-slate-500")}>{warm ? "Warming up · " : ""}{sent} / {limit}</span>
                      : <StatusBadge status={mb.status} title={mb.lastError || undefined} />}
                  </div>
                  <div className="h-1.5 rounded-full" style={{ background: "var(--pgx-track)" }}>
                    <div className={cx("pgx-bar h-1.5 rounded-full", warm ? "bg-amber-500" : "bg-brand-500")} style={{ width: `${Math.min(100, (sent / Math.max(1, limit)) * 100)}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------- activity ----------

const ACT: Record<string, { icon: IconName; tint: string; text: string }> = {
  reply: { icon: "reply", tint: "bg-emerald-50 text-emerald-700", text: "replied" },
  auto_reply: { icon: "reply", tint: "bg-slate-100 text-slate-600", text: "sent an auto-reply" },
  open: { icon: "eye", tint: "bg-sky-50 text-sky-700", text: "opened" },
  click: { icon: "click", tint: "bg-violet-50 text-violet-700", text: "clicked a link" },
  bounce: { icon: "alert", tint: "bg-red-50 text-red-700", text: "bounced" },
  failed: { icon: "alert", tint: "bg-red-50 text-red-700", text: "send failed" },
  unsubscribe: { icon: "block", tint: "bg-amber-50 text-amber-800", text: "unsubscribed" },
};

async function Activity({ searchParams }: { searchParams: Promise<SP> }) {
  const { viewer } = await view(searchParams);
  const rows = (await recentActivity(12, undefined, viewer)).filter((r) => !r.is_bot).slice(0, 6);
  if (!rows.length) return <p className="px-5 pb-5 text-sm text-slate-500">Opens, clicks and replies appear here as they happen.</p>;
  return (
    <ol className="space-y-3.5 px-5 pb-5 text-[0.8125rem] leading-snug">
      {rows.map((r) => {
        const a = ACT[r.type] || { icon: "sparkle" as IconName, tint: "bg-slate-100 text-slate-600", text: r.type };
        return (
          <li key={r.id} className="flex gap-3">
            <span className={cx("grid size-8 shrink-0 place-items-center rounded-[var(--pgx-r-ctl)]", a.tint)}><Icon name={a.icon} size={15} strokeWidth={2.2} /></span>
            <div className="min-w-0">
              <p className="truncate">
                {r.contact_id ? <PersonCard kind="contact" id={r.contact_id} name={r.email ?? "this contact"} href={`/contacts/${r.contact_id}`} className="font-semibold text-slate-900 hover:text-brand-700">{r.email}</PersonCard> : <b>Someone</b>} {a.text}
              </p>
              <p className="truncate text-xs text-slate-500">{ago(r.created_at, true)}{r.campaign ? ` · ${r.campaign}` : ""}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ---------- chart and campaigns ----------

async function SentChart({ searchParams }: { searchParams: Promise<SP> }) {
  const { viewer, range } = await view(searchParams);
  const series = await dailySeries(range, undefined, viewer);
  return (
    <Card title="Emails sent per day" description={`Last ${range} days. Opens are an estimate: some mail apps block or pre-load images.`}>
      <DailyBars label="Emails sent" data={series.map((d) => ({ day: d.day, value: d.sent }))} />
    </Card>
  );
}

async function Campaigns({ searchParams }: { searchParams: Promise<SP> }) {
  const { u, owners, viewer } = await view(searchParams), rows = await campaignTable(viewer, { limit: 8 });
  await nameOwners(owners, rows.map((c) => c.owner_id));
  if (!rows.length) return <EmptyState title="No campaigns yet" action={<LinkButton href="/campaigns/new">New campaign</LinkButton>} />;
  return (
    <Table>
      <thead><tr><Th className="pl-5">Campaign</Th><Th>Status</Th><Th className="text-right">Sent</Th><Th className="text-right">Opened</Th><Th className="pr-5 text-right">Replied</Th></tr></thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id}>
            <Td className="pl-5"><Link className="font-medium text-slate-900 hover:text-brand-700" href={`/campaigns/${c.id}`}>{c.name}</Link>{owners?.all && <span className="block text-xs text-slate-500">Added by {c.owner_id === u.id ? "you" : <UserName id={c.owner_id} name={owners.nameOf(c.owner_id)} />}</span>}</Td>
            <Td><StatusBadge status={c.status} /></Td>
            <Td className="text-right tabular-nums">{c.sent}</Td>
            <Td className="text-right tabular-nums">{pct(c.opened, c.sent)}</Td>
            <Td className="pr-5 text-right tabular-nums">{pct(c.replied, c.enrolled)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/sales">) {
  const sp = searchParams as Promise<SP>;
  return (
    <>
      <PageHeader title="Sales dashboard" eyebrow={<Suspense fallback={<span className="invisible">.</span>}><Greeting /></Suspense>}
        actions={<Suspense fallback={<RangeTabs range={30} />}><Range searchParams={sp} /></Suspense>} />
      <Suspense fallback={<KpiSkeleton />}><Kpis searchParams={sp} /></Suspense>

      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="pgx-rise flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] [animation-delay:.2s]">
          <header className="px-5 pb-3.5 pt-5">
            <h2 className="text-[0.9375rem] font-semibold text-slate-900">Replies waiting for you</h2>
            <p className="mt-0.5 text-[0.8125rem] text-slate-500">Prices found in replies are filled in for you.</p>
          </header>
          <Suspense fallback={<div className="px-5 pb-5"><PanelSkeleton rows={5} /></div>}><Waiting searchParams={sp} /></Suspense>
        </section>
        <div className="flex flex-col gap-4">
          <section className="pgx-lift pgx-rise rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] [animation-delay:.25s]">
            <Suspense fallback={<div className="p-5"><Skeleton className="h-40" /></div>}><Engine searchParams={sp} /></Suspense>
          </section>
          <section className="pgx-lift pgx-rise rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] [animation-delay:.3s]">
            <h2 className="px-5 pb-3.5 pt-5 text-[0.9375rem] font-semibold text-slate-900">Live activity</h2>
            <Suspense fallback={<div className="px-5 pb-5"><Skeleton className="h-32" /></div>}><Activity searchParams={sp} /></Suspense>
          </section>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Suspense fallback={<PanelSkeleton rows={6} />}><SentChart searchParams={sp} /></Suspense>
        <Card title="Campaigns" padded={false} className="overflow-hidden"
          actions={<Link href="/campaigns" className="inline-flex items-center gap-1 text-[0.8125rem] font-medium text-brand-600 hover:text-brand-700">View all <Icon name="arrowRight" size={14} /></Link>}>
          <Suspense fallback={<div className="p-5"><PanelSkeleton /></div>}><Campaigns searchParams={sp} /></Suspense>
        </Card>
      </div>
    </>
  );
}
