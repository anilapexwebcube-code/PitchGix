import { Suspense } from "react";
import Form from "next/form";
import Link from "next/link";
import { requireTool } from "@/lib/auth";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { getSettings } from "@/lib/settings";
import { isPublicBase, trackingBase } from "@/lib/tracking";
import { readQ } from "@/components/list-bar";
import { OwnerCell, OwnerFilter, OwnerInput } from "@/components/owner";
import { SpamResults } from "@/components/spam-test";
import { Badge, Card, EmptyState, Input, Notice, PageHeader, PanelSkeleton, Stat, Table, Td, Th, buttonClass, cx, fmtDate, pct } from "@/components/ui";
import { ComposeButton } from "@/components/compose";
import { spamTests } from "@/lib/webmail/spam-test";
import { mailReady } from "@/lib/webmail/ready";
import { spamView } from "@/lib/webmail/shared";
import { KIND, SHOW, looksLikeSpam, trackPage, type KindOf, type Show } from "@/lib/webmail/track";

export const metadata = { title: "Email tracking" };
const PAGE = 50, DAYS = [7, 30, 90, 365];
type SP = { days?: string; kind?: string; show?: string; q?: string; page?: string; by?: string };

const tab = (on: boolean) => cx("inline-flex h-8 items-center whitespace-nowrap rounded-full border px-3 text-[0.8125rem] font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500", on ? "border-brand-500 bg-brand-50 text-brand-800" : "border-slate-300 text-slate-600 hover:bg-slate-100");

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireTool("outreach"), sp = await searchParams;
  const owners = await ownersFor(user, sp.by), v = viewAs(user, owners), own = !owners?.other;
  const days = DAYS.includes(Number(sp.days)) ? Number(sp.days) : 30, kind = (sp.kind && sp.kind in KIND ? sp.kind : "all") as KindOf, show = (sp.show && sp.show in SHOW ? sp.show : "all") as Show;
  const q = readQ(sp.q), page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const [x, tests, settings, ready] = await Promise.all([trackPage(v, { days, kind, show, q, page, size: PAGE }), own ? spamTests(user.id, 5) : [], getSettings(), mailReady()]);
  await nameOwners(owners, x.rows.map((r) => r.owner_id));
  const base = { days: days === 30 ? "" : String(days), kind: kind === "all" ? "" : kind, show: show === "all" ? "" : show, q, by: owners?.param ?? "" };
  const href = (p: Partial<typeof base> & { page?: string }) => "/tracking?" + new URLSearchParams(Object.fromEntries(Object.entries({ ...base, ...p }).filter(([, y]) => y)) as Record<string, string>);
  const n = x.totals, low = x.services.filter((s) => looksLikeSpam(s, n)), pages = Math.max(1, Math.ceil(x.total / PAGE));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <OwnerFilter owners={owners} path="/tracking" params={{ days: base.days, kind: base.kind, show: base.show, q }} />
        <nav aria-label="Period" className="flex flex-wrap gap-1.5">{DAYS.map((d) => <Link key={d} href={href({ days: d === 30 ? "" : String(d) })} aria-current={d === days ? "true" : undefined} className={tab(d === days)}>{d === 365 ? "1 year" : `${d} days`}</Link>)}</nav>
        <nav aria-label="Kind of email" className="flex flex-wrap gap-1.5 sm:ml-auto">{(Object.keys(KIND) as KindOf[]).map((k) => <Link key={k} href={href({ kind: k === "all" ? "" : k })} aria-current={k === kind ? "true" : undefined} className={tab(k === kind)}>{KIND[k]}</Link>)}</nav>
      </div>
      {!isPublicBase(trackingBase(settings.trackingBaseUrl)) && <Notice tone="amber">PitchGix has no public address yet, so new emails go out without open and click tracking. Answers and bounces are still counted.{user.role === "admin" && <> <Link href="/settings" className="underline">Set the address in Settings</Link></>}</Notice>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Sent" value={n.sent.toLocaleString("en-IN")} sub={n.tracked < n.sent ? `${n.tracked.toLocaleString("en-IN")} with tracking` : undefined} />
        <Stat label="Opened" value={pct(n.opened, n.tracked)} sub={`${n.opened.toLocaleString("en-IN")} emails`} />
        <Stat label="Clicked" value={pct(n.clicked, n.tracked)} sub={`${n.clicked.toLocaleString("en-IN")} emails`} />
        <Stat label="Answered" value={pct(n.replied, n.sent)} sub={`${n.replied.toLocaleString("en-IN")} emails`} tone={n.replied ? "good" : "default"} />
        <Stat label="Bounced" value={pct(n.bounced, n.sent)} sub={`${n.bounced.toLocaleString("en-IN")} emails`} tone={n.sent >= 20 && n.bounced / n.sent > 0.03 ? "bad" : "default"} className="max-lg:col-span-2" />
      </div>
      {low.length > 0 && <Notice tone="red">Hardly anybody at {low.map((s) => s.service).join(", ")} opens your emails. They may land in the spam folder there. Send a spam test, and check Domain health on your <Link href="/mailboxes" className="underline">mailbox</Link>.</Notice>}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <Card title="By mail service" description="A service where far fewer people open is a sign of the spam folder." padded={false}>
          {x.services.length ? (
            <Table>
              <thead><tr><Th>Service</Th><Th className="text-right">Sent</Th><Th className="text-right">Opened</Th><Th className="text-right">Bounced</Th></tr></thead>
              <tbody>{x.services.map((s) => <tr key={s.service}><Td><span className="font-medium text-slate-900">{s.service}</span>{low.includes(s) && <span className="ml-2"><Badge tone="red">Maybe spam</Badge></span>}</Td><Td className="text-right tabular-nums">{s.sent}</Td><Td className="text-right tabular-nums">{pct(s.opened, s.tracked)}</Td><Td className="text-right tabular-nums">{pct(s.bounced, s.sent)}</Td></tr>)}</tbody>
            </Table>
          ) : <EmptyState title="Nothing sent in this time" />}
        </Card>
        <div className="space-y-5">
          <Card title="Links people clicked" padded={false}>
            {x.links.length ? <ul className="divide-y divide-[var(--pgx-line)]">{x.links.map((l) => <li key={l.url} className="flex items-center gap-3 px-5 py-2.5 text-sm"><a href={l.url} target="_blank" rel="noreferrer nofollow" title={l.url} className="min-w-0 flex-1 truncate font-medium text-brand-700 hover:underline">{l.url.replace(/^https?:\/\/(www\.)?/, "")}</a><span className="shrink-0 tabular-nums text-slate-600">{l.people} {l.people === 1 ? "person" : "people"}, {l.clicks} {l.clicks === 1 ? "click" : "clicks"}</span></li>)}</ul>
              : <p className="px-5 py-4 text-sm text-slate-500">No link was clicked in this time.</p>}
          </Card>
          {own && ready && (
            <Card title="Spam tests" description="Nobody can look into another person's spam folder. A test sends your email to your own other mailboxes and shows where it lands." padded={false}>
              {tests.length ? <ul className="divide-y divide-[var(--pgx-line)]">{tests.map((s) => <li key={s.id} className="px-5 py-3"><p className="mb-1 flex justify-between gap-3 text-sm"><b className="min-w-0 truncate font-semibold text-slate-900">{s.subject}</b><span className="shrink-0 text-xs text-slate-500">{fmtDate(s.createdAt)}</span></p><SpamResults start={spamView(s)} /></li>)}</ul>
                : <p className="px-5 py-4 text-sm text-slate-600">No test yet. Write an email with Compose, then choose Spam test under the three dots.</p>}
            </Card>
          )}
        </div>
      </div>

      <Card title="Every email" padded={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--pgx-line)] px-5 py-3">
          <nav aria-label="Status" className="flex flex-wrap gap-1.5">{(Object.keys(SHOW) as Show[]).map((k) => <Link key={k} href={href({ show: k === "all" ? "" : k })} scroll={false} aria-current={k === show ? "true" : undefined} className={tab(k === show)}>{SHOW[k]}</Link>)}</nav>
          <Form action="/tracking" role="search" scroll={false} className="flex min-w-0 items-center gap-2 sm:ml-auto">
            <OwnerInput owners={owners} />{(["days", "kind", "show"] as const).map((k) => (base[k] ? <input key={k} type="hidden" name={k} value={base[k]} /> : null))}
            <Input name="q" type="search" key={q} defaultValue={q} maxLength={100} placeholder="Address or subject" aria-label="Address or subject" className="w-52 min-w-0" /><button className={buttonClass("secondary")}>Search</button>
          </Form>
        </div>
        {x.rows.length ? (
          <Table>
            <thead><tr><Th>To</Th><Th>Email</Th><Th>What happened</Th><Th>Sent</Th>{owners?.all && <Th>User</Th>}</tr></thead>
            <tbody>
              {x.rows.map((r) => (
                <tr key={r.id} className="align-top hover:bg-slate-50/60">
                  <Td>{r.contactId ? <Link href={`/inbox/${r.contactId}`} className="font-medium text-slate-900 hover:text-brand-700">{r.to}</Link> : r.to}</Td>
                  <Td><span className="line-clamp-2 max-w-md text-slate-800">{r.subject || "(no subject)"}</span>{r.campaignId && <Link href={`/campaigns/${r.campaignId}`} className="block max-w-md truncate text-xs text-slate-500 hover:text-brand-700">{r.campaign}</Link>}</Td>
                  <Td>
                    <span className="flex flex-wrap gap-1.5">
                      {r.status === "bounced" ? <Badge tone="red" title={r.error ?? undefined}>Bounced</Badge> : <>
                        {r.replied && <Badge tone="violet">Answered</Badge>}
                        {r.clicks > 0 && <Badge tone="green">Clicked{r.clicks > 1 ? ` ${r.clicks} times` : ""}</Badge>}
                        {r.opens > 0 ? <Badge tone="green">Opened{r.opens > 1 ? ` ${r.opens} times` : ""}</Badge> : r.clicks > 0 ? null : <Badge>{r.tracked ? "Not opened yet" : "No tracking"}</Badge>}
                      </>}
                    </span>
                    {r.events.length > 0 && <details className="mt-1 text-xs text-slate-600"><summary className="cursor-pointer select-none hover:text-slate-900">When and what</summary><ul className="mt-1 space-y-0.5">{r.events.map((e, i) => <li key={i} className="max-w-sm break-words">{fmtDate(e.at)}: {e.type === "open" ? "opened" : `clicked ${e.url ?? "a link"}`}</li>)}</ul></details>}
                  </Td>
                  <Td className="whitespace-nowrap text-slate-500">{fmtDate(r.at)}</Td>
                  <OwnerCell owners={owners} id={r.owner_id} />
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState title={q || show !== "all" ? "No emails match" : "No emails in this time"} description={q || show !== "all" ? "Try another filter." : "Emails you write and campaigns you send are listed here with what happened to them."} action={q || show !== "all" ? undefined : <ComposeButton />} />}
        {pages > 1 && <div className="flex items-center justify-end gap-3 border-t border-[var(--pgx-line)] px-5 py-2.5 text-sm text-slate-600">Page {page} of {pages}{page > 1 && <Link scroll={false} href={href({ page: String(page - 1) })} className="font-medium text-brand-700 hover:underline">Newer</Link>}{page < pages && <Link scroll={false} href={href({ page: String(page + 1) })} className="font-medium text-brand-700 hover:underline">Older</Link>}</div>}
      </Card>
      <p className="text-xs text-slate-500">An open is counted when the pictures of an email are loaded. Some mail programs block them, others load them by themselves, so take opens as an estimate. Clicks and answers are exact. Checks by security programs are not counted.</p>
    </div>
  );
}

export default function TrackingPage({ searchParams }: PageProps<"/tracking">) {
  return (
    <>
      <PageHeader title="Email tracking" description="Who opened your emails, which links they clicked, who answered, and where emails may land in spam." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams as Promise<SP>} /></Suspense>
    </>
  );
}
