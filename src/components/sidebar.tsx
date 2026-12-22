"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";
import { Icon, type IconName } from "./icons";
import { GMB_TOOLS, hasBusinesses, type ToolKey } from "@/lib/tools";
import BranchedMenu from "./reactbits/BranchedMenu";

/** `section`: the category it is listed under inside its menu. */
type Item = { href: string; label: string; icon: IconName; count?: "inbox"; exact?: boolean; section?: string; /** decides when the row is lit, where `href` alone cannot */ on?: (path: string) => boolean };
/** Link Building has the wizard, /campaigns/link/* and /campaigns/links; everything else below /campaigns is about email campaigns. */
const isLinkBuilding = (path: string) => path === "/campaigns" || path === "/campaigns/new" || /^\/campaigns\/links?\//.test(path + "/");
const isEmailCampaign = (path: string) => path.startsWith("/campaigns/") && !isLinkBuilding(path);
const NAV: Item[] = [
  { href: "/", label: "Dashboard", icon: "dashboard", section: "Overview" },
  { href: "/campaigns/email", label: "Campaign", icon: "campaigns", section: "Outreach", on: isEmailCampaign },
  { href: "/contacts", label: "Contacts", icon: "contacts", section: "Outreach" },
  { href: "/lists", label: "Lists", icon: "lists", section: "Outreach" },
  { href: "/templates", label: "Templates", icon: "templates", section: "Outreach" },
  { href: "/inbox", label: "Inbox", icon: "inbox", count: "inbox", section: "Replies" },
  { href: "/reply-desk", label: "Reply Desk", icon: "replyDesk", section: "Replies" },
  { href: "/deals", label: "Deals", icon: "deals", section: "Pipeline" },
  { href: "/mailboxes", label: "Mailboxes", icon: "mailboxes", section: "Sending" },
  { href: "/suppression", label: "Do-not-contact", icon: "block", section: "Sending" },
];
const isMyLinks = (path: string) => path === "/campaigns/links" || path.startsWith("/campaigns/links/");
/** The pages of the Link Building menu, listed without a category. */
const LINK_BUILDING: Item[] = [
  { href: "/campaigns", label: "Campaigns", icon: "campaigns", on: (path) => isLinkBuilding(path) && !isMyLinks(path) },
  { href: "/campaigns/links", label: "My Links", icon: "share", on: isMyLinks },
];
/** The category of each GMB tool in its menu. */
const GMB_SECTION: Record<string, string> = {
  gmb_grid_scan: "Rankings", gmb_audit: "GBP Audits", gmb_deep_audit: "GBP Audits", gmb_audit_widget: "GBP Audits", gmb_suspension_check: "GBP Audits",
  gmb_review_reply: "Reviews", gmb_review_link: "Reviews", gmb_meta_tags: "Website",
};
const GMB_ORDER = ["Overview", "Rankings", "GBP Audits", "Reviews", "Website"];
const ADMIN: Item[] = [
  { href: "/team", label: "Team", icon: "team" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

type Access = { tools: readonly ToolKey[]; admin: boolean };
/** A menu of its own: one row in the main menu, which opens its pages with a back button above them. */
type Group = { key: string; label: string; icon: IconName; items: Item[]; /** its pages stand directly in the menu, without categories */ flat?: boolean };

/** The items of a menu by category, in the order they first appear. */
function sections(items: Item[]) {
  const out: { key: string; label: string; items: Item[] }[] = [];
  for (const n of items) {
    const label = n.section ?? "Pages";
    const s = out.find((x) => x.label === label) ?? out[out.push({ key: label.toLowerCase(), label, items: [] }) - 1];
    s.items.push(n);
  }
  return out;
}

const isOn = (n: Item, path: string): boolean => n.on ? n.on(path) : n.href === "/" || n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/");

/** The menus this user may open. */
function groupsFor(access: Access): Group[] {
  const gmb = GMB_TOOLS.filter((x) => access.tools.includes(x.key))
    .map((x): Item => ({ href: x.href, label: x.label, icon: x.icon, section: GMB_SECTION[x.key] ?? "Tools" }))
    .sort((a, b) => GMB_ORDER.indexOf(a.section!) - GMB_ORDER.indexOf(b.section!));
  return [
    ...(access.tools.includes("outreach") ? [{ key: "sales", label: "Sales Engagement", icon: "megaphone" as const, items: NAV }] : []),
    ...(gmb.length ? [{ key: "gmb", label: "GMB Tools", icon: "store" as const, items: [
      { href: "/gmb", label: "All GMB tools", icon: "grid" as const, exact: true, section: "Overview" },
      ...(hasBusinesses(access.tools) ? [{ href: "/gmb/businesses", label: "Businesses", icon: "home" as const, section: "Overview" }] : []),
      ...gmb,
    ] }] : []),
    ...(access.tools.includes("outreach") ? [{ key: "links", label: "Link Building", icon: "campaigns" as const, items: LINK_BUILDING, flat: true }] : []),
  ];
}

const row = "pgx-side-item relative flex h-10 w-full shrink-0 items-center gap-3 rounded-[10px] px-3 text-left text-sm transition-colors";
const idle = "text-slate-400 hover:bg-white/[.07] hover:text-white dark:text-[#94a3b8]";
const lit = "bg-[rgb(59_140_255/.18)] font-medium text-white";

/** Number of replies waiting: a pill on the full menu, a dot on the icon rail. */
const Count = ({ n }: { n: number }) => n > 0 && (
  <>
    <span className="pgx-side-label rounded-full bg-[#006cd9] px-1.5 text-[11px] font-semibold leading-[18px] text-white tabular-nums">{n > 99 ? "99+" : n}</span>
    <span className="pgx-side-dot absolute right-2 top-2 size-2 rounded-full bg-[#3b8cff] ring-2 ring-[#0b0b0f]" />
  </>
);
const names = (label: string, n: number) => ({ "aria-label": n ? `${label}, ${n} need a reply` : label, "data-tip": n ? `${label} · ${n}` : label });

/**
 * The side menu, showing only what this user may open. It follows the page: a Sales Engagement page opens that
 * menu, Team opens the main one. Going back or opening a menu by hand lasts until the next page.
 * Reads the current path, so the layout renders it inside <Suspense> (the path is request data on dynamic routes).
 */
export function Sidebar({ inbox = 0, access }: { inbox?: number; access: Access }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // opened by hand on this page. `key`: the menu, null = main menu. `from`: the menu just left.
  const [choice, setChoice] = useState<{ key: string | null; from: string | null } | null>(null);
  const [presses, setPresses] = useState(0);
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) { setLastPath(path); setChoice(null); }
  const show = (key: string | null, from: string | null) => { setChoice({ key, from }); setPresses((n) => n + 1); };

  const groups = groupsFor(access);
  const current = groups.find((g) => g.items.some((n) => isOn(n, path)));
  const open = choice ? groups.find((g) => g.key === choice.key) : current;

  // the row that was pressed is gone: keyboard focus goes to its counterpart in the menu that replaced it
  useEffect(() => {
    if (presses) nav.current?.querySelector<HTMLElement>("[data-nav-focus]")?.focus({ preventScroll: true });
  }, [presses]);

  const item = (n: Item) => {
    const on = isOn(n, path), count = n.count === "inbox" ? inbox : 0;
    return (
      <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} {...names(n.label, count)} className={cx(row, on ? lit : idle)}>
        <Icon name={n.icon} className={on ? "text-[#6ea8ff]" : undefined} />
        <span className="pgx-side-label flex-1 truncate">{n.label}</span>
        <Count n={count} />
      </Link>
    );
  };
  const divider = <div className="mx-3 my-3 h-px shrink-0 bg-white/10" />;

  return (
    <nav ref={nav} aria-label="Main" className="flex flex-1 flex-col px-3">
      {open ? (
        <div key={open.key} className={cx("flex flex-col gap-0.5", presses > 0 && "pgx-nav-in")}>
          <button type="button" data-nav-focus aria-label={`${open.label}: back to the main menu`} data-tip="Back to main menu"
            onClick={() => show(null, open.key)} className={cx(row, idle, "mb-2 font-medium !text-[#e2e8f0]")}>
            <Icon name="chevronLeft" size={16} />
            <span className="pgx-side-label flex-1 truncate pr-7 text-center">{open.label}</span>
          </button>
          {/* the full menu: categories branching from a line (React Bits BranchedMenu) */}
          <div className="pgx-side-tree">
            <BranchedMenu items={(open.flat ? [{ key: "pages", label: "", items: open.items }] : sections(open.items)).map((sec) => ({
              key: `${open.key}-${sec.key}`, label: sec.label,
              children: sec.items.map((n) => {
                const count = n.count === "inbox" ? inbox : 0;
                return {
                  href: n.href, label: n.label, active: isOn(n, path), icon: <Icon name={n.icon} size={17} />,
                  ariaLabel: count ? `${n.label}, ${count} need a reply` : undefined,
                  badge: count > 0 ? <span className="rounded-full bg-[#006cd9] px-1.5 text-[11px] font-semibold leading-[18px] text-white tabular-nums">{count > 99 ? "99+" : count}</span> : undefined,
                };
              }),
            }))} />
          </div>
          {/* the icon rail: one icon per page */}
          <div className="pgx-side-rail flex-col gap-0.5">{open.items.map(item)}</div>
        </div>
      ) : (
        <div key="main" className={cx("flex flex-col gap-0.5", presses > 0 && "pgx-nav-back")}>
          {groups.map((g) => {
            const on = g === current, count = g.items.some((n) => n.count === "inbox") ? inbox : 0;
            return (
              // opens the menu and its first page; when a page of it is already open, only the menu
              <Link key={g.key} href={g.items[0].href} data-submenu data-nav-focus={choice?.from === g.key || undefined} {...names(g.label, count)} data-tip-full={count ? `${count} need a reply` : undefined}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey || e.shiftKey) return; // a new tab: this one stays as it is
                  if (on) e.preventDefault();
                  show(g.key, null);
                }}
                className={cx(row, on ? lit : idle)}>
                <Icon name={g.icon} className={on ? "text-[#6ea8ff]" : undefined} />
                <span className="pgx-side-label flex-1 truncate">{g.label}</span>
                {/* a dot, not the number: the name needs the room, and the number is on Inbox inside */}
                {count > 0 && <span className="pgx-side-label -mr-1 size-2 shrink-0 rounded-full bg-[#3b8cff]" />}
                {count > 0 && <span className="pgx-side-dot absolute right-2 top-2 size-2 rounded-full bg-[#3b8cff] ring-2 ring-[#0b0b0f]" />}
                <Icon name="chevronRight" size={15} className="pgx-side-label -mr-1 opacity-60" />
              </Link>
            );
          })}
          {groups.length === 0 && item({ href: "/welcome", label: "Getting started", icon: "dashboard" })}
          {(access.tools.includes("outreach") || access.tools.includes("gmb_audit")) && item({ href: "/extension", label: "Browser extension", icon: "puzzle" })}
          {access.admin && <>{divider}{ADMIN.map(item)}</>}
        </div>
      )}
    </nav>
  );
}
