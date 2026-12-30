"use client";
// The website header's menus (SiteHeader): a "Features" mega menu with PitchGix's features, a "Free tools" menu,
// and the home page's section links. Desktop: tabs that open on hover or click. Tablet and phone: a menu button
// that opens a sheet with the same items (the header nav is hidden there).
// Icons: Lucide (lucide.dev, ISC licence) v1.94.0 shapes, inlined so the app needs no new package.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Shape = readonly (readonly [string, Readonly<Record<string, string>>])[];

const ICONS = {
  grid: [["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M3 15h18"}],["path",{"d":"M9 3v18"}],["path",{"d":"M15 3v18"}]], // Grid3x3
  trend: [["path",{"d":"M16 7h6v6"}],["path",{"d":"m22 7-8.5 8.5-5-5L2 17"}]], // TrendingUp
  sparkles: [["path",{"d":"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"}],["path",{"d":"M20 2v4"}],["path",{"d":"M22 4h-4"}],["circle",{"cx":"4","cy":"20","r":"2"}]], // Sparkles
  tag: [["path",{"d":"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"}],["circle",{"cx":"7.5","cy":"7.5","r":".5","fill":"currentColor"}]], // Tag
  book: [["path",{"d":"M12 5v16"}],["path",{"d":"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z"}]], // BookOpen
  shield: [["path",{"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"}],["path",{"d":"m9 12 2 2 4-4"}]], // ShieldCheck
  clipList: [["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"}],["path",{"d":"M12 11h4"}],["path",{"d":"M12 16h4"}],["path",{"d":"M8 11h.01"}],["path",{"d":"M8 16h.01"}]], // ClipboardList
  plug: [["path",{"d":"M12 22v-5"}],["path",{"d":"M15 8V2"}],["path",{"d":"M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z"}],["path",{"d":"M9 8V2"}]], // Plug
  db: [["ellipse",{"cx":"12","cy":"5","rx":"9","ry":"3"}],["path",{"d":"M3 5v14a9 3 0 0 0 18 0V5"}],["path",{"d":"M3 12a9 3 0 0 0 18 0"}]], // Database
  reply: [["path",{"d":"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.7.7 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"}],["path",{"d":"M16 14v-1a2 2 0 0 0-2-2H8"}],["path",{"d":"m11 8-3 3 3 3"}]], // MessageSquareReply
  star: [["path",{"d":"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"}]], // Star
  gauge: [["path",{"d":"m12 14 4-4"}],["path",{"d":"M3.34 19a10 10 0 1 1 17.32 0"}]], // Gauge
  calendar: [["path",{"d":"M8 2v3"}],["path",{"d":"M16 2v3"}],["rect",{"x":"3","y":"3","width":"18","height":"18","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M8 13h.01"}],["path",{"d":"M12 13h.01"}],["path",{"d":"M16 13h.01"}],["path",{"d":"M8 17h.01"}],["path",{"d":"M12 17h.01"}],["path",{"d":"M16 17h.01"}]], // CalendarDays
  // the tool icons of components/icons.tsx
  reviews: [["path",{"d":"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM12 5.8l1.3 2.6 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z"}]],
  bell: [["path",{"d":"M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"}]],
  binoculars: [["path",{"d":"M10 10h4M19 7V4a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3M20 21a2 2 0 0 0 2-2v-3.85c0-1.39-2-2.96-2-4.83V8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v11a2 2 0 0 0 2 2zM22 16H2M4 21a2 2 0 0 1-2-2v-3.85c0-1.39 2-2.96 2-4.83V8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2zM9 7V4a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v3"}]],
  megaphone: [["path",{"d":"m3 11 18-5v12L3 14zM11.6 16.8a3 3 0 1 1-5.8-1.6"}]],
  layers: [["path",{"d":"m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5"}]],
  globe: [["path",{"d":"M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10"}]],
  code: [["path",{"d":"m16 18 6-6-6-6M8 6l-6 6 6 6M14.5 4l-5 16"}]],
  chevron: [["path",{"d":"m6 9 6 6 6-6"}]], // ChevronDown
  menu: [["path",{"d":"M4 5h16"}],["path",{"d":"M4 12h16"}],["path",{"d":"M4 19h16"}]], // Menu
  x: [["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]], // X
} as const;
type IconKey = keyof typeof ICONS;

function Lucide({ name, size = 18 }: { name: IconKey; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      {(ICONS[name] as Shape).map(([tag, attrs], i) => {
        const Tag = tag as "path";
        return <Tag key={i} {...attrs} />;
      })}
    </svg>
  );
}

/** href: where the item leads. A link to a section of the home page is a full page load (see SiteHeader). */
type Item = { label: string; text: string; icon: IconKey; href: string };
type Group = { title: string; items: Item[] };

/** Links into the home page: "#x" on the home page itself, "/home#x" anywhere else. */
type At = (section: string) => string;

// PitchGix's own features, in the words of the home page. Keep this list to what the app really does.
const columns = (at: At): Group[][] => [
  [
    {
      title: "Outreach",
      items: [
        { label: "Email sequences", text: "A first email and follow-ups, sent from your own mailbox.", icon: "calendar", href: at("how") },
        { label: "Your own mailboxes", text: "Gmail, Outlook, Microsoft 365 or SMTP, with daily limits and warm-up.", icon: "plug", href: at("features") },
        { label: "Contacts and lists", text: "Import from CSV or Excel. Do-not-contact is checked before every send.", icon: "db", href: at("features") },
      ],
    },
    {
      title: "Deals and reports",
      items: [
        { label: "Deal pipeline", text: "From Replied to Agreed, Published and Paid.", icon: "trend", href: at("how") },
        { label: "Campaign numbers", text: "Opens, clicks, replies and bounces on one dashboard.", icon: "gauge", href: at("features") },
        { label: "Unsubscribe built in", text: "People who ask to stop are never emailed again.", icon: "shield", href: at("security") },
      ],
    },
  ],
  [
    {
      title: "Replies",
      items: [
        { label: "Smart inbox", text: "Replies, auto-replies and bounces in one place, and new emails written right there.", icon: "reply", href: at("features") },
        { label: "AI reply drafts", text: "Drafts from your saved replies and Knowledge. A missing fact stays a gap.", icon: "sparkles", href: at("features") },
        { label: "Saved replies", text: "Personal or shared answers. Type / in a reply to insert one.", icon: "book", href: at("features") },
      ],
    },
    {
      title: "Posts and pages",
      items: [
        { label: "Posts calendar", text: "A month of Google posts, planned and approved by the client.", icon: "calendar", href: at("gmb") },
        { label: "Meta tag writer", text: "Titles and descriptions from the page itself.", icon: "tag", href: "/meta-tag-generator" },
      ],
    },
  ],
  [
    {
      title: "Local rankings",
      items: [
        { label: "Map rank grid scan", text: "Where a business shows on Google Maps, point by point.", icon: "grid", href: at("gmb") },
        { label: "Rank alerts", text: "A message when a Google position really moves.", icon: "bell", href: at("gmb") },
        { label: "Birdeye view", text: "Every business side by side.", icon: "binoculars", href: at("gmb") },
      ],
    },
    {
      title: "Google reviews",
      items: [
        { label: "Reviews", text: "Every business's reviews in one list.", icon: "reviews", href: at("gmb") },
        { label: "Get reviews", text: "Ask customers by email, WhatsApp or QR code.", icon: "megaphone", href: at("gmb") },
        { label: "AI review replies", text: "A short reply, with risky reviews flagged.", icon: "star", href: "/ai-review-response-generator" },
      ],
    },
  ],
  [
    {
      title: "Audits",
      items: [
        { label: "Business Profile audit", text: "Profile, website and speed checks, with a report to share.", icon: "clipList", href: at("gmb") },
        { label: "Deep GBP audit", text: "The business against nearby competitors.", icon: "layers", href: at("gmb") },
        { label: "Site audit", text: "Every page of a website, with a fix plan.", icon: "globe", href: at("gmb") },
        { label: "Audit widget", text: "A free audit form for your own website.", icon: "code", href: at("gmb") },
        { label: "Suspension check", text: "A risk score against Google's rules, with the steps to fix.", icon: "shield", href: "/gbp-suspension-checker" },
      ],
    },
  ],
];

const FREE_TOOLS: Item[] = [
  { label: "AI review replies", text: "Reply to a Google review in seconds", icon: "reply", href: "/ai-review-response-generator" },
  { label: "Review link and QR code", text: "A link and QR code that open your review box", icon: "star", href: "/google-review-link" },
  { label: "AI meta tag writer", text: "Titles and descriptions from your page", icon: "tag", href: "/meta-tag-generator" },
  { label: "Suspension checker", text: "Check a profile against Google's rules", icon: "shield", href: "/gbp-suspension-checker" },
];

const sections = (at: At) => [
  [at("how"), "How it works"],
  [at("security"), "Security"],
  [at("faq"), "FAQ"],
] as const;

/** The Pricing page, in the header and in the phone menu. */
function PricingLink({ onPick }: { onPick?: () => void }) {
  const here = usePathname() === "/pricing";
  return <Link href="/pricing" aria-current={here ? "page" : undefined} onClick={onPick}>Pricing</Link>;
}

const isPage = (href: string) => href.startsWith("/") && !href.startsWith("/home");

function Entry({ x, on, onPick }: { x: Item; on: boolean; onPick: (label: string) => void }) {
  const inner = (
    <>
      <span className="fm-ic"><Lucide name={x.icon} /></span>
      <span className="fm-txt"><span className="fm-title">{x.label}</span><span className="fm-desc">{x.text}</span></span>
    </>
  );
  const cls = `fm-item${on ? " is-active" : ""}`;
  return (
    <li>
      {isPage(x.href)
        ? <Link href={x.href} prefetch={false} className={cls} aria-current={on ? "page" : undefined} onClick={() => onPick(x.label)}>{inner}</Link>
        : <a href={x.href} className={cls} onClick={() => onPick(x.label)}>{inner}</a>}
    </li>
  );
}

/** The tool whose page is open, else the one just pressed (shown as selected while its page loads). */
function useActive() {
  const path = usePathname();
  const [picked, setPicked] = useState<{ label: string; path: string | null } | null>(null);
  const isOn = (x: Item) => isPage(x.href) && (
    (!!path && (path === x.href || path.startsWith(x.href + "/"))) || (picked?.label === x.label && picked.path === path)
  );
  return { isOn, pick: (label: string) => setPicked({ label, path }) };
}

function Groups({ at, onPick }: { at: At; onPick: () => void }) {
  const { isOn, pick } = useActive();
  return (
    <div className="fm-grid">
      {columns(at).map((col, i) => (
        <div key={i} className="fm-col">
          {col.map((g) => (
            <section key={g.title} className="fm-group" aria-label={g.title}>
              <h3 className="fm-head">{g.title}</h3>
              <ul>{g.items.map((x) => <Entry key={x.label} x={x} on={isOn(x)} onPick={(l) => { pick(l); onPick(); }} />)}</ul>
            </section>
          ))}
        </div>
      ))}
    </div>
  );
}

function FreeTools({ onPick }: { onPick: () => void }) {
  const { isOn, pick } = useActive();
  return (
    <div className="fm-free-tools">
      <div>
        <h3 className="fm-head">Free tools</h3>
        <p className="fm-kicker">Free, no sign-in</p>
      </div>
      <ul>
        {FREE_TOOLS.map((x) => <Entry key={x.label} x={x} on={isOn(x)} onPick={(l) => { pick(l); onPick(); }} />)}
      </ul>
      <div className="fm-free-actions">
        <Link href="/free-tools" className="btn btn-ghost btn-sm" onClick={onPick}>All free tools</Link>
      </div>
    </div>
  );
}

/** A short note and links below the features. */
function Plans({ at, onPick }: { at: At; onPick: () => void }) {
  return (
    <div className="fm-foot">
      <p>Every feature is in one workspace for your team. Accounts are made by an admin; there is no public sign-up.</p>
      <div className="fm-foot-actions">
        <a href={at("how")} className="btn btn-ghost btn-sm" onClick={onPick}>How it works</a>
        <Link href="/free-tools" className="btn btn-grad btn-sm" onClick={onPick}>Try the free tools</Link>
      </div>
    </div>
  );
}

const atFor = (onHome: boolean): At => (id) => (onHome ? `#${id}` : `/home#${id}`);

function FreeToolsNav() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pinned = useRef(false);
  const id = useId();

  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };
  const close = useCallback((refocus: boolean) => { clearTimeout(timer.current); pinned.current = false; setOpen(false); if (refocus) btn.current?.focus(); }, []);
  useDismiss(open, close, root);
  useEffect(() => () => clearTimeout(timer.current), []);

  const hover = (e: React.PointerEvent, next: boolean) => {
    if (e.pointerType === "mouse" && !pinned.current) later(() => setOpen(next), next ? 80 : 180);
  };
  const click = () => {
    clearTimeout(timer.current);
    if (open && pinned.current) close(false);
    else { pinned.current = true; setOpen(true); }
  };

  return (
    <div ref={root} className="fm" onPointerEnter={(e) => hover(e, true)} onPointerLeave={(e) => hover(e, false)}>
      <button ref={btn} type="button" className={`fm-trigger${open ? " on" : ""}`} aria-expanded={open} aria-controls={id} onClick={click}>
        Free tools <span className="fm-chev"><Lucide name="chevron" size={15} /></span>
      </button>
      <div id={id} className="fm-panel fm-free-panel" hidden={!open}>
        <div className="fm-card"><FreeTools onPick={() => close(false)} /></div>
      </div>
    </div>
  );
}

/** Closes on Escape and on a press outside `root` while `open`. */
function useDismiss(open: boolean, close: (refocus: boolean) => void, root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(true); };
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", down);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", down); };
  }, [open, close, root]);
}

/** Header nav (desktop): the Features tab and mega menu, then the page's other section links as before. */
export function FeaturesNav({ onHome = false }: { onHome?: boolean }) {
  const at = atFor(onHome);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // opened with a click (or a tap): stays open when the mouse leaves, until a second click, Escape or a press outside
  const pinned = useRef(false);
  const id = useId();

  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };
  const close = useCallback((refocus: boolean) => {
    clearTimeout(timer.current); pinned.current = false; setOpen(false);
    if (refocus) btn.current?.focus();
  }, []);
  useDismiss(open, close, root);
  useEffect(() => () => clearTimeout(timer.current), []);

  // hover opens and closes only with a mouse; touch and pen use the click
  const hover = (e: React.PointerEvent, next: boolean) => {
    if (e.pointerType === "mouse" && !pinned.current) later(() => setOpen(next), next ? 80 : 180);
  };
  // a click on a menu that hover opened keeps it open; a click on a pinned menu closes it
  const click = () => {
    clearTimeout(timer.current);
    if (open && pinned.current) close(false);
    else { pinned.current = true; setOpen(true); }
  };

  return (
    <nav ref={root} className="links" aria-label="Main">
      <div className="fm" onPointerEnter={(e) => hover(e, true)} onPointerLeave={(e) => hover(e, false)}>
        <button ref={btn} type="button" className={`fm-trigger${open ? " on" : ""}`} aria-expanded={open} aria-controls={id}
          onClick={click}>
          Features <span className="fm-chev"><Lucide name="chevron" size={15} /></span>
        </button>
        <div id={id} className="fm-panel" hidden={!open}>
          <div className="fm-card"><Groups at={at} onPick={() => close(false)} /><Plans at={at} onPick={() => close(false)} /></div>
        </div>
      </div>
      <FreeToolsNav />
      <PricingLink />
      {sections(at).map(([href, label]) => <a key={href} href={href}>{label}</a>)}
    </nav>
  );
}

/** Menu button for tablet and phone, where the header nav is hidden: the tools, then the section links. */
export function MobileMenu({ onHome = false, accountLink }: { onHome?: boolean; accountLink: React.ReactNode }) {
  const at = atFor(onHome);
  const [open, setOpen] = useState(false);
  const [tools, setTools] = useState(true);
  const [freeTools, setFreeTools] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  const close = useCallback((refocus: boolean) => { setOpen(false); if (refocus) btn.current?.focus(); }, []);
  useDismiss(open, close, root);
  // widened past the breakpoint while open: the desktop nav takes over
  useEffect(() => {
    if (!open) return;
    const mq = matchMedia("(min-width: 961px)");
    const on = () => { if (mq.matches) setOpen(false); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [open]);

  const pick = () => close(false);
  return (
    <div ref={root} className="fm-mobile">
      <button ref={btn} type="button" className="icon-btn" aria-expanded={open} aria-controls={id}
        aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((o) => !o)}>
        <Lucide name={open ? "x" : "menu"} />
      </button>
      <div id={id} className="fm-sheet" hidden={!open}>
        <button type="button" className="fm-acc" aria-expanded={tools} onClick={() => setTools((t) => !t)}>
          Features <span className="fm-chev"><Lucide name="chevron" size={16} /></span>
        </button>
        {tools && <><Groups at={at} onPick={pick} /><Plans at={at} onPick={pick} /></>}
        <button type="button" className="fm-acc" aria-expanded={freeTools} onClick={() => setFreeTools((t) => !t)}>
          Free tools <span className="fm-chev"><Lucide name="chevron" size={16} /></span>
        </button>
        {freeTools && <FreeTools onPick={pick} />}
        <div className="fm-account-link">
          {accountLink}
        </div>
        <nav className="fm-sections" aria-label="Sections">
          <PricingLink onPick={pick} />
          {sections(at).map(([href, label]) => <a key={href} href={href} onClick={pick}>{label}</a>)}
        </nav>
      </div>
    </div>
  );
}
