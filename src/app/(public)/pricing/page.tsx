// The public Pricing page: the monthly packages, credits that are bought once, what credits do, and common questions.
// Packages, packs and prices are those an admin sets under Credits, Users and prices; they are read here on every visit.
import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import type { Choice } from "@/app/(app)/credits/get-credits";
import { Icon, type IconName } from "@/components/icons";
import { AuroraBackdrop, BrandGradient, GlowLink } from "@/components/premium";
import { LinkButton, Notice, Skeleton, cx } from "@/components/ui";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { accountOf, active, getAccount, type Account } from "@/lib/link-building/credit-accounts";
import { bonusOf, countOf, holdPackage, offerOf, quote, unitsFor, type CreditPlan, type CreditUnit, type Package } from "@/lib/link-building/credit-plan";
import { moveTo, priceToRaise } from "@/lib/link-building/credit-orders";
import { KINDS, MODULES } from "@/lib/link-building/strategy-data";
import { formatMoney } from "@/lib/price";
import { publicMeta } from "@/lib/public-meta";
import { getSettings } from "@/lib/settings";
import { TOOLS, type ToolKey } from "@/lib/tools";
import { Plans, TopUps, type TopUpGroup, type Viewer } from "./plans";

const TITLE = "Pricing: monthly packages and credits", ABOUT = "PitchGix packages with grid, link building and audit credits every month for one price. Pay by the month or by the year, and buy more credits when you need them.";
export const metadata: Metadata = publicMeta({ title: TITLE, description: ABOUT, path: "/pricing" });

type SP = Promise<Record<string, string | string[] | undefined>>;
type Data = { settings: Awaited<ReturnType<typeof getSettings>>; user: CurrentUser | null; account: Account | null };
const num = (n: number) => n.toLocaleString("en"), text = (v: unknown) => (typeof v === "string" ? v.slice(0, 80) : "");

/** Settings, and who looks. Null when the database does not answer: the page then says so. */
async function load(): Promise<Data | null> {
  try {
    const user = await getCurrentUser(), settings = await getSettings();
    return { settings, user, account: user ? await getAccount(await accountOf(user.id)) : null };
  } catch (e) {
    unstable_rethrow(e);
    console.error("pricing page", e);
    return null;
  }
}
/** What picking this package does for the one who looks. For a visitor it is always a first purchase. */
function choiceOf(plan: CreditPlan, p: Package, account: Account | null): Choice {
  const of = (yearly: boolean) => {
    const price = yearly ? p.year : p.month;
    if (!price) return null;
    const held = holdPackage(plan, p.id, yearly), move = account ? moveTo(account, held) : "start";
    return { price, move, now: account && move === "raise" ? priceToRaise(account, held) : price };
  };
  return { ...p, month: of(false), year: of(true) };
}

// ---------- Words ----------
/** What each tool does, in one line. `uses`: the credits it takes. A new tool in lib/tools.ts needs its line here. */
const INCLUDED: Record<ToolKey, { text: string; uses?: CreditUnit[] }> = {
  gmb_grid_scan: { text: "Where a business ranks on Google Maps from every point around it, next to its competitors. Run it once or on a schedule.", uses: ["grid"] },
  link_building: { text: "Citations, niche blog and city blog links, planned month by month and followed until they are live.", uses: ["link"] },
  gmb_audit: { text: "Profile, reviews, website and speed checks with a score, the fixes to make first and a report to share.", uses: ["audit"] },
  gmb_deep_audit: { text: "The business against nearby competitors: map rank, reviews and categories, with a fix plan.", uses: ["grid", "audit"] },
  gmb_site_audit: { text: "Every page of a website checked for technical and on-page problems, with a fix plan you can share." },
  gmb_rank_alerts: { text: "Daily Google positions from Search Console, and a message when a ranking really moves." },
  gmb_reviews: { text: "The Google reviews of every business in one inbox, with templates and replies that can post themselves." },
  gmb_get_reviews: { text: "Ask customers for a review by email, WhatsApp, text message or QR code." },
  gmb_posts: { text: "A month of Google posts on a calendar, written by you or with AI, and approved by the client through a link." },
  gmb_audit_widget: { text: "A free audit form for your own website. Every request reaches you as a lead.", uses: ["audit"] },
  gmb_suspension_check: { text: "A risk score against Google's suspension rules, and the steps to fix and appeal." },
  gmb_review_reply: { text: "A reply to any Google review, ready to edit. Reviews about injury, money or legal action are flagged." },
  gmb_review_link: { text: "A link that opens the Google review form, plus a QR code to print." },
  gmb_meta_tags: { text: "Search titles and descriptions written from the page itself, within Google's length limits." },
  outreach: { text: "Outreach email from your own mailbox: campaigns, follow-ups, one inbox for replies, and deals." },
};
const UNIT_ICON: Record<CreditUnit, IconName> = { grid: "grid", link: "link", audit: "audit" };
const SHORT: Record<CreditUnit, string> = { grid: "Grid credits", link: "Link building credits", audit: "Audit credits" };
/** Maps first, then links, then audits. */
const ORDER: CreditUnit[] = ["grid", "link", "audit"];
/** What a package does, whatever an admin named or priced it. */
const POINTS: { text: string; unit?: CreditUnit }[] = [
  { text: "Credits are there at once, and again every month" },
  { text: "Map scans of any business, with no Google account to connect", unit: "grid" },
  { text: "Citations, niche blog and city blog links", unit: "link" },
  { text: "Business Profile audits, with PDF and Word reports", unit: "audit" },
  { text: "Move to a bigger package and pay only the difference" },
  { text: "Cancel any time and keep it until the end of what is paid" },
];

// ---------- Parts ----------
const Head = ({ id, over, title, children }: { id: string; over: string; title: string; children?: ReactNode }) => (
  <div className="max-w-2xl">
    <p className="text-xs font-semibold uppercase tracking-[.12em] text-brand-700">{over}</p>
    <h2 id={id} className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h2>
    {children && <p className="mt-3 text-sm leading-6 text-slate-600">{children}</p>}
  </div>
);
const card = "rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]";
const Tile = ({ name }: { name: IconName }) => <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={name} size={18} /></span>;

/** Colours of the example scan. Fixed ones: the numbers are white in dark mode too. */
const DOT = { top: "bg-[#047857]", near: "bg-[#b45309]", far: "bg-[#b91c1c]" };
/** An example map scan: the place on Google Maps at each of 49 points. */
const RANKS = [[14, 12, 9, 8, 9, 13, 18], [11, 8, 6, 5, 6, 9, 15], [8, 5, 3, 2, 4, 7, 12], [6, 3, 2, 1, 3, 6, 11], [7, 4, 3, 2, 5, 8, 13], [10, 7, 6, 5, 8, 11, 16], [15, 12, 9, 10, 12, 17, 20]];
function ExampleScan() {
  const colour = (r: number) => (r <= 3 ? DOT.top : r <= 10 ? DOT.near : DOT.far);
  return (
    <figure>
      <div role="img" aria-label="An example map scan of 49 points: places 1 to 3 around the business, and lower places further away" className="relative overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-[var(--pgx-surface-2)] p-5 sm:p-7">
        <svg aria-hidden="true" viewBox="0 0 400 400" preserveAspectRatio="none" className="absolute inset-0 size-full text-slate-300" fill="none" stroke="currentColor">
          <path strokeWidth="7" d="M-10 120 C90 150 150 70 260 110 S380 170 420 140M120 -10 C100 120 190 220 150 420" /><path strokeWidth="3" d="M0 40H400M0 210H400M0 300H400M40 0V400M220 0V400M320 0V400M0 380 L400 230" /><path strokeWidth="16" stroke="#38bdf8" strokeOpacity=".3" d="M-10 340 C80 290 160 380 250 320 S360 260 420 300" />
        </svg>
        <div className="relative grid grid-cols-7 place-items-center gap-y-3 sm:gap-y-4">
          {RANKS.flat().map((r, i) => <span key={i} className={cx("grid size-8 place-items-center rounded-full border-2 border-white text-xs font-bold tabular-nums text-white shadow-sm sm:size-9", colour(r), i === 24 && "ring-4 ring-brand-500/50")}>{r}</span>)}
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600"><span>An example, not a real business. Each dot is a place on Google Maps:</span>{([[DOT.top, "1 to 3"], [DOT.near, "4 to 10"], [DOT.far, "11 and lower"]] as const).map(([c, t]) => <span key={t} className="inline-flex items-center gap-1.5"><span className={cx("size-2.5 rounded-full", c)} />{t}</span>)}</figcaption>
    </figure>
  );
}

async function Body({ searchParams }: { searchParams: SP }) {
  const data = await load(), sp = await searchParams;
  if (!data) return <Notice tone="amber">The prices cannot be shown right now. Reload this page in a minute.</Notice>;
  const { settings: { linkCreditPlan: plan, linkRates: rates, stripeKeyEnc }, user, account } = data, money = (x: number) => formatMoney(x, plan.currency);
  // "2 months free" is only said when it is exactly that for every package
  const cheaper = plan.packages.filter((p) => p.year && p.year < p.month * 12), first = cheaper.length ? 12 - cheaper[0].year! / cheaper[0].month : 0;
  const free = Number.isInteger(first) && cheaper.length === plan.packages.length && cheaper.every((p) => p.year === p.month * (12 - first)) ? first : 0;
  const units = user ? unitsFor(user.tools) : [], admin = user?.role === "admin", has = !!account && active(account), pack = has ? account.package : null;
  const viewer: Viewer = user && { admin, units, pay: !!stripeKeyEnc, scan: !user.tools.includes("gmb_grid_scan") ? "" : plan.freeGrid > 0 && !admin && !has ? `Use your ${num(plan.freeGrid)} free grid credits` : "Run a map scan" };
  // audit credits are not sold here while audits do not use them
  const groups: TopUpGroup[] = ORDER.filter((unit) => unit !== "audit" || plan.chargeAudits).flatMap((unit) => {
    const list = offerOf(plan, unit).packs.flatMap((p) => {
      const q = quote(plan, p.credits, unit), bonus = bonusOf(plan, p.credits, unit);
      if (!q) return [];
      const each = Math.round(q.each * 100) / 100, note = unit === "grid" ? `About ${num(Math.floor(p.credits / 49))} map scans at 7×7` : `${money(each)} per ${unit === "link" ? "link credit" : "audit"}${bonus ? `, with ${countOf(bonus, "audit")} free` : ""}`;
      return [{ unit, amount: p.credits, price: q.total, text: countOf(p.credits, unit), note, popular: p.popular }];
    });
    return list.length ? [{ unit, title: SHORT[unit], icon: UNIT_ICON[unit], list }] : [];
  });

  const kinds = KINDS.map((k) => ({ name: MODULES[k].label, credits: rates[k].credits })), same = kinds.every((k) => k.credits === kinds[0].credits);
  const linkCost = same ? `${countOf(kinds[0].credits, "link")} for one published link: a citation, a niche blog post or a city blog post.` : `One published link costs: ${kinds.map((k) => `${k.name} ${num(k.credits)}`).join(", ")}.`;
  const works: [IconName, string, string][] = [
    ["grid", "Grid credits", "1 credit is one point on the map, for one keyword. A scan of 7 by 7 points uses 49."],
    ["link", "Link building credits", `${linkCost} It is taken when the link is published, not before.`],
    ["audit", "Audit credits", plan.chargeAudits ? "1 credit is one audit: Business Profile, or a full one from your audit widget. A deep audit uses 1, and grid credits for its map." : "Business Profile audits do not use credits at the moment."],
    ["refresh", "Which are used first", "The credits of the month go first. Those you buy on their own never expire and wait until you need them."],
  ];
  const faq: [string, string][] = [
    ["Who can buy a package?", "Anyone with a PitchGix account whose team has a tool that uses credits. Accounts are made by an admin for their team; there is no public sign-up. The free tools work without an account."],
    ...(plan.freeGrid > 0 ? [["Is there something free to start with?", `Yes. A user without a package gets ${countOf(plan.freeGrid, "grid")} a month${plan.freeGrid >= 49 ? `, enough for about ${num(Math.floor(plan.freeGrid / 49))} map ${plan.freeGrid < 98 ? "scan" : "scans"} at 7 by 7` : ""}. The free tools need no account at all.`] as [string, string]] : []),
    ["Is a package for me or for my whole team?", "For you. Credits and packages belong to the user who bought them. You can use them for as many businesses as you like."],
    ["What happens when my credits run out?", "You can buy more at any time, or pick a bigger package. Until then, new work that needs credits waits. What is already published or finished stays."],
    ["What happens to credits I do not use?", "The credits of a package, and free monthly credits, end with the month. Credits you buy on their own never expire."],
    ...(cheaper.length ? [["Is it cheaper to pay by the year?", free > 0 ? `Yes. You pay for ${12 - free} months and get 12. The year is paid at once, and the credits still come month by month.` : "Look at the yearly prices above: each card shows what you save. The year is paid at once, and the credits still come month by month."] as [string, string]] : []),
    ["Can I change my package later?", "Yes. A bigger package starts at once, and you pay the difference for the time that is already paid. A smaller one starts at the next payment. To switch between monthly and yearly, let the current package end first."],
    ["How do I cancel?", "On the Credits page, at any time. You keep the package until the end of what is paid, and nothing more is charged."],
    ["How do I pay?", "By card, on Stripe's own payment page. A package renews by itself with the same card until you cancel it. PitchGix never sees your card number."],
    ["Can I get my money back?", "If you were charged by mistake or twice, or credits you paid for did not arrive, we correct it or refund you. Other requests are decided case by case. The terms have the details."],
    ["Do I need to connect a Google account?", "Not for map scans. They work for any business, by its name or its Google Maps link. You connect Google when you want to answer reviews or publish posts from PitchGix."],
    ["Can I scan a business that is not mine?", "Yes, a prospect or a competitor for example. A business that hides its address on Google works too: paste its Google Maps link."],
  ];
  const currency = new Intl.DisplayNames("en", { type: "currency" }).of(plan.currency) ?? plan.currency;

  return (
    <div className="space-y-20">
      <section id="packages" aria-label="Packages" className="scroll-mt-24">
        {plan.packages.length ? (
          <Plans list={plan.packages.map((p) => choiceOf(plan, p, account))} currency={plan.currency} viewer={viewer} yearly={text(sp.pay) === "year" || !!pack?.yearly} picked={text(sp.plan)} planned={(has && account.next?.id) || ""} points={POINTS} free={free} freeGrid={plan.freeGrid} />
        ) : <Notice>No monthly packages are offered at the moment.{groups.length > 0 && <> You can still buy <a href="#top-ups" className="font-medium underline">single credits</a>.</>}</Notice>}
        {plan.packages.length > 0 && groups.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-2xl border border-line bg-[var(--pgx-surface-2)] px-5 py-4">
            <p className="min-w-0 flex-1 basis-72 text-sm leading-6 text-slate-600"><span className="font-semibold text-slate-900">Need more, or no package at all?</span> Buy credits once. They never expire and add up with every package.</p>
            <a href="#top-ups" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">See single credits<Icon name="arrowRight" size={14} /></a>
          </div>
        )}
      </section>

      <section id="any-business" aria-labelledby="any-title" className="grid scroll-mt-24 items-center gap-8 lg:grid-cols-[1fr_1.1fr] lg:gap-12">
        <div>
          <Head id="any-title" over="Any business, nothing to connect" title="Track any business on Google Maps">
            Yours, a client&apos;s or a competitor&apos;s. Type its name or paste its Google Maps link and run a map scan. There is no Google account to connect, and nobody to ask for access.
          </Head>
          <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
            {["Check a prospect before the first call.", "See where a competitor is stronger, street by street.", "Businesses that hide their address work too: paste the Maps link.", "Share the result with the client as a link or a PDF file."].map((t) => <li key={t} className="flex gap-2.5"><Icon name="check" size={16} strokeWidth={2.4} className="mt-0.5 shrink-0 text-emerald-600" />{t}</li>)}
          </ul>
          <div className="mt-6">{!viewer ? <LinkButton href={`/login?next=${encodeURIComponent("/gmb/grid-scan")}`}>Sign in to run a scan<Icon name="arrowRight" size={15} /></LinkButton> : viewer.scan ? <LinkButton href="/gmb/grid-scan">Run a map scan<Icon name="arrowRight" size={15} /></LinkButton> : <LinkButton href="/free-tools">See the free tools<Icon name="arrowRight" size={15} /></LinkButton>}</div>
        </div>
        <ExampleScan />
      </section>

      <section aria-labelledby="credits-title">
        <Head id="credits-title" over="How credits work" title="Three kinds of credit, new every month">A package gives you a number of each. Use them for any business you work on, so a busy client can take more while a quiet one takes less.</Head>
        <ul className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{works.map(([icon, title, t]) => <li key={title} className={cx(card, "p-5")}><Tile name={icon} /><h3 className="mt-3.5 font-semibold text-slate-900">{title}</h3><p className="mt-1.5 text-sm leading-6 text-slate-600">{t}</p></li>)}</ul>
      </section>

      <section aria-labelledby="tools-title">
        <Head id="tools-title" over="What you work with" title="One workspace for the whole profile">Most tools use no credits at all; those that do say so. An admin picks which of them each team can open.</Head>
        <ul className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(INCLUDED) as ToolKey[]).map((key) => TOOLS.find((x) => x.key === key)).filter((x) => x?.status === "live").map((x) => {
            const { text: t, uses } = INCLUDED[x!.key];
            return (
              <li key={x!.key} className={cx(card, "flex gap-3.5 p-4")}>
                <Tile name={x!.icon} />
                <div className="min-w-0"><h3 className="text-sm font-semibold text-slate-900">{x!.label}</h3><p className="mt-1 text-[0.8125rem] leading-5 text-slate-600">{t}</p>
                  {uses?.filter((u) => u !== "audit" || plan.chargeAudits).map((u) => <span key={u} className="mr-1.5 mt-2 inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs font-medium text-slate-600"><Icon name={UNIT_ICON[u]} size={11} />{SHORT[u]}</span>)}</div>
              </li>
            );
          })}
        </ul>
      </section>

      {groups.length > 0 && (
        <section id="top-ups" aria-labelledby="top-title" className="scroll-mt-24">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <Head id="top-title" over="Top-ups" title="Need more in a busy month?">Buy credits once, with or without a package. They are added to what you have and never expire.</Head>
            {viewer && units.length > 0 && <Link href="/credits#get" className="text-sm font-semibold text-brand-700 hover:underline">Any other amount, or a promo code</Link>}
          </div>
          <TopUps groups={groups} currency={plan.currency} viewer={viewer} picked={text(sp.pack)} />
        </section>
      )}

      <section aria-labelledby="links-title">
        <Head id="links-title" over="Our rule for links" title="You see every link you pay for">What happens with a link building credit, from the plan to the published page.</Head>
        <ol className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {([["You plan it", "Pick the kinds of links, the months and the words they use. Nothing is charged for a plan."], ["An admin checks it", "A campaign starts after it is approved. If something is off, it comes back with the reason."], ["You pay when it is live", "The credit is taken when the link is published. If a link is set back to planned, the credit comes back."], ["You can check it", "Every link has its address and, if added, a picture as proof. Check any page again, and take the list with you as a CSV file."]] as const).map(([title, t], i) => (
            <li key={title} className={cx(card, "p-5")}><span className="grid size-8 place-items-center rounded-full border border-brand-200 text-sm font-bold text-brand-700">{i + 1}</span><h3 className="mt-3 font-semibold text-slate-900">{title}</h3><p className="mt-1.5 text-sm leading-6 text-slate-600">{t}</p></li>
          ))}
        </ol>
      </section>

      <section id="questions" aria-labelledby="faq-title" className="mx-auto max-w-3xl scroll-mt-24">
        <div className="text-center [&>div]:mx-auto">
          <Head id="faq-title" over="Questions" title="Pricing questions" />
          <p className="mt-3 text-sm leading-6 text-slate-600">Read the <Link href="/terms" className="font-medium text-brand-700 hover:underline">terms</Link> for credits and payments, and the <Link href="/privacy" className="font-medium text-brand-700 hover:underline">privacy policy</Link>.</p>
        </div>
        <div className="mt-8 border-y border-line">
          {faq.map(([q, a], i) => (
            <details key={q} open={i === 0} className="group border-b border-line py-4 last:border-b-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-slate-800 marker:hidden">{q}<span className="text-xl text-brand-700 transition-transform group-open:rotate-45" aria-hidden="true">+</span></summary>
              <p className="mt-2 text-sm leading-6 text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="end-title" className="rounded-3xl border border-brand-200 bg-gradient-to-b from-brand-50/70 to-surface px-6 py-10 text-center">
        <h2 id="end-title" className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{viewer ? "Ready for the next month?" : "Try PitchGix before you buy"}</h2>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-600">{viewer ? "Pick a package, or see what you have left on the Credits page." : "Four tools work without an account. Sign in when you are ready to pick a package."}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <GlowLink href={plan.packages.length ? "#packages" : "#top-ups"} external className="h-11 px-5 text-sm">{plan.packages.length ? "Pick a package" : "Buy credits"}</GlowLink>
          <LinkButton href={!viewer ? "/free-tools" : units.length ? "/credits" : "/"} variant="secondary" className="h-11 px-5">{!viewer ? "Try the free tools" : units.length ? "See your credits" : "Open the dashboard"}</LinkButton>
        </div>
        <p className="mt-5 text-xs text-slate-500">All prices are in {currency} ({plan.currency}).</p>
      </section>
    </div>
  );
}

export default function PricingPage({ searchParams }: PageProps<"/pricing">) {
  return (
    <div>
      {/* not inside the section, and nothing around it is positioned: the light is as wide as the page and starts behind the header, so it has no edges */}
      <AuroraBackdrop className="!z-0 !h-[23rem] sm:!h-[26rem]" />
      <section aria-labelledby="pricing-title" className="relative z-[1] mb-10 pt-2 text-center sm:mb-12 sm:pt-6">
        <p className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-surface/80 px-3 py-1 text-xs font-semibold text-brand-700"><Icon name="tag" size={13} />Pricing</p>
        <h1 id="pricing-title" className="mx-auto mt-4 max-w-3xl text-4xl font-bold tracking-[-0.03em] text-slate-900 sm:text-5xl">One price a month. <BrandGradient>Your credits are included.</BrandGradient></h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600">Packages come with credits for map scans, link building and Business Profile audits. Use them for any business you work on. <a href="#any-business" className="font-medium text-brand-700 underline underline-offset-2">How it works</a></p>
      </section>
      <Suspense fallback={<div aria-hidden="true"><Skeleton className="mx-auto h-10 w-64" /><div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[34rem]" />)}</div></div>}><Body searchParams={searchParams} /></Suspense>
    </div>
  );
}
