// One business: ask a customer now, the customer list, the automation, the links to share, and who was asked.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import Form from "next/form";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { env } from "@/lib/env";
import { isPublicBase } from "@/lib/tracking";
import { loadClient } from "@/lib/gmb/reviews/store";
import { hoursText, todayIn } from "@/lib/gmb/asks/rules";
import { askStats, ensureAsk, hookUrlOf, listCustomers, listNotes, listRequests, mailboxOf, pageUrlOf, reviewLinkOf } from "@/lib/gmb/asks/store";
import { CUSTOMERS_PAGE, GROUPS, LOG_SIZE, groupOf, type AskStats } from "@/lib/gmb/asks/types";
import { Card, EmptyState, Input, Notice, PageHeader, PanelSkeleton, buttonClass, cx } from "@/components/ui";
import { CountUp, GlowCard } from "@/components/premium";
import { Icon, type IconName } from "@/components/icons";
import { OwnerNote } from "@/components/owner";
import { AskNow } from "@/components/gmb/asks/ask-now";
import { Automation } from "@/components/gmb/asks/automation";
import { AddCustomers, CustomerTable } from "@/components/gmb/asks/customers";
import { Notes, RequestLog } from "@/components/gmb/asks/log";
import { ShareLinks } from "@/components/gmb/asks/share";
import { Pager } from "@/components/gmb/reviews/pager";

export const metadata = { title: "Get reviews" };
export const maxDuration = 60;

function Numbers({ s, cap }: { s: AskStats; cap: number }) {
  const tiles: { icon: IconName; label: string; value: ReactNode; note: string; tone: string }[] = [
    { icon: "send", label: "Customers asked", value: <CountUp to={s.asked} separator="," duration={0.9} />, note: `${s.today} of ${cap} emails today`, tone: "bg-brand-50 text-brand-700" },
    { icon: "star", label: "Likely reviews", value: <CountUp to={s.likely} separator="," duration={0.9} />, note: s.asked ? `${Math.round((s.likely / s.asked) * 100)}% of those asked` : "After the first requests", tone: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300" },
    { icon: "reviews", label: "Reviews this month", value: <CountUp to={s.month} separator="," duration={0.9} />, note: "That likely came from asking", tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" },
    { icon: "clock", label: "Typical time to review", value: hoursText(s.medianHours), note: "From the first request", tone: "bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300" },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((x) => (
        <GlowCard key={x.label} className="flex items-center gap-4 p-4">
          <span className={cx("grid size-11 shrink-0 place-items-center rounded-xl", x.tone)}><Icon name={x.icon} size={21} /></span>
          <div className="min-w-0"><p className="text-xs font-medium text-slate-500">{x.label}</p><p className="font-mono text-2xl font-semibold leading-tight tabular-nums text-slate-900">{x.value}</p><p className="truncate text-xs text-slate-500">{x.note}</p></div>
        </GlowCard>
      ))}
    </div>
  );
}

async function Body({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_get_reviews");
  const [{ clientId }, sp] = await Promise.all([params, searchParams]);
  const c = await loadClient(u, clientId);
  if (!c) notFound();
  const ask = await ensureAsk(c.id);
  const group = groupOf(sp.group), q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "", page = Math.min(2000, Math.max(1, Math.floor(Number(sp.page) || 1)));
  const [customers, stats, log, notes, mailbox, mailboxes] = await Promise.all([
    listCustomers(c.id, { group, q, page }), askStats(ask), listRequests(c.id), listNotes(c.id), mailboxOf(ask, c),
    c.createdBy ? db.select({ id: t.mailboxes.id, email: t.mailboxes.email }).from(t.mailboxes).where(eq(t.mailboxes.ownerId, c.createdBy)).orderBy(asc(t.mailboxes.email)) : [],
  ]);
  const link = reviewLinkOf(c), path = `/gmb/get-reviews/${c.id}`, from = mailbox?.email ?? null, unread = notes.filter((n) => !n.read).length;
  const { all, scheduled } = customers.counts, reachable = isPublicBase(env.appUrl);

  return (
    <div>
      <PageHeader back={{ href: "/gmb/get-reviews", label: "Get reviews" }} title={c.name} description={c.address || undefined} by={<OwnerNote viewer={u} by={[["Added by", c.createdBy]]} />}
        actions={u.tools.includes("gmb_reviews") ? <Link href={`/gmb/reviews/${c.id}`} className={buttonClass("secondary")}><Icon name="reviews" size={15} />See its reviews</Link> : undefined} />
      <div className="space-y-5">
        {!link && <Notice tone="amber">This business is not matched to its Google listing, so there is no review link yet. <Link href="/gmb/get-reviews" className="font-semibold underline">Add it again by name</Link> and pick it from Google&apos;s list, or put its Google Maps link in the <Link href={`/gmb/audit/${c.id}`} className="font-semibold underline">business&apos;s details</Link>.</Notice>}
        <Numbers s={stats} cap={ask.dailyCap} />
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="min-w-0 space-y-5">
            {link && <AskNow clientId={c.id} business={c.name} link={link} from={from} today={stats.today} cap={ask.dailyCap} />}

            <Card padded={false} title="Customers" description={all ? `${all.toLocaleString("en-US")} on the list` : "Put customers here and the automation asks them after their job."}>
              <div className="space-y-4 p-5">
                <AddCustomers clientId={c.id} today={todayIn(ask.timezone)} timezone={ask.timezone} hook={hookUrlOf(ask)} reachable={reachable} start={!all} />
                {all > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                    <nav aria-label="Filter customers" className="flex flex-wrap gap-1.5">
                      {GROUPS.map((g) => <Link key={g.key} scroll={false} aria-current={group === g.key ? "page" : undefined} href={{ pathname: path, query: { ...(g.key === "all" ? {} : { group: g.key }), ...(q ? { q } : {}) } }} className={cx("rounded-full border px-3 py-1 text-xs font-medium", group === g.key ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-600 hover:border-slate-400 hover:text-slate-900")}>{g.label} <span className="tabular-nums opacity-75">{customers.counts[g.key]}</span></Link>)}
                    </nav>
                    <Form action={path} role="search" scroll={false} className="flex items-center gap-2">
                      {group !== "all" && <input type="hidden" name="group" value={group} />}
                      <Input name="q" type="search" key={q} defaultValue={q} placeholder="Name, email or phone" aria-label="Search customers" className="w-48 min-w-0" /><button className={buttonClass("secondary")}>Search</button>
                    </Form>
                  </div>
                )}
              </div>
              {all > 0 && (customers.rows.length ? <div className="border-t border-line"><CustomerTable clientId={c.id} rows={customers.rows} canSend={!!link && !!from} /></div> : <p className="border-t border-line px-5 py-10 text-center text-sm text-slate-500">No customer matches.</p>)}
              {customers.total > CUSTOMERS_PAGE && <div className="px-5 pb-5"><Pager path={path} params={{ group: group === "all" ? undefined : group, q: q || undefined }} page={page} pages={Math.ceil(customers.total / CUSTOMERS_PAGE)} /></div>}
            </Card>

            <Card padded={false} title="Who was asked" description={log.total > LOG_SIZE ? `The newest ${LOG_SIZE} of ${log.total.toLocaleString("en-US")}` : "Emails PitchGix sent, and messages opened from this page"}>
              {log.rows.length ? <RequestLog clientId={c.id} rows={log.rows} /> : <EmptyState title="Nobody asked yet" description="Requests show up here, with the review that likely came from each." />}
              {log.rows.length > 0 && <p className="border-t border-line px-5 py-3 text-xs leading-5 text-slate-500">“Likely reviewed” means a new Google review with the same first name and last initial came within 30 days. PitchGix looks each time this business&apos;s reviews are read under Reviews.</p>}
            </Card>
          </div>

          <div className="min-w-0 space-y-5">
            <Automation clientId={c.id} enabled={ask.enabled} error={ask.lastError} saved={{ waitDays: ask.waitDays, reminder: ask.reminder, reminderDays: ask.reminderDays, dailyCap: ask.dailyCap, timezone: ask.timezone, logoUrl: ask.logoUrl, replyTo: ask.replyTo, mailboxId: ask.mailboxId }}
              mailboxes={mailboxes} timezones={Intl.supportedValuesOf("timeZone")} from={from} ownerIsYou={c.createdBy === u.id} scheduled={scheduled} />
            {link && <ShareLinks business={c.name} link={link} page={pageUrlOf(ask)} reachable={reachable} designer={u.tools.includes("gmb_review_link")} />}
            <div id="notes" className="scroll-mt-20">
              <Card padded={!notes.length} title={`Private notes${unread ? ` · ${unread} new` : ""}`} description="From customers who picked a low face on the request page">
                {notes.length ? <Notes clientId={c.id} rows={notes} /> : <p className="text-sm text-slate-500">None yet. You get a notification and an email for each one.</p>}
              </Card>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Page(props: PageProps<"/gmb/get-reviews/[clientId]">) {
  return <Suspense fallback={<PanelSkeleton rows={10} />}><Body {...props} /></Suspense>;
}
