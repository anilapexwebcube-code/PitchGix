"use client";
// What can be bought on the Pricing page: the monthly packages with their monthly or yearly price, and the credits that are
// bought once. A signed-in user goes straight to Stripe's page, over the same actions as the Credits page. A visitor signs in
// first and comes back to what they picked. Nothing is ordered by opening an address: it always takes a click here.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buyCredits, choosePackage } from "@/app/(app)/credits/actions";
import type { Choice } from "@/app/(app)/credits/get-credits";
import { useConfirm } from "@/components/confirm";
import { Icon, type IconName } from "@/components/icons";
import { Badge, Button, LinkButton, Notice, cx } from "@/components/ui";
import type { CreditUnit } from "@/lib/link-building/credit-plan";
import { formatMoney } from "@/lib/price";

/** Who looks at the page. `units`: the credits their team's tools can use; empty = they cannot buy anything yet, otherwise they can buy every kind, and the page says which ones wait for a tool. `pay`: Stripe is connected. `scan`: what the link to map scans says; empty = they have no such tool. */
export type Viewer = { admin: boolean; units: CreditUnit[]; pay: boolean; scan: string } | null;
/** One amount of credits. `text`: "50 link building credits". `note`: what one costs or gives. */
export type TopUp = { unit: CreditUnit; amount: number; price: number; text: string; note: string; popular: boolean };
export type TopUpGroup = { unit: CreditUnit; title: string; icon: IconName; list: TopUp[] };

const num = (n: number) => n.toLocaleString("en");
const CONNECT = "/credits/manage#payments", ASK = "/credits#get";
/** Signs in, then comes back here. */
const signIn = (back: Record<string, string>, part: string) => `/login?next=${encodeURIComponent(`/pricing?${new URLSearchParams(back)}#${part}`)}`;

type Went = { ok: true; url?: string; message?: string } | { ok: false; error: string };
/** Leaves for Stripe's page once the server made it, or says what happened. `busy` is what was pressed. */
function useGo() {
  const [state, setState] = useState({ busy: "", error: "", fine: "" }), router = useRouter();
  // the browser's Back button brings this page back as it was left
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) setState({ busy: "", error: "", fine: "" }); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const go = async (what: string, start: () => Promise<Went>) => {
    setState({ busy: what, error: "", fine: "" });
    const r = await start().catch((): Went => ({ ok: false, error: "PitchGix could not be reached. Try again." }));
    // signed out in the meantime: the server is already sending the browser to the sign-in page
    if (!r) return;
    if (r.ok && r.url) { window.location.assign(r.url); return; }
    setState({ busy: "", error: r.ok ? "" : r.error, fine: r.ok ? r.message ?? "Saved." : "" });
    if (r.ok) router.refresh();
  };
  return { ...state, go };
}
const Outcome = ({ error, fine }: { error: string; fine: string }) => (
  <>
    <div role="alert">{error && <div className="mt-4"><Notice tone="red">{error}</Notice></div>}</div>
    <div role="status">{fine && <div className="mt-4"><Notice tone="green">{fine}</Notice></div>}</div>
  </>
);

const LABEL = { start: "Buy now", raise: "Upgrade now", lower: "Switch at the next payment", keep: "Keep this package", now: "Your package", wait: "Not now" };

export function Plans({ list, currency, viewer, yearly: first, picked, planned, points, free, freeGrid }: {
  list: Choice[]; currency: string; viewer: Viewer; yearly: boolean; /** the package picked before signing in */ picked: string; /** the package that starts at the next payment, as "solo" */ planned: string; /** what a package does. `unit`: only when it has those credits */ points: { text: string; unit?: CreditUnit }[]; /** months of a year that cost nothing; 0 = not the same for every package */ free: number; freeGrid: number;
}) {
  const [yearly, setYearly] = useState(first), { busy, error, fine, go } = useGo(), ask = useConfirm(), mine = useRef<HTMLLIElement>(null);
  useEffect(() => { mine.current?.scrollIntoView({ block: "center" }); }, []);
  const money = (x: number) => formatMoney(x, currency);
  const some = list.some((p) => p.year), buys = !!viewer?.units.length;

  async function pick(p: Choice) {
    const x = (yearly ? p.year : p.month)!;
    if (x.move === "lower" && !(await ask({ title: `Switch to ${p.name}?`, message: `You keep what you have until the next payment, and pay ${money(x.price)} from then on.`, confirmLabel: "Switch" }))) return;
    await go(p.id, () => choosePackage({ id: p.id, yearly }));
  }
  /** The main button of a card. It always leads somewhere, or says why it cannot. */
  function action(p: Choice): ReactNode {
    const x = yearly ? p.year : p.month, look = { variant: p.popular ? "primary" : "secondary", className: "h-11 w-full" } as const;
    if (!x) return <Button type="button" {...look} onClick={() => setYearly(false)}>See the monthly price</Button>;
    if (!viewer) return <LinkButton {...look} href={signIn({ plan: p.id, ...(yearly && { pay: "year" }) }, "packages")} aria-label={`Buy ${p.name}: sign in first`}>Buy now</LinkButton>;
    if (!buys) return <Button type="button" {...look} disabled>Not in your team&apos;s tools yet</Button>;
    const pays = x.move === "start" || x.move === "raise", set = planned === p.id && x.move === "lower";
    if (pays && !viewer.pay) return viewer.admin ? <LinkButton {...look} href={CONNECT}>Connect Stripe to sell</LinkButton> : <LinkButton {...look} href={ASK}>Ask an admin for credits</LinkButton>;
    return (
      <>
        <Button type="button" {...look} variant={x.move === "now" ? "secondary" : look.variant} disabled={!!busy || set || x.move === "now" || x.move === "wait"} onClick={() => void pick(p)} aria-label={`${set ? "Starts at the next payment" : LABEL[x.move]}: ${p.name}`}>{busy === p.id ? (pays ? "Opening Stripe…" : "One moment…") : set ? "Starts at the next payment" : LABEL[x.move]}</Button>
        {x.move === "raise" && <p className="mt-2 text-xs leading-5 text-slate-600">{money(x.now)} now for the difference, then {money(x.price)} a {yearly ? "year" : "month"}.</p>}
        {x.move === "wait" && <p className="mt-2 text-xs leading-5 text-slate-600">Possible once your package has ended.</p>}
      </>
    );
  }
  const second = !viewer ? { href: "/free-tools", label: "Try a free tool" } : viewer.scan ? { href: "/gmb/grid-scan", label: viewer.scan } : buys ? { href: "/credits", label: "See your credits" } : null;

  return (
    <>
      <div className="flex flex-col items-center gap-3 text-center">
        {some && (
          <div role="group" aria-label="Billing period" className="pgx-seg">
            <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>Monthly</button>
            <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>Yearly{free > 0 && <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[0.6875rem] font-semibold text-emerald-700">{free} {free === 1 ? "month" : "months"} free</span>}</button>
          </div>
        )}
        {!viewer && <p className="text-sm text-slate-600">{freeGrid > 0 ? <>An account without a package gets {num(freeGrid)} free grid credits a month. </> : null}Accounts are made by an admin for their team.</p>}
        {viewer && !buys && <Notice tone="amber">Your team has no tool that uses credits yet. An admin can turn one on for it.</Notice>}
        {viewer && buys && !viewer.pay && <Notice tone="amber">{viewer.admin ? <>Nothing can be paid until Stripe is connected. <Link href={CONNECT} className="font-medium underline">Connect Stripe</Link></> : "Payments are not on yet. You can ask an admin for credits instead."}</Notice>}
      </div>

      <ul className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(15.5rem,1fr))]">
        {list.map((p) => {
          const x = yearly ? p.year : p.month, now = x?.move === "now", chosen = picked === p.id && !now, tag = now ? "Your package" : chosen ? "Your pick" : p.popular ? "Most popular" : "";
          const scans = Math.floor(p.grid / 49), gives: [string, string, string][] = [
            ...(p.grid ? [["Grid credits", `${num(p.grid)} / mo`, scans ? `About ${num(scans)} map scans at 7×7` : ""] as [string, string, string]] : []),
            ...(p.link ? [["Link building credits", `${num(p.link)} / mo`, ""] as [string, string, string]] : []),
            ...(p.audit ? [["Audit credits", `${num(p.audit)} / mo`, ""] as [string, string, string]] : []),
          ];
          return (
            <li key={p.id} ref={chosen ? mine : undefined} className={cx("pgx-lift relative flex flex-col rounded-2xl border-2 p-5 shadow-[var(--pgx-card-shadow)]", p.popular || now || chosen ? "border-brand-600" : "border-[var(--pgx-card-border)]", p.popular ? "bg-brand-50/60" : "bg-surface")}>
              {tag && <span className="absolute -top-3 left-4 rounded-full bg-surface"><Badge tone={now ? "green" : "blue"}>{tag}</Badge></span>}
              <div className="flex items-center justify-between gap-3">
                <h3 className="min-w-0 break-words text-xl font-bold tracking-tight text-slate-900">{p.name}</h3>
                {p.link > 0 && <span className="shrink-0 rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-slate-700">{num(p.link)} link{p.link === 1 ? "" : "s"}</span>}
              </div>
              <div className="mt-3 min-h-[4.75rem]" aria-live="polite">
                {x ? (
                  <>
                    <p><span className="text-4xl font-bold tracking-[-0.03em] tabular-nums text-slate-900">{money(yearly ? Math.round((x.price / 12) * 100) / 100 : x.price)}</span><span className="text-sm text-slate-600"> /mo</span></p>
                    <p className="mt-1 text-xs text-slate-600">{yearly ? <>{money(x.price)} a year{p.month && p.month.price * 12 > x.price && <span className="font-semibold text-emerald-700"> · save {money(Math.round((p.month.price * 12 - x.price) * 100) / 100)}</span>}</> : "Billed monthly · cancel any time"}</p>
                  </>
                ) : <p className="pt-2 text-sm text-slate-600">This package is only sold by the month.</p>}
              </div>
              <div className="mt-3">{action(p)}</div>
              {second && <Link href={second.href} className="mt-2 inline-flex h-10 w-full items-center justify-center rounded-[var(--pgx-r-ctl,10px)] px-3 text-center text-sm font-semibold text-brand-700 hover:underline">{second.label}</Link>}
              <dl className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-3.5">
                {gives.map(([label, n, note]) => (
                  <div key={label} className="py-2.5"><div className="flex items-baseline justify-between gap-3"><dt className="text-xs text-slate-600">{label}</dt><dd className="shrink-0 text-sm font-bold tabular-nums text-slate-900">{n}</dd></div>{note && <p className="mt-0.5 text-right text-xs text-slate-500">{note}</p>}</div>
                ))}
              </dl>
              <ul className="mt-4 space-y-2 text-[0.8125rem] leading-5 text-slate-700">
                {points.filter((t) => !t.unit || p[t.unit] > 0).map((t) => <li key={t.text} className="flex gap-2"><Icon name="check" size={15} strokeWidth={2.4} className="mt-0.5 shrink-0 text-emerald-600" />{t.text}</li>)}
              </ul>
            </li>
          );
        })}
      </ul>
      <Outcome error={error} fine={fine} />
    </>
  );
}

/** Credits that are bought once, by kind. `picked`: the one picked before signing in, as "link-50". */
export function TopUps({ groups, currency, viewer, picked }: { groups: TopUpGroup[]; currency: string; viewer: Viewer; picked: string }) {
  const { busy, error, fine, go } = useGo(), mine = useRef<HTMLLIElement>(null);
  useEffect(() => { mine.current?.scrollIntoView({ block: "center" }); }, []);
  const action = (x: TopUp, id: string) => {
    const look = { size: "sm", variant: x.popular ? "primary" : "secondary", className: "min-w-16 shrink-0" } as const;
    if (!viewer) return <LinkButton {...look} href={signIn({ pack: id }, "top-ups")} aria-label={`Buy ${x.text}: sign in first`}>Buy</LinkButton>;
    if (!viewer.units.length) return <Button type="button" {...look} disabled>Buy</Button>;
    if (!viewer.pay) return <LinkButton {...look} href={viewer.admin ? CONNECT : ASK} aria-label={viewer.admin ? "Connect Stripe" : `Ask an admin for ${x.text}`}>{viewer.admin ? "Connect" : "Ask"}</LinkButton>;
    return <Button type="button" {...look} disabled={!!busy} onClick={() => void go(id, () => buyCredits({ unit: x.unit, amount: String(x.amount), promo: "" }))} aria-label={`Buy ${x.text}`}>{busy === id ? "Opening…" : "Buy"}</Button>;
  };
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]">
        {groups.map((g) => (
          <section key={g.unit} aria-label={g.title} className="flex flex-col rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
            <h3 className="flex items-center gap-2.5 border-b border-line px-5 py-3.5 text-sm font-semibold text-slate-900"><Icon name={g.icon} size={16} className="text-brand-600" />{g.title}</h3>
            <ul className="flex flex-1 flex-col divide-y divide-line">
              {g.list.map((x) => {
                const id = `${x.unit}-${x.amount}`, chosen = picked === id;
                return (
                  <li key={id} ref={chosen ? mine : undefined} className={cx("flex flex-1 items-center gap-3 px-5 py-3.5 last:rounded-b-2xl", chosen && "bg-[var(--pgx-selected)]")}>
                    <div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold tabular-nums text-slate-900">{num(x.amount)} credits{(chosen || x.popular) && <Badge tone="blue">{chosen ? "Your pick" : "Popular"}</Badge>}</p><p className="mt-0.5 text-xs text-slate-600">{x.note}</p></div>
                    <p className="text-lg font-bold tracking-[-0.02em] tabular-nums text-slate-900">{formatMoney(x.price, currency)}</p>
                    {action(x, id)}
                  </li>
                );
              })}
            </ul>
            {!!viewer?.units.length && !viewer.units.includes(g.unit) && <p className="border-t border-line px-5 py-3 text-xs leading-5 text-slate-600">Your team has no tool that uses these yet. Credits you buy now stay on your balance until an admin turns one on.</p>}
          </section>
        ))}
      </div>
      <Outcome error={error} fine={fine} />
    </>
  );
}
