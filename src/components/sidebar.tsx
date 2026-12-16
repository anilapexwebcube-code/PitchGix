"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";
import { Icon, type IconName } from "./icons";
import { GMB_TOOLS, type ToolKey } from "@/lib/tools";

type Item = { href: string; label: string; icon: IconName; count?: "inbox"; exact?: boolean };
const NAV: Item[] = [
  { href: "/", label: "Dashboard", icon: "dashboard" },
  { href: "/campaigns", label: "Campaigns", icon: "campaigns" },
  { href: "/contacts", label: "Contacts", icon: "contacts" },
  { href: "/lists", label: "Lists", icon: "lists" },
  { href: "/templates", label: "Templates", icon: "templates" },
  { href: "/inbox", label: "Inbox", icon: "inbox", count: "inbox" },
  { href: "/reply-desk", label: "Reply Desk", icon: "replyDesk" },
  { href: "/deals", label: "Deals", icon: "deals" },
  { href: "/mailboxes", label: "Mailboxes", icon: "mailboxes" },
  { href: "/suppression", label: "Do-not-contact", icon: "block" },
];
const ADMIN: Item[] = [
  { href: "/team", label: "Team", icon: "team" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

/** Reads the current path, so the layout renders it inside <Suspense> (the path is request data on dynamic routes). */
export function Sidebar({ inbox, access }: { inbox?: number; access: Access }) {
  return <SidebarNav path={usePathname()} inbox={inbox} access={access} />;
}

type Access = { tools: readonly ToolKey[]; admin: boolean };

/**
 * The nav itself, showing only the tools this user may open; with path = null nothing is highlighted.
 * Without `access` (the Suspense fallback) it shows no links yet.
 */
export function SidebarNav({ path, inbox = 0, access }: { path: string | null; inbox?: number; access?: Access }) {
  const active = (n: Item) => !!path && (n.href === "/" || n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/"));
  const item = (n: Item) => {
    const on = active(n);
    const count = n.count === "inbox" ? inbox : 0;
    return (
      <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined}
        aria-label={count ? `${n.label}, ${count} need a reply` : n.label}
        className={cx("pgx-side-item relative flex h-10 items-center gap-3 rounded-[10px] px-3 text-sm transition-colors",
          on ? "bg-[rgb(59_140_255/.18)] font-medium text-white" : "text-slate-400 hover:bg-white/[.07] hover:text-white dark:text-[#94a3b8]")}>
        <Icon name={n.icon} className={on ? "text-[#6ea8ff]" : undefined} />
        <span className="pgx-side-label flex-1 truncate">{n.label}</span>
        {count > 0 && <span className="pgx-side-label rounded-full bg-[#006cd9] px-1.5 text-[11px] font-semibold leading-[18px] text-white tabular-nums">{count > 99 ? "99+" : count}</span>}
        {count > 0 && <span className="pgx-side-dot absolute right-2 top-2 size-2 rounded-full bg-[#3b8cff] ring-2 ring-[#0b0b0f]" />}
        <span className="pgx-tip">{n.label}{count ? ` · ${count}` : ""}</span>
      </Link>
    );
  };
  const heading = (label: string, first: boolean) => (
    <>
      <p className={cx("pgx-side-label mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-[#64748b]", first ? "mt-1" : "mt-5")}>{label}</p>
      {!first && <div className="pgx-side-dot my-3 h-px bg-white/10" />}
    </>
  );
  if (!access) return <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-3" />;
  const outreach = access.tools.includes("outreach");
  const gmb: Item[] = GMB_TOOLS.filter((x) => access.tools.includes(x.key)).map((x) => ({ href: x.href, label: x.label, icon: x.icon }));
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-3">
      {outreach && <>{gmb.length > 0 && heading("Outreach", true)}{NAV.map(item)}</>}
      {gmb.length > 0 && <>{heading("GMB tools", !outreach)}{item({ href: "/gmb", label: "All GMB tools", icon: "grid", exact: true })}{gmb.map(item)}</>}
      {!outreach && gmb.length === 0 && item({ href: "/welcome", label: "Getting started", icon: "dashboard" })}
      {(outreach || access.tools.includes("gmb_audit")) && <>{heading("Browser", false)}{item({ href: "/extension", label: "Browser extension", icon: "puzzle" })}</>}
      {access.admin && <>{heading("Admin", false)}{ADMIN.map(item)}</>}
    </nav>
  );
}
