"use client";
// Features mega menu for the landing page header: tool names, icons and one-line descriptions, grouped as in the product's feature list.
// Desktop: a "Features" tab in the header nav that opens on hover or click. Tablet and phone: a menu button
// that opens a panel with the same tools plus the page's section links (the header nav is hidden there).
// Icons: Lucide (lucide.dev, ISC licence) v1.94.0 shapes, inlined so the app needs no new package.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toolOf } from "@/lib/tools";

type Shape = readonly (readonly [string, Readonly<Record<string, string>>])[];

const ICONS = {
  grid: [["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M3 15h18"}],["path",{"d":"M9 3v18"}],["path",{"d":"M15 3v18"}]], // Grid3x3
  trend: [["path",{"d":"M16 7h6v6"}],["path",{"d":"m22 7-8.5 8.5-5-5L2 17"}]], // TrendingUp
  key: [["path",{"d":"M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"}],["circle",{"cx":"16.5","cy":"7.5","r":".5","fill":"currentColor"}]], // KeyRound
  sparkles: [["path",{"d":"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"}],["path",{"d":"M20 2v4"}],["path",{"d":"M22 4h-4"}],["circle",{"cx":"4","cy":"20","r":"2"}]], // Sparkles
  eye: [["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"}],["circle",{"cx":"12","cy":"12","r":"3"}]], // Eye
  tag: [["path",{"d":"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"}],["circle",{"cx":"7.5","cy":"7.5","r":".5","fill":"currentColor"}]], // Tag
  bellRing: [["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0"}],["path",{"d":"M22 8c0-2.3-.8-4.3-2-6"}],["path",{"d":"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"}],["path",{"d":"M4 2C2.8 3.7 2 5.7 2 8"}]], // BellRing
  link: [["path",{"d":"m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13"}],["path",{"d":"m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11"}],["path",{"d":"m9 15 6-6"}]], // Link
  book: [["path",{"d":"M12 5v16"}],["path",{"d":"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z"}]], // BookOpen
  bot: [["path",{"d":"M12 8V4H8"}],["rect",{"width":"16","height":"12","x":"4","y":"8","rx":"2"}],["path",{"d":"M2 14h2"}],["path",{"d":"M20 14h2"}],["path",{"d":"M15 13v2"}],["path",{"d":"M9 13v2"}]], // Bot
  pencil: [["path",{"d":"M13 21h8"}],["path",{"d":"m15 5 4 4"}],["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}]], // PencilLine
  shield: [["path",{"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"}],["path",{"d":"m9 12 2 2 4-4"}]], // ShieldCheck
  clipCheck: [["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"}],["path",{"d":"m9 14 2 2 4-4"}]], // ClipboardCheck
  globe: [["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"}],["path",{"d":"M2 12h20"}]], // Globe
  clipList: [["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"}],["path",{"d":"M12 11h4"}],["path",{"d":"M12 16h4"}],["path",{"d":"M8 11h.01"}],["path",{"d":"M8 16h.01"}]], // ClipboardList
  file: [["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M10 9H8"}],["path",{"d":"M16 13H8"}],["path",{"d":"M16 17H8"}]], // FileText
  hash: [["line",{"x1":"4","x2":"20","y1":"9","y2":"9"}],["line",{"x1":"4","x2":"20","y1":"15","y2":"15"}],["line",{"x1":"10","x2":"8","y1":"3","y2":"21"}],["line",{"x1":"16","x2":"14","y1":"3","y2":"21"}]], // Hash
  plug: [["path",{"d":"M12 22v-5"}],["path",{"d":"M15 8V2"}],["path",{"d":"M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z"}],["path",{"d":"M9 8V2"}]], // Plug
  db: [["ellipse",{"cx":"12","cy":"5","rx":"9","ry":"3"}],["path",{"d":"M3 5v14a9 3 0 0 0 18 0V5"}],["path",{"d":"M3 12a9 3 0 0 0 18 0"}]], // Database
  searchCheck: [["path",{"d":"m8 11 2 2 4-4"}],["circle",{"cx":"11","cy":"11","r":"8"}],["path",{"d":"m21 21-4.3-4.3"}]], // SearchCheck
  reply: [["path",{"d":"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.7.7 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"}],["path",{"d":"M16 14v-1a2 2 0 0 0-2-2H8"}],["path",{"d":"m11 8-3 3 3 3"}]], // MessageSquareReply
  star: [["path",{"d":"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"}]], // Star
  bell: [["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0"}],["path",{"d":"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"}]], // Bell
  gauge: [["path",{"d":"m12 14 4-4"}],["path",{"d":"M3.34 19a10 10 0 1 1 17.32 0"}]], // Gauge
  calendar: [["path",{"d":"M8 2v3"}],["path",{"d":"M16 2v3"}],["rect",{"x":"3","y":"3","width":"18","height":"18","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M8 13h.01"}],["path",{"d":"M12 13h.01"}],["path",{"d":"M16 13h.01"}],["path",{"d":"M8 17h.01"}],["path",{"d":"M12 17h.01"}],["path",{"d":"M16 17h.01"}]], // CalendarDays
  image: [["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2","ry":"2"}],["circle",{"cx":"9","cy":"9","r":"2"}],["path",{"d":"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"}]], // Image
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

/** href: the tool's page. Tools without a page yet are shown but not linked. */
type Item = { label: string; text: string; icon: IconKey; href?: string };
type Group = { title: string; items: Item[] };

/** Columns of the desktop menu, each with one or more groups. */
const COLUMNS: Group[][] = [
  [
    {
      title: "Rankings",
      items: [
        { label: "Grid Ranker", text: "See where a business ranks on Google Maps, point by point.", icon: "grid", href: toolOf("gmb_grid_scan").href },
        { label: "Search Rankings", text: "Track Google search positions for your keywords.", icon: "trend" },
        { label: "Keyword Explorer", text: "Search volume, cost per click and related phrases.", icon: "key" },
        { label: "AI Visibility", text: "Check whether AI assistants mention the business.", icon: "sparkles" },
        { label: "Competitor Watch", text: "Keep an eye on rivals' reviews, photos and posts.", icon: "eye" },
        { label: "White Label Rank Tracker", text: "Rank reports under your own agency brand.", icon: "tag" },
        { label: "Rank Change Alerts", text: "Get notified the moment a ranking moves.", icon: "bellRing" },
      ],
    },
    {
      title: "Links",
      items: [
        { label: "Local Link Building", text: "Local blog posts and listings that build links.", icon: "link" },
        { label: "Citations", text: "Directory listings checked and kept consistent.", icon: "book" },
      ],
    },
  ],
  [{
    title: "Profile",
    items: [
      { label: "Rank Agent", text: "Fix the profile and automate routine profile work.", icon: "bot" },
      { label: "Optimize Profile", text: "Edit the whole Google Business Profile in one place.", icon: "pencil" },
      { label: "Profile Guarding", text: "Unwanted profile changes caught and put back.", icon: "shield" },
      { label: "Client Approval Link", text: "One link for clients to approve the month's posts.", icon: "clipCheck" },
      { label: "Local Website", text: "A small, fast website built from the profile.", icon: "globe" },
    ],
  }],
  [{
    title: "Reports and Alerts",
    items: [
      { label: "GBP Audit", text: "Profile, reviews, website and speed checks with a report.", icon: "clipList", href: toolOf("gmb_audit").href },
      { label: "Client Reports", text: "White-label reports by email, link or PDF.", icon: "file" },
      { label: "Slack Alerts", text: "Reviews, profile changes and ranking drops in Slack.", icon: "hash" },
      { label: "AI Connector", text: "Let AI assistants draft replies and posts for approval.", icon: "plug" },
      { label: "Data Feed", text: "Your numbers in Google Sheets and Looker Studio.", icon: "db" },
      { label: "Site Audit", text: "A website crawl with technical SEO checks.", icon: "searchCheck" },
    ],
  }],
  [
    {
      title: "Reviews",
      items: [
        { label: "AI Review Replies", text: "A short reply to a Google review, with risky ones flagged.", icon: "reply", href: toolOf("gmb_review_reply").href },
        { label: "Get Reviews", text: "A review link and QR code to share or print.", icon: "star", href: toolOf("gmb_review_link").href },
        { label: "Review Alerts", text: "Alerts for low-star reviews, plus a daily summary.", icon: "bell" },
        { label: "Review Velocity", text: "How fast reviews arrive compared with competitors.", icon: "gauge" },
      ],
    },
    {
      title: "Posts",
      items: [
        { label: "Post Calendar", text: "Plan and schedule Google Business Profile posts.", icon: "calendar" },
        { label: "Photo Scheduling", text: "Add profile photos gradually, not all at once.", icon: "image" },
      ],
    },
  ],
];

const FREE_TOOLS: Item[] = [
  { label: "Free Google Business Profile Audit", text: "Score your listing, site and local rank", icon: "gauge", href: toolOf("gmb_audit").href },
  { label: "Business Profile Suspension Check", text: "Check your profile against Google's rules", icon: "shield" },
  { label: "AI Review Response Generator", text: "Reply to any Google review in seconds", icon: "reply", href: toolOf("gmb_review_reply").href },
  { label: "Google Review Link & QR Code", text: "Link and QR code to your review box", icon: "star", href: toolOf("gmb_review_link").href },
  { label: "Meta Tag Generator", text: "Titles and descriptions from your page", icon: "tag", href: toolOf("gmb_meta_tags").href },
  { label: "Map Rank Grid Scan", text: "Check local map rankings point by point", icon: "grid", href: toolOf("gmb_grid_scan").href },
];

const SECTIONS = [
  ["#how", "How it works"],
  ["#security", "Security"],
  ["#faq", "FAQ"],
] as const;

function Entry({ x, on, onPick }: { x: Item; on: boolean; onPick: (label: string) => void }) {
  const inner = (
    <>
      <span className="fm-ic"><Lucide name={x.icon} /></span>
      <span className="fm-txt"><span className="fm-title">{x.label}</span><span className="fm-desc">{x.text}</span></span>
    </>
  );
  return (
    <li>
      {x.href
        ? <Link href={x.href} prefetch={false} className={`fm-item${on ? " is-active" : ""}`} aria-current={on ? "page" : undefined} onClick={() => onPick(x.label)}>{inner}</Link>
        : <span className="fm-item fm-off" aria-disabled="true">{inner}</span>}
    </li>
  );
}

/** The tool whose page is open, else the one just pressed (shown as selected while its page loads). */
function useActive() {
  const path = usePathname();
  const [picked, setPicked] = useState<{ label: string; path: string | null } | null>(null);
  const isOn = (x: Item) => !!x.href && (
    (!!path && (path === x.href || path.startsWith(x.href + "/"))) || (picked?.label === x.label && picked.path === path)
  );
  return { isOn, pick: (label: string) => setPicked({ label, path }) };
}

function Groups({ onPick }: { onPick: () => void }) {
  const { isOn, pick } = useActive();
  return (
    <div className="fm-grid">
      {COLUMNS.map((col, i) => (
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
        <h3 className="fm-head">Free Tools</h3>
        <p className="fm-kicker">Free, no sign-up</p>
      </div>
      <ul>
        {FREE_TOOLS.map((x) => <Entry key={x.label} x={x} on={isOn(x)} onPick={(l) => { pick(l); onPick(); }} />)}
      </ul>
      <div className="fm-free-actions">
        <Link href="/gmb" className="btn btn-ghost btn-sm" onClick={onPick}>All free tools</Link>
      </div>
    </div>
  );
}

/** Short plan note and links, below the tools. */
const PLANS = {
  text: "All features come with every package. The Solo plan covers one profile from $35 a month, and a free account includes 250 Grid Credits each month for Grid Ranker scans.",
  links: [
    ["http://localhost:3000/home", "All Features", "btn btn-ghost btn-sm"],
    ["http://localhost:3000/home", "See Pricing", "btn btn-grad btn-sm"],
  ],
} as const;

function Plans({ onPick }: { onPick: () => void }) {
  return (
    <div className="fm-foot">
      <p>{PLANS.text}</p>
      <div className="fm-foot-actions">
        {PLANS.links.map(([href, label, cls]) => <a key={label} href={href} className={cls} onClick={onPick}>{label}</a>)}
      </div>
    </div>
  );
}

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
        Free Tools <span className="fm-chev"><Lucide name="chevron" size={15} /></span>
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
export function FeaturesNav() {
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
    <nav ref={root} className="links" aria-label="Page sections">
      <div className="fm" onPointerEnter={(e) => hover(e, true)} onPointerLeave={(e) => hover(e, false)}>
        <button ref={btn} type="button" className={`fm-trigger${open ? " on" : ""}`} aria-expanded={open} aria-controls={id}
          onClick={click}>
          Features <span className="fm-chev"><Lucide name="chevron" size={15} /></span>
        </button>
        <div id={id} className="fm-panel" hidden={!open}>
          <div className="fm-card"><Groups onPick={() => close(false)} /><Plans onPick={() => close(false)} /></div>
        </div>
      </div>
      <FreeToolsNav />
      {SECTIONS.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
    </nav>
  );
}

/** Menu button for tablet and phone, where the header nav is hidden: the tools, then the section links. */
export function MobileMenu() {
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
        {tools && <><Groups onPick={pick} /><Plans onPick={pick} /></>}
        <button type="button" className="fm-acc" aria-expanded={freeTools} onClick={() => setFreeTools((t) => !t)}>
          Free Tools <span className="fm-chev"><Lucide name="chevron" size={16} /></span>
        </button>
        {freeTools && <FreeTools onPick={pick} />}
        <nav className="fm-sections" aria-label="Page sections">
          {SECTIONS.map(([href, label]) => <a key={href} href={href} onClick={pick}>{label}</a>)}
        </nav>
      </div>
    </div>
  );
}
