// Admins only: everything one user has. Their numbers and latest work, and every kind of data in the database, each
// with its own searchable list (lib/users/data.ts). To work on it, a link opens the tool with that user picked.
import { Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { loadUser } from "@/lib/users/list";
import { COUNT_MAX, DATA_KINDS, SUMS, dataCounts, dataRows, isDataKey, type DataKey } from "@/lib/users/data";
import { recentWork } from "@/lib/activity";
import { Initials } from "@/components/owner";
import { readQ } from "@/components/list-bar";
import { Icon, type IconName } from "@/components/icons";
import { Badge, Card, EmptyState, Input, LinkButton, PanelSkeleton, Skeleton, Table, Td, Th, buttonClass, cx, fmtDate } from "@/components/ui";
import { CountUp } from "@/components/premium";
import { dayText } from "@/components/gmb/business-parts";

export const metadata = { title: "User" };
type Params = Promise<{ id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;
type Props = { params: Params; searchParams: Search };

const fmt = (n: number) => n.toLocaleString("en-US");
const countOf = (n: number) => (n > COUNT_MAX ? `${fmt(COUNT_MAX)}+` : fmt(n));
const withBy = (path: string, id: string) => `${path}${path.includes("?") ? "&" : "?"}by=${id}`;

// ---------- who ----------

async function Head({ params }: { params: Params }) {
  const me = await requireAdmin(), u = await loadUser(me, (await params).id);
  if (!u) notFound();
  const tiles: { label: string; n: number | null; icon: IconName; tone: string; href: string; note: string }[] = [
    { label: "Businesses", n: u.businesses, icon: "building", tone: "bg-brand-50 text-brand-700", href: withBy("/gmb/businesses", u.id), note: "Open in All businesses" },
    { label: "Audits and scans", n: u.checks, icon: "audit", tone: "bg-violet-50 text-violet-700", href: `/users/${u.id}?show=checks`, note: "Of every kind" },
    { label: "Contacts", n: u.contacts, icon: "contacts", tone: "bg-sky-50 text-sky-700", href: withBy("/contacts", u.id), note: "Open in Contacts" },
    { label: "Campaigns", n: u.campaigns, icon: "campaigns", tone: "bg-emerald-50 text-emerald-700", href: `/users/${u.id}?show=work`, note: "Email and link building" },
    { label: "Waiting for them", n: u.waiting, icon: "alert", tone: "bg-amber-50 text-amber-800", href: withBy("/", u.id), note: "Open their dashboard" },
  ];
  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <Initials name={u.name} size={56} />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="break-words text-2xl font-bold tracking-[-0.02em] text-slate-900">{u.name}{u.id === me.id && <span className="font-normal text-slate-500"> (you)</span>}</h1>
          <p className="break-all text-sm text-slate-600">{u.email}</p>
          <p className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={u.role === "admin" ? "violet" : "gray"}>{u.role === "admin" ? "Admin" : "Member"}</Badge>
            <Badge tone={u.active ? "green" : "amber"}>{u.active ? "Active" : "Disabled"}</Badge>
            <Badge tone="blue">{u.team ?? (u.role === "admin" ? "Every tool" : "No team")}</Badge>
            <Badge tone={u.two_step ? "green" : "amber"}>{u.two_step ? "Two-step sign-in on" : "Two-step sign-in off"}</Badge>
          </p>
          <p className="mt-2 text-xs text-slate-500">Joined {dayText(new Date(u.created_at))}. {u.last_active_at ? `Last active ${dayText(new Date(u.last_active_at))}.` : "Never signed in."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href={withBy("/", u.id)}><Icon name="dashboard" size={16} /> Their dashboard</LinkButton>
          <LinkButton href={`/team?q=${encodeURIComponent(u.email)}`} variant="secondary"><Icon name="settings" size={16} /> Manage access</LinkButton>
        </div>
      </div>
      <section aria-label="Key numbers" className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {tiles.map((x) => (
          <Link key={x.label} href={x.href} className="pgx-press flex items-center gap-3 rounded-2xl last:col-span-2 xl:last:col-span-1 border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)] transition-colors hover:border-brand-400">
            <span className={cx("hidden size-10 shrink-0 place-items-center rounded-xl sm:grid", x.tone)}><Icon name={x.icon} size={19} /></span>
            <span className="min-w-0"><span className="block text-xs font-medium text-slate-500">{x.label}</span><span className="block font-mono text-2xl font-semibold leading-tight tabular-nums text-slate-900">{x.n == null ? "–" : <CountUp to={x.n} separator="," duration={0.8} />}</span><span className="block truncate text-xs text-slate-500">{x.note}</span></span>
          </Link>
        ))}
      </section>
    </>
  );
}

// ---------- what they have ----------

const GROUPS = [...new Set(DATA_KINDS.map((k) => k.group))];
type Counts = Awaited<ReturnType<typeof dataCounts>>;

function Kinds({ id, counts, show }: { id: string; counts: Counts; show: DataKey | null }) {
  const row = "flex items-center gap-2.5 rounded-[var(--pgx-r-ctl)] px-2.5 py-1.5 text-sm transition-colors";
  const on = "bg-brand-50 font-semibold text-brand-800 dark:text-brand-300", off = "text-slate-700 hover:bg-surface-2";
  return (
    <div className="space-y-4">
      <Link href={`/users/${id}`} scroll={false} aria-current={show ? undefined : "true"} className={cx(row, show ? off : on)}><Icon name="clock" size={16} className="shrink-0" />Latest work</Link>
      {GROUPS.map((g) => {
        const list = DATA_KINDS.filter((k) => k.group === g), has = list.filter((k) => counts[k.key]), none = list.filter((k) => !counts[k.key]);
        return (
          <div key={g}>
            <h3 className="mb-1 px-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</h3>
            {has.length > 0 && (
              <ul className="space-y-0.5">
                {has.map((k) => (
                  <li key={k.key}>
                    <Link href={`/users/${id}?show=${k.key}`} scroll={false} aria-current={show === k.key ? "true" : undefined} className={cx(row, show === k.key ? on : off)}>
                      <Icon name={k.icon} size={16} className="shrink-0" /><span className="min-w-0 flex-1 truncate first-letter:uppercase">{k.many}</span><span className="shrink-0 text-xs font-medium tabular-nums text-slate-600">{countOf(counts[k.key])}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {none.length > 0 && <p className="px-2.5 pt-1 text-xs leading-5 text-slate-500">{has.length ? "None of these: " : "Nothing yet: "}{none.map((k) => k.many).join(", ")}.</p>}
          </div>
        );
      })}
    </div>
  );
}

const GOOD = new Set(["paid", "active", "done", "sent", "posted", "published", "approved", "delivered", "finished", "connected", "ready", "completed", "ok", "won", "live", "replied", "answered"]);
const BAD = new Set(["failed", "error", "rejected", "declined", "blocked", "suspended", "broken", "bounced", "deleted", "lost", "revoked", "stopped", "disconnected"]);
const toneOf = (s: string) => (GOOD.has(s.toLowerCase()) ? "green" : BAD.has(s.toLowerCase()) ? "red" : "gray") as "green" | "red" | "gray";
const words = (s: string) => { const x = s.replace(/_/g, " "); return x.charAt(0).toUpperCase() + x.slice(1); };

async function Rows({ id, show, q, after, n }: { id: string; show: DataKey; q: string; after: string; n: number }) {
  const me = await requireAdmin(), k = DATA_KINDS.find((x) => x.key === show)!;
  const { rows, next } = await dataRows(me, id, show, { q, after });
  const href = (cursor: string) => `/users/${id}?${new URLSearchParams(Object.entries({ show, q, after: cursor }).filter(([, v]) => v))}`;
  const states = rows.some((r) => r.state);
  return (
    <Card title={words(k.many)} padded={false} description={`${countOf(n)} in all, newest first.`}
      actions={k.list && <LinkButton href={withBy(k.list, id)} variant="secondary" size="sm">Open in the tool <Icon name="arrowRight" size={14} /></LinkButton>}>
      <Form action={`/users/${id}`} scroll={false} role="search" className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-4">
        <input type="hidden" name="show" value={show} />
        <Input name="q" type="search" key={q} defaultValue={q} maxLength={100} placeholder={`Search ${k.many}…`} aria-label={`Search ${k.many}`} className="w-64 min-w-0 flex-1 sm:flex-none" />
        <button className={buttonClass("secondary")}>Search</button>
        {q && <Link href={`/users/${id}?show=${show}`} scroll={false} className="text-sm font-medium text-brand-700 hover:underline">Clear</Link>}
      </Form>
      {rows.length ? (
        <Table>
          <thead><tr><Th className="pl-5">{words(k.one)}</Th>{states && <Th>Status</Th>}<Th className="pr-5">Date</Th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-surface-2">
                <Td className="pl-5">
                  <div className="min-w-56 max-w-2xl">
                    {r.href ? <Link href={r.href} className="line-clamp-2 break-words font-medium text-slate-900 hover:text-brand-700">{r.name}</Link> : <span className="line-clamp-2 break-words font-medium text-slate-900">{r.name}</span>}
                    {r.note && <p className="line-clamp-2 break-words text-xs text-slate-500">{r.note}</p>}
                  </div>
                </Td>
                {states && <Td>{r.state && <Badge tone={toneOf(r.state)}>{words(r.state)}</Badge>}</Td>}
                <Td className="whitespace-nowrap pr-5 text-xs tabular-nums text-slate-600">{r.at ? fmtDate(r.at) : "–"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EmptyState title={q ? "Nothing matches" : `No ${k.many}`} description={q ? "Try another word." : "This user has none."} />}
      {(after || next) && (
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          {after && <Link href={href("")} scroll={false} className={buttonClass("secondary", "sm")}>Newest</Link>}
          {next && <Link href={href(next)} scroll={false} className={buttonClass("secondary", "sm")}>Older</Link>}
        </div>
      )}
    </Card>
  );
}

async function Latest({ id }: { id: string }) {
  await requireAdmin();
  const items = await recentWork({ id, role: "member" }, 25);
  return (
    <Card title="Latest work" padded={false} description="What this user added and generated, newest first." actions={<LinkButton href={`${withBy("/activity", id)}#who`} variant="secondary" size="sm">All activity <Icon name="arrowRight" size={14} /></LinkButton>}>
      {items.length ? (
        <ol className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex items-start gap-3 px-5 py-3 text-sm">
              <span className="min-w-0 flex-1 break-words text-slate-600">{i.text}{i.what && <>: {i.href ? <Link href={i.href} className="font-medium text-brand-700 hover:underline">{i.what}</Link> : <span className="font-medium text-slate-900">{i.what}</span>}</>}</span>
              <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-slate-500">{fmtDate(i.at)}</span>
            </li>
          ))}
        </ol>
      ) : <EmptyState title="No work yet" description="Audits, scans, replies, posts and campaigns show here as this user makes them." />}
    </Card>
  );
}

async function Data({ params, searchParams }: Props) {
  const me = await requireAdmin(), { id } = await params, sp = await searchParams;
  if (!(await loadUser(me, id))) return null; // the top of the page says so
  const counts = await dataCounts(me, id), sum = typeof sp.show === "string" && Object.hasOwn(SUMS, sp.show) ? SUMS[sp.show] : null;
  const show = sum ? sum.reduce((a, b) => (counts[b] > counts[a] ? b : a)) : isDataKey(sp.show) ? sp.show : null;
  const q = readQ(sp.q), after = typeof sp.after === "string" ? sp.after : "", now = show ? words(DATA_KINDS.find((k) => k.key === show)!.many) : "Latest work";
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
      {/* phones: the list of kinds folds away, so the rows are in reach */}
      <details key={show ?? "latest"} className="group rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] lg:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-900"><Icon name="menu" size={16} />{now}<Icon name="chevronDown" size={16} className="ml-auto transition-transform group-open:rotate-180" /></summary>
        <div className="border-t border-line p-2"><Kinds id={id} counts={counts} show={show} /></div>
      </details>
      <nav aria-label="Kinds of data" className="hidden rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-3 shadow-[var(--pgx-card-shadow)] lg:block"><Kinds id={id} counts={counts} show={show} /></nav>
      <div className="min-w-0">
        <Suspense key={`${show}|${q}|${after}`} fallback={<PanelSkeleton rows={10} />}>{show ? <Rows id={id} show={show} q={q} after={after} n={counts[show]} /> : <Latest id={id} />}</Suspense>
      </div>
    </div>
  );
}

export default function Page({ params, searchParams }: PageProps<"/users/[id]">) {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/users" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700"><Icon name="arrowLeft" size={15} />Users</Link>
        <Suspense fallback={<div className="space-y-5"><Skeleton className="h-20 max-w-md" /><Skeleton className="h-24" /></div>}><Head params={params} /></Suspense>
      </div>
      <Suspense fallback={<PanelSkeleton rows={12} />}><Data params={params} searchParams={searchParams as Search} /></Suspense>
    </div>
  );
}
