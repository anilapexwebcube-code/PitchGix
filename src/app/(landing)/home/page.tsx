// Public landing page (/home): shown before sign-in. Design: design-templates/template-2.html.
import type { Metadata } from "next";
import { publicMeta, SITE_URL } from "@/lib/public-meta";
import Image from "next/image";
import { Icon, type IconName as AppIcon } from "@/components/icons";
import Link from "next/link";
import { GmbMap } from "./gmb-map";
import { EnterLink } from "@/components/site/enter-link";
import { dm, sora } from "@/components/site/fonts";
import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";
import { FullLoad } from "./full-load";
import { Globe } from "./globe";
import "./landing.css";

export const metadata: Metadata = publicMeta({
  title: "PitchGix: outreach and local SEO workspace", absolute: true, path: "/home",
  description: "Personal outreach emails from your own mailbox, follow-ups, replies and deals tracked to paid. Plus free Google Business Profile and review tools.",
});

// Unsplash photos (free to use under the Unsplash License).
// Photos fill their framed box (as `fill` would) but keep width and height in the HTML, so crawlers and
// layout-shift checks see a sized image.
const COVER = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" } as const;
// Who runs the site and what it is, for search engines and AI answers.
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "PitchGix", url: `${SITE_URL}/home`, logo: `${SITE_URL}/brand/logo-p.png` },
    { "@type": "WebSite", "@id": `${SITE_URL}/#site`, name: "PitchGix", url: `${SITE_URL}/home`, publisher: { "@id": `${SITE_URL}/#org` } },
    {
      "@type": "SoftwareApplication", name: "PitchGix", applicationCategory: "BusinessApplication", operatingSystem: "Web",
      description: "Outreach and local SEO workspace: personal emails from your own mailbox, follow-ups, deals tracked to paid, and Google Business Profile tools.",
      publisher: { "@id": `${SITE_URL}/#org` },
    },
  ],
};
const photo = (id: string, w: number) => `https://images.unsplash.com/${id}?w=${w}&auto=format&fit=crop&q=80`;

type IconName = "mail" | "spark" | "check" | "shield" | "key" | "users" | "lock" | "puzzle" | "chart" | "star" | "qr" | "tag" | "audit" | "pin" | "google" | "plus" | "arrow";
const Ic = ({ n, s = 20, style }: { n: IconName; s?: number; style?: React.CSSProperties }) => (
  <svg width={s} height={s} aria-hidden="true" style={style}><use href={`#i-${n}`} /></svg>
);

const PROVIDERS = ["Gmail", "Google Workspace", "Outlook", "Microsoft 365", "Any SMTP and IMAP"];

const INBOX = [
  ["MC", "Maya Collins", "What do you charge, and is the link dofollow?", ["chip-warn", "High"], ["chip-violet", "Asks for price"]],
  ["AK", "Asha Kapoor", "Payment sent? The post went live yesterday.", ["chip-danger", "Urgent"], ["chip-ok", "Payment"]],
  ["JR", "Jon Reyes", "Happy to take a post next month. Send topics.", ["chip-cyan", "Normal"], ["chip-violet", "Content / topics"]],
  ["LT", "Liam Taylor", "Not taking guest posts this year, sorry.", ["chip-muted", "Low"], ["chip-muted", "Not interested"]],
] as const;

const PIPE = [["Replied", "86%", "var(--cyan)"], ["Negotiating", "58%", "var(--violet)"], ["Agreed", "40%", "#14b8a6"], ["Published", "28%", "var(--warn)"], ["Paid", "20%", "var(--success)"]];

const MINI = [
  ["Campaign numbers", "Opens, clicks, replies and bounces for every campaign, on one dashboard."],
  ["Unsubscribe built in", "Emails can carry an unsubscribe link, and people who ask to stop are never emailed again."],
  ["Contacts and lists", "Import from CSV or Excel. The do-not-contact list is checked before every send."],
];

const STEPS = [
  ["Connect a mailbox", "Gmail, Google Workspace, Outlook, Microsoft 365 or any SMTP and IMAP account, with a daily limit, sending hours and warm-up."],
  ["Bring in contacts", "Import from CSV or Excel into lists. Anyone on the do-not-contact list is skipped."],
  ["Write the sequence", "A first email and follow-ups with variables such as {{first_name}} and {{website}}."],
  ["Answer the replies", "Replies, auto-replies and bounces land in one inbox. Follow-ups stop when someone answers."],
  ["Close the deal", "Move it through Replied, Price received, Negotiating, Agreed, Published and Paid."],
];

/** The GMB tools by the work they do: two columns of the same length. A new tool in lib/tools.ts belongs here too. */
type GmbTool = [icon: AppIcon, name: string, text: string, free?: string];
const GMB_TOOLS: [title: string, tools: GmbTool[]][][] = [
  [
    ["Rankings", [
      ["pin", "Map rank grid scan", "Up to five keywords searched from points around the business, with its Maps position and its competitors at each. Run it once or on a schedule."],
      ["bell", "Rank alerts", "Daily Google positions from Search Console, next to the map rank. An email or Slack message when a keyword really moves, and a report for the client."],
      ["binoculars", "Birdeye view", "Every business side by side, so you see at once which one needs you."],
    ]],
    ["Reviews", [
      ["reviews", "Reviews", "The Google reviews of every business in one list, with the unanswered ones on their own and templates for the replies."],
      ["megaphone", "Get reviews", "Ask customers for a review after the job: by email with one reminder, WhatsApp, text message or a QR code."],
      ["star", "AI review replies", "A short reply to any Google review. Flags reviews that mention injury, money or legal action, and never promises a refund.", "/ai-review-response-generator"],
      ["qr", "Review link and QR code", "A link that opens the review form, plus a QR code and a card to print.", "/google-review-link"],
    ]],
  ],
  [
    ["Audits", [
      ["audit", "Business Profile audit", "Profile, website and mobile speed checks, a score, and the fixes to make first."],
      ["layers", "Deep GBP audit", "The business against nearby competitors: map rank, reviews and categories, with a fix plan and the points each fix adds."],
      ["globe", "Site audit", "Every page of a website checked for technical and on-page problems, with a health score and a fix plan you can share."],
      ["code", "Audit widget", "A free audit form for your own website. Visitors get a short report, and every request reaches you as a lead."],
      ["shieldAlert", "Suspension check", "A risk score against Google's suspension rules, a verdict for each rule with its source, and the steps to fix and appeal.", "/gbp-suspension-checker"],
    ]],
    ["Posts and pages", [
      ["calendar", "Posts calendar", "Plan a month of Google posts, written by you or with AI, and let the client approve them through a link."],
      ["tag", "Meta tag writer", "Three title and description options from the page itself, within Google's length limits.", "/meta-tag-generator"],
    ]],
  ],
];

const FACTS: [IconName, string, string, boolean?][] = [
  ["users", "Invite only", "There is no public sign-up. An admin adds each team member."],
  ["lock", "Two-step sign-in", "Members can turn on an authenticator app, and admins can make it required."],
  ["key", "Admin and member roles", "Only admins change workspace settings, API keys and who is on the team."],
  ["puzzle", "Tokens you control", "The browser extension uses a personal token you can revoke from Reply Desk at any time."],
  ["spark", "AI requests are not kept for reuse", "PitchGix sends AI requests to OpenAI with storage turned off, so the response is not stored for later retrieval.", true],
];

// What a package gives. No amounts here: an admin can change them, and the Pricing page always shows the real ones.
const CREDITS: [AppIcon, string, string][] = [
  ["grid", "Map scans", "Grid credits measure where a business ranks on Google Maps, point by point."],
  ["link", "Link building", "Link building credits pay for citations and blog links, once they are published."],
  ["audit", "Audits", "Audit credits are for Business Profile audits with a report to share."],
  ["refresh", "New every month", "A package gives credits every month. Credits you buy on their own never expire."],
];

const FAQ = [
  ["Who can use PitchGix?", "People an admin has added to the team. There is no public sign-up, so ask your admin for an account."],
  ["Do the emails come from our own address?", "Yes. PitchGix sends each email from the mailbox you connected, one at a time, within the daily limit and sending hours you set."],
  ["Will it keep emailing someone who replied?", "No. Follow-ups to a person stop as soon as their reply arrives in the connected inbox."],
  ["What does the AI see?", "Only what it needs for the reply in front of you: that conversation, your saved replies and your Team Knowledge. It runs only after an admin adds an OpenAI key, and an admin can remove the key at any time."],
  ["Are the GMB tools ready?", "Yes. The Business Profile audit, the deep audit, the site audit, the audit widget and the suspension check are ready, and so are the map rank grid scan, rank alerts, Birdeye view, Reviews, Get reviews, AI review replies, the review link and QR code, the posts calendar and the meta tag writer. An admin picks which of them each team can open."],
  ["Can I try the tools without an account?", "Yes. AI review replies, the Google review link and QR code, the meta tag writer and the suspension checker each have a free page that works without signing in, with a fair-use limit per network."],
];

export default function LandingPage() {
  return (
    <div className={`lp ${sora.variable} ${dm.variable}`}>
      <a className="skip" href="#main">Skip to content</a>
      <FullLoad />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />
      <Sprites />

      <SiteHeader onHome />

      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="stars" aria-hidden="true" />
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <h1 id="hero-title" className="display h1">Pitch editors anywhere. <span className="grad-text">Track every deal to paid.</span></h1>
              <p className="lead">PitchGix sends personal emails from your own mailbox, stops follow-ups the moment someone replies, shows which reply needs you first, and keeps every deal moving until the post is live and paid.</p>
              <div className="hero-cta">
                <EnterLink className="btn btn-grad" signIn="Sign in to PitchGix" icon={<Ic n="arrow" s={18} />} />
                <a className="btn btn-ghost" href="#how">See how it works</a>
              </div>
              <p className="small hero-note">For teams an admin invites. There is no public sign-up.</p>
            </div>

            <div className="globe-stage" aria-label="A 3D globe with example outreach emails travelling between cities">
              <Globe />
              <div className="float float-reply" aria-hidden="true">
                <div className="who">
                  <span className="avatar">MC</span>
                  <div style={{ minWidth: 0 }}>
                    <b style={{ display: "block", fontWeight: 600 }}>Maya replied</b>
                    <span className="small">Editor of a food blog</span>
                  </div>
                </div>
                <p style={{ margin: "10px 0 0" }}>&quot;Sounds good. What do you charge, and is the link dofollow?&quot;</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                  <span className="chip chip-warn">High priority</span>
                  <span className="chip chip-violet">Asks for price</span>
                </div>
              </div>
              <div className="float float-deal" aria-hidden="true">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                  <b style={{ fontWeight: 600 }}>Deal stage</b>
                  <span className="chip chip-cyan">Price received</span>
                </div>
                <div className="stages">{[1, 1, 1, 0, 0, 0, 0].map((on, i) => <i key={i} className={on ? "on" : undefined} />)}</div>
                <p className="small" style={{ marginTop: 8 }}>Contacted, Replied, Price received, then Negotiating to Paid</p>
              </div>
              <div className="float float-stop" aria-hidden="true">
                <Ic n="check" s={16} style={{ color: "var(--success)" }} />
                Follow-up 1 stopped: Maya replied
              </div>
            </div>
          </div>
        </section>

        <div className="providers">
          <div className="wrap">
            <span className="lbl">Sends from the mailboxes you already use</span>
            {PROVIDERS.map((p) => <span key={p} className="prov"><Ic n="mail" s={18} />{p}</span>)}
          </div>
        </div>

        <section className="block" id="features" aria-labelledby="feat-title">
          <div className="wrap">
            <div className="sec-head center">
              <h2 id="feat-title" className="display h2">Less typing. Fewer missed replies.</h2>
              <p className="body">The slow parts of outreach, handled inside the inbox your team already works from.</p>
            </div>

            <div className="bento">
              <article className="tile t-inbox">
                <span className="mini-ic"><Ic n="spark" /></span>
                <h3 className="h3">An inbox that reads the reply first</h3>
                <p className="body">Open a conversation and AI tags how urgent it is and what the person wants, lists their questions, and suggests the saved replies that fit best.</p>
                <div className="mock" aria-hidden="true">
                  {INBOX.map(([ini, name, text, [c1, t1], [c2, t2]]) => (
                    <div key={name} className="mock-row">
                      <span className="avatar">{ini}</span>
                      <div className="txt"><b>{name}</b><span>{text}</span></div>
                      <div className="tags"><span className={`chip ${c1}`}>{t1}</span><span className={`chip ${c2}`}>{t2}</span></div>
                    </div>
                  ))}
                </div>
                <div className="draft"><b>Draft from Team Knowledge:</b> &quot;Hi Maya, a guest post is USD 80 with a dofollow link. We publish within <span className="gap">[turnaround?]</span>.&quot; A missing fact stays a gap instead of a guess.</div>
                <p className="note">AI help is on once an admin adds an OpenAI key in Settings.</p>
              </article>

              <article className="tile photo-tile t-photo-team">
                <Image src={photo("photo-1521737711867-e3b97375f902", 1200)} alt="A team working on laptops around a wooden table" width={1200} height={800} style={COVER} sizes="(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 500px" />
                <div className="cap">
                  <h3 className="h3">From your own address</h3>
                  <p className="body" style={{ marginTop: 6 }}>Each email goes out one at a time from the mailbox you connected, within its daily limit, sending hours and warm-up.</p>
                </div>
              </article>

              <article className="tile t-desk">
                <h3 className="h3">Answers your team already wrote</h3>
                <p className="body">Saved replies live in Reply Desk, personal or shared. Type <span className="kbd">/</span> in any reply to insert one with names filled in.</p>
                <div className="mock" aria-hidden="true">
                  {[["Price and dofollow answer", 62], ["Turnaround and revisions", 48]].map(([t, n]) => (
                    <div key={t} className="mock-row">
                      <div className="txt"><b>{t}</b><div className="meter"><i style={{ width: `${n}%` }} /></div></div>
                      <span className="small"><b style={{ color: "var(--ink)" }}>{n}%</b> got a reply</span>
                    </div>
                  ))}
                </div>
                <p className="note">Example figures. Each saved reply shows its own share of uses answered within 14 days, after 3 uses.</p>
              </article>

              <article className="tile t-ext">
                <span className="mini-ic"><Ic n="puzzle" /></span>
                <h3 className="h3">Chrome extension</h3>
                <div aria-hidden="true" style={{ display: "grid", gap: 10 }}>
                  <div className="bubble">How fast can you publish, and <mark>do you take payment by PayPal?</mark></div>
                  <div className="ctx"><div>Copy</div><div className="on">Find a reply in PitchGix</div></div>
                </div>
                <p className="body" style={{ fontSize: ".925rem" }}>Select a message on any site, right-click, get an answer. It signs in with a token you can revoke.</p>
              </article>

              <article className="tile photo-tile t-photo-ask">
                <Image src={photo("photo-1543269865-0a740d43b90c", 1000)} alt="Two people reading a message together on a laptop" width={1000} height={667} style={COVER} sizes="(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 400px" />
                <div className="cap">
                  <h3 className="h3">The Ask box</h3>
                  <p className="body" style={{ marginTop: 6 }}>Paste a question from WhatsApp, LinkedIn or a call and get an answer in that channel&apos;s style.</p>
                </div>
              </article>

              <article className="tile t-deals">
                <span className="mini-ic"><Ic n="chart" /></span>
                <h3 className="h3">Deals all the way to paid</h3>
                <div className="pipe" aria-hidden="true">
                  {PIPE.map(([label, w, bg]) => (
                    <div key={label} className="pipe-row"><span>{label}</span><span className="bar"><i style={{ width: w, background: bg }} /></span><span /></div>
                  ))}
                </div>
                <p className="note">Illustration. Prices in USD, EUR, GBP, INR, AUD or CAD.</p>
              </article>

              {MINI.map(([h, p]) => (
                <article key={h} className="tile t-mini">
                  <h3 className="h3" style={{ fontSize: "1.05rem" }}>{h}</h3>
                  <p className="body" style={{ fontSize: ".925rem" }}>{p}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="block" id="how" aria-labelledby="how-title" style={{ background: "linear-gradient(180deg, transparent, color-mix(in srgb, var(--surface) 60%, transparent) 30%, transparent)" }}>
          <div className="wrap">
            <div className="sec-head">
              <h2 id="how-title" className="display h2">How a pitch moves through PitchGix</h2>
            </div>
            <ol className="timeline">
              {STEPS.map(([h, p], i) => (
                <li key={h}><span className="node">{i + 1}</span><h3 className="h3">{h}</h3><p className="body">{p}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section className="block" id="gmb" aria-labelledby="gmb-title">
          <div className="wrap gmb-grid">
            <div>
              <h2 id="gmb-title" className="display h2">Local SEO tools for the GMB team</h2>
              <p className="body" style={{ marginTop: 16 }}>Google Business Profile work in the same app: seeing where a business really shows on the map and in search, finding what holds it back, and answering and getting reviews. <Link href="/free-tools" className="try-link">See the free tools</Link></p>
              <div className="biz">
                <Image src={photo("photo-1482859602406-7659b00979fb", 500)} alt="A small restaurant at night with an open sign in the window" width={224} height={168} sizes="112px" />
                <p className="body" style={{ fontSize: ".95rem" }}>Built for the shops, cafes and local services whose Google profiles your team looks after.</p>
              </div>
            </div>
            <GmbMap />
          </div>
          <div className="wrap tools">
            {GMB_TOOLS.map((column, i) => (
              <div key={i}>
                {column.map(([title, tools]) => (
                  <section key={title} className="tool-group" aria-label={title}>
                    <h3 className="tool-head">{title}</h3>
                    {tools.map(([icon, name, text, free]) => (
                      <div key={name} className="tool">
                        <span className="mini-ic"><Icon name={icon} size={20} /></span>
                        <h4 className="h3">{name}</h4>
                        <p className="body">{text}{free && <> <Link href={free} className="try-link">Try it free</Link></>}</p>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            ))}
          </div>
        </section>

        <section className="block" id="pricing" aria-labelledby="pricing-title" style={{ paddingTop: 0 }}>
          <div className="wrap sec-grid">
            <div>
              <h2 id="pricing-title" className="display h2">One price a month, credits included</h2>
              <p className="body" style={{ marginTop: 16 }}>Pick a monthly package, or buy credits once when you need them. Pay by the month or by the year.</p>
              <Link href="/pricing" className="btn btn-grad" style={{ marginTop: 24 }}>See packages and prices<Ic n="arrow" s={18} /></Link>
            </div>
            <div className="facts">
              {CREDITS.map(([icon, h, p]) => (
                <div key={h} className="fact" style={{ borderColor: "var(--pgx-card-border)" }}><span className="mini-ic"><Icon name={icon} size={20} /></span><h3>{h}</h3><p>{p}</p></div>
              ))}
            </div>
          </div>
        </section>

        <section className="block" id="security" aria-labelledby="sec-title">
          <div className="wrap sec-grid">
            <div>
              <span className="mini-ic" style={{ width: 48, height: 48 }}><Ic n="shield" s={24} /></span>
              <h2 id="sec-title" className="display h2" style={{ marginTop: 20 }}>Your mailboxes stay yours</h2>
              <p className="body" style={{ marginTop: 16 }}>PitchGix sends from the accounts you connect and shows their mail in your inbox. Only you see that mail. Your admins see only the emails with outreach contacts. You can switch all mail off at any time.</p>
              <div className="sec-photo">
                <Image src={photo("photo-1531538606174-0f90ff5dce83", 1000)} alt="Two people pointing at a laptop screen while working together" width={1000} height={667} style={COVER} sizes="(max-width: 900px) 100vw, 460px" />
              </div>
            </div>
            <div className="facts">
              {FACTS.map(([icon, h, p, wide]) => (
                <div key={h} className={wide ? "fact wide" : "fact"}>
                  <span className="mini-ic"><Ic n={icon} /></span><h3>{h}</h3><p>{p}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="wrap" aria-labelledby="google-title">
          <div className="gnote">
            <span className="mini-ic" style={{ flex: "none" }}><Ic n="google" /></span>
            <div>
              <h2 id="google-title" className="h3">How PitchGix uses Google account access</h2>
              <p className="body" style={{ marginTop: 8, maxWidth: "none" }}>
                When you connect a Gmail or Google Workspace mailbox, PitchGix asks for permission to send email on your behalf (to deliver the emails you write),
                to read your mailbox (to show your mail in the PitchGix inbox and find replies and bounces) and to sort it (so that what you star, archive, label or
                move to trash in PitchGix also changes in Gmail). Rank alerts, Site audit and Birdeye view ask separately to view Search Console and Analytics, and can
                change nothing there. Details are in the <Link href="/privacy">Privacy Policy</Link>.
              </p>
            </div>
          </div>
        </section>

        <section className="block" id="faq" aria-labelledby="faq-title">
          <div className="wrap faq-grid">
            <div>
              <h2 id="faq-title" className="display h2">Questions</h2>
              <p className="body" style={{ marginTop: 14 }}>Anything else, ask the admin who set up your account.</p>
            </div>
            <div className="faq">
              {FAQ.map(([q, a]) => (
                <details key={q}><summary>{q}<span className="pm"><Ic n="plus" s={14} /></span></summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </section>

        <section className="wrap" aria-labelledby="close-title">
          <div className="closing">
            <div className="ring" aria-hidden="true" />
            <div className="closing-inner">
              <div style={{ maxWidth: 560 }}>
                <h2 id="close-title" className="display h2">Your next pitch is waiting</h2>
                <p className="body" style={{ marginTop: 14 }}>Sign in to see today&apos;s replies, follow-ups and deals.</p>
              </div>
              <EnterLink className="btn btn-grad" signIn="Sign in to PitchGix" icon={<Ic n="arrow" s={18} />} />
            </div>
          </div>
        </section>
      </main>

      <SiteFooter onHome />
    </div>
  );
}

/** Icon symbols used across the page through <use href="#i-…">. */
function Sprites() {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <symbol id="i-mail" viewBox="0 0 24 24" {...p}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></symbol>
        <symbol id="i-spark" viewBox="0 0 24 24" {...p}><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-check" viewBox="0 0 24 24" {...p} strokeWidth={2.2}><path d="m5 12.5 4.5 4.5L19 7.5" /></symbol>
        <symbol id="i-shield" viewBox="0 0 24 24" {...p}><path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></symbol>
        <symbol id="i-key" viewBox="0 0 24 24" {...p}><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3M15 8l2 2" /></symbol>
        <symbol id="i-users" viewBox="0 0 24 24" {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .6 3.3 2.4 3.6 5.5" /></symbol>
        <symbol id="i-lock" viewBox="0 0 24 24" {...p}><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></symbol>
        <symbol id="i-puzzle" viewBox="0 0 24 24" {...p}><path d="M9 4h3a2 2 0 1 1 4 0h2a2 2 0 0 1 2 2v3a2 2 0 1 1 0 4v5a2 2 0 0 1-2 2h-4a2 2 0 1 0-4 0H6a2 2 0 0 1-2-2v-4a2 2 0 1 0 0-4V6a2 2 0 0 1 2-2h3Z" /></symbol>
        <symbol id="i-chart" viewBox="0 0 24 24" {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></symbol>
        <symbol id="i-star" viewBox="0 0 24 24" {...p}><path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.1-.8L12 3Z" /></symbol>
        <symbol id="i-qr" viewBox="0 0 24 24" {...p}><rect x="3.5" y="3.5" width="6" height="6" rx="1" /><rect x="14.5" y="3.5" width="6" height="6" rx="1" /><rect x="3.5" y="14.5" width="6" height="6" rx="1" /><path d="M14.5 14.5h2v2h-2zM18.5 18.5h2v2h-2zM18.5 14.5h2M14.5 18.5v2" /></symbol>
        <symbol id="i-tag" viewBox="0 0 24 24" {...p}><path d="M3 12V4h8l10 10-8 8L3 12Z" /><circle cx="7.5" cy="8.5" r="1.5" /></symbol>
        <symbol id="i-audit" viewBox="0 0 24 24" {...p}><path d="M9 4h6M9 4a2 2 0 0 0-2 2H5v15h14V6h-2a2 2 0 0 0-2-2" /><path d="m9 13 2 2 4-4" /></symbol>
        <symbol id="i-pin" viewBox="0 0 24 24" {...p}><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></symbol>
        <symbol id="i-google" viewBox="0 0 24 24" {...p}><circle cx="12" cy="12" r="9" /><path d="M12 12h8M12 8a4 4 0 1 0 3.5 6" /></symbol>
        <symbol id="i-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M12 5v14M5 12h14" /></symbol>
        <symbol id="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></symbol>
        <symbol id="i-moon" viewBox="0 0 24 24" {...p}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></symbol>
        <symbol id="i-arrow" viewBox="0 0 24 24" {...p} strokeWidth={2}><path d="M5 12h14M13 6l6 6-6 6" /></symbol>
      </defs>
    </svg>
  );
}
