import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { AuroraBackdrop, BrandGradient, GlowCard, GlowLink } from "@/components/premium";

export const metadata: Metadata = {
  title: "Free Local SEO Tools for Google Reviews, Meta Tags and Profile Suspensions",
  description:
    "Free tools from PitchGix: write replies to Google reviews with AI, make a Google review link and QR code, write SEO title tags and meta descriptions, and check a Google Business Profile for suspension risk. No sign-in, no card.",
  alternates: { canonical: "/free-tools" },
};

type Tool = {
  href: string;
  icon: "star" | "qr" | "tag" | "shield";
  name: string;
  badge: string;
  lead: string;
  points: string[];
  limit: string;
};

// The limits match src/lib/gmb/tool-allowance.ts (visitor limits, per network).
const TOOLS: Record<"reply" | "link" | "meta" | "check", Tool> = {
  reply: {
    href: "/ai-review-response-generator",
    icon: "star",
    name: "AI review replies",
    badge: "AI",
    lead: "Find a business's Google reviews or paste one. See what the customer liked and what went wrong, then get a reply you can edit and post.",
    points: ["Answers what the customer actually said", "Five tones, from friendly to short", "Keeps to the facts in the review"],
    limit: "Up to 10 replies every 15 minutes",
  },
  link: {
    href: "/google-review-link",
    icon: "qr",
    name: "Review link and QR code",
    badge: "Instant",
    lead: "Type a business name or paste a Maps link. Get the link that opens the review box straight away, and a QR code to print.",
    points: ["Confirms the business before it makes the link", "PNG, SVG and print-ready PDF", "Your colours and logo on the QR code"],
    limit: "Up to 30 searches every 15 minutes",
  },
  meta: {
    href: "/meta-tag-generator",
    icon: "tag",
    name: "AI meta tag writer",
    badge: "AI",
    lead: "Paste a page address. Get three title tags and descriptions written from what is on the page, with length checks and a Google preview.",
    points: ["Checks the tags the page has now", "Desktop and mobile search preview", "Copy one, both, or as HTML"],
    limit: "Up to 5 pages every 15 minutes",
  },
  check: {
    href: "/gbp-suspension-checker",
    icon: "shield",
    name: "Suspension checker",
    badge: "New",
    lead: "Find out if a Google Business Profile is suspended or at risk. Get a risk score, a verdict for each of Google's rules, and the steps to fix and appeal.",
    points: ["19 checks, each linked to Google's own rule", "Name, address, duplicates, reviews and more", "A fix and appeal plan you can share"],
    limit: "Up to 5 checks every 15 minutes",
  },
};

const STEPS = [
  { title: "Pick a tool", text: "Each tool does one job. Open it, nothing to install and no account to make." },
  { title: "Add your business or page", text: "Type a business name, paste a Maps link, a review or a page address." },
  { title: "Copy, download, post", text: "Edit the result, then copy it or download it. Nothing is posted for you." },
];

const FAQ = [
  ["Are the tools really free?", "Yes. They work without an account or a card. Each tool has a fair-use limit per network, shown on its card, so it stays free for everyone."],
  ["Do you keep what I type?", "The text you enter is used to give you the answer. Requests are counted for the fair-use limits. The privacy policy explains what is stored and for how long."],
  ["Does PitchGix post anything to Google for me?", "No. You copy the reply, the link or the tags and use them yourself. The tools never sign in to your Google account."],
  ["Will the AI make things up?", "The reply and the meta tags are written from the review or the page you give. Read each one before you use it, the same as any draft."],
  ["What does a PitchGix account add?", "The full workspace: outreach email from your own mailbox, the reply desk, deals, the Business Profile audit and the map rank grid scan. Accounts are made by an admin for their team."],
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "PitchGix free tools",
  itemListElement: Object.values(TOOLS).map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, url: t.href })),
};

/* ---- small previews of each tool's result (decorative) ---- */

function ReplyPreview() {
  return (
    <div aria-hidden="true" className="space-y-2.5 text-[13px]">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-full bg-amber-100 text-[11px] font-semibold text-amber-800">R</span>
          <span className="font-medium text-slate-800">Riya S.</span>
          <span className="ml-auto tracking-[1px] text-amber-500">★★★★<span className="text-slate-300">★</span></span>
        </div>
        <p className="mt-1.5 leading-5 text-slate-600">Lovely food and friendly staff, but we waited 40 minutes for a table.</p>
      </div>
      <div className="ml-6 rounded-xl border border-brand-200 bg-brand-50 p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-700"><Icon name="sparkle" size={12} />Suggested reply</p>
        <p className="mt-1.5 leading-5 text-slate-700">Thank you, Riya! We&apos;re glad you enjoyed the food and the team. Sorry about the wait: we&apos;ve added a table booking line for busy evenings.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {["Food ✓", "Staff ✓", "Wait time ✗"].map((t) => (
          <span key={t} className="rounded-full border border-slate-200 bg-surface px-2 py-0.5 text-[11px] text-slate-600">{t}</span>
        ))}
      </div>
    </div>
  );
}

// A QR-looking pattern (not scannable): three finder squares and fixed modules from a small hash.
const QR_N = 21;
const finder = (x: number, y: number) =>
  [[0, 0], [QR_N - 7, 0], [0, QR_N - 7]].some(([fx, fy]) => x >= fx && x < fx + 8 && y >= fy && y < fy + 8);
const QR_CELLS = Array.from({ length: QR_N * QR_N }, (_, i) => [i % QR_N, Math.floor(i / QR_N)] as const)
  .filter(([x, y]) => !finder(x, y) && ((x * 7 + y * 13 + x * y * 3) % 5 < 2));

function QrPreview() {
  return (
    <div aria-hidden="true" className="flex items-center gap-4">
      <svg viewBox={`-1 -1 ${QR_N + 2} ${QR_N + 2}`} className="size-24 shrink-0 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {QR_CELLS.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" rx=".25" fill="#0f172a" />)}
        {[[0, 0], [QR_N - 7, 0], [0, QR_N - 7]].map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <rect x={x + 0.5} y={y + 0.5} width="6" height="6" rx="1.6" fill="none" stroke="#006cd9" strokeWidth="1" />
            <rect x={x + 2} y={y + 2} width="3" height="3" rx=".8" fill="#0f172a" />
          </g>
        ))}
      </svg>
      <div className="min-w-0 space-y-1.5 text-[12px]">
        <p className="truncate rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-slate-600">g.page/r/your-business/review</p>
        <p className="flex items-center gap-1 text-emerald-700"><Icon name="check" size={13} />Opens the review box</p>
        <p className="flex gap-1.5 text-slate-500">{["PNG", "SVG", "PDF"].map((f) => <span key={f} className="rounded border border-slate-200 px-1.5 py-px text-[10px] font-semibold">{f}</span>)}</p>
      </div>
    </div>
  );
}

function MetaPreview() {
  return (
    <div aria-hidden="true" className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[12px]">
      <p className="truncate text-slate-500">yourbakery.com › cakes</p>
      <p className="mt-0.5 truncate text-[14px] font-medium text-[#1a0dab] dark:text-[#8ab4f8]">Custom Birthday Cakes in Pune | Your Bakery</p>
      <p className="mt-0.5 line-clamp-2 leading-5 text-slate-600">Order a custom birthday cake baked fresh the same day. Eggless options, free delivery in Pune.</p>
      <div className="mt-2 flex gap-3 text-[11px] text-slate-500">
        <span className="flex items-center gap-1"><span className="h-1 w-8 rounded-full bg-emerald-500" />Title 44/60</span>
        <span className="flex items-center gap-1"><span className="h-1 w-8 rounded-full bg-emerald-500" />Description 96/158</span>
      </div>
    </div>
  );
}

function CheckPreview() {
  const rows: [string, string, string][] = [
    ["Business name", "Check", "border-amber-200 bg-amber-50 text-amber-800"],
    ["Address and service area", "OK", "border-emerald-200 bg-emerald-50 text-emerald-700"],
    ["Duplicate listings", "OK", "border-emerald-200 bg-emerald-50 text-emerald-700"],
    ["Review gating on the website", "Risk", "border-red-200 bg-red-50 text-red-700"],
  ];
  return (
    <div aria-hidden="true" className="flex items-center gap-4 text-[12px]">
      <svg viewBox="0 0 64 64" className="size-20 shrink-0 -rotate-[225deg]">
        <circle cx="32" cy="32" r="26" fill="none" strokeWidth="7" strokeLinecap="round" strokeDasharray="122.5 999" style={{ stroke: "var(--pgx-track)" }} />
        <circle cx="32" cy="32" r="26" fill="none" strokeWidth="7" strokeLinecap="round" strokeDasharray="34 999" stroke="#facc15" />
      </svg>
      <ul className="min-w-0 flex-1 space-y-1.5">
        {rows.map(([label, verdict, tone]) => (
          <li key={label} className="flex items-center gap-2">
            <span className={`w-12 shrink-0 rounded-full border px-1.5 py-px text-center text-[10px] font-semibold ${tone}`}>{verdict}</span>
            <span className="truncate text-slate-600">{label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const PREVIEW = { reply: ReplyPreview, link: QrPreview, meta: MetaPreview, check: CheckPreview };

function ToolCard({ id, featured = false }: { id: keyof typeof TOOLS; featured?: boolean }) {
  const t = TOOLS[id];
  const Preview = PREVIEW[id];
  return (
    <GlowCard className={`group relative h-full p-5 sm:p-6 ${featured ? "grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:p-8" : "flex flex-col"}`}>
      <div className="flex min-w-0 flex-col">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-[0_8px_20px_-10px_rgb(0_108_217/0.8)]">
          <Icon name={t.icon} size={20} />
        </span>
        <div className="min-w-0">
          <h3 className={`font-semibold tracking-tight text-slate-900 ${featured ? "text-xl" : "text-lg"}`}>
            {/* the whole card is the link */}
            <Link href={t.href} className="after:absolute after:inset-0 after:z-[2] after:rounded-2xl focus-visible:outline-none">{t.name}</Link>
          </h3>
          <span className="mt-1 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{t.badge}</span>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">{t.lead}</p>
      {!featured && <div className="mt-4"><Preview /></div>}
      {featured && (
        <ul className="mt-5 grid gap-2 text-sm text-slate-700">
          {t.points.map((p) => (
            <li key={p} className="flex gap-2"><span className="mt-0.5 text-emerald-600"><Icon name="check" size={15} /></span>{p}</li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-xs">
        <span className="flex items-center gap-1.5 text-slate-500"><Icon name="clock" size={13} />{t.limit}</span>
        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-brand-700">
          Open tool<span aria-hidden="true" className="transition-transform group-hover:translate-x-1">→</span>
        </span>
      </div>
      </div>
      {featured && <div className="min-w-0 self-center"><Preview /></div>}
    </GlowCard>
  );
}

export default function FreeToolsPage() {
  return (
    <div className="space-y-16 sm:space-y-20">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />

      {/* Hero */}
      <section aria-labelledby="free-tools-title"
        className="relative isolate overflow-hidden rounded-3xl border border-[var(--pgx-card-border)] bg-gradient-to-b from-brand-50/70 to-surface px-6 pb-10 pt-12 text-center shadow-[var(--pgx-card-shadow)] sm:px-10 sm:pb-12 sm:pt-16">
        <AuroraBackdrop fill />
        <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-surface/80 px-3 py-1 text-xs font-medium text-slate-600 backdrop-blur">
          <span className="size-1.5 rounded-full bg-emerald-500" />Free · No sign-in · No card
        </p>
        <h1 id="free-tools-title" className="mx-auto mt-5 max-w-2xl text-4xl font-bold tracking-[-0.03em] text-slate-900 sm:text-5xl">
          Free tools to win more <BrandGradient>reviews and clicks</BrandGradient>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-slate-600">
          Four small tools for local businesses and the people who look after them. Answer reviews, ask for new ones, write the search snippet that gets the click, and check a profile for suspension risk.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <GlowLink href="#tools" className="h-11 px-5 text-sm">See the tools</GlowLink>
          <Link href="/ai-review-response-generator" className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-surface/80 px-5 text-sm font-semibold text-slate-800 backdrop-blur transition hover:border-slate-400">
            <Icon name="sparkle" size={16} />Reply to a review
          </Link>
        </div>
        <ul className="mx-auto mt-9 grid max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
          {[
            ["shield", "No account", "Open a tool and use it."],
            ["check", "Nothing posted for you", "You copy, download and decide."],
            ["clock", "Answers in seconds", "Fair-use limits keep it free."],
          ].map(([icon, title, text]) => (
            <li key={title} className="flex gap-3 rounded-2xl border border-slate-200/80 bg-surface/75 p-3 backdrop-blur">
              <span className="mt-0.5 text-brand-600"><Icon name={icon as "shield"} size={18} /></span>
              <span><span className="block text-sm font-semibold text-slate-900">{title}</span><span className="block text-xs text-slate-500">{text}</span></span>
            </li>
          ))}
        </ul>
      </section>

      {/* Tools */}
      <section id="tools" aria-labelledby="tools-title" className="scroll-mt-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-brand-700">The tools</p>
            <h2 id="tools-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">One job each, done well</h2>
          </div>
          <p className="text-sm text-slate-500">Limits are per network.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="md:col-span-2"><ToolCard id="reply" featured /></div>
          <ToolCard id="link" />
          <ToolCard id="meta" />
          <div className="md:col-span-2"><ToolCard id="check" featured /></div>
        </div>
      </section>

      {/* How it works */}
      <section aria-labelledby="how-title">
        <p className="text-xs font-semibold uppercase tracking-[.12em] text-brand-700">How it works</p>
        <h2 id="how-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">From blank page to done in a minute</h2>
        <ol className="relative mt-8 grid gap-6 sm:grid-cols-3">
          <span aria-hidden="true" className="absolute left-5 right-[calc(33.333%-36px)] top-5 hidden h-px bg-gradient-to-r from-brand-300 via-violet-300 to-brand-300 sm:block" />
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative">
              <span className="relative grid size-10 place-items-center rounded-full border border-brand-200 bg-surface text-sm font-bold text-brand-700 shadow-sm">{i + 1}</span>
              <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Workspace */}
      <section aria-labelledby="workspace-title"
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-[#0b2a55] to-[#2a1a5e] px-6 py-10 text-white sm:px-10">
        <div aria-hidden="true" className="absolute -right-16 -top-20 size-64 rounded-full bg-brand-500/30 blur-3xl" />
        <div className="relative grid items-center gap-8 md:grid-cols-[1.3fr_1fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-sky-300">For teams</p>
            <h2 id="workspace-title" className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">The free tools are a small part of PitchGix</h2>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              Signed-in teams get the full workspace, with higher limits on these tools. Accounts are made by an admin for their team.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/login" className="inline-flex h-11 items-center rounded-xl bg-white px-5 text-sm font-semibold text-slate-900 transition hover:bg-slate-100">Sign in</Link>
              <a href="/home" className="inline-flex h-11 items-center rounded-xl border border-white/25 px-5 text-sm font-semibold text-white transition hover:bg-white/10">See what PitchGix does</a>
            </div>
          </div>
          <ul className="grid gap-2.5 text-sm">
            {[
              ["audit", "Business Profile audit with a shareable report"],
              ["grid", "Map rank grid scan across a neighbourhood"],
              ["campaigns", "Outreach email from your own mailbox"],
              ["inbox", "Reply desk that shows who needs you first"],
            ].map(([icon, text]) => (
              <li key={text} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
                <span className="text-sky-300"><Icon name={icon as "audit"} size={17} /></span>{text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section aria-labelledby="faq-title" className="grid gap-6 md:grid-cols-[1fr_1.6fr]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.12em] text-brand-700">Questions</p>
          <h2 id="faq-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Good to know</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Read the <Link href="/privacy" className="font-medium text-brand-700 hover:underline">privacy policy</Link> and the <Link href="/terms" className="font-medium text-brand-700 hover:underline">terms</Link>.
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface px-5 shadow-[var(--pgx-card-shadow)]">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-b border-line py-4 last:border-b-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-slate-800 marker:hidden">
                {q}
                <span className="text-xl text-brand-700 transition-transform group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-2 text-sm leading-6 text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
